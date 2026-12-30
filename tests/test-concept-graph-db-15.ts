// @suite conceptgraphdb
// P16 — a lecture delete re-homes what merges joined (`concept-merge-rehome.ts › rehomeMergesBeforeDelete`, `›
// rerenderAfterDelete`, wired in `concept-store.ts › deleteLecture`; docs/concepts-graph.md OPEN 1, 2), through real merges
// (`concept-merge-store.ts › acceptMerge`, `concept-merge-apply.ts › applyMerge`) on a throwaway SQLite
// (tests/team-upload-harness.ts › openWorld; no model call). Statistics only („Statistik I“). Cut and resume, counters:
// tests/test-concept-graph-db-16.ts; a chain of merges, the engine gate, module and memory-row rules: tests/test-concept-graph-db-17.ts.
// SECTIONS (grep "  // §"): §A the target's lecture deleted · §A2 two merges into one target · §B the source's lecture deleted
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 3000)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const DATES = ["phase", "stability", "reps", "lapses", "lastReviewAt", "ladderDueDate", "nextReviewDate", "examId", "windowDay", "tier", "sweepOnly"] as const;
/** The ladder columns no team writer may touch (tests/test-concept-graph-e2e.ts › LADDER). */
const LADDER = "tracked level phase cycle maintenance lapseCount lapseStreak ladderDueDate nextReviewDate examKey examRefreshDay sameAsId rank version".split(" ");

async function main() {
  const W = await openWorld("concept-graph-db-15");
  const { prisma } = W;
  try {
    // [owner, 2026-10-20] the graph's visible half is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [M, { applyMerge }, { deleteLecture }, R, { loadPlanData }, { replayUnit, coreSeedOf }, { unitEvents }, { berlinDateOfDay, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-store"),
      import("../src/lib/concepts/concept-merge-rehome"), import("../src/lib/concepts/concept-plan-load"), import("../src/lib/concepts/concept-memory-replay"),
      import("../src/lib/concepts/concept-memory-events"), import("../src/lib/concepts/concept-days")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    let seq = 0;
    /** His account on engine "team" (the grant on: the re-home runs under "team" only, tests/test-concept-graph-db-17.ts §3). */
    const teamUser = async () => { const u = await W.mkUser(); await prisma.appConfig.update({ where: { userId: u }, data: { conceptsOverride: true } }); return u; };
    type C = { id: string; lectureId: string };
    const lecture = (u: string, title: string, ago: number, extra: object = {}) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...MOD, title, lane: "team", buildState: "ready", createdAt: date(T0 - ago), ...extra } });
    const concept = (u: string, l: { id: string }, name: string, extra: object = {}) => prisma.concept.create({
      data: { userId: u, lectureId: l.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built",
        pageFrom: 3, pageTo: 5, ...extra },
    });
    const fact = (u: string, c: C, type: string, facet: string, value: string, text: string, extra: object = {}) => prisma.conceptFact.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type, facet, subject: "Varianz", value, text, anchor: text, page: seq % 9 + 1,
        status: "verified", match: "exact", tier: "T1", ...extra },
    });
    const row = (u: string, c: C, unitKind: string, unitId: string, extra: object = {}) => prisma.conceptMemory.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, ...MOD, unitKind, unitId, tier: "T1", phase: "review", reps: 3, stability: 6, lastReviewAt: date(T0 - 5),
        ladderDueDate: date(T0 + 3), nextReviewDate: date(T0 + 3), ...extra },
    });
    const tg = (x: object) => js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...x });
    const item = (u: string, l: { id: string }, c: { id: string }, family: string, x: object, extra: object = {}) => prisma.conceptItem.create({
      data: { userId: u, ...MOD, lectureId: l.id, conceptId: c.id, family, lane: family === "deep" ? "depth" : "quick", text: "Was misst die Varianz?", secret: js({ family }),
        targets: tg(x), dedupeKey: `k${++seq}`, status: "live", ...extra },
    });
    const answer = (u: string, itemId: string, day: number) => prisma.conceptAttempt.create({
      data: { userId: u, itemId, clientAttemptId: `ca-${++seq}`, studyDay: day, submittedAt: new Date(date(day).getTime() + 36e6), signalSentAt: date(day + 1), status: "graded", verdict: "correct" },
    });
    const edge = (u: string, from: { id: string }, to: { id: string }) => prisma.conceptEdge.create({
      data: { userId: u, fromId: from.id, toId: to.id, type: "SAME_AS", basis: "name", origin: "linker", status: "proposed", fromModule: MOD.moduleCode, toModule: MOD.moduleCode },
    });
    /** His tap and the merge's resolve with the reviser's REFINE / CONFLICT pairs (keys E# → the target's, F# → the source's). */
    const merge = async (u: string, e: { id: string }, keyMap: Record<string, string> = {}, refine: [string, string][] = [], conflict: [string, string][] = []) => {
      await M.acceptMerge(u, e.id, NOW);
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge" }, orderBy: { createdAt: "desc" } });
      const reply = { refine: refine.map(([newKey, oldKey]) => ({ newKey, oldKey, note: "genauer" })), conflict: conflict.map(([newKey, oldKey]) => ({ newKey, oldKey, note: "n − 1?" })), distinct: [] };
      return applyMerge(u, JSON.parse(run.input), Object.keys(keyMap).length ? [{ part: 1, reply, keyMap }] : [], { taskId: `task-${++seq}`, now: NOW });
    };
    const factOf = (id: string) => prisma.conceptFact.findUnique({ where: { id } });
    const conceptOf = (id: string) => prisma.concept.findUnique({ where: { id } });
    const itemOf = (id: string) => prisma.conceptItem.findUnique({ where: { id } });
    const memOf = (unitKind: string, unitId: string) => prisma.conceptMemory.findFirst({ where: { unitKind, unitId } });
    const dates = (r: Record<string, unknown> | null | undefined) => js(DATES.map((k) => r?.[k]));
    const ladder = async (ids: readonly string[]) => js(await Promise.all(ids.map(async (id) => { const c = await conceptOf(id); return LADDER.map((k) => (c as Record<string, unknown> | null)?.[k]); })));
    const planned = async (u: string) => new Set((await loadPlanData(u, NOW, T0 + 60)).rows.map((r) => r.unitId));
    const lastRevision = (conceptId: string) => prisma.conceptCardRevision.findFirst({ where: { conceptId }, orderBy: { rev: "desc" } });
    const DEF = ["definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."] as const;

    // §A the target's lecture deleted: the target moves onto the source's lecture with what the merge moved (OPEN 1)
    console.log("§A the target's lecture deleted");
    {
      const u = await teamUser();
      const [L0, L1, L9] = [await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 5 Streuung und Stichprobe", 9), await lecture(u, "VL 7 Regression", 3)];
      const [T, S, Q, Rg] = [await concept(u, L0, "Varianz"), await concept(u, L1, "Varianz"), await concept(u, L0, "Spannweite"), await concept(u, L9, "Regressionsgerade")];
      const Y = await fact(u, T, ...DEF);   // no row of its own: the merge hands it the duplicate's
      const X0 = await fact(u, T, "property", "computed_by", "durch n", "Die Varianz teilt durch n.");
      const W0 = await fact(u, T, "property", "conditions", "metrisch", "Die Varianz setzt metrische Daten voraus.");
      await row(u, T, "fact", X0.id);
      await row(u, T, "fact", W0.id);
      const D = await fact(u, S, ...DEF);
      const Z = await fact(u, S, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      const A1 = await fact(u, S, "property", "measured_by", "Quadrat der Standardabweichung", "Die Varianz ist das Quadrat der Standardabweichung.");
      const [rD, rZ, rA1] = [await row(u, S, "fact", D.id, { stability: 9, reps: 4, ladderDueDate: date(T0 + 6), nextReviewDate: date(T0 + 5) }), await row(u, S, "fact", Z.id),
        await row(u, S, "fact", A1.id, { tier: "T2", ladderDueDate: date(T0 + 8), nextReviewDate: date(T0 + 7) })];
      const twin = await item(u, L1, S, "deep", { cores: [S.id], primary: { kind: "core", id: S.id } }, { legacyQuestionId: "q-twin-1", gradingMode: "legacy", authorRole: "legacy",
        depth: 1, form: "explain", dedupeKey: "legacy:q-twin-1" });
      const tItem = await item(u, L0, T, "deep", { cores: [T.id], primary: { kind: "core", id: T.id } }, { depth: 1, form: "explain" });
      const sItem = await item(u, L1, S, "reverse_cue", { facts: [A1.id], primary: { kind: "fact", id: A1.id } });
      const wItem = await item(u, L0, T, "reverse_cue", { facts: [W0.id], primary: { kind: "fact", id: W0.id } });
      const qItem = await item(u, L0, Q, "reverse_cue", { primary: null });
      for (const [id, day] of [[twin.id, T0 - 4], [tItem.id, T0 - 6], [tItem.id, T0 - 2], [sItem.id, T0 - 3]] as const) await answer(u, id, day);
      const out = await merge(u, await edge(u, S, T), { E1: X0.id, F1: Z.id }, [], [["F1", "E1"]]);
      const moved = await memOf("fact", Y.id);
      check("the world: one merge (a duplicate, a conflict, an added fact); the duplicate's row on its original, the twin on the target's lecture", out.status === "applied"
        && out.duplicates === 1 && out.conflicts === 1 && out.added === 1 && moved?.id === rD.id && (await itemOf(twin.id))?.lectureId === L0.id, out);
      const before = await ladder([T.id, S.id, Rg.id]);
      const rev = (await conceptOf(T.id))?.cardRev ?? 0;

      const del = await deleteLecture(u, L0.id, NOW);
      check("deleteLecture answers as before", js(del) === js({ uploadId: L0.uploadId, sourceMaterialContent: null, archiveStillUsed: false, retracked: 0 }), del);
      const [t, s] = [await conceptOf(T.id), await conceptOf(S.id)];
      const onL1 = await prisma.concept.findMany({ where: { lectureId: L1.id }, select: { handle: true } });
      check("the target stands on the source's lecture: a free K-handle there, its semester and subject, no located pages; the source still merged into it",
        t?.lectureId === L1.id && t.mergedIntoId === null && /^K\d+$/.test(t.handle) && new Set(onL1.map((h) => h.handle)).size === onL1.length && t.handle !== s?.handle
        && t.semester === L1.semester && t.subjectMain === L1.subjectMain && t.pageFrom === null && t.pageTo === null && t.moduleCode === MOD.moduleCode
        && s?.lectureId === L1.id && s.mergedIntoId === T.id, [t, s?.lectureId]);
      check("its own facts of the deleted lecture go with their rows; the sibling goes with its lecture", !(await factOf(Y.id)) && !(await factOf(X0.id)) && !(await factOf(W0.id))
        && (await prisma.conceptMemory.count({ where: { unitId: { in: [Y.id, X0.id, W0.id] } } })) === 0 && !(await conceptOf(Q.id)) && !!(await conceptOf(Rg.id)));
      const [z, a1, d] = [await factOf(Z.id), await factOf(A1.id), await factOf(D.id)];
      const [mz, ma, md] = [await memOf("fact", Z.id), await memOf("fact", A1.id), await memOf("fact", D.id)];
      check("the moved facts stay on the target with their lecture; their rows keep both dates and their state", z?.conceptId === T.id && z.lectureId === L1.id
        && a1?.conceptId === T.id && a1.lectureId === L1.id && mz?.conceptId === T.id && ma?.conceptId === T.id && !mz.muted && !ma.muted
        && dates(mz) === dates(rZ) && dates(ma) === dates(rA1), { mz, ma });
      check("the lone conflict side is verified, its note stripped", z?.status === "verified" && z.note === null, z);
      check("the source's duplicate of a deleted fact is promoted onto the target with its own row back (both dates, state)", d?.conceptId === T.id && d.status === "verified"
        && d.dupOfId === null && /^F\d+$/.test(d.handle) && md?.id === rD.id && md.conceptId === T.id && md.lectureId === L1.id && !md.muted && dates(md) === dates(rD), { d, md });
      const [i1, i2, i3, i4] = [await itemOf(twin.id), await itemOf(tItem.id), await itemOf(sItem.id), await itemOf(wItem.id)];
      check("his items follow: the answered twin (concept and question kept), the target's deep item, the moved fact's cue; one naming a deleted fact turns stale",
        i1?.lectureId === L1.id && i1.conceptId === S.id && i1.legacyQuestionId === "q-twin-1" && i1.status === "live" && i2?.lectureId === L1.id && i2.status === "live"
        && i3?.lectureId === L1.id && i3.conceptId === T.id && i3.status === "live" && i4?.lectureId === L1.id && i4.status === "stale" && !(await itemOf(qItem.id))
        && (await prisma.conceptAttempt.count({ where: { userId: u } })) === 4, [i1?.lectureId, i2?.lectureId, i3?.lectureId, i4?.status]);
      const card = await lastRevision(T.id);
      check("the target's card re-rendered: revision n + 1, reason repair, noted with the lecture, no fact of it", !!card && card.rev === rev + 1 && card.reason === "repair"
        && card.note === R.lectureDeletedNote(L0.id) && (await conceptOf(T.id))?.cardRev === rev + 1 && [Y.id, X0.id, W0.id].every((id) => !card.card.includes(id))
        && [Z.id, A1.id, D.id].every((id) => card.card.includes(id)), card && { rev: card.rev, reason: card.reason, note: card.note });
      check("every concept's ladder columns byte-equal", (await ladder([T.id, S.id, Rg.id])) === before);
      const plan = await planned(u);
      check("the next team deck plans the moved rows", [Z.id, A1.id, D.id].every((id) => plan.has(id)), [...plan]);
      check("a second delete: nothing (the lecture is gone)", (await deleteLecture(u, L0.id, NOW)) === null && (await lastRevision(T.id))?.rev === rev + 1);
    }

    // §A2 two merges into one target: it moves to its earliest merge's source lecture (under „Leiter“ nothing moves:
    // tests/test-concept-graph-db-17.ts §3)
    console.log("§A2 two merges into one target");
    {
      const u = await teamUser();
      const [L0, L1, L2, L9] = [await lecture(u, "VL 1 Lagemaße", 40), await lecture(u, "VL 4 Streuung", 20), await lecture(u, "VL 6 Stichprobe", 10), await lecture(u, "VL 8 Wiederholung", 2)];
      const T = await concept(u, L0, "Varianz", { kern: true });
      const S1 = await concept(u, L1, "Varianz", { createdAt: date(T0 - 5) }), S2 = await concept(u, L2, "Varianz", { createdAt: date(T0 - 15) });
      const Q = await concept(u, L0, "Mittelwert", { lane: "ladder", tracked: true, trackedReason: "rank", ladderDueDate: date(T0 + 2), nextReviewDate: date(T0 + 2), cardRev: 0, buildState: "" });
      const repeat = (name: string, of: { id: string }) => concept(u, L9, name, { lane: "ladder", rank: "B", rankBeforeSameAs: "A", sameAsId: of.id, cardRev: 0, buildState: "" });
      const [repT, repQ] = [await repeat("Varianz (Wdh.)", T), await repeat("Mittelwert (Wdh.)", Q)];
      const own = await fact(u, T, ...DEF);
      const f1 = await fact(u, S1, "property", "conditions", "metrisch", "Die Varianz setzt metrische Daten voraus.");
      const f2 = await fact(u, S2, "property", "measured_by", "Quadrat der Standardabweichung", "Die Varianz ist das Quadrat der Standardabweichung.");
      const core = await row(u, T, "core", T.id, { stability: 12, ladderDueDate: date(T0 + 9), nextReviewDate: date(T0 + 8) });
      const o1 = await merge(u, await edge(u, S1, T)), o2 = await merge(u, await edge(u, S2, T));
      const revs = (await prisma.conceptCardRevision.findMany({ where: { conceptId: T.id, reason: "merge" }, orderBy: { rev: "asc" } })).map((r) => r.note);
      check("the world: S1 merged first (rev 2), S2 second (rev 3), S2 the older concept", o1.status === "applied" && o2.status === "applied"
        && js(revs) === js([`merged_from:${S1.id}`, `merged_from:${S2.id}`]));
      const before = await ladder([T.id, S1.id, S2.id, repT.id]);
      const del = await deleteLecture(u, L0.id, NOW);
      const [t, g1, g2, c] = [await conceptOf(T.id), await factOf(f1.id), await factOf(f2.id), await memOf("core", T.id)];
      check("the delete re-homes the target onto S1's lecture (its earliest merge), not S2's (the older concept)", t?.lectureId === L1.id
        && (await conceptOf(S2.id))?.lectureId === L2.id && (await conceptOf(S2.id))?.mergedIntoId === T.id, t?.lectureId);
      check("each merge's facts stay on the target with their own lecture; its own fact goes", g1?.conceptId === T.id && g1.lectureId === L1.id && g2?.conceptId === T.id
        && g2.lectureId === L2.id && !(await factOf(own.id)));
      check("its core row takes the new lecture, both dates and its state kept", c?.lectureId === L1.id && c.semester === L1.semester && dates(c) === dates(core), c);
      const [rq, rt] = [await conceptOf(repQ.id), await conceptOf(repT.id)];
      check("the deleted ladder concept's repeat is re-tracked; the re-homed target's repeat is not (retracked 1)", del?.retracked === 1 && rq?.tracked === true
        && rq.sameAsId === null && rt?.tracked === false && rt.sameAsId === T.id, [del?.retracked, rq?.tracked, rt?.tracked]);
      check("ladder columns byte-equal (the target, both sources, the target's repeat)", (await ladder([T.id, S1.id, S2.id, repT.id])) === before);
    }

    // §B the source's lecture deleted: what its moved facts refined or conflicted stands again; an adopted Kern's seed stays (OPEN 2)
    console.log("§B the source's lecture deleted");
    {
      const u = await teamUser();
      const [L0, L1] = [await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 5 Streuung und Stichprobe", 9)];
      const Lsib = await lecture(u, "VL 5b Stichprobe", 9, { uploadId: L1.uploadId });   // the same upload's other topic
      const T = await concept(u, L0, "Varianz"), S = await concept(u, L1, "Varianz");
      const S2 = await concept(u, L1, "Varianz (Leiter)", { lane: "ladder", tracked: true, trackedReason: "user", level: 4, phase: "review", lastGradedAt: date(T0 - 10),
        ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20), dialsAdoptedAt: date(T0 - 9), kern: true, depth: 3, depthPasses: 1 });
      const X1 = await fact(u, T, "property", "conditions", "n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      const X2 = await fact(u, T, "property", "measured_by", "Quadratsumme", "Die Varianz misst die Quadratsumme der Abweichungen.");
      const X3 = await fact(u, T, "property", "computed_by", "durch n", "Die Varianz teilt durch n.");
      const [rX1, rX2, rX3] = [await row(u, T, "fact", X1.id), await row(u, T, "fact", X2.id, { stability: 11, ladderDueDate: date(T0 + 12), nextReviewDate: date(T0 + 11) }), await row(u, T, "fact", X3.id)];
      const Y1 = await fact(u, S, "property", "conditions", "n − 1, erwartungstreu", "Mit n − 1 schätzt die Stichprobenvarianz erwartungstreu.");
      const Y2 = await fact(u, S, "property", "measured_by", "Quadratsumme je Freiheitsgrad", "Die Varianz misst die Quadratsumme je Freiheitsgrad.");
      const Z = await fact(u, S, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      await row(u, S, "fact", Y1.id);
      await row(u, S, "fact", Z.id);
      // a list of the source's whose second member is anchored on the sibling topic's page: it outlives the list
      const set = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: S.id, lectureId: L1.id, handle: "S1", name: "Streuungsmaße", size: 2, status: "complete" } });
      const m1 = await fact(u, S, "classification", "members", "Varianz", "Die Varianz ist ein Streuungsmaß.", { setId: set.id, setPos: 1 });
      const m2 = await fact(u, { id: S.id, lectureId: Lsib.id }, "classification", "members", "Spannweite", "Die Spannweite ist ein Streuungsmaß.", { setId: set.id, setPos: 2 });
      await row(u, S2, "core", S2.id, { stability: 21, lastReviewAt: date(T0 - 10), ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20) });
      const o1 = await merge(u, await edge(u, S, T), { E1: X1.id, F1: Y1.id, E2: X2.id, F2: Y2.id, E3: X3.id, F3: Z.id }, [["F1", "E1"], ["F2", "E2"]], [["F3", "E3"]]);
      const o2 = await merge(u, await edge(u, S2, T));
      const [x1, mx2] = [await factOf(X1.id), await memOf("fact", Y2.id)];
      check("the world: two refinements (one row moved onto its refiner), a conflict; then an adopted ladder Kern carried onto the target", o1.refined === 2 && o1.conflicts === 1
        && x1?.status === "retired" && (await memOf("fact", X1.id))?.muted === true && mx2?.id === rX2.id && o2.status === "applied" && (await conceptOf(T.id))?.kern === true
        && (await memOf("core", T.id))?.conceptId === T.id, { o1: [o1.refined, o1.conflicts], o2: o2.status });
      const replayCore = async () => replayUnit(u, "core", T.id, await unitEvents(u, { kind: "core", id: T.id }), NOW);
      await replayCore();   // the moved row's state settles on its seed (the adopted source's ladder)
      const seedBefore = await replayCore(), coreBefore = await memOf("core", T.id);
      const rev = (await conceptOf(T.id))?.cardRev ?? 0;
      const before = await ladder([T.id, S2.id]);

      const r = await R.rehomeMergesBeforeDelete(u, L1.id, NOW);
      check("the re-home: the adopted Kern source re-homed, the target a survivor; two facts back (one with its row), one conflict side settled, one list link cut",
        js(r) === js({ rehomed: [S2.id], survivors: [T.id], unretired: 2, unconflicted: 1, promoted: 0, rowsBack: 1, itemsMoved: 0, setsCleared: 1 }), r);
      check("… before the cascade (no re-render yet): the refined fact's own row is unmuted", (await memOf("fact", X1.id))?.muted === false);
      await deleteLecture(u, L1.id, NOW);
      const [a, b, c] = [await factOf(X1.id), await factOf(X2.id), await factOf(X3.id)];
      const [ma, mb, mc] = [await memOf("fact", X1.id), await memOf("fact", X2.id), await memOf("fact", X3.id)];
      check("a refined fact stands again: verified, revTo null, its own row unmuted (both dates kept)", a?.status === "verified" && a.revTo === null && ma?.id === rX1.id
        && !ma.muted && dates(ma) === dates(rX1), { a, ma });
      check("… and the one whose row the refiner held takes it back (both dates kept)", b?.status === "verified" && b.revTo === null && mb?.id === rX2.id && mb.unitId === X2.id
        && mb.conceptId === T.id && mb.lectureId === L0.id && !mb.muted && dates(mb) === dates(rX2), { b, mb });
      check("the lone conflict partner is verified, its note stripped", c?.status === "verified" && c.note === null && !!mc && !mc.muted && dates(mc) === dates(rX3), c);
      const [g1, g2] = [await factOf(m1.id), await factOf(m2.id)];
      check("a list member anchored on another lecture stays on the target without the deleted list", !g1 && g2?.conceptId === T.id && g2.setId === null && g2.setPos === null
        && (await prisma.conceptFactSet.count({ where: { id: set.id } })) === 0, g2);
      check("the moved facts and their rows are gone; the team source with its lecture", !(await factOf(Y1.id)) && !(await factOf(Y2.id)) && !(await factOf(Z.id))
        && (await prisma.conceptMemory.count({ where: { unitId: { in: [Y1.id, Y2.id, Z.id] } } })) === 0 && !(await conceptOf(S.id)));
      const s2 = await conceptOf(S2.id);
      const visible = (await prisma.concept.findMany({ where: { lectureId: L0.id, mergedIntoId: null }, select: { id: true } })).map((x) => x.id);
      check("the adopted ladder Kern source is kept hidden on the target's lecture", s2?.lectureId === L0.id && s2.mergedIntoId === T.id && js(visible) === js([T.id]), s2);
      const seed = await coreSeedOf(u, T.id);
      const again = await replayCore();
      const coreAfter = await memOf("core", T.id);
      check("the target's core replay seeds from it as before the delete (unchanged, both dates equal, never a new unit)", seedBefore.outcome === "unchanged"
        && seed?.id === S2.id && again.outcome === "unchanged" && dates(coreAfter) === dates(coreBefore) && coreAfter?.phase !== "new"
        && js(coreAfter?.ladderDueDate) === js(date(T0 + 20)), { seedBefore: seedBefore.outcome, seed: seed?.id, again: again.outcome, coreAfter });
      const card = await lastRevision(T.id);
      check("the target's card re-rendered without the moved facts", card?.rev === rev + 1 && card.reason === "repair" && card.note === R.lectureDeletedNote(L1.id)
        && [Y1.id, Y2.id, Z.id].every((id) => !card.card.includes(id)) && [X1.id, X2.id, X3.id].every((id) => card.card.includes(id)), card && { rev: card.rev, reason: card.reason });
      const plan = await planned(u);
      check("the facts that stand again are planned", [X1.id, X2.id, X3.id].every((id) => plan.has(id)), [...plan]);
      check("ladder columns byte-equal (the target, the adopted source)", (await ladder([T.id, S2.id])) === before);
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-15): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
