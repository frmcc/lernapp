"use client";
// ConceptDayPlan: the desk's day under engine "team" — minutes bar, the day's Runden in one card per module (ConceptDayRunden) or
// the empty state, new results, the tap lines, „Im Bau“, the next exams, then one card of two folds — what was left out
// (ConceptDayDetails) and today by module —, the budget proposal, the budget and his desk switches. Labels come from the
// server's day; no client clock, never an item's text. A P13 part renders only with its props, so without them the day reads as
// P10 left it.

import { BookOpenIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { ConceptBudget, type ConceptBudgetProps } from "@/components/concepts/ConceptBudget";
import { ConceptDayDetails, FOLD_SUMMARY, moduleNames } from "@/components/concepts/ConceptDayDetails";
import { ShortStartSwitch } from "@/components/concepts/ConceptDayOverview";
import { RundeHead, RundeRow, ownTopics, rundenByModule, sharedExamChips } from "@/components/concepts/ConceptDayRunden";
import { ConceptDayTaps } from "@/components/concepts/ConceptDayTaps";
import { ConceptDeepResult } from "@/components/concepts/ConceptDeepResult";
import { ConceptExamStrip, dayMonth } from "@/components/concepts/ConceptExamStrip";
import { ConceptQueueBadge } from "@/components/concepts/ConceptQueueBadge";
import { LANE_LABEL, familyLabelOf, label, moduleLabel, moduleTag, resultHeadOf, verdictWordOf } from "@/lib/concepts/concept-labels";
import type { LectureBuildView } from "@/lib/concepts/library-views";
import type { AttemptActions, TrustForm } from "@/lib/concepts/runde-state";
import type { AttemptView, ConceptDayView, DayTapAction, DayTapKind, ExamReadinessRow, Lane } from "@/lib/concepts/study-views";

/** „Im Bau“ lists this many lectures; the rest wait in the library. */
const BUILDING_SHOWN = 3;
const LANES: Lane[] = ["breadth", "depth", "format"];
/** „Heute nach Modul“: one tone per lane (grade and accent colours keep their meaning). */
const LANE_TONE: Record<Lane, string> = {
  breadth: "bg-ink-600",
  depth: "bg-[color-mix(in_srgb,var(--foreground)_38%,transparent)]",
  format: "bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]",
};

const pct = (part: number, whole: number) => `${Math.max(0, Math.min(100, whole > 0 ? (part / whole) * 100 : 0))}%`;
const minLabel = (min: number, de: boolean) => `${min >= 1 || min === 0 ? Math.round(min) : "< 1"} ${de ? "Min" : "min"}`;

/** The minutes bar's whole track in minutes (ConceptDesk reads it too: the ink's share before a Runde, polish P9). */
export const minutesScale = (day: ConceptDayView) => Math.max(day.budgetMin, day.plannedMin, day.doneMin);

/** One 3 px track: done in ink, the day's plan lighter, a tick at the budget. */
function MinutesBar({ day, de }: { day: ConceptDayView; de: boolean }) {
  const scale = minutesScale(day);
  if (scale <= 0) return null;
  return (
    <div>
      <div
        role="meter"
        aria-label={de
          ? `Lernzeit heute: ${day.doneMin} von ${day.budgetMin} ${day.budgetMin === 1 ? "Minute" : "Minuten"}`
          : `Study time today: ${day.doneMin} of ${day.budgetMin} ${day.budgetMin === 1 ? "minute" : "minutes"}`}
        aria-valuemin={0}
        aria-valuemax={Math.max(day.budgetMin, day.doneMin)}
        aria-valuenow={day.doneMin}
        className="relative h-[3px] rounded-full bg-paper-2"
      >
        <div className="absolute inset-y-0 left-0 rounded-full bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]" style={{ width: pct(day.plannedMin, scale) }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-ink-900" style={{ width: pct(day.doneMin, scale) }} />
        {day.budgetMin > 0 && <span aria-hidden="true" className="absolute -top-[3px] h-[9px] w-[2px] -ml-px rounded-full bg-ink-600" style={{ left: pct(day.budgetMin, scale) }} />}
      </div>
      {day.overBudgetMin > 0 && (
        <p className="mt-2.5 text-[12px] text-ink-600 tnum">
          {de ? `${day.overBudgetMin} Min über Budget (Pflicht)` : `${day.overBudgetMin} min over budget (required)`}
        </p>
      )}
    </div>
  );
}

/** „Heute nach Modul“, folded with its module count (each module's minutes stand in its Runden card): per module its planned
 *  minutes stacked by lane, and what is done. */
function ModuleMix({ mix, de }: { mix: ConceptDayView["mix"]; de: boolean }) {
  const scale = Math.max(1, ...mix.map((m) => Math.max(m.plannedMin, m.doneMin, LANES.reduce((s, l) => s + m.lanes[l], 0))));
  return (
    <details className="group/mix">
      <summary className={`${FOLD_SUMMARY} px-5`}>
        <span className="min-w-0 flex-1 text-[14px] text-ink-900">{de ? "Heute nach Modul" : "Today by module"}</span>
        <span className="shrink-0 text-[12px] tnum text-ink-400">
          {de ? `${mix.length} ${mix.length === 1 ? "Modul" : "Module"}` : `${mix.length} ${mix.length === 1 ? "module" : "modules"}`}
        </span>
        <ChevronDownIcon aria-hidden="true" className="w-4 h-4 shrink-0 text-ink-400 transition-transform duration-200 group-open/mix:rotate-180" strokeWidth={2} />
      </summary>
      <div className="px-5 pb-5">
        <div className="flex flex-wrap gap-x-4 gap-y-1 mb-4 text-[11px] text-ink-400" aria-hidden="true">
          {LANES.map((l) => (
            <span key={l} className="inline-flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${LANE_TONE[l]}`} />
              {label(LANE_LABEL, l, de)}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-[3px] rounded-full bg-ink-900" />
            {de ? "erledigt" : "done"}
          </span>
        </div>
        <div className="flex flex-col gap-4">
          {mix.map((m) => (
            <div key={m.moduleCode}>
              <div className="flex justify-between gap-3 text-[13px] mb-2">
                <span className="text-ink-900 truncate" style={{ fontWeight: 550 }}>{moduleLabel(m.moduleCode, m.moduleName)}</span>
                <span className="text-ink-600 tnum whitespace-nowrap">{m.doneMin} / {m.plannedMin} {de ? "Min" : "min"}</span>
              </div>
              <div className="h-[7px] rounded-full bg-paper-2 overflow-hidden flex" aria-hidden="true">
                {LANES.map((l) => (m.lanes[l] > 0 ? <div key={l} className={`h-full ${LANE_TONE[l]}`} style={{ width: pct(m.lanes[l], scale) }} /> : null))}
              </div>
              <div className="mt-1 h-[3px] rounded-full overflow-hidden" aria-hidden="true">
                <div className="h-full rounded-full bg-ink-900" style={{ width: pct(m.doneMin, scale) }} />
              </div>
              <p className="sr-only">
                {[...LANES.filter((l) => m.lanes[l] > 0).map((l) => `${label(LANE_LABEL, l, de)} ${minLabel(m.lanes[l], de)}`), `${de ? "erledigt" : "done"} ${minLabel(m.doneMin, de)}`].join(" · ")}
              </p>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

/** „Vorschlag: ab {dd.mm.} +{m} Min an Lerntagen“ (book §6.6 item 10): the hint only — „Anpassen“ opens the budget raised by it,
 *  never saves by itself (P3d: no one-tap proposals). */
function proposalText(p: ConceptDayView["proposals"][number], de: boolean): string {
  const from = dayMonth(p.from, de);
  const plus = `${p.minutesDelta > 0 ? "+" : ""}${p.minutesDelta}`;
  return de
    ? `Vorschlag: ${from ? `ab ${from} ` : ""}${plus} Min an Lerntagen`
    : `Suggestion: ${plus} min on study days${from ? ` from ${from}` : ""}`;
}

export interface ConceptDayPlanProps {
  day: ConceptDayView;
  language: string;
  /** „Im Bau“, oldest first: the queue poll's list while it runs (with `studied`), else `day.building`. */
  building: LectureBuildView[];
  /** New graded deep results, plus the one he opened (a chain's earlier steps never show). */
  results: AttemptView[];
  openResultId: string | null;
  trust: TrustForm | null;
  actions: AttemptActions;
  onOpenResult: (id: string | null) => void;
  onStart: (key: string) => void;
  onResume: (rundeId: string) => void;
  /** To the upload tab: the way on from a desk without a lecture. */
  onUpload?: () => void;
  onRegradeAll: () => void;
  onStop: (lectureId: string) => void;
  /** The lecture whose „Stoppen“ is armed (`useConceptQueue`: a second press sends). */
  stopArmedId?: string | null;
  onResumeBuild: (lectureId: string) => void;
  onRetryBuild: (lectureId: string) => void;
  /** VIS14-4: each Runde row carries its key (`data-runde-key`): ConceptDesk › leftRundeTarget's focus home. */
  keyRows?: boolean;
  /** P13 (D72): the tap lines — figure facts, facts read from a picture, yesterday's Kern, conflicting slides. */
  onTap?: (kind: DayTapKind, id: string, action: DayTapAction) => void;
  /** P13: „Nächste Klausuren“ (with all four of these): a row opens its module's „Prüfung & Profil“, a mock is taken over,
   *  started (through its forecast) or resumed. */
  onOpenExam?: (row: ExamReadinessRow) => void;
  onStartMock?: (target: { mockId: string; day: string | null }) => void;
  onAcceptMock?: (mockId: string) => void;
  onResumeMock?: (rundeId: string) => void;
  /** P13: „Tagesbudget“ in the tools row (useConceptBudget's editor). */
  budget?: Omit<ConceptBudgetProps, "day" | "language">;
  /** [2026-11-29] „Kurzstart“ (useConceptBudget's `shortStart`): the desk's own switch. The short first Runde itself comes
   *  with the day's Runden (the server splits them). Absent: no switch. */
  shortStart?: { on: boolean; busy: boolean; onToggle: (on: boolean) => void };
  /** P13: the day's budget proposal (the first not set aside), shown with `onAdjust`. */
  proposal?: ConceptDayView["proposals"][number] | null;
  onAdjust?: (id: string) => void;
  onDismissProposal?: (id: string) => void;
  /** The items he reported (`RundeState.voided`): a quick result of one offers no dispute. */
  voided?: readonly string[];
}

export function ConceptDayPlan({
  day, language, building, results, openResultId, trust, actions, onOpenResult, onStart, onResume, onUpload, onRegradeAll,
  onStop, stopArmedId = null, onResumeBuild, onRetryBuild, keyRows = false,
  onTap, onOpenExam, onStartMock, onAcceptMock, onResumeMock, budget, shortStart, proposal = null, onAdjust, onDismissProposal, voided = [],
}: ConceptDayPlanProps) {
  const de = language !== "english"; // German unless the account is English
  // the lead is the first startable row on screen: the active Runde, else the first planned (the cards keep the server's order of both)
  const groups = rundenByModule(day.runden), rows = groups.flat();
  const lead = rows.find((r) => r.state === "active") ?? rows.find((r) => r.state === "planned") ?? null;
  const empty = day.studyDay && day.runden.length === 0 && building.length === 0 && day.dropped.length === 0;
  const sprinting = !!day.sprints?.some((x) => x.phase === "runs"); // its section stands above, with work in it
  const shownResults = results.filter((a) => a.next === null);
  const shownBuilding = building.slice(0, BUILDING_SHOWN);
  const moreBuilding = building.length - shownBuilding.length;
  // „Nächste Klausuren“ renders with all four of its props, and then carries the exam-day projections
  const strip = !!(onOpenExam && onStartMock && onAcceptMock && onResumeMock);
  // An upload's topics share one run and so one „Was du lernst“: on its first badge only.
  const studiedOn = new Set<string>();
  const seenRuns = new Set<string>();
  for (const b of shownBuilding) {
    const run = b.runId ?? b.lectureId;
    if (!seenRuns.has(run)) { seenRuns.add(run); studiedOn.add(b.lectureId); }
  }

  return (
    <div className="flex flex-col gap-8">
      <MinutesBar day={day} de={de} />

      {groups.length > 0 && (
        <div className="flex flex-col gap-3">
          {/* one card per module, rendered here (the rows stay this view's own elements); a module that gains or loses a
              Runde keeps its card and its rows, so a focused button is never remounted */}
          {groups.map((g) => {
            // the exam chips every Runde of a card carries stand once in its head
            const shared = g.length > 1 ? sharedExamChips(g) : undefined;
            return (
              <div key={`${g[0].semester}|${g[0].subjectMain}`} role={g.length > 1 ? "group" : undefined}
                aria-label={g.length > 1 ? moduleLabel(g[0].moduleCode, g[0].moduleName) : undefined} className="card-surface">
                {g.length > 1 && <RundeHead runden={g} de={de} />}
                {g.map((r, i) => (
                  <RundeRow key={r.key} r={r} no={g.length > 1 ? i + 1 : 0} of={g.length} own={g.length > 1 ? ownTopics(r, g) : []} lead={r === lead} de={de}
                    onStart={onStart} onResume={onResume} keyed={keyRows} shared={shared} />
                ))}
              </div>
            );
          })}
        </div>
      )}

      {empty && (
        <div className="card-surface p-12 md:p-16 flex flex-col items-center text-center">
          <div className="w-[52px] h-[52px] rounded-[14px] bg-paper-2 flex items-center justify-center mb-6">
            <BookOpenIcon className="w-6 h-6 text-ink-400" strokeWidth={1.6} />
          </div>
          <h2 className="font-display text-[22px] text-ink-900 mb-2.5" style={{ fontWeight: 480 }}>
            {day.lectureCount === 0 ? (de ? "Noch keine Vorlesung" : "No lecture yet") : sprinting ? (de ? "Sonst ist heute nichts fällig" : "Nothing else due today") : (de ? "Heute ist nichts fällig" : "Nothing due today")}
          </h2>
          <p className="text-sm text-ink-600 leading-relaxed max-w-sm">
            {day.lectureCount === 0
              ? (de ? "Lade deine erste Vorlesung hoch — der Rest plant sich selbst." : "Upload your first lecture — the rest schedules itself.")
              : (de ? "Neue Fragen kommen von selbst, sobald etwas fällig ist." : "New questions arrive on their own once something is due.")}
          </p>
          {day.lectureCount === 0 && onUpload && (
            <button type="button" onClick={onUpload} className="btn-primary h-11 px-6 mt-7 text-sm cursor-pointer">
              {de ? "Vorlesung hochladen" : "Upload a lecture"}
            </button>
          )}
        </div>
      )}

      {(shownResults.length > 0 || day.pendingGrades > 0 || day.ungradedCount > 0) && (
        <section>
          {shownResults.length > 0 && (
            <>
              <p className="caps-label mb-3">{de ? "Neue Ergebnisse" : "New results"}</p>
              <ul className="card-surface overflow-hidden">
                {shownResults.map((a) => {
                  const open = a.id === openResultId, word = verdictWordOf(a, de);
                  // [owner, 2026-10-23] a graded quick answer opened from its toast renders its verdict and quotes too (D6)
                  const panel = !!a.deep || (a.state === "graded" && !!a.verdict);
                  return (
                    // The row is the focus's home: a control of the result that goes under it (an appeal sent)
                    // hands the focus to „Ansehen“, a row that goes to the next one's (ConceptDesk), never the
                    // page body. „Ansehen“ is the result's one toggle (UI-10): the result below has none of its own.
                    <li key={a.id} data-focus-home="" className="border-t border-(--hairline-card) first:border-t-0">
                      <div className="flex items-center gap-3 px-4 py-3">
                        <p className="flex-1 min-w-0 text-[13px] text-ink-900 truncate tnum">
                          {resultHeadOf(a.label, de)}
                          {/* its verdict word, never a percentage (D6) */}
                          {word ? ` — ${word.text}` : ""}
                        </p>
                        <button
                          type="button"
                          aria-expanded={open}
                          aria-controls={open && panel ? `concept-result-${a.id}` : undefined}
                          aria-label={`${de ? "Ansehen" : "View"}: ${resultHeadOf(a.label, de)}`}
                          onClick={() => onOpenResult(open ? null : a.id)}
                          className="btn-ghost tap-target shrink-0"
                        >
                          {de ? "Ansehen" : "View"}
                          <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
                        </button>
                      </div>
                      {open && (
                        <div className="px-4 pb-4">
                          <ConceptDeepResult
                            attempt={a}
                            deep={a.deep}
                            label={a.label.concept ?? familyLabelOf(a.label, de)}
                            language={language}
                            open
                            actions={actions}
                            trust={trust}
                            reported={voided.includes(a.itemId)}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {(day.pendingGrades > 0 || day.ungradedCount > 0) && (
            <div data-focus-home="" className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${shownResults.length > 0 ? "mt-3" : ""}`}>
              {day.pendingGrades > 0 && (
                <p className="text-[13px] text-ink-600 tnum">
                  {de
                    ? `${day.pendingGrades} ${day.pendingGrades === 1 ? "Bewertung" : "Bewertungen"} in Arbeit`
                    : `${day.pendingGrades} ${day.pendingGrades === 1 ? "grading" : "gradings"} in progress`}
                </p>
              )}
              {day.ungradedCount > 0 && (
                <button type="button" onClick={onRegradeAll} className="btn-secondary btn-md cursor-pointer tnum">
                  {de ? `${day.ungradedCount} nicht bewertet — erneut bewerten` : `${day.ungradedCount} not graded — grade again`}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Below the Runden and their results nothing shows in the Fokusmodus (useAppShell › shellModes): only the cards. */}
      <div className="contents zen:hidden">
      {onTap && <ConceptDayTaps taps={day.taps} language={language} onTap={onTap} names={moduleNames(day)} />}

      {shownBuilding.length > 0 && (
        <section>
          <p className="caps-label mb-3">{de ? "Im Bau" : "Building"}</p>
          <div className="card-surface overflow-hidden">
            {shownBuilding.map((b) => {
              const tag = moduleTag(b.moduleCode, b.moduleName);   // a derived code never shows: the name (VIS11-1)
              return (
                <div key={b.lectureId} data-focus-home="" className="px-4 py-3.5 border-t border-(--hairline-card) first:border-t-0">
                  {tag && <div className="truncate text-[12px] text-ink-400">{tag}</div>}
                  <div className="text-sm font-semibold text-ink-900 truncate mb-1.5">{de ? `VL ${b.lectureNo} ${b.lectureTitle}` : `Lecture ${b.lectureNo} ${b.lectureTitle}`}</div>
                  <ConceptQueueBadge
                    build={b}
                    language={language}
                    showStudied={studiedOn.has(b.lectureId)}
                    onStop={onStop}
                    stopArmed={stopArmedId === b.lectureId}
                    onResume={onResumeBuild}
                    onRetry={onRetryBuild}
                  />
                </div>
              );
            })}
          </div>
          {moreBuilding > 0 && (
            <p className="mt-2 text-[12px] text-ink-400 tnum">
              {de ? `+${moreBuilding} weitere in der Bibliothek` : `+${moreBuilding} more in the library`}
            </p>
          )}
        </section>
      )}

      {onOpenExam && onStartMock && onAcceptMock && onResumeMock && (
        <ConceptExamStrip
          exams={day.exams}
          mocks={day.mock ? [day.mock, ...day.upcomingMocks] : day.upcomingMocks}
          today={day.day}
          language={language}
          onOpen={onOpenExam}
          onAcceptMock={onAcceptMock}
          onStartMock={onStartMock}
          onResumeMock={onResumeMock}
        />
      )}

      {/* one card, two folds: a part absent draws no line, both absent no card; with the strip the projections sit in its rows */}
      <div className="card-surface overflow-hidden divide-y divide-(--hairline-card) empty:hidden">
        <ConceptDayDetails day={day} language={language} bare projections={!strip} />
        {day.mix.length > 0 && <ModuleMix mix={day.mix} de={de} />}
      </div>

      {proposal && onAdjust && (
        <div data-focus-home="" className="card-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-[13px] leading-snug text-ink-900 tnum">{proposalText(proposal, de)}</p>
            {proposal.projection && <p className="mt-0.5 text-[12px] leading-snug text-ink-600">{proposal.projection}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => onAdjust(proposal.id)} className="btn-secondary btn-md cursor-pointer">
              {de ? "Anpassen" : "Adjust"}
            </button>
            {onDismissProposal && (
              <button
                type="button"
                onClick={() => onDismissProposal(proposal.id)}
                className="btn-ghost is-bar"
              >
                {de ? "Nicht jetzt" : "Not now"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* The tools: with the budget its disclosure sits beside the switches and opens on a line of its own below them. */}
      {(budget || shortStart) && (
        <div data-focus-home={budget ? "" : undefined} className={budget ? "flex flex-wrap items-center justify-between gap-x-3 gap-y-3" : "flex items-center justify-end"}>
          {budget && <ConceptBudget {...budget} day={day} language={language} />}
          {/* his desk switch stands on the right (on a phone it wraps under the budget) */}
          {shortStart && (
            <div className="flex flex-wrap items-center justify-end gap-x-3">
              <ShortStartSwitch on={shortStart.on} busy={shortStart.busy} onToggle={shortStart.onToggle} de={de} />
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
