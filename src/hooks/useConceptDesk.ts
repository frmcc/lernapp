"use client";
// concepts · useConceptDesk: the v2 orchestrator hook — library half, and the desk (ladder deck or team day view), answer sheet, grading, Escape, openConceptBatch

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { UseAnswerToolsResult } from "@/hooks/useAnswerTools";
import type { ConceptDeckData, ConceptEngine } from "@/lib/concepts/concept-contract";
import type { LectureBuildView, ModuleSection } from "@/lib/concepts/library-views";
import { graphRefusalText, mergeLandingKey, moduleKeyOf, tapRoute, withDayExams } from "@/lib/concepts/library-sync";
import { focusFormTrigger } from "@/lib/concepts/runde-keys";
import { viewOf, type RundeState } from "@/lib/concepts/runde-state";
import { RUNDE_REQUEST_TIMEOUT_MS, buildMoves, requestTimeout } from "@/lib/concepts/runde-sync";
import { POLL_DAY_MS, type AttemptView, type DayTapAction, type DayTapKind } from "@/lib/concepts/study-views";
import type { BgTask } from "@/lib/jobs/bg-tasks";
import { useConceptLibrary } from "@/hooks/useConceptLibrary";
import { useLeadNotes } from "@/hooks/useLeadNotes";
import { useConceptAnswers } from "@/hooks/useConceptAnswers";
import { useConceptGrading } from "@/hooks/useConceptGrading";
import { useConceptQueue } from "@/hooks/useConceptQueue";
import { useConceptRunde } from "@/hooks/useConceptRunde";
import { useWidgetLink } from "@/hooks/useWidgetLink";
import { useConceptBudget } from "@/hooks/useConceptBudget";
import { useConceptMock } from "@/hooks/useConceptMock";
import { useConceptImages } from "@/hooks/useConceptImages";
import { useConceptNotebooks } from "@/hooks/useConceptNotebooks";
import { useLectureOrder } from "@/hooks/useLectureOrder";
import { useModuleRename } from "@/hooks/useModuleRename";
import { useConceptSprints } from "@/hooks/useConceptSprints";

// useLayoutEffect on the client (corrections land before first paint), useEffect during
// the SSR pass (silences React's server warning). (PP-1, hooks rule 9)
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Focus + visibilitychange both fire on one return to the tab: one GET, not two (PP-9). */
const DECK_MIN_INTERVAL_MS = 1500;
/** How long the desk waits for the deck the page sends behind its shell before it fetches one itself: as long as the
 *  client waits for any reply. The timer is the only way out of a response cut short (a restart, a lost connection) —
 *  seen in Chrome on the production build, 2026-12-01: the promise stays unsettled and the document stays „loading“,
 *  no `load`, for as long as watched (20 s). Not shorter: a slow day's plan would still be on its way, and the desk's
 *  own read beside it makes both slower (the client runs one query at a time). */
export const LATER_DECK_WAIT_MS = RUNDE_REQUEST_TIMEOUT_MS;

// Stable values while the grant is off: the orchestrator's ternaries show ConceptsOffNotice.
const NO_ESCAPE = (): boolean => false;
const NO_OPEN: (batchId: string) => void = () => {};
/** The builds the library's rows read while a team deck has no day yet (one array: the sync effect stays still). */
const NO_BUILDS: LectureBuildView[] = [];

export interface UseConceptDeskParams {
  conceptsGranted: boolean;
  activeTab: string;
  bgTasks: BgTask[];
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  /** The NotebookLM grant (his presses; his switch rules only the automatic videos): the team library's notebooks and
   *  videos (useConceptNotebooks); absent = off. */
  nlmEnabled?: boolean;
  /** useSemesterSettings' `renamePreset`: the upload form follows a module renamed in the library. */
  renamePreset: (from: string, to: string) => void;
  // desk half (step 4)
  /** A deck in hand at the first render; null = `laterConceptDeck`, else fetch on activation. */
  initialConceptDeck: ConceptDeckData | null;
  /** [2026-12-01] The server-read deck on its way (src/app/page.tsx, only when granted: the page goes out with its shell
   *  and the deck follows in the same response). It becomes the deck as it lands, unless a read of the desk's own
   *  answered first; resolved null (the server's read failed), rejected or not there after LATER_DECK_WAIT_MS, the desk
   *  fetches it itself. */
  laterConceptDeck?: Promise<ConceptDeckData | null> | null;
  /** The account's engine as the server resolved it (`access.conceptEngine`): the desk's engine while it holds no deck,
   *  so a team account's desk and library never stand in the ladder's frame while the deck is on its way. */
  conceptEngine?: ConceptEngine;
  activeTabRef: RefObject<string>;
  setActiveTab: Dispatch<SetStateAction<string>>;
  newBgTask: (t: Omit<BgTask, "id" | "startedAt">) => string;
  patchBgTask: (id: string, patch: Partial<BgTask>) => void;
  dismissBgTask: (id: string) => void;
  setPendingWork: Dispatch<SetStateAction<string | null>>;
  setShowCreditsModal: Dispatch<SetStateAction<{ isOpen: boolean; mode: "out" | "buy" }>>;
  refreshBalance: () => void;
  // answer-widget values: they reach the desk bundled as `conceptDesk.sheet`
  scribbleEnabled: boolean;
  symbolCategories: UseAnswerToolsResult["symbolCategories"];
  symbolCategory: UseAnswerToolsResult["symbolCategory"];
  chooseSymbolCategory: UseAnswerToolsResult["chooseSymbolCategory"];
  symbolBarDefaultOpen: UseAnswerToolsResult["symbolBarDefaultOpen"];
  symbolBarOpenByTask: UseAnswerToolsResult["symbolBarOpenByTask"];
  setSymbolOpenForTask: UseAnswerToolsResult["setSymbolOpenForTask"];
  chemRecents: UseAnswerToolsResult["chemRecents"];
  chemEnabled: UseAnswerToolsResult["chemEnabled"];
  blockAnswerPaste: UseAnswerToolsResult["blockAnswerPaste"];
  revertGuardRef: UseAnswerToolsResult["revertGuardRef"];
  lastChemFixRef: UseAnswerToolsResult["lastChemFixRef"];
  rememberFormula: UseAnswerToolsResult["rememberFormula"];
}

const questionIdsOf = (deck: ConceptDeckData) => deck.rounds.flatMap((r) => r.questions.map((q) => q.id));

/** The day view's new results as the Runde's views have them now; a chain's earlier steps never
 *  show. The result he opened stays (at its place: newest graded first, as the server orders
 *  them) after the deck no longer lists it, until he closes it. */
function resultRows(results: AttemptView[], s: RundeState, openId: string | null): AttemptView[] {
  const rows = results.filter((a) => a.next === null).map((a) => viewOf(s, a));
  const opened = openId && !rows.some((a) => a.id === openId) ? s.views[openId] : undefined;
  if (!opened || opened.next !== null) return rows;
  const at = rows.findIndex((a) => (a.gradedAt ?? "") < (opened.gradedAt ?? ""));
  return at < 0 ? [...rows, opened] : [...rows.slice(0, at), opened, ...rows.slice(at)];
}

/**
 * Called only by DashboardClient.tsx (hooks rule 2), right after useAnswerTools and
 * before usePushNotifications (call order = effect order, src/hooks/AGENTS.md). With the
 * grant off it is inert — no fetch, no effect body, no listener — and returns
 * conceptDesk: null, conceptLibrary: null, conceptEscape: () => false and a no-op
 * openConceptBatch, so the orchestrator's ternaries show ConceptsOffNotice.
 *
 * The deck's `engine` picks the desk (book §6.2): "ladder" (the default) is today's desk, and
 * the team hooks below stay inert; "team" adds the day view (`day`), its Runde
 * (useConceptRunde → useConceptPending), the build queue (useConceptQueue), the budget editor
 * (useConceptBudget), the mock (useConceptMock), his running sprints (useConceptSprints), the day's tap lines (`onTap`, D72 — a merge line's
 * „Zusammenführen“ / „Getrennt lassen“ posted here, P15) and the exam strip's way into the library
 * (`openModule`). The library bundle (`ConceptLibraryBundle`) carries
 * the queue's and the mock's controls its rows and exam panel use, NotebookLM's (`notebooks`, with `nlmEnabled`) and the
 * host of a module card's „Übungsblatt hinzufügen“ (`sheetHost`, P14).
 */
export function useConceptDesk({
  conceptsGranted, activeTab, bgTasks, addToast, language, initialConceptDeck, laterConceptDeck = null, conceptEngine, activeTabRef, setActiveTab, newBgTask,
  patchBgTask, dismissBgTask, setPendingWork, setShowCreditsModal, refreshBalance,
  scribbleEnabled, symbolCategories, symbolCategory, chooseSymbolCategory, symbolBarDefaultOpen,
  symbolBarOpenByTask, setSymbolOpenForTask, chemRecents, chemEnabled, blockAnswerPaste, revertGuardRef, lastChemFixRef,
  rememberFormula, nlmEnabled, renamePreset,
}: UseConceptDeskParams) {
  /** The live deck refetch the library's taps use (assigned in an effect after fetchDeck, hooks rule 1). */
  const reloadDeckRef = useRef<(() => Promise<void>) | null>(null);
  const library = useConceptLibrary({ conceptsGranted, activeTab, bgTasks, addToast, language, reloadDeckRef, setShowCreditsModal, refreshBalance });
  const answers = useConceptAnswers({ conceptsGranted });
  const { restoreDrafts } = answers;

  // ---- The deck: seeded from the server prop (PP-11: an empty deck means empty).
  const [deck, setDeck] = useState<ConceptDeckData | null>(initialConceptDeck);
  const [deckFailed, setDeckFailed] = useState(false);
  const fetchInFlightRef = useRef(false);
  const fetchDirtyRef = useRef(false);
  const lastFetchAtRef = useRef(0);
  const fetchDeckRef = useRef<null | (() => Promise<void>)>(null);
  /** The page's deck is still on its way (`laterConceptDeck`): the throttled reads wait for it. */
  const laterPendingRef = useRef(!!laterConceptDeck && !initialConceptDeck);
  /** A read of the desk's own has answered: the page's deck, landing after it, is the older one. */
  const ownDeckRef = useRef(false);

  /** Forced, coalesced GET /api/concepts/deck: a call during a fetch runs once more after it.
   *  No loading flag: `deck` is null only before the first load (PP-11), and every state
   *  write here happens after the await, never synchronously inside the calling effect. */
  const fetchDeck = useCallback(async () => {
    if (!conceptsGranted) return;
    if (fetchInFlightRef.current) { fetchDirtyRef.current = true; return; }
    fetchInFlightRef.current = true;
    lastFetchAtRef.current = Date.now();
    try {
      const res = await fetch("/api/concepts/deck");
      if (!res.ok) throw new Error(`Server returned status ${res.status}`);
      const json = (await res.json()) as ConceptDeckData;
      ownDeckRef.current = true;
      setDeck(json);
      setDeckFailed(false);
      restoreDrafts(questionIdsOf(json));
    } catch (err) {
      // Background resync — quiet; the desk shows a retry only while it holds no deck.
      console.error("Failed to load the concept deck:", err);
      setDeckFailed(true);
    } finally {
      fetchInFlightRef.current = false;
      if (fetchDirtyRef.current) {
        fetchDirtyRef.current = false;
        setTimeout(() => { void fetchDeckRef.current?.(); }, 0);
      }
    }
  }, [conceptsGranted, restoreDrafts]);
  useEffect(() => {
    if (!conceptsGranted) return;
    fetchDeckRef.current = fetchDeck;
    reloadDeckRef.current = fetchDeck; // the library's live handle (hooks rule 1: assigned after its provider)
  }, [conceptsGranted, fetchDeck]);

  // PP-1 — the drafts of the server-read deck, restored before first client paint.
  useIsoLayoutEffect(() => {
    if (!conceptsGranted || !initialConceptDeck) return;
    restoreDrafts(questionIdsOf(initialConceptDeck));
    lastFetchAtRef.current = Date.now(); // PP-9: SSR just delivered it — skip the mount GET
  }, []);

  // [2026-12-01] The deck the page sends behind its shell (`laterConceptDeck`): it lands as the desk's deck with its
  // drafts, unless a read of the desk's own (a tap's reload) answered first. A server read that failed (null), a
  // rejected promise or none after LATER_DECK_WAIT_MS: the desk fetches. Until it settles the throttled reads below
  // wait for it — the mount GET would plan the same day a second time.
  useEffect(() => {
    if (!conceptsGranted || !laterConceptDeck || !laterPendingRef.current) return;
    let live = true;
    let giveUp = 0;
    const settle = (later: ConceptDeckData | null) => {
      if (!live || !laterPendingRef.current) return;
      laterPendingRef.current = false;
      window.clearTimeout(giveUp);
      if (ownDeckRef.current) return;
      if (!later) { void fetchDeckRef.current?.(); return; }
      lastFetchAtRef.current = Date.now();
      setDeck(later);
      setDeckFailed(false);
      restoreDrafts(questionIdsOf(later));
    };
    giveUp = window.setTimeout(() => settle(null), LATER_DECK_WAIT_MS);
    laterConceptDeck.then(settle, () => settle(null));
    return () => {
      live = false;
      window.clearTimeout(giveUp);
    };
  }, [conceptsGranted, laterConceptDeck, restoreDrafts]);

  // Dashboard activation, and focus/visibility while it is shown (throttled). Never a
  // key listener.
  const maybeFetchDeck = useCallback(() => {
    if (laterPendingRef.current || Date.now() - lastFetchAtRef.current < DECK_MIN_INTERVAL_MS) return;
    void fetchDeck();
  }, [fetchDeck]);
  useEffect(() => {
    if (!conceptsGranted || activeTab !== "dashboard") return;
    maybeFetchDeck();
  }, [conceptsGranted, activeTab, maybeFetchDeck]);
  useEffect(() => {
    if (!conceptsGranted) return;
    const onFocus = () => { if (activeTabRef.current === "dashboard") maybeFetchDeck(); };
    const onVisibilityChange = () => { if (document.visibilityState === "visible") onFocus(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [conceptsGranted, activeTabRef, maybeFetchDeck]);
  // After an upload: its first questions are due tomorrow, but the header, debt and the
  // "upcoming" line change now. Keyed on the SET of done upload ids, as the library does;
  // unthrottled, through the live handle (fetchDeck writes state only after its await).
  const doneUploadIds = bgTasks.filter((t) => t.kind === "upload" && t.status === "done").map((t) => t.id).join(",");
  useEffect(() => {
    if (!conceptsGranted || !doneUploadIds) return;
    void fetchDeckRef.current?.();
  }, [conceptsGranted, doneUploadIds]);

  const grading = useConceptGrading({
    conceptsGranted, deck, fetchDeck, activeTabRef, setActiveTab, bgTasks, newBgTask, patchBgTask, dismissBgTask,
    setPendingWork, setShowCreditsModal, refreshBalance, individualAnswers: answers.individualAnswers,
    answerSketches: answers.answerSketches, clearConceptAnswers: answers.clearConceptAnswers,
    addToast, language,
  });

  // ---- Engine "team" (book §6.2, §6.9): the day view, its Runde and the build queue. Both hooks
  // run on every render and stay inert unless `active` — under "ladder" no effect of theirs does
  // anything and no control of theirs sends.
  // The deck names the engine; before the first deck, the server's word for the account (absent: the ladder's).
  const engine: ConceptEngine = (deck ? deck.engine : conceptEngine) === "team" ? "team" : "ladder";
  const active = conceptsGranted && engine === "team";
  const day = deck?.day ?? null;
  const queue = useConceptQueue({ active, day, activeTab, activeTabRef, fetchDeck, addToast, language });
  // The live builds: the library's rows follow them (below), and NotebookLM reads anew as one leaves (its run armed its videos).
  const deskBuilds = active ? queue.lectures ?? day?.building ?? NO_BUILDS : null;
  const notebooks = useConceptNotebooks({ active: active && !!nlmEnabled, activeTab, bgTasks, deskBuilds, addToast, language });
  const images = useConceptImages({ active, activeTab, bgTasks, deskBuilds, addToast, language });
  // The Runde's „aus Bild gelesen“ tap goes out through the library's tracking (P13). „Stimmt nicht“ took the items
  // resting on the fact out of the Runde's queue on the server: the Runde on screen is read anew (`useConceptRunde ›
  // refetch`, through refs assigned after it — hooks rule 1), so he moves past them instead of answering one that is
  // gone („Schon auf einem anderen Gerät beantwortet.“, P13 review COR-02).
  const { track, focusLecture, focusModule, syncDesk, team: libraryTeam } = library;
  const rundeIdRef = useRef<string | null>(null);
  const refetchRundeRef = useRef<((rundeId: string) => Promise<void>) | null>(null);
  const confirmImage = useCallback((factId: string, ok: boolean) => {
    void track({ target: "fact", id: factId, action: ok ? "image_ok" : "image_wrong" }).then((reply) => {
      const on = rundeIdRef.current;
      if (reply && !ok && on) void refetchRundeRef.current?.(on);
    });
  }, [track]);
  const runde = useConceptRunde({
    active, day, fetchDeck, refreshBalance, activeTab, activeTabRef, setActiveTab, addToast, language,
    individualAnswers: answers.individualAnswers, answerSketches: answers.answerSketches,
    restoreDrafts, clearConceptAnswers: answers.clearConceptAnswers, confirmImage,
  });
  const rundeOnScreen = runde.state.runde?.id ?? null, { refetch: refetchRunde } = runde;
  useIsoLayoutEffect(() => {
    rundeIdRef.current = rundeOnScreen;
    refetchRundeRef.current = refetchRunde;
  }, [rundeOnScreen, refetchRunde]);
  const budget = useConceptBudget({ active, day, fetchDeck, addToast, language });
  const mock = useConceptMock({
    active, state: runde.state, dispatch: runde.dispatch, loaded: runde.loaded, controls: runde.controls, save: runde.save, drafts: runde.drafts,
    individualAnswers: answers.individualAnswers, answerSketches: answers.answerSketches, activeTab, setActiveTab, fetchDeck,
    refreshProfiles: library.profiles.refresh, clearConceptAnswers: answers.clearConceptAnswers, addToast, language,
  });
  // [owner, 2026-11-18] his order of a module's lectures (the library's „Reihenfolge ändern“; the day re-read prints „VL n“ too)
  const order = useLectureOrder({ activeTab, team: library.team, reload: library.reload, details: library.details, staleDetail: library.staleDetail, fetchDeck, addToast, language });
  // [owner, 2026-11-24] a module renamed from its card (the library's „Umbenennen“); the card stays unfolded under its new key
  const rename = useModuleRename({ active: conceptsGranted, reload: library.reload, fetchDeck, refreshProfiles: library.profiles.refresh, renamePreset,
    keepOpen: (from, to) => { if (library.openModules.has(from)) library.toggleModule(to); }, addToast, language });
  // The library's rows follow the desk: its engine (the tracking gate, a summary read under the other
  // engine) and the live builds (badges; a lecture that left them, or whose commit moved, is read anew).
  useEffect(() => {
    if (conceptsGranted) syncDesk(engine, deskBuilds);
  }, [conceptsGranted, syncDesk, engine, deskBuilds]);
  // The day view's own poll: while lectures build (a stopped or failed build waits for his tap) or
  // grades are out, on a visible dashboard (the focus/visibility refetch above covers the return to it).
  const dayPolls = active && !!day && (day.building.some(buildMoves) || day.pendingGrades > 0);
  useEffect(() => {
    if (!dayPolls) return;
    const id = window.setInterval(() => {
      if (activeTabRef.current === "dashboard" && document.visibilityState === "visible") void fetchDeck();
    }, POLL_DAY_MS);
    return () => window.clearInterval(id);
  }, [dayPolls, activeTabRef, fetchDeck]);
  const { state: rundeState, controls: rundeControls } = runde;
  // [owner, 2026-12-29] his running „Klausur-Sprints“ (docs/concepts-sprint.md): read while the day names one, anew after a Runde
  const sprints = useConceptSprints({ active, day, activeTab, onScreen: rundeState.phase !== "idle" });
  const notes = useLeadNotes({ day }); // [owner, 2026-11-28] the team lead's notes, without those he has just read
  // [owner, 2026-11-26] the phone's „Heute“ widget: a module's row opens its next Runde, „verbinden“ pairs it
  useWidgetLink({ active, day, phase: rundeState.phase, start: rundeControls.start, resume: rundeControls.resume, addToast, language });
  const results = useMemo(
    () => (day ? resultRows(day.results, rundeState, runde.openResultId) : []),
    [day, rundeState, runde.openResultId],
  );
  // [2026-12-01] The module cards' exam rows are the day view's (`library-sync.ts › withDayExams`): the library's summary
  // and the profiles read carry none any more — each planned his whole day again to get them.
  const dayExams = active ? day?.exams ?? null : null;
  const teamWithExams = useMemo(() => withDayExams(libraryTeam, dayExams), [libraryTeam, dayExams]);

  // The day's tap lines (D72, `library-sync.ts › tapRoute`): a figure, picture, Kern or conflict line opens
  // its lecture in the library; the conflict side he keeps is tracked — one side of a conflict at a time: its
  // other sides wait for the answer (P13 review COR-03; the server settles a true race: the later claim wins, on the
  // same instant the smaller id, `concept-tracking.ts › keepConflictFact`). A merge line's „Zusammenführen“ /
  // „Getrennt lassen“ go out from here to POST /api/concepts/graph (D72 adapted, P15: `useConceptGraph` keeps its one
  // caller, the module card's „Zusammenhänge“) — one request per proposal at a time —, then the day and the library's
  // summary are read anew (the line leaves, the card's „{n} offen“ moves); a refusal says `› graphRefusalText`'s sentence
  // (none on 409 „engine“: the day read anew is the ladder's) and reads both anew too. Its „+{k} weitere in der
  // Bibliothek“ opens the „Zusammenhänge“ of the module the day names (`mergesMoreKey`: theirs, across modules the
  // library's first of them — so the summary need not be read yet), and that card's section row takes the keyboard focus
  // as the library comes (`library-sync.ts › landingTap`): never the page body. A day read without that key (an older
  // server) falls back to the first card with an open proposal of a summary already read (`› mergeLandingKey`).
  const keepingRef = useRef<ReadonlySet<string>>(new Set());
  const mergingRef = useRef<ReadonlySet<string>>(new Set());
  const { reload: reloadLibrary } = library;
  const de = language !== "english"; // German unless the account is English
  const decideMerge = useCallback(async (req: { action: "merge" | "separate"; proposalId: string }) => {
    const id = req.proposalId;
    if (mergingRef.current.has(id)) return;
    mergingRef.current = new Set([...mergingRef.current, id]);
    let status = 0, error: string | null = null;
    try {
      const res = await fetch("/api/concepts/graph", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req), signal: requestTimeout(globalThis.AbortSignal),
      });
      status = res.status;
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: unknown } | null;
        if (typeof json?.error === "string") error = json.error;
      }
    } catch (err) {
      console.error("Failed to send the merge tap:", err);
    } finally {
      mergingRef.current = new Set([...mergingRef.current].filter((x) => x !== id));
    }
    if (!(status >= 200 && status < 300) && !(status === 409 && error === "engine")) addToast("error", graphRefusalText(status, error, de));
    void fetchDeck();
    void reloadLibrary();
  }, [addToast, de, fetchDeck, reloadLibrary]);
  const onTap = useCallback((kind: DayTapKind, id: string, action: DayTapAction) => {
    if (!active) return;
    const to = tapRoute(kind, id, action);
    if (!to) return;
    if ("graph" in to) { void decideMerge(to.graph); return; }
    if ("module" in to) {
      focusModule(to.module.moduleKey, to.module.section);
      setActiveTab("library");
      return;
    }
    if ("library" in to) {
      const key = mergeLandingKey(libraryTeam?.modules ?? []);
      if (key) focusModule(key, "graph");
      setActiveTab("library");
      return;
    }
    if ("track" in to) {
      if (to.track.action !== "conflict_keep") { void track(to.track); return; }
      if (keepingRef.current.has(id)) return;
      const group = day?.taps.conflicts?.find((c) => c.sides.some((s) => s.factId === id))?.sides.map((s) => s.factId) ?? [id];
      keepingRef.current = new Set([...keepingRef.current, ...group]);
      void track(to.track).finally(() => { keepingRef.current = new Set([...keepingRef.current].filter((x) => !group.includes(x))); });
      return;
    }
    focusLecture(to.focus.lectureId, to.focus.segment);
    setActiveTab("library");
  }, [active, day, track, focusLecture, focusModule, decideMerge, setActiveTab, libraryTeam]);
  /** The exam strip's row: the module's section in the library („Prüfung & Profil“ reads the profiles). */
  const openModule = useCallback((m: { semester: number; subjectMain: string }, section: ModuleSection) => {
    if (!active) return;
    focusModule(moduleKeyOf(m), section);
    setActiveTab("library");
  }, [active, focusModule, setActiveTab]);

  // ---- Rounds: the first is open by default; a toggle pins that round open or shut. A pin,
  // not a flip of the default: when a graded round drops out of the refetched deck, the
  // round the student had opened becomes the first and must stay open.
  const [roundOpen, setRoundOpen] = useState<Readonly<Record<string, boolean>>>({});
  const toggleRound = useCallback((key: string, index: number) => {
    setRoundOpen((prev) => ({ ...prev, [key]: !(prev[key] ?? index === 0) }));
  }, []);
  const isRoundOpen = useCallback((key: string, index: number) => roundOpen[key] ?? index === 0, [roundOpen]);

  // Escape (src/hooks/useEscapeCascade.ts, after the overlays):
  // under "team" on the dashboard an open report or appeal form first, then a study Runde on
  // screen: an armed „Weiß ich nicht“ disarms (a two-step confirm, as the cascade's own come
  // first; the Runde stays, VIS14-3), else it pauses — while its answer is being checked the
  // press is swallowed (the assessment it hides stays, P10R2-COR-07); the mock's forecast goes
  // back (the pause); a mock is never touched by Escape — then the open assessment, then an armed
  // lecture delete, then an open profile form (closed, its draft kept) — each only on its own tab.
  const { assessment, closeAssessment } = grading;
  const { confirmingDeleteId, disarmDelete } = library;
  const { formOpen, closeForm } = library.profiles;
  const conceptEscape = useCallback((): boolean => {
    if (active && activeTab === "dashboard") {
      if (rundeState.trust) {
        if (rundeState.phase === "summary") focusFormTrigger();
        rundeControls.closeTrust();
        return true;
      }
      if (rundeState.phase !== "idle") {
        if (rundeState.runde?.mode === "mock") return false;
        if (rundeState.armedDontKnow) rundeControls.disarm();
        else if (rundeState.phase !== "checking") rundeControls.pause();
        return true;
      }
    }
    if (activeTab === "dashboard" && assessment) { closeAssessment(); return true; }
    if (activeTab === "library" && confirmingDeleteId) { disarmDelete(); return true; }
    if (activeTab === "library" && formOpen) { closeForm(); return true; }
    return false;
  }, [active, activeTab, rundeState, rundeControls, assessment, closeAssessment, confirmingDeleteId, disarmDelete, formOpen, closeForm]);

  if (!conceptsGranted) {
    return { conceptLibrary: null, conceptDesk: null, conceptEscape: NO_ESCAPE, openConceptBatch: NO_OPEN };
  }
  // Under "team" the rows' badges and the exam panel's mock card use the queue's and the mock's controls.
  const conceptLibrary = {
    ...library,
    team: teamWithExams, // the summary, its modules with the day view's exam rows
    order, // his order of a module's lectures (useLectureOrder)
    rename, // a module's inline rename form (useModuleRename)
    queue: { stop: queue.stop, stopArmedId: queue.stopArmedId, resume: queue.resume, retry: queue.retry },
    mock: { start: mock.openPredict, accept: mock.accept, move: mock.move, resume: mock.resume },
    notebooks, // NotebookLM (null: off, not the team engine, or not read yet)
    images, // Merkbilder (null: not the team engine, or not read yet)
    // „Übungsblatt hinzufügen“ (src/hooks/useConceptSheetUpload.ts, P14): after a run the balance (hooks rule 7) and the
    // deck; on 402 the credits modal; on 409 „engine“ the library and the deck read anew.
    sheetHost: {
      refreshBalance,
      openCredits: () => setShowCreditsModal({ isOpen: true, mode: "out" }),
      reloadDeck: () => void fetchDeck(),
      reloadLibrary: () => void library.reload(),
    },
  };
  const conceptDesk = {
    deck, deckFailed, reloadDeck: fetchDeck, isRoundOpen, toggleRound,
    lockedIds: grading.lockedIds, answeredIds: grading.answeredIds, grade: grading.grade,
    refill: grading.runRefill, refillRunning: grading.refill.running || !!deck?.refillRunning,
    refillMessage: grading.refill.message, assessment, closeAssessment, openConceptBatch: grading.openConceptBatch,
    /** Spread onto src/components/quiz/QuizTaskCard.tsx › QuizTaskCard with task, idx,
     *  isMC={false} and language; no tutor props, so the Tutor button stays hidden. */
    sheet: {
      individualAnswers: answers.individualAnswers, setIndividualAnswers: answers.setIndividualAnswers,
      answerSketches: answers.answerSketches, setAnswerSketches: answers.setAnswerSketches,
      openScribbles: answers.openScribbles, setOpenScribbles: answers.setOpenScribbles,
      insertIntoAnswer: answers.insertIntoAnswer, scribbleEnabled, symbolCategories, symbolCategory,
      chooseSymbolCategory, symbolBarDefaultOpen, symbolBarOpenByTask, setSymbolOpenForTask, chemRecents, chemEnabled,
      blockAnswerPaste, answerElsRef: answers.answerElsRef, lastAnswerTaskRef: answers.lastAnswerTaskRef, revertGuardRef,
      lastChemFixRef, rememberFormula,
    },
    // engine "team" (ConceptDesk renders these only then; under "ladder" they rest)
    engine, day, runde: { state: rundeState, controls: rundeControls, drafts: runde.drafts, intro: runde.intro, dismissIntro: runde.dismissIntro }, openResultId: runde.openResultId, results,
    queue, liveText: runde.liveText, budget, mock, onTap, openModule, sprints, notes,
  };
  return { conceptLibrary, conceptDesk, conceptEscape, openConceptBatch: grading.openConceptBatch };
}

export type UseConceptDeskResult = ReturnType<typeof useConceptDesk>;
/** The desk bundle as ConceptDesk receives it (never null there). */
export type ConceptDeskBundle = NonNullable<UseConceptDeskResult["conceptDesk"]>;
/** The library bundle as ConceptLibrary receives it (never null there): the library hook's fields, the
 *  queue's controls for the rows' badges, the mock's for the exam panel and the sheet section's host. */
export type ConceptLibraryBundle = NonNullable<UseConceptDeskResult["conceptLibrary"]>;
