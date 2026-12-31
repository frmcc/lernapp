"use client";
// ConceptCalibration, ConceptCalibrationMini, ConceptPaperMockForm: how often he was right at each confidence (7 or 28 study
// days, book §6.8), the rail's „Bei „sicher“ …“ card and an Altklausur's forecast. Quick items never read „sicher“ (K-M3).

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { CALIBRATION_IDEAL, calibrationVerdict, type CalibrationVerdict } from "@/lib/concepts/concept-calibration";
import { CONFIDENCE_LABEL, label, moduleLabel } from "@/lib/concepts/concept-labels";
import type { Confidence } from "@/lib/concepts/concept-item-contract";
import type { CalibrationView, ProfilesData } from "@/lib/concepts/library-views";
import type { ConceptDayView } from "@/lib/concepts/study-views";
import { fmtPercent } from "@/lib/ui/format";

type Period = CalibrationView["window"];
type ModuleBuckets = CalibrationView["modules"][number];
const PERIODS: readonly Period[] = ["7d", "28d"];
const LEVELS: readonly Confidence[] = ["sure", "unsure", "guess"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A yyyy-mm-dd day as „10.12.“ / "10 Dec" (read from the string itself: no time zone, no client clock). */
function dayMonth(iso: string, de: boolean): string {
  const [, m, d] = iso.slice(0, 10).split("-");
  return de ? `${d}.${m}.` : `${Number(d)} ${MONTHS_EN[Number(m) - 1] ?? m}`;
}

const share = (right: number, n: number) => (n > 0 ? (right / n) * 100 : 0);

const VERDICT: Record<Exclude<CalibrationVerdict, "too_few">, { de: string; en: string }> = {
  good: { de: "Gut kalibriert", en: "Well calibrated" },
  over: { de: "Etwas zu sicher", en: "A bit overconfident" },
  under: { de: "Unterschätzt dich", en: "Underconfident" },
};

/** The verdict line: the bias of his three-level answers (`concept-calibration.ts › calibrationVerdict`), or how few there are. */
function verdictText(levels: ModuleBuckets["levels"], de: boolean): string {
  const v = calibrationVerdict(levels);
  if (v !== "too_few") return de ? VERDICT[v].de : VERDICT[v].en;
  const n = levels.reduce((s, l) => s + l.n, 0);
  return de ? `Noch zu wenige Antworten (${n}) für eine Aussage.` : `Too few answers yet (${n}) to say.`;
}

/** One level's bar: the share right against the share its tap promises (the ideal marker). */
function LevelBar({ confidence, n, right, de }: { confidence: Confidence; n: number; right: number; de: boolean }) {
  const lang = de ? "german" : "english";
  const name = label(CONFIDENCE_LABEL, confidence, de);
  const ideal = CALIBRATION_IDEAL[confidence] * 100;
  const text = n > 0
    ? (de ? `${name} → ${fmtPercent(share(right, n), lang)} richtig (${n})` : `${name} → ${fmtPercent(share(right, n), lang)} right (${n})`)
    : (de ? `${name} → noch keine Antworten` : `${name} → no answers yet`);
  return (
    <li data-level={confidence}>
      <p className="text-[12.5px] text-ink-900 tnum">
        {text}
        <span className="sr-only">{` (${de ? "Ideal" : "ideal"} ${fmtPercent(ideal, lang)})`}</span>
      </p>
      <div aria-hidden="true" className="relative h-[6px] mt-1.5 rounded-full bg-paper-2">
        {n > 0 && <div className="absolute inset-y-0 left-0 rounded-full bg-ink-600" style={{ width: `${Math.round(share(right, n))}%` }} />}
        <span data-ideal={ideal} className="absolute -top-[3px] h-[12px] w-[2px] -ml-px rounded-full bg-(--accent-text-strong)" style={{ left: `${ideal}%` }} />
      </div>
    </li>
  );
}

/** One module's calibration: the level bars (from `CALIBRATION_MIN_N` answers on, with the verdict), the quick items'
 *  „geraten“ split, this week's sure-but-wrong count and the 4-week „sicher“ sparkline. */
function ModuleCalibration({ m, title, de }: { m: ModuleBuckets; title: string | null; de: boolean }) {
  const lang = de ? "german" : "english";
  const shown = calibrationVerdict(m.levels) !== "too_few";
  const byLevel = new Map(m.levels.map((l) => [l.confidence, l]));
  const quick: { key: string; text: string }[] = [];
  if (m.guessedQuick.n > 0) {
    const p = fmtPercent(share(m.guessedQuick.right, m.guessedQuick.n), lang);
    quick.push({ key: "guessed", text: de ? `Kurzfragen „geraten“ → ${p} richtig (${m.guessedQuick.n})` : `Quick items "guessed" → ${p} right (${m.guessedQuick.n})` });
  }
  if (m.unflaggedQuick.n > 0) {
    const p = fmtPercent(share(m.unflaggedQuick.right, m.unflaggedQuick.n), lang);
    quick.push({ key: "unflagged", text: de ? `Kurzfragen ohne „geraten“ → ${p} richtig (${m.unflaggedQuick.n})` : `Quick items without "guessed" → ${p} right (${m.unflaggedQuick.n})` });
  }
  return (
    <div data-module={m.moduleCode} className="flex flex-col gap-3">
      {title && <p className="text-[13px] font-semibold text-ink-900 truncate">{title}</p>}
      {shown && (
        <ul className="flex flex-col gap-3">
          {LEVELS.map((c) => {
            const l = byLevel.get(c);
            return <LevelBar key={c} confidence={c} n={l?.n ?? 0} right={l?.right ?? 0} de={de} />;
          })}
        </ul>
      )}
      <p className="text-[13px] font-semibold text-ink-900">{verdictText(m.levels, de)}</p>
      {quick.length > 0 && (
        <ul className="flex flex-col gap-1 text-[12.5px] text-ink-600 tnum">
          {quick.map((q) => <li key={q.key}>{q.text}</li>)}
        </ul>
      )}
      <p className="text-[12.5px] text-ink-600 tnum">{de ? `Sicher und falsch diese Woche: ${m.sureWrongThisWeek}` : `Sure but wrong this week: ${m.sureWrongThisWeek}`}</p>
      {m.trend.some((t) => t.sureRate !== null) && (
        <div>
          <p className="text-[11.5px] text-ink-400">{de ? "Bei „sicher“ richtig · 4 Wochen" : 'Right when "sure" · 4 weeks'}</p>
          <div aria-hidden="true" className="mt-1.5 h-8 flex items-end gap-1.5">
            {m.trend.map((t) => (
              <div
                key={t.weekStart}
                data-week={t.weekStart}
                className={`w-4 rounded-[3px] ${t.sureRate === null ? "bg-paper-2" : "bg-ink-600"}`}
                style={{ height: t.sureRate === null ? "2px" : `${Math.max(6, Math.round(t.sureRate * 100))}%` }}
              />
            ))}
          </div>
          <p className="sr-only">
            {m.trend.map((t) => `${de ? "Woche ab" : "week of"} ${dayMonth(t.weekStart, de)}: ${t.sureRate === null ? "–" : fmtPercent(t.sureRate * 100, lang)}`).join(" · ")}
          </p>
        </div>
      )}
    </div>
  );
}

export interface ConceptCalibrationProps {
  /** GET /api/concepts/profiles' calibration; null while it loads (nothing renders). */
  calibration: ProfilesData["calibration"] | null;
  /** One module (the exam panel's): its buckets and forecasts only; absent: every module, each under its name. */
  moduleCode?: string;
  language: string;
}

export function ConceptCalibration({ calibration, moduleCode, language }: ConceptCalibrationProps) {
  const de = language !== "english"; // German unless the account is English
  const lang = de ? "german" : "english";
  const [period, setPeriod] = useState<Period>("7d");
  if (!calibration) return null;
  const view = period === "7d" ? calibration.d7 : calibration.d28;
  const empty = (code: string): ModuleBuckets => ({
    moduleCode: code, moduleName: "", levels: LEVELS.map((confidence) => ({ confidence, n: 0, right: 0 })),
    guessedQuick: { n: 0, right: 0 }, unflaggedQuick: { n: 0, right: 0 }, sureWrongThisWeek: 0, trend: [],
  });
  const modules = moduleCode === undefined ? view.modules : [view.modules.find((m) => m.moduleCode === moduleCode) ?? empty(moduleCode)];
  const forecasts = view.forecasts.filter((f) => moduleCode === undefined || f.moduleCode === moduleCode);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex items-center gap-1.5">
          <p className="caps-label">{de ? "Selbsteinschätzung" : "Calibration"}</p>
          <HelpTip about={de ? "Selbsteinschätzung" : "Calibration"} language={language}>
            {de ? "Wie oft du richtig lagst, wenn du dir sicher warst." : "How often you were right when you felt sure."}
          </HelpTip>
        </div>
        <div role="group" aria-label={de ? "Zeitraum" : "Period"} className="inline-flex gap-1 p-0.5 rounded-[10px] bg-paper-2">
          {PERIODS.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={w === period}
              onClick={() => setPeriod(w)}
              className={`h-8 px-3 rounded-[8px] text-[12px] font-semibold cursor-pointer transition-colors ${w === period ? "bg-paper-1 text-ink-900" : "text-ink-600 hover:text-ink-900"}`}
            >
              {w === "7d" ? (de ? "7 Tage" : "7 days") : (de ? "28 Tage" : "28 days")}
            </button>
          ))}
        </div>
      </div>
      {modules.length === 0 && <p className="text-[13px] text-ink-600">{verdictText([], de)}</p>}
      {modules.map((m) => (
        <ModuleCalibration key={m.moduleCode} m={m} title={moduleCode === undefined ? moduleLabel(m.moduleCode, m.moduleName) || null : null} de={de} />
      ))}
      {forecasts.length > 0 && (
        <ul className="flex flex-col gap-1 pt-3 border-t border-(--hairline-card) text-[12.5px] text-ink-900 tnum">
          {forecasts.map((f, i) => (
            <li key={`${f.moduleCode}:${f.kind}:${f.date}:${i}`}>
              {[
                dayMonth(f.date, de),
                f.kind === "mock" ? (de ? "Probeklausur" : "Mock exam") : (de ? "Altklausur" : "Past paper"),
                `${de ? "Prognose" : "Forecast"} ${fmtPercent(f.predicted, lang)}`,
                ...(f.actual === null ? [] : [`${de ? "Ergebnis" : "Result"} ${fmtPercent(f.actual, lang)}`]),
              ].join(" · ")}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export interface ConceptCalibrationMiniProps {
  /** The day view's „sicher“ tally over 7 study days; null below `CALIBRATION_MINI_MIN_N` answers (the server's rule). */
  calibration7d: ConceptDayView["calibration7d"];
  language: string;
}

/** The desk rail's card „Bei „sicher“ {pct} % richtig · 7 Tage“ with the ideal marker; nothing while the server sends null. */
export function ConceptCalibrationMini({ calibration7d, language }: ConceptCalibrationMiniProps) {
  const de = language !== "english"; // German unless the account is English
  if (!calibration7d || calibration7d.n <= 0) return null;
  const lang = de ? "german" : "english";
  const rate = share(calibration7d.right, calibration7d.n);
  const pct = fmtPercent(rate, lang);
  return (
    <div className="card-surface p-5">
      <div className="caps-label">{de ? "Selbsteinschätzung" : "Calibration"}</div>
      <p className="text-[13px] text-ink-600 mt-1.5 tnum">{de ? `Bei „sicher“ ${pct} richtig · 7 Tage` : `When "sure" ${pct} right · 7 days`}</p>
      <div aria-hidden="true" className="relative h-[3px] rounded-full bg-paper-2 mt-3.5">
        <div className="absolute inset-y-0 left-0 rounded-full bg-ink-600" style={{ width: `${Math.round(rate)}%` }} />
        <span className="absolute -top-[3px] h-[9px] w-[2px] -ml-px rounded-full bg-(--accent-text-strong)" style={{ left: `${CALIBRATION_IDEAL.sure * 100}%` }} />
      </div>
    </div>
  );
}

/** An integer percentage 0–100 typed into a field, else null. */
const percentOf = (v: string): number | null => (/^\d{1,3}$/.test(v.trim()) && Number(v) <= 100 ? Number(v) : null);
/** A real yyyy-mm-dd day (no rollover: 2026-02-30 is none). */
function isIsoDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  return new Date(Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10))).toISOString().slice(0, 10) === v;
}

export interface ConceptPaperMockFormProps {
  /** The code and Teil of the profile that links the exam (its „Altklausur vorhanden“ is ticked): the store finds the exam by them. */
  moduleCode: string;
  teil: 0 | 1 | 2;
  /** His study day (ISO yyyy-mm-dd): the latest date the form takes. */
  today: string;
  language: string;
  /** `ProfilesRequest` „paper_mock“ (`useConceptProfiles › paperMock`); true empties the form and closes it. */
  onPaperMock: (p: { moduleCode: string; teil: 0 | 1 | 2; date: string; predicted: number; actual: number }) => Promise<boolean> | void;
}

/** „Altklausur auf Papier eintragen“: an old exam he wrote on paper — his forecast, his score, the day — whose pair joins the
 *  forecasts of `ConceptCalibration` (the store keeps one per exam). Uncontrolled fields, read on submit. */
export function ConceptPaperMockForm({ moduleCode, teil, today, language, onPaperMock }: ConceptPaperMockFormProps) {
  const de = language !== "english"; // German unless the account is English
  const field = "input-inset h-11 w-full px-3 text-base sm:text-[13px] tnum";
  const cell = "flex flex-col gap-1 text-[12px] text-ink-600 min-w-0";
  return (
    <details className="group/paper">
      <summary className="list-none [&::-webkit-details-marker]:hidden inline-flex items-center min-h-11 text-[12.5px] font-semibold text-ink-600 hover:text-ink-900 cursor-pointer">
        {de ? "Altklausur auf Papier eintragen" : "Log a past paper done on paper"}
        <ChevronDownIcon aria-hidden className="ml-1 h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform duration-200 group-open/paper:rotate-180" strokeWidth={2} />
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const value = (name: string) => String((form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "").trim();
          const predicted = percentOf(value("predicted")), actual = percentOf(value("actual")), date = value("date");
          if (predicted === null || actual === null || !isIsoDay(date) || date > today.slice(0, 10)) return;
          void Promise.resolve(onPaperMock({ moduleCode, teil, date, predicted, actual })).then((ok) => {
            if (ok !== true) return;
            form.reset();
            form.closest("details")?.removeAttribute("open");
          });
        }}
        className="mt-1 grid grid-cols-2 sm:grid-cols-4 gap-2 items-end"
      >
        <label className={cell}>{de ? "Prognose (%)" : "Forecast (%)"}<input type="number" name="predicted" required min={0} max={100} step={1} inputMode="numeric" className={field} /></label>
        <label className={cell}>{de ? "Ergebnis (%)" : "Result (%)"}<input type="number" name="actual" required min={0} max={100} step={1} inputMode="numeric" className={field} /></label>
        <label className={cell}>{de ? "Datum" : "Date"}<input type="date" name="date" required max={today.slice(0, 10)} className={field} /></label>
        <button type="submit" className="btn-secondary btn-md cursor-pointer">{de ? "Eintragen" : "Log"}</button>
      </form>
    </details>
  );
}
