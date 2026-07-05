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

export type MessageBlock = TableBlock;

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
}

export type PendingApproval = AgentModeSchemas["PendingApproval"];

export type ConversationSummary = Required<AgentModeSchemas["ConversationList"]>;

export type AgentPublicConfig = AgentModeSchemas["AgentPublicConfig"];

/** Response of the chat and approval-resolve endpoints. */
export interface ChatResponse extends Omit<AgentModeSchemas["AgentChatResponse"], "messages"> {
  messages?: AgentMessage[];
}

export type ChatRequest = AgentModeSchemas["ChatRequestRequest"];
export type ApprovalRequest = AgentModeSchemas["ApprovalRequestRequest"];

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
  /** Navigate the host app (e.g. Next router push). Enables page-follow in popup mode. */
  navigate?: (path: string) => void;
  /** Tool → page mappings used for page-follow navigation and hints. */
  pages?: AgentPageMapping[];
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
}
