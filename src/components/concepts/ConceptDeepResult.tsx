"use client";
// ConceptDeepResult: a pro grader's result on a deep item (book §6.4; D6, [owner, 2026-10-23]) — the verdict and the slides' quotes of its
// element facts, a disputed audit, „Einspruch“; a row while it is graded or left ungraded; one toggle when collapsible. A graded quick
// answer opened here (a toast's „Ansehen“) shows as „Prüfen“ does: its verdict word, the PDF's quotes, its trust row.

import { ChevronDownIcon, ClockIcon } from "@heroicons/react/24/outline";
import { ConceptMerkbild } from "@/components/concepts/ConceptMerkbild";
import { ConceptSources } from "@/components/concepts/ConceptSourceLine";
import { ConceptAppealForm, ConceptRegradeButton, ConceptVerdictTrust } from "@/components/concepts/ConceptTrust";
import { ConceptVerdictSurface } from "@/components/concepts/ConceptVerdictSurface";
import { verdictWordOf } from "@/lib/concepts/concept-labels";
import type { AttemptActions, TrustForm } from "@/lib/concepts/runde-state";
import type { AttemptView, DeepGradeView } from "@/lib/concepts/study-views";

export interface ConceptDeepResultProps {
  /** The graded answer; null for a RETRY's parent result (read-only: no appeal, no regrade). */
  attempt: AttemptView | null;
  deep: DeepGradeView | null;
  /** The concept's name once graded, else the family label (`concept-labels.ts › familyLabelOf`). */
  label: string;
  language: string;
  open: boolean;
  /** Collapsible when given: one toggle, mounted open or closed, keeps the focus — closed it is the
   *  row (name, verdict), open its chevron above the result. Without it `open` is fixed (a parent such
   *  as the day's „Ansehen“ owns the disclosure; the open panel is `concept-result-{attempt id}`). */
  onToggle?: () => void;
  actions: AttemptActions | null;
  trust: TrustForm | null;
  /** A quick answer's item is reported (voided): its trust row offers no dispute. */
  reported?: boolean;
}

export function ConceptDeepResult({ attempt, deep, label, language, open, onToggle, actions, trust, reported = false }: ConceptDeepResultProps) {
  const de = language !== "english"; // German unless the account is English

  // ── not graded (yet): one quiet row ─────────────────────────────────────────
  if (!deep) {
    if (!attempt) return null;
    const v = attempt.verdict;
    if (attempt.state === "graded" && v) {
      // [owner, 2026-10-23] a graded quick answer (D6): its verdict word, then only what the PDF says
      const word = verdictWordOf(attempt, de);
      return (
        <div id={`concept-result-${attempt.id}`} className="flex flex-col gap-4">
          <ConceptVerdictSurface tone={word?.tone ?? "neutral"} title={word?.text ?? (de ? "So steht es auf der Folie:" : "Here's what the slide says:")} kicker={label}>
            {v.statementTruth != null && (
              <p className="text-[15px] leading-[1.55] text-ink-900">
                {v.statementTruth ? (de ? "Die Aussage stimmt." : "The statement is true.") : (de ? "Die Aussage stimmt nicht." : "The statement is false.")}
              </p>
            )}
            {v.rightOption != null && (
              <p className="text-[15px] leading-[1.55] text-ink-900">{de ? `Richtig ist: ${v.rightOption}` : `The right answer: ${v.rightOption}`}</p>
            )}
            <ConceptSources sources={v.sources} language={language} />
            {v.image && <ConceptMerkbild image={v.image} language={language} compact />}
          </ConceptVerdictSurface>
          {actions && (
            <ConceptVerdictTrust itemId={attempt.itemId} procedure={attempt.label.family === "procedure"} attempt={attempt} reported={reported}
              language={language} actions={actions} trust={trust} />
          )}
        </div>
      );
    }
    const pending = attempt.state === "pending";
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[14px] border border-dashed border-(--hairline-card) px-4 py-3 min-h-11">
        <span className="text-[13px] font-semibold text-ink-900 min-w-0 truncate">{label}</span>
        {pending ? (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-400 tnum">
            {/* a still clock, waiting looks like waiting (SY6): `queuePos` counts running tasks too, and null means no open
                task at all (a chain's earlier step waits for its last), so neither says „under way“ — spinners are for sends */}
            <ClockIcon aria-hidden="true" className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
            {[de ? "wird bewertet" : "being graded", attempt.queuePos !== null ? (de ? `Platz ${attempt.queuePos}` : `position ${attempt.queuePos}`) : null].filter(Boolean).join(" · ")}
          </span>
        ) : attempt.state === "ungraded" ? (
          actions && attempt.regradable
            ? <ConceptRegradeButton attemptId={attempt.id} language={language} actions={actions} />
            : <span className="text-[12px] text-ink-400">{de ? "Nicht bewertet" : "Not graded"}</span>
        ) : attempt.state === "void" ? (
          <span className="text-[12px] text-ink-400">{de ? "Diese Frage war fehlerhaft — zählt nicht" : "This question was faulty — it doesn't count"}</span>
        ) : null}
      </div>
    );
  }

  // ── graded: the row, or its one toggle ─────────────────────────────────────
  const word = verdictWordOf({ state: "graded", countsAs: "none", verdict: null, deep }, de);
  const chip = word ? (
    // a disputed grade's „Zählt nicht“ (tone mid) is neither the pass's sage nor the miss's clay
    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap ${word.tone === "pass" ? "bg-(--grade-pass-wash) text-(--grade-pass-text)" : word.tone === "mid" ? "bg-paper-2 text-ink-600" : "bg-(--grade-fail-wash) text-(--grade-fail-text)"}`}>{word.text}</span>
  ) : null;
  const rowClass = "w-full flex items-center justify-between gap-3 rounded-[14px] border border-(--hairline-card) bg-paper-1 px-4 py-2.5 min-h-11 text-left";
  const panelId = attempt ? `concept-result-${attempt.id}` : undefined;
  // UI-10: the same button closed and open (React keeps it, so does the focus; aria-expanded follows).
  // Open, the result names itself: the row's name and verdict stay as its accessible name only, and
  // the chevron turns up above the result.
  const toggle = onToggle && (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      className={open ? "tap-target btn-ghost-icon w-9 h-9 self-end -mb-2 flex items-center justify-center cursor-pointer" : `press-row ${rowClass} cursor-pointer`}
    >
      <span className={open ? "sr-only" : "text-[13px] font-semibold text-ink-900 min-w-0 truncate"}>{label}</span>
      <span className="flex items-center gap-2 shrink-0">
        <span className={open ? "sr-only" : undefined}>{chip}</span>
        <ChevronDownIcon className={`w-4 h-4 transition-transform ${open ? "rotate-180" : "text-ink-400"}`} strokeWidth={2} />
      </span>
    </button>
  );
  if (!open && !toggle) {
    return (
      <div className={rowClass}>
        <span className="text-[13px] font-semibold text-ink-900 min-w-0 truncate">{label}</span>
        {chip}
      </div>
    );
  }
  // Closed and open alike: the toggle first, then the panel or nothing (the same slots, so one button).
  if (!open) return <div className="flex flex-col gap-4">{toggle}{null}</div>;

  // ── graded, open: the verdict and what the slides say ───────────────────────
  // „Weiß ich nicht“ gave nothing to grade: the slides alone, as a quick item's reveal — with no quote to show (a legacy
  // item's elements cite no fact) it says so instead of promising one under its colon, as ConceptVerdict's headline does.
  const head = attempt?.dontKnow
    ? { tone: "neutral" as const, text: deep.sources.length ? (de ? "So steht es auf der Folie:" : "Here's what the slide says:")
      : (de ? "Notiert — die Folie hat dazu keinen Satz." : "Noted — the slide has no sentence on this.") }
    : word ?? { tone: "fail" as const, text: de ? "Nicht ganz" : "Not quite" };
  const appeal = attempt && actions && (attempt.appealAllowed || attempt.appeal)
    ? <ConceptAppealForm attempt={attempt} language={language} actions={actions} trust={trust} />
    : null;
  const panel = (
    <div id={panelId} className="flex flex-col gap-4">
      <ConceptVerdictSurface tone={head.tone} title={head.text} kicker={label}>
        <ConceptSources sources={deep.sources} language={language} />
        {deep.image && <ConceptMerkbild image={deep.image} language={language} compact />}
        {deep.audit === "disputed" && (
          <p className="text-[13px] font-semibold text-(--grade-fail-text)">{de ? "Zweitbewertung weicht ab — zählt nicht" : "Second grading differs — doesn't count"}</p>
        )}
      </ConceptVerdictSurface>
      {appeal && <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-1">{appeal}</div>}
    </div>
  );
  return toggle ? <div className="flex flex-col gap-4">{toggle}{panel}</div> : panel;
}
