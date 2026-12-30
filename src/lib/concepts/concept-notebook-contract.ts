// Konzept-Lernen × NotebookLM, the client's half (owner, 2026-10-28; docs/concepts-notebooklm.md): what
// `GET /api/concepts/notebooks` answers and what its POST takes — the Bibliothek's port (one notebook per lecture, titled
// like it) and the videos (one notebook per concept — a team upload's Kern concepts, a lecture's on his press, or one he
// picks — its Video Overview explaining only that concept). No React, no DOM, no fetch, no database, no value import: the Bibliothek's hook reads it
// (`src/hooks/useConceptNotebooks.ts`). The rows and their arming: `concept-notebook-store.ts`; the network work:
// `src/lib/quiz/concept-nlm-sweep.ts`.

/** "lecture": the Bibliothek's port of one lecture; "video": one T1 concept's explainer video; "brief_video" /
 *  "brief_audio" ([owner, 2026-11-29]): a lecture's short brief, the way into it before its first questions. */
export type NotebookKind = "lecture" | "video" | "brief_video" | "brief_audio";
/** A lecture brief is a short video or a short audio (his choice per press). */
export type BriefFormat = "video" | "audio";
export const BRIEF_FORMATS: readonly BriefFormat[] = ["video", "audio"];
/** The row kinds of a brief … */
export const BRIEF_KINDS: string[] = ["brief_video", "brief_audio"];
/** … and every kind whose notebook ends in ONE generated file the app stores and plays (a concept's video, a brief): they
 *  share the account's one-at-a-time spacing, its quota stop and the file download. */
export const MEDIA_KINDS: string[] = ["video", ...BRIEF_KINDS];
export const briefKindOf = (format: BriefFormat): "brief_video" | "brief_audio" => (format === "audio" ? "brief_audio" : "brief_video");
/** The format of a brief row's kind; null for a lecture notebook or a concept's video. */
export const briefFormatOf = (kind: string): BriefFormat | null => (kind === "brief_video" ? "video" : kind === "brief_audio" ? "audio" : null);
/** pending (queued, or deferred until `deferredUntil`) → rendering (a video being generated) → ready | error; pending →
 *  cancelled by „Warteschlange abbrechen“ before it started (no sweep claims it; „nochmal“ or a re-port queues it again). */
export type NotebookStatus = "pending" | "rendering" | "ready" | "error" | "cancelled";

/** One ConceptNotebook row as the Bibliothek sees it (never leaseUntil/step/taskId, never the file's storage URL). */
export interface ConceptNotebookView {
  id: string;
  kind: NotebookKind;
  lectureId: string;
  /** The T1 concept of a video; null for kind "lecture". */
  conceptId: string | null;
  title: string;
  status: NotebookStatus;
  /** notebookUrl once the notebook exists (also while rendering). */
  url: string | null;
  /** User-facing text, already in the user's language. */
  error: string | null;
  /** ISO: a pending row waiting for quota/sign-in/retry. */
  deferredUntil: string | null;
  /** A pending row whose kickoff runs now (a sweep holds its lease): „Warteschlange abbrechen“ leaves it to finish. */
  started?: boolean;
  /** A pending brief whose direction the team still writes (one model call): NotebookLM has not been asked yet. */
  designing?: boolean;
  /** A ready video (or brief) whose file is in the app's storage: the card plays it in place (`videoSrcOf`). */
  watch?: boolean;
  /** A ready video whose file is not stored yet: "asked" while it is fetched (his „Video ansehen“, or the sweep's turn
   *  now), "failed" after a try that did not work (the player offers „Nochmal versuchen“); absent: not tried yet. */
  fetch?: "asked" | "failed";
  sourceCount: number;
  updatedAt: string;
}

/** `GET /api/concepts/notebooks`. */
export interface ConceptNotebooksResponse {
  /** lectureId → its kind "lecture" row. */
  lectures: Record<string, ConceptNotebookView>;
  /** conceptId → its kind "video" row. */
  videos: Record<string, ConceptNotebookView>;
  /** Lecture ids where „Kern-Videos erstellen“ would arm at least one video now: his ready lectures without a video of
   *  their own that have a Kern concept, not merged away, whose name no other lecture's video in the module holds. The
   *  button shows only for these. */
  makeVideos: string[];
  /** lectureId → its briefs by format ([owner, 2026-11-29]); absent while he has none. */
  briefs?: Record<string, LectureBriefs>;
  /** NOTEBOOK_POLL_FAST_MS while a lecture notebook's kickoff is due or under way (a pending kind "lecture" row not
   *  deferred); else NOTEBOOK_POLL_MS while any row is pending or rendering, or while one of his upload runs is open or
   *  closed less than 2 × NOTEBOOK_POLL_MS ago (its Kern videos are armed at the close, after the upload's stream ended);
   *  else null. */
  pollMs: number | null;
}

/** One lecture's briefs: at most one per format. */
export type LectureBriefs = Partial<Record<BriefFormat, ConceptNotebookView>>;

/** `POST /api/concepts/notebooks`. */
export type ConceptNotebookAction =
  /** A lecture row sends one id, a module card all of its lecture ids (≤ 60). */
  | { action: "lectures"; lectureIds: string[] }
  /** Arm the Kern videos of one lecture (one without videos: the switch was off, or it is from before this feature). */
  | { action: "videos"; lectureId: string }
  /** „Video erstellen“ on a concept's card: one video of this concept, whatever its tier (owner 2026-11-25). */
  | { action: "video"; conceptId: string }
  /** „Brief erstellen“ on a lecture ([owner, 2026-11-29]): one short brief of it in this format — the team writes its
   *  direction (one model call), then NotebookLM makes it. */
  | { action: "brief"; lectureId: string; format: BriefFormat }
  /** An error or cancelled row → pending again. */
  | { action: "retry"; id: string }
  /** „Warteschlange abbrechen“ on a module card (its lecture ids, ≤ 60): every row of them not started yet → cancelled. */
  | { action: "cancel"; lectureIds: string[] }
  /** „Abgebrochene neu starten“ on a module card: every cancelled row of these lectures → pending again. */
  | { action: "resume"; lectureIds: string[] }
  /** „Video ansehen“ on a ready video whose file is not in the app yet: fetch it now, first in line (202; its file there
   *  already: 409 `up_to_date`; no such ready video of his: 404 `not_found`). */
  | { action: "watch"; id: string };

/** Why nothing was armed: everything there already, still being made, a lecture without Kern concepts, no such row, no
 *  NotebookLM service to send to here (neither his own wrapper nor the operator's: nothing is queued), or — a brief — a
 *  lecture with no overview stored to direct it from. */
export type NotebookArmReason = "up_to_date" | "in_progress" | "no_kern" | "not_found" | "no_service" | "no_overview";
/** 202 `{armed}` when armed > 0; 409 `{armed: 0, reason}` (also `no_service`, for every action; a retry of no error row:
 *  404 `not_found`). */
export interface ConceptNotebookActionResult { armed: number; reason?: NotebookArmReason }
/** 200 `{cancelled}` for a cancel: how many rows stopped (0 when none waited; a kickoff under way is left to finish). */
export interface ConceptNotebookCancelResult { cancelled: number }

/** The Bibliothek re-reads its notebooks this often while a row is pending or rendering or an upload is about to arm videos. */
export const NOTEBOOK_POLL_MS = 60_000;
/** …and this often while a lecture notebook's kickoff is due or runs: it is ready seconds after the press, not a minute
 *  later (a video's kickoff ends in a render of minutes: the slow poll). */
export const NOTEBOOK_POLL_FAST_MS = 10_000;

/** Where a stored video (or brief, also an audio one) plays from (`ConceptNotebookView.watch`):
 *  `GET /api/concepts/notebooks/video?id=<row id>`, his session only; it answers the file in byte ranges. */
export const videoSrcOf = (id: string): string => `/api/concepts/notebooks/video?id=${encodeURIComponent(id)}`;

/** The player key of a lecture's brief (`VideoPlayerHost.open`, `toggle`, `takePlay`): a concept's video is keyed by its
 *  concept id, a brief by its row. */
export const briefPlayerKey = (id: string): string => `brief:${id}`;

/** The Bibliothek's video player as the cards receive it (`src/hooks/useConceptNotebooks.ts`): `open` the concept whose
 *  video shows in its card (one at a time; a lecture's brief by `briefPlayerKey`), `toggle` its „Video ansehen“ (opening a video whose file is not in the app
 *  yet also asks for it), `fetchAgain` its „Nochmal versuchen“, `takePlay` true exactly once for the press that opened it
 *  — that player starts at once; a card mounted again later, or a file that arrived after the press, waits for his play. */
export interface VideoPlayerHost {
  open: string | null;
  toggle: (conceptId: string) => void;
  fetchAgain: (id: string) => void;
  takePlay: (conceptId: string) => boolean;
}
