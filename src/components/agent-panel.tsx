"use client";

import {
  Button,
  Chat,
  ChatInput,
  ChatMessages,
  ChatTypingIndicator,
  cn,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@cntyclub/ui-react";
import {
  HistoryIcon,
  Maximize2Icon,
  Minimize2Icon,
  SparklesIcon,
  SquarePenIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import * as React from "react";

import type { AgentChatActions, AgentChatState } from "../use-agent-chat";
import type { AgentConfig } from "../types";
import { MessageItem } from "./message-item";
import { ToolApprovalCard } from "./tool-approval-card";

export interface AgentPanelProps {
  config: AgentConfig;
  chat: AgentChatState & AgentChatActions;
  /** Fullscreen "Agent Mode" is active. */
  agentMode: boolean;
  /** Hide the expand button (mobile is always fullscreen). */
  canToggleAgentMode: boolean;
  onToggleAgentMode: () => void;
  onClose: () => void;
  className?: string;
}

/**
 * The chat surface shared by the popup panel and fullscreen Agent Mode.
 * Header (title, history, new chat, expand/collapse, close) + messages + input.
 */
export function AgentPanel({
  agentMode,
  canToggleAgentMode,
  chat,
  className,
  config,
  onClose,
  onToggleAgentMode,
}: AgentPanelProps) {
  const [draft, setDraft] = React.useState("");
  const [view, setView] = React.useState<"chat" | "history">("chat");

  const agentName = config.agentName ?? chat.agentInfo?.name ?? "Assistant";
  const suggestions = config.suggestions ?? [
    "What can you help me with?",
    "Give me a quick summary of my data.",
  ];

  const handleSubmit = React.useCallback(
    (text: string) => {
      setDraft("");
      void chat.send(text);
    },
    [chat],
  );

  const openHistory = React.useCallback(() => {
    setView("history");
    void chat.refreshConversations();
  }, [chat]);

  const busy = chat.sending || chat.resolvingApprovalId !== null;

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col overflow-hidden bg-background text-foreground",
        className,
      )}
      data-slot="agent-panel"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center gap-1 border-border border-b px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <SparklesIcon className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate font-medium text-sm">{agentName}</div>
            {config.tagline ? (
              <div className="truncate text-muted-foreground text-xs">{config.tagline}</div>
            ) : null}
          </div>
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Conversation history"
                onClick={view === "history" ? () => setView("chat") : openHistory}
                size="icon-sm"
                variant="ghost"
              >
                <HistoryIcon />
              </Button>
            }
          />
          <TooltipContent>History</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="New chat"
                onClick={() => {
                  chat.newChat();
                  setView("chat");
                }}
                size="icon-sm"
                variant="ghost"
              >
                <SquarePenIcon />
              </Button>
            }
          />
          <TooltipContent>New chat</TooltipContent>
        </Tooltip>

        {canToggleAgentMode ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={agentMode ? "Exit Agent Mode" : "Enter Agent Mode"}
                  onClick={onToggleAgentMode}
                  size="icon-sm"
                  variant="ghost"
                >
                  {agentMode ? <Minimize2Icon /> : <Maximize2Icon />}
                </Button>
              }
            />
            <TooltipContent>{agentMode ? "Exit Agent Mode" : "Agent Mode"}</TooltipContent>
          </Tooltip>
        ) : null}

        <Button aria-label="Close" onClick={onClose} size="icon-sm" variant="ghost">
          <XIcon />
        </Button>
      </div>

      {view === "history" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
          {chat.conversations.length === 0 ? (
            <p className="p-4 text-center text-muted-foreground text-sm">
              No conversations yet.
            </p>
          ) : (
            chat.conversations.map((conversation) => (
              <div
                className="group flex items-center gap-1 rounded-lg hover:bg-accent"
                key={conversation.id}
              >
                <button
                  className="min-w-0 flex-1 cursor-pointer px-3 py-2 text-left"
                  onClick={() => {
                    void chat.openConversation(conversation.id);
                    setView("chat");
                  }}
                  type="button"
                >
                  <span className="block truncate text-sm">{conversation.title || "Untitled"}</span>
                  <span className="block text-muted-foreground text-xs">
                    {new Date(conversation.updated_at).toLocaleString()}
                  </span>
                </button>
                <Button
                  aria-label="Delete conversation"
                  className="opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={() => void chat.deleteConversation(conversation.id)}
                  size="icon-xs"
                  variant="destructive-ghost"
                >
                  <Trash2Icon />
                </Button>
              </div>
            ))
          )}
        </div>
      ) : (
        <Chat>
          <ChatMessages className={cn(agentMode && "mx-auto w-full max-w-3xl")}>
            {chat.messages.length === 0 && !chat.sending ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <SparklesIcon className="size-6" />
                </span>
                <div>
                  <p className="font-medium text-sm">Hi! I'm {agentName}.</p>
                  <p className="mt-1 text-muted-foreground text-sm">
                    Ask me anything about your data — I can look things up and take actions
                    (with your approval).
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  {suggestions.slice(0, 3).map((suggestion) => (
                    <Button
                      key={suggestion}
                      onClick={() => handleSubmit(suggestion)}
                      size="sm"
                      variant="outline"
                    >
                      {suggestion}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {chat.messages.map((message) => (
                  <MessageItem key={message.id} message={message} />
                ))}
                {chat.pendingApprovals.map((approval) => (
                  <ToolApprovalCard
                    approval={approval}
                    key={approval.id}
                    onResolve={(callId, approve) => void chat.resolveApproval(callId, approve)}
                    resolving={chat.resolvingApprovalId === approval.id}
                  />
                ))}
                {busy ? <ChatTypingIndicator /> : null}
              </>
            )}
          </ChatMessages>

          {chat.error ? (
            <div className="mx-3 mb-1 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-destructive text-xs">
              <span className="min-w-0 truncate">{chat.error}</span>
              <button className="shrink-0 cursor-pointer font-medium" onClick={chat.clearError} type="button">
                Dismiss
              </button>
            </div>
          ) : null}

          <ChatInput
            className={cn(agentMode && "mx-auto w-full max-w-3xl border-t-0")}
            disabled={busy || chat.pendingApprovals.length > 0}
            onSubmit={handleSubmit}
            onValueChange={setDraft}
            placeholder={
              chat.pendingApprovals.length > 0
                ? "Approve or decline the pending action first…"
                : `Ask ${agentName}…`
            }
            value={draft}
          />
        </Chat>
      )}
    </div>
  );
}
