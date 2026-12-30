/**
 * „Fall zum Ankreuzen“ (owner, 2026-11-24; `docs/concepts-format.md`): the ticked twin of a Kern concept's vignette — the
 * deep item's text unchanged, the concept's name among the names of the concepts he could mistake it for, graded by code.
 * Derived by code alone (a model never invents a distractor, charter D): `caseTwinOf` turns one live vignette into the
 * draft of its `case_choice` item, or says why not; `caseTwinStands` says whether a stored twin is still sound. The store
 * step that runs both in the night is `concept-case-twin-store.ts › refreshCaseTwins`; serving is
 * `concept-plan-candidates.ts` (a non-promoting deep turn on the closed share's draw) with `concept-item-select.ts ›
 * caseTwinFor`.
 *
 * The options are concepts, never facts: partners of the concept by a CONFUSED_WITH or RIVAL_OF edge, the vignette's own
 * RULE_OUT partner, and the concepts his graded answers on it were marked as confusing it with — each built, unmerged and of
 * the same module. Dropped: one the vignette itself names („… und warum nicht Y?“ would give it away) and one whose name
 * holds the concept's name or lies inside it (a broader or narrower term makes the item ambiguous; a contrast pair such as
 * „abhängige / unabhängige Variable“ is kept, `namesNest`). Fewer than
 * `format.caseMinPartners` left → no twin; nothing is filled in from unrelated concepts.
 *
 * Pure: no database, no clock, no model call. Names are compared as the matcher normalises them (`concept-normalize.ts`).
 */
import type { ItemSecret, ItemTargets } from "@/lib/concepts/concept-item-types";
import { namesForm } from "@/lib/concepts/concept-item-cues";
import type { ItemDraft } from "@/lib/concepts/concept-items-store";
import { contrastPairs, hasPhrase, normalizeDe, skeletonOf, stripLeading, tokensOf, withParts } from "@/lib/concepts/concept-normalize";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { practiceClosedShare, type ModuleProfile } from "@/lib/concepts/concept-profile";

/** `ConceptItem.family` and `.form` of a twin. */
export const CASE_FAMILY = "case_choice";
export const CASE_FORM = "case";
/** A twin shows the concept and at most this many other concepts (3–4 options). */
export const CASE_MAX_DISTRACTORS = 3;
/** A name of fewer letters is compared as a whole word only (a short name sits inside many words). */
const NAME_MIN = 4;
/** `ConceptItem.dedupeKey` of a deep item's twin: one per source, whatever became of it. */
export const caseDedupeKey = (sourceItemId: string): string => `case:${sourceItemId}`;
/** The module key every scope map uses (`library-sync.ts › moduleKeyOf`). */
export const caseModuleKey = (x: { semester: number; subjectMain: string }): string => `${x.semester}|${x.subjectMain}`;

/** A deep item as the derivation reads it (ConceptItem columns, its secret parsed). */
export interface CaseSource {
  id: string; semester: number; subjectMain: string; moduleCode: string; lectureId: string | null; conceptId: string | null;
  family: string; form: string | null; status: string; holdout: boolean; legacyQuestionId: string | null;
  depth: number | null; cardKind: string | null; cardRev: number | null; text: string; secret: ItemSecret | null;
}
/** A concept as the derivation reads it. */
export interface CaseConcept { id: string; name: string; semester: number; subjectMain: string; kern: boolean; lane: string; mergedIntoId: string | null; buildState: string }
/** What code knows around the sources. */
export interface CaseWorld {
  concepts: ReadonlyMap<string, CaseConcept>;
  /** The modules that tick cases (`caseModuleOpen`), by `caseModuleKey`. */
  modules: ReadonlySet<string>;
  /** Per concept: the other ends of its active, accepted or applied CONFUSED_WITH and RIVAL_OF edges. */
  partners: ReadonlyMap<string, readonly string[]>;
  /** Per concept: the concepts his graded answers on it named (`ConceptAttempt.confusedWith`), with how often. */
  confusions: ReadonlyMap<string, ReadonlyMap<string, number>>;
}
/** Why a deep item gets no twin: it is no vignette · not live or held out · a ladder question's twin · without an `assign`
 *  element · its concept is no unmerged Kern of the team lane · its module does not tick cases · its text names the
 *  concept · too few partners stand. */
export type CaseSkip = "off" | "family" | "status" | "legacy" | "assign" | "concept" | "module" | "named" | "partners";
export type CaseTwin = { draft: ItemDraft } | { skip: CaseSkip };

/**
 * Does a module tick cases? Its exam profile is CONFIRMED with a closed share of its own above 0 (`concept-profile.ts ›
 * practiceClosedShare`, never the labelled default; any of its Teil profiles), and he neither paused it nor is it past
 * (`concept-t1-only.ts › pausedOn`, `› pastOn`). One place decides it: the format shares of „Prüfung & Profil“.
 */
export function caseModuleOpen(m: { profiles: readonly Pick<ModuleProfile, "formatMix" | "confirmedAt">[]; paused: boolean; past: boolean },
  policy: ConceptPolicy["format"] = CONCEPT_POLICY.format): boolean {
  if (!policy.caseTicks || m.paused || m.past) return false;
  return m.profiles.some((p) => { const s = practiceClosedShare(p, policy); return !s.labelledDefault && s.share > 0; });
}

const norm = (s: string): string => stripLeading(normalizeDe(s));

/** One name holds the other — as a phrase on word edges („Validität“ in „interne Validität“), or as letters inside a word
 *  when the shorter has `NAME_MIN` of them („Korrelation“ in „Partialkorrelation“): a broader or narrower term. Equal
 *  names nest; an empty one nests with everything. Never a contrast pair the matcher knows (`concept-normalize.ts ›
 *  contrastPairs`: „abhängige / unabhängige Variable“, „Varianz / Kovarianz“): that is the OTHER concept, the wrong option
 *  an exam asks, not a wider or narrower one. */
export function namesNest(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (!short || x === y) return true;
  const xs = withParts(tokensOf(x)), ys = withParts(tokensOf(y));
  if (contrastPairs(xs, ys).length || contrastPairs(ys, xs).length) return false;
  if (hasPhrase(long, short)) return true;
  const letters = skeletonOf(short);
  return letters.length >= NAME_MIN && skeletonOf(long).includes(letters);
}

/** Does a text name this concept: its name as a phrase on word edges, or — a name of `NAME_MIN` letters and more — as the
 *  item checks read a named form (`concept-item-cues.ts › namesForm`: its skeleton, a one-word name by its stem)? */
export function textNames(text: string, name: string): boolean {
  const t = normalizeDe(text), f = norm(name);
  if (!f || hasPhrase(t, f)) return true;
  return skeletonOf(f).length >= NAME_MIN && namesForm(t, withParts(tokensOf(t)), name) !== null;
}

/**
 * The other options of a concept's twin, in the order they are taken (≤ `CASE_MAX_DISTRACTORS`): the vignette's RULE_OUT
 * partner, then the concepts he confused it with (most often first, then by name), then its edge partners by name. Each a
 * built, unmerged concept of the concept's module, no name twice, none the text names, none nesting with the concept's name.
 */
export function caseDistractors(source: Pick<CaseSource, "text" | "secret">, concept: CaseConcept, world: Pick<CaseWorld, "concepts" | "partners" | "confusions">): CaseConcept[] {
  const byName = (a: CaseConcept, b: CaseConcept) => a.name.localeCompare(b.name, "de") || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const known = (ids: readonly (string | null)[]) => ids.flatMap((id) => { const c = id ? world.concepts.get(id) : undefined; return c ? [c] : []; });
  const confused = world.confusions.get(concept.id) ?? new Map<string, number>();
  const ordered = [
    ...known([source.secret?.family === "deep" ? source.secret.ruleOut : null]),
    ...known([...confused.keys()]).sort((a, b) => (confused.get(b.id) ?? 0) - (confused.get(a.id) ?? 0) || byName(a, b)),
    ...known(world.partners.get(concept.id) ?? []).sort(byName),
  ];
  const out: CaseConcept[] = [], seen = new Set<string>([concept.id]), names = new Set<string>();
  for (const c of ordered) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const name = norm(c.name);
    if (c.mergedIntoId !== null || c.buildState !== "built" || caseModuleKey(c) !== caseModuleKey(concept)) continue;
    if (names.has(name) || namesNest(c.name, concept.name) || textNames(source.text, c.name)) continue;
    names.add(name);
    out.push(c);
  }
  return out.slice(0, CASE_MAX_DISTRACTORS);
}

/**
 * The twin of one deep item, or why it has none (`CaseSkip`). Eligible: a live `deep` vignette, not held out, no ladder
 * question's twin, with an `assign` element; its concept an unmerged Kern of lane `team` in a module that ticks cases
 * (`CaseWorld.modules`); its text does not name the concept (check 2 of the authors holds that from depth 3 — read again
 * here, a tick would give the answer away); at least `caseMinPartners` distractors stand (`caseDistractors`).
 * The draft is live at once (code derived it, nothing to check), in the CORE unit's bank (`targets.primary`), with the
 * source's module, lecture, concept, depth and KIND, `examFormat` "sc", and the concept itself as its one correct option.
 */
export function caseTwinOf(source: CaseSource, world: CaseWorld, policy: ConceptPolicy["format"] = CONCEPT_POLICY.format): CaseTwin {
  if (!policy.caseTicks) return { skip: "off" };
  if (source.family !== "deep" || source.form !== "vignette") return { skip: "family" };
  if (source.status !== "live" || source.holdout) return { skip: "status" };
  if (source.legacyQuestionId) return { skip: "legacy" };
  const elements = source.secret?.family === "deep" && Array.isArray(source.secret.elements) ? source.secret.elements : [];
  const assign = elements.filter((e) => e.kind === "assign");
  if (!assign.length) return { skip: "assign" };
  const concept = source.conceptId ? world.concepts.get(source.conceptId) : undefined;
  if (!concept || !concept.kern || concept.lane !== "team" || concept.mergedIntoId !== null) return { skip: "concept" };
  if (!world.modules.has(caseModuleKey(source))) return { skip: "module" };
  if (textNames(source.text, concept.name)) return { skip: "named" };
  const distractors = caseDistractors(source, concept, world);
  if (distractors.length < policy.caseMinPartners) return { skip: "partners" };
  const factsOf = (es: typeof elements) => es.flatMap((e) => (Array.isArray(e.factIds) ? e.factIds : []));
  const factIds = [...new Set([...factsOf(assign), ...factsOf(elements.filter((e) => e.core))])];
  const secret: ItemSecret = {
    family: CASE_FAMILY, sourceItemId: source.id, conceptId: concept.id, factIds,
    options: [{ text: concept.name, correct: true, conceptId: concept.id }, ...distractors.map((c) => ({ text: c.name, correct: false, conceptId: c.id }))],
  };
  const targets: ItemTargets = { facts: factIds, sets: [], cores: [concept.id], procedures: [], edges: [], primary: { kind: "core", id: concept.id } };
  return {
    draft: {
      dedupeKey: caseDedupeKey(source.id), semester: source.semester, subjectMain: source.subjectMain, moduleCode: source.moduleCode, lectureId: source.lectureId,
      conceptId: concept.id, family: CASE_FAMILY, lane: "breadth", depth: source.depth, form: CASE_FORM, cardKind: source.cardKind, examFormat: "sc",
      text: source.text, secret, targets, cardRev: source.cardRev, status: "live", holdout: false, authorRole: "code",
    },
  };
}

/**
 * Is a stored twin still sound? `source`: the twin's source is gone, no longer live, held out, or reads differently now
 * (the twin shows its text); `option`: its secret is unreadable or one of its option concepts — the concept itself too —
 * is gone or merged. The night retires an unsound twin (`concept-case-twin-store.ts`).
 */
export function caseTwinStands(twin: { text: string; secret: ItemSecret | null }, source: Pick<CaseSource, "status" | "holdout" | "text"> | null,
  concepts: ReadonlyMap<string, Pick<CaseConcept, "mergedIntoId">>): "ok" | "source" | "option" {
  if (!source || source.status !== "live" || source.holdout || source.text !== twin.text) return "source";
  if (twin.secret?.family !== CASE_FAMILY || !Array.isArray(twin.secret.options) || twin.secret.options.filter((o) => o.correct).length !== 1) return "option";
  return twin.secret.options.every((o) => { const c = concepts.get(o.conceptId); return !!c && c.mergedIntoId === null; }) ? "ok" : "option";
}
