"use client";

import { Avatar, AvatarFallback, AvatarImage, cn } from "@nerdneuron/ui-react";
import { ArrowUpIcon, AtSignIcon, BotIcon, FileTextIcon, MicIcon, PaperclipIcon, SquareIcon, XIcon } from "lucide-react";
import * as React from "react";

import { formatBytes, isImageFile } from "../file-support";
import {
  type ActiveMention,
  applyMention,
  filterMentions,
  findActiveMention,
  type MentionItem,
  mentionInitials,
  resolveMentionIds,
} from "../mention";
import { AgentImageLightbox } from "./agent-image-lightbox";
import { AgentVoiceRecorder } from "./agent-voice-recorder";

export interface AgentComposerProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Submit the trimmed text, the ids of any @-mentioned users, plus staged files. */
  onSubmit: (text: string, mentionUserIds: string[]) => void;
  /** Abort the in-flight reply. When provided, a Stop button replaces Send while busy. */
  onStop?: () => void;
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
  /** Voice dictation. Provide `onTranscribe` (and enable) to show the mic. */
  voiceEnabled?: boolean;
  voiceMaxSeconds?: number;
  onTranscribe?: (audio: Blob) => Promise<string>;
  /** Surface a mic/transcription error to the panel's error banner. */
  onError?: (message: string) => void;
  /** @-mention targets (participants + agent). Omit/empty to disable the picker. */
  mentionables?: MentionItem[];
  /**
   * Any change to this value pulls focus back into the textarea. The panel
   * changes it when a new chat starts or a reply is picked, so the user can
   * just start typing instead of clicking into the box first.
   */
  focusSignal?: string | number;
}

/** The composer's round tool buttons (attach, mention, voice) — the kit's ChatComposer look. */
const TOOL_BUTTON =
  "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color,scale] duration-200 hover:bg-panel hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-95 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:stroke-[1.75]";

/** Append dictated text to what's already typed, inserting a space when needed. */
function appendText(current: string, addition: string): string {
  if (!addition) return current;
  if (!current) return addition;
  return /\s$/.test(current) ? current + addition : `${current} ${addition}`;
}

/**
 * Chat composer with attachment + voice support: auto-growing textarea, an attach
 * (paperclip) button, staged-file chips (images shown first as thumbnails), a mic
 * button, and a send button. Enter submits, Shift+Enter inserts a newline. Images
 * can also be pasted from the clipboard. While recording, the input row is replaced
 * by the voice recorder.
 */
export function AgentComposer({
  acceptAttribute,
  busy,
  className,
  disabled,
  files,
  focusSignal,
  mentionables,
  onError,
  onPickFiles,
  onRemoveFile,
  onStop,
  onSubmit,
  onTranscribe,
  onValueChange,
  placeholder = "Ask anything…",
  value,
  voiceEnabled,
  voiceMaxSeconds = 600,
}: AgentComposerProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [recording, setRecording] = React.useState(false);
  const [lightboxSrc, setLightboxSrc] = React.useState<string | null>(null);
  const canSubmit = !disabled && !busy && (value.trim().length > 0 || files.length > 0);
  const voiceAvailable = Boolean(voiceEnabled && onTranscribe);

  // ----- @-mention autocomplete (design §5) -----
  const [mention, setMention] = React.useState<ActiveMention | null>(null);
  const [mentionIndex, setMentionIndex] = React.useState(0);
  // Mentions the user explicitly picked this composition → their ids on submit.
  const picked = React.useRef<Map<string, MentionItem>>(new Map());
  // Caret to restore after a controlled-value insert (a mention replaces @query).
  const pendingCaret = React.useRef<number | null>(null);

  const mentionItems = React.useMemo(
    () => (mention ? filterMentions(mentionables ?? [], mention.query).slice(0, 6) : []),
    [mention, mentionables],
  );
  // Stay open with a "no matches" row rather than vanishing: a picker that
  // silently disappears reads as broken, when the honest answer is that nobody
  // matched what was typed.
  const mentionOpen = mention !== null && Boolean(mentionables?.length);

  const detectMention = React.useCallback(
    (text: string, caret: number) => {
      setMention(mentionables && mentionables.length ? findActiveMention(text, caret) : null);
      setMentionIndex(0);
    },
    [mentionables],
  );

  const pickMention = React.useCallback(
    (item: MentionItem | undefined) => {
      const active = mention;
      if (!active || !item) return;
      const caret = textareaRef.current?.selectionStart ?? value.length;
      const result = applyMention(value, active, caret, item);
      picked.current.set(item.id, item);
      pendingCaret.current = result.caret;
      onValueChange(result.text);
      setMention(null);
    },
    [mention, onValueChange, value],
  );

  // Restore the caret after a mention insert (the value is controlled).
  React.useEffect(() => {
    if (pendingCaret.current == null || !textareaRef.current) return;
    const pos = pendingCaret.current;
    pendingCaret.current = null;
    textareaRef.current.focus();
    textareaRef.current.setSelectionRange(pos, pos);
  }, [value]);

  const submit = React.useCallback(() => {
    if (!canSubmit) return;
    const text = value.trim();
    const mentionUserIds = resolveMentionIds(text, picked.current);
    onSubmit(text, mentionUserIds);
    picked.current.clear();
    setMention(null);
    textareaRef.current?.focus();
  }, [canSubmit, onSubmit, value]);

  React.useEffect(() => {
    if (!disabled) textareaRef.current?.focus();
  }, [disabled]);

  // Focus on demand: a new chat, or a reply the user just picked. Deferred a
  // tick so it lands after the surrounding layout change (the reply banner
  // appearing, the transcript being replaced).
  React.useEffect(() => {
    if (disabled || focusSignal === undefined) return;
    const handle = setTimeout(() => textareaRef.current?.focus(), 0);
    return () => clearTimeout(handle);
  }, [disabled, focusSignal]);

  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 144)}px`;
  }, [value]);

  // Object URLs for image thumbnails; revoked when the staged set changes.
  const previews = React.useMemo(
    () =>
      files.map((file, originalIndex) => {
        const image = isImageFile(file);
        return { file, image, originalIndex, url: image ? URL.createObjectURL(file) : null };
      }),
    [files],
  );
  React.useEffect(
    () => () => {
      previews.forEach((preview) => preview.url && URL.revokeObjectURL(preview.url));
    },
    [previews],
  );
  // Images first, keeping each file's original index for removal.
  const ordered = React.useMemo(
    () => [...previews].sort((a, b) => Number(b.image) - Number(a.image)),
    [previews],
  );

  const handlePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    if (picked.length) onPickFiles?.(picked);
    event.target.value = ""; // allow re-picking the same file
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!onPickFiles) return;
    const images = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
    if (images.length) {
      event.preventDefault();
      onPickFiles(images);
    }
  };

  // The @ button: open the picker as if "@" had been typed at the caret.
  const startMention = () => {
    const textarea = textareaRef.current;
    const caret = textarea?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const insert = before === "" || /\s$/.test(before) ? "@" : " @";
    const next = before + insert + value.slice(caret);
    const nextCaret = caret + insert.length;
    pendingCaret.current = nextCaret;
    onValueChange(next);
    detectMention(next, nextCaret);
  };

  const finishRecording = (text: string) => {
    setRecording(false);
    if (text) onValueChange(appendText(value, text));
    // Refocus after the recorder unmounts.
    setTimeout(() => textareaRef.current?.focus(), 0);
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
          "relative flex flex-col gap-1.5 rounded-[1.6rem] border border-black/[0.05] bg-card p-2 shadow-soft transition-[border-color,box-shadow] duration-200 focus-within:border-brand-500/60 focus-within:shadow-float dark:border-white/[0.06]",
          disabled && "opacity-64",
        )}
      >
        {mentionOpen ? (
          <div className="absolute inset-x-1 bottom-full z-20 mb-1.5 overflow-hidden rounded-2xl border border-border bg-popover py-1 shadow-float">
            {mentionItems.length === 0 ? (
              <div className="px-2.5 py-1.5 text-muted-foreground text-sm">
                No one matching “{mention?.query}”
              </div>
            ) : null}
            {mentionItems.map((item, i) => (
              <button
                className={cn(
                  "flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm",
                  i === mentionIndex ? "bg-accent" : "hover:bg-accent/50",
                )}
                key={item.id}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pickMention(item);
                }}
                onMouseEnter={() => setMentionIndex(i)}
                type="button"
              >
                {item.isAgent ? (
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary">
                    <BotIcon className="size-3.5" />
                  </span>
                ) : (
                  <Avatar className="size-6 shrink-0">
                    {item.avatarUrl ? <AvatarImage alt={item.name} src={item.avatarUrl} /> : null}
                    <AvatarFallback className="text-[10px]">{mentionInitials(item.name)}</AvatarFallback>
                  </Avatar>
                )}
                <span className="min-w-0 truncate">{item.name}</span>
                {item.isAgent ? (
                  <span className="ml-auto shrink-0 text-muted-foreground text-xs">assistant</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
        {files.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 px-1 pt-1">
            {ordered.map((preview) =>
              preview.image && preview.url ? (
                <span className="group relative" key={`${preview.file.name}-${preview.originalIndex}`}>
                  <button
                    aria-label={`Preview ${preview.file.name}`}
                    className="block size-14 cursor-zoom-in overflow-hidden rounded-lg border border-border/72"
                    onClick={() => setLightboxSrc(preview.url)}
                    type="button"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img alt={preview.file.name} className="size-full object-cover" src={preview.url} />
                  </button>
                  {onRemoveFile ? (
                    <button
                      aria-label={`Remove ${preview.file.name}`}
                      className="-right-1.5 -top-1.5 absolute flex size-5 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm hover:text-foreground [&_svg]:size-3"
                      onClick={() => onRemoveFile(preview.originalIndex)}
                      type="button"
                    >
                      <XIcon />
                    </button>
                  ) : null}
                </span>
              ) : (
                <span
                  className="flex max-w-52 items-center gap-1.5 rounded-lg border border-border/72 bg-muted/48 py-1 pr-1 pl-2 text-xs"
                  key={`${preview.file.name}-${preview.originalIndex}`}
                >
                  <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate">{preview.file.name}</span>
                  <span className="shrink-0 text-muted-foreground">{formatBytes(preview.file.size)}</span>
                  {onRemoveFile ? (
                    <button
                      aria-label={`Remove ${preview.file.name}`}
                      className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground [&_svg]:size-3"
                      onClick={() => onRemoveFile(preview.originalIndex)}
                      type="button"
                    >
                      <XIcon />
                    </button>
                  ) : null}
                </span>
              ),
            )}
          </div>
        ) : null}

        {recording && onTranscribe ? (
          <AgentVoiceRecorder
            maxSeconds={voiceMaxSeconds}
            onCancel={() => {
              setRecording(false);
              setTimeout(() => textareaRef.current?.focus(), 0);
            }}
            onDone={finishRecording}
            onError={(message) => onError?.(message)}
            transcribe={onTranscribe}
          />
        ) : (
          <div className="flex flex-col gap-1">
            <textarea
              className="max-h-36 min-h-10 w-full resize-none bg-transparent px-2.5 pt-1.5 text-[14.5px] text-foreground leading-relaxed outline-none placeholder:text-muted-foreground/70"
              disabled={disabled}
              onChange={(event) => {
                onValueChange(event.target.value);
                detectMention(event.target.value, event.target.selectionStart ?? event.target.value.length);
              }}
              onClick={(event) => detectMention(value, event.currentTarget.selectionStart ?? value.length)}
              onKeyDown={(event) => {
                if (mentionOpen) {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setMention(null);
                    return;
                  }
                }
                // Navigation/selection only when there is something to select —
                // otherwise Enter must still send the message.
                if (mentionOpen && mentionItems.length > 0) {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setMentionIndex((i) => (i + 1) % mentionItems.length);
                    return;
                  }
                  if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setMentionIndex((i) => (i - 1 + mentionItems.length) % mentionItems.length);
                    return;
                  }
                  if (event.key === "Enter" || event.key === "Tab") {
                    event.preventDefault();
                    pickMention(mentionItems[Math.min(mentionIndex, mentionItems.length - 1)]);
                    return;
                  }
                }
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
              onKeyUp={(event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                  detectMention(value, event.currentTarget.selectionStart ?? value.length);
                }
              }}
              onPaste={onPickFiles ? handlePaste : undefined}
              placeholder={placeholder}
              ref={textareaRef}
              rows={1}
              value={value}
            />

            <div className="flex items-center gap-1">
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
                  <button
                    aria-label="Attach files"
                    className={TOOL_BUTTON}
                    disabled={disabled}
                    onClick={() => inputRef.current?.click()}
                    title="Attach files"
                    type="button"
                  >
                    <PaperclipIcon />
                  </button>
                </>
              ) : null}
              {mentionables?.length ? (
                <button
                  aria-label="Mention someone"
                  className={TOOL_BUTTON}
                  disabled={disabled}
                  onClick={startMention}
                  title="Mention someone"
                  type="button"
                >
                  <AtSignIcon />
                </button>
              ) : null}

              <div className="ml-auto flex items-center gap-1.5">
                {voiceAvailable ? (
                  <button
                    aria-label="Record voice"
                    className={TOOL_BUTTON}
                    disabled={disabled}
                    onClick={() => setRecording(true)}
                    title="Record voice"
                    type="button"
                  >
                    <MicIcon />
                  </button>
                ) : null}

                {busy && onStop ? (
                  <button
                    aria-label="Stop"
                    className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-[scale] duration-200 active:scale-95 [&_svg]:size-3.5"
                    onClick={onStop}
                    title="Stop"
                    type="button"
                  >
                    <SquareIcon className="fill-current" />
                  </button>
                ) : (
                  <button
                    aria-label="Send message"
                    className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-linear-to-b from-brand-600 to-brand-700 text-brand-ink shadow-[0_6px_14px_-8px_var(--brand-700)] transition-[scale,opacity] duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-[18px]"
                    disabled={!canSubmit}
                    type="submit"
                  >
                    <ArrowUpIcon />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <AgentImageLightbox onClose={() => setLightboxSrc(null)} src={lightboxSrc} />
    </form>
  );
}
