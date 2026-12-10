/** Rules for unlocking a locked episode and for ad buttons. Browser-safe, no I/O. */
export type AdCtaType = "url" | "whatsapp";
export interface AdCreative {
  viewId: string;
  adId: string;
  title: string;
  mediaType: "image" | "video";
  mediaUrl: string;
  ctaLabel: string;
  ctaType: AdCtaType;
  ctaTarget: string;
  /** Seconds an image ad stays up before the episode button appears (set by the admin). */
  displaySeconds: number;
  /** Video second when the clean screen starts; 0 means manual activation only. */
  cleanSeconds: number;
}

/** Shortest time any ad stays on screen before the episode opens (the database enforces it too). */
export const AD_MIN_SECONDS = 5;
export const AD_IMAGE_SECONDS_MIN = 1;
export const AD_IMAGE_SECONDS_MAX = 120;

export function clampAdSeconds(value: number): number {
  if (!Number.isFinite(value)) return AD_MIN_SECONDS;
  return Math.min(AD_IMAGE_SECONDS_MAX, Math.max(AD_IMAGE_SECONDS_MIN, Math.round(value)));
}

/**
 * Seconds left before the "watch the episode" button appears; 0 means it is shown.
 * An image waits for the admin's duration. A video waits for its end (null while it plays);
 * a video that cannot play falls back to the minimum delay.
 */
export function adWaitSeconds(input: {
  mediaType: "image" | "video";
  displaySeconds: number;
  elapsed: number;
  ended: boolean;
  failed: boolean;
}): number | null {
  if (input.mediaType === "image") return Math.max(0, clampAdSeconds(input.displaySeconds) - input.elapsed);
  if (!input.ended && !input.failed) return null;
  return Math.max(0, AD_MIN_SECONDS - input.elapsed);
}

/** Automatic clean screen starts at the admin-set video second and always ends with the video. */
export function shouldAutoCleanAd(input: {
  mediaType: "image" | "video";
  cleanSeconds: number;
  currentTime: number;
  ended: boolean;
  failed: boolean;
}): boolean {
  return input.mediaType === "video" && !input.ended && !input.failed && input.cleanSeconds > 0 && input.currentTime >= input.cleanSeconds;
}

/** Per-series unlock limits (points and ads are counted separately; defaults 5 + 5). */
export const DEFAULT_SERIES_UNLOCK_LIMIT = 5;
export interface SeriesUnlockStatus { pointsLimit: number; adLimit: number; pointsUsed: number; adUsed: number }
export function unlockLimitsLeft(s: SeriesUnlockStatus | null | undefined): { points: boolean; ad: boolean } {
  if (!s) return { points: true, ad: true };
  return { points: s.pointsUsed < s.pointsLimit, ad: s.adUsed < s.adLimit };
}

/**
 * How a locked episode opens: VIP or already unlocked plays directly, enough points
 * free ad unlocks are used first while the series' ad limit allows it and an ad is active,
 * then enough points are spent automatically; once both are used up, only the VIP plan remains.
 */
export function unlockPath(input: { hasAccess: boolean; coins: number; cost: number; pointsLeft?: boolean; adLeft?: boolean }): "open" | "points" | "ad" | "paywall" | "vip" {
  if (input.hasAccess) return "open";
  const pointsLeft = input.pointsLeft ?? true;
  const adLeft = input.adLeft ?? true;
  if (adLeft) return "ad";
  if (pointsLeft && input.coins >= input.cost) return "points";
  // Points still allowed but balance too low: the plain paywall (earn points or VIP).
  return pointsLeft ? "paywall" : "vip";
}

export function normalizeWhatsapp(value: string): string {
  return value.replace(/\D/g, "");
}

/** Link behind an ad button: an https page, or WhatsApp's own link that opens the app on a phone. */
export function adCtaHref(ad: { ctaType: AdCtaType; ctaTarget: string }): string | null {
  if (ad.ctaType === "whatsapp") {
    const digits = normalizeWhatsapp(ad.ctaTarget);
    return /^\d{6,15}$/.test(digits) ? `https://wa.me/${digits}` : null;
  }
  try {
    const url = new URL(ad.ctaTarget);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
