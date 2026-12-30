"use client";
// ConceptMockSitting, ConceptMockConfirm: a Probeklausur's sitting — the soft timer, „Übersicht“ to jump, „Abgeben“ — and its confirm row.

import { useId, useState } from "react";
import type { RundeItemStatus } from "@/lib/concepts/runde-state";
import type { RundeView } from "@/lib/concepts/study-views";

/** The items of a sitting he has answered: an answer the score can count — a final one (no chain
 *  step), not void — so the item on screen, whose status reads "current", counts too (the rail's
 *  statuses derive from the same answers: `runde-state.ts › rundeReducer`). Shared with the rail
 *  (`ConceptRundeRail.tsx`), so the grid, the rail and „{n} unbeantwortet“ never disagree. */
export function mockAnsweredIds(runde: Pick<RundeView, "items" | "attempts">): Set<string> {
  const ids = new Set(runde.items.map((i) => i.id));
  return new Set(runde.attempts.filter((a) => a.next === null && a.state !== "void" && ids.has(a.itemId)).map((a) => a.itemId));
}

/** „{n} unbeantwortet“: the sitting's items without an answer, a reported one (void) left out. */
export function mockOpenCount(runde: Pick<RundeView, "items" | "attempts">, statuses: Readonly<Record<string, RundeItemStatus>>): number {
  const answered = mockAnsweredIds(runde);
  return runde.items.filter((i) => !answered.has(i.id) && statuses[i.id] !== "void").length;
}

/** „{mm}:{ss}“ of what is left, whole seconds rounded up (the last second reads 00:01, never 00:00 early). */
export function mockClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export interface ConceptMockSittingProps {
  runde: RundeView;
  /** The item on screen (`RundeState.cursor`): marked in the grid. */
  cursor: string | null;
  /** `RundeState.statuses` (a sealed answer reads "sent", a reported item "void"). */
  statuses: Readonly<Record<string, RundeItemStatus>>;
  /** What is left of the countdown (`useConceptMock › remainingMs`); null: no timer shown. */
  remainingMs: number | null;
  /** Phase "confirmSubmit": the confirm row under the item asks; this row's „Abgeben“ gives way. */
  confirming: boolean;
  language: string;
  /** Jump to an item (`RundeControls.goto`; the reducer moves only while he answers). */
  onGoto: (itemId: string) => void;
  onConfirmSubmit: () => void;
  onCancelSubmit: () => void;
}

/**
 * Book §6.5 „Mock mode“: no verdicts, free navigation, a soft timer. Under the Runde's header:
 * „{mm}:{ss} übrig“ from the server's clock (none without an end) and at zero „Zeit um — abgeben?“,
 * which one polite status says once — the sitting never submits itself (the deck's heal,
 * `src/lib/concepts/concept-mock-submit.ts › settleMocks`, submits one left open past its study day).
 * „Übersicht“ opens a wrapping grid of the item numbers (answered ✓, the one on screen marked); a
 * number jumps there — from the confirm row too, back to work. „Abgeben“ asks first
 * (`ConceptMockConfirm`). Props only: the reducer holds the phase, the hook the timer.
 */
export function ConceptMockSitting({ runde, cursor, statuses, remainingMs, confirming, language, onGoto, onConfirmSubmit, onCancelSubmit }: ConceptMockSittingProps) {
  const de = language !== "english"; // German unless the account is English
  const [overview, setOverview] = useState(false);
  const gridId = useId();
  const answered = mockAnsweredIds(runde);
  const timeUp = remainingMs !== null && remainingMs <= 0;
  const timeUpText = de ? "Zeit um — abgeben?" : "Time's up — submit?";
  // A number in the confirm row's phase goes back to work there (while an answer is on its way the reducer takes no jump).
  const jump = (itemId: string) => {
    if (confirming) onCancelSubmit();
    onGoto(itemId);
  };

  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {remainingMs !== null && (
          <p role="timer" className={`text-[13px] font-semibold tnum ${timeUp ? "text-(--grade-fail-text)" : "text-ink-900"}`}>
            {timeUp ? timeUpText : de ? `${mockClock(remainingMs)} übrig` : `${mockClock(remainingMs)} left`}
          </p>
        )}
        {/* Mounted with the sitting, so the time running out is said once (a status inserted with its text often is not). */}
        <span className="sr-only" role="status" aria-live="polite">{timeUp ? timeUpText : ""}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={overview}
            aria-controls={overview ? gridId : undefined}
            onClick={() => setOverview((o) => !o)}
            className={`h-11 px-3 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer ${overview ? "bg-paper-2 text-ink-900" : "text-ink-600 hover:text-ink-900 hover:bg-paper-2"}`}
          >
            {de ? "Übersicht" : "Overview"}
          </button>
          {!confirming && (
            <button type="button" onClick={() => onConfirmSubmit()} className="btn-secondary btn-md cursor-pointer">
              {de ? "Abgeben" : "Submit"}
            </button>
          )}
        </div>
      </div>

      {overview && (
        <ol id={gridId} aria-label={de ? "Aufgaben der Probeklausur" : "Mock exam questions"} className="mt-3 flex flex-wrap gap-2">
          {runde.items.map((it, i) => {
            const current = it.id === cursor;
            const gone = statuses[it.id] === "void";
            const done = !gone && answered.has(it.id);
            const state = gone ? (de ? "zählt nicht" : "doesn't count") : done ? (de ? "beantwortet" : "answered") : (de ? "offen" : "open");
            return (
              <li key={it.id}>
                <button
                  type="button"
                  aria-current={current ? "step" : undefined}
                  onClick={() => jump(it.id)}
                  className={`tap-target w-11 h-11 rounded-xl inline-flex items-center justify-center gap-0.5 text-[13px] font-semibold tnum transition-colors cursor-pointer ${
                    current ? "bg-ink-900 text-paper-0" : done ? "bg-paper-2 text-ink-900 hover:bg-paper-1" : "border border-(--line) text-ink-600 hover:bg-paper-2"
                  }`}
                >
                  <span className={gone ? "line-through text-ink-300" : undefined}>{i + 1}</span>
                  {done && <span aria-hidden="true" className="text-[11px] leading-none">✓</span>}
                  <span className="sr-only">{` ${state}`}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export interface ConceptMockConfirmProps {
  runde: RundeView;
  statuses: Readonly<Record<string, RundeItemStatus>>;
  /** „Abgeben“ is on its way: busy, it takes no second tap. */
  submitting: boolean;
  language: string;
  onSubmit: () => void;
  /** „Weiter bearbeiten“: back to the item on screen. */
  onCancelSubmit: () => void;
}

/**
 * „{n} unbeantwortet — trotzdem abgeben?“ (with nothing open: „Alles beantwortet — jetzt abgeben?“)
 * with „Abgeben“ and „Weiter bearbeiten“, in the action bar's place under the item, which stays on
 * screen, inert. The Runde focuses the question when the phase opens (`data-mock-confirm`: inside
 * its root, so a plain Enter there stays swallowed); the buttons go busy, never disabled.
 */
export function ConceptMockConfirm({ runde, statuses, submitting, language, onSubmit, onCancelSubmit }: ConceptMockConfirmProps) {
  const de = language !== "english"; // German unless the account is English
  const askId = useId();
  const open = mockOpenCount(runde, statuses);
  const ask = open > 0
    ? (de ? `${open} unbeantwortet — trotzdem abgeben?` : `${open} unanswered — submit anyway?`)
    : (de ? "Alles beantwortet — jetzt abgeben?" : "All answered — submit now?");
  return (
    <div role="group" aria-labelledby={askId} className="mt-6 card-surface p-5 flex flex-col gap-4">
      <p id={askId} tabIndex={-1} data-mock-confirm="" className="text-[15px] font-semibold text-ink-900 outline-none">{ask}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-busy={submitting || undefined}
          aria-disabled={submitting || undefined}
          onClick={() => { if (!submitting) onSubmit(); }}
          className="btn-primary btn-md cursor-pointer aria-disabled:cursor-wait"
        >
          {submitting && <span aria-hidden="true" className="spinner animate-spin shrink-0" />}
          {de ? "Abgeben" : "Submit"}
        </button>
        <button
          type="button"
          aria-disabled={submitting || undefined}
          onClick={() => { if (!submitting) onCancelSubmit(); }}
          className="btn-secondary btn-md cursor-pointer aria-disabled:cursor-wait"
        >
          {de ? "Weiter bearbeiten" : "Keep working"}
        </button>
      </div>
    </div>
  );
}
