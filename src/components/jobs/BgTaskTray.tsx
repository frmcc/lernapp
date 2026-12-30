"use client";
// BgTaskTray: the bottom-right background-task tray — a pill that expands to one row per task; a row jumps to where its task lives.

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AcademicCapIcon, ArrowPathIcon, CheckIcon, ChevronDownIcon, ExclamationTriangleIcon, QueueListIcon, StopIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import type { BgTask } from "@/lib/jobs/bg-tasks";
import { springSoft } from "@/lib/ui/motion";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";

/** Corner tray (bottom-right): collapses to a quiet pill after a few seconds;
 *  expanding shows one row per background task. Clicking a row JUMPS to where
 *  the task lives (upload screen, desk, library); the list icon opens
 *  the task queue. */
export function BgTaskTray({
  tasks, open, language,
  onToggle, onEntryClick, onDismiss, onStop, onQueue, onHoverChange,
}: {
  tasks: BgTask[];
  open: boolean;
  language: string;
  onToggle: () => void;
  onEntryClick: (task: BgTask) => void;
  onDismiss: (id: string) => void;
  /** Stop a RUNNING task's job (POST /api/jobs/cancel) — every account. */
  onStop: (task: BgTask) => void;
  /** Open the task queue (every account). */
  onQueue: () => void;
  onHoverChange: (hovering: boolean) => void;
}) {
  const de = language === "german";
  // Two-press confirm, the house pattern for a destructive control: a stopped
  // run persists NOTHING (the pipeline's cancellation contract), so an
  // accidental tap 25 minutes into a generation would throw the whole run away.
  const [stopArmedId, setStopArmedId] = useState<string | null>(null);
  useEffect(() => {
    if (!stopArmedId) return;
    const timeoutId = window.setTimeout(() => setStopArmedId(null), ARM_CONFIRM_MS);
    return () => window.clearTimeout(timeoutId);
  }, [stopArmedId]);
  // Toasts ride above the tray instead of landing on it (src/components/ui/Toast.tsx
  // reads --bg-tray-h): publish its live height, pill or open list, plus the
  // toast stack's own 10px gap. React 19 runs the returned cleanup on unmount.
  const publishTrayHeight = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty("--bg-tray-h", `${el.offsetHeight + 10}px`));
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--bg-tray-h");
    };
  }, []);
  const visible = tasks.filter((t) => !t.dismissed);
  if (visible.length === 0) return null;
  const running = visible.filter((t) => t.status === "running").length;
  const errors = visible.filter((t) => t.status === "error").length;
  const pending = visible.filter((t) => t.reviewPending && t.status === "done").length;

  return (
    <div
      ref={publishTrayHeight}
      // + --concept-bar-h: above Konzept-Lernen's floating "Bewerten" bar, which publishes it
      // (src/components/concepts/ConceptGradeBar.tsx); absent, the offset is exactly the lane.
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom)+var(--concept-bar-h,0px))] md:bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+var(--concept-bar-h,0px))] right-[max(1rem,env(safe-area-inset-right))] z-[90] print:hidden zen:hidden flex flex-col items-end"
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      // Touch devices never hover: every tap inside the tray restarts the
      // auto-collapse countdown so it can't fold up under the user's finger.
      onTouchStart={() => onHoverChange(false)}
    >
      {/* Plain conditional swap — no AnimatePresence mode="wait" here: the tray
          re-renders on every progress patch, which interrupts exit animations
          and would leave the swap stuck on the old child forever. */}
      {!open ? (
          /* Collapsed pill — the quiet default. */
          <motion.button
            key="pill"
            type="button"
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={springSoft}
            onClick={onToggle}
            aria-label={de ? "Hintergrund-Aufgaben anzeigen" : "Show background tasks"}
            // Opaque below md (iOS: a fixed box painting a backdrop-filter drifts
            // during scroll); the blurred glass pill is restored at md+ where the
            // defect doesn't apply.
            className={`flex items-center gap-2 h-9 pl-3 pr-3.5 rounded-full bg-paper-1 md:bg-paper-1/95 md:backdrop-blur border shadow-(--shadow-e3) cursor-pointer ${errors ? "border-(--grade-fail-border)" : pending > 0 && running === 0 ? "border-(--accent-border)" : "border-(--hairline-card)"}`}
          >
            {running > 0 ? (
              <ArrowPathIcon className="w-3.5 h-3.5 text-(--accent-text-strong) animate-spin" strokeWidth={2} />
            ) : errors > 0 ? (
              <ExclamationTriangleIcon className="w-3.5 h-3.5 text-(--grade-fail-text)" strokeWidth={2} />
            ) : pending > 0 ? (
              <AcademicCapIcon className="w-3.5 h-3.5 text-(--accent-text-strong)" strokeWidth={2} />
            ) : (
              <CheckIcon className="w-3.5 h-3.5 text-(--grade-pass-accent)" strokeWidth={2.4} />
            )}
            <span className="text-[12px] font-semibold text-ink-900 tnum">
              {running > 0
                ? `${running} ${de ? (running === 1 ? "läuft" : "laufen") : "running"}`
                : errors > 0
                  ? `${errors} ${de ? (errors === 1 ? "Fehler" : "Fehler") : errors === 1 ? "error" : "errors"}`
                  : pending > 0
                    ? `${pending} ${de ? (pending === 1 ? "Bewertung" : "Bewertungen") : pending === 1 ? "assessment" : "assessments"}`
                    : de ? "Fertig" : "Done"}
            </span>
          </motion.button>
        ) : (
          <motion.div
            key="list"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={springSoft}
            className="flex flex-col gap-2 w-[min(20rem,calc(100vw-2rem))]"
          >
            <div className="flex items-center gap-2 px-1">
              <span className="caps-label !text-ink-400 flex-1">{de ? "Hintergrund" : "Background"}</span>
              {/* Ghost icons: the 44px touch floor (MT-12), ink-400 idle (AX-8)
                  and a press — these were bare 24px ink-300 glyphs. */}
              <Tip label={de ? "Aufgaben & Warteschlange" : "Tasks & queue"}>
                <button
                  type="button"
                  onClick={onQueue}
                  className="btn-ghost-icon w-6 h-6 !rounded-full flex items-center justify-center cursor-pointer"
                >
                  <QueueListIcon className="w-3.5 h-3.5" strokeWidth={1.8} />
                </button>
              </Tip>
              <Tip label={de ? "Einklappen" : "Collapse"}>
                <button
                  type="button"
                  onClick={onToggle}
                  className="btn-ghost-icon w-6 h-6 !rounded-full flex items-center justify-center cursor-pointer"
                >
                  <ChevronDownIcon className="w-3.5 h-3.5" strokeWidth={2} />
                </button>
              </Tip>
            </div>
            {/* No AnimatePresence around rows — progress patches re-render this
                list constantly, which strands exit animations (ghost rows). */}
            {visible.map((t) => {
                const running = t.status === "running";
                const failed = t.status === "error";
                // Finished grading nobody has opened yet: accent-washed and
                // ring-bordered so it reads as "there is something here for
                // you", clearly apart from both a running job and a plain
                // finished upload.
                const pendingReview = !!t.reviewPending && t.status === "done";
                return (
                  <motion.div
                    key={t.id}
                    // Position only: a row that changes size (running → done,
                    // the stop confirm, module lines) must not be scale-morphed
                    // — size-layout squashed its text for framer's default 450ms.
                    layout="position"
                    initial={{ opacity: 0, y: 14, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={springSoft}
                    role="button"
                    tabIndex={0}
                    onClick={() => onEntryClick(t)}
                    // Only the ROW itself — a focused nested button (the X)
                    // must keep its native Enter/Space activation.
                    onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); onEntryClick(t); } }}
                    className={`rounded-[14px] border shadow-(--shadow-e3) px-3.5 py-3 cursor-pointer transition-colors ${
                      failed
                        ? "bg-paper-1 hover:bg-paper-2 border-(--grade-fail-border)"
                        : pendingReview
                          ? "bg-(--accent-wash-softer) hover:bg-(--accent-wash-soft) border-(--accent-border)"
                          : "bg-paper-1 hover:bg-paper-2 border-(--hairline-card)"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {running ? (
                        <ArrowPathIcon className="w-4 h-4 shrink-0 text-(--accent-text-strong) animate-spin" strokeWidth={1.8} />
                      ) : failed ? (
                        <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-(--grade-fail-text)" strokeWidth={1.8} />
                      ) : pendingReview ? (
                        <AcademicCapIcon className="w-4 h-4 shrink-0 text-(--accent-text-strong)" strokeWidth={1.9} />
                      ) : (
                        <CheckIcon className="w-4 h-4 shrink-0 text-(--grade-pass-accent)" strokeWidth={2.2} />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="caps-label !text-ink-400 shrink-0">
                            {t.server === "notebooks"
                              ? "NotebookLM"
                              : t.kind === "upload"
                              ? "Upload"
                              : (de ? "Bewertung" : "Grading")}
                          </span>
                          <span className="text-[12.5px] font-semibold text-ink-900 truncate">{t.label}</span>
                        </div>
                        <div className={`text-[11.5px] truncate mt-0.5 ${failed ? "text-(--grade-fail-text)" : pendingReview ? "text-(--accent-text-strong) font-semibold" : "text-ink-600"}`}>
                          {failed
                            ? (t.error || (de ? "Fehlgeschlagen." : "Failed."))
                            : running
                              ? (t.message || (de ? "Läuft…" : "Working…"))
                              : pendingReview
                                ? (de ? "Bewertung bereit — antippen zum Durchgehen." : "Assessment ready — tap to review.")
                                : t.kind === "grade"
                                  ? (de ? "Fertig — antippen zum Ansehen." : "Done — tap to view.")
                                  : t.streamLost
                                    ? (de ? "Läuft auf dem Server weiter." : "Carries on on the server.")
                                    : (de ? "Fertig." : "Done.")}
                        </div>
                      </div>
                      {!running && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onDismiss(t.id); }}
                          aria-label={de ? "Eintrag entfernen" : "Dismiss"}
                          className="btn-ghost-icon shrink-0 w-6 h-6 !rounded-full flex items-center justify-center cursor-pointer"
                        >
                          <XMarkIcon className="w-3.5 h-3.5" strokeWidth={2.2} />
                        </button>
                      )}
                      {/* Stop — the run's only user-facing brake. Plain
                          conditional swap, no AnimatePresence: see the note on
                          the list above (progress patches strand exits). */}
                      {running && t.jobId && (
                        t.stopping ? (
                          <span className="shrink-0 text-[11px] font-semibold text-ink-400">{de ? "Stoppt…" : "Stopping…"}</span>
                        ) : (
                          /* One Tip + one button for both states, so arming
                             keeps keyboard focus on the same element. */
                          <Tip label={stopArmedId === t.id
                            ? (de ? "Nochmal tippen: Lauf stoppen" : "Tap again to stop this run")
                            : de
                              ? "Lauf stoppen — bricht am Ende des aktuellen Schritts ab. Verbrauchte Credits werden nicht erstattet."
                              : "Stop this run — aborts at the end of the current step. Credits already spent are not refunded."}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (stopArmedId === t.id) { setStopArmedId(null); onStop(t); } else setStopArmedId(t.id);
                              }}
                              aria-label={stopArmedId === t.id ? (de ? "Wirklich stoppen" : "Really stop") : (de ? "Lauf stoppen" : "Stop this run")}
                              className={stopArmedId === t.id
                                ? "shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-full bg-(--grade-fail-wash) text-(--grade-fail-text) text-[11px] font-semibold cursor-pointer"
                                : "btn-ghost-icon shrink-0 w-6 h-6 !rounded-full flex items-center justify-center hover:!text-(--grade-fail-text) cursor-pointer"}
                            >
                              <StopIcon className={stopArmedId === t.id ? "w-3 h-3" : "w-3.5 h-3.5"} strokeWidth={stopArmedId === t.id ? 2.2 : 2} />
                              {stopArmedId === t.id && (de ? "Stoppen?" : "Stop?")}
                            </button>
                          </Tip>
                        )
                      )}
                    </div>
                    {running && t.jobId && stopArmedId === t.id && !t.stopping && (
                      // Say the cost plainly — and TRUTHFULLY. This used to
                      // promise "nothing is saved, the work so far is gone",
                      // which was false twice over: the default upload path
                      // splits a lecture into one module per topic and keeps
                      // every topic that already finished (quiz-generator.ts
                      // reports that partial success on the job row), and no
                      // credit spent before the stop is ever refunded. Harmless
                      // while the control was admin-only; not in front of a
                      // billed account.
                      <p className="text-[11px] leading-snug text-(--grade-fail-text) mt-2">
                        {t.kind === "upload"
                          ? (de
                              ? "Der Lauf bricht am Ende des aktuellen Schritts ab. Bereits fertige Module bleiben erhalten; bereits verbrauchte Credits werden nicht erstattet."
                              : "The run aborts at the end of the current step. Modules that already finished are kept; credits already spent are not refunded.")
                          : t.batchId
                            // Konzept-Lernen (v2): the batch saves its grades mid-run (commit A).
                            ? (de
                                ? "Vor dem Speichern gestoppt: nichts wird bewertet, die Fragen bleiben fällig. Danach gestoppt: die Bewertungen bleiben, nur die nächsten Fragen fehlen und werden später erstellt. Verbrauchte Credits werden nicht erstattet."
                                : "Stopped before saving: nothing is graded and the questions stay due. Stopped after it: the grades stay, only the next questions are missing and are written later. Credits already spent are not refunded.")
                          : (de
                              ? "Der Lauf bricht am Ende des aktuellen Schritts ab. Diese Bewertung wird nicht gespeichert; bereits verbrauchte Credits werden nicht erstattet."
                              : "The run aborts at the end of the current step. This assessment is not saved; credits already spent are not refunded.")}
                      </p>
                    )}
                    {/* a row restored after a reload knows no steps: no bar */}
                    {running && !t.server && (
                      <div className="progress-track w-full h-[3px] overflow-hidden mt-2.5">
                        <motion.div
                          className="progress-fill w-full"
                          style={{ transformOrigin: "left" }}
                          // No regrow from empty on every tray expansion — that read as progress lost.
                          initial={false}
                          animate={{ scaleX: Math.min(1, t.totalSteps > 0 ? t.step / t.totalSteps : 0) }}
                          transition={springSoft}
                        />
                      </div>
                    )}
                  </motion.div>
                );
              })}
          </motion.div>
        )}
    </div>
  );
}
