// @suite conceptgraphdb
// P16 visual-check review (SEC16R2V-1) — two lecture deletes of one account at once: `concept-store.ts › deleteLecture`
// runs them one after the other in a process (`deletesOf`), so the second never reads its merge gate before the first's
// re-home and its cascade never takes a target the first moved onto its lecture (`concept-merge-rehome.ts ›
// rehomeMergesBeforeDelete`). A throwaway SQLite with a client of its own whose hook holds one delete's cascade (no model
// call; real merges through `concept-merge-store.ts › acceptMerge` and `concept-merge-apply.ts › applyMerge`). Recheck: a
// delete that throws releases the one queued behind it, and a third delete sent while the second is held waits for it.
// Statistics only („Statistik I“). Split from tests/test-concept-graph-db-16.ts (size cap).
// SECTIONS (grep "  // §"): §1 two deletes at once · §2 a failed delete, three deletes
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 3000)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
type Op = { model?: string; operation: string; args: { where?: Record<string, unknown> } | undefined };
/** Awaited before an operation lands. */
let hold: ((op: Op) => Promise<void>) | null = null;
/** Rejects every operation it matches while set. */
let fail: ((op: Op) => boolean) | null = null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-graph-db-18-"));
  const dbUrl = `file:${path.join(dir, "race.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "VAPID_PRIVATE_KEY"]) delete process.env[k];
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
    query: { $allModels: { async $allOperations({ model, operation, args, query }) {
      const op = { model, operation, args: args as Op["args"] };
      if (hold) await hold(op);
      if (fail?.(op)) throw new Error("CUT");
      return query(args);
    } } },
  });
  const { prisma } = await import("../src/lib/db");
  try {
    const [M, { applyMerge }, { deleteLecture }, { berlinDateOfDay, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-store"),
      import("../src/lib/concepts/concept-days")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    const merge = async (u: string, from: { id: string }, to: { id: string }, task: string) => {
      const e = await prisma.conceptEdge.create({ data: { userId: u, fromId: from.id, toId: to.id, type: "SAME_AS", basis: "name", origin: "linker", status: "proposed",
        fromModule: MOD.moduleCode, toModule: MOD.moduleCode } });
      await M.acceptMerge(u, e.id, NOW);
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge", periodKey: { startsWith: `merge:${e.id}:` } } });
      if ((await applyMerge(u, JSON.parse(run.input), [], { taskId: task, now: NOW })).status !== "applied") throw new Error(`merge ${task}`);
    };

    // §1 two deletes at once: T (VL 3, Kern, its core row) ← S (VL 6) and S2 (VL 7, an adopted ladder Kern); VL 6's
    // delete holds at its cascade until VL 3's settled (≤ 1.5 s). One at a time, VL 3's waits for it, and T ends on VL 7
    // as after the two deletes one after the other — never cascaded with VL 6 (VL 3's re-home moves T onto VL 6 first)
    console.log("§1 two deletes at once");
    {
      async function raceWorld(t: string) {
        let seq = 0;
        const u = (await prisma.user.create({ data: { email: `${t}@rehome.test` } })).id;
        await prisma.appConfig.create({ data: { userId: u, currentSemester: 1, modulePresets: "[]", language: "german", conceptsOverride: true, conceptEngine: "team" } });
        const lecture = (title: string, ago: number) => prisma.conceptLecture.create({ data: { userId: u, uploadId: `${t}-up${++seq}`, ...MOD, title, lane: "team", buildState: "ready",
          createdAt: date(T0 - ago) } });
        const concept = (l: { id: string }, name: string, extra: object = {}) => prisma.concept.create({ data: { userId: u, lectureId: l.id, ...MOD, handle: `K${++seq}`, name, rank: "A",
          card: "{}", lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built", createdAt: date(T0 - 40 + seq), ...extra } });
        const [L3, L6, L7] = [await lecture("VL 3 Streuungsmaße", 30), await lecture("VL 6 Standardabweichung", 12), await lecture("VL 7 Varianz (Leiter)", 9)];
        const T = await concept(L3, "Varianz", { kern: true });
        await prisma.conceptMemory.create({ data: { userId: u, conceptId: T.id, lectureId: L3.id, ...MOD, unitKind: "core", unitId: T.id, tier: "T1", phase: "review", reps: 2,
          stability: 5, lastReviewAt: date(T0 - 4), ladderDueDate: date(T0 + 2), nextReviewDate: date(T0 + 2) } });
        const S = await concept(L6, "Varianz");
        const S2 = await concept(L7, "Varianz (Leiter)", { lane: "ladder", tracked: true, trackedReason: "user", level: 3, lastGradedAt: date(T0 - 8), ladderDueDate: date(T0 + 9),
          nextReviewDate: date(T0 + 9), dialsAdoptedAt: date(T0 - 7), kern: true, depth: 2 });
        await merge(u, S, T, `${t}-task1`); await merge(u, S2, T, `${t}-task2`);
        return { u, L3, L6 };
      }
      /** His concepts as [name, lecture, merged into] and his memory rows, by name. */
      const shape = async (u: string) => {
        const cs = await prisma.concept.findMany({ where: { userId: u }, select: { id: true, name: true, mergedIntoId: true, lecture: { select: { title: true } } } });
        const nameOf = (id: string | null) => (id ? cs.find((c) => c.id === id)?.name ?? "(gone)" : null);
        const rows = await prisma.conceptMemory.findMany({ where: { userId: u }, select: { unitKind: true, conceptId: true, ladderDueDate: true, nextReviewDate: true } });
        return js([cs.map((c) => [c.name, c.lecture.title, nameOf(c.mergedIntoId)]).sort(), rows.map((r) => [r.unitKind, nameOf(r.conceptId), r.ladderDueDate, r.nextReviewDate]).sort()]);
      };
      const seqW = await raceWorld("seq");
      const core = await prisma.conceptMemory.findFirstOrThrow({ where: { userId: seqW.u, unitKind: "core" } });
      await deleteLecture(seqW.u, seqW.L3.id, NOW);
      await deleteLecture(seqW.u, seqW.L6.id, NOW);
      const seqShape = await shape(seqW.u);
      const want = js([[["Varianz", "VL 7 Varianz (Leiter)", null], ["Varianz (Leiter)", "VL 7 Varianz (Leiter)", "Varianz"]].sort(),
        [["core", "Varianz", core.ladderDueDate, core.nextReviewDate]]]);
      check("the premise, one after the other: T re-homed twice, on VL 7 with its core row (both dates as after the merges), S2 still merged into it",
        seqShape === want, { seqShape, want });
      const w = await raceWorld("race");
      let third: Promise<unknown> | null = null;
      hold = async (o) => {
        if (o.model === "ConceptLecture" && o.operation === "deleteMany" && o.args?.where?.id === w.L6.id && third) {
          await Promise.race([third.catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]);
        }
      };
      const first = deleteLecture(w.u, w.L6.id, NOW);
      third = deleteLecture(w.u, w.L3.id, NOW);
      const outs = await Promise.allSettled([first, third]);
      hold = null;
      const raceShape = await shape(w.u);
      check("two deletes at once: both answer, and T ends as one after the other — on VL 7 with its core row, never taken by VL 6's cascade",
        outs.every((o) => o.status === "fulfilled" && !!o.value) && raceShape === seqShape, { outs: outs.map((o) => o.status), raceShape });
      check("… the next delete of the account runs (the chain let go)", (await deleteLecture(w.u, w.L6.id, NOW)) === null);
    }

    // §2 a failed delete, three deletes (recheck): T (VL 1) ← S (VL 2) whose fact moved onto T with its row; VL 2's delete
    // throws (its cleanup's fact delete rejected on both attempts) and VL 3's, queued behind it, still runs and answers; then
    // VL 4, VL 5 and VL 6: VL 6, sent after VL 4 settled while VL 5 is held at its cascade, starts only once VL 5 is let go
    console.log("§2 a failed delete, three deletes");
    {
      let seq = 0;
      const u = (await prisma.user.create({ data: { email: "chain@rehome.test" } })).id;
      await prisma.appConfig.create({ data: { userId: u, currentSemester: 1, modulePresets: "[]", language: "german", conceptsOverride: true, conceptEngine: "team" } });
      const lecture = (title: string) => prisma.conceptLecture.create({ data: { userId: u, uploadId: `chain-up${++seq}`, ...MOD, title, lane: "team", buildState: "ready",
        createdAt: date(T0 - 30 + seq) } });
      const concept = (l: { id: string }, name: string) => prisma.concept.create({ data: { userId: u, lectureId: l.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}",
        lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built", createdAt: date(T0 - 30 + seq) } });
      const [L1, L2, L3, L4, L5, L6] = [await lecture("VL 1 Lagemaße"), await lecture("VL 2 Median"), await lecture("VL 3 Quantile"), await lecture("VL 4 Streuung"),
        await lecture("VL 5 Varianz"), await lecture("VL 6 Boxplot")];
      const T = await concept(L1, "Median"), S = await concept(L2, "Median");
      const f = await prisma.conceptFact.create({ data: { userId: u, conceptId: S.id, lectureId: L2.id, handle: "F1", type: "property", facet: "conditions", subject: "Median",
        value: "ordinal", text: "Der Median setzt mindestens ordinale Daten voraus.", anchor: "ordinal", page: 2, status: "verified", match: "exact", tier: "T1" } });
      await prisma.conceptMemory.create({ data: { userId: u, conceptId: S.id, lectureId: L2.id, ...MOD, unitKind: "fact", unitId: f.id, tier: "T1", phase: "review", reps: 2,
        stability: 4, lastReviewAt: date(T0 - 3), ladderDueDate: date(T0 + 2), nextReviewDate: date(T0 + 2) } });
      await merge(u, S, T, "chain-task1");
      const onT = await prisma.conceptFact.count({ where: { userId: u, conceptId: T.id, lectureId: L2.id } });
      fail = (o) => o.model === "ConceptFact" && o.operation === "deleteMany" && !!o.args?.where?.id;
      const outs = await Promise.allSettled([deleteLecture(u, L2.id, NOW), deleteLecture(u, L3.id, NOW)]);
      fail = null;
      check("a delete that throws (its cleanup failed twice, the survivor holding its fact) lets the one queued behind it run and answer",
        onT === 1 && outs[0].status === "rejected" && outs[1].status === "fulfilled" && !!outs[1].value && !(await prisma.conceptLecture.findUnique({ where: { id: L3.id } })),
        { onT, outs: outs.map((o) => o.status) });
      check("… its retry finishes it: no fact of VL 2 left, T's card revised once", (await deleteLecture(u, L2.id, NOW)) === null
        && !(await prisma.conceptFact.count({ where: { userId: u, lectureId: L2.id } })) && (await prisma.conceptCardRevision.count({ where: { userId: u, note: `lecture_deleted:${L2.id}` } })) === 1);

      const log: string[] = [], names = new Map([[L4.id, "VL 4"], [L5.id, "VL 5"], [L6.id, "VL 6"]]);
      let release = () => {}, held = false;
      const gate = new Promise<void>((r) => { release = r; });
      hold = async (o) => {
        const id = o.args?.where?.id, tag = typeof id === "string" && names.has(id) ? `start ${names.get(id)}` : "";
        if (tag && o.model === "ConceptLecture" && o.operation === "findFirst" && !log.includes(tag)) log.push(tag);
        if (o.model === "ConceptLecture" && o.operation === "deleteMany" && id === L5.id) { held = true; await Promise.race([gate, sleep(1500)]); }
      };
      const p4 = deleteLecture(u, L4.id, NOW), p5 = deleteLecture(u, L5.id, NOW);
      await p4;
      for (let n = 0; !held && n < 300; n++) await sleep(5);
      const p6 = deleteLecture(u, L6.id, NOW);
      await sleep(60);
      log.push("VL 5 let go");
      release();
      const three = await Promise.allSettled([p5, p6]);
      hold = null;
      check("three deletes: VL 6, sent after VL 4 settled while VL 5 is held, starts only after VL 5 is let go; both answer",
        held && js(log) === js(["start VL 4", "start VL 5", "VL 5 let go", "start VL 6"]) && three.every((o) => o.status === "fulfilled" && !!o.value), { held, log });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-18): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
