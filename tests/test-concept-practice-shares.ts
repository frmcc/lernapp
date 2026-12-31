// @suite conceptcontracts
/**
 * Konzept-Lernen team engine — the exam profile's weight on the practice (owner, 2026-11-24; pure, statistics fixtures,
 * root rule 12). He asked for more questions to tick in modules whose Klausur is multiple choice, „je nachdem, wie viel
 * ich sage, dass die Klausur Multiple Choice ist“, and for it to stay balanced for learning. Pinned: the weight by the days
 * to the exam (`concept-profile.ts › examShareWeight`), the shares the form picker draws against (`› practiceShares`,
 * `› practiceJudgeShare`), what an exam leaves of an upload's depth-4 slots (`› openDepthShare`, `concept-policy.ts ›
 * fullSlotsOf`) and the profile form's line (`concept-labels.ts › practiceNote`, rendered by `ConceptProfileForm`). The policy numbers themselves are pinned
 * in tests/test-concept-contracts.ts §1; the phase side (`concept-window.ts › formMix`) in tests/test-concept-window.ts.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptProfileForm } from "../src/components/concepts/ConceptProfileForm";
import { practiceNote } from "../src/lib/concepts/concept-labels";
import { CONCEPT_POLICY as P, fullSlotsOf } from "../src/lib/concepts/concept-policy";
import { examShareWeight, openDepthShare, practiceJudgeShare, practiceShares, type ModuleProfile } from "../src/lib/concepts/concept-profile";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const at = "2026-10-01T06:00:00.000Z";
type Mix = ModuleProfile["formatMix"];
const confirmed = (formatMix: Mix) => ({ formatMix, confirmedAt: at });
const draft = (formatMix: Mix) => ({ formatMix, confirmedAt: null });
const mix: Mix = { sc: 10, mc: 10, kprim: 5, statement: 5, open_short: 30, case: 10, open_long: 10, calc: 15, output: 5 };

// §1 the weight
console.log("the exam's weight");
{
  const w = (k: number | null) => examShareWeight(k, P.format);
  check("0.3 without a date and beyond 21 days, a straight line to 1 at 7 days and below",
    w(null) === 0.3 && w(60) === 0.3 && w(22) === 0.3 && w(21) === 0.3 && near(w(14), 0.65) && near(w(10.5), 0.825) && w(7) === 1 && w(0) === 1);
  check("never falls as the exam nears", Array.from({ length: 40 }, (_, k) => w(k)).every((v, k, all) => k === 0 || v <= all[k - 1]));
}

// §2 the shares
console.log("practice shares");
{
  const sc = confirmed({ sc: 100 }), half = confirmed({ sc: 30, mc: 20, open_short: 50 });
  const shares = (p: Parameters<typeof practiceShares>[0], cap: number, weight: number) => practiceShares(p, { cap, weight }, P.format);
  check("unconfirmed → the labelled default under the cap, statements 0.15, whatever the weight",
    [null, draft({ sc: 100 })].every((p) => eq(shares(p, 0.3, 1), { closed: 0.2, baseClosed: 0.2, statement: 0.15, baseStatement: 0.15, labelledDefault: true })));
  check("confirmed → the larger of the capped share and weight × the own share",
    eq(shares(sc, 0.3, 0.5), { closed: 0.5, baseClosed: 0.3, statement: 0.15, baseStatement: 0.15, labelledDefault: false }) && shares(sc, 0.6, 1).closed === 1 &&
    shares(sc, 0.6, 0.75).closed === 0.75);
  check("never below the base: no weight after the last exam, an exam inside the caps, an open exam stays 0",
    shares(sc, 0.3, 0).closed === 0.3 && shares(half, 0.3, 0.5).closed === 0.3 && shares(half, 0.6, 1).closed === 0.5 && shares(half, 0.6, 1).baseClosed === 0.5 &&
    shares(confirmed({ case: 100 }), 0.6, 1).closed === 0);
  check("a weight outside 0–1 is clamped", shares(sc, 0.3, 7).closed === 1 && shares(sc, 0.3, -2).closed === 0.3);
  check("judge share (statement+kprim+mc)/100, confirmed only",
    near(practiceJudgeShare(confirmed(mix)), 0.2) && practiceJudgeShare(draft(mix)) === 0 && practiceJudgeShare(null) === 0);
  check("statements 0.15 → 0.3 by the judge share and the weight",
    shares(half, 0.6, 1).statement === 0.18 && shares(confirmed({ kprim: 100 }), 0.6, 1).statement === 0.3 && shares(confirmed({ kprim: 100 }), 0.3, 0.5).statement === 0.225 &&
    shares(confirmed({ mc: 100 }), 0.3, 0).statement === 0.15);
}

// §3 depth-4 slots
console.log("depth-4 slots");
{
  check("open depth share: 1 − closed (statements too) of a confirmed profile, else 1",
    near(openDepthShare(confirmed(mix)), 0.7) && openDepthShare(confirmed({ sc: 100 })) === 0 && openDepthShare(draft({ sc: 100 })) === 1 && openDepthShare(null) === 1 &&
    openDepthShare(confirmed({})) === 1);
  const open = (m: number, share: number | undefined) => fullSlotsOf({ minutesPerUpload: m, daysToExam: 100, openShare: share });
  check("the slots times what the exam leaves open, a half rounding down: 2 → 2 · 2 · 1 · 1 · 0 at 1 · 0.8 · 0.7 · 0.5 · 0.2; 1 → 1 · 0 · 0 at 0.6 · 0.5 · 0",
    open(130, undefined) === 2 && open(130, 1) === 2 && open(130, 0.8) === 2 && open(130, 0.7) === 1 && open(130, 0.5) === 1 && open(130, 0.2) === 0 &&
    open(115, 0.6) === 1 && open(115, 0.5) === 0 && open(115, 0) === 0 && open(100, 0) === 0 && open(130, -1) === 0);
  check("a late upload still gets none, whatever the exam leaves open", fullSlotsOf({ minutesPerUpload: 130, daysToExam: 20, openShare: 1 }) === 0);
}

// §4 the form's line
console.log("the profile form's line");
{
  const pct = (v: number) => `${Math.round(v)} %`;
  const de = (m: Mix) => practiceNote(m, true, pct), en = (m: Mix) => practiceNote(m, false, pct);
  const all = de({ sc: 100 }) ?? "";
  check("100 % single choice: as before in term (0.3 drawn, 23 % of the reviews), half in the exam week, no transfer questions",
    all.includes("im Semester etwa 23 %") && all.includes("vor der Klausur etwa 50 %") && all.includes("nie zweimal hintereinander") && all.endsWith("Neue Vorlesungen bekommen keine Transferfragen."), all);
  const mid = de({ sc: 50, open_short: 50 }) ?? "";
  check("half ticked: 23 % and 33 %, at most half the transfer questions", mid.includes("etwa 23 %") && mid.includes("etwa 33 %") && mid.endsWith("höchstens halb so viele Transferfragen."), mid);
  const low = de({ sc: 20, case: 80 }) ?? "";
  check("a mostly open exam: its own 20 % (17 % of the reviews), every transfer slot kept", low.includes("im Semester etwa 17 %") && low.includes("vor der Klausur etwa 17 %") && !low.includes("Transferfragen"), low);
  check("an open exam changes nothing: no line", de({ open_short: 60, case: 40 }) === null && en({ open_long: 100 }) === null);
  check("statements only: no single choice, only the transfer sentence", de({ statement: 100 }) === "Neue Vorlesungen bekommen keine Transferfragen.");
  check("English says the same", (en({ sc: 100 }) ?? "").includes("about 23 % in term") && (en({ sc: 100 }) ?? "").endsWith("New lectures get no transfer questions."), en({ sc: 100 }) ?? "");
}

// §5 the form shows it
console.log("the profile form shows it");
{
  const none = () => {}, never = async () => false;
  const form = (formatMix: Mix, language = "german") => renderToStaticMarkup(createElement(ConceptProfileForm, {
    formKey: "pr-m5", language, saving: false, error: null, examRows: [], onDraft: none, onSave: none, onClose: none, onAddExam: never, onUpdateExam: never, onDeleteExam: never,
    draft: { id: "pr-m5", semester: 3, subjectMain: "Statistik II", moduleCode: "M5", teil: 0, examId: null, formatMix, durationMin: 90, aids: [], literature: { slides: true, chapters: [] },
      teilScope: "own", software: null, successorCode: null, hasAltklausur: false, source: null, note: "", confirmedAt: null },
  }));
  const line = (html: string) => /class="help-pop"><span data-profile-practice[^>]*>([^<]*)<\/span>/.exec(html)?.[1] ?? null;
  const ticked = line(form({ sc: 100 })) ?? "";
  check("a full mix with single choice: the line behind the shares' „?“, in his language",
    ticked.startsWith("So übst du damit:") && ticked.includes("im Semester etwa 23") && ticked.endsWith("keine Transferfragen.") &&
    (line(form({ sc: 100 }, "english")) ?? "").startsWith("How you practise with it:"), ticked);
  check("no line while the format is unknown, the shares do not add up, or the mix changes nothing",
    line(form({})) === null && line(form({ sc: 60 })) === null && line(form({ sc: 60, case: 50 })) === null && line(form({ open_short: 60, case: 40 })) === null);
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nall practice-share checks passed");
