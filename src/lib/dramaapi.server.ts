import DramaAPI, { DramaAPIError, type Episode } from 'dramaapi';
import { ProviderError } from './refresh-strategy';

export function dramaApiClient(key: string | undefined): DramaAPI {
  if (!key) throw new ProviderError('Aucune clé DramaAPI enregistrée', 'auth');
  return new DramaAPI(key, { timeout: 30000 });
}

/** 503 means the episode is locked at the provider: skipped, never retried. 502 and network errors are retried once. */
export function dramaApiProviderError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  const message = dramaApiError(error);
  if (!(error instanceof DramaAPIError)) return new ProviderError(message, 'fatal');
  const kind = error.code === 429 ? 'quota' : error.code === 401 ? 'auth' : error.code === 503 ? 'locked' : error.code === 502 || error.code === 0 ? 'transient' : 'fatal';
  return new ProviderError(message, kind);
}

export function dramaApiError(error: unknown): string {
  if (error instanceof DramaAPIError) {
    if (error.code === 401) return 'Clé DramaAPI refusée ou expirée';
    if (error.code === 429) return 'Quota DramaAPI épuisé pour la fenêtre en cours';
    if (error.code === 503) return 'Épisode verrouillé ou supprimé chez le fournisseur (503)';
    if (error.code === 404) return 'Série ou épisode introuvable chez le fournisseur (404)';
    if (error.code === 502) return 'Service DramaAPI temporairement indisponible (502)';
    if (error.code === 0) return 'DramaAPI injoignable ou délai dépassé';
    return `DramaAPI : ${error.message}`;
  }
  return error instanceof Error ? error.message : 'Erreur DramaAPI inconnue';
}

export async function allDramaApiEpisodes(client: DramaAPI, provider: string, seriesId: string): Promise<Episode[]> {
  const episodes: Episode[] = [];
  for (let page = 1; page <= 20; page++) {
    const response = await client.episodes(provider, seriesId, { page, limit: 500 });
    episodes.push(...response.episodes);
    if (!response.hasMore) return episodes;
  }
  throw new Error('Pagination DramaAPI trop longue : import interrompu');
}

/** The hosting runtime allows six outbound calls at once; four leaves room for database writes. */
export async function inChunks<T, R>(items: T[], fn: (item: T) => Promise<R>, size = 4): Promise<R[]> {
  const output: R[] = [];
  for (let index = 0; index < items.length; index += size) {
    output.push(...await Promise.all(items.slice(index, index + size).map(fn)));
  }
  return output;
}
