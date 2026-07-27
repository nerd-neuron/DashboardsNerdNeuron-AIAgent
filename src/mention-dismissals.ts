/**
 * "I've seen that one" — mentions the reader waved away.
 *
 * A mention stays unread server-side until the conversation is actually read,
 * so without this the same chip would pop back on the next poll (and on every
 * page load). Two things need to agree on it: the panel's toasts and the
 * launcher-side alerts, which are separate hook instances polling the same
 * endpoint. So dismissals live in one module — a shared in-memory set for the
 * live tab, mirrored to localStorage so a reload doesn't re-announce them.
 *
 * Entries expire (12h) and the list is capped: dismissing is "not now", not
 * "never", and an old mention that's still unread deserves to be seen again.
 */

const TTL_MS = 12 * 60 * 60 * 1000;
const MAX_ENTRIES = 200;

type Entry = { id: string; at: number };

const memory = new Map<string, Set<string>>();
const listeners = new Set<() => void>();

function storageKey(clientId: string): string {
  return `cc-agent-mentions-dismissed:${clientId}`;
}

function readStored(clientId: string): Entry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(clientId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (entry): entry is Entry =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as Entry).id === "string" &&
        typeof (entry as Entry).at === "number" &&
        now - (entry as Entry).at < TTL_MS,
    );
  } catch {
    return [];
  }
}

function writeStored(clientId: string, entries: Entry[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(clientId), JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    /* ignore storage errors — dismissal is best-effort */
  }
}

/** The ids this reader has waved away (live set for `clientId`). */
export function dismissedMentions(clientId: string): Set<string> {
  let set = memory.get(clientId);
  if (!set) {
    set = new Set(readStored(clientId).map((entry) => entry.id));
    memory.set(clientId, set);
  }
  return set;
}

export function isMentionDismissed(clientId: string, mentionId: string): boolean {
  return dismissedMentions(clientId).has(mentionId);
}

/** Wave one away everywhere: this tab's other instances, and the next reload. */
export function dismissMentionId(clientId: string, mentionId: string): void {
  const set = dismissedMentions(clientId);
  if (set.has(mentionId)) return;
  set.add(mentionId);
  writeStored(clientId, [...readStored(clientId), { at: Date.now(), id: mentionId }]);
  for (const listener of listeners) listener();
}

/** Subscribe to dismissals made by any instance in this tab. */
export function onMentionDismissed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
