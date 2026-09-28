import type { ReactNode } from "react";

import type { components } from "./api/schema";

/**
 * All wire types derive from the generated OpenAPI schema (src/api/schema.ts,
 * generated from api-spec/agent-mode-api.yaml — the backend's
 * /agent-mode/schema/ document). Regenerate with `pnpm gen:api` after updating
 * the spec; see the README for the full update workflow.
 */
export type AgentModeSchemas = components["schemas"];

/** A structured UI block attached to a message (currently: result tables). */
export interface TableBlock {
  type: "table";
  tool_name: string;
  columns: string[];
  rows: Record<string, unknown>[];
  row_count: number;
  truncated?: boolean;
  pagination?: Record<string, unknown>;
}

export type DocumentFormat = "csv" | "txt" | "md" | "docx" | "pdf";

/** A file the agent generated for the user to preview and download. */
export interface DocumentBlock {
  type: "document";
  document_id: string;
  filename: string;
  format: DocumentFormat;
  title?: string;
  size_bytes?: number;
  download_url?: string | null;
  /** First chunk of the generated content, for the in-chat preview. */
  preview?: string;
  preview_truncated?: boolean;
  /** Whether the format can be opened in the editor at all (csv/txt/md). */
  editable?: boolean;
  /** Current version number; > 1 means somebody has edited the file. */
  version?: number;
}

/** A generated document as the editor sees it (GET /documents/<id>/). */
export interface AgentDocument {
  id: string;
  conversation_id: string;
  filename: string;
  format: DocumentFormat;
  title?: string;
  size_bytes: number;
  download_url?: string | null;
  version: number;
  /** The format supports editing. */
  editable: boolean;
  /** THIS user may save changes here. */
  can_edit: boolean;
  updated_at: string;
}

/** One entry in a document's change history. */
export interface DocumentVersion {
  version: number;
  /** One line on what changed, e.g. "2 row(s) added, 1 row(s) edited". */
  summary: string;
  source: "agent" | "edit" | "restore";
  /** Display name; "Assistant" when the agent generated it. */
  author: string;
  author_id?: string | null;
  /** The author's picture; null for the agent, or a user without one. */
  author_avatar_url?: string | null;
  restored_from?: number | null;
  row_count: number;
  size_bytes: number;
  created_at: string;
  is_current: boolean;
}

export type TaskStatus = "pending" | "in_progress" | "done";

export interface TaskItem {
  title: string;
  status: TaskStatus;
}

/** A read-only checklist of the steps the agent is working through. */
export interface TasksBlock {
  type: "tasks";
  tasks: TaskItem[];
}

/** One tappable choice in a question the agent asked. */
export interface QuestionOption {
  label: string;
  /** One line on what picking this means (shown under the label). */
  description?: string;
  /** The model's original wording when the label was rewritten for reading
   *  (`vp_senior_dir` → "VP senior director"). */
  value?: string;
}

/** One question the agent is asking, rendered as its own step in the card. */
export interface AgentQuestion {
  /** Stable id within the block — the key the answer is filed under. */
  id: string;
  /** Short label (chip) above the question, e.g. "Attendee states". */
  header: string;
  question: string;
  /** Checkboxes (several answers) instead of a single choice. */
  multi_select?: boolean;
  options: QuestionOption[];
  /** Whether the free-text "Other" choice is offered. Default: true. */
  allow_other?: boolean;
}

/** What the user picked for one question. */
export interface QuestionAnswer {
  /** Chosen option labels (empty when they only typed into "Other"). */
  selected: string[];
  /** What they typed into "Other", when they used it. */
  other?: string;
}

export type QuestionAnswers = Record<string, QuestionAnswer>;

/**
 * A set of questions the agent asked before doing the work (the `ask_user_question`
 * tool). Rendered as an interactive card — one question at a time, radio or
 * checkboxes, always an "Other" the user can type into, Submit on the last one.
 * `answers` is null until they submit, then the card locks and shows what they
 * chose (it stays that way after a reload, for everyone in a shared conversation).
 */
export interface QuestionsBlock {
  type: "questions";
  /** Identifies this ask when the answers are posted back. */
  request_id: string;
  questions: AgentQuestion[];
  answers?: QuestionAnswers | null;
  answered_at?: string | null;
}

/** One place the agent points at (the `show_on_screen` tool). */
export interface SpotlightStep {
  /**
   * Anchor id of the element — the host page's `data-agent-id`. Static anchors
   * (`nav:products`, `overview:pipeline`) and record anchors (`target-company:<id>`).
   */
  target: string;
  /**
   * Route the element lives on. The host navigates only when it differs from
   * where the user already is, so steps on one page never reload it.
   */
  route?: string | null;
  /** 2–6 word heading shown beside the highlight. */
  title?: string | null;
  /** One or two sentences on what this is or what to do here. */
  body?: string | null;
}

/**
 * The agent pointing at things in the dashboard (the `show_on_screen` tool). The
 * widget hands it to the host through {@link AgentConfig.onSpotlight}; the HOST
 * navigates, scrolls the anchored element into view, draws the highlight and,
 * for a `tour`, the Back/Next controls. The card in the chat is a record of what
 * was shown, with a "Show again" that replays it.
 */
export interface SpotlightBlock {
  type: "spotlight";
  request_id: string;
  /** `point` — one element; `tour` — several steps walked with Back/Next. */
  mode: "point" | "tour";
  /**
   * A tour the host ships ready-made (e.g. `"dashboard-intro"`). When set,
   * `steps` may be empty and the host expands the preset itself.
   */
  preset?: string | null;
  steps: SpotlightStep[];
}

export type MessageBlock = TableBlock | DocumentBlock | TasksBlock | QuestionsBlock | SpotlightBlock;

/** A file the user uploaded, as summarized on their message. */
export interface AttachmentInfo {
  id: string;
  filename: string;
  format: string;
  size_bytes?: number;
  char_count?: number;
  /** Presigned URL for image attachments (used for the transcript thumbnail). */
  url?: string | null;
}

export interface ToolCallInfo {
  id?: string;
  name?: string;
  arguments?: Record<string, unknown>;
}

/**
 * One chat message. Wire shape from the schema; `blocks`/`tool_calls` are
 * JSON fields on the wire, narrowed here to their documented structures.
 */
export interface AgentMessage
  extends Omit<AgentModeSchemas["AgentChatMessage"], "blocks" | "tool_calls"> {
  blocks?: MessageBlock[];
  tool_calls?: ToolCallInfo[];
  /** Tool messages only: capped, pretty-printed raw result for the JSON detail view. */
  result?: string;
  /** Tool messages only: whether this was a write (data-changing) tool. */
  is_write?: boolean;
  /** Tool messages only: "success" | "error" | "skipped" | "pending". */
  tool_status?: string;
  /** User messages only: files uploaded with this message. */
  attachments?: AttachmentInfo[];
  /** Server-authoritative order within the conversation (collab). Clients sort by this. */
  seq?: number | null;
  /** Human author (collab); absent on assistant/tool messages. */
  sender?: MessageSender;
  /** The requester whose identity/permissions drove this turn (collab). */
  acting_user_id?: string;
  /** Thread this message belongs to; absent = main thread (collab). */
  thread_root_id?: string;
  /** The specific message this one replies to (collab). */
  reply_to_id?: string;
  /** True once the author edited this message (collab). */
  edited?: boolean;
  /** What the message said before its first edit — revealed behind "edited". */
  original_content?: string | null;
  /** True when tombstoned — render as "message deleted" (collab). */
  deleted?: boolean;
  /** Emoji left on this message by readers (public conversations only). */
  reactions?: MessageReaction[];
  /**
   * Client-only (never on the wire): stable render key carried over when an
   * optimistic/streaming placeholder is swapped for its persisted server
   * message. Keying the bubble on this keeps its DOM node alive across the id
   * change, so the swap doesn't remount the bubble and replay its entry
   * animation (a visible blink).
   */
  client_key?: string;
  /** Client-only: this optimistic send failed and can be retried (design §10). */
  failed?: boolean;
}

// ---------------------------------------------------------------- Collaboration
// Public/private multi-user conversations. These wire types are hand-written
// because the collaboration endpoints are DRF APIViews (not in the generated
// OpenAPI schema); they mirror the backend AgentCollab/Context/Access services.

export type ConversationVisibility = "private" | "public";
export type ConversationScopeType = "none" | "event" | "team";
export type ParticipantRole = "owner" | "admin" | "member";

/** The human author of a user message. */
export interface MessageSender {
  id: string;
  name: string;
  avatar_url?: string | null;
  /**
   * Set when the author is not a Country Club user — somebody speaking in a Discord
   * thread the office assistant mirrors, before they linked their account. The id is
   * then prefixed (`discord:…`) so it never collides with a user id.
   */
  source?: string;
}

/**
 * Where in Discord a conversation also lives, when it does. Only the office
 * assistant has these: a colleague's DM with the bot, or a thread it listens in.
 */
export interface DiscordConversationInfo {
  kind: "dm" | "thread" | "channel";
  channel_id: string;
  guild_id: string;
  guild_name: string;
  name: string;
  parent_name: string;
  /** "#channel › thread", or "Direct message". */
  label: string;
  /** The place in Discord's web app. */
  url: string;
  is_current?: boolean;
  location_available?: boolean;
}

/** Backend `config.context` block — thresholds for the context meter. */
export interface AgentContextConfig {
  budget_tokens: number;
  warn_at: number;
  summarize_at: number;
  lock_at: number;
}

/** Per-conversation context fill, from the conversation detail. */
export interface ContextMeterData {
  used_tokens: number;
  budget_tokens: number;
  pct: number;
  state: "ok" | "warn" | "summarizing" | "full";
  warn_at: number;
  summarize_at: number;
  lock_at: number;
}

/** A member of a public conversation. */
export interface ConversationParticipant {
  user_id: string;
  name: string;
  avatar_url?: string | null;
  role: ParticipantRole;
  state: "active" | "left";
  is_creator: boolean;
  joined_seq: number;
  /** The last sequence this person has read — drives the "seen by" avatars. */
  last_read_seq?: number;
  /** True for the requesting user — lets the client exclude own messages from
   *  unread/notifications without a separate /me call (backend may omit). */
  is_me?: boolean;
}

/**
 * Someone the caller may @-mention in a public conversation: the audience the
 * backend resolves from its scope — the sponsor team's members, or the event's
 * organizers — whether or not they have opened the conversation yet.
 */
export interface MentionableUser {
  user_id: string;
  name: string;
  avatar_url?: string | null;
  role: ParticipantRole;
  /** False = in the audience but hasn't joined the conversation yet. */
  is_participant: boolean;
  is_creator: boolean;
}

/**
 * An @-mention of the caller they haven't caught up with yet, from any
 * conversation they can see. Drives the in-app notification: a toast while the
 * widget is open, a chip above the launcher while it's closed. Clearing is
 * implicit — reading past the message (the normal read receipt) drops it.
 */
export interface MentionNotification {
  id: string;
  /** What happened: someone named you, or reacted to something you wrote. */
  kind?: "mention" | "reaction";
  /** The emoji, for `kind: "reaction"`. */
  emoji?: string;
  conversation_id: string;
  conversation_title: string;
  message_id: string;
  message_seq?: number | null;
  /** First ~180 chars of the message that mentioned you. */
  snippet: string;
  sender?: MessageSender | null;
  created_at: string;
}

/** The six emoji a reader may leave on a message (shared conversations only). */
export const REACTION_EMOJI = ["❤️", "👍", "✌️", "✅", "😁", "👎"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJI)[number];

/** Everyone who left one emoji on one message. */
export interface MessageReaction {
  emoji: string;
  count: number;
  /** Whether the reader is one of them (clicking again takes it back). */
  me: boolean;
  users: { id: string; name: string; avatar_url?: string | null }[];
}

/** The calling user's per-conversation state, from the conversation detail. */
export interface ConversationMyState {
  role: ParticipantRole;
  last_read_seq: number;
  scroll_seq?: number | null;
  draft_text: string;
  muted: boolean;
  pinned: boolean;
  archived: boolean;
}

/** Richer conversation summary from the collaboration-aware list endpoint. */
export interface CollabConversationSummary {
  id: string;
  title: string;
  visibility: ConversationVisibility;
  scope_type: ConversationScopeType;
  scope_event_id?: string | null;
  scope_sponser_id?: string | null;
  created_at: string;
  updated_at: string;
  last_seq: number;
  last_read_seq: number;
  has_unread: boolean;
  is_creator: boolean;
  role: string;
  muted: boolean;
  pinned: boolean;
  archived: boolean;
  draft_text: string;
  /** Where this conversation also lives in Discord; null or absent for one that does not. */
  discord?: DiscordConversationInfo | null;
}

/** A file uploaded to or generated in a conversation (files tab). */
export interface ConversationFile {
  id: string;
  kind: "upload" | "generated";
  filename: string;
  format: string;
  size_bytes?: number | null;
  url?: string | null;
  uploaded_by?: string | null;
  message_id?: string | null;
  created_at: string;
}

/** A summarization-exempt pinned fact. */
export interface ContextItem {
  id: string;
  kind: "file" | "record" | "decision" | "note";
  label: string;
  ref_type: string;
  ref_id: string;
  created_at: string;
}

/** One search hit over the user's visible conversations. */
export interface SearchResult {
  conversation_id: string;
  title: string;
  visibility: ConversationVisibility;
  updated_at: string;
  /** Best-matching text excerpt around the hit (backend may omit). */
  snippet?: string | null;
  /** The matched message, to jump straight to it on open (backend may omit). */
  message_id?: string | null;
  message_seq?: number | null;
  /** A matched file's name, when the hit was in a filename (backend may omit). */
  matched_filename?: string | null;
  /** Participants shown as avatars for public results (backend may omit). */
  participants?: { name: string; avatar_url?: string | null }[];
}

/** Optional collaboration inputs on a send (backward compatible). */
export interface SendOptions {
  /** Client-generated per-message key; a resend with the same key never double-posts. */
  idempotencyKey?: string;
  /** The message being replied to (opens/continues its thread). */
  replyToId?: string | null;
  /** Post directly into an existing thread by its root message id. */
  threadRootId?: string | null;
  /** User ids to @-mention. */
  mentionUserIds?: string[];
  /**
   * This message is the answer to a question card: records the user's choices on
   * that card (so it renders answered, for everyone, after a reload too). The
   * answers are ALSO the text of the message — that is what the agent reads.
   */
  answersFor?: {
    /** The tool message carrying the `questions` block. */
    messageId: string;
    /** The block's `request_id`. */
    requestId: string;
    answers: QuestionAnswers;
  };
}

/** Events pushed over the conversation WebSocket (design §6). */
export type AgentRealtimeEvent =
  | { type: "message"; message: AgentMessage }
  | { type: "message_edited"; message: AgentMessage }
  | { type: "message_deleted"; message_id: string }
  | { type: "text_delta"; message_id: string; delta: string }
  | { type: "typing"; user_id: string; name: string; is_typing: boolean }
  | { type: "visibility_changed"; visibility: ConversationVisibility; actor_id?: string | null }
  | { type: "approval_state"; call_id: string; state: string; user_id?: string | null }
  | { type: "summary_created"; up_to_seq: number; version: number }
  | { type: "sync"; messages: AgentMessage[]; last_seq: number }
  | { type: "reactions"; message_id: string; reactions: MessageReaction[] }
  | {
      type: "reaction_notice";
      message_id: string;
      message_seq?: number | null;
      emoji: string;
      /** Whose message it was — only that reader is notified. */
      for_user_id: string;
      by?: { id: string; name: string } | null;
    }
  | { type: "read_state"; user_id: string; seq: number; name?: string; avatar_url?: string | null }
  | { type: "pong" };

/** Fired after a write tool the agent ran completes successfully. */
export interface WriteSuccessEvent {
  /** MCP tool name, e.g. "business_target_company_tags_apply". */
  toolName: string;
  /** The arguments the tool was called with. */
  arguments: Record<string, unknown>;
}

export type PendingApproval = AgentModeSchemas["PendingApproval"];

/** One Server-Sent Event from the streaming chat/resolve endpoints. */
export type AgentStreamEvent =
  | { type: "conversation"; conversation_id: string }
  | { type: "user_message"; message: AgentMessage }
  | { type: "text_delta"; delta: string }
  | { type: "assistant_message"; message: AgentMessage }
  | { type: "tool_result"; message: AgentMessage }
  | { type: "pending_approvals"; approvals: PendingApproval[] }
  | { type: "error"; message: string; code?: string }
  | { type: "done"; conversation_id?: string; pending_approvals?: PendingApproval[] };

export type ConversationSummary = Required<AgentModeSchemas["ConversationList"]>;

export type AgentPublicConfig = AgentModeSchemas["AgentPublicConfig"] & {
  /**
   * Whether this agent also answers in Discord: `available` is true only for the
   * office assistant and switches the widget's Discord tab on; `enabled` says
   * whether the bot is currently switched on.
   */
  discord?: { available: boolean; enabled: boolean };
};

/** Response of the chat and approval-resolve endpoints. */
export interface ChatResponse extends Omit<AgentModeSchemas["AgentChatResponse"], "messages"> {
  messages?: AgentMessage[];
}

export type ChatRequest = AgentModeSchemas["ChatRequestRequest"];
export type ApprovalRequest = AgentModeSchemas["ApprovalRequestRequest"];

/** One "key: value" fact shown inside a tool/approval card. */
export interface ToolCallDetail {
  label: string;
  value: string;
}

/**
 * A human-readable description of a tool call, used to render approval prompts
 * and the tool-activity log in plain language instead of raw arguments.
 *
 * Return this from {@link AgentConfig.describeToolCall} to turn e.g.
 * `target_company_tags_apply({name:"Potential-Fit", company_id:"861a…"})`
 * into "Tag Acme Corp as 'Potential-Fit'".
 */
export interface ToolCallDescription {
  /** Short verb-phrase title, e.g. "Tag a company" or "Create product". */
  title?: string;
  /** One-line sentence describing exactly what will happen, in the user's terms. */
  summary?: string;
  /**
   * Structured facts to show under the summary. When omitted the widget derives
   * them from the arguments (hiding technical keys like ids, keys, and slugs).
   */
  details?: ToolCallDetail[];
  /**
   * Set false to keep the auto-derived argument facts hidden even when you
   * provide no `details` (e.g. the summary already says everything). Default true.
   */
  showDerivedDetails?: boolean;
}

/**
 * Describes a tool call in plain language for approval prompts and the tool log.
 * Receives the MCP tool name and its arguments; return `null`/`undefined` to
 * fall back to the widget's default (humanized name + non-technical arguments).
 */
export type DescribeToolCall = (
  toolName: string,
  args: Record<string, unknown>,
) => ToolCallDescription | null | undefined;

/** Maps MCP tools to a page in the host app so the agent can navigate alongside chat. */
export interface AgentPageMapping {
  /** MCP tool names whose execution relates to this page. */
  tools: string[];
  /** Host-app route (path) to navigate to, e.g. "/dashboard/target-companies". */
  route: string;
  /** Human title shown in navigation hints. */
  title: string;
  /**
   * Optional builder for dynamic routes: receives the tool arguments and
   * returns the concrete path (e.g. `/dashboard/company/${args.id}`).
   * Return null to skip navigation for that call.
   */
  buildRoute?: (args: Record<string, unknown>) => string | null;
  /**
   * Optional CSS selector for the element to scroll into view once the page is
   * shown (or immediately, when already on it). A static string, or a builder
   * that derives it from the tool arguments. Give the target element a little
   * `scroll-margin-top` so it doesn't sit flush against the top.
   */
  scrollTo?: string | ((args: Record<string, unknown>) => string | null);
}

/**
 * What the user currently has open in the dashboard, sent with every message.
 *
 * This is what stops the agent guessing: someone standing inside an event who
 * types "customer experience?" means *this* event's people — not a prompt to go
 * list their events and ask which one. Give it a `focus` and the backend makes
 * that record the subject of the turn (`focus.type: "event"` → every tool call
 * uses that `event_id`).
 */
export interface AgentPageContext {
  /** Human name of the page/tab, e.g. "Attendees tab". */
  page?: string;
  /** Current route, e.g. "/dashboard/events/abc-123/attendees". */
  route?: string;
  /**
   * The record in view. `type` becomes the argument name the agent uses
   * (`event` → `event_id`), so use the backend's own noun.
   */
  focus?: {
    type: string;
    id: string;
    title?: string;
    /** Extra scalars worth telling the agent (date, state, counts…). */
    [key: string]: string | number | boolean | undefined;
  } | null;
  /** Filters/tab state applied on screen right now, in the user's vocabulary. */
  filters?: Record<string, string | number | boolean | string[]>;
  /** Free-form notes for the model (max 8, one line each). */
  notes?: string[];
  /**
   * Announces that this page can navigate to, scroll to and highlight anchored
   * elements — which is what makes the backend offer the agent `show_on_screen`
   * at all. `anchors` are the static elements on the CURRENT screen (sections,
   * controls, nav items — not list rows; those follow `<kind>:<id>` patterns the
   * dashboard's `instructions` describe), `presets` the ready-made tours.
   */
  spotlight?: {
    anchors: Array<string | { id: string; label?: string }>;
    presets?: string[];
  };
  /**
   * Announces a dashboard the agent may lay out — the AI event dashboard, whose
   * tabs the assistant adds as the plan reaches them. Its presence is what makes the
   * backend offer `arrange_dashboard`; `tabs` are the tab keys on the dashboard now, and
   * `first_visit` says the person has just opened it for the first time (the welcome).
   */
  dashboard?: {
    tabs: string[];
    first_visit?: boolean;
  };
}

/**
 * The face of the agent in the {@link AgentConfig.appearance} `persona` look: a
 * portrait at the top of the conversation with the agent's name on a chip under it.
 * A `videoUrl` (muted, inline, played once) wins over `avatarUrl`; `posterUrl` is its
 * first frame and what a reader who prefers reduced motion sees instead.
 */
export interface AgentPersona {
  avatarUrl?: string;
  /** Played once when the panel opens (a tap on the portrait plays it again). */
  videoUrl?: string;
  posterUrl?: string;
  /** The agent's first message in a fresh conversation. */
  greeting?: string;
  /**
   * The agent speaks first, and asks something: its opening line (instead of the
   * greeting), an optional card under it (a profile, the dinner), and replies the user
   * answers with one tap — each sends its `message` as the user's first message. Shown
   * on a fresh conversation only; the suggestions are not shown alongside it. A function
   * is read at render, for an opening that depends on who is signed in or on the page
   * (return null to fall back to the greeting).
   */
  opening?: AgentOpening | (() => AgentOpening | null | undefined);
}

/** See {@link AgentPersona.opening}. */
export interface AgentOpening {
  message: string;
  card?: ReactNode;
  replies: { label: string; message: string }[];
}

/** See {@link AgentConfig.welcome}. */
export interface AgentWelcomeCard {
  /** Heading, e.g. "Welcome to your dashboard". */
  title: string;
  /** One or two sentences under it. */
  body?: string;
  /** The primary button, default "Start the tour". */
  buttonLabel?: string;
  /** Sent as the user's message when the button is pressed. */
  message: string;
  /** Called when the button is pressed (before the message is sent). */
  onStart?: () => void;
  /** A secondary, quiet dismiss; when omitted the card has no dismiss. */
  dismissLabel?: string;
  onDismiss?: () => void;
}

export interface AgentConfig {
  /** The Agent Mode client ID from the office panel (identifies the agent only). */
  clientId: string;
  /** Country Club backend base URL, e.g. https://api.country.club */
  apiBaseUrl: string;
  /** Returns the logged-in user's Country Club JWT (or null when logged out). */
  getAccessToken: () => string | null | Promise<string | null>;
  /** Display name override; falls back to the backend-configured agent name. */
  agentName?: string;
  /** Short line under the title in the panel header. */
  tagline?: string;
  /** Suggested prompts shown on the empty state. */
  suggestions?: string[];
  /**
   * This dashboard's operating guide for the agent, appended to the backend's
   * system prompt on every turn — the product knowledge only the host app has:
   * what its tabs and lists are, which states/filters exist and what they mean,
   * how answers should look, when to ask instead of guessing.
   *
   * Keep it instructions, not data (≤ 8000 chars; the backend truncates). It
   * cannot relax the backend's privacy, scope or approval rules.
   */
  instructions?: string | (() => string | null | undefined);
  /**
   * What the user has open right now, read fresh on every send. Wire it to the
   * router/page state; see {@link AgentPageContext} for why it matters.
   */
  getPageContext?: () => AgentPageContext | null | undefined;
  /**
   * Navigate the host app (e.g. Next router push). Enables page-follow.
   * `options.scrollTo` is a CSS selector the host should scroll into view after
   * landing (see {@link AgentPageMapping.scrollTo}). Implementations should
   * **skip the navigation when already on `path`** (and just scroll) so the
   * current page isn't needlessly reloaded.
   */
  navigate?: (path: string, options?: { scrollTo?: string | null }) => void;
  /** Tool → page mappings used for page-follow navigation and hints. */
  pages?: AgentPageMapping[];
  /**
   * The agent pointed at something on screen (`show_on_screen`). The host owns
   * what happens next: navigate to the step's route if it differs from the
   * current one, scroll the `data-agent-id` element into view, highlight it, and
   * for a tour draw the Back/Next controls in the page. Fires once per block as
   * it arrives live — a transcript restored on open never fires it — and again
   * with `replay: true` from the card's "Show again" button. Pair it with
   * {@link AgentPageContext.spotlight} so the backend offers the tool.
   */
  onSpotlight?: (block: SpotlightBlock, meta: { messageId: string; replay: boolean }) => void;
  /**
   * A one-time welcome card on the empty state, with a button that sends
   * `message` as the user — how a dashboard hands the agent a first-visit tour
   * ("Show me around"). Pass `undefined` once the user has seen it (that is the
   * host's memory, e.g. a `tour_seen` flag); the widget keeps no state of its own.
   */
  welcome?: AgentWelcomeCard;
  /**
   * Turn raw tool calls into plain-language descriptions for approval prompts
   * and the tool-activity log. Without it the widget still hides technical
   * arguments (ids, keys, slugs, UUIDs) and humanizes the tool name, but this
   * hook lets each dashboard say exactly what an action means to its users.
   */
  describeToolCall?: DescribeToolCall;
  /**
   * Called after a write tool (create/update/delete) the agent ran completes
   * successfully. Use it to refresh the current page's data so the UI reflects
   * the change without a manual reload (e.g. revalidate the affected query).
   * Fires once per successful write tool result.
   */
  onWriteSuccess?: (event: WriteSuccessEvent) => void;
  /**
   * Stream the assistant's reply token-by-token (SSE) for a live typing effect.
   * Structured blocks (tables, documents) still arrive complete, never partial.
   * Defaults to true; the widget automatically falls back to the non-streaming
   * endpoint if the stream fails to start.
   */
  streaming?: boolean;
  /**
   * File-upload behaviour. Only text formats are ever accepted (the model
   * cannot read images). Defaults: enabled, 5 MB max, `.txt/.md/.csv/.tsv/.docx`.
   */
  fileUpload?: {
    /** Set false to hide the attach button and disable drag-and-drop. Default true. */
    enabled?: boolean;
    /** Max size per file in MB. Default 5. */
    maxSizeMb?: number;
    /** Accepted file extensions (with leading dot). Overrides the default text set. */
    accept?: string[];
  };
  /** Widget appearance tweaks. All styling comes from the host's UI-kit theme tokens. */
  appearance?: {
    /** Floating button position. Default: "bottom-right". */
    position?: "bottom-right" | "bottom-left";
    /** Desktop popup panel size. Defaults: 400 x 640. */
    panelWidth?: number;
    panelHeight?: number;
    /** Hide the floating button (render the panel through your own trigger). */
    hideLauncher?: boolean;
    /**
     * `classic` (default) is the compact assistant every dashboard has had.
     * `persona` is a conversation with a person: the agent's portrait and name at
     * the top, its replies on cards, the user's in ink, a single-choice question as
     * reply chips and a set of questions as option chips. Pair it with {@link AgentConfig.persona}.
     */
    look?: "classic" | "persona";
  };
  /** The agent's portrait for the `persona` look. */
  persona?: AgentPersona;
  /** Open/close behaviour of the (uncontrolled) widget. */
  behavior?: {
    /**
     * Whether the widget starts open on first load. Default: false (closed).
     * Overridden by a persisted state when {@link persistOpenState} is on and
     * the user has previously opened/closed the widget.
     */
    initialOpen?: boolean;
    /**
     * Remember the user's last open/closed choice in localStorage and restore
     * it on reload. Default: false. When on, the persisted value takes priority
     * over {@link initialOpen} — so once the user closes an auto-opened widget
     * and reloads, it stays closed.
     */
    persistOpenState?: boolean;
    /**
     * When the widget auto-opens (initial/persisted open), load the user's most
     * recent conversation first. Default: true. The widget always loads the last
     * conversation into the chat on mount regardless, so opening shows history.
     */
    openLastConversation?: boolean;
  };
  /**
   * Collaborative (public/private) conversations. The backend `config.context`
   * and per-conversation visibility remain authoritative; these are display hints.
   */
  collaboration?: {
    /** Show the visibility toggle + collaboration UI. Default: follow the backend. */
    enabled?: boolean;
    /** This dashboard's public scope: host → "event", sponsor → "team". */
    scope?: "event" | "team";
    /** The @-handle that addresses the agent in a public chat. Default "agent". */
    agentHandle?: string;
    /**
     * For an **event**-scoped dashboard (host), the id of the event a new public
     * conversation should be shared with — usually the event currently in view.
     * Required to make a conversation public when `scope` is "event"; unused for
     * "team" scope (a sponsor's team is resolved from the user).
     */
    getEventId?: () => string | null | undefined;
    /**
     * List the events the caller can scope a public conversation to (host only).
     * Used to offer an event picker when the conversation's event can't be
     * inferred and the host organizes more than one. Wire to the host
     * "my events" API (`GET /organizer/events/`). Omit for sponsor (team) scope.
     */
    listEvents?: () => Promise<{ id: string; title: string }[]>;
    /**
     * How often (ms) to check for @-mentions of the user, which drive the in-app
     * notification. Default 20000; set 0 to switch the check off entirely.
     */
    mentionPollMs?: number;
  };
  /**
   * Realtime updates over WebSocket for public conversations. Default: enabled.
   * The socket auto-reconnects and replays missed messages by `seq`.
   */
  realtime?: {
    /** Set false to disable the WebSocket entirely (polling/refresh only). */
    enabled?: boolean;
    /**
     * Override the WebSocket base URL. Defaults to `apiBaseUrl` with its scheme
     * swapped to `ws`/`wss`.
     */
    baseUrl?: string;
  };
}
