"use client";

import { Button, cn } from "@momentumworld/ui-react";
import { SparklesIcon } from "lucide-react";
import * as React from "react";

import type { AgentWelcomeCard } from "../types";

export interface WelcomeCardProps {
  welcome: AgentWelcomeCard;
  /** Send `welcome.message` as the user. */
  onStart: (message: string) => void;
  className?: string;
}

/**
 * The one-time card a dashboard shows a first-time visitor on the empty state
 * ({@link AgentConfig.welcome}). Its button sends the host's message — "Show me
 * around" — so the agent, not a script, opens the tour; the host records that
 * the offer was made and stops passing `welcome` afterwards.
 */
export function WelcomeCard({ className, onStart, welcome }: WelcomeCardProps) {
  const [pressed, setPressed] = React.useState(false);
  const start = () => {
    if (pressed) return;
    setPressed(true);
    try {
      welcome.onStart?.();
    } finally {
      onStart(welcome.message);
    }
  };
  return (
    <div
      className={cn(
        "relative w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card p-4 text-left shadow-xs",
        className,
      )}
      data-agent-welcome
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-10 -right-10 size-32 rounded-full bg-primary/10 blur-2xl"
      />
      <div className="flex items-center gap-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <SparklesIcon className="size-4" />
        </span>
        <div className="font-medium text-sm">{welcome.title}</div>
      </div>
      {welcome.body ? <p className="mt-2 text-muted-foreground text-sm">{welcome.body}</p> : null}
      <div className="mt-3 flex items-center gap-2">
        <Button disabled={pressed} onClick={start} size="sm">
          {welcome.buttonLabel ?? "Start the tour"}
        </Button>
        {welcome.dismissLabel && welcome.onDismiss ? (
          <Button disabled={pressed} onClick={welcome.onDismiss} size="sm" variant="ghost">
            {welcome.dismissLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
