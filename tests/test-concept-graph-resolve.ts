// @suite conceptgraphdb
/**
 * P15 — the reviser chain on a database, second file (book §4.4 reviser, §4.6 „merge“, §5.2.5 „Reviser“; the parser and
 * the composer: `tests/test-concept-graph-db-3.ts`): his „Zusammenführen“ on a merge too big for one call (NEW in two
 * halves, `concept-merge-store.ts › acceptMerge`), each part answered as the executor stores it (the keyMap its compose
 * writes, `src/lib/quiz/team-graph-io.ts › reviserBlocks`; the parse), the reviser's reducer that only records
 * (`src/lib/team/team-graph-reducers.ts › reviserReducer`, its degraded onFailed), the merge's `resolve` through
 * `src/lib/team/team-resolve.ts` (`› resolveMerge` → `concept-merge-apply.ts › applyMerge`: both parts applied, a repeat
 * applies nothing), the queue skipping that resolve when a part failed (nothing moved), and `plan_night` restarting a merge
 * whose run applied nothing, leaving an open run alone and offering it again after two runs (`› retryMerges`). A throwaway
 * SQLite (`tests/team-upload-harness.ts › openWorld`), no model call. Statistics only (root rule 12).
 */
// SECTIONS (grep "  // §"): §3 the reducer · §4 resolve · §5 a failed part · §6 the night (§1–§2: tests/test-concept-graph-db-3.ts)
import { parseReviserReply } from "../src/lib/quiz/team-graph-parse";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = JSON.stringify;
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const DAY = 86_400_000;
const block = (name: string, ...lines: string[]) => [`===${name}_START===`, ...lines, `===${name}_END===`].join("\n");
const SUMMARY = block("SUMMARY", "CHECKED: 3");
type TaskT<I> = import("../src/lib/concepts/concept-team-types").TaskRecord<I>;
type ReviserInputT = import("../src/lib/concepts/concept-team-types").ReviserTaskInput;
/** A stored task as a role module types it (the drainer hands it over as is). */
const asTask = <I,>(t: unknown) => t as TaskT<I>;

/** Before the wall clock (a run's createdAt is the database's own time; `retryMerges` counts runs since his decision). */
const ACCEPT = new Date(Date.UTC(2026, 9, 1, 10));
const SUBJ = "Statistik I";

async function dbChecks(W: Awaited<ReturnType<typeof openWorld>>) {
  const { prisma, mkUser } = W;
  const { moduleCodeOf } = await import("../src/lib/concepts/concept-facts");
  const { acceptMerge, mergeInputs, mergeRunInputOf } = await import("../src/lib/concepts/concept-merge-store");
  const { reviserBlocks } = await import("../src/lib/quiz/team-graph-io");
  const { reviserReducer, resolveMerge } = await import("../src/lib/team/team-graph-reducers");
  const { resolveModule } = await import("../src/lib/team/team-resolve");
  const { planNightModule } = await import("../src/lib/team/team-night");
  const runs = await import("../src/lib/concepts/concept-team-runs");
  const Q = await import("../src/lib/concepts/concept-team-queue");
  const { isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
  const CODE = moduleCodeOf(SUBJ);
  let seq = 0;

  /** His module with an older lecture (the target's) and a later one (the source's), the two Varianz cards, their facts —
   *  the target's ten, the source's `extra` fillers in another facet plus three pairs code and the reviser judge — and the
   *  linker's SAME_AS proposal. Facts on pages in snapshot order: part 1 = the first half of the source's facts. */
  async function world(extra: number) {
    const userId = await mkUser();
    const lecture = (title: string, daysBefore: number) => prisma.conceptLecture.create({ data: {
      userId, uploadId: `up-${title}-${++seq}`, semester: 1, subjectMain: SUBJ, title, lane: "team", buildState: "ready", moduleCode: CODE, createdAt: new Date(ACCEPT.getTime() - daysBefore * DAY) } });
    const [la, lb] = [await lecture("Streuungsmaße", 30), await lecture("Varianz und Stichprobe", 2)];
    const concept = (lectureId: string, name: string, daysBefore: number) => prisma.concept.create({ data: {
      userId, lectureId, semester: 1, subjectMain: SUBJ, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built", cardRev: 1,
      moduleCode: CODE, createdAt: new Date(ACCEPT.getTime() - daysBefore * DAY) } });
    const [target, source] = [await concept(la.id, "Varianz", 30), await concept(lb.id, "Varianz", 2)];
    const fact = (conceptId: string, lectureId: string, page: number, type: string, facet: string, subject: string, value: string) => prisma.conceptFact.create({ data: {
      userId, conceptId, lectureId, moduleCode: CODE, handle: `F${page}`, ordinal: page, type, facet, tier: "T1", subject, relation: "ist", value, text: `${subject} ist ${value}`,
      anchor: `Die ${subject} ist ${value}`, page, status: "verified", verifiedBy: "flash" } });
    const t = [await fact(target.id, la.id, 1, "definition", "definition", "Varianz", "die mittlere quadrierte Abweichung"),
      await fact(target.id, la.id, 2, "formula", "properties", "Varianz", "Σ(x − x̄)² / n"), await fact(target.id, la.id, 3, "property", "properties", "Varianz", "nie negativ")];
    for (let i = 4; i <= 10; i++) t.push(await fact(target.id, la.id, i, "example", "example", `Messreihe ${i}`, `ein Beispiel mit ${i} Werten`));
    const half = Math.ceil((extra + 3) / 2) + 1;   // the CONFLICT's fact opens part 2
    const s: Awaited<ReturnType<typeof fact>>[] = [];
    for (let page = 1; page <= extra + 3; page++) {
      s.push(page === 1 ? await fact(source.id, lb.id, page, "definition", "definition", "Varianz", "die mittlere quadrierte Abweichung vom arithmetischen Mittel")
        : page === 2 ? await fact(source.id, lb.id, page, "property", "properties", "Varianz", "nie negativ")
          : page === half ? await fact(source.id, lb.id, page, "formula", "properties", "Varianz", "Σ(x − x̄)² / (n − 1)")
            : await fact(source.id, lb.id, page, "property", "distinction", `Kennwert ${page}`, `von der Varianz verschieden, weil er ${page * 7} Punkte zählt`));
    }
    const memory = (conceptId: string, lectureId: string, unitId: string, due: Date) => prisma.conceptMemory.create({ data: {
      userId, conceptId, lectureId, semester: 1, subjectMain: SUBJ, moduleCode: CODE, unitKind: "fact", unitId, tier: "T1", phase: "review", stability: 12, reps: 2,
      ladderDueDate: due, nextReviewDate: new Date(due.getTime() + DAY) } });
    const dueDup = new Date(ACCEPT.getTime() + 3 * DAY), dueAdd = new Date(ACCEPT.getTime() + 5 * DAY);
    await memory(source.id, lb.id, s[1].id, dueDup);
    await memory(source.id, lb.id, s[2].id, dueAdd);
    const edge = await prisma.conceptEdge.create({ data: { userId, fromId: source.id, toId: target.id, type: "SAME_AS", basis: "reasoning", why: "dasselbe Streuungsmaß",
      fromModule: CODE, toModule: CODE, status: "proposed", origin: "linker" } });
    return { userId, la, lb, target, source, t, s, half, edge, dueAdd };
  }
  const ctxOf = async (runId: string, taskId: string, now: Date) => {
    const run = (await runs.readRun(runId))!;
    return { userId: run.userId, language: run.language, now, run, served: null, taskId, warn: () => {} };
  };
  const tasksOf = (runId: string) => prisma.conceptTask.findMany({ where: { runId }, orderBy: { key: "asc" } });
  const runOf = async (userId: string, edgeId: string, n: number) => prisma.conceptRun.findFirstOrThrow({ where: { userId, periodKey: `merge:${edgeId}:${n}` } });
  /** A reviser part answered as the executor stores it: the keyMap its compose wrote (`reviserBlocks`), the parse
   *  (status „reducing“); `finish` runs the reducer and ends it done, as the executor does. */
  async function answer(taskId: string, runInput: unknown, userId: string, reply: (key: (factId: string) => string) => string) {
    const task = (await Q.readTask(taskId))!;
    const part = asTask<ReviserInputT>(task).input.part ?? 1;
    const inputs = (await mergeInputs(userId, runInput, part))!;
    const keyMap: Record<string, string> = {};
    reviserBlocks(inputs, keyMap, "german");
    const byId = new Map(Object.entries(keyMap).map(([k, id]) => [id, k]));
    const parsed = parseReviserReply(reply((id) => byId.get(id) ?? "?")).value;
    await prisma.conceptTask.update({ where: { id: taskId }, data: { status: "reducing", keyMap: JSON.stringify(keyMap), parsed: JSON.stringify(parsed) } });
    return { task, parsed, inputs };
  }
  async function finish(runId: string, taskId: string, parsed: unknown) {
    const out = await reviserReducer.reduce(await ctxOf(runId, taskId, ACCEPT), asTask<ReviserInputT>(await Q.readTask(taskId)), parsed as never);
    await Q.finishTask(taskId, { status: "done", now: ACCEPT });
    return out;
  }
  const snapshotRows = async (userId: string) => js([await prisma.conceptFact.findMany({ where: { userId }, orderBy: { id: "asc" } }), await prisma.conceptEdge.findMany({ where: { userId } }),
    await prisma.concept.findMany({ where: { userId }, orderBy: { id: "asc" } }), await prisma.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } })]);

  // §3 the reducer
  console.log("§3 the reducer");
  const A = await world(52);
  const acc = await acceptMerge(A.userId, A.edge.id, ACCEPT);
  const run1 = await runOf(A.userId, A.edge.id, 1);
  const snap = mergeRunInputOf(run1.input)!;
  const tasks = await tasksOf(run1.id);
  check("his „Zusammenführen“ on 10 + 55 facts: one merge run, NEW in two halves, the resolve after both", acc.status === "accepted" && snap.parts.length === 2 && !snap.uncovered.length
    && eq(tasks.map((x) => [x.key, x.role, x.status]), [[`resolve:${A.edge.id}`, "resolve", "queued"], [`rev:${A.edge.id}`, "reviser", "queued"], [`rev:${A.edge.id}:h2`, "reviser", "queued"]])
    && snap.parts[1][0] === A.s[A.half - 1].id, { acc, parts: snap.parts.map((x) => x.length), keys: tasks.map((x) => x.key) });
  const [resolveRow, part1Row, part2Row] = tasks;
  const p1 = await answer(part1Row.id, run1.input, A.userId, (k) => [block("REFINE", `NEW: [${k(A.s[0].id).toLowerCase()}]`, `OLD: ${k(A.t[0].id)}`, "NOTE: F nennt das arithmetische Mittel."), SUMMARY].join("\n"));
  const p2 = await answer(part2Row.id, run1.input, A.userId, (k) => [block("CONFLICT", `NEW: ${k(A.s[A.half - 1].id)}:`, `OLD: ${k(A.t[1].id)}`, "NOTE: anderer Nenner"), SUMMARY].join("\n"));
  check("each part saw its own slice and code's pairs (the duplicate „nie negativ“ in part 1)", p1.inputs.incoming.length === snap.parts[0].length && p2.inputs.incoming[0].id === A.s[A.half - 1].id
    && p1.inputs.duplicates.some((d) => d.newId === A.s[1].id && d.oldId === A.t[2].id), p1.inputs.duplicates);
  const before = await snapshotRows(A.userId);
  const r1 = await finish(run1.id, part1Row.id, p1.parsed);
  check("the reviser's reducer records only: refine/conflict/distinct counts, no follow-up, no row written", r1.status === "done" && !r1.followUps.length
    && eq(r1.commits, { refine: 1, conflict: 0, distinct: 0 }) && (await snapshotRows(A.userId)) === before, r1);
  const rctx = await ctxOf(run1.id, part1Row.id, ACCEPT);
  const repeat = await reviserReducer.reduce(rctx, asTask<ReviserInputT>(await Q.readTask(part1Row.id)), p1.parsed);
  check("…a repeat after reducedAt exits early", repeat.status === "done" && !repeat.commits && (await snapshotRows(A.userId)) === before, repeat);
  const failed = await reviserReducer.onFailed!(rctx, asTask<ReviserInputT>(await Q.readTask(part2Row.id)));
  check("a part that finally fails is degraded: nothing written, the edge stays accepted, the night retries",
    failed.status === "degraded" && !failed.followUps.length && /part 2 of 2\) failed .*stays accepted and the night retries/.test(failed.warnings[0] ?? "") && (await snapshotRows(A.userId)) === before
    && (await prisma.conceptEdge.findUniqueOrThrow({ where: { id: A.edge.id } })).status === "accepted", failed.warnings);

  // §4 resolve
  console.log("§4 resolve: both parts applied");
  const r2 = await finish(run1.id, part2Row.id, p2.parsed);
  check("part 2's reducer counts its CONFLICT", eq(r2.commits, { refine: 0, conflict: 1, distinct: 0 }), r2.commits);
  // Two stray done reviser rows: another edge's (sorting first) and a second part 1 of this edge (sorting last) — neither is read.
  const km1 = await Q.readKeyMap(part1Row.id);
  const e1 = Object.keys(km1).find((k) => km1[k] === A.t[0].id), f1 = Object.keys(km1).find((k) => km1[k] === A.s[0].id);
  const stray = { conflict: [{ newKey: f1, oldKey: e1, note: "fremd" }], refine: [], distinct: [] };
  for (const [key, edgeId] of [["rev:a-other", "a-other"], [`rev:${A.edge.id}:x1`, A.edge.id]]) {
    await prisma.conceptTask.create({ data: { runId: run1.id, userId: A.userId, key, role: "reviser", priorityClass: 1, status: "done", input: JSON.stringify({ edgeId, part: 1 }),
      keyMap: JSON.stringify(km1), parsed: JSON.stringify(stray), reducedAt: ACCEPT } });
  }
  await Q.refreshReadiness(run1.id, ACCEPT);
  const ready = await prisma.conceptTask.findUniqueOrThrow({ where: { id: resolveRow.id } });
  check("both parts done → the resolve is ready", ready.status === "queued" && ready.depsPending === 0, ready.status);
  const out = await resolveModule.run(await ctxOf(run1.id, resolveRow.id, ACCEPT), asTask(await Q.readTask(resolveRow.id)));
  check("team-resolve mode „merge“ runs (no longer a stand-in): done with the writer's counts over both parts (one per part number, this edge's)",
    out.status === "done" && out.commits?.parts === 2 && out.commits?.refined === 1 && out.commits?.conflicts === 1 && out.commits?.duplicates === 1 && out.commits?.added === 52
    && out.commits?.rev === 2 && out.commits?.already === 0, out);
  const fact = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id } });
  const [src, t0, t1, s0, s1, sc, s3] = [await prisma.concept.findUniqueOrThrow({ where: { id: A.source.id } }), await fact(A.t[0].id), await fact(A.t[1].id),
    await fact(A.s[0].id), await fact(A.s[1].id), await fact(A.s[A.half - 1].id), await fact(A.s[2].id)];
  check("the source is merged into the target; the edge applied; the target carries revision 2 (merge, merged_from)", src.mergedIntoId === A.target.id
    && (await prisma.conceptEdge.findUniqueOrThrow({ where: { id: A.edge.id } })).status === "applied"
    && (await prisma.concept.findUniqueOrThrow({ where: { id: A.target.id } })).cardRev === 2
    && !!(await prisma.conceptCardRevision.findFirst({ where: { conceptId: A.target.id, rev: 2, reason: "merge", note: `merged_from:${A.source.id}` } })));
  check("part 1's REFINE: the new fact moves (revFrom 2, refinesId), the old retires on revision 1", s0.conceptId === A.target.id && s0.refinesId === A.t[0].id && s0.revFrom === 2
    && t0.status === "retired" && t0.revTo === 1, [s0.conceptId, s0.refinesId, t0.status, t0.revTo]);
  check("part 2's CONFLICT: both conflicted, neither overwritten; the silent duplicate stays on the source", sc.conceptId === A.target.id && sc.status === "conflicted" && t1.status === "conflicted"
    && sc.value === "Σ(x − x̄)² / (n − 1)" && t1.value === "Σ(x − x̄)² / n" && s1.status === "duplicate" && s1.dupOfId === A.t[2].id && s1.conceptId === A.source.id);
  const rowAdd = await prisma.conceptMemory.findUniqueOrThrow({ where: { unitKind_unitId: { unitKind: "fact", unitId: A.s[2].id } } });
  // [P15 review COR-01] the duplicate's original has no row of its own here: the duplicate's row moves onto it (unmuted, dates kept)
  const rowDup = await prisma.conceptMemory.findFirst({ where: { unitKind: "fact", unitId: A.s[1].id } });
  const rowOrig = await prisma.conceptMemory.findFirst({ where: { unitKind: "fact", unitId: A.t[2].id } });
  check("an added fact moves with its memory row — both dates and its lecture kept (root rule 4); the duplicate's row moves onto its row-less original",
    s3.conceptId === A.target.id && rowAdd.conceptId === A.target.id && rowAdd.lectureId === A.lb.id && rowAdd.ladderDueDate?.getTime() === A.dueAdd.getTime()
    && rowAdd.nextReviewDate?.getTime() === A.dueAdd.getTime() + DAY && rowDup === null && !!rowOrig && !rowOrig.muted && rowOrig.conceptId === A.target.id, [rowAdd.conceptId, rowDup, rowOrig?.muted]);
  const after = await snapshotRows(A.userId);
  const again = await resolveMerge(await ctxOf(run1.id, resolveRow.id, ACCEPT), (await Q.readTask(resolveRow.id))!, { mode: "merge", edgeId: A.edge.id });
  check("a repeat finds it applied: done, „already“, nothing written", again.status === "done" && again.commits?.already === 1 && (await snapshotRows(A.userId)) === after, again);
  const other = await resolveMerge(await ctxOf(run1.id, resolveRow.id, ACCEPT), (await Q.readTask(resolveRow.id))!, { mode: "merge", edgeId: "another-edge" });
  check("a resolve naming another edge than the run's snapshot applies nothing (a warning)", other.status === "done" && /snapshot is edge/.test(other.warnings[0] ?? "") && (await snapshotRows(A.userId)) === after);

  // §5 a failed part
  console.log("§5 a failed part");
  const B = await world(52);
  await acceptMerge(B.userId, B.edge.id, ACCEPT);
  const runB = await runOf(B.userId, B.edge.id, 1);
  const [resB, partB1, partB2] = await tasksOf(runB.id);
  await finish(runB.id, partB1.id, (await answer(partB1.id, runB.input, B.userId, () => SUMMARY)).parsed);
  const beforeB = await snapshotRows(B.userId);
  const ended = await Q.finishTask(partB2.id, { status: "failed", error: "Zeitlimit", now: ACCEPT });
  await Q.refreshReadiness(runB.id, ACCEPT);
  const settled = await runs.settleRun(runB.id, ACCEPT);
  check("part 2 failed → the queue skips the resolve (onDepFail skip) and the run ends", ended && (await prisma.conceptTask.findUniqueOrThrow({ where: { id: resB.id } })).status === "skipped"
    && !!settled && !["queued", "running", "parked"].includes(settled), settled);
  check("…nothing moved: the source unmerged, every fact where it was, the edge still accepted", (await snapshotRows(B.userId)) === beforeB
    && (await prisma.conceptEdge.findUniqueOrThrow({ where: { id: B.edge.id } })).status === "accepted");

  // §6 the night
  console.log("§6 the night");
  const nightOf = async (userId: string, now: Date) => {
    const day = isoOfDay(studyDayNumber(now));
    const night = await runs.ensureNightRun(userId, day, now, now);
    const row = await prisma.conceptTask.findFirstOrThrow({ where: { runId: night.id, key: "plan_night" } });
    return planNightModule.run(await ctxOf(night.id, row.id, now), asTask(await Q.readTask(row.id)));
  };
  const N1 = new Date(Date.UTC(2026, 9, 2, 0, 30));
  const n1 = await nightOf(B.userId, N1);
  const run2 = await runOf(B.userId, B.edge.id, 2);
  check("plan_night restarts the failed merge: a second run with fresh parts; the commits carry the merge counts, no merge warning",
    n1.status === "done" && n1.commits?.mergesRestarted === 1 && n1.commits?.mergesResumed === 0 && n1.commits?.mergesReopened === 0
    && eq((await tasksOf(run2.id)).map((x) => x.status), ["queued", "queued", "queued"]) && !n1.warnings.some((w) => /merge/.test(w)), n1.commits);
  const n1b = await nightOf(B.userId, new Date(N1.getTime() + 3_600_000));
  check("…while that run is open the night leaves it alone", n1b.commits?.mergesRestarted === 0 && n1b.commits?.mergesReopened === 0, n1b.commits);
  for (const x of await tasksOf(run2.id)) if (x.role === "reviser") await Q.finishTask(x.id, { status: "failed", error: "Zeitlimit", now: N1 });
  await Q.refreshReadiness(run2.id, N1);
  await runs.settleRun(run2.id, N1);
  const n2 = await nightOf(B.userId, new Date(N1.getTime() + DAY));
  const edgeB = await prisma.conceptEdge.findUniqueOrThrow({ where: { id: B.edge.id } });
  check("two runs since his decision applied nothing → offered again (proposed, decidedAt null), with a warning", n2.commits?.mergesReopened === 1 && n2.commits?.mergesRestarted === 0
    && edgeB.status === "proposed" && edgeB.decidedAt === null && n2.warnings.some((w) => /0 cut merge\(s\) resumed, 1 merge\(s\) offered again/.test(w)), { c: n2.commits, w: n2.warnings });
  const quietNight = await nightOf(A.userId, N1);
  check("an applied merge is never retried", quietNight.commits?.mergesRestarted === 0 && quietNight.commits?.mergesResumed === 0 && quietNight.commits?.mergesReopened === 0);
}

async function main() {
  const W = await openWorld("concept-graph-resolve");
  try { await dbChecks(W); } finally { W.close(); }
}

main().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-resolve): all checks passed");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
