"use client";
// reviews · useStatsFilter: the Statistik tab's filter writes — reset, restore the history, hide or show a module (POST /api/stats)

import { useCallback, useRef, useState } from "react";
import type { StatsAction, StatsPayload } from "@/lib/reviews/stats-contract";

export interface UseStatsFilterParams {
  language: string;
  /** The tab takes the fresh payload the write answers with (it replaces the cached one). */
  applyPayload: (payload: StatsPayload) => void;
  /** After a write the dashboard refetches its list, which carries the pass-rate card: it counts the same set as the tab. */
  onFilterChange?: () => void;
}

export function useStatsFilter({ language, applyPayload, onFilterChange }: UseStatsFilterParams) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One write at a time: the controls dim while it runs, and a fast double tap must not send it twice.
  const sendingRef = useRef(false);

  const send = useCallback(async (act: StatsAction): Promise<boolean> => {
    if (sendingRef.current) return false;
    sendingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(act),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const payload = (await res.json()) as StatsPayload;
      if (!payload?.filter || !Array.isArray(payload.logs)) throw new Error("unexpected payload");
      applyPayload(payload);
      onFilterChange?.();
      return true;
    } catch (err) {
      console.error("Failed to update the stats filter:", err);
      setError(language === "german" ? "Das hat nicht geklappt. Versuch es noch einmal." : "That didn't work. Please try again.");
      return false;
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  }, [language, applyPayload, onFilterChange]);

  return { filterBusy: busy, filterError: error, sendFilter: send };
}

export type UseStatsFilterResult = ReturnType<typeof useStatsFilter>;
