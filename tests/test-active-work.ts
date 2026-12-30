// @suite activework
// The tray after a reload: what still runs server-side comes back as rows, and leaves once it ended
/*
 * npm run test:activework — a throwaway SQLite (tests/module-db-harness.ts › withDb), no dotenv, no Turso, no model call;
 * statistics only. `src/lib/jobs/active-work.ts › activeWork`: his live BackgroundJob rows (a stale heartbeat drops out),
 * his open team runs of the kinds he starts (a run's job listed once, as the run; night runs and finished runs never),
 * one row for his NotebookLM rows not done; never another account's. `src/lib/jobs/bg-tasks.ts › mergeActive`: new items
 * become running rows (never with a stop address; a v2 grading opens its batch), known ones update, ended ones are done
 * and dismissed, a live stream's job is never doubled and a cut stream gives way, an unchanged read returns the same
 * array.
 */
import type { PrismaClient } from "@prisma/client";
import { check, failures, withDb } from "./module-db-harness";
import { mergeActive, trayKeyOf, trayPops, type ActiveWorkItem, type BgTask } from "../src/lib/jobs/bg-tasks";

const MIN = 60_000;
const js = (v: unknown) => JSON.stringify(v);

async function run(db: PrismaClient) {
  const { activeWork } = await import("../src/lib/jobs/active-work");
  const user = async (tag: string) => (await db.user.create({ data: { email: `active-${tag}@example.test` } })).id;
  const now = new Date();
  const ago = (min: number) => new Date(now.getTime() - min * MIN);

  console.log("§1 activeWork: what still runs for him");
  const A = await user("a"), B = await user("b");
  const job = (userId: string, type: string, status: string, beat: Date, sub = "Module") =>
    db.backgroundJob.create({ data: { userId, type, status, subjectMain: "Statistik I", subjectSub: sub, createdAt: ago(30), updatedAt: beat } });
  const live = await job(A, "quiz_generation", "processing", ago(2), "Varianz");
  const grading = await job(A, "grading", "pending", ago(1));
  await job(A, "quiz_generation", "processing", ago(40)); // a dead instance's row: no beat for 40 min
  await job(A, "quiz_generation", "done", ago(1));
  const teamJob = await job(A, "concept_team_upload", "processing", ago(1));
  await job(B, "grading", "processing", ago(1));
  for (const t of ["daily_reading", "library_index", "podcast_audio", "concept_questions"]) await job(A, t, "processing", ago(1)); // not his to wait for
  const runOf = (userId: string, kind: string, status: string, o: Record<string, unknown> = {}) =>
    db.conceptRun.create({ data: { userId, kind, status, priorityClass: 2, callCap: 40, createdAt: ago(20), ...o } });
  const build = await runOf(A, "upload", "running", { jobId: teamJob.id, label: "VL05 Streuungsmaße" });
  const parked = await runOf(A, "import", "parked", { subjectMain: "Statistik I", createdAt: ago(10) });
  await runOf(A, "night", "running", { periodKey: "night:2026-11-01" });
  await runOf(A, "upload", "done", { label: "VL01" });
  const items = await activeWork(A, now);
  check("open runs first, then live jobs no run stands for: dead, done, the scheduler's, night, finished and his team job's row stay out",
    js(items.map((i) => i.key)) === js([`run:${build.id}`, `run:${parked.id}`, `job:${live.id}`, `job:${grading.id}`]), items.map((i) => i.key));
  const [b, p, l, g] = items;
  check("a run: its label (else the subject), its kind, parked, never a stop address",
    b.label === "VL05 Streuungsmaße" && b.type === "upload" && !b.parked && p.label === "Statistik I" && p.type === "import" && p.parked === true
      && b.source === "run" && b.kind === "upload", [b, p]);
  check("a job: subject — part, its id, a grading as kind grade",
    l.label === "Statistik I — Varianz" && l.jobId === live.id && l.kind === "upload" && g.kind === "grade" && g.label === "Statistik I", [l, g]);
  check("another account's work never shows", !items.some((i) => i.jobId && i.jobId !== live.id && i.jobId !== grading.id && i.jobId !== teamJob.id));

  const C = await user("c");
  const CL = (await db.conceptLecture.create({ data: { userId: C, uploadId: "run-c", title: "Wahrscheinlichkeit", semester: 1, subjectMain: "Statistik I" } })).id;
  let k = 0;
  const nb = (status: string, o: Record<string, unknown> = {}) =>
    db.conceptNotebook.create({ data: { userId: C, lectureId: CL, kind: "video", conceptId: `c-${++k}`, title: `V ${k}`, status, ...o } });
  await nb("rendering"); await nb("pending", { leaseUntil: new Date(now.getTime() + 5 * MIN) }); await nb("pending"); await nb("pending", { notBefore: new Date(now.getTime() + 60 * MIN) });
  await nb("ready"); await nb("cancelled"); await nb("error");
  const cItems = await activeWork(C, now);
  check("his NotebookLM rows not done: one row, being made (rendering, a live kickoff) apart from waiting",
    cItems.length === 1 && cItems[0].key === "notebooks" && cItems[0].making === 2 && cItems[0].waiting === 2, cItems);
  check("nothing running, nothing listed", (await activeWork(await user("d"), now)).length === 0);
  const W = await user("w");
  const WL = (await db.conceptLecture.create({ data: { userId: W, uploadId: "run-w", title: "Inferenz", semester: 1, subjectMain: "Statistik II" } })).id;
  await db.conceptNotebook.create({ data: { userId: W, lectureId: WL, kind: "video", conceptId: "w1", title: "W", status: "pending", notBefore: new Date(now.getTime() + 60 * MIN) } });
  check("a NotebookLM queue that only waits is no running row", (await activeWork(W, now)).length === 0);
  const E = await user("e");
  for (const i of [1, 2, 3]) await runOf(E, "import", i === 3 ? "parked" : "queued", { subjectMain: "Statistik II", periodKey: `import:l${i}`, createdAt: ago(10 - i) });
  const eItems = await activeWork(E, now);
  check("several Nachbauen at once are one row", eItems.length === 1 && eItems[0].key === "runs:import" && eItems[0].count === 3 && !eItems[0].parked, eItems);
  for (let i = 4; i <= 15; i++) await runOf(E, "import", "queued", { subjectMain: "Statistik II", periodKey: `import:l${i}`, createdAt: ago(9) });
  const newer = await runOf(E, "upload", "running", { label: "VL07 Testtheorie", createdAt: ago(1) });
  const many = await activeWork(E, now);
  check("15 open Nachbauen never crowd out a newer upload; their row counts all of them",
    many.some((i) => i.key === `run:${newer.id}`) && many.find((i) => i.key === "runs:import")?.count === 15, many.map((i) => [i.key, i.count]));

  console.log("§2 mergeActive: the registry after a read");
  let seq = 0;
  const id = () => `bg-${++seq}`;
  const t0 = now.getTime();
  const streamed: BgTask = { id: "bg-live", kind: "upload", label: "Statistik I", step: 2, totalSteps: 5, message: "Schritt 2", status: "running", jobId: live.id, startedAt: t0 };
  const first = mergeActive([streamed], items, true, id, t0);
  const restored = first.filter((t) => t.server);
  check("new items become running rows; the job a live stream already shows is not doubled",
    js(restored.map((t) => t.serverKey)) === js([`run:${build.id}`, `run:${parked.id}`, `job:${grading.id}`]) && restored.every((t) => t.status === "running"),
    restored.map((t) => t.serverKey));
  const [rb, rp, rg] = restored;
  check("a row reads its state and never carries a stop address (the Shortcut's and the scheduler's jobs ignore a stop)",
    rb.message === "Wird gebaut…" && rp.message === "Wird nachgebaut — wartet auf Kontingent" && rb.jobId === undefined && rg.jobId === undefined
      && rg.message === "Läuft auf dem Server weiter…" && rg.kind === "grade" && rg.batchId === undefined, [rb, rp, rg]);
  const v2 = mergeActive([], [{ ...items[3], key: "job:b2", type: "concept_grade", jobId: "b2" }], true, id, t0)[0];
  check("a v2 grading's row opens its assessment (batchId = its job)", v2.batchId === "b2", v2);
  check("an unchanged read keeps the same array (no re-render, no tray pop)", mergeActive(first, items, true, id, t0) === first);
  const ended = mergeActive(first, items.filter((i) => i.key !== `run:${build.id}`), true, id, t0 + MIN);
  const gone = ended.find((t) => t.serverKey === `run:${build.id}`);
  check("an ended item's row is done and dismissed (nothing that reads `running` counts it any more)",
    gone?.dismissed === true && gone.status === "done" && gone.finishedAt === t0 + MIN, gone);
  const cut: BgTask = { id: "bg-cut", kind: "upload", label: "VL05", step: 3, totalSteps: 5, message: "", status: "done", streamLost: "running", jobId: teamJob.id, startedAt: t0 };
  const kept = mergeActive([cut], items, true, id, t0);
  check("a live row owns its job while it shows, running or not (the upload tab's „fertig“ screen, a cut iPad stream)",
    kept.find((t) => t.id === "bg-cut")?.dismissed !== true && !kept.some((t) => t.serverKey === `run:${build.id}`), kept.map((t) => [t.id, t.serverKey, t.dismissed]));
  const after = mergeActive(kept.map((t) => (t.id === "bg-cut" ? { ...t, dismissed: true } : t)), items, true, id, t0);
  check("…once it is dismissed, the server's row for its run takes over", after.some((t) => t.serverKey === `run:${build.id}` && !t.dismissed && t.status === "running"));
  const receipt: BgTask = { id: "bg-rcpt", kind: "grade", label: "Statistik I", step: 5, totalSteps: 5, message: "", status: "done", reviewPending: true, jobId: grading.id, startedAt: t0 };
  check("a grading's receipt is never touched", mergeActive([receipt], items, true, id, t0).find((t) => t.id === "bg-rcpt") === receipt);
  const nowLive = mergeActive([...first, { ...streamed, id: "bg-live2", jobId: grading.id }], items, true, id, t0);
  check("a server row whose job a live stream shows now is closed", nowLive.find((t) => t.serverKey === `job:${grading.id}`)?.dismissed === true);
  const unnamed: BgTask = { ...streamed, id: "bg-new", jobId: undefined, startedAt: Date.parse(items[2].startedAt) - 1_000 };
  check("a live run that has not named its job yet owns the jobs that started with it (no twin)",
    !mergeActive([unnamed], items, true, id, t0).some((t) => t.serverKey === `job:${live.id}`));
  const v2Item: ActiveWorkItem = { ...items[3], key: "job:b9", type: "concept_grade", jobId: "b9" };
  const v2Row = mergeActive([], [v2Item], true, id, t0);
  const v2Done = mergeActive(v2Row, [], true, id, t0 + MIN)[0];
  check("a restored v2 grading that ends stays as a receipt to open", v2Done.status === "done" && v2Done.reviewPending === true && !v2Done.dismissed && v2Done.batchId === "b9", v2Done);
  const back = mergeActive(ended, items, true, id, t0 + 2 * MIN);
  check("work that shows again gets a new row with a new id", back.filter((t) => t.serverKey === `run:${build.id}`).length === 2
    && new Set(back.map((t) => t.id)).size === back.length);
  const notebooks: ActiveWorkItem = { key: "notebooks", source: "notebooks", kind: "upload", type: "notebooks", label: "NotebookLM", making: 1, waiting: 3, startedAt: now.toISOString() };
  const en = mergeActive([], [notebooks], false, id, t0)[0];
  const deRow = mergeActive([], [{ ...notebooks, making: 0, waiting: 1 }], true, id, t0)[0];
  check("the NotebookLM row in both languages", en.label === "Videos & notebooks" && en.message === "1 in progress · 3 waiting"
    && deRow.label === "Videos & Notebooks" && deRow.message === "1 wartet", [en, deRow]);

  console.log("§4 what opens the tray");
  const up: BgTask = { ...streamed, id: "bg-1", status: "running" }, other: BgTask = { ...streamed, id: "bg-2", status: "running" };
  const seen = (...t: BgTask[]) => new Set(t.map(trayKeyOf));
  const done: BgTask = { ...up, status: "done" };
  check("a new task and its end open it; no task never does", trayPops(seen(), [up], null) && trayPops(seen(up), [done], null) && !trayPops(seen(up), [], null));
  check("the upload he is watching opens it neither at its start nor at its end", !trayPops(seen(), [up], "bg-1") && !trayPops(seen(up), [done], "bg-1"));
  check("…another run's news still does, and so does the watched one's together with another's",
    trayPops(seen(up, other), [up, { ...other, status: "error" }], "bg-1") && trayPops(seen(up), [done, other], "bg-1"));
  check("a restored row is news once: its end opens nothing by itself", trayKeyOf(deRow) === deRow.id && trayKeyOf({ ...deRow, status: "done" }) === deRow.id);
}

withDb("activework", run).then(() => {
  if (failures()) {
    console.error(`\n${failures()} activework check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll activework checks passed.");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
