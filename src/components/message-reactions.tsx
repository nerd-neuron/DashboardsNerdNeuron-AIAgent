"use client";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  cn,
  Dialog,
  DialogPopup,
  DialogTitle,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@momentumworld/ui-react";
import { SmilePlusIcon } from "lucide-react";
import * as React from "react";

import { type MessageReaction, REACTION_EMOJI } from "../types";

/**
 * The six emoji, offered on hover.
 *
 * Reacting is the one thing anyone can do to any message — the assistant's
 * answers included — without taking a turn. Kept to a fixed set so a
 * conversation's reactions stay skimmable and mean roughly the same thing to
 * everyone.
 */
export function ReactionPicker({
  align,
  onReact,
}: {
  align: "start" | "end";
  onReact: (emoji: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <button
                  aria-label="Add a reaction"
                  className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  type="button"
                />
              }
            >
              <SmilePlusIcon className="size-3.5" />
            </PopoverTrigger>
          }
        />
        <TooltipContent>React</TooltipContent>
      </Tooltip>
      {/* `tooltipStyle` is what drops the popover viewport's 1rem padding to a
          few pixels — without it six emoji sit in a slab of empty space. */}
      <PopoverPopup align={align} className="flex w-fit gap-0.5" tooltipStyle>
        {REACTION_EMOJI.map((emoji) => (
          <button
            aria-label={`React ${emoji}`}
            className="cursor-pointer rounded-md p-1 text-base leading-none transition-transform hover:scale-125 hover:bg-muted"
            key={emoji}
            onClick={() => {
              onReact(emoji);
              setOpen(false);
            }}
            type="button"
          >
            {emoji}
          </button>
        ))}
      </PopoverPopup>
    </Popover>
  );
}

/**
 * The emoji already on a message, one pill per emoji with its count. Yours is
 * outlined; tapping it again takes it back. Hovering shows who reacted.
 */
export function ReactionPills({
  align,
  onReact,
  reactions,
}: {
  align: "start" | "end";
  onReact?: (emoji: string) => void;
  reactions: MessageReaction[];
}) {
  // Which emoji's roster the details panel is opened on (null = closed).
  const [detailsFor, setDetailsFor] = React.useState<string | null>(null);
  const holdTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // A long press has to swallow the click that follows it, or letting go would
  // also toggle the reaction the reader only wanted to inspect.
  const suppressClick = React.useRef(false);

  React.useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    },
    [],
  );

  const startHold = React.useCallback((emoji: string) => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      suppressClick.current = true;
      setDetailsFor(emoji);
    }, 450);
  }, []);
  const cancelHold = React.useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  }, []);

  if (!reactions.length) return null;
  return (
    <div className={cn("mt-1 flex flex-wrap gap-1", align === "end" && "justify-end")}>
      {reactions.map((reaction) => (
        <Tooltip key={reaction.emoji}>
          <TooltipTrigger
            render={
              <button
                aria-label={`${reaction.emoji} ${reaction.count}`}
                aria-pressed={reaction.me}
                className={cn(
                  // `select-none` + `touch-manipulation`: a press-and-hold on a
                  // phone must open the roster, not start selecting text.
                  "flex cursor-pointer select-none touch-manipulation items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] leading-none transition-colors",
                  reaction.me
                    ? "border-primary/45 bg-primary/12 font-medium text-foreground"
                    : "border-border bg-muted/60 text-muted-foreground hover:bg-muted",
                )}
                disabled={!onReact}
                onClick={() => {
                  if (suppressClick.current) {
                    suppressClick.current = false;
                    return;
                  }
                  onReact?.(reaction.emoji);
                }}
                // Right-click on a desktop, press-and-hold on a phone: both open
                // the roster instead of reacting.
                onContextMenu={(event) => {
                  event.preventDefault();
                  setDetailsFor(reaction.emoji);
                }}
                onPointerCancel={cancelHold}
                onPointerDown={() => startHold(reaction.emoji)}
                onPointerLeave={cancelHold}
                onPointerUp={cancelHold}
                type="button"
              />
            }
          >
            <span className="text-xs leading-none">{reaction.emoji}</span>
            <span className="tabular-nums">{reaction.count}</span>
          </TooltipTrigger>
          <TooltipContent>{reactionNames(reaction)}</TooltipContent>
        </Tooltip>
      ))}
      <ReactionsDialog
        initialEmoji={detailsFor}
        onOpenChange={(open) => {
          if (!open) setDetailsFor(null);
        }}
        reactions={reactions}
      />
    </div>
  );
}

/**
 * Who reacted, and with what — the panel a long press (or a right-click) opens.
 *
 * Same shape as every chat app that has this: the emoji down the left with their
 * counts, the people who chose the selected one down the right. The server sends
 * at most a dozen names per emoji, so a very popular reaction ends in a quiet
 * "+N more" rather than a wall of faces.
 */
export function ReactionsDialog({
  initialEmoji,
  onOpenChange,
  reactions,
}: {
  /** The emoji whose roster to open on; `null` keeps the dialog closed. */
  initialEmoji: string | null;
  onOpenChange: (open: boolean) => void;
  reactions: MessageReaction[];
}) {
  const [selected, setSelected] = React.useState<string | null>(initialEmoji);
  React.useEffect(() => setSelected(initialEmoji), [initialEmoji]);

  const open = initialEmoji !== null;
  const active = reactions.find((entry) => entry.emoji === selected) ?? reactions[0];
  const hidden = active ? Math.max(0, active.count - active.users.length) : 0;

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogPopup className="max-w-md gap-0 p-0">
        <DialogTitle className="border-b px-4 py-3 text-base">Reactions</DialogTitle>
        <div className="flex min-h-40 divide-x">
          <div className="flex w-24 shrink-0 flex-col gap-1 overflow-y-auto p-2">
            {reactions.map((reaction) => (
              <button
                aria-pressed={reaction.emoji === active?.emoji}
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors",
                  reaction.emoji === active?.emoji ? "bg-muted font-medium" : "hover:bg-muted/60",
                )}
                key={reaction.emoji}
                onClick={() => setSelected(reaction.emoji)}
                type="button"
              >
                <span className="text-base leading-none">{reaction.emoji}</span>
                <span className="tabular-nums text-muted-foreground">{reaction.count}</span>
              </button>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
            {(active?.users ?? []).map((user) => (
              <div className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5" key={user.id}>
                <Avatar className="size-7 shrink-0">
                  {user.avatar_url ? <AvatarImage alt={user.name} src={user.avatar_url} /> : null}
                  <AvatarFallback className="text-[10px]">{initials(user.name)}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 truncate text-sm">{user.name || "Someone"}</span>
              </div>
            ))}
            {hidden > 0 ? (
              <div className="px-2 py-1.5 text-muted-foreground text-xs">+{hidden} more</div>
            ) : null}
            {!active?.users.length && !hidden ? (
              <div className="px-2 py-1.5 text-muted-foreground text-xs">Nobody yet</div>
            ) : null}
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}

function reactionNames(reaction: MessageReaction): string {
  const names = reaction.users.map((user) => user.name).filter(Boolean);
  if (!names.length) return `${reaction.count} reacted`;
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} +${reaction.count - 3}`;
}

/**
 * "Seen by" — the faces of the people who have read this far, tucked in beside
 * the clock on the newest message each of them reached.
 *
 * Deliberately tiny: it rides on the same line as the timestamp and must never
 * push it onto a second line, so the row caps at a handful of faces and turns
 * the rest into a "+N".
 */
export function ReadReceipts({
  max = 5,
  readers,
}: {
  max?: number;
  readers: { id: string; name: string; avatar_url?: string | null }[];
}) {
  if (!readers.length) return null;
  const shown = readers.slice(0, max);
  const rest = readers.length - shown.length;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="flex shrink-0 items-center" data-slot="agent-read-receipts">
            <span className="-space-x-1 flex items-center">
              {shown.map((reader) => (
                <Avatar className="size-3.5 ring-1 ring-background" key={reader.id}>
                  {reader.avatar_url ? <AvatarImage alt={reader.name} src={reader.avatar_url} /> : null}
                  <AvatarFallback className="text-[6px]">{initials(reader.name)}</AvatarFallback>
                </Avatar>
              ))}
            </span>
            {rest > 0 ? <span className="ml-0.5 tabular-nums">+{rest}</span> : null}
          </span>
        }
      />
      <TooltipContent>
        Seen by {readers.slice(0, 8).map((reader) => reader.name).join(", ")}
        {readers.length > 8 ? ` +${readers.length - 8}` : ""}
      </TooltipContent>
    </Tooltip>
  );
}

function initials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}
