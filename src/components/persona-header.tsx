"use client";

import * as React from "react";

import type { AgentPersona } from "../types";
import { PersonaAvatar } from "./persona-avatar";

export interface PersonaHeaderProps {
  name: string;
  persona?: AgentPersona;
  /** A line under the name: who is typing, or the tagline. */
  status?: React.ReactNode;
  busy?: boolean;
  /** Left of the actions row — e.g. the avatars of a shared conversation's participants. */
  start?: React.ReactNode;
  /** The panel's own header controls, top right. */
  actions: React.ReactNode;
}

/**
 * The top of the conversation in the `persona` look: the controls in a quiet row,
 * then the agent's portrait with its name on a chip — the demo's "Ada" header. The
 * shade under it keeps scrolled messages from colliding with the portrait.
 */
export function PersonaHeader({ actions, busy, name, persona, start, status }: PersonaHeaderProps) {
  return (
    <div className="relative z-10 shrink-0 px-2 pt-2 pb-3" data-slot="agent-persona-header">
      <div
        aria-hidden
        className="-bottom-8 pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-foreground/[0.07] via-foreground/[0.025] to-transparent"
      />
      <div className="relative flex min-h-8 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center">{start}</div>
        <div className="flex shrink-0 items-center [&_button]:text-muted-foreground">{actions}</div>
      </div>
      <div className="relative flex flex-col items-center">
        <PersonaAvatar busy={busy} name={name} persona={persona} />
        <span className="-mt-2.5 relative rounded-full border border-border bg-background px-2.5 py-0.5 font-semibold text-foreground text-xs shadow-xs">
          {name}
        </span>
        {status ? <span className="mt-1 max-w-full truncate text-muted-foreground text-xs">{status}</span> : null}
      </div>
    </div>
  );
}
