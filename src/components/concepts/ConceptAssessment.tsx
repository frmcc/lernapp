"use client";
// ConceptAssessment, ConceptOutcomeStrip: the inline "Bewerten" result — counts, per-concept outcomes, one TaskReviewCard per graded question, the summary.

import { useMemo } from "react";
import { ArrowPathIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { FeedbackBody } from "@/components/grading/FeedbackBody";
import { TaskReviewCard } from "@/components/grading/TaskReviewCard";
import type { ConceptAssessmentState } from "@/hooks/useConceptGrading";
import type { ConceptBatchQuestionView, ConceptOutcomeView } from "@/lib/concepts/concept-contract";

export interface ConceptAssessmentProps {
  assessment: ConceptAssessmentState;
  language: string;
  /** Berlin yyyy-mm-dd "today" (deck.today), for the relative-day text below. */
  today: string;
  onClose: () => void;
  /** Also the retry after `failed` (openConceptBatch re-fetches this batchId). */
  onRetry: (batchId: string) => void;
}

/** yyyy-mm-dd of a date's Berlin calendar day — v2 dates are stored as
 *  22:00/23:00 UTC of the PREVIOUS day, so a plain local read can misdate them. */
function berlinDayKey(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" });
}
function daysBetweenBerlin(fromKey: string, toIso: string): number {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const toKey = berlinDayKey(toIso);
  const [ty, tm, td] = toKey.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}
function relativeDay(days: number, de: boolean): string {
  if (days <= 0) return de ? "heute" : "today";
  if (days === 1) return de ? "morgen" : "tomorrow";
  return de ? `in ${days} Tagen` : `in ${days} days`;
}
function fmtNextDate(iso: string, de: boolean): string {
  return new Date(iso).toLocaleDateString(de ? "de-DE" : "en-GB", { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "numeric" });
}

/** One concept's line — dates and relative gaps only, never the next question's text. */
function describeOutcome(o: ConceptOutcomeView, de: boolean, today: string): string {
  if (o.outcome === null) return de ? "wartet auf die zweite Frage" : "waiting on the second question";
  if (o.outcome === "lapse") {
    const rel = o.nextDate ? ` ${relativeDay(daysBetweenBerlin(today, o.nextDate), de)}` : "";
    return de ? `Wiederholen${rel} — zurück zur Basis` : `Repeat${rel} — back to basics`;
  }
  const before = o.before.level;
  const after = o.after?.level ?? before;
  const levelText = after !== before ? `${de ? "Stufe" : "Level"} ${before} → ${after}` : `${de ? "Stufe" : "Level"} ${before}`;
  const nextText = o.nextDate ? `${de ? "nächste Frage" : "next question"} ${fmtNextDate(o.nextDate, de)}` : "";
  return [levelText, nextText].filter(Boolean).join(" · ");
}

export function ConceptOutcomeStrip({ outcomes, language, today }: { outcomes: ConceptOutcomeView[]; language: string; today: string }) {
  const de = language !== "english"; // German unless the account is English
  if (outcomes.length === 0) return null;
  return (
    <ul className="flex flex-col gap-3 text-[13px]">
      {outcomes.map((o) => (
        <li key={o.conceptId} className="flex flex-col gap-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-semibold text-ink-900">{o.conceptName}</span>
            <span className="text-ink-600">{describeOutcome(o, de, today)}</span>
            {o.examPulled && (
              <span className="text-[11px] font-semibold text-(--accent-text-strong)">{de ? "Klausur-Auffrischung" : "exam refresh"}</span>
            )}
            {o.leech && <span className="text-[11px] font-semibold text-(--grade-fail-text)">{de ? "hartnäckig" : "persistent"}</span>}
          </div>
          {o.promoted.map((p) => (
            <p key={p.conceptId} className="text-[12px] text-ink-400">
              {p.name} — {de ? "wird ab morgen mitgelernt" : "joins the ladder tomorrow"}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** The scribble (if any) as a data URL — matching the label the grader was given. */
function sketchOf(q: ConceptBatchQuestionView): string | undefined {
  const scribble = q.sketches.find((s) => /skizze|sketch/i.test(s.label));
  return scribble ? `data:${scribble.mimeType};base64,${scribble.data}` : undefined;
}

/** The assessment's one-line state: its heading once the grades are final, and what the
 *  desk's live region speaks. A "grading" batch is before commit A: nothing graded yet
 *  (its questions read "open"), so it is still pending, never "0 bewertet". */
export function assessmentStatusText(assessment: ConceptAssessmentState, de: boolean): string {
  const view = assessment.view;
  if (!view || view.status === "grading") {
    if (assessment.failed) return de ? "Ergebnis konnte nicht geladen werden." : "The result could not be loaded.";
    return de ? "Wird bewertet…" : "Grading…";
  }
  const up = view.outcomes.filter((o) => o.outcome === "up" || o.outcome === "skip" || o.outcome === "maintain").length;
  const repeat = view.outcomes.filter((o) => o.outcome === "lapse" || o.outcome === "relearned").length;
  const notGraded = view.questions.filter((q) => q.status !== "graded").length;
  return [
    `${view.gradedCount} ${de ? "bewertet" : "graded"}`,
    up > 0 ? `${up} ↑` : null,
    repeat > 0 ? `${repeat} ↻` : null,
    notGraded > 0 ? `${notGraded} ${de ? "nicht bewertet" : "not graded"}` : null,
  ].filter(Boolean).join(" · ");
}

export function ConceptAssessment({ assessment, language, today, onClose, onRetry }: ConceptAssessmentProps) {
  const de = language !== "english"; // German unless the account is English
  // Before commit A the batch view lists every question as "open": show it as pending.
  const view = assessment.view && assessment.view.status !== "grading" ? assessment.view : null;

  // The two weakest graded questions open by default (nulls sort last — never scored yet).
  const weakestIds = useMemo(() => {
    if (!view) return new Set<string>();
    const graded = view.questions.filter((q) => q.status === "graded");
    return new Set([...graded].sort((a, b) => (a.mastery ?? 101) - (b.mastery ?? 101)).slice(0, 2).map((q) => q.id));
  }, [view]);

  return (
    <section className="mb-8 card-surface-elevated p-6 md:p-8">
      {!view ? (
        <div className="flex items-center gap-3 py-4">
          {assessment.failed ? (
            <>
              <ExclamationTriangleIcon className="w-5 h-5 text-(--grade-fail-accent) shrink-0" strokeWidth={1.6} />
              <div className="flex-1">
                <p className="text-sm text-ink-900">{de ? "Ergebnis konnte nicht geladen werden." : "The result could not be loaded."}</p>
                <button type="button" onClick={() => onRetry(assessment.batchId)} className="mt-2 text-[13px] font-semibold text-(--accent-text-strong) cursor-pointer">
                  {de ? "Erneut versuchen" : "Try again"}
                </button>
              </div>
            </>
          ) : (
            <>
              <ArrowPathIcon className="w-5 h-5 text-ink-400 animate-spin shrink-0" strokeWidth={1.6} />
              <p className="text-sm text-ink-600">{de ? "Wird bewertet…" : "Grading…"}</p>
            </>
          )}
        </div>
      ) : (
        <>
          <h2 className="font-display text-[22px] text-ink-900" style={{ fontWeight: 480 }}>
            {assessmentStatusText(assessment, de)}
          </h2>
          {/* "graded" = commit A done, commit B (the writer) still running. */}
          {view.status === "graded" && (
            <p className="text-[13px] text-ink-400 mt-1.5">{de ? "Nächste Fragen werden noch geschrieben…" : "Writing the next questions…"}</p>
          )}

          <div className="mt-5 pt-4 border-t border-(--hairline-card)">
            <ConceptOutcomeStrip outcomes={view.outcomes} language={language} today={today} />
          </div>

          <div className="mt-6 flex flex-col gap-4">
            {view.questions.map((q, i) => {
              if (q.status !== "graded") {
                return (
                  <div key={q.id} className="rounded-[14px] border border-dashed border-(--hairline-card) px-4 py-3 text-[13px] text-ink-400">
                    <span className="font-semibold text-ink-600">{q.conceptName}</span> —{" "}
                    {q.status === "void" ? (de ? "nicht bewertet" : "not graded") : (de ? "bleibt fällig" : "stays due")}
                  </div>
                );
              }
              const sketch = sketchOf(q);
              return (
                <TaskReviewCard
                  key={q.id}
                  number={i + 1}
                  label={q.conceptName}
                  questionText={q.text}
                  assessment={{ heading: q.conceptName, index: i + 1, mastery: q.mastery, body: q.feedback }}
                  typedAnswer={q.answerText}
                  sketch={sketch}
                  sketchDropped={q.sketchDropped}
                  language={language}
                  defaultOpen={weakestIds.has(q.id)}
                />
              );
            })}
          </div>

          {view.summary && (
            <div className="mt-6 pt-5 border-t border-(--hairline)">
              <FeedbackBody text={view.summary} size="sm" />
            </div>
          )}

          <button type="button" onClick={onClose} className="btn-secondary h-10 px-4 text-[13px] font-semibold mt-6 cursor-pointer">
            {de ? "Zur Übersicht" : "Back to overview"}
          </button>
        </>
      )}
    </section>
  );
}
