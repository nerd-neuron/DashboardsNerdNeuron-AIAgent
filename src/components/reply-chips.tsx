"use client";

import { ChatReplies, ChatRepliesRow, ChatReply } from "@momentumworld/ui-react";
import * as React from "react";

export interface ReplyChipsProps {
  /** The replies, most likely first — the first is drawn as the primary one. */
  options: string[];
  onPick: (option: string) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Answers the user can give with one tap, right-aligned where their own message
 * would appear — the kit's `ChatReplies`: the likeliest in ink with an arrow, the rest
 * as quiet chips.
 */
export function ReplyChips({ className, disabled, onPick, options }: ReplyChipsProps) {
  if (!options.length) return null;
  const [primary, ...rest] = options;
  return (
    <ChatReplies className={className} data-agent-replies="">
      <ChatReply disabled={disabled} index={0} onClick={() => onPick(primary)} variant="primary">
        {primary}
      </ChatReply>
      {rest.length ? (
        <ChatRepliesRow>
          {rest.map((option, index) => (
            <ChatReply disabled={disabled} index={index + 1} key={option} onClick={() => onPick(option)}>
              {option}
            </ChatReply>
          ))}
        </ChatRepliesRow>
      ) : null}
    </ChatReplies>
  );
}
