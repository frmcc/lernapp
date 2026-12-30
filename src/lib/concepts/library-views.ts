/**
 * The library-side views of the Konzept-Lernen team engine (docs/concepts-team.md): module
 * cards, lecture summaries and their lazy detail (argument map, typed cards, facts with page
 * sources, figures), the module graph with merge proposals, the build queue, the exam
 * profiles and calibration. The /api/concepts/* routes of engine "team" return these shapes.
 *
 * Types only (never client-safe-listed: a client file imports them type-only). A view never
 * carries an item's key or text; a fact due today is marked so the library can veil it.
 */
import type { ConceptCard } from "@/lib/concepts/concept-card";
import type { CardKind, EdgeType } from "@/lib/concepts/concept-facts";
import type { Confidence } from "@/lib/concepts/concept-item-contract";
import type { ModuleProfile } from "@/lib/concepts/concept-profile";
import type { BudgetPatch } from "@/lib/concepts/concept-calendar";
import type { ConflictTapView, ExamReadinessRow, MockView, SourceRef, SprintState } from "@/lib/concepts/study-views";
import type { TeamRunTokens, TeamStudiedView } from "@/lib/concepts/concept-team-contract";

/** A lecture still being built (the desk's „Im Bau“ and the library's badges). */
export interface LectureBuildView {
  /** `moduleName`: „Im Bau“ names the module by it where the code is derived (`concept-labels.ts ›
   *  moduleTag`, VIS11-1). */
  lectureId: string; lectureTitle: string; lectureNo: number; moduleCode: string; moduleName?: string; runId: string | null;
  state: "queued" | "running" | "waiting_login" | "waiting_quota" | "stopped" | "degraded" | "done" | "error";
  done: number; total: number;
  stages: { key: "read" | "build" | "verify" | "quick" | "link" | "deep"; state: "pending" | "running" | "done" | "degraded" | "skipped" }[];
  notBefore: string | null; itemsLive: number; commitRev: number; message: string | null;
  /** Its build run's tokens (an upload's topics share one run, so they show the same sums). */
  tokens: TeamRunTokens;
  /** What he studies of its upload once the upload stored its coverage (its build run's
   *  `TeamRunView.studied`): set only by the queue view
   *  (`concept-queue-queries.ts › fetchQueueStatus`), never on `ConceptDayView.building`. */
  studied?: TeamStudiedView;
}
/** GET /api/concepts/queue. */
export interface QueueStatusView { lectures: LectureBuildView[]; pendingGrades: number; ungraded: number; background: { queued: number; parked: number; waiting: { reason: "quota" | "long_park" | "credits"; until: string | null } | null } }
/** POST /api/concepts/queue: exactly one target — a run, a lecture's build, or (`scope`, with
 *  "stop" only) the background or grading part of his queue; answered with QueueControlResponse. */
export interface QueueControlRequest { action: "stop" | "resume" | "retry"; runId?: string; lectureId?: string; scope?: "background" | "grading" }
/** The full queue after a control, and the lectures its stop removed (an upload stopped before any
 *  of its facts was verified leaves nothing behind, book §4.7); empty after resume and retry. */
export interface QueueControlResponse extends QueueStatusView { removed: string[] }

/** One module card of the library. */
export interface ConceptModuleSummary {
  moduleCode: string; moduleName: string; semester: number; subjectMain: string;
  lectureCount: number;
  /** One readiness row per Teil exam: the day view's (`ConceptDayView.exams`). [2026-12-01] The server's summary sends
   *  none (an empty list, the key kept for a tab still running the older client); the desk fills them from the deck it
   *  holds (`library-sync.ts › withDayExams`). */
  exams: ExamReadinessRow[];
  profile: "confirmed" | "default" | "missing"; openProposals: number; dormant: boolean;
  predecessor: { moduleCode: string; semester: number; activeFacts: number } | null; backfillable: number;
  /** „Nachhol-Plan: fertig bis {date}“. */
  backfill: { pending: number; until: string | null } | null;
  /** [P14] The module's unmerged cardKind "Procedure" concepts an Übungsblatt can map its tasks onto; set only
   *  when > 0, and then the card offers „Übungsblatt hinzufügen“. */
  procedures?: number;
  /** [owner, 2026-11-01] „Nur T1“ is on for the module (`concept-t1-only.ts`): only its cores, T1 rows and the focus rows of his
   *  Kontrollfragen or seminar are planned. Set only when on; the card then shows the „Nur T1“ chip and its switch reads on. */
  t1Only?: true;
  /** [owner, 2026-11-11] „Nur Kontrollfragen“ is on for the module (`concept-t1-only.ts`): in a lecture with an active
   *  Kontrollfragen file only what the file puts in front is planned. Set only when on (chip, switch). */
  focusOnly?: true;
  /** [owner, 2026-11-11] „Nur Folien-Hinweise“ is on: each lecture's own Lernziele and Prüffragen act as its Kontrollfragen. */
  goalsOnly?: true;
  /** [owner, 2026-11-24] „Modul pausieren“ is on: nothing of the module is planned. Set only when on (chip „Pausiert“, switch). */
  paused?: true;
  /** [owner, 2026-11-28] „Aufholen“ is on (`concept-t1-only.ts › catchUpOn`): the night parks nothing of the module. Set only
   *  when on (chip „Aufholen“, switch). */
  catchUp?: true;
  /** [owner, 2026-12-29] „Klausur-Sprint“ is on (`concept-t1-only.ts › sprintOn`), with its phase. Set only when on (chip
   *  „Sprint“, switch and its line). */
  sprint?: SprintState;
  /** [owner, 2026-11-28] The module's units the night parked before he ever answered them, less what another switch of
   *  the module rests (`concept-catch-up.ts › parkedCounts`): what switching „Aufholen“ on brings into his days. Set only
   *  when > 0. */
  parked?: number;
  /** [owner, 2026-11-24] The module is past (`concept-past.ts`): only its Kern concepts are planned ("kern"), with a module
   *  he still studies building on it its T1 facts too ("t1"). Set only then (the chip „Vergangen · nur Kern“). */
  past?: "kern" | "t1";
}
/** One lecture (a topic of an upload) in the module card's list. */
export interface ConceptLectureSummary {
  id: string; uploadId: string; semester: number; subjectMain: string; moduleCode: string; lectureNo: number; title: string;
  status: "building" | "ready"; createdAt: string; hasSource: boolean; generation: "ladder" | "team";
  counts: { kern: number; concepts: number; facts: number; sets: number; figuresOpen: number };
  build: LectureBuildView | null;
  /** The newest failed import (Nachbauen) of its upload, as known user text only
   *  (`concept-team-policy.ts › taskErrorText`, SEC-03: never the stored error); `retry` false where
   *  another try cannot help (a file that needs its PDF, a refusal, a permanent task error); null when none failed. */
  rebuildError?: { text: string; retry: boolean } | null;
  /** [P13 review COR-05] A ladder lecture whose upload a Nachbauen would start (`concept-backfill.ts › startBackfill`'s
   *  rules: no import run, no topic with a build run, an archived original); false: „Fakten fehlen“ offers no rebuild. */
  rebuildable?: boolean;
}

/** A module card's sections („Prüfung & Profil“, „Zusammenhänge“, „Vorlesungen“) and a lecture detail's
 *  segments („Überblick · Konzepte · Fakten · Abbildungen“): where a day tap or the exam strip lands. */
export type ModuleSection = "exam" | "graph" | "lectures";
export type LectureSegment = "overview" | "concepts" | "facts" | "figures";

/** A memory unit's state (fact, set, core, procedure). */
export interface MemoryStateView { state: "new" | "learning" | "secure" | "lapsed" | "dormant"; nextDue: string | null; recallNow: number | null; lastReviewed: string | null; lapses: number }
/** A concept's depth dial; `waiting` = the first deep item waits for room (deep_start). */
export interface DepthStateView { current: 0 | 1 | 2 | 3 | 4; target: 0 | 3 | 4; passes: number; need: 1 | 2; frozen: boolean; waiting: boolean; route: string | null }
export interface FacetView { key: string; lines: { text: string; pages: number[]; factIds: string[] }[] }
/** A concept's typed card with its history, memory and depth. */
export interface ConceptDetailView {
  id: string; name: string; kind: CardKind; isKern: boolean; muted: boolean; dueToday: boolean;
  /** Its card is not built yet (`buildState` pending or unbuilt): „Karte noch nicht gebaut“, no tap
   *  (the tracking route answers 409 „state“). */
  building?: boolean;
  facets: FacetView[];
  partners: { conceptId: string; name: string; moduleCode: string; moduleName?: string; lectureNo: number; feature: string }[];
  revisions: { rev: number; at: string; reason: "build" | "repair" | "merge" | "appeal" | "fix" | "backfill"; lectureNo: number | null; newFacts: number; conflict: { was: string; now: string; wasLecture: number; nowLecture: number } | null }[];
  cardRev: number; memory: MemoryStateView | null; depth: DepthStateView | null;
  /** Untyped legacy concepts. */
  legacyCard: ConceptCard | null;
}
export interface FactView { id: string; conceptId: string; text: string; tier: 1 | 2 | 3; source: SourceRef; verified: "verified" | "unverified" | "figure_pending"; muted: boolean; dueToday: boolean; memory: MemoryStateView }
export interface FactSetView { id: string; conceptId: string; name: string; ordered: boolean; tier: 1 | 2 | 3; members: { text: string; source: SourceRef }[]; muted: boolean; dueToday: boolean; memory: MemoryStateView }
/** One of the lecturer's own goals as the lecture view shows it: an objective or a check question (verbatim), its page,
 *  and the concepts that serve it — none: no unit of the slides takes it up. */
export interface LecturerGoalView { key: string; kind: "objective" | "question"; text: string; page: number; sourceId: string | null; concepts: string[] }
/** GET /api/concepts/lectures/[id] (lazy detail). */
export interface LectureDetailView {
  id: string;
  /** The upload's first source: where the argument's pages point (a hint carries its own). */
  sourceId?: string | null;
  /** Empirical lectures run phenomenon → application; non-empirical ones question → conclusion. */
  argument: { step: "phenomenon" | "theory" | "study" | "method" | "application" | "question" | "position" | "argument" | "objection" | "conclusion"; text: string; pages: number[] }[];
  /** „Klausurhinweise“: the located quotes as the lecture stores them. */
  examHints: { quote: string; page: number; sourceId: string | null }[];
  /** „Lernziele des Dozenten“: the objectives and check questions his slides print, verbatim, objectives first, each with
   *  the concepts that serve it (`concept-goals.ts › goalViewsOf`; never an answer). Empty when the slides state none. */
  goals?: LecturerGoalView[];
  coverage: { verifiedFacts: number; droppedFacts: number; textlessPages: number; contentPages: number; coveredPages: number; figurePages: number };
  /** What he studies of it (its build run's `concept-team-studied.ts › studiedViews`); null before the
   *  upload stored its coverage. */
  studied?: TeamStudiedView | null;
  concepts: ConceptDetailView[]; facts: FactView[]; sets: FactSetView[];
  /** Facts awaiting his „Stimmt“: figure facts, and (`anchorKind` "image") facts read from a picture. */
  figures: { factId: string; page: number; text: string; confirmed: boolean | null; anchorKind?: "figure" | "image" }[];
  /** Its upload's number conflicts still open, a lone side included. */
  conflicts?: ConflictTapView[];
}

export interface NodeRef { conceptId: string; name: string; moduleCode: string; lectureNo: number }
export interface EdgeView {
  id: string; type: EdgeType; from: NodeRef; to: NodeRef; note: string; basis: "source" | "reasoning"; source: SourceRef | null;
  /** [P15] "merging": an accepted SAME_AS/EXTENDS whose merge has not applied yet; "proposed": a reasoning EXPLAINS/EVIDENCE edge he has not confirmed */
  state?: "merging" | "proposed";
}
/** A SAME_AS/EXTENDS proposal waiting for his tap; `id` = the edge id; `a` = the target (the older
 *  end), `b` = the source. */
export interface MergeProposalView {
  id: string; kind: "same_as" | "extends"; a: NodeRef; b: NodeRef; note: string; newFacts: number; conflicts: { was: string; now: string }[];
  /** [P15] why it cannot be merged yet: "build" — an end is not typed and settled (a never-rebuilt ladder card, a unit or lecture still building); "merge" — an end is in another merge. Absent = offerable. „Getrennt lassen“ works either way. */
  waiting?: "build" | "merge";
}
export interface ModuleGraphView { moduleCode: string; edges: EdgeView[]; proposals: MergeProposalView[] }
/** POST /api/concepts/graph (P15); GET ?module=<code> and every POST answer ModuleGraphView. */
export type GraphRequest = { action: "merge" | "separate"; proposalId: string } | { action: "remove_edge"; edgeId: string };

/** How often he was right at each confidence (quick items: „geraten“ vs „nicht als geraten
 *  markiert“, never „sicher“). */
export interface CalibrationView {
  window: "7d" | "28d";
  modules: { moduleCode: string; moduleName: string; levels: { confidence: Confidence; n: number; right: number }[];
             guessedQuick: { n: number; right: number }; unflaggedQuick: { n: number; right: number };
             sureWrongThisWeek: number; trend: { weekStart: string; sureRate: number | null }[] }[];
  forecasts: { moduleCode: string; kind: "mock" | "paper"; date: string; predicted: number; actual: number | null }[];
}
/** GET /api/concepts/profiles. */
export interface ProfilesData {
  profiles: ModuleProfile[];
  /** The Exam rows the Teil selects offer. */
  exams: { id: string; semester: number; subjectMain: string; label: string; date: string }[];
  /** [2026-12-01] Always empty (the key kept for a tab still running the older client): the readiness rows are the day
   *  view's and reach the panel on its module (`ConceptModuleSummary.exams`). */
  readiness: ExamReadinessRow[];
  calibration: { d7: CalibrationView; d28: CalibrationView }; mocks: MockView[];
}
/** POST /api/concepts/profiles (→ ProfilesData): `save` stores the form's profile after validation
 *  (`confirm` confirms it as well), `confirm` confirms a stored one, `paper_mock` records an
 *  Altklausur he wrote on paper (`teil` 0 whole module, 1, 2; `date` ISO yyyy-mm-dd; `predicted` and
 *  `actual` in percent). */
export type ProfilesRequest = { action: "save"; profile: unknown; confirm?: boolean } | { action: "confirm"; id: string }
  | { action: "paper_mock"; moduleCode: string; teil: 0 | 1 | 2; date: string; predicted: number; actual: number };
/** POST /api/concepts/tracking. `image_ok` / `image_wrong`: his first-use tap on a fact read from a
 *  picture (decision (b), target "fact"; `concept-image-facts.ts › applyImageTracking`), the
 *  figure tap's twin. `conflict_keep` (target "fact"): the side of a number conflict he keeps
 *  (`study-views.ts › ConflictTapView`); its direct conflict partners retire. */
export type TrackingRequest = { target: "concept" | "fact" | "set"; id: string;
  action: "plan" | "unplan" | "mute" | "unmute" | "figure_ok" | "figure_wrong" | "image_ok" | "image_wrong" | "conflict_keep" };
/** The tracking route's 200: `capBlocked` = the upload's Kern cap when a plan was refused (nothing written). */
export interface TrackingResponse { ok: true; capBlocked?: number }
/** POST /api/concepts/budget. */
export type BudgetRequest = BudgetPatch;
/** POST /api/concepts/backfill (P11, Nachbauen): a ladder lecture's upload, every upload of a module code, one module
 *  card's uploads — its (semester, subject), P13 review COR-05 / DS2-03 —, or all of his. */
export type BackfillRequest = { lectureId: string } | { moduleCode: string } | { semester: number; subjectMain: string } | { all: true };
/** The Nachbauen runs it started, oldest exam first: every topic lecture of each upload started; an
 *  upload already rebuilt or rebuilding is not started again. */
export interface BackfillResponse { enqueued: number; lectureIds: string[] }
