"use client";

import * as React from "react";

/**
 * Minimum characters revealed per 60fps-frame — the floor speed once the
 * displayed text has nearly caught up to the target (keeps the tail from
 * crawling).
 */
const MIN_CHARS_PER_FRAME = 2;
/**
 * Fraction of the remaining gap consumed each 60fps-frame. Because the step is
 * proportional to how far behind we are, a big chunk arriving at once is swept
 * in quickly (fast) while the reveal still eases out smoothly (clean); it also
 * self-balances during a live stream — the further behind, the faster it types.
 */
const CATCH_UP = 0.22;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(
    () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  React.useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * A smooth "typewriter" over streamed text.
 *
 * Given the full text accumulated so far (`target`) and whether this message is
 * the live one (`animate`), returns the slice that should currently be shown.
 * The displayed length eases toward `target.length` on each animation frame —
 * fast, but soft enough that chunks don't pop in all at once.
 *
 * - Historical / non-live messages (`animate` false) render in full instantly.
 * - Once a message has started animating it keeps draining to the end even
 *   after `animate` flips false (stream finished), so the tail never snaps.
 * - `target` is treated as append-only (streamed text only grows); a shrink
 *   clamps the cursor down rather than re-typing.
 * - Honors `prefers-reduced-motion` (renders in full, no animation).
 */
export function useSmoothText(target: string, animate: boolean): string {
  const prefersReduced = usePrefersReducedMotion();
  const enabled = animate && !prefersReduced;

  const [count, setCount] = React.useState(() => (enabled ? 0 : target.length));
  const countRef = React.useRef(count);
  countRef.current = count;
  // Latches true on the first render this message ever animates, so it finishes
  // typing even after `enabled` drops back to false at stream end.
  const everEnabled = React.useRef(enabled);
  if (enabled) everEnabled.current = true;

  React.useEffect(() => {
    // Never-animated (historical or reduced motion): mirror the target exactly.
    if (!everEnabled.current) {
      if (countRef.current !== target.length) setCount(target.length);
      return;
    }
    if (countRef.current > target.length) {
      setCount(target.length);
      return;
    }
    if (countRef.current >= target.length) return;

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - last); // clamp long gaps (tab was hidden)
      last = now;
      const frames = dt / (1000 / 60);
      const gap = target.length - countRef.current;
      const step = Math.max(MIN_CHARS_PER_FRAME * frames, gap * CATCH_UP * frames);
      const next = Math.min(target.length, countRef.current + step);
      countRef.current = next;
      setCount(next);
      if (next < target.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, enabled]);

  return everEnabled.current ? target.slice(0, Math.floor(count)) : target;
}
