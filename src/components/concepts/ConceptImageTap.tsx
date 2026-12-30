"use client";
// ConceptImageTap: the Runde's first-use tap on a fact read from a picture — its page only, „Stimmt“ / „Stimmt nicht“;
// `imageTapFor`: when the item on screen shows it.

import { PhotoIcon } from "@heroicons/react/24/outline";
import type { ImageCheckView } from "@/lib/concepts/study-views";

/** The picture tap of the item on screen (decision (b); P13 review TQ13-04): its fact's check while he answers it or reads its
 *  verdict (`open`), once per fact in a Runde — gone for good once he tapped that fact there (`tapped`), another fact's
 *  still shown. */
export function imageTapFor(check: ImageCheckView | null | undefined, open: boolean, tapped: readonly string[]): ImageCheckView | null {
  return check && open && !tapped.includes(check.factId) ? check : null;
}

export interface ConceptImageTapProps {
  /** The slide the fact was read from (`RundeItemView.imageCheck.page`): never the fact's words. */
  page: number;
  language: string;
  /** „Stimmt“ (true) / „Stimmt nicht“ (false); the Runde hides the tap and posts it (`controls.confirmImage`). */
  onTap: (ok: boolean) => void;
}

/**
 * Decision (b), book §6.4: the first time an item rests on a fact read from a picture he has not
 * confirmed yet, one quiet line under the item asks whether it matches the slide — the page only,
 * one tap, never in the way of the answer. Moved verbatim out of `ConceptRunde.tsx` (P13, along the
 * size cap); ConceptRunde keeps the facts tapped this Runde, when the line shows and the call.
 */
export function ConceptImageTap({ page, language, onTap }: ConceptImageTapProps) {
  const de = language !== "english"; // German unless the account is English
  return (
    <div className="mt-4 rounded-[14px] border border-(--hairline-card) bg-paper-2 px-4 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <PhotoIcon aria-hidden="true" className="w-4 h-4 text-ink-400 shrink-0" strokeWidth={1.7} />
      <p className="min-w-0 flex-1 basis-56 text-[13px] text-ink-600 py-2">
        {de ? `Aus einem Bild gelesen — stimmt das mit Folie ${page}?` : `Read from an image — does this match slide ${page}?`}
      </p>
      <div className="flex items-center gap-1">
        {[true, false].map((ok) => (
          <button
            key={String(ok)}
            type="button"
            onClick={() => onTap(ok)}
            className="h-11 px-3 rounded-xl text-[13px] font-semibold text-ink-600 hover:text-ink-900 hover:bg-paper-1 transition-colors cursor-pointer"
          >
            {ok ? (de ? "Stimmt" : "Correct") : (de ? "Stimmt nicht" : "Not correct")}
          </button>
        ))}
      </div>
    </div>
  );
}
