"use client";

import {
  ChatMessage,
  ChatMessageBubble,
  DataTablePaged,
  Markdown,
} from "@cntyclub/ui-react";
import { CheckCircle2Icon, WrenchIcon } from "lucide-react";
import * as React from "react";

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
          <div
            className="flex items-center gap-1.5 px-1 text-muted-foreground text-xs"
            key={toolCall.id ?? toolCall.name}
          >
            <WrenchIcon className="size-3" />
            Using {humanizeToolName(toolCall.name ?? "tool")}…
          </div>
        ))}
      </ChatMessage>
    );
  }

  // Tool result: show table blocks when present, otherwise a completion line.
  const tableBlocks = (message.blocks ?? []).filter((block) => block.type === "table");
  return (
    <ChatMessage from="assistant">
      {tableBlocks.length > 0 ? (
        tableBlocks.map((block, index) => (
          <div className="w-full max-w-full" key={`${message.id}-${index}`}>
            <DataTablePaged
              columns={block.columns.map((key) => ({ key }))}
              pageSize={8}
              rows={block.rows}
              totalCount={
                typeof block.pagination?.count === "number"
                  ? (block.pagination.count as number)
                  : block.row_count
              }
            />
          </div>
        ))
      ) : (
        <div className="flex items-center gap-1.5 px-1 text-muted-foreground text-xs">
          <CheckCircle2Icon className="size-3" />
          {humanizeToolName(message.tool_name ?? "tool")} finished
        </div>
      )}
    </ChatMessage>
  );
}
