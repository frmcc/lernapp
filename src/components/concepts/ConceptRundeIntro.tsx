"use client";
// ConceptRundeIntro: a new lecture's short NotebookLM brief before its first question ([owner, 2026-11-29]: „wenn ich Runde
// starten drücke … das Video … ich es aber auch skippen kann“) — the brief's player and a bar with the one button that goes on.
// ConceptRunde shows it in the item's place; it is no item (no progress, no answer, no clock: `runde-results.ts › introFor`, useConceptRunde).

import type { Ref } from "react";
import { videoSrcOf } from "@/lib/concepts/concept-notebook-contract";
import type { RundeIntroView } from "@/lib/concepts/study-views";

/**
 * The lecture's brief — a video or an audio made and stored in the app (`RundeIntroView.brief`), with the native controls,
 * played from the app's own address — and under it a bar with „Los geht's“ that stays in view as the Runde's action bar
 * does (the same sticky place, above the phone's tab bar): watching is his choice, going on is one tap at any time. The
 * brief never starts by itself and nothing waits for it. Enter goes on too: the Runde root owns the key and calls the same
 * `onGo`; on the player itself a plain Enter is swallowed (it neither goes on nor starts a v1 review); this view adds no
 * listener. `goRef` takes the focus while it shows. The count says what follows: this lecture's first questions in this
 * Runde. [owner, 2026-11-29] The lecture's overview text is not shown here: it is the brief director's input, not his reading.
 */
export function ConceptRundeIntro({ intro, language, goRef, onGo }: { intro: RundeIntroView; language: string; goRef: Ref<HTMLButtonElement>; onGo: () => void }) {
  const de = language !== "english"; // German unless the account is English
  const n = intro.itemIds.length;
  const media = { src: videoSrcOf(intro.brief.id), controls: true, controlsList: "nodownload", preload: "metadata", "aria-label": de ? `Kurz-Brief: ${intro.title}` : `Short brief: ${intro.title}` } as const;
  return (
    <>
      <div data-runde-intro="" className="card-surface-elevated p-6 md:p-8 flex flex-col gap-4">
        <p className="caps-label">{de ? "Neue Vorlesung · Kurz-Brief" : "New lecture · short brief"}</p>
        <p className="text-[15px] leading-snug font-semibold text-ink-900">{intro.title}</p>
        <div data-runde-intro-brief={intro.brief.format} className="max-w-[720px]">
          {intro.brief.format === "audio"
            ? <audio {...media} className="block w-full" />
            : <video {...media} playsInline className="block w-full aspect-video rounded-[10px] bg-black" />}
        </div>
      </div>
      <div className="sticky z-30 bottom-[calc(4.5rem_+_env(safe-area-inset-bottom)_+_0.75rem)] md:bottom-[max(1.25rem,env(safe-area-inset-bottom))] zen:max-md:bottom-[calc(env(safe-area-inset-bottom)_+_0.75rem)] mt-6">
        <div className="card-surface-elevated px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <button ref={goRef} type="button" data-runde-intro-go="" onClick={onGo} className="btn-primary btn-md flex-1 sm:flex-none min-w-[6.5rem] cursor-pointer">
            {de ? "Los geht's" : "Let's go"}
          </button>
          <p className="text-[12px] text-ink-400 tnum">
            {de ? `Danach: ${n} neue ${n === 1 ? "Frage" : "Fragen"} dazu` : `Then: ${n} new ${n === 1 ? "question" : "questions"} on it`}
          </p>
        </div>
      </div>
    </>
  );
}
