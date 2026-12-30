// @suite conceptgraphdb
// P15 review fixes, part 3 — `concept-merge-apply.ts › applyMerge` cut right after each of its writes, then resumed (the
// same resolve again; the night's resolve-only run), against the uncut end state; and two „Zusammenführen“ taps on
// proposals sharing an end interleaved inside `acceptMerge`. A throwaway SQLite with a counting client of its own (no
// model call; the world of tests/test-concept-graph-db-6.ts §1 + §8 in one module). Statistics only („Statistik I“).
// SECTIONS (grep "  // §"): §1 the world (with his logged days: the v1 ReviewLog is compared too) · §2 the uncut merge ·
// §3 every cut, resumed · §4 two taps at once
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
const WRITES = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany", "updateManyAndReturn", "upsert", "delete", "deleteMany"]);
let counting = false, writes = 0, cutAt = Infinity;
let beforeEdgeWrite: ((args: { where?: { id?: string }; data?: { status?: string } }) => Promise<void>) | null = null;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-graph-db-9-"));
  const dbUrl = `file:${path.join(dir, "cut.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "VAPID_PRIVATE_KEY"]) delete process.env[k];
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
    query: { $allModels: { async $allOperations({ model, operation, args, query }) {
      if (model === "ConceptEdge" && operation === "updateMany" && beforeEdgeWrite) await beforeEdgeWrite(args as never);
      const r = await query(args);
      if (counting && WRITES.has(operation) && ++writes === cutAt) throw new Error("CUT");
      return r;
    } } },
  });
  const { prisma } = await import("../src/lib/db");
  try {
    const [S, { applyMerge }, { pairKeyOf }, { berlinDateOfDay }, { dayOfIso }, { upsertConceptReviewLog }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-memory-store"),
      import("../src/lib/concepts/concept-days"), import("../src/lib/concepts/concept-calendar"), import("../src/lib/concepts/concept-review-log")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const D = dayOfIso("2026-10-06"), date = (d: number) => berlinDateOfDay(d), NOW = new Date("2026-10-07T10:00:00Z");

    // §1 the world: every seeded id `${t}_<name>`, so two worlds compare row by row
    async function world(t: string) {
      let seq = 0;
      const id = (n: string) => `${t}_${n}`;
      const u = (await prisma.user.create({ data: { id: id("user"), email: `${t}@cut.test` } })).id;
      await prisma.appConfig.create({ data: { userId: u, currentSemester: 1, modulePresets: "[]", language: "german", conceptEngine: "team" } });
      const lecture = (n: string, title: string, d: number, extra: object = {}) =>
        prisma.conceptLecture.create({ data: { id: id(n), userId: u, uploadId: id(`up${n}`), ...MOD, title, lane: "team", buildState: "ready", createdAt: date(D - 40 + d), ...extra } });
      const concept = (n: string, lectureId: string, name: string, extra: object = {}) => prisma.concept.create({ data: { id: id(n), userId: u, lectureId, ...MOD, handle: `K${++seq}`, name,
        rank: "A", card: "{}", lane: "team", cardKind: "Procedure", tier: "T1", cardRev: 1, buildState: "built", ...extra } });
      type C = { id: string; lectureId: string };
      const fact = (n: string, c: C, type: string, facet: string, value: string, text: string, extra: object = {}) => prisma.conceptFact.create({ data: { id: id(n), userId: u,
        conceptId: c.id, lectureId: c.lectureId, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type, facet, subject: "Stichprobe", value, text, anchor: text, page: seq % 9 + 1,
        status: "verified", match: "exact", ...extra } });
      const row = (n: string, c: C, unitKind: string, unitId: string, extra: object = {}) => prisma.conceptMemory.create({ data: { id: id(n), userId: u, conceptId: c.id,
        lectureId: c.lectureId, ...MOD, unitKind, unitId, tier: "T1", phase: "review", reps: 2, stability: 6, ladderDueDate: date(D + 9), nextReviewDate: date(D + 8), ...extra } });
      const tg = (x: object) => js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...x });
      const item = (n: string, c: C | null, family: string, x: object, extra: object = {}) => prisma.conceptItem.create({ data: { id: id(n), userId: u, ...MOD, lectureId: c?.lectureId ?? null,
        conceptId: c?.id ?? null, family, lane: family === "deep" ? "depth" : "quick", text: "Wie hängen Varianz und Standardabweichung zusammen?", secret: js({ family }), targets: tg(x),
        status: "live", dedupeKey: id(`k${++seq}`), ...extra } });
      const attempt = (n: string, itemId: string, day: number, extra: object = {}) => prisma.conceptAttempt.create({ data: { id: id(n), userId: u, itemId, clientAttemptId: id(`ca${++seq}`),
        studyDay: day, submittedAt: new Date(date(day).getTime() + 36e6), signalSentAt: date(day + 1), status: "graded", verdict: "correct", ...extra } });
      const edge = (n: string, fromId: string, toId: string, type: string, status: string, extra: object = {}) => prisma.conceptEdge.create({ data: { id: id(n), userId: u, fromId, toId,
        type, basis: "reasoning", origin: "linker", status, fromModule: MOD.moduleCode, toModule: MOD.moduleCode, ...extra } });
      const slot = (unitKind: string, unitId: string, itemId: string | null) => ({ format: "open_short", points: 4, unitKind, unitId, itemId, fresh: false });
      const mock = (n: string, examId: string, status: string, slots: object[], extra: object = {}) => prisma.conceptMock.create({ data: { id: id(n), userId: u, ...MOD, examId, status,
        durationMin: 30, blueprint: js({ durationMin: 30, slots }), ...extra } });

      const l2 = await lecture("l2", "VL 2 Streuungsmaße", 2, { lane: "ladder", buildState: "legacy" }), l5 = await lecture("l5", "VL 5 Streuung und Stichprobe", 5);
      const V = await concept("V", l2.id, "Varianz", { kern: true, depth: 2, depthRoute: "contrast_pair", cardKind: "Construct" });
      const T = await concept("T", l2.id, "Standardabweichung", { lane: "ladder", card: js({ v: 1, definition: "Wurzel aus der Varianz", plans: ["-"] }), tracked: true, trackedReason: "rank",
        level: 3, ladderDueDate: date(D + 4), nextReviewDate: date(D + 3), examKey: "1|Statistik I@2027-02-10", dialsAdoptedAt: date(D - 20), version: 7 });
      const Sx = await concept("S", l5.id, "Standardabweichung", { kern: true, kernLocked: true, depth: 2, depthPasses: 1, depthLastPassAt: date(D - 2), depthLastDeepAt: date(D - 2),
        depthRoute: "contrast_pair", depthRoutePartnerId: V.id, depthRouteAt: date(D - 2), depthLastForm: "contrast" });
      await prisma.concept.update({ where: { id: V.id }, data: { depthRoutePartnerId: Sx.id } });
      const t1 = await fact("t1", T, "definition", "definition", "Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.");
      const t3 = await fact("t3", T, "property", "conditions", "n − 1", "Die Stichproben-Standardabweichung teilt durch n − 1.");
      const t4 = await fact("t4", T, "example", "example", "2", "Für die Werte 2, 4 und 6 beträgt die Standardabweichung 2.");
      const s1 = await fact("s1", Sx, "definition", "definition", "Wurzel aus der Varianz", "Standardabweichung = Wurzel aus der Varianz");
      const s2 = await fact("s2", Sx, "property", "measured_by", "Abweichungen vom Mittelwert", "Sie wird aus den Abweichungen vom Mittelwert berechnet.");
      const s3 = await fact("s3", Sx, "property", "conditions", "n − 1, erwartungstreu", "Mit n − 1 im Nenner schätzt sie die Streuung der Population erwartungstreu.");
      const s4 = await fact("s4", Sx, "example", "example", "1,63", "Für die Werte 2, 4 und 6 beträgt die Standardabweichung 1,63.");
      await fact("s5", Sx, "property", "measured_by", "Ausreißer", "Sie reagiert stark auf Ausreißer.", { status: "anchored", match: "fuzzy" });
      await fact("s6", Sx, "property", "measured_by", "robust", "Sie ist robust.", { status: "dropped" });
      const set = await prisma.conceptFactSet.create({ data: { id: id("set"), userId: u, conceptId: Sx.id, lectureId: l5.id, handle: "S1", name: "Eigenschaften", size: 2, status: "complete" } });
      await fact("m1", Sx, "property", "properties", "nicht negativ", "Sie ist nie negativ.", { setId: set.id, setPos: 1 });
      await fact("m2", Sx, "property", "properties", "null", "Bei konstanten Werten ist sie null.", { setId: set.id, setPos: 2 });
      const tf = await fact("tf", T, "formula", "formula", "s = √(Σ(x − x̄)² / (n − 1))", "s = √(Σ(x − x̄)² / (n − 1))");
      const sf = await fact("sf", Sx, "step", "steps", "Abweichungen quadrieren", "Die Abweichungen quadrieren, summieren, durch n − 1 teilen, Wurzel ziehen.");
      const N = "sd_denominator=n", N1 = "sd_denominator=n-1";
      const tp = await prisma.conceptProcedure.create({ data: { id: id("tp"), userId: u, conceptId: T.id, handle: "P1", variants: js({ [N]: { value: "σ", factId: tf.id } }), workedExamplePages: "[3]" } });
      const sp = await prisma.conceptProcedure.create({ data: { id: id("sp"), userId: u, conceptId: Sx.id, handle: "P1", workedExamplePages: "[7]",
        variants: js({ [N]: { value: "s", factId: sf.id }, [N1]: { value: "n − 1", factId: sf.id } }) } });
      await row("rtp", T, "procedure", tp.id, { phase: "new", reps: 0, stage: 1 }); await row("rsp", Sx, "procedure", sp.id, { stage: 2, lastReviewAt: date(D - 4) });
      await row("r1", T, "fact", t1.id, { pairKey: pairKeyOf(Sx.id, T.id) }); await row("r3", T, "fact", t3.id, { lastReviewAt: date(D - 3) });
      await row("rs1", Sx, "fact", s1.id); await row("rs2", Sx, "fact", s2.id, { examId: "exam-1", windowDay: date(D + 20) });
      await row("rs3", Sx, "fact", s3.id, { phase: "new", reps: 0, ladderDueDate: date(D + 2), nextReviewDate: date(D + 2) });
      await row("rset", Sx, "set", set.id); await row("rcore", Sx, "core", Sx.id, { lastReviewAt: date(D - 2) }); await row("rv", V, "core", V.id, { pairKey: pairKeyOf(V.id, Sx.id) });
      const i1 = await item("i1", Sx, "deep", { cores: [Sx.id], primary: { kind: "core", id: Sx.id } }, { depth: 2 });
      await attempt("a1", i1.id, D - 2, { verdict: "pass", recall: 2, grader: "deep", climbContext: "spaced" });
      await item("i2", Sx, "reverse_cue", { facts: [s1.id], primary: { kind: "fact", id: s1.id } });
      await attempt("a3", (await item("i3", T, "reverse_cue", { facts: [t3.id], primary: { kind: "fact", id: t3.id } })).id, D - 3);
      await item("i5", null, "integration", { cores: [Sx.id, V.id], edges: [] }, { lane: "integration" });
      await item("i6", Sx, "reverse_cue", { facts: [s2.id], primary: { kind: "fact", id: s2.id } });
      const i7 = await item("i7", Sx, "deep", { facts: [s1.id], cores: [Sx.id], primary: { kind: "core", id: Sx.id } });
      const i8 = await item("i8", Sx, "deep", { facts: [s1.id], cores: [Sx.id], primary: { kind: "core", id: Sx.id } }, { holdout: true, status: "holdout" });
      const pi = await item("pi", Sx, "procedure", { procedures: [sp.id], primary: { kind: "procedure", id: sp.id } }, { lane: "procedure", form: "faded",
        secret: js({ family: "procedure", procedure: sp.id, variant: null, steps: [], final: [], interpretation: null, selfExplain: null }) });
      await attempt("ap", pi.id, D - 4, { verdict: "pass", grader: "code" });
      // his days as his signals logged them (D36): the merge moves two of them to VL 2 (P15 visual-check recheck RECHK-02)
      for (const [l, d] of [[l5, D - 2], [l5, D - 4], [l2, D - 3]] as const) await upsertConceptReviewLog(u, l.id, d);
      await mock("ready", "exam-1", "ready", [slot("core", Sx.id, i7.id), slot("fact", s2.id, null), { ...slot("procedure", sp.id, pi.id), format: "calc" }]);
      await mock("running", "exam-2", "running", [slot("core", Sx.id, i8.id)], { itemIds: js([i8.id]) });
      const e = await edge("e", Sx.id, T.id, "SAME_AS", "proposed");
      const [lo, hi] = [Sx.id, V.id].sort();
      await edge("eConf", lo, hi, "CONFUSED_WITH", "active", { origin: "builder", basis: "builder" });
      await edge("eDep", Sx.id, V.id, "DEPENDS_ON", "active"); await edge("eDepT", T.id, V.id, "DEPENDS_ON", "proposed");
      await edge("eSelf", Sx.id, T.id, "RIVAL_OF", "active"); await edge("eExp", V.id, Sx.id, "EXPLAINS", "proposed"); await edge("eExpT", V.id, T.id, "EXPLAINS", "rejected");
      if ((await S.acceptMerge(u, e.id, NOW)).status !== "accepted") throw new Error("world: not accepted");
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge" } });
      const keyMap = { E1: t1.id, E2: t3.id, E3: t4.id, F1: s1.id, F2: s2.id, F3: s3.id, F4: s4.id };
      const reply = { refine: [{ newKey: "F3", oldKey: "E2", note: "genauer" }], conflict: [{ newKey: "F4", oldKey: "E3", note: "n − 1?" }], distinct: [] };
      return { u, t, run, input: JSON.parse(run.input), parts: [{ part: 1 as const, reply, keyMap }] };
    }

    /** His merge-relevant rows, seeded ids as `X_<name>`, new ids `<NEW>`, bookkeeping instants and `version` out. */
    async function state(u: string, t: string): Promise<Record<string, string[]>> {
      const w = { where: { userId: u } };
      const tables: Record<string, unknown[]> = {
        Concept: await prisma.concept.findMany(w), ConceptFact: await prisma.conceptFact.findMany(w), ConceptFactSet: await prisma.conceptFactSet.findMany(w),
        ConceptProcedure: await prisma.conceptProcedure.findMany(w), ConceptMemory: await prisma.conceptMemory.findMany(w), ConceptItem: await prisma.conceptItem.findMany(w),
        ConceptMock: await prisma.conceptMock.findMany(w), ConceptEdge: await prisma.conceptEdge.findMany(w), ConceptAttempt: await prisma.conceptAttempt.findMany(w),
        ConceptCardRevision: (await prisma.conceptCardRevision.findMany(w)).map((r) => ({ ...r, taskId: r.taskId ? "<task>" : null })),
        ReviewLog: await prisma.reviewLog.findMany(w),
      };
      const re = new RegExp(`${t}_`, "g"), DROP = new Set(["createdAt", "updatedAt", "version"]);
      const norm = (x: unknown): unknown => x instanceof Date ? x.toISOString() : Array.isArray(x) ? x.map(norm)
        : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => !DROP.has(k)).map(([k, v]) => [k, norm(v)]))
          : typeof x === "string" ? x.replace(re, "X_").replace(/\bc[a-z0-9]{24}\b/g, "<NEW>") : x;
      return Object.fromEntries(Object.entries(tables).map(([k, rows]) => [k, rows.map((r) => js(norm(r))).sort()]));
    }
    const diff = (a: Record<string, string[]>, b: Record<string, string[]>) =>
      Object.keys(a).flatMap((k) => [...a[k].filter((r) => !b[k].includes(r)).map((r) => `${k} uncut ${r.slice(0, 300)}`), ...b[k].filter((r) => !a[k].includes(r)).map((r) => `${k} resumed ${r.slice(0, 300)}`)]);

    // §2 the uncut merge
    console.log("§2 the uncut merge");
    const base = await world("w0");
    counting = true; writes = 0;
    const b0 = await applyMerge(base.u, base.input, base.parts, { taskId: "task-merge", now: NOW });
    counting = false;
    const total = writes, end = await state(base.u, base.t);
    check("uncut: applied, the reviser's refine and conflict, a fold, a Kern", b0.status === "applied" && b0.refined === 1 && b0.conflicts === 1 && b0.procedures === 1 && b0.kern && total > 40, { b0, total });
    const logs = (await prisma.reviewLog.findMany({ where: { userId: base.u }, orderBy: { id: "asc" } })).map((r) => r.id.replace(`${base.t}_`, "X_"));
    check("uncut: his logged days counted under VL 2 only, the moved answers with it (so a cut between a day's two rows is compared below)",
      js(logs) === js([D - 4, D - 3, D - 2].map((d) => `cl_X_l2_${d}`)), logs);

    // §3 a cut after write k, resumed: (A) the same resolve again → the uncut end state for every k; (B) the night's
    // resolve-only run → the same from k = 3 on (cut before the reviser's decisions were written: OPEN 9, code decides)
    console.log(`§3 every cut, resumed (${total} writes)`);
    const differ: Record<"A" | "B", number[]> = { A: [], B: [] }, shown: string[] = [];
    for (let k = 1; k <= total; k++) {
      for (const mode of ["A", "B"] as const) {
        const w = await world(`w${mode}${k}`);
        counting = true; writes = 0; cutAt = k;
        let cut = false;
        try { await applyMerge(w.u, w.input, w.parts, { taskId: "task-merge", now: NOW }); } catch (err) { cut = (err as Error).message === "CUT"; if (!cut) throw err; }
        counting = false; cutAt = Infinity;
        if (!cut) throw new Error(`k=${k}: not cut`);
        if (mode === "A") await applyMerge(w.u, w.input, w.parts, { taskId: "task-merge", now: NOW });
        else {
          await prisma.conceptRun.update({ where: { id: w.run.id }, data: { status: "failed" } });
          await S.retryMerges(w.u, NOW);
          const last = await prisma.conceptRun.findFirst({ where: { userId: w.u, kind: "merge", NOT: { id: w.run.id } } });
          if (last) await applyMerge(w.u, JSON.parse(last.input), [], { taskId: "task-merge-2", now: NOW });
        }
        const d = diff(end, await state(w.u, w.t));
        if (d.length && (mode === "A" || k >= 3)) { differ[mode].push(k); if (shown.length < 8) shown.push(`${mode} k=${k}: ${d.slice(0, 2).join(" | ")}`); }
      }
    }
    check("(A) the same resolve after any cut → the uncut end state", !differ.A.length, { cuts: differ.A, shown });
    check("(B) the night's resolve-only run after a cut from k = 3 → the uncut end state", !differ.B.length, { cuts: differ.B, shown });

    // §4 two taps on proposals sharing an end, the second inside the first between its offerable check and its CAS (COR-04)
    console.log("§4 two taps at once");
    {
      const u = (await prisma.user.create({ data: { email: "race@cut.test" } })).id;
      await prisma.appConfig.create({ data: { userId: u, currentSemester: 1, modulePresets: "[]", language: "german", conceptEngine: "team" } });
      const lec = (n: number) => prisma.conceptLecture.create({ data: { userId: u, uploadId: `race-${n}`, ...MOD, title: `VL ${n}`, lane: "team", buildState: "ready", createdAt: date(D - 30 + n) } });
      const c = async (n: number, name: string) => prisma.concept.create({ data: { userId: u, lectureId: (await lec(n)).id, ...MOD, handle: `K${n}`, name, rank: "A", card: "{}",
        lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built" } });
      const [x, y, z] = [await c(2, "Standardabweichung"), await c(5, "Standardabweichung"), await c(7, "Stichproben-Standardabweichung")];
      const mk = (fromId: string, toId: string, type: string) => prisma.conceptEdge.create({ data: { userId: u, fromId, toId, type, basis: "name", origin: "linker", status: "proposed",
        fromModule: MOD.moduleCode, toModule: MOD.moduleCode } });
      const [eA, eB] = [await mk(y.id, x.id, "SAME_AS"), await mk(z.id, y.id, "EXTENDS")];
      let bOut: { status: string } | null = null;
      beforeEdgeWrite = async (args) => {
        if (args.where?.id !== eA.id || args.data?.status !== "accepted") return;
        beforeEdgeWrite = null;
        bOut = await S.acceptMerge(u, eB.id, new Date(NOW.getTime() + 1000));   // the later tap runs to its end first
      };
      const aOut = await S.acceptMerge(u, eA.id, NOW);
      beforeEdgeWrite = null;
      const states = (await prisma.conceptEdge.findMany({ where: { userId: u }, orderBy: { createdAt: "asc" } })).map((e) => e.status);
      const runs = await prisma.conceptRun.count({ where: { userId: u, kind: "merge" } });
      check("never both accepted: the one that saw the other yields; one run", bOut !== null && states.filter((s) => s === "accepted").length === 1 && runs === 1
        && [aOut.status, (bOut as { status: string } | null)?.status].sort().join() === "accepted,state", { aOut, bOut, states, runs });
      check("the yielding one is proposed again, undecided — offered on his next look", (await prisma.conceptEdge.findMany({ where: { userId: u, status: "proposed" } })).every((e) => e.decidedAt === null)
        && states.filter((s) => s === "proposed").length === 1);
    }
  } finally {
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-9): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
