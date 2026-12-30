"use client";
// ConceptNotebookParts: NotebookLM in the team library — LectureNotebookButton (a lecture's notebook, in the quiet line under its header),
// ModuleNotebookRow („NotebookLM · {r} von {m} Vorlesungen“ and the module's „Modul übertragen“ / „Rest übertragen“),
// LectureVideoLine (a lecture's videos, „Kern-Videos erstellen“), ConceptVideoChip (one concept's video on its card) and
// ConceptMakeVideoChip (its „Video erstellen“ while it has none).
// Props only; the states follow src/components/uni/UniPortalParts.tsx › NotebookButton (none → entsteht… → ↗ → nochmal). A control and
// what replaces it share one `data-tap` key, the module card's focus homes (`library-sync.ts › moduleCardFocusHomes`; a card's
// video: the lecture detail's, `› detailFocusHomes`).

import type { ReactNode } from "react";
import { ArrowPathIcon, ArrowTopRightOnSquareIcon, ClockIcon, ExclamationCircleIcon, PlayIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import type { ConceptNotebookView } from "@/lib/concepts/concept-notebook-contract";

/** The quiet text button of its neighbours (SY5); the ring inside the plate where it meets a clipping corner. */
const QUIET = "btn-ghost tap-target focus-visible:outline-offset-[-2px]";
/** The card header's link chip, as the lecture detail's „Folie öffnen“. */
const CHIP_LINK = "btn-link tap-target inline-flex items-center gap-1 text-[12px]";

function Spin() {
  return <ArrowPathIcon aria-hidden className="w-3 h-3 animate-spin shrink-0" strokeWidth={2} />;
}
function Out() {
  return <ArrowTopRightOnSquareIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />;
}

/** „14:30“: a waiting row's next try on the Berlin clock (the library renders only after the client's read: no hydration pass). */
function clockOf(iso: string | null, de: boolean): string | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString(de ? "de-DE" : "en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
}

/** Pending or rendering: on its way (a lecture notebook is never rendering, a video is while NotebookLM draws it). */
const moving = (v: ConceptNotebookView | undefined) => v?.status === "pending" || v?.status === "rendering";
/** Pending until a time: waiting for NotebookLM's quota or sign-in (`deferredUntil`), not being made now. */
const waits = (v: ConceptNotebookView | undefined) => v?.status === "pending" && !!v.deferredUntil;
/** Stopped by „Warteschlange abbrechen“ before it started; „nochmal“ queues it again. */
const stopped = (v: ConceptNotebookView | undefined) => v?.status === "cancelled";
/** „{c} abgebrochen“, left out at zero. */
const cancelledPart = (c: number, de: boolean) => (c > 0 ? (de ? `${c} abgebrochen` : `${c} cancelled`) : "");

/** The on-its-way parts of a count line: „{n} entsteht/entstehen“ for the rows being made now and „{k} wartet/warten bis
 *  HH:MM“ for those waiting (the earliest next try), each left out at zero. */
function underWay(rows: readonly (ConceptNotebookView | undefined)[], de: boolean): string[] {
  const waiting = rows.filter(waits), going = rows.filter(moving).length - waiting.length;
  const at = clockOf(waiting.map((v) => v?.deferredUntil ?? "").sort()[0] || null, de), k = waiting.length;
  return [
    going > 0 ? (de ? `${going} ${going === 1 ? "entsteht" : "entstehen"}` : `${going} in progress`) : "",
    k > 0 ? (de ? `${k} ${k === 1 ? "wartet" : "warten"}${at ? ` bis ${at}` : ""}` : `${k} waiting${at ? ` until ${at}` : ""}`) : "",
  ];
}

/** One lecture's notebook, first in the quiet line under its header (never in the header: on a phone the title needs that row):
 *  „NotebookLM“ ports it, „NotebookLM entsteht…“ (or „ab HH:MM“ while it waits for NotebookLM's quota or sign-in), „NotebookLM ↗“
 *  opens it, „NotebookLM: nochmal“ tries an error again. `edge` puts it on the line's text edge (`is-edge`, `is-edge-icon` with a
 *  state icon). The link and the button share the key `nlm-lecture:<id>`: a poll that turns the button into the link keeps the focus on it. */
export function LectureNotebookButton({ lectureId, entry, busy, onPort, onRetry, language, edge = false }: {
  lectureId: string;
  entry: ConceptNotebookView | undefined;
  busy: boolean;
  onPort: () => void;
  onRetry: (id: string) => void;
  language: string;
  edge?: boolean;
}) {
  const de = language !== "english"; // German unless the account is English
  if (!busy && entry?.status === "ready" && entry.url) {
    const open = de ? `Notebook mit ${entry.sourceCount} ${entry.sourceCount === 1 ? "Quelle" : "Quellen"} öffnen` : `Open the notebook with ${entry.sourceCount} ${entry.sourceCount === 1 ? "source" : "sources"}`;
    return (
      <Tip label={entry.error ? `${open} — ${entry.error}` : open} describe>
        <a href={entry.url} target="_blank" rel="noopener noreferrer" data-tap={`nlm-lecture:${lectureId}`} className={`${QUIET} shrink-0${edge ? " is-edge" : ""}`}>
          NotebookLM
          <Out />
        </a>
      </Tip>
    );
  }
  const pending = busy || moving(entry);
  const at = pending && entry?.status === "pending" ? clockOf(entry.deferredUntil, de) : null;
  const cancelled = !pending && stopped(entry);
  const failed = !pending && (entry?.status === "error" || cancelled);
  const words = pending ? (at ? (de ? ` ab ${at}` : ` from ${at}`) : (de ? " entsteht…" : " in progress…")) : failed ? (de ? ": nochmal" : ": retry") : "";
  const tip = pending
    ? (at ? entry?.error ?? (de ? `Wartet auf NotebookLM — nächster Versuch ab ${at}` : `Waiting for NotebookLM — next try from ${at}`) : (de ? "Wird erstellt" : "Being created"))
    : cancelled ? (de ? "Abgebrochen — neu erstellen" : "Cancelled — create it again")
      : failed ? entry?.error ?? (de ? "Erneut versuchen" : "Try again")
        : (de ? "Diese Vorlesung als NotebookLM-Notebook anlegen (mit ihrer PDF)" : "Create a NotebookLM notebook from this lecture (with its PDF)");
  // One button in every state: while it is on its way it stays a (non-acting) button, so a keyboard press keeps its focus.
  return (
    <Tip label={tip} describe>
      <button
        type="button"
        data-tap={`nlm-lecture:${lectureId}`}
        onClick={() => { if (pending) return; if (failed && entry) onRetry(entry.id); else onPort(); }}
        aria-label={`NotebookLM${words}`}
        aria-disabled={pending || undefined}
        aria-busy={pending || undefined}
        className={[QUIET, "shrink-0", edge ? (pending || (failed && !cancelled) ? "is-edge-icon" : "is-edge") : "", pending ? "is-quiet !cursor-default" : failed && !cancelled ? "!text-(--grade-fail-text)" : ""].filter(Boolean).join(" ")}
      >
        {pending && !at && <Spin />}
        {at && <ClockIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />}
        {failed && !cancelled && <ExclamationCircleIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />}
        {/* one inline run: „: nochmal“ sits on the word, not a flex gap away */}
        <span>NotebookLM{words}</span>
      </button>
    </Tip>
  );
}

/** A module card's NotebookLM row: how many of its lectures (those with an original) have their notebook, what is being made,
 *  what waits until when (NotebookLM's quota or sign-in) and what failed, and one button for the rest — „Modul übertragen“ while none is in, „Rest übertragen“ once some are; none once every
 *  one is in or on its way. It sends the ids still missing (an error or a cancelled one counts as missing: the server arms
 *  it again). The button (`nlm-module`) goes once its press armed the rest: the focus lands on the count line
 *  (`nlm-module-line`). Given `onCancel`, „Warteschlange abbrechen (n)“ (`nlm-module-cancel`) shows while n of the module's
 *  notebooks and videos (`videos` of these lectures) are pending and not started (a kickoff under way and a render
 *  finish); given `onResume`, „Abgebrochene neu starten (c)“ (`nlm-module-resume`) while c of them are cancelled. */
export function ModuleNotebookRow({ lectureIds, lectures, videos, busy, cancelBusy = false, onPort, onCancel, onResume, language }: {
  /** The lectures the card renders that have an original (≤ 60 are sent per press). */
  lectureIds: readonly string[];
  lectures: Readonly<Record<string, ConceptNotebookView>>;
  /** The videos (all of his; those of these lectures count). */
  videos?: Readonly<Record<string, ConceptNotebookView>>;
  busy: boolean;
  cancelBusy?: boolean;
  onPort: (ids: string[]) => void;
  onCancel?: (ids: string[]) => void;
  onResume?: (ids: string[]) => void;
  language: string;
}) {
  const de = language !== "english"; // German unless the account is English
  const m = lectureIds.length;
  if (m === 0) return null;
  const rows = lectureIds.map((id) => lectures[id]);
  const ready = rows.filter((v) => v?.status === "ready").length;
  const failed = rows.filter((v) => v?.status === "error").length;
  const missing = lectureIds.filter((id) => !lectures[id] || lectures[id].status === "error" || stopped(lectures[id]));
  const line = [
    de ? `NotebookLM · ${ready} von ${m} ${m === 1 ? "Vorlesung" : "Vorlesungen"}` : `NotebookLM · ${ready} of ${m} ${m === 1 ? "lecture" : "lectures"}`,
    ...underWay(rows, de),
    failed > 0 ? (de ? `${failed} Fehler` : `${failed} failed`) : "",
    cancelledPart(rows.filter(stopped).length, de),
  ].filter(Boolean).join(" · ");
  const none = missing.length === m;
  const ids = new Set(lectureIds);
  const all = [...rows, ...Object.values(videos ?? {}).filter((v) => ids.has(v.lectureId))];
  const queued = all.filter((v) => v?.status === "pending" && !v.started).length;
  const halted = all.filter(stopped).length;
  return (
    <div className="px-5 py-3 border-t border-(--hairline-card) flex flex-wrap items-center gap-x-4 gap-y-2">
      <p data-tap="nlm-module-line" tabIndex={-1} className="flex-1 min-w-0 text-[12.5px] leading-snug text-ink-600 tnum outline-none">{line}</p>
      {missing.length > 0 && (
        <button
          type="button"
          data-tap="nlm-module"
          onClick={() => { if (!busy) onPort(missing.slice(0, 60)); }}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          className={`btn-secondary btn-sm whitespace-nowrap inline-flex items-center gap-1.5 ${busy ? "!cursor-default" : "cursor-pointer"}`}
        >
          {busy && <Spin />}
          {none ? (de ? "Modul übertragen" : "Transfer module") : (de ? "Rest übertragen" : "Transfer the rest")}
        </button>
      )}
      {onCancel && queued > 0 && (
        <Tip label={de ? "Was noch nicht begonnen hat, wird abgebrochen — „nochmal“ startet es wieder" : "Stops what has not started yet — “retry” starts it again"} describe>
          <button
            type="button"
            data-tap="nlm-module-cancel"
            onClick={() => { if (!cancelBusy) onCancel([...lectureIds]); }}
            aria-disabled={cancelBusy || undefined}
            aria-busy={cancelBusy || undefined}
            className={`${QUIET} whitespace-nowrap ${cancelBusy ? "is-quiet !cursor-default" : ""}`}
          >
            {cancelBusy && <Spin />}
            {de ? `Warteschlange abbrechen (${queued})` : `Cancel the queue (${queued})`}
          </button>
        </Tip>
      )}
      {onResume && halted > 0 && (
        <button
          type="button"
          data-tap="nlm-module-resume"
          onClick={() => { if (!cancelBusy) onResume([...lectureIds]); }}
          aria-disabled={cancelBusy || undefined}
          aria-busy={cancelBusy || undefined}
          className={`${QUIET} whitespace-nowrap ${cancelBusy ? "is-quiet !cursor-default" : ""}`}
        >
          {de ? `Abgebrochene neu starten (${halted})` : `Restart the cancelled (${halted})`}
        </button>
      )}
    </div>
  );
}

/** A lecture's videos under its header, in the quiet row style: „Videos: {r} fertig · {p} entstehen · {w} warten bis
 *  HH:MM · {e} Fehler“ (a zero part after the first left out; a spinner while one is being made), or „Kern-Videos erstellen“ where
 *  the lecture has none yet and `canMake` (a built team lecture whose press would arm one: the server's `makeVideos`); else
 *  nothing — its Kern concepts are another lecture's videos, merged away or none, and no button that does nothing (COR-05). It renders inline
 *  in the lecture's quiet line (after its LectureNotebookButton; `edge` when it comes first). The button and the text that
 *  replaces it share the key `nlm-videos:<id>`. Each video itself sits on its concept's card. */
export function LectureVideoLine({ lectureId, videos, busy, canMake, onMake, language, edge = false }: {
  lectureId: string;
  videos: Readonly<Record<string, ConceptNotebookView>>;
  busy: boolean;
  canMake: boolean;
  onMake: () => void;
  language: string;
  edge?: boolean;
}) {
  const de = language !== "english"; // German unless the account is English
  const rows = Object.values(videos).filter((v) => v.lectureId === lectureId);
  if (rows.length === 0 && !canMake) return null;
  if (rows.length === 0) {
    return (
      <Tip label={de ? "Ein NotebookLM-Erklärvideo je Kern-Konzept dieser Vorlesung, eins nach dem anderen" : "One NotebookLM explainer video per Kern concept of this lecture, one after another"} describe>
        <button
          type="button"
          data-tap={`nlm-videos:${lectureId}`}
          onClick={() => { if (!busy) onMake(); }}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          className={[QUIET, edge ? (busy ? "is-edge-icon" : "is-edge") : "", busy ? "is-quiet !cursor-default" : ""].filter(Boolean).join(" ")}
        >
          {busy && <Spin />}
          {de ? "Kern-Videos erstellen" : "Create Kern videos"}
        </button>
      </Tip>
    );
  }
  const ready = rows.filter((v) => v.status === "ready").length;
  const failed = rows.filter((v) => v.status === "error").length;
  const making = rows.some((v) => moving(v) && !waits(v));
  const parts = [
    de ? `${ready} fertig` : `${ready} ready`,
    ...underWay(rows, de),
    failed > 0 ? (de ? `${failed} Fehler` : `${failed} failed`) : "",
    cancelledPart(rows.filter(stopped).length, de),
  ].filter(Boolean).join(" · ");
  return (
    <p data-tap={`nlm-videos:${lectureId}`} tabIndex={-1} className="min-w-0 flex items-center gap-1.5 text-[12px] leading-snug text-ink-600 tnum outline-none">
      {making && <Spin />}
      <span className="min-w-0">{de ? `Videos: ${parts}` : `Videos: ${parts}`}</span>
    </p>
  );
}

/** One concept's video in its card's header line: once ready „Video ansehen“ (given `onWatch`: it opens and closes the card's
 *  player, which fetches a file not in the app yet; `watching` while open; `aria-controls` names the player's
 *  `video-panel:<conceptId>`; owner 2026-11-28: never a link out to the notebook), without a player „Video ↗“ (its notebook);
 *  „Video in Warteschlange“ or „Video ab HH:MM“ while pending, „Video entsteht…“ while NotebookLM renders it (a quiet pill),
 *  „Video: nochmal“ after an error (given `onRetry`; else a quiet chip), with a spinner while that retry is out (`busy`: a
 *  second press does nothing). The row's text (`error`) in the Tip of a link or button. Every state shares the key
 *  `video:<conceptId>` and takes the focus (a chip at -1): a retry's pill keeps the focus of the button it replaced
 *  (`library-sync.ts › detailFocusHomes`). */
export function ConceptVideoChip({ video: v, busy = false, onRetry, language, watching = false, onWatch }: {
  video: ConceptNotebookView;
  busy?: boolean;
  onRetry?: (id: string) => void;
  language: string;
  watching?: boolean;
  onWatch?: (conceptId: string) => void;
}) {
  const de = language !== "english"; // German unless the account is English
  const tap = v.conceptId ? `video:${v.conceptId}` : undefined;
  const pill = (children: ReactNode, busyNow = false) => (
    <span data-tap={tap} tabIndex={-1} aria-busy={busyNow || undefined} className="pill outline-none">{children}</span>
  );
  if (v.status === "ready" && onWatch && v.conceptId) {
    const conceptId = v.conceptId;
    return (
      <Tip label={watching ? (de ? "Video schließen" : "Close the video") : (de ? "Das Erklärvideo hier ansehen" : "Watch the explainer video here")} describe>
        <button
          type="button"
          data-tap={tap}
          onClick={() => onWatch(conceptId)}
          aria-expanded={watching}
          aria-controls={`video-panel:${conceptId}`}
          className={`${CHIP_LINK} cursor-pointer`}
        >
          <PlayIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />
          {de ? "Video ansehen" : "Watch video"}
        </button>
      </Tip>
    );
  }
  if (v.status === "ready" && v.url) {
    return (
      <Tip label={v.error ?? (de ? "Das Erklärvideo in NotebookLM öffnen" : "Open the explainer video in NotebookLM")} describe>
        <a href={v.url} target="_blank" rel="noopener" data-tap={tap} className={CHIP_LINK}>
          Video
          <Out />
        </a>
      </Tip>
    );
  }
  if (v.status === "rendering") return pill(<><Spin />{de ? "Video entsteht…" : "Video in progress…"}</>, true);
  if (v.status === "pending") {
    const at = clockOf(v.deferredUntil, de);
    return pill(at ? (de ? `Video ab ${at}` : `Video from ${at}`) : (de ? "Video in Warteschlange" : "Video queued"));
  }
  const cancelled = stopped(v);
  if ((v.status === "error" || cancelled) && onRetry) {
    const tip = busy ? (de ? "Wird erneut versucht" : "Trying again")
      : cancelled ? (de ? "Abgebrochen — neu erstellen" : "Cancelled — create it again") : v.error ?? (de ? "Erneut versuchen" : "Try again");
    return (
      <Tip label={tip} describe>
        <button
          type="button"
          data-tap={tap}
          onClick={() => { if (!busy) onRetry(v.id); }}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          className={busy ? `${CHIP_LINK} !cursor-default` : `${CHIP_LINK} cursor-pointer${cancelled ? "" : " !text-(--grade-fail-text)"}`}
        >
          {busy && <Spin />}
          {de ? "Video: nochmal" : "Video: retry"}
        </button>
      </Tip>
    );
  }
  if (cancelled) return pill(de ? "Video abgebrochen" : "Video cancelled");
  return pill(v.status === "error" ? (de ? "Video: Fehler" : "Video: failed") : (de ? "Video fertig" : "Video ready"));
}

/** „Video erstellen“ in a card's header line while its concept has no video (owner 2026-11-25: „the one where I choose to create a
 *  video about a Konzept I can still do“): one NotebookLM explainer video of this concept alone, whatever its tier — his press,
 *  so it runs with his automatic switch off too. A spinner while the press is out (`busy`: a second does nothing). Shares
 *  `video:<conceptId>` with the ConceptVideoChip that replaces it. */
export function ConceptMakeVideoChip({ conceptId, busy = false, onMake, language }: {
  conceptId: string;
  busy?: boolean;
  onMake: (conceptId: string) => void;
  language: string;
}) {
  const de = language !== "english"; // German unless the account is English
  return (
    <Tip label={de ? "Ein NotebookLM-Erklärvideo nur zu diesem Konzept" : "A NotebookLM explainer video of this concept alone"} describe>
      <button
        type="button"
        data-tap={`video:${conceptId}`}
        onClick={() => { if (!busy) onMake(conceptId); }}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        className={busy ? `${CHIP_LINK} !cursor-default` : `${CHIP_LINK} cursor-pointer`}
      >
        {busy && <Spin />}
        {de ? "Video erstellen" : "Create video"}
      </button>
    </Tip>
  );
}
