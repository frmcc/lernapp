"use client";
// ConceptRunde: one Runde on screen — root keys and focus, the item and its verdict, the summary, the action bar; a mock sitting's frame.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { ConceptDeepItem } from "@/components/concepts/ConceptDeepItem";
import { ConceptDeepResult } from "@/components/concepts/ConceptDeepResult";
import { ConceptImageTap, imageTapFor } from "@/components/concepts/ConceptImageTap";
import { ConceptMockConfirm, ConceptMockSitting } from "@/components/concepts/ConceptMockSitting";
import { ConceptQuickItem } from "@/components/concepts/ConceptQuickItem";
import { ConceptRundeBar } from "@/components/concepts/ConceptRundeBar";
import { ConceptRundeChips, ConceptRundeHeader, ConceptRundeLine } from "@/components/concepts/ConceptRundeHeader";
import { ConceptRundeIntro } from "@/components/concepts/ConceptRundeIntro";
import { ConceptRundeSummary } from "@/components/concepts/ConceptRundeSummary";
import { ConceptReportMenu } from "@/components/concepts/ConceptTrust";
import { ConceptVerdict } from "@/components/concepts/ConceptVerdict";
import { ConceptWorkArea } from "@/components/concepts/ConceptWorkArea";
import type { ConceptDeskBundle } from "@/hooks/useConceptDesk";
import { hasAnswer } from "@/lib/concepts/answer-compose";
import { FAMILY_LABEL, familyLabelOf, itemHeaderLabel, label, moduleTag } from "@/lib/concepts/concept-labels";
import type { Confidence } from "@/lib/concepts/concept-item-contract";
import {
  LEVEL_OF, OWNS_ENTER_SELECTOR, TRUST_FORM_SELECTOR, VERDICT_OF, deepAnswer, dontKnowAnswer, keyAction, type KeyContext, type KeyInput,
} from "@/lib/concepts/runde-keys";
import { answeredAll, answersAt, chainDone, landedResults, progressOf, resultLabel, throughOf } from "@/lib/concepts/runde-results";
import {
  answerOf, chainStepOf, criterionNow, currentItem, focusTarget, hasQuickAnswer, rescueOf, summaryWaits, viewOf, type RundeControls, type RundeDraft, type RundeState,
} from "@/lib/concepts/runde-state";
import type { AnswerMode, RundeIntroView } from "@/lib/concepts/study-views";

const EMPTY_DRAFT: RundeDraft = {};
/** Quick items answer in the Runde's own fields; the rest are deep (sheet, chain). */
const QUICK_MODES: ReadonlySet<AnswerMode> = new Set<AnswerMode>(["line", "sentence", "lines", "choice", "verdict", "numeric"]);
/** Below md (768 px) a focused text field puts the action bar in the flow under it (iOS keyboard). */
const PHONE_QUERY = "(max-width: 767.9px)";
const subscribePhone = (onChange: () => void) => {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};
/** What a press on empty root space must not steal focus from. */
const INTERACTIVE = 'a[href], button, input, textarea, select, summary, label, canvas, [contenteditable], [role="radio"], [role="button"], [role="switch"], [role="tab"]';
const isTextField = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
/** A field he can type in: a locked one is no text field for the keys (P10R2-UI-10). */
const typable = (el: EventTarget | null): boolean => isTextField(el) && !(el as HTMLInputElement).readOnly;

/** Focus that left the Runde (where v1's dashboard Enter, removed 2026-11-29, started a review): the body, or a container
 *  around the Runde (`<main tabIndex={-1}>` after a blank press); a control elsewhere or a dialog keeps it. */
function focusLost(root: HTMLElement): boolean {
  const a = document.activeElement;
  return !a || a === document.body || (a !== root && a.contains(root));
}

/** While a Runde is up, a lost focus (`focusLost`: a blank press on the desk, a control removed under it)
 *  goes back to its root (`data-runde-root` in `scope`) a tick later; ConceptDesk calls it from its
 *  mouse-down and focus-out, no document or window listener (book §6.0). */
export function refocusRundeSoon(scope: HTMLElement): void {
  window.setTimeout(() => {
    const root = scope.querySelector<HTMLElement>("[data-runde-root]");
    if (root && focusLost(root)) root.focus({ preventScroll: true });
  }, 0);
}

export interface ConceptRundeProps {
  state: RundeState;
  controls: RundeControls;
  /** Quick-item drafts by item id (kept by the hook across a pause); deep drafts live in `sheet`. */
  drafts: Record<string, RundeDraft>;
  /** `conceptDesk.sheet`: QuizTaskCard's answer maps and tools; a chain step's text sits in its
   *  `individualAnswers` too. */
  sheet: ConceptDeskBundle["sheet"];
  language: string;
  /** The landed result opened under the current item (from the rail or the pill). */
  openResultId: string | null;
  /** A mock sitting's countdown and „Abgeben“ (`useConceptMock`), used while `runde.mode` is "mock". */
  mock?: { remainingMs: number | null; submitting: boolean; onConfirmSubmit(): void; onCancelSubmit(): void; onSubmit(): void };
  /** [2026-11-29] „Überblick zuerst“: the intro to show in the item's place (`useConceptRunde`'s `intro`, by
   *  `runde-results.ts › introFor`), with `onDismissIntro(lectureId)` going on to the item. Absent or null: the item. */
  intro?: RundeIntroView | null;
  onDismissIntro?: (lectureId: string) => void;
}

/**
 * A study Runde (book §6.4, §6.5): one item at a time in the planner's order, code verdicts at once, pro
 * grades streamed in. The root <section> owns every key (React `onKeyDown` → `runde-keys.ts › keyAction`,
 * no document or window listener) and preventDefaults each it handles, so `useGlobalShortcuts`' Enter
 * never starts a v1 review; an open report or appeal form keeps its keys. Focus follows
 * `runde-state › focusTarget`; fields go readOnly, never disabled, while checking; a lost focus comes
 * back. A quick item stays above its verdict, locked; a full calculation submits through its confidence,
 * a faded or full one has a working area (`ConceptWorkArea`). A mock sitting (§6.5): sealed answers.
 */
export function ConceptRunde({ state, controls, drafts, sheet, language, openResultId, mock, intro = null, onDismissIntro }: ConceptRundeProps) {
  const de = language !== "english"; // German unless the account is English
  const rootRef = useRef<HTMLElement>(null);
  const fieldRef = useRef<HTMLElement | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement | null>(null);
  const unsureRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const introRef = useRef<HTMLButtonElement>(null);
  const verdictRef = useRef<HTMLDivElement>(null);
  const blurTimerRef = useRef<number | null>(null);
  const setField = useCallback((el: HTMLElement | null) => { fieldRef.current = el; }, []);
  const setReason = useCallback((el: HTMLTextAreaElement | null) => { reasonRef.current = el; }, []);
  /** The header pill's results section, opened for this Runde only (P10R2-UI-04). */
  const [resultsOpenFor, setResultsOpenFor] = useState<string | null>(null);
  /** The RETRY whose parent result he opened (closed by default, P10R2-UI-02). */
  const [parentOpenFor, setParentOpenFor] = useState<string | null>(null);
  const [tappedFacts, setTappedFacts] = useState<readonly string[]>([]);
  const [textFocused, setTextFocused] = useState(false);
  /** What sent the answer in flight: the bar button (polish P4) or the confidence level (P10) holds down until the
   *  reply; any other send („Erst ansehen“, a mock's save before „Abgeben“) holds nothing. */
  const [sentBy, setSentBy] = useState<"check" | "dontKnow" | Confidence | null>(null);
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => false);

  const { phase, runde } = state;
  const sitting = runde?.mode === "mock" && mock ? mock : null;
  const confirming = !!sitting && phase === "confirmSubmit";
  const item = currentItem(state);
  const draft = (item && drafts[item.id]) || EMPTY_DRAFT;
  const quick = !!item && QUICK_MODES.has(item.answerMode);
  // a full calculation in study submits through its confidence (book §5.3.1): no „Prüfen“
  const threeQuick = quick && !sitting && item?.confidenceMode === "three";
  const step = item?.answerMode === "chain" ? chainStepOf(state, item.id) : null;
  const answered = !item ? false : quick ? hasQuickAnswer(item, draft) : hasAnswer(item.id, sheet.individualAnswers, sheet.answerSketches);
  const onItem = phase === "answering" || phase === "checking";
  const checking = phase === "checking";
  // A send that ended forgets what sent it, and so does one the hook never started (a sheet's too large images):
  // reset in render, no effect, no extra commit. A send that starts is `checking` in the same render as its setter.
  if (!checking && sentBy !== null) setSentBy(null);
  const heldBy = sentBy === "check" || sentBy === "dontKnow" ? sentBy : null;
  const picked = checking && sentBy !== null && sentBy !== "check" && sentBy !== "dontKnow" ? sentBy : null;
  // „Überblick zuerst“: a new lecture's intro stands in the item's place until he goes on (never in a mock)
  const introUp = !!intro && !!onDismissIntro && phase === "answering" && !sitting;
  const goOn = () => { if (intro && onDismissIntro) onDismissIntro(intro.lectureId); };

  // ---- Focus (spec §6): the target on a phase or cursor change and when a form closes; an open form
  // holding the focus keeps it.
  const target = focusTarget(state);
  const formOpen = state.trust !== null;
  const cursor = state.cursor;
  const sheetEls = sheet.answerElsRef;
  const sheetItem = item?.answerMode === "sheet";
  const doneSaid = useRef(false);
  useEffect(() => {
    const root = rootRef.current;
    if (phase !== "summary") doneSaid.current = false;
    if (!target || !root) return;
    // Only a focus inside the open form stays (P10R2-UI-10).
    if (formOpen && document.activeElement?.closest(TRUST_FORM_SELECTOR)) return;
    if (introUp) {
      // the intro's „Los geht's“ takes the focus (inside the root: Enter goes on, never a v1 review)
      (introRef.current ?? root).focus({ preventScroll: true });
      return;
    }
    if (phase === "summary") {
      // „Runde fertig“ is read out: its heading takes the focus (inside the root, so Enter stays swallowed) — once: a form
      // he closes further down leaves the focus on its trigger, so he keeps his place in the list.
      if (doneSaid.current && document.activeElement !== root && root.contains(document.activeElement)) return;
      doneSaid.current = true;
      (root.querySelector<HTMLElement>("[data-runde-heading]") ?? root).focus({ preventScroll: true });
      return;
    }
    if (phase === "confirmSubmit") {
      // a mock's „… trotzdem abgeben?“ is read out, in view (inside the root: Enter stays swallowed)
      const ask = root.querySelector<HTMLElement>("[data-mock-confirm]");
      ask?.scrollIntoView({ block: "nearest" });
      (ask ?? root).focus({ preventScroll: true });
      return;
    }
    if (target === "next") {
      verdictRef.current?.scrollIntoView({ block: "nearest" });
      if (nextRef.current) nextRef.current.focus();
      else root.focus({ preventScroll: true });
      return;
    }
    // A sheet's answer box registers itself on focus; until then its card reported it (fieldRef).
    const candidates = target === "field" ? [sheetItem && cursor ? sheetEls.current[cursor] : null, fieldRef.current] : [];
    const field = candidates.find((el): el is HTMLElement => !!el && el.isConnected && root.contains(el));
    if (field) field.focus();
    else root.focus({ preventScroll: true });
  }, [target, phase, cursor, formOpen, sheetItem, sheetEls, introUp]);
  // Whatever unmounts under the focus (a closed result, the picture tap, a sent form), it never stays
  // where Enter starts a v1 review: „Weiter“ under a verdict, else the root (`runde-state.ts › rescueOf`).
  useEffect(() => {
    const root = rootRef.current;
    const to = root ? rescueOf(phase, focusLost(root), target) : null;
    if (to === "next" && nextRef.current) nextRef.current.focus({ preventScroll: true });
    else if (to) root?.focus({ preventScroll: true });
  });

  // ---- The bar's place: in the flow under the field on a phone with the keyboard up; leaving a field
  // applies a tick later (a tap on the in-flow bar lands first).
  const clearBlurTimer = () => {
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    blurTimerRef.current = null;
  };
  useEffect(() => () => { if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current); }, []);
  const recheckSoon = () => {
    clearBlurTimer();
    blurTimerRef.current = window.setTimeout(() => {
      blurTimerRef.current = null;
      const active = document.activeElement;
      setTextFocused(isTextField(active) && !!rootRef.current?.contains(active));
    }, 0);
  };
  const onFocusIn = (e: FocusEvent<HTMLElement>) => {
    if (!isTextField(e.target)) { recheckSoon(); return; }
    clearBlurTimer();
    setTextFocused(true);
  };
  const onFocusOut = (e: FocusEvent<HTMLElement>) => { if (isTextField(e.target)) recheckSoon(); };
  const onRootMouseDown = (e: MouseEvent<HTMLElement>) => {
    if (e.target === e.currentTarget || !(e.target as Element).closest(INTERACTIVE)) rootRef.current?.focus({ preventScroll: true });
  };

  // ---- Answers: the hook composes a sheet's text and reads a chain step's; it adds the client
  // attempt id, answerMs and the exam mode.
  const submitQuick = () => {
    if (!item || !quick || phase !== "answering" || !hasQuickAnswer(item, draft)) return;
    setSentBy("check");
    controls.submit(answerOf(item, draft));
  };
  const submitDeep = (confidence: Confidence) => {
    if (!item || phase !== "answering" || !answered || (quick && !threeQuick)) return;
    setSentBy(confidence);
    if (threeQuick) controls.submit({ ...answerOf(item, draft), confidence });
    else controls.submit(deepAnswer(item.id, step?.key ?? null, confidence));
  };
  const submitDontKnow = () => {
    if (!item || phase !== "answering") return;
    setSentBy("dontKnow");
    controls.submit(dontKnowAnswer(item.id, step?.key ?? null));
  };
  /** A mock's deep answer: saved sealed, no confidence (book §6.5). */
  const saveDeep = () => {
    if (item && !quick && phase === "answering" && answered) controls.submit({ itemId: item.id, ...(step ? { stepId: step.key } : {}), confidence: null, guessed: false, dontKnow: false });
  };
  const setDraft = (patch: RundeDraft) => { if (item) controls.setDraft(item.id, { ...draft, ...patch }); };

  // ---- Keys (spec §6): one table in runde-state, every hit preventDefault-ed here.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (introUp) {
      // A plain Enter goes on from the intro — unless a control owns it: „Pause“ pauses, and „Los geht's“ goes on by its
      // own click (once). Every key of the item behind the intro waits until then.
      const t = e.target instanceof HTMLElement ? e.target : null, owner = !!t?.matches(OWNS_ENTER_SELECTOR);
      // on the brief's player Enter neither goes on nor reaches the dashboard's shortcut (a v1 review): it is swallowed
      const onBrief = !!t?.closest("[data-runde-intro-brief]");
      if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.nativeEvent.isComposing) {
        if (onBrief) e.preventDefault();
        else if (!owner) { e.preventDefault(); goOn(); }
      }
      return;
    }
    const t = e.target instanceof HTMLElement ? e.target : null;
    const input: KeyInput = {
      key: e.key, code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, defaultPrevented: e.defaultPrevented,
      composing: e.nativeEvent.isComposing || e.key === "Process" || e.nativeEvent.keyCode === 229,
      // A report or appeal form keeps its own keys: a newline in its note, a digit on a reason.
      inForm: !!t?.closest(TRUST_FORM_SELECTOR),
      // A chosen option does not own Enter (it checks, as a radio's Enter submits its form); an
      // unchosen one's own Enter picks it.
      inText: typable(t), ownsEnter: !!t && t.matches(OWNS_ENTER_SELECTOR) && !(t.hasAttribute("data-option") && t.getAttribute("aria-checked") === "true"),
      numberField: !!t?.closest("[data-number-field]"),
    };
    const ctx: KeyContext = {
      phase, answerMode: item?.answerMode ?? null, confidenceMode: item?.confidenceMode ?? null, confidenceFocused: !!t?.closest("[data-confidence]"),
      optionCount: item?.options?.length ?? 0, hasAnswer: answered, armed: state.armedDontKnow, verdictChosen: draft.verdict !== undefined,
    };
    const hit = keyAction(input, ctx);
    if (!hit) return;
    e.preventDefault();
    switch (hit.action) {
      case "check": submitQuick(); break;
      case "next": controls.next(); break;
      case "arm": controls.armDontKnow(); break;
      case "dontKnow": submitDontKnow(); break;
      case "focusConfidence": unsureRef.current?.focus(); break;
      case "confidence1": case "confidence2": case "confidence3": {
        const level = LEVEL_OF[hit.action];
        if (level) submitDeep(level);
        break;
      }
      case "choose": {
        // The chosen option takes the focus, so the next Enter checks it (`KeyInput.ownsEnter`).
        const option = item?.options?.[hit.option ?? -1];
        if (option && !checking) {
          setDraft({ choice: option.key });
          rootRef.current?.querySelector<HTMLElement>(`[data-option="${option.key}"]`)?.focus();
        }
        break;
      }
      case "verdictTrue": case "verdictFalse":
        if (!checking) setDraft({ verdict: VERDICT_OF[hit.action] });
        reasonRef.current?.focus();
        break;
      case "toggleGuess": if (!checking) setDraft({ guessed: !draft.guessed }); break;
      case "swallow": break;
    }
  };

  if (phase === "idle") return null;
  // the module's code, its name where the code is derived (VIS11-1)
  const moduleShown = runde ? moduleTag(runde.moduleCode, runde.moduleName) : "";
  // a sitting: the item's own number (as on its card and grid); its queue is frozen
  const at = sitting && runde ? runde.items.findIndex((x) => x.id === state.cursor) : -1;
  const progress = sitting && runde && at >= 0 ? { i: at + 1, n: runde.items.length, again: 0 } : progressOf(state);
  // The line under the header (polish P7): a study Runde's (a sitting has its own count); on the summary only when the Runde
  // ran to its end, not after an early end. It stays in place while the summary waits for grades — one step short, filled
  // by the last pass — so nothing mounts and moves the card when „Wird noch bewertet …“ turns into „Runde fertig“.
  const through = runde?.mode === "study" ? throughOf(state) : null;
  const lineShown = through !== null && (phase !== "summary" || answeredAll(state));
  // The summary lists its deep results itself (ConceptRundeSummary); no second list under it.
  const results = phase === "summary" ? [] : landedResults(state);
  const resultsShown = results.length > 0 && ((!!runde && resultsOpenFor === runde.id) || results.some((v) => v.id === openResultId));
  // The pill opens the section and closes it with its open result (below xl its one toggle).
  const toggleResults = () => {
    if (!resultsShown) { setResultsOpenFor(runde?.id ?? null); return; }
    setResultsOpenFor(null);
    if (openResultId && results.some((v) => v.id === openResultId)) controls.openResult(null);
  };
  const family = item ? familyLabelOf(item, de) : null;
  const headerParts = sitting ? [de ? "Probeklausur" : "Mock exam"] : item ? [family, item.headerLecture || null, item.headerConcept].filter((p): p is string => !!p) : [];
  // Above a quick item's verdict the chips row holds its place, hidden, as it stood while he answered (polish P1: the card
  // stays still): read without the verdict's own answer, which would drop or add a chip.
  const held = quick && phase === "verdict";
  const asked = held && runde && state.lastAttempt ? { ...state, runde: { ...runde, attempts: runde.attempts.filter((a) => a.id !== state.lastAttempt?.id) } } : state;
  const crit = item ? criterionNow(asked, item.id) : null;
  const answers = item ? answersAt(asked, item.id) : [];
  const previous = answers[answers.length - 1];
  const chips: { text: string; miss?: boolean }[] = !item || !(onItem || held) ? [] : sitting ? (item.examFormat ? [{ text: de ? "Klausurformat" : "Exam format" }] : []) : [
    ...(item.intake ? [{ text: de ? "Neu" : "New" }] : []),
    ...(crit && crit.need > crit.have ? [{ text: de ? `noch ${crit.need - crit.have}× richtig` : `${crit.need - crit.have} more correct` }] : []),
    ...(item.examFormat ? [{ text: de ? "Klausurformat" : "Exam format" }] : []),
    ...(item.refresh ? [{ text: de ? "Auffrischung" : "Refresh" }] : []),
    // A chip never repeats the header's family label (familyLabelOf already names a relearn twin so).
    ...(item.labelKey === "relearn" && family !== label(FAMILY_LABEL, "relearn", de) ? [{ text: label(FAMILY_LABEL, "relearn", de) }] : []),
    ...(previous?.micro && !previous.micro.ok ? [{ text: de ? "Kommt nochmal (Bewertung eingegangen)" : "Comes back (grade arrived)", miss: true }] : []),
  ];
  const lookFirst = !!item && item.intake && (onItem || held) && !sitting;   // „Erst ansehen“ (held: hidden, no tap)
  const reported = !!item && state.voided.includes(item.id);
  const verdictAttempt = phase === "verdict" ? viewOf(state, state.lastAttempt) : null;
  const confirmImage = controls.confirmImage;
  const imageCheck = confirmImage ? imageTapFor(item?.imageCheck, onItem || phase === "verdict", tappedFacts) : null;
  const errorText = !state.error ? null : {
    send: de ? "Nicht gesendet — nochmal versuchen" : "Not sent — try again",
    offline: de ? "Offline? Deine Antwort bleibt hier stehen." : "Offline? Your answer stays here.",
    conflict: de ? "Schon auf einem anderen Gerät beantwortet." : "Already answered on another device.",
    too_long: de ? "Zu lang — kürze deine Antwort." : "Too long — shorten your answer.",
    refused: de ? "Diese Antwort ließ sich nicht senden — prüfe sie." : "This answer could not be sent — check it.",
  }[state.error];

  return (
    <section
      ref={rootRef}
      data-runde-root=""
      role="region"
      aria-label={sitting ? `${headerParts[0]} ${moduleShown}`.trim() : moduleShown ? (de ? `Runde ${moduleShown}` : `Round ${moduleShown}`) : (de ? "Runde" : "Round")}
      tabIndex={-1}
      className="outline-none"
      onKeyDown={onKeyDown}
      onMouseDown={onRootMouseDown}
      onFocus={onFocusIn}
      onBlur={onFocusOut}
    >
      <ConceptRundeHeader
        language={language} onPause={() => controls.pause()} moduleShown={moduleShown} parts={headerParts} progress={progress}
        results={results.length} resultsShown={resultsShown} onToggleResults={toggleResults}
        // „⋯“ before an answer: „Melden & überspringen“ (the reducer moves on once reported).
        report={item && onItem && !introUp && (
          <ConceptReportMenu itemId={item.id} attemptId={null} beforeAnswer reported={reported} removed={item.family === "case_choice"} language={language} actions={controls} trust={state.trust} />
        )}
        line={runde && through !== null && lineShown ? <ConceptRundeLine key={runde.id} through={through} /> : null}
      />

      {/* A mock sitting under the header (never delayed: its grading starts at „Abgeben“). */}
      {sitting && runde ? (
        <ConceptMockSitting runde={runde} cursor={state.cursor} statuses={state.statuses} remainingMs={sitting.remainingMs} confirming={confirming}
          language={language} onGoto={controls.goto} onConfirmSubmit={sitting.onConfirmSubmit} onCancelSubmit={sitting.onCancelSubmit} />
      ) : runde?.gradingDelayed && (
        <p className="mb-3 text-[12px] text-ink-400">
          {de ? "Bewertungen können sich kurz verzögern — im Hintergrund wird noch gebaut." : "Grading may take a moment — cards are still being built in the background."}
        </p>
      )}
      {errorText && <p role="alert" className="mb-3 text-[13px] font-semibold text-(--grade-fail-text)">{errorText}</p>}

      {/* One slot for both (the intro stands where the item's chips would): an added sibling would shift every useId below
          it, and the study renders are byte-pinned (tests/test-concept-library-8.ts). Keyed by item: a new item's row is
          dealt with its card (polish P2). */}
      {introUp && intro
        ? <ConceptRundeIntro intro={intro} language={language} goRef={introRef} onGo={goOn} />
        : item && <ConceptRundeChips key={item.id} chips={chips} onLookFirst={lookFirst ? () => controls.study(item.id) : undefined} busy={checking || held} held={held} language={language} />}

      {/* wait-line-in: shown only if the load outlasts --delay-wait-line (polish P3); in the page from the start */}
      {(phase === "loading" || !runde) && (
        <p className="py-10 text-center text-[14px] text-ink-400 wait-line-in">{de ? "Runde wird geladen…" : "Loading the round…"}</p>
      )}

      {/* The item stays above its verdict, locked (book §6.4); inert above a mock's „… trotzdem abgeben?“. */}
      {item && !introUp && (onItem || (quick && phase === "verdict") || confirming) && (
        <div inert={confirming || undefined}>
          {/* Dealt (polish P2): a new item rises in once (`.tab-panel-in`, no exit, its field mounts in the same commit);
              keyed by item, so its verdict, a chain's next step and a mock's confirm never replay it. */}
          <div key={item.id} className="tab-panel-in">
            {/* A RETRY's parent result: a closed row he may open, never open above the prompt it would answer. */}
            {item.retryOf && (
              <div className="mb-4">
                <ConceptDeepResult
                  attempt={null}
                  deep={item.retryOf.result}
                  label={itemHeaderLabel(item, de)}
                  language={language}
                  open={parentOpenFor === item.id}
                  onToggle={() => setParentOpenFor((o) => (o === item.id ? null : item.id))}
                  actions={null}
                  trust={null}
                />
              </div>
            )}
            {quick ? (
              <div className="card-surface-elevated p-6 md:p-8 relative">
                <ConceptQuickItem
                  item={item}
                  draft={draft}
                  onDraft={(d) => controls.setDraft(item.id, d)}
                  language={language}
                  readOnly={!onItem || checking}
                  answered={!onItem}
                  blockPaste={sheet.blockAnswerPaste}
                  fieldRef={setField}
                  reasonRef={setReason}
                  onConfidence={threeQuick && onItem ? submitDeep : undefined}
                  unsureRef={unsureRef}
                  picked={picked}
                />
              </div>
            ) : (
              <ConceptDeepItem
                item={item}
                idx={Math.max(0, (progress?.i ?? 1) - 1)}
                sheet={sheet}
                language={language}
                readOnly={checking}
                step={step}
                doneSteps={step ? chainDone(state, item) : []}
                hasAnswer={answered}
                onConfidence={submitDeep}
                fieldRef={setField}
                unsureRef={unsureRef}
                onSave={sitting ? saveDeep : undefined}
                picked={picked}
              />
            )}
            {/* a faded or full calculation's working area, never graded (book §6.4) */}
            {item.procedure && item.procedure.stage !== "worked" && phase !== "verdict" && (
              <ConceptWorkArea item={item} idx={Math.max(0, (progress?.i ?? 1) - 1)} sheet={sheet} language={language} />
            )}
          </div>
        </div>
      )}

      {item && phase === "verdict" && verdictAttempt && (
        <div ref={verdictRef} className={quick ? "mt-4" : undefined}>
          <ConceptVerdict
            item={item}
            attempt={verdictAttempt}
            reported={reported}
            language={language}
            actions={controls}
            trust={state.trust}
            onNext={() => controls.next()}
            nextRef={nextRef}
          />
        </div>
      )}

      {/* Mounted with the Runde, so „sent“ is spoken (P10R2-UI-11). */}
      <p className="sr-only" role="status" aria-live="polite">{phase === "sent" ? (de ? "Abgegeben — wird bewertet." : "Submitted — being graded.") : ""}</p>
      {phase === "sent" && (
        <div className="card-surface p-6 md:p-8 text-[15px] text-ink-600">
          {de ? "Abgegeben — wird bewertet. Weiter geht's." : "Submitted — being graded. On you go."}
        </div>
      )}

      {phase === "summary" && runde && (
        <ConceptRundeSummary
          runde={runde}
          language={language}
          actions={controls}
          trust={state.trust}
          openResultId={openResultId}
          onOpenResult={controls.openResult}
          onNextRunde={(key) => { const go = () => controls.start(key); void controls.end().then(go, go); }}
          onBackToDay={() => { const go = () => controls.pause(); void controls.end().then(go, go); }}
          voided={state.voided}
          waiting={summaryWaits(state)}
          onPause={controls.pause}
        />
      )}

      {/* A fact read from a picture, first use (decision (b)): the page only, one tap; shown once
          `controls.confirmImage` posts it. */}
      {item && !introUp && imageCheck && confirmImage && (
        <ConceptImageTap page={imageCheck.page} language={language} onTap={(ok) => {
          setTappedFacts((prev) => [...prev, imageCheck.factId]);
          confirmImage(imageCheck.factId, ok);
        }} />
      )}

      {/* Under the item, before the results (on a phone in the flow, under the field); between items it
          rests in place, invisible and inert, so the tray stays put. A mock's confirm row takes its place. */}
      {confirming && sitting && runde ? (
        <ConceptMockConfirm runde={runde} statuses={state.statuses} submitting={sitting.submitting} language={language}
          onSubmit={sitting.onSubmit} onCancelSubmit={sitting.onCancelSubmit} />
      ) : item && !introUp && (onItem || phase === "verdict" || phase === "sent") && (
        <ConceptRundeBar
          language={language}
          resting={!onItem}
          showCheck={quick && !threeQuick}
          canCheck={quick && answered}
          checking={checking}
          heldBy={heldBy}
          armed={state.armedDontKnow}
          sticky={!(phone && textFocused)}
          onCheck={submitQuick}
          onDontKnow={submitDontKnow}
          onEnd={sitting ? sitting.onConfirmSubmit : undefined}
          endLabel={sitting ? (de ? "Abgeben" : "Submit") : undefined}
          checkLabel={sitting ? (de ? "Speichern" : "Save") : undefined}
        />
      )}

      {/* Results landed while he answers: below xl through the header pill, at any width when opened
          from the rail; opening one never moves focus or scrolls. */}
      {resultsShown && (
        <div id="concept-runde-results" className="mt-6 flex flex-col gap-3">
          <p className="caps-label">{de ? "Neue Ergebnisse" : "New results"}</p>
          {results.map((v) => (
            <ConceptDeepResult
              key={v.id}
              attempt={v}
              deep={v.deep}
              label={resultLabel(v, de)}
              language={language}
              open={openResultId === v.id}
              onToggle={() => controls.openResult(openResultId === v.id ? null : v.id)}
              actions={controls}
              trust={state.trust}
            />
          ))}
        </div>
      )}
    </section>
  );
}
