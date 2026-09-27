"use client";

import * as React from "react";

import type { AgentWelcomeCard } from "../types";
import { ReplyChips } from "./reply-chips";
import { WelcomeCard } from "./welcome-card";

export interface PersonaEmptyStateProps {
  name: string;
  /** The greeting, as the agent's first message. */
  greeting?: string;
  suggestions: string[];
  welcome?: AgentWelcomeCard;
  onSend: (message: string) => void;
}

/**
 * A fresh conversation in the `persona` look: the agent speaks first, on its card,
 * and the suggestions wait as replies by the composer instead of as a menu.
 */
export function PersonaEmptyState({ greeting, name, onSend, suggestions, welcome }: PersonaEmptyStateProps) {
  return (
    <div className="flex min-h-full flex-col gap-4 px-1 pt-2 pb-1" data-slot="agent-persona-empty">
      <div className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-foreground text-sm leading-relaxed shadow-xs">
        {greeting ?? `Hi, I'm ${name}. Ask me anything — I can look things up and make changes, with your approval.`}
      </div>
      {welcome ? <WelcomeCard className="max-w-none" onStart={onSend} welcome={welcome} /> : null}
      <div className="flex-1" />
      <ReplyChips onPick={onSend} options={suggestions.slice(0, 4)} />
    </div>
  );
}
