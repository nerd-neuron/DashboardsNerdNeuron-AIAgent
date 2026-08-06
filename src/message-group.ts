import type { AgentMessage, MessageBlock } from "./types";

/** One tool invocation inside a tool-activity group. */
export interface ToolStep {
  /** Provider tool-call id (matches assistant tool_call ↔ tool result). */
  callId: string;
  name: string;
  args: Record<string, unknown>;
  status: "running" | "done";
  /** Capped, pretty-printed raw result (for the JSON detail view). */
  result?: string;
  /** Structured blocks (tables) derived from the result. */
  blocks?: MessageBlock[];
  /** Id of the tool message the result came from — what an answer is posted against. */
  messageId?: string;
}

export type RenderItem =
  | { kind: "user"; key: string; at: string; message: AgentMessage }
  | { kind: "assistant-text"; key: string; at: string; message: AgentMessage }
  | { kind: "tool-activity"; key: string; at: string; steps: ToolStep[] };

/**
 * Collapse the raw message stream into render items: user bubbles, assistant
 * text bubbles, and *grouped* tool activity. Consecutive tool calls (assistant
 * tool_calls + their tool results) fold into a single group so a run of ten
 * lookups shows as one collapsible block instead of ten stacked chips.
 *
 * An assistant message that carries visible text flushes the current group and
 * emits a text bubble before starting any new tool steps.
 */
export function groupMessages(messages: AgentMessage[]): RenderItem[] {
  const items: RenderItem[] = [];

  let group: ToolStep[] | null = null;
  let groupKey = "";
  // created_at of the message that opened the current tool group, so the
  // rendered group can be placed under the right date divider like any bubble.
  let groupAt = "";
  const stepIndexByCallId = new Map<string, number>();

  const flush = () => {
    if (group && group.length > 0) {
      items.push({ at: groupAt, key: `tools-${groupKey}`, kind: "tool-activity", steps: group });
    }
    group = null;
    groupKey = "";
    groupAt = "";
    stepIndexByCallId.clear();
  };

  for (const message of messages) {
    if (message.role === "user") {
      flush();
      // `client_key` (when present) survives the optimistic→server id swap,
      // so the bubble's key — and DOM node — stays stable across it.
      items.push({ at: message.created_at, key: message.client_key ?? message.id, kind: "user", message });
      continue;
    }

    if (message.role === "assistant") {
      const hasText = Boolean(message.content && message.content.trim());
      if (hasText) {
        flush();
        items.push({ at: message.created_at, key: message.client_key ?? message.id, kind: "assistant-text", message });
      }
      for (const toolCall of message.tool_calls ?? []) {
        const callId = toolCall.id ?? `${message.id}-${toolCall.name}`;
        if (!group) {
          group = [];
          groupKey = message.id;
          groupAt = message.created_at;
        }
        stepIndexByCallId.set(callId, group.length);
        group.push({
          args: (toolCall.arguments ?? {}) as Record<string, unknown>,
          callId,
          name: toolCall.name ?? "tool",
          status: "running",
        });
      }
      continue;
    }

    // Tool result: attach to its pending step, or open a group if orphaned.
    const callId = message.tool_call_id ?? "";
    if (!group) {
      group = [];
      groupKey = message.id;
      groupAt = message.created_at;
    }
    const existingIndex = callId ? stepIndexByCallId.get(callId) : undefined;
    if (existingIndex !== undefined) {
      const step = group[existingIndex];
      step.status = "done";
      step.result = message.result || step.result;
      step.blocks = message.blocks ?? step.blocks;
      step.messageId = message.id;
    } else {
      group.push({
        args: {},
        blocks: message.blocks,
        callId: callId || message.id,
        messageId: message.id,
        name: message.tool_name ?? "tool",
        result: message.result,
        status: "done",
      });
    }
  }

  flush();
  return items;
}
