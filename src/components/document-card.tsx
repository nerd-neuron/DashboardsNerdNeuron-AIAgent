"use client";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  cn,
  Skeleton,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@nerdneuron/ui-react";
import {
  DownloadIcon,
  FileTextIcon,
  HistoryIcon,
  Maximize2Icon,
  PlusIcon,
  RotateCcwIcon,
  SaveIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import * as React from "react";

import { useAgentApi } from "../api-context";
import { normalizeGrid, parseCsv, parseMarkdownTable, toCsv } from "../csv";
import { formatBytes } from "../file-support";
import { formatDayTime } from "../message-time";
import type { AgentDocument, DocumentBlock, DocumentVersion } from "../types";

/** Rows the editor will render at once. Past this, the grid is the wrong tool
 *  and the file wants a spreadsheet — editing stays available on what is shown. */
const MAX_EDITABLE_ROWS = 500;

function DownloadButton({
  filename,
  size = "sm",
  url,
}: {
  filename: string;
  size?: "sm" | "icon-sm";
  url?: string | null;
}) {
  if (!url) {
    return (
      <Button disabled size={size} variant="outline">
        {size === "icon-sm" ? <DownloadIcon /> : <><DownloadIcon /> Download</>}
      </Button>
    );
  }
  return (
    <Button
      render={
        // eslint-disable-next-line jsx-a11y/anchor-has-content
        <a download={filename} href={url} rel="noopener noreferrer" target="_blank" />
      }
      size={size}
      variant={size === "icon-sm" ? "outline" : "default"}
    >
      <DownloadIcon />
      {size === "icon-sm" ? null : "Download"}
    </Button>
  );
}

// --------------------------------------------------------------- CSV editing

/**
 * The CSV as a table you can actually work in: click a cell to edit it, Tab
 * across, Enter down, add or remove rows. Only the focused cell becomes an
 * input — a grid of hundreds of live inputs is slow and makes the whole file
 * look like a form.
 */
function CsvGrid({
  grid,
  onChange,
  readOnly,
}: {
  grid: string[][];
  onChange: (next: string[][]) => void;
  readOnly: boolean;
}) {
  const [editing, setEditing] = React.useState<{ row: number; col: number } | null>(null);
  const [draft, setDraft] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const header = grid[0] ?? [];
  const body = grid.slice(1);
  const shown = body.slice(0, MAX_EDITABLE_ROWS);
  const hidden = body.length - shown.length;

  React.useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const openCell = (row: number, col: number) => {
    if (readOnly) return;
    setDraft(grid[row]?.[col] ?? "");
    setEditing({ col, row });
  };

  const commit = (move?: "right" | "down") => {
    if (!editing) return;
    const next = grid.map((row) => [...row]);
    next[editing.row][editing.col] = draft;
    onChange(next);
    if (move === "right" && editing.col + 1 < header.length) openCell(editing.row, editing.col + 1);
    else if (move === "down" && editing.row + 1 < grid.length) openCell(editing.row + 1, editing.col);
    else setEditing(null);
  };

  const addRow = () => onChange([...grid, Array(Math.max(header.length, 1)).fill("")]);
  const removeRow = (index: number) => onChange(grid.filter((_, i) => i !== index));

  return (
    <div className="w-full">
      <div className="w-full overflow-x-auto rounded-xl border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-right text-muted-foreground">#</TableHead>
              {header.map((cell, col) => (
                <TableHead
                  className={cn(!readOnly && "cursor-text")}
                  key={`h-${col}`}
                  onClick={() => openCell(0, col)}
                >
                  {editing?.row === 0 && editing.col === col ? (
                    <CellInput
                      draft={draft}
                      inputRef={inputRef}
                      onCancel={() => setEditing(null)}
                      onChange={setDraft}
                      onCommit={commit}
                    />
                  ) : (
                    cell || <span className="text-muted-foreground">—</span>
                  )}
                </TableHead>
              ))}
              {readOnly ? null : <TableHead className="w-10" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((row, index) => {
              const rowIndex = index + 1; // grid coordinates include the header
              return (
                <TableRow key={`r-${rowIndex}`}>
                  <TableCell className="text-right text-muted-foreground text-xs tabular-nums">{rowIndex}</TableCell>
                  {header.map((_, col) => (
                    <TableCell
                      className={cn("align-top", !readOnly && "cursor-text")}
                      key={`c-${rowIndex}-${col}`}
                      onClick={() => openCell(rowIndex, col)}
                    >
                      {editing?.row === rowIndex && editing.col === col ? (
                        <CellInput
                          draft={draft}
                          inputRef={inputRef}
                          onCancel={() => setEditing(null)}
                          onChange={setDraft}
                          onCommit={commit}
                        />
                      ) : (
                        row[col] || <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  ))}
                  {readOnly ? null : (
                    <TableCell>
                      <Button
                        aria-label={`Delete row ${rowIndex}`}
                        onClick={() => removeRow(rowIndex)}
                        size="icon-sm"
                        variant="ghost"
                      >
                        <Trash2Icon />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <div className="mt-2 flex items-center gap-2">
        {readOnly ? null : (
          <Button onClick={addRow} size="sm" variant="outline">
            <PlusIcon /> Add row
          </Button>
        )}
        <span className="text-muted-foreground text-xs">
          {body.length} row{body.length === 1 ? "" : "s"}
          {hidden > 0 ? ` · +${hidden} more not shown — download the file for all of them` : ""}
        </span>
      </div>
    </div>
  );
}

function CellInput({
  draft,
  inputRef,
  onCancel,
  onChange,
  onCommit,
}: {
  draft: string;
  inputRef: React.MutableRefObject<HTMLInputElement | null>;
  onCancel: () => void;
  onChange: (value: string) => void;
  onCommit: (move?: "right" | "down") => void;
}) {
  return (
    <input
      className="w-full min-w-24 rounded-md border border-primary bg-background px-1.5 py-1 text-sm outline-none"
      onBlur={() => onCommit()}
      onChange={(event) => onChange(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onCommit("down");
        } else if (event.key === "Tab") {
          event.preventDefault();
          onCommit("right");
        } else if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
      ref={inputRef}
      value={draft}
    />
  );
}

// ------------------------------------------------------------------- history

/** Two-letter initials, for an author with no picture. */
function initials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

function VersionHistory({
  busy,
  onRestore,
  versions,
}: {
  busy: boolean;
  onRestore?: (version: number) => void;
  versions: DocumentVersion[] | null;
}) {
  if (versions === null) {
    return (
      <div aria-busy="true" aria-label="Loading history" className="flex flex-col gap-3 p-4" role="status">
        {[0, 1, 2].map((row) => (
          <div className="flex items-center gap-3" key={row}>
            <Skeleton className="size-7 flex-none rounded-full" />
            <Skeleton className="h-3 rounded-full" style={{ width: `${62 - row * 12}%` }} />
            <Skeleton className="ml-auto h-3 w-14 rounded-full" />
          </div>
        ))}
      </div>
    );
  }
  if (versions.length === 0) {
    return <p className="p-4 text-muted-foreground text-sm">No history yet.</p>;
  }
  return (
    <ul className="divide-y divide-border/72">
      {versions.map((entry) => (
        <li className="flex items-start gap-2 px-3 py-2.5" key={entry.version}>
          {/* Who edited, as a face. In a shared conversation the history is the
              record of who touched the file, and a name alone is slower to scan. */}
          <Avatar className="mt-0.5 size-6 shrink-0">
            {entry.author_avatar_url ? (
              <AvatarImage alt={entry.author} src={entry.author_avatar_url} />
            ) : null}
            <AvatarFallback className="text-[9px]">
              {entry.source === "agent" ? <SparklesIcon className="size-3" /> : initials(entry.author)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-sm">v{entry.version}</span>
              {entry.is_current ? <Badge variant="secondary">Current</Badge> : null}
            </div>
            <div className="truncate text-muted-foreground text-xs">
              {entry.author} · {formatDayTime(entry.created_at)}
            </div>
            <div className="text-muted-foreground text-xs">{entry.summary}</div>
          </div>
          {entry.is_current || !onRestore ? null : (
            <Button disabled={busy} onClick={() => onRestore(entry.version)} size="sm" variant="outline">
              <RotateCcwIcon /> Restore
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

// -------------------------------------------------------------------- viewer

/**
 * Fullscreen document view. CSV and text files open in an editor (with a saved
 * history behind them); DOCX/PDF are rendered binaries, so they stay a preview
 * plus a download.
 */
function DocumentViewer({ block, onClose }: { block: DocumentBlock; onClose: () => void }) {
  const api = useAgentApi();
  const [document, setDocument] = React.useState<AgentDocument | null>(null);
  const [grid, setGrid] = React.useState<string[][] | null>(null);
  const [text, setText] = React.useState<string>("");
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [versions, setVersions] = React.useState<DocumentVersion[] | null>(null);

  const isCsv = (document?.format ?? block.format) === "csv";
  const canEdit = Boolean(document?.can_edit);

  const load = React.useCallback(
    (content: string) => {
      if ((document?.format ?? block.format) === "csv") setGrid(normalizeGrid(parseCsv(content)));
      else setText(content);
      setDirty(false);
    },
    [block.format, document?.format],
  );

  // Pull the live body: the block was written when the message was, and the
  // file may have been edited since (by anyone in a shared conversation).
  React.useEffect(() => {
    let cancelled = false;
    if (!api) {
      if (block.format === "csv") setGrid(normalizeGrid(parseCsv(block.preview ?? "")));
      else setText(block.preview ?? "");
      return;
    }
    api
      .getDocument(block.document_id)
      .then((result) => {
        if (cancelled) return;
        setDocument(result.document);
        if (result.document.format === "csv") setGrid(normalizeGrid(parseCsv(result.content)));
        else setText(result.content);
        setDirty(false);
      })
      .catch(() => {
        if (cancelled) return;
        // Fall back to the stored preview rather than an empty screen.
        if (block.format === "csv") setGrid(normalizeGrid(parseCsv(block.preview ?? "")));
        else setText(block.preview ?? "");
        setError("Could not load the latest version — showing the preview.");
      });
    return () => {
      cancelled = true;
    };
  }, [api, block.document_id, block.format, block.preview]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !dirty) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dirty, onClose]);

  const currentContent = () => (isCsv ? toCsv(grid ?? []) : text);

  const refreshHistory = React.useCallback(() => {
    if (!api) return;
    setVersions(null);
    api
      .listDocumentVersions(block.document_id)
      .then((result) => setVersions(result.versions))
      .catch(() => setVersions([]));
  }, [api, block.document_id]);

  const toggleHistory = () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next) refreshHistory();
  };

  const save = async () => {
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.saveDocument(block.document_id, currentContent());
      setDocument(result.document);
      setDirty(false);
      if (historyOpen) refreshHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the file.");
    } finally {
      setBusy(false);
    }
  };

  const restore = async (version: number) => {
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.restoreDocumentVersion(block.document_id, version);
      setDocument(result.document);
      if (typeof result.content === "string") load(result.content);
      refreshHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore that version.");
    } finally {
      setBusy(false);
    }
  };

  const title = document?.title || block.title || document?.filename || block.filename;
  const format = document?.format ?? block.format;
  const sizeBytes = document?.size_bytes ?? block.size_bytes;
  const version = document?.version ?? block.version ?? 1;

  return (
    <div aria-modal="true" className="fixed inset-0 z-[60] flex flex-col bg-background" role="dialog">
      <div className="flex shrink-0 items-center gap-2 border-border/72 border-b px-4 py-3">
        <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium text-sm">{title}</div>
          <div className="text-muted-foreground text-xs">
            <span className="uppercase">{format}</span>
            {sizeBytes ? ` · ${formatBytes(sizeBytes)}` : ""}
            {version > 1 ? ` · v${version}` : ""}
            {dirty ? " · unsaved changes" : ""}
          </div>
        </div>
        {api ? (
          <Button aria-label="Version history" onClick={toggleHistory} size="sm" variant={historyOpen ? "secondary" : "ghost"}>
            <HistoryIcon /> History
          </Button>
        ) : null}
        {canEdit ? (
          <Button disabled={!dirty || busy} onClick={save} size="sm">
            {busy ? <Spinner className="size-4" /> : <SaveIcon />} Save
          </Button>
        ) : null}
        <DownloadButton filename={document?.filename ?? block.filename} url={document?.download_url ?? block.download_url} />
        <Button aria-label="Close preview" onClick={onClose} size="icon-sm" variant="ghost">
          <XIcon />
        </Button>
      </div>

      {error ? <p className="shrink-0 bg-destructive/8 px-4 py-2 text-destructive text-xs">{error}</p> : null}

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {isCsv ? (
            grid === null ? (
              <div aria-busy="true" aria-label="Loading the table" className="flex flex-col gap-2" role="status">
                {[0, 1, 2, 3, 4, 5].map((row) => (
                  <div className="grid grid-cols-4 gap-3" key={row}>
                    {[0, 1, 2, 3].map((cell) => (
                      <Skeleton className={row === 0 ? "h-4 rounded-md" : "h-3 rounded-full"} key={cell} />
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <CsvGrid
                grid={grid}
                onChange={(next) => {
                  setGrid(next);
                  setDirty(true);
                }}
                readOnly={!canEdit}
              />
            )
          ) : canEdit ? (
            <Textarea
              className="min-h-[60vh] font-mono text-xs"
              onChange={(event) => {
                setText(event.target.value);
                setDirty(true);
              }}
              value={text}
            />
          ) : (
            <pre className="mx-auto max-w-3xl whitespace-pre-wrap break-words font-mono text-foreground text-xs leading-relaxed">
              {text || block.preview || "(no preview available — download to view)"}
              {block.preview_truncated && !text ? "\n\n… preview truncated. Download for the full file." : ""}
            </pre>
          )}
        </div>
        {historyOpen ? (
          <aside className="w-72 shrink-0 overflow-auto border-border/72 border-l">
            <div className="border-border/72 border-b px-3 py-2 font-medium text-sm">Change history</div>
            <VersionHistory busy={busy} onRestore={canEdit ? restore : undefined} versions={versions} />
          </aside>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------- card

/** How many data rows the in-chat preview shows before deferring to the editor. */
const PREVIEW_ROWS = 3;

/**
 * A compact preview of a CSV: the first rows as a real table. Whole rows only —
 * a clipped half-row reads as a rendering bug, and the count below says plainly
 * how much more is in there.
 */
function CsvPreview({ format, text, truncated }: { format?: string; text: string; truncated?: boolean }) {
  // A PDF/Word export is built from a Markdown table, so its preview is pipe
  // text. Parse that too — the point of the preview is to look like the file.
  const grid = React.useMemo(() => {
    const markdown = format && format !== "csv" ? parseMarkdownTable(text) : null;
    return normalizeGrid(markdown ?? parseCsv(text));
  }, [format, text]);
  if (grid.length === 0) return null;
  const [header, ...body] = grid;
  const shown = body.slice(0, PREVIEW_ROWS);
  const hidden = body.length - shown.length;

  return (
    <div>
      <div className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              {header.map((cell, index) => (
                <TableHead className="whitespace-nowrap" key={`ph-${index}`}>
                  {cell}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((row, rowIndex) => (
              <TableRow key={`pr-${rowIndex}`}>
                {header.map((_, col) => (
                  <TableCell className="whitespace-nowrap" key={`pc-${rowIndex}-${col}`}>
                    {row[col] || "—"}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {hidden > 0 || truncated ? (
        <p className="px-3 py-1.5 text-muted-foreground text-xs">
          {truncated ? "More rows in the file" : `+${hidden} more row${hidden === 1 ? "" : "s"}`} — open to see them all
        </p>
      ) : null}
    </div>
  );
}

/**
 * A generated document in the transcript: a compact card with a preview (a real
 * table for CSVs), an expand button that opens the editor, and a download.
 */
export function DocumentCard({ block }: { block: DocumentBlock }) {
  const [open, setOpen] = React.useState(false);
  const preview = block.preview || "";
  // Show a table whenever the content IS a table, whatever the file extension:
  // a CSV, or the Markdown table a PDF/Word export was built from.
  const asTable = block.format === "csv" || parseMarkdownTable(preview) !== null;
  const previewLines = preview.split("\n").slice(0, 6).join("\n");
  const version = block.version ?? 1;

  return (
    <div className="w-full max-w-full overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
      <div className="flex items-center gap-2 border-border/72 border-b px-3 py-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary [&_svg]:size-4">
          <FileTextIcon />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium text-sm">{block.title || block.filename}</div>
          <div className="text-muted-foreground text-xs">
            <span className="uppercase">{block.format}</span>
            {block.size_bytes ? ` · ${formatBytes(block.size_bytes)}` : ""}
            {version > 1 ? ` · edited (v${version})` : ""}
          </div>
        </div>
        <Button aria-label="Open document" onClick={() => setOpen(true)} size="icon-sm" variant="ghost">
          <Maximize2Icon />
        </Button>
        <DownloadButton filename={block.filename} size="icon-sm" url={block.download_url} />
      </div>
      {preview ? (
        <button
          className="block w-full cursor-pointer text-left transition-colors hover:bg-accent/40"
          onClick={() => setOpen(true)}
          type="button"
        >
          {asTable ? (
            <CsvPreview format={block.format} text={preview} truncated={block.preview_truncated} />
          ) : (
            <pre className="max-h-28 overflow-hidden whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11px] text-muted-foreground leading-snug">
              {previewLines}
            </pre>
          )}
        </button>
      ) : null}
      {open ? <DocumentViewer block={block} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
