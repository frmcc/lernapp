// The attachment focus of Kontrollfragen and seminar slides (owner, 2026-10-27; docs/concepts-team-upload.md ›
// "Kontrollfragen und Seminare"), its pure half: what a module's verified mappings want per concept (`focusPlan`) and what
// that changes on one memory row (`focusWrite`, `focusData`). No I/O. Split from `concept-attach.ts` (the reply's check)
// along the size cap; the store that reads and writes: `concept-focus-store.ts`.
/*
 * Foreground beats background across files and kinds; the background never takes a Kern or a T1 concept (owner B3), nor a
 * concept a Kontrollfrage names in its own words (B2). A row's step: an eligible spaced row (never T1) is swept, a born-sweep
 * row lifted, an `up` / `add` row released — unanswered back to its born state (an `add` row deleted), answered left spaced
 * as it is with only its marker cleared (R0: his answers stay).
 * „Nur Kontrollfragen“ (owner, 2026-11-11; the module's switch, `concept-t1-only.ts`; `FocusInputs.strict`): the background
 * of a Kontrollfragen file takes T1 and Kern concepts too, and a row the sweep cannot take (T1, a Kern's, its core, one still
 * learning, a born-sweep one) is put aside by a marker alone (`rest`: no date, nothing else) — the switch's read-time rule
 * rests both markers. Off (or the wish gone) wakes it: the marker cleared, `focusAt` stamped.
 * „Nur Folien-Hinweise“ (owner, 2026-11-11; `FocusInputs.deck`, read only in such a module): a lecture's own verified
 * goals act like a strict Kontrollfragen file — the units its Prüffragen name are foreground, those its Lernziele name are
 * kept as they are (never background, no marker: an objective is a scope, not a question), every other concept of the
 * lecture is background. Zero calls: the Reader mapped the goals to units at the upload (`ConceptLecture.goals`).
 */
import type { AttachMapping, AttachSlide } from "@/lib/concepts/concept-attach";
import type { AttachKind } from "@/lib/concepts/concept-attach-view";
import { goalsOf, survivorOf } from "@/lib/concepts/concept-goals";
import { hasPhrase, normalizeDe } from "@/lib/concepts/concept-normalize";

// SECTIONS (grep "^// §"): §1 The focus plan · §2 Row transitions

// §1 The focus plan

/** A concept name with fewer letters never keeps its concept out of the background by being asked (B2: „SD“ never, „Median“ does). */
export const FOCUS_NAME_MIN_LETTERS = 4;

/** A concept as the plan reads it; `tier` is `Concept.tier` (absent: not T1). */
export interface FocusConcept { id: string; lectureId: string; mergedIntoId: string | null; kern: boolean; name: string; cardKind: string | null; tier?: string | null }
/** An attachment as the plan reads it (its mapping through `concept-attach.ts › mappingOf`); `partial`: a pass of its
 *  generation still maps (owner B1) — its foreground acts, its background not yet; `scope` "module": a seminar of the whole
 *  module (owner, 2026-11-05) — foreground only, from the units its items name. */
export interface FocusAttachment { id: string; kind: AttachKind; uploadId: string; focusOn: boolean; mapping: AttachMapping | null; partial?: boolean; scope?: "module" }
/** A topic lecture's own exam signals (`ConceptLecture.goals`; `deckSignalsOf`): the units its check questions name
 *  (`asked`), those its objectives name (`stated`), and the goals' verified texts with their printed answers (`said`: the B2
 *  net reads them as it reads a Kontrollfrage). */
export interface DeckSignals { lectureId: string; asked: readonly string[]; stated: readonly string[]; said: readonly string[] }

/** A stored goal list as signals, or none when no goal names a unit (a lecture whose goals map to nothing is planned as
 *  always). A damaged list reads as none. */
export function deckSignalsOf(lectureId: string, stored: string | null | undefined): DeckSignals[] {
  let raw: unknown;
  try { raw = JSON.parse(stored || "[]"); } catch { return []; }
  const unitsOf = new Map((Array.isArray(raw) ? raw : []).map((g: { key?: unknown; units?: unknown } | null) =>
    [g?.key, Array.isArray(g?.units) ? g.units.filter((u): u is string => typeof u === "string") : []]));
  const goals = goalsOf(raw).map((g) => ({ ...g, units: unitsOf.get(g.key) ?? [] }));
  const of = (kind: "objective" | "question") => [...new Set(goals.filter((g) => g.kind === kind).flatMap((g) => g.units))];
  const asked = of("question"), stated = of("objective");
  return asked.length + stated.length ? [{ lectureId, asked, stated, said: goals.flatMap((g) => (g.answer ? [g.text, g.answer] : [g.text])) }] : [];
}

/** One module's plan input (`concept-focus-store.ts › readFocusInputs`): its attachments, each upload's topic lectures
 *  (none = gone), the module's team lectures (`moduleLectures`, read only when a module seminar is attached; none = it acts
 *  no more), the concepts it may name with their merge chains, per cited slide (`"<sourceId>|<page>"`) the concepts with a
 *  live fact on it, the standing DEPENDS_ON edges (from → to); `strict`: the module is on „Nur Kontrollfragen“ (absent: off). */
export interface FocusInputs {
  strict?: boolean;
  /** The lectures' own signals — only in a module on „Nur Folien-Hinweise“ (then `strict` too); absent: none act. */
  deck?: readonly DeckSignals[];
  attachments: readonly FocusAttachment[];
  lecturesOf: ReadonlyMap<string, readonly string[]>;
  moduleLectures?: readonly string[];
  concepts: ReadonlyMap<string, FocusConcept>;
  onSlide: ReadonlyMap<string, readonly string[]>;
  dependsOn: ReadonlyMap<string, readonly string[]>;
}
/** Per concept what the focus wants (absent: ""); FG, BG, the prerequisites kept out of BG; the active attachments; the
 *  active Kontrollfragen files whose guard is off. */
export interface FocusPlan {
  desired: ReadonlyMap<string, "fg" | "bg">;
  fg: ReadonlySet<string>; bg: ReadonlySet<string>; pre: ReadonlySet<string>;
  active: readonly string[]; guardOff: ReadonlySet<string>;
  /** The concepts a lecture's own objectives keep (survivors; part of `pre`), and the lectures whose own signals act. */
  stated: ReadonlySet<string>; deck: ReadonlySet<string>;
}

/** An attachment acts while switched on, mapped and its upload still has a topic lecture — a module seminar while its
 *  module still has a team lecture. */
export const isActiveAttachment = (a: FocusAttachment, inputs: FocusInputs): boolean =>
  a.focusOn && a.mapping !== null && ((a.scope === "module" ? inputs.moduleLectures : inputs.lecturesOf.get(a.uploadId))?.length ?? 0) > 0;

/** What an item names: its units and the concepts with a live fact on its slides. A module seminar's item names its units
 *  only, its slides' concepts only when it has none: its call saw slide titles, never their text, and a module-wide
 *  foreground stays as narrow as the questions (owner, 2026-11-05: „not drastically“). */
export const namedBy = (item: { units: readonly string[]; slides: readonly AttachSlide[] }, inputs: FocusInputs, scope?: "module"): string[] =>
  scope === "module" && item.units.length ? [...item.units]
    : [...item.units, ...item.slides.flatMap((s) => inputs.onSlide.get(`${s.sourceId}|${s.page}`) ?? [])];
/** Ids to survivors (`concept-goals.ts › survivorOf`); an unresolved one (cycle, past the hop cap, unread) is dropped. */
export const survivorsOf = (ids: readonly string[], inputs: FocusInputs): Set<string> => new Set(ids.flatMap((id) => survivorOf(inputs.concepts, id) ?? []));

/** An attachment's foreground: the survivors its non-practice questions, their parts and its raising remarks name — also
 *  in an older lecture (a merge) or a later upload (a re-map). */
export function foregroundOf(a: FocusAttachment, inputs: FocusInputs): Set<string> {
  const m = a.mapping;
  const items = m ? [...m.questions.filter((q) => !q.practice).flatMap((q) => [q, ...q.parts]), ...m.statements.filter((s) => s.weight === "plus")] : [];
  return survivorsOf(items.flatMap((i) => namedBy(i, inputs, a.scope)), inputs);
}

/** An active attachment's background, only in its target lectures, never Kern, never a T1 concept (B3), none while a pass
 *  still maps (B1): for Kontrollfragen every unmerged concept of them — when the guard holds: one of their concepts (any
 *  merge state) has its survivor in the file's foreground —, for both kinds the survivors its lowering remarks name. A
 *  module seminar never has one, its lowering remarks neither (a seminar never covers everything, owner 2026-11-05).
 *  [owner, 2026-11-11] In a „Nur Kontrollfragen“ module (`inputs.strict`) Kern and T1 concepts are taken too. */
function backgroundOf(a: FocusAttachment, fg: ReadonlySet<string>, inputs: FocusInputs): { bg: Set<string>; guardOff: boolean } {
  const targets = new Set(inputs.lecturesOf.get(a.uploadId) ?? []);
  const bg = new Set<string>();
  if (a.partial || a.scope === "module") return { bg, guardOff: false };
  const take = (id: string) => {
    const c = inputs.concepts.get(id);
    if (c && targets.has(c.lectureId) && c.mergedIntoId === null && (inputs.strict === true || (!c.kern && c.tier !== "T1"))) bg.add(id);
  };
  if (a.kind === "kontrollfragen") {
    const mine = [...inputs.concepts.values()].filter((c) => targets.has(c.lectureId));
    if (!mine.some((c) => fg.has(survivorOf(inputs.concepts, c.id) ?? ""))) return { bg, guardOff: true };
    mine.forEach((c) => take(c.id));
  }
  const minus = (a.mapping?.statements ?? []).filter((s) => s.weight === "minus");
  survivorsOf(minus.flatMap((s) => namedBy(s, inputs)), inputs).forEach(take);
  return { bg, guardOff: false };
}

const lettersOf = (s: string): number => (s.match(/\p{L}/gu) ?? []).length;

/** [B2, zero calls] A concept whose name (≥ FOCUS_NAME_MIN_LETTERS letters) stands, on word edges after `normalizeDe`, in
 *  the verified text of a non-practice question or part of an active Kontrollfragen file — or of a lecture's own goal or
 *  its printed answer (`DeckSignals.said`): the safety net against a mapping that missed it. */
function askedByName(active: readonly FocusAttachment[], inputs: FocusInputs): (id: string) => boolean {
  const said = [...active.filter((a) => a.kind === "kontrollfragen")
    .flatMap((a) => (a.mapping?.questions ?? []).filter((q) => !q.practice).flatMap((q) => [q.text, ...q.parts.map((p) => p.label)])),
    ...(inputs.deck ?? []).flatMap((d) => d.said)].map((t) => normalizeDe(t));
  return (id) => {
    const name = inputs.concepts.get(id)?.name ?? "";
    return said.length > 0 && lettersOf(name) >= FOCUS_NAME_MIN_LETTERS && said.some((t) => hasPhrase(t, normalizeDe(name)));
  };
}

/** The foreground a module's lectures' own check questions make („Nur Folien-Hinweise“; none elsewhere). */
export const deckForeground = (inputs: FocusInputs): Set<string> => survivorsOf((inputs.deck ?? []).flatMap((d) => d.asked), inputs);

/** The module's focus over its active attachments and, in a module on „Nur Folien-Hinweise“, its lectures' own signals:
 *  FG = every foreground (a file's, a lecture's check questions'); PRE = FG's DEPENDS_ON targets (one hop, also as
 *  survivors) and what a lecture's objectives name; BG = every background − FG − PRE − the concepts a Kontrollfrage or a
 *  goal names by name (B2). Foreground beats background across files, lectures and kinds. A lecture's own background is
 *  every unmerged concept of it — while its guard holds: one of its concepts has its survivor among its own signals. */
export function focusPlan(inputs: FocusInputs): FocusPlan {
  const active = inputs.attachments.filter((a) => isActiveAttachment(a, inputs));
  const fgOf = new Map(active.map((a) => [a.id, foregroundOf(a, inputs)]));
  const deck = inputs.deck ?? [];
  const stated = survivorsOf(deck.flatMap((d) => d.stated), inputs);
  const fg = new Set([...[...fgOf.values()].flatMap((s) => [...s]), ...deckForeground(inputs)]);
  const pre = new Set([...[...fg].flatMap((f) => (inputs.dependsOn.get(f) ?? []).flatMap((to) => [to, survivorOf(inputs.concepts, to) ?? to])), ...stated]);
  const asked = askedByName(active, inputs);
  const bg = new Set<string>();
  const guardOff = new Set<string>();
  const put = (id: string) => { if (!fg.has(id) && !pre.has(id) && !asked(id)) bg.add(id); };
  for (const a of active) {
    const b = backgroundOf(a, fgOf.get(a.id) ?? new Set(), inputs);
    if (b.guardOff) guardOff.add(a.id);
    b.bg.forEach(put);
  }
  const acting = new Set<string>();
  for (const d of deck) {
    const own = survivorsOf([...d.asked, ...d.stated], inputs);
    const mine = [...inputs.concepts.values()].filter((c) => c.lectureId === d.lectureId);
    if (!mine.some((c) => own.has(survivorOf(inputs.concepts, c.id) ?? ""))) continue;
    acting.add(d.lectureId);
    for (const c of mine) if (c.mergedIntoId === null) put(c.id);
  }
  const desired = new Map<string, "fg" | "bg">([...[...fg].map((id) => [id, "fg"] as const), ...[...bg].map((id) => [id, "bg"] as const)]);
  return { desired, fg, bg, pre, active: active.map((a) => a.id), guardOff, stated, deck: acting };
}

// §2 Row transitions

/** `ConceptMemory.focus`: `fg` a spaced row of a foreground concept, only marked; `bg` the focus made this spaced row
 *  sweep-only; `up` it lifted this born-sweep row to spaced; `add` it created this row. Plan-time readers treat `up` and
 *  `add` exactly like `fg` (`concept-memory-events.ts › isForegroundRow`). `rest`: a „Nur Kontrollfragen“ module's
 *  background wish on a row the sweep cannot take — the marker alone, on a row of any kind. */
export type FocusMarker = "" | "fg" | "bg" | "up" | "add" | "rest";
export type FocusDesired = "" | "fg" | "bg";
/** A memory row as `focusWrite` reads it (`tier` absent: not T1). */
export interface FocusRow { unitKind: string; focus: string; sweepOnly: boolean; muted: boolean; ladderDueDate: Date | null; phase: string; tier?: string }
/** One row's change (`focusData` says what it writes): `restore` a `bg` row spaced again (`replay`: its ladder was nulled
 *  meanwhile); `lift` a born-sweep row to spaced (`up`); `release` an `up` / `add` row back. */
export type FocusStep =
  | { kind: "none" }
  | { kind: "sweep" }
  | { kind: "mark"; focus: "" | "fg"; keepUpdatedAt: boolean }
  | { kind: "restore"; focus: "" | "fg"; replay: boolean }
  | { kind: "lift" }
  | { kind: "release"; from: "up" | "add" }
  | { kind: "rest"; keepUpdatedAt: boolean }
  | { kind: "wake"; focus: "" | "fg"; keepUpdatedAt: boolean };

/**
 * A fact or set row's step toward what its concept wants (other rows: none). A spaced row goes to the background only when
 * eligible (unmuted, a ladder day, not learning, not Kern, not T1 — B3); a born-sweep row (unmuted, no ladder day) is lifted
 * for fg, a chronic one never; a `bg` row is restored (a T1 one also while the wish stays bg); an `up` / `add` row released
 * (to "", never `bg`) when the wish goes; a marked row something else made sweep-only loses its marker.
 * `strict` („Nur Kontrollfragen“): a background wish the sweep cannot take puts the row aside (`rest`) — a core or
 * procedure row too, which the focus never touches otherwise; a `rest` row is swept once it is eligible, and woken when the
 * wish or the switch goes. Without `strict` and without a `rest` marker every step is the one above.
 */
export function focusWrite(row: FocusRow, desired: FocusDesired, kern: boolean, strict = false): FocusStep {
  const none: FocusStep = { kind: "none" };
  const aside = strict && desired === "bg";
  const rest: FocusStep = { kind: "rest", keepUpdatedAt: row.sweepOnly };
  const wake = (focus: "" | "fg"): FocusStep => ({ kind: "wake", focus, keepUpdatedAt: row.sweepOnly });
  if (row.unitKind !== "fact" && row.unitKind !== "set") return row.focus === "rest" ? (aside ? none : wake("")) : aside && row.focus === "" ? rest : none;
  const t1 = row.tier === "T1";
  const eligible = !row.muted && row.ladderDueDate !== null && row.phase !== "learning" && !kern && !t1;
  const mark = (focus: "" | "fg"): FocusStep => ({ kind: "mark", focus, keepUpdatedAt: row.sweepOnly });
  const toBackground = (): FocusStep => (eligible ? { kind: "sweep" } : aside ? rest : mark(""));
  switch (row.focus) {
    case "":
      if (row.sweepOnly) return desired === "fg" && !row.muted && row.ladderDueDate === null ? { kind: "lift" } : aside ? rest : none;
      return desired === "fg" ? mark("fg") : desired === "bg" && eligible ? { kind: "sweep" } : aside ? rest : none;
    case "fg":
      if (row.sweepOnly) return mark("");
      return desired === "fg" ? none : desired === "bg" ? toBackground() : mark("");
    case "bg":
      if (row.sweepOnly) return desired === "bg" && !t1 ? none : { kind: "restore", focus: desired === "fg" ? "fg" : "", replay: row.ladderDueDate === null };
      return desired === "bg" ? toBackground() : mark(desired);
    case "up":
    case "add":
      if (row.sweepOnly) return mark("");
      return desired === "fg" ? none : { kind: "release", from: row.focus };
    case "rest":
      if (!aside) return wake(desired === "fg" && !row.sweepOnly ? "fg" : "");
      return !row.sweepOnly && eligible ? { kind: "sweep" } : none;
    default:
      return none;
  }
}

/** The columns a step writes beside `version: { increment: 1 }` (the store's CAS on `version`). A `rest` or `wake` step
 *  writes its marker and `focusAt` only (the night counts a woken row's overdue days from it), never a date. */
export interface FocusData {
  focus: FocusMarker; sweepOnly?: boolean; focusAt?: Date; ladderDueDate?: Date | null; nextReviewDate?: Date | null; updatedAt?: Date;
}

/**
 * What a step writes (null nothing, "delete" the row). `date`: the restore's re-derived `nextReviewDate` or the lift's
 * intake instant (none: no lift); `updatedAt`: kept by a mark on a sweep-only row; `answered`: he answered the unit while
 * the focus held it (`concept-merge-units.ts › answeredSince`). Answered, a release clears the marker only — the row stays
 * spaced as it is, no date written (R0). Only a lift and an unanswered `up` release write `ladderDueDate`, with
 * `nextReviewDate` (rule 4).
 */
export function focusData(step: FocusStep, at: { now: Date; date?: Date | null; updatedAt?: Date; answered?: boolean }): FocusData | "delete" | null {
  switch (step.kind) {
    case "none":
      return null;
    case "sweep":
      return { sweepOnly: true, focus: "bg", focusAt: at.now, nextReviewDate: null };
    case "mark":
      return step.keepUpdatedAt && at.updatedAt ? { focus: step.focus, updatedAt: at.updatedAt } : { focus: step.focus };
    case "restore":
      return { sweepOnly: false, focus: step.focus, focusAt: at.now, ...(step.replay ? {} : { nextReviewDate: at.date ?? null }) };
    case "lift":
      return at.date ? { sweepOnly: false, focus: "up", focusAt: at.now, ladderDueDate: at.date, nextReviewDate: at.date } : null;
    case "rest":
    case "wake": {
      const focus: FocusMarker = step.kind === "rest" ? "rest" : step.focus;
      return { focus, focusAt: at.now, ...(step.keepUpdatedAt && at.updatedAt ? { updatedAt: at.updatedAt } : {}) };
    }
    case "release":
      if (at.answered) return { focus: "", focusAt: at.now };
      return step.from === "add" ? "delete" : { sweepOnly: true, focus: "", focusAt: at.now, ladderDueDate: null, nextReviewDate: null };
  }
}
