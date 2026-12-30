// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — a Probeklausur's score when a question does not count (`npm run test:conceptmock`, bug
 * sweep #42): a throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call, no drain; every instant
 * passed in; statistics only (root rule 12). A submitted 60-minute sitting of four right single choices (22 points each)
 * and a 12-point case on the Kern „Standardfehler“; the case's fate decides:
 *   - the deep grader's PROBLEM voided his answer („Diese Frage war fehlerhaft — zählt nicht“), or he reported it during
 *     the sitting („Melden & überspringen“, no answer) → 100 of 100, no „case“ line, no weak spot — the score
 *     renormalised over the rest (`concept-mock-submit.ts › scoreSitting`, `› answersOf` dropped);
 *   - counter-cases: left unanswered and unreported, or reported only the next day → 88, case 0 %, weak „Standardfehler“;
 *     a superseded void answer beside his counted one → the counted one scores.
 */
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

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-11-test-"));
  const dbUrl = `file:${path.join(dir, "mock11.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptmock (tests/test-concept-mock-11.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { mockResultView, settleMocks } = await import("../src/lib/concepts/concept-mock-submit");
  const { mockKey } = await import("../src/lib/concepts/concept-mocks");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

  const T = dayOfIso("2026-11-02"); // a Monday in the lecture period
  const SUBJ = "Statistik II";
  const MOD = { semester: 3, subjectMain: SUBJ, moduleCode: "M5" };
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  let seq = 0;
  type Sat = { userId: string; caseId: string; rundeId: string; mockId: string };

  /** His submitted sitting (09:00–10:00, exam on T + 21): four right single choices and the case, whose fate `fate`
   *  writes; then the deck's heal (`settleMocks`) and his read of the result (`mockResultView`). */
  async function sitting(tag: string, fate: (x: Sat) => Promise<unknown>) {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team" } });
    const exam = await prisma.exam.create({ data: { userId, semester: MOD.semester, subjectMain: SUBJ, label: "Klausur", date: berlinDateOfDay(T + 21) } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Streuungsmaße", lane: "team", createdAt: at(T - 20) } });
    /** A concept with one T1 fact and the memory row of `unitKind` (its fact, or its core); its item in `format`. */
    const unit = async (name: string, unitKind: "fact" | "core", format: "sc" | "case") => {
      const c = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory",
        kern: unitKind === "core" } });
      const f = await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type: "definition",
        facet: "definition", tier: "T1", subject: name, value: `${name} (Wert)`, text: `${name}: Definition`, anchor: `${name} ist definiert`, page: 2, status: "verified", verifiedBy: "flash" } });
      const unitId = unitKind === "core" ? c.id : f.id;
      await prisma.conceptMemory.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, ...MOD, unitKind, unitId, tier: "T1", phase: "review", stability: 10, reps: 3,
        lastReviewAt: at(T - 3), ladderDueDate: berlinDateOfDay(T + 9), nextReviewDate: berlinDateOfDay(T + 9) } });
      const item = await prisma.conceptItem.create({ data: { userId, ...MOD, lectureId: lecture.id, conceptId: c.id, family: format === "sc" ? "single_choice" : "deep", lane: "format",
        text: format === "sc" ? `Welches Maß beschreibt ${name}?` : "Fall: Zwei Teams schätzen denselben Mittelwert mit 20 und mit 200 Personen.", secret: "{}",
        targets: js({ primary: { kind: unitKind, id: unitId } }), dedupeKey: `k${++seq}`, status: "holdout", holdout: true, examFormat: format } });
      return { c, unitId, item };
    };
    const scs = [];
    for (const name of ["Spannweite", "Varianz", "Median", "Modus"]) scs.push(await unit(name, "fact", "sc"));
    const se = await unit("Standardfehler", "core", "case");
    const slots = [...scs.map((u) => ({ format: "sc", points: 22, unitKind: "fact", unitId: u.unitId, itemId: u.item.id, fresh: false })),
      { format: "case", points: 12, unitKind: "core", unitId: se.unitId, itemId: se.item.id, fresh: false }];
    const mock = await prisma.conceptMock.create({ data: { userId, ...MOD, examId: exam.id, plannedDay: berlinDateOfDay(T), status: "submitted", durationMin: 60, predictedScore: 80,
      startedAt: at(T, 9), submittedAt: at(T, 10), blueprint: js({ durationMin: 60, slots }), itemIds: js(slots.map((s) => s.itemId)) } });
    const runde = await prisma.conceptRunde.create({ data: { userId, key: mockKey(mock.id), semester: MOD.semester, subjectMain: SUBJ, studyDay: T, mode: "mock", status: "submitted",
      mockId: mock.id, startedAt: at(T, 9), endedAt: at(T, 10) } });
    for (const [i, u] of scs.entries()) {
      await prisma.conceptAttempt.create({ data: { userId, itemId: u.item.id, clientAttemptId: `${tag}-sc${i}`, studyDay: T, rundeId: runde.id, mockId: mock.id, mode: "mock",
        status: "graded", grader: "code", verdict: "correct", submittedAt: at(T, 9 + i / 10), gradedAt: at(T, 10), signalSentAt: at(T, 10) } });
    }
    await fate({ userId, caseId: se.item.id, rundeId: runde.id, mockId: mock.id });
    const settled = await settleMocks(userId, at(T, 12));
    const row = await prisma.conceptMock.findUniqueOrThrow({ where: { id: mock.id } });
    return { settled: settled.settled, status: row.status, stored: row.score, view: await mockResultView(userId, runde.id, at(T, 13)), se: se.c.id };
  }
  type Res = Awaited<ReturnType<typeof sitting>>;
  /** His case answer `n` in the sitting, `status` as given (a deep grade, or void). */
  const caseAnswer = (x: Sat, n: number, status: string, more: Record<string, unknown> = {}) => prisma.conceptAttempt.create({ data: { userId: x.userId, itemId: x.caseId,
    clientAttemptId: `${x.rundeId}-case${n}`, studyDay: T, rundeId: x.rundeId, mockId: x.mockId, mode: "mock", status, submittedAt: at(T, 9.5 + n / 10), ...more } });
  /** „Frage melden“ on the case at `createdAt`, as `concept-attempts.ts › reportItem` leaves it: the item reported, a flag. */
  const report = async (x: Sat, createdAt: Date) => {
    await prisma.conceptItem.update({ where: { id: x.caseId }, data: { status: "reported", reportCount: { increment: 1 } } });
    await prisma.conceptItemFlag.create({ data: { userId: x.userId, itemId: x.caseId, kind: "report", reason: "wrong_key", createdAt } });
  };
  const clean = (r: Res) => r.settled === 1 && r.status === "graded" && r.stored === 100 && !!r.view && !r.view.provisional && r.view.score === 100
    && js(r.view.byFormat) === js([{ format: "sc", pct: 100 }]) && js(r.view.weak) === js([]);
  const missed = (r: Res) => r.stored === 88 && r.view?.score === 88 && js(r.view.byFormat) === js([{ format: "sc", pct: 100 }, { format: "case", pct: 0 }])
    && js(r.view.weak) === js([{ conceptId: r.se, name: "Standardfehler" }]);

  console.log("a question the app declared not to count costs no points, no format line and no weak spot (bug sweep #42)");
  const problem = await sitting("mia", async (x) => {
    await caseAnswer(x, 0, "void", { problem: true, problemNote: "Die Musterlösung widerspricht der Folie.", gradedAt: at(T, 11) });
    await prisma.conceptItem.update({ where: { id: x.caseId }, data: { status: "retired" } });
  });
  check("the deep grader's PROBLEM voided his case answer: settled 100 of 100 (not 88), no „case“ line, no weak spot", clean(problem), problem);
  const skipped = await sitting("nora", (x) => report(x, at(T, 9.4)));
  check("„Melden & überspringen“ on the case before any answer (its flag at 09:24): 100 of 100, no „case“ line, no weak spot", clean(skipped), skipped);

  const blank = await sitting("otto", async () => {});
  check("counter-case: the case left unanswered, nothing reported — 88, case 0 %, „Standardfehler“ a weak spot", missed(blank), blank);
  const later = await sitting("paul", (x) => report(x, at(T + 1, 10)));
  check("counter-case: the item reported only the next day (after the sitting) — still 88, case 0 %, weak „Standardfehler“", missed(later), later);
  const revised = await sitting("rosa", async (x) => {
    await caseAnswer(x, 0, "void", { gradedAt: at(T, 11) });   // superseded by his second answer
    await caseAnswer(x, 1, "graded", { grader: "deep", verdict: "fail", mastery: 25, gradedAt: at(T, 11), signalSentAt: at(T, 11) });
  });
  check("counter-case: a superseded (void) case answer beside his counted one — the case counts: 88 + 12 × ¼ = 91, case 25 %, weak „Standardfehler“",
    revised.stored === 91 && revised.view?.score === 91 && js(revised.view.byFormat) === js([{ format: "sc", pct: 100 }, { format: "case", pct: 25 }])
    && js(revised.view.weak) === js([{ conceptId: revised.se, name: "Standardfehler" }]), revised);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
