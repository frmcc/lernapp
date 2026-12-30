// @suite conceptgraphdb
// P15 slot M, part 2 — `concept-merge-apply.ts › applyMerge` on a throwaway SQLite (tests/team-upload-harness.ts ›
// openWorld; no model call), hand-built ReviserReply + keyMap. Part 1: tests/test-concept-graph-db.ts. Statistics only.
// SECTIONS (grep "  // §"): §1 world · §2 facts, sets · §3 rows, Kern · §4 items, mocks · §5 partners, edges · §6 revision,
// ladder, repeat · §7 counter-cases · §8 procedure folded · §9 Kern onto Kern, procedure moved
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const KEPT = ["ladderDueDate", "nextReviewDate", "examId", "windowDay", "lectureId", "moduleCode", "stage", "phase", "reps"] as const;
const LADDER = ["tracked", "trackedReason", "level", "phase", "maintenance", "lapseCount", "lapseStreak", "cycle", "cycleSize", "ladderDueDate", "nextReviewDate",
  "examKey", "examConsolidateDay", "examRefreshDay", "sameAsId", "rank", "card"] as const;

async function main() {
  const W = await openWorld("concept-graph-db-6");
  const { prisma } = W;
  try {
    const [S, { applyMerge }, { pairKeyOf }, { keepConflictFact }, { ensureLegacyTwins }, { berlinDateOfDay }, { dayOfIso }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-memory-store"),
      import("../src/lib/concepts/concept-tracking"), import("../src/lib/concepts/concept-adopt"), import("../src/lib/concepts/concept-days"), import("../src/lib/concepts/concept-calendar")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const D = dayOfIso("2026-10-06"), date = (d: number) => berlinDateOfDay(d), NOW = new Date();
    let seq = 0;
    const lecture = (u: string, title: string, d: number, extra: object = {}) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...MOD, title, lane: "team", buildState: "ready", createdAt: date(D - 40 + d), ...extra } });
    const concept = (u: string, lectureId: string, name: string, extra: object = {}) => prisma.concept.create({
      data: { userId: u, lectureId, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built", ...extra },
    });
    const fact = (u: string, c: { id: string; lectureId: string }, type: string, facet: string, value: string, text: string, extra: object = {}) => prisma.conceptFact.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type, facet, subject: "Stichprobe", value, text, anchor: text, page: seq % 9 + 1, status: "verified", match: "exact", ...extra },
    });
    const row = (u: string, c: { id: string; lectureId: string }, unitKind: string, unitId: string, extra: object = {}) => prisma.conceptMemory.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, ...MOD, unitKind, unitId, tier: "T1", phase: "review", reps: 2, stability: 6, ladderDueDate: date(D + 9), nextReviewDate: date(D + 8), ...extra },
    });
    const targets = (t: object) => js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...t });
    const item = (u: string, c: { id: string; lectureId: string } | null, family: string, t: object, extra: object = {}) => prisma.conceptItem.create({
      data: { userId: u, ...MOD, lectureId: c?.lectureId ?? null, conceptId: c?.id ?? null, family, lane: family === "deep" ? "depth" : "quick", text: "Wie hängen Varianz und Standardabweichung zusammen?",
        secret: js({ family }), targets: targets(t), status: "live", dedupeKey: `k${++seq}`, ...extra },
    });
    const attempt = (u: string, itemId: string, day: number, extra: object = {}) => prisma.conceptAttempt.create({
      data: { userId: u, itemId, clientAttemptId: `ca-${++seq}`, studyDay: day, submittedAt: new Date(date(day).getTime() + 36e6), signalSentAt: date(day + 1), status: "graded", verdict: "correct", ...extra },
    });
    const edge = (u: string, fromId: string, toId: string, type: string, status: string, extra: object = {}) =>
      prisma.conceptEdge.create({ data: { userId: u, fromId, toId, type, basis: "reasoning", origin: "linker", status, fromModule: MOD.moduleCode, toModule: MOD.moduleCode, ...extra } });
    const memOf = (unitKind: string, unitId: string) => prisma.conceptMemory.findFirst({ where: { unitKind, unitId } });
    const factOf = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id } });
    const itemOf = (id: string) => prisma.conceptItem.findUniqueOrThrow({ where: { id } });
    const conceptOf = (id: string) => prisma.concept.findUniqueOrThrow({ where: { id } }), mockOf = (id: string) => prisma.conceptMock.findUniqueOrThrow({ where: { id } });
    const procOf = (id: string) => prisma.conceptProcedure.findUniqueOrThrow({ where: { id } });
    const mock = (u: string, examId: string, status: string, slots: object[], extra: object = {}) =>
      prisma.conceptMock.create({ data: { userId: u, ...MOD, examId, status, durationMin: 30, blueprint: js({ durationMin: 30, slots }), ...extra } });
    const ladderOf = async (id: string) => { const c = await conceptOf(id); return js(LADDER.map((k) => c[k])); };
    const reply = (refine: [string, string][], conflict: [string, string][]) => ({
      refine: refine.map(([newKey, oldKey]) => ({ newKey, oldKey, note: "genauer" })), conflict: conflict.map(([newKey, oldKey]) => ({ newKey, oldKey, note: "n − 1?" })), distinct: [],
    });

    // §1 the world: a rebuilt, adopted ladder „Standardabweichung“ of VL 2 (no Kern) and the team unit of VL 5 (Kern)
    const u = await W.mkUser();
    const l2 = await lecture(u, "VL 2 Streuungsmaße", 2, { lane: "ladder", buildState: "legacy" }), l5 = await lecture(u, "VL 5 Streuung und Stichprobe", 5);
    const V = await concept(u, l2.id, "Varianz", { kern: true, depth: 2, depthRoute: "contrast_pair" });
    const T = await concept(u, l2.id, "Standardabweichung", {
      lane: "ladder", card: js({ v: 1, definition: "Wurzel aus der Varianz", plans: ["-"] }), tracked: true, trackedReason: "rank", level: 3, ladderDueDate: date(D + 4), nextReviewDate: date(D + 3),
      examKey: "1|Statistik I@2027-02-10", dialsAdoptedAt: date(D - 20), version: 7,
    });
    const Sx = await concept(u, l5.id, "Standardabweichung", {
      kern: true, kernLocked: true, depth: 2, depthPasses: 1, depthLastPassAt: date(D - 2), depthLastDeepAt: date(D - 2), depthRoute: "contrast_pair", depthRoutePartnerId: V.id,
      depthRouteAt: date(D - 2), depthLastForm: "contrast", tracked: false,
    });
    await prisma.concept.update({ where: { id: V.id }, data: { depthRoutePartnerId: Sx.id } });
    const t1 = await fact(u, T, "definition", "definition", "Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.");
    const t3 = await fact(u, T, "property", "conditions", "n − 1", "Die Stichproben-Standardabweichung teilt durch n − 1.");
    const t4 = await fact(u, T, "example", "example", "2", "Für die Werte 2, 4 und 6 beträgt die Standardabweichung 2.");
    const s1 = await fact(u, Sx, "definition", "definition", "Wurzel aus der Varianz", "Standardabweichung = Wurzel aus der Varianz");
    const s2 = await fact(u, Sx, "property", "measured_by", "Abweichungen vom Mittelwert", "Sie wird aus den Abweichungen vom Mittelwert berechnet.");
    const s3 = await fact(u, Sx, "property", "conditions", "n − 1, erwartungstreu", "Mit n − 1 im Nenner schätzt sie die Streuung der Population erwartungstreu.");
    const s4 = await fact(u, Sx, "example", "example", "1,63", "Für die Werte 2, 4 und 6 beträgt die Standardabweichung 1,63.");
    const s5 = await fact(u, Sx, "property", "measured_by", "Ausreißer", "Sie reagiert stark auf Ausreißer.", { status: "anchored", match: "fuzzy" });
    const s6 = await fact(u, Sx, "property", "measured_by", "robust", "Sie ist robust.", { status: "dropped" });
    const set = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: Sx.id, lectureId: l5.id, handle: "S1", name: "Eigenschaften", size: 2, status: "complete" } });
    const gone = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: Sx.id, lectureId: l5.id, handle: "S2", name: "Verworfen", size: 1, status: "dropped" } });
    const m1 = await fact(u, Sx, "property", "properties", "nicht negativ", "Sie ist nie negativ.", { setId: set.id, setPos: 1 });
    const m2 = await fact(u, Sx, "property", "properties", "null", "Bei konstanten Werten ist sie null.", { setId: set.id, setPos: 2 });
    const m3 = await fact(u, Sx, "property", "properties", "negativ", "Sie kann negativ sein.", { setId: gone.id, setPos: 1 });
    const vf = await fact(u, V, "definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.");
    // memory rows: the refined old fact has a history, the new one none; the source's Kern core was reviewed
    const r1 = await row(u, T, "fact", t1.id, { pairKey: pairKeyOf(Sx.id, T.id) }), r3 = await row(u, T, "fact", t3.id, { lastReviewAt: date(D - 3) });
    const rs1 = await row(u, Sx, "fact", s1.id);
    await row(u, Sx, "fact", s2.id, { examId: "exam-1", windowDay: date(D + 20) });
    const rs3 = await row(u, Sx, "fact", s3.id, { phase: "new", reps: 0, ladderDueDate: date(D + 2), nextReviewDate: date(D + 2) });
    await row(u, Sx, "set", set.id);
    const rcore = await row(u, Sx, "core", Sx.id, { lastReviewAt: date(D - 2) });
    const rv = await row(u, V, "core", V.id, { pairKey: pairKeyOf(V.id, Sx.id) });
    // items and attempts
    const i1 = await item(u, Sx, "deep", { cores: [Sx.id], primary: { kind: "core", id: Sx.id } }, { depth: 2 });
    await attempt(u, i1.id, D - 2, { verdict: "pass", recall: 2, grader: "deep", climbContext: "spaced" });
    const i2 = await item(u, Sx, "reverse_cue", { facts: [s1.id], primary: { kind: "fact", id: s1.id } });
    const i3 = await item(u, T, "reverse_cue", { facts: [t3.id], primary: { kind: "fact", id: t3.id } });
    await attempt(u, i3.id, D - 3);
    const twin = await item(u, Sx, "deep", { cores: [Sx.id], primary: { kind: "core", id: Sx.id } }, { legacyQuestionId: "q-legacy-1", gradingMode: "legacy" });
    const i5 = await item(u, null, "integration", { cores: [Sx.id, V.id], edges: [] }, { lectureId: null, lane: "integration" });
    const i6 = await item(u, Sx, "reverse_cue", { facts: [s2.id], primary: { kind: "fact", id: s2.id } });
    const i7 = await item(u, Sx, "deep", { facts: [s1.id], cores: [Sx.id], primary: { kind: "core", id: Sx.id } });
    const i8 = await item(u, Sx, "deep", { facts: [s1.id], cores: [Sx.id], primary: { kind: "core", id: Sx.id } }, { holdout: true, status: "holdout" });
    const slot = (unitKind: string, unitId: string, itemId: string | null) => ({ format: "open_short", points: 4, unitKind, unitId, itemId, fresh: false });
    const ready = await mock(u, "exam-1", "ready", [slot("core", Sx.id, i7.id), slot("fact", s2.id, null)]);
    const running = await mock(u, "exam-2", "running", [slot("core", Sx.id, i8.id)], { itemIds: js([i8.id]) });
    // edges: the proposal, a contrast to „Varianz“, a clash the source's side wins, a self-edge to be, a clash the target's side wins
    const e = await edge(u, Sx.id, T.id, "SAME_AS", "proposed");
    const [lo, hi] = [Sx.id, V.id].sort();
    const eConf = await edge(u, lo, hi, "CONFUSED_WITH", "active", { origin: "builder", basis: "builder" });
    const eDep = await edge(u, Sx.id, V.id, "DEPENDS_ON", "active"), eDepT = await edge(u, T.id, V.id, "DEPENDS_ON", "proposed");
    const eSelf = await edge(u, Sx.id, T.id, "RIVAL_OF", "active");
    const eExp = await edge(u, V.id, Sx.id, "EXPLAINS", "proposed"), eExpT = await edge(u, V.id, T.id, "EXPLAINS", "rejected");
    // another user's look-alike, never touched
    const o = await W.mkUser(), ol = await lecture(o, "VL 5 Streuung", 5), oc = await concept(o, ol.id, "Standardabweichung");
    const of = await fact(o, oc, "definition", "definition", "Wurzel aus der Varianz", "Standardabweichung = Wurzel aus der Varianz");
    const before = { T: await ladderOf(T.id), S: await ladderOf(Sx.id), rs2: await memOf("fact", s2.id), i8: await itemOf(i8.id), running: js(running), vf: js(vf), of: js(of) };

    const acc = await S.acceptMerge(u, e.id, NOW);
    const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge" } });
    const input = JSON.parse(run.input);
    check("world: accepted, one part of the teachable facts", acc.status === "accepted"
      && eq(input.parts.map((p: string[]) => p.length), [4]) && !input.parts[0].includes(s5.id) && eq(input.targetFactIds.length, 3), input);
    const keyMap = { E1: t1.id, E3: t3.id, E4: t4.id, F1: s1.id, F2: s2.id, F3: s3.id, F4: s4.id };
    const out = await applyMerge(u, input, [{ part: 1, reply: reply([["F3", "E3"]], [["F4", "E4"]]), keyMap }], { taskId: "task-merge", now: NOW });
    check("apply: applied, each decision once, a set, the Kern carried", out.status === "applied" && out.targetId === T.id && out.sourceId === Sx.id && out.added === 2
      && out.duplicates === 1 && out.refined === 1 && out.conflicts === 1 && out.sets === 1 && out.kern && out.rev === 2, out);

    // §2 facts and sets
    const [f1, f2, f3, f4, f5, f6, o3, o4] = await Promise.all([s1, s2, s3, s4, s5, s6, t3, t4].map((f) => factOf(f.id)));
    const tHandles = (await prisma.conceptFact.findMany({ where: { conceptId: T.id } })).map((f) => f.handle);
    check("facts: an add moves (free F-handle, revFrom n + 1; lecture, module kept)", f2.conceptId === T.id && f2.revFrom === 2 && f2.lectureId === l5.id
      && f2.moduleCode === MOD.moduleCode && f2.version === s2.version + 1 && new Set(tHandles).size === tHandles.length && f2.handle !== s2.handle);
    check("facts: a code duplicate stays, `duplicate` naming its original", f1.conceptId === Sx.id && f1.status === "duplicate" && f1.dupOfId === t1.id);
    check("facts: a refinement moves naming the old one, which retires (revTo = the old card)", f3.conceptId === T.id && f3.refinesId === t3.id && f3.status === "verified"
      && o3.status === "retired" && o3.revTo === 1);
    check("facts: a conflict — both sides conflicted, each naming the other", f4.conceptId === T.id && f4.status === "conflicted" && f4.note === `conflict_of:${t4.id}`
      && o4.status === "conflicted" && o4.note === `conflict_of:${s4.id}`);
    check("facts: an uncompared non-member moves as added; a dropped one stays", f5.conceptId === T.id && f5.status === "anchored" && f5.revFrom === 2 && f6.conceptId === Sx.id);
    const setOf = (id: string) => prisma.conceptFactSet.findUniqueOrThrow({ where: { id } });
    const [sm1, sm2, sm3, sset, sgone] = [await factOf(m1.id), await factOf(m2.id), await factOf(m3.id), await setOf(set.id), await setOf(gone.id)];
    check("sets: a set moves with its members; a dropped one stays", sset.conceptId === T.id && sset.handle === "S1" && sm1.conceptId === T.id && sm2.conceptId === T.id
      && sm1.setId === set.id && sm1.revFrom === 2 && sgone.conceptId === Sx.id && sm3.conceptId === Sx.id);
    check("source: mergedIntoId = the target", (await conceptOf(Sx.id)).mergedIntoId === T.id);
    await keepConflictFact(u, s4.id, new Date());
    check("conflict: his keep on one side retires the other", (await factOf(t4.id)).status === "retired" && (await factOf(s4.id)).status === "verified");

    // §3 memory rows and Kern
    const [m2r, m1r, m3r, m3old, setr, corer] = await Promise.all([memOf("fact", s2.id), memOf("fact", s1.id), memOf("fact", s3.id), memOf("fact", t3.id), memOf("set", set.id), memOf("core", Sx.id)]);
    const b2 = before.rs2!;
    check("rows: a moved unit's row changes conceptId only (both dates, exam, window, lecture kept)", m2r?.conceptId === T.id && m2r.version === b2.version + 1
      && eq(KEPT.map((k) => m2r[k]), KEPT.map((k) => b2[k])) && !m2r.muted
      && setr?.conceptId === T.id && setr.lectureId === l5.id);
    check("rows: the duplicate's and the retired fact's rows muted, their dates kept", m1r?.muted === true && m1r.conceptId === Sx.id && eq(m1r.ladderDueDate, rs1.ladderDueDate)
      && m3old?.muted === true && eq(m3old.nextReviewDate, r3.nextReviewDate));
    check("rows: a refinement's row replayed over both histories, both dates together", m3r?.conceptId === T.id && !!m3r.lastReviewAt && m3r.lastReviewAt > date(D - 3) && m3r.lastReviewAt < date(D - 2) && m3r.phase !== "new"
      && m3r.version >= rs3.version + 2 && m3r.ladderDueDate !== null && m3r.nextReviewDate !== null && js(m3r.ladderDueDate) !== js(rs3.ladderDueDate), m3r);
    const Ta = await conceptOf(T.id);
    check("kern: carried onto a non-Kern target with every depth column", Ta.kern && Ta.kernLocked && Ta.depth === 2 && Ta.depthPasses === 1
      && eq(Ta.depthLastPassAt, date(D - 2)) && Ta.depthRoute === "contrast_pair" && Ta.depthRoutePartnerId === V.id && Ta.depthLastForm === "contrast");
    check("kern: the source's core row muted, its dates kept", corer?.muted === true && corer.conceptId === Sx.id && eq(KEPT.map((k) => corer[k]), KEPT.map((k) => rcore[k])));
    const tcore = await memOf("core", T.id);
    check("kern: the target's new core row replayed over the source's history", !!tcore && tcore.lastReviewAt !== null && tcore.muted === false, tcore);

    // §4 items and mocks
    const [j1, j2, j3, j5, j6, j7, j8] = await Promise.all([i1, i2, i3, i5, i6, i7, i8].map((i) => itemOf(i.id)));
    check("items: re-pointed to the target (conceptId, cores, primary, its lecture)", j1.conceptId === T.id && j1.lectureId === l2.id
      && eq(JSON.parse(j1.targets).cores, [T.id]) && eq(JSON.parse(j1.targets).primary, { kind: "core", id: T.id }) && j1.status === "live" && j1.version === i1.version + 1);
    check("items: citing a duplicate or a retired fact → stale; others live", j2.status === "stale" && j2.conceptId === T.id && j3.status === "stale" && j6.status === "live" && j6.conceptId === T.id);
    check("items: an integration item's core re-pointed, deduplicated order kept", eq(JSON.parse(j5.targets).cores, [T.id, V.id]) && j5.conceptId === null && j5.lectureId === null);
    check("items: a ready mock's item never stale; a running mock's sealed item byte-equal", j7.conceptId === T.id && j7.status === "live" && js(j8) === js(before.i8));
    const [mr, mn] = [await mockOf(ready.id), await mockOf(running.id)];
    check("mocks: a ready blueprint's core slot re-pointed; a running one byte-equal", eq(JSON.parse(mr.blueprint).slots.map((x: { unitId: string }) => x.unitId), [T.id, s2.id])
      && mr.version === ready.version + 1 && js(mn) === before.running);

    // §5 partners and edges
    check("partners: pairKey naming the source → with the target; naming both ends → none", (await memOf("core", V.id))?.pairKey === pairKeyOf(V.id, T.id)
      && (await memOf("fact", t1.id))?.pairKey === null && (await memOf("core", V.id))?.version === rv.version + 1 && r1.pairKey !== null);
    check("partners: a depth route partnered with the source → the target", (await conceptOf(V.id)).depthRoutePartnerId === T.id);
    const edges = await prisma.conceptEdge.findMany({ where: { userId: u } });
    const byId = new Map(edges.map((x) => [x.id, x]));
    const [cLo, cHi] = [T.id, V.id].sort();
    check("edges: a symmetric contrast re-pointed smaller id first", byId.get(eConf.id)?.fromId === cLo && byId.get(eConf.id)?.toId === cHi && byId.get(eConf.id)?.status === "active");
    check("edges: a clash keeps the stronger status (active > proposed; rejected > proposed)",
      byId.get(eDep.id)?.fromId === T.id && !byId.has(eDepT.id) && byId.has(eExpT.id) && !byId.has(eExp.id) && edges.filter((x) => x.type === "DEPENDS_ON").length === 1);
    check("edges: a would-be self-edge deleted; the merge's own edge applied", !byId.has(eSelf.id) && byId.get(e.id)?.status === "applied" && edges.every((x) => x.fromId !== Sx.id || x.id === e.id));

    // §6 revision, ladder columns, repeat
    const revs = await prisma.conceptCardRevision.findMany({ where: { conceptId: T.id }, orderBy: { rev: "asc" } });
    const merge = revs.filter((r) => r.reason === "merge");
    check("revision: n + 1, reason merge, noted merged_from, the task's", merge.length === 1 && merge[0].rev === 2 && merge[0].note === `merged_from:${Sx.id}` && merge[0].taskId === "task-merge"
      && merge[0].cardKind === "Construct");
    check("revision: a rebuilt ladder target keeps its v1 Concept.card, cardRev moves", Ta.card === T.card && Ta.cardRev >= 2);
    check("ladder: both ends' ladder columns byte-identical, the ladder version untouched", (await ladderOf(T.id)) === before.T && (await ladderOf(Sx.id)) === before.S
      && Ta.version === 7 && (await conceptOf(Sx.id)).version === Sx.version);
    const again = await applyMerge(u, input, [{ part: 1, reply: reply([["F3", "E3"]], [["F4", "E4"]]), keyMap }], { taskId: "task-merge-2", now: new Date() });
    check("repeat: already, no second revision", again.status === "already" && again.added === 0 && (await prisma.conceptCardRevision.count({ where: { conceptId: T.id, reason: "merge" } })) === 1);

    // §7 counter-cases
    await ensureLegacyTwins(u, new Date());
    const tw = await itemOf(twin.id);
    check("twin: concept kept, core and lecture follow (r2); the deck heal retires it (merged)", tw.status === "retired" && tw.conceptId === Sx.id
      && JSON.parse(tw.targets).cores.join() === T.id && tw.lectureId === T.lectureId);
    check("a third concept's facts and another user's rows untouched", js(await factOf(vf.id)) === before.vf && js(await factOf(of.id)) === before.of
      && (await conceptOf(oc.id)).mergedIntoId === null);

    // §8 a procedure folded: „z-Standardisierung“ on both ends
    {
      const p = await W.mkUser();
      const a = await lecture(p, "VL 2 Standardwerte", 2), b = await lecture(p, "VL 5 Standardwerte", 5);
      const tz = await concept(p, a.id, "z-Standardisierung", { cardKind: "Procedure" }), sz = await concept(p, b.id, "z-Standardisierung", { cardKind: "Procedure" });
      const tf = await fact(p, tz, "formula", "formula", "z = (x − μ) / σ", "z = (x − μ) / σ"), sf = await fact(p, sz, "step", "steps", "Mittelwert abziehen", "Den Mittelwert abziehen, durch s teilen.");
      const N = "sd_denominator=n", N1 = "sd_denominator=n-1";
      const tp = await prisma.conceptProcedure.create({ data: { userId: p, conceptId: tz.id, handle: "P1", variants: js({ [N]: { value: "σ", factId: tf.id } }), workedExamplePages: "[3]" } });
      const sp = await prisma.conceptProcedure.create({ data: { userId: p, conceptId: sz.id, handle: "P1", variants: js({ [N]: { value: "s", factId: sf.id }, [N1]: { value: "n − 1", factId: sf.id } }), workedExamplePages: "[7]" } });
      const rtp = await row(p, tz, "procedure", tp.id, { phase: "new", reps: 0, stage: 1 }), rsp = await row(p, sz, "procedure", sp.id, { stage: 2, lastReviewAt: date(D - 4) });
      const pi = await item(p, sz, "procedure", { procedures: [sp.id], primary: { kind: "procedure", id: sp.id } }, { lane: "procedure", form: "faded",
        secret: js({ family: "procedure", procedure: sp.id, variant: null, steps: [], final: [], interpretation: null, selfExplain: null }) });
      await attempt(p, pi.id, D - 4, { verdict: "pass", grader: "code" });
      const zm = await mock(p, "exam-z", "ready", [{ ...slot("procedure", sp.id, pi.id), format: "calc" }]);
      const pe = await edge(p, sz.id, tz.id, "SAME_AS", "proposed");
      await S.acceptMerge(p, pe.id, NOW);
      const pin = JSON.parse((await prisma.conceptRun.findFirstOrThrow({ where: { userId: p, kind: "merge" } })).input);
      const po = await applyMerge(p, pin, [{ part: 1, reply: reply([], []), keyMap: {} }], { taskId: "task-z", now: NOW });
      const [tp2, sp2, pi2] = [await procOf(tp.id), await procOf(sp.id), await itemOf(pi.id)];
      check("procedure: folded — the target's variants win, a new one joins; its pages kept", po.status === "applied" && po.procedures === 1
        && eq(JSON.parse(tp2.variants), { [N]: { value: "σ", factId: tf.id }, [N1]: { value: "n − 1", factId: sf.id } }) && tp2.workedExamplePages === "[3]", po);
      check("procedure: the source's stands merged, its row muted (dates kept)", sp2.status === "merged" && sp2.conceptId === sz.id && (await memOf("procedure", sp.id))?.muted === true
        && eq((await memOf("procedure", sp.id))?.ladderDueDate, rsp.ladderDueDate));
      check("procedure: its items → the target's unit and lecture", pi2.conceptId === tz.id && pi2.lectureId === a.id
        && eq(JSON.parse(pi2.targets).procedures, [tp.id]) && eq(JSON.parse(pi2.targets).primary, { kind: "procedure", id: tp.id }) && JSON.parse(pi2.secret).procedure === tp.id);
      const tpr = await memOf("procedure", tp.id);
      check("procedure: the target's row replayed over the source's history", tpr?.lastReviewAt !== null && (tpr?.version ?? 0) > rtp.version && tpr?.conceptId === tz.id, tpr);
      check("procedure: a ready mock's procedure slot → the target's", JSON.parse((await mockOf(zm.id)).blueprint).slots[0].unitId === tp.id);
    }

    // §9 Kern onto Kern; a procedure without a target procedure moves
    {
      const k = await W.mkUser();
      const a = await lecture(k, "VL 2 t-Test", 2), b = await lecture(k, "VL 5 t-Test", 5);
      const tt = await concept(k, a.id, "t-Test", { cardKind: "Procedure", kern: true, depth: 3, depthPasses: 2, version: 5 });
      const st = await concept(k, b.id, "t-Test", { cardKind: "Procedure", kern: true, depth: 1, depthPasses: 1 });
      await fact(k, tt, "formula", "formula", "t = (M − μ) / SE", "t = (M − μ) / SE");
      const ttCore = await row(k, tt, "core", tt.id), stCore = await row(k, st, "core", st.id);
      const sp = await prisma.conceptProcedure.create({ data: { userId: k, conceptId: st.id, handle: "P1", variants: "{}", workedExamplePages: "[2]" } });
      const rsp = await row(k, st, "procedure", sp.id, { stage: 1 });
      const ke = await edge(k, st.id, tt.id, "EXTENDS", "proposed");
      await S.acceptMerge(k, ke.id, NOW);
      const kin = JSON.parse((await prisma.conceptRun.findFirstOrThrow({ where: { userId: k, kind: "merge" } })).input);
      check("kern: nothing new to compare → the resolve alone", eq(kin.parts, []) && kin.type === "EXTENDS");
      const ko = await applyMerge(k, kin, [], { taskId: "task-t", now: NOW });
      const tt2 = await conceptOf(tt.id);
      check("kern: onto a Kern target nothing is carried — its dial stands", ko.status === "applied" && !ko.kern && tt2.depth === 3 && tt2.depthPasses === 2 && tt2.version === 5, ko);
      check("kern: the source's core row muted, the target's untouched", (await memOf("core", st.id))?.muted === true && js(await memOf("core", tt.id)) === js(ttCore) && stCore.muted === false);
      const sp2 = await procOf(sp.id);
      check("procedure: without a target procedure it moves, its row follows", sp2.conceptId === tt.id && sp2.status === "active" && sp2.handle === "P1"
        && (await memOf("procedure", sp.id))?.conceptId === tt.id && eq((await memOf("procedure", sp.id))?.ladderDueDate, rsp.ladderDueDate) && ko.procedures === 1);
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-6.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
