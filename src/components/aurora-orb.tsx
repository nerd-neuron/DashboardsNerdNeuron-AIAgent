"use client";

import * as React from "react";
import { MODE_DRAWS, resolvePreset, type OrbSize, type OrbState } from "thinking-orbs";

/** AuroraText's RGB stops, reused so the orb and the phrase read as one piece. */
const AURORA_STOPS = ["#FF0080", "#7928CA", "#0070F3", "#38bdf8"];

export interface AuroraOrbProps {
  /** Which thinking-orbs animation to show. Default "solving". */
  state?: OrbState;
  /** Tuned size preset from thinking-orbs — 20 (inline) or 64 (avatar). */
  size?: OrbSize;
  /** Speed multiplier on top of the preset's baked speed. Default 0.7. */
  speed?: number;
  className?: string;
}

/**
 * A `thinking-orbs` orb recolored with the aurora gradient.
 *
 * The stock `<ThinkingOrb>` has no color API — its canvas paints monochrome
 * theme ink only. But the package exports its frame painters (`MODE_DRAWS` +
 * `resolvePreset`) for custom rendering, so we run the same animation loop
 * and, after each frame, composite a slowly rotating aurora gradient onto the
 * dots via `source-in`: the dots' alpha (their depth shading) survives, their
 * ink color is replaced by the gradient. Theme detection becomes unnecessary —
 * the gradient works on light and dark backgrounds alike.
 */
export function AuroraOrb({ className, size = 20, speed = 0.7, state = "solving" }: AuroraOrbProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, (typeof devicePixelRatio !== "undefined" && devicePixelRatio) || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { mode, speed: baseSpeed, opts } = resolvePreset(state, size);
    const draw = MODE_DRAWS[mode];
    const rate = baseSpeed * speed;

    const paint = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      draw(ctx, size, t, false, opts);
      // Recolor the frame: a linear gradient across the orb, rotating slowly
      // so the colors drift the way AuroraText's gradient does.
      const angle = t * 0.5;
      const r = size / 2;
      const dx = Math.cos(angle) * r;
      const dy = Math.sin(angle) * r;
      const gradient = ctx.createLinearGradient(r - dx, r - dy, r + dx, r + dy);
      AURORA_STOPS.forEach((color, i) => gradient.addColorStop(i / (AURORA_STOPS.length - 1), color));
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
      ctx.globalCompositeOperation = "source-over";
    };

    // Reduced motion: a single still frame, matching the stock component.
    if (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paint(0.6);
      return;
    }

    let frame = 0;
    const loop = () => {
      paint((performance.now() / 1000) * rate);
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(frame);
  }, [size, speed, state]);

  return (
    <canvas
      aria-hidden="true"
      className={className}
      ref={canvasRef}
      style={{ width: size, height: size, display: "block" }}
    />
  );
}
