// @suite conceptattempts
// Konzept-Lernen team engine — items that leave `live` while an open Runde still queues them (bug sweep #34).
/*
 * DB-backed like tests/test-concept-attempts.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every instant
 * passed in; statistics fixtures (root rule 12). Before: the Runde's frozen queue kept serving and grading them.
 *   §1 `concept-attempts.ts › reportItem` („Folie sagt etwas anderes“, `concept-attempt-finish.ts › suspendDisputed`): the other
 *      items of the disputed fact leave the open Runde (`concept-runde-queue.ts › dropFromOpenRunden`) and an answer to one is
 *      refused; one whose answer was already with the grader is not put back when its miss lands (`concept-attempt-grade.ts › moveFor`).
 *      The reported item itself leaves every open study Runde that queues it, not only the one it was reported in.
 *   §2 `src/lib/team/team-resolve-facts.ts › fixWrongFacts` (an accepted card-fix Einspruch, a re-check that drops the fact): the
 *      requeued quick item that went stale leaves the Runde, his appealed answer kept; a pending answer keyed on the dropped fact is
 *      voided and its grade task cancelled; a Probeklausur's sealed one is not, and goes to grading at its submit. A mock's
 *      sitting keeps its questions.
 *   §3 a chain dropped mid-way: its step answers wait for a last step that cannot come, so the Runde's end and abandonment leave
 *      them `ungraded` and regradable (`concept-runde-queue.ts › closeUnfinishedChains`), as for a chain still queued.
 *   §4 a deep answer's grade landing after its item left `live`: graded, but no RETRY on the dropped or disputed fact
 *      (`src/lib/team/team-grade-reducers.ts › deepGrader`); a live item's fail still brings its RETRY.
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

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-attempts-midrunde-test-"));
  const dbUrl = `file:${path.join(dir, "attempts.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const att = await import("../src/lib/concepts/concept-attempts");
    const rs = await import("../src/lib/concepts/concept-runde-store");
    const { readTask } = await import("../src/lib/concepts/concept-team-queue");
    const { readRun } = await import("../src/lib/concepts/concept-team-runs");
    const { deepIO } = await import("../src/lib/grading/team-grade-io");
    const { deepReducer } = await import("../src/lib/team/team-grade-reducers");
    const { fixWrongFacts } = await import("../src/lib/team/team-resolve-facts");
    const { submitMock } = await import("../src/lib/concepts/concept-mock-submit");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    type Req = import("../src/lib/concepts/study-views").AttemptRequest;
    type Ctx = import("../src/lib/concepts/concept-team-types").ReduceContext;

    const NOW = new Date("2026-10-14T08:00:00Z"); // Wednesday 10:00 Berlin, term
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const at = (sec: number) => new Date(NOW.getTime() + sec * 1000);
    const userId = (await prisma.user.create({ data: { email: "midrunde-34@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptEngine: "team" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-m", ...MOD, title: "Lagemaße", lane: "team", discipline: "statistics", createdAt: at(-900_000) } });
    let seq = 0;
    const concept = (name: string) => prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
    const fact = (conceptId: string, subject: string, value: string) => prisma.conceptFact.create({
      data: { userId, conceptId, lectureId: lecture.id, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject, value,
        keySlot: "subject", text: `${subject}: ${value}`, anchor: `${subject} ist ${value}`, page: 3, status: "verified", verifiedBy: "flash" },
    });
    type Fact = Awaited<ReturnType<typeof fact>>;
    const targets = (f: Fact) => js({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } });
    /** A reverse cue keyed on `f` (a typed answer goes to the micro-grader). */
    const cue = (f: Fact, label: string) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId: f.conceptId, family: "reverse_cue", lane: "breadth", form: "reverse", text: `Wie heißt: ${f.value}?`,
        secret: js({ family: "reverse_cue", key: { label, ownerId: f.id, slotType: "term", accept: [{ form: label, origin: "key" }], pending: [] } }), targets: targets(f), dedupeKey: `k${++seq}`, status: "live" },
    });
    /** A statement whose secret cites `f` (a tap without a reason is graded by code at once). */
    const statement = (f: Fact) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId: f.conceptId, family: "statement", lane: "breadth", form: "statement", text: `${f.subject} ist ${f.value}.`, targets: targets(f), dedupeKey: `k${++seq}`, status: "live",
        secret: js({ family: "statement", verdict: "true", factId: f.id, mutation: null, correction: { text: f.text, factIds: [f.id] }, elements: [{ id: "E1", text: f.text, factIds: [f.id], core: true, kind: "fact" }] }) },
    });
    const runde = (key: string, items: { id: string; factId: string }[], mode = "study") => prisma.conceptRunde.create({
      data: { userId, key, mode, semester: MOD.semester, subjectMain: MOD.subjectMain, studyDay: TODAY, queue: js(items.map((i) => i.id)), startedAt: NOW,
        items: js(items.map((i) => ({ itemId: i.id, unitKind: "fact", unitId: i.factId, planKind: "review", criterion: 1, formKey: "reverse", minutes: 0.5, exp: 0, nonPromoting: false, examFormat: false }))) },
    });
    const req = (itemId: string, x: Partial<Req> = {}): Req => ({ itemId, clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 20_000, ...x });
    const queue = async (id: string) => JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id } })).queue) as string[];
    const status = async (id: string) => (await prisma.conceptItem.findUniqueOrThrow({ where: { id } })).status;
    /** Its micro grade landed as the reducer lands one. */
    const land = async (id: string, verdict: string, t: Date) => {
      await prisma.conceptAttempt.updateMany({ where: { id, status: "pending" }, data: { status: "graded", grader: "micro", verdict, gradedAt: t, version: { increment: 1 } } });
      return att.landGrade(userId, id);
    };
    const ctx = (taskId: string, now: Date) => ({ userId, language: "german", now, run: null, served: null, taskId, warn: () => {} }) as unknown as Ctx;
    const wrongFact = (f: Fact, taskId: string) => ({ factId: f.id, result: false, quote: null, note: "nicht auf der Folie", taskId });

    const lage = await concept("Lagemaße");
    const fMedian = await fact(lage.id, "Median", "der mittlere Wert der geordneten Reihe");
    const fModus = await fact(lage.id, "Modus", "der häufigste Wert");
    const fSpann = await fact(lage.id, "Spannweite", "Maximum minus Minimum");
    const fQuart = await fact(lage.id, "Quartilsabstand", "Q3 minus Q1");
    const fVar = await fact(lage.id, "Varianz", "die mittlere quadrierte Abweichung");

    console.log("§1 „Folie sagt etwas anderes“: the disputed fact's other items leave the open Runde");
    {
      const a = await cue(fMedian, "Median"), b = await statement(fMedian), c = await cue(fModus, "Modus");
      const r = await runde("r1", [{ id: a.id, factId: fMedian.id }, { id: b.id, factId: fMedian.id }, { id: c.id, factId: fModus.id }]);
      const mock = await runde("m1", [{ id: b.id, factId: fMedian.id }], "mock");
      const rep = await att.reportItem(userId, a.id, { reason: "slide_differs" }, at(10));
      check("the reported item and the other item on its fact leave the Runde's queue, the unrelated one stays (before: the statement on the disputed fact came next)",
        rep.ok && js(await queue(r.id)) === js([c.id]) && js(rep.queue) === js([c.id]) && (await status(b.id)) === "suspended", [await queue(r.id), rep.ok && rep.queue]);
      const served = await att.recordAttempt(userId, r.id, req(b.id, { verdict: false }), at(20));
      check("…an answer to it from a stale screen is refused (409 „answered“): nothing stored, nothing signalled against the disputed fact (before: graded by code, a normal review)",
        !served.ok && served.status === 409 && served.error === "answered" && (await prisma.conceptAttempt.count({ where: { userId, itemId: b.id } })) === 0, served);
      check("a mock's sitting keeps its questions (its result leaves out what does not count)", js(await queue(mock.id)) === js([b.id]));

      const a2 = await cue(fSpann, "Spannweite"), b2 = await cue(fSpann, "Spannweite");
      const r2 = await runde("r2", [{ id: b2.id, factId: fSpann.id }, { id: a2.id, factId: fSpann.id }]);
      const typed = await att.recordAttempt(userId, r2.id, req(b2.id, { text: "Streubreite" }), at(30));
      const typedId = typed.ok ? typed.response.attempt.id : "";
      check("an answer with the micro-grader keeps its item queued (its await slot)", typed.ok && typed.response.attempt.state === "pending" && (await queue(r2.id)).includes(b2.id), typed);
      await att.reportItem(userId, a2.id, { reason: "slide_differs" }, at(40));
      check("…the slide report takes that item out with the other", js(await queue(r2.id)) === js([]) && (await status(b2.id)) === "suspended", await queue(r2.id));
      await land(typedId, "wrong", at(50));
      check("…its miss landing later does not requeue it into the Runde (before: back in the queue, served again against the disputed fact)",
        !(await queue(r2.id)).includes(b2.id), await queue(r2.id));

      // the reported item itself, the only one on its fact, queued in a second open study Runde too (yesterday's, not yet abandoned)
      const fSd = await fact(lage.id, "Standardabweichung", "die Wurzel der Varianz");
      const sd = await cue(fSd, "Standardabweichung"), rest = await cue(fModus, "Modus");
      const rY = await runde("r-yesterday", [{ id: sd.id, factId: fSd.id }, { id: rest.id, factId: fModus.id }]);
      await prisma.conceptRunde.update({ where: { id: rY.id }, data: { studyDay: TODAY - 1 } });
      const rT = await runde("r-today", [{ id: sd.id, factId: fSd.id }]);
      await att.reportItem(userId, sd.id, { reason: "slide_differs" }, at(60));
      const resumed = await att.recordAttempt(userId, rY.id, req(sd.id, { text: "Standardabweichung" }), at(70));
      check("the reported item leaves every open study Runde that queues it, yesterday's too: an answer there is refused (before: served there and graded against the fact he just disputed)",
        !(await queue(rT.id)).includes(sd.id) && js(await queue(rY.id)) === js([rest.id]) && !resumed.ok && resumed.status === 409, [await queue(rT.id), await queue(rY.id), resumed]);
    }

    console.log("§2 an accepted card fix: the stale quick item leaves the open Runde");
    {
      const x = await cue(fQuart, "Quartilsabstand"), y = await cue(fModus, "Modus");
      const r = await runde("r3", [{ id: x.id, factId: fQuart.id }, { id: y.id, factId: fModus.id }]);
      const first = await att.recordAttempt(userId, r.id, req(x.id, { text: "Interquartil" }), at(100));
      const firstId = first.ok ? first.response.attempt.id : "";
      await land(firstId, "wrong", at(110));
      check("a micro miss requeues the quick item in its Runde", (await queue(r.id)).includes(x.id), await queue(r.id));
      // the appeal's resolve: his card patch accepted — the old key fact replaced, his appealed answer kept
      const fixed = await fixWrongFacts(ctx("t-appeal", at(200)), [wrongFact(fQuart, "t-appeal")], "appeal", { keep: firstId, retired: new Set([fQuart.id]), note: "Korrektur aus Einspruch" });
      check("the item goes stale and leaves the Runde's queue; the other stays (before: it came back with the retracted key)",
        fixed.dropped === 1 && (await status(x.id)) === "stale" && js(await queue(r.id)) === js([y.id]), [fixed, await queue(r.id)]);
      const again = await att.recordAttempt(userId, r.id, req(x.id, { text: "Interquartilsabstand" }), at(210));
      check("…an answer to it is refused (409 „answered“): no second miss against the dropped key, no new requeue",
        !again.ok && again.status === 409 && (await prisma.conceptAttempt.count({ where: { userId, itemId: x.id } })) === 1, again);
      check("…his appealed answer is kept for the appeal's own verdict", (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: firstId } })).status === "graded");

      const x2 = await cue(fVar, "Varianz"), y2 = await cue(fModus, "Modus");
      const r2 = await runde("r4", [{ id: x2.id, factId: fVar.id }, { id: y2.id, factId: fModus.id }]);
      const pend = await att.recordAttempt(userId, r2.id, req(x2.id, { text: "Streuung" }), at(300));
      const pendId = pend.ok ? pend.response.attempt.id : "";
      const tasksBefore = await prisma.conceptTask.findMany({ where: { userId, key: { startsWith: `gr:${pendId}` } }, select: { id: true, status: true } });
      await fixWrongFacts(ctx("t-fix", at(310)), [wrongFact(fVar, "t-fix")], "fix", { note: "Fakt nach Meldung korrigiert" });
      const pendRow = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: pendId } });
      const tasksAfter = await prisma.conceptTask.findMany({ where: { id: { in: tasksBefore.map((t) => t.id) } }, select: { status: true } });
      check("an answer still with the grader, keyed on the dropped fact: void, its grade task cancelled — its miss never lands nor requeues (before: graded later against the dropped key)",
        tasksBefore.length === 1 && pendRow.status === "void" && tasksAfter.every((t) => t.status === "cancelled") && js(await queue(r2.id)) === js([y2.id]), [pendRow.status, tasksBefore, tasksAfter, await queue(r2.id)]);

      // a Probeklausur's typed answer on such a key: sealed and pending until the submit, graded then — as before #34
      const fVk = await fact(lage.id, "Variationskoeffizient", "die Standardabweichung durch den Mittelwert");
      const z = await cue(fVk, "Variationskoeffizient");
      const mock = await prisma.conceptMock.create({ data: { userId, ...MOD, examId: "exam-34", status: "running", durationMin: 30 } });
      const sitting = await prisma.conceptRunde.update({ where: { id: (await runde("m2", [{ id: z.id, factId: fVk.id }], "mock")).id }, data: { mockId: mock.id } });
      await prisma.conceptMock.update({ where: { id: mock.id }, data: { rundeId: sitting.id } });
      const sealed = await att.recordAttempt(userId, sitting.id, req(z.id, { text: "Streuung im Verhältnis zur Lage" }), at(320));
      const sealedId = sealed.ok ? sealed.response.attempt.id : "";
      await fixWrongFacts(ctx("t-fix-mock", at(330)), [wrongFact(fVk, "t-fix-mock")], "fix", { note: "Fakt nach Meldung korrigiert" });
      const kept = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: sealedId } });
      const submitted = await submitMock(userId, sitting.id, at(340));
      const sent = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: sealedId } });
      check("a Probeklausur's typed answer keyed on the dropped fact stays pending and goes to grading at the submit: its slot is graded, not scored 0 (before: void, 0 points)",
        kept.mode === "mock" && kept.status === "pending" && sent.status === "pending" && sent.gradeTaskId !== null && submitted.ok && submitted.view.mockResult?.openPending === 1,
        [kept.status, sent.gradeTaskId, submitted.ok ? submitted.view.mockResult : submitted]);
    }

    console.log("§3 a chain dropped mid-way: the Runde's end leaves its steps regradable");
    {
      const chainOn = (f: Fact, key: string) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId: f.conceptId, family: "chain", lane: "depth", form: "chain", depth: 3, text: "Studie: Streuung zweier Klassen.", targets: targets(f), dedupeKey: key, status: "live",
          secret: js({ family: "chain", steps: ["S1", "S2", "S3"].map((id) => ({ id, text: `Schritt ${id}: Was folgt daraus?`, elements: [{ id: "E1", text: f.text, factIds: [f.id], core: true, kind: "fact" }] })) }) },
      });
      const rowsOf = (rundeId: string) => prisma.conceptAttempt.findMany({ where: { rundeId, stepId: { not: null } }, orderBy: { submittedAt: "asc" } });
      /** Two of the chain's three steps answered, then „Folie sagt etwas anderes“ on the other item citing its fact. */
      const droppedMidWay = async (key: string, f: Fact, t: number) => {
        const c = await chainOn(f, `k-${key}`), cueOn = await cue(f, f.subject), other = await cue(fModus, "Modus");
        const r = await runde(key, [c, cueOn, other].map((i) => ({ id: i.id, factId: f.id })));
        const s1 = await att.recordAttempt(userId, r.id, req(c.id, { stepId: "S1", text: "Klasse B streut stärker.", confidence: "unsure" }), at(t));
        await att.recordAttempt(userId, r.id, req(c.id, { stepId: "S2", text: "Die Varianz ist größer.", confidence: "unsure" }), at(t + 10));
        await att.reportItem(userId, cueOn.id, { reason: "slide_differs" }, at(t + 20));
        return { c, r, first: s1.ok ? s1.response.attempt.id : "" };
      };
      const fEnd = await fact(lage.id, "Interquartil", "der mittlere Bereich"), fOld = await fact(lage.id, "Perzentil", "ein Rangwert"), fKept = await fact(lage.id, "Dezil", "ein Zehntel der Reihe");

      const ended = await droppedMidWay("r5", fEnd, 400);
      const midway = await rowsOf(ended.r.id);
      check("the slide report takes the half-answered chain out of the queue; its two steps still wait, with no task",
        !(await queue(ended.r.id)).includes(ended.c.id) && midway.length === 2 && midway.every((x) => x.status === "pending" && x.gradeTaskId === null), midway.map((x) => x.status));
      const view = await rs.endRunde(userId, ended.r.id, at(430));
      const rows = await rowsOf(ended.r.id);
      check("„Runde beenden“: both steps ungraded, the summary says so (before: pending for good, „1 in Arbeit“, no „erneut bewerten“)",
        rows.every((x) => x.status === "ungraded") && view?.summary?.ungraded === 1 && view.summary.deepPending === 0, [rows.map((x) => x.status), view?.summary]);
      const again = await att.regradeAttempt(userId, ended.first, at(440));
      check("…and the tap grades his typed steps", again.ok && again.enqueued && (await rowsOf(ended.r.id)).every((x) => x.status === "pending" && x.gradeTaskId !== null), again);

      const left = await droppedMidWay("r6", fOld, 500);
      await prisma.conceptRunde.update({ where: { id: left.r.id }, data: { studyDay: TODAY - 1 } });
      await rs.startRunde(userId, "3|Statistik II#7@2026-10-14", at(530));
      check("a Runde left open: the next study day's start abandons it and its dropped chain's steps go ungraded too",
        (await prisma.conceptRunde.findUniqueOrThrow({ where: { id: left.r.id } })).status === "abandoned" && (await rowsOf(left.r.id)).every((x) => x.status === "ungraded"), (await rowsOf(left.r.id)).map((x) => x.status));

      // counter-case: a chain he finished left the queue too, and its grade runs
      const done = await chainOn(fKept, "k-r7");
      const r7 = await runde("r7", [{ id: done.id, factId: fKept.id }]);
      for (const [i, stepId] of ["S1", "S2", "S3"].entries()) await att.recordAttempt(userId, r7.id, req(done.id, { stepId, text: "Ein Zehntel der geordneten Reihe.", confidence: "unsure" }), at(600 + i));
      await rs.endRunde(userId, r7.id, at(610));
      const graded = await rowsOf(r7.id);
      check("counter-case: a finished chain, out of the queue with its grade running, keeps every step pending under its one task",
        graded.length === 3 && graded.every((x) => x.status === "pending" && x.gradeTaskId !== null), graded.map((x) => [x.status, x.gradeTaskId]));
    }

    console.log("§4 a deep grade landing after the item left live: no RETRY on the dropped or disputed fact");
    {
      const deepOn = (f: Fact) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId: f.conceptId, family: "deep", lane: "depth", form: "explain", depth: 2, text: `Erkläre: ${f.subject}.`, targets: targets(f), dedupeKey: `k${++seq}`, status: "live",
          secret: js({ family: "deep", elements: [{ id: "E1", text: f.text, factIds: [f.id], core: true, kind: "fact" }], ruleOut: null }) },
      });
      const FAILED = "===ASSESSMENT_START===\nQ: Q1\nE1: absent\nRECALL: 0\nOP: fail\nMASTERY: 20\nVERDICT: fail\nFEEDBACK:\n- Der Kern fehlt.\n===ASSESSMENT_END===";
      /** His typed answer in an open Runde, its grade still out. */
      const sent = async (f: Fact, t: number, withItem?: { id: string }) => {
        const d = await deepOn(f);
        const r = await runde(`deep-${++seq}`, [d, ...(withItem ? [withItem] : [])].map((i) => ({ id: i.id, factId: f.id })));
        const a = await att.recordAttempt(userId, r.id, req(d.id, { text: "Das misst die Lage der Daten.", confidence: "unsure" }), at(t));
        return { d, r, id: a.ok ? a.response.attempt.id : "" };
      };
      /** The deep reducer on a reply that fails him with the fact's core element missed. */
      const landFail = async (id: string, t: number) => {
        const row = await prisma.conceptTask.findFirstOrThrow({ where: { userId, key: `gr:${id}` } });
        const task = await readTask(row.id), run = await readRun(row.runId);
        if (!task || !run) throw new Error("the grade task is gone");
        await deepReducer.reduce({ userId, language: "german", now: at(t), run, served: null, taskId: task.id, warn: () => {} }, task as never, deepIO.parse(FAILED, task as never).value as never);
        return (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id } })).status;
      };
      const retryOf = (id: string) => prisma.conceptItem.count({ where: { userId, dedupeKey: `retry:${id}` } });

      const fLive = await fact(lage.id, "Lagemaß", "beschreibt die Mitte der Verteilung"), fDropped = await fact(lage.id, "Streumaß", "beschreibt die Breite der Verteilung"), fDisputed = await fact(lage.id, "Schiefe", "beschreibt die Asymmetrie der Verteilung");
      const live = await sent(fLive, 700);
      check("counter-case: a live item's fail brings its RETRY", (await landFail(live.id, 710)) === "graded" && (await retryOf(live.id)) === 1, await retryOf(live.id));

      const dropped = await sent(fDropped, 720);
      await fixWrongFacts(ctx("t-drop", at(725)), [wrongFact(fDropped, "t-drop")], "fix", { note: "Fakt nach Meldung korrigiert" });
      check("a re-check drops the fact while the grade is out: the item goes stale and leaves the Runde, the answer keeps its grade (no marks yet to void it)",
        (await status(dropped.d.id)) === "stale" && !(await queue(dropped.r.id)).includes(dropped.d.id) && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: dropped.id } })).status === "pending");
      check("…the fail lands graded and brings no RETRY (before: a live question on the dropped fact, nothing left to mark it stale)",
        (await landFail(dropped.id, 730)) === "graded" && (await retryOf(dropped.id)) === 0, await retryOf(dropped.id));

      const other = await cue(fDisputed, "Schiefe");
      const disputed = await sent(fDisputed, 740, other);
      await att.reportItem(userId, other.id, { reason: "slide_differs" }, at(745));
      check("„Folie sagt etwas anderes“ on another item of the fact while the grade is out: the item is suspended", (await status(disputed.d.id)) === "suspended");
      check("…the fail lands graded and brings no RETRY (before: asked on the disputed fact in the same sitting)",
        (await landFail(disputed.id, 750)) === "graded" && (await retryOf(disputed.id)) === 0, await retryOf(disputed.id));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
