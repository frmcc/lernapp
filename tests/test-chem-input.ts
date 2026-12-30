// @suite chem
/** Assertions for the chem typing assist. Run: npx tsx tests/test-chem-input.ts */
import { beautifyChemInput, beautifyChemText, beautifyFormulaToken, insertAnswerToken, pushRecentFormula } from "../src/lib/chem/chem-input";

let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) console.log(`  ✓ ${label}`);
  else {
    failed++;
    console.error(`  ✗ ${label}\n      expected ${b}\n      got      ${a}`);
  }
}

console.log("beautifyFormulaToken");
eq(beautifyFormulaToken("H2SO4"), "H₂SO₄", "subscripts");
eq(beautifyFormulaToken("h2so4"), "H₂SO₄", "lowercase rescue");
eq(beautifyFormulaToken("co2"), "CO₂", "lowercase rescue two elements");
eq(beautifyFormulaToken("Fe3+"), "Fe³⁺", "bare-element digit charge");
eq(beautifyFormulaToken("fe3+"), "Fe³⁺", "lowercase bare-element digit charge");
eq(beautifyFormulaToken("al3+"), "Al³⁺", "lowercase aluminium charge");
eq(beautifyFormulaToken("so4^2-"), "SO₄²⁻", "lowercase caret charge");
eq(beautifyFormulaToken("in-"), null, "prose prefix with bare sign stays a word");
eq(beautifyFormulaToken("so-"), null, "German prose hyphen untouched");
eq(beautifyFormulaToken("na+"), null, "lowercase bare sign not enough (prose safety)");
eq(beautifyFormulaToken("SO4^2-"), "SO₄²⁻", "explicit caret charge");
eq(beautifyFormulaToken("C2H5+"), "C₂H₅⁺", "multi-segment keeps digits subscript");
eq(beautifyFormulaToken("Na+"), "Na⁺", "bare sign charge");
eq(beautifyFormulaToken("OH-"), "OH⁻", "hydroxide");
eq(beautifyFormulaToken("Ca(OH)2"), "Ca(OH)₂", "paren groups");
eq(beautifyFormulaToken("CuSO4*5H2O"), "CuSO₄·5H₂O", "hydrate dot with full-size coefficient");
eq(beautifyFormulaToken("NaCl"), null, "no digits → nothing to change");
eq(beautifyFormulaToken("hallo2"), null, "word with digit stays a word");
eq(beautifyFormulaToken("route66"), null, "prose with digits untouched");
eq(beautifyFormulaToken("x2"), null, "invalid element untouched");
eq(beautifyFormulaToken("5+"), null, "bare number-charge untouched");
eq(beautifyFormulaToken("pH"), null, "pH untouched");
eq(beautifyFormulaToken("H₂SO₄"), null, "already pretty → no-op");

console.log("beautifyChemInput");
eq(beautifyChemInput("H2SO4 ", 6), { value: "H₂SO₄ ", caret: 6, formula: "H₂SO₄" }, "boundary space transform");
eq(beautifyChemInput("siehe H2O.", 10), { value: "siehe H₂O.", caret: 10, formula: "H₂O" }, "sentence punctuation boundary");
eq(beautifyChemInput("(H2O)", 5), { value: "(H₂O)", caret: 5, formula: "H₂O" }, "closing paren boundary");
eq(beautifyChemInput("A->", 3), { value: "A→", caret: 2, formula: null }, "arrow");
eq(beautifyChemInput("A<=>", 4), { value: "A⇌", caret: 2, formula: null }, "equilibrium arrow");
eq(beautifyChemInput("A<->", 4), { value: "A↔", caret: 2, formula: null }, "resonance arrow");
eq(beautifyChemInput("A-->", 4), { value: "A-->", caret: 4, formula: null }, "long dash arrow untouched");
eq(beautifyChemInput("H2SO4", 5), { value: "H2SO4", caret: 5, formula: null }, "no boundary yet → wait");
eq(beautifyChemInput("2 H2 + O2 -> ", 12), { value: "2 H2 + O2 → ", caret: 11, formula: null }, "arrow inside equation");
const mid = beautifyChemInput("H2O und mehr", 4);
eq(mid, { value: "H₂O und mehr", caret: 4, formula: "H₂O" }, "mid-text caret only touches its token");
eq(beautifyChemInput("und ca(oh)2 ", 12), { value: "und Ca(OH)₂ ", caret: 12, formula: "Ca(OH)₂" }, "internal parens survive the backward scan");
eq(beautifyChemInput("siehe (H2O ", 11), { value: "siehe (H₂O ", caret: 11, formula: "H₂O" }, "unmatched prose paren stripped");
eq(beautifyChemInput("2h2o ", 5), { value: "2H₂O ", caret: 5, formula: "H₂O" }, "leading coefficient stays full-size");
eq(beautifyChemInput("5-7 ", 4), { value: "5-7 ", caret: 4, formula: null }, "number ranges untouched");
eq(beautifyChemInput("H2O→", 4), { value: "H₂O→", caret: 4, formula: "H₂O" }, "arrow acts as boundary");

console.log("beautifyChemText (full pass: blur/paste/dictation)");
eq(beautifyChemText("also ergibt das h2o").value, "also ergibt das H₂O", "answer-final formula without boundary");
eq(beautifyChemText("2 H2 + O2 -> 2 H2O und Fe3+ (siehe SO4^2-)").value, "2 H₂ + O₂ → 2 H₂O und Fe³⁺ (siehe SO₄²⁻)", "pasted equation fully beautified");
eq(beautifyChemText("Text --> bleibt, aber A->B").value, "Text --> bleibt, aber A→B", "long dash arrow survives full pass");
eq(beautifyChemText("h2o", new Set(["h2o"])).value, "h2o", "one-shot skip set leaves the token raw for this pass");
eq(beautifyChemText("normale Sätze mit Worten bleiben 100% unverändert.").value, "normale Sätze mit Worten bleiben 100% unverändert.", "prose untouched");
eq(beautifyChemText("2 H2 + O2 -> 2 H2O").formulas.join(","), "H₂,O₂,H₂O", "formulas collected for recents");
eq(beautifyChemInput("h2o ", 4, new Set(["h2o"])).value, "h2o ", "live path honours the one-shot skip set");
eq(beautifyChemInput("h2o ", 4).value, "H₂O ", "no skip set → same token beautifies (retype always works)");

console.log("insertAnswerToken / pushRecentFormula");
eq(insertAnswerToken("ab", 1, 1, "⇌"), { value: "a⇌b", caret: 2 }, "insert at caret");
eq(insertAnswerToken("abcd", 1, 3, "→"), { value: "a→d", caret: 2 }, "replace selection");
eq(pushRecentFormula(["A", "B"], "B"), ["B", "A"], "dedupe moves to front");
eq(pushRecentFormula(Array.from({ length: 10 }, (_, i) => `F${i}`), "X").length, 10, "cap holds");

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\nall chem-input assertions passed");
