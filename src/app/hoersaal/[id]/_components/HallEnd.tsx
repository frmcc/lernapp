"use client";
// HallEnd: the card under the last slide's memo (docs/concepts-hall.md › "Into the SRS pipeline") — the lecture's marks in
// one line and the hall's only handover: „In die SRS-Pipeline“ opens the dashboard's upload with this deck attached, in a
// new tab. The hall's one filled button, warm white (amber would read as „!“; the theme accent can vanish on black).

import { motion } from "framer-motion";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { fadeRise } from "@/lib/ui/motion";
import { MARK_KINDS, markCounts, pipelineHref, type SlideMark } from "@/lib/concepts/lecture-hall";
import { MARK, RING, keepFocus } from "@/app/hoersaal/[id]/_components/HallControls";

export default function HallEnd({ deckId, marks, de }: { deckId: string; marks: SlideMark[]; de: boolean }) {
  const counts = markCounts(marks);
  const shown = MARK_KINDS.filter((k) => counts[k] > 0);
  return (
    <motion.section variants={fadeRise} initial="initial" animate="animate" aria-labelledby="hall-end-title"
      className="mt-14 rounded-[20px] border border-white/10 bg-white/[0.035] p-6 sm:p-7">
      <h2 id="hall-end-title" className="font-display text-[26px] leading-tight text-[#efe9de]">{de ? "Vorlesung vorbei?" : "Lecture over?"}</h2>
      {shown.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {shown.map((k) => (
            <span key={k} className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold tnum ${MARK[k].pill}`}>
              <span aria-hidden>{MARK[k].glyph}</span>
              {de ? `${counts[k]}× ${k === "stress" ? "betont" : "unklar"}` : `${counts[k]}× ${k === "stress" ? "stressed" : "unclear"}`}
            </span>))}
        </div>)}
      <a href={pipelineHref(deckId)} target="_blank" rel="noopener" onMouseDown={keepFocus}
        className={`mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-[#efe9de] px-6 text-[15px] font-semibold text-[#15130f] hover:bg-white active:scale-[0.98] sm:w-auto ${RING}`}>
        {de ? "In die SRS-Pipeline" : "Into the SRS pipeline"}<span className="sr-only">{de ? " (öffnet einen neuen Tab)" : " (opens a new tab)"}</span>
        <ArrowTopRightOnSquareIcon aria-hidden className="h-4 w-4" strokeWidth={2.2} />
      </a>
    </motion.section>
  );
}
