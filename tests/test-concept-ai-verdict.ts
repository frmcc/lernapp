// @suite conceptverdicts
/**
 * [owner, 2026-10-23] The AI grades every typed answer, leniently („gut genug“) — a file of `npm run test:conceptverdicts`. Pure
 * (in-memory reads, no model call; the attempt grader's module builds a database client it never queries); statistics only (root
 * rule 12).
 *
 * Pinned:
 *   §1 `src/lib/grading/team-grade-parse.ts › parseMicroReply`, `› parseDeepReply`: each block's VERDICT read (decorated too); a
 *      missing or unreadable one is null with a warning.
 *   §2 `src/lib/concepts/concept-verdicts.ts › decideMicro`: the VERDICT is the verdict — over a partial mark, an unverified quote,
 *      every core present; a correct VERDICT keeps an unverified present mark present; without one the marks decide (warned) —
 *      [review 10-24] a statement's tap first: a wrong tap wrong whatever its reason's marks, a right one correct unless its reason
 *      holds a wrong mark (partial), as prompt rule 9 reason says.
 *   §3 `› decideDeep`, `› combineChain`: the VERDICT is the pass — a partial core, a missing rule-out, a verified core gap, legacy
 *      mode alike; a pass lifts RECALL to ≥ 1 and OP to pass, clamps MASTERY to ≥ 80 and brings no RETRY; a fail clamps ≤ 79;
 *      PROBLEM and MASTERY „-“ still void or ungrade; a chain passes when every step's VERDICT does.
 *   §4 `src/lib/concepts/concept-attempt-grade.ts › gradeAnswer`, `› microType`: a statement's tap with a reason is the AI's either
 *      way, without one code compares the tap; a calculation he typed is TYPE calc (code's fields its hint); a worked one with
 *      nothing to grade against stays code's; a tap stays code's; the types a regrade and a mock submit use.
 *   §5 `src/lib/grading/team-grade-io.ts`' micro compose (`team-grade-micro.ts › microEntry`): a calc entry's number keys with their
 *      Musterlösung quotes and his fields; [owner, 2026-11-01] code's closer term or minimal pair never a CONFUSIONS line (before:
 *      „ein anderer Begriff dieses Moduls“, „… kein Tippfehler“), only the concept's partners; a statement's KEY;
 *      the prompt's term rule strict on a number key, its reason rule correct for a right tap with a thin reason.
 *   Appeals of the AI's quick grades: `tests/test-concept-ai-verdict-2.ts`.
 */
// SECTIONS (grep "^// §"): §1 parse · §2 micro · §3 deep · §4 routing · §5 compose
import os from "node:os";
import path from "node:path";
import type { ElementMark, ItemElement, ItemSecret, NumberKey } from "../src/lib/concepts/concept-item-types";
import type { GradeAttempt, GradeItem, GradeReads } from "../src/lib/grading/team-grade-reads";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-ai-verdict-never-queried.db")}`;
  const { parseDeepReply, parseMicroReply } = await import("../src/lib/grading/team-grade-parse");
  const { combineChain, decideDeep, decideMicro } = await import("../src/lib/concepts/concept-verdicts");
  const { gradeAnswer, microType } = await import("../src/lib/concepts/concept-attempt-grade");
  const { gradeIO } = await import("../src/lib/grading/team-grade-io");

  // §1 parse
  console.log("§1 the VERDICT of a GRADE and an ASSESSMENT block");
  {
    const g = (v: string) => parseMicroReply(`===GRADE_START===\nQ: Q1\nE1: present | "Median"\n${v}\nCONFUSION: -\nNOTE: -\n===GRADE_END===`);
    check("micro: correct, partial, wrong; decorated („**Correct**“) too", g("VERDICT: correct").value.grades[0].verdict === "correct" && g("VERDICT: partial").value.grades[0].verdict === "partial"
      && g("VERDICT: wrong").value.grades[0].verdict === "wrong" && g("VERDICT: **Correct**").value.grades[0].verdict === "correct");
    check("…unreadable („richtig“) or missing: null with a warning, the block still read", g("VERDICT: richtig").value.grades[0].verdict === null && g("VERDICT: richtig").warnings.some((w) => /VERDICT/.test(w))
      && g("").value.grades[0].verdict === null && g("").warnings.some((w) => /VERDICT missing/.test(w)) && g("").ok);
    const d = (v: string) => parseDeepReply(`===ASSESSMENT_START===\nQ: Q1\nE1: absent\nRECALL: 0\nOP: fail\n${v}\nMASTERY: 40\nFEEDBACK:\n- x\n===ASSESSMENT_END===`, ["Q1"]).value.assessments[0];
    check("deep: pass, fail, missing null", d("VERDICT: pass").verdict === "pass" && d("VERDICT: fail").verdict === "fail" && d("").verdict === null && d("VERDICT: bestanden").verdict === null);
    check("an echoed template or a choice is unreadable (null, warned) — never a free correct or pass; a word before its comment still reads",
      g("VERDICT: [correct | partial | wrong]").value.grades[0].verdict === null && g("VERDICT: [correct | partial | wrong]").warnings.some((w) => /VERDICT/.test(w))
      && g("VERDICT: correct or partial").value.grades[0].verdict === null && d("VERDICT: [pass | fail]").verdict === null && d("VERDICT: pass / fail").verdict === null
      && g("VERDICT: correct — nothing wrong").value.grades[0].verdict === "correct" && g("VERDICT: partial (not wrong, too vague)").value.grades[0].verdict === "partial"
      && d("VERDICT: **pass** - the core is there").verdict === "pass");
  }

  // §2 micro
  console.log("§2 decideMicro: the VERDICT decides");
  {
    const E: ItemElement[] = [
      { id: "E1", text: "Der Median teilt die geordneten Werte in zwei gleich große Hälften", factIds: ["F1"], core: true, kind: "fact" },
      { id: "E2", text: "Der Median ist robust gegen Ausreißer", factIds: ["F2"], core: true, kind: "fact" },
    ];
    const answer = "der mittlere Wert, wenn man alle Werte sortiert";
    const m = (marks: { id: string; mark: "present" | "partial" | "wrong" | "absent"; quote: string | null }[], verdict?: "correct" | "partial" | "wrong") =>
      decideMicro(E, { marks, confusion: null, note: null, answer, partners: [], verdict });
    const half = [{ id: "E1", mark: "partial" as const, quote: "der mittlere Wert" }, { id: "E2", mark: "absent" as const, quote: null }];
    check("VERDICT correct over a partial and an absent core mark (gut genug): correct, no warning", m(half, "correct").verdict === "correct" && !m(half, "correct").warnings.length
      && m(half).verdict === "partial" && m(half).warnings.includes("verdict_missing"));
    const unverified = [{ id: "E1", mark: "present" as const, quote: "die Mitte der sortierten Reihe" }, { id: "E2", mark: "absent" as const, quote: null }];
    const u = m(unverified, "correct");
    check("…an unverified present mark stays present (verified false) on a correct VERDICT, absent on any other",
      u.verdict === "correct" && u.marks[0].mark === "present" && !u.marks[0].verified && m(unverified, "partial").marks[0].mark === "absent" && m(unverified).verdict === "wrong", u.marks);
    const all = [{ id: "E1", mark: "present" as const, quote: "der mittlere Wert" }, { id: "E2", mark: "present" as const, quote: "alle Werte sortiert" }];
    check("VERDICT wrong over every core present (a confusion the marks missed): wrong", m(all, "wrong").verdict === "wrong" && m(all).verdict === "correct");
    const t = (marks: Parameters<typeof m>[0], tap: "correct" | "wrong", verdict?: "correct" | "partial" | "wrong") => decideMicro(E, { marks, confusion: null, note: null, answer, partners: [], verdict, tap });
    const wrongMark = [{ id: "E1", mark: "wrong" as const, quote: "der mittlere Wert" }, { id: "E2", mark: "absent" as const, quote: null }];
    const none = [{ id: "E1", mark: "absent" as const, quote: null }, { id: "E2", mark: "absent" as const, quote: null }];
    check("[review 10-24] no VERDICT, a statement: a wrong tap is wrong though its reason carries every core element (before: correct)",
      t(all, "wrong").verdict === "wrong" && t(all, "wrong").warnings.includes("verdict_missing"));
    check("…a right tap is correct with a thin reason (nothing marked; before: wrong), partial when its reason holds a wrong mark",
      t(none, "correct").verdict === "correct" && t(all, "correct").verdict === "correct" && t(wrongMark, "correct").verdict === "partial", [t(none, "correct").verdict, t(wrongMark, "correct").verdict]);
    check("…the VERDICT still wins over the tap", t(all, "wrong", "correct").verdict === "correct" && t(all, "correct", "wrong").verdict === "wrong");
  }

  // §3 deep
  console.log("§3 decideDeep: the VERDICT is the pass");
  {
    const E: ItemElement[] = [
      { id: "E1", text: "Der Standardfehler ist die Streuung des Mittelwerts über Stichproben", factIds: ["F1"], core: true, kind: "fact" },
      { id: "E2", text: "Er sinkt mit wachsendem n", factIds: ["F2"], core: true, kind: "fact" },
      { id: "E3", text: "schließt die Standardabweichung aus", factIds: [], core: true, kind: "rule_out" },
    ];
    const answer = "Der Standardfehler gibt an, wie stark der Mittelwert von Stichprobe zu Stichprobe schwankt; bei größerem n wird er kleiner.";
    const marks = [{ id: "E1", mark: "present" as const, quote: "wie stark der Mittelwert von Stichprobe zu Stichprobe schwankt" }, { id: "E2", mark: "partial" as const, quote: "bei größerem n wird er kleiner" }];
    const base = { parsed: true, recall: 1 as const, mastery: 74, coreGap: null as { quote: string; note: string } | null, contradictions: [], confusedWith: null, problem: null, retry: "Schreib auf, was mit n geschieht.", answer, transcript: null,
      question: "Was ist der Standardfehler?", family: "deep" as const, form: "explain" as const, ruleOut: "c-sd", pages: [], facts: [], partners: [], assign: null, language: "german" as const };
    const dd = (o: Partial<typeof base> & { verdict?: "pass" | "fail" | null; mode?: "grounded" | "legacy"; op?: "pass" | "fail" } = {}) => {
      const r = decideDeep(marks, E, o.op ?? "fail", o.mode ?? "grounded", { ...base, ...o });
      if (r.status !== "graded") throw new Error(`expected graded, got ${r.status}`);
      return r;
    };
    const p = dd({ verdict: "pass" });
    check("VERDICT pass with a partial core, no rule-out and the model's OP fail: pass, RECALL 1, OP pass, MASTERY 74 → 80, no RETRY, no route",
      p.pass && p.verdict.recall === 1 && p.verdict.op === "pass" && p.verdict.masteryShown === 80 && p.retry === null && p.verdict.errorRoute === null && !p.warnings.includes("verdict_missing"), p.verdict);
    check("…without a VERDICT code's rules decide (warned): fail, MASTERY 74, its RETRY", !dd().pass && dd().warnings.includes("verdict_missing") && dd().verdict.masteryShown === 74 && !!dd().retry);
    const none = decideDeep([], E, "fail", "grounded", { ...base, verdict: "pass" });
    check("…a pass lifts RECALL 0 to 1 (the memory dial counts it)", none.status === "graded" && none.pass && none.verdict.recall === 1);
    const gap = dd({ verdict: "pass", coreGap: { quote: "bei größerem n wird er kleiner", note: "verwechselt n mit der Streuung" } });
    check("…a verified core gap stays stored but decides nothing", gap.pass && !!gap.verdict.coreGap);
    const fail = decideDeep([...marks.slice(0, 1), { id: "E2", mark: "present", quote: "bei größerem n wird er kleiner" }, { id: "E3", mark: "absent", quote: null }], E.slice(0, 2), "pass", "grounded",
      { ...base, ruleOut: null, recall: 2, mastery: 92, verdict: "fail" });
    check("VERDICT fail over every core present and OP pass: fail, MASTERY 92 → 79, RECALL 2 kept, no RETRY (nothing missed)",
      fail.status === "graded" && !fail.pass && fail.verdict.masteryShown === 79 && fail.verdict.recall === 2 && fail.retry === null, fail.status === "graded" ? fail.verdict : fail);
    check("legacy mode (a ladder twin) follows the VERDICT too", dd({ verdict: "pass", mode: "legacy", mastery: 55 }).pass && !dd({ verdict: "fail", mode: "legacy", mastery: 95 }).pass);
    check("PROBLEM → void, MASTERY „-“ → ungraded, whatever the VERDICT", decideDeep(marks, E, "pass", "grounded", { ...base, verdict: "pass", problem: { note: "mehrdeutig" } }).status === "void"
      && decideDeep(marks, E, "pass", "grounded", { ...base, verdict: "pass", mastery: null }).status === "ungraded");
    const step = (v: "pass" | "fail") => ({ stepId: v === "pass" ? "S1" : "S2", outcome: dd({ verdict: v }) });
    check("a chain passes when every step's VERDICT does; one fail fails it", combineChain([step("pass"), { ...step("pass"), stepId: "S2" }], "german").status === "graded"
      && (combineChain([step("pass"), { ...step("pass"), stepId: "S2" }], "german") as { pass: boolean }).pass && !(combineChain([step("pass"), step("fail")], "german") as { pass: boolean }).pass);
  }

  // §4 routing
  console.log("§4 gradeAnswer: every typed answer to the AI, a tap to code");
  type Item = Parameters<typeof gradeAnswer>[0];
  type Req = Parameters<typeof gradeAnswer>[2];
  const run = (item: Item, secret: ItemSecret, r: Partial<Req>) => gradeAnswer(item, secret, r as Req, { lexicon: null, exp: 0, chainLast: false });
  const isMicro = (g: ReturnType<typeof run>, type: string) => g.status === "pending" && g.grader === "micro" && eq(g.task, { role: "grader_micro", type });
  {
    const st = { id: "I1", family: "statement", form: null, text: "Der Standardfehler sinkt mit wachsendem n.", conceptId: "C1", payload: null } as unknown as Item;
    const S: ItemSecret = { family: "statement", verdict: "true", factId: "F1", mutation: null, correction: { text: "x", factIds: ["F1"] }, elements: [{ id: "E1", text: "sinkt mit n", factIds: ["F1"], core: true, kind: "fact" }] };
    const wrongReason = run(st, S, { verdict: false, reason: "weil n nichts ändert" }), rightReason = run(st, S, { verdict: true, reason: "weil er durch Wurzel n geteilt wird" });
    check("a statement with a reason: the AI's whatever the tap (TYPE reason), code's tap match its hint", isMicro(wrongReason, "reason") && isMicro(rightReason, "reason")
      && (wrongReason.codeResult as { verdict: string }).verdict === "wrong", [wrongReason, rightReason]);
    const tapRight = run(st, S, { verdict: true }), tapWrong = run(st, S, { verdict: false }), noTap = run(st, S, { dontKnow: true });
    check("…no reason: the tap compared by code — right → correct (no longer partial), wrong → wrong; no tap → wrong, gave up",
      tapRight.status === "graded" && tapRight.verdict === "correct" && tapWrong.verdict === "wrong" && !tapWrong.gaveUp && noTap.verdict === "wrong" && noTap.gaveUp);
    const K: NumberKey = { id: "k-t", label: "t", value: 2.36, decimals: 2, unit: null, tolerance: "exact", anchor: "t = 2,36", page: 2 };
    const P = (o: Partial<Extract<ItemSecret, { family: "procedure" }>> = {}): ItemSecret => ({ family: "procedure", procedure: "P1", variant: null, steps: [{ id: "s1", text: "t berechnen", result: [K] }], final: [K],
      interpretation: { id: "E1", text: "Der Unterschied ist signifikant", factIds: [], core: true, kind: "fact" }, selfExplain: null, ...o });
    const full = { id: "I2", family: "procedure", form: "full", text: "Berechne t.", conceptId: null, payload: null } as unknown as Item;
    const typed = run(full, P(), { fields: { "k-t": "2.4" } });
    check("a calculation he typed: TYPE calc, code's number fields kept as its hint (2.4 for 2,36: wrong by code)", isMicro(typed, "calc")
      && (typed.codeResult as { verdict: string }).verdict === "wrong", typed);
    const worked = { ...full, form: "worked" } as Item;
    const why = run(worked, P({ selfExplain: { id: "E1", text: "Der Standardfehler steht im Nenner", factIds: [], core: true, kind: "fact" } }), { text: "weil man durch den SE teilt" });
    const nothing = run(worked, P({ interpretation: null }), { text: "irgendein Satz" });
    check("…a worked one's self-explanation: TYPE calc; with neither a key nor an explanation to grade against: code's correct; nothing typed: wrong, gave up",
      isMicro(why, "calc") && nothing.status === "graded" && nothing.verdict === "correct" && run(full, P(), {}).gaveUp, [why, nothing]);
    const sc = { id: "I3", family: "single_choice", form: null, text: "Was ist der SE?", conceptId: null, payload: null } as unknown as Item;
    const SC: ItemSecret = { family: "single_choice", factId: "F1", options: [{ text: "a", correct: true, source: "fact", candidateId: null, factIds: [], mutation: null, whyWrong: null },
      { text: "b", correct: false, source: "mutation", candidateId: "m", factIds: [], mutation: "number_shift", whyWrong: null }] };
    check("a single choice stays code's (a tap)", run(sc, SC, { choice: "A" }).grader === "code" && run(sc, SC, { choice: "A" }).status === "graded");
    const fam = (family: string, form: string | null = null) => microType({ family, form } as Item);
    check("microType (the answer's task, a regrade's, a mock submit's): term, list, reason, calc, forward, study_brief, retry, why_wrong",
      fam("reverse_cue") === "term" && fam("set_recall") === "list" && fam("statement") === "reason" && fam("procedure", "worked") === "calc" && fam("procedure", "full") === "calc"
      && fam("forward_cue") === "forward" && fam("forward_cue", "study_brief") === "study_brief" && fam("retry") === "retry" && fam("why_wrong") === "why_wrong");
  }

  // §5 compose
  console.log("§5 the micro request: calc, a closer term, a statement's KEY");
  {
    const K: NumberKey = { id: "k-t", label: "t", value: 2.36, decimals: 2, unit: null, tolerance: "exact", anchor: "t = (4,5 − 3,2) / 0,55 = 2,36", page: 2 };
    const item = (id: string, family: GradeItem["family"], form: string | null, text: string, secret: ItemSecret): GradeItem => ({
      id, family, lane: "breadth", form, depth: null, operation: null, cardKind: null, text, secret, targets: { facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null },
      conceptId: null, lectureId: "L1", moduleCode: "M5", cardRev: 1, gradingMode: "grounded", holdout: false, status: "live",
    });
    const ITEMS = [
      item("i-calc", "procedure", "full", "Berechne t und deute es.", { family: "procedure", procedure: "P1", variant: null, steps: [], final: [K],
        interpretation: { id: "E1", text: "Der Unterschied ist signifikant", factIds: [], core: true, kind: "fact" }, selfExplain: null }),
      item("i-rc", "reverse_cue", null, "Wie heißt die Streuung des Mittelwerts?", { family: "reverse_cue", key: { label: "Standardfehler", ownerId: "F1", slotType: "term", accept: [{ form: "Standardfehler", origin: "key" }], pending: [] } }),
      item("i-st", "statement", null, "Der Standardfehler sinkt mit wachsendem n.", { family: "statement", verdict: "true", factId: "F1", mutation: null, correction: { text: "x", factIds: ["F1"] },
        elements: [{ id: "E1", text: "Der SE sinkt mit wachsendem n", factIds: [], core: true, kind: "fact" }] }),
    ];
    const attempt = (id: string, itemId: string, answerText: string, o: Partial<GradeAttempt> = {}): GradeAttempt => ({
      id, itemId, rundeId: "R1", stepId: null, answerText, payload: {}, sketches: [], cardRev: 1, status: "pending", gaveUp: false, elements: [] as ElementMark[], ...o,
    } as GradeAttempt);
    const ATTEMPTS = [
      attempt("a-calc", "i-calc", "Der Unterschied ist signifikant.", { payload: { fields: { "k-t": "2.36" }, reason: "Der Unterschied ist signifikant." },
        codeResult: { fields: [{ key: "k-t", ok: true, given: 2.36, expected: "2,36", reason: null }], verdict: "correct" } }),
      attempt("a-rc", "i-rc", "Standardabweichung", { codeResult: { verdict: "wrong", matchedForm: null, edits: null, refusal: "minimal_pair", closer: { termId: "t-sd", label: "Standardabweichung" } } }),
      attempt("a-st", "i-st", "weil n im Nenner steht", { payload: { verdict: false } }),
      attempt("a-rc2", "i-rc", "Mittelwertstreuung", { codeResult: { verdict: "pending", matchedForm: null, edits: null, refusal: "closer_term", closer: { termId: "t-mw", label: "Mittelwertstreuung" } } }),
      attempt("a-rc3", "i-rc", " Standardfehlerquote ", { codeResult: { verdict: "wrong", matchedForm: null, edits: null, refusal: "minimal_pair", closer: null } }),
      attempt("a-rc4", "i-rc", "der Standardfehler des Mittelwerts geteilt durch die Wurzel aus n Beobachtungen", { codeResult: { verdict: "wrong", matchedForm: null, edits: null, refusal: "minimal_pair", closer: null } }),
    ];
    const READS = {
      attempts: async (_u: string, ids: readonly string[]) => ids.flatMap((id) => ATTEMPTS.filter((a) => a.id === id)),
      item: async (_u: string, id: string) => ITEMS.find((i) => i.id === id) ?? null,
      facts: async () => [], concepts: async () => [],
    } as unknown as GradeReads;
    const task = (id: string, attemptId: string, type: string) => ({ id, runId: "run1", userId: "u1", key: `gr:${attemptId}`, role: "grader_micro", input: { attemptId, type } }) as never;
    const ctx = { userId: "u1", language: "german", now: new Date("2026-10-23T08:00:00Z"), run: {}, formatReminder: false, onlyKeys: null, coalesced: [task("t2", "a-rc", "term"), task("t3", "a-st", "reason"), task("t4", "a-rc2", "term"), task("t5", "a-rc3", "term"), task("t6", "a-rc4", "term")] } as never;
    const call = await gradeIO(READS).micro.compose(ctx, task("t1", "a-calc", "interpret"));
    const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
    check("a calculation as TYPE calc (a task of before saying interpret too): its number key with the Musterlösung quote, then its line",
      text.includes("TYPE: calc") && text.includes("- E1 core: t = 2,36 („t = (4,5 − 3,2) / 0,55 = 2,36“ S. 2)") && text.includes("- E2 core: Der Unterschied ist signifikant"), text);
    check("…his answer: each number with what he typed in its field, then his sentence", text.includes("Q: Q1\nt = 2.36\nDer Unterschied ist signifikant."), text);
    check("[owner, 2026-11-01] a key: code's closer term is no CONFUSIONS line (before: „ein anderer Begriff dieses Moduls“) — the AI judges unbiased",
      !text.includes("- Standardabweichung —") && !text.includes("ein anderer Begriff dieses Moduls") && text.includes("Q: Q4\nMittelwertstreuung") && !text.includes("- Mittelwertstreuung —"), text);
    check("a statement: KEY true beside TYPE reason, his tap before his reason", text.includes("TYPE: reason") && text.includes("KEY: true") && text.includes("Stimmt nicht. weil n im Nenner steht"), text);
    check("…nor his own term code refused as a minimal pair (before: „… kein Tippfehler“); with no partners CONFUSIONS reads „-“",
      !text.includes("Standardfehlerquote —") && !text.includes("kein Tippfehler") && !text.includes("Beobachtungen — ") && text.includes("CONFUSIONS:\n-"), text);
    check("the prompt asks every block's VERDICT", call.request.config.systemInstruction.includes("VERDICT: [correct | partial | wrong]"));
    const sys = call.request.config.systemInstruction;
    check("[review 10-24] the term rule is strict on a number key, a wrong number never correct; a right tap with a thin reason correct",
      sys.includes("Ist E1 eine Zahl, ist E1 nur bei demselben Wert present") && sys.includes("ein anderer Wert ist wrong, nie ein Tippfehler")
      && sys.includes("Nie correct ist ein anderer Wert für eine Zahl im Kern") && sys.includes("eine richtige Wahl ist correct, auch wenn die Begründung dünn ist")
      && !sys.includes("die nichts davon trägt, ist partial"));
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptverdicts (AI verdict): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
