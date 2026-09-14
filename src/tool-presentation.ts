import type { DescribeToolCall, ToolCallDescription, ToolCallDetail } from "./types";

/**
 * The backend's in-process tools, named for the user. The humanizer below assumes
 * an MCP prefix (`business_`, `hosts_`) and strips the first word, which turns
 * `ask_user_question` into "user question" — so these get real titles instead.
 */
const LOCAL_TOOL_TITLES: Record<string, string> = {
  ask_user_question: "Asked you a question",
  create_document: "Prepared a file",
  // Without an entry the fallback strips the first word and shows "records".
  export_records: "Built the export file",
  find_records: "Searched every record fetched",
  read_attachment: "Read your file",
  show_on_screen: "Pointed it out on screen",
  update_tasks: "Updated the checklist",
};

/** "business_target_company_tags_apply" → "target company tags apply". */
export function humanizeToolName(toolName: string): string {
  return LOCAL_TOOL_TITLES[toolName] ?? toolName.replace(/^[a-z]+_/, "").replaceAll("_", " ");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Keys that are meaningless to a human reader — identifiers and storage keys.
 * These are hidden from the default argument facts (the user complained that
 * "company_id" / "slug" tell them nothing).
 */
function isTechnicalKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower === "id" ||
    lower === "client_id" ||
    lower === "slug" ||
    lower.endsWith("_id") ||
    lower.endsWith("_ids") ||
    lower.endsWith("_key") ||
    lower.endsWith("_slug") ||
    lower.endsWith("_uuid") ||
    lower === "uuid" ||
    lower.endsWith("_s3_key") ||
    lower === "embedding"
  );
}

/** A value that is itself just an identifier (bare UUID) carries no meaning. */
function isTechnicalValue(value: unknown): boolean {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/** "target_company" → "Target company". */
function humanizeKey(key: string): string {
  const spaced = key.replaceAll("_", " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const items = value
      .filter((item) => !isTechnicalValue(item))
      .map((item) => formatValue(item));
    return items.length ? items.join(", ") : `${value.length} item${value.length === 1 ? "" : "s"}`;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["name", "title", "label", "email"]) {
      if (typeof record[key] === "string") return record[key] as string;
    }
    return JSON.stringify(value);
  }
  return String(value);
}

/**
 * Derive human-readable facts from raw arguments, dropping technical keys and
 * bare-identifier values. Long strings are truncated for the card.
 */
export function deriveDetails(args: Record<string, unknown>): ToolCallDetail[] {
  const details: ToolCallDetail[] = [];
  for (const [key, value] of Object.entries(args ?? {})) {
    if (isTechnicalKey(key)) continue;
    if (isTechnicalValue(value)) continue;
    if (value === "" || value === null || value === undefined) continue;
    const formatted = formatValue(value);
    if (!formatted || formatted === "—") continue;
    details.push({ label: humanizeKey(key), value: formatted.length > 140 ? `${formatted.slice(0, 140)}…` : formatted });
  }
  return details;
}

export interface ResolvedToolPresentation {
  title: string;
  summary: string | null;
  details: ToolCallDetail[];
}

/**
 * Resolve how a tool call should be shown: prefer the host app's
 * `describeToolCall`, then fall back to a humanized name plus the non-technical
 * arguments so approvals and the tool log always read conceptually.
 */
export function resolveToolPresentation(
  describe: DescribeToolCall | undefined,
  toolName: string,
  args: Record<string, unknown>,
): ResolvedToolPresentation {
  let description: ToolCallDescription | null | undefined;
  try {
    description = describe?.(toolName, args ?? {});
  } catch {
    description = null;
  }

  const title = description?.title?.trim() || humanizeToolName(toolName);
  const summary = description?.summary?.trim() || null;

  let details = description?.details ?? [];
  const wantsDerived = description?.showDerivedDetails ?? description?.details === undefined;
  if (details.length === 0 && wantsDerived) {
    details = deriveDetails(args ?? {});
  }

  return { details, summary, title };
}
