import type {
  AgentConfig,
  AgentPublicConfig,
  AgentStreamEvent,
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

  /** Upload a recorded voice clip and get back the transcribed text. */
  transcribe(audio: Blob): Promise<{ text: string }> {
    const type = audio.type || "audio/webm";
    const ext = type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
    const form = new FormData();
    form.append("client_id", this.config.clientId);
    form.append("audio", audio, `recording.${ext}`);
    return this.request<{ text: string }>("/agent-mode/transcribe/", {
      body: form,
      method: "POST",
    });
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

  // ------------------------------------------------------------- streaming

  /** POST a chat turn and yield parsed SSE events as they stream in. */
  async streamMessage(
    message: string,
    conversationId: string | null | undefined,
    files: File[] | undefined,
    onEvent: (event: AgentStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    let body: BodyInit;
    const headers = await this.streamHeaders();
    if (files && files.length > 0) {
      const form = new FormData();
      form.append("client_id", this.config.clientId);
      form.append("message", message);
      if (conversationId) form.append("conversation_id", conversationId);
      for (const file of files) form.append("files", file, file.name);
      body = form; // browser sets multipart Content-Type
    } else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify({
        client_id: this.config.clientId,
        conversation_id: conversationId ?? null,
        message,
      });
    }
    await this.consumeStream("/agent-mode/chat/stream/", { body, headers, signal }, onEvent);
  }

  /** POST an approval decision and yield the continued reply as SSE events. */
  async streamResolveApproval(
    callId: string,
    approve: boolean,
    onEvent: (event: AgentStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const headers = await this.streamHeaders();
    headers["Content-Type"] = "application/json";
    await this.consumeStream(
      `/agent-mode/approvals/${callId}/resolve/stream/`,
      {
        body: JSON.stringify({ approve, client_id: this.config.clientId }),
        headers,
        signal,
      },
      onEvent,
    );
  }

  private async streamHeaders(): Promise<Record<string, string>> {
    const token = await this.config.getAccessToken();
    if (!token) {
      throw new AgentApiError("You need to be signed in to use the assistant.", 401);
    }
    return {
      // Include application/json so DRF content-negotiation always finds a match.
      Accept: "text/event-stream, application/json",
      Authorization: `Bearer ${token}`,
      "X-Agent-Client-Id": this.config.clientId,
    };
  }

  private async consumeStream(
    path: string,
    init: { body: BodyInit; headers: Record<string, string>; signal?: AbortSignal },
    onEvent: (event: AgentStreamEvent) => void,
  ): Promise<void> {
    const base = this.config.apiBaseUrl.replace(/\/$/, "");
    const separator = path.includes("?") ? "&" : "?";
    const url = `${base}${path}${separator}client_id=${encodeURIComponent(this.config.clientId)}`;

    const response = await fetch(url, {
      body: init.body,
      headers: init.headers,
      method: "POST",
      signal: init.signal,
    });

    if (!response.ok || !response.body) {
      let detail = `Request failed (${response.status})`;
      try {
        const payload = (await response.json()) as Record<string, unknown>;
        detail = (payload.detail as string) || (payload.message as string) || detail;
      } catch {
        // non-JSON / empty body
      }
      throw new AgentApiError(detail, response.status || 0);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    // SSE frames are separated by a blank line; each `data:` line holds JSON.
    const flushFrame = (frame: string) => {
      const dataLines = frame
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart());
      if (dataLines.length === 0) return;
      const raw = dataLines.join("\n");
      try {
        onEvent(JSON.parse(raw) as AgentStreamEvent);
      } catch {
        // Ignore comment/keepalive frames (e.g. ": open") and malformed lines.
      }
    };

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        flushFrame(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
      }
    }
    if (buffer.trim()) flushFrame(buffer);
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
