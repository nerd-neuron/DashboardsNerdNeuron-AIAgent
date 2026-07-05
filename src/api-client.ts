import type {
  AgentConfig,
  AgentPublicConfig,
  ChatResponse,
  ConversationSummary,
} from "./types";

export class AgentApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AgentApiError";
    this.status = status;
  }
}

/**
 * Thin fetch client for the Country Club Agent Mode API.
 *
 * Every request carries the agent client_id (query param — also used by the
 * backend's per-agent CORS middleware, including on preflights) and the
 * logged-in user's bearer token.
 */
export class AgentApiClient {
  private config: AgentConfig;

  constructor(config: AgentConfig) {
    this.config = config;
  }

  private async request<T>(
    path: string,
    options: { method?: string; body?: unknown } = {},
  ): Promise<T> {
    const token = await this.config.getAccessToken();
    if (!token) {
      throw new AgentApiError("You need to be signed in to use the assistant.", 401);
    }

    const base = this.config.apiBaseUrl.replace(/\/$/, "");
    const separator = path.includes("?") ? "&" : "?";
    const url = `${base}${path}${separator}client_id=${encodeURIComponent(this.config.clientId)}`;

    const response = await fetch(url, {
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Agent-Client-Id": this.config.clientId,
      },
      method: options.method ?? "GET",
    });

    if (response.status === 204) return undefined as T;

    let payload: Record<string, unknown> = {};
    try {
      payload = (await response.json()) as Record<string, unknown>;
    } catch {
      // Non-JSON error body — fall through to the status check.
    }

    if (!response.ok) {
      const detail =
        (payload.detail as string) ||
        (payload.message as string) ||
        `Request failed (${response.status})`;
      throw new AgentApiError(detail, response.status);
    }
    return payload as T;
  }

  getConfig(): Promise<AgentPublicConfig> {
    return this.request<AgentPublicConfig>("/agent-mode/config/");
  }

  sendMessage(message: string, conversationId?: string | null): Promise<ChatResponse> {
    return this.request<ChatResponse>("/agent-mode/chat/", {
      body: {
        client_id: this.config.clientId,
        conversation_id: conversationId ?? null,
        message,
      },
      method: "POST",
    });
  }

  resolveApproval(callId: string, approve: boolean): Promise<ChatResponse> {
    return this.request<ChatResponse>(`/agent-mode/approvals/${callId}/resolve/`, {
      body: { approve, client_id: this.config.clientId },
      method: "POST",
    });
  }

  listConversations(): Promise<{ conversations: ConversationSummary[] }> {
    return this.request("/agent-mode/conversations/");
  }

  getConversation(conversationId: string): Promise<{
    conversation: ConversationSummary;
    messages: ChatResponse["messages"];
    pending_approvals: ChatResponse["pending_approvals"];
  }> {
    return this.request(`/agent-mode/conversations/${conversationId}/`);
  }

  deleteConversation(conversationId: string): Promise<void> {
    return this.request(`/agent-mode/conversations/${conversationId}/`, {
      method: "DELETE",
    });
  }
}
