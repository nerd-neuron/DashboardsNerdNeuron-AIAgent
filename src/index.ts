// Country Club Agent Mode — embeddable AI agent widget.
// Built exclusively on @cntyclub/ui-react; all theming comes from the host
// app's design tokens (light/dark follows the dashboard automatically).

export { AgentApiClient, AgentApiError } from "./api-client";
export { AgentPanel, type AgentPanelProps } from "./components/agent-panel";
export { AgentWidget, type AgentWidgetProps } from "./components/agent-widget";
export { MessageItem } from "./components/message-item";
export { ToolApprovalCard, type ToolApprovalCardProps } from "./components/tool-approval-card";
export { defineAgentConfig } from "./config";
export type {
  AgentConfig,
  AgentMessage,
  AgentPageMapping,
  AgentPublicConfig,
  ChatResponse,
  ConversationSummary,
  MessageBlock,
  PendingApproval,
  TableBlock,
  ToolCallInfo,
} from "./types";
export {
  useAgentChat,
  type AgentChatActions,
  type AgentChatState,
} from "./use-agent-chat";
