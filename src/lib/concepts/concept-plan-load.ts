/**
 * What the minute planner reads for a few study days (book §5.4.9; split from
 * `concept-plan-queries.ts` along the size cap): due and new memory rows, the Kern concepts on the
 * depth dial, the item bank per unit, facts for the form choice, profiles, mocks, integration
 * items, measured minutes, and today's Runden and answers — in a bounded number of queries, every
 * one scoped by userId. Reads only. `concept-plan-candidates.ts` turns it into the planner's input.
 *
 * Today's Runden hold their units: an item still queued in an open Runde (its minutes count as
 * done), and a unit answered today — unless its in-session criterion is still open
 * (`concept-session.ts › criterionStatus`; a correct tick settles it), then it comes back as relearn. [P9h2, call 1] A queued card standing in
 * for a Kern's core (`concept-memory-events.ts › standInCoresOf`) holds its primary and those cores as well: one answer
 * moves both rows, so a second Runde must not serve it again for the other one (run 7's L41: F1's row and ART's).
 * [P14] A bank item an open mock's blueprint names is marked `heldOpen`, and every procedure item of its sub-task group
 * in any unit's bank: the group serves no stage while the mock holds it (SK-07, SEC14-02); a procedure item also carries
 * its group's latest serve across units (`markProcedureGroups`, SPEC14-01).
 * [P15] A live integration item is read while it has no `expiresDay` or it lies today or later: kept for its own
 * Saturday and once the next (`concept-integration.ts › integrationExpiry`), then retired — never planned again.
 * [P16 VIS16-1] An integration item or a long answer has no unit to hold: queued in one of today's open Runden (a paused
 * one too) it holds its item id (`heldItems`), so the day's plan never takes it a second time; its minutes stay in
 * `reserved`. An ended Runde or another study day's open one holds nothing; an answered item is never read again.
 * [P15 review SPEC-02] A fact row whose fact stands `conflicted` is not planned: no author writes for it and it is not
 * teachable until he picks a side (book §5.2.5); a merge's CONFLICT leaves both sides' rows unmuted with their dates,
 * so the side he keeps is planned again from its own row, the other one's row is muted with its retirement.
 * [owner, 2026-11-01] „Nur T1“: a module he switched to T1 only plans no row that is neither a core, tier T1 nor a focus row
 * of his Kontrollfragen or seminar (`concept-t1-only.ts › withoutResting`, beside the conflicted rows); nothing is written,
 * switching off plans them again. [owner, 2026-11-24] „Modul pausieren“: a paused module plans none of its rows (the same
 * rule) and none of its mocks or integration items (`pausedOn`).
 */
// SECTIONS (grep "^// §"): §1 the data · §2 loading · §3 item forms and minutes
import type { ConceptMemory } from "@prisma/client";
import { prisma, readOrParts } from "@/lib/db";
import type { StudyCalendar } from "@/lib/concepts/concept-calendar";
import { calibrationWindowStart, measuredFormMedians } from "@/lib/concepts/concept-calibration";
import { berlinDateOfDay, studyDayNumber } from "@/lib/concepts/concept-days";
import { depthComplete, type DepthState } from "@/lib/concepts/concept-depth";
import { askableCoreIds, definitionLinesOf, listMember } from "@/lib/concepts/concept-fact-rows";
import { CARD_KINDS, isCoreFactOf, isTeachable, pictureRead, type AnchorLevel, type CardKind, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import { depthTargetFor, type DepthForm, type DepthRoute, type ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { unitBanks, type UnitBank } from "@/lib/concepts/concept-items-store";
import { orderTimeOf } from "@/lib/concepts/concept-lecture-order";
import type { ItemForm } from "@/lib/concepts/concept-memory";
import { asksMemberOf, dayOf, dialPlanningFor, isClosedFamily, standInCoresOf, stateOf, targetsOf, tierOf, unitRefsOf, type DialModule, type DialPlanning } from "@/lib/concepts/concept-memory-events";
import { estimateMinutes, minutesKeyOf, type MeasuredMinutes, type PlanItemKind } from "@/lib/concepts/concept-minutes";
import { parseBlueprint } from "@/lib/concepts/concept-mocks";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { subTaskOf } from "@/lib/concepts/concept-procedure-keys";
import { criterionFor, criterionStatus, type SessionAttempt } from "@/lib/concepts/concept-session";
import { inScope, planScopeOf, scopeTest, sprintOf, type PlanScope } from "@/lib/concepts/concept-project-scope";
import { sprintDepthPolicy, sprintDepthState, sprintTarget } from "@/lib/concepts/concept-sprint";
import { pausedOn, readT1OnlySafely, wholeRestOn, withoutResting, type T1OnlyMap } from "@/lib/concepts/concept-t1-only";
import type { Lane } from "@/lib/concepts/study-views";

const P = CONCEPT_POLICY;
export const PROCEDURE_STAGES = ["worked", "faded", "full"] as const;
export const DEEP_FAMILIES: ReadonlySet<string> = new Set(["deep", "chain"]);
export const planJson = <T>(s: string | null | undefined, fallback: T): T => { try { return (s ? JSON.parse(s) : fallback) ?? fallback; } catch { return fallback; } };
export const moduleKeyOf = (x: { semester: number; subjectMain: string }) => `${x.semester}|${x.subjectMain}`;
export const unitKeyOf = (kind: string, id: string) => `${kind}:${id}`;
/** Units per `unitBanks` call. */
const BANK_CHUNK = 150;
/** [P14] The states in which an app mock's blueprint still holds its items: not sat yet, or a sitting not
 *  submitted — a paused one runs on (VIS13-3: „Pause“ leaves the server state untouched); submitted, graded
 *  and skipped release them. */
const OPEN_MOCK = ["planned", "proposed", "ready", "running"];

// §1 the data

/** A Kern concept on the depth dial: its KIND, target and depth state. [P11] `adopted`: a ladder concept the
 *  team engine adopted (lane "ladder", `dialsAdoptedAt`); `legacy`: adopted without a teachable, unmuted fact —
 *  never rebuilt, or rebuilt empty, or its facts dropped since (P11 review COR-02) — so no quick core recall, the
 *  night's rule too (`team-night-authoring.ts › depthWorkFor`: ELEMENT_MODE legacy); [P11 review r2 COR-02]
 *  `coreless`: adopted with teachable facts of which its core item can ask none (`concept-fact-rows.ts ›
 *  askableCoreIds`: an example, a step, a claim of a Definition) — the team dial, but no quick core recall, which
 *  neither the quick author nor the stand-in could write; `off`: adopted, but he muted it since — its core row muted
 *  (P13 review DS-01: his mute lives in the team rows, never in the ladder's tracking columns; read-time, reversible).
 *  Each is set only when true. */
export interface PlanKern { kind: CardKind; target: number; s: DepthState; methodEdge: boolean; moduleKey: string; complete: boolean; adopted?: true; legacy?: true; coreless?: true; off?: true }
type AttemptRow = Awaited<ReturnType<typeof readAttempts>>[number];
type Mock = Awaited<ReturnType<typeof readMocks>>[number];
/** One of today's Runden, its items (ConceptRunde.items) and queue parsed. */
export interface StartedRunde { id: string; key: string; status: string; semester: number; subjectMain: string; items: { itemId: string; unitKind: string | null; unitId: string | null; planKind: string; minutes?: number }[]; queue: string[] }
export interface PlanData {
  userId: string; now: Date; today: number; cal: StudyCalendar; examDays: ReadonlySet<number>; isStudy: (d: number) => boolean;
  /** The request's planning context (a module's exams and profiles, read once). */
  planning: DialPlanning; modules: Map<string, DialModule>; rows: ConceptMemory[]; kern: Map<string, PlanKern>;
  /** [owner, 2026-11-01] His „Nur T1“ modules (`concept-t1-only.ts`): `rows` holds none of their resting rows. */
  t1Only: T1OnlyMap;
  /** [owner, 2026-11-30] The plan's scope (`concept-project-scope.ts`): his normal day (every module but his projects' and
   *  running sprints'), or one project or sprint alone. Every row below is already filtered by it — but `kern`, `profiles`,
   *  `lectures` and `sprintMocks` of his normal day, which keep a running sprint's module for its exam row. */
  scope: PlanScope;
  /** The depth dial's policy the plan reads: the app's, in a sprint its own (`concept-sprint.ts › sprintDepthPolicy`). */
  depth: ConceptPolicy["depth"];
  /** His running sprints' mocks, on his normal day only: shown on the exam strip, never planned there. */
  sprintMocks: Mock[];
  /** [owner, 2026-11-24] The names of his paused modules that have a lecture, sorted (the day view's line). */
  paused: string[];
  lectures: Map<string, { no: number; day: number; moduleCode: string; title: string }>;
  facts: Map<string, { type: FactType; words: number; statement: boolean }>; banks: Map<string, UnitBank>;
  profiles: Awaited<ReturnType<typeof readProfiles>>; measured: MeasuredMinutes; language: string; kernCap: number | null; mocks: Mock[];
  /** Live, never-answered, non-holdout integration items not yet expired (`expiresDay` null or ≥ today) [P15]. */
  integration: { id: string; form: string | null; semester: number; subjectMain: string; moduleCode: string; lectureId: string | null; conceptId: string | null; expiresDay: number | null }[];
  /** Attempts of the last 7 study days (calibration); today's are the Runden's. */
  attempts: AttemptRow[]; runden: StartedRunde[];
  itemInfo: Map<string, { family: string; form: string | null; depth: number | null; moduleCode: string; examFormat: string | null; lectureId: string | null }>;
  /** Unit keys today's Runden hold (queued, pending, settled); `open` = answered, criterion open. */
  held: Set<string>; open: Set<string>;
  /** [P16 VIS16-1] Item ids queued in today's open Runden: a slot planned by its item, not its unit (an integration
   *  item, a long answer), is not planned again while one of them queues it. */
  heldItems: Set<string>;
  /** Minutes still queued in today's open Runden, by Runde id. */
  reserved: Map<string, { minutes: number; lane: Lane }[]>;
}

// §2 loading

const readAttempts = (userId: string, from: number) => prisma.conceptAttempt.findMany({
  where: { userId, studyDay: { gte: from }, status: { not: "void" } },
  select: { id: true, itemId: true, rundeId: true, studyDay: true, status: true, verdict: true, recall: true, requeueIndex: true, answerMs: true, mode: true, grader: true,
    climbContext: true, confidence: true, guessFlag: true, gaveUp: true, stepId: true, gradeTaskId: true, item: { select: { family: true, targets: true, moduleCode: true, form: true, semester: true, subjectMain: true } } },
});
const readProfiles = (userId: string) => prisma.conceptModuleProfile.findMany({ where: { userId }, select: { semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, formatMix: true, confirmedAt: true } });
const readMocks = (userId: string) => prisma.conceptMock.findMany({ where: { userId, kind: "app" },
  select: { id: true, semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, plannedDay: true, status: true, durationMin: true, predictedScore: true, score: true, pinned: true, rundeId: true } });
/** An adopted core's fact as `isTeachable` and the core rule (`concept-fact-rows.ts › CoreCandidate`) read it. */
const ADOPTED_FACT = {
  id: true, conceptId: true, status: true, type: true, match: true, framed: true, risk: true,
  facet: true, setId: true, subject: true, relation: true, value: true, qualifier: true, keySlot: true, anchor: true, anchorKind: true, sourceId: true, page: true,
} as const;
type AdoptedFact = Awaited<ReturnType<typeof readAdoptedFacts>>[number];
const readAdoptedFacts = (userId: string, ids: string[]) => prisma.conceptFact.findMany({ where: { userId, conceptId: { in: ids }, muted: false }, select: ADOPTED_FACT });

/** [P11 review r2 COR-02] The adopted cores of `taught` (each one's teachable, unmuted facts) whose core item can ask none of
 *  them (`concept-fact-rows.ts › askableCoreIds`), with the pages their core facts stand on — a fact on an overview line is
 *  none, as the composer reads it — read for all of them at once (`concept-row-reconcile.ts › kernCoreReady` reads one's), one
 *  OR term per page, in parts (`src/lib/db.ts › readOrParts`: Turso's depth). */
async function corelessCores(userId: string, kinds: ReadonlyMap<string, CardKind>, taught: ReadonlyMap<string, AdoptedFact[]>): Promise<Set<string>> {
  const pairs = new Map<string, { sourceId: string; page: number }>();
  for (const [id, facts] of taught) {
    const kind = kinds.get(id) as CardKind, lines = definitionLinesOf(facts);
    for (const f of facts) {
      if (f.sourceId && isCoreFactOf(kind, { facet: f.facet, type: f.type, setMember: listMember(f, lines), pictureRead: pictureRead(f.anchorKind) })) pairs.set(`${f.sourceId}|${f.page}`, { sourceId: f.sourceId, page: f.page });
    }
  }
  const list = [...pairs.values()], pages = new Map<string, { text: string; title: string }>();
  const rows = await readOrParts(list, (OR) => prisma.conceptSourcePage.findMany({ where: { userId, OR }, select: { sourceId: true, page: true, text: true, title: true } }));
  for (const p of rows) pages.set(`${p.sourceId}|${p.page}`, { text: p.text, title: p.title });
  return new Set([...taught].filter(([id, facts]) => !askableCoreIds(kinds.get(id) as CardKind, facts, pages).length).map(([id]) => id));
}

/**
 * [P14] Marks `heldOpen` on every bank item a slot of an open mock's blueprint names (`concept-mocks.ts › parseBlueprint`;
 * `OPEN_MOCK`), in ONE read of his app mocks' blueprints, and [P14 review SEC14-02] on every procedure item of a named
 * procedure item's sub-task group (`concept-procedure-keys.ts › subTaskOf`: the sheet's sub-tasks one of which shows
 * another's answer), in whichever unit's bank: the selector serves no stage of a held group (`concept-item-select.ts ›
 * selectItemForUnit`, SK-07) — its worked and faded items would show what the mock's calc or output slot asks for. [SPEC14-01] Each procedure item
 * whose group was served in another item gets that latest serve (`groupLastDay`, his procedure items' `lastServedAt` as study
 * days): a group spans units, and its rest with it.
 */
async function markProcedureGroups(userId: string, banks: Map<string, UnitBank>): Promise<void> {
  const [open, served] = await Promise.all([
    prisma.conceptMock.findMany({ where: { userId, kind: "app", status: { in: OPEN_MOCK } }, select: { blueprint: true } }),
    prisma.conceptItem.findMany({ where: { userId, family: "procedure", lastServedAt: { not: null } }, select: { id: true, payload: true, lastServedAt: true } }),
  ]);
  const named = new Set(open.flatMap((m) => parseBlueprint(m.blueprint)?.slots.flatMap((s) => (s.itemId ? [s.itemId] : [])) ?? []));
  const heldItems = named.size ? await prisma.conceptItem.findMany({ where: { userId, id: { in: [...named] }, family: "procedure" }, select: { id: true, payload: true } }) : [];
  const held = new Set(heldItems.map((i) => subTaskOf(i.payload, i.id)));
  const last = new Map<string, number>();
  for (const i of served) {
    const group = subTaskOf(i.payload, i.id), day = i.lastServedAt ? studyDayNumber(i.lastServedAt) : null;
    if (day !== null) last.set(group, Math.max(last.get(group) ?? -Infinity, day));
  }
  for (const b of banks.values()) {
    b.bank = b.bank.map((i) => {
      const group = i.family === "procedure" ? i.subTask ?? i.id : null;
      const hold = named.has(i.id) || (group !== null && held.has(group));
      const day = group === null ? undefined : last.get(group);
      const rest = day !== undefined && day !== i.lastServedDay;
      return hold || rest ? { ...i, ...(hold ? { heldOpen: true as const } : {}), ...(rest ? { groupLastDay: day } : {}) } : i;
    });
  }
}

/** Everything the candidates of today … `lastDay` read — of his normal day, or with `projectKey` (the module key of one of
 *  his projects or running sprints) of that module alone (`concept-project-scope.ts`: every read below is filtered by the
 *  scope; with neither nothing is filtered). A `projectKey` that names none throws. `scopeDay`: the study day the scope is
 *  read for, the rest rules too (the night plans tomorrow: a sprint that starts then runs, and a module whose last exam was
 *  today is past then: only its Kern is planned). A sprint also reads what is due within
 *  `sprint.aheadDays`, counts every calendar day as a study day (his budget's days off are not its) and plans the depth dial
 *  by its own policy. */
export async function loadPlanData(userId: string, now: Date, lastPlanDay: number, projectKey: string | null = null, scopeDay: number | null = null): Promise<PlanData> {
  const planning = dialPlanningFor(userId, now);
  const today = planning.today;
  const [{ calendar: cal, examDays, isStudy: isCalendarStudy }, scope] = await Promise.all([planning.study(), planScopeOf(userId, scopeDay ?? today, projectKey)]);
  if (projectKey !== null && !scope.only) throw new Error(`plan: „${projectKey}“ is no project or running sprint of this account`);
  const sprint = sprintOf(scope), depth = sprint ? sprintDepthPolicy() : P.depth, isStudy = sprint ? () => true : isCalendarStudy;
  const lastDay = sprint ? Math.max(lastPlanDay, (scopeDay ?? today) + CONCEPT_POLICY.sprint.aheadDays) : lastPlanDay;
  const [cfg, allKern, allRunden, allAttempts, timed, allProfiles, everyMock, allLectures, everyIntegration, t1Only] = await Promise.all([
    prisma.appConfig.findUnique({ where: { userId }, select: { conceptKernCap: true, language: true } }),
    prisma.concept.findMany({ where: { userId, kern: true, mergedIntoId: null, cardKind: { in: [...CARD_KINDS] } }, select: { id: true, cardKind: true, depthFull: true, semester: true, subjectMain: true,
      depth: true, depthPasses: true, depthLastPassAt: true, depthLastDeepAt: true, depthRoute: true, depthRoutePartnerId: true, depthRouteAt: true, depthLastForm: true,
      lane: true, dialsAdoptedAt: true } }),
    prisma.conceptRunde.findMany({ where: { userId, studyDay: today, mode: "study" }, orderBy: { startedAt: "asc" }, select: { id: true, key: true, status: true, semester: true, subjectMain: true, items: true, queue: true } }),
    readAttempts(userId, calibrationWindowStart(today, 7, isCalendarStudy)),
    prisma.conceptAttempt.findMany({ where: { userId, mode: "practice", requeueIndex: 0, formKey: { not: "" }, answerMs: { not: null } }, orderBy: { submittedAt: "desc" }, take: 1200,
      select: { formKey: true, answerMs: true, submittedAt: true, requeueIndex: true } }),
    readProfiles(userId), readMocks(userId),
    prisma.conceptLecture.findMany({ where: { userId }, select: { id: true, uploadId: true, semester: true, subjectMain: true, moduleCode: true, title: true, createdAt: true, orderAt: true } }),
    // [owner, 2026-10-20] no „Verknüpfungsfragen“ while the graph is off (`CONCEPT_POLICY.connections`): the last week's stay unplanned
    CONCEPT_POLICY.connections.on ? prisma.conceptItem.findMany({ where: { userId, family: "integration", status: "live", holdout: false, attempts: { none: {} }, OR: [{ expiresDay: null }, { expiresDay: { gte: today } }] },
      select: { id: true, form: true, semester: true, subjectMain: true, moduleCode: true, lectureId: true, conceptId: true, expiresDay: true } }) : Promise.resolve([]),
    readT1OnlySafely(userId, scopeDay ?? now, scope),
  ]);
  // [owner, 2026-11-30] the scope: a project's rows, Runden and answers are no part of his normal day (nor his day's of a
  // project's) — the same arrays while he has no project
  // [owner, 2026-12-29] his normal day keeps a running sprint's Kern, profiles and lectures (they plan nothing without rows):
  // the exam strip shows that exam too, and its mock beside it
  const shown: PlanScope = scope.sprints && !scope.only ? { projects: scope.projects, only: null } : scope;
  const kernRows = inScope(allKern, shown), rundeRows = inScope(allRunden, scope), profiles = inScope(allProfiles, shown), lectureRows = inScope(allLectures, shown);
  const allMocks = inScope(everyMock, scope), allIntegration = inScope(everyIntegration, scope);
  const test = scopeTest(scope), attempts = test ? allAttempts.filter((a) => test(a.item)) : allAttempts;
  // [owner, 2026-11-24] a paused module's mocks and integration items are no part of the day (its rows: `withoutResting`
  // below), nor are those of a sprint that still waits
  const live = <T extends { semester: number; subjectMain: string }>(list: T[]): T[] => (t1Only.size ? list.filter((x) => !wholeRestOn(t1Only, moduleKeyOf(x))) : list);
  const mocks = live(allMocks), integration = live(allIntegration);
  const sprintMocks = scope.only ? [] : everyMock.filter((m) => scope.sprints?.get(moduleKeyOf(m))?.runs);
  const measured = measuredFormMedians(timed.map((t) => ({ formKey: t.formKey, answerMs: t.answerMs, at: t.submittedAt.getTime(), mode: "practice" as const, requeueIndex: t.requeueIndex })), P.planner);
  // „VL n“: the n-th upload of its module in his order (concept-team-view.ts › lectureNumberOf, for all at once)
  const firstOf = new Map<string, number>();
  for (const l of lectureRows) { const k = `${moduleKeyOf(l)}#${l.uploadId}`; firstOf.set(k, Math.min(firstOf.get(k) ?? Infinity, orderTimeOf(l))); }
  const lectures: PlanData["lectures"] = new Map(lectureRows.map((l) => {
    const t = firstOf.get(`${moduleKeyOf(l)}#${l.uploadId}`) as number;
    const no = 1 + [...firstOf].filter(([k, x]) => k.startsWith(`${moduleKeyOf(l)}#`) && x < t).length;
    return [l.id, { no, day: studyDayNumber(l.createdAt), moduleCode: l.moduleCode || l.subjectMain, title: l.title }];
  }));
  const runden: StartedRunde[] = rundeRows.map((r) => ({ ...r, items: planJson<StartedRunde["items"]>(r.items, []).filter((x) => typeof x?.itemId === "string"), queue: planJson<string[]>(r.queue, []) }));
  const todays = attempts.filter((a) => a.studyDay === today && a.mode === "practice");
  const unitsOf = (a: AttemptRow) => unitRefsOf(a.item.family as ItemFamily, targetsOf(a.item.targets)).map((u) => u.id);
  const attempted = new Set(todays.flatMap(unitsOf));
  const kernIds = kernRows.map((k) => k.id);
  const read = inScope(await prisma.conceptMemory.findMany({
    where: { userId, muted: false, OR: [{ nextReviewDate: { lt: berlinDateOfDay(lastDay + 1) } }, { unitKind: "core", unitId: { in: kernIds } }, { unitId: { in: [...attempted] } }] },
  }), scope);
  const factIds = read.filter((r) => r.unitKind === "fact").map((r) => r.unitId);
  const runItemIds = [...new Set(runden.flatMap((r) => r.items.map((x) => x.itemId)))];
  const adoptedIds = kernRows.filter((k) => k.lane === "ladder" && k.dialsAdoptedAt !== null).map((k) => k.id);
  const [facts, edges, infoRows, adoptedFacts, mutedCores] = await Promise.all([
    prisma.conceptFact.findMany({ where: { userId, id: { in: factIds } }, select: { id: true, status: true, type: true, keySlot: true, subject: true, value: true, direction: true, qualifier: true } }),
    prisma.conceptEdge.findMany({ where: { userId, fromId: { in: kernIds }, type: "USES_METHOD", status: { in: ["active", "accepted", "applied"] } }, select: { fromId: true } }),
    runItemIds.length ? prisma.conceptItem.findMany({ where: { userId, id: { in: runItemIds } }, select: { id: true, family: true, form: true, depth: true, moduleCode: true, examFormat: true, targets: true, lectureId: true } }) : [],
    adoptedIds.length ? readAdoptedFacts(userId, adoptedIds) : [],
    adoptedIds.length ? prisma.conceptMemory.findMany({ where: { userId, unitKind: "core", unitId: { in: adoptedIds }, muted: true }, select: { unitId: true } }) : [],
  ]);
  const conflicted = new Set(facts.filter((f) => f.status === "conflicted").map((f) => f.id));
  const rows = withoutResting(conflicted.size ? read.filter((r) => r.unitKind !== "fact" || !conflicted.has(r.unitId)) : read, t1Only);
  const off = new Set(mutedCores.map((r) => r.unitId));
  const taught = new Map<string, AdoptedFact[]>();
  for (const f of adoptedFacts) {
    if (isTeachable({ ...f, status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel })) taught.set(f.conceptId, [...(taught.get(f.conceptId) ?? []), f]);
  }
  const coreless = await corelessCores(userId, new Map(kernRows.map((k) => [k.id, k.cardKind as CardKind])), taught);
  // each unit's bank and selector stats exactly as startRunde reads them (chunked: one query's OR stays small)
  const banks = new Map<string, UnitBank>();
  const units = rows.map((r) => ({ kind: r.unitKind as MemoryUnitKind, id: r.unitId, conceptId: r.conceptId }));
  for (let i = 0; i < units.length; i += BANK_CHUNK) for (const [k, b] of await unitBanks(userId, units.slice(i, i + BANK_CHUNK))) banks.set(k, b);
  // [P14] only a bank with a procedure item reads the open mocks and the groups' serves (none → no read)
  if ([...banks.values()].some((b) => b.bank.some((i) => i.family === "procedure"))) await markProcedureGroups(userId, banks);
  const modules = new Map<string, DialModule>();
  for (const m of [...rows, ...kernRows, ...integration, ...mocks]) if (!modules.has(moduleKeyOf(m))) modules.set(moduleKeyOf(m), await planning.module(m.semester, m.subjectMain));
  const kern: PlanData["kern"] = new Map(kernRows.map((k) => {
    const kind = k.cardKind as CardKind, full = depthTargetFor(kind, k.depthFull, P.depth), target = sprint ? sprintTarget(full) : full;
    const stored: DepthState = { depth: k.depth, passes: k.depthPasses, lastPassDay: dayOf(k.depthLastPassAt), lastDeepDay: dayOf(k.depthLastDeepAt),
      route: (k.depthRoute as DepthRoute | null) ?? null, routePartnerId: k.depthRoutePartnerId, routeDay: dayOf(k.depthRouteAt), lastForm: (k.depthLastForm as DepthForm | null) ?? null };
    const s = sprint ? sprintDepthState(stored, full) : stored;
    const adopted = k.lane === "ladder" && k.dialsAdoptedAt !== null;
    return [k.id, { kind, target, s, methodEdge: edges.some((e) => e.fromId === k.id), moduleKey: moduleKeyOf(k), complete: depthComplete(s, target, P.depth),
      ...(adopted ? { adopted: true as const } : {}), ...(adopted && !taught.has(k.id) ? { legacy: true as const } : {}), ...(coreless.has(k.id) ? { coreless: true as const } : {}),
      ...(adopted && off.has(k.id) ? { off: true as const } : {}) }];
  }));

  // today's Runden: a queued item holds its unit (its minutes count as done); an answered unit settles or stays open
  const itemInfo = new Map(infoRows.map((i) => [i.id, i]));
  const held = new Set<string>(), heldItems = new Set<string>(), open = new Set<string>(), reserved = new Map<string, { minutes: number; lane: Lane }[]>();
  for (const r of runden.filter((x) => x.status === "open")) {
    reserved.set(r.id, r.items.filter((x) => r.queue.includes(x.itemId)).map((x) => {
      heldItems.add(x.itemId);
      if (x.unitKind && x.unitId) held.add(unitKeyOf(x.unitKind, x.unitId));
      const info = itemInfo.get(x.itemId);
      const cores = info ? standInCoresOf(info) : [], primary = cores.length && info ? targetsOf(info.targets).primary : null;   // [P9h2]
      if (primary) held.add(unitKeyOf(primary.kind, primary.id));
      for (const id of cores) held.add(unitKeyOf("core", id));
      return { minutes: typeof x.minutes === "number" && x.minutes >= 0 ? x.minutes : itemMinutes(x.planKind, info, measured), lane: laneOfFamily(info?.family) };
    }));
  }
  const sessions: SessionAttempt[] = todays.map((a) => ({
    unitIds: unitsOf(a), status: a.status as SessionAttempt["status"], correct: DEEP_FAMILIES.has(a.item.family) ? (a.recall ?? 0) >= 1 : a.verdict === "correct",
    // a member's item on its set's row is an exposure, no recall of the set (P9c review)
    closed: isClosedFamily(a.item.family as ItemFamily) || asksMemberOf(a.item.family, targetsOf(a.item.targets).primary?.kind), tick: isClosedFamily(a.item.family as ItemFamily),
    mode: "practice", override: a.grader === "override",
  }));
  for (const r of rows.filter((x) => attempted.has(x.unitId))) {
    const deep = todays.some((a) => DEEP_FAMILIES.has(a.item.family) && unitsOf(a).includes(r.unitId));
    const st = criterionStatus(r.unitId, sessions, criterionFor({ kind: r.unitKind as MemoryUnitKind, tier: tierOf(r.tier), sweepOnly: r.sweepOnly, phase: stateOf(r).phase }, deep ? "deep" : undefined));
    (st.open && st.pending === 0 ? open : held).add(unitKeyOf(r.unitKind, r.unitId));
  }
  for (const k of held) open.delete(k);
  return {
    userId, now, today, cal, examDays, isStudy, planning, modules, rows, t1Only, scope, depth, kern, lectures,
    sprintMocks: sprintMocks.map((m) => ({ ...m, moduleCode: m.moduleCode || m.subjectMain })),
    paused: t1Only.size ? [...new Set(lectureRows.filter((l) => pausedOn(t1Only, moduleKeyOf(l))).map((l) => l.subjectMain))].sort() : [], banks, profiles, measured, language: cfg?.language ?? "german", kernCap: cfg?.conceptKernCap ?? null,
    facts: new Map(facts.map((f) => [f.id, { type: f.type as FactType, words: (f.keySlot === "value" ? f.value : f.subject).split(/\s+/).filter(Boolean).length,
      statement: f.type === "direction" || f.type === "criterion" || f.direction !== "none" || f.qualifier.trim() !== "" }])),
    mocks: mocks.map((m) => ({ ...m, moduleCode: m.moduleCode || m.subjectMain })), integration, attempts, runden, itemInfo, held, heldItems, open, reserved,
  };
}

// §3 item forms and minutes

/** The PlanItem form an item of this family asks in (a deep item its own depth form). */
export function formOfItem(family: string | undefined, form: string | null | undefined): ItemForm | DepthForm {
  switch (family) {
    case "reverse_cue": return "reverse";
    case "forward_cue": return form === "core" ? "core" : "forward";
    case "set_recall": return "set";
    case "single_choice": case "case_choice": return "closed";
    case "statement": return "statement";
    case "deep": return (form as DepthForm | null) ?? "explain";
    case "chain": return "chain";
    case "procedure": return "stage_item";
    case "integration": return "transfer";
    default: return "forward";
  }
}
export const laneOfFamily = (f: string | undefined): Lane => (DEEP_FAMILIES.has(f ?? "") ? "depth" : ["single_choice", "statement", "procedure", "integration"].includes(f ?? "") ? "format" : "breadth");
/** The estimated minutes of one served item (an open Runde's queue). */
export function itemMinutes(planKind: string, info: { family: string; form: string | null; depth: number | null } | undefined, measured: MeasuredMinutes): number {
  const stage = PROCEDURE_STAGES.indexOf((info?.form ?? "") as (typeof PROCEDURE_STAGES)[number]) + 1;
  const key = minutesKeyOf({ kind: (planKind || "review") as PlanItemKind, form: formOfItem(info?.family, info?.form), tier: "T1", unitKind: null, depth: info?.depth ?? null, stage: stage || 1 });
  return estimateMinutes(key && key in P.minutesPrior ? key : "forward", measured, P.minutesPrior, P.planner);
}
