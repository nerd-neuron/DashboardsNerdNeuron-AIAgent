"use client";

import { Button, cn } from "@nerdneuron/ui-react";
import { MapPinIcon, RouteIcon } from "lucide-react";
import * as React from "react";

import type { SpotlightBlock } from "../types";

export interface AgentSpotlightCardProps {
  block: SpotlightBlock;
  /** Replay the steps on the page. Absent → the card is a plain record. */
  onReplay?: () => void;
  className?: string;
}

/** "dashboard-intro" → "Dashboard intro". */
function presetLabel(preset: string): string {
  const spaced = preset.replaceAll(/[-_]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * The record of a `show_on_screen` call. The highlight itself lives in the host
 * page (see {@link AgentConfig.onSpotlight}); this card says what was pointed at,
 * step by step, and offers to show it again — a tour the user dismissed halfway
 * through is one press away, without asking the agent to repeat itself.
 */
export function AgentSpotlightCard({ block, className, onReplay }: AgentSpotlightCardProps) {
  const isTour = block.mode === "tour";
  const steps = block.steps ?? [];
  const heading = block.preset
    ? `${presetLabel(block.preset)} tour`
    : isTour
      ? `Guided tour · ${steps.length} step${steps.length === 1 ? "" : "s"}`
      : "Pointed out on screen";

  return (
    <div
      className={cn("w-full max-w-full rounded-2xl border border-border bg-card p-3.5 shadow-soft", className)}
      data-spotlight-request={block.request_id}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            {isTour ? <RouteIcon className="size-3.5" /> : <MapPinIcon className="size-3.5" />}
          </span>
          <div className="min-w-0">
            <div className="truncate font-medium text-sm">{heading}</div>
            <div className="text-muted-foreground text-xs">
              {block.preset && steps.length === 0
                ? "Walk through it with Back and Next on the page."
                : isTour
                  ? "Shown on the page with Back and Next."
                  : "Highlighted on the page."}
            </div>
          </div>
        </div>
        {onReplay ? (
          <Button onClick={onReplay} size="sm" variant="outline">
            Show again
          </Button>
        ) : null}
      </div>

      {steps.length > 0 ? (
        <ol className="mt-2.5 flex flex-col gap-1.5">
          {steps.slice(0, 12).map((step, index) => (
            <li className="flex items-start gap-2 text-sm" key={`${block.request_id}-${index}`}>
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] text-muted-foreground tabular-nums">
                {index + 1}
              </span>
              <div className="min-w-0">
                <div className="truncate font-medium">{step.title?.trim() || step.target}</div>
                {step.body ? (
                  <div className="line-clamp-2 text-muted-foreground text-xs">{step.body}</div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
