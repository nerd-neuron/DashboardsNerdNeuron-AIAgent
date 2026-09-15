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
} from "@momentumworld/ui-react";
import { GlobeIcon, LockIcon, ShieldAlertIcon, SquarePenIcon, UsersIcon } from "lucide-react";
import * as React from "react";

import type { AgentConfig } from "../types";
import type { CurrentConversation, VisibilityResult } from "../use-agent-chat";

export interface AgentVisibilityControlProps {
  config: AgentConfig;
  conversation: CurrentConversation;
  onSetVisibility: (
    visibility: "private" | "public",
    opts?: { scopeEventId?: string },
  ) => void | Promise<VisibilityResult | void>;
  /** Start a fresh conversation — offered when this one can't be shared. */
  onNewConversation?: () => void;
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
 * Host (event) scope must resolve to ONE event before sharing — that event's
 * organizers become the audience, and everything in the conversation becomes
 * theirs to read. So (design §1):
 *   1. the conversation worked on exactly one event → that event, no question
 *      asked; it is the only audience the history is safe for;
 *   2. it worked on several → it cannot be shared at all. Handing one event's
 *      organizers a transcript full of another event's data is the leak this
 *      prevents; the host is offered a fresh conversation instead;
 *   3. it worked on none → ask. The host's current page (or their only event)
 *      is preselected, but the choice is theirs to confirm.
 *
 * The backend enforces the same three rules — this is the readable half.
 */
export function AgentVisibilityControl({
  config,
  conversation,
  onNewConversation,
  onSetVisibility,
}: AgentVisibilityControlProps) {
  const [open, setOpen] = React.useState(false);
  const [refusal, setRefusal] = React.useState<string | null>(null);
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

  // Resolve the scope event (event scope only).
  const inferred = conversation.inferred_event_ids ?? [];
  const soleInferred = inferred.length === 1 ? inferred[0] : null;
  // More than one event in the history: there is no safe audience for it.
  const tooManyEvents = eventScoped && inferred.length > 1;
  const soleEvent = events && events.length === 1 ? events[0].id : null;
  const pageEvent = eventScoped ? (collab?.getEventId?.() ?? null) : null;
  // Nothing inferred → the host confirms the event, with the page's (or their
  // only) event preselected so it stays one click.
  const suggested = picked || pageEvent || soleEvent || "";
  const needsPicker = eventScoped && !soleInferred && !tooManyEvents;
  const chosenEventId = eventScoped ? (soleInferred ?? (suggested || null)) : null;
  const missingEvent = eventScoped && !chosenEventId;
  const eventTitle = (id: string | null) =>
    (id ? events?.find((event) => event.id === id)?.title : null) ?? null;
  const chosenEventTitle = eventTitle(chosenEventId);
  const blockedTitles = tooManyEvents
    ? inferred.map((id, index) => eventTitle(id) ?? `Event ${index + 1}`)
    : [];

  const makePublic = () => {
    setRefusal(null);
    void Promise.resolve(
      onSetVisibility("public", chosenEventId ? { scopeEventId: chosenEventId } : undefined),
    ).then((result) => {
      // A refusal is the whole point of the interaction — keep the popover open
      // and say why, instead of closing on a silent no-op.
      if (result && result.status === "error") {
        setRefusal(result.message ?? "This conversation can't be shared.");
        return;
      }
      setOpen(false);
    });
  };
  const makePrivate = () => {
    onSetVisibility("private");
    setOpen(false);
  };
  const startFresh = () => {
    setOpen(false);
    onNewConversation?.();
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
        ) : tooManyEvents ? (
          /* Several events in one transcript: whichever event's organizers we
             shared it with would also get the others' data. */
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 font-medium text-sm">
              <ShieldAlertIcon className="size-4 text-destructive" />
              This one can't be shared
            </div>
            <p className="text-muted-foreground text-xs">
              It covers{" "}
              <span className="font-medium text-foreground/80">
                {blockedTitles.slice(0, 3).join(", ")}
                {blockedTitles.length > 3 ? ` +${blockedTitles.length - 3} more` : ""}
              </span>
              . Sharing it would show one event's organizers everything it holds about the others.
            </p>
            <p className="text-muted-foreground text-xs">
              Start a new conversation about the event you want to share, and make that one public.
            </p>
            {onNewConversation ? (
              <Button className="mt-1 w-full" onClick={startFresh} size="sm">
                <SquarePenIcon />
                New conversation
              </Button>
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
            {eventScoped ? (
              <p className="text-muted-foreground text-xs">
                From then on it stays on that event — anything about your other events needs a private
                conversation.
              </p>
            ) : null}

            {/* Event scope: resolve or pick the event whose organizers get access. */}
            {eventScoped && needsPicker ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs">
                  <span className="font-medium">Which event is this about?</span>
                  <span className="text-muted-foreground">
                    {" "}
                    Only that event's organizers will be able to see this conversation.
                  </span>
                </span>
                <Select onValueChange={(value) => setPicked((value as string) ?? "")} value={suggested}>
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

            {refusal ? <p className="text-destructive text-xs">{refusal}</p> : null}

            <Button className="mt-1 w-full" disabled={missingEvent} onClick={makePublic} size="sm">
              Make public
            </Button>
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
