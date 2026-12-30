// @suite conceptrename
// A module renamed (owner, 2026-11-24: „change names of the modules … without it breaking“) — every copy of the name moves, nothing else
/*
 * npm run test:conceptrename — harness: tests/concept-t1-only-harness.ts (a throwaway SQLite, no dotenv, no Turso, no model
 * call; statistics and maths only). `src/lib/concepts/concept-module-rename.ts › renameModule`:
 *   §1 the request and the refusals — nothing is written by a refused rename
 *   §2 a rename moves every table that carries the name (found from the schema itself, so a new table cannot be forgotten),
 *      the key strings, his switches, preset and hidden name; dates, levels and `updatedAt` instants stay; another module
 *      and another semester's module of the same name are untouched; the day plan and the library read the new name
 * Part 2 (tests/test-concept-module-rename-2.ts): §3 the module code, §4 a rename cut short is finished by the same call.
 * Harness: tests/concept-module-rename-harness.ts.
 */
import fs from "node:fs";
import type { PrismaClient } from "@prisma/client";
import { delegateOf, fill, js, namedModels } from "./concept-module-rename-harness";
import { ANA, STAT, check, failures, keyOf, withDb, world } from "./concept-t1-only-harness";

type R = typeof import("../src/lib/concepts/concept-module-rename");

async function refusals(db: PrismaClient, R: R, TUE: number, date: (d: number) => Date) {
  console.log("§1 the request and the refusals");
  const P = R.parseRenameRequest;
  check("the body: {semester, subjectMain, name} — the old name as stored, the new one trimmed with single spaces; another shape refused",
    js(P({ semester: 3, subjectMain: " Statistik II", name: "  M5   Statistik 2 " })) === js({ semester: 3, from: " Statistik II", to: "M5 Statistik 2" })
    && js(P({ semester: 3, subjectMain: "Statistik II", name: "   " })) === js({ semester: 3, from: "Statistik II", to: "" })
    && [null, [], "x", {}, { semester: 3, name: "A" }, { semester: 3, subjectMain: "", name: "A" }, { semester: 3.5, subjectMain: "S", name: "A" }, { semester: "3", subjectMain: "S", name: "A" },
      { semester: 3, subjectMain: "S", name: 7 }, { semester: -1, subjectMain: "S", name: "A" }].every((b) => P(b) === null));
  const w = await world(db, "rename-refuse", TUE, date);
  const s = await w.module(STAT);
  await w.module(ANA);
  await fill(db, w.userId, STAT, s, TUE, date);
  const snap = async () => js(await Promise.all([db.conceptLecture.findMany({ where: { userId: w.userId }, orderBy: { id: "asc" } }), db.conceptMemory.findMany({ where: { userId: w.userId }, orderBy: { id: "asc" } }),
    db.exam.findMany({ where: { userId: w.userId } }), db.appConfig.findMany({ where: { userId: w.userId } }), db.conceptRunde.findMany({ where: { userId: w.userId }, orderBy: { id: "asc" } })]));
  const before = await snap();
  const go = (to: string, from = STAT.subjectMain, semester = STAT.semester) => R.renameModule(w.userId, { semester, from, to }, date(TUE));
  const says = async (to: string, error: string, status: number, from?: string, semester?: number) => js(await go(to, from, semester)) === js({ ok: false, status, error });
  check("an empty name, one over 200 characters or one with a line break: 400 „name“; the name it has: 400 „same“",
    await says("", "name", 400) && await says("S".repeat(R.MODULE_NAME_MAX + 1), "name", 400) && await says("Statistik\n2", "name", 400) && await says(STAT.subjectMain, "same", 400));
  check("a module that does not exist (another name, another semester): 404", await says("X", "not_found", 404, "Stochastik") && await says("X", "not_found", 404, STAT.subjectMain, 4));
  check("a name another module of the semester holds: 409 „taken“", await says(ANA.subjectMain, "taken", 409));
  const open = await db.conceptRunde.create({ data: { userId: w.userId, ...{ semester: STAT.semester, subjectMain: STAT.subjectMain }, key: "open-runde", studyDay: TUE, status: "open" } });
  const busyRunde = await says("Statistik 2", "busy", 409);
  await db.conceptRunde.delete({ where: { id: open.id } });
  const upload = await db.conceptRun.create({ data: { userId: w.userId, kind: "upload", status: "queued", priorityClass: 2, callCap: 40, subjectMain: STAT.subjectMain } });
  const busyRun = await says("Statistik 2", "busy", 409);
  await db.conceptRun.delete({ where: { id: upload.id } });
  const job = await db.backgroundJob.create({ data: { userId: w.userId, type: "concept_team_upload", status: "processing", subjectMain: STAT.subjectMain, subjectSub: "VL 2", updatedAt: new Date(date(TUE).getTime() - 60_000) } });
  const busyJob = await says("Statistik 2", "busy", 409);
  await db.backgroundJob.delete({ where: { id: job.id } });
  await db.conceptMock.updateMany({ where: { userId: w.userId }, data: { status: "running" } });
  const busyMock = await says("Statistik 2", "busy", 409);
  await db.conceptMock.updateMany({ where: { userId: w.userId }, data: { status: "planned" } });
  check("a Runde of it open, an upload or build in work, a job running (its last beat a minute ago), a mock being sat: 409 „busy“ each", busyRunde && busyRun && busyJob && busyMock, [busyRunde, busyRun, busyJob, busyMock]);
  check("no refused rename wrote a row", (await snap()) === before);
  const src = fs.readFileSync("src/lib/concepts/concept-module-rename.ts", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  check("the lib never opens a transaction (root rule 5) and writes no date", !/\$transaction|nextReviewDate|ladderDueDate/.test(src));
}

async function moves(db: PrismaClient, R: R, TUE: number, date: (d: number) => Date) {
  console.log("§2 a rename moves every copy of the name");
  const T = await import("../src/lib/concepts/concept-t1-only");
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const now = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
  const w = await world(db, "rename-moves", TUE, date);
  const s = await w.module(STAT), a = await w.module(ANA);
  const other = await w.module({ semester: 4, subjectMain: STAT.subjectMain, moduleCode: "M9" }); // the same name, another semester
  const f = await fill(db, w.userId, STAT, s, TUE, date);
  await fill(db, w.userId, ANA, a, TUE, date);
  await db.reviewLog.create({ data: { userId: w.userId, subjectMain: STAT.subjectMain, subjectSub: "VL 9", level: 1, passed: true, source: "concepts", itemId: other.lecture.id } });
  await db.conceptRun.create({ data: { id: other.lecture.uploadId, userId: w.userId, kind: "upload", status: "done", priorityClass: 2, callCap: 40, subjectMain: STAT.subjectMain, label: `${STAT.subjectMain} · VL 9` } });
  await T.setT1Only(w.userId, { ...STAT, on: true }, now);
  await T.setPaused(w.userId, { ...ANA, on: true }, now);
  await db.appConfig.update({ where: { userId: w.userId }, data: { modulePresets: js(["Analysis I", STAT.subjectMain, "Stochastik"]), statsFilter: js({ since: null, hidden: [STAT.subjectMain] }) } });
  const TO = "Statistik 2", own = { userId: w.userId, semester: STAT.semester };
  // `updatedAt` moves with the write on a plain row (as a code rename's does); where a reader dates by it, it is checked below
  const rowsOf = async (name: string) => js(await db.conceptMemory.findMany({ where: { ...own, subjectMain: name }, orderBy: { id: "asc" }, omit: { subjectMain: true, updatedAt: true } }));
  const memBefore = await rowsOf(STAT.subjectMain);
  const otherBefore = js(await Promise.all(["conceptLecture", "conceptMemory", "concept"].map((m) => (db as unknown as Record<string, { findMany: (a: unknown) => Promise<unknown> }>)[m]
    .findMany({ where: { userId: w.userId, semester: { in: [4] } }, orderBy: { id: "asc" } }))));
  const anaBefore = js(await Promise.all([db.conceptMemory.findMany({ where: { ...own, subjectMain: ANA.subjectMain }, orderBy: { id: "asc" } }), db.exam.findMany({ where: { ...own, subjectMain: ANA.subjectMain } })]));
  const lecturesBefore = (await fetchLibrarySummary(w.userId, now)).modules.find((m) => m.subjectMain === STAT.subjectMain && m.semester === 3)?.lectureCount;
  const planBefore = (await Q.buildPlanInput(w.userId, now)).input.candidates.filter((c) => c.semester === 3 && c.subjectMain === STAT.subjectMain).map((c) => c.unitId).sort();

  // an upload of it a deploy killed: its job stays `processing`, its heartbeat stopped 11 minutes ago (bug sweep 2026-11-26)
  await db.backgroundJob.create({ data: { userId: w.userId, type: "concept_team_upload", status: "processing", subjectMain: STAT.subjectMain, subjectSub: "VL 3", updatedAt: new Date(now.getTime() - 11 * 60_000) } });
  const res = await R.renameModule(w.userId, { semester: 3, from: STAT.subjectMain, to: TO }, now);
  check("renamed: ok with the new name and a count of row writes — a dead job of the module (no beat for 11 min) does not refuse it", res.ok && res.subjectMain === TO && res.rows > 15, res);
  const models = namedModels();
  check("the schema's tables with a module name are all known here (a new one must be moved, or named as not renamed)",
    // ConceptProject is named here as NOT renamed: a Referat project's module key is written once, and `renameModule` refuses
    // it as `from` and as `to` (tests/test-concept-project.ts pins both), so no row of it ever carries a renamed module
    js(models.map((m) => m.model).sort()) === js(["BackgroundJob", "Concept", "ConceptAttachment", "ConceptItem", "ConceptLecture", "ConceptMemory", "ConceptMock", "ConceptModuleProfile", "ConceptProject", "ConceptRun",
      "ConceptRunde", "ConceptSource", "Exam", "ModuleLink", "ReviewLog", "SRSItem"]), models.map((m) => m.model).sort());
  // semester 4's module keeps the old name: count per semester where the table has one, by this module's own ids where not
  const left: string[] = [];
  for (const m of models.filter((x) => x.semester)) {
    const n = await delegateOf(db, m.model).count({ where: { userId: w.userId, semester: 3, subjectMain: STAT.subjectMain } });
    if (n) left.push(`${m.model}:${n}`);
  }
  check("no row of semester 3 carries the old name in any table that has a semester", left.length === 0, left);
  const logs = await db.reviewLog.findMany({ where: { userId: w.userId }, select: { subjectMain: true, itemId: true } });
  const runs = await db.conceptRun.findMany({ where: { userId: w.userId }, select: { id: true, subjectMain: true, label: true } });
  check("his review log: the rows of this module's lecture and v1 item moved, the other semester's row of the same name did not",
    logs.filter((l) => l.itemId === s.lecture.id || l.itemId === f.v1.id).every((l) => l.subjectMain === TO) && logs.find((l) => l.itemId === other.lecture.id)?.subjectMain === STAT.subjectMain, logs);
  check("the build runs: this module's run by its upload id, name and label („{module} · {title}“); the other semester's kept",
    js(runs.find((r) => r.id === s.lecture.uploadId)) === js({ id: s.lecture.uploadId, subjectMain: TO, label: `${TO} · VL 1` })
    && runs.find((r) => r.id === other.lecture.uploadId)?.subjectMain === STAT.subjectMain, runs);
  check("a finished job and the dead one keep their label (history)", (await db.backgroundJob.count({ where: { userId: w.userId, subjectMain: STAT.subjectMain } })) === 2);
  const key = "3|Statistik II", newKey = `3|${TO}`;
  const sem = await db.conceptAttachment.findUniqueOrThrow({ where: { id: f.seminar.id } });
  const todays = await db.conceptRunde.findUniqueOrThrow({ where: { id: f.today.id } }), olds = await db.conceptRunde.findUniqueOrThrow({ where: { id: f.old.id } });
  check("the key strings: the module seminar's uploadId (attachment and its source), the ladder concept's examKey, today's Runde key; an older Runde keeps its key (history) under the new name",
    sem.uploadId === `module:${newKey}` && (await db.conceptSource.count({ where: { userId: w.userId, uploadId: `module:${newKey}` } })) === 1
    && (await db.conceptSource.count({ where: { userId: w.userId, uploadId: `module:${key}` } })) === 0
    && (await db.concept.findUniqueOrThrow({ where: { id: f.ladder.id } })).examKey?.startsWith(`${newKey}@`) === true
    && todays.key.startsWith(`${newKey}#1@`) && olds.key.startsWith(`${key}#1@`) && olds.subjectMain === TO, [sem.uploadId, todays.key, olds.key]);
  check("the Modul-Space's rows follow: the link, the to-do's and the note's anchor", (await db.moduleLink.count({ where: { ...own, subjectMain: TO } })) === 1
    && (await db.moduleTodo.count({ where: { userId: w.userId, anchor: `s:${newKey}` } })) === 1 && (await db.moduleNote.count({ where: { userId: w.userId, anchor: `s:${newKey}` } })) === 1
    && (await db.moduleTodo.count({ where: { userId: w.userId, anchor: `s:${key}` } })) === 0);
  check("no memory row changed but for its name: dates, levels, flags, version", (await rowsOf(TO)) === memBefore);
  check("`updatedAt` kept where a reader dates by it: the sweep-only row's demotion, the retired item",
    (await db.conceptMemory.findUniqueOrThrow({ where: { id: f.swept.rowId } })).updatedAt.getTime() === date(TUE - 3).getTime()
    && (await db.conceptItem.findUniqueOrThrow({ where: { id: f.retired.id } })).updatedAt.getTime() === date(TUE - 30).getTime());
  const cfg = await db.appConfig.findUniqueOrThrow({ where: { userId: w.userId } });
  const map = T.parseT1Only(cfg.conceptT1Only);
  check("his switches follow the module („Nur T1“ under the new key, none under the old); the other module's pause stays",
    T.t1OnlyOn(map, newKey) && !map.has(key) && T.pausedOn(map, keyOf(ANA)), cfg.conceptT1Only);
  check("the upload preset is renamed in its place; the Statistik's hidden name gains the new one",
    cfg.modulePresets === js(["Analysis I", TO, "Stochastik"]) && js(JSON.parse(cfg.statsFilter ?? "{}").hidden) === js([STAT.subjectMain, TO]), [cfg.modulePresets, cfg.statsFilter]);
  check("the typed code stays: every row of the module still M5", (await db.conceptLecture.count({ where: { ...own, subjectMain: TO, moduleCode: "M5" } })) === 1
    && (await db.conceptMemory.count({ where: { ...own, subjectMain: TO, moduleCode: { not: "M5" } } })) === 0);
  check("the other module and the other semester's module of the same name are byte-identical",
    js(await Promise.all([db.conceptMemory.findMany({ where: { ...own, subjectMain: ANA.subjectMain }, orderBy: { id: "asc" } }), db.exam.findMany({ where: { ...own, subjectMain: ANA.subjectMain } })])) === anaBefore
    && js(await Promise.all(["conceptLecture", "conceptMemory", "concept"].map((m) => (db as unknown as Record<string, { findMany: (a: unknown) => Promise<unknown> }>)[m]
      .findMany({ where: { userId: w.userId, semester: { in: [4] } }, orderBy: { id: "asc" } })))) === otherBefore);
  const lib = await fetchLibrarySummary(w.userId, now);
  const card = lib.modules.find((m) => m.semester === 3 && m.subjectMain === TO);
  check("the library: one card under the new name with its lectures, its „Nur T1“ on, none under the old name in that semester",
    !!card && card.lectureCount === lecturesBefore && card.t1Only === true && !lib.modules.some((m) => m.semester === 3 && m.subjectMain === STAT.subjectMain), lib.modules.map((m) => [m.semester, m.subjectMain]));
  const planAfter = (await Q.buildPlanInput(w.userId, now)).input.candidates.filter((c) => c.semester === 3 && c.subjectMain === TO).map((c) => c.unitId).sort();
  check("the day plan: the same candidates, now under the new name", planAfter.length > 0 && js(planAfter) === js(planBefore), [planBefore, planAfter]);
  const view = (await Q.fetchDayPlan(w.userId, now)).view!;
  check("…and the day view names the module by its new name, its done Runde of today among them", view.runden.some((r) => r.subjectMain === TO && r.state === "done")
    && !js(view).includes(`"${STAT.subjectMain}","semester":3`) && view.exams.some((e) => e.subjectMain === TO), view.runden.map((r) => [r.subjectMain, r.state]));
  check("the same rename again: 404 (nothing carries the old name there); back to the old name: every row returns",
    js(await R.renameModule(w.userId, { semester: 3, from: STAT.subjectMain, to: TO }, now)) === js({ ok: false, status: 404, error: "not_found" })
    && (await R.renameModule(w.userId, { semester: 3, from: TO, to: STAT.subjectMain }, now)).ok && (await rowsOf(STAT.subjectMain)) === memBefore);
}

async function main() {
  await withDb(async (db) => {
    const R = await import("../src/lib/concepts/concept-module-rename");
    const { berlinDateOfDay: date } = await import("../src/lib/concepts/concept-days");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const TUE = dayOfIso("2026-11-24"); // a Tuesday in term
    await refusals(db, R, TUE, date);
    await moves(db, R, TUE, date);
  });
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptrename (part 1): all checks passed");
  process.exit(0);
}
main().catch((err) => { console.error(err); process.exit(1); });
