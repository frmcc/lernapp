"use client";
// ConceptReportMenu, ConceptAppealForm, ConceptRegradeButton, ConceptVerdictTrust: the Runde's trust controls — report a faulty
// question, appeal a grade, regrade an answer left ungraded, and a quick result's row of them („Ich meinte das“, „Folie sagt etwas
// anderes“, „Einspruch“) wherever that result shows. Inline disclosures only (no overlay, no key listener); Escape closes them through
// conceptEscape. An open form is `data-trust-form`: the Runde root leaves its keys alone (`runde-keys.ts › TRUST_FORM_SELECTOR`).

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowPathIcon, EllipsisHorizontalIcon, FlagIcon, ScaleIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { ConceptSourceLine } from "@/components/concepts/ConceptSourceLine";
import { AutoGrowTextarea } from "@/components/ui/AutoGrowTextarea";
import { HelpTip } from "@/components/ui/HelpTip";
import { REPORT_REASON_LABEL, label, reportThanks } from "@/lib/concepts/concept-labels";
import type { ReportReason } from "@/lib/concepts/concept-item-contract";
import { appealOutcome } from "@/lib/concepts/runde-results";
import type { AttemptActions, TrustForm } from "@/lib/concepts/runde-state";
import type { AttemptView, VerdictView } from "@/lib/concepts/study-views";

/** The seven reasons in the order he reads them (book §6.4, D14). */
const REPORT_REASONS: readonly ReportReason[] = ["leak", "ambiguous", "wrong_key", "not_in_lecture", "slide_differs", "unclear", "other"];
/** His optional note: `concept-attempts.ts › reportItem` keeps 500 characters (conceptui pins both). */
const REPORT_NOTE_MAX = 500;
/** = `concept-verdicts.ts › APPEAL_MAX_CHARS`, which client code cannot import (conceptui pins both). */
const APPEAL_TEXT_MAX = 1_000;

/** What he wrote into a form, kept for the page's life by `report:<itemId>` / `appeal:<attemptId>`:
 *  an Escape closes the form, it never throws the text away — nor does a send that failed: nothing
 *  drops it before the POST answered (P10R2-COR-06). A filed report or appeal never opens its form
 *  again (a reported item is not served, one appeal per attempt), so its text simply stays unread. */
const drafts = new Map<string, string>();
function keepDraft(key: string, text: string): void {
  if (text) drafts.set(key, text);
  else drafts.delete(key);
}

/** The close cross of an open form: Escape does the same through conceptEscape. The focus goes back to
 *  the form's trigger first (`aria-controls`), so it never falls to the page body with the form. */
function CloseButton({ formId, onClose, de }: { formId: string; onClose: () => void; de: boolean }) {
  return (
    <button
      type="button"
      onClick={() => {
        document.querySelector<HTMLElement>(`[aria-controls="${formId}"]`)?.focus();
        onClose();
      }}
      aria-label={de ? "Schließen" : "Close"}
      className="tap-target btn-ghost-icon w-9 h-9 -mr-1.5 flex items-center justify-center cursor-pointer shrink-0"
    >
      <XMarkIcon className="w-4 h-4" strokeWidth={2} />
    </button>
  );
}

export interface ConceptReportMenuProps {
  itemId: string;
  /** The answer the report is about; null before he answered. */
  attemptId: string | null;
  /** In the item header before an answer: a „⋯“ trigger, and the item is skipped once reported. */
  beforeAnswer: boolean;
  /** The item is in the Runde's voided list: thank him instead of offering the menu again. */
  reported: boolean;
  /** A ticked case (`case_choice`): code retires it at once, nothing re-checks it — the thanks say so. */
  removed?: boolean;
  language: string;
  actions: AttemptActions;
  trust: TrustForm | null;
}

/** „Frage melden“: the seven reasons and an optional note, inline under its trigger — which stays
 *  mounted with a live aria-expanded and toggles it (hook-free: the Runde and the day view keep the
 *  focus when the form goes). */
export function ConceptReportMenu({ itemId, attemptId, beforeAnswer, reported, removed, language, actions, trust }: ConceptReportMenuProps) {
  const de = language !== "english"; // German unless the account is English
  const formId = `concept-report-${itemId}`;
  const open = !reported && trust?.kind === "report" && trust.itemId === itemId;
  // The thanks live in a status mounted with the menu, so they are spoken when the report is in (P10R2-UI-11).
  const thanks = (
    <p role="status" className={reported ? "text-[13px] leading-relaxed text-ink-600" : "sr-only"}>
      {reported ? reportThanks(de, removed === true) : ""}
    </p>
  );
  if (reported) return <>{thanks}{null}{null}</>;
  const title = de ? "Frage melden" : "Report question";
  const toggle = () => (open ? actions.closeTrust() : actions.openTrust({ kind: "report", itemId, attemptId }));
  const disclosure = { type: "button" as const, onClick: toggle, "aria-expanded": open, "aria-controls": open ? formId : undefined };
  return (
    <>
      {thanks}
      {beforeAnswer ? (
        <button {...disclosure} aria-label={title} className="tap-target btn-ghost-icon w-9 h-9 flex items-center justify-center cursor-pointer shrink-0">
          <EllipsisHorizontalIcon className="w-5 h-5" strokeWidth={1.8} />
        </button>
      ) : (
        <button {...disclosure} className="tap-target inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer">
          <FlagIcon className="w-3.5 h-3.5" strokeWidth={1.8} />
          {title}
        </button>
      )}
      {open && <ReportForm id={formId} itemId={itemId} attemptId={attemptId} beforeAnswer={beforeAnswer} de={de} actions={actions} />}
    </>
  );
}

/** The open report menu: a reason first (nothing is sent without one), the note optional. */
function ReportForm({ id, itemId, attemptId, beforeAnswer, de, actions }: { id: string; itemId: string; attemptId: string | null; beforeAnswer: boolean; de: boolean; actions: AttemptActions }) {
  const headingId = useId();
  const draftKey = `report:${itemId}`;
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState(() => drafts.get(draftKey) ?? "");
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  const send = () => {
    if (reason) void actions.report(itemId, reason, note.trim() || null, attemptId);
  };
  // A radiogroup: one tab stop (the chosen reason, else the first); ←/→/↑/↓ move to the next and pick it.
  const focusable = Math.max(0, REPORT_REASONS.findIndex((r) => r === reason));
  const onArrows = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    const at = radios.current.findIndex((b) => b === e.target);
    if (!step || at < 0 || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    const next = (at + step + REPORT_REASONS.length) % REPORT_REASONS.length;
    radios.current[next]?.focus();
    setReason(REPORT_REASONS[next]);
  };
  return (
    <div id={id} role="group" aria-labelledby={headingId} data-trust-form="" className="w-full basis-full max-sm:order-last rounded-[14px] border border-(--hairline-card) bg-paper-1 p-4 md:p-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span id={headingId} className="caps-label">{de ? "Frage melden" : "Report question"}</span>
        <CloseButton formId={id} onClose={actions.closeTrust} de={de} />
      </div>
      {/* Buttons, not native radios: a button owns its Enter (runde-keys.ts › OWNS_ENTER_SELECTOR), so the
          Runde root never reads it as „Weiter“. The first takes focus as the menu opens. */}
      <div role="radiogroup" aria-labelledby={headingId} onKeyDown={onArrows} className="grid grid-cols-1 sm:grid-cols-2 gap-1">
        {REPORT_REASONS.map((r, i) => {
          const checked = reason === r;
          return (
            <button
              key={r}
              ref={(el) => { radios.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={i === focusable ? 0 : -1}
              autoFocus={i === 0}
              onClick={() => setReason(r)}
              className={`press-row flex items-center gap-2.5 min-h-11 px-3 rounded-[10px] text-left text-[13px] transition-colors cursor-pointer ${checked ? "bg-paper-2 text-ink-900 font-semibold" : "text-ink-600 hover:bg-paper-2 hover:text-ink-900"}`}
            >
              <span aria-hidden="true" className={`w-3.5 h-3.5 rounded-full border shrink-0 ${checked ? "border-[4px] border-ink-900" : "border-ink-300"}`} />
              {label(REPORT_REASON_LABEL, r, de)}
            </button>
          );
        })}
      </div>
      <AutoGrowTextarea
        value={note}
        onChange={(e) => { const v = e.currentTarget.value; setNote(v); keepDraft(draftKey, v); }}
        maxLength={REPORT_NOTE_MAX}
        rows={2}
        aria-label={de ? "Was ist falsch? (optional)" : "What's wrong? (optional)"}
        placeholder={de ? "Was ist falsch? (optional)" : "What's wrong? (optional)"}
        className="input-inset w-full mt-3 px-4 py-3 text-base sm:text-sm leading-[1.6] resize-none overflow-hidden min-h-[72px]"
      />
      <button
        type="button"
        disabled={!reason}
        onClick={send}
        className="btn-secondary btn-md mt-3 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {beforeAnswer ? (de ? "Melden & überspringen" : "Report & skip") : (de ? "Melden" : "Report")}
      </button>
    </div>
  );
}

export interface ConceptAppealFormProps {
  attempt: AttemptView;
  language: string;
  actions: AttemptActions;
  trust: TrustForm | null;
}

/** „Einspruch“: one per attempt, within its window (`attempt.appealAllowed`); afterwards its ruling — the answer's
 *  verdict word and the page it rests on, never the model's note (D6, [owner, 2026-10-23]).
 *  The trigger stays mounted with a live aria-expanded and toggles the editor under it. */
export function ConceptAppealForm({ attempt, language, actions, trust }: ConceptAppealFormProps) {
  const de = language !== "english"; // German unless the account is English
  const appeal = attempt.appeal;
  const formId = `concept-appeal-${attempt.id}`;
  const open = !appeal && attempt.appealAllowed && trust?.kind === "appeal" && trust.attemptId === attempt.id;
  if (!appeal && !attempt.appealAllowed) return null;
  // The appeal's state lives in a status mounted with the trigger, so filing it is spoken (P10R2-UI-11).
  const status = (
    <div role="status" className={appeal ? "w-full basis-full flex flex-col gap-1 text-[13px] leading-relaxed" : "sr-only"}>
      {appeal && (
        <>
          <span className="caps-label">{de ? "Einspruch" : "Appeal"}</span>
          <p className={`flex items-center gap-1.5 ${appeal.state === "raised" ? "text-(--grade-pass-text) font-semibold" : "text-ink-900"}`}>
            {appeal.state === "pending" && <span aria-hidden="true" className="spinner animate-spin shrink-0 text-ink-400" />}
            {appealOutcome(attempt, de)}
          </p>
          {appeal.cardPatched && <p className="text-ink-600">{de ? "Karte korrigiert" : "Card corrected"}</p>}
          {/* The page the ruling rests on (its verified quote, or the fact a patch corrected): its words and slide. */}
          {appeal.state !== "pending" && appeal.state !== "error" && appeal.source && (
            <div className="mt-1"><ConceptSourceLine source={appeal.source} language={language} withAnchor quoteSize="body" /></div>
          )}
        </>
      )}
    </div>
  );
  if (appeal) return <>{status}{null}{null}</>;
  return (
    <>
      {status}
      <button
        type="button"
        onClick={() => (open ? actions.closeTrust() : actions.openTrust({ kind: "appeal", itemId: attempt.itemId, attemptId: attempt.id }))}
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        className="tap-target inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer"
      >
        <ScaleIcon className="w-3.5 h-3.5" strokeWidth={1.8} />
        {de ? "Einspruch" : "Appeal"}
      </button>
      {open && <AppealEditor id={formId} attempt={attempt} de={de} actions={actions} />}
    </>
  );
}

/** The open appeal: what is checked, his argument (≤ APPEAL_TEXT_MAX), „Einspruch senden“. */
function AppealEditor({ id, attempt, de, actions }: { id: string; attempt: AttemptView; de: boolean; actions: AttemptActions }) {
  const headingId = useId();
  const draftKey = `appeal:${attempt.id}`;
  const [text, setText] = useState(() => drafts.get(draftKey) ?? "");
  const deep = attempt.deep;
  const pages = deep?.pages.join(", ") ?? "";
  // one page: „der Folienseite 12“ / "slide 12" (VIS-6)
  const one = deep?.pages.length === 1;
  // an item without a concept (an integration item) has no card to check against (VIS15-5)
  const context = !deep ? null
    : deep.cardRev === null
      ? pages
        ? (de ? `Geprüft wird mit deiner Antwort und ${one ? "der Folienseite" : "den Folienseiten"} ${pages}.` : `Checked against your answer and ${one ? "slide" : "slides"} ${pages}.`)
        : (de ? "Geprüft wird mit deiner Antwort." : "Checked against your answer.")
    : pages
      ? (de ? `Geprüft wird mit deiner Antwort, der Karte (Rev. ${deep.cardRev}) und ${one ? "der Folienseite" : "den Folienseiten"} ${pages}.`
        : `Checked against your answer, the card (rev ${deep.cardRev}) and ${one ? "slide" : "slides"} ${pages}.`)
      : (de ? `Geprüft wird mit deiner Antwort und der Karte (Rev. ${deep.cardRev}).` : `Checked against your answer and the card (rev ${deep.cardRev}).`);
  const prompt = de ? "Was wurde falsch bewertet? Nenne, wenn möglich, die Folie." : "What was graded wrongly? Name the slide if you can.";
  const argument = text.trim();
  const send = () => {
    if (argument) void actions.appeal(attempt.id, argument);
  };
  return (
    <div id={id} role="group" aria-labelledby={headingId} data-trust-form="" className="w-full basis-full mt-2 rounded-[14px] border border-(--hairline-card) bg-paper-1 p-4 md:p-5">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="flex items-center gap-1.5 min-w-0">
          <span id={headingId} className="caps-label">{de ? "Einspruch gegen die Bewertung" : "Appeal this grade"}</span>
          {context && <HelpTip about={de ? "Einspruch gegen die Bewertung" : "Appeal this grade"} language={de ? "german" : "english"}>{context}</HelpTip>}
        </span>
        <CloseButton formId={id} onClose={actions.closeTrust} de={de} />
      </div>
      <AutoGrowTextarea
        autoFocus
        value={text}
        onChange={(e) => { const v = e.currentTarget.value; setText(v); keepDraft(draftKey, v); }}
        maxLength={APPEAL_TEXT_MAX}
        aria-label={prompt}
        placeholder={prompt}
        className="input-inset w-full px-4 py-3 text-base sm:text-sm leading-[1.6] resize-none overflow-hidden min-h-[88px]"
      />
      <button
        type="button"
        disabled={!argument}
        onClick={send}
        className="btn-secondary btn-md mt-3 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {de ? "Einspruch senden" : "Send appeal"}
      </button>
    </div>
  );
}

export interface ConceptRegradeButtonProps {
  attemptId: string;
  language: string;
  actions: AttemptActions;
}

/** An answer stored but never graded (a stop, a failed grade, O4): one tap queues it again. */
export function ConceptRegradeButton({ attemptId, language, actions }: ConceptRegradeButtonProps) {
  const de = language !== "english"; // German unless the account is English
  return (
    <button
      type="button"
      onClick={() => { void actions.regrade(attemptId); }}
      className="btn-secondary btn-md cursor-pointer"
    >
      <ArrowPathIcon aria-hidden="true" className="w-4 h-4 text-ink-400" strokeWidth={1.8} />
      {de ? "Nicht bewertet — erneut bewerten" : "Not graded — grade again"}
    </button>
  );
}

/** A quick result's quotes come from the Musterlösung alone: a calculation with no slide among its sources (P14 review SPEC14-04). */
export const verdictFromSheet = (v: VerdictView, procedure: boolean): boolean => (v.sources.length ? v.sources.every((s) => s.sheet) : procedure);

export interface ConceptVerdictTrustProps {
  itemId: string;
  /** The item is a calculation (its source is the Musterlösung unless its verdict names a slide). */
  procedure: boolean;
  attempt: AttemptView;
  /** The item is reported (voided): its answer is disputed no more. */
  reported: boolean;
  language: string;
  actions: AttemptActions;
  trust: TrustForm | null;
  /** The row's last control (the verdict screen's „Frage melden“). */
  children?: ReactNode;
}

/** [owner, 2026-10-23] D6's actions on a quick result, where it shows — under „Prüfen“, the Runde's summary rows, the day view's
 *  „Ansehen“ —, since a grade held 30 s mostly lands after „Weiter“: „Ich meinte das“ (a miss `overridable`), „Folie sagt etwas
 *  anderes“ (a miss), „Nicht bewertet — erneut bewerten“ (ungraded), „Einspruch“ (`appealAllowed`, or its ruling). */
export function ConceptVerdictTrust({ itemId, procedure, attempt, reported, language, actions, trust, children }: ConceptVerdictTrustProps) {
  const de = language !== "english"; // German unless the account is English
  const v = attempt.verdict;
  const missed = attempt.state === "graded" && attempt.countsAs === "miss";
  const canOverride = missed && !reported && !!v?.overridable;
  const slide = missed && !reported;
  const appealable = !!v && (attempt.appealAllowed || !!attempt.appeal);
  return (
    <>
      {(canOverride || slide || children || appealable) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1">
          {canOverride && (
            <button
              type="button"
              onClick={() => { void actions.override(attempt.id); }}
              className="tap-target inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-900 hover:underline underline-offset-2 cursor-pointer"
            >
              {de ? "Ich meinte das" : "That's what I meant"}
            </button>
          )}
          {slide && (
            <button
              type="button"
              onClick={() => { void actions.report(itemId, "slide_differs", null, attempt.id); }}
              className="tap-target inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer"
            >
              {/* a calculation's source is its Musterlösung unless its verdict names a slide (the report reason stays slide_differs) */}
              {v && verdictFromSheet(v, procedure) ? (de ? "Musterlösung sagt etwas anderes" : "The model solution says otherwise") : de ? "Folie sagt etwas anderes" : "The slide says otherwise"}
            </button>
          )}
          {children}
          {/* one row with the rest (design pass 2026-12-30): its editor and its ruling take a row of their own (basis-full) */}
          {appealable && <ConceptAppealForm attempt={attempt} language={language} actions={actions} trust={trust} />}
        </div>
      )}
      {v && attempt.state === "ungraded" && attempt.regradable && (
        <div className="px-1"><ConceptRegradeButton attemptId={attempt.id} language={language} actions={actions} /></div>
      )}
    </>
  );
}
