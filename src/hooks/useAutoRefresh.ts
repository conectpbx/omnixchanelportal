import { useEffect, useRef } from "react";

/**
 * Periodically calls `fn` every `intervalMs` while the document is visible.
 * Skips ticks when the tab is hidden, and triggers immediately when it becomes visible again.
 */
export function useAutoRefresh(fn: () => void | Promise<void>, intervalMs = 30000, enabled = true) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;

    const tick = () => {
      if (typeof document === "undefined" || !document.hidden) {
        try { void fnRef.current(); } catch { /* noop */ }
      }
    };

    timer = window.setInterval(tick, intervalMs);

    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timer) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs, enabled]);
}
