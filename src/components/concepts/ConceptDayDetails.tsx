"use client";
// ConceptDayDetails: „Heute nicht eingeplant“ under engine "team" — what the planner left out today, intake debt, facts kept only
// for the exam (T1 and T2), the planned-valve footer, his paused modules, the exam-day projections and (P13) the exam reviews not reached; `children`
// close it (the budget itself sits in the tools row, P13). Always closed with its count (owner, 2026-11-24: „immer
// eingeklappt“); a T1 warning, a T1 review left out, an exam refresh without a free day or a projection only sets a dot beside
// the title. With the exam strip on screen the projections sit in their exam's row (ConceptExamStrip, `projections={false}`). Also
// exports the day view's fold summary look (`FOLD_SUMMARY`) and the projection lines the strip shares.

import type { ReactNode } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { DROPPED_LABEL, DROPPED_ONE_LABEL, label, moduleTag } from "@/lib/concepts/concept-labels";
import { fmtPercent } from "@/lib/ui/format";
import type { ConceptDayView, ExamPhase, ExamReadinessRow } from "@/lib/concepts/study-views";

/** E−21…E−1 (run-up, refresh window, freeze, eve): a module's exam-day projection is shown. */
export const NEAR_PHASES: ReadonlySet<ExamPhase> = new Set<ExamPhase>(["runup", "window", "freeze", "eve"]);

/** A day-view fold's summary row: at least 48 px, an inset
 *  keyboard ring, a quiet hover; the caller adds its padding and its group's rotating chevron. */
export const FOLD_SUMMARY = "flex min-h-12 cursor-pointer list-none items-center gap-3 py-2.5 select-none press-row hover:bg-(--paper-hover) focus-visible:outline-offset-[-2px] [&::-webkit-details-marker]:hidden";

/** The module's name as the day's other rows carry it: the stand-in for a debt or sweep row without a
 *  `moduleName` of its own (a day view sent before that field), and for a day-view tap line (ConceptDayTaps). */
export function moduleNames(day: ConceptDayView): Map<string, string> {
  const names = new Map<string, string>();
  for (const r of [...day.dropped, ...day.mix, ...day.runden, ...day.exams]) {
    if (r.moduleName && !names.has(r.moduleCode)) names.set(r.moduleCode, r.moduleName);
  }
  return names;
}

const minutesText = (min: number, de: boolean) => (min >= 1 ? `≈ ${Math.round(min)} ${de ? "Min" : "min"}` : `< 1 ${de ? "Min" : "min"}`);

/** „{module}: …“ — a line names its module, never a derived code (`moduleTag`, VIS11-1): a module
 *  nobody knows by name or code starts the line with its count. */
const moduleLead = (who: string, rest: string) => (who ? `${who}: ${rest}` : rest);

/** „{module}: {count} {what} (≈ {min} Min)“. „Tiefe startet, sobald Platz ist“ is a sentence, not a
 *  noun a count can take: its count names the Kern concepts whose first deep item waits. */
function droppedText(d: ConceptDayView["dropped"][number], de: boolean): string {
  const what = label(d.count === 1 ? DROPPED_ONE_LABEL : DROPPED_LABEL, d.what, de);
  const head = moduleLead(d.moduleName || moduleTag(d.moduleCode), String(d.count));
  if (d.what === "deep_start") {
    const kern = de ? (d.count === 1 ? "Kernkonzept" : "Kernkonzepte") : (d.count === 1 ? "core concept" : "core concepts");
    return `${head} ${kern} — ${de ? what : what.charAt(0).toLowerCase() + what.slice(1)} (${minutesText(d.minutes, de)})`;
  }
  return `${head} ${what} (${minutesText(d.minutes, de)})`;
}

/** „{count} T2-Fakten aus VL {k} nur noch vor der Klausur“ and its T1 twin: a demoted T1 fact
 *  still counts as T1 overdue at the exam (the projection rows hold it, server side). */
function sweepText(r: ConceptDayView["sweepOnly"][number], de: boolean): string {
  const from = r.lectureNo > 0 ? (de ? ` aus VL ${r.lectureNo}` : ` from lecture ${r.lectureNo}`) : "";
  return de
    ? `${r.count} ${r.tier}-${r.count === 1 ? "Fakt" : "Fakten"}${from} nur noch vor der Klausur`
    : `${r.count} ${r.tier} ${r.count === 1 ? "fact" : "facts"}${from} only before the exam`;
}

/** The footer: nothing demoted in the last 7 days → nothing is lost; else the planned valve,
 *  named as such (a zero part left out). */
function footerText(recent: ConceptDayView["demotedRecent"], de: boolean): string {
  const { t1, t2 } = recent;
  const facts = (n: number) => (de ? (n === 1 ? "Fakt" : "Fakten") : (n === 1 ? "fact" : "facts"));
  if (t1 === 0 && t2 === 0) {
    return de
      ? "Nichts davon verfällt — es rückt nach, sobald Zeit ist. Mehr Zeit gibst nur du frei."
      : "Nothing is lost — it moves up when there is time. Only you can add time.";
  }
  const total = t1 + t2;
  let who: string;
  if (t1 > 0 && t2 > 0) {
    // „2 T1- und 3 T2-Fakten“ shares the noun only when both counts take the same form
    const shared = (t1 === 1) === (t2 === 1);
    who = de
      ? (shared ? `${t1} T1- und ${t2} T2-${facts(t2)}` : `${t1} T1-${facts(t1)} und ${t2} T2-${facts(t2)}`)
      : (shared && t2 !== 1 ? `${t1} T1 and ${t2} T2 facts` : `${t1} T1 ${facts(t1)} and ${t2} T2 ${facts(t2)}`);
  } else {
    const [n, tier] = t1 > 0 ? [t1, "T1"] : [t2, "T2"];
    who = de ? `${n} ${tier}-${facts(n)}` : `${n} ${tier} ${facts(n)}`;
  }
  return de
    ? `${who} ${total === 1 ? "wandert" : "wandern"} in die Klausur-Wiederholung — so geplant, kein Fehler; mehr Zeit gibst nur du frei.`
    : `${who} ${total === 1 ? "moves" : "move"} to the exam review — as planned, not an error; only you can add time.`;
}

/** „ Teil I“ / „ Teil II“ after a Teil exam's module; "" for the whole module. */
const teilOf = (e: ExamReadinessRow, de: boolean) => (e.teil === 1 ? (de ? " Teil I" : " Part I") : e.teil === 2 ? (de ? " Teil II" : " Part II") : "");

/** „{module} am Prüfungstag: {pct} % Kernfakten (Ziel {t} %)“ over its T1 facts, sets and procedures;
 *  a module with none of them but Kern cores (an adopted ladder module before its Nachbauen) „…
 *  Kernkonzepte …“ over those; neither: no line — an empty class reads 1 in its mean, never „100 %“
 *  of nothing (VIS11-4). The module as `moduleTag` names it (VIS11-1), or `who` (the exam's own row: "" → „Am Prüfungstag: …“). */
export function projectionText(e: ExamReadinessRow, projection: NonNullable<ExamReadinessRow["projection"]>, de: boolean, who?: string): string | null {
  const facts = projection.units.high > 0;
  if (!facts && projection.units.core === 0) return null;
  const lang = de ? "german" : "english";
  const teil = teilOf(e, de);
  const pct = fmtPercent(Math.round((facts ? projection.high : projection.core) * 100), lang);
  const target = fmtPercent(Math.round(projection.targetHigh * 100), lang);
  const what = facts ? (de ? "Kernfakten" : "of core facts") : (de ? "Kernkonzepte" : "of core concepts");
  const mod = (who ?? `${moduleTag(e.moduleCode, e.moduleName)}${teil}`).trim();
  return de
    ? `${mod ? `${mod} am Prüfungstag` : "Am Prüfungstag"}: ${pct} ${what} (Ziel ${target})`
    : `${mod ? `${mod} on exam day` : "On exam day"}: ${pct} ${what} (target ${target})`;
}

/** „{module}: {n} Klausur-Wiederholungen nicht geschafft“ (P12's `sweepsMissed`: recognition sweeps of the exam that no sweep
 *  day reaches any more); the module as the panel's other lines name it, with its Teil („{n} …“ alone for who ""). */
export function sweepsMissedText(who: string, n: number, de: boolean): string {
  return moduleLead(who, de
    ? `${n} ${n === 1 ? "Klausur-Wiederholung" : "Klausur-Wiederholungen"} nicht geschafft`
    : `${n} ${n === 1 ? "exam review" : "exam reviews"} not reached`);
}

export interface ConceptDayDetailsProps {
  day: ConceptDayView;
  language: string;
  /** Rendered at the end (P10's slot; the budget sits in the tools row since P13). */
  children?: ReactNode;
  /** false: the exam-day projections and missed exam reviews are left out (the exam strip shows them in each exam's row). */
  projections?: boolean;
  /** Inside a card of the caller's (ConceptDayPlan's accordion): no card or rounded summary of its own. */
  bare?: boolean;
}

export function ConceptDayDetails({ day, language, children, projections: withProjections = true, bare = false }: ConceptDayDetailsProps) {
  const de = language !== "english"; // German unless the account is English
  const names = moduleNames(day);
  // a line's own row names its module first, then another row of the day, then a real code (VIS11-1)
  const nameOf = (code: string, own?: string) => own || names.get(code) || moduleTag(code);
  // Never an item's text: counts, minutes and lecture numbers only.
  const lines: { key: string; text: string }[] = [
    ...day.dropped.map((d) => ({ key: `dropped:${d.moduleCode}:${d.what}`, text: droppedText(d, de) })),
    ...day.intake.debt.filter((d) => d.count > 0).map((d) => ({
      key: `debt:${d.moduleCode}`,
      text: moduleLead(nameOf(d.moduleCode, d.moduleName), de
        ? `${d.count} ${d.count === 1 ? "neuer Fakt wartet" : "neue Fakten warten"} (höchstens ${day.intake.cap} am Tag)`
        : `${d.count} new ${d.count === 1 ? "fact" : "facts"} waiting (at most ${day.intake.cap} a day)`),
    })),
    ...day.sweepOnly.filter((r) => r.count > 0).map((r, i) => ({
      key: `sweep:${r.moduleCode}:${r.lectureNo}:${r.tier}:${i}`,
      text: moduleLead(nameOf(r.moduleCode, r.moduleName), sweepText(r, de)),
    })),
  ];
  // per near exam its projection, then the exam reviews it can no longer reach (P13)
  const projections = day.exams.flatMap((e) => {
    if (!withProjections || !NEAR_PHASES.has(e.phase)) return [];
    const text = e.projection ? projectionText(e, e.projection, de) : null;
    const missed = e.sweepsMissed ?? 0;
    return [
      ...(text && e.projection ? [{ key: e.examId, text, estimate: e.projection.estimate }] : []),
      ...(missed > 0 ? [{ key: `${e.examId}:sweeps`, text: sweepsMissedText(`${nameOf(e.moduleCode, e.moduleName)}${teilOf(e, de)}`.trim(), missed, de), estimate: false }] : []),
    ];
  });
  // the footer explains what was left out; the valve footer stands on its own
  const recent = day.demotedRecent.t1 + day.demotedRecent.t2 > 0;
  const footer = lines.length > 0 || recent ? footerText(day.demotedRecent, de) : null;
  // [owner, 2026-11-24] his paused modules, in one line of their own: paused is his choice, nothing the planner left out
  const paused = day.paused?.length ? (de
    ? `Pausiert: ${day.paused.join(", ")} — in der Bibliothek wieder einschalten.`
    : `Paused: ${day.paused.join(", ")} — switch back on in the library.`) : null;
  if (lines.length === 0 && projections.length === 0 && !footer && !paused && !children) return null;
  // the lines that mark the closed panel (besides a projection): a T1 fact demoted or kept only for the exam, a T1 review
  // left out today (a chronic one is never demoted, so only this line shows it), and an exam refresh with no free day left
  // (`exam_window`, only in E−10…E−2)
  const warning = day.demotedRecent.t1 > 0 || day.sweepOnly.some((r) => r.count > 0 && r.tier === "T1")
    || day.dropped.some((d) => d.count > 0 && (d.what === "exam_window" || d.what === "reviews_t1"));
  const marked = projections.length > 0 || warning;

  return (
    // Always closed with its count (owner, 2026-11-24): nothing opens it but his tap; what used to open it sets the dot.
    <details className={bare ? "group/dropped" : "group/dropped card-surface"}>
      {/* the keyboard ring inside the card, round with its corners (only the top ones while open) */}
      <summary className={`${FOLD_SUMMARY} px-5${bare ? "" : " rounded-[17px] group-open/dropped:rounded-b-none"}`}>
        <span className="min-w-0 flex-1 text-[14px] text-ink-900">
          {de ? "Heute nicht eingeplant" : "Not planned today"}
          {marked && <><span aria-hidden="true" className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-(--a-g2) align-middle" /><span className="sr-only">{de ? "mit Hinweis" : "with a note"}</span></>}
        </span>
        {lines.length > 0 && <span className="shrink-0 text-[12px] tnum text-ink-400">{de ? `${lines.length} Posten` : `${lines.length} ${lines.length === 1 ? "item" : "items"}`}</span>}
        <ChevronDownIcon aria-hidden="true" className="w-4 h-4 shrink-0 text-ink-400 transition-transform duration-200 group-open/dropped:rotate-180" strokeWidth={2} />
      </summary>
      <div className="px-5 pb-5 flex flex-col gap-3 text-[13px] leading-relaxed">
        {lines.length > 0 && (
          <ul className="flex flex-col gap-1 text-ink-900 tnum">
            {lines.map((l) => <li key={l.key}>{l.text}</li>)}
          </ul>
        )}
        {footer && <p className="text-[12px] text-ink-600">{footer}</p>}
        {paused && <p className="text-[12px] text-ink-600">{paused}</p>}
        {projections.length > 0 && (
          <ul className={`flex flex-col gap-1.5 text-ink-900 tnum ${lines.length > 0 || footer ? "pt-3 border-t border-(--hairline-card)" : ""}`}>
            {projections.map((p) => (
              <li key={p.key} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{p.text}</span>
                {p.estimate && (
                  <span className="pill">{de ? "Schätzung" : "Estimate"}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {children}
      </div>
    </details>
  );
}
