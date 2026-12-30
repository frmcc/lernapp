// @suite conceptknowledge
// Konzept-Lernen team engine — the P9f settle slot (the fourth live run's fix round), pure; statistics content only (root
// rule 12). A file of `npm run test:conceptknowledge`; the refill's database half is tests/test-team-upload-refill-p9f.ts.
/*
 * What is pinned, each fix beside the case it still rejects:
 *   §1 Must 5: the contiguous run of member-named units after a list counts as its members (their restating names stay in
 *      the library, their claims compete in the list's unit); a unit past a gap page or another unit's slides keeps its breadth.
 *   §2 Should 3: claims tied on every key go by the page's line order (run 4's p33 claims: printed first, studied first), without a
 *      line by text; the band keeps text order; `settleFactOf` reads the line.
 *   §3 call 2: the kind before the emphasis; an acronym expansion is a name (kind 1, never the band's defining fact) unless it
 *      is its unit's only fact (call 2) or carries a QUALIFIER (the settle slot's carve-out, OPEN); what spells an acronym.
 *   §4 Should 1: the refill places the library's verified facts into the slots verification freed, nothing locked moves;
 *      what holds a slot (`refillInputOf`).
 *   §5 call 3: a Kern's only askable core fact (`soleCoreFactOf`) has no fact row of its own while its core row is introduced.
 *   §6 Could 1, rule 11 [P9f review]: a SET of lines that define one term together (every SUBJECT that term, each VALUE a line)
 *      is no askable set, so in a unit that is no Kern its lines still rank one slot each ([P9g] a Kern's are core facts:
 *      tests/test-concept-settle-p9g.ts §2), beside a set
 *      whose members name kinds, which is one candidate.
 */
// SECTIONS (grep "^// §"):
//   §1 Member-named runs · §2 Line order · §3 Kind and names · §4 The refill · §5 The sole core · §6 Definition lines
import { factCapsOf, type FactCaps, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { refillTiers, settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { NAME_RANK, bandOf, factKindRank, type RankedCandidate } from "../src/lib/concepts/concept-settle-rank";
import { spellsAcronym } from "../src/lib/concepts/concept-fact-headings";
import { memoryUnitsOf, soleCoreFactOf } from "../src/lib/concepts/concept-fact-rows";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import type { CardKind } from "../src/lib/concepts/concept-facts";
import { refillInputOf, settleInputOf, settleSetsOf } from "../src/lib/team/team-knowledge-settle";
import type { UploadState } from "../src/lib/team/team-code-roles";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const U = (id: string, extra: Partial<SettleUnit> = {}): SettleUnit => ({ id, kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", ...extra });
const F = (id: string, unitId: string, pageNo: number, subject: string, relation: string, value: string, extra: Partial<SettleFact> = {}): SettleFact => ({
  id, unitId, sourceId: "S", page: pageNo, type: "property", facet: "properties", tier: "T1", status: "anchored", note: null, core: false, figure: false,
  figureCap: false, text: `${subject}${relation === ":" ? ":" : ` ${relation}`} ${value}`.trim(), setId: null, slots: { subject, relation, value, keySlot: "subject" },
  anchor: `${subject} ${relation} ${value}`, ...extra,
});
const def = { type: "definition", facet: "definition" } as const;
const set = (id: string, unitId: string, name: string): SettleSet => ({ id, unitId, ordered: false, name, askable: true });
const caps = (extra: Partial<FactCaps>): FactCaps => ({ ...factCapsOf(3), t2: 3, t3PerPage: 6, perKernUnit: 6, perUnit: 4, figure: 2, ...extra });
const tierOf = (s: { tiers: Record<string, string> }, id: string) => s.tiers[id] ?? "-";

// §1 Member-named runs
console.log("Must 5: a contiguous run of member-named units after a list counts as its members");
{
  // „4 Skalenniveaus“ on p5; a unit per member on p6 … p9 (run 4, Must 5: the list on one page, its member units on the four after it).
  const member = (id: string, name: string, value: string) => F(id, "skalen", 5, name, "—", value, { type: "classification", facet: "definition", setId: "S1", tier: "T2" });
  const members = [member("m1", "Nominalskala", "Kategorien ohne Ordnung"), member("m2", "Ordinalskala", "Rangordnung"),
    member("m3", "Intervallskala", "gleiche Abstände"), member("m4", "Verhältnisskala", "absoluter Nullpunkt")];
  const named = (id: string, from: number, name: string, to = from) => U(id, { tier: "T1", name, sourceId: "S", pageFrom: from, pageTo: to, lectureId: `L-${id}` });
  const own = (pages: Record<string, number>) => [
    F("rn", "nom", pages.nom, "Nominalskala", ":", "Kategorien ohne Ordnung", def), F("ro", "ord", pages.ord, "Ordinalskala", ":", "Rangordnung", def),
    F("ri", "int", pages.int, "Intervallskala", ":", "gleiche Abstände", def), F("rv", "ver", pages.ver, "Verhältnisskala", ":", "absoluter Nullpunkt", def),
    F("co", "ord", pages.ord, "Ordinalskala", "erlaubt", "den Vergleich von Rängen und Prozenträngen"),
    F("ci", "int", pages.int, "Intervallskala", "erlaubt", "die Differenz zweier Werte zu deuten"),
  ];
  const head = U("skalen", { tier: "T1", name: "Skalenniveaus", sourceId: "S", pageFrom: 5, pageTo: 5 });
  const run = settleTiers([...members, ...own({ nom: 6, ord: 7, int: 8, ver: 9 })],
    [head, named("nom", 6, "Nominalskala"), named("ord", 7, "Ordinalskala"), named("int", 8, "Intervallskala"), named("ver", 9, "Verhältnisskala")],
    caps({ t1: 4, t2: 2 }), { sets: [set("S1", "skalen", "4 Skalenniveaus")] });
  check("the four units on the pages after the list, each starting on the page after the last, count as its members (memberUnits)",
    eq(run.memberUnits, { nom: "S1", ord: "S1", int: "S1", ver: "S1" }), run.memberUnits);
  check("…their restating names stay in the library: no studied slot for „Ordinalskala: Rangordnung“ and its siblings",
    ["rn", "ro", "ri", "rv"].every((id) => tierOf(run, id) === "T3"), run.tiers);
  check("…their claims compete for T1/T2 in the list's unit, beside its set row",
    ["co", "ci"].every((id) => tierOf(run, id) === "T1" || tierOf(run, id) === "T2"), run.tiers);

  // Counterparts: a gap page (p10, no member's unit) before „Verhältnisskala“, another unit's slides (p8) before „Intervallskala“.
  const broken = settleTiers([...members, ...own({ nom: 6, ord: 7, int: 9, ver: 11 }), F("mf", "mess", 8, "Messfehler", ":", "Abweichung des Messwerts vom wahren Wert", def)],
    [head, named("nom", 6, "Nominalskala"), named("ord", 7, "Ordinalskala"), named("mess", 8, "Messfehler"), named("int", 9, "Intervallskala"), named("ver", 11, "Verhältnisskala")],
    caps({ t1: 8, t2: 2 }), { sets: [set("S1", "skalen", "4 Skalenniveaus")] });
  check("a member-named unit past another unit's slides or a gap page is off the run: it keeps its breadth, its definition T1",
    eq(broken.memberUnits, { nom: "S1", ord: "S1" }) && tierOf(broken, "ri") === "T1" && tierOf(broken, "rv") === "T1" && tierOf(broken, "ro") === "T3", broken);
}

// §2 Line order
console.log("Should 3: ties by the page's line order before text; the band keeps text order");
{
  // „3 Lagemaße“ prints Modus, Median, Mittelwert — alphabetical order would study Median and Mittelwert.
  const claim = (id: string, name: string, value: string, line?: number) =>
    F(id, "lage", 3, name, "—", value, { setId: "S2", tier: "T1", ...(line === undefined ? {} : { line }) });
  const lines = [claim("mo", "Modus", "der häufigste Wert", 2), claim("me", "Median", "der Wert in der Mitte der geordneten Reihe", 3), claim("mi", "Mittelwert", "die Summe geteilt durch n", 4)];
  const lage = [U("lage", { tier: "T1", name: "Lagemaße" })];
  const byLine = settleTiers(lines, lage, caps({ t1: 2, t2: 0 }), { sets: [set("S2", "lage", "3 Lagemaße")] });
  check("three claims tied on every key go by the page's line order: Modus and Median (printed first) take the pair, Mittelwert does not",
    tierOf(byLine, "mo") === "T1" && tierOf(byLine, "me") === "T1" && tierOf(byLine, "mi") === "T3", byLine.tiers);
  const byText = settleTiers(lines.map((f) => ({ ...f, line: undefined })), lage, caps({ t1: 2, t2: 0 }), { sets: [set("S2", "lage", "3 Lagemaße")] });
  check("…without a line, text order as before (Median, Mittelwert)", tierOf(byText, "me") === "T1" && tierOf(byText, "mi") === "T1" && tierOf(byText, "mo") === "T3", byText.tiers);
  const band = settleTiers([F("syn", "var", 4, "Varianz", ":", "Streuung", { ...def, line: 1 }), F("real", "var", 4, "Varianz", ":", "mittlere quadrierte Abweichung", { ...def, line: 3 })],
    [U("var", { tier: "T1" })], caps({ t1: 1, t2: 0 }));
  check("the band keeps text order: a title line „Varianz (Streuung)“ above the definition does not take the unit's defining slot",
    tierOf(band, "real") === "T1" && tierOf(band, "syn") === "T3", band.tiers);

  // The line `settleFactOf` reads: the first page line the anchor stands on.
  const page: KnowledgePage = { sourceId: "S", page: 3, title: "Lagemaße", text: "Lagemaße\nModus (der häufigste Wert)\nMedian (der Wert in der Mitte\nder geordneten Reihe)", tableText: "",
    figureHeavy: false, textless: false, words: 14 };
  const row = (id: string, anchor: string) => ({ id, conceptId: "u1", sourceId: "S", page: 3, facet: "properties", type: "property", tier: "T1", status: "anchored", note: null,
    anchorKind: "text", text: anchor, setId: null, subject: "x", relation: ":", value: "y", keySlot: "subject", anchor, muted: false, match: "exact", framed: false, risk: false });
  const u1 = { id: "u1", handle: "K1", name: "Lagemaße", kind: "Definition" as CardKind, kern: false, tier: "T1" as const, emphasis: 0, rank: "B", lectureId: "L1", moduleCode: "M2",
    sourceId: "S", pageFrom: 3, pageTo: 3, precision: false, pagesUnverified: false, buildState: "built", cardRev: 1 };
  const state = { uploadId: "up", units: [u1], unitById: new Map([["u1", u1]]), pages: [page], pageByKey: new Map([["S|3", page]]), names: nameLexicon([page]),
    facts: [row("a", "Modus (der häufigste Wert)"), row("b", "Wert in der Mitte der geordneten Reihe"), row("c", "Spannweite")], sets: [] } as unknown as UploadState;
  const read = settleInputOf({ input: {} }, state, () => false, []).facts;
  check("…`settleFactOf` reads the line the anchor starts on (across a line break too); an anchor not on the page has none",
    read.find((f) => f.id === "a")?.line === 1 && read.find((f) => f.id === "b")?.line === 2 && read.find((f) => f.id === "c")?.line === undefined, read.map((f) => [f.id, f.line]));
}

// §3 Kind and names
console.log("call 2: the kind before the emphasis, an acronym expansion a name");
{
  check("spellsAcronym: a VALUE of the words whose initials spell the SUBJECT, a linking word or a hyphen's parts either way",
    spellsAcronym("GLM", "Generalisiertes Lineares Modell") && spellsAcronym("SEM", "Standard Error of the Mean") && spellsAcronym("ML", "Maximum-Likelihood")
    && spellsAcronym("KQ (Methode)", "kleinste Quadrate"));
  check("…never a VALUE that says more, other initials, a SUBJECT that is no acronym or carries a digit",
    !spellsAcronym("GLM", "Generalisiertes Lineares Modell (für nicht normalverteilte Daten)") && !spellsAcronym("MSE", "mittlerer Fehler")
    && !spellsAcronym("Median", "mittlerer Wert") && !spellsAcronym("R2", "Bestimmtheitsmaß") && !spellsAcronym("GLM", "-"));

  const t2 = (facts: SettleFact[], units: SettleUnit[]) => settleTiers(facts, units, caps({ t1: 0, t2: 1 }));
  const loud = U("loud", { emphasis: 3 }), quiet = U("quiet", { emphasis: 0, lectureId: "L2" });
  const kinds = t2([F("n", "loud", 2, "Stichprobe", "umfasst", "mindestens 30 Personen", { tier: "T2" }), F("d", "quiet", 5, "Reliabilität", ":", "Genauigkeit einer Messung", { ...def, tier: "T2" })], [loud, quiet]);
  check("the kind before the emphasis: a definition of emphasis 0 takes the T2 slot ahead of a threshold of emphasis 3",
    factKindRank({ type: "property", text: "Stichprobe umfasst mindestens 30 Personen" }) === 4 && tierOf(kinds, "d") === "T2" && tierOf(kinds, "n") === "T3", kinds.tiers);
  const same = t2([F("n", "loud", 2, "Validität", ":", "misst der Test, was er messen soll", { ...def, tier: "T2" }), F("d", "quiet", 5, "Reliabilität", ":", "Genauigkeit einer Messung", { ...def, tier: "T2" })], [loud, quiet]);
  check("…within one kind the emphasis still breaks the tie", tierOf(same, "n") === "T2" && tierOf(same, "d") === "T3", same.tiers);

  const glm = U("glm", { emphasis: 2 });
  const acronym = F("a", "glm", 2, "GLM", ":", "Generalisiertes Lineares Modell", { ...def, tier: "T2" });
  const rel = F("d", "quiet", 5, "Reliabilität", ":", "Genauigkeit einer Messung", { ...def, tier: "T2" });
  const name = t2([acronym, F("g", "glm", 3, "GLM", "verallgemeinert", "die Regression auf andere Verteilungen der Antwort", { tier: "T2" }), rel], [glm, quiet]);
  check("an acronym expansion is a name (kind 1): the louder unit's „GLM: Generalisiertes Lineares Modell“ yields the T2 slot to a definition",
    NAME_RANK === 1 && tierOf(name, "d") === "T2" && tierOf(name, "a") === "T3", name.tiers);
  const general = F("g", "glm", 3, "GLM", "verallgemeinert", "die Regression auf andere Verteilungen der Antwort", { tier: "T2" });
  const qualified = t2([{ ...acronym, slots: { ...acronym.slots, qualifier: "für nicht normalverteilte Antworten" } }, general, rel], [glm, quiet]);
  // [P9f review] Beyond call 2 (the settle slot's reading, OPEN in the errata): a QUALIFIER is content the name does not carry.
  check("…an expansion with a QUALIFIER teaches more than a name (run 4's p55 list members; the settle slot's carve-out, not call 2's text): it keeps its kind",
    tierOf(qualified, "a") === "T2" && tierOf(qualified, "d") === "T3", qualified.tiers);
  const lone = t2([acronym, rel], [glm, quiet]);
  check("…unless it is its unit's only fact: then it is the unit's definition and its emphasis decides the tie (run 4's p63 unit, call 2)",
    tierOf(lone, "a") === "T2" && tierOf(lone, "d") === "T3", lone.tiers);
  const cand = (key: string, text: string, type: string, nameOnly: boolean): RankedCandidate =>
    ({ key, kind: "fact", unitId: "u", sourceId: "S", page: 1, rank: nameOnly ? NAME_RANK : factKindRank({ type, text }), builder: "T1", slots: 1, carries: 1, text,
      fact: { type, facet: "definition", text }, setId: null, figure: false, ...(nameOnly ? { name: true } : {}) });
  const units = [{ id: "u", tier: "T1" as const }];
  check("…and a name is never the band's defining fact; the same fact as a definition is",
    !bandOf(units, [cand("a", "GLM: Generalisiertes Lineares Modell", "definition", true)], () => false).has("a")
    && bandOf(units, [cand("a", "GLM: Generalisiertes Lineares Modell", "definition", false)], () => false).has("a"));
}

// §4 The refill
console.log("Should 1: the refill after verification");
{
  const v = (id: string, unitId: string, pageNo: number, subject: string, value: string, tier: "T1" | "T2" | "T3", note: string | null, extra: Partial<SettleFact> = {}) =>
    F(id, unitId, pageNo, subject, ":", value, { ...def, tier, status: "verified", note, ...extra });
  const units = [U("a", { tier: "T1" }), U("b", { tier: "T2", lectureId: "L2" })];
  const facts = [
    v("a1", "a", 2, "Varianz", "mittlere quadrierte Abweichung", "T1", null),
    v("a3", "a", 3, "Standardabweichung", "Wurzel der Varianz", "T3", "settled:T1"),
    v("a5", "a", 4, "Spannweite", "Maximum minus Minimum", "T3", "settled:T3"),
    v("b1", "b", 6, "Median", "Wert in der Mitte der geordneten Reihe", "T2", null),
    v("b2", "b", 7, "Modus", "häufigster Wert", "T3", "settled:T2"),
  ];
  const open = new Set(["a3", "a5", "b2"]);
  const r = refillTiers(facts, units, caps({ t1: 2, t2: 1 }), open);
  check("a T1 slot verification freed goes to a verified library fact its builder put on T1; nothing locked moves, a fact of builder tier T3 stays",
    eq(r.updates.map((u) => [u.factId, u.tier, u.status]), [["a3", "T1", "verified"]]) && eq(r.left, { T1: 0, T2: 0 }), r);
  const full = refillTiers(facts, units, caps({ t1: 1, t2: 1 }), open);
  check("…with no slot freed nothing rises", full.updates.length === 0 && eq(full.left, { T1: 0, T2: 0 }), full);
  const stuck = refillTiers(facts.filter((f) => f.id !== "a3"), units, caps({ t1: 2, t2: 1 }), new Set(["a5", "b2"]));
  check("…a freed slot no library fact may take stays empty and is reported (`left`); a T2 fact never moves up, nothing drops",
    stuck.updates.length === 0 && eq(stuck.left, { T1: 1, T2: 0 }), stuck);
  const t2free = refillTiers(facts.filter((f) => f.id !== "b1"), units, caps({ t1: 2, t2: 1 }), open);
  check("…a freed T2 slot takes the library's next verified fact of its unit (builder tier T2)", t2free.updates.some((u) => u.factId === "b2" && u.tier === "T2"), t2free);

  // What holds a slot: a teaching fact, a figure-pending one and a conflicted pair (both wait for his tap) stay; a dropped, a muted and
  // an anchored fact that teaches nothing (a picture fact's unusable quote) leave their slots free; the library's verified facts are open.
  const page: KnowledgePage = { sourceId: "S", page: 2, title: "Streuung", text: "Streuung\nVarianz", tableText: "", figureHeavy: false, textless: false, words: 2 };
  const row = (id: string, status: string, tier: string, o: Record<string, unknown> = {}) => ({ id, conceptId: "u1", sourceId: "S", page: 2, facet: "definition", type: "definition",
    tier, status, note: null, anchorKind: "text", text: `Varianz: ${id}`, setId: null, subject: "Varianz", relation: ":", value: id, keySlot: "subject", anchor: "Varianz",
    muted: false, match: "exact", framed: false, risk: false, ...o });
  const u1 = { id: "u1", handle: "K1", name: "Varianz", kind: "Definition" as CardKind, kern: false, tier: "T1" as const, emphasis: 0, rank: "B", lectureId: "L1", moduleCode: "M2",
    sourceId: "S", pageFrom: 2, pageTo: 2, precision: false, pagesUnverified: false, buildState: "built", cardRev: 1 };
  const state = { uploadId: "up", units: [u1], unitById: new Map([["u1", u1]]), pages: [page], pageByKey: new Map([["S|2", page]]), names: nameLexicon([page]), sets: [], facts: [
    row("ver", "verified", "T1"), row("anc", "anchored", "T2"), row("risky", "anchored", "T1", { risk: true, note: "quote_invalid" }), row("drop", "dropped", "T1"),
    row("conf", "conflicted", "T2"), row("fig", "figure_pending", "T2", { anchorKind: "figure" }), row("mut", "verified", "T1", { muted: true }), row("lib", "verified", "T3"),
    row("libmut", "verified", "T3", { muted: true }),
  ] } as unknown as UploadState;
  const input = refillInputOf({ input: {} }, state, []);
  const at = (id: string) => input.facts.find((f) => f.id === id);
  check("refillInputOf: what teaches, waits for his tap (conflicted as anchored) or is figure-pending is locked where it stands; the library's verified facts are open",
    ["ver", "anc", "conf", "fig"].every((id) => at(id)?.locked === true) && at("conf")?.status === "anchored" && eq([...input.open], ["lib"]) && at("lib")?.locked !== true,
    input.facts.map((f) => [f.id, f.status, f.locked ?? false]));
  check("…a dropped, a muted and an anchored fact that teaches nothing are left out: their slots are free",
    !at("risky") && !at("drop") && !at("mut") && !at("libmut"), input.facts.map((f) => f.id));
}

// §5 The sole core
console.log("call 3: a Kern's only askable core fact rides its core row");
{
  const overview = { text: ["Überblick", "Streuungsmaße: Varianz, Spannweite"].join("\n"), title: "Überblick" };
  const pages = new Map([["S|5", overview], ["S|6", { text: "Varianz\nDie Varianz ist die mittlere quadrierte Abweichung.", title: "Varianz" }]]);
  const cand = (id: string, o: { facet?: string; type?: string; setId?: string | null; subject: string; value: string; anchor: string; page: number }) =>
    ({ id, facet: "definition", type: "definition", setId: null, sourceId: "S", ...o });
  const real = cand("d1", { subject: "Varianz", value: "die mittlere quadrierte Abweichung", anchor: "Die Varianz ist die mittlere quadrierte Abweichung.", page: 6 });
  const second = cand("d2", { subject: "Varianz", value: "das Quadrat der Standardabweichung", anchor: "Die Varianz ist die mittlere quadrierte Abweichung.", page: 6 });
  const onOverview = cand("o1", { subject: "Varianz", value: "Streuungsmaße", anchor: "Streuungsmaße: Varianz, Spannweite", page: 5 });
  const member = cand("m1", { type: "classification", setId: "S-arten", subject: "Streuungsmaße", value: "Varianz", anchor: "Varianz", page: 6 });
  const prop = cand("p1", { facet: "properties", type: "property", subject: "Varianz", value: "reagiert stark auf Ausreißer", anchor: "Varianz", page: 6 });
  check("soleCoreFactOf: the one askable core fact's id — an overview line's definition, a set member and a non-core facet do not count",
    soleCoreFactOf("Definition", [real, onOverview, member, prop], pages) === "d1");
  check("…none with two askable core facts or none at all", soleCoreFactOf("Definition", [real, second], pages) === null && soleCoreFactOf("Definition", [onOverview, prop], pages) === null);

  let n = 0;
  const row = (id: string) => ({ id, setId: null, type: "definition", keySlot: "subject", subject: "Varianz", value: "x", lectureId: "L1", tier: "T1", muted: false });
  const input = {
    common: { conceptId: "K", semester: 1, subjectMain: "M3 Statistik", moduleCode: "M3S", backfill: false, t2Spaced: false },
    unit: { lectureId: "L1", tier: "T1", kern: true, built: true, core: true, soleCore: "d1" as string | null },
    facts: [row("d1"), row("p1")], teachable: new Set(["d1", "p1"]), shown: [{ teachable: true, facet: "definition" }], sets: [],
    pairKey: null, paired: new Set<string>(), procedureId: null, next: () => n++,
  };
  const kinds = (x: typeof input) => memoryUnitsOf(x).map((u) => `${u.unitKind}:${u.unitId}`).join();
  check("memoryUnitsOf: the sole core fact has no fact row, the core row carries it; the Kern's other facts keep theirs", kinds(input) === "fact:p1,core:K");
  check("…while no core row is introduced (no core to ask, not built) or without a sole core, the fact keeps its row",
    kinds({ ...input, unit: { ...input.unit, core: false } }) === "fact:d1,fact:p1" && kinds({ ...input, unit: { ...input.unit, built: false } }) === "fact:d1,fact:p1"
    && kinds({ ...input, unit: { ...input.unit, soleCore: null } }) === "fact:d1,fact:p1,core:K");
}

// §6 Definition lines
console.log("Could 1, rule 11: a SET of lines that define one term together, as the settle ranks it in a unit that is no Kern");
{
  // Run 4's F35 shape in statistics: three lines under „Definition“ that only together define the term.
  const LINES = ["Abweichung der Messwerte vom Referenzbereich", "bezogen auf Alter und Geschlecht der Stichprobe", "gemessen am Mittelwert der Normgruppe"];
  const row = (id: string, setId: string, subject: string, value: string, keySlot = "value") =>
    ({ id, conceptId: "abw", setId, status: "anchored", type: "definition", facet: "definition", keySlot, subject, relation: ":", value });
  const state = { sets: [{ id: "S-def", unitId: "abw", ordered: false, name: "Definition", tier: "T1" }, { id: "S-lage", unitId: "abw", ordered: false, name: "Lagemaße", tier: "T1" }],
    facts: [...LINES.map((v, i) => row(`d${i}`, "S-def", "Abweichung", v)), row("m1", "S-lage", "Median", "teilt die geordnete Reihe", "subject"),
      row("m2", "S-lage", "Modus", "der häufigste Wert", "subject")] } as unknown as UploadState;
  const sets = settleSetsOf(state), askable = (id: string) => sets.find((x) => x.id === id)?.askable;
  check("settleSetsOf: a set whose members name kinds is askable (one candidate, its set row); the definition lines' set, each SUBJECT the defined term, is not",
    askable("S-lage") === true && askable("S-def") === false, sets);
  const lines = LINES.map((v, i) => F(`d${i}`, "abw", 3, "Abweichung", ":", v, { ...def, setId: "S-def" }));
  const fill = [F("x1", "v1", 4, "Spannweite", ":", "Maximum minus Minimum", def), F("x2", "v2", 5, "Varianz", ":", "mittlere quadrierte Abweichung", def)];
  const r = settleTiers([...lines, ...fill], [U("abw", { tier: "T1" }), U("v1", { tier: "T1", lectureId: "L2" }), U("v2", { tier: "T1", lectureId: "L3" })],
    caps({ t1: 3, t2: 0 }), { sets: [sets.find((x) => x.id === "S-def") as SettleSet] });
  const studied = lines.filter((f) => tierOf(r, f.id) === "T1").length;
  check("…so its lines rank one slot each, as plain facts: with one T1 slot left one line is studied, the others stay in the library (no Kern: no core rule)",
    studied === 1 && lines.filter((f) => tierOf(r, f.id) === "T3").length === 2 && tierOf(r, "x1") === "T1" && tierOf(r, "x2") === "T1", r.tiers);
}

if (failures) {
  console.error(`\nconceptknowledge (P9f settle): ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptknowledge checks passed (P9f settle)");
