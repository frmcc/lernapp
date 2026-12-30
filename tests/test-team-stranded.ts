// @suite teamdrain
/**
 * Stranded runs (audit 2026-11-03, critic.1) — run with `npm run test:teamdrain`. A writer killed between a task's end, the
 * run's recount and its settle leaves a run nothing restarts; `src/lib/concepts/concept-team-stranded.ts › strandedRuns`
 * finds the three states (blocked, ended, job) after the grace and within the 48 h window, never a run without tasks or one
 * that still runs or waits ready; `› healStranded` re-runs the compare-and-sets once, so the push goes out once (also with
 * two heals at the same time); `src/lib/team/team-kick.ts › startDrainIfIdle` starts a slice for a stranded run alone, and
 * `› kickIfStale` does on a stale heartbeat with nothing ready. Offline on a throwaway SQLite (tests/team-upload-harness.ts
 * › openWorld), no model call (a synthetic barrier code step), web-push's send replaced. Statistics content only.
 */
// SECTIONS (grep "    // §"):
//   §1 the three states · §2 the 48 h window · §3 no double push · §4 the kicks
import { ManualClock, drive, openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const MIN = 60_000, HOUR = 60 * MIN;
const SUBJ = "Statistik I";

async function run(W: Awaited<ReturnType<typeof openWorld>>) {
  const { prisma } = W;
  const [{ createRun }, { lanesFor }, { startDrainIfIdle, kickIfStale, hasRecoverableWork }, { TEAM_ROLE_MODULES }, S, webpush] = await Promise.all([
    import("../src/lib/concepts/concept-team-runs"), import("../src/lib/team/team-drain"), import("../src/lib/team/team-kick"),
    import("../src/lib/team/team-registry"), import("../src/lib/concepts/concept-team-stranded"), import("web-push")]);
  type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
  type Registry = import("../src/lib/concepts/concept-team-types").TeamRoleRegistry;

  const sent: { to: string; title: string }[] = [];
  (webpush as unknown as { default: { sendNotification: unknown } }).default.sendNotification = async (sub: { endpoint: string }, payload: string) => {
    sent.push({ to: sub.endpoint, title: (JSON.parse(payload) as { title: string }).title });
    return { statusCode: 201, body: "", headers: {} };
  };
  const pushesTo = async (userId: string) => {
    await new Promise((r) => setTimeout(r, 60));   // the push is fire and forget
    return sent.filter((s) => s.to === `https://push.invalid/${userId}`).length;
  };
  const account = async () => {
    const userId = await W.mkUser();
    await prisma.pushSubscription.create({ data: { userId, endpoint: `https://push.invalid/${userId}`, p256dh: "p256dh", auth: "auth" } });
    return userId;
  };
  let lectures = 0;
  /** An upload run with its open job; `tasks` barrier steps (a key → its deps). */
  const upload = async (userId: string, tasks: Record<string, string[]>) => {
    const job = await prisma.backgroundJob.create({ data: { userId, type: "concept_team_upload", status: "processing", subjectMain: SUBJ } });
    const list: NewTask[] = Object.entries(tasks).map(([key, deps]) => ({ key, role: "barrier", priorityClass: 1, input: {}, ...(deps.length ? { deps } : {}) }));
    await createRun({ userId, kind: "upload", jobId: job.id, label: `${SUBJ} · VL ${++lectures} Streuungsmaße`, subjectMain: SUBJ, input: { uploadId: job.id } }, list);
    return job.id;
  };
  /** The writer ended these tasks `done` and died before the recount and the settle. */
  const ended = (runId: string, keys: string[]) =>
    prisma.conceptTask.updateMany({ where: { runId, key: { in: keys } }, data: { status: "done", finishedAt: new Date(), reducedAt: new Date() } });
  /** …or it closed the run and died before its job. */
  const closedOnly = (runId: string) => prisma.conceptRun.update({ where: { id: runId }, data: { status: "done", completedAt: new Date() } });
  const jobOf = async (id: string) => (await prisma.backgroundJob.findUniqueOrThrow({ where: { id } })).status;
  const runOf = (id: string) => prisma.conceptRun.findUniqueOrThrow({ where: { id } });
  const task = (runId: string, key: string) => prisma.conceptTask.findUniqueOrThrow({ where: { runId_key: { runId, key } } });
  const states = (list: { runId: string; state: string }[]) => Object.fromEntries(list.map((s) => [s.runId, s.state]));
  let sources = 0;
  /** A request killed while it archived: its open job (last beat at `beatAt`) and one saved source, no run. */
  const preRun = async (userId: string, type: string, beatAt: number) => {
    const job = await prisma.backgroundJob.create({ data: { userId, type, status: "processing", subjectMain: SUBJ, subjectSub: "VL", updatedAt: new Date(beatAt) } });
    await prisma.conceptSource.create({ data: { userId, uploadId: job.id, ordinal: 0, name: `vl-${++sources}.pdf`, mimeType: "application/pdf", format: "pdf", pageCount: 12, semester: 3, subjectMain: SUBJ, sha256: `sha-${sources}` } });
    return job.id;
  };

  // §1 the three states
  console.log("§1 blocked, ended and job are found after the grace, healed once; a run that runs, waits ready or has no task is not");
  {
    const u = await account();
    const a = await upload(u, { mean: [], spread: ["mean"] });
    await ended(a, ["mean"]);
    const b = await upload(u, { median: [] });
    await ended(b, ["median"]);
    const c = await upload(u, { mode: [] });
    await ended(c, ["mode"]);
    await closedOnly(c);
    const empty = await upload(u, {});
    const emptyClosed = await upload(u, {});
    await closedOnly(emptyClosed);
    const night = await upload(u, { quartile: [] });
    await prisma.conceptTask.updateMany({ where: { runId: night }, data: { notBefore: new Date(Date.now() + 12 * HOUR) } });
    const live = await upload(u, { range: [] });
    await prisma.conceptTask.updateMany({ where: { runId: live }, data: { status: "running", claimedAt: new Date(), leaseUntil: new Date(Date.now() + HOUR) } });
    const t0 = Date.now();

    check("inside the grace (1 min after the last change): nothing", (await S.strandedRuns(u, new Date(t0 + MIN))).length === 0);
    const found = await S.strandedRuns(u, new Date(t0 + 3 * MIN));
    check("after it: (a) blocked, (b) ended, (c) job — nothing else (no task, a task due later, a live lease)",
      JSON.stringify(states(found)) === JSON.stringify({ [a]: "blocked", [b]: "ended", [c]: "job" }), { found, empty, emptyClosed, night, live });
    check("…its last activity is the task's end, its kind the run's", found.every((s) => s.kind === "upload" && Math.abs(s.lastActiveAt.getTime() - t0) < MIN), found);
    check("the stale (a) dependant still counts its ended dep", (await task(a, "spread")).depsPending === 1);

    const healed = await S.healStranded(u, new Date(t0 + 3 * MIN));
    check("the heal takes the three", healed.length === 3, healed);
    const spread = await task(a, "spread");
    check("(a) recounted: the dependant is ready, its run open (the drainer runs it next)", spread.depsPending === 0 && spread.status === "queued" && !(await runOf(a)).completedAt && (await jobOf(a)) === "processing");
    check("(b) settled: the run closed done, its job done", (await runOf(b)).status === "done" && (await jobOf(b)) === "done");
    check("(c) its job closed done", (await jobOf(c)) === "done");
    check("one „Konzepte gespeichert“ each for (b) and (c), none for (a) yet", (await pushesTo(u)) === 2 && sent.filter((s) => s.to.endsWith(u)).every((s) => s.title === "✅ Konzepte gespeichert"), sent);
    check("a second heal finds nothing and pushes nothing more",
      (await S.healStranded(u, new Date(t0 + 4 * MIN))).length === 0 && (await pushesTo(u)) === 2);
    check("the run without tasks and its job stay as they were", !(await runOf(empty)).completedAt && (await jobOf(empty)) === "processing" && (await jobOf(emptyClosed)) === "processing");
  }

  // §2 the 48 h window
  console.log("§2 a stranded run quiet for more than 48 h does not heal (no push, no job end); the owner's look still lists it");
  {
    const u = await account();
    const b = await upload(u, { variance: [] });
    await ended(b, ["variance"]);
    const c = await upload(u, { deviation: [] });
    await ended(c, ["deviation"]);
    await closedOnly(c);
    const t0 = Date.now();
    check("47 h later: both within the window", JSON.stringify(states(await S.strandedRuns(u, new Date(t0 + 47 * HOUR)))) === JSON.stringify({ [b]: "ended", [c]: "job" }));
    const at = new Date(t0 + 49 * HOUR);
    // housekeeping's clear of an old reply moves only updatedAt: no state change, the run stays out of the window
    await prisma.conceptTask.updateMany({ where: { runId: b }, data: { output: null, updatedAt: new Date(at.getTime() - 10 * MIN) } });
    check("49 h later: none, though a task's updatedAt moved 10 min ago", (await S.strandedRuns(u, at)).length === 0);
    const all = await S.strandedRuns(u, at, Infinity);
    check("…the owner's look (no window) lists both, oldest first", all.length === 2 && all.every((s) => at.getTime() - s.lastActiveAt.getTime() > 48 * HOUR), all);
    check("the heal leaves them: no push, both jobs open, the run unclosed",
      (await S.healStranded(u, at)).length === 0 && (await pushesTo(u)) === 0 && (await jobOf(b)) === "processing" && (await jobOf(c)) === "processing" && !(await runOf(b)).completedAt);
  }

  // §3 no double push
  console.log("§3 two heals at the same time: each run closes once and pushes once");
  {
    const u = await account();
    const b = await upload(u, { histogram: [] });
    await ended(b, ["histogram"]);
    const c = await upload(u, { boxplot: [] });
    await ended(c, ["boxplot"]);
    await closedOnly(c);
    const at = new Date(Date.now() + 3 * MIN);
    await Promise.all([S.healStranded(u, at), S.healStranded(u, at)]);
    check("two pushes in all (one per run), both jobs done", (await pushesTo(u)) === 2 && (await jobOf(b)) === "done" && (await jobOf(c)) === "done", sent.filter((s) => s.to.endsWith(u)));
  }

  // §4 the kicks
  console.log("§4 a kick with only a stranded run starts a slice; a poll on a stale heartbeat with nothing ready too");
  {
    const barrier = { role: "barrier" as const, async run() { return { status: "done" as const, followUps: [], warnings: [] }; } };
    const REG = { ...TEAM_ROLE_MODULES, barrier } as Registry;
    const drain = {
      lanes: async () => lanesFor([{ id: "L1", email: "L1@example.test" }]), modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }),
      benched: () => false, registry: REG,
    };
    const opts = (clock: ManualClock) => ({ clock, drain, rekick: async () => false, generate: async () => { throw new Error("no model call in this suite"); } });

    const u = await account();
    const b = await upload(u, { skew: [] });
    await ended(b, ["skew"]);
    const clock = new ManualClock(Date.now() + 3 * MIN);
    const res = await drive(startDrainIfIdle(u, "grade", null, opts(clock)), clock);
    check("nothing ready, no lease to recover, one ended run: the kick starts a slice that settles it (job done, one push)",
      res?.acquired === true && (await runOf(b)).status === "done" && (await jobOf(b)) === "done" && (await pushesTo(u)) === 1, res);
    check("…the next kick finds nothing", (await startDrainIfIdle(u, "grade", null, opts(clock))) === null);

    const v = await account();
    const a = await upload(v, { sum: [], squares: ["sum"] });
    await ended(a, ["sum"]);
    const pollClock = new ManualClock(Date.now() + 3 * MIN);
    await prisma.conceptDrainer.create({ data: { userId: v, heartbeatAt: new Date(pollClock.now() - 10 * MIN) } });
    const polled = await drive(kickIfStale(v, null, opts(pollClock)), pollClock);
    check("a stale heartbeat, nothing ready, a blocked run: the poll kicks, the heal frees the step, the slice runs it and the run closes (one push)",
      polled?.acquired === true && polled.executed === 1 && (await task(a, "squares")).status === "done" && (await runOf(a)).status === "done" && (await pushesTo(v)) === 1, polled);

    const w = await account();
    const old = await upload(w, { kurtosis: [] });
    await ended(old, ["kurtosis"]);
    const oldClock = new ManualClock(Date.now() + 49 * HOUR);
    await prisma.conceptDrainer.create({ data: { userId: w, heartbeatAt: new Date(oldClock.now() - 10 * MIN) } });
    check("a stale heartbeat and only a stranded run older than 48 h: no kick", (await kickIfStale(w, null, opts(oldClock))) === null && (await jobOf(old)) === "processing");
    const x = await account();
    await prisma.conceptDrainer.create({ data: { userId: x, heartbeatAt: new Date(Date.now() - 10 * MIN) } });
    check("D29 unchanged: a stale heartbeat with nothing at all is no kick", (await kickIfStale(x, null, opts(new ManualClock(Date.now())))) === null);
    const y = await account();
    const fresh = await upload(y, { mean2: [] });
    await ended(fresh, ["mean2"]);
    await prisma.conceptDrainer.create({ data: { userId: y, heartbeatAt: new Date(Date.now() + 3 * MIN - 10_000) } });
    check("a fresh heartbeat: no poll kick (its slice heals at its next start)", (await kickIfStale(y, null, opts(new ManualClock(Date.now() + 3 * MIN)))) === null);

    const z = await account();
    const lone = await preRun(z, "concept_team_upload", Date.now() - 20 * MIN);
    const zClock = new ManualClock(Date.now());
    const kicked = await drive(startDrainIfIdle(z, "grade", null, opts(zClock)), zClock);
    check("nothing but an upload killed before its run: the kick starts a slice that closes it (error, one push)",
      kicked?.acquired === true && (await jobOf(lone)) === "error" && (await pushesTo(z)) === 1, kicked);
  }

  // §5 a request killed before its run existed
  console.log("§5 a team upload or Übungsblatt killed before its run: closed error after its heartbeat died, what it stored removed, one push");
  {
    const u = await account();
    const t0 = Date.now();
    const up = await preRun(u, "concept_team_upload", t0 - 20 * MIN);
    const sheet = await preRun(u, "concept_team_sheet", t0 - 15 * MIN);
    const live = await preRun(u, "concept_team_upload", t0 - 5 * MIN);
    const old = await preRun(u, "concept_team_upload", t0 - 49 * HOUR);
    const other = await prisma.backgroundJob.create({ data: { userId: u, type: "concept_grade", status: "processing", subjectMain: SUBJ, updatedAt: new Date(t0 - 20 * MIN) } });
    const carried = await preRun(u, "concept_team_upload", t0 - 20 * MIN);
    await createRun({ userId: u, kind: "upload", jobId: carried, label: `${SUBJ} · VL 30`, subjectMain: SUBJ, input: { uploadId: carried } }, []);
    await prisma.backgroundJob.update({ where: { id: carried }, data: { updatedAt: new Date(t0 - 20 * MIN) } });
    const built = await preRun(u, "concept_team_upload", t0 - 20 * MIN);
    await prisma.conceptLecture.create({ data: { userId: u, uploadId: built, semester: 3, subjectMain: SUBJ, title: `${SUBJ}: Lagemaße`, lane: "team" } });

    const found = (await S.strandedJobs(u, new Date(t0))).map((j) => j.jobId);
    check("found: the upload and the sheet, oldest first — not a live one (5 min since its beat), one quiet 49 h, another job type, one a run carries or one with a lecture",
      JSON.stringify(found) === JSON.stringify([up, sheet]), { found, up, sheet, live, old, other: other.id, carried, built });
    check("the owner's look (no window) adds the 49-h one", (await S.strandedJobs(u, new Date(t0), Infinity)).map((j) => j.jobId).includes(old));
    check("a kick counts them as work to recover", await hasRecoverableWork(u, new Date(t0)));

    await Promise.all([S.healStrandedJobs(u, new Date(t0)), S.healStrandedJobs(u, new Date(t0))]);
    const job = await prisma.backgroundJob.findUniqueOrThrow({ where: { id: up } });
    check("both closed `error`, with the sentence and an end time; their sources are gone",
      job.status === "error" && /neu gestartet/.test(job.error ?? "") && !!job.completedAt && (await jobOf(sheet)) === "error"
      && (await prisma.conceptSource.count({ where: { uploadId: { in: [up, sheet] } } })) === 0, job);
    const titles = sent.filter((s) => s.to.endsWith(u)).map((s) => s.title).sort();
    check("two heals at once: one push each — „Konzept-Upload fehlgeschlagen“ and „Übungsblatt fehlgeschlagen“",
      JSON.stringify(titles) === JSON.stringify(["❌ Konzept-Upload fehlgeschlagen", "❌ Übungsblatt fehlgeschlagen"]), titles);
    check("the others stay open, their sources kept",
      (await Promise.all([live, old, other.id, carried, built].map(jobOf))).every((s) => s === "processing")
      && (await prisma.conceptSource.count({ where: { uploadId: { in: [live, old, carried, built] } } })) === 4);
    check("a second heal finds nothing and pushes nothing more", (await S.healStrandedJobs(u, new Date(t0 + MIN))).length === 0 && (await pushesTo(u)) === 2);

    const en = await account();
    await prisma.appConfig.upsert({ where: { userId: en }, update: { language: "english" }, create: { userId: en, language: "english" } });
    const enJob = await preRun(en, "concept_team_upload", t0 - 20 * MIN);
    await S.healStrandedJobs(en, new Date(t0));
    check("in English for an English account", /server restarted/.test((await prisma.backgroundJob.findUniqueOrThrow({ where: { id: enJob } })).error ?? "")
      && sent.some((s) => s.to.endsWith(en) && s.title === "❌ Concept upload failed"));
  }
}

async function main() {
  const W = await openWorld("team-stranded");
  try {
    await run(W);
  } finally {
    await W.prisma.$disconnect().catch(() => {});
    W.close();
  }
  if (failures) {
    console.error(`\n${failures} teamdrain stranded-run check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamdrain stranded-run checks passed.");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
