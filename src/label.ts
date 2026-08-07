/**
 * Machine-shaped labels, rewritten the way a person would write them.
 *
 * Models hand back their own field names as answer options — `vp_senior_dir`,
 * `checked_in`, `dm_titles` — and a question a human is being asked should not
 * read like a database column. The backend normalizes new questions the same
 * way; this pass makes the widget right on its own too, including against a
 * backend that hasn't shipped that yet, and is a no-op on text that is already
 * a phrase.
 */

const SNAKE_OR_KEBAB = /^[A-Za-z0-9]+(?:[_\-.][A-Za-z0-9]+)+$/;

/** Tokens that stay upper-case rather than being capitalized. */
const ACRONYMS = new Set([
  "ai", "api", "b2b", "b2c", "ceo", "cfo", "cio", "cmo", "coo", "cro", "cto", "cx", "cxo", "csv",
  "dm", "eu", "evp", "gm", "hq", "hr", "icp", "id", "it", "kpi", "md", "pdf", "poc", "qa", "roi",
  "rsvp", "svp", "uk", "us", "usa", "ux", "ui", "url", "vc", "vp",
]);

/** Short forms worth spelling out. */
const EXPANSIONS: Record<string, string> = {
  dir: "director",
  eng: "engineering",
  exec: "executive",
  jr: "junior",
  mgr: "manager",
  mkt: "marketing",
  ops: "operations",
  sr: "senior",
};

/** Whole labels with a conventional spelling of their own. */
const PHRASES: Record<string, string> = {
  "c-suite": "C-suite",
  c_suite: "C-suite",
  csuite: "C-suite",
  linkedin: "LinkedIn",
  saas: "SaaS",
};

const capitalize = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

export function humanizeLabel(text: string): string {
  const raw = (text ?? "").trim();
  if (!raw) return "";
  const phrase = PHRASES[raw.toLowerCase()];
  if (phrase) return phrase;
  // Not an identifier (a name, a date, a sentence) — leave it as written.
  if (!SNAKE_OR_KEBAB.test(raw) || !/[a-z]/i.test(raw)) return capitalize(raw);

  const words = raw.split(/[_\-.]+/).map((token) => {
    const lower = token.toLowerCase();
    if (ACRONYMS.has(lower)) return lower.toUpperCase();
    if (EXPANSIONS[lower]) return EXPANSIONS[lower];
    return /^[A-Z]/.test(token) ? token : lower;
  });
  return capitalize(words.join(" "));
}
