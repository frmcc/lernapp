"use client";
// ConceptSprints: „Klausur-Sprint“ on „Heute“ (owner, 2026-12-29; docs/concepts-sprint.md), above the day's own Runden — per
// running sprint a card: the module and its exam, the next Runde (or the ones left open), today's minutes and what is left of
// what carries the exam; per waiting one a line with its start. Exports ConceptSprints and sprintProgress (the card's lines).

import { dayMonth } from "@/components/concepts/ConceptExamStrip";
import { RundeRow, ownTopics } from "@/components/concepts/ConceptDayRunden";
import { daysLeftLabel } from "@/lib/concepts/concept-project";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { RundeSummary, SprintDayView, SprintRow } from "@/lib/concepts/study-views";

/** What the card says under its Runde: today's work, what is left with its pace, the Kern, the questions still to come. */
export function sprintProgress(d: SprintDayView, de: boolean): string[] {
  const { begun, total } = d.points, out: string[] = [];
  if (d.doneMin > 0 || d.doneRunden > 0) {
    out.push(de ? `Heute: ${d.doneMin} Min · ${d.doneRunden} ${d.doneRunden === 1 ? "Runde" : "Runden"} fertig` : `Today: ${d.doneMin} min · ${d.doneRunden} ${d.doneRunden === 1 ? "round" : "rounds"} done`);
  }
  if (total > 0) {
    const pace = d.newPerDay === null ? "" : de ? ` — mit etwa ${d.newPerDay} neuen am Tag kommt bis zur Klausur alles einmal dran` : ` — at about ${d.newPerDay} new ones a day all of it comes up once before the exam`;
    out.push(de ? `Das Wichtigste: ${begun} von ${total} Punkten schon abgefragt${pace}` : `The essentials: ${begun} of ${total} points asked so far${pace}`);
  }
  if (d.kern.total > 0) out.push(de ? `Kernkonzepte: ${d.kern.explained} von ${d.kern.total} erklärt · ${d.kern.contrasted} abgegrenzt · ${d.kern.applied} im Fall angewendet`
    : `Core concepts: ${d.kern.explained} of ${d.kern.total} explained · ${d.kern.contrasted} contrasted · ${d.kern.applied} applied to a case`);
  if (d.writing > 0) out.push(de ? `${d.writing} ${d.writing === 1 ? "Frage wird" : "Fragen werden"} noch geschrieben` : `${d.writing} ${d.writing === 1 ? "question is" : "questions are"} still being written`);
  return out;
}

const examText = (s: SprintRow, de: boolean): string => (s.daysLeft === null ? (de ? "Noch kein Klausurtermin eingetragen" : "No exam date entered yet")
  : de ? `Klausur ${daysLeftLabel(s.daysLeft, true)}` : `Exam ${daysLeftLabel(s.daysLeft, false)}`);

export interface ConceptSprintsProps {
  /** The day view's `sprints`: running ones first. */
  rows: readonly SprintRow[];
  /** Their days (useConceptSprints); null: not read yet. */
  days: readonly SprintDayView[] | null;
  failed: boolean;
  onRetry: () => void;
  /** His normal day has no Runde left to do: the first sprint's Runde is the page's one primary action. */
  leads: boolean;
  de: boolean;
  onStart: (key: string) => void;
  onResume: (rundeId: string) => void;
}

export function ConceptSprints({ rows, days, failed, onRetry, leads, de, onStart, onResume }: ConceptSprintsProps) {
  const running = rows.filter((s) => s.phase === "runs"), waiting = rows.filter((s) => s.phase === "waits");
  const dayOf = (s: SprintRow) => days?.find((d) => d.key === s.key) ?? null;
  const first = running.map(dayOf).find((d) => !!d && d.runden.length > 0)?.runden[0] ?? null;
  // the card's head names the module already: a Runde inside it by its lectures alone
  const inCard = (r: RundeSummary): RundeSummary => (r.topics?.length ? { ...r, moduleCode: "", moduleName: "" } : r);
  return (
    <section aria-label={de ? "Klausur-Sprint" : "Exam sprint"} data-sprints="" className="mb-8 space-y-3">
      {running.map((s) => {
        const d = dayOf(s);
        return (
          <article key={s.key} data-sprint={s.key} className="card-surface overflow-hidden">
            <div className="px-4 pt-4 sm:px-5 sm:pt-5">
              <p className="caps-label mb-1.5">{de ? "Klausur-Sprint" : "Exam sprint"}</p>
              <h2 className="text-[17px] leading-snug font-semibold tracking-[-0.01em] font-sans text-ink-900">{s.subjectMain}</h2>
              <p className="text-[13px] text-ink-600 mt-0.5 tnum">{examText(s, de)}</p>
            </div>
            {d && d.runden.map((r) => (
              <RundeRow key={r.key} r={inCard(r)} no={0} of={d.runden.length} own={ownTopics(r, d.runden)} lead={leads && r === first} de={de} onStart={onStart} onResume={onResume} keyed />
            ))}
            {!d ? (
              <div className="p-4 sm:p-5">
                <p className="text-[13px] text-ink-600">{failed || days ? (de ? "Die nächste Runde konnte nicht geladen werden." : "The next round could not be loaded.") : (de ? "Einen Moment…" : "One moment…")}</p>
                {(failed || days) && <button type="button" onClick={onRetry} className="mt-1 text-[13px] font-semibold text-(--accent-text-strong) cursor-pointer">{de ? "Erneut versuchen" : "Try again"}</button>}
              </div>
            ) : (
              <>
                {!d.runden.length && (
                  <p className="px-4 pt-3 sm:px-5 text-[14px] leading-snug text-ink-900">
                    {s.daysLeft === 0 ? (de ? "Heute ist die Klausur — viel Erfolg." : "The exam is today — good luck.")
                      : d.writing > 0 ? (de ? "Gerade ist keine Frage bereit — die nächsten werden über Nacht geschrieben." : "No question is ready right now — the next ones are written overnight.")
                      : (de ? "Für heute ist nichts mehr offen." : "Nothing is left for today.")}
                  </p>
                )}
                <ul className="border-t border-(--hairline-card) mt-3 px-4 py-3 sm:px-5 space-y-1 text-[13px] leading-snug text-ink-600 tnum">
                  {sprintProgress(d, de).map((t) => <li key={t}>{t}</li>)}
                </ul>
              </>
            )}
          </article>
        );
      })}
      {waiting.map((s) => (
        <p key={s.key} data-sprint={s.key} className="text-[13px] leading-snug text-ink-600 tnum">
          <span className="font-semibold text-ink-900">{s.subjectMain}</span>
          {de ? ` · Klausur-Sprint ab ${dayMonth(s.startIso, true)}, ${CONCEPT_POLICY.sprint.days} Tage vor der Klausur` : ` · exam sprint from ${dayMonth(s.startIso, false)}, ${CONCEPT_POLICY.sprint.days} days before the exam`}
        </p>
      ))}
    </section>
  );
}
