"use client";
// StatsManage: the Statistik tab's filter — a quiet notice while one is active (StatsFilterNotice) and the collapsible
// "Statistik verwalten" card (StatsManage) to start the numbers afresh or leave a module out. The parent persists.

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AdjustmentsHorizontalIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { accordion, riseChild } from "@/lib/ui/motion";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";
import type { StatsAction, StatsFilterView, StatsModuleCount } from "@/lib/reviews/stats-contract";

/** The id the notice scrolls to. */
export const STATS_MANAGE_ID = "stats-manage";

/** Set by a successful write, taken by the next render of whichever card is mounted by then (see `send` in StatsManage). */
let focusToggleNext = false;

const day = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
const moment = (iso: string, locale: string) => new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

function reviewsLabel(n: number, de: boolean, afterReset: boolean): string {
  if (n === 0) return afterReset ? (de ? "seit dem Zurücksetzen keine Wiederholung" : "none since the reset") : (de ? "noch keine Wiederholung" : "no reviews yet");
  return de ? `${n} ${n === 1 ? "Wiederholung" : "Wiederholungen"}` : `${n} ${n === 1 ? "review" : "reviews"}`;
}

/**
 * One line above the numbers while the filter is active: they are not the whole history, and here is the way back.
 * Honest numbers — a reset point or a hidden module must never go unseen.
 */
export function StatsFilterNotice({ language, locale, filter, onManage }: {
  language: string;
  locale: string;
  filter: StatsFilterView;
  onManage: () => void;
}) {
  const de = language === "german";
  const n = filter.hidden.length;
  const parts: string[] = [];
  if (filter.since) parts.push(de ? `Neu gezählt seit ${day(filter.since, locale)}` : `Counting since ${day(filter.since, locale)}`);
  if (n > 0) parts.push(de ? `${n} ${n === 1 ? "Modul" : "Module"} ausgeblendet` : `${n} ${n === 1 ? "module" : "modules"} hidden`);
  return (
    <motion.div
      variants={riseChild}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-(--accent-border-soft) bg-(--accent-wash-soft) px-4 py-2.5 text-[13px] text-(--accent-text-strong)"
    >
      <span className="inline-flex items-center gap-2" style={{ fontWeight: 550 }}>
        <AdjustmentsHorizontalIcon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
        {parts.join(" · ")}
      </span>
      <button type="button" onClick={onManage} className="tap-target underline underline-offset-2 cursor-pointer" style={{ fontWeight: 600 }}>
        {de ? "Verwalten" : "Manage"}
      </button>
    </motion.div>
  );
}

/**
 * The filter's controls. Nothing here deletes anything: a reset starts the counting afresh and a hidden module leaves the
 * charts, both undone with one tap — the reviews, levels, dates and feedback stay exactly as they are.
 */
export function StatsManage({ language, locale, filter, modules, lectureModules, open, onToggle, busy, error, onSend }: {
  language: string;
  locale: string;
  filter: StatsFilterView;
  /** The modules that count, with their reviews (the server's list). */
  modules: StatsModuleCount[];
  /** Modules that have lectures; the ones without a review yet are listed too, so they can be hidden. */
  lectureModules: string[];
  open: boolean;
  onToggle: () => void;
  busy: boolean;
  error: string | null;
  onSend: (act: StatsAction) => Promise<boolean>;
}) {
  const de = language === "german";
  // Two presses, like every destructive-looking control (IS-17) — a reset is undone with one tap, but it moves the numbers.
  const [resetArmed, setResetArmed] = useState(false);
  // The tapped row or button may be gone after a write — even this whole card, when the page swaps with its empty state — so
  // focus returns to the card's own toggle once the result has rendered: never to the page body, and without scrolling.
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focusToggleNext) return;
    focusToggleNext = false;
    toggleRef.current?.focus({ preventScroll: true });
  });
  const send = async (act: StatsAction) => {
    if (await onSend(act)) focusToggleNext = true;
  };
  useEffect(() => {
    if (!resetArmed) return;
    const timeoutId = window.setTimeout(() => setResetArmed(false), ARM_CONFIRM_MS);
    return () => window.clearTimeout(timeoutId);
  }, [resetArmed]);

  const counted = useMemo(() => {
    const known = new Set(modules.map((m) => m.name));
    const bare = lectureModules.filter((name) => !known.has(name)).sort((a, b) => a.localeCompare(b));
    return [...modules, ...bare.map((name) => ({ name, reviews: 0 }))];
  }, [modules, lectureModules]);

  const onReset = async () => {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    setResetArmed(false);
    await send({ action: "reset" });
  };
  const active = filter.since !== null || filter.hidden.length > 0;

  return (
    <motion.div variants={riseChild} id={STATS_MANAGE_ID} className="card-surface p-5 md:px-6 md:py-5.5">
      <h4>
        <button
          ref={toggleRef}
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={open ? `${STATS_MANAGE_ID}-body` : undefined}
          className="tap-target w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <AdjustmentsHorizontalIcon className="w-4 h-4 text-ink-400" strokeWidth={1.7} />
            <span className="text-sm text-ink-900" style={{ fontWeight: 650 }}>{de ? "Statistik verwalten" : "Manage statistics"}</span>
          </span>
          <span className="flex items-center gap-2 text-xs text-ink-400">
            {active && <span className="pill pill-outline">{de ? "Gefiltert" : "Filtered"}</span>}
            <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} strokeWidth={1.8} />
          </span>
        </button>
      </h4>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={`${STATS_MANAGE_ID}-body`}
            key="body"
            variants={accordion}
            initial="initial"
            animate="animate"
            exit="exit"
            style={{ overflow: "hidden" }}
          >
            {/* ── Start afresh ── */}
            <section className="pt-5 mt-4 border-t border-(--hairline-card)">
              <div className="flex items-center gap-1.5">
                <h5 className="caps-label">{de ? "Neu anfangen" : "Start afresh"}</h5>
                <HelpTip about={de ? "Neu anfangen" : "Start afresh"} language={language}>
                  {de
                    ? "Zählt Streak, Aktivität, Quoten und die Gesamtzahl ab jetzt neu. Dein Lernplan, deine Level und alle Rückmeldungen bleiben, wie sie sind."
                    : "Counts the streak, activity, pass rates and the total from now on. Your study plan, levels and all feedback stay as they are."}
                </HelpTip>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onReset()}
                  // an in-card action: the family's sm, armed or not (SY4)
                  className={resetArmed
                    ? "btn-sm border border-(--grade-fail-border) bg-(--grade-fail-wash) text-(--grade-fail-text) font-semibold cursor-pointer disabled:opacity-50"
                    : "btn-secondary btn-sm cursor-pointer disabled:opacity-50"}
                >
                  {resetArmed ? (de ? "Wirklich zurücksetzen?" : "Really reset?") : (de ? "Statistik zurücksetzen" : "Reset statistics")}
                </button>
                {filter.since && (
                  <>
                    <span className="text-xs text-ink-400">
                      {de ? "Zurückgesetzt am" : "Reset on"} {moment(filter.since, locale)}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void send({ action: "restore_history" })}
                      className="btn-link tap-target text-[13px] cursor-pointer disabled:opacity-50"
                    >
                      {de ? "Verlauf wiederherstellen" : "Restore history"}
                    </button>
                  </>
                )}
              </div>
            </section>

            {/* ── Modules ── */}
            <section className="pt-5 mt-5 border-t border-(--hairline-card)">
              <div className="flex items-center gap-1.5">
                <h5 className="caps-label">{de ? "Module" : "Modules"}</h5>
                <HelpTip about={de ? "Module" : "Modules"} language={language}>
                  {de
                    ? "Ein ausgeblendetes Modul fehlt in Aktivität, Quoten, Pensum und Level. Seine Wiederholungen bleiben gespeichert, du kannst es jederzeit wieder einblenden."
                    : "A hidden module is left out of activity, pass rates, load and levels. Its reviews stay stored; you can show it again any time."}
                </HelpTip>
              </div>
              {counted.length === 0 ? (
                <p className="text-[13px] text-ink-400 mt-3.5">{de ? "Keine Module in der Statistik." : "No modules in the statistics."}</p>
              ) : (
                <ul className="mt-2 flex flex-col divide-y divide-(--hairline-card)">
                  {counted.map((m) => (
                    <li key={m.name} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block text-[13px] text-ink-900 truncate" style={{ fontWeight: 550 }}>{m.name}</span>
                        <span className="block text-[11px] text-ink-400 tabular-nums">{reviewsLabel(m.reviews, de, filter.since !== null)}</span>
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void send({ action: "hide", module: m.name })}
                        aria-label={de ? `${m.name} ausblenden` : `Hide ${m.name}`}
                        className="chip tap-target shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {de ? "Ausblenden" : "Hide"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {filter.hidden.length > 0 && (
                <>
                  <h5 className="caps-label mt-5 mb-1">{de ? "Ausgeblendet" : "Hidden"}</h5>
                  <ul className="flex flex-col divide-y divide-(--hairline-card)">
                    {filter.hidden.map((m) => (
                      <li key={m.name} className="flex items-center justify-between gap-3 py-2.5">
                        <span className="min-w-0">
                          <span className="block text-[13px] text-ink-600 truncate" style={{ fontWeight: 550 }}>{m.name}</span>
                          <span className="block text-[11px] text-ink-400 tabular-nums">{reviewsLabel(m.reviews, de, filter.since !== null)}</span>
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void send({ action: "show", module: m.name })}
                          aria-label={de ? `${m.name} wieder einblenden` : `Show again: ${m.name}`}
                          className="chip tap-target shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {de ? "Wieder einblenden" : "Show again"}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            {error && (
              <p role="alert" className="text-xs text-(--grade-fail-text) mt-4">{error}</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
