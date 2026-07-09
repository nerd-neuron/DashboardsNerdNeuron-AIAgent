"use client";

import { Button, cn, Tooltip, TooltipContent, TooltipTrigger } from "@cntyclub/ui-react";
import { CheckIcon, CopyIcon } from "lucide-react";
import * as React from "react";

export interface CopyButtonProps {
  /** The text copied to the clipboard (the assistant reply's raw markdown). */
  text: string;
  className?: string;
}

/** Small ghost icon button that copies `text` and briefly flips to a check. */
export function CopyButton({ className, text }: CopyButtonProps) {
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
            aria-label={copied ? "Copied" : "Copy message"}
            className={cn("text-muted-foreground", className)}
            onClick={copy}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            {copied ? <CheckIcon className="text-success" /> : <CopyIcon />}
          </Button>
        }
      />
      <TooltipContent>{copied ? "Copied!" : "Copy"}</TooltipContent>
    </Tooltip>
  );
}
