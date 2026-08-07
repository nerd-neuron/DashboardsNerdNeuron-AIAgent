/**
 * Remove the fake "download link" line models like to type under a file.
 *
 * A generated file is delivered by its own card, which carries the filename, a
 * preview and the real download button. The model has no URL of its own, so a
 * line like
 *
 *     📎 **[event_attendees.csv]** (download link)
 *     📎 [registered_attendees.csv] – click to download and open in your spreadsheet program.
 *
 * is at best furniture duplicating the card, and at worst — when the model wrote
 * the sentence without ever calling `create_document` — a link the user clicks
 * that goes nowhere. The prompt forbids writing these; this strips the ones that
 * slip through, including in conversations already on record.
 *
 * Deliberately narrow. A line only goes if it reads as an attachment reference:
 * it leads with a paperclip, or it names a file AND talks about downloading.
 * Table rows are never touched, so a real URL sitting in a cell survives.
 */

const PAPERCLIP = /\u{1F4CE}|\u{1F517}/u;
const FILENAME = /[\w-]+\.(?:csv|txt|md|json|pdf|docx?|xlsx?|tsv)\b/i;
const DOWNLOAD_TALK = /\b(?:download|click to open|open in (?:your|excel|google)|spreadsheet program|attached file)\b/i;

/** Does this single line read as a link to a file rather than as content? */
function isAttachmentLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  // Never touch table rows or fenced code — a filename there is data.
  if (trimmed.startsWith("|") || trimmed.startsWith("```")) return false;

  const stripped = trimmed.replace(/^[-*+>\s]+/, "");
  if (PAPERCLIP.test(stripped)) return true;

  // No paperclip: only drop it when it both names a file and offers a download,
  // and is short enough to be a caption rather than a paragraph of substance.
  return FILENAME.test(stripped) && DOWNLOAD_TALK.test(stripped) && stripped.length <= 200;
}

export function stripAttachmentNoise(text: string): string {
  if (!text || (!PAPERCLIP.test(text) && !DOWNLOAD_TALK.test(text))) return text;

  let inFence = false;
  const kept = text.split("\n").filter((line) => {
    if (line.trim().startsWith("```")) {
      inFence = !inFence;
      return true;
    }
    return inFence ? true : !isAttachmentLine(line);
  });

  // Collapse the blank gap a removed line leaves behind.
  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
