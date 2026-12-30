// @suite conceptsim
/**
 * Konzept-Lernen team engine — the semester simulation's set model (`scripts/concept-semester-sim-sets.ts`,
 * P9c; second file of conceptsim, beside tests/test-concept-sim.ts): the P9c variants and their policy
 * copies, the set load of the Hämatologie replay (`SET_UNIT_LOAD`, `ALL_SETS`), an upload's rows —
 * every set row pays `facts.setRowSlots` of its tier's cap, one its tier cannot pay moves down —, the
 * core facts on top, [P9d] a set-like Kern's core set row ([P9e, FID-4a] on top of the T1 cap: `KERN_SET_LOAD`, `coreSetsOf`, `coreRowsOf`),
 * [P9f, call 3] a one-fact core's none (`KERN_SOLE_LOAD`, `soleCoreOf`), the chance of a set answer, the members at intake, the minutes by
 * size and the report's set cells, each at its edges. Pure: no run of the simulation here.
 */
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { CARD_KINDS, CORE_FACETS } from "../src/lib/concepts/concept-facts";
import { newState } from "../src/lib/concepts/concept-memory";
import { VARIANTS, policyFor, type Variant } from "../scripts/concept-semester-sim-variants";
import {
  ALL_SETS, KERN_SET_LOAD, KERN_SOLE_LOAD, MEASURED_LOAD, SET_UNIT_LOAD, coreFactsOnTop, coreRowsOf, coreSetsOf, minutesPriorOf, newMembers, setCells, setSuccess,
  soleCoreOf, uploadRowsOf,
} from "../scripts/concept-semester-sim-sets";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const json = (x: unknown) => JSON.stringify(x);
const variant = (name: string): Variant => {
  const v = VARIANTS.find((x) => x.name === name);
  if (!v) throw new Error(`no variant ${name}`);
  return v;
};
const h = (n: string) => policyFor(variant(n));
const policyBefore = json(CONCEPT_POLICY);

console.log("the P9c variants");
const withFacts = (f: Record<string, unknown>) => json({ ...CONCEPT_POLICY, facts: { ...CONCEPT_POLICY.facts, ...f } });
check("P9c: C·P9b(·stress) carry the P9b load under the default policy; C·strict requires every member (setMissAllowedFrom 99); C·w1.5, C·w2.5 and C·w3·sizeMin·stress price a set row at 1.5, 2.5, 3 slots",
  variant("C·P9b").membersLoad === true && variant("C·P9b·stress").membersLoad === true && variant("C·P9b·stress").stress === true && json(h("C·P9b")) === policyBefore &&
  json(h("C·strict")) === json({ ...CONCEPT_POLICY, memory: { ...CONCEPT_POLICY.memory, setMissAllowedFrom: 99 } }) &&
  h("C·w1.5").facts.setRowSlots === 1.5 && withFacts({ setRowSlots: 2.5 }) === json(h("C·w2.5")) && h("C·w3·sizeMin·stress").facts.setRowSlots === 3 &&
  variant("C·w3·sizeMin·stress").sizeMinutes === true && variant("C·w3·sizeMin·stress").stress === true);
check("P9c: C·sets2x(·stress) twice the set rows, C·setsAll(·stress/·high) every live set of the replay, C·sizeMin(·stress) set minutes by size — each under the default policy",
  ["C·sets2x", "C·sets2x·stress"].every((n) => variant(n).setDensity === 2 && json(h(n)) === policyBefore) && variant("C·sets2x·stress").stress === true &&
  ["C·setsAll", "C·setsAll·stress", "C·setsAll·high"].every((n) => variant(n).allSets === true && json(h(n)) === policyBefore) &&
  variant("C·setsAll·stress").stress === true && variant("C·setsAll·high").high === true &&
  ["C·sizeMin", "C·sizeMin·stress"].every((n) => variant(n).sizeMinutes === true && json(h(n)) === policyBefore) && variant("C·sizeMin·stress").stress === true);
check("P9c: none of the prototype's scratch variants ship (D…, C·w1, C·w2, C·size…, C·miss5)",
  !VARIANTS.some((v) => /^D(·|$)/.test(v.name) || /^C·(w1|w2|size|miss5)(·|$)/.test(v.name)), VARIANTS.map((v) => v.name).filter((n) => /^D|^C·(w1|w2|size|miss5)(·|$)/.test(n)).join(", "));
check("building the P9c variants' policies leaves CONCEPT_POLICY as it was", json(CONCEPT_POLICY) === policyBefore);

console.log("the set model (P9c)");
{
  const C0 = variant("C"), F = CONCEPT_POLICY.facts, slots = F.setRowSlots;
  check("SET_UNIT_LOAD is the P9c replay: 2 T1 set rows per 66 content pages (6 and 4 members), none on T2; ALL_SETS every live set, 4 T1 (3, 3, 6, 4) + 2 T2 (4, 2)",
    Math.round(SET_UNIT_LOAD.t1SetsPerPage * 66) === 2 && SET_UNIT_LOAD.t2SetsPerPage === 0 && json(SET_UNIT_LOAD.t1Sizes) === json([6, 4]) &&
    Math.round(ALL_SETS.t1SetsPerPage * 66) === 4 && Math.round(ALL_SETS.t2SetsPerPage * 66) === 2 && json(ALL_SETS.t1Sizes) === json([3, 3, 6, 4]) && json(ALL_SETS.t2Sizes) === json([4, 2]));
  const big = uploadRowsOf(C0, F, 66, 0, 20, 15), odd = uploadRowsOf(C0, F, 66, 1, 20, 15), small = uploadRowsOf(C0, F, 20, 0, 9, 6);
  check("a 66-page deck: two T1 set rows at setRowSlots each inside the T1 cap, sizes cycling by upload; a 20-page deck one; no member rows",
    json(big) === json({ plain: [20 - 2 * slots, 15], sets: [[6, 4], []], members: [0, 0] }) && json(odd.sets) === json([[4, 6], []]) &&
    json(small) === json({ plain: [9 - slots, 6], sets: [[6], []], members: [0, 0] }), `${json(big)} · ${json(small)}`);
  check("a set its tier's room cannot pay moves down (T1 → T2), from T2 it gets no row; a room of exactly its price pays it",
    json(uploadRowsOf(C0, F, 66, 0, slots + 1, 15)) === json({ plain: [1, 15 - slots], sets: [[6], [4]], members: [0, 0] }) &&
    json(uploadRowsOf(C0, F, 66, 0, 1, 1)) === json({ plain: [1, 1], sets: [[], []], members: [0, 0] }) &&
    json(uploadRowsOf(C0, F, 66, 0, 2 * slots, 0).plain) === json([0, 0]));
  const w15 = { ...F, setRowSlots: 1.5 }, allSets = uploadRowsOf(variant("C·setsAll"), F, 66, 0, 20, 15);
  check("a fractional price rounds the plain rows; ·sets2x doubles the rows; ·setsAll adds T2 set rows; C·capsOnly no sets; C·P9b its members on top instead",
    json(uploadRowsOf(C0, w15, 66, 0, 20, 15).plain) === json([17, 15]) && uploadRowsOf(variant("C·sets2x"), F, 66, 0, 20, 15).sets[0].length === 4 &&
    json(allSets.sets) === json([[3, 3, 6, 4], [4, 2]]) && json(allSets.plain) === json([20 - 4 * slots, 15 - 2 * slots]) &&
    json(uploadRowsOf(variant("C·capsOnly"), F, 66, 0, 20, 15)) === json({ plain: [20, 15], sets: [[], []], members: [0, 0] }) &&
    json(uploadRowsOf(variant("C·P9b"), F, 66, 0, 20, 15)) === json({ plain: [20, 15], sets: [[], []], members: [16, 5] }));
  check("core facts on top of T1: the first of each core facet (C), under C·P9b the measured count within [core facets, perKernUnit]",
    CARD_KINDS.every((k) => coreFactsOnTop(C0, F, CORE_FACETS[k].length) === CORE_FACETS[k].length &&
      coreFactsOnTop(variant("C·P9b"), F, CORE_FACETS[k].length) === Math.min(F.perKernUnit, Math.max(CORE_FACETS[k].length, MEASURED_LOAD.corePerKern))));
  check("a set answer's chance: P(≥ needed of independent members); an empty set or 0 needed is sure, more needed than members never",
    setSuccess([], 0) === 1 && setSuccess([0.3, 0.6], 0) === 1 && Math.abs(setSuccess([0.5, 0.5], 2) - 0.25) < 1e-12 && Math.abs(setSuccess([0.5, 0.5], 1) - 0.75) < 1e-12 &&
    setSuccess([0.9, 0.9], 3) === 0 && setSuccess([1, 1, 1, 1, 0], 4) === 1 && setSuccess([1, 1, 1, 1, 0], 5) === 0);
  const s0 = newState("set", "T1", CONCEPT_POLICY.memory), ms = newMembers(3, s0, 2, () => 1.5), P0 = CONCEPT_POLICY.minutesPrior;
  const sized = minutesPriorOf(P0, 4, true);
  check("members start in the set's state around its S* factor; ·sizeMin prices a set item by its members (4: set 0.85, intake 1.7), every other unit keeps the priors",
    ms.length === 3 && ms.every((m) => m.truth === s0 && m.k === 3) && minutesPriorOf(P0, 4, false) === P0 && minutesPriorOf(P0, null, true) === P0 &&
    Math.abs(sized.set - 0.85) < 1e-9 && Math.abs(sized.intake_set - 1.7) < 1e-9 && sized.forward === P0.forward);
  check("the report's set cells: none without set rows, else rows per upload, members each, [P9d] core set rows per upload, minutes per T1 set · fact and their ratio",
    setCells({ setUnits: 0, setUnitMembers: 0, coreSetUnits: 2, kindMinutes: {}, kindUnits: {} }, 10) === null &&
    json(setCells({ setUnits: 5, setUnitMembers: 25, coreSetUnits: 2, kindMinutes: { set_T1: 30, fact_T1: 40 }, kindUnits: { set_T1: 4, fact_T1: 10 } }, 4)) === json(["1.25", "5.0", "0.50", "7.5 · 4.0", "× 1.9"]));
}

console.log("the set-like Kern (P9d)");
{
  const C0 = variant("C"), F = CONCEPT_POLICY.facts;
  check("KERN_SET_LOAD is the live replay through the P9d settle: every third Kern of an upload set-like, its core a set row of 4 members",
    KERN_SET_LOAD.every === 3 && json(KERN_SET_LOAD.sizes) === json([4]) && [2, 3, 5, 6].map((k) => coreSetsOf(C0, k)).join() === "0,1,1,2");
  const tops = [0, 1, 2, 3, 4, 5].map((k) => coreRowsOf(C0, F, 2, k));
  check("a set-like Kern (the third, the sixth …) has ONE core set row and no core facts; [P9f, call 3] a one-fact core (the second, the fifth …) neither — its core row carries the fact; every other Kern its core facts on top (coreFactsOnTop)",
    json(tops) === json([{ facts: 2, set: 0 }, { facts: 0, set: 0 }, { facts: 0, set: 4 }, { facts: 2, set: 0 }, { facts: 0, set: 0 }, { facts: 0, set: 4 }]));
  check("[P9f] KERN_SOLE_LOAD is the fourth run's measure: 1 of its 3 Kern a one-fact core, never a set-like one; C·capsOnly and C·P9b have none",
    KERN_SOLE_LOAD.every === 3 && KERN_SOLE_LOAD.at === 1 && [0, 1, 2, 3, 4, 5].map((k) => soleCoreOf(C0, k)).join() === "false,true,false,false,true,false"
    && [0, 1, 2, 3, 4, 5].every((k) => !(soleCoreOf(C0, k) && coreRowsOf(C0, F, 2, k).set > 0))
    && [1, 4].every((k) => !soleCoreOf(variant("C·capsOnly"), k) && !soleCoreOf(variant("C·P9b"), k)));
  check("C·capsOnly (no sets) and C·P9b (its measured load) keep core facts for every Kern",
    [0, 1, 2, 5].every((k) => coreRowsOf(variant("C·capsOnly"), F, 1, k).set === 0 && coreRowsOf(variant("C·P9b"), F, 1, k).set === 0)
    && [0, 1, 2, 4].every((k) => coreRowsOf(variant("C·capsOnly"), F, 1, k).facts === 1)
    && json(coreRowsOf(variant("C·P9b"), F, 1, 2)) === json({ facts: coreFactsOnTop(variant("C·P9b"), F, 1), set: 0 }));
  const slots = F.setRowSlots, base = uploadRowsOf(C0, F, 66, 0, 20, 15);
  check("[P9e, FID-4a] the core set row sits on top of the T1 cap like every Kern core (coreRowsOf): the plain rows pay only the deck's own set rows",
    base.plain[0] === 20 - slots * base.sets[0].length && base.plain[1] === 15 - slots * base.sets[1].length && coreRowsOf(C0, F, 2, 2).set === KERN_SET_LOAD.sizes[0]
    && json(uploadRowsOf(variant("C·capsOnly"), F, 66, 0, 20, 15).plain) === json([20, 15]), json(base));
}

if (failures) {
  console.error(`\nconceptsim: ${failures} check(s) failed (the set model)`);
  process.exit(1);
}
console.log("\nall conceptsim checks passed (the set model)");
