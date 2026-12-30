/**
 * The Runde root's key table (book §6.4 „Keyboard“, §6.0): which key does what on
 * `src/components/concepts/ConceptRunde.tsx › ConceptRunde`'s root — React `onKeyDown`, never a
 * document or window listener — and what an action sends: the confidence a digit submits, the
 * verdict a 1/2 chooses, the answer of „Weiß ich nicht“ and of a deep item's confidence tap. Moved
 * out of `src/lib/concepts/runde-state.ts` along the size cap (P10 review round). Pure and
 * client-safe: no React, no DOM; type imports only.
 */
import type { Confidence } from "@/lib/concepts/concept-item-contract";
import type { RundeAnswer, RundePhase } from "@/lib/concepts/runde-state";
import type { AnswerMode, RundeItemView } from "@/lib/concepts/study-views";

/** Focused elements that own Enter (born equal to v1's dashboard shortcut list, which left with v1 on 2026-11-29). */
export const OWNS_ENTER_SELECTOR = 'a[href], button, summary, [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="option"]';
/** An open report or appeal form (`src/components/concepts/ConceptTrust.tsx`): its fields and
 *  buttons keep their own keys — a newline in the note, a digit on a reason. */
export const TRUST_FORM_SELECTOR = "[data-trust-form]";
/** Escape in a form of the finished Runde: the focus goes back to the form's trigger, as its ✕ does — the summary's own
 *  target is its heading, which would lose his place in the list (before the summary: the field, „Weiter“). */
export function focusFormTrigger(): void {
  const form = typeof document === "undefined" ? null : document.activeElement?.closest(TRUST_FORM_SELECTOR);
  if (form?.id) document.querySelector<HTMLElement>(`[aria-controls="${form.id}"]`)?.focus();
}

/** A keydown on the Runde root. ownsEnter: the target matches OWNS_ENTER_SELECTOR — but not a
 *  choice option (role="radio"): Enter on it checks, as a radio's Enter submits its form. inForm:
 *  the target sits inside TRUST_FORM_SELECTOR. inText: a text field outside such a form.
 *  numberField [P14]: a calculation's number or explanation field (`[data-number-field]`), never its
 *  working area (`src/components/concepts/ConceptWorkArea.tsx`). */
export interface KeyInput {
  key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean;
  defaultPrevented: boolean; composing: boolean; inText: boolean; ownsEnter: boolean; inForm: boolean;
  numberField?: boolean;
}
/** hasAnswer: `hasQuickAnswer` or a sheet's `hasAnswer`; verdictChosen: „Stimmt“ / „Stimmt nicht“ tapped;
 *  armed: „Weiß ich nicht“ is armed (the next Enter on an empty field sends it). */
export interface KeyContext {
  phase: RundePhase; answerMode: AnswerMode | null; confidenceMode: RundeItemView["confidenceMode"] | null;
  confidenceFocused: boolean; optionCount: number; hasAnswer: boolean; armed: boolean; verdictChosen: boolean;
}
/** arm: arm „Weiß ich nicht“ (until `src/lib/ui/ui-timing.ts › ARM_CONFIRM_MS`); dontKnow: the armed
 *  press sends it; swallow: only the default prevented. */
export type KeyAction = "check" | "next" | "arm" | "dontKnow" | "focusConfidence" | "confidence1" | "confidence2" | "confidence3"
  | "choose" | "verdictTrue" | "verdictFalse" | "toggleGuess" | "swallow";

/** The root's key table (book §6.4), first match wins; the root prevents every action's default.
 *  Alt+G by `code` (never the option key's „©“); `option` 0-based; an unclaimed plain Enter is
 *  swallowed, so the dashboard's Enter never starts a v1 review under the Runde. Enter moves on from a
 *  verdict and from „sent“ alike (its timer is the usual way, Enter the fallback). A key inside an
 *  open report or appeal form is never the Runde's. A calculation (numeric) submits through its form:
 *  Enter in its field checks — a full one (confidenceMode "three") goes to its confidence group —, arms
 *  „Weiß ich nicht“ while nothing is filled in, and leaves its working area's newline alone; a filled
 *  field with another one empty took the Enter itself
 *  (`src/components/concepts/ConceptQuickItem.tsx › numberFieldEnter`). */
export function keyAction(e: KeyInput, ctx: KeyContext): { action: KeyAction; option?: number } | null {
  if (e.defaultPrevented || e.composing || e.inForm) return null;
  const plainEnter = e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
  const typed = !e.metaKey && !e.ctrlKey && !e.altKey;   // a character as typed (Shift may produce it)
  const armOrSend = { action: ctx.armed ? "dontKnow" : "arm" } as const;
  if ((ctx.phase === "verdict" || ctx.phase === "sent") && plainEnter && !e.inText && !e.ownsEnter) return { action: "next" };
  if (ctx.phase === "answering") {
    const mode = ctx.answerMode;
    const three = mode === "numeric" && ctx.confidenceMode === "three";   // a full calculation in study
    if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === "KeyG" && ctx.confidenceMode === "guess_flag") return { action: "toggleGuess" };
    const level = ctx.confidenceFocused && typed ? ["1", "2", "3"].indexOf(e.key) : -1;
    if (level >= 0) return { action: (["confidence1", "confidence2", "confidence3"] as const)[level] };
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
      if (mode === "sheet" || mode === "chain" || three) return { action: "focusConfidence" };
      if (mode && mode !== "choice") return { action: "check" };   // line, sentence, lines, verdict, numeric
    }
    if (plainEnter && e.inText) {
      if (mode === "line") return ctx.hasAnswer ? { action: "check" } : armOrSend;
      if (mode === "sentence") return ctx.hasAnswer ? null : armOrSend;
      if (mode === "lines") return null;
      if (mode === "numeric") return !e.numberField ? null : !ctx.hasAnswer ? armOrSend : { action: three ? "focusConfidence" : "check" };
    }
    if (mode === "choice" && !e.inText) {
      const digit = ["1", "2", "3", "4"].indexOf(e.key), letter = ["a", "b", "c", "d"].indexOf(e.key.toLowerCase());
      const option = typed ? (digit >= 0 ? digit : letter) : -1;
      if (option >= 0 && option < ctx.optionCount) return { action: "choose", option };
      if (plainEnter && ctx.hasAnswer && !e.ownsEnter) return { action: "check" };
    }
    if (mode === "verdict" && !e.inText && !ctx.verdictChosen && typed && (e.key === "1" || e.key === "2")) return { action: e.key === "1" ? "verdictTrue" : "verdictFalse" };
  }
  return plainEnter && !e.inText && !e.ownsEnter ? { action: "swallow" } : null;
}

/** The confidence each digit submits, in the group's order: 1 geraten · 2 unsicher · 3 sicher. */
export const LEVEL_OF: Readonly<Partial<Record<KeyAction, Confidence>>> = { confidence1: "guess", confidence2: "unsure", confidence3: "sure" };
/** What 1 / 2 choose on a statement: „Stimmt“ / „Stimmt nicht“. */
export const VERDICT_OF: Readonly<Partial<Record<KeyAction, boolean>>> = { verdictTrue: true, verdictFalse: false };

/** „Weiß ich nicht“ on an item (a chain: on its step): no text, no confidence, never marked guessed. */
export function dontKnowAnswer(itemId: string, stepId: string | null): RundeAnswer {
  return { itemId, ...(stepId ? { stepId } : {}), confidence: null, guessed: false, dontKnow: true };
}
/** A deep item submitted at a confidence (book §6.4 „Confidence is the submit“); its text is the
 *  hook's to compose (the sheet's maps, the chain step's field). */
export function deepAnswer(itemId: string, stepId: string | null, confidence: Confidence): RundeAnswer {
  return { itemId, ...(stepId ? { stepId } : {}), confidence, guessed: false, dontKnow: false };
}
