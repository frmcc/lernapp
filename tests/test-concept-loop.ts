// @suite conceptstore
/**
 * Konzept-Lernen step 4 — the daily loop on the database: claim, commit A, the writer's slots
 * and commit B, the self-healing sweeps, the exam recompute and the deck. Second file of
 * `npm run test:conceptstore` (the step-3 cases stay in tests/test-concept-store.ts).
 *
 * Offline, DB-backed like tests/test-concept-store.ts (throwaway SQLite via `prisma db push`,
 * no dotenv, no Turso, no LLM call). Statistics fixtures only (root rule 12).
 *
 * What is pinned, and why it matters:
 *   1. Only due, open, current-cycle questions are claimable: a pre-written question of a
 *      concept that is not due yet never is (owner decision 3).
 *   2. Commit A decides a 1-slot cycle (pass → up, BOTH dates, root rule 4), lets a 2-slot
 *      cycle wait for its sibling, sends a failed cycle into relearn with the lapse gap, and
 *      writes one ReviewLog row per lecture with source "concepts".
 *   3. A void question leaves slot debt and costs no lapse; the writer refills it at rev + 1,
 *      and a second save of that slot is ignored (P2002).
 *   4. applyCycleOutcome is idempotent: a second call reads the outcome back, writes nothing.
 *   5. Claims are released by heartbeat, never by age; a killed batch is refunded only when
 *      no grade of it persisted, never on a stop.
 *   6. The exam recompute pulls a concept and deleting the exam restores next === ladder.
 *   7. The deck never carries EXPECTED nor a question of a concept that is not due.
 *   8. Ride-along scores promote a B concept (tracked at Stufe 1, due tomorrow, no question),
 *      and a SAME_AS repeat's weak rides shorten its tracked target instead (both dates).
 *   9. A stop pressed during a grader call lands before commit A: nothing graded, no refund.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : String(d));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-loop-test-"));
  const dbUrl = `file:${path.join(dir, "loop.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    // Set BEFORE the first import: src/lib/db.ts picks its adapter at module load.
    process.env.DATABASE_URL = dbUrl;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const days = await import("../src/lib/concepts/concept-days");
    const store = await import("../src/lib/concepts/concept-store");
    const grades = await import("../src/lib/concepts/concept-grades");
    const { commitGrades, reviewLevel } = await import("../src/lib/concepts/concept-commit");
    const slots = await import("../src/lib/concepts/concept-slots");
    const sweeps = await import("../src/lib/concepts/concept-sweeps");
    const { recomputeConceptSchedule } = await import("../src/lib/concepts/concept-schedule");
    const queries = await import("../src/lib/concepts/concept-queries");
    const { CARD_VERSION } = await import("../src/lib/concepts/concept-card");
    type NewConcept = import("../src/lib/concepts/concept-store").NewConcept;
    type GradeEntry = import("../src/lib/concepts/concept-commit").GradeEntry;

    type ConceptCard = import("../src/lib/concepts/concept-card").ConceptCard;
    const card = (name: string): ConceptCard => ({
      v: CARD_VERSION, definition: `${name}: Definition für die Statistik-Klausur.`, keyPoints: ["hängt vom Stichprobenumfang ab"],
      evidence: ["Folie 3"], workedExample: "", examRelevance: "Standard", plans: ["abrufen", "erklären", "unterscheiden", "anwenden", "verbinden"], avoid: "",
    });
    const concept = (topic: string, handle: string, name: string, rank: "A" | "B" | "C", extra: Partial<NewConcept> = {}): NewConcept => ({
      topic, handle, name, rank, rankBeforeSameAs: null, kind: "Method", tricky: false, tracked: rank === "A", cycleSize: 1, card: card(name), sameAsId: null, ...extra,
    });
    const alice = await prisma.user.create({ data: { email: "alice@loop.test", tokenBalance: 100 } });
    const bob = await prisma.user.create({ data: { email: "bob@loop.test" } });
    const uploadDay = new Date("2026-03-10T09:00:00Z");
    const g1 = new Date("2026-03-11T09:00:00Z"); // Berlin 11 March: the first questions are due
    const d = days.berlinDayNumber(g1);
    const at9 = (day: number) => new Date(days.berlinDateOfDay(day).getTime() + 9 * 3600_000); // a study day starts 04:00
    const up = await store.createLectureWithConcepts({
      userId: alice.id, uploadId: "up-1", semester: 2, subjectMain: "Statistik II", notation: "", language: "german", sourceMaterialContent: null,
      topics: [{ key: "T1", title: "Schätzen", summary: "Punkt- und Intervallschätzung." }, { key: "T2", title: "Testen", summary: "Hypothesentests." }],
      concepts: [
        concept("T1", "K1", "Standardfehler", "A", { partners: ["K4"] }),
        concept("T1", "K2", "Konfidenzintervall", "A", { tricky: true, cycleSize: 2 }),
        concept("T1", "K4", "Stichprobenverteilung", "B"),
        concept("T2", "K3", "p-Wert", "A"),
        concept("T2", "K6", "Teststärke", "C"),
      ],
      now: uploadDay,
    });
    const id = (h: string) => up.concepts.get(h)!.id;
    const q = (h: string, slot: 1 | 2, text: string) => ({ conceptId: id(h), slot, text, expected: [`GEHEIM-${h}-${slot}`], operation: "explanation", angle: "" });
    await store.saveFirstQuestions(alice.id, [
      q("K1", 1, "Q-K1: Wie hängt der Standardfehler des Mittelwerts von n ab?"),
      q("K2", 1, "Q-K2a: Was sagt ein 95-%-Konfidenzintervall über den Parameter aus?"),
      q("K2", 2, "Q-K2b: Warum wird ein Konfidenzintervall mit wachsendem n schmaler?"),
      q("K3", 1, "Q-K3: Was bedeutet ein p-Wert von 0,03 in einem t-Test?"),
    ]);
    const qid = async (h: string, slot = 1, cycle = 1) => (await prisma.conceptQuestion.findFirstOrThrow({ where: { conceptId: id(h), slot, cycle }, orderBy: { rev: "desc" } })).id;
    const row = (h: string) => prisma.concept.findUniqueOrThrow({ where: { id: id(h) } });
    const newBatch = async (bid: string, at: Date, jobStatus = "processing", beatAgoMs = 0, spent = 0) => {
      await prisma.conceptBatch.create({ data: { id: bid, userId: alice.id, spent, createdAt: at } });
      await prisma.backgroundJob.create({ data: { id: bid, userId: alice.id, type: "concept_grade", status: jobStatus, subjectMain: "Statistik II", subjectSub: "Bewertung", createdAt: at, updatedAt: new Date(at.getTime() - beatAgoMs) } });
    };
    const grade = (questionId: string, mastery: number, extra: Partial<GradeEntry> = {}): GradeEntry => ({
      questionId, answerText: "Antwort zur Varianz", mastery, coreGap: false, coreGapNote: "", problem: false, also: {}, nextFocus: "", feedback: "Geschätzte Beherrschung dieser Aufgabe: gut", ...extra,
    });

    // ── 1. claim ─────────────────────────────────────────────────────────────
    console.log("claim");
    await newBatch("b0", uploadDay);
    const early = await grades.claimQuestions(alice.id, "b0", [await qid("K1")], uploadDay);
    check("a question of a concept that is not due yet is never claimable", early.questions.length === 0 && (await prisma.conceptQuestion.count({ where: { status: "grading" } })) === 0);
    await newBatch("b1", g1);
    const claim = await grades.claimQuestions(alice.id, "b1", [await qid("K3"), await qid("K1"), await qid("K2", 1)], g1);
    check("due open questions are claimed, in request order", claim.questions.map((x) => x.concept.handle).join() === "K3,K1,K2", claim.questions.map((x) => x.concept.handle).join());
    check("the claim carries card, expected and the lecture context", claim.questions[1].expected[0] === "GEHEIM-K1-1" && claim.questions[1].concept.card.definition.startsWith("Standardfehler") && claim.lectures.length === 2);
    const b1 = await prisma.conceptBatch.findUniqueOrThrow({ where: { id: "b1" } });
    check("the batch row records the claimed ids", JSON.parse(b1.questionIds).length === 3 && b1.questionCount === 3);
    const again = await grades.claimQuestions(alice.id, "b9", [await qid("K1")], g1);
    check("a claimed question cannot be claimed twice", again.questions.length === 0);
    check("another user claims nothing", (await grades.claimQuestions(bob.id, "b8", [await qid("K2", 2)], g1)).questions.length === 0);

    // ── 2. commit A ──────────────────────────────────────────────────────────
    console.log("commit A");
    const k2a = await qid("K2", 1);
    const res = await commitGrades({
      userId: alice.id, batchId: "b1", language: "german", model: "fake", summary: "Solide Grundlagen.",
      graded: [grade(await qid("K1"), 90), grade(k2a, 85), grade(await qid("K3"), 40, { coreGap: true, coreGapNote: "verwechselt p-Wert mit Fehlerwahrscheinlichkeit" })],
      released: [], now: g1,
    });
    const k1 = await row("K1");
    const up3 = days.berlinDateOfDay(d + 3);
    check("pass on a 1-slot cycle → up to Stufe 2, next cycle", k1.level === 2 && k1.cycle === 2 && k1.lastOutcome === "up" && k1.lastMastery === 90 && k1.version === 1);
    check("…both dates on g + 3 (root rule 4)", iso(k1.ladderDueDate) === iso(up3) && iso(k1.nextReviewDate) === iso(up3), `${iso(k1.ladderDueDate)} ${iso(k1.nextReviewDate)}`);
    const k2 = await row("K2");
    check("a 2-slot cycle waits for its sibling", k2.cycle === 1 && k2.level === 1 && k2.version === 0 && res.outcomes.find((o) => o.conceptId === k2.id)?.outcome === null);
    const k3 = await row("K3");
    check("fail with a core gap → lapse, relearn, back in 1 day", k3.phase === "relearn" && k3.lapseCount === 1 && k3.level === 1 && iso(k3.ladderDueDate) === iso(days.berlinDateOfDay(d + 1)) && k3.lastGapNote?.includes("verwechselt") === true);
    check("only the cycles this call decided are listed", res.decidedConceptIds.sort().join() === [id("K1"), id("K3")].sort().join() && res.graded === 3);
    const logs = await prisma.reviewLog.findMany({ where: { userId: alice.id }, orderBy: { subjectSub: "asc" } });
    check("one ReviewLog row per lecture, source concepts, itemId = lecture", logs.length === 2 && logs.every((l) => l.source === "concepts") && logs.some((l) => l.itemId === up.concepts.get("K1")!.lectureId));
    const schaetzen = logs.find((l) => l.subjectSub === "Schätzen")!;
    const testen = logs.find((l) => l.subjectSub === "Testen")!;
    check("level = Stufe − 1, passed by the lecture mean and core gap", schaetzen.level === 0 && schaetzen.passed && !testen.passed && reviewLevel({ level: 5, maintenance: 1 }) === 5);
    check("the log text is code-built and carries the summary", (schaetzen.feedback ?? "").includes("• Standardfehler (Stufe 1→2): 90 % — aufgestiegen") && (schaetzen.feedback ?? "").includes("Solide Grundlagen.") && (schaetzen.feedback ?? "").length <= 1500);
    const b1after = await prisma.conceptBatch.findUniqueOrThrow({ where: { id: "b1" } });
    check("the batch is graded with its outcomes", b1after.status === "graded" && b1after.gradedCount === 3 && JSON.parse(b1after.outcomes).length === 3);
    const dup = await commitGrades({ userId: alice.id, batchId: "b1", language: "german", model: "fake", summary: "", graded: [grade(await qid("K1"), 10)], released: [], now: g1 });
    check("a repeated commit changes nothing", dup.graded === 0 && (await row("K1")).version === 1 && (await prisma.reviewLog.count()) === 2);

    // ── 3. idempotent outcome ────────────────────────────────────────────────
    console.log("applyCycleOutcome is idempotent");
    const back = await grades.applyCycleOutcome(alice.id, id("K1"), 1, g1);
    check("a second apply reads the outcome back and writes nothing", back.status === "readBack" && back.outcome === "up" && (await row("K1")).version === 1);
    check("reconcile finds no stuck cycle", (await sweeps.reconcileStuckCycles(alice.id, g1)) === 0);

    // ── 4. void → slot debt → writer ─────────────────────────────────────────
    console.log("void question and the writer");
    await newBatch("b2", g1);
    const k2b = await qid("K2", 2);
    await grades.claimQuestions(alice.id, "b2", [k2b], g1);
    const v = await commitGrades({ userId: alice.id, batchId: "b2", language: "english", model: "fake", summary: "", graded: [grade(k2b, 20, { problem: true })], released: [], now: g1 });
    const k2v = await row("K2");
    check("a void question costs no lapse and decides nothing", v.voided === 1 && v.graded === 0 && k2v.lapseCount === 0 && k2v.cycle === 1 && v.voidSlots[0]?.slot === 2);
    check("…and writes no ReviewLog row", (await prisma.reviewLog.count()) === 2);
    const plan = await slots.collectWriterSlots(alice.id, { decidedConceptIds: res.decidedConceptIds, promotedConceptIds: [], voidSlots: v.voidSlots, now: g1 });
    const t2 = plan.targets.find((t) => t.conceptId === id("K2"));
    check("the void slot is replaced at rev 1", t2?.slot === 2 && t2.rev === 1 && plan.reasons[id("K2")] === "void");
    const t1 = plan.targets.find((t) => t.conceptId === id("K1"));
    const s1 = plan.slots.find((s) => s.item === t1?.item);
    check("the decided concept gets its next cycle at Stufe 2", t1?.cycle === 2 && t1.rev === 0 && t1.level === 2 && t1.kind === "normal");
    check("…with PREVIOUS, LAST_RESULT, its partner and ALSO candidates", !!s1 && s1.previous[0]?.startsWith("Q-K1") && (s1.lastResult ?? "").includes("mastery 90") && s1.partners[0]?.name === "Stichprobenverteilung" && s1.alsoCandidates[0]?.handle === "K4");
    const t3 = plan.targets.find((t) => t.conceptId === id("K3"));
    check("the lapsed concept gets a relearn question without ALSO", t3?.kind === "relearn" && plan.slots.find((s) => s.item === t3.item)?.alsoCandidates.length === 0);
    const written = slots.matchWritten(plan, { questions: plan.targets.filter((t) => t.conceptId !== id("K3")).map((t) => ({ item: t.item, text: `Neu ${t.item}: Erkläre die Rolle der Varianz für ${t.conceptId}.`, expected: ["GEHEIM-neu"], operation: null, angle: "", also: t.conceptId === id("K1") ? ["K4"] : [] })) });
    const saved = await slots.saveWrittenQuestions(alice.id, written.questions, written.debts, { batchId: "b1", now: g1 });
    check("commit B saves each slot, the unwritten one is missing", saved.saved === 2 && saved.missing === 1 && (await row("K3")).writeFailCount === 1);
    const k1next = await prisma.conceptQuestion.findFirstOrThrow({ where: { conceptId: id("K1"), cycle: 2 } });
    check("ALSO handles are stored as concept ids", JSON.parse(k1next.alsoTests)[0] === id("K4"));
    const twice = await slots.saveWrittenQuestions(alice.id, written.questions, [], { now: g1 });
    check("a second save of the same slot is ignored (P2002)", twice.saved === 0 && twice.duplicate === 2);

    // ── 5. the deck ──────────────────────────────────────────────────────────
    console.log("the deck");
    const deck = await queries.fetchConceptDeck(alice.id, g1);
    const wire = JSON.stringify(deck);
    const deckIds = deck.rounds.flatMap((r) => r.questions.map((x) => x.id));
    check("the deck never carries EXPECTED", !wire.includes("GEHEIM") && !wire.includes("expected"));
    check("the pre-written question of a concept not due yet stays hidden", !deckIds.includes(k1next.id) && !wire.includes(k1next.text));
    check("K2's replacement question is due, its graded sibling is not shown", deckIds.length === 1 && deckIds[0] !== k2a && deck.rounds[0].questions[0].conceptId === id("K2"));
    check("answers graded today count against the cap", deck.gradedToday === 4 && deck.dailyCap === 60 && deck.today === "2026-03-11");
    check("upcoming lists tomorrow's relearn and K1 on day 3", deck.upcoming[0].count === 1 && deck.upcoming[2].count === 1 && deck.upcoming.length === 7);
    const view = await queries.fetchBatchAssessment(alice.id, "b1", g1);
    check("the assessment shows grades and next dates", view?.status === "graded" && view.questions.length === 3 && view.questions.every((x) => x.status === "graded") && view.outcomes.find((o) => o.conceptId === id("K1"))?.nextDate === iso(up3));
    check("…never EXPECTED, and a foreign batch reads as absent", !JSON.stringify(view).includes("GEHEIM") && (await queries.fetchBatchAssessment(bob.id, "b1", g1)) === null);
    // the next day's read also sweeps b1/b2 (their jobs stopped beating) to done
    const deck12 = await queries.fetchConceptDeck(alice.id, at9(d + 1));
    check("the next day: K3 is due with question debt", deck12.debt === 1 && deck12.rounds.every((r) => r.questions.every((x) => x.conceptId !== id("K3"))));
    check("another user's deck is empty", (await queries.fetchConceptDeck(bob.id, g1)).rounds.length === 0);

    // ── 6. heartbeat and stale batches ───────────────────────────────────────
    console.log("stale claims and batches");
    const g4 = at9(d + 3); // 14 March, 09:00: K1 is due again
    const k1q2 = k1next.id;
    await newBatch("dead", new Date(g4.getTime() + 3600_000), "processing", 11 * 60_000, 5);
    await grades.claimQuestions(alice.id, "dead", [k1q2], new Date(g4.getTime() + 3600_000));
    const later = new Date(g4.getTime() + 3600_000);
    const live = await prisma.backgroundJob.create({ data: { userId: alice.id, type: "concept_grade", status: "processing", subjectMain: "x", updatedAt: new Date(later.getTime() - 2 * 60_000) } });
    const k2reclaim = await prisma.conceptQuestion.findFirstOrThrow({ where: { conceptId: id("K2"), slot: 2, rev: 1 } });
    await prisma.conceptQuestion.update({ where: { id: k2reclaim.id }, data: { status: "grading", claimJobId: live.id } });
    const freed = await sweeps.releaseStaleClaims(alice.id, later);
    const k1q = await prisma.conceptQuestion.findUniqueOrThrow({ where: { id: k1q2 } });
    check("a claim of a job without heartbeat for 11 min is released", freed === 1 && k1q.status === "open" && k1q.claimJobId === null);
    check("a live run's claim stays", (await prisma.conceptQuestion.findUniqueOrThrow({ where: { id: k2reclaim.id } })).status === "grading");
    await prisma.conceptQuestion.update({ where: { id: k2reclaim.id }, data: { status: "open", claimJobId: null } });
    await newBatch("dead-graded", later, "processing", 11 * 60_000, 7);
    await prisma.conceptQuestion.update({ where: { id: k2a }, data: { batchId: "dead-graded" } });
    await newBatch("stopped", later, "cancelled", 11 * 60_000, 3);
    const before = (await prisma.user.findUniqueOrThrow({ where: { id: alice.id } })).tokenBalance;
    const swept = await sweeps.sweepStaleBatches(alice.id, later);
    const after = (await prisma.user.findUniqueOrThrow({ where: { id: alice.id } })).tokenBalance;
    const st = async (bid: string) => (await prisma.conceptBatch.findUniqueOrThrow({ where: { id: bid } })).status;
    check("a killed batch with zero grades → error and refunded", (await st("dead")) === "error" && after - before === 5 && swept.refunded === 1, `${after - before}`);
    check("…with a refund row concept_grade_refund", (await prisma.tokenUsageLog.count({ where: { userId: alice.id, action: "concept_grade_refund" } })) === 1);
    check("a killed batch with a persisted grade → error, no refund", (await st("dead-graded")) === "error");
    // b0 (claimed nothing) was already swept to error by the first deck read
    check("a stopped run → cancelled, never refunded", (await st("stopped")) === "cancelled" && swept.errored === 3 && (await st("b0")) === "error");
    check("its job row becomes error", (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: "dead" } })).status === "error");
    check("a graded batch whose job stopped beating → done with its missing slots", (await st("b1")) === "done" && (await prisma.conceptBatch.findUniqueOrThrow({ where: { id: "b1" } })).missing === 1);

    // ── 7. ride-along promotion ──────────────────────────────────────────────
    console.log("ride-along promotion");
    await prisma.concept.update({ where: { id: id("K4") }, data: { rideScores: JSON.stringify([{ at: d, score: 30, questionId: "x" }]) } });
    await newBatch("b3", later);
    await grades.claimQuestions(alice.id, "b3", [k1q2], later);
    const r3 = await commitGrades({ userId: alice.id, batchId: "b3", language: "german", model: "fake", summary: "", graded: [grade(k1q2, 88, { also: { K4: 40 } })], released: [], now: later });
    const k4 = await row("K4");
    const tomorrow4 = days.studyTomorrow(later);
    check("two weak rides of three promote the B concept", r3.promotedConceptIds[0] === id("K4") && k4.tracked && k4.trackedReason === "promoted" && k4.level === 1 && k4.rideScores === "[]");
    check("…due tomorrow on both dates, shown on the primary's outcome", iso(k4.ladderDueDate) === iso(tomorrow4) && iso(k4.nextReviewDate) === iso(tomorrow4) && r3.outcomes[0].promoted[0]?.name === "Stichprobenverteilung");
    check("…as question debt for the batch's writer", (await slots.collectWriterSlots(alice.id, { decidedConceptIds: [], promotedConceptIds: r3.promotedConceptIds, voidSlots: [], repairLimit: 0, now: later })).targets.some((t) => t.conceptId === id("K4") && t.kind === "first" && t.level === 1));

    // ── 8. exam recompute ────────────────────────────────────────────────────
    console.log("exam recompute");
    const k1e = await row("K1"); // Stufe 3 now, ladder 7 days out (load-levelled)
    const ladder = k1e.ladderDueDate!;
    const examDay = days.berlinDayNumber(ladder) - 1;
    const exam = await prisma.exam.create({ data: { userId: alice.id, semester: 2, subjectMain: "Statistik II", date: new Date(`${days.yyyymmddOfDay(examDay).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3")}T08:00:00Z`) } });
    const rec = await recomputeConceptSchedule(alice.id, 2, "Statistik II", later);
    const pulled = await row("K1");
    check("a ladder at or after the exam gets a final refresh before it", rec.rescheduled >= 1 && pulled.nextReviewDate! < ladder && iso(pulled.ladderDueDate) === iso(ladder) && pulled.examKey?.startsWith("2|Statistik II@") === true);
    check("the refresh lies in the final window", days.berlinDayNumber(pulled.nextReviewDate!) >= examDay - 7 && days.berlinDayNumber(pulled.nextReviewDate!) <= examDay - 1);
    await prisma.exam.delete({ where: { id: exam.id } });
    await recomputeConceptSchedule(alice.id, 2, "Statistik II", later);
    const restored = await row("K1");
    check("deleting the exam restores next === ladder exactly", restored.nextReviewDate!.getTime() === ladder.getTime() && restored.ladderDueDate!.getTime() === ladder.getTime() && restored.examRefreshDay === null);

    // ── 9. SAME_AS shortening ────────────────────────────────────────────────
    console.log("SAME_AS shortening");
    const up2 = await store.createLectureWithConcepts({
      userId: alice.id, uploadId: "up-2", semester: 2, subjectMain: "Statistik II", notation: "", language: "german", sourceMaterialContent: null,
      topics: [{ key: "T1", title: "Schätzen II", summary: "" }],
      concepts: [concept("T1", "K1", "Standardfehler des Mittelwerts", "B", { rankBeforeSameAs: "A", sameAsId: id("K1") }), concept("T1", "K2", "Varianz", "A")],
      now: later,
    });
    const rep = up2.concepts.get("K1")!.id;
    await prisma.concept.update({ where: { id: rep }, data: { rideScores: JSON.stringify([{ at: d, score: 30, questionId: "x" }]) } });
    const k2open = (await prisma.conceptQuestion.findFirstOrThrow({ where: { conceptId: id("K2"), slot: 2, rev: 1 } })).id;
    await prisma.conceptQuestion.update({ where: { id: k2open }, data: { alsoTests: JSON.stringify([rep]) } });
    await newBatch("b4", later);
    await grades.claimQuestions(alice.id, "b4", [k2open], later);
    await commitGrades({ userId: alice.id, batchId: "b4", language: "german", model: "fake", summary: "", graded: [grade(k2open, 85, { also: { K1: 20 } })], released: [], now: later });
    const target = await row("K1");
    const short = days.berlinDateOfDay(days.studyDayNumber(later) + 1);
    check("a repeat's weak rides shorten its tracked target's ladder, both dates", iso(target.ladderDueDate) === iso(short) && iso(target.nextReviewDate) === iso(short));
    check("…clear the repeat's ride scores and never track the repeat", (await prisma.concept.findUniqueOrThrow({ where: { id: rep } })).rideScores === "[]" && !(await prisma.concept.findUniqueOrThrow({ where: { id: rep } })).tracked);
    check("…and the finished 2-slot cycle is decided", (await row("K2")).cycle === 2 && (await row("K2")).lastMastery === 85);

    // ── 10. a stop pressed WHILE a grader call runs
    console.log("stop during a grader call");
    const { runConceptBatch } = await import("../src/lib/grading/concept-batch");
    const { PipelineCancelledError } = await import("../src/lib/jobs/pipeline-cancel");
    const k4s = await row("K4");
    const k4q = await prisma.conceptQuestion.create({ data: { userId: alice.id, conceptId: k4s.id, lectureId: k4s.lectureId, cycle: k4s.cycle, level: 1, text: "Was ist die Stichprobenverteilung?" } });
    let press = 0;
    const stopRun = (n: number, reply: string) => runConceptBatch({
      userId: alice.id, now: at9(days.berlinDayNumber(k4s.nextReviewDate!)), request: { answers: [{ questionId: k4q.id, text: "Verteilung von x̄" }], images: [], language: "german" },
      generate: async (c) => { c.onSpend(2); if (--n === 0) press = 1; return reply; },
      cancelCheck: () => async () => { if (press) throw new PipelineCancelledError("german"); },
    });
    const refunds = () => prisma.tokenUsageLog.count({ where: { action: "concept_grade_refund" } });
    const r0 = await refunds();
    const m1 = await stopRun(1, "===ASSESSMENT_START===\nQ: Q1\nMASTERY: 95\nCORE_GAP: nein\nPROBLEM: nein\nALSO: -\nNEXT_FOCUS: -\nFEEDBACK:\n- gut\n===ASSESSMENT_END===");
    const k4a = await prisma.conceptQuestion.findUniqueOrThrow({ where: { id: k4q.id } });
    check("a stop pressed during the grader call lands before commit A: nothing graded", m1.status === "cancelled" && k4a.status === "open" && k4a.mastery === null && (await row("K4")).version === k4s.version, m1.status);
    press = 0;
    const m2 = await stopRun(2, "kein Format");
    check("…also during the retry: never a refunded error", m2.status === "cancelled" && m2.calls === 2 && m2.refunded === 0 && (await refunds()) === r0, m2.status);

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} concept loop check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll concept loop checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
