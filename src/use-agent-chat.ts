"use client";

import * as React from "react";

import { AgentApiClient, AgentApiError } from "./api-client";
import { dismissedMentions, dismissMentionId, onMentionDismissed } from "./mention-dismissals";
import { clearOutbox, patchOutbox, readOutbox, writeOutbox } from "./outbox";
import { AgentRealtimeClient } from "./realtime-client";
import type {
  DiscordConversationInfo,
  AgentConfig,
  AgentMessage,
  AgentPublicConfig,
  AgentRealtimeEvent,
  AgentStreamEvent,
  ContextMeterData,
  ConversationFile,
  ConversationMyState,
  ConversationParticipant,
  CollabConversationSummary,
  MentionableUser,
  MentionNotification,
  MessageReaction,
  MessageSender,
  PendingApproval,
  QuestionAnswers,
  SearchResult,
  SendOptions,
} from "./types";

/**
 * Refusals that mean the conversation itself is finished — it was deleted, or the
 * caller lost access to it. Nothing the user does in it will ever work, so the
 * widget moves them (and their message) to a fresh chat rather than leaving them
 * typing into a locked door.
 */
const DEAD_CONVERSATION_CODES = new Set([
  "conversation_deleted",
  "conversation_no_access",
  "conversation_not_found",
]);

/** Prefix marking a locally-added user message not yet echoed back by the server. */
const OPTIMISTIC_ID_PREFIX = "optimistic-";
/** Prefix for the transient assistant bubble that fills in while text streams. */
const STREAMING_ID_PREFIX = "streaming-";

let optimisticCounter = 0;
let streamingCounter = 0;

/** A per-message idempotency key so a resend/retry never double-posts (design §5). */
function newIdempotencyKey(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `idem-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

/**
 * Take over an optimistic bubble with its server echo: keep the placeholder's
 * React key so the bubble doesn't remount (no blink), and keep the locally
 * staged attachments when the echo arrived without them — the realtime fan-out
 * announces an upload before its files are stored, and dropping them here is
 * what made a sent screenshot vanish from the sender's own transcript.
 */
function adoptPlaceholder(echo: AgentMessage, placeholder: AgentMessage): AgentMessage {
  return {
    ...echo,
    client_key: placeholder.client_key ?? placeholder.id,
    ...(echo.attachments?.length ? {} : placeholder.attachments?.length ? { attachments: placeholder.attachments } : {}),
  };
}

/** Fold a later, richer copy of a message we already hold into the stored one
 *  (attachments/edits/blocks that weren't ready the first time it was sent). */
function enrichMessage(stored: AgentMessage, incoming?: AgentMessage): AgentMessage {
  if (!incoming || incoming === stored) return stored;
  const gainsAttachments = Boolean(incoming.attachments?.length) && !stored.attachments?.length;
  const gainsBlocks = Boolean(incoming.blocks?.length) && !stored.blocks?.length;
  const changedText = (incoming.content ?? "") !== (stored.content ?? "");
  if (!gainsAttachments && !gainsBlocks && !changedText) return stored;
  return { ...stored, ...incoming, client_key: stored.client_key ?? stored.id };
}

/**
 * Merge realtime-delivered messages into the current list: dedupe by server id,
 * swap a trailing optimistic placeholder when its echo arrives (keeping the
 * bubble's key so it doesn't blink), and keep everything in server `seq` order
 * (placeholders/streaming bubbles without a seq stay newest).
 */
function mergeMessages(current: AgentMessage[], incoming: AgentMessage[]): AgentMessage[] {
  if (!incoming?.length) return current;
  const byId = new Map(incoming.filter((m) => m.id).map((m) => [m.id, m] as const));
  const settledIds = new Set(
    current.filter((m) => !m.id.startsWith(OPTIMISTIC_ID_PREFIX)).map((m) => m.id),
  );
  const additions = incoming.filter((m) => m.id && !settledIds.has(m.id));

  // A message we already hold can arrive again more complete than the copy we
  // have — the realtime fan-out announces a message the moment it is stored,
  // which for an upload is before its files are attached. Fold the richer copy
  // in rather than discarding it as a duplicate.
  let base = settledIds.size ? current.map((m) => enrichMessage(m, byId.get(m.id))) : current;
  if (!additions.length) return base;

  const optimistic = current.filter((m) => m.id.startsWith(OPTIMISTIC_ID_PREFIX));
  const placeholder = optimistic[optimistic.length - 1];
  if (placeholder) {
    const echoIndex = additions.findIndex(
      (m) => m.role === "user" && (m.content ?? "") === (placeholder.content ?? ""),
    );
    if (echoIndex !== -1) {
      base = base.filter((m) => m.id !== placeholder.id);
      additions[echoIndex] = adoptPlaceholder(additions[echoIndex], placeholder);
    }
  }

  const merged = [...base, ...additions];
  merged.sort((a, b) => {
    const sa = typeof a.seq === "number" ? a.seq : Number.MAX_SAFE_INTEGER;
    const sb = typeof b.seq === "number" ? b.seq : Number.MAX_SAFE_INTEGER;
    return sa - sb;
  });
  return merged;
}

/** Stamp the user's answers onto the question block they answered (local echo). */
function markQuestionsAnswered(
  blocks: AgentMessage["blocks"],
  requestId: string,
  answers: QuestionAnswers,
): AgentMessage["blocks"] {
  if (!blocks?.length) return blocks;
  return blocks.map((block) =>
    block.type === "questions" && block.request_id === requestId
      ? { ...block, answers, answered_at: new Date().toISOString() }
      : block,
  );
}

/** Optimistic add/remove of my own emoji, so the pill reacts to the tap. */
function toggleReactionLocally(
  reactions: MessageReaction[] | undefined,
  emoji: string,
  myUserId: string | null,
): MessageReaction[] {
  const current = reactions ?? [];
  const existing = current.find((entry) => entry.emoji === emoji);
  if (existing?.me) {
    const next = current
      .map((entry) =>
        entry.emoji === emoji
          ? {
              ...entry,
              count: Math.max(0, entry.count - 1),
              me: false,
              users: entry.users.filter((user) => user.id !== myUserId),
            }
          : entry,
      )
      .filter((entry) => entry.count > 0);
    return next;
  }
  if (existing) {
    return current.map((entry) =>
      entry.emoji === emoji ? { ...entry, count: entry.count + 1, me: true } : entry,
    );
  }
  return [...current, { count: 1, emoji, me: true, users: [] }];
}

/** One outgoing message, as {@link AgentChatActions.send} hands it to the sender. */
interface PerformSendParams {
  text: string;
  files?: File[];
  idempotencyKey: string;
  mentionUserIds?: string[];
  answersFor?: SendOptions["answersFor"];
  replyToId?: string | null;
  threadRootId?: string | null;
  targetConversationId: string | null;
  expectReply: boolean;
  /** Set on the automatic retry into a fresh chat, so it happens only once. */
  isRecovery?: boolean;
}

/** What came back from a visibility change — a refusal carries the reason. */
export interface VisibilityResult {
  status: "success" | "error";
  message?: string;
  /** Machine-readable refusal: `multiple_events`, `event_required`, `event_mismatch`. */
  code?: string;
}

/** Details of the currently-open conversation the widget needs beyond its messages. */
export interface CurrentConversation {
  id: string;
  title: string;
  visibility: "private" | "public";
  scope_type: "none" | "event" | "team";
  last_seq: number;
  is_creator: boolean;
  can_toggle_visibility: boolean;
  can_go_private: boolean;
  /** For event-scoped (host) public conversations: the event whose organizers can see it. */
  scope_event_id?: string | null;
  /** Events the caller worked on in this conversation (inferred from tool calls) — used to
   *  preselect / fix the event when making a host conversation public (design §1). */
  inferred_event_ids?: string[];
  /** Where this conversation also lives in Discord (office assistant only). */
  discord?: DiscordConversationInfo | null;
}

function buildOptimisticUserMessage(text: string, files?: File[], sender?: MessageSender): AgentMessage {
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
    // Stamp the author immediately so a public bubble shows my name/avatar the
    // moment it appears, instead of popping in when the server echo arrives (§5).
    ...(sender ? { sender } : {}),
    ...(attachments.length ? { attachments } : {}),
  } as AgentMessage;
}

/** True for an AbortError — the user pressed Stop, not a real failure. */
function isAbort(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

/**
 * Whether the server looked at the send and refused it outright — a malformed
 * request, a conversation that's gone, no access. Retrying that on the next
 * page load would only replay the same error, so it must not stay queued.
 * Anything else (offline, a 5xx, a throttle, an expired token) is worth another
 * attempt once the page comes back.
 */
function rejectedOutright(err: unknown): boolean {
  if (!(err instanceof AgentApiError)) return false;
  if (err.status === 401 || err.status === 408 || err.status === 429) return false;
  return err.status >= 400 && err.status < 500;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whether a message addresses the agent by its @-handle (e.g. "@agent"). In a
 * PUBLIC conversation the agent only answers when addressed this way (or via a
 * reply to one of its own messages), so this gates the "Thinking…" indicator —
 * a human-to-human message must never flash it (design §5/§7).
 */
function mentionsAgentHandle(text: string, handle: string): boolean {
  if (!handle) return false;
  return new RegExp(`(^|\\s)@${escapeRegExp(handle)}(\\b|$)`, "iu").test(text);
}

export interface AgentChatState {
  agentInfo: AgentPublicConfig | null;
  conversationId: string | null;
  /** Increments each time the transcript is loaded/replaced wholesale
   * (open a saved conversation, start a new chat). Not bumped by live sends. */
  conversationEpoch: number;
  conversations: CollabConversationSummary[];
  messages: AgentMessage[];
  pendingApprovals: PendingApproval[];
  sending: boolean;
  resolvingApprovalId: string | null;
  error: string | null;
  /** Collaboration state for the open conversation (null until one is loaded). */
  currentConversation: CurrentConversation | null;
  /** Context-window fill for the open conversation (drives the meter). */
  contextMeter: ContextMeterData | null;
  /** Rolling catch-up summary for a newcomer to a public conversation (design §2). */
  catchUpSummary: string | null;
  /** Members of the open public conversation (empty for private). */
  participants: ConversationParticipant[];
  /**
   * Everyone the caller may @-mention in the open conversation — the audience
   * the backend resolves from its scope (sponsor teammates / event organizers),
   * including people who haven't opened it yet. Empty for private conversations
   * and for backends that predate the endpoint (the picker then falls back to
   * the participant list).
   */
  mentionables: MentionableUser[];
  /**
   * Unread @-mentions of the caller, across every conversation they can see —
   * what the widget announces in-app ("X mentioned you"), so being called in
   * doesn't depend on noticing an email. Cleared by reading the conversation, or
   * dismissed locally.
   */
  mentions: MentionNotification[];
  /** My per-conversation state (read position, draft, flags). */
  myState: ConversationMyState | null;
  /** Users currently typing, by id → display name (public conversations). */
  typingUsers: Record<string, string>;
  /** WebSocket connection status for the open conversation. */
  realtimeStatus: "connecting" | "open" | "closed" | "idle";
  /** The message the composer is replying to (null = not replying). */
  replyingTo: AgentMessage | null;
  /** Whether older messages remain to page in (design §12). */
  hasMore: boolean;
  /** A previous page of messages is currently loading. */
  loadingOlder: boolean;
  /** Whether the in-flight turn will produce an agent reply (gates "Thinking…"). */
  expectingReply: boolean;
  /** A message to scroll to + flash once its conversation loads (deep link / search). */
  pendingJump: { seq?: number | null; id?: string | null } | null;
}

export interface AgentChatActions {
  send: (
    text: string,
    files?: File[],
    options?: {
      mentionUserIds?: string[];
      /** This message answers a question card — see {@link SendOptions.answersFor}. */
      answersFor?: SendOptions["answersFor"];
    },
  ) => Promise<void>;
  /** Abort the in-flight reply (Stop button, design §8/§10). */
  stop: () => void;
  /** Edit one of the caller's own messages (design §15). */
  editMessage: (messageId: string, content: string) => Promise<void>;
  /** Tombstone one of the caller's own messages (design §15). */
  deleteMessage: (messageId: string) => Promise<void>;
  /** Retry a failed send (design §10). */
  retryMessage: (message: AgentMessage) => void;
  /**
   * Re-post a message the previous page load never got confirmed (design §10).
   * Called once by the widget after bootstrap: if the user hit refresh while a
   * message was in flight, it goes out again under its original idempotency key,
   * so it is either delivered for the first time or its interrupted turn is
   * finished — either way the answer arrives instead of being lost.
   */
  resumePending: () => void;
  transcribe: (audio: Blob) => Promise<string>;
  resolveApproval: (callId: string, approve: boolean) => Promise<void>;
  newChat: () => void;
  openConversation: (
    conversationId: string,
    opts?: { jumpToSeq?: number | null; jumpToMessageId?: string | null },
  ) => Promise<void>;
  refreshConversations: () => Promise<CollabConversationSummary[]>;
  deleteConversation: (conversationId: string) => Promise<void>;
  /** Toggle the open conversation between private and public (creator only). */
  setVisibility: (
    visibility: "private" | "public",
    opts?: { scopeEventId?: string },
  ) => Promise<VisibilityResult>;
  /** Mark the open conversation read up to a sequence (moves forward only). */
  markRead: (seq: number) => void;
  /** Persist the calling user's composer draft for the open conversation. */
  saveDraft: (text: string) => void;
  /** Manually fold the open conversation's history into a summary now. */
  summarize: () => Promise<void>;
  /** Load the files attached to the open conversation (design §6). */
  listFiles: () => Promise<ConversationFile[]>;
  /** Load the previous page of messages (scroll-up pagination, design §12). */
  loadOlder: () => Promise<void>;
  /** Full-text search across the caller's conversations + messages (design §13). */
  search: (query: string) => Promise<SearchResult[]>;
  /** Set (or clear) the message the composer is replying to. */
  setReplyTo: (message: AgentMessage | null) => void;
  /** Mute / unmute notifications for the open conversation (design §7). */
  setMuted: (muted: boolean) => Promise<void>;
  /** Clear a pending jump once the panel has scrolled to + flashed it. */
  consumeJump: () => void;
  /** Add or take back one emoji on a message (shared conversations only). */
  react: (messageId: string, emoji: string) => Promise<void>;
  /** Stop announcing one mention (the user saw it and waved it away). */
  dismissMention: (mentionId: string) => void;
  /** Re-check for unread @-mentions now (the poll does this on its own). */
  refreshMentions: () => Promise<void>;
  clearError: () => void;
}

/**
 * Headless chat state for an Agent Mode agent: message history, sending,
 * pending write-tool approvals, and conversation management. UI-agnostic.
 */
export function useAgentChat(config: AgentConfig): AgentChatState & AgentChatActions {
  const client = React.useMemo(() => new AgentApiClient(config), [config]);
  const clientId = config.clientId;
  // Latest config without re-subscribing the realtime socket every render.
  const configRef = React.useRef(config);
  configRef.current = config;
  // Sticky: flips true once the backend returns any collaboration state, proving
  // it speaks the collab API. Best-effort writes (draft, read receipts) stay
  // dormant until then, so a pre-collab backend never sees a 404 and private
  // conversations remain byte-identical to the single-user behavior.
  const collabCapableRef = React.useRef(false);

  const [agentInfo, setAgentInfo] = React.useState<AgentPublicConfig | null>(null);
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  // Bumped only when the transcript is loaded/replaced wholesale — opening a
  // saved conversation or starting a new chat. Live sends never touch it. The
  // widget uses it to re-baseline page-follow so restoring a past conversation
  // never navigates; only tool calls that arrive afterwards do.
  const [conversationEpoch, setConversationEpoch] = React.useState(0);
  const [conversations, setConversations] = React.useState<CollabConversationSummary[]>([]);
  const [messages, setMessages] = React.useState<AgentMessage[]>([]);
  const [pendingApprovals, setPendingApprovals] = React.useState<PendingApproval[]>([]);
  const [sending, setSending] = React.useState(false);
  // Read by callbacks that must not start a second turn while one is in flight
  // (resume-on-open), without re-creating them on every keystroke of state change.
  const sendingRef = React.useRef(false);
  sendingRef.current = sending;
  const [resolvingApprovalId, setResolvingApprovalId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [currentConversation, setCurrentConversation] = React.useState<CurrentConversation | null>(null);
  const [contextMeter, setContextMeter] = React.useState<ContextMeterData | null>(null);
  const [catchUpSummary, setCatchUpSummary] = React.useState<string | null>(null);
  const [participants, setParticipants] = React.useState<ConversationParticipant[]>([]);
  const [mentionables, setMentionables] = React.useState<MentionableUser[]>([]);
  const [mentions, setMentions] = React.useState<MentionNotification[]>([]);
  // Mentions the user has already been shown and waved away this session. The
  // server still considers them unread (reading the conversation is what clears
  // them), but re-announcing one they dismissed would be nagging.
  const [myState, setMyState] = React.useState<ConversationMyState | null>(null);
  // Latest values the realtime handler needs without being re-created (and
  // re-subscribing the socket) on every change.
  const clientIdRef = React.useRef(clientId);
  clientIdRef.current = clientId;
  const conversationIdRef = React.useRef<string | null>(null);
  const currentConversationRef = React.useRef<CurrentConversation | null>(null);
  const myUserIdRef = React.useRef<string | null>(null);
  const [typingUsers, setTypingUsers] = React.useState<Record<string, string>>({});
  const [realtimeStatus, setRealtimeStatus] = React.useState<
    "connecting" | "open" | "closed" | "idle"
  >("idle");
  // The message the composer is currently replying to (design §5); threads the
  // next send onto its thread and clears once sent.
  const [replyingTo, setReplyingTo] = React.useState<AgentMessage | null>(null);
  // In-flight send's aborter, for the Stop button (design §8/§10).
  const abortRef = React.useRef<AbortController | null>(null);
  // Older-message pagination (design §12): scroll up to load previous pages.
  const [hasMore, setHasMore] = React.useState(false);
  const [oldestSeq, setOldestSeq] = React.useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  const loadingOlderRef = React.useRef(false);
  // Conversations whose interrupted turn we already tried to finish this session.
  const resumedRef = React.useRef<Set<string>>(new Set());
  // Whether the in-flight turn will actually get an agent reply — always true in
  // private chats; in public only when the agent was addressed (@handle, or a
  // reply to one of its messages). Gates the "Thinking…" indicator so human-only
  // public messages don't flash it (design §5/§7).
  const [expectingReply, setExpectingReply] = React.useState(true);
  // A message to scroll to + flash once its conversation is loaded — set when
  // opening a deep link or a search result (design §12/§13); the panel consumes it.
  const [pendingJump, setPendingJump] = React.useState<{ seq?: number | null; id?: string | null } | null>(null);
  // Tracks which conversation ids we've already tried to hydrate collab metadata
  // for, so a brand-new conversation created by the first send gets its
  // visibility state without a manual refresh — and without re-fetching in a loop.
  const hydratedRef = React.useRef<string | null>(null);

  // Detect a collab-capable backend from the shape of what it returns. Sticky —
  // the backend never downgrades mid-session, so once proven we keep drafts and
  // read receipts flowing (even for brand-new conversations).
  React.useEffect(() => {
    if (myState != null || currentConversation?.visibility != null) {
      collabCapableRef.current = true;
    }
  }, [myState, currentConversation]);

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
    (event: AgentStreamEvent, ctx: { streamingId: string | null; errorCode?: string }) => {
      switch (event.type) {
        case "conversation":
          setConversationId(event.conversation_id);
          break;
        case "user_message":
          setMessages((current) => {
            const settled = current.filter((message) => !message.id.startsWith(OPTIMISTIC_ID_PREFIX));
            if (settled.some((message) => message.id === event.message.id)) {
              // Already delivered over the socket — but this copy may be richer
              // (the socket announces an upload before its files are stored).
              return settled.map((message) =>
                message.id === event.message.id ? enrichMessage(message, event.message) : message,
              );
            }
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
                message.id === placeholder.id ? adoptPlaceholder(event.message, placeholder) : message,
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
          // A streamed refusal never throws, so hand the code back to the sender.
          if (event.code) ctx.errorCode = event.code;
          break;
        case "done":
          if (event.conversation_id) setConversationId(event.conversation_id);
          if (event.pending_approvals) setPendingApprovals(event.pending_approvals);
          break;
      }
    },
    [],
  );

  // Apply one realtime (WebSocket) event to state. Best-effort: it only augments
  // what the HTTP/SSE path already maintains, and only runs for public conversations.
  conversationIdRef.current = conversationId;
  currentConversationRef.current = currentConversation;
  myUserIdRef.current = participants.find((participant) => participant.is_me)?.user_id ?? null;

  const applyRealtime = React.useCallback((event: AgentRealtimeEvent) => {
    switch (event.type) {
      case "sync":
        setMessages((current) => mergeMessages(current, event.messages ?? []));
        break;
      case "message":
        setMessages((current) => mergeMessages(current, [event.message]));
        break;
      case "message_edited":
        setMessages((current) =>
          current.map((message) =>
            message.id === event.message.id
              ? { ...event.message, client_key: message.client_key ?? message.id }
              : message,
          ),
        );
        break;
      case "message_deleted":
        setMessages((current) =>
          current.map((message) =>
            message.id === event.message_id ? { ...message, deleted: true, content: "" } : message,
          ),
        );
        break;
      case "typing":
        setTypingUsers((current) => {
          const next = { ...current };
          if (event.is_typing) next[event.user_id] = event.name;
          else delete next[event.user_id];
          return next;
        });
        break;
      case "visibility_changed":
        setCurrentConversation((current) =>
          current ? { ...current, visibility: event.visibility } : current,
        );
        break;
      case "reactions":
        // The server sends the whole set for that message, so every reader
        // converges on the same counts no matter what order things arrived in.
        setMessages((current) =>
          current.map((message) =>
            message.id === event.message_id ? { ...message, reactions: event.reactions ?? [] } : message,
          ),
        );
        break;
      case "reaction_notice": {
        // Everyone in the room hears it; only the person whose message it was
        // is told about it.
        const mine = myUserIdRef.current;
        if (!mine || event.for_user_id !== mine) break;
        const notice: MentionNotification = {
          id: `reaction:${event.message_id}:${event.by?.id ?? ""}:${event.emoji}`,
          kind: "reaction",
          emoji: event.emoji,
          conversation_id: String(conversationIdRef.current ?? ""),
          conversation_title: currentConversationRef.current?.title ?? "",
          message_id: event.message_id,
          message_seq: event.message_seq ?? null,
          snippet: "",
          sender: event.by ? { id: event.by.id, name: event.by.name } : null,
          created_at: new Date().toISOString(),
        };
        setMentions((current) =>
          dismissedMentions(clientIdRef.current).has(notice.id) || current.some((row) => row.id === notice.id)
            ? current
            : [notice, ...current],
        );
        break;
      }
      case "read_state":
        // Someone caught up — move their "seen" marker (design §7).
        setParticipants((current) =>
          current.map((participant) =>
            participant.user_id === event.user_id
              ? { ...participant, last_read_seq: Math.max(participant.last_read_seq ?? 0, event.seq) }
              : participant,
          ),
        );
        break;
    }
  }, []);

  // Live updates for a PUBLIC conversation: connect the WebSocket, reconcile
  // incoming messages/edits/deletes, and surface typing. Private conversations
  // are single-user — no socket, byte-identical to the pre-collaboration behavior.
  const realtimeEnabled = config.realtime?.enabled !== false;
  const isPublic = currentConversation?.visibility === "public";
  const baselineSeq = currentConversation?.last_seq ?? 0;
  React.useEffect(() => {
    if (!realtimeEnabled || !conversationId || !isPublic) {
      setRealtimeStatus("idle");
      return;
    }
    const rt = new AgentRealtimeClient(
      configRef.current,
      conversationId,
      { onEvent: applyRealtime, onStatus: setRealtimeStatus },
      baselineSeq,
    );
    void rt.connect();
    return () => {
      rt.close();
    };
  }, [applyRealtime, baselineSeq, conversationId, isPublic, realtimeEnabled]);

  // Who can be @-mentioned here. Fetched per public conversation (it's the
  // conversation's audience, not its message history), so a teammate who has
  // never opened the chat is still offered by the picker.
  React.useEffect(() => {
    if (!conversationId || !isPublic) {
      setMentionables([]);
      return;
    }
    let cancelled = false;
    client
      .listMentionables(conversationId)
      .then((payload) => {
        if (!cancelled) setMentionables(payload.mentionables ?? []);
      })
      .catch(() => {
        // Pre-collab backend (404) — the panel falls back to the participants.
      });
    return () => {
      cancelled = true;
    };
  }, [client, conversationId, isPublic]);

  // ----- unread @-mentions, across all conversations (design §7) -----
  // Polled rather than pushed: a mention can land in a conversation this widget
  // has never opened (so there's no socket for it), and it must survive a reload
  // — both of which a poll of the server's own unread state handles.
  const refreshMentions = React.useCallback(async () => {
    try {
      const { mentions: rows } = await client.listMentions(20);
      const dismissed = dismissedMentions(clientId);
      setMentions((rows ?? []).filter((row) => !dismissed.has(row.id)));
    } catch {
      // Pre-collab backend (404) or offline — no notifications, no noise.
    }
  }, [client, clientId]);

  const mentionPollMs = config.collaboration?.mentionPollMs ?? 20_000;
  React.useEffect(() => {
    if (config.collaboration?.enabled === false || mentionPollMs <= 0) return;
    void refreshMentions();
    const timer = setInterval(() => void refreshMentions(), mentionPollMs);
    // Coming back to the tab re-checks at once: a mention that landed while the
    // reader was elsewhere should be waiting for them, not a poll away.
    const onFocus = () => {
      if (typeof document === "undefined" || !document.hidden) void refreshMentions();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [config.collaboration?.enabled, mentionPollMs, refreshMentions]);

  // Dismissed in another instance (the launcher-side alerts) — drop it here too.
  React.useEffect(
    () =>
      onMentionDismissed(() =>
        setMentions((current) => {
          const dismissed = dismissedMentions(clientId);
          return current.filter((mention) => !dismissed.has(mention.id));
        }),
      ),
    [clientId],
  );

  // Reading a conversation clears its mentions server-side; reflect that at once
  // instead of waiting for the next poll.
  const dropMentionsFor = React.useCallback((id: string) => {
    setMentions((current) => current.filter((mention) => mention.conversation_id !== id));
  }, []);

  /**
   * Toggle one emoji on one message. Applied locally first — a reaction should
   * feel instant — then reconciled with the server's authoritative set, which
   * also reaches everyone else over the socket.
   */
  const react = React.useCallback(
    async (messageId: string, emoji: string) => {
      const id = conversationIdRef.current;
      if (!id) return;
      const mine = myUserIdRef.current;
      setMessages((current) =>
        current.map((message) =>
          message.id === messageId
            ? { ...message, reactions: toggleReactionLocally(message.reactions, emoji, mine) }
            : message,
        ),
      );
      try {
        const res = await client.reactToMessage(id, messageId, emoji);
        if (res.reactions) {
          setMessages((current) =>
            current.map((message) =>
              message.id === messageId ? { ...message, reactions: res.reactions } : message,
            ),
          );
        }
      } catch (err) {
        // Put it back the way it was; a failed reaction is not worth a banner.
        setMessages((current) =>
          current.map((message) =>
            message.id === messageId
              ? { ...message, reactions: toggleReactionLocally(message.reactions, emoji, mine) }
              : message,
          ),
        );
      }
    },
    [client],
  );

  const dismissMention = React.useCallback(
    (mentionId: string) => {
      dismissMentionId(clientId, mentionId);
      setMentions((current) => current.filter((mention) => mention.id !== mentionId));
    },
    [clientId],
  );

  const streamingEnabled = config.streaming !== false && typeof ReadableStream !== "undefined";

  /**
   * Post one message: optimistic bubble, outbox entry, stream (or plain POST),
   * cleanup. Both a fresh send and a post-reload resume go through here — a
   * resume just brings its own idempotency key, so the backend recognises the
   * message it already stored and replays/finishes that turn (design §10).
   */
  // Lets the send retry itself into a fresh chat without a hook dependency cycle.
  const performSendRef = React.useRef<((params: PerformSendParams) => Promise<void>) | null>(null);

  const performSend = React.useCallback(
    async (params: PerformSendParams) => {
      const { expectReply, files, idempotencyKey, mentionUserIds, targetConversationId, text } = params;
      sendingRef.current = true; // synchronous, so a resume-on-open can't slip in
      setSending(true);
      setError(null);
      setExpectingReply(expectReply);
      // Show the user's message immediately (then the typing indicator), rather
      // than waiting for the whole tool loop to finish before it appears. Stamp
      // my identity so a public bubble shows my name/avatar right away (§5).
      const me = participants.find((participant) => participant.is_me);
      const sender: MessageSender | undefined = me
        ? { avatar_url: me.avatar_url ?? null, id: me.user_id, name: me.name }
        : undefined;
      const optimistic = buildOptimisticUserMessage(text, files, sender);
      setMessages((current) => [...current, optimistic]);
      const options: SendOptions = {
        idempotencyKey,
        ...(params.replyToId
          ? { replyToId: params.replyToId, threadRootId: params.threadRootId ?? params.replyToId }
          : {}),
        ...(mentionUserIds?.length ? { mentionUserIds } : {}),
        ...(params.answersFor ? { answersFor: params.answersFor } : {}),
      };
      const controller = new AbortController();
      abortRef.current = controller;

      /**
       * The conversation is gone (deleted, or access lost). Take it out of the
       * sidebar, open a fresh chat, and send the message there — the alternative
       * is a transcript that refuses everything the user types into it.
       */
      const recoverIntoNewChat = async (reason: string): Promise<boolean> => {
        if (params.isRecovery || !targetConversationId) return false;
        setConversations((current) => current.filter((c) => c.id !== targetConversationId));
        setMessages((current) => current.filter((m) => m.id !== optimistic.id));
        setPendingApprovals([]);
        setCurrentConversation(null);
        setContextMeter(null);
        setCatchUpSummary(null);
        setParticipants([]);
        setMyState(null);
        setTypingUsers({});
        setHasMore(false);
        setOldestSeq(null);
        setConversationId(null);
        setConversationEpoch((e) => e + 1);
        clearOutbox(configRef.current.clientId, idempotencyKey);
        await performSendRef.current?.({
          ...params,
          idempotencyKey: newIdempotencyKey(),
          isRecovery: true,
          targetConversationId: null,
        });
        setError(reason);
        return true;
      };
      // Once the server owns the message (or the user aborted deliberately) the
      // queued copy must go, so a later reload doesn't resend it.
      let settled = false;
      try {
        if (streamingEnabled) {
          const ctx: { streamingId: string | null; errorCode?: string } = { streamingId: null };
          let started = false;
          try {
            await client.streamMessage(
              text,
              targetConversationId,
              files,
              (event) => {
                started = true;
                // A brand-new conversation gets its id mid-stream; stamp it on the
                // queued entry so a reload resumes into the right transcript.
                if (event.type === "conversation") {
                  patchOutbox(configRef.current.clientId, { conversationId: event.conversation_id });
                }
                handleStreamEvent(event, ctx);
              },
              controller.signal,
              options,
            );
            settled = true;
            if (ctx.errorCode && DEAD_CONVERSATION_CODES.has(ctx.errorCode)) {
              await recoverIntoNewChat(
                "That conversation is no longer available, so I started a new one and sent your message there.",
              );
            }
            return;
          } catch (err) {
            if (isAbort(err)) {
              settled = true; // user pressed Stop — the partial reply stays
              return;
            }
            // Mid-stream failure: surface it. Failure to start: fall back below.
            if (started) throw err;
          }
        }
        const response = await client.sendMessage(text, targetConversationId, files, options);
        settled = true;
        if (response.conversation_id) {
          patchOutbox(configRef.current.clientId, { conversationId: response.conversation_id });
        }
        applyResponse(response);
      } catch (err) {
        const code = err instanceof AgentApiError ? (err.payload?.code as string | undefined) : undefined;
        if (code && DEAD_CONVERSATION_CODES.has(code)) {
          settled = true;
          const recovered = await recoverIntoNewChat(
            "That conversation is no longer available, so I started a new one and sent your message there.",
          );
          if (recovered) return;
        }
        if (isAbort(err) || rejectedOutright(err)) {
          // Aborted on purpose, or the server saw it and refused (a bad request,
          // a conversation that's gone). Either way there is nothing to resume —
          // queueing it would just replay the same error on every page load.
          settled = true;
        }
        if (!isAbort(err)) {
          // Keep the message visible, flagged failed, so it can be retried (§10).
          setMessages((current) =>
            current.map((m) => (m.id === optimistic.id ? { ...m, failed: true } : m)),
          );
          handleFailure(err);
        }
      } finally {
        abortRef.current = null;
        setSending(false);
        if (settled) clearOutbox(configRef.current.clientId, idempotencyKey);
      }
    },
    [applyResponse, client, handleFailure, handleStreamEvent, participants, streamingEnabled],
  );

  performSendRef.current = performSend;

  const send = React.useCallback(
    async (
      text: string,
      files?: File[],
      sendOpts?: { mentionUserIds?: string[]; answersFor?: SendOptions["answersFor"] },
    ) => {
      if (sending) return;
      if (!text.trim() && !(files && files.length)) return;
      // In a public chat the agent only replies when addressed; gate the
      // "Thinking…" indicator on that so a human-to-human message doesn't flash
      // it (design §5/§7). Private chats always expect a reply.
      const publicConvo = currentConversation?.visibility === "public";
      const agentHandle = configRef.current.collaboration?.agentHandle ?? "agent";
      // Answering the agent's own question card addresses it just as surely as an
      // @agent would — the backend runs the turn either way, so the indicator has
      // to expect a reply or the answer looks like it went nowhere.
      const expectReply =
        !publicConvo ||
        Boolean(sendOpts?.answersFor) ||
        mentionsAgentHandle(text, agentHandle) ||
        replyingTo?.role === "assistant";
      // One key for this send: if the stream drops and we fall back to the plain
      // POST (or the user retries, or the page reloads), the server dedupes
      // instead of double-posting.
      const idempotencyKey = newIdempotencyKey();
      // Thread this send onto the message being replied to, if any (design §5/§10):
      // reply_to_id points at that message, thread_root_id at its thread's root so
      // the backend groups parallel topics without guessing. Cleared right away so
      // the next message isn't accidentally threaded onto the same one. @-mentioned
      // user ids ride along so the backend records mentions for the right people.
      const reply = replyingTo;
      setReplyingTo(null);
      // Answering a question card locks it right away — the server records the same
      // answers, this just means the card doesn't invite a second answer while the
      // turn is in flight.
      if (sendOpts?.answersFor) {
        const { answers, messageId, requestId } = sendOpts.answersFor;
        setMessages((current) =>
          current.map((message) =>
            message.id === messageId
              ? { ...message, blocks: markQuestionsAnswered(message.blocks, requestId, answers) }
              : message,
          ),
        );
      }
      // Queue it before it leaves the browser: whatever happens to this tab, the
      // message (and the answer it earns) is recoverable on the next load.
      // Attachments can't be stored, so a files-only send isn't queued.
      if (text.trim()) {
        writeOutbox(configRef.current.clientId, {
          conversationId,
          createdAt: Date.now(),
          idempotencyKey,
          ...(files?.length ? { fileNames: files.map((file) => file.name) } : {}),
          ...(sendOpts?.mentionUserIds?.length ? { mentionUserIds: sendOpts.mentionUserIds } : {}),
          ...(reply ? { replyToId: reply.id, threadRootId: reply.thread_root_id ?? reply.id } : {}),
          text,
        });
      }
      await performSend({
        answersFor: sendOpts?.answersFor,
        expectReply,
        files,
        idempotencyKey,
        mentionUserIds: sendOpts?.mentionUserIds,
        replyToId: reply?.id ?? null,
        targetConversationId: conversationId,
        text,
        threadRootId: reply ? (reply.thread_root_id ?? reply.id) : null,
      });
    },
    [conversationId, currentConversation, performSend, replyingTo, sending],
  );

  // ----- resume a send that a page reload interrupted (design §10) -----
  // Armed by the widget once its bootstrap has settled (the last conversation is
  // loaded), so we never fire into a transcript that's about to be replaced.
  const [resumeArmed, setResumeArmed] = React.useState(false);
  const resumePending = React.useCallback(() => setResumeArmed(true), []);
  React.useEffect(() => {
    if (!resumeArmed || sending) return;
    const entry = readOutbox(configRef.current.clientId);
    if (!entry) {
      setResumeArmed(false);
      return;
    }
    // Wait until the conversation it belongs to is the one on screen.
    if ((entry.conversationId ?? null) !== (conversationId ?? null)) return;
    setResumeArmed(false);
    const publicConvo = currentConversation?.visibility === "public";
    const agentHandle = configRef.current.collaboration?.agentHandle ?? "agent";
    void performSend({
      expectReply: !publicConvo || mentionsAgentHandle(entry.text, agentHandle),
      idempotencyKey: entry.idempotencyKey,
      mentionUserIds: entry.mentionUserIds,
      replyToId: entry.replyToId ?? null,
      targetConversationId: entry.conversationId ?? null,
      text: entry.text,
      threadRootId: entry.threadRootId ?? null,
    });
  }, [conversationId, currentConversation, performSend, resumeArmed, sending]);

  const retryMessage = React.useCallback(
    (message: AgentMessage) => {
      // Drop the failed placeholder and resend its text (idempotency-keyed anew).
      setMessages((current) => current.filter((m) => m.id !== message.id));
      void send(message.content ?? "");
    },
    [send],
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
      // Approving a write resumes the agent's turn — a reply is coming.
      setExpectingReply(true);
      try {
        if (streamingEnabled) {
          const ctx: { streamingId: string | null; errorCode?: string } = { streamingId: null };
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

  /**
   * Finish a turn that a page reload killed mid-answer.
   *
   * A streamed turn lives inside its HTTP request, so reloading while the agent
   * is working leaves the tool chips that already ran with no answer under them.
   * The backend can tell the turn is still owed an ending, so opening the
   * conversation quietly picks it up instead of making the user ask again. It is
   * attempted once per conversation per session, and stays silent when there is
   * nothing to resume (which is the usual case).
   */
  const resumeInterruptedTurn = React.useCallback(
    async (id: string) => {
      // Never alongside a turn this tab is already running: mid-stream, the stored
      // conversation looks exactly like one whose answer died, and resuming it
      // produced a second answer stacked under the first.
      if (sendingRef.current) return;
      if (resumedRef.current.has(id)) return;
      resumedRef.current.add(id);
      setExpectingReply(true);
      sendingRef.current = true;
      setSending(true);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        if (streamingEnabled) {
          const ctx: { streamingId: string | null; errorCode?: string } = { streamingId: null };
          let started = false;
          try {
            await client.streamResumeTurn(
              id,
              (event) => {
                started = true;
                handleStreamEvent(event, ctx);
              },
              controller.signal,
            );
            return;
          } catch (err) {
            if (isAbort(err) || started) return;
          }
        }
        applyResponse(await client.resumeTurn(id));
      } catch {
        // Nothing is lost that isn't already on screen; a failed recovery must
        // not put an error banner over a conversation the user just opened.
      } finally {
        abortRef.current = null;
        setSending(false);
        setExpectingReply(false);
      }
    },
    [applyResponse, client, handleStreamEvent, streamingEnabled],
  );

  const newChat = React.useCallback(() => {
    setConversationId(null);
    setMessages([]);
    setPendingApprovals([]);
    setError(null);
    setCurrentConversation(null);
    setContextMeter(null);
    setCatchUpSummary(null);
    setParticipants([]);
    setMyState(null);
    setTypingUsers({});
    setHasMore(false);
    setOldestSeq(null);
    setConversationEpoch((e) => e + 1);
  }, []);

  const refreshConversations = React.useCallback(async (): Promise<CollabConversationSummary[]> => {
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
    async (id: string, opts?: { jumpToSeq?: number | null; jumpToMessageId?: string | null }) => {
      setError(null);
      try {
        const payload = await client.getConversation(id);
        setConversationId(id);
        // We just loaded this conversation's collab metadata, so the hydrate
        // effect below must not re-fetch it.
        hydratedRef.current = id;
        setMessages(payload.messages ?? []);
        setPendingApprovals(payload.pending_approvals ?? []);
        const convo = payload.conversation;
        setCurrentConversation(
          convo
            ? {
                can_go_private: convo.can_go_private,
                can_toggle_visibility: convo.can_toggle_visibility,
                id: convo.id,
                inferred_event_ids: payload.inferred_event_ids ?? undefined,
                is_creator: convo.is_creator,
                last_seq: convo.last_seq,
                scope_event_id: convo.scope_event_id ?? null,
                scope_type: convo.scope_type,
                title: convo.title,
                visibility: convo.visibility,
            discord: convo.discord ?? null,
              }
            : null,
        );
        setContextMeter(payload.context_meter ?? null);
        setCatchUpSummary(payload.catch_up_summary ?? null);
        setParticipants(payload.participants ?? []);
        setMyState(payload.my_state ?? null);
        setTypingUsers({});
        setHasMore(Boolean(payload.has_more));
        setOldestSeq(payload.oldest_seq ?? null);
        // A deep link / search result asks to land on a specific message; the
        // panel scrolls + flashes it once the transcript is in place (§12/§13).
        dropMentionsFor(id);
        setPendingJump(
          opts?.jumpToSeq != null
            ? { seq: opts.jumpToSeq }
            : opts?.jumpToMessageId
              ? { id: opts.jumpToMessageId }
              : null,
        );
        setConversationEpoch((e) => e + 1);
        // The last turn here never produced its answer (a reload killed it
        // mid-stream) — finish it rather than leaving tool chips with nothing
        // under them.
        if (payload.resumable) void resumeInterruptedTurn(id);
      } catch (err) {
        // The cached/last conversation may have been deleted, or access revoked
        // (removed from the team, or the event unshared) — don't error or
        // white-screen, fall back to a fresh chat (design §1).
        if (err instanceof AgentApiError && (err.status === 403 || err.status === 404)) {
          newChat();
          return;
        }
        handleFailure(err);
      }
    },
    [client, dropMentionsFor, handleFailure, newChat, resumeInterruptedTurn],
  );

  // Populate collab metadata (visibility, participants, my_state, meter) for a
  // conversation WITHOUT replacing the transcript — used right after the first
  // send creates a conversation, so the make-public control appears immediately
  // instead of only after a manual refresh (design §1). No-op on a pre-collab
  // backend (which returns no `conversation` block).
  const hydrateCurrentConversation = React.useCallback(
    async (id: string) => {
      try {
        const payload = await client.getConversation(id);
        const convo = payload.conversation;
        if (convo) {
          setCurrentConversation({
            can_go_private: convo.can_go_private,
            can_toggle_visibility: convo.can_toggle_visibility,
            id: convo.id,
            inferred_event_ids: payload.inferred_event_ids ?? undefined,
            is_creator: convo.is_creator,
            last_seq: convo.last_seq,
            scope_event_id: convo.scope_event_id ?? null,
            scope_type: convo.scope_type,
            title: convo.title,
            visibility: convo.visibility,
            discord: convo.discord ?? null,
          });
        }
        setParticipants(payload.participants ?? []);
        setMyState(payload.my_state ?? null);
        setContextMeter((current) => payload.context_meter ?? current);
        setCatchUpSummary((current) => payload.catch_up_summary ?? current);
      } catch {
        /* best-effort — a pre-collab backend returns no conversation block */
      }
    },
    [client],
  );

  // A send that creates a brand-new conversation surfaces its id but no collab
  // metadata (openConversation is what normally loads it). Hydrate once per id so
  // the visibility control appears without a manual page refresh (design §1).
  React.useEffect(() => {
    if (!conversationId) return;
    if (currentConversation?.id === conversationId) return;
    if (hydratedRef.current === conversationId) return;
    hydratedRef.current = conversationId;
    void hydrateCurrentConversation(conversationId);
  }, [conversationId, currentConversation, hydrateCurrentConversation]);

  const consumeJump = React.useCallback(() => setPendingJump(null), []);

  const loadOlder = React.useCallback(async () => {
    if (!conversationId || !hasMore || oldestSeq == null || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const payload = await client.getConversation(conversationId, { beforeSeq: oldestSeq });
      const older = payload.messages ?? [];
      if (older.length) {
        setMessages((current) => {
          const seen = new Set(current.map((m) => m.id));
          const fresh = older.filter((m) => !seen.has(m.id));
          return fresh.length ? [...fresh, ...current] : current;
        });
      }
      setOldestSeq(payload.oldest_seq ?? null);
      setHasMore(Boolean(payload.has_more));
    } catch (err) {
      handleFailure(err);
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [client, conversationId, handleFailure, hasMore, oldestSeq]);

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

  const setVisibility = React.useCallback(
    async (visibility: "private" | "public", opts?: { scopeEventId?: string }): Promise<VisibilityResult> => {
      if (!conversationId) return { status: "error", message: "No conversation is open." };
      setError(null);
      try {
        const scope = configRef.current.collaboration?.scope;
        const res = (await client.setVisibility(
          conversationId,
          visibility,
          visibility === "public" ? { scopeType: scope, scopeEventId: opts?.scopeEventId } : undefined,
        )) as { status?: string; message?: string; code?: string; can_go_private?: boolean };
        if (res.status === "error") {
          // Sharing can be refused for a reason the sharer must read (a host
          // conversation that already spans several events, design §1). Hand it
          // back to the caller so it can be shown where the decision is made,
          // rather than only as a generic banner.
          const message = res.message ?? "Could not change the conversation's visibility.";
          setError(message);
          return { status: "error", message, code: res.code };
        }
        setCurrentConversation((current) =>
          current
            ? { ...current, visibility, can_go_private: Boolean(res.can_go_private) }
            : current,
        );
        // Refresh the audience for the new visibility.
        void client
          .listParticipants(conversationId)
          .then((p) => setParticipants(p.participants ?? []))
          .catch(() => {
            /* non-fatal */
          });
        return { status: "success" };
      } catch (err) {
        // A refused share (400) is shown where the sharer is looking — in the
        // share popover — so it doesn't also need the panel-wide error banner.
        if (err instanceof AgentApiError && err.status === 400) {
          return { status: "error", message: err.message, code: err.payload?.code as string | undefined };
        }
        handleFailure(err);
        return { status: "error", message: err instanceof Error ? err.message : "Something went wrong." };
      }
    },
    [client, conversationId, handleFailure],
  );

  const markRead = React.useCallback(
    (seq: number) => {
      if (!conversationId || seq <= 0 || !collabCapableRef.current) return;
      setMyState((current) =>
        current && seq > current.last_read_seq ? { ...current, last_read_seq: seq } : current,
      );
      dropMentionsFor(conversationId);
      void client.markRead(conversationId, seq).catch(() => {
        /* best-effort */
      });
    },
    [client, conversationId, dropMentionsFor],
  );

  const saveDraft = React.useCallback(
    (text: string) => {
      if (!conversationId || !collabCapableRef.current) return;
      void client.saveDraft(conversationId, text).catch(() => {
        /* best-effort */
      });
    },
    [client, conversationId],
  );

  const summarize = React.useCallback(async () => {
    if (!conversationId) return;
    setError(null);
    try {
      await client.summarize(conversationId);
      const detail = await client.getConversation(conversationId);
      setContextMeter(detail.context_meter ?? null);
    } catch (err) {
      handleFailure(err);
    }
  }, [client, conversationId, handleFailure]);

  const listFiles = React.useCallback(async (): Promise<ConversationFile[]> => {
    if (!conversationId) return [];
    try {
      const { files } = await client.listFiles(conversationId);
      return files ?? [];
    } catch (err) {
      handleFailure(err);
      return [];
    }
  }, [client, conversationId, handleFailure]);

  const search = React.useCallback(
    async (query: string): Promise<SearchResult[]> => {
      if (!query.trim()) return [];
      try {
        const { results } = await client.search(query, 20);
        return results ?? [];
      } catch (err) {
        handleFailure(err);
        return [];
      }
    },
    [client, handleFailure],
  );

  const stop = React.useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
  }, []);

  const editMessage = React.useCallback(
    async (messageId: string, content: string) => {
      if (!conversationId || !content.trim()) return;
      try {
        const res = await client.editMessage(conversationId, messageId, content.trim());
        const updated = res.message_data;
        setMessages((current) =>
          current.map((m) =>
            m.id === messageId
              ? updated
                ? { ...updated, client_key: m.client_key ?? m.id }
                : { ...m, content: content.trim(), edited: true }
              : m,
          ),
        );
      } catch (err) {
        handleFailure(err);
      }
    },
    [client, conversationId, handleFailure],
  );

  const deleteMessage = React.useCallback(
    async (messageId: string) => {
      if (!conversationId) return;
      // Optimistic tombstone — the real one broadcasts back over the socket.
      setMessages((current) =>
        current.map((m) => (m.id === messageId ? { ...m, content: "", deleted: true } : m)),
      );
      try {
        await client.deleteMessage(conversationId, messageId);
      } catch (err) {
        handleFailure(err);
      }
    },
    [client, conversationId, handleFailure],
  );

  const setMuted = React.useCallback(
    async (muted: boolean) => {
      if (!conversationId) return;
      setMyState((current) => (current ? { ...current, muted } : current));
      try {
        await client.setFlags(conversationId, { muted });
      } catch (err) {
        handleFailure(err);
      }
    },
    [client, conversationId, handleFailure],
  );

  const setReplyTo = React.useCallback((message: AgentMessage | null) => {
    setReplyingTo(message);
  }, []);

  const clearError = React.useCallback(() => setError(null), []);

  return {
    agentInfo,
    catchUpSummary,
    clearError,
    contextMeter,
    conversationId,
    conversationEpoch,
    consumeJump,
    conversations,
    currentConversation,
    deleteConversation,
    deleteMessage,
    dismissMention,
    editMessage,
    error,
    expectingReply,
    hasMore,
    listFiles,
    loadOlder,
    loadingOlder,
    markRead,
    mentionables,
    mentions,
    react,
    messages,
    myState,
    newChat,
    openConversation,
    participants,
    pendingApprovals,
    pendingJump,
    realtimeStatus,
    refreshConversations,
    refreshMentions,
    replyingTo,
    resolveApproval,
    resolvingApprovalId,
    resumePending,
    retryMessage,
    saveDraft,
    search,
    send,
    sending,
    setMuted,
    setReplyTo,
    setVisibility,
    stop,
    summarize,
    transcribe,
    typingUsers,
  };
}
