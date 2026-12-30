// @suite conceptanchor
/**
 * Konzept-Lernen team engine — P9g's source binding (the fifth live run's Should 2, Must 6's R17 part and Could
 * 1's p23 part, 2026-10-02), statistics fixtures only (rule 12). Sixth file of `npm run test:conceptanchor`. Each
 * fix beside the case that still fails. Pins:
 *   1. Should 2 (p45 ×2): „selten*“ and „weniger“ state a fall, „häufiger“ and „mehr“ a rise
 *      (`concept-lexicon.ts › DIRECTION_DOWN`, `› DIRECTION_UP`); a bound before a number, „nicht mehr“ and
 *      „mehr oder weniger“ state none (`› NO_DIRECTION`, read by `concept-normalize.ts › directionsOf`); [review] a spelled
 *      count or share after the bound word too („mehr als zwei“, „weniger als die Hälfte“), a multiple not;
 *   2. Should 2 (p58): a quoted label wrapped over lines heads the run under a bare „=:“ lead-in
 *      (`concept-page-lines.ts › headingWalk`);
 *   3. Could 1 (p23): prose under a table the text prints row by row is no table fact
 *      (`concept-anchor-cells.ts › inProse`, `concept-anchor.ts › checkSlots`); a flat column read stays one;
 *   4. Should 2 (p43 ×5, p8): a SUPPORTED quote cut from the fact's anchor that names the claim is checked on
 *      the anchor (`concept-verify.ts › slotCheck`);
 *   5. [P9g revert, run 6] Should 2's „z. B.“ mark is gone: an example's verify claim is its plain text, as in P9f
 *      (`concept-verify.ts › claimTextOf`), its canaries too (`concept-verify-canaries.ts › makeCanaries`); a step
 *      member's claim still drops our step number, a canary still never stands on its page;
 *   6. Must 6 (R17): a trailing emphasis aside is QUALIFIER, so the VALUE is the term alone
 *      (`concept-build-repairs.ts › emphasisAside`, through `reduceBuild`).
 */
import { checkSlots, nameLexicon, nearestHeading, type PageText } from "../src/lib/concepts/concept-anchor";
import { directionsOf, normalizeDe } from "../src/lib/concepts/concept-normalize";
import { inProse } from "../src/lib/concepts/concept-anchor-cells";
import { claimTextOf, reduceVerify, type VerifyFact } from "../src/lib/concepts/concept-verify";
import { makeCanaries } from "../src/lib/concepts/concept-verify-canaries";
import { emphasisAside, mendReply } from "../src/lib/concepts/concept-build-repairs";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { renderFact, type FactDraft } from "../src/lib/concepts/concept-facts";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pg = (page: number, text: string, tableText = "", title = ""): KnowledgePage =>
  ({ sourceId: "s1", page, text, tableText, figureHeavy: false, textless: false, title, words: text.split(/\s+/).filter(Boolean).length });
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system"> & { type?: string };
const fact = (subject: string, relation: string, value: string, qualifier = "-", direction: FactDraft["direction"] = "none", type?: string): Slots =>
  ({ subject, relation, value, qualifier, direction, system: null, ...(type ? { type } : {}) });
const NAMES = nameLexicon([]);
/** The slot checks of a fact on a page, its heading walked as the reduce walks it: ok, then the reasons as „code:detail“. */
const reasons = (f: Slots, anchor: string, p: PageText & { title?: string }): string[] => {
  const r = checkSlots(f, anchor, { names: NAMES, pageText: p.text, pageTitle: p.title ?? "", heading: nearestHeading(anchor, { text: p.text, title: p.title ?? "" }), tableText: p.tableText });
  return [String(r.ok), ...r.reasons.map((x) => `${x.code}:${x.detail}`)];
};
const dirs = (s: string) => [...directionsOf(normalizeDe(s))].sort().join("+") || "none";

// 1. Should 2 (p45 ×2): frequency and amount words state a direction, bounds none
console.log("„selten*“, „weniger“ and their mirrors as directions; bounds and „nicht mehr“ as none (P9g, Should 2)");
{
  check("„seltener“, „selten“, „weniger“ fall; „häufiger“, „mehr“ rise; the rank „häufigste“ and plain „häufig“ state none",
    dirs("Ausreißer treten seltener auf") === "down" && dirs("Ausreißer sind selten") === "down" && dirs("weniger Streuung") === "down"
    && dirs("Ausreißer treten häufiger auf") === "up" && dirs("mehr Streuung") === "up" && dirs("die häufigste Ursache") === "none"
    && dirs("Ausreißer sind häufig") === "none" && dirs("fewer outliers") === "down" && dirs("more outliers") === "up");
  check("a bound before a number, „nicht mehr“, „keine … mehr“ and „mehr oder weniger“ state none; a comparison without a number still does",
    dirs("mehr als 30 Fälle") === "none" && dirs("weniger als 5 %") === "none" && dirs("less than 0,05") === "none"
    && dirs("Die Annahme ist nicht mehr erfüllt") === "none" && dirs("keine Ausreißer mehr") === "none" && dirs("mehr oder weniger normalverteilt") === "none"
    && dirs("Kleine Stichproben streuen mehr als große") === "up" && dirs("Große Stichproben streuen weniger als kleine") === "down",
    ["mehr als 30 Fälle", "nicht mehr", "mehr als große"].map(dirs));
  // [P9g review] A spelled count or a share bounds like a digit; a multiple compares.
  check("…so does a spelled count or a share after the bound word („mehr als zwei“, „weniger als die Hälfte“, ‚more than a third‘); a multiple still rises",
    ["mehr als zwei Gruppen", "weniger als die Hälfte der Fälle", "mehr als einer", "weniger als zehn Prozent", "mehr als dreißig", "more than two groups",
      "less than half", "more than a third", "fewer than twelve"].every((t) => dirs(t) === "none") && dirs("mehr als doppelt so viele Fälle") === "up",
    ["mehr als zwei Gruppen", "weniger als die Hälfte der Fälle", "more than a third", "mehr als doppelt so viele Fälle"].map(dirs));
  const page = { ...pg(3, "Ausreißer\n- Ausreißer weniger häufig bei großen Stichproben\n- Kinder, die früh an Studien teilnehmen,\nantworten seltener inkonsistent"), title: "Ausreißer" };
  const A1 = "Ausreißer weniger häufig bei großen Stichproben";
  const A2 = "Kinder, die früh an Studien teilnehmen, antworten seltener inkonsistent";
  check("p45's two shapes with direction „down“ pass (run 5 dropped both, direction_mismatch down≠none)",
    eq(reasons(fact("Ausreißer", "sind", "weniger häufig", "bei großen Stichproben", "down"), A1, page), ["true"])
    && eq(reasons(fact("Kinder, die früh an Studien teilnehmen,", "antworten", "seltener inkonsistent", "-", "down"), A2, page), ["true"]),
    [reasons(fact("Ausreißer", "sind", "weniger häufig", "bei großen Stichproben", "down"), A1, page)]);
  check("…a flipped claim still fails: „häufiger“ for „seltener“, a rise claimed for „weniger“, „seltener“ dropped from the slots",
    reasons(fact("Kinder, die früh an Studien teilnehmen,", "antworten", "häufiger inkonsistent", "-", "up"), A2, page).includes("direction_mismatch:up≠down")
    && reasons(fact("Ausreißer", "sind", "weniger häufig", "bei großen Stichproben", "up"), A1, page).some((r) => r.startsWith("direction_mismatch"))
    && reasons(fact("Kinder, die früh an Studien teilnehmen,", "antworten", "inkonsistent"), A2, page).some((r) => r.startsWith("direction_mismatch")),
    reasons(fact("Kinder, die früh an Studien teilnehmen,", "antworten", "inkonsistent"), A2, page));
  const bound = { ...pg(4, "t-Test\n- Der t-Test braucht mehr als 30 Fälle je Gruppe\n- Die Normalverteilung ist dann nicht mehr nötig"), title: "t-Test" };
  check("a bound („mehr als 30“) and „nicht mehr“ add no direction to a fact without one",
    eq(reasons(fact("t-Test", "braucht", "mehr als 30 Fälle", "je Gruppe"), "Der t-Test braucht mehr als 30 Fälle je Gruppe", bound), ["true"])
    && eq(reasons(fact("Normalverteilung", "ist", "nicht mehr nötig", "dann"), "Die Normalverteilung ist dann nicht mehr nötig", bound), ["true"]));
  const groups = { ...pg(5, "Varianzanalyse\n- Die Varianzanalyse vergleicht Mittelwerte von mehr als zwei Gruppen"), title: "Varianzanalyse" };
  check("…a fact that leaves out a spelled bound keeps its anchor („mehr als zwei Gruppen“; the review's none≠up drop)",
    eq(reasons(fact("Varianzanalyse", "vergleicht", "Mittelwerte"), "Die Varianzanalyse vergleicht Mittelwerte von mehr als zwei Gruppen", groups), ["true"]),
    reasons(fact("Varianzanalyse", "vergleicht", "Mittelwerte"), "Die Varianzanalyse vergleicht Mittelwerte von mehr als zwei Gruppen", groups));
}

// 2. Should 2 (p58): a quoted label over a bare lead-in
console.log("a quoted label wrapped over lines heads the run under „=:“ (P9g, Should 2)");
{
  const lines = (label: string[], lead = "=:") => ({ ...pg(7, ["Statistik II", "Modellwahl", "Entscheidung:", ...label, lead, "- Kreuzvalidierung", "(Referenz!) und", "Residuenanalyse", "(inklusive QQ-", "Plot*)"].join("\n")), title: "Modellwahl" });
  const ANCHOR = "Kreuzvalidierung (Referenz!) und Residuenanalyse (inklusive QQ-Plot*)";
  const def = fact("Anpassung und Prüfung", ":", ANCHOR, "-", "none", "definition");
  const wrapped = lines(["„Anpassung und", "Prüfung“"]);
  check("„„Anpassung und“ ⏎ „Prüfung““ ⏎ „=:“ heads the run as „Anpassung und Prüfung“; the SUBJECT passes, soft (run 5 dropped it, slot_word_missing)",
    nearestHeading(ANCHOR, wrapped) === "Anpassung und Prüfung\nEntscheidung" && eq(reasons(def, ANCHOR, wrapped), ["true", "subject_from_heading:anpassung und pruefung"]),
    [nearestHeading(ANCHOR, wrapped), reasons(def, ANCHOR, wrapped)]);
  check("…on one line too, and with English quotes", nearestHeading(ANCHOR, lines(["„Anpassung und Prüfung“"]))?.split("\n")[0] === "Anpassung und Prüfung"
    && nearestHeading(ANCHOR, lines(["“Anpassung und", "Prüfung”"]))?.split("\n")[0] === "Anpassung und Prüfung");
  const bare = lines(["Anpassung und", "Prüfung"]), worded = lines(["„Anpassung und", "Prüfung“"], "Vorgehen:"), apart = lines(["„Anpassung und", "Prüfung“", "Schritt"]);
  check("…never unquoted lines, a lead-in with words of its own, or a quote not right over the bare lead-in: the SUBJECT still fails",
    reasons(def, ANCHOR, bare).includes("slot_word_missing:subject:anpassung") && nearestHeading(ANCHOR, worded)?.split("\n")[0] === "Vorgehen"
    && reasons(def, ANCHOR, worded).includes("slot_word_missing:subject:anpassung") && reasons(def, ANCHOR, apart).includes("slot_word_missing:subject:anpassung"),
    [nearestHeading(ANCHOR, bare), nearestHeading(ANCHOR, worded), nearestHeading(ANCHOR, apart)]);
}

// 3. Could 1 (p23): prose under a table the text prints row by row
console.log("prose under a printed table is no table fact (P9g, Could 1)");
{
  const ROWS = ["Gruppe A | Gruppe B | Test", "| | Effekt gering", "| | Effekt groß"];
  const PROSE = ["- z.B. Test A zeigt Effekt", "in Gruppe A, aber nicht", "in Gruppe B"];
  const ANCHOR = "z.B. Test A zeigt Effekt in Gruppe A, aber nicht in Gruppe B";
  const ex = fact("Test A", "zeigt", "Effekt in Gruppe A, aber nicht in Gruppe B", "-", "none", "example");
  const tableText = ["[aus Bild gelesen]", ...ROWS].join("\n");
  const shown = { ...pg(5, ["Effekte", "[aus Bild gelesen]", ...ROWS, "Gruppen werden verglichen", ...PROSE].join("\n"), tableText), title: "Effekte" };
  check("the transcript prints its rows; the prose under them passes without table_unconfirmed (run 5 sent p23 to the figure path)",
    inProse(normalizeDe(ANCHOR), shown.text, tableText) && eq(reasons(ex, ANCHOR, shown), ["true"]), reasons(ex, ANCHOR, shown));
  const flat = { ...pg(5, ["Effekte", "[aus Bild gelesen]", "Gruppe A Gruppe B Test Effekt gering Effekt groß", ...PROSE].join("\n"), tableText), title: "Effekte" };
  const own = { ...pg(5, ["Effekte", ...PROSE].join("\n"), ROWS.join("\n")), title: "Effekte" };
  check("…a text that does not print its table's rows (a flat column read beside them) keeps the row-wise check: still table_unconfirmed",
    !inProse(normalizeDe(ANCHOR), flat.text, tableText) && reasons(ex, ANCHOR, flat).some((r) => r.startsWith("table_unconfirmed"))
    && inProse(normalizeDe(ANCHOR), own.text + "\n" + ROWS.join("\n"), ROWS.join("\n")) && !inProse(normalizeDe(ANCHOR), own.text, ROWS.join("\n")),
    reasons(ex, ANCHOR, flat));
  check("…an anchor on the row lines themselves stays a table fact", !inProse(normalizeDe("Gruppe A | Gruppe B | Test"), shown.text, tableText));
}

// 4. Should 2 (p43 ×5, p8): a quote cut from the anchor
console.log("a SUPPORTED quote cut from the anchor is checked on the anchor (P9g, Should 2)");
{
  const ROWS = "Verfahren | Reliabilität\nRetest | 0,85\nSplit-half | 0,80";
  const P = [pg(2, `Reliabilität\n[aus Bild gelesen]\nVergleich der Verfahren\n${ROWS}`, `[aus Bild gelesen]\n${ROWS}`, "Reliabilität"),
    pg(3, "Antworten\n[aus Bild gelesen]\nVerteilung\n+\nJa\n60%\nNein\n40%", "", "Antworten"), pg(6, "Zustimmung\n[aus Bild gelesen]\nVerlauf\nAnteil Ja steigt auf 75%", "", "Zustimmung"),
    pg(7, "Zustimmung\n[aus Bild gelesen]\nTrend\nsteigend\n+\nAnteil Ja\n75%", "", "Zustimmung")];
  const vf = (id: string, page: number, subject: string, value: string, qualifier: string, anchor: string): VerifyFact => {
    const f = { id, unitId: "u", sourceId: "s1", page, type: "number" as const, status: "anchored" as const, risk: true, framed: false, core: false,
      subject, relation: ":", value, qualifier, direction: "none" as const, system: null, anchor, anchorKind: "image" };
    return { ...f, text: renderFact(f) };
  };
  const facts = [vf("f-r", 2, "Retest", "Reliabilität 0,85", "", "Reliabilität | Retest | 0,85"), vf("f-ja", 3, "Ja", "60%", "Verteilung", "Verteilung + Ja 60%"),
    vf("f-up", 6, "Anteil Ja", "steigt auf 75%", "", "Anteil Ja steigt auf 75%"), vf("f-tr", 7, "Anteil Ja", "75%", "steigend", "steigend + Anteil Ja 75%")];
  const one = (id: string, quote: string) => reduceVerify({ tier: "pro", rerun: false, mode: "build", unitIds: [], pages: [], claims: [{ key: "C1", factId: id }] },
    [{ key: "C1", verdict: "SUPPORTED", quote, missing: "-", why: "-" }],
    { task: { key: "v", groupKey: null, priorityClass: 1, priority: 0 }, facts: new Map(facts.map((x) => [x.id, x])), pages: P, names: NAMES, retry: false, others: [], language: "german" }).facts[0];
  const got = [one("f-r", "Retest | 0,85"), one("f-ja", "Ja 60%")];
  check("the row „Retest | 0,85“ for the anchor „Reliabilität | Retest | 0,85“ and „Ja 60%“ for „Verteilung + Ja 60%“: verified (run 5 left all six quote_invalid)",
    got.every((u) => u.status === "verified") && got[0].verifyQuote === "Retest | 0,85", got);
  // [2026-11-06] A missing slot word alone is soft now („60%“ for f-ja passes on itself): the bare number of a rise still fails on
  // itself (direction_mismatch), and naming no claim word it is never checked on the anchor, which passes.
  const bad = [one("f-r", "Retest"), one("f-r", "Split-half | 0,80"), one("f-up", "75%"), one("f-ja", "Nein 40%")];
  check("…a piece that names no claim word (the bare „75%“ of a rise) or leaves out its number, or a quote outside the anchor: still quote_invalid; „steigt auf 75%“ verified",
    bad.every((u) => u.status === "anchored" && u.note === "quote_invalid") && one("f-up", "steigt auf 75%").status === "verified", [...bad, one("f-up", "steigt auf 75%")]);
  // [2026-11-06] The anchor fallback still decides where the cut quote fails HARD on itself: „Anteil Ja 75%“ leaves out the
  // anchor's „steigend“ (direction_mismatch) and passes on the anchor; the bare „75%“ names no claim word, so never reaches it.
  const own = reasons(fact("Anteil Ja", ":", "75%", "steigend"), "Anteil Ja 75%", P[3]);
  const cut = [one("f-tr", "Anteil Ja 75%"), one("f-tr", "75%"), one("f-ja", "60%")];
  check("„Anteil Ja 75%“ of „steigend + Anteil Ja 75%“ fails on itself (direction_mismatch), verified on the anchor; „75%“ alone: quote_invalid",
    eq(own, ["false", "slot_word_missing:qualifier:steigend", "direction_mismatch:up≠none"]) && cut[0].status === "verified" && cut[0].verifyQuote === "Anteil Ja 75%"
    && cut[1].status === "anchored" && cut[1].note === "quote_invalid", [own, ...cut]);
  check("…the bare „60%“ of f-ja passes on itself now (its missing „Ja“, „Verteilung“ soft): verified",
    cut[2].status === "verified" && cut[2].verifyQuote === "60%" && !cut[2].note, cut[2]);
}

// 5. [P9g revert, run 6] an example's claim is its plain text
console.log("an example's verify claim and its canaries are its plain text (P9g's „z. B.“ mark reverted after run 6)");
{
  const fact = (id: string, type: VerifyFact["type"], text: string, o: Partial<VerifyFact> = {}): VerifyFact => ({ id, unitId: "u", sourceId: "s1", page: 9, type, status: "anchored", risk: false,
    framed: false, core: false, subject: "Lagemaße", relation: ":", value: "Median", qualifier: "", direction: "none", system: null, anchor: "Median", text, ...o });
  const plain = ["Lagemaße: Median", "Der Median trennt die geordnete Reihe", "Lagemaße · Median"].map((t, i) => fact(`e${i}`, "example", t));
  check("a TYPE example goes as written, without „z. B.“ (run 6's p18 example came back PARTLY on the mark), a claim without a lead and a list member too",
    plain.every((f) => claimTextOf(f) === f.text) && !plain.some((f) => /z\. ?B\.|e\.g\./.test(claimTextOf(f))), plain.map((f) => claimTextOf(f)));
  check("…while a step member's claim still drops our step number (P9f)", claimTextOf({ text: "Vorgehen · 2. Median bestimmen", step: { set: "Vorgehen", pos: 2 } }) === "Vorgehen · Median bestimmen");
  const ex = fact("f-ex", "example", "Lagemaße: Median nicht bei Ausreißern", { value: "Median nicht bei Ausreißern" });
  const opts = { seed: "s", others: [], pages: [pg(9, "Lagemaße\nMedian")], names: NAMES, language: "german", count: 7 };
  const canaries = makeCanaries([ex], opts);
  check("…a canary drawn from an example is its plain false claim (the negation dropped), still never the fact's own text",
    eq(canaries.map((c) => c.claim), ["Lagemaße: Median bei Ausreißern"]) && canaries[0].claim !== ex.text, canaries);
  // [2026-11-06] A fact whose slide lacks a slot word seeds no canary (its false claim may be the slide's own); another soft note still does.
  const wordless = { ...ex, note: "slot_word_missing,slot_word_missing,subject_from_heading" };
  const mix = makeCanaries([wordless, fact("f-mo", "example", "Lagemaße: Modus nicht bei Ausreißern", { value: "Modus nicht bei Ausreißern" })], opts);
  check("…never from a fact noted slot_word_missing (alone: none; beside another: only that one's); noted subject_from_heading only: its canary",
    eq(makeCanaries([wordless], opts), []) && mix.length > 0 && mix.every((c) => c.fromFactId === "f-mo")
    && eq(makeCanaries([{ ...ex, note: "subject_from_heading" }], opts), canaries), [makeCanaries([wordless], opts), mix]);
}

// 6. Must 6 (R17): an emphasis aside is QUALIFIER
console.log("a trailing emphasis aside is QUALIFIER (P9g, Must 6, R17)");
{
  const r = (value: string, qualifier = "", subject = "Verzerrung") => emphasisAside({ subject, value, qualifier });
  check("„Ausreißer (häufigste Ursache!)“ → VALUE „Ausreißer“, QUALIFIER „häufigste Ursache“; a filled QUALIFIER keeps its part; a SUBJECT's too",
    eq(r("Ausreißer (häufigste Ursache!)"), { subject: "Verzerrung", value: "Ausreißer", qualifier: "häufigste Ursache" })
    && r("Ausreißer (wichtig!!)", "bei kleinen Stichproben").qualifier === "bei kleinen Stichproben; wichtig"
    && eq(r("Ausreißer", "", "Verzerrung (Klausur!)"), { subject: "Verzerrung", value: "Ausreißer", qualifier: "Klausur" }));
  check("…never an aside without „!“, one mid-VALUE, a bare „(!)“, or a VALUE that is only the aside",
    r("Ausreißer (inklusive Extremwerte)").value === "Ausreißer (inklusive Extremwerte)" && r("Kreuzvalidierung (Referenz!) und Residuen").value === "Kreuzvalidierung (Referenz!) und Residuen"
    && r("Ausreißer (!)").value === "Ausreißer (!)" && r("(häufigste Ursache!)").value === "(häufigste Ursache!)");
  const ANCHOR = "Ausreißer (häufigste Ursache!)";
  const page = { ...pg(6, `Verzerrung\nUrsachen:\n- ${ANCHOR}\n- Messfehler`), title: "Verzerrung" };
  const reply: BuilderFactReply = { key: "F1", unit: "U1", facet: "properties", type: "property", tier: "T1", subject: "Verzerrung", relation: ":", value: ANCHOR, qualifier: "-",
    direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: 6, anchor: ANCHOR };
  const unit: BuildUnit = { id: "u1", key: "U1", name: "Verzerrung", kind: "Definition", kern: false, tier: "T1", emphasis: 0, lectureId: "L1", sourceId: "s1", pageFrom: 6, pageTo: 6, inCall: true };
  const red = reduceBuild({ facts: [reply], sets: [], contrasts: [], procs: [], statuses: [], newUnits: [] },
    { mode: "units", units: [unit], pages: [page], names: NAMES, existing: [], caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perBuilderCall: 60, perUnit: 40 }) });
  const f = red.facts[0];
  check("…through reduceBuild (`mendReply`): the fact keeps its anchor and passes, its VALUE the term alone; its SUBJECT from the title, no note, no risk",
    mendReply(reply, [page]).value === "Ausreißer" && f.status === "anchored" && f.draft.value === "Ausreißer" && f.draft.qualifier === "häufigste Ursache" && f.draft.anchor === ANCHOR
    && f.draft.subjectFrom === "title" && !f.note && !f.risk,
    red.facts.map((x) => [x.status, x.note, x.risk, x.text, x.draft.value, x.draft.qualifier, x.draft.subjectFrom]));
}

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed (P9g)`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (P9g: frequency directions and bounds, quoted labels, prose under a table, quotes cut from the anchor, plain example claims, emphasis asides)");
