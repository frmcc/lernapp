// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — the mock lifecycle's review fixes on a database (`npm run test:conceptmock`): a throwaway
 * SQLite through `prisma db push` and an extended Prisma client (a hook lets his move win a placement's compare-and-set),
 * no dotenv, no Turso, no model call, no drain; every instant passed in; statistics only (root rule 12). Each pin with its
 * counter-case:
 *   §1 a start before the assembly answers 409 „empty“ and stores the blueprint: placement still enqueues the assembly once
 *      due, the role plans the ready mock's holdout call, nothing twice, and the mock is sat on its day (P12-COR-01);
 *   §2 assembled, skipped, placed again with a new unit: the role plans only the slot no call holds, past the held keys
 *      (P12-COR-04);
 *   §3 a skip is final on the exam day itself (`concept-mock-store.ts › startMock`, `› moveMock`), not the day before
 *      (P12-SPEC-04);
 *   §4 a passed exam skips a planned mock (no assembly) and an assembled one (its pool item live again); an exam ahead
 *      does not (TQ-3);
 *   §5 a stored blueprint's re-run leaves a pool item served meanwhile live, its slot dropped at the start (TQ-5);
 *   §6 a worked procedure never fills a calc slot, a full one does (SEC12-03);
 *   §7 a placement that loses its compare-and-set to his move leaves his pinned day (TQ-1).
 */
// SECTIONS (grep "  // §"): §1 early start · §2 skip and re-place · §3 the exam day · §4 passed exams · §5 served meanwhile ·
//   §6 procedures · §7 the race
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
/** Hook switch: before the next placement write (a mock update carrying `plannedDay` but no pin), run `race` first. */
let race: (() => Promise<unknown>) | null = null;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-8-test-"));
  const dbUrl = `file:${path.join(dir, "mock8.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts takes the client below
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: {
        conceptMock: {
          async updateMany({ args, query }) {
            const data = args.data as Record<string, unknown>;
            if (race && "plannedDay" in data && !("pinned" in data && data.pinned === true)) { const r = race; race = null; await r(); }
            return query(args);
          },
        },
      },
    });
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptmock (tests/test-concept-mock-8.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { placeUserMocks } = await import("../src/lib/concepts/concept-mock-placement");
  const { assembleMock } = await import("../src/lib/concepts/concept-mock-blueprint");
  const { moveMock, startMock } = await import("../src/lib/concepts/concept-mock-store");
  const { assembleMockModule } = await import("../src/lib/team/team-mock");
  const { mockKey, parseBlueprint } = await import("../src/lib/concepts/concept-mocks");
  const { enqueueTasks, readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay, berlinDayNumber } = await import("../src/lib/concepts/concept-days");
  type Outcome = import("../src/lib/concepts/concept-team-types").ReduceOutcome;

  const T = dayOfIso("2026-11-02"); // a Monday in the lecture period
  const WEEK = [60, 120, 60, 60, 60, 45, 0];
  const SUBJ = "Statistik II";
  const MOD = { semester: 3, subjectMain: SUBJ, moduleCode: "M5" };
  const E = T + 21; // a Monday; E−7 = T+14
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  const date = (day: number) => berlinDateOfDay(day);
  const dd = (d: Date | null | undefined) => (d ? berlinDayNumber(d) : null);
  let seq = 0;

  /** A team account of M5 with a confirmed profile (`mix`, `minutes`) linked to its exam on `examDay`. */
  async function world(tag: string, mix: Record<string, number> = { sc: 100 }, minutes = 10, examDay = E) {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team",
      conceptCalendar: js({ v: 1, weekdayMinutes: WEEK, offDays: [] }) } });
    const exam = await prisma.exam.create({ data: { userId, semester: MOD.semester, subjectMain: SUBJ, label: "Klausur", date: date(examDay) } });
    await prisma.conceptModuleProfile.create({ data: { userId, ...MOD, teil: 0, examId: exam.id, formatMix: js(mix), durationMin: minutes, confirmedAt: at(T - 5) } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Streuungsmaße", lane: "team", createdAt: at(T - 20) } });
    /** A T1 fact unit (concept, fact, reviewed memory row). */
    const unit = async (name: string) => {
      const c = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory" } });
      const f = await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type: "definition", facet: "definition",
        tier: "T1", subject: name, value: `${name} (Wert)`, text: `${name}: Definition`, anchor: `${name} ist definiert`, page: 2, status: "verified", verifiedBy: "flash" } });
      await prisma.conceptMemory.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, ...MOD, unitKind: "fact", unitId: f.id, tier: "T1", phase: "review", stability: 10, reps: 3,
        lastReviewAt: at(T - 3), ladderDueDate: date(T + 9), nextReviewDate: date(T + 9) } });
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
  /** The holdout item the author wrote for a fresh sc slot (checked: status holdout). */
  const holdoutFor = (w: Awaited<ReturnType<typeof world>>, mockId: string, u: { c: { id: string }; f: { id: string; subject: string } }) =>
    w.sc(u.c.id, u.f, { dedupeKey: `ho:${mockId}:fact:${u.f.id}`, status: "holdout", holdout: true, examFormat: "sc", authorRole: "author_holdout" });

  // §1 early start
  console.log("§1 a start before the assembly: 409 „empty“, then the holdout call is planned once due (P12-COR-01)");
  {
    const a = await world("abe");
    const varianz = await a.unit("Varianz");
    await placeUserMocks(a.userId, at(T));
    const mock = await only(a.userId);
    const early = await startMock(a.userId, mock.id, 60, at(T, 11));
    const m1 = await only(a.userId);
    const slots = parseBlueprint(m1.blueprint)?.slots ?? [];
    check("the early start: 409 „empty“ (no never-exposed item), the mock assembled — ready, one fresh sc slot", "ok" in early && early.status === 409 && early.error === "empty"
      && m1.status === "ready" && slots.length === 1 && slots[0].fresh && slots[0].format === "sc" && slots[0].unitId === varianz.f.id, [early, m1.status, slots]);
    const far = await placeUserMocks(a.userId, at(T, 12));
    check("…its assembly day (E−16) is not yet tomorrow: nothing enqueued, no run", far.enqueued === 0 && (await runOf(a.userId, mock.id)) === null, far);
    const due = await placeUserMocks(a.userId, at(E - 17));
    const [t1] = await tasksOf(a.userId, "assemble_mock");
    check("from E−17 placement enqueues the assembly of the READY mock (its fresh slot held by no call)", due.enqueued === 1 && t1?.key === `mock:${mock.id}`
      && t1.notBefore?.getTime() === date(E - 16).getTime(), [due, t1?.key]);
    const out = await assembleNow(a.userId, mock.id, at(E - 16, 3));
    const ho = out.followUps;
    check("the role reads the stored blueprint back and plans its call: ho:<mockId> for the fresh slot, not before the next night",
      ho.length === 1 && ho[0].key === `ho:${mock.id}` && js((ho[0].input as { slotIds: string[] }).slotIds) === js([`fact:${varianz.f.id}`])
      && out.warnings.some((w) => w.includes("stored already")) && !out.warnings.some((w) => w.includes("nothing to assemble")), [ho.map((t) => t.key), out.warnings]);
    const again = await placeUserMocks(a.userId, at(E - 15));
    const rerun = await assembleMockModule.run({ userId: a.userId, language: "german", now: at(E - 15), run: (await runOf(a.userId, mock.id)) as never, served: null, taskId: t1.id, warn: () => {} },
      (await readTask(t1.id)) as never) as Outcome;
    check("counter-case: once a call holds the slot, placement enqueues no second assembly and a re-run plans nothing",
      again.enqueued === 0 && (await tasksOf(a.userId, "assemble_mock")).length === 1 && rerun.followUps.length === 0 && (await tasksOf(a.userId, "author_holdout")).length === 1, [again, rerun.followUps]);
    await holdoutFor(a, mock.id, varianz);
    const sat = await startMock(a.userId, mock.id, 60, at(E - 7, 10));
    check("…the holdout item written, the mock is sat on its day with it", !("ok" in sat) && sat.mode === "mock" && sat.items.length === 1 && (await only(a.userId)).status === "running",
      "ok" in sat ? sat : sat.items.length);
  }

  // §2 skip and re-place
  console.log("§2 assembled, skipped, placed again with a new unit: only the unheld slot, past the held keys (P12-COR-04)");
  {
    const b = await world("bea");
    const varianz = await b.unit("Varianz");
    await placeUserMocks(b.userId, at(E - 17));
    const mock = await only(b.userId);
    const gen1 = await assembleNow(b.userId, mock.id, at(E - 16, 3));
    check("generation 1: ho:<mockId> for the one fresh slot", js(gen1.followUps.map((t) => t.key)) === js([`ho:${mock.id}`]), gen1.followUps.map((t) => t.key));
    await prisma.conceptTask.updateMany({ where: { userId: b.userId, role: "author_holdout" }, data: { status: "done", finishedAt: at(E - 15, 3) } });
    await holdoutFor(b, mock.id, varianz);
    const D1 = E - 15;
    await prisma.exam.update({ where: { id: b.exam.id }, data: { date: date(D1 + 2) } });
    const skip = await placeUserMocks(b.userId, at(D1));
    const skipped = await only(b.userId);
    check("the exam two days out: skipped, blueprint reset", skip.skipped === 1 && skipped.status === "skipped" && skipped.blueprint === "{}", skip);
    const median = await b.unit("Median");
    const E2 = D1 + 1 + 16;
    await prisma.exam.update({ where: { id: b.exam.id }, data: { date: date(E2) } });
    const back = await placeUserMocks(b.userId, at(D1 + 1));
    const tasks = await tasksOf(b.userId, "assemble_mock");
    check("moved out again: planned on E2−7, the assembly enqueued again as mock:<id>:a2 (due today)", back.enqueued === 1 && (await only(b.userId)).status === "planned"
      && tasks.length === 2 && tasks[1].key === `mock:${mock.id}:a2`, [back, tasks.map((t) => t.key)]);
    const gen2 = await assembleNow(b.userId, mock.id, at(D1 + 1, 11));
    const input = gen2.followUps[0]?.input as { slotIds: string[] } | undefined;
    const created = await prisma.conceptTask.count({ where: { userId: b.userId, role: "author_holdout" } });
    check("generation 2: one call ho:<mockId>:1 for the new unit's slot only — the held slot is not asked again, the key is new",
      gen2.followUps.length === 1 && gen2.followUps[0].key === `ho:${mock.id}:1` && js(input?.slotIds) === js([`fact:${median.f.id}`]) && created === 2, [gen2.followUps.map((t) => [t.key, t.input])]);
    await holdoutFor(b, mock.id, median);
    const sat = await startMock(b.userId, mock.id, 50, at(E2 - 7, 10));
    check("…both slots filled at the start: generation 1's item and generation 2's", !("ok" in sat) && sat.items.length === 2, "ok" in sat ? sat : sat.items.length);
  }

  // §3 the exam day
  console.log("§3 a skip is final on the exam day itself (P12-SPEC-04)");
  {
    const c = await world("cid");
    const varianz = await c.unit("Varianz");
    await c.sc(varianz.c.id, varianz.f);
    const mock = await prisma.conceptMock.create({ data: { userId: c.userId, ...MOD, examId: c.exam.id, status: "skipped", durationMin: 10 } });
    const onDay = await startMock(c.userId, mock.id, 60, at(E, 8));
    const move = await moveMock(c.userId, mock.id, isoOfDay(E + 3), at(E, 8));
    check("on the exam day: start and move answer 409 „state“; the mock stays skipped, unassembled", "ok" in onDay && onDay.status === 409 && onDay.error === "state"
      && "ok" in move && move.error === "state" && (await only(c.userId)).status === "skipped" && (await only(c.userId)).blueprint === "{}", [onDay, move]);
    const eve = await startMock(c.userId, mock.id, 60, at(E - 1, 9));
    check("counter-case: the day before, the skip is no final one — revived, assembled from the pool, sat", !("ok" in eve) && eve.items.length === 1 && (await only(c.userId)).status === "running",
      "ok" in eve ? eve : eve.items.length);
  }

  // §4 passed exams
  console.log("§4 a passed exam skips a not-started mock (TQ-3)");
  {
    const d = await world("dag", { sc: 100 }, 10, T - 1);
    await d.unit("Varianz");
    const planned = await prisma.conceptMock.create({ data: { userId: d.userId, ...MOD, examId: d.exam.id, plannedDay: date(T - 8), status: "planned", durationMin: 10 } });
    const res = await placeUserMocks(d.userId, at(T));
    const m = await prisma.conceptMock.findUniqueOrThrow({ where: { id: planned.id } });
    check("a planned, unassembled mock of a passed exam: skipped, no day, and no assembly run or task", res.skipped === 1 && m.status === "skipped" && m.plannedDay === null
      && m.blueprint === "{}" && (await runOf(d.userId, planned.id)) === null && res.enqueued === 0, res);
    const e = await world("eik", { sc: 100 }, 10, T - 1);
    const u = await e.unit("Varianz");
    const pool = await e.sc(u.c.id, u.f, { status: "holdout", holdout: true });
    const ready = await prisma.conceptMock.create({ data: { userId: e.userId, ...MOD, examId: e.exam.id, plannedDay: date(T - 8), status: "ready", durationMin: 1,
      blueprint: js({ durationMin: 1, slots: [{ format: "sc", points: 100, unitKind: "fact", unitId: u.f.id, itemId: pool.id, fresh: false }] }) } });
    await placeUserMocks(e.userId, at(T));
    const r = await prisma.conceptMock.findUniqueOrThrow({ where: { id: ready.id } });
    const p = await prisma.conceptItem.findUniqueOrThrow({ where: { id: pool.id } });
    check("an assembled one: skipped, blueprint \"{}\", item ids \"[]\", its pool item live again", r.status === "skipped" && r.blueprint === "{}" && r.itemIds === "[]"
      && p.status === "live" && !p.holdout, [r.status, p.status]);
    const f = await world("fee");
    await f.unit("Varianz");
    const ahead = await prisma.conceptMock.create({ data: { userId: f.userId, ...MOD, examId: f.exam.id, plannedDay: date(E - 7), status: "planned", durationMin: 10 } });
    const kept = await placeUserMocks(f.userId, at(T));
    check("counter-case: its exam ahead, the mock stays planned on its day", kept.skipped === 0 && (await prisma.conceptMock.findUniqueOrThrow({ where: { id: ahead.id } })).status === "planned", kept);
  }

  // §5 served meanwhile
  console.log("§5 a stored blueprint's re-run: a pool item served meanwhile stays live, its slot dropped at the start (TQ-5)");
  {
    const g = await world("gil", { sc: 100 }, 2);
    const [a1, a2] = [await g.unit("Varianz"), await g.unit("Median")];
    const [i1, i2] = [await g.sc(a1.c.id, a1.f), await g.sc(a2.c.id, a2.f)];
    const blueprint = { durationMin: 2, slots: [{ format: "sc", points: 50, unitKind: "fact", unitId: a1.f.id, itemId: i1.id, fresh: false },
      { format: "sc", points: 50, unitKind: "fact", unitId: a2.f.id, itemId: i2.id, fresh: false }] };
    // the blueprint's compare-and-set landed, the items' move to holdout did not; one of them was served since
    const mock = await prisma.conceptMock.create({ data: { userId: g.userId, ...MOD, examId: g.exam.id, plannedDay: date(E - 7), status: "ready", durationMin: 2, blueprint: js(blueprint) } });
    await prisma.conceptItem.update({ where: { id: i1.id }, data: { exposures: 1, lastServedAt: at(T, 9) } });
    const res = await assembleMock(g.userId, mock.id, at(T, 10));
    const [r1, r2] = [await prisma.conceptItem.findUniqueOrThrow({ where: { id: i1.id } }), await prisma.conceptItem.findUniqueOrThrow({ where: { id: i2.id } })];
    check("the re-run keeps the blueprint and moves only the never-exposed item to holdout", res?.created === false && r1.status === "live" && !r1.holdout
      && r2.status === "holdout" && r2.holdout, [r1.status, r2.status]);
    const sat = await startMock(g.userId, mock.id, 50, at(E - 7, 10));
    const sb = parseBlueprint((await only(g.userId)).blueprint);
    check("…the start drops the served item's slot: one item, the blueprint as sat holds only the other", !("ok" in sat) && sat.items.length === 1 && sat.items[0].id === i2.id
      && sb?.slots.length === 1 && sb.slots[0].itemId === i2.id, "ok" in sat ? sat : [sat.items.map((i) => i.id), sb]);
  }

  // §6 procedures
  console.log("§6 a worked procedure never fills a calc slot; a full one does (SEC12-03)");
  {
    const procWorld = async (tag: string, forms: string[]) => {
      const w = await world(tag, { calc: 100 }, 8);
      const c = await prisma.concept.create({ data: { userId: w.userId, lectureId: w.lecture.id, ...MOD, handle: `K${++seq}`, name: "t-Test rechnen", rank: "A", card: "{}", lane: "team",
        cardKind: "Procedure" } });
      const procId = `proc-${tag}`;
      await prisma.conceptMemory.create({ data: { userId: w.userId, conceptId: c.id, lectureId: w.lecture.id, ...MOD, unitKind: "procedure", unitId: procId, tier: "T1", phase: "review",
        stability: 6, reps: 2 } });
      const items = [];
      for (const form of forms) {
        items.push(await prisma.conceptItem.create({ data: { userId: w.userId, ...MOD, lectureId: w.lecture.id, conceptId: c.id, family: "procedure", lane: "format", form,
          text: `Berechnen Sie den t-Wert (${form})`, dedupeKey: `k${++seq}`, status: "live", secret: js({ family: "procedure" }),
          targets: js({ facts: [], sets: [], cores: [], procedures: [procId], edges: [], primary: { kind: "procedure", id: procId } }) } }));
      }
      const mock = await prisma.conceptMock.create({ data: { userId: w.userId, ...MOD, examId: w.exam.id, plannedDay: date(E - 7), status: "planned", durationMin: 8 } });
      return { res: await assembleMock(w.userId, mock.id, at(T)), items };
    };
    const worked = await procWorld("hal", ["worked", "faded"]);
    const slot = worked.res?.blueprint.slots[0];
    check("a worked and a faded procedure only: the calc slot is fresh (no item shows its step results), both stay live",
      worked.res?.blueprint.slots.length === 1 && slot?.format === "calc" && slot.fresh && slot.itemId === null
        && (await prisma.conceptItem.count({ where: { id: { in: worked.items.map((i) => i.id) }, status: "live" } })) === 2, worked.res?.blueprint);
    const full = await procWorld("ida", ["worked", "full"]);
    const fs0 = full.res?.blueprint.slots[0];
    check("counter-case: a full procedure takes the slot (to holdout), the worked one stays live",
      fs0?.format === "calc" && !fs0.fresh && fs0.itemId === full.items[1].id && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: full.items[1].id } })).status === "holdout"
        && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: full.items[0].id } })).status === "live", full.res?.blueprint);
  }

  // §7 the race
  console.log("§7 a placement that loses its compare-and-set to his move leaves his pinned day (TQ-1)");
  {
    const k = await world("kai");
    await k.unit("Varianz");
    const mock = await prisma.conceptMock.create({ data: { userId: k.userId, ...MOD, examId: k.exam.id, plannedDay: date(E - 6), status: "planned", durationMin: 10 } });
    let moved: unknown = null;
    race = async () => { moved = await moveMock(k.userId, mock.id, isoOfDay(E - 9), at(T, 9)); };
    const res = await placeUserMocks(k.userId, at(T, 10));
    const m = await only(k.userId);
    check("his move wins: E−9 pinned stands, placement re-reads and leaves it (no write of its E−7)", race === null && !!moved && !("ok" in (moved as object))
      && dd(m.plannedDay) === E - 9 && m.pinned && res.placed === 0, [res, dd(m.plannedDay), m.pinned]);
    await placeUserMocks(k.userId, at(T, 11));
    check("…and the next placement keeps his pin", dd((await only(k.userId)).plannedDay) === E - 9 && (await only(k.userId)).pinned);
    const l = await world("lou");
    await l.unit("Varianz");
    const free = await prisma.conceptMock.create({ data: { userId: l.userId, ...MOD, examId: l.exam.id, plannedDay: date(E - 6), status: "planned", durationMin: 10 } });
    const plain = await placeUserMocks(l.userId, at(T, 10));
    check("counter-case: without his move, placement takes E−7 for the unpinned mock", plain.placed === 1
      && dd((await prisma.conceptMock.findUniqueOrThrow({ where: { id: free.id } })).plannedDay) === E - 7, plain);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
