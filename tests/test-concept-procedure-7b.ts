// @suite conceptprocedure
/**
 * Konzept-Lernen P14 — §2 of tests/test-concept-procedure-7.ts, moved along the size cap ([owner, 2026-10-23]):
 * `concept-attempt-grade.ts › gradeAnswer` on procedure items — the fields read through `concept-procedure-keys.ts ›
 * fieldNumberText` (`concept-keyed-grade.ts › gradeNumber`), a typed calculation the AI's (TYPE calc, code's reading its hint),
 * a give-up code's. Pure (the attempt grader's module builds a database client it never queries); statistics only (root rule 12).
 */
import os from "node:os";
import path from "node:path";
import { FADED1, SENTENCE, SHEET, finalOnly, key, pureRow, req, tTest, type Field } from "./concept-procedure-fixtures";
import type { ItemSecret, NumberKey } from "../src/lib/concepts/concept-item-types";
import type { AttemptRequest } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-procedure-7b-never-queried.db")}`;
  const grade = await import("../src/lib/concepts/concept-attempt-grade");
  const { gradeNumber } = await import("../src/lib/concepts/concept-keyed-grade");
  console.log("§2 gradeAnswer");
  const g = (form: string, secret: ItemSecret, x: Partial<AttemptRequest>, payload: object = SHEET) =>
    grade.gradeAnswer(pureRow(form, payload), secret, req(x), { lexicon: null, exp: 0, chainLast: false });
  type G = ReturnType<typeof g>;
  const fieldsOf = (r: G) => (r.codeResult as { fields?: Field[] } | null)?.fields ?? [];
  const field = (r: G, k: string) => fieldsOf(r).find((f) => f.key === k);
  const faded = (t: string, df: string, x: Partial<AttemptRequest> = {}) => g("faded", tTest(), { fields: { "s3.1": t, "s3.2": df }, ...x }, FADED1);
  /** Each field ✓ or why not, then the code verdict ([owner, 2026-10-23] a call: the grader and code's hint). */
  const sum = (r: G) => `${fieldsOf(r).map((f) => (f.ok ? "✓" : f.reason)).join(",")} ${r.grader === "code" ? r.verdict : `${r.grader}:${(r.codeResult as { verdict?: string }).verdict}`}${r.gaveUp ? " gave up" : ""}`;
  const ok236 = faded("2,36", "28");
  check("faded:1 asks the last step's keys, read by code as the AI's hint (TYPE calc): the number read, the key as printed",
    eq(fieldsOf(ok236).map((f) => [f.key, f.given, f.expected]), [["s3.1", 2.36, "2,35"], ["s3.2", 28, "28"]]) && ok236.status === "pending" && eq(ok236.task, { role: "grader_micro", type: "calc" }));
  for (const [name, r, want] of [
    ["„2,36“ for t = 2,35 right (±1 last digit), df 28 exact", ok236, "✓,✓ micro:correct"],
    ["„2,37“ is two units off: one of two fields → partial", faded("2,37", "28"), "value,✓ micro:partial"],
    ["„2,35 oder 2,4“ states two values and never counts", faded("2,35 oder 2,4", "28"), "several,✓ micro:partial"],
    ["df „29“ for the exact 28: wrong (an integer has no tolerance)", faded("2,35", "29"), "✓,value micro:partial"],
    ["both off: wrong, no give-up", faded("2,60", "27"), "value,value micro:wrong"],
    ["„t(28) = 2,35, p < .05“: df and the p statement are not the value", faded("t(28) = 2,35, p < .05", "28"), "✓,✓ micro:correct"],
    ["nothing written: a give-up graded by code (no call)", g("faded", tTest(), { fields: {} }, FADED1), "missing,missing wrong gave up"],
    ["blank fields: a give-up", faded("  ", ""), "missing,missing wrong gave up"],
    ["„Weiß ich nicht“ over filled fields: a give-up", faded("2,35", "28", { dontKnow: true }), "✓,✓ wrong gave up"],
    ["a full item left empty: a give-up", g("full", tTest(), {}), "missing,missing wrong gave up"],
    ["worked, no self-explanation key: a sentence is credited by code", g("worked", tTest({ why: false }), { reason: SENTENCE }), " correct"],
    ["…sent as text alike", g("worked", tTest({ why: false }), { text: SENTENCE }), " correct"],
    ["…nothing written: a give-up", g("worked", tTest({ why: false }), { reason: "   " }), " wrong gave up"],
    ["…with one: the micro-grader's", g("worked", tTest(), { reason: SENTENCE }), " micro:correct"],
    ["a faded interpretation line: the micro-grader's, fields graded beside it", faded("2,35", "29", { reason: "signifikant" }), "✓,value micro:partial"],
    ["…no line written: the AI's too", faded("2,35", "28"), "✓,✓ micro:correct"],
    ["…none in the Musterlösung: the AI grades the numbers", g("full", tTest({ interpret: false }), { fields: { "f.1": "2,35", "f.2": "28" }, reason: "signifikant" }), "✓,✓ micro:correct"],
  ] as [string, G, string][]) check(name, sum(r) === want, sum(r));
  const faded2 = g("faded", tTest(), { fields: { "s2.1": "0,77", "s3.1": "2,35", "s3.2": "28" } }, { ...SHEET, blankSteps: 2 });
  check("faded:2 asks the last two steps' keys", eq(fieldsOf(faded2).map((f) => f.key), ["s2.1", "s3.1", "s3.2"]) && (faded2.codeResult as { verdict?: string }).verdict === "correct");
  const Z = key("f.1", "z", 1.645, 3, "kritischer Wert z = 1,645", 1);
  const zf = (v: string, k: NumberKey = Z) => field(g("full", finalOnly(k), { fields: { "f.1": v } }), "f.1");
  check("„1.645“ for the key 1,645 (three decimals) is 1,645 by `fieldNumberText` — raw, the thousands 1645",
    zf("1.645")?.ok === true && zf("1.645")?.given === 1.645 && gradeNumber("1.645", Z).ok === false && gradeNumber("1.645", Z).given === 1645);
  check("„-1.645“ for a left-sided −1,645 and „1,645“ right; „1,64“ five units off",
    zf("-1.645", { ...Z, value: -1.645, anchor: "z = −1,645" })?.ok === true && zf("1,645")?.ok === true && zf("1,64")?.ok === false);
  const N = key("f.1", "n", 1645, 0, "insgesamt n = 1.645 Befragte", 1);
  check("„1.645“ for the integer n = 1645 keeps its thousands dot; „1,645“ English thousands (r2 COR-07); „1,64“ wrong",
    zf("1.645", N)?.ok === true && zf("1.645", N)?.given === 1645 && zf("1,645", N)?.given === 1645 && zf("1,64", N)?.ok === false);
  const wWhy = g("worked", tTest(), { reason: SENTENCE }), line = faded("2,35", "29", { reason: "signifikant" });
  check("ONE micro grade each, TYPE calc: worked (no field), faded (the fields' code verdict kept)",
    eq([wWhy.status, wWhy.task, wWhy.codeResult], ["pending", { role: "grader_micro", type: "calc" }, { fields: [], verdict: "correct" }]) &&
    eq([line.status, line.task, (line.codeResult as { verdict?: string }).verdict], ["pending", { role: "grader_micro", type: "calc" }, "partial"]));

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-7b.ts): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
