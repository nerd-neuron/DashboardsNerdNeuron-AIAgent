"use client";

import { Skeleton } from "@nerdneuron/ui-react";

/**
 * Shown while the widget loads its last conversation, so the empty "new chat" screen never flashes first
 * (design §1). It is the transcript's own shape — the assistant's bubbles on the left, the person's on the right —
 * so nothing jumps when the messages land. The kit's Skeleton shimmers, and stands still under reduced motion.
 */
export function BootLoader({ label = "Loading your conversations…" }: { label?: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex h-full min-h-40 flex-1 flex-col justify-end gap-5 p-4" role="status">
      <TranscriptSkeleton />
    </div>
  );
}

const SHAPE: { from: "assistant" | "user"; lines: number; width: string }[] = [
  { from: "assistant", lines: 2, width: "72%" },
  { from: "user", lines: 1, width: "44%" },
  { from: "assistant", lines: 3, width: "80%" },
  { from: "user", lines: 1, width: "36%" },
];

/** Bubble-shaped placeholders: also what loads above the transcript while older messages arrive. */
export function TranscriptSkeleton({ rows = SHAPE.length }: { rows?: number }) {
  return (
    <>
      {SHAPE.slice(0, rows).map((bubble, index) => (
        <div className={bubble.from === "user" ? "flex justify-end" : "flex justify-start"} key={index}>
          <div
            className={
              bubble.from === "user"
                ? "flex flex-col gap-2 rounded-3xl rounded-br-lg bg-foreground/[0.07] px-4 py-3"
                : "flex flex-col gap-2 rounded-3xl rounded-bl-lg border border-black/[0.04] bg-card px-4 py-3 shadow-soft dark:border-white/[0.05]"
            }
            style={{ width: bubble.width }}
          >
            {Array.from({ length: bubble.lines }, (_, line) => (
              <Skeleton className="h-3 rounded-full" key={line} style={{ width: line === bubble.lines - 1 && bubble.lines > 1 ? "64%" : "100%" }} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
