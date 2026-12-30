"use client";
// ConceptRundeBar: the Runde's action bar (Prüfen, Weiß ich nicht; a mock sitting's Abgeben); it floats at the bottom and publishes --concept-bar-h.

import { useEffect, useRef } from "react";

/** Room between the bar's top and the task tray above it — the same clearance as
 *  `src/components/concepts/ConceptGradeBar.tsx › TRAY_CLEARANCE_PX`, the bar the ladder desk
 *  floats (only one of the two is ever mounted: the engine picks the desk; conceptui pins both). */
const TRAY_CLEARANCE_PX = 16;

export interface ConceptRundeBarProps {
  language: string;
  /** Between items (a verdict, a pro send): the bar stays in place, invisible and inert, so the tray
   *  and the toasts riding above it never jump; ConceptVerdict owns „Weiter“. */
  resting?: boolean;
  /** Quick items check here; a deep item submits through its confidence instead. */
  showCheck: boolean;
  /** There is something to check (`runde-state › hasQuickAnswer`). */
  canCheck: boolean;
  /** The answer is on its way: the buttons stay focusable (aria-disabled, never disabled — a
   *  focused button that turns disabled would drop the focus to the body). */
  checking: boolean;
  /** Which button sent the answer in flight (polish P4): that one holds (aria-busy; „Prüfen“ with its spinner). Null:
   *  neither did („Erst ansehen“, a mock's save) — nothing holds and „Prüfen“ keeps its own face, disabled on an empty
   *  field. Without it, a check is assumed. */
  heldBy?: "check" | "dontKnow" | null;
  /** Enter on an empty field armed „Weiß ich nicht“; a second Enter sends it. */
  armed: boolean;
  /** Floating at the bottom; false = in the flow under the item (a phone with the keyboard up). */
  sticky: boolean;
  onCheck: () => void;
  onDontKnow: () => void;
  /** A mock sitting's end, with `endLabel`. [owner, 2026-12-01] A study Runde has no end button: it ends when every
   *  question is answered (its summary posts the end); until then he can only pause (ConceptRundeHeader). */
  onEnd?: () => void;
  /** A mock sitting's end: „Abgeben“, the button's text and aria-label. Without it the bar has no end button. */
  endLabel?: string;
  /** A mock sitting's check: „Speichern“ in place of „Prüfen“ (a mock answer is sealed, never checked). */
  checkLabel?: string;
}

/**
 * The bar under the item while he answers (book §6.4 „Touch“). The Runde mounts it from the first
 * item until the summary — resting between items — so the variable it publishes lives as long as
 * the Runde shows an item. While it floats, the task tray (`src/components/jobs/BgTaskTray.tsx`)
 * and the toasts ride above it on --concept-bar-h, exactly as `ConceptGradeBar` publishes it; in the
 * flow and once unmounted the variable is gone. At 375 px it fits one row: „Prüfen“ keeps the room
 * its spinner needs, an armed hint takes a line of its own. A mock sitting names its buttons
 * „Speichern“ and „Abgeben“ (`checkLabel`, `endLabel`; book §6.5) — the only bar with an end button
 * since „Runde beenden“ left [owner, 2026-12-01].
 */
export function ConceptRundeBar({ language, resting = false, showCheck, canCheck, checking, heldBy = "check", armed, sticky, onCheck, onDontKnow, onEnd, endLabel, checkLabel }: ConceptRundeBarProps) {
  const de = language !== "english"; // German unless the account is English
  // „Prüfen“ sent it (a click or Enter): it holds down with its spinner until the reply (globals.css, polish P4).
  const held = checking && heldBy === "check";
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!sticky || !el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--concept-bar-h", `${el.offsetHeight + TRAY_CLEARANCE_PX}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--concept-bar-h");
    };
  }, [sticky]);

  return (
    <div
      ref={barRef}
      inert={resting}
      aria-hidden={resting || undefined}
      className={`${sticky ? "sticky z-30 bottom-[calc(4.5rem_+_env(safe-area-inset-bottom)_+_0.75rem)] md:bottom-[max(1.25rem,env(safe-area-inset-bottom))] zen:max-md:bottom-[calc(env(safe-area-inset-bottom)_+_0.75rem)] mt-6" : "mt-4"}${resting ? " invisible" : ""}`}
    >
      <div className="card-surface-elevated px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:gap-x-3">
        {showCheck && (
          <button
            type="button"
            disabled={!canCheck && !held}
            aria-disabled={checking || undefined}
            aria-busy={held || undefined}
            onClick={() => { if (!checking) onCheck(); }}
            className="btn-primary btn-md flex-1 sm:flex-none min-w-[6.5rem] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed aria-disabled:cursor-wait"
          >
            {/* in the padding, so „Prüfen“ never twitches; „Speichern“ fills the min width, its spinner stays in the row */}
            {held && <span aria-hidden="true" className={`spinner animate-spin shrink-0${checkLabel ? "" : " is-lead"}`} />}
            {checkLabel ?? (de ? "Prüfen" : "Check")}
          </button>
        )}
        <button
          type="button"
          aria-disabled={checking || undefined}
          aria-busy={(checking && heldBy === "dontKnow") || undefined}
          onClick={() => { if (!checking) onDontKnow(); }}
          className="btn-ghost is-bar shrink-0 max-sm:!px-2.5 aria-disabled:!cursor-wait"
        >
          {de ? "Weiß ich nicht" : "I don't know"}
        </button>
        {/* Mounted while the bar is, so the hint is announced when the arm starts; below sm it takes a
            line of its own under the buttons, and takes no room at all while nothing is armed. */}
        <span role="status" className={armed ? "order-last basis-full sm:order-none sm:basis-auto min-w-0 truncate text-[12px] text-ink-400" : "sr-only"}>
          {armed ? (de ? "Nochmal Enter = weiß ich nicht" : "Enter again = I don't know") : ""}
        </span>
        {endLabel && onEnd && (
          <button
            type="button"
            aria-disabled={checking || undefined}
            aria-label={endLabel}
            onClick={() => { if (!checking) onEnd(); }}
            className="btn-ghost is-bar is-quiet ml-auto shrink-0 max-sm:!px-2.5 aria-disabled:!cursor-wait"
          >
            {endLabel}
          </button>
        )}
      </div>
    </div>
  );
}
