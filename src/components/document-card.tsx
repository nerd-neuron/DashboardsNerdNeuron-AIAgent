"use client";

import { Button, cn } from "@cntyclub/ui-react";
import { DownloadIcon, FileTextIcon, Maximize2Icon, XIcon } from "lucide-react";
import * as React from "react";

import { formatBytes } from "../file-support";
import type { DocumentBlock } from "../types";

function DownloadButton({ block, size = "sm" }: { block: DocumentBlock; size?: "sm" | "icon-sm" }) {
  if (!block.download_url) {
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
        <a download={block.filename} href={block.download_url} rel="noopener noreferrer" target="_blank" />
      }
      size={size}
      variant={size === "icon-sm" ? "outline" : "default"}
    >
      <DownloadIcon />
      {size === "icon-sm" ? null : "Download"}
    </Button>
  );
}

/** Fullscreen preview overlay (viewport-fixed) with a download action. */
function DocumentViewer({ block, onClose }: { block: DocumentBlock; onClose: () => void }) {
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div aria-modal="true" className="fixed inset-0 z-[60] flex flex-col bg-background" role="dialog">
      <div className="flex shrink-0 items-center gap-2 border-border/72 border-b px-4 py-3">
        <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium text-sm">{block.title || block.filename}</div>
          <div className="text-muted-foreground text-xs uppercase">
            {block.format}
            {block.size_bytes ? ` · ${formatBytes(block.size_bytes)}` : ""}
          </div>
        </div>
        <DownloadButton block={block} />
        <Button aria-label="Close preview" onClick={onClose} size="icon-sm" variant="ghost">
          <XIcon />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <pre className="mx-auto max-w-3xl whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground">
          {block.preview || "(no preview available — download to view)"}
          {block.preview_truncated ? "\n\n… preview truncated. Download for the full file." : ""}
        </pre>
      </div>
    </div>
  );
}

/**
 * Renders a generated document: a compact card with a short preview, an
 * expand-to-fullscreen button, and a download button. Clicking the preview or
 * expand opens the fullscreen viewer (download sits top-right there too).
 */
export function DocumentCard({ block }: { block: DocumentBlock }) {
  const [open, setOpen] = React.useState(false);
  const previewLines = (block.preview || "").split("\n").slice(0, 6).join("\n");

  return (
    <div className="w-full max-w-full overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <div className="flex items-center gap-2 border-border/72 border-b px-3 py-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary [&_svg]:size-4">
          <FileTextIcon />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium text-sm">{block.title || block.filename}</div>
          <div className="text-muted-foreground text-xs uppercase">
            {block.format}
            {block.size_bytes ? ` · ${formatBytes(block.size_bytes)}` : ""}
          </div>
        </div>
        <Button aria-label="Preview" onClick={() => setOpen(true)} size="icon-sm" variant="ghost">
          <Maximize2Icon />
        </Button>
        <DownloadButton block={block} size="icon-sm" />
      </div>
      {previewLines ? (
        <button
          className={cn(
            "block w-full cursor-pointer px-3 py-2 text-left transition-colors hover:bg-accent/40",
          )}
          onClick={() => setOpen(true)}
          type="button"
        >
          <pre className="max-h-28 overflow-hidden whitespace-pre-wrap break-words font-mono text-[11px] leading-snug text-muted-foreground">
            {previewLines}
          </pre>
        </button>
      ) : null}
      {open ? <DocumentViewer block={block} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
