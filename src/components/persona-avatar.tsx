"use client";

import { cn, ThinkingOrb } from "@momentumworld/ui-react";
import * as React from "react";

import type { AgentPersona } from "../types";

export interface PersonaAvatarProps {
  persona?: AgentPersona;
  name: string;
  /** The agent is working: the portrait lifts, the orb fallback spins. */
  busy?: boolean;
  className?: string;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

/**
 * Whether the reader asked for less motion — read before the first paint, so a
 * portrait never starts playing for somebody who asked it not to.
 */
function usePrefersReducedMotion(): boolean {
  return React.useSyncExternalStore(
    subscribeReducedMotion,
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.(REDUCED_MOTION).matches),
    () => false,
  );
}

/**
 * The agent's face: a portrait video that plays once and settles on its last frame
 * (a tap plays it again), a still picture, or — when the dashboard gave neither, or
 * both failed to load — the kit's orb, so the persona look never shows a blank box.
 * Decorative: the agent's name is on the chip right under it.
 */
export function PersonaAvatar({ busy, className, name, persona }: PersonaAvatarProps) {
  const reduced = usePrefersReducedMotion();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  // Failures are remembered per URL, so a dashboard that changes the portrait gets a fresh try.
  const [failedVideo, setFailedVideo] = React.useState<string | null>(null);
  const [failedStill, setFailedStill] = React.useState<string | null>(null);
  const video = persona?.videoUrl && persona.videoUrl !== failedVideo ? persona.videoUrl : null;
  const stillUrl = persona?.posterUrl || persona?.avatarUrl;
  const still = stillUrl && stillUrl !== failedStill ? stillUrl : null;
  const frame = cn(
    "relative size-16 shrink-0 overflow-hidden rounded-2xl bg-muted shadow-xs ring-1 ring-border/60 transition-transform duration-500",
    busy && "scale-[1.03]",
    className,
  );

  if (video && !reduced) {
    return (
      <button
        aria-label={`Play ${name}'s greeting again`}
        className={cn(frame, "cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring")}
        data-slot="agent-persona-avatar"
        onClick={() => {
          const element = videoRef.current;
          if (!element) return;
          element.currentTime = 0;
          void element.play().catch(() => {});
        }}
        type="button"
      >
        <video
          aria-hidden
          autoPlay
          className="size-full object-cover"
          muted
          onError={() => setFailedVideo(video)}
          playsInline
          poster={persona?.posterUrl}
          ref={videoRef}
          src={video}
        />
      </button>
    );
  }
  if (still) {
    return (
      <span className={frame} data-slot="agent-persona-avatar">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" className="size-full object-cover" onError={() => setFailedStill(still)} src={still} />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn(frame, "flex items-center justify-center bg-card")} data-slot="agent-persona-avatar">
      <ThinkingOrb paused={!busy} size={64} state={busy ? "working" : "composing"} />
    </span>
  );
}
