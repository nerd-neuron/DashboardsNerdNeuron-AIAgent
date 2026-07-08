"use client";

import * as React from "react";

import { AgentApiClient, AgentApiError } from "./api-client";
import type {
  AgentConfig,
  AgentMessage,
  AgentPublicConfig,
  ConversationSummary,
  PendingApproval,
} from "./types";

/** Prefix marking a locally-added user message not yet echoed back by the server. */
const OPTIMISTIC_ID_PREFIX = "optimistic-";

let optimisticCounter = 0;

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
  conversations: ConversationSummary[];
  messages: AgentMessage[];
  pendingApprovals: PendingApproval[];
  sending: boolean;
  resolvingApprovalId: string | null;
  error: string | null;
}

export interface AgentChatActions {
  send: (text: string, files?: File[]) => Promise<void>;
  resolveApproval: (callId: string, approve: boolean) => Promise<void>;
  newChat: () => void;
  openConversation: (conversationId: string) => Promise<void>;
  refreshConversations: () => Promise<void>;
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
          // Drop optimistic placeholders; the server now returns the real
          // persisted user message (with its real id) alongside the reply.
          const settled = current.filter((message) => !message.id.startsWith(OPTIMISTIC_ID_PREFIX));
          const seen = new Set(settled.map((message) => message.id));
          const fresh = response.messages?.filter((message) => !seen.has(message.id)) ?? [];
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
        const response = await client.sendMessage(text, conversationId, files);
        applyResponse(response);
      } catch (err) {
        handleFailure(err);
      } finally {
        setSending(false);
      }
    },
    [applyResponse, client, conversationId, handleFailure, sending],
  );

  const resolveApproval = React.useCallback(
    async (callId: string, approve: boolean) => {
      if (resolvingApprovalId) return;
      setResolvingApprovalId(callId);
      setError(null);
      try {
        const response = await client.resolveApproval(callId, approve);
        applyResponse(response);
      } catch (err) {
        handleFailure(err);
      } finally {
        setResolvingApprovalId(null);
      }
    },
    [applyResponse, client, handleFailure, resolvingApprovalId],
  );

  const newChat = React.useCallback(() => {
    setConversationId(null);
    setMessages([]);
    setPendingApprovals([]);
    setError(null);
  }, []);

  const refreshConversations = React.useCallback(async () => {
    try {
      const { conversations: list } = await client.listConversations();
      setConversations(list);
    } catch (err) {
      handleFailure(err);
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
  };
}
