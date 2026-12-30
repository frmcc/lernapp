"use client";
// LectureHall: the Hörsaal-Modus page body (docs/concepts-hall.md › "The page") — a dim reading room: the slide small in the
// margin, only to know which one the lecturer is on (the projector shows it big), what to remember large beside it
// (HallMemo), the deck as a rail with the „!“/„?“ marks (HallRail). ← → flip (a presenter's clicker too), „!“ stressed,
// „?“ not understood, F full screen. The header leads back to the module (`back`, built by the page); the last slide hands
// the deck to the dashboard (HallEnd).

import { useEffect, useRef } from "react";
import { MotionConfig } from "framer-motion";
import { ArrowsPointingInIcon, ArrowsPointingOutIcon, ChevronLeftIcon, CloudArrowUpIcon, DocumentIcon } from "@heroicons/react/24/outline";
import { kindsOn, markedPages, type HallDeckView, type SlideMark } from "@/lib/concepts/lecture-hall";
import { folderCode, hallTitle } from "@/lib/concepts/lecture-hall-shelves";
import { paintSlide, type HallLoadFailure } from "@/lib/concepts/lecture-hall-pdf";
import type { HallMemoView } from "@/lib/concepts/lecture-hall-memo";
import { useLectureHall } from "@/hooks/useLectureHall";
import { useHallMemos } from "@/hooks/useHallMemos";
import HallControls, { MARK, RING, keepFocus } from "@/app/hoersaal/[id]/_components/HallControls";
import HallRail from "@/app/hoersaal/[id]/_components/HallRail";
import HallMemo from "@/app/hoersaal/[id]/_components/HallMemo";
import HallEnd from "@/app/hoersaal/[id]/_components/HallEnd";

const GHOST = `inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] text-[13px] text-white/60 hover:bg-white/[0.06] hover:text-white/90 cursor-pointer ${RING}`;
const LABEL = "text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55";

function failureText(f: { failure: HallLoadFailure; status: number }, de: boolean): string {
  if (f.failure === "not-pdf") return de ? "Diese Datei ist keine PDF — der Hörsaal zeigt nur PDF-Folien." : "This file is no PDF — the lecture hall shows PDF slides only.";
  if (f.failure === "unreadable") return de ? "Das PDF lässt sich nicht lesen." : "The PDF cannot be read.";
  if (f.status === 401) return de ? "Du bist abgemeldet — melde dich neu an und lade die Seite neu." : "You are signed out — sign in again and reload.";
  if (f.status === 404) return de ? "Diese Folien gibt es nicht mehr." : "These slides are gone.";
  return de ? "Die Folien konnten nicht geladen werden — Netz prüfen, dann die Seite neu laden." : "The slides could not be loaded — check the network, then reload.";
}

export default function LectureHall({ deck, back, initialMarks, initialMemos, language }: {
  deck: HallDeckView; back: { href: string; label: string }; initialMarks: SlideMark[]; initialMemos: HallMemoView; language: string;
}) {
  const de = language !== "english";
  const { slides, failure, page, pageCount, marks, pending, fullscreen, canFullscreen, act, go } = useLectureHall({ deck, initialMarks });
  const { memos, memoError, memoBusy, retryMemos, rewriteMemos } = useHallMemos({ deckId: deck.id, initialMemos });
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // The current page, drawn once its render is complete (the old slide stays until then); then its neighbours are warmed.
  useEffect(() => {
    if (!slides) return;
    let live = true;
    slides.render(page).then((slide) => {
      if (!live || !canvasRef.current) return;
      paintSlide(canvasRef.current, slide);
      slides.warm([page, page + 1, page + 2, page - 1]);
    }, () => {});
    return () => { live = false; };
  }, [slides, page]);

  const ready = !!slides;
  const here = kindsOn(marks, page);
  const strip = markedPages(marks);
  const last = ready && page >= pageCount;
  const code = folderCode(deck.module);
  const controls = { de, ready, page, pageCount, here, act };
  return (
    <MotionConfig reducedMotion="user">
      <div className="fixed inset-0 flex select-none flex-col bg-[#0f0e0c] text-[#efe9de] [color-scheme:dark]">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(65%_55%_at_64%_32%,rgba(255,231,194,0.055),transparent_72%)]" />
        <header className="relative box-content flex h-12 items-center gap-2 px-3 pt-[env(safe-area-inset-top)] sm:gap-3 lg:px-6">
          <a href={back.href} aria-label={de ? `Zurück: ${back.label}` : `Back: ${back.label}`} className={`${GHOST} shrink-0 pl-1.5 pr-2.5`}>
            <ChevronLeftIcon aria-hidden className="h-4 w-4" strokeWidth={2} /><span className="hidden max-w-[16rem] truncate sm:inline">{back.label}</span>
          </a>
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            {code && <span className="shrink-0 text-[11px] font-semibold tracking-[0.04em] tnum text-white/55">{code}</span>}
            <h1 className="truncate text-[15px] text-white/85">{hallTitle(deck.title, deck.module)}</h1>
          </div>
          {pending > 0 && (
            <span title={de ? "Wird gesendet, sobald Netz da ist" : "Sent as soon as there is a network"}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 text-[12px] text-white/75">
              <CloudArrowUpIcon aria-hidden className="h-3.5 w-3.5" strokeWidth={2} /><span className="tnum">{pending}</span>
              <span className="sr-only sm:not-sr-only">{de ? "noch nicht gespeichert" : "not saved yet"}</span>
            </span>)}
          {canFullscreen && (
            <button type="button" onMouseDown={keepFocus} onClick={() => act("fullscreen")} className={`${GHOST} w-9 shrink-0`}
              aria-label={fullscreen ? (de ? "Vollbild beenden (F)" : "Leave full screen (F)") : (de ? "Vollbild (F)" : "Full screen (F)")}>
              {fullscreen ? <ArrowsPointingInIcon aria-hidden className="h-4 w-4" strokeWidth={2} /> : <ArrowsPointingOutIcon aria-hidden className="h-4 w-4" strokeWidth={2} />}
            </button>)}
        </header>
        <HallRail page={page} pageCount={pageCount} marks={marks} ready={ready} de={de} onGo={go} />
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-[1180px] px-4 pb-36 pt-3 lg:grid lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)] lg:gap-14 lg:px-10 lg:pb-16 lg:pt-8 xl:gap-20">
            <aside aria-label={de ? "Folie" : "Slide"} className="flex items-start gap-4 lg:sticky lg:top-8 lg:block lg:self-start">
              <div className="relative aspect-video w-[44%] max-w-[240px] shrink-0 overflow-hidden rounded-[10px] bg-white/[0.04] shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] ring-1 ring-white/10 lg:w-full lg:max-w-none lg:rounded-[12px]">
                {!slides && !failure && <p className="absolute inset-0 grid place-items-center px-3 text-center text-[12px] leading-snug text-white/55">{de ? "Folien werden geladen…" : "Loading the slides…"}</p>}
                {failure && <DocumentIcon aria-hidden className="absolute inset-0 m-auto h-7 w-7 text-white/25" strokeWidth={1.5} />}
                <canvas ref={canvasRef} role="img" aria-label={de ? `Folie ${page} von ${pageCount}` : `Slide ${page} of ${pageCount}`}
                  className={`block h-full w-full object-contain opacity-[0.92] ${slides ? "" : "invisible"}`} />
                {here.length > 0 && (
                  <span aria-hidden className="absolute right-1.5 top-1.5 flex gap-1">
                    {here.map((k) => <span key={k} className={`grid h-5 w-5 place-items-center rounded-full text-[12px] font-bold leading-none shadow-[0_1px_6px_rgba(0,0,0,0.5)] ${MARK[k].badge}`}>{MARK[k].glyph}</span>)}
                  </span>)}
              </div>
              <div className="min-w-0 flex-1 lg:mt-5">
                <div className="flex items-baseline gap-1.5">
                  <span aria-hidden className={`mr-1 hidden lg:inline ${LABEL}`}>{de ? "Folie" : "Slide"}</span>
                  <span aria-hidden className="font-display text-[30px] leading-none tnum text-white/75 lg:text-[36px]">{ready ? page : "–"}</span>
                  <span aria-hidden className="text-[15px] tnum text-white/55 lg:text-[17px]">/ {pageCount}</span>
                  <span className="sr-only" aria-live="polite">{ready ? (de ? `Folie ${page} von ${pageCount}` : `Slide ${page} of ${pageCount}`) : ""}</span>
                </div>
                {failure && <p role="alert" className="mt-3 text-[13px] leading-snug text-white/75">{failureText(failure, de)}</p>}
                <div className="hidden lg:block"><HallControls variant="aside" {...controls} /></div>
                {/* The marked slides as jump buttons for the keyboard and screen readers only (the rail shows them to the eye);
                    tabbing into them shows them. */}
                {strip.length > 0 && (
                  <nav aria-label={de ? "Markierte Folien" : "Marked slides"} className="sr-only focus-within:not-sr-only">
                    <ul className="flex flex-wrap gap-1.5 pt-3 lg:pt-6">
                      {strip.map((m) => (
                        <li key={m.page}>
                          <button type="button" onMouseDown={keepFocus} onClick={() => go(m.page)} aria-current={m.page === page ? "true" : undefined}
                            aria-label={`${de ? "Folie" : "Slide"} ${m.page}: ${m.kinds.map((k) => (de ? MARK[k].de : MARK[k].en)).join(", ")}`}
                            className={`inline-flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1 rounded-full border px-3 text-[12px] font-semibold tnum ${RING} ${m.page === page ? "border-white/60 text-white" : "border-white/[0.12] text-white/70 hover:bg-white/[0.06]"}`}>
                            {m.page}{m.kinds.map((k) => <span key={k} aria-hidden className={MARK[k].text}>{MARK[k].glyph}</span>)}
                          </button>
                        </li>))}
                    </ul>
                  </nav>)}
              </div>
            </aside>
            <main className="mt-6 min-w-0 max-w-[680px] lg:mt-0">
              <HallMemo memos={memos} page={page} de={de} busy={memoBusy} error={memoError} onRetry={retryMemos} onRewrite={rewriteMemos} />
              {last && <HallEnd deckId={deck.id} marks={marks} de={de} />}
            </main>
          </div>
        </div>
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 bg-linear-to-t from-[#0f0e0c] from-60% to-transparent px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-8 lg:hidden">
          <div className="pointer-events-auto"><HallControls variant="dock" {...controls} /></div>
        </div>
      </div>
    </MotionConfig>
  );
}
