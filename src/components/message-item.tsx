"use client";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  ChatMessage,
  ChatMessageBubble,
  cn,
  Markdown,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@momentumworld/ui-react";
import { CheckIcon, CornerUpLeftIcon, FileTextIcon, LinkIcon, PencilIcon, Trash2Icon } from "lucide-react";
import * as React from "react";

import { stripAttachmentNoise } from "../attachment-noise";
import { IMAGE_ACCEPT } from "../file-support";
import { messageClock } from "../message-time";
import type { AgentMessage, ParticipantRole } from "../types";
import { useSmoothText } from "../use-smooth-text";
import { AgentImageLightbox } from "./agent-image-lightbox";
import { ConfirmDialog } from "./confirm-dialog";
import { CopyButton } from "./copy-button";
import { ReactionPicker, ReactionPills, ReadReceipts } from "./message-reactions";

const isImageAttachment = (format: string) => IMAGE_ACCEPT.includes(`.${format.toLowerCase()}`);

/** A resolved reference to the message a bubble replies to (design §5). */
export interface ReplyReference {
  id: string;
  authorName: string;
  snippet: string;
  deleted: boolean;
}

export interface MessageItemProps {
  animate?: boolean;
  message: AgentMessage;
  /** Public conversations show each human author's avatar + name beside their bubble. */
  showIdentity?: boolean;
  /** Author's role in the conversation, for a small label (public only). */
  senderRole?: ParticipantRole;
  /** The message this one replies to, resolved for the inline reference chip. */
  replyTo?: ReplyReference | null;
  /** Start a reply to this message. */
  onReply?: (message: AgentMessage) => void;
  /** Jump the transcript to a message (clicking the reply reference). */
  onJumpTo?: (messageId: string) => void;
  /** Copy a deep link to this message. */
  onCopyLink?: (message: AgentMessage) => void;
  /** Edit this message (own messages only; opens an inline editor). */
  onEdit?: (message: AgentMessage, content: string) => void;
  /** Delete (tombstone) this message (own messages only). */
  onDelete?: (message: AgentMessage) => void;
  /** Retry a failed send. */
  onRetry?: (message: AgentMessage) => void;
  /** Add or take back an emoji (shared conversations only; omitted = no reacting). */
  onReact?: (message: AgentMessage, emoji: string) => void;
  /** People who have read this far — drawn beside the clock (design §7). */
  readers?: { id: string; name: string; avatar_url?: string | null }[];
  /** Whether this bubble is the reader's own message (colours it differently). */
  isMine?: boolean;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

const ROLE_LABEL: Record<ParticipantRole, string> = {
  admin: "Admin",
  member: "",
  owner: "Owner",
};

/** Inline "replying to …" reference above a bubble; click to jump to the original. */
function ReplyChip({
  align,
  onJumpTo,
  reference,
}: {
  align: "start" | "end";
  onJumpTo?: (id: string) => void;
  reference: ReplyReference;
}) {
  const clickable = Boolean(onJumpTo) && !reference.deleted;
  return (
    // `w-full` matters: the bubble column is `items-end`, so without it this row
    // shrink-wraps its content and a long quote runs straight out of the panel
    // instead of truncating (§5).
    <div className={cn("flex w-full min-w-0", align === "end" && "justify-end")}>
      <button
        className={cn(
          "mb-1 flex min-w-0 max-w-[85%] items-center gap-1.5 rounded-md border-primary/40 border-l-2 bg-muted/40 py-0.5 pr-2 pl-1.5 text-left text-muted-foreground text-xs",
          clickable && "cursor-pointer hover:bg-muted/70",
        )}
        disabled={!clickable}
        onClick={clickable ? () => onJumpTo?.(reference.id) : undefined}
        type="button"
      >
        <CornerUpLeftIcon className="size-3 shrink-0" />
        {reference.deleted ? (
          <span className="italic">deleted message</span>
        ) : (
          // One truncating line — the whole reference (name + snippet) shrinks and
          // ellipsizes together, so a reply never overflows a narrow panel (§5).
          <span className="min-w-0 truncate">
            <span className="font-medium text-foreground/80">{reference.authorName}</span>
            {reference.snippet ? <span> {reference.snippet}</span> : null}
          </span>
        )}
      </button>
    </div>
  );
}

/** Hover-revealed actions under a bubble: reply, copy-link, copy-text. */
function MessageActions({
  align,
  message,
  onCopyLink,
  onDelete,
  onEdit,
  onReact,
  onReply,
  text,
}: {
  align: "start" | "end";
  message: AgentMessage;
  onCopyLink?: (m: AgentMessage) => void;
  onDelete?: () => void;
  onEdit?: () => void;
  onReact?: (emoji: string) => void;
  onReply?: (m: AgentMessage) => void;
  text?: string;
}) {
  // Copying the link flips the icon to a check for a moment, exactly like the
  // copy-text button next to it — without that the click looked like a no-op.
  const [linkCopied, setLinkCopied] = React.useState(false);
  const linkTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (linkTimer.current) clearTimeout(linkTimer.current);
    },
    [],
  );
  const copyLink = React.useCallback(() => {
    onCopyLink?.(message);
    setLinkCopied(true);
    if (linkTimer.current) clearTimeout(linkTimer.current);
    linkTimer.current = setTimeout(() => setLinkCopied(false), 1500);
  }, [message, onCopyLink]);

  if (!onReply && !onCopyLink && !onEdit && !onDelete && !onReact && !text) return null;
  return (
    <div
      className={cn(
        "mt-0.5 flex items-center gap-0.5 opacity-0 transition-opacity",
        "focus-within:opacity-100 group-hover:opacity-100",
        align === "end" && "justify-end",
      )}
    >
      {onReact ? <ReactionPicker align={align} onReact={onReact} /> : null}
      {onReply ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                aria-label="Reply"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() => onReply(message)}
                type="button"
              >
                <CornerUpLeftIcon className="size-3.5" />
              </button>
            }
          />
          <TooltipContent>Reply</TooltipContent>
        </Tooltip>
      ) : null}
      {onCopyLink ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                aria-label={linkCopied ? "Link copied" : "Copy link to message"}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={copyLink}
                type="button"
              >
                {linkCopied ? (
                  <CheckIcon className="size-3.5 text-success" />
                ) : (
                  <LinkIcon className="size-3.5" />
                )}
              </button>
            }
          />
          <TooltipContent>{linkCopied ? "Link copied!" : "Copy link"}</TooltipContent>
        </Tooltip>
      ) : null}
      {onEdit ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                aria-label="Edit"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={onEdit}
                type="button"
              >
                <PencilIcon className="size-3.5" />
              </button>
            }
          />
          <TooltipContent>Edit</TooltipContent>
        </Tooltip>
      ) : null}
      {onDelete ? (
        <ConfirmDialog
          confirmLabel="Delete"
          description="This message will be removed for everyone in the conversation."
          onConfirm={onDelete}
          title="Delete message?"
          trigger={
            <button
              aria-label="Delete"
              className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              type="button"
            >
              <Trash2Icon className="size-3.5" />
            </button>
          }
        />
      ) : null}
      {text ? <CopyButton text={text} /> : null}
    </div>
  );
}

/** Small muted meta line under a bubble: the send time (hour:minute only, no
 *  date — the date lives once in the day's group divider) plus an "edited"
 *  marker when present. When the backend kept what the message first said,
 *  "edited" is a button that reveals that original text (§15). */
function MessageMeta({
  align,
  edited,
  iso,
  originalContent,
  readers,
}: {
  align: "start" | "end";
  edited?: boolean;
  iso?: string;
  originalContent?: string | null;
  readers?: { id: string; name: string; avatar_url?: string | null }[];
}) {
  const clock = messageClock(iso);
  if (!clock && !edited && !readers?.length) return null;
  return (
    <div
      className={cn(
        "mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground",
        align === "end" && "justify-end",
      )}
    >
      {edited ? (
        originalContent ? (
          <Popover>
            <PopoverTrigger
              render={
                <button
                  aria-label="Show the original message"
                  className="cursor-pointer underline decoration-dotted underline-offset-2 hover:text-foreground"
                  type="button"
                >
                  edited
                </button>
              }
            />
            <PopoverPopup className="max-w-72 p-2.5">
              <div className="mb-1 font-medium text-[10px] text-muted-foreground uppercase tracking-wide">
                Original message
              </div>
              <div className="whitespace-pre-wrap break-words text-foreground text-xs">{originalContent}</div>
            </PopoverPopup>
          </Popover>
        ) : (
          <span>edited</span>
        )
      ) : null}
      {/* Faces sit LEFT of the clock and never wrap — the timestamp stays put
          however many people have read it (design §7). */}
      {readers?.length ? <ReadReceipts readers={readers} /> : null}
      {clock ? (
        <time className="shrink-0" dateTime={iso}>
          {clock}
        </time>
      ) : null}
    </div>
  );
}

/**
 * Renders a user or assistant *text* message. Tool activity (assistant
 * tool_calls and tool results) is grouped and rendered by `ToolActivityGroup`
 * via `groupMessages`, so this component ignores tool messages.
 *
 * In public conversations it also shows the human author's avatar + name, an
 * inline "replying to …" reference (click to jump), an "edited" marker, and a
 * tombstone for deleted messages — so a multi-person thread stays legible
 * (design §5). `animate` marks the live streaming reply for the typewriter.
 */
export function MessageItem({
  animate = false,
  isMine = false,
  message,
  onCopyLink,
  onDelete,
  onEdit,
  onJumpTo,
  onReact,
  onReply,
  onRetry,
  readers,
  replyTo,
  senderRole,
  showIdentity = false,
}: MessageItemProps) {
  const [lightboxSrc, setLightboxSrc] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [editText, setEditText] = React.useState("");
  // The file's card is the download; a link the model typed is duplicate at best
  // and broken at worst, so it never reaches the bubble (see attachment-noise).
  const shown =
    message.role === "assistant" ? stripAttachmentNoise(message.content ?? "") : (message.content ?? "");
  // Called unconditionally (before the role branches) to keep hook order stable.
  const displayed = useSmoothText(shown, animate && message.role === "assistant");
  const startEdit = React.useCallback(() => {
    setEditText(message.content ?? "");
    setEditing(true);
  }, [message.content]);
  const saveEdit = React.useCallback(() => {
    const trimmed = editText.trim();
    if (trimmed && trimmed !== message.content) onEdit?.(message, trimmed);
    setEditing(false);
  }, [editText, message, onEdit]);

  // Tombstone — keep a placeholder so replies/threads referencing it still read
  // sensibly and it doesn't just vanish (design §2/§15).
  if (message.deleted) {
    return (
      <ChatMessage className="group" from={message.role === "user" ? "user" : "assistant"}>
        <div className={cn("text-muted-foreground text-xs italic", message.role === "user" && "text-right")}>
          This message was deleted
        </div>
        {/* The time stays — a gap in a conversation is easier to follow when you
            can still see when the thing that was said, was said. */}
        <MessageMeta align={message.role === "user" ? "end" : "start"} iso={message.created_at} readers={readers} />
      </ChatMessage>
    );
  }

  if (message.role === "user") {
    const attachments = message.attachments ?? [];
    const images = attachments.filter((a) => isImageAttachment(a.format) && a.url);
    const others = attachments.filter((a) => !isImageAttachment(a.format) || !a.url);
    const sender = message.sender;
    return (
      <ChatMessage className="group" from="user">
        {showIdentity && sender ? (
          <div className="mb-0.5 flex items-center justify-end gap-1.5 text-muted-foreground text-xs">
            <span className="font-medium text-foreground/80">{sender.name}</span>
            {senderRole && ROLE_LABEL[senderRole] ? <span>· {ROLE_LABEL[senderRole]}</span> : null}
            {sender.source ? <span>· via {sender.source === "discord" ? "Discord" : sender.source}</span> : null}
            <Avatar className="size-5">
              {sender.avatar_url ? <AvatarImage alt={sender.name} src={sender.avatar_url} /> : null}
              <AvatarFallback className="text-[9px]">{initials(sender.name)}</AvatarFallback>
            </Avatar>
          </div>
        ) : null}
        {replyTo ? <ReplyChip align="end" onJumpTo={onJumpTo} reference={replyTo} /> : null}
        {images.length > 0 ? (
          <div className="flex flex-wrap justify-end gap-1.5">
            {images.map((attachment) => (
              <button
                aria-label={`Preview ${attachment.filename}`}
                className="block size-20 cursor-zoom-in overflow-hidden rounded-lg border border-border/72"
                key={attachment.id}
                onClick={() => setLightboxSrc(attachment.url ?? null)}
                type="button"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt={attachment.filename} className="size-full object-cover" src={attachment.url ?? undefined} />
              </button>
            ))}
          </div>
        ) : null}
        {others.length > 0 ? (
          <div className="flex flex-wrap justify-end gap-1.5">
            {others.map((attachment) => (
              <span
                className="flex max-w-52 items-center gap-1.5 rounded-lg border border-border/72 bg-muted/48 px-2 py-1 text-muted-foreground text-xs"
                key={attachment.id}
              >
                <FileTextIcon className="size-3.5 shrink-0" />
                <span className="min-w-0 truncate">{attachment.filename}</span>
              </span>
            ))}
          </div>
        ) : null}
        {/* `whitespace-pre-wrap` so the user's own line breaks survive (the bubble
            otherwise collapses newlines to spaces). Trailing/leading blank lines
            are already stripped at submit via `.trim()` in the composer. */}
        {editing ? (
          <div className="flex w-full flex-col gap-1.5">
            {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
            <textarea
              autoFocus
              className="min-h-16 w-full resize-none rounded-lg border border-input bg-background p-2 text-sm outline-none focus:border-ring"
              onChange={(event) => setEditText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  saveEdit();
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setEditing(false);
                }
              }}
              value={editText}
            />
            <div className="flex justify-end gap-1.5 text-xs">
              <button
                className="rounded px-2 py-1 text-muted-foreground hover:bg-muted"
                onClick={() => setEditing(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded bg-primary px-2 py-1 font-medium text-primary-foreground"
                onClick={saveEdit}
                type="button"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
            {message.content ? (
              <ChatMessageBubble
                className={cn(
                  "whitespace-pre-wrap",
                  // Three voices, three surfaces: your own words in ink (black on
                  // light, white on dark — the kit's `primary`), a colleague's in
                  // the Country Club gold, the assistant's in plain grey. Nobody
                  // has to read a name to know who is talking (design §5).
                  !isMine && showIdentity && "border border-brand/30 bg-brand/15 text-foreground shadow-none",
                  message.failed && "opacity-70 ring-1 ring-destructive/50",
                )}
                from="user"
              >
                {message.content}
              </ChatMessageBubble>
            ) : null}
            {message.failed ? (
              <div className="mt-0.5 flex items-center justify-end gap-2 text-destructive text-xs">
                <span>Failed to send</span>
                {onRetry ? (
                  <button
                    className="rounded px-1.5 py-0.5 font-medium hover:bg-destructive/10"
                    onClick={() => onRetry(message)}
                    type="button"
                  >
                    Retry
                  </button>
                ) : null}
              </div>
            ) : null}
            <ReactionPills
              align="end"
              onReact={onReact ? (emoji) => onReact(message, emoji) : undefined}
              reactions={message.reactions ?? []}
            />
            <MessageMeta
              align="end"
              edited={message.edited}
              iso={message.created_at}
              originalContent={message.original_content}
              readers={readers}
            />
            <MessageActions
              align="end"
              message={message}
              onCopyLink={onCopyLink}
              onDelete={onDelete ? () => onDelete(message) : undefined}
              onEdit={onEdit ? startEdit : undefined}
              onReact={onReact ? (emoji) => onReact(message, emoji) : undefined}
              onReply={onReply}
              text={message.content ?? undefined}
            />
          </>
        )}
        <AgentImageLightbox onClose={() => setLightboxSrc(null)} src={lightboxSrc} />
      </ChatMessage>
    );
  }

  if (message.role === "assistant") {
    // Nothing was ever said (a turn that only ran tools) → render nothing at all.
    if (!message.content || !message.content.trim()) return null;
    // There WAS a reply, but stripping the download link emptied it. Drop the
    // bubble — an empty box under the file card is worse than no box — and keep
    // everything else, because the message still exists and has to stay
    // replyable, reactable and linkable.
    const hasText = shown.trim().length > 0;
    return (
      <ChatMessage className="group" from="assistant">
        {replyTo ? <ReplyChip align="start" onJumpTo={onJumpTo} reference={replyTo} /> : null}
        {hasText ? (
        <ChatMessageBubble from="assistant">
          {/* Click any image the markdown rendered (e.g. an avatar/logo shown in
              a table cell) to open it full-size. The <img> tags belong to the
              library's Markdown component, so we catch the click via delegation
              as it bubbles up. `cursor-zoom-in` hints it's tappable. */}
          <div
            className="[&_img]:cursor-zoom-in [&_img]:rounded-md"
            onClick={(event) => {
              const target = event.target as HTMLElement;
              if (target.tagName !== "IMG") return;
              const src = (target as HTMLImageElement).currentSrc || (target as HTMLImageElement).src;
              if (src) setLightboxSrc(src);
            }}
            role="presentation"
          >
            <Markdown>{displayed}</Markdown>
          </div>
        </ChatMessageBubble>
        ) : null}
        <ReactionPills
          align="start"
          onReact={onReact ? (emoji) => onReact(message, emoji) : undefined}
          reactions={message.reactions ?? []}
        />
        <MessageMeta align="start" edited={message.edited} iso={message.created_at} readers={readers} />
        <MessageActions
          align="start"
          message={message}
          onCopyLink={onCopyLink}
          onReact={onReact ? (emoji) => onReact(message, emoji) : undefined}
          onReply={onReply}
          text={shown}
        />
        <AgentImageLightbox onClose={() => setLightboxSrc(null)} src={lightboxSrc} />
      </ChatMessage>
    );
  }

  return null;
}
