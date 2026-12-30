// The same-answer tests behind a solve check's excuses (P9f Should 2, P9g Could 1), split from `team-item-solve.ts` along its
// size cap in P9h5 — verbatim but `export`: one SUBJECT (`oneSubject`), a fact restating the core one (`restatesFact`), the stem
// words two VALUEs share (`stemWords`, `sharesStem`, `contentStems`) and a sibling naming a finer unit (`namesFinerUnit`).
// Readers: `team-item-solve.ts › sameAnswerInside`, `› outsideCoreList`, `› rivalOnAsk` and `team-item-acceptance.ts ›
// judgeSolve` (`restatesFact`). [P9h5] Also a member's own line (`ownLine`, X13) and the forms that are one task (`oneTaskForm`,
// SYS10-12). It never imports `team-item-solve.ts` but for its `SolveFact` type. Pure; suite: teamitemsio.
import { FUNCTION_WORDS, GENERIC_HEADS, sameTermStem } from "@/lib/concepts/concept-item-words";
import { carriesValue } from "@/lib/concepts/concept-mutations";
import { compactForm, normalizeDe, stripLeading, tokensOf, withParts } from "@/lib/concepts/concept-normalize";
import { namesUnit } from "@/lib/quiz/team-items-context";
import type { SolveFact } from "@/lib/team/team-item-solve";

const compactName = (s: string) => compactForm(stripLeading(normalizeDe(s)));

/** One subject: the same normalised name, or one term in two inflections. */
export const oneSubject = (a: SolveFact | undefined, b: SolveFact | undefined) => !!a?.subject && !!b?.subject
  && (compactName(a.subject) === compactName(b.subject) || sameTermStem(a.subject, b.subject));
/** [P9f] Does `x` restate the core fact `core` — one SUBJECT, one VALUE carrying the other („Typ-IV-Allergie
 *  (Spät-Typ/Reaktion vom verzögerten Typ)“ beside „Typ-IV-Allergie: Reaktion vom verzögerten Typ“)? */
export const restatesFact = (x: SolveFact | undefined, core: SolveFact | undefined): boolean =>
  !!x && !!core && oneSubject(x, core) && !!core.value.trim() && (carriesValue(x.value, core.value) || carriesValue(core.value, x.value));
/** A stem two answer words share: one holds the other's first letters, all but its last two (≥ 5). */
export const STEM_SHARED_MIN = 5;
/** The content words of a VALUE an expansion may share: ≥ `STEM_SHARED_MIN` letters, hyphen parts too, never a generic head. */
export const stemWords = (v: string) => withParts(tokensOf(normalizeDe(v))).filter((w) => /^[a-z]/.test(w) && w.length >= STEM_SHARED_MIN && !GENERIC_HEADS.has(w));
export const sharesStem = (a: readonly string[], b: readonly string[]) => a.some((x) => b.some((y) => {
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return long.includes(short.slice(0, Math.max(STEM_SHARED_MIN, short.length - 2)));
}));
/** A VALUE's stem words without function words („sondern“, „durch“): what it says, for the finer-unit test. */
export const contentStems = (v: string) => stemWords(v).filter((w) => !FUNCTION_WORDS.has(w));

/**
 * [P9g, Could 1] Does a sibling of the core fact (`x`: its SUBJECT, its page) say the core VALUE more finely — it
 * names a unit whose definition (`defs`, the reducer's `team-items-context.ts › unitDefinitions`) shares a stem with
 * a core VALUE word `x` does not carry itself? („Prüfung durch den F-Test“ beside „ein globales Verfahren“ when the
 * lecture defines the F-Test as „globaler Signifikanztest“.) A sibling naming no such unit says something else.
 */
export function namesFinerUnit(x: SolveFact, core: SolveFact, defs: readonly SolveFact[]): boolean {
  const own = contentStems(x.value);
  const refined = contentStems(core.value).filter((w) => !sharesStem([w], own));
  return refined.length > 0 && defs.some((d) => !!d.subject && d !== x && d !== core && namesUnit(x.value, d.subject) && sharesStem(contentStems(d.value), refined));
}

/** [P9h5, X13] The line a solve excuse reads for an element: a set member's own SUBJECT, RELATION, VALUE and QUALIFIER (its fact in
 *  `facts`), never the „Set · “ head of its text (`concept-facts.ts › renderFact`) — a second answer naming the set is no part of the
 *  member's line (run 11's L15, L44: `team-item-solve.ts › insideCoreElement`, `› sameAnswerInside`); any other element's text. */
export function ownLine(e: { text: string; factIds: readonly string[] }, facts?: ReadonlyMap<string, SolveFact>): string {
  const f = e.factIds.length === 1 ? facts?.get(e.factIds[0]) : undefined;
  return f?.setId ? [f.subject, f.relation, f.value, f.qualifier].filter((x) => !!x?.trim() && x.trim() !== "-").join(" ") : e.text;
}

/** [P9h5, SYS10-12] The forms that ask several facts by construction — a list recall (FAMILY set_recall) of ONE list, a study brief
 *  (FORM study_brief) of ONE study: one task (the check's rule 3), so their COMPOUND is never a reason (`team-item-acceptance.ts ›
 *  judgeSolve`): run 10's R16 retired „zwei eigenständige Konzepte aus zwei getrennten Fakten (F2 und F3)“ on the UV/AV list R11 called
 *  „eine Aufgabe“, its study brief R13 „zwei getrennte Aufgaben (Vorgehen und Ergebnis)“. */
export const oneTaskForm = (item: { family: string; form: string | null }): boolean => item.family === "set_recall" || item.form === "study_brief";
