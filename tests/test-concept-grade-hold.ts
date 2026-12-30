// @suite conceptattempts
// Konzept-Lernen team engine — the hold of a quick grade and the Runde with every quick answer pending (D4, D5) on a database.
/*
 * DB-backed like tests/test-concept-attempts.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics fixtures (root rule 12). [owner, 2026-10-23] Every typed answer waits for the AI, so its micro
 * grade waits `CONCEPT_POLICY.team.microHoldMs` for siblings (`src/lib/concepts/concept-grade-hold.ts`): §1 the hold set,
 * and never on a regrade or a mock's grades · §2 the flushes (nothing servable left, `microCoalesce` reached, the Runde ended)
 * — the first by ANY move (a tap, a report: `src/lib/concepts/concept-runde-queue.ts › applyRundeMove`), the full batch's lift
 * after its last task exists · §3 spacing: a slot's gap counts only servable items (`src/lib/concepts/concept-session.ts ›
 * insertAt`, a RETRY's append too) · §4 no loop: an answer whose grade lands cancelled is a counted requeue, „Morgen wieder“
 * after `maxRequeuesPerUnit`; one whose grade fails after he gave it (the call cap, an unreadable reply) leaves after as many.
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

const TERMS = [
  ["Median", "teilt die geordnete Stichprobe in zwei Hälften"], ["Modus", "der häufigste Wert einer Verteilung"], ["Spannweite", "Maximum minus Minimum"],
  ["Varianz", "mittlere quadrierte Abweichung vom Mittelwert"], ["Quartil", "teilt die geordnete Stichprobe in Viertel"], ["Schiefe", "Maß der Asymmetrie einer Verteilung"],
  ["Kurtosis", "Maß der Wölbung einer Verteilung"], ["Korrelation", "Maß des linearen Zusammenhangs zweier Variablen"], ["Standardfehler", "Streuung des Mittelwerts über Stichproben"],
  ["Interquartilsabstand", "drittes minus erstes Quartil"], ["Konfidenzintervall", "Bereich, der den Parameter mit gegebener Sicherheit überdeckt"],
] as const;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-grade-hold-test-"));
  const dbUrl = `file:${path.join(dir, "hold.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const att = await import("../src/lib/concepts/concept-attempts");
    const rs = await import("../src/lib/concepts/concept-runde-store");
    const dag = await import("../src/lib/concepts/concept-team-dag");
    const hold = await import("../src/lib/concepts/concept-grade-hold");
    const rq = await import("../src/lib/concepts/concept-runde-queue");
    const { ungradeAttempts } = await import("../src/lib/concepts/concept-team-queue");
    const { cancelRunTasks } = await import("../src/lib/concepts/concept-team-runs");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    type Req = import("../src/lib/concepts/study-views").AttemptRequest;

    const NOW = new Date("2026-10-14T08:00:00Z"); // Wednesday 10:00 Berlin, term
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const HOLD = CONCEPT_POLICY.team.microHoldMs, COALESCE = CONCEPT_POLICY.team.microCoalesce, SPENT = CONCEPT_POLICY.session.maxRequeuesPerUnit;
    const sec = (s: number) => new Date(NOW.getTime() + s * 1000);
    let seq = 0;

    /** One account with `n` reverse cues (statistics terms) and a study Runde over them in that order. */
    async function world(tag: string, n: number) {
      const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
      await prisma.appConfig.create({ data: { userId, language: "german" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Lage- und Streuungsmaße", lane: "team", discipline: "statistics", createdAt: sec(-90_000) } });
      const ids: string[] = [];
      for (const [label, value] of TERMS.slice(0, n)) {
        const concept = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name: label, rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
        const fact = await prisma.conceptFact.create({
          data: { userId, conceptId: concept.id, lectureId: lecture.id, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject: label, value,
            keySlot: "subject", text: `${label}: ${value}`, anchor: `${label} ist ${value}`, page: 3, status: "verified", verifiedBy: "flash" },
        });
        const item = await prisma.conceptItem.create({
          data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family: "reverse_cue", form: "reverse", lane: "breadth", text: `Wie heißt: ${value}?`, status: "live",
            secret: JSON.stringify({ family: "reverse_cue", key: { label, ownerId: fact.id, slotType: "term", accept: [{ form: label, origin: "key" }], pending: [] } }),
            targets: JSON.stringify({ facts: [fact.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: fact.id } }), dedupeKey: `q:${tag}:${seq}` },
        });
        await prisma.conceptMemory.create({ data: { userId, conceptId: concept.id, lectureId: lecture.id, ...MOD, unitKind: "fact", unitId: fact.id, tier: "T1", phase: "review", stability: 4, reps: 2, lastReviewAt: sec(-6 * 86_400) } });
        ids.push(item.id);
      }
      const entries = ids.map((itemId) => ({ itemId, unitKind: "fact", unitId: null as string | null, planKind: "review", criterion: 1, formKey: "reverse", minutes: 0.25, exp: 0, nonPromoting: false, examFormat: false }));
      for (const [i, e] of entries.entries()) e.unitId = JSON.parse((await prisma.conceptItem.findUniqueOrThrow({ where: { id: ids[i] } })).targets).primary.id;
      const runde = await prisma.conceptRunde.create({ data: { userId, key: `r-${tag}`, mode: "study", ...{ semester: MOD.semester, subjectMain: MOD.subjectMain }, studyDay: TODAY, items: JSON.stringify(entries), queue: JSON.stringify(ids), startedAt: NOW } });
      return { userId, ids, rundeId: runde.id };
    }
    const req = (itemId: string, text: string): Req => ({ itemId, clientAttemptId: `c${++seq}`, text, confidence: null, guessed: false, dontKnow: false, answerMs: 9_000 });
    const answer = async (w: { userId: string; rundeId: string }, itemId: string, t: Date, text = "Mittelwert") => {
      const r = await att.recordAttempt(w.userId, w.rundeId, req(itemId, text), t);
      if (!r.ok) throw new Error(`refused: ${r.error}`);
      return r;
    };
    const taskOf = (attemptId: string) => prisma.conceptTask.findFirstOrThrow({ where: { key: { startsWith: `gr:${attemptId}` } }, orderBy: { createdAt: "desc" } });
    const queueOf = async (id: string) => JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id } })).queue) as string[];
    const requeuesOf = async (id: string) => JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id } })).requeues) as { itemId: string; count: number }[];
    const ms = (d: Date | null) => d?.getTime() ?? null;

    // §1 the hold
    console.log("§1 a practice micro grade waits for siblings; a regrade and a mock's grades never");
    const w1 = await world("hold", 4);
    const a1 = await answer(w1, w1.ids[0], NOW);
    const t1 = await taskOf(a1.response.attempt.id);
    check("a typed answer: pending, ONE grader_micro task, queued with notBefore = now + microHoldMs (30 s), never claimed or parked",
      HOLD === 30_000 && a1.enqueued && a1.response.attempt.state === "pending" && t1.role === "grader_micro" && t1.status === "queued" && t1.attempts === 0 && t1.parkCount === 0
      && ms(t1.notBefore) === NOW.getTime() + HOLD, { notBefore: t1.notBefore, status: t1.status });
    const a2 = await answer(w1, w1.ids[1], sec(10));
    check("the next answer 10 s later waits its own 30 s (the claim at the first hold takes it along: tests/test-team-grade-hold.ts)",
      ms((await taskOf(a2.response.attempt.id)).notBefore) === sec(40).getTime());
    await prisma.conceptAttempt.update({ where: { id: a1.response.attempt.id }, data: { status: "ungraded" } });
    const rg = await att.regradeAttempt(w1.userId, a1.response.attempt.id, sec(20));
    const g1 = await prisma.conceptTask.findFirstOrThrow({ where: { key: `gr:${a1.response.attempt.id}:g1` } });
    check("his regrade tap enqueues without a hold (he asked for it now)", rg.ok && g1.role === "grader_micro" && g1.notBefore === null, g1.notBefore);
    const mockTasks = dag.mockSubmitTasks([{ attemptId: "m1", role: "grader_micro", priority: 5, type: "term" }, { attemptId: "m2", role: "grader_deep", priority: 5 }]);
    check("a mock submit's grades carry no hold (concept-team-dag.ts › mockSubmitTasks: graded at once)", mockTasks.length === 3 && mockTasks.every((t) => t.notBefore === undefined));

    // §2 the flushes
    console.log("§2 the hold lifted: nothing servable left, microCoalesce reached, the Runde ended");
    const w2 = await world("last", 2);
    const b1 = await answer(w2, w2.ids[0], NOW);
    const b2 = await answer(w2, w2.ids[1], sec(5));
    const [tb1, tb2] = [await taskOf(b1.response.attempt.id), await taskOf(b2.response.attempt.id)];
    check("the answer that leaves only pending items in the Runde: its move lifts its own hold and the earlier one's to now",
      ms(tb2.notBefore) === sec(5).getTime() && ms(tb1.notBefore) === sec(5).getTime() && b2.response.queue.length === 0, { b1: tb1.notBefore, b2: tb2.notBefore, queue: b2.response.queue });

    // a code-graded tap takes the last servable item: the typed answer before it must not wait out its hold (stage-2 check, defect 1)
    const wt = await world("tap", 1);
    const [lec, fact] = [await prisma.conceptLecture.findFirstOrThrow({ where: { userId: wt.userId } }), await prisma.conceptFact.findFirstOrThrow({ where: { userId: wt.userId } })];
    const st = await prisma.conceptItem.create({
      data: { userId: wt.userId, ...MOD, lectureId: lec.id, conceptId: fact.conceptId, family: "statement", form: "statement", lane: "breadth", text: "Stimmt das? Der Median teilt die Stichprobe in zwei Hälften.", status: "live",
        secret: JSON.stringify({ family: "statement", verdict: "true", factId: fact.id, mutation: null, correction: { text: "", factIds: [fact.id] }, elements: [] }),
        targets: JSON.stringify({ facts: [fact.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: fact.id } }), dedupeKey: "q:tap:st" },
    });
    const rt = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: wt.rundeId } });
    await prisma.conceptRunde.update({ where: { id: wt.rundeId }, data: { items: JSON.stringify([...JSON.parse(rt.items), { ...JSON.parse(rt.items)[0], itemId: st.id, formKey: "statement" }]), queue: JSON.stringify([wt.ids[0], st.id]) } });
    const typed = await answer(wt, wt.ids[0], NOW);
    const heldFirst = ms((await taskOf(typed.response.attempt.id)).notBefore);
    const tap = await att.recordAttempt(wt.userId, wt.rundeId, { itemId: st.id, clientAttemptId: "tap1", verdict: true, confidence: null, guessed: false, dontKnow: false, answerMs: 4_000 }, sec(5));
    check("a statement tapped right (code-graded, no task) as the last servable item lifts the typed answer's hold to the tap",
      heldFirst === NOW.getTime() + HOLD && tap.ok && tap.response.attempt.state === "graded" && tap.response.queue.length === 0
      && ms((await taskOf(typed.response.attempt.id)).notBefore) === sec(5).getTime(), { heldFirst, notBefore: (await taskOf(typed.response.attempt.id)).notBefore });

    const wr = await world("report", 2);
    const r1 = await answer(wr, wr.ids[0], NOW);
    const reported = await att.reportItem(wr.userId, wr.ids[1], { reason: "unclear" }, sec(6));
    check("„Melden & überspringen“ on the last servable item lifts the hold too", reported.ok && ms((await taskOf(r1.response.attempt.id)).notBefore) === sec(6).getTime(),
      (await taskOf(r1.response.attempt.id)).notBefore);

    const w3 = await world("eight", COALESCE + 2);
    const held: string[] = [];
    for (let i = 0; i < COALESCE - 1; i++) held.push((await answer(w3, w3.ids[i], sec(i))).response.attempt.id);
    const probe = await hold.heldGradeTask(w3.userId, { key: "gr:probe", role: "grader_micro", priorityClass: 0, input: {} }, sec(COALESCE - 1));
    check("with microCoalesce − 1 held, the next task is the batch's last: not held, and choosing it lifts nothing yet (the lift follows its enqueue)",
      probe.full && probe.task.notBefore === undefined && (await hold.heldGrades(w3.userId, sec(COALESCE - 1), "waiting")) === COALESCE - 1);
    held.push((await answer(w3, w3.ids[COALESCE - 1], sec(COALESCE - 1))).response.attempt.id);
    const rows3 = await Promise.all(held.map(taskOf));
    check(`the ${COALESCE}th held answer reaches microCoalesce: it is not held, the ${COALESCE - 1} before it lifted to its now`,
      COALESCE === 8 && rows3.slice(0, -1).every((t) => ms(t.notBefore) === sec(COALESCE - 1).getTime()) && rows3[COALESCE - 1].notBefore === null,
      rows3.map((t) => ms(t.notBefore)));
    const c9 = await answer(w3, w3.ids[COALESCE], sec(20));
    check("…the next answer is held again (a fresh batch)", ms((await taskOf(c9.response.attempt.id)).notBefore) === sec(20).getTime() + HOLD);

    const w4 = await world("end", 4);
    const d1 = await answer(w4, w4.ids[0], NOW);
    await prisma.conceptTask.create({
      data: { runId: (await taskOf(d1.response.attempt.id)).runId, userId: w4.userId, key: "gr:parked", role: "grader_micro", priorityClass: 0, status: "parked", parkCount: 1, notBefore: sec(900), input: "{}" },
    });
    await rs.endRunde(w4.userId, w4.rundeId, sec(8));
    const parked = await prisma.conceptTask.findFirstOrThrow({ where: { userId: w4.userId, key: "gr:parked" } });
    check("a Runde's end lifts his holds to the end (the route's kick drains them); a parked micro task keeps its own wait",
      ms((await taskOf(d1.response.attempt.id)).notBefore) === sec(8).getTime() && ms(parked.notBefore) === sec(900).getTime());

    // §3 spacing
    console.log("§3 a slot's gap counts only the items he can be served (D5)");
    const w5 = await world("gap", 7);
    const [i1, i2, i3, i4, i5, i6, i7] = w5.ids;
    await answer(w5, i1, NOW);
    check("first answer (gap 3): its tentative slot after three servable items", (await queueOf(w5.rundeId)).join() === [i2, i3, i4, i1, i5, i6, i7].join());
    await answer(w5, i2, sec(10));
    check("second answer (gap 4): the pending i1 ahead is passed over, not counted — after i3, i4, i5, i6", (await queueOf(w5.rundeId)).join() === [i3, i4, i1, i5, i6, i2, i7].join(),
      await queueOf(w5.rundeId));
    const third = await answer(w5, i3, sec(20));
    check("third answer (gap 5): fewer servable items remain, so it goes to the end; the view skips the pending head",
      (await queueOf(w5.rundeId)).join() === [i4, i1, i5, i6, i2, i7, i3].join() && third.response.queue[0] === i4);
    const wa = await world("append", 6);
    const [p1, p2, s1, s2, s3, x] = wa.ids;
    await answer(wa, p1, NOW);
    await answer(wa, p2, sec(10));
    const ra = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: wa.rundeId } });
    await prisma.conceptRunde.update({ where: { id: wa.rundeId }, data: { items: JSON.stringify(JSON.parse(ra.items).filter((e: { itemId: string }) => e.itemId !== x)), queue: JSON.stringify([p1, p2, s1, s2, s3]) } });
    const appended = await rq.appendToRunde(wa.userId, wa.rundeId, x, "retry", 2, sec(20));
    check("a RETRY appended 2 items on passes over the two pending ones at the head (stage-2 check, defect 4)", appended && (await queueOf(wa.rundeId)).join() === [p1, p2, s1, s2, x, s3].join(),
      await queueOf(wa.rundeId));

    // §4 no loop after a stop
    console.log("§4 his Runde's grading stopped: an answer is a counted requeue, never an await that comes back for ever (D5)");
    const w6 = await world("stop", 6);
    const e1 = await answer(w6, w6.ids[1], NOW);
    await cancelRunTasks((await taskOf(e1.response.attempt.id)).runId, sec(1));
    const k = w6.ids[0];
    const trail: { status: string; inQueue: boolean; count: number }[] = [];
    for (let n = 0; n <= SPENT; n++) {
      const r = await answer(w6, k, sec(10 + n * 10));
      const row = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: r.response.attempt.id } });
      trail.push({ status: row.status, inQueue: (await queueOf(w6.rundeId)).includes(k), count: (await requeuesOf(w6.rundeId)).find((x) => x.itemId === k)?.count ?? 0 });
    }
    check(`each answer lands ungraded (its task cancelled) and counts one requeue; after ${SPENT} it leaves the Runde („Morgen wieder“)`,
      SPENT === 4 && trail.every((t) => t.status === "ungraded") && trail.slice(0, SPENT).every((t, n) => t.inQueue && t.count === n + 1)
      && !trail[SPENT].inQueue && trail[SPENT].count === SPENT, trail);
    check("…its task landed cancelled each time, no answer stays pending", (await prisma.conceptTask.count({ where: { userId: w6.userId, key: { startsWith: "gr:" }, status: { not: "cancelled" } } })) === 0
      && (await prisma.conceptAttempt.count({ where: { userId: w6.userId, itemId: k, status: "pending" } })) === 0);

    // the grade fails AFTER he answered (the run's call cap, an unreadable reply, transient errors used up): `finishTask` →
    // `ungradeAttempts` leaves it ungraded, its tentative slot uncounted — served again, it must still run out (defect 2)
    const w7 = await world("fail", 6);
    const f = w7.ids[0];
    const served: { status: string; inQueue: boolean }[] = [];
    for (let n = 0; n <= SPENT; n++) {
      const r = await answer(w7, f, sec(10 + n * 10));
      const t = await taskOf(r.response.attempt.id);
      served.push({ status: r.response.attempt.state, inQueue: (await queueOf(w7.rundeId)).includes(f) });
      await prisma.conceptTask.update({ where: { id: t.id }, data: { status: "failed", finishedAt: sec(12 + n * 10) } });
      await ungradeAttempts([t]);
    }
    check(`each answer waits (pending, an uncounted slot) and its grade then fails; the ${SPENT + 1}th answer has used up maxRequeuesPerUnit and leaves the Runde`,
      served.every((x) => x.status === "pending") && served.slice(0, SPENT).every((x) => x.inQueue) && !served[SPENT].inQueue
      && (await prisma.conceptAttempt.count({ where: { userId: w7.userId, itemId: f, status: "ungraded" } })) === SPENT + 1, served);
  } finally {
    const { prisma } = await import("../src/lib/db");
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall conceptattempts checks passed (the hold, D4/D5)");
}
main().catch((err) => { console.error(err); process.exit(1); });
