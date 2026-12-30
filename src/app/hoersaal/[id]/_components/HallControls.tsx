"use client";
// HallControls: the hall's flip and mark buttons — beside the slide from lg up ("aside"), as a thumb dock at the bottom
// below it ("dock"); only one set is visible. Exports: HallControls (default), MARK (the two marks' glyphs, words and
// colours), RING (the hall's cream focus ring — never the theme accent), keepFocus (a click never takes the focus, so Space
// keeps flipping: useLectureHall leaves Space to a focused button or link).

import type { MouseEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import type { HallAction, SlideMarkKind } from "@/lib/concepts/lecture-hall";

export const RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#efe9de]/70";
/** A click keeps the focus on the page, so Space after it flips instead of pressing the button again. */
export const keepFocus = (e: MouseEvent) => e.preventDefault();
/** The hall stays dark in every theme (a lit screen in a dim lecture hall); the two marks keep their own colours. */
export const MARK: Record<SlideMarkKind, { glyph: string; de: string; en: string; text: string; chip: string; on: string; badge: string; bar: string; pill: string }> = {
  stress: { glyph: "!", de: "Dozent betont", en: "Lecturer stressed", text: "text-[#f5b83d]", chip: "bg-[#f5b83d]/[0.14] text-[#f5b83d]",
    on: "border-[#f5b83d] bg-[#f5b83d] text-[#1a1408]", badge: "bg-[#f5b83d] text-[#1a1408]", bar: "bg-[#f5b83d]", pill: "bg-[#f5b83d]/[0.12] text-[#f5b83d]" },
  unclear: { glyph: "?", de: "Unklar", en: "Unclear", text: "text-[#7cc4ff]", chip: "bg-[#7cc4ff]/[0.14] text-[#7cc4ff]",
    on: "border-[#7cc4ff] bg-[#7cc4ff] text-[#06131d]", badge: "bg-[#7cc4ff] text-[#06131d]", bar: "bg-[#7cc4ff]", pill: "bg-[#7cc4ff]/[0.12] text-[#7cc4ff]" },
};
const BASE = `inline-flex items-center justify-center gap-2 rounded-[12px] border text-[13px] font-semibold cursor-pointer disabled:cursor-default disabled:opacity-30 active:scale-[0.97] ${RING}`;
const IDLE = "border-white/[0.12] bg-white/[0.035] text-white/80 hover:bg-white/[0.08] hover:text-white";

export default function HallControls({ variant, de, ready, page, pageCount, here, act }: {
  variant: "aside" | "dock"; de: boolean; ready: boolean; page: number; pageCount: number; here: SlideMarkKind[]; act: (a: HallAction) => void;
}) {
  const dock = variant === "dock";
  const h = dock ? "h-12" : "h-11";
  const nav = (dir: "prev" | "next") => (
    <button type="button" onMouseDown={keepFocus} onClick={() => act(dir)} disabled={!ready || (dir === "prev" ? page <= 1 : page >= pageCount)}
      aria-label={dir === "prev" ? (de ? "Vorige Folie" : "Previous slide") : (de ? "Nächste Folie" : "Next slide")} className={`${BASE} ${IDLE} ${h}`}>
      {dir === "prev" ? <ChevronLeftIcon aria-hidden className="h-5 w-5" strokeWidth={2.2} /> : <ChevronRightIcon aria-hidden className="h-5 w-5" strokeWidth={2.2} />}
    </button>);
  const mark = (k: SlideMarkKind) => {
    const on = here.includes(k);
    return (
      <button type="button" onMouseDown={keepFocus} onClick={() => act(k)} disabled={!ready} aria-pressed={on}
        aria-label={`${de ? MARK[k].de : MARK[k].en} (${de ? "Taste" : "key"} ${MARK[k].glyph})`}
        className={`${BASE} ${h} ${dock ? "" : "justify-start px-3.5"} ${on ? MARK[k].on : IDLE}`}>
        {dock
          ? <span aria-hidden className={`text-[17px] font-bold leading-none ${on ? "" : MARK[k].text}`}>{MARK[k].glyph}</span>
          : <><span aria-hidden className={`grid h-5 w-5 place-items-center rounded-full text-[13px] font-bold leading-none ${on ? "bg-black/15" : MARK[k].chip}`}>{MARK[k].glyph}</span>
              <span>{de ? MARK[k].de : MARK[k].en}</span></>}
      </button>);
  };
  return dock
    ? <div className="grid grid-cols-4 gap-2">{nav("prev")}{mark("stress")}{mark("unclear")}{nav("next")}</div>
    : <div className="mt-5 grid grid-cols-2 gap-2">{nav("prev")}{nav("next")}{mark("stress")}{mark("unclear")}</div>;
}
