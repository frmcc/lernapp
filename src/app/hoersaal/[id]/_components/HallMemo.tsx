"use client";
// HallMemo: what to remember from the slide on screen (docs/concepts-hall.md › "Step 2: Zum Merken") — the bright centre of
// the hall: the memo large in the serif with its terms in bold, the Klartext as a margin note under it; a slide with
// nothing to remember says „Zuhören reicht“ and where the next memo is; while the memos are written, how far they are.

import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowPathIcon, ClockIcon } from "@heroicons/react/24/outline";
import { EASE_OUT } from "@/lib/ui/motion";
import { memoOf, memoSegments, nextMemoPage, type HallMemoView } from "@/lib/concepts/lecture-hall-memo";
import { RING, keepFocus } from "@/app/hoersaal/[id]/_components/HallControls";

const LABEL = "text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55";
const QUIET = "font-display italic text-[20px] leading-snug text-white/60 sm:text-[22px]";
const PILL = `inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-semibold cursor-pointer disabled:cursor-default disabled:opacity-40 ${RING}`;
const PILL_IDLE = "border-white/[0.12] text-white/70 hover:bg-white/[0.06] hover:text-white";
const PILL_ARMED = "border-[#ff9b8f]/50 bg-[#ff9b8f]/[0.08] text-[#ffb4ab]";

/** The memo with its `**terms**` bold; its line breaks kept. Display type, so never auto-hyphenated (a term split over
 *  two lines is harder to catch at a glance); the Klartext under it is running text and keeps the app's hyphenation. */
function MemoText({ text }: { text: string }) {
  return (
    <p className="hyphens-manual whitespace-pre-line font-display text-[21px] leading-[1.5] tracking-[-0.01em] text-[#ece5d8] [text-wrap:pretty] sm:text-[24px] xl:text-[27px] short:text-[19px]">
      {memoSegments(text).map((s, i) => (s.bold ? <strong key={i} className="font-[640] text-[#fffaf1]">{s.text}</strong> : <span key={i}>{s.text}</span>))}
    </p>);
}

export interface HallMemoProps {
  memos: HallMemoView; page: number; de: boolean;
  busy: boolean; error: string | null; onRetry: () => void; onRewrite: () => void;
}

export default function HallMemo({ memos, page, de, busy, error, onRetry, onRewrite }: HallMemoProps) {
  // „Neu schreiben“ replaces every memo of the deck: the first press arms it for a few seconds, the second sends.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4_000);
    return () => window.clearTimeout(t);
  }, [armed]);

  const slide = memoOf(memos, page);
  const progress = memos.progress;
  const ended = memos.state === "partial" || memos.state === "failed";

  let body: ReactNode;
  if (memos.state === "engine") {
    body = <><p className="text-[16px] leading-relaxed text-white/60">{de ? "Die Merktexte brauchen Konzept-Lernen im Team-Modus." : "The memos need Konzept-Lernen in team mode."}</p>
      <p className="mt-2 text-[14px] text-white/55">{de ? "Blättern und Markieren gehen trotzdem." : "Flipping and marking still work."}</p></>;
  } else if (slide?.status === "done") {
    body = <><MemoText text={slide.text} />
      {slide.plain && (
        <div className="mt-7 border-l-2 border-white/15 pl-4">
          <p className={LABEL}>{de ? "Klartext" : "Plainly"}</p>
          <p className="mt-1.5 text-[15.5px] leading-relaxed text-white/70">{slide.plain}</p>
        </div>)}</>;
  } else if (slide?.status === "skip") {
    const next = nextMemoPage(memos, page);
    body = <><p aria-hidden className="font-display text-[34px] leading-none text-white/30">⁂</p>
      <p className={`mt-4 ${QUIET}`}>{de ? "Auf dieser Folie gibt es nichts zu merken." : "Nothing to remember on this slide."}</p>
      <p className="mt-2 text-[14px] text-white/55">{de ? `Zuhören reicht.${next ? ` Der nächste Merktext steht auf Folie ${next}.` : ""}` : `Just listen.${next ? ` The next memo is on slide ${next}.` : ""}`}</p></>;
  } else if (slide?.status === "failed") {
    body = <p className={QUIET}>{de ? "Für diese Folie kam kein Merktext zurück." : "No memo came back for this slide."}</p>;
  } else if (memos.state === "none" || memos.state === "preparing") {
    body = (
      <div aria-busy="true">
        <div aria-hidden className="flex flex-col gap-3">
          <span className="h-[18px] w-[92%] rounded-[6px] bg-white/[0.05]" /><span className="h-[18px] w-[84%] rounded-[6px] bg-white/[0.05]" /><span className="h-[18px] w-[58%] rounded-[6px] bg-white/[0.05]" />
        </div>
        <p className="mt-6 text-[15px] leading-relaxed text-white/60">{de ? "Der Merktext zu dieser Folie wird gerade geschrieben." : "The memo for this slide is being written."}</p>
        {progress && (
          <div className="mt-4 flex items-center gap-3">
            <span role="progressbar" aria-label={de ? "Merktexte" : "Memos"} aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}
              className="relative h-[3px] w-40 overflow-hidden rounded-full bg-white/10">
              <span className="absolute inset-0 origin-left rounded-full bg-white/55 transition-transform duration-500" style={{ transform: `scaleX(${progress.total > 0 ? progress.done / progress.total : 0})` }} />
            </span>
            <span className="text-[12.5px] tnum text-white/60">{de ? `${progress.done} von ${progress.total} Folien fertig` : `${progress.done} of ${progress.total} slides done`}</span>
          </div>)}
        {memos.waiting && (
          <p className="mt-3 flex items-start gap-2 text-[13.5px] leading-snug text-white/60"><ClockIcon aria-hidden className="mt-px h-4 w-4 shrink-0" strokeWidth={1.8} />
            {de ? "Die Merktexte warten gerade auf das Abo-Kontingent und laufen dann von selbst weiter." : "The memos are waiting for the subscription's quota and go on by themselves."}</p>)}
      </div>);
  } else {
    body = <p className={QUIET}>{de ? "Zu dieser Folie gibt es keinen Merktext." : "There is no memo for this slide."}</p>;
  }

  return (
    <section aria-labelledby="hall-memo-head">
      <p id="hall-memo-head" className={`mb-5 ${LABEL}`}>{de ? "Zum Merken" : "To remember"}</p>
      <motion.div key={`${page}:${slide?.status ?? memos.state}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: EASE_OUT }}>{body}</motion.div>
      {error && <p role="alert" className="mt-5 text-[13px] text-[#ff9b8f]">{error}</p>}
      {(memos.state === "ready" || ended) && (
        <div className="mt-12 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/[0.06] pt-4">
          {progress && <span className="mr-auto text-[12.5px] tnum text-white/55">{de ? `Merktexte: ${progress.done} von ${progress.total} Folien` : `Memos: ${progress.done} of ${progress.total} slides`}</span>}
          {ended && (
            <button type="button" onMouseDown={keepFocus} onClick={onRetry} disabled={busy} className={`${PILL} ${PILL_IDLE}`}>
              <ArrowPathIcon aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />{de ? "Nochmal versuchen" : "Try again"}
            </button>)}
          <button type="button" onMouseDown={keepFocus} onClick={() => (armed ? (setArmed(false), onRewrite()) : setArmed(true))} disabled={busy} className={`${PILL} ${armed ? PILL_ARMED : PILL_IDLE}`}>
            {armed ? (de ? "Alle Merktexte neu schreiben? Nochmal klicken" : "Rewrite every memo? Click again") : (de ? "Neu schreiben" : "Rewrite")}
          </button>
        </div>)}
    </section>
  );
}
