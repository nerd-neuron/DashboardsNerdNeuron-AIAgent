"use client";

import { ChatMessage, ChatMessageBubble, cn, Markdown } from "@cntyclub/ui-react";
import { FileTextIcon } from "lucide-react";
import * as React from "react";

import { IMAGE_ACCEPT } from "../file-support";
import type { AgentMessage } from "../types";
import { AgentImageLightbox } from "./agent-image-lightbox";
import { CopyButton } from "./copy-button";

const isImageAttachment = (format: string) => IMAGE_ACCEPT.includes(`.${format.toLowerCase()}`);

/**
 * Renders a user or assistant *text* message. Tool activity (assistant
 * tool_calls and tool results) is grouped and rendered by `ToolActivityGroup`
 * via `groupMessages`, so this component ignores tool messages.
 */
export function MessageItem({ message }: { message: AgentMessage }) {
  const [lightboxSrc, setLightboxSrc] = React.useState<string | null>(null);

  if (message.role === "user") {
    const attachments = message.attachments ?? [];
    const images = attachments.filter((a) => isImageAttachment(a.format) && a.url);
    const others = attachments.filter((a) => !isImageAttachment(a.format) || !a.url);
    return (
      <ChatMessage from="user">
        {images.length > 0 ? (
          <div className="flex flex-wrap justify-end gap-1.5">
            {images.map((attachment) => (
              <button
                aria-label={`Preview ${attachment.filename}`}
                className="block size-20 cursor-zoom-in overflow-hidden rounded-lg border border-border/72"
                key={attachment.id}
                onClick={() => setLightboxSrc(attachment.url ?? null)}
                type="button"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt={attachment.filename} className="size-full object-cover" src={attachment.url ?? undefined} />
              </button>
            ))}
          </div>
        ) : null}
        {others.length > 0 ? (
          <div className="flex flex-wrap justify-end gap-1.5">
            {others.map((attachment) => (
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
        <AgentImageLightbox onClose={() => setLightboxSrc(null)} src={lightboxSrc} />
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
