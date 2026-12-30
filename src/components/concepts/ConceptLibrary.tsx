"use client";
// ConceptLibrary: the Bibliothek tab under the concepts grant — reading library, semester → module → lecture, concept rows, classic-library switch, empty state;
// engine "team": semester → one ConceptModuleCard per module with its exam panel (ConceptExamPanel), its „Zusammenhänge“ (only while `CONCEPT_POLICY.connections.on`), its team lecture rows, its „Seminare“ and „Übungsblatt hinzufügen“;
// with NotebookLM on (`notebooks`) a module's and a lecture's port to NotebookLM and the videos (ConceptNotebookParts).

import { useMemo } from "react";
import { AcademicCapIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { ConceptExamPanel } from "@/components/concepts/ConceptExamPanel";
import { ConceptLectureRow, type LectureRows } from "@/components/concepts/ConceptLectureRow";
import { ConceptModuleCard } from "@/components/concepts/ConceptModuleCard";
import { newProfileDraft, newProfileKey } from "@/components/concepts/ConceptProfileForm";
import ReadingLibraryPanel from "@/components/reading/ReadingLibraryPanel";
import { studyDayIso, type ConceptLectureView, type ConceptTeamLibraryData } from "@/lib/concepts/concept-contract";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { rowsInOrder } from "@/lib/concepts/lecture-order-view";
import { focusedModuleKey, landingTap, moduleKeyOf, sectionOpen } from "@/lib/concepts/library-sync";
import type { ConceptModuleSummary } from "@/lib/concepts/library-views";
import type { ConceptLibraryBundle } from "@/hooks/useConceptDesk";

export interface ConceptLibraryProps {
  /** The library hook's fields plus the queue's controls (the rows' badges) and the mock's (the exam panel). */
  conceptLibrary: ConceptLibraryBundle;
  language: string;
  /** The Abendkapitel book library sits on top, as in LibraryTab: the shell is shared,
   *  so a v2 account keeps it (docs/concepts.md §7). */
  dailyReadingGranted: boolean;
  /** The settings' semester, which the sidebar's header names („Semester N“) only from md up, expanded and outside Fokusmodus
   *  (`AppSidebar.tsx`): a team library's lone semester that is this one drops its rule just there. Unset: every rule shows. */
  currentSemester?: number;
}

/** semester → module (subjectMain) → lectures, newest lecture first. */
function groupLectures(lectures: ConceptLectureView[]): Map<number, Map<string, ConceptLectureView[]>> {
  const bySemester = new Map<number, Map<string, ConceptLectureView[]>>();
  const sorted = [...lectures].sort((a, b) => {
    if (a.semester !== b.semester) return a.semester - b.semester;
    if (a.subjectMain !== b.subjectMain) return a.subjectMain.localeCompare(b.subjectMain);
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  for (const lecture of sorted) {
    if (!bySemester.has(lecture.semester)) bySemester.set(lecture.semester, new Map());
    const byModule = bySemester.get(lecture.semester)!;
    if (!byModule.has(lecture.subjectMain)) byModule.set(lecture.subjectMain, []);
    byModule.get(lecture.subjectMain)!.push(lecture);
  }
  return bySemester;
}

/** The tab's header under both engines: „Archiv“, „Deine Bibliothek“, the engine's subline; the ladder's render stays 47e765c's
 *  but for the „Klassische Bibliothek“ button, gone with v1 (tests/test-concept-library-9.ts §1). `team`: no kicker (the title
 *  says it), the subline from sm up (in the markup on a phone), the page rhythm of every tab header. */
function LibraryHeader({ de, subline, team }: { de: boolean; subline: string; team?: boolean }) {
  if (team) {
    return (
      <header className="mb-6 sm:mb-8 md:mb-10">
        <h1 className="font-display text-[34px] sm:text-[40px] tracking-[-0.02em] leading-[1.05] text-ink-900 mb-3" style={{ fontWeight: 470 }}>
          {de ? "Deine Bibliothek" : "Your library"}
        </h1>
        <p className="max-sm:hidden text-ink-600 text-sm sm:text-[15px]">{subline}</p>
      </header>
    );
  }
  return (
    <header className="mb-8 md:mb-10 flex items-start justify-between gap-4">
      <div>
        <p className="caps-label tracking-[0.14em] mb-3">{de ? "Archiv" : "Archive"}</p>
        <h1 className="font-display text-[34px] sm:text-[40px] tracking-[-0.02em] leading-[1.05] text-ink-900 mb-3" style={{ fontWeight: 470 }}>
          {de ? "Deine Bibliothek" : "Your library"}
        </h1>
        <p className="text-ink-600 text-sm sm:text-[15px]">{subline}</p>
      </div>
    </header>
  );
}

/** „Lädt…“ until the first read answered. */
function LoadingCard({ de }: { de: boolean }) {
  return (
    <div className="card-surface p-12 md:p-16 flex flex-col items-center text-center">
      <p className="text-ink-400 text-sm">{de ? "Lädt…" : "Loading…"}</p>
    </div>
  );
}

/** Nothing uploaded yet — shown only once a read has answered (PP-11): before the first fetch
 *  settles, the data is null — "not known yet", never "empty". */
function EmptyCard({ de, text }: { de: boolean; text: string }) {
  return (
    <div className="card-surface p-12 md:p-16 flex flex-col items-center text-center">
      <div className="w-[52px] h-[52px] rounded-[14px] bg-paper-2 flex items-center justify-center mb-6">
        <SparklesIcon className="w-6 h-6 text-ink-400" strokeWidth={1.6} />
      </div>
      <h2 className="font-display text-[22px] text-ink-900 mb-2.5" style={{ fontWeight: 480 }}>
        {de ? "Noch nichts hier" : "Nothing here yet"}
      </h2>
      <p className="text-ink-600 text-sm leading-relaxed max-w-sm">{text}</p>
    </div>
  );
}

interface SemesterPauseProps { all: boolean; busy: boolean; onChange: (on: boolean) => void; de: boolean }
/** [owner, 2026-11-24] „Semester pausieren“, or „Semester fortsetzen“ once every module of it is paused: one tap for all of
 *  them (`useConceptProfiles › setSemesterPaused`); while it saves it stays focusable (aria-disabled, aria-busy). */
function SemesterPause({ all, busy, onChange, de }: SemesterPauseProps) {
  return (
    <button
      type="button"
      data-tap="semester-pause"
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={() => { if (!busy) onChange(!all); }}
      className={`btn-ghost tap-target -mr-2 shrink-0 cursor-pointer ${busy ? "opacity-60" : ""}`}
    >
      {all ? (de ? "Semester fortsetzen" : "Resume semester") : (de ? "Semester pausieren" : "Pause semester")}
    </button>
  );
}

interface SemesterCatchUpProps { parked: number; all: boolean; busy: boolean; onChange: (on: boolean) => void; de: boolean }
/** [owner, 2026-11-28] „Semester aufholen“ — one tap switches „Aufholen“ on for every module of the semester
 *  (`useConceptProfiles › setSemesterCatchUp`): shown only while a module of it has parked facts (their count beside it),
 *  or as „Aufholen beenden“ once every module is on and nothing is parked; else nothing — a semester he keeps up with
 *  shows no button. While facts are parked the tap always switches ON (an „on“ restores again, also after a restore
 *  that failed half-way). `place`: "lone" beside the lone pause button, which stands in no gapped row; "line" alone on a
 *  phone's line, its label on the edge like the pause button's above it. */
function SemesterCatchUp({ parked, all, busy, onChange, de, place }: SemesterCatchUpProps & { place?: "lone" | "line" }) {
  if (!all && !parked) return null;
  const end = all && !parked;
  return (
    <button
      type="button"
      data-tap="semester-catch-up"
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={() => { if (!busy) onChange(!end); }}
      className={`btn-ghost tap-target shrink-0 cursor-pointer tnum ${place === "lone" ? "mr-3" : place === "line" ? "-mr-2" : ""} ${busy ? "opacity-60" : ""}`}
    >
      {end ? (de ? "Aufholen beenden" : "End catch-up") : (de ? `Semester aufholen (${parked})` : `Catch up semester (${parked})`)}
    </button>
  );
}

/** A semester's rule above its modules; with `pause` (the team library) it ends in the semester's pause button, with
 *  `catchUp` in „Semester aufholen“ before it — on a phone on its own line below: the rule's row holds one button there
 *  (two were wider than the screen). Without that button the markup is the one of before. */
function SemesterRule({ semester, pause, catchUp }: { semester: number; pause?: SemesterPauseProps; catchUp?: SemesterCatchUpProps }) {
  const catching = catchUp && (catchUp.all || catchUp.parked > 0) ? catchUp : null;
  return (
    <>
      <div className="flex items-center gap-3 py-2">
        <span className="caps-label whitespace-nowrap">Semester</span>
        <span className="font-display text-2xl font-medium leading-none text-ink-900">{semester}</span>
        <div className="flex-1 h-px bg-(--hairline) mx-1" />
        {catching && <span className="shrink-0 max-sm:hidden"><SemesterCatchUp {...catching} /></span>}
        {pause && <SemesterPause {...pause} />}
      </div>
      {catching && <div className="flex justify-end pb-1 sm:hidden"><SemesterCatchUp {...catching} place="line" /></div>}
    </>
  );
}

/** The summary's modules (semester, subject ascending) by semester, in their order. */
function modulesBySemester(modules: readonly ConceptModuleSummary[]): [number, ConceptModuleSummary[]][] {
  const out: [number, ConceptModuleSummary[]][] = [];
  for (const m of modules) {
    const last = out[out.length - 1];
    if (last && last[0] === m.semester) last[1].push(m);
    else out.push([m.semester, [m]]);
  }
  return out;
}

/**
 * Engine "team" (book §6.7, §6.8): per semester one ConceptModuleCard per module, folded until he or a landing unfolds it
 * (`useLibraryFold`, owner 2026-11-18) — its lectures (the summary's, newest first in his order; a move he made shown at once,
 * `useLectureOrder`)
 * with their lazy detail, the build badges and the delete; „Prüfung & Profil“ as ConceptExamPanel (the profiles read as the
 * section opens, `useConceptLibrary › setSection`); „Profil ausfüllen“ opens that section with a new profile's form; „Alle
 * nachbauen“ rebuilds this card's own ladder uploads (its semester and subject); „Übungsblatt hinzufügen“ reads the balance,
 * the deck and the library through the desk's `sheetHost`, „Zusammenhänge“ (always offered here, P15) the deck and the library,
 * a team lecture's „Kontrollfragen & Seminar“ (`rows.attachHost`) the balance, the deck and that lecture's detail.
 * A day tap or the exam strip focuses its module (`library-sync.ts ›
 * focusedModuleKey`; a merge line's tap lands the keyboard focus on its „Zusammenhänge“ row, `› landingTap`). Day counts read the study day (`concept-contract.ts › studyDayIso`): the cards exist only after the
 * client's library read, never in the server render.
 */
function TeamLibrary({ conceptLibrary: cl, team, language, currentSemester }: { conceptLibrary: ConceptLibraryBundle; team: ConceptTeamLibraryData | null; language: string; currentSemester?: number }) {
  const p = cl.profiles;
  const today = studyDayIso();
  const focusKey = focusedModuleKey(cl.focus, team);
  const nb = cl.notebooks ?? null; // NotebookLM: null while off (a bundle built without it, too)
  const rows: LectureRows = {
    details: cl.details, loadingDetails: cl.loadingDetails, openLectures: cl.openLectures, onToggle: cl.toggleTeamLecture,
    segments: cl.segments, onSegment: cl.setSegment, builds: cl.builds, revealed: cl.revealed, onReveal: cl.reveal,
    onTrack: (req) => { void cl.track(req); }, capBlocked: cl.capBlocked, onRebuild: (lectureId) => { void cl.rebuild({ lectureId }); },
    onRetryBuild: cl.queue.retry, confirmingDeleteId: cl.confirmingDeleteId, onDelete: (id) => { void cl.deleteLecture(id); },
    onStop: cl.queue.stop, stopArmedId: cl.queue.stopArmedId, onResume: cl.queue.resume,
    // read when called: a section's mapping that ended, its focus switch, attach or remove
    attachHost: { refreshBalance: () => cl.sheetHost.refreshBalance(), reloadDeck: () => cl.sheetHost.reloadDeck(), reloadLecture: (id) => { void cl.loadDetail(id, true); } },
    notebooks: nb,
    images: cl.images ?? null,
  };
  const examPanel = (m: ConceptModuleSummary) => {
    const mine = (x: { semester: number; subjectMain: string }) => x.semester === m.semester && x.subjectMain === m.subjectMain;
    return (
      <ConceptExamPanel
        module={m}
        // every profile: a later semester's of the same code names a successor
        profiles={p.data?.profiles ?? []}
        examRows={(p.data?.exams ?? []).filter(mine)}
        readiness={(p.data?.readiness ?? []).filter(mine)}
        mocks={(p.data?.mocks ?? []).filter(mine)}
        calibration={p.data?.calibration ?? null}
        today={today}
        language={language}
        loading={p.loading}
        formOpen={p.formOpen}
        drafts={p.drafts}
        saving={p.saving}
        formError={p.formError}
        onOpenForm={p.openForm}
        onCloseForm={p.closeForm}
        onDraft={p.setDraft}
        onSaveProfile={(key, confirm) => { void p.save(key, confirm); }}
        onConfirmProfile={(id) => { void p.confirmProfile(id); }}
        onAddExam={(label, date) => p.saveExam({ id: null, semester: m.semester, subjectMain: m.subjectMain, label, date })}
        onUpdateExam={(id, label, date) => p.saveExam({ id, semester: m.semester, subjectMain: m.subjectMain, label, date })}
        onDeleteExam={p.deleteExam}
        onStartMock={cl.mock.start}
        onResumeMock={cl.mock.resume}
        onAcceptMock={(id) => { void cl.mock.accept(id); }}
        onMoveMock={cl.mock.move}
        onPaperMock={p.paperMock}
        onReload={() => { void p.load(); }}
      />
    );
  };

  // a lone semester's rule hides (CSS only) where the sidebar's header names that same semester — never on a phone, a collapsed
  // sidebar or in Fokusmodus, where no header does, nor after a term change (the settings' semester moved on); two or more: all rules
  const semesters = modulesBySemester(team?.modules ?? []);
  // [owner, 2026-11-24] the semester's pause button, at the end of its rule
  const pauseOf = (sem: number, modules: readonly ConceptModuleSummary[]): SemesterPauseProps => ({
    all: modules.every((m) => m.paused), busy: !!p.t1OnlyBusy?.has(`${sem}|`), onChange: (on) => { void p.setSemesterPaused(sem, on); }, de: language !== "english",
  });
  // [owner, 2026-11-28] „Semester aufholen“ before it: every module on, and what the night parked unasked in them
  const catchUpOf = (sem: number, modules: readonly ConceptModuleSummary[]): SemesterCatchUpProps => ({
    parked: modules.reduce((n, m) => n + (m.parked ?? 0), 0), all: modules.length > 0 && modules.every((m) => m.catchUp), busy: !!p.t1OnlyBusy?.has(`${sem}|`),
    onChange: (on) => { void p.setSemesterCatchUp(sem, on); }, de: language !== "english",
  });
  const repeated = semesters.length === 1 && semesters[0][0] === currentSemester;
  return (
    <>
      {semesters.map(([sem, modules]) => (
        <div key={sem} className="mb-5">
          {/* where the lone semester's rule hides, its pause button (and „Semester aufholen“ before it) stands alone at the right */}
          {repeated ? (
            <>
              <div className="md:hidden md:side-collapsed:block zen:block"><SemesterRule semester={sem} pause={pauseOf(sem, modules)} catchUp={catchUpOf(sem, modules)} /></div>
              <div className="hidden justify-end pb-1 md:flex md:side-collapsed:hidden zen:hidden"><SemesterCatchUp {...catchUpOf(sem, modules)} place="lone" /><SemesterPause {...pauseOf(sem, modules)} /></div>
            </>
          ) : <SemesterRule semester={sem} pause={pauseOf(sem, modules)} catchUp={catchUpOf(sem, modules)} />}
          {modules.map((m) => {
            const key = moduleKeyOf(m);
            return (
              <ConceptModuleCard
                key={key}
                module={m}
                open={cl.openModules.has(key)}
                onToggleOpen={() => cl.toggleModule(key)}
                lectures={rowsInOrder((team?.lectures ?? []).filter((l) => l.semester === m.semester && l.subjectMain === m.subjectMain), cl.order.moved[key])}
                order={{ on: cl.order.ordering === key, onToggle: () => cl.order.toggleOrdering(key), onMove: (uploadId, by) => cl.order.move(m, uploadId, by) }}
                language={language}
                sections={{ exam: sectionOpen(cl.sections, key, "exam"), ...(CONCEPT_POLICY.connections.on ? { graph: sectionOpen(cl.sections, key, "graph") } : {}), lectures: sectionOpen(cl.sections, key, "lectures") }}
                onSection={(section, open) => cl.setSection(key, section, open)}
                focused={focusKey === key}
                landOn={focusKey === key ? landingTap(cl.focus) : undefined}
                exam={examPanel(m)}
                onRebuildAll={() => { void cl.rebuild({ semester: m.semester, subjectMain: m.subjectMain }); }}
                onFillProfile={() => {
                  // the section reads the profiles as it opens; the form links the module's one upcoming exam
                  cl.setSection(key, "exam", true);
                  p.openForm(newProfileKey(m, 0), newProfileDraft(m, 0, m.exams.length === 1 ? m.exams[0].examId : null));
                }}
                t1Only={!!m.t1Only}
                onT1Only={(on) => { void p.setT1Only(m, on); }}
                t1OnlyBusy={!!p.t1OnlyBusy?.has(key) || !!p.t1OnlyBusy?.has(`${m.semester}|`)}
                rename={cl.rename ? { onOpen: () => cl.rename?.open(m), form: cl.rename.editing?.key === key
                  ? { draft: cl.rename.editing.draft, busy: cl.rename.busy, error: cl.rename.editing.error, onDraft: cl.rename.setDraft, onCancel: cl.rename.cancel, onSave: () => { void cl.rename?.save(m, cl.rename.editing?.draft ?? ""); } }
                  : null } : undefined}
                paused={!!m.paused}
                onPaused={(on) => { void p.setPaused(m, on); }}
                catchUp={!!m.catchUp}
                onCatchUp={(on) => { void p.setCatchUp(m, on); }}
                parked={m.parked}
                sprint={m.sprint}
                onSprint={(on) => { void p.setSprint(m, on); }}
                focusOnly={!!m.focusOnly}
                onFocusOnly={(on) => { void p.setFocusOnly(m, on); }}
                goalsOnly={!!m.goalsOnly}
                onGoalsOnly={(on) => { void p.setGoalsOnly(m, on); }}
                onReadDecks={() => { void p.readDecks(m); }}
                notebooks={nb}
                seminars
                rows={rows}
                sheetHost={cl.sheetHost}
              />
            );
          })}
        </div>
      ))}
    </>
  );
}

export function ConceptLibrary({ conceptLibrary, language, dailyReadingGranted, currentSemester }: ConceptLibraryProps) {
  const de = language === "german";
  const { data, loading, expandedLectures, toggleLecture, expandedConcepts, toggleConcept, confirmingDeleteId, deleteLecture } = conceptLibrary;
  const lectures = data?.lectures;
  const hasLectures = !!lectures && lectures.length > 0;
  const bySemester = useMemo(() => groupLectures(lectures ?? []), [lectures]);

  // Engine "team": the summary's modules — also before its first read answered while the desk is the team's (its builds
  // are known), so a team account never sees the ladder's subline flash by.
  const { team } = conceptLibrary;
  if (team || (!data && conceptLibrary.builds !== null)) {
    const teamDe = language !== "english"; // German unless the account is English
    const teamLectures = !!team && team.lectures.length > 0;
    return (
      <>
        <LibraryHeader
          team
          de={teamDe}
          subline={teamDe
            ? CONCEPT_POLICY.connections.on ? "Vorlesungen, Karten und Fakten — mit Folienbeleg, Zusammenhängen und deinem Stand." : "Vorlesungen, Karten und Fakten — mit Folienbeleg und deinem Stand."
            : CONCEPT_POLICY.connections.on ? "Lectures, cards and facts — with slide sources, connections and where you stand." : "Lectures, cards and facts — with slide sources and where you stand."}
        />
        {dailyReadingGranted && <ReadingLibraryPanel compact />}
        {loading && !teamLectures && <LoadingCard de={teamDe} />}
        {team && !loading && !teamLectures && (
          <EmptyCard
            de={teamDe}
            text={teamDe
              ? "Lade eine Vorlesung hoch — Karten und Fakten entstehen mit Folienbeleg, die ersten Fragen kommen morgen."
              : "Upload a lecture — cards and facts are drafted with their slide sources, the first questions land tomorrow."}
          />
        )}
        <TeamLibrary conceptLibrary={conceptLibrary} team={team} language={language} currentSemester={currentSemester} />
      </>
    );
  }

  return (
    <>
      <LibraryHeader
        de={de}
        subline={de
          ? "Vorlesungen als Konzepte — Rang, Stufe und die nächste fällige Frage je Konzept."
          : "Lectures as concepts — rank, Stufe and the next due question per concept."}
      />

      {dailyReadingGranted && <ReadingLibraryPanel />}

      {loading && !hasLectures && <LoadingCard de={de} />}

      {data && !loading && !hasLectures && (
        <EmptyCard
          de={de}
          text={de
            ? "Ein Upload erzeugt jetzt Konzepte statt eines Quiz — Karten, Rang und die erste Frage entstehen automatisch."
            : "An upload now creates concepts instead of a quiz — cards, rank and the first question are drafted automatically."}
        />
      )}

      {Array.from(bySemester.entries()).map(([sem, modules]) => (
        <div key={sem} className="mb-5">
          <SemesterRule semester={sem} />
          {Array.from(modules.entries()).map(([moduleName, moduleLectures]) => (
            <div key={moduleName} className="card-surface overflow-hidden mb-3">
              <div className="flex items-center gap-2.5 px-5 py-3 border-b border-(--hairline-card) bg-paper-0">
                <AcademicCapIcon className="w-4 h-4 text-(--icon-folder) shrink-0" strokeWidth={1.6} />
                <span className="text-[15px] font-semibold text-ink-900 flex-1 truncate">{moduleName}</span>
                <span className="text-[11px] text-ink-400 font-medium tnum shrink-0">
                  {moduleLectures.length} {de ? (moduleLectures.length === 1 ? "Vorlesung" : "Vorlesungen") : (moduleLectures.length === 1 ? "lecture" : "lectures")}
                </span>
              </div>
              {moduleLectures.map((lecture) => (
                <ConceptLectureRow
                  key={lecture.id}
                  lecture={lecture}
                  language={language}
                  expandedLectures={expandedLectures}
                  toggleLecture={toggleLecture}
                  expandedConcepts={expandedConcepts}
                  toggleConcept={toggleConcept}
                  confirmingDeleteId={confirmingDeleteId}
                  deleteLecture={deleteLecture}
                />
              ))}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
