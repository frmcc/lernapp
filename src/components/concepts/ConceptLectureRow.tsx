"use client";
// ConceptLectureRow: one lecture — header (title, building badge, Original-PDF link, armed delete) and its concept rows (rank, Stufe, due date, card expansion).
// ConceptTeamLectureRow (engine "team"): „VL {n} {title}“, counts, the build badge or „Fakten fehlen — nachbauen“, the delete and the lazy
// ConceptLectureDetail, with NotebookLM on its notebook and its videos (ConceptNotebookParts); LectureRows is what every team row
// of a module card shares.

import { motion, AnimatePresence } from "framer-motion";
import { accordion, EASE_IN, springTactile } from "@/lib/ui/motion";
import { ChevronDownIcon, DocumentTextIcon, TrashIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import { ConceptCardDetail } from "@/components/concepts/ConceptCardView";
import { ConceptLectureDetail } from "@/components/concepts/ConceptLectureDetail";
import { ConceptLevelStepper } from "@/components/concepts/ConceptLevelStepper";
import { LectureBriefLine, LectureBriefPlayer, openBriefOf } from "@/components/concepts/ConceptLectureBrief";
import { LectureNotebookButton, LectureVideoLine } from "@/components/concepts/ConceptNotebookParts";
import { ConceptQueueBadge } from "@/components/concepts/ConceptQueueBadge";
import { studyDayIso, type ConceptLectureView, type ConceptView } from "@/lib/concepts/concept-contract";
import type { ConceptImagesHost } from "@/lib/concepts/concept-image-contract";
import type { ConceptLectureSummary, LectureBuildView, LectureDetailView, LectureSegment, TrackingRequest } from "@/lib/concepts/library-views";
import type { UseConceptLibraryResult } from "@/hooks/useConceptLibrary";
import type { AttachHost } from "@/hooks/useConceptAttach";
import type { ConceptNotebooksHost } from "@/hooks/useConceptNotebooks";

/** yyyy-mm-dd of an instant's Berlin calendar day. */
const berlinDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" });

/** A concept's next question date: "heute"/"morgen" for today and tomorrow, else the date.
 *  v2 dates are the start of a Berlin day (22:00/23:00 UTC the day before), so they are read
 *  in Berlin; "today" is the study day, which begins at 04:00 (concept-contract.ts ›
 *  studyDayIso), the same day the server's dueness uses. The clock is read at render: the
 *  rows exist only after the client's library fetch, never in the server render, so no
 *  hydration pass can disagree. */
function fmtNextQuestion(iso: string, de: boolean): string {
  const day = berlinDay(new Date(iso));
  const today = studyDayIso();
  const [y, m, d] = today.split("-").map(Number);
  if (day === today) return de ? "heute" : "today";
  if (day === new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)) return de ? "morgen" : "tomorrow";
  return new Date(iso).toLocaleDateString(de ? "de-DE" : "en-GB", { timeZone: "Europe/Berlin" });
}

/** A/B/C rank chip — not exported, so it stays out of the file's header list. */
function RankChip({ rank }: { rank: "A" | "B" | "C" }) {
  const style = rank === "A"
    ? "bg-(--accent-wash-soft) border-(--accent-border-soft) text-(--accent-text-strong)"
    : rank === "B"
      ? "bg-paper-2 border-(--hairline-card) text-ink-600"
      : "bg-paper-2 border-(--hairline-card) text-ink-400";
  return (
    <span className={`w-5 h-5 shrink-0 rounded-full border flex items-center justify-center text-[10px] font-bold ${style}`}>
      {rank}
    </span>
  );
}

function ConceptRow({ concept, open, onToggle, language }: { concept: ConceptView; open: boolean; onToggle: () => void; language: string }) {
  const de = language === "german";
  return (
    <div className="rounded-[14px] border border-(--hairline-card) bg-paper-0 p-3.5">
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center gap-2.5 text-left cursor-pointer press-row"
      >
        <RankChip rank={concept.rank} />
        <span className="text-sm font-semibold text-ink-900 flex-1 truncate">{concept.name}</span>
        {concept.openQuestions > 0 && (
          <span className="text-[10px] font-semibold text-(--accent-text-strong) tnum shrink-0 whitespace-nowrap">
            {concept.openQuestions} {de ? (concept.openQuestions === 1 ? "offene Frage" : "offene Fragen") : (concept.openQuestions === 1 ? "open question" : "open questions")}
          </span>
        )}
        <motion.div animate={{ rotate: open ? 180 : 0 }} transition={springTactile}>
          <ChevronDownIcon className="w-3.5 h-3.5 text-ink-300 shrink-0" />
        </motion.div>
      </button>

      {concept.tracked ? (
        <div className="mt-3">
          <ConceptLevelStepper level={concept.level} phase={concept.phase} maintenance={concept.maintenance} language={language} />
          {concept.nextReviewDate && (
            <p className="text-[11px] text-ink-400 mt-2.5">
              {de ? "Nächste Frage — " : "Next question — "}
              <span className="text-ink-600">{fmtNextQuestion(concept.nextReviewDate, de)}</span>
            </p>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-ink-400 mt-2">{de ? "läuft mit" : "rides along"}</p>
      )}

      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="card" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
            <ConceptCardDetail card={concept.card} language={language} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export interface ConceptLectureRowProps {
  lecture: ConceptLectureView;
  language: string;
  expandedLectures: UseConceptLibraryResult["expandedLectures"];
  toggleLecture: UseConceptLibraryResult["toggleLecture"];
  expandedConcepts: UseConceptLibraryResult["expandedConcepts"];
  toggleConcept: UseConceptLibraryResult["toggleConcept"];
  confirmingDeleteId: UseConceptLibraryResult["confirmingDeleteId"];
  deleteLecture: UseConceptLibraryResult["deleteLecture"];
}

export function ConceptLectureRow({
  lecture, language, expandedLectures, toggleLecture, expandedConcepts, toggleConcept, confirmingDeleteId, deleteLecture,
}: ConceptLectureRowProps) {
  const de = language === "german";
  const open = expandedLectures.has(lecture.id);
  const armed = confirmingDeleteId === lecture.id;
  return (
    <div className="border-t border-(--hairline-card) first:border-t-0">
      <div className="w-full flex items-center gap-3 px-5 py-3.5 group">
        <button
          onClick={() => toggleLecture(lecture.id)}
          aria-expanded={open}
          className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer press-row"
        >
          <motion.div animate={{ rotate: open ? 180 : 0 }} transition={springTactile}>
            <ChevronDownIcon className="w-3.5 h-3.5 text-ink-300 group-hover:text-ink-600 transition-colors shrink-0" />
          </motion.div>
          <span className="text-sm text-ink-900/80 group-hover:text-ink-900 transition-colors flex-1 truncate">{lecture.title}</span>
          {lecture.status === "building" && (
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-paper-2 text-ink-600 shrink-0">
              <span className="w-[5px] h-[5px] rounded-full bg-amber-500 animate-pulse" />
              {de ? "Wird erstellt" : "Building"}
            </span>
          )}
          <span className="text-[11px] text-ink-400 font-medium tnum shrink-0">
            {lecture.concepts.length} {de ? "Konzepte" : "concepts"}
          </span>
        </button>
        {lecture.hasSource && (
          <Tip label={de ? "Original-PDF öffnen" : "Open the original PDF"}>
            <a
              href={`/api/concepts/source/${lecture.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost-icon w-8 h-8 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <DocumentTextIcon className="w-4 h-4" strokeWidth={1.6} />
            </a>
          </Tip>
        )}
        <AnimatePresence mode="wait" initial={false}>
          {armed ? (
            <motion.button
              key="delete-armed"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12, ease: EASE_IN } }}
              transition={springTactile}
              onClick={() => deleteLecture(lecture.id)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[10px] bg-(--grade-fail-wash) text-(--grade-fail-text) text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
            >
              <TrashIcon className="w-3.5 h-3.5" strokeWidth={1.6} />
              {de ? "Wirklich löschen?" : "Really delete?"}
            </motion.button>
          ) : (
            <Tip key="delete-idle" label={de ? "Vorlesung löschen" : "Delete lecture"}>
              <button
                onClick={() => deleteLecture(lecture.id)}
                className="btn-ghost-icon w-8 h-8 flex items-center justify-center shrink-0 hover:!text-(--grade-fail-accent) cursor-pointer"
              >
                <TrashIcon className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </Tip>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="lecture-body" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
            <div className="px-5 pb-5 pt-1 bg-(--paper-hover) space-y-2.5">
              {lecture.concepts.length === 0 ? (
                <p className="text-[13px] text-ink-400 py-2">{de ? "Noch keine Konzepte." : "No concepts yet."}</p>
              ) : (
                lecture.concepts.map((concept) => (
                  <ConceptRow
                    key={concept.id}
                    concept={concept}
                    open={expandedConcepts.has(concept.id)}
                    onToggle={() => toggleConcept(concept.id)}
                    language={language}
                  />
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** What every team lecture row of a module card shares: the library hook's lazy details, open rows and segments, the queue
 *  poll's builds, the session's veil reveals and the taps (book §6.2, §6.7). */
export interface LectureRows {
  /** Loaded lecture details by lecture id (GET /api/concepts/lectures/[id], fetched when a row first opens). */
  details: Readonly<Record<string, LectureDetailView>>;
  /** Lecture ids whose detail is being fetched. */
  loadingDetails: ReadonlySet<string>;
  openLectures: ReadonlySet<string>;
  onToggle: (lectureId: string) => void;
  /** A lecture's open segment; absent = „Überblick“. */
  segments: Readonly<Record<string, LectureSegment>>;
  onSegment: (lectureId: string, segment: LectureSegment) => void;
  /** The desk's live builds (its queue poll, else the day's „Im Bau“; null before the desk knows them): newer than the summary's
   *  `build`, so a lecture's entry wins; a lecture without one keeps the summary's until it is read anew. */
  builds: readonly LectureBuildView[] | null;
  /** Concept ids whose due veil „Trotzdem zeigen“ lifted this session. */
  revealed: ReadonlySet<string>;
  onReveal: (conceptId: string) => void;
  onTrack: (req: TrackingRequest) => void;
  /** His „Einplanen“ taps the Kern cap refused: concept id → the upload's cap. */
  capBlocked: Readonly<Record<string, number>>;
  /** „Fakten fehlen — nachbauen“: a ladder lecture's Nachbauen (one tap rebuilds every topic of its upload, P11). */
  onRebuild: (lectureId: string) => void;
  /** „Nochmal bauen“: a failed build or Nachbauen tried again (the badge's and the failed Nachbauen's). */
  onRetryBuild: (lectureId: string) => void;
  /** The two-tap delete: the first tap arms the row, the second deletes it. */
  confirmingDeleteId: string | null;
  onDelete: (lectureId: string) => void;
  /** The build badge's „Stoppen“ (armed first) and „Fortsetzen“; a missing handler hides its button. */
  onStop?: (lectureId: string) => void;
  stopArmedId?: string | null;
  onResume?: (lectureId: string) => void;
  /** „Kontrollfragen & Seminar“ of a team lecture's detail (the balance, deck and lecture re-reads); absent: no such section. */
  attachHost?: AttachHost;
  /** NotebookLM (`useConceptNotebooks`): the quiet line under a row's header (its notebook, its T1-video line) and a card's video;
   *  absent or null: none of them. */
  notebooks?: ConceptNotebooksHost | null;
  /** Merkbilder (`useConceptImages`): shown inside built team concept cards. */
  images?: ConceptImagesHost | null;
}

export interface ConceptTeamLectureRowProps {
  lecture: ConceptLectureSummary;
  /** How many topic lectures its upload has: a Nachbauen rebuilds them all. */
  uploadTopics: number;
  language: string;
  rows: LectureRows;
  /** Its badge shows „Was du lernst“: an upload's topics share one run and one studied view, so the module card sets it on the
   *  first row of each run only; a row on its own is that first row. */
  showStudied?: boolean;
}

/** „{k} Kern · {f} Fakten · {s} Listen“, a zero part left out. */
function teamCountsText(c: ConceptLectureSummary["counts"], de: boolean): string {
  const parts: [number, string, string][] = de
    ? [[c.kern, "Kern", "Kern"], [c.facts, "Fakt", "Fakten"], [c.sets, "Liste", "Listen"]]
    : [[c.kern, "core", "core"], [c.facts, "fact", "facts"], [c.sets, "list", "lists"]];
  return parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(" · ");
}

/** A lecture's build as its row shows it: the desk's live view where it has one, else the summary's (null once built). */
export function buildOf(rows: Pick<LectureRows, "builds">, lecture: Pick<ConceptLectureSummary, "id" | "build">): LectureBuildView | null {
  return rows.builds?.find((b) => b.lectureId === lecture.id) ?? lecture.build;
}

/** One lecture (a topic of an upload) of a module card under engine "team" (book §6.7): its header with counts, the P10 build
 *  badge while it builds, a ladder lecture's „Fakten fehlen — nachbauen“ or its failed Nachbauen, and the lazy detail. */
export function ConceptTeamLectureRow({ lecture, uploadTopics, language, rows, showStudied = true }: ConceptTeamLectureRowProps) {
  const de = language !== "english"; // German unless the account is English
  const open = rows.openLectures.has(lecture.id);
  const armed = rows.confirmingDeleteId === lecture.id;
  const build = buildOf(rows, lecture);
  const detail = rows.details[lecture.id];
  const counts = teamCountsText(lecture.counts, de);
  const title = [de ? `VL ${lecture.lectureNo}` : `Lecture ${lecture.lectureNo}`, lecture.title.trim()].filter(Boolean).join(" ");
  // Nothing to rebuild while a build runs or once the facts are built. A failed Nachbauen says why in known words only (SEC-03)
  // and offers another try only where one can help; otherwise the one tap rebuilds the whole upload.
  const ladder = !build && lecture.generation === "ladder";
  const failed = ladder ? lecture.rebuildError ?? null : null;
  const nb = rows.notebooks ?? null, notebook = nb?.lectures[lecture.id];
  // NotebookLM's quiet line under the header (the header keeps its row for the title on a phone): the lecture's notebook, its T1 videos.
  const canMakeVideos = lecture.generation === "team" && lecture.status === "ready" && !build && !!nb?.canMake.has(lecture.id);
  // [2026-11-29] its short brief (video or audio): where there is something to direct one from (a file and a Kern), or one exists
  const briefs = nb?.briefs[lecture.id];
  const briefLine = !!nb && (!!briefs || (lecture.generation === "team" && lecture.status === "ready" && !build && lecture.hasSource && lecture.counts.kern > 0));
  const openBrief = nb ? openBriefOf(briefs, nb.player.open) : null;
  const nbLine = !!nb && (lecture.hasSource || canMakeVideos || briefLine || Object.values(nb.videos).some((v) => v.lectureId === lecture.id));
  const body = detail ? (
    <ConceptLectureDetail
      detail={detail}
      language={language}
      segment={rows.segments[lecture.id] ?? "overview"}
      onSegment={(s) => rows.onSegment(lecture.id, s)}
      revealed={rows.revealed}
      onReveal={rows.onReveal}
      onTrack={rows.onTrack}
      capBlocked={rows.capBlocked}
      attachHost={lecture.generation === "team" ? rows.attachHost : undefined}
      videos={nb?.videos}
      videoBusy={nb?.busy}
      onRetryVideo={nb?.retry}
      onMakeVideo={lecture.generation === "team" ? nb?.makeVideo : undefined}
      player={nb?.player}
      images={lecture.generation === "team" ? rows.images : undefined}
    />
  ) : rows.loadingDetails.has(lecture.id) ? (
    <p className="text-[13px] text-ink-400 py-2">{de ? "Lädt…" : "Loading…"}</p>
  ) : null;
  return (
    <div className="border-t border-(--hairline-card) first:border-t-0">
      <div className="w-full flex items-center gap-3 px-5 py-3.5 group">
        {/* Its id: the open detail's last focus home („heading“, `library-sync.ts › detailFocusHomes`); its key the quiet line's
            (`› moduleCardFocusHomes`: a NotebookLM control there gone with its line). */}
        <button
          type="button"
          id={`concept-lecture-${lecture.id}-title`}
          onClick={() => rows.onToggle(lecture.id)}
          aria-expanded={open}
          data-tap={`lecture:${lecture.id}`}
          className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer press-row"
        >
          <motion.div animate={{ rotate: open ? 180 : 0 }} transition={springTactile}>
            <ChevronDownIcon className="w-3.5 h-3.5 text-ink-400 group-hover:text-ink-900 transition-colors shrink-0" strokeWidth={2} />
          </motion.div>
          <span className="flex-1 min-w-0">
            <span className="block text-sm text-ink-700 group-hover:text-ink-900 transition-colors truncate">{title}</span>
            {counts && <span className="block mt-0.5 text-[11px] text-ink-400 font-medium tnum truncate">{counts}</span>}
          </span>
          {/* Without a build view nothing says it works right now: a still dot (the live dot is the badge's, SY6) */}
          {lecture.status === "building" && !build && (
            <span className="pill shrink-0">
              <span className="w-[5px] h-[5px] rounded-full bg-ink-600" />
              {de ? "Wird erstellt" : "Building"}
            </span>
          )}
        </button>
        {lecture.hasSource && (
          <Tip label={de ? "Original-PDF öffnen" : "Open the original PDF"}>
            <a
              href={`/api/concepts/source/${lecture.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost-icon w-8 h-8 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <DocumentTextIcon className="w-4 h-4" strokeWidth={1.6} />
            </a>
          </Tip>
        )}
        <AnimatePresence mode="wait" initial={false}>
          {armed ? (
            <motion.button
              key="delete-armed"
              type="button"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12, ease: EASE_IN } }}
              transition={springTactile}
              onClick={() => rows.onDelete(lecture.id)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[10px] bg-(--grade-fail-wash) text-(--grade-fail-text) text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
            >
              <TrashIcon className="w-3.5 h-3.5" strokeWidth={1.6} />
              {de ? "Wirklich löschen?" : "Really delete?"}
            </motion.button>
          ) : (
            <Tip key="delete-idle" label={de ? "Vorlesung löschen" : "Delete lecture"}>
              {/* where the pointer can hover: shown on the row's hover or a keyboard focus in it; a touch screen always shows it */}
              <button
                type="button"
                onClick={() => rows.onDelete(lecture.id)}
                className="btn-ghost-icon w-8 h-8 flex items-center justify-center shrink-0 hover:!text-(--grade-fail-accent) cursor-pointer transition-opacity [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
              >
                <TrashIcon className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </Tip>
          )}
        </AnimatePresence>
      </div>

      {build && (
        <div className="px-5 pb-3.5 -mt-1">
          <ConceptQueueBadge
            build={build}
            language={language}
            showStudied={showStudied}
            onStop={rows.onStop}
            stopArmed={!!rows.stopArmedId && rows.stopArmedId === lecture.id}
            onResume={rows.onResume}
            onRetry={rows.onRetryBuild}
          />
        </div>
      )}
      {ladder && !failed && lecture.rebuildable !== false && (
        <div className="px-5 pb-3.5 -mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {/* quiet: a card of old lectures has many; the card's „Alle nachbauen“ is the box */}
          <button type="button" onClick={() => rows.onRebuild(lecture.id)} className="btn-ghost tap-target is-edge cursor-pointer whitespace-nowrap">
            {de ? "Fakten fehlen — nachbauen" : "Facts missing — rebuild"}
          </button>
          {uploadTopics >= 2 && (
            <p className="text-[12px] text-ink-400 tnum">{de ? `baut alle ${uploadTopics} Themen dieser Datei nach` : `rebuilds all ${uploadTopics} topics of this file`}</p>
          )}
        </div>
      )}
      {/* A ladder upload a Nachbauen cannot start (no archived original): said, never a button that does nothing (P13 review COR-05). */}
      {ladder && !failed && lecture.rebuildable === false && (
        <p className="px-5 pb-3.5 -mt-1 text-[12px] leading-snug text-ink-400">
          {de ? "Fakten fehlen — ohne gespeichertes Original nicht nachbaubar." : "Facts missing — no stored original to rebuild from."}
        </p>
      )}
      {failed && (
        <div className="px-5 pb-3.5 -mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <p className="flex-1 min-w-0 text-[12.5px] leading-snug text-(--grade-fail-text)">
            {de ? `Nachbauen fehlgeschlagen — ${failed.text}` : `Rebuild failed — ${failed.text}`}
          </p>
          {failed.retry && (
            <button type="button" onClick={() => rows.onRetryBuild(lecture.id)} className="btn-secondary btn-sm cursor-pointer whitespace-nowrap">
              {de ? "Nochmal bauen" : "Build again"}
            </button>
          )}
        </div>
      )}
      {nb && nbLine && (
        <div className="px-5 pb-3.5 -mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {lecture.hasSource && (
            <LectureNotebookButton
              lectureId={lecture.id}
              entry={notebook}
              busy={nb.busy.has(`lecture:${lecture.id}`) || (!!notebook && nb.busy.has(`retry:${notebook.id}`))}
              onPort={() => nb.portLectures([lecture.id], `lecture:${lecture.id}`)}
              onRetry={nb.retry}
              language={language}
              edge
            />
          )}
          <LectureVideoLine
            lectureId={lecture.id}
            videos={nb.videos}
            busy={nb.busy.has(`videos:${lecture.id}`)}
            canMake={canMakeVideos}
            onMake={() => nb.makeVideos(lecture.id)}
            language={language}
            edge={!lecture.hasSource}
          />
          {briefLine && (
            <LectureBriefLine lectureId={lecture.id} briefs={briefs} busy={nb.busy} player={nb.player} onMake={nb.makeBrief} onRetry={nb.retry} language={language} />
          )}
        </div>
      )}
      {nb && openBrief && (
        <div className="px-5 pb-3.5">
          <LectureBriefPlayer brief={openBrief} language={language} takePlay={nb.player.takePlay} onFetch={nb.player.fetchAgain} fetchBusy={nb.busy.has(`fetch:${openBrief.id}`)} />
        </div>
      )}

      <AnimatePresence initial={false}>
        {open && body && (
          <motion.div key="lecture-body" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
            <div className="px-5 pb-5 pt-3 bg-(--paper-hover)">{body}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
