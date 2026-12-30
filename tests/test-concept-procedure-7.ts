// @suite conceptprocedure
/**
 * Konzept-Lernen P14 — grading procedure items (book §5.3.1, §5.3.6, §5.3.8, §5.4.3, §6.4, D60, D61), in src/lib/concepts/:
 * §1 `concept-session.ts › isConfidentError`, `› confidentErrorGate` · (§2 `concept-attempt-grade.ts › gradeAnswer`:
 * tests/test-concept-procedure-7b.ts, [owner, 2026-10-23]) · on a throwaway SQLite (`tests/team-upload-harness.ts
 * › openWorld`; no model call) §3 `concept-attempt-grade.ts › gateConfidentError` · §4 `concept-attempts.ts › recordAttempt` →
 * `concept-attempt-verdicts.ts › verdictView` · §5 `concept-memory-store.ts › applyAttemptSignal`, `concept-depth.ts ›
 * decideStage`. Statistics only (root rule 12).
 */
import { openWorld } from "./team-upload-harness";
import { DF, FADED1, FDF, FT, INTERPRET, SENTENCE, SHEET, STATEMENT, T, WHY, req, tTest } from "./concept-procedure-fixtures";
import type { AttemptRequest, AttemptView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);

let seq = 0;

async function main() {
  const W = await openWorld("concept-procedure-7");
  const { prisma } = W;
  try {
    const { isConfidentError, confidentErrorGate } = await import("../src/lib/concepts/concept-session");
    const { decideStage } = await import("../src/lib/concepts/concept-depth");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { berlinDateOfDay, studyDayNumber } = await import("../src/lib/concepts/concept-days");
    const grade = await import("../src/lib/concepts/concept-attempt-grade");
    const { landGrade, recordAttempt } = await import("../src/lib/concepts/concept-attempts");
    const { readAttemptViews } = await import("../src/lib/concepts/concept-attempt-views");
    const { introduceUnits } = await import("../src/lib/concepts/concept-memory-store");
    const { ITEM_SELECT, secretOf } = await import("../src/lib/concepts/concept-items-store");

    console.log("§1 the confident-error rule and its gate");
    type CE = Parameters<typeof isConfidentError>[0];
    const ce = (o: Partial<CE> = {}) => isConfidentError({ family: "procedure", outcome: "wrong", confidence: "sure", guessFlag: false, gaveUp: false, answer: "", requeueIndex: 0, unitPhase: null, ...o });
    check("a procedure answer graded wrong with „sicher“ counts (no phase or text read)", ce() && ce({ unitPhase: "learning" }) && ce({ answer: "t = 2,51" }));
    check("…never unsure, guessed, partial, correct, given up, unrated (faded), a deep-style fail",
      ([{ confidence: "unsure" }, { confidence: "guess" }, { outcome: "partial" }, { outcome: "correct" }, { gaveUp: true }, { confidence: null }, { outcome: "fail" }, { outcome: null }] as Partial<CE>[])
        .every((o) => !ce(o)));
    check("deep, chain, integration as before: a fail with „sicher“ only",
      ce({ family: "deep", outcome: "fail" }) && ce({ family: "chain", outcome: "fail" }) && ce({ family: "integration", outcome: "fail" }) &&
      !ce({ family: "deep", outcome: "wrong" }) && !ce({ family: "integration", outcome: "fail", confidence: "unsure" }));
    const [flashFact, proFact] = [[{ id: "f", verifiedBy: "flash" }], [{ id: "f", verifiedBy: "pro" }]];
    check("the gate: a procedure's (`printed`) confirmed at once whatever its facts; without it as before", ([
      [{ keyed: false, keyFacts: [], printed: true }, "confirmed"], [{ keyed: true, keyFacts: flashFact, printed: true }, "confirmed"], [{ keyed: false, keyFacts: [] }, "checking"],
      [{ keyed: false, keyFacts: [], printed: false }, "checking"], [{ keyed: true, keyFacts: proFact }, "confirmed"], [{ keyed: true, keyFacts: flashFact }, "checking"],
    ] as const).every(([x, want]) => confidentErrorGate(x) === want));

    // ── the database
    const NOW = new Date("2026-10-14T08:00:00Z"); // a Wednesday, 10:00 Berlin, in term
    const TODAY = studyDayNumber(NOW);
    const DAY = 86_400_000;
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "M24" };
    const tgt = (kind: string, id: string) => js({ facts: kind === "fact" ? [id] : [], sets: [], cores: [], procedures: kind === "fact" ? [] : [id], edges: [], primary: { kind, id } });
    const world = async (language = "german") => {
      const userId = await W.mkUser();
      await prisma.appConfig.update({ where: { userId }, data: { language } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${userId}`, ...MOD, title: "Mittelwertvergleiche", lane: "team", status: "ready" } });
      let n = 0;
      const concept = (name: string, cardKind: string) =>
        prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++n}`, name, rank: "A", card: "{}", lane: "team", cardKind, tier: "T1" } });
      /** A known procedure: concept, active unit, memory row (`introduceUnits`), optionally moved on. */
      const unit = async (name: string, at?: { stage: number; phase: string }) => {
        const c = await concept(name, "Procedure");
        const proc = await prisma.conceptProcedure.create({ data: { userId, conceptId: c.id, handle: "P1", builtBy: "task-sheet" } });
        await introduceUnits(userId, [{ unitKind: "procedure", unitId: proc.id, conceptId: c.id, lectureId: lecture.id, ...MOD, tier: "T1" }], NOW);
        if (at) {
          const due = berlinDateOfDay(TODAY);
          await prisma.conceptMemory.updateMany({ where: { userId, unitId: proc.id }, data: { ...at, stability: 6, reps: 3, lastReviewAt: new Date(NOW.getTime() - 7 * DAY), ladderDueDate: due, nextReviewDate: due } });
          await prisma.conceptProcedure.update({ where: { id: proc.id }, data: { stage: at.stage } });
        }
        return { conceptId: c.id, procId: proc.id };
      };
      const item = (u: { conceptId: string; procId: string }, form: string, secret: object, payload: object = SHEET) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId: u.conceptId, family: "procedure", lane: "procedure", form, text: STATEMENT, payload: js(payload),
          secret: js(secret), targets: tgt("procedure", u.procId), dedupeKey: `pr:${u.procId}:${form}:${++n}`, status: "live", authorRole: "author_procedure" },
      });
      /** A study Runde as `startRunde` freezes one. */
      const runde = async (items: { id: string; form: string | null; targets: string }[]) => {
        const entries = items.map((r) => ({ itemId: r.id, unitKind: "procedure", unitId: JSON.parse(r.targets).primary.id, planKind: "review", criterion: 1,
          formKey: `stage_${r.form === "worked" ? 1 : r.form === "faded" ? 2 : 3}`, minutes: 3, exp: 0, nonPromoting: false, examFormat: false }));
        return prisma.conceptRunde.create({ data: { userId, key: `r${++n}`, semester: 1, subjectMain: MOD.subjectMain, studyDay: TODAY, items: js(entries), queue: js(items.map((r) => r.id)), startedAt: NOW } });
      };
      const answer = async (rundeId: string, itemId: string, x: Partial<AttemptRequest>): Promise<AttemptView> => {
        const r = await recordAttempt(userId, rundeId, req({ itemId, ...x }), NOW);
        if (!r.ok) throw new Error(`refused ${r.status} ${r.error}`);
        return r.response.attempt;
      };
      /** A graded answer as stored (`days` after today). */
      const stored = (itemId: string, o: { verdict: string; confidence?: string; gaveUp?: boolean; ctx?: string; requeueIndex?: number; text?: string; days?: number; code?: object }) => prisma.conceptAttempt.create({
        data: { userId, itemId, clientAttemptId: `s${++seq}`, studyDay: TODAY + (o.days ?? 0), submittedAt: new Date(NOW.getTime() + (o.days ?? 0) * DAY + ++n * 60_000),
          mode: o.ctx === "mock" ? "mock" : "practice", mockId: o.ctx === "mock" ? "mock-m24" : null, climbContext: o.ctx ?? "spaced", requeueIndex: o.requeueIndex ?? 0,
          status: "graded", grader: "code", verdict: o.verdict, confidence: o.confidence ?? null, gaveUp: !!o.gaveUp, answerText: o.text ?? "", codeResult: js(o.code ?? { fields: [] }), gradedAt: NOW },
      });
      const mem = (unitId: string) => prisma.conceptMemory.findFirstOrThrow({ where: { userId, unitId } });
      const stages = async (u: { procId: string }) => [(await mem(u.procId)).stage, (await prisma.conceptProcedure.findUniqueOrThrow({ where: { id: u.procId } })).stage];
      return { userId, lecture, concept, unit, item, runde, answer, stored, mem, stages };
    };
    type World = Awaited<ReturnType<typeof world>>;
    const gate = async (w: World, a: Awaited<ReturnType<World["stored"]>>) => {
      const it = await prisma.conceptItem.findUniqueOrThrow({ where: { id: a.itemId }, select: ITEM_SELECT });
      const secret = secretOf(it);
      if (!secret) throw new Error("no secret");
      return grade.gateConfidentError(w.userId, a, it, secret, "review");
    };
    const flagOf = async (id: string) => (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id } })).confidentError;

    console.log("§3 gateConfidentError on stored answers");
    const G = await world();
    const uG = await G.unit("t-Test für unabhängige Stichproben", { stage: 3, phase: "review" });
    const gFull = await G.item(uG, "full", tTest()), gFaded = await G.item(uG, "faded", tTest(), FADED1);
    const notOne = [
      await G.stored(gFull.id, { verdict: "wrong", confidence: "unsure" }), await G.stored(gFull.id, { verdict: "wrong", confidence: "guess" }),
      await G.stored(gFull.id, { verdict: "partial", confidence: "sure" }), await G.stored(gFaded.id, { verdict: "wrong" }),
      await G.stored(gFull.id, { verdict: "wrong", confidence: "sure", gaveUp: true }),
    ];
    const states: string[] = [];
    for (const a of notOne) states.push(await gate(G, a));
    check("wrong unsure or guessed, partial „sicher“, faded unrated, „Weiß ich nicht“: none, no priority",
      states.every((s) => s === "no") && (await Promise.all(notOne.map((a) => flagOf(a.id)))).every((f) => f === "no") && !(await G.mem(uG.procId)).highConfError, states);
    const sure = await G.stored(gFull.id, { verdict: "wrong", confidence: "sure" });
    check("a full procedure wrong „sicher“: confirmed at once, its unit's next-day priority set",
      (await gate(G, sure)) === "confirmed" && (await flagOf(sure.id)) === "confirmed" && (await G.mem(uG.procId)).highConfError === true);
    const field = (ok: boolean) => ({ key: "k-t", ok, given: 2.36, expected: "2,36", reason: null });
    const codeRight = await G.stored(gFull.id, { verdict: "wrong", confidence: "sure", code: { fields: [field(true)], verdict: "correct" } });
    const codeWrong = await G.stored(gFull.id, { verdict: "wrong", confidence: "sure", code: { fields: [field(false)], verdict: "wrong" } });
    check("[review 10-24] the AI's „falsch“ while code read every key right: no confident error (no printed number was wrong); code reading one wrong too: confirmed",
      (await gate(G, codeRight)) === "no" && (await flagOf(codeRight.id)) === "no" && (await gate(G, codeWrong)) === "confirmed");
    const term = await G.concept("Standardfehler", "Definition");
    const cue = async (verifiedBy: string) => {
      const f = await prisma.conceptFact.create({
        data: { userId: G.userId, conceptId: term.id, lectureId: G.lecture.id, handle: `F${++seq}`, type: "definition", facet: "definition", subject: "SE", text: "SE: Streuung", anchor: "SE: Streuung", page: 5, status: "verified", verifiedBy },
      });
      const it = await prisma.conceptItem.create({
        data: { userId: G.userId, ...MOD, lectureId: G.lecture.id, conceptId: term.id, family: "reverse_cue", lane: "breadth", text: "Wie heißt die Streuung der Mittelwerte?", status: "live",
          secret: js({ family: "reverse_cue", key: { label: "Standardfehler", ownerId: f.id, slotType: "term", accept: [{ form: "Standardfehler", origin: "key" }], pending: [] } }),
          targets: tgt("fact", f.id), dedupeKey: `q:${f.id}` },
      });
      await prisma.conceptMemory.create({ data: { userId: G.userId, conceptId: term.id, lectureId: G.lecture.id, ...MOD, unitKind: "fact", unitId: f.id, tier: "T1", phase: "review" } });
      const a = await G.stored(it.id, { verdict: "wrong", text: "Standardabweichung" });
      return [await gate(G, a), await flagOf(a.id), (await G.mem(f.id)).highConfError];
    };
    const [flash, pro] = [await cue("flash"), await cue("pro")];
    check("counter-case, a reverse cue as before: flash-verified → checking, no priority; pro-verified → confirmed",
      eq(flash, ["checking", "checking", false]) && eq(pro, ["confirmed", "confirmed", true]), [flash, pro]);

    console.log("§4 recordAttempt → his verdict");
    const A = await world();
    const uA = await A.unit("t-Test für unabhängige Stichproben", { stage: 3, phase: "review" });
    const uB = await A.unit("Welch-Test", { stage: 2, phase: "review" });
    const aFull = await A.item(uA, "full", tTest()), bFaded = await A.item(uB, "faded", tTest(), FADED1);
    const bLine = await A.item(uB, "faded", tTest(), { ...FADED1, task: `${SHEET.task}b` });
    const bWorked = await A.item(uB, "worked", tTest(), { ...SHEET, selfExplain: "Warum wird hier gepoolt?" });
    const rA = await A.runde([aFull, bFaded, bLine, bWorked]);
    const land = async (a: AttemptView, verdict: string) => {   // [owner, 2026-10-23] the AI's grade of a typed calculation landing
      await prisma.conceptAttempt.update({ where: { id: a.id }, data: { status: "graded", grader: "micro", verdict, gradedAt: NOW } });
      await landGrade(A.userId, a.id);
      return (await readAttemptViews(A.userId, [a.id], NOW))[0];
    };
    const wrongSure = await land(await A.answer(rA.id, aFull.id, { fields: { "f.1": "2,51", "f.2": "27" }, confidence: "sure" }), "wrong");
    const head = (a: AttemptView) => [a.state, a.gradedBy, a.verdict?.result, a.confidence, a.confidentError];
    // [owner, 2026-10-23] D6: what the reveal quotes — the Musterlösung's words (sheet, page), never a field table
    const quotes = (a: AttemptView) => a.verdict?.sources.map((x) => [!!x.sheet, x.anchor, x.page]);
    check("a full answer wrong „sicher“: the AI's „falsch“ landed, the confident error confirmed",
      eq(head(wrongSure), ["graded", "micro", "wrong", "sure", "confirmed"]), head(wrongSure));
    check("…its FINAL keys' Musterlösung line once (both print it on page 4), then its interpretation's quote — „Musterlösung S. n“, no link",
      eq(quotes(wrongSure), [[true, FT.anchor, 4], [true, INTERPRET.text, null]]) && FT.anchor === FDF.anchor, quotes(wrongSure));
    const MODEL = "t ist laut Lösung etwa 2,5 (sinngemäß)";
    await prisma.conceptAttempt.update({ where: { id: wrongSure.id }, data: { appeal: "kept", appealNote: js({ state: "kept", pageSupport: { page: 4, quote: MODEL } }) } });
    const [ruled] = await readAttemptViews(A.userId, [wrongSure.id], NOW);
    check("…an appeal ruled on Musterlösung page 4 cites its own line there („Musterlösung S. 4“, no link), never the appeal model's quote (D6)",
      eq([ruled.appeal?.state, ruled.appeal?.source?.sheet, ruled.appeal?.source?.anchor, ruled.appeal?.source?.page], ["kept", true, FT.anchor, 4]) && !js(ruled).includes(MODEL), ruled.appeal);
    check("…its unit's next-day priority; the dial one down: full → faded (memory and ConceptProcedure)",
      (await A.mem(uA.procId)).highConfError === true && eq(await A.stages(uA), [2, 2]), await A.stages(uA));
    const right = await land(await A.answer(rA.id, bFaded.id, { fields: { "s3.1": "2,36", "s3.2": "28" } }), "correct");
    check("a faded answer right: correct, no confident error, its blank step's quotes and pages, then the interpretation", eq(head(right), ["graded", "micro", "correct", null, "no"]) &&
      eq(quotes(right), [[true, T.anchor, 3], [true, DF.anchor, 3], [true, INTERPRET.text, null]]), quotes(right));
    const lineAns = await A.answer(rA.id, bLine.id, { fields: { "s3.1": "2,35", "s3.2": "28" }, reason: "Die Gruppen unterscheiden sich signifikant." });
    check("with an interpretation line: pending, the Musterlösung meanwhile — `dont_know`, code's field reading never shown",
      eq(head(lineAns).slice(0, 3), ["pending", "micro", "dont_know"]) && quotes(lineAns)?.length === 3);
    const worked = await A.answer(rA.id, bWorked.id, { reason: SENTENCE });
    check("a worked self-explanation (no field) reads `dont_know` while graded, never „Richtig“; it quotes the Musterlösung's justification",
      eq(head(worked).slice(0, 3), ["pending", "micro", "dont_know"]) && eq(quotes(worked), [[true, WHY.text, null]]), worked.verdict);
    await prisma.conceptAttempt.update({ where: { id: worked.id }, data: { status: "ungraded" } });
    const [ungraded] = await readAttemptViews(A.userId, [worked.id], NOW);
    check("…left ungraded, still `dont_know`", ungraded.state === "ungraded" && ungraded.verdict?.result === "dont_know");
    const micro = (id: string, verdict: string, marks: object[]) =>
      prisma.conceptAttempt.update({ where: { id }, data: { status: "graded", grader: "micro", verdict, elements: js(marks), feedback: "", gradedAt: NOW } });
    await micro(worked.id, "partial", [{ id: "SX", mark: "absent", quote: null, verified: false }]);
    await micro(lineAns.id, "correct", [{ id: "IN", mark: "present", quote: "unterscheiden sich signifikant", verified: true }]);
    const [wGraded, lGraded] = await readAttemptViews(A.userId, [worked.id, lineAns.id], NOW);
    check("a micro grade lands as its verdict and whether it was right — no element or quote of his reaches the view (D6)",
      eq(wGraded.micro, { ok: false }) && wGraded.verdict?.result === "partial" && eq(lGraded.micro, { ok: true }) && lGraded.verdict?.result === "correct", [wGraded.micro, lGraded.micro]);
    const E = await world("english");
    const eFaded = await E.item(await E.unit("Two-sample t test", { stage: 2, phase: "review" }), "faded", tTest(), FADED1);
    const eAns = await E.answer((await E.runde([eFaded])).id, eFaded.id, { fields: { "s3.1": "2.37", "s3.2": "28" } });
    check("in English the same Musterlösung quotes, as printed, while the AI grades",
      eq(quotes(eAns), [[true, T.anchor, 3], [true, DF.anchor, 3], [true, INTERPRET.text, null]]) && eAns.verdict?.result === "dont_know");
    const stub = await A.stored((await A.item(uB, "full", { family: "procedure" })).id, { verdict: "wrong" });
    await prisma.conceptAttempt.update({ where: { id: stub.id }, data: { codeResult: js({ fields: [{ key: "x", ok: false, expected: "4,5" }] }) } });
    const [stubView] = await readAttemptViews(A.userId, [stub.id], NOW);
    check("a secret without steps (pre-P14 stand-in): no quote, its verdict alone", eq(quotes(stubView), []) && stubView.verdict?.result === "wrong");

    console.log("§5 the stage dial");
    const PR = CONCEPT_POLICY.procedure;
    check("decideStage (D60): worked → faded → full, capped; a failure −1, floor faded; 0 reads as worked",
      ([[1, true, 2], [2, true, 3], [3, true, 3], [3, false, 2], [2, false, 2], [1, false, 1], [0, true, 2], [0, false, 1], [7, false, 2]] as const)
        .every(([s, ok, want]) => decideStage(s, ok, PR) === want));
    check("…its floor and top are the policy's (three stages, floor faded)",
      PR.stages === 3 && PR.floorStage === 2 && decideStage(3, false, { ...PR, floorStage: 3 }) === 3 && decideStage(2, true, { ...PR, stages: 2 }) === 2);
    const S = await world();
    const uS = await S.unit("Einstichproben-t-Test");
    const sWorked = await S.item(uS, "worked", tTest({ why: false })), sFaded = await S.item(uS, "faded", tTest(), FADED1), sFull = await S.item(uS, "full", tTest());
    const rS = await S.runde([sWorked, sFaded]);
    const studied = await S.answer(rS.id, sWorked.id, { reason: SENTENCE });
    check("worked, explained in a sentence: correct by code → faded (memory and ConceptProcedure)", eq(head(studied).slice(0, 3), ["graded", "code", "correct"]) && eq(await S.stages(uS), [2, 2]));
    const typed = await S.answer(rS.id, sFaded.id, { fields: { "s3.1": "3,10", "s3.2": "30" } });   // the AI's (D3); D6: `dont_know` until it lands
    await prisma.conceptAttempt.update({ where: { id: typed.id }, data: { status: "graded", grader: "micro", verdict: "wrong", gradedAt: NOW } });
    await landGrade(S.userId, typed.id);
    const [missed] = await readAttemptViews(S.userId, [typed.id], NOW);
    check("faded, wrong: it stays at the faded floor", typed.verdict?.result === "dont_know" && missed.verdict?.result === "wrong" && eq(await S.stages(uS), [2, 2]));
    const signal = async (a: { id: string }) => grade.emitSignal(S.userId, a.id);
    const inRunde = await signal(await S.stored(sFaded.id, { verdict: "correct", ctx: "in_session", requeueIndex: 1 }));
    check("an in-Runde success (no spaced review) never moves it", inRunde?.units[0]?.stage === 2 && eq(await S.stages(uS), [2, 2]));
    const mock = await signal(await S.stored(sFull.id, { verdict: "correct", ctx: "mock", days: 3 }));
    check("a mock success days later moves memory (source mock), never the stage",
      mock?.units[0]?.stage === 2 && eq(await S.stages(uS), [2, 2]) && (await S.mem(uS.procId)).lastSource === "mock", mock?.units);
    const spaced = await signal(await S.stored(sFaded.id, { verdict: "correct", days: 4 }));
    check("a spaced faded success → full", spaced?.units[0]?.stage === 3 && eq(await S.stages(uS), [3, 3]));
  } finally {
    await prisma.$disconnect();
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-7.ts): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
