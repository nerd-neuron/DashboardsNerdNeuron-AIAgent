"use client";

import {
  ChatMessage,
  ChatMessageBubble,
  ChatToolChip,
  DataTablePaged,
  Markdown,
} from "@cntyclub/ui-react";
import { CheckIcon, WrenchIcon } from "lucide-react";
import * as React from "react";

import { toDisplayTable } from "../table-format";
import type { AgentMessage } from "../types";

function humanizeToolName(toolName: string): string {
  return toolName.replace(/^[a-z]+_/, "").replaceAll("_", " ");
}

/** Renders one conversation message: user/assistant bubbles or tool results. */
export function MessageItem({ message }: { message: AgentMessage }) {
  if (message.role === "user") {
    return (
      <ChatMessage from="user">
        <ChatMessageBubble from="user">{message.content}</ChatMessageBubble>
      </ChatMessage>
    );
  }

  if (message.role === "assistant") {
    const requestedTools = message.tool_calls ?? [];
    if (!message.content && requestedTools.length === 0) return null;
    return (
      <ChatMessage from="assistant">
        {message.content ? (
          <ChatMessageBubble from="assistant">
            <Markdown>{message.content}</Markdown>
          </ChatMessageBubble>
        ) : null}
        {requestedTools.map((toolCall) => (
          <ChatToolChip icon={<WrenchIcon />} key={toolCall.id ?? toolCall.name}>
            Using {humanizeToolName(toolCall.name ?? "tool")}…
          </ChatToolChip>
        ))}
      </ChatMessage>
    );
  }

  // Tool result: show table blocks when present, otherwise a completion line.
  const tableBlocks = (message.blocks ?? []).filter((block) => block.type === "table");
  return (
    <ChatMessage from="assistant">
      {tableBlocks.length > 0 ? (
        tableBlocks.map((block, index) => {
          const { columns, rows } = toDisplayTable(block);
          return (
            <div className="w-full max-w-full" key={`${message.id}-${index}`}>
              <DataTablePaged
                columns={columns}
                pageSize={8}
                rows={rows}
                totalCount={
                  typeof block.pagination?.count === "number"
                    ? (block.pagination.count as number)
                    : block.row_count
                }
              />
            </div>
          );
        })
      ) : (
        <ChatToolChip icon={<CheckIcon />}>
          {humanizeToolName(message.tool_name ?? "tool")} finished
        </ChatToolChip>
      )}
    </ChatMessage>
  );
}
