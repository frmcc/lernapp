"use client";
// ConceptModuleCard: one module of the team library — name, Teil, exam and „ruht“ chips, the Teil II line, the missing-profile banner,
// „Prüfung & Profil“, „Zusammenhänge“ (ConceptGraph, its „{n} offen“ badge; P15), „Vorlesungen“, „Übungsblatt hinzufügen“
// (ConceptSheetUpload, a module with a known procedure), the Nachbauen of its ladder lectures and, with NotebookLM on, its port
// (ModuleNotebookRow); scrolls into view when the day lands on it (a merge line's way here also lands the keyboard focus).
// „Alle nachbauen“ and the NotebookLM buttons never leave the focus on the page body. [owner, 2026-11-01] With its host's props,
// „Nur T1“: a chip while on and the switch under „Lernumfang“ in „Prüfung & Profil“ (ConceptScopeSwitch.tsx › T1OnlySwitch); without them the markup is today's.
// [owner, 2026-11-11] „Nur Kontrollfragen“ and „Nur Folien-Hinweise“: the same switch below it (`kind`), each with its chip.
// [owner, 2026-11-24] „Modul pausieren“: the same switch above them all, its chip „Pausiert“.
// [owner, 2026-11-18] With `onToggleOpen` its count is a button that folds the card to its header band (the whole band
// answers it); with `order` „Vorlesungen“ offers „Reihenfolge ändern“ (ConceptLectureOrder) where it has two or more uploads.
// [owner, 2026-11-24] The module page is gone: the name is a heading, no link. With `rename` a pencil beside it opens the
// inline rename form (ConceptModuleRename.tsx › ModuleRenameForm) in the name's place.

import { useEffect, useRef, type ReactNode } from "react";
import { AcademicCapIcon, ChevronDownIcon, PencilIcon } from "@heroicons/react/24/outline";
import { ConceptGraph } from "@/components/concepts/ConceptGraph";
import { LectureOrderBar, LectureOrderList } from "@/components/concepts/ConceptLectureOrder";
import { ConceptTeamLectureRow, buildOf, type LectureRows } from "@/components/concepts/ConceptLectureRow";
import { ModuleRenameForm, type ModuleRenameProps } from "@/components/concepts/ConceptModuleRename";
import { ModuleNotebookRow } from "@/components/concepts/ConceptNotebookParts";
import { T1OnlySwitch, sprintNote } from "@/components/concepts/ConceptScopeSwitch";
import { ConceptSeminarRow } from "@/components/concepts/ConceptSeminarRow";
import { ConceptSheetUpload } from "@/components/concepts/ConceptSheetUpload";
import type { ConceptNotebooksHost } from "@/hooks/useConceptNotebooks";
import type { SheetHost } from "@/hooks/useConceptSheetUpload";
import { moduleLabel } from "@/lib/concepts/concept-labels";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { moduleCardFocusHomes, moduleKeyOf } from "@/lib/concepts/library-sync";
import { fmtPercent } from "@/lib/ui/format";
import type { SprintState } from "@/lib/concepts/study-views";
import type { ConceptLectureSummary, ConceptModuleSummary, ModuleSection } from "@/lib/concepts/library-views";

const ROMAN: Record<1 | 2, string> = { 1: "I", 2: "II" };
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** „20.11.“ / "20 Nov" of an ISO day (`ConceptModuleSummary.backfill.until`), read from its string: no time zone, no clock. */
function dayMonth(iso: string, de: boolean): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return de ? `${m[3]}.${m[2]}.` : `${Number(m[3])} ${MONTHS_EN[Number(m[2]) - 1] ?? m[2]}`;
}

/** The nearest exam's chip from the server's day count, in the words of `src/lib/reviews/exam-dates.ts › examCountdownLabel`:
 *  „Klausur heute“, „Klausur morgen“, „Klausur in {d} T.“ (the rows start today, so no exam lies behind). */
/** The chip of a past module (`concept-past.ts`): what of it still comes up. */
function pastChip(past: "kern" | "t1", de: boolean): string {
  if (past === "t1") return de ? "Vergangen · Kern und T1" : "Past · core and T1";
  return de ? "Vergangen · nur Kern" : "Past · core only";
}
function examCountdown(days: number, de: boolean): string {
  if (days <= 0) return de ? "Klausur heute" : "Exam today";
  if (days === 1) return de ? "Klausur morgen" : "Exam tomorrow";
  return de ? `Klausur in ${days} T.` : `Exam in ${days} d`;
}

/** A section's header row: it opens and closes the section (the hook keeps which are open); `controls` names the open panel,
 *  `badge` an accent count beside its title, `tap` its `data-tap` key (the graph's last focus home). */
function SectionToggle({ open, controls, title, onToggle, badge, tap }: { open: boolean; controls: string; title: string; onToggle: () => void; badge?: string; tap?: string }) {
  return (
    <button
      type="button"
      data-tap={tap}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={onToggle}
      // full width in a clipping card: the keyboard ring sits inside, and as the card's last row it rounds with its corners
      className="w-full flex items-center gap-2.5 px-5 py-3 border-t border-(--hairline-card) text-left cursor-pointer press-row focus-visible:outline-offset-[-2px] last:rounded-b-[17px]"
    >
      <span className="caps-label flex-1">{title}</span>
      {badge && <span className="pill pill-accent tnum shrink-0">{badge}</span>}
      <ChevronDownIcon className={`w-3.5 h-3.5 text-ink-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
    </button>
  );
}

export interface ConceptModuleCardProps {
  module: ConceptModuleSummary;
  /** Its lectures, newest first (the summary's order). */
  lectures: ConceptLectureSummary[];
  language: string;
  /** Which of its sections are open („Vorlesungen“ by default, the hook's state). `graph` absent: the host has no module graph,
   *  and the card no „Zusammenhänge“. */
  sections: { exam: boolean; graph?: boolean; lectures: boolean };
  onSection: (section: ModuleSection, open: boolean) => void;
  /** The day's exam strip or a tap landed on this module: the card scrolls into view as this turns true. */
  focused: boolean;
  /** [P15 review r2 RQ-03] As `focused` turns true, the `data-tap` key of the control that takes the keyboard focus while no
   *  control has it (`library-sync.ts › landingTap`: a merge line's „Zusammenhänge“ row), else the module's heading; absent:
   *  the focus stays where it is. */
  landOn?: string;
  /** „Prüfung & Profil“ (the exam panel), rendered while that section is open; absent = no such section. */
  exam?: ReactNode;
  /** „Alle nachbauen ({n})“: the Nachbauen of every ladder lecture of the module. */
  onRebuildAll: () => void;
  /** The missing-profile banner's „Profil ausfüllen“. */
  onFillProfile: () => void;
  /** NotebookLM (`useConceptNotebooks`): the row „NotebookLM · {r} von {m} Vorlesungen“ and its port; absent or null: no row. */
  notebooks?: ConceptNotebooksHost | null;
  rows: LectureRows;
  /** „Übungsblatt hinzufügen“'s and „Zusammenhänge“' host — the balance, the credits modal, the deck and the library read anew
   *  (`useConceptDesk.ts`' library bundle); absent: the sections still send, nothing is read anew. */
  sheetHost?: SheetHost;
  /** [owner, 2026-11-05] „Seminare“: the module's seminars (ConceptSeminarRow) once it has a team lecture (one still being
   *  built: the section says why nothing maps yet), read anew through `sheetHost`; absent or false: no row. */
  seminars?: boolean;
  /** [owner, 2026-11-24] „Umbenennen“ (`useModuleRename`): `onOpen` behind the pencil beside the name; `form` while this
   *  card is being renamed (the form stands in the name's place); absent: no pencil, the name alone. */
  rename?: { onOpen: () => void; form: ModuleRenameProps | null };
  /** [owner, 2026-11-01] „Nur T1“ is on (the summary's `t1Only`): the chip „Nur T1“; absent or false: none. */
  t1Only?: boolean;
  /** His tap on „Nur T1 lernen“ (a switch under „Lernumfang“ in „Prüfung & Profil“); absent: no switch. */
  onT1Only?: (on: boolean) => void;
  /** The tap is being saved: the switch reads busy and ignores taps. */
  t1OnlyBusy?: boolean;
  /** [owner, 2026-11-11] „Nur Kontrollfragen“ is on (the summary's `focusOnly`): its chip; absent or false: none. */
  focusOnly?: boolean;
  /** His tap on „Nur Kontrollfragen lernen“ (below „Nur T1 lernen“; busy with it); absent: no switch. */
  onFocusOnly?: (on: boolean) => void;
  /** [owner, 2026-11-11] „Nur Folien-Hinweise“ is on (the summary's `goalsOnly`): its chip; its switch as the one above. */
  goalsOnly?: boolean;
  onGoalsOnly?: (on: boolean) => void;
  /** [owner, 2026-11-24] „Modul pausieren“ is on (the summary's `paused`): the chip „Pausiert“; its switch above the others. */
  paused?: boolean;
  onPaused?: (on: boolean) => void;
  /** [owner, 2026-11-28] „Aufholen“ is on (the summary's `catchUp`): the chip „Aufholen“; its switch below the pause.
   *  `parked`: the units the night parked unasked (the summary's `parked`) — the switch's line says how many come back. */
  catchUp?: boolean;
  onCatchUp?: (on: boolean) => void;
  parked?: number;
  /** [owner, 2026-12-29] „Klausur-Sprint“ is on, with its phase (the summary's `sprint`): the chip „Klausur-Sprint“; its switch
   *  below „Aufholen“, the switch's line says when it starts. Absent: off. */
  sprint?: SprintState;
  onSprint?: (on: boolean) => void;
  /** [owner, 2026-11-17] His tap on „Prüffragen der Folien nachlesen“ for every lecture of the module (below the switches;
   *  busy with them); absent: no button. */
  onReadDecks?: () => void;
  /** [owner, 2026-11-18] Unfolded (`useLibraryFold`): false shows the header band alone. */
  open?: boolean;
  /** His tap on the count („{n} Vorlesungen“ ⌄) folds or unfolds the card; absent: no fold, today's markup. */
  onToggleOpen?: () => void;
  /** [owner, 2026-11-18] His order of its lectures (`useLectureOrder`): `on` lists its uploads with ↑ ↓ in place of the rows,
   *  `onMove` moves one by one place (1: toward the newest); absent: no „Reihenfolge ändern“, today's markup. */
  order?: { on: boolean; onToggle: () => void; onMove: (uploadId: string, by: 1 | -1) => void };
}

export function ConceptModuleCard({
  module: m, lectures, language, sections, onSection, focused, landOn, exam, onRebuildAll, onFillProfile, notebooks, rows, sheetHost, seminars, rename, t1Only, onT1Only, t1OnlyBusy, focusOnly, onFocusOnly, goalsOnly, onGoalsOnly, onReadDecks,
  open, onToggleOpen, order, paused, onPaused, catchUp, onCatchUp, parked, sprint, onSprint,
}: ConceptModuleCardProps) {
  const de = language !== "english"; // German unless the account is English
  const ref = useRef<HTMLElement>(null);
  // MO-16: smooth unless he asked for reduced motion. Only when the focus turns to this card, so a later poll leaves the page alone.
  // A merge line's way here (`landOn`) lands the keyboard focus too, where no control has it: the day view it came from is gone.
  useEffect(() => {
    if (!focused) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = ref.current, doc = root?.ownerDocument, active = doc?.activeElement;
    root?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    if (!landOn || !root || !doc || (active && active !== doc.body && active.tagName !== "MAIN")) return;
    for (const key of [landOn, "module-heading"]) {
      const home = root.querySelector<HTMLElement>(`[data-tap="${key}"]`);
      home?.focus({ preventScroll: true });
      if (home && doc.activeElement === home) return;
    }
  }, [focused, landOn]);
  // The focus (P13 OPEN (13), the lecture detail's VIS13-1 pattern): the `data-tap` key of the control that has it or was just
  // tapped, null once it left the card by his hand. A render that took that control away — „Alle nachbauen“ once its rebuild
  // started, a NotebookLM button (its row's or a lecture row's) once pressed — hands the focus to the first of its homes that
  // takes it (`library-sync.ts › moduleCardFocusHomes`), so his next Tab goes on from there; a row's other keys, a detail's or
  // the sheet section's have homes of their own. No record or no document: nothing.
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    const lost = focusKey.current, root = ref.current, doc = root?.ownerDocument, active = doc?.activeElement;
    if (lost === null || !root || !doc || (active && active !== doc.body && active.tagName !== "MAIN")) return;
    for (const key of moduleCardFocusHomes(lost)) {
      const home = root.querySelector<HTMLElement>(`[data-tap="${key}"]`);
      home?.focus({ preventScroll: true });
      if (home && doc.activeElement === home) return; // one that cannot take the focus is passed over
    }
  });

  // the module as „{code} {name}“, its name alone where the code is derived (VIS11-1)
  const name = moduleLabel(m.moduleCode, m.moduleName);
  // the sections' DOM ids: letters of any script kept (an umlaut is no separator), every other run one "-"
  const base = `concept-module-${m.semester}-${m.subjectMain.replace(/[^\p{L}\p{N}]+/gu, "-")}`;
  const teile = [...new Set(m.exams.map((e) => e.teil))].filter((t): t is 1 | 2 => t === 1 || t === 2).sort();
  const nearest = m.exams.reduce<ConceptModuleSummary["exams"][number] | null>((a, e) => (!a || e.daysUntil < a.daysUntil ? e : a), null);
  const lectureCount = de ? (m.lectureCount === 1 ? "Vorlesung" : "Vorlesungen") : (m.lectureCount === 1 ? "lecture" : "lectures");
  const target = fmtPercent(CONCEPT_POLICY.memory.successorTarget * 100, de ? "german" : "english");
  const until = m.backfill?.until ? dayMonth(m.backfill.until, de) : null;
  // „Was du lernst“ once per build run: an upload's topics share one run and one studied view.
  const runs = new Set<string>();
  const firstOfRun = (l: ConceptLectureSummary) => {
    const runId = buildOf(rows, l)?.runId;
    if (!runId) return true;
    if (runs.has(runId)) return false;
    runs.add(runId);
    return true;
  };
  // [owner, 2026-11-18] folded to its header band (a host with `onToggleOpen` only; without one the card is always whole)
  const folded = !!onToggleOpen && !open;
  // his order only where there is one to change: two or more uploads
  const orderable = !!order && new Set(lectures.map((l) => l.uploadId)).size > 1;
  return (
    <section
      ref={ref}
      aria-label={name}
      className="card-surface overflow-hidden mb-3 scroll-mt-4"
      onFocus={(e) => { focusKey.current = e.target.getAttribute("data-tap") ?? ""; }}
      onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) focusKey.current = null; }}
      // a tap also where a press does not focus its button (Safari)
      onClick={(e) => { const b = (e.target as Element).closest("button"); if (b) focusKey.current = b.getAttribute("data-tap") ?? ""; }}
    >
      <div className="px-5 py-3 bg-paper-0 relative has-[[data-tap=module-fold]:hover]:bg-(--paper-hover)">
        <div className="flex items-center gap-2.5">
          <AcademicCapIcon className="w-4 h-4 text-(--icon-folder) shrink-0" strokeWidth={1.6} />
          {rename?.form ? <ModuleRenameForm {...rename.form} de={de} id={`${base}-rename-error`} /> : (
            <>
              <h2 data-tap="module-heading" tabIndex={-1} className="text-[15px] font-semibold tracking-[-0.01em] font-sans text-ink-900 min-w-0 truncate outline-none">{name}</h2>
              {rename && (
                // above the band's stretched fold button (z-[1])
                <button type="button" data-tap="module-rename" onClick={rename.onOpen} aria-label={de ? `${name} umbenennen` : `Rename ${name}`}
                  className="btn-ghost-icon tap-target relative z-[1] -my-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center !rounded-full">
                  <PencilIcon aria-hidden className="h-3.5 w-3.5" strokeWidth={1.7} />
                </button>
              )}
              <span className="flex-1" />
            </>
          )}
          {onToggleOpen ? (
            // the count folds and unfolds the card; stretched over the whole header band (an ::after), under the pencil and the form
            <button
              type="button"
              data-tap="module-fold"
              aria-expanded={!folded}
              onClick={onToggleOpen}
              className={`tap-target -my-1 shrink-0 inline-flex items-center gap-1 rounded-[10px] px-2 py-1 text-[11px] text-ink-400 font-medium tnum hover:text-ink-900 transition-colors cursor-pointer outline-none after:absolute after:inset-0 after:rounded-t-[17px]${folded ? " after:rounded-b-[17px]" : ""} after:content-[''] focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-(--focus-ring)`}
            >
              {m.lectureCount} {lectureCount}
              <ChevronDownIcon aria-hidden className={`w-3.5 h-3.5 shrink-0 transition-transform ${folded ? "" : "rotate-180"}`} strokeWidth={2} />
            </button>
          ) : (
            <span className="text-[11px] text-ink-400 font-medium tnum shrink-0">{m.lectureCount} {lectureCount}</span>
          )}
        </div>
        {/* a missing profile is said once, by the banner below with its „Profil ausfüllen“ */}
        {(teile.length > 0 || nearest || m.dormant || m.past || t1Only || focusOnly || goalsOnly || paused || catchUp || sprint) && (
          <div className="mt-2 pl-[26px] flex flex-wrap gap-1.5">
            {teile.map((t) => <span key={t} className="pill">{de ? `Teil ${ROMAN[t]}` : `Part ${ROMAN[t]}`}</span>)}
            {nearest && <span className="pill tnum">{examCountdown(nearest.daysUntil, de)}</span>}
            {paused && <span className="pill">{de ? "Pausiert" : "Paused"}</span>}
            {catchUp && <span className="pill">{de ? "Aufholen" : "Catching up"}</span>}
            {sprint && <span className="pill">{de ? "Klausur-Sprint" : "Exam sprint"}</span>}
            {m.past ? <span className="pill" title={de ? "Die Klausur ist vorbei: Nur die Kernkonzepte kommen noch in deine Runden." : "The exam is over: only the core concepts still come up."}>{pastChip(m.past, de)}</span>
              : m.dormant && <span className="pill">{de ? "ruht" : "dormant"}</span>}
            {t1Only && <span className="pill">{de ? "Nur T1" : "T1 only"}</span>}
            {focusOnly && <span className="pill">{de ? "Nur Kontrollfragen" : "Check questions only"}</span>}
            {goalsOnly && <span className="pill">{de ? "Nur Folien-Hinweise" : "Slide cues only"}</span>}
          </div>
        )}
        {m.predecessor && (
          <p className="mt-2 pl-[26px] text-[12.5px] leading-snug text-ink-600 tnum">
            {de
              ? `baut auf Teil I (Semester ${m.predecessor.semester}) auf — ${m.predecessor.activeFacts} ${m.predecessor.activeFacts === 1 ? "Fakt bleibt" : "Fakten bleiben"} aktiv (Ziel ${target})`
              : `builds on Part I (semester ${m.predecessor.semester}) — ${m.predecessor.activeFacts} ${m.predecessor.activeFacts === 1 ? "fact stays" : "facts stay"} active (target ${target})`}
          </p>
        )}
      </div>

      {!folded && (
        <>
        {m.profile === "missing" && (
          <div className="px-5 py-3 border-t border-(--hairline-card) flex flex-col sm:flex-row sm:items-center gap-2.5">
            <p className="flex-1 min-w-0 text-[13px] leading-snug text-ink-600">
              {de ? `Für ${name} fehlt das Klausurprofil — bis dahin übst du im Standardformat.` : `No exam profile for ${name} yet — you practise in the default format until then.`}
            </p>
            <button type="button" onClick={onFillProfile} className="btn-secondary btn-sm cursor-pointer whitespace-nowrap self-start sm:self-auto">
              {de ? "Profil ausfüllen" : "Fill in profile"}
            </button>
          </div>
        )}

        {(m.backfillable > 0 || until) && (
          <div className="px-5 py-3 border-t border-(--hairline-card) flex flex-wrap items-center gap-x-4 gap-y-2">
            {m.backfillable > 0 && (
              <button type="button" data-tap="rebuild-all" onClick={onRebuildAll} className="btn-secondary btn-sm cursor-pointer whitespace-nowrap tnum">
                {de ? `Alle nachbauen (${m.backfillable})` : `Rebuild all (${m.backfillable})`}
              </button>
            )}
            {until && (
              <p data-tap="backfill-until" tabIndex={-1} className="text-[12.5px] text-ink-600 tnum outline-none">
                {de ? `Nachhol-Plan: fertig bis ${until}` : `Catch-up plan: done by ${until}`}
              </p>
            )}
          </div>
        )}

        {/* the lectures it renders that have an original: one notebook each, titled as the lecture */}
        {notebooks && (
          <ModuleNotebookRow
            lectureIds={lectures.filter((l) => l.hasSource).map((l) => l.id)}
            lectures={notebooks.lectures}
            videos={notebooks.videos}
            busy={notebooks.busy.has(`module:${moduleKeyOf(m)}`)}
            cancelBusy={notebooks.busy.has(`cancel:${moduleKeyOf(m)}`)}
            onPort={(ids) => notebooks.portLectures(ids, `module:${moduleKeyOf(m)}`)}
            onCancel={(ids) => notebooks.cancel(ids, `cancel:${moduleKeyOf(m)}`)}
            onResume={(ids) => notebooks.resume(ids, `cancel:${moduleKeyOf(m)}`)}
            language={language}
          />
        )}

        {exam !== undefined && (
          <>
            <SectionToggle open={sections.exam} controls={`${base}-exam`} title={de ? "Prüfung & Profil" : "Exam & profile"} onToggle={() => onSection("exam", !sections.exam)} />
            {sections.exam && (
              <div id={`${base}-exam`} className="px-5 pb-5 pt-1">
                {exam}
                {/* His scope switches, below the exam they serve [2026-12-30]: stacked above it, a tap on an exam opened on
                    two phone screens of them. */}
                {(onPaused || onCatchUp || onSprint || onT1Only || onFocusOnly || onGoalsOnly || onReadDecks) && (
                  <div role="group" aria-labelledby={`${base}-scope`} className="mt-6 pt-5 border-t border-(--hairline-card) [&>:last-child]:mb-0 [&>:last-child]:pb-0 [&>:last-child]:border-b-0">
                    <p id={`${base}-scope`} className="caps-label mb-2">{de ? "Lernumfang" : "Study scope"}</p>
                  {onPaused && <T1OnlySwitch kind="paused" on={!!paused} busy={!!t1OnlyBusy} onChange={onPaused} de={de} base={base} />}
                  {onCatchUp && (
                    <T1OnlySwitch
                      kind="catchUp" on={!!catchUp} busy={!!t1OnlyBusy} onChange={onCatchUp} de={de} base={base}
                      note={!parked ? undefined : catchUp
                        ? (de ? `${parked} geparkte Fakten sind noch nicht zurück — aus- und wieder einschalten holt sie.` : `${parked} parked facts are not back yet — switch it off and on again to bring them back.`)
                        : (de ? `${parked === 1 ? "1 geparkter Fakt kommt" : `${parked} geparkte Fakten kommen`} beim Einschalten zurück.` : `${parked === 1 ? "1 parked fact returns" : `${parked} parked facts return`} when you switch it on.`)}
                    />
                  )}
                  {onSprint && <T1OnlySwitch kind="sprint" on={!!sprint} busy={!!t1OnlyBusy} onChange={onSprint} de={de} base={base} note={sprint && sprintNote(sprint, !!paused, de)} />}
                  {onT1Only && <T1OnlySwitch on={!!t1Only} busy={!!t1OnlyBusy} onChange={onT1Only} de={de} base={base} />}
                  {onFocusOnly && <T1OnlySwitch kind="focus" on={!!focusOnly} busy={!!t1OnlyBusy} onChange={onFocusOnly} de={de} base={base} />}
                  {onGoalsOnly && <T1OnlySwitch kind="goals" on={!!goalsOnly} busy={!!t1OnlyBusy} onChange={onGoalsOnly} de={de} base={base} />}
                  {onReadDecks && (
                    <div className="mb-3 pb-3 border-b border-(--hairline-card)">
                      <button
                        type="button"
                        data-tap="decks-read"
                        aria-disabled={t1OnlyBusy || undefined}
                        aria-busy={t1OnlyBusy || undefined}
                        onClick={() => { if (!t1OnlyBusy) onReadDecks(); }}
                        className={`btn-secondary btn-sm cursor-pointer whitespace-nowrap ${t1OnlyBusy ? "opacity-60" : ""}`}
                      >
                        {de ? "Prüffragen der Folien nachlesen" : "Read the slides' check questions"}
                      </button>
                      <p className="mt-2 px-1 text-[12.5px] leading-snug text-ink-600">
                        {de
                          ? "Liest die Folien jeder Vorlesung dieses Moduls noch einmal und behandelt die Prüffragen des Dozenten — auch Reflexions- und Lernkontrollfragen — wie angehängte Kontrollfragen. Drei KI-Aufrufe je Vorlesung; schon gelesene werden übersprungen."
                          : "Reads the slides of every lecture of this module once more and treats the lecturer's check questions — reflection and review questions too — like attached check questions. Three AI calls a lecture; those read already are skipped."}
                      </p>
                    </div>
                  )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {sections.graph !== undefined && (
          <>
            <SectionToggle
              open={sections.graph}
              controls={`${base}-graph`}
              title={de ? "Zusammenhänge" : "Connections"}
              onToggle={() => onSection("graph", !sections.graph)}
              badge={m.openProposals > 0 ? (de ? `${m.openProposals} offen` : `${m.openProposals} open`) : undefined}
              tap="graph:toggle"
            />
            {sections.graph && (
              <div id={`${base}-graph`} className="px-5 pb-5 pt-1">
                <ConceptGraph moduleCode={m.moduleCode} language={language} host={sheetHost} base={base} />
              </div>
            )}
          </>
        )}

        <SectionToggle open={sections.lectures} controls={`${base}-lectures`} title={de ? "Vorlesungen" : "Lectures"} onToggle={() => onSection("lectures", !sections.lectures)} />
        {sections.lectures && (
          <div id={`${base}-lectures`} className="border-t border-(--hairline-card)">
            {orderable && <LectureOrderBar on={order.on} onToggle={order.onToggle} language={language} />}
            {orderable && order.on ? <LectureOrderList lectures={lectures} onMove={order.onMove} language={language} /> : lectures.map((l) => (
              <ConceptTeamLectureRow
                key={l.id}
                lecture={l}
                uploadTopics={lectures.filter((x) => x.uploadId === l.uploadId).length}
                language={language}
                rows={rows}
                showStudied={firstOfRun(l)}
              />
            ))}
          </div>
        )}

        {seminars && lectures.some((l) => l.generation === "team") && (
          <ConceptSeminarRow semester={m.semester} subjectMain={m.subjectMain} language={language} host={sheetHost} last={!((m.procedures ?? 0) > 0)} />
        )}
        {(m.procedures ?? 0) > 0 && <ConceptSheetUpload module={m} language={language} sheetHost={sheetHost} />}
        </>
      )}
    </section>
  );
}
