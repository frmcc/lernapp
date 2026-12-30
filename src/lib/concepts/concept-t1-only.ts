/**
 * „Nur T1“ per module (owner, 2026-11-01: „pro Modul in der Bibliothek entscheiden, ob ich ‚nur T1-Konzepte' einschalte,
 * sodass es wirklich nur die wichtigsten Dinge sind“) — a switch under „Lernumfang“ in a module card's „Prüfung & Profil“.
 *
 * One fact on AppConfig (`conceptT1Only`): a JSON map `{ "<semester>|<subjectMain>": { "on": boolean, "at": ISO } }` keyed by
 * the module key (`library-sync.ts › moduleKeyOf` = `concept-plan-load.ts › moduleKeyOf`, never a moduleCode: D37 renames
 * those). While a module is on, each of its memory rows that is neither a core (`unitKind "core"`, always T1), nor of tier
 * T1 (the row's own tier, strict), nor in the foreground of his attached Kontrollfragen or seminar
 * (`concept-memory-events.ts › isForegroundRow`: what the lecturer names is an exam signal, it stays) RESTS: no plan
 * candidate (review, intake, relearn, sweep, window, Teil pull), no debt, never demoted. A read-time rule only — no
 * ConceptMemory row and no date is written here or because of it (root rule 4), so switching off brings every row back as
 * it stands. Mocks, retries, Runden already started and T3 (never asked) are untouched.
 * An entry switched off is kept: its `at` restarts the chronic-debt clock of the rows that rested
 * (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`), so the backlog of the resting weeks is never demoted at once.
 * Null (or an empty map) = today's behaviour, byte-identical in every reader.
 *
 * Readers (each inert while no module is on): `concept-plan-load.ts › loadPlanData`, `concept-dial-schedule.ts ›
 * replanModules` and `› placeTeilPulls`, `concept-dial-stale.ts › staleScan`, the day view's debt lines and exam rows
 * (`concept-plan-queries.ts`), the library's Nachholen line (`concept-library-queries.ts › fetchLibrarySummary`), the attach
 * dialog's sweep count (`concept-attach-queries.ts › attachView`), the lecture detail's dots (its veil keeps the row's own
 * due day: an item of a Runde already started is never shown unveiled). Reads fail open only for an unmigrated database without the
 * column (`readT1OnlySafely`: every module planned as always, the dashboard never taken down); any other failed read
 * throws, so a transient one never makes the night demote resting rows.
 * The writer is one compare-and-set on the column string, never a `$transaction` (root rule 5); every query by userId.
 *
 * „Nur Kontrollfragen“ per module (owner, 2026-11-11: „will wirklich nur alles was dafür relevant lernen, der Rest soll
 * wegfallen“) — the module's second switch, kept in the same entry (`focusOnly`, `focusOnlyAt`; absent = off, so a map without
 * it is byte-identical). While on, a row the attachment focus put aside rests exactly as above, whatever its kind or tier: its
 * background (`bg`, so no recognition sweep either) and what only the strict focus marks (`rest`: a T1 row, a Kern concept's
 * rows with its core, a row still learning — `concept-focus-plan.ts › focusWrite`). The markers are written by
 * `concept-focus-store.ts › applyFocus` (no date); this rule reads them only while the switch is on, so off brings every row
 * back at once. A lecture without an active Kontrollfragen file has no such row and is planned as always.
 *
 * „Nur Folien-Hinweise“ per module (owner, 2026-11-11: Entwicklungs- und Biopsychologie, Forschungsmethodik, Statistik —
 * „die sind wie die Kontrollfragen, bloß schon in der Vorlesung“) — the third switch of the entry (`goalsOnly`,
 * `goalsOnlyAt`): the same strict rest, with each lecture's own verified Lernziele and Prüffragen
 * (`ConceptLecture.goals`) as a source beside his attached files (`concept-focus-plan.ts › DeckSignals`). Either strict
 * switch makes the module strict (`strictOn`); only this one reads the slides' signals (`deckOn`).
 *
 * „Modul pausieren“ per module (owner, 2026-11-24: „deactivate semesters or modules if I don't want them part of the daily
 * quizzing“) — the entry's fourth switch (`paused`, `pausedAt`; absent = off, byte-identical). While on, EVERY row of the
 * module rests, a core, a T1 row and a foreground row too: no review, no new fact, no depth work, no debt, no demotion, and
 * the plan takes none of its mocks or integration items (`pausedOn`, read by `concept-plan-load.ts › loadPlanData`). The
 * same read-time rule: no row and no date is written, so switching off brings the module back as it stands, its
 * chronic-debt clock restarted at that instant. A semester is paused as its modules, in one write (`setSemesterPaused`):
 * one fact per module, so a single module can be taken out of a paused semester again.
 *
 * „Aufholen“ per module (owner, 2026-11-28: he uploaded a semester without answering, 906 units were parked before he was
 * ever asked one) — the entry's fifth switch (`catchUp`, `catchUpAt`; absent = off, byte-identical). It rests no row: while
 * on, NOTHING of the module is parked — the night's chronic debt leaves its rows alone
 * (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`) — and switching it on brings back what was parked unasked
 * (`concept-catch-up.ts › restoreParked`, the one place this switch writes rows). Switching off writes no row: parking
 * resumes with the clock restarted at that instant (`t1OnlyShieldSince`), so what the catch-up held is not parked at once.
 *
 * Past modules (owner, 2026-11-24: „from past semesters most of the stuff rarely needs to come back … just keep the Kern
 * things“) — no switch and nothing stored: `readT1OnlySafely` merges `concept-past.ts › readPastModules` into the map as
 * the derived `past` (and `pastKeepsT1`) of an entry, which `serializeT1Only` never writes. A past module's rows rest but
 * its cores, and its T1 rows while a module he still studies builds on it — the same read-time rule in every reader above;
 * a resit's Exam row brings them back as they stand (no shield: a T2 row long overdue by then is demoted to the sweeps
 * before that exam, which is what a resit wants).
 *
 * Projects (owner, 2026-11-30: a Referat prepared in its own section, „isolated from the other uni stuff“) — no switch and
 * nothing stored either: `readT1OnlySafely` merges `concept-project-scope.ts › readProjectModules` into the map as the
 * derived `project` of an entry. Every row of a project's module rests in every reader above — his days never plan, sweep,
 * count or demote it — and the project is planned alone in its own scope, where the reader passes that scope and the
 * entry is left out (`withProjects`).
 *
 * „Klausur-Sprint“ per module (owner, 2026-12-29: learn it only in the last month, „the most load bearing crucial things just
 * need to stick to at least pass“) — the entry's sixth switch (`sprint`, `sprintAt`; absent = off, byte-identical). Its phase
 * comes from the exam date (`concept-sprint.ts › sprintModulesOf`, docs/concepts-sprint.md). While it WAITS every row of the
 * module rests in every reader above (the derived `sprintWaits`, never stored: `withSprints`); while it RUNS no row rests,
 * the module leaves his normal day and is planned alone (`concept-project-scope.ts`). In both the night parks nothing of it
 * (`sprintOn`), and switching it on brings back what was parked unasked, as „Aufholen“ does. A pause beside it wins.
 */
// SECTIONS (grep "^// §"): §1 the map · §2 the rule · §3 read and write
import { isUniqueViolation, prisma } from "@/lib/db";
import { isForegroundRow } from "@/lib/concepts/concept-memory-events";
import { readPastModules } from "@/lib/concepts/concept-past";
import { isMissingColumn, planScopeOf, type PlanScope } from "@/lib/concepts/concept-project-scope";
import { moduleKeyOf } from "@/lib/concepts/library-sync";

// §1 the map

/** One module's switches: „Nur T1“ `on` and when it last changed (null: a damaged stored instant, or never switched);
 *  „Nur Kontrollfragen“ `focusOnly` with its own instant (both absent: never switched). */
export interface T1OnlyEntry {
  on: boolean; at: Date | null;
  focusOnly?: boolean; focusOnlyAt?: Date | null;
  /** „Nur Folien-Hinweise“ with its own instant (both absent: never switched). */
  goalsOnly?: boolean; goalsOnlyAt?: Date | null;
  /** „Modul pausieren“ with its own instant (both absent: never switched). */
  paused?: boolean; pausedAt?: Date | null;
  /** „Aufholen“ with its own instant (both absent: never switched): nothing of the module is parked while on. */
  catchUp?: boolean; catchUpAt?: Date | null;
  /** „Klausur-Sprint“ with its own instant (both absent: never switched): studied only in the last month before the exam. */
  sprint?: boolean; sprintAt?: Date | null;
  /** Derived on read, never stored (`concept-past.ts`): the module is past — only its cores stay, with `pastKeepsT1` its
   *  T1 rows too. */
  past?: true; pastKeepsT1?: boolean;
  /** Derived on read, never stored (`concept-project-scope.ts`): the module is a Referat or project of his — every row of
   *  it rests outside its own section. */
  project?: true;
  /** Derived on read, never stored (`concept-sprint.ts`): its sprint has not started yet — every row of it rests. */
  sprintWaits?: true;
}
/** The entry's strict switches: each a boolean with its `…At` instant, written only once switched. */
const STRICT_SWITCHES = ["focusOnly", "goalsOnly"] as const;
/** Every switch stored beside „Nur T1“ the same way: the strict ones, the pause, the catch-up and the sprint. */
const EXTRA_SWITCHES = [...STRICT_SWITCHES, "paused", "catchUp", "sprint"] as const;
type ExtraSwitch = (typeof EXTRA_SWITCHES)[number];
/** Every scope rule of a module: those that rest rows — „Nur T1“ (`on`), the strict switches, the pause, the derived
 *  `past` and `project`, „Klausur-Sprint“ (`sprint`) until it runs — and „Aufholen“ (`catchUp`), which rests none and keeps
 *  the night from parking any (the sprint does too). Each is a lever
 *  of the study algorithm (`docs/concepts-algorithm.md`): `scripts/concept-semester-sim-variants.ts › LEVERS` must name it,
 *  with the simulator variant that models it (suite conceptsim). */
export const SCOPE_RULES: readonly string[] = ["on", ...EXTRA_SWITCHES, "past", "project"];
export type T1OnlyMap = ReadonlyMap<string, T1OnlyEntry>;
/** At most this many modules are kept (switched-off entries included); a subject name at most this long. */
export const T1_ONLY_MAX = 200;
export const T1_ONLY_NAME_MAX = 200;

/** A usable module key: `<semester>|<subjectMain>` with a non-blank subject within the bound. */
function isModuleKey(key: string): boolean {
  const i = key.indexOf("|");
  return i > 0 && /^\d{1,3}$/.test(key.slice(0, i)) && key.slice(i + 1).trim() !== "" && key.length - i - 1 <= T1_ONLY_NAME_MAX;
}

/** The stored JSON as a map. Lenient: bad JSON, a wrong shape or a bad key or entry is left out, never thrown. */
export function parseT1Only(raw: string | null | undefined): Map<string, T1OnlyEntry> {
  const out = new Map<string, T1OnlyEntry>();
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return out;
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (out.size >= T1_ONLY_MAX) break;
    if (!isModuleKey(key) || typeof value !== "object" || value === null) continue;
    const v = value as Record<string, unknown>;
    if (typeof v.on !== "boolean") continue;
    const instant = (x: unknown): Date | null => { const d = typeof x === "string" ? new Date(x) : null; return d && Number.isFinite(d.getTime()) ? d : null; };
    const entry: T1OnlyEntry = { on: v.on, at: instant(v.at) };
    for (const f of EXTRA_SWITCHES) { const x = v[f]; if (typeof x === "boolean") { entry[f] = x; entry[`${f}At`] = instant(v[`${f}At`]); } }
    out.set(key, entry);
  }
  return out;
}

/** The column value of a map: null when it holds no entry, so nothing is left behind. */
export function serializeT1Only(map: T1OnlyMap): string | null {
  if (!map.size) return null;
  const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);
  return JSON.stringify(Object.fromEntries([...map].map(([key, e]) => [key, {
    on: e.on, at: iso(e.at), ...Object.fromEntries(EXTRA_SWITCHES.flatMap((f) => (e[f] === undefined ? [] : [[f, e[f]], [`${f}At`, iso(e[`${f}At`])]]))),
  }])));
}

// §2 the rule

/** What the rule reads of a memory row (`focus` and `sweepOnly` for `isForegroundRow`). */
export interface T1OnlyRow { semester: number; subjectMain: string; unitKind: string; tier: string; focus: string; sweepOnly: boolean }

/** Is „Nur T1“ on for the module key? */
export const t1OnlyOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.on === true;
/** Is „Nur Kontrollfragen“ on for the module key? */
export const focusOnlyOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.focusOnly === true;
/** Is „Nur Folien-Hinweise“ on for the module key: the lectures' own goals are a focus source? */
export const deckOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.goalsOnly === true;
const strictEntry = (e: T1OnlyEntry | undefined): boolean => e?.focusOnly === true || e?.goalsOnly === true;
/** Is the module strict — either of its strict switches on: what the focus put aside rests fully? */
export const strictOn = (map: T1OnlyMap, key: string): boolean => strictEntry(map.get(key));
/** Is the module paused: every row of it rests, and the plan takes none of its mocks or integration items? */
export const pausedOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.paused === true;
/** Is the module on „Aufholen“: nothing of it is parked (`team-night-upkeep.ts › demoteChronicDebt`)? It rests no row. */
export const catchUpOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.catchUp === true;
/** Is the module past (`concept-past.ts`): only its cores — and with a successor its T1 rows — are planned? */
export const pastOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.past === true;
/** Is the module a Referat or project of his (`concept-project-scope.ts`): every row of it rests outside its own section? */
export const projectOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.project === true;
/** Is the module on „Klausur-Sprint“, waiting or running: nothing of it is parked (`team-night-upkeep.ts › demoteChronicDebt`)? */
export const sprintOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.sprint === true;
/** Does the module's sprint still wait for its start: every row of it rests? */
export const sprintWaitsOn = (map: T1OnlyMap, key: string): boolean => map.get(key)?.sprintWaits === true;
/** Does the whole module rest by his own choice — paused, or its sprint still waiting — so its mocks, integration items and
 *  debt lines are no part of his days either? */
export const wholeRestOn = (map: T1OnlyMap, key: string): boolean => pausedOn(map, key) || sprintWaitsOn(map, key);
const anyOn = (map: T1OnlyMap): boolean =>
  [...map.values()].some((e) => e.on || strictEntry(e) || e.paused === true || e.past === true || e.project === true || e.sprintWaits === true);
/** Does the past rule rest this row: its module is past, and the row is neither a core nor — in a module something he
 *  still studies builds on — of tier T1? */
function restsAsPast(row: { unitKind: string; tier: string }, e: T1OnlyEntry | undefined): boolean {
  return e?.past === true && row.unitKind !== "core" && !(e.pastKeepsT1 === true && row.tier === "T1");
}
/** The stored map with the derived past modules merged in: an entry of its own for a past module without a switch. The
 *  same map while none is past. */
export function withPast(map: Map<string, T1OnlyEntry>, past: ReadonlyMap<string, { keepT1: boolean }>): Map<string, T1OnlyEntry> {
  for (const [key, p] of past) map.set(key, { ...(map.get(key) ?? { on: false, at: null }), past: true, pastKeepsT1: p.keepT1 });
  return map;
}
/** The map with his projects merged in: an entry of its own, `project`, for each project module — but the one the scope
 *  plans alone, whose entry is left out whole (in its own section it is neither a project to rest nor a past module).
 *  The same map while he has no project. */
export function withProjects(map: Map<string, T1OnlyEntry>, scope: PlanScope): Map<string, T1OnlyEntry> {
  for (const key of scope.projects.keys()) {
    if (key === scope.only?.key) map.delete(key);
    else map.set(key, { ...(map.get(key) ?? { on: false, at: null }), project: true });
  }
  return map;
}
/** The map with his waiting sprints marked (`sprintWaits`); a running one changes nothing here. The same map without any. */
export function withSprints(map: Map<string, T1OnlyEntry>, scope: PlanScope): Map<string, T1OnlyEntry> {
  for (const [key, s] of scope.sprints ?? []) if (!s.runs) map.set(key, { ...(map.get(key) ?? { on: false, at: null }), sprintWaits: true });
  return map;
}
/** The focus markers a „Nur Kontrollfragen“ module rests (`concept-focus-plan.ts › FocusMarker`): the background, and what
 *  only the strict focus put aside. */
export const FOCUS_REST_MARKERS: readonly string[] = ["bg", "rest"];

/** Does a strict switch rest this row: its module is on one and the focus put it aside (any kind, any tier)? */
export function restsUnderFocusOnly(row: { semester: number; subjectMain: string; focus: string }, map: T1OnlyMap): boolean {
  return map.size > 0 && FOCUS_REST_MARKERS.includes(row.focus) && strictOn(map, moduleKeyOf(row));
}

/** Does this row rest: its module is paused, waits for its sprint or is a project of his (any row) — or on „Nur T1“ and the row is neither a core, nor of tier T1, nor a
 *  foreground row of his focus — or on „Nur Kontrollfragen“ and the focus put it aside (`restsUnderFocusOnly`) — or past
 *  (`restsAsPast`)? */
export function restsUnderT1Only(row: T1OnlyRow, map: T1OnlyMap): boolean {
  if (!map.size) return false;
  const key = moduleKeyOf(row);
  return wholeRestOn(map, key) || projectOn(map, key) || (row.unitKind !== "core" && row.tier !== "T1" && !isForegroundRow(row) && t1OnlyOn(map, key)) || restsUnderFocusOnly(row, map) ||
    restsAsPast(row, map.get(key));
}

/** The rows the planner and the windows see: the resting ones left out — the same array while no module is on. */
export function withoutResting<T extends T1OnlyRow>(rows: T[], map: T1OnlyMap): T[] {
  return anyOn(map) ? rows.filter((r) => !restsUnderT1Only(r, map)) : rows;
}

/** The view of one row: a resting row reads as „ruht“ (sweep-only, no next day); a copy for the view only — nothing is
 *  written. Any other row is itself. */
export function restingRow<T extends T1OnlyRow & { nextReviewDate: Date | null }>(row: T, map: T1OnlyMap): T {
  return restsUnderT1Only(row, map) ? { ...row, sweepOnly: true, nextReviewDate: null } : row;
}

/** The view of rows (`restingRow`), so a resting row is never due there. The same array while no module is on. */
export function restingView<T extends T1OnlyRow & { nextReviewDate: Date | null }>(rows: T[], map: T1OnlyMap): T[] {
  return anyOn(map) ? rows.map((r) => restingRow(r, map)) : rows;
}

/** The chronic-debt shield: for a row that rested while its module was on and is planned again since the module was switched
 *  off, the instant its overdue days count from (the entry's `at`); else null (a T1 row, a core or a foreground row never
 *  rested). A module taken off its pause, off „Aufholen“ or off its sprint shields every row from that instant. */
export function t1OnlyShieldSince(row: T1OnlyRow, map: T1OnlyMap): Date | null {
  const entry = map.size ? map.get(moduleKeyOf(row)) : undefined;
  if (!entry) return null;
  // a `rest` marker a „Nur Kontrollfragen“ module switched off has not cleared yet (the focus writer's wake stamps
  // `focusAt`, which the night reads beside this): its overdue days count from that switch
  const offs = STRICT_SWITCHES.flatMap((f) => (entry[f] === false ? entry[`${f}At`] ?? [] : []));
  const strict = row.focus === "rest" && !strictEntry(entry) && offs.length ? new Date(Math.max(...offs.map((d) => d.getTime()))) : null;
  const t1 = row.unitKind === "core" || row.tier === "T1" || isForegroundRow(row) || entry.on ? null : entry.at;
  // a module taken off its pause: every row of it rested, whatever its kind or tier
  const pause = entry.paused === false ? entry.pausedAt ?? null : null;
  // a module taken off „Aufholen“: nothing of it was parked while on, so every row's overdue days count from that switch
  const caught = entry.catchUp === false ? entry.catchUpAt ?? null : null;
  // a module taken off its sprint: all of it rested while it waited, and nothing was parked
  const sprint = entry.sprint === false ? entry.sprintAt ?? null : null;
  const since = [strict, t1, pause, caught, sprint].filter((d): d is Date => d !== null);
  return since.length ? new Date(Math.max(...since.map((d) => d.getTime()))) : null;
}

// §3 read and write

/** His map. A failing read throws. */
export async function readT1Only(userId: string): Promise<Map<string, T1OnlyEntry>> {
  const row = await prisma.appConfig.findUnique({ where: { userId }, select: { conceptT1Only: true } });
  return parseT1Only(row?.conceptT1Only);
}

/** The same read for every planner and page reader: his switches with the past modules of the study day of `at` (an
 *  instant or a study-day number) merged in (`withPast`), then his projects and waiting sprints (`withProjects`,
 *  `withSprints`; `scope` = the plan's scope a caller already read, else his normal day's: every project rests). Only an unmigrated database (the column missing) logs
 *  and reads as no module on — today's plan, and the dashboard's server render (`fetchDayPlan`) is never taken down. Any other
 *  failure throws as the reads beside it do: the night's `plan_night` fails and is retried, it never demotes resting rows. */
export async function readT1OnlySafely(userId: string, at: Date | number, scope?: PlanScope): Promise<Map<string, T1OnlyEntry>> {
  const [map, past, sc] = await Promise.all([readStoredSafely(userId), readPastModules(userId, at), scope ?? planScopeOf(userId, at)]);
  return withSprints(withProjects(map === null ? new Map() : withPast(map, past), sc), sc);
}
/** His switches alone, without the derived past modules — for a reader that asks only what he switched (the focus
 *  writer's strict and deck modules): one read, failing open like `readT1OnlySafely`. */
export async function readSwitchesSafely(userId: string): Promise<Map<string, T1OnlyEntry>> {
  return (await readStoredSafely(userId)) ?? new Map();
}
/** His stored switches, or null for an unmigrated database (logged). */
async function readStoredSafely(userId: string): Promise<Map<string, T1OnlyEntry> | null> {
  try {
    return await readT1Only(userId);
  } catch (err) {
    if (!isMissingColumn(err)) throw err;
    console.error("[concept-t1-only] the switch's column is missing (an unmigrated database), planning every module as always:", err);
    return null;
  }
}

type SwitchRequest = { semester: number; subjectMain: string; on: boolean };
function parseSwitch(body: unknown, field: "t1Only" | ExtraSwitch): SwitchRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { semester, subjectMain, [field]: on } = body as Record<string, unknown>;
  if (typeof semester !== "number" || !Number.isInteger(semester) || semester < 0 || semester > 999) return null;
  if (typeof subjectMain !== "string" || subjectMain.trim() === "" || subjectMain.length > T1_ONLY_NAME_MAX) return null;
  if (typeof on !== "boolean") return null;
  return { semester, subjectMain, on };
}

/** A POST body of `/api/concepts/scope` as a switch, or null (the route answers 400): a missing field or one of the wrong kind
 *  — `semester` an integer 0–999, `subjectMain` a non-blank name within the bound (taken as stored, never trimmed), `t1Only`
 *  a boolean. */
export const parseT1OnlyRequest = (body: unknown): SwitchRequest | null => parseSwitch(body, "t1Only");
/** The same body with `focusOnly` in place of `t1Only`: „Nur Kontrollfragen“. */
export const parseFocusOnlyRequest = (body: unknown): SwitchRequest | null => parseSwitch(body, "focusOnly");
/** The same body with `goalsOnly`: „Nur Folien-Hinweise“. */
export const parseGoalsOnlyRequest = (body: unknown): SwitchRequest | null => parseSwitch(body, "goalsOnly");
/** The same body with `paused`: „Modul pausieren“. */
export const parsePausedRequest = (body: unknown): SwitchRequest | null => parseSwitch(body, "paused");
/** The same body with `catchUp`: „Aufholen“. */
export const parseCatchUpRequest = (body: unknown): SwitchRequest | null => parseSwitch(body, "catchUp");
/** The same body with `sprint`: „Klausur-Sprint“. */
export const parseSprintRequest = (body: unknown): SwitchRequest | null => parseSwitch(body, "sprint");
/** `{semester, paused}` without a subject: the whole semester's modules at once, or null. */
export const parseSemesterPausedRequest = (body: unknown): { semester: number; on: boolean } | null => parseSemesterSwitch(body, "paused");
/** `{semester, catchUp}` without a subject: „Aufholen“ for the whole semester's modules at once, or null. */
export const parseSemesterCatchUpRequest = (body: unknown): { semester: number; on: boolean } | null => parseSemesterSwitch(body, "catchUp");
function parseSemesterSwitch(body: unknown, field: "paused" | "catchUp"): { semester: number; on: boolean } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { semester, subjectMain, [field]: on } = body as Record<string, unknown>;
  if (subjectMain !== undefined || typeof on !== "boolean") return null;
  if (typeof semester !== "number" || !Number.isInteger(semester) || semester < 0 || semester > 999) return null;
  return { semester, on };
}

/** The module's strict state as the focus writer reads it (fails open like `readT1OnlySafely`): `strict` — one of its strict
 *  switches is on; `deck` — „Nur Folien-Hinweise“ is, so its lectures' own goals are a source. */
export async function readFocusScope(userId: string, module: { semester: number; subjectMain: string }): Promise<{ strict: boolean; deck: boolean }> {
  const map = await readSwitchesSafely(userId), key = moduleKeyOf(module); // the past rule marks no row
  return { strict: strictOn(map, key), deck: deckOn(map, key) };
}

/** The modules on „Nur Folien-Hinweise“: the night's focus pass reaches them without an attachment or a marked row. */
export function deckModulesOf(map: T1OnlyMap): { semester: number; subjectMain: string }[] {
  return [...map].flatMap(([key, e]) => {
    const i = key.indexOf("|");
    return e.goalsOnly === true ? [{ semester: Number(key.slice(0, i)), subjectMain: key.slice(i + 1) }] : [];
  });
}

export type T1OnlyWrite = { ok: true; on: boolean; changed: boolean } | { ok: false; status: 400 | 409; error: string };
/** Each round of a pile-up lets one writer through; one person has two or three devices. */
const CAS_ATTEMPTS = 5;

/**
 * „Nur T1 lernen“ on or off for one module. Idempotent: the state it already has writes nothing (an entry keeps its `at`),
 * and switching off a module that was never on writes nothing. Compare-and-set on the column string — a loser re-reads and
 * applies its switch again, so taps on two modules at once both land; a missing AppConfig row is created with this column
 * alone (a unique violation: it appeared meanwhile, read it). No memory row is read or written.
 */
export const setT1Only = (userId: string, x: SwitchRequest, now: Date): Promise<T1OnlyWrite> => setSwitch(userId, [x], x.on, now, "on");
/** „Nur Kontrollfragen“ on or off for one module: the same compare-and-set on the entry's `focusOnly`, its other switch kept.
 *  The caller writes the rows' markers afterwards (`concept-focus-store.ts › applyFocus`). */
export const setFocusOnly = (userId: string, x: SwitchRequest, now: Date): Promise<T1OnlyWrite> => setSwitch(userId, [x], x.on, now, "focusOnly");
/** „Nur Folien-Hinweise“ on or off for one module, the same way. */
export const setGoalsOnly = (userId: string, x: SwitchRequest, now: Date): Promise<T1OnlyWrite> => setSwitch(userId, [x], x.on, now, "goalsOnly");
/** „Modul pausieren“ on or off for one module, the same way: no row is read or written. */
export const setPaused = (userId: string, x: SwitchRequest, now: Date): Promise<T1OnlyWrite> => setSwitch(userId, [x], x.on, now, "paused");
/** A semester's modules paused or resumed in ONE compare-and-set (`modules`: the caller's read of that semester's subjects).
 *  A module already in that state keeps its instant; none to change writes nothing. */
export function setSemesterPaused(userId: string, modules: readonly { semester: number; subjectMain: string }[], on: boolean, now: Date): Promise<T1OnlyWrite> {
  return setSwitch(userId, modules, on, now, "paused");
}
/** „Aufholen“ on or off for one module, or for a semester's modules in ONE compare-and-set: the switch alone — the caller
 *  restores the parked rows after an „on“ (`concept-catch-up.ts › restoreParked`). */
export function setCatchUp(userId: string, modules: readonly { semester: number; subjectMain: string }[], on: boolean, now: Date): Promise<T1OnlyWrite> {
  return setSwitch(userId, modules, on, now, "catchUp");
}

/** „Klausur-Sprint“ on or off for one module: the switch alone — the caller restores the parked rows after an „on“
 *  (`concept-catch-up.ts › restoreParked`). */
export const setSprint = (userId: string, x: SwitchRequest, now: Date): Promise<T1OnlyWrite> => setSwitch(userId, [x], x.on, now, "sprint");

/** One switch of one or more modules in one compare-and-set: the modules already in that state are left as stored. */
async function setSwitch(userId: string, modules: readonly { semester: number; subjectMain: string }[], on: boolean, now: Date, field: "on" | ExtraSwitch): Promise<T1OnlyWrite> {
  const keys = [...new Set(modules.map(moduleKeyOf))];
  if (keys.some((key) => !isModuleKey(key))) return { ok: false, status: 400, error: "not a module" };
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const row = await prisma.appConfig.findUnique({ where: { userId }, select: { conceptT1Only: true } });
    const before = row?.conceptT1Only ?? null;
    const map = parseT1Only(before);
    const todo = keys.filter((key) => (map.get(key)?.[field] ?? false) !== on);
    if (!todo.length) return { ok: true, on, changed: false };
    if (map.size + todo.filter((key) => !map.has(key)).length > T1_ONLY_MAX) return { ok: false, status: 400, error: `at most ${T1_ONLY_MAX} modules` };
    // the other switches stay as stored; an entry another switch makes has no „Nur T1“ instant (no shield from it)
    for (const key of todo) {
      const cur = map.get(key);
      map.set(key, field === "on" ? { ...cur, on, at: now } : { ...cur, on: cur?.on ?? false, at: cur?.at ?? null, [field]: on, [`${field}At`]: now });
    }
    const after = serializeT1Only(map);
    if (!row) {
      try {
        await prisma.appConfig.create({ data: { userId, conceptT1Only: after } });
        return { ok: true, on, changed: true };
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        continue; // his settings row appeared meanwhile: read it and switch again
      }
    }
    const res = await prisma.appConfig.updateMany({ where: { userId, conceptT1Only: before }, data: { conceptT1Only: after } });
    if (res.count === 1) return { ok: true, on, changed: true };
  }
  return { ok: false, status: 409, error: "the switch kept changing, try again" };
}
