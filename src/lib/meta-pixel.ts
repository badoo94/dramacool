type Fbq = ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; version?: string; callMethod?: (...a: unknown[]) => void; push?: unknown };
declare global { interface Window { fbq?: Fbq; _fbq?: Fbq } }

/** Loads the official Meta script once and initialises the Pixel. */
export function initPixel(pixelId: string) {
  if (typeof window === "undefined" || !pixelId) return;
  if (!window.fbq) {
    const f = function (...args: unknown[]) { if (f.callMethod) f.callMethod(...args); else f.queue!.push(args); } as Fbq;
    f.queue = []; f.loaded = true; f.version = "2.0"; f.push = f;
    window.fbq = f; window._fbq = f;
    const s = document.createElement("script");
    s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  }
  window.fbq("init", pixelId);
}
export function track(event: string, data?: Record<string, unknown>, eventId?: string) {
  window.fbq?.("track", event, data ?? {}, eventId ? { eventID: eventId } : {});
}
export function readCookie(name: string): string | undefined {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m?.[1] ? decodeURIComponent(m[1]) : undefined;
}
/** "1 500 FCFA" -> 1500 */
export function priceValue(label: string): number {
  const n = Number((label || "").replace(/[^\d]/g, ""));
  return Number.isFinite(n) ? n : 0;
}
