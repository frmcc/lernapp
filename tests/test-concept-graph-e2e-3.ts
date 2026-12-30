// @suite conceptgraphdb
// P15 review DS-05 (+ DS-02 end to end): the phase's reversibility case on a throwaway SQLite (tests/team-upload-harness.ts ›
// openWorld; no model call, no migration) — a ladder history (tracked and untracked concepts, open and graded questions, a
// v1 deck), the flip to team, adoption (P11) and a rebuild (Nachbauen), P11's legacy SAME_AS merged with a LADDER SOURCE
// (B into A) and an adopted Stufe-4 Kern carried onto an untracked ladder target (E into C, its core row with it), a
// repeat, the next team read, then the flip back: the ladder deck and library byte-identical to before the flip, every
// ladder column and v1 row untouched. Statistics only („Statistik I“).
// SECTIONS (grep "  // §"): §1 the ladder history · §2 the flip, adoption, rebuild · §3 the merges · §4 the flip back
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 2000)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? Number(v) : v));

async function main() {
  const W = await openWorld("concept-graph-e2e-3");
  const { prisma } = W;
  try {
    const [{ fetchConceptDeck, fetchConceptLibrary }, { commitCardRevision }, S, { applyMerge }, { berlinDateOfDay }, { dayOfIso }] = await Promise.all([
      import("../src/lib/concepts/concept-queries"), import("../src/lib/concepts/concept-fact-store"), import("../src/lib/concepts/concept-merge-store"),
      import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-days"), import("../src/lib/concepts/concept-calendar")]);
    const MON = dayOfIso("2026-09-14"), SUBJ = "Statistik I";
    const at = (day: number, h = 10) => new Date(berlinDateOfDay(day).getTime() + h * 3_600_000);
    const NOW = at(MON, 9);
    const tables = ((await prisma.$queryRawUnsafe(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_prisma%' AND name NOT LIKE 'sqlite_%' ORDER BY name`)) as { name: string }[]).map((t) => t.name);
    const dumpAll = async () => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, js(await prisma.$queryRawUnsafe(`SELECT * FROM "${t}" ORDER BY rowid`))] as const)));
    const changed = (a: Record<string, string>, b: Record<string, string>) => tables.filter((t) => a[t] !== b[t]);

    // §1 the ladder history
    console.log("§1 the ladder history");
    const u = (await prisma.user.create({ data: { email: "e2e3@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId: u, currentSemester: 1, modulePresets: "[]", language: "german", conceptEngine: "ladder", conceptsOverride: true } });
    await prisma.sRSItem.create({ data: { userId: u, subjectMain: SUBJ, subjectSub: "Lagemaße", currentLevel: 2, nextReviewDate: at(MON + 5) } });
    await prisma.reviewLog.create({ data: { userId: u, subjectMain: SUBJ, subjectSub: "Lagemaße", level: 1, passed: true, completedAt: at(MON - 10) } });
    await prisma.exam.create({ data: { userId: u, semester: 1, subjectMain: SUBJ, date: at(MON + 90) } });
    const lec = (title: string, day: number, up: string) => prisma.conceptLecture.create({ data: { userId: u, uploadId: up, semester: 1, subjectMain: SUBJ, title, status: "ready", createdAt: at(day) } });
    const L1 = await lec("Streuungsmaße", MON - 40, "up-1"), L2 = await lec("Streuung und Stichprobe", MON - 20, "up-2");
    const card = (d: string) => js({ v: 1, definition: d, evidence: ["Folie 3"], plans: ["-", "-", "-", "-", "-"] });
    const mk = (l: { id: string; createdAt: Date }, handle: string, name: string, extra: Record<string, unknown>) => prisma.concept.create({ data: {
      userId: u, lectureId: l.id, semester: 1, subjectMain: SUBJ, handle, name, rank: "A", kind: "Definition", card: card(`${name}: ein Streuungsmaß.`), createdAt: l.createdAt, ...extra } });
    // A (VL 1) and B (VL 2, a repeat of A) tracked with history; C untracked; E a tracked Stufe-4 repeat of C
    const A = await mk(L1, "K1", "Standardabweichung", { tracked: true, trackedReason: "rank", level: 3, ladderDueDate: at(MON + 2, 4), nextReviewDate: at(MON + 1, 4), lastGradedAt: at(MON - 5),
      lastMastery: 80, lastOutcome: "up", version: 4 });
    const C = await mk(L1, "K2", "Varianz", { rank: "B", tracked: false, version: 1 });
    const B = await mk(L2, "K1", "Standardabweichung", { tracked: true, trackedReason: "rank", level: 2, sameAsId: A.id, ladderDueDate: at(MON, 4), nextReviewDate: at(MON, 4), lastGradedAt: at(MON - 4), version: 3 });
    const E = await mk(L2, "K2", "Varianz", { tracked: true, trackedReason: "user", rank: "B", level: 4, sameAsId: C.id, ladderDueDate: at(MON + 50, 4), nextReviewDate: at(MON + 50, 4),
      lastGradedAt: at(MON - 10), version: 2 });
    const q = (c: { id: string; lectureId: string }, cycle: number, status: string, level: number, extra: Record<string, unknown> = {}) => prisma.conceptQuestion.create({ data: {
      userId: u, conceptId: c.id, lectureId: c.lectureId, cycle, level, text: `Erkläre die Streuung (Zyklus ${cycle}).`, expected: js(["Wurzel aus der Varianz"]), status, ...extra } });
    await q(A, 1, "graded", 2, { answerText: "Wurzel der Varianz", mastery: 80, gradedAt: at(MON - 5) });
    await q(A, 2, "open", 3); await q(B, 1, "open", 2); await q(E, 1, "open", 1);
    await prisma.concept.update({ where: { id: A.id }, data: { cycle: 2 } });
    const COLS = ("tracked trackedReason level phase maintenance lapseCount lapseStreak cycle cycleSize ladderDueDate nextReviewDate examKey examConsolidateDay examRefreshDay "
      + "examConsolidatedAt examRefreshedAt lastMastery lastOutcome lastGradedAt lastGapNote nextFocus rideScores writeFailCount lastWriteFailAt version card rank kind sameAsId name handle lectureId").split(" ");
    const ladderOf = async () => js((await prisma.concept.findMany({ where: { userId: u }, orderBy: { id: "asc" } })).map((c) => COLS.map((k) => (c as Record<string, unknown>)[k])));
    const v1Of = async () => js([await prisma.conceptQuestion.findMany({ where: { userId: u }, orderBy: { id: "asc" } }), await prisma.sRSItem.findMany({ where: { userId: u } }),
      await prisma.reviewLog.findMany({ where: { userId: u } }), await prisma.exam.findMany({ where: { userId: u } })]);
    const deck0 = js(await fetchConceptDeck(u, NOW, "ladder")), lib0 = js(await fetchConceptLibrary(u, NOW));
    const s0 = await dumpAll();
    check("a ladder deck read twice: identical, the database unchanged", js(await fetchConceptDeck(u, NOW, "ladder")) === deck0 && !changed(s0, await dumpAll()).length);
    const ladder0 = await ladderOf(), v10 = await v1Of();

    // §2 the flip, adoption (P11: the old repeats proposed as SAME_AS), a rebuild of all four
    console.log("§2 the flip, adoption, rebuild");
    await prisma.appConfig.update({ where: { userId: u }, data: { conceptEngine: "team" } });
    await fetchConceptDeck(u, NOW);
    const edges0 = await prisma.conceptEdge.findMany({ where: { userId: u } });
    check("P11 proposed B→A and E→C", edges0.length === 2 && edges0.every((e) => e.status === "proposed" && e.type === "SAME_AS"));
    const code = (await prisma.concept.findUniqueOrThrow({ where: { id: A.id } })).moduleCode;
    const FACTS: Record<string, [string, string, string, string][]> = {
      [A.id]: [["definition", "definition", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz."],
        ["property", "properties", "dieselbe Einheit wie die Messwerte", "Die Standardabweichung hat dieselbe Einheit wie die Messwerte."]],
      [B.id]: [["definition", "definition", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz."],
        ["number", "properties", "68 %", "Bei Normalverteilung liegen etwa 68 % der Werte im Bereich Mittelwert ± 1 s."]],
      [C.id]: [["definition", "definition", "die mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."]],
      [E.id]: [["definition", "definition", "die mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."],
        ["formula", "properties", "s² = Σ(x − x̄)² / (n − 1)", "Die Stichprobenvarianz ist s² = Σ(x − x̄)² / (n − 1)."]],
    };
    let seq = 0;
    for (const c of [A, B, C, E]) {
      const kind = (await prisma.concept.findUniqueOrThrow({ where: { id: c.id } })).cardKind ?? "Definition";
      await prisma.concept.updateMany({ where: { id: c.id, userId: u, lane: "ladder" }, data: { cardKind: kind, tier: "T1", pageFrom: 2, pageTo: 4, buildState: "pending" } });
      for (const [i, [type, facet, value, text]] of FACTS[c.id].entries()) {
        await prisma.conceptFact.create({ data: { userId: u, conceptId: c.id, lectureId: c.lectureId, moduleCode: code, handle: `F${i + 1}`, ordinal: ++seq, type, facet, tier: "T1",
          subject: c.name, relation: "ist", value, text, anchor: text, page: i + 2, status: "verified", verifiedBy: "pro" } });
      }
      await commitCardRevision(u, c.id, "backfill", null, NOW);
    }
    const ladder1 = await ladderOf();
    check("adoption and rebuild: every ladder column and v1 row as the ladder had them", ladder1 === ladder0 && (await v1Of()) === v10);

    // §3 the merges: a ladder SOURCE (B into A); E's Kern and core row onto untracked C (DS-02)
    console.log("§3 the merges");
    const eBA = edges0.find((e) => e.fromId === B.id || e.toId === B.id), eEC = edges0.find((e) => e.fromId === E.id || e.toId === E.id);
    if (!eBA || !eEC) throw new Error("no legacy proposals");
    check("both offerable once rebuilt", js([...(await S.mergeWaitingOf(u, [eBA, eEC])).values()]) === js([null, null]));
    const coreE = await prisma.conceptMemory.findFirst({ where: { userId: u, unitKind: "core", unitId: E.id } });
    const before = await dumpAll();
    for (const e of [eBA, eEC]) {
      const acc = await S.acceptMerge(u, e.id, at(MON, 10));
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, periodKey: `merge:${e.id}:1` } });
      const out = await applyMerge(u, run.input, [], { taskId: `t-${e.id}`, now: at(MON, 11) });
      check(`merge ${e.id === eBA.id ? "B into A (a ladder source)" : "E into C"}: accepted and applied`, acc.status === "accepted" && out.status === "applied", out);
    }
    const after = await dumpAll();
    // ConceptItem: the twins' targets and lecture follow the merge (P15 review r2 DS-01; concept and question kept)
    check("the merges wrote team tables only", changed(before, after).every((t) => ["Concept", "ConceptCardRevision", "ConceptEdge", "ConceptFact", "ConceptItem", "ConceptMemory", "ConceptRun", "ConceptTask"].includes(t)),
      changed(before, after));
    const twinsE = await prisma.conceptItem.findMany({ where: { userId: u, legacyQuestionId: { not: null }, conceptId: E.id } });
    check("E's twin keeps its concept and question, its core is C's now (his twin answers stay the core's history)", twinsE.length === 1
      && twinsE.every((t) => JSON.parse(t.targets).cores.join() === C.id && t.lectureId === C.lectureId && t.legacyQuestionId !== null), twinsE.map((t) => t.targets));
    const coreC = await prisma.conceptMemory.findFirst({ where: { userId: u, unitKind: "core", unitId: C.id } }), c1 = await prisma.concept.findUniqueOrThrow({ where: { id: C.id } });
    check("E's Kern on C, E's Stufe-4 core row with it (phase, stability, reps, both instants)", c1.kern && c1.tracked === false && !!coreE && !!coreC && !coreC.muted
      && ["phase", "stability", "reps", "ladderDueDate", "nextReviewDate", "lastReviewAt"].every((k) => js((coreC as Record<string, unknown>)[k]) === js((coreE as Record<string, unknown>)[k])),
      { E: coreE, C: coreC });
    check("ladder columns (card, version included) and v1 rows untouched by the merges", (await ladderOf()) === ladder1 && (await v1Of()) === v10);
    const again = await applyMerge(u, (await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, periodKey: `merge:${eBA.id}:1` } })).input, [], { taskId: "t-again", now: at(MON, 12) });
    check("a repeat apply writes nothing", again.status === "already" && !changed(after, await dumpAll()).length);

    // §4 the next team read (heals), then the flip back
    console.log("§4 the flip back");
    await fetchConceptDeck(u, at(MON, 13));
    const twins = await prisma.conceptItem.findMany({ where: { userId: u, legacyQuestionId: { not: null }, conceptId: B.id }, select: { status: true } });
    check("B's twin retired on the next team read (B is merged)", twins.every((t) => t.status === "retired"));
    check("still: every ladder column and v1 row untouched", (await ladderOf()) === ladder0 && (await v1Of()) === v10);
    await prisma.appConfig.update({ where: { userId: u }, data: { conceptEngine: "ladder" } });
    check("flip back: the ladder library byte-identical to the one before the flip", js(await fetchConceptLibrary(u, NOW)) === lib0);
    check("flip back: the ladder deck byte-identical to the one before the flip", js(await fetchConceptDeck(u, NOW, "ladder")) === deck0);
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-e2e-3): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
