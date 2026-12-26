export type DramaEndpointKind =
  | "trending"
  | "recommend"
  | "new"
  | "popular"
  | "dubbing";

export interface DramaItem {
  bookId: string;
  bookName: string;
  coverUrl: string;
  chapterCount: number;
  introduction: string;
  tags: string[];
  playCountLabel: string;
  badge?: string;
  isDubbedFr?: boolean;
  cast?: string[];
  /** Set for series stored in the app catalogue (imported or manual). */
  seriesId?: string;
  hasSeasons?: boolean;
  downloadEnabled?: boolean;
  scope?: "afro" | "general";
}

export interface DramaEpisode {
  chapterId: string;
  chapterIndex: number;
  chapterName: string;
  isFree: boolean;
  videoUrl: string;
  /** The viewer may watch this episode, even when its link is not loaded yet. Absent on sources without an account check. */
  canWatch?: boolean;
  videoUrl540?: string;
  videoUrl720?: string;
  videoUrl1080?: string;
  durationSec?: number;
  /** The administrator allows downloading this episode. */
  downloadEnabled?: boolean;
}

export interface DramaCatalogResponse {
  trending: DramaItem[];
  recommend: DramaItem[];
  newest: DramaItem[];
  popular: DramaItem[];
  dubbing: DramaItem[];
  source: "live" | "fallback" | "cloud";
  notice?: string;
}

export interface DramaSearchResponse {
  items: DramaItem[];
  source: "live" | "fallback" | "cloud";
}

export interface DramaDetailResponse {
  drama: DramaItem;
  source: "live" | "fallback" | "cloud";
}

export interface DramaEpisodesResponse {
  bookId: string;
  episodes: DramaEpisode[];
  source: "live" | "fallback" | "cloud";
}