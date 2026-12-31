"use client";
// concepts · useConceptSprints: the running „Klausur-Sprints“ on „Heute“ — each one's next Runde and what is left

import { useCallback, useEffect, useRef, useState } from "react";
import { POLL_DAY_MS, type ConceptDayView, type SprintsResponse } from "@/lib/concepts/study-views";

export interface UseConceptSprintsParams {
  /** The `concepts` grant on the team engine. */
  active: boolean;
  day: ConceptDayView | null;
  activeTab: string;
  /** A Runde (or a mock) is on screen: the section is not, and what he answers changes it. */
  onScreen: boolean;
}

/**
 * Composed in useConceptDesk (hooks rule 2). Inert — no fetch — while the day view names no running sprint. It reads GET
 * /api/concepts/sprints when the desk shows the day: on the way to it, after each Runde, when a sprint starts, ends or its
 * exam moves, and as grades land (they decide the next Runde) — not with every poll of the deck. While the team still grades
 * or writes for one of them it reads on by itself (`POLL_DAY_MS`), so the next Runde appears without a tap. A failed read keeps the
 * last answer and says so (`failed`).
 */
export function useConceptSprints({ active, day, activeTab, onScreen }: UseConceptSprintsParams) {
  const [data, setData] = useState<SprintsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const readRef = useRef<AbortController | null>(null);
  useEffect(() => () => readRef.current?.abort(), []);

  const reload = useCallback(async () => {
    readRef.current?.abort(); // the newest read wins
    const read = new AbortController();
    readRef.current = read;
    try {
      const res = await fetch("/api/concepts/sprints", { cache: "no-store", signal: read.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as SprintsResponse;
      if (read.signal.aborted) return;
      setData(json);
      setFailed(false);
    } catch (err) {
      if (read.signal.aborted) return;
      console.error("Failed to read the sprints:", err);
      setFailed(true);
    }
  }, []);

  const running = (day?.sprints ?? []).filter((s) => s.phase === "runs").map((s) => `${s.key}@${s.examIso ?? ""}`).join("\n");
  const shown = active && activeTab === "dashboard" && !onScreen && running !== "";
  const studyDay = day?.day ?? null, pendingGrades = day?.pendingGrades ?? 0;
  useEffect(() => {
    if (!shown) return;
    const first = window.setTimeout(() => void reload(), 0); // a task of its own: the read's state lands outside the effect
    return () => window.clearTimeout(first);
  }, [shown, running, studyDay, pendingGrades, reload]);

  const working = shown && (data?.sprints ?? []).some((s) => s.grading > 0 || s.writing > 0);
  useEffect(() => {
    if (!working) return;
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void reload(); }, POLL_DAY_MS);
    return () => window.clearInterval(id);
  }, [working, reload]);

  return { days: data?.sprints ?? null, failed, reload };
}

export type ConceptSprintsBundle = ReturnType<typeof useConceptSprints>;
