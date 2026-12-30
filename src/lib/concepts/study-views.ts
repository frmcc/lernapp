/**
 * The study-side views of the Konzept-Lernen team engine (docs/concepts-team.md): what the
 * desk's day view, a Runde, an attempt and its result look like on the wire, and the client's
 * poll intervals and answer limits. The /api/concepts/* routes of engine "team" return these
 * shapes; the Runde and the day view render them.
 *
 * Pure: types and constants only. A view never carries an item's key, `expected`, element
 * facts or text before the unit is due; a recorded attempt's view may show the key, the
 * anchor and the element meanings.
 */
import type { CardKind } from "@/lib/concepts/concept-facts";
import type { ConceptImageRef } from "@/lib/concepts/concept-image-contract";
import type { ItemFamily, IntegrationForm, Depth, DepthForm, Confidence, GradedBy } from "@/lib/concepts/concept-item-contract";
import type { ExamFormat } from "@/lib/concepts/concept-profile";
import type { LectureBuildView } from "@/lib/concepts/library-views";

/** How an item is answered: one line, one sentence, a list, a choice, a true/false verdict
 *  with a reason, numeric fields, a procedure sheet, a chain step. */
export type AnswerMode = "line" | "sentence" | "lines" | "choice" | "verdict" | "numeric" | "sheet" | "chain";
/** The day's three minute lanes: facts (breadth), deep items, exam format and calculation. */
export type Lane = "breadth" | "depth" | "format";
/** Where a module stands against its next exam E (k = E − today): term > 21, runup 11–21,
 *  window 8–10, freeze 2–7, eve 1, examDay 0; dormant after its last exam. */
export type ExamPhase = "term" | "runup" | "window" | "freeze" | "eve" | "examDay" | "dormant";

export const POLL_DAY_MS = 60_000;
export const POLL_PENDING_MS = 4_000;
export const POLL_PENDING_SLOW_MS = 12_000;
export const POLL_QUEUE_MS = 5_000;
export const POLL_QUEUE_IDLE_MS = 30_000;
/** Pending grades and appeals outside a Runde (its summary after the end, the day view): polled
 *  this often while the page is visible. */
export const POLL_RESULTS_MS = 5_000;
/** The Runde's poll slows to POLL_PENDING_SLOW_MS after this long without a change. */
export const POLL_PENDING_SLOW_AFTER_MS = 180_000;
/** The queue's poll idles to POLL_QUEUE_IDLE_MS after this long without a change. */
export const POLL_QUEUE_IDLE_AFTER_MS = 120_000;
/** A pro-graded send („Abgegeben — wird bewertet“) moves on to the next item after this long; every
 *  reveal waits for „Weiter“ ([owner, 2026-10-23]: it shows the PDF). */
export const SENT_ADVANCE_MS = 600;
/** Attempt ids one GET /api/concepts/attempts may ask for (more answer 400). */
export const POLL_IDS_MAX = 40;
/** Images per attempt, and their total base64 characters. */
export const MAX_ATTEMPT_IMAGES = 6;
export const MAX_ATTEMPT_IMAGE_CHARS = 2_500_000;
/** Where something stands in his material: the lecture (upload topic), the archived file and
 *  page, the verbatim anchor; `anchorKind` "image" = an anchor read from a picture on the slide
 *  (the transcriber's, decision (b)), labelled „aus Bild gelesen“. `moduleName`: the line names the
 *  module by it where the code is derived (`concept-labels.ts › moduleTag`, VIS11-1). `sheet`: a
 *  calculation's Musterlösung quote (its number key's anchor, its interpretation or self-explanation,
 *  D6): labelled „Musterlösung S. n“, no link — a sheet has no lecture. */
export interface SourceRef {
  lectureId: string; lectureNo: number; lectureTitle: string; moduleCode: string; moduleName?: string; sourceId: string | null; page: number | null; anchor: string | null;
  anchorKind: "text" | "figure" | "image"; sheet?: true;
}

/** The first-use tap of a fact read from a picture (decision (b), `concept-image-facts.ts ›
 *  imageChecksOf`): which fact the served item rests on and its page — never its words, so the
 *  item's key stays hidden. „Stimmt“ / „Stimmt nicht“ go out as the tracking actions
 *  `image_ok` / `image_wrong` (`library-views.ts › TrackingRequest`). */
export interface ImageCheckView { factId: string; page: number }

/** One item as the Runde serves it. Headers are code-decided and never leak the key. */
export interface RundeItemView {
  /** ConceptItem id (legacy questions arrive as their twins). */
  id: string;
  /** A twin of a ladder question (P11): that ConceptQuestion's id. The Runde keeps his draft under
   *  `src/lib/concepts/concept-contract.ts › conceptDraftKey(legacyQuestionId)`, the ladder desk's
   *  key. Absent on every other item. */
  legacyQuestionId?: string;
  /** labelKey: "relearn" for legacy relearn twins. */
  family: ItemFamily; integrationForm: IntegrationForm | null; labelKey: string | null;
  /** A deep item's form: its label names it before its depth (`concept-labels.ts › familyLabelOf`,
   *  VIS11-2). Absent on every other item, and on a twin whose ladder question named no operation
   *  (its form is a default then: `concept-item-views.ts › labelFormOf`). */
  depthForm?: DepthForm;
  answerMode: AnswerMode; gradedBy: "code" | "flash" | "pro";
  /** mock none; quick guess_flag; sheet/chain three. */
  confidenceMode: "none" | "guess_flag" | "three";
  moduleCode: string; moduleName: string;
  /** "VL 5", or "VL 5 · <title>" when the title holds no key token. */
  headerLecture: string;
  /** The name the header and the deep card show: the concept's where the header rule allows it
   *  (K-U7); a twin keeps the title its ladder card showed — the concept's, else its lecture's, never
   *  „· Stufe n“ (VIS11-3); null: the family label. */
  headerConcept: string | null;
  depth: Depth | null; kind: CardKind | null;
  text: string;
  /** 3 or 4 options. */
  options?: { key: "A" | "B" | "C" | "D" | "E"; text: string }[];
  statement?: string;
  /** Members are asked by label only. */
  set?: { ordered: boolean; showSize: boolean; size: number };
  chain?: { stepCount: number; step: { key: string; prompt: string } };
  /** A procedure stage (book §5.3.1, §6.4). A field's `step` [P14]: the 1-based index of the blank step whose
   *  printed result it asks; null or absent for a FINAL key (a full item). `interpretation` [P14]: code's
   *  prompt line on a faded or full item whose Musterlösung states an interpretation; his line goes out as
   *  `AttemptRequest.reason`. */
  procedure?: { stage: "worked" | "faded" | "full"; steps: { id: string; text: string; shown: string | null; blank: boolean }[];
                fields: { key: string; label: string; unit: string | null; step?: number | null }[]; table: string[][] | null; selfExplain: string | null;
                interpretation?: string | null };
  rubricHeadings?: string[] | null;
  /** A RETRY renders its parent result first. */
  retryOf?: { attemptId: string; result: DeepGradeView } | null;
  intake: boolean; criterion: { need: number; have: number } | null;
  examFormat: boolean; refresh: boolean; estSeconds: number;
  /** Only on the first serve of an item resting on a fact read from a picture he has not
   *  confirmed yet (study Runden; never in a mock). */
  imageCheck?: ImageCheckView;
}

/** A recorded quick or procedure answer after „Prüfen“, „Weiß ich nicht“ or „Erst ansehen“ (D6, [owner,
 *  2026-10-23]): its verdict and what his material says — nothing a model wrote, nothing code rendered
 *  from the key. Only after the attempt is recorded. */
export interface VerdictView {
  /** The grade (the AI's for a typed answer, code's for a tap); "dont_know" = none to say yet: pending,
   *  ungraded, „Weiß ich nicht“, „Erst ansehen“. */
  result: "correct" | "partial" | "wrong" | "dont_know";
  /** A statement's key: is the statement true — the answer to its question („Die Aussage stimmt.“). */
  statementTruth?: boolean | null;
  /** A ticked case's key (`case_choice`): the right option as its button read — the concept's name, code's, no model text. */
  rightOption?: string;
  /** The facts the item is bound to as the slides print them, key fact first, then its elements' facts or
   *  its list members in order, deduped by anchor and page; a calculation's Musterlösung quotes (`sheet`). */
  sources: SourceRef[];
  /** „Ich meinte das“ is offered (a keyed miss code reads as a slip). */
  overridable: boolean;
  /** Ready Merkbild for this concept, revealed alongside slide citations after answering. */
  image?: ConceptImageRef;
}

/** A pro grader's result on a deep item (D6): its verdict and the slides' words — `mastery` only orders
 *  the summary's two weakest (never shown), `cardRev` and `pages` name what an appeal is checked against. */
export interface DeepGradeView {
  mastery: number; verdict: "pass" | "fail";
  /** The element facts' anchors, core first, deduped by anchor and page. */
  sources: SourceRef[];
  audit: "none" | "pending" | "confirmed" | "disputed";
  /** The card revision it was graded against; null for an item without a concept (an integration item: no card, VIS15-5). */
  cardRev: number | null; pages: number[];
  /** Ready Merkbild for this concept, revealed alongside slide citations after grading. */
  image?: ConceptImageRef;
}
/** An appeal and its ruling (D6): the verdict words come from the answer's own grade, `source` is the
 *  result's own quote on the page the ruling rests on — never the appeal model's — or the fact a card
 *  patch corrected; no model note. */
export interface AppealView { state: "pending" | "kept" | "raised" | "lowered" | "error"; source: SourceRef | null; cardPatched: boolean }

/** One recorded answer and whatever grading has landed for it. */
export interface AttemptView {
  id: string; itemId: string; rundeId: string | null;
  /** ungraded = stored, never counts; sealed = a mock answer before submit. */
  state: "graded" | "pending" | "ungraded" | "void" | "sealed";
  /** state ungraded → one tap „Nicht bewertet — erneut bewerten“. */
  regradable: boolean;
  gradedBy: GradedBy; confidence: Confidence | null; guessed: boolean; dontKnow: boolean;
  countsAs: "correct" | "weak" | "miss" | "void" | "pending" | "none";
  verdict: VerdictView | null;
  /** A micro grade landed: was it right (the item's „Kommt nochmal (Bewertung eingegangen)“ chip). */
  micro: { ok: boolean } | null;
  deep: DeepGradeView | null;
  appeal: AppealView | null; appealAllowed: boolean;
  retry: { itemId: string; text: string } | null;
  /** why_wrong. */
  followUp: { itemId: string; text: string } | null;
  /** The next chain step and the reference of the one just answered (its facts' anchors; "" when it cites none). */
  next: { stepId: string; text: string; reference: string } | null;
  confidentError: "no" | "checking" | "confirmed" | "refuted";
  queuePos: number | null;
  /** concept only once graded; the module's name, a deep item's depth and form name it as its item
   *  is named (`concept-labels.ts › resultHeadOf`, VIS11-1/2; the form as `RundeItemView.depthForm`). */
  label: { moduleCode: string; moduleName?: string; family: ItemFamily; concept: string | null; depth?: Depth | null; depthForm?: DepthForm | null };
  gradedAt: string | null; seen: boolean;
}

/** POST /api/concepts/runde/[id] (an answer). Confidence comes from his taps only. */
export interface AttemptRequest {
  itemId: string; clientAttemptId: string; stepId?: string;
  text?: string; members?: string[]; choice?: string; verdict?: boolean; reason?: string;
  fields?: Record<string, string>;
  /** ≤ MAX_ATTEMPT_IMAGES, PNG/JPEG/WebP, ≤ MAX_ATTEMPT_IMAGE_CHARS in total. */
  sketches?: { label: string; image: string }[];
  confidence: Confidence | null; guessed: boolean; dontKnow: boolean;
  /** Calibration and minute estimates only, never confidence. */
  answerMs: number;
}
export interface AttemptResponse { attempt: AttemptView; queue: string[]; appended: RundeItemView[] }
/** POST /api/concepts/attempts/[id] (a tap on a recorded answer): `queue` is the open Runde's as
 *  he sees it that the tap moved, `rundeId` that Runde (both null when none is open: a „seen“ from
 *  the day view's results); `appended` went into it (a RETRY). */
export interface TapResponse { attempt: AttemptView; queue: string[] | null; appended: RundeItemView[]; rundeId: string | null }
/** POST /api/concepts/items/[id] {action:"report"}: the item is never served again; `queue` is
 *  his open Runde's after it left, null when no Runde is open. */
export interface ReportResponse { voided: true; queue: string[] | null }

export interface RundeSummaryView {
  minutes: number; firstTry: number; total: number; relearned: number; deepGraded: number; deepPending: number; ungraded: number;
  /** Its integration items („Verknüpfungsfragen“, VIS15-1) graded / in work — never counted as deep; only when either is > 0. */
  integrationGraded?: number; integrationPending?: number;
  sure: { n: number; right: number };
  next: { key: string; moduleCode: string; moduleName: string; estMin: number } | null;
}
export interface MockResultView { provisional: boolean; openPending: number; score: number | null; predicted: number; byFormat: { format: ExamFormat; pct: number | null }[]; weak: { conceptId: string; name: string }[] }

/** GET /api/concepts/runde/[id]: a study round (~11 min, one module) or a mock sitting. */
export interface RundeView {
  id: string; key: string; mode: "study" | "mock"; moduleCode: string; moduleName: string;
  serverNow: string; startedAt: string; endsAt: string | null; predicted: number | null;
  items: RundeItemView[]; queue: string[]; attempts: AttemptView[]; pending: number;
  /** The only Abo lane is busy with background work. */
  gradingDelayed: boolean;
  summary: RundeSummaryView | null; mockResult: MockResultView | null;
  /** [2026-11-29] The lectures this open study Runde starts (their first questions, none answered yet) that have a short
   *  NotebookLM brief made and stored: the screen shows a lecture's brief before the first of its questions it serves, and
   *  he may skip it. Set only when there is one (`concept-day-overview.ts › rundeIntros`); no switch. */
  intros?: RundeIntroView[];
}
/** [owner, 2026-11-29: „wenn ich Runde starten drücke … das Video … ich es aber auch skippen kann“; the overview text „is good
 *  for the backend but not for visible“] A new lecture's short NotebookLM brief before its first question: the lecture, its
 *  first questions in this Runde (`itemIds`, the Runde's order) and the brief — made and stored in the app (a
 *  ConceptNotebook row id, played from `concept-notebook-contract.ts › videoSrcOf`; a video or an audio). */
export interface RundeIntroView { lectureId: string; title: string; itemIds: string[]; brief: { id: string; format: "video" | "audio" } }

/** One planned Runde of the day view. */
export interface RundeSummary {
  key: string; rundeId: string | null; moduleCode: string; moduleName: string; semester: number; subjectMain: string; estMin: number;
  counts: { quick: number; deep: number; set: number; closed: number; procedure: number; retry: number; integration: number; relearn: number };
  state: "planned" | "active" | "done"; progress: { done: number; total: number; firstTry: number } | null;
  examWindow: boolean; examFormat: boolean;
  /** The lectures its items come from (their titles, most items first): the row's headline, the module above it. */
  topics?: string[];
  /** Started today (done or active): its place in the order today's Runden were started, so its number in its module's
   *  card never changes ([owner, 2026-10-24], `ConceptDayRunden.tsx › rundenByModule`). */
  started?: number;
}
/** What the planner left out today (listed with minutes, never silently). `sweeps` = recognition
 *  sweeps of sweep-only units in E−21…E−11, worded „Klausur-Wiederholungen“ / "exam reviews"
 *  (never „Wiederholungen (T2)“); `exam_window` = window refreshes in E−10…E−2. A mock on its
 *  day is never dropped. */
export type DroppedWhat = "reviews_t1" | "reviews_t2" | "intake" | "deep_repeat" | "deep_start" | "integration" | "exam_window" | "no_item" | "sweeps";
export interface MockView { id: string; moduleCode: string; subjectMain: string; semester: number; teil: 0 | 1 | 2; examId: string; day: string | null; status: "planned" | "proposed" | "ready" | "running" | "submitted" | "graded" | "skipped"; durationMin: number; predictedScore: number | null; score: number | null; pinned: boolean }
/** POST /api/concepts/mock: `start` opens the mock's sitting with his forecast (`predicted`, an
 *  integer 0–100; any day, O22) → `RundeView`; `move` puts it on another day (`day` ISO yyyy-mm-dd)
 *  and `accept` takes a proposed one → `MockView`. */
export type MockRequest = { action: "start"; mockId: string; predicted: number } | { action: "move"; mockId: string; day: string } | { action: "accept"; mockId: string };

/** One upcoming Klausur (per module × Teil) with its readiness forecast. */
export interface ExamReadinessRow {
  moduleCode: string; moduleName: string; semester: number; subjectMain: string; teil: 0 | 1 | 2; examId: string;
  label: string; date: string; daysUntil: number; phase: ExamPhase;
  readiness: number | null; reviewsSoFar: number;
  /** `concept-rounds.ts › projectModuleRecall` under his calibration (`› calibrationFactor`):
   *  `estimate` labels it „Schätzung“ until the module has enough graded spaced reviews. `units`: how
   *  many units each mean averages — a class without one reads 1, so the day's line projects the T1
   *  facts, sets and procedures, else the Kern cores (an adopted ladder module before its Nachbauen),
   *  else nothing (VIS11-4). */
  projection: { high: number; t2: number; core: number; targetHigh: number; belowTarget: number; factor: number; estimate: boolean;
    units: { high: number; t2: number; core: number } } | null;
  coverage: { t1Secure: number; t1Total: number; kernAtTarget: number; kernTotal: number; figurePagesOpen: number };
  profile: "confirmed" | "default" | "missing";
  mock: { state: "none" | "planned" | "proposed" | "open" | "done"; day: string | null; availableToday: boolean; predicted: number | null; actual: number | null; rundeId: string | null; mockId: string | null };
  windowUnplaced: number; dormant: boolean;
  /** Sweep-only units of this exam that were not swept in E−21 … E−1 and have no sweep day left in
   *  [today, E−11]: the count behind „Klausur-Wiederholungen nicht geschafft“ (P13's copy). The server
   *  always sets it (P12). */
  sweepsMissed?: number;
}
/** A fact waiting for his „Stimmt“ on the day's tap line (its lecture's „Abbildungen“ lists it too).
 *  `anchorKind` absent = "figure": a figure fact (figure_pending), `text` its words; "image" = a fact read
 *  from a picture (`SourceRef.anchorKind` "image") that he answered an item on without confirming it — its
 *  `text` is always "", so the item's key stays hidden. `lectureId` = the lecture whose detail lists the
 *  fact (its unit's); `lectureNo` and `page` name the slide — the fact's own lecture
 *  (`ConceptFact.lectureId`, which a merge keeps). */
export interface FigureTapView { factId: string; lectureId: string; lectureNo: number; moduleCode: string; page: number; text: string; anchorKind?: "figure" | "image" }
/** A merge proposal waiting for his „Zusammenführen“ / „Getrennt lassen“ (P15; `proposalId` = the
 *  SAME_AS/EXTENDS edge id): `a` = the target (the older end), `lectureA` its „VL n“; `b` = the source,
 *  `lectureB` its „VL m“. */
export interface MergeTapView {
  proposalId: string; a: string; b: string; lectureA: number; lectureB: number; moduleCode: string;
  /** [P15] the target's (older end's) module key `semester|subjectMain`; the server always sets it */
  moduleKey?: string;
  /** [P15] the target module's name (its subjectMain) */
  moduleName?: string;
}
/** A cross-page number conflict waiting for his choice („Welche Angabe gilt?“): one per group of
 *  `concept-fact-conflicts.ts › conflictGroups`. `id` = the group's first id; `sides` = its open facts —
 *  conflicted, or a side he chose that has not settled (`› claimedSide`) — in (lectureNo, page) order,
 *  each with its page and verbatim anchor; `lectureId`, `lectureNo` and `subject` are the first side's.
 *  On the group and on every side, `lectureId` = the lecture whose detail lists the fact (its unit's);
 *  `lectureNo` and `page` name the slide — the fact's own lecture (`ConceptFact.lectureId`, which a
 *  merge keeps), its id as `slideLectureId` only where it is not the unit's (a fact a merge moved in:
 *  a detail names that side's „VL n“, VIS15-4). The day lists groups with ≥ 2 sides, the library also
 *  a lone side. His choice goes out as the tracking action `conflict_keep` on the side he keeps. */
export interface ConflictTapView {
  id: string; moduleCode: string; moduleName?: string; lectureId: string; lectureNo: number; subject: string;
  sides: { factId: string; lectureId: string; slideLectureId?: string; lectureNo: number; sourceId: string | null; page: number; anchor: string }[];
}
/** What a tap line of the day view is about. */
export type DayTapKind = "figure" | "image" | "kern" | "conflict" | "merge";
/** "open": `id` is a lecture id (its detail opens); "open" on a "merge" line: `id` is the module key
 *  (`semester|subjectMain`) whose „Zusammenhänge“ opens, "" the library itself. "keep": `id` is the fact id of the conflict
 *  side he keeps (`library-views.ts › TrackingRequest` `conflict_keep`). "merge" / "separate": `id` is
 *  a merge proposal's edge id (his „Zusammenführen“ / „Getrennt lassen“). */
export type DayTapAction = "open" | "keep" | "merge" | "separate";

/** The desk's day view under engine "team" (ConceptDeckData.day). */
export interface ConceptDayView {
  day: string; budgetMin: number; plannedMin: number; doneMin: number; overBudgetMin: number;
  studyDay: boolean; offReason: "weekday" | "exam" | "sick" | "off" | null;
  weekdays: number[]; kernCap: number;
  /** His calendar's periods (`concept-calendar.ts › StudyPeriod`): xmas, exams, examprep and any of his
   *  own; `label` = the stored German name. Optional for the fixtures; the server always sets it from P13. */
  periods?: { id: string; label: string; from: string; to: string; weekdayMinutes: number[] }[];
  lanes: Record<Lane, { budget: number; used: number }>;
  runden: RundeSummary[];
  mix: { moduleCode: string; moduleName: string; plannedMin: number; doneMin: number; lanes: Record<Lane, number> }[];
  dropped: { moduleCode: string; moduleName: string; what: DroppedWhat; count: number; minutes: number }[];
  /** Chronic debt demoted to pre-exam sweeps, per lecture and tier (a demoted T1 fact still counts
   *  as T1 overdue at the exam; orchestrator erratum 7). `moduleName` (here and in `intake.debt`):
   *  the line names its module by it, also where no other row of the day does (VIS11-1). */
  sweepOnly: { moduleCode: string; moduleName?: string; lectureNo: number; tier: "T1" | "T2"; count: number }[];
  /** Of those, the units demoted in the last 7 days (the row's last write while its sweep is not
   *  placed yet): the footer „Nichts davon verfällt …“ shows only while both are 0. */
  demotedRecent: { t1: number; t2: number };
  intake: { newToday: number; cap: number; debt: { moduleCode: string; moduleName?: string; count: number }[] };
  exams: ExamReadinessRow[]; mock: MockView | null; upcomingMocks: MockView[];
  proposals: { id: string; label: string; from: string; to: string | null; minutesDelta: number; projection: string | null }[];
  /** Taps waiting for him (figures — picture facts too —, Kern and conflicts from P13; merges from P15:
   *  the ≤ 3 oldest offerable proposals; empty before). `conflicts` is optional for the fixtures; the
   *  server always sets it from P13. */
  taps: { figures: FigureTapView[]; merges: MergeTapView[]; kern: { lectureId: string; lectureNo: number; lectureTitle: string; moduleCode: string; names: string[] }[];
    conflicts?: ConflictTapView[];
    /** [P15] offerable merge proposals beyond the day's ≤ 3 merge lines; absent = 0 */
    mergesMore?: number;
    /** [P15 review SPEC-01] the module key (`semester|subjectMain`) „+{k} weitere“ opens: the one those proposals share,
     *  across modules the library's first of them (`concept-graph-view.ts › mergeTapViews`); absent → the library itself */
    mergesMoreKey?: string };
  /** „Im Bau“: the lectures still being built (`concept-team-runs.ts › buildingLectureIds`, oldest
   *  first), each as its build run shows it. */
  building: LectureBuildView[];
  /** `pendingGrades` counts what `pendingIds` lists without its appeals and cap; `results` = the
   *  newest (≤ 20) graded deep results of his last 7 days he has not opened. */
  pendingGrades: number; ungradedCount: number; results: AttemptView[]; calibration7d: { n: number; right: number } | null;
  /** His practice answers waiting for a grade (a chain step still waiting for its chain's last step,
   *  without a grade task, excepted) or for an appeal's ruling, newest submitted first, at most
   *  POLL_IDS_MAX: what the pending poll outside a Runde asks GET /api/concepts/attempts for. */
  pendingIds: string[];
  /** His practice answers left ungraded (stored, never counted), same order and cap: „{k} nicht
   *  bewertet — erneut bewerten“ regrades each. */
  ungradedIds: string[];
  /** His lectures under engine team: lane "team", or a ladder lecture with an adopted concept
   *  (P11). The empty day tells „no lecture yet“ from „nothing due“. */
  lectureCount: number;
  /** [owner, 2026-11-24] The names of his paused modules that have a lecture (`concept-t1-only.ts › pausedOn`), sorted: the
   *  day plans nothing of them, and „Heute nicht eingeplant“ says so in one line. Set only when there is one. */
  paused?: string[];
  /** [owner, 2026-12-29] His modules on „Klausur-Sprint“ (`concept-project-scope.ts`), the soonest exam first: a running one is
   *  no part of the Runden above, its own day is read by GET /api/concepts/sprints; a waiting one is planned nowhere yet. Set
   *  only when there is one. */
  sprints?: SprintRow[];
  /** [owner, 2026-11-28] The team lead's open notes to him, the newest first (`concept-lead-notes.ts › studentNotes`). With
   *  the day, not by a read of their own: a note that lands after the Runden pushes them down under his thumb. Set only when
   *  there is one. */
  notes?: LeadNoteView[];
  /** [2026-11-29] „Kurzstart“ is on (`AppConfig.conceptShortStart`): set only while on. The Runden above are then split
   *  with a short first one until any Runde was started today (`concept-rounds.ts › groupIntoRounds`). */
  shortStart?: true;
}

/** [owner, 2026-12-29] The phase of a module on „Klausur-Sprint“ (docs/concepts-sprint.md): `waits` until `startIso`, `runs`
 *  (up to the exam, or without a date from now on), `none` — paused beside it, or every exam of it behind him. */
export interface SprintState { phase: "waits" | "runs" | "none"; examIso: string | null; startIso: string | null; daysLeft: number | null }
export interface SprintRow extends SprintState { key: string; semester: number; subjectMain: string }
/** One running sprint's own day (GET /api/concepts/sprints): the open Runden he left, else the next one (none: nothing left
 *  today), what he did today, how many slots still wait for their question, how much of the load-bearing material (Kern cores
 *  and T1) he has begun, how many Kern concepts he can apply, and about how many new points a day reach all of it in time. */
export interface SprintDayView {
  key: string; runden: RundeSummary[]; doneRunden: number; doneMin: number; writing: number;
  points: { begun: number; total: number }; kern: { explained: number; contrasted: number; applied: number; total: number }; newPerDay: number | null;
}
export interface SprintsResponse { sprints: SprintDayView[] }

/** [2026-11-29] His personal switches on the Heute desk (`src/lib/concepts/concept-desk-switches.ts`). */
export type DeskSwitchName = "shortStart";

/** [owner, 2026-11-28] One note of the team lead as the Heute desk shows it (docs/concepts-lead.md;
 *  `concept-lead-notes.ts › studentNotes`): its topic slug, the message, the numbers it rests on („Warum?“) and the study
 *  day it was written (ISO). */
export interface LeadNoteView { id: string; topic: string; text: string; why: string; day: string }
