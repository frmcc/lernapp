"use client";
// ConceptConfidence, GuessChip: a deep item's submit („Abgeben — wie sicher bist du?“: geraten · unsicher · sicher) and a quick item's „geraten“ toggle.

import { useId, useRef, type KeyboardEvent, type Ref } from "react";
import { CONFIDENCE_LABEL, label } from "@/lib/concepts/concept-labels";
import type { Confidence } from "@/lib/concepts/concept-item-contract";

/** In key order: 1 geraten · 2 unsicher · 3 sicher (`src/lib/concepts/runde-keys.ts › LEVEL_OF`, pinned equal). */
const LEVELS: readonly Confidence[] = ["guess", "unsure", "sure"];

/** One ref for several owners (the group's own list and the Runde's „unsicher“ target). */
function setRef<T>(ref: Ref<T> | undefined, el: T | null): void {
  if (typeof ref === "function") ref(el);
  else if (ref) (ref as { current: T | null }).current = el;
}

export interface ConceptConfidenceProps {
  language: string;
  /** No answer yet: the three buttons stay disabled (book §6.4 „Confidence is the submit“). */
  disabled: boolean;
  /** The answer is on its way (phase checking): the buttons keep their focus but take no tap —
   *  aria-disabled, never disabled, so focus cannot fall to the body. */
  busy: boolean;
  onPick: (confidence: Confidence) => void;
  /** „unsicher“: where ⌘/Ctrl+Enter in the answer field lands (keyAction "focusConfidence"). */
  unsureRef?: Ref<HTMLButtonElement>;
  /** The level that sent the answer in flight, by a tap or 1/2/3 (polish P10): its button carries `data-picked` and
   *  holds down until the reply (globals.css). Absent while he answers, so the idle markup is unchanged. */
  picked?: Confidence | null;
}

/**
 * The submit of a deep, chain or integration item: a group of three equal buttons, none
 * pre-selected and none dominant (no nudge toward „sicher“); each submits at once, so they are plain
 * buttons, not radios. One tab stop („unsicher“, where ⌘/Ctrl+Enter lands); 1/2/3 with the group
 * focused are the Runde root's keys (`runde-keys.ts › keyAction` "confidence1"–"confidence3", read
 * through `data-confidence`); ←/→ move along the group and Enter submits the focused level, both
 * handled here and preventDefault-ed, so the root sees them as already taken.
 */
export function ConceptConfidence({ language, disabled, busy, onPick, unsureRef, picked = null }: ConceptConfidenceProps) {
  const de = language !== "english"; // German unless the account is English
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const promptId = useId();
  const prompt = de ? "Abgeben — wie sicher bist du?" : "Submit — how sure are you?";

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const at = buttons.current.findIndex((b) => b === e.target);
    if (at < 0) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
      buttons.current[(at + step + LEVELS.length) % LEVELS.length]?.focus();
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && !busy) onPick(LEVELS[at]);
    }
  };

  return (
    <div data-confidence="" className="mt-4">
      <p id={promptId} className="caps-label mb-2">{prompt}</p>
      <div role="group" aria-labelledby={promptId} aria-disabled={disabled || busy || undefined} onKeyDown={onKeyDown} className="grid grid-cols-3 gap-2">
        {LEVELS.map((c, i) => (
          <button
            key={c}
            ref={(el) => {
              buttons.current[i] = el;
              if (c === "unsure") setRef(unsureRef, el);
            }}
            type="button"
            aria-keyshortcuts={String(i + 1)}
            aria-disabled={busy || undefined}
            data-level={c}
            data-picked={picked === c ? "" : undefined}
            tabIndex={c === "unsure" ? 0 : -1}
            disabled={disabled}
            onClick={() => { if (!busy) onPick(c); }}
            className="btn-secondary h-11 px-3 text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed aria-disabled:cursor-wait"
          >
            <span aria-hidden="true" className="tnum text-[11px] text-ink-400">{i + 1}</span>
            {label(CONFIDENCE_LABEL, c, de)}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface GuessChipProps {
  /** The draft's `guessed` flag. */
  on: boolean;
  onToggle: () => void;
  language: string;
  /** Phase checking: the chip keeps its state and takes no tap. */
  busy?: boolean;
}

/** „geraten“ under a quick item (confidenceMode "guess_flag"): a hit marked as guessed counts only
 *  weakly. Alt+G toggles it from anywhere in the Runde (keyAction "toggleGuess"). The hint is its
 *  description, not a tooltip: a tooltip's Escape would also pause the Runde (conceptEscape). */
export function GuessChip({ on, onToggle, language, busy = false }: GuessChipProps) {
  const de = language !== "english"; // German unless the account is English
  const hintId = useId();
  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        aria-keyshortcuts="Alt+G"
        aria-describedby={hintId}
        aria-disabled={busy || undefined}
        onClick={() => { if (!busy) onToggle(); }}
        className={`tap-target inline-flex items-center gap-1.5 h-[30px] px-3 rounded-[10px] border text-[12px] font-semibold cursor-pointer transition-colors ${
          on ? "bg-ink-900 border-ink-900 text-paper-0" : "bg-paper-2 border-transparent text-ink-600 hover:text-ink-900"
        }`}
      >
        {de ? "geraten" : "guessed"}
      </button>
      <span id={hintId} hidden>
        {de ? "Markiere, wenn du geraten hast — dann zählt ein Treffer nur schwach." : "Mark it if you guessed — a hit then counts only a little."}
      </span>
    </>
  );
}
