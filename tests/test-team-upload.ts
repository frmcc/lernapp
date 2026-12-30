// @suite teamupload
/**
 * The Konzept-Lernen team upload (docs/concepts-team.md › "Upload-Ablauf") — run with `npm run test:teamupload`
 * (the harness: tests/team-upload-harness.ts; the failure paths, stops, caps and done lines:
 * tests/test-team-upload-edges.ts).
 *
 * A six-page pdf-lib statistics deck goes through the REAL upload DAG — the page intake, the run,
 * the drainer and executor, the knowledge IO (compose + parse) and this phase's reducers and code
 * roles — on a manual clock with inline replies. The quick author and the blind item check write
 * the first questions (P8); an upload reaches no later role. Pins book §9.4
 * „teamupload“: K1, facts, cards, memory rows with both
 * dates, the NDJSON events (`job{engine:"team", runId}`, `progress`,
 * `done{continued, runId}`) — the Mirrors pair left out of the team note (orchestrator notes item
 * 6): `src/lib/jobs/ndjson-stream.ts › NdjsonEvent` ↔ `src/lib/quiz/concept-team-upload.ts ›
 * streamTeamUpload` ↔ `src/hooks/useUploadPipeline.ts › useUploadPipeline` — plus the rest part
 * before the join, the gap build and its NEW_UNIT, the linker's edges, the lecture states and
 * reducer re-runs. Statistics only (root rule 12).
 */
// SECTIONS (grep "    // §"):
//   §2 one upload through the DAG · §3 re-runs are harmless (its refusals before any spend, the 415 among them:
//   tests/test-team-upload-refusals.ts)
import { BUILD_GAP, BUILD_NOTHING, BUILD_UNITS, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, finish, line, openWorld, readerReply } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-test");
  const { prisma, REG, model, mkUser, deleted, upload } = w;
  try {
    const { readerIO, builderIO, verifierIO, linkerIO } = await import("../src/lib/quiz/team-knowledge-io");
    const { readerReducer, builderReducer, verifierReducer } = await import("../src/lib/team/team-knowledge-reducers");
    const { linkerReducer } = await import("../src/lib/team/team-linker-reducer");
    const { barrierModule, quickFollowUps } = await import("../src/lib/team/team-code-roles");
    // [owner, 2026-11-05] the app ships with the upload Linker off (tests/test-team-upload-linker-off.ts); this suite pins it on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.linker as { on: boolean }).on = true;
    const { intakeModule } = await import("../src/lib/team/team-intake");
    const { withSettle } = await import("../src/lib/team/team-knowledge-settle");

    const joins = (role: "reader" | "builder" | "verifier" | "linker", io: object, reducer: object) =>
      Object.entries({ ...io, ...reducer }).every(([k, v]) => (REG[role] as unknown as Record<string, unknown>)[k] === v);
    // The verifier's reducer is `team-resolve.ts › withRecheck(verifierReducer)` since P9 (its recheck mode is resolve's):
    // the upload below reduces every build-mode verify through it. P9b: the barrier runs the tier settle between c1 and c2
    // (`team-knowledge-settle.ts › withSettle` around the code module). P15: the linker's reducer is `team-week.ts ›
    // withCrossLinker(linkerReducer)` (the week's cross calls apart; every lecture call below goes to linkerReducer).
    check("the registry joins each knowledge IO with its reducer, and intake and barrier with their code modules",
      joins("reader", readerIO, readerReducer) && joins("builder", builderIO, builderReducer) && joins("verifier", verifierIO, {}) && REG.verifier.reduce !== verifierReducer.reduce
        && joins("linker", linkerIO, {}) && REG.linker.reduce !== linkerReducer.reduce && REG.intake === intakeModule && REG.barrier.role === "barrier" && REG.barrier.run !== barrierModule.run
        && withSettle(barrierModule).role === "barrier");

    // §2 one upload through the DAG
    console.log("one upload through the real DAG (pages → Reader → builders → verifier → cards → memory → linker)");
    const u = await mkUser();
    // An earlier lecture of the module (ladder lane): the linker's candidate.
    const old = await prisma.conceptLecture.create({ data: { userId: u, uploadId: "old-upload", semester: 1, subjectMain: "Statistik I", title: "VL 1 Lagemaße", status: "ready" } });
    const streuung = await prisma.concept.create({
      data: {
        userId: u, lectureId: old.id, semester: 1, subjectMain: "Statistik I", handle: "K1", name: "Streuung", rank: "A", kind: "Definition", tracked: true,
        card: JSON.stringify({ v: 1, definition: "Streuung beschreibt, wie weit Messwerte auseinanderliegen.", keyPoints: [], evidence: [], workedExample: "", examRelevance: "hoch", plans: ["-", "-", "-", "-", "-"], avoid: "" }),
      },
    });
    const clock = new ManualClock(T0);
    // Part 1 stops at page 4: ONE rest part reads pages 4–6 before the join. [P9h6, run-13 S3] c1 plans gap:1 after gap:0:
    // the open lines of p2–p4, which the builder left unwritten (`concept-open-lines.ts › gapPlanOf`); it adds nothing here.
    const m = model(clock, {
      "reader:#1": readerReply(4, [U_VAR, U_SD]),
      "reader:#2": readerReply(6, [U_RANGE]),
      "builder:#1": BUILD_UNITS,
      "builder:#2": BUILD_GAP,
      "builder:#3": BUILD_NOTHING,
    }, { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 60_000 });
    const { jobId, events, result } = await upload(u, clock, m.gen);
    const runId = jobId;

    const job = events[0];
    check("NDJSON: the first event is job{jobId, engine:\"team\", runId}", job?.event === "job" && job.data.jobId === jobId && job.data.engine === "team" && job.data.runId === jobId, job);
    const progress = events.filter((e) => e.event === "progress").map((e) => e.data as { step: number; message: string });
    check("progress: step 1 carries the intake line, a zero left out", progress[0]?.step === 1 && progress[0].message === "6 Seiten", progress[0]);
    check("progress steps never go back and reach step 5", progress.every((p, i) => i === 0 || p.step >= progress[i - 1].step) && progress.some((p) => p.step === 5), progress.map((p) => p.step));
    check("no progress event repeats the one before it (the intake line goes once)",
      progress.every((p, i) => i === 0 || p.step !== progress[i - 1].step || p.message !== progress[i - 1].message), progress);
    check("step 2 names units, Kern and topics", progress.some((p) => p.step === 2 && p.message === "3 Einheiten · 2 Kern · 1 Thema"), progress.filter((p) => p.step === 2));
    const done = events[events.length - 1];
    // P9b: cards come after the tier settle, which waits for the gap build (its NEW_UNIT counts).
    check("the stream ends at done{success, continued, runId} while the linker still runs", done?.event === "done" && done.data.success === true && done.data.continued === true && done.data.runId === runId, done);
    check("the done line names the Kern and ends „— der Rest läuft im Hintergrund weiter“",
      typeof done?.data.message === "string" && done.data.message.startsWith("4 Konzepte, Kern: Varianz, Standardabweichung · ") && done.data.message.endsWith("— der Rest läuft im Hintergrund weiter")
      && done.data.message.includes("fällig ab"), done?.data.message);
    check("…and runTeamUpload's result says the same", result?.continued === true && result.runId === runId && result.lectureIds.length === 1);

    const tasks = new Map((await prisma.conceptTask.findMany({ where: { runId } })).map((t) => [t.key, t]));
    const run = await prisma.conceptRun.findUnique({ where: { id: runId } });
    check("the Reader read twice (the part, then ONE rest part), every builder, verifier and linker call ran",
      m.calls.filter((c) => c === "reader").length === 2 && tasks.get("reader:rest:" + JSON.parse(tasks.get("reader:0")?.input ?? "{}").sourceId)?.status === "done", m.calls);
    check("the rest part covered pages 4–6", JSON.stringify(JSON.parse([...tasks.values()].find((t) => t.key.startsWith("reader:rest:"))?.input ?? "{}").pages) === "[4,6]");
    check("the run ends done: every task done, the quick authors and their blind checks included",
      run?.status === "done" && [...tasks.values()].every((t) => t.status === "done"), [...tasks.values()].filter((t) => t.status !== "done").map((t) => `${t.key}:${t.status}:${t.error}`));
    check("the upload's job stays processing past the stream and ends with the run (`done`)", (await prisma.backgroundJob.findUnique({ where: { id: jobId } }))?.status === "done");
    // P9b Must 1: no verify per build — c1 plans the gap build and the settle, the settle one coalesced batch, then c2.
    const verifies = [...tasks.values()].filter((t) => t.role === "verifier");
    check("the DAG: build:construct:0, c1, the gap build, the settle, ONE coalesced verify of all six kept facts, c2, the lecture's linker",
      ["build:construct:0", "c1", "gap:0", "settle", "c2"].every((k) => tasks.get(k)?.status === "done")
      && verifies.length === 1 && verifies[0].key === "verify:settle:0" && verifies[0].groupKey === "verify" && verifies[0].status === "done"
      && (JSON.parse(verifies[0].input) as { claims: { factId?: string }[] }).claims.filter((c) => c.factId).length === 6
      && JSON.stringify(JSON.parse(tasks.get("c2")?.deps ?? "[]")) === JSON.stringify(["group:verify"]) && JSON.stringify(JSON.parse(tasks.get("settle")?.deps ?? "[]")) === JSON.stringify(["group:gap"])
      && [...tasks.values()].some((t) => t.key.startsWith("link:") && t.role === "linker" && t.status === "done"), [...tasks.keys()]);

    const lectures = await prisma.conceptLecture.findMany({ where: { userId: u, uploadId: runId } });
    const units = await prisma.concept.findMany({ where: { userId: u, lecture: { uploadId: runId } }, orderBy: { handle: "asc" } });
    const byName = new Map(units.map((x) => [x.name, x]));
    check("K1: one team lecture, ready, its build ended (`ready`)", lectures.length === 1 && lectures[0].lane === "team" && lectures[0].status === "ready" && lectures[0].buildState === "ready", lectures.map((l) => l.buildState));
    check("K1: the units are team-lane and never tracked (D4)", units.length === 4 && units.every((x) => x.lane === "team" && x.tracked === false), units.map((x) => `${x.name}:${x.lane}:${x.tracked}`));
    check("Kern within the upload's cap: Varianz and Standardabweichung; Spannweite rank B (T2)",
      byName.get("Varianz")?.kern === true && byName.get("Standardabweichung")?.kern === true && byName.get("Spannweite")?.kern === false && byName.get("Spannweite")?.rank === "B", units.map((x) => `${x.name}:${x.kern}:${x.rank}`));
    check("the gap build's NEW_UNIT became a unit (never Kern) with its card", byName.get("Interquartilsabstand")?.kern === false && byName.get("Interquartilsabstand")?.cardRev === 1 && byName.get("Interquartilsabstand")?.buildState === "built");
    check("every unit has its card revision 1, built", units.every((x) => x.cardRev === 1 && x.buildState === "built"), units.map((x) => `${x.name}:${x.cardRev}:${x.buildState}`));
    const revs = await prisma.conceptCardRevision.findMany({ where: { userId: u } });
    check("one revision per unit, reason build", revs.length === 4 && revs.every((r) => r.rev === 1 && r.reason === "build"), revs.map((r) => `${r.rev}:${r.reason}`));
    check("the v1 card is the typed card's projection (definition from the verified fact)",
      JSON.parse(byName.get("Varianz")?.card ?? "{}").definition?.includes("mittlere quadrierte Abweichung"), byName.get("Varianz")?.card);

    const facts = await prisma.conceptFact.findMany({ where: { userId: u } });
    const f = (value: string) => facts.find((x) => x.value.startsWith(value));
    // P9b decision (c): the low-risk verify calls run at `knowledgeTier("verifier")` (pro), and verifiedBy names that tier.
    const { knowledgeTier } = await import("../src/lib/concepts/concept-team-contract");
    check("facts verified by the verifier with its quote", ["mittlere quadrierte", "Wurzel aus", "dieselbe Einheit", "Differenz zwischen dem größten", "Differenz zwischen dem dritten"]
      .every((v) => f(v)?.status === "verified" && f(v)?.verifiedBy === knowledgeTier("verifier") && !!f(v)?.verifyQuote), facts.map((x) => `${x.value.slice(0, 20)}:${x.verifiedBy}`));
    check("a fact not on the slides is dropped by code, never verified", f("immer eine ganze Zahl")?.status === "dropped" && !f("immer eine ganze Zahl")?.verifyTaskId, f("immer eine ganze Zahl"));
    check("a PARTLY verdict drops the fact with MISSING/WHY", f("allein die beiden")?.status === "dropped" && (f("allein die beiden")?.note ?? "").startsWith("partly: nur die beiden"), f("allein die beiden")?.note);
    check("the Kern core facts are T1, the other facts keep their tier", f("mittlere quadrierte")?.tier === "T1" && f("Wurzel aus")?.tier === "T1" && f("dieselbe Einheit")?.tier === "T2");
    check("every fact belongs to this run and a build task", facts.every((x) => x.runId === runId && !!x.buildTaskId));

    const memory = await prisma.conceptMemory.findMany({ where: { userId: u } });
    const mem = (unitId: string | undefined) => memory.find((x) => x.unitId === unitId);
    const t1 = [byName.get("Varianz")?.id, byName.get("Standardabweichung")?.id];
    check("memory: each Kern core got a phase-new row, its intake day as BOTH dates (root rule 4); [P9f] its sole core fact none",
      [f("mittlere quadrierte")?.id, f("Wurzel aus")?.id].every((id) => !mem(id)) && t1.every((id) => { const r = mem(id); return !!r && r.phase === "new" && !r.sweepOnly && !!r.ladderDueDate && r.ladderDueDate.getTime() === r.nextReviewDate?.getTime(); }),
      memory.map((x) => `${x.unitKind}:${x.tier}:${x.sweepOnly}:${x.ladderDueDate?.toISOString()}:${x.nextReviewDate?.toISOString()}`));
    check("…the cores are unit kind core", ["Varianz", "Standardabweichung"].every((n) => mem(byName.get(n)?.id)?.unitKind === "core"));
    // P3d: the owner's default week at one upload a week is 780 minutes per upload, so the run chose spaced T2 (`UploadRunCaps.t2Spaced`)
    const t2 = [f("dieselbe Einheit")?.id, f("Differenz zwischen dem größten")?.id].map(mem);
    check("memory: this upload's T2 facts are spaced (its run carries t2Spaced) — phase new, both dates on an intake day 2–5 days after the upload",
      JSON.parse(run?.input ?? "{}").t2Spaced === true && t2.every((r) => !!r && r.phase === "new" && !r.sweepOnly && !!r.ladderDueDate && r.ladderDueDate.getTime() === r.nextReviewDate?.getTime()
        && r.ladderDueDate.getTime() >= Date.parse("2026-10-15T22:00:00Z") && r.ladderDueDate.getTime() <= Date.parse("2026-10-18T22:00:00Z")), t2.map((r) => r?.ladderDueDate?.toISOString()));
    check("memory: no row for a dropped fact", !mem(f("immer eine ganze Zahl")?.id) && !mem(f("allein die beiden")?.id));
    check("the intake day of T1 facts and cores is the next study day (Thursday 15.10.)", memory.filter((x) => x.tier === "T1").every((x) => x.ladderDueDate?.toISOString().startsWith("2026-10-14T22:00")), memory.map((x) => `${x.tier}:${x.ladderDueDate?.toISOString()}`));

    const edges = await prisma.conceptEdge.findMany({ where: { userId: u } });
    const edge = (from: string | undefined, to: string | undefined, type: string) => edges.find((e) => e.type === type && ((e.fromId === from && e.toId === to) || (e.fromId === to && e.toId === from)));
    check("Reader edges: DEPENDS_ON and CONFUSED_WITH, origin reader, active",
      edge(byName.get("Standardabweichung")?.id, byName.get("Varianz")?.id, "DEPENDS_ON")?.origin === "reader" && edge(byName.get("Varianz")?.id, byName.get("Standardabweichung")?.id, "CONFUSED_WITH")?.status === "active", edges.map((e) => `${e.type}:${e.origin}:${e.status}`));
    check("linker: EXTENDS to the earlier lecture's concept is only a proposal (his tap, O11)", edge(byName.get("Varianz")?.id, streuung.id, "EXTENDS")?.status === "proposed" && edge(byName.get("Varianz")?.id, streuung.id, "EXTENDS")?.origin === "linker");
    check("linker: DEPENDS_ON across lectures is active", edge(byName.get("Spannweite")?.id, streuung.id, "DEPENDS_ON")?.status === "active");
    check("linker: an edge inside one topic is dropped by code", edges.filter((e) => e.origin === "linker").length === 2, edges.filter((e) => e.origin === "linker").map((e) => e.type));

    const coverage = JSON.parse(lectures[0].coverage) as { contentPages?: number; coveredPages?: number; k1?: { skips?: unknown[] } };
    check("coverage stored beside the K1 record: every content page covered after the gap build", coverage.contentPages === 4 && coverage.coveredPages === 4 && (coverage.k1?.skips?.length ?? 0) === 2, coverage);
    const qa = [...tasks.values()].filter((t) => t.key.startsWith("qa:") && !t.key.startsWith("qa:redo:"));
    const qaInput = qa.map((t) => JSON.parse(t.input) as { factIds: string[]; coreIds: string[]; lectureId: string });
    const kernFacts = [f("mittlere quadrierte")?.id, f("Wurzel aus")?.id];
    check("first questions: the teachable facts and both Kern cores went to author_quick",
      qa.length >= 1 && qaInput.flatMap((i) => i.coreIds).sort().join() === [byName.get("Varianz")?.id, byName.get("Standardabweichung")?.id].sort().join()
      && kernFacts.every((id) => !qaInput.some((i) => i.factIds.includes(id as string))) && qa.every((t) => t.groupKey === "quick"), qaInput);
    check("…the first chunk runs in class 1 with both cores", qa.some((t) => t.priorityClass === 1) && qaInput[0].coreIds.length === 2, qaInput[0]);
    // P8: the drafts go live only after their blind check (chk:qa:…), and a draft code rejects twice marks its form unsuitable.
    const items = await prisma.conceptItem.findMany({ where: { userId: u, runId } });
    const live = (family: string, factId: string | undefined) => items.some((i) => i.status === "live" && i.family === family && (JSON.parse(i.targets) as { facts: string[] }).facts.includes(factId as string));
    check("…their drafts went live after the blind check: both core recalls (P9f: no fact item of a Kern's only core fact)",
      ["Varianz", "Standardabweichung"].every((n) => items.some((i) => i.status === "live" && i.form === "core" && i.conceptId === byName.get(n)?.id))
      && kernFacts.every((id) => !items.some((i) => i.form !== "core" && i.targets.includes(id as string)))
      && [...tasks.values()].filter((t) => t.key.startsWith("chk:qa:")).every((t) => t.role === "item_check" && t.status === "done"), items.map((i) => `${i.form}:${i.status}:${i.rejectReason ?? ""}`));
    check("…every live item records the draft check that passed it", items.filter((i) => i.status === "live").every((i) => i.authorRole === "author_quick"
      && (JSON.parse(i.checkNote ?? "{}") as { purpose?: string; results?: Record<string, { ok: boolean }> }).purpose === "draft"
      && Object.values((JSON.parse(i.checkNote ?? "{}") as { results?: Record<string, { ok: boolean }> }).results ?? {}).every((r) => r.ok)));
    const iqr = f("Differenz zwischen dem dritten");
    check("…a forward cue that names the answer (a VALUE word) is rejected, re-authored once, then its form is unsuitable",
      items.filter((i) => i.form === "forward" && i.status === "retired" && i.rejectReason?.startsWith("answer_in_cue")).length === 2
      && (JSON.parse((await prisma.conceptFact.findUnique({ where: { id: iqr?.id } }))?.unsuitableForms ?? "[]") as string[]).includes("forward") && live("reverse_cue", iqr?.id),
      items.filter((i) => i.form === "forward").map((i) => `${i.status}:${i.rejectReason}`));
    check("sources and pages stay with the upload, archived as files", (await prisma.conceptSource.count({ where: { userId: u, uploadId: runId } })) === 1
      && (await prisma.conceptSourcePage.count({ where: { userId: u } })) === 6 && deleted.length === 0);

    // §3 re-runs are harmless
    console.log("re-runs: reducers and barriers are idempotent");
    {
      const { readRun } = await import("../src/lib/concepts/concept-team-runs");
      const { readTask } = await import("../src/lib/concepts/concept-team-queue");
      const runRec = await readRun(runId);
      const ctx = (taskId: string) => ({ userId: u, language: "german" as const, now: new Date(clock.now()), run: runRec!, served: null, taskId, warn: () => {} });
      const reader = await readTask(tasks.get("reader:0")!.id);
      const again = await readerReducer.reduce(ctx(reader!.id), { ...reader!, input: reader!.input as never }, reader!.parsed as never);
      check("a reader task with reducedAt set exits at once", again.followUps.length === 0 && again.status === "done");
      const retried = await readerReducer.reduce(ctx(reader!.id), { ...reader!, reducedAt: null, input: reader!.input as never }, reader!.parsed as never);
      const joiner = JSON.parse(run?.summary ?? "{}").readerJoin as string;
      check("the run records ONE joiner; a second reader's retry never joins again", !!joiner && retried.followUps.length === 0
        && (await prisma.conceptLecture.count({ where: { userId: u, uploadId: runId } })) === 1 && (await prisma.concept.count({ where: { userId: u, lecture: { uploadId: runId } } })) === 4);
      const c1 = await readTask(tasks.get("c1")!.id);
      const c1again = await barrierModule.run(ctx(c1!.id), { ...c1!, input: c1!.input as never });
      check("c1 again: no second gap build, the same settle key (the queue keeps the one there)",
        c1again.followUps.filter((t) => t.key.startsWith("gap:")).length === 0 && c1again.followUps.map((t) => t.key).join() === "settle", c1again.followUps.map((t) => t.key));
      check("no new first-question chunk once every fact is taken", (await quickFollowUps(u, runId, runId, true)).length === 0);
      check("still one revision per unit", (await prisma.conceptCardRevision.count({ where: { userId: u } })) === 4);

      const intakeAgain = await intakeModule.run(ctx(c1!.id), { ...c1!, key: "intake", role: "intake", input: { mode: "upload", uploadId: runId } as never });
      check("intake (upload mode) re-enqueues exactly the run's reader parts (same keys: the queue keeps them)",
        intakeAgain.followUps.map((t) => t.key).join() === "reader:0" && intakeAgain.commits?.pages === 6, intakeAgain.followUps.map((t) => t.key));

      // The failure ends of the reducers, on units of their own.
      const lectureId = lectures[0].id;
      const pending = (handle: string, name: string) => prisma.concept.create({
        data: { userId: u, lectureId, semester: 1, subjectMain: "Statistik I", handle, name, rank: "B", kind: "Definition", cardKind: "Definition", card: "{}", lane: "team", tier: "T1", buildState: "pending", runId, pageFrom: 3, pageTo: 3 },
      });
      const cv = await pending("K8", "Variationskoeffizient");
      const bt = await readTask(tasks.get("build:construct:0")!.id);
      const failedBuild = await builderReducer.onFailed!(ctx(bt!.id), { ...bt!, input: { family: "construct", unitIds: [cv.id], pages: [], mode: "units", chunkOrder: 1 } });
      check("a builder that failed leaves its unit without facts `unbuilt` (the night retries it)",
        failedBuild.status === "degraded" && (await prisma.concept.findUnique({ where: { id: cv.id } }))?.buildState === "unbuilt", failedBuild);
      const se = await pending("K9", "Standardfehler");
      const anchored = await prisma.conceptFact.create({
        data: { userId: u, conceptId: se.id, lectureId, runId, handle: "F1", type: "definition", facet: "definition", tier: "T1", subject: "Standardabweichung", relation: "hat",
          value: "dieselbe Einheit wie die Messwerte", text: "Standardabweichung hat dieselbe Einheit wie die Messwerte", anchor: line("Standardabweichung", 1), page: 3, status: "anchored", match: "exact" },
      });
      const vt = await readTask([...tasks.values()].find((t) => t.key.startsWith("verify:settle:"))!.id);
      const failedVerify = await verifierReducer.onFailed!(ctx(vt!.id), { ...vt!, input: { tier: "flash", rerun: false, mode: "build", claims: [{ key: "C1", factId: anchored.id }], unitIds: [se.id], pages: [] } });
      const after = await prisma.conceptFact.findUnique({ where: { id: anchored.id } });
      check("a verify call that failed leaves its facts anchored (`verify_failed`) and completes the unit on them",
        failedVerify.status === "degraded" && after?.status === "anchored" && after.note === "verify_failed" && (await prisma.concept.findUnique({ where: { id: se.id } }))?.buildState === "built", { after, failedVerify });
      const lt = await readTask([...tasks.values()].find((t) => t.key.startsWith("link:"))!.id);
      await prisma.conceptLecture.update({ where: { id: lectureId }, data: { buildState: "facts" } });
      await linkerReducer.onFailed!(ctx(lt!.id), { ...lt!, input: lt!.input as never });
      check("a lecture whose linker failed still ends — `degraded` while a unit stayed unbuilt", (await prisma.conceptLecture.findUnique({ where: { id: lectureId } }))?.buildState === "degraded");
    }
  } finally {
    w.close();
  }
  finish("the DAG");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
