import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface EpisodeComment {
  id: string;
  author: string;
  body: string;
  mine: boolean;
}
export interface EpisodeSocial {
  likes: number;
  liked: boolean;
  comments: EpisodeComment[];
  /** False when the admin hid comments for this episode. */
  commentsEnabled?: boolean;
}
export const EMPTY_SOCIAL: EpisodeSocial = { likes: 0, liked: false, comments: [] };
export const COMMENT_MAX_LENGTH = 500;

/** Likes and messages of an episode as the database returns them (admin defaults + users'). */
export function parseSocial(value: unknown): EpisodeSocial {
  if (!value || typeof value !== "object") return EMPTY_SOCIAL;
  const raw = value as Record<string, unknown>;
  const list = Array.isArray(raw["comments"]) ? raw["comments"] : [];
  return {
    likes: typeof raw["likes"] === "number" && raw["likes"] > 0 ? Math.round(raw["likes"]) : 0,
    liked: raw["liked"] === true,
    comments: list.flatMap((item): EpisodeComment[] => {
      if (!item || typeof item !== "object") return [];
      const c = item as Record<string, unknown>;
      if (typeof c["id"] !== "string" || typeof c["body"] !== "string") return [];
      return [{ id: c["id"], body: c["body"], author: typeof c["author"] === "string" && c["author"] ? c["author"] : "Utilisateur", mine: c["mine"] === true }];
    }),
  };
}

/** Whether the admin set this episode's starting likes and default messages. */
export interface SocialConfig {
  likesSet: boolean;
  commentsSet: boolean;
}
export function parseSocialConfig(value: unknown): SocialConfig {
  if (!value || typeof value !== "object") return { likesSet: true, commentsSet: true };
  const raw = value as Record<string, unknown>;
  return { likesSet: raw["base_likes"] !== 0, commentsSet: raw["default_comments"] !== 0 };
}

const DEFAULT_AUTHORS = ["Awa", "Moussa", "Fatou", "Koffi", "Aïcha", "Ibrahim", "Mariam", "Serge", "Nadège", "Yao", "Binta", "Christelle", "Ousmane", "Grâce", "Didier", "Aminata", "Junior", "Estelle", "Cheikh", "Prisca"] as const;
const DEFAULT_MESSAGES = [
  "Cet épisode est incroyable !", "L'intrigue devient folle 😱", "Je ne m'attendais pas à ça du tout.", "Vivement la suite !", "Quelle actrice, elle joue trop bien.",
  "J'ai regardé deux fois tellement c'est bon.", "Ça me rappelle une histoire vraie…", "Le suspense est insoutenable.", "Il mérite tout ce qui lui arrive 😂", "Trop d'émotions dans cet épisode.",
  "Qui d'autre a pleuré ?", "La fin m'a laissé sans voix.", "Meilleure série du moment.", "Je valide à 100 %.", "Elle est trop forte cette femme 👏",
  "On veut l'épisode suivant !", "Je savais qu'il mentait depuis le début.", "Franchement bravo à l'équipe.", "Cette scène, je l'ai sentie venir.", "Mon épisode préféré jusqu'ici ❤️",
  "Je n'arrive plus à m'arrêter.", "La belle-mère m'énerve trop 😤", "Quel retournement de situation !", "Ça promet pour la suite.",
] as const;
export const DEFAULT_LIKES_MIN = 1200;
export const DEFAULT_LIKES_MAX = 48000;
export const DEFAULT_COMMENTS_MIN = 4;
export const DEFAULT_COMMENTS_MAX = 12;

/** Repeatable random numbers drawn from the episode's identifier: an episode always shows the same defaults. */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * An episode the admin has not set up gets its own default likes and messages, in amounts
 * that differ from one episode to the next; users' likes and messages are added on top.
 * As soon as the admin sets likes or messages for the episode, his values replace the defaults.
 */
export function applyEpisodeDefaults(episodeId: string, social: EpisodeSocial, config: SocialConfig): EpisodeSocial {
  if (!episodeId || (config.likesSet && config.commentsSet)) return social;
  const rnd = seeded(episodeId);
  const likes = DEFAULT_LIKES_MIN + Math.floor(rnd() * (DEFAULT_LIKES_MAX - DEFAULT_LIKES_MIN + 1));
  const count = DEFAULT_COMMENTS_MIN + Math.floor(rnd() * (DEFAULT_COMMENTS_MAX - DEFAULT_COMMENTS_MIN + 1));
  const pool = DEFAULT_MESSAGES.map((body) => ({ body, key: rnd() })).sort((a, b) => a.key - b.key).slice(0, count);
  const generated = pool.map((m, i): EpisodeComment => ({
    id: `auto-${i}`,
    author: DEFAULT_AUTHORS[Math.floor(rnd() * DEFAULT_AUTHORS.length)] ?? "Utilisateur",
    body: m.body,
    mine: false,
  }));
  return {
    ...social,
    likes: config.likesSet ? social.likes : social.likes + likes,
    comments: config.commentsSet ? social.comments : [...social.comments, ...generated],
  };
}

/** 950 → "950", 52 300 → "52,3 k", 1 200 000 → "1,2 M". */
export function formatCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n < 1000) return String(Math.round(n));
  const [value, unit] = n < 1_000_000 ? [n / 1000, "k"] : [n / 1_000_000, "M"];
  return `${(Math.floor(value * 10) / 10).toFixed(1).replace(/\.0$/, "").replace(".", ",")} ${unit}`;
}

export function episodeSocialQuery(episodeId: string) {
  return queryOptions({
    queryKey: ["episode-social", episodeId],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("episode_social", { _episode_id: episodeId });
      if (error) throw error;
      const social = parseSocial(data);
      if (commentsDisabled(data)) return { ...social, comments: [], commentsEnabled: false };
      return applyEpisodeDefaults(episodeId, social, parseSocialConfig(data));
    },
  });
}

/** Whether the admin turned off comments for this episode. */
export function commentsDisabled(value: unknown): boolean {
  return !!value && typeof value === "object" && (value as Record<string, unknown>)["comments_enabled"] === false;
}
