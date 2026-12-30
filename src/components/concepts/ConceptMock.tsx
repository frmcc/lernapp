"use client";
// ConceptMockPredict, ConceptMockResult: a Probeklausur's forecast before the sitting and its result after „Abgeben“ (book §6.5).

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowPathIcon, MinusIcon, PlusIcon } from "@heroicons/react/24/outline";
import { ConceptDeepResult } from "@/components/concepts/ConceptDeepResult";
import { EXAM_FORMAT_LABEL, label, moduleTag } from "@/lib/concepts/concept-labels";
import { OWNS_ENTER_SELECTOR } from "@/lib/concepts/runde-keys";
import { resultName, ungradedIdsOf } from "@/lib/concepts/runde-results";
import { DEEP_FAMILIES, type AttemptActions, type TrustForm } from "@/lib/concepts/runde-state";
import type { AttemptView, RundeView } from "@/lib/concepts/study-views";
import { fmtPercent } from "@/lib/ui/format";

/** The forecast's scale: 0–100 % in steps of 5. Nothing is chosen before his first press, which
 *  lands in the middle — a default would anchor the very estimate the result compares against. */
export const FORECAST_STEP = 5;
export const FORECAST_FIRST = 50;

/** The forecast after one press of −/+ (`dir`): the middle from nothing, else a step within 0–100. */
export function forecastStep(value: number | null, dir: -1 | 1): number {
  if (value === null) return FORECAST_FIRST;
  return Math.min(100, Math.max(0, value + dir * FORECAST_STEP));
}

/** His forecast against the result in points, as the result reads it: „Punktgenau.“ within 3,
 *  else over- or underestimated by the whole points between the two shown percentages. */
export function forecastGap(predicted: number, score: number): { kind: "exact" | "over" | "under"; points: number } {
  const d = Math.round(predicted) - Math.round(score);
  return { kind: Math.abs(d) <= 3 ? "exact" : d > 0 ? "over" : "under", points: Math.abs(d) };
}

/** The gap as the result says it: „Punktgenau.“, else „Du hast dich um {d} Punkte über-/unterschätzt.“
 *  (one point: „1 Punkt“). */
export function forecastGapText(gap: ReturnType<typeof forecastGap>, de: boolean): string {
  if (gap.kind === "exact") return de ? "Punktgenau." : "Spot on.";
  const n = gap.points;
  const by = de ? `${n} ${n === 1 ? "Punkt" : "Punkte"}` : `${n} ${n === 1 ? "point" : "points"}`;
  if (gap.kind === "over") return de ? `Du hast dich um ${by} überschätzt.` : `You overestimated by ${by}.`;
  return de ? `Du hast dich um ${by} unterschätzt.` : `You underestimated by ${by}.`;
}

/** A sitting's written answers (deep and integration — a chain never sits in a mock): per item the
 *  one the score counts (his latest that is not void), in the sitting's order. */
export function mockDeepAnswers(runde: Pick<RundeView, "items" | "attempts">): AttemptView[] {
  const latest = new Map<string, AttemptView>();
  for (const a of runde.attempts) if (a.next === null && a.state !== "void" && DEEP_FAMILIES.has(a.label.family)) latest.set(a.itemId, a);
  return runde.items.flatMap((i) => latest.get(i.id) ?? []);
}

/** The sitting's answers left ungraded that its written list does not show (a written one offers its own „erneut
 *  bewerten“): a typed short answer, list, statement's reason or calculation whose grade failed or was stopped. Each holds
 *  the result „vorläufig“ until it is graded again (`concept-attempts.ts › regradeAttempt` takes a submitted sitting's
 *  answer; bug sweep #41). */
export function mockUngradedIds(runde: Pick<RundeView, "items" | "attempts">): string[] {
  const written = new Set(mockDeepAnswers(runde).map((a) => a.id));
  return ungradedIdsOf(runde).filter((id) => !written.has(id));
}

/** The forecast's and the result's root key: a plain Enter that no control owns (OWNS_ENTER_SELECTOR)
 *  and that is not typed in a field is prevented (born so v1's dashboard Enter, removed 2026-11-29, never
 *  started a review from these screens). True when it prevented one. */
export function swallowStrayEnter(e: Pick<KeyboardEvent<HTMLElement>, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "defaultPrevented" | "target" | "preventDefault">): boolean {
  if (e.defaultPrevented || e.key !== "Enter" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
  const t = e.target as { matches?: (selector: string) => boolean; tagName?: string; isContentEditable?: boolean } | null;
  const owned = typeof t?.matches === "function" && t.matches(OWNS_ENTER_SELECTOR);
  const typed = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || !!t.isContentEditable);
  if (owned || typed) return false;
  e.preventDefault();
  return true;
}

/** The screen's root takes the focus when it opens (inside it, Enter stays swallowed; ConceptDesk's
 *  `refocusRundeSoon` finds it by `data-runde-root`). */
function useRootFocus() {
  const rootRef = useRef<HTMLElement>(null);
  useEffect(() => { rootRef.current?.focus({ preventScroll: true }); }, []);
  return rootRef;
}

export interface ConceptMockPredictProps {
  /** The mock's planned day (ISO); before it the forecast says it means less. null: no day. */
  mockDay: string | null;
  /** His study day (ISO, `concept-contract.ts › studyDayIso`). */
  today: string;
  language: string;
  /** „Los geht's“ is on its way: busy, it takes no second tap. */
  starting: boolean;
  onStart: (predicted: number) => void;
  /** „Zurück“: the day view (the Runde's pause). */
  onCancel: () => void;
}

/**
 * Book §6.5: before a Probeklausur he says what he expects — a 0–100 stepper in steps of 5 with no
 * default (`forecastStep`); „Los geht's“ only once he chose, „früher als geplant — die Prognose ist
 * weniger aussagekräftig“ before the planned day (he may start any day). The stepper is a spinbutton:
 * ↑/→ and ↓/← step, Home 0 %, End 100 %; its −/+ never go disabled under the focus (aria-disabled).
 */
export function ConceptMockPredict({ mockDay, today, language, starting, onStart, onCancel }: ConceptMockPredictProps) {
  const de = language !== "english"; // German unless the account is English
  const rootRef = useRootFocus();
  const promptId = useId();
  const [value, setValue] = useState<number | null>(null);
  const pct = (v: number) => fmtPercent(v, de ? "german" : "english");
  const early = !!mockDay && mockDay > today;
  const onSpinKey = (e: KeyboardEvent<HTMLElement>) => {
    const k = e.key;
    const to = k === "ArrowUp" || k === "ArrowRight" ? forecastStep(value, 1) : k === "ArrowDown" || k === "ArrowLeft" ? forecastStep(value, -1)
      : k === "Home" ? 0 : k === "End" ? 100 : null;
    if (to === null || e.altKey || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    setValue(to);
  };
  const stepButton = (dir: -1 | 1) => {
    const atEnd = value === (dir < 0 ? 0 : 100);
    return (
      <button
        type="button"
        aria-label={dir < 0 ? (de ? "5 Prozentpunkte weniger" : "5 points lower") : (de ? "5 Prozentpunkte mehr" : "5 points higher")}
        aria-disabled={atEnd || undefined}
        onClick={() => { if (!atEnd) setValue((v) => forecastStep(v, dir)); }}
        className="btn-secondary btn-md btn-sq shrink-0 cursor-pointer aria-disabled:opacity-40 aria-disabled:cursor-not-allowed"
      >
        {dir < 0 ? <MinusIcon aria-hidden="true" className="w-4 h-4" strokeWidth={2} /> : <PlusIcon aria-hidden="true" className="w-4 h-4" strokeWidth={2} />}
      </button>
    );
  };

  return (
    <section ref={rootRef} data-runde-root="" role="region" aria-label={de ? "Probeklausur" : "Mock exam"} tabIndex={-1} className="outline-none" onKeyDown={(e) => { swallowStrayEnter(e); }}>
      <div className="card-surface-elevated p-6 md:p-8 flex flex-col gap-6">
        <div>
          <p className="caps-label mb-2">{de ? "Probeklausur" : "Mock exam"}</p>
          <h2 id={promptId} className="font-display text-[24px] sm:text-[28px] tracking-[-0.02em] leading-[1.15] text-ink-900" style={{ fontWeight: 470 }}>
            {de ? "Bevor du startest: Wie viel Prozent der Punkte erwartest du?" : "Before you start: what share of the points do you expect?"}
          </h2>
          {early && (
            <p className="mt-2 text-[13px] leading-relaxed text-ink-600">
              {de ? "früher als geplant — die Prognose ist weniger aussagekräftig" : "earlier than planned — the forecast means less"}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          {stepButton(-1)}
          <div
            role="spinbutton"
            tabIndex={0}
            aria-labelledby={promptId}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={value ?? undefined}
            aria-valuetext={value === null ? (de ? "noch nicht gewählt" : "not chosen yet") : pct(value)}
            onKeyDown={onSpinKey}
            className="input-inset min-w-[6.5rem] h-11 px-4 inline-flex items-center justify-center font-display text-[22px] leading-none text-ink-900 tnum"
          >
            {value === null ? "—" : pct(value)}
          </div>
          {stepButton(1)}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={value === null}
            aria-busy={starting || undefined}
            aria-disabled={starting || undefined}
            onClick={() => { if (!starting && value !== null) onStart(value); }}
            className="btn-primary btn-md cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed aria-disabled:cursor-wait"
          >
            {starting && <span aria-hidden="true" className="spinner animate-spin shrink-0" />}
            {de ? "Los geht's" : "Start"}
          </button>
          <button type="button" onClick={() => onCancel()} className="btn-secondary btn-md cursor-pointer">
            {de ? "Zurück" : "Back"}
          </button>
        </div>
      </div>
    </section>
  );
}

export interface ConceptMockResultProps {
  /** The submitted sitting: `mockResult` set, its answers unsealed (grades fill in as they land). */
  runde: RundeView;
  language: string;
  /** The result opened from elsewhere too (a toast's „Ansehen“): open here. */
  openResultId: string | null;
  actions: AttemptActions;
  trust: TrustForm | null;
  /** Opens a written answer's result (null closes it); the hook posts „seen“ once. */
  onOpenResult: (attemptId: string | null) => void;
  /** „Zur Übersicht“: the day view. */
  onBack: () => void;
}

/**
 * Book §6.5: „Ergebnis {p} %“ — „vorläufig — {n} Antworten in Bewertung“ while grades are out (a
 * score not there yet shows only that line) —, his forecast beside it and, once settled, how far off
 * it was („Punktgenau.“ within 3 points: `forecastGap`, `forecastGapText`); the share per exam
 * format („—“ while one is open), the weak spots that come into his Runden from tomorrow, „{k} nicht
 * bewertet — erneut bewerten“ for the other answers left ungraded (`mockUngradedIds`), the written
 * answers as P10's ConceptDeepResult (open state from the desk), „Zur Übersicht“.
 */
export function ConceptMockResult({ runde, language, openResultId, actions, trust, onOpenResult, onBack }: ConceptMockResultProps) {
  const de = language !== "english"; // German unless the account is English
  const rootRef = useRootFocus();
  const r = runde.mockResult;
  const pct = (v: number) => fmtPercent(v, de ? "german" : "english");
  const moduleShown = moduleTag(runde.moduleCode, runde.moduleName);
  const written = mockDeepAnswers(runde);
  const ungraded = mockUngradedIds(runde);
  const gap = r && r.score !== null && !r.provisional ? forecastGap(r.predicted, r.score) : null;
  const toggle = (id: string, open: boolean) => {
    onOpenResult(open ? null : id);
    // closing a result whose appeal editor is open closes the editor with it (it holds nothing then)
    if (open && trust?.kind === "appeal" && trust.attemptId === id) actions.closeTrust();
  };

  return (
    <section
      ref={rootRef}
      data-runde-root=""
      role="region"
      aria-label={`${de ? "Ergebnis der Probeklausur" : "Mock exam result"} ${moduleShown}`.trim()}
      tabIndex={-1}
      className="outline-none"
      onKeyDown={(e) => { swallowStrayEnter(e); }}
    >
      <div className="card-surface-elevated p-6 md:p-8 flex flex-col gap-6">
        <div>
          <p className="caps-label mb-2">{[moduleShown, de ? "Probeklausur" : "Mock exam"].filter(Boolean).join(" · ")}</p>
          {r && r.score !== null && (
            <h2 className="font-display text-[28px] sm:text-[32px] tracking-[-0.02em] leading-[1.1] text-ink-900 tnum" style={{ fontWeight: 470 }}>
              {de ? `Ergebnis ${pct(r.score)}` : `Result ${pct(r.score)}`}
            </h2>
          )}
          <div className="mt-2.5 flex flex-col gap-1 text-[13px] leading-relaxed text-ink-600 tnum">
            {r?.provisional && (
              <p>
                {de
                  ? `vorläufig — ${r.openPending} ${r.openPending === 1 ? "Antwort" : "Antworten"} in Bewertung`
                  : `provisional — ${r.openPending} ${r.openPending === 1 ? "answer" : "answers"} being graded`}
              </p>
            )}
            {r && r.score !== null && (
              <p>{de ? `Deine Prognose: ${pct(r.predicted)} · Ergebnis: ${pct(r.score)}` : `Your forecast: ${pct(r.predicted)} · Result: ${pct(r.score)}`}</p>
            )}
            {gap && <p className="font-semibold text-ink-900">{forecastGapText(gap, de)}</p>}
          </div>
        </div>

        {r && r.byFormat.length > 0 && (
          <div>
            <p className="caps-label mb-2">{de ? "Nach Aufgabenformat" : "By item format"}</p>
            <ul className="flex flex-col gap-1.5 text-[13px]">
              {r.byFormat.map((f) => (
                <li key={f.format} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-ink-600">{label(EXAM_FORMAT_LABEL, f.format, de)}</span>
                  <span className="shrink-0 font-semibold text-ink-900 tnum">{f.pct === null ? "—" : pct(f.pct)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {r && r.weak.length > 0 && (
          <div>
            <p className="text-[13px] font-semibold text-ink-900">
              {de ? "Schwache Stellen — kommen ab morgen in deine Runden" : "Weak spots — in your rounds from tomorrow"}
            </p>
            <ul className="mt-1.5 flex flex-col gap-1 text-[13px] leading-relaxed text-ink-600">
              {r.weak.map((w) => <li key={w.conceptId}>{w.name}</li>)}
            </ul>
          </div>
        )}

        {ungraded.length > 0 && (
          <div>
            <button type="button" onClick={() => { for (const id of ungraded) actions.regrade(id); }} className="btn-secondary btn-md cursor-pointer">
              <ArrowPathIcon aria-hidden="true" className="w-4 h-4 text-ink-400" strokeWidth={1.8} />
              {de ? `${ungraded.length} nicht bewertet — erneut bewerten` : `${ungraded.length} not graded — grade again`}
            </button>
          </div>
        )}

        {written.length > 0 && (
          <div className="flex flex-col gap-3">
            <p className="caps-label">{de ? "Tiefenfragen" : "Deep questions"}</p>
            {written.map((a) => {
              const open = openResultId === a.id;
              return (
                <ConceptDeepResult
                  key={a.id}
                  attempt={a}
                  deep={a.deep}
                  label={resultName(a, runde.items, de)}
                  language={language}
                  open={open}
                  onToggle={a.deep ? () => toggle(a.id, open) : undefined}
                  actions={actions}
                  trust={trust}
                />
              );
            })}
          </div>
        )}

        <div>
          <button type="button" onClick={() => onBack()} className="btn-secondary btn-md cursor-pointer">
            {de ? "Zur Übersicht" : "Back to overview"}
          </button>
        </div>
      </div>
    </section>
  );
}
