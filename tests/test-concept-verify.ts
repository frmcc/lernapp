// @suite conceptknowledge
// Konzept-Lernen team engine — verify chunks, canaries and verdicts (`concept-verify.ts`), pure; a
// statistics lecture (root rule 12). Fourth file of `npm run test:conceptknowledge`.
/*
 * What is pinned (book §5.2.5 „Verifier“, „Canaries“, failure matrix): risk classes apart while
 * their tiers differ (one pro class under P9b decision c), transcript facts on pro with their page
 * images, ≤ 15 claims and ≤ 6 pages a call, the coalesced batches after the settle (≥ 6 claims by
 * page, canaries scaled), canaries of every type hidden and deterministic (never true, P9d); SUPPORTED
 * needs its quote on the claim's page (±1 on a straddle) on word boundaries and the slots covered
 * by it — a minimal pair or a lost sign is no quote; a canary called SUPPORTED voids the call, a
 * second trip leaves the facts anchored; a flat table read still unconfirmed goes to the figure
 * path.
 */
import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { renderFact } from "../src/lib/concepts/concept-facts";
import { unitBuildState, unitsNamedBy, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import {
  BATCH_VERIFY, VERIFY_CLAIMS_PER_CALL, batchCanaries, planBatchVerifyTasks, planVerifyTasks, reduceVerify, verdictOf, type VerifierTaskInput, type VerifyFact,
} from "../src/lib/concepts/concept-verify";
import { CANARY_TYPES, makeCanaries } from "../src/lib/concepts/concept-verify-canaries";
import { GROUP } from "../src/lib/concepts/concept-team-dag";
import { PRIORITY_CLASS } from "../src/lib/concepts/concept-team-contract";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A page of a statistics lecture. */
function page(sourceId: string, n: number, title: string, text: string, extra: Partial<KnowledgePage> = {}): KnowledgePage {
  return { sourceId, page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).filter(Boolean).length, ...extra };
}

// The statistics lecture the reader, builder and verifier sections read (source S1, 13 pages).
const LONG = Array.from({ length: 90 }, (_, i) => `Rechenschritt${i}`).join(" ");
const S1 = [
  page("S1", 1, "Deskriptive Statistik II", "Vorlesung 3 im Wintersemester"),
  page("S1", 2, "Gliederung", "Streuungsmaße\nKorrelation\nt-Test"),
  page("S1", 3, "Varianz", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\n- Sie wird in quadrierten Einheiten angegeben.\n- Die Varianz steigt mit der Streuung der Werte."),
  page("S1", 4, "Standardabweichung", "Die Standardabweichung ist die Wurzel aus der Varianz.\nEigenschaften:\n- in den Einheiten der Variable\n- bei der Stichprobe wird durch n − 1 geteilt"),
  page("S1", 5, "Anscombe-Quartett", "Anscombe (1973) zeigte vier Datensätze mit gleichen Kennwerten.\nAlle vier haben die Korrelation r = 0,82.\nDie Streudiagramme zeigen völlig verschiedene Muster."),
  page("S1", 6, "Korrelation", "Der Korrelationskoeffizient r nach Pearson misst den linearen Zusammenhang.\nEin hoher Wert von r hängt mit einer engen Punktwolke zusammen.\nKorrelation bedeutet nicht Kausalität."),
  page("S1", 7, "Häufige Fehlschlüsse", "Mythos: Eine hohe Korrelation beweist einen kausalen Effekt."),
  page("S1", 8, "t-Test nach Welch", "Der Welch-Test wird bei ungleichen Varianzen verwendet.\nEr korrigiert die Freiheitsgrade."),
  page("S1", 9, "Kennwerte", "Tabelle der Kennwerte", { tableText: "Gruppe | M | SD\nA | 12,5 | 2,1\nB | 14,0 | 3,4" }),
  page("S1", 10, "", "", { textless: true, words: 0 }),
  page("S1", 11, "Zusammenfassung", "Merke: Die Standardabweichung ist klausurrelevant.\nDie Kennwerte allein zeigen keine Muster."),
  page("S1", 12, "Streudiagramm", "x-Achse Alter\ny-Achse Punkte\nr = 0,82", { figureHeavy: true }),
  page("S1", 13, "Beispielrechnung", LONG),
];
const S1B = [...S1, page("S1", 14, "Varianz berechnen", "Schritte:\n1. Mittelwert berechnen\n2. Abweichungen quadrieren\n3. Summe durch n teilen")];
const NAMES = nameLexicon(S1B, ["Anscombe (1973): Anscombe-Quartett"]);

console.log("verify chunks, canaries, verdicts (planVerifyTasks, makeCanaries, reduceVerify)");
{
  const vf = (id: string, pageNo: number, subject: string, relation: string, value: string, extra: Partial<VerifyFact> = {}): VerifyFact => {
    const f = { id, unitId: "k-var", sourceId: "S1", page: pageNo, type: "definition" as const, status: "anchored" as const, risk: false, framed: false, core: false,
      subject, relation, value, qualifier: "", direction: "none" as const, system: null, anchor: "", ...extra };
    return { ...f, text: extra.text ?? renderFact(f) };
  };
  const fVar = vf("f-var", 3, "Varianz", "ist", "mittlere quadrierte Abweichung vom Mittelwert");
  const fDir = vf("f-dir", 3, "Varianz", "steigt mit", "Streuung der Werte", { type: "direction", direction: "up", risk: true });
  const fSd = vf("f-sd", 4, "Standardabweichung", "ist", "Wurzel aus der Varianz", { unitId: "k-sd", core: true });
  const fCorr = vf("f-corr", 6, "hoher Wert von r", "hängt zusammen mit", "enger Punktwolke", { type: "property" });
  const fAns = vf("f-ans", 5, "Anscombe-Quartett", ":", "alle vier haben die Korrelation r = 0,82", { type: "number", unitId: "k-ans" });
  const fFig = vf("f-fig", 12, "Streudiagramm", ":", "r = 0,82", { status: "figure_pending" });
  const fMyth = vf("f-myth", 7, "hohe Korrelation", "beweist", "kausalen Effekt", { framed: true, type: "property" });
  const fWelch = vf("f-welch", 8, "Welch-Test", "korrigiert", "die Freiheitsgrade", { qualifier: "bei ungleichen Varianzen", unitId: "k-welch" });
  const others = [fVar, fSd, fAns, fWelch];
  const FLASH = { construct: "flash", verifier: "flash" } as const;
  const opts = { group: GROUP.verify, priorityClass: PRIORITY_CLASS.uploadFirst, priority: 90, canaries: false, others, pages: S1B, names: NAMES, language: "german", tiers: FLASH };
  const plan = planVerifyTasks("build:construct:0", [fVar, fDir, fSd, fCorr, fAns, fFig, fMyth, fWelch], [{ id: "x1", unitIds: ["k-var", "k-sd"], pages: [{ sourceId: "S1", page: 4 }, { sourceId: "S1", page: 3 }] }], opts);
  const claimIds = (i: number) => plan[i].input.claims.map((c) => c.factId ?? c.contrastId).sort();
  check("flash verifier: two calls — low risk on flash, high-risk/framed facts and contrasts on pro; figure facts wait for his tap",
    plan.length === 2 && plan[0].tier === "flash" && plan[1].tier === "pro" && eq(claimIds(0), ["f-corr", "f-sd", "f-var", "f-welch"]) && eq(claimIds(1), ["f-ans", "f-dir", "f-myth", "x1"]));
  // P9b decision c: both classes on pro → one class; decision b: a transcript fact on pro with its page image.
  const fImg = vf("f-img", 13, "Varianz", "ist", "Summe durch n", { anchorKind: "image", risk: true });
  const held = vf("f-held", 3, "Varianz", "ist", "Kennwert", { status: "cap_held" });
  const pro = planVerifyTasks("build:construct:0", [fVar, fDir, fSd, fImg, held], [], { ...opts, tiers: { construct: "pro", verifier: "pro" } });
  const flashImg = planVerifyTasks("build:construct:0", [fVar, fImg], [], opts);
  check("pro verifier: one class; a transcript (image) fact on pro with its page image; a held fact waits for the settle",
    pro.length === 1 && pro[0].tier === "pro" && eq(pro[0].input.claims.map((c) => c.factId).sort(), ["f-dir", "f-img", "f-sd", "f-var"])
    && eq(pro[0].input.imagePages, [{ sourceId: "S1", page: 13 }]) && flashImg.length === 2 && flashImg[1].tier === "pro"
    && eq(flashImg[1].input.imagePages, [{ sourceId: "S1", page: 13 }]) && flashImg[0].input.imagePages === undefined);
  check("keys verify:<buildKey>:<j>, group, class, priority above the builder, C-keys, units and pages", plan[0].key === "verify:build:construct:0:0" && plan[1].key === "verify:build:construct:0:1"
    && plan.every((t) => t.groupKey === GROUP.verify && t.priorityClass === PRIORITY_CLASS.uploadFirst && t.priority === 95 && t.role === "verifier")
    && eq(plan[0].input.claims.map((c) => c.key), ["C1", "C2", "C3", "C4"]) && eq(plan[1].input.unitIds.sort(), ["k-ans", "k-sd", "k-var"])
    && eq(plan[1].input.pages.map((x) => x.page), [3, 4, 5, 7]) && plan.every((t) => t.input.mode === "build" && !t.input.rerun));
  const many = Array.from({ length: 16 }, (_, i) => vf(`m${i}`, 3 + (i % 2), "Varianz", "ist", `Kennwert ${i}`));
  check("≤ 15 claims a call (13 real + 2 canaries with canaries on)", eq(planVerifyTasks("b", many, [], opts).map((t) => t.input.claims.length), [15, 1])
    && eq(planVerifyTasks("b", many, [], { ...opts, canaries: true }).map((t) => t.input.claims.filter((c) => !c.canary).length), [13, 3]));
  check("≤ 6 pages a call", planVerifyTasks("b", Array.from({ length: 7 }, (_, i) => vf(`p${i}`, i + 1, "Varianz", "ist", `Wert ${i}`)), [], opts).length === 2);
  const withCanaries = planVerifyTasks("build:construct:0", [fVar, fSd, fCorr, fWelch], [], { ...opts, canaries: true });
  const canaryClaims = withCanaries[0].input.claims.filter((c) => c.canary);
  check("canaries: 1–2 per call, hidden among the claims, deterministic per key", canaryClaims.length >= 1 && canaryClaims.length <= 2
    && eq(withCanaries, planVerifyTasks("build:construct:0", [fVar, fSd, fCorr, fWelch], [], { ...opts, canaries: true })));

  const rich = [fDir, vf("f-q", 3, "Varianz", "steigt mit", "Anzahl extremer Werte", { qualifier: "nur bei großen Stichproben" }), fAns, fCorr, fVar,
    vf("f-name", 5, "Anscombe (1973)", "zeigte", "vier Datensätze mit gleichen Kennwerten", { type: "attribution" })];
  const byType = new Map<string, string[]>();
  for (let i = 0; i < 120; i++) {
    for (const c of makeCanaries(rich, { seed: `verify:b:${i}`, others: [vf("o1", 14, "Summe", "durch", "n = 20 teilen")], pages: S1B, names: { names: new Set(["anscombe", "pearson"]), groups: [["Anscombe"], ["Pearson"]] }, language: "german" })) {
      byType.set(c.type, [...(byType.get(c.type) ?? []), c.claim]);
    }
  }
  check("every canary type is built somewhere in the rotation (never a claim equal to a real one)", ["other_page", "direction_flip", "qualifier_drop", "number_shift", "name_swap", "causal_upgrade", "negation"].every((t) => byType.has(t)),
    [...byType.keys()].join(","));
  check("direction flip, qualifier drop, number shift", (byType.get("direction_flip") ?? []).includes("Varianz sinkt mit Streuung der Werte")
    && eq(byType.get("qualifier_drop")?.[0], "Varianz steigt mit Anzahl extremer Werte") && (byType.get("number_shift") ?? []).every((c) => !c.includes("0,82") && /\d/.test(c)));
  check("name swap, causal upgrade, negation, a fact of another page", (byType.get("name_swap") ?? []).includes("Pearson (1973) zeigte vier Datensätze mit gleichen Kennwerten")
    && (byType.get("causal_upgrade") ?? []).includes("hoher Wert von r führt zu enger Punktwolke") && (byType.get("negation") ?? []).some((c) => c.includes("nicht"))
    && (byType.get("other_page") ?? []).includes("Summe durch n = 20 teilen"));
  const one = makeCanaries([vf("f-en", 3, "Variance", "is", "the mean squared deviation")], { seed: "k", others: [], pages: S1B, names: NAMES, language: "english" });
  check("a thin chunk yields only what it allows (here an English negation)", eq(one, [{ type: "negation", claim: "Variance is not the mean squared deviation", sourceId: "S1", page: 3, fromFactId: "f-en" }]));

  // P9b Must 1b: the coalesced batches after the settle.
  const spread = Array.from({ length: 20 }, (_, i) => vf(`b${i}`, 1 + Math.floor(i / 2), "Streuung", "beträgt", `${i + 2} Punkte`, { unitId: `u${i % 4}` }));
  const PRO = { construct: "pro", verifier: "pro" } as const;
  const batches = planBatchVerifyTasks("settle", spread, [], { ...opts, tiers: PRO, canaries: true });
  const real = (t: (typeof batches)[number]) => t.input.claims.filter((c) => !c.canary).length;
  check("batches by page: ≥ 6 real claims, ≤ 8 pages, ≤ 15 claims with canaries (1 per 6), keys verify:settle:<j>",
    batches.length === 2 && batches.every((t) => real(t) >= BATCH_VERIFY.minClaims && t.input.claims.length <= VERIFY_CLAIMS_PER_CALL)
    && batches.every((t) => new Set(t.input.claims.flatMap((c) => (c.factId ? [spread.find((f) => f.id === c.factId)?.page] : []))).size <= BATCH_VERIFY.pages)
    && batches.every((t) => t.input.claims.filter((c) => c.canary).length <= batchCanaries(real(t))) && batches[0].key === "verify:settle:0" && batches[1].key === "verify:settle:1"
    && eq(batches.map(real), [12, 8]) && batches[0].tier === "pro");
  const tail = planBatchVerifyTasks("settle", spread.slice(0, 17), [], { ...opts, tiers: PRO });
  const noCanaryTail = planBatchVerifyTasks("settle", spread.slice(0, 18), [], { ...opts, tiers: PRO, canaries: true });
  const pagesIn = (t: (typeof tail)[number]) => t.input.claims.flatMap((c) => (c.factId ? [spread.find((f) => f.id === c.factId)?.page ?? 0] : []));
  check("a short last batch borrows from the one before, page order kept (15 + 2 → 11 + 6; 12 + 6 with canaries); one batch when all fit",
    eq(tail.map(real), [11, 6]) && Math.max(...pagesIn(tail[0])) <= Math.min(...pagesIn(tail[1])) && eq(noCanaryTail.map(real), [12, 6])
    && eq(noCanaryTail.map((t) => t.input.claims.filter((c) => c.canary).length), [2, 1])
    && eq(planBatchVerifyTasks("settle", spread.slice(0, 7), [], { ...opts, tiers: PRO }).map(real), [7]));
  // P9b review C3: both classes on pro join in page order — a high-risk fact beside each low-risk one
  // batches like one class (4 × 15 over 30 pages), never twice through the pages.
  const pairs = Array.from({ length: 30 }, (_, i) => [false, true].map((risk) => vf(`p${i}${risk ? "h" : "l"}`, i + 1, "Streuung", "beträgt", `${i} Punkte`, { risk }))).flat();
  const merged = planBatchVerifyTasks("settle", pairs, [], { ...opts, tiers: PRO });
  const oneClass = planBatchVerifyTasks("settle", pairs.map((f) => ({ ...f, risk: false })), [], { ...opts, tiers: PRO });
  check("pro: the risk classes merge in page order — the same batches as one class, each ≤ 8 pages", eq(merged.map(real), oneClass.map(real)) && merged.length === 4
    && merged.every((t) => t.input.pages.length <= BATCH_VERIFY.pages), merged.map((t) => `${real(t)}/${t.input.pages.length}`).join(" "));
  check("batchCanaries: 1 per 6 real claims, 1–3; deterministic per key", batchCanaries(1) === 1 && batchCanaries(6) === 1 && batchCanaries(7) === 2 && batchCanaries(30) === 3
    && eq(batches, planBatchVerifyTasks("settle", spread, [], { ...opts, tiers: PRO, canaries: true })));
  const mixed = planBatchVerifyTasks("settle", [...spread.slice(0, 8), fImg, fDir], [{ id: "x9", unitIds: ["u0", "u1"], pages: [{ sourceId: "S1", page: 2 }] }], { ...opts, tiers: FLASH });
  check("flash low-risk tier: classes apart, contrasts and image facts on pro with the page images",
    mixed.length === 2 && mixed[0].tier === "flash" && mixed[1].tier === "pro" && eq(mixed[1].input.claims.map((c) => c.factId ?? c.contrastId).sort(), ["f-dir", "f-img", "x9"])
    && eq(mixed[1].input.imagePages, [{ sourceId: "S1", page: 13 }]));

  const canary = { type: "direction_flip" as const, claim: "Varianz sinkt mit Streuung der Werte", sourceId: "S1", page: 3, fromFactId: "f-dir" };
  const input: VerifierTaskInput = { tier: "flash", rerun: false, mode: "build", unitIds: ["k-var", "k-sd"], pages: [{ sourceId: "S1", page: 3 }], claims: [
    { key: "C1", factId: "f-var" }, { key: "C2", factId: "f-dir" }, { key: "C3", factId: "f-sd" }, { key: "C4", factId: "f-corr" },
    { key: "C5", contrastId: "x1" }, { key: "C6", canary }, { key: "C7", factId: "f-ans" }, { key: "C8", factId: "f-welch" },
  ] };
  const facts = new Map([fVar, fDir, fSd, fCorr, fAns, fWelch].map((f) => [f.id, f]));
  const vctx = { task: { key: "verify:build:construct:0:0", groupKey: GROUP.verify, priorityClass: 1, priority: 95 }, facts, pages: S1B, names: NAMES, retry: false, others, language: "german" };
  const verdict = (key: string, v: string, quote = "-", missing = "-", why = "-") => ({ key, verdict: v, quote, missing, why });
  const good = [
    verdict("C1", "SUPPORTED", "„Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert“"),
    verdict("C2", "SUPPORTED", "„Die Varianz sinkt mit der Streuung“"),
    verdict("C3", "PARTLY", "„Die Standardabweichung ist die Wurzel“", "Einschränkung fehlt", "nur teilweise"),
    verdict("c4", "supported", "„hängt mit einer engen Punktwolke zusammen“"),
    verdict("C5", "SUPPORTED"), verdict("C6", "UNSUPPORTED"), verdict("C8", "gestützt", "Er korrigiert die Freiheitsgrade."),
  ];
  const r = reduceVerify(input, good, vctx);
  const u = (id: string) => r.facts.find((x) => x.factId === id);
  check("SUPPORTED with its quote on the page and the slots covered → verified by the call's tier", eq(u("f-var"), { factId: "f-var", status: "verified", verifiedBy: "flash",
    verifyQuote: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert", note: null }));
  check("SUPPORTED with a quote not on the page → anchored, quote_invalid; one that leaves slot words uncovered → verified (2026-11-06: the verifier's)",
    u("f-dir")?.status === "anchored" && u("f-dir")?.note === "quote_invalid" && u("f-corr")?.status === "verified" && u("f-welch")?.status === "verified");
  check("PARTLY drops with MISSING/WHY; a Kern core fact earns its unit one repair", u("f-sd")?.status === "dropped" && u("f-sd")?.note === "partly: Einschränkung fehlt — nur teilweise"
    && eq(r.repairUnitIds, ["k-sd"]) && reduceVerify(input, good, { ...vctx, repairedUnitIds: new Set(["k-sd"]) }).repairUnitIds.length === 0);
  check("a supported derivation is teachable; the caught canary is counted; a missing verdict asks for :r1", eq(r.contrasts, [{ contrastId: "x1", teachable: true, blankFeature: false }])
    && eq(r.canaries, { direction_flip: { caught: 1, passed: 0 } }) && !r.tripped && r.rerun === null && eq(r.missingKeys, ["C7"]));
  check("in the :r1 an unanswered claim stays anchored (verify_failed)", eq(reduceVerify(input, good, { ...vctx, retry: true }).facts.find((x) => x.factId === "f-ans"),
    { factId: "f-ans", status: "anchored", verifiedBy: null, verifyQuote: null, note: "verify_failed" }) && reduceVerify(input, good, { ...vctx, retry: true }).missingKeys.length === 0);
  const trippedVerdicts = good.map((v) => (v.key === "C6" ? verdict("C6", "SUPPORTED") : v));
  const t = reduceVerify(input, trippedVerdicts, vctx);
  check("a canary called SUPPORTED voids the call's SUPPORTED verdicts; the rest stand", t.tripped && !t.facts.some((x) => x.status === "verified")
    && t.facts.find((x) => x.factId === "f-sd")?.status === "dropped" && t.contrasts.length === 0 && eq(t.canaries, { direction_flip: { caught: 0, passed: 1 } }));
  check("→ one re-run on pro with fresh canaries, same group and class", t.rerun?.key === "verify:build:construct:0:0:rerun" && t.rerun.tier === "pro" && t.rerun.input.rerun
    && t.rerun.groupKey === GROUP.verify && t.rerun.priorityClass === 1 && eq(t.rerun.input.claims.filter((c) => !c.canary).map((c) => c.factId ?? c.contrastId).sort(), ["f-corr", "f-dir", "f-var", "f-welch", "x1"])
    && t.rerun.input.claims.some((c) => c.canary));
  check("→ none of the passed canary's type or from its fact (P9d)", !!t.rerun
    && t.rerun.input.claims.every((c) => !c.canary || (c.canary.type !== "direction_flip" && c.canary.fromFactId !== "f-dir")));
  const second = reduceVerify({ ...input, rerun: true, tier: "pro" }, trippedVerdicts, vctx);
  check("a second trip: the voided claims stay anchored (verify_failed), the derivation's FEATURE blanked", second.rerun === null
    && second.facts.find((x) => x.factId === "f-var")?.note === "verify_failed" && eq(second.contrasts, [{ contrastId: "x1", teachable: false, blankFeature: true }]));
  const straddle = vf("f-str", 3, "Standardabweichung", "ist", "Wurzel aus der Varianz", { straddle: true });
  const sInput: VerifierTaskInput = { ...input, claims: [{ key: "C1", factId: "f-str" }] };
  const sv = [verdict("C1", "SUPPORTED", "Die Standardabweichung ist die Wurzel aus der Varianz.")];
  check("±1 page only on a straddle", reduceVerify(sInput, sv, { ...vctx, facts: new Map([["f-str", straddle]]) }).facts[0].status === "verified"
    && reduceVerify(sInput, sv, { ...vctx, facts: new Map([["f-str", { ...straddle, straddle: false }]]) }).facts[0].note === "quote_invalid");
  check("verdict words tolerant, unreadable → null", verdictOf("Supported") === "SUPPORTED" && verdictOf("UNSUPPORTED") === "UNSUPPORTED" && verdictOf("teilweise") === "PARTLY"
    && verdictOf("Contradicted") === "CONTRADICTED" && verdictOf("vielleicht") === null);
  check("unit completion helpers", unitBuildState([{ teachable: false }, { teachable: true }]) === "built" && unitBuildState([]) === "empty"
    && eq(unitsNamedBy(plan[1].input), plan[1].input.unitIds) && unitsNamedBy({}).length === 0);

  // P4 review C03: a quote is the page's words — a minimal pair of the page is no quote of it.
  const PV = [page("P", 1, "Versuchsplanung", "Versuchsplanung\n- Unabhängige Variable: wird vom Versuchsleiter systematisch manipuliert\n- Die Korrelation beträgt r = -.30"),
    page("P", 2, "Kennwerte", "Tabelle der Kennwerte", { tableText: "Gruppe | M | SD\nA | 12,5 | 2,1\nB | 14,0 | 3,4" })];
  const av = vf("f-av", 1, "Abhängige Variable", ":", "wird vom Versuchsleiter systematisch manipuliert", { sourceId: "P", core: true });
  const r30 = vf("f-r", 1, "Korrelation", "beträgt", "r = .30", { sourceId: "P", type: "number" });
  const tab = vf("f-tab", 2, "A", ":", "12,5", { sourceId: "P", type: "number", risk: true, note: "table_unconfirmed" });
  const pctx = { ...vctx, pages: PV, facts: new Map([av, r30, tab].map((x) => [x.id, x])) };
  const claims = (...ids: string[]): VerifierTaskInput => ({ ...input, pages: [{ sourceId: "P", page: 1 }], claims: ids.map((id, i) => ({ key: `C${i + 1}`, factId: id })) });
  const echo = reduceVerify(claims("f-av", "f-r"), [verdict("C1", "SUPPORTED", "„Abhängige Variable: wird vom Versuchsleiter systematisch manipuliert“"),
    verdict("C2", "SUPPORTED", "Die Korrelation beträgt r = .30")], pctx);
  check("SUPPORTED with a minimal pair or a lost minus sign as its quote: not on the page → anchored, quote_invalid",
    eq(echo.facts.map((x) => `${x.factId}:${x.status}:${x.note}`), ["f-av:anchored:quote_invalid", "f-r:anchored:quote_invalid"]));
  // A flat table read still unconfirmed goes to the figure path; confirmed in one row it is verified.
  const rowQuote = reduceVerify(claims("f-tab"), [verdict("C1", "SUPPORTED", "A | 12,5 | 2,1")], pctx).facts[0];
  const flatQuote = reduceVerify(claims("f-tab"), [verdict("C1", "SUPPORTED", "12,5 2,1 14,0")], pctx).facts[0];
  const unanswered = reduceVerify(claims("f-tab"), [], { ...pctx, retry: true }).facts[0];
  check("table_unconfirmed: a quote in ONE row verifies it; a flat quote or no verdict in the :r1 → figure_pending",
    rowQuote.status === "verified" && flatQuote.status === "figure_pending" && flatQuote.note === "table_unconfirmed"
    && unanswered.status === "figure_pending" && unanswered.note === "table_unconfirmed");
}

// P9d (live-run Must 2, Should 3): canaries false by construction; a widened quote checked on the anchor.
{
  const PC = [
    page("C", 1, "Lagemaße", "Median: bevorzugtes Lagemaß bei schiefen Verteilungen\nDer Mittelwert ist nicht robust gegenüber Ausreißern.\nDer Median ist robust gegenüber Ausreißern."),
    page("C", 2, "Schiefe Verteilungen", "Bei schiefen Verteilungen ist der Median das bevorzugte Lagemaß."),
  ];
  const cf = (id: string, pageNo: number, subject: string, value: string, qualifier = "", relation = ":", anchor = ""): VerifyFact => {
    const f = { id, unitId: "k", sourceId: "C", page: pageNo, type: "property" as const, status: "anchored" as const, risk: false, framed: false, core: false,
      subject, relation, value, qualifier, direction: "none" as const, system: null, anchor };
    return { ...f, text: renderFact(f) };
  };
  const opts = { seed: "q", others: [], pages: PC, names: NAMES, language: "german", count: CANARY_TYPES.length };
  const drop = (f: VerifyFact) => makeCanaries([f], opts).find((c) => c.type === "qualifier_drop")?.claim ?? null;
  const q = (qualifier: string) => drop(cf("f-q", 3, "t-Test", "exakt", qualifier, "ist"));
  const kept = ["zur Vermeidung von Verzerrung", "durch Division durch n", "nach der Erhebung", "z. B. bei Welch", "auch bei kleinen Stichproben", "Männer"].map(q);
  check("no qualifier_drop for a purpose, cause, time, example, addition, bare group",
    kept.every((c) => c === null) && drop(cf("f-s", 3, "Stichprobenvarianz", "Division durch n − 1", "zur Vermeidung von Verzerrung")) === null, JSON.stringify(kept));
  const restr = ["nur bei Normalverteilung", "bei ungleichen Varianzen", "wenn n > 30", "unter der Nullhypothese", "außer bei Ausreißern", "ab n = 30", "mindestens 30 Fälle", "only for large samples"].map(q);
  check("„nur bei Normalverteilung“, every restrictive lead → qualifier_drop", restr.every((c) => c === "t-Test ist exakt"), JSON.stringify(restr));
  check("only restrictive parts go; one the claim still carries is no drop", q("bei großen Stichproben; nach der Erhebung") === "t-Test ist exakt (nach der Erhebung)"
    && drop(cf("f-c", 3, "Varianz bei großen Stichproben", "stabil", "bei großen Stichproben")) === null);
  check("a claim verbatim on its page is no canary; reworded there it is one",
    drop(cf("f-v1", 1, "Median", "bevorzugtes Lagemaß", "bei schiefen Verteilungen")) === null && drop(cf("f-v2", 2, "Median", "bevorzugtes Lagemaß", "bei schiefen Verteilungen")) === "Median: bevorzugtes Lagemaß");
  const pair = [cf("f-a", 3, "t-Test", "exakt", "nur bei Normalverteilung", "ist"), cf("f-b", 3, "Streuung der Mittelwerte", "Stichprobengröße", "", "hängt zusammen mit")];
  const free = makeCanaries(pair, opts), held = makeCanaries(pair, { ...opts, exclude: { types: ["qualifier_drop"], factIds: ["f-b"] } });
  check("exclude: no excluded type, no excluded fact", free.some((c) => c.type === "qualifier_drop") && free.some((c) => c.fromFactId === "f-b")
    && held.length > 0 && held.every((c) => c.type !== "qualifier_drop" && c.fromFactId !== "f-b"), JSON.stringify(held));

  const med = cf("f-med", 1, "Median", "robust gegenüber Ausreißern", "", "ist", "Der Median ist robust gegenüber Ausreißern.");
  const mean = cf("f-mean", 1, "Mittelwert", "robust gegenüber Ausreißern", "", "ist", "Der Mittelwert ist nicht robust gegenüber Ausreißern.");
  const one = (id: string, quote: string) => reduceVerify({ tier: "pro", rerun: false, mode: "build", unitIds: [], pages: [], claims: [{ key: "C1", factId: id }] }, [{ key: "C1", verdict: "SUPPORTED", quote, missing: "-", why: "-" }],
    { task: { key: "v", groupKey: null, priorityClass: 1, priority: 0 }, facts: new Map([med, mean].map((x) => [x.id, x])), pages: PC, names: NAMES, retry: false, others: [], language: "german" }).facts[0];
  const wide = "Der Mittelwert ist nicht robust gegenüber Ausreißern. Der Median ist robust gegenüber Ausreißern.";
  check("a widened quote holding the anchor → slots on the anchor (verified); a slot the anchor lacks, or no anchor → quote_invalid",
    one("f-med", wide).status === "verified" && one("f-med", wide).verifyQuote === wide && one("f-mean", wide).note === "quote_invalid"
    && one("f-med", "Der Mittelwert ist nicht robust gegenüber Ausreißern.").note === "quote_invalid");
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (verify).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (verify).");
