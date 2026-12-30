"use client";
// concepts · useLectureHall: the Hörsaal page — slides read once, the page per deck, „!“/„?“ marks with an offline outbox, slide keys, full screen, wake lock

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MAX_MARK_CHANGES, afterFlush, clampPage, hallKeyAction, hallOutboxKey, hallPageKey, outboxDeckOf, pageAfter, parseOutbox, parseStoredPage,
  queueChange, toggleChange, withPending, type HallAction, type HallDeckView, type MarkChange, type SlideMark, type SlideMarkKind,
} from "@/lib/concepts/lecture-hall";
import {
  HallLoadError, fullscreenAvailable, keepScreenAwake, openSlideDeck, toggleFullscreen, type HallLoadFailure, type SlideDeck,
} from "@/lib/concepts/lecture-hall-pdf";
import type { WakeLockSentinelLike } from "@/lib/ui/browser-media";

/** localStorage, failing quietly (a private window, a full or blocked store): the hall works without it. */
function readLocal(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writeLocal(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch { /* the outbox lives on in memory until the tab closes */ }
}

/** One PUT of presses: the marks as stored, "drop" when the server will never take them (400/404/422 — so the outbox
 *  cannot jam), null when it should be tried again later (no network, signed out, a server error). */
async function sendMarks(deckId: string, changes: readonly MarkChange[]): Promise<SlideMark[] | "drop" | null> {
  const res = await fetch(`/api/concepts/hall/decks/${encodeURIComponent(deckId)}/marks`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ changes }),
  }).catch(() => null);
  if (!res) return null;
  if (res.ok) return ((await res.json().catch(() => null)) as { marks?: SlideMark[] } | null)?.marks ?? null;
  return res.status === 400 || res.status === 404 || res.status === 422 ? "drop" : null;
}

/** The outboxes of OTHER decks this browser still holds (presses made without network in another lecture), sent one deck
 *  after the other; a stored outbox is removed only while it still reads as what was sent. */
async function sendOtherOutboxes(own: string): Promise<void> {
  let keys: string[] = [];
  try { keys = Object.keys(window.localStorage); } catch { return; }
  for (const key of keys) {
    const deckId = key === own ? null : outboxDeckOf(key);
    const raw = deckId ? readLocal(key) : null;
    const changes = parseOutbox(raw);
    if (!deckId || changes.length === 0) continue;
    const outcome = await sendMarks(deckId, changes.slice(0, MAX_MARK_CHANGES));
    if (outcome === null) return; // no network: the rest waits as well
    if (readLocal(key) === raw) writeLocal(key, changes.length > MAX_MARK_CHANGES ? JSON.stringify(changes.slice(MAX_MARK_CHANGES)) : null);
  }
}

export interface UseLectureHallParams {
  deck: HallDeckView;
  /** The marks on the deck as the page read them. */
  initialMarks: SlideMark[];
}

/**
 * Called only by src/app/hoersaal/[id]/_components/LectureHall.tsx (hooks rule 2). Everything stored in the browser is
 * read once the slides are there (the server render knows none of it): the last page shown, the outbox. A press shows at
 * once, goes into the outbox (localStorage) and out to the server; without network it waits there and leaves on the next
 * press, when the network comes back, or when any hall opens. The slide keys are one document listener
 * (tests/guards/key-listeners.json): ← → ↑ ↓, PageUp/PageDown and Space flip, Home/End jump, „!“ and „?“ mark, F full
 * screen; a focused button keeps Space and Enter for its own click.
 */
export function useLectureHall({ deck, initialMarks }: UseLectureHallParams) {
  const { id: deckId, pdfUrl } = deck;
  const outboxKey = hallOutboxKey(deckId);
  const pageKey = hallPageKey(deckId);

  const [slides, setSlides] = useState<SlideDeck | null>(null);
  const [failure, setFailure] = useState<{ failure: HallLoadFailure; status: number } | null>(null);
  const [page, setPage] = useState(1);
  const [serverMarks, setServerMarks] = useState<SlideMark[]>(initialMarks);
  const [outbox, setOutbox] = useState<MarkChange[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  // The live values the key listener and the flush read (set together with their state, never in render).
  const slidesRef = useRef<SlideDeck | null>(null);
  const pageRef = useRef(1);
  const serverMarksRef = useRef(initialMarks);
  const outboxRef = useRef<MarkChange[]>([]);
  const flushingRef = useRef(false);

  const marks = useMemo(() => withPending(serverMarks, outbox), [serverMarks, outbox]);

  const putOutbox = useCallback((next: MarkChange[]) => {
    outboxRef.current = next;
    setOutbox(next);
    writeLocal(outboxKey, next.length ? JSON.stringify(next) : null);
  }, [outboxKey]);

  /** Sends the outbox until it is empty or the server cannot take it now; one flush at a time, in press order. */
  const flush = useCallback(async () => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      while (outboxRef.current.length > 0 && navigator.onLine) {
        const sent = outboxRef.current.slice(0, MAX_MARK_CHANGES);
        const outcome = await sendMarks(deckId, sent);
        if (outcome === null) break;
        if (outcome !== "drop") {
          serverMarksRef.current = outcome;
          setServerMarks(outcome);
        }
        putOutbox(afterFlush(outboxRef.current, sent));
      }
    } finally {
      flushingRef.current = false;
    }
  }, [deckId, putOutbox]);

  const go = useCallback((target: number) => {
    const d = slidesRef.current;
    if (!d) return;
    const next = clampPage(target, d.pageCount);
    pageRef.current = next;
    setPage(next);
    writeLocal(pageKey, String(next));
  }, [pageKey]);

  const toggleMark = useCallback((kind: SlideMarkKind) => {
    const shown = withPending(serverMarksRef.current, outboxRef.current);
    putOutbox(queueChange(outboxRef.current, toggleChange(shown, pageRef.current, kind, new Date().toISOString())));
    void flush();
  }, [flush, putOutbox]);

  const act = useCallback((action: HallAction) => {
    const d = slidesRef.current;
    if (!d) return;
    if (action === "fullscreen") {
      if (fullscreenAvailable()) toggleFullscreen();
    } else if (action === "stress" || action === "unclear") {
      toggleMark(action);
    } else {
      go(pageAfter(action, pageRef.current, d.pageCount));
    }
  }, [go, toggleMark]);

  // The latest flush for the load effect below, which must not re-run (and read the PDF again) when it changes.
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; }, [flush]);

  // The slides, read once; then what this browser kept for the deck (the page, the outbox), and its first send.
  useEffect(() => {
    const ctrl = new AbortController();
    let opened: SlideDeck | null = null;
    openSlideDeck(pdfUrl, ctrl.signal).then((d) => {
      if (ctrl.signal.aborted) { d.destroy(); return; }
      opened = d;
      slidesRef.current = d;
      pageRef.current = parseStoredPage(readLocal(pageKey), d.pageCount);
      outboxRef.current = parseOutbox(readLocal(outboxKey));
      setPage(pageRef.current);
      setOutbox(outboxRef.current);
      setCanFullscreen(fullscreenAvailable());
      setSlides(d);
      void flushRef.current();
      void sendOtherOutboxes(outboxKey);
    }, (err: unknown) => {
      if (ctrl.signal.aborted) return;
      setFailure(err instanceof HallLoadError ? { failure: err.failure, status: err.status } : { failure: "http", status: 0 });
    });
    return () => {
      ctrl.abort();
      slidesRef.current = null;
      opened?.destroy();
    };
  }, [pdfUrl, pageKey, outboxKey]);

  // The slide keys (one document listener: the hall is the whole page).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if ((e.key === " " || e.key === "Enter") && el?.closest("button, a")) return;
      const action = hallKeyAction(e);
      if (!action) return;
      e.preventDefault();
      act(action);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [act]);

  // Full screen as the browser reports it (Escape leaves it without a key event reaching the page).
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  // Back online: the outbox goes out, and so do the other decks' ones.
  useEffect(() => {
    const retry = () => { void flush(); void sendOtherOutboxes(outboxKey); };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [flush, outboxKey]);

  // The screen stays on while the hall is visible; a hidden tab loses the lock, so it is asked for again on return.
  useEffect(() => {
    let lock: WakeLockSentinelLike | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      void keepScreenAwake().then((l) => { if (gone) void l?.release().catch(() => {}); else lock = l; });
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => {});
    };
  }, []);

  return {
    slides, failure, page, pageCount: slides?.pageCount ?? deck.pageCount, marks, pending: outbox.length, fullscreen,
    canFullscreen, act, go,
  };
}

export type UseLectureHallResult = ReturnType<typeof useLectureHall>;
