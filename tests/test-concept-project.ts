// @suite conceptproject
// Konzept-Lernen — a Referat project is a module of its own, planned alone and never in his normal days (concept-project*.ts).
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every instant is passed in;
 * statistics fixtures (root rule 12). docs/concepts-project.md.
 *
 * §1 the contract and the scope, pure · §2 without a project every plan is the same · §3 with one: his day does not
 * move, the project is planned alone on its own minutes, its Runden and answers stay its own · §4 the rest map, the
 * Bibliothek, the section's read, another module's Klausur, the rename · §5 uploads: a project's source moves no upload's
 * caps · §6 the night writes for it · §7 a database without the table. The upload itself: tests/test-concept-project-upload.ts.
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
const HOUR = 3_600_000;
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-project-test-"));
  const dbUrl = `file:${path.join(dir, "project.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const C = await import("../src/lib/concepts/concept-project");
    const S = await import("../src/lib/concepts/concept-project-scope");
    const Store = await import("../src/lib/concepts/concept-project-store");
    const Q = await import("../src/lib/concepts/concept-plan-queries");
    const T = await import("../src/lib/concepts/concept-t1-only");
    const R = await import("../src/lib/concepts/concept-runde-store");
    const A = await import("../src/lib/concepts/concept-attempts");
    const Lib = await import("../src/lib/concepts/concept-library-queries");
    const Intake = await import("../src/lib/quiz/concept-team-intake");
    const N = await import("../src/lib/team/team-night");
    const NA = await import("../src/lib/team/team-night-authoring");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const Queue = await import("../src/lib/concepts/concept-team-queue");
    const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    type Mod = import("../src/lib/concepts/concept-team-types").CodeTaskModule<unknown>;
    type Build = Awaited<ReturnType<typeof Q.buildPlanInput>>;

    const TUE = dayOfIso("2026-11-10"), WED = TUE + 1, SUN = TUE + 5;
    const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
    const date = (day: number) => berlinDateOfDay(day);
    const STAT = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const TITLE = "Zentraler Grenzwertsatz", SUBJECT = `Referat · ${TITLE}`, KEY = `3|${SUBJECT}`;
    const PROJ = { semester: 3, subjectMain: SUBJECT, moduleCode: "" };
    const PAGE = "Streuungsmaße\nDie Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\nDie Spannweite ist die Differenz aus Maximum und Minimum.";
    let seq = 0;

    /** One account (Mon–Sat 60 minutes, Sunday off, semester 3) and a builder of lectures in any module. */
    async function world(tag: string) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      const userId = user.id;
      await prisma.appConfig.create({ data: { userId, conceptEngine: "team", language: "german", currentSemester: 3, conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 60, 0] }) } });
      /** A built lecture of `mod` with one concept and helpers for its facts (a T1 fact due on TUE by default). */
      async function lectureIn(mod: typeof STAT, title: string) {
        const uploadId = `up-${tag}-${++seq}`;
        const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId, ...mod, title, lane: "team", buildState: "ready", createdAt: at(TUE - 14) } });
        const source = await prisma.conceptSource.create({ data: { userId, uploadId, ordinal: 0, name: `${title}.pdf`, mimeType: "application/pdf", format: "pdf", pageCount: 4, semester: mod.semester, subjectMain: mod.subjectMain, sha256: uploadId } });
        await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId, page: 3, title, text: PAGE, words: 20 } });
        const concept = await prisma.concept.create({ data: { userId, lectureId: lecture.id, semester: mod.semester, subjectMain: mod.subjectMain, moduleCode: mod.moduleCode, handle: `K${++seq}`, name: title, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built" } });
        const fact = async (subject: string, value: string, withItem = true) => {
          const f = await prisma.conceptFact.create({
            data: { userId, conceptId: concept.id, lectureId: lecture.id, moduleCode: mod.moduleCode, sourceId: source.id, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
              subject, relation: "ist", value, keySlot: "subject", text: `${subject} ist ${value}`, anchor: `Die ${subject} ist ${value}`, page: 3, status: "verified", verifiedBy: "flash" },
          });
          await prisma.conceptMemory.create({
            data: { userId, conceptId: concept.id, lectureId: lecture.id, ...mod, unitKind: "fact", unitId: f.id, tier: "T1", phase: "review", stability: 20, reps: 3, lastReviewAt: at(TUE - 10),
              lastForm: "reverse", lastCorrect: true, ladderDueDate: date(TUE), nextReviewDate: date(TUE) },
          });
          const item = withItem ? await prisma.conceptItem.create({
            data: { userId, ...mod, lectureId: lecture.id, conceptId: concept.id, family: "reverse_cue", lane: "breadth", text: `Wie heißt: ${value}?`,
              secret: JSON.stringify({ family: "reverse_cue", key: { label: subject, ownerId: f.id, accept: [{ form: subject, origin: "key" }], pending: [] } }),
              targets: JSON.stringify({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }), dedupeKey: `k${++seq}`, status: "live" },
          }) : null;
          return { id: f.id, itemId: item?.id ?? null };
        };
        return { lecture, concept, fact };
      }
      return { userId, lectureIn };
    }
    /** What a plan input says of the day, in an order that does not depend on row ids. */
    const shape = (b: Build) => ({
      budget: b.input.budget, minutesDone: b.input.minutesDone, firstRunde: b.input.firstRunde, introducedToday: b.input.introducedToday,
      candidates: b.input.candidates.map((c) => `${c.key}|${c.kind}|${c.lane}|${c.hasItem}|${c.minutes}`).sort(), taken: [...b.taken].sort(),
    });
    const unitIds = (b: Build) => new Set(b.input.candidates.map((c) => c.unitId));
    const roundKeys = async (userId: string, now: Date, project?: string) => (await Q.fetchDayPlan(userId, now, { view: false, project })).rounds.map((r) => r.key);

    console.log("§1 the contract and the scope, pure");
    check("a project's module name: its prefix and the title on one line", C.projectSubjectOf("  Zentraler   Grenzwertsatz ") === SUBJECT && C.isProjectSubject(SUBJECT) && !C.isProjectSubject("Statistik II"));
    check("create needs a title; an edit may leave it out", C.parseProjectFields({ task: "x" }, false) === null && eq(C.parseProjectFields({ task: " x " }, true), { task: "x" })
      && C.parseProjectFields({ title: "   " }, false) === null && C.parseProjectFields({ title: "a".repeat(81) }, false) === null);
    check("minutes are clamped to the policy's range; a day is yyyy-mm-dd or null", C.parseProjectFields({ title: "T", minutes: 3 }, false)?.minutes === 5
      && C.parseProjectFields({ title: "T", minutes: 500 }, false)?.minutes === 120 && C.parseProjectFields({ title: "T", dueDate: "2027-04-20" }, false)?.dueDate === "2027-04-20"
      && C.parseProjectFields({ title: "T", dueDate: null }, false)?.dueDate === null && C.parseProjectFields({ title: "T", dueDate: "20.4.2027" }, false) === null);
    check("the days-left label", C.daysLeftLabel(0, true) === "heute" && C.daysLeftLabel(1, true) === "in 1 Tag" && C.daysLeftLabel(142, true) === "in 142 Tagen" && C.daysLeftLabel(-3, false) === "3 days ago");
    check("a study Runde's key names its module, a mock's none", S.moduleKeyOfRunde(`${KEY}#2@2026-11-10`) === KEY && S.moduleKeyOfRunde("3|Statistik II#1@2026-11-10") === "3|Statistik II"
      && S.moduleKeyOfRunde("mock:abc") === null && S.moduleKeyOfRunde("3|A#B#12@2026-11-10") === "3|A#B");
    const P1 = { id: "p", key: KEY, semester: 3, subjectMain: SUBJECT, minutes: 20, active: true };
    const none = { projects: new Map(), only: null }, main = { projects: new Map([[KEY, P1]]), only: null }, own = { projects: new Map([[KEY, P1]]), only: P1 };
    const rows = [STAT, PROJ];
    check("no project: the scope filters nothing (the same array)", S.scopeTest(none) === null && S.inScope(rows, none) === rows);
    check("his normal day holds no project row, a project's scope only its own", eq(S.inScope(rows, main), [STAT]) && eq(S.inScope(rows, own), [PROJ]));
    const merged = T.withProjects(new Map(), main);
    check("the rest map: a project's module rests every row, a core and a T1 row too", T.projectOn(merged, KEY)
      && T.restsUnderT1Only({ ...PROJ, unitKind: "core", tier: "T1", focus: "", sweepOnly: false }, merged) && !T.restsUnderT1Only({ ...STAT, unitKind: "fact", tier: "T2", focus: "", sweepOnly: false }, merged));
    check("in its own scope the project's entry is left out whole (no rest, no past)", !T.withProjects(new Map([[KEY, { on: false, at: null, past: true as const }]]), own).has(KEY));
    check("the derived flag is never stored", T.serializeT1Only(merged) === JSON.stringify({ [KEY]: { on: false, at: null } }) && T.SCOPE_RULES.includes("project"));
    const nA = { deep: [{ conceptId: "c1", depth: 2 as const, form: null, partnerId: null, examFormat: false }], closed: [{ factId: "f1", format: "sc" as const }], quick: { factIds: ["f1"], setIds: [], coreIds: [] }, discrimination: [] };
    const nB = { deep: [{ conceptId: "c1", depth: 2 as const, form: null, partnerId: null, examFormat: false }, { conceptId: "c9", depth: 1 as const, form: null, partnerId: null, examFormat: false }],
      closed: [{ factId: "f1", format: "sc" as const }], quick: { factIds: ["f9", "f1"], setIds: ["s9"], coreIds: [], focusIds: ["f9"] }, discrimination: [{ conceptId: "c9", partnerId: "c1" }] };
    const joined = NA.joinNeeds(nA, nB);
    check("two plans' needs join, the first plan's first, nothing twice", eq(joined.deep.map((d) => d.conceptId), ["c1", "c9"]) && joined.closed.length === 1
      && eq(joined.quick, { factIds: ["f1", "f9"], setIds: ["s9"], coreIds: [], focusIds: ["f9"] }) && joined.discrimination.length === 1, joined);

    console.log("§2 without a project every plan is the same");
    const w = await world("day");
    const stat = await w.lectureIn(STAT, "Streuungsmaße");
    const s1 = await stat.fact("Varianz", "die mittlere quadrierte Abweichung vom Mittelwert");
    await stat.fact("Spannweite", "die Differenz aus Maximum und Minimum");
    const sOpen = await stat.fact("Standardabweichung", "die Wurzel der Varianz", false);
    const day0 = shape(await Q.buildPlanInput(w.userId, at(TUE))), keys0 = await roundKeys(w.userId, at(TUE));
    check("his day: three due units, 60 minutes, a Runde of Statistik II", day0.candidates.length === 3 && day0.budget === 60 && keys0.length === 1 && keys0[0].startsWith("3|Statistik II#"), { day0, keys0 });
    check("no project → no scope read changes anything", (await S.planScopeOf(w.userId, at(TUE))).projects.size === 0 && (await T.readT1OnlySafely(w.userId, at(TUE))).size === 0);
    const made = await Store.createProject(w.userId, { title: TITLE, task: "Erkläre den zentralen Grenzwertsatz und seine Voraussetzungen.", parentSubject: "Statistik II", dueDate: "2027-04-20", minutes: 20 });
    check("a project is created with its own module key", made.ok && (await S.readProjectModules(w.userId)).get(KEY)?.minutes === 20, made);
    check("the same title a second time is refused", eq(await Store.createProject(w.userId, { title: TITLE }), { ok: false, status: 409, error: "exists" }));
    check("an empty project leaves his day as it was", eq(shape(await Q.buildPlanInput(w.userId, at(TUE))), day0) && eq(await roundKeys(w.userId, at(TUE)), keys0));
    check("a key that names no project is refused, never planned as his day", await Q.buildPlanInput(w.userId, at(TUE), { project: "3|Statistik II" }).then(() => false, () => true));

    console.log("§3 with a project: his day does not move, the project is planned alone");
    const proj = await w.lectureIn(PROJ, "Lindeberg-Lévy");
    const p1 = await proj.fact("Stichprobenmittel", "der Mittelwert einer Stichprobe");
    const p2 = await proj.fact("Standardfehler", "die Standardabweichung des Stichprobenmittels");
    const pOpen = await proj.fact("Grenzverteilung", "die Normalverteilung", false);
    const dayP = await Q.buildPlanInput(w.userId, at(TUE));
    check("his day is byte-identical with a project that has due rows", eq(shape(dayP), day0) && eq(await roundKeys(w.userId, at(TUE)), keys0), shape(dayP));
    check("none of the project's units is a candidate of his day", ![p1.id, p2.id, pOpen.id].some((id) => unitIds(dayP).has(id)));
    const own1 = await Q.buildPlanInput(w.userId, at(TUE), { project: KEY });
    check("the project's plan holds its three units and none of his day's", eq([...unitIds(own1)].sort(), [p1.id, p2.id, pOpen.id].sort()) && !unitIds(own1).has(s1.id));
    check("…on its own minutes, also on a day his calendar gives none", own1.input.budget === 20 && (await Q.buildPlanInput(w.userId, at(SUN), { project: KEY })).input.budget === 20
      && (await Q.buildPlanInput(w.userId, at(SUN))).input.budget === 0);
    const keysP = await roundKeys(w.userId, at(TUE), KEY);
    check("its Runden carry its module key", keysP.length >= 1 && keysP.every((k) => k.startsWith(`${KEY}#`)), keysP);
    const roundP = await Q.planRoundItems(w.userId, keysP[0], at(TUE)), roundS = await Q.planRoundItems(w.userId, keys0[0], at(TUE));
    check("a Runde key finds its round in its own plan (the scope comes from the key)", roundP?.subjectMain === SUBJECT && roundP.items.length === 2 && roundS?.subjectMain === "Statistik II" && roundS.items.length === 2,
      { p: roundP?.items.length, s: roundS?.items.length });
    const runde = await R.startRunde(w.userId, keysP[0], at(TUE));
    check("the project's Runde starts", runde?.key === keysP[0] && runde.items.length === 2, runde?.items.length);
    check("…and his day has still started none: first Runde, no minute done, no key taken", eq(shape(await Q.buildPlanInput(w.userId, at(TUE))), day0));
    const own2 = await Q.buildPlanInput(w.userId, at(TUE), { project: KEY });
    check("the project's own plan counts its open Runde", own2.input.firstRunde === false && own2.input.minutesDone > 0 && own2.taken.has(keysP[0]));
    // an answer in the project, longer than his whole day's budget
    await prisma.conceptAttempt.create({ data: { userId: w.userId, itemId: p1.itemId as string, clientAttemptId: "c-proj", rundeId: runde?.id, studyDay: TUE, submittedAt: at(TUE, 11), status: "graded", verdict: "correct", answerText: "Stichprobenmittel", answerMs: 61 * 60_000 } });
    const projects = await S.readProjectModules(w.userId);
    check("a project's minutes are its own: his day's minutes done leave them out", (await A.minutesDoneToday(w.userId, at(TUE), projects)) === 0 && (await A.minutesDoneToday(w.userId, at(TUE))) === 61
      && (await Q.buildPlanInput(w.userId, at(TUE))).input.minutesDone === 0);
    const ended = await R.endRunde(w.userId, runde?.id as string, at(TUE, 12));
    check("the project's Runde ends without ending his day (no night is started early)", ended?.summary !== null && (await prisma.conceptRun.count({ where: { userId: w.userId, kind: "night" } })) === 0);
    const mainRunde = await R.startRunde(w.userId, keys0[0], at(TUE, 13));
    await R.endRunde(w.userId, mainRunde?.id as string, at(TUE, 13));
    check("nor does a Runde of his day read the project's 61 minutes as his own", (await prisma.conceptRun.count({ where: { userId: w.userId, kind: "night" } })) === 0);

    console.log("§4 the rest map, the Bibliothek, the section's read");
    const map = await T.readT1OnlySafely(w.userId, at(TUE));
    const memP = await prisma.conceptMemory.findFirstOrThrow({ where: { userId: w.userId, unitId: p2.id } });
    check("every reader of the module scope sees the project rest", T.projectOn(map, KEY) && T.restsUnderT1Only(memP, map) && T.withoutResting([memP], map).length === 0);
    check("the reader of its own scope sees it planned", !(await T.readT1OnlySafely(w.userId, at(TUE), await S.planScopeOf(w.userId, at(TUE), KEY))).has(KEY));
    const lib = await Lib.fetchLibrarySummary(w.userId, at(TUE));
    check("the Bibliothek lists his lecture and not the project's source", lib.lectures.some((l) => l.id === stat.lecture.id) && !lib.lectures.some((l) => l.id === proj.lecture.id), lib.lectures.map((l) => l.title));
    const view = (await Store.fetchProjects(w.userId, at(TUE, 14))).projects;
    check("the section reads the project: its source, its units, its own day", view.length === 1 && view[0].title === TITLE && view[0].parentSubject === "Statistik II" && view[0].dueDate === "2027-04-20"
      && view[0].daysLeft === dayOfIso("2027-04-20") - TUE && view[0].sources.length === 1 && view[0].sources[0].units === 3 && view[0].sources[0].facts.t1 === 3 && view[0].day?.budgetMin === 20
      && (view[0].day?.runden.length ?? 0) >= 1, view[0]);
    check("a project with a source is not deleted (its row keeps its module out of his days)", eq(await Store.deleteProject(w.userId, view[0].id), { ok: false, status: 409, error: "has_sources" }));
    const beforeTerm = shape(await Q.buildPlanInput(w.userId, at(TUE, 14), { project: KEY }));
    await prisma.appConfig.update({ where: { userId: w.userId }, data: { currentSemester: 4 } });
    check("a later semester moves neither the project's key nor its plan (it is never a past module in its own scope)", beforeTerm.candidates.length > 0
      && eq(shape(await Q.buildPlanInput(w.userId, at(TUE, 14), { project: KEY })), beforeTerm), beforeTerm);
    await prisma.appConfig.update({ where: { userId: w.userId }, data: { currentSemester: 3 } });
    await Store.updateProject(w.userId, view[0].id, { status: "done", title: "ZGS" });
    const doneView = (await Store.fetchProjects(w.userId, at(TUE, 14))).projects[0];
    check("a done project plans nothing, keeps its module key, and still stays out of his day", (await Q.buildPlanInput(w.userId, at(TUE), { project: KEY })).input.budget === 0
      && doneView.status === "done" && doneView.day === null && doneView.title === "ZGS" && doneView.subjectMain === SUBJECT && T.projectOn(await T.readT1OnlySafely(w.userId, at(TUE)), KEY));
    await Store.updateProject(w.userId, view[0].id, { status: "active", minutes: 30 });
    check("its minutes are his to change", (await Q.buildPlanInput(w.userId, at(TUE), { project: KEY })).input.budget === 30);
    const empty = await Store.createProject(w.userId, { title: "Leer" });
    check("an empty project is deleted", empty.ok && (await Store.deleteProject(w.userId, empty.ok ? empty.id : "")).ok && (await S.readProjectModules(w.userId)).size === 1);
    // an exam of a lecture module near: it changes his day (windows, floors), never the project's plan
    const planNoExam = shape(await Q.buildPlanInput(w.userId, at(TUE, 14), { project: KEY }));
    const exam = await prisma.exam.create({ data: { userId: w.userId, semester: 3, subjectMain: "Statistik II", label: "Klausur", date: date(TUE + 10) } });
    const withExam = await Q.buildPlanInput(w.userId, at(TUE, 14), { project: KEY });
    check("a Klausur of another module 10 days out leaves the project's plan as it is: nothing dormant, nothing demoted", eq(shape(withExam), planNoExam)
      && withExam.input.candidates.every((c) => !c.dormant && c.examInDays === null), shape(withExam));
    await prisma.exam.delete({ where: { id: exam.id } });
    const Rename = await import("../src/lib/concepts/concept-module-rename");
    check("a project's module key is never renamed, nor a module renamed onto it", eq(await Rename.renameModule(w.userId, { semester: 3, from: SUBJECT, to: "Etwas anderes" }), { ok: false, status: 404, error: "not_found" })
      && eq(await Rename.renameModule(w.userId, { semester: 3, from: "Statistik II", to: SUBJECT }), { ok: false, status: 409, error: "taken" }));
    const other = await world("other");
    check("another account sees and changes none of it", (await Store.fetchProjects(other.userId, at(TUE))).projects.length === 0
      && eq(await Store.updateProject(other.userId, view[0].id, { minutes: 5 }), { ok: false, status: 404, error: "not_found" }));

    console.log("§5 uploads: a project's source moves no upload's caps");
    const uploadRun = (input: object) => prisma.conceptRun.create({ data: { userId: w.userId, kind: "upload", status: "done", priorityClass: 2, callCap: 40, input: JSON.stringify(input), createdAt: at(TUE - 7) } });
    await uploadRun({ contentPages: 30 });
    await uploadRun({ contentPages: 30 });
    const capsBefore = await Intake.uploadCapsFor(w.userId, "Statistik II", at(TUE), 30);
    await uploadRun({ contentPages: 30, project: view[0].id });
    await uploadRun({ contentPages: 30, project: view[0].id });
    check("an upload's caps count his uploads a week without the project's sources", eq(await Intake.uploadCapsFor(w.userId, "Statistik II", at(TUE), 30), capsBefore), capsBefore);
    check("his active modules count no project module", (await Intake.activeModulesOf(w.userId, "Statistik II")) === 1);
    const caps = await Intake.projectCapsFor(w.userId, 20, 30);
    check("a source's caps come from the project's own minutes: 19 T1 at 20 minutes a day, 3 Kern, depth 4 open to 2", caps.t1Cap === 19 && caps.kernCap === 3 && caps.fullSlots === 2 && caps.t2Cap === 10
      && caps.t2Spaced === true && caps.contentPages === 30, caps);
    const low = await Intake.projectCapsFor(w.userId, 5);
    check("fewer minutes keep fewer T1 facts, never below the floor — and T2 stays spaced (a project has no sweep days to ask it in)", low.t1Cap === 4 && low.t2Spaced === true && low.kernCap === 3, low);

    console.log("§6 the night writes for the project");
    const NOW = at(TUE, 22);
    const night = await runs.ensureNightRun(w.userId, isoOfDay(WED), at(WED, 2), NOW);
    const task = await prisma.conceptTask.findFirstOrThrow({ where: { runId: night.id, key: "plan_night" } });
    const run = (await runs.readRun(night.id))!;
    const out = await (N.planNightModule as Mod).run({ userId: w.userId, language: run.language, now: NOW, run, served: null, taskId: task.id, warn: () => {} } as never, (await Queue.readTask(task.id))!);
    const quick = out.followUps.filter((t) => t.role === "author_quick").flatMap((t) => (t.input as { factIds?: string[] }).factIds ?? []);
    check("the night plans a question for the project's unit without one, beside his day's", quick.includes(pOpen.id) && quick.includes(sOpen.id), quick);
    check("…and counts the project it planned for", out.commits?.projects === 1 && out.status === "done", out.commits);

    console.log("§7 a database without the table (a revision deployed before its migration)");
    await prisma.$executeRawUnsafe('DROP TABLE "ConceptProject"');
    const unmigrated = await S.readProjectModules(w.userId).then((m) => m.size, (e: unknown) => String(e));
    check("the missing table reads as no project, never as an error", unmigrated === 0, unmigrated);
    check("…every plan loads as always (the former project is an ordinary module again), and the section lists none",
      (await Q.buildPlanInput(w.userId, at(TUE, 14))).input.budget === 60 && (await Store.fetchProjects(w.userId, at(TUE, 14))).projects.length === 0
      && (await T.readT1OnlySafely(w.userId, at(TUE))).size === 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall concept-project checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
