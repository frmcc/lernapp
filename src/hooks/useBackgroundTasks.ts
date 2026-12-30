"use client";
// jobs · useBackgroundTasks: task registry (uploads, gradings, running work after a reload), tray timing, debug-panel LLM log, job stop

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { mergeActive, trayKeyOf, trayPops, type ActiveWorkItem, type BgTask, type LlmCallRow } from "@/lib/jobs/bg-tasks";

/** While a row restored from the server shows, GET /api/jobs/active is read again this often (a visible page only). */
const ACTIVE_POLL_MS = 45_000;

export interface UseBackgroundTasksParams {
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  activeTabRef: RefObject<string>;
}

export function useBackgroundTasks({ addToast, language, activeTabRef }: UseBackgroundTasksParams) {
  // ── Background task registry (parallel uploads + gradings, corner tray) ──
  const [bgTasks, setBgTasks] = useState<BgTask[]>([]);
  const bgTaskSeq = useRef(0);
  const newBgTask = useCallback((t: Omit<BgTask, "id" | "startedAt">): string => {
    const id = `bg-${++bgTaskSeq.current}`;
    setBgTasks((prev) => {
      const next = [...prev, { ...t, id, startedAt: Date.now(), log: t.message ? [{ at: Date.now(), text: t.message }] : [] }];
      // Dismissed tasks stay for the debug panel, but bounded.
      const dismissed = next.filter((x) => x.dismissed);
      if (dismissed.length > 50) {
        const drop = new Set(dismissed.slice(0, dismissed.length - 50).map((x) => x.id));
        return next.filter((x) => !drop.has(x.id));
      }
      return next;
    });
    return id;
  }, []);
  const patchBgTask = useCallback((id: string, patch: Partial<BgTask>) => {
    setBgTasks((prev) => prev.map((t) => {
      if (t.id !== id) return t;
      const next = { ...t, ...patch };
      // Auto-append every new message/error to the task's debug timeline.
      const line = typeof patch.message === "string" && patch.message ? patch.message : typeof patch.error === "string" ? patch.error : null;
      if (line && line !== t.log?.[t.log.length - 1]?.text) {
        next.log = [...(t.log ?? []), { at: Date.now(), text: line }].slice(-80);
      }
      if ((patch.status === "done" || patch.status === "error") && !t.finishedAt) next.finishedAt = Date.now();
      return next;
    }));
  }, []);
  /** Remove from the tray; the entry lives on in the hidden debug panel. */
  const dismissBgTask = useCallback((id: string) => {
    setBgTasks((prev) => prev.map((t) => (t.id === id ? { ...t, dismissed: true } : t)));
  }, []);

  // A reload empties this registry, not the server (owner, 2026-11-01: „man soll immer sehen, ob gerade was läuft“): what
  // still runs there comes back as rows on mount (GET /api/jobs/active), whenever the page turns visible again (an iPad
  // back from the lock screen) and whenever a live row stops running (a cut stream, a team upload whose run goes on), and
  // every ACTIVE_POLL_MS while a restored row shows on a visible page; a row whose work ended leaves quietly, a live
  // stream's job is never doubled (`src/lib/jobs/bg-tasks.ts › mergeActive`). A failed read keeps what shows.
  const de = language === "german";
  // Reads overlap (mount, a return to the page, a poll): the newest sent wins, an older answer is dropped.
  const activeSentRef = useRef(0);
  const activeAppliedRef = useRef(0);
  const readActive = useCallback(async () => {
    const seq = ++activeSentRef.current;
    try {
      const res = await fetch("/api/jobs/active");
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as { items?: unknown } | null;
      if (!Array.isArray(data?.items) || seq < activeAppliedRef.current) return;
      activeAppliedRef.current = seq;
      const items = (data.items as ActiveWorkItem[]).filter((i) => !!i && typeof i.key === "string" && typeof i.label === "string");
      setBgTasks((prev) => mergeActive(prev, items, de, () => `bg-${++bgTaskSeq.current}`, Date.now()));
    } catch (err) {
      console.error("Reading the running work failed:", err);
    }
  }, [de]);
  // Keyed on the live rows that own a job: one read whenever one stops running or leaves the tray (its job's server row may
  // take over then); on mount the key is empty: the first read.
  const liveJobs = bgTasks.filter((t) => !t.server && t.jobId).map((t) => `${t.id}:${t.status}:${t.dismissed ? 1 : 0}`).join(",");
  useEffect(() => { void readActive(); }, [readActive, liveJobs]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") void readActive(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [readActive]);
  const serverRows = bgTasks.some((t) => t.server && !t.dismissed);
  useEffect(() => {
    if (!serverRows) return;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void readActive(); }, ACTIVE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [serverRows, readActive]);

  // Tray presentation: pops open on activity, then tucks itself away into the
  // pill after a few seconds (hover keeps it open). Manual toggle any time.
  const [trayOpen, setTrayOpen] = useState(false);
  const trayTimerRef = useRef<number | null>(null);
  const trayHoverRef = useRef(false);
  const scheduleTrayCollapse = useCallback(() => {
    if (trayTimerRef.current) window.clearTimeout(trayTimerRef.current);
    trayTimerRef.current = window.setTimeout(() => {
      if (!trayHoverRef.current) setTrayOpen(false);
    }, 6000);
  }, []);
  const trayHoverChange = useCallback((hovering: boolean) => {
    trayHoverRef.current = hovering;
    if (hovering && trayTimerRef.current) window.clearTimeout(trayTimerRef.current);
    if (!hovering) scheduleTrayCollapse();
  }, [scheduleTrayCollapse]);
  // Any status change pops the tray open briefly (new task, done, error).
  // Built over ALL tasks (dismissed included) so a silent auto-tidy or
  // supersession dismissal — set-membership churn, not news — can't yank the
  // just-collapsed tray back open.
  // A restored row adds its id alone: it pops the tray when it appears, never when the server says its work ended.
  const traySignature = bgTasks.map(trayKeyOf).join("|");
  // The upload whose progress screen fills the upload tab (useUploadPipeline writes it): its news is on that screen, and
  // on a phone the open tray lay over the screen's own buttons. It stays the pill there, its stop one tap away.
  const uploadFocusRef = useRef<string | null>(null);
  const traySeenRef = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const seen = traySeenRef.current;
    traySeenRef.current = new Set(bgTasks.map(trayKeyOf));
    if (!trayPops(seen, bgTasks, activeTabRef.current === "upload" ? uploadFocusRef.current : null)) return;
    setTrayOpen(true);
    scheduleTrayCollapse();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signature IS the trigger
  }, [traySignature, scheduleTrayCollapse]);
  // Browsers fire no mouseleave when a hovered node is REMOVED — if the tray
  // unmounts mid-hover (last row dismissed), the hover ref would stay true and
  // auto-collapse would be dead for the rest of the session. Reset explicitly.
  const trayVisibleCount = bgTasks.filter((t) => !t.dismissed).length;
  useEffect(() => { if (trayVisibleCount === 0) trayHoverRef.current = false; }, [trayVisibleCount]);
  // Don't let a pending collapse fire into an unmounted component.
  useEffect(() => () => { if (trayTimerRef.current) window.clearTimeout(trayTimerRef.current); }, []);
  // Hidden debug panel (admins): per-task timelines + the server metering log.
  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const [llmCalls, setLlmCalls] = useState<LlmCallRow[] | null>(null);
  const [llmCallsLoading, setLlmCallsLoading] = useState(false);
  const [llmCallsError, setLlmCallsError] = useState(false);
  const fetchLlmCalls = useCallback(async () => {
    setLlmCallsLoading(true);
    setLlmCallsError(false);
    try {
      const res = await fetch("/api/debug/llm-calls");
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data?.calls)) throw new Error("malformed payload");
      setLlmCalls(data.calls);
    } catch {
      // Surface the failure in the panel (blank table reads as "no calls").
      setLlmCallsError(true);
    }
    setLlmCallsLoading(false);
  }, []);

  /** Ask the server to abort a running job. Shared by the tray's stop button
   *  (every account) and the admin debug panel's — one implementation, so the
   *  optimistic patch and the failure rollback can never drift apart. */
  const requestJobStop = useCallback((t: BgTask) => {
    if (!t.jobId || t.stopping) return;
    // Optimistic: the control flips to "Stoppt…" immediately; the run itself
    // ends at its next step boundary (the stream reports it).
    patchBgTask(t.id, {
      stopping: true,
      message: language === "german"
        ? "Stopp angefordert — läuft bis zum Ende des aktuellen Schritts…"
        : "Stop requested — runs to the end of the current step…",
    });
    // The RESPONSE decides, not just the network. A resolved 401/404/500 used
    // to be swallowed here: the row stayed on "Stoppt…" forever (the button is
    // replaced by non-interactive text in that state) while progress kept
    // streaming and the run kept billing, with nothing left to press.
    const undoOptimism = (msg: string) => {
      patchBgTask(t.id, { stopping: false, message: msg });
      addToast("error", msg);
    };
    void fetch("/api/jobs/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: t.jobId }),
    }).then(async (res) => {
      if (res.ok) return;
      const data = await res.json().catch(() => ({} as { error?: string }));
      const detail = typeof data.error === "string" && data.error ? data.error : `HTTP ${res.status}`;
      undoOptimism(language === "german"
        ? `Stopp fehlgeschlagen (${detail}) — der Lauf läuft weiter.`
        : `Stop failed (${detail}) — the run is still going.`);
    }).catch(() => {
      undoOptimism(language === "german"
        ? "Stopp-Anfrage fehlgeschlagen — der Lauf läuft weiter."
        : "Stop request failed — the run is still going.");
    });
  }, [patchBgTask, addToast, language]);

  return { bgTasks, setBgTasks, newBgTask, patchBgTask, dismissBgTask, trayOpen, setTrayOpen, scheduleTrayCollapse, trayHoverChange, uploadFocusRef, showDebugPanel, setShowDebugPanel, llmCalls, llmCallsLoading, llmCallsError, fetchLlmCalls, requestJobStop };
}

export type UseBackgroundTasksResult = ReturnType<typeof useBackgroundTasks>;
