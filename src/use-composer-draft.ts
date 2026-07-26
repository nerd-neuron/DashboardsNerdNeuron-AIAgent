"use client";

import * as React from "react";

const STORAGE_PREFIX = "cc-agent-draft:";

/** localStorage key for a client's draft in a given conversation ("new" before the first send). */
function storageKey(clientId: string, conversationId: string | null): string {
  return `${STORAGE_PREFIX}${clientId || "default"}:${conversationId ?? "new"}`;
}

function readDraft(clientId: string, conversationId: string | null): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(storageKey(clientId, conversationId)) ?? "";
  } catch {
    return "";
  }
}

function writeDraft(clientId: string, conversationId: string | null, text: string): void {
  if (typeof window === "undefined") return;
  try {
    const key = storageKey(clientId, conversationId);
    if (text) window.localStorage.setItem(key, text);
    else window.localStorage.removeItem(key);
  } catch {
    // Ignore quota / private-mode errors — the draft simply won't persist.
  }
}

export interface ComposerDraft {
  /** The current unsent composer text. */
  draft: string;
  /** Update the draft and persist it locally. Wire to the composer's onChange. */
  setDraft: (text: string) => void;
  /** Clear the draft everywhere. Call after a successful send. */
  clearDraft: () => void;
}

/**
 * The composer's unsent text, persisted in localStorage so it survives closing
 * and reopening the widget and full page reloads — no backend required. The
 * widget unmounts the panel on close, so plain component state would be lost;
 * this keeps the text keyed per (client, conversation) and writes it
 * synchronously on every edit, so nothing is lost even if the tab is closed
 * mid-keystroke.
 *
 * `backendDraft` (from the collab backend's my_state, once collaboration is
 * live) seeds a conversation that has no local draft yet — e.g. one typed on
 * another device — with the local copy always winning on the device where it
 * was typed.
 */
export function useComposerDraft(params: {
  clientId: string;
  conversationId: string | null;
  conversationEpoch: number;
  backendDraft?: string | null;
}): ComposerDraft {
  const { clientId, conversationId, conversationEpoch, backendDraft } = params;
  const [draft, setDraftState] = React.useState("");

  // Re-seed the composer whenever a transcript is loaded wholesale (opening a
  // saved conversation, starting a new chat, initial mount / reload). Guarded by
  // epoch so it never clobbers what the user is actively typing. Local wins; the
  // backend draft fills in only when nothing is stored locally.
  const epochRef = React.useRef(-1);
  React.useEffect(() => {
    if (epochRef.current === conversationEpoch) return;
    epochRef.current = conversationEpoch;
    setDraftState(readDraft(clientId, conversationId) || backendDraft || "");
  }, [conversationEpoch, conversationId, clientId, backendDraft]);

  const setDraft = React.useCallback(
    (text: string) => {
      setDraftState(text);
      writeDraft(clientId, conversationId, text);
    },
    [clientId, conversationId],
  );

  const clearDraft = React.useCallback(() => {
    setDraftState("");
    writeDraft(clientId, conversationId, "");
    // Also drop the pending "new chat" draft, so text typed before the first
    // send can't resurface once that chat becomes a real conversation.
    writeDraft(clientId, null, "");
  }, [clientId, conversationId]);

  return { clearDraft, draft, setDraft };
}
