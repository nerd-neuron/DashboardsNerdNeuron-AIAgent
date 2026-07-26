// Pure helpers for the composer's @-mention autocomplete (design §5). Kept
// framework-free so the caret/token logic is easy to reason about and reuse.

/** A mentionable target shown in the @ picker. */
export interface MentionItem {
  /** User id, sent in mention_user_ids. The agent uses AGENT_MENTION_ID (never sent). */
  id: string;
  /** Display name shown in the picker. */
  name: string;
  avatarUrl?: string | null;
  /** The agent itself — inserts its handle and triggers a reply instead of a user mention. */
  isAgent?: boolean;
  /** Literal token inserted after '@' (overrides name) — e.g. the agent handle. */
  token?: string;
}

/** Sentinel id for the agent entry; never included in mention_user_ids. */
export const AGENT_MENTION_ID = "__agent__";

/** The token inserted after '@' for a mention (agent handle, or the display name). */
export function mentionToken(item: MentionItem): string {
  return item.token ?? item.name;
}

export interface ActiveMention {
  /** Query text after the '@' (empty right after typing '@'). */
  query: string;
  /** Index of the '@' within the value. */
  at: number;
}

/**
 * Detect an in-progress @-mention immediately before the caret: an '@' that
 * starts the text or follows whitespace, then letters/digits/._- and no spaces.
 * Returns null when the caret isn't inside a mention token.
 */
export function findActiveMention(value: string, caret: number): ActiveMention | null {
  const before = value.slice(0, Math.max(0, caret));
  const match = before.match(/(?:^|\s)@([\p{L}\p{N}._-]*)$/u);
  if (!match) return null;
  const query = match[1] ?? "";
  return { at: caret - query.length - 1, query };
}

/** Filter mentionables by the active query (case-insensitive substring; agent always shown). */
export function filterMentions(items: MentionItem[], query: string): MentionItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => item.isAgent || item.name.toLowerCase().includes(q));
}

/** Replace the active @query with the mention token, returning the new text + caret. */
export function applyMention(
  value: string,
  active: ActiveMention,
  caret: number,
  item: MentionItem,
): { text: string; caret: number } {
  const token = `@${mentionToken(item)} `;
  const text = value.slice(0, active.at) + token + value.slice(caret);
  return { caret: active.at + token.length, text };
}

/**
 * Resolve which picked human mentions still appear in the final text, returning
 * their user ids (deduped; agent excluded). Dropping ones whose token was
 * deleted keeps mention_user_ids honest.
 */
export function resolveMentionIds(text: string, picked: Map<string, MentionItem>): string[] {
  const ids = new Set<string>();
  for (const [id, item] of picked) {
    if (item.isAgent || id === AGENT_MENTION_ID) continue;
    if (text.includes(`@${mentionToken(item)}`)) ids.add(id);
  }
  return Array.from(ids);
}

/** Two-letter initials for an avatar fallback. */
export function mentionInitials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}
