/**
 * The fixtures of suite conceptprocedure's grading files (tests/test-concept-procedure-7.ts, tests/test-concept-procedure-7b.ts):
 * a two-sample t-test as its Musterlösung prints it — its number keys, interpretation and self-explanation, the procedure secret
 * at each stage, the sheet payloads — and the request and item row `gradeAnswer` reads. Statistics only (root rule 12).
 */
import type { ItemElement, ItemSecret, NumberKey } from "../src/lib/concepts/concept-item-types";
import type { ItemRow } from "../src/lib/concepts/concept-items-store";
import type { AttemptRequest } from "../src/lib/concepts/study-views";

const js = (x: unknown) => JSON.stringify(x);

/* ── a two-sample t-test as its Musterlösung prints it (je 15 Personen, M = 24,1 und 22,3) */

export const key = (id: string, label: string, value: number, decimals: number, anchor: string, page: number): NumberKey =>
  ({ id, label, value, decimals, unit: null, tolerance: decimals >= 1 ? "last_digit" : "exact", anchor, page });
export const SP = key("s1.1", "s_p", 2.1, 2, "s_p = 2,10", 2);
export const SE = key("s2.1", "SE", 0.77, 2, "SE = 2,10 · √(2/15) = 0,77", 2);
export const T = key("s3.1", "t", 2.35, 2, "t = 1,8 / 0,77 = 2,35", 3);
export const DF = key("s3.2", "df", 28, 0, "df = 15 + 15 − 2 = 28", 3);
export const FT = key("f.1", "t", 2.35, 2, "Ergebnis: t(28) = 2,35, p < .05", 4); // FINAL: the result line, another page
export const FDF = key("f.2", "df", 28, 0, "Ergebnis: t(28) = 2,35, p < .05", 4);
export const INTERPRET: ItemElement = { id: "IN", text: "Die Gruppen unterscheiden sich signifikant.", factIds: [], core: true, kind: "reasoning" };
export const WHY: ItemElement = { id: "SX", text: "Bei gleichen Varianzen wird die Streuung gepoolt.", factIds: [], core: true, kind: "reasoning" };
export const tTest = (o: { why?: boolean; interpret?: boolean } = {}): ItemSecret => ({
  family: "procedure", procedure: "P1", variant: null, final: [FT, FDF],
  steps: [{ id: "s1", text: "Gepoolte Streuung", result: [SP] }, { id: "s2", text: "Standardfehler", result: [SE] }, { id: "s3", text: "t und df", result: [T, DF] }],
  interpretation: o.interpret === false ? null : INTERPRET, selfExplain: o.why === false ? null : WHY,
});
/** An output-reading task: one FINAL key, no step. */
export const finalOnly = (k: NumberKey): ItemSecret => ({ family: "procedure", procedure: "P2", variant: null, steps: [], final: [k], interpretation: null, selfExplain: null });
export const STATEMENT = "Je 15 Personen, M = 24,1 und 22,3: Unterscheiden sich die Gruppen (α = .05)?";
export const SHEET = { task: "9f2c41d0a7b3e6c5:1x2y3z:aufgabe2", label: "Aufgabe 2" };
export const FADED1 = { ...SHEET, blankSteps: 1 };
export const SENTENCE = "Weil beide Gruppen dieselbe Varianz haben, wird gepoolt.";

let seq = 0;   // the pure grades' attempt ids
export const req = (x: Partial<AttemptRequest> = {}): AttemptRequest =>
  ({ itemId: "pure", clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 90_000, ...x });
/** The item columns `gradeAnswer` reads. */
export const pureRow = (form: string, payload: object): ItemRow => ({ id: `pure-${form}`, family: "procedure", form, payload: js(payload), text: STATEMENT, conceptId: null, targets: "{}" }) as unknown as ItemRow;
export type Field = { key: string; ok: boolean; given: number | null; expected: string; reason: string | null };
