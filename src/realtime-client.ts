import type { AgentConfig, AgentRealtimeEvent } from "./types";

export type RealtimeStatus = "connecting" | "open" | "closed";

interface RealtimeHandlers {
  onEvent: (event: AgentRealtimeEvent) => void;
  onStatus?: (status: RealtimeStatus) => void;
}

/**
 * WebSocket client for one collaborative conversation
 * (`ws/agent-mode/conversations/<id>/`).
 *
 * Auth mirrors the HTTP surface: the JWT rides as `?token=` and the agent as
 * `?client_id=`. On every (re)connect the client sends `{action:"sync"}` with the
 * highest `seq` it has seen so the server replays anything missed — the socket is
 * never trusted to be gap-free. Reconnects use capped exponential backoff. All of
 * this is best-effort: if the socket never opens, the widget still works over HTTP
 * and the meter/history stay correct on the next fetch.
 */
export class AgentRealtimeClient {
  private config: AgentConfig;
  private conversationId: string;
  private handlers: RealtimeHandlers;
  private socket: WebSocket | null = null;
  private lastSeq = 0;
  private closed = false;
  private retries = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config: AgentConfig, conversationId: string, handlers: RealtimeHandlers, lastSeq = 0) {
    this.config = config;
    this.conversationId = conversationId;
    this.handlers = handlers;
    this.lastSeq = lastSeq;
  }

  async connect(): Promise<void> {
    if (this.closed || typeof WebSocket === "undefined") return;
    const url = await this.buildUrl();
    if (!url) return;
    this.handlers.onStatus?.("connecting");
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      this.retries = 0;
      this.handlers.onStatus?.("open");
      // Close any gap accumulated while disconnected.
      this.send({ action: "sync", last_seq: this.lastSeq });
    };
    socket.onmessage = (raw) => {
      let event: AgentRealtimeEvent;
      try {
        event = JSON.parse(raw.data) as AgentRealtimeEvent;
      } catch {
        return;
      }
      this.trackSeq(event);
      this.handlers.onEvent(event);
    };
    socket.onclose = () => {
      this.handlers.onStatus?.("closed");
      if (!this.closed) this.scheduleReconnect();
    };
    socket.onerror = () => {
      // Let onclose drive reconnection.
      try {
        socket.close();
      } catch {
        /* noop */
      }
    };
  }

  /** Advance the local high-water mark so a reconnect replays only the true gap. */
  private trackSeq(event: AgentRealtimeEvent): void {
    if (event.type === "sync") {
      if (typeof event.last_seq === "number") this.lastSeq = Math.max(this.lastSeq, event.last_seq);
    } else if (event.type === "message" || event.type === "message_edited") {
      const seq = event.message?.seq;
      if (typeof seq === "number") this.lastSeq = Math.max(this.lastSeq, seq);
    }
  }

  setLastSeq(seq: number): void {
    if (seq > this.lastSeq) this.lastSeq = seq;
  }

  sendTyping(isTyping: boolean): void {
    this.send({ action: "typing", is_typing: isTyping });
  }

  markRead(seq: number): void {
    this.setLastSeq(seq);
    this.send({ action: "read", seq });
  }

  requestSync(): void {
    this.send({ action: "sync", last_seq: this.lastSeq });
  }

  close(): void {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        /* noop */
      }
      this.socket = null;
    }
  }

  private send(payload: Record<string, unknown>): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify(payload));
      } catch {
        /* noop */
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
    this.retries += 1;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(this.retries, 5));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  private async buildUrl(): Promise<string | null> {
    const token = await this.config.getAccessToken();
    if (!token) return null;
    const base = (this.config.realtime?.baseUrl ?? this.config.apiBaseUrl)
      .replace(/\/$/, "")
      .replace(/^http/, "ws");
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      token,
      last_seq: String(this.lastSeq),
    });
    return `${base}/ws/agent-mode/conversations/${this.conversationId}/?${params.toString()}`;
  }
}
