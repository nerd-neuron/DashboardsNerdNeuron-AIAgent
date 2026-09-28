"use client";

import { ThinkingOrb } from "@momentumworld/ui-react";
import * as React from "react";

import type { AgentPersona } from "../types";

export interface PersonaMediaProps {
  persona?: AgentPersona;
  name: string;
  /** The agent is working: the orb fallback spins. */
  busy?: boolean;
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
 * What goes inside the kit's `ChatPersona` frame: a portrait video that plays once and
 * settles on its last frame (a tap plays it again), a still picture, or — when the
 * dashboard gave neither, or both failed to load — the kit's orb. Decorative: the
 * agent's name is on the chip right under it.
 */
export function PersonaMedia({ busy, name, persona }: PersonaMediaProps) {
  const reduced = usePrefersReducedMotion();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  // Failures are remembered per URL, so a dashboard that changes the portrait gets a fresh try.
  const [failedVideo, setFailedVideo] = React.useState<string | null>(null);
  const [failedStill, setFailedStill] = React.useState<string | null>(null);
  const video = persona?.videoUrl && persona.videoUrl !== failedVideo ? persona.videoUrl : null;
  const stillUrl = persona?.posterUrl || persona?.avatarUrl;
  const still = stillUrl && stillUrl !== failedStill ? stillUrl : null;

  if (video && !reduced) {
    return (
      <button
        aria-label={`Play ${name}'s greeting again`}
        className="block size-full cursor-pointer rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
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
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt="" onError={() => setFailedStill(still)} src={still} />;
  }
  return (
    <span aria-hidden className="flex size-full items-center justify-center bg-card">
      <ThinkingOrb paused={!busy} size={64} state={busy ? "working" : "composing"} />
    </span>
  );
}
