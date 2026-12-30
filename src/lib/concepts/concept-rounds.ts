/**
 * Runden, exam-day projection and tomorrow's authoring demand of the Konzept-Lernen team engine
 * (docs/concepts-schedule.md): the day's planned items fall into Runden of one module each
 * (~11 minutes, relearn first, at most two deep items, confusable pairs together, lectures
 * interleaved); the projection says what each module's units will hold on exam day, scaled by
 * how well the dial has predicted his own results (calibrationFactor); the demand lists the
 * items tomorrow's plan still needs written.
 *
 * Pure: plain objects and integer study-day numbers, no I/O. Numbers come from the policy slice
 * passed in; the two constants below are the book's own (§5.4.6) and are listed there.
 */
import type { Tier } from "@/lib/concepts/concept-facts";
import type { ClimbContext, DepthForm } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { predictedRecall, type MemoryState, type TierClass } from "@/lib/concepts/concept-memory";
import type { MinutePlan, PlanItem } from "@/lib/concepts/concept-minutes";
import type { MockBlueprint, MockSlot } from "@/lib/concepts/concept-mocks";
import { isoOfDay } from "@/lib/concepts/concept-calendar";
import { orderRound, type Slot } from "@/lib/concepts/concept-plan";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";

export interface PlanRound { key: string; moduleCode: string; subjectMain: string; semester: number; minutes: number; items: PlanItem[] }
export interface DeepSlot { conceptId: string; depth: number; forms: readonly DepthForm[]; partnerId: string | null; examFormat: boolean; nonPromoting: boolean; dueDay: number }
/** What tomorrow's plan still needs written. `closed` names the format (single choice or
 *  statement, the closed author's two), `quick` groups facts and sets per lecture; its `focusIds`
 *  (only when there is one) = the T3 facts among them a spaced row plans (any item but a sweep: only
 *  the attachment focus makes one — an `add` row, also one released answered), authored like a T2
 *  fact (`team-night-authoring.ts › quickWorkFor`). */
export interface AuthoringDemand {
  deep: DeepSlot[]; discrimination: { conceptId: string; partnerId: string }[]; closed: { unitId: string; format: "sc" | "statement"; count: number }[];
  quick: { lectureId: string; factIds: string[]; setIds: string[]; focusIds?: string[] }[]; holdout: { mockId: string; slots: MockSlot[] }[];
}

/** „+15 min/Tag“ is proposed when mandatory + due minutes exceed budget × 1.2 on ≥ 5 of the
 *  next 7 study days. It never applies itself. */
export const LOAD_PROPOSAL = { plusMinutes: 15, overload: 1.2, minDays: 5, horizon: 7 } as const;
/** Expected minutes over the first 14 days of one new unit (the upload's „≈ +N Min/Tag“). A
 *  procedure counts as a Kern's deep work (stage 1 + stage 2 ≈ 5). */
export const EXPECTED_14D_MINUTES = { T1: 2.1, T2: 1.3, set: 3, kernDeep: 5 } as const;

/* ── Runden ───────────────────────────────────────────────────────────────────────────── */

const moduleKeyOf = (i: { semester: number; subjectMain: string }): string => `${i.semester}|${i.subjectMain}`;
const isDeep = (i: PlanItem): boolean => i.depth !== null;

/** The stored `ConceptMemory.pairKey` of a concept and its CONFUSED_WITH partner: both ids,
 *  sorted, joined by "|". */
export function pairKeyOf(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
/** The partner named in a pair key, or null when the key does not name `conceptId`. */
export function pairPartnerOf(pairKey: string | null, conceptId: string | null): string | null {
  if (!pairKey || !conceptId) return null;
  const [a, b] = pairKey.split("|");
  if (b === undefined) return null;
  return a === conceptId ? b : b === conceptId ? a : null;
}

interface Block { items: { item: PlanItem; prio: number }[]; prio: number; relearn: boolean; pending: boolean; deep: number; minutes: number }

/** A module's planned items as blocks: items sharing a pairKey are one block (they sit one Runde), any other item its own. */
function blocksOf(list: readonly { item: PlanItem; prio: number }[]): Block[] {
  const byPair = new Map<string, Block>();
  const blocks: Block[] = [];
  for (const x of list) {
    const pk = x.item.pairKey;
    let b = pk ? byPair.get(pk) : undefined;
    if (!b) {
      b = { items: [], prio: x.prio, relearn: false, pending: false, deep: 0, minutes: 0 };
      blocks.push(b);
      if (pk) byPair.set(pk, b);
    }
    b.items.push(x);
    b.relearn ||= x.item.kind === "relearn";
    b.pending ||= !x.item.hasItem;
    b.deep += isDeep(x.item) ? 1 : 0;
    b.minutes += Math.max(0, x.item.minutes);
  }
  return blocks;
}

/**
 * [owner, 2026-11-29] „Kurzstart“ (`docs/concepts-schedule.md › "Runden"`): the day's first Runde as a short one. At least
 * `minCards` cards and about `minutes` minutes, never more than `maxCards` cards or `maxMinutes` minutes, and only where at
 * least `restCards` cards of its module stay for the Runden after it — a module that small has a short Runde anyway.
 * Measured on the app's own path (2026-11-29): five new T1 facts are ten answers (each asked twice, four cards apart,
 * ≈ 4.5 min by the prior), five reviews are five answers (≈ 1.3 min); with three new facts the repeat comes after only
 * two cards, hence the floor.
 */
export const SHORT_FIRST = { minCards: 5, minutes: 3, maxCards: 12, maxMinutes: 6, restCards: 3 } as const;

/** A card the short first Runde may hold: live, and quick by its kind — a fact's or a Kern core's cue, a list, a tick or a
 *  statement. Never a deep item, a calculation (a procedure's stage: 2–5 minutes), a Verknüpfungsfrage or a long answer
 *  (8 and 10): those keep `depth` null, so the kind and the unit say it. */
const isShortCard = (i: PlanItem): boolean => i.hasItem && !isDeep(i) && i.unitKind !== "procedure" && i.form !== "stage_item"
  && i.kind !== "procedure" && i.kind !== "integration" && i.kind !== "long_answer";

/** The short first Runde's blocks, or null when no module can give one: per module its blocks of short cards only
 *  (`isShortCard`; pair blocks whole) in the Runden's own order — relearn first, then priority — until the size is reached,
 *  a block that would take it past `maxMinutes` left for a later Runde (five new lists never make a „Kurzstart“); of the
 *  modules that reach the floor, the one whose blocks hold the day's best priority. */
function shortFirstOf(mods: ReadonlyMap<string, Block[]>): { m: string; blocks: Set<Block> } | null {
  let pick: { m: string; blocks: Set<Block>; prio: number } | null = null;
  for (const [m, blocks] of mods) {
    const quick = blocks.filter((b) => b.items.every((x) => isShortCard(x.item))).sort((a, b) => Number(b.relearn) - Number(a.relearn) || a.prio - b.prio);
    const mine = new Set<Block>();
    let cards = 0, minutes = 0;
    for (const b of quick) {
      if ((cards >= SHORT_FIRST.minCards && minutes >= SHORT_FIRST.minutes - 1e-9) || cards >= SHORT_FIRST.maxCards) break;
      if (minutes + b.minutes > SHORT_FIRST.maxMinutes + 1e-9) continue;
      mine.add(b);
      cards += b.items.length;
      minutes += b.minutes;
    }
    const total = blocks.reduce((n, b) => n + b.items.length, 0);
    if (cards < SHORT_FIRST.minCards || total - cards < SHORT_FIRST.restCards) continue;
    const prio = Math.min(...[...mine].map((b) => b.prio));
    if (!pick || prio < pick.prio) pick = { m, blocks: mine, prio };
  }
  return pick;
}

/**
 * The day's Runden from `planStudyDay`'s `planned` (priority order). Per module (semester +
 * subject): n = max(1, round(minutes / roundMinutes)) Runden, more when its deep items need
 * them (≤ maxDeepPerRound each); items sharing a pairKey go into one Runde; relearn into the
 * first; an item still being written never into the first when there are ≥ 2 (K-U3). Runden
 * fill to about equal minutes in priority order (a Runde may run over by one block); inside a
 * Runde `concept-plan.ts › orderRound` interleaves lectures and keeps two items of one unit
 * apart. Key "<semester>|<subjectMain>#<n>@<yyyy-mm-dd>", stable for the day: `taken` holds the
 * keys of today's Runden already started (ConceptRunde is unique per user and key), and the
 * numbering skips them, so a re-plan after a finished Runde never hands out its key again.
 * Runden come back ordered by their best priority. Today's mock is no study Runde: it sits its
 * own Runde (key "mock:<mockId>", started from the day view's mock), so it is left out here
 * while its minutes stay in the plan.
 *
 * [owner, 2026-11-29] `shortFirst` („Kurzstart“, his switch): while no Runde was started today (`taken` empty), the day's
 * first Runde is a short one (`shortFirstOf`, `SHORT_FIRST`): its module's first key, ranked before every other Runde; the
 * module's other blocks fall into Runden as always, numbered after it. The same items in all — only their split and
 * order across the day's Runden differ; once any Runde was started the split is the usual one. Off: exactly as before.
 */
export function groupIntoRounds(planned: readonly PlanItem[], dayIso: string, p: ConceptPolicy["planner"], taken: ReadonlySet<string> = new Set(), shortFirst = false): PlanRound[] {
  const modules = new Map<string, { item: PlanItem; prio: number }[]>();
  planned.forEach((item, prio) => {
    if (item.kind === "mock") return;
    const m = moduleKeyOf(item);
    const list = modules.get(m) ?? [];
    list.push({ item, prio });
    modules.set(m, list);
  });
  const maxDeep = Math.max(1, p.maxDeepPerRound);
  const out: { round: PlanRound; best: number }[] = [];
  const blocksByModule = new Map([...modules].map(([m, list]) => [m, blocksOf(list)]));
  const short = shortFirst && taken.size === 0 ? shortFirstOf(blocksByModule) : null;
  for (const [m, list] of modules) {
    const mine = blocksByModule.get(m) ?? [];
    const lead = short?.m === m ? short.blocks : null;
    const blocks = lead ? mine.filter((b) => !lead.has(b)) : mine;
    const { semester, subjectMain, moduleCode } = list[0].item;
    let no = 0;
    const nextKey = (): string => {
      let key = `${m}#${++no}@${dayIso}`;
      while (taken.has(key)) key = `${m}#${++no}@${dayIso}`;
      return key;
    };
    const emit = (items: readonly { item: PlanItem; prio: number }[], minutes: number, best: number) => {
      const slots: Slot<PlanItem>[] = [...items]
        .sort((a, b) => a.prio - b.prio)
        .map(({ item }) => ({ q: item, concept: `${item.unitKind ?? "item"}:${item.unitId ?? item.key}`, lecture: item.lectureId }));
      out.push({ round: { key: nextKey(), moduleCode, subjectMain, semester, minutes, items: orderRound(slots) }, best });
    };
    // „Kurzstart“: the short Runde takes the module's first key and ranks before every other Runde of the day
    if (lead) emit([...lead].flatMap((b) => b.items), [...lead].reduce((s, b) => s + b.minutes, 0), -1);
    const total = blocks.reduce((s, b) => s + b.minutes, 0);
    const deepTotal = blocks.reduce((s, b) => s + b.deep, 0);
    let n = Math.max(1, Math.round(total / Math.max(1, p.roundMinutes)), Math.ceil(deepTotal / maxDeep));
    const rounds = Array.from({ length: n }, () => ({ items: [] as { item: PlanItem; prio: number }[], minutes: 0, deep: 0 }));
    const target = total / n;
    const ordered = [...blocks].sort((a, b) => Number(b.relearn) - Number(a.relearn) || a.prio - b.prio);
    let cursor = 0;
    for (const b of ordered) {
      const allowed = (r: number) => !(b.pending && r === 0 && n >= 2) && (rounds[r].deep + b.deep <= maxDeep || b.deep === 0);
      const from = b.relearn ? 0 : cursor;
      let r = -1;
      for (let k = from; k < n && r < 0; k++) if (allowed(k) && (k === n - 1 || rounds[k].minutes < target - 1e-9 || b.relearn)) r = k;
      for (let k = from; k < n && r < 0; k++) if (allowed(k)) r = k;
      for (let k = 0; k < n && r < 0; k++) if (allowed(k)) r = k;
      if (r < 0) {
        // a block no Runde can take under the deep cap: a Runde of its own (never the first)
        rounds.push({ items: [], minutes: 0, deep: 0 });
        n = rounds.length;
        r = n - 1;
      }
      rounds[r].items.push(...b.items);
      rounds[r].minutes += b.minutes;
      rounds[r].deep += b.deep;
      while (cursor < n - 1 && rounds[cursor].minutes >= target - 1e-9) cursor++;
    }
    rounds.filter((r) => r.items.length).forEach((r) => emit(r.items, r.minutes, Math.min(...r.items.map((x) => x.prio))));
  }
  return out.sort((a, b) => a.best - b.best).map((x) => x.round);
}

/* ── projection ───────────────────────────────────────────────────────────────────────── */

const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/** One graded attempt as the calibration reads it: `predicted` = the dial's recall for the unit
 *  on the attempt day before it was graded (`concept-memory.ts › predictedRecall`). */
export interface CalibrationReview { moduleCode: string; context: ClimbContext; closed: boolean; predicted: number; correct: boolean }
/** One module's calibration: `factor` scales its projection; `estimate` = fewer graded spaced
 *  reviews than `memory.calibrationPriorReviews`, labelled „Schätzung“ in the day view and exam panel. */
export interface ModuleCalibration { moduleCode: string; reviews: number; observed: number; predicted: number; factor: number; estimate: boolean }

/**
 * How well the memory dial predicts his recall, per module (orchestrator decision D). Counted:
 * graded spaced production reviews (context "spaced", not single choice, whose guessing would
 * flatter him; predicted recall in (0, 1], so an intake is not one). ratio = Σ correct ÷ Σ
 * predicted; factor = (n × ratio + k) ÷ (n + k), i.e. shrunk toward 1 as if k =
 * `memory.calibrationPriorReviews` (150) more reviews had come out exactly as predicted, then
 * clamped to `memory.calibrationRange` [0.6, 1.1]. `estimate` while n < k. A module without a
 * counted review is missing from the map: factor 1, an estimate. Keys in module-code order.
 */
export function calibrationFactor(reviews: readonly CalibrationReview[], p: ConceptPolicy["memory"] = CONCEPT_POLICY.memory): Map<string, ModuleCalibration> {
  const acc = new Map<string, { n: number; observed: number; predicted: number }>();
  for (const r of reviews) {
    if (r.context !== "spaced" || r.closed || !(r.predicted > 0 && r.predicted <= 1)) continue;
    const a = acc.get(r.moduleCode) ?? { n: 0, observed: 0, predicted: 0 };
    a.n++;
    a.observed += r.correct ? 1 : 0;
    a.predicted += r.predicted;
    acc.set(r.moduleCode, a);
  }
  const k = Math.max(0, p.calibrationPriorReviews), [lo, hi] = p.calibrationRange;
  const out = new Map<string, ModuleCalibration>();
  for (const code of [...acc.keys()].sort()) {
    const a = acc.get(code) as { n: number; observed: number; predicted: number };
    const shrunk = (a.n * (a.observed / a.predicted) + k) / (a.n + k);
    out.set(code, {
      moduleCode: code, reviews: a.n, observed: round3(a.observed / a.n), predicted: round3(a.predicted / a.n),
      factor: round3(Math.min(hi, Math.max(lo, shrunk))), estimate: a.n < k,
    });
  }
  return out;
}

/**
 * Exam-day recall per module (rendered „M5 am Prüfungstag: 82 % Kernfakten (Ziel 95 %)“). Per
 * unit R(E) = 0.9^((E − L)/S_eff): with a review scheduled before E (nextDay < E; an overdue one
 * counts as today) L = that day and S_eff = 2S; else L = the last review and S_eff = S; a unit
 * never reviewed and not due before E holds 0; with `memory.projectNewAsZero` a unit not yet
 * learned (phase new or learning) holds 0 whatever its due day. `high` = high-class units other than cores
 * (T1 facts, sets, procedures), `t2` = T2, `core` = Kern cores, each a mean in 0–1 (1 when the
 * class is empty); `belowTarget` counts high and T2 units under their exam target. With
 * `calibration` (calibrationFactor's map) each unit's R(E) is multiplied by its module's factor
 * (at most 1) before the means and the target count; `factor` and `estimate` („Schätzung“) come
 * back per row (1 and true for a module without one). T3 units (recognition sweeps only) are left
 * out. Modules without an exam on or after today are skipped; rows come back by exam day, then
 * module code.
 */
export function projectModuleRecall(units: readonly { moduleCode: string; tierClass: TierClass; kind: MemoryUnitKind; state: MemoryState; nextDay: number }[],
  exams: ReadonlyMap<string, number>, today: number, p: ConceptPolicy["memory"] = CONCEPT_POLICY.memory,
  calibration: ReadonlyMap<string, Pick<ModuleCalibration, "factor" | "estimate">> = new Map(),
): { moduleCode: string; examDay: number; high: number; t2: number; core: number; targetHigh: number; belowTarget: number; factor: number; estimate: boolean }[] {
  const acc = new Map<string, { examDay: number; high: number[]; t2: number[]; core: number[]; below: number }>();
  for (const u of units) {
    const E = exams.get(u.moduleCode);
    if (E === undefined || E < today || u.tierClass === "T3") continue;
    let r: number;
    if (p.projectNewAsZero && (u.state.phase === "new" || u.state.phase === "learning")) r = 0;
    else if (u.nextDay < E) {
      const L = Math.max(u.nextDay, today);
      r = predictedRecall({ ...u.state, phase: "review", lastReviewDay: L, stability: Math.max(u.state.stability, 1e-6) * 2 }, E);
    } else {
      r = u.state.lastReviewDay === null ? 0 : predictedRecall(u.state, E);
    }
    r = Math.min(1, r * (calibration.get(u.moduleCode)?.factor ?? 1));
    const a = acc.get(u.moduleCode) ?? { examDay: E, high: [], t2: [], core: [], below: 0 };
    if (u.kind === "core") a.core.push(r);
    else if (u.tierClass === "high") a.high.push(r);
    else a.t2.push(r);
    const target = u.tierClass === "high" ? p.examTarget.high : p.examTarget.T2;
    if (r < target) a.below++;
    acc.set(u.moduleCode, a);
  }
  const mean = (xs: number[]) => (xs.length ? round3(xs.reduce((s, x) => s + x, 0) / xs.length) : 1);
  return [...acc]
    .map(([moduleCode, a]) => ({
      moduleCode, examDay: a.examDay, high: mean(a.high), t2: mean(a.t2), core: mean(a.core), targetHigh: p.examTarget.high, belowTarget: a.below,
      factor: calibration.get(moduleCode)?.factor ?? 1, estimate: calibration.get(moduleCode)?.estimate ?? true,
    }))
    .sort((a, b) => a.examDay - b.examDay || (a.moduleCode < b.moduleCode ? -1 : a.moduleCode > b.moduleCode ? 1 : 0));
}

/* ── authoring demand ─────────────────────────────────────────────────────────────────── */

const DEPTH_FORMS: Record<DepthForm, true> = {
  explain: true, contrast: true, own_example: true, operationalise: true, vignette: true, design_logic: true, transfer: true,
  interpret_finding: true, critique: true, worked_contrast: true, methods_lens: true, chain: true,
};
const isDepthForm = (f: string): f is DepthForm => Object.prototype.hasOwnProperty.call(DEPTH_FORMS, f);

/**
 * What tomorrow's plan still needs written (the night run plans tomorrow with `firstRunde:
 * false`, so every slot without a live item is in `planned`): deep slots (one per concept ×
 * depth × form), closed items per unit and format, quick cues per lecture (facts and sets), the
 * discrimination pairs recorded by the depth dial (deduplicated), and the fresh slots of mock
 * blueprints (holdout is authored only there, K-E2). Sorted, so equal input gives equal output.
 */
export function authoringDemand(tomorrow: MinutePlan, discrimination: readonly { conceptId: string; partnerId: string }[],
  mocks: readonly { mockId: string; blueprint: MockBlueprint }[]): AuthoringDemand {
  const deep = new Map<string, DeepSlot>();
  const closed = new Map<string, { unitId: string; format: "sc" | "statement"; count: number }>();
  const quick = new Map<string, { lectureId: string; factIds: Set<string>; setIds: Set<string>; focusIds: Set<string> }>();
  for (const i of tomorrow.planned) {
    if (i.hasItem || i.kind === "mock") continue;
    if (i.depth !== null && i.conceptId) {
      const forms: DepthForm[] = isDepthForm(i.form) ? [i.form] : [];
      const k = `${i.conceptId}|${i.depth}|${forms.join(",")}`;
      if (!deep.has(k)) {
        deep.set(k, { conceptId: i.conceptId, depth: i.depth, forms, partnerId: pairPartnerOf(i.pairKey, i.conceptId), examFormat: i.examFormat, nonPromoting: i.nonPromoting, dueDay: i.dueDay });
      }
      continue;
    }
    if (!i.unitId) continue;
    if (i.form === "closed" || i.form === "statement") {
      const format = i.form === "closed" ? "sc" : "statement";
      const k = `${i.unitId}|${format}`;
      const c = closed.get(k) ?? { unitId: i.unitId, format, count: 0 };
      c.count++;
      closed.set(k, c);
      continue;
    }
    const cue = i.form === "reverse" || i.form === "forward" || i.form === "set" || i.form === "discrimination";
    if (!cue || (i.unitKind !== "fact" && i.unitKind !== "set")) continue;
    const q = quick.get(i.lectureId) ?? { lectureId: i.lectureId, factIds: new Set<string>(), setIds: new Set<string>(), focusIds: new Set<string>() };
    (i.unitKind === "set" ? q.setIds : q.factIds).add(i.unitId);
    if (i.tier === "T3" && i.unitKind === "fact" && i.kind !== "sweep") q.focusIds.add(i.unitId);
    quick.set(i.lectureId, q);
  }
  const pairs = new Map<string, { conceptId: string; partnerId: string }>();
  for (const d of discrimination) if (d.conceptId && d.partnerId && d.conceptId !== d.partnerId) pairs.set(`${d.conceptId}|${d.partnerId}`, { conceptId: d.conceptId, partnerId: d.partnerId });
  const byKey = <T>(m: Map<string, T>): T[] => [...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, v]) => v);
  return {
    deep: byKey(deep),
    discrimination: byKey(pairs),
    closed: byKey(closed),
    quick: byKey(quick).map((q) => ({ lectureId: q.lectureId, factIds: [...q.factIds].sort(), setIds: [...q.setIds].sort(), ...(q.focusIds.size ? { focusIds: [...q.focusIds].sort() } : {}) })),
    holdout: mocks
      .map((m) => ({ mockId: m.mockId, slots: m.blueprint.slots.filter((s) => s.fresh) }))
      .filter((h) => h.slots.length > 0)
      .sort((a, b) => (a.mockId < b.mockId ? -1 : a.mockId > b.mockId ? 1 : 0)),
  };
}

/* ── budget proposal and upload forecast ──────────────────────────────────────────────── */

/**
 * „+15 min/Tag“ (D24) when mandatory + due minutes exceed budget × 1.2 on ≥ 5 of the next 7
 * study days (days with budget > 0); null otherwise, and with fewer than 5 study days ahead.
 * The id names the first overloaded day, so a proposal is recognisable across reloads.
 */
export function budgetProposal(forecast7: readonly { day: number; demand: number; budget: number }[]): { id: string; plusMinutes: number } | null {
  const study = forecast7.filter((f) => f.budget > 0).sort((a, b) => a.day - b.day).slice(0, LOAD_PROPOSAL.horizon);
  const over = study.filter((f) => f.demand > f.budget * LOAD_PROPOSAL.overload);
  if (over.length < LOAD_PROPOSAL.minDays) return null;
  return { id: `load+${LOAD_PROPOSAL.plusMinutes}@${isoOfDay(over[0].day)}`, plusMinutes: LOAD_PROPOSAL.plusMinutes };
}

/** The upload done message's „≈ +N Min/Tag für zwei Wochen“: the new units' expected minutes
 *  over 14 days (EXPECTED_14D_MINUTES; T3 none, a non-Kern core none) per day, rounded, ≥ 1
 *  when anything was added. */
export function uploadLoadForecast(units: readonly { tier: Tier; kind: MemoryUnitKind; kern: boolean }[]): number {
  const w = EXPECTED_14D_MINUTES;
  let total = 0;
  for (const u of units) {
    if (u.kind === "set") total += w.set;
    else if (u.kind === "procedure") total += w.kernDeep;
    else if (u.kind === "core") total += u.kern ? w.kernDeep : 0;
    else total += u.tier === "T1" ? w.T1 : u.tier === "T2" ? w.T2 : 0;
  }
  return total > 0 ? Math.max(1, Math.round(total / 14)) : 0;
}
