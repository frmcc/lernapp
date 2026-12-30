// @suite conceptgraphdb
// P16 — the lecture delete's re-home (`concept-merge-rehome.ts › rehomeMergesBeforeDelete`) cut right after each of its
// writes: `concept-store.ts › deleteLecture` throws and deletes nothing, the next call finishes it to the uncut end state;
// a second re-home writes nothing; and the counters: no merge touching the lecture → no re-home write, no engine read and
// the delete as before. Visual-check review and recheck: a cut AFTER the cascade (PRIORMUT-1) — the cleanup runs once more;
// only a fact or set of the lecture still left throws (the material file removed first), with no row for it and no card
// revision, and the retry that finds no lecture finishes it to the uncut end state (`concept-merge-rehome.ts ›
// finishLectureDelete`; under „Leiter“ it writes nothing; a failed finish throws again); a cut once, or at its last
// step, answers the lecture in the uncut end state; the source's lecture alike; without a survivor a failed cleanup is
// logged after one attempt, as before (two deletes at once: -18; items naming a moved unit: -19). A throwaway
// SQLite with a counting client of its own (no model call; the worlds of tests/test-concept-graph-db-15.ts §A and §B with
// seeded ids). Statistics only („Statistik I“).
// SECTIONS (grep "  // §"): §1 the worlds · §2 every cut, resumed (the target's lecture; the source's lecture) · §3 counters ·
//   §4 a cut after the cascade, resumed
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
/** The tables the re-home writes (a cut counts these only: the run stop before it writes tasks, and catches). */
const REHOME_MODELS = new Set(["Concept", "ConceptFact", "ConceptMemory", "ConceptItem"]);
let counting = false, writes = 0, cutAt = Infinity, appConfigOps = 0;
type Op = { model?: string; operation: string; args: { where?: Record<string, unknown> } | undefined };
/** Rejects the operations it matches before they land, `rejectLeft` times (`› cut`). */
let reject: ((op: Op) => boolean) | null = null, rejectLeft = 0;
const cut = (at: ((op: Op) => boolean) | null, times = 1) => { reject = at; rejectLeft = at ? times : 0; };

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-graph-db-16-"));
  const dbUrl = `file:${path.join(dir, "rehome.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "VAPID_PRIVATE_KEY"]) delete process.env[k];
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
    query: { $allModels: { async $allOperations({ model, operation, args, query }) {
      const op = { model, operation, args: args as Op["args"] };
      if (counting && model === "AppConfig") appConfigOps++;
      if (rejectLeft > 0 && reject?.(op)) { rejectLeft--; throw new Error("CUT"); }
      const r = await query(args);
      if (counting && REHOME_MODELS.has(model) && WRITES.has(operation) && ++writes === cutAt) throw new Error("CUT");
      return r;
    } } },
  });
  const { prisma } = await import("../src/lib/db");
  try {
    const [M, { applyMerge }, { deleteLecture }, { rehomeMergesBeforeDelete }, { berlinDateOfDay, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-store"),
      import("../src/lib/concepts/concept-merge-rehome"), import("../src/lib/concepts/concept-days")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    const ZERO = { rehomed: [], survivors: [], unretired: 0, unconflicted: 0, promoted: 0, rowsBack: 0, itemsMoved: 0, setsCleared: 0 };

    // §1 the worlds: every seeded id `${t}_<name>`, so two worlds compare row by row
    async function world(t: string, kern = true) {
      let seq = 0;
      const id = (n: string) => `${t}_${n}`;
      const u = (await prisma.user.create({ data: { id: id("user"), email: `${t}@rehome.test` } })).id;
      await prisma.appConfig.create({ data: { userId: u, currentSemester: 1, modulePresets: "[]", language: "german", conceptsOverride: true, conceptEngine: "team" } });
      type C = { id: string; lectureId: string };
      const lecture = (n: string, title: string, ago: number) =>
        prisma.conceptLecture.create({ data: { id: id(n), userId: u, uploadId: id(`up${n}`), ...MOD, title, lane: "team", buildState: "ready", createdAt: date(T0 - ago) } });
      const concept = (n: string, l: { id: string }, name: string, extra: object = {}) => prisma.concept.create({ data: { id: id(n), userId: u, lectureId: l.id, ...MOD, handle: `K${++seq}`,
        name, rank: "A", card: "{}", lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built", createdAt: date(T0 - 40 + seq), ...extra } });
      const fact = (n: string, c: C, type: string, facet: string, value: string, text: string, extra: object = {}) => prisma.conceptFact.create({ data: { id: id(n), userId: u,
        conceptId: c.id, lectureId: c.lectureId, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type, facet, subject: "Varianz", value, text, anchor: text, page: seq % 9 + 1,
        status: "verified", match: "exact", tier: "T1", ...extra } });
      const row = (n: string, c: C, unitKind: string, unitId: string, extra: object = {}) => prisma.conceptMemory.create({ data: { id: id(n), userId: u, conceptId: c.id,
        lectureId: c.lectureId, ...MOD, unitKind, unitId, tier: "T1", phase: "review", reps: 3, stability: 6, lastReviewAt: date(T0 - 5), ladderDueDate: date(T0 + 3),
        nextReviewDate: date(T0 + 3), ...extra } });
      const tg = (x: object) => js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...x });
      const item = (n: string, l: { id: string }, c: { id: string }, family: string, x: object, extra: object = {}) => prisma.conceptItem.create({ data: { id: id(n), userId: u, ...MOD,
        lectureId: l.id, conceptId: c.id, family, lane: family === "deep" ? "depth" : "quick", text: "Was misst die Varianz?", secret: js({ family }), targets: tg(x),
        dedupeKey: id(`k${++seq}`), status: "live", ...extra } });
      const answer = (n: string, itemId: string, day: number) => prisma.conceptAttempt.create({ data: { id: id(n), userId: u, itemId, clientAttemptId: id(`ca${++seq}`), studyDay: day,
        submittedAt: new Date(date(day).getTime() + 36e6), signalSentAt: date(day + 1), status: "graded", verdict: "correct" } });
      const merge = async (n: string, from: { id: string }, to: { id: string }, keyMap: Record<string, string> = {}, refine: [string, string][] = [], conflict: [string, string][] = []) => {
        const e = await prisma.conceptEdge.create({ data: { id: id(n), userId: u, fromId: from.id, toId: to.id, type: "SAME_AS", basis: "name", origin: "linker", status: "proposed",
          fromModule: MOD.moduleCode, toModule: MOD.moduleCode } });
        await M.acceptMerge(u, e.id, NOW);
        const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge", periodKey: { startsWith: `merge:${e.id}:` } } });
        const reply = { refine: refine.map(([newKey, oldKey]) => ({ newKey, oldKey, note: "genauer" })), conflict: conflict.map(([newKey, oldKey]) => ({ newKey, oldKey, note: "n − 1?" })), distinct: [] };
        const out = await applyMerge(u, JSON.parse(run.input), Object.keys(keyMap).length ? [{ part: 1, reply, keyMap }] : [], { taskId: id(`task-${n}`), now: NOW });
        if (out.status !== "applied") throw new Error(`world ${t}: merge ${n} ${out.status}`);
      };
      const DEF = ["definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."] as const;
      const [L0, L1] = [await lecture("L0", "VL 2 Streuungsmaße", 30), await lecture("L1", "VL 5 Streuung und Stichprobe", 9)];
      const T = await concept("T", L0, "Varianz"), S = await concept("S", L1, "Varianz"), Q = await concept("Q", L0, "Spannweite");
      const S2 = await concept("S2", L1, "Varianz (Leiter)", { lane: "ladder", tracked: true, trackedReason: "user", level: 4, lastGradedAt: date(T0 - 10), ladderDueDate: date(T0 + 20),
        nextReviewDate: date(T0 + 20), dialsAdoptedAt: date(T0 - 9), kern: true, depth: 3, depthPasses: 1 });
      // the target's: a definition repeated by the source (no row), a side of a conflict, one the source refines, one whose row its refiner takes
      await fact("Y", T, ...DEF);
      const X0 = await fact("X0", T, "property", "computed_by", "durch n", "Die Varianz teilt durch n.");
      const X1 = await fact("X1", T, "property", "conditions", "n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      const X2 = await fact("X2", T, "property", "measured_by", "Quadratsumme", "Die Varianz misst die Quadratsumme der Abweichungen.");
      await row("rX0", T, "fact", X0.id); await row("rX1", T, "fact", X1.id); await row("rX2", T, "fact", X2.id, { stability: 11 }); await row("rT", T, "core", T.id, { phase: "new", reps: 0 });
      const D = await fact("D", S, ...DEF);
      const Z = await fact("Z", S, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      const Y1 = await fact("Y1", S, "property", "conditions", "n − 1, erwartungstreu", "Mit n − 1 schätzt die Stichprobenvarianz erwartungstreu.");
      const Y2 = await fact("Y2", S, "property", "measured_by", "Quadratsumme je Freiheitsgrad", "Die Varianz misst die Quadratsumme je Freiheitsgrad.");
      await row("rD", S, "fact", D.id, { stability: 9 }); await row("rZ", S, "fact", Z.id); await row("rY1", S, "fact", Y1.id);
      await row("rS2", S2, "core", S2.id, { stability: 21, lastReviewAt: date(T0 - 10), ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20) });
      const twin = await item("twin", L1, S, "deep", { cores: [S.id], primary: { kind: "core", id: S.id } }, { legacyQuestionId: id("q1"), gradingMode: "legacy", authorRole: "legacy", depth: 1 });
      const tItem = await item("tItem", L0, T, "deep", { cores: [T.id], primary: { kind: "core", id: T.id } }, { depth: 1 });
      await item("qItem", L0, Q, "reverse_cue", {});
      await answer("a1", twin.id, T0 - 4); await answer("a2", tItem.id, T0 - 6);
      await merge("e1", S, T, { E1: X0.id, F1: Z.id, E2: X1.id, F2: Y1.id, E3: X2.id, F3: Y2.id }, [["F2", "E2"], ["F3", "E3"]], [["F1", "E1"]]);
      if (kern) await merge("e2", S2, T);
      return { u, t, L0, L1 };
    }

    /** His rows, seeded ids as `X_<name>`, new ids `<NEW>`, bookkeeping instants out (`version` kept: a resume writes no row twice). */
    async function state(u: string, t: string): Promise<Record<string, string[]>> {
      const w = { where: { userId: u } };
      const tables: Record<string, unknown[]> = {
        ConceptLecture: await prisma.conceptLecture.findMany(w), Concept: await prisma.concept.findMany(w), ConceptFact: await prisma.conceptFact.findMany(w),
        ConceptMemory: await prisma.conceptMemory.findMany(w), ConceptItem: await prisma.conceptItem.findMany(w), ConceptAttempt: await prisma.conceptAttempt.findMany(w),
        ConceptEdge: await prisma.conceptEdge.findMany(w), ConceptCardRevision: await prisma.conceptCardRevision.findMany(w),
      };
      const re = new RegExp(`${t}_`, "g"), DROP = new Set(["createdAt", "updatedAt"]);
      const norm = (x: unknown): unknown => x instanceof Date ? x.toISOString() : Array.isArray(x) ? x.map(norm)
        : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => !DROP.has(k)).map(([k, v]) => [k, norm(v)]))
          : typeof x === "string" ? x.replace(re, "X_").replace(/\bc[a-z0-9]{24}\b/g, "<NEW>") : x;
      return Object.fromEntries(Object.entries(tables).map(([k, rows]) => [k, rows.map((r) => js(norm(r))).sort()]));
    }
    const diff = (a: Record<string, string[]>, b: Record<string, string[]>) =>
      Object.keys(a).flatMap((k) => [...a[k].filter((r) => !b[k].includes(r)).map((r) => `${k} uncut ${r.slice(0, 400)}`), ...b[k].filter((r) => !a[k].includes(r)).map((r) => `${k} resumed ${r.slice(0, 400)}`)]);
    const unprefixed = (x: unknown, t: string) => js(x).replaceAll(`${t}_`, "X_");
    const counts = async (u: string) => js(await Promise.all([prisma.conceptLecture.count({ where: { userId: u } }), prisma.concept.count({ where: { userId: u } }),
      prisma.conceptFact.count({ where: { userId: u } }), prisma.conceptMemory.count({ where: { userId: u } }), prisma.conceptItem.count({ where: { userId: u } }),
      prisma.conceptAttempt.count({ where: { userId: u } })]));

    // §2 every cut, resumed: the target's lecture (moves, a conflict side, a promotion) and the source's (an adopted Kern, refinements)
    for (const [lecture, label] of [["L0", "the target's lecture"], ["L1", "the source's lecture"]] as const) {
      console.log(`§2 every cut, resumed — ${label}`);
      const ref = await world(`ref${lecture}`);
      const refOut = await deleteLecture(ref.u, ref[lecture].id, NOW);
      const end = await state(ref.u, ref.t);
      const n = await world(`n${lecture}`);
      counting = true; writes = 0;
      const first = await rehomeMergesBeforeDelete(n.u, n[lecture].id, NOW);
      const total = writes;
      writes = 0;
      const second = await rehomeMergesBeforeDelete(n.u, n[lecture].id, NOW);
      counting = false;
      check(`uncut: the re-home wrote ${total} rows; a second call writes nothing and finds the same survivors`, total >= 5 && writes === 0
        && js(second) === js({ ...ZERO, survivors: first.survivors }), { first, second, writes });
      await deleteLecture(n.u, n[lecture].id, NOW);
      check("a re-home first, then the delete: the uncut end state", diff(end, await state(n.u, n.t)).length === 0, diff(end, await state(n.u, n.t)).slice(0, 6));
      const failed: number[] = [], shown: string[] = [];
      for (let k = 1; k <= total; k++) {
        const w = await world(`c${lecture}${k}`);
        const before = await counts(w.u);
        counting = true; writes = 0; cutAt = k;
        let cut = false;
        try { await deleteLecture(w.u, w[lecture].id, NOW); } catch (err) { cut = (err as Error).message === "CUT"; if (!cut) throw err; }
        counting = false; cutAt = Infinity;
        const kept = (await counts(w.u)) === before;
        const out = await deleteLecture(w.u, w[lecture].id, NOW);
        const d = diff(end, await state(w.u, w.t));
        if (!cut || !kept || unprefixed(out, w.t) !== unprefixed(refOut, ref.t) || d.length) { failed.push(k); if (shown.length < 6) shown.push(`k=${k} cut=${cut} kept=${kept} ${js(out)}`, ...d.slice(0, 3)); }
      }
      check(`a cut after each of the ${total} writes: deleteLecture throws, nothing is deleted; the next call answers as the uncut one and ends in its state`,
        failed.length === 0, { failed, shown });
    }

    // §3 counters: no merge touching the lecture → no re-home read beyond the gate's, no write, the delete as before
    console.log("§3 counters");
    {
      let seq = 0;
      const u = (await prisma.user.create({ data: { email: "plain@rehome.test" } })).id;
      await prisma.appConfig.create({ data: { userId: u, currentSemester: 1, modulePresets: "[]", language: "german", conceptsOverride: true, conceptEngine: "team" } });
      const lecture = (title: string) => prisma.conceptLecture.create({ data: { userId: u, uploadId: `plain-${++seq}`, ...MOD, title, lane: "team", buildState: "ready" } });
      const concept = (l: { id: string }, name: string) => prisma.concept.create({ data: { userId: u, lectureId: l.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team",
        cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built" } });
      const unit = async (c: { id: string; lectureId: string }, value: string) => {
        const f = await prisma.conceptFact.create({ data: { userId: u, conceptId: c.id, lectureId: c.lectureId, handle: `F${++seq}`, type: "property", facet: "conditions", subject: "Median",
          value, text: `Der Median setzt ${value} Daten voraus.`, anchor: value, page: 2, status: "verified", match: "exact" } });
        await prisma.conceptMemory.create({ data: { userId: u, conceptId: c.id, lectureId: c.lectureId, ...MOD, unitKind: "fact", unitId: f.id, phase: "review", reps: 2,
          ladderDueDate: date(T0 + 4), nextReviewDate: date(T0 + 4) } });
        await prisma.conceptItem.create({ data: { userId: u, ...MOD, lectureId: c.lectureId, conceptId: c.id, family: "reverse_cue", lane: "quick", text: "Welches Skalenniveau?",
          secret: "{}", targets: js({ facts: [f.id], primary: { kind: "fact", id: f.id } }), dedupeKey: `p${++seq}`, status: "live" } });
      };
      const [La, Lb] = [await lecture("VL 1 Lagemaße"), await lecture("VL 3 Median")];
      const [ca, cb] = [await concept(La, "Modus"), await concept(Lb, "Median")];
      await unit(ca, "nominal"); await unit(cb, "ordinal");
      const other = async () => js(await Promise.all([prisma.concept.findMany({ where: { lectureId: Lb.id }, select: { id: true, version: true, updatedAt: true } }),
        prisma.conceptFact.findMany({ where: { lectureId: Lb.id }, select: { id: true, version: true, updatedAt: true } }),
        prisma.conceptMemory.findMany({ where: { lectureId: Lb.id }, select: { id: true, version: true, updatedAt: true } }),
        prisma.conceptItem.findMany({ where: { lectureId: Lb.id }, select: { id: true, version: true, updatedAt: true, status: true } })]));
      const keep = await other();
      counting = true; writes = 0; appConfigOps = 0;
      const r = await rehomeMergesBeforeDelete(u, La.id, NOW);
      const [rehomeWrites, rehomeEngineReads] = [writes, appConfigOps];
      writes = 0;
      const del = await deleteLecture(u, La.id, NOW);
      counting = false;
      check("an account without a merge: the re-home answers zeros, writes nothing and never reads the engine (PRIORMUT-2: the merge read gates it)",
        js(r) === js(ZERO) && rehomeWrites === 0 && rehomeEngineReads === 0, { r, rehomeWrites, rehomeEngineReads });
      check("… and the delete answers as before, writing none of the re-home's tables; the other lecture's rows untouched (versions, updatedAt)",
        js(del) === js({ uploadId: La.uploadId, sourceMaterialContent: null, archiveStillUsed: false, retracked: 0 }) && writes === 0 && (await other()) === keep, { del, writes });

      // a merge elsewhere: a lecture it never touched is deleted without a re-home write
      const [Lc, Ld, Le] = [await lecture("VL 4 Streuung"), await lecture("VL 6 Streuung und Stichprobe"), await lecture("VL 8 Regression")];
      const [t, s] = [await concept(Lc, "Varianz"), await concept(Ld, "Varianz")];
      await concept(Le, "Regressionsgerade");
      await prisma.concept.update({ where: { id: s.id }, data: { mergedIntoId: t.id } });
      counting = true; writes = 0;
      const r2 = await rehomeMergesBeforeDelete(u, Le.id, NOW);
      const del2 = await deleteLecture(u, Le.id, NOW);
      counting = false;
      check("a merge elsewhere: a lecture it never touched → zeros, no write of the re-home's tables", js(r2) === js(ZERO) && writes === 0 && del2?.retracked === 0, { r2, writes });
      // a team source's lecture whose merge moved nothing it holds: the gate stays shut too
      counting = true; writes = 0;
      const r3 = await rehomeMergesBeforeDelete(u, Ld.id, NOW);
      counting = false;
      check("a merged team source's lecture, its target holding nothing of it → zeros, no write", js(r3) === js(ZERO) && writes === 0, r3);

      // a cut in the cleanup of a delete without a survivor: logged after ONE attempt, the delete answers as before (P15)
      const Lf = await lecture("VL 9 Quantile");
      await unit(await concept(Lf, "Quartil"), "ordinal");
      cut((o) => o.model === "ConceptItem" && o.operation === "findMany" && !!(o.args?.where?.status as { notIn?: unknown } | undefined)?.notIn, 2);
      const delF = await deleteLecture(u, Lf.id, NOW).catch((e: Error) => e.message);
      const unused = rejectLeft;
      cut(null);
      check("counter: without a survivor a failed cleanup is logged after one attempt and the delete answers as before (no throw)",
        js(delF) === js({ uploadId: Lf.uploadId, sourceMaterialContent: null, archiveStillUsed: false, retracked: 0 }) && unused === 1
          && !(await prisma.conceptLecture.findUnique({ where: { id: Lf.id } })), { delF, unused });
    }

    // §4 a cut after the cascade, resumed (PRIORMUT-1; recheck): as the header says; the store removes the material file only
    // on a throw, and only when no sibling of the upload uses it
    console.log("§4 a cut after the cascade, resumed");
    {
      const { lectureDeletedNote } = await import("../src/lib/concepts/concept-merge-rehome");
      /** `at`, from the lecture's cascade on. */
      const afterCascade = (at: (o: Op) => boolean) => { let on = false; return (o: Op) => (on ||= o.model === "ConceptLecture" && o.operation === "deleteMany") && at(o); };
      const factDel = (o: Op) => o.model === "ConceptFact" && o.operation === "deleteMany" && !!o.args?.where?.id;
      const ends: Record<string, Record<string, string[]>> = {};
      for (const k of ["L0", "L1"] as const) {
        const r = await world(`pe${k}`, k === "L0");
        await deleteLecture(r.u, r[k].id, NOW);
        ends[k] = await state(r.u, r.t);
      }
      const cases: [string, "L0" | "L1", (o: Op) => boolean, number, boolean][] = [
        ["the cleanup's fact delete once (its second attempt finishes)", "L0", factDel, 1, false],
        ["the cleanup's items read twice (nothing deleted yet)", "L0", (o) => o.model === "ConceptItem" && o.operation === "findMany"
          && !!(o.args?.where?.status as { notIn?: unknown } | undefined)?.notIn, 2, true],
        ["the cleanup's sources read twice (its last step)", "L0", (o) => o.model === "ConceptSource" && o.operation === "findMany", 2, false],
        ["the cleanup's fact delete twice", "L0", factDel, 2, true],
        ["the siblings count", "L0", (o) => o.model === "ConceptLecture" && o.operation === "count" && !!o.args?.where?.uploadId, 1, true],
        ["the source's lecture (no Kern merge: a survivor, nothing re-homed; a sibling uses the file), the cleanup's fact delete twice", "L1", factDel, 2, true],
      ];
      for (const [i, [label, k, at, times, throws]] of cases.entries()) {
        const w = await world(`pc${i}`, k === "L0");
        const L = w[k], file = `https://storage.googleapis.com/srs-test/${w.t}.pdf`, removed: string[] = [];
        await prisma.conceptLecture.update({ where: { id: L.id }, data: { sourceMaterialContent: js({ fileUrl: file }), ...(k === "L1" ? { uploadId: w.L0.uploadId } : {}) } });
        cut(afterCascade(at), times);
        const first = await deleteLecture(w.u, L.id, NOW, { removeFile: async (url) => { removed.push(url); } }).then((x) => x?.uploadId ?? null, (e: Error) => `threw: ${e.message}`);
        cut(null);
        const ghosts = (await prisma.conceptFact.findMany({ where: { userId: w.u, lectureId: L.id }, select: { id: true } })).map((f) => f.id);
        const ghostRows = await prisma.conceptMemory.count({ where: { userId: w.u, unitKind: "fact", unitId: { in: ghosts } } });
        const revs = await prisma.conceptCardRevision.count({ where: { userId: w.u, note: lectureDeletedNote(L.id) } });
        if (!throws) {
          const d = diff(ends[k], await state(w.u, w.t));
          check(`${label} rejected: the delete answers the lecture, its survivor's card revised once — the uncut end state; the file left to the route`,
            first === L.uploadId && revs === 1 && d.length === 0 && !removed.length, { first, revs, removed, d: d.slice(0, 6) });
          continue;
        }
        const fileGone = times > 1 && k === "L0";
        check(`${label} rejected: the delete throws (the route's 500), the lecture gone, its facts still on the survivor${at === factDel ? " without a row" : ""
          }, no card revision; the material file ${fileGone ? "removed" : "kept"}`,
          !!first?.startsWith("threw") && !(await prisma.conceptLecture.findUnique({ where: { id: L.id } })) && ghosts.length > 0 && revs === 0
            && (at !== factDel || ghostRows === 0) && js(removed) === js(fileGone ? [file] : []), { first, ghosts, ghostRows, revs, removed });
        if (i === 3) {
          await prisma.appConfig.update({ where: { userId: w.u }, data: { conceptEngine: "ladder" } });
          const before = await state(w.u, w.t);
          const out = await deleteLecture(w.u, L.id, NOW);
          check("counter: under „Leiter“ the retry answers null and writes nothing (as at P15)", out === null && diff(before, await state(w.u, w.t)).length === 0, diff(before, await state(w.u, w.t)).slice(0, 4));
          await prisma.appConfig.update({ where: { userId: w.u }, data: { conceptEngine: "team" } });
          for (const [what, at2] of [["its engine read", (o: Op) => o.model === "AppConfig"], ["its fact delete", factDel]] as const) {
            const mid = await state(w.u, w.t);
            cut(at2);
            const again = await deleteLecture(w.u, L.id, NOW).then((x) => js(x), (e: Error) => `threw: ${e.message}`);
            cut(null);
            const left = await prisma.conceptFact.count({ where: { userId: w.u, lectureId: L.id } });
            check(`… a retry whose finish fails at ${what} throws too (the route's 500, his row back for the next one); nothing written`,
              again.startsWith("threw") && left === ghosts.length && diff(mid, await state(w.u, w.t)).length === 0, { again, left });
          }
        }
        const retry = await deleteLecture(w.u, L.id, NOW);
        // the source's lecture: its first attempt staled the twin naming the gone S before its fact delete failed
        const d = diff(ends[k], await state(w.u, w.t));
        check("… the retry answers null (the route's 404) and finishes the delete: the uncut end state", retry === null && d.length === 0, d.slice(0, 6));
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-16): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
