"use client";

import {
  AvatarGroup,
  Button,
  Chat,
  ChatEmptyState,
  ChatEmptyStateDescription,
  ChatEmptyStateIcon,
  ChatEmptyStateTitle,
  ChatMessage,
  ChatHeader,
  ChatHeaderActions,
  ChatHeaderAvatar,
  ChatHeaderTitle,
  ChatSuggestion,
  ChatSuggestions,
  cn,
  ContextMeter,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@cntyclub/ui-react";
import {
  ChevronsRightIcon,
  HistoryIcon,
  Maximize2Icon,
  Minimize2Icon,
  SquarePenIcon,
  Trash2Icon,
  UploadCloudIcon,
  XIcon,
} from "lucide-react";
import { motion } from "motion/react";
import * as React from "react";

import { acceptAttribute, attachmentsEnabled, validateFile, type MediaCapabilities } from "../file-support";
import { groupMessages } from "../message-group";
import type { AgentChatActions, AgentChatState } from "../use-agent-chat";
import { useComposerDraft } from "../use-composer-draft";
import type { AgentConfig } from "../types";
import { AgentComposer } from "./agent-composer";
import { AgentVisibilityControl } from "./agent-visibility-control";
import { ChatScroller } from "./chat-scroller";
import { MessageItem } from "./message-item";
import { ThinkingIndicator } from "./thinking-indicator";
import { ToolActivityGroup } from "./tool-activity-group";
import { ToolApprovalCard } from "./tool-approval-card";

/** Human tooltip for the context meter, by fill state. */
function contextMeterLabel(meter: NonNullable<AgentChatState["contextMeter"]>): string {
  const pct = Math.round(meter.pct * 100);
  if (meter.state === "full") return `Context full (${pct}%) — start a new chat to continue`;
  if (meter.state === "summarizing") return `Context ${pct}% — summarizing older messages`;
  return `Context ${pct}% used`;
}

export interface AgentPanelProps {
  config: AgentConfig;
  chat: AgentChatState & AgentChatActions;
  /** Fullscreen "Agent Mode" is active. */
  agentMode: boolean;
  /** Hide the expand button (mobile is always fullscreen). */
  canToggleAgentMode: boolean;
  onToggleAgentMode: () => void;
  onClose: () => void;
  /** Remember a write tool and auto-approve its future prompts. */
  onAlwaysApprove: (toolName: string) => void;
  /** Message id to render a "New messages" divider before (arrived while closed). */
  newMessageAnchorId?: string | null;
  /**
   * Render the close control as a "collapse to the right" affordance (two right
   * chevrons) instead of an ✕. Used by the docked presentation, where closing
   * collapses the panel to the side rather than dismissing a dialog.
   */
  collapseToSide?: boolean;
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
  collapseToSide,
  config,
  newMessageAnchorId,
  onAlwaysApprove,
  onClose,
  onToggleAgentMode,
}: AgentPanelProps) {
  // Unsent composer text, persisted in localStorage so it survives closing /
  // reopening the widget and page reloads (the panel unmounts on close).
  const { draft, setDraft, clearDraft } = useComposerDraft({
    clientId: config.clientId,
    conversationId: chat.conversationId,
    conversationEpoch: chat.conversationEpoch,
    backendDraft: chat.myState?.draft_text,
  });
  const [view, setView] = React.useState<"chat" | "history">("chat");
  const [files, setFiles] = React.useState<File[]>([]);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const dragDepth = React.useRef(0);

  const agentName = config.agentName ?? chat.agentInfo?.name ?? "Assistant";
  // Vision/voice are gated by the backend (the agent must have the matching
  // provider configured); read them from the fetched config.
  const caps: MediaCapabilities = {
    visionEnabled: chat.agentInfo?.vision_enabled,
    visionMaxMb: chat.agentInfo?.vision_max_file_mb,
  };
  const uploadEnabled = attachmentsEnabled(config, caps);
  const suggestions = config.suggestions ?? [
    "What can you help me with?",
    "Give me a quick summary of my data.",
  ];

  // "Amir is typing…" — live presence for public conversations.
  const typingLabel = React.useMemo(() => {
    const names = Object.values(chat.typingUsers);
    if (!names.length) return null;
    if (names.length === 1) return `${names[0]} is typing…`;
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
    return `${names.length} people are typing…`;
  }, [chat.typingUsers]);

  // Mirror the draft to the backend too (debounced) so it can follow the user
  // across devices. No-op until the collab backend is live (saveDraft is gated);
  // local persistence above is what survives reload/reopen in the meantime.
  React.useEffect(() => {
    if (!chat.conversationId) return;
    const handle = setTimeout(() => chat.saveDraft(draft), 600);
    return () => clearTimeout(handle);
  }, [draft, chat.conversationId, chat.saveDraft]);

  const addFiles = React.useCallback(
    (incoming: File[]) => {
      const accepted: File[] = [];
      let rejection: string | null = null;
      for (const file of incoming) {
        const error = validateFile(config, file, caps);
        if (error) {
          rejection = error;
          continue;
        }
        accepted.push(file);
      }
      setUploadError(rejection);
      if (accepted.length) setFiles((current) => [...current, ...accepted].slice(0, 10));
    },
    [config, caps.visionEnabled, caps.visionMaxMb],
  );

  const removeFile = React.useCallback((index: number) => {
    setFiles((current) => current.filter((_, i) => i !== index));
  }, []);

  const handleSubmit = React.useCallback(
    (text: string) => {
      const staged = files;
      clearDraft();
      setFiles([]);
      setUploadError(null);
      void chat.send(text, staged);
    },
    [chat, clearDraft, files],
  );

  // ----- drag-and-drop file upload -----
  const onDragEnter = React.useCallback(
    (event: React.DragEvent) => {
      if (!uploadEnabled || !event.dataTransfer?.types?.includes("Files")) return;
      dragDepth.current += 1;
      setDragging(true);
    },
    [uploadEnabled],
  );
  const onDragLeave = React.useCallback((event: React.DragEvent) => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }, []);
  const onDrop = React.useCallback(
    (event: React.DragEvent) => {
      if (!uploadEnabled) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const dropped = Array.from(event.dataTransfer?.files ?? []);
      if (dropped.length) addFiles(dropped);
    },
    [addFiles, uploadEnabled],
  );

  const openHistory = React.useCallback(() => {
    setView("history");
    void chat.refreshConversations();
  }, [chat]);

  const busy = chat.sending || chat.resolvingApprovalId !== null;
  // While streaming, once the assistant's text bubble has started filling in we
  // hide the "Thinking…" dots (they'd otherwise sit under the live reply). Show
  // them whenever we're busy and the reply hasn't started yet.
  const lastMessage = chat.messages[chat.messages.length - 1];
  const replyStreaming = lastMessage?.role === "assistant" && Boolean(lastMessage.content);
  const showThinking = busy && !replyStreaming;

  return (
    <div
      className={cn(
        "relative flex min-h-0 flex-col overflow-hidden bg-background text-foreground",
        className,
      )}
      data-slot="agent-panel"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={uploadEnabled ? (event) => event.preventDefault() : undefined}
      onDrop={onDrop}
    >
      {dragging && view === "chat" ? (
        <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-2 bg-background/85 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-primary/40 border-dashed px-8 py-6 text-center">
            <UploadCloudIcon className="size-8 text-primary" />
            <div className="font-medium text-sm">Drop files to attach</div>
            <div className="text-muted-foreground text-xs">{acceptAttribute(config, caps).replaceAll(",", " · ")}</div>
          </div>
        </div>
      ) : null}
      {/* Header */}
      <ChatHeader>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <ChatHeaderAvatar />
          <ChatHeaderTitle>
            <div className="truncate font-medium text-sm">{agentName}</div>
            {typingLabel ? (
              <div className="truncate text-primary text-xs">{typingLabel}</div>
            ) : config.tagline ? (
              <div className="truncate text-muted-foreground text-xs">{config.tagline}</div>
            ) : null}
          </ChatHeaderTitle>
          {chat.participants.length > 1 ? (
            <AvatarGroup
              className="ml-0.5"
              items={chat.participants.map((participant) => ({
                alt: participant.name,
                name: participant.name,
                src: participant.avatar_url ?? undefined,
              }))}
              max={4}
              showNameOnHover
              size="sm"
            />
          ) : null}
        </div>

        <ChatHeaderActions>
        {chat.currentConversation ? (
          <AgentVisibilityControl
            config={config}
            conversation={chat.currentConversation}
            onSetVisibility={chat.setVisibility}
          />
        ) : null}
        {chat.contextMeter && chat.contextMeter.pct > 0 ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  aria-label={contextMeterLabel(chat.contextMeter)}
                  className="mr-0.5 inline-flex cursor-default items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  type="button"
                >
                  <ContextMeter
                    lockAt={chat.contextMeter.lock_at}
                    pct={chat.contextMeter.pct}
                    size={18}
                    state={chat.contextMeter.state}
                    summarizeAt={chat.contextMeter.summarize_at}
                    warnAt={chat.contextMeter.warn_at}
                  />
                </button>
              }
            />
            <TooltipContent>{contextMeterLabel(chat.contextMeter)}</TooltipContent>
          </Tooltip>
        ) : null}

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

        <Button
          aria-label={collapseToSide ? "Collapse agent" : "Close"}
          onClick={onClose}
          size="icon-sm"
          variant="ghost"
        >
          {collapseToSide ? <ChevronsRightIcon /> : <XIcon />}
        </Button>
        </ChatHeaderActions>
      </ChatHeader>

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
          <ChatScroller className={cn(agentMode && "mx-auto w-full max-w-3xl")}>
            {chat.messages.length === 0 && !chat.sending ? (
              <ChatEmptyState>
                <ChatEmptyStateIcon />
                <div>
                  <ChatEmptyStateTitle>Hi! I'm {agentName}.</ChatEmptyStateTitle>
                  <ChatEmptyStateDescription className="mt-1">
                    Ask me anything about your data — I can look things up and take actions
                    (with your approval).
                  </ChatEmptyStateDescription>
                </div>
                <ChatSuggestions>
                  {suggestions.slice(0, 4).map((suggestion, index) => (
                    <ChatSuggestion
                      index={index}
                      key={suggestion}
                      onClick={() => handleSubmit(suggestion)}
                    >
                      {suggestion}
                    </ChatSuggestion>
                  ))}
                </ChatSuggestions>
              </ChatEmptyState>
            ) : (
              <>
                {(() => {
                  const grouped = groupMessages(chat.messages);
                  const anchorKey = newMessageAnchorId
                    ? grouped.find(
                        (it) => it.kind !== "tool-activity" && it.message.id === newMessageAnchorId,
                      )?.key
                    : undefined;
                  // The reply being generated right now is the last assistant
                  // text bubble while we're sending — it gets the typewriter.
                  // (Once the send settles the bubble keeps the same key, so
                  // `useSmoothText` finishes draining on its own.)
                  let liveAssistantKey: string | null = null;
                  if (chat.sending) {
                    for (let i = grouped.length - 1; i >= 0; i -= 1) {
                      if (grouped[i].kind === "assistant-text") {
                        liveAssistantKey = grouped[i].key;
                        break;
                      }
                    }
                  }
                  return grouped.map((item) => (
                    <React.Fragment key={item.key}>
                      {item.key === anchorKey ? <NewMessagesDivider /> : null}
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                      >
                        {item.kind === "tool-activity" ? (
                          <ChatMessage from="assistant">
                            <ToolActivityGroup
                              describeToolCall={config.describeToolCall}
                              steps={item.steps}
                            />
                          </ChatMessage>
                        ) : (
                          <MessageItem animate={item.key === liveAssistantKey} message={item.message} />
                        )}
                      </motion.div>
                    </React.Fragment>
                  ));
                })()}
                {chat.pendingApprovals.map((approval) => (
                  <ToolApprovalCard
                    approval={approval}
                    describeToolCall={config.describeToolCall}
                    key={approval.id}
                    onAlwaysApprove={onAlwaysApprove}
                    onResolve={(callId, approve) => void chat.resolveApproval(callId, approve)}
                    resolving={chat.resolvingApprovalId === approval.id}
                  />
                ))}
                {showThinking ? <ThinkingIndicator /> : null}
              </>
            )}
          </ChatScroller>

          {chat.error || uploadError ? (
            <div className="mx-3 mb-1 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-destructive text-xs">
              <span className="min-w-0 truncate">{chat.error ?? uploadError}</span>
              <button
                className="shrink-0 cursor-pointer font-medium"
                onClick={() => {
                  chat.clearError();
                  setUploadError(null);
                }}
                type="button"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          <AgentComposer
            acceptAttribute={acceptAttribute(config, caps)}
            busy={busy}
            className={cn(agentMode && "mx-auto w-full max-w-3xl")}
            disabled={chat.pendingApprovals.length > 0}
            files={files}
            onError={setUploadError}
            onPickFiles={uploadEnabled ? addFiles : undefined}
            onRemoveFile={removeFile}
            onSubmit={handleSubmit}
            onTranscribe={chat.transcribe}
            onValueChange={setDraft}
            placeholder={
              chat.pendingApprovals.length > 0
                ? "Approve or decline the pending action first…"
                : `Ask ${agentName}…`
            }
            value={draft}
            voiceEnabled={chat.agentInfo?.voice_enabled}
            voiceMaxSeconds={chat.agentInfo?.voice_max_seconds}
          />
        </Chat>
      )}
    </div>
  );
}

/** Messenger-style divider marking where messages that arrived while the widget
 *  was closed begin. */
function NewMessagesDivider() {
  return (
    <div className="my-1 flex items-center gap-2" aria-label="New messages">
      <span className="h-px flex-1 bg-border" />
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        New messages
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
