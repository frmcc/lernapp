// @suite conceptgraphdb
// P15 — the review of review round 2 (2026-10-14): what a merge does with the rows of the fact that stands
// (`concept-merge-units.ts › moveMemoryRows`), each finding with its counter-case, on a throwaway SQLite
// (tests/team-upload-harness.ts › openWorld; no model call). Statistics only („Statistik I“).
// SECTIONS (grep "  // §"): §1 a copy he muted gives nothing · §2 a fact repeated in three lectures, a chain · §3 a
// sweep-only row turned spaced is planned · §4 a studied row parked on a fact without one by rule · §5 the guards of the
// row rule · §6 old demotions stay old. Seeds, the ReviewLog, the exam layer: tests/test-concept-graph-db-13.ts.
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const W = await openWorld("concept-graph-db-12");
  const { prisma } = W;
  try {
    // [owner, 2026-10-20] the graph's visible half is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [S, { applyMerge }, { loadPlanData }, { fetchDayPlan }, { replayUnit }, { applyTracking }, { recomputeUserWindows }, { berlinDateOfDay, berlinDayNumber, studyDayNumber },
      { pairKeyOf }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-plan-load"),
      import("../src/lib/concepts/concept-plan-queries"), import("../src/lib/concepts/concept-memory-replay"), import("../src/lib/concepts/concept-tracking"),
      import("../src/lib/concepts/concept-dial-schedule"), import("../src/lib/concepts/concept-days"), import("../src/lib/concepts/concept-memory-store")]);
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
    /** His reverse cue on fact `f`, answered on `days` (right, except the days in `wrong`). */
    const studied = async (u: string, c: C, f: { id: string }, days: number[], wrong: number[] = []) => {
      const it = await prisma.conceptItem.create({ data: { userId: u, ...MOD, lectureId: c.lectureId, conceptId: c.id, family: "reverse_cue", lane: "quick", text: "Wie heißt die mittlere quadrierte Abweichung?",
        secret: js({ family: "reverse_cue" }), targets: tg({ facts: [f.id], primary: { kind: "fact", id: f.id } }), dedupeKey: `q:${++seq}:${f.id}`, status: "live" } });
      for (const [i, d] of days.entries()) {
        await prisma.conceptAttempt.create({ data: { userId: u, itemId: it.id, clientAttemptId: `ca-${++seq}`, studyDay: d, submittedAt: new Date(date(d).getTime() + 36e6), signalSentAt: date(d + 1),
          gradedAt: date(d), status: "graded", verdict: wrong.includes(d) ? "wrong" : "correct", grader: "code", climbContext: i ? "spaced" : "intake" } });
      }
    };
    const memOf = (unitKind: string, unitId: string) => prisma.conceptMemory.findFirst({ where: { unitKind, unitId } });
    const factOf = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id } });
    const day = (d: Date | null | undefined) => (d ? studyDayNumber(d) : null);
    /** A date column's day (stored as Berlin midnight: `berlinDateOfDay`). */
    const dayCol = (d: Date | null | undefined) => (d ? berlinDayNumber(d) : null);
    const edge = (u: string, from: { id: string }, to: { id: string }) => prisma.conceptEdge.create({ data: { userId: u, fromId: from.id, toId: to.id, type: "SAME_AS", basis: "name",
      origin: "linker", status: "proposed", fromModule: MOD.moduleCode, toModule: MOD.moduleCode } });
    /** Two lectures of the module (target VL 2, source VL 5) and the proposal. */
    const pair = async (name: string, t: object = {}, s: object = {}) => {
      const u = await W.mkUser();
      const l2 = await lecture(u, "VL 2 Streuungsmaße", 30), l5 = await lecture(u, "VL 5 Streuung und Stichprobe", 9);
      const target = await concept(u, l2, name, t), source = await concept(u, l5, name, s);
      return { u, l2, l5, target, source, e: await edge(u, source, target) };
    };
    /** His tap and the merge's resolve by code (no reviser reply); `between` runs after the snapshot, before the apply. */
    const merge = async (p: { u: string; e: { id: string } }, between: () => Promise<unknown> = async () => {}) => {
      const acc = await S.acceptMerge(p.u, p.e.id, NOW);
      if (acc.status !== "accepted") throw new Error(`not accepted: ${acc.status}`);
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: p.u, kind: "merge", periodKey: { startsWith: `merge:${p.e.id}:` } } });
      await between();
      return applyMerge(p.u, JSON.parse(run.input), [], { taskId: `task-${++seq}`, now: NOW });
    };
    const planned = async (u: string, id: string) => (await loadPlanData(u, NOW, T0 + 60)).rows.some((r) => r.unitId === id);
    const DEF = ["definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."] as const;
    const SWEEP = { tier: "T2", sweepOnly: true, phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: null, nextReviewDate: null };
    const brief = (m: { phase: string; reps: number; stability: number; lapses: number } | null) => m && { phase: m.phase, reps: m.reps, stability: +m.stability.toFixed(2), lapses: m.lapses };

    // §1 a copy he muted („Nicht mehr abfragen“) lends the fact that stands no tier, no row and no history (r2 review COR-01)
    console.log("§1 a copy he muted gives nothing");
    {
      const p = await pair("Varianz");
      const orig = await fact(p.u, p.target, ...DEF, { tier: "T3" });   // no row
      const dup = await fact(p.u, p.source, ...DEF, { muted: true });
      await row(p.u, p.source, "fact", dup.id, { muted: true });
      await studied(p.u, p.source, dup, [T0 - 20, T0 - 12, T0 - 4]);
      const out = await merge(p);
      check("a T3 original of a muted copy: still T3 without a row, unplanned; the copy's row stays muted with it", out.status === "applied" && (await factOf(orig.id)).tier === "T3"
        && !(await memOf("fact", orig.id)) && (await memOf("fact", dup.id))?.muted === true && !(await planned(p.u, orig.id)), await memOf("fact", orig.id));

      const q = await pair("Varianz");
      const o2 = await fact(q.u, q.target, ...DEF, { tier: "T2" });
      const r2 = await row(q.u, q.target, "fact", o2.id, SWEEP);
      const d2 = await fact(q.u, q.source, ...DEF, { muted: true });
      await row(q.u, q.source, "fact", d2.id, { muted: true, ladderDueDate: date(T0 + 9), nextReviewDate: date(T0 + 9) });
      await studied(q.u, q.source, d2, [T0 - 20, T0 - 12, T0 - 4]);
      await merge(q);
      const m2 = await memOf("fact", o2.id);
      check("a sweep-only T2 original of a muted studied copy: its row as it was (sweep-only T2, no date, version), unplanned", !!m2 && m2.sweepOnly && m2.tier === "T2"
        && m2.version === r2.version && m2.nextReviewDate === null && (await factOf(o2.id)).tier === "T2" && !(await planned(q.u, o2.id)), m2);

      const k = await pair("Varianz");
      const o3 = await fact(k.u, k.target, ...DEF, { tier: "T3" });
      const d3 = await fact(k.u, k.source, ...DEF);
      await row(k.u, k.source, "fact", d3.id);
      await studied(k.u, k.source, d3, [T0 - 20, T0 - 12, T0 - 4]);
      await merge(k);
      const m3 = await memOf("fact", o3.id);
      check("counter: an unmuted copy lends both — T1, its studied row live and planned", (await factOf(o3.id)).tier === "T1" && m3?.muted === false && m3.phase !== "new"
        && await planned(k.u, o3.id), m3);

      // … nor at a later merge that replays the fact it stood for (P15 visual-check recheck REV-01, RECHK-03; `› familyEvents`):
      // the muted copy (it took in a copy of its own first) merged before a live one, answered wrong or never answered
      const folds: string[] = [];
      for (const answered of [true, false]) {
        const u = await W.mkUser();
        const [K, Z, X, Y] = [["VL 2 Streuungsmaße", 40], ["VL 6 Streuung II", 25], ["VL 5 Streuung und Stichprobe", 30], ["VL 7 Stichprobe", 20]] as const;
        const c = await Promise.all([K, Z, X, Y].map(async ([t, ago]) => concept(u, await lecture(u, t, ago), "Varianz")));
        const T2 = { tier: "T2" }, f = await Promise.all(c.map((x, i) => fact(u, x, ...DEF, i === 2 ? { ...T2, muted: true } : T2)));
        for (const i of [0, 1, 2]) await row(u, c[i], "fact", f[i].id, i === 2 ? { ...T2, muted: true } : T2);
        await row(u, c[3], "fact", f[3].id, { ...T2, reps: 1, stability: 1, lastReviewAt: date(T0 - 2), ladderDueDate: date(T0 + 1), nextReviewDate: date(T0 + 1) });
        await studied(u, c[0], f[0], [T0 - 35, T0 - 28]);
        await studied(u, c[3], f[3], [T0 - 2]);
        if (answered) { await studied(u, c[2], f[2], [T0 - 25, T0 - 21, T0 - 15], [T0 - 25, T0 - 21, T0 - 15]); await studied(u, c[1], f[1], [T0 - 19, T0 - 11], [T0 - 11]); }
        for (const [from, to] of [[1, 2], [2, 0], [3, 0]]) await merge({ u, e: await edge(u, c[from], c[to]) });
        const m = await memOf("fact", f[0].id);
        folds.push(js([brief(m), dayCol(m?.ladderDueDate), dayCol(m?.nextReviewDate), m?.muted]));
      }
      check("a muted copy merged first, a live one second: the original folds its own 2 answers and the live copy's 1 — as if the muted copy and the one it took in were never answered",
        folds[0] === folds[1] && JSON.parse(folds[0])[0]?.reps === 3, folds);
    }

    // §2 a fact repeated in three lectures, merged twice onto one original: the second merge replays the first one's fold
    // too (r2 review DS-01; `› familyEvents`), never the second duplicate's answers alone
    console.log("§2 a fact repeated in three lectures");
    for (const own of [false, true]) {
      const u = await W.mkUser();
      const [l2, l5, l7] = [await lecture(u, "VL 2 Streuungsmaße", 40), await lecture(u, "VL 5 Streuung und Stichprobe", 30), await lecture(u, "VL 7 Stichprobe", 20)];
      const [K, X, Y] = [await concept(u, l2, "Varianz"), await concept(u, l5, "Varianz"), await concept(u, l7, "Varianz")];
      // T2 facts (one right answer introduces them), every answer right on its own day: a fold over all of them has reps = answers
      const orig = await fact(u, K, ...DEF, { tier: own ? "T2" : "T3" });
      if (own) { await row(u, K, "fact", orig.id, { tier: "T2" }); await studied(u, K, orig, [T0 - 35, T0 - 28]); }
      const x = await fact(u, X, ...DEF, { tier: "T2" }), y = await fact(u, Y, ...DEF, { tier: "T2" });
      await row(u, X, "fact", x.id, { tier: "T2" });
      await studied(u, X, x, [T0 - 25, T0 - 21, T0 - 15, T0 - 9, T0 - 3]);
      await row(u, Y, "fact", y.id, { tier: "T2", reps: 1, stability: 1, lastReviewAt: date(T0 - 2), ladderDueDate: date(T0 + 1), nextReviewDate: date(T0 + 1) });
      await studied(u, Y, y, [T0 - 2]);
      await merge({ u, e: await edge(u, X, K) });
      const first = brief(await memOf("fact", orig.id));
      await merge({ u, e: await edge(u, Y, K) });
      const m = await memOf("fact", orig.id), second = brief(m);
      check(`${own ? "an original with its own 2 answers" : "a row-less original"}: after the second merge its row folds all ${own ? 8 : 6} answers (it held ${first?.reps} after the first; it read 1 or 3)`,
        !!first && second?.phase === "review" && second.reps === (own ? 8 : 6) && second.reps > first.reps && day(m?.lastReviewAt) === T0 - 2 && !m?.muted, { first, second });
    }

    // … and down a chain (P15 visual-check recheck RECHK-05): X→K, then K→J — the original becomes j's duplicate, so j's
    // row takes the first merge's fold with it
    {
      const u = await W.mkUser();
      const ends = [["VL 1 Lagemaße", 50, [T0 - 45, T0 - 38]], ["VL 2 Streuungsmaße", 40, [T0 - 35, T0 - 28]], ["VL 5 Streuung und Stichprobe", 30, [T0 - 25, T0 - 15, T0 - 5]]] as const;
      const c: C[] = [], f: { id: string }[] = [];
      for (const [title, ago, days] of ends) {
        c.push(await concept(u, await lecture(u, title, ago), "Varianz"));
        f.push(await fact(u, c[c.length - 1], ...DEF, { tier: "T2" }));
        await row(u, c[c.length - 1], "fact", f[f.length - 1].id, { tier: "T2" });
        await studied(u, c[c.length - 1], f[f.length - 1], [...days]);
      }
      await merge({ u, e: await edge(u, c[2], c[1]) });
      await merge({ u, e: await edge(u, c[1], c[0]) });
      const m = await memOf("fact", f[0].id);
      check("a chain X→K→J: j's row folds all 7 answers (its own 2, the original's 2 and the copy's 3 it stood for)", m?.reps === 7 && !m.muted
        && (await factOf(f[1].id)).dupOfId === f[0].id && (await factOf(f[2].id)).dupOfId === f[1].id, brief(m));
    }

    // §3 a sweep-only row the merge turns spaced is planned with both dates (r2 review DS-04, COR-03): its sweep placement
    // goes with the flag, the replay gives it its pristine plan; a sweep-only row stays dateless
    console.log("§3 a sweep-only row turned spaced is planned");
    {
      const EXAM = (u: string) => prisma.exam.create({ data: { userId: u, semester: MOD.semester, subjectMain: MOD.subjectMain, label: "Klausur", date: date(T0 + 18) } });
      const p = await pair("Varianz");
      const x = await EXAM(p.u);
      const orig = await fact(p.u, p.target, ...DEF, { tier: "T2" });
      await row(p.u, p.target, "fact", orig.id, { ...SWEEP, examId: x.id, nextReviewDate: date(T0 + 16) });   // its sweep day placed
      const dup = await fact(p.u, p.source, ...DEF);
      await row(p.u, p.source, "fact", dup.id, { phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: date(T0 + 2), nextReviewDate: date(T0 + 2) });
      await merge(p);
      const m = await memOf("fact", orig.id);
      check("a placed sweep row + an unanswered T1 duplicate → T1 spaced with its pristine plan: both dates on its intake day, the sweep's exam gone", !!m && m.tier === "T1" && !m.sweepOnly
        && !!m.ladderDueDate && js(m.ladderDueDate) === js(m.nextReviewDate) && (dayCol(m.ladderDueDate) ?? 0) >= T0 && m.examId === null && await planned(p.u, orig.id), m);
      await recomputeUserWindows(p.u, NOW);
      const later = await memOf("fact", orig.id);
      check("… and the exam layer leaves its ladder day alone (rule 4: the pristine plan)", js(later?.ladderDueDate) === js(m?.ladderDueDate) && (dayCol(later?.nextReviewDate) ?? 0) >= T0, later);

      const q = await pair("Varianz");
      const x2 = await EXAM(q.u);
      const o2 = await fact(q.u, q.target, ...DEF, { tier: "T2" });
      await row(q.u, q.target, "fact", o2.id, { ...SWEEP, examId: x2.id, ladderDueDate: date(T0 - 30), nextReviewDate: date(T0 + 16) });   // demoted: its old plan kept
      const d2 = await fact(q.u, q.source, ...DEF);
      await row(q.u, q.source, "fact", d2.id, { phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: date(T0 + 2), nextReviewDate: date(T0 + 2) });
      await merge(q);
      await recomputeUserWindows(q.u, NOW);
      const m2 = await memOf("fact", o2.id);
      check("a demoted sweep row (its old plan 30 days back) turned spaced: planned anew, never overdue at once after the exam layer", !!m2 && !m2.sweepOnly
        && (dayCol(m2.ladderDueDate) ?? 0) >= T0 && (dayCol(m2.nextReviewDate) ?? 0) >= T0, m2);

      const z = await pair("Varianz");
      const o3 = await fact(z.u, z.target, ...DEF);
      await row(z.u, z.target, "fact", o3.id, { phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: null, nextReviewDate: date(T0 + 5) });   // its plan lost
      const d3 = await fact(z.u, z.source, ...DEF);
      await row(z.u, z.source, "fact", d3.id, { phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: date(T0 + 2), nextReviewDate: date(T0 + 2) });
      await merge(z);
      const m3 = await memOf("fact", o3.id);
      check("a spaced original without its pristine plan (its next day kept) gets one from the merge's replay: both dates", !!m3?.ladderDueDate
        && js(m3.ladderDueDate) === js(m3.nextReviewDate), m3);

      const u = await W.mkUser();
      const c = await concept(u, await lecture(u, "VL 2 Streuungsmaße", 30), "Varianz");
      const f = await fact(u, c, ...DEF, { tier: "T2" });
      const r = await row(u, c, "fact", f.id, SWEEP);
      const again = await replayUnit(u, "fact", f.id, [], NOW);
      check("counter: a sweep-only row without a date replays unchanged (no date until its sweep day)", again.outcome === "unchanged"
        && (await memOf("fact", f.id))?.version === r.version);
    }

    // §4 a studied row parked on the fact that stands where it has none by rule (r2 review DS-05): muted there, dates kept, so
    // his reversing tap brings it back — never a brand-new unit
    console.log("§4 a studied row parked on a fact without one by rule");
    {
      const p = await pair("Varianz");
      const orig = await fact(p.u, p.target, ...DEF, { muted: true });   // he muted it: no row
      const dup = await fact(p.u, p.source, ...DEF);
      await row(p.u, p.source, "fact", dup.id, { ladderDueDate: date(T0 + 9), nextReviewDate: date(T0 + 9) });
      await studied(p.u, p.source, dup, [T0 - 20, T0 - 12, T0 - 8, T0 - 4]);
      await merge(p);
      const parked = brief(await memOf("fact", orig.id));
      check("a fact he muted: the studied row parked on it, muted, unplanned", (await memOf("fact", orig.id))?.muted === true && !(await planned(p.u, orig.id)) && parked?.phase === "review", parked);
      const back = await applyTracking(p.u, { target: "fact", id: orig.id, action: "unmute" }, NOW);
      const m = await memOf("fact", orig.id);
      check("…„Wieder abfragen“ brings that studied row back (its reps and stability), planned — not a new unit", js(brief(m)) === js(parked) && m?.muted === false
        && await planned(p.u, orig.id), { back, m: brief(m), parked });

      const k = await pair("Varianz", { kern: true });
      const def = await fact(k.u, k.target, ...DEF);   // the Kern's sole core fact: its core row carries it
      await row(k.u, k.target, "core", k.target.id);
      const d2 = await fact(k.u, k.source, ...DEF);
      await row(k.u, k.source, "fact", d2.id, { ladderDueDate: date(T0 + 9), nextReviewDate: date(T0 + 9) });
      await studied(k.u, k.source, d2, [T0 - 20, T0 - 12, T0 - 8, T0 - 4]);
      await merge(k);
      const kept = brief(await memOf("fact", def.id));
      check("the Kern's sole core fact: the studied row parked on it, muted beside the live core", (await memOf("fact", def.id))?.muted === true && kept?.phase === "review"
        && (await memOf("core", k.target.id))?.muted === false, kept);
      await applyTracking(k.u, { target: "concept", id: k.target.id, action: "unplan" }, NOW);
      const m2 = await memOf("fact", def.id);
      check("…„Aus dem Kern nehmen“ brings that studied row back, planned", js(brief(m2)) === js(kept) && m2?.muted === false && await planned(k.u, def.id), brief(m2));
    }

    // §5 the guards of the row rule (r2 review RQ-05): a keep fact no longer teachable at the apply, a ladder target made
    // Kern by the carry (no core rule runs there), a muted second definition
    console.log("§5 the guards of the row rule");
    {
      const p = await pair("Varianz");
      const orig = await fact(p.u, p.target, ...DEF);
      const dup = await fact(p.u, p.source, ...DEF);
      await row(p.u, p.source, "fact", dup.id);
      await merge(p, () => prisma.conceptFact.update({ where: { id: orig.id }, data: { status: "figure_pending" } }));   // after the snapshot
      check("the fact that stands stopped being teachable after the snapshot: the row parked muted on it, unplanned", (await memOf("fact", orig.id))?.muted === true
        && !(await planned(p.u, orig.id)));

      const l = await pair("Varianz", { lane: "ladder", cardKind: "Definition" }, { kern: true });
      const def = await fact(l.u, l.target, ...DEF);
      const sd = await fact(l.u, l.source, ...DEF);
      await row(l.u, l.source, "fact", sd.id);
      await row(l.u, l.source, "core", l.source.id);
      const out = await merge(l);
      check("a Kern source onto a ladder target without one: the core row carried; the definition, now its sole core, gets the row parked muted (no core rule on a ladder target)",
        out.kern && !!(await memOf("core", l.target.id)) && (await memOf("fact", def.id))?.muted === true && !(await planned(l.u, def.id)), await memOf("fact", def.id));

      const k = await pair("Varianz", { kern: true });
      const one = await fact(k.u, k.target, ...DEF);
      const two = await fact(k.u, k.target, "definition", "definition", "Quadrat der Standardabweichung", "Die Varianz ist das Quadrat der Standardabweichung.", { muted: true });
      await row(k.u, k.target, "fact", two.id, { muted: true });
      await row(k.u, k.target, "core", k.target.id);
      const d3 = await fact(k.u, k.source, ...DEF);
      await row(k.u, k.source, "fact", d3.id);
      await merge(k);
      check("a Kern with a muted second definition: its sole core is the live one, the row parked muted there", (await memOf("fact", one.id))?.muted === true
        && !(await planned(k.u, one.id)) && (await memOf("core", k.target.id))?.muted === false);
    }

    // §6 a merge's writes on sweep-only rows keep their demotion time (r2 review RQ-04): the day's „… wandern in die
    // Klausur-Wiederholung“ never reports a demotion weeks old as new
    console.log("§6 old demotions stay old");
    {
      const p = await pair("Varianz");
      const OLD = { ...SWEEP, ladderDueDate: date(T0 - 30), updatedAt: date(T0 - 20) };
      const orig = await fact(p.u, p.target, ...DEF, { tier: "T2" });
      await row(p.u, p.target, "fact", orig.id, OLD);
      const dup = await fact(p.u, p.source, ...DEF);
      await row(p.u, p.source, "fact", dup.id, { ...OLD, tier: "T1" });
      const added = await fact(p.u, p.source, "property", "measured_by", "quadrierte Abweichungen", "Die Varianz wird aus quadrierten Abweichungen berechnet.");
      await row(p.u, p.source, "fact", added.id, { ...OLD, tier: "T1" });
      const EX = ["example", "example", "4", "Für die Werte 2, 4 und 6 beträgt die Varianz 4."] as const;
      const bare = await fact(p.u, p.target, ...EX, { tier: "T3" });   // no row: the duplicate's moves onto it
      const dupEx = await fact(p.u, p.source, ...EX);
      await row(p.u, p.source, "fact", dupEx.id, { ...OLD, tier: "T1" });
      const N1 = ["property", "conditions", "n − 1", "Die Stichprobenvarianz teilt durch n − 1."] as const;
      const off = await fact(p.u, p.target, ...N1, { muted: true });   // he muted it: the duplicate's row is parked there muted
      const dupN = await fact(p.u, p.source, ...N1);
      await row(p.u, p.source, "fact", dupN.id, { ...OLD, tier: "T1" });
      const z = await concept(p.u, p.l2, "Standardabweichung");   // a partner pair-keyed to the source
      const zr = await row(p.u, z, "fact", (await fact(p.u, z, ...DEF, { subject: "Standardabweichung" })).id, { ...OLD, pairKey: pairKeyOf(z.id, p.source.id) });
      const recent = async () => js((await fetchDayPlan(p.u, NOW)).view?.demotedRecent);
      const before = await recent();
      await merge(p);
      const [mo, ma, mb] = [await memOf("fact", orig.id), await memOf("fact", added.id), await memOf("fact", bare.id)];
      check("a T2 sweep original lifted to T1 (still sweep-only), a moved sweep-only fact, a duplicate's sweep-only row moved onto a row-less original: each keeps its updatedAt, „demoted recently“ unchanged",
        mo?.tier === "T1" && mo.sweepOnly && ma?.conceptId === p.target.id && mb?.sweepOnly === true && !mb.muted
        && js([mo.updatedAt, ma.updatedAt, mb.updatedAt]) === js([OLD.updatedAt, OLD.updatedAt, OLD.updatedAt])
        && before === await recent() && before === js({ t1: 0, t2: 0 }), { mo: mo?.updatedAt, ma: ma?.updatedAt, mb: mb?.updatedAt, before, after: await recent() });
      // P15 visual-check recheck REV-04, RECHK-06: the mute (`concept-merge-rows.ts › muteMemoryRow`) and the pairKey CAS (`› repointPartners`)
      const [md, mp, mz] = [await memOf("fact", dup.id), await memOf("fact", off.id), await prisma.conceptMemory.findUnique({ where: { id: zr.id } })];
      check("the duplicate's sweep-only row muted beside the original, the one parked muted on a fact he muted, the partner's row re-keyed to the target: each keeps its updatedAt",
        md?.muted === true && mp?.muted === true && mz?.pairKey === pairKeyOf(z.id, p.target.id)
        && js([md.updatedAt, mp.updatedAt, mz.updatedAt]) === js([OLD.updatedAt, OLD.updatedAt, OLD.updatedAt]), { md: md?.updatedAt, mp: mp?.updatedAt, mz: [mz?.pairKey, mz?.updatedAt] });
      await applyTracking(p.u, { target: "fact", id: off.id, action: "unmute" }, NOW);
      const back = await memOf("fact", off.id);
      check("…„Wieder abfragen“ on the fact he muted: the parked row back with its old demotion time, „demoted recently“ unchanged", back?.muted === false
        && js(back.updatedAt) === js(OLD.updatedAt) && before === await recent(), { back: back?.updatedAt, after: await recent() });
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-12): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
