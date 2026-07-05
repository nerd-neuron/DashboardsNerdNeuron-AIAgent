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

export interface AgentMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  created_at: string;
  blocks?: MessageBlock[];
  tool_calls?: ToolCallInfo[];
  tool_name?: string;
  tool_call_id?: string;
}

export interface PendingApproval {
  id: string;
  tool_name: string;
  arguments: Record<string, unknown>;
  created_at: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface AgentPublicConfig {
  name: string;
  description: string;
  has_mcp: boolean;
  is_public: boolean;
}

export interface ChatResponse {
  status: "success" | "error";
  message?: string;
  conversation_id?: string;
  messages?: AgentMessage[];
  pending_approvals?: PendingApproval[];
}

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
