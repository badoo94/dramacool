/** Rules for the device back button inside the app. Browser-safe, no I/O. */
export type BackStep = "paywall" | "episodes" | "player" | "detail" | "tab" | "exit";

/**
 * What the device back button does: it closes the top-most open window first,
 * then returns to the previous tab; only when nothing is left does it ask to leave the app.
 */
export function backStep(input: { paywall: boolean; episodes: boolean; player: boolean; detail: boolean; tabHistory: number }): BackStep {
  if (input.paywall) return "paywall";
  if (input.episodes) return "episodes";
  if (input.player) return "player";
  if (input.detail) return "detail";
  return input.tabHistory > 0 ? "tab" : "exit";
}

const TAB_HISTORY_MAX = 30;

/** Tabs visited before the current one; opening the tab already shown adds nothing. */
export function pushTab<T>(history: readonly T[], current: T, next: T): T[] {
  if (current === next) return [...history];
  return [...history, current].slice(-TAB_HISTORY_MAX);
}

/** How many back presses the app can absorb before the exit question: one per open window plus one per earlier tab. */
export function backDepth(input: { paywall: boolean; episodes: boolean; player: boolean; detail: boolean; tabHistory: number }): number {
  return [input.paywall, input.episodes, input.player, input.detail].filter(Boolean).length + Math.max(0, input.tabHistory);
}

/**
 * Browser history kept one entry above the base per back press the app can absorb, plus one
 * guard entry so that the last back press lands on the base and asks before leaving.
 * `position` is the entry currently shown (0 = base); returns how many entries to add or to step back.
 */
export function historyPlan(position: number, depth: number): { push: number; back: number } {
  const want = 1 + Math.max(0, depth);
  return { push: Math.max(0, want - position), back: Math.max(0, position - want) };
}
