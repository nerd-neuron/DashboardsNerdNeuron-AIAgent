"use client";

import { Button, ScrollArea, Skeleton } from "@momentumworld/ui-react";
import { ArrowLeftIcon, DownloadIcon, FileTextIcon, MessageSquareTextIcon } from "lucide-react";
import * as React from "react";

import type { ConversationFile, ConversationParticipant } from "../types";

export interface FilesTabProps {
  files: ConversationFile[];
  participants: ConversationParticipant[];
  loading: boolean;
  onBack: () => void;
  onJumpToMessage: (messageId: string) => void;
}

/** "3d ago" / "2h ago" / "just now" from an ISO timestamp. */
function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.floor((Date.now() - then) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function humanSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/**
 * Per-conversation Files tab (design §6): every uploaded / generated file in one
 * place — name, who added it, when, size — with download and jump-to-message.
 * Access follows the conversation: the backend only returns files the caller may
 * see, so this list is already permission-scoped.
 */
export function FilesTab({ files, loading, onBack, onJumpToMessage, participants }: FilesTabProps) {
  const nameById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const participant of participants) map.set(participant.user_id, participant.name);
    return map;
  }, [participants]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-border/60 border-b px-3 py-2">
        <Button aria-label="Back to chat" onClick={onBack} size="icon-sm" variant="ghost">
          <ArrowLeftIcon />
        </Button>
        <div className="font-medium text-sm">Files</div>
        {!loading ? <div className="ml-auto text-muted-foreground text-xs">{files.length}</div> : null}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 p-2">
          {loading ? (
            [0, 1, 2].map((i) => <Skeleton className="h-12 w-full rounded-lg" key={i} />)
          ) : files.length === 0 ? (
            <p className="p-6 text-center text-muted-foreground text-sm">No files in this conversation yet.</p>
          ) : (
            files.map((file) => {
              const uploader = file.uploaded_by ? nameById.get(file.uploaded_by) : null;
              const meta = [uploader, humanSize(file.size_bytes), relativeTime(file.created_at)]
                .filter(Boolean)
                .join(" · ");
              return (
                <div className="flex items-center gap-2.5 rounded-lg border border-border/60 p-2" key={file.id}>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    <FileTextIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-sm">{file.filename}</div>
                    {meta ? <div className="truncate text-muted-foreground text-xs">{meta}</div> : null}
                  </div>
                  {file.message_id ? (
                    <Button
                      aria-label="Go to message"
                      onClick={() => file.message_id && onJumpToMessage(file.message_id)}
                      size="icon-sm"
                      variant="ghost"
                    >
                      <MessageSquareTextIcon />
                    </Button>
                  ) : null}
                  {file.url ? (
                    <a
                      aria-label={`Download ${file.filename}`}
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-4"
                      download
                      href={file.url}
                      rel="noreferrer"
                      target="_blank"
                    >
                      <DownloadIcon />
                    </a>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
