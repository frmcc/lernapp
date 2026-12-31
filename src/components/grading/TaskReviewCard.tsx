"use client";
// TaskReviewCard: one read-only card of the ladder's assessment (question, answer, mastery, write-up, „Nachziehen“). Also exports masteryTone.

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowPathIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import ChemText from "@/components/chem/ChemText";
import { FeedbackBody } from "@/components/grading/FeedbackBody";
import { AutoGrowTextarea } from "@/components/ui/AutoGrowTextarea";
import { HelpTip } from "@/components/ui/HelpTip";
import { Tip } from "@/components/ui/Tooltip";
import { goodAnswerBullets, RETRIEVAL_MASTERY_MAX, type PerTaskAssessment } from "@/lib/grading/feedback-parse";
import { fmtPercent } from "@/lib/ui/format";
import { accordion, riseChild, staggerContainer } from "@/lib/ui/motion";

/** Mastery % → grade tone (sage pass / grade-mid / clay fail — never the accent). */
export function masteryTone(pct: number | null): string {
  if (pct === null) return "bg-paper-2 text-ink-400";
  if (pct >= 80) return "bg-(--grade-pass-wash) text-(--grade-pass-text)";
  if (pct >= 50) return "bg-paper-2 text-(--grade-mid)";
  return "bg-(--grade-fail-wash) text-(--grade-fail-text)";
}

/**
 * One read-only task card in the task-by-task assessment: the question, the
 * student's submitted answer (typed or scribbled, read-only) when available,
 * the mastery badge and an expandable per-task write-up (born as v1's result card; its
 * Tutor and third-party tutor buttons left with v1 on 2026-11-29).
 */
export function TaskReviewCard({
  number, label, questionText, assessment, typedAnswer, sketch, sketchDropped, language, defaultOpen, hideRetrieve,
}: {
  number: number;
  label: string;
  questionText?: string;
  assessment: PerTaskAssessment | null;
  /** undefined = answers unavailable (history); "" = answered-but-empty is treated as not answered. */
  typedAnswer?: string;
  sketch?: string;
  /** Revisit: a sketch existed but was too large for the snapshot — say so
   *  instead of rendering the task as unanswered. */
  sketchDropped?: boolean;
  language: string;
  /** Start with the assessment body expanded (the weakest tasks on the result
   *  screen). Initial-render only — pair with a key change to re-derive. */
  defaultOpen?: boolean;
  /** Never offer „Nachziehen“ (CTA and box): Konzept-Lernen's deep results,
   *  whose re-retrieval is the graded RETRY item. */
  hideRetrieve?: boolean;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const de = language === "german";
  const pct = assessment?.mastery ?? null;
  // ── Nachziehen ────────────────────────────────────────────────────────────
  // Re-retrieve a task you just missed, in the moment you are looking at the
  // gap — instead of waiting 3, 7 or 21 days for the ladder to come back to it.
  // Everything here is device-local and throwaway: no request, no ReviewLog, no
  // level, no ladderDueDate, no change to the grade that was just recorded.
  // Not memoised on purpose: a per-task block is a few hundred characters, so
  // re-deriving it on every render is cheap. The build does not run the React
  // Compiler (next.config.ts sets no `reactCompiler`) — only its lint rules
  // run, and react-hooks/preserve-manual-memoization flags a hand-written
  // useMemo over `assessment?.body` (it infers `assessment` as the dependency).
  const goodAnswer = assessment?.body ? goodAnswerBullets(assessment.body) : [];
  const canRetrieve = !hideRetrieve && pct !== null && pct < RETRIEVAL_MASTERY_MAX && goodAnswer.length > 0;
  const [retrieveOpen, setRetrieveOpen] = useState(false);
  const [retrieveText, setRetrieveText] = useState("");
  const [retrieveShown, setRetrieveShown] = useState(false);
  const [retrieveTicks, setRetrieveTicks] = useState<Set<number>>(new Set());
  // `hideRetrieve` also shuts a box already open, so the prop alone decides.
  const retrieveActive = retrieveOpen && !hideRetrieve;
  // While the box is open and nothing has been written yet, the examiner's
  // write-up is not just collapsed but GONE — a disclosure triangle right next
  // to a blank retrieval box is an invitation to peek.
  const assessmentHidden = retrieveActive && !retrieveShown;
  const showAnswer = typedAnswer !== undefined || sketch !== undefined || !!sketchDropped;
  const answered = (typedAnswer && typedAnswer.trim()) || !!sketch;
  return (
    <div className="card-surface-elevated p-6 md:p-8">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-xl italic leading-none text-ink-300">{String(number).padStart(2, "0")}</span>
          <h3 className="caps-label !text-ink-600 truncate">{label}</h3>
        </div>
        {pct !== null && (
          <span className={`tnum text-[11px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap shrink-0 ${masteryTone(pct)}`}>
            {fmtPercent(pct, language)}
          </span>
        )}
      </div>

      {questionText && (
        <div className="text-[15px] text-ink-900 whitespace-pre-wrap leading-[1.65] mb-5"><ChemText text={questionText} /></div>
      )}

      {showAnswer && (
        <div className="border-t border-(--hairline) pt-5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="caps-label">{de ? "Deine Antwort" : "Your answer"}</span>
          </div>
          {sketch ? (
            // bg-[#fffefb] matches the paper-1 fill ScribbleCanvas bakes into the PNG
            // (always the light paper, even in ink theme) — a bg-white mat would show
            // as a brighter halo around the drawing while it loads.
            // eslint-disable-next-line @next/next/no-img-element -- client-only data-URL of the user's own drawing
            <img src={sketch} alt={de ? "Gescribbelte Antwort" : "Scribbled answer"} className="max-w-full rounded-xl border border-(--hairline-card) bg-[#fffefb]" />
          ) : answered ? (
            <>
              <p className="text-[15px] text-ink-900 whitespace-pre-wrap leading-[1.6]">{typedAnswer}</p>
              {sketchDropped && (
                <p className="text-sm text-ink-400 italic mt-2">{de ? "Zusätzliche Skizze war zu groß zum Speichern — nicht mehr verfügbar." : "An additional sketch was too large to keep — no longer available."}</p>
              )}
            </>
          ) : sketchDropped ? (
            <p className="text-sm text-ink-400 italic">{de ? "Skizze war zu groß zum Speichern — nicht mehr verfügbar." : "Sketch was too large to keep — no longer available."}</p>
          ) : (
            <p className="text-sm text-ink-400 italic">{de ? "Nicht beantwortet." : "Not answered."}</p>
          )}
        </div>
      )}

      {/* Trigger and panel share one presence: the panel opens on the accordion
          as the trigger closes, and its answer box takes focus — the clicked
          button unmounting used to drop focus to <body>. -mx-1/px-1 give the
          clip room for the textarea's focus ring. */}
      <AnimatePresence initial={false}>
      {canRetrieve && !retrieveOpen && (
        <motion.div key="retrieve-cta" variants={accordion} initial="initial" animate="animate" exit="exit" className="-mx-1 px-1" style={{ overflow: "hidden" }}>
        <div className="border-t border-(--hairline) mt-5 pt-4">
          <Tip describe label={de
            ? "Aufgabe jetzt noch einmal aus dem Kopf beantworten — nur Übung, ändert nichts"
            : "Answer this task again from memory — practice only, changes nothing"}>
          <button
            type="button"
            onClick={() => { setOpen(false); setRetrieveOpen(true); }}
            className="tap-target flex items-center gap-1.5 caps-label !text-(--accent-text-strong) cursor-pointer"
          >
            <ArrowPathIcon className="w-3.5 h-3.5" strokeWidth={2} />
            {de ? "Nachziehen" : "Retry from memory"}
          </button>
          </Tip>
        </div>
        </motion.div>
      )}

      {retrieveActive && (
        <motion.div key="retrieve" variants={accordion} initial="initial" animate="animate" exit="exit" className="-mx-1 px-1" style={{ overflow: "hidden" }}>
        <div className="border-t border-(--hairline) mt-5 pt-4">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="flex items-center gap-1.5">
              <span className="caps-label !text-(--accent-text-strong)">{de ? "Nachziehen" : "Retry from memory"}</span>
              <HelpTip about={de ? "Nachziehen" : "Retry from memory"} language={de ? "german" : "english"}>
                {de
                  ? "Nur für dich: Nichts wird gespeichert oder bewertet. Deine Note, dein Level und dein Wiederholungstermin bleiben genau so, wie sie sind."
                  : "Just for you: nothing is saved or graded. Your score, your level and your review date stay exactly as they are."}
              </HelpTip>
            </span>
            <button
              type="button"
              onClick={() => { setRetrieveOpen(false); setRetrieveShown(false); setRetrieveText(""); setRetrieveTicks(new Set()); }}
              className="tap-target text-[11.5px] font-semibold text-ink-400 hover:text-ink-900 transition-colors cursor-pointer"
            >
              {de ? "Schließen" : "Close"}
            </button>
          </div>
          {/* Said plainly, because the screen it sits on IS a verdict screen:
              this is practice AFTER the verdict, not a second attempt at it. */}
          <p className="text-[11.5px] leading-relaxed text-ink-400 mb-3">{de ? "Nur zum Üben, ohne Bewertung." : "Just practice, not graded."}</p>
          {!retrieveShown ? (
            <>
              <AutoGrowTextarea
                autoFocus
                value={retrieveText}
                onChange={(e) => setRetrieveText(e.currentTarget.value)}
                aria-label={`${label} — ${de ? "Aus dem Kopf beantworten" : "Answer from memory"}`}
                placeholder={de ? "Aus dem Kopf, in eigenen Worten…" : "From memory, in your own words…"}
                className="input-inset w-full px-4 py-3 text-base sm:text-sm leading-[1.6] resize-none overflow-hidden min-h-[88px]"
              />
              <button
                type="button"
                disabled={!retrieveText.trim()}
                onClick={() => setRetrieveShown(true)}
                className="mt-3 h-9 px-4 rounded-full bg-(--accent-wash) text-(--accent-text-strong) text-[12px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {de ? "Abgleichen" : "Compare"}
              </button>
              {!retrieveText.trim() && (
                <p className="text-[11.5px] text-ink-400 mt-2">
                  {de
                    ? "Erst schreiben, dann vergleichen — die Bewertung des Prüfers ist so lange ausgeblendet."
                    : "Write first, then compare — the examiner's assessment stays hidden until you do."}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-[15px] text-ink-900 whitespace-pre-wrap leading-[1.6] mb-4">{retrieveText}</p>
              <span className="caps-label">{de ? "Was eine gute Antwort zeigen müsste" : "What a good answer would need to demonstrate"}</span>
              <p className="text-[11.5px] text-ink-400 mt-1 mb-2.5">
                {de ? "Hak ab, was du selbst geschrieben hast." : "Tick off what you actually wrote."}
              </p>
              {/* The points arrive one after another — the compare is the
                  payoff of the retrieval, not a block that snaps in. */}
              <motion.div variants={staggerContainer} initial="initial" animate="animate" className="flex flex-col gap-2">
                {goodAnswer.map((point, i) => (
                  <motion.label key={i} variants={riseChild} className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={retrieveTicks.has(i)}
                      onChange={() => setRetrieveTicks((prev) => {
                        const next = new Set(prev);
                        if (next.has(i)) next.delete(i); else next.add(i);
                        return next;
                      })}
                      className="mt-[3px] w-3.5 h-3.5 shrink-0 cursor-pointer"
                    />
                    <span className={`text-[13.5px] leading-[1.55] transition-colors ${retrieveTicks.has(i) ? "text-ink-900" : "text-ink-600"}`}>
                      <ChemText inline text={point} />
                    </span>
                  </motion.label>
                ))}
              </motion.div>
              <p className="text-[11.5px] text-ink-400 mt-3">
                {de
                  ? `${retrieveTicks.size} von ${goodAnswer.length} selbst getroffen — deine eigene Einschätzung, sie wird nirgends gespeichert.`
                  : `${retrieveTicks.size} of ${goodAnswer.length} produced yourself — your own call, and it is stored nowhere.`}
              </p>
            </>
          )}
        </div>
        </motion.div>
      )}
      </AnimatePresence>

      {assessment?.body && !assessmentHidden && (
        <div className={showAnswer || questionText ? "border-t border-(--hairline) mt-5 pt-4" : ""}>
          {/* Without an answer row (old snapshots) the tutor controls dock here
              instead — exactly one placement per card. */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className="flex items-center gap-1.5 caps-label !text-(--accent-text-strong) cursor-pointer"
            >
              <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} strokeWidth={2} />
              {de ? "Bewertung dieser Aufgabe" : "Assessment of this task"}
            </button>
          </div>
          <AnimatePresence initial={false}>
            {open && (
              <motion.div key="body" variants={accordion} initial="initial" animate="animate" exit="exit" className="overflow-hidden">
                <div className="pt-3">
                  <FeedbackBody text={assessment.body} size="sm" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
