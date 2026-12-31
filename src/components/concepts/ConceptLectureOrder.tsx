"use client";
// ConceptLectureOrder: his order of a module's lectures in a team module card's „Vorlesungen“ [owner, 2026-11-18] — exports
// LectureOrderBar („Reihenfolge ändern“ / „Fertig“) and LectureOrderList (one line per upload, newest first, with ↑ ↓).
// A move shows at once (`src/hooks/useLectureOrder.ts`); „VL n“ follows his order everywhere (`concept-lecture-order.ts`).

import { ArrowDownIcon, ArrowUpIcon, ArrowsUpDownIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { uploadLines } from "@/lib/concepts/lecture-order-view";
import type { ConceptLectureSummary } from "@/lib/concepts/library-views";

/** The section's top line: in the mode „Fertig“ and its „?“, else „Reihenfolge ändern“ (a module of two or more uploads). */
export function LectureOrderBar({ on, onToggle, language }: { on: boolean; onToggle: () => void; language: string }) {
  const de = language !== "english"; // German unless the account is English
  return (
    <div className="flex items-center justify-end gap-3 px-5 py-1.5 border-b border-(--hairline-card)">
      {on && (
        <HelpTip about={de ? "Reihenfolge ändern" : "Reorder"} language={language}>
          {de ? "Oben die neueste. „VL n“ folgt deiner Reihenfolge — überall in der App." : "Newest on top. “Lecture n” follows your order — everywhere in the app."}
        </HelpTip>
      )}
      <button type="button" data-tap="lecture-order" aria-pressed={on} onClick={onToggle} className="btn-ghost is-quiet tap-target whitespace-nowrap shrink-0">
        <ArrowsUpDownIcon aria-hidden className="w-4 h-4" strokeWidth={1.8} />
        {on ? (de ? "Fertig" : "Done") : (de ? "Reihenfolge ändern" : "Reorder")}
      </button>
    </div>
  );
}

/** One line per upload, newest first: „VL n“, its topics, ↑ (toward the newest, `by` 1) and ↓ (-1). At an end the arrow
 *  stays, aria-disabled, so the focus never falls to the page; lines are keyed by upload, so a pressed arrow keeps it. */
export function LectureOrderList({ lectures, onMove, language }: {
  lectures: readonly ConceptLectureSummary[];
  onMove: (uploadId: string, by: 1 | -1) => void;
  language: string;
}) {
  const de = language !== "english";
  const lines = uploadLines(lectures);
  return (
    <ol aria-label={de ? "Reihenfolge der Vorlesungen" : "Order of the lectures"}>
      {lines.map((u, i) => {
        const vl = de ? `VL ${u.no}` : `Lecture ${u.no}`;
        const arrow = (by: 1 | -1, end: boolean) => (
          <button
            type="button"
            data-tap={`lecture-order:${by > 0 ? "up" : "down"}:${u.uploadId}`}
            aria-label={de ? `${vl} ${by > 0 ? "nach oben" : "nach unten"}` : `Move ${vl.toLowerCase()} ${by > 0 ? "up" : "down"}`}
            aria-disabled={end || undefined}
            onClick={() => { if (!end) onMove(u.uploadId, by); }}
            className={`btn-ghost-icon tap-target w-8 h-8 flex items-center justify-center shrink-0 ${end ? "opacity-35 cursor-default" : "cursor-pointer"}`}
          >
            {by > 0 ? <ArrowUpIcon aria-hidden className="w-4 h-4" strokeWidth={1.8} /> : <ArrowDownIcon aria-hidden className="w-4 h-4" strokeWidth={1.8} />}
          </button>
        );
        return (
          <li key={u.uploadId} className="flex items-center gap-2 px-5 py-2 border-t border-(--hairline-card) first:border-t-0">
            <span className="flex-1 min-w-0 text-sm text-ink-700 truncate">
              <span className="font-semibold text-ink-900 tnum">{vl}</span> {u.titles.join(" · ")}
            </span>
            {arrow(1, i === 0)}
            {arrow(-1, i === lines.length - 1)}
          </li>
        );
      })}
    </ol>
  );
}
