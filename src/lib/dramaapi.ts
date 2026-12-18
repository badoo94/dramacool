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
