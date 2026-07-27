"use client";

import { Avatar, AvatarFallback, AvatarImage, cn } from "@cntyclub/ui-react";
import { AtSignIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";

import type { MentionNotification } from "../types";

/** How long a mention announces itself before sliding away on its own. */
const AUTO_DISMISS_MS = 9000;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "@";
}

/**
 * "X mentioned you" — announced inside the open panel, over the transcript.
 *
 * Clicking it opens the conversation the mention lives in and lands on the
 * message itself, so being called into a thread is one tap away from reading it.
 * It leaves on its own after a few seconds; the ✕ dismisses it immediately. Only
 * the newest couple are shown, so a burst can't bury the chat.
 */
export function MentionToasts({
  className,
  mentions,
  onDismiss,
  onOpen,
}: {
  className?: string;
  mentions: MentionNotification[];
  onDismiss: (mentionId: string) => void;
  onOpen: (mention: MentionNotification) => void;
}) {
  const shown = mentions.slice(0, 2);
  return (
    <div
      className={cn(
        // Sits just under the panel header (which is ~3.5rem tall) so it reads as
        // a notification dropping into the conversation, not over the controls.
        "pointer-events-none absolute inset-x-0 top-14 z-30 flex flex-col items-center gap-1.5 px-3",
        className,
      )}
    >
      <AnimatePresence initial={false}>
        {shown.map((mention) => (
          <MentionToast key={mention.id} mention={mention} onDismiss={onDismiss} onOpen={onOpen} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function MentionToast({
  mention,
  onDismiss,
  onOpen,
}: {
  mention: MentionNotification;
  onDismiss: (mentionId: string) => void;
  onOpen: (mention: MentionNotification) => void;
}) {
  React.useEffect(() => {
    const timer = setTimeout(() => onDismiss(mention.id), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [mention.id, onDismiss]);

  const name = mention.sender?.name || "Someone";
  return (
    <motion.div
      animate={{ opacity: 1, scale: 1, y: 0 }}
      className="pointer-events-auto w-full max-w-md overflow-hidden rounded-xl border border-border bg-popover shadow-lg"
      exit={{ opacity: 0, scale: 0.96, y: -8 }}
      initial={{ opacity: 0, scale: 0.96, y: -8 }}
      layout
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      <div className="flex items-start gap-2 p-2.5">
        <button
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
          onClick={() => onOpen(mention)}
          type="button"
        >
          <span className="relative shrink-0">
            <Avatar className="size-7">
              {mention.sender?.avatar_url ? (
                <AvatarImage alt={name} src={mention.sender.avatar_url} />
              ) : null}
              <AvatarFallback className="text-[10px]">{initials(name)}</AvatarFallback>
            </Avatar>
            <span className="-right-1 -bottom-1 absolute flex size-3.5 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <AtSignIcon className="size-2.5" />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-sm">
              {name} mentioned you
              {mention.conversation_title ? (
                <span className="font-normal text-muted-foreground"> · {mention.conversation_title}</span>
              ) : null}
            </span>
            <span className="mt-0.5 line-clamp-2 block text-muted-foreground text-xs">{mention.snippet}</span>
          </span>
        </button>
        <button
          aria-label="Dismiss"
          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => onDismiss(mention.id)}
          type="button"
        >
          <XIcon className="size-3.5" />
        </button>
      </div>
    </motion.div>
  );
}

/**
 * The same news, for a closed widget: a compact chip above the launcher so the
 * mention is readable without opening anything. Clicking opens the widget on the
 * mentioned message.
 */
export function MentionChip({
  mention,
  onOpen,
}: {
  mention: MentionNotification;
  onOpen: (mention: MentionNotification) => void;
}) {
  const name = mention.sender?.name || "Someone";
  return (
    <motion.button
      animate={{ opacity: 1, scale: 1, y: 0 }}
      className="flex max-w-72 items-start gap-1.5 rounded-2xl border border-border bg-card px-2.5 py-1.5 text-left shadow-sm"
      exit={{ opacity: 0, scale: 0.9, y: 6 }}
      initial={{ opacity: 0, scale: 0.9, y: 6 }}
      key={mention.id}
      layout
      onClick={() => onOpen(mention)}
      transition={{ duration: 0.18 }}
      type="button"
    >
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <AtSignIcon className="size-2.5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium text-secondary-foreground text-xs">{name} mentioned you</span>
        <span className="line-clamp-2 block text-muted-foreground text-[11px]">{mention.snippet}</span>
      </span>
    </motion.button>
  );
}
