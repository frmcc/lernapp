// @suite conceptbatch
/**
 * Konzept-Lernen step 4 — the review fixes: dates that only a later deck read settles, and
 * writer calls that must not pay twice for one slot. Second file of `npm run test:conceptbatch`
 * (tests/test-concept-batch.ts is the first). DB-backed like tests/test-concept-loop.ts
 * (a throwaway SQLite file via `prisma db push`, no dotenv, no Turso); no model is called —
 * an injected `generate` returns canned grader and writer replies. Statistics fixtures only
 * (root rule 12). One user per section, so the sections never see each other's jobs.
 *
 * Pinned:
 *   1. An exam that passes re-plans its module on the next deck read (the key check, design
 *      §3.7 step 2): with a second exam ahead the concept gets that exam's final refresh; with
 *      none a pull the student never answered returns to the ladder; ladderDueDate is never
 *      written; a second read writes nothing; a deleted exam's consumed stamps stay.
 *   2. Reconcile decides a stuck cycle on the day the student answered, not on the day the
 *      deck is read: ladder = grading day + gap, lastGradedAt = the grading instant.
 *   3. Two batches in parallel: the later one's repair leaves the concepts the live one just
 *      decided to that run's own writer call, so each slot is written (and paid for) once.
 *   4. An upload still inside its first-questions call owns its lecture's slots: neither a
 *      batch's repair nor a refill writes them, and the upload's commit 2 saves all of them.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-review-test-"));
  const dbUrl = `file:${path.join(dir, "review.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    // Set BEFORE the first import: src/lib/db.ts picks its adapter at module load.
    process.env.DATABASE_URL = dbUrl;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const days = await import("../src/lib/concepts/concept-days");
    const store = await import("../src/lib/concepts/concept-store");
    const slots = await import("../src/lib/concepts/concept-slots");
    const queries = await import("../src/lib/concepts/concept-queries");
    const { examKeyFor, isoOfDay } = await import("../src/lib/concepts/concept-exam");
    const { decideOutcome } = await import("../src/lib/concepts/concept-ladder");
    const { CARD_VERSION } = await import("../src/lib/concepts/concept-card");
    const batch = await import("../src/lib/grading/concept-batch");
    type NewConcept = import("../src/lib/concepts/concept-store").NewConcept;
    type ConceptCard = import("../src/lib/concepts/concept-card").ConceptCard;
    type ConceptCall = import("../src/lib/quiz/concept-writer").ConceptCall;

    const card = (name: string): ConceptCard => ({
      v: CARD_VERSION, definition: `${name}: Definition für die Statistik-Klausur.`, keyPoints: ["hängt vom Stichprobenumfang ab"],
      evidence: ["Folie 3"], workedExample: "", examRelevance: "Standard", plans: ["abrufen", "erklären", "unterscheiden", "anwenden", "verbinden"], avoid: "",
    });
    const concept = (handle: string, name: string, extra: Partial<NewConcept> = {}): NewConcept => ({
      topic: "T1", handle, name, rank: "A", rankBeforeSameAs: null, kind: "Method", tricky: false, tracked: true, cycleSize: 1, card: card(name), sameAsId: null, ...extra,
    });
    const uploadDay = new Date("2026-03-10T09:00:00Z");
    const u = days.berlinDayNumber(uploadDay);
    const at9 = (day: number) => new Date(days.berlinDateOfDay(day).getTime() + 9 * 3600_000);
    const lecture = (userId: string, uploadId: string, subjectMain: string, concepts: NewConcept[], now = uploadDay) => store.createLectureWithConcepts({
      userId, uploadId, semester: 2, subjectMain, notation: "", language: "german", sourceMaterialContent: null,
      topics: [{ key: "T1", title: `${subjectMain}: Schätzen`, summary: "Punkt- und Intervallschätzung." }], concepts, now,
    });
    const addExam = (userId: string, subjectMain: string, day: number) =>
      prisma.exam.create({ data: { userId, semester: 2, subjectMain, date: new Date(`${isoOfDay(day)}T00:00:00Z`) } });

    // ── 1. an exam passes ────────────────────────────────────────────────────
    console.log("an exam that passes re-plans its module on the next deck read");
    const ana = await prisma.user.create({ data: { email: "ana@review.test" } });
    const E1 = u + 40; // midterm
    const E2 = u + 75; // final, 35 days later
    const E = u + 30; // the only exam of a second module
    const m1 = await lecture(ana.id, "rv-1", "Statistik II", [concept("K1", "Standardfehler")]);
    const m2 = await lecture(ana.id, "rv-2", "Ökonometrie", [concept("K1", "Bestimmtheitsmaß")]);
    const m3 = await lecture(ana.id, "rv-3", "Stochastik", [concept("K1", "Erwartungswert")]);
    await addExam(ana.id, "Statistik II", E1);
    await addExam(ana.id, "Statistik II", E2);
    await addExam(ana.id, "Ökonometrie", E);
    const se = m1.concepts.get("K1")!.id;
    const r2 = m2.concepts.get("K1")!.id;
    const ew = m3.concepts.get("K1")!.id;
    // Stufe 5 after a ladder review inside E1's window: E1's refresh consumed, ladder past E2
    const seLadder = days.berlinDateOfDay(E2 + 20);
    await prisma.concept.update({ where: { id: se }, data: {
      level: 5, cycle: 6, lastOutcome: "up", lastMastery: 85, lastGradedAt: at9(E1 - 5), ladderDueDate: seLadder, nextReviewDate: seLadder,
      examKey: examKeyFor(2, "Statistik II", isoOfDay(E1)), examRefreshDay: days.berlinDateOfDay(E1 - 5), examRefreshedAt: days.berlinDateOfDay(E1 - 5),
    } });
    // a final refresh on E − 7 the student never answered
    const r2Ladder = days.berlinDateOfDay(E + 40);
    await prisma.concept.update({ where: { id: r2 }, data: {
      level: 5, cycle: 6, lastOutcome: "up", lastMastery: 85, lastGradedAt: at9(E - 10), ladderDueDate: r2Ladder, nextReviewDate: days.berlinDateOfDay(E - 7),
      examKey: examKeyFor(2, "Ökonometrie", isoOfDay(E)), examRefreshDay: days.berlinDateOfDay(E - 7),
    } });
    // the exam on u + 50 was deleted after its (extended-window) refresh on u + 38 was
    // consumed: its key and stamp stay while that date is ahead
    const ewLadder = days.berlinDateOfDay(u + 70);
    await prisma.concept.update({ where: { id: ew }, data: {
      level: 4, cycle: 5, lastOutcome: "up", lastMastery: 80, lastGradedAt: at9(u + 38), ladderDueDate: ewLadder, nextReviewDate: ewLadder,
      examKey: examKeyFor(2, "Stochastik", isoOfDay(u + 50)), examRefreshedAt: days.berlinDateOfDay(u + 38),
    } });
    const before = await prisma.concept.findUniqueOrThrow({ where: { id: ew } });
    await queries.fetchConceptDeck(ana.id, at9(E1 + 1));
    const k1 = await prisma.concept.findUniqueOrThrow({ where: { id: se } });
    const dayOf = (x: Date | null) => (x ? days.berlinDayNumber(x) : null);
    check("after E1 the concept is planned against E2", k1.examKey === examKeyFor(2, "Statistik II", isoOfDay(E2)), String(k1.examKey));
    const refresh = dayOf(k1.examRefreshDay);
    check("…with E2's final refresh in [E2 − 7, E2 − 1], unconsumed", refresh !== null && refresh >= E2 - 7 && refresh <= E2 - 1 && k1.examRefreshedAt === null, `refresh ${refresh === null ? "none" : refresh - E2}`);
    check("…its next date pulled before the ladder, after today", (dayOf(k1.nextReviewDate) ?? 0) < E2 + 20 && (dayOf(k1.nextReviewDate) ?? 0) > E1 + 1, iso(k1.nextReviewDate));
    check("…and ladderDueDate untouched (root rule 4)", iso(k1.ladderDueDate) === iso(seLadder));
    const k2 = await prisma.concept.findUniqueOrThrow({ where: { id: r2 } });
    check("with no exam left, an unanswered pull returns to the ladder exactly", iso(k2.nextReviewDate) === iso(r2Ladder) && iso(k2.ladderDueDate) === iso(r2Ladder), `${iso(k2.nextReviewDate)} ${iso(k2.ladderDueDate)}`);
    check("…and its exam fields are cleared", k2.examKey === null && k2.examRefreshDay === null);
    const k3 = await prisma.concept.findUniqueOrThrow({ where: { id: ew } });
    check("a deleted exam's consumed refresh keeps its key and stamp (no write)", k3.version === before.version && k3.examKey === before.examKey && iso(k3.examRefreshedAt) === iso(before.examRefreshedAt));
    await queries.fetchConceptDeck(ana.id, at9(E1 + 2));
    const again = await prisma.concept.findMany({ where: { id: { in: [se, r2, ew] } }, select: { id: true, version: true } });
    const was = new Map([[se, k1.version], [r2, k2.version], [ew, k3.version]]);
    check("a second deck read writes nothing", again.every((r) => r.version === was.get(r.id)), again.map((r) => `${r.version}/${was.get(r.id)}`).join(" "));

    // ── 2. reconcile on the grading day ──────────────────────────────────────
    console.log("reconcile decides on the day the student answered");
    const ben = await prisma.user.create({ data: { email: "ben@review.test" } });
    const lb = await lecture(ben.id, "rv-4", "Statistik II", [concept("K1", "Varianz")]);
    const va = lb.concepts.get("K1")!;
    const D = u + 1;
    const gradedAt = new Date(days.berlinDateOfDay(D).getTime() + 20 * 3600_000); // 21:00 Berlin on D
    await prisma.backgroundJob.create({ data: { id: "rv-b1", userId: ben.id, type: "concept_grade", status: "done", subjectMain: "Statistik II", subjectSub: "Bewertung", createdAt: gradedAt, updatedAt: gradedAt } });
    await prisma.conceptQuestion.create({ data: {
      userId: ben.id, conceptId: va.id, lectureId: va.lectureId, cycle: 1, level: 1, kind: "first", text: "Was misst die Varianz einer Stichprobe?",
      status: "graded", mastery: 90, coreGap: false, claimJobId: "rv-b1", batchId: "rv-b1", gradedAt,
    } });
    await queries.fetchConceptDeck(ben.id, at9(D + 4));
    const kv = await prisma.concept.findUniqueOrThrow({ where: { id: va.id } });
    const dec = decideOutcome({ rank: "A", level: 1, phase: "review", maintenance: 0, lapseCount: 0, lapseStreak: 0, lastOutcome: null }, [{ mastery: 90, coreGap: false }]);
    check("the stuck cycle is decided", kv.lastOutcome === "up" && kv.level === 2 && kv.cycle === 2);
    check("ladder = grading day + gap, both dates", dayOf(kv.ladderDueDate) === D + dec.gapDays && iso(kv.nextReviewDate) === iso(kv.ladderDueDate), `ladder D${(dayOf(kv.ladderDueDate) ?? 0) - D >= 0 ? "+" : ""}${(dayOf(kv.ladderDueDate) ?? 0) - D}, gap ${dec.gapDays}`);
    check("lastGradedAt = the grading instant", iso(kv.lastGradedAt) === iso(gradedAt), iso(kv.lastGradedAt));

    // ── 3. two batches in parallel ───────────────────────────────────────────
    console.log("two batches in parallel pay once per slot");
    const textOf = (c: ConceptCall) => c.request.contents.flatMap((m) => m.parts.map((p) => ("text" in p ? p.text : "[image]"))).join("\n");
    const itemsOf = (c: ConceptCall) => [...textOf(c).matchAll(/===ANSWER_ITEM_START===\nQ: (Q\d+)\nCONCEPT: ([^\n]+)/g)].map((m) => m[1]);
    const slotsOf = (c: ConceptCall) => [...textOf(c).matchAll(/ITEM: (S\d+)\nCONCEPT: ([^\n]+)\n/g)].map((m) => ({ item: m[1], concept: m[2] }));
    const graderReply = (c: ConceptCall) => itemsOf(c).map((q) => `===ASSESSMENT_START===\nQ: ${q}\nMASTERY: 90\nCORE_GAP: nein\nPROBLEM: nein\nALSO: -\nNEXT_FOCUS: die Rolle von n\nFEEDBACK:\n- Geschätzte Beherrschung dieser Aufgabe: 90 %\n===ASSESSMENT_END===`).join("\n")
      + "\n===BATCH_SUMMARY_START===\nSolide.\n===BATCH_SUMMARY_END===";
    let written = 0;
    const writerReply = (c: ConceptCall) => slotsOf(c).map((s) => {
      written++;
      return `===QUESTION_START===\nITEM: ${s.item}\nSLOT: 1\nOPERATION: Erklärung (in eigenen Worten)\nANGLE: Zahlenbeispiel ${written}\nALSO: -\nEXPECTED:\n- nennt n\nTEXT: Rechne mit einer Stichprobe vom Umfang n = ${20 + written * 7} vor, was ${s.concept} hier aussagt, und begründe jeden Schritt (Variante ${written}).\n===QUESTION_END===`;
    }).join("\n");
    const cleo = await prisma.user.create({ data: { email: "cleo@review.test", tokenBalance: 100 } });
    const lc = await lecture(cleo.id, "rv-5", "Statistik II", [concept("K1", "Standardfehler"), concept("K3", "p-Wert")]);
    const cid = (h: string) => lc.concepts.get(h)!.id;
    await store.saveFirstQuestions(cleo.id, [
      { conceptId: cid("K1"), slot: 1, text: "Q-K1: Wie hängt der Standardfehler des Mittelwerts von n ab?", expected: ["n"], operation: null, angle: "" },
      { conceptId: cid("K3"), slot: 1, text: "Q-K3: Was bedeutet ein p-Wert von 0,03 in einem t-Test?", expected: ["p"], operation: null, angle: "" },
    ]);
    const firstQ = async (h: string) => (await prisma.conceptQuestion.findFirstOrThrow({ where: { conceptId: cid(h) } })).id;
    const request = async (h: string) => {
      const n = batch.normalizeGradeRequest({ answers: [{ questionId: await firstQ(h), text: "Mit Wurzel aus n wird er kleiner." }], language: "german" });
      if (!n.ok) throw new Error("bad request");
      return n.value;
    };
    const g1 = at9(u + 1);
    let reached!: () => void;
    const inWriter = new Promise<void>((r) => { reached = r; });
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const calls1: ConceptCall[] = [];
    const calls2: ConceptCall[] = [];
    const run1 = batch.runConceptBatch({
      userId: cleo.id, request: await request("K1"), now: g1, cancelCheck: () => async () => {},
      generate: async (c) => {
        calls1.push(c); c.onSpend(1);
        if (c.stepLabel === "concept_grade") return graderReply(c);
        reached(); await gate; return writerReply(c);
      },
    });
    await inWriter; // batch 1 decided K1 and is inside its writer call
    const res2 = await batch.runConceptBatch({
      userId: cleo.id, request: await request("K3"), now: g1, cancelCheck: () => async () => {},
      generate: async (c) => { calls2.push(c); c.onSpend(1); return c.stepLabel === "concept_grade" ? graderReply(c) : writerReply(c); },
    });
    release();
    const res1 = await run1;
    const names = (calls: ConceptCall[]) => calls.filter((c) => c.stepLabel === "concept_questions").flatMap((c) => slotsOf(c).map((s) => s.concept));
    check("both batches end done", res1.status === "done" && res2.status === "done", `${res1.status} ${res2.status}`);
    check("the live batch writes its own decided concept", names(calls1).join() === "Standardfehler", names(calls1).join());
    check("the later batch writes only its own, no repair of the live batch's concept", names(calls2).join() === "p-Wert", names(calls2).join());
    check("one cycle-2 question per concept, none missing", (await prisma.conceptQuestion.count({ where: { userId: cleo.id, cycle: 2 } })) === 2 && res1.missing === 0 && res2.missing === 0);

    // ── 4. an upload inside its first-questions call ─────────────────────────
    console.log("an upload still writing its first questions owns its slots");
    const dora = await prisma.user.create({ data: { email: "dora@review.test", tokenBalance: 100 } });
    const now = new Date();
    const uploadJob = await prisma.backgroundJob.create({ data: { userId: dora.id, type: "concept_upload", status: "processing", subjectMain: "Statistik II", subjectSub: "VL 5" } });
    const ended = await prisma.backgroundJob.create({ data: { userId: dora.id, type: "concept_upload", status: "done", subjectMain: "Statistik II", subjectSub: "VL 4" } });
    const running = await lecture(dora.id, uploadJob.id, "Statistik II", [concept("K1", "Regressionskoeffizient"), concept("K2", "Bestimmtheitsmaß")], now);
    const finished = await lecture(dora.id, ended.id, "Statistik II", [concept("K1", "Residuum")], now);
    const runningIds = new Set([...running.concepts.values()].map((c) => c.id));
    const repair = await slots.collectWriterSlots(dora.id, { decidedConceptIds: [], promotedConceptIds: [], voidSlots: [], now });
    check("a batch's repair skips the uploading lecture", !repair.targets.some((t) => runningIds.has(t.conceptId)), repair.targets.map((t) => t.conceptId).join());
    const refill = await slots.collectDebtSlots(dora.id, { now });
    check("a refill skips it too", !refill.targets.some((t) => runningIds.has(t.conceptId)), refill.targets.map((t) => t.conceptId).join());
    check("…while the debt of a finished upload is still written", refill.targets.some((t) => t.conceptId === finished.concepts.get("K1")!.id));
    const saved = await store.saveFirstQuestions(dora.id, [...runningIds].map((conceptId) => ({
      conceptId, slot: 1, text: "Upload-Frage: Was misst dieser Kennwert in einer Regression mit n = 50?", expected: ["e"], operation: null, angle: "",
    })));
    check("the upload's commit 2 saves every first question", saved.saved === 2 && saved.duplicate === 0, JSON.stringify(saved));

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall concept review checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
