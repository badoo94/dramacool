import { useCallback, useEffect, useRef, useState } from "react";
import { historyPlan } from "@/lib/nav-rules";

const KEY = "appGuard";

/** Position of the entry shown: 0 = base, 1 = guard, above = one per back press the app absorbs. */
function readPosition(): number | null {
  const state: unknown = window.history.state;
  if (!state || typeof state !== "object") return null;
  const value = (state as Record<string, unknown>)[KEY];
  return typeof value === "number" ? value : null;
}

function withPosition(position: number): Record<string, unknown> {
  const state: unknown = window.history.state;
  return { ...(state && typeof state === "object" ? state : {}), [KEY]: position };
}

// The router wraps window.history.pushState to reload its routes; these entries are not
// navigations, so they go through the browser's own methods.
function pushEntry(position: number) {
  History.prototype.pushState.call(window.history, withPosition(position), "");
}
function markBase() {
  History.prototype.replaceState.call(window.history, withPosition(0), "");
}

/**
 * Keeps the device back button inside the app. The browser history mirrors the app: one entry
 * per open window or earlier tab (`depth`), added while the user taps, because browsers skip
 * entries added without a tap. A back press calls `handle`, which closes the top window or
 * returns to the previous tab. The last back press lands on the base entry and opens the exit
 * question; a further back press, or "Quitter", leaves the app.
 */
export function useBackGuard(depth: number, handle: () => boolean) {
  const handler = useRef(handle);
  handler.current = handle;
  const depthRef = useRef(depth);
  depthRef.current = depth;
  const [exitOpen, setExitOpen] = useState(false);
  const exitRef = useRef(false);
  exitRef.current = exitOpen;
  const position = useRef(0);
  const ignored = useRef(0);
  const quitting = useRef(false);

  const sync = useCallback(() => {
    if (exitRef.current || quitting.current) return;
    const plan = historyPlan(position.current, depthRef.current);
    for (let i = 1; i <= plan.push; i += 1) pushEntry(position.current + i);
    if (plan.back > 0) {
      ignored.current += 1;
      window.history.go(-plan.back);
    }
    position.current = 1 + depthRef.current;
  }, []);

  useEffect(() => {
    const current = readPosition();
    if (current === null) markBase();
    position.current = current ?? 0;

    const onPop = () => {
      if (ignored.current > 0) {
        ignored.current -= 1;
        return;
      }
      const landed = readPosition();
      if (landed === null) return;
      const before = position.current;
      position.current = landed;
      if (landed >= before) {
        sync();
        return;
      }
      if (handler.current()) return;
      if (landed === 0) setExitOpen(true);
      else sync();
    };
    // A first tap after a load with no tap yet makes sure the guard entry exists.
    const onTap = () => sync();
    window.addEventListener("popstate", onPop);
    window.addEventListener("pointerdown", onTap, { capture: true, passive: true });
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pointerdown", onTap, { capture: true });
    };
  }, [sync]);

  // Runs after the mount effect above, and again whenever a window opens or closes.
  useEffect(() => {
    sync();
  }, [depth, exitOpen, sync]);

  return {
    exitOpen,
    stay: () => setExitOpen(false),
    quit: () => {
      quitting.current = true;
      setExitOpen(false);
      window.history.back();
      window.close();
    },
  };
}
