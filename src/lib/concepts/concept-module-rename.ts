/**
 * A module renamed (owner, 2026-11-24: „change names of the modules in my SRS app without it breaking“) — „Umbenennen“ on a
 * module card of the Bibliothek, POST /api/concepts/module.
 *
 * A module IS its name: `(semester, subjectMain)` is copied onto every row of it and into four key strings, so a new preset
 * alone starts a second module beside the old one. `renameModule` moves every copy, one `updateMany` per column, scoped to
 * him and to that semester, never inside `$transaction` (root rule 5) and without a date written (root rule 4):
 *
 *   his switches (AppConfig.conceptT1Only, its key) → Exam → ConceptModuleProfile → ConceptMock → ConceptAttachment (a
 *   module seminar's `uploadId` key too) → ConceptSource → ConceptRunde (today's `key` too) → ConceptItem → ConceptMemory →
 *   Concept (`examKey` too) → ReviewLog (his rows of these lectures and items) → ModuleLink, the Modul-Space's anchors →
 *   ConceptRun (name and label) → the module code, where it is derived from the name → the upload's preset and the
 *   Statistik's hidden name → SRSItem → ConceptLecture LAST → the rows a writer added meanwhile.
 *
 * The lectures (and a v1 module's items) are what makes a module exist for every reader, so they move last: a rename cut
 * short leaves the module under its old name, and the same rename again finishes it — every step moves only what still
 * carries the old name. Refused before any write: a name that is empty, too long or unchanged (400), a module that does not
 * exist (404), a name another module of the semester holds (409 "taken"), a Runde of it open, a mock running, an upload or
 * build of it in work (409 "busy": those copy the name as they write), and a derived code another module holds (409
 * "code_taken").
 *
 * The module code (D37; `concept-facts.ts › moduleCodeOf`): a code he typed into the profile stays. One derived from the
 * name („S:statistik-1“, or the name's own „M24“) is moved to the new name's (`concept-profile-store.ts › renameModuleCode`,
 * all nine columns) — otherwise the next upload would derive a second code and split the module's day plan.
 * `updatedAt` is kept where a reader dates by it (a sweep-only memory row's demotion, a retired or stale item), as the code
 * rename keeps it. Not renamed: BackgroundJob (a finished job's label; one in work, while it beats, refuses the rename), an older Runde's
 * `key` (only today's is matched against the plan).
 */
// SECTIONS (grep "^// §"): §1 the request · §2 what refuses it · §3 the moves · §4 his settings · §5 the rename
import { isUniqueViolation, prisma } from "@/lib/db";
import { readProjectModules } from "@/lib/concepts/concept-project-scope";
import { moduleAttachKey } from "@/lib/concepts/concept-attach";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { PROFILE_LIMITS } from "@/lib/concepts/concept-profile";
import { holdersOf, renameModuleCode } from "@/lib/concepts/concept-profile-store";
import { STALE_JOB_MS } from "@/lib/concepts/concept-slots";
import { parseT1Only, serializeT1Only } from "@/lib/concepts/concept-t1-only";
import { parseStatsFilter, serializeStatsFilter } from "@/lib/reviews/stats-filter";

// §1 the request

/** A module name's length (= every subject writer's cap: the upload route, the profile form, the presets). */
export const MODULE_NAME_MAX = PROFILE_LIMITS.subjectMax;
export interface RenameRequest { semester: number; from: string; to: string }
export type RenameRefusal = { ok: false; status: 400 | 404 | 409; error: "name" | "same" | "not_found" | "taken" | "busy" | "code_taken" };
export type RenameResult = { ok: true; subjectMain: string; rows: number } | RenameRefusal;

const refuse = (status: RenameRefusal["status"], error: RenameRefusal["error"]): RenameRefusal => ({ ok: false, status, error });
/** Control characters but none of a name: a tab or a line break never belongs in one. */
const CONTROL = /[\u0000-\u001f\u007f]/;

/** A POST body of `/api/concepts/module` — `{semester, subjectMain, name}` — or null (the route's 400): `subjectMain` as
 *  stored (never trimmed), `name` trimmed with its inner spaces single. An empty or too long name is the rename's own refusal. */
export function parseRenameRequest(body: unknown): RenameRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { semester, subjectMain, name } = body as Record<string, unknown>;
  if (typeof semester !== "number" || !Number.isInteger(semester) || semester < 0 || semester > 999) return null;
  if (typeof subjectMain !== "string" || subjectMain === "" || subjectMain.length > MODULE_NAME_MAX || typeof name !== "string") return null;
  return { semester, from: subjectMain, to: name.replace(/\s+/g, " ").trim() };
}

// §2 what refuses it

const OPEN_RUN = ["queued", "running", "parked"];
const OPEN_JOB = ["pending", "processing"];

/** Something of the module is in work and copies its name as it writes: a Runde open, a mock running, an upload or build.
 *  A job counts while it beats (`concept-slots.ts › STALE_JOB_MS`): one a deploy killed stays `processing` for good and
 *  would refuse every rename of the module (bug sweep 2026-11-26); a job whose run lives on counts through that run. */
async function busy(userId: string, m: { semester: number; subjectMain: string }, now: Date): Promise<boolean> {
  const mine = { userId, semester: m.semester, subjectMain: m.subjectMain };
  const beating = { gte: new Date(now.getTime() - STALE_JOB_MS) };
  const [runde, mock, run, job] = await Promise.all([
    prisma.conceptRunde.count({ where: { ...mine, status: "open" } }),
    prisma.conceptMock.count({ where: { ...mine, status: "running" } }),
    prisma.conceptRun.count({ where: { userId, subjectMain: m.subjectMain, status: { in: OPEN_RUN } } }),
    prisma.backgroundJob.count({ where: { userId, subjectMain: m.subjectMain, status: { in: OPEN_JOB }, updatedAt: beating } }),
  ]);
  return runde + mock + run + job > 0;
}

/** The code move the rename needs, null for none, or the refusal: only a code derived from the old name moves (to the new
 *  name's), and only while no other module holds either code — the move goes by code. */
async function codeMoveOf(userId: string, r: RenameRequest): Promise<{ from: string; to: string } | null | RenameRefusal> {
  const from = moduleCodeOf(r.from), to = moduleCodeOf(r.to);
  if (from === to) return null;
  const names = [r.from, r.to]; // a rename cut short: a profile may stand under the new name already
  const [lectures, profiles] = await Promise.all([
    prisma.conceptLecture.groupBy({ by: ["moduleCode"], where: { userId, semester: r.semester, subjectMain: { in: names } } }),
    prisma.conceptModuleProfile.groupBy({ by: ["moduleCode"], where: { userId, semester: r.semester, subjectMain: { in: names } } }),
  ]);
  const codes = [...lectures, ...profiles].map((x) => x.moduleCode).filter(Boolean);
  if (codes.some((c) => c !== from && c !== to)) return null; // a code he typed: it stays
  const own = new Set(names.map((n) => `${r.semester}|${n}`));
  for (const code of [from, to]) {
    const { subjects } = await holdersOf(userId, code, `${r.semester}|${r.from}`);
    if ([...subjects.keys()].some((k) => !own.has(k))) return refuse(409, "code_taken");
  }
  return { from, to };
}

// §3 the moves

const CHUNK = 400;
const chunks = <T>(list: readonly T[]): T[][] => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

/** The rows that carry (semester, subjectMain) on themselves, children of the lectures: each one `updateMany`. A sweep-only
 *  memory row and a retired or stale item keep their `updatedAt` (one write per stored instant, as `renameModuleCode`). */
async function moveRows(userId: string, r: RenameRequest): Promise<number> {
  const where = { userId, semester: r.semester, subjectMain: r.from }, data = { subjectMain: r.to };
  let n = 0;
  n += (await prisma.exam.updateMany({ where, data })).count;
  n += (await prisma.conceptModuleProfile.updateMany({ where, data })).count;
  n += (await prisma.conceptMock.updateMany({ where, data })).count;
  n += (await prisma.conceptAttachment.updateMany({ where, data })).count;
  n += (await prisma.conceptSource.updateMany({ where, data })).count;
  n += (await prisma.conceptRunde.updateMany({ where, data })).count;
  const dated = { ...where, status: { in: ["retired", "stale"] } };
  for (const g of await prisma.conceptItem.groupBy({ by: ["updatedAt"], where: dated })) {
    n += (await prisma.conceptItem.updateMany({ where: { ...dated, updatedAt: g.updatedAt }, data: { ...data, updatedAt: g.updatedAt } })).count;
  }
  n += (await prisma.conceptItem.updateMany({ where, data })).count;
  const sweep = { ...where, sweepOnly: true };
  for (const g of await prisma.conceptMemory.groupBy({ by: ["updatedAt"], where: sweep })) {
    n += (await prisma.conceptMemory.updateMany({ where: { ...sweep, updatedAt: g.updatedAt }, data: { ...data, updatedAt: g.updatedAt } })).count;
  }
  n += (await prisma.conceptMemory.updateMany({ where, data })).count;
  n += (await prisma.concept.updateMany({ where, data })).count;
  n += (await prisma.moduleLink.updateMany({ where, data })).count;
  return n;
}

/** The key strings that spell the module: a module seminar's `uploadId` (attachment and its sources), the ladder concepts'
 *  `examKey`, today's Runden keys (older ones are history: only today's is matched against the plan), the Modul-Space's
 *  subject anchor. Each moves by its exact old value, so a second run finds nothing left. */
async function moveKeys(userId: string, r: RenameRequest, now: Date): Promise<number> {
  const oldKey = `${r.semester}|${r.from}`, newKey = `${r.semester}|${r.to}`;
  let n = 0;
  const seminar = { where: { userId, uploadId: moduleAttachKey({ semester: r.semester, subjectMain: r.from }) }, data: { uploadId: moduleAttachKey({ semester: r.semester, subjectMain: r.to }) } };
  n += (await prisma.conceptAttachment.updateMany(seminar)).count;
  n += (await prisma.conceptSource.updateMany(seminar)).count;
  const names = { in: [r.from, r.to] }; // the rows may carry either name by now
  for (const g of await prisma.concept.groupBy({ by: ["examKey"], where: { userId, semester: r.semester, subjectMain: names, examKey: { startsWith: `${oldKey}@` } } })) {
    if (g.examKey) n += (await prisma.concept.updateMany({ where: { userId, examKey: g.examKey }, data: { examKey: newKey + g.examKey.slice(oldKey.length) } })).count;
  }
  const today = await prisma.conceptRunde.findMany({ where: { userId, semester: r.semester, subjectMain: names, studyDay: { gte: studyDayNumber(now) }, key: { startsWith: `${oldKey}#` } }, select: { id: true, key: true } });
  for (const x of today) {
    try {
      n += (await prisma.conceptRunde.updateMany({ where: { id: x.id, userId, key: x.key }, data: { key: newKey + x.key.slice(oldKey.length) } })).count;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err; // a Runde under the new key exists already: this one keeps its own
    }
  }
  for (const anchor of [prisma.moduleTodo, prisma.moduleNote] as const) {
    n += (await (anchor as typeof prisma.moduleTodo).updateMany({ where: { userId, anchor: `s:${oldKey}` }, data: { anchor: `s:${newKey}` } })).count;
  }
  return n;
}

/** His review log's rows of this module (the Statistik tab groups by name): those of its lectures (Konzept-Lernen writes
 *  `itemId` = the lecture) and of its v1 items — never another semester's module of the same name. */
async function moveReviewLog(userId: string, r: RenameRequest, itemIds: readonly string[]): Promise<number> {
  let n = 0;
  for (const ids of chunks(itemIds)) n += (await prisma.reviewLog.updateMany({ where: { userId, subjectMain: r.from, itemId: { in: ids } }, data: { subjectMain: r.to } })).count;
  return n;
}

/** The build runs of the module's uploads: a stopped one resumes under `subjectMain`, „Im Bau“ shows `label`
 *  („{module} · {title}“). With no other semester holding the old name, every run of that name is this module's. */
async function moveRuns(userId: string, r: RenameRequest, uploadIds: readonly string[]): Promise<number> {
  const elsewhere = await prisma.conceptLecture.count({ where: { userId, subjectMain: r.from, semester: { not: r.semester } } });
  const runs = await prisma.conceptRun.findMany({ where: { userId, subjectMain: r.from, ...(elsewhere ? { id: { in: [...uploadIds] } } : {}) }, select: { id: true, label: true } });
  let n = 0;
  for (const run of runs) {
    const label = run.label.startsWith(`${r.from} · `) ? r.to + run.label.slice(r.from.length) : run.label;
    n += (await prisma.conceptRun.updateMany({ where: { id: run.id, userId, subjectMain: r.from }, data: { subjectMain: r.to, label } })).count;
  }
  return n;
}

// §4 his settings

/** Compare-and-set rounds per column (one person, two or three devices). */
const CAS_ROUNDS = 4;

/** One JSON column of his settings row rewritten by `next` (null: nothing to change), compare-and-set on its string. A
 *  column that keeps changing is left as it stands: the rename's rows are what matter, the next round of it finishes this. */
async function rewriteConfig<K extends "conceptT1Only" | "statsFilter" | "modulePresets">(userId: string, column: K, next: (raw: string | null) => string | null | undefined): Promise<void> {
  for (let i = 0; i < CAS_ROUNDS; i++) {
    const row = await prisma.appConfig.findUnique({ where: { userId }, select: { conceptT1Only: true, statsFilter: true, modulePresets: true } });
    if (!row) return;
    const before = row[column] as string | null, after = next(before);
    if (after === undefined || after === before) return;
    if (column === "modulePresets" && after === null) return; // that column is never null
    const res = await prisma.appConfig.updateMany({ where: { userId, [column]: before }, data: { [column]: after } });
    if (res.count === 1) return;
  }
}

/** His per-module switches (pause, „Nur T1“, the strict ones) follow the module: the entry moves to the new key. */
const moveSwitches = (userId: string, r: RenameRequest) => rewriteConfig(userId, "conceptT1Only", (raw) => {
  const map = parseT1Only(raw), oldKey = `${r.semester}|${r.from}`, entry = map.get(oldKey);
  if (!entry) return undefined;
  map.delete(oldKey);
  if (!map.has(`${r.semester}|${r.to}`)) map.set(`${r.semester}|${r.to}`, entry);
  return serializeT1Only(map);
});

/** The upload menu's preset of that name becomes the new one (its place kept; no second entry of the new name). */
const movePreset = (userId: string, r: RenameRequest) => rewriteConfig(userId, "modulePresets", (raw) => {
  let list: unknown;
  try { list = JSON.parse(raw ?? "[]"); } catch { return undefined; }
  if (!Array.isArray(list) || !list.includes(r.from)) return undefined;
  // the old entry itself never counts as the new name (a rename of the case alone, „statistik i“ → „Statistik I“)
  const has = list.some((p) => typeof p === "string" && p !== r.from && p.toLowerCase() === r.to.toLowerCase());
  return JSON.stringify(list.flatMap((p) => (p === r.from ? (has ? [] : [r.to]) : [p])));
});

/** A module hidden from the Statistik stays hidden under its new name (the filter goes by name; the old name stays hidden
 *  too: another semester may still carry it). */
const moveHidden = (userId: string, r: RenameRequest) => rewriteConfig(userId, "statsFilter", (raw) => {
  const filter = parseStatsFilter(raw);
  if (!filter.hidden.includes(r.from) || filter.hidden.includes(r.to)) return undefined;
  return serializeStatsFilter({ ...filter, hidden: [...filter.hidden, r.to] });
});

// §5 the rename

/**
 * The module `(semester, from)` becomes `(semester, to)` on every row (the file header's order and refusals). Idempotent
 * and resumable: the lectures move last, every step moves only what still carries the old name, and the same call again
 * after a failure finishes the rename. `rows` counts the row writes of this call.
 */
export async function renameModule(userId: string, r: RenameRequest, now: Date = new Date()): Promise<RenameResult> {
  if (!r.to || r.to.length > MODULE_NAME_MAX || CONTROL.test(r.to)) return refuse(400, "name");
  if (r.to === r.from) return refuse(400, "same");
  const own = { userId, semester: r.semester, subjectMain: r.from }, target = { userId, semester: r.semester, subjectMain: r.to };
  const [lectures, items, takenLectures, takenItems] = await Promise.all([
    prisma.conceptLecture.findMany({ where: own, select: { id: true, uploadId: true } }),
    prisma.sRSItem.findMany({ where: own, select: { id: true } }),
    prisma.conceptLecture.count({ where: target }),
    prisma.sRSItem.count({ where: target }),
  ]);
  if (!lectures.length && !items.length) return refuse(404, "not_found");
  if (takenLectures + takenItems > 0) return refuse(409, "taken");
  // [owner, 2026-11-30] a Referat project's module key is written once (docs/concepts-project.md): renaming it would take
  // its rows out of the project and into his days, renaming a module onto it the other way round
  const projects = await readProjectModules(userId);
  if (projects.has(`${r.semester}|${r.from}`)) return refuse(404, "not_found");
  if (projects.has(`${r.semester}|${r.to}`)) return refuse(409, "taken");
  // the tables one module holds one row of: both names there would collide in the move (rows of a deleted module's name)
  const [profiles, profilesTo, links, linksTo] = await Promise.all([
    prisma.conceptModuleProfile.count({ where: own }), prisma.conceptModuleProfile.count({ where: target }),
    prisma.moduleLink.count({ where: own }), prisma.moduleLink.count({ where: target }),
  ]);
  if ((profiles && profilesTo) || (links && linksTo)) return refuse(409, "taken");
  if (await busy(userId, { semester: r.semester, subjectMain: r.from }, now)) return refuse(409, "busy");
  const code = await codeMoveOf(userId, r);
  if (code && "ok" in code) return code;

  let rows = 0;
  await moveSwitches(userId, r);
  rows += await moveRows(userId, r);
  rows += await moveKeys(userId, r, now);
  rows += await moveReviewLog(userId, r, [...lectures.map((l) => l.id), ...items.map((i) => i.id)]);
  rows += await moveRuns(userId, r, [...new Set(lectures.map((l) => l.uploadId))]);
  if (code) rows += Object.values(await renameModuleCode(userId, code.from, code.to)).reduce((s, x) => s + x, 0);
  await movePreset(userId, r);
  await moveHidden(userId, r);
  rows += (await prisma.sRSItem.updateMany({ where: own, data: { subjectMain: r.to } })).count;
  rows += (await prisma.conceptLecture.updateMany({ where: own, data: { subjectMain: r.to } })).count;
  // a writer that read the old name just before its row moved (a grade's commit, the night's item): its rows follow now
  rows += await moveRows(userId, r);
  return { ok: true, subjectMain: r.to, rows };
}
