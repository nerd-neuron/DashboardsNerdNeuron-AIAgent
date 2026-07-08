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

    // FormData bodies (file uploads) must not carry a manual Content-Type — the
    // browser sets the multipart boundary itself.
    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "X-Agent-Client-Id": this.config.clientId,
    };
    if (!isFormData) headers["Content-Type"] = "application/json";

    const response = await fetch(url, {
      body:
        options.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
      headers,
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

  sendMessage(
    message: string,
    conversationId?: string | null,
    files?: File[],
  ): Promise<ChatResponse> {
    if (files && files.length > 0) {
      const form = new FormData();
      form.append("client_id", this.config.clientId);
      form.append("message", message);
      if (conversationId) form.append("conversation_id", conversationId);
      for (const file of files) form.append("files", file, file.name);
      return this.request<ChatResponse>("/agent-mode/chat/", { body: form, method: "POST" });
    }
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
