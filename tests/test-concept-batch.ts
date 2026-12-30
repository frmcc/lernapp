// @suite conceptbatch
/**
 * Konzept-Lernen step 4 — both runs end to end: `src/lib/grading/concept-batch.ts ›
 * runConceptBatch` and `src/lib/quiz/concept-writer.ts › runQuestionRefill`, with the NDJSON
 * events the routes stream. DB-backed like tests/test-concept-loop.ts (a throwaway SQLite
 * file via `prisma db push`, no dotenv, no Turso); no model is called — an injected
 * `generate` returns canned grader and writer replies. Statistics fixtures (root rule 12).
 *
 * Pinned (one section each): the happy path; superseded; before commit A (stop, one retry,
 * refund); after commit A always done; zero grades persisted; the refill; the request caps.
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

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-batch-test-"));
  const dbUrl = `file:${path.join(dir, "batch.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    // Set BEFORE the first import: src/lib/db.ts picks its adapter at module load.
    process.env.DATABASE_URL = dbUrl;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const store = await import("../src/lib/concepts/concept-store");
    const { CARD_VERSION } = await import("../src/lib/concepts/concept-card");
    const { CONCEPT_GRADE_STEPS, MAX_BATCH_QUESTIONS } = await import("../src/lib/concepts/concept-contract");
    const batch = await import("../src/lib/grading/concept-batch");
    const writer = await import("../src/lib/quiz/concept-writer");
    const { composeGraderPrompt } = await import("../src/lib/grading/concept-grader");
    const { composeWriterPrompt } = await import("../src/lib/quiz/concept-prompt");
    const { PipelineCancelledError } = await import("../src/lib/jobs/pipeline-cancel");
    const { SubscriptionOnlyError } = await import("../src/lib/llm/gemini-retry");
    type NewConcept = import("../src/lib/concepts/concept-store").NewConcept;
    type ConceptCard = import("../src/lib/concepts/concept-card").ConceptCard;
    type ConceptCall = import("../src/lib/quiz/concept-writer").ConceptCall;

    const card = (name: string): ConceptCard => ({
      v: CARD_VERSION, definition: `${name}: Definition für die Statistik-Klausur.`, keyPoints: ["hängt vom Stichprobenumfang ab"],
      evidence: ["Folie 3"], workedExample: "", examRelevance: "Standard", plans: ["abrufen", "erklären", "unterscheiden", "anwenden", "verbinden"], avoid: "",
    });
    const concept = (topic: string, handle: string, name: string, rank: "A" | "B" | "C", extra: Partial<NewConcept> = {}): NewConcept => ({
      topic, handle, name, rank, rankBeforeSameAs: null, kind: "Method", tricky: false, tracked: rank === "A", cycleSize: 1, card: card(name), sameAsId: null, ...extra,
    });
    const alice = await prisma.user.create({ data: { email: "alice@batch.test", tokenBalance: 100 } });
    const bob = await prisma.user.create({ data: { email: "bob@batch.test", tokenBalance: 100 } });
    const uploadDay = new Date("2026-03-10T09:00:00Z");
    const g1 = new Date("2026-03-11T09:00:00Z"); // Berlin 11 March: the first questions are due
    const up = await store.createLectureWithConcepts({
      userId: alice.id, uploadId: "up-1", semester: 2, subjectMain: "Statistik II", notation: "", language: "german", sourceMaterialContent: null,
      topics: [{ key: "T1", title: "Schätzen", summary: "Punkt- und Intervallschätzung." }, { key: "T2", title: "Testen", summary: "Hypothesentests." }],
      concepts: [
        concept("T1", "K1", "Standardfehler", "A", { partners: ["K4"] }),
        concept("T1", "K2", "Konfidenzintervall", "A", { tricky: true, cycleSize: 2 }),
        concept("T1", "K4", "Stichprobenverteilung", "B"),
        concept("T2", "K3", "p-Wert", "A"),
        concept("T2", "K5", "Teststärke", "A"),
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
      q("K5", 1, "Q-K5: Wovon hängt die Teststärke eines Zweistichproben-t-Tests ab?"),
    ]);
    const qid = async (h: string, slot = 1, cycle = 1) => (await prisma.conceptQuestion.findFirstOrThrow({ where: { conceptId: id(h), slot, cycle }, orderBy: { rev: "desc" } })).id;
    const row = (h: string) => prisma.concept.findUniqueOrThrow({ where: { id: id(h) } });

    // ── the fake model ──────────────────────────────────────────────────────
    const textOf = (c: ConceptCall) => c.request.contents.flatMap((m) => m.parts.map((p) => ("text" in p ? p.text : "[image]"))).join("\n");
    const itemsOf = (c: ConceptCall) => [...textOf(c).matchAll(/===ANSWER_ITEM_START===\nQ: (Q\d+)\nCONCEPT: ([^\n]+)/g)].map((m) => ({ q: m[1], concept: m[2] }));
    const slotsOf = (c: ConceptCall) => [...textOf(c).matchAll(/ITEM: (S\d+)\nCONCEPT: ([^\n]+)\nLECTURE: [^\n]+\nLEVEL: (\d)\nKIND: (\w+)/g)]
      .map((m) => ({ item: m[1], concept: m[2], level: Number(m[3]), kind: m[4] }));
    const assessment = (qKey: string, mastery: number, coreGap = false) => `===ASSESSMENT_START===\nQ: ${qKey}\nMASTERY: ${mastery}\nCORE_GAP: ${coreGap ? "ja — verwechselt p-Wert und Alpha" : "nein"}\nPROBLEM: nein\nALSO: -\nNEXT_FOCUS: die Rolle von n\nFEEDBACK:\n- Geschätzte Beherrschung dieser Aufgabe: ${mastery} %\n- Was eine gute Antwort zeigen müsste:\n  - nennt die Wurzel aus n\n===ASSESSMENT_END===`;
    const graderReply = (c: ConceptCall, mastery: Record<string, number>) => itemsOf(c)
      .map((it) => assessment(it.q, mastery[it.concept] ?? 85, (mastery[it.concept] ?? 85) < 50)).join("\n") + "\n===BATCH_SUMMARY_START===\nSolide Grundlagen in der Schätzung.\n===BATCH_SUMMARY_END===";
    let written = 0;
    const writerReply = (c: ConceptCall) => slotsOf(c).map((s) => {
      written++;
      return `===QUESTION_START===\nITEM: ${s.item}\nSLOT: 1\nOPERATION: Erklärung (in eigenen Worten)\nANGLE: Zahlenbeispiel ${written}\nALSO: -\nEXPECTED:\n- nennt n\n- GEHEIM-neu-${written}\nTEXT: Rechne mit einer Stichprobe vom Umfang n = ${20 + written * 7} vor, was ${s.concept} hier aussagt, und begründe jeden Schritt (Variante ${written}).\n===QUESTION_END===`;
    }).join("\n");
    interface Fake { calls: ConceptCall[]; generate: (c: ConceptCall) => Promise<string> }
    const fake = (reply: (c: ConceptCall, n: number) => string | Promise<string>, spend = 5): Fake => {
      const f: Fake = { calls: [], generate: async (c) => { f.calls.push(c); c.onSpend(spend); return reply(c, f.calls.length); } };
      return f;
    };
    const run = async (answers: { questionId: string; text: string }[], f: Fake, opts: { sketches?: { questionId: string; label: string; image: string }[]; cancelCheck?: (jobId: string) => () => Promise<void> } = {}) => {
      const checked = batch.normalizeGradeRequest({ answers, sketches: opts.sketches ?? [], language: "german" });
      if (!checked.ok) throw new Error(`request rejected: ${checked.error}`);
      const events: { event: string; data: Record<string, unknown> }[] = [];
      const result = await batch.runConceptBatch({
        userId: alice.id, request: checked.value, generate: f.generate, now: g1,
        send: (event, data) => events.push({ event, data }), cancelCheck: opts.cancelCheck ?? (() => async () => {}),
      });
      const seq = events.map((e) => (e.event === "progress" ? `p${e.data.step}` : e.event)).join(",");
      return { result, events, seq };
    };
    /** A stop check that throws on its nth call (1-based). */
    const stopAt = (n: number) => () => { let calls = 0; return async () => { if (++calls >= n) throw new PipelineCancelledError("german"); }; };
    const refundRows = () => prisma.tokenUsageLog.findMany({ where: { userId: alice.id, action: "concept_grade_refund" } });

    // ── 1. the happy path ───────────────────────────────────────────────────
    console.log("a graded batch, end to end");
    const k1q = await qid("K1");
    const k3q = await qid("K3");
    const k2a = await qid("K2", 1);
    const happy = fake((c, n) => (n === 1 ? graderReply(c, { Standardfehler: 90, "p-Wert": 40, Konfidenzintervall: 85 }) : writerReply(c)), 5);
    const a = await run([{ questionId: k1q, text: "Der Standardfehler sinkt mit der Wurzel aus n." }, { questionId: k3q, text: "Die Wahrscheinlichkeit, dass H0 stimmt." }, { questionId: k2a, text: "Es überdeckt den Parameter in 95 % der Wiederholungen." }], happy, {
      sketches: [{ questionId: k1q, label: "Skizze 1", image: `data:image/png;base64,${PNG}` }],
    });
    check("events: job, progress 1…5, done", a.seq === "job,p1,p2,p3,p4,p5,done", a.seq);
    check("progress messages are CONCEPT_GRADE_STEPS", a.events.filter((e) => e.event === "progress").every((e) => e.data.message === CONCEPT_GRADE_STEPS.de[(e.data.step as number) - 1]));
    check("the job event carries the batch id", a.events[0].data.jobId === a.result.batchId && !!a.result.batchId);
    check("two calls: grader then writer, with their meters", happy.calls.length === 2 && happy.calls[0].stepLabel === "concept_grade" && happy.calls[1].stepLabel === "concept_questions" && a.result.calls === 2);
    check("every call carries the userId and the run's language", happy.calls.every((c) => c.userId === alice.id && c.language === "german" && typeof c.throwIfCancelled === "function"));
    check("the grader's system prompt is concept_grade + the maths notation + language", happy.calls[0].request.config.systemInstruction === composeGraderPrompt("german"));
    check("the grader sees the answers in claim order as Q1…Q3", itemsOf(happy.calls[0]).map((x) => x.concept).join() === "Standardfehler,p-Wert,Konfidenzintervall");
    const graderText = textOf(happy.calls[0]);
    check("the image follows its answer, captioned with the answer's own label", graderText.includes("Q1 — Skizze 1\n[image]") && !graderText.includes("Skizze 1 1"));
    const writerSlots = slotsOf(happy.calls[1]);
    check("the writer gets the two decided cycles (the waiting sibling has no debt)", writerSlots.length === 2 && writerSlots.some((s) => s.concept === "Standardfehler" && s.level === 2 && s.kind === "normal") && writerSlots.some((s) => s.concept === "p-Wert" && s.kind === "relearn"));
    check("the writer's system prompt holds exactly Stufe 1 + 2 + relearn", happy.calls[1].request.config.systemInstruction === composeWriterPrompt("german", [1, 2], { relearn: true }));
    const bA = await prisma.conceptBatch.findUniqueOrThrow({ where: { id: a.result.batchId! } });
    check("the batch ends done: 3 answered, nothing missing, both calls' spend persisted", bA.status === "done" && bA.gradedCount === 3 && bA.missing === 0 && bA.spent === 10 && !!bA.completedAt, JSON.stringify({ s: bA.status, g: bA.gradedCount, m: bA.missing, sp: bA.spent }));
    check("…with its language and the claimed ids in Q order", bA.language === "german" && JSON.parse(bA.questionIds).join() === [k1q, k3q, k2a].join());
    check("…and the kept image under its label", JSON.parse(bA.sketches ?? "{}")[k1q]?.[0]?.label === "Skizze 1");
    const jobA = await prisma.backgroundJob.findUniqueOrThrow({ where: { id: bA.id } });
    check("the job row IS the batch: concept_grade, modules, Bewertung, itemId, done", jobA.type === "concept_grade" && jobA.subjectMain === "Statistik II" && jobA.subjectSub === "Bewertung" && jobA.itemId === bA.id && jobA.status === "done");
    const k1 = await row("K1");
    const k3 = await row("K3");
    check("K1 passed → Stufe 2, both dates set", k1.level === 2 && k1.cycle === 2 && !!k1.ladderDueDate && !!k1.nextReviewDate);
    check("K3 lapsed → relearn", k3.phase === "relearn" && k3.lapseCount === 1);
    check("K2 waits for its second question", (await row("K2")).cycle === 1);
    const next = await prisma.conceptQuestion.findMany({ where: { userId: alice.id, cycle: 2, status: "open" } });
    check("commit B wrote the next questions at rev 0", next.length === 2 && next.every((x) => x.rev === 0) && next.some((x) => x.conceptId === id("K3") && x.kind === "relearn"));
    check("one ReviewLog row per touched lecture", (await prisma.reviewLog.count({ where: { userId: alice.id, source: "concepts" } })) === 2);
    check("the done message is the push text", a.events.at(-1)?.data.message === "3 Fragen bewertet — 1 aufgestiegen, 1 wiederholen", String(a.events.at(-1)?.data.message));
    check("no event ever carries EXPECTED", !JSON.stringify(a.events).includes("GEHEIM"));

    // ── 2. superseded ───────────────────────────────────────────────────────
    console.log("nothing claimable");
    const none = fake(() => "");
    const s = await run([{ questionId: k1q, text: "noch einmal" }], none);
    check("an already graded question → job, progress 1, superseded; no call", s.seq === "job,p1,superseded" && none.calls.length === 0 && s.result.status === "superseded", s.seq);
    const bS = await prisma.conceptBatch.findUniqueOrThrow({ where: { id: s.result.batchId! } });
    check("…the batch is closed and its job done", bS.status === "cancelled" && (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: bS.id } })).status === "done");

    // ── 3. before commit A ──────────────────────────────────────────────────
    console.log("before commit A: stop, unreadable reply, refund");
    const k5q = await qid("K5");
    const stop1 = fake(() => "");
    const st = await run([{ questionId: k5q, text: "Von n, Effektstärke und Alpha." }], stop1, { cancelCheck: stopAt(2) });
    check("a stop after the claim → job, progress 1, error{cancelled}", st.seq === "job,p1,error" && st.events.at(-1)?.data.cancelled === true && stop1.calls.length === 0, st.seq);
    const k5row = await prisma.conceptQuestion.findUniqueOrThrow({ where: { id: k5q } });
    check("…the claim is released, the batch and job cancelled", k5row.status === "open" && k5row.claimJobId === null && (await prisma.conceptBatch.findUniqueOrThrow({ where: { id: st.result.batchId! } })).status === "cancelled"
      && (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: st.result.batchId! } })).status === "cancelled");

    const balance0 = (await prisma.user.findUniqueOrThrow({ where: { id: alice.id } })).tokenBalance;
    const garbled = fake(() => "Ich finde die Antwort gut.", 4);
    const un = await run([{ questionId: k5q, text: "Von n, Effektstärke und Alpha." }], garbled);
    check("an unreadable reply gets ONE format-reminder retry, then an error", un.seq === "job,p1,p2,error" && garbled.calls.length === 2 && un.result.status === "error", un.seq);
    const lastPart = garbled.calls[1].request.contents[0].parts.at(-1);
    check("…the retry adds the reminder as its last part", !!lastPart && "text" in lastPart && lastPart.text.startsWith("FORMAT:") && garbled.calls[0].request.contents[0].parts.length + 1 === garbled.calls[1].request.contents[0].parts.length);
    const bU = await prisma.conceptBatch.findUniqueOrThrow({ where: { id: un.result.batchId! } });
    const refunds1 = await refundRows();
    check("…the claim is released", (await prisma.conceptQuestion.findUniqueOrThrow({ where: { id: k5q } })).status === "open");
    check("…exactly the persisted spend is refunded", bU.status === "error" && bU.spent === 8 && un.result.refunded === 8 && refunds1.length === 1 && refunds1[0].creditsDeducted === -8
      && (await prisma.user.findUniqueOrThrow({ where: { id: alice.id } })).tokenBalance === balance0 + 8);
    check("…the job ends in error", (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: bU.id } })).status === "error");

    const paidStop = fake(() => "kein Format", 4);
    const ps = await run([{ questionId: k5q, text: "Von n, Effektstärke und Alpha." }], paidStop, { cancelCheck: stopAt(3) });
    const bP = await prisma.conceptBatch.findUniqueOrThrow({ where: { id: ps.result.batchId! } });
    check("a stop after a paid call is never refunded", ps.result.status === "cancelled" && paidStop.calls.length === 1 && bP.spent === 4 && bP.status === "cancelled" && (await refundRows()).length === 1);

    // ── 4. after commit A: always done ──────────────────────────────────────
    console.log("after commit A: the run always ends done");
    const k2b = await qid("K2", 2);
    const broke = fake(async (c) => {
      await prisma.user.update({ where: { id: alice.id }, data: { tokenBalance: 0 } });
      return graderReply(c, { Konfidenzintervall: 95 });
    }, 3);
    const nc = await run([{ questionId: k2b, text: "Weil der Standardfehler mit n sinkt." }], broke);
    await prisma.user.update({ where: { id: alice.id }, data: { tokenBalance: 100 } });
    const bN = await prisma.conceptBatch.findUniqueOrThrow({ where: { id: nc.result.batchId! } });
    check("no credits for the writer → job, p1, p2, p3, p5, done; one call", nc.seq === "job,p1,p2,p3,p5,done" && broke.calls.length === 1, nc.seq);
    check("…the 2-slot cycle is decided and its next slot is missing", (await row("K2")).cycle === 2 && bN.status === "done" && bN.missing >= 1 && nc.result.missing === bN.missing);
    check("…no refund, no write backoff", (await refundRows()).length === 1 && (await row("K2")).writeFailCount === 0);
    check("…and the done message says what is missing", String(nc.events.at(-1)?.data.message).includes("fehl"));

    const aboDown = fake((c, n) => {
      if (n === 1) return graderReply(c, { Teststärke: 88 });
      throw new SubscriptionOnlyError("concept_questions", "agy unavailable");
    }, 2);
    const ab = await run([{ questionId: k5q, text: "Von n, Effektstärke und Alpha." }], aboDown);
    const bAb = await prisma.conceptBatch.findUniqueOrThrow({ where: { id: ab.result.batchId! } });
    check("SubscriptionOnlyError in the writer → still done", ab.seq === "job,p1,p2,p3,p4,p5,done" && ab.result.status === "done" && aboDown.calls.length === 2, ab.seq);
    check("…the writer covered K5 plus the repair of K2's debt; both stay missing", bAb.missing === 2 && slotsOf(aboDown.calls[1]).length === 2);
    check("…a failed call counts no write backoff", (await row("K5")).writeFailCount === 0 && (await row("K2")).writeFailCount === 0);

    // ── 5. every judged answer lost (its lecture deleted mid-run) ──────────
    console.log("zero grades persisted");
    const up2 = await store.createLectureWithConcepts({
      userId: alice.id, uploadId: "up-2", semester: 2, subjectMain: "Statistik II", notation: "", language: "german", sourceMaterialContent: null,
      topics: [{ key: "T1", title: "Lagemaße", summary: "Median und Mittelwert." }], concepts: [concept("T1", "K1", "Median", "A")], now: uploadDay,
    });
    const median = up2.concepts.get("K1")!;
    await store.saveFirstQuestions(alice.id, [{ conceptId: median.id, slot: 1, text: "Q-M: Wann ist der Median robuster als der Mittelwert?", expected: ["GEHEIM-M"], operation: null, angle: "" }]);
    const mq = (await prisma.conceptQuestion.findFirstOrThrow({ where: { conceptId: median.id } })).id;
    const vanish = fake(async (c) => {
      await store.deleteLecture(alice.id, median.lectureId, g1);
      return graderReply(c, { Median: 90 });
    }, 6);
    const va = await run([{ questionId: mq, text: "Bei Ausreißern." }], vanish);
    check("zero grades persisted → error and the spend refunded", va.seq === "job,p1,p2,error" && va.result.refunded === 6 && (await refundRows()).length === 2, va.seq);

    // ── 6. the refill ───────────────────────────────────────────────────────
    console.log("refill");
    const live = await prisma.backgroundJob.create({ data: { userId: alice.id, type: "concept_grade", status: "processing", subjectMain: "Statistik II", subjectSub: "Bewertung" } });
    check("a live grading run → busy, nothing created", (await writer.claimRefillJob(alice.id)).busy === true && (await prisma.backgroundJob.count({ where: { type: "concept_questions" } })) === 0);
    await prisma.backgroundJob.update({ where: { id: live.id }, data: { status: "processing", updatedAt: new Date(Date.now() - 20 * 60 * 1000) } });
    const claim = await writer.claimRefillJob(alice.id);
    check("a stale one (no heartbeat for 20 minutes) is not", claim.busy === false);
    check("a second refill while the first is pending → busy", (await writer.claimRefillJob(alice.id)).busy === true && (await prisma.backgroundJob.count({ where: { type: "concept_questions" } })) === 1);
    check("another user is never blocked by alice's run", (await writer.claimRefillJob(bob.id)).busy === false);
    if (!claim.busy) {
      const rf = fake((c) => writerReply(c), 2);
      const events: string[] = [];
      const r = await writer.runQuestionRefill({ userId: alice.id, jobId: claim.jobId, language: "german", generate: rf.generate, now: g1, throwIfCancelled: async () => {}, send: (e, d) => events.push(e === "progress" ? `p${d.step}` : e) });
      check("the refill writes every debt in one call: job, p1, p2, p3, done", events.join() === "job,p1,p2,p3,done" && rf.calls.length === 1 && rf.calls[0].stepLabel === "concept_questions", events.join());
      check("…K2 and K5 have their next questions", r.saved === 2 && r.missing === 0 && (await prisma.conceptQuestion.count({ where: { conceptId: { in: [id("K2"), id("K5")] }, cycle: 2, status: "open" } })) === 2);
      check("…its job ends done, with the refill's rows", (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: claim.jobId } })).status === "done" && r.message === "2 Fragen geschrieben");
    }
    const again = await writer.claimRefillJob(alice.id);
    if (!again.busy) {
      const idle = fake(() => "");
      const r2 = await writer.runQuestionRefill({ userId: alice.id, jobId: again.jobId, language: "english", generate: idle.generate, now: g1, throwIfCancelled: async () => {} });
      check("no debt → no call, and says so", idle.calls.length === 0 && r2.status === "done" && !r2.called && r2.message === "No question is missing right now");
    } else check("the finished refill no longer blocks", false);

    // ── 7. request caps and texts ───────────────────────────────────────────
    console.log("request caps (copied from /api/grade) and texts");
    const ok = (body: unknown) => batch.normalizeGradeRequest(body);
    const many = Array.from({ length: MAX_BATCH_QUESTIONS + 1 }, (_, i) => ({ questionId: `q${i}`, text: "x" }));
    const r1 = ok({ answers: many });
    check(`more than ${MAX_BATCH_QUESTIONS} answers → 400`, !r1.ok && r1.status === 400);
    const r2 = ok({ answers: [{ questionId: "q1", text: "x".repeat(batch.MAX_ANSWER_CHARS + 1) }] });
    check("an answer over 40,000 characters → 413", !r2.ok && r2.status === 413);
    const r3 = ok({ answers: [{ questionId: "q1", text: "x" }], sketches: [{ questionId: "q1", label: "Skizze 1", image: `data:image/gif;base64,${PNG}` }] });
    check("a GIF → 400", !r3.ok && r3.status === 400);
    const r4 = ok({ answers: [{ questionId: "q1", text: "x" }], sketches: [{ questionId: "q9", label: "Skizze 1", image: PNG }] });
    check("an image of an unanswered question → 400", !r4.ok && r4.status === 400);
    const r5 = ok({ answers: [{ questionId: "q1", text: "x" }], sketches: [{ questionId: "q1", label: "Skizze 1", image: "A".repeat(batch.MAX_IMAGE_B64_CHARS + 4) }] });
    check("an image over 3,000,000 base64 characters → 413", !r5.ok && r5.status === 413);
    const r6 = ok({ answers: [{ questionId: "q1", text: " " }, { questionId: "q2", text: "" }, { questionId: "q1", text: "zweite" }], sketches: [{ questionId: "q2", label: "Skizze 1", image: `data:image/jpeg;base64,${PNG}` }], language: "english" });
    check("blank answers without an image are dropped, a repeated id keeps the first, the data URL is stripped", r6.ok && r6.value.answers.map((x) => x.questionId).join() === "q2"
      && r6.value.images[0].mimeType === "image/jpeg" && r6.value.images[0].data === PNG && r6.value.language === "english");
    const r7 = ok({ answers: [{ questionId: "q1", text: "  " }] });
    check("nothing answered → 400", !r7.ok && r7.status === 400);
    const r8 = ok({ answers: [{ questionId: "../x", text: "a" }] });
    check("a malformed id → 400", !r8.ok && r8.status === 400);
    const r9 = ok({ answers: [{ questionId: "q1", text: "a" }], language: "Englisch" });
    check("only \"english\" selects English", r9.ok && r9.value.language === "german");
    check("the job subject is the modules, at most 120 characters", batch.jobSubject(["Statistik II", "Ökonometrie"]) === "Statistik II · Ökonometrie" && batch.jobSubject(["M".repeat(200)]).length === batch.JOB_SUBJECT_MAX && batch.jobSubject([]) === "Konzept-Lernen");
    const tally = { up: 2, skip: 0, maintain: 0, relearned: 0, lapse: 1, waiting: 0 };
    check("the done text in both languages", batch.batchDoneMessage("german", { graded: 3, voided: 1, released: 1, tally }, 2) === "3 Fragen bewertet — 2 aufgestiegen, 1 wiederholen · 1 Antwort nicht bewertet — bleibt fällig · 1 fehlerhafte Frage ersetzt · 2 Fragen fehlen noch"
      && batch.batchDoneMessage("english", { graded: 1, voided: 0, released: 0, tally }, 1) === "1 question graded — 2 moved up, 1 to repeat · 1 question still missing");
    check("the refill text in both languages", writer.refillDoneMessage("german", { saved: 1, missing: 2, backoff: 1, called: true }) === "1 Frage geschrieben · 2 konnten nicht erstellt werden · 1 Konzept pausiert 24 h nach zwei Fehlversuchen"
      && writer.refillDoneMessage("english", { saved: 0, missing: 0, backoff: 0, called: false }) === "No question is missing right now");

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} concept batch check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll concept batch checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
