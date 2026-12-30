"use client";

/**
 * The Abendkapitel card (docs/daily-reading.md §7) — the one user-facing
 * surface of the nightly reading recommendation. Owner-only (the
 * `dailyReading` admin grant gates the data ever reaching the page), and
 * ENGLISH on purpose: the library is English books and the owner reads
 * English, a deliberate divergence from the app's German UI (2026-08-12).
 *
 * Before 20:00 the card is a TEASER — the server passes no title, no author,
 * no rationale, so tonight's pick cannot be read out of the page source
 * either. At revealAt the card refreshes itself once (router.refresh()) and
 * the server then sends the full payload.
 *
 * FOUR RENDERED STATES over three statuses: `ready` is the teaser and then the
 * reveal, a `skipped` evening had no assessments to choose from, and an
 * `error` evening is a run that fell over. The last two used to be identical
 * to each other AND to "no card at all" — which hid the one failure worth
 * seeing, and made a late study day look like a broken feature.
 *
 * THE QUIET CARDS SPEAK ABOUT THE RUN, NOT ABOUT THE DAY. "No assessments
 * today" is a claim about the whole day made at 19:00 — and the owner studying
 * at 21:00 falsifies it while the page sits open saying it. Both quiet states
 * therefore name the moment the run looked (`runAt`) and say what happens next,
 * and the `skipped` card re-reads the server after the 22:30 late run so it can
 * actually become a chapter.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpenIcon, CheckIcon, ArrowDownTrayIcon, LockClosedIcon, MoonIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { fadeRise, springTactile } from "@/lib/ui/motion";

/** The zone `revealAt` was computed in. MUST equal TIMEZONE in
 *  src/lib/reading/daily-reading.ts — this is a client component and cannot import that
 *  module (it pulls in prisma), so the constant is duplicated here and the two
 *  are pinned equal by `npm run test:reading`. Same arrangement as
 *  SUBSCRIPTION_MODELS in gemini-models.ts. */
const READING_TIMEZONE = "Europe/Berlin";

/** How long after the 20:00 reveal the late run has finished. Cloud Scheduler
 *  fires the `late` phase at 22:30 (2½ h after reveal); the extra half hour is
 *  room for its two subscription calls. A `skipped` card refreshes then — that
 *  run is the one thing that can still turn it into a chapter. */
const LATE_RECHECK_AFTER_REVEAL_MS = 3 * 60 * 60 * 1000;

export interface DailyReadingCardData {
  id: string;
  /** How tonight's run ended. Everything below the teaser only applies to
   *  `ready`; the other two are the quiet states. */
  status: "ready" | "skipped" | "error";
  revealAt: string; // ISO
  /** When the run that wrote this row ended — ISO. The quiet cards are honest
   *  about being a snapshot of that moment, not a statement about the day. */
  runAt: string;
  /** Server-side verdict — the card never decides reveal itself, it only
   *  refreshes when the moment passes. */
  revealed: boolean;
  readAt: string | null;
  hasFile: boolean;
  /** Present only when revealed. */
  bookTitle?: string;
  author?: string;
  chapterTitle?: string;
  minutes?: number;
  rationale?: string;
  questions?: string[];
}

/** The card's frame, keyed by the evening's state: the 20:00 reveal (and a late
 *  run turning a quiet evening into a chapter) arrives by router.refresh() and
 *  cross-fades instead of swapping in one frame. Every branch renders this same
 *  component in the same place, so the presence survives the switch; the first
 *  render stays still. */
function CardFrame({ state, children }: { state: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={state} variants={fadeRise} initial="initial" animate="animate" exit="exit" lang="en" className="card-surface-elevated p-5">
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export default function DailyReadingCard({ reading }: { reading: DailyReadingCardData | null }) {
  const router = useRouter();
  const [markedRead, setMarkedRead] = useState(false);
  const [marking, setMarking] = useState(false);
  // A failed save says so on the button (it used to do nothing at all).
  const [markFailed, setMarkFailed] = useState(false);

  const revealMs = useMemo(() => (reading ? new Date(reading.revealAt).getTime() : 0), [reading]);

  // ONE refresh, at the one moment this card can gain something. Server
  // components re-render on refresh, so the new payload arrives without a
  // manual reload — but the moment is not the same for every state:
  //
  //   `ready`, sealed → 20:00. The teaser's full payload is waiting server-side.
  //   `skipped`       → after the 22:30 late run. It used to say "an empty
  //                     evening has no second payload waiting", which stopped
  //                     being true the day the late phase shipped: 22:30 re-runs
  //                     exactly the `skipped` evenings, so a page open since
  //                     dinner CAN grow a chapter — and silently did not.
  //   `error`         → never. The late phase leaves anything but `skipped`
  //                     alone, so there is genuinely nothing coming.
  //
  // The past-due case refreshes only for `ready`: a `skipped` card opened at
  // 23:30 is already looking at the late run's verdict, and refreshing into the
  // same row would loop.
  useEffect(() => {
    if (!reading) return;
    let at: number;
    if (reading.status === "ready") {
      if (reading.revealed) return;
      at = revealMs;
    } else if (reading.status === "skipped") {
      at = revealMs + LATE_RECHECK_AFTER_REVEAL_MS;
    } else {
      return;
    }
    const wait = at - Date.now();
    if (wait <= 0) {
      if (reading.status === "ready") router.refresh();
      return;
    }
    const t = setTimeout(() => router.refresh(), wait + 1_000);
    return () => clearTimeout(t);
  }, [reading, revealMs, router]);

  if (!reading) return null;

  // ── The quiet evenings: no chapter, but say WHY ──
  // Same frame, same spacing, same muted body as the teaser — this is a state
  // of the evening, not an alert. No detail from `error` is printed: the card
  // reports that the run failed, the logs say how. (It would also be the wrong
  // language — SubscriptionOnlyError speaks German to the German UI, and this
  // card is deliberately English.)
  if (reading.status !== "ready") {
    const failed = reading.status === "error";
    // Same zone pin as the unlock time below, for the same reason: this string
    // is rendered once on the server (Cloud Run, UTC) and once in the browser.
    const ranAt = new Date(reading.runAt).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: READING_TIMEZONE,
    });
    return (
      <CardFrame state={reading.status}>
        <div className="w-[34px] h-[34px] rounded-[10px] bg-paper-2 flex items-center justify-center">
          {failed ? (
            <ExclamationTriangleIcon className="w-[18px] h-[18px] text-ink-600" strokeWidth={1.6} />
          ) : (
            <MoonIcon className="w-[18px] h-[18px] text-ink-600" strokeWidth={1.6} />
          )}
        </div>
        <div className="caps-label mt-3">Evening chapter</div>
        <div className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900 mt-1">
          {/* Both headlines name the run, not the night: "No chapter tonight"
              was a verdict on a day that was still going on. */}
          {failed ? "Tonight's pick did not happen." : `Nothing to pick from at ${ranAt}.`}
        </div>
        <p className="text-[13px] leading-relaxed text-ink-600 mt-1">
          {failed
            ? `The ${ranAt} run fell over before it could choose a chapter. The library is unchanged and tomorrow's evening is unaffected.`
            : `Nothing had been assessed when the run looked at ${ranAt}, and a chapter picked out of nothing is worse than none. That is a snapshot, not a verdict on the day — a second run at 22:30 looks again, and this card refreshes itself then.`}
        </p>
      </CardFrame>
    );
  }

  const isRead = markedRead || !!reading.readAt;

  const markRead = async () => {
    if (marking || isRead) return;
    setMarking(true);
    setMarkFailed(false);
    try {
      const res = await fetch(`/api/library/reading/${reading.id}`, { method: "PATCH" });
      if (res.ok) setMarkedRead(true);
      else setMarkFailed(true);
    } catch {
      setMarkFailed(true);
    } finally {
      setMarking(false);
    }
  };

  // ── Teaser: chosen, not yet revealed ──
  if (!reading.revealed) {
    // PIN THE ZONE. revealAt is computed in Europe/Berlin (src/lib/reading/daily-reading.ts),
    // so formatting it in the HOST zone made the server (Cloud Run, UTC) render
    // "18:00" into the HTML while the browser rendered "20:00" — a React
    // hydration mismatch, and for one frame a time that was simply wrong.
    const unlock = new Date(revealMs).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: READING_TIMEZONE,
    });
    return (
      <CardFrame state="teaser">
        <div className="w-[34px] h-[34px] rounded-[10px] bg-paper-2 flex items-center justify-center">
          <LockClosedIcon className="w-[18px] h-[18px] text-ink-600" strokeWidth={1.6} />
        </div>
        <div className="caps-label mt-3">Evening chapter</div>
        <div className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900 mt-1">
          Tonight&apos;s chapter is chosen.
        </div>
        <p className="text-[13px] leading-relaxed text-ink-600 mt-1">
          Picked from today&apos;s assessments. Unlocks at {unlock}.
        </p>
      </CardFrame>
    );
  }

  // ── Revealed ──
  return (
    <CardFrame state="revealed">
      <div className="w-[34px] h-[34px] rounded-[10px] bg-paper-2 flex items-center justify-center">
        <BookOpenIcon className="w-[18px] h-[18px] text-ink-600" strokeWidth={1.6} />
      </div>
      <div className="caps-label mt-3">Evening chapter</div>
      <div className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900 mt-1">
        {reading.chapterTitle}
      </div>
      <div className="text-[13px] text-ink-600 mt-0.5">
        {reading.author} — {reading.bookTitle}
        {reading.minutes ? ` · ~${reading.minutes} min` : ""}
      </div>

      {reading.rationale && (
        <p className="text-[13px] leading-relaxed text-ink-600 mt-3">{reading.rationale}</p>
      )}

      {!!reading.questions?.length && (
        <ol className="mt-3 space-y-1.5 list-decimal list-inside">
          {reading.questions.map((q, i) => (
            <li key={i} className="text-[13px] leading-relaxed text-ink-600">{q}</li>
          ))}
        </ol>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {reading.hasFile && (
          <a
            href={`/api/library/reading/${reading.id}`}
            className="btn-ink btn-sm w-full"
          >
            <ArrowDownTrayIcon className="w-[15px] h-[15px]" strokeWidth={2} />
            {/* Not "EPUB": a PDF-born book's chapter downloads as its own pages
                (the route picks the type from the stored file). */}
            Download chapter
          </a>
        )}
        <button
          onClick={markRead}
          disabled={isRead || marking}
          aria-busy={marking || undefined}
          className={`btn-sm w-full border border-(--line) font-semibold transition-colors ${
            isRead ? "text-ink-600 cursor-default bg-paper-2" : marking ? "text-ink-900 cursor-wait" : "text-ink-900 hover:bg-paper-2 cursor-pointer"
          }`}
        >
          {/* The check pops (and turns to the pass tone) the moment the
              chapter is marked — the one reward this card hands out. A card
              that loads already read stays still. */}
          <motion.span
            key={isRead ? "read" : "unread"}
            initial={markedRead ? { scale: 0.5 } : false}
            animate={{ scale: 1 }}
            transition={springTactile}
            className="inline-flex"
          >
            <CheckIcon className={`w-[15px] h-[15px] ${isRead ? "text-(--grade-pass-accent)" : ""}`} strokeWidth={2} />
          </motion.span>
          {isRead ? "Read" : markFailed ? "Not saved — tap to try again" : "Mark as read"}
        </button>
      </div>
    </CardFrame>
  );
}
