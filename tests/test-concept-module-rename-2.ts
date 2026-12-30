// @suite conceptrename
// A module renamed, part 2 — its code follows a derived name on every copy, and a rename cut short is finished by repeating it
/*
 * npm run test:conceptrename — harness: tests/concept-module-rename-harness.ts over tests/concept-t1-only-harness.ts (a
 * throwaway SQLite, no dotenv, no Turso, no model call; statistics and maths only). Part 1: tests/test-concept-module-rename.ts.
 *   §3 the module code: a typed one stays, a derived one moves with the name on every copy; a code another module holds refuses
 *   §4 resumable: a rename cut short at any step is finished by the same call again
 *   §5 a rename of the case alone keeps the upload preset (backend sweep 2026-11-26, C9)
 */
import type { PrismaClient } from "@prisma/client";
import { fill, js, leftUnder } from "./concept-module-rename-harness";
import { check, failures, withDb, world } from "./concept-t1-only-harness";

type R = typeof import("../src/lib/concepts/concept-module-rename");

async function codes(db: PrismaClient, R: R, TUE: number, date: (d: number) => Date) {
  console.log("§3 the module code");
  const { moduleCodeOf } = await import("../src/lib/concepts/concept-facts");
  const w = await world(db, "rename-codes", TUE, date);
  const DER = { semester: 1, subjectMain: "Statistik 1", moduleCode: moduleCodeOf("Statistik 1") };
  const d = await w.module(DER);
  await fill(db, w.userId, DER, d, TUE, date);
  const at = date(TUE);
  const codesOf = async (name: string) => {
    const where = { userId: w.userId, semester: 1, subjectMain: name };
    const [l, c, m, i, k, p] = await Promise.all([db.conceptLecture.groupBy({ by: ["moduleCode"], where }), db.concept.groupBy({ by: ["moduleCode"], where }), db.conceptMemory.groupBy({ by: ["moduleCode"], where }),
      db.conceptItem.groupBy({ by: ["moduleCode"], where }), db.conceptMock.groupBy({ by: ["moduleCode"], where }), db.conceptModuleProfile.groupBy({ by: ["moduleCode"], where })]);
    return [...new Set([...l, ...c, ...m, ...i, ...k, ...p].map((x) => x.moduleCode))].sort();
  };
  const facts = async () => [...new Set((await db.conceptFact.findMany({ where: { userId: w.userId, lectureId: d.lecture.id }, select: { moduleCode: true } })).map((x) => x.moduleCode))];
  check("before: the module's code is the one its name derives („S:statistik-1“)", js(await codesOf("Statistik 1")) === js(["S:statistik-1"]) && DER.moduleCode === "S:statistik-1");
  const res = await R.renameModule(w.userId, { semester: 1, from: "Statistik 1", to: "M24 Statistik I" }, at);
  check("renamed to a name with its own code: every copy of the code moves to „M24“ — lectures, concepts, facts, memory rows, items, mock, profile",
    res.ok && js(await codesOf("M24 Statistik I")) === js(["M24"]) && js(await facts()) === js(["M24"]) && (await leftUnder(db, w.userId, 1, "Statistik 1")).length === 0, [res, await codesOf("M24 Statistik I"), await facts()]);
  const again = await R.renameModule(w.userId, { semester: 1, from: "M24 Statistik I", to: "M24 Statistik 1" }, at);
  check("a rename that keeps the code moves no code", again.ok && js(await codesOf("M24 Statistik 1")) === js(["M24"]));
  const back = await R.renameModule(w.userId, { semester: 1, from: "M24 Statistik 1", to: "Deskriptive Statistik" }, at);
  check("…and to a name without one: the name's derived code on every copy", back.ok && js(await codesOf("Deskriptive Statistik")) === js([moduleCodeOf("Deskriptive Statistik")])
    && js(await facts()) === js([moduleCodeOf("Deskriptive Statistik")]));
  // another module holds the code the new name derives: the code move would merge the two
  const held = await w.module({ semester: 2, subjectMain: "M8 Inferenzstatistik", moduleCode: "M8" });
  const taken = await R.renameModule(w.userId, { semester: 1, from: "Deskriptive Statistik", to: "M8 Statistik" }, at);
  check("a derived code another module holds: 409 „code_taken“, nothing moved", js(taken) === js({ ok: false, status: 409, error: "code_taken" })
    && (await db.conceptLecture.count({ where: { userId: w.userId, semester: 1, subjectMain: "Deskriptive Statistik" } })) === 1
    && (await db.conceptLecture.findUniqueOrThrow({ where: { id: held.lecture.id } })).moduleCode === "M8");
  // the same name in two semesters shares its derived code: moving it would carry the other semester's rows
  await w.module({ semester: 3, subjectMain: "Deskriptive Statistik", moduleCode: moduleCodeOf("Deskriptive Statistik") });
  const shared = await R.renameModule(w.userId, { semester: 1, from: "Deskriptive Statistik", to: "Statistik A" }, at);
  check("…and a derived code another semester's module of the same name shares: refused the same way", js(shared) === js({ ok: false, status: 409, error: "code_taken" }));
}

async function resumable(db: PrismaClient, R: R, TUE: number, date: (d: number) => Date) {
  console.log("§4 a rename cut short is finished by the same call");
  const { moduleCodeOf } = await import("../src/lib/concepts/concept-facts");
  const at = date(TUE), FROM = "Wahrscheinlichkeit", TO = "M9 Wahrscheinlichkeitsrechnung";
  // every way a rename can stop: after its child rows, in the middle of them, after the code move — the lectures still old
  const cuts: [string, (db: PrismaClient, userId: string) => Promise<void>][] = [
    ["only the exam and the profile moved", async (d, userId) => {
      for (const m of ["exam", "conceptModuleProfile"] as const) await (d[m] as unknown as { updateMany: (a: unknown) => Promise<unknown> }).updateMany({ where: { userId, semester: 2, subjectMain: FROM }, data: { subjectMain: TO } });
    }],
    ["every child row moved, the code and the lectures not", async (d, userId) => {
      for (const m of ["exam", "conceptModuleProfile", "conceptMock", "conceptAttachment", "conceptSource", "conceptRunde", "conceptItem", "conceptMemory", "concept", "moduleLink"] as const) {
        await (d[m] as unknown as { updateMany: (a: unknown) => Promise<unknown> }).updateMany({ where: { userId, semester: 2, subjectMain: FROM }, data: { subjectMain: TO } });
      }
    }],
    ["the code moved on the lectures alone", async (d, userId) => {
      await d.conceptLecture.updateMany({ where: { userId, moduleCode: moduleCodeOf(FROM) }, data: { moduleCode: "M9" } });
    }],
  ];
  for (const [name, cut] of cuts) {
    const w = await world(db, `rename-cut-${cuts.findIndex((c) => c[0] === name)}`, TUE, date);
    const MOD = { semester: 2, subjectMain: FROM, moduleCode: moduleCodeOf(FROM) };
    const built = await w.module(MOD);
    await fill(db, w.userId, MOD, built, TUE, date);
    await cut(db, w.userId);
    const res = await R.renameModule(w.userId, { semester: 2, from: FROM, to: TO }, at);
    const where = { userId: w.userId, semester: 2, subjectMain: TO };
    const codes = [...new Set((await Promise.all([db.conceptLecture.findMany({ where, select: { moduleCode: true } }), db.conceptMemory.findMany({ where, select: { moduleCode: true } }),
      db.conceptItem.findMany({ where, select: { moduleCode: true } }), db.conceptModuleProfile.findMany({ where, select: { moduleCode: true } })])).flat().map((x) => x.moduleCode))];
    check(`${name}: the same rename finishes it — nothing left under the old name, one code („M9“) on every copy, one profile, one exam`,
      res.ok && (await leftUnder(db, w.userId, 2, FROM)).length === 0 && js(codes) === js(["M9"]) && (await db.conceptModuleProfile.count({ where })) === 1 && (await db.exam.count({ where })) === 1
      && (await db.conceptLecture.count({ where })) === 1, [res, await leftUnder(db, w.userId, 2, FROM), codes]);
  }
}

async function caseOnly(db: PrismaClient, R: R, TUE: number, date: (d: number) => Date) {
  console.log("§5 [backend sweep 2026-11-26, C9] a rename that changes only the case keeps the upload preset");
  const at = date(TUE), presets = async (userId: string) => (await db.appConfig.findUniqueOrThrow({ where: { userId } })).modulePresets;
  const w = await world(db, "rename-case", TUE, date);
  await w.module({ semester: 1, subjectMain: "statistik i", moduleCode: "M7" }); // a typed code: no code move in play
  await db.appConfig.update({ where: { userId: w.userId }, data: { modulePresets: js(["Analysis I", "statistik i", "Stochastik"]) } });
  const res = await R.renameModule(w.userId, { semester: 1, from: "statistik i", to: "Statistik I" }, at);
  check("„statistik i“ → „Statistik I“: the preset renamed in its place (it was dropped: its own old name counted as the new one)",
    res.ok && (await presets(w.userId)) === js(["Analysis I", "Statistik I", "Stochastik"]), [res, await presets(w.userId)]);
  const v = await world(db, "rename-case-both", TUE, date);
  await v.module({ semester: 1, subjectMain: "statistik i", moduleCode: "M7" });
  await db.appConfig.update({ where: { userId: v.userId }, data: { modulePresets: js(["statistik i", "Analysis I", "Statistik I"]) } });
  const both = await R.renameModule(v.userId, { semester: 1, from: "statistik i", to: "Statistik I" }, at);
  check("counter-case: the new name already a preset of its own — the old entry leaves, no second one",
    both.ok && (await presets(v.userId)) === js(["Analysis I", "Statistik I"]), [both, await presets(v.userId)]);
}

async function main() {
  await withDb(async (db) => {
    const R = await import("../src/lib/concepts/concept-module-rename");
    const { berlinDateOfDay: date } = await import("../src/lib/concepts/concept-days");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const TUE = dayOfIso("2026-11-24"); // a Tuesday in term
    await codes(db, R, TUE, date);
    await resumable(db, R, TUE, date);
    await caseOnly(db, R, TUE, date);
  });
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptrename (part 2): all checks passed");
  process.exit(0);
}
main().catch((err) => { console.error(err); process.exit(1); });
