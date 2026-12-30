// @suite conceptattach
// Kontrollfragen and seminar slides attached to a team lecture, part 4 — the post-review rules of the focus plan and the
// intake, pure (no database, no model); statistics only (root rule 12).
/*
 * npm run test:conceptattach — the check and the plan's base rules: tests/test-concept-attach.ts; the row transitions:
 * -2.ts. This file (2026-10-27 post-review, owner additions B2/B3, review L3):
 *   §6 B3 (`src/lib/concepts/concept-focus-plan.ts › focusPlan`): a T1 concept is never background, a T1 one the questions
 *      name still foreground; without a tier the plan equals today's.
 *   §7 B2: a background candidate a non-practice question or part of an active Kontrollfragen file names by name (≥ 4
 *      letters, word edges after `normalizeDe`) stays out of the background; a practice question, a seminar's question,
 *      a short name or a longer word never; nothing attached, nothing changes.
 *   §8 L3 (`src/lib/concepts/concept-memory.ts › focusIntakeDay`): a lift's or add's intake is T2's, but before a near
 *      exam no later than its last study day ≤ E − 2, never before tomorrow's study day.
 */
// SECTIONS (grep "^  // §"):
//   §6 T1 never background · §7 the name safety net · §8 the intake before a near exam

import type { AttachMapping, AttachQuestion } from "../src/lib/concepts/concept-attach";
import { FOCUS_NAME_MIN_LETTERS, focusPlan, type FocusAttachment, type FocusConcept, type FocusInputs } from "../src/lib/concepts/concept-focus-plan";
import { dayOfIso } from "../src/lib/concepts/concept-calendar";
import { focusIntakeDay, intakeDayFor } from "../src/lib/concepts/concept-memory";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (s: Iterable<string>) => [...s].sort();
const plain = (p: ReturnType<typeof focusPlan>) => ({ desired: [...p.desired], fg: sorted(p.fg), bg: sorted(p.bg), pre: sorted(p.pre), active: p.active, guardOff: sorted(p.guardOff) });

/* ── one statistics lecture: Lagemaße and Streuung ─────────────────────────────────────── */

const C = (id: string, name: string, more: Partial<FocusConcept> = {}): FocusConcept =>
  ({ id, lectureId: "lec-vl3", mergedIntoId: null, kern: false, name, cardKind: "Definition", ...more });
const CONCEPTS: FocusConcept[] = [
  C("c-median", "Median"), C("c-mittel", "Arithmetisches Mittel"), C("c-varianz", "Varianz"), C("c-sd", "SD"), C("c-spann", "Spannweite"),
  C("c-quartil", "Quartilsabstand"), C("c-modus", "Modus"), C("c-kern", "Standardabweichung", { kern: true }),
];
const Q = (key: string, text: string, units: string[], more: Partial<AttachQuestion> = {}): AttachQuestion =>
  ({ key, no: null, text, page: 1, practice: false, solutionPage: null, slides: [], units, parts: [], ...more });
const mapping = (questions: AttachQuestion[]): AttachMapping => ({ gen: 1, uploads: ["up-vl3"], questions, statements: [], extras: [], dropped: 0 });
const att = (id: string, kind: "kontrollfragen" | "seminar", m: AttachMapping | null): FocusAttachment => ({ id, kind, uploadId: "up-vl3", focusOn: true, mapping: m });
const inputsOf = (attachments: FocusAttachment[], concepts: FocusConcept[] = CONCEPTS): FocusInputs => ({
  attachments, lecturesOf: new Map([["up-vl3", ["lec-vl3"]]]), concepts: new Map(concepts.map((c) => [c.id, c])), onSlide: new Map(), dependsOn: new Map(),
});
/** The mapping named only the Median; the question's words name more. */
const KF = att("kf1", "kontrollfragen", mapping([Q("K1", "Berechnen Sie den Median der Noten 1, 2, 2, 3, 5.", ["c-median"])]));

async function main() {
  // §6 T1 never background
  console.log("§6 B3: a T1 concept is never background");
  {
    const base = focusPlan(inputsOf([KF]));
    check("fixture: the Median in front, every other non-Kern concept behind", eq(sorted(base.fg), ["c-median"])
      && eq(sorted(base.bg), ["c-mittel", "c-modus", "c-quartil", "c-sd", "c-spann", "c-varianz"]), plain(base));
    const tiered = CONCEPTS.map((c) => (c.id === "c-varianz" || c.id === "c-median" ? { ...c, tier: "T1" } : c.id === "c-kern" ? c : { ...c, tier: "T2" }));
    const t1 = focusPlan(inputsOf([KF], tiered));
    check("a T1 concept is never bg (Varianz), a T1 one the question names still fg (Median); T2 ones as before",
      !t1.bg.has("c-varianz") && !t1.desired.has("c-varianz") && t1.fg.has("c-median") && eq(sorted(t1.bg), ["c-mittel", "c-modus", "c-quartil", "c-sd", "c-spann"]), plain(t1));
    check("without a T1 tier the plan equals today's (T2, T3 or no tier alike)",
      eq(plain(focusPlan(inputsOf([KF], CONCEPTS.map((c) => ({ ...c, tier: c.id === "c-modus" ? "T3" : "T2" }))))), plain(base))
      && eq(plain(focusPlan(inputsOf([KF], CONCEPTS.map((c) => ({ ...c, tier: null }))))), plain(base)));
    const se = att("se1", "seminar", { ...mapping([Q("K1", "Wie berechnet man die Varianz?", [])]), statements: [{ key: "S1", quote: "nicht klausurrelevant", page: 2, weight: "minus", slides: [], units: ["c-varianz", "c-spann"] }] });
    check("…a seminar's lowering remark spares a T1 concept too", eq(sorted(focusPlan(inputsOf([se], tiered)).bg), ["c-spann"]));
  }

  // §7 the name safety net
  console.log("§7 B2: a concept the questions name by name is never background");
  {
    const named = att("kf1", "kontrollfragen", mapping([
      Q("K1", "Berechnen Sie den Median und die Spannweite der Noten 1, 2, 2, 3, 5.", ["c-median"]),
      Q("K2", "Was beschreibt eine Kennzahl der Streuung?", [], { parts: [{ label: "die Varianz", slides: [], units: [] }, { label: "die SD", slides: [], units: [] }] }),
      Q("K3", "Bestimmen Sie den Modus der Noten.", [], { practice: true }),
      Q("K4", "Wozu dient eine Quartilsabstandsberechnung?", []),
    ]));
    const p = focusPlan(inputsOf([named]));
    check("named in a question's text (Spannweite) or a part's label (Varianz): out of bg, no wish at all; the mapped one fg",
      !p.bg.has("c-spann") && !p.bg.has("c-varianz") && !p.desired.has("c-spann") && !p.desired.has("c-varianz") && eq(sorted(p.fg), ["c-median"]), plain(p));
    check("…never by a practice question (Modus), a name under 4 letters (SD) or inside a longer word (Quartilsabstand): those stay bg",
      FOCUS_NAME_MIN_LETTERS === 4 && eq(sorted(p.bg), ["c-modus", "c-mittel", "c-quartil", "c-sd"].sort()), sorted(p.bg));
    const se = att("se1", "seminar", { ...mapping([Q("K1", "Wie verhält sich die Spannweite zur Varianz?", [])]),
      statements: [{ key: "S1", quote: "nicht klausurrelevant", page: 2, weight: "minus", slides: [], units: ["c-varianz", "c-spann"] }] });
    check("a seminar's own questions are no safety net: its minus remark still backgrounds them", eq(sorted(focusPlan(inputsOf([se])).bg), ["c-spann", "c-varianz"]));
    check("…but a Kontrollfragen file beside it that names one keeps it out", eq(sorted(focusPlan(inputsOf([se, named])).bg), ["c-modus", "c-mittel", "c-quartil", "c-sd"].sort()));
    const off = { ...named, focusOn: false };
    check("a switched-off file names nothing; with nothing attached the plan is empty", eq(plain(focusPlan(inputsOf([KF, off]))), plain(focusPlan(inputsOf([KF]))))
      && eq(plain(focusPlan(inputsOf([]))), { desired: [], fg: [], bg: [], pre: [], active: [], guardOff: [] }));
    check("…and the words of a file whose mapping named nothing else change nothing: the base plan equals today's",
      eq(sorted(focusPlan(inputsOf([KF])).bg), ["c-mittel", "c-modus", "c-quartil", "c-sd", "c-spann", "c-varianz"]));
  }

  // §8 the intake before a near exam
  console.log("§8 L3: a lift's and an add's intake before a near exam");
  {
    const M = CONCEPT_POLICY.memory, MON = dayOfIso("2026-11-02");   // a Monday; Sunday off
    const isStudy = (d: number) => (d - MON + 700) % 7 !== 6;
    const next = (d: number) => { let x = d; while (!isStudy(x)) x++; return x; };
    const t2 = (i: number) => intakeDayFor("T2", i, MON, next, M) as number;
    check("no exam, or one far ahead: T2's intake by its index", [0, 1, 2, 3].every((i) => focusIntakeDay(i, MON, null, isStudy, M) === t2(i) && focusIntakeDay(i, MON, MON + 30, isStudy, M) === t2(i)));
    const E = MON + 5;   // Saturday: E − 2 = Thursday
    check("an exam on day +5: every intake by E − 2 (Thursday), the early ones kept", eq([0, 1, 2, 3].map((i) => focusIntakeDay(i, MON, E, isStudy, M) - MON), [2, 3, 3, 3]),
      [0, 1, 2, 3].map((i) => focusIntakeDay(i, MON, E, isStudy, M) - MON));
    check("E − 2 on a Sunday: the study day before it (from Wednesday, T2's Monday becomes Saturday)",
      intakeDayFor("T2", 3, MON + 2, next, M) === MON + 7 && focusIntakeDay(3, MON + 2, MON + 8, isStudy, M) === MON + 5);
    check("an exam tomorrow or the day after: tomorrow's study day, never earlier", focusIntakeDay(2, MON, MON + 1, isStudy, M) === MON + 1 && focusIntakeDay(0, MON, MON + 2, isStudy, M) === MON + 1
      && focusIntakeDay(1, MON + 5, MON + 8, isStudy, M) === MON + 7);
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptattach (4): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
