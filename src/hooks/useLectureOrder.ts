"use client";
// concepts · useLectureOrder: his order of a module's lectures in the team library — „Reihenfolge ändern“, a move shown at once, one save per module at a time

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { ConceptTeamLibraryData } from "@/lib/concepts/concept-contract";
import { movedOrder, uploadOrder } from "@/lib/concepts/lecture-order-view";
import { moduleKeyOf } from "@/lib/concepts/library-sync";
import { requestTimeout } from "@/lib/concepts/runde-sync";

// useLayoutEffect on the client (the live mirror is current before the next tap), useEffect during the SSR pass (PP-1, hooks rule 9)
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseLectureOrderParams {
  activeTab: string;
  /** The library's team summary (useConceptLibrary's `team`): the modules' uploads in „VL n“ order. */
  team: ConceptTeamLibraryData | null;
  /** The library's summary read anew (useConceptLibrary's `reload`). */
  reload: () => Promise<void>;
  /** The lecture details read so far (useConceptLibrary's `details`): their „VL n“ of other lectures. */
  details: Readonly<Record<string, unknown>>;
  /** useConceptLibrary's rule for a detail the server changed: an open one read anew quietly, a closed one dropped. */
  staleDetail: (id: string) => void;
  /** The day read anew: it prints „VL n“ too. */
  fetchDeck: () => Promise<void>;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

type Fach = { semester: number; subjectMain: string };

/**
 * Called only by useConceptDesk.ts (hooks rule 2). [owner, 2026-11-18] A module card's „Reihenfolge ändern“ (`ordering`: the
 * module key in that mode, one at a time; leaving the tab ends it) lists its uploads with ↑ ↓; a move (`move`) shows at once
 * (`moved`: module key → his order, VL 1 first, until the summary read after the save has it) and is saved by
 * POST /api/concepts/library/order (`src/lib/concepts/concept-lecture-order.ts`) — one request per module at a time, the
 * newest order sent once the one in flight answered. Then the summary and the day are read anew, and after a saved move
 * every lecture detail read so far (`staleDetail`): they name other lectures by „VL n“. A refusal or no answer drops the
 * shown order and says so: 409 "stale" (an upload came or went meanwhile) asks him to sort again.
 */
export function useLectureOrder({ activeTab, team, reload, details, staleDetail, fetchDeck, addToast, language }: UseLectureOrderParams) {
  const de = language !== "english"; // German unless the account is English
  const [ordering, setOrdering] = useState<string | null>(null);
  const [moved, setMoved] = useState<Readonly<Record<string, readonly string[]>>>({});
  const teamRef = useRef(team), detailsRef = useRef(details);
  useIsoLayoutEffect(() => { teamRef.current = team; detailsRef.current = details; }, [team, details]);
  /** Per module: the order shown (the next move starts from it), the order still to send, a send in flight. */
  const shownRef = useRef(new Map<string, readonly string[]>());
  const dueRef = useRef(new Map<string, { m: Fach; ids: readonly string[] }>());
  const sendingRef = useRef(new Set<string>());

  // His leaving the tab ends the mode (the library arrives folded, useLibraryFold); a save in flight still lands.
  const prevTabRef = useRef(activeTab);
  useEffect(() => {
    if (prevTabRef.current === "library" && activeTab !== "library") setOrdering(null);
    prevTabRef.current = activeTab;
  }, [activeTab]);

  const toggleOrdering = useCallback((key: string) => setOrdering((prev) => (prev === key ? null : key)), []);

  const send = useCallback(async (key: string) => {
    if (sendingRef.current.has(key)) return; // the send in flight takes the newest order once it answered
    sendingRef.current.add(key);
    let refused: string | null = null, saved = false;
    for (let job = dueRef.current.get(key); job; job = dueRef.current.get(key)) {
      dueRef.current.delete(key);
      const body = JSON.stringify({ semester: job.m.semester, subjectMain: job.m.subjectMain, uploadIds: job.ids });
      const status = await fetch("/api/concepts/library/order", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: requestTimeout(globalThis.AbortSignal) })
        .then((res) => res.status, () => 0);
      if (status >= 200 && status < 300) { saved = true; continue; }
      dueRef.current.delete(key);
      refused = status === 409
        ? (de ? "Die Vorlesungen haben sich gerade geändert — sortier bitte nochmal." : "The lectures just changed — please sort them again.")
        : (de ? "Reihenfolge nicht gespeichert — nochmal versuchen" : "Order not saved — try again");
    }
    sendingRef.current.delete(key);
    if (refused) addToast("error", refused);
    // the server's order and „VL n“ everywhere: the summary, then the day; the shown order goes once the summary has it
    await reload();
    void fetchDeck();
    if (saved) for (const id of Object.keys(detailsRef.current)) staleDetail(id);
    if (dueRef.current.has(key) || sendingRef.current.has(key)) return; // a later move is on its way
    shownRef.current.delete(key);
    setMoved((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, [addToast, de, reload, fetchDeck, staleDetail]);

  /** One upload of module `m` one place later (`by` 1: up the list, toward the newest) or earlier (-1). */
  const move = useCallback((m: Fach, uploadId: string, by: 1 | -1) => {
    const key = moduleKeyOf(m);
    const now = shownRef.current.get(key) ?? uploadOrder((teamRef.current?.lectures ?? []).filter((l) => moduleKeyOf(l) === key));
    const next = movedOrder(now, uploadId, by);
    if (next === now) return;
    shownRef.current.set(key, next);
    dueRef.current.set(key, { m, ids: next });
    setMoved((prev) => ({ ...prev, [key]: next }));
    void send(key);
  }, [send]);

  return { ordering, toggleOrdering, moved, move };
}

export type UseLectureOrderResult = ReturnType<typeof useLectureOrder>;
