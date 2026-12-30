"use client";
// ConceptExamPanel: a module's „Prüfung & Profil“ (book §6.8, O22, O23, D50) — its exam dates, each upcoming exam's timeline,
// forecast, coverage and mock, the Altklausur, the resting module, the profile per Teil and the calibration.

import type { ReactNode } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { ConceptCalibration, ConceptPaperMockForm } from "@/components/concepts/ConceptCalibration";
import { ConceptProfileList } from "@/components/concepts/ConceptProfileForm";
import { ModuleExams } from "@/components/reviews/ModuleExams";
import { EXAM_PHASE_LABEL, label } from "@/lib/concepts/concept-labels";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { ModuleProfile } from "@/lib/concepts/concept-profile";
import type { ConceptModuleSummary, ProfilesData } from "@/lib/concepts/library-views";
import type { ExamPhase, ExamReadinessRow, MockView } from "@/lib/concepts/study-views";
import { fmtPercent } from "@/lib/ui/format";

const P = CONCEPT_POLICY;
const DAY_MS = 86_400_000;
const WEEKDAYS = {
  de: ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SUMMARY = "list-none [&::-webkit-details-marker]:hidden inline-flex items-center min-h-11 text-[12.5px] font-semibold text-ink-600 hover:text-ink-900 cursor-pointer";
const SECONDARY = "btn-secondary btn-md cursor-pointer";
// Beside the 44 px „Tag wählen“ and after the load error: the bar-high quiet button (SY5).
const GHOST = "btn-ghost is-bar";

/* ── days: UTC arithmetic on the server's ISO days, never the client clock (PP-1) ── */

/** yyyy-mm-dd → its UTC day number. */
const dayNo = (iso: string): number => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY_MS);
const isoOf = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);
/** A real yyyy-mm-dd day. */
const isIso = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && isoOf(dayNo(v)) === v;
const weekdayOf = (n: number, de: boolean) => WEEKDAYS[de ? "de" : "en"][new Date(n * DAY_MS).getUTCDay()];
/** „10.12.“ / "10 Dec". */
function dm(n: number, de: boolean): string {
  const [, m, d] = isoOf(n).split("-");
  return de ? `${d}.${m}.` : `${Number(d)} ${MONTHS_EN[Number(m) - 1]}`;
}
/** „10.12.2026“ / "10 Dec 2026". */
const dmy = (n: number, de: boolean): string => `${dm(n, de)}${de ? "" : " "}${isoOf(n).slice(0, 4)}`;
const inDays = (d: number, de: boolean): string =>
  d === 0 ? (de ? "heute" : "today") : d === 1 ? (de ? "morgen" : "tomorrow") : de ? `in ${d} Tagen` : `in ${d} days`;

/** A submitted form's field by name ("" when absent). */
const fieldOf = (form: HTMLFormElement, name: string): string => String((form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "").trim();
/** After a write that went through: the form empties and its disclosure closes. */
const done = (form: HTMLFormElement) => { form.reset(); form.closest("details")?.removeAttribute("open"); };

/** As `concept-window.ts › hasSuccessor` (server code) reads it: a profile naming a successor, a later semester's profile of the
 *  same code, or — for Teil I — a Teil II profile of that code; its dormant high units then keep `memory.successorTarget`. Pinned
 *  equal to it over one table of profiles (suite conceptlibrary, P13 review TQ13-05). */
export function hasSuccessor(p: ModuleProfile, all: readonly ModuleProfile[]): boolean {
  if (p.successorCode) return true;
  const code = p.moduleCode.toUpperCase();
  return all.some((o) => o.moduleCode.toUpperCase() === code && (o.semester > p.semester || (p.teil === 1 && o.teil === 2 && o.semester >= p.semester)));
}
const restTarget = (successor: boolean) => (successor ? P.memory.successorTarget : P.memory.dormantTarget) * 100;

/* ── the timeline ── */

/** A phase: from `day` (through `until` for the window), its date line under the text; „danach“ has none. */
interface Step { key: string; day: number; until?: number; text: string; rank: number }

/** The phases of one exam on day E (offsets from `CONCEPT_POLICY`, names from `EXAM_PHASE_LABEL`), its mock and „heute“: a
 *  step that starts today is marked, else a „Heute“ step goes in before the first later one. The dates under them say
 *  when; the planner's „E−21“ is no word of his. */
function timelineOf(E: number, mockDay: number | null, T: number, restPct: string, de: boolean): (Step & { current: boolean; past: boolean })[] {
  const near = P.planner.examNearDays, from = P.window.from, to = P.window.to, freeze = P.depth.freezeDays;
  const phase = (k: ExamPhase) => label(EXAM_PHASE_LABEL, k, de);
  const steps: Step[] = [
    { key: "runup", rank: 0, day: E - near, text: phase("runup") },
    { key: "window", rank: 1, day: E - from, until: E - to, text: phase("window") },
    { key: "freeze", rank: 3, day: E - freeze, text: phase("freeze") },
    { key: "exam", rank: 4, day: E, text: phase("examDay") },
    { key: "after", rank: 5, day: E + 1, text: `${de ? "danach" : "then"} · ${phase("dormant")} (${restPct})` },
  ];
  if (mockDay !== null) steps.push({ key: "mock", rank: 2, day: mockDay, text: de ? "Probeklausur" : "Mock exam" });
  steps.sort((a, b) => a.day - b.day || a.rank - b.rank);
  const onToday = steps.findIndex((s) => s.day === T && s.key !== "after");
  if (onToday < 0) {
    const at = steps.findIndex((s) => s.day > T);
    steps.splice(at < 0 ? steps.length : at, 0, { key: "today", rank: -1, day: T, text: de ? "Heute" : "Today" });
  }
  return steps.map((s, i) => ({ ...s, current: onToday < 0 ? s.key === "today" : i === onToday, past: s.day < T }));
}

function Timeline({ E, mockDay, T, restPct, de }: { E: number; mockDay: number | null; T: number; restPct: string; de: boolean }) {
  const steps = timelineOf(E, mockDay, T, restPct, de);
  return (
    // vertical on phones, a row from sm on
    <ol aria-label={de ? "Zeitplan bis zur Klausur" : "Timeline to the exam"} className="flex flex-col sm:flex-row">
      {steps.map((s, i) => (
        <li key={s.key} data-step={s.key} aria-current={s.current ? "date" : undefined} className="relative flex sm:flex-col gap-3 sm:gap-2 sm:flex-1 min-w-0 pb-3 sm:pb-0 sm:pr-2">
          {i < steps.length - 1 && (
            <span aria-hidden="true" className="absolute left-[4px] top-[13px] bottom-0 w-px sm:left-[13px] sm:right-0 sm:top-[4px] sm:bottom-auto sm:h-px sm:w-auto bg-(--hairline-card)" />
          )}
          <span aria-hidden="true" className={`relative mt-[3px] sm:mt-0 w-[9px] h-[9px] shrink-0 rounded-full ${s.current ? "bg-(--accent-text-strong) shadow-[0_0_0_3px_var(--accent-ring)]" : s.past ? "bg-ink-400" : "bg-paper-1 border border-(--line)"}`} />
          <div className="min-w-0">
            <p className={`text-[12px] leading-snug ${s.current ? "font-semibold text-ink-900" : "text-ink-600"}`}>
              {s.text}
              {s.current && s.key !== "today" && <span className="text-(--accent-text-strong)">{de ? " · heute" : " · today"}</span>}
            </p>
            {s.key !== "after" && <p className="text-[11.5px] text-ink-400 tnum">{`${dm(s.day, de)}${s.until === undefined ? "" : `–${dm(s.until, de)}`}`}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ── the mock ── */

interface MockLine {
  /** `minutes` null: not known (the summary's row stands in before the profiles read). */
  id: string; status: "planned" | "proposed" | "running" | "submitted" | "graded"; day: string | null; minutes: number | null;
  predicted: number | null; score: number | null; rundeId: string | null; availableToday: boolean;
}

/** The exam's mock: its MockView, else the readiness row's (the Runde id and „available today“ are the row's); a skipped one none. */
function mockLineOf(view: MockView | undefined, row: ExamReadinessRow | null, minutes: number | null, T: number): MockLine | null {
  const rm = row && row.mock.mockId && row.mock.state !== "none" ? row.mock : null;
  if (view) {
    if (view.status === "skipped") return null;
    const own = rm && rm.mockId === view.id ? rm : null;
    const status = view.status === "ready" ? "planned" : view.status;
    return {
      id: view.id, status, day: view.day, minutes: view.durationMin, predicted: view.predictedScore, score: view.score, rundeId: own?.rundeId ?? null,
      availableToday: own ? own.availableToday : status === "planned" && view.day !== null && dayNo(view.day) <= T,
    };
  }
  if (!rm || !rm.mockId) return null;
  const status: MockLine["status"] = rm.state === "open" ? "running" : rm.state === "done" ? (rm.actual === null ? "submitted" : "graded")
    : rm.state === "proposed" ? "proposed" : "planned";
  return { id: rm.mockId, status, day: rm.day, minutes, predicted: rm.predicted, score: rm.actual, rundeId: rm.rundeId, availableToday: rm.availableToday };
}

/** „Tag wählen“: a day from tomorrow to E−2 (the store refuses the rest, and any day that is no study day or a Klausur's eve),
 *  moved and pinned; a refused day keeps the picker open. */
function DayPicker({ mockId, min, max, de, onMoveMock }: { mockId: string; min: number; max: number; de: boolean; onMoveMock: ConceptExamPanelProps["onMoveMock"] }) {
  if (min > max) return null;
  return (
    <details className="group/day">
      <summary className={SUMMARY}>
        {de ? "Tag wählen" : "Pick a day"}
        <ChevronDownIcon aria-hidden className="ml-1 h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform duration-200 group-open/day:rotate-180" strokeWidth={2} />
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget, v = fieldOf(form, "day");
          if (!isIso(v) || dayNo(v) < min || dayNo(v) > max) return;
          void Promise.resolve(onMoveMock(mockId, v)).then((ok) => { if (ok !== false) done(form); });
        }}
        className="flex flex-wrap items-center gap-2 mt-1"
      >
        <input type="date" name="day" required min={isoOf(min)} max={isoOf(max)} aria-label={de ? "Tag der Probeklausur" : "Mock exam day"} className="input-inset h-11 px-3 text-base sm:text-[13px] tnum" />
        <button type="submit" className={SECONDARY}>{de ? "Speichern" : "Save"}</button>
      </form>
    </details>
  );
}

type MockHandlers = Pick<ConceptExamPanelProps, "onStartMock" | "onResumeMock" | "onAcceptMock" | "onMoveMock">;

function MockCard({ m, E, T, de, on }: { m: MockLine; E: number; T: number; de: boolean; on: MockHandlers }) {
  const lang = de ? "german" : "english";
  const day = m.day === null ? null : dayNo(m.day);
  const when = day === null ? null : dm(day, de);
  // the store starts, accepts and moves a mock only while its exam lies ahead (409 „state“ on the exam day)
  const ahead = E > T;
  const start = () => on.onStartMock({ mockId: m.id, day: m.day });
  const picker = <DayPicker mockId={m.id} min={T + 1} max={E - 2} de={de} onMoveMock={on.onMoveMock} />;
  const weekend = day !== null && [0, 6].includes(new Date(day * DAY_MS).getUTCDay());
  let line: string;
  let actions: ReactNode = null;
  if (m.status === "proposed") {
    line = de ? `Vorschlag: ${when ?? "—"}${weekend ? " (Wochenende)" : ""}` : `Suggestion: ${when ?? "—"}${weekend ? " (weekend)" : ""}`;
    if (ahead) actions = (
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => on.onAcceptMock(m.id)} className={SECONDARY}>{de ? "Übernehmen" : "Accept"}</button>
        {picker}
      </div>
    );
  } else if (m.status === "planned") {
    const length = m.minutes === null ? "" : de ? `${m.minutes} Min, ` : `${m.minutes} min, `;
    line = de ? `geplant für ${when ?? "—"} (${length}Klausurformat)` : `planned for ${when ?? "—"} (${length}exam format)`;
    if (ahead && m.availableToday) {
      actions = (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={start} className="btn-primary btn-md cursor-pointer w-full sm:w-auto">{de ? "Probeklausur starten" : "Start mock exam"}</button>
          {picker}
        </div>
      );
    } else if (ahead && day !== null && day > T) {
      actions = (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <button type="button" onClick={start} className={GHOST + " is-edge"}>{de ? "Jetzt schon starten" : "Start now anyway"}</button>
            {picker}
          </div>
          <p className="text-[12px] text-ink-400">{de ? "früher als geplant — die Prognose ist weniger aussagekräftig" : "earlier than planned — the forecast means less"}</p>
        </div>
      );
    }
  } else if (m.status === "running") {
    line = de ? "Probeklausur läuft" : "Mock exam in progress";
    if (m.rundeId) {
      const rundeId = m.rundeId;
      actions = <button type="button" onClick={() => on.onResumeMock(rundeId)} className="btn-primary btn-md cursor-pointer w-full sm:w-auto">{de ? "Probeklausur fortsetzen" : "Resume mock exam"}</button>;
    }
  } else if (m.status === "graded" && m.score !== null) {
    line = [`${de ? "Ergebnis" : "Result"} ${fmtPercent(m.score, lang)}`, ...(m.predicted === null ? [] : [`${de ? "Prognose" : "Forecast"} ${fmtPercent(m.predicted, lang)}`])].join(" · ");
  } else {
    line = de ? "Abgegeben — wird bewertet" : "Submitted — being graded";
    // its result reopens: an answer left ungraded holds it „vorläufig“ until „erneut bewerten“ there (bug sweep #41)
    if (m.rundeId) {
      const rundeId = m.rundeId;
      actions = <button type="button" onClick={() => on.onResumeMock(rundeId)} className={`${SECONDARY} w-full sm:w-auto`}>{de ? "Ergebnis ansehen" : "View result"}</button>;
    }
  }
  return (
    <div data-mock={m.status} className="rounded-[12px] border border-(--hairline-card) p-3.5 flex flex-col gap-2">
      <p className="caps-label">{de ? "Probeklausur" : "Mock exam"}</p>
      <p className="text-[13px] text-ink-900 tnum">{line}</p>
      {actions}
    </div>
  );
}

/* ── „Nachprüfung eintragen“ ── */

/** „Nachprüfung eintragen“: a resit date from tomorrow on, through the one exam path (D50; ModuleExams cannot be opened from outside). */
function ResitForm({ T, de, onAddExam }: { T: number; de: boolean; onAddExam: ConceptExamPanelProps["onAddExam"] }) {
  return (
    <details className="group/resit">
      <summary className={SUMMARY}>
        {de ? "Nachprüfung eintragen" : "Add a resit"}
        <ChevronDownIcon aria-hidden className="ml-1 h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform duration-200 group-open/resit:rotate-180" strokeWidth={2} />
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget, v = fieldOf(form, "date");
          if (!isIso(v) || dayNo(v) <= T) return;
          void onAddExam(de ? "Nachprüfung" : "Resit", v).then((ok) => { if (ok) done(form); });
        }}
        className="flex flex-wrap items-center gap-2 mt-1"
      >
        <input type="date" name="date" required min={isoOf(T + 1)} aria-label={de ? "Datum der Nachprüfung" : "Resit date"} className="input-inset h-11 px-3 text-base sm:text-[13px] tnum" />
        <button type="submit" className={SECONDARY}>{de ? "Eintragen" : "Add"}</button>
      </form>
    </details>
  );
}

/* ── one upcoming exam ── */

interface ExamEntry { examId: string; label: string; E: number; row: ExamReadinessRow | null; profile: ModuleProfile | null }

function ExamBlock({ x, T, mock, restPct, de, p }: { x: ExamEntry; T: number; mock: MockLine | null; restPct: string; de: boolean; p: ConceptExamPanelProps }) {
  const lang = de ? "german" : "english";
  const r = x.row;
  const teil = r?.teil ?? x.profile?.teil ?? 0;
  const lines: { key: string; text: string }[] = [];
  if (r) {
    const c = r.coverage;
    const cover = [
      c.t1Total > 0 ? (de ? `${c.t1Secure}/${c.t1Total} T1-Fakten sicher` : `${c.t1Secure}/${c.t1Total} T1 facts secure`) : "",
      c.kernTotal > 0 ? (de ? `${c.kernAtTarget}/${c.kernTotal} Kernkonzepte auf Zieltiefe` : `${c.kernAtTarget}/${c.kernTotal} core concepts at target depth`) : "",
      // [owner, 2026-11-01] none while his „Stimmt“ is off (`CONCEPT_POLICY.pictureTaps`): the night confirms them
      CONCEPT_POLICY.pictureTaps.on && c.figurePagesOpen > 0 ? (de ? `Abbildungsseiten ${c.figurePagesOpen} offen` : `figure pages ${c.figurePagesOpen} open`) : "",
    ].filter(Boolean).join(" · ");
    if (cover) lines.push({ key: "coverage", text: cover });
    const n = r.windowUnplaced;
    if (n > 0) {
      lines.push({ key: "unplaced", text: de
        ? `${n} ${n === 1 ? "Auffrischung fand" : "Auffrischungen fanden"} keinen freien Tag — mehr Zeit oder weniger Kern?`
        : `${n} ${n === 1 ? "refresh" : "refreshes"} found no free day — more time or a smaller core?` });
    }
    const s = r.sweepsMissed ?? 0;
    if (s > 0) {
      lines.push({ key: "sweeps", text: de
        ? `${s} ${s === 1 ? "Klausur-Wiederholung" : "Klausur-Wiederholungen"} nicht geschafft`
        : `${s} exam ${s === 1 ? "review" : "reviews"} not reached` });
    }
  }
  // „Altklausur auf Papier eintragen“: the profile linking this exam has „Altklausur vorhanden“ ticked
  const alt = x.profile?.hasAltklausur && x.profile.examId === x.examId ? x.profile : null;
  return (
    <article data-exam={x.examId} className="flex flex-col gap-3">
      <div>
        <p className="caps-label">{[x.label, teil === 1 ? (de ? "Teil I" : "Part I") : teil === 2 ? (de ? "Teil II" : "Part II") : ""].filter(Boolean).join(" · ")}</p>
        <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900 mt-0.5 tnum">{`${weekdayOf(x.E, de)}, ${dmy(x.E, de)} · ${inDays(x.E - T, de)}`}</p>
      </div>
      <Timeline E={x.E} mockDay={mock?.day ? dayNo(mock.day) : null} T={T} restPct={restPct} de={de} />
      {r && r.readiness !== null && (
        <p data-readiness="" className="text-[13px] text-ink-900 tnum flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            {de
              ? `Prognose zum Klausurtag: ${fmtPercent(r.readiness, lang)} deiner Kernfakten und -konzepte sitzen voraussichtlich`
              : `Forecast for exam day: ${fmtPercent(r.readiness, lang)} of your core facts and concepts are likely to hold`}
          </span>
          {r.projection?.estimate && (
            <span className="pill">{de ? "Schätzung" : "Estimate"}</span>
          )}
        </p>
      )}
      {lines.length > 0 && (
        <ul className="flex flex-col gap-1 text-[12.5px] text-ink-600 tnum">
          {lines.map((l) => <li key={l.key} data-line={l.key}>{l.text}</li>)}
        </ul>
      )}
      {mock && <MockCard m={mock} E={x.E} T={T} de={de} on={p} />}
      {alt && <ConceptPaperMockForm moduleCode={alt.moduleCode} teil={alt.teil} today={isoOf(T)} language={lang} onPaperMock={p.onPaperMock} />}
    </article>
  );
}

export interface ConceptExamPanelProps {
  module: ConceptModuleSummary;
  /** His profiles (`ProfilesData.profiles`, unfiltered): the panel keeps this module's (semester, subject); the rest tell a
   *  successor (a later semester's profile of the same code). */
  profiles: ModuleProfile[];
  /** His Exam rows (`ProfilesData.exams`): the panel keeps this module's. */
  examRows: ProfilesData["exams"];
  /** Readiness rows beside `module.exams`' (a row here wins by its exam). [2026-12-01] The profiles read sends none any
   *  more: the rows are the day view's, on the module (`library-sync.ts › withDayExams`). */
  readiness: ExamReadinessRow[];
  /** His app mocks (`ProfilesData.mocks`): each exam takes its own by `examId`. */
  mocks: MockView[];
  /** `ProfilesData.calibration`; null until the profiles read arrived — the panel reads that as „not loaded yet“. */
  calibration: ProfilesData["calibration"] | null;
  /** His study day as the server sends it (ISO yyyy-mm-dd): every day count and the timeline's „heute“ — no client clock. */
  today: string;
  language: string;
  /** The profiles are loading. */
  loading: boolean;
  /** The open profile form's key (one at a time): `profile.id`, or "new|<semester>|<subjectMain>|<teil>"
   *  (`ConceptProfileForm.tsx › newProfileKey`). */
  formOpen: string | null;
  drafts: Readonly<Record<string, ModuleProfile>>;
  saving: boolean;
  formError: string | null;
  /** Opens a profile form; `initial` becomes its draft unless one was kept (`useConceptProfiles › openForm`). */
  onOpenForm: (key: string, initial: ModuleProfile) => void;
  onCloseForm: () => void;
  onDraft: (key: string, p: ModuleProfile) => void;
  onSaveProfile: (key: string, confirm: boolean) => void;
  onConfirmProfile: (id: string) => void;
  onAddExam: (label: string, dateISO: string) => Promise<boolean>;
  onUpdateExam: (id: string, label: string, dateISO: string) => Promise<boolean>;
  onDeleteExam: (id: string) => Promise<boolean>;
  /** The forecast screen first (`day`: the mock's planned day, for the early-start note). */
  onStartMock: (t: { mockId: string; day: string | null }) => void;
  onResumeMock: (rundeId: string) => void;
  onAcceptMock: (id: string) => void;
  /** „Tag wählen“ (`useConceptMock › move`): false = refused, the picker stays open. */
  onMoveMock: (id: string, day: string) => Promise<boolean> | void;
  /** An Altklausur written on paper (`ProfilesRequest` „paper_mock“: the code and Teil of the profile that links the
   *  exam, as the store looks it up); true empties the form. */
  onPaperMock: (p: { moduleCode: string; teil: 0 | 1 | 2; date: string; predicted: number; actual: number }) => Promise<boolean> | void;
  /** „Nochmal laden“ after the profiles read failed (`useConceptProfiles › load`). */
  onReload?: () => void;
}

export function ConceptExamPanel(props: ConceptExamPanelProps) {
  const { module, profiles, examRows, readiness, mocks, calibration, today, language, loading } = props;
  const de = language !== "english"; // German unless the account is English
  const lang = de ? "german" : "english";
  const T = dayNo(today.slice(0, 10));
  const mine = (x: { semester: number; subjectMain: string }) => x.semester === module.semester && x.subjectMain === module.subjectMain;
  const stored = profiles.filter(mine).sort((a, b) => a.teil - b.teil);
  const exams = examRows.filter(mine).sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
  // the profiles read arrived (it always carries the calibration); until then the summary's readiness rows stand in, and
  // the exam dates and profiles stay closed (an empty list there would invite a second Exam row or profile)
  const loaded = calibration !== null || profiles.length > 0 || examRows.length > 0;
  const rows = new Map<string, ExamReadinessRow>();
  for (const r of [...module.exams, ...readiness.filter(mine)]) rows.set(r.examId, r);
  const linked = (examId: string) => stored.find((s) => s.examId === examId) ?? null;

  // upcoming: his Exam rows from today on — until they load, the summary's readiness rows
  const upcoming: ExamEntry[] = exams.filter((e) => dayNo(e.date) >= T).map((e) => ({ examId: e.id, label: e.label, E: dayNo(e.date), row: rows.get(e.id) ?? null, profile: linked(e.id) }));
  if (!loaded) {
    for (const r of rows.values()) if (dayNo(r.date) >= T) upcoming.push({ examId: r.examId, label: r.label, E: dayNo(r.date), row: r, profile: null });
  }
  upcoming.sort((a, b) => a.E - b.E || a.label.localeCompare(b.label));

  // the module after its exams: resting (75 %, a successor's 85 %), or Teil I kept for an open Teil II
  const passed = (s: ModuleProfile | undefined) => !!s?.examId && exams.some((e) => e.id === s.examId && dayNo(e.date) < T);
  const teil1 = stored.find((s) => s.teil === 1), teil2 = stored.find((s) => s.teil === 2);
  const teil1Kept = !!teil1 && !!teil2 && passed(teil1) && !passed(teil2);
  const dormant = loaded ? exams.length > 0 && exams.every((e) => dayNo(e.date) < T) : module.dormant;
  // the server reads a successor off the profile linking an exam (`src/lib/concepts/concept-memory-events.ts › DialModule`)
  const moduleSuccessor = stored.some((s) => !!s.examId && exams.some((e) => e.id === s.examId) && hasSuccessor(s, profiles));
  const pct = (successor: boolean) => fmtPercent(restTarget(successor), lang);

  // a new profile links the module's one upcoming exam no profile links
  const unlinked = upcoming.filter((u) => !linked(u.examId));

  return (
    <div className="flex flex-col gap-6">
      {!loaded && loading && <p role="status" className="text-[12.5px] text-ink-400">{de ? "Prüfung und Profil werden geladen …" : "Loading exam and profile …"}</p>}
      {!loaded && !loading && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 text-[12.5px] text-ink-600">
          <span>{de ? "Prüfungstermine und Profil ließen sich nicht laden." : "Couldn't load the exam dates and profile."}</span>
          {props.onReload && <button type="button" onClick={props.onReload} className={GHOST}>{de ? "Nochmal laden" : "Try again"}</button>}
        </div>
      )}
      {loaded && (
        <div className="rounded-[12px] overflow-hidden border border-(--hairline-card) [&>div]:border-b-0">
          <ModuleExams exams={exams} language={lang} onAdd={props.onAddExam} onUpdate={props.onUpdateExam} onDelete={props.onDeleteExam} stack />
        </div>
      )}

      {upcoming.map((x) => {
        // as the server reads them: the profile linking the exam sets the mock's minutes (else the default) and the rest target
        const mock = mockLineOf(mocks.find((m) => m.examId === x.examId), x.row, loaded ? x.profile?.durationMin ?? P.mock.defaultMinutes : null, T);
        return <ExamBlock key={x.examId} x={x} T={T} mock={mock} restPct={pct(!!x.profile && hasSuccessor(x.profile, profiles))} de={de} p={props} />;
      })}

      {teil1Kept && (
        <p data-rest="teil1" className="text-[13px] text-ink-900 tnum">
          {de ? `Teil I bleibt für Teil II aktiv (Ziel ${pct(true)}).` : `Part I stays active for Part II (target ${pct(true)}).`}
        </p>
      )}
      {dormant && !teil1Kept && (
        <div data-rest="dormant" className="flex flex-col gap-1">
          <p className="text-[13px] text-ink-900 tnum">
            {de ? `Klausur geschrieben — das Modul ruht (Ziel ${pct(moduleSuccessor)}).` : `Exam written — module is dormant (target ${pct(moduleSuccessor)}).`}
          </p>
          <ResitForm T={T} de={de} onAddExam={props.onAddExam} />
        </div>
      )}

      {loaded && <ConceptProfileList {...props} stored={stored} examRows={exams} defaultExamId={unlinked.length === 1 ? unlinked[0].examId : null} />}

      <ConceptCalibration calibration={calibration} moduleCode={module.moduleCode} language={language} />
    </div>
  );
}
