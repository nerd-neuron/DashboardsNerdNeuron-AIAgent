"use client";

import { ChatPersona, ChatShade, cn } from "@momentumworld/ui-react";
import * as React from "react";

import type { AgentPersona } from "../types";
import { PersonaMedia } from "./persona-avatar";

export interface PersonaHeaderProps {
  name: string;
  persona?: AgentPersona;
  /** A line under the name: who is typing, or the tagline. */
  status?: React.ReactNode;
  busy?: boolean;
  /** The full-screen stage draws the portrait larger and gives it more air. */
  stage?: boolean;
  /** Left of the actions row — e.g. the avatars of a shared conversation's participants. */
  start?: React.ReactNode;
  /** The panel's own header controls, top right. */
  actions: React.ReactNode;
}

/**
 * The top of the conversation in the `persona` look: the controls in a quiet row, then
 * the agent's portrait with its name on a chip — the kit's `ChatPersona`. The panel's
 * shade (the kit's `ChatShade`) keeps scrolled messages from colliding with it.
 */
export function PersonaHeader({ actions, busy, name, persona, stage, start, status }: PersonaHeaderProps) {
  return (
    <div className={cn("relative z-20 shrink-0 px-2 pt-2", stage ? "pb-4" : "pb-3")} data-slot="agent-persona-header">
      {/* Reaches past the header's edge, so messages scrolling up fade under the portrait. */}
      <ChatShade className="-z-10 h-[calc(100%+2.5rem)]" side="top" />
      <div className="relative flex min-h-8 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center">{start}</div>
        <div className="flex shrink-0 items-center [&_button]:text-muted-foreground">{actions}</div>
      </div>
      <ChatPersona
        busy={busy}
        className={cn(stage ? "-mt-2" : "-mt-1")}
        media={<PersonaMedia busy={busy} name={name} persona={persona} />}
        name={name}
        size={stage ? "lg" : "default"}
        status={status}
      />
    </div>
  );
}
