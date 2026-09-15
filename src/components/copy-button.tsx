"use client";

import { Button, cn, Tooltip, TooltipContent, TooltipTrigger } from "@momentumworld/ui-react";
import { CheckIcon, CopyIcon } from "lucide-react";
import * as React from "react";

export interface CopyButtonProps {
  /** The text copied to the clipboard (the assistant reply's raw markdown). */
  text: string;
  className?: string;
  /** What is being copied — used for the tooltip and the accessible name. */
  label?: string;
  /** Icon shown when idle. Defaults to the copy glyph. */
  icon?: React.ReactNode;
  /** Button size token; defaults to the in-transcript `icon-xs`. */
  size?: "icon-xs" | "icon-sm";
}

/** Small ghost icon button that copies `text` and briefly flips to a check. */
export function CopyButton({ className, icon, label = "Copy", size = "icon-xs", text }: CopyButtonProps) {
  const [copied, setCopied] = React.useState(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = React.useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return; // clipboard blocked (insecure context / denied) — no-op
    }
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 1500);
  }, [text]);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={copied ? "Copied" : label}
            className={cn("text-muted-foreground", className)}
            onClick={copy}
            size={size}
            type="button"
            variant="ghost"
          >
            {copied ? <CheckIcon className="text-success" /> : (icon ?? <CopyIcon />)}
          </Button>
        }
      />
      <TooltipContent>{copied ? "Copied!" : label}</TooltipContent>
    </Tooltip>
  );
}
