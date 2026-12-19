import type { ApiSeriesCard } from './apishort';

export const DRAMAAPI_BASE_URL = 'https://dramaapi.live';
export const DRAMAAPI_PROVIDERS = [
  ['reelshort', 'ReelShort'], ['dramabox', 'DramaBox'], ['moboreels', 'MoboReels'],
  ['netshort2', 'NetShort'], ['vigloo', 'Vigloo'], ['shortmax', 'ShortMax'],
  ['goodshort', 'GoodShort'], ['happyshort', 'HappyShort'], ['joyreels', 'JoyReels'],
  ['kalostv', 'KalosTV'], ['bonustv', 'BonusTV'], ['dramawave', 'DramaWave'],
  ['flickreels', 'FlickReels'], ['raptdrama', 'RaptDrama'], ['dramanova', 'DramaNova'],
  ['pinadrama', 'PineDrama'], ['flextv', 'FlexTV'], ['wetv', 'WeTV'],
  ['velolo', 'Velolo'], ['reelbuzz', 'ReelBuzz'], ['playlet', 'Playlet'], ['freereels', 'FreeReels'],
] as const;

export interface DramaApiSeries {
  id: string;
  title: string;
  description?: string;
  thumbnail?: string;
  cover?: string;
  totalEpisodes: number;
  language: string;
  provider: string;
  genres?: string[];
  tags?: string[];
}

export type DramaApiCard = ApiSeriesCard & { languageCode?: string };

export function dramaApiCard(series: DramaApiSeries): DramaApiCard {
  return {
    externalId: series.id,
    title: series.title,
    poster: series.cover || series.thumbnail || '',
    synopsis: series.description || '',
    episodeCount: series.totalEpisodes || 0,
    tags: series.genres || series.tags || [],
    ...(series.language ? { languageCode: series.language } : {}),
  };
}

/** Documentation returns a flat detail object; older SDK responses wrap it under drama. */
export function normalizeDramaApiDetail(response: unknown, provider: string): DramaApiSeries {
  const object = response && typeof response === 'object' ? response as Record<string, unknown> : {};
  const nested = object['drama'];
  const item = nested && typeof nested === 'object' ? nested as Record<string, unknown> : object;
  if (typeof item['id'] !== 'string' || typeof item['title'] !== 'string') throw new Error('Fiche DramaAPI non valide');
  const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === 'string') : [];
  return {
    id: item['id'], title: item['title'], provider,
    description: typeof item['description'] === 'string' ? item['description'] : '',
    thumbnail: typeof item['thumbnail'] === 'string' ? item['thumbnail'] : '',
    cover: typeof item['cover'] === 'string' ? item['cover'] : '',
    totalEpisodes: typeof item['totalEpisodes'] === 'number' ? item['totalEpisodes'] : 0,
    language: typeof item['language'] === 'string' ? item['language'] : '',
    genres: strings(item['genres'] ?? item['tags']),
  };
}

export function dramaApiEpisodeNumber(episode: { number?: number; episode?: number }, fallback: number): number {
  const number = episode.episode ?? episode.number ?? fallback;
  if (!Number.isInteger(number) || number < 1) throw new Error('Numéro d’épisode DramaAPI non valide');
  return number;
}
