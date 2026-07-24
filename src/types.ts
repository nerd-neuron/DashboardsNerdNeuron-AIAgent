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

export type MessageBlock = TableBlock | DocumentBlock | TasksBlock;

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
  /**
   * Client-only (never on the wire): stable render key carried over when an
   * optimistic/streaming placeholder is swapped for its persisted server
   * message. Keying the bubble on this keeps its DOM node alive across the id
   * change, so the swap doesn't remount the bubble and replay its entry
   * animation (a visible blink).
   */
  client_key?: string;
}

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
  | { type: "error"; message: string }
  | { type: "done"; conversation_id?: string; pending_approvals?: PendingApproval[] };

export type ConversationSummary = Required<AgentModeSchemas["ConversationList"]>;

export type AgentPublicConfig = AgentModeSchemas["AgentPublicConfig"];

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
  };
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
}
