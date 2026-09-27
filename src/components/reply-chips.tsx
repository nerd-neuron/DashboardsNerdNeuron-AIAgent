"use client";

import { cn } from "@momentumworld/ui-react";
import { ArrowRightIcon } from "lucide-react";
import * as React from "react";

export interface ReplyChipsProps {
  /** The replies, most likely first — the first is drawn as the primary one. */
  options: string[];
  onPick: (option: string) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Answers the user can give with one tap, right-aligned where their own message
 * would appear: the likeliest in ink with an arrow, the rest as quiet chips.
 */
export function ReplyChips({ className, disabled, onPick, options }: ReplyChipsProps) {
  if (!options.length) return null;
  const [primary, ...rest] = options;
  return (
    <div className={cn("flex flex-col items-end gap-2", className)} data-slot="agent-reply-chips">
      <button
        className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-left font-semibold text-primary-foreground text-sm shadow-xs transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-50"
        disabled={disabled}
        onClick={() => onPick(primary)}
        type="button"
      >
        <span className="min-w-0">{primary}</span>
        <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
      </button>
      {rest.length ? (
        <div className="flex flex-wrap justify-end gap-2">
          {rest.map((option) => (
            <button
              className="inline-flex max-w-full cursor-pointer items-center rounded-full border border-border bg-card px-3.5 py-2 text-left text-foreground text-sm shadow-xs transition-colors hover:bg-accent disabled:cursor-default disabled:opacity-50"
              disabled={disabled}
              key={option}
              onClick={() => onPick(option)}
              type="button"
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
