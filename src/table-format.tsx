"use client";

import * as React from "react";

import type { TableBlock } from "./types";

/**
 * Turns a raw result-table block from the backend into something a person
 * actually wants to read:
 *
 * - drops plumbing columns (ids, slugs, foreign-key refs, s3 keys, embeddings)
 *   that mean nothing to a human,
 * - renders image URLs as thumbnails and other URLs as links,
 * - flattens nested objects/arrays (e.g. `{"total": 247, "customer": 0}` or
 *   `[{"id": …, "name": "SaaS"}]`) into a readable phrase instead of raw JSON,
 * - surfaces the identity columns (name/title/email) first.
 *
 * All of this is presentation-only and lives in the widget on purpose: the
 * backend still keeps the full payload (ids and all) in the model's tool
 * context so follow-up actions can reference rows by id.
 */

/** A column ready for `DataTablePaged`: stable key + human-facing label. */
export interface DisplayColumn {
  key: string;
  label: string;
}

export interface DisplayTable {
  columns: DisplayColumn[];
  rows: Record<string, React.ReactNode>[];
}

// Exact column names that are plumbing, never information a person reads.
const NOISE_KEYS = new Set([
  "id",
  "pk",
  "uuid",
  "slug",
  "object_id",
  "external_id",
  "client_id",
  "content_type",
  "provider_call_id",
  "tool_call_id",
]);

// Column-name shapes that are always internal references or secrets.
const NOISE_PATTERNS = [
  /_id$/i,
  /_ids$/i,
  /_key$/i,
  /_hash$/i,
  /embedding/i,
  /vector/i,
  /password/i,
  /secret/i,
  /(^|_)token(_|$)/i,
];

const IMAGE_KEY = /(image|logo|avatar|photo|picture|icon|thumbnail|banner|cover|headshot)/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif)(\?|$)/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(T|$)/;
const URL_RE = /^https?:\/\//i;
// Identity columns worth reading first, in priority order.
const PRIORITY_KEYS = ["name", "title", "label", "full_name", "email"];
// Keys checked when reducing an object/array-of-objects to a single label.
const LABEL_KEYS = ["name", "title", "label", "full_name", "email", "code"];

function isUuid(value: unknown): boolean {
  return typeof value === "string" && UUID_RE.test(value);
}

function humanize(key: string): string {
  const text = key.replace(/_/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A column is noise if its name looks internal or every value is a UUID. */
function isNoiseColumn(key: string, rows: Record<string, unknown>[]): boolean {
  if (NOISE_KEYS.has(key.toLowerCase())) return true;
  if (NOISE_PATTERNS.some((pattern) => pattern.test(key))) return true;
  const values = rows
    .map((row) => row[key])
    .filter((value) => value !== null && value !== undefined && value !== "");
  return values.length > 0 && values.every(isUuid);
}

function pickLabel(obj: Record<string, unknown>): string | null {
  for (const key of LABEL_KEYS) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "number") return String(value);
  }
  return null;
}

/** `{total: 247, customer: 0}` → "Total 247 · Customer 0"; prefers a name/title. */
function formatObject(obj: Record<string, unknown>): string {
  const label = pickLabel(obj);
  if (label) return label;
  const parts: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined || value === "") continue;
    if (typeof value === "object") continue; // keep it shallow and readable
    parts.push(`${humanize(key)} ${value}`);
    if (parts.length >= 6) break;
  }
  return parts.join(" · ") || "—";
}

/** `[{name: "SaaS"}, {name: "Fintech"}]` → "SaaS, Fintech (+N more)". */
function formatArray(arr: unknown[]): string {
  const items = arr
    .map((item) => {
      if (item === null || item === undefined) return "";
      if (Array.isArray(item)) return "";
      if (typeof item === "object") return pickLabel(item as Record<string, unknown>) ?? "";
      return String(item);
    })
    .filter(Boolean);
  if (items.length === 0) return "—";
  const shown = items.slice(0, 8);
  const extra = items.length - shown.length;
  return shown.join(", ") + (extra > 0 ? ` +${extra} more` : "");
}

function renderScalar(key: string, value: string | number | boolean): React.ReactNode {
  if (typeof value !== "string") return value; // number | boolean → table handles

  const text = value.trim();
  if (URL_RE.test(text) && (IMAGE_EXT.test(text) || IMAGE_KEY.test(key))) {
    return (
      <img
        alt={humanize(key)}
        className="h-9 w-9 rounded-md border border-border object-cover"
        loading="lazy"
        src={text}
      />
    );
  }
  if (URL_RE.test(text)) {
    let label = text;
    try {
      label = new URL(text).hostname.replace(/^www\./, "");
    } catch {
      // keep the full string if it isn't a parseable URL
    }
    return (
      <a
        className="text-primary underline underline-offset-2"
        href={text}
        rel="noreferrer"
        target="_blank"
      >
        {label}
      </a>
    );
  }
  if (ISO_DATE_RE.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return date.toLocaleDateString();
  }
  return text;
}

function formatCellValue(key: string, value: unknown): React.ReactNode {
  if (value === null || value === undefined || value === "") return value; // table → "—"
  if (Array.isArray(value)) return formatArray(value);
  if (typeof value === "object") return formatObject(value as Record<string, unknown>);
  return renderScalar(key, value as string | number | boolean);
}

/** Build clean, human-facing columns + rows from a raw result-table block. */
export function toDisplayTable(block: TableBlock): DisplayTable {
  const rows = block.rows ?? [];
  const kept = (block.columns ?? []).filter((key) => !isNoiseColumn(key, rows));
  // If filtering wiped everything (e.g. a table of pure ids), keep the original
  // columns rather than render an empty table.
  const columnKeys = kept.length > 0 ? kept : block.columns ?? [];

  const ordered = [...columnKeys].sort((a, b) => {
    const ra = PRIORITY_KEYS.indexOf(a.toLowerCase());
    const rb = PRIORITY_KEYS.indexOf(b.toLowerCase());
    const pa = ra === -1 ? PRIORITY_KEYS.length : ra;
    const pb = rb === -1 ? PRIORITY_KEYS.length : rb;
    if (pa !== pb) return pa - pb;
    return columnKeys.indexOf(a) - columnKeys.indexOf(b); // stable otherwise
  });

  const columns: DisplayColumn[] = ordered.map((key) => ({ key, label: humanize(key) }));
  const displayRows = rows.map((row) => {
    const out: Record<string, React.ReactNode> = {};
    for (const key of ordered) out[key] = formatCellValue(key, row[key]);
    return out;
  });

  return { columns, rows: displayRows };
}
