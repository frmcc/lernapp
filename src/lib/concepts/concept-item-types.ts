/**
 * The server-side item types of the Konzept-Lernen team engine (docs/concepts-team.md): an
 * item's secret (key, elements, members, options — never sent before the attempt is recorded),
 * the module lexicon code matches names against, the matcher's and graders' verdicts, and the
 * attempt signal that moves the memory and depth dials.
 *
 * Types only, and never imported by client code: a secret reaches the student only through the
 * code-rendered result views of `src/lib/concepts/study-views.ts`.
 */
import type { ClimbContext, Confidence, Depth, ErrorRoute, ItemFamily, ItemLane, OverrideRefusal } from "@/lib/concepts/concept-item-contract";
import type { FactPersons } from "@/lib/concepts/concept-facts";

/* ── what an item asks for ─────────────────────────────────────────────────────────────── */

/** One gradable element of an open answer. kind "assign": the vignette/case assignment,
 *  credited only when its verified quote carries an ACCEPT form of the concept (K-D3). */
export interface ItemElement { id: string; text: string; factIds: string[]; core: boolean; kind: "fact" | "reasoning" | "rule_out" | "assign" | "legacy" }
/** An accepted spelling of a key: the key itself, another form printed on the page, or an
 *  equivalent a check verified. */
export interface AcceptForm { form: string; origin: "key" | "page" | "verified_equiv" }
/** A number key with its printed precision: "exact" must match after normalisation;
 *  "last_digit" (procedure keys only) allows ±1 of the last decimal. */
export interface NumberKey { id: string; label: string; value: number; decimals: number; unit: string | null; tolerance: "exact" | "last_digit"; anchor: string; page: number }
/** The key of a reverse cue. `pending` = model forms not on the page (never accepted until
 *  verified); `persons` copied from ConceptFact.persons (O17); `keyAlt` = the author's KEY_ALT, the
 *  key in the request language when the material's differs (P8b): graded like the label, shown
 *  „keyAlt (label)“ (`concept-match.ts › keyDisplayLabel`). */
export interface TermKey { label: string; ownerId: string; slotType: "term" | "person" | "structure" | "number" | "other"; accept: AcceptForm[]; pending: string[]; persons?: FactPersons; number?: NumberKey; keyAlt?: string }
/** The memory units an item exercises; `primary` is the one its result schedules. */
export interface ItemTargets { facts: string[]; sets: string[]; cores: string[]; procedures: string[]; edges: string[]; primary: { kind: MemoryUnitKind; id: string } | null }
export interface RubricPart { id: "CLAIM" | "EVIDENCE" | "ALTERNATIVE" | "LIMIT"; points: number; earns: string; factIds: string[] }
/** How code derives a wrong option or a false statement from a verified fact. */
export type MutationKind = "sibling_value" | "set_neighbour" | "direction_flip" | "author_swap" | "number_other" | "number_shift" | "qualifier_drop" | "causal_upgrade";
export interface MutationCandidate { id: string; kind: MutationKind; value: string; factIds: string[]; why: string }

/** The secret half of an item, by family (ConceptItem.secret JSON). */
export type ItemSecret =
  | { family: "reverse_cue"; key: TermKey }
  | { family: "forward_cue" | "retry" | "why_wrong"; elements: ItemElement[] }
  /** A member's `keyAlt`: its request-language name when the material's language differs (P8b review
   *  CR-2), graded and shown like a reverse key's; [P9h2, K5] `frame`: the numbered SUBJECT of a member its VALUE names
   *  (`concept-item-terms.ts › memberNamesOf`: run 7's „Typ-I-Allergie“ for „Sofort-Typ“), a number tag only; [P9h6 review GEN-2] `nested`:
   *  the slide prints the member under a lead that is not its own label (p26's „Sonderform: dichotom/binär“), so a bracket may name it
   *  beside its parent (`concept-set-lines.ts › bracketPair`). */
  | { family: "set_recall"; members: { label: string; accept: AcceptForm[]; position: number; factId: string | null; keyAlt?: string; frame?: string; nested?: true }[]; ordered: boolean }
  | { family: "statement"; verdict: "true" | "false"; factId: string; mutation: MutationKind | null; correction: { text: string; factIds: string[] }; elements: ItemElement[] }
  | { family: "single_choice"; factId: string; options: { text: string; correct: boolean; source: "fact" | "partner" | "mutation"; candidateId: string | null; factIds: string[]; mutation: MutationKind | null; whyWrong: string | null }[] }
  /** [owner, 2026-11-24] „Fall zum Ankreuzen“ (`concept-case-twin.ts › caseTwinOf`): the vignette of the deep item `sourceItemId`,
   *  exactly one correct option — the concept itself —, the others partner concepts code chose (a model never invents one).
   *  `factIds`: the source's `assign` element's facts, then its core elements' — what the result may quote. */
  | { family: "case_choice"; sourceItemId: string; conceptId: string; factIds: string[]; options: { text: string; correct: boolean; conceptId: string }[] }
  | { family: "deep"; elements: ItemElement[]; ruleOut: string | null }
  /** Graded once after the last step (D19). */
  | { family: "chain"; steps: { id: string; text: string; elements: ItemElement[] }[] }
  /** [P14 review r2 DS14R2-02] `selfExplain` on a worked item only (a faded or full item's is null). */
  | { family: "procedure"; procedure: string; variant: string | null; steps: { id: string; text: string; result: NumberKey[] }[]; final: NumberKey[]; interpretation: ItemElement | null; selfExplain: ItemElement | null }
  | { family: "integration"; elements: ItemElement[]; rubric: RubricPart[] | null; deciding: string | null };

/* ── an Übungsblatt's procedures (P14, book §7.13) ───────────────────────────────────── */

/** A copied value and where it stands: `text` the field as written (a RESULT or FINAL „label = value
 *  unit“, a VARIANT's choice, an INTERPRETATION's quote), `anchor` the quote code locates (its ANCHOR
 *  of ≤ 25 words; an INTERPRETATION's own quote), quotes stripped, `page` the cited page — [Q<n>] of
 *  the Musterlösung; null when the reply cited none or a sheet page [P<n>] (a parse warning). */
export interface ProcedureQuote { text: string; anchor: string | null; page: number | null }
/** One STEP_<n> of a TASK block: the Musterlösung's words for what is computed and its RESULT
 *  („label = value unit“, several values of one printed line split by „;“) with its ANCHOR. */
export interface ProcedureStepReply { text: string; result: ProcedureQuote | null }
/** One TASK block of the procedure author's reply, one sub-task of the Musterlösung: `key` the
 *  call-local T<n>, `procedure` the call-local P<n> of the PROCEDURES block (null for „-“),
 *  `statement` the sheet's scenario and question verbatim with its STATEMENT_ANCHOR on its [P]
 *  page, `table` its TABLE rows split into cells, `steps` STEP_1 … STEP_12 in order. */
export interface ProcedureTaskReply {
  key: string; label: string; procedure: string | null; variant: ProcedureQuote | null;
  statement: string; statementAnchor: string | null; statementPage: number | null; table: string[][] | null;
  steps: ProcedureStepReply[]; final: ProcedureQuote | null; interpretation: ProcedureQuote | null;
  selfExplain: { question: string; anchor: string | null; page: number | null } | null;
}
/** The parsed reply (`src/lib/quiz/team-procedure-parse.ts › parseProcedureReply`): its TASK blocks
 *  in sheet order (the first of a repeated key wins), or the NONE block's REASON when no sub-task
 *  prints a result (`tasks` empty then). */
export interface ProcedureReply { tasks: ProcedureTaskReply[]; none: string | null }
/** `ConceptItem.payload` of a procedure item (`src/lib/concepts/concept-procedure.ts ›
 *  procedureItemDrafts`): `task` the sub-task key every stage of one sheet sub-task shares (its
 *  dedupe keys; an item without it is its own sub-task), `group` [P14 review] the sub-task group's
 *  key when another sub-task's (`› procedureGroups`: the sheet's sub-tasks one of which shows another's
 *  answer rotate, rest and are held as one, `src/lib/concepts/concept-procedure-keys.ts › subTaskOf`),
 *  `label` the sheet's numbering („Aufgabe 2b“), `blankSteps` a faded item's blanked last steps,
 *  `table` the givens' table, `selfExplain` a worked item's „Warum …?“ question. */
export interface ProcedurePayload { task: string; label: string; blankSteps?: 1 | 2; table?: string[][]; selfExplain?: string; group?: string }

/* ── the module lexicon (O17) ─────────────────────────────────────────────────────────── */

/** Every name a key of this module can collide with (concepts, facts, set members, seeds). [P9h5, X1 / SYS10-8] `setId`: a set
 *  member's list (`concept-module-lexicon.ts`): its siblings are code-final closer terms of its key, never intrusions of its own recall. */
export interface LexiconTerm { id: string; ownerKind: "concept" | "fact" | "set_member" | "seed"; ownerId: string; label: string; forms: string[]; slotType: TermKey["slotType"]; setId?: string }
/** [P9h6, run 12's S4] A unit of the module as the twin test reads it (`concept-twin-names.ts › twinUnitsOf`): its concept's id and
 *  name, its facts' label lists (`› labelListsOf`) and sources, its fact ids and its value-named numbered frames' members (`frames`:
 *  each member's id, frame and VALUE names, `concept-item-terms.ts › memberNamesOf`). Filled by `concept-module-lexicon.ts`, in memory only. */
export interface LexiconUnit {
  id: string; name: string; lists: readonly (readonly string[])[]; sources: readonly string[]; factIds: readonly string[];
  frames?: readonly { factId: string; frame: string; names: readonly string[] }[];
}
/** [P9h6] `units`: the module's units (`LexiconUnit`) — a twin unit's members are a key's own (`team-item-keys.ts › twinOwners`). */
export interface ModuleLexicon { moduleCode: string; terms: LexiconTerm[]; units?: readonly LexiconUnit[] }

/* ── verdicts ──────────────────────────────────────────────────────────────────────────── */

/** Code's verdict on a typed term; `closer` names the lexicon term the answer is nearer to — [P9h5, X1] `final` when it is code-final (a set
 *  sibling, a minimal pair, another code: `concept-match.ts › nearMiss` keeps its `wrong`; any other closer term goes to the micro-grader). */
export interface TermMatch { verdict: "correct" | "partial" | "wrong" | "pending"; matchedForm: string | null; edits: number | null; refusal: OverrideRefusal | "no_match" | "empty" | null; closer: { termId: string; label: string; final?: true } | null }
export interface SetMatch { verdict: "correct" | "partial" | "wrong"; hits: boolean[]; orderOk: boolean | null; intrusions: string[] }
/** A grader's mark on one element; `verified` = code found its quote in the answer. */
export interface ElementMark { id: string; mark: "present" | "partial" | "absent" | "wrong"; quote: string | null; verified: boolean }
/** A deep grade after code checked the grader's quotes and applied the pass rules. */
export interface DeepVerdict { verdict: "pass" | "fail"; recall: 0 | 1 | 2; op: "pass" | "fail"; masteryShown: number; coreGap: { quote: string; note: string } | null; confusedWith: string | null; errorRoute: ErrorRoute | null; retryText: string | null }

/* ── the attempt signal (book §5.3.9) ─────────────────────────────────────────────────── */

export type MemoryUnitKind = "fact" | "set" | "core" | "procedure";
/** One per final attempt; revised by audit, appeal and report. */
export interface AttemptSignal {
  attemptId: string; userId: string; itemId: string; family: ItemFamily; lane: ItemLane; depth: Depth | null;
  unitRefs: { kind: MemoryUnitKind; id: string }[];
  codeGraded: boolean; closed: boolean; outcome: "correct" | "partial" | "wrong" | null;
  recall: 0 | 1 | 2 | null; op: "pass" | "fail" | null; pass: boolean | null; masteryShown: number | null;
  confidence: Confidence | null; guessFlag: boolean; gaveUp: boolean;
  /** From concept-memory.ts › climbContextOf (O18): "spaced" and a first-of-day "refresh" grow memory,
   *  "mock" never does (a miss lapses); only "spaced" counts for a climb. */
  climbContext: ClimbContext;
  /** Calibration and minute estimates only (O21). */
  answerMs: number | null;
  /** A disputed audit voids the attempt for memory and depth (K-D7). */
  audit: "none" | "pending" | "confirmed" | "disputed"; void: boolean;
  requeueIndex: number; sessionCorrect: number; retry: boolean;
  errorRoute: ErrorRoute | null; confusedWithConceptId: string | null; form: string;
  mockId: string | null; studyDay: number; at: string;
}
