// @suite teamimport
/**
 * Konzept-Lernen team engine P11 — the integrator's pins (`npm run test:teamimport`): engine "team"'s deck heals
 * (`concept-queries.ts › teamDeck`: adoption, twins and SAME_AS proposals before the plan), engine "ladder" untouched,
 * flip → a twin answered → flip back (the ladder deck, every ladder column, the refill's next rev), flip → flip back
 * unanswered, „Alle nachbauen“ oldest exam first, and the text of POST /api/concepts/backfill. A throwaway SQLite via
 * `prisma db push`, no dotenv, no Turso, no model call (the deep grade lands from an inline reply); statistics only (root
 * rule 12). The end-to-end Nachbauen: tests/test-team-import-5.ts.
 */
// SECTIONS (grep "  // §"):
//   §1 the deck heals under engine team · §2 engine ladder writes nothing · §3 flip, a twin answered, flip back
//   §4 flip and back unanswered · §5 „Alle nachbauen“ · §6 the route's text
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
/** Spec §0: the ladder's Concept and ConceptLecture columns (P11 never writes one; a twin's grade neither). */
const LADDER = [
  "name", "handle", "lectureId", "semester", "subjectMain", "rank", "rankBeforeSameAs", "kind", "tricky", "card", "sameAsId", "tracked", "trackedReason", "level", "phase",
  "maintenance", "lapseCount", "lapseStreak", "cycle", "cycleSize", "ladderDueDate", "nextReviewDate", "examKey", "examConsolidateDay", "examRefreshDay", "examConsolidatedAt",
  "examRefreshedAt", "lastMastery", "lastOutcome", "lastGradedAt", "lastGapNote", "nextFocus", "rideScores", "writeFailCount", "lastWriteFailAt", "version",
] as const;
const LECTURE = ["uploadId", "semester", "subjectMain", "title", "summary", "notation", "language", "status", "sourceMaterialContent", "legacyItemId"] as const;
const EXPECTED = js(["Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", "Sie beschreibt die Streuung der Messwerte."]);
const ANSWER = "Die Varianz mittelt die quadrierten Abweichungen vom Mittelwert und beschreibt so die Streuung.";
const REPLY = `===ASSESSMENT_START===\nQ: Q1\nE1: present | "mittelt die quadrierten Abweichungen vom Mittelwert"\nE2: present | "beschreibt so die Streuung"\nRECALL: 1\nOP: pass\nVERDICT: pass\nMASTERY: 90\nFEEDBACK:\n- Treffend.\n===ASSESSMENT_END===`;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-import-4-test-"));
  const dbUrl = `file:${path.join(dir, "import4.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;   // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nteamimport (tests/test-team-import-4.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { fetchConceptDeck } = await import("../src/lib/concepts/concept-queries");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { collectDebtSlots } = await import("../src/lib/concepts/concept-slots");
  const { startRunde } = await import("../src/lib/concepts/concept-runde-store");
  const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
  const { startBackfill } = await import("../src/lib/concepts/concept-backfill");
  const { enqueueTasks, readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { readRun } = await import("../src/lib/concepts/concept-team-runs");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const { auditIO, deepIO } = await import("../src/lib/grading/team-grade-io");
  const { auditReducer, deepReducer } = await import("../src/lib/team/team-grade-reducers");
  const { writeDepth } = await import("../src/lib/concepts/concept-memory-store");
  type Deck = Awaited<ReturnType<typeof fetchConceptDeck>>;
  type DepthState = import("../src/lib/concepts/concept-depth").DepthState;

  const TUE = dayOfIso("2026-11-10"), WED = TUE + 1;
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * 3_600_000);
  const date = (day: number) => berlinDateOfDay(day);
  let seq = 0;
  /** An account: the `concepts` grant (`granted`), the engine, Mon–Fri 60 minutes, Saturday 45. */
  const account = async (tag: string, engine: "ladder" | "team", granted = true) => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, conceptsOverride: granted, conceptEngine: engine, conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
    return userId;
  };
  const engine = (userId: string, conceptEngine: "ladder" | "team") => prisma.appConfig.update({ where: { userId }, data: { conceptEngine } });
  const archived = js({ fileUrl: "gs://archiv/vl.pdf", files: [{ url: "gs://archiv/vl.pdf", mimeType: "application/pdf", name: "vl.pdf" }] });
  const lecture = (userId: string, uploadId: string, title: string, x: Record<string, unknown> = {}) => prisma.conceptLecture.create({
    data: { userId, uploadId, semester: 1, subjectMain: SUBJ, title, status: "ready", sourceMaterialContent: archived, createdAt: at(TUE - 30 + ++seq), ...x },
  });
  /** A tracked ladder concept due on `due` (both dates that day), Stufe 2, graded two weeks earlier. */
  const concept = (userId: string, l: { id: string; semester: number; subjectMain: string }, name: string, due: number, x: Record<string, unknown> = {}) => prisma.concept.create({
    data: { userId, lectureId: l.id, semester: l.semester, subjectMain: l.subjectMain, handle: `K${++seq}`, name, rank: "A", kind: "Definition", tracked: true, trackedReason: "rank",
      level: 2, lastGradedAt: at(TUE - 14, 18), ladderDueDate: date(due), nextReviewDate: date(due), lastGapNote: "Die Quadrierung fehlte.", nextFocus: "Abweichungen quadrieren",
      card: js({ v: 1, definition: `${name}: ein Streuungsmaß.`, evidence: ["Folie 2"], plans: ["-", "-", "-", "-", "-"] }), ...x },
  });
  const question = (userId: string, c: { id: string; lectureId: string }, x: Record<string, unknown> = {}) => prisma.conceptQuestion.create({
    data: { userId, conceptId: c.id, lectureId: c.lectureId, cycle: 1, level: 2, operation: "explanation", text: `Erkläre die Varianz an einer Messreihe (${++seq}).`, expected: EXPECTED, ...x },
  });
  /** His ladder world: a lecture, a concept due on `due` with an open question, its SAME_AS repeat (untracked C). */
  const ladderWorld = async (userId: string, due: number) => {
    const l = await lecture(userId, `up-${userId}`, "Streuungsmaße");
    const c = await concept(userId, l, "Varianz", due);
    const q = await question(userId, c);
    const repeat = await concept(userId, l, "Varianz (Wiederholung)", due, { rank: "C", tracked: false, trackedReason: null, sameAsId: c.id, rankBeforeSameAs: "A", nextReviewDate: null, ladderDueDate: null });
    return { l, c, q, repeat };
  };
  const pick = (row: object | null, keys: readonly string[]) => js(keys.map((k) => (row as Record<string, unknown> | null)?.[k] ?? null));
  /** Every ladder column of his concepts and lectures, and his questions whole (by id). */
  const ladderDump = async (userId: string) => {
    const by = { orderBy: { id: "asc" as const } };
    return {
      concepts: (await prisma.concept.findMany({ where: { userId }, ...by })).map((c) => pick(c, LADDER)).join("\n"),
      lectures: (await prisma.conceptLecture.findMany({ where: { userId }, ...by })).map((l) => pick(l, LECTURE)).join("\n"),
      questions: (await prisma.conceptQuestion.findMany({ where: { userId }, ...by })).map((q) => js(q)),
    };
  };
  const counts = async (userId: string) => js(await Promise.all([prisma.conceptMemory.count({ where: { userId } }), prisma.conceptItem.count({ where: { userId } }),
    prisma.conceptEdge.count({ where: { userId } }), prisma.conceptRun.count({ where: { userId } })]));
  const adoptedAt = async (userId: string) => js((await prisma.concept.findMany({ where: { userId }, orderBy: { id: "asc" }, select: { dialsAdoptedAt: true } })).map((c) => c.dialsAdoptedAt));
  const twinOf = (questionId: string) => prisma.conceptItem.findFirst({ where: { legacyQuestionId: questionId } });
  const servedOn = async (userId: string, unitId: string, day: number) => [...(await fetchDayPlan(userId, at(day))).slots.values()].filter((s) => s.item.unitId === unitId);

  // §1 the deck heals under engine team
  console.log("§1 a deck read under engine team adopts, twins and proposes before it plans");
  const A = await account("anna", "team");
  const a = await ladderWorld(A, WED);
  const today = await concept(A, a.l, "Standardabweichung", TUE);
  const qToday = await question(A, today);
  const viewOf = async (userId: string) => js((await fetchDayPlan(userId, at(TUE))).view);
  const viewBefore = await viewOf(A);
  const deck = await fetchConceptDeck(A, at(TUE));
  const coreOf = (conceptId: string) => prisma.conceptMemory.findFirst({ where: { userId: A, unitKind: "core", unitId: conceptId } });
  const [cA, coreA, twinA, twinToday] = [await prisma.concept.findUniqueOrThrow({ where: { id: a.c.id } }), await coreOf(a.c.id), await twinOf(a.q.id), await twinOf(qToday.id)];
  check("adopted by that read: Kern, dialsAdoptedAt, a T1 core row with BOTH instants copied exactly",
    cA.kern && !!cA.dialsAdoptedAt && coreA?.tier === "T1" && coreA.ladderDueDate?.getTime() === cA.ladderDueDate?.getTime()
      && coreA.nextReviewDate?.getTime() === cA.nextReviewDate?.getTime() && cA.nextReviewDate?.getTime() === date(WED).getTime(), coreA);
  check("…each open question twinned (legacy deep item, live, its legacyQuestionId), the repeat proposed as a merge",
    [twinA, twinToday].every((t) => t?.status === "live" && t.gradingMode === "legacy" && t.authorRole === "legacy" && !t.holdout)
      && !!(await prisma.conceptEdge.findFirst({ where: { userId: A, fromId: a.repeat.id, toId: a.c.id, type: "SAME_AS", status: "proposed", origin: "legacy" } })));
  const round = deck.day?.runden.find((r) => r.counts.deep > 0);
  const roundItems = round ? (await fetchDayPlan(A, at(TUE))).rounds.find((r) => r.key === round.key)?.items.length : 0;
  check("…and the SAME read's plan serves today's twin: a deep Runde of today, its slot the twin's item id", !!round && !!roundItems
    && (await servedOn(A, today.id, TUE)).map((s) => s.itemId).join() === twinToday?.id && deck.day?.lectureCount === 1, deck.day?.runden);
  check("…its day view is the plan after the heals (not the one before them): every heal ran before the plan",
    js(deck.day) === (await viewOf(A)) && js(deck.day) !== viewBefore);
  check("the copied due day (Wednesday) serves Varianz's twin; the day before nothing of it",
    (await servedOn(A, a.c.id, TUE)).length === 0 && (await servedOn(A, a.c.id, WED)).map((s) => s.itemId).join() === twinA?.id);
  const again = await counts(A), stamps = await adoptedAt(A);
  await fetchConceptDeck(A, at(TUE));
  check("a second read writes nothing new (idempotent)", (await counts(A)) === again && (await adoptedAt(A)) === stamps);
  // [P9c → P11] his P9b member and set rows (a team unit's list of three Lagemaße, a dropped set), due today
  const F = await account("fay", "team");
  const lf = await lecture(F, "up-fay", "Lagemaße", { lane: "team", buildState: "ready" });
  const unit = await concept(F, lf, "Lagemaße", TUE, { lane: "team", tracked: false, trackedReason: null, rank: "B", cardKind: "Definition", nextReviewDate: null, ladderDueDate: null });
  const set = (handle: string, status: string) => prisma.conceptFactSet.create({ data: { userId: F, conceptId: unit.id, lectureId: lf.id, handle, name: "Lagemaße", tier: "T1", size: 3, status } });
  const [lage, dropped] = [await set("S1", "complete"), await set("S2", "dropped")];
  const row = (unitKind: string, unitId: string) => prisma.conceptMemory.create({ data: { userId: F, conceptId: unit.id, lectureId: lf.id, semester: 1, subjectMain: SUBJ, unitKind, unitId,
    tier: "T1", phase: "review", stability: 3, reps: 2, lastReviewAt: at(TUE - 5), ladderDueDate: date(TUE), nextReviewDate: date(TUE) } });
  for (const [i, value] of ["Median", "Modus", "Mittelwert"].entries()) {
    const f = await prisma.conceptFact.create({ data: { userId: F, conceptId: unit.id, lectureId: lf.id, handle: `F${i + 1}`, type: "classification", facet: "subtypes", subject: "Lagemaße",
      value, keySlot: "value", text: `Lagemaße: ${value}`, anchor: value, page: 2, status: "verified", setId: lage.id } });
    await row("fact", f.id);
  }
  await row("set", lage.id);
  await row("set", dropped.id);
  const viewF = await viewOf(F), deckF = await fetchConceptDeck(F, at(TUE));
  const mutedF = await prisma.conceptMemory.findMany({ where: { userId: F, muted: true } });
  check("…the P9b member rows and the dropped set's row retired by that read (muted, both dates kept), its plan already without them",
    mutedF.length === 4 && mutedF.every((r) => r.nextReviewDate?.getTime() === date(TUE).getTime() && r.ladderDueDate?.getTime() === date(TUE).getTime())
      && !mutedF.some((r) => r.unitId === lage.id) && js(deckF.day) === (await viewOf(F)) && js(deckF.day) !== viewF, mutedF.map((r) => `${r.unitKind}:${r.unitId}`));

  // §2 engine ladder writes nothing
  console.log("§2 engine ladder: no team row, no adoption");
  const B = await account("berta", "ladder");
  await ladderWorld(B, TUE);
  await fetchConceptDeck(B, at(TUE), "ladder");
  await fetchConceptDeck(B, at(TUE));
  check("fetchConceptDeck(u, now, \"ladder\"): no memory, item, edge or run row; every dialsAdoptedAt null",
    (await counts(B)) === js([0, 0, 0, 0]) && (await adoptedAt(B)) === js([null, null]));
  const U = await account("ungranted", "team", false);
  await ladderWorld(U, TUE);
  await fetchConceptDeck(U, at(TUE));
  check("…engine team without the grant reads the ladder deck: nothing adopted", (await counts(U)) === js([0, 0, 0, 0]) && (await adoptedAt(U)) === js([null, null]));
  const beforeA = await counts(A);
  await fetchConceptDeck(A, at(TUE), "ladder");
  check("…an adopted account's ladder read: the counts and every dialsAdoptedAt unchanged", (await counts(A)) === beforeA && (await adoptedAt(A)) === stamps);

  // §3 flip, a twin answered, flip back
  console.log("§3 flip → a twin answered (deep grade landed) → flip back");
  const C = await account("clara", "ladder");
  const c = await ladderWorld(C, TUE);
  const other = await concept(C, c.l, "Spannweite", TUE);
  await question(C, other);
  const ladderDeck = async () => js(await fetchConceptDeck(C, at(TUE)));
  const pre = await ladderDeck(), preDump = await ladderDump(C);
  await engine(C, "team");
  const day = (await fetchConceptDeck(C, at(TUE))).day;
  const twinC = await twinOf(c.q.id);
  const runde = await startRunde(C, day?.runden.find((r) => r.counts.deep > 0)?.key ?? "-", at(TUE));
  const view = runde?.items.find((i) => i.id === twinC?.id);
  check("the team desk serves the twin; its view names the ladder question (the draft key)", !!view && view.legacyQuestionId === c.q.id, runde?.items.map((i) => i.id));
  const res = await recordAttempt(C, runde?.id ?? "-", { itemId: twinC?.id ?? "-", clientAttemptId: "twin-1", text: ANSWER, confidence: "sure", guessed: false, dontKnow: false,
    answerMs: 90_000 }, at(TUE, 11));
  const attemptId = res.ok ? res.response.attempt.id : "-";
  const gr = await prisma.conceptTask.findFirst({ where: { userId: C, key: `gr:${attemptId}` } });
  const task = gr ? await readTask(gr.id) : null, gradeRun = gr ? await readRun(gr.runId) : null;
  const adopted = (await prisma.concept.findUniqueOrThrow({ where: { id: c.c.id } })).depthLastDeepAt?.getTime();
  const ctxC = (taskId: string) => ({ userId: C, language: "german" as const, now: at(TUE, 11), run: gradeRun as NonNullable<typeof gradeRun>, served: null, taskId, warn: () => {} });
  const graded = task && gradeRun ? await deepReducer.reduce(ctxC(task.id), task as never, deepIO.parse(REPLY, task as never).value as never) : null;
  const attempt = await prisma.conceptAttempt.findUnique({ where: { id: attemptId } });
  const migrated = await prisma.conceptQuestion.findUniqueOrThrow({ where: { id: c.q.id } });
  // [P11 review RQ-01] The grade draws its audit by the attempt's random id (`concept-verdicts.ts › needsAudit`, the 10 %
  // sample): drawn, the depth update waits for it (`concept-memory-store.ts › applyAttemptSignal`) — both branches pinned.
  const drawn = attempt?.audit === "pending", deep0 = (await prisma.concept.findUniqueOrThrow({ where: { id: c.c.id } })).depthLastDeepAt?.getTime();
  check("the deep grade landed: his question open → migrated; the depth dial written (its last deep day today) — or, its audit drawn, deferred",
    attempt?.status === "graded" && migrated.status === "migrated" && deep0 === (drawn ? adopted : date(TUE).getTime()), [attempt?.status, attempt?.audit, migrated.status, deep0, adopted]);
  const au = drawn && graded && gradeRun ? await enqueueTasks(gradeRun, graded.followUps, at(TUE, 11)).then(() => prisma.conceptTask.findFirst({ where: { userId: C, key: `au:${attemptId}` } })) : null;
  const auTask = au ? await readTask(au.id) : null;
  if (auTask) await auditReducer.reduce(ctxC(auTask.id), auTask as never, auditIO.parse(REPLY, auTask as never).value as never);
  const dial = await prisma.concept.findUniqueOrThrow({ where: { id: c.c.id } });
  check("…its audit (when drawn) confirmed it: the dial's last deep day is today", dial.depthLastDeepAt?.getTime() === date(TUE).getTime()
    && (!drawn || (!!auTask && (await prisma.conceptAttempt.findUnique({ where: { id: attemptId } }))?.audit === "confirmed")), [drawn, dial.depthLastDeepAt]);
  await engine(C, "ladder");
  const post = JSON.parse(await ladderDeck()) as Deck, want = JSON.parse(pre) as Deck;
  const gone = want.rounds.flatMap((r) => r.questions).find((q) => q.id === c.q.id);
  want.rounds = want.rounds.map((r) => ({ ...r, questions: r.questions.filter((q) => q.id !== c.q.id) })).filter((r) => r.questions.length);
  want.minutes = Math.round(want.rounds.flatMap((r) => r.questions).reduce((s, q) => s + q.minutes, 0) * 10) / 10;
  want.debt += 1;
  check("flip back: the ladder deck equals the pre-flip one but for that question (gone, debt + 1)", !!gone && js(post) === js(want), { post, want });
  const postDump = await ladderDump(C);
  check("…every ladder Concept and ConceptLecture column byte-identical (`version` too)", postDump.concepts === preDump.concepts && postDump.lectures === preDump.lectures,
    { pre: preDump.concepts, post: postDump.concepts });
  check("…every question byte-identical but that one's status",
    js(postDump.questions) === js(preDump.questions.map((q) => (JSON.parse(q).id === c.q.id ? js({ ...JSON.parse(q), status: "migrated" }) : q))));
  const refill = await collectDebtSlots(C, { now: at(TUE) });
  check("…the ladder's refill plans that slot's next rev (rev + 1)", refill.targets.some((t) => t.conceptId === c.c.id && t.cycle === c.q.cycle && t.slot === c.q.slot && t.rev === c.q.rev + 1),
    refill.targets.map((t) => `${t.conceptId}:${t.cycle}:${t.slot}:${t.rev}`));
  // Two depth writes racing on the adopted concept: both decide on the same row, the loser's compare-and-set fails and re-reads.
  let entered = 0, open = () => {};
  const both = new Promise<void>((resolve) => { open = resolve; });
  const bump = async (s: DepthState) => { if (++entered === 2) open(); await both; return { ...s, passes: s.passes + 1 }; };
  const passes = dial.depthPasses;
  await Promise.all([writeDepth(C, c.c.id, bump), writeDepth(C, c.c.id, bump)]);
  const raced = await prisma.concept.findUniqueOrThrow({ where: { id: c.c.id } });
  check("…two racing depth writes on an adopted ladder concept: both land (no lost update), its `version` still the ladder's",
    raced.depthPasses === passes + 2 && entered === 3 && raced.version === dial.version, [passes, raced.depthPasses, entered, raced.version]);

  // §4 flip and back unanswered
  console.log("§4 flip → flip back, nothing answered");
  const D = await account("dora", "ladder");
  const d = await ladderWorld(D, TUE);
  const preD = js(await fetchConceptDeck(D, at(TUE))), dumpD = await ladderDump(D);
  await engine(D, "team");
  await fetchConceptDeck(D, at(TUE));
  const twinD = await twinOf(d.q.id);
  await engine(D, "ladder");
  const dumpD2 = await ladderDump(D);
  check("the ladder deck JSON is byte-identical; the twin waits, its question open", js(await fetchConceptDeck(D, at(TUE))) === preD && twinD?.status === "live"
    && (await prisma.conceptQuestion.findUniqueOrThrow({ where: { id: d.q.id } })).status === "open");
  check("…every ladder column and question byte-identical", js(dumpD2) === js(dumpD));

  // §5 „Alle nachbauen“
  console.log("§5 „Alle nachbauen“: two uploads of two modules, oldest exam first");
  const E = await account("emil", "team");
  const methods = await lecture(E, "up-methoden", "Stichprobenverteilung", { subjectMain: "Methodenlehre" });
  const stats = await lecture(E, "up-statistik", "Lagemaße");
  await prisma.exam.create({ data: { userId: E, semester: 1, subjectMain: SUBJ, date: date(TUE + 40) } });
  await prisma.exam.create({ data: { userId: E, semester: 1, subjectMain: "Methodenlehre", date: date(TUE + 12) } });
  const all = await startBackfill(E, { all: true }, at(TUE));
  const intakes = await prisma.conceptTask.findMany({ where: { userId: E, key: "intake" }, orderBy: [{ priorityClass: "asc" }, { priority: "desc" }, { createdAt: "asc" }], include: { run: true } });
  check("both uploads start, the module with the nearer exam (Methodenlehre, 12 days) first",
    all?.enqueued === 2 && js(all.lectureIds) === js([methods.id, stats.id]) && intakes.map((t) => t.run.periodKey).join() === `import:${methods.id},import:${stats.id}`, { all, intakes: intakes.map((t) => t.priority) });
  const second = await startBackfill(E, { all: true }, at(TUE, 12));
  check("…a second call enqueues 0 (nothing rebuilt twice)", second?.enqueued === 0 && second.lectureIds.length === 0
    && (await prisma.conceptRun.count({ where: { userId: E, kind: "import" } })) === 2 && (await prisma.backgroundJob.count({ where: { userId: E, type: "concept_team_import" } })) === 2);

  // §6 the route's text
  console.log("§6 POST /api/concepts/backfill");
  const route = fs.readFileSync(new URL("../src/app/api/concepts/backfill/route.ts", import.meta.url), "utf8");
  const at_ = (needle: string) => route.indexOf(needle);
  check("force-dynamic, POST only", route.startsWith('export const dynamic = "force-dynamic";') && at_("export async function POST") > 0 && at_("export async function GET") < 0);
  check("the gate answers 401 → 403 (grant) → 409 {error:\"engine\"} → 402 (one module's credits, the upload route's text) → 400 shape, in that order",
    at_("{ status: 401 }") > 0 && at_("{ status: 401 }") < at_("!access.concepts") && at_("!access.concepts") < at_("{ status: 403 }")
      && at_("{ status: 403 }") < at_('access.conceptEngine !== "team"') && at_('access.conceptEngine !== "team"') < at_('{ error: "engine" }, { status: 409 }')
      && at_('{ error: "engine" }, { status: 409 }') < at_("  if (!(await canAffordModules(userId, 1))) {") && at_("if (!(await canAffordModules(userId, 1))) {") < at_("{ status: 402 }")
      && route.includes('error: "Payment Required: Insufficient Credits."') && route.includes('details: "You do not have enough credits to generate this module. Please top up your balance."')
      && at_("{ status: 402 }") < at_("backfillRequestOf(await req.json().catch(() => null))") && at_("backfillRequestOf(") < at_("{ error: BACKFILL_SHAPE }, { status: 400 }"));
  check("adoption before startBackfill; a lecture not his ladder lecture → 404 {error:\"lecture\"}; private, no-store",
    at_("{ status: 400 }") < at_("await adoptLegacyConcepts(g.userId, now);") && at_("await adoptLegacyConcepts(g.userId, now);") < at_("await startBackfill(g.userId, request, now);")
      && /if \(!res\) return NextResponse\.json\(\{ error: "lecture" \}, \{ status: 404 \}\);/.test(route) && route.includes('{ "Cache-Control": "private, no-store" }')
      && route.includes("return NextResponse.json(body, { headers: NO_STORE });"));
  check("the kick only when it enqueued, inside after(), reason \"import\", errors logged; anything else 500 with a fixed text",
    /if \(res\.enqueued > 0\) \{[\s\S]*after\(async \(\) => \{\s*try \{\s*await startDrainIfIdle\(g\.userId, "import", origin\);/.test(route)
      && route.includes('console.error("[concepts/backfill] kick failed:", err);') && route.includes('{ error: "Failed to start the rebuild" }, { status: 500 }')
      && !route.includes("err.message") && !route.includes("kickIfStale"));
}

main().catch((err) => { console.error(err); process.exit(1); });
