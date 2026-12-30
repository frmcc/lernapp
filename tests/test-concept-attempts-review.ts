// @suite conceptattempts
// Konzept-Lernen team engine — the review of 2026-10-24 on the AI grading ([owner, 2026-10-23]): the attempt writer and the Runde's views.
/*
 * DB-backed like tests/test-concept-attempts.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every instant
 * passed in; statistics fixtures (root rule 12). Every typed answer now waits for the micro-grader, so:
 *   §1 `concept-attempts.ts › recordAttempt`: an item whose answer is still being graded takes no second answer (409 „answered“, as a
 *      second device's answer after code's instant „Richtig“ did) — once it lands and comes back, it is answerable again.
 *   §2 `› overrideAttempt`, `concept-attempt-verdicts.ts › verdictView`: „Ich meinte das“ is never offered on an answer the AI graded
 *      correct over code's no_match (a weak event in place of a strong one), and the server refuses it.
 *   §3 `concept-attempt-views.ts › attemptView`: a chain step's reference marks an anchor read off a picture „(aus Bild gelesen)“.
 *   §4 `concept-runde-store.ts › rundeView`: a grade inside its 30 s hold waits for no lane, so `gradingDelayed` stays off while
 *      background work runs; once the hold has passed it counts again (K-U4).
 *   §5 `concept-attempt-finish.ts`: a request that fails between the stored answer and its grade task (a transient DB error,
 *      thrown once by a patched `conceptTask.create`) is finished by its repeat — the same `clientAttemptId` gets the ONE task
 *      and the move, a re-tap of „erneut bewerten“ its regrade, a re-tap of Einspruch its appeal (before: `pending` for good).
 *   §6 `› finishOrphans`: the same answer resent under a NEW `clientAttemptId` (a reload) is refused, so the Runde's load
 *      finishes the first past `ORPHAN_GRACE_MS`, its end and its abandonment at once (before: the summary waited for good).
 *   §7 `src/lib/team/team-grade-reducers.ts` → `concept-runde-store.ts › closeRunde`: he left the summary while „Wird noch
 *      bewertet …“ showed (a pause, no end); the last quick grade that lands with nothing left to serve or wait for closes the
 *      Runde, so the day view (desk, TV, widget) no longer counts it open (before: open until the next study day's start); a
 *      miss that comes back, an item never answered or another quick answer still graded keeps it open; a re-run closes too.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-attempts-review-test-"));
  const dbUrl = `file:${path.join(dir, "attempts.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const att = await import("../src/lib/concepts/concept-attempts");
    const { readAttemptViews } = await import("../src/lib/concepts/concept-attempt-views");
    const rs = await import("../src/lib/concepts/concept-runde-store");
    const { rundeView } = rs;
    const { createRun } = await import("../src/lib/concepts/concept-team-runs");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    type Req = import("../src/lib/concepts/study-views").AttemptRequest;

    const NOW = new Date("2026-10-14T08:00:00Z"); // Wednesday 10:00 Berlin, term
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const at = (sec: number) => new Date(NOW.getTime() + sec * 1000);
    const userId = (await prisma.user.create({ data: { email: "review-1024@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptEngine: "team" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-r", ...MOD, title: "Streuungsmaße", lane: "team", discipline: "statistics", createdAt: at(-900_000) } });
    const concept = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: "K1", name: "Varianz", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
    let seq = 0;
    const fact = (subject: string, value: string, page: number, extra: Record<string, unknown> = {}) => prisma.conceptFact.create({
      data: { userId, conceptId: concept.id, lectureId: lecture.id, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject, value,
        keySlot: "subject", text: `${subject}: ${value}`, anchor: `${subject} ist ${value}`, page, status: "verified", verifiedBy: "flash", ...extra },
    });
    const fVar = await fact("Die Varianz", "der Mittelwert der quadrierten Abweichungen", 4);
    const fPic = await fact("Die Streuung", "um den Mittelwert", 7, { anchorKind: "image", anchor: "Streuung um den Mittelwert (Grafik)" });
    const targets = js({ facts: [fVar.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: fVar.id } });
    await prisma.conceptMemory.create({ data: { userId, conceptId: concept.id, lectureId: lecture.id, ...MOD, unitKind: "fact", unitId: fVar.id, tier: "T1", phase: "review", stability: 4, reps: 2, lastReviewAt: at(-6 * 86_400) } });
    const cue = await prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family: "reverse_cue", lane: "breadth", form: "reverse", text: "Wie heißt der Mittelwert der quadrierten Abweichungen?",
        secret: js({ family: "reverse_cue", key: { label: "Varianz", ownerId: fVar.id, slotType: "term", accept: [{ form: "Varianz", origin: "key" }], pending: [] } }), targets, dedupeKey: "k-cue", status: "live" },
    });
    const runde = (key: string, itemIds: string[]) => prisma.conceptRunde.create({
      data: { userId, key, mode: "study", semester: MOD.semester, subjectMain: MOD.subjectMain, studyDay: TODAY, queue: js(itemIds), startedAt: NOW,
        items: js(itemIds.map((itemId) => ({ itemId, unitKind: "fact", unitId: fVar.id, planKind: "review", criterion: 1, formKey: "reverse", minutes: 0.5, exp: 0, nonPromoting: false, examFormat: false }))) },
    });
    const req = (itemId: string, x: Partial<Req> = {}): Req => ({ itemId, clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 20_000, ...x });
    /** Its micro grade landed as the reducer lands one. */
    const land = async (id: string, verdict: string) => {
      await prisma.conceptAttempt.updateMany({ where: { id, status: "pending" }, data: { status: "graded", grader: "micro", verdict, gradedAt: NOW, version: { increment: 1 } } });
      return att.landGrade(userId, id);
    };

    // §1 a second answer while the first is being graded
    console.log("§1 an item whose answer is still being graded takes no second answer");
    {
      const r = await runde("r1", [cue.id]);
      const first = await att.recordAttempt(userId, r.id, req(cue.id, { text: "Varianz" }), at(0));
      const second = await att.recordAttempt(userId, r.id, req(cue.id, { text: "Varianz" }), at(5));
      check("the first: pending with the micro-grader, the item still in the stored queue (its await slot)",
        first.ok && first.response.attempt.state === "pending" && js(JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r.id } })).queue)).includes(cue.id), first);
      check("a second answer from another device (its own clientAttemptId): 409 „answered“, nothing stored, no second grade task (before: two answers, two calls, two signals)",
        !second.ok && second.status === 409 && second.error === "answered" && (await prisma.conceptAttempt.count({ where: { userId, rundeId: r.id } })) === 1
        && (await prisma.conceptTask.count({ where: { userId, role: "grader_micro" } })) === 1, second);
      const firstId = first.ok ? first.response.attempt.id : "";
      const again = await att.recordAttempt(userId, r.id, req(cue.id, { clientAttemptId: first.ok ? (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: firstId } })).clientAttemptId : "" }), at(6));
      check("…the same answer sent again (its own clientAttemptId): the stored view, as before", again.ok && again.response.attempt.id === firstId);
      await land(firstId, "wrong");
      const back = await att.recordAttempt(userId, r.id, req(cue.id, { text: "Varianz" }), at(60));
      check("once it landed wrong and came back: answerable again", back.ok && back.response.attempt.id !== firstId, back);
    }

    // §2 „Ich meinte das“ on an answer the AI graded right
    console.log("§2 „Ich meinte das“ never on an answer already right");
    {
      const r = await runde("r2", [cue.id]);
      const rec = await att.recordAttempt(userId, r.id, req(cue.id, { text: "Abweichungsquadratmittel" }), at(100));
      const id = rec.ok ? rec.response.attempt.id : "";
      const row = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id } });
      await land(id, "correct");
      const [v] = await readAttemptViews(userId, [id], at(101));
      check("code's no_match kept as the hint, the AI's „correct“ the grade: the view offers no override (before: overridable on „Richtig“)",
        JSON.parse(row.codeResult ?? "{}").refusal === "no_match" && v.verdict?.result === "correct" && v.verdict.overridable === false, [row.codeResult, v.verdict]);
      const tap = await att.overrideAttempt(userId, id, at(102));
      const after = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id } });
      check("…a hand-made POST is refused (409): still the micro-grader's strong correct, no meant_that flag",
        !tap.ok && tap.status === 409 && after.grader === "micro" && after.climbContext !== "override" && (await prisma.conceptItemFlag.count({ where: { attemptId: id } })) === 0, [tap, after.grader]);
      const r3 = await runde("r3", [cue.id]);
      const miss = await att.recordAttempt(userId, r3.id, req(cue.id, { text: "Abweichungsquadratmittel" }), at(200));
      const missId = miss.ok ? miss.response.attempt.id : "";
      await land(missId, "wrong");
      const farTap = await att.overrideAttempt(userId, missId, at(202));
      check("[owner, 2026-11-01] the same no_match graded wrong, an answer near nothing: no override offered, a hand-made POST refused (before: overridable)",
        (await readAttemptViews(userId, [missId], at(201)))[0].verdict?.overridable === false && !farTap.ok && farTap.status === 409
        && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: missId } })).grader === "micro", farTap);
      const r2b = await runde("r2b", [cue.id]);
      const slip = await att.recordAttempt(userId, r2b.id, req(cue.id, { text: "Fariantz" }), at(300));
      const slipId = slip.ok ? slip.response.attempt.id : "";
      await land(slipId, "wrong");
      check("…a slip of the key („Fariantz“) graded wrong still offers it", (await readAttemptViews(userId, [slipId], at(301)))[0].verdict?.overridable === true);
    }

    // §3 a chain step's reference
    console.log("§3 a chain step's reference marks an anchor read off a picture");
    {
      const chain = await prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family: "chain", lane: "depth", form: "chain", depth: 3, text: "Studie: Streuung zweier Klassen.", targets, dedupeKey: "k-chain", status: "live",
          secret: js({ family: "chain", steps: [
            { id: "S1", text: "Welches Maß nimmst du?", elements: [{ id: "E1", text: "die Varianz", factIds: [fVar.id], core: true, kind: "fact" }, { id: "E2", text: "die Streuung", factIds: [fPic.id], core: false, kind: "fact" }] },
            { id: "S2", text: "Was zeigt der Vergleich?", elements: [{ id: "E1", text: "Klasse B streut stärker", factIds: [fVar.id], core: true, kind: "fact" }] },
          ] }) },
      });
      const step = await prisma.conceptAttempt.create({ data: { userId, itemId: chain.id, clientAttemptId: `c${++seq}`, studyDay: TODAY, submittedAt: at(300), answerText: "x", status: "pending", grader: "deep", stepId: "S1" } });
      const [v] = await readAttemptViews(userId, [step.id], at(301));
      check("„Referenz: „<slide>“ · „<picture reading>“ (aus Bild gelesen) (S. 4, 7)“ — a text anchor as before, the image one labelled (before: as if the slide printed it)",
        v.next?.reference === `Referenz: „${fVar.anchor}“ · „Streuung um den Mittelwert (Grafik)“ (aus Bild gelesen) (S. 4, 7)`, v.next);
      await prisma.appConfig.update({ where: { userId }, data: { language: "english" } });
      const [en] = await readAttemptViews(userId, [step.id], at(302));
      await prisma.appConfig.update({ where: { userId }, data: { language: "german" } });
      check("…English: \"…\" (read from an image)", en.next?.reference === `Reference: "${fVar.anchor}" · "Streuung um den Mittelwert (Grafik)" (read from an image) (p. 4, 7)`, en.next);
    }

    // §4 gradingDelayed and the hold
    console.log("§4 a held grade waits for no lane: no „Bewertungen können sich kurz verzögern“ during its hold");
    {
      const r = await runde("r4", [cue.id]);
      const pend = await prisma.conceptAttempt.create({ data: { userId, itemId: cue.id, rundeId: r.id, clientAttemptId: `c${++seq}`, studyDay: TODAY, submittedAt: at(400), answerText: "Varianz", status: "pending", grader: "micro" } });
      await createRun({ userId, kind: "grade", periodKey: `runde:${r.id}` }, [{ key: `gr:${pend.id}`, role: "grader_micro", priorityClass: 0, input: { attemptId: pend.id, type: "term" }, notBefore: at(430) }], at(400));
      const bg = await createRun({ userId, kind: "upload", priorityClass: 1, label: "bg" }, [{ key: "bg:depth", role: "author_depth", priorityClass: 1, input: {} }], at(0));
      await prisma.conceptTask.updateMany({ where: { runId: bg.run.id }, data: { status: "running", laneId: "abo:L1:1" } });
      const fresh = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r.id } });
      const during = await rundeView(userId, fresh, at(404)), past = await rundeView(userId, fresh, at(431));
      check("inside the hold, background work running on lane 1: gradingDelayed off (before: on for the whole 30 s after every answer)", during.pending === 1 && during.gradingDelayed === false, during.gradingDelayed);
      check("…past the hold, no grade running: on, as K-U4 says (a background role holds the lane)", past.gradingDelayed === true, past.gradingDelayed);
    }

    // §5 a request that failed after the answer was stored
    console.log("§5 a request that failed between the stored answer and its task: its repeat finishes it");
    {
      const tasks = prisma.conceptTask as unknown as { create: (args: unknown) => Promise<unknown> };
      const create = tasks.create;
      let blips = 0;
      tasks.create = async (args) => {
        if (blips > 0) { blips--; throw Object.assign(new Error("SQLITE_BUSY: database is locked"), { name: "DriverAdapterError" }); }
        return create.call(tasks, args);
      };
      try {
        const cue2 = await prisma.conceptItem.create({
          data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family: "reverse_cue", lane: "breadth", form: "reverse", text: "Wie heißt die Wurzel der Varianz?",
            secret: js({ family: "reverse_cue", key: { label: "Standardabweichung", ownerId: fVar.id, slotType: "term", accept: [{ form: "Standardabweichung", origin: "key" }], pending: [] } }), targets, dedupeKey: "k-cue2", status: "live" },
        });
        const r = await runde("r5", [cue.id, cue2.id]);
        const sent = req(cue.id, { text: "Varianz" });
        const queueOf = async () => JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r.id } })).queue) as string[];
        blips = 1;
        const failed = await att.recordAttempt(userId, r.id, sent, at(500)).catch((err: Error) => err);
        const row = await prisma.conceptAttempt.findUniqueOrThrow({ where: { userId_clientAttemptId: { userId, clientAttemptId: sent.clientAttemptId } } });
        const grTasks = () => prisma.conceptTask.findMany({ where: { userId, key: { startsWith: `gr:${row.id}` } } });
        check("the first request throws after the insert (the route's 500): the answer pending, no grade task, the queue unmoved",
          failed instanceof Error && row.status === "pending" && row.gradeTaskId === null && (await grTasks()).length === 0 && js(await queueOf()) === js([cue.id, cue2.id]), failed instanceof Error ? failed.message : failed);
        const again = await att.recordAttempt(userId, r.id, sent, at(503));
        const fixed = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: row.id } });
        const t1 = await grTasks();
        check("the same clientAttemptId again: ONE gr:<attemptId> task, the answer carries it, the queue moved past it, `enqueued` for the kick (before: the stored view, no task for good)",
          again.ok && again.enqueued && again.response.attempt.id === row.id && t1.length === 1 && t1[0]?.key === `gr:${row.id}` && fixed.gradeTaskId === t1[0]?.id
            && (await queueOf())[0] === cue2.id && (await prisma.conceptAttempt.count({ where: { userId, rundeId: r.id } })) === 1, [again.ok && again.enqueued, t1.map((t) => t.key), await queueOf()]);
        const third = await att.recordAttempt(userId, r.id, sent, at(505));
        check("…and once more: the stored view, nothing enqueued, still one task", third.ok && !third.enqueued && (await grTasks()).length === 1);

        await prisma.conceptTask.updateMany({ where: { userId, key: `gr:${row.id}` }, data: { status: "failed" } });
        await prisma.conceptAttempt.updateMany({ where: { id: row.id }, data: { status: "ungraded" } });
        blips = 1;
        const tap = await att.regradeAttempt(userId, row.id, at(510)).catch((err: Error) => err);
        const flippedRow = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: row.id } });
        check("„erneut bewerten“ throws after its flip: pending, no g1", tap instanceof Error && flippedRow.status === "pending" && !(await grTasks()).some((t) => t.key === `gr:${row.id}:g1`));
        const retap = await att.regradeAttempt(userId, row.id, at(511));
        const g1 = (await grTasks()).filter((t) => t.key === `gr:${row.id}:g1`);
        check("…a re-tap enqueues its g1 (before: a no-op on a pending answer, no task for good)", retap.ok && retap.enqueued && g1.length === 1 && g1[0]?.status === "queued", retap);
        const idle = await att.regradeAttempt(userId, row.id, at(512));
        check("…a tap while g1 is open changes nothing", idle.ok && !idle.enqueued && (await grTasks()).filter((t) => t.key.endsWith(":g1")).length === 1);

        await prisma.conceptTask.updateMany({ where: { userId, key: `gr:${row.id}:g1` }, data: { status: "done" } });
        await prisma.conceptAttempt.updateMany({ where: { id: row.id }, data: { status: "graded", grader: "micro", verdict: "partial", gradedAt: at(520) } });
        const apTasks = () => prisma.conceptTask.count({ where: { userId, key: `ap:${row.id}` } });
        blips = 1;
        const appeal = await att.requestAppeal(userId, row.id, "Die Varianz ist der Mittelwert der quadrierten Abweichungen, so steht es auf Folie 4.", at(530)).catch((err: Error) => err);
        check("Einspruch throws after its CAS: appeal pending, no ap task", appeal instanceof Error && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: row.id } })).appeal === "pending" && (await apTasks()) === 0);
        const reAppeal = await att.requestAppeal(userId, row.id, "Die Varianz ist der Mittelwert der quadrierten Abweichungen, so steht es auf Folie 4.", at(531));
        check("…a re-tap enqueues the appeal task (before: 409, the appeal pending for good)", reAppeal.ok && reAppeal.enqueued && (await apTasks()) === 1, reAppeal);
        const thirdAppeal = await att.requestAppeal(userId, row.id, "nochmal", at(532));
        check("…a third tap is refused as before (409), still one task", !thirdAppeal.ok && thirdAppeal.status === 409 && (await apTasks()) === 1);
      } finally { tasks.create = create; }
    }

    // §6 the same failure when no repeat comes: a reload mints a new clientAttemptId
    console.log("§6 …and when no repeat comes (a new clientAttemptId after a reload): the Runde's load, end and abandonment finish it");
    {
      const tasks = prisma.conceptTask as unknown as { create: (args: unknown) => Promise<unknown> };
      const create = tasks.create;
      let blips = 0;
      tasks.create = async (args) => {
        if (blips > 0) { blips--; throw Object.assign(new Error("SQLITE_BUSY: database is locked"), { name: "DriverAdapterError" }); }
        return create.call(tasks, args);
      };
      try {
        const cue3 = await prisma.conceptItem.create({
          data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family: "reverse_cue", lane: "breadth", form: "reverse", text: "Wie heißt das Quadrat der Standardabweichung?",
            secret: js({ family: "reverse_cue", key: { label: "Varianz", ownerId: fVar.id, slotType: "term", accept: [{ form: "Varianz", origin: "key" }], pending: [] } }), targets, dedupeKey: "k-cue3", status: "live" },
        });
        const queueOf = async (id: string) => JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id } })).queue) as string[];
        const grTasks = (attemptId: string) => prisma.conceptTask.findMany({ where: { userId, key: { startsWith: `gr:${attemptId}` } } });
        /** His answer whose request threw after the insert (the route's 500): its stored row. */
        const stuck = async (rundeId: string, itemId: string, sec: number) => {
          const sent = req(itemId, { text: "Varianz" });
          blips = 1;
          const failed = await att.recordAttempt(userId, rundeId, sent, at(sec)).catch((err: Error) => err);
          return { failed, row: await prisma.conceptAttempt.findUniqueOrThrow({ where: { userId_clientAttemptId: { userId, clientAttemptId: sent.clientAttemptId } } }) };
        };

        const r = await runde("r6", [cue.id, cue3.id]);
        const { failed, row } = await stuck(r.id, cue.id, 600);
        check("the first request throws after the insert: the answer pending, no grade task, the queue unmoved",
          failed instanceof Error && row.status === "pending" && row.gradeTaskId === null && (await grTasks(row.id)).length === 0 && js(await queueOf(r.id)) === js([cue.id, cue3.id]));
        const resend = await att.recordAttempt(userId, r.id, req(cue.id, { text: "Varianz" }), at(610));
        check("after a reload it goes out under a NEW clientAttemptId: 409 „answered“, nothing stored, so no repeat ever finishes the first",
          !resend.ok && resend.status === 409 && resend.error === "answered" && (await prisma.conceptAttempt.count({ where: { userId, rundeId: r.id } })) === 1, resend);
        const early = await rs.fetchRunde(userId, r.id, at(600 + 60));
        check("the Runde's load inside the grace (a first request may still be writing): nothing enqueued, the queue unmoved",
          early?.pending === 1 && (await grTasks(row.id)).length === 0 && js(await queueOf(r.id)) === js([cue.id, cue3.id]), early?.pending);
        await rs.fetchRunde(userId, r.id, at(600 + 121));
        const fixed = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: row.id } });
        const t6 = await grTasks(row.id);
        check("past the grace (the waiting summary's poll): ONE gr:<attemptId> task, the answer carries it, the queue moved past it (before: pending for good, „Wird noch bewertet …“ for good)",
          t6.length === 1 && t6[0]?.key === `gr:${row.id}` && fixed.gradeTaskId === t6[0]?.id && (await queueOf(r.id))[0] === cue3.id, [t6.map((t) => t.key), await queueOf(r.id)]);
        await rs.fetchRunde(userId, r.id, at(600 + 130));
        check("…a second load changes nothing: still one task", (await grTasks(row.id)).length === 1);
        await land(row.id, "wrong");
        const back = await att.recordAttempt(userId, r.id, req(cue.id, { text: "Varianz" }), at(800));
        check("…its grade lands wrong and the item comes back: answerable again", back.ok && back.response.attempt.id !== row.id, back);

        const r7 = await runde("r7", [cue3.id, cue.id]);
        const s7 = await stuck(r7.id, cue3.id, 900);
        await rs.endRunde(userId, r7.id, at(905));
        const t7 = await grTasks(s7.row.id);
        check("a Runde ended with it (inside the grace: a deep answer never holds the summary): its ONE task at once, no move in the done Runde",
          s7.failed instanceof Error && t7.length === 1 && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: s7.row.id } })).gradeTaskId === t7[0]?.id
            && js(await queueOf(r7.id)) === js([cue3.id, cue.id]), t7.map((t) => t.key));

        const r8 = await runde("r8", [cue3.id]);
        const s8 = await stuck(r8.id, cue3.id, 1000);
        await prisma.conceptRunde.update({ where: { id: r8.id }, data: { studyDay: TODAY - 1 } });
        await rs.startRunde(userId, "3|Statistik II#9@2026-10-14", at(1010));
        check("a Runde left open with it is abandoned by the next study day's start: its ONE task (before: pending for good in the day view's count and result poll)",
          s8.failed instanceof Error && (await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r8.id } })).status === "abandoned" && (await grTasks(s8.row.id)).length === 1);
      } finally { tasks.create = create; }
    }

    // §7 the last grade of a Runde he left lands
    console.log("§7 a Runde he left while „Wird noch bewertet …“ showed closes when its last quick grade lands");
    {
      const { microReducer } = await import("../src/lib/team/team-grade-reducers");
      const { parseMicroReply } = await import("../src/lib/grading/team-grade-parse");
      const { readTask } = await import("../src/lib/concepts/concept-team-queue");
      const { readRun } = await import("../src/lib/concepts/concept-team-runs");
      const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
      const quick = (label: string, text: string) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family: "reverse_cue", lane: "breadth", form: "reverse", text, targets, dedupeKey: `k-c3-${++seq}`, status: "live",
          secret: js({ family: "reverse_cue", key: { label, ownerId: fVar.id, slotType: "term", accept: [{ form: label, origin: "key" }], pending: [] } }) },
      });
      const sent = async (rundeId: string, itemId: string, text: string, sec: number, confidence: Req["confidence"] = null) => {
        const rec = await att.recordAttempt(userId, rundeId, req(itemId, { text, confidence }), at(sec));
        if (!rec.ok) throw new Error(`refused ${rec.error}`);
        return rec.response.attempt.id;
      };
      /** The micro reducer on his answer's ONE grade task, the reply's VERDICT as given, at `sec`. */
      const reduced = async (attemptId: string, verdict: "correct" | "wrong", sec: number) => {
        const row = await prisma.conceptTask.findFirstOrThrow({ where: { userId, key: `gr:${attemptId}` } });
        const task = await readTask(row.id), run = await readRun(row.runId);
        if (!task || !run) throw new Error("the grade task is gone");
        await microReducer.reduce({ userId, language: "german", now: at(sec), run, served: null, taskId: task.id, warn: () => {} }, task as never,
          parseMicroReply(`===GRADE_START===\nQ: Q1\nVERDICT: ${verdict}\nCONFUSION: -\nNOTE: -\n===GRADE_END===`).value as never);
      };
      const rundeRow = (id: string) => prisma.conceptRunde.findUniqueOrThrow({ where: { id } });
      const dayState = async (id: string, sec: number) => (await fetchDayPlan(userId, at(sec))).view?.runden.find((x) => x.rundeId === id)?.state ?? null;
      const spent = (r: { id: string }, ids: string[]) => prisma.conceptRunde.update({ where: { id: r.id }, data: { requeues: js(ids.map((itemId) => ({ itemId, count: 4 }))) } });

      const q1 = await quick("Varianz", "Wie heißt die mittlere quadrierte Abweichung vom Mittelwert?");
      const deep = await prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family: "deep", lane: "depth", form: "explain", depth: 2, text: "Erkläre, was die Varianz misst.", targets, dedupeKey: `k-c3-${++seq}`, status: "live",
          secret: js({ family: "deep", elements: [{ id: "E1", text: fVar.text, factIds: [fVar.id], core: true, kind: "fact" }], ruleOut: null }) },
      });
      const r9 = await runde("r9", [q1.id, deep.id]);
      const a9 = await sent(r9.id, q1.id, "Varianz", 1100);
      const d9 = await sent(r9.id, deep.id, "Sie misst die Streuung der Werte um den Mittelwert.", 1110, "unsure");
      check("both answers with their graders, nothing left to serve: the summary waits („Wird noch bewertet …“); he leaves it (a pause posts nothing)",
        (await rundeRow(r9.id)).status === "open" && (await rs.fetchRunde(userId, r9.id, at(1115)))?.pending === 2 && (await dayState(r9.id, 1115)) === "active");
      await reduced(a9, "correct", 1130);
      const closed = await rundeRow(r9.id);
      check("its quick grade lands correct: the Runde is done, ended at the grade's time (before: open, „active“ on the desk, TV and widget until the next study day)",
        closed.status === "done" && closed.endedAt?.getTime() === at(1130).getTime() && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: a9 } })).gradedAt?.getTime() === at(1130).getTime(),
        [closed.status, closed.endedAt]);
      check("…the day view lists it done, no longer active", (await dayState(r9.id, 1135)) === "done", await dayState(r9.id, 1135));
      check("…the deep answer never held it (as the summary waits for quick answers only): still pending, its grade task still queued",
        (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: d9 } })).status === "pending" && (await prisma.conceptTask.findFirstOrThrow({ where: { userId, key: `gr:${d9}` } })).status === "queued");
      const ended = await rs.endRunde(userId, r9.id, at(1140));
      check("…his later „end“ (back on the summary) answers its summary as before, the end time kept", !!ended?.summary && (await rundeRow(r9.id)).endedAt?.getTime() === at(1130).getTime(), ended?.summary);

      const q2 = await quick("Standardabweichung", "Wie heißt die Wurzel der mittleren quadrierten Abweichung?");
      const r10 = await runde("r10", [q2.id]);
      const a10 = await sent(r10.id, q2.id, "Spannweite", 1200);
      await reduced(a10, "wrong", 1230);
      check("a miss that lands comes back into the Runde: it stays open and active, the item queued again",
        (await rundeRow(r10.id)).status === "open" && JSON.parse((await rundeRow(r10.id)).queue).includes(q2.id) && (await dayState(r10.id, 1235)) === "active");

      const [q3, q4] = [await quick("Mittelwert", "Wie heißt die Summe der Werte geteilt durch ihre Anzahl?"), await quick("Median", "Wie heißt der mittlere Wert der geordneten Reihe?")];
      const r11 = await spent(await runde("r11", [q3.id, q4.id]), [q3.id, q4.id]);
      const [a11, b11] = [await sent(r11.id, q3.id, "Mittelwert", 1300), await sent(r11.id, q4.id, "Median", 1310)];
      check("two quick answers out with their requeues spent: out of the queue while they are graded", JSON.parse((await rundeRow(r11.id)).queue).length === 0);
      await reduced(a11, "correct", 1330);
      check("the first lands: still open — the other quick answer is still graded and its miss would count", (await rundeRow(r11.id)).status === "open" && (await dayState(r11.id, 1335)) === "active");
      await reduced(b11, "correct", 1340);
      check("…the second lands: done", (await rundeRow(r11.id)).status === "done" && (await rundeRow(r11.id)).endedAt?.getTime() === at(1340).getTime());

      const [q5, q6] = [await quick("Spannweite", "Wie heißt Maximum minus Minimum?"), await quick("Modus", "Wie heißt der häufigste Wert?")];
      const r12 = await runde("r12", [q5.id, q6.id]);
      await reduced(await sent(r12.id, q5.id, "Spannweite", 1400), "correct", 1430);
      check("a landing with an item he never answered still queued: open, active, that item next", (await rundeRow(r12.id)).status === "open"
        && js(JSON.parse((await rundeRow(r12.id)).queue)) === js([q6.id]) && (await dayState(r12.id, 1435)) === "active");

      const q7 = await quick("Quartilsabstand", "Wie heißt Q3 minus Q1?");
      const r13 = await runde("r13", [q7.id]);
      const a13 = await sent(r13.id, q7.id, "Quartilsabstand", 1500);
      await land(a13, "correct");   // landed and moved, the slice gone before the close
      check("a slice that died after the landing: open with nothing queued", (await rundeRow(r13.id)).status === "open" && JSON.parse((await rundeRow(r13.id)).queue).length === 0);
      await reduced(a13, "correct", 1530);
      check("…the reducer's re-run closes it, at the grade's time", (await rundeRow(r13.id)).status === "done" && (await rundeRow(r13.id)).endedAt?.getTime() === NOW.getTime());
    }
  } finally {
    const { prisma } = await import("../src/lib/db");
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall conceptattempts checks passed (review 10-24: a pending answer, overrides, chain references, the hold's delay line; a failed request finished by its repeat or the Runde)");
}
main().catch((err) => { console.error(err); process.exit(1); });
