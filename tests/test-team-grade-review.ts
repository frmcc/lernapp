// @suite teamgrading
// Konzept-Lernen team engine — the graders' code halves after the review of 2026-10-24 ([owner, 2026-10-23]: the AI's VERDICT is the grade).
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call): the reducers of
 * `src/lib/team/team-grade-reducers.ts` run on scripted replies as the parsers read them, on the database's reads; statistics
 * fixtures (root rule 12).
 *   §1 a list's GRADE block with VERDICT correct but no member lines keeps code's exact hits (`listResult`'s `marked`): no member
 *      turns weak (`concept-items-store.ts › weakMembersOf`); an explicit absent still is a miss.
 *   §2 a statement's block without a readable VERDICT: his wrong tap decides (wrong), though his reason carries the fact.
 *   §3 an audit compares two AI verdicts: an audit reply without a readable VERDICT („bestanden“, the echoed template) and a primary
 *      grade code's fallback decided (`verdictMissing`) settle as absent — a plain single pass, never „Zählt nicht“; two VERDICTs that
 *      differ still dispute.
 *   §4 a raised Einspruch withdraws the answer's confident error (`confidentError` → no, the unit's `highConfError` off), as
 *      „Ich meinte das“ does.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-grade-review-test-"));
  const dbUrl = `file:${path.join(dir, "grading.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL"]) delete process.env[k];
    const { prisma } = await import("../src/lib/db");
    const att = await import("../src/lib/concepts/concept-attempts");
    const { microReducer, auditReducer, appealReducer } = await import("../src/lib/team/team-grade-reducers");
    const { parseAppealReply, parseDeepReply, parseMicroReply } = await import("../src/lib/grading/team-grade-parse");
    const { readTask } = await import("../src/lib/concepts/concept-team-queue");
    const { createRun, readRun } = await import("../src/lib/concepts/concept-team-runs");
    const { weakMembersOf } = await import("../src/lib/concepts/concept-items-store");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    type Req = import("../src/lib/concepts/study-views").AttemptRequest;
    type ReduceContext = import("../src/lib/concepts/concept-team-types").ReduceContext;

    const NOW = new Date("2026-10-14T08:00:00Z");
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const at = (sec: number) => new Date(NOW.getTime() + sec * 1000);
    const userId = (await prisma.user.create({ data: { email: "grade-review@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptEngine: "team" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-g", ...MOD, title: "Streuungsmaße", lane: "team", discipline: "statistics", createdAt: at(-900_000) } });
    const concept = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: "K1", name: "Streuungsmaße", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
    let seq = 0;
    const fact = (subject: string, value: string, extra: Record<string, unknown> = {}) => prisma.conceptFact.create({
      data: { userId, conceptId: concept.id, lectureId: lecture.id, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject, value,
        keySlot: "subject", text: `${subject}: ${value}`, anchor: `${subject} ist ${value}`, page: 3, status: "verified", verifiedBy: "pro", ...extra },
    });
    const tg = (factId: string) => js({ facts: [factId], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: factId } });
    const item = (family: string, text: string, secret: object, targets: string, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family, lane: family === "deep" ? "depth" : "breadth", text, secret: js(secret), targets, dedupeKey: `k${++seq}`, status: "live", ...extra },
    });
    const runde = (itemId: string) => prisma.conceptRunde.create({
      data: { userId, key: `r${++seq}`, mode: "study", semester: MOD.semester, subjectMain: MOD.subjectMain, studyDay: TODAY, queue: js([itemId]), startedAt: NOW,
        items: js([{ itemId, unitKind: "fact", unitId: null, planKind: "review", criterion: 1, formKey: "f", minutes: 0.5, exp: 0, nonPromoting: false, examFormat: false }]) },
    });
    const req = (itemId: string, x: Partial<Req> = {}): Req => ({ itemId, clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 20_000, ...x });
    const ctxOf = async (taskId: string): Promise<ReduceContext> => {
      const t = await readTask(taskId);
      return { userId, language: "german", now: NOW, run: (await readRun(t!.runId))!, served: null, taskId, warn: () => {} };
    };
    /** His answer recorded in a Runde of its own, its ONE grade task, then the micro reducer on a scripted reply. */
    const microGraded = async (itemId: string, r: Partial<Req>, reply: string) => {
      const rec = await att.recordAttempt(userId, (await runde(itemId)).id, req(itemId, r), NOW);
      if (!rec.ok) throw new Error(`refused ${rec.error}`);
      const id = rec.response.attempt.id;
      const row = await prisma.conceptTask.findFirstOrThrow({ where: { userId, key: `gr:${id}` } });
      const out = await microReducer.reduce(await ctxOf(row.id), (await readTask(row.id)) as never, parseMicroReply(`===GRADE_START===\nQ: Q1\n${reply}\nCONFUSION: -\nNOTE: -\n===GRADE_END===`).value);
      return { out, a: await prisma.conceptAttempt.findUniqueOrThrow({ where: { id } }) };
    };

    // §1 a list block without its member lines
    console.log("§1 a correct list whose reply leaves out its member lines keeps code's hits");
    const members = await Promise.all(["Varianz", "Standardabweichung", "Spannweite"].map((m) => fact(m, "ein Streuungsmaß")));
    const setSecret = { family: "set_recall", ordered: false, members: members.map((f, i) => ({ label: f.subject, accept: [{ form: f.subject, origin: "key" }], position: i + 1, factId: f.id })) };
    const set = await item("set_recall", "Nenne die drei Streuungsmaße.", setSecret, tg(members[0].id));
    const whole = await microGraded(set.id, { members: ["Varianz", "Standardabweichung", "Spannweite"] }, "VERDICT: correct");
    const hits = (a: { codeResult: string | null }) => JSON.parse(a.codeResult ?? "{}").hits;
    check("VERDICT correct, no E lines: graded correct, every member a hit as code read it, none weak (before: all three weak)",
      whole.a.verdict === "correct" && js(hits(whole.a)) === js([true, true, true]) && weakMembersOf([{ codeResult: whole.a.codeResult, secret: setSecret as never }]).length === 0, [whole.a.verdict, whole.a.codeResult]);
    const marked = await microGraded(set.id, { members: ["Varianz", "Standardabweichung", "Spannweite"] }, `E1: present | "Varianz"\nE2: present | "Standardabweichung"\nE3: absent\nVERDICT: correct`);
    check("…an explicit E3: absent stays a miss (the AI's word on that member), the others hit",
      marked.a.verdict === "correct" && js(hits(marked.a)) === js([true, true, false]) && js(weakMembersOf([{ codeResult: marked.a.codeResult, secret: setSecret as never }])) === js([members[2].id]), marked.a.codeResult);
    const partial = await microGraded(set.id, { members: ["Varianz", "Standardabweichung", "Spannweite"] }, "VERDICT: partial");
    check("…a partial VERDICT with no lines lends no hit (code's exact hits only back a correct one)", js(hits(partial.a)) === js([false, false, false]), partial.a.codeResult);

    // §2 a statement's block without a VERDICT
    console.log("§2 a statement's block without a readable VERDICT: his tap decides");
    const fSd = await fact("Die Standardabweichung", "die Wurzel aus der Varianz");
    const stmt = await item("statement", "Die Standardabweichung ist die Varianz geteilt durch n.", { family: "statement", verdict: "false", factId: fSd.id, mutation: "swap",
      correction: { text: "Die Standardabweichung ist die Wurzel aus der Varianz.", factIds: [fSd.id] }, elements: [{ id: "E1", text: "Die Standardabweichung ist die Wurzel aus der Varianz", factIds: [fSd.id], core: true, kind: "fact" }] }, tg(fSd.id));
    const tapWrong = await microGraded(stmt.id, { verdict: true, reason: "die Standardabweichung ist die Wurzel aus der Varianz" }, `E1: present | "die Standardabweichung ist die Wurzel aus der Varianz"\nVERDICT: falsch`);
    check("„Stimmt.“ on a false statement, its reason quoting the fact, VERDICT „falsch“ (unreadable): wrong (before: correct by the marks)",
      tapWrong.a.status === "graded" && tapWrong.a.verdict === "wrong" && tapWrong.out.warnings.some((w) => /verdict_missing/.test(w)), [tapWrong.a.verdict, tapWrong.out.warnings]);
    const tapRight = await microGraded(stmt.id, { verdict: false, reason: "weil das so ist" }, "E1: absent");
    check("…„Stimmt nicht.“ with a thin reason, no VERDICT line: correct (prompt rule 9 reason; before: wrong)", tapRight.a.verdict === "correct", tapRight.a.verdict);

    // §3 audits
    console.log("§3 an audit compares two AI verdicts");
    const fSe = await fact("Der Standardfehler", "die Streuung des Mittelwerts über viele Stichproben");
    const deep = await item("deep", "Erkläre, warum der Standardfehler mit wachsendem n sinkt.", { family: "deep", ruleOut: null, elements: [
      { id: "E1", text: "Der Standardfehler ist die Streuung des Mittelwerts", factIds: [fSe.id], core: true, kind: "fact" },
      { id: "E2", text: "Er sinkt mit der Wurzel aus n", factIds: [fSe.id], core: true, kind: "fact" },
    ] }, tg(fSe.id), { depth: 2, form: "explain" });
    const ANSWER = "der Standardfehler ist die Streuung des Mittelwerts und wird mit mehr Leuten kleiner";
    const audited = async (reply: string, grade: Record<string, unknown> = {}) => {
      const a = await prisma.conceptAttempt.create({ data: { userId, itemId: deep.id, clientAttemptId: `c${++seq}`, studyDay: TODAY, submittedAt: NOW, answerText: ANSWER, confidence: "unsure",
        status: "graded", grader: "deep", verdict: "pass", recall: 1, op: "pass", mastery: 80, gradedAt: NOW, audit: "pending", answerPayload: js({ grade: { modelOp: "pass", modelMastery: 75, transcript: null, ...grade } }) } });
      const { run } = await createRun({ userId, kind: "grade", periodKey: `audit:${a.id}` }, [{ key: `au:${a.id}`, role: "grader_audit", priorityClass: 2, input: { attemptId: a.id } }], NOW);
      const t = await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id } });
      const text = `===ASSESSMENT_START===\nQ: Q1\nE1: present | "der Standardfehler ist die Streuung des Mittelwerts"\nE2: partial | "wird mit mehr Leuten kleiner"\nRECALL: 1\nOP: pass\n${reply}\nMASTERY: 75\nFEEDBACK:\n- x\n===ASSESSMENT_END===`;
      await auditReducer.reduce(await ctxOf(t.id), (await readTask(t.id)) as never, parseDeepReply(text, ["Q1"]).value);
      return prisma.conceptAttempt.findUniqueOrThrow({ where: { id: a.id } });
    };
    const absentOf = (a: { auditResult: string | null }) => JSON.parse(a.auditResult ?? "{}").absent;
    const [bestanden, template, none] = await Promise.all(["VERDICT: bestanden", "VERDICT: [pass | fail]", ""].map((v) => audited(v)));
    check("a lenient pass (RECALL 1) audited by a reply whose VERDICT is „bestanden“, the echoed template or missing: audit none, never disputed (before: code's strict rule → „Zählt nicht“)",
      [bestanden, template, none].every((a) => a.audit === "none" && absentOf(a) === "no_verdict"), [bestanden, template, none].map((a) => [a.audit, a.auditResult]));
    const fallback = await audited("VERDICT: fail", { verdictMissing: true });
    check("…a primary grade code's fallback decided (`verdictMissing`) against the audit's VERDICT: absent too", fallback.audit === "none" && absentOf(fallback) === "no_verdict", [fallback.audit, fallback.auditResult]);
    const [agree, differ] = await Promise.all([audited("VERDICT: pass"), audited("VERDICT: fail")]);
    check("counter: two VERDICTs — pass and pass confirmed, pass and fail disputed (as before)", agree.audit === "confirmed" && differ.audit === "disputed", [agree.audit, differ.audit]);

    // §4 a raised appeal and the confident error
    console.log("§4 a raised Einspruch withdraws the confident error");
    const fVar = await fact("Die Varianz", "der Mittelwert der quadrierten Abweichungen");
    const cue = await item("reverse_cue", "Wie heißt der Mittelwert der quadrierten Abweichungen?", { family: "reverse_cue",
      key: { label: "Varianz", ownerId: fVar.id, slotType: "term", accept: [{ form: "Varianz", origin: "key" }], pending: [] } }, tg(fVar.id), { form: "reverse" });
    const mem = await prisma.conceptMemory.create({ data: { userId, conceptId: concept.id, lectureId: lecture.id, ...MOD, unitKind: "fact", unitId: fVar.id, tier: "T1", phase: "review",
      stability: 4, reps: 2, lastReviewAt: at(-6 * 86_400), highConfError: true } });
    const appealed = async (ce: string, verdict: string) => {
      const a = await prisma.conceptAttempt.create({ data: { userId, itemId: cue.id, clientAttemptId: `c${++seq}`, studyDay: TODAY, submittedAt: NOW, answerText: "Varianzwert", confidence: "sure",
        status: "graded", grader: "micro", verdict: "wrong", gradedAt: NOW, confidentError: ce, appeal: "pending", appealText: "Ich habe die Varianz genannt, nur mit „wert“ dahinter.",
        elements: js([{ id: "E1", mark: "absent", quote: null, verified: false }]), codeResult: js({ verdict: "wrong", matchedForm: null, edits: null, refusal: "no_match", closer: null }) } });
      const { run } = await createRun({ userId, kind: "appeal", periodKey: `appeal:${a.id}` }, [{ key: `ap:${a.id}`, role: "appeal", priorityClass: 0, input: { attemptId: a.id } }], NOW);
      const t = await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id } });
      await appealReducer.reduce(await ctxOf(t.id), (await readTask(t.id)) as never, parseAppealReply(`===APPEAL_START===\nVERDICT: ${verdict}\nE1: present | "Varianzwert"\nPAGE_SUPPORT: -\nCARD_WRONG: no\nPATCH:\n- -\nNOTE: -\n===APPEAL_END===`).value);
      return prisma.conceptAttempt.findUniqueOrThrow({ where: { id: a.id } });
    };
    const raised = await appealed("confirmed", "raise");
    check("a sure „falsch“ whose confident error was confirmed, raised on appeal: correct, its confident error withdrawn, the unit's next-day priority off (before: both kept)",
      raised.appeal === "raised" && raised.verdict === "correct" && raised.confidentError === "no" && (await prisma.conceptMemory.findUniqueOrThrow({ where: { id: mem.id } })).highConfError === false,
      [raised.appeal, raised.verdict, raised.confidentError]);
    const checking = await appealed("checking", "raise");
    check("…one still checking: no (so the night's key check never confirms a raised answer)", checking.confidentError === "no", checking.confidentError);
    await prisma.conceptMemory.update({ where: { id: mem.id }, data: { highConfError: true } });
    const kept = await appealed("confirmed", "keep");
    check("…kept: the confident error and the priority stay", kept.appeal === "kept" && kept.confidentError === "confirmed" && (await prisma.conceptMemory.findUniqueOrThrow({ where: { id: mem.id } })).highConfError === true,
      [kept.appeal, kept.confidentError]);
  } finally {
    const { prisma } = await import("../src/lib/db");
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall teamgrading checks passed (review 10-24: list hits, a statement's tap, audits, appeals and confident errors)");
}
main().catch((err) => { console.error(err); process.exit(1); });
