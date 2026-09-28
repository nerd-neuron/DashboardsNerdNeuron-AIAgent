// Country Club Agent Mode — embeddable AI agent widget.
// Built exclusively on @momentumworld/ui-react; all theming comes from the host
// app's design tokens (light/dark follows the dashboard automatically).

export { AgentApiClient, AgentApiError } from "./api-client";
export { AgentApiProvider, useAgentApi } from "./api-context";
export { normalizeGrid, parseCsv, toCsv } from "./csv";
export { humanizeLabel } from "./label";
export { AgentLookContext, type AgentLook, useAgentLook } from "./look-context";
export { AgentRealtimeClient, type RealtimeStatus } from "./realtime-client";
export { AgentComposer, type AgentComposerProps } from "./components/agent-composer";
export { AgentImageLightbox, type AgentImageLightboxProps } from "./components/agent-image-lightbox";
export { AgentMentionAlerts, type AgentMentionAlertsProps } from "./components/agent-mention-alerts";
export { AgentPanel, type AgentPanelProps } from "./components/agent-panel";
export {
  AgentQuestionCard,
  type AgentQuestionCardProps,
  formatQuestionAnswers,
} from "./components/agent-question-card";
export {
  AgentQuestionChips,
  type AgentQuestionChipsProps,
  isReplyQuestion,
} from "./components/agent-question-chips";
export { AgentSpotlightCard, type AgentSpotlightCardProps } from "./components/agent-spotlight-card";
export { PersonaMedia, type PersonaMediaProps } from "./components/persona-avatar";
export { PersonaEmptyState, type PersonaEmptyStateProps } from "./components/persona-empty-state";
export { PersonaHeader, type PersonaHeaderProps } from "./components/persona-header";
export { ReplyChips, type ReplyChipsProps } from "./components/reply-chips";
export { WelcomeCard, type WelcomeCardProps } from "./components/welcome-card";
export {
  AgentVisibilityControl,
  type AgentVisibilityControlProps,
} from "./components/agent-visibility-control";
export { AgentVoiceRecorder, type AgentVoiceRecorderProps } from "./components/agent-voice-recorder";
export { AgentWidget, type AgentWidgetProps } from "./components/agent-widget";
export { ChatScroller, type ChatScrollerProps } from "./components/chat-scroller";
export { CopyButton, type CopyButtonProps } from "./components/copy-button";
export { DocumentCard } from "./components/document-card";
export { FilesTab, type FilesTabProps } from "./components/files-tab";
export { MentionChip, MentionToasts } from "./components/mention-toast";
export { ReactionPicker, ReactionPills, ReactionsDialog, ReadReceipts } from "./components/message-reactions";
export { MessageItem, type MessageItemProps, type ReplyReference } from "./components/message-item";
export { SearchView, type SearchViewProps } from "./components/search-view";
export { TaskChecklist } from "./components/task-checklist";
export { ThinkingIndicator, type ThinkingIndicatorProps } from "./components/thinking-indicator";
export {
  type AnswerQuestions,
  type ReplaySpotlight,
  ToolActivityGroup,
  type ToolActivityGroupProps,
} from "./components/tool-activity-group";
export { ToolApprovalCard, type ToolApprovalCardProps } from "./components/tool-approval-card";
export { defineAgentConfig } from "./config";
export {
  type AgentDeepLink,
  buildAgentDeepLink,
  readAgentDeepLink,
  stripAgentDeepLink,
  writeAgentDeepLink,
} from "./deep-link";
export {
  acceptAttribute,
  acceptedExtensions,
  attachmentsEnabled,
  DEFAULT_ACCEPT,
  fileUploadEnabled,
  formatBytes,
  IMAGE_ACCEPT,
  isImageFile,
  type MediaCapabilities,
  textExtensions,
  validateFile,
} from "./file-support";
export { groupMessages, type RenderItem, type ToolStep } from "./message-group";
export { dayKey, formatDayLabel, formatDayTime, messageClock } from "./message-time";
export {
  deriveDetails,
  humanizeToolName,
  resolveToolPresentation,
  type ResolvedToolPresentation,
} from "./tool-presentation";
export {
  AGENT_MENTION_ID,
  type MentionItem,
  mentionInitials,
} from "./mention";
export { REACTION_EMOJI, type MessageReaction, type ReactionEmoji } from "./types";
export { useAgentMentions, type AgentMentionsState, type UseAgentMentionsOptions } from "./use-agent-mentions";
export { useAlwaysApprove, type AlwaysApproveStore } from "./use-always-approve";
export { useComposerDraft, type ComposerDraft } from "./use-composer-draft";
export { useSmoothText } from "./use-smooth-text";
export type {
  AgentConfig,
  AgentContextConfig,
  AgentDocument,
  AgentMessage,
  AgentModeSchemas,
  AgentPageContext,
  AgentPageMapping,
  AgentOpening,
  AgentPersona,
  AgentQuestion,
  AgentWelcomeCard,
  AgentPublicConfig,
  AgentRealtimeEvent,
  AgentStreamEvent,
  ApprovalRequest,
  AttachmentInfo,
  ChatRequest,
  ChatResponse,
  CollabConversationSummary,
  ContextItem,
  ContextMeterData,
  ConversationFile,
  ConversationMyState,
  ConversationParticipant,
  ConversationScopeType,
  ConversationSummary,
  ConversationVisibility,
  DescribeToolCall,
  DiscordConversationInfo,
  DocumentBlock,
  DocumentFormat,
  DocumentVersion,
  MentionableUser,
  MentionNotification,
  MessageBlock,
  MessageSender,
  ParticipantRole,
  PendingApproval,
  QuestionAnswer,
  QuestionAnswers,
  QuestionOption,
  QuestionsBlock,
  SearchResult,
  SendOptions,
  SpotlightBlock,
  SpotlightStep,
  TableBlock,
  TaskItem,
  TasksBlock,
  TaskStatus,
  ToolCallDescription,
  ToolCallDetail,
  ToolCallInfo,
  WriteSuccessEvent,
} from "./types";
// Full OpenAPI surface (paths/operations/components) for advanced consumers.
export type {
  components as AgentModeComponents,
  operations as AgentModeOperations,
  paths as AgentModePaths,
} from "./api/schema";
export {
  useAgentChat,
  type AgentChatActions,
  type AgentChatState,
  type CurrentConversation,
  type VisibilityResult,
} from "./use-agent-chat";
