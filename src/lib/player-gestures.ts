/** Double-tap gestures of the clean-screen player. Browser-safe, no I/O. */
export const SEEK_STEP_SECONDS = 10;
/** Two taps closer than this count as a double tap; a lone tap toggles play/pause after it. */
export const DOUBLE_TAP_MS = 280;

/** Left half of the screen rewinds, right half forwards. */
export function doubleTapSeekSeconds(x: number, width: number): number {
  return x < width / 2 ? -SEEK_STEP_SECONDS : SEEK_STEP_SECONDS;
}

export function seekTarget(current: number, delta: number, duration: number): number {
  const max = Number.isFinite(duration) && duration > 0 ? duration : Number.MAX_SAFE_INTEGER;
  return Math.min(max, Math.max(0, current + delta));
}

/** A vertical swipe shorter than this is ignored. */
export const SWIPE_MIN_PX = 60;

/** Swipe up (finger moves towards the top) plays the next episode (+1), swipe down the previous one (-1). */
export function swipeEpisodeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dy) < SWIPE_MIN_PX || Math.abs(dy) < Math.abs(dx) * 1.5) return 0;
  return dy < 0 ? 1 : -1;
}

export const AUTO_CLEAN_MAX_SECONDS = 120;

/** Idle time before the player hides its interface; null when the admin turned it off (0). */
export function autoCleanDelayMs(seconds: number | null | undefined): number | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(AUTO_CLEAN_MAX_SECONDS, Math.round(seconds)) * 1000;
}

/** How long the episode's cover announces it before the video starts. */
export const EPISODE_INTRO_MS = 5000;

/** Frames per second used to name the frame under the finger (browsers do not expose a video's real rate). */
export const SCRUB_FPS = 30;

/** Position, snapped to the nearest frame, the video jumps to if the finger is lifted at x on the progress bar. */
export function scrubSeconds(x: number, left: number, width: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0 || width <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, (x - left) / width));
  return Math.min(duration, Math.round(ratio * duration * SCRUB_FPS) / SCRUB_FPS);
}

/** Minutes, seconds and frame of a position: 134.6 s → "02:14:18". */
export function scrubTimecode(seconds: number): string {
  const frames = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * SCRUB_FPS) : 0;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(frames / (60 * SCRUB_FPS)))}:${pad(Math.floor(frames / SCRUB_FPS) % 60)}:${pad(frames % SCRUB_FPS)}`;
}
