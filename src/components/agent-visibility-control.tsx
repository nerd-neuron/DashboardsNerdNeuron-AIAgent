"use client";

import {
  Button,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
  Spinner,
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
 * blocked once someone else has posted (`can_go_private`).
 *
 * Host (event) scope must resolve to a specific event before sharing — that
 * event's organizers are the audience. We resolve it in this order (design §1):
 *   1. a single event the conversation actually worked on (inferred from tool
 *      calls) — the strongest signal, used and fixed;
 *   2. the host's only event, if they organize just one;
 *   3. the dashboard's current event (`getEventId`);
 *   4. otherwise the host picks from their events, so they choose which event's
 *      organizers get access.
 */
export function AgentVisibilityControl({ config, conversation, onSetVisibility }: AgentVisibilityControlProps) {
  const [open, setOpen] = React.useState(false);
  const collab = config.collaboration;
  const scope = collab?.scope;
  const isPublic = conversation.visibility === "public";
  const eventScoped = scope === "event";

  const [events, setEvents] = React.useState<{ id: string; title: string }[] | null>(null);
  const [loadingEvents, setLoadingEvents] = React.useState(false);
  const [picked, setPicked] = React.useState<string>("");

  // Lazily load the host's events the first time the share popover opens.
  React.useEffect(() => {
    if (!open || isPublic || !eventScoped || !conversation.can_toggle_visibility) return;
    if (events || !collab?.listEvents) return;
    setLoadingEvents(true);
    void collab
      .listEvents()
      .then((list) => setEvents(list ?? []))
      .catch(() => setEvents([]))
      .finally(() => setLoadingEvents(false));
  }, [open, isPublic, eventScoped, conversation.can_toggle_visibility, events, collab]);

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

  // Resolve the scope event (event scope only). A single inferred event, or a
  // sole/host-current event, is used automatically; otherwise the host picks.
  const inferred = conversation.inferred_event_ids ?? [];
  const soleInferred = inferred.length === 1 ? inferred[0] : null;
  const soleEvent = events && events.length === 1 ? events[0].id : null;
  const pageEvent = eventScoped ? (collab?.getEventId?.() ?? null) : null;
  const autoEvent = soleInferred ?? soleEvent ?? pageEvent ?? null;
  const needsPicker = eventScoped && !autoEvent && !!events && events.length > 1;
  const chosenEventId = eventScoped ? (autoEvent ?? (picked || null)) : null;
  const missingEvent = eventScoped && !chosenEventId;
  const chosenEventTitle = events?.find((event) => event.id === chosenEventId)?.title ?? null;

  const makePublic = () => {
    onSetVisibility("public", chosenEventId ? { scopeEventId: chosenEventId } : undefined);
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

            {/* Event scope: resolve or pick the event whose organizers get access. */}
            {eventScoped && needsPicker ? (
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground text-xs">Which event should see it?</span>
                <Select onValueChange={(value) => setPicked((value as string) ?? "")} value={picked}>
                  <SelectTrigger className="w-full" size="sm">
                    <SelectValue placeholder="Choose an event…" />
                  </SelectTrigger>
                  <SelectPopup>
                    {events?.map((event) => (
                      <SelectItem key={event.id} value={event.id}>
                        {event.title || "Untitled event"}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            ) : eventScoped && chosenEventTitle ? (
              <p className="text-muted-foreground text-xs">
                Shared with the organizers of <span className="font-medium text-foreground/80">{chosenEventTitle}</span>.
              </p>
            ) : eventScoped && loadingEvents ? (
              <div className="flex items-center gap-2 text-muted-foreground text-xs">
                <Spinner className="size-3.5" />
                Loading your events…
              </div>
            ) : eventScoped && missingEvent ? (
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
