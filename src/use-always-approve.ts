"use client";

import * as React from "react";

const STORAGE_PREFIX = "cc-agent-always-approve:";

function storageKey(clientId: string): string {
  return `${STORAGE_PREFIX}${clientId || "default"}`;
}

function readStored(clientId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey(clientId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export interface AlwaysApproveStore {
  /** Whether the user chose to always approve this tool for this agent. */
  isAlwaysApproved: (toolName: string) => boolean;
  /** Remember to auto-approve this tool from now on (persisted per agent). */
  setAlwaysApprove: (toolName: string) => void;
  /** Stop auto-approving this tool. */
  clearAlwaysApprove: (toolName: string) => void;
}

/**
 * Per-agent "always approve" memory for write tools, persisted in localStorage
 * (keyed by client id). Once a tool is trusted the panel auto-resolves its
 * future approval prompts instead of asking again.
 */
export function useAlwaysApprove(clientId: string): AlwaysApproveStore {
  const [approved, setApproved] = React.useState<Set<string>>(() => new Set());

  // Load once mounted (localStorage is unavailable during SSR).
  React.useEffect(() => {
    setApproved(readStored(clientId));
  }, [clientId]);

  const persist = React.useCallback(
    (next: Set<string>) => {
      setApproved(next);
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(storageKey(clientId), JSON.stringify([...next]));
      } catch {
        // Ignore quota/availability errors — trust simply won't persist.
      }
    },
    [clientId],
  );

  const isAlwaysApproved = React.useCallback((toolName: string) => approved.has(toolName), [approved]);

  const setAlwaysApprove = React.useCallback(
    (toolName: string) => {
      if (approved.has(toolName)) return;
      const next = new Set(approved);
      next.add(toolName);
      persist(next);
    },
    [approved, persist],
  );

  const clearAlwaysApprove = React.useCallback(
    (toolName: string) => {
      if (!approved.has(toolName)) return;
      const next = new Set(approved);
      next.delete(toolName);
      persist(next);
    },
    [approved, persist],
  );

  return { clearAlwaysApprove, isAlwaysApproved, setAlwaysApprove };
}
