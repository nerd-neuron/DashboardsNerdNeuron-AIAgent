"use client";

import { AuroraText, cn, ThinkingOrb } from "@cntyclub/ui-react";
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
 * A muted "typing" bubble: a monochrome thinking orb plus an aurora-gradient
 * phrase that rotates every ~1.8s, so a long tool run reads as active progress
 * instead of a frozen "…". The aurora treatment lives on the TEXT only — the
 * orb keeps the stock theme ink.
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
      {/* Stock monochrome "solving" orb — auto light/dark ink. */}
      <ThinkingOrb className="shrink-0" size={20} speed={0.7} state="solving" />
      {/* Animated RGB gradient phrase. AuroraText stays mounted (no `key` on
          it) so its gradient sweeps continuously instead of resetting on every
          word change; a faster `speed` makes the color movement obvious. Only
          the inner word span is re-keyed, so the fade still replays per word
          while the sweep keeps running. */}
      <span className="text-xs font-medium">
        <AuroraText speed={2.2}>
          <span className="fade-in-0 inline-block animate-in duration-300" key={index}>
            {words[index]}
          </span>
        </AuroraText>
      </span>
    </div>
  );
}
