"use client";
// concepts · useConceptNotebooks: NotebookLM in the team library — notebooks, Kern videos, a picked video, their states

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import {
  NOTEBOOK_POLL_FAST_MS, briefPlayerKey, type BriefFormat, type ConceptNotebookAction, type ConceptNotebookActionResult, type ConceptNotebookCancelResult,
  type ConceptNotebookView, type ConceptNotebooksResponse, type LectureBriefs, type NotebookArmReason, type VideoPlayerHost,
} from "@/lib/concepts/concept-notebook-contract";
import type { LectureBuildView } from "@/lib/concepts/library-views";
import { requestTimeout } from "@/lib/concepts/runde-sync";
import type { BgTask } from "@/lib/jobs/bg-tasks";

export interface UseConceptNotebooksParams {
  /** Granted, engine "team" and the NotebookLM grant (`useConceptDesk.ts`); false keeps the hook inert: no request, no timer. */
  active: boolean;
  activeTab: string;
  /** A finished upload reads the notebooks anew (a run that closed inside its stream armed its Kern videos by then). */
  bgTasks: BgTask[];
  /** The desk's live builds (`useConceptDesk.ts › deskBuilds`, null off the team engine). A lecture leaving them had its run
   *  closed, and `concept-team-runs.ts › settleRun` arms its Kern videos only after that: it is read anew now and SETTLE_MS later. */
  deskBuilds: readonly LectureBuildView[] | null;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

const NOTEBOOKS_URL = "/api/concepts/notebooks";
const NO_BUSY: ReadonlySet<string> = new Set();
const NO_IDS: ReadonlySet<string> = new Set();
const NO_BRIEFS: Readonly<Record<string, LectureBriefs>> = {};
/** A server `pollMs` below its fastest cadence is read as that (a broken answer never spins the poll). */
const MIN_POLL_MS = NOTEBOOK_POLL_FAST_MS;
/** settleRun closes a run before it arms the run's Kern videos: a read sent sooner after its build left may not see them yet. */
const SETTLE_MS = 5_000;
/** While no read has answered (the first one still out, or lost) or a press's read anew failed: read again at least this often on the library. */
const FIRST_READ_RETRY_MS = 15_000;

/** A request's answer: the status (0 = no reply) and the JSON body, if any. */
type Reply = { status: number; body: unknown };

/** One request, never thrown: a lost one answers status 0. Every one gives up after `runde-sync.ts › requestTimeout`. */
async function send(init?: RequestInit): Promise<Reply> {
  try {
    const res = await fetch(NOTEBOOKS_URL, { ...init, signal: requestTimeout(globalThis.AbortSignal) });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch (err) {
    console.error("NotebookLM request failed:", err);
    return { status: 0, body: null };
  }
}

const isResponse = (b: unknown): b is ConceptNotebooksResponse =>
  !!b && typeof b === "object" && typeof (b as ConceptNotebooksResponse).lectures === "object" && typeof (b as ConceptNotebooksResponse).videos === "object";

/** A read as shown: its maps and poll, and `makeVideos` as a set less the lectures whose run may not have armed its videos yet. */
type Shown = Omit<ConceptNotebooksResponse, "makeVideos"> & { canMake: ReadonlySet<string> };

/** What a 202 says: how many notebooks or videos are on their way. */
function armedText(action: ConceptNotebookAction["action"], n: number, de: boolean): string {
  if (action === "retry") return de ? "NotebookLM: neuer Versuch läuft" : "NotebookLM: trying again";
  if (action === "resume") return de ? `NotebookLM: ${n} wieder in der Warteschlange` : `NotebookLM: ${n} queued again`;
  if (action === "videos") {
    return de ? `${n} Kern-${n === 1 ? "Video wird" : "Videos werden"} erstellt` : `${n} Kern ${n === 1 ? "video is" : "videos are"} being created`;
  }
  if (action === "video") return de ? "Video kommt in die Warteschlange" : "The video is queued";
  if (action === "brief") return de ? "Brief wird erstellt: erst die Regie, dann NotebookLM" : "The brief is being made: its direction first, then NotebookLM";
  return de ? `NotebookLM: ${n} ${n === 1 ? "Notebook wird" : "Notebooks werden"} erstellt` : `NotebookLM: ${n} ${n === 1 ? "notebook is" : "notebooks are"} being created`;
}

/** What a cancel's 200 says: how many stopped, or that nothing waited any more (a kickoff under way finishes). */
const cancelledText = (n: number, de: boolean): string => n > 0
  ? (de ? `NotebookLM: ${n} abgebrochen` : `NotebookLM: ${n} cancelled`)
  : (de ? "NotebookLM: nichts mehr in der Warteschlange" : "NotebookLM: nothing left in the queue");

/** Why nothing was armed (a 409's or 404's `reason`), in his words: [DE, EN, an error toast?] — „schon da“ / „wird schon
 *  erstellt“ are success toasts as the codebase's other „already“ toasts; nothing there to make, or no NotebookLM, a refusal.
 *  `up_to_date` of a lecture's videos says so in its own words (`VIDEOS_THERE`). */
const REASONS: Readonly<Record<NotebookArmReason, readonly [string, string, boolean]>> = {
  up_to_date: ["Schon in NotebookLM", "Already in NotebookLM", false],
  in_progress: ["Wird schon erstellt", "Already being created", false],
  no_kern: ["Diese Vorlesung hat keine Kern-Konzepte", "This lecture has no Kern concepts", true],
  not_found: ["Nicht gefunden", "Not found", true],
  no_service: ["NotebookLM ist hier nicht eingerichtet", "NotebookLM is not set up here", true],
  no_overview: ["Zu dieser Vorlesung ist kein Überblick gespeichert", "No overview is stored for this lecture", true],
};
const VIDEOS_THERE = ["Videos sind schon da", "The videos are already there"] as const;
const BRIEF_THERE = ["Der Brief ist schon da", "The brief is already there"] as const;
const isReason = (r: unknown): r is NotebookArmReason => typeof r === "string" && Object.prototype.hasOwnProperty.call(REASONS, r);

/**
 * Called only by useConceptDesk.ts (hooks rule 2). The team library's NotebookLM half (GET/POST /api/concepts/notebooks):
 * the lecture notebooks by lecture id, the videos by concept id, `canMake` the lectures whose „Kern-Videos erstellen“ would arm
 * one (the server's `makeVideos`, less a lecture still building or whose build left under SETTLE_MS before the read went out).
 * Read from a 0-ms timer whenever the library tab is entered, as an upload finishes there and as a lecture leaves the desk's
 * builds (once more SETTLE_MS later: its run's arming lands after the close), then again every `pollMs` the server names while
 * a row is pending or rendering or an upload is about to arm — only while the page is visible and the library is the tab (a
 * hidden page only reschedules); a read that names another `pollMs` restarts the wait from there (a 60-s wait already set is
 * cut to the 10 s a kickoff asks for). Until a first read answered, and after a press whose read anew failed until a read sent
 * after it is in, every FIRST_READ_RETRY_MS there at most. The newest read wins (a sequence). The controls: `portLectures` (a lecture row sends its id, a module card the ids of its lectures not yet in
 * NotebookLM), `makeVideos` (a lecture's Kern videos), `makeVideo` (one concept's: „Video erstellen“), `makeBrief` (a lecture's short brief, video or audio: „Brief erstellen“; `briefs` by lecture), `retry` (a row in error or cancelled), `cancel` and `resume` (a module
 * card's „Warteschlange abbrechen“: its rows not started yet; „Abgebrochene neu starten“). Each is busy under its key until answered (a
 * second press is dropped); a 202 says what is coming and reads anew, a refusal says why (`reason`), anything else that it
 * failed. `player`: the one stored video open in its card („Video ansehen“, `VideoPlayerHost`; no request: the `<video>` loads
 * `concept-notebook-contract.ts › videoSrcOf` itself). Null while inactive (no request, no timer) and until the first read
 * answered: no control shows a state not read.
 */
export function useConceptNotebooks({ active, activeTab, bgTasks, deskBuilds, addToast, language }: UseConceptNotebooksParams) {
  const de = language !== "english"; // German unless the account is English
  const [data, setData] = useState<Shown | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(NO_BUSY);
  const busyRef = useRef<ReadonlySet<string>>(NO_BUSY);
  const sentRef = useRef(0);
  const appliedRef = useRef(0);
  // Set: a press's read anew failed, so the screen may still show the state before the press — a read sent after this seq heals it.
  const staleRef = useRef<number | null>(null);
  const [stale, setStale] = useState(false);
  // Live mirrors for the poll and the controls (hooks rule 5: read when they run, never a captured value).
  const activeRef = useRef(active);
  const tabRef = useRef(activeTab);
  useEffect(() => {
    activeRef.current = active;
    tabRef.current = activeTab;
  }, [active, activeTab]);
  // The builds as of the last effect and when a lecture left them (its run closed): `load` holds those back from `canMake`.
  const buildsRef = useRef<ReadonlySet<string>>(NO_IDS);
  const leftRef = useRef(new Map<string, number>());

  /** GET the notebooks; an answer older than the one shown is dropped. A failed read keeps what is shown (quiet). True when
   *  this read's answer is the one shown now. */
  const load = useCallback(async (): Promise<boolean> => {
    if (!activeRef.current) return false;
    const seq = ++sentRef.current;
    const at = Date.now();
    const held = new Set([...buildsRef.current, ...[...leftRef.current].filter(([, t]) => at - t < SETTLE_MS).map(([id]) => id)]);
    const r = await send();
    if (r.status !== 200 || !isResponse(r.body) || seq < appliedRef.current) return false;
    appliedRef.current = seq;
    if (staleRef.current !== null && seq > staleRef.current) {
      staleRef.current = null;
      setStale(false);
    }
    const { makeVideos, ...rest } = r.body;
    setData({ ...rest, canMake: new Set((Array.isArray(makeVideos) ? makeVideos : []).filter((id) => !held.has(id))) });
    return true;
  }, []);

  // Entering the library, the hook turning active there, an upload finishing there, a lecture leaving the builds: one read from
  // a timer (a mount StrictMode undoes at once sends none), and after a leave one more once its run's arming is written. Keyed
  // on the SET of done upload ids and of building lectures, not on bgTasks or the builds (a live run patches them every step).
  const onLibrary = active && activeTab === "library";
  const doneUploads = bgTasks.filter((t) => t.kind === "upload" && t.status === "done").map((t) => t.id).join(",");
  const buildIds = [...new Set((deskBuilds ?? []).map((b) => b.lectureId))].sort().join(",");
  useEffect(() => {
    const now = Date.now(), ids: ReadonlySet<string> = new Set(buildIds ? buildIds.split(",") : []);
    for (const [id, t] of leftRef.current) if (now - t >= SETTLE_MS || ids.has(id)) leftRef.current.delete(id);
    for (const id of buildsRef.current) if (!ids.has(id)) leftRef.current.set(id, now);
    buildsRef.current = ids;
    if (!onLibrary) return;
    const settle = Math.max(0, ...[...leftRef.current.values()].map((t) => t + SETTLE_MS - now));
    const reads = [0, ...(settle > 0 ? [settle] : [])].map((ms) => window.setTimeout(() => { void load(); }, ms));
    return () => reads.forEach((t) => window.clearTimeout(t));
  }, [onLibrary, doneUploads, buildIds, load]);

  // The poll: while the server names a `pollMs` (a row pending or rendering), read again after it; on the library while nothing
  // has been read or a press's read anew failed (`stale`), every FIRST_READ_RETRY_MS at most (a lost read heals). Keyed on the
  // value: a read that changes it restarts the wait from its commit (a tick still awaiting its read then schedules nothing);
  // an unchanged one leaves the tick's own timer, which already waits that long.
  const served = typeof data?.pollMs === "number" ? Math.max(MIN_POLL_MS, data.pollMs) : null;
  const pollMs = !active ? null : (data === null || stale) && onLibrary ? Math.min(served ?? FIRST_READ_RETRY_MS, FIRST_READ_RETRY_MS) : served;
  useEffect(() => {
    if (pollMs === null) return;
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible" && tabRef.current === "library") await load();
      if (!stopped) timer = window.setTimeout(() => { void tick(); }, pollMs);
    };
    timer = window.setTimeout(() => { void tick(); }, pollMs);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [pollMs, load]);

  /** POST one action under `key` (dropped while that key is busy); then the toast and a read anew — busy until that read is in,
   *  so the control goes from its spinner straight to the row's new state. A read anew that fails (and no later one is in)
   *  marks the screen stale: the poll reads again until a read sent after the press is in. */
  const post = useCallback(async (action: ConceptNotebookAction, key: string) => {
    if (!activeRef.current || busyRef.current.has(key)) return;
    busyRef.current = new Set([...busyRef.current, key]);
    setBusy(busyRef.current);
    const r = await send({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
    const body = (r.body ?? null) as (Partial<ConceptNotebookActionResult & ConceptNotebookCancelResult> & { error?: unknown }) | null;
    if (r.status === 200 && action.action === "cancel" && typeof body?.cancelled === "number") {
      addToast("success", cancelledText(body.cancelled, de));
    } else if (action.action === "watch" && (r.status === 202 || (r.status === 409 && body?.reason === "up_to_date"))) {
      // quiet: the player shows the fetch („wird geholt…“) and then the video itself
    } else if (r.status === 202) {
      addToast("success", armedText(action.action, typeof body?.armed === "number" && body.armed > 0 ? body.armed : 1, de));
    } else if ((r.status === 409 || r.status === 404) && isReason(body?.reason)) {
      const [deText, enText, refused] = body.reason === "up_to_date" && (action.action === "videos" || action.action === "video") ? [...VIDEOS_THERE, false]
        : body.reason === "up_to_date" && action.action === "brief" ? [...BRIEF_THERE, false] : REASONS[body.reason];
      addToast(refused ? "error" : "success", de ? deText : enText);
    } else if (r.status === 403 && body?.error === "notebooklm") {
      addToast("error", de ? "NotebookLM ist für dein Konto aus." : "NotebookLM is off for your account.");
    } else {
      addToast("error", de ? "NotebookLM: ging nicht — versuch es nochmal." : "NotebookLM: that did not work — try again.");
    }
    const after = sentRef.current; // a read sent from here on sees what the press did
    if (!(await load()) && activeRef.current && appliedRef.current <= after) {
      staleRef.current = after;
      setStale(true);
    }
    busyRef.current = new Set([...busyRef.current].filter((k) => k !== key));
    setBusy(busyRef.current);
  }, [addToast, de, load]);

  const portLectures = useCallback((ids: string[], busyKey: string) => {
    const lectureIds = [...new Set(ids)].slice(0, 60);
    if (lectureIds.length) void post({ action: "lectures", lectureIds }, busyKey);
  }, [post]);
  const makeVideos = useCallback((lectureId: string) => { void post({ action: "videos", lectureId }, `videos:${lectureId}`); }, [post]);
  const makeVideo = useCallback((conceptId: string) => { void post({ action: "video", conceptId }, `video:${conceptId}`); }, [post]);
  const makeBrief = useCallback((lectureId: string, format: BriefFormat) => { void post({ action: "brief", lectureId, format }, `brief:${lectureId}:${format}`); }, [post]);
  const retry = useCallback((id: string) => { void post({ action: "retry", id }, `retry:${id}`); }, [post]);
  const cancel = useCallback((ids: string[], busyKey: string) => {
    const lectureIds = [...new Set(ids)].slice(0, 60);
    if (lectureIds.length) void post({ action: "cancel", lectureIds }, busyKey);
  }, [post]);
  const resume = useCallback((ids: string[], busyKey: string) => {
    const lectureIds = [...new Set(ids)].slice(0, 60);
    if (lectureIds.length) void post({ action: "resume", lectureIds }, busyKey);
  }, [post]);

  // The player: which concept's stored video is open (one at a time), and a one-shot „play now“ for the press that opened
  // it. The refs mirror the state for the handlers (hooks rule 5); `takePlay` is read by the player's mount effect only.
  const [watching, setWatching] = useState<string | null>(null);
  const videosRef = useRef<ConceptNotebooksResponse["videos"]>({});
  useEffect(() => {
    // every playable row by its player key: a concept's video by concept id, a lecture's brief by `briefPlayerKey`
    const all: Record<string, ConceptNotebookView> = { ...(data?.videos ?? {}) };
    for (const formats of Object.values(data?.briefs ?? {})) for (const v of Object.values(formats)) if (v) all[briefPlayerKey(v.id)] = v;
    videosRef.current = all;
  }, [data]);
  const watchingRef = useRef<string | null>(null);
  const playRef = useRef<string | null>(null);
  const fetchAgain = useCallback((id: string) => { void post({ action: "watch", id }, `fetch:${id}`); }, [post]);
  const toggle = useCallback((conceptId: string) => {
    const next = watchingRef.current === conceptId ? null : conceptId;
    watchingRef.current = next;
    playRef.current = next;
    setWatching(next);
    // a ready video whose file is not in the app yet is asked for now (never a link out to NotebookLM)
    const v = next ? videosRef.current[next] : undefined;
    if (v && v.status === "ready" && !v.watch && v.fetch !== "asked") fetchAgain(v.id);
  }, [fetchAgain]);
  const takePlay = useCallback((conceptId: string) => {
    if (playRef.current !== conceptId) return false;
    playRef.current = null;
    return true;
  }, []);
  const player: VideoPlayerHost = useMemo(() => ({ open: watching, toggle, fetchAgain, takePlay }), [watching, toggle, fetchAgain, takePlay]);

  if (!active || data === null) return null;
  return {
    lectures: data.lectures, videos: data.videos, briefs: data.briefs ?? NO_BRIEFS, canMake: data.canMake, busy, portLectures, makeVideos, makeVideo, makeBrief,
    retry, cancel, resume, player,
  };
}

export type UseConceptNotebooksResult = ReturnType<typeof useConceptNotebooks>;
/** The hook's controls as the library's views receive them (never null there: absent while inactive or not read yet). */
export type ConceptNotebooksHost = NonNullable<UseConceptNotebooksResult>;
