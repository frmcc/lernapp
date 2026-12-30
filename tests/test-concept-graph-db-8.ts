// @suite conceptgraphdb
// P15 review fixes, part 2 — `concept-merge-apply.ts › applyMerge` and what it leaves to the planner and a lecture delete,
// on a throwaway SQLite (tests/team-upload-harness.ts › openWorld; no model call). Statistics only („Statistik I“).
// SECTIONS (grep "  // §"): §1 the tier and row of what stands · §2 a REFINE checked by code · §3 a conflict waits for his
// pick · §4 a source lecture deleted · §5 Kern routes never name the target · §6 an adopted core row onto the target
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const DATES = ["phase", "stability", "reps", "lastReviewAt", "ladderDueDate", "nextReviewDate", "examId", "windowDay"] as const;

async function main() {
  const W = await openWorld("concept-graph-db-8");
  const { prisma } = W;
  try {
    // [owner, 2026-10-20] the graph's visible half is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [S, { applyMerge }, { loadPlanData }, { keepConflictFact }, { deleteLecture }, { replayUnit }, { unitEvents }, { berlinDateOfDay, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-plan-load"),
      import("../src/lib/concepts/concept-tracking"), import("../src/lib/concepts/concept-store"), import("../src/lib/concepts/concept-memory-replay"),
      import("../src/lib/concepts/concept-memory-events"), import("../src/lib/concepts/concept-days")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    let seq = 0;
    const lecture = (u: string, title: string, ago: number) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...MOD, title, lane: "team", buildState: "ready", createdAt: date(T0 - ago) } });
    type C = { id: string; lectureId: string };
    const concept = (u: string, l: { id: string }, name: string, extra: object = {}) => prisma.concept.create({
      data: { userId: u, lectureId: l.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built", ...extra },
    });
    const fact = (u: string, c: C, type: string, facet: string, value: string, text: string, extra: object = {}) => prisma.conceptFact.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type, facet, subject: "Varianz", value, text, anchor: text, page: seq % 9 + 1,
        status: "verified", match: "exact", tier: "T1", ...extra },
    });
    const row = (u: string, c: C, unitKind: string, unitId: string, extra: object = {}) => prisma.conceptMemory.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, ...MOD, unitKind, unitId, tier: "T1", phase: "review", reps: 3, stability: 6, lastReviewAt: date(T0 - 5),
        ladderDueDate: date(T0 + 3), nextReviewDate: date(T0 + 3), ...extra },
    });
    const memOf = (unitKind: string, unitId: string) => prisma.conceptMemory.findFirst({ where: { unitKind, unitId } });
    const factOf = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id } });
    /** His two lectures of the module, a unit on each (target VL 2, source VL 5), the proposal. */
    const pair = async (name: string, t: object = {}, s: object = {}) => {
      const u = await W.mkUser();
      const l2 = await lecture(u, "VL 2 Streuungsmaße", 30), l5 = await lecture(u, "VL 5 Streuung und Stichprobe", 9);
      const target = await concept(u, l2, name, t), source = await concept(u, l5, name, s);
      const e = await prisma.conceptEdge.create({ data: { userId: u, fromId: source.id, toId: target.id, type: "SAME_AS", basis: "name", origin: "linker", status: "proposed",
        fromModule: MOD.moduleCode, toModule: MOD.moduleCode } });
      return { u, l2, l5, target, source, e };
    };
    /** His tap and the merge's resolve with the reviser's REFINE / CONFLICT pairs (keys E# → the target's, F# → the source's). */
    const merge = async (p: { u: string; e: { id: string } }, keyMap: Record<string, string> = {}, refine: [string, string][] = [], conflict: [string, string][] = []) => {
      await S.acceptMerge(p.u, p.e.id, NOW);
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: p.u, kind: "merge" }, orderBy: { createdAt: "desc" } });
      const reply = { refine: refine.map(([newKey, oldKey]) => ({ newKey, oldKey, note: "genauer" })), conflict: conflict.map(([newKey, oldKey]) => ({ newKey, oldKey, note: "n − 1?" })), distinct: [] };
      return applyMerge(p.u, JSON.parse(run.input), Object.keys(keyMap).length ? [{ part: 1, reply, keyMap }] : [], { taskId: `task-${++seq}`, now: NOW });
    };
    const DEF = ["definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."] as const;

    // §1 a merge never takes a studied fact out of study: what stands takes the stronger tier and a row (COR-01)
    console.log("§1 the tier and row of what stands");
    {
      const p = await pair("Varianz");
      const orig = await fact(p.u, p.target, ...DEF, { tier: "T3" });   // library-only: no row
      const dup = await fact(p.u, p.source, ...DEF);
      const r = await row(p.u, p.source, "fact", dup.id);
      const out = await merge(p);
      const [o, d, m] = [await factOf(orig.id), await factOf(dup.id), await memOf("fact", orig.id)];
      check("a T3 original of a T1 duplicate → T1, with the duplicate's row (dates and state kept)", out.status === "applied" && out.duplicates === 1 && o.tier === "T1"
        && d.status === "duplicate" && !!m && !m.muted && m.conceptId === p.target.id && js(DATES.map((k) => m[k])) === js(DATES.map((k) => r[k])) && !(await memOf("fact", dup.id)), [o.tier, m]);
      check("… and studied: one unmuted fact row", (await prisma.conceptMemory.count({ where: { userId: p.u, unitKind: "fact", muted: false } })) === 1);

      const q = await pair("Standardabweichung");
      const old = await fact(q.u, q.target, "property", "conditions", "n − 1", "Die Stichproben-Standardabweichung teilt durch n − 1.");
      const rOld = await row(q.u, q.target, "fact", old.id);
      const neu = await fact(q.u, q.source, "property", "conditions", "n − 1, erwartungstreu", "Mit n − 1 schätzt sie die Populationsstreuung erwartungstreu.", { tier: "T3" });
      const o2 = await merge(q, { E1: old.id, F1: neu.id }, [["F1", "E1"]]);
      const [n2, old2, mNew] = [await factOf(neu.id), await factOf(old.id), await memOf("fact", neu.id)];
      check("a T3 fact refining a T1 one → T1, the old row moved onto it (dates kept), the old fact retired", o2.refined === 1 && n2.tier === "T1" && n2.refinesId === old.id
        && old2.status === "retired" && !!mNew && !mNew.muted && js(DATES.map((k) => mNew[k])) === js(DATES.map((k) => rOld[k])) && !(await memOf("fact", old.id)), [n2.tier, mNew]);

      const w = await pair("Median");
      const wo = await fact(w.u, w.target, "property", "conditions", "ordinal", "Der Median setzt Ordinalskalenniveau voraus.");
      await row(w.u, w.target, "fact", wo.id);
      const wn = await fact(w.u, w.source, "property", "conditions", "mindestens ordinal", "Der Median braucht mindestens ordinalskalierte Daten.", { tier: "T2" });
      await row(w.u, w.source, "fact", wn.id, { tier: "T2", sweepOnly: true, phase: "new", reps: 0, lastReviewAt: null, ladderDueDate: null, nextReviewDate: null });
      await merge(w, { E1: wo.id, F1: wn.id }, [["F1", "E1"]]);
      const wr = await memOf("fact", wn.id);
      check("a sweep-only T2 refinement of a T1 fact → spaced T1, dated again (both dates); the old row muted", (await factOf(wn.id)).tier === "T1" && wr?.tier === "T1"
        && wr.sweepOnly === false && !wr.muted && !!wr.ladderDueDate && !!wr.nextReviewDate && (await memOf("fact", wo.id))?.muted === true, wr);

      const c = await pair("Modus");
      const co = await fact(c.u, c.target, ...DEF);
      const rc = await row(c.u, c.target, "fact", co.id);
      const cd = await fact(c.u, c.source, ...DEF, { tier: "T3" });
      await merge(c);
      const cr = await memOf("fact", co.id);
      check("counter: a T1 original keeps its tier and its own row; the T3 duplicate stays T3", (await factOf(co.id)).tier === "T1" && (await factOf(cd.id)).tier === "T3"
        && !!cr && js(DATES.map((k) => cr[k])) === js(DATES.map((k) => rc[k])) && cr.version === rc.version);
    }

    // §2 a REFINE only between two facts of the same TYPE and FACET (COR-02)
    console.log("§2 a REFINE checked by code");
    {
      const p = await pair("Standardabweichung");
      const def = await fact(p.u, p.target, "definition", "definition", "Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.");
      const ex = await fact(p.u, p.source, "example", "example", "2", "Für die Werte 2, 4 und 6 beträgt die Standardabweichung 2.");
      const out = await merge(p, { E1: def.id, F1: ex.id }, [["F1", "E1"]]);
      const [d, e] = [await factOf(def.id), await factOf(ex.id)];
      check("a REFINE across type and facet → code's decision (added), a warning; the definition stays", out.refined === 0 && out.added === 1 && d.status === "verified" && d.revTo === null
        && e.conceptId === p.target.id && e.refinesId === null && out.warnings.some((w) => /REFINE .*not the same TYPE and FACET/.test(w)), out.warnings);
      const q = await pair("Varianz");
      const a = await fact(q.u, q.target, "property", "conditions", "n", "Die Varianz teilt durch n.");
      const b = await fact(q.u, q.source, "property", "conditions", "n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      const o2 = await merge(q, { E1: a.id, F1: b.id }, [["F1", "E1"]]);
      check("counter: the same TYPE and FACET → refined, the old one retired", o2.refined === 1 && (await factOf(a.id)).status === "retired" && (await factOf(b.id)).refinesId === a.id);
      // (r2 RQ-04) the same TYPE, another FACET: still code's decision — the FACET half of the gate
      const f = await pair("Median");
      const cond = await fact(f.u, f.target, "property", "conditions", "ordinal", "Der Median setzt Ordinalskalenniveau voraus.");
      const meas = await fact(f.u, f.source, "property", "measured_by", "mittlerer Rang", "Der Median wird über den mittleren Rang bestimmt.");
      const cue = await prisma.conceptItem.create({ data: { userId: f.u, ...MOD, lectureId: f.l2.id, conceptId: f.target.id, family: "reverse_cue", lane: "quick", text: "Welches Skalenniveau setzt der Median voraus?",
        secret: js({ family: "reverse_cue" }), targets: js({ facts: [cond.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: cond.id } }), dedupeKey: `q:1:${cond.id}`, status: "live" } });
      const o3 = await merge(f, { E1: cond.id, F1: meas.id }, [["F1", "E1"]]);
      const [c3, m3] = [await factOf(cond.id), await factOf(meas.id)];
      check("a REFINE between two property facts of other facets → code's decision (added), a warning; the old one neither retired nor stale", o3.refined === 0
        && o3.added === 1 && c3.status === "verified" && c3.revTo === null && m3.conceptId === f.target.id && m3.refinesId === null
        && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: cue.id } })).status === "live"
        && o3.warnings.some((w) => /REFINE .*not the same TYPE and FACET \(property\/measured_by vs property\/conditions\)/.test(w)), o3.warnings);
    }

    // §3 a merge's CONFLICT: both rows keep their dates, the planner skips them until his pick (SPEC-02)
    console.log("§3 a conflict waits for his pick");
    {
      const p = await pair("Varianz", { cardKind: "Definition" }, { cardKind: "Definition" });
      const old = await fact(p.u, p.target, "property", "computed_by", "durch n", "Die Varianz teilt durch n.");
      const neu = await fact(p.u, p.source, "property", "computed_by", "durch n − 1", "Die Varianz teilt durch n − 1.");
      const [ro, rn] = [await row(p.u, p.target, "fact", old.id, { ladderDueDate: date(T0), nextReviewDate: date(T0) }), await row(p.u, p.source, "fact", neu.id, { ladderDueDate: date(T0), nextReviewDate: date(T0) })];
      const planned = async () => (await loadPlanData(p.u, NOW, T0)).rows.map((r) => r.unitId).filter((id) => id === old.id || id === neu.id).sort();
      const before = await planned();
      const out = await merge(p, { E1: old.id, F1: neu.id }, [], [["F1", "E1"]]);
      const [mo, mn] = [await memOf("fact", old.id), await memOf("fact", neu.id)];
      check("both conflicted; their rows unmuted with both dates kept; neither planned", out.conflicts === 1 && before.length === 2 && (await planned()).length === 0
        && [mo, mn].every((m) => !!m && !m.muted) && js([mo?.ladderDueDate, mn?.nextReviewDate]) === js([ro.ladderDueDate, rn.nextReviewDate]));
      await keepConflictFact(p.u, neu.id, NOW);
      check("his pick: the kept side planned again from its own row, the other one's row muted", js(await planned()) === js([neu.id]) && (await memOf("fact", old.id))?.muted === true
        && (await factOf(neu.id)).status === "verified");
    }

    // §4 a merge moves the source's items onto the target's lecture: deleting the source lecture keeps them (DS-01)
    console.log("§4 a source lecture deleted");
    {
      const p = await pair("Standardabweichung", { kern: true, cardKind: "Definition" }, { kern: true, cardKind: "Definition" });
      await row(p.u, p.target, "core", p.target.id, { phase: "new", reps: 0, lastReviewAt: null });
      await row(p.u, p.source, "core", p.source.id);
      const tg = (cores: string[]) => js({ facts: [], sets: [], cores, procedures: [], edges: [], primary: { kind: "core", id: cores[0] } });
      const it = await prisma.conceptItem.create({ data: { userId: p.u, ...MOD, lectureId: p.l5.id, conceptId: p.source.id, family: "deep", lane: "depth", depth: 1, form: "explain",
        text: "Erkläre, was die Standardabweichung misst.", secret: js({ family: "deep" }), targets: tg([p.source.id]), dedupeKey: `d:${p.source.id}:1`, status: "live" } });
      const sib = await concept(p.u, p.l5, "Streuung");
      const other = await prisma.conceptItem.create({ data: { userId: p.u, ...MOD, lectureId: p.l5.id, conceptId: sib.id, family: "deep", lane: "depth", depth: 1, form: "contrast",
        text: "Grenze Streuung und Standardabweichung ab.", secret: js({ family: "deep" }), targets: tg([sib.id, p.source.id]), dedupeKey: `d:${sib.id}:1`, status: "live" } });
      for (const [i, d] of [T0 - 8, T0 - 6, T0 - 2].entries()) {
        await prisma.conceptAttempt.create({ data: { userId: p.u, itemId: it.id, clientAttemptId: `c${i}`, studyDay: d, submittedAt: date(d), status: "graded", verdict: "pass", mode: "practice",
          recall: 2, climbContext: i ? "spaced" : "intake", grader: "deep", signalSentAt: date(d + 1) } });
      }
      await merge(p);
      const [i1, o1] = [await prisma.conceptItem.findUniqueOrThrow({ where: { id: it.id } }), await prisma.conceptItem.findUniqueOrThrow({ where: { id: other.id } })];
      check("the source's item → the target and its lecture; a sibling's item keeps its own", i1.conceptId === p.target.id && i1.lectureId === p.l2.id
        && o1.conceptId === sib.id && o1.lectureId === p.l5.id && JSON.parse(o1.targets).cores.includes(p.target.id));
      const core = await memOf("core", p.target.id);
      await deleteLecture(p.u, p.l5.id, NOW);
      const left = await prisma.conceptItem.count({ where: { userId: p.u, conceptId: p.target.id } }), attempts = await prisma.conceptAttempt.count({ where: { userId: p.u } });
      const again = await replayUnit(p.u, "core", p.target.id, await unitEvents(p.u, { kind: "core", id: p.target.id }), NOW);
      const after = await memOf("core", p.target.id);
      check("deleting the source's lecture keeps the target's item, his attempts and the core's history", left === 1 && attempts === 3 && (core?.reps ?? 0) >= 3
        && again.outcome === "unchanged" && after?.reps === core?.reps && after?.phase === core?.phase, { left, attempts, again: again.outcome, core: core?.reps });
    }

    // §5 a merge never leaves a Kern route naming the target itself (RQ-02)
    console.log("§5 Kern routes never name the target");
    {
      const p = await pair("t-Test", {}, { kern: true, depth: 2, depthRoute: "contrast_pair" });
      await prisma.concept.update({ where: { id: p.source.id }, data: { depthRoutePartnerId: p.target.id } });
      await row(p.u, p.source, "core", p.source.id);
      const out = await merge(p);
      const t = await prisma.concept.findUniqueOrThrow({ where: { id: p.target.id } });
      check("a Kern source routed to its non-Kern target: carried, its route partner cleared", out.kern && t.kern && t.depth === 2 && t.depthRoute === "contrast_pair" && t.depthRoutePartnerId === null, t.depthRoutePartnerId);
      const q = await pair("z-Test", { kern: true, depth: 3, depthRoute: "contrast_pair", version: 5 }, { kern: true });
      await prisma.concept.update({ where: { id: q.target.id }, data: { depthRoutePartnerId: q.source.id } });
      await row(q.u, q.target, "core", q.target.id);
      await merge(q);
      const tq = await prisma.concept.findUniqueOrThrow({ where: { id: q.target.id } });
      check("a Kern target routed to its source: no partner, its dial stands, version + 1 (writeDepth's rule)", tq.depthRoutePartnerId === null && tq.depth === 3
        && tq.depthRoute === "contrast_pair" && tq.version === 6, [tq.depthRoutePartnerId, tq.version]);
    }

    // §6 an adopted ladder Kern source onto a coreless target: its core row moves there, its ladder seed with it (DS-02)
    console.log("§6 an adopted core row onto the target");
    {
      const LADDER = { lane: "ladder", tracked: true, trackedReason: "user", level: 4, phase: "review", lastGradedAt: date(T0 - 10), ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20),
        dialsAdoptedAt: date(T0 - 9), kern: true, depth: 3, depthPasses: 1 };
      const p = await pair("Varianz", {}, LADDER);
      await fact(p.u, p.source, ...DEF);   // a core to ask: the target's Kern core rule after the merge keeps its core row live (r2)
      const src = await row(p.u, p.source, "core", p.source.id, { stability: 21, lastReviewAt: date(T0 - 10), ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20) });
      await merge(p);
      const m = await memOf("core", p.target.id);
      check("the source's core row is the target's now: phase, stability, reps and both instants kept", !!m && !m.muted && m.conceptId === p.target.id
        && js(DATES.map((k) => m[k])) === js(DATES.map((k) => src[k])) && !(await memOf("core", p.source.id)) && (await prisma.concept.findUniqueOrThrow({ where: { id: p.target.id } })).kern, m);
      const later = await replayUnit(p.u, "core", p.target.id, [], NOW);
      const m2 = await memOf("core", p.target.id);
      check("a later replay seeds from the adopted source's ladder (never a new unit)", later.outcome !== "missing" && m2?.phase !== "new"
        && js(m2?.ladderDueDate) === js(LADDER.ladderDueDate) && js(m2?.nextReviewDate) === js(LADDER.nextReviewDate), m2);
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-8): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
