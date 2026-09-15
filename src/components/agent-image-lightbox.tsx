"use client";

import { cn } from "@momentumworld/ui-react";
import { XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { createPortal } from "react-dom";

export interface AgentImageLightboxProps {
  /** Image URL to show full-size, or null when closed. */
  src: string | null;
  alt?: string;
  onClose: () => void;
}

/**
 * Full-size image viewer rendered in a portal on `document.body`, so it escapes
 * the (small) widget bounds and fills the whole viewport. Click the backdrop, the
 * close button, or press Esc to dismiss.
 */
export function AgentImageLightbox({ src, alt, onClose }: AgentImageLightboxProps) {
  React.useEffect(() => {
    if (!src) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [src, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {src ? (
        <motion.div
          animate={{ opacity: 1 }}
          aria-modal="true"
          className={cn(
            "fixed inset-0 z-[2147483000] flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm",
          )}
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          transition={{ duration: 0.15 }}
        >
          <button
            aria-label="Close image"
            className="absolute top-4 right-4 flex size-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 [&_svg]:size-5"
            onClick={onClose}
            type="button"
          >
            <XIcon />
          </button>
          <motion.img
            alt={alt ?? "Attached image"}
            animate={{ scale: 1, opacity: 1 }}
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            exit={{ scale: 0.96, opacity: 0 }}
            initial={{ scale: 0.96, opacity: 0 }}
            onClick={(event) => event.stopPropagation()}
            src={src}
            transition={{ duration: 0.15 }}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
