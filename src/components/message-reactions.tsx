"use client";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  cn,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@cntyclub/ui-react";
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
      <PopoverPopup align={align} className="flex gap-0.5 p-1">
        {REACTION_EMOJI.map((emoji) => (
          <button
            aria-label={`React ${emoji}`}
            className="cursor-pointer rounded-md px-1.5 py-1 text-base leading-none transition-transform hover:scale-125 hover:bg-muted"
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
                  "flex cursor-pointer items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] leading-none transition-colors",
                  reaction.me
                    ? "border-primary/45 bg-primary/12 font-medium text-foreground"
                    : "border-border bg-muted/60 text-muted-foreground hover:bg-muted",
                )}
                disabled={!onReact}
                onClick={() => onReact?.(reaction.emoji)}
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
    </div>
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
