/**
 * The weekly integration items of the Konzept-Lernen team engine (book §4.6 week, §5.3.1
 * integration, §7.14, D66, K-I1; docs/concepts-items.md): which modules a week's `plan_week` takes
 * (`weekModules`: in turn, none in a module's last `INTEGRATION_LAST_DAYS` days before an exam, one
 * per module code), how long an item is kept (`integrationExpiry`: its own Saturday and, once, the
 * next one, then retired), which graph edges an `author_integration` call sees as its pairs
 * (`pickIntegrationPairs`), which forms it is asked for (`integrationForms`) and what code proves
 * about each drafted item before the blind item check sees it (`checkIntegrationDraft`).
 *
 * Never holdout (K-I1: `concept-mock-blueprint.ts › POOL_EXCLUDED`). An answer moves the Kern core
 * rows the item names and never the per-concept depth dial (P3b erratum 2:
 * `concept-memory-store.ts › reviewUnit`, `concept-memory-replay.ts › reviseAttemptSignal`): depth-5
 * thinking lives only here (O20). SAME_AS and EXTENDS are merges, never an integration pair.
 *
 * Pure: no I/O, no prompt text, no clock. Days are study day numbers (`concept-days.ts`), weeks
 * ISO-8601 "yyyy-Www" (Monday first, `concept-team-periods.ts › isoWeekOf`). A draft's keys (P#,
 * N#, F#) are the call's own; they compare trimmed and case-insensitively.
 */
// SECTIONS (grep "^// §"): §1 weeks and days · §2 the week's modules · §3 pairs · §4 forms · §5 draft checks
import type { CardKind, EdgeBasis, EdgeType, FactStatus, FactType } from "@/lib/concepts/concept-facts";
import type { IntegrationForm } from "@/lib/concepts/concept-item-contract";
import { checkDeepText } from "@/lib/concepts/concept-item-checks";
import type { RubricPart } from "@/lib/concepts/concept-item-types";
import { isoWeekOf } from "@/lib/concepts/concept-team-periods";

/** Edge types an integration item may rest on (reasoning first, then confusions and dependencies). */
export const INTEGRATION_PAIR_TYPES: readonly EdgeType[] = ["RIVAL_OF", "EVIDENCE_FOR", "EVIDENCE_AGAINST", "EXPLAINS", "USES_METHOD", "CONFUSED_WITH", "DEPENDS_ON"];
/** Types a proposed (unconfirmed) edge may still serve with, after every active one (OPEN 3: no weekly confirm tap). */
export const PROPOSED_PAIR_TYPES: readonly EdgeType[] = ["EXPLAINS", "EVIDENCE_FOR", "EVIDENCE_AGAINST"];
/** Pairs one `author_integration` call sees at most. */
export const INTEGRATION_PAIRS_MAX = 6;
/** No integration item in a module's last days before its exam (book §7.14). */
export const INTEGRATION_LAST_DAYS = 7;
/** Nodes of other modules a `link:cross:<code>` linker call sees at most. */
export const CROSS_LINK_NODES_MAX = 12;
/** Elements an integration item needs, at least one per node (§7.14 rule 8). */
export const INTEGRATION_ELEMENTS_MIN = 3;
/** Nodes one item names at most: the pair's two ends and one more that shares a pair of the call with an end. */
export const INTEGRATION_NODES_MAX = 3;
/** The forms in their priority (`integrationForms`); `long_answer` only with the module's open format, once. */
export const INTEGRATION_FORMS: readonly IntegrationForm[] = ["duel", "study_chain", "methods_lens", "study_design", "synthesis", "case", "long_answer"];
/** A long answer's rubric: exactly these parts (Behauptung – Evidenz – Alternative – Grenze), 1–3 points each. */
export const INTEGRATION_RUBRIC: readonly RubricPart["id"][] = ["CLAIM", "EVIDENCE", "ALTERNATIVE", "LIMIT"];
const RUBRIC_POINTS = { min: 1, max: 3 } as const;

const DAY_MS = 86_400_000;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// §1 weeks and days

const ISO_WEEK_RE = /^(\d{4})-W(\d{2})$/;

/**
 * The Saturday of ISO week `isoWeek` as yyyy-mm-dd: "2026-W42" → "2026-10-17", "2026-W53" →
 * "2027-01-02" (Monday first; week 1 holds 4 January). RangeError on anything else — a week 53 of
 * a 52-week year too (its round trip through `isoWeekOf` differs).
 */
export function saturdayOfWeek(isoWeek: string): string {
  const m = ISO_WEEK_RE.exec(isoWeek);
  const week = m ? Number(m[2]) : 0;
  if (!m || week < 1 || week > 53) throw new RangeError(`concept integration: not an ISO week: ${JSON.stringify(isoWeek)}`);
  const jan4 = Date.UTC(Number(m[1]), 0, 4);
  const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY_MS;
  const saturday = new Date(monday + ((week - 1) * 7 + 5) * DAY_MS).toISOString().slice(0, 10);
  if (isoWeekOf(saturday) !== isoWeek) throw new RangeError(`concept integration: not an ISO week: ${JSON.stringify(isoWeek)}`);
  return saturday;
}

/** Does `day` lie in the last `n` days before one of the exams, the exam day itself included (E − n ≤ day ≤ E)? */
export function inLastDays(day: number, examDays: readonly number[], n: number = INTEGRATION_LAST_DAYS): boolean {
  return examDays.some((e) => e - n <= day && day <= e);
}

/**
 * The last study day an item authored for Saturday `saturday` is planned (ConceptItem.expiresDay;
 * orchestrator decision before P15: kept for the next Saturday once, then retired): the next
 * Saturday, unless that one lies in the module's last `INTEGRATION_LAST_DAYS` days — then its own.
 */
export function integrationExpiry(saturday: number, examDays: readonly number[]): number {
  return inLastDays(saturday + 7, examDays) ? saturday : saturday + 7;
}

// §2 the week's modules

/** A module `plan_week` may author for: its exams, the study day of its newest integration item, its usable pairs. */
export interface WeekModuleCandidate {
  semester: number; subjectMain: string; moduleCode: string;
  examDays: readonly number[];
  /** The study day its last integration items were authored for, or null (never). */
  lastAuthoredDay: number | null;
  /** Usable pair edges with an end in the module (`isUsablePair`, both ends built and unmerged). */
  pairCount: number;
}

/**
 * The ≤ `max` modules a week's run authors for on Saturday `saturday` (book §4.6 week, K-I1), in
 * turn: a module without a usable pair, a dormant one (every exam before the Saturday; one without
 * an exam stays) and one in its last `INTEGRATION_LAST_DAYS` days are out; of the rest one per
 * module code (the highest semester, then subjectMain A→Z), so the code-keyed task and dedupe keys
 * (`link:cross:<code>`, `author_integration:<code>`, `integrationDedupeKey`) stay unique; the
 * longest-waiting first (lastAuthoredDay ascending, never authored first), then moduleCode,
 * semester, subjectMain.
 */
export function weekModules(c: readonly WeekModuleCandidate[], saturday: number, max: number): WeekModuleCandidate[] {
  const open = c.filter((m) => m.pairCount > 0 && !(m.examDays.length > 0 && m.examDays.every((e) => e < saturday)) && !inLastDays(saturday, m.examDays));
  const byCode = new Map<string, WeekModuleCandidate>();
  for (const m of open) {
    const kept = byCode.get(m.moduleCode);
    if (!kept || m.semester > kept.semester || (m.semester === kept.semester && cmp(m.subjectMain, kept.subjectMain) < 0)) byCode.set(m.moduleCode, m);
  }
  const waited = (d: number | null) => (d === null ? -Infinity : d);
  return [...byCode.values()]
    .sort((a, b) => waited(a.lastAuthoredDay) - waited(b.lastAuthoredDay) || cmp(a.moduleCode, b.moduleCode) || a.semester - b.semester || cmp(a.subjectMain, b.subjectMain))
    .slice(0, Math.max(0, Math.floor(max)));
}

// §3 pairs

/** A graph edge as an integration pair: its ends, their lectures and modules (a module code each). */
export interface PairEdge {
  id: string; type: EdgeType; basis: EdgeBasis; status: "active" | "proposed";
  fromId: string; toId: string; fromLectureId: string; toLectureId: string; fromModule: string; toModule: string;
  /** Epoch ms. */
  createdAt: number;
}

const REASONING_PAIRS: ReadonlySet<string> = new Set<EdgeType>(["RIVAL_OF", "EVIDENCE_FOR", "EVIDENCE_AGAINST", "EXPLAINS", "USES_METHOD"]);
/** Reasoning-class edges first, then a confusion, then a dependency. */
const typeRank = (t: EdgeType) => (REASONING_PAIRS.has(t) ? 0 : t === "CONFUSED_WITH" ? 1 : 2);
/** Across modules first, then across lectures, then within one lecture. */
const spanRank = (e: PairEdge) => (e.fromModule !== e.toModule ? 0 : e.fromLectureId !== e.toLectureId ? 1 : 2);

/** May an edge serve as an integration pair: an active one of `INTEGRATION_PAIR_TYPES`, or a proposed one of `PROPOSED_PAIR_TYPES`? */
export function isUsablePair(e: { type: string; status: string }): boolean {
  return (e.status === "active" && (INTEGRATION_PAIR_TYPES as readonly string[]).includes(e.type))
    || (e.status === "proposed" && (PROPOSED_PAIR_TYPES as readonly string[]).includes(e.type));
}

/**
 * The ≤ `max` pairs one `author_integration` call sees: usable edges only (`isUsablePair`, no
 * self-edge), each id once; every active edge before a proposed one, reasoning-class before
 * CONFUSED_WITH before DEPENDS_ON, across modules before across lectures before one lecture, fewer
 * earlier uses first (`used`: edge id → integration items that already rest on it), then the older
 * edge, then the id — one input, one order.
 */
export function pickIntegrationPairs(edges: readonly PairEdge[], used: ReadonlyMap<string, number>, max: number = INTEGRATION_PAIRS_MAX): PairEdge[] {
  const seen = new Set<string>();
  const usable = edges.filter((e) => isUsablePair(e) && e.fromId !== e.toId && !seen.has(e.id) && !!seen.add(e.id));
  return usable
    .sort((a, b) => Number(a.status !== "active") - Number(b.status !== "active") || typeRank(a.type) - typeRank(b.type) || spanRank(a) - spanRank(b)
      || (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0) || a.createdAt - b.createdAt || cmp(a.id, b.id))
    .slice(0, Math.max(0, Math.floor(max)));
}

// §4 forms

/**
 * The `want` forms (WANT) one call is asked for. Possible: `duel` with a RIVAL_OF pair;
 * `study_chain` with an EVIDENCE_FOR/AGAINST pair that has a Study end; `methods_lens` with a
 * USES_METHOD pair or a Method/Procedure end; `study_design` (K-D6) when the pairs' nodes hold a
 * Theory or Construct and a Method; `synthesis` with a pair across two lectures; `case` with any
 * pair; `long_answer` only with the module's open format (`openFormat`). Taken in that priority,
 * forms not in `recent` (the module's last items) first, each at most once; fewer distinct forms
 * than `want` → `case` fills. No pair → none.
 */
export function integrationForms(pairs: readonly PairEdge[], kindOf: (conceptId: string) => CardKind | null, openFormat: boolean,
  recent: readonly IntegrationForm[], want: number): IntegrationForm[] {
  const n = Math.max(0, Math.floor(want));
  if (!pairs.length || !n) return [];
  const ends = (e: PairEdge) => [kindOf(e.fromId), kindOf(e.toId)];
  const nodeKinds = new Set(pairs.flatMap(ends));
  const possible: Record<IntegrationForm, boolean> = {
    duel: pairs.some((e) => e.type === "RIVAL_OF"),
    study_chain: pairs.some((e) => (e.type === "EVIDENCE_FOR" || e.type === "EVIDENCE_AGAINST") && ends(e).includes("Study")),
    methods_lens: pairs.some((e) => e.type === "USES_METHOD" || ends(e).some((k) => k === "Method" || k === "Procedure")),
    study_design: (nodeKinds.has("Theory") || nodeKinds.has("Construct")) && nodeKinds.has("Method"),
    synthesis: pairs.some((e) => e.fromLectureId !== e.toLectureId),
    case: true,
    long_answer: openFormat,
  };
  const forms = INTEGRATION_FORMS.filter((f) => possible[f]);
  const out = [...forms.filter((f) => !recent.includes(f)), ...forms.filter((f) => recent.includes(f))].slice(0, n);
  while (out.length < n) out.push("case");
  return out;
}

// §5 draft checks

/** One drafted item as the integrator's reply gives it (keys are the call's: P#, N#, F#). */
export interface IntegrationDraft {
  form: string; pair: string; nodes: readonly string[]; text: string;
  elements: readonly { factKeys: readonly string[]; kind: string }[];
  /** A duel's deciding finding (an F# key). */
  deciding: string | null;
  /** A long answer's rubric parts. */
  rubric: readonly { id: string; points: number; facts: readonly string[] }[] | null;
}
/** What the call showed: its pairs (P#), nodes (N# → concept id), the node cards' facts (F#), the open format, earlier texts. */
export interface IntegrationCheckContext {
  pairs: Readonly<Record<string, PairEdge>>;
  nodes: Readonly<Record<string, string>>;
  facts: Readonly<Record<string, { id: string; conceptId: string; type: FactType; status: FactStatus }>>;
  openFormat: boolean;
  /** The module's earlier integration texts (near-duplicates are refused). */
  previous: readonly string[];
}
export type IntegrationReject = "form" | "long_answer" | "pair" | "nodes" | "elements" | "per_node" | "deciding" | "rubric" | "text";
export type IntegrationCheck = { ok: true; form: IntegrationForm } | { ok: false; reason: IntegrationReject; detail: string };

const keyOf = (k: string) => k.trim().toUpperCase();
/** A record's own entries by normalised key (an inherited name such as "constructor" is no key). */
const lookup = <T>(r: Readonly<Record<string, T>>): Map<string, T> => new Map(Object.entries(r).map(([k, v]) => [keyOf(k), v]));

/**
 * Code's checks on one integration draft (book §7.14), first failure wins:
 * form — one of `INTEGRATION_FORMS` (case-insensitive); long_answer — only with the open format;
 * pair — a pair of the call; nodes — 2 to `INTEGRATION_NODES_MAX` known, distinct nodes holding both
 * of the pair's ends, a third sharing a pair of the call with one of them; elements — every cited
 * fact known and ≥ `INTEGRATION_ELEMENTS_MIN` elements citing one; per_node — every node has an
 * element citing a fact of its concept; deciding — a duel's DECIDING is a known, verified `result`
 * or `design` fact; rubric — a long answer's parts are exactly `INTEGRATION_RUBRIC`, 1–3 points,
 * every cited fact known; text — v2's deep-text rules (`concept-item-checks.ts › checkDeepText`
 * against `previous`). Passing returns the normalised form.
 */
export function checkIntegrationDraft(d: IntegrationDraft, ctx: IntegrationCheckContext): IntegrationCheck {
  const no = (reason: IntegrationReject, detail: string): IntegrationCheck => ({ ok: false, reason, detail });
  const form = INTEGRATION_FORMS.find((f) => f === d.form.trim().toLowerCase());
  if (!form) return no("form", `not an integration form: ${JSON.stringify(d.form)}`);
  if (form === "long_answer" && !ctx.openFormat) return no("long_answer", "a long answer needs the module's open format");
  const pairs = lookup(ctx.pairs), nodes = lookup(ctx.nodes), facts = lookup(ctx.facts);
  const pair = pairs.get(keyOf(d.pair));
  if (!pair) return no("pair", `not a pair of the call: ${JSON.stringify(d.pair)}`);

  const nodeKeys = d.nodes.map(keyOf);
  if (nodeKeys.length < 2 || nodeKeys.length > INTEGRATION_NODES_MAX) return no("nodes", `${nodeKeys.length} nodes (2–${INTEGRATION_NODES_MAX})`);
  const unknown = nodeKeys.find((k) => !nodes.has(k));
  if (unknown !== undefined) return no("nodes", `not a node of the call: ${JSON.stringify(unknown)}`);
  const ids = nodeKeys.map((k) => nodes.get(k) as string);
  if (new Set(ids).size !== ids.length) return no("nodes", "a node named twice");
  const ends = new Set([pair.fromId, pair.toId]);
  if (![...ends].every((id) => ids.includes(id))) return no("nodes", `the nodes miss an end of ${keyOf(d.pair)}`);
  const linked = (id: string) => [...pairs.values()].some((p) => (p.fromId === id && ends.has(p.toId)) || (p.toId === id && ends.has(p.fromId)));
  const stray = nodeKeys.find((_, i) => !ends.has(ids[i]) && !linked(ids[i]));
  if (stray !== undefined) return no("nodes", `${stray} shares no pair of the call with an end of ${keyOf(d.pair)}`);

  for (const [i, e] of d.elements.entries()) {
    const bad = e.factKeys.find((k) => !facts.has(keyOf(k)));
    if (bad !== undefined) return no("elements", `element ${i + 1} cites an unknown fact: ${JSON.stringify(bad)}`);
  }
  const citing = d.elements.filter((e) => e.factKeys.length > 0).length;
  if (citing < INTEGRATION_ELEMENTS_MIN) return no("elements", `${citing} elements cite a fact (at least ${INTEGRATION_ELEMENTS_MIN})`);
  const covered = new Set(d.elements.flatMap((e) => e.factKeys.map((k) => (facts.get(keyOf(k)) as { conceptId: string }).conceptId)));
  const bare = nodeKeys.find((_, i) => !covered.has(ids[i]));
  if (bare !== undefined) return no("per_node", `no element cites a fact of ${bare}`);

  if (form === "duel") {
    const f = d.deciding ? facts.get(keyOf(d.deciding)) : undefined;
    if (!f || f.status !== "verified" || (f.type !== "result" && f.type !== "design")) {
      return no("deciding", `a duel's DECIDING must be a verified result or design fact: ${JSON.stringify(d.deciding)}`);
    }
  }
  if (form === "long_answer") {
    const parts = d.rubric ?? [];
    const partIds = parts.map((p) => keyOf(p.id));
    if (parts.length !== INTEGRATION_RUBRIC.length || !INTEGRATION_RUBRIC.every((id) => partIds.includes(id))) {
      return no("rubric", `the rubric must be exactly ${INTEGRATION_RUBRIC.join(", ")}: ${JSON.stringify(partIds)}`);
    }
    const points = parts.find((p) => !Number.isInteger(p.points) || p.points < RUBRIC_POINTS.min || p.points > RUBRIC_POINTS.max);
    if (points) return no("rubric", `${keyOf(points.id)}: ${points.points} points (${RUBRIC_POINTS.min}–${RUBRIC_POINTS.max})`);
    const fact = parts.flatMap((p) => p.facts).find((k) => !facts.has(keyOf(k)));
    if (fact !== undefined) return no("rubric", `the rubric cites an unknown fact: ${JSON.stringify(fact)}`);
  }
  const text = checkDeepText(d.text, ctx.previous);
  if (text) return no("text", text);
  return { ok: true, form };
}

/** An integration item's dedupe key: the week, the module code and its number in that week's call (1…). */
export function integrationDedupeKey(week: string, moduleCode: string, n: number): string {
  return `int:${week}:${moduleCode}:${n}`;
}
