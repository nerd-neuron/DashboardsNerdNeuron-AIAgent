"use client";

import * as React from "react";

import { AgentApiClient } from "./api-client";
import type { AgentConfig } from "./types";

/**
 * The API client, shared with the parts of the tree that need to talk to the
 * backend on their own.
 *
 * Most components are given everything they render. A few — the document
 * editor, which loads a file's body, saves it and reads its history — have
 * their own conversation with the server, and threading a client through
 * message → tool group → card would be noise. Anything rendered outside a
 * provider (a card dropped into a host app by hand) still works: it falls back
 * to a read-only preview.
 */
const AgentApiContext = React.createContext<AgentApiClient | null>(null);

export function AgentApiProvider({
  children,
  config,
}: {
  children: React.ReactNode;
  config: AgentConfig;
}) {
  const client = React.useMemo(() => new AgentApiClient(config), [config]);
  return <AgentApiContext.Provider value={client}>{children}</AgentApiContext.Provider>;
}

/** The shared client, or `null` when there is no provider above. */
export function useAgentApi(): AgentApiClient | null {
  return React.useContext(AgentApiContext);
}
