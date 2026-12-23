/** Percentage of `part` over `total`, rounded; 0 when there is nothing to compare. */
export function ratioPercent(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

/** Readable comparison, e.g. "5 inscriptions sur 10 visites · 3 premium". */
export function funnelComparison(visits: number, signups: number, premium: number): string {
  const s = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
  return `${s(signups, "inscription")} sur ${s(visits, "visite")} · ${premium} premium`;
}

/** Where a visit comes from: utm_source, else the referring site, else direct. */
export function visitSource(search: string, referrer: string, ownHost: string): string {
  const utm = new URLSearchParams(search).get("utm_source");
  if (utm) return utm.slice(0, 60);
  try {
    if (referrer) { const h = new URL(referrer).hostname.replace(/^www\./, ""); if (h && h !== ownHost) return h; }
  } catch { /* ignore */ }
  return "Accès direct";
}
