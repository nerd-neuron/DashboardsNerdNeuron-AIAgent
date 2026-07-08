"use client";

import { cn, Fab, TooltipProvider, useMediaQuery } from "@cntyclub/ui-react";
import { SparklesIcon, XIcon } from "lucide-react";
import * as React from "react";

import type { AgentConfig, AgentMessage } from "../types";
import { useAgentChat } from "../use-agent-chat";
import { useAlwaysApprove } from "../use-always-approve";
import { AgentPanel } from "./agent-panel";

export interface AgentWidgetProps {
  config: AgentConfig;
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * The embeddable Agent Mode widget.
 *
 * - Closed: a floating round button (bottom-right by default).
 * - Open on desktop: a popup panel anchored to the button, with an
 *   "Agent Mode" button that expands to a fullscreen chat. While in the popup,
 *   the widget can navigate the host app to pages related to the tools the
 *   agent uses (via `config.pages` + `config.navigate`).
 * - Open on mobile: fullscreen from the start.
 *
 * All colors come from the host app's UI-kit theme tokens, so light/dark mode
 * follows the dashboard automatically.
 */
export function AgentWidget({ config, onOpenChange, open: controlledOpen }: AgentWidgetProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = React.useCallback(
    (next: boolean) => {
      setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  const [agentMode, setAgentMode] = React.useState(false);
  const isDesktop = useMediaQuery("(min-width: 640px)", {
    defaultSSRValue: true,
    ssr: true,
  });
  const fullscreen = !isDesktop || agentMode;

  const chat = useAgentChat(config);
  const alwaysApprove = useAlwaysApprove(config.clientId);

  // ----- auto-approve trusted write tools -----
  // When the user has chosen "Always approve" for a tool, resolve its pending
  // prompts automatically (one at a time — the backend waits for siblings).
  const { pendingApprovals, resolveApproval, resolvingApprovalId } = chat;
  const { isAlwaysApproved } = alwaysApprove;
  React.useEffect(() => {
    if (!open || resolvingApprovalId) return;
    const target = pendingApprovals.find((approval) => isAlwaysApproved(approval.tool_name));
    if (target) void resolveApproval(target.id, true);
  }, [open, pendingApprovals, resolvingApprovalId, isAlwaysApproved, resolveApproval]);

  // ----- live page refresh after successful writes -----
  // When a write tool the agent ran succeeds, tell the host app so it can
  // refetch the affected data instead of the user having to reload the page.
  const firedWriteIds = React.useRef<Set<string>>(new Set());
  const { onWriteSuccess } = config;
  React.useEffect(() => {
    if (!onWriteSuccess) return;
    for (const message of chat.messages) {
      if (message.role !== "tool" || !message.is_write || message.tool_status !== "success") continue;
      if (firedWriteIds.current.has(message.id)) continue;
      firedWriteIds.current.add(message.id);
      const args = findToolArguments(chat.messages, message);
      onWriteSuccess({ arguments: args, toolName: message.tool_name ?? "" });
    }
  }, [chat.messages, onWriteSuccess]);

  // ----- page-follow navigation (popup mode only) -----
  const lastNavigatedMessageId = React.useRef<string | null>(null);
  const { messages } = chat;
  React.useEffect(() => {
    if (!open || fullscreen || !config.navigate || !config.pages?.length) return;
    const toolMessages = messages.filter((message) => message.role === "tool");
    const latest = toolMessages[toolMessages.length - 1];
    if (!latest || latest.id === lastNavigatedMessageId.current) return;
    lastNavigatedMessageId.current = latest.id;

    const mapping = config.pages.find((page) => page.tools.includes(latest.tool_name ?? ""));
    if (!mapping) return;

    const args = findToolArguments(messages, latest);
    const path = mapping.buildRoute ? mapping.buildRoute(args) : mapping.route;
    if (path) config.navigate(path);
  }, [config, fullscreen, messages, open]);

  const closePanel = React.useCallback(() => {
    setOpen(false);
    setAgentMode(false);
  }, [setOpen]);

  return (
    <TooltipProvider>
      {!open && !config.appearance?.hideLauncher ? (
        <Fab
          aria-label="Open assistant"
          onClick={() => setOpen(true)}
          position={config.appearance?.position ?? "bottom-right"}
        >
          <SparklesIcon />
        </Fab>
      ) : null}

      {open ? (
        fullscreen ? (
          <div
            aria-modal="true"
            className="fixed inset-0 z-50 flex flex-col bg-background"
            role="dialog"
          >
            <AgentPanel
              agentMode={agentMode}
              canToggleAgentMode={isDesktop}
              chat={chat}
              className="flex-1"
              config={config}
              onAlwaysApprove={alwaysApprove.setAlwaysApprove}
              onClose={closePanel}
              onToggleAgentMode={() => setAgentMode((value) => !value)}
            />
          </div>
        ) : (
          <div
            className={cn(
              "fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-border shadow-2xl",
              (config.appearance?.position ?? "bottom-right") === "bottom-left"
                ? "bottom-4 left-4 sm:bottom-6 sm:left-6"
                : "right-4 bottom-4 sm:right-6 sm:bottom-6",
            )}
            role="dialog"
            style={{
              height: `min(${config.appearance?.panelHeight ?? 640}px, calc(100dvh - 3rem))`,
              width: `min(${config.appearance?.panelWidth ?? 400}px, calc(100vw - 2rem))`,
            }}
          >
            <AgentPanel
              agentMode={false}
              canToggleAgentMode
              chat={chat}
              className="flex-1"
              config={config}
              onAlwaysApprove={alwaysApprove.setAlwaysApprove}
              onClose={closePanel}
              onToggleAgentMode={() => setAgentMode(true)}
            />
          </div>
        )
      ) : null}
    </TooltipProvider>
  );
}

/** Look up the arguments of the assistant tool_call a tool message answers. */
function findToolArguments(
  messages: AgentMessage[],
  toolMessage: AgentMessage,
): Record<string, unknown> {
  if (!toolMessage.tool_call_id) return {};
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "assistant" || !message.tool_calls) continue;
    const match = message.tool_calls.find((call) => call.id === toolMessage.tool_call_id);
    if (match) return match.arguments ?? {};
  }
  return {};
}
