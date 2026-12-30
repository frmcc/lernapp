// @suite teamupload
/**
 * The Konzept-Lernen team upload's stops (book §4.7) — run with `npm run test:teamupload` (the harness:
 * tests/team-upload-harness.ts; the failure paths, caps and done lines: tests/test-team-upload-edges.ts). A stop before any
 * verified fact cancels the run and removes the upload's rows; a stop after one keeps what was built. Moved verbatim from
 * tests/test-team-upload-edges.ts (its §5) into a world of its own: [P9h6, run-13 S3] the open-line gap call added a
 * builder call to every upload there, and the stop after a verified fact met the shared Abo login's pacing hour
 * (`src/lib/concepts/concept-team-queue.ts › backgroundCallsSince`, 40 background calls) before its verifier ran — the
 * stream's 15 minutes ended first. [bug sweep #47] „Fortsetzen“ / „Nochmal bauen“ after a unit build failed for good
 * (`src/lib/concepts/concept-team-runs.ts › resumeRun`) sets its `unbuilt` units pending, so the rebuilt build's late
 * reduce and verifies commit their cards and rows and the night finds the lecture ready. [bug sweep #51] A chunk its timeout
 * split (`src/lib/concepts/concept-team-dag.ts › splitsOnTimeout`) gets no night retry, its unit's own `:u<n>` build does
 * (`src/lib/team/team-night-upkeep.ts › knowledgeRetries`); revived anyway and timed out again, it splits no unit whose own
 * build exists (`src/lib/team/team-builder-failed.ts › builderFailed`). [credits-run review] Revived, a chunk and its unit's own build
 * wait for each other whichever fails first, so the reduce of the one that replies commits the card (an open gap build holds
 * nothing: it names every unit); once the settle is done a failed build ends its units itself: a studied one gets its card, the
 * rest is `unbuilt` for the night, never `pending` with nothing left to commit it. Statistics only (root rule 12).
 */
import type { ReduceContext, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { BuilderTaskInput } from "../src/lib/concepts/concept-knowledge";
import { BUILD_NOTHING, BUILD_TWO, BUILD_UNITS, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, drive, fact, finish, line, openWorld, readerReply, status } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-stops-test");
  const { prisma, model, mkUser, upload } = w;
  try {
    const { PipelineCancelledError } = await import("../src/lib/jobs/pipeline-cancel");
    const MS = { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 5_000 };
    const k1Of = async (userId: string, uploadId: string) => {
      const lecture = await prisma.conceptLecture.findFirst({ where: { userId, uploadId } });
      const coverage = JSON.parse(lecture?.coverage ?? "{}") as { k1?: { uncovered?: { sourceId: string; from: number; to: number }[] } };
      return { lecture, uncovered: coverage.k1?.uncovered ?? [], units: lecture ? await prisma.concept.findMany({ where: { userId, lectureId: lecture.id } }) : [] };
    };

    // §5 stops
    console.log("a stop before any verified fact: cancelled, and the upload's rows go");
    {
      const w0 = await mkUser();
      const c = new ManualClock(T0);
      let stop = false;
      // The tray's stop while the Reader reads: the job's flag (the executor's checker) and the stream's own.
      const stopped = model(c, { "reader:#1": readerReply(6, [U_VAR, U_SD, U_RANGE]) }, { reader: 20_000 }, (role) => {
        if (role !== "reader") return;
        stop = true;
        void prisma.backgroundJob.updateMany({ where: { userId: w0 }, data: { cancelRequested: true } });
      });
      const r = await upload(w0, c, stopped.gen, { throwIfCancelled: async () => { if (stop) throw new PipelineCancelledError("german"); } });
      const last = r.events[r.events.length - 1];
      check("error{cancelled:true} „Gestoppt — nichts gespeichert.“", last?.event === "error" && last.data.cancelled === true && last.data.message === "Gestoppt — nichts gespeichert.", last);
      check("the run and the job are cancelled", (await prisma.conceptRun.findUnique({ where: { id: r.jobId } }))?.status === "cancelled" && (await prisma.backgroundJob.findUnique({ where: { id: r.jobId } }))?.status === "cancelled");
      check("sources and lectures are gone, no builder ran", (await prisma.conceptSource.count({ where: { userId: w0 } })) === 0 && (await prisma.concept.count({ where: { userId: w0 } })) === 0 && !stopped.calls.includes("builder"));
    }

    console.log("a stop after a verified fact: cancelled, and what was built stays");
    {
      const k = await mkUser();
      const c = new ManualClock(T0);
      let stop = false;
      const m = model(c, { "reader:#1": readerReply(6, [U_VAR, U_SD, U_RANGE]), "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, MS, (role) => { if (role === "verifier") stop = true; });
      const verified = () => prisma.conceptFact.count({ where: { userId: k, status: "verified" } });
      // The tray's stop lands on the stream's first look after the verifier's verdicts.
      const r = await upload(k, c, m.gen, { throwIfCancelled: async () => { if (stop && (await verified()) > 0) throw new PipelineCancelledError("german"); } });
      const last = r.events[r.events.length - 1];
      check("error{cancelled:true} „Gestoppt — bereits gebaute Karten und belegte Fakten bleiben.“",
        last?.event === "error" && last.data.cancelled === true && last.data.message === "Gestoppt — bereits gebaute Karten und belegte Fakten bleiben.", last);
      check("…the run and the job are cancelled; sources, lecture, cards and verified facts stay",
        (await prisma.conceptRun.findUnique({ where: { id: r.jobId } }))?.status === "cancelled" && (await prisma.backgroundJob.findUnique({ where: { id: r.jobId } }))?.status === "cancelled"
        && (await prisma.conceptSource.count({ where: { userId: k } })) === 1 && !!(await k1Of(k, r.jobId)).lecture && (await verified()) > 0);
    }

    console.log("„Nochmal bauen“ after a failed unit build: the rebuilt units get their cards (bug sweep #47)");
    {
      const { resumeRun } = await import("../src/lib/concepts/concept-team-runs");
      const { lanesFor, runDrainSlice } = await import("../src/lib/team/team-drain");
      const { knowledgeRetries } = await import("../src/lib/team/team-night-upkeep");
      const f = await mkUser();
      const c = new ManualClock(T0);
      // The units chunk fails for good (a permanent error); the gap builds find nothing.
      const broke = model(c, { "reader:#1": readerReply(6, [U_VAR, U_SD, U_RANGE]), "builder:#1": "!throw model not cli-servable", "builder:default": BUILD_NOTHING }, MS);
      const r = await upload(f, c, broke.gen);
      const units = () => prisma.concept.findMany({ where: { userId: f }, orderBy: { handle: "asc" }, select: { id: true, buildState: true, cardRev: true } });
      const failed = await units();
      const lecture = async () => (await k1Of(f, r.jobId)).lecture?.buildState;
      check("the failed build leaves its three units unbuilt, the lecture degraded",
        failed.length === 3 && failed.every((u) => u.buildState === "unbuilt" && u.cardRev === 0) && (await lecture()) === "degraded", { failed, lecture: await lecture() });
      const res = await resumeRun(r.jobId, new Date(c.now()));
      check("…the retry revives the build and sets its units pending again", (res?.revived ?? 0) >= 1 && (await units()).every((u) => u.buildState === "pending"), [res, await units()]);
      const fixed = model(c, { "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, MS);
      await drive(runDrainSlice(f, c, fixed.gen, {
        registry: w.REG, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
        modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
      }), c);
      const rebuilt = await units();
      const rows = await prisma.conceptMemory.count({ where: { userId: f, conceptId: { in: rebuilt.map((u) => u.id) } } });
      check("…the rebuilt build and its verifies commit every unit's card and memory rows (no unit left unbuilt)",
        fixed.calls.includes("builder") && fixed.calls.includes("verifier") && rebuilt.every((u) => u.buildState === "built" && u.cardRev === 1) && rows >= 3, { calls: fixed.calls, rebuilt, rows });
      const night = await knowledgeRetries(f, "2026-10-15", new Date(c.now() + 86_400_000));
      check("…so the night retries nothing and the lecture turns ready", night.builders === 0 && night.lectures === 1 && (await lecture()) === "ready", { night, lecture: await lecture() });
    }

    console.log("a chunk its timeout split: the night retries the unit's own build, never the chunk (bug sweep #51)");
    {
      const { knowledgeRetries } = await import("../src/lib/team/team-night-upkeep");
      const { TEAM_TASK_ERRORS } = await import("../src/lib/concepts/concept-team-policy");
      const { unitBuildKey } = await import("../src/lib/concepts/concept-team-dag");
      const { storedWorlds } = await import("./team-upload-p9h-fixtures");
      const g = await mkUser();
      const UP = "up-night-split";
      const x = await (await storedWorlds(w, g)).world(UP);
      const [v, sd, range] = [await x.unit("Varianz", "Definition", 1), await x.unit("Standardabweichung", "Definition", 2), await x.unit("Spannweite", "Definition", 3)];
      await prisma.concept.updateMany({ where: { id: { in: [v.id, range.id] } }, data: { buildState: "built" } });
      await prisma.concept.update({ where: { id: sd.id }, data: { buildState: "unbuilt" } });
      // build:construct:0 timed out and split; :u0 and :u2 built their units, :u1 (the Standardabweichung) failed for good.
      const KEY = "build:construct:0";
      const task = (key: string, unitIds: string[], status: string, error: string | null, at: number) => prisma.conceptTask.create({ data: {
        runId: UP, userId: g, key, role: "builder", groupKey: "build", priorityClass: 1, priority: 70, status, error, attempts: 1, finishedAt: new Date(at),
        input: JSON.stringify({ family: "construct", mode: "units", chunkOrder: 0, unitIds, pages: [] }),
      } });
      const chunk = await task(KEY, [v.id, sd.id, range.id], "failed", TEAM_TASK_ERRORS.timeout, T0);
      await task(unitBuildKey(KEY, 0), [v.id], "done", null, T0 + 1_000);
      const own = await task(unitBuildKey(KEY, 1), [sd.id], "failed", TEAM_TASK_ERRORS.timeout, T0 + 2_000);
      await task(unitBuildKey(KEY, 2), [range.id], "done", null, T0 + 3_000);
      const night = await knowledgeRetries(g, "2026-10-15", new Date(T0 + 86_400_000));
      const statusOf = async (id: string) => (await prisma.conceptTask.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
      const sdState = async () => (await prisma.concept.findUniqueOrThrow({ where: { id: sd.id }, select: { buildState: true } })).buildState;
      check("the night queues the unit's own build again (one builder), the chunk stays failed, the Standardabweichung pending",
        night.builders === 1 && (await statusOf(own.id)) === "queued" && (await statusOf(chunk.id)) === "failed" && (await sdState()) === "pending",
        { night, own: await statusOf(own.id), chunk: await statusOf(chunk.id), sd: await sdState() });

      // A chunk revived after its split anyway (an earlier night, „Fortsetzen“) that times out again: no split onto the taken key.
      const builder = w.REG.builder as unknown as { onFailed: (ctx: ReduceContext, t: TaskRecord<BuilderTaskInput>) => Promise<{ followUps: { key: string }[]; warnings: string[] }> };
      const run = { id: UP, userId: g, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1, callCap: 40, callCount: 12, input: { uploadId: UP } } as unknown as RunRecord;
      const ctx: ReduceContext = { userId: g, language: "german", now: new Date(T0), run, served: null, taskId: chunk.id, warn: () => {} };
      const record = { ...chunk, deps: [], input: JSON.parse(chunk.input) } as unknown as TaskRecord<BuilderTaskInput>;
      await prisma.conceptTask.update({ where: { id: chunk.id }, data: { status: "failed", error: TEAM_TASK_ERRORS.timeout } });
      await prisma.conceptTask.update({ where: { id: own.id }, data: { status: "queued", error: null } });
      await prisma.concept.update({ where: { id: sd.id }, data: { buildState: "pending" } });
      const busy = await builder.onFailed(ctx, record);
      check("…its own build still open: no new task, the unit stays pending for it", busy.followUps.length === 0 && (await sdState()) === "pending", { busy, sd: await sdState() });
      await prisma.conceptTask.update({ where: { id: own.id }, data: { status: "failed" } });
      const ended = await builder.onFailed(ctx, record);
      check("…its own build ended: no new task, the unit unbuilt („Nochmal bauen“), never pending with no build",
        ended.followUps.length === 0 && (await sdState()) === "unbuilt" && ended.warnings.includes(`${KEY} failed: 1 unit(s) unbuilt`), { ended, sd: await sdState() });
      // [lane review] Its own build replied with no fact (EMPTY, its re-ask EMPTY too): the settle closes the unit empty. Unbuilt, nothing
      // would reach it — the night skips the chunk and that build did not fail. A re-ask of it that died is what the night retries.
      const { EMPTY_RETRY_SUFFIX } = await import("../src/lib/concepts/concept-silent-content");
      await prisma.conceptTask.update({ where: { id: own.id }, data: { status: "done", error: null } });
      await prisma.concept.update({ where: { id: sd.id }, data: { buildState: "pending" } });
      const replied = await builder.onFailed(ctx, record);
      check("…its own build replied with no fact: no new task, the unit stays pending for the settle, never unbuilt with nothing to retry it",
        replied.followUps.length === 0 && (await sdState()) === "pending" && replied.warnings.includes(`${KEY} failed: 0 unit(s) unbuilt`), { replied, sd: await sdState() });
      const reask = await task(`${unitBuildKey(KEY, 1)}${EMPTY_RETRY_SUFFIX}`, [sd.id], "failed", TEAM_TASK_ERRORS.timeout, T0 + 4_000);
      await prisma.concept.update({ where: { id: sd.id }, data: { buildState: "pending" } });
      const dead = await builder.onFailed(ctx, record);
      const after = await knowledgeRetries(g, "2026-10-16", new Date(T0 + 2 * 86_400_000));
      check("…its re-ask failed: the unit unbuilt, and the night queues that re-ask again (the unit pending for it)",
        dead.followUps.length === 0 && dead.warnings.includes(`${KEY} failed: 1 unit(s) unbuilt`) && after.builders === 1 && (await statusOf(reask.id)) === "queued" && (await sdState()) === "pending",
        { dead, after, reask: await statusOf(reask.id), sd: await sdState() });
    }

    // Each scenario its own hour: the 40 background calls of the shared login's pacing sum across a file (see above).
    console.log("revived together, a chunk and its unit's own build wait for each other: the one that replies commits the card (credits-run review)");
    {
      const { resumeRun } = await import("../src/lib/concepts/concept-team-runs");
      const { lanesFor, runDrainSlice } = await import("../src/lib/team/team-drain");
      const { knowledgeRetries } = await import("../src/lib/team/team-night-upkeep");
      const { ROLE_STATIC } = await import("../src/lib/concepts/concept-team-contract");
      const TIMEOUT = "!throw Antigravity CLI timed out after 20 min", REFUSED = "!throw model not cli-servable";
      /** One unit's own build: its page's definition. */
      const ownReply = (name: string) => {
        const [page, value] = name === "Varianz" ? [2, "mittlere quadrierte Abweichung der Messwerte vom Mittelwert"] : [3, "Wurzel aus der Varianz"];
        return [fact("F1", "U1", "definition", "definition", "T1", name, "ist", value as string, page as number, line(name, 0)), status("U1", "F1", "example"), "===SUMMARY_START===", "FACTS: 1", "UNITS: 1", "===SUMMARY_END==="].join("\n");
      };
      /** An upload whose chunk timed out and split, every own build refused (its units unbuilt, its lecture degraded), then „Nochmal bauen“. */
      const revived = async (hour: number) => {
        const u = await mkUser();
        const c = new ManualClock(T0 + hour * 3_600_000);
        const broke = model(c, { "reader:#1": readerReply(4, [U_VAR, U_SD]), "builder:#1": TIMEOUT, "builder:default": REFUSED }, MS);
        const r = await upload(u, c, broke.gen);
        const units = () => prisma.concept.findMany({ where: { userId: u }, select: { id: true, buildState: true, cardRev: true } });
        const before = await units();
        const res = await resumeRun(r.jobId, new Date(c.now()));
        const after = await units();
        check("…the chunk and both own builds failed, the two units unbuilt; „Nochmal bauen“ revives them all and sets the units pending",
          before.length === 2 && before.every((x) => x.buildState === "unbuilt") && (res?.revived ?? 0) >= 3 && after.every((x) => x.buildState === "pending"), { before, res, after });
        const tasks = () => prisma.conceptTask.findMany({ where: { runId: r.jobId, role: "builder" }, select: { key: true, status: true, error: true } });
        const drain = (gen: Parameters<typeof runDrainSlice>[2]) => drive(runDrainSlice(u, c, gen, {
          registry: w.REG, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
          modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
        }), c);
        return { u, c, r, units, tasks, drain, lecture: async () => (await k1Of(u, r.jobId)).lecture?.buildState };
      };
      /** The builders' calls by what their UNITS block names: the chunk's reply, each own build's; a repair and a gap call find nothing. */
      const answer = (run: Awaited<ReturnType<typeof revived>>, chunk: string, own: (name: string) => string) => {
        const base = model(run.c, {}, MS);
        return run.drain(async (call) => {
          if (call.stepLabel !== ROLE_STATIC.builder.meterLabel) return base.gen(call);
          const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
          const names = [...(/<<<UNITS>>>\n([\s\S]*?)\n<<<END UNITS>>>/.exec(text)?.[1] ?? "").matchAll(/NAME: ([^|]+?) \|/g)].map((m) => m[1]);
          const out = text.includes("<<<REPAIR>>>") || !names.length ? BUILD_NOTHING : names.length > 1 ? chunk : own(names[0]);
          if (out === REFUSED) throw new Error("model not cli-servable");
          return { text: out, served: null };
        });
      };

      // The revived chunk is claimed first (the oldest) and fails for another reason than a timeout, its units' own builds still queued.
      const a = await revived(2);
      await answer(a, REFUSED, ownReply);
      const aUnits = await a.units();
      const aTasks = await a.tasks();
      check("the chunk fails first with their own builds open: both own builds reply, verified, and each unit gets its card (never unbuilt under them)",
        aTasks.find((t) => t.key === "build:construct:0")?.status === "failed" && aTasks.filter((t) => /:u\d+$/.test(t.key)).every((t) => t.status === "done") && aUnits.every((x) => x.buildState === "built" && x.cardRev === 1), { aUnits, aTasks });
      const aNight = await knowledgeRetries(a.u, "2026-10-15", new Date(a.c.now() + 86_400_000));
      check("…so the night retries nothing and the lecture turns ready", aNight.builders === 0 && aNight.lectures === 1 && (await a.lecture()) === "ready", { aNight, lecture: await a.lecture() });

      // The mirror: the own builds are claimed first and fail, the chunk still open behind them, and then the chunk replies.
      const b = await revived(4);
      await prisma.conceptTask.updateMany({ where: { runId: b.r.jobId, key: "build:construct:0" }, data: { priority: 1 } });
      await answer(b, BUILD_TWO, () => REFUSED);
      const bTasks = await b.tasks();
      const bUnits = await b.units();
      check("the own builds fail first with the chunk open: the units stay pending for it, and its reply gives each unit its card",
        bTasks.find((t) => t.key === "build:construct:0")?.status === "done" && bTasks.filter((t) => /:u\d+$/.test(t.key)).every((t) => t.status === "failed") && bUnits.every((x) => x.buildState === "built" && x.cardRev === 1), { bTasks, bUnits });
    }

    console.log("a revived chunk that fails again: it ends its units itself once the settle is done (credits-run review)");
    {
      const { knowledgeRetries } = await import("../src/lib/team/team-night-upkeep");
      const { TEAM_TASK_ERRORS } = await import("../src/lib/concepts/concept-team-policy");
      const { C2_KEY, SETTLE_KEY, unitBuildKey } = await import("../src/lib/concepts/concept-team-dag");
      const { storedWorlds } = await import("./team-upload-p9h-fixtures");
      const g = await mkUser();
      const stored = await storedWorlds(w, g);
      const builder = w.REG.builder as unknown as { onFailed: (ctx: ReduceContext, t: TaskRecord<BuilderTaskInput>) => Promise<{ followUps: { key: string }[]; warnings: string[]; commits?: Record<string, number> }> };
      /** A world past its settle and c2, its chunk failed again, its units as „Nochmal bauen“ left them. */
      const past = async (UP: string, keys: string[] = [SETTLE_KEY, C2_KEY]) => {
        const x = await stored.world(UP);
        for (const key of keys) await prisma.conceptTask.create({ data: { runId: UP, userId: g, key, role: "barrier", priorityClass: 1, priority: 0, status: "done", input: "{}" } });
        const task = async (key: string, role: string, group: string, input: Record<string, unknown>, st: string, error: string | null = null) => {
          const row = await prisma.conceptTask.create({ data: { runId: UP, userId: g, key, role, groupKey: group, priorityClass: 1, priority: 70, status: st, error, attempts: 1, input: JSON.stringify(input) } });
          return { row, record: { ...row, deps: [], input } as unknown as TaskRecord<BuilderTaskInput> };
        };
        const failed = (t: { row: { id: string }; record: TaskRecord<BuilderTaskInput> }) => {
          const run = { id: UP, userId: g, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1, callCap: 40, callCount: 12, input: { uploadId: UP } } as unknown as RunRecord;
          return builder.onFailed({ userId: g, language: "german", now: new Date(T0), run, served: null, taskId: t.row.id, warn: () => {} }, t.record);
        };
        const chunk = (unitIds: string[], error: string = TEAM_TASK_ERRORS.transient) => task("build:construct:0", "builder", "build", { family: "construct", mode: "units", chunkOrder: 0, unitIds, pages: [] }, "failed", error);
        return { x, task, failed, chunk };
      };
      const stateOf = async (id: string) => (await prisma.concept.findUniqueOrThrow({ where: { id }, select: { buildState: true } })).buildState;
      const rowsOf = (id: string) => prisma.conceptMemory.count({ where: { userId: g, conceptId: id } });

      const { x, chunk, failed } = await past("up-again");
      const studied = await x.unit("Varianz", "Definition", 1);
      const library = await x.unit("Konfidenzintervall", "Definition", 3, { tier: "T2" });
      const lost = await x.unit("Median", "Definition", 5);
      const bare = await x.unit("t-Test", "Method", 2);
      await x.fact(studied.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.");
      await x.fact(library.id, 3, "Konfidenzintervall", "wird mit wachsendem n schmaler", "Das Konfidenzintervall wird mit wachsendem n schmaler.", { ...x.property, tier: "T3" });
      await x.fact(lost.id, 5, "Median", "teilt die geordnete Reihe in zwei Hälften", "Der Median teilt die geordnete Reihe in zwei Hälften.", { status: "dropped", note: "verify:CONTRADICTED" });
      const out = await failed(await chunk([studied.id, library.id, lost.id, bare.id]));
      check("the unit whose fact holds a T1 place gets its card and its row, nothing is left pending",
        (await stateOf(studied.id)) === "built" && (await rowsOf(studied.id)) >= 1 && out.commits?.cards === 1, { out, state: await stateOf(studied.id), rows: await rowsOf(studied.id) });
      check("…the library-only, the dropped-fact and the bare unit are unbuilt again, with no card and no row",
        (await Promise.all([library, lost, bare].map((u) => stateOf(u.id)))).every((s) => s === "unbuilt") && !(await rowsOf(library.id)) && !(await rowsOf(lost.id))
        && out.commits?.unbuilt === 3 && out.warnings.includes("build:construct:0 failed: 3 unit(s) unbuilt"), out);
      const night = await knowledgeRetries(g, "2026-10-15", new Date(T0 + 86_400_000));
      check("…and the night retries the chunk for those three (the studied unit stays built)",
        night.builders === 1 && (await Promise.all([library, lost, bare].map((u) => stateOf(u.id)))).every((s) => s === "pending") && (await stateOf(studied.id)) === "built", { night });

      // The chunk failed after its timeout, its unit's own build replied while it was open: verified facts, still pending (the reduce skipped it).
      const t = await past("up-again-own");
      const own = await t.x.unit("Varianz", "Definition", 1);
      const other = await t.x.unit("t-Test", "Method", 2);
      await t.x.fact(own.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.");
      await t.task(unitBuildKey("build:construct:0", 0), "builder", "build", { family: "construct", mode: "units", chunkOrder: 0, unitIds: [own.id], pages: [] }, "done");
      await t.task(unitBuildKey("build:construct:0", 1), "builder", "build", { family: "construct", mode: "units", chunkOrder: 0, unitIds: [other.id], pages: [] }, "failed", TEAM_TASK_ERRORS.timeout);
      const tOut = await t.failed(await t.chunk([own.id, other.id], TEAM_TASK_ERRORS.timeout));
      check("a chunk timed out again with its own builds ended: no new task, the unit whose own build replied gets its card, the other is unbuilt",
        tOut.followUps.length === 0 && (await stateOf(own.id)) === "built" && (await stateOf(other.id)) === "unbuilt", { tOut, own: await stateOf(own.id), other: await stateOf(other.id) });

      // What still holds a unit, and what does not: an open verify holds it; a revived gap build names every unit and holds nothing.
      const h = await past("up-again-held");
      const named = await h.x.unit("Varianz", "Definition", 1);
      const gapped = await h.x.unit("t-Test", "Method", 2);
      const carded = await h.x.unit("Median", "Definition", 5);
      const all = [named.id, gapped.id, carded.id];
      await h.x.fact(named.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", { status: "anchored", ...h.x.property, tier: "T3" });
      await h.x.fact(carded.id, 5, "Median", "teilt die geordnete Reihe in zwei Hälften", "Der Median teilt die geordnete Reihe in zwei Hälften.");
      await h.task("verify:late:0", "verifier", "verify", { unitIds: [named.id], claims: [] }, "queued");
      const gap = await h.task("gap:0", "builder", "gap", { family: "construct", mode: "gap", unitIds: all, pages: [] }, "queued");
      await h.failed(await h.chunk(all));
      check("an open verify holds its unit, a queued gap build holds no bare unit (its reduce would close it empty), and a studied unit waits for it to file its facts",
        (await stateOf(named.id)) === "pending" && (await stateOf(gapped.id)) === "unbuilt" && (await stateOf(carded.id)) === "pending",
        [named, gapped, carded].map((u) => u.id));
      await prisma.conceptTask.update({ where: { id: gap.row.id }, data: { status: "failed" } });
      const gapOut = await h.failed(gap);
      check("…that gap build failing leaves no unit stranded: the studied unit gets its card, the verify's unit still waits for its verify",
        (await stateOf(carded.id)) === "built" && (await rowsOf(carded.id)) >= 1 && (await stateOf(named.id)) === "pending" && gapOut.warnings.includes("gap build gap:0 failed — its pages stay uncovered"), gapOut);

      // Before the settle nothing changes: the settle still reads a failed build's unit with facts, a bare one is unbuilt.
      const early = await past("up-again-early", []);
      const early1 = await early.x.unit("Varianz", "Definition", 1);
      const early2 = await early.x.unit("t-Test", "Method", 2);
      await early.x.fact(early1.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", { status: "anchored" });
      await early.failed(await early.chunk([early1.id, early2.id]));
      check("before the settle: a unit with a stored fact stays pending for it, a bare one is unbuilt, as before",
        (await stateOf(early1.id)) === "pending" && (await stateOf(early2.id)) === "unbuilt", { a: await stateOf(early1.id), b: await stateOf(early2.id) });
    }
  } finally {
    w.close();
  }
  finish("stops");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
