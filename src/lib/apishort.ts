// Client-safe APIShort registry helpers (no secrets here).
import registry from "./apishort-registry.json";

export interface ApiEndpoint {
  method: string;
  path: string;
  params?: string[];
}
export interface ApiProvider {
  id: string;
  name: string;
  base: string;
  endpoints: Record<string, ApiEndpoint>;
}

export const APISHORT_BASE_URL = "https://apishort.com";

// Display order matches the admin grid.
const ORDER = [
  "shortmax", "reelshort", "dramabox", "goodshort", "flextv", "netshort", "vigloo", "blinkdrama",
  "vibeshort", "storyreel", "dramarush", "dramawave", "flickreels", "stardusttv", "dramabite",
  "starshort", "microdrama", "melolo", "shortwave", "cubetv", "pinedrama", "raptdrama", "joyreels",
];

const platforms = (registry as { platforms: Record<string, Omit<ApiProvider, "id">> }).platforms;

export const PROVIDERS: ApiProvider[] = ORDER.filter((id) => platforms[id]).map((id) => ({
  id,
  ...platforms[id]!,
}));

export function getProvider(id: string): ApiProvider | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

const TRENDING_KEYS = ["trending", "popular", "hot", "foryou", "latest", "home", "browse", "rank", "list", "all", "programs", "new", "newest"];
const EPISODE_KEYS = ["episodes", "alleps", "chapters", "episode", "dramas"];

export function trendingEndpointKey(p: ApiProvider): string | undefined {
  return TRENDING_KEYS.find((k) => p.endpoints[k]);
}
export function episodesEndpointKey(p: ApiProvider): string | undefined {
  return EPISODE_KEYS.find((k) => p.endpoints[k]) ?? (p.endpoints["detail"] ? "detail" : undefined);
}

// Endpoints that do not return a list of series (languages, details, episodes, playback, filters).
const NON_LISTING_KEYS = new Set([
  "languages", "detail", "book", "episodes", "chapters", "episode", "watch", "play", "video", "unlock",
  "stats", "scores", "filters", "nav", "tabs", "categories",
]);
const SEARCH_PARAMS = new Set(["q", "query", "keyword"]);
const FIELD_DEFAULTS: Record<string, string> = {
  lang: "fr", locale: "fr", page: "1", p: "1", classify: "terpopuler", tab: "1", offset: "0",
  limit: "30", size: "30", count: "30", pageSize: "30", page_size: "30", per_page: "30",
};

/** Endpoints of a provider that can be queried from the admin console to list series. */
export function listingEndpointKeys(p: ApiProvider): string[] {
  return Object.keys(p.endpoints).filter((k) => !NON_LISTING_KEYS.has(k));
}

export interface EndpointField {
  name: string;
  required: boolean;
  defaultValue: string;
}

/** Fields of one endpoint: path placeholders first, then query parameters, as declared in the registry. */
export function endpointFields(ep: ApiEndpoint): EndpointField[] {
  const inPath = [...ep.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? "");
  const names = [...inPath, ...(ep.params ?? []).filter((n) => !inPath.includes(n))];
  return names.map((name) => {
    const defaultValue = FIELD_DEFAULTS[name] ?? "";
    return { name, defaultValue, required: SEARCH_PARAMS.has(name) || (inPath.includes(name) && !defaultValue) };
  });
}

/** Path and query string of a request, without host or key. Empty values are left out. */
export function endpointUrlPath(p: ApiProvider, endpointKey: string, values: Record<string, string>): string {
  const ep = p.endpoints[endpointKey];
  if (!ep) return "";
  const used = new Set<string>();
  const path = ep.path.replace(/\{(\w+)\}/g, (_, name: string) => {
    used.add(name);
    return encodeURIComponent(values[name] ?? values["id"] ?? (name === "page" ? "1" : ""));
  });
  const qs = new URLSearchParams();
  for (const name of ep.params ?? []) {
    const v = values[name];
    if (!used.has(name) && v !== undefined && v !== "") qs.set(name, v);
  }
  const query = qs.toString();
  return `${p.base}${path}${query ? `?${query}` : ""}`;
}

export interface ApiSeriesCard {
  externalId: string;
  title: string;
  poster: string;
  synopsis: string;
  episodeCount: number;
  tags: string[];
}

export interface ApiEpisodeRow {
  number: number;
  title: string;
  videoUrl: string;
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);

function pick(o: Obj, keys: string[]): unknown {
  for (const k of keys) {
    const v = o[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

/** Find the largest array of objects anywhere in the payload (depth-limited). */
export function findItemArray(payload: unknown, depth = 0): Obj[] {
  if (Array.isArray(payload)) {
    const objs = payload.filter(isObj);
    // Nested modules (e.g. home sections): flatten their inner lists.
    const nested = objs.flatMap((o) => findItemArray(pick(o, ["list", "items", "books", "dramas", "videos", "data"]), depth + 1));
    return objs.some((o) => pick(o, ID_KEYS) && pick(o, TITLE_KEYS)) ? objs : nested.length ? nested : objs;
  }
  if (!isObj(payload) || depth > 4) return [];
  let best: Obj[] = [];
  for (const v of Object.values(payload)) {
    const found = findItemArray(v, depth + 1);
    if (found.length > best.length) best = found;
  }
  return best;
}

const ID_KEYS = ["bookId", "book_id", "id", "series_id", "seriesId", "vid", "drama_id", "dramaId", "shortPlayId", "playlet_id", "key"];
const TITLE_KEYS = ["bookName", "title", "name", "book_title", "series_name", "seriesName", "shortPlayName", "drama_name"];
const POSTER_KEYS = ["coverWap", "cover", "coverUrl", "cover_url", "poster", "bookCover", "book_pic", "image", "img", "thumbnail", "vertical_cover", "pic"];

export function normalizeSeries(o: Obj): ApiSeriesCard | null {
  const id = pick(o, ID_KEYS);
  const title = pick(o, TITLE_KEYS);
  if (id === undefined || title === undefined) return null;
  const tagsRaw = pick(o, ["tags", "tagNames", "tag_list", "genres", "categories"]);
  const tags = Array.isArray(tagsRaw)
    ? tagsRaw.map((t) => (isObj(t) ? String(pick(t, ["name", "title"]) ?? "") : String(t))).filter(Boolean).slice(0, 4)
    : [];
  return {
    externalId: String(id),
    title: String(title).trim(),
    poster: String(pick(o, POSTER_KEYS) ?? ""),
    synopsis: String(pick(o, ["introduction", "intro", "description", "desc", "synopsis", "summary"]) ?? ""),
    episodeCount: Number(pick(o, ["chapterCount", "totalEpisodes", "episode_count", "episodeCount", "total", "chapter_count", "episodes_count"])) || 0,
    tags,
  };
}

const COUNT_KEYS = ["chapterCount", "totalEpisodes", "episode_count", "episodeCount", "total_episodes", "chapter_count", "episodes_count", "episode_total", "totalEpisode"];
/** Number of episodes a series page announces, wherever the provider nests it; 0 when it says nothing. */
export function announcedEpisodeCount(payload: unknown, depth = 0): number {
  if (depth > 4 || !isObj(payload)) return 0;
  const own = Number(pick(payload, COUNT_KEYS));
  if (Number.isInteger(own) && own > 0) return own;
  for (const value of Object.values(payload)) { const found = announcedEpisodeCount(value, depth + 1); if (found) return found; }
  return 0;
}

const VIDEO_URL = /^https?:\/\//i;
export const hasVideo = (e: ApiEpisodeRow): boolean => VIDEO_URL.test(e.videoUrl);

const filePathOf = (o: Obj): unknown => pick(o, ["filePath", "file_path"]);
const qualityVideos = (o: Obj): Obj[] => (Array.isArray(o["videos"]) ? o["videos"].filter(isObj).filter((v) => typeof filePathOf(v) === "string") : []);

/** Largest array whose items each carry their links in a `videos` list (GoodShort: videos[].filePath). */
function findQualityEpisodeArray(payload: unknown, depth = 0): Obj[] {
  if (depth > 5) return [];
  if (Array.isArray(payload)) {
    const objs = payload.filter(isObj);
    if (objs.length && objs.every((o) => Array.isArray(o["videos"])) && objs.some((o) => qualityVideos(o).length)) return objs;
    return objs.reduce<Obj[]>((best, o) => { const found = findQualityEpisodeArray(o, depth + 1); return found.length > best.length ? found : best; }, []);
  }
  if (!isObj(payload)) return [];
  return Object.values(payload).reduce<Obj[]>((best, v) => { const found = findQualityEpisodeArray(v, depth + 1); return found.length > best.length ? found : best; }, []);
}
function qualityUrl(o: Obj): unknown {
  const videos = qualityVideos(o);
  const preferred = videos.find((v) => /720/.test(String(pick(v, ["quality", "type", "definition"]) ?? ""))) ?? videos[0];
  return preferred ? filePathOf(preferred) : undefined;
}

/** Episodes in playback order, numbered from 1 even when the provider counts from 0. */
export function normalizeEpisodes(payload: unknown): ApiEpisodeRow[] {
  const grouped = findQualityEpisodeArray(payload);
  const list = grouped.length ? grouped : findItemArray(payload);
  const rows = list.map((o, idx) => {
    let url = pick(o, ["videoUrl720", "videoUrl", "video_url", "play_url", "playUrl", "m3u8", "url", "mp4", "hls", "videoUrl1080", "videoUrl540", "filePath", "file_path"]) ?? qualityUrl(o);
    if (isObj(url)) url = pick(url, ["720p", "1080p", "540p", "url"]);
    const raw = pick(o, ["chapterIndex", "episode", "episode_no", "ep", "index", "number", "serial_number"]);
    const num = raw === undefined ? NaN : Number(raw);
    return { idx, num, title: pick(o, ["chapterName", "title", "name"]), videoUrl: typeof url === "string" ? url.trim() : "" };
  });
  const numbered = rows.length > 0 && rows.every((r) => Number.isInteger(r.num) && r.num >= 0);
  const offset = numbered && rows.some((r) => r.num === 0) ? 1 : 0;
  return rows
    .map((r) => {
      const number = numbered ? r.num + offset : r.idx + 1;
      return { number, title: String(r.title ?? `Épisode ${number}`), videoUrl: r.videoUrl };
    })
    .sort((a, b) => a.number - b.number);
}
