import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { apishortRequest } from './apishort.server';
import { findItemArray, hasVideo, normalizeEpisodes } from './apishort';
import { dramaApiClient, dramaApiProviderError } from './dramaapi.server';
import { readApiKey } from './api-keys.server';
import { languageCode } from './language-detect';
import { effectiveRefreshSeconds, nextVideoExpiry, videoIsExpired } from './video-refresh';
import {
  APISHORT_EPISODE_ENDPOINT, APISHORT_SERIES_ENDPOINT, ProviderError, chapterIdAt, executeRefresh, extractPlayUrl, missingAhead, providerMode,
  type ApiSource, type ProviderCalls, type RefreshMode, type RefreshOutcome,
} from './refresh-strategy';

export type AdminClient = SupabaseClient<Database>;
export type RefreshOrigin = 'play' | 'auto';
const isApiSource = (source: string): source is ApiSource => source === 'apishort' || source === 'dramaapi';

/** A link that expires within this margin is treated as expired when a viewer presses Play. */
const PLAY_MARGIN_MS = 60_000;
/** A forced renewal (the player could not read the link) is ignored when the link is younger than this. */
const FORCE_MIN_AGE_MS = 120_000;
/** A series counts as watched recently for this long after someone last played it. */
export const RECENT_WATCH_HOURS = 24;
/** The automatic update runs every 15 minutes and renews links that expire before its next run. */
const AUTO_MARGIN_SECONDS = 900;
/** Provider requests one automatic run may spend, and how long it may keep starting new series. */
const AUTO_REQUEST_BUDGET = 30;
const AUTO_TIME_BUDGET_MS = 25_000;
const AUTO_MIN_INTERVAL_SECONDS = 300;
const CONCURRENCY = 4;

interface EpisodeLite { id: string; number: number; video_url: string | null; video_expires_at: string | null; video_refreshed_at: string | null; created_at: string }
export interface SeriesContext {
  id: string; title: string; source: string; provider: string; externalId: string; language: string | null;
  episodes: EpisodeLite[];
  seconds: number; autoAhead: number; wholeSeries: boolean;
  /** Per-API settings: % of an episode watched before the next ones are loaded, and how many. */
  watchPercent: number; watchAhead: number;
  mode: RefreshMode | null;
}

export interface ProgressiveSettings { importInitial: number; watchPercent: number; watchAhead: number }
export const PROGRESSIVE_DEFAULTS: ProgressiveSettings = { importInitial: 2, watchPercent: 50, watchAhead: 3 };

/** The three per-API settings of the progressive import (episode-by-episode providers only). */
export async function readProgressiveSettings(admin: AdminClient, source: string): Promise<ProgressiveSettings> {
  const { data } = await admin.from('api_refresh_settings').select('import_initial,watch_percent,watch_ahead').eq('api_source', source).maybeSingle();
  return data ? { importInitial: data.import_initial, watchPercent: data.watch_percent, watchAhead: data.watch_ahead } : PROGRESSIVE_DEFAULTS;
}

export async function loadSeriesContext(admin: AdminClient, seriesId: string): Promise<SeriesContext> {
  const { data: series, error } = await admin.from('series')
    .select('id,title,source,provider,external_id,language,episodes(id,number,video_url,video_expires_at,video_refreshed_at,created_at)')
    .eq('id', seriesId).single();
  if (error || !series) throw new Error('Série introuvable');
  const provider = series.provider ?? '';
  const [{ data: settings }, progressive] = await Promise.all([
    admin.from('provider_refresh_settings').select('refresh_seconds,auto_ahead,whole_series').eq('api_source', series.source).eq('provider', provider).maybeSingle(),
    readProgressiveSettings(admin, series.source),
  ]);
  return {
    id: series.id, title: series.title, source: series.source, provider, externalId: series.external_id ?? '', language: series.language,
    episodes: [...series.episodes].sort((a, b) => a.number - b.number),
    seconds: effectiveRefreshSeconds(series.source, provider, settings?.refresh_seconds),
    autoAhead: settings?.auto_ahead ?? 5, wholeSeries: settings?.whole_series ?? false,
    watchPercent: progressive.watchPercent, watchAhead: progressive.watchAhead,
    mode: providerMode(series.source, provider),
  };
}

export interface ProviderRef { source: string; provider: string; externalId: string; lang: string }

function providerCalls(ref: ProviderRef, key: string | undefined): ProviderCalls {
  const { provider, externalId, lang } = ref;
  if (ref.source === 'dramaapi') {
    return {
      wholeSeries: () => Promise.reject(new ProviderError('DramaAPI ne renvoie les liens qu’épisode par épisode', 'fatal')),
      episode: async (number) => {
        try { return (await dramaApiClient(key).play(provider, externalId, number)).streamUrl; }
        catch (error) { throw dramaApiProviderError(error); }
      },
    };
  }
  const values = (extra: Record<string, string> = {}): Record<string, string> => {
    const out: Record<string, string> = { lang, locale: lang, ...extra };
    for (const field of ['bookId', 'id', 'series_id', 'vid', 'seriesId', 'drama_id']) out[field] = externalId;
    return out;
  };
  // ShortWave unlocks by chapter id: its episode list (which carries no link) is read once per renewal.
  let chapters: Promise<Record<string, unknown>[]> | undefined;
  return {
    wholeSeries: async () => {
      const endpoint = APISHORT_SERIES_ENDPOINT[provider];
      if (!endpoint) throw new ProviderError('Ce fournisseur ne renvoie pas toute la série en une requête', 'fatal');
      const raw = await apishortRequest(provider, endpoint, values(), key, null, 30000);
      // Same numbering as the import: position among the episodes that carry a video.
      return normalizeEpisodes(raw).filter(hasVideo).map((episode, index) => ({ number: index + 1, url: episode.videoUrl }));
    },
    episode: async (number) => {
      const endpoint = APISHORT_EPISODE_ENDPOINT[provider];
      if (!endpoint) throw new ProviderError('Ce fournisseur ne propose pas de lecture par épisode', 'fatal');
      const extra: Record<string, string> = { ep: String(number) };
      if (provider === 'shortwave') {
        chapters ??= apishortRequest(provider, 'episodes', values(), key, null, 30000).then(findItemArray);
        const chapterId = chapterIdAt(await chapters, number);
        if (!chapterId) throw new ProviderError('Épisode introuvable dans la liste du fournisseur', 'fatal');
        extra['chapter_id'] = chapterId;
      }
      const url = extractPlayUrl(await apishortRequest(provider, endpoint, values(extra), key, null, 20000));
      if (!url) throw new ProviderError('Le fournisseur n’a pas renvoyé de lien vidéo', 'fatal');
      return url;
    },
  };
}

/**
 * Renews links of one series and saves every link received in one statement.
 * Series-mode providers always renew the whole series with a single request, whatever `targets` holds.
 */
export async function refreshSeries(
  admin: AdminClient, context: SeriesContext,
  options: { targets: number[]; origin: RefreshOrigin | 'none'; requested?: number; key?: string | undefined; keyLoaded?: boolean },
): Promise<RefreshOutcome> {
  const allNumbers = context.episodes.map((episode) => episode.number);
  const targets = context.mode === 'series' ? allNumbers : options.targets.filter((number) => allNumbers.includes(number));
  let outcome: RefreshOutcome;
  if (!context.mode || !isApiSource(context.source) || !context.externalId) {
    outcome = { links: [], skipped: [], requests: 0, halted: false, failures: targets.map((number) => ({ number, reason: 'Cette série ne possède pas de source API renouvelable' })) };
  } else if (!targets.length) {
    return { links: [], failures: [], skipped: [], requests: 0, halted: false };
  } else {
    let key = options.key;
    let keyError = '';
    if (!options.keyLoaded) { try { key = await readApiKey(context.source); } catch { keyError = 'Clé enregistrée illisible : remplacez-la dans l’onglet d’import'; } }
    outcome = keyError
      ? { links: [], skipped: [], requests: 0, halted: true, failures: targets.map((number) => ({ number, reason: keyError })) }
      : await executeRefresh({ mode: context.mode, targets, allNumbers, ...(options.requested ? { requested: options.requested } : {}) },
        providerCalls({ source: context.source, provider: context.provider, externalId: context.externalId, lang: languageCode(context.language) ?? 'fr' }, key), { concurrency: CONCURRENCY });
  }
  const { error } = await admin.rpc('apply_refresh', {
    _series_id: context.id, _origin: options.origin, _links: outcome.links.map((link) => ({ number: link.number, url: link.url })), _failures: outcome.failures.map((failure) => ({ number: failure.number, reason: failure.reason })),
    // null keeps permanent links (delay 0) without an expiry date.
    _expires_at: nextVideoExpiry(context.seconds) as string,
  });
  if (error) {
    return { ...outcome, links: [], failures: targets.map((number) => ({ number, reason: 'Les nouveaux liens n’ont pas pu être enregistrés' })) };
  }
  return outcome;
}

const expiredAt = (context: SeriesContext, episode: EpisodeLite, now: Date) => videoIsExpired(episode, context.seconds, now);

/**
 * Links of the first episodes of a series that is not saved yet, one request per episode.
 * Used by the admin's import for episode-by-episode providers; nothing is written here.
 */
export function fetchEpisodeLinks(ref: ProviderRef, numbers: number[], key: string | undefined): Promise<RefreshOutcome> {
  return executeRefresh({ mode: 'episode', targets: numbers, allNumbers: numbers, ...(numbers[0] ? { requested: numbers[0] } : {}) }, providerCalls(ref, key), { concurrency: CONCURRENCY });
}

/** Episodes without a link that a viewer who is watching `number` will need next. */
function aheadTargets(context: SeriesContext, number: number): number[] {
  return missingAhead(context.episodes.map((episode) => ({ number: episode.number, url: episode.video_url })), number, context.watchAhead, context.wholeSeries);
}
const HTTP = /^https?:\/\//i;

export interface PlayResult {
  url: string; refreshed: boolean;
  /** Percentage of the episode after which the player asks for the following episodes; null when there is nothing to load. */
  advanceAt: number | null;
  warning?: string;
}

/**
 * Play click: a valid link is returned without any provider request; an expired, unreadable or not yet
 * loaded one is fetched first. The caller has already checked the viewer's access.
 */
export async function playEpisode(admin: AdminClient, episodeId: string, userId: string, force: boolean): Promise<PlayResult> {
  const { data: row, error } = await admin.from('episodes').select('series_id,number,video_url').eq('id', episodeId).single();
  if (error || !row) throw new Error('Épisode introuvable');
  const stored = HTTP.test(row.video_url) ? row.video_url : '';
  const context = await loadSeriesContext(admin, row.series_id);
  const episode = context.episodes.find((item) => item.id === episodeId);
  if (!context.mode || !episode) {
    if (!stored) throw new Error('Aucune vidéo enregistrée pour cet épisode');
    return { url: stored, refreshed: false, advanceAt: null };
  }
  await admin.from('watch_positions').upsert({ user_id: userId, series_id: context.id, episode_number: row.number, watched_at: new Date().toISOString() });
  const advanceAt = () => (context.mode === 'episode' && aheadTargets(context, row.number).length > 0 ? context.watchPercent : null);
  const soon = new Date(Date.now() + PLAY_MARGIN_MS);
  const age = Date.now() - new Date(episode.video_refreshed_at ?? episode.created_at).getTime();
  const due = !stored || expiredAt(context, episode, soon) || (force && age > FORCE_MIN_AGE_MS);
  if (!due) return { url: stored, refreshed: false, advanceAt: advanceAt() };
  const outcome = await refreshSeries(admin, context, { targets: [row.number], origin: 'play', requested: row.number });
  const link = outcome.links.find((item) => item.number === row.number);
  if (link) return { url: link.url, refreshed: true, advanceAt: outcome.halted ? null : advanceAt() };
  const reason = outcome.failures.find((item) => item.number === row.number)?.reason ?? 'Renouvellement impossible';
  return { url: stored, refreshed: false, advanceAt: null, warning: `${stored ? 'Renouvellement impossible' : 'Épisode indisponible pour l’instant'} : ${reason}` };
}

/**
 * Sent by the player once the viewer has watched the configured share of an episode (episode-by-episode
 * providers): loads the following episodes that have no link yet, so the series fills up as people watch.
 */
export async function loadAhead(admin: AdminClient, episodeId: string): Promise<number> {
  const { data: row } = await admin.from('episodes').select('series_id,number').eq('id', episodeId).single();
  if (!row) return 0;
  const context = await loadSeriesContext(admin, row.series_id);
  if (context.mode !== 'episode') return 0;
  const targets = aheadTargets(context, row.number);
  if (!targets.length) return 0;
  return (await refreshSeries(admin, context, { targets, origin: 'play' })).links.length;
}

export interface AutoRunResult { ran: boolean; series: number; requests: number; note: string }

/** One automatic run for one API. Each API only ever touches its own series. */
export async function runAutoRefresh(admin: AdminClient, source: ApiSource): Promise<AutoRunResult> {
  const { data: locked } = await admin.rpc('begin_auto_refresh', { _api_source: source, _min_seconds: AUTO_MIN_INTERVAL_SECONDS });
  if (!locked) return { ran: false, series: 0, requests: 0, note: 'Mise à jour automatique désactivée ou déjà lancée' };
  const finish = async (result: AutoRunResult) => {
    await admin.from('api_refresh_settings').update({ last_auto_run_at: new Date().toISOString(), last_auto_note: result.note }).eq('api_source', source);
    return result;
  };
  let key: string | undefined;
  try { key = await readApiKey(source); } catch { key = undefined; }
  if (!key) return finish({ ran: false, series: 0, requests: 0, note: 'Aucune clé enregistrée : rien n’a été renouvelé' });
  const { data: due, error } = await admin.rpc('auto_refresh_targets', {
    _api_source: source, _series_providers: source === 'apishort' ? Object.keys(APISHORT_SERIES_ENDPOINT) : [],
    _recent_hours: RECENT_WATCH_HOURS, _margin_seconds: AUTO_MARGIN_SECONDS,
  });
  if (error) return finish({ ran: false, series: 0, requests: 0, note: 'Liste des séries à renouveler indisponible' });
  if (!due?.length) return finish({ ran: false, series: 0, requests: 0, note: 'Aucune vidéo à renouveler' });

  // A new attempt replaces the previous automatic results of this API, successes and failures alike.
  await admin.from('refresh_series_results').delete().eq('origin', 'auto').eq('api_source', source);
  const started = Date.now();
  let budget = AUTO_REQUEST_BUDGET;
  let requests = 0;
  let done = 0;
  let halted = false;
  for (let index = 0; index < due.length && budget > 0 && !halted && Date.now() - started < AUTO_TIME_BUDGET_MS; index += CONCURRENCY) {
    const batch = due.slice(index, index + CONCURRENCY).map((item) => ({ seriesId: item.series_id, numbers: item.numbers }));
    const outcomes = await Promise.all(batch.map(async ({ seriesId, numbers }) => {
      try {
        const context = await loadSeriesContext(admin, seriesId);
        const allowed = context.mode === 'series' ? numbers : numbers.slice(0, Math.max(0, budget));
        budget -= context.mode === 'series' ? 1 : allowed.length;
        if (!allowed.length) return null;
        return await refreshSeries(admin, context, { targets: allowed, origin: 'auto', key, keyLoaded: true });
      } catch { return null; }
    }));
    for (const outcome of outcomes) {
      if (!outcome) continue;
      done += 1; requests += outcome.requests; halted ||= outcome.halted;
    }
  }
  const left = due.length - done;
  return finish({ ran: true, series: done, requests, note: `${done} série${done > 1 ? 's' : ''} traitée${done > 1 ? 's' : ''}, ${requests} requête${requests > 1 ? 's' : ''}${halted ? ' — arrêt : quota ou clé' : left > 0 ? ` — ${left} reportée${left > 1 ? 's' : ''} au prochain passage` : ''}` });
}
