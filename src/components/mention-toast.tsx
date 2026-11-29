"use client";

import { Avatar, AvatarFallback, AvatarImage, cn } from "@nerdneuron/ui-react";
import { AtSignIcon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";

import type { MentionNotification } from "../types";

/** How long a mention announces itself before sliding away on its own. */
const AUTO_DISMISS_MS = 9000;

/** How a notice reads: someone named you, or reacted to what you wrote. */
function noticeText(mention: MentionNotification): { headline: string; badge: string } {
  const name = mention.sender?.name || "Someone";
  if (mention.kind === "reaction") {
    return { badge: mention.emoji || "❤️", headline: `${name} reacted ${mention.emoji ?? ""} to your message` };
  }
  return { badge: "", headline: `${name} mentioned you` };
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "@";
}

/**
 * "X mentioned you" — announced inside the open panel, dropping in from the top.
 *
 * It renders above every view (chat, history, files, search), because a mention
 * lands wherever the reader happens to be. Clicking it opens the conversation
 * the mention lives in and lands on the message itself. It leaves on its own
 * after a few seconds; the ✕ dismisses it immediately. Only the newest couple
 * are shown, so a burst can't bury the chat.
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
        "pointer-events-none absolute inset-x-0 top-14 z-40 flex flex-col items-center gap-1.5 px-3",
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
  const { badge, headline } = noticeText(mention);
  return (
    <motion.div
      animate={{ opacity: 1, scale: 1, y: 0 }}
      className="pointer-events-auto w-full max-w-md overflow-hidden rounded-2xl border border-border bg-popover shadow-float"
      exit={{ opacity: 0, scale: 0.96, y: -12 }}
      initial={{ opacity: 0, scale: 0.96, y: -12 }}
      layout
      transition={{ damping: 26, stiffness: 320, type: "spring" }}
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
            <span
              className={cn(
                "-right-1 -bottom-1 absolute flex size-3.5 items-center justify-center rounded-full",
                badge ? "bg-background text-[9px] leading-none" : "bg-primary text-primary-foreground",
              )}
            >
              {badge ? badge : <AtSignIcon className="size-2.5" />}
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-sm">
              {headline}
              {mention.conversation_title ? (
                <span className="font-normal text-muted-foreground"> · {mention.conversation_title}</span>
              ) : null}
            </span>
            {mention.snippet ? (
              <span className="mt-0.5 line-clamp-2 block text-muted-foreground text-xs">{mention.snippet}</span>
            ) : null}
          </span>
        </button>
        <button
          aria-label="Dismiss"
          className="shrink-0 cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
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
 * The same news, for a closed widget: a deliberately small chip that tucks in
 * above the launcher, wide enough to read who called you and roughly why —
 * and no wider. Clicking opens the widget on the mentioned message.
 */
export function MentionChip({
  mention,
  onDismiss,
  onOpen,
}: {
  mention: MentionNotification;
  onDismiss?: (mentionId: string) => void;
  onOpen: (mention: MentionNotification) => void;
}) {
  const name = mention.sender?.name || "Someone";
  const reaction = mention.kind === "reaction";
  return (
    <motion.div
      animate={{ opacity: 1, scale: 1, y: 0 }}
      className="group flex w-fit max-w-52 items-center gap-1.5 rounded-full border border-border bg-card py-1 pr-1 pl-2 shadow-sm"
      exit={{ opacity: 0, scale: 0.9, y: 6 }}
      initial={{ opacity: 0, scale: 0.9, y: 6 }}
      key={mention.id}
      layout
      transition={{ duration: 0.18 }}
    >
      <button
        className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left"
        onClick={() => onOpen(mention)}
        type="button"
      >
        {reaction ? (
          <span className="shrink-0 text-[11px] leading-none">{mention.emoji || "❤️"}</span>
        ) : (
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <AtSignIcon className="size-2.5" />
          </span>
        )}
        <span className="min-w-0 truncate font-medium text-[11px] text-secondary-foreground leading-tight">
          <span className="font-semibold">{name}</span>
          <span className="text-muted-foreground">{reaction ? " reacted to your message" : " mentioned you"}</span>
        </span>
      </button>
      {onDismiss ? (
        <button
          aria-label="Dismiss"
          className="shrink-0 cursor-pointer rounded-full p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
          onClick={() => onDismiss(mention.id)}
          type="button"
        >
          <XIcon className="size-3" />
        </button>
      ) : (
        <span className="w-0.5" />
      )}
    </motion.div>
  );
}
