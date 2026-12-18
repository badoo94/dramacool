import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { apishortRequest, resolveApishortKey } from './apishort.server';
import { episodesEndpointKey, getProvider, hasVideo, normalizeEpisodes } from './apishort';
import { dramaApiClient, dramaApiError, resolveDramaApiKey } from './dramaapi.server';
import { effectiveRefreshSeconds, nextVideoExpiry } from './video-refresh';

export type AdminClient = SupabaseClient<Database>;
type EpisodeRow = Database['public']['Tables']['episodes']['Row'];
type SeriesRow = Database['public']['Tables']['series']['Row'];
export interface RefreshKeys { apishortKey?: string; dramaApiKey?: string; userId?: string }
export interface RefreshTarget { episode: EpisodeRow; series: SeriesRow }

export async function readRefreshTarget(admin: AdminClient, episodeId: string): Promise<RefreshTarget> {
  const { data: episode, error } = await admin.from('episodes').select('*').eq('id', episodeId).single();
  if (error || !episode) throw new Error('Épisode introuvable');
  const { data: series, error: seriesError } = await admin.from('series').select('*').eq('id', episode.series_id).single();
  if (seriesError || !series) throw new Error('Série introuvable');
  return { episode, series };
}

export async function providerSeconds(admin: AdminClient, apiSource: string, provider: string): Promise<number> {
  const { data } = await admin.from('provider_refresh_settings').select('refresh_seconds')
    .eq('api_source', apiSource).eq('provider', provider).maybeSingle();
  return effectiveRefreshSeconds(apiSource, provider, data?.refresh_seconds);
}

async function recordAttempt(admin: AdminClient, target: RefreshTarget, status: 'success' | 'error', error = '') {
  await admin.from('video_refresh_attempts').insert({
    episode_id: target.episode.id, series_id: target.series.id, api_source: target.series.source,
    provider: target.series.provider ?? '', series_title: target.series.title,
    episode_number: target.episode.number, status, error: error.slice(0, 800),
  });
}

/** Refreshes one existing row in place: its UUID, unlocks, likes, comments and share URL never change. */
export async function refreshEpisodeWithAdmin(admin: AdminClient, episodeId: string, keys: RefreshKeys = {}) {
  const target = await readRefreshTarget(admin, episodeId);
  const { episode, series } = target;
  const provider = series.provider ?? '';
  const externalId = series.external_id ?? '';
  const seconds = await providerSeconds(admin, series.source, provider);
  try {
    if (!provider || !externalId) throw new Error('Cette série manuelle ne possède pas de source API');
    let url = '';
    if (series.source === 'dramaapi') {
      const play = await dramaApiClient(keys.dramaApiKey).play(provider, externalId, episode.number);
      url = play.streamUrl;
    } else if (series.source === 'apishort') {
      const definition = getProvider(provider);
      const endpoint = definition && episodesEndpointKey(definition);
      if (!definition || !endpoint) throw new Error('Ce fournisseur APIShort ne propose pas de renouvellement');
      const values: Record<string, string> = { lang: 'fr', locale: 'fr' };
      for (const field of ['bookId', 'id', 'series_id', 'vid', 'seriesId']) values[field] = externalId;
      const scope = keys.apishortKey?.trim() ? `local:${keys.userId ?? 'admin'}` : 'server';
      const raw = await apishortRequest(provider, endpoint, values, resolveApishortKey(keys.apishortKey), scope, 30000);
      const episodes = normalizeEpisodes(raw);
      const match = episodes[episode.number - 1];
      if (!match || !hasVideo(match)) throw new Error(`APIShort n’a pas retourné de vidéo pour l’épisode ${episode.number}`);
      url = match.videoUrl;
    } else throw new Error('Seules les vidéos APIShort et DramaAPI peuvent être renouvelées');
    if (!/^https?:\/\//i.test(url)) throw new Error('Le fournisseur a retourné un lien vidéo invalide');
    const refreshedAt = new Date().toISOString();
    const expiresAt = nextVideoExpiry(seconds);
    const { error } = await admin.from('episodes').update({ video_url: url, video_refreshed_at: refreshedAt, video_expires_at: expiresAt }).eq('id', episode.id);
    if (error) throw new Error('La nouvelle vidéo n’a pas pu être enregistrée');
    await recordAttempt(admin, target, 'success');
    return { url, refreshedAt, expiresAt };
  } catch (error) {
    const message = series.source === 'dramaapi' ? dramaApiError(error) : error instanceof Error ? error.message : 'Renouvellement impossible';
    await recordAttempt(admin, target, 'error', message);
    throw new Error(message);
  }
}
