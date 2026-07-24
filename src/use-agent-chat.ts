"use client";

import * as React from "react";

import { AgentApiClient, AgentApiError } from "./api-client";
import type {
  AgentConfig,
  AgentMessage,
  AgentPublicConfig,
  AgentStreamEvent,
  ConversationSummary,
  PendingApproval,
} from "./types";

/** Prefix marking a locally-added user message not yet echoed back by the server. */
const OPTIMISTIC_ID_PREFIX = "optimistic-";
/** Prefix for the transient assistant bubble that fills in while text streams. */
const STREAMING_ID_PREFIX = "streaming-";

let optimisticCounter = 0;
let streamingCounter = 0;

function buildOptimisticUserMessage(text: string, files?: File[]): AgentMessage {
  optimisticCounter += 1;
  const attachments = (files ?? []).map((file, index) => ({
    id: `${OPTIMISTIC_ID_PREFIX}att-${optimisticCounter}-${index}`,
    filename: file.name,
    format: file.name.split(".").pop()?.toLowerCase() ?? "file",
    size_bytes: file.size,
  }));
  return {
    id: `${OPTIMISTIC_ID_PREFIX}${optimisticCounter}`,
    role: "user",
    content: text,
    created_at: new Date().toISOString(),
    ...(attachments.length ? { attachments } : {}),
  } as AgentMessage;
}

export interface AgentChatState {
  agentInfo: AgentPublicConfig | null;
  conversationId: string | null;
  /** Increments each time the transcript is loaded/replaced wholesale
   * (open a saved conversation, start a new chat). Not bumped by live sends. */
  conversationEpoch: number;
  conversations: ConversationSummary[];
  messages: AgentMessage[];
  pendingApprovals: PendingApproval[];
  sending: boolean;
  resolvingApprovalId: string | null;
  error: string | null;
}

export interface AgentChatActions {
  send: (text: string, files?: File[]) => Promise<void>;
  transcribe: (audio: Blob) => Promise<string>;
  resolveApproval: (callId: string, approve: boolean) => Promise<void>;
  newChat: () => void;
  openConversation: (conversationId: string) => Promise<void>;
  refreshConversations: () => Promise<ConversationSummary[]>;
  deleteConversation: (conversationId: string) => Promise<void>;
  clearError: () => void;
}

/**
 * Headless chat state for an Agent Mode agent: message history, sending,
 * pending write-tool approvals, and conversation management. UI-agnostic.
 */
export function useAgentChat(config: AgentConfig): AgentChatState & AgentChatActions {
  const client = React.useMemo(() => new AgentApiClient(config), [config]);

  const [agentInfo, setAgentInfo] = React.useState<AgentPublicConfig | null>(null);
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  // Bumped only when the transcript is loaded/replaced wholesale — opening a
  // saved conversation or starting a new chat. Live sends never touch it. The
  // widget uses it to re-baseline page-follow so restoring a past conversation
  // never navigates; only tool calls that arrive afterwards do.
  const [conversationEpoch, setConversationEpoch] = React.useState(0);
  const [conversations, setConversations] = React.useState<ConversationSummary[]>([]);
  const [messages, setMessages] = React.useState<AgentMessage[]>([]);
  const [pendingApprovals, setPendingApprovals] = React.useState<PendingApproval[]>([]);
  const [sending, setSending] = React.useState(false);
  const [resolvingApprovalId, setResolvingApprovalId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    client
      .getConfig()
      .then((info) => {
        if (!cancelled) setAgentInfo(info);
      })
      .catch(() => {
        // Non-fatal: the panel falls back to config-provided naming.
      });
    return () => {
      cancelled = true;
    };
  }, [client]);

  const handleFailure = React.useCallback((err: unknown) => {
    const message =
      err instanceof AgentApiError
        ? err.message
        : "Something went wrong. Please try again.";
    setError(message);
  }, []);

  const applyResponse = React.useCallback(
    (response: {
      status?: string;
      message?: string;
      conversation_id?: string;
      messages?: AgentMessage[];
      pending_approvals?: PendingApproval[];
    }) => {
      if (response.status === "error" && !response.messages?.length) {
        setError(response.message ?? "The assistant could not answer.");
        return;
      }
      if (response.conversation_id) setConversationId(response.conversation_id);
      if (response.messages?.length) {
        setMessages((current) => {
          // The server now returns the real persisted user message (with its
          // real id) alongside the reply. Swap it for the optimistic
          // placeholder, carrying the placeholder's id as `client_key` so the
          // bubble keeps its React key and doesn't remount (blink).
          const settled = current.filter((message) => !message.id.startsWith(OPTIMISTIC_ID_PREFIX));
          const optimistic = current.filter((message) => message.id.startsWith(OPTIMISTIC_ID_PREFIX));
          const seen = new Set(settled.map((message) => message.id));
          const fresh = response.messages?.filter((message) => !seen.has(message.id)) ?? [];
          const placeholder = optimistic[optimistic.length - 1];
          if (placeholder) {
            const echoIndex = fresh.findIndex((message) => message.role === "user");
            if (echoIndex !== -1) {
              fresh[echoIndex] = { ...fresh[echoIndex], client_key: placeholder.client_key ?? placeholder.id };
            }
          }
          return [...settled, ...fresh];
        });
      }
      setPendingApprovals(response.pending_approvals ?? []);
      if (response.status === "error" && response.message) {
        setError(response.message);
      }
    },
    [],
  );

  // Apply one streamed SSE event to state. `ctx.streamingId` tracks the transient
  // assistant bubble that text deltas fill in until its finalized message arrives.
  const handleStreamEvent = React.useCallback(
    (event: AgentStreamEvent, ctx: { streamingId: string | null }) => {
      switch (event.type) {
        case "conversation":
          setConversationId(event.conversation_id);
          break;
        case "user_message":
          setMessages((current) => {
            const settled = current.filter((message) => !message.id.startsWith(OPTIMISTIC_ID_PREFIX));
            if (settled.some((message) => message.id === event.message.id)) return settled;
            // Swap the in-flight placeholder — the LAST optimistic message —
            // in place (not remove + append): carrying its id as `client_key`
            // keeps the bubble's React key stable, so the DOM node survives
            // and the entry animation doesn't replay — no blink on send.
            // Stale placeholders left behind by earlier FAILED sends are
            // dropped, otherwise they'd linger as phantom duplicates.
            const optimistic = current.filter((message) => message.id.startsWith(OPTIMISTIC_ID_PREFIX));
            const placeholder = optimistic[optimistic.length - 1];
            if (!placeholder) return [...settled, event.message];
            return current
              .filter((message) => !message.id.startsWith(OPTIMISTIC_ID_PREFIX) || message.id === placeholder.id)
              .map((message) =>
                message.id === placeholder.id
                  ? { ...event.message, client_key: placeholder.client_key ?? placeholder.id }
                  : message,
              );
          });
          break;
        case "text_delta": {
          if (!ctx.streamingId) {
            streamingCounter += 1;
            ctx.streamingId = `${STREAMING_ID_PREFIX}${streamingCounter}`;
            const bubble: AgentMessage = {
              id: ctx.streamingId,
              role: "assistant",
              content: event.delta,
              created_at: new Date().toISOString(),
            } as AgentMessage;
            setMessages((current) => [...current, bubble]);
          } else {
            const id = ctx.streamingId;
            setMessages((current) =>
              current.map((message) =>
                message.id === id ? { ...message, content: (message.content ?? "") + event.delta } : message,
              ),
            );
          }
          break;
        }
        case "assistant_message": {
          const streamingId = ctx.streamingId;
          ctx.streamingId = null;
          setMessages((current) => {
            if (current.some((message) => message.id === event.message.id)) {
              return streamingId ? current.filter((message) => message.id !== streamingId) : current;
            }
            // Finalize the streamed bubble in place, keeping its id as the
            // render key — replacing it with a freshly-keyed message would
            // remount the whole reply and replay the fade-in (a visible blink).
            if (streamingId) {
              const index = current.findIndex((message) => message.id === streamingId);
              if (index !== -1) {
                const next = [...current];
                next[index] = { ...event.message, client_key: streamingId };
                return next;
              }
            }
            return [...current, event.message];
          });
          break;
        }
        case "tool_result":
          setMessages((current) => {
            const seen = new Set(current.map((message) => message.id));
            return seen.has(event.message.id) ? current : [...current, event.message];
          });
          break;
        case "pending_approvals":
          setPendingApprovals(event.approvals ?? []);
          break;
        case "error":
          setError(event.message);
          break;
        case "done":
          if (event.conversation_id) setConversationId(event.conversation_id);
          if (event.pending_approvals) setPendingApprovals(event.pending_approvals);
          break;
      }
    },
    [],
  );

  const streamingEnabled = config.streaming !== false && typeof ReadableStream !== "undefined";

  const send = React.useCallback(
    async (text: string, files?: File[]) => {
      if (sending) return;
      if (!text.trim() && !(files && files.length)) return;
      setSending(true);
      setError(null);
      // Show the user's message immediately (then the typing indicator), rather
      // than waiting for the whole tool loop to finish before it appears.
      setMessages((current) => [...current, buildOptimisticUserMessage(text, files)]);
      try {
        if (streamingEnabled) {
          const ctx = { streamingId: null as string | null };
          let started = false;
          try {
            await client.streamMessage(text, conversationId, files, (event) => {
              started = true;
              handleStreamEvent(event, ctx);
            });
            return;
          } catch (err) {
            // Mid-stream failure: surface it. Failure to start: fall back below.
            if (started) throw err;
          }
        }
        const response = await client.sendMessage(text, conversationId, files);
        applyResponse(response);
      } catch (err) {
        handleFailure(err);
      } finally {
        setSending(false);
      }
    },
    [applyResponse, client, conversationId, handleFailure, handleStreamEvent, sending, streamingEnabled],
  );

  const transcribe = React.useCallback(
    async (audio: Blob): Promise<string> => {
      const { text } = await client.transcribe(audio);
      return text;
    },
    [client],
  );

  const resolveApproval = React.useCallback(
    async (callId: string, approve: boolean) => {
      if (resolvingApprovalId) return;
      setResolvingApprovalId(callId);
      setError(null);
      try {
        if (streamingEnabled) {
          const ctx = { streamingId: null as string | null };
          let started = false;
          try {
            await client.streamResolveApproval(callId, approve, (event) => {
              started = true;
              handleStreamEvent(event, ctx);
            });
            return;
          } catch (err) {
            if (started) throw err;
          }
        }
        const response = await client.resolveApproval(callId, approve);
        applyResponse(response);
      } catch (err) {
        handleFailure(err);
      } finally {
        setResolvingApprovalId(null);
      }
    },
    [applyResponse, client, handleFailure, handleStreamEvent, resolvingApprovalId, streamingEnabled],
  );

  const newChat = React.useCallback(() => {
    setConversationId(null);
    setMessages([]);
    setPendingApprovals([]);
    setError(null);
    setConversationEpoch((e) => e + 1);
  }, []);

  const refreshConversations = React.useCallback(async (): Promise<ConversationSummary[]> => {
    try {
      const { conversations: list } = await client.listConversations();
      setConversations(list);
      return list;
    } catch (err) {
      handleFailure(err);
      return [];
    }
  }, [client, handleFailure]);

  const openConversation = React.useCallback(
    async (id: string) => {
      setError(null);
      try {
        const payload = await client.getConversation(id);
        setConversationId(id);
        setMessages(payload.messages ?? []);
        setPendingApprovals(payload.pending_approvals ?? []);
        setConversationEpoch((e) => e + 1);
      } catch (err) {
        handleFailure(err);
      }
    },
    [client, handleFailure],
  );

  const deleteConversation = React.useCallback(
    async (id: string) => {
      try {
        await client.deleteConversation(id);
        setConversations((current) => current.filter((c) => c.id !== id));
        if (conversationId === id) newChat();
      } catch (err) {
        handleFailure(err);
      }
    },
    [client, conversationId, handleFailure, newChat],
  );

  const clearError = React.useCallback(() => setError(null), []);

  return {
    agentInfo,
    clearError,
    conversationId,
    conversationEpoch,
    conversations,
    deleteConversation,
    error,
    messages,
    newChat,
    openConversation,
    pendingApprovals,
    refreshConversations,
    resolveApproval,
    resolvingApprovalId,
    send,
    sending,
    transcribe,
  };
}
