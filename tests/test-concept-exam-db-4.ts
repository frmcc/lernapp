// @suite conceptexamdb
/**
 * Konzept-Lernen P12 — the rest of `src/lib/concepts/concept-profile-store.ts` and
 * `src/lib/concepts/concept-profile-views.ts › fetchProfiles`: a throwaway SQLite (`prisma db push`, an extended client
 * whose hook cuts a code rename short), no dotenv, no Turso, no model call; statistics only (root rule 12).
 *   §1 a rename cut short after the memory table completes on the retry (the profiles move last);
 *   §2 `confirmedAt` is the server's: a confirm sets it, a save keeps it, the input's never counts (SK12-23);
 *   §3 `recordPaperMock`: refusals, the row, a second Altklausur replacing the first (SK12-24);
 *   §4 `saveBudget`: the Kern cap clamped, the calendar stored only when changed, the three ranges, his study day;
 *   §5 `fetchProfiles`: profiles, Exam rows, the calibration (names, forecasts), the app mocks — and no day plan.
 * The save's Teile, refusals, pairing and rename: tests/test-concept-exam-db-3.ts.
 */
// SECTIONS (grep "  // §"): §1 a cut-short rename · §2 confirmation · §3 paper mocks · §4 the budget · §5 the profiles view
import type { Prisma } from "@prisma/client";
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

/** Hook switch: the next ConceptItem code rename throws. */
let failItemRename = false;
/** Hook switch: every read of his Runden throws — the day plan cannot be read. */
let failPlanReads = false;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-exam-db-4-test-"));
  const dbUrl = `file:${path.join(dir, "examdb4.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;   // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: {
        conceptItem: {
          async updateMany({ args, query }) {
            if (failItemRename && args.data && "moduleCode" in args.data) { failItemRename = false; throw new Error("injected: the rename stops after the memory table"); }
            return query(args);
          },
        },
        conceptRunde: {
          async $allOperations({ args, query }) {
            if (failPlanReads) throw new Error("injected: the day plan cannot be read");
            return query(args);
          },
        },
      },
    });
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptexamdb (tests/test-concept-exam-db-4.ts, confirmation, paper mocks, the budget and the profiles view): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { saveProfile, confirmProfile, recordPaperMock, saveBudget } = await import("../src/lib/concepts/concept-profile-store");
  const { fetchProfiles } = await import("../src/lib/concepts/concept-profile-views");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { moduleCodeFor } = await import("../src/lib/concepts/concept-knowledge-store");
  const { mockViewOf } = await import("../src/lib/concepts/concept-mocks");
  const { dayOf } = await import("../src/lib/concepts/concept-memory-events");
  const { dayOfIso, isoOfDay, parseCalendar, TERM_WS2026 } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const { CONCEPT_POLICY: P } = await import("../src/lib/concepts/concept-policy");

  const TUE = dayOfIso("2026-11-10");
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * 3_600_000);
  const date = (day: number) => berlinDateOfDay(day);
  const NOW = at(TUE);
  let seq = 0;
  const account = async (tag: string, config = true) => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    if (config) await prisma.appConfig.create({ data: { userId, conceptsOverride: true, conceptEngine: "team" } });
    return userId;
  };
  const exam = async (userId: string, semester: number, subjectMain: string, iso: string, label = "Klausur") =>
    (await prisma.exam.create({ data: { userId, semester, subjectMain, label, date: date(dayOfIso(iso)) } })).id;
  const saved = async (p: Promise<{ ok: boolean; id?: string }>) => { const r = await p; if (!r.ok || !r.id) throw new Error(`refused ${js(r)}`); return r.id; };
  const profileRow = (id: string) => prisma.conceptModuleProfile.findUnique({ where: { id } });

  // §1 a cut-short rename
  console.log("§1 a rename cut short completes on the retry");
  const DORA = await account("dora"), dExam = await exam(DORA, 1, "Statistik I", "2027-02-02");
  const S = { userId: DORA, semester: 1, subjectMain: "Statistik I" }, OLDKEY = { moduleCode: "S:statistik-i" };
  const lecture = await prisma.conceptLecture.create({ data: { ...S, ...OLDKEY, uploadId: "up-d", title: "Lagemaße", status: "ready", lane: "team", createdAt: at(TUE - 20) } });
  const concept = (handle: string, name: string) => prisma.concept.create({ data: { ...S, ...OLDKEY, lectureId: lecture.id, handle, name, rank: "A", card: "{}", lane: "team" } });
  const median = await concept("K1", "Median"), modus = await concept("K2", "Modus");
  const fact = await prisma.conceptFact.create({ data: { userId: DORA, ...OLDKEY, conceptId: median.id, lectureId: lecture.id, handle: "F1", type: "definition", facet: "core",
    subject: "Median", text: "Der Median ist der mittlere Wert der geordneten Reihe.", anchor: "Median ist der mittlere Wert", page: 2, status: "verified" } });
  await prisma.conceptMemory.create({ data: { ...S, ...OLDKEY, conceptId: median.id, lectureId: lecture.id, unitKind: "fact", unitId: fact.id } });
  await prisma.conceptItem.create({ data: { ...S, ...OLDKEY, lectureId: lecture.id, family: "reverse_cue", lane: "breadth", text: "Wie heißt der mittlere Wert?", secret: "{}",
    dedupeKey: `q:1:${fact.id}` } });
  await prisma.conceptEdge.create({ data: { userId: DORA, fromId: median.id, toId: modus.id, type: "CONFUSED_WITH", basis: "source", fromModule: "S:statistik-i",
    toModule: "S:statistik-i", status: "active", origin: "reader" } });
  await prisma.conceptMock.create({ data: { ...S, ...OLDKEY, examId: dExam, durationMin: 60 } });
  /** Rows holding `moduleCode` per D37 column (lecture, concept, fact, memory, item, edge from/to, mock, profile). */
  const holding = async (moduleCode: string) => {
    const w = { userId: DORA, moduleCode };
    return (await Promise.all([prisma.conceptLecture.count({ where: w }), prisma.concept.count({ where: w }), prisma.conceptFact.count({ where: w }),
      prisma.conceptMemory.count({ where: w }), prisma.conceptItem.count({ where: w }), prisma.conceptEdge.count({ where: { userId: DORA, fromModule: moduleCode } }),
      prisma.conceptEdge.count({ where: { userId: DORA, toModule: moduleCode } }), prisma.conceptMock.count({ where: w }), prisma.conceptModuleProfile.count({ where: w })])).join(",");
  };
  await saved(saveProfile(DORA, { semester: 1, subjectMain: "Statistik I", teil: 1 }, false, NOW));
  const body = { semester: 1, subjectMain: "Statistik I", teil: 2, examId: dExam, moduleCode: "M5" };
  failItemRename = true;
  const cut = await saveProfile(DORA, body, false, NOW).then(() => null, (e: Error) => e.message);
  const half = await holding("M5");
  check("cut after the memory table: lecture, concepts, fact, memory row moved; item, edges, mock, profiles not yet",
    /injected/.test(cut ?? "") && half === "1,2,1,1,0,0,0,0,0" && (await moduleCodeFor(DORA, 1, "Statistik I")) === "S:statistik-i", { cut, half });
  const retry = await saveProfile(DORA, body, false, NOW);
  check("the retry still reads the old code (Teil I's profile moves last), finishes the move, then stores Teil II",
    retry.ok && (await holding("M5")) === "1,2,1,1,1,1,1,1,2" && (await holding("S:statistik-i")) === "0,0,0,0,0,0,0,0,0", retry);

  // §2 confirmation
  console.log("§2 confirmedAt is the server's (SK12-23)");
  const GUS = await account("gus"), X = await account("xaver");
  const LATER = at(TUE + 1, 18), LATEST = at(TUE + 2, 9), OLD = "2020-01-01T00:00:00.000Z";
  const confirmedNew = await saveProfile(GUS, { semester: 1, subjectMain: "Statistik I", teil: 0, formatMix: { sc: 20, open_short: 40, case: 40 } }, true, NOW);
  const gid = confirmedNew.ok ? confirmedNew.id : "";
  check("a save with confirm sets confirmedAt = now", (await profileRow(gid))?.confirmedAt?.getTime() === NOW.getTime());
  await saveProfile(GUS, { id: gid, semester: 1, subjectMain: "Statistik I", teil: 0, durationMin: 75, confirmedAt: OLD }, false, LATER);
  const kept = await profileRow(gid);
  check("a later save without confirm keeps it — the input's confirmedAt is ignored", kept?.confirmedAt?.getTime() === NOW.getTime() && kept.durationMin === 75, kept?.confirmedAt);
  const typedAt = await saveProfile(GUS, { semester: 1, subjectMain: "Methodenlehre", teil: 0, confirmedAt: OLD }, false, NOW);
  const mid = typedAt.ok ? typedAt.id : "";
  check("a new profile with a typed confirmedAt stays unconfirmed", typedAt.ok && (await profileRow(mid))?.confirmedAt === null);
  const conf = await confirmProfile(GUS, mid, LATER);
  check("confirmProfile sets confirmedAt = now", conf.ok && conf.id === mid && (await profileRow(mid))?.confirmedAt?.getTime() === LATER.getTime(), conf);
  const xp = await saved(saveProfile(X, { semester: 1, subjectMain: "Statistik I", teil: 0 }, false, NOW));
  const foreignConf = await confirmProfile(GUS, xp, LATER), unknownConf = await confirmProfile(GUS, "c-none", LATER);
  check("confirmProfile on another user's or an unknown id → 404 „profile“, his profile untouched",
    [foreignConf, unknownConf].every((r) => !r.ok && r.status === 404 && r.error === "profile") && (await profileRow(xp))?.confirmedAt === null, { foreignConf, unknownConf });
  await saveProfile(GUS, { id: gid, semester: 1, subjectMain: "Statistik I", teil: 0, durationMin: 75 }, true, LATEST);
  check("a later save with confirm confirms anew", (await profileRow(gid))?.confirmedAt?.getTime() === LATEST.getTime());

  // §3 paper mocks
  console.log("§3 an Altklausur on paper (SK12-24)");
  const HANNA = await account("hanna");
  const sExam = await exam(HANNA, 1, "Statistik I", "2027-02-02"), s2Exam = await exam(HANNA, 2, "Statistik II", "2027-07-13");
  const iExam = await exam(HANNA, 1, "Inferenzstatistik", "2027-02-05"), wExam = await exam(HANNA, 1, "Stochastik", "2027-02-08");
  await saved(saveProfile(HANNA, { semester: 1, subjectMain: "Statistik I", teil: 0, examId: sExam, hasAltklausur: true, durationMin: 90 }, false, NOW));
  await saved(saveProfile(HANNA, { semester: 2, subjectMain: "Statistik II", teil: 2, moduleCode: "M5", examId: s2Exam, hasAltklausur: true }, false, NOW));
  await saved(saveProfile(HANNA, { semester: 1, subjectMain: "Methodenlehre", teil: 0, hasAltklausur: true }, false, NOW));
  await saved(saveProfile(HANNA, { semester: 1, subjectMain: "Inferenzstatistik", teil: 0, examId: iExam }, false, NOW));
  await saved(saveProfile(HANNA, { semester: 1, subjectMain: "Stochastik", teil: 0, examId: wExam, hasAltklausur: true }, false, NOW));
  await prisma.exam.delete({ where: { id: wExam } });
  const appMock = await prisma.conceptMock.create({ data: { userId: HANNA, semester: 1, subjectMain: "Statistik I", moduleCode: "S:statistik-i", examId: sExam, plannedDay: date(TUE + 77),
    durationMin: 90 } });
  const paper = (o: Partial<{ moduleCode: string; teil: 0 | 1 | 2; date: string; predicted: number; actual: number }>, now = NOW) =>
    recordPaperMock(HANNA, { moduleCode: "S:statistik-i", teil: 0, date: "2026-11-03", predicted: 65, actual: 58, ...o }, now);
  const refusals: [string, Awaited<ReturnType<typeof paper>>, number, string][] = [
    ["no profile of that Teil", await paper({ teil: 1 }), 404, "profile"],
    ["no linked exam", await paper({ moduleCode: "S:methodenlehre" }), 409, "exam"], ["a deleted exam", await paper({ moduleCode: "S:stochastik" }), 409, "exam"],
    ["no Altklausur ticked", await paper({ moduleCode: "S:inferenzstatistik" }), 409, "altklausur"], ["2026-02-30", await paper({ date: "2026-02-30" }), 400, "date"],
    ["predicted 101", await paper({ predicted: 101 }), 400, "predicted"],
    ["predicted 2.5", await paper({ predicted: 2.5 }), 400, "predicted"], ["actual −5", await paper({ actual: -5 }), 400, "actual"],
  ];
  for (const [what, r, status, error] of refusals) check(`${what} → ${status} „${error}“`, !r.ok && r.status === status && r.error === error, r);
  check("…and no paper mock written", (await prisma.conceptMock.count({ where: { userId: HANNA, kind: "paper" } })) === 0);
  const first = await paper({});
  const row1 = await prisma.conceptMock.findFirst({ where: { userId: HANNA, kind: "paper" } });
  check("the Altklausur lands as the exam's graded paper mock", first.ok && row1?.id === first.id && row1.examId === sExam && row1.status === "graded"
    && row1.plannedDay?.getTime() === date(dayOfIso("2026-11-03")).getTime() && row1.predictedScore === 65 && row1.score === 58 && row1.gradedAt?.getTime() === NOW.getTime()
    && row1.durationMin === 90 && row1.moduleCode === "S:statistik-i" && row1.teil === 0 && row1.subjectMain === "Statistik I", row1);
  const second = await paper({ date: "2026-11-08", predicted: 70, actual: 72 }, LATER);
  const papers = await prisma.conceptMock.findMany({ where: { userId: HANNA, kind: "paper", examId: sExam } });
  check("a second Altklausur for the exam replaces the first (one row, the latest values)", second.ok && first.ok && second.id === first.id && papers.length === 1
    && papers[0].plannedDay?.getTime() === date(dayOfIso("2026-11-08")).getTime() && papers[0].predictedScore === 70 && papers[0].score === 72
    && papers[0].gradedAt?.getTime() === LATER.getTime() && papers[0].version === 1, papers);
  const appAfter = await prisma.conceptMock.findUnique({ where: { id: appMock.id } });
  check("the exam's app mock is untouched", appAfter?.status === "planned" && appAfter.predictedScore === null && appAfter.score === null && appAfter.kind === "app");
  const teilII = await recordPaperMock(HANNA, { moduleCode: "M5", teil: 2, date: "2026-11-05", predicted: 50, actual: 61 }, NOW);
  const row2 = await prisma.conceptMock.findFirst({ where: { userId: HANNA, kind: "paper", examId: s2Exam } });
  check("a Teil II profile without minutes: its exam's paper mock at the default minutes", teilII.ok && row2?.teil === 2 && row2.moduleCode === "M5"
    && row2.durationMin === P.mock.defaultMinutes && row2.semester === 2, row2);

  // §4 the budget
  console.log("§4 the budget editor");
  const IDA = await account("ida");
  const cfgOf = (userId: string) => prisma.appConfig.findUnique({ where: { userId }, select: { conceptCalendar: true, conceptKernCap: true } });
  const calOf = async (userId: string) => parseCalendar((await cfgOf(userId))?.conceptCalendar ?? null, TERM_WS2026, [],
    { ...P.calendar, intakeCap: P.planner.intakeCap });
  const k0 = await saveBudget(IDA, { kernCap: 0 }, NOW);
  check("kernCap 0 → 1, nothing to re-derive, no calendar stored", k0 === null && js(await cfgOf(IDA)) === js({ conceptCalendar: null, conceptKernCap: 1 }), await cfgOf(IDA));
  const k9 = await saveBudget(IDA, { kernCap: 9 }, NOW), k3 = await saveBudget(IDA, { kernCap: 2.6 }, NOW);
  check("kernCap 9 → 6; 2.6 → 3 (kernCapOf rounds and clamps)", k9 === null && k3 === null && (await cfgOf(IDA))?.conceptKernCap === 3);
  const week = [90, 90, 90, 90, 90, 60, 0];
  const w1 = await saveBudget(IDA, { weekdays: week }, NOW);
  check("a changed week → [today, today + 366], the calendar stored, the Kern cap kept", js(w1) === js({ maskFrom: TUE, maskTo: TUE + 366 })
    && js((await calOf(IDA)).weekdayMinutes) === js(week) && (await cfgOf(IDA))?.conceptKernCap === 3, w1);
  const stored1 = (await cfgOf(IDA))?.conceptCalendar;
  const w2 = await saveBudget(IDA, { weekdays: week }, NOW);
  check("the same week again → null, nothing rewritten", w2 === null && (await cfgOf(IDA))?.conceptCalendar === stored1, w2);
  const o1 = await saveBudget(IDA, { offToday: true }, NOW);
  check("today off → [today, today + 31], his study day an off day, the week kept", js(o1) === js({ maskFrom: TUE, maskTo: TUE + 31 })
    && (await calOf(IDA)).offDays.includes(isoOfDay(TUE)) && js((await calOf(IDA)).weekdayMinutes) === js(week), o1);
  const o2 = await saveBudget(IDA, { offToday: true }, NOW), stored2 = (await cfgOf(IDA))?.conceptCalendar;
  const o3 = await saveBudget(IDA, { offToday: false }, NOW);
  check("offToday given twice still names the month; „back“ gives the day back", js(o2) === js(o1) && js(o3) === js(o1) && !(await calOf(IDA)).offDays.includes(isoOfDay(TUE))
    && stored2 !== (await cfgOf(IDA))?.conceptCalendar, { o2, o3 });
  const both = await saveBudget(IDA, { weekdays: [120, 120, 120, 120, 120, 120, 60], offToday: true, kernCap: 4 }, NOW);
  check("a new week with today off and a cap → the year's range, all three stored", js(both) === js({ maskFrom: TUE, maskTo: TUE + 366 })
    && (await calOf(IDA)).offDays.includes(isoOfDay(TUE)) && (await calOf(IDA)).weekdayMinutes[6] === 60 && (await cfgOf(IDA))?.conceptKernCap === 4, both);
  const NIGHT = at(TUE, 2.5);
  const JON = await account("jon", false);
  const night = await saveBudget(JON, { offToday: true }, NIGHT);
  check("at 02:30 „today“ is his study day (the day before); a first settings row holds the calendar only",
    js(night) === js({ maskFrom: TUE - 1, maskTo: TUE - 1 + 31 }) && (await calOf(JON)).offDays.includes(isoOfDay(TUE - 1)) && !(await calOf(JON)).offDays.includes(isoOfDay(TUE))
    && (await cfgOf(JON))?.conceptKernCap === null, night);

  // §5 the profiles view
  console.log("§5 fetchProfiles");
  const FINN = await account("finn");
  const e1 = await exam(FINN, 1, "Statistik I", "2026-12-15", "Teilklausur I"), e2 = await exam(FINN, 1, "Statistik I", "2027-02-09", "Teilklausur II");
  const eM = await exam(FINN, 1, "Methodenlehre", "2027-02-11"), eS2 = await exam(FINN, 2, "Statistik II", "2027-07-20");
  const past = await exam(FINN, 1, "Statistik I", "2026-07-20", "Nachprüfung"); await exam(X, 1, "Statistik I", "2026-12-15");
  const p1 = await saved(saveProfile(FINN, { semester: 1, subjectMain: "Statistik I", teil: 1, examId: e1, moduleCode: "M5", formatMix: { sc: 40, open_short: 30, case: 30 },
    durationMin: 90, aids: ["Taschenrechner", "Formelsammlung"], literature: { slides: false, chapters: ["Kapitel 4: Streuungsmaße"] }, software: "r", source: "lecturer" }, true, NOW));
  await saved(saveProfile(FINN, { semester: 1, subjectMain: "Statistik I", teil: 2, examId: e2, moduleCode: "M5" }, false, NOW));
  await saved(saveProfile(FINN, { semester: 2, subjectMain: "Statistik II", teil: 0, examId: eS2 }, false, NOW));
  await saved(saveProfile(FINN, { semester: 1, subjectMain: "Methodenlehre", teil: 0, examId: eM }, false, NOW));
  const item = (subjectMain: string, semester: number, moduleCode: string, family: string, form: string | null = null) => prisma.conceptItem.create({ data: { userId: FINN,
    semester, subjectMain, moduleCode, family, form, lane: family === "deep" ? "depth" : "breadth", text: `Kennwert der ${subjectMain}?`, secret: "{}",
    status: "live", dedupeKey: `i:${++seq}` } });
  const d1 = await item("Statistik I", 1, "M5", "deep"), q1 = await item("Statistik I", 1, "M5", "reverse_cue"), d3 = await item("Statistik II", 2, "M5", "deep");
  const dM = await item("Methodenlehre", 1, "", "deep"), wk = await item("Statistik I", 1, "M5", "procedure", "worked");
  const attempt = (itemId: string, back: number, o: Partial<Prisma.ConceptAttemptUncheckedCreateInput>) => prisma.conceptAttempt.create({ data: { userId: FINN, itemId, clientAttemptId: `c${++seq}`,
    studyDay: TUE - back, submittedAt: at(TUE - back, 9), status: "graded", gradedAt: at(TUE - back, 9), seen: true, ...o } });
  await attempt(d1.id, 0, { confidence: "sure", verdict: "pass" }); await attempt(d1.id, 1, { confidence: "sure", verdict: "fail" });
  await attempt(d1.id, 3, { confidence: "sure", verdict: "pass" }); await attempt(d3.id, 4, { confidence: "sure", verdict: "pass" });
  await attempt(d1.id, 10, { confidence: "unsure", verdict: "pass" }); await attempt(q1.id, 1, { guessFlag: true, verdict: "correct" });
  await attempt(q1.id, 2, { verdict: "partial" }); await attempt(dM.id, 15, { verdict: "fail" }); await attempt(dM.id, 20, { confidence: "guess", verdict: "pass" });
  // never counted: a mock answer, an ungraded and a pending one, a refresh, a „Weiß ich nicht“, a worked procedure stage, an answer 40 days old
  await attempt(d1.id, 0, { mode: "mock", climbContext: "mock", confidence: "sure", verdict: "fail" }); await attempt(d1.id, 1, { status: "ungraded", confidence: "sure" });
  await attempt(d1.id, 1, { status: "pending", confidence: "sure" }); await attempt(d1.id, 2, { climbContext: "refresh", confidence: "sure", verdict: "fail" });
  await attempt(q1.id, 0, { gaveUp: true, verdict: "incorrect" }); await attempt(wk.id, 0, { verdict: "correct" }); await attempt(d1.id, 40, { confidence: "sure", verdict: "fail" });
  const mock = (o: Omit<Prisma.ConceptMockUncheckedCreateInput, "userId" | "durationMin">) => prisma.conceptMock.create({ data: { userId: FINN, durationMin: 60, ...o } });
  await mock({ semester: 1, subjectMain: "Statistik I", moduleCode: "M5", teil: 1, examId: e1, plannedDay: date(TUE + 28), status: "graded", predictedScore: 70, score: 64,
    startedAt: at(TUE - 2, 16), submittedAt: at(TUE - 2, 17), gradedAt: at(TUE - 1, 8) });
  await mock({ semester: 1, subjectMain: "Methodenlehre", moduleCode: "", examId: eM, plannedDay: date(TUE + 25), status: "submitted", predictedScore: 80, score: 52,
    startedAt: at(TUE - 1, 15), submittedAt: at(TUE - 1, 16) });
  await mock({ semester: 1, subjectMain: "Statistik I", moduleCode: "M5", teil: 2, examId: e2, plannedDay: date(TUE + 89), status: "running", predictedScore: 75, startedAt: NOW });
  await mock({ semester: 2, subjectMain: "Statistik II", moduleCode: "", examId: eS2, plannedDay: date(TUE + 30), status: "planned" });
  await mock({ semester: 1, subjectMain: "Methodenlehre", moduleCode: "S:methodenlehre", examId: eM, kind: "paper", plannedDay: date(TUE - 12), status: "graded", predictedScore: 60, score: 55 });
  await mock({ semester: 1, subjectMain: "Statistik I", moduleCode: "M5", teil: 2, examId: e2, kind: "paper", plannedDay: date(TUE - 40), status: "graded", predictedScore: 50, score: 45 });

  const data = await fetchProfiles(FINN, NOW);
  check("profiles in (semester, subject, Teil) order", js(data.profiles.map((p) => `${p.semester}|${p.subjectMain}|${p.teil}|${p.moduleCode}`))
    === js(["1|Methodenlehre|0|S:methodenlehre", "1|Statistik I|1|M5", "1|Statistik I|2|M5", "2|Statistik II|0|S:statistik-ii"]), data.profiles.map((p) => p.subjectMain));
  const pv = data.profiles.find((p) => p.id === p1);
  check("a stored profile parsed back (JSON columns, ISO confirmedAt)", js(pv) === js({ id: p1, semester: 1, subjectMain: "Statistik I", moduleCode: "M5", teil: 1,
    examId: e1, formatMix: { sc: 40, open_short: 30, case: 30 }, durationMin: 90, aids: ["Taschenrechner", "Formelsammlung"], literature: { slides: false, chapters: ["Kapitel 4: Streuungsmaße"] },
    teilScope: "own", software: "r", successorCode: null, hasAltklausur: false, source: "lecturer", note: "", confirmedAt: NOW.toISOString() }), pv);
  check("every Exam row of his (past ones too) by date, ISO days, never another user's", js(data.exams.map((e) => [e.id, e.date, e.label])) === js([[past, "2026-07-20", "Nachprüfung"],
    [e1, "2026-12-15", "Teilklausur I"], [e2, "2027-02-09", "Teilklausur II"], [eM, "2027-02-11", "Klausur"], [eS2, "2027-07-20", "Klausur"]]), data.exams);
  // [2026-12-01] the profiles read plans no day: the readiness rows are the day view's, one per upcoming exam, and reach
  // the panel on its module card (`library-sync.ts › withDayExams`)
  const plan = await fetchDayPlan(FINN, NOW), rows = plan.view?.exams ?? [];
  check("readiness: none from the profiles read; the day view holds one row per upcoming exam", js(data.readiness) === "[]" && js(rows.map((r) => r.examId)) === js([e1, e2, eM, eS2])
    && rows.find((r) => r.examId === e1)?.teil === 1, [data.readiness.length, rows.map((r) => r.examId)]);
  failPlanReads = true;
  const planDown = await fetchDayPlan(FINN, NOW).then(() => false, () => true);
  const without = await fetchProfiles(FINN, NOW).catch((err: unknown) => String(err)).finally(() => { failPlanReads = false; });
  check("a day plan that cannot be read: the profiles answer as before („Prüfung & Profil“ no longer waits for the plan)", planDown && js(without) === js(data), planDown);
  const [m7] = data.calibration.d7.modules;
  check("7 days: one module „M5“ named by both its subjects (Teil I and Teil II)", data.calibration.d7.window === "7d" && data.calibration.d7.modules.length === 1
    && m7?.moduleCode === "M5" && m7.moduleName === "Statistik I / Statistik II", data.calibration.d7.modules.map((m) => [m.moduleCode, m.moduleName]));
  check("…„sicher“ 3 of 4 right, the quick flags apart, one „sicher“ miss this week, the sparkline", js(m7?.levels) === js([{ confidence: "sure", n: 4, right: 3 },
    { confidence: "unsure", n: 0, right: 0 }, { confidence: "guess", n: 0, right: 0 }]) && js(m7?.guessedQuick) === js({ n: 1, right: 1 }) && js(m7?.unflaggedQuick) === js({ n: 1, right: 0 })
    && m7?.sureWrongThisWeek === 1 && js(m7?.trend.map((t) => t.sureRate)) === js([null, null, 1, 0.5]) && m7?.trend[3].weekStart === "2026-11-09", m7);
  const d28 = data.calibration.d28.modules;
  check("28 days: Methodenlehre joins (no tap = „unsicher“), M5 gains its older „unsicher“ pass", data.calibration.d28.window === "28d"
    && js(d28.map((m) => [m.moduleCode, m.moduleName, m.levels.map((l) => `${l.n}/${l.right}`).join(" ")])) === js([["M5", "Statistik I / Statistik II", "4/3 1/1 0/0"],
      ["S:methodenlehre", "Methodenlehre", "0/0 1/0 1/1"]]), d28.map((m) => [m.moduleCode, m.levels]));
  check("forecasts, 7 days: a mock sat early (by its sitting, its result), one being graded (no result), no running one", js(data.calibration.d7.forecasts) === js([
    { moduleCode: "M5", kind: "mock", date: isoOfDay(TUE - 2), predicted: 70, actual: 64 }, { moduleCode: "S:methodenlehre", kind: "mock", date: isoOfDay(TUE - 1), predicted: 80, actual: null }]),
  data.calibration.d7.forecasts);
  check("forecasts, 28 days: plus the Altklausur of 12 days ago; a planned mock and one 40 days old never", js(data.calibration.d28.forecasts.map((f) => [f.kind, f.date, f.predicted, f.actual]))
    === js([["paper", isoOfDay(TUE - 12), 60, 55], ["mock", isoOfDay(TUE - 2), 70, 64], ["mock", isoOfDay(TUE - 1), 80, null]]), data.calibration.d28.forecasts);
  const apps = await prisma.conceptMock.findMany({ where: { userId: FINN, kind: "app" } });
  const expected = apps.map((m) => mockViewOf({ ...m, plannedDay: dayOf(m.plannedDay) })).sort((a, b) => (a.day ?? "").localeCompare(b.day ?? ""));
  check("mocks: his app mocks through mockViewOf by day (an empty code shows the derived key), no paper mock", js(data.mocks) === js(expected)
    && js(data.mocks.map((m) => [m.subjectMain, m.status, m.moduleCode, m.day])) === js([["Methodenlehre", "submitted", "S:methodenlehre", isoOfDay(TUE + 25)],
      ["Statistik I", "graded", "M5", isoOfDay(TUE + 28)], ["Statistik II", "planned", "S:statistik-ii", isoOfDay(TUE + 30)], ["Statistik I", "running", "M5", isoOfDay(TUE + 89)]]),
  data.mocks);
  const xv = await fetchProfiles(X, NOW);
  check("another user's view holds none of his rows", js(xv.exams.map((e) => e.date)) === js(["2026-12-15"]) && !xv.mocks.length && !xv.calibration.d28.modules.length);
}

main().catch((err) => { console.error(err); process.exit(1); });
