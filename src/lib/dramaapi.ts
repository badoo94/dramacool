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

export interface DramaApiEndpoint { key: string; method: 'GET'; path: string; label: string; fields: string[]; listing: boolean; note?: string }
/** Routes of every DramaAPI provider, as the console presents them. Only the listing routes are sent from the console. */
export const DRAMAAPI_ENDPOINTS: readonly DramaApiEndpoint[] = [
  { key: 'home', method: 'GET', path: '/{provider}/api/v1/home', label: 'Catalogue', fields: ['lang', 'page', 'limit'], listing: true },
  { key: 'search', method: 'GET', path: '/api/v1/search', label: 'Recherche', fields: ['keyword', 'lang', 'page', 'limit'], listing: true },
  { key: 'detail', method: 'GET', path: '/{provider}/api/v1/detail/{id}', label: 'Fiche de la série', fields: [], listing: false, note: 'Appelée par « Détails et synopsis » et par l’import.' },
  { key: 'episodes', method: 'GET', path: '/{provider}/api/v1/episodes/{id}', label: 'Liste des épisodes', fields: [], listing: false, note: 'Ne contient aucun lien vidéo ; appelée par l’import.' },
  { key: 'play', method: 'GET', path: '/{provider}/api/v1/play/{id}/{ep}', label: 'Lecture d’un épisode', fields: [], listing: false, note: 'Seule route qui donne un lien vidéo, valable environ 1 h : une requête par épisode, à l’import comme au renouvellement.' },
];

/** Path and query string a console request will use, without host or key. */
export function dramaApiEndpointUrl(endpoint: DramaApiEndpoint, provider: string, values: Record<string, string>): string {
  const path = endpoint.path.replace('{provider}', provider);
  const query = new URLSearchParams();
  if (endpoint.key === 'search') query.set('provider', provider);
  for (const field of endpoint.fields) { const value = values[field]?.trim(); if (value) query.set(field, value); }
  const text = query.toString();
  return `${path}${text ? `?${text}` : ''}`;
}
