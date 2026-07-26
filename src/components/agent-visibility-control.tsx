"use client";

import {
  Button,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@cntyclub/ui-react";
import { GlobeIcon, LockIcon, UsersIcon } from "lucide-react";
import * as React from "react";

import type { AgentConfig } from "../types";
import type { CurrentConversation } from "../use-agent-chat";

export interface AgentVisibilityControlProps {
  config: AgentConfig;
  conversation: CurrentConversation;
  onSetVisibility: (visibility: "private" | "public", opts?: { scopeEventId?: string }) => void;
}

/** "your team" / "this event's organizers" — the audience a public chat exposes to. */
function audienceLabel(scope: "event" | "team" | undefined): string {
  return scope === "event" ? "this event's organizers" : "your team";
}

/**
 * The private ↔ public toggle for a conversation (design §1). Only the creator
 * can flip it. Going public warns that history is exposed; going private is
 * blocked once someone else has posted (`can_go_private`). Host (event) scope
 * needs an event id from `config.collaboration.getEventId`.
 */
export function AgentVisibilityControl({ config, conversation, onSetVisibility }: AgentVisibilityControlProps) {
  const [open, setOpen] = React.useState(false);
  const collab = config.collaboration;
  const scope = collab?.scope;
  const isPublic = conversation.visibility === "public";

  // Explicitly disabled, or no scope configured for this dashboard.
  if (collab?.enabled === false) return null;

  // Non-creators see a read-only "shared" badge (they can't toggle).
  if (!conversation.can_toggle_visibility) {
    if (!isPublic) return null;
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary text-xs">
              <UsersIcon className="size-3" />
              Shared
            </span>
          }
        />
        <TooltipContent>Shared with {audienceLabel(scope)}</TooltipContent>
      </Tooltip>
    );
  }

  const eventId = scope === "event" ? (collab?.getEventId?.() ?? null) : null;
  const missingEvent = scope === "event" && !eventId;

  const makePublic = () => {
    onSetVisibility("public", eventId ? { scopeEventId: eventId } : undefined);
    setOpen(false);
  };
  const makePrivate = () => {
    onSetVisibility("private");
    setOpen(false);
  };

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  aria-label={isPublic ? "Shared conversation" : "Private conversation"}
                  size="icon-sm"
                  variant="ghost"
                >
                  {isPublic ? <UsersIcon className="text-primary" /> : <LockIcon />}
                </Button>
              }
            />
          }
        />
        <TooltipContent>{isPublic ? "Shared — manage access" : "Private — share"}</TooltipContent>
      </Tooltip>

      <PopoverPopup className="w-72 p-3">
        {isPublic ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 font-medium text-sm">
              <GlobeIcon className="size-4 text-primary" />
              Shared conversation
            </div>
            <p className="text-muted-foreground text-xs">
              Everyone in {audienceLabel(scope)} can see this conversation and everything in it.
            </p>
            <Button
              className="mt-1 w-full"
              disabled={!conversation.can_go_private}
              onClick={makePrivate}
              size="sm"
              variant="outline"
            >
              Make private
            </Button>
            {!conversation.can_go_private ? (
              <p className="text-muted-foreground text-xs">
                Others have already taken part, so this can no longer be made private.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 font-medium text-sm">
              <UsersIcon className="size-4" />
              Share this conversation
            </div>
            <p className="text-muted-foreground text-xs">
              {audienceLabel(scope)} will be able to see this conversation
              <strong> and its full history</strong>, and take part in it.
            </p>
            {missingEvent ? (
              <p className="text-destructive text-xs">
                Open an event first — a shared conversation is tied to a specific event.
              </p>
            ) : null}
            <Button className="mt-1 w-full" disabled={missingEvent} onClick={makePublic} size="sm">
              Make public
            </Button>
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
