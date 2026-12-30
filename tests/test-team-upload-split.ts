// @suite teamupload
/**
 * [owner, 2026-10-19] A builder chunk that times out is built again unit by unit — a file of `npm run test:teamupload` (the
 * harness: tests/team-upload-harness.ts; the stored-row worlds: tests/team-upload-p9h-fixtures.ts). At high effort the
 * Abo's flash now and then thinks past any deadline, and resending the chunk took all its units down with it (the
 * Entwicklungspsychologie preview: two of eight chunks timed out on all three attempts at 11 min, three at 20 min).
 * Statistics only (root rule 12).
 *
 * Pinned:
 *   §1 `concept-team-dag.ts › splitsOnTimeout`: only a units chunk of ≥ 2 units under its `buildKey` splits — a one-unit
 *      chunk, a split, a narrowed re-ask, a gap or a repair build never; `concept-team-policy.ts › classifyFailure` reads
 *      agy's own print timeout as a timeout, like the executor's deadline.
 *   §2 `team-builder-failed.ts › builderFailed` on a chunk that failed with the timeout error: one task per pending unit
 *      (`unitBuildKey`, the unit's own pages and room, the chunk's class, priority and deps, two attempts), a unit already
 *      built left out; failed for another reason, the chunk's units are marked unbuilt as before and nothing splits.
 *   §3 a whole upload whose chunk call times out (`team-exec.ts › applyFailure`): the chunk fails at its first attempt,
 *      its two units are built alone, and c1 waits for them.
 *   §4 a first-question chunk (`author_quick`) that timed out is written again in two halves (`concept-team-dag.ts ›
 *      halfKey`), its facts split in order, a set riding with its concept's facts — never re-run on „pro“; another failure
 *      keeps the pro re-run, and so does one fact with its own concept's core or set, which cannot split (bug sweep #46).
 *   §5 [owner preview, 2026-10-19] units their failed build left unbuilt and a gap build gave facts: the settle revives none
 *      (a verdict may still drop the fact); c2's refill (`team-knowledge-settle.ts › refillFreedSlots` over `concept-settle.ts ›
 *      studiedUnitsOf`) sets pending the one whose fact holds a T1 place after its verdict, so c2 commits its card and its T1 row
 *      (the preview's Heritabilität: its p17 definition held a T1 slot with no memory row); the one whose fact the verifier
 *      dropped and the one with library facts only stay unbuilt, and the night still retries their build; a fact the refill
 *      raises brings its unit's card and row in the same stage.
 */
// SECTIONS (grep "    // §"):
//   §1 which chunk splits, which text is a timeout · §2 the split on a database · §3 an upload whose chunk times out
//   §4 a first-question chunk in halves · §5 unbuilt units with gap facts
import type { ReduceContext, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { BuilderTaskInput } from "../src/lib/concepts/concept-knowledge";
import { BUILD_NOTHING, ManualClock, T0, U_SD, U_VAR, check, finish, openWorld, readerReply } from "./team-upload-harness";
import { storedWorlds } from "./team-upload-p9h-fixtures";

async function main() {
  const w = await openWorld("team-upload-split");
  const { prisma, mkUser, model, upload } = w;
  try {
    const { halfKey, splitsOnTimeout, unitBuildKey } = await import("../src/lib/concepts/concept-team-dag");
    const { TEAM_TASK_ERRORS, classifyFailure } = await import("../src/lib/concepts/concept-team-policy");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");

    // §1 which chunk splits, which text is a timeout
    console.log("which chunk splits on a timeout, and which failure text is a timeout");
    {
      const units = (n: number, mode = "units") => ({ mode, unitIds: Array.from({ length: n }, (_, i) => `u${i}`) });
      check("a units chunk of two or more units under its buildKey splits",
        splitsOnTimeout({ role: "builder", key: "build:construct:0", input: units(2) }) && splitsOnTimeout({ role: "builder", key: "build:precision:12", input: units(5) }));
      check("a one-unit chunk, a split, a narrowed re-ask, an empty-reply retry, a gap, a repair and another role never split",
        !splitsOnTimeout({ role: "builder", key: "build:study:0", input: units(1) }) && !splitsOnTimeout({ role: "builder", key: unitBuildKey("build:construct:0", 1), input: units(2) })
        && !splitsOnTimeout({ role: "builder", key: "build:construct:0:r1", input: units(2) }) && !splitsOnTimeout({ role: "builder", key: "build:construct:0:e1", input: units(2) })
        && !splitsOnTimeout({ role: "builder", key: "gap:0", input: units(4, "gap") }) && !splitsOnTimeout({ role: "builder", key: "repair:u1", input: units(2, "repair") })
        && !splitsOnTimeout({ role: "verifier", key: "build:construct:0", input: units(2) }));
      const qa = (key: string, factIds: string[], o: Record<string, unknown> = {}) => ({ role: "author_quick", key, input: { lectureId: "L", factIds, setIds: [], studyIds: [], coreIds: [], ...o } });
      const { QUICK_CHUNK } = await import("../src/lib/team/team-code-roles");
      const { QUICK_FACTS_PER_CALL } = await import("../src/lib/concepts/concept-item-dag");
      check("the upload's and the night's first-question chunks hold the same ≤ 6 facts", QUICK_CHUNK === QUICK_FACTS_PER_CALL && QUICK_CHUNK === 6);
      check("a first-question chunk of two or more refs splits (a half too); one ref, a redo, a pro re-run or a re-ask never",
        splitsOnTimeout(qa("qa:f1-f6", ["f1", "f2"])) && splitsOnTimeout(qa(halfKey("qa:f1-f6", 0), ["f1"], { coreIds: ["c1"] }))
        && !splitsOnTimeout(qa("qa:f1-f1", ["f1"])) && !splitsOnTimeout(qa("qa:redo:qa:f1-f6", ["f1", "f2"], { redo: [{}] }))
        && !splitsOnTimeout(qa("qa:f1-f6:pro", ["f1", "f2"])) && !splitsOnTimeout(qa("qa:f1-f6:r1", ["f1", "f2"])));
      const failed = (why: string) => Object.assign(new Error(`Gemini-Abo konnte "concept_team_builder" nicht bedienen — es wurde nichts berechnet. Grund: subscription call failed (${why})`), { name: "SubscriptionOnlyError" });
      check("the executor's deadline and agy's own print timeout are both a timeout; a 503 stays transient",
        classifyFailure(failed("Antigravity CLI timed out after 20 min")) === "timeout"
        && classifyFailure(failed("Antigravity CLI error: The stream was interrupted. — stderr: [agy] print timeout after 11m0s with turn in progress; returning partial output")) === "timeout"
        && classifyFailure(failed("Antigravity CLI error: API error (attempt 1): UNAVAILABLE (code 503): The service is currently unavailable.")) === "transient");
    }

    // §2 the split on a database
    console.log("a chunk that timed out is built again one task per pending unit; another failure marks its units unbuilt");
    {
      const u = await mkUser();
      const { world } = await storedWorlds(w, u);
      const builder = TEAM_ROLE_MODULES.builder as unknown as { onFailed: (ctx: ReduceContext, task: TaskRecord<BuilderTaskInput>) => Promise<{ followUps: { key: string; input: BuilderTaskInput; maxAttempts?: number; priorityClass: number; priority?: number; deps?: string[] }[]; warnings: string[] }> };
      const run = (UP: string): RunRecord => ({
        id: UP, userId: u, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
        callCap: 40, callCount: 12, input: { uploadId: UP, kernCap: 3, t1Cap: 10, t2Cap: 5 },
      }) as unknown as RunRecord;
      const ctxOf = (UP: string, taskId: string): ReduceContext => ({ userId: u, language: "german", now: new Date(T0), run: run(UP), served: null, taskId, warn: () => {} });
      const chunk = async (UP: string, unitIds: string[], sourceId: string, error: string) => {
        const input: BuilderTaskInput = {
          family: "construct", unitIds, pages: [1, 2, 3].map((page) => ({ sourceId, page })), mode: "units", chunkOrder: 0, room: { call: 16, perKern: 10, perUnit: 5 },
        } as BuilderTaskInput;
        const row = await prisma.conceptTask.create({ data: {
          runId: UP, userId: u, key: "build:construct:0", role: "builder", groupKey: "build", priorityClass: 1, priority: 70, status: "failed",
          deps: JSON.stringify(["group:read@x:9"]), attempts: 1, error, input: JSON.stringify(input),
        } });
        return {
          id: row.id, runId: UP, userId: u, key: row.key, role: "builder", tier: null, groupKey: "build", priorityClass: 1, priority: 70, status: "failed", deps: ["group:read@x:9"],
          attempts: 1, maxAttempts: 3, calls: 1, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null, servedModel: null,
          notBefore: null, leadTaskId: null,
        } as TaskRecord<BuilderTaskInput>;
      };

      const up = await world("up-split");
      const varianz = await up.unit("Varianz", "Definition", 1);
      const ttest = await up.unit("t-Test", "Method", 2);
      const ki = await up.unit("Konfidenzintervall", "Construct", 3);
      await prisma.concept.update({ where: { id: ki.id }, data: { buildState: "built" } });
      const task = await chunk("up-split", [varianz.id, ttest.id, ki.id], up.source.id, TEAM_TASK_ERRORS.timeout);
      const out = await builder.onFailed(ctxOf("up-split", task.id), task);
      const keys = out.followUps.map((f) => f.key);
      check("timed out: one task per pending unit, keyed by its place in the chunk (the built unit left out)",
        keys.join(",") === `${unitBuildKey(task.key, 0)},${unitBuildKey(task.key, 1)}` && out.followUps.every((f) => f.input.unitIds.length === 1 && f.input.mode === "units")
        && out.followUps[0].input.unitIds[0] === varianz.id && out.followUps[1].input.unitIds[0] === ttest.id
        && out.warnings.some((x) => x === "build:construct:0 timed out — its 2 unit(s) are built again one by one"), { keys, warnings: out.warnings });
      check("…each on its unit's own pages, with the chunk's class, priority and deps and two attempts",
        out.followUps[0].input.pages.map((p) => p.page).join() === "1" && out.followUps[1].input.pages.map((p) => p.page).join() === "2"
        && out.followUps.every((f) => f.priorityClass === 1 && f.priority === 70 && f.maxAttempts === 2 && JSON.stringify(f.deps) === '["group:read@x:9"]'),
        out.followUps.map((f) => ({ pages: f.input.pages, cls: f.priorityClass, pr: f.priority, max: f.maxAttempts, deps: f.deps })));
      check("…and no unit is marked unbuilt", (await prisma.concept.findMany({ where: { userId: u, buildState: "unbuilt" } })).length === 0);

      const other = await world("up-split-other");
      const a = await other.unit("Varianz", "Definition", 1);
      const b = await other.unit("t-Test", "Method", 2);
      const lost = await chunk("up-split-other", [a.id, b.id], other.source.id, TEAM_TASK_ERRORS.transient);
      const kept = await builder.onFailed(ctxOf("up-split-other", lost.id), lost);
      const states = (await prisma.concept.findMany({ where: { id: { in: [a.id, b.id] } }, select: { buildState: true } })).map((c) => c.buildState);
      check("failed for another reason: nothing splits, both units unbuilt as before",
        kept.followUps.length === 0 && states.every((s) => s === "unbuilt") && kept.warnings.some((x) => x === "build:construct:0 failed: 2 unit(s) unbuilt"), { kept, states });
    }

    // §3 an upload whose chunk times out
    console.log("an upload whose chunk call times out: failed at once, its units built alone, c1 after them");
    {
      const k = await mkUser();
      const c = new ManualClock(T0);
      const m = model(c, {
        "reader:#1": readerReply(4, [U_VAR, U_SD]), "builder:#1": "!throw Antigravity CLI timed out after 20 min", "builder:default": BUILD_NOTHING,
      }, { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 5_000 });
      const r = await upload(k, c, m.gen);
      const tasks = await prisma.conceptTask.findMany({ where: { userId: k, runId: r.jobId }, orderBy: { createdAt: "asc" } });
      const chunkRow = tasks.find((t) => /^build:[a-z]+:0$/.test(t.key));
      const splits = tasks.filter((t) => chunkRow && t.key.startsWith(`${chunkRow.key}:u`) && /:u\d+$/.test(t.key));
      const c1 = tasks.find((t) => t.key === "c1");
      check("the chunk failed at its first attempt with the timeout error, no second call",
        chunkRow?.status === "failed" && chunkRow.attempts === 1 && chunkRow.error === TEAM_TASK_ERRORS.timeout, chunkRow && { status: chunkRow.status, attempts: chunkRow.attempts, error: chunkRow.error });
      check("…its two units were built alone, each in its own call, and c1 ran after both",
        splits.length === 2 && splits.every((t) => t.status === "done" && t.calls === 1 && JSON.parse(t.input).unitIds.length === 1)
        && !!c1?.finishedAt && splits.every((t) => !!t.finishedAt && t.finishedAt <= (c1.finishedAt as Date)), tasks.map((t) => [t.key, t.status, t.attempts, t.calls]));
    }

    // §4 a first-question chunk in halves
    console.log("a first-question chunk that timed out is written again in two halves, never on pro");
    {
      const q = await mkUser();
      const { world } = await storedWorlds(w, q);
      const author = TEAM_ROLE_MODULES.author_quick as unknown as { onFailed: (ctx: ReduceContext, task: TaskRecord<Record<string, unknown>>) => Promise<{ followUps: { key: string; input: { factIds: string[]; setIds: string[]; coreIds: string[] } }[]; warnings: string[] }> };
      const run = (UP: string): RunRecord => ({
        id: UP, userId: q, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
        callCap: 40, callCount: 12, input: { uploadId: UP, kernCap: 3, t1Cap: 10, t2Cap: 5 },
      }) as unknown as RunRecord;
      const up = await world("up-halves");
      const varianz = await up.unit("Varianz", "Definition", 1, { kern: true });
      const ttest = await up.unit("t-Test", "Method", 2);
      const f1 = await up.fact(varianz.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.");
      const f2 = await up.fact(ttest.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.");
      const f3 = await up.fact(ttest.id, 2, "t-Test", "dient dem Vergleich zweier Gruppen", "Er dient dem Vergleich zweier Gruppen.");
      const set = await prisma.conceptFactSet.create({ data: { userId: q, conceptId: ttest.id, lectureId: up.lecture.id, handle: "S1", name: "Zwecke", size: 2, status: "complete" } });
      const make = async (key: string, error: string, refs: { factIds: string[]; setIds: string[]; coreIds: string[] } = { factIds: [f1.id, f2.id, f3.id], setIds: [set.id], coreIds: [varianz.id] }) => {
        const input = { lectureId: up.lecture.id, studyIds: [], ...refs };
        const row = await prisma.conceptTask.create({ data: { runId: "up-halves", userId: q, key, role: "author_quick", groupKey: "quick", priorityClass: 1, priority: 80, status: "failed", attempts: 1, error, input: JSON.stringify(input) } });
        return { id: row.id, runId: "up-halves", userId: q, key, role: "author_quick", tier: null, groupKey: "quick", priorityClass: 1, priority: 80, status: "failed", deps: [],
          attempts: 1, maxAttempts: 3, calls: 1, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null, servedModel: null,
          notBefore: null, leadTaskId: null } as unknown as TaskRecord<Record<string, unknown>>;
      };
      const ctx = (taskId: string): ReduceContext => ({ userId: q, language: "german", now: new Date(T0), run: run("up-halves"), served: null, taskId, warn: () => {} });
      const timed = await make(`qa:${f1.id}-${varianz.id}`, TEAM_TASK_ERRORS.timeout);
      const out = await author.onFailed(ctx(timed.id), timed);
      const [h0, h1] = out.followUps;
      check("timed out: two halves, the first two facts and the third; the core rides with Varianz, the set with the t-Test's half; no pro",
        out.followUps.length === 2 && h0.key === halfKey(timed.key, 0) && h1.key === halfKey(timed.key, 1)
        && h0.input.factIds.join() === [f1.id, f2.id].join() && h1.input.factIds.join() === f3.id
        && h0.input.coreIds.join() === varianz.id && h0.input.setIds.join() === set.id && !h1.input.coreIds.length
        && !out.followUps.some((f) => f.key.endsWith(":pro")), out.followUps.map((f) => [f.key, f.input]));
      const other = await make(`qa:${f2.id}-${varianz.id}`, TEAM_TASK_ERRORS.transient);
      const kept = await author.onFailed(ctx(other.id), other);
      check("failed for another reason: its one pro re-run as before", kept.followUps.length === 1 && kept.followUps[0].key === `${other.key}:pro`, kept.followUps.map((f) => f.key));
      // [bug sweep #46] one fact and its own concept's core (or set) cannot split: its „half“ was the chunk again, and every
      // timeout enqueued one more `:h0` until the run's call cap — it gets its one pro re-run instead
      const lone = [await make(halfKey(halfKey(timed.key, 0), 0), TEAM_TASK_ERRORS.timeout, { factIds: [f1.id], setIds: [], coreIds: [varianz.id] }),
        await make(`qa:${f2.id}-${f2.id}`, TEAM_TASK_ERRORS.timeout, { factIds: [f2.id], setIds: [set.id], coreIds: [] })];
      const lones = await Promise.all(lone.map((t) => author.onFailed(ctx(t.id), t)));
      check("timed out with one fact and its own concept's core or set: no half that is the chunk again, its one pro re-run",
        lones.every((o, k) => o.followUps.length === 1 && o.followUps[0].key === `${lone[k].key}:pro` && !o.followUps.some((f) => /:h\d$/.test(f.key))),
        lones.map((o) => o.followUps.map((f) => [f.key, f.input])));

      // [owner, 2026-10-20] a blind check of drafts that timed out: its items in two halves, never on pro
      const chk = (key: string, itemIds: string[], purpose = "draft") => ({ role: "item_check", key, input: { mode: "solve", itemIds, purpose } });
      check("splitsOnTimeout: a draft check of ≥ 2 items under chk: (a half too); never one item, a pro or :r1 re-run, or another purpose",
        splitsOnTimeout(chk("chk:da:need:a@3-b@3:solve:0", ["i1", "i2"])) && splitsOnTimeout(chk(halfKey("chk:da:need:a@3-b@3:solve:0", 1), ["i3", "i4"]))
        && !splitsOnTimeout(chk("chk:da:need:a@3:solve:0", ["i1"])) && !splitsOnTimeout(chk("chk:da:need:a@3-b@3:solve:0:pro", ["i1", "i2"]))
        && !splitsOnTimeout(chk("chk:da:need:a@3-b@3:solve:0:r1", ["i1", "i2"])) && !splitsOnTimeout(chk("chk:eq:a1", ["i1", "i2"], "equivalence")));
      const { authorFamilyOf } = await import("../src/lib/team/team-item-acceptance");
      check("[review 2] a halved check stays in its author's family (the rejection loop K-R8): halves, halved again, their re-ask and pro re-run",
        ["chk:qa:a:candidates:0:h1", "chk:qa:a:candidates:0:h0:h1", "chk:qa:a:candidates:0:h0:r1", "chk:qa:a:solve:0:h1:pro"].every((k) => authorFamilyOf(k) === "qa:a")
        && authorFamilyOf("chk:qa:a:h0:candidates:0:h1") === "qa:a:h0" && authorFamilyOf("chk:cl:x:options:context:0:h0") === "cl:x");
      const checker = TEAM_ROLE_MODULES.item_check as unknown as typeof author;
      const mkCheck = async (key: string, error: string) => {
        const input = { mode: "solve", itemIds: ["i1", "i2", "i3", "i4", "i5"], purpose: "equivalence_never" };
        const row = await prisma.conceptTask.create({ data: { runId: "up-halves", userId: q, key, role: "item_check", groupKey: "check", priorityClass: 1, priority: 60, status: "failed", attempts: 1, error, input: JSON.stringify(input) } });
        return { ...(await make(`qa:unused-${key}`, error)), id: row.id, key, role: "item_check", groupKey: "check", priority: 60, input: { ...input, purpose: "draft" } } as unknown as TaskRecord<Record<string, unknown>>;
      };
      const timedChk = await mkCheck("chk:da:need:a@3-b@3:solve:0", TEAM_TASK_ERRORS.timeout);
      const halves = (await checker.onFailed(ctx(timedChk.id), timedChk)).followUps as unknown as { key: string; role: string; input: { itemIds: string[] } }[];
      check("a timed-out draft check: two checks of its items in order (3 + 2) under :h0/:h1, no pro re-run",
        halves.length === 2 && halves[0].key === halfKey(timedChk.key, 0) && halves[1].key === halfKey(timedChk.key, 1) && halves.every((h) => h.role === "item_check")
        && halves[0].input.itemIds.join() === "i1,i2,i3" && halves[1].input.itemIds.join() === "i4,i5", halves.map((h) => [h.key, h.input.itemIds]));
      const slowChk = await mkCheck("chk:da:need:c@3-d@3:solve:0", TEAM_TASK_ERRORS.transient);
      const pro = (await checker.onFailed(ctx(slowChk.id), slowChk)).followUps as unknown as { key: string }[];
      check("…failed for another reason: its one pro re-run as before", pro.length === 1 && pro[0].key === `${slowChk.key}:pro`, pro.map((f) => f.key));
    }

    // §5 unbuilt units with gap facts
    console.log("an unbuilt unit gets its card and its row at c2 once a gap fact holds a studied place after its verdict");
    {
      const { knowledgeRetries } = await import("../src/lib/team/team-night-upkeep");
      const u = await mkUser();
      const { world, settle, c2Stage } = await storedWorlds(w, u);
      const unitOf = (id: string) => prisma.concept.findUniqueOrThrow({ where: { id }, select: { buildState: true, cardRev: true } });
      const rowsOf = (id: string) => prisma.conceptMemory.findMany({ where: { userId: u, conceptId: id }, select: { unitKind: true, unitId: true, tier: true } });
      const tierOf = async (id: string) => (await prisma.conceptFact.findUniqueOrThrow({ where: { id }, select: { tier: true } })).tier;
      const unbuilt = (ids: string[]) => prisma.concept.updateMany({ where: { id: { in: ids } }, data: { buildState: "unbuilt" } });
      const row = (id: string) => [{ unitKind: "fact", unitId: id, tier: "T1" }];

      // Varianz built as planned; one chunk with the t-Test, the median and the Konfidenzintervall failed with nothing stored,
      // gap:1 filed the t-Test's and the median's definitions (anchored) and a library fact of the Konfidenzintervall.
      const x = await world("up-unbuilt");
      const varianz = await x.unit("Varianz", "Definition", 1);
      const ttest = await x.unit("t-Test", "Method", 2);
      const ki = await x.unit("Konfidenzintervall", "Definition", 3, { tier: "T2" });
      const median = await x.unit("Median", "Definition", 5);
      await unbuilt([ttest.id, ki.id, median.id]);
      await prisma.conceptTask.create({ data: {
        runId: "up-unbuilt", userId: u, key: "build:construct:0", role: "builder", groupKey: "build", priorityClass: 1, priority: 70, status: "failed", attempts: 3,
        finishedAt: new Date(T0), input: JSON.stringify({ family: "construct", mode: "units", unitIds: [ttest.id, ki.id, median.id], pages: [] }),
      } });
      await x.fact(varianz.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", x.property);
      const def = await x.fact(ttest.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.", { status: "anchored" });
      await x.fact(ki.id, 3, "Konfidenzintervall", "wird mit wachsendem n schmaler", "Das Konfidenzintervall wird mit wachsendem n schmaler.", { ...x.property, tier: "T3" });
      const mdef = await x.fact(median.id, 5, "Median", "teilt die geordnete Reihe in zwei Hälften", "Der Median teilt die geordnete Reihe in zwei Hälften.", { status: "anchored" });
      await settle("up-unbuilt", "task-settle-unbuilt");
      const states = async () => Promise.all([ttest, ki, median].map((y) => unitOf(y.id)));
      check("the settle gives both gap definitions a T1 slot and revives no unit yet: no card before the verdicts",
        (await tierOf(def.id)) === "T1" && (await tierOf(mdef.id)) === "T1" && (await states()).every((t) => t.buildState === "unbuilt" && t.cardRev === 0), await states());
      // The verifier confirms the t-Test's definition and drops the median's.
      await prisma.conceptFact.update({ where: { id: def.id }, data: { status: "verified", note: "settled:T1" } });
      await prisma.conceptFact.update({ where: { id: mdef.id }, data: { status: "dropped", note: "verify:CONTRADICTED" } });
      const out = await c2Stage("up-unbuilt", "task-c2-unbuilt");
      const [t, k, m] = await states();
      check("c2 sets the t-Test pending again and commits it: its card and the T1 row of its definition (1 revived)",
        out.commits?.revived === 1 && t.buildState === "built" && t.cardRev === 1 && JSON.stringify(await rowsOf(ttest.id)) === JSON.stringify(row(def.id)), [out.commits, t, await rowsOf(ttest.id)]);
      check("…the median (its definition dropped) and the Konfidenzintervall (library facts only) stay unbuilt: no card, no row",
        [k, m].every((y) => y.buildState === "unbuilt" && y.cardRev === 0) && !(await rowsOf(ki.id)).length && !(await rowsOf(median.id)).length, [k, m]);
      const again = await c2Stage("up-unbuilt", "task-c2-unbuilt-2");
      check("a second c2 pass revives nothing", again.commits?.revived === 0, again.commits);
      const night = await knowledgeRetries(u, "2026-10-15", new Date(T0 + 86_400_000));
      check("…and the night still retries the failed build of the two unbuilt units (the t-Test stays built)", night.builders === 1
        && (await unitOf(median.id)).buildState === "pending" && (await unitOf(ki.id)).buildState === "pending" && (await unitOf(ttest.id)).cardRev === 1, [night, await states()]);

      // c2's refill: the Konfidenzintervall's verified builder-T1 fact waits on T3 (`settled:T1`) and rises into a free T1 slot.
      const y = await world("up-unbuilt-refill");
      const v2 = await y.unit("Varianz", "Definition", 1);
      const k2 = await y.unit("Konfidenzintervall", "Definition", 3);
      await unbuilt([k2.id]);
      await y.fact(v2.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", y.property);
      const kf = await y.fact(k2.id, 3, "Konfidenzintervall", "wird mit wachsendem n schmaler", "Das Konfidenzintervall wird mit wachsendem n schmaler.", { ...y.property, tier: "T3", note: "settled:T1" });
      await c2Stage("up-unbuilt-refill", "task-c2-refill");
      check("c2's refill raises the fact to T1, and its unbuilt unit gets its card and that T1 row in the same stage",
        (await tierOf(kf.id)) === "T1" && (await unitOf(k2.id)).cardRev === 1 && JSON.stringify(await rowsOf(k2.id)) === JSON.stringify(row(kf.id)), [await tierOf(kf.id), await unitOf(k2.id), await rowsOf(k2.id)]);
    }
  } finally {
    w.close();
  }
  finish("split");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
