"use client";

import { AuroraText, cn } from "@cntyclub/ui-react";
import * as React from "react";

/** Words cycled beside the typing dots so the wait feels alive (Claude-style). */
const DEFAULT_PHRASES = [
  "Thinking",
  "Working on it",
  "Looking that up",
  "Reading the data",
  "Putting it together",
  "Almost there",
];

export interface ThinkingIndicatorProps {
  /** Override the rotating phrases. */
  phrases?: string[];
  /** Milliseconds each phrase stays before rotating. Default 1800. */
  intervalMs?: number;
  className?: string;
}

/**
 * A muted "typing" bubble: a spinning gradient ring plus a phrase that rotates
 * every ~1.8s, so a long tool run reads as active progress instead of a frozen "…".
 */
export function ThinkingIndicator({ className, intervalMs = 1800, phrases }: ThinkingIndicatorProps) {
  const words = phrases && phrases.length ? phrases : DEFAULT_PHRASES;
  const [index, setIndex] = React.useState(0);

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
        "fade-in-0 flex w-fit animate-in items-center gap-2 rounded-2xl rounded-bl-md bg-muted px-3.5 py-2.5 duration-200",
        className,
      )}
      data-slot="thinking-indicator"
      role="status"
    >
      {/* Thin rotating gradient ring — same RGB stops as AuroraText so it reads
          as one piece with the phrase. A conic gradient painted on a disc, then
          masked to a 2px ring; `animate-spin` sweeps it. Purely CSS, GPU-cheap. */}
      <span
        aria-hidden="true"
        className="size-4 shrink-0 animate-spin rounded-full [animation-duration:900ms]"
        style={{
          background: "conic-gradient(from 0deg, #FF0080, #7928CA, #0070F3, #38bdf8, #FF0080)",
          WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 2px))",
          mask: "radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 2px))",
        }}
      />
      <span
        className="fade-in-0 animate-in text-xs font-medium duration-300"
        // Re-key so the fade replays on each word change.
        key={index}
      >
        {/* Animated RGB gradient phrase (CSS-only, light enough for mobile).
            No trailing "…" — the spinning ring already carries the motion. */}
        <AuroraText>{words[index]}</AuroraText>
      </span>
    </div>
  );
}
