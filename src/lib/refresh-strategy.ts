// Client-safe rules for renewing provider video links: which providers answer a whole series in one
// request, which need one request per episode, and how a batch of requests is run and judged.
import { DRAMAAPI_PROVIDERS } from './dramaapi';

export type ApiSource = 'apishort' | 'dramaapi';
export type RefreshMode = 'series' | 'episode';

/** APIShort providers whose single answer carries the link of every episode (registry endpoint key). */
export const APISHORT_SERIES_ENDPOINT: Readonly<Record<string, string>> = {
  shortmax: 'episodes', blinkdrama: 'episodes', vibeshort: 'episodes', storyreel: 'episodes', dramarush: 'episodes',
  reelshort: 'episodes', dramabox: 'episodes', flextv: 'episodes', goodshort: 'episodes', flickreels: 'episodes',
  stardusttv: 'episodes', dramabite: 'episodes', cubetv: 'episodes', raptdrama: 'episodes',
  vigloo: 'detail', dramawave: 'detail',
};

/** APIShort providers that only give a link through their per-episode playback endpoint. */
export const APISHORT_EPISODE_ENDPOINT: Readonly<Record<string, string>> = {
  netshort: 'watch', starshort: 'watch', joyreels: 'episode', shortwave: 'unlock',
  microdrama: 'play', melolo: 'video', pinedrama: 'episode',
};

/** How a provider's links are renewed; null when the provider is unknown. */
export function providerMode(source: string, provider: string): RefreshMode | null {
  if (source === 'dramaapi') return DRAMAAPI_PROVIDERS.some(([id]) => id === provider) ? 'episode' : null;
  if (source !== 'apishort') return null;
  if (APISHORT_SERIES_ENDPOINT[provider]) return 'series';
  if (APISHORT_EPISODE_ENDPOINT[provider]) return 'episode';
  return null;
}

/** The `count` episode numbers that follow `from`, in playback order. */
export function aheadNumbers(all: readonly number[], from: number, count: number): number[] {
  return [...all].sort((a, b) => a - b).filter((n) => n > from).slice(0, Math.max(0, count));
}

const HTTP_LINK = /^https?:\/\//i;
/**
 * Episodes after `from` that have no link saved yet: the `count` next ones, or every other episode of the
 * series when `whole` is on. An episode that already has a link is never asked again here, even expired:
 * it is renewed when a viewer opens it.
 */
export function missingAhead(episodes: readonly { number: number; url: string | null }[], from: number, count: number, whole: boolean): number[] {
  const all = episodes.map((episode) => episode.number);
  const wanted = whole ? all.filter((number) => number !== from).sort((a, b) => a - b) : aheadNumbers(all, from, count);
  return wanted.filter((number) => !HTTP_LINK.test(episodes.find((episode) => episode.number === number)?.url ?? ''));
}

/** True once playback reached `percent` % of the episode; never before the duration is known. */
export function reachedPercent(current: number, duration: number, percent: number): boolean {
  return Number.isFinite(duration) && duration > 0 && (current / duration) * 100 >= percent;
}

/** Episode numbers whose link is loaded by the admin's import: the first `count` of `total`. */
export function firstNumbers(total: number, count: number): number[] {
  return Array.from({ length: Math.max(0, Math.min(total, count)) }, (_, index) => index + 1);
}

/** Rows a progressive import saves: every episode of the series, with a link only where one was loaded. */
export function progressiveEpisodes(total: number, titles: readonly string[], links: readonly RefreshLink[]): { title: string; videoUrl: string }[] {
  const byNumber = new Map(links.map((link) => [link.number, link.url]));
  return Array.from({ length: total }, (_, index) => ({ title: titles[index] ?? '', videoUrl: byNumber.get(index + 1) ?? '' }));
}

export type ProviderErrorKind = 'quota' | 'auth' | 'locked' | 'transient' | 'fatal';
/** quota/auth stop the batch, locked episodes are skipped, transient errors are retried once. */
export class ProviderError extends Error {
  kind: ProviderErrorKind;
  constructor(message: string, kind: ProviderErrorKind) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
  }
}
const kindOf = (error: unknown): ProviderErrorKind => (error instanceof ProviderError ? error.kind : 'fatal');
const reasonOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Renouvellement impossible');

export interface RefreshLink { number: number; url: string }
export interface RefreshFailure { number: number; reason: string }
export interface ProviderCalls {
  /** One request returning the links of the whole series. */
  wholeSeries: () => Promise<RefreshLink[]>;
  /** One request returning the link of one episode. */
  episode: (number: number) => Promise<string>;
}
export interface RefreshPlan {
  mode: RefreshMode;
  /** Episodes that must be renewed; in series mode every episode of the series is a target. */
  targets: number[];
  /** Every episode number saved for the series. */
  allNumbers: number[];
  /** Episode the viewer asked for: a provider lock on it is a failure, not a skip. */
  requested?: number;
}
export interface RefreshOutcome {
  links: RefreshLink[];
  failures: RefreshFailure[];
  skipped: number[];
  requests: number;
  /** True when the quota or the key stopped the batch: callers must not send more requests. */
  halted: boolean;
}

const HTTP = /^https?:\/\//i;
const defaultWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs one renewal. Series mode: exactly one request. Episode mode: one request per target, `concurrency` at a time. */
export async function executeRefresh(
  plan: RefreshPlan,
  calls: ProviderCalls,
  options: { concurrency?: number; wait?: (ms: number) => Promise<void> } = {},
): Promise<RefreshOutcome> {
  const wait = options.wait ?? defaultWait;
  const outcome: RefreshOutcome = { links: [], failures: [], skipped: [], requests: 0, halted: false };
  async function attempt<T>(run: () => Promise<T>): Promise<T> {
    outcome.requests += 1;
    try {
      return await run();
    } catch (error) {
      if (kindOf(error) !== 'transient') throw error;
      await wait(600);
      outcome.requests += 1;
      return run();
    }
  }

  if (plan.mode === 'series') {
    const targets = [...new Set(plan.allNumbers)].sort((a, b) => a - b);
    try {
      const received = await attempt(calls.wholeSeries);
      const byNumber = new Map(received.filter((link) => HTTP.test(link.url)).map((link) => [link.number, link.url]));
      for (const number of targets) {
        const url = byNumber.get(number);
        if (url) outcome.links.push({ number, url });
        else outcome.failures.push({ number, reason: 'Lien absent de la réponse du fournisseur' });
      }
    } catch (error) {
      outcome.halted = kindOf(error) === 'quota' || kindOf(error) === 'auth';
      for (const number of targets) outcome.failures.push({ number, reason: reasonOf(error) });
    }
    return outcome;
  }

  const targets = [...new Set(plan.targets)].sort((a, b) => a - b);
  const size = Math.max(1, options.concurrency ?? 4);
  let stop = '';
  for (let index = 0; index < targets.length; index += size) {
    const chunk = targets.slice(index, index + size);
    if (stop) {
      for (const number of chunk) outcome.failures.push({ number, reason: stop });
      continue;
    }
    await Promise.all(chunk.map(async (number) => {
      try {
        const url = await attempt(() => calls.episode(number));
        if (!HTTP.test(url)) throw new ProviderError('Le fournisseur a retourné un lien vidéo invalide', 'fatal');
        outcome.links.push({ number, url });
      } catch (error) {
        const kind = kindOf(error);
        if (kind === 'locked' && number !== plan.requested) { outcome.skipped.push(number); return; }
        if (kind === 'quota' || kind === 'auth') { stop = reasonOf(error); outcome.halted = true; }
        outcome.failures.push({ number, reason: reasonOf(error) });
      }
    }));
  }
  outcome.links.sort((a, b) => a.number - b.number);
  outcome.failures.sort((a, b) => a.number - b.number);
  return outcome;
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value);
const VIDEO_KEYS = ['videoUrl720', 'videoUrl', 'video_url', 'play_url', 'playUrl', 'streamUrl', 'stream_url', 'm3u8', 'hls', 'mp4', 'filePath', 'file_path', 'videoUrl1080', 'videoUrl540'];
const IMAGE = /\.(jpe?g|png|webp|gif|avif)(\?|$)/i;

function findUrl(payload: unknown, keys: readonly string[], depth: number): string {
  if (depth > 6) return '';
  if (Array.isArray(payload)) {
    for (const item of payload) { const found = findUrl(item, keys, depth + 1); if (found) return found; }
    return '';
  }
  if (!isObj(payload)) return '';
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === 'string' && HTTP.test(value.trim()) && !IMAGE.test(value)) return value.trim();
  }
  for (const value of Object.values(payload)) { const found = findUrl(value, keys, depth + 1); if (found) return found; }
  return '';
}

/** Video link of a per-episode playback answer, whatever the provider's nesting; '' when there is none. */
export function extractPlayUrl(payload: unknown): string {
  return findUrl(payload, VIDEO_KEYS, 0) || findUrl(payload, ['url'], 0);
}

/** Identifier of one episode in a provider's episode list (ShortWave unlocks by chapter id, not by number). */
export function chapterIdAt(list: readonly Obj[], number: number): string {
  const item = list[number - 1];
  if (!item) return '';
  for (const key of ['chapter_id', 'chapterId', 'id', 'episode_id', 'episodeId']) {
    const value = item[key];
    if (typeof value === 'string' || typeof value === 'number') return String(value);
  }
  return '';
}
