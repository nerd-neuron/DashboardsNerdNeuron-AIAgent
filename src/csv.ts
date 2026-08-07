/**
 * A small RFC 4180 CSV reader/writer, used by the document editor.
 *
 * `text.split(",")` is wrong the moment a cell contains a comma, a quote or a
 * newline — and a generated guest list is full of `"Head, Hyperscaler
 * Partnerships"`. Round-tripping matters more than speed here: parse → edit one
 * cell → serialize must leave every other cell byte-identical.
 */

/** Parse CSV text into a grid of cells. Blank input yields an empty grid. */
export function parseCsv(text: string): string[][] {
  if (!text) return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let started = false; // distinguishes a trailing newline from a trailing empty row

  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
    started = false;
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    started = true;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === ",") {
      endCell();
    } else if (char === "\n") {
      endRow();
    } else if (char === "\r") {
      // CRLF — the \n does the work.
    } else {
      cell += char;
    }
  }
  if (started || cell !== "" || row.length > 0) endRow();
  return rows;
}

/** Quote a cell only when it needs it, so untouched rows survive a round trip. */
function quote(cell: string): string {
  if (/[",\n\r]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

/** Serialize a grid back to CSV text (trailing newline, as most tools write it). */
export function toCsv(rows: string[][]): string {
  if (rows.length === 0) return "";
  return `${rows.map((row) => row.map((cell) => quote(cell ?? "")).join(",")).join("\n")}\n`;
}

/** Pad every row to the widest one, so the editor renders a rectangle. */
/**
 * Read a Markdown pipe table out of document text, if there is one.
 *
 * A PDF or Word export is built from a Markdown table, so its stored preview is
 * `| First Name | Last Name | …` — which, shown raw, is the pipe soup this
 * function exists to avoid. Returns null when the text holds no table, so the
 * caller can fall back to plain text.
 */
export function parseMarkdownTable(text: string): string[][] | null {
  const lines = (text || "").split("\n");
  const isRow = (line: string) => line.trim().startsWith("|") && line.trim().includes("|", 1);
  const isSeparator = (line: string) => /^\|?[\s:\-|]+\|?$/.test(line.trim()) && line.includes("-");

  const start = lines.findIndex((line, index) => isRow(line) && index + 1 < lines.length && isSeparator(lines[index + 1]));
  if (start === -1) return null;

  const cells = (line: string) => {
    let body = line.trim();
    if (body.startsWith("|")) body = body.slice(1);
    if (body.endsWith("|")) body = body.slice(0, -1);
    return body.split("|").map((cell) => cell.trim().replace(/\\\|/g, "|"));
  };

  const rows: string[][] = [cells(lines[start])];
  for (let index = start + 2; index < lines.length && isRow(lines[index]); index += 1) {
    rows.push(cells(lines[index]));
  }
  return rows.length > 1 ? rows : null;
}

export function normalizeGrid(rows: string[][]): string[][] {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return rows.map((row) => (row.length === width ? row : [...row, ...Array(width - row.length).fill("")]));
}
