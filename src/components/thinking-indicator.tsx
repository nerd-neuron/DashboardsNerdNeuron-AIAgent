"use client";

import { cn } from "@nerdneuron/ui-react";
import * as React from "react";

/** Words cycled beside the orb so the wait feels alive (Claude-style). */
const DEFAULT_PHRASES = [
  "Thinking",
  "Working on it",
  "Looking that up",
  "Reading the data",
  "Putting it together",
  "Almost there",
];

/**
 * Every moving part is a CSS animation, declared once here.
 *
 * The previous version drove the sheen and the orb from framer-motion, which
 * writes inline styles on every frame — on the main thread, competing with the
 * React work of a streaming reply. That is what made it stutter and jump. CSS
 * keyframes run off the main thread's mercy entirely, so the indicator stays
 * smooth no matter how busy the app is. They live in a <style> tag rather than
 * Tailwind classes because consumers only `@source` the ui-kit's dist, and
 * utilities generated for a nested package get purged.
 */
const INDICATOR_CSS = `
@keyframes cc-agent-sheen {
  from { background-position: 200% 0; }
  to   { background-position: -200% 0; }
}
@keyframes cc-agent-orb-spin {
  from { transform: rotate(0deg); }
  to   { transform: rotate(360deg); }
}
@keyframes cc-agent-orb-breathe {
  0%, 100% { transform: scale(1); opacity: 0.9; }
  50%      { transform: scale(0.82); opacity: 0.65; }
}
@keyframes cc-agent-phrase-in {
  from { opacity: 0; transform: translateY(3px); }
  to   { opacity: 1; transform: translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  [data-slot="thinking-indicator"] * { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; }
}
`;

/** Aurora sheen swept across the phrase — primary tinted, theme-aware. */
const SHEEN_STYLE: React.CSSProperties = {
  animation: "cc-agent-sheen 2.6s linear infinite",
  backgroundClip: "text",
  backgroundImage:
    "linear-gradient(100deg, var(--muted-foreground) 35%," +
    " color-mix(in oklab, var(--primary) 92%, white) 50%," +
    " var(--muted-foreground) 65%)",
  backgroundSize: "400% 100%",
  color: "transparent",
  WebkitBackgroundClip: "text",
  WebkitTextFillColor: "transparent",
};

export interface ThinkingIndicatorProps {
  /** Override the rotating phrases. */
  phrases?: string[];
  /** Milliseconds each phrase stays before rotating. Default 1800. */
  intervalMs?: number;
  className?: string;
}

/**
 * A muted "typing" bubble: a small aurora orb plus a phrase that rotates every
 * ~1.8s with a light sheen sweeping across it, so a long tool run reads as
 * active progress instead of a frozen "…".
 *
 * The bubble never resizes as the words change: the longest phrase is rendered
 * invisibly to hold the width, and each visible phrase is layered on top of it.
 * (Letting the width follow the current word made the bubble jump every 1.8s.)
 */
export function ThinkingIndicator({ className, intervalMs = 1800, phrases }: ThinkingIndicatorProps) {
  const words = phrases && phrases.length ? phrases : DEFAULT_PHRASES;
  const [index, setIndex] = React.useState(0);
  // The widest phrase reserves the bubble's width so rotating never reflows it.
  const widest = React.useMemo(
    () => words.reduce((longest, word) => (word.length > longest.length ? word : longest), words[0] ?? ""),
    [words],
  );

  React.useEffect(() => {
    // Reset when the phrase set changes so we never index out of range.
    setIndex(0);
    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % words.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, words]);

  return (
    <div
      aria-label="Assistant is working"
      className={cn(
        "fade-in-0 flex w-fit animate-in items-center gap-2.5 rounded-3xl rounded-bl-lg border border-black/[0.04] bg-card px-4 py-3 shadow-soft duration-200 dark:border-white/[0.05]",
        className,
      )}
      data-slot="thinking-indicator"
      role="status"
    >
      <style>{INDICATOR_CSS}</style>
      <AuroraOrb />
      <span className="relative inline-block font-medium text-xs leading-4">
        {/* Width holder — never seen, never changes. */}
        <span aria-hidden className="invisible whitespace-nowrap">
          {widest}…
        </span>
        <span
          className="absolute inset-0 whitespace-nowrap"
          key={index}
          style={{ ...SHEEN_STYLE, animation: `${SHEEN_STYLE.animation}, cc-agent-phrase-in 220ms ease-out` }}
        >
          {words[index]}…
        </span>
      </span>
    </div>
  );
}

/** A small self-contained "solving" orb: a spinning aurora ring around a muted
 *  core that breathes. Pure inline gradient + CSS keyframes — no external deps
 *  (the ui-kit's orb ships utility classes that consumers purge). */
function AuroraOrb() {
  return (
    <span aria-hidden className="relative inline-block size-4 shrink-0">
      <span
        className="absolute inset-0 rounded-full"
        style={{
          animation: "cc-agent-orb-spin 1.8s linear infinite",
          background:
            "conic-gradient(from 0deg, color-mix(in oklab, var(--primary) 30%, transparent)," +
            " color-mix(in oklab, var(--primary) 95%, white), var(--primary)," +
            " color-mix(in oklab, var(--primary) 30%, transparent))",
        }}
      />
      <span
        className="absolute inset-[3px] rounded-full bg-muted"
        style={{ animation: "cc-agent-orb-breathe 1.6s ease-in-out infinite" }}
      />
    </span>
  );
}
