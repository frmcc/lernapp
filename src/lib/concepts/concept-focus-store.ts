// The attachment focus on the memory rows (Kontrollfragen and seminar slides, owner 2026-10-27): a team date writer.
// What the focus wants and what a row's step writes: `concept-focus-plan.ts › focusPlan`, `› focusWrite`, `› focusData`.
/*
 * Root rule 4: a step writes `sweepOnly`, `focus`, `focusAt` and the derived `nextReviewDate` — cleared as
 * `concept-memory-store.ts › markSweepOnly` clears it, re-derived on a restore by `concept-dial-schedule.ts › derivedDay`, a
 * ladderless one through `concept-memory-replay.ts › replayUnit` — and `ladderDueDate` only together with `nextReviewDate`,
 * only on a lift (a born-sweep row of a foreground concept, spaced at T2's intake, never past an exam's E − 2) and on an
 * unanswered `up` release (its born state again). An `add` row (a foreground concept's T3 unit that had none) comes from
 * `concept-fact-store.ts › syncUnitRows`; released unanswered it is deleted. Answered (`concept-merge-units.ts ›
 * answeredSince`: its fact's merge family, an answer still being graded too) a released row stays spaced as it is, only
 * its marker cleared, no date written (R0: his answers stay). Root rule 5: one compare-and-set per row on `version` (a
 * miss re-reads, at most CAS_ATTEMPTS), IN lists flat and chunked at 400, no row-sized OR, never a transaction; every
 * query scoped by userId. Zero model calls.
 * „Nur Kontrollfragen“ (owner, 2026-11-11; `concept-t1-only.ts › readFocusOnly`, read per pass as `FocusInputs.strict`): the
 * pass then reads the planned concepts' rows of every kind and marks what the sweep cannot take `rest` — the marker and
 * `focusAt` alone, no date (root rule 4 holds trivially); `rest` rows are read on every pass, so the switch off, a detach
 * or the night wakes them. „Nur Folien-Hinweise“ (`readFocusScope › deck`): the module's team lectures' stored goals are
 * read as `FocusInputs.deck` with their concepts; the night's pass reaches such a module without an attachment.
 */
// SECTIONS (grep "^// §"): §1 Reads · §2 One row · §3 The module · §4 The night
import type { ConceptMemory } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ATTACH_PASSES, ATTACH_PASS_KEYS, mappingComplete, mappingOf, type AttachMapping } from "@/lib/concepts/concept-attach";
import { ATTACH_KINDS } from "@/lib/concepts/concept-attach-view";
import { derivedDay, instantOn, recomputeUserWindows, type UnitPlace } from "@/lib/concepts/concept-dial-schedule";
import { STANDING_EDGE, moduleKey, readLectures, type LectureLite } from "@/lib/concepts/concept-dial-stale";
import { CARD_FACT, syncUnitRows } from "@/lib/concepts/concept-fact-store";
import {
  deckForeground, deckSignalsOf, focusData, focusPlan, focusWrite, foregroundOf, isActiveAttachment, type DeckSignals, type FocusAttachment, type FocusConcept,
  type FocusDesired, type FocusInputs, type FocusStep,
} from "@/lib/concepts/concept-focus-plan";
import { isTeachable, type AnchorLevel, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import { MERGE_HOPS_MAX } from "@/lib/concepts/concept-goals";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { focusIntakeDay } from "@/lib/concepts/concept-memory";
import { dateOf, dialPlanningFor, unitEvents, type DialPlanning } from "@/lib/concepts/concept-memory-events";
import { replayUnit } from "@/lib/concepts/concept-memory-replay";
import { answeredSince } from "@/lib/concepts/concept-merge-units";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { deckModulesOf, readFocusScope, readSwitchesSafely } from "@/lib/concepts/concept-t1-only";
import { TERMINAL_TASK_STATUSES } from "@/lib/concepts/concept-team-contract";
import { liveCoreOf } from "@/lib/concepts/concept-tracking-rows";
import { unitExamFor } from "@/lib/concepts/concept-window";

const P = CONCEPT_POLICY;
type Row = ConceptMemory;
type Module = { semester: number; subjectMain: string };
/** Ids one IN list names at most. */
const IN_CHUNK = 400;
/** Every marker the focus writes (`concept-focus-plan.ts › FocusMarker`): the night's cheap exit counts them. */
const MARKERS = ["fg", "bg", "up", "add", "rest"];
const ROW_KINDS = ["fact", "set"];
/** Fact statuses that put no concept on a slide. */
const OFF_SLIDE = ["dropped", "duplicate", "retired"];
/** Steps one row takes in a pass at most: a mark, then the lift it opens (`concept-focus-plan.ts › focusWrite`). */
const ROW_STEPS_MAX = 3;
/** Passes of `applyFocus`: one more when the module's attachments changed under the first. */
const PASSES_MAX = 2;

async function inChunks<T, R>(ids: readonly T[], read: (part: T[]) => Promise<R[]>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) out.push(...(await read(ids.slice(i, i + IN_CHUNK))));
  return out;
}

// §1 Reads

const CONCEPT_SELECT = { id: true, lectureId: true, mergedIntoId: true, kern: true, name: true, cardKind: true, tier: true } as const;
const ATTACH_SELECT = { id: true, kind: true, uploadId: true, focusOn: true, mapping: true, version: true, gen: true, runId: true, scope: true } as const;
/** The module's team topic lectures: a module seminar acts while it has one (`concept-focus-plan.ts › isActiveAttachment`)
 *  and the night deletes it once it has none (`reconcileFocus`) — one predicate for both. */
const moduleLectureIds = async (userId: string, m: Module): Promise<string[]> =>
  (await prisma.conceptLecture.findMany({ where: { userId, semester: m.semester, subjectMain: m.subjectMain, lane: "team", kind: "lecture" }, select: { id: true } })).map((l) => l.id);

/** Reads the concepts of `ids` not in `into`, then follows every one's merge chain hop by hop (at most MERGE_HOPS_MAX),
 *  reading only the links not read yet. */
async function readConcepts(userId: string, ids: Iterable<string>, into: Map<string, FocusConcept>): Promise<void> {
  let next = [...new Set(ids)];
  for (let hop = 0; next.length && hop <= MERGE_HOPS_MAX; hop++) {
    const missing = next.filter((id) => !into.has(id));
    for (const c of await inChunks(missing, (part) => prisma.concept.findMany({ where: { userId, id: { in: part } }, select: CONCEPT_SELECT }))) into.set(c.id, c);
    next = [...new Set(next.flatMap((id) => into.get(id)?.mergedIntoId ?? []))];
  }
}

const readAttachments = (userId: string, m: Module) =>
  prisma.conceptAttachment.findMany({ where: { userId, semester: m.semester, subjectMain: m.subjectMain }, select: ATTACH_SELECT, orderBy: { createdAt: "asc" } });
/** What a pass read of the module's attachments: another write to one since (CAS on `version`) changes it. */
const stampOf = (rows: Awaited<ReturnType<typeof readAttachments>>): string =>
  rows.map((a) => `${a.id}:${a.version}:${a.gen}:${a.focusOn}:${a.mapping.length}`).sort().join(",");
/** The items whose units and slides name concepts: questions, their parts, statements. */
const itemsOf = (m: AttachMapping) => [...m.questions.flatMap((q) => [q, ...q.parts]), ...m.statements];

/** The attachments whose current generation's mapping waits for a pass still open in its run (owner B1): partial — the
 *  plan takes their foreground, never their background. A mapping whose run has no open pass left is complete. */
async function partialOf(
  userId: string, rows: readonly { id: string; gen: number; runId: string | null; mapping: AttachMapping | null }[],
): Promise<Set<string>> {
  const waiting = rows.filter((a) => a.runId && a.mapping?.gen === a.gen && !mappingComplete(a.mapping));
  const open = new Set((await inChunks(waiting.map((a) => a.runId as string), (part) => prisma.conceptTask.findMany({
    where: { userId, runId: { in: part }, role: "attach_reader", status: { notIn: [...TERMINAL_TASK_STATUSES] } }, select: { runId: true, key: true },
  }))).map((t) => `${t.runId}|${t.key}`));
  const waits = (a: (typeof waiting)[number]) => ATTACH_PASSES.some((p, i) => !a.mapping?.passes?.includes(p) && open.has(`${a.runId}|${ATTACH_PASS_KEYS[i]}`));
  return new Set(waiting.filter(waits).map((a) => a.id));
}

async function readModule(userId: string, m: Module): Promise<{ inputs: FocusInputs; stamp: string }> {
  const [read, scope] = await Promise.all([readAttachments(userId, m), readFocusScope(userId, m)]);
  const rows = read.map((a) => ({ ...a, read: mappingOf(a.mapping) }));
  const partial = await partialOf(userId, rows.map((a) => ({ id: a.id, gen: a.gen, runId: a.runId, mapping: a.read })));
  const attachments: FocusAttachment[] = rows.flatMap((a) => {
    const kind = ATTACH_KINDS.find((k) => k === a.kind);
    return kind ? [{
      id: a.id, kind, uploadId: a.uploadId, focusOn: a.focusOn, mapping: a.read, ...(partial.has(a.id) ? { partial: true } : {}), ...(a.scope === "module" ? { scope: "module" as const } : {}),
    }] : [];
  });
  const moduleLectures = attachments.some((a) => a.scope === "module") ? { moduleLectures: await moduleLectureIds(userId, m) } : {};
  const lectures = await inChunks([...new Set(attachments.filter((a) => a.scope !== "module").map((a) => a.uploadId))],
    (part) => prisma.conceptLecture.findMany({ where: { userId, uploadId: { in: part } }, select: { id: true, uploadId: true } }));
  const lecturesOf = new Map<string, string[]>();
  for (const l of lectures) lecturesOf.set(l.uploadId, [...(lecturesOf.get(l.uploadId) ?? []), l.id]);
  const concepts = new Map<string, FocusConcept>();
  for (const c of await inChunks(lectures.map((l) => l.id), (part) => prisma.concept.findMany({ where: { userId, lectureId: { in: part } }, select: CONCEPT_SELECT }))) concepts.set(c.id, c);
  const items = attachments.flatMap((a) => (a.mapping ? itemsOf(a.mapping) : []));
  const slides = items.flatMap((i) => i.slides);
  const cited = new Set(slides.map((s) => `${s.sourceId}|${s.page}`));
  const pages = [...new Set(slides.map((s) => s.page))];
  const onSlide = new Map<string, string[]>();
  const facts = await inChunks([...new Set(slides.map((s) => s.sourceId))], (part) => prisma.conceptFact.findMany({
    where: { userId, sourceId: { in: part }, page: { in: pages }, status: { notIn: OFF_SLIDE } }, select: { conceptId: true, sourceId: true, page: true },
  }));
  for (const f of facts) {
    const key = `${f.sourceId}|${f.page}`, on = onSlide.get(key) ?? [];
    if (cited.has(key) && !on.includes(f.conceptId)) onSlide.set(key, [...on, f.conceptId]);
  }
  // „Nur Folien-Hinweise“: every team lecture's own goals with a unit, and those lectures' concepts
  const deck: DeckSignals[] = scope.deck ? (await prisma.conceptLecture.findMany({
    where: { userId, semester: m.semester, subjectMain: m.subjectMain, lane: "team", kind: "lecture" }, select: { id: true, goals: true }, orderBy: { id: "asc" },
  })).flatMap((l) => deckSignalsOf(l.id, l.goals)) : [];
  const covered = deck.map((d) => d.lectureId).filter((id) => !lectures.some((l) => l.id === id));
  for (const c of await inChunks(covered, (part) => prisma.concept.findMany({ where: { userId, lectureId: { in: part } }, select: CONCEPT_SELECT }))) concepts.set(c.id, c);
  await readConcepts(userId, [...concepts.keys(), ...items.flatMap((i) => i.units), ...[...onSlide.values()].flat(), ...deck.flatMap((d) => [...d.asked, ...d.stated])], concepts);
  const base: FocusInputs = {
    ...(scope.strict ? { strict: true } : {}), ...(deck.length ? { deck } : {}), attachments, lecturesOf, ...moduleLectures, concepts, onSlide, dependsOn: new Map(),
  };
  const fg = [...new Set([...attachments.filter((a) => isActiveAttachment(a, base)).flatMap((a) => [...foregroundOf(a, base)]), ...deckForeground(base)])];
  const edges = await inChunks(fg, (part) => prisma.conceptEdge.findMany({
    where: { userId, type: "DEPENDS_ON", status: { in: STANDING_EDGE }, fromId: { in: part } }, select: { fromId: true, toId: true },
  }));
  await readConcepts(userId, edges.map((e) => e.toId), concepts);
  const dependsOn = new Map<string, string[]>();
  for (const e of edges) dependsOn.set(e.fromId, [...(dependsOn.get(e.fromId) ?? []), e.toId]);
  return { inputs: { ...base, dependsOn }, stamp: stampOf(rows) };
}

/** One module's focus plan input (`concept-focus-plan.ts › FocusInputs`): its attachments with their mappings, each upload's
 *  lectures, the concepts the plan may name with their merge chains, the live facts' concepts per cited slide, the
 *  standing DEPENDS_ON edges of the foreground. Zero calls; reads only. */
export async function readFocusInputs(userId: string, module: Module): Promise<FocusInputs> {
  return (await readModule(userId, module)).inputs;
}

// §2 One row

/** What a pass knows beside the rows: the plan's wish and Kern per concept, the intake order of its lifts. */
interface Pass {
  userId: string; now: Date; planning: DialPlanning;
  desired: (conceptId: string) => FocusDesired;
  kern: (conceptId: string) => boolean;
  strict: boolean;
  liftOrder: Map<string, number>;
  lectures: () => Promise<Map<string, LectureLite>>;
}

/** The row a restore makes spaced again: its due day as the attempt writer derives it (`derivedDay`), the stored instant
 *  kept on an unchanged day (`instantOn`); null without a ladder day. */
async function restoreDate(x: Pass, row: Row): Promise<Date | null> {
  const { isStudy } = await x.planning.study();
  const next: Row = { ...row, sweepOnly: false };
  const at: UnitPlace = { mod: await x.planning.module(row.semester, row.subjectMain), lectureDay: (await x.lectures()).get(row.lectureId)?.day ?? x.planning.today };
  const day = derivedDay(next, at, x.planning.today, isStudy);
  return day === null ? null : instantOn(next, day);
}

/** A lift's intake (both dates): T2's, spread by the row's place among the pass's lifted and added rows, never after the
 *  last study day ≤ E − 2 of the next exam covering its lecture (`concept-memory.ts › focusIntakeDay`). */
async function liftDate(x: Pass, row: Row): Promise<Date | null> {
  const { isStudy } = await x.planning.study();
  if (!x.liftOrder.has(row.id)) x.liftOrder.set(row.id, x.liftOrder.size);
  const { today } = x.planning, mod = await x.planning.module(row.semester, row.subjectMain);
  const exam = unitExamFor((await x.planning.lectureDay(row.lectureId)) ?? today, mod.exams, today + 1);
  return dateOf(focusIntakeDay(x.liftOrder.get(row.id) ?? 0, today, exam?.day ?? null, isStudy, P.memory));
}

const refOf = (row: Row) => ({ kind: row.unitKind as MemoryUnitKind, id: row.unitId });

export interface FocusResult {
  swept: number; marked: number; restored: number; replayed: number; lifted: number; added: number; released: number;
  /** Foreground concepts handed to `syncUnitRows` (a T3 unit without a row). */
  synced: number;
}
/** The rows a pass wrote (created, changed or deleted). */
export const focusWrites = (r: FocusResult): number => r.swept + r.marked + r.restored + r.lifted + r.added + r.released;

function tally(out: FocusResult, s: FocusStep): void {
  if (s.kind === "sweep") out.swept++;
  else if (s.kind === "mark" || s.kind === "rest" || s.kind === "wake") out.marked++;
  else if (s.kind === "restore") out.restored++;
  else if (s.kind === "lift") out.lifted++;
  else if (s.kind === "release") out.released++;
}

/** One row's steps toward what its concept wants, each a compare-and-set on `version`; a miss re-reads and decides again. */
async function settleRow(x: Pass, read: Row, out: FocusResult): Promise<void> {
  const reread = () => prisma.conceptMemory.findFirst({ where: { id: read.id, userId: x.userId } });
  let row: Row | null = read;
  for (let steps = 0, misses = 0; row && steps < ROW_STEPS_MAX && misses < CAS_ATTEMPTS;) {
    const step = focusWrite(row, x.desired(row.conceptId), x.kern(row.conceptId), x.strict);
    if (step.kind === "none") return;
    const ans = step.kind === "release" ? await answeredSince(x.userId, refOf(row), row.focusAt) : undefined;
    const date = step.kind === "lift" ? await liftDate(x, row) : step.kind === "restore" && !step.replay ? await restoreDate(x, row) : undefined;
    const data = focusData(step, { now: x.now, date, updatedAt: row.updatedAt, answered: ans });
    if (data === null) return;
    const where = { id: row.id, userId: x.userId, version: row.version };
    const res = data === "delete" ? await prisma.conceptMemory.deleteMany({ where })
      : await prisma.conceptMemory.updateMany({ where, data: { ...data, version: { increment: 1 } } });
    if (!res.count) { misses++; row = await reread(); continue; }
    tally(out, step);
    if (data === "delete") return;
    if (step.kind === "restore" && step.replay) {
      await replayUnit(x.userId, refOf(row).kind, row.unitId, await unitEvents(x.userId, refOf(row)), x.now, x.planning);
      out.replayed++;
    }
    steps++;
    row = await reread();
  }
}

// §3 The module

/**
 * The foreground concepts with a real gap: a teachable, unmuted T3 fact in the card set (`CARD_FACT`) without a row of its
 * own or of its set — the unit the add creates (`NewUnit.focusAdd`); a member of a muted set has none by the set rule
 * (`concept-fact-rows.ts › setRowPlan`), a Kern's sole core fact none while its core row carries it (`› memoryUnitsOf`;
 * `concept-tracking-rows.ts › liveCoreOf`, read only for a Kern with a core row and such a fact open). Flat IN lists; no
 * other fact ever sends a concept to `syncUnitRows`.
 */
async function gapsOf(userId: string, fg: readonly string[], concepts: FocusInputs["concepts"]): Promise<string[]> {
  const facts = (await inChunks(fg, (part) => prisma.conceptFact.findMany({
    where: { userId, conceptId: { in: part }, tier: "T3", status: { in: CARD_FACT }, muted: false },
    select: { id: true, conceptId: true, setId: true, status: true, type: true, match: true, framed: true, risk: true },
  }))).filter((f) => isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk }));
  const unitIds = [...new Set(facts.flatMap((f) => (f.setId ? [f.id, f.setId] : [f.id])))];
  const rows = new Set((await inChunks(unitIds, (part) => prisma.conceptMemory.findMany({
    where: { userId, unitKind: { in: ROW_KINDS }, unitId: { in: part } }, select: { unitId: true },
  }))).map((r) => r.unitId));
  const open = facts.filter((f) => !rows.has(f.id) && !(f.setId && rows.has(f.setId)));
  const muted = new Set((await inChunks([...new Set(open.flatMap((f) => (f.setId ? [f.setId] : [])))],
    (part) => prisma.conceptFactSet.findMany({ where: { userId, id: { in: part }, muted: true }, select: { id: true } }))).map((s) => s.id));
  const left = open.filter((f) => !(f.setId && muted.has(f.setId)));
  const kern = [...new Set(left.map((f) => f.conceptId))].filter((id) => concepts.get(id)?.kern);
  const cored = await inChunks(kern, (part) => prisma.conceptMemory.findMany({ where: { userId, unitKind: "core", unitId: { in: part } }, select: { unitId: true } }));
  const carried = new Set<string>();
  for (const { unitId } of cored) {
    const { core } = await liveCoreOf(userId, unitId, concepts.get(unitId)?.cardKind ?? null);
    if (core.ready && core.sole) carried.add(core.sole);
  }
  return [...new Set(left.filter((f) => !carried.has(f.id)).map((f) => f.conceptId))];
}

/** The lifts' intake order: lecture, then age, then id. */
const intakeOrder = (a: Row, b: Row): number =>
  (a.lectureId < b.lectureId ? -1 : a.lectureId > b.lectureId ? 1 : 0) || a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** One pass: the plan, the adds, then every fact and set row of a planned concept or with a marker, step by step — in a
 *  „Nur Kontrollfragen“ module the planned concepts' rows of every kind, and always the rows it put aside (`rest`). */
async function pass(userId: string, m: Module, inputs: FocusInputs, now: Date, out: FocusResult): Promise<void> {
  const plan = focusPlan(inputs);
  for (const conceptId of await gapsOf(userId, [...plan.fg], inputs.concepts)) {
    out.synced++;
    out.added += (await syncUnitRows(userId, conceptId, now, { focusAdd: true }))?.created ?? 0;
  }
  const strict = inputs.strict === true;
  const all = { userId, semester: m.semester, subjectMain: m.subjectMain }, scope = { ...all, unitKind: { in: ROW_KINDS } };
  const byId = new Map<string, Row>();
  for (const r of await inChunks([...plan.desired.keys()], (part) => prisma.conceptMemory.findMany({ where: { ...(strict ? all : scope), conceptId: { in: part } } }))) byId.set(r.id, r);
  for (const r of await prisma.conceptMemory.findMany({ where: { ...scope, focus: { in: MARKERS } } })) byId.set(r.id, r);
  for (const r of await prisma.conceptMemory.findMany({ where: { ...all, focus: "rest", unitKind: { notIn: ROW_KINDS } } })) byId.set(r.id, r);
  const desired = (id: string): FocusDesired => plan.desired.get(id) ?? "";
  const rows = [...byId.values()].sort(intakeOrder);
  const lifts = rows.filter((r) => (r.focus === "add" && r.focusAt?.getTime() === now.getTime())
    || (desired(r.conceptId) === "fg" && r.focus !== "bg" && r.sweepOnly && r.ladderDueDate === null && !r.muted && ROW_KINDS.includes(r.unitKind)));
  let lectures: Promise<Map<string, LectureLite>> | null = null;
  const x: Pass = {
    userId, now, planning: dialPlanningFor(userId, now), desired, kern: (id) => inputs.concepts.get(id)?.kern === true, strict,
    liftOrder: new Map(lifts.map((r, i) => [r.id, i])), lectures: () => (lectures ??= readLectures(userId)),
  };
  for (const r of rows) await settleRow(x, r, out);
}

/** userId → this process's focus write running for him, the next chained after it. */
const chains = new Map<string, Promise<unknown>>();
function serialized<T>(userId: string, work: () => Promise<T>): Promise<T> {
  const next = (chains.get(userId) ?? Promise.resolve()).then(work, work);
  const tail = next.catch(() => undefined);
  chains.set(userId, tail);
  void tail.then(() => { if (chains.get(userId) === tail) chains.delete(userId); });
  return next;
}

/**
 * The module's focus written (spec §2.9): `readFocusInputs` → `focusPlan` → the adds → per fact and set row (those of a
 * planned concept and those with a marker, two flat reads) `focusWrite` and its write; one more pass when the module's
 * attachments changed meanwhile (the night heals the rest); after any write `recomputeUserWindows`, which places or drops
 * sweeps and windows for the near modules. Idempotent: a second call writes nothing. Serialised per user in this process.
 */
export function applyFocus(userId: string, module: Module, now: Date): Promise<FocusResult> {
  return serialized(userId, async () => {
    const out: FocusResult = { swept: 0, marked: 0, restored: 0, replayed: 0, lifted: 0, added: 0, released: 0, synced: 0 };
    for (let n = 0; n < PASSES_MAX; n++) {
      const { inputs, stamp } = await readModule(userId, module);
      await pass(userId, module, inputs, now, out);
      if (stampOf(await readAttachments(userId, module)) === stamp) break;
    }
    if (focusWrites(out)) await recomputeUserWindows(userId, now);
    return out;
  });
}

// §4 The night

export interface ReconcileResult { modules: number; written: number; deleted: number }

/**
 * The night's pass (`team-night.ts`, after the merges): nothing attached, no marker and no module on „Nur Folien-Hinweise“
 * → two counts and his switches, no write. Else `applyFocus` for every module with an attachment, a marked row or that switch; an attachment whose upload has no lecture left acts no
 * more and is deleted after its module's pass — a module seminar once its module has no team lecture left (one read per
 * such module, never an OR across modules).
 */
export async function reconcileFocus(userId: string, now: Date): Promise<ReconcileResult> {
  const out: ReconcileResult = { modules: 0, written: 0, deleted: 0 };
  const [attached, marked, scope] = await Promise.all([
    prisma.conceptAttachment.count({ where: { userId } }),
    prisma.conceptMemory.count({ where: { userId, focus: { in: MARKERS } } }),
    readSwitchesSafely(userId),
  ]);
  // a module on „Nur Folien-Hinweise“ needs neither: a lecture uploaded since rests what its own goals do not name
  const deckModules = deckModulesOf(scope);
  if (!attached && !marked && !deckModules.length) return out;
  const attachments = attached ? await prisma.conceptAttachment.findMany({ where: { userId }, select: { id: true, uploadId: true, semester: true, subjectMain: true, scope: true } }) : [];
  const rowModules = marked ? await prisma.conceptMemory.groupBy({ by: ["semester", "subjectMain"], where: { userId, focus: { in: MARKERS } } }) : [];
  const live = new Set((await inChunks([...new Set(attachments.filter((a) => a.scope !== "module").map((a) => a.uploadId))],
    (part) => prisma.conceptLecture.findMany({ where: { userId, uploadId: { in: part } }, select: { uploadId: true } }))).map((l) => l.uploadId));
  const modules = new Map([...attachments, ...rowModules, ...deckModules].map((m) => [moduleKey(m), { semester: m.semester, subjectMain: m.subjectMain }]));
  for (const key of [...modules.keys()].sort()) {
    out.written += focusWrites(await applyFocus(userId, modules.get(key) as Module, now));
    out.modules++;
    const mine = attachments.filter((a) => moduleKey(a) === key);
    const moduleGone = mine.some((a) => a.scope === "module") && !(await moduleLectureIds(userId, modules.get(key) as Module)).length;
    const orphans = mine.filter((a) => (a.scope === "module" ? moduleGone : !live.has(a.uploadId))).map((a) => a.id);
    if (orphans.length) out.deleted += (await prisma.conceptAttachment.deleteMany({ where: { userId, id: { in: orphans } } })).count;
  }
  return out;
}
