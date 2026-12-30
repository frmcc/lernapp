"use client";
// ConceptQueueBadge: one lecture's build under engine "team" — the server's progress line, the six stage dots, questions already
// live, stop / resume / rebuild and „Was du lernst“. The day view's „Im Bau“ shows it; the library's lecture row (P13) reuses it
// and owns the delete.

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { STAGE_LABEL, label } from "@/lib/concepts/concept-labels";
import type { TeamStudiedView } from "@/lib/concepts/concept-team-contract";
import type { LectureBuildView } from "@/lib/concepts/library-views";

type BuildState = LectureBuildView["state"];
type StageState = LectureBuildView["stages"][number]["state"];
type TierRows = TeamStudiedView["rows"]["T1"];

/** While the build works or waits for a login or quota it can be stopped. */
const STOPPABLE: ReadonlySet<BuildState> = new Set<BuildState>(["queued", "running", "waiting_login", "waiting_quota"]);

/** The leading dot (SY6): the ink live dot only while the build works; queued or waiting for a login
 *  or quota a still ring (waiting looks like waiting); clay when it failed or came out incomplete,
 *  muted once stopped, sage when done. No amber: the day's amber is „Runde starten“. */
const LEAD_DOT: Record<BuildState, string> = {
  queued: "border-[1.5px] border-ink-400",
  running: "live-dot",
  waiting_login: "border-[1.5px] border-ink-400",
  waiting_quota: "border-[1.5px] border-ink-400",
  stopped: "bg-ink-300",
  degraded: "bg-clay-600",
  error: "bg-clay-600",
  done: "bg-sage-600",
};
/** A stage's dot, all still: done ink, running solid ink (its label stressed), pending hollow, degraded clay, skipped muted. */
const STAGE_DOT: Record<StageState, string> = {
  done: "bg-ink-600",
  running: "bg-ink-900",
  pending: "border border-ink-300",
  degraded: "bg-clay-600",
  skipped: "bg-ink-300 opacity-60",
};

/** What a stage dot says to a screen reader. */
function stageStateText(state: StageState, de: boolean): string {
  switch (state) {
    case "done": return de ? "fertig" : "done";
    case "running": return de ? "läuft" : "running";
    case "pending": return de ? "steht aus" : "pending";
    case "degraded": return de ? "unvollständig" : "incomplete";
    case "skipped": return de ? "übersprungen" : "skipped";
  }
}

/** „{title}: {t1} T1 · {t2} T2 · {studiedUnits}/{units} Einheiten · {sets} Listen ({setMembers} Glieder)“. */
function studiedTopicLine(t: TeamStudiedView["topics"][number], de: boolean): string {
  const units = de ? (t.units === 1 ? "Einheit" : "Einheiten") : (t.units === 1 ? "unit" : "units");
  const sets = de ? (t.sets === 1 ? "Liste" : "Listen") : (t.sets === 1 ? "list" : "lists");
  const members = de ? (t.setMembers === 1 ? "Glied" : "Glieder") : (t.setMembers === 1 ? "member" : "members");
  return `${t.title}: ${t.t1} T1 · ${t.t2} T2 · ${t.studiedUnits}/${t.units} ${units} · ${t.sets} ${sets} (${t.setMembers} ${members})`;
}

/** „T1: {fact} Fakten · {set} Listen · {core} Kern · {slots} Plätze“ (T2 likewise). */
function studiedTierLine(tier: "T1" | "T2", r: TierRows, de: boolean): string {
  return de
    ? `${tier}: ${r.fact} ${r.fact === 1 ? "Fakt" : "Fakten"} · ${r.set} ${r.set === 1 ? "Liste" : "Listen"} · ${r.core} Kern · ${r.slots} ${r.slots === 1 ? "Platz" : "Plätze"}`
    : `${tier}: ${r.fact} ${r.fact === 1 ? "fact" : "facts"} · ${r.set} ${r.set === 1 ? "list" : "lists"} · ${r.core} core · ${r.slots} ${r.slots === 1 ? "slot" : "slots"}`;
}

/** „Was du lernst“: per topic its studied T1/T2 facts, units and lists, the Reader-T1 units
 *  without a studied fact, and per studied tier its memory rows and the slots they weigh. */
function StudiedDisclosure({ studied, de }: { studied: TeamStudiedView; de: boolean }) {
  const tiers = (["T1", "T2"] as const).filter((t) => {
    const r = studied.rows[t];
    return r.fact + r.set + r.core + r.procedure > 0;
  });
  return (
    <details className="group/studied mt-3">
      <summary className="tap-target list-none [&::-webkit-details-marker]:hidden inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-600 hover:text-ink-900 cursor-pointer select-none transition-colors">
        <ChevronDownIcon className="w-3.5 h-3.5 transition-transform group-open/studied:rotate-180" strokeWidth={2} />
        {de ? "Was du lernst" : "What you study"}
      </summary>
      <div className="mt-2 pl-5 flex flex-col gap-2 text-[12px] leading-relaxed text-ink-600">
        {studied.topics.length > 0 && (
          <ul className="flex flex-col gap-0.5">
            {studied.topics.map((t) => <li key={t.lectureId}>{studiedTopicLine(t, de)}</li>)}
          </ul>
        )}
        {studied.t1UnitsWithout.length > 0 && (
          <p>{de ? "Ohne gelernten Fakt" : "No studied fact"}: {studied.t1UnitsWithout.join(", ")}</p>
        )}
        {tiers.length > 0 && (
          <ul className="flex flex-col gap-0.5 tnum">
            {tiers.map((t) => <li key={t}>{studiedTierLine(t, studied.rows[t], de)}</li>)}
          </ul>
        )}
      </div>
    </details>
  );
}

export interface ConceptQueueBadgeProps {
  build: LectureBuildView;
  language: string;
  /** Shows „Was du lernst“ once the queue poll brought `build.studied`. An upload's topics share
   *  one run and so one studied view: the day view sets it on the first badge of each run only. */
  showStudied?: boolean;
  /** Each gets `build.lectureId`; a missing handler hides its button. „Stoppen“ arms first: the
   *  handler's first press arms (`useConceptQueue`), a second sends. */
  onStop?: (lectureId: string) => void;
  /** „Stoppen“ is armed: it reads „Stoppen?“ with the cost under it (P10R2-SEC-01). */
  stopArmed?: boolean;
  onResume?: (lectureId: string) => void;
  onRetry?: (lectureId: string) => void;
}

export function ConceptQueueBadge({ build, language, showStudied, onStop, stopArmed = false, onResume, onRetry }: ConceptQueueBadgeProps) {
  const de = language !== "english"; // German unless the account is English
  const lecture = de ? `VL ${build.lectureNo} ${build.lectureTitle}` : `Lecture ${build.lectureNo} ${build.lectureTitle}`;
  // One action per state, quiet: the day's primary action is „Runde starten“. „Stoppen“ arms first —
  // the same button, so the focus stays on it (book §4.7: before a verified fact the stop discards the
  // whole upload, every topic of it).
  const armed = stopArmed && STOPPABLE.has(build.state) && !!onStop;
  const costId = `concept-stop-${build.lectureId}`;
  const action = STOPPABLE.has(build.state) && onStop
    ? { text: armed ? (de ? "Stoppen?" : "Stop?") : (de ? "Stoppen" : "Stop"), run: onStop }
    : build.state === "stopped" && onResume
      ? { text: de ? "Fortsetzen" : "Resume", run: onResume }
      : (build.state === "error" || build.state === "degraded") && onRetry
        ? { text: de ? "Nochmal bauen" : "Build again", run: onRetry }
        : null;
  return (
    <div>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          {/* The progress, waiting and failure lines and the token warning come from the server, in his language. */}
          {build.message && (
            <p className="flex items-start gap-2 text-[13px] leading-snug text-ink-600">
              <span aria-hidden="true" className={`mt-[6px] w-[6px] h-[6px] rounded-full shrink-0 ${LEAD_DOT[build.state]}`} />
              <span className="min-w-0">{build.message}</span>
            </p>
          )}
          <ol className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-400" aria-label={de ? "Bauschritte" : "Build steps"}>
            {build.stages.map((s) => (
              <li key={s.key} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={`w-[7px] h-[7px] rounded-full shrink-0 ${STAGE_DOT[s.state]}`} />
                <span className={s.state === "running" ? "font-semibold text-ink-900" : undefined}>{label(STAGE_LABEL, s.key, de)}</span>
                <span className="sr-only">: {stageStateText(s.state, de)}</span>
              </li>
            ))}
          </ol>
          {build.itemsLive > 0 && (
            <p className="mt-1.5 text-[12px] text-ink-600 tnum">
              {de
                ? `${build.itemsLive} ${build.itemsLive === 1 ? "Frage" : "Fragen"} schon bereit`
                : `${build.itemsLive} ${build.itemsLive === 1 ? "question" : "questions"} ready`}
            </p>
          )}
        </div>
        {action && (
          <button
            type="button"
            onClick={() => action.run(build.lectureId)}
            aria-label={`${action.text}: ${lecture}`}
            aria-describedby={armed ? costId : undefined}
            className={`btn-ghost tap-target shrink-0${armed ? " !bg-(--grade-fail-wash) !text-(--grade-fail-text)" : ""}`}
          >
            {action.text}
          </button>
        )}
      </div>
      {armed && (
        <p id={costId} className="mt-2 text-[12px] leading-snug text-(--grade-fail-text)">
          {/* The rule, truthfully (cf. BgTaskTray's cost line): only an upload stopped before a verified fact goes. */}
          {de
            ? "Stoppt den Bau. Ist noch kein Fakt belegt, wird die ganze hochgeladene Datei verworfen — mit allen Themen. Nochmal tippen zum Stoppen."
            : "Stops the build. If no fact is verified yet, the whole uploaded file is discarded — every topic of it. Tap again to stop."}
        </p>
      )}
      {showStudied && build.studied && <StudiedDisclosure studied={build.studied} de={de} />}
    </div>
  );
}
