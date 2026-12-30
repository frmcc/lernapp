"use client";
// ConceptRundeHeader, ConceptRundeLine, ConceptRundeChips: the Runde's header („Pause“, module line, count, results pill, report menu), its line and chips.

import { useState, type ReactNode } from "react";
import { ChevronLeftIcon } from "@heroicons/react/24/outline";

/** „{i} von {n}“ ticks (polish P6): each time {i} steps up while the header is up, the new number rises in with its card
 *  (`.tab-panel-in`, keyed by it; „von {n}“ stands still). The first number, and one that steps down (an early end's summary
 *  counts only the answered), stand still and render as today's one text (remembered state, set during render, no effect). */
function Count({ i, rest }: { i: number; rest: string }) {
  const [last, setLast] = useState(i);
  const [up, setUp] = useState(false);
  if (last !== i) {
    setLast(i);
    setUp(i > last);
  }
  if (!up) return `${i}${rest}`;
  return <><span key={i} className="inline-block tab-panel-in">{i}</span>{rest}</>;
}

export interface ConceptRundeHeaderProps {
  language: string;
  /** „Pause“ (aria „Runde pausieren“): back to the day view; the server keeps the Runde. */
  onPause: () => void;
  /** The module as he knows it (`concept-labels.ts › moduleTag`: never a derived „S:“ key). */
  moduleShown: string;
  /** After the module, each as „ · {part}“: the family, the lecture, the concept (book §6.5 header
   *  rule) — a mock sitting's „Probeklausur“. */
  parts: readonly string[];
  /** „{i} von {n}“ and „+{k} nochmal“ (`runde-results.ts › progressOf`); null shows neither. */
  progress: { i: number; n: number; again: number } | null;
  /** Deep results landed while he answers: below xl the pill „{n} Ergebnis(se)“ (0 hides it). */
  results: number;
  /** The results section under the item is open (`concept-runde-results`). */
  resultsShown: boolean;
  onToggleResults: () => void;
  /** „⋯“ before an answer (`ConceptTrust.tsx › ConceptReportMenu`) while an item is on screen. */
  report: ReactNode;
  /** The line under the header (`ConceptRundeLine`, polish P7), last in it; absent: none. */
  line?: ReactNode;
}

/**
 * Book §6.5 „Header“, left → right: „Pause“ · the module line · „{i} von {n}“ (+ „+{k} nochmal“) ·
 * the results pill (below xl its one toggle) · the report menu; under them the line (polish P7). Moved verbatim out of
 * `ConceptRunde.tsx` (P13, along the size cap): the Runde decides the parts, the progress, which
 * results are shown and when the menu is there; this file only lays them out.
 */
export function ConceptRundeHeader({ language, onPause, moduleShown, parts, progress, results, resultsShown, onToggleResults, report, line }: ConceptRundeHeaderProps) {
  const de = language !== "english"; // German unless the account is English
  return (
    // flex-wrap: the report menu's open form takes a line of its own under the header. Below sm the
    // module line takes the second row (progress and the pill would squeeze it to „…“).
    <header className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-3 mb-3 min-w-0">
      <button
        type="button"
        onClick={() => onPause()}
        aria-label={de ? "Runde pausieren" : "Pause round"}
        className="btn-ghost is-bar is-edge-icon max-sm:mr-auto shrink-0"
      >
        <ChevronLeftIcon className="w-4 h-4" strokeWidth={2} />
        Pause
      </button>
      <p className="min-w-0 flex-1 max-sm:order-1 max-sm:basis-full truncate text-[13px] text-ink-600">
        <span className="font-semibold text-ink-900">{moduleShown}</span>
        {parts.map((p, i) => <span key={i}>{` · ${p}`}</span>)}
      </p>
      {progress && (
        <p className="shrink-0 text-[12px] font-semibold text-ink-400 tnum">
          <Count i={progress.i} rest={de ? ` von ${progress.n}` : ` of ${progress.n}`} />
          {progress.again > 0 && <span className="text-ink-600">{de ? ` · +${progress.again} nochmal` : ` · +${progress.again} again`}</span>}
        </p>
      )}
      {results > 0 && (
        <button
          type="button"
          aria-expanded={resultsShown}
          aria-controls={resultsShown ? "concept-runde-results" : undefined}
          onClick={onToggleResults}
          className="xl:hidden tap-target shrink-0 inline-flex items-center h-[30px] px-3 rounded-[10px] bg-paper-2 text-[12px] font-semibold text-ink-900 tnum cursor-pointer"
        >
          {de ? `${results} ${results === 1 ? "Ergebnis" : "Ergebnisse"}` : `${results} ${results === 1 ? "result" : "results"}`}
        </button>
      )}
      {report}
      {line}
    </header>
  );
}

/**
 * How far through the Runde he is, under its header at full width (polish P7) — on a phone, below xl and in the Fokusmodus
 * the only progress besides „{i} von {n}“, which already says it to a reader (so aria-hidden). Ink on the progress track,
 * 2 px, filled by `transform: scaleX` alone and eased by `.runde-line`'s transition (`--dur-base`, `--ease-cinematic`;
 * reduced motion: at once). `through` is `runde-results.ts › throughOf`; it holds the furthest it reached (state set during
 * render, no effect), so a grade landing as a miss or a RETRY appended later never pulls it back. Keyed by the Runde.
 */
export function ConceptRundeLine({ through }: { through: number }) {
  const [furthest, setFurthest] = useState(through);
  if (through > furthest) setFurthest(through);
  const shown = Math.min(1, Math.max(furthest, through));
  return (
    // order-2: after the module line, which takes a row of its own below sm; before the report form there
    <div aria-hidden="true" className="runde-line basis-full order-2">
      <div style={{ transform: `scaleX(${Number(shown.toFixed(4))})` }} />
    </div>
  );
}

export interface ConceptRundeChipsProps {
  /** The item's chips (book §6.4, App. A „chips“): „Neu“, „noch {k}× richtig“, „Klausurformat“,
   *  „Auffrischung“, the relearn label — a micro miss's „Kommt nochmal …“ in clay (`miss`). */
  chips: readonly { text: string; miss?: boolean }[];
  /** „Erst ansehen“ on an intake item (a study exposure, `RundeControls.study`); absent: no button. */
  onLookFirst?: () => void;
  /** Phase checking: „Erst ansehen“ keeps its focus and takes no tap (aria-disabled, never disabled). */
  busy: boolean;
  /** Above a quick item's verdict: the row as it stood while he answered keeps its place, hidden from eye,
   *  tap and reader (polish P1), so the card does not jump up when the verdict lands. */
  held?: boolean;
  language: string;
}

/** The row under the header: the item's chips and „Erst ansehen“, nothing when neither is there.
 *  Moved verbatim out of `ConceptRunde.tsx` with the header (P13, along the size cap). */
export function ConceptRundeChips({ chips, onLookFirst, busy, held = false, language }: ConceptRundeChipsProps) {
  const de = language !== "english"; // German unless the account is English
  if (chips.length + (onLookFirst ? 1 : 0) === 0) return null;
  return (
    // tab-panel-in: keyed by item in ConceptRunde, the row rises in with its card once (polish P2)
    <div aria-hidden={held || undefined} className={`flex flex-wrap items-center gap-2 mb-4 tab-panel-in${held ? " invisible" : ""}`}>
      {chips.map((c) => (
        <span key={c.text} className={`pill pill-soft${c.miss ? " pill-fail" : ""}`}>
          {c.text}
        </span>
      ))}
      {onLookFirst && (
        <button
          type="button"
          aria-disabled={busy || undefined}
          onClick={() => { if (!busy) onLookFirst(); }}
          className="tap-target inline-flex items-center h-6 px-2.5 rounded-full border border-(--line) text-[11px] font-semibold text-ink-900 hover:bg-paper-2 transition-colors cursor-pointer"
        >
          {de ? "Erst ansehen" : "Look first"}
        </button>
      )}
    </div>
  );
}
