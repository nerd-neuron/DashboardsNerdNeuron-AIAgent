"use client";

import * as React from "react";

import type { AgentConfig } from "./types";

export type AgentLook = NonNullable<NonNullable<AgentConfig["appearance"]>["look"]>;

/**
 * Which look the panel is drawn in, for the parts deep in the transcript (a question
 * card inside a tool group) that draw differently in the persona look. Provided by
 * the panel; anything rendered outside one reads `classic`.
 */
export const AgentLookContext = React.createContext<AgentLook>("classic");

export function useAgentLook(): AgentLook {
  return React.useContext(AgentLookContext);
}
