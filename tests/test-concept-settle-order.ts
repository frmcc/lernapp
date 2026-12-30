// @suite conceptknowledge
// Konzept-Lernen team engine — the order pin of the tier settle (P9b Must 1, acceptance „Order“), pure; the statistics
// lecture of tests/concept-settle-fixtures.ts (root rule 12). Eighth file of `npm run test:conceptknowledge`.
/*
 * What is pinned: the SAME builder replies reduced (`reduceBuild`, with its dedupe against the facts
 * stored so far, `concept-fact-dedupe.ts › dedupeFacts`) and settled once (`settleTiers`) in every
 * order of the builders keep the same copies of each near-duplicate and give the same tiers and the
 * same drops. The replies repeat each other the way parallel builders do: a reversed definition
 * (A = B / B = A), a copy at a lower tier, a copy at a higher tier arriving later (the stored copy
 * is displaced), a copy in another unit, a set member beside a plain copy of it — and the set is
 * settled as ONE candidate (P9c) to the same tier in every order. And set membership before dedupe
 * (P9b review): a member whose set falls apart, or that its set's SET_MEMBERS_MAX drops, never wins
 * a dedupe as a member. [2026-11-06] A copy whose anchor misses a slot word (`slot_word_missing`) yields to its twin
 * in either argument order: a stored copy's mark read off its note, a built copy's off `wordless`.
 */
// SECTIONS (grep "^// §"):
//   §3 builder order (§1, §2, §4, §5: tests/test-concept-settle.ts)
import { factCapsOf, type BuilderReply, type FactCaps, type UploadFact } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { askableMembers } from "../src/lib/quiz/team-items-reads";
import { preferCopy, type DupCopy } from "../src/lib/concepts/concept-fact-dedupe";
import { ROOMY, UNITS, ctxOf, fr, reply, stored } from "./concept-settle-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// §3 builder order
console.log("the same facts in any builder order keep the same copies and settle to the same tiers");
{
  const A = reply([
    fr("F1", "U1", "definition", "definition", "Typ-I-Fehler", ":", "Fehlalarm", 1, "Typ-I-Fehler (α-Fehler, Fehlalarm)", { tier: "T1" }),
    fr("F2", "U1", "properties", "property", "Typ-II-Fehler", ":", "übersehener Effekt", 1, "Typ-II-Fehler (β-Fehler, übersehener Effekt)", { tier: "T1" }),
    fr("F3", "U1", "properties", "classification", "Fehler beim Testen", ":", "2 Arten", 1, "2 Arten von Fehlern", { tier: "T2" }),
  ]);
  const B = reply([
    fr("F1", "U3", "definition", "definition", "Varianz", "=", "mittlere quadrierte Abweichung", 3, "Varianz = mittlere quadrierte Abweichung"),
    fr("F2", "U3", "conditions", "property", "Standardabweichung", "=", "Wurzel aus der Varianz", 3, "Standardabweichung = Wurzel aus der Varianz", { tier: "T1" }),
    fr("F3", "U3", "conditions", "property", "wichtigster Streuungskennwert", ":", "Standardabweichung", 3, "wichtigster Streuungskennwert: Standardabweichung", { tier: "T1" }),
    fr("F4", "U2", "definition", "definition", "Median", ":", "robust gegen Ausreißer", 2, "Median (Zentralwert): robust gegen Ausreißer", { tier: "T1" }),
    fr("F5", "U2", "properties", "number", "Median", ":", "ca. 50 % der Werte liegen darunter", 2, "ca. 50 % der Werte liegen darunter", { tier: "T1" }),
  ]);
  // C's list of the slide's three measures is a set he recalls by name (P9c: one candidate, its row).
  const C = reply([
    fr("F1", "U5", "example", "number", "Streudiagramm", ":", "r = 0,82 bei n = 120 Personen", 5, "r = 0,82 bei n = 120 Personen", { tier: "T1" }),
    fr("F2", "U6", "definition", "definition", "Konfidenzintervall", "", "Breite sinkt mit wachsendem n", 6, "Breite sinkt mit wachsendem n", { tier: "T1" }),
    fr("F3", "U6", "properties", "property", "Konfidenzintervall", ":", "M ± 1,96 · SE", 6, "95-%-Konfidenzintervall: M ± 1,96 · SE", { tier: "T2" }),
    ...["Median", "Modus", "Mittelwert"].map((v, i) => fr(`F${i + 4}`, "U2", "example", "example", "Lagemaße", ":", v, 2, v, { tier: "T1", set: "S1" })),
  ], { sets: [{ key: "S1", unit: "U2", name: "Lagemaße", ordered: "no", size: "3", tier: "T1" }] });
  // The copies a parallel builder writes: B's definition reversed, A's definition at a lower tier,
  // a plain copy of C's set member, B's median property in another unit.
  const D = reply([
    fr("F1", "U3", "definition", "definition", "mittlere quadrierte Abweichung", "=", "Varianz", 3, "Varianz = mittlere quadrierte Abweichung"),
    fr("F2", "U1", "definition", "definition", "Typ-I-Fehler", ":", "Fehlalarm", 1, "Typ-I-Fehler (α-Fehler, Fehlalarm)", { tier: "T2" }),
    fr("F3", "U2", "example", "example", "Lagemaße", ":", "Modus", 2, "Modus", { tier: "T2" }),
    fr("F4", "U3", "properties", "property", "Median", ":", "robust gegen Ausreißer", 2, "Median (Zentralwert): robust gegen Ausreißer", { tier: "T1" }),
  ]);
  const caps: FactCaps = { ...factCapsOf(3), t2: 3, t3: 2, t3PerPage: 1, perUnit: 3, perKernUnit: 4, perBuilderCall: 3, figure: 1 };
  const settleUnits: SettleUnit[] = UNITS.map((u) => ({ id: u.id, kind: u.kind, kern: u.kern, tier: u.tier, emphasis: u.emphasis, lectureId: u.lectureId }));
  /** The builders reduced in `order`, each against what the stores keep so far — a copy a later
   *  build displaces leaves the live facts, as `displaceCopies` makes it a duplicate — then one settle. */
  const run = (order: [string, BuilderReply][]) => {
    let existing: UploadFact[] = [];
    let displaced = 0;
    const setOf = new Map<string, string>(), keySlot = new Map<string, string>(), sets: Omit<SettleSet, "askable">[] = [];
    for (const [name, rep] of order) {
      const red = reduceBuild(rep, ctxOf({ caps, existing, existingSets: sets }));
      const gone = new Set(red.displaced.map((d) => d.factId));
      displaced += gone.size;
      const kept = red.facts.filter((x) => x.status !== "dropped");
      kept.forEach((x) => keySlot.set(`${name}:${x.key}`, x.draft.keySlot));
      existing = [...existing.filter((e) => !gone.has(e.id)), ...kept.map((x) => stored(x, `${name}:${x.key}`))];
      for (const x of red.sets.filter((y) => y.status !== "dropped")) {
        sets.push({ id: `${name}:${x.key}`, unitId: x.unitId as string, ordered: x.ordered, name: x.name });
        x.memberKeys.forEach((k) => setOf.set(`${name}:${k}`, `${name}:${x.key}`));
      }
    }
    const facts: SettleFact[] = existing.map((e) => ({
      id: e.id, unitId: e.unitId, sourceId: "S", page: e.page, type: e.type, facet: e.facet, tier: e.tier, status: e.status, note: e.note ?? null, core: e.core,
      figure: e.figure, figureCap: e.figureCap ?? false, text: e.text, setId: setOf.get(e.id) ?? null,
      slots: { subject: e.subject, relation: e.relation, value: e.value, keySlot: keySlot.get(e.id) ?? "subject" },
    }));
    const settleSets = sets.map((x) => ({ ...x, askable: askableMembers(facts.filter((f) => f.setId === x.id).map((f) => ({ ...f.slots, type: f.type, teachable: true }))).length >= 2 }));
    return { live: existing.map((e) => e.id).sort(), statuses: Object.fromEntries(existing.map((e) => [e.id, e.status])), displaced, sets: settleSets, settled: settleTiers(facts, settleUnits, caps, { sets: settleSets }) };
  };
  const named: [string, BuilderReply][] = [["A", A], ["B", B], ["C", C], ["D", D]];
  const permutations = (xs: readonly number[]): number[][] => (xs.length <= 1 ? [xs.slice()] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  const orders = permutations([0, 1, 2, 3]).map((p) => run(p.map((i) => named[i])));
  const view = (o: (typeof orders)[number]) => ({
    live: o.live, tiers: Object.entries(o.settled.tiers).sort(), drops: o.settled.updates.filter((u) => u.status === "dropped").map((u) => `${u.factId}:${u.note}`).sort(),
    sets: Object.entries(o.settled.setTiers).sort(), slots: o.settled.slots,
  });
  const first = orders[0];
  // [P9h5b, X4 (a)] the dedupe is order-free across units (the higher-ranked unit's copy wins wherever it arrives), so every order
  // displaces a stored copy now — how many is still the order's
  check("24 builder orders: the order decides which facts a call held and how many stored copies a later build displaced (the test means something)",
    orders.some((o) => !eq(o.statuses, first.statuses)) && orders.some((o) => o.displaced > 0) && new Set(orders.map((o) => o.displaced)).size > 1);
  check("every order keeps the same copies: A = B beside B = A keeps the slide's order, a copy at a lower tier yields, a set member beats its plain copy, [P9h5b, X4 (a)] across units the higher-ranked unit's copy (the Kern U3's D:F4 over U2's B:F4)",
    orders.every((o) => eq(o.live, first.live)) && first.live.includes("B:F1") && !first.live.includes("D:F1") && first.live.includes("A:F1") && !first.live.includes("D:F2")
    && first.live.includes("C:F5") && !first.live.includes("D:F3") && first.live.includes("D:F4") && !first.live.includes("B:F4"),
    JSON.stringify([...new Set(orders.map((o) => o.live.join(" ")))]));
  check("every order, one settle: the same tiers, the same drops, the same set tiers and slots", orders.every((o) => eq(view(o), view(first))),
    JSON.stringify([...new Set(orders.map((o) => JSON.stringify(view(o))))].slice(0, 3)));
  const lage = first.sets.find((x) => x.name === "Lagemaße");
  const tierOfSet = lage ? first.settled.setTiers[lage.id] : undefined;
  check("the list is askable and settled as ONE candidate, its members never ranked apart: [P9f, call 2] T2 goes to the better kinds (the classification „2 Arten“ over a plain property) and the library's two places to louder units, so the whole list drops with its row (cap:T1 on each member)",
    !!lage?.askable && !tierOfSet && ["C:F4", "C:F5", "C:F6"].every((id) => first.settled.tiers[id] === undefined && !first.settled.noRow.includes(id)
      && first.settled.updates.some((u) => u.factId === id && u.status === "dropped" && u.note === "cap:T1")) && first.settled.tiers["A:F3"] === "T2",
    JSON.stringify([lage, first.settled.setTiers, first.settled.tiers]));
  check("the settle holds its caps in slots: T1 3, T2 3, T3 2 (a set row two, one on T3), one core fact on top", first.settled.slots.T1 <= 3 && first.settled.slots.T2 <= 3
    && first.settled.slots.T3 <= 2 && first.settled.counts.core === 1 && first.settled.counts.dropped > 0, JSON.stringify([first.settled.slots, first.settled.counts]));
}

// Set membership before dedupe (P9b review C2): every row stays in `existing` as the database
// keeps it (a `cap_set` member too), and the copies kept do not depend on the order.
console.log("set membership settles before dedupe: the kept copies never depend on the order, no fact is lost");
{
  const runAll = (order: [string, BuilderReply][], caps: FactCaps) => {
    let rows: UploadFact[] = [];
    for (const [name, rep] of order) {
      const red = reduceBuild(rep, ctxOf({ caps, existing: rows }));
      const gone = new Set(red.displaced.map((d) => d.factId));
      rows = [...rows.filter((e) => !gone.has(e.id)), ...red.facts.map((x) => stored(x, `${name}:${x.key}`))];
    }
    return rows.filter((e) => e.status !== "dropped").map((e) => `${e.id}:${e.tier}`).sort();
  };
  const plain = (value: string, tier: string) => reply([fr("F1", "U2", "example", "example", "Lagemaße", ":", value, 2, value, { tier })]);
  const setOf = (members: [string, string][], o: { ordered: string; size: string; tier: string }) =>
    reply(members.map(([value, anchor], i) => fr(`F${i + 1}`, "U2", "example", "example", "Lagemaße", ":", value, 2, anchor, { tier: o.tier, set: "S1", pos: o.ordered === "yes" ? String(i + 1) : "-" })),
      { sets: [{ key: "S1", unit: "U2", name: "Lagemaße", ...o }] });
  // (a) a member whose partner's anchor is not on the page: its set falls apart, it is a plain copy at T2.
  const lone = setOf([["Median", "Median"], ["Quantil", "Quantil"]], { ordered: "no", size: "2", tier: "T2" });
  const a1 = runAll([["R1", plain("Median", "T1")], ["R2", lone]], ROOMY), a2 = runAll([["R2", lone], ["R1", plain("Median", "T1")]], ROOMY);
  check("a member whose set falls apart is a plain copy: the T1 copy stays in both orders", eq(a1, a2) && eq(a1, ["R1:F1:T1"]), JSON.stringify([a1, a2]));
  // (b) SET_MEMBERS_MAX 2 drops the third member (`cap_set`): the plain copy stays, in both orders.
  const three = setOf([["Median", "Median"], ["Modus", "Modus"], ["Mittelwert", "Mittelwert"]], { ordered: "yes", size: "3", tier: "T2" });
  const capped = { ...ROOMY, setMembersMax: 2 };
  const b1 = runAll([["R1", plain("Mittelwert", "T1")], ["R2", three]], capped), b2 = runAll([["R2", three], ["R1", plain("Mittelwert", "T1")]], capped);
  check("a member its set's cap drops never displaces a plain copy, nor does its cap_set row drop one", eq(b1, b2) && b1.includes("R1:F1:T1") && b1.length === 3,
    JSON.stringify([b1, b2]));
}

// [2026-11-06] `concept-fact-dedupe.ts › preferCopy`: a `slot_word_missing` copy (the verifier's — the Median twin of a
// Mittelwert line) yields to its twin; a stored copy carries the mark in its note, a built one (its note is not passed) as `wordless`.
console.log("a copy whose anchor misses a slot word yields to its twin, in either argument order");
{
  const twin = (extra: Partial<DupCopy> = {}): DupCopy => ({ core: false, figure: false, setMember: false, tier: "T1", note: null, type: "property",
    text: "Mittelwert: empfindlich gegen Ausreißer", subject: "Mittelwert", relation: ":", value: "empfindlich gegen Ausreißer", page: 2,
    anchor: "Mittelwert: empfindlich gegen Ausreißer", ...extra });
  const yields = (loser: DupCopy, winner: DupCopy) => preferCopy(loser, winner) > 0 && preferCopy(winner, loser) < 0;
  const cases: [string, DupCopy, DupCopy][] = [
    ["stored, only reason", twin({ note: "slot_word_missing" }), twin()],
    ["stored, repeats + another reason", twin({ note: "slot_word_missing,slot_word_missing,subject_from_heading" }), twin({ note: "subject_from_heading" })],
    ["stored, earlier page", twin({ note: "slot_word_missing", page: 1 }), twin()],
  ];
  check("a stored copy noted slot_word_missing loses to its otherwise equal twin in both orders (repeats, another reason, an earlier page)",
    cases.every(([, loser, winner]) => yields(loser, winner)), cases.filter(([, l, w]) => !yields(l, w)).map(([n]) => n).join(", "));
  const built: [string, DupCopy, DupCopy][] = [
    ["built, wordless", twin({ wordless: true }), twin()],
    ["built, beside wordless: false", twin({ wordless: true }), twin({ wordless: false })],
    ["built, earlier page", twin({ wordless: true, page: 1 }), twin()],
  ];
  check("…a built copy marked wordless (its note not passed) loses the same way",
    built.every(([, loser, winner]) => yields(loser, winner)), built.filter(([, l, w]) => !yields(l, w)).map(([n]) => n).join(", "));
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (settle order).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (settle order).");
