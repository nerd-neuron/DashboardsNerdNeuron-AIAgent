"use client";

import { cn } from "@cntyclub/ui-react";
import { motion } from "motion/react";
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

/** Aurora sheen swept across the phrase — primary tinted, theme-aware. */
const AURORA_GRADIENT =
  "linear-gradient(100deg, var(--muted-foreground), color-mix(in oklab, var(--primary) 90%, white), var(--muted-foreground))";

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
 * Deliberately self-contained — the orb and the text sheen are built from inline
 * gradients + framer-motion, not from library components that rely on the host
 * app generating their Tailwind classes. (The previous version used the external
 * `thinking-orbs` orb, whose utility classes were purged by consumers that only
 * `@source` the ui-kit's own dist — so it rendered as scattered dots.)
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
        "fade-in-0 flex w-fit animate-in items-center gap-2.5 rounded-2xl rounded-bl-md bg-muted px-3.5 py-2.5 duration-200",
        className,
      )}
      data-slot="thinking-indicator"
      role="status"
    >
      <AuroraOrb />
      {/* Sheen sweeps continuously (the outer span stays mounted); only the inner
          word is re-keyed so the fade replays per word while the sweep runs on. */}
      <motion.span
        animate={{ backgroundPositionX: ["0%", "-200%"] }}
        className="font-medium text-xs"
        style={{
          backgroundClip: "text",
          backgroundImage: AURORA_GRADIENT,
          backgroundSize: "200% 100%",
          color: "transparent",
          WebkitBackgroundClip: "text",
          WebkitTextFillColor: "transparent",
        }}
        transition={{ duration: 2.4, ease: "linear", repeat: Infinity }}
      >
        <motion.span animate={{ opacity: 1, y: 0 }} className="inline-block" initial={{ opacity: 0, y: 2 }} key={index}>
          {words[index]}…
        </motion.span>
      </motion.span>
    </div>
  );
}

/** A small self-contained "solving" orb: a spinning aurora ring around a muted
 *  core that breathes. Pure inline gradient + framer-motion — no external deps. */
function AuroraOrb() {
  return (
    <span aria-hidden className="relative inline-block size-4 shrink-0">
      <motion.span
        animate={{ rotate: 360 }}
        className="absolute inset-0 rounded-full"
        style={{
          background:
            "conic-gradient(from 0deg, color-mix(in oklab, var(--primary) 85%, white), var(--primary), color-mix(in oklab, var(--primary) 55%, transparent), color-mix(in oklab, var(--primary) 85%, white))",
        }}
        transition={{ duration: 1.6, ease: "linear", repeat: Infinity }}
      />
      <motion.span
        animate={{ opacity: [0.85, 0.6, 0.85], scale: [1, 0.82, 1] }}
        className="absolute inset-[3px] rounded-full bg-muted"
        transition={{ duration: 1.4, ease: "easeInOut", repeat: Infinity }}
      />
    </span>
  );
}
