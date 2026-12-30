/**
 * Probeklausuren of the Konzept-Lernen team engine (docs/concepts-exam.md): where each
 * module's one mock goes (O22, D25) and what it asks (the blueprint the holdout author fills).
 *
 * Placement: one mock per module × Teil exam, in E−10…E−5 closest to E−7 (ties the later day),
 * never on an exam day, the day before any Klausur, or a day that already has a mock; without
 * such a day the nearest weekend day is proposed. Blueprint: the exam's minutes split by its
 * format mix, units stratified over the lectures, a never-exposed live item where one exists,
 * else a fresh slot for the mock's ONE holdout authoring task (K-E2).
 *
 * The row contract the mock's stores share lives here too: the format → family table, slot ids,
 * holdout dedupe keys, the mock's key and run label, the stored blueprint's reader and the
 * `MockView` of a row.
 *
 * Pure: integer day numbers, a seed key for every choice, no I/O. The DB side (P12):
 * `concept-mock-placement.ts › placeUserMocks`, `concept-mock-blueprint.ts › assembleMock`,
 * `concept-mock-store.ts`, `concept-mock-submit.ts` and the `assemble_mock` code role.
 */
import { isoOfDay, weekdayOf } from "@/lib/concepts/concept-calendar";
import { moduleCodeOf, type Tier } from "@/lib/concepts/concept-facts";
import type { Depth, ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import type { ConceptPolicy } from "@/lib/concepts/concept-policy";
import { EXAM_FORMATS, effectiveMix, type ExamFormat, type ModuleProfile } from "@/lib/concepts/concept-profile";
import type { MockView } from "@/lib/concepts/study-views";

/** Minutes one mock item of a format takes (the blueprint's item count per format). */
export const MOCK_ITEM_MINUTES: Record<ExamFormat, number> = { sc: 1, mc: 1.5, kprim: 2, statement: 1.5, open_short: 4, case: 6, open_long: 12, calc: 8, output: 5 };
/** Tier mix of the fact slots (closed and short answers). */
export const MOCK_TIER_WEIGHTS = { T1: 0.6, T2: 0.3, T3: 0.1 };

export interface MockModule { moduleCode: string; teil: 0 | 1 | 2; examId: string; examDay: number; pinnedDay: number | null }
export interface MockPlacement { moduleCode: string; teil: 0 | 1 | 2; examId: string; day: number; status: "planned" | "proposed" }
/** `points` in tenths (e.g. 3.3): a long exam has more items than a format has whole points. */
export interface MockSlot { format: ExamFormat; points: number; unitKind: MemoryUnitKind; unitId: string; itemId: string | null; fresh: boolean }
export interface MockBlueprint { durationMin: number; slots: MockSlot[] }
/** A verified live item that was never exposed: the blueprint may move it to holdout. */
export interface HoldoutPoolEntry { itemId: string; format: ExamFormat; unitKind: MemoryUnitKind; unitId: string; lectureId: string; tier: Tier }

/* ── placement ────────────────────────────────────────────────────────────────────────── */

/**
 * One mock per module × Teil exam, modules in exam order; pinned mocks keep their day (and
 * hold it). A day d is valid when today + 1 ≤ d < E − 1, it is a study day, no exam day, not
 * the day before any Klausur, and has fewer than `perDay` mocks. Among valid days in
 * [E − windowFrom, E − windowTo] the one closest to E − targetOffset wins, ties the later →
 * `planned`. None → the nearest Saturday or Sunday to E − targetOffset (ties later) that is
 * ≥ today + 1, < E − 1, no exam day, not the day before one and still free → `proposed` (one
 * tap „Übernehmen“ or „Tag wählen“). A module with neither gets no placement. Returned in exam
 * order.
 */
export function placeMocks(modules: readonly MockModule[], allExamDays: readonly number[], isStudy: (day: number) => boolean, today: number, p: ConceptPolicy["mock"]): MockPlacement[] {
  const exams = new Set(allExamDays);
  for (const m of modules) exams.add(m.examDay);
  const taken = new Map<number, number>();
  const occupy = (d: number) => taken.set(d, (taken.get(d) ?? 0) + 1);
  const ordered = [...modules].sort((a, b) => a.examDay - b.examDay || (a.moduleCode < b.moduleCode ? -1 : a.moduleCode > b.moduleCode ? 1 : 0) || a.teil - b.teil);
  const out = new Map<MockModule, MockPlacement>();
  for (const m of ordered) {
    if (m.pinnedDay === null) continue;
    occupy(m.pinnedDay);
    out.set(m, { moduleCode: m.moduleCode, teil: m.teil, examId: m.examId, day: m.pinnedDay, status: "planned" });
  }
  const free = (d: number, E: number) => d >= today + 1 && d < E - 1 && !exams.has(d) && !exams.has(d + 1) && (taken.get(d) ?? 0) < Math.max(1, p.perDay);
  /** The day of `days` closest to `aim`, ties the later one. */
  const closest = (days: number[], aim: number): number | null =>
    days.reduce<number | null>((best, d) => (best === null || Math.abs(d - aim) < Math.abs(best - aim) || (Math.abs(d - aim) === Math.abs(best - aim) && d > best) ? d : best), null);
  for (const m of ordered) {
    if (m.pinnedDay !== null) continue;
    const E = m.examDay;
    const aim = E - p.targetOffset;
    const inWindow: number[] = [];
    for (let d = E - p.windowFrom; d <= E - p.windowTo; d++) if (free(d, E) && isStudy(d)) inWindow.push(d);
    const day = closest(inWindow, aim);
    if (day !== null) {
      occupy(day);
      out.set(m, { moduleCode: m.moduleCode, teil: m.teil, examId: m.examId, day, status: "planned" });
      continue;
    }
    const weekend: number[] = [];
    for (let d = today + 1; d < E - 1; d++) if (weekdayOf(d) >= 5 && free(d, E)) weekend.push(d);
    const fallback = closest(weekend, aim);
    if (fallback === null) continue;
    occupy(fallback);
    out.set(m, { moduleCode: m.moduleCode, teil: m.teil, examId: m.examId, day: fallback, status: "proposed" });
  }
  return ordered.flatMap((m) => out.get(m) ?? []);
}

/** The blueprint is assembled at plannedDay − blueprintLeadDays (≈ E−16) and its fresh slots
 *  must be authored and verified by plannedDay − authorLeadDays. */
export function mockLeadDays(plannedDay: number, p: ConceptPolicy["mock"]): { blueprintDay: number; authorBy: number } {
  return { blueprintDay: plannedDay - p.blueprintLeadDays, authorBy: plannedDay - p.authorLeadDays };
}

/* ── blueprint ────────────────────────────────────────────────────────────────────────── */

/** FNV-1a of a string → [0, 1): the seeded order of every choice. */
function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h / 0x100000000;
}

type Source = "facts" | "cores" | "procedures";
const SOURCE: Record<ExamFormat, Source> = {
  sc: "facts", mc: "facts", kprim: "facts", statement: "facts", open_short: "facts", case: "cores", open_long: "cores", calc: "procedures", output: "procedures",
};
type BlueprintUnit = { unitKind: MemoryUnitKind; unitId: string; lectureId: string; tier: Tier; kern: boolean };
const inSource = (u: BlueprintUnit, s: Source): boolean =>
  s === "facts" ? u.unitKind === "fact" || u.unitKind === "set" : s === "cores" ? u.unitKind === "core" && u.kern : u.unitKind === "procedure";

/** A mock is worth 100 points, split in tenths so no slot is worth 0 (≤ 240 items of ≥ 1 minute). */
const TENTHS = 1000;

/** Integer quotas of `n` by `weights` (largest remainder; ties by the weights' order). */
function quotas<K extends string>(n: number, weights: readonly [K, number][]): Map<K, number> {
  const sum = weights.reduce((s, [, w]) => s + w, 0);
  const out = new Map<K, number>();
  if (sum <= 0 || n <= 0) return out;
  const raw = weights.map(([k, w], i) => ({ k, i, exact: (n * w) / sum }));
  let left = n;
  for (const r of raw) { const f = Math.floor(r.exact); out.set(r.k, f); left -= f; }
  for (const r of [...raw].sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)) || a.i - b.i)) {
    if (left <= 0) break;
    out.set(r.k, (out.get(r.k) ?? 0) + 1);
    left--;
  }
  return out;
}

/**
 * The mock's blueprint (`assemble_mock`, ≈ E−16). D = the profile's durationMin ?? defaultMinutes;
 * 100 points split by `effectiveMix` (confirmed mix, else the labelled default: statistics when
 * the profile names SPSS or R or the form flags the module `statistical`); items per format
 * max(share > 0 ? 1 : 0, round(D × share / MOCK_ITEM_MINUTES)). Units: closed and short answers
 * from facts and sets (tiers by MOCK_TIER_WEIGHTS), case and long answers from Kern cores,
 * calc and output from procedures; each slot takes the lecture with the fewest picks so far
 * (every lecture at least once when the count allows), and inside it a unit with a never-exposed
 * pool item of the slot's format first, then the seeded order. [P14] A calc or output slot (no
 * holdout author writes one, `HOLDOUT_FORMATS`) first narrows its candidates to the units with such
 * a pool item, across lectures, when any has one. A slot with a pool item takes it (it moves to
 * holdout); else it is `fresh`. A format whose source has no unit is left out and the mock shrinks
 * (points renormalised to 100, D scaled by the minutes kept).
 */
export function buildMockBlueprint(profile: ModuleProfile | null, pool: readonly HoldoutPoolEntry[], units: readonly BlueprintUnit[], seedKey: string, p: ConceptPolicy["mock"],
  statistical = false): MockBlueprint {
  const D = profile?.durationMin ?? p.defaultMinutes;
  const mix = effectiveMix(profile, statistical);
  const lectureOrder = new Map<string, number>();
  for (const u of units) if (!lectureOrder.has(u.lectureId)) lectureOrder.set(u.lectureId, lectureOrder.size);

  const planned: { format: ExamFormat; points: number }[] = [];
  for (const f of EXAM_FORMATS) {
    const share = (mix[f] ?? 0) / 100;
    if (share <= 0) continue;
    const count = Math.max(1, Math.round((D * share) / MOCK_ITEM_MINUTES[f]));
    const pts = quotas(Math.round(share * TENTHS), Array.from({ length: count }, (_, i) => [String(i), 1] as [string, number]));
    for (let i = 0; i < count; i++) planned.push({ format: f, points: (pts.get(String(i)) ?? 0) / 10 });
  }

  // tiers of the fact slots: MOCK_TIER_WEIGHTS over the tiers that have units
  const factSlots = planned.filter((s) => SOURCE[s.format] === "facts").length;
  const tiersPresent = (["T1", "T2", "T3"] as const).filter((t) => units.some((u) => inSource(u, "facts") && u.tier === t));
  const tierQuota = quotas(factSlots, tiersPresent.map((t) => [t, MOCK_TIER_WEIGHTS[t]] as [Tier, number]));

  const used = new Set<string>();
  const usedItems = new Set<string>();
  const picks = new Map<string, number>();
  const tierUsed = new Map<Tier, number>();
  const slots: MockSlot[] = [];
  let keptMinutes = 0;
  let plannedMinutes = 0;
  for (const s of planned) {
    plannedMinutes += MOCK_ITEM_MINUTES[s.format];
    const source = SOURCE[s.format];
    let candidates = units.filter((u) => inSource(u, source) && !used.has(`${u.unitKind}:${u.unitId}`));
    if (source === "facts" && candidates.length) {
      const deficit = (t: Tier) => (tierQuota.get(t) ?? 0) - (tierUsed.get(t) ?? 0);
      const tier = tiersPresent.filter((t) => candidates.some((u) => u.tier === t)).sort((a, b) => deficit(b) - deficit(a) || MOCK_TIER_WEIGHTS[b] - MOCK_TIER_WEIGHTS[a])[0];
      if (tier) candidates = candidates.filter((u) => u.tier === tier);
    }
    if (!candidates.length) continue;
    const poolFor = (u: BlueprintUnit) => pool.find((e) => e.unitKind === u.unitKind && e.unitId === u.unitId && e.format === s.format && !usedItems.has(e.itemId)) ?? null;
    if (!HOLDOUT_FORMATS.has(s.format)) {
      const pooled = candidates.filter((u) => poolFor(u) !== null);
      if (pooled.length) candidates = pooled;
    }
    const lecture = [...new Set(candidates.map((u) => u.lectureId))]
      .sort((a, b) => (picks.get(a) ?? 0) - (picks.get(b) ?? 0) || (lectureOrder.get(a) ?? 0) - (lectureOrder.get(b) ?? 0))[0];
    const unit = candidates
      .filter((u) => u.lectureId === lecture)
      .map((u) => ({ u, item: poolFor(u), h: hash01(`${seedKey}|${s.format}|${u.unitKind}:${u.unitId}`) }))
      .sort((a, b) => Number(b.item !== null) - Number(a.item !== null) || a.h - b.h)[0];
    used.add(`${unit.u.unitKind}:${unit.u.unitId}`);
    picks.set(lecture, (picks.get(lecture) ?? 0) + 1);
    if (source === "facts") tierUsed.set(unit.u.tier, (tierUsed.get(unit.u.tier) ?? 0) + 1);
    if (unit.item) usedItems.add(unit.item.itemId);
    keptMinutes += MOCK_ITEM_MINUTES[s.format];
    slots.push({ format: s.format, points: s.points, unitKind: unit.u.unitKind, unitId: unit.u.unitId, itemId: unit.item?.itemId ?? null, fresh: unit.item === null });
  }
  if (slots.length === planned.length) return { durationMin: D, slots };
  return shrink(D, plannedMinutes, keptMinutes, slots);
}

/** Points renormalised to 100 (in tenths) over the kept slots, D scaled by the minutes kept (≥ 1). */
function shrink(D: number, plannedMinutes: number, keptMinutes: number, slots: MockSlot[]): MockBlueprint {
  if (!slots.length) return { durationMin: 0, slots: [] };
  const total = slots.reduce((s, x) => s + x.points, 0);
  const pts = quotas(TENTHS, slots.map((x, i) => [String(i), total > 0 ? x.points : 1] as [string, number]));
  return {
    durationMin: Math.max(1, Math.round((D * keptMinutes) / Math.max(1e-9, plannedMinutes))),
    slots: slots.map((x, i) => ({ ...x, points: (pts.get(String(i)) ?? 0) / 10 })),
  };
}

/**
 * The day before the mock: slots still without a verified item are dropped and the mock
 * shrinks (points renormalised to 100, D scaled by the item minutes kept).
 */
export function shrinkBlueprint(bp: MockBlueprint, filled: (slot: MockSlot) => boolean): MockBlueprint {
  const kept = bp.slots.filter(filled);
  if (kept.length === bp.slots.length) return bp;
  const minutes = (xs: MockSlot[]) => xs.reduce((s, x) => s + MOCK_ITEM_MINUTES[x.format], 0);
  return shrink(bp.durationMin, minutes(bp.slots), minutes(kept), kept);
}

/* ── the row contract (P12) ───────────────────────────────────────────────────────────── */

/** The item families a slot of each exam format is asked in: mc and kprim as single statements, a
 *  short answer as a reverse or forward cue or a list, a case or a long answer as a deep item, calc
 *  and output as a procedure. */
export const MOCK_FORMAT_FAMILIES: Readonly<Record<ExamFormat, readonly ItemFamily[]>> = {
  sc: ["single_choice"], mc: ["statement"], kprim: ["statement"], statement: ["statement"], open_short: ["reverse_cue", "forward_cue", "set_recall"],
  case: ["deep"], open_long: ["deep"], calc: ["procedure"], output: ["procedure"],
};
/** The depth a deep slot is asked at: a case at 3 (Fall), a long answer at 4 (Transfer). */
export const MOCK_DEEP_DEPTH: Readonly<Partial<Record<ExamFormat, Depth>>> = { case: 3, open_long: 4 };
/** The formats whose fresh slots the holdout author writes. A procedure slot (calc, output) fills from
 *  the pool of an Übungsblatt's never-seen full items (P14); a fresh one stays empty and drops at the
 *  start — no model writes printed numbers. */
export const HOLDOUT_FORMATS: ReadonlySet<ExamFormat> = new Set(EXAM_FORMATS.filter((f) => f !== "calc" && f !== "output"));

/** A slot's id within its mock, "<unitKind>:<unitId>" (a unit takes at most one slot). */
export const mockSlotId = (s: Pick<MockSlot, "unitKind" | "unitId">): string => `${s.unitKind}:${s.unitId}`;
/** The dedupe key of the holdout item written for a fresh slot, "ho:<mockId>:<slotId>". */
export const holdoutDedupeKey = (mockId: string, slotId: string): string => `ho:${mockId}:${slotId}`;
/** The mock's own key, "mock:<mockId>": its Runde's `ConceptRunde.key` and its run's `ConceptRun.periodKey`. */
export const mockKey = (mockId: string): string => `mock:${mockId}`;
/** The label of the mock's run („Probeklausur · Statistik I“). */
export const mockRunLabel = (subjectMain: string, language: string): string => `${language === "english" ? "Mock exam" : "Probeklausur"} · ${subjectMain}`;

const SLOT_FORMATS: ReadonlySet<string> = new Set<string>(EXAM_FORMATS);
const SLOT_UNIT_KINDS: ReadonlySet<string> = new Set<MemoryUnitKind>(["fact", "set", "core", "procedure"]);

/** One stored slot, or null when a field is missing or of the wrong kind (extra fields are dropped). */
function storedSlot(v: unknown): MockSlot | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const s = v as Record<string, unknown>;
  if (typeof s.format !== "string" || !SLOT_FORMATS.has(s.format) || typeof s.points !== "number" || !Number.isFinite(s.points)) return null;
  if (typeof s.unitKind !== "string" || !SLOT_UNIT_KINDS.has(s.unitKind) || typeof s.unitId !== "string") return null;
  if ((s.itemId !== null && typeof s.itemId !== "string") || typeof s.fresh !== "boolean") return null;
  return { format: s.format as ExamFormat, points: s.points, unitKind: s.unitKind as MemoryUnitKind, unitId: s.unitId, itemId: s.itemId, fresh: s.fresh };
}

/**
 * A stored `ConceptMock.blueprint` (the JSON of a `MockBlueprint`), read tolerantly: null for the
 * unassembled "{}", bad JSON, a durationMin that is no finite number, or any slot that is not
 * { format of EXAM_FORMATS, finite points, unitKind fact | set | core | procedure, unitId string,
 * itemId string | null, fresh boolean }. Never throws. A mock is assembled exactly when this is not
 * null, whatever its status.
 */
export function parseBlueprint(json: string | null | undefined): MockBlueprint | null {
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  if (typeof b.durationMin !== "number" || !Number.isFinite(b.durationMin) || !Array.isArray(b.slots)) return null;
  const slots: MockSlot[] = [];
  for (const v of b.slots) {
    const slot = storedSlot(v);
    if (!slot) return null;
    slots.push(slot);
  }
  return { durationMin: b.durationMin, slots };
}

/** The `ConceptMock` columns a `MockView` shows. `plannedDay` is a day number: the caller converts the
 *  stored instant with `concept-memory-events.ts › dayOf` (a DB-side file this pure one never imports). */
export interface MockRowLite {
  id: string; moduleCode: string; subjectMain: string; semester: number; teil: number; examId: string;
  plannedDay: number | null; status: string; durationMin: number; predictedScore: number | null; score: number | null; pinned: boolean;
}

/** A mock row as the day view, the profiles and the mock route show it; an empty `moduleCode` (the
 *  column's default) shows the subject's derived code (`concept-facts.ts › moduleCodeOf`). */
export function mockViewOf(row: MockRowLite): MockView {
  return {
    id: row.id, moduleCode: row.moduleCode || moduleCodeOf(row.subjectMain), subjectMain: row.subjectMain, semester: row.semester,
    teil: row.teil === 1 || row.teil === 2 ? row.teil : 0, examId: row.examId, day: row.plannedDay === null ? null : isoOfDay(row.plannedDay),
    status: row.status as MockView["status"], durationMin: row.durationMin, predictedScore: row.predictedScore, score: row.score, pinned: row.pinned,
  };
}
