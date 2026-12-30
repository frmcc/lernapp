"use client";
// ConceptQuickItem: a quick item's stem and the field its answer mode asks for (line, sentence, lines, choice, verdict, numeric).

import type { KeyboardEvent, ReactNode, Ref, SyntheticEvent } from "react";
import ChemText from "@/components/chem/ChemText";
import { ConceptConfidence, GuessChip } from "@/components/concepts/ConceptConfidence";
import { AutoGrowTextarea } from "@/components/ui/AutoGrowTextarea";
import type { Confidence } from "@/lib/concepts/concept-item-contract";
import { hasQuickAnswer, type RundeDraft } from "@/lib/concepts/runde-state";
import type { RundeItemView } from "@/lib/concepts/study-views";

/** One term (a reverse cue's key): far below the server's text cap. */
const LINE_MAX = 400;
/** A sentence and a statement's reason: one sentence is the task (book §6.4 „≤ 400 chars“). */
const SENTENCE_MAX = 400;
/** A list answer: the server stores ≤ 40 lines of ≤ 400 characters
 *  (`src/lib/concepts/concept-attempt-requests.ts › MAX_ATTEMPT_MEMBERS`, `› MAX_MEMBER_CHARS`);
 *  a longer line answers 413 („Zu lang — kürze deine Antwort.“). */
const LINES_MAX = 4_000;
/** One number as he writes it („2,36“, „−0,41“, „t = 2,36“): far below the server's
 *  `src/lib/concepts/concept-attempt-requests.ts › MAX_FIELD_CHARS`. */
const NUMBER_MAX = 40;

const FIELD = "input-inset w-full text-base sm:text-sm leading-[1.6]";

/** [owner, 2026-12-02] The question is the headline of its screen: a short stem is set large, a longer one a step
 *  down, and a calculation's task text or anything of paragraph length keeps the reading size it had. */
const STEM_HEADLINE_MAX = 140;
const STEM_LEAD_MAX = 300;
function stemSize(stem: string, calculation: boolean): string {
  const lines = stem.trim().split("\n").length;
  if (!calculation && lines === 1 && stem.length <= STEM_HEADLINE_MAX) return "text-[19px] sm:text-[21px] font-[560] tracking-[-0.012em] leading-[1.38] mb-6";
  if (!calculation && lines <= 3 && stem.length <= STEM_LEAD_MAX) return "text-[17px] font-medium tracking-[-0.006em] leading-[1.5] mb-5";
  return "text-[15px] leading-[1.65] mb-5";
}
const noCopy = (e: SyntheticEvent) => e.preventDefault();

type NumberField = NonNullable<RundeItemView["procedure"]>["fields"][number];

/**
 * Enter in a calculation's filled field while another of its fields (a number or the explanation) is
 * still empty: the focus moves to the first empty one, in the order they stand (book §6.4 „numeric“:
 * Enter goes through the form). The key is then taken (preventDefault), so the Runde root leaves it;
 * every other Enter is the root's — check, the confidence group or the arm
 * (`src/lib/concepts/runde-keys.ts › keyAction`).
 * Its own handler on the field: no document or window listener.
 */
export function numberFieldEnter(e: KeyboardEvent<HTMLInputElement>): void {
  const el = e.currentTarget;
  if (e.key !== "Enter" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
  if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 || el.readOnly || !el.value.trim()) return;
  const form = el.closest("[data-number-form]");
  const empty = form ? Array.from(form.querySelectorAll<HTMLInputElement>("input[data-number-field]")).find((f) => f !== el && !f.value.trim()) : undefined;
  if (!empty) return;
  e.preventDefault();
  empty.focus();
}

export interface ConceptQuickItemProps {
  item: RundeItemView;
  draft: RundeDraft;
  onDraft: (draft: RundeDraft) => void;
  language: string;
  /** Phase checking: text fields turn readOnly and buttons take no tap — never disabled, so the
   *  focus stays inside the Runde (book §6.0: a body focus would let Enter start a v1 review). */
  readOnly: boolean;
  /** His answer is in and the verdict stands under the card: an empty field says „Ohne Antwort“, an unpressed „geraten“ goes. */
  answered?: boolean;
  /** `conceptDesk.sheet.blockAnswerPaste`: answer fields refuse paste and drop (anti-cheat). */
  blockPaste: (e: SyntheticEvent) => void;
  /** Receives the item's first field — the Runde's focus target "field" (`runde-state › focusTarget`). */
  fieldRef: (el: HTMLElement | null) => void;
  /** Receives a statement's reason field: 1/2 choose the verdict and move focus there. */
  reasonRef: (el: HTMLTextAreaElement | null) => void;
  /** A full calculation's submit in a study Runde (confidenceMode "three", book §5.3.1): geraten · unsicher ·
   *  sicher under its fields. ConceptRunde passes it while he answers; absent, no group shows. */
  onConfidence?: (confidence: Confidence) => void;
  /** „unsicher“, where ⌘/Ctrl+Enter and a field's submitting Enter land (keyAction "focusConfidence"). */
  unsureRef?: Ref<HTMLButtonElement>;
  /** The level that sent the answer in flight: it holds down in the confidence group (polish P10). */
  picked?: Confidence | null;
}

/**
 * The renderers of book §6.4, controlled by `draft`/`onDraft` (the Runde hook keeps the drafts
 * across a pause); no fetch, no hook (suite conceptui walks its fields: paste and drop blocked on
 * each). The stem is `ChemText` inside `quiz-guard` with copy and cut prevented, and every field
 * names it as its description (`aria-describedby`): the Runde puts the focus straight into the
 * field, so the question is read with it (P10R2-UI-03). Every key that answers, checks or arms is the
 * Runde root's (`runde-keys › keyAction`); only the radiogroups move along their options here, and a
 * calculation's filled field on to its first empty one (`numberFieldEnter`).
 */
export function ConceptQuickItem({ item, draft, onDraft, language, readOnly, answered = false, blockPaste, fieldRef, reasonRef, onConfidence, unsureRef, picked }: ConceptQuickItemProps) {
  const de = language !== "english"; // German unless the account is English
  const set = (patch: RundeDraft) => { if (!readOnly) onDraft({ ...draft, ...patch }); };
  const text = draft.text ?? "";
  const mode = item.answerMode;
  /** One item on screen at a time: its id names its stem. */
  const stemId = `concept-stem-${item.id}`;

  /** ←/→/↑/↓ move to the next option and pick it, as a radiogroup does (its radios read from the DOM). */
  const arrows = (pick: (i: number) => void) => (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
    const at = radios.findIndex((b) => b === e.target);
    if (!step || at < 0 || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    const next = (at + step + radios.length) % radios.length;
    radios[next]?.focus();
    pick(next);
  };

  const stem = mode === "verdict" ? (de ? `‚${item.statement ?? item.text}‘` : `'${item.statement ?? item.text}'`) : item.text;
  /** A locked field left empty („Weiß ich nicht“, „Erst ansehen“) says so instead of standing there blank: its placeholder,
   *  which globals.css shows on `data-unanswered` alone (any other read-only field's prompt stays hidden). */
  const ask = (hint: string) => (answered ? (de ? "Ohne Antwort" : "No answer") : hint);
  let field: ReactNode = null;

  if (mode === "line") {
    field = (
      <input
        ref={fieldRef}
        type="text"
        value={text}
        onChange={(e) => set({ text: e.target.value })}
        readOnly={readOnly}
        maxLength={LINE_MAX}
        enterKeyHint="send"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        onPaste={blockPaste}
        onDrop={blockPaste}
        placeholder={ask(de ? "Deine Antwort" : "Your answer")}
        data-unanswered={answered || undefined}
        aria-label={de ? "Deine Antwort" : "Your answer"}
        aria-describedby={stemId}
        className={`${FIELD} h-11 px-4`}
      />
    );
  } else if (mode === "sentence") {
    field = (
      // AutoGrowTextarea keeps its own ref, so the field is read through its wrapper.
      <div ref={(div) => { fieldRef(div?.querySelector("textarea") ?? null); }}>
        <AutoGrowTextarea
          rows={2}
          value={text}
          onChange={(e) => set({ text: e.target.value })}
          readOnly={readOnly}
          maxLength={SENTENCE_MAX}
          onPaste={blockPaste}
          onDrop={blockPaste}
          placeholder={ask(de ? "Ein Satz." : "One sentence.")}
          data-unanswered={answered || undefined}
          aria-label={de ? "Deine Antwort — ein Satz" : "Your answer — one sentence"}
          aria-describedby={stemId}
          className={`${FIELD} px-4 py-3 resize-none overflow-hidden`}
        />
      </div>
    );
  } else if (mode === "lines") {
    const ordered = !!item.set?.ordered;
    const hint = ordered ? (de ? "In Reihenfolge, ein Begriff pro Zeile" : "In order, one item per line") : (de ? "Ein Begriff pro Zeile" : "One item per line");
    field = (
      <div>
        {item.set?.showSize && (
          <p className="text-[12px] text-ink-400 mb-1.5 tnum">
            {de ? `${item.set.size} ${item.set.size === 1 ? "Begriff" : "Begriffe"}` : `${item.set.size} ${item.set.size === 1 ? "item" : "items"}`}
          </p>
        )}
        <div className="relative" ref={(div) => { fieldRef(div?.querySelector("textarea") ?? null); }}>
          {/* Ordered lists number their lines. A long line wraps (a phone's column is narrow): an
              invisible copy of the text with the field's box and type lays each line out as the field
              does, so every number hangs at the top of its line, however many rows it wraps to. */}
          {ordered && (
            <div aria-hidden="true" className="absolute inset-0 border border-transparent py-3 pr-4 pl-12 text-base sm:text-sm leading-[1.6] whitespace-pre-wrap break-words text-transparent select-none pointer-events-none overflow-hidden">
              {text.split("\n").map((line, i) => (
                <div key={i} className="relative">
                  <span className="absolute -left-12 w-9 text-right tnum text-ink-400">{i + 1}.</span>
                  {line || "\u200b"}
                </div>
              ))}
            </div>
          )}
          <AutoGrowTextarea
            rows={3}
            value={text}
            onChange={(e) => set({ text: e.target.value })}
            readOnly={readOnly}
            maxLength={LINES_MAX}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onPaste={blockPaste}
            onDrop={blockPaste}
            placeholder={ask(hint)}
            data-unanswered={answered || undefined}
            aria-label={`${de ? "Deine Antwort" : "Your answer"} — ${hint}`}
            aria-describedby={stemId}
            className={`${FIELD} py-3 pr-4 ${ordered ? "pl-12" : "pl-4"} resize-none overflow-hidden`}
          />
        </div>
      </div>
    );
  } else if (mode === "choice") {
    const options = item.options ?? [];
    const focusable = Math.max(0, options.findIndex((o) => o.key === draft.choice));
    field = (
      <div role="radiogroup" aria-label={de ? "Antwort wählen" : "Choose an answer"} aria-describedby={stemId} onKeyDown={arrows((i) => set({ choice: options[i].key }))} className="flex flex-col gap-2">
        {options.map((o, i) => {
          const on = draft.choice === o.key;
          return (
            <button
              key={o.key}
              ref={i === focusable ? fieldRef : undefined}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={readOnly || undefined}
              aria-keyshortcuts={`${i + 1} ${o.key}`}
              data-option={o.key}
              tabIndex={i === focusable ? 0 : -1}
              onClick={() => set({ choice: o.key })}
              className={`w-full min-h-11 px-4 py-2.5 rounded-[14px] border text-left flex items-start gap-3 cursor-pointer transition-colors ${
                on ? "border-ink-900 bg-paper-2" : "border-(--hairline-card) bg-paper-0 hover:bg-paper-2"
              }`}
            >
              <span aria-hidden="true" className={`tnum text-[13px] font-semibold w-4 shrink-0 leading-[1.6] ${on ? "text-ink-900" : "text-ink-400"}`}>{o.key}</span>
              <span className="text-[15px] text-ink-900 leading-[1.6] whitespace-pre-wrap"><ChemText text={o.text} inline /></span>
            </button>
          );
        })}
      </div>
    );
  } else if (mode === "verdict") {
    const choices: { value: boolean; label: string }[] = [
      { value: true, label: de ? "Stimmt" : "True" },
      { value: false, label: de ? "Stimmt nicht" : "False" },
    ];
    const focusable = draft.verdict === false ? 1 : 0;
    field = (
      <div>
        <p className="text-[13px] font-semibold text-ink-600 mb-2">{de ? "Stimmt das?" : "True or false?"}</p>
        <div role="radiogroup" aria-label={de ? "Stimmt das?" : "True or false?"} aria-describedby={stemId} onKeyDown={arrows((i) => set({ verdict: choices[i].value }))} className="grid grid-cols-2 gap-2">
          {choices.map((c, i) => {
            const on = draft.verdict === c.value;
            return (
              <button
                key={String(c.value)}
                ref={i === focusable ? fieldRef : undefined}
                type="button"
                role="radio"
                aria-checked={on}
                aria-disabled={readOnly || undefined}
                aria-keyshortcuts={String(i + 1)}
                tabIndex={i === focusable ? 0 : -1}
                onClick={() => set({ verdict: c.value })}
                className={`h-11 px-4 rounded-[14px] border text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  on ? "border-ink-900 bg-paper-2 text-ink-900" : "border-(--hairline-card) bg-paper-0 text-ink-600 hover:bg-paper-2 hover:text-ink-900"
                }`}
              >
                <span aria-hidden="true" className="tnum text-[11px] text-ink-400">{i + 1}</span>
                {c.label}
              </button>
            );
          })}
        </div>
        <div className="mt-3" ref={(div) => { reasonRef(div?.querySelector("textarea") ?? null); }}>
          <AutoGrowTextarea
            rows={2}
            value={draft.reason ?? ""}
            onChange={(e) => set({ reason: e.target.value })}
            readOnly={readOnly}
            maxLength={SENTENCE_MAX}
            onPaste={blockPaste}
            onDrop={blockPaste}
            placeholder={ask(de ? "Begründe in einem Satz." : "Give your reason in one sentence.")}
            data-unanswered={answered || undefined}
            aria-label={de ? "Begründung — ein Satz" : "Reason — one sentence"}
            aria-describedby={stemId}
            className={`${FIELD} px-4 py-3 resize-none overflow-hidden`}
          />
        </div>
      </div>
    );
  } else if (mode === "numeric" && item.procedure) {
    // A calculation (book §5.3.1 procedure, §6.4 „numeric“): worked shows every step with its result and
    // asks the self-explanation; faded blanks the last step (or two) and asks their results right under
    // them; full asks only the FINAL results. Its interpretation line, where the Musterlösung states one.
    const p = item.procedure;
    const blankSteps = new Set(p.steps.flatMap((x, i) => (x.blank ? [i + 1] : [])));
    // A field under its blank step (`step`, 1-based); a FINAL key (or one no blank step owns) under „Deine Ergebnisse“.
    const under = (n: number) => p.fields.filter((f) => f.step === n);
    const results = p.fields.filter((f) => !(typeof f.step === "number" && blankSteps.has(f.step)));
    const ordered = [...p.steps.flatMap((_, i) => (blankSteps.has(i + 1) ? under(i + 1) : [])), ...results];
    const prompt = p.stage === "worked" ? p.selfExplain : p.interpretation ?? null;
    // In the order they stand: the numbers, then the explanation (null). Enter's hint says where it goes.
    const slots: (string | null)[] = [...ordered.map((f) => f.key), ...(prompt ? [null] : [])];
    const valueOf = (k: string | null) => (k === null ? draft.reason : draft.fields?.[k]) ?? "";
    const hint = (k: string | null) => (slots.some((o) => o !== k && !valueOf(o).trim()) ? "next" : "send");
    /** A number field or the explanation line: plain text (iOS's decimal pad has no minus), checked by
     *  code as he wrote it (`src/lib/concepts/concept-procedure-keys.ts › fieldNumberText`: a decimal comma
     *  is fine). */
    const box = (k: string | null, placeholder: string, max: number, size: string) => (
      <input
        ref={k === slots[0] ? fieldRef : undefined}
        type="text"
        value={valueOf(k)}
        onChange={(e) => set(k === null ? { reason: e.target.value } : { fields: { ...draft.fields, [k]: e.target.value } })}
        onKeyDown={numberFieldEnter}
        readOnly={readOnly}
        maxLength={max}
        enterKeyHint={hint(k)}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        onPaste={blockPaste}
        onDrop={blockPaste}
        placeholder={placeholder}
        aria-describedby={stemId}
        data-number-field=""
        className={`input-inset h-11 text-base sm:text-sm ${size}`}
      />
    );
    /** „{label} = [ Zahl ] {unit}“: the label names the field, the unit stands after it. */
    const row = (f: NumberField) => (
      <label key={f.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-[1.5] text-ink-900">
        <span className="min-w-0 tnum"><ChemText inline text={`${f.label} =`} /></span>
        {box(f.key, de ? "Zahl" : "Number", NUMBER_MAX, "w-32 px-3 tnum")}
        {f.unit && <span className="text-ink-600"><ChemText inline text={f.unit} /></span>}
      </label>
    );
    const table = p.table?.length ? p.table : null;
    // One slot with the confidence group: the root keeps its three children, so no other item's useId moves.
    field = (
      <>
        <div data-number-form="" className="flex flex-col gap-5">
          {table && (
            <div className="quiz-guard overflow-x-auto" onCopy={noCopy} onCut={noCopy}>
              <table className="text-[13px] leading-[1.5] tnum border-collapse">
                <thead>
                  <tr>{table[0].map((c, i) => <th key={i} scope="col" className="px-3 py-1.5 text-left font-semibold text-ink-600 border-b border-(--hairline-card) whitespace-nowrap"><ChemText inline text={c} /></th>)}</tr>
                </thead>
                <tbody>
                  {table.slice(1).map((r, ri) => (
                    <tr key={ri}>{r.map((c, i) => <td key={i} className="px-3 py-1.5 text-ink-900 border-b border-(--hairline) whitespace-nowrap"><ChemText inline text={c} /></td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {p.steps.length > 0 && (
            <ol className="flex flex-col gap-4">
              {p.steps.map((x, i) => (
                <li key={x.id} className="border-l-2 border-(--hairline-card) pl-4">
                  <p className="caps-label mb-1">{de ? `Schritt ${i + 1}` : `Step ${i + 1}`}</p>
                  <div className="quiz-guard text-[15px] text-ink-900 whitespace-pre-wrap leading-[1.6]" onCopy={noCopy} onCut={noCopy}>
                    <ChemText text={x.text} />
                  </div>
                  {x.shown && (
                    <p className="quiz-guard mt-1 text-[15px] font-semibold text-ink-900 tnum" onCopy={noCopy} onCut={noCopy}><ChemText inline text={x.shown} /></p>
                  )}
                  {blankSteps.has(i + 1) && under(i + 1).length > 0 && <div className="mt-3 flex flex-col gap-2">{under(i + 1).map(row)}</div>}
                </li>
              ))}
            </ol>
          )}
          {results.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="caps-label">{de ? "Deine Ergebnisse" : "Your results"}</p>
              {results.map(row)}
            </div>
          )}
          {prompt && (
            <label className="block">
              <span className="block text-[14px] font-semibold text-ink-900 leading-[1.5] mb-2">{prompt}</span>
              {box(null, de ? "Ein Satz." : "One sentence.", SENTENCE_MAX, "w-full px-4 leading-[1.6]")}
            </label>
          )}
        </div>
        {onConfidence && item.confidenceMode === "three" && (
          <ConceptConfidence language={language} disabled={!hasQuickAnswer(item, draft)} busy={readOnly} onPick={onConfidence} unsureRef={unsureRef} picked={picked} />
        )}
      </>
    );
  }

  return (
    <div>
      {/* Anti-cheat: the stem can't be selected or copied while the Runde is open. */}
      <div id={stemId} className={`quiz-guard text-ink-900 whitespace-pre-wrap ${stemSize(stem, !!item.procedure)}`} onCopy={noCopy} onCut={noCopy}>
        <ChemText text={stem} />
      </div>
      {field}
      {item.confidenceMode === "guess_flag" && (
        <div className={`mt-3 flex items-center${answered && !draft.guessed ? " guess-gone" : ""}`}>
          <GuessChip on={!!draft.guessed} onToggle={() => set({ guessed: !draft.guessed })} language={language} busy={readOnly} />
        </div>
      )}
    </div>
  );
}
