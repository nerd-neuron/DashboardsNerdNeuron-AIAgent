"use client";

import {
  Button,
  ChatToolCard,
  ChatToolCardActions,
  ChatToolCardHeader,
  Spinner,
} from "@cntyclub/ui-react";
import { ShieldAlertIcon } from "lucide-react";
import * as React from "react";

import type { PendingApproval } from "../types";

function humanizeToolName(toolName: string): string {
  return toolName.replace(/^[a-z]+_/, "").replaceAll("_", " ");
}

export interface ToolApprovalCardProps {
  approval: PendingApproval;
  resolving: boolean;
  onResolve: (callId: string, approve: boolean) => void;
}

/**
 * Approval prompt for a write action the agent wants to perform. The stored
 * arguments are shown so the user knows exactly what will change; nothing runs
 * until they approve.
 */
export function ToolApprovalCard({ approval, onResolve, resolving }: ToolApprovalCardProps) {
  const argumentEntries = Object.entries(approval.arguments ?? {});

  return (
    <ChatToolCard className="border-warning/40">
      <ChatToolCardHeader>
        <ShieldAlertIcon className="size-4 text-warning" />
        Approval needed
      </ChatToolCardHeader>
      <p className="mt-1 text-muted-foreground">
        The assistant wants to run{" "}
        <span className="font-medium text-foreground">{humanizeToolName(approval.tool_name)}</span>{" "}
        — this will change your data.
      </p>
      {argumentEntries.length > 0 && (
        <dl className="mt-2 space-y-0.5 rounded-lg bg-muted p-2 font-mono text-xs">
          {argumentEntries.slice(0, 8).map(([key, value]) => (
            <div className="flex gap-2" key={key}>
              <dt className="shrink-0 text-muted-foreground">{key}:</dt>
              <dd className="truncate">{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
            </div>
          ))}
          {argumentEntries.length > 8 && (
            <div className="text-muted-foreground">…and {argumentEntries.length - 8} more</div>
          )}
        </dl>
      )}
      <ChatToolCardActions>
        <Button
          disabled={resolving}
          onClick={() => onResolve(approval.id, false)}
          size="sm"
          variant="outline"
        >
          Decline
        </Button>
        <Button disabled={resolving} onClick={() => onResolve(approval.id, true)} size="sm">
          {resolving ? <Spinner /> : null}
          Approve
        </Button>
      </ChatToolCardActions>
    </ChatToolCard>
  );
}
