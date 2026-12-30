// @suite conceptexamdb
/**
 * Konzept-Lernen team engine P12 — the profiles and budget routes (`npm run test:conceptexamdb`; book §6.1, §5.4.9, D37):
 * their text (POST /api/concepts/profiles and /api/concepts/budget: the gate 401 → 403 → 409 engine, the actions, the shape
 * 400s, the store's refusals passed through, the windows re-planned and the mocks placed after a save and a budget change,
 * the masks only for a range, private no-store, the kicks) and their database effect once each, called in the routes'
 * order: a save that renames the module re-plans its windows (the profile stamped, the rows planned for the exam) and
 * re-places its mock (the new code, the profile's minutes while unassembled); a budget weekday change re-derives a masked
 * row and its return restores the stored ladder instant, `ladderDueDate` never written; a Kern cap alone masks nothing.
 * A throwaway SQLite via `prisma db push`, no dotenv, no Turso, no model call; statistics only (root rule 12).
 */
// SECTIONS (grep "  // §"): §1 the profiles route · §2 a save that renames · §3 the budget route · §4 a budget change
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
const HOUR = 3_600_000;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-exam-db-5-test-"));
  const dbUrl = `file:${path.join(dir, "examdb5.db")}`;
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
  console.log("\nconceptexamdb (tests/test-concept-exam-db-5.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { saveProfile, saveBudget } = await import("../src/lib/concepts/concept-profile-store");
  const { fetchProfiles } = await import("../src/lib/concepts/concept-profile-views");
  const { recomputeMaskedDates, recomputeUserWindows } = await import("../src/lib/concepts/concept-dial-schedule");
  const { placeUserMocks } = await import("../src/lib/concepts/concept-mock-placement");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { dayOfIso, weekdayOf } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay, berlinDayNumber } = await import("../src/lib/concepts/concept-days");

  const T = dayOfIso("2026-11-02");   // a Monday in the lecture period
  const E = T + 12;                     // the exam: Saturday 14.11.
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  const SUBJ = "Statistik II", DERIVED = "S:statistik-ii";
  let seq = 0;
  /** An account (engine team, granted, Sunday off) with one lecture of SUBJ held at T − 10, a concept, a fact and its T1 row
   *  due on `due` (both dates that day); `exam`: an Exam row of SUBJ on E. */
  const account = async (tag: string, due: number, exam: boolean) => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team", conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
    const base = { userId, semester: 3, subjectMain: SUBJ, moduleCode: DERIVED };
    const lecture = await prisma.conceptLecture.create({ data: { ...base, uploadId: `up-${++seq}`, title: "Streuungsmaße", lane: "team", buildState: "ready", createdAt: at(T - 10) } });
    const concept = await prisma.concept.create({ data: { ...base, lectureId: lecture.id, handle: `K${++seq}`, name: "Varianz", rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built" } });
    const fact = await prisma.conceptFact.create({ data: { userId, conceptId: concept.id, lectureId: lecture.id, moduleCode: DERIVED, handle: `F${++seq}`, type: "definition", facet: "definition",
      tier: "T1", subject: "Varianz", relation: "ist", value: "die mittlere quadrierte Abweichung vom Mittelwert", keySlot: "subject", text: "Varianz ist die mittlere quadrierte Abweichung vom Mittelwert",
      anchor: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", page: 3, match: "exact", status: "verified", verifiedBy: "flash" } });
    const row = await prisma.conceptMemory.create({ data: { ...base, lectureId: lecture.id, conceptId: concept.id, unitKind: "fact", unitId: fact.id, tier: "T1", phase: "review",
      stability: 4, reps: 2, lastReviewAt: at(T - 3), lastCorrect: true, ladderDueDate: berlinDateOfDay(due), nextReviewDate: berlinDateOfDay(due) } });
    const examRow = exam ? await prisma.exam.create({ data: { userId, semester: 3, subjectMain: SUBJ, date: berlinDateOfDay(E) } }) : null;
    return { userId, lecture, row, exam: examRow };
  };

  // §1 the profiles route
  console.log("§1 POST /api/concepts/profiles");
  // literal URLs: the repo graph sees both routes as this suite's text pins (`--affected`, docs/map)
  const profiles = fs.readFileSync(new URL("../src/app/api/concepts/profiles/route.ts", import.meta.url), "utf8");
  const p = (needle: string) => profiles.indexOf(needle);
  check("force-dynamic, GET and POST; the gate 401 → 403 (grant) → 409 {error:\"engine\"} before anything else", profiles.startsWith('export const dynamic = "force-dynamic";')
    && p("export async function GET()") > 0 && p("export async function POST(") > 0 && p("{ status: 401 }") < p("!access.concepts") && p("!access.concepts") < p("{ status: 403 }")
    && p("{ status: 403 }") < p('{ error: "engine" }, { status: 409 }') && (profiles.match(/const g = await gate\(\);\s*if \(g instanceof NextResponse\) return g;/g) ?? []).length === 2);
  check("the shape: save {profile, confirm?: boolean}, confirm {id}, paper_mock {moduleCode, teil 0|1|2, date, predicted, actual}, anything else 400 before any write",
    profiles.includes('if (!("profile" in b) || (b.confirm !== undefined && typeof b.confirm !== "boolean")) return null;') && profiles.includes('typeof b.id === "string" && b.id ?')
    && profiles.includes("(teil !== 0 && teil !== 1 && teil !== 2)") && p("profilesRequestOf(await req.json()") < p("{ error: SHAPE }, { status: 400 }") && p("{ error: SHAPE }, { status: 400 }") < p("await saveProfile("));
  check("the three actions → the store; a refusal answers its status with {error}; then fetchProfiles; private, no-store; fixed 500 texts",
    profiles.includes("await saveProfile(g.userId, request.profile, request.confirm === true, now)") && profiles.includes("await confirmProfile(g.userId, request.id, now)")
    && profiles.includes("await recordPaperMock(g.userId, request, now)") && profiles.includes("if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });")
    && p("if (!res.ok)") < p("return NextResponse.json(await fetchProfiles(g.userId, now), { headers: NO_STORE });") && profiles.includes('{ "Cache-Control": "private, no-store" }')
    && profiles.includes('{ error: "Failed to load the module profiles" }, { status: 500 }') && profiles.includes('{ error: "Failed to save the module profile" }, { status: 500 }') && !profiles.includes("err.message"));
  check("a save only: the windows re-planned, then the mocks placed (a failure logged, the save stands), then the kick „tap“ in after()",
    /async function replanAfterSave[\s\S]*?try \{\s*await recomputeUserWindows\(userId, now\);\s*await placeUserMocks\(userId, now\);\s*\} catch \(err\) \{\s*console\.error\(/.test(profiles)
    && /if \(request\.action === "save"\) \{\s*await replanAfterSave\(g\.userId, now\);[\s\S]*?after\(async \(\) => \{\s*try \{\s*await startDrainIfIdle\(g\.userId, "tap", origin\);/.test(profiles)
    && (profiles.match(/startDrainIfIdle\(/g) ?? []).length === 1 && (profiles.match(/replanAfterSave\(/g) ?? []).length === 2);

  // §2 a save that renames
  console.log("§2 a save that renames the module: windows re-planned, the mock re-placed");
  const A = await account("examdb5-a", T + 5, true);
  await placeUserMocks(A.userId, at(T));
  const placed = await prisma.conceptMock.findFirstOrThrow({ where: { userId: A.userId, kind: "app" } });
  check("before: the mock placed under the derived key, the default 60 minutes; the row planned for no exam", placed.moduleCode === DERIVED && placed.durationMin === 60
    && placed.status === "planned" && (await prisma.conceptMemory.findUniqueOrThrow({ where: { id: A.row.id } })).examId === null, [placed.moduleCode, placed.durationMin]);
  const now = at(T, 11);
  const saved = await saveProfile(A.userId, { semester: 3, subjectMain: SUBJ, moduleCode: "M7", examId: A.exam?.id, durationMin: 90, formatMix: { sc: 40, open_short: 30, case: 30 } }, false, now);
  if (saved.ok) { await recomputeUserWindows(A.userId, now); await placeUserMocks(A.userId, now); }
  const data = await fetchProfiles(A.userId, now);
  const mock = await prisma.conceptMock.findUniqueOrThrow({ where: { id: placed.id } });
  const rowA = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: A.row.id } });
  const profile = await prisma.conceptModuleProfile.findFirstOrThrow({ where: { userId: A.userId } });
  check("the save renamed every copy to M7 (lecture, memory row, mock)", saved.ok && (await prisma.conceptLecture.findUniqueOrThrow({ where: { id: A.lecture.id } })).moduleCode === "M7"
    && rowA.moduleCode === "M7" && mock.moduleCode === "M7", [saved, rowA.moduleCode, mock.moduleCode]);
  check("…the windows re-planned: the profile stamped „<examId>#<E>“, the row planned for the exam, its ladder day untouched", profile.windowPlannedFor === `${A.exam?.id}#${E}`
    && rowA.examId === A.exam?.id && rowA.ladderDueDate?.getTime() === A.row.ladderDueDate?.getTime(), [profile.windowPlannedFor, rowA.examId]);
  check("…the mock re-placed: same day, the profile's 90 minutes while unassembled; GET's view shows the profile and the mock under M7", mock.durationMin === 90
    && berlinDayNumber(mock.plannedDay as Date) === berlinDayNumber(placed.plannedDay as Date) && data.profiles.some((x) => x.moduleCode === "M7" && x.durationMin === 90)
    && data.mocks.some((m) => m.id === placed.id && m.moduleCode === "M7" && m.durationMin === 90), [mock.durationMin, data.mocks]);

  // §3 the budget route
  console.log("§3 POST /api/concepts/budget");
  const budget = fs.readFileSync(new URL("../src/app/api/concepts/budget/route.ts", import.meta.url), "utf8");
  const b = (needle: string) => budget.indexOf(needle);
  check("force-dynamic, POST only; the gate 401 → 403 (grant) → 409 {error:\"engine\"}, then the shape 400", budget.startsWith('export const dynamic = "force-dynamic";')
    && b("export async function POST(") > 0 && b("export async function GET") < 0 && b("{ status: 401 }") < b("!access.concepts") && b("{ status: 403 }") < b('{ error: "engine" }, { status: 409 }')
    && b('{ error: "engine" }, { status: 409 }') < b("budgetRequestOf(await req.json()") && b("budgetRequestOf(await req.json()") < b("{ error: SHAPE }, { status: 400 }"));
  check("the shape: weekdays seven finite numbers, offToday only false (no „Heute frei nehmen“), kernCap an integer, at least one of them; only those fields reach the store",
    budget.includes("b.weekdays.length !== 7 || !b.weekdays.every((m) => typeof m === \"number\" && Number.isFinite(m))") && budget.includes('typeof b.offToday !== "boolean" || b.offToday')
    && budget.includes('typeof b.kernCap !== "number" || !Number.isInteger(b.kernCap)') && budget.includes("return Object.keys(patch).length ? patch : null;") && budget.includes("const patch: BudgetRequest = {};"));
  check("saveBudget → the masks only for its range → the windows and the mocks (a failure logged) → today's day view; the kick „tap“; private, no-store; a fixed 500",
    b("await saveBudget(g.userId, request, now)") < b("if (range) await recomputeMaskedDates(g.userId, range.maskFrom, range.maskTo, now);")
    && b("if (range) await recomputeMaskedDates(") < b("await replanAfterBudget(g.userId, now);") && b("await replanAfterBudget(g.userId, now);") < b("(await fetchDayPlan(g.userId, now)).view")
    && /async function replanAfterBudget[\s\S]*?try \{\s*await recomputeUserWindows\(userId, now\);\s*await placeUserMocks\(userId, now\);\s*\} catch \(err\) \{\s*console\.error\(/.test(budget)
    && /after\(async \(\) => \{\s*try \{\s*await startDrainIfIdle\(g\.userId, "tap", origin\);/.test(budget) && budget.includes("return NextResponse.json(view, { headers: NO_STORE });")
    && budget.includes('{ error: "Failed to change the study budget" }, { status: 500 }') && (budget.match(/recomputeMaskedDates\(/g) ?? []).length === 1);

  // §4 a budget change
  console.log("§4 a budget change re-derives a masked row; a Kern cap alone masks nothing");
  const WED = T + 9;   // Wednesday 11.11.
  const B = await account("examdb5-b", WED, false);
  const stored = (await prisma.conceptMemory.findUniqueOrThrow({ where: { id: B.row.id } })).ladderDueDate?.getTime();
  const change = async (patch: Parameters<typeof saveBudget>[1], t: Date) => {
    const range = await saveBudget(B.userId, patch, t);
    if (range) await recomputeMaskedDates(B.userId, range.maskFrom, range.maskTo, t);
    await recomputeUserWindows(B.userId, t);
    await placeUserMocks(B.userId, t);
    return { range, view: (await fetchDayPlan(B.userId, t)).view };
  };
  const day = async () => { const r = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: B.row.id } }); return { next: r.nextReviewDate?.getTime(), ladder: r.ladderDueDate?.getTime() }; };
  const off = await change({ weekdays: [60, 60, 0, 60, 60, 45, 0] }, at(T));
  const masked = await day();
  check("Wednesday off: its range [today, today + 366] masked, the row due the Tuesday before, ladderDueDate untouched; the day view answered", weekdayOf(WED) === 2
    && off.range?.maskFrom === T && off.range.maskTo === T + 366 && masked.next === berlinDateOfDay(WED - 1).getTime() && masked.ladder === stored && off.view?.day !== undefined, [off.range, masked]);
  const back = await change({ weekdays: [60, 60, 60, 60, 60, 45, 0] }, at(T, 11));
  check("…given back: the stored ladder instant restored exactly", back.range !== null && js(await day()) === js({ next: stored, ladder: stored }), await day());
  await prisma.appConfig.update({ where: { userId: B.userId }, data: { conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 0, 60, 60, 45, 0] }) } });
  const cap = await change({ kernCap: 3 }, at(T, 12));
  check("a Kern cap alone: no range, no mask (a row the new calendar would mask stays on its day), the cap stored", cap.range === null && (await day()).next === stored
    && (await prisma.appConfig.findUniqueOrThrow({ where: { userId: B.userId } })).conceptKernCap === 3, [cap.range, await day()]);
  const offToday = await change({ offToday: true }, at(T, 13));
  check("…a day off taken masks [today, today + 31]: now the row moves to Tuesday", offToday.range?.maskFrom === T && offToday.range.maskTo === T + 31
    && (await day()).next === berlinDateOfDay(WED - 1).getTime() && (await day()).ladder === stored, [offToday.range, await day()]);
}

main().catch((err) => { console.error(err); process.exit(1); });
