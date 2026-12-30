// @suite teamimport
/**
 * Konzept-Lernen team engine P11 review fixes (`npm run test:teamimport`): a throwaway SQLite through an extended Prisma
 * client (src/lib/db.ts takes it: hooks inject a lecture delete, a failing heal, a vanishing concept, and count the push's
 * subscription reads), no dotenv, no Turso, no model call, no drain; statistics only (root rule 12). Each pin with its
 * counter-case: §1 „Nochmal bauen“ after a join without units reads again and joins (SPEC-01,
 * `concept-backfill.ts › rearmImportRead`); §2 the intake removes the sources it saved when the upload's last lecture went
 * meanwhile (SEC-01); §3 the „Konzepte gespeichert“ push of an import only after a verified fact — never for a dropped one
 * (RQ-06, r2 RT-06); §4 a failing heal never fails the team deck — each of the four failing, logged (r2 RT-02) — adoption
 * rethrows any error but a vanished concept's, and a concept gone mid-adoption is skipped (RQ-08).
 */
// SECTIONS (grep "  // §"): §1 „Nochmal bauen“ re-reads · §2 the intake and a delete · §3 the push · §4 heals that fail
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deckPdf } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik I";

/** The hooks' state: push subscription reads per user, a user whose heal writes fail, a step before a source is created,
 *  a concept whose lecture goes just before its core row is written. */
const pushReads = new Map<string, number>();
let poisoned = "";
let beforeSource: ((userId: string) => Promise<void>) | null = null;
let doomed: { conceptId: string; drop: () => Promise<unknown> } | null = null;
const poison = (userId: unknown) => { if (poisoned && userId === poisoned) throw new Error("injected heal failure"); };

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-import-6-test-"));
  const dbUrl = `file:${path.join(dir, "import6.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE", "VAPID_PRIVATE_KEY"]) delete process.env[k];
    process.env.ALLOW_LOCAL_FILE_URLS = "1";   // the archived original is a file:// copy; the bucket name only names a bucket nothing reaches
    process.env.GCS_BUCKET_NAME = "teamimport-suite-no-bucket";
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: {
        pushSubscription: { async findMany({ args, query }) { const u = String(args.where?.userId ?? ""); pushReads.set(u, (pushReads.get(u) ?? 0) + 1); return query(args); } },
        conceptSource: { async create({ args, query }) { if (beforeSource) await beforeSource(String(args.data.userId)); return query(args); } },
        conceptMemory: {
          async create({ args, query }) {
            poison(args.data.userId);
            if (doomed && args.data.conceptId === doomed.conceptId) await doomed.drop();
            return query(args);
          },
          async updateMany({ args, query }) { poison(args.where?.userId); return query(args); },
        },
        conceptItem: { async create({ args, query }) { poison(args.data.userId); return query(args); } },
        conceptEdge: { async create({ args, query }) { poison(args.data.userId); return query(args); } },
      },
    });
    await run(dir);
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nteamimport (tests/test-team-import-6.ts): all checks passed");
}

async function run(dir: string) {
  const { prisma } = await import("../src/lib/db");
  const { rearmImportRead } = await import("../src/lib/concepts/concept-backfill");
  const { controlQueue } = await import("../src/lib/concepts/concept-queue-queries");
  const { createRun, readRun, settleRun } = await import("../src/lib/concepts/concept-team-runs");
  const { readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { importStart } = await import("../src/lib/concepts/concept-team-dag");
  const { deleteLecture } = await import("../src/lib/concepts/concept-store");
  const { adoptLegacyConcepts } = await import("../src/lib/concepts/concept-adopt");
  const { fetchConceptDeck } = await import("../src/lib/concepts/concept-queries");
  const { readerIO } = await import("../src/lib/quiz/team-knowledge-io");
  const { readerReducer } = await import("../src/lib/team/team-knowledge-reducers");
  const { IMPORT_NEEDS_PDF, intakeModule } = await import("../src/lib/team/team-intake");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  type ReaderTaskInput = import("../src/lib/quiz/team-knowledge-io").ReaderTaskInput;

  const TUE = dayOfIso("2026-11-10");
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * 3_600_000);
  const NOW = at(TUE);
  let seq = 0;
  const account = async (tag: string) => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, conceptsOverride: true, conceptEngine: "team", conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
    return userId;
  };
  const lecture = (userId: string, uploadId: string, title: string, x: Record<string, unknown> = {}) => prisma.conceptLecture.create({ data: {
    userId, uploadId, semester: 1, subjectMain: SUBJ, title, status: "ready", createdAt: new Date(NOW.getTime() - 864e6 + 60_000 * ++seq), ...x } });
  const concept = (userId: string, l: { id: string }, name: string, x: Record<string, unknown> = {}) => prisma.concept.create({ data: {
    userId, lectureId: l.id, semester: 1, subjectMain: SUBJ, handle: `K${++seq}`, name, rank: "A", kind: "Definition", tracked: true, trackedReason: "rank", level: 2,
    lastGradedAt: at(TUE - 14, 18), ladderDueDate: berlinDateOfDay(TUE), nextReviewDate: berlinDateOfDay(TUE),
    card: js({ v: 1, definition: `${name}: ein Kennwert.`, evidence: ["Folie 2"], workedExample: "", plans: ["-", "-", "-", "-", "-"] }), ...x } });
  /** An import run as `startBackfill` makes it (its job, the intake and c1), with extra tasks. */
  const importRun = async (userId: string, anchorId: string, uploadId: string, extra: Parameters<typeof createRun>[1] = []) => {
    const job = await prisma.backgroundJob.create({ data: { userId, type: "concept_team_import", status: "pending", subjectMain: SUBJ } });
    await createRun({ userId, kind: "import", jobId: job.id, periodKey: `import:${anchorId}`, label: SUBJ, subjectMain: SUBJ, language: "german",
      input: { uploadId, lectureId: anchorId, lectureIds: [anchorId], semester: 1, moduleCode: "STAT1", lectureTitle: "VL 4", kernCap: 2, t1Cap: 7, fullSlots: 0, t2Spaced: false } },
    [...importStart({ lectureId: anchorId, uploadId, examInDays: 9 }), ...extra], NOW);
    return job.id;
  };
  const taskOf = (runId: string, key: string) => prisma.conceptTask.findFirstOrThrow({ where: { runId, key } });
  const summaryOf = async (runId: string) => JSON.parse((await prisma.conceptRun.findUniqueOrThrow({ where: { id: runId } })).summary) as Record<string, unknown>;

  // §1 „Nochmal bauen“ re-reads
  console.log("§1 „Nochmal bauen“ after a join without units reads the upload again and joins");
  const A = await account("ada");
  const PAGES = [["Statistik I", "Streuungsmaße"], ["Varianz", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."],
    ["Standardabweichung", "Die Standardabweichung ist die Wurzel aus der Varianz."]];
  const src = (await prisma.conceptSource.create({ data: { userId: A, uploadId: "up-ada", ordinal: 1, name: "vl4.pdf", mimeType: "application/pdf", format: "pdf",
    pageCount: PAGES.length, semester: 1, subjectMain: SUBJ, sha256: "ada", archiveUrl: "gs://archiv/vl4.pdf", stats: "{}" } })).id;
  for (const [i, p] of PAGES.entries()) await prisma.conceptSourcePage.create({ data: { sourceId: src, userId: A, page: i + 1, title: p[0], text: p.join("\n"), words: p.join(" ").split(/\s+/).length } });
  const LA = await lecture(A, "up-ada", "Streuungsmaße", { buildState: "importing" });
  const varianz = await concept(A, LA, "Varianz");
  const runA = await importRun(A, LA.id, "up-ada", [{ key: "reader:0", role: "reader", groupKey: "read", priorityClass: 5, priority: -9,
    input: { uploadId: "up-ada", sourceId: src, pages: [1, 3], part: 0, parts: 1, mode: "backfill", lectureId: LA.id } }]);
  await prisma.conceptLecture.update({ where: { id: LA.id }, data: { buildRunId: runA } });
  await prisma.conceptTask.updateMany({ where: { runId: runA, key: "intake" }, data: { status: "done" } });
  const reply = (units: string[]) => ["===MAP_START===", "MATERIAL_LANGUAGE: Deutsch", "DISCIPLINE: statistics", "SUBFIELD: Deskriptive Statistik", "MODULE_FIT: ja",
    "ARGUMENT:", "- definition: Streuung als Varianz [S. 2]", "NOTATION: s²", "SKIP: S. 1: Titelfolie", "===MAP_END===",
    "===TOPIC_START===", "KEY: T1", "TITLE: Streuungsmaße", "SUMMARY: Streuungsmaße einer Verteilung.", "===TOPIC_END===", ...units,
    "===SUMMARY_START===", `UNITS: ${units.length}`, "FIGURES: 0", "LAST_PAGE_READ: 3", "===SUMMARY_END==="].join("\n");
  const unitBlock = ["===UNIT_START===", "KEY: U1", "TOPIC: T1", "NAME: Varianz", "KIND: Begriff", "KERN: nein", "TRICKY: nein", "TIER: T1", "PRECISION: nein", "SET_LIKE: nein",
    "PAGES: 2", "ANCHOR: „Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.“", "EMPHASIS: -", "DEPENDS_ON: -", "CONFUSABLE_WITH: -", `EXISTING: ${varianz.handle}`,
    "===UNIT_END==="].join("\n");
  /** reader:0's reply landed and reduced as the executor does it (the row `reducing`). */
  const readOnce = async (raw: string) => {
    const row = await taskOf(runA, "reader:0");
    await prisma.conceptTask.update({ where: { id: row.id }, data: { status: "reducing" } });
    const t = { ...(await readTask(row.id))!, input: (await readTask(row.id))!.input as unknown as ReaderTaskInput };
    const parsed = readerIO.parse(raw, t).value;
    const out = await readerReducer.reduce({ userId: A, language: "german", now: NOW, run: (await readRun(runA))!, served: null, taskId: t.id, warn: () => {} }, t, parsed);
    await prisma.conceptTask.update({ where: { id: row.id }, data: { status: "done", parsed: JSON.stringify(parsed), reducedAt: NOW, finishedAt: NOW } });
    return out;
  };
  await readOnce(reply([]));
  const failedRun = await prisma.conceptRun.findUniqueOrThrow({ where: { id: runA } });
  check("a join without units: the run failed `no_units`, its claim taken, c1 cancelled, the lecture importing",
    failedRun.status === "failed" && failedRun.error === "no_units" && typeof (await summaryOf(runA)).readerJoin === "string"
      && (await taskOf(runA, "c1")).status === "cancelled" && (await prisma.conceptLecture.findUniqueOrThrow({ where: { id: LA.id } })).buildState === "importing");
  await settleRun(runA, NOW);
  const retried = await controlQueue(A, { action: "retry", lectureId: LA.id }, NOW);
  const [r0, c1] = [await taskOf(runA, "reader:0"), await taskOf(runA, "c1")];
  check("„Nochmal bauen“: the claim released, reader:0 queued afresh (no reply kept), c1 waiting on it, the run and its job reopened",
    retried.ok && retried.kick && r0.status === "queued" && r0.parsed === null && r0.reducedAt === null && r0.attempts === 0 && !("readerJoin" in (await summaryOf(runA)))
      && c1.status === "queued" && c1.depsPending > 0 && (await prisma.conceptRun.findUniqueOrThrow({ where: { id: runA } })).status === "running"
      && (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: runA } })).status === "processing", { retried, r0: r0.status, c1: [c1.status, c1.depsPending] });
  const joined = await readOnce(reply([unitBlock]));
  const vNow = await prisma.concept.findUniqueOrThrow({ where: { id: varianz.id } });
  check("…the re-read joins: Varianz mapped (pending, the run's), a builder in class 5, the claim its part's", vNow.buildState === "pending" && vNow.runId === runA
    && joined.followUps.some((t) => t.role === "builder" && t.priorityClass === 5) && (await summaryOf(runA)).readerJoin === r0.id, joined.followUps.map((t) => t.key));
  await prisma.conceptRun.update({ where: { id: runA }, data: { status: "failed", completedAt: NOW } });
  check("…counter-case: an import whose join committed is no re-read — its reader stays done", !(await rearmImportRead(A, runA))
    && (await taskOf(runA, "reader:0")).status === "done" && (await summaryOf(runA)).readerJoin === r0.id);
  // the intake ended the run (no PDF original): the retry checks the originals again
  const LB = await lecture(A, "up-ada-2", "Lagemaße");
  const runB = await importRun(A, LB.id, "up-ada-2");
  await prisma.conceptLecture.update({ where: { id: LB.id }, data: { buildRunId: runB } });
  await prisma.conceptTask.updateMany({ where: { runId: runB, key: "intake" }, data: { status: "done" } });
  await prisma.conceptTask.updateMany({ where: { runId: runB, key: "c1" }, data: { status: "cancelled" } });
  await prisma.conceptRun.update({ where: { id: runB }, data: { status: "failed", error: IMPORT_NEEDS_PDF.de, completedAt: NOW } });
  const again = await controlQueue(A, { action: "retry", runId: runB }, NOW);
  check("an intake that failed the run (no PDF original): „Nochmal bauen“ runs the intake again (not a c1 that closes done)",
    again.ok && (await taskOf(runB, "intake")).status === "queued" && (await taskOf(runB, "c1")).status === "queued");
  // stopped while its last part joined (the claim refused) vs. stopped mid-read
  const stopped = async (statuses: string[]) => {
    const l = await lecture(A, `up-stop-${++seq}`, "Streuung");
    const id = await importRun(A, l.id, l.uploadId, statuses.map((_, i) => ({ key: `reader:${i}`, role: "reader" as const, groupKey: "read", priorityClass: 5, priority: -9,
      input: { uploadId: l.uploadId, sourceId: src, pages: [1, 3], part: i, parts: statuses.length, mode: "backfill", lectureId: l.id } })));
    for (const [i, status] of statuses.entries()) await prisma.conceptTask.updateMany({ where: { runId: id, key: `reader:${i}` }, data: { status } });
    await prisma.conceptRun.update({ where: { id }, data: { status: "cancelled" } });
    return id;
  };
  const [allRead, midRead] = [await stopped(["done", "done"]), await stopped(["done", "cancelled"])];
  check("stopped with every part read but no join: „Fortsetzen“ re-arms all; stopped mid-read: nothing (the revived part joins)",
    (await rearmImportRead(A, allRead)) && (await taskOf(allRead, "reader:1")).status === "cancelled" && !(await rearmImportRead(A, midRead))
      && (await taskOf(midRead, "reader:0")).status === "done");

  // §2 the intake and a delete
  console.log("§2 the upload's last lecture deleted while the intake saves its sources");
  const pdf = path.join(dir, "vl5-streuung.pdf");
  fs.writeFileSync(pdf, await deckPdf());
  const material = js({ fileUrl: `file://${pdf}`, files: [{ url: `file://${pdf}`, mimeType: "application/pdf", name: "vl5-streuung.pdf" }], filesExpected: 1 });
  const intake = async (userId: string, uploadId: string) => {
    const l1 = await lecture(userId, uploadId, "Varianz", { sourceMaterialContent: material }), l2 = await lecture(userId, uploadId, "Spannweite", { sourceMaterialContent: material });
    const id = await importRun(userId, l1.id, uploadId);
    await prisma.conceptLecture.updateMany({ where: { id: { in: [l1.id, l2.id] } }, data: { buildRunId: id } });
    const row = await taskOf(id, "intake");
    await prisma.conceptTask.update({ where: { id: row.id }, data: { status: "running" } });
    const out = await intakeModule.run({ userId, language: "german", now: NOW, run: (await readRun(id))!, served: null, taskId: row.id, warn: () => {} }, (await readTask(row.id)) as never);
    return { out, id, lectures: [l1.id, l2.id] };
  };
  const C = await account("cleo");
  beforeSource = async (userId) => {
    if (userId !== C) return;
    for (const l of await prisma.conceptLecture.findMany({ where: { userId: C, uploadId: "up-cleo" } })) await deleteLecture(C, l.id, NOW);
  };
  const gone = await intake(C, "up-cleo");
  beforeSource = null;
  check("both topic lectures deleted between the claim and the saved sources: the rows it created removed again (pages too), no reader, the run stops",
    (await prisma.conceptSource.count({ where: { userId: C } })) === 0 && (await prisma.conceptSourcePage.count({ where: { userId: C } })) === 0
      && gone.out.status === "degraded" && gone.out.followUps.length === 0 && gone.out.warnings.some((w) => w.includes("no lecture any more")), gone.out);
  const kept = await intake(await account("dora"), "up-dora");
  check("…counter-case: nothing deleted, the source stays and its readers follow", kept.out.status === "done"
    && (await prisma.conceptSource.count({ where: { uploadId: "up-dora" } })) === 1 && kept.out.followUps.some((t) => t.role === "reader"), kept.out.warnings);

  // §3 the push
  console.log("§3 „Konzepte gespeichert“: an import only once it verified a fact");
  /** A run of `kind` with nothing open, settled; `fact`: the one fact of the run (verified, or dropped by its verify). Its push
   *  (when it sends one) reads his subscriptions asynchronously, so each case runs as its own account. */
  const settled = async (kind: "import" | "upload", fact: "none" | "verified" | "dropped") => {
    const userId = await account(`push-${kind}-${fact}`);
    const job = await prisma.backgroundJob.create({ data: { userId, type: kind === "import" ? "concept_team_import" : "concept_team_upload", status: "processing", subjectMain: SUBJ } });
    await createRun({ userId, kind, jobId: job.id, subjectMain: SUBJ, language: "german", input: { uploadId: job.id } }, [], NOW);
    if (fact !== "none") {
      const l = await lecture(userId, job.id, "Varianz");
      const c = await concept(userId, l, "Varianz", { lane: "team", tracked: false });
      await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId: l.id, runId: job.id, handle: "F1", type: "definition", facet: "definition", tier: "T1",
        subject: "Varianz", relation: "ist", value: "die mittlere quadrierte Abweichung", text: "Die Varianz ist die mittlere quadrierte Abweichung.", anchor: "Die Varianz ist", page: 2,
        status: fact, match: "exact" } });
    }
    return { userId, final: await settleRun(job.id, NOW) };
  };
  const [none, withFact, dropped, upload] = [await settled("import", "none"), await settled("import", "verified"), await settled("import", "dropped"), await settled("upload", "none")];
  const reads = (u: string) => pushReads.get(u) ?? 0;
  for (let waited = 0; waited < 3_000 && (reads(withFact.userId) < 1 || reads(upload.userId) < 1); waited += 10) await new Promise((r) => setTimeout(r, 10));
  await new Promise((r) => setTimeout(r, 50));   // the push of the first settles would have read by now too
  check("an import that verified no fact settles done without a push — none, or only a dropped one; with a verified fact, and an upload, one push each",
    none.final === "done" && reads(none.userId) === 0 && dropped.final === "done" && reads(dropped.userId) === 0 && withFact.final === "done" && reads(withFact.userId) === 1
      && upload.final === "done" && reads(upload.userId) === 1, [none, dropped, withFact, upload].map((x) => [x.final, reads(x.userId)]));

  // §4 heals that fail
  console.log("§4 a failing heal never fails the team deck; a concept gone mid-adoption is skipped");
  const P = await account("paul");
  const lp = await lecture(P, "up-paul", "Streuungsmaße");
  const pv = await concept(P, lp, "Varianz");
  await prisma.conceptQuestion.create({ data: { userId: P, conceptId: pv.id, lectureId: lp.id, cycle: 1, level: 2, operation: "explanation", text: "Erkläre die Varianz.",
    expected: js(["die mittlere quadrierte Abweichung"]) } });
  await concept(P, lp, "Varianz (Wiederholung)", { rank: "C", tracked: false, trackedReason: null, sameAsId: pv.id, rankBeforeSameAs: "A" });
  poisoned = P;
  const deck = await fetchConceptDeck(P, NOW);
  poisoned = "";
  check("adoption's and the proposals' writes fail: the deck still answers its day view (engine team), nothing adopted, twinned or proposed", deck.engine === "team" && !!deck.day
    && (await prisma.concept.count({ where: { userId: P, dialsAdoptedAt: { not: null } } })) === 0 && (await prisma.conceptItem.count({ where: { userId: P } })) === 0
    && (await prisma.conceptEdge.count({ where: { userId: P } })) === 0, deck.day?.day);
  await fetchConceptDeck(P, NOW);
  check("…the next read heals: adopted, twinned, proposed", (await prisma.concept.count({ where: { userId: P, dialsAdoptedAt: { not: null } } })) === 1
    && (await prisma.conceptItem.count({ where: { userId: P } })) === 1 && (await prisma.conceptEdge.count({ where: { userId: P, status: "proposed" } })) === 1);
  // r2 RT-02: all four heals failing for one account — its member rows, adoption, twins and proposals (each logged)
  const Q = await account("quinn");
  const lq = await lecture(Q, "up-quinn", "Streuungsmaße");
  const [qv, qs] = [await concept(Q, lq, "Varianz"), await concept(Q, lq, "Spannweite", { lane: "team", tracked: false, trackedReason: null, rank: "B" })];
  await prisma.conceptQuestion.create({ data: { userId: Q, conceptId: qv.id, lectureId: lq.id, cycle: 1, level: 2, operation: "comparison", text: "Grenze die Varianz von der Spannweite ab.",
    expected: js(["die quadrierte Abweichung", "der Abstand der Extremwerte"]) } });
  await adoptLegacyConcepts(Q, NOW);   // adopted before the failure: its open question owes a twin
  await concept(Q, lq, "Median");
  await concept(Q, lq, "Varianz (Wiederholung)", { rank: "C", tracked: false, trackedReason: null, sameAsId: qv.id, rankBeforeSameAs: "A" });
  const qSet = await prisma.conceptFactSet.create({ data: { userId: Q, conceptId: qs.id, lectureId: lq.id, handle: "S1", name: "Streuungsmaße", tier: "T2", size: 3, status: "dropped" } });
  await prisma.conceptMemory.create({ data: { userId: Q, conceptId: qs.id, lectureId: lq.id, semester: 1, subjectMain: SUBJ, unitKind: "set", unitId: qSet.id, tier: "T2",
    phase: "review", stability: 3, reps: 2, lastReviewAt: at(TUE - 5), ladderDueDate: berlinDateOfDay(TUE + 3), nextReviewDate: berlinDateOfDay(TUE + 3) } });
  const logged: string[] = [], logError = console.error;
  poisoned = Q;
  console.error = (...a: unknown[]) => { logged.push(String(a[0])); };
  const deckQ = await fetchConceptDeck(Q, NOW).finally(() => { console.error = logError; });
  const rejected = await adoptLegacyConcepts(Q, NOW).then(() => "resolved", (err: unknown) => String(err));
  poisoned = "";
  const failedHeals = ["transitionMemberRows", "adoptLegacyConcepts", "ensureLegacyTwins", "proposeLegacySameAs"].filter((h) => logged.some((x) => x.includes(`${h} failed`)));
  check("every heal fails for one account (member rows, adoption, twins, proposals: each logged), the deck still answers its team day view",
    failedHeals.length === 4 && deckQ.engine === "team" && !!deckQ.day && (await prisma.conceptItem.count({ where: { userId: Q } })) === 0, failedHeals);
  check("…adoption rethrows a core-row error other than a vanished concept's (P2003)", rejected.includes("injected heal failure"), rejected);
  await fetchConceptDeck(Q, NOW);
  check("…the next read heals all four: the set row muted, Median adopted, the twin made, the repeat proposed",
    (await prisma.conceptMemory.findFirstOrThrow({ where: { userId: Q, unitId: qSet.id } })).muted && (await prisma.concept.count({ where: { userId: Q, dialsAdoptedAt: { not: null } } })) === 2
      && (await prisma.conceptItem.count({ where: { userId: Q } })) === 1 && (await prisma.conceptEdge.count({ where: { userId: Q, status: "proposed" } })) === 1);
  const G = await account("gina");
  const [lg1, lg2] = [await lecture(G, "up-gina-1", "Lagemaße"), await lecture(G, "up-gina-2", "Streuungsmaße")];
  const [lost, stays] = [await concept(G, lg1, "Median"), await concept(G, lg2, "Varianz")];
  doomed = { conceptId: lost.id, drop: () => prisma.conceptLecture.delete({ where: { id: lg1.id } }) };
  const adopted = await adoptLegacyConcepts(G, NOW).catch((err: unknown) => err);
  doomed = null;
  check("its lecture deleted between adoption's read and its core row (P2003): skipped, the other adopted", js(adopted) === js({ adopted: 1, cores: 1 })
    && !(await prisma.concept.findUnique({ where: { id: lost.id } })) && !!(await prisma.concept.findUniqueOrThrow({ where: { id: stays.id } })).dialsAdoptedAt, String(adopted));
}

main().catch((err) => { console.error(err); process.exit(1); });
