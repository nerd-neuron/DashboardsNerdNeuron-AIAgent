"use client";

import { Button, cn } from "@cntyclub/ui-react";
import { ArrowUpIcon, FileTextIcon, PaperclipIcon, XIcon } from "lucide-react";
import * as React from "react";

import { formatBytes } from "../file-support";

export interface AgentComposerProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Submit the trimmed text plus any staged files. */
  onSubmit: (text: string) => void;
  /** Hard-disable the input entirely (e.g. a pending approval must be resolved). */
  disabled?: boolean;
  /**
   * A reply is in progress. The textarea stays enabled and focused so the user
   * can start writing their next message, but submitting is blocked until done.
   */
  busy?: boolean;
  placeholder?: string;
  className?: string;
  /** File upload wiring. Omit `onPickFiles` to hide the attach button. */
  files: File[];
  onPickFiles?: (files: File[]) => void;
  onRemoveFile?: (index: number) => void;
  acceptAttribute?: string;
}

/**
 * Chat composer with attachment support: auto-growing textarea, an attach
 * (paperclip) button, staged-file chips, and a send button. Enter submits,
 * Shift+Enter inserts a newline. Submitting is allowed when there is text OR at
 * least one staged file.
 */
export function AgentComposer({
  acceptAttribute,
  busy,
  className,
  disabled,
  files,
  onPickFiles,
  onRemoveFile,
  onSubmit,
  onValueChange,
  placeholder = "Ask anything…",
  value,
}: AgentComposerProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const canSubmit = !disabled && !busy && (value.trim().length > 0 || files.length > 0);

  const submit = React.useCallback(() => {
    if (!canSubmit) return;
    onSubmit(value.trim());
    // Keep the composer focused so the user can immediately type the next
    // message (a button click, or re-render, would otherwise drop focus).
    textareaRef.current?.focus();
  }, [canSubmit, onSubmit, value]);

  // Restore focus once a hard-disable (pending approval) clears.
  React.useEffect(() => {
    if (!disabled) textareaRef.current?.focus();
  }, [disabled]);

  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 144)}px`;
  }, [value]);

  const handlePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    if (picked.length) onPickFiles?.(picked);
    event.target.value = ""; // allow re-picking the same file
  };

  return (
    <form
      className={cn("shrink-0 bg-background p-3 pt-1.5", className)}
      data-slot="agent-composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div
        className={cn(
          "flex flex-col gap-1.5 rounded-2xl border border-input bg-popover p-1.5 shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:border-ring/64 focus-within:ring-2 focus-within:ring-ring/24 dark:bg-input/32",
          disabled && "opacity-64",
        )}
      >
        {files.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 px-1 pt-1">
            {files.map((file, index) => (
              <span
                className="flex max-w-52 items-center gap-1.5 rounded-lg border border-border/72 bg-muted/48 py-1 pr-1 pl-2 text-xs"
                key={`${file.name}-${index}`}
              >
                <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate">{file.name}</span>
                <span className="shrink-0 text-muted-foreground">{formatBytes(file.size)}</span>
                {onRemoveFile ? (
                  <button
                    aria-label={`Remove ${file.name}`}
                    className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground [&_svg]:size-3"
                    onClick={() => onRemoveFile(index)}
                    type="button"
                  >
                    <XIcon />
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex items-end gap-1.5">
          {onPickFiles ? (
            <>
              <input
                accept={acceptAttribute}
                className="hidden"
                multiple
                onChange={handlePick}
                ref={inputRef}
                type="file"
              />
              <Button
                aria-label="Attach files"
                className="shrink-0 self-center"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <PaperclipIcon />
              </Button>
            </>
          ) : null}

          <textarea
            className="max-h-36 min-h-8 flex-1 resize-none self-center bg-transparent py-1.5 pl-1.5 text-sm outline-none placeholder:text-muted-foreground"
            disabled={disabled}
            onChange={(event) => onValueChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={placeholder}
            ref={textareaRef}
            rows={1}
            value={value}
          />

          <Button
            aria-label="Send message"
            className="shrink-0 rounded-full before:rounded-full"
            disabled={!canSubmit}
            size="icon-sm"
            type="submit"
          >
            <ArrowUpIcon />
          </Button>
        </div>
      </div>
    </form>
  );
}
