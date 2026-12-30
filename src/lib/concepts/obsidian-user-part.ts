// concepts · the Obsidian export's line between the generated part of a note and his own (pure, imports nothing)
/**
 * Every exported note ends with the heading for his notes and `USER_MARK`. Above the mark the sync rewrites the note;
 * below it the note is his and is carried over unchanged — also when the note moves or its concept is renamed
 * (`scripts/sync-obsidian.ts`). This file imports nothing, so the script on his Mac loads it without the app.
 *
 * The mark is an Obsidian comment (`%% … %%`): invisible in reading view. NEVER change `MARK_START` — every note he has
 * written under carries it, and a note whose mark is not found would be rewritten without his part.
 */
const MARK_START = "%% lernen:ab-hier-deins";
/** The line that ends the generated part. */
export const USER_MARK = `${MARK_START} — alles unter dieser Zeile bleibt bei jedem Abgleich erhalten · everything below this line is yours and is kept %%`;

/** What he wrote in a note: everything after the mark's line ("" for a note without the mark or with nothing under it). */
export function userPartOf(existing: string): string {
  const at = existing.indexOf(MARK_START);
  if (at < 0) return "";
  const end = existing.indexOf("\n", at);
  const rest = end < 0 ? "" : existing.slice(end + 1);
  return rest.trim() ? rest : "";
}

/** A freshly generated note (it ends with the mark's line) with his part of the note it replaces put back under the mark. */
export function withUserPart(generated: string, existing: string | null): string {
  const mine = existing === null ? "" : userPartOf(existing);
  return mine ? `${generated.replace(/\n+$/, "\n")}${mine.replace(/^\n+/, "")}` : generated;
}

/** The row a note stands for, read from its properties (`lernen_id: "concept:…"`), or null for a note that is not ours. */
export function noteIdOf(existing: string): string | null {
  if (!existing.startsWith("---\n")) return null;
  const end = existing.indexOf("\n---", 4);
  const found = /^lernen_id: "([^"\n]+)"$/m.exec(end < 0 ? "" : existing.slice(0, end));
  return found ? found[1] : null;
}
