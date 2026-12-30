/**
 * The lines of the builder's input blocks (`team-knowledge-io.ts › composeBuilder`), split out of `team-knowledge-io.ts` along
 * the size cap (R17, P9h6): a unit's line of UNITS or ALL_UNITS (`unitLine`, moved verbatim) and [P9h6, run-13 S3] the
 * UNWRITTEN lines an open-line gap call prints under GAP_PAGES (`unwrittenLines`). Pure; it never imports team-knowledge-io.ts.
 */
import type { UnitRow } from "@/lib/quiz/team-knowledge-reads";
import type { PageRef } from "@/lib/concepts/concept-knowledge";
import type { PageOpenLines } from "@/lib/concepts/concept-open-lines";

/** One line of UNITS or ALL_UNITS; `full` adds KERN and TIER (UNITS, and every unit of a gap call). */
export function unitLine(key: string, u: UnitRow, topic: string | undefined, full: boolean): string {
  const pages = u.pageFrom ? (u.pageTo && u.pageTo !== u.pageFrom ? `${u.pageFrom}-${u.pageTo}` : `${u.pageFrom}`) : "-";
  return [`KEY: ${key}`, `NAME: ${u.name}`, `KIND: ${u.kind}`, ...(full ? [`KERN: ${u.kern ? "yes" : "no"}`, `TIER: ${u.tier}`] : []), `PAGES: ${pages}`, `TOPIC: ${topic ?? "-"}`].join(" | ");
}

/** [P9h6, run-13 S3] An UNWRITTEN line keeps at most this many characters (an open line can be a whole slide block: run 13's
 *  p25 lead-in with its three items prints 167 characters, p17's „Der statistische Trick …“ block 203 and is cut). */
export const UNWRITTEN_MAX_CHARS = 200;

/**
 * [P9h6, run-13 S3] The lines an open-line gap call prints under GAP_PAGES' page list: one per page that carries open lines
 * (`concept-knowledge.ts › BuilderTaskInput.gapLines`, from `concept-open-lines.ts › gapPlanOf`), in `order` (GAP_PAGES' own
 * page order), `PAGE <n> | UNWRITTEN: „<line>“ · „<line>“` — each line as printed, cut to `UNWRITTEN_MAX_CHARS` —, with
 * `FILE: <name> | ` in front whenever GAP_PAGES names the file (`files`: a call over several files). The uncovered pages keep
 * the first gap calls; this call's input names what its pages' builders left unwritten: run 13's p26 „→ Keine echten Zahlen –
 * keine Rechenoperationen möglich QUALITATIV“ · „QUANTITATIV → Echte Zahlen – Rechenoperationen möglich“ (E13). None without lines.
 */
export function unwrittenLines(gapLines: readonly PageOpenLines[], order: readonly PageRef[], files: ReadonlyMap<string, string>): string[] {
  const cut = (line: string) => {
    const t = line.replace(/\s+/g, " ").trim();
    return t.length <= UNWRITTEN_MAX_CHARS ? t : `${t.slice(0, UNWRITTEN_MAX_CHARS - 1).trimEnd()}…`;
  };
  return order.flatMap((p) => {
    const lines = gapLines.find((g) => g.sourceId === p.sourceId && g.page === p.page)?.lines.filter((l) => l.trim()) ?? [];
    if (!lines.length) return [];
    return [`${files.has(p.sourceId) ? `FILE: ${files.get(p.sourceId)} | ` : ""}PAGE ${p.page} | UNWRITTEN: ${lines.map((l) => `„${cut(l)}“`).join(" · ")}`];
  });
}
