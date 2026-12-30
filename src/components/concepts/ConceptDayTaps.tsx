"use client";
// ConceptDayTaps: the day view's tap lines under engine "team" (book §6.6 item 5, D48, D72; P13, merges P15) — figure facts waiting
// for his „Stimmt“, facts read from a picture, yesterday's Kern per lecture, slides that contradict each other and merge proposals
// („Zusammenführen?“, more in the library). A line hides while empty; a fact is counted, never quoted (only a conflict's verbatim
// anchors show: those facts are withheld from teaching). A decided merge line hands its focus to a merge line shown before the tap
// (`› mergeLineHomes`), never to a line its own result put there.

import { useEffect, useRef } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { moduleTag } from "@/lib/concepts/concept-labels";
import type { ConceptDayView, ConflictTapView, DayTapAction, DayTapKind, MergeTapView } from "@/lib/concepts/study-views";

const ROW = "border-t border-(--hairline-card) first:border-t-0";
const GHOST = "btn-ghost is-bar"; // level with the 44 px choices beside it (SY5)

/** „{n} Abbildungs-Fakten warten auf dein „Stimmt“ — ansehen“ (the singular takes its own verb). */
function figureText(n: number, de: boolean): string {
  if (de) return n === 1 ? "1 Abbildungs-Fakt wartet auf dein „Stimmt“ — ansehen" : `${n} Abbildungs-Fakten warten auf dein „Stimmt“ — ansehen`;
  return n === 1 ? "1 figure fact waits for your “correct” — view" : `${n} figure facts wait for your “correct” — view`;
}

/** „{n} Fakten aus Bild gelesen — stimmen sie? ansehen“: facts read from a picture that he answered without confirming them. */
function imageText(n: number, de: boolean): string {
  if (de) return n === 1 ? "1 Fakt aus Bild gelesen — stimmt er? ansehen" : `${n} Fakten aus Bild gelesen — stimmen sie? ansehen`;
  return n === 1 ? "1 fact read from a picture — is it right? view" : `${n} facts read from a picture — are they right? view`;
}

/** „Zwei Folien widersprechen sich: {subject} — welche Angabe gilt?“; a group of three or more says how many. */
function conflictText(c: ConflictTapView, de: boolean): string {
  const n = c.sides.length;
  const many = de ? (n === 2 ? "Zwei" : n === 3 ? "Drei" : String(n)) : (n === 2 ? "Two" : n === 3 ? "Three" : String(n));
  return de ? `${many} Folien widersprechen sich: ${c.subject} — welche Angabe gilt?` : `${many} slides disagree: ${c.subject} — which one holds?`;
}

/** A side's button: „S. {page}: „{anchor}““ — with its lecture („VL 3, S. 14: …“) when the sides come from more than one. */
function sideText(s: ConflictTapView["sides"][number], withLecture: boolean, de: boolean): string {
  const where = [
    withLecture && s.lectureNo > 0 ? (de ? `VL ${s.lectureNo}` : `Lecture ${s.lectureNo}`) : "",
    s.page > 0 ? (de ? `S. ${s.page}` : `p. ${s.page}`) : "",
  ].filter(Boolean).join(", ");
  const quote = s.anchor.trim() ? (de ? `„${s.anchor.trim()}“` : `“${s.anchor.trim()}”`) : "";
  return where && quote ? `${where}: ${quote}` : where || quote;
}

/** „Zusammenführen? „{a}“ und „{b}“ (VL {n}/{m})“: the target and its lecture first (Appendix A „day taps“). */
function mergeText(g: MergeTapView, de: boolean): string {
  const vl = g.lectureA > 0 && g.lectureB > 0 ? (de ? ` (VL ${g.lectureA}/${g.lectureB})` : ` (lecture ${g.lectureA}/${g.lectureB})`) : "";
  return de ? `Zusammenführen? „${g.a}“ und „${g.b}“${vl}` : `Merge? “${g.a}” and “${g.b}”${vl}`;
}

/** Where the focus goes once the merge line `decided` (its proposal id) left the day (VIS15-2): the merge lines `shown` when
 *  he tapped it — after it in their order, then before it, the nearest first —, never one that came later (a conflict, a
 *  proposal the tap's own result put there). The caller takes the first still on the day, else the tap list itself. */
export function mergeLineHomes(decided: string, shown: readonly string[]): string[] {
  const at = shown.indexOf(decided);
  return at < 0 ? [...shown] : [...shown.slice(at + 1), ...shown.slice(0, at).reverse()];
}

/** The caps line above a Kern or conflict line: its module (`moduleTag` never shows a derived code) and lecture. */
const headOf = (module: string, lectureNo: number, de: boolean) =>
  [module, lectureNo > 0 ? (de ? `VL ${lectureNo}` : `Lecture ${lectureNo}`) : ""].filter(Boolean).join(" · ");

/** One line that opens its lecture (a merge line's „+{k} weitere“: their module, or the library) in the library: the whole row is the button. */
function OpenLine({ head, text, onOpen }: { head: string; text: string; onOpen: () => void }) {
  return (
    <li data-focus-home="" className={ROW}>
      <button type="button" onClick={onOpen} className="press-row w-full min-h-11 flex items-center gap-3 px-4 py-3 text-left cursor-pointer hover:bg-paper-2 transition-colors">
        <span className="flex-1 min-w-0">
          {head && <span className="block truncate text-[12px] text-ink-400">{head}</span>}
          <span className="block text-[13px] leading-snug text-ink-900 tnum">{text}</span>
        </span>
        <ChevronRightIcon aria-hidden="true" className="w-3.5 h-3.5 text-ink-400 shrink-0" strokeWidth={1.8} />
      </button>
    </li>
  );
}

export interface ConceptDayTapsProps {
  taps: ConceptDayView["taps"];
  language: string;
  /** One callback for every line (D72; `useConceptDesk` routes it): "open" with a lecture id opens that lecture in the
   *  library, "keep" with a conflict side's fact id keeps that side (`conflict_keep`); on a merge line "merge" / "separate"
   *  with the proposal's edge id decide it, "open" with the module key opens that module's „Zusammenhänge“ ("" the library). */
  onTap: (kind: DayTapKind, id: string, action: DayTapAction) => void;
  /** Module names by code from the day's rows (`ConceptDayDetails.tsx › moduleNames`): a Kern, conflict or merge line names its
   *  module by it, else by `moduleTag` (P11: a line's own name first, then the day's, then a real code). */
  names?: ReadonlyMap<string, string>;
}

export function ConceptDayTaps({ taps, language, onTap, names }: ConceptDayTapsProps) {
  const de = language !== "english"; // German unless the account is English
  const nameOf = (code: string, own?: string) => own?.trim() || names?.get(code) || moduleTag(code);
  // The focus on a merge line (the record-and-home pattern of `ConceptGraph`): the line whose control has it or was just pressed,
  // with the merge lines shown at that moment; null once the focus left the list by his hand. A render without that line — his
  // „Zusammenführen“ / „Getrennt lassen“ went through, the day read anew — hands a focus on the body, <main> or the list itself
  // (where WebKit puts a pressed button's focus) to the first of `› mergeLineHomes` still shown, else to the list, which
  // swallows a plain Enter as the desk's heading does (on the dashboard Enter would start the first due v1 review); with the
  // list gone ConceptDesk takes it to its heading (`ConceptDesk.tsx › deskFocusTarget`). A line still shown (in flight,
  // refused) keeps its control.
  const listRef = useRef<HTMLUListElement>(null);
  const focusLine = useRef<{ id: string; shown: readonly string[] } | null>(null);
  const mergeIds = taps.merges.map((g) => g.proposalId);
  useEffect(() => {
    const rec = focusLine.current;
    if (!rec || mergeIds.includes(rec.id)) return;
    focusLine.current = null;
    const list = listRef.current, doc = list?.ownerDocument, active = doc?.activeElement;
    if (!list || !doc || (active && active !== doc.body && active !== list && active.tagName !== "MAIN")) return;
    for (const id of mergeLineHomes(rec.id, rec.shown)) {
      const home = list.querySelector<HTMLElement>(`[data-merge-line="${id}"] button`);
      home?.focus({ preventScroll: true });
      if (home && doc.activeElement === home) return;
    }
    list.focus({ preventScroll: true });
  });
  const record = (el: unknown) => {
    const line = (el as { closest?: (s: string) => Element | null } | null)?.closest?.("[data-merge-line]") ?? null;
    focusLine.current = line ? { id: line.getAttribute("data-merge-line") ?? "", shown: mergeIds } : null;
  };
  // A figure fact (anchorKind absent or "figure") and a fact read from a picture ("image") are separate lines; each opens the
  // lecture of its first entry (the server lists them by lecture, then by page). The merge lines are the day's ≤ 3 oldest
  // offerable proposals; „+{k} weitere“ opens the module the day names (`mergesMoreKey`: the one those others share, across
  // modules the first of them in the library's card order); "" (a day without the key, an older payload) → the library.
  const figures = taps.figures.filter((f) => f.anchorKind !== "image");
  const images = taps.figures.filter((f) => f.anchorKind === "image");
  const conflicts = (taps.conflicts ?? []).filter((c) => c.sides.length >= 2);
  const more = taps.mergesMore ?? 0, moreKey = taps.mergesMoreKey ?? "";
  if (figures.length === 0 && images.length === 0 && taps.kern.length === 0 && conflicts.length === 0 && taps.merges.length === 0) return null;

  return (
    <ul
      ref={listRef}
      tabIndex={-1}
      className="card-surface overflow-hidden outline-none"
      onFocus={(e) => record(e.target)}
      onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) focusLine.current = null; }}
      // a tap also where a press does not focus its button (Safari)
      onClick={(e) => record(e.target)}
      // a plain Enter on the list itself does nothing (`ConceptDesk.tsx › swallowEnter`'s rule; its buttons keep theirs)
      onKeyDown={(e) => { if (e.target === e.currentTarget && e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) e.preventDefault(); }}
    >
      {figures.length > 0 && (
        <OpenLine head="" text={figureText(figures.length, de)} onOpen={() => onTap("figure", figures[0].lectureId, "open")} />
      )}
      {images.length > 0 && (
        <OpenLine head="" text={imageText(images.length, de)} onOpen={() => onTap("image", images[0].lectureId, "open")} />
      )}
      {taps.kern.map((k) => (
        <OpenLine
          key={`kern:${k.lectureId}`}
          head={headOf(nameOf(k.moduleCode), k.lectureNo, de)}
          text={de ? `Kern gestern: ${k.names.join(", ")} — tippen zum Tauschen` : `Core yesterday: ${k.names.join(", ")} — tap to swap`}
          onOpen={() => onTap("kern", k.lectureId, "open")}
        />
      ))}
      {conflicts.map((c) => {
        const head = headOf(nameOf(c.moduleCode, c.moduleName), c.lectureNo, de);
        const withLecture = c.sides.some((s) => s.lectureNo !== c.sides[0].lectureNo);
        const questionId = `concept-conflict-${c.id}`;
        return (
          <li key={`conflict:${c.id}`} data-focus-home="" className={`${ROW} px-4 py-3.5`}>
            {head && <div className="truncate text-[12px] text-ink-400">{head}</div>}
            <p id={questionId} className="text-[13px] leading-snug text-ink-900">{conflictText(c, de)}</p>
            {/* His choice keeps one side and retires the others it contradicts (tracking `conflict_keep`); no model guesses. */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {c.sides.map((s) => (
                <button
                  key={s.factId}
                  type="button"
                  aria-describedby={questionId}
                  onClick={() => onTap("conflict", s.factId, "keep")}
                  className="btn-secondary min-h-11 max-w-full px-3 py-2 text-[12.5px] leading-snug text-left break-words inline-flex items-center cursor-pointer tnum"
                >
                  {sideText(s, withLecture, de)}
                </button>
              ))}
              <button type="button" aria-describedby={questionId} onClick={() => onTap("conflict", c.lectureId, "open")} className={GHOST}>
                {de ? "ansehen" : "view"}
              </button>
            </div>
          </li>
        );
      })}
      {taps.merges.map((g) => {
        const head = nameOf(g.moduleCode, g.moduleName);
        const questionId = `concept-merge-${g.proposalId}`;
        return (
          <li key={`merge:${g.proposalId}`} data-focus-home="" data-merge-line={g.proposalId} className={`${ROW} px-4 py-3.5`}>
            {head && <div className="truncate text-[12px] text-ink-400">{head}</div>}
            <p id={questionId} className="text-[13px] leading-snug text-ink-900 break-words tnum">{mergeText(g, de)}</p>
            {/* His tap decides it: „Zusammenführen“ starts the merge (the reviser writes the new card), „Getrennt lassen“ rejects it for good. */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-describedby={questionId}
                onClick={() => onTap("merge", g.proposalId, "merge")}
                className="btn-secondary min-h-11 px-3.5 text-[13px] inline-flex items-center cursor-pointer whitespace-nowrap"
              >
                {de ? "Zusammenführen" : "Merge"}
              </button>
              <button type="button" aria-describedby={questionId} onClick={() => onTap("merge", g.proposalId, "separate")} className={GHOST}>
                {de ? "Getrennt lassen" : "Keep separate"}
              </button>
            </div>
          </li>
        );
      })}
      {more > 0 && (
        <OpenLine head="" text={de ? `+${more} weitere in der Bibliothek` : `+${more} more in the library`} onOpen={() => onTap("merge", moreKey, "open")} />
      )}
    </ul>
  );
}
