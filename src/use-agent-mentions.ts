"use client";

import * as React from "react";

import { AgentApiClient } from "./api-client";
import { dismissedMentions, dismissMentionId, onMentionDismissed } from "./mention-dismissals";
import type { AgentConfig, MentionNotification } from "./types";

export interface AgentMentionsState {
  /** Unread @-mentions of the reader, newest first. */
  mentions: MentionNotification[];
  /** Stop announcing one (the reader saw it and waved it away). */
  dismiss: (mentionId: string) => void;
  /** Re-check now (the poll and window focus do this on their own). */
  refresh: () => Promise<void>;
}

export interface UseAgentMentionsOptions {
  /** Stop polling entirely (e.g. signed out). Default `true`. */
  enabled?: boolean;
  /** Poll interval; `0` disables the timer. Default: `collaboration.mentionPollMs` or 20s. */
  pollMs?: number;
  limit?: number;
}

/**
 * Watch for "X mentioned you", standalone — no chat panel required.
 *
 * {@link useAgentChat} polls the same endpoint, but only while the panel is
 * mounted; dashboards mount the panel *only while it's open*, which left a
 * closed agent completely silent. This hook is the closed-state half: a host
 * app can mount it next to its own launcher and announce mentions there.
 *
 * Dismissals are shared with every other instance in the tab (and survive a
 * reload) so waving a mention away in the panel doesn't leave it hanging over
 * the launcher.
 */
export function useAgentMentions(
  config: AgentConfig,
  options: UseAgentMentionsOptions = {},
): AgentMentionsState {
  const { enabled = true, limit = 20 } = options;
  const pollMs = options.pollMs ?? config.collaboration?.mentionPollMs ?? 20_000;
  const collabOff = config.collaboration?.enabled === false;
  const clientId = config.clientId;

  const client = React.useMemo(() => new AgentApiClient(config), [config]);
  const [mentions, setMentions] = React.useState<MentionNotification[]>([]);

  const prune = React.useCallback(
    (rows: MentionNotification[]) => {
      const dismissed = dismissedMentions(clientId);
      return rows.filter((row) => !dismissed.has(row.id));
    },
    [clientId],
  );

  const refresh = React.useCallback(async () => {
    if (!enabled || collabOff) return;
    try {
      const { mentions: rows } = await client.listMentions(limit);
      setMentions(prune(rows ?? []));
    } catch {
      // Pre-collab backend (404), signed out (401), offline — stay quiet.
    }
  }, [client, collabOff, enabled, limit, prune]);

  // Poll, plus an immediate re-check whenever the tab comes back to the front:
  // a mention that lands while the reader is in another tab should be waiting
  // for them the moment they return, not up to a poll interval later.
  React.useEffect(() => {
    if (!enabled || collabOff) {
      setMentions([]);
      return;
    }
    void refresh();
    const timer = pollMs > 0 ? setInterval(() => void refresh(), pollMs) : null;
    const onFocus = () => {
      if (typeof document === "undefined" || !document.hidden) void refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      if (timer) clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [collabOff, enabled, pollMs, refresh]);

  // Another instance (the open panel) dismissed something — drop it here too.
  React.useEffect(
    () => onMentionDismissed(() => setMentions((current) => prune(current))),
    [prune],
  );

  const dismiss = React.useCallback(
    (mentionId: string) => {
      dismissMentionId(clientId, mentionId);
      setMentions((current) => current.filter((mention) => mention.id !== mentionId));
    },
    [clientId],
  );

  return { dismiss, mentions, refresh };
}
