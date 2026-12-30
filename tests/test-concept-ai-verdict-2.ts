// @suite conceptverdicts
/**
 * [owner, 2026-10-23] Appeals of the AI's quick grades (keys, lists and calculations are appealable now) — a file of
 * `npm run test:conceptverdicts`, beside `tests/test-concept-ai-verdict.ts` along its size cap. Pure (in-memory reads, no model call;
 * the composer's modules build a database client they never query); statistics only (root rule 12).
 *
 * Pinned:
 *   §1 `src/lib/concepts/concept-verdicts.ts › acceptAppeal`: a raise keeps a present re-mark code could not verify present (a list's
 *      member hit, as `› decideMicro` does on a correct VERDICT); a lower or a keep lifts nothing.
 *   §2 `src/lib/grading/team-grade-io.ts › appealContext`, `› appealPages` and the appeal compose of a key and a calculation: their
 *      micro elements (`team-grade-micro.ts › microElements`) are Q1's — the key's fact keyed, its page cited, each GRADE line with
 *      its slide or Musterlösung quote; a Musterlösung quote is no fact (`team-grade-micro.ts › isKeyEvidence`); [review 10-24] the
 *      grade entry's own lines (`team-grade-io.ts`' typeLines): a statement's TYPE reason and KEY — a wrong tap with a quibbling
 *      reason no longer reaches the appeal without its key —, an ordered list's ORDERED, a key's TYPE term; the appeal prompt's rule.
 */
// SECTIONS (grep "^// §"): §1 appeal raise · §2 appeal context
import os from "node:os";
import path from "node:path";
import type { ItemElement, NumberKey } from "../src/lib/concepts/concept-item-types";
import type { GradeAttempt, GradeItem, GradeReads } from "../src/lib/grading/team-grade-reads";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-ai-verdict-2-never-queried.db")}`;
  const { acceptAppeal } = await import("../src/lib/concepts/concept-verdicts");
  const { appealContext, appealPages, gradeIO } = await import("../src/lib/grading/team-grade-io");

  // §1 appeal raise
  console.log("§1 acceptAppeal: a raise keeps an unverified present re-mark present");
  {
    const M: ItemElement[] = ["Varianz", "Spannweite", "Interquartilsabstand"].map((text, i) => ({ id: `M${i}`, text, factIds: [], core: true, kind: "fact" }));
    const stored = { kind: "micro" as const, marks: [{ id: "M0", mark: "present" as const, quote: "Varianz", verified: true }, { id: "M1", mark: "absent" as const, quote: null, verified: false },
      { id: "M2", mark: "absent" as const, quote: null, verified: false }], modelOp: null, op: null, mastery: null, masteryShown: null, recall: null, pass: null, coreGap: null,
      contradictions: [], confusedWith: null, errorRoute: null, outcome: "partial" as const };
    const reply = (verdict: "raise" | "keep" | "lower") => ({ verdict, marks: [{ id: "M1", mark: "present" as const, quote: "Spannweite" }, { id: "M2", mark: "present" as const, quote: "Quartilsabstand der Mitte" }],
      pageSupport: null, cardWrong: false, patches: [], note: "-" });
    const ctx = { elements: M, answer: "Varianz, Spannweite und der IQR", transcript: null, pages: [], mode: "grounded" as const, ruleOut: null, assign: null, family: "set_recall" as const, form: null };
    const up = acceptAppeal(reply("raise"), stored, ctx);
    check("raise → correct: the verified re-mark stored, the unverified present one present too (verified false) — every member a hit, as in decideMicro",
      up.state === "raised" && up.outcome === "correct" && up.marks[1].mark === "present" && up.marks[1].verified && up.marks[2].mark === "present" && !up.marks[2].verified, up.marks);
    const low = acceptAppeal(reply("lower"), stored, ctx);
    check("…lower → wrong lifts nothing it could not verify; keep → the stored marks", low.outcome === "wrong" && low.marks[2].mark === "absent"
      && eq(acceptAppeal(reply("keep"), stored, ctx).marks, stored.marks), low.marks);
  }

  // §2 appeal context
  console.log("§2 an appeal of a key and of a calculation reads what its grade read");
  {
    const F = { id: "f-se", conceptId: "c-se", lectureId: "L1", moduleCode: "M5", sourceId: "src1", page: 5, anchor: "Der Standardfehler ist die Streuung des Mittelwerts über viele Stichproben.",
      text: "Standardfehler: Streuung des Mittelwerts", system: null } as unknown as Awaited<ReturnType<GradeReads["facts"]>>[number];
    const K: NumberKey = { id: "k-t", label: "t", value: 2.36, decimals: 2, unit: null, tolerance: "exact", anchor: "t = (4,5 − 3,2) / 0,55 = 2,36", page: 2 };
    const base = { lane: "breadth", depth: null, operation: null, cardKind: null, targets: { facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null },
      conceptId: null, lectureId: "L1", moduleCode: "M5", cardRev: 1, gradingMode: "grounded", holdout: false, status: "live" };
    const ITEMS = [
      { ...base, id: "i-rc", family: "reverse_cue", form: null, text: "Wie heißt die Streuung des Mittelwerts?", secret: { family: "reverse_cue", key: { label: "Standardfehler", ownerId: "f-se", slotType: "term",
        accept: [{ form: "Standardfehler", origin: "key" }, { form: "SE", origin: "page" }], pending: [] } } },
      { ...base, id: "i-calc", family: "procedure", form: "full", text: "Berechne t.", secret: { family: "procedure", procedure: "P1", variant: null, steps: [], final: [K],
        interpretation: { id: "E1", text: "Der Unterschied ist signifikant", factIds: [], core: true, kind: "fact" }, selfExplain: null } },
      { ...base, id: "i-st", family: "statement", form: null, text: "Die Standardabweichung ist die Varianz geteilt durch n.", secret: { family: "statement", verdict: "false", factId: "f-se",
        mutation: "swap", correction: { text: "Die Standardabweichung ist die Wurzel aus der Varianz.", factIds: [] },
        elements: [{ id: "E1", text: "Die Standardabweichung ist die Wurzel aus der Varianz", factIds: [], core: true, kind: "fact" }] } },
      { ...base, id: "i-set", family: "set_recall", form: null, text: "Nenne die Schritte eines Tests in ihrer Reihenfolge.", secret: { family: "set_recall", ordered: true,
        members: ["Hypothesen formulieren", "Signifikanzniveau festlegen", "Teststatistik berechnen"].map((label, i) => ({ label, accept: [{ form: label, origin: "key" }], position: i + 1, factId: null })) } },
    ] as unknown as GradeItem[];
    const appealed = { rundeId: "R1", stepId: null, sketches: [], cardRev: 1, status: "graded", grader: "micro", gaveUp: false, appeal: "pending", appealText: "Das ist dasselbe." };
    const ATTEMPTS = [
      { ...appealed, id: "ap-rc", itemId: "i-rc", answerText: "Mittelwertsfehler", payload: {}, verdict: "wrong", elements: [{ id: "E1", mark: "absent", quote: null, verified: false }],
        codeResult: { verdict: "pending", matchedForm: null, edits: null, refusal: "no_match", closer: null } },
      { ...appealed, id: "ap-calc", itemId: "i-calc", answerText: "signifikant", payload: { fields: { "k-t": "2.4" }, reason: "signifikant" }, verdict: "partial",
        elements: [{ id: "K:k-t", mark: "partial", quote: "2.4", verified: true }, { id: "E1", mark: "present", quote: "signifikant", verified: true }],
        codeResult: { fields: [{ key: "k-t", ok: false, given: 2.4, expected: "2,36", reason: null }], verdict: "wrong" } },
      { ...appealed, id: "ap-st", itemId: "i-st", answerText: "Die Standardabweichung ist die Wurzel aus der Varianz.", payload: { verdict: true }, verdict: "wrong",
        elements: [{ id: "E1", mark: "absent", quote: null, verified: false }], codeResult: { verdict: "wrong", truth: false, chosen: true, mutation: "swap", correction: null } },
      { ...appealed, id: "ap-set", itemId: "i-set", answerText: "Teststatistik berechnen\nHypothesen formulieren", payload: {}, verdict: "partial",
        elements: [{ id: "M0", mark: "present", quote: "Hypothesen formulieren", verified: true }], codeResult: null },
    ] as unknown as GradeAttempt[];
    const READS = {
      attempts: async (_u: string, ids: readonly string[]) => ids.flatMap((id) => ATTEMPTS.filter((a) => a.id === id)),
      item: async (_u: string, id: string) => ITEMS.find((i) => i.id === id) ?? null, chainSteps: async () => [],
      facts: async (_u: string, ids: readonly string[]) => (ids.includes(F.id) ? [F] : []), concepts: async () => [], card: async () => null, lecture: async () => null,
      lexicon: async () => ({ moduleCode: "M5", terms: [] }), chem: async () => false,
      citedPages: async (_u: string, ids: readonly string[]) => (ids.includes(F.id) ? [{ sourceId: "src1", page: 5, label: null, title: "Folie 5", text: F.anchor, factIds: [F.id] }] : []),
      pageTexts: async (_u: string, _s: string, pages: readonly number[]) => new Map(pages.map((p) => [p, `Seite ${p}`])),
    } as unknown as GradeReads;
    const x = await appealContext(READS, "u1", { attemptId: "ap-rc" }, "german");
    const pages = x ? await appealPages(READS, "u1", x.deep) : [];
    check("a key's appeal: its E1 is Q1's element, the key's fact keyed (F1, PATCH-able) and its page cited with its neighbours",
      !!x && x.deep.steps[0].elements[0]?.text === "Standardfehler (SE)" && x.deep.facts.has("f-se") && x.deep.factKeys.get("f-se") === "F1" && eq(pages.map((p) => p.page), [4, 5, 6]), [x?.deep.steps[0], pages]);
    const task = (attemptId: string) => ({ id: `t-${attemptId}`, runId: "run1", userId: "u1", key: `ap:${attemptId}`, role: "appeal", input: { attemptId } }) as never;
    const ctx = { userId: "u1", language: "german", now: new Date("2026-10-23T08:00:00Z"), run: {}, formatReminder: false, onlyKeys: null, coalesced: null } as never;
    const io = gradeIO(READS);
    const text = (c: Awaited<ReturnType<typeof io.appeal.compose>>) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
    const rc = text(await io.appeal.compose(ctx, task("ap-rc")));
    check("…its GRADE line with the slide quote, its page in PAGES", rc.includes("- E1 core: Standardfehler (SE) („Der Standardfehler ist die Streuung des Mittelwerts über viele Stichproben.“ S. 5) — absent")
      && rc.includes("[S. 5] Seite 5"), rc);
    const cx = await appealContext(READS, "u1", { attemptId: "ap-calc" }, "german");
    const calc = text(await io.appeal.compose(ctx, task("ap-calc")));
    check("a calculation's appeal: each number key with its Musterlösung quote, his fields as the answer; the quotes are no fact (never keyed)",
      calc.includes("- E1 core: t = 2,36 („t = (4,5 − 3,2) / 0,55 = 2,36“ S. 2) — partial | \"2.4\"") && calc.includes("- E2 core: Der Unterschied ist signifikant — present")
      && calc.includes("t = 2.4\nsignifikant") && !!cx && cx.deep.factKeys.size === 0, calc);
    const st = await io.appeal.compose(ctx, task("ap-st")), stText = text(st);
    check("[review 10-24] a statement's appeal: TYPE reason and its KEY in QUESTION, his tap before his reason (before: no KEY, a wrong tap raisable to correct)",
      stText.includes("TYPE: reason\nKEY: false\nQUESTION: Die Standardabweichung ist die Varianz geteilt durch n.") && stText.includes("Stimmt. Die Standardabweichung ist die Wurzel aus der Varianz."), stText);
    const set = text(await io.appeal.compose(ctx, task("ap-set")));
    check("…an ordered list's appeal: TYPE list, ORDERED yes; a key's: TYPE term, no KEY or ORDERED", set.includes("TYPE: list\nORDERED: yes\nQUESTION:")
      && rc.includes("TYPE: term\nQUESTION:") && !rc.includes("KEY:") && !rc.includes("ORDERED:"), [set, rc]);
    check("…the appeal prompt: a choice against the KEY is never a raise; an ordered list's order counts",
      st.request.config.systemInstruction.includes("Widerspricht sie dem KEY, ist das nie ein raise") && st.request.config.systemInstruction.includes("Bei ORDERED: yes muss die Reihenfolge ungefähr stimmen"));
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptverdicts (AI verdict, appeals): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
