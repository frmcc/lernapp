/**
 * The harness of suite conceptrename (tests/test-concept-module-rename.ts, tests/test-concept-module-rename-2.ts), on top of
 * tests/concept-t1-only-harness.ts (a throwaway SQLite, one account, a per-module builder): the schema's tables that carry
 * a module name, what is left under a name, and one module filled with a row in every table the name lives in.
 * Statistics and maths content only (root rule 12).
 */
import fs from "node:fs";
import type { PrismaClient } from "@prisma/client";
import type { world } from "./concept-t1-only-harness";

export const js = (v: unknown) => JSON.stringify(v);

/** Every model of the schema with a `subjectMain` column, and whether it has a `semester` beside it: read from the schema
 *  file, so a table added later is checked here without anyone remembering to. */
export function namedModels(): { model: string; semester: boolean }[] {
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  return [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].flatMap(([, model, body]) =>
    (/^\s+subjectMain\s+String/m.test(body) ? [{ model, semester: /^\s+semester\s+Int/m.test(body) }] : []));
}
/** A finished job keeps its label (`concept-module-rename.ts`' header: not renamed). */
export const NOT_RENAMED = new Set(["BackgroundJob"]);
export const delegateOf = (db: PrismaClient, model: string) =>
  (db as unknown as Record<string, { count: (a: { where: Record<string, unknown> }) => Promise<number> }>)[model.charAt(0).toLowerCase() + model.slice(1)];
/** Rows of the account still under (semester, name), per model that should hold none. */
export async function leftUnder(db: PrismaClient, userId: string, semester: number, name: string): Promise<string[]> {
  const out: string[] = [];
  for (const m of namedModels()) {
    if (NOT_RENAMED.has(m.model)) continue;
    // a log row and a run carry no semester: this account's world keeps the name to one semester where those are counted
    const n = await delegateOf(db, m.model).count({ where: { userId, subjectMain: name, ...(m.semester ? { semester } : {}) } });
    if (n) out.push(`${m.model}:${n}`);
  }
  return out;
}

/** One module with a row in every table the name lives in. `key` = "<semester>|<name>". */
export async function fill(db: PrismaClient, userId: string, m: { semester: number; subjectMain: string; moduleCode: string }, built: Awaited<ReturnType<Awaited<ReturnType<typeof world>>["module"]>>,
  TUE: number, date: (d: number) => Date) {
  const key = `${m.semester}|${m.subjectMain}`, mod = { userId, semester: m.semester, subjectMain: m.subjectMain };
  const iso = (d: number) => date(d).toISOString().slice(0, 10);
  const exam = await db.exam.create({ data: { ...mod, label: "Klausur", date: date(TUE + 20) } });
  await db.conceptModuleProfile.create({ data: { ...mod, moduleCode: m.moduleCode } });
  await db.conceptMock.create({ data: { ...mod, moduleCode: m.moduleCode, examId: exam.id, plannedDay: date(TUE + 13), status: "planned", durationMin: 30 } });
  const seminar = await db.conceptAttachment.create({ data: { ...mod, uploadId: `module:${key}`, scope: "module", kind: "seminar", name: "Seminar 1.pdf", format: "pdf", sha256: "a".repeat(64), pageCount: 4 } });
  await db.conceptAttachment.create({ data: { ...mod, uploadId: built.lecture.uploadId, kind: "check", name: "Kontrollfragen.pdf", format: "pdf", sha256: "b".repeat(64), pageCount: 2 } });
  const src = { ...mod, ordinal: 0, mimeType: "application/pdf", format: "pdf", pageCount: 4 };
  await db.conceptSource.create({ data: { ...src, uploadId: built.lecture.uploadId, name: "VL 1.pdf", sha256: "c".repeat(64) } });
  await db.conceptSource.create({ data: { ...src, uploadId: `module:${key}`, name: "Seminar 1.pdf", sha256: "a".repeat(64), kind: "attachment" } });
  const today = await db.conceptRunde.create({ data: { ...mod, key: `${key}#1@${iso(TUE)}`, studyDay: TUE, status: "done" } });
  const old = await db.conceptRunde.create({ data: { ...mod, key: `${key}#1@${iso(TUE - 7)}`, studyDay: TUE - 7, status: "done" } });
  const item = { ...mod, moduleCode: m.moduleCode, lectureId: built.lecture.id, conceptId: built.base.id, family: "reverse_cue", lane: "team", text: "Was misst die Spannweite?", secret: "{}" };
  const live = await db.conceptItem.create({ data: { ...item, dedupeKey: `live-${key}`, status: "live" } });
  const retired = await db.conceptItem.create({ data: { ...item, dedupeKey: `retired-${key}`, status: "retired" } });
  await db.conceptItem.updateMany({ where: { id: retired.id }, data: { updatedAt: date(TUE - 30) } });
  const t1 = await built.fact("Mittelwert", "T1");
  const swept = await built.fact("Schiefe", "T2", { sweepOnly: true, nextReviewDate: null, ladderDueDate: date(TUE - 12) });
  await db.conceptMemory.updateMany({ where: { id: swept.rowId }, data: { updatedAt: date(TUE - 3) } });
  const ladder = await db.concept.create({ data: { ...mod, userId, lectureId: built.lecture.id, moduleCode: m.moduleCode, handle: `L-${key}`, name: "Quartil", rank: "A", card: "{}", examKey: `${key}@${iso(TUE + 20)}` } });
  await db.reviewLog.create({ data: { id: `cl_${built.lecture.id}_${TUE}`, userId, subjectMain: m.subjectMain, subjectSub: "VL 1", level: 2, passed: true, source: "concepts", itemId: built.lecture.id } });
  await db.moduleLink.create({ data: { ...mod, code: "M24" } });
  await db.moduleTodo.create({ data: { userId, anchor: `s:${key}`, rowKey: `todo-${key}`, text: "Übungsblatt 2 rechnen" } });
  await db.moduleNote.create({ data: { userId, anchor: `s:${key}`, rowKey: `note-${key}`, body: "Varianz vor der Klausur wiederholen" } });
  const run = await db.conceptRun.create({ data: { id: built.lecture.uploadId, userId, kind: "upload", status: "done", priorityClass: 2, callCap: 40, subjectMain: m.subjectMain, label: `${m.subjectMain} · VL 1` } });
  const v1 = await db.sRSItem.create({ data: { ...mod, subjectSub: "Altklausur", nextReviewDate: date(TUE + 2) } });
  await db.reviewLog.create({ data: { userId, subjectMain: m.subjectMain, subjectSub: "Altklausur", level: 1, passed: false, itemId: v1.id } });
  await db.backgroundJob.create({ data: { userId, type: "concept_team_upload", status: "done", subjectMain: m.subjectMain, subjectSub: "VL 1" } });
  return { exam, seminar, today, old, live, retired, t1, swept, ladder, run, v1 };
}
