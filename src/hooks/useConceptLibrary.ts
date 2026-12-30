"use client";
// concepts · useConceptLibrary: the v2 library — ladder lectures or team modules with lazy lecture detail, tracking taps, veil, profiles, armed delete

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { useConceptProfiles } from "@/hooks/useConceptProfiles";
import { useLibraryFold } from "@/hooks/useLibraryFold";
import type { BgTask } from "@/lib/jobs/bg-tasks";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";
import type {
  ConceptEngine, ConceptLectureView, ConceptLibraryData, ConceptLibraryResponse, ConceptTeamLibraryData,
} from "@/lib/concepts/concept-contract";
import type {
  BackfillRequest, BackfillResponse, LectureBuildView, LectureDetailView, LectureSegment, ModuleSection, TrackingRequest, TrackingResponse,
} from "@/lib/concepts/library-views";
import {
  DEFAULT_SECTIONS, answeredFigure, countsChange, focusedModuleKey, sectionOpen, settledFor, shownDetails, trackedDetail, withAnswered,
  type AnsweredFigure, type LibraryFocus, type PendingTap,
} from "@/lib/concepts/library-sync";
import { requestTimeout } from "@/lib/concepts/runde-sync";

// useLayoutEffect on the client (the live mirrors are current before the next event), useEffect
// during the SSR pass (silences React's server warning). (PP-1, hooks rule 9)
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseConceptLibraryParams {
  conceptsGranted: boolean;
  activeTab: string;
  bgTasks: BgTask[];
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  /** useConceptDesk's live deck refetch (assigned in its effect after fetchDeck; null without the grant):
   *  the day view follows a tap, a rebuild, a team delete. */
  reloadDeckRef: RefObject<(() => Promise<void>) | null>;
  setShowCreditsModal: Dispatch<SetStateAction<{ isOpen: boolean; mode: "out" | "buy" }>>;
  refreshBalance: () => void;
}

type Details = Readonly<Record<string, LectureDetailView>>;
const without = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
};
const withId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => (set.has(id) ? set : new Set(set).add(id));
const dropKey = <T,>(rec: Readonly<Record<string, T>>, id: string): Readonly<Record<string, T>> => {
  if (!(id in rec)) return rec;
  const next = { ...rec };
  delete next[id];
  return next;
};
const LADDER_DESK: { engine: ConceptEngine; builds: readonly LectureBuildView[] | null } = { engine: "ladder", builds: null };
const JSON_POST = { method: "POST", headers: { "Content-Type": "application/json" } } as const;

/** Called only by useConceptDesk.ts (hooks rule 2). Inert while !conceptsGranted:
 *  every effect below returns before touching the network or the DOM.
 *
 *  Engine "ladder" (absent `engine`): today's library — `data`, its expand state, the armed delete.
 *  Engine "team" (book §6.7, §6.8, D72): `team` (module cards, lecture summaries; `data` null), each
 *  lecture's detail read lazily (`toggleTeamLecture`, GET /api/concepts/lectures/[id]) and re-read when
 *  the desk's builds move (`syncDesk`, called from one useConceptDesk effect), sections („Vorlesungen“
 *  open) and segments, a focus a day tap or the exam strip sets for that visit (a lecture's module once
 *  the summary names it), the veil's reveals for this session, tracking taps (POST /api/concepts/tracking: shown at
 *  once, `library-sync.ts › trackedDetail`, a figure's answer kept for the session, `› withAnswered`; no reply or a 5xx takes the tap back with „Nicht
 *  gespeichert — nochmal versuchen“, a refusal takes it back and re-reads the detail and the deck quietly; sent
 *  while the library's summary or the desk's deck is the team's, so a picture tap in a Runde goes
 *  without a library visit), „Nachbauen“ (POST /api/concepts/backfill; 402 opens the credits modal),
 *  the profiles (useConceptProfiles) and a two-step delete of a team lecture. Team requests give up
 *  after `runde-sync.ts › requestTimeout`; no team control sends while neither engine is "team". */
export function useConceptLibrary({ conceptsGranted, activeTab, bgTasks, addToast, language, reloadDeckRef, setShowCreditsModal, refreshBalance }: UseConceptLibraryParams) {
  const de = language !== "english"; // the team's copy: German unless English (the ladder's toasts keep "german")
  const [data, setData] = useState<ConceptLibraryData | null>(null);
  /** Engine "team": the module cards and lecture summaries (`data` is null then). */
  const [team, setTeam] = useState<ConceptTeamLibraryData | null>(null);
  const [loading, setLoading] = useState(false);
  const { openModules, toggleModule, openModule, expandedLectures, toggleLecture, expandedConcepts, toggleConcept, collapseAll } = useLibraryFold();
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const hasFetchedRef = useRef(false);

  // ---- Engine "team" state
  const [serverDetails, setServerDetails] = useState<Details>({});
  const [pending, setPending] = useState<readonly PendingTap[]>([]);
  /** Figures he answered this session: they stay in „Abbildungen“ with his answer (VIS13-1). */
  const [answered, setAnswered] = useState<readonly AnsweredFigure[]>([]);
  const [loadingDetails, setLoadingDetails] = useState<ReadonlySet<string>>(() => new Set());
  const [openLectures, setOpenLectures] = useState<ReadonlySet<string>>(() => new Set());
  const [segments, setSegments] = useState<Readonly<Record<string, LectureSegment>>>({});
  /** Each module card's open sections by `library-sync.ts › moduleKeyOf` (absent: DEFAULT_SECTIONS). */
  const [sections, setSections] = useState<Readonly<Record<string, readonly ModuleSection[]>>>({});
  const [focus, setFocus] = useState<LibraryFocus | null>(null);
  /** Concepts, facts and sets due today he chose to see anyway („Trotzdem zeigen“), this session. */
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  /** The desk's engine and its live builds (`syncDesk`); the rows' badges read `builds`. */
  const [desk, setDesk] = useState(LADDER_DESK);
  /** A refused „Einplanen“: the concept → the upload's Kern cap (nothing written). */
  const [capBlocked, setCapBlocked] = useState<Readonly<Record<string, number>>>({});
  const details = useMemo(() => withAnswered(shownDetails(serverDetails, pending), answered), [serverDetails, pending, answered]);

  // Live mirrors for the async paths and the stable controls.
  const grantedRef = useRef(conceptsGranted);
  const dataRef = useRef(data);
  const teamRef = useRef(team);
  const detailsRef = useRef(details);
  useIsoLayoutEffect(() => {
    grantedRef.current = conceptsGranted;
    dataRef.current = data;
    teamRef.current = team;
    detailsRef.current = details;
  }, [conceptsGranted, data, team, details]);
  /** The open lectures as written last (`writeOpen`): two taps before a render both count. */
  const openRef = useRef(openLectures);
  const deskEngineRef = useRef<ConceptEngine>("ladder");
  const buildsRef = useRef<readonly LectureBuildView[] | null>(null);
  /** A day tap's lecture whose module the summary has yet to name. */
  const pendingFocusRef = useRef<LibraryFocus | null>(null);
  const summarySeqRef = useRef(0);
  const trackSeqRef = useRef(0);
  /** Lecture GETs, numbered: the newest sent and the newest applied per lecture (an older reply never wins). */
  const getSeqRef = useRef(0);
  const sentRef = useRef(new Map<string, number>());
  const appliedRef = useRef(new Map<string, number>());

  /** Team sends: granted, and the library's summary or the desk's deck is the team's. */
  const allowed = useCallback((): boolean => grantedRef.current && (teamRef.current !== null || deskEngineRef.current === "team"), []);
  const writeOpen = useCallback((change: (prev: ReadonlySet<string>) => ReadonlySet<string>) => {
    const next = change(openRef.current);
    if (next === openRef.current) return;
    openRef.current = next;
    setOpenLectures(next);
  }, []);

  /** A landing's section opens, its card unfolded (useLibraryFold). */
  const openSection = useCallback((moduleKey: string, section: ModuleSection) => {
    openModule(moduleKey);
    setSections((prev) => (sectionOpen(prev, moduleKey, section) ? prev : { ...prev, [moduleKey]: [...(prev[moduleKey] ?? DEFAULT_SECTIONS), section] }));
  }, [openModule]);
  /** A day tap's lecture, once the summary is in: its module's „Vorlesungen“ opens (or it is gone). */
  const focusIn = useCallback((summary: ConceptTeamLibraryData) => {
    const f = pendingFocusRef.current;
    if (!f) return;
    pendingFocusRef.current = null;
    const key = focusedModuleKey(f, summary);
    if (key) openSection(key, "lectures");
  }, [openSection]);

  const fetchLibrary = useCallback(async () => {
    if (!conceptsGranted) return;
    const seq = ++summarySeqRef.current;
    setLoading(true);
    try {
      const res = await fetch("/api/concepts/library");
      if (!res.ok) throw new Error(`Server returned status ${res.status}`);
      const json = (await res.json()) as ConceptLibraryResponse;
      if (json.engine === "team") {
        if (seq !== summarySeqRef.current) return; // a newer read is on its way
        setTeam(json);
        setData(null);
        focusIn(json);
      } else {
        setData(json);
        setTeam(null);
      }
    } catch (err) {
      console.error("Failed to load the concept library:", err);
      // Not loaded after all: the next entry into the tab tries again instead of
      // leaving the library blank until a reload.
      hasFetchedRef.current = false;
      addToast("error", language === "german" ? "Konzept-Bibliothek konnte nicht geladen werden." : "Failed to load the concept library.");
    } finally {
      setLoading(false);
    }
  }, [conceptsGranted, addToast, language, focusIn]);

  // Lazy: the first GET fires the moment the grant is on and the library tab
  // is entered for the first time — never on mount for an account that never
  // opens the tab.
  useEffect(() => {
    if (!conceptsGranted || activeTab !== "library" || hasFetchedRef.current) return;
    hasFetchedRef.current = true;
    void fetchLibrary();
  }, [conceptsGranted, activeTab, fetchLibrary]);

  // A new lecture, or a finished grading run (Stufe, dates, history), must never stay
  // missing from an already-loaded library: key the refetch on the SET of done upload
  // and done batch task ids, not on bgTasks itself (which also changes on every
  // progress patch of a live run). v1 grade tasks never carry a batchId.
  const doneRunIds = bgTasks.filter((t) => t.status === "done" && (t.kind === "upload" || !!t.batchId)).map((t) => t.id).join(",");
  useEffect(() => {
    if (!conceptsGranted || !hasFetchedRef.current || !doneRunIds) return;
    void fetchLibrary();
  }, [conceptsGranted, doneRunIds, fetchLibrary]);

  // "Klassische Bibliothek" resets on the next fresh entry into the tab, so a
  // later visit shows the concept library again by default. A focus (a day tap, the
  // exam strip) is one visit's: leaving the tab drops it, so the next visit's cards
  // mount unfocused and scroll nowhere (P13 review SPEC-01). [owner, 2026-11-18] Leaving
  // also folds it all: the cards, their sections and every row (a landing unfolds its own).
  const prevTabRef = useRef(activeTab);
  useEffect(() => {
    if (!conceptsGranted) return; // inert without the grant (docs/concepts.md §7)
    if (activeTab !== "library" && prevTabRef.current === "library") {
      pendingFocusRef.current = null;
      setFocus(null);
      collapseAll();
      setSections({});
      writeOpen(() => new Set());
    }
    prevTabRef.current = activeTab;
  }, [conceptsGranted, activeTab, collapseAll, writeOpen]);

  // The armed "really delete?" state resets itself, like every other two-step
  // confirm in the app (IS-17).
  useEffect(() => {
    if (!confirmingDeleteId) return;
    const timeoutId = window.setTimeout(() => setConfirmingDeleteId(null), ARM_CONFIRM_MS);
    return () => window.clearTimeout(timeoutId);
  }, [confirmingDeleteId]);

  // ---- Engine "team": the lecture detail

  /** GET /api/concepts/lectures/[id]: the newest read wins, and taps the server took before it went out
   *  are in it. A lecture gone (404) closes and the summary is read anew; `quiet` reads say nothing. */
  const loadDetail = useCallback(async (lectureId: string, quiet = false): Promise<void> => {
    if (!allowed()) return;
    const seq = ++getSeqRef.current;
    sentRef.current.set(lectureId, seq);
    setLoadingDetails((prev) => withId(prev, lectureId));
    try {
      const res = await fetch(`/api/concepts/lectures/${encodeURIComponent(lectureId)}`, { signal: requestTimeout(globalThis.AbortSignal) });
      if (res.status === 404) {
        setServerDetails((prev) => dropKey(prev, lectureId));
        writeOpen((prev) => without(prev, lectureId));
        if (teamRef.current) void fetchLibrary();
        return;
      }
      if (!res.ok) throw new Error(`Server returned status ${res.status}`);
      const view = (await res.json()) as LectureDetailView;
      if (seq <= (appliedRef.current.get(lectureId) ?? 0)) return;
      appliedRef.current.set(lectureId, seq);
      setServerDetails((prev) => ({ ...prev, [lectureId]: view }));
      setPending((prev) => settledFor(prev, lectureId, seq));
    } catch (err) {
      console.error("Failed to load the lecture:", err);
      if (!quiet) addToast("error", de ? "Vorlesung konnte nicht geladen werden." : "Failed to load the lecture.");
    } finally {
      if (sentRef.current.get(lectureId) === seq) setLoadingDetails((prev) => without(prev, lectureId));
    }
  }, [allowed, writeOpen, fetchLibrary, addToast, de]);
  /** A detail the server changed (syncDesk, „Nur T1“): open, re-read quietly; else dropped. */
  const staleDetail = useCallback((id: string) => {
    if (openRef.current.has(id)) void loadDetail(id, true);
    else setServerDetails((prev) => dropKey(prev, id));
  }, [loadDetail]);
  const teamActive = conceptsGranted && (team !== null || desk.engine === "team");
  const profiles = useConceptProfiles({ active: teamActive, fetchLibrary, reloadDeckRef, addToast, language, teamRef, staleDetail });
  const { load: loadProfiles } = profiles;

  /** A lecture row opens (its detail read once, lazily) or closes. */
  const toggleTeamLecture = useCallback((id: string) => {
    const open = !openRef.current.has(id);
    writeOpen((prev) => (open ? withId(prev, id) : without(prev, id)));
    if (open && !detailsRef.current[id]) void loadDetail(id);
  }, [writeOpen, loadDetail]);
  const setSegment = useCallback((lectureId: string, segment: LectureSegment) => {
    setSegments((prev) => (prev[lectureId] === segment ? prev : { ...prev, [lectureId]: segment }));
  }, []);
  /** A module card's section opens or closes; „Prüfung & Profil“ reads the profiles as it opens. */
  const setSection = useCallback((moduleKey: string, section: ModuleSection, open: boolean) => {
    setSections((prev) => {
      const cur = prev[moduleKey] ?? DEFAULT_SECTIONS;
      if (cur.includes(section) === open) return prev;
      return { ...prev, [moduleKey]: open ? [...cur, section] : cur.filter((s) => s !== section) };
    });
    if (open && section === "exam") void loadProfiles();
  }, [loadProfiles]);
  /** „Trotzdem zeigen“ under the due veil: shown for the rest of the session. */
  const reveal = useCallback((id: string) => setRevealed((prev) => withId(prev, id)), []);

  /** The exam strip (`useConceptDesk › openModule`): the module's section opens and takes the focus. */
  const focusModule = useCallback((moduleKey: string, section: ModuleSection) => {
    if (!allowed()) return;
    pendingFocusRef.current = null;
    setFocus({ moduleKey, section });
    openSection(moduleKey, section);
    if (section === "exam") void loadProfiles();
  }, [allowed, openSection, loadProfiles]);
  /** A day tap (`useConceptDesk › onTap`): the lecture opens on its segment, in its module's „Vorlesungen“ —
   *  at once when the summary names it, else once it does (read anew when it was loaded without it). */
  const focusLecture = useCallback((lectureId: string, segment: LectureSegment) => {
    if (!allowed()) return;
    const f: LibraryFocus = { lectureId, segment };
    setFocus(f);
    setSegments((prev) => (prev[lectureId] === segment ? prev : { ...prev, [lectureId]: segment }));
    writeOpen((prev) => withId(prev, lectureId));
    if (!detailsRef.current[lectureId]) void loadDetail(lectureId);
    const key = focusedModuleKey(f, teamRef.current);
    if (key) {
      pendingFocusRef.current = null;
      openSection(key, "lectures");
      return;
    }
    pendingFocusRef.current = f;
    if (hasFetchedRef.current) void fetchLibrary();
  }, [allowed, writeOpen, loadDetail, openSection, fetchLibrary]);

  /** The desk's engine and live builds (one useConceptDesk effect). The summary is read anew when the
   *  engine is not the loaded data's, or a lecture left the builds, appeared in them unlisted or changed
   *  its state or commitRev; an open detail whose commitRev moved is re-read, a closed one dropped. */
  const syncDesk = useCallback((engine: ConceptEngine, builds: readonly LectureBuildView[] | null) => {
    deskEngineRef.current = engine;
    const before = buildsRef.current;
    buildsRef.current = builds;
    setDesk((prev) => (prev.engine === engine && prev.builds === builds ? prev : { engine, builds }));
    if (!grantedRef.current || !hasFetchedRef.current) return;
    const loaded: ConceptEngine | null = teamRef.current ? "team" : dataRef.current ? "ladder" : null;
    if (loaded !== null && loaded !== engine) { void fetchLibrary(); return; }
    const summary = teamRef.current;
    if (!summary || !before || !builds) return;
    const now = new Map(builds.map((b) => [b.lectureId, b]));
    const was = new Set(before.map((b) => b.lectureId));
    let refetch = builds.some((b) => !was.has(b.lectureId) && !summary.lectures.some((l) => l.id === b.lectureId));
    for (const b of before) {
      const n = now.get(b.lectureId);
      if (n && n.state === b.state && n.commitRev === b.commitRev) continue;
      refetch = true;
      if (n && n.commitRev === b.commitRev) continue; // only its state moved: the detail holds
      staleDetail(b.lectureId);
    }
    if (refetch) void fetchLibrary();
  }, [fetchLibrary, staleDetail]);

  // ---- Engine "team": taps

  /** POST /api/concepts/tracking (book §6.7): shown at once; the server's answer settles it — the
   *  details, the summary when the counts change (`library-sync.ts › countsChange`) and the deck re-read.
   *  `capBlocked` (an „Einplanen“ over the Kern cap) takes the tap back and is kept for that concept. */
  const track = useCallback(async (req: TrackingRequest): Promise<TrackingResponse | null> => {
    if (!allowed()) return null;
    const key = ++trackSeqRef.current;
    const shown = detailsRef.current;
    const lectures = Object.keys(shown).filter((id) => trackedDetail(shown[id], req) !== shown[id]);
    if (lectures.length) setPending((prev) => [...prev, { key, req, lectures, after: null }]);
    const answer = answeredFigure(shown, req);
    if (answer) setAnswered((prev) => [...prev, answer]);
    const takeBack = () => {
      setPending((prev) => prev.filter((p) => p.key !== key));
      if (answer) setAnswered((prev) => prev.filter((a) => a !== answer));
    };
    let status = 0, error: string | null = null, reply: TrackingResponse | null = null;
    try {
      const res = await fetch("/api/concepts/tracking", { ...JSON_POST, body: JSON.stringify(req), signal: requestTimeout(globalThis.AbortSignal) });
      status = res.status;
      const json = (await res.json().catch(() => null)) as { capBlocked?: unknown; error?: unknown } | null;
      if (res.ok) reply = typeof json?.capBlocked === "number" ? { ok: true, capBlocked: json.capBlocked } : { ok: true };
      else if (typeof json?.error === "string") error = json.error;
    } catch (err) {
      console.error("Failed to save the tap:", err);
    }
    if (!reply) {
      takeBack();
      if (status === 0 || status >= 500) {
        addToast("error", de ? "Nicht gespeichert — nochmal versuchen" : "Not saved — try again");
        return null;
      }
      // refused: the detail and the day as the server holds them (a conflict another tap decided leaves the day's line)
      for (const id of lectures) void loadDetail(id, true);
      void reloadDeckRef.current?.();
      if (status === 409 && error === "engine" && teamRef.current) void fetchLibrary();
      return null;
    }
    const cap = reply.capBlocked;
    if (cap !== undefined) {
      takeBack();
      setCapBlocked((prev) => ({ ...prev, [req.id]: cap }));
      return reply;
    }
    if (req.action === "unplan") setCapBlocked((prev) => (Object.keys(prev).length ? {} : prev)); // a Kern place is free again
    else if (req.action === "plan") setCapBlocked((prev) => dropKey(prev, req.id));
    const after = getSeqRef.current;
    if (lectures.length) setPending((prev) => prev.map((p) => (p.key === key ? { ...p, after } : p)));
    for (const id of lectures) void loadDetail(id, true);
    if (countsChange(req) && teamRef.current) void fetchLibrary();
    void reloadDeckRef.current?.();
    return reply;
  }, [allowed, addToast, de, loadDetail, reloadDeckRef, fetchLibrary]);

  /** „Fakten fehlen — nachbauen“ / „Alle nachbauen“ (POST /api/concepts/backfill, P11): no credits (402)
   *  opens the credits modal; then — or after a started rebuild — the summary, the deck and the balance;
   *  a rebuild that started nothing says so (P13 review COR-05). */
  const rebuild = useCallback(async (target: BackfillRequest): Promise<BackfillResponse | null> => {
    if (!allowed()) return null;
    let status = 0, out: BackfillResponse | null = null;
    try {
      const res = await fetch("/api/concepts/backfill", { ...JSON_POST, body: JSON.stringify(target), signal: requestTimeout(globalThis.AbortSignal) });
      status = res.status;
      if (res.ok) out = (await res.json()) as BackfillResponse;
    } catch (err) {
      console.error("Failed to start the rebuild:", err);
    }
    if (status === 402) setShowCreditsModal({ isOpen: true, mode: "out" });
    if (out || status === 402) {
      if (out?.enqueued === 0) {
        addToast("error", de ? "Nichts nachgebaut — schon nachgebaut, im Bau oder ohne gespeichertes Original." : "Nothing rebuilt — already rebuilt, building, or no stored original.");
      }
      void fetchLibrary();
      void reloadDeckRef.current?.();
      refreshBalance();
    } else if (status === 404 || status === 409) {
      void fetchLibrary(); // gone, or back on the ladder: as it is now
      if (status === 409) void reloadDeckRef.current?.();
    } else {
      addToast("error", de ? "Nachbauen ging nicht — versuch es nochmal." : "Rebuilding failed — try again.");
    }
    return out;
  }, [allowed, fetchLibrary, reloadDeckRef, refreshBalance, setShowCreditsModal, addToast, de]);

  /** The armed delete of a team lecture: it leaves at once and comes back only on a failure; the module's
   *  counts, its exam rows and the day view are read anew. */
  const deleteTeamLecture = useCallback(async (id: string) => {
    const removed = teamRef.current?.lectures.find((l) => l.id === id);
    setTeam((prev) => (prev ? { ...prev, lectures: prev.lectures.filter((l) => l.id !== id) } : prev));
    try {
      const res = await fetch(`/api/concepts/lectures/${encodeURIComponent(id)}`, { method: "DELETE", signal: requestTimeout(globalThis.AbortSignal) });
      // 404 = already gone server-side — deleted either way.
      if (!res.ok && res.status !== 404) throw new Error(`Server returned status ${res.status}`);
      writeOpen((prev) => without(prev, id));
      setServerDetails((prev) => dropKey(prev, id));
      void fetchLibrary();
      void reloadDeckRef.current?.();
    } catch (err) {
      console.error("Failed to delete the lecture:", err);
      // Additive rollback, newest first again: never a snapshot that could resurrect another delete.
      if (removed) {
        setTeam((prev) => (prev && !prev.lectures.some((l) => l.id === removed.id)
          ? { ...prev, lectures: [...prev.lectures, removed].sort((a, b) => b.lectureNo - a.lectureNo || b.createdAt.localeCompare(a.createdAt)) } : prev));
      }
      addToast("error", de ? "Löschen fehlgeschlagen." : "Failed to delete the lecture.");
    }
  }, [writeOpen, fetchLibrary, reloadDeckRef, addToast, de]);

  /** Two-tap delete, optimistic with rollback (root pattern: useCardActions.ts
   *  › handleDeleteModule). First press arms the row, second deletes it. */
  const deleteLecture = useCallback(async (id: string) => {
    if (confirmingDeleteId !== id) {
      setConfirmingDeleteId(id);
      return;
    }
    setConfirmingDeleteId(null);
    if (teamRef.current) {
      await deleteTeamLecture(id);
      return;
    }
    let removed: ConceptLectureView | undefined;
    setData((prev) => {
      if (!prev) return prev;
      removed = prev.lectures.find((l) => l.id === id);
      return { lectures: prev.lectures.filter((l) => l.id !== id) };
    });
    try {
      const res = await fetch(`/api/concepts/lectures/${id}`, { method: "DELETE" });
      // 404 = already gone server-side — deleted either way.
      if (!res.ok && res.status !== 404) throw new Error(`Server returned status ${res.status}`);
      // The delete re-tracked repeats (SAME_AS) of its concepts in OTHER lectures
      // (src/lib/concepts/concept-store.ts › deleteLecture): re-read so their rows
      // show the new Stufe and date instead of "läuft mit".
      const body = res.ok ? ((await res.json().catch(() => null)) as { retracked?: number } | null) : null;
      if ((body?.retracked ?? 0) > 0) void fetchLibrary();
    } catch (err) {
      console.error("Failed to delete the lecture:", err);
      // Additive rollback: reinsert only this lecture, never a wholesale
      // snapshot restore that could resurrect an unrelated concurrent delete.
      const restored = removed;
      if (restored) setData((prev) => (prev ? { lectures: [...prev.lectures, restored] } : prev));
      addToast("error", language === "german" ? "Löschen fehlgeschlagen." : "Failed to delete the lecture.");
    }
  }, [confirmingDeleteId, addToast, language, fetchLibrary, deleteTeamLecture]);

  /** Escape backs out of an armed delete (src/hooks/useEscapeCascade.ts via conceptEscape). */
  const disarmDelete = useCallback(() => setConfirmingDeleteId(null), []);

  return {
    data, loading, expandedLectures, toggleLecture, expandedConcepts, toggleConcept,
    confirmingDeleteId, deleteLecture, disarmDelete, reload: fetchLibrary,
    // engine "team" (book §6.7, §6.8)
    team, openModules, toggleModule, details, loadingDetails, loadDetail, staleDetail, openLectures, toggleTeamLecture, segments, setSegment, sections, setSection, focus, focusModule,
    focusLecture, revealed, reveal, builds: desk.builds, track, capBlocked, rebuild, profiles, syncDesk,
  };
}

export type UseConceptLibraryResult = ReturnType<typeof useConceptLibrary>;
