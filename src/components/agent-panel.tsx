"use client";

import {
  AvatarGroup,
  Button,
  Calendar,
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
  Markdown,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Spinner,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@momentumworld/ui-react";
import {
  ArrowRightIcon,
  BellIcon,
  BellOffIcon,
  ChevronDownIcon,
  ChevronsRightIcon,
  CornerUpLeftIcon,
  FolderIcon,
  HistoryIcon,
  LinkIcon,
  LockIcon,
  Maximize2Icon,
  MessageCircleIcon,
  Minimize2Icon,
  SearchIcon,
  SparklesIcon,
  SquarePenIcon,
  Trash2Icon,
  UploadCloudIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { motion } from "motion/react";
import * as React from "react";

import { AgentApiProvider } from "../api-context";
import { stripAttachmentNoise } from "../attachment-noise";
import { buildAgentDeepLink } from "../deep-link";
import { acceptAttribute, attachmentsEnabled, validateFile, type MediaCapabilities } from "../file-support";
import { AGENT_MENTION_ID, type MentionItem } from "../mention";
import { AgentLookContext } from "../look-context";
import { groupMessages, type RenderItem } from "../message-group";
import { dayKey, formatDayLabel } from "../message-time";
import type { AgentChatActions, AgentChatState } from "../use-agent-chat";
import { useComposerDraft } from "../use-composer-draft";
import type {
  AgentConfig,
  AgentMessage,
  AgentOpening,
  AgentPersona,
  ConversationFile,
  MentionNotification,
  QuestionAnswers,
  QuestionsBlock,
  SpotlightBlock,
} from "../types";
import { AgentComposer } from "./agent-composer";
import { AgentVisibilityControl } from "./agent-visibility-control";
import { BootLoader } from "./boot-loader";
import { ChatScroller } from "./chat-scroller";
import { ConfirmDialog } from "./confirm-dialog";
import { CopyButton } from "./copy-button";
import { FilesTab } from "./files-tab";
import { MentionToasts } from "./mention-toast";
import { MessageItem, type ReplyReference } from "./message-item";
import { SearchView } from "./search-view";
import { ThinkingIndicator } from "./thinking-indicator";
import { formatQuestionAnswers } from "./agent-question-card";
import { ToolActivityGroup } from "./tool-activity-group";
import { WelcomeCard } from "./welcome-card";
import { PersonaEmptyState } from "./persona-empty-state";
import { PersonaHeader } from "./persona-header";
import { ToolApprovalCard } from "./tool-approval-card";

/**
 * The `persona` look, as overrides on the kit's own chat slots: every bubble the
 * panel draws takes it wherever it is drawn, with no second copy of MessageItem.
 * The agent's replies sit on cards, the user's words stay in ink (a colleague's
 * keep their gold — only shape is set here), and the composer rests on the page.
 */
const PERSONA_LOOK = [
  "bg-page-bg",
  "[&_[data-slot=chat-message-bubble][data-from=assistant]]:max-w-full",
  "[&_[data-slot=chat-message-bubble][data-from=assistant]]:rounded-2xl",
  "[&_[data-slot=chat-message-bubble][data-from=assistant]]:border",
  "[&_[data-slot=chat-message-bubble][data-from=assistant]]:border-border",
  "[&_[data-slot=chat-message-bubble][data-from=assistant]]:bg-card",
  "[&_[data-slot=chat-message-bubble][data-from=assistant]]:px-4",
  "[&_[data-slot=chat-message-bubble][data-from=assistant]]:py-3",
  "[&_[data-slot=chat-message-bubble][data-from=assistant]]:shadow-xs",
  "[&_[data-slot=chat-message-bubble][data-from=user]]:rounded-2xl",
  "[&_[data-slot=chat-message-bubble][data-from=user]]:px-4",
  "[&_[data-slot=chat-message-bubble][data-from=user]]:py-2.5",
  "[&_[data-slot=agent-composer]]:bg-transparent",
].join(" ");

/** CSS.escape with a safe fallback for older engines / SSR. */
function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/["\\]/g, "\\$&");
}

/** A shareable deep link to a specific message (the open flow reads these params, §12). */
function buildMessageLink(conversationId: string | null, message: AgentMessage): string | null {
  if (typeof window === "undefined" || !conversationId) return null;
  const url = new URL(window.location.href);
  url.searchParams.set("ccAgentConversation", conversationId);
  url.searchParams.set("ccAgentMessage", message.seq != null ? String(message.seq) : message.id);
  return url.toString();
}

/**
 * A shareable link to the conversation itself (no message anchor) — whoever
 * opens it lands on the conversation at its latest message. Used by the header's
 * copy-link action in a public conversation.
 */


/**
 * One-line snippet of a message body for reply chips / references.
 *
 * Uses the same text the bubble shows, not the raw content: quoting the download
 * link the transcript strips would put the noise straight back on screen. When a
 * reply has no text of its own (its whole body was that link, above a file card),
 * the message is described by what it produced instead of quoted as nothing.
 */
function messageSnippet(message: AgentMessage, max = 80, all: AgentMessage[] = []): string {
  const text = stripAttachmentNoise(message.content ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return (text || describeTurnArtifact(message, all)).slice(0, max);
}

/**
 * What a text-less reply target actually produced: "PDF · Attendees".
 *
 * Blocks live on the TOOL messages of a turn, never on the assistant message, so
 * describing the file means walking back from the answer to the tools that built
 * it — stopping at the previous user message, which is where the turn began.
 */
function describeTurnArtifact(message: AgentMessage, all: AgentMessage[]): string {
  const index = all.findIndex((candidate) => candidate.id === message.id);
  if (index === -1) return "";
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    const candidate = all[cursor];
    if (cursor !== index && candidate.role === "user") break; // start of the turn
    for (const block of candidate.blocks ?? []) {
      if (block.type === "document") {
        const label = block.title || block.filename || "File";
        return block.format ? `${block.format.toUpperCase()} · ${label}` : label;
      }
      if (block.type === "table") return "Table";
      if (block.type === "tasks") return "Checklist";
      if (block.type === "questions") return "Question";
      if (block.type === "spotlight") return block.mode === "tour" ? "Tour" : "Highlight";
    }
  }
  return "";
}

/** Human tooltip for the context meter, by fill state. */
function contextMeterLabel(meter: NonNullable<AgentChatState["contextMeter"]>): string {
  const pct = Math.round(meter.pct * 100);
  if (meter.state === "full") return `Context full (${pct}%) — start a new chat to continue`;
  if (meter.state === "summarizing") return `Context ${pct}% — summarizing older messages`;
  return `Context ${pct}% used`;
}

/**
 * Whether to surface the context meter at all. It doubles as a click-to-summarize
 * button, so we only show it once summarizing would actually do something — i.e.
 * enough history has accumulated to fold (past the summarize threshold), or a
 * fold is already running. Below that a click just reports "not enough", so we
 * hide the meter entirely rather than offer a no-op.
 */
function meterActionable(meter: NonNullable<AgentChatState["contextMeter"]>): boolean {
  if (meter.state === "summarizing" || meter.state === "full") return true;
  return meter.pct >= meter.summarize_at;
}

/**
 * Collapsible "catch up on what happened before you joined" card, shown at the
 * top of a public conversation (design §2). Uses the backend's rolling summary
 * so someone who joins a long-running chat late doesn't have to read hundreds of
 * messages. Collapsed by default; click to expand/collapse.
 */
function CatchUpCard({ summary }: { summary: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="mb-2 overflow-hidden rounded-lg border border-border/60 bg-muted/40">
      <button
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <SparklesIcon className="size-3.5 shrink-0 text-primary" />
        <span className="flex-1 font-medium">Catch up on what happened before you joined</span>
        <ChevronDownIcon
          className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div className="border-border/60 border-t px-3 py-2 text-muted-foreground text-sm">
          <Markdown>{summary}</Markdown>
        </div>
      ) : null}
    </div>
  );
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
  /** Open the conversation an @-mention points at, landing on its message. */
  onOpenMention?: (mention: MentionNotification) => void;
  /** The widget is still bootstrapping its last conversation — show a skeleton
   *  instead of the empty "new chat" state so opening never flashes (design §1). */
  booting?: boolean;
  /**
   * Render the close control as a "collapse to the right" affordance (two right
   * chevrons) instead of an ✕. Used by the docked presentation, where closing
   * collapses the panel to the side rather than dismissing a dialog.
   */
  collapseToSide?: boolean;
  /**
   * The full-screen stage: the conversation centred on the page, the portrait large,
   * the persona look whatever `appearance.look` says — how a dashboard opens on its
   * assistant. Its close control is a labelled way on (`stageExitLabel`) rather than
   * an icon, because leaving the stage shows the page, it does not end the chat.
   */
  stage?: boolean;
  /** The words on the stage's way on, e.g. "Open the dashboard". */
  stageExitLabel?: string;
  className?: string;
}

/**
 * The persona's opening, read at render. A function is the host's way to write it from
 * what it knows now (who the viewer is, whether this is their first visit); a throw there
 * must cost the opening, not the panel.
 */
function readOpening(opening: AgentPersona["opening"]): AgentOpening | undefined {
  if (typeof opening !== "function") return opening ?? undefined;
  try {
    return opening() ?? undefined;
  } catch (error) {
    console.error("[agent-react] persona.opening threw; showing the greeting instead.", error);
    return undefined;
  }
}

/**
 * The chat surface shared by the popup panel and fullscreen Agent Mode.
 * Header (title, history, new chat, expand/collapse, close) + messages + input.
 */
export function AgentPanel({
  agentMode,
  booting,
  canToggleAgentMode,
  chat,
  className,
  collapseToSide,
  config,
  newMessageAnchorId,
  onAlwaysApprove,
  onClose,
  onOpenMention,
  onToggleAgentMode,
  stage = false,
  stageExitLabel,
}: AgentPanelProps) {
  // Unsent composer text, persisted in localStorage so it survives closing /
  // reopening the widget and page reloads (the panel unmounts on close).
  const { draft, setDraft, clearDraft } = useComposerDraft({
    clientId: config.clientId,
    conversationId: chat.conversationId,
    conversationEpoch: chat.conversationEpoch,
    backendDraft: chat.myState?.draft_text,
  });
  const [view, setView] = React.useState<"chat" | "history" | "files" | "search">("chat");
  // The office assistant also lives in Discord: its history can be narrowed to the
  // conversations that are a Discord DM or thread. Other agents never see the filter.
  const discordAvailable = Boolean(chat.agentInfo?.discord?.available);
  const [historyFilter, setHistoryFilter] = React.useState<"all" | "discord">("all");
  const shownConversations = React.useMemo(
    () =>
      historyFilter === "discord"
        ? chat.conversations.filter((conversation) => Boolean(conversation.discord))
        : chat.conversations,
    [chat.conversations, historyFilter],
  );
  const currentDiscord = chat.currentConversation?.discord ?? null;
  const [conversationFiles, setConversationFiles] = React.useState<ConversationFile[]>([]);
  const [filesLoading, setFilesLoading] = React.useState(false);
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

  // ----- collab (§5): per-message identity, reply references, jump & copy-link -----
  // Only in public conversations; private stays byte-identical (no reply affordances).
  const isPublic = chat.currentConversation?.visibility === "public";
  const participantsById = React.useMemo(() => {
    const map = new Map<string, (typeof chat.participants)[number]>();
    for (const participant of chat.participants) map.set(participant.user_id, participant);
    return map;
  }, [chat.participants]);
  const messagesById = React.useMemo(() => {
    const map = new Map<string, AgentMessage>();
    for (const message of chat.messages) map.set(message.id, message);
    return map;
  }, [chat.messages]);

  const replyAuthorName = React.useCallback(
    (message: AgentMessage): string =>
      message.role === "assistant" ? agentName : (message.sender?.name ?? "You"),
    [agentName],
  );

  const resolveReply = React.useCallback(
    (message: AgentMessage): ReplyReference | null => {
      if (!message.reply_to_id) return null;
      const target = messagesById.get(message.reply_to_id);
      if (!target) return { authorName: "", deleted: true, id: message.reply_to_id, snippet: "" };
      return {
        authorName: replyAuthorName(target),
        deleted: Boolean(target.deleted),
        id: target.id,
        snippet: messageSnippet(target, 80, chat.messages),
      };
    },
    [chat.messages, messagesById, replyAuthorName],
  );

  const jumpToMessage = React.useCallback((messageId: string) => {
    if (typeof document === "undefined") return;
    const el = document.querySelector(`[data-message-id="${cssEscape(messageId)}"]`) as HTMLElement | null;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    // Brief highlight so the eye lands on the target — WAAPI, no CSS dependency.
    if (typeof el.animate === "function") {
      el.animate([{ backgroundColor: "rgba(127,127,127,0.18)" }, { backgroundColor: "transparent" }], {
        duration: 1100,
        easing: "ease-out",
      });
    }
  }, []);

  const copyMessageLink = React.useCallback(
    (message: AgentMessage) => {
      const link = buildMessageLink(chat.conversationId, message);
      if (link && typeof navigator !== "undefined" && navigator.clipboard) {
        void navigator.clipboard.writeText(link).catch(() => {
          /* clipboard unavailable — non-fatal */
        });
      }
    },
    [chat.conversationId],
  );

  // @-mention targets for the composer: the agent (inserts its handle) + the
  // other active participants — never yourself, there's nothing to notify (§5).
  // Empty in private conversations, which disables the picker.
  const mentionables = React.useMemo<MentionItem[]>(() => {
    if (!isPublic) return [];
    const agent: MentionItem = {
      id: AGENT_MENTION_ID,
      isAgent: true,
      name: agentName,
      token: config.collaboration?.agentHandle ?? "agent",
    };
    // The backend's audience list is the real answer — it includes teammates /
    // event organizers who can see the conversation but haven't opened it yet,
    // which is exactly who you want to pull in with an @. Fall back to the
    // people who have posted when that endpoint isn't there yet.
    const people = chat.mentionables.length
      ? chat.mentionables.map((person) => ({
          avatarUrl: person.avatar_url,
          id: person.user_id,
          name: person.name,
        }))
      : chat.participants
          .filter((participant) => participant.state === "active" && !participant.is_me)
          .map((participant) => ({
            avatarUrl: participant.avatar_url,
            id: participant.user_id,
            name: participant.name,
          }));
    return [agent, ...people];
  }, [agentName, chat.mentionables, chat.participants, config.collaboration?.agentHandle, isPublic]);

  // ----- read-on-scroll (§7): mark read only once the reader reaches the bottom -----
  const lastSeq = React.useMemo(() => {
    for (let i = chat.messages.length - 1; i >= 0; i -= 1) {
      const seq = chat.messages[i].seq;
      if (typeof seq === "number") return seq;
    }
    return 0;
  }, [chat.messages]);
  const lastMarkedRef = React.useRef(0);
  // A fresh transcript (open/switch/new chat) resets the high-water mark.
  React.useEffect(() => {
    lastMarkedRef.current = 0;
  }, [chat.conversationEpoch]);
  const handleReachBottom = React.useCallback(() => {
    if (lastSeq > lastMarkedRef.current) {
      lastMarkedRef.current = lastSeq;
      chat.markRead(lastSeq);
    }
  }, [chat, lastSeq]);

  // Land on a linked message (deep link / search result) once its transcript is
  // loaded: scroll to it and flash it, exactly like clicking a reply (§12/§13).
  const { consumeJump, pendingJump } = chat;
  React.useEffect(() => {
    if (!pendingJump) return;
    const target = chat.messages.find(
      (message) =>
        (pendingJump.id != null && message.id === pendingJump.id) ||
        (pendingJump.seq != null && message.seq === pendingJump.seq),
    );
    if (!target) return; // not in the loaded page yet — leave it pending
    const id = target.id;
    const handle = window.setTimeout(() => jumpToMessage(id), 60);
    consumeJump();
    return () => window.clearTimeout(handle);
  }, [pendingJump, chat.messages, jumpToMessage, consumeJump]);

  // ----- edit / delete own messages (§15) -----
  const myUserId = React.useMemo(
    () => chat.participants.find((participant) => participant.is_me)?.user_id ?? null,
    [chat.participants],
  );
  /**
   * Your own messages are editable/deletable — in private chats as well as
   * public ones, and with no client-side time limit (the backend authorises
   * this, and it applies none). A private conversation has no participant list,
   * so there is no `is_me` to compare against: every user message there is
   * yours. In a public one, the author has to match.
   */
  const canModifyMessage = React.useCallback(
    (message: AgentMessage): boolean => {
      if (message.deleted || message.role !== "user") return false;
      if (message.id.startsWith("optimistic-")) return false; // not stored yet
      if (!isPublic) return true;
      return !!myUserId && message.sender?.id === myUserId;
    },
    [isPublic, myUserId],
  );
  const handleEditMessage = React.useCallback(
    (message: AgentMessage, content: string) => void chat.editMessage(message.id, content),
    [chat],
  );
  const handleDeleteMessage = React.useCallback(
    (message: AgentMessage) => void chat.deleteMessage(message.id),
    [chat],
  );

  // ----- questions the agent asked (ask_user_question, §16) -----
  // Only the newest card is answerable; the ones above it are history.
  const activeQuestionsRequestId = React.useMemo(() => {
    for (let i = chat.messages.length - 1; i >= 0; i -= 1) {
      const blocks = chat.messages[i].blocks ?? [];
      for (let b = blocks.length - 1; b >= 0; b -= 1) {
        const block = blocks[b];
        if (block.type === "questions") return block.request_id;
      }
    }
    return null;
  }, [chat.messages]);

  // Submitting the card sends the answers as an ordinary message — that is what
  // the agent reads — while `answersFor` records them on the card itself.
  const handleAnswerQuestions = React.useCallback(
    (block: QuestionsBlock, answers: QuestionAnswers, messageId: string) => {
      const text = formatQuestionAnswers(block, answers);
      void chat.send(text, undefined, {
        answersFor: { answers, messageId, requestId: block.request_id },
      });
    },
    [chat],
  );

  // "Show again" on a spotlight card replays the steps on the page — the host
  // draws them, exactly as when the block first arrived.
  const handleReplaySpotlight = React.useCallback(
    (block: SpotlightBlock, messageId: string) => {
      config.onSpotlight?.(block, { messageId, replay: true });
    },
    [config],
  );

  // ----- reactions + read receipts (public conversations, §7) -----
  const handleReact = React.useCallback(
    (message: AgentMessage, emoji: string) => void chat.react(message.id, emoji),
    [chat],
  );
  const canReact = React.useCallback(
    (message: AgentMessage): boolean =>
      isPublic && !message.deleted && !message.id.startsWith("optimistic-") && !message.id.startsWith("streaming-"),
    [isPublic],
  );

  /**
   * Who to show under which message: each participant is drawn once, under the
   * newest message they have read — the way a group chat marks how far everyone
   * got. The message's own author is never counted (they obviously saw it), and
   * neither is the reader themselves; a row of "you read your own message" faces
   * would say nothing.
   */
  const readersByMessage = React.useMemo(() => {
    const map = new Map<string, { id: string; name: string; avatar_url?: string | null }[]>();
    if (!isPublic) return map;
    // The newest non-deleted message at or below a given seq, per reader.
    const stops = chat.messages
      .filter((message) => typeof message.seq === "number")
      .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    if (!stops.length) return map;
    for (const participant of chat.participants) {
      if (participant.is_me || participant.state !== "active") continue;
      const seq = participant.last_read_seq ?? 0;
      if (seq <= 0) continue;
      // The last message this person has reached.
      let landing: AgentMessage | undefined;
      for (const message of stops) {
        if ((message.seq ?? 0) <= seq) landing = message;
        else break;
      }
      if (!landing) continue;
      // Don't put someone's face under their own message.
      if (landing.sender?.id === participant.user_id) continue;
      const list = map.get(landing.id) ?? [];
      list.push({ avatar_url: participant.avatar_url, id: participant.user_id, name: participant.name });
      map.set(landing.id, list);
    }
    return map;
  }, [chat.messages, chat.participants, isPublic]);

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
    (text: string, mentionUserIds: string[] = []) => {
      const staged = files;
      clearDraft();
      setFiles([]);
      setUploadError(null);
      void chat.send(text, staged, mentionUserIds.length ? { mentionUserIds } : undefined);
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

  const openFiles = React.useCallback(() => {
    setView("files");
    setFilesLoading(true);
    void chat
      .listFiles()
      .then(setConversationFiles)
      .finally(() => setFilesLoading(false));
  }, [chat]);

  // Following a mention from anywhere in the panel: the reader may be in
  // history, files or search when it lands, so drop back to the transcript
  // before jumping — otherwise the conversation loads behind the list they're
  // still looking at.
  const followMention = React.useCallback(
    (mention: MentionNotification) => {
      setView("chat");
      onOpenMention?.(mention);
    },
    [onOpenMention],
  );

  // Recomputed per render so it always carries the page the user is on.
  const conversationLink = buildAgentDeepLink(chat.conversationId);

  const busy = chat.sending || chat.resolvingApprovalId !== null;
  // While the backend folds history into a summary, sending is blocked (typing
  // stays allowed) and the meter can't re-trigger it (design §11).
  const summarizing = chat.contextMeter?.state === "summarizing";
  // While streaming, once the assistant's text bubble has started filling in we
  // hide the "Thinking…" dots (they'd otherwise sit under the live reply). Show
  // them whenever we're busy and the reply hasn't started yet.
  const lastMessage = chat.messages[chat.messages.length - 1];
  const replyStreaming = lastMessage?.role === "assistant" && Boolean(lastMessage.content);
  // In a public chat the agent only answers when addressed, so a human-to-human
  // message must not flash "Thinking…" (design §5/§7); `expectingReply` is false
  // for those sends. Private chats always expect a reply.
  const showThinking = busy && !replyStreaming && chat.expectingReply;

  const personaLook = stage || config.appearance?.look === "persona";
  // The controls every header carries, drawn in whichever header the look uses.
  const headerActions = (
  <ChatHeaderActions>
  {chat.currentConversation ? (
    <AgentVisibilityControl
      config={config}
      conversation={chat.currentConversation}
      onNewConversation={() => {
        chat.newChat();
        setView("chat");
      }}
      onSetVisibility={chat.setVisibility}
    />
  ) : null}
  {/* This conversation is also a Discord DM or thread: the same messages, there. */}
  {currentDiscord?.url ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label="Open in Discord"
            onClick={() => window.open(currentDiscord.url, "_blank", "noopener,noreferrer")}
            size="icon-sm"
            variant="ghost"
          >
            <MessageCircleIcon />
          </Button>
        }
      />
      <TooltipContent>Open in Discord · {currentDiscord.label}</TooltipContent>
    </Tooltip>
  ) : null}
  {/* Share the whole conversation (public only) — the recipient lands on
      it at the latest message. */}
  {isPublic && conversationLink ? (
    <CopyButton
      icon={<LinkIcon />}
      label="Copy link to this conversation"
      size="icon-sm"
      text={conversationLink}
    />
  ) : null}
  {chat.contextMeter && meterActionable(chat.contextMeter) ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={contextMeterLabel(chat.contextMeter)}
            className="mr-0.5 inline-flex cursor-pointer items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
            disabled={summarizing}
            onClick={() => void chat.summarize()}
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
      <TooltipContent>
        {contextMeterLabel(chat.contextMeter)}
        {summarizing ? "" : " · Click to summarize now"}
      </TooltipContent>
    </Tooltip>
  ) : null}

  {chat.conversationId ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={chat.myState?.muted ? "Unmute conversation" : "Mute conversation"}
            onClick={() => void chat.setMuted(!chat.myState?.muted)}
            size="icon-sm"
            variant="ghost"
          >
            {chat.myState?.muted ? <BellOffIcon /> : <BellIcon />}
          </Button>
        }
      />
      <TooltipContent>{chat.myState?.muted ? "Muted" : "Mute"}</TooltipContent>
    </Tooltip>
  ) : null}

  <Tooltip>
    <TooltipTrigger
      render={
        <Button
          aria-label="Search"
          onClick={() => setView(view === "search" ? "chat" : "search")}
          size="icon-sm"
          variant="ghost"
        >
          <SearchIcon />
        </Button>
      }
    />
    <TooltipContent>Search</TooltipContent>
  </Tooltip>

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

  {chat.conversationId ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label="Files"
            onClick={view === "files" ? () => setView("chat") : openFiles}
            size="icon-sm"
            variant="ghost"
          >
            <FolderIcon />
          </Button>
        }
      />
      <TooltipContent>Files</TooltipContent>
    </Tooltip>
  ) : null}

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

  {stage ? (
    <Button className="ml-1 rounded-full" onClick={onClose} size="sm" variant="outline">
      {stageExitLabel ?? "Continue"}
      <ArrowRightIcon />
    </Button>
  ) : (
    <Button
      aria-label={collapseToSide ? "Collapse agent" : "Close"}
      onClick={onClose}
      size="icon-sm"
      variant="ghost"
    >
      {collapseToSide ? <ChevronsRightIcon /> : <XIcon />}
    </Button>
  )}
  </ChatHeaderActions>
  );
  const participantAvatars = chat.participants.length > 1 ? (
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
  ) : null;

  return (
    // The API client, for the parts of the tree that talk to the backend on
    // their own (the document editor loads, saves and versions a file).
    <AgentApiProvider config={config}>
    <AgentLookContext.Provider value={personaLook ? "persona" : "classic"}>
    <div
      className={cn(
        "relative flex min-h-0 flex-col overflow-hidden bg-background text-foreground",
        // A container only in the persona look, whose question chips lay out by the
        // panel's width — the classic panel must size exactly as it always has.
        personaLook && "@container/agent",
        personaLook && PERSONA_LOOK,
        className,
      )}
      data-look={personaLook ? "persona" : "classic"}
      data-slot="agent-panel"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={uploadEnabled ? (event) => event.preventDefault() : undefined}
      onDrop={onDrop}
    >
      {/* "X mentioned you" — announced over the panel wherever the reader is (§7). */}
      {onOpenMention && chat.mentions.length ? (
        <MentionToasts
          mentions={chat.mentions}
          onDismiss={chat.dismissMention}
          onOpen={followMention}
        />
      ) : null}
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
      {personaLook ? (
        <PersonaHeader
          actions={headerActions}
          busy={busy}
          name={agentName}
          persona={config.persona}
          stage={stage}
          start={participantAvatars}
          status={typingLabel || config.tagline}
        />
      ) : (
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
          {participantAvatars}
        </div>

        {headerActions}
      </ChatHeader>
      )}

      {view === "search" ? (
        <SearchView
          onBack={() => setView("chat")}
          onOpen={(id, seq) => {
            void chat.openConversation(id, { jumpToSeq: seq }).then(() => setView("chat"));
          }}
          onSearch={chat.search}
        />
      ) : view === "files" ? (
        <FilesTab
          files={conversationFiles}
          loading={filesLoading}
          onBack={() => setView("chat")}
          onJumpToMessage={(id) => {
            setView("chat");
            window.setTimeout(() => jumpToMessage(id), 0);
          }}
          participants={chat.participants}
        />
      ) : view === "history" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
          {discordAvailable ? (
            <div className="flex items-center gap-1 px-1 pb-1" role="tablist" aria-label="Which conversations">
              {(["all", "discord"] as const).map((key) => (
                <button
                  aria-selected={historyFilter === key}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs",
                    historyFilter === key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent",
                  )}
                  key={key}
                  onClick={() => setHistoryFilter(key)}
                  role="tab"
                  type="button"
                >
                  {key === "discord" ? <MessageCircleIcon className="size-3" /> : null}
                  {key === "all" ? "All" : "Discord"}
                </button>
              ))}
            </div>
          ) : null}
          {shownConversations.length === 0 ? (
            <p className="p-4 text-center text-muted-foreground text-sm">
              {historyFilter === "discord"
                ? "No Discord conversations yet. A DM with the bot, or a thread it listens in, appears here."
                : "No conversations yet."}
            </p>
          ) : (
            shownConversations.map((conversation) => (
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
                  <span className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-sm">{conversation.title || "Untitled"}</span>
                    {conversation.discord ? (
                      <span
                        className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                        title={conversation.discord.label}
                      >
                        <MessageCircleIcon className="size-2.5" />
                        Discord
                      </span>
                    ) : null}
                    {conversation.visibility === "public" ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">
                        <UsersIcon className="size-2.5" />
                        Public
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        <LockIcon className="size-2.5" />
                        Private
                      </span>
                    )}
                  </span>
                  <span className="block text-muted-foreground text-xs">
                    {new Date(conversation.updated_at).toLocaleString()}
                  </span>
                </button>
                <ConfirmDialog
                  confirmLabel="Delete"
                  description="This removes the conversation from your history and can't be undone."
                  onConfirm={() => void chat.deleteConversation(conversation.id)}
                  title="Delete conversation?"
                  trigger={
                    <Button
                      aria-label="Delete conversation"
                      className="opacity-0 transition-opacity group-hover:opacity-100"
                      size="icon-xs"
                      variant="destructive-ghost"
                    >
                      <Trash2Icon />
                    </Button>
                  }
                />
              </div>
            ))
          )}
        </div>
      ) : (
        <Chat>
          <ChatScroller
            className={cn(agentMode && "mx-auto w-full max-w-3xl", stage && "mx-auto w-full max-w-[42rem]")}
            onReachBottom={handleReachBottom}
            onReachTop={chat.loadOlder}
          >
            {booting ? (
              <BootLoader />
            ) : chat.messages.length === 0 && !chat.sending && personaLook ? (
              <PersonaEmptyState
                greeting={config.persona?.greeting}
                opening={readOpening(config.persona?.opening)}
                name={agentName}
                onSend={(message) => handleSubmit(message)}
                suggestions={suggestions}
                welcome={config.welcome}
              />
            ) : chat.messages.length === 0 && !chat.sending ? (
              <ChatEmptyState>
                <ChatEmptyStateIcon />
                <div>
                  <ChatEmptyStateTitle>Hi! I'm {agentName}.</ChatEmptyStateTitle>
                  <ChatEmptyStateDescription className="mt-1">
                    Ask me anything about your data — I can look things up and take actions
                    (with your approval).
                  </ChatEmptyStateDescription>
                </div>
                {config.welcome ? (
                  <WelcomeCard onStart={(message) => handleSubmit(message)} welcome={config.welcome} />
                ) : null}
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
                {isPublic && chat.catchUpSummary ? <CatchUpCard summary={chat.catchUpSummary} /> : null}
                {chat.loadingOlder ? (
                  <div className="flex justify-center py-1.5">
                    <Spinner className="size-4 text-muted-foreground" />
                  </div>
                ) : null}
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
                  // Split the flat stream into per-day sections. Each section owns
                  // one sticky date divider, so exactly one date is pinned at the
                  // top at a time and the next day's divider pushes it out as you
                  // scroll — pure `position: sticky`, no scroll listener needed.
                  const now = new Date();
                  const sections: { items: RenderItem[]; key: string; label: string }[] = [];
                  for (const item of grouped) {
                    const last = sections[sections.length - 1];
                    const key = item.at ? dayKey(item.at) : (last?.key ?? "today");
                    if (!last || last.key !== key) {
                      sections.push({ items: [item], key, label: item.at ? formatDayLabel(item.at, now) : "Today" });
                    } else {
                      last.items.push(item);
                    }
                  }
                  const renderItem = (item: RenderItem) => (
                    <React.Fragment key={item.key}>
                      {item.key === anchorKey ? <NewMessagesDivider /> : null}
                      <motion.div
                        animate={{ opacity: 1, y: 0 }}
                        data-message-id={item.kind !== "tool-activity" ? item.message.id : undefined}
                        initial={{ opacity: 0, y: 8 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                      >
                        {item.kind === "tool-activity" ? (
                          <ChatMessage from="assistant">
                            <ToolActivityGroup
                              activeQuestionsRequestId={activeQuestionsRequestId}
                              describeToolCall={config.describeToolCall}
                              onAnswerQuestions={handleAnswerQuestions}
                              onReplaySpotlight={config.onSpotlight ? handleReplaySpotlight : undefined}
                              steps={item.steps}
                            />
                          </ChatMessage>
                        ) : (
                          <MessageItem
                            animate={item.key === liveAssistantKey}
                            isMine={
                              item.message.role === "user" &&
                              (!isPublic || (!!myUserId && item.message.sender?.id === myUserId))
                            }
                            message={item.message}
                            onCopyLink={copyMessageLink}
                            onDelete={canModifyMessage(item.message) ? handleDeleteMessage : undefined}
                            onEdit={canModifyMessage(item.message) ? handleEditMessage : undefined}
                            onJumpTo={jumpToMessage}
                            // Replying is useful on your own history too — quoting an
                            // older answer to ask about it is a private-chat move as
                            // much as a public one (§5).
                            onReact={canReact(item.message) ? handleReact : undefined}
                            onReply={chat.setReplyTo}
                            onRetry={chat.retryMessage}
                            readers={readersByMessage.get(item.message.id)}
                            replyTo={resolveReply(item.message)}
                            senderRole={
                              item.message.sender
                                ? participantsById.get(item.message.sender.id)?.role
                                : undefined
                            }
                            showIdentity={isPublic}
                          />
                        )}
                      </motion.div>
                    </React.Fragment>
                  );
                  // Days that actually have messages — the only ones selectable in
                  // the date picker (§15). Picking one scrolls to that day's group.
                  const daySet = new Set(sections.map((section) => section.key));
                  const jumpToDay = (date: Date) => {
                    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
                    if (typeof document === "undefined") return;
                    const el = document.querySelector(`[data-day-key="${cssEscape(key)}"]`) as HTMLElement | null;
                    el?.scrollIntoView({ behavior: "smooth", block: "start" });
                  };
                  return sections.map((section) => (
                    <section className="flex flex-col gap-3" data-day-key={section.key} key={`day-${section.key}`}>
                      <DateDivider
                        daySet={daySet}
                        label={section.label}
                        monthDate={section.items[0]?.at ? new Date(section.items[0].at) : undefined}
                        onPickDay={jumpToDay}
                      />
                      {section.items.map(renderItem)}
                    </section>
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

          {summarizing ? (
            <div className="mx-3 mb-1 rounded-lg bg-sky-500/10 px-3 py-2 text-sky-600 text-xs dark:text-sky-400">
              Summarizing older messages to free up context — you can keep typing, sending resumes in a moment.
            </div>
          ) : null}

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

          {chat.replyingTo ? (
            <div className="mx-3 mb-1 flex items-center gap-2 rounded-lg border border-border/60 bg-muted/40 px-3 py-1.5 text-xs">
              <CornerUpLeftIcon className="size-3.5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1 truncate">
                <span className="font-medium text-foreground/80">
                  Replying to {replyAuthorName(chat.replyingTo)}
                </span>
                {messageSnippet(chat.replyingTo, 60, chat.messages) ? (
                  <span className="ml-1.5 text-muted-foreground">
                    {messageSnippet(chat.replyingTo, 60, chat.messages)}
                  </span>
                ) : null}
              </div>
              <button
                aria-label="Cancel reply"
                className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() => chat.setReplyTo(null)}
                type="button"
              >
                <XIcon className="size-3.5" />
              </button>
            </div>
          ) : null}

          <AgentComposer
            acceptAttribute={acceptAttribute(config, caps)}
            busy={busy || summarizing}
            className={cn(agentMode && "mx-auto w-full max-w-3xl", stage && "mx-auto w-full max-w-[42rem]")}
            disabled={chat.pendingApprovals.length > 0}
            files={files}
            // Put the caret where the user is about to type: a fresh chat, or a
            // reply they just picked.
            focusSignal={`${chat.conversationEpoch}:${chat.replyingTo?.id ?? ""}`}
            mentionables={mentionables}
            onError={setUploadError}
            onPickFiles={uploadEnabled ? addFiles : undefined}
            onRemoveFile={removeFile}
            onStop={chat.stop}
            onSubmit={handleSubmit}
            onTranscribe={chat.transcribe}
            onValueChange={setDraft}
            placeholder={
              chat.pendingApprovals.length > 0
                ? "Approve or decline the pending action first…"
                : personaLook
                  ? `Message ${agentName}…`
                  : `Ask ${agentName}…`
            }
            value={draft}
            voiceEnabled={chat.agentInfo?.voice_enabled}
            voiceMaxSeconds={chat.agentInfo?.voice_max_seconds}
          />
        </Chat>
      )}
    </div>
    </AgentLookContext.Provider>
    </AgentApiProvider>
  );
}

/**
 * Sticky per-day date header (WhatsApp/Telegram style). Each day's `<section>`
 * owns one of these; `position: sticky; top: 0` pins the current day's label at
 * the top of the scroll viewport while its messages scroll under it, and the
 * next day's header pushes it out on arrival — so exactly one date is ever
 * pinned. The centered pill is a translucent, blurred island the messages pass
 * behind; `pointer-events-none` lets clicks reach the bubbles underneath.
 */
function DateDivider({
  daySet,
  label,
  monthDate,
  onPickDay,
}: {
  daySet: Set<string>;
  label: string;
  monthDate?: Date;
  onPickDay: (date: Date) => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="pointer-events-none sticky top-0 z-10 flex justify-center pt-0.5 pb-1">
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          render={
            <button
              // The sticky band ignores pointer events so clicks reach the
              // bubbles; the pill itself re-enables them to open the date picker.
              className="pointer-events-auto cursor-pointer rounded-full border border-border/50 bg-background/85 px-2.5 py-0.5 font-medium text-[11px] text-muted-foreground shadow-sm backdrop-blur-sm transition-colors hover:text-foreground"
              type="button"
            >
              {label}
            </button>
          }
        />
        <PopoverPopup className="w-auto p-0">
          <Calendar
            defaultMonth={monthDate}
            // Only days with messages are selectable; picking one jumps there (§15).
            disabled={(date: Date) => !daySet.has(`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`)}
            mode="single"
            onSelect={(date: Date | undefined) => {
              if (!date) return;
              onPickDay(date);
              setOpen(false);
            }}
          />
        </PopoverPopup>
      </Popover>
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
