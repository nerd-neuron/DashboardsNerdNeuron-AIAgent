"use client";

import { Avatar, AvatarFallback, AvatarImage, Button, cn, Input, ScrollArea, Skeleton } from "@momentumworld/ui-react";
import { ArrowLeftIcon, FileTextIcon, GlobeIcon, LockIcon, SearchIcon } from "lucide-react";
import * as React from "react";

import { mentionInitials } from "../mention";
import type { SearchResult } from "../types";

export interface SearchViewProps {
  onBack: () => void;
  /** Open a result (jump to `messageSeq` once loaded, when the backend supplies it). */
  onOpen: (conversationId: string, messageSeq?: number | null) => void;
  onSearch: (query: string) => Promise<SearchResult[]>;
}

type VisibilityFilter = "all" | "private" | "public";

/** "3d ago" from an ISO timestamp. */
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

/** Wrap case-insensitive literal matches of `query` in <mark>. (Persian-normalized
 *  matching happens server-side; highlight is a best-effort literal pass.) */
function highlight(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const ql = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let from = 0;
  let key = 0;
  let i = lower.indexOf(ql, from);
  while (i !== -1) {
    if (i > from) parts.push(text.slice(from, i));
    parts.push(
      <mark className="rounded bg-primary/20 text-foreground" key={key}>
        {text.slice(i, i + q.length)}
      </mark>,
    );
    key += 1;
    from = i + q.length;
    i = lower.indexOf(ql, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts.length ? parts : text;
}

const FILTERS: { label: string; value: VisibilityFilter }[] = [
  { label: "All", value: "all" },
  { label: "Private", value: "private" },
  { label: "Public", value: "public" },
];

/**
 * Search across the caller's conversations and messages (design §13). Results
 * show the conversation title, a matched snippet (highlighted), participant
 * avatars for public chats, and any matched filename. Permission scoping is done
 * in the backend query, so this only ever shows what the caller may see. The
 * private/public filter is applied client-side over what came back.
 */
export function SearchView({ onBack, onOpen, onSearch }: SearchViewProps) {
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<SearchResult[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [filter, setFilter] = React.useState<VisibilityFilter>("all");

  React.useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let cancelled = false;
    const handle = setTimeout(() => {
      void onSearch(q).then((r) => {
        if (!cancelled) {
          setResults(r);
          setLoading(false);
        }
      });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [query, onSearch]);

  const shown = React.useMemo(
    () => (filter === "all" ? results : results.filter((r) => r.visibility === filter)),
    [filter, results],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-border/60 border-b px-3 py-2">
        <Button aria-label="Back to chat" onClick={onBack} size="icon-sm" variant="ghost">
          <ArrowLeftIcon />
        </Button>
        <div className="relative flex-1">
          <SearchIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2 size-4 text-muted-foreground" />
          {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
          <Input
            autoFocus
            className="pl-7"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search conversations and messages…"
            value={query}
          />
        </div>
      </div>

      <div className="flex items-center gap-1 border-border/60 border-b px-3 py-1.5">
        {FILTERS.map((f) => (
          <button
            className={cn(
              "rounded-full px-2.5 py-0.5 text-xs",
              filter === f.value
                ? "bg-primary/12 font-medium text-primary"
                : "text-muted-foreground hover:bg-accent",
            )}
            key={f.value}
            onClick={() => setFilter(f.value)}
            type="button"
          >
            {f.label}
          </button>
        ))}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 p-2">
          {loading ? (
            [0, 1, 2].map((i) => <Skeleton className="h-14 w-full rounded-lg" key={i} />)
          ) : !query.trim() ? (
            <p className="p-6 text-center text-muted-foreground text-sm">
              Search across every conversation you can see.
            </p>
          ) : shown.length === 0 ? (
            <p className="p-6 text-center text-muted-foreground text-sm">No results for “{query.trim()}”.</p>
          ) : (
            shown.map((result) => (
              <button
                className="flex flex-col gap-1 rounded-lg border border-border/60 p-2.5 text-left hover:bg-accent/50"
                key={`${result.conversation_id}-${result.message_id ?? "conv"}`}
                onClick={() => onOpen(result.conversation_id, result.message_seq)}
                type="button"
              >
                <div className="flex items-center gap-1.5">
                  {result.visibility === "public" ? (
                    <GlobeIcon className="size-3.5 shrink-0 text-primary" />
                  ) : (
                    <LockIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium text-sm">
                    {highlight(result.title || "Untitled", query)}
                  </span>
                  <span className="shrink-0 text-muted-foreground text-xs">{relativeTime(result.updated_at)}</span>
                </div>
                {result.snippet ? (
                  <p className="line-clamp-2 text-muted-foreground text-xs">{highlight(result.snippet, query)}</p>
                ) : null}
                {result.matched_filename ? (
                  <span className="flex items-center gap-1 text-muted-foreground text-xs">
                    <FileTextIcon className="size-3" />
                    {highlight(result.matched_filename, query)}
                  </span>
                ) : null}
                {result.participants && result.participants.length ? (
                  <div className="-space-x-1.5 mt-0.5 flex">
                    {result.participants.slice(0, 5).map((participant, i) => (
                      <Avatar className="size-5 ring-1 ring-background" key={`${participant.name}-${i}`}>
                        {participant.avatar_url ? (
                          <AvatarImage alt={participant.name} src={participant.avatar_url} />
                        ) : null}
                        <AvatarFallback className="text-[8px]">{mentionInitials(participant.name)}</AvatarFallback>
                      </Avatar>
                    ))}
                  </div>
                ) : null}
              </button>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
