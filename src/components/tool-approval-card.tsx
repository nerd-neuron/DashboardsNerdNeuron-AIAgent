"use client";

import {
  Button,
  ChatToolCard,
  ChatToolCardActions,
  ChatToolCardHeader,
  Group,
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
  Spinner,
} from "@momentumworld/ui-react";
import { CheckCheckIcon, ChevronDownIcon, ShieldAlertIcon } from "lucide-react";
import * as React from "react";

import { resolveToolPresentation } from "../tool-presentation";
import type { DescribeToolCall, PendingApproval } from "../types";

export interface ToolApprovalCardProps {
  approval: PendingApproval;
  resolving: boolean;
  onResolve: (callId: string, approve: boolean) => void;
  /** Host-app hook that turns the tool call into plain language. */
  describeToolCall?: DescribeToolCall;
  /** Remember this tool and auto-approve it from now on. */
  onAlwaysApprove: (toolName: string) => void;
}

/**
 * Approval prompt for a write action the agent wants to perform. Arguments are
 * shown in plain language (technical ids/keys hidden, or a host-provided
 * description) so the user understands exactly what will change. The primary
 * action is a split button: "Approve" once, or "Always approve" this tool.
 */
export function ToolApprovalCard({
  approval,
  describeToolCall,
  onAlwaysApprove,
  onResolve,
  resolving,
}: ToolApprovalCardProps) {
  const { details, summary, title } = resolveToolPresentation(
    describeToolCall,
    approval.tool_name,
    (approval.arguments ?? {}) as Record<string, unknown>,
  );

  return (
    <ChatToolCard className="border-warning/40">
      <ChatToolCardHeader>
        <ShieldAlertIcon className="size-4 text-warning" />
        Approval needed
      </ChatToolCardHeader>
      <p className="mt-1 text-muted-foreground">
        {summary ?? (
          <>
            The assistant wants to <span className="font-medium text-foreground">{title.toLowerCase()}</span> — this
            will change your data.
          </>
        )}
      </p>
      {details.length > 0 && (
        <dl className="mt-2 space-y-1 rounded-lg bg-muted p-2 text-xs">
          {details.map((detail) => (
            <div className="flex gap-2" key={detail.label}>
              <dt className="shrink-0 text-muted-foreground">{detail.label}</dt>
              <dd className="min-w-0 break-words font-medium text-foreground">{detail.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <ChatToolCardActions>
        <Button disabled={resolving} onClick={() => onResolve(approval.id, false)} size="sm" variant="outline">
          Decline
        </Button>
        <Group>
          <Button disabled={resolving} onClick={() => onResolve(approval.id, true)} size="sm">
            {resolving ? <Spinner /> : null}
            Approve
          </Button>
          <Menu>
            <MenuTrigger
              render={
                <Button aria-label="More approve options" disabled={resolving} size="icon-sm" variant="default">
                  <ChevronDownIcon />
                </Button>
              }
            />
            <MenuPopup align="end">
              <MenuItem
                onClick={() => {
                  onAlwaysApprove(approval.tool_name);
                  onResolve(approval.id, true);
                }}
              >
                <CheckCheckIcon />
                Always approve “{title}”
              </MenuItem>
            </MenuPopup>
          </Menu>
        </Group>
      </ChatToolCardActions>
    </ChatToolCard>
  );
}
