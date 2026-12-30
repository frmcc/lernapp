// @suite conceptgraphdb
// P15 review fix round 2 — `concept-merge-apply.ts › applyMerge` and what replays after it, on a throwaway SQLite
// (tests/team-upload-harness.ts › openWorld; no model call). Statistics only („Statistik I“).
// SECTIONS (grep "  // §"): §1 a duplicate's two rows · §2 a row parked on a fact without one by rule, the Kern core rule ·
// §3 the core's seed: both Kern, a team source, a chain of two merges · §4 his twin answers follow the core · §5 the exam
// layer skips a conflicted fact's row
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const W = await openWorld("concept-graph-db-10");
  const { prisma } = W;
  try {
    // [owner, 2026-10-20] the graph's visible half is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [S, { applyMerge }, { loadPlanData }, { deleteLecture }, { replayUnit }, { unitEvents }, { recomputeUserWindows }, { berlinDateOfDay, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-plan-load"),
      import("../src/lib/concepts/concept-store"), import("../src/lib/concepts/concept-memory-replay"), import("../src/lib/concepts/concept-memory-events"),
      import("../src/lib/concepts/concept-dial-schedule"), import("../src/lib/concepts/concept-days")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    let seq = 0;
    const lecture = (u: string, title: string, ago: number) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...MOD, title, lane: "team", buildState: "ready", createdAt: date(T0 - ago) } });
    type C = { id: string; lectureId: string };
    const concept = (u: string, l: { id: string }, name: string, extra: object = {}) => prisma.concept.create({
      data: { userId: u, lectureId: l.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", tier: "T1", cardRev: 1, buildState: "built", ...extra },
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
    /** A graded, signalled answer on `day` (a cue's verdict, a deep item's recall). */
    const answer = (u: string, itemId: string, day: number, extra: object) => prisma.conceptAttempt.create({ data: { userId: u, itemId, clientAttemptId: `ca-${++seq}`, studyDay: day,
      submittedAt: new Date(date(day).getTime() + 36e6), signalSentAt: date(day + 1), gradedAt: date(day), status: "graded", ...extra } });
    /** His studied fact: a reverse cue on it, answered right on three days. */
    const studied = async (u: string, c: C, f: { id: string }) => {
      const it = await prisma.conceptItem.create({ data: { userId: u, ...MOD, lectureId: c.lectureId, conceptId: c.id, family: "reverse_cue", lane: "quick", text: "Wie heißt die mittlere quadrierte Abweichung?",
        secret: js({ family: "reverse_cue" }), targets: tg({ facts: [f.id], primary: { kind: "fact", id: f.id } }), dedupeKey: `q:1:${f.id}`, status: "live" } });
      for (const [i, d] of [T0 - 20, T0 - 12, T0 - 4].entries()) await answer(u, it.id, d, { verdict: "correct", grader: "code", climbContext: i ? "spaced" : "intake" });
    };
    const memOf = (unitKind: string, unitId: string) => prisma.conceptMemory.findFirst({ where: { unitKind, unitId } });
    const factOf = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id } });
    const day = (d: Date | null | undefined) => (d ? studyDayNumber(d) : null);
    /** Two lectures of the module (target VL 2, source VL 5) and the proposal. */
    const pair = async (name: string, t: object = {}, s: object = {}) => {
      const u = await W.mkUser();
      const l2 = await lecture(u, "VL 2 Streuungsmaße", 30), l5 = await lecture(u, "VL 5 Streuung und Stichprobe", 9);
      const target = await concept(u, l2, name, t), source = await concept(u, l5, name, s);
      const e = await prisma.conceptEdge.create({ data: { userId: u, fromId: source.id, toId: target.id, type: "SAME_AS", basis: "name", origin: "linker", status: "proposed",
        fromModule: MOD.moduleCode, toModule: MOD.moduleCode } });
      return { u, l2, l5, target, source, e };
    };
    /** His tap and the merge's resolve by code (no reviser reply). */
    const merge = async (p: { u: string; e: { id: string } }) => {
      const acc = await S.acceptMerge(p.u, p.e.id, NOW);
      if (acc.status !== "accepted") throw new Error(`not accepted: ${acc.status}`);
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: p.u, kind: "merge", periodKey: { startsWith: `merge:${p.e.id}:` } } });
      return applyMerge(p.u, JSON.parse(run.input), [], { taskId: `task-${++seq}`, now: NOW });
    };
    const planned = async (u: string, id: string) => (await loadPlanData(u, NOW, T0 + 60)).rows.some((r) => r.unitId === id);
    const DEF = ["definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."] as const;
    const SWEEP = { tier: "T2", sweepOnly: true, phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: null, nextReviewDate: null };

    // §1 a code duplicate whose original has a weaker row of its own: the row that stands takes the stronger tier and
    // spacing, then replays over both histories (r2 COR-01); never a studied fact out of spaced study
    console.log("§1 a duplicate's two rows");
    {
      const p = await pair("Varianz");
      const orig = await fact(p.u, p.target, ...DEF, { tier: "T2" });
      await row(p.u, p.target, "fact", orig.id, SWEEP);
      const dup = await fact(p.u, p.source, ...DEF);
      await row(p.u, p.source, "fact", dup.id, { ladderDueDate: date(T0 + 9), nextReviewDate: date(T0 + 9) });
      await studied(p.u, p.source, dup);
      const out = await merge(p);
      const [o, m, d] = [await factOf(orig.id), await memOf("fact", orig.id), await memOf("fact", dup.id)];
      check("a sweep-only T2 original of a studied T1 duplicate → one unmuted T1 spaced row, dated (both dates) with his answers; the duplicate's row muted",
        out.status === "applied" && out.duplicates === 1 && o.tier === "T1" && m?.tier === "T1" && m.sweepOnly === false && !m.muted && m.phase !== "new"
        && day(m.lastReviewAt) === T0 - 4 && !!m.ladderDueDate && !!m.nextReviewDate && d?.muted === true, { o: o.tier, m });
      check("… and planned", await planned(p.u, orig.id) && !(await planned(p.u, dup.id)));

      const q = await pair("Varianz");
      const o2 = await fact(q.u, q.target, ...DEF, { tier: "T2" });
      await row(q.u, q.target, "fact", o2.id, { tier: "T2", reps: 1, stability: 2, lastReviewAt: date(T0 - 30), ladderDueDate: date(T0 + 2), nextReviewDate: date(T0 + 2) });
      const d2 = await fact(q.u, q.source, ...DEF);
      await row(q.u, q.source, "fact", d2.id);
      await studied(q.u, q.source, d2);
      await merge(q);
      const m2 = await memOf("fact", o2.id);
      check("a spaced T2 original of a studied T1 duplicate → its row T1 like its fact, replayed over his answers", (await factOf(o2.id)).tier === "T1" && m2?.tier === "T1"
        && !m2.sweepOnly && !m2.muted && m2.phase !== "new" && day(m2.lastReviewAt) === T0 - 4 && m2.version > 0 && (await memOf("fact", d2.id))?.muted === true, m2);

      const c = await pair("Varianz");
      const o3 = await fact(c.u, c.target, ...DEF);
      const r3 = await row(c.u, c.target, "fact", o3.id);
      const d3 = await fact(c.u, c.source, ...DEF, { tier: "T2" });
      await row(c.u, c.source, "fact", d3.id, SWEEP);
      await merge(c);
      const m3 = await memOf("fact", o3.id);
      check("counter: a stronger original's row stays as it is (the duplicate without a history)", !!m3 && m3.version === r3.version && m3.tier === "T1" && !m3.sweepOnly
        && js(m3.nextReviewDate) === js(r3.nextReviewDate) && (await factOf(o3.id)).tier === "T1", m3);
    }

    // §2 the duplicate's row never stands live on a fact that has none by rule (r2 COR-02; parked muted since the r2 review,
    // DS-05), and a team target's Kern core rule runs after the merge
    console.log("§2 a row parked on a fact without one by rule");
    {
      const p = await pair("Varianz", { kern: true });
      const orig = await fact(p.u, p.target, ...DEF);   // the Kern's sole core fact: its core row carries it
      await row(p.u, p.target, "core", p.target.id);
      const dup = await fact(p.u, p.source, ...DEF);
      await row(p.u, p.source, "fact", dup.id);
      await merge(p);
      // r2 review DS-05: parked there muted (dates kept), so „Aus dem Kern nehmen“ brings that studied row back — tests/test-concept-graph-db-12.ts §4
      const parked = await memOf("fact", orig.id);
      check("a Kern target's sole core fact: the duplicate's row parked on it, muted, dates kept; the core row live", parked?.muted === true
        && js(parked.nextReviewDate) === js(date(T0 + 3)) && !(await memOf("fact", dup.id)) && (await memOf("core", p.target.id))?.muted === false, parked);

      const q = await pair("Varianz");
      const off = await fact(q.u, q.target, ...DEF, { tier: "T3", muted: true });   // he muted it: no row
      const d2 = await fact(q.u, q.source, ...DEF);
      await row(q.u, q.source, "fact", d2.id, { ladderDueDate: date(T0), nextReviewDate: date(T0) });
      await merge(q);
      check("a fact he muted gets the duplicate's row parked muted and stays unplanned", (await memOf("fact", off.id))?.muted === true && (await factOf(off.id)).muted
        && !(await planned(q.u, off.id)) && !(await planned(q.u, d2.id)) && !(await memOf("fact", d2.id)));

      const k = await pair("Varianz", {}, { kern: true });
      const def = await fact(k.u, k.target, ...DEF);
      await row(k.u, k.target, "fact", def.id);   // no Kern yet: its definition has a row of its own
      const prop = await fact(k.u, k.source, "property", "measured_by", "quadrierte Abweichungen", "Die Varianz wird aus quadrierten Abweichungen berechnet.");
      await row(k.u, k.source, "fact", prop.id);
      await fact(k.u, k.source, ...DEF);
      const core = await row(k.u, k.source, "core", k.source.id);
      const out = await merge(k);
      const [t, mc, md, mp] = [await prisma.concept.findUniqueOrThrow({ where: { id: k.target.id } }), await memOf("core", k.target.id), await memOf("fact", def.id), await memOf("fact", prop.id)];
      check("a carried Kern: the core row moves onto the target, its now sole core fact's own row muted beside it (the core rule)", out.kern && t.kern && !!mc && !mc.muted
        && mc.id === core.id && md?.muted === true && js(md.nextReviewDate) === js(date(T0 + 3)), { mc, md });
      check("counter: another moved fact's row stays live", mp?.muted === false && mp.conceptId === k.target.id);
    }

    // §3 the core's seed (r2 RQ-02, RQ-05, DS-03): a target without a seed of its own takes a merged adopted ladder Kern's —
    // its row muted beside the target's own, or moved down a chain of two merges; a team source brings none. Every Kern here
    // has its definition (the Kern core rule after a merge keeps a core row live only with a core to ask)
    console.log("§3 the core's seed");
    const LADDER = { lane: "ladder", tracked: true, trackedReason: "user", level: 4, phase: "review", lastGradedAt: date(T0 - 10), ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20),
      dialsAdoptedAt: date(T0 - 9), kern: true, depth: 3, depthPasses: 1 };
    const FRESH = { phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: date(T0 + 1), nextReviewDate: date(T0 + 1) };
    {
      const p = await pair("Varianz", { kern: true }, LADDER);
      await fact(p.u, p.target, ...DEF);
      await row(p.u, p.target, "core", p.target.id, FRESH);
      await row(p.u, p.source, "core", p.source.id, { stability: 21, lastReviewAt: date(T0 - 10), ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20) });
      await merge(p);
      const m = await memOf("core", p.target.id);
      check("both Kern: the target's unreviewed core takes the adopted source's seed (both ladder dates); the source's row muted", !!m && m.phase !== "new" && !m.muted
        && js(m.ladderDueDate) === js(LADDER.ladderDueDate) && js(m.nextReviewDate) === js(LADDER.nextReviewDate) && (await memOf("core", p.source.id))?.muted === true, m);
      const again = await replayUnit(p.u, "core", p.target.id, await unitEvents(p.u, { kind: "core", id: p.target.id }), NOW);
      check("… a later replay agrees (unchanged)", again.outcome === "unchanged", again.outcome);

      // an adopted source never graded on the ladder (its row unreviewed): the merge seeds the target's core all the same,
      // so a later replay finds what the merge wrote
      const n = await pair("Varianz", { kern: true }, { ...LADDER, lastGradedAt: null });
      await fact(n.u, n.target, ...DEF);
      await row(n.u, n.target, "core", n.target.id, FRESH);
      await row(n.u, n.source, "core", n.source.id, { ...FRESH, ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20) });
      await merge(n);
      const mn = await memOf("core", n.target.id), later0 = await replayUnit(n.u, "core", n.target.id, [], NOW);
      check("an unreviewed adopted source: the target's core takes its seed at the merge (both ladder dates); a later replay agrees", !!mn
        && js([mn.ladderDueDate, mn.nextReviewDate]) === js([LADDER.ladderDueDate, LADDER.nextReviewDate]) && later0.outcome === "unchanged", { mn, later0: later0.outcome });

      const q = await pair("Varianz", { kern: true }, { kern: true });
      await fact(q.u, q.target, ...DEF);
      await row(q.u, q.target, "core", q.target.id, FRESH);
      await row(q.u, q.source, "core", q.source.id, { stability: 21, lastReviewAt: date(T0 - 10) });
      await merge(q);
      const later = await replayUnit(q.u, "core", q.target.id, [], NOW);
      check("counter: a team Kern source brings no seed — the target's core stays a new unit", (await memOf("core", q.target.id))?.phase === "new" && later.outcome !== "missing"
        && (await memOf("core", q.source.id))?.muted === true);

      const u = await W.mkUser();
      const [lA, lB, lC] = [await lecture(u, "VL 1 Lagemaße", 40), await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 5 Streuung und Stichprobe", 9)];
      const [cU, cT, cS] = [await concept(u, lA, "Varianz"), await concept(u, lB, "Varianz"), await concept(u, lC, "Varianz", LADDER)];
      await fact(u, cS, ...DEF);   // it moves on with the core: S → T → U
      await row(u, cS, "core", cS.id, { stability: 21, lastReviewAt: date(T0 - 10), ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20) });
      const edge = (from: { id: string }, to: { id: string }) => prisma.conceptEdge.create({ data: { userId: u, fromId: from.id, toId: to.id, type: "SAME_AS", basis: "name", origin: "linker",
        status: "proposed", fromModule: MOD.moduleCode, toModule: MOD.moduleCode } });
      const [eST, eTU] = [await edge(cS, cT), await edge(cT, cU)];
      const first = await merge({ u, e: eST }), second = await merge({ u, e: eTU });
      const mU = await memOf("core", cU.id);
      const chain = await replayUnit(u, "core", cU.id, [], NOW);
      const mU2 = await memOf("core", cU.id);
      check("a chain of two merges: the adopted core row moves on to the older concept, and its next replay seeds from that ladder (never a new unit)",
        first.status === "applied" && second.status === "applied" && !!mU && !mU.muted && chain.outcome !== "missing" && mU2?.phase !== "new"
        && js(mU2?.ladderDueDate) === js(LADDER.ladderDueDate) && js(mU2?.nextReviewDate) === js(LADDER.nextReviewDate), { mU2, first: first.status, second: second.status });
    }

    // §4 his twin answers (P11) are the moved core row's history: the twin keeps its concept and question, its targets and
    // lecture follow (r2 DS-01), so a later replay of the target's core agrees and outlives the source's lecture
    console.log("§4 his twin answers follow the core");
    {
      const p = await pair("Varianz", {}, LADDER);
      await fact(p.u, p.source, ...DEF);
      await row(p.u, p.source, "core", p.source.id, { stability: 21, lastReviewAt: date(T0 - 10), ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20) });
      const twin = await prisma.conceptItem.create({ data: { userId: p.u, ...MOD, lectureId: p.l5.id, conceptId: p.source.id, legacyQuestionId: "q-twin-1", family: "deep", lane: "depth",
        depth: 1, form: "explain", gradingMode: "legacy", authorRole: "legacy", text: "Erkläre, was die Varianz misst.", secret: js({ family: "deep", elements: [], ruleOut: null }),
        targets: tg({ cores: [p.source.id], primary: { kind: "core", id: p.source.id } }), dedupeKey: "legacy:q-twin-1", status: "live" } });
      await answer(p.u, twin.id, T0 - 3, { grader: "deep", recall: 0, mastery: 20, confidence: "sure", climbContext: "spaced" });
      const lapse = await replayUnit(p.u, "core", p.source.id, await unitEvents(p.u, { kind: "core", id: p.source.id }), NOW);
      const before = await memOf("core", p.source.id);
      await merge(p);
      const [t, m] = [await prisma.conceptItem.findUniqueOrThrow({ where: { id: twin.id } }), await memOf("core", p.target.id)];
      const events = await unitEvents(p.u, { kind: "core", id: p.target.id });
      const again = await replayUnit(p.u, "core", p.target.id, events, NOW);
      check("the twin keeps its concept and question; its core and lecture are the target's", t.conceptId === p.source.id && t.legacyQuestionId === "q-twin-1"
        && js(JSON.parse(t.targets).cores) === js([p.target.id]) && JSON.parse(t.targets).primary?.id === p.target.id && t.lectureId === p.l2.id);
      check("the moved core row keeps his lapse; a replay over the target's real history agrees (unchanged)", lapse.outcome === "replayed" && (before?.lapses ?? 0) >= 1
        && m?.lapses === before?.lapses && events.length === 1 && again.outcome === "unchanged" && (await unitEvents(p.u, { kind: "core", id: p.source.id })).length === 0,
        { lapse: lapse.outcome, again: again.outcome, events: events.length, m });
      await deleteLecture(p.u, p.l5.id, NOW);
      check("deleting the source's lecture keeps the twin, his answer and the core's history", (await prisma.conceptItem.count({ where: { id: twin.id } })) === 1
        && (await prisma.conceptAttempt.count({ where: { userId: p.u } })) === 1 && (await unitEvents(p.u, { kind: "core", id: p.target.id })).length === 1);
    }

    // §5 the exam layer neither places nor counts a conflicted fact's row (r2 SPEC-01): its dates wait for his pick
    console.log("§5 the exam layer skips a conflicted fact's row");
    {
      const u = await W.mkUser();
      const c = await concept(u, await lecture(u, "VL 2 Streuungsmaße", 30), "Varianz");
      const ok = await fact(u, c, ...DEF, { tier: "T2" });
      const torn = await fact(u, c, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.", { tier: "T2", status: "conflicted" });
      const [rOk, rTorn] = [await row(u, c, "fact", ok.id, SWEEP), await row(u, c, "fact", torn.id, SWEEP)];
      const exam = await prisma.exam.create({ data: { userId: u, ...{ semester: MOD.semester, subjectMain: MOD.subjectMain }, label: "Klausur", date: date(T0 + 18) } });
      await recomputeUserWindows(u, NOW);
      const [a, b] = [await prisma.conceptMemory.findUniqueOrThrow({ where: { id: rOk.id } }), await prisma.conceptMemory.findUniqueOrThrow({ where: { id: rTorn.id } })];
      check("the teachable fact's sweep is placed for the exam; the conflicted one's row stays as it was", a.examId === exam.id && !!a.nextReviewDate
        && b.examId === null && b.nextReviewDate === null && b.version === rTorn.version, { a: [a.examId, a.nextReviewDate], b: [b.examId, b.nextReviewDate] });
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-10): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
