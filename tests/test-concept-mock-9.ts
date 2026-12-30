// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — the sitting's seal, the late settle and the holdout echo: review fixes, run with
 * `npm run test:conceptmock`. A throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call (the holdout
 * reply written inline); statistics only (root rule 12). Each pin with its counter-case:
 *   §1 a right and a wrong answer to the same single choice, statement and reverse cue give sealed attempt views and Runde
 *      views identical but for their ids — no concept, grader, grade time or model, nothing pending, the queue frozen, no
 *      summary — and every tap on them (override, appeal, regrade, seen) answers alike; the submit unseals them: the regrade
 *      tap then tells a pending answer from a graded one, and regrades one whose grade failed (SEC12-01, its round-2 fix);
 *      a tap that failed before its enqueue leaves the answer `pending` under its ended task: the heal sets it back to
 *      `ungraded`, so the button returns, and regrades nothing on its own (`concept-mock-submit.ts › settleMocks`);
 *   §2 a sitting started at 03:30 is still his at 04:05 (its countdown not over by an hour), submitted by the heal once it
 *      is (P12-COR-03);
 *   §3 a holdout draft echoing a practice cue older than the prompt's 30 bank items is retired; a retired cue is no bank
 *      item (P12-SPEC-01); `bankEcho` at exactly 0.5 and just below (TQ-6); a list slot with one askable member is skipped,
 *      one with four is asked (TQ-7).
 */
// SECTIONS (grep "  // §"): §1 the seal · §2 the late settle · §3 the echo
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
const SUBJ = "Statistik I";

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-9-test-"));
  const dbUrl = `file:${path.join(dir, "mock9.db")}`;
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
  console.log("\nconceptmock (tests/test-concept-mock-9.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { startMock } = await import("../src/lib/concepts/concept-mock-store");
  const { settleMocks, submitMock, SETTLE_GRACE_MS } = await import("../src/lib/concepts/concept-mock-submit");
  const { markSeen, overrideAttempt, recordAttempt, regradeAttempt, requestAppeal } = await import("../src/lib/concepts/concept-attempts");
  const { readAttemptViews } = await import("../src/lib/concepts/concept-attempt-views");
  const { optionOrder, letterOf } = await import("../src/lib/concepts/concept-item-views");
  const { berlinDateOfDay, studyDayNumber } = await import("../src/lib/concepts/concept-days");
  type Req = import("../src/lib/concepts/study-views").AttemptRequest;
  type View = import("../src/lib/concepts/study-views").RundeView;

  const NOW = new Date("2026-11-10T09:00:00Z"); // Tuesday 10:00 Berlin
  const TODAY = studyDayNumber(NOW), E = TODAY + 6;
  let seq = 0;
  /** An account, its exam and lecture, three holdout items in a ready mock: a TRUE statement, a single choice, a reverse cue. */
  const world = async (tag: string) => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team" } });
    const exam = await prisma.exam.create({ data: { userId, semester: 1, subjectMain: SUBJ, date: berlinDateOfDay(E) } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, semester: 1, subjectMain: SUBJ, title: "Streuung", lane: "team", moduleCode: "M7",
      createdAt: berlinDateOfDay(TODAY - 20) } });
    const base = { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", lectureId: lecture.id };
    const slots: { format: string; points: number; unitKind: string; unitId: string; itemId: string; fresh: boolean }[] = [];
    const add = async (name: string, family: string, format: string, secret: (factId: string) => object) => {
      const c = await prisma.concept.create({ data: { ...base, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory" } });
      const f = await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, moduleCode: "M7", handle: `F${++seq}`, type: "definition", facet: "definition",
        tier: "T1", subject: name, value: `${name} (Wert)`, text: `${name}: Definition`, anchor: name, page: 2, status: "verified", verifiedBy: "pro" } });
      await prisma.conceptMemory.create({ data: { ...base, conceptId: c.id, unitKind: "fact", unitId: f.id, tier: "T1", phase: "review", stability: 6, reps: 3,
        lastReviewAt: berlinDateOfDay(TODAY - 6), ladderDueDate: berlinDateOfDay(TODAY + 4), nextReviewDate: berlinDateOfDay(TODAY + 4) } });
      const item = await prisma.conceptItem.create({ data: { ...base, conceptId: c.id, family, lane: "breadth", text: `Frage zu ${name}`, secret: js(secret(f.id)),
        targets: js({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }), dedupeKey: `k${++seq}`, status: "holdout", holdout: true,
        examFormat: format } });
      slots.push({ format, points: 100 / 3, unitKind: "fact", unitId: f.id, itemId: item.id, fresh: false });
      return item;
    };
    // the statement first: a right answer waits for its reason's grade, and a pending item at the queue's head would skip forward
    const st = await add("Median", "statement", "statement", (f) => ({ family: "statement", verdict: "true", factId: f, mutation: null, correction: { text: "Median", factIds: [f] },
      elements: [{ id: "E1", text: "Median", factIds: [f], core: true, kind: "fact" }] }));
    const sc = await add("Spannweite", "single_choice", "sc", (f) => ({ family: "single_choice", factId: f, options: [
      { text: "Spannweite", correct: true, source: "fact", candidateId: null, factIds: [f], mutation: null, whyWrong: null },
      { text: "Quartilsabstand", correct: false, source: "mutation", candidateId: "m1", factIds: [f], mutation: "term_swap", whyWrong: null }] }));
    const rc = await add("Mittlere absolute Abweichung", "reverse_cue", "open_short", (f) => ({ family: "reverse_cue", key: { label: "Mittlere absolute Abweichung", ownerId: f, slotType: "term",
      accept: [{ form: "Mittlere absolute Abweichung", origin: "key" }], pending: [] } }));
    const mock = await prisma.conceptMock.create({ data: { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", examId: exam.id, plannedDay: berlinDateOfDay(TODAY), status: "ready",
      durationMin: 6, blueprint: js({ durationMin: 6, slots }) } });
    return { userId, mock, sc, st, rc };
  };
  const req = (itemId: string, x: Partial<Req>): Req => ({ itemId, clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 30_000, ...x });
  const letter = (itemId: string, correct: boolean) => letterOf(correct ? 0 : 1, optionOrder(itemId, 1, 2)) ?? "-";
  /** The JSON of `v` with every id of `ids` replaced by its name: two worlds' views compared but for their ids. */
  const norm = (v: unknown, ids: Record<string, string>) => Object.entries(ids).reduce((s, [id, name]) => s.split(id).join(name), js(v));

  // §1 the seal
  console.log("§1 a right and a wrong answer give the same sealed views (SEC12-01)");
  {
    const R = await world("right"), W = await world("wrong");
    const sitting = async (w: Awaited<ReturnType<typeof world>>, right: boolean) => {
      const start = await startMock(w.userId, w.mock.id, 60, NOW) as View;
      const at = (m: number) => new Date(NOW.getTime() + m * 60_000);
      const answers = [];
      for (const [i, r] of [req(w.sc.id, { choice: letter(w.sc.id, right) }), req(w.st.id, { verdict: right, reason: "Er teilt die geordnete Reihe in zwei Hälften." }),
        req(w.rc.id, { text: right ? "Mittlere absolute Abweichung" : "Standardabweichung" })].entries()) {
        const res = await recordAttempt(w.userId, start.id, r, at(i + 1));
        if (!("ok" in res) || !res.ok) throw new Error(`answer refused: ${js(res)}`);
        answers.push(res.response);
      }
      const view = await startMock(w.userId, w.mock.id, 60, at(5)) as View; // a running mock answers its Runde
      const ids = { [w.userId]: "U", [w.mock.id]: "M", [start.id]: "R", [w.sc.id]: "I1", [w.st.id]: "I2", [w.rc.id]: "I3",
        ...Object.fromEntries(answers.map((a, i) => [a.attempt.id, `A${i + 1}`])) };
      return { start, answers, view, ids, rows: await prisma.conceptAttempt.findMany({ where: { userId: w.userId }, orderBy: { submittedAt: "asc" } }) };
    };
    const [r, w] = [await sitting(R, true), await sitting(W, false)];
    check("the answers are graded differently underneath (the precondition): a status, grader or verdict differs per world",
      js(r.rows.map((a) => [a.status, a.grader, a.verdict])) !== js(w.rows.map((a) => [a.status, a.grader, a.verdict])), [r.rows.map((a) => [a.status, a.grader, a.verdict]), w.rows.map((a) => [a.status, a.grader, a.verdict])]);
    ["single choice", "statement", "reverse cue"].forEach((fam, i) => check(`${fam}: the attempt responses are identical but for the ids (state sealed, counts none)`,
      norm(r.answers[i], r.ids) === norm(w.answers[i], w.ids) && r.answers[i].attempt.state === "sealed" && r.answers[i].attempt.countsAs === "none",
      [norm(r.answers[i], r.ids), norm(w.answers[i], w.ids)]));
    const all = [...r.view.attempts, ...w.view.attempts];
    check("…no concept, no grade time, no model, no appeal; the grader read from the family (code, micro, micro)", all.every((a) => a.label.concept === null && a.gradedAt === null
      && !("servedModel" in a) && a.appeal === null && !a.appealAllowed && !a.regradable) && js(r.view.attempts.map((a) => a.gradedBy)) === js(["code", "micro", "micro"]), all.map((a) => [a.gradedBy, a.label.concept, a.gradedAt]));
    // the frozen item views shuffle a single choice's options by its item id: compared apart from the answers' fields
    const runde = (x: typeof r) => norm({ ...x.view, items: x.view.items.map((i) => [i.id, i.family, i.text]) }, x.ids);
    check("the Runde views are identical but for the ids: nothing pending, the queue as frozen, no summary", runde(r) === runde(w)
      && r.view.pending === 0 && js(r.view.queue) === js([R.st.id, R.sc.id, R.rc.id]) && r.view.summary === null && !r.view.gradingDelayed, [runde(r), runde(w)]);
    const reread = await readAttemptViews(W.userId, w.answers.map((a) => a.attempt.id), NOW);
    check("…and so is GET /api/concepts/attempts (the same seal)", reread.every((a) => a.state === "sealed" && a.label.concept === null && a.gradedAt === null), reread.map((a) => a.state));
    // POST /api/concepts/attempts/[id]: „erneut bewerten“ once answered 200 for a pending answer and 409 for a code-graded one, so he
    // could tell them apart before „Abgeben“ (SEC12-01, round 2)
    const taps = async (x: typeof r, userId: string) => {
      const out: string[] = [];
      for (const { attempt: { id } } of x.answers) {
        out.push(...[await overrideAttempt(userId, id, NOW), await requestAppeal(userId, id, "Die Begründung nennt die Definition.", NOW), await regradeAttempt(userId, id, NOW),
          await markSeen(userId, id, NOW)].map((res) => norm(res, x.ids)));
      }
      return out;
    };
    const [tr, tw] = [await taps(r, R.userId), await taps(w, W.userId)];
    const refused = (tap: string) => js({ ok: false, status: 409, error: tap });
    check("every tap on a sealed answer answers alike in both worlds: override, appeal, regrade 409 (the statement and the reverse cue too), seen the sealed view",
      tr.length === 12 && js(tr) === js(tw) && [0, 1, 2].every((i) => tr[4 * i] === refused("override") && tr[4 * i + 1] === refused("appeal") && tr[4 * i + 2] === refused("regrade"))
        && JSON.parse(tr[3]).attempt.state === "sealed", [tr, tw]);
    const later = new Date(NOW.getTime() + 10 * 60_000);
    const sub = await submitMock(W.userId, w.start.id, later);
    const after = "ok" in sub && sub.ok ? sub.view.attempts : [];
    check("counter-case: the submit unseals — the wrong single choice graded by code, its concept named", after.length === 3 && after[0].state === "graded" && after[0].gradedBy === "code"
      && after[0].label.concept === "Spannweite" && after[0].countsAs === "miss", after.map((a) => [a.state, a.gradedBy, a.label.concept]));
    await submitMock(R.userId, r.start.id, later);
    const [rSt, wSt] = [r.answers[1].attempt.id, w.answers[1].attempt.id];
    const [rr, wr, wc] = [await regradeAttempt(R.userId, rSt, later), await regradeAttempt(W.userId, wSt, later), await regradeAttempt(W.userId, w.answers[0].attempt.id, later)];
    check("…and the regrade tap answers as for practice: a statement with a reason waits for the AI, right tap or wrong (200, pending, nothing enqueued); a code-graded choice 409",
      rr.ok && rr.attempt.state === "pending" && !rr.enqueued && wr.ok && wr.attempt.state === "pending" && !wc.ok && wc.status === 409, [rr.ok ? rr.attempt.state : rr, wr.ok ? wr.attempt.state : wr]);
    await prisma.conceptAttempt.update({ where: { id: rSt }, data: { status: "ungraded" } }); // its grade failed
    const again = await regradeAttempt(R.userId, rSt, later);
    check("…an answer whose grade failed is regraded: pending again, its regrade task enqueued", again.ok && again.enqueued && again.attempt.state === "pending",
      again.ok ? again.attempt.state : again);

    // a tap that failed between the flip and its enqueue (a Turso blip): the toast says „Nicht gesendet“, the row is `pending`
    // under its old, ended grade task, and no repair took it (`settleMocks` and `sittingSteps` repair `pending` without a task)
    const stuck = () => prisma.conceptAttempt.findUniqueOrThrow({ where: { id: wSt } });
    const tasksOf = (id: string) => prisma.conceptTask.findMany({ where: { key: { startsWith: `gr:${id}` } }, select: { key: true, status: true } });
    await prisma.conceptTask.updateMany({ where: { key: { startsWith: `gr:${wSt}` } }, data: { status: "failed" } });
    await prisma.conceptAttempt.update({ where: { id: wSt }, data: { status: "ungraded" } }); // its grade failed
    const tasks = prisma.conceptTask as unknown as { create: (args: unknown) => Promise<unknown> };
    const create = tasks.create;
    tasks.create = async () => { throw Object.assign(new Error("SQLITE_BUSY: database is locked"), { name: "DriverAdapterError" }); };
    const failed = await regradeAttempt(W.userId, wSt, later).then(() => null, (err: unknown) => err);
    tasks.create = create;
    const [failedRow, failedTasks] = [await stuck(), await tasksOf(wSt)];
    check("a regrade tap that fails before its enqueue throws (the route's 500), and leaves the answer pending under its ended task",
      failed instanceof Error && failedRow.status === "pending" && failedRow.gradeTaskId !== null && failedTasks.every((t) => t.status === "failed"), [String(failed), failedRow.status, failedTasks]);
    const retap = await regradeAttempt(W.userId, wSt, later);
    check("…his re-tap enqueues nothing for a mock's answer", retap.ok && !retap.enqueued && retap.attempt.state === "pending", retap.ok ? retap.attempt.state : retap);
    await settleMocks(W.userId, later);
    const [healedRow, healedTasks, [healedView]] = [await stuck(), await tasksOf(wSt), await readAttemptViews(W.userId, [wSt], later)];
    check("the deck's heal sets it back to ungraded: the result's „erneut bewerten“ returns (before: pending for good, no button, „vorläufig“ for good) — and nothing regrades on its own",
      healedRow.status === "ungraded" && healedView.state === "ungraded" && healedView.regradable && healedTasks.length === failedTasks.length && healedTasks.every((t) => t.status === "failed"), [healedRow.status, healedView.state, healedTasks]);
    const tapped = await regradeAttempt(W.userId, wSt, later);
    const openTask = (await tasksOf(wSt)).find((t) => t.status !== "failed");
    check("…the next tap grades it", tapped.ok && tapped.enqueued && tapped.attempt.state === "pending" && openTask?.key === `gr:${wSt}:g1`, [tapped.ok ? tapped.attempt.state : tapped, openTask]);
    await settleMocks(W.userId, later);
    await settleMocks(R.userId, later);
    check("counter-case: an answer whose grade task is open keeps pending through the heal, its own sitting's and the other's", (await stuck()).status === "pending"
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: rSt } })).status === "pending", [(await stuck()).status]);
  }

  // §2 the late settle
  console.log("§2 a sitting started at 03:30 is still his after 04:00 (P12-COR-03)");
  {
    const N = await world("night");
    const berlin = (day: number, h: number, m = 0) => new Date(berlinDateOfDay(day).getTime() + (h * 60 + m) * 60_000);
    const D = TODAY + 1;
    const start = await startMock(N.userId, N.mock.id, 55, berlin(D, 3, 30)) as View;
    const runde = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: start.id } });
    check("started at 03:30: the study day before, the countdown ends 03:36", runde.studyDay === D - 1 && runde.endsAt?.getTime() === berlin(D, 3, 36).getTime(), [runde.studyDay, runde.endsAt]);
    const early = await settleMocks(N.userId, berlin(D, 4, 5));
    const still = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: start.id } });
    const late = await recordAttempt(N.userId, start.id, req(N.sc.id, { choice: letter(N.sc.id, true) }), berlin(D, 4, 10));
    check("at 04:05 (the study day turned, the countdown over by less than an hour): not submitted — his answer at 04:10 counts", early.submitted === 0 && still.status === "open"
      && (await prisma.conceptMock.findUniqueOrThrow({ where: { id: N.mock.id } })).status === "running" && "ok" in late && late.ok, [early, still.status]);
    const over = await settleMocks(N.userId, new Date(berlin(D, 3, 36).getTime() + SETTLE_GRACE_MS + 60_000));
    check("counter-case: an hour past its countdown the heal submits it, the mock leaves running", over.submitted === 1
      && (await prisma.conceptRunde.findUniqueOrThrow({ where: { id: start.id } })).status === "submitted"
      && (await prisma.conceptMock.findUniqueOrThrow({ where: { id: N.mock.id } })).status !== "running", over);
  }

  // §3 the echo
  console.log("§3 the bank echo reads every practice item of the lecture (P12-SPEC-01, TQ-6, TQ-7)");
  {
    const { bankEcho, holdoutReducer } = await import("../src/lib/team/team-exam-reducers");
    const { holdoutIO } = await import("../src/lib/quiz/team-exam-io");
    const { holdoutScope } = await import("../src/lib/quiz/team-exam-reads");
    const { createRun } = await import("../src/lib/concepts/concept-team-runs");
    const Q = await import("../src/lib/concepts/concept-team-queue");
    type Task = import("../src/lib/concepts/concept-team-types").TaskRecord<never>;
    type Outcome = import("../src/lib/concepts/concept-team-types").ReduceOutcome;
    const NOW3 = new Date("2027-01-20T20:00:00Z");
    const MOD = { semester: 1, subjectMain: SUBJ, moduleCode: "M2" };
    const PRACTICE = "Wie heißt die Differenz zwischen dem größten und dem kleinsten Wert einer Verteilung?";
    const DRAFT = "Wie heißt die Differenz zwischen dem größten und dem kleinsten Wert einer Messreihe?";
    /** A lecture with „Spannweite“, its practice reverse cue — the oldest of 32 practice items, or retired — and a ready mock asking it. */
    const echoWorld = async (tag: string, practiceStatus: string) => {
      const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
      await prisma.appConfig.create({ data: { userId, conceptEngine: "team", language: "german" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Streuungsmaße", summary: "Streuungsmaße.", lane: "team", buildState: "ready" } });
      const source = await prisma.conceptSource.create({ data: { userId, uploadId: `up-${tag}`, ordinal: 0, name: "vl3.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 4,
        semester: 1, subjectMain: SUBJ, sha256: `s-${tag}` } });
      await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId, page: 3, title: "Streuungsmaße", text: "Streuungsmaße\nDie Spannweite ist die Differenz zwischen Maximum und Minimum.", words: 12 } });
      const c = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: "K1", name: "Spannweite", rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built" } });
      const f = await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, moduleCode: MOD.moduleCode, sourceId: source.id, handle: "F1", type: "definition",
        facet: "definition", tier: "T1", subject: "Spannweite", relation: "ist", value: "die Differenz zwischen Maximum und Minimum", keySlot: "subject",
        text: "Spannweite ist die Differenz zwischen Maximum und Minimum", anchor: "Die Spannweite ist die Differenz zwischen Maximum und Minimum.", page: 3, match: "exact", status: "verified", verifiedBy: "flash" } });
      const item = (n: number, text: string, status = "live") => prisma.conceptItem.create({ data: { userId, ...MOD, lectureId: lecture.id, conceptId: c.id, family: "reverse_cue", lane: "breadth",
        text, secret: "{}", status, dedupeKey: `q:${tag}:${n}`, authorRole: "author_quick", createdAt: new Date(NOW3.getTime() - (40 - n) * 3_600_000),
        targets: js({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }) } });
      await item(0, PRACTICE, practiceStatus);
      for (let n = 1; n <= 31; n++) await item(n, `Welcher Kennwert gehört zu Aufgabe ${n} des Übungsblatts?`);
      const blueprint = { durationMin: 4, slots: [{ format: "open_short", points: 100, unitKind: "fact", unitId: f.id, itemId: null, fresh: true }] };
      const mock = await prisma.conceptMock.create({ data: { userId, ...MOD, examId: `E-${tag}`, plannedDay: new Date("2027-02-01T11:00:00Z"), status: "ready", durationMin: 4,
        blueprint: js(blueprint) } });
      const runRec = (await createRun({ userId, kind: "mock", periodKey: `mock:${mock.id}` }, [], NOW3)).run;
      const input = { mockId: mock.id, slotIds: [`fact:${f.id}`], factIds: [f.id] };
      const task = (await Q.readTask((await prisma.conceptTask.create({ data: { runId: runRec.id, userId, key: `ho:${mock.id}`, role: "author_holdout", priorityClass: 3, input: js(input) } })).id))! as unknown as Task;
      const call = await (holdoutIO as unknown as { compose: (c: unknown, t: unknown) => Promise<import("../src/lib/concepts/concept-team-types").ComposedCall> }).compose({ userId, language: "german",
        now: NOW3, run: runRec, pdf: async () => Buffer.alloc(0), pageTexts: async () => new Map(), formatReminder: false, onlyKeys: null, coalesced: null }, task);
      await prisma.conceptTask.update({ where: { id: task.id }, data: { keyMap: js(call.keyMap ?? {}) } });
      const prompt = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
      const reply = ["===ITEM_START===", "SLOT: H1", "FAMILY: reverse", `TEXT: ${DRAFT}`, "ALT: -", "KEY_ALT: -", "===ITEM_END==="].join("\n");
      const out = await holdoutReducer.reduce({ userId, language: "german", now: NOW3, run: runRec, served: null, taskId: task.id, warn: () => {} } as never, task as never,
        holdoutIO.parse(reply, task as never).value) as Outcome;
      const draft = await prisma.conceptItem.findFirst({ where: { userId, dedupeKey: `ho:${mock.id}:fact:${f.id}` } });
      return { prompt, out, draft };
    };
    const old = await echoWorld("echo-old", "live");
    check("the precondition: the prompt's bank shows the 30 newest items, not the old practice cue", !old.prompt.includes(PRACTICE) && old.prompt.includes("Aufgabe 31 des Übungsblatts"));
    check("a draft echoing that older practice cue: retired, its reason bank_echo quoting it", old.draft?.status === "retired" && /^bank_echo: 0\.\d\d „/.test(old.draft.rejectReason ?? "")
      && (old.draft.rejectReason ?? "").includes(PRACTICE.slice(0, 40)) && old.out.commits?.rejected === 1, [old.draft?.status, old.draft?.rejectReason]);
    const gone = await echoWorld("echo-retired", "retired");
    check("counter-case: the same draft against a RETIRED practice cue passes the code check (verifying, to the blind check)", gone.draft?.status === "verifying" && !gone.draft.rejectReason
      && gone.out.commits?.verifying === 1, [gone.draft?.status, gone.draft?.rejectReason]);

    const stem = (text: string) => [{ id: "B", text, factIds: [] }];
    const at = bankEcho("Die Varianz misst die Streuung", stem("Die Varianz misst die Lage"));
    const below = bankEcho("Die Varianz misst die Streuung", stem("Die Varianz misst die Lage gut"));
    check("bankEcho at exactly 0.5 (2 of 4 distinct trigrams) rejects; just below (0.4) does not (TQ-6)", js(at) === js(["bank_echo: 0.50 „Die Varianz misst die Lage“"]) && below.length === 0, [at, below]);

    const F = await import("./team-items-fixtures");
    const { reads: itemReads, SCALES, THIN, concept } = F;
    const setSlot = (id: string) => ({ format: "open_short" as const, points: 100, unitKind: "set" as const, unitId: id, itemId: null, fresh: true });
    const listScope = async (list: typeof SCALES) => holdoutScope({
      ...itemReads, sets: async (_u, ids) => [list].filter((s) => ids.includes(s.id)), concepts: async (_u, ids) => [concept("C-sk", "Skalenniveaus")].filter((c) => ids.includes(c.id)),
      lectureRows: async () => [], cards: async () => new Map(), history: async () => new Map(), rejections: async () => new Map(), attempts: async () => [],
      mock: async (_u, id) => ({ id, semester: 1, subjectMain: "M2 Statistik I", moduleCode: "M2", examId: "E-1", status: "ready", blueprint: { durationMin: 4, slots: [setSlot(list.id)] } }),
      bank: async () => new Map(), echoBank: async () => new Map(), verdicts: async () => new Map(),
    }, "u1", { mockId: "M-1", slotIds: [`set:${list.id}`], factIds: [] });
    const thin = await listScope(THIN), full = await listScope(SCALES);
    check("a list slot whose list has one askable member: skipped with its warning, no slot (TQ-7)", thin.slots.length === 0
      && thin.warnings.some((w) => w === `H1: list ${THIN.id} has fewer than 2 askable members`), thin.warnings);
    check("counter-case: four askable members — asked as a list cue", full.slots.length === 1 && full.slots[0].family === "set" && full.slots[0].ref === "S1", full.slots);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
