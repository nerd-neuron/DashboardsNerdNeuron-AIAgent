"use client";

import { ChatMessage, ChatMessageBubble, cn, Markdown } from "@cntyclub/ui-react";
import { FileTextIcon } from "lucide-react";
import * as React from "react";

import { IMAGE_ACCEPT } from "../file-support";
import type { AgentMessage } from "../types";
import { useSmoothText } from "../use-smooth-text";
import { AgentImageLightbox } from "./agent-image-lightbox";
import { CopyButton } from "./copy-button";

const isImageAttachment = (format: string) => IMAGE_ACCEPT.includes(`.${format.toLowerCase()}`);

/**
 * Renders a user or assistant *text* message. Tool activity (assistant
 * tool_calls and tool results) is grouped and rendered by `ToolActivityGroup`
 * via `groupMessages`, so this component ignores tool messages.
 *
 * `animate` marks the live reply currently streaming in: its text reveals with
 * a smooth typewriter (see `useSmoothText`) instead of popping in per chunk.
 */
export function MessageItem({ animate = false, message }: { animate?: boolean; message: AgentMessage }) {
  const [lightboxSrc, setLightboxSrc] = React.useState<string | null>(null);
  // Called unconditionally (before the role branches) to keep hook order stable.
  const displayed = useSmoothText(message.content ?? "", animate && message.role === "assistant");

  if (message.role === "user") {
    const attachments = message.attachments ?? [];
    const images = attachments.filter((a) => isImageAttachment(a.format) && a.url);
    const others = attachments.filter((a) => !isImageAttachment(a.format) || !a.url);
    return (
      <ChatMessage className="group" from="user">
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
        {/* `whitespace-pre-wrap` so the user's own line breaks survive (the bubble
            otherwise collapses newlines to spaces). Trailing/leading blank lines
            are already stripped at submit via `.trim()` in the composer. */}
        {message.content ? (
          <ChatMessageBubble className="whitespace-pre-wrap" from="user">
            {message.content}
          </ChatMessageBubble>
        ) : null}
        {/* Copy the user's own message. Hover/focus-revealed, right-aligned to
            match the user bubble's side. */}
        {message.content ? (
          <div
            className={cn(
              "mt-0.5 flex justify-end opacity-0 transition-opacity",
              "group-hover:opacity-100 focus-within:opacity-100",
            )}
          >
            <CopyButton text={message.content} />
          </div>
        ) : null}
        <AgentImageLightbox onClose={() => setLightboxSrc(null)} src={lightboxSrc} />
      </ChatMessage>
    );
  }

  if (message.role === "assistant") {
    if (!message.content || !message.content.trim()) return null;
    return (
      <ChatMessage className="group" from="assistant">
        <ChatMessageBubble from="assistant">
          {/* Click any image the markdown rendered (e.g. an avatar/logo shown in
              a table cell) to open it full-size. The <img> tags belong to the
              library's Markdown component, so we catch the click via delegation
              as it bubbles up. `cursor-zoom-in` hints it's tappable. */}
          <div
            className="[&_img]:cursor-zoom-in [&_img]:rounded-md"
            onClick={(event) => {
              const target = event.target as HTMLElement;
              if (target.tagName !== "IMG") return;
              const src = (target as HTMLImageElement).currentSrc || (target as HTMLImageElement).src;
              if (src) setLightboxSrc(src);
            }}
            role="presentation"
          >
            <Markdown>{displayed}</Markdown>
          </div>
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
        <AgentImageLightbox onClose={() => setLightboxSrc(null)} src={lightboxSrc} />
      </ChatMessage>
    );
  }

  return null;
}
