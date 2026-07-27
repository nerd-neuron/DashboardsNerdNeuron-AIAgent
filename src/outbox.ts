"use client";

/**
 * The pending-send outbox (design §10).
 *
 * A message is written here *before* it is posted and cleared once the server
 * has it. If the page reloads in between — the user hit refresh while the agent
 * was still answering, or the request never left the browser — the widget finds
 * the entry on boot and posts it again with its **original idempotency key**.
 * That single key covers both halves of the problem:
 *
 * - the message never arrived → it is sent now, for real;
 * - it did arrive → the backend recognises the key and replays that turn
 *   (finishing it if the answer was cut off), so the reply the user was waiting
 *   for still shows up instead of being lost with the tab.
 *
 * Attachments can't be serialized to storage, so a files-only send is not
 * queued; a message with both text and files is queued as its text.
 */

/** Entries older than this are abandoned rather than resent out of nowhere. */
const TTL_MS = 15 * 60 * 1000;

export interface OutboxEntry {
  /** Conversation the message belongs to; null when it would start a new one. */
  conversationId: string | null;
  text: string;
  idempotencyKey: string;
  replyToId?: string | null;
  threadRootId?: string | null;
  mentionUserIds?: string[];
  /** Names of files that rode along (not resendable — recorded for diagnostics). */
  fileNames?: string[];
  createdAt: number;
}

function storageKey(clientId: string): string {
  return `cc-agent-outbox:${clientId}`;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // privacy mode / blocked storage
  }
}

/** The queued send, or null when there is none (or it went stale). */
export function readOutbox(clientId: string): OutboxEntry | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(storageKey(clientId));
    if (!raw) return null;
    const entry = JSON.parse(raw) as OutboxEntry;
    if (!entry?.idempotencyKey || !entry.text) return null;
    if (Date.now() - (entry.createdAt ?? 0) > TTL_MS) {
      store.removeItem(storageKey(clientId));
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

export function writeOutbox(clientId: string, entry: OutboxEntry): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(storageKey(clientId), JSON.stringify(entry));
  } catch {
    /* quota / blocked — the send still proceeds, it just won't survive a reload */
  }
}

/** Update the queued send in place (e.g. stamp the conversation id the server
 *  just created), leaving its idempotency key alone. */
export function patchOutbox(clientId: string, patch: Partial<OutboxEntry>): void {
  const entry = readOutbox(clientId);
  if (!entry) return;
  writeOutbox(clientId, { ...entry, ...patch });
}

/** Drop the queued send. With `idempotencyKey`, only if it's still that entry —
 *  so a slow request finishing late never clears a newer message. */
export function clearOutbox(clientId: string, idempotencyKey?: string): void {
  const store = storage();
  if (!store) return;
  if (idempotencyKey) {
    const entry = readOutbox(clientId);
    if (entry && entry.idempotencyKey !== idempotencyKey) return;
  }
  try {
    store.removeItem(storageKey(clientId));
  } catch {
    /* ignore */
  }
}
