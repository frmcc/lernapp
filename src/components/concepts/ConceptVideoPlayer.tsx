"use client";
// ConceptVideoPlayer: a concept's NotebookLM video, played in its card (owner, 2026-11-28: „a button that when I press it I can
// watch the video“; the same evening: „make sure it is really always shown there“). Props only; which card is open lives in
// src/hooks/useConceptNotebooks.ts › player. The file comes from `concept-notebook-contract.ts › videoSrcOf` (his session; the
// app answers the byte ranges from its storage). Local state: only whether the file failed to load, and the reload count that
// mounts a fresh element.

import { useEffect, useRef, useState } from "react";
import { ArrowPathIcon, ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { videoSrcOf, type ConceptNotebookView } from "@/lib/concepts/concept-notebook-contract";

/** The quiet text link and button of the card's header chips. */
const LINK = "btn-link tap-target inline-flex items-center gap-1 text-[12px]";
/** The 16:9 frame every state shares, so nothing jumps when the file arrives. */
const FRAME = "block w-full aspect-video rounded-[10px]";

/**
 * The player under a card's header (`id` = the chip's `aria-controls`). Its file in the app (`video.watch`): the native
 * controls (seek, speed, full screen; no download), 16:9 as NotebookLM renders; `takePlay` is true once for the press that
 * opened it, so that player starts at once (inside the press: the browser allows sound) — mounted again later, or with a
 * file that arrived after the press, it waits for his play. Not in the app yet: „Video wird aus NotebookLM geholt…“ while
 * it is on its way (`video.fetch` "asked", or the press is out: `fetchBusy`), „Nochmal versuchen“ after a failed try,
 * „Video holen“ when nothing asked for it (the press did not get through); both call `onFetch`. A file that does not load
 * says so and offers „Nochmal laden“. Its notebook stays one quiet tap away, never the main action.
 */
export function ConceptVideoPlayer({ video, language, takePlay, onFetch, fetchBusy = false }: {
  video: ConceptNotebookView;
  language: string;
  takePlay: (conceptId: string) => boolean;
  onFetch: (id: string) => void;
  fetchBusy?: boolean;
}) {
  const de = language !== "english"; // German unless the account is English
  const ref = useRef<HTMLVideoElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [load, setLoad] = useState(0);
  const conceptId = video.conceptId ?? "";
  const stored = !!video.watch;
  useEffect(() => {
    // the press that opened the player: play now; a browser that refuses leaves the controls, his next tap plays
    if (stored && takePlay(conceptId)) void ref.current?.play().catch(() => {});
  }, [conceptId, takePlay, stored]);
  const fetching = !stored && (video.fetch === "asked" || fetchBusy);
  const failedTry = video.fetch === "failed";
  return (
    <div id={`video-panel:${conceptId}`} className="mt-3 max-w-[720px]">
      {stored ? (
        <video
          key={load}
          ref={ref}
          src={videoSrcOf(video.id)}
          controls
          controlsList="nodownload"
          playsInline
          preload="metadata"
          aria-label={video.title}
          onError={() => setFailed(true)}
          onLoadedData={() => setFailed(false)}
          className={`${FRAME} bg-black`}
        />
      ) : (
        <div role="status" aria-live="polite" className={`${FRAME} bg-paper-2 border border-(--hairline-card) flex flex-col items-center justify-center gap-2 px-4 text-center`}>
          {fetching ? (
            <p className="flex items-center gap-2 text-[13px] text-ink-600">
              <ArrowPathIcon aria-hidden className="w-4 h-4 animate-spin shrink-0" strokeWidth={2} />
              {de ? "Video wird aus NotebookLM geholt…" : "Fetching the video from NotebookLM…"}
            </p>
          ) : (
            <>
              <p className={`text-[13px] ${failedTry ? "text-(--grade-fail-text)" : "text-ink-600"}`}>
                {failedTry ? (de ? "Das Video konnte nicht geholt werden." : "The video could not be fetched.")
                  : (de ? "Das Video ist noch nicht in der App." : "The video is not in the app yet.")}
              </p>
              <button type="button" onClick={() => onFetch(video.id)} className={`${LINK} cursor-pointer`}>
                {failedTry ? (de ? "Nochmal versuchen" : "Try again") : (de ? "Video holen" : "Fetch the video")}
              </button>
            </>
          )}
        </div>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {failed && stored && (
          <>
            <p role="alert" className="text-[12px] text-(--grade-fail-text)">{de ? "Das Video konnte nicht geladen werden." : "The video could not be loaded."}</p>
            <button type="button" onClick={() => { setFailed(false); setLoad((n) => n + 1); }} className={`${LINK} cursor-pointer`}>
              {de ? "Nochmal laden" : "Load again"}
            </button>
          </>
        )}
        {video.url && (
          <a href={video.url} target="_blank" rel="noopener" className={`${LINK} text-ink-400`}>
            {de ? "In NotebookLM öffnen" : "Open in NotebookLM"}
            <ArrowTopRightOnSquareIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />
          </a>
        )}
      </div>
    </div>
  );
}
