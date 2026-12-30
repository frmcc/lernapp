"use client";
// ConceptLectureBrief: a lecture's short NotebookLM brief in the team library ([owner, 2026-11-29]: „it should spark my
// novelty … how important this is … but short“) — LectureBriefLine (in the quiet line under a lecture's header: „Brief:“
// with „Video“ and „Audio“, each button replaced by its brief's state once made) and LectureBriefPlayer (the open brief
// under that line: a video or an audio, played from the app's storage). Props only; the rows and the player's state:
// src/hooks/useConceptNotebooks.ts (`briefs`, `makeBrief`, `player`).

import { useEffect, useRef, useState } from "react";
import { ArrowPathIcon, PlayIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import {
  BRIEF_FORMATS, briefFormatOf, briefPlayerKey, videoSrcOf, type BriefFormat, type ConceptNotebookView, type LectureBriefs, type VideoPlayerHost,
} from "@/lib/concepts/concept-notebook-contract";

/** The quiet text button of its neighbours in the line (ConceptNotebookParts). */
const QUIET = "btn-ghost tap-target focus-visible:outline-offset-[-2px]";
const LINK = "btn-link tap-target inline-flex items-center gap-1 text-[12px]";
const NAME: Record<BriefFormat, { de: string; en: string }> = { video: { de: "Video", en: "Video" }, audio: { de: "Audio", en: "Audio" } };

function Spin() {
  return <ArrowPathIcon aria-hidden className="w-3 h-3 animate-spin shrink-0" strokeWidth={2} />;
}

/** „14:30“ on the Berlin clock: a waiting brief's next try. */
function clockOf(iso: string | null, de: boolean): string | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString(de ? "de-DE" : "en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
}

/** The open brief of a lecture (the player shows one at a time), or null. */
export function openBriefOf(briefs: LectureBriefs | undefined, open: string | null): ConceptNotebookView | null {
  return BRIEF_FORMATS.map((f) => briefs?.[f]).find((v) => !!v && open === briefPlayerKey(v.id)) ?? null;
}

/** One format's control: „Video“ / „Audio“ makes it; then its state — „Regie entsteht…“ while the team writes its
 *  direction, „in Warteschlange“ / „ab HH:MM“ while it waits, „entsteht…“ while NotebookLM renders it, „ansehen“ /
 *  „anhören“ once ready (opens the player under the line), „nochmal“ after an error or a cancel. */
function BriefControl({ lectureId, format, brief, busy, retryBusy, open, onMake, onRetry, onToggle, de }: {
  lectureId: string; format: BriefFormat; brief: ConceptNotebookView | undefined; busy: boolean; retryBusy: boolean; open: boolean;
  onMake: () => void; onRetry: (id: string) => void; onToggle: (key: string) => void; de: boolean;
}) {
  const name = de ? NAME[format].de : NAME[format].en;
  const tap = `nlm-brief:${lectureId}:${format}`;
  const text = (children: React.ReactNode, busyNow = false) => (
    <span data-tap={tap} tabIndex={-1} aria-busy={busyNow || undefined} className="inline-flex items-center gap-1.5 text-[12px] leading-snug text-ink-600 outline-none">{children}</span>
  );
  if (!brief) {
    return (
      <Tip label={de ? `Ein kurzer ${name}-Einstieg in diese Vorlesung: Gemini entwirft die Regie, NotebookLM macht ihn` : `A short ${name.toLowerCase()} way into this lecture: Gemini writes the direction, NotebookLM makes it`} describe>
        <button
          type="button"
          data-tap={tap}
          onClick={() => { if (!busy) onMake(); }}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          className={[QUIET, busy ? "is-quiet !cursor-default" : ""].filter(Boolean).join(" ")}
        >
          {busy && <Spin />}
          {name}
        </button>
      </Tip>
    );
  }
  if (brief.status === "ready") {
    const key = briefPlayerKey(brief.id);
    const Icon = format === "audio" ? SpeakerWaveIcon : PlayIcon;
    return (
      <button type="button" data-tap={tap} onClick={() => onToggle(key)} aria-expanded={open} aria-controls={`brief-panel:${brief.id}`} className={`${LINK} cursor-pointer`}>
        <Icon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />
        {format === "audio" ? (de ? "Audio anhören" : "Listen") : (de ? "Video ansehen" : "Watch")}
      </button>
    );
  }
  if (brief.status === "rendering") return text(<><Spin />{de ? `${name} entsteht…` : `${name} in progress…`}</>, true);
  if (brief.status === "pending") {
    if (brief.designing) return text(<><Spin />{de ? `${name}: Regie entsteht…` : `${name}: direction in progress…`}</>, true);
    const at = clockOf(brief.deferredUntil, de);
    return text(at ? (de ? `${name} ab ${at}` : `${name} from ${at}`) : brief.started ? <><Spin />{de ? `${name} entsteht…` : `${name} in progress…`}</> : (de ? `${name} in Warteschlange` : `${name} queued`));
  }
  const cancelled = brief.status === "cancelled";
  const tip = retryBusy ? (de ? "Wird erneut versucht" : "Trying again") : cancelled ? (de ? "Abgebrochen — neu erstellen" : "Cancelled — make it again") : brief.error ?? (de ? "Erneut versuchen" : "Try again");
  return (
    <Tip label={tip} describe>
      <button
        type="button"
        data-tap={tap}
        onClick={() => { if (!retryBusy) onRetry(brief.id); }}
        aria-disabled={retryBusy || undefined}
        aria-busy={retryBusy || undefined}
        className={retryBusy ? `${LINK} !cursor-default` : `${LINK} cursor-pointer${cancelled ? "" : " !text-(--grade-fail-text)"}`}
      >
        {retryBusy && <Spin />}
        {de ? `${name}: nochmal` : `${name}: retry`}
      </button>
    </Tip>
  );
}

/**
 * A lecture's brief in the quiet line under its header: „Brief:“ and one control per format. Shown for a built team lecture
 * with a file and a Kern concept (the caller decides: only there is something to direct a brief from), or wherever a brief
 * exists already.
 */
export function LectureBriefLine({ lectureId, briefs, busy, player, onMake, onRetry, language }: {
  lectureId: string;
  briefs: LectureBriefs | undefined;
  busy: ReadonlySet<string>;
  player: VideoPlayerHost;
  onMake: (lectureId: string, format: BriefFormat) => void;
  onRetry: (id: string) => void;
  language: string;
}) {
  const de = language !== "english"; // German unless the account is English
  return (
    <span className="min-w-0 inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span className="text-[12px] leading-snug text-ink-400">Brief:</span>
      {BRIEF_FORMATS.map((format) => {
        const brief = briefs?.[format];
        return (
          <BriefControl
            key={format}
            lectureId={lectureId}
            format={format}
            brief={brief}
            busy={busy.has(`brief:${lectureId}:${format}`)}
            retryBusy={!!brief && busy.has(`retry:${brief.id}`)}
            open={!!brief && player.open === briefPlayerKey(brief.id)}
            onMake={() => onMake(lectureId, format)}
            onRetry={onRetry}
            onToggle={player.toggle}
            de={de}
          />
        );
      })}
    </span>
  );
}

/**
 * The open brief under the line (`id` = its control's `aria-controls`): its file in the app (`brief.watch`) plays with the
 * native controls — a 16:9 video, or an audio bar —, started at once by the press that opened it (`takePlay`, true once).
 * Not in the app yet: „… wird aus NotebookLM geholt…“ while it is on its way, else „Brief holen“ / „Nochmal versuchen“
 * (`onFetch`). A file that does not load says so and offers „Nochmal laden“. Never a link out as the main action.
 */
export function LectureBriefPlayer({ brief, language, takePlay, onFetch, fetchBusy = false }: {
  brief: ConceptNotebookView;
  language: string;
  takePlay: (key: string) => boolean;
  onFetch: (id: string) => void;
  fetchBusy?: boolean;
}) {
  const de = language !== "english"; // German unless the account is English
  const audio = briefFormatOf(brief.kind) === "audio";
  const ref = useRef<HTMLMediaElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [load, setLoad] = useState(0);
  const key = briefPlayerKey(brief.id);
  const stored = !!brief.watch;
  useEffect(() => {
    // the press that opened the player: play now; a browser that refuses leaves the controls, his next tap plays
    if (stored && takePlay(key)) void ref.current?.play().catch(() => {});
  }, [key, takePlay, stored]);
  const fetching = !stored && (brief.fetch === "asked" || fetchBusy);
  const failedTry = brief.fetch === "failed";
  const media = { src: videoSrcOf(brief.id), controls: true, controlsList: "nodownload", preload: "metadata", "aria-label": brief.title,
    onError: () => setFailed(true), onLoadedData: () => setFailed(false) } as const;
  return (
    <div id={`brief-panel:${brief.id}`} data-brief-player="" className="max-w-[720px]">
      {stored ? (
        audio
          ? <audio key={load} {...media} ref={(el) => { ref.current = el; }} className="block w-full" />
          : <video key={load} {...media} ref={(el) => { ref.current = el; }} playsInline className="block w-full aspect-video rounded-[10px] bg-black" />
      ) : (
        <div role="status" aria-live="polite" className={`rounded-[10px] bg-paper-2 border border-(--hairline-card) flex flex-col items-center justify-center gap-2 px-4 text-center ${audio ? "py-4" : "aspect-video"}`}>
          {fetching ? (
            <p className="flex items-center gap-2 text-[13px] text-ink-600">
              <ArrowPathIcon aria-hidden className="w-4 h-4 animate-spin shrink-0" strokeWidth={2} />
              {de ? "Der Brief wird aus NotebookLM geholt…" : "Fetching the brief from NotebookLM…"}
            </p>
          ) : (
            <>
              <p className={`text-[13px] ${failedTry ? "text-(--grade-fail-text)" : "text-ink-600"}`}>
                {failedTry ? (de ? "Der Brief konnte nicht geholt werden." : "The brief could not be fetched.") : (de ? "Der Brief ist noch nicht in der App." : "The brief is not in the app yet.")}
              </p>
              <button type="button" onClick={() => onFetch(brief.id)} className={`${LINK} cursor-pointer`}>
                {failedTry ? (de ? "Nochmal versuchen" : "Try again") : (de ? "Brief holen" : "Fetch the brief")}
              </button>
            </>
          )}
        </div>
      )}
      {failed && stored && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <p role="alert" className="text-[12px] text-(--grade-fail-text)">{de ? "Der Brief konnte nicht geladen werden." : "The brief could not be loaded."}</p>
          <button type="button" onClick={() => { setFailed(false); setLoad((n) => n + 1); }} className={`${LINK} cursor-pointer`}>
            {de ? "Nochmal laden" : "Load again"}
          </button>
        </div>
      )}
    </div>
  );
}
