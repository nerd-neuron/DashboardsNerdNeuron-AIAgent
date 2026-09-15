"use client";

import { cn } from "@momentumworld/ui-react";
import { AnimatePresence } from "motion/react";
import * as React from "react";

import { writeAgentDeepLink } from "../deep-link";
import type { AgentConfig, MentionNotification } from "../types";
import { useAgentMentions } from "../use-agent-mentions";
import { MentionChip } from "./mention-toast";

export interface AgentMentionAlertsProps {
  config: AgentConfig;
  /**
   * Called when the reader taps a mention. The conversation/message is already
   * written into the address bar, so a host that mounts its agent on demand
   * only has to open it — the widget's bootstrap follows the link and lands on
   * the message. Skipped entirely if `onOpen` is omitted.
   */
  onOpen?: (mention: MentionNotification) => void;
  /** Hide (and stop announcing) while the agent panel is open. */
  hidden?: boolean;
  /** Which corner the host's launcher sits in. Default `"bottom-right"`. */
  position?: "bottom-left" | "bottom-right";
  /** Replaces the default fixed positioning entirely. */
  className?: string;
  /** How many chips to stack at once. Default 2. */
  max?: number;
}

/**
 * "X mentioned you", above a host app's own launcher button.
 *
 * The dashboards mount the agent panel only while it's open, so when it's
 * closed nothing of the widget is running — no poll, no notification, and a
 * mention only reached the person by email. This is the piece that fills that
 * gap: it watches on its own and shows a small chip tucked above the launcher,
 * readable at a glance without opening anything.
 *
 * Widgets that render their own launcher ({@link AgentWidget} in `"floating"`
 * presentation) already do this inline and don't need it.
 */
export function AgentMentionAlerts({
  className,
  config,
  hidden = false,
  max = 2,
  onOpen,
  position = "bottom-right",
}: AgentMentionAlertsProps) {
  const { dismiss, mentions } = useAgentMentions(config, { enabled: !hidden });

  const follow = React.useCallback(
    (mention: MentionNotification) => {
      dismiss(mention.id);
      // Hand the target to a widget that may not be mounted yet (design §7).
      writeAgentDeepLink(mention.conversation_id, {
        messageId: mention.message_id,
        seq: mention.message_seq,
      });
      onOpen?.(mention);
    },
    [dismiss, onOpen],
  );

  if (hidden) return null;

  return (
    <div
      className={cn(
        "fixed z-50 flex flex-col gap-1.5",
        position === "bottom-left"
          ? "bottom-20 left-4 items-start sm:bottom-24 sm:left-6"
          : "right-4 bottom-20 items-end sm:right-6 sm:bottom-24",
        className,
      )}
      data-slot="agent-mention-alerts"
    >
      <AnimatePresence initial={false}>
        {mentions.slice(0, max).map((mention) => (
          <MentionChip key={mention.id} mention={mention} onDismiss={dismiss} onOpen={follow} />
        ))}
      </AnimatePresence>
    </div>
  );
}
