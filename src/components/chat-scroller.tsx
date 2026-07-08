"use client";

import { cn } from "@cntyclub/ui-react";
import * as React from "react";

export type ChatScrollerProps = React.ComponentProps<"div">;

/**
 * Scrollable message viewport that stays pinned to the bottom while content
 * grows — including token-by-token streaming, where text is appended to the
 * SAME message rather than adding new ones.
 *
 * Why not the UI kit's ChatMessages autoScroll: that container uses CSS
 * `scroll-smooth`, so a programmatic jump to the bottom emits intermediate
 * `scroll` events mid-animation whose distance-from-bottom is large, which
 * flips its "pinned" flag to false — after the first delta it stops following.
 * Here we scroll INSTANTLY (no smooth), so the only resulting scroll event is
 * at the true bottom and the pin holds for the whole stream. The user can still
 * scroll up to read history (that unpins), and scrolling back down re-pins.
 */
export function ChatScroller({ children, className, ...props }: ChatScrollerProps) {
  const viewportRef = React.useRef<HTMLDivElement>(null);
  const pinnedRef = React.useRef(true);

  const handleScroll = React.useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const distanceFromBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    pinnedRef.current = distanceFromBottom < 64;
  }, []);

  // Runs after every commit (no dep array): the panel re-renders on each
  // streamed delta, so this keeps the viewport glued to the bottom while pinned.
  React.useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !pinnedRef.current) return;
    viewport.scrollTop = viewport.scrollHeight; // instant — see note above
  });

  return (
    <div
      className={cn("flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4", className)}
      data-slot="chat-scroller"
      onScroll={handleScroll}
      ref={viewportRef}
      {...props}
    >
      {children}
    </div>
  );
}
