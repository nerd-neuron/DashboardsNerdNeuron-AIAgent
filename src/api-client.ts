import type {
  AgentConfig,
  AgentDocument as AgentDocumentInfo,
  AgentMessage,
  AgentPublicConfig,
  AgentStreamEvent,
  ChatResponse,
  CollabConversationSummary,
  ContextItem,
  ContextMeterData,
  ConversationFile,
  ConversationMyState,
  ConversationParticipant,
  ConversationSummary,
  DocumentVersion,
  MentionableUser,
  MentionNotification,
  MessageReaction,
  PendingApproval,
  SearchResult,
  SendOptions,
} from "./types";

/** Extra fields the collaboration-aware chat request accepts. */
function collabBody(options?: SendOptions): Record<string, unknown> {
  if (!options) return {};
  const body: Record<string, unknown> = {};
  if (options.idempotencyKey) body.idempotency_key = options.idempotencyKey;
  if (options.replyToId) body.reply_to_id = options.replyToId;
  if (options.threadRootId) body.thread_root_id = options.threadRootId;
  if (options.mentionUserIds?.length) body.mention_user_ids = options.mentionUserIds;
  if (options.answersFor) {
    body.question_answers = {
      answers: options.answersFor.answers,
      message_id: options.answersFor.messageId,
      request_id: options.answersFor.requestId,
    };
  }
  return body;
}

/** Mirror the collab fields onto a multipart form (file uploads). */
function appendCollab(form: FormData, options?: SendOptions): void {
  if (!options) return;
  if (options.idempotencyKey) form.append("idempotency_key", options.idempotencyKey);
  if (options.replyToId) form.append("reply_to_id", options.replyToId);
  if (options.threadRootId) form.append("thread_root_id", options.threadRootId);
  for (const id of options.mentionUserIds ?? []) form.append("mention_user_ids", id);
  if (options.answersFor) {
    // Multipart parts are text, so nested payloads travel as JSON (the backend's
    // chat serializer accepts either shape).
    form.append(
      "question_answers",
      JSON.stringify({
        answers: options.answersFor.answers,
        message_id: options.answersFor.messageId,
        request_id: options.answersFor.requestId,
      }),
    );
  }
}

/**
 * The dashboard's own contribution to the turn: its operating guide, and what the
 * user has open right now. Read fresh per send — the point of the page context is
 * that it follows the user around the app.
 */
function dashboardBody(config: AgentConfig): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const instructions =
    typeof config.instructions === "function" ? config.instructions() : config.instructions;
  if (instructions && instructions.trim()) body.client_instructions = instructions.trim();
  try {
    const pageContext = config.getPageContext?.();
    if (pageContext && Object.keys(pageContext).length > 0) body.page_context = pageContext;
  } catch {
    // A throwing page-context hook must never block the message being sent.
  }
  return body;
}

/** Mirror the dashboard fields onto a multipart form (file uploads). */
function appendDashboard(form: FormData, config: AgentConfig): void {
  const body = dashboardBody(config);
  if (typeof body.client_instructions === "string") {
    form.append("client_instructions", body.client_instructions);
  }
  if (body.page_context) form.append("page_context", JSON.stringify(body.page_context));
}

/**
 * Turn an error body into something a human can act on.
 *
 * DRF sends a *field* validation error as `{field: ["message", …]}` — no `detail`
 * and no `message` — so reading only those two keys reduced a precise complaint to
 * "Request failed (400)". That cost a real debugging session: the host dashboard's
 * operating guide had grown past the API's length limit for `client_instructions`,
 * every message 400'd, and nothing on screen said which field or why.
 */
function errorDetail(payload: Record<string, unknown>, status: number): string {
  const direct = (payload.detail as string) || (payload.message as string);
  if (typeof direct === "string" && direct.trim()) return direct;

  // Field errors: name the field, since "no more than 8000 characters" alone
  // does not say WHICH field is too long.
  const fields = Object.entries(payload)
    .map(([field, value]) => {
      const text = Array.isArray(value)
        ? value.filter((v) => typeof v === "string").join(" ")
        : typeof value === "string"
          ? value
          : "";
      return text.trim() ? `${field}: ${text.trim()}` : "";
    })
    .filter(Boolean);

  return fields.length ? fields.join("; ") : `Request failed (${status})`;
}

export class AgentApiError extends Error {
  status: number;
  /** The error body as sent, when there was one — some refusals carry a `code`
   *  the caller acts on (e.g. `multiple_events` when sharing is impossible). */
  payload?: Record<string, unknown>;

  constructor(message: string, status: number, payload?: Record<string, unknown>) {
    super(message);
    this.name = "AgentApiError";
    this.status = status;
    this.payload = payload;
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
      throw new AgentApiError(errorDetail(payload, response.status), response.status, payload);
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
    options?: SendOptions,
  ): Promise<ChatResponse> {
    if (files && files.length > 0) {
      const form = new FormData();
      form.append("client_id", this.config.clientId);
      form.append("message", message);
      if (conversationId) form.append("conversation_id", conversationId);
      for (const file of files) form.append("files", file, file.name);
      appendCollab(form, options);
      appendDashboard(form, this.config);
      return this.request<ChatResponse>("/agent-mode/chat/", { body: form, method: "POST" });
    }
    return this.request<ChatResponse>("/agent-mode/chat/", {
      body: {
        client_id: this.config.clientId,
        conversation_id: conversationId ?? null,
        message,
        ...collabBody(options),
        ...dashboardBody(this.config),
      },
      method: "POST",
    });
  }

  /**
   * Finish a turn that died with a reloaded tab. A no-op (`resumed: false`)
   * when nothing is owed, so it is safe to call whenever a conversation opens.
   */
  resumeTurn(conversationId: string): Promise<ChatResponse & { resumed?: boolean }> {
    return this.request(`/agent-mode/conversations/${conversationId}/resume/`, {
      body: { client_id: this.config.clientId, ...dashboardBody(this.config) },
      method: "POST",
    });
  }

  // -------------------------------------------------------------- documents

  getDocument(documentId: string): Promise<{ document: AgentDocumentInfo; content: string }> {
    return this.request(`/agent-mode/documents/${documentId}/`);
  }

  saveDocument(
    documentId: string,
    content: string,
    summary?: string,
  ): Promise<{ document: AgentDocumentInfo; content?: string; changed?: boolean; message?: string }> {
    return this.request(`/agent-mode/documents/${documentId}/`, {
      body: { client_id: this.config.clientId, content, summary },
      method: "PUT",
    });
  }

  listDocumentVersions(
    documentId: string,
  ): Promise<{ versions: DocumentVersion[]; current_version: number; can_edit: boolean }> {
    return this.request(`/agent-mode/documents/${documentId}/versions/`);
  }

  getDocumentVersion(documentId: string, version: number): Promise<{ version: number; content: string }> {
    return this.request(`/agent-mode/documents/${documentId}/versions/${version}/`);
  }

  restoreDocumentVersion(
    documentId: string,
    version: number,
  ): Promise<{ document: AgentDocumentInfo; content?: string; changed?: boolean }> {
    return this.request(`/agent-mode/documents/${documentId}/versions/${version}/restore/`, {
      body: { client_id: this.config.clientId },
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
    options?: SendOptions,
  ): Promise<void> {
    let body: BodyInit;
    const headers = await this.streamHeaders();
    if (files && files.length > 0) {
      const form = new FormData();
      form.append("client_id", this.config.clientId);
      form.append("message", message);
      if (conversationId) form.append("conversation_id", conversationId);
      for (const file of files) form.append("files", file, file.name);
      appendCollab(form, options);
      appendDashboard(form, this.config);
      body = form; // browser sets multipart Content-Type
    } else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify({
        client_id: this.config.clientId,
        conversation_id: conversationId ?? null,
        message,
        ...collabBody(options),
        ...dashboardBody(this.config),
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

  /** SSE variant of {@link resumeTurn} — the recovered answer streams in. */
  async streamResumeTurn(
    conversationId: string,
    onEvent: (event: AgentStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const headers = await this.streamHeaders();
    headers["Content-Type"] = "application/json";
    await this.consumeStream(
      `/agent-mode/conversations/${conversationId}/resume/stream/`,
      {
        body: JSON.stringify({ client_id: this.config.clientId, ...dashboardBody(this.config) }),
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
      let payload: Record<string, unknown> | undefined;
      try {
        payload = (await response.json()) as Record<string, unknown>;
        detail = errorDetail(payload, response.status);
      } catch {
        // non-JSON / empty body
      }
      throw new AgentApiError(detail, response.status || 0, payload);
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

  listConversations(): Promise<{
    conversations: CollabConversationSummary[];
    has_more?: boolean;
  }> {
    return this.request("/agent-mode/conversations/");
  }

  getConversation(
    conversationId: string,
    options?: { beforeSeq?: number; limit?: number },
  ): Promise<{
    conversation: CollabConversationSummary & {
      last_seq: number;
      can_toggle_visibility: boolean;
      can_go_private: boolean;
      scope_event_id?: string | null;
    };
    messages: AgentMessage[];
    has_more?: boolean;
    oldest_seq?: number | null;
    context_meter?: ContextMeterData;
    context_items?: ContextItem[];
    participants?: ConversationParticipant[];
    my_state?: ConversationMyState;
    /** Rolling summary of everything so far — a newcomer's catch-up (design §2). */
    catch_up_summary?: string | null;
    /** Events the caller worked on here (inferred from tool calls) — host scoping (§1). */
    inferred_event_ids?: string[];
    /** A turn here never produced its answer (a reload killed it mid-stream). */
    resumable?: boolean;
    pending_approvals: PendingApproval[];
  }> {
    const qs = new URLSearchParams();
    if (options?.beforeSeq != null) qs.set("before_seq", String(options.beforeSeq));
    if (options?.limit != null) qs.set("limit", String(options.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(`/agent-mode/conversations/${conversationId}/${suffix}`);
  }

  /** Soft-delete (creator/admin) or leave (member). Never a hard delete. */
  deleteConversation(conversationId: string): Promise<{ status: string; action?: string }> {
    return this.request(`/agent-mode/conversations/${conversationId}/`, {
      method: "DELETE",
    });
  }

  // ------------------------------------------------------------- collaboration

  setVisibility(
    conversationId: string,
    visibility: "private" | "public",
    scope?: { scopeType?: "event" | "team"; scopeEventId?: string },
  ): Promise<Record<string, unknown>> {
    return this.request(`/agent-mode/conversations/${conversationId}/visibility/`, {
      method: "POST",
      body: {
        client_id: this.config.clientId,
        visibility,
        scope_type: scope?.scopeType ?? "none",
        scope_event_id: scope?.scopeEventId,
      },
    });
  }

  listParticipants(conversationId: string): Promise<{ participants: ConversationParticipant[] }> {
    return this.request(`/agent-mode/conversations/${conversationId}/participants/`);
  }

  /** Everyone the caller may @-mention here: the conversation's whole audience
   *  (teammates / event organizers), not only those who have already posted. */
  listMentionables(conversationId: string): Promise<{ mentionables: MentionableUser[] }> {
    return this.request(`/agent-mode/conversations/${conversationId}/mentionables/`);
  }

  /** The caller's unread @-mentions across every conversation they can see. */
  listMentions(limit = 20): Promise<{ mentions: MentionNotification[] }> {
    return this.request(`/agent-mode/mentions/?limit=${limit}`);
  }

  /** Add or take back one emoji on a message (shared conversations only). */
  reactToMessage(
    conversationId: string,
    messageId: string,
    emoji: string,
  ): Promise<{ status?: string; message?: string; added?: boolean; reactions?: MessageReaction[] }> {
    return this.request(`/agent-mode/conversations/${conversationId}/messages/${messageId}/reactions/`, {
      body: { client_id: this.config.clientId, emoji },
      method: "POST",
    });
  }

  markRead(conversationId: string, seq: number): Promise<Record<string, unknown>> {
    return this.request(`/agent-mode/conversations/${conversationId}/read/`, {
      method: "POST",
      body: { client_id: this.config.clientId, seq },
    });
  }

  saveDraft(conversationId: string, text: string): Promise<Record<string, unknown>> {
    return this.request(`/agent-mode/conversations/${conversationId}/draft/`, {
      method: "POST",
      body: { client_id: this.config.clientId, text },
    });
  }

  setFlags(
    conversationId: string,
    flags: { muted?: boolean; pinned?: boolean; archived?: boolean },
  ): Promise<Record<string, unknown>> {
    return this.request(`/agent-mode/conversations/${conversationId}/flags/`, {
      method: "POST",
      body: { client_id: this.config.clientId, ...flags },
    });
  }

  listFiles(conversationId: string): Promise<{ files: ConversationFile[] }> {
    return this.request(`/agent-mode/conversations/${conversationId}/files/`);
  }

  summarize(conversationId: string): Promise<Record<string, unknown>> {
    return this.request(`/agent-mode/conversations/${conversationId}/summarize/`, {
      method: "POST",
      body: { client_id: this.config.clientId },
    });
  }

  listContext(conversationId: string): Promise<{
    context_items: ContextItem[];
    context_meter: ContextMeterData;
  }> {
    return this.request(`/agent-mode/conversations/${conversationId}/context/`);
  }

  pinContext(
    conversationId: string,
    item: { kind: ContextItem["kind"]; label: string; refType?: string; refId?: string },
  ): Promise<Record<string, unknown>> {
    return this.request(`/agent-mode/conversations/${conversationId}/context/`, {
      method: "POST",
      body: {
        client_id: this.config.clientId,
        kind: item.kind,
        label: item.label,
        ref_type: item.refType,
        ref_id: item.refId,
      },
    });
  }

  editMessage(
    conversationId: string,
    messageId: string,
    message: string,
  ): Promise<{ message_data?: AgentMessage }> {
    return this.request(`/agent-mode/conversations/${conversationId}/messages/${messageId}/`, {
      method: "PATCH",
      body: { client_id: this.config.clientId, message },
    });
  }

  deleteMessage(conversationId: string, messageId: string): Promise<Record<string, unknown>> {
    return this.request(`/agent-mode/conversations/${conversationId}/messages/${messageId}/`, {
      method: "DELETE",
    });
  }

  search(query: string, limit = 20): Promise<{ results: SearchResult[]; query: string }> {
    const qs = new URLSearchParams({ query, limit: String(limit) });
    return this.request(`/agent-mode/search/?${qs.toString()}`);
  }

  getToolTrust(): Promise<{ trusted_tools: string[] }> {
    return this.request("/agent-mode/tool-trust/");
  }

  setToolTrust(toolName: string, trusted: boolean): Promise<Record<string, unknown>> {
    return this.request("/agent-mode/tool-trust/", {
      method: "POST",
      body: { client_id: this.config.clientId, tool_name: toolName, trusted },
    });
  }
}
