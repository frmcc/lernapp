// @suite chem
/**
 * Unit tests for src/lib/chem/periodic-table.ts (molar-mass parser, electron
 * configurations, electronegativity) — run via `npm run test:chem`.
 */
import assert from "node:assert/strict";
import {
  ELEMENTS,
  electronConfiguration,
  electronegativity,
  molarMass,
} from "../src/lib/chem/periodic-table";

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

const close = (actual: number, expected: number, tol = 0.02) => {
  assert.ok(Math.abs(actual - expected) <= tol, `expected ≈${expected}, got ${actual}`);
};

/* ------------------------------------------------------------- dataset */

check("118 elements, unique symbols, unique Z in order", () => {
  assert.equal(ELEMENTS.length, 118);
  const symbols = new Set(ELEMENTS.map((e) => e.symbol));
  assert.equal(symbols.size, 118);
  ELEMENTS.forEach((e, i) => assert.equal(e.z, i + 1));
});

/* ---------------------------------------------------------- molar mass */

check("water: H2O = 18.015", () => close(molarMass("H2O").mass, 18.015));
check("sulfuric acid: H2SO4 = 98.08", () => close(molarMass("H2SO4").mass, 98.08));
check("unicode subscripts pasted from quiz: H₂SO₄", () => close(molarMass("H₂SO₄").mass, 98.08));
check("glucose: C6H12O6 = 180.16", () => close(molarMass("C6H12O6").mass, 180.16));
check("group counts: Ca(OH)2 = 74.09", () => close(molarMass("Ca(OH)2").mass, 74.09));
check("nested groups: K3[Fe(CN)6] = 329.24", () => close(molarMass("K3[Fe(CN)6]").mass, 329.25, 0.03));
check("hydrate with middle dot: CuSO4·5H2O = 249.69", () => close(molarMass("CuSO4·5H2O").mass, 249.69));
check("hydrate with asterisk: CuSO4*5H2O", () => close(molarMass("CuSO4*5H2O").mass, 249.69));
check("ammonium sulfate: (NH4)2SO4 = 132.14", () => close(molarMass("(NH4)2SO4").mass, 132.14));
check("caret/superscript charges are ignored: SO4^2-, Fe^3+, SO₄²⁻", () => {
  close(molarMass("SO4^2-").mass, 96.06);
  close(molarMass("Fe^3+").mass, 55.845);
  close(molarMass("SO₄²⁻").mass, 96.06);
});
check("bare sign strips but digits stay counts: NH4+ and MnO4-", () => {
  close(molarMass("NH4+").mass, 18.04);
  close(molarMass("MnO4-").mass, 118.93);
});
check("single element lowercase count: O2", () => close(molarMass("O2").mass, 31.998));
check("two-letter beats one-letter: Co vs C+O", () => close(molarMass("Co").mass, 58.933));
check("symbol case is chemistry: CO = carbon monoxide, not cobalt", () => {
  close(molarMass("CO").mass, 28.01);
});
check("breakdown is per element in first-appearance order", () => {
  const r = molarMass("H2SO4");
  assert.deepEqual(r.breakdown.map((b) => `${b.symbol}${b.count}`), ["H2", "S1", "O4"]);
});
check("radioactive mass flags approx: TcO4-", () => {
  const r = molarMass("TcO4-");
  assert.equal(r.approx, true);
  close(r.mass, 98 + 4 * 15.999);
});
check("nested hydrate multiplies exactly: Ca(OH)2·2H2O = 110.12", () => {
  close(molarMass("Ca(OH)2·2H2O").mass, 110.12, 0.05);
});
check("group around a hydrate multiplies exactly: (CuSO4·5H2O)2 = 499.37", () => {
  close(molarMass("(CuSO4·5H2O)2").mass, 499.37, 0.05);
});
check("ASCII-dot hydrate (textbook form): CuSO4.5H2O", () => {
  close(molarMass("CuSO4.5H2O").mass, 249.69);
});
check("leading stoichiometric coefficient: 2H2O = 2 × M(H2O)", () => {
  const r = molarMass("2H2O");
  close(r.mass, 36.03);
  assert.equal(r.coefficient, 2);
  assert.equal(r.normalized, "H2O");
});
check("coefficient with space, pasted from an equation: '3 O2'", () => {
  const r = molarMass("3 O2");
  close(r.mass, 95.99, 0.05);
  assert.equal(r.coefficient, 3);
});
check("no-coefficient results report coefficient 1", () => {
  assert.equal(molarMass("H2O").coefficient, 1);
});
check("trailing whitespace after a charge sign still parses: 'NH4+ '", () => {
  close(molarMass("NH4+ ").mass, 18.04);
});
check("unknown symbol throws", () => {
  assert.throws(() => molarMass("Xx2"));
});
check("unbalanced bracket throws", () => {
  assert.throws(() => molarMass("Ca(OH"));
});
check("empty/garbage throws", () => {
  assert.throws(() => molarMass("   "));
  assert.throws(() => molarMass("123"));
});

/* -------------------------------------------------- electron configs */

check("O = [He] 2s² 2p⁴", () => assert.equal(electronConfiguration(8), "[He] 2s² 2p⁴"));
check("Fe = [Ar] 3d⁶ 4s²", () => assert.equal(electronConfiguration(26), "[Ar] 3d⁶ 4s²"));
check("Cr exception = [Ar] 3d⁵ 4s¹", () => assert.equal(electronConfiguration(24), "[Ar] 3d⁵ 4s¹"));
check("Cu exception = [Ar] 3d¹⁰ 4s¹", () => assert.equal(electronConfiguration(29), "[Ar] 3d¹⁰ 4s¹"));
check("H has no core = 1s¹", () => assert.equal(electronConfiguration(1), "1s¹"));
check("Ca = [Ar] 4s²", () => assert.equal(electronConfiguration(20), "[Ar] 4s²"));
check("Br = [Ar] 3d¹⁰ 4s² 4p⁵", () => assert.equal(electronConfiguration(35), "[Ar] 3d¹⁰ 4s² 4p⁵"));
check("Gd exception = [Xe] 4f⁷ 5d¹ 6s²", () => assert.equal(electronConfiguration(64), "[Xe] 4f⁷ 5d¹ 6s²"));
check("U exception = [Rn] 5f³ 6d¹ 7s²", () => assert.equal(electronConfiguration(92), "[Rn] 5f³ 6d¹ 7s²"));
check("W is plain aufbau = [Xe] 4f¹⁴ 5d⁴ 6s²", () => assert.equal(electronConfiguration(74), "[Xe] 4f¹⁴ 5d⁴ 6s²"));
check("Pd exception = [Kr] 4d¹⁰ (no 5s)", () => assert.equal(electronConfiguration(46), "[Kr] 4d¹⁰"));
check("La exception = [Xe] 5d¹ 6s²", () => assert.equal(electronConfiguration(57), "[Xe] 5d¹ 6s²"));
check("Lr exception = [Rn] 5f¹⁴ 7s² 7p¹", () => assert.equal(electronConfiguration(103), "[Rn] 5f¹⁴ 7s² 7p¹"));
check("Og closes period 7 = [Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁶", () => assert.equal(electronConfiguration(118), "[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁶"));
check("every element yields a non-empty config", () => {
  for (const el of ELEMENTS) assert.ok(electronConfiguration(el.z).length > 0, el.symbol);
});

/* ----------------------------------------------------------------- EN */

check("F is the most electronegative (3.98)", () => assert.equal(electronegativity(9), 3.98));
check("noble gases without EN return null", () => assert.equal(electronegativity(2), null));
check("EN spot checks: O 3.44, C 2.55, Na 0.93", () => {
  assert.equal(electronegativity(8), 3.44);
  assert.equal(electronegativity(6), 2.55);
  assert.equal(electronegativity(11), 0.93);
});

console.log(`periodic-table: all ${passed} checks passed`);
