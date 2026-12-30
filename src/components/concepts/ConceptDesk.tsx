"use client";
// ConceptDesk: the dashboard under the concepts grant — header, due rounds, refill, empty state, rail (ConceptDeskRail),
// assessment; engine "team": day view, Runde, or a Probeklausur's forecast, sitting and result, the team lead's notes above
// the day (ConceptLeadNotes).

import { useEffect, useMemo, useRef, type FocusEvent, type KeyboardEvent } from "react";
import { ArrowPathIcon, BookOpenIcon, ChevronDownIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { DailyReadingCardData } from "@/components/reading/DailyReadingCard";
import { ConceptAssessment, assessmentStatusText } from "@/components/concepts/ConceptAssessment";
import { ConceptCalibrationMini } from "@/components/concepts/ConceptCalibration";
import { ConceptDayPlan, minutesScale } from "@/components/concepts/ConceptDayPlan";
import { ConceptSprints } from "@/components/concepts/ConceptSprints";
import { DeskRail, TeamDeskRail } from "@/components/concepts/ConceptDeskRail";
import { ConceptGradeBar } from "@/components/concepts/ConceptGradeBar";
import { ConceptLeadNotes } from "@/components/concepts/ConceptLeadNotes";
import { ConceptMockPredict, ConceptMockResult } from "@/components/concepts/ConceptMock";
import { ConceptRunde, refocusRundeSoon } from "@/components/concepts/ConceptRunde";
import { ConceptRundeRail } from "@/components/concepts/ConceptRundeRail";
import { ConceptSitting } from "@/components/concepts/ConceptSitting";
import { studyDayIso } from "@/lib/concepts/concept-contract";
import type { ConceptDayView } from "@/lib/concepts/study-views";
import type { ConceptDeskBundle } from "@/hooks/useConceptDesk";
import type { UseAppShellResult } from "@/hooks/useAppShell";

export interface ConceptDeskProps {
  conceptDesk: ConceptDeskBundle;
  language: string;
  setActiveTab: UseAppShellResult["setActiveTab"];
  dailyReading: DailyReadingCardData | null;
  /** The server-read 30-day pass rate (src/lib/reviews/review-query.ts › fetchPassRate30). */
  passRate30: { passed: number; total: number } | null;
}

/** A deck.upcoming entry's date, spelled out — the empty state's "next questions on…" line. */
function fmtUpcoming(dateKey: string, de: boolean): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "long", day: "numeric", month: "long" });
}

/** The header's line under engine "team" (book §6.6 item 1, Appendix A): a day off by its reason; the
 *  day done once every Runde is (or the budget is reached with none left) — answer time alone rarely
 *  reaches the budget (P10R2-UI-05); nothing planned: the minutes only; else the minutes and the
 *  Runden left. Every part comes from the server's day — the weekday is its study date's, read in
 *  UTC, so server and client spell it alike (PP-1). */
export function dayLine(day: ConceptDayView, de: boolean): string {
  if (day.offReason === "weekday") {
    const weekday = new Date(`${day.day}T00:00:00Z`).toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "long", timeZone: "UTC" });
    return de ? `Heute ist frei — ${weekday}.` : `Day off — ${weekday}.`;
  }
  if (day.offReason === "exam") return de ? "Klausurtag — heute wird nichts abgefragt." : "Exam day — nothing is asked today.";
  if (day.offReason) return de ? "Heute frei genommen." : "You took today off.";
  const left = day.runden.filter((r) => r.state !== "done").length;
  if (left === 0 && (day.runden.length > 0 || (day.budgetMin > 0 && day.doneMin >= day.budgetMin))) {
    return de ? `Für heute geschafft — ${day.doneMin} Min.` : `Done for today — ${day.doneMin} min.`;
  }
  if (day.runden.length === 0) return de ? `${day.doneMin} von ${day.budgetMin} Min` : `${day.doneMin} of ${day.budgetMin} min`;
  return de
    ? `${day.doneMin} von ${day.budgetMin} Min · noch ${left} ${left === 1 ? "Runde" : "Runden"}`
    : `${day.doneMin} of ${day.budgetMin} min · ${left} ${left === 1 ? "round" : "rounds"} left`;
}

/** A focus lost on the day view (P10R2-COR-01, P10R2-UI-01): whether it was on the day's lead action,
 *  and the `data-focus-home` row it was in, that row's list and its place there. */
export interface LostFocus { lead: boolean; home: Element | null; list: Element | null; index: number }
const LEAD: LostFocus = { lead: true, home: null, list: null, index: -1 };
export function lostFocusOf(el: Element): LostFocus {
  const home = el.closest("[data-focus-home]");
  const list = home?.parentElement ?? null;
  return { lead: el.hasAttribute("data-lead-action"), home, list, index: home && list ? Array.prototype.indexOf.call(list.children, home) : -1 };
}

/** Where a focus lost on the day view goes — never the page body (where v1's dashboard Enter, removed
 *  2026-11-29, started a review; a keyboard user is lost there): a control of a row that stays → the row's first button;
 *  a row that went (a result closed and seen, a lecture stopped) → the row now in its place, else the
 *  one before it; otherwise — and for the lead action a refetched day replaced or finished — the day's
 *  lead action now, else `fallback` (the heading, which swallows a plain Enter). */
export function deskFocusTarget(lost: LostFocus, desk: Pick<Element, "querySelector">, fallback: HTMLElement | null): HTMLElement | null {
  // a decided merge line: ConceptDayTaps homes it while its list stands, so here the list is gone → the heading (VIS15-2)
  if (lost.home?.hasAttribute("data-merge-line") && !lost.home.isConnected) return fallback;
  if (!lost.lead) {
    const row = lost.home?.isConnected ? lost.home : lost.list?.isConnected ? lost.list.children[lost.index] ?? lost.list.children[lost.index - 1] : null;
    const button = row?.querySelector<HTMLElement>("button");
    if (button) return button;
  }
  return desk.querySelector<HTMLElement>("[data-lead-action]") ?? fallback;
}
/** Where the focus goes when he leaves a Runde (VIS14-4), never the body: that Runde's row by its key (`data-runde-key`;
 *  „Fortsetzen“ after a pause — a day not read anew yet shows „Runde starten“ in the same element), else the first
 *  row's button (a done row has none, a mock no row), else `fallback` (the heading). */
export function leftRundeTarget(key: string | null, desk: Pick<Element, "querySelectorAll">, fallback: HTMLElement | null): HTMLElement | null {
  const rows = Array.from(desk.querySelectorAll("[data-runde-key]")), button = (r?: Element) => r?.querySelector<HTMLElement>("button") ?? null;
  return button(rows.find((r) => key !== null && r.getAttribute("data-runde-key") === key)) ?? rows.map(button).find((b) => !!b) ?? fallback;
}
/** The heading as the day's last focus home: a plain Enter on it does nothing (P10R2-UI-01). */
export const swallowEnter = (e: Pick<KeyboardEvent<HTMLElement>, "target" | "currentTarget" | "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "preventDefault">) => {
  if (e.target === e.currentTarget && e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) e.preventDefault();
};

export function ConceptDesk({
  conceptDesk, language, setActiveTab, dailyReading, passRate30,
}: ConceptDeskProps) {
  const de = language !== "english"; // German unless the account is English
  const { deck, sheet, lockedIds, answeredIds, grade, assessment } = conceptDesk;
  const planned = deck ? deck.rounds.reduce((n, r) => n + r.questions.length, 0) : 0;

  // "Nur diese k werden bewertet…" — some due, unlocked, OPEN question on the desk has no answer at all.
  const someUnanswered = useMemo(() => {
    if (!deck) return false;
    const answered = new Set(answeredIds);
    return deck.rounds.some((r) => r.questions.some((q) => q.status === "open" && !lockedIds.has(q.id) && !answered.has(q.id)));
  }, [deck, answeredIds, lockedIds]);

  // Engine "team" only (the ladder desk never sets these): focus on the day view. Leaving a Runde puts
  // it on that Runde's own row (`leftRundeTarget`, by the key last on screen); a control removed
  // under it (a refetched or finished lead row, a result closed, an appeal sent, a lecture stopped)
  // hands it on by `deskFocusTarget`. On the page body Enter would start the first due v1 review.
  const onScreen = conceptDesk.engine === "team" && conceptDesk.runde.state.phase !== "idle";
  const shownKey = conceptDesk.engine === "team" ? conceptDesk.runde.state.runde?.key ?? null : null;
  const deskRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wasOnScreen = useRef(onScreen);
  /** The Runde on screen's key (none while loading or forecasting), kept once a pause cleared it. */
  const leftKey = useRef<string | null>(null);
  const lastFocus = useRef<{ el: HTMLElement; lost: LostFocus } | null>(null);
  useEffect(() => {
    const left = wasOnScreen.current && !onScreen;
    wasOnScreen.current = onScreen;
    if (onScreen) leftKey.current = shownKey;
    const desk = deskRef.current, last = lastFocus.current;
    if (onScreen || !desk || (!left && (!last || last.el.isConnected || document.activeElement !== document.body))) return;
    lastFocus.current = null;
    (left ? leftRundeTarget(leftKey.current, desk, headingRef.current) : deskFocusTarget(last ? last.lost : LEAD, desk, headingRef.current))?.focus();
  });
  // Back on „Heute“ (polish P9, team only; refs and the desk's own DOM, so the markup never changes). While a Runde is on
  // screen the desk root carries `data-day-back` and `--day-bar-from` (the ink's share of the minutes bar before it, over
  // its share now): the day view, mounting, settles in and its bar grows from where it stood, from the first frame
  // (globals.css). The Runden seen on screen ("Nächste Runde" chains them) whose rows are done once the day shows get
  // `data-just-done`, set after paint, so their ✓ swells from rest — also when the refetch lands late and the row turns done.
  const barFrom = useRef<number | null>(null);
  const seenKeys = useRef<string[]>([]);
  useEffect(() => {
    const desk = deskRef.current, day = conceptDesk.engine === "team" ? conceptDesk.day : null;
    if (!day || typeof HTMLElement === "undefined" || !(desk instanceof HTMLElement)) return;
    const scale = minutesScale(day), share = scale > 0 ? Math.min(1, day.doneMin / scale) : 0;
    if (onScreen) {
      if (barFrom.current === null) { barFrom.current = share; seenKeys.current = []; }
      if (shownKey && !seenKeys.current.includes(shownKey)) seenKeys.current.push(shownKey);
      const from = String(share > barFrom.current ? barFrom.current / share : 1);
      if (!desk.hasAttribute("data-day-back")) desk.setAttribute("data-day-back", "");
      if (desk.style.getPropertyValue("--day-bar-from") !== from) desk.style.setProperty("--day-bar-from", from);
      return;
    }
    barFrom.current = null;
    if (seenKeys.current.length === 0) return;
    const rows = Array.from(desk.querySelectorAll("[data-runde-key]"));
    seenKeys.current = seenKeys.current.filter((key) => {
      const row = day.runden.some((r) => r.key === key && r.state === "done") ? rows.find((r) => r.getAttribute("data-runde-key") === key) : undefined;
      row?.setAttribute("data-just-done", "");
      return !row;
    });
  });
  const onDeskFocus = (e: FocusEvent<HTMLDivElement>) => {
    const el = e.target instanceof HTMLElement ? e.target : null;
    lastFocus.current = el ? { el, lost: lostFocusOf(el) } : null;
  };

  if (conceptDesk.engine === "team") {
    // Engine "team" (book §6.6, §6.4, §6.5): the day view, or the Runde on screen with its rail. The
    // Runde root owns its keys; the ladder's ⌘Enter wrapper is not part of this desk.
    const { day, runde, queue, results, openResultId, mock, budget } = conceptDesk;
    // A Probeklausur (useConceptMock): its forecast and its result take the Runde's place beside the desk
    // rail; its sitting is the Runde in exam mode (R hidden), framed by its timer and „Abgeben“, with the
    // rail's rows jumping to their items.
    const { phase, runde: shown } = runde.state;
    const predictFor = phase === "predict" ? mock.predictFor : null;
    const mockResult = phase === "submitted" && shown?.mode === "mock" ? shown : null;
    const sitting = shown?.mode === "mock" && (phase === "answering" || phase === "checking" || phase === "confirmSubmit");
    const rundeOnScreen = onScreen && !predictFor && !mockResult;
    const tucked = rundeOnScreen && !conceptDesk.deckFailed;
    // During a Runde a press on the desk's blank space (header, rail, margins) or a focus that leaves
    // the Runde for no control goes back to the Runde root: Enter there never starts a v1 review.
    return (
      <div
        ref={deskRef}
        onFocus={onDeskFocus}
        onMouseDown={onScreen ? (e) => refocusRundeSoon(e.currentTarget) : undefined}
        onBlur={onScreen ? (e) => refocusRundeSoon(e.currentTarget) : undefined}
      >
        {/* [owner, 2026-12-02] In a Runde the question leads: the day's heading steps aside (still read out, still the
            focus home once the Runde closes) and the Runde's own header is the top of the page. */}
        <header className={`zen:*:not-last:sr-only ${tucked ? "*:sr-only" : "mb-8 md:mb-10"}`}>
          {/* [owner, 2026-12-02] the study day's date, where the engine's name stood (there is only this engine) */}
          <p className="caps-label !tracking-[0.14em] mb-3" suppressHydrationWarning>{fmtUpcoming(day?.day ?? studyDayIso(), de)}</p>
          {/* On the day view the last focus home (never during a Runde: a press there returns to its root). [owner, 2026-11-01]
              No greeting and no name: the heading is the day. */}
          <h1
            ref={headingRef}
            tabIndex={onScreen ? undefined : -1}
            onKeyDown={onScreen ? undefined : swallowEnter}
            className="font-display text-[34px] sm:text-[40px] tracking-[-0.02em] leading-[1.05] text-ink-900 mb-3 outline-none"
            style={{ fontWeight: 470 }}
          >
            {de ? "Heute" : "Today"}
          </h1>
          {!day ? (
            <div>
              <p className="text-[15px] text-ink-600">
                {conceptDesk.deckFailed ? (de ? "Fragen konnten nicht geladen werden." : "Questions could not be loaded.") : (de ? "Einen Moment…" : "One moment…")}
              </p>
              {conceptDesk.deckFailed && (
                <button type="button" onClick={() => void conceptDesk.reloadDeck()} className="mt-2 text-[13px] font-semibold text-(--accent-text-strong) cursor-pointer">
                  {de ? "Erneut versuchen" : "Try again"}
                </button>
              )}
            </div>
          ) : (
            <p className="text-[15px] text-ink-600">{dayLine(day, de)}</p>
          )}
        </header>

        <div className="sr-only" role="status" aria-live="polite">{assessment ? assessmentStatusText(assessment, de) : ""}</div>
        {/* Grades and rulings that land while he is here (off the dashboard a toast says them). */}
        <div className="sr-only" role="status" aria-live="polite">{conceptDesk.liveText}</div>

        {/* [owner, 2026-11-28] the team lead's notes, above the day — never inside a Runde */}
        {!onScreen && <ConceptLeadNotes notes={conceptDesk.notes} language={language} />}
        {!onScreen && assessment && (
          <ConceptAssessment
            assessment={assessment}
            language={language}
            today={day?.day ?? studyDayIso()}
            onClose={conceptDesk.closeAssessment}
            onRetry={conceptDesk.openConceptBatch}
          />
        )}

        <div className="flex flex-col xl:flex-row gap-8 xl:gap-9 items-start zen:*:last:hidden">
          <div className="flex-1 min-w-0 w-full">
            {predictFor ? (
              <ConceptMockPredict
                mockDay={predictFor.day}
                today={day?.day ?? studyDayIso()}
                language={language}
                starting={mock.starting}
                onStart={mock.start}
                onCancel={mock.cancelPredict}
              />
            ) : mockResult ? (
              <ConceptMockResult
                runde={mockResult}
                language={language}
                openResultId={openResultId}
                actions={runde.controls}
                trust={runde.state.trust}
                onOpenResult={runde.controls.openResult}
                onBack={mock.leave}
              />
            ) : onScreen ? (
              <ConceptRunde
                state={runde.state}
                controls={runde.controls}
                drafts={runde.drafts}
                sheet={sheet}
                language={language}
                openResultId={openResultId}
                intro={runde.intro}
                onDismissIntro={runde.dismissIntro}
                mock={sitting ? {
                  remainingMs: mock.remainingMs, submitting: mock.submitting, onConfirmSubmit: mock.confirmSubmit, onCancelSubmit: mock.cancelSubmit,
                  onSubmit: () => { void mock.submit(); },
                } : undefined}
              />
            ) : (
              <>
                {/* [owner, 2026-12-29] „Klausur-Sprint“: planned apart from the day below, so it stands above it */}
                {day?.sprints && (
                  <ConceptSprints rows={day.sprints} days={conceptDesk.sprints.days} failed={conceptDesk.sprints.failed} onRetry={() => void conceptDesk.sprints.reload()}
                    leads={!day.runden.some((r) => r.state !== "done")} de={de} onStart={runde.controls.start} onResume={runde.controls.resume} />
                )}
                {day && (
                  <ConceptDayPlan
                    day={day}
                    language={language}
                    building={queue.lectures ?? day.building}
                    results={results}
                    openResultId={openResultId}
                    trust={runde.state.trust}
                    actions={runde.controls}
                    voided={runde.state.voided}
                    onOpenResult={runde.controls.openResult}
                    onStart={runde.controls.start}
                    onResume={runde.controls.resume}
                    onUpload={() => setActiveTab("upload")}
                    onRegradeAll={() => { for (const id of day.ungradedIds) void runde.controls.regrade(id); }}
                    onStop={queue.stop}
                    stopArmedId={queue.stopArmedId}
                    onResumeBuild={queue.resume}
                    onRetryBuild={queue.retry}
                    keyRows
                    onTap={conceptDesk.onTap}
                    onOpenExam={(row) => conceptDesk.openModule(row, "exam")}
                    onStartMock={mock.openPredict}
                    onAcceptMock={mock.accept}
                    onResumeMock={mock.resume}
                    budget={budget}
                    shortStart={budget.shortStart}
                    proposal={budget.proposal}
                    onAdjust={budget.onAdjust}
                    onDismissProposal={budget.onDismissProposal}
                  />
                )}
              </>
            )}
          </div>

          {rundeOnScreen ? (
            <div className="hidden xl:block w-[288px] shrink-0">
              <ConceptRundeRail state={runde.state} language={language} openResultId={openResultId} onOpenResult={runde.controls.openResult}
                onGoto={sitting ? runde.controls.goto : undefined} />
            </div>
          ) : (
            <TeamDeskRail dailyReading={dailyReading}>
              <ConceptCalibrationMini calibration7d={day?.calibration7d ?? null} language={language} />
            </TeamDeskRail>
          )}
        </div>
      </div>
    );
  }

  return (
    // ⌘Enter grades — unless an inner control already took it.
    <div onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.defaultPrevented) { e.preventDefault(); void grade(); } }}>
      <header className="mb-8 md:mb-10">
        <p className="caps-label tracking-[0.14em] mb-3">{de ? "Konzept-Lernen" : "Concept learning"}</p>
        <h1 className="font-display text-[34px] sm:text-[40px] tracking-[-0.02em] leading-[1.05] text-ink-900 mb-3" style={{ fontWeight: 470 }}>
          {de ? "Heute" : "Today"}
        </h1>
        {!deck ? (
          <div>
            <p className="text-[15px] text-ink-600">
              {conceptDesk.deckFailed ? (de ? "Fragen konnten nicht geladen werden." : "Questions could not be loaded.") : (de ? "Einen Moment…" : "One moment…")}
            </p>
            {conceptDesk.deckFailed && (
              <button type="button" onClick={() => void conceptDesk.reloadDeck()} className="mt-2 text-[13px] font-semibold text-(--accent-text-strong) cursor-pointer">
                {de ? "Erneut versuchen" : "Try again"}
              </button>
            )}
          </div>
        ) : planned > 0 ? (
          <p className="text-[15px] text-ink-600">
            {[
              `${planned} ${de ? (planned === 1 ? "Frage" : "Fragen") : (planned === 1 ? "question" : "questions")} ${de ? "heute" : "today"}`,
              deck.minutes > 0 ? `${de ? "≈" : "~"} ${Math.round(deck.minutes)} ${de ? "Min" : "min"}` : null,
              deck.deferred > 0 ? `${deck.deferred} ${de ? "zurückgestellt" : "deferred"}` : null,
            ].filter(Boolean).join(" · ")}
          </p>
        ) : null}
      </header>

      {/* The grading result's live region, always mounted (the tray has none): it speaks
          "Wird bewertet…" and then the result line when the assessment appears. */}
      <div className="sr-only" role="status" aria-live="polite">{assessment ? assessmentStatusText(assessment, de) : ""}</div>

      {assessment && (
        <ConceptAssessment
          assessment={assessment}
          language={language}
          today={deck?.today ?? studyDayIso()}
          onClose={conceptDesk.closeAssessment}
          onRetry={conceptDesk.openConceptBatch}
        />
      )}

      {deck && deck.unplacedExam.length > 0 && (
        <div className="mb-6 rounded-[14px] border border-(--accent-border-soft) bg-(--accent-wash-soft) p-4 flex items-start gap-3">
          <ExclamationTriangleIcon className="w-4 h-4 text-(--accent-text-strong) mt-0.5 shrink-0" strokeWidth={1.8} />
          <div className="text-[13px] text-ink-700 leading-relaxed space-y-1">
            {deck.unplacedExam.map((u) => (
              <p key={`${u.subjectMain}-${u.semester}`}>
                {de
                  ? `${u.count} ${u.count === 1 ? "Konzept" : "Konzepte"} ohne Auffrischung vor der Klausur (${u.subjectMain} · Tageslimit)`
                  : `${u.count} ${u.count === 1 ? "concept" : "concepts"} without a refresh before the exam (${u.subjectMain} · daily cap)`}
              </p>
            ))}
          </div>
        </div>
      )}

      {deck && deck.debt > 0 && (
        <button
          type="button"
          disabled={conceptDesk.refillRunning}
          onClick={() => void conceptDesk.refill()}
          className="btn-secondary h-10 px-4 text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-wait mb-6"
        >
          <ArrowPathIcon className={`w-4 h-4 ${conceptDesk.refillRunning ? "animate-spin" : ""}`} strokeWidth={1.8} />
          {conceptDesk.refillRunning
            ? (conceptDesk.refillMessage || (de ? "Fragen werden erstellt…" : "Writing questions…"))
            : (de
                ? `${deck.debt} ${deck.debt === 1 ? "Frage fehlt" : "Fragen fehlen"} — erstellen`
                : `${deck.debt} ${deck.debt === 1 ? "question missing — write it" : "questions missing — write them"}`)}
        </button>
      )}

      <div className="flex flex-col xl:flex-row gap-8 xl:gap-9 items-start">
        <div className="flex-1 min-w-0 w-full">
          {deck && planned === 0 && (
            <div className="card-surface p-12 md:p-16 flex flex-col items-center text-center mb-8">
              <div className="w-[52px] h-[52px] rounded-[14px] bg-paper-2 flex items-center justify-center mb-6">
                <BookOpenIcon className="w-6 h-6 text-ink-400" strokeWidth={1.6} />
              </div>
              <h2 className="font-display text-[22px] text-ink-900 mb-2.5" style={{ fontWeight: 480 }}>
                {de ? "Heute ist nichts fällig" : "Nothing due today"}
              </h2>
              <p className="text-sm text-ink-600 leading-relaxed max-w-sm">
                {deck.deferred > 0
                  ? (de
                      ? `${deck.deferred} ${deck.deferred === 1 ? "Frage ist" : "Fragen sind"} heute fällig, aber das Tageslimit ist erreicht.`
                      : `${deck.deferred} ${deck.deferred === 1 ? "question is" : "questions are"} due today, but today's cap is reached.`)
                  : deck.upcoming[0]
                    ? (de
                        ? `Die nächsten Fragen kommen am ${fmtUpcoming(deck.upcoming[0].date, de)}.`
                        : `The next questions land on ${fmtUpcoming(deck.upcoming[0].date, de)}.`)
                    : (de
                        ? "Lade deine erste Vorlesung hoch — der Rest plant sich selbst."
                        : "Upload your first lecture — the rest schedules itself.")}
              </p>
            </div>
          )}

          {deck?.rounds.map((round, ri) => (
            <section key={round.key} className="mb-8">
              <button
                type="button"
                onClick={() => conceptDesk.toggleRound(round.key, ri)}
                aria-expanded={conceptDesk.isRoundOpen(round.key, ri)}
                className="w-full flex items-center gap-2 mb-3 cursor-pointer press-row"
              >
                <ChevronDownIcon
                  className={`w-3.5 h-3.5 text-ink-300 transition-transform duration-200 shrink-0 ${conceptDesk.isRoundOpen(round.key, ri) ? "rotate-180" : ""}`}
                  strokeWidth={1.8}
                />
                <span className="caps-label truncate">{round.subjectMain}</span>
                <span className="text-[11px] text-ink-400 font-medium tnum shrink-0">{round.questions.length}</span>
              </button>
              {conceptDesk.isRoundOpen(round.key, ri) && <ConceptSitting round={round} language={language} sheet={sheet} lockedIds={lockedIds} />}
            </section>
          ))}

          {/* At the end of the rounds, inside their column: it floats only from the first
              answer on and never past the rounds; not shown over an open assessment while
              nothing is answered. */}
          {deck && planned > 0 && !(assessment && answeredIds.length === 0) && (
            <ConceptGradeBar
              language={language}
              answeredCount={answeredIds.length}
              someUnanswered={someUnanswered}
              onGrade={() => void grade()}
            />
          )}
        </div>

        {/* Right rail — reuses DailyReadingCard, rebuilds the pass-rate and add-material blocks fresh (docs/concepts.md §7). */}
        <DeskRail language={language} setActiveTab={setActiveTab} dailyReading={dailyReading} passRate30={passRate30} />
      </div>
    </div>
  );
}
