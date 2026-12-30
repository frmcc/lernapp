"use client";
// concepts · useHallMemos: a Hörsaal deck's slide memos — started on first opening, asked again while they are written, retried or rewritten

import { useCallback, useEffect, useRef, useState } from "react";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { hallMemosHref, memosPending, type HallMemoAction, type HallMemoView } from "@/lib/concepts/lecture-hall-memo";

/** One request for the memos: the view, or the server's own error text (a status without one gets null). */
async function requestMemos(deckId: string, action: HallMemoAction | null): Promise<{ view: HallMemoView } | { error: string | null }> {
  const res = await fetch(hallMemosHref(deckId), action
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }
    : { cache: "no-store" }).catch(() => null);
  if (!res) return { error: null };
  const body = (await res.json().catch(() => null)) as (HallMemoView & { error?: string }) | null;
  if (res.ok && body && typeof body.state === "string") return { view: body };
  return { error: typeof body?.error === "string" && body.error !== "engine" ? body.error : null };
}

export interface UseHallMemosParams {
  deckId: string;
  /** The memos as the page read them. */
  initialMemos: HallMemoView;
}

/**
 * Called only by src/app/hoersaal/[id]/_components/LectureHall.tsx (hooks rule 2). A deck without memos starts them when
 * the hall opens (docs/concepts-hall.md › "Step 2: Zum Merken"); while they are written the hall asks again every
 * `CONCEPT_POLICY.hall.pollMs` it is visible, and the server kicks a stale drain on that read. The memos are kept in memory
 * once read, so flipping never waits on the network. A start the server refuses (no team engine) is not repeated.
 */
export function useHallMemos({ deckId, initialMemos }: UseHallMemosParams) {
  const [memos, setMemos] = useState<HallMemoView>(initialMemos);
  const [memoError, setMemoError] = useState<string | null>(null);
  const [memoBusy, setMemoBusy] = useState(false);
  const busyRef = useRef(false);

  const send = useCallback(async (action: HallMemoAction | null) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (action) setMemoBusy(true);
    try {
      const out = await requestMemos(deckId, action);
      if ("view" in out) {
        setMemos(out.view);
        setMemoError(null);
      } else if (action) {
        setMemoError(out.error ?? "Die Merktexte ließen sich nicht starten — Netz prüfen und nochmal versuchen.");
      }
    } finally {
      busyRef.current = false;
      if (action) setMemoBusy(false);
    }
  }, [deckId]);

  // The first opening of a deck without memos starts them (once per page view).
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current || initialMemos.state !== "none") return;
    startedRef.current = true;
    void send("start");
  }, [initialMemos.state, send]);

  // While they are being written: ask again while the hall is visible.
  const pending = memosPending(memos);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void send(null);
    }, CONCEPT_POLICY.hall.pollMs);
    return () => window.clearInterval(timer);
  }, [pending, send]);

  const retryMemos = useCallback(() => { void send("retry"); }, [send]);
  const rewriteMemos = useCallback(() => { void send("rewrite"); }, [send]);

  return { memos, memoError, memoBusy, retryMemos, rewriteMemos };
}

export type UseHallMemosResult = ReturnType<typeof useHallMemos>;
