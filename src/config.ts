import type { AgentConfig } from "./types";

/**
 * Identity helper that gives host apps full type inference/checking when
 * declaring their agent config file.
 */
export function defineAgentConfig(config: AgentConfig): AgentConfig {
  return config;
}
