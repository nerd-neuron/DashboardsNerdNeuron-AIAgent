"use client";

import { ChatMessage, ChatMessageBubble, cn, Markdown } from "@cntyclub/ui-react";
import { FileTextIcon } from "lucide-react";
import * as React from "react";

import type { AgentMessage } from "../types";
import { CopyButton } from "./copy-button";

/**
 * Renders a user or assistant *text* message. Tool activity (assistant
 * tool_calls and tool results) is grouped and rendered by `ToolActivityGroup`
 * via `groupMessages`, so this component ignores tool messages.
 */
export function MessageItem({ message }: { message: AgentMessage }) {
  if (message.role === "user") {
    const attachments = message.attachments ?? [];
    return (
      <ChatMessage from="user">
        {attachments.length > 0 ? (
          <div className="flex flex-wrap justify-end gap-1.5">
            {attachments.map((attachment) => (
              <span
                className="flex max-w-52 items-center gap-1.5 rounded-lg border border-border/72 bg-muted/48 px-2 py-1 text-muted-foreground text-xs"
                key={attachment.id}
              >
                <FileTextIcon className="size-3.5 shrink-0" />
                <span className="min-w-0 truncate">{attachment.filename}</span>
              </span>
            ))}
          </div>
        ) : null}
        {message.content ? <ChatMessageBubble from="user">{message.content}</ChatMessageBubble> : null}
      </ChatMessage>
    );
  }

  if (message.role === "assistant") {
    if (!message.content || !message.content.trim()) return null;
    return (
      <ChatMessage className="group" from="assistant">
        <ChatMessageBubble from="assistant">
          <Markdown>{message.content}</Markdown>
        </ChatMessageBubble>
        {/* Copy the full reply (raw markdown). Hidden until the message is
            hovered/focused so it doesn't clutter the thread. Left-aligned under
            the bubble, matching the assistant bubble's side. */}
        <div
          className={cn(
            "mt-0.5 flex opacity-0 transition-opacity",
            "group-hover:opacity-100 focus-within:opacity-100",
          )}
        >
          <CopyButton text={message.content} />
        </div>
      </ChatMessage>
    );
  }

  return null;
}
