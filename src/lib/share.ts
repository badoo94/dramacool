/** Share links for an episode. Browser-safe, no I/O. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Landing address that opens one episode and carries the sharer's invitation code. */
export function episodeShareUrl(origin: string, seriesId: string, episodeNumber: number, referralCode?: string | null): string {
  const url = new URL("/", origin);
  url.searchParams.set("serie", seriesId);
  url.searchParams.set("ep", String(Math.max(1, Math.round(episodeNumber))));
  if (referralCode && /^[A-Za-z0-9]{4,16}$/.test(referralCode)) url.searchParams.set("ref", referralCode);
  return url.href;
}

/** Reads the series and episode of a shared link; null when the link names no valid series. */
export function parseShareTarget(search: { serie?: unknown; ep?: unknown }): { seriesId: string; episodeIndex: number } | null {
  if (typeof search.serie !== "string" || !UUID.test(search.serie)) return null;
  const ep = Number(search.ep);
  return { seriesId: search.serie, episodeIndex: Number.isInteger(ep) && ep >= 1 ? ep - 1 : 0 };
}

export interface ShareTarget {
  id: "whatsapp" | "facebook" | "telegram" | "x";
  label: string;
  href: string;
}

export function shareTargets(url: string, text: string): ShareTarget[] {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return [
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { id: "telegram", label: "Telegram", href: `https://t.me/share/url?url=${u}&text=${t}` },
    { id: "x", label: "X", href: `https://twitter.com/intent/tweet?url=${u}&text=${t}` },
  ];
}
