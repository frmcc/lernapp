"use client";
// HallRail: the deck as a rail under the header (docs/concepts-hall.md › "The page") — one segment per slide (the current
// one raised, passed ones lit, „!“ amber, „?“ blue, both split), one track with a playhead and mark ticks past 80 slides;
// a click jumps there. A pointer convenience: hidden from screen readers (the counter and the marked list carry the same),
// never focusable, never memo state (nothing changes in the corner of the eye while memos are written).

import type { MouseEvent } from "react";
import { markedPages, pageAtFraction, type SlideMark, type SlideMarkKind } from "@/lib/concepts/lecture-hall";
import { MARK, keepFocus } from "@/app/hoersaal/[id]/_components/HallControls";

const SEGMENTS_MAX = 80;
const BOTH = "bg-[linear-gradient(90deg,#f5b83d_50%,#7cc4ff_50%)]";
const markTone = (kinds: SlideMarkKind[]) => (kinds.length === 2 ? BOTH : MARK[kinds[0]].bar);

export default function HallRail({ page, pageCount, marks, ready, de, onGo }: {
  page: number; pageCount: number; marks: SlideMark[]; ready: boolean; de: boolean; onGo: (page: number) => void;
}) {
  const n = Math.max(1, pageCount);
  const marked = new Map(markedPages(marks).map((m) => [m.page, m.kinds]));
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    if (!ready) return;
    const r = e.currentTarget.getBoundingClientRect();
    onGo(pageAtFraction((e.clientX - r.left) / r.width, n));
  };
  const at = (p: number) => `${((p - 0.5) / n) * 100}%`;
  const tone = (p: number) => {
    const kinds = marked.get(p);
    if (kinds) return `${markTone(kinds)}${p > page ? " opacity-60" : ""}`;
    return p === page ? "bg-[#efe9de]" : p < page ? "bg-white/40" : "bg-white/[0.12]";
  };
  return (
    <div className="relative px-4 lg:px-6">
      <div aria-hidden="true" onMouseDown={keepFocus} onClick={pick}
        className={`relative flex h-6 items-center ${ready ? "cursor-pointer" : ""} ${n <= 24 ? "gap-1" : n <= 48 ? "gap-[3px]" : "gap-px"}`}>
        {n <= SEGMENTS_MAX
          ? Array.from({ length: n }, (_, i) => i + 1).map((p) => (
              <div key={p} title={de ? `Folie ${p}` : `Slide ${p}`}
                className={`h-[7px] min-w-0 flex-1 rounded-[2px] transition-transform duration-200 ${p === page ? "" : "scale-y-[0.43]"} ${tone(p)}`} />))
          : (<>
              <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/[0.12]" />
              <span className="absolute inset-x-0 top-1/2 h-[3px] origin-left -translate-y-1/2 rounded-full bg-white/40 transition-transform duration-200" style={{ transform: `scaleX(${page / n})` }} />
              {[...marked].map(([p, kinds]) => (
                <span key={p} className={`absolute top-1/2 h-[9px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full ${markTone(kinds)}`} style={{ left: at(p) }} />))}
              <span className="absolute top-1/2 h-[11px] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#efe9de]" style={{ left: at(page) }} />
            </>)}
      </div>
    </div>
  );
}
