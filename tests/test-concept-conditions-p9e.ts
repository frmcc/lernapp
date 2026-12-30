// @suite conceptknowledge
// Konzept-Lernen team engine — a threshold that only restates the condition its subject names (P9e), pure;
// statistics and psychology content only (root rule 12). Twelfth file of `npm run test:conceptknowledge`.
/*
 * What is pinned: a QUALIFIER that is nothing but thresholds, beside a SUBJECT naming the condition they bound
 * (`concept-fact-conflicts.ts › definesCondition`), yields no `qualifier_drop` canary (live-run Should 2: such a
 * canary voided verify:settle:1) while a threshold that narrows a plain subject still does; the cross-page conflict
 * check reads that threshold from QUALIFIER and links two subjects by the slide's bracketed terms (Orchestrator
 * call 7: the run's p14/p60 pair) — an agreeing
 * pair, two lone brackets alike, two consequences of one condition, another number beside a definition and one
 * subject's band printed as two bounds (review P9E-COR-7) stay unflagged.
 */
// SECTIONS (grep "^// §"):
//   §1 canaries
//   §2 conflicts
import { renderFact } from "../src/lib/concepts/concept-facts";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import type { KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import type { VerifyFact } from "../src/lib/concepts/concept-verify";
import { CANARY_TYPES, makeCanaries } from "../src/lib/concepts/concept-verify-canaries";
import { conflictUpdates, definesCondition, numberConflicts, type ConflictFact } from "../src/lib/concepts/concept-fact-conflicts";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// §1 canaries
console.log("no qualifier_drop canary on a threshold that restates its subject's condition (definesCondition, makeCanaries)");
{
  const text = "Ergebnis signifikant (p < 0,05) → Nullhypothese verwerfen\nStichprobe > 30 Personen → Mittelwert annähernd normalverteilt\nkrankhaft niedriger Testwert: < 70 Punkte → Förderdiagnostik";
  const pages: KnowledgePage[] = [{ sourceId: "P", page: 4, title: "Signifikanztest", text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).length }];
  const cf = (id: string, subject: string, value: string, qualifier: string, anchor: string, relation = "->"): VerifyFact => {
    const f = { id, unitId: "k", sourceId: "P", page: 4, type: "property" as const, status: "anchored" as const, risk: false, framed: false, core: false,
      subject, relation, value, qualifier, direction: "none" as const, system: null, anchor };
    return { ...f, text: renderFact(f) };
  };
  const opts = { seed: "q", others: [], pages, names: nameLexicon(pages), language: "german", count: CANARY_TYPES.length };
  const drop = (f: VerifyFact) => makeCanaries([f], opts).find((c) => c.type === "qualifier_drop")?.claim ?? null;
  const restating = [
    cf("s1", "signifikant", "Nullhypothese verwerfen", "p < 0,05", "signifikant (p < 0,05) → Nullhypothese verwerfen"),
    cf("s2", "signifikant", "Nullhypothese verwerfen", "< 0,05", "signifikant (p < 0,05) → Nullhypothese verwerfen"),
    cf("s3", "krankhaft niedriger Testwert", "Förderdiagnostik", "< 70 Punkte", "krankhaft niedriger Testwert: < 70 Punkte → Förderdiagnostik"),
  ].map(drop);
  check("„signifikant (p < 0,05)“ and a pathological value's bound: no qualifier_drop canary", restating.every((c) => c === null), restating);
  const narrowing = [
    drop(cf("n1", "Stichprobe", "Mittelwert annähernd normalverteilt", "> 30 Personen", "Stichprobe > 30 Personen → Mittelwert annähernd normalverteilt")),
    drop(cf("n2", "signifikanter Effekt", "Nullhypothese verwerfen", "nur bei zweiseitigem Test", "")),
  ];
  check("a bound narrowing a plain subject, a restrictive lead beside a condition: still a canary",
    eq(narrowing, ["Stichprobe → Mittelwert annähernd normalverteilt", "signifikanter Effekt → Nullhypothese verwerfen"]), narrowing);
  check("definesCondition: nothing but thresholds beside a condition word",
    definesCondition("deutlich erhöhter Wert", "> 2 SD") && definesCondition("Signifikanz", "p < 0,05") && !definesCondition("Stichprobe", "> 30 Personen")
    && !definesCondition("signifikant", "bei einseitigem Test") && !definesCondition("hohe Testangst", "-"));
}

// §2 conflicts
console.log("conflicts: a condition's threshold read from QUALIFIER, subjects linked by page terms (numberConflicts)");
{
  const F = (id: string, pageNo: number, subject: string, relation: string, value: string, qualifier: string, anchor: string, extra: Partial<ConflictFact> = {}): ConflictFact =>
    ({ id, sourceId: "S", page: pageNo, subject, relation, value, qualifier, status: "verified", anchor, ...extra });
  // The p14/p60 structure: p4 prints the condition's bound with the wrong sign in QUALIFIER and names it in a bracket;
  // p11 states the bound bare and lists its subject with that name in one bracket.
  const slide4 = [
    F("x1", 4, "weit überdurchschnittliche Intelligenz", "->", "Förderangebote", "IQ < 130", "weit überdurchschnittliche Intelligenz: IQ < 130 (Hochbegabung) → Förderangebote"),
    F("x2", 4, "deutlich unterdurchschnittliche Intelligenz", "->", "Förderbedarf", "IQ < 70", "deutlich unterdurchschnittliche Intelligenz: IQ < 70 (Intelligenzminderung) → Förderbedarf"),
  ];
  const slide11 = [
    F("y1", 11, "Höchstbegabung", ">", "130", "", "> 130"),
    F("y2", 11, "Höchstbegabung", ":", "weit überdurchschnittliche intellektuelle Fähigkeit", "", "weit überdurchschnittliche intellektuelle Fähigkeit (Höchstbegabung und intellektuelle Hochbegabung)"),
    F("y3", 11, "Intelligenzminderung", "<", "70", "", "< 70"),
  ];
  const found = numberConflicts([...slide4, ...slide11]);
  check("the sign printed wrong in QUALIFIER, linked through the page's bracket: one conflict; the agreeing pair and the other subject stay unflagged",
    eq(found.map((c) => [c.ids, c.head, c.differs, c.thresholds]), [[["x1", "y1"], "hochbegabung", "sign", ["< 130", "> 130"]]]), found);
  check("no link without the anchors' brackets; both sides conflicted, idempotent",
    !numberConflicts([...slide4, ...slide11].map((f) => ({ ...f, anchor: null }))).length
    && eq(conflictUpdates([...slide4, ...slide11], found).map((u) => [u.factId, u.note]), [["x1", "conflict_of:y1"], ["y1", "conflict_of:x1"]]));
  const none = [
    [F("t1", 3, "Ausreißer", ">", "1,5 IQR", "", "Ausreißer: > 1,5 IQR (Tukey)"), F("t2", 8, "Extremwerte", ">", "3 IQR", "", "Extremwerte: > 3 IQR (Tukey)")],
    [F("g1", 5, "hohe Testangst", "->", "Leistungseinbußen", "> 60 Punkte", ""), F("g2", 9, "hohe Testangst", "->", "Prüfungsvermeidung", "> 80 Punkte", "")],
    [F("g3", 5, "hohe Testangst", ":", "> 60 Punkte", "", ""), F("g4", 9, "hohe Testangst", "->", "Prüfungsvermeidung", "> 80 Punkte", "")],
    [F("h1", 5, "Stichprobe", ":", "> 50 Personen", "", ""), F("h2", 9, "Stichprobe", "->", "Mittelwert normalverteilt", "< 30 Personen", "")],
    [F("k1", 3, "kleiner Effekt", ":", "d > 0,2", "", "kleiner Effekt: d > 0,2 (Cohen und Effektstärke)"), F("k2", 9, "großer Effekt", ":", "d > 0,8", "", "großer Effekt: d > 0,8 (Cohen und Effektstärke)")],
  ];
  const fired = none.map((pair, i) => [i, numberConflicts(pair)] as const).filter(([, c]) => c.length);
  check("no conflict: two lone brackets alike, two consequences of one condition, another number beside a definition, a bound narrowing a plain subject, two subjects sharing only a head",
    !fired.length, fired);
  const same = numberConflicts([F("s1", 4, "Signifikanz", "->", "Nullhypothese verwerfen", "p < 0,05", ""), F("s2", 12, "statistische Signifikanz", "->", "Nullhypothese verwerfen", "p > 0,05", "")]);
  check("one consequence printed with two thresholds of one condition: a conflict", eq(same.map((c) => c.differs), ["sign"]), same);
  // [review P9E-COR-7] One subject's band printed as two bounds on two slides: its condition's bound and its stated bound.
  const band = [F("b1", 5, "kleine Effektstärke", "->", "geringe praktische Bedeutung", "d < 0,5", "kleine Effektstärke (d < 0,5) → geringe praktische Bedeutung"),
    F("b2", 9, "kleine Effektstärke", ":", "d > 0,2", "", "kleine Effektstärke: d > 0,2")];
  const crossed = numberConflicts([band[0], { ...band[1], value: "d > 0,5", anchor: "kleine Effektstärke: d > 0,5" }]);
  const linked = numberConflicts([{ ...slide4[0], qualifier: "IQ < 135", anchor: "weit überdurchschnittliche Intelligenz: IQ < 135 (Hochbegabung) → Förderangebote" }, ...slide11]);
  check("…a lower bound below the upper of one subject is its band, no conflict; bounds that cannot both hold are; two names linked by page terms are even when both could hold (the p14/p60 shape)",
    !numberConflicts(band).length && eq(crossed.map((c) => c.differs), ["sign"]) && eq(linked.map((c) => [c.ids, c.differs]), [[["x1", "y1"], "sign_value"]]), [crossed, linked]);
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (P9e conditions).`);
  process.exit(1);
}
console.log("\nAll P9e condition checks passed.");
