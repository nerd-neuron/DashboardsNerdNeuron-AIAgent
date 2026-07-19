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
 * A muted "typing" bubble: three bouncing dots plus a phrase that rotates every
 * ~1.8s, so a long tool run reads as active progress instead of a frozen "…".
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
      <span className="flex items-center gap-1">
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:0ms]" />
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:150ms]" />
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:300ms]" />
      </span>
      <span
        className="fade-in-0 animate-in text-xs font-medium duration-300"
        // Re-key so the fade replays on each word change.
        key={index}
      >
        {/* Animated RGB gradient phrase (CSS-only, light enough for mobile).
            No trailing "…" — the three bouncing dots already carry the motion. */}
        <AuroraText>{words[index]}</AuroraText>
      </span>
    </div>
  );
}
