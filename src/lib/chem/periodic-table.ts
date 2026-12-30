/**
 * Periodic-table reference data (chem mode, per-user grant) — static, zero AI cost.
 *
 * Masses are IUPAC standard atomic weights abridged to the precision a study
 * reference needs; radioactive elements carry the mass number of their most
 * stable isotope in brackets (display-only strings by design — the panel is a
 * lookup aid, not a computation engine). Groups follow IUPAC 1–18; the
 * lanthanide/actinide series carry `group: null` and render as detached rows.
 */

export type ElementCategory =
  | "alkali"
  | "alkaline-earth"
  | "transition"
  | "post-transition"
  | "metalloid"
  | "nonmetal"
  | "halogen"
  | "noble-gas"
  | "lanthanide"
  | "actinide";

export interface ElementData {
  z: number;
  symbol: string;
  /** German / English element names (UI language toggle). */
  de: string;
  en: string;
  mass: string;
  /** IUPAC group 1–18; null for the detached lanthanide/actinide rows. */
  group: number | null;
  period: number;
  category: ElementCategory;
}

/** mass as a number for calculations: "[98]" → 98 (flagged approximate). */
export function massValue(el: ElementData): { value: number; approx: boolean } {
  const approx = el.mass.startsWith("[");
  return { value: parseFloat(approx ? el.mass.slice(1, -1) : el.mass), approx };
}

const E = (
  z: number,
  symbol: string,
  de: string,
  en: string,
  mass: string,
  group: number | null,
  period: number,
  category: ElementCategory
): ElementData => ({ z, symbol, de, en, mass, group, period, category });

export const ELEMENTS: ElementData[] = [
  E(1, "H", "Wasserstoff", "Hydrogen", "1.008", 1, 1, "nonmetal"),
  E(2, "He", "Helium", "Helium", "4.003", 18, 1, "noble-gas"),
  E(3, "Li", "Lithium", "Lithium", "6.94", 1, 2, "alkali"),
  E(4, "Be", "Beryllium", "Beryllium", "9.012", 2, 2, "alkaline-earth"),
  E(5, "B", "Bor", "Boron", "10.81", 13, 2, "metalloid"),
  E(6, "C", "Kohlenstoff", "Carbon", "12.011", 14, 2, "nonmetal"),
  E(7, "N", "Stickstoff", "Nitrogen", "14.007", 15, 2, "nonmetal"),
  E(8, "O", "Sauerstoff", "Oxygen", "15.999", 16, 2, "nonmetal"),
  E(9, "F", "Fluor", "Fluorine", "18.998", 17, 2, "halogen"),
  E(10, "Ne", "Neon", "Neon", "20.180", 18, 2, "noble-gas"),
  E(11, "Na", "Natrium", "Sodium", "22.990", 1, 3, "alkali"),
  E(12, "Mg", "Magnesium", "Magnesium", "24.305", 2, 3, "alkaline-earth"),
  E(13, "Al", "Aluminium", "Aluminium", "26.982", 13, 3, "post-transition"),
  E(14, "Si", "Silicium", "Silicon", "28.085", 14, 3, "metalloid"),
  E(15, "P", "Phosphor", "Phosphorus", "30.974", 15, 3, "nonmetal"),
  E(16, "S", "Schwefel", "Sulfur", "32.06", 16, 3, "nonmetal"),
  E(17, "Cl", "Chlor", "Chlorine", "35.45", 17, 3, "halogen"),
  E(18, "Ar", "Argon", "Argon", "39.95", 18, 3, "noble-gas"),
  E(19, "K", "Kalium", "Potassium", "39.098", 1, 4, "alkali"),
  E(20, "Ca", "Calcium", "Calcium", "40.078", 2, 4, "alkaline-earth"),
  E(21, "Sc", "Scandium", "Scandium", "44.956", 3, 4, "transition"),
  E(22, "Ti", "Titan", "Titanium", "47.867", 4, 4, "transition"),
  E(23, "V", "Vanadium", "Vanadium", "50.942", 5, 4, "transition"),
  E(24, "Cr", "Chrom", "Chromium", "51.996", 6, 4, "transition"),
  E(25, "Mn", "Mangan", "Manganese", "54.938", 7, 4, "transition"),
  E(26, "Fe", "Eisen", "Iron", "55.845", 8, 4, "transition"),
  E(27, "Co", "Cobalt", "Cobalt", "58.933", 9, 4, "transition"),
  E(28, "Ni", "Nickel", "Nickel", "58.693", 10, 4, "transition"),
  E(29, "Cu", "Kupfer", "Copper", "63.546", 11, 4, "transition"),
  E(30, "Zn", "Zink", "Zinc", "65.38", 12, 4, "transition"),
  E(31, "Ga", "Gallium", "Gallium", "69.723", 13, 4, "post-transition"),
  E(32, "Ge", "Germanium", "Germanium", "72.630", 14, 4, "metalloid"),
  E(33, "As", "Arsen", "Arsenic", "74.922", 15, 4, "metalloid"),
  E(34, "Se", "Selen", "Selenium", "78.971", 16, 4, "nonmetal"),
  E(35, "Br", "Brom", "Bromine", "79.904", 17, 4, "halogen"),
  E(36, "Kr", "Krypton", "Krypton", "83.798", 18, 4, "noble-gas"),
  E(37, "Rb", "Rubidium", "Rubidium", "85.468", 1, 5, "alkali"),
  E(38, "Sr", "Strontium", "Strontium", "87.62", 2, 5, "alkaline-earth"),
  E(39, "Y", "Yttrium", "Yttrium", "88.906", 3, 5, "transition"),
  E(40, "Zr", "Zirconium", "Zirconium", "91.224", 4, 5, "transition"),
  E(41, "Nb", "Niob", "Niobium", "92.906", 5, 5, "transition"),
  E(42, "Mo", "Molybdän", "Molybdenum", "95.95", 6, 5, "transition"),
  E(43, "Tc", "Technetium", "Technetium", "[98]", 7, 5, "transition"),
  E(44, "Ru", "Ruthenium", "Ruthenium", "101.07", 8, 5, "transition"),
  E(45, "Rh", "Rhodium", "Rhodium", "102.91", 9, 5, "transition"),
  E(46, "Pd", "Palladium", "Palladium", "106.42", 10, 5, "transition"),
  E(47, "Ag", "Silber", "Silver", "107.87", 11, 5, "transition"),
  E(48, "Cd", "Cadmium", "Cadmium", "112.41", 12, 5, "transition"),
  E(49, "In", "Indium", "Indium", "114.82", 13, 5, "post-transition"),
  E(50, "Sn", "Zinn", "Tin", "118.71", 14, 5, "post-transition"),
  E(51, "Sb", "Antimon", "Antimony", "121.76", 15, 5, "metalloid"),
  E(52, "Te", "Tellur", "Tellurium", "127.60", 16, 5, "metalloid"),
  E(53, "I", "Iod", "Iodine", "126.90", 17, 5, "halogen"),
  E(54, "Xe", "Xenon", "Xenon", "131.29", 18, 5, "noble-gas"),
  E(55, "Cs", "Caesium", "Caesium", "132.91", 1, 6, "alkali"),
  E(56, "Ba", "Barium", "Barium", "137.33", 2, 6, "alkaline-earth"),
  E(57, "La", "Lanthan", "Lanthanum", "138.91", null, 6, "lanthanide"),
  E(58, "Ce", "Cer", "Cerium", "140.12", null, 6, "lanthanide"),
  E(59, "Pr", "Praseodym", "Praseodymium", "140.91", null, 6, "lanthanide"),
  E(60, "Nd", "Neodym", "Neodymium", "144.24", null, 6, "lanthanide"),
  E(61, "Pm", "Promethium", "Promethium", "[145]", null, 6, "lanthanide"),
  E(62, "Sm", "Samarium", "Samarium", "150.36", null, 6, "lanthanide"),
  E(63, "Eu", "Europium", "Europium", "151.96", null, 6, "lanthanide"),
  E(64, "Gd", "Gadolinium", "Gadolinium", "157.25", null, 6, "lanthanide"),
  E(65, "Tb", "Terbium", "Terbium", "158.93", null, 6, "lanthanide"),
  E(66, "Dy", "Dysprosium", "Dysprosium", "162.50", null, 6, "lanthanide"),
  E(67, "Ho", "Holmium", "Holmium", "164.93", null, 6, "lanthanide"),
  E(68, "Er", "Erbium", "Erbium", "167.26", null, 6, "lanthanide"),
  E(69, "Tm", "Thulium", "Thulium", "168.93", null, 6, "lanthanide"),
  E(70, "Yb", "Ytterbium", "Ytterbium", "173.05", null, 6, "lanthanide"),
  E(71, "Lu", "Lutetium", "Lutetium", "174.97", null, 6, "lanthanide"),
  E(72, "Hf", "Hafnium", "Hafnium", "178.49", 4, 6, "transition"),
  E(73, "Ta", "Tantal", "Tantalum", "180.95", 5, 6, "transition"),
  E(74, "W", "Wolfram", "Tungsten", "183.84", 6, 6, "transition"),
  E(75, "Re", "Rhenium", "Rhenium", "186.21", 7, 6, "transition"),
  E(76, "Os", "Osmium", "Osmium", "190.23", 8, 6, "transition"),
  E(77, "Ir", "Iridium", "Iridium", "192.22", 9, 6, "transition"),
  E(78, "Pt", "Platin", "Platinum", "195.08", 10, 6, "transition"),
  E(79, "Au", "Gold", "Gold", "196.97", 11, 6, "transition"),
  E(80, "Hg", "Quecksilber", "Mercury", "200.59", 12, 6, "transition"),
  E(81, "Tl", "Thallium", "Thallium", "204.38", 13, 6, "post-transition"),
  E(82, "Pb", "Blei", "Lead", "207.2", 14, 6, "post-transition"),
  E(83, "Bi", "Bismut", "Bismuth", "208.98", 15, 6, "post-transition"),
  E(84, "Po", "Polonium", "Polonium", "[209]", 16, 6, "metalloid"),
  E(85, "At", "Astat", "Astatine", "[210]", 17, 6, "halogen"),
  E(86, "Rn", "Radon", "Radon", "[222]", 18, 6, "noble-gas"),
  E(87, "Fr", "Francium", "Francium", "[223]", 1, 7, "alkali"),
  E(88, "Ra", "Radium", "Radium", "[226]", 2, 7, "alkaline-earth"),
  E(89, "Ac", "Actinium", "Actinium", "[227]", null, 7, "actinide"),
  E(90, "Th", "Thorium", "Thorium", "232.04", null, 7, "actinide"),
  E(91, "Pa", "Protactinium", "Protactinium", "231.04", null, 7, "actinide"),
  E(92, "U", "Uran", "Uranium", "238.03", null, 7, "actinide"),
  E(93, "Np", "Neptunium", "Neptunium", "[237]", null, 7, "actinide"),
  E(94, "Pu", "Plutonium", "Plutonium", "[244]", null, 7, "actinide"),
  E(95, "Am", "Americium", "Americium", "[243]", null, 7, "actinide"),
  E(96, "Cm", "Curium", "Curium", "[247]", null, 7, "actinide"),
  E(97, "Bk", "Berkelium", "Berkelium", "[247]", null, 7, "actinide"),
  E(98, "Cf", "Californium", "Californium", "[251]", null, 7, "actinide"),
  E(99, "Es", "Einsteinium", "Einsteinium", "[252]", null, 7, "actinide"),
  E(100, "Fm", "Fermium", "Fermium", "[257]", null, 7, "actinide"),
  E(101, "Md", "Mendelevium", "Mendelevium", "[258]", null, 7, "actinide"),
  E(102, "No", "Nobelium", "Nobelium", "[259]", null, 7, "actinide"),
  E(103, "Lr", "Lawrencium", "Lawrencium", "[262]", null, 7, "actinide"),
  E(104, "Rf", "Rutherfordium", "Rutherfordium", "[267]", 4, 7, "transition"),
  E(105, "Db", "Dubnium", "Dubnium", "[268]", 5, 7, "transition"),
  E(106, "Sg", "Seaborgium", "Seaborgium", "[269]", 6, 7, "transition"),
  E(107, "Bh", "Bohrium", "Bohrium", "[270]", 7, 7, "transition"),
  E(108, "Hs", "Hassium", "Hassium", "[277]", 8, 7, "transition"),
  E(109, "Mt", "Meitnerium", "Meitnerium", "[278]", 9, 7, "transition"),
  E(110, "Ds", "Darmstadtium", "Darmstadtium", "[281]", 10, 7, "transition"),
  E(111, "Rg", "Röntgenium", "Roentgenium", "[282]", 11, 7, "transition"),
  E(112, "Cn", "Copernicium", "Copernicium", "[285]", 12, 7, "transition"),
  E(113, "Nh", "Nihonium", "Nihonium", "[286]", 13, 7, "post-transition"),
  E(114, "Fl", "Flerovium", "Flerovium", "[289]", 14, 7, "post-transition"),
  E(115, "Mc", "Moscovium", "Moscovium", "[290]", 15, 7, "post-transition"),
  E(116, "Lv", "Livermorium", "Livermorium", "[293]", 16, 7, "post-transition"),
  E(117, "Ts", "Tenness", "Tennessine", "[294]", 17, 7, "halogen"),
  E(118, "Og", "Oganesson", "Oganesson", "[294]", 18, 7, "noble-gas"),
];

export const CATEGORY_LABELS: Record<ElementCategory, { de: string; en: string }> = {
  alkali: { de: "Alkalimetall", en: "Alkali metal" },
  "alkaline-earth": { de: "Erdalkalimetall", en: "Alkaline earth" },
  transition: { de: "Übergangsmetall", en: "Transition metal" },
  "post-transition": { de: "Metall", en: "Post-transition metal" },
  metalloid: { de: "Halbmetall", en: "Metalloid" },
  nonmetal: { de: "Nichtmetall", en: "Nonmetal" },
  halogen: { de: "Halogen", en: "Halogen" },
  "noble-gas": { de: "Edelgas", en: "Noble gas" },
  lanthanide: { de: "Lanthanoid", en: "Lanthanide" },
  actinide: { de: "Actinoid", en: "Actinide" },
};

/** Muted category dots — hand-picked to stay legible on paper AND ink
 *  surfaces without touching the reserved grade/accent tokens. */
export const CATEGORY_DOTS: Record<ElementCategory, string> = {
  alkali: "#c0564a",
  "alkaline-earth": "#c98a3d",
  transition: "#8f7db3",
  "post-transition": "#7d8a99",
  metalloid: "#5f9e97",
  nonmetal: "#6d9e5f",
  halogen: "#4d96b5",
  "noble-gas": "#b56d94",
  lanthanide: "#a3835f",
  actinide: "#8a6d5f",
};

/* ------------------------------------------------------------------------ *
 *  Electronegativity (Pauling scale, CRC values; null = not defined)        *
 * ------------------------------------------------------------------------ */

const EN_PAULING: Record<number, number> = {
  1: 2.2, 3: 0.98, 4: 1.57, 5: 2.04, 6: 2.55, 7: 3.04, 8: 3.44, 9: 3.98,
  11: 0.93, 12: 1.31, 13: 1.61, 14: 1.9, 15: 2.19, 16: 2.58, 17: 3.16,
  19: 0.82, 20: 1.0, 21: 1.36, 22: 1.54, 23: 1.63, 24: 1.66, 25: 1.55,
  26: 1.83, 27: 1.88, 28: 1.91, 29: 1.9, 30: 1.65, 31: 1.81, 32: 2.01,
  33: 2.18, 34: 2.55, 35: 2.96, 36: 3.0, 37: 0.82, 38: 0.95, 39: 1.22,
  40: 1.33, 41: 1.6, 42: 2.16, 43: 1.9, 44: 2.2, 45: 2.28, 46: 2.2,
  47: 1.93, 48: 1.69, 49: 1.78, 50: 1.96, 51: 2.05, 52: 2.1, 53: 2.66,
  54: 2.6, 55: 0.79, 56: 0.89, 57: 1.1, 58: 1.12, 59: 1.13, 60: 1.14,
  61: 1.13, 62: 1.17, 63: 1.2, 64: 1.2, 65: 1.1, 66: 1.22, 67: 1.23,
  68: 1.24, 69: 1.25, 70: 1.1, 71: 1.27, 72: 1.3, 73: 1.5, 74: 2.36,
  75: 1.9, 76: 2.2, 77: 2.2, 78: 2.28, 79: 2.54, 80: 2.0, 81: 1.62,
  82: 2.33, 83: 2.02, 84: 2.0, 85: 2.2, 86: 2.2, 87: 0.7, 88: 0.9,
  89: 1.1, 90: 1.3, 91: 1.5, 92: 1.38, 93: 1.36, 94: 1.28, 95: 1.13,
  96: 1.28, 97: 1.3, 98: 1.3, 99: 1.3, 100: 1.3, 101: 1.3, 102: 1.3,
};

export function electronegativity(z: number): number | null {
  return EN_PAULING[z] ?? null;
}

/* ------------------------------------------------------------------------ *
 *  Electron configuration — aufbau + the known exceptions, condensed to     *
 *  noble-gas core, displayed in shell (n, l) order like textbooks do.       *
 * ------------------------------------------------------------------------ */

/** Madelung filling order and subshell capacities. */
const FILL_ORDER: [n: number, l: number][] = [
  [1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [3, 2], [4, 1],
  [5, 0], [4, 2], [5, 1], [6, 0], [4, 3], [5, 2], [6, 1], [7, 0],
  [5, 3], [6, 2], [7, 1],
];
const L_LETTER = ["s", "p", "d", "f"];
const NOBLE_CORES: [z: number, symbol: string][] = [
  [86, "Rn"], [54, "Xe"], [36, "Kr"], [18, "Ar"], [10, "Ne"], [2, "He"],
];

/** Ground-state anomalies (measured), overriding plain aufbau. */
const CONFIG_EXCEPTIONS: Record<number, string> = {
  24: "[Ar] 3d⁵ 4s¹", 29: "[Ar] 3d¹⁰ 4s¹",
  41: "[Kr] 4d⁴ 5s¹", 42: "[Kr] 4d⁵ 5s¹", 44: "[Kr] 4d⁷ 5s¹",
  45: "[Kr] 4d⁸ 5s¹", 46: "[Kr] 4d¹⁰", 47: "[Kr] 4d¹⁰ 5s¹",
  57: "[Xe] 5d¹ 6s²", 58: "[Xe] 4f¹ 5d¹ 6s²", 64: "[Xe] 4f⁷ 5d¹ 6s²",
  78: "[Xe] 4f¹⁴ 5d⁹ 6s¹", 79: "[Xe] 4f¹⁴ 5d¹⁰ 6s¹",
  89: "[Rn] 6d¹ 7s²", 90: "[Rn] 6d² 7s²", 91: "[Rn] 5f² 6d¹ 7s²",
  92: "[Rn] 5f³ 6d¹ 7s²", 93: "[Rn] 5f⁴ 6d¹ 7s²", 96: "[Rn] 5f⁷ 6d¹ 7s²",
  103: "[Rn] 5f¹⁴ 7s² 7p¹",
};

const SUPERSCRIPTS = ["⁰", "¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"];
const sup = (num: number) => String(num).split("").map((d) => SUPERSCRIPTS[+d]).join("");

export function electronConfiguration(z: number): string {
  const exception = CONFIG_EXCEPTIONS[z];
  if (exception) return exception;
  // Fill by Madelung order…
  const filled: { n: number; l: number; count: number }[] = [];
  let remaining = z;
  for (const [n, l] of FILL_ORDER) {
    if (remaining <= 0) break;
    const cap = 2 * (2 * l + 1);
    const count = Math.min(cap, remaining);
    filled.push({ n, l, count });
    remaining -= count;
  }
  // …condense to the noble-gas core…
  const core = NOBLE_CORES.find(([coreZ]) => z > coreZ);
  let coreRest = core ? core[0] : 0;
  const valence: typeof filled = [];
  for (const sub of filled) {
    if (coreRest >= sub.count) {
      coreRest -= sub.count;
    } else {
      // A core boundary never splits a subshell (noble-gas Z are shell-complete).
      valence.push(sub);
    }
  }
  // …and display in (n, l) shell order, textbook style.
  valence.sort((a, b) => a.n - b.n || a.l - b.l);
  const parts = valence.map((s) => `${s.n}${L_LETTER[s.l]}${sup(s.count)}`);
  return core ? `[${core[1]}] ${parts.join(" ")}` : parts.join(" ");
}

/* ------------------------------------------------------------------------ *
 *  Molar-mass calculator — the panel's workhorse: one lookup per COMPOUND   *
 *  instead of one per element while answering stoichiometry tasks.          *
 * ------------------------------------------------------------------------ */

export interface MolarMassResult {
  /** Total mass in g/mol — includes the stoichiometric coefficient. */
  mass: number;
  /** True when any element only has a most-stable-isotope mass ("[98]"). */
  approx: boolean;
  /** Per-element tally in first-appearance order (coefficient applied). */
  breakdown: { symbol: string; count: number; subtotal: number }[];
  /** The normalized formula that was parsed (subscripts → digits etc.),
   *  WITHOUT the leading coefficient — display as `coefficient × M(normalized)`. */
  normalized: string;
  /** Leading stoichiometric coefficient ("2H2O" pasted from an equation) — 1
   *  when absent. */
  coefficient: number;
}

const BY_SYMBOL = new Map(ELEMENTS.map((el) => [el.symbol, el]));
const SUBSCRIPT_DIGITS: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
};

/** Quiz text writes H₂SO₄ and CuSO₄·5H₂O — accept it pasted verbatim.
 *  The dot in "CuSO4.5H2O" is a hydrate separator too (formulas carry no
 *  decimal points). Whitespace goes FIRST so "NH4+ " still sees its sign
 *  at the end. */
function normalizeFormula(input: string): string {
  return input
    .replace(/\s+/g, "")
    .replace(/[₀-₉]/g, (d) => SUBSCRIPT_DIGITS[d] ?? d)
    .replace(/[*∙⋅.]/g, "·")
    // Trailing ionic charge doesn't change the mass: SO4^2-, SO₄²⁻, NH4+.
    // Bare ASCII digits are NEVER treated as charge (in "TcO4-" the 4 is a
    // count, in "Fe3+" a charge — undecidable), so only the sign itself and
    // the explicit ^…/superscript charge forms are stripped; write Fe^3+ for
    // charges with digits.
    .replace(/\^[0-9]*[+\-−]$|[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻]$|[+\-−]$/u, "");
}

/**
 * Parse a chemical formula and total its molar mass. Supports element counts
 * (H2SO4), nested groups in ()/[] (Ca(OH)2, K3[Fe(CN)6]), and hydrates
 * (CuSO4·5H2O, also written with '*' or '.'). Throws with a human-readable
 * message on unknown symbols or unbalanced brackets.
 */
export function molarMass(input: string): MolarMassResult {
  let normalized = normalizeFormula(input);
  if (!normalized) throw new Error("empty");

  // Leading stoichiometric coefficient — "2H2O" straight from a balanced
  // equation means 2 × M(H2O). Formulas never start with a digit otherwise.
  let coefficient = 1;
  const coeff = normalized.match(/^([0-9]+)(?=[A-Z([])/);
  if (coeff) {
    coefficient = parseInt(coeff[1], 10);
    if (coefficient < 1) throw new Error("zero coefficient");
    normalized = normalized.slice(coeff[1].length);
  }

  const counts = new Map<string, number>();
  const order: string[] = [];
  let approx = false;
  let pos = 0;

  const readCount = (): number => {
    let digits = "";
    while (pos < normalized.length && /[0-9]/.test(normalized[pos])) digits += normalized[pos++];
    return digits ? parseInt(digits, 10) : 1;
  };

  const add = (symbol: string, times: number) => {
    if (!counts.has(symbol)) order.push(symbol);
    counts.set(symbol, (counts.get(symbol) ?? 0) + times);
  };

  // Groups tally into the shared map; a snapshot-delta pass applies the
  // group's trailing count, so nesting multiplies correctly.
  const parseGroup = (closer: string | null): void => {
    while (pos < normalized.length) {
      const ch = normalized[pos];
      if (closer && ch === closer) {
        pos++;
        return;
      }
      if (ch === "(" || ch === "[") {
        const matching = ch === "(" ? ")" : "]";
        const start = pos++;
        const before = new Map(counts);
        parseGroup(matching);
        if (pos > normalized.length || normalized[pos - 1] !== matching) {
          throw new Error(`unbalanced "${ch}" at ${start + 1}`);
        }
        const groupCount = readCount();
        if (groupCount !== 1) {
          for (const [symbol, total] of counts) {
            const delta = total - (before.get(symbol) ?? 0);
            if (delta > 0) counts.set(symbol, (before.get(symbol) ?? 0) + delta * groupCount);
          }
        }
        continue;
      }
      if (ch === "·") {
        // Hydrate tail: ·5H2O — the coefficient multiplies the whole tail.
        pos++;
        const tailTimes = readCount();
        const before = new Map(counts);
        parseGroup(closer);
        if (tailTimes !== 1) {
          for (const [symbol, total] of counts) {
            const delta = total - (before.get(symbol) ?? 0);
            if (delta > 0) counts.set(symbol, (before.get(symbol) ?? 0) + delta * tailTimes);
          }
        }
        return;
      }
      // Element symbol: longest match wins (two letters before one).
      const two = normalized.slice(pos, pos + 2);
      const one = normalized.slice(pos, pos + 1);
      const symbol = BY_SYMBOL.has(two) ? two : BY_SYMBOL.has(one) ? one : null;
      if (!symbol) throw new Error(`unknown symbol at "${normalized.slice(pos, pos + 2)}"`);
      pos += symbol.length;
      add(symbol, readCount());
    }
    if (closer) throw new Error(`missing "${closer}"`);
  };

  parseGroup(null);

  let total = 0;
  const breakdown = order.map((symbol) => {
    const el = BY_SYMBOL.get(symbol)!;
    const { value, approx: elApprox } = massValue(el);
    if (elApprox) approx = true;
    const count = counts.get(symbol)! * coefficient;
    const subtotal = value * count;
    total += subtotal;
    return { symbol, count, subtotal };
  });
  if (breakdown.length === 0) throw new Error("empty");

  return { mass: total, approx, breakdown, normalized, coefficient };
}

/** Constants every first-year chemistry problem sheet reaches for. */
export const CHEM_CONSTANTS: { symbol: string; value: string; de: string; en: string }[] = [
  { symbol: "R", value: "8.314 J/(mol·K)", de: "Gaskonstante", en: "Gas constant" },
  { symbol: "Nₐ", value: "6.022 × 10²³ mol⁻¹", de: "Avogadro-Konstante", en: "Avogadro constant" },
  { symbol: "F", value: "96 485 C/mol", de: "Faraday-Konstante", en: "Faraday constant" },
  { symbol: "kB", value: "1.381 × 10⁻²³ J/K", de: "Boltzmann-Konstante", en: "Boltzmann constant" },
  { symbol: "h", value: "6.626 × 10⁻³⁴ J·s", de: "Planck-Konstante", en: "Planck constant" },
  { symbol: "c", value: "2.998 × 10⁸ m/s", de: "Lichtgeschwindigkeit", en: "Speed of light" },
  { symbol: "e", value: "1.602 × 10⁻¹⁹ C", de: "Elementarladung", en: "Elementary charge" },
  { symbol: "Vₘ", value: "22.414 L/mol (0 °C, 1 atm)", de: "Molvolumen ideales Gas", en: "Molar volume, ideal gas" },
];
