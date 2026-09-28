"use client";

import { cn, TooltipProvider, useMediaQuery } from "@momentumworld/ui-react";
import { AnimatePresence, motion } from "motion/react";
import { SparklesIcon } from "lucide-react";
import * as React from "react";

import { readAgentDeepLink, stripAgentDeepLink } from "../deep-link";
import type { AgentConfig, AgentMessage, MentionNotification } from "../types";
import { useAgentChat } from "../use-agent-chat";
import { useAlwaysApprove } from "../use-always-approve";
import { AgentPanel } from "./agent-panel";
import { MentionChip } from "./mention-toast";

export interface AgentWidgetProps {
  config: AgentConfig;
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * How the panel is presented:
   * - `"floating"` (default): a launcher button + a popup/fullscreen panel,
   *   positioned by the widget itself (fixed to a screen corner).
   * - `"docked"`: no launcher; the panel fills its parent element so the host
   *   can place it in the layout (e.g. a resizable side pane on desktop, or a
   *   fullscreen overlay on smaller screens). Open state is controlled by the
   *   host via `open`/`onOpenChange`. Page-follow navigation stays enabled so
   *   the agent can drive the main view alongside the chat.
   * - `"stage"`: docked, drawn as the full-screen stage — the conversation centred on
   *   the page, the portrait large — for a dashboard that opens on its assistant.
   *   Switching `"stage"` ↔ `"docked"` keeps the same conversation mounted (nothing
   *   reloads), so a host can shrink the stage into its side pane mid-conversation.
   */
  presentation?: "floating" | "docked" | "stage";
  /** On the stage, the words on the way on (its close control), e.g. "Open the dashboard". */
  stageExitLabel?: string;
  /** Told whenever the agent starts or finishes answering — a host can wait for a reply to land. */
  onBusyChange?: (busy: boolean) => void;
}

/**
 * Whether a message counts as unread for the closed-widget badge (skip streaming
 * stubs). Assistant/tool replies always count; another person's message in a
 * public chat counts too, but never the reader's own — which needs knowing who
 * "me" is, so human messages only notify once the backend marks is_me (§7).
 */
function isUnreadable(message: AgentMessage, myUserId: string | null): boolean {
  if (message.id.startsWith("streaming-")) return false;
  if (message.role === "assistant" || message.role === "tool") return true;
  return Boolean(message.role === "user" && myUserId && message.sender && message.sender.id !== myUserId);
}

/**
 * The embeddable Agent Mode widget.
 *
 * - Closed: a floating round button. While closed, it surfaces what the agent
 *   is doing — a live "Thinking… / Calling tools…" ticker, an unread badge when
 *   a reply finished, and an "approval needed" chip when a write is waiting.
 * - Open on desktop: a popup panel that can expand to fullscreen ("Agent Mode").
 * - Open on mobile: fullscreen.
 *
 * Open/close and fullscreen transitions are animated (scale from the launcher
 * corner; size morph between popup and fullscreen). All colors come from the
 * host app's UI-kit theme tokens.
 */
export function AgentWidget({
  config,
  onOpenChange,
  open: controlledOpen,
  presentation = "floating",
  stageExitLabel,
  onBusyChange,
}: AgentWidgetProps) {
  const behavior = config.behavior ?? {};
  const position = config.appearance?.position ?? "bottom-right";
  const isControlled = controlledOpen !== undefined;
  // The stage is a way of drawing the docked panel, not a second one: the same branch,
  // the same element, so moving between the two never remounts the conversation.
  const isDocked = presentation === "docked" || presentation === "stage";
  const isStage = presentation === "stage";
  const storageKey = `cc-agent-open:${config.clientId}`;

  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  // Whether this widget will run the bootstrap below (load the last
  // conversation). Docked widgets are controlled but still bootstrap — getting
  // this wrong is what made the panel flash the "new chat" screen for a beat
  // before jumping to the last conversation (design §1).
  const willBootstrap =
    (!isControlled || isDocked) && behavior.openLastConversation !== false;
  // Becomes true once the initial bootstrap (load last conversation, resolve
  // initial open) has settled; widgets that never bootstrap start done. Gates
  // the branded boot loader and holds off the unread baseline until the loaded
  // history is in place.
  const [bootstrapDone, setBootstrapDone] = React.useState(!willBootstrap);

  const persist = React.useCallback(
    (next: boolean) => {
      if (isControlled || !behavior.persistOpenState) return;
      try {
        window.localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        /* ignore storage errors */
      }
    },
    [behavior.persistOpenState, isControlled, storageKey],
  );

  const setOpen = React.useCallback(
    (next: boolean) => {
      setUncontrolledOpen(next);
      persist(next);
      onOpenChange?.(next);
    },
    [onOpenChange, persist],
  );

  const [agentMode, setAgentMode] = React.useState(false);
  const isDesktop = useMediaQuery("(min-width: 640px)", { defaultSSRValue: true, ssr: true });
  const fullscreen = !isDesktop || agentMode;

  const chat = useAgentChat(config);
  const onBusyChangeRef = React.useRef(onBusyChange);
  onBusyChangeRef.current = onBusyChange;
  // Busy is the panel's own notion: sending, or streaming the reply that follows an approval.
  const answering = chat.sending || chat.resolvingApprovalId !== null;
  React.useEffect(() => {
    onBusyChangeRef.current?.(answering);
  }, [answering]);
  const alwaysApprove = useAlwaysApprove(config.clientId);
  const { messages, pendingApprovals, resolveApproval, resolvingApprovalId, sending } = chat;
  const myUserId = React.useMemo(
    () => chat.participants.find((participant) => participant.is_me)?.user_id ?? null,
    [chat.participants],
  );
  const muted = chat.myState?.muted ?? false;

  // ----- bootstrap: follow a deep link, or load the last conversation -----
  // Runs once. A `?ccAgentConversation=…` link (copied from a message, or sent
  // in a mention email) wins: it opens that conversation, scrolls to the linked
  // message and opens the panel. Otherwise the most recent conversation is
  // loaded before auto-opening, so the panel never flashes empty first.
  const bootRef = React.useRef(false);
  React.useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    // Controlled *floating* widgets skip the history load. Docked widgets are
    // controlled too, but still load their last conversation so history is
    // there the moment they dock — we just never auto-open them (the host
    // owns the open state).
    const loadsHistory = (!isControlled || isDocked) && behavior.openLastConversation !== false;
    const deepLink = readAgentDeepLink();
    let cancelled = false;
    let settled = false;
    void (async () => {
      if (deepLink) {
        // Show the boot loader while the linked conversation loads, even for a
        // widget that wouldn't otherwise bootstrap. (Set here, not in the
        // initial state, so server and client render the same first pass.)
        setBootstrapDone(false);
        // Consume the params first so a later reload doesn't jump again.
        stripAgentDeepLink();
        void chat.refreshConversations();
        await chat.openConversation(deepLink.conversationId, {
          jumpToMessageId: deepLink.messageId,
          jumpToSeq: deepLink.seq,
        });
        if (cancelled) return;
      } else if (loadsHistory) {
        const list = await chat.refreshConversations();
        if (cancelled) return;
        if (list.length) await chat.openConversation(list[0].id);
        if (cancelled) return;
      }
      // A deep link always opens the panel — the reader followed it to read
      // something. For a controlled widget that's a request to the host.
      if (deepLink) {
        if (!isControlled) setUncontrolledOpen(true);
        onOpenChange?.(true);
      } else if (!isControlled) {
        let shouldOpen = behavior.initialOpen ?? false;
        if (behavior.persistOpenState) {
          try {
            const stored = window.localStorage.getItem(storageKey);
            if (stored !== null) shouldOpen = stored === "1"; // persisted choice wins
          } catch {
            /* ignore storage errors */
          }
        }
        if (shouldOpen) {
          setUncontrolledOpen(true);
          onOpenChange?.(true);
        }
      }
      setBootstrapDone(true);
      settled = true;
      // History is in place — now it's safe to re-post anything the last page
      // load left unconfirmed (a send interrupted by a refresh, design §10).
      chat.resumePending();
    })();
    return () => {
      cancelled = true;
      // React's StrictMode (development) mounts, cleans up and mounts again.
      // The first run is cancelled mid-flight; without this the second run
      // bails on bootRef and the boot loader spins forever in dev.
      if (!settled) bootRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- unread tracking (badge + "new message" divider) -----
  // The last conversation's history is loaded on mount; none of it is "unread".
  // We set the seen baseline to whatever is present once bootstrap settles, so
  // the badge stays empty on load and only rises for replies that arrive
  // afterwards while the widget is closed.
  const seenCountRef = React.useRef(0);
  const [baselined, setBaselined] = React.useState(false);
  const [anchorId, setAnchorId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (baselined || !bootstrapDone) return;
    seenCountRef.current = messages.length; // everything present at load = seen
    setBaselined(true);
  }, [baselined, bootstrapDone, messages.length]);

  React.useEffect(() => {
    if (open) {
      // Opening: if messages arrived while closed, drop a divider before the
      // first of them, then mark everything seen.
      if (messages.length > seenCountRef.current) {
        const firstUnread = messages[seenCountRef.current];
        setAnchorId(firstUnread && isUnreadable(firstUnread, myUserId) ? firstUnread.id : null);
      }
      seenCountRef.current = messages.length;
    }
  }, [open, messages]);

  const unreadMessages =
    open || !baselined || muted
      ? []
      : messages.slice(seenCountRef.current).filter((message) => isUnreadable(message, myUserId));
  const unreadCount = unreadMessages.length;
  const lastUnread = unreadMessages[unreadMessages.length - 1] ?? null;
  // A short preview of the newest unread message for the chip above the launcher
  // (§7): the agent's reply, or "Name: …" for another person in a public chat.
  const unreadSummary = lastUnread
    ? `${lastUnread.role === "assistant" ? "" : lastUnread.sender?.name ? `${lastUnread.sender.name}: ` : ""}${(
        lastUnread.content ?? ""
      )
        .replace(/\s+/g, " ")
        .trim()}`
        .trim()
        .slice(0, 80)
    : null;

  // ----- live "what's it doing" status while closed -----
  const workLabel = React.useMemo(() => {
    if (!sending) return null;
    const last = messages[messages.length - 1];
    if (last?.role === "tool") return "Calling tools…";
    if (last?.role === "assistant" && (last.tool_calls?.length ?? 0) > 0) return "Calling tools…";
    return "Thinking…";
  }, [sending, messages]);

  const approvalWaiting = pendingApprovals.length > 0;
  // While closed, the newest unread mention is the thing worth surfacing above
  // the launcher — someone is waiting on this reader specifically.
  const newestMention = chat.mentions[0] ?? null;

  // ----- auto-approve trusted write tools -----
  const { isAlwaysApproved } = alwaysApprove;
  React.useEffect(() => {
    if (resolvingApprovalId) return;
    const target = pendingApprovals.find((approval) => isAlwaysApproved(approval.tool_name));
    if (target) void resolveApproval(target.id, true);
  }, [pendingApprovals, resolvingApprovalId, isAlwaysApproved, resolveApproval]);

  // ----- live page refresh after successful writes -----
  const firedWriteIds = React.useRef<Set<string>>(new Set());
  const { onWriteSuccess } = config;
  React.useEffect(() => {
    if (!onWriteSuccess) return;
    for (const message of messages) {
      if (message.role !== "tool" || !message.is_write || message.tool_status !== "success") continue;
      if (firedWriteIds.current.has(message.id)) continue;
      firedWriteIds.current.add(message.id);
      const args = findToolArguments(messages, message);
      onWriteSuccess({ arguments: args, toolName: message.tool_name ?? "" });
    }
  }, [messages, onWriteSuccess]);

  // ----- page-follow navigation (popup mode only) -----
  // Only tool calls that arrive LIVE in the current session drive navigation.
  // Opening the agent (which restores the last conversation) or switching to a
  // saved conversation must NOT yank the page to whatever that transcript last
  // looked at. We track the chat's `conversationEpoch` — bumped only on a
  // wholesale transcript load — and on each new epoch we adopt the current tail
  // tool call as the baseline WITHOUT navigating; only tool calls appended
  // afterwards (a live send) trigger page-follow.
  const lastNavigatedMessageId = React.useRef<string | null>(null);
  const navEpochRef = React.useRef<number>(-1);
  React.useEffect(() => {
    if (!open || fullscreen || !config.navigate || !config.pages?.length) return;
    const toolMessages = messages.filter((message) => message.role === "tool");
    const latest = toolMessages[toolMessages.length - 1];

    // New transcript loaded (open/restore/switch/new chat): baseline to its
    // tail and bail — restoring a conversation never navigates.
    if (navEpochRef.current !== chat.conversationEpoch) {
      navEpochRef.current = chat.conversationEpoch;
      lastNavigatedMessageId.current = latest?.id ?? null;
      return;
    }

    if (!latest || latest.id === lastNavigatedMessageId.current) return;
    lastNavigatedMessageId.current = latest.id;
    const mapping = config.pages.find((page) => page.tools.includes(latest.tool_name ?? ""));
    if (!mapping) return;
    const args = findToolArguments(messages, latest);
    const path = mapping.buildRoute ? mapping.buildRoute(args) : mapping.route;
    if (!path) return;
    const scrollTo = typeof mapping.scrollTo === "function" ? mapping.scrollTo(args) : mapping.scrollTo;
    // The host skips the push when already on `path` (no reload) and scrolls to
    // the working section either way.
    config.navigate(path, { scrollTo: scrollTo ?? null });
  }, [chat.conversationEpoch, config, fullscreen, messages, open]);

  // ----- spotlight: the agent pointing at things on the page -----
  // Same live-only discipline as page-follow, but NOT gated on popup mode: on a
  // phone the panel is fullscreen and the host is the one who decides to step
  // aside (close the panel) so the highlight can be seen. Every spotlight block
  // appended after the epoch baseline fires exactly once, tracked by message id
  // so two arriving in one render both reach the host.
  const spotlightEpochRef = React.useRef<number>(-1);
  const spotlightBaselineRef = React.useRef<number>(0);
  const spotlightFiredRef = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    if (!config.onSpotlight) return;
    if (spotlightEpochRef.current !== chat.conversationEpoch) {
      spotlightEpochRef.current = chat.conversationEpoch;
      spotlightBaselineRef.current = messages.length;
      spotlightFiredRef.current = new Set();
      return;
    }
    for (let index = Math.max(spotlightBaselineRef.current, 0); index < messages.length; index += 1) {
      const message = messages[index];
      if (message.role !== "tool" || spotlightFiredRef.current.has(message.id)) continue;
      const block = (message.blocks ?? []).find((candidate) => candidate.type === "spotlight");
      if (!block || block.type !== "spotlight") continue;
      spotlightFiredRef.current.add(message.id);
      try {
        config.onSpotlight(block, { messageId: message.id, replay: false });
      } catch (error) {
        console.error("[agent-react] onSpotlight threw", error);
      }
    }
    // An optimistic user message that is later replaced can shrink the list;
    // never let the baseline sit past the end.
    if (spotlightBaselineRef.current > messages.length) spotlightBaselineRef.current = messages.length;
  }, [chat.conversationEpoch, config, messages]);

  // Following a mention: open the conversation it lives in, land on the message,
  // and make sure the panel is actually visible (it may have been closed, or a
  // host may own the open state).
  const openMention = React.useCallback(
    (mention: MentionNotification) => {
      chat.dismissMention(mention.id);
      void chat.openConversation(mention.conversation_id, {
        jumpToMessageId: mention.message_id,
        jumpToSeq: mention.message_seq ?? undefined,
      });
      if (!isControlled) setUncontrolledOpen(true);
      onOpenChange?.(true);
    },
    [chat, isControlled, onOpenChange],
  );

  const closePanel = React.useCallback(() => {
    setOpen(false);
    setAgentMode(false);
  }, [setOpen]);

  const transformOrigin = position === "bottom-left" ? "bottom left" : "bottom right";
  const launcherHidden = open || config.appearance?.hideLauncher || isDocked;

  return (
    <TooltipProvider>
      {/* Launcher (closed state) */}
      <AnimatePresence>
        {!launcherHidden ? (
          <motion.div
            key="agent-launcher"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ type: "spring", stiffness: 300, damping: 24 }}
            style={{ transformOrigin }}
            className={cn(
              "fixed z-50 flex flex-col items-end gap-2",
              position === "bottom-left"
                ? "bottom-4 left-4 items-start sm:bottom-6 sm:left-6"
                : "right-4 bottom-4 sm:right-6 sm:bottom-6",
            )}
          >
            {/* Status / approval chips — appear one at a time above the button. */}
            <AnimatePresence mode="popLayout">
              {approvalWaiting ? (
                <StatusChip key="approval" tone="warning" pulse>
                  Approval needed
                </StatusChip>
              ) : workLabel ? (
                <StatusChip key={workLabel} tone="muted">
                  {workLabel}
                </StatusChip>
              ) : newestMention ? (
                <MentionChip
                  key={newestMention.id}
                  mention={newestMention}
                  onDismiss={chat.dismissMention}
                  onOpen={openMention}
                />
              ) : unreadSummary ? (
                <motion.button
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  className="flex max-w-60 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-left font-medium text-secondary-foreground text-xs shadow-sm"
                  exit={{ opacity: 0, y: 6, scale: 0.9 }}
                  initial={{ opacity: 0, y: 6, scale: 0.9 }}
                  key="summary"
                  layout
                  onClick={() => setOpen(true)}
                  transition={{ duration: 0.18 }}
                  type="button"
                >
                  <span className="truncate">{unreadSummary}</span>
                </motion.button>
              ) : null}
            </AnimatePresence>

            <div className="relative">
              <button
                type="button"
                aria-label="Open assistant"
                onClick={() => setOpen(true)}
                className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <SparklesIcon className="size-6" />
              </button>
              {/* Unread badge — a finished reply the user hasn't seen yet. */}
              <AnimatePresence>
                {unreadCount > 0 ? (
                  <motion.span
                    key="badge"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    transition={{ type: "spring", stiffness: 500, damping: 20 }}
                    className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-semibold text-white shadow-md ring-2 ring-background"
                    aria-label={`${unreadCount} new message${unreadCount === 1 ? "" : "s"}`}
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </motion.span>
                ) : null}
              </AnimatePresence>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Docked panel — fills the host-provided container (open state). */}
      {isDocked ? (
        <AnimatePresence>
          {open ? (
            <motion.div
              key="agent-docked"
              initial={{ opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 28 }}
              transition={{ type: "spring", stiffness: 260, damping: 30 }}
              className="flex h-full w-full flex-col overflow-hidden bg-background"
            >
              <AgentPanel
                agentMode={false}
                booting={!bootstrapDone}
                canToggleAgentMode={false}
                chat={chat}
                className="flex-1"
                collapseToSide
                config={config}
                newMessageAnchorId={anchorId}
                onAlwaysApprove={alwaysApprove.setAlwaysApprove}
                onClose={closePanel}
                onOpenMention={openMention}
                onToggleAgentMode={() => {}}
                stage={isStage}
                stageExitLabel={stageExitLabel}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      ) : (
        <>
      {/* Panel (open state) */}
      <AnimatePresence>
        {open ? (
          <motion.div
            key="agent-panel"
            layout
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            style={{
              transformOrigin,
              ...(fullscreen
                ? {}
                : {
                    height: `min(${config.appearance?.panelHeight ?? 640}px, calc(100dvh - 3rem))`,
                    width: `min(${config.appearance?.panelWidth ?? 400}px, calc(100vw - 2rem))`,
                  }),
            }}
            className={cn(
              "fixed z-50 flex flex-col overflow-hidden bg-background",
              fullscreen
                ? "inset-0"
                : cn(
                    "rounded-2xl border border-border shadow-2xl",
                    position === "bottom-left"
                      ? "bottom-4 left-4 sm:bottom-6 sm:left-6"
                      : "right-4 bottom-4 sm:right-6 sm:bottom-6",
                  ),
            )}
            role="dialog"
            aria-modal={fullscreen ? "true" : undefined}
          >
            <AgentPanel
              agentMode={fullscreen && agentMode}
              booting={!bootstrapDone}
              canToggleAgentMode={isDesktop}
              chat={chat}
              className="flex-1"
              config={config}
              newMessageAnchorId={anchorId}
              onAlwaysApprove={alwaysApprove.setAlwaysApprove}
              onClose={closePanel}
              onOpenMention={openMention}
              onToggleAgentMode={() => setAgentMode((value) => !value)}
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
        </>
      )}
    </TooltipProvider>
  );
}

/** Small status pill that floats above the launcher, animating in/out. */
function StatusChip({
  children,
  tone,
  pulse,
}: {
  children: React.ReactNode;
  tone: "muted" | "warning";
  pulse?: boolean;
}) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.9 }}
      transition={{ duration: 0.18 }}
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium shadow-sm",
        tone === "warning"
          ? "border-warning bg-warning-surface text-warning-foreground"
          : "border-border bg-card text-secondary-foreground",
      )}
    >
      {pulse ? <span className="size-1.5 rounded-full bg-warning-foreground" /> : (
        <span className="flex gap-0.5">
          <Dot delay={0} />
          <Dot delay={0.15} />
          <Dot delay={0.3} />
        </span>
      )}
      {children}
    </motion.div>
  );
}

function Dot({ delay }: { delay: number }) {
  return (
    <motion.span
      className="size-1.5 rounded-full bg-current opacity-60"
      animate={{ opacity: [0.2, 1, 0.2] }}
      transition={{ duration: 1, repeat: Infinity, delay }}
    />
  );
}

/** Look up the arguments of the assistant tool_call a tool message answers. */
function findToolArguments(
  messages: AgentMessage[],
  toolMessage: AgentMessage,
): Record<string, unknown> {
  if (!toolMessage.tool_call_id) return {};
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "assistant" || !message.tool_calls) continue;
    const match = message.tool_calls.find((call) => call.id === toolMessage.tool_call_id);
    if (match) return match.arguments ?? {};
  }
  return {};
}
