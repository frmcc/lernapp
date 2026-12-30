"use client";
// ConceptRundeRail: the desktop rail during a Runde — a status row per item, and „Neue Ergebnisse“ for the deep grades that landed meanwhile.

import { useState } from "react";
import { mockAnsweredIds } from "@/components/concepts/ConceptMockSitting";
import { familyLabelOf, moduleTag, verdictWordOf } from "@/lib/concepts/concept-labels";
import { answersAt, landedResults, resultLabel } from "@/lib/concepts/runde-results";
import { comesBack, type RundeItemStatus, type RundeState } from "@/lib/concepts/runde-state";
import type { AttemptView, RundeItemView, RundeView } from "@/lib/concepts/study-views";

/** A deep grade's verdict word, as ConceptDeepResult's row says it (D6: never a percentage). */
const wordOf = (v: AttemptView | undefined, de: boolean): string | null => (v?.deep ? verdictWordOf(v, de)?.text ?? null : null);

const STATUS_TEXT: Record<RundeItemStatus, { de: string; en: string }> = {
  open: { de: "offen", en: "open" },
  current: { de: "jetzt", en: "now" },
  right: { de: "richtig", en: "right" },
  again: { de: "kommt nochmal", en: "comes back" },
  sent: { de: "wird bewertet", en: "being graded" },
  graded: { de: "bewertet", en: "graded" },
  ungraded: { de: "nicht bewertet", en: "not graded" },
  void: { de: "zählt nicht", en: "doesn't count" },
};

/** The row's mark: ✓ right, ↻ again, ⧗ sent, ✓/✗ graded, ⚠ ungraded; sage for a pass, clay for a
 *  miss, never amber (the accent is the earned pass's alone). A mark that changes while the rail is up lands
 *  once (polish P6): a pass ✓ presses in as the verdict's check does (`.verdict-stamp`), ↻ ⧗ ✗ ⚠ only fade in
 *  (`.verdict-word`), the dot that moves on and a struck row change still. On mount — a Runde opened or resumed —
 *  nothing moves, so its first render is the plain mark (remembered state, set during render, no effect). */
function StatusMark({ status, pass }: { status: RundeItemStatus; pass: boolean }) {
  const shown = `${status}${pass ? "+" : ""}`;
  const [last, setLast] = useState(shown);
  const [changed, setChanged] = useState(false);
  if (last !== shown) {
    setLast(shown);
    setChanged(true);
  }
  const lands = !changed || status === "open" || status === "current" || status === "void" ? ""
    : status === "right" || (status === "graded" && pass) ? " verdict-stamp" : " verdict-word";
  // keyed by the mark: a later change remounts it, so it lands again
  const box = `w-4 h-4 shrink-0 inline-flex items-center justify-center text-[12px] font-bold leading-none${lands}`;
  switch (status) {
    case "open": return <span key={shown} aria-hidden="true" className={box}><span className="w-1.5 h-1.5 rounded-full border border-ink-300" /></span>;
    case "current": return <span key={shown} aria-hidden="true" className={box}><span className="w-2 h-2 rounded-full bg-ink-900" /></span>;
    case "right": return <span key={shown} aria-hidden="true" className={`${box} text-(--grade-pass-text)`}>✓</span>;
    case "again": return <span key={shown} aria-hidden="true" className={`${box} text-(--grade-fail-text)`}>↻</span>;
    case "sent": return <span key={shown} aria-hidden="true" className={`${box} text-ink-400`}>⧗</span>;
    case "graded": return <span key={shown} aria-hidden="true" className={`${box} ${pass ? "text-(--grade-pass-text)" : "text-(--grade-fail-text)"}`}>{pass ? "✓" : "✗"}</span>;
    case "ungraded": return <span key={shown} aria-hidden="true" className={`${box} text-(--grade-mid)`}>⚠</span>;
    default: return <span key={shown} aria-hidden="true" className={`${box} text-ink-300`}>–</span>;
  }
}

export interface ConceptRundeRailProps {
  state: RundeState;
  language: string;
  openResultId: string | null;
  /** Opens a landed result under the current item (null closes it); the hook posts „seen“ once. */
  onOpenResult: (attemptId: string | null) => void;
  /** A mock sitting's free navigation (book §6.5): its rows jump to their item (`RundeControls.goto`).
   *  A study Runde renders as without it. */
  onGoto?: (itemId: string) => void;
}

/** A mock sitting's rail: one button per item — its number, answered ✓ or open ○, the one on screen
 *  marked — no verdicts, no results (every answer is sealed until „Abgeben“). The reducer jumps only
 *  while he answers, so in „… trotzdem abgeben?“ and while an answer is on its way the rows rest. */
function MockRail({ state, runde, de, onGoto }: { state: RundeState; runde: RundeView; de: boolean; onGoto: (itemId: string) => void }) {
  const answered = mockAnsweredIds(runde);
  const resting = state.phase !== "answering";
  return (
    <div className="card-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="caps-label">{de ? "Übersicht" : "Overview"}</span>
        <span className="text-[11px] font-semibold text-ink-400 tnum">{runde.items.filter((it) => answered.has(it.id)).length}/{runde.items.length}</span>
      </div>
      <ol className="mt-3 flex flex-col gap-1">
        {runde.items.map((it, i) => {
          const current = it.id === state.cursor;
          const gone = state.statuses[it.id] === "void";
          const done = !gone && answered.has(it.id);
          return (
            <li key={it.id}>
              <button
                type="button"
                aria-current={current ? "step" : undefined}
                aria-disabled={resting || undefined}
                onClick={() => { if (!resting) onGoto(it.id); }}
                className={`w-full min-h-11 px-2.5 rounded-xl text-left text-[13px] flex items-center gap-2.5 cursor-pointer aria-disabled:cursor-default transition-colors ${current ? "bg-paper-2 font-semibold text-ink-900" : "text-ink-600 hover:bg-paper-2 hover:text-ink-900"}`}
              >
                {done
                  ? <span aria-hidden="true" className="w-4 h-4 shrink-0 inline-flex items-center justify-center text-[12px] font-bold leading-none text-ink-600">✓</span>
                  : <StatusMark status={gone ? "void" : "open"} pass={false} />}
                <span className={`min-w-0 flex-1 truncate ${gone ? "text-ink-300 line-through" : ""}`}>{de ? `Aufgabe ${i + 1}` : `Question ${i + 1}`}</span>
                <span className="sr-only">{gone ? (de ? "zählt nicht" : "doesn't count") : done ? (de ? "beantwortet" : "answered") : (de ? "offen" : "open")}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Book §6.4/§6.6: during a Runde the right rail (`xl`) is this list. Each row reads
 * `state.statuses` (derived by `runde-state › rundeReducer`, so a chain mid-way stays „current“ and
 * is never „sent“) and names the item by family and module until a grade names its concept
 * (`AttemptView.label.concept`) and the item is done for this Runde; a deep grade adds its verdict word.
 * What is still to come is one row per kind with its count („Kurzfrage × 8“, design pass 2026-12-30): a row
 * per open item was the same word eleven times over; the list grows by a name with every answer.
 * Rows are not links — one item at a time; only „Neue Ergebnisse“ open something. A mock sitting
 * given `onGoto` lists its items as jump buttons instead (`MockRail`).
 */
export function ConceptRundeRail({ state, language, openResultId, onOpenResult, onGoto }: ConceptRundeRailProps) {
  const de = language !== "english"; // German unless the account is English
  const runde = state.runde;
  if (!runde) return null;
  if (onGoto && runde.mode === "mock") return <MockRail state={state} runde={runde} de={de} onGoto={onGoto} />;
  const results = landedResults(state);
  const oneModule = new Set(runde.items.map((it) => moduleTag(it.moduleCode, it.moduleName))).size <= 1;
  const done = runde.items.filter((it) => {
    const s = state.statuses[it.id] ?? "open";
    return s !== "open" && s !== "current";
  }).length;

  // before a grade names it: the family and the module — its name where the code is derived (VIS11-1); [owner, 2026-12-02]
  // the family alone where the whole Runde is one module (its header names it)
  const kindOf = (it: RundeItemView) => [familyLabelOf(it, de), oneModule ? null : moduleTag(it.moduleCode, it.moduleName)].filter(Boolean).join(" · ");
  const isOpen = (it: RundeItemView) => (state.statuses[it.id] ?? "open") === "open";
  const ahead = new Map<string, number>();
  for (const it of runde.items) if (isOpen(it)) ahead.set(kindOf(it), (ahead.get(kindOf(it)) ?? 0) + 1);

  return (
    <div className="card-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="caps-label">{de ? "Diese Runde" : "This round"}</span>
        <span className="text-[11px] font-semibold text-ink-400 tnum">{done}/{runde.items.length}</span>
      </div>
      <ol className="mt-3 flex flex-col gap-2">
        {runde.items.filter((it) => !isOpen(it)).map((it) => {
          const status = state.statuses[it.id] ?? "open";
          const answers = answersAt(state, it.id);
          const latest = answers[answers.length - 1];
          const pass = latest?.countsAs === "correct" || latest?.countsAs === "weak";
          const word = status === "graded" ? wordOf(latest, de) : null;
          // The concept only once the item is done for this Runde: a requeued quick item would show
          // its answer beside its own question (a term's concept is often its key).
          const named = status !== "current" && !comesBack(state, it.id) ? latest?.label.concept : null;
          const name = named ?? kindOf(it);
          return (
            <li key={it.id} aria-current={status === "current" ? "step" : undefined} className="flex items-center gap-2.5 min-w-0 text-[13px] leading-snug">
              <StatusMark status={status} pass={pass} />
              <span className={`min-w-0 flex-1 truncate ${status === "current" ? "font-semibold text-ink-900" : status === "void" ? "text-ink-300 line-through" : "text-ink-600"}`}>{name}</span>
              {word && <span className="shrink-0 text-[12px] text-ink-400">{word}</span>}
              <span className="sr-only">{de ? STATUS_TEXT[status].de : STATUS_TEXT[status].en}</span>
            </li>
          );
        })}
        {[...ahead].map(([kind, n]) => (
          <li key={kind} className="flex items-center gap-2.5 min-w-0 text-[13px] leading-snug">
            <StatusMark status="open" pass={false} />
            <span className="min-w-0 truncate text-ink-600">{kind}</span>
            {n > 1 && <span className="shrink-0 text-ink-400 tnum">× {n}</span>}
            <span className="sr-only">{de ? STATUS_TEXT.open.de : STATUS_TEXT.open.en}</span>
          </li>
        ))}
      </ol>
      {results.length > 0 && (
        <div className="mt-4 pt-4 border-t border-(--hairline)">
          <p className="caps-label mb-2">{de ? "Neue Ergebnisse" : "New results"}</p>
          <ul className="flex flex-col gap-1">
            {results.map((v) => {
              const open = openResultId === v.id;
              const word = wordOf(v, de);
              return (
                <li key={v.id}>
                  {/* A disclosure of the result under the current item (P10R2-UI-04), as the day's „Ansehen“. */}
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={open && v.deep ? `concept-result-${v.id}` : undefined}
                    onClick={() => onOpenResult(open ? null : v.id)}
                    className={`w-full min-h-11 px-2.5 rounded-xl text-left text-[13px] flex items-center gap-2 cursor-pointer transition-colors ${open ? "bg-paper-2 text-ink-900" : "text-ink-600 hover:bg-paper-2 hover:text-ink-900"}`}
                  >
                    <span className="min-w-0 flex-1 truncate">{resultLabel(v, de)}</span>
                    <span className="shrink-0 text-[12px] text-ink-400">
                      {word ?? (de ? "nicht bewertet" : "not graded")}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
