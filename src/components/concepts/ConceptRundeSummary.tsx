"use client";
// ConceptRundeSummary: „Runde fertig“ (book §6.5) — minutes and first tries, the deep results graded inline (the two weakest open)
// while pending ones fill in, the answers left ungraded, „Zum Nachlesen“ (each quick answer that was no hit: its verdict word, the slide's
// sentence, its trust row — D6), „Richtig“ (the others' names), the next Runde; while quick answers are still graded, „Wird noch bewertet …“ instead ([owner, 2026-11-01], `waiting`).

import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useReducedMotion } from "framer-motion";
import { ArrowPathIcon, ArrowRightIcon } from "@heroicons/react/24/outline";
import { ConceptDeepResult } from "@/components/concepts/ConceptDeepResult";
import { ConceptSourceLine } from "@/components/concepts/ConceptSourceLine";
import { ConceptVerdictTrust } from "@/components/concepts/ConceptTrust";
import { moduleTag, verdictWordOf } from "@/lib/concepts/concept-labels";
import { recapOf, resultName, resultOpen, summaryResults, ungradedIdsOf, weakestResultIds } from "@/lib/concepts/runde-results";
import type { AttemptActions, TrustForm } from "@/lib/concepts/runde-state";
import type { AttemptView, RundeView } from "@/lib/concepts/study-views";
import { DUR, EASE_OUT_SOFT, FINISH_BEAT, riseChild, staggerContainer } from "@/lib/ui/motion";

type Summary = NonNullable<RundeView["summary"]>;
/** „12 Min · 7/9 beim ersten Versuch · 2 nachgelernt“, the minutes and first tries as given (`StatsLine` counts the second).
 *  [2026-12-30] With no first answer graded yet (`total` 0: only deep answers, all in work) no tries are named. */
const statsText = (min: string, first: string, s: Pick<Summary, "total" | "relearned">, de: boolean) => [
  de ? `${min} Min` : `${min} min`,
  s.total <= 0 ? null : de ? `${first}/${s.total} beim ersten Versuch` : `${first}/${s.total} right first time`,
  s.relearned > 0 ? (de ? `${s.relearned} nachgelernt` : `${s.relearned} relearned`) : null,
].filter(Boolean).join(" · ");
/** „{g} Tiefenfragen bewertet · {p} in Arbeit“ (Appendix A, byte for byte while the Runde has no integration item); with one,
 *  each part names its kinds (VIS15-1, its review): „1 Tiefenfrage bewertet · 1 Verknüpfungsfrage in Arbeit“, „1 Tiefenfrage und
 *  1 Verknüpfungsfrage in Arbeit“ (nothing graded yet: no zero). Null with nothing graded or in work. */
export function gradedLine(s: Pick<Summary, "deepGraded" | "deepPending" | "integrationGraded" | "integrationPending">, de: boolean): string | null {
  const linkedGraded = s.integrationGraded ?? 0, linkedPending = s.integrationPending ?? 0;
  const deep = (n: number) => (de ? `${n} ${n === 1 ? "Tiefenfrage" : "Tiefenfragen"}` : `${n} deep ${n === 1 ? "question" : "questions"}`);
  const linked = (n: number) => (de ? `${n} ${n === 1 ? "Verknüpfungsfrage" : "Verknüpfungsfragen"}` : `${n} ${n === 1 ? "connection item" : "connection items"}`);
  const line = (graded: string | null, pending: string | null) =>
    [graded && (de ? `${graded} bewertet` : `${graded} graded`), pending && (de ? `${pending} in Arbeit` : `${pending} in progress`)].filter(Boolean).join(" · ") || null;
  if (linkedGraded + linkedPending === 0) {
    return s.deepGraded + s.deepPending === 0 ? null : line(deep(s.deepGraded), s.deepPending > 0 ? String(s.deepPending) : null);
  }
  const kinds = (d: number, l: number) => [d > 0 ? deep(d) : null, l > 0 ? linked(l) : null].filter(Boolean).join(de ? " und " : " and ") || null;
  return line(kinds(s.deepGraded, linkedGraded), kinds(s.deepPending, linkedPending));
}

export interface ConceptRundeSummaryProps {
  runde: RundeView;
  language: string;
  actions: AttemptActions;
  trust: TrustForm | null;
  /** The result opened elsewhere (the rail, a toast's „Ansehen“): open here too. */
  openResultId: string | null;
  onOpenResult: (attemptId: string | null) => void;
  onNextRunde: (key: string) => void;
  onBackToDay: () => void;
  /** The items he reported here (`RundeState.voided`): their answers are disputed no more. */
  voided?: readonly string[];
  /** [owner, 2026-11-01] Quick answers still graded (`runde-state.ts › summaryWaits`): while any is, the Runde is not
   *  done — „Wird noch bewertet …“, no stats (a pending first try is no miss) or micro rows (they name what comes
   *  back), and the way back pauses (`onPause`) so a miss still re-slots. 0 or absent: „Runde fertig“. */
  waiting?: number;
  onPause?: () => void;
}

export function ConceptRundeSummary({ runde, language, actions, trust, openResultId, onOpenResult, onNextRunde, onBackToDay, voided = [], waiting = 0, onPause }: ConceptRundeSummaryProps) {
  const de = language !== "english"; // German unless the account is English
  const s = runde.summary;
  const { again, ruled, right } = waiting > 0 ? { again: [], ruled: [], right: [] } : recapOf(runde, de);
  const trustRow = (attempt: AttemptView) => (
    <div className="mt-1 -mx-1 flex flex-col gap-2">
      <ConceptVerdictTrust itemId={attempt.itemId} procedure={attempt.label.family === "procedure"} attempt={attempt}
        reported={voided.includes(attempt.itemId)} language={language} actions={actions} trust={trust} />
    </div>
  );
  const ungraded = ungradedIdsOf(runde);
  const next = s?.next ?? null;
  // „{module} · ≈ {min} Min“: the module by its code, by its name where the code is derived (VIS11-1)
  const nextLine = next ? [moduleTag(next.moduleCode, next.moduleName), `≈ ${next.estMin} ${de ? "Min" : "min"}`].filter(Boolean).join(" · ") : "";
  const stats = s && !waiting ? s : null;
  const deepLine = s ? gradedLine(s, de) : null;
  const sureLine = s && !waiting && s.sure.n > 0 ? (de ? `Bei „sicher“: ${s.sure.right}/${s.sure.n} richtig` : `When "sure": ${s.sure.right}/${s.sure.n} right`) : null;
  const waitLine = waiting > 0
    ? de
      ? `${waiting === 1 ? "1 Antwort wird" : `${waiting} Antworten werden`} noch bewertet — was nicht sitzt, kann gleich noch einmal kommen.`
      : `${waiting === 1 ? "1 answer is" : `${waiting} answers are`} still being graded — what didn't stick may come back in a moment.`
    : null;

  return (
    <motion.section variants={staggerContainer} initial="initial" animate="animate" className="card-surface-elevated p-6 md:p-8 flex flex-col gap-6">
      <motion.div variants={riseChild}>
        <p className="caps-label mb-2">{moduleTag(runde.moduleCode, runde.moduleName)}</p>
        {/* The Runde's focus lands here when it ends, so „Runde fertig“ is read out (P10R2-UI-11). */}
        <h2 tabIndex={-1} data-runde-heading="" className="font-display text-[28px] sm:text-[32px] tracking-[-0.02em] leading-[1.1] text-ink-900 outline-none" style={{ fontWeight: 470 }}>
          {waiting > 0 ? (de ? "Wird noch bewertet …" : "Still being graded …") : de ? "Runde fertig" : "Round done"}
        </h2>
        {/* polish P8: the mark of a done Runde — kept in place while waiting, drawn once when it is done (globals.css). */}
        <span aria-hidden="true" className="runde-done-mark" data-done={waiting > 0 ? undefined : ""} />
        <DoneStatus waiting={waiting} de={de} />
        {/* One line's room is kept: the stats that come with the end's reply land in it and rise in, nothing below moves. */}
        <div className="mt-2.5 min-h-[1lh] flex flex-col gap-1 text-[13px] leading-relaxed text-ink-600 tnum">
          {waitLine && <p>{waitLine}</p>}
          {stats && <StatsLine minutes={stats.minutes} firstTry={stats.firstTry} total={stats.total} relearned={stats.relearned} de={de} />}
          {deepLine && <p className="tab-panel-in">{deepLine}</p>}
          {sureLine && <p className="tab-panel-in">{sureLine}</p>}
        </div>
      </motion.div>

      {ungraded.length > 0 && (
        <motion.div variants={riseChild}>
          <button
            type="button"
            onClick={() => { for (const id of ungraded) void actions.regrade(id); }}
            className="btn-secondary btn-md cursor-pointer"
          >
            <ArrowPathIcon aria-hidden="true" className="w-4 h-4 text-ink-400" strokeWidth={1.8} />
            {de ? `${ungraded.length} nicht bewertet — erneut bewerten` : `${ungraded.length} not graded — grade again`}
          </button>
        </motion.div>
      )}

      <SummaryResults runde={runde} language={language} actions={actions} trust={trust} openResultId={openResultId} onOpenResult={onOpenResult} />

      {/* The quick answers (book §6.4), the ones worth another look first: [owner, 2026-10-23] a miss keeps its trust row here — a
          grade held 30 s mostly lands after „Weiter“, so this is also where its slide's sentence (the key fact's) meets it. */}
      {again.length > 0 && (
        <motion.section variants={riseChild} className="flex flex-col gap-4 border-t border-(--hairline) pt-5">
          <h3 className="caps-label">{de ? "Zum Nachlesen" : "Worth rereading"}</h3>
          <ul className="flex flex-col gap-5">
            {again.map((attempt) => {
              const word = verdictWordOf(attempt, de);
              const source = attempt.verdict?.sources[0];
              return (
                <li key={attempt.id} className="flex flex-col gap-1.5">
                  <p className="flex items-baseline justify-between gap-4 text-[14px] leading-normal">
                    <span className="min-w-0 font-semibold text-ink-900">{resultName(attempt, runde.items, de)}</span>
                    <span className={`shrink-0 text-[13px] ${word?.tone === "mid" || attempt.dontKnow ? "text-ink-600" : "text-(--grade-fail-text)"}`}>
                      {word?.text ?? (attempt.dontKnow ? (de ? "Nicht gewusst" : "Didn't know") : de ? "Nicht ganz" : "Not quite")}
                    </span>
                  </p>
                  {source && <ConceptSourceLine source={source} language={language} withAnchor quoteSize="body" />}
                  {trustRow(attempt)}
                </li>
              );
            })}
          </ul>
        </motion.section>
      )}
      {(right.length > 0 || ruled.length > 0) && (
        <motion.section variants={riseChild} className="flex flex-col gap-1.5 border-t border-(--hairline) pt-5">
          <h3 className="caps-label">{de ? "Richtig" : "Correct"}</h3>
          {right.length > 0 && <p className="text-[14px] leading-[1.6] text-ink-600">
            {/* a name keeps to one line where it fits („z-Wert“) */}
            {right.map((name, i) => <Fragment key={name}>{i > 0 && " · "}<span className="inline-block max-w-full">{name}</span></Fragment>)}
          </p>}
          {/* a miss his appeal turned: its name and the ruling */}
          {ruled.map((attempt) => (
            <div key={attempt.id} className="mt-2">
              <p className="text-[14px] leading-normal font-semibold text-ink-900">{resultName(attempt, runde.items, de)}</p>
              {trustRow(attempt)}
            </div>
          ))}
        </motion.section>
      )}

      <motion.div variants={riseChild} className="flex flex-col sm:flex-row sm:flex-wrap gap-3">
        {next && !waiting && (
          <button
            type="button"
            onClick={() => onNextRunde(next.key)}
            className="btn-primary btn-md cursor-pointer tab-panel-in"
          >
            {de ? `Nächste Runde: ${nextLine}` : `Next round: ${nextLine}`}
            <ArrowRightIcon aria-hidden="true" className="w-4 h-4" strokeWidth={2} />
          </button>
        )}
        <button type="button" onClick={waiting > 0 && onPause ? onPause : onBackToDay} className="btn-secondary btn-md cursor-pointer">
          {de ? "Zur Übersicht" : "Back to overview"}
        </button>
      </motion.div>
    </motion.section>
  );
}

/** Opened while waiting: a status, mounted empty, says „Runde fertig“ once the last grade lands right — the heading kept its
 *  focus, so the change is spoken (P10R2-UI-11). Opened done: nothing (the heading's focus reads it). */
function DoneStatus({ waiting, de }: { waiting: number; de: boolean }) {
  const [waited] = useState(waiting > 0);
  return waited ? <p className="sr-only" role="status" aria-live="polite">{waiting > 0 ? "" : de ? "Runde fertig" : "Round done"}</p> : null;
}

/** The stats line, its first tries counted once as it appears (polish P8): the markup is the final line; a beat behind the
 *  card the text runs 0/9 → 7/9, the number held to its final width with figure spaces (nothing beside it moves); the
 *  minutes stand. Reduced motion, or nothing to count: the final line as is. A number that changes once counted is shown. */
function StatsLine({ minutes, firstTry, total, relearned, de }: Pick<Summary, "minutes" | "firstTry" | "total" | "relearned"> & { de: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const counted = useRef(false);
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    const node = ref.current?.firstChild;
    if (!node || reduce || counted.current || firstTry === 0) return;
    const at = (k: number) => statsText(String(minutes), String(Math.round(firstTry * k)).padStart(String(firstTry).length, "\u2007"), { total, relearned }, de);
    node.nodeValue = at(0);
    const run = animate(0, 1, { duration: DUR.gentle, ease: EASE_OUT_SOFT, delay: FINISH_BEAT, onUpdate: (k) => { node.nodeValue = at(k); }, onComplete: () => { counted.current = true; } });
    return () => {
      run.stop();
      if (!counted.current) node.nodeValue = at(1);
    };
  }, [minutes, firstTry, total, relearned, de, reduce]);
  return <p ref={ref} className="tab-panel-in">{statsText(String(minutes), String(firstTry), { total, relearned }, de)}</p>;
}

/** The deep results, each a row he opens and closes; pending ones („Platz n“) fill in as grades land. */
function SummaryResults({ runde, language, actions, trust, openResultId, onOpenResult }: Pick<ConceptRundeSummaryProps, "runde" | "language" | "actions" | "trust" | "openResultId" | "onOpenResult">) {
  const de = language !== "english"; // German unless the account is English
  // His own taps here; an untouched result follows `resultOpen`'s defaults.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const results = summaryResults(runde);
  if (!results.length) return null;
  const weakest = weakestResultIds(results);
  const toggle = (id: string) => {
    const opening = !resultOpen(id, openResultId, toggled, weakest);
    // The result opened elsewhere stays open while he opens another here.
    setToggled((t) => ({ ...t, ...(opening && openResultId && openResultId !== id ? { [openResultId]: true } : {}), [id]: opening }));
    // Opening tells the desk, which marks it seen (that places its RETRY); closing a result whose
    // appeal editor is open closes the editor with it (a form that no longer shows holds nothing).
    if (opening) onOpenResult(id);
    else if (openResultId === id) onOpenResult(null);
    if (!opening && trust?.kind === "appeal" && trust.attemptId === id) actions.closeTrust();
  };
  return (
    <motion.div variants={riseChild} className="flex flex-col gap-3">
      {results.map((a) => (
        <ConceptDeepResult
          key={a.id}
          attempt={a}
          deep={a.deep}
          label={resultName(a, runde.items, de)}
          language={language}
          open={resultOpen(a.id, openResultId, toggled, weakest)}
          onToggle={a.deep ? () => toggle(a.id) : undefined}
          actions={actions}
          trust={trust}
        />
      ))}
    </motion.div>
  );
}
