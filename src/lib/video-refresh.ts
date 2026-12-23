export const DEFAULT_VIDEO_REFRESH_SECONDS = 3600;

/** StardustTV links observed by the app have no expiry token; every other source defaults to one hour. */
export function defaultRefreshSeconds(apiSource: string, provider: string): number {
  return apiSource === 'apishort' && provider === 'stardusttv' ? 0 : DEFAULT_VIDEO_REFRESH_SECONDS;
}

export function effectiveRefreshSeconds(apiSource: string, provider: string, configured: number | undefined): number {
  return configured ?? defaultRefreshSeconds(apiSource, provider);
}

/** A zero delay means permanent links. Missing expiry uses the last refresh (or import) date. */
export function videoIsExpired(
  video: { video_expires_at: string | null; video_refreshed_at: string | null; created_at: string },
  refreshSeconds: number,
  now = new Date(),
): boolean {
  if (refreshSeconds <= 0) return false;
  if (video.video_expires_at) return new Date(video.video_expires_at).getTime() <= now.getTime();
  const base = video.video_refreshed_at || video.created_at;
  return new Date(base).getTime() + refreshSeconds * 1000 <= now.getTime();
}

export function nextVideoExpiry(refreshSeconds: number, from = new Date()): string | null {
  return refreshSeconds > 0 ? new Date(from.getTime() + refreshSeconds * 1000).toISOString() : null;
}
