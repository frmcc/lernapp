// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — the mock lifecycle's second review round on a database (`npm run test:conceptmock`; the
 * first round's pins: tests/test-concept-mock-8.ts): a throwaway SQLite through `prisma db push`, no dotenv, no Turso, no
 * model call, no drain; every instant passed in; statistics only (root rule 12). Each pin with its counter-case:
 *   §1 from its exam day on a not-started mock is no sitting even before any deck read placed it (`concept-mock-store.ts ›
 *      startMock`, COR-R2-03); placement skips a ready mock on its exam day, its pool item live again (RR1-TQ-03);
 *   §2 a holdout call that ended without a model call — it came due while the mock was skipped — holds no slot: the role
 *      asks that slot again after the re-assembly, and placement brings a ready mock's assembly back for it; a call that
 *      asked the model holds its slot (`concept-mock-blueprint.ts › heldHoldout`, COR-R2-04, K-E2);
 *   §3 a fresh core slot whose concept has no teachable, unmuted fact is no holdout work: placement enqueues no assembly
 *      for it (`concept-mock-placement.ts › unheldWork`, RR1-TQ-04);
 *   §4 a long sitting (104 slots, each its own unit) is settled and its result read with no statement past `OR_TERMS_MAX`
 *      OR terms (`concept-mock-submit.ts › scoreSitting` through `src/lib/db.ts › readOrParts`: Turso refuses depth > 100,
 *      local SQLite does not, so the client logs every statement and each one's OR terms are counted).
 */
// SECTIONS (grep "  // §"): §1 the exam day · §2 calls that never asked · §3 nothing to write from · §4 a long sitting
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const HOUR = 3_600_000;
const sql: string[] = [];
/** The OR terms of the widest OR chain a statement since `from` holds: its OR keywords + 1 (0 without any). */
const widest = (from: number) => Math.max(0, ...sql.slice(from).map((q) => { const n = q.match(/\bOR\b/g)?.length ?? 0; return n ? n + 1 : 0; }));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-10-test-"));
  const dbUrl = `file:${path.join(dir, "mock10.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const client = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }), log: [{ emit: "event", level: "query" }] });
    client.$on("query", (e) => { sql.push(e.query); });
    (globalThis as { prisma?: unknown }).prisma = client;   // src/lib/db.ts takes it (§4 counts the OR terms)
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptmock (tests/test-concept-mock-10.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { placeUserMocks } = await import("../src/lib/concepts/concept-mock-placement");
  const { startMock } = await import("../src/lib/concepts/concept-mock-store");
  const { assembleMockModule } = await import("../src/lib/team/team-mock");
  const { holdoutIO } = await import("../src/lib/quiz/team-exam-io");
  const { mockKey } = await import("../src/lib/concepts/concept-mocks");
  const { PARSE_MISS_ERROR } = await import("../src/lib/concepts/concept-team-policy");
  const { enqueueTasks, readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  type Outcome = import("../src/lib/concepts/concept-team-types").ReduceOutcome;

  const T = dayOfIso("2026-11-02"); // a Monday in the lecture period
  const WEEK = [60, 120, 60, 60, 60, 45, 0];
  const SUBJ = "Statistik II";
  const MOD = { semester: 3, subjectMain: SUBJ, moduleCode: "M5" };
  const E = T + 21; // a Monday; E−7 = T+14
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  const date = (day: number) => berlinDateOfDay(day);
  let seq = 0;

  /** A team account of M5 with a confirmed profile (`mix`, `minutes`) linked to its exam on `examDay`. */
  async function world(tag: string, mix: Record<string, number> = { sc: 100 }, minutes = 10, examDay = E) {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team",
      conceptCalendar: js({ v: 1, weekdayMinutes: WEEK, offDays: [] }) } });
    const exam = await prisma.exam.create({ data: { userId, semester: MOD.semester, subjectMain: SUBJ, label: "Klausur", date: date(examDay) } });
    await prisma.conceptModuleProfile.create({ data: { userId, ...MOD, teil: 0, examId: exam.id, formatMix: js(mix), durationMin: minutes, confirmedAt: at(T - 5) } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Streuungsmaße", lane: "team", createdAt: at(T - 20) } });
    /** A concept with one T1 fact (`muted` as given) and the reviewed memory row of `unitKind` (its fact, or its core). */
    const unit = async (name: string, unitKind: "fact" | "core" = "fact", muted = false) => {
      const c = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory",
        kern: unitKind === "core" } });
      const f = await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type: "definition", facet: "definition",
        tier: "T1", subject: name, value: `${name} (Wert)`, text: `${name}: Definition`, anchor: `${name} ist definiert`, page: 2, status: "verified", verifiedBy: "flash", muted } });
      await prisma.conceptMemory.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, ...MOD, unitKind, unitId: unitKind === "core" ? c.id : f.id, tier: "T1", phase: "review",
        stability: 10, reps: 3, lastReviewAt: at(T - 3), ladderDueDate: date(T + 9), nextReviewDate: date(T + 9) } });
      return { c, f };
    };
    /** A single choice on fact `f` (its concept `conceptId`): live, never exposed, or as `x` says. */
    const sc = (conceptId: string, f: { id: string; subject: string }, x: Record<string, unknown> = {}) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId, family: "single_choice", lane: "format", text: `Welches Maß beschreibt ${f.subject}?`, dedupeKey: `k${++seq}`, status: "live",
        secret: js({ family: "single_choice", factId: f.id, options: [
          { text: f.subject, correct: true, source: "fact", candidateId: null, factIds: [f.id], mutation: null, whyWrong: null },
          { text: `nicht ${f.subject}`, correct: false, source: "mutation", candidateId: "m1", factIds: [f.id], mutation: "number_shift", whyWrong: null }] }),
        targets: js({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }), ...x },
    });
    return { userId, exam, lecture, unit, sc };
  }
  const only = (userId: string) => prisma.conceptMock.findFirstOrThrow({ where: { userId, kind: "app" } });
  const runOf = (userId: string, mockId: string) => prisma.conceptRun.findFirst({ where: { userId, kind: "mock", periodKey: mockKey(mockId) } });
  const tasksOf = (userId: string, role: string) => prisma.conceptTask.findMany({ where: { userId, role }, orderBy: { createdAt: "asc" } });
  /** The role over its queued assemble task, as the executor runs it; its follow-ups enqueued, the task done. */
  async function assembleNow(userId: string, mockId: string, now: Date): Promise<Outcome> {
    const runRow = await runOf(userId, mockId);
    const row = (await tasksOf(userId, "assemble_mock")).find((t) => t.status === "queued");
    if (!runRow || !row) throw new Error("no queued assemble task");
    const task = await readTask(row.id);
    const out = await assembleMockModule.run({ userId, language: "german", now, run: runRow as never, served: null, taskId: row.id, warn: () => {} }, task as never) as Outcome;
    if (out.followUps.length) await enqueueTasks(runRow, out.followUps, now);
    await prisma.conceptTask.update({ where: { id: row.id }, data: { status: "done", finishedAt: now } });
    return out;
  }

  // §1 the exam day
  console.log("§1 from its exam day on a not-started mock is no sitting, placed or not (COR-R2-03, RR1-TQ-03)");
  {
    /** A ready mock of an exam on `examDay`: one pool slot, its single choice holdout. */
    const readyMock = async (tag: string, examDay: number) => {
      const w = await world(tag, { sc: 100 }, 1, examDay);
      const u = await w.unit("Varianz");
      const pool = await w.sc(u.c.id, u.f, { status: "holdout", holdout: true, examFormat: "sc" });
      const mock = await prisma.conceptMock.create({ data: { userId: w.userId, ...MOD, examId: w.exam.id, plannedDay: date(examDay - 7), status: "ready", durationMin: 1,
        blueprint: js({ durationMin: 1, slots: [{ format: "sc", points: 100, unitKind: "fact", unitId: u.f.id, itemId: pool.id, fresh: false }] }) } });
      return { ...w, mock, pool };
    };
    const a = await readyMock("ava", E);
    const onDay = await startMock(a.userId, a.mock.id, 60, at(E, 8)); // a page left open overnight: no deck read since 04:00
    const m1 = await only(a.userId);
    check("on its exam day, before any placement: 409 „state“ — not running, no Runde, its pool item still holdout", "ok" in onDay && onDay.status === 409 && onDay.error === "state"
      && m1.status === "ready" && m1.rundeId === null && (await prisma.conceptRunde.count({ where: { userId: a.userId } })) === 0, [onDay, m1.status]);
    const placed = await placeUserMocks(a.userId, at(E, 8));
    const [m2, p2] = [await only(a.userId), await prisma.conceptItem.findUniqueOrThrow({ where: { id: a.pool.id } })];
    const again = await startMock(a.userId, a.mock.id, 60, at(E, 9));
    check("placement on the exam day skips it — blueprint reset, its pool item live again — and a start then answers 409 „state“ (RR1-TQ-03)", placed.skipped === 1
      && m2.status === "skipped" && m2.blueprint === "{}" && p2.status === "live" && !p2.holdout && "ok" in again && again.error === "state", [placed, m2.status, p2.status, again]);
    const b = await readyMock("ben", T - 2);
    const passed = await startMock(b.userId, b.mock.id, 60, at(T));
    check("its exam two days past, no placement since: 409 „state“, still ready", "ok" in passed && passed.error === "state" && (await only(b.userId)).status === "ready", passed);
    const c = await readyMock("cleo", T + 1);
    const eve = await startMock(c.userId, c.mock.id, 60, at(T));
    check("counter-case: the day before its exam, no placement, it starts — running with its pool item", !("ok" in eve) && eve.items.length === 1 && eve.items[0].id === c.pool.id
      && (await only(c.userId)).status === "running", "ok" in eve ? eve : eve.items.length);
  }

  // §2 calls that never asked
  console.log("§2 a holdout call that ended without a model call holds no slot (COR-R2-04)");
  {
    type Composer = { compose: (ctx: unknown, task: unknown) => Promise<unknown> };
    /** Assembled at E−16 (gen 1's call due at 02:00), skipped at E−15 10:00 (its exam two days out); gen 1's call either ran at
     *  02:00 — it asked the model, the reply unusable — or came due behind a backed-up queue after the skip and found no slot
     *  to show; then the exam moved out again, placed and assembled again at E−14. */
    const skipped = async (tag: string, asked: boolean) => {
      const w = await world(tag);
      const varianz = await w.unit("Varianz");
      await placeUserMocks(w.userId, at(E - 17));
      const mock = await only(w.userId);
      const gen1 = await assembleNow(w.userId, mock.id, at(E - 16, 3));
      const D1 = E - 15;
      await prisma.exam.update({ where: { id: w.exam.id }, data: { date: date(D1 + 2) } });
      await placeUserMocks(w.userId, at(D1));
      const [ho] = await tasksOf(w.userId, "author_holdout");
      let composed = "";
      if (asked) {
        await prisma.conceptTask.update({ where: { id: ho.id }, data: { status: "failed", attempts: 3, calls: 2, error: PARSE_MISS_ERROR, finishedAt: at(D1, 2) } });
      } else {
        composed = await (holdoutIO as unknown as Composer).compose({ userId: w.userId, language: "german", now: at(D1, 14), run: await runOf(w.userId, mock.id),
          pdf: async () => Buffer.alloc(0), pageTexts: async () => new Map(), formatReminder: false, onlyKeys: null, coalesced: null }, await readTask(ho.id))
          .then(() => "composed", (err: Error) => err.message);
        // the executor's retries end the same way: failed, no call made (`calls` 0)
        await prisma.conceptTask.update({ where: { id: ho.id }, data: { status: "failed", attempts: 3, error: composed, finishedAt: at(D1, 18) } });
      }
      const E2 = D1 + 1 + 16;
      await prisma.exam.update({ where: { id: w.exam.id }, data: { date: date(E2) } });
      const back = await placeUserMocks(w.userId, at(D1 + 1));
      const gen2 = await assembleNow(w.userId, mock.id, at(D1 + 1, 11));
      return { mock, slot: `fact:${varianz.f.id}`, gen1: gen1.followUps.map((t) => t.key), composed, back, gen2 };
    };
    const lost = await skipped("lina", false);
    check("the setup: generation 1 planned ho:<mockId>; due after the skip, its compose throws before any model call (no slot to show)",
      js(lost.gen1) === js([`ho:${lost.mock.id}`]) && lost.composed.includes("kein Platz mehr zu schreiben"), [lost.gen1, lost.composed]);
    const input = lost.gen2.followUps[0]?.input as { slotIds?: string[] } | undefined;
    check("placed again and assembled again: generation 2 asks that slot after all — one call ho:<mockId>:1 (the failed call held nothing, its key stays taken)",
      lost.back.enqueued === 1 && lost.gen2.followUps.length === 1 && lost.gen2.followUps[0].key === `ho:${lost.mock.id}:1` && js(input?.slotIds) === js([lost.slot]),
      [lost.back, lost.gen2.followUps.map((t) => [t.key, t.input])]);
    const heard = await skipped("leni", true);
    check("counter-case: a call that asked the model holds its slot whatever came of it — generation 2 plans no call (asked once per mock, K-E2)",
      heard.back.enqueued === 1 && heard.gen2.followUps.length === 0, heard.gen2.followUps.map((t) => t.key));

    // placement's side: a ready mock whose one call failed before any model call still has holdout work
    const ready = async (tag: string, calls: number) => {
      const w = await world(tag);
      await w.unit("Varianz");
      await placeUserMocks(w.userId, at(E - 17));
      const mock = await only(w.userId);
      await assembleNow(w.userId, mock.id, at(E - 16, 3));
      await prisma.conceptTask.updateMany({ where: { userId: w.userId, role: "author_holdout" }, data: { status: "failed", attempts: 3, calls, finishedAt: at(E - 15, 3) } });
      const res = await placeUserMocks(w.userId, at(E - 15));
      return { mock, res, keys: (await tasksOf(w.userId, "assemble_mock")).map((t) => t.key) };
    };
    const [none, some] = [await ready("lars", 0), await ready("lea", 1)];
    check("a ready mock whose call failed before any model call: the next study day's placement enqueues its assembly again (mock:<id>:a2)",
      none.res.enqueued === 1 && js(none.keys) === js([`mock:${none.mock.id}`, `mock:${none.mock.id}:a2`]), [none.res, none.keys]);
    check("counter-case: its call asked the model — every slot held, nothing enqueued", some.res.enqueued === 0 && some.keys.length === 1, [some.res, some.keys]);
  }

  // §3 nothing to write from
  console.log("§3 a fresh core slot without a teachable fact brings no assembly back (RR1-TQ-04)");
  {
    const w = await world("tilda", { case: 100 }, 20);
    const sd = await w.unit("Standardabweichung", "core", true); // its one fact muted
    const mock = await prisma.conceptMock.create({ data: { userId: w.userId, ...MOD, examId: w.exam.id, plannedDay: date(E - 7), status: "ready", durationMin: 20,
      blueprint: js({ durationMin: 20, slots: [{ format: "case", points: 100, unitKind: "core", unitId: sd.c.id, itemId: null, fresh: true }] }) } });
    const day = async (d: number) => ({ res: await placeUserMocks(w.userId, at(d)), tasks: (await tasksOf(w.userId, "assemble_mock")).length });
    const [d1, d2] = [await day(E - 16), await day(E - 15)];
    check("its concept's one fact muted: placement on two study days enqueues no assembly — no run, no task", d1.res.enqueued === 0 && d2.res.enqueued === 0 && d2.tasks === 0
      && (await runOf(w.userId, mock.id)) === null, [d1, d2]);
    await prisma.conceptFact.update({ where: { id: sd.f.id }, data: { muted: false } });
    const d3 = await day(E - 14);
    check("counter-case: the fact unmuted, the next study day's placement enqueues the assembly once", d3.res.enqueued === 1 && d3.tasks === 1, d3);
  }

  // §4 a long sitting
  console.log("§4 a submitted sitting of 104 slots is settled and read in statements Turso takes");
  {
    const { OR_TERMS_MAX } = await import("../src/lib/db");
    const { mockResultView, settleMocks } = await import("../src/lib/concepts/concept-mock-submit");
    // a confirmed 120-minute exam of sc 60 / mc 40: 72 single choices (1 min) + 32 statements (1.5 min), each on its own fact
    const w = await world("mira", { sc: 60, mc: 40 }, 120);
    const N = 104, SC = 72;
    const concept = (name: string) => prisma.concept.create({ data: { userId: w.userId, lectureId: w.lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory" } });
    const [spread, ci] = [await concept("Streuungsmaße"), await concept("Konfidenzintervall")];
    const units = Array.from({ length: N }, (_, i) => ({ id: `mira-f${i + 1}`, format: i < SC ? "sc" : "mc" }));
    // the last unit's memory row names its own concept: the weak list shows it only when the third part was read
    await prisma.conceptMemory.createMany({ data: units.map((u, i) => ({ userId: w.userId, conceptId: i === N - 1 ? ci.id : spread.id, lectureId: w.lecture.id, ...MOD, unitKind: "fact", unitId: u.id, tier: "T1" })) });
    await prisma.conceptItem.createMany({ data: units.map((u) => ({ id: `it-${u.id}`, userId: w.userId, ...MOD, lectureId: w.lecture.id, conceptId: spread.id, family: u.format === "sc" ? "single_choice" : "statement",
      lane: "format", text: `Aussage ${u.id}`, secret: "{}", targets: js({ primary: { kind: "fact", id: u.id } }), dedupeKey: `q:${u.id}`, status: "holdout", holdout: true, examFormat: u.format })) });
    const slots = units.map((u) => ({ format: u.format, points: u.format === "sc" ? 60 / SC : 40 / (N - SC), unitKind: "fact", unitId: u.id, itemId: `it-${u.id}`, fresh: false }));
    const mock = await prisma.conceptMock.create({ data: { userId: w.userId, ...MOD, examId: w.exam.id, plannedDay: date(T), status: "submitted", durationMin: 120, predictedScore: 80,
      startedAt: at(T, 9), submittedAt: at(T, 11), blueprint: js({ durationMin: 120, slots }), itemIds: js(slots.map((s) => s.itemId)) } });
    const runde = await prisma.conceptRunde.create({ data: { userId: w.userId, key: mockKey(mock.id), semester: MOD.semester, subjectMain: SUBJ, studyDay: T, mode: "mock", status: "submitted",
      mockId: mock.id, startedAt: at(T, 9), endedAt: at(T, 11) } });
    // every answer graded and signalled: right but the last statement's
    await prisma.conceptAttempt.createMany({ data: units.map((u, i) => ({ userId: w.userId, itemId: `it-${u.id}`, clientAttemptId: `ca-${u.id}`, studyDay: T, rundeId: runde.id, mockId: mock.id, mode: "mock",
      status: "graded", verdict: i === N - 1 ? "incorrect" : "correct", submittedAt: at(T, 10), gradedAt: at(T, 11), signalSentAt: at(T, 11) })) });
    const old = sql.length;
    await prisma.conceptMemory.findMany({ where: { userId: w.userId, OR: slots.map((s) => ({ unitKind: s.unitKind, unitId: s.unitId })) }, select: { conceptId: true } });
    check(`counter-case: the single memory read of before held ${N} OR terms (Turso: „Expression tree is too large“)`, widest(old) === N, widest(old));
    const settleFrom = sql.length;
    const settled = await settleMocks(w.userId, at(T, 12));
    const row = await prisma.conceptMock.findUniqueOrThrow({ where: { id: mock.id } });
    check(`settleMocks settles it — graded, 99 — with no statement past ${OR_TERMS_MAX} OR terms`, settled.settled === 1 && row.status === "graded" && row.score === 99
      && widest(settleFrom) <= OR_TERMS_MAX, [settled, row.status, row.score, widest(settleFrom)]);
    const viewFrom = sql.length;
    const res = await mockResultView(w.userId, runde.id, at(T, 13));
    check(`its result reads alike — 99, sc 100 %, mc 97 %, weak „Konfidenzintervall“ (slot ${N}'s memory row, the third part) — with no statement past ${OR_TERMS_MAX} OR terms`,
      !!res && !res.provisional && res.score === 99 && js(res.byFormat) === js([{ format: "sc", pct: 100 }, { format: "mc", pct: 97 }])
      && js(res.weak) === js([{ conceptId: ci.id, name: "Konfidenzintervall" }]) && widest(viewFrom) <= OR_TERMS_MAX, [res, widest(viewFrom)]);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
