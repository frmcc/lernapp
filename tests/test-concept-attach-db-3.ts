// @suite conceptattachdb
/**
 * Kontrollfragen and seminar slides attached to a team upload, part 3 — §9 the attach run end to end (spec §2.12 „Attach“
 * steps 2–4 and „Mapping lands“), run with `npm run test:conceptattachdb`. A throwaway SQLite through `prisma db push`, no
 * dotenv, no Turso, no model call: the REAL drain, executor, attach IO and reducer on the app's registry, answered by the
 * scripted stand-in (`src/lib/team/team-fake.ts › scriptedGenerate`) on a manual clock; statistics only (root rule 12).
 *   §9 two attach_reader calls (its two passes, owner B1) under cap 4, the union stored with both passes, rows flipped; no
 *      lecture, concept or file made, the upload caps and the lecture numbers unchanged; a re-run of the reduce writes
 *      nothing new; a late reply of an old generation and a deleted attachment's reply write nothing; an unparseable reply
 *      is retried, fails, the run degrades, and „Nochmal versuchen“ resumes it under cap 6. The passes' races, a failing
 *      one, the union through the drain: tests/test-concept-attach-db-7.ts.
 */
import { MOD, check, drive, failures, openDb, world } from "./concept-attach-db-harness";
import { ManualClock } from "./team-upload-harness";
import type { ReduceContext, TaskRecord, TeamCall, TeamGenerate } from "../src/lib/concepts/concept-team-types";

const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");
const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const db = await openDb("concept-attach-db-3");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-3.ts: the attach run end to end): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  for (const k of ["GCS_BUCKET_NAME", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
  const store = await import("../src/lib/concepts/concept-attach-store");
  const { ATTACH_PASS_KEYS, mappingOf } = await import("../src/lib/concepts/concept-attach");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  const { readRun, resumeRun } = await import("../src/lib/concepts/concept-team-runs");
  const { uploadCapsFor } = await import("../src/lib/quiz/concept-team-intake");
  const { lectureNumberOf } = await import("../src/lib/concepts/concept-team-view");

  console.log("§9 the attach run through the real drain (a scripted stand-in model)");
  const w = await world(prisma, "attach-run");
  const { T, at, date, userId } = w;
  const clock = new ManualClock(at(T, 9).getTime());
  const now = () => new Date(clock.now());
  const drainOpts = {
    registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
    modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  };
  const drain = (gen: TeamGenerate) => drive(runDrainSlice(userId, clock, gen, drainOpts), clock);

  // the lecture: its slide file, two concepts with a spaced fact row each
  const L1 = await w.lecture(T - 14, "Messen und Skalenniveaus");
  const src = await prisma.conceptSource.create({
    data: { userId, uploadId: L1.uploadId, ordinal: 1, name: "VL2 Skalenniveaus.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 3, semester: MOD.semester, subjectMain: MOD.subjectMain, sha256: "sha-vl2" },
  });
  const SLIDE = ["Messen und Skalenniveaus", "Die fünf Skalenniveaus: Nominal, Ordinal, Intervall, Verhältnis und Absolut.", "Der Median teilt die geordneten Werte in zwei Hälften."];
  await prisma.conceptSourcePage.createMany({ data: SLIDE.map((text, i) => ({ sourceId: src.id, userId, page: i + 1, title: i ? "" : text, text })) });
  const A = await w.concept(L1.id, "Skalenniveaus", { pageFrom: 2 });
  const C = await w.concept(L1.id, "Median", { pageFrom: 3 });
  const fA = await w.fact(A, "T1", { sourceId: src.id, page: 2 });
  const fC = await w.fact(C, "T2", { sourceId: src.id, page: 3 });
  const spaced = (ladder: number) => ({ stability: 6, reps: 3, lastReviewAt: at(T - 3), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(ladder), nextReviewDate: date(ladder) });
  const rA = await w.row(A, fA.id, spaced(T + 3));
  const rC = await w.row(C, fC.id, { tier: "T2", ...spaced(T + 4) });
  const counts = async () => js(await Promise.all([prisma.conceptLecture.count({ where: { userId } }), prisma.concept.count({ where: { userId } }),
    prisma.conceptSource.count({ where: { userId } }), prisma.conceptSourcePage.count({ where: { userId } })]));
  const versions = async () => js((await prisma.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } })).map((r) => [r.id, r.version, r.focus, r.sweepOnly]));
  const builtBefore = await counts();
  const capsBefore = js(await uploadCapsFor(userId, MOD.subjectMain, now()));
  const numberBefore = await lectureNumberOf(L1);

  // the attachment: a Kontrollfragen sheet of one page
  const sheet = [{ page: 1, title: "", textless: false, tableText: "",
    text: "Kontrollfragen Statistik II\n1. Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz.\n2. Nur Übung: Berechnen Sie den Median der Noten 1, 2, 2, 3, 5." }];
  const attach = (sha256: string) => store.createAttachment({
    userId, uploadId: L1.uploadId, semester: MOD.semester, subjectMain: MOD.subjectMain, kind: "kontrollfragen", name: "Kontrollfragen Statistik.pdf",
    format: "pdf", sha256, uniDid: null, pages: sheet, pageCount: 1, language: "german",
  }, now());
  const made = await attach("sha-k1");
  if (!made.ok) throw new Error("attach");
  const row = (id: string) => prisma.conceptAttachment.findUniqueOrThrow({ where: { id } });
  const run1 = await readRun(made.runId);
  const tasks1 = await prisma.conceptTask.findMany({ where: { runId: made.runId }, orderBy: { key: "asc" } });
  check("attach: the row names its run; the run attach:<id>:1, cap 4, labelled; exactly two attach_reader tasks (pass 1, pass 2), class uploadFirst",
    (await row(made.id)).runId === made.runId && run1?.kind === "attach" && run1.periodKey === `attach:${made.id}:1` && run1.callCap === 4 &&
    (await prisma.conceptRun.findUnique({ where: { id: made.runId } }))?.label === "Kontrollfragen · Kontrollfragen Statistik.pdf" &&
    js(tasks1.map((t) => [t.key, t.role, t.priorityClass, t.deps, JSON.parse(t.input).pass])) === js([[ATTACH_PASS_KEYS[0], "attach_reader", 1, "[]", 1], [ATTACH_PASS_KEYS[1], "attach_reader", 1, "[]", 2]]),
    { run1, tasks1: tasks1.map((t) => t.key) });
  check("the same file at the same upload again is refused (409), nothing made", js(await attach("sha-k1")) === js({ ok: false, status: 409, error: "duplicate" }) &&
    (await prisma.conceptAttachment.count({ where: { userId } })) === 1 && (await prisma.conceptRun.count({ where: { userId } })) === 1);

  const REPLY = [
    B("QUESTION", "NO: 1", "PAGE: 1", "QUESTION: Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz.", "MARKER: -", "SOLUTION_PAGE: -", "SLIDES: D2", "UNITS: {{^@· Skalenniveaus ·}}"),
    B("QUESTION", "NO: 2", "PAGE: 1", "QUESTION: Berechnen Sie den Median der Noten 1, 2, 2, 3, 5.", "MARKER: Nur Übung", "SOLUTION_PAGE: -", "SLIDES: D3", "UNITS: {{^@· Median ·}}"),
    B("SUMMARY", "QUESTIONS: 2", "PARTS: 0", "STATEMENTS: 0", "EXTRAS: 0"),
  ].join("\n");
  const fake = scriptedGenerate({ "attach_reader:default": REPLY });
  const seen: TeamCall[] = [];
  await drain(async (call) => { seen.push(call); return fake(call); });
  const [task1, task2] = await prisma.conceptTask.findMany({ where: { runId: made.runId }, orderBy: { key: "asc" } });
  const text1 = seen[0]?.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n") ?? "";
  const slides = { D1: `${src.id}|1`, D2: `${src.id}|2`, D3: `${src.id}|3` };
  check("the drain made exactly TWO attach_reader calls, its keyMap on each task (pass 2's UNITS reversed), the units and slides the store gave",
    js(fake.calls.map((c) => [c.role, c.key])) === js([["attach_reader", "attach_reader:default"], ["attach_reader", "attach_reader:default"]]) &&
    task1.status === "done" && task2.status === "done" &&
    js(JSON.parse(task1.keyMap ?? "{}")) === js({ U1: A.id, U2: C.id, ...slides }) && js(JSON.parse(task2.keyMap ?? "{}")) === js({ U1: C.id, U2: A.id, ...slides }) &&
    text1.includes("KIND: Kontrollfragen") && text1.includes("TOPICS: Messen und Skalenniveaus") && text1.includes("FILE: Kontrollfragen Statistik.pdf"),
    { calls: fake.calls, status: [task1.status, task2.status], keyMap: [task1.keyMap, task2.keyMap] });
  const runDone = await prisma.conceptRun.findUniqueOrThrow({ where: { id: made.runId } });
  const m1 = mappingOf((await row(made.id)).mapping);
  check("the mapping is stored for generation 1, both passes settled: the asked question with its slide and unit, the practice one marked; the run done, two calls",
    runDone.status === "done" && runDone.callCount === 2 && m1?.gen === 1 && js(m1.passes) === js([1, 2]) && js(m1.uploads) === js([L1.uploadId]) &&
    js(m1.questions.map((q) => [q.key, q.practice, q.slides, q.units])) === js([["K1", false, [{ sourceId: src.id, page: 2 }], [A.id]], ["K2", true, [{ sourceId: src.id, page: 3 }], [C.id]]]),
    { status: runDone.status, m1 });
  const [a1, c1] = await Promise.all([rA, rC].map((r) => prisma.conceptMemory.findUniqueOrThrow({ where: { id: r.id } })));
  check("rows flipped: the asked concept's row marked fg (its dates kept), the other one swept to bg (its ladder kept)",
    a1.focus === "fg" && !a1.sweepOnly && +(a1.ladderDueDate ?? 0) === +date(T + 3) && +(a1.nextReviewDate ?? 0) === +date(T + 3) &&
    c1.focus === "bg" && c1.sweepOnly && c1.nextReviewDate === null && +(c1.ladderDueDate ?? 0) === +date(T + 4), [a1, c1].map((r) => [r.focus, r.sweepOnly]));
  check("no lecture, concept, file or page made; the upload caps and the lecture's number unchanged",
    (await counts()) === builtBefore && js(await uploadCapsFor(userId, MOD.subjectMain, now())) === capsBefore && (await lectureNumberOf(L1)) === numberBefore);

  // a re-run of the reduce (a crash after the record): the same mapping, no row written; its commits
  const runRec = await readRun(made.runId);
  if (!runRec) throw new Error("run 1");
  const ctx: ReduceContext = { userId, language: "german", now: now(), run: runRec, served: null, taskId: task1.id, warn: () => {} };
  const asTask = (t: typeof task1, more: Partial<TaskRecord> = {}) =>
    ({ ...t, input: JSON.parse(t.input), deps: [], parsed: null, reducedAt: null, ...more }) as unknown as TaskRecord;
  const mod = TEAM_ROLE_MODULES.attach_reader;
  const parsed1 = JSON.parse(task1.parsed ?? "null");
  const v1 = await versions();
  const again = await mod.reduce(ctx, asTask(task1), parsed1);
  check("a re-run of the reduce records the same mapping and writes no row; its commits count the mapping and the (now empty) focus",
    (await versions()) === v1 && js(mappingOf((await row(made.id)).mapping)) === js(m1) && again.status === "done" &&
    js(again.commits) === js({ questions: 2, practice: 1, unmapped: 0, parts: 0, statements: 0, extras: 0, dropped: 0, swept: 0, marked: 0, restored: 0, replayed: 0, lifted: 0, added: 0, released: 0 }),
    again);
  check("a reduced task is left alone", js(await mod.reduce(ctx, asTask(task1, { reducedAt: now() }), parsed1)) === js({ status: "done", followUps: [], warnings: [], commits: {} }));

  // a late reply of an old generation, and a deleted attachment's reply: nothing written
  const v2 = await versions();
  const late = await attach("sha-k2");
  if (!late.ok) throw new Error("attach 2");
  await drain(async (call) => {
    await prisma.conceptAttachment.updateMany({ where: { id: late.id }, data: { gen: 2, version: { increment: 1 } } });   // „Neu zuordnen“ meanwhile
    return fake(call);
  });
  const lateTasks = await prisma.conceptTask.findMany({ where: { runId: late.runId } });
  check("replies that land after a remap (generation 2 now) write nothing: no mapping, no row; both passes warned",
    (await row(late.id)).mapping === "" && lateTasks.length === 2 && lateTasks.every((t) => t.status === "done" && (t.warnings ?? "").includes("maps generation 2 now")) &&
    (await versions()) === v2, lateTasks.map((t) => t.warnings));
  const gone = await attach("sha-k3");
  if (!gone.ok) throw new Error("attach 3");
  await drain(async (call) => {
    await prisma.conceptAttachment.deleteMany({ where: { id: gone.id } });   // „Entfernen“ meanwhile
    return fake(call);
  });
  const goneTasks = await prisma.conceptTask.findMany({ where: { runId: gone.runId } });
  check("a reply that lands after the attachment was removed writes nothing, warned; the other pass, composed after, finds nothing to read",
    (await prisma.conceptAttachment.count({ where: { id: gone.id } })) === 0 && goneTasks.length === 2 &&
    goneTasks.some((t) => t.status === "done" && (t.warnings ?? "").includes("is gone")) && goneTasks.some((t) => (t.warnings ?? "").includes("nicht gefunden")) &&
    (await versions()) === v2, goneTasks.map((t) => [t.status, t.warnings]));

  // unparseable replies: each pass once more with the format reminder, then the cap — both failed, the run degraded
  const bad = await attach("sha-k4");
  if (!bad.ok) throw new Error("attach 4");
  const prose = scriptedGenerate({ "attach_reader:default": "Die Fragen betreffen den Median und die Skalenniveaus." });
  await drain(prose);
  const badTasks = await prisma.conceptTask.findMany({ where: { runId: bad.runId } });
  const badRun = await prisma.conceptRun.findUniqueOrThrow({ where: { id: bad.runId } });
  check("unparseable replies: four calls (with the format reminders), then the cap 4 — both passes failed, the run degraded, nothing written; status failed",
    prose.calls.length === 4 && badRun.callCount === 4 && badTasks.every((t) => t.status === "failed") && badRun.status === "degraded" && (await row(bad.id)).mapping === "" &&
    (await versions()) === v2 && store.attachStatusOf(await row(bad.id), badRun) === "failed",
    { calls: prose.calls.length, callCount: badRun.callCount, tasks: badTasks.map((t) => [t.status, t.error]), run: badRun.status });
  const resumed = await resumeRun(bad.runId, now());
  check("„Nochmal versuchen“ resumes it: both passes revived, the cap raised once to 6", js(resumed) === js({ revived: 2, capRaised: true }) &&
    (await prisma.conceptRun.findUniqueOrThrow({ where: { id: bad.runId } })).callCap === 6, resumed);
  const good = scriptedGenerate({ "attach_reader:default": REPLY });
  await drain(good);
  check("…and the next drain maps it with two more calls", good.calls.length === 2 && mappingOf((await row(bad.id)).mapping)?.questions.length === 2 &&
    (await prisma.conceptRun.findUniqueOrThrow({ where: { id: bad.runId } })).callCount === 6 && (await versions()) === v2);
}

main().catch((err) => { console.error(err); process.exit(1); });
