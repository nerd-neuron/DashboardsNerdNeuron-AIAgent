/**
 * Links that point at one conversation (optionally one message inside it).
 *
 * The same two query params are written by the panel's copy-link action, by the
 * backend's mention emails, and by the launcher-side mention alerts — and read
 * once by the widget on mount. Keeping them in one module is what lets a host
 * app hand a mention to a widget that isn't mounted yet: write the link, open
 * the widget, and its bootstrap follows it.
 */

export const DEEP_LINK_CONVERSATION = "ccAgentConversation";
export const DEEP_LINK_MESSAGE = "ccAgentMessage";

export interface AgentDeepLink {
  conversationId: string;
  /** Present when the link points at a specific message by id. */
  messageId?: string;
  /** Present when it points at one by sequence number (stable across edits). */
  seq?: number;
}

/** Read `?ccAgentConversation=…&ccAgentMessage=…` off the current URL. */
export function readAgentDeepLink(): AgentDeepLink | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const conversationId = params.get(DEEP_LINK_CONVERSATION);
  if (!conversationId) return null;
  const anchor = params.get(DEEP_LINK_MESSAGE);
  if (anchor && /^\d+$/.test(anchor)) return { conversationId, seq: Number(anchor) };
  return { conversationId, messageId: anchor ?? undefined };
}

/** Absolute URL for the current page, pointing at a conversation/message. */
export function buildAgentDeepLink(
  conversationId: string | null,
  anchor?: { messageId?: string | null; seq?: number | null },
): string | null {
  if (typeof window === "undefined" || !conversationId) return null;
  const url = new URL(window.location.href);
  url.searchParams.set(DEEP_LINK_CONVERSATION, conversationId);
  const target = anchor?.seq != null ? String(anchor.seq) : (anchor?.messageId ?? null);
  if (target) url.searchParams.set(DEEP_LINK_MESSAGE, target);
  else url.searchParams.delete(DEEP_LINK_MESSAGE);
  return url.toString();
}

/**
 * Put the link in the address bar without navigating.
 *
 * Used right before a host app mounts/opens its agent: dashboards mount the
 * panel only while it's open, so this is the handoff — the widget reads the
 * params in its bootstrap and lands on the message.
 */
export function writeAgentDeepLink(
  conversationId: string,
  anchor?: { messageId?: string | null; seq?: number | null },
): void {
  if (typeof window === "undefined" || !window.history?.replaceState) return;
  const href = buildAgentDeepLink(conversationId, anchor);
  if (href) window.history.replaceState(window.history.state, "", href);
}

/** Drop the params once followed, so a refresh doesn't yank the reader back. */
export function stripAgentDeepLink(): void {
  if (typeof window === "undefined" || !window.history?.replaceState) return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has(DEEP_LINK_CONVERSATION)) return;
  url.searchParams.delete(DEEP_LINK_CONVERSATION);
  url.searchParams.delete(DEEP_LINK_MESSAGE);
  window.history.replaceState(window.history.state, "", url.toString());
}
