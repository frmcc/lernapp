// @suite conceptanchor
/**
 * Konzept-Lernen team engine — the P9h2 direction words on the knowledge side (review finding P9H2-RT-1), statistics
 * fixtures only (rule 12). Seventh file of `npm run test:conceptanchor`. P9h2's K7 added „erniedrig*“ to the shared
 * `concept-lexicon.ts › DIRECTION_DOWN` for an arrow key's grading (run 7's L36), and the review round added
 * „abgesenkt*|absenk*“, „herabgesetzt*“, „abgefallen*“ and their mirrors „angehoben*|anheb*“, „heraufgesetzt*|heraufsetz*“
 * (`› DIRECTION_UP`). The lists are shared, so the anchor check (`concept-anchor.ts › checkSlots`) moves with them,
 * both ways — each case beside its HEAD outcome:
 *   1. the words state their direction (`concept-normalize.ts › directionsOf`);
 *   2. kept: a slot or the builder's DIRECTION that keeps an anchor's direction — HEAD dropped „erniedrigt“ with
 *      DIRECTION down (`direction_mismatch` down≠none) and a RELATION „sinkt“ (not covered, mismatch);
 *   3. decided: the state paraphrase „niedrig“ for „erniedrigt“ with DIRECTION none is a `direction_mismatch` now (HEAD
 *      kept it), as „hoch“ for „erhöht“ always was (P4 review SPEC-02: a fact may not drop its anchor's direction); with
 *      DIRECTION down it passes; a flipped DIRECTION stays a mismatch.
 */
import { checkSlots, nameLexicon, nearestHeading } from "../src/lib/concepts/concept-anchor";
import type { FactDraft } from "../src/lib/concepts/concept-facts";
import { directionsOf, normalizeDe } from "../src/lib/concepts/concept-normalize";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system">;
const fact = (subject: string, relation: string, value: string, qualifier: string, direction: FactDraft["direction"]): Slots => ({ subject, relation, value, qualifier, direction, system: null });
const NAMES = nameLexicon([]);
const PAGE = {
  title: "Standardfehler",
  text: "Standardfehler\nDer Standardfehler ist bei großem Stichprobenumfang erniedrigt.\nDie Varianz ist bei kleinem Stichprobenumfang erhöht.\n"
    + "Die Signifikanzschwelle wird bei mehrfachem Testen abgesenkt.\nDie Teststärke wird bei Messwiederholung angehoben.",
};
/** The slot checks of a fact on the page: ok, then the reasons as „code:detail“. */
const reasons = (f: Slots, anchor: string): string[] => {
  const r = checkSlots(f, anchor, { names: NAMES, pageText: PAGE.text, pageTitle: PAGE.title, heading: nearestHeading(anchor, PAGE) });
  return [String(r.ok), ...r.reasons.map((x) => `${x.code}:${x.detail}`)];
};
const dirs = (s: string) => [...directionsOf(normalizeDe(s))].sort().join("+") || "none";
const SE = "Der Standardfehler ist bei großem Stichprobenumfang erniedrigt.", VAR = "Die Varianz ist bei kleinem Stichprobenumfang erhöht.";
const ALPHA = "Die Signifikanzschwelle wird bei mehrfachem Testen abgesenkt.", POWER = "Die Teststärke wird bei Messwiederholung angehoben.";
const SE_Q = "bei großem Stichprobenumfang";

console.log("P9h2 direction words on the knowledge side (review P9H2-RT-1)");
check("1. „erniedrigt“, „abgesenkt“, „Absenkung“, „herabgesetzt“, „abgefallen“ fall; „angehoben“, „Anhebung“, „heraufgesetzt“ rise (HEAD: none of them)",
  ["erniedrigt", "abgesenkt", "Absenkung", "herabgesetzt", "abgefallen"].every((w) => dirs(w) === "down") && ["angehoben", "Anhebung", "heraufgesetzt"].every((w) => dirs(w) === "up")
  && dirs(SE) === "down" && dirs(ALPHA) === "down" && dirs(POWER) === "up");
check("2. kept: „erniedrigt“ with DIRECTION down and a RELATION „sinkt“ on the „erniedrigt“ anchor pass (HEAD: direction_mismatch down≠none, the RELATION not covered)",
  eq(reasons(fact("Standardfehler", "ist", "erniedrigt", SE_Q, "down"), SE), ["true"]) && eq(reasons(fact("Standardfehler", "sinkt", SE_Q, "-", "down"), SE), ["true"])
  && eq(reasons(fact("Standardfehler", "ist", "erniedrigt", SE_Q, "none"), SE), ["true"]), reasons(fact("Standardfehler", "sinkt", SE_Q, "-", "down"), SE));
check("…the review's words likewise: „abgesenkt“ and „angehoben“ with their DIRECTION pass (HEAD: down≠none, up≠none); a flipped DIRECTION stays a mismatch",
  eq(reasons(fact("Signifikanzschwelle", "wird", "abgesenkt", "bei mehrfachem Testen", "down"), ALPHA), ["true"])
  && eq(reasons(fact("Teststärke", "wird", "angehoben", "bei Messwiederholung", "up"), POWER), ["true"])
  && reasons(fact("Signifikanzschwelle", "wird", "abgesenkt", "bei mehrfachem Testen", "up"), ALPHA).some((r) => r.startsWith("direction_mismatch:")),
  reasons(fact("Signifikanzschwelle", "wird", "abgesenkt", "bei mehrfachem Testen", "up"), ALPHA));
check("3. decided: „niedrig“ for „erniedrigt“ with DIRECTION none drops (direction_mismatch none≠down; HEAD kept it), as „hoch“ for „erhöht“ always did; with DIRECTION down it passes",
  eq(reasons(fact("Standardfehler", "ist", "niedrig", SE_Q, "none"), SE), ["false", "direction_mismatch:none≠down"])
  && reasons(fact("Varianz", "ist", "hoch", "bei kleinem Stichprobenumfang", "none"), VAR).includes("direction_mismatch:none≠up")
  && eq(reasons(fact("Standardfehler", "ist", "niedrig", SE_Q, "down"), SE), ["true"]), reasons(fact("Standardfehler", "ist", "niedrig", SE_Q, "none"), SE));

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed (P9h2 direction words)`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (P9h2 direction words on the knowledge side)");
