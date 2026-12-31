"use client";
// ConceptProjects: the Referat section (owner, 2026-11-30; docs/concepts-project.md) — his projects, each a card: its day
// in its own minutes with its Runden, the task he gave, its sources as the team built them, „Quelle hinzufügen“. Exports
// ConceptProjects (the section) and ProjectForm (a new project, or an edit). A project never shows on Heute or in the
// Bibliothek: this section is the only place it is studied from. Its Runden open in the desk's Runde view (`onStartRunde`).

import { useEffect, useState } from "react";
import { ChevronDownIcon, DocumentArrowUpIcon, PlusIcon } from "@heroicons/react/24/outline";
import { RundeRow, ownTopics, rundenByModule } from "@/components/concepts/ConceptDayRunden";
import { HelpTip } from "@/components/ui/HelpTip";
import { PROJECT_LIMITS, daysLeftLabel, type ProjectDraft, type ProjectSourceView, type ProjectView } from "@/lib/concepts/concept-project";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";
import type { ConceptProjectsBundle } from "@/hooks/useConceptProjects";

/** PDF or Word, as every team upload (D46); the server reads the bytes and refuses anything else. */
const SOURCE_ACCEPT = ".pdf,.docx";
const FIELD = "input-inset h-11 w-full px-3 text-base sm:text-[13px]";
const AREA = "input-inset w-full px-3 py-2.5 text-base sm:text-[13px] leading-[1.5] resize-y";
const LEGEND = "block text-[12.5px] font-semibold text-ink-900 mb-1.5";

const draftOf = (p?: ProjectView): ProjectDraft =>
  ({ title: p?.title ?? "", task: p?.task ?? "", parentSubject: p?.parentSubject ?? "", dueDate: p?.dueDate ?? null, minutes: p?.minutes ?? PROJECT_LIMITS.minutesDefault });
/** yyyy-mm-dd as he reads a date: 20.04.2027 / 2027-04-20. */
const dayText = (iso: string, de: boolean) => (de ? iso.split("-").reverse().join(".")
  : new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));

export interface ProjectFormProps {
  /** The project edited; absent: a new one. */
  project?: ProjectView;
  modules: readonly string[];
  busy: boolean;
  de: boolean;
  onSave: (draft: ProjectDraft) => void;
  onCancel: () => void;
}

/** Title, module, task, day and minutes — the same form for a new project and an edit (an edited title is the label only:
 *  the project's module key stays). */
export function ProjectForm({ project, modules, busy, de, onSave, onCancel }: ProjectFormProps) {
  const [draft, setDraft] = useState<ProjectDraft>(() => draftOf(project));
  const set = (patch: Partial<ProjectDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const id = project ? `project-${project.id}` : "project-new";
  const options = [...new Set([...modules, ...(draft.parentSubject ? [draft.parentSubject] : [])])];
  const ready = draft.title.trim() !== "" && !busy;
  return (
    <form className="card-surface p-4 sm:p-5 mb-4 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (ready) onSave({ ...draft, title: draft.title.trim() }); }}>
      <div>
        <label htmlFor={`${id}-title`} className={LEGEND}>{de ? "Thema" : "Topic"}</label>
        <input id={`${id}-title`} type="text" autoFocus value={draft.title} maxLength={PROJECT_LIMITS.titleMax} onChange={(e) => set({ title: e.currentTarget.value })}
          placeholder={de ? "z. B. Zentraler Grenzwertsatz" : "e.g. Central limit theorem"} className={FIELD} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor={`${id}-module`} className={LEGEND}>{de ? "Modul" : "Module"}</label>
          <select id={`${id}-module`} value={draft.parentSubject} onChange={(e) => set({ parentSubject: e.currentTarget.value })} className={FIELD + " cursor-pointer"}>
            <option value="">{de ? "Kein Modul" : "No module"}</option>
            {options.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-due`} className={LEGEND}>{de ? "Termin" : "Date"}</label>
          <input id={`${id}-due`} type="date" value={draft.dueDate ?? ""} onChange={(e) => set({ dueDate: e.currentTarget.value || null })} className={FIELD} />
        </div>
        <div>
          <div className="flex items-center gap-1.5 mb-1.5">
            <label htmlFor={`${id}-minutes`} className="block text-[12.5px] font-semibold text-ink-900">{de ? "Minuten pro Tag" : "Minutes a day"}</label>
            <HelpTip about={de ? "Minuten pro Tag" : "Minutes a day"} language={de ? "german" : "english"}>
              {de ? "Diese Minuten kommen zu deinem Tag dazu — sie zählen nicht zu deiner Lernzeit." : "These minutes come on top of your day — they do not count in your daily budget."}
            </HelpTip>
          </div>
          <input id={`${id}-minutes`} type="number" inputMode="numeric" min={PROJECT_LIMITS.minutesMin} max={PROJECT_LIMITS.minutesMax} step={5} value={draft.minutes}
            onChange={(e) => set({ minutes: Number(e.currentTarget.value) || PROJECT_LIMITS.minutesDefault })} className={FIELD + " tnum"} />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-task`} className={LEGEND}>{de ? "Aufgabe und Rahmen" : "Task and frame"}</label>
        <textarea id={`${id}-task`} rows={6} value={draft.task} maxLength={PROJECT_LIMITS.taskMax} onChange={(e) => set({ task: e.currentTarget.value })}
          placeholder={de ? "Was sollst du vortragen? Dauer, Gruppe, Vorgaben der Dozentin, Bewertung …" : "What do you have to present? Length, group, the lecturer's requirements, grading …"} className={AREA} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" aria-disabled={!ready} className="btn-primary btn-md cursor-pointer">{project ? (de ? "Speichern" : "Save") : (de ? "Anlegen" : "Create")}</button>
        <button type="button" onClick={onCancel} className="btn-ghost btn-md cursor-pointer">{de ? "Abbrechen" : "Cancel"}</button>
      </div>
    </form>
  );
}

/** A source's state as he reads it. */
function stateText(s: ProjectSourceView, de: boolean): string {
  if (s.buildState === "building" || s.buildState === "facts") return de ? "wird gelesen" : "being read";
  if (s.buildState === "degraded") return de ? "unvollständig" : "incomplete";
  return de ? "fertig" : "ready";
}

/** „Löschen“ as a two-press confirm (IS-17): the first press arms it („Löschen?“), the second deletes; armed, it falls
 *  back by itself after `ARM_CONFIRM_MS`. */
function DeleteButton({ de, disabled, onDelete }: { de: boolean; disabled: boolean; onDelete: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), ARM_CONFIRM_MS);
    return () => window.clearTimeout(id);
  }, [armed]);
  return (
    <button type="button" disabled={disabled} onClick={() => (armed ? onDelete() : setArmed(true))} className={`btn-ghost btn-sm cursor-pointer ${armed ? "text-(--grade-fail-text)" : "is-quiet"}`}>
      {armed ? (de ? "Löschen?" : "Delete?") : (de ? "Löschen" : "Delete")}
    </button>
  );
}

/** One source: its title and state, what the team kept of it, its Kern concepts with the depth each has reached, and —
 *  once the team has finished with it — „Löschen“ (its facts, questions and his progress on them go with it). */
function SourceRow({ s, de, busy, onRemove }: { s: ProjectSourceView; de: boolean; busy: boolean; onRemove: (lectureId: string) => void }) {
  const building = s.buildState === "building" || s.buildState === "facts";
  return (
    <li className="border-t border-(--hairline-card) px-4 py-3 sm:px-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[14px] font-semibold text-ink-900 line-clamp-2">{s.title}</p>
        <span className={`flex items-center gap-1 shrink-0 ${building ? "" : "-mr-3"}`}>
          <span className={`pill pill-soft ${building ? "pill-outline" : s.buildState === "degraded" ? "pill-todo" : "pill-pass"}`}>{stateText(s, de)}</span>
          {!building && <DeleteButton de={de} disabled={busy} onDelete={() => onRemove(s.lectureId)} />}
        </span>
      </div>
      {s.units > 0 && (
        <p className="text-[13px] text-ink-600 mt-0.5 tnum">
          {de ? `${s.kern.length} ${s.kern.length === 1 ? "Kernkonzept" : "Kernkonzepte"} · ${s.units} ${s.units === 1 ? "Fakt" : "Fakten"} · ${s.learned} davon schon geübt`
            : `${s.kern.length} ${s.kern.length === 1 ? "core concept" : "core concepts"} · ${s.units} ${s.units === 1 ? "fact" : "facts"} · ${s.learned} of them practised`}
        </p>
      )}
      {s.kern.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {s.kern.map((k) => (
            <li key={k.id} className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="text-ink-900 line-clamp-1">{k.name}</span>
              <span className="text-ink-400 tnum shrink-0">{k.target > 0 ? (de ? `Tiefe ${Math.min(k.depth, k.target)} von ${k.target}` : `depth ${Math.min(k.depth, k.target)} of ${k.target}`) : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

interface ProjectCardProps {
  p: ProjectView;
  de: boolean;
  bundle: ConceptProjectsBundle;
  onStartRunde: (key: string) => void;
  onResumeRunde: (rundeId: string) => void;
}

/** What a project's day says when it has no Runde to start. */
function quietLine(p: ProjectView, de: boolean): string {
  if (!p.sources.length) return de ? "Füge eine Quelle hinzu — das Team liest sie und baut daraus Konzepte und Fragen." : "Add a source — the team reads it and builds concepts and questions from it.";
  if (p.sources.every((s) => s.buildState === "building" || s.buildState === "facts")) return de ? "Das Team liest die Quellen. Die erste Runde kommt, sobald Fragen geschrieben sind." : "The team is reading the sources. The first round comes once questions are written.";
  if ((p.day?.writing ?? 0) > 0) return de ? `${p.day?.writing} Fragen werden noch geschrieben.` : `${p.day?.writing} questions are still being written.`;
  return de ? "Für heute ist hier nichts mehr fällig." : "Nothing more is due here today.";
}

function ProjectCard({ p, de, bundle, onStartRunde, onResumeRunde }: ProjectCardProps) {
  const [editing, setEditing] = useState(false);
  const { data, saving, uploading, update, remove, addSources, removeSource } = bundle;
  // the Runden in the order Heute numbers them (`rundenByModule`: the started ones as he started them, then the planned),
  // so „Runde 1“ stays the one he did first
  const busy = saving === p.id, line = uploading[p.id], runden = rundenByModule(p.day?.runden ?? [])[0] ?? [];
  const lead = runden.find((r) => r.state !== "done");
  if (editing) {
    return <ProjectForm project={p} modules={data?.modules ?? []} busy={busy} de={de} onCancel={() => setEditing(false)} onSave={(draft) => void update(p.id, draft).then((ok) => { if (ok) setEditing(false); })} />;
  }
  const done = p.status === "done";
  return (
    <section className="card-surface overflow-hidden mb-4" aria-label={p.title}>
      <div className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          {p.parentSubject && <p className="text-[12px] text-ink-400 line-clamp-1 mb-0.5">{p.parentSubject}</p>}
          <h2 className="text-[17px] leading-snug font-semibold tracking-[-0.01em] text-ink-900">{p.title}</h2>
          <p className="text-[13px] text-ink-600 mt-0.5 tnum">
            {p.dueDate && p.daysLeft !== null ? `${dayText(p.dueDate, de)} · ${daysLeftLabel(p.daysLeft, de)}` : (de ? "Kein Termin" : "No date")}
            {done ? (de ? " · abgeschlossen" : " · finished") : p.day ? (de ? ` · heute ${p.day.doneMin} von ${p.day.budgetMin} Min` : ` · today ${p.day.doneMin} of ${p.day.budgetMin} min`) : ""}
          </p>
        </div>
        <button type="button" onClick={() => setEditing(true)} className="btn-ghost btn-sm cursor-pointer shrink-0 -mr-3">{de ? "Bearbeiten" : "Edit"}</button>
      </div>

      {!done && runden.map((r, i) => (
        <RundeRow key={r.key} r={r} no={i + 1} of={runden.length} own={ownTopics(r, runden)} lead={r === lead} de={de} onStart={onStartRunde} onResume={onResumeRunde} keyed={false} />
      ))}
      {!done && !lead && <p className="border-t border-(--hairline-card) px-4 py-3 sm:px-5 text-[13px] leading-relaxed text-ink-600">{quietLine(p, de)}</p>}
      {!done && (p.day?.waiting ?? 0) > 0 && (
        <p className="px-4 pb-3 sm:px-5 text-[12.5px] leading-snug text-ink-400 tnum">
          {de ? `${p.day?.waiting} neue Fakten warten auf die nächsten Tage.` : `${p.day?.waiting} new facts wait for the next days.`}
        </p>
      )}

      {p.task && (
        <details className="border-t border-(--hairline-card) group">
          <summary className="px-4 py-3 sm:px-5 flex items-center justify-between gap-3 cursor-pointer press-row text-[13px] font-semibold text-ink-900 list-none">
            {de ? "Aufgabe und Rahmen" : "Task and frame"}
            <ChevronDownIcon className="w-4 h-4 text-ink-400 transition-transform group-open:rotate-180" strokeWidth={1.8} />
          </summary>
          <p className="px-4 pb-4 sm:px-5 text-[13.5px] leading-relaxed text-ink-700 whitespace-pre-wrap">{p.task}</p>
        </details>
      )}

      <div className="border-t border-(--hairline-card) px-4 pt-3 sm:px-5">
        <p className="caps-label">{de ? `Quellen · ${p.sources.length}` : `Sources · ${p.sources.length}`}</p>
      </div>
      {p.sources.length > 0 && <ul className="mt-3">{p.sources.map((s) => <SourceRow key={s.lectureId} s={s} de={de} busy={saving === s.lectureId} onRemove={(id) => void removeSource(id)} />)}</ul>}
      <div className="px-4 py-3 sm:px-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        {!done && (line ? (
          <p role="status" className="text-[13px] text-ink-600">{line}</p>
        ) : (
          <div>
            <input id={`project-${p.id}-files`} type="file" multiple accept={SOURCE_ACCEPT} className="sr-only peer"
              onChange={(e) => {
                // the pick before the reset: clearing the value clears `files` (and lets the same file be picked again)
                const picked = [...(e.target.files ?? [])];
                e.target.value = "";
                if (picked.length) void addSources(p.id, picked);
              }} />
            <label htmlFor={`project-${p.id}-files`} className="btn-secondary btn-sm cursor-pointer peer-focus-visible:border-(--focus-ring) peer-focus-visible:shadow-[0_0_0_3px_var(--focus-halo)]">
              <DocumentArrowUpIcon className="w-4 h-4" strokeWidth={1.6} />
              {de ? "Quelle hinzufügen" : "Add a source"}
            </label>
          </div>
        ))}
        {!done && !line && <span className="text-[12.5px] text-ink-400">{de ? "PDF oder Word" : "PDF or Word"}</span>}
        <span className="flex-1" />
        <button type="button" disabled={busy} onClick={() => void update(p.id, { status: done ? "active" : "done" })} className={`btn-ghost btn-sm is-quiet cursor-pointer ${p.sources.length ? "-mr-3" : ""}`}>
          {done ? (de ? "Wieder aufnehmen" : "Reopen") : (de ? "Abschließen" : "Finish")}
        </button>
        {p.sources.length === 0 && <DeleteButton de={de} disabled={busy} onDelete={() => void remove(p.id)} />}
      </div>
    </section>
  );
}

export interface ConceptProjectsProps {
  projects: ConceptProjectsBundle;
  language: string;
  /** „Runde starten“ / „Fortsetzen“ on a project's Runde: the desk's Runde view opens it. */
  onStartRunde: (key: string) => void;
  onResumeRunde: (rundeId: string) => void;
}

/** The section: its heading, „Neues Referat“ (the form in its place while open), then a card per project — the ones he
 *  works on first, the finished ones after them. */
export function ConceptProjects({ projects, language, onStartRunde, onResumeRunde }: ConceptProjectsProps) {
  const de = language !== "english"; // German unless the account is English
  const [adding, setAdding] = useState(false);
  const { data, failed, saving, create, reload } = projects;
  const list = data?.projects ?? [];
  return (
    <div>
      <header className="mb-6 sm:mb-8 md:mb-10">
        <div className="flex items-center gap-2.5">
          <h1 className="font-display text-[34px] sm:text-[40px] tracking-[-0.02em] leading-[1.05] text-ink-900" style={{ fontWeight: 470 }}>
            {de ? "Referat" : "Project"}
          </h1>
          <HelpTip about={de ? "Referat" : "Project"} language={language}>
            {de ? "Ein eigener Bereich für ein Referat oder Projekt: Quellen sammeln, in eigenen Runden lernen — getrennt von deinem Tag. Lege eines an, gib die Aufgabe ein und lade deine Quellen hoch — das Team baut daraus Konzepte und Fragen."
              : "A place of its own for a presentation or project: collect sources, study in rounds of their own — apart from your day. Create one, enter the task and upload your sources — the team builds concepts and questions from them."}
          </HelpTip>
        </div>
      </header>

      {adding ? (
        <ProjectForm modules={data?.modules ?? []} busy={saving === "create"} de={de} onCancel={() => setAdding(false)} onSave={(draft) => void create(draft).then((ok) => { if (ok) setAdding(false); })} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="btn-secondary btn-md cursor-pointer mb-4">
          <PlusIcon className="w-4 h-4" strokeWidth={1.8} />
          {de ? "Neues Referat" : "New project"}
        </button>
      )}

      {data === null && !failed && <div className="card-surface p-12 flex flex-col items-center text-center"><p className="text-ink-400 text-sm">{de ? "Lädt…" : "Loading…"}</p></div>}
      {failed && data === null && (
        <div className="card-surface p-8 flex flex-col items-center text-center gap-3">
          <p className="text-ink-600 text-sm">{de ? "Die Referate ließen sich nicht laden." : "The projects could not be loaded."}</p>
          <button type="button" onClick={() => void reload()} className="btn-secondary btn-sm cursor-pointer">{de ? "Nochmal versuchen" : "Try again"}</button>
        </div>
      )}
      {data !== null && list.length === 0 && !adding && (
        <div className="card-surface p-8 sm:p-12 text-center">
          <p className="text-ink-600 text-sm">{de ? "Noch kein Referat." : "No project yet."}</p>
        </div>
      )}
      {list.map((p) => <ProjectCard key={p.id} p={p} de={de} bundle={projects} onStartRunde={onStartRunde} onResumeRunde={onResumeRunde} />)}
    </div>
  );
}
