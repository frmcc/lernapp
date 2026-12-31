"use client";
// ConceptProfileForm, ConceptProfileList: one module × Teil's exam profile (book §6.8, O16, O23, D37) and the exam panel's
// „Modulprofil“ lines, one per Teil, each opening its form; `newProfileKey` and `newProfileDraft` name and seed a new
// profile's form (the library's „Profil ausfüllen“ seeds it alike). Props only.

import type { ReactNode } from "react";
import { ChevronDownIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { ModuleExams } from "@/components/reviews/ModuleExams";
import { HelpTip } from "@/components/ui/HelpTip";
import { MODULE_CODE_MAX } from "@/lib/concepts/concept-facts";
import { DERIVED_MODULE_PREFIX, EXAM_FORMAT_LABEL, label, practiceNote } from "@/lib/concepts/concept-labels";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { EXAM_FORMATS, PROFILE_LIMITS, effectiveMix, formatMixSum, formatMixValid, type ExamFormat, type ModuleProfile } from "@/lib/concepts/concept-profile";
import type { ConceptModuleSummary, ProfilesData } from "@/lib/concepts/library-views";
import { fmtPercent } from "@/lib/ui/format";

/** One stepper press: shares are whole multiples of 5 (`concept-profile.ts › formatMixValid`). */
const MIX_STEP = 5;
/** The aids the form offers, stored by their German names (`ModuleProfile.aids` is free text; other stored ones stay listed). */
const AIDS = [{ value: "Taschenrechner", en: "Calculator" }, { value: "Formelsammlung", en: "Formula sheet" }] as const;
type Opt<T> = { value: T; de: string; en: string };
const TEILE: Opt<0 | 1 | 2>[] = [{ value: 0, de: "ganzes Modul", en: "whole module" }, { value: 1, de: "Teilklausur I", en: "Part exam I" }, { value: 2, de: "Teilklausur II", en: "Part exam II" }];
const LITERATURE: Opt<boolean>[] = [{ value: false, de: "nur Folien", en: "slides only" }, { value: true, de: "Folien + Buchkapitel", en: "slides + book chapters" }];
const SOFTWARE: Opt<NonNullable<ModuleProfile["software"]>>[] = [{ value: "spss", de: "SPSS", en: "SPSS" }, { value: "r", de: "R", en: "R" }, { value: "none", de: "keine", en: "none" }];
const SOURCES: Opt<NonNullable<ModuleProfile["source"]>>[] = [
  { value: "trainex", de: "TraiNex / Modulhandbuch", en: "TraiNex / module handbook" }, { value: "lecturer", de: "Dozent:in", en: "Lecturer" },
  { value: "altklausur", de: "Altklausur", en: "Past paper" }, { value: "estimate", de: "geschätzt", en: "estimated" },
];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** „10.12.2026“ / "10 Dec 2026", read from the yyyy-mm-dd string itself (no time zone, no client clock). */
function dateText(iso: string, de: boolean): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return de ? `${d}.${m}.${y}` : `${Number(d)} ${MONTHS_EN[Number(m) - 1] ?? m} ${y}`;
}

/** The form's DOM id from its key (a key may hold a subject's spaces): its safe characters plus a short hash. Its trigger
 *  (`ConceptProfileList`'s „Bearbeiten“, „Profil ausfüllen“, „Teil hinzufügen“) names it in `aria-controls`; closing hands it the focus. */
export function profileFormId(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return `cpf-${key.replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 40)}-${(h & 0xffff).toString(16)}`;
}

/** „Welche Kapitel?“: one chapter per line, blank lines dropped. */
const chaptersOf = (text: string): string[] => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

type ModuleKey = Pick<ConceptModuleSummary, "semester" | "subjectMain">;
/** A new profile's form key, "new|<semester>|<subjectMain>|<teil>" (a stored profile's is its id). */
export const newProfileKey = (m: ModuleKey, teil: 0 | 1 | 2): string => `new|${m.semester}|${m.subjectMain}|${teil}`;

/** A new profile's first draft: format unknown, nothing chosen, linked to `examId`, the module's code as he knows it — a
 *  derived „S:“ key as "" (the server derives it; a typed one would be refused, VIS11-1). The hook stores it on opening,
 *  so a save sends what the form shows. */
export function newProfileDraft(m: ModuleKey & Pick<ConceptModuleSummary, "moduleCode">, teil: 0 | 1 | 2, examId: string | null): ModuleProfile {
  return {
    id: null, semester: m.semester, subjectMain: m.subjectMain, moduleCode: m.moduleCode.startsWith(DERIVED_MODULE_PREFIX) ? "" : m.moduleCode, teil, examId,
    formatMix: {}, durationMin: null, aids: [], literature: { slides: true, chapters: [] }, teilScope: "own", software: null, successorCode: null,
    hasAltklausur: false, source: null, note: "", confirmedAt: null,
  };
}

const FIELD = "input-inset h-11 w-full px-3 text-base sm:text-[13px]";
const AREA = "input-inset w-full px-3 py-2.5 text-base sm:text-[13px] leading-[1.5] resize-y";
const LEGEND = "block text-[12.5px] font-semibold text-ink-900 mb-1.5";
const CHOICE = "inline-flex items-center gap-2 min-h-11 pr-3 text-[13px] text-ink-900 cursor-pointer";
const BOX = "w-4 h-4 cursor-pointer";
const STEP = "w-9 h-9 rounded-[10px] bg-paper-2 text-[15px] font-semibold text-ink-900 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";
const toggleCls = (on: boolean) => `h-9 px-3 rounded-[10px] text-[12.5px] font-semibold cursor-pointer transition-colors ${on ? "bg-ink-900 text-paper-0" : "bg-paper-2 text-ink-600 hover:text-ink-900"}`;
const TRIGGER = "btn-ghost is-bar"; // level with the 44 px SECONDARY beside it (SY5)
const SECONDARY = "btn-secondary btn-md cursor-pointer";

/** One labelled control; `narrow` caps a short one at 320 px from sm on, `help` is the label's „?“ (HelpTip). */
function Field({ id, text, narrow = false, help, children }: { id: string; text: string; narrow?: boolean; help?: ReactNode; children: ReactNode }) {
  return (
    <div className={narrow ? "sm:max-w-xs" : undefined}>
      <div className="flex items-center gap-1.5 mb-1.5"><label htmlFor={id} className="block text-[12.5px] font-semibold text-ink-900">{text}</label>{help}</div>
      {children}
    </div>
  );
}
/** A radio group: its legend, one choice per option, then whatever belongs to it. */
function Radios<T>({ name, legend, options, value, onPick, de, children }: {
  name: string; legend: string; options: readonly Opt<T>[]; value: T | null; onPick: (v: T) => void; de: boolean; children?: ReactNode;
}) {
  return (
    <fieldset>
      <legend className={LEGEND}>{legend}</legend>
      <div className="flex flex-wrap gap-x-2">
        {options.map((o) => (
          <label key={String(o.value)} className={CHOICE}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onPick(o.value)} className={BOX} />
            {de ? o.de : o.en}
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  );
}
function Check({ checked, onToggle, text }: { checked: boolean; onToggle: () => void; text: string }) {
  return <label className={CHOICE}><input type="checkbox" checked={checked} onChange={onToggle} className={BOX} />{text}</label>;
}

export interface ConceptProfileFormProps {
  /** Its key in the hook's drafts (`profile.id`, else "new|<semester>|<subjectMain>|<teil>"); element ids derive from it. */
  formKey: string;
  /** What the form shows; every change goes out whole through `onDraft`. A derived „S:“ code shows (and saves) as "". */
  draft: ModuleProfile;
  /** This module's Exam rows: the „Klausur“ select and „Termin eintragen“ (`ModuleExams`, the one path for exam dates, D50). */
  examRows: ProfilesData["exams"];
  /** Exam rows another profile links: offered disabled (a second link answers 409 „exam_linked“). */
  takenExamIds?: readonly string[];
  language: string;
  saving: boolean;
  /** The last save's refusal as text, shown under the buttons. */
  error: string | null;
  onDraft: (p: ModuleProfile) => void;
  /** „Speichern“ (false) / „Profil bestätigen“ (true). */
  onSave: (confirm: boolean) => void;
  /** Closes the form; the draft is kept. */
  onClose: () => void;
  onAddExam: (label: string, dateISO: string) => Promise<boolean>;
  onUpdateExam: (id: string, label: string, dateISO: string) => Promise<boolean>;
  onDeleteExam: (id: string) => Promise<boolean>;
}

export function ConceptProfileForm({
  formKey, draft, examRows, takenExamIds = [], language, saving, error, onDraft, onSave, onClose, onAddExam, onUpdateExam, onDeleteExam,
}: ConceptProfileFormProps) {
  const de = language !== "english"; // German unless the account is English
  const lang = de ? "german" : "english";
  const id = profileFormId(formKey);
  const L = PROFILE_LIMITS;
  const set = (patch: Partial<ModuleProfile>) => onDraft({ ...draft, ...patch });

  const mix = draft.formatMix;
  const sum = formatMixSum(mix);
  const unknown = sum === 0; // {} = format unknown: the labelled default holds
  const mixOk = formatMixValid(mix);
  const durationOk = draft.durationMin === null || (Number.isInteger(draft.durationMin) && draft.durationMin >= L.durationMin && draft.durationMin <= L.durationMax);
  const blocked = saving || !mixOk || !durationOk || draft.note.trim().length > L.noteMax;
  const chapters = draft.literature.chapters;
  const withChapters = chapters.length > 0; // [""] = „Folien + Buchkapitel“ chosen, none typed yet (the store drops it)
  const aidKey = (a: string) => a.trim().toLowerCase();
  const hasAid = (a: string) => draft.aids.some((x) => aidKey(x) === aidKey(a));
  const aids = [...AIDS.map((a) => ({ value: a.value as string, text: de ? a.value : a.en })),
    ...draft.aids.filter((x) => !AIDS.some((k) => aidKey(k.value) === aidKey(x))).map((a) => ({ value: a, text: a }))];
  /** One share stepped; zero shares leave the mix (all zero = {} = unknown). */
  const setShare = (f: ExamFormat, v: number) => {
    const next: Partial<Record<ExamFormat, number>> = {};
    for (const g of EXAM_FORMATS) {
      const x = g === f ? v : mix[g] ?? 0;
      if (x > 0) next[g] = x;
    }
    set({ formatMix: next });
  };
  const defaultShare = fmtPercent(CONCEPT_POLICY.format.defaultClosedShare * 100, lang);
  const practice = sum === 100 && mixOk ? practiceNote(mix, de, (v) => fmtPercent(v, lang)) : null; // what the mix does once confirmed

  return (
    <div id={id} role="group" aria-labelledby={`${id}-title`} data-profile-form={formKey} className="rounded-[14px] border border-(--hairline-card) bg-paper-1 p-4 md:p-5 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-1.5">
          <h3 id={`${id}-title`} className="text-[15px] font-semibold tracking-[-0.01em] font-sans text-ink-900">{de ? "Modulprofil" : "Module profile"}</h3>
          <HelpTip about={de ? "Modulprofil" : "Module profile"} language={language}>
            {de
              ? "Aus TraiNex, Modulhandbuch oder von der Dozentin — bestimmt, in welchem Format du vor der Klausur übst."
              : "From TraiNex, the module handbook or the lecturer — decides the format you practise in before the exam."}
          </HelpTip>
        </div>
        <button
          type="button"
          onClick={() => {
            // the focus goes back to the trigger that names this form (it stays on screen), never to the page body
            if (typeof document !== "undefined") document.querySelector<HTMLElement>(`[aria-controls="${id}"]`)?.focus();
            onClose();
          }}
          aria-label={de ? "Schließen" : "Close"}
          className="tap-target btn-ghost-icon w-9 h-9 -mr-1.5 flex items-center justify-center cursor-pointer shrink-0"
        >
          <XMarkIcon className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>

      <Field narrow id={`${id}-code`} text={de ? "Modulkürzel" : "Module code"}
        help={<HelpTip id={`${id}-code-hint`} about={de ? "Modulkürzel" : "Module code"} language={language}>{de ? "Ein neues Kürzel gilt für alle Vorlesungen des Moduls." : "A new code applies to every lecture of the module."}</HelpTip>}>
        <input id={`${id}-code`} type="text" autoFocus value={draft.moduleCode.startsWith(DERIVED_MODULE_PREFIX) ? "" : draft.moduleCode} maxLength={MODULE_CODE_MAX}
          placeholder={de ? "z. B. M5" : "e.g. M5"} aria-describedby={`${id}-code-hint`} onChange={(e) => set({ moduleCode: e.currentTarget.value })} className={FIELD} />
      </Field>

      <Radios name={`${id}-teil`} legend={de ? "Teil" : "Part"} options={TEILE} value={draft.teil} de={de}
        onPick={(teil) => set({ teil, teilScope: teil === 2 ? draft.teilScope : "own" })} />

      <Field id={`${id}-exam`} text={de ? "Klausur" : "Exam"}>
        <select id={`${id}-exam`} value={draft.examId ?? ""} onChange={(e) => set({ examId: e.currentTarget.value || null })} className={FIELD + " cursor-pointer"}>
          <option value="">{de ? "— keine —" : "— none —"}</option>
          {examRows.map((e) => (
            <option key={e.id} value={e.id} disabled={e.id !== draft.examId && takenExamIds.includes(e.id)}>{`${e.label} · ${dateText(e.date, de)}`}</option>
          ))}
        </select>
        <details className="group/date mt-2">
          <summary className="list-none [&::-webkit-details-marker]:hidden inline-flex items-center min-h-11 text-[12.5px] font-semibold text-ink-600 hover:text-ink-900 cursor-pointer">
            {de ? "Termin eintragen" : "Add a date"}
            <ChevronDownIcon aria-hidden className="ml-1 h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform duration-200 group-open/date:rotate-180" strokeWidth={2} />
          </summary>
          <div className="mt-1 rounded-[12px] overflow-hidden border border-(--hairline-card) [&>div]:border-b-0">
            <ModuleExams exams={examRows} language={lang} onAdd={onAddExam} onUpdate={onUpdateExam} onDelete={onDeleteExam} stack />
          </div>
        </details>
      </Field>

      <Field narrow id={`${id}-duration`} text={de ? "Dauer (Minuten)" : "Duration (minutes)"}>
        <input id={`${id}-duration`} type="number" inputMode="numeric" min={L.durationMin} max={L.durationMax} step={5} value={draft.durationMin ?? ""}
          aria-invalid={!durationOk || undefined} className={FIELD + " tnum"}
          onChange={(e) => { const v = e.currentTarget.value.trim(); set({ durationMin: v === "" ? null : Math.trunc(Number(v)) }); }} />
        {!durationOk && <p className="text-[11.5px] text-(--grade-fail-text) mt-1 tnum">{`${L.durationMin}–${L.durationMax} ${de ? "Minuten" : "minutes"}`}</p>}
      </Field>

      <fieldset>
        <legend className={LEGEND}>{de ? "Aufgabenformat (Anteil an Punkten)" : "Item format (share of points)"}</legend>
        <div className="flex items-center">
          <Check checked={unknown} text={de ? "Format noch unbekannt" : "Format not known yet"}
            onToggle={() => set({ formatMix: unknown ? effectiveMix(null, draft.software === "spss" || draft.software === "r") : {} })} />
          {unknown && (
            <HelpTip about={de ? "Format noch unbekannt" : "Format not known yet"} language={language} className="-ml-1.5">
              {de
                ? `Bis dahin gilt der Standard: ${defaultShare} deiner Kurzfragen als Einfachwahl, dazu „Stimmt das?“-Aussagen; alles andere offen.`
                : `Until then the default applies: ${defaultShare} of your quick items as single choice, plus "True or false?" statements; everything else open.`}
            </HelpTip>
          )}
        </div>
        <ul className="flex flex-col">
          {EXAM_FORMATS.map((f) => {
            const v = mix[f] ?? 0, name = label(EXAM_FORMAT_LABEL, f, de);
            return (
              <li key={f} data-format={f} className="flex items-center justify-between gap-3 min-h-11 border-t border-(--hairline-card) first:border-t-0">
                <span className={`min-w-0 text-[13px] ${unknown ? "text-ink-400" : "text-ink-900"}`}>{name}</span>
                <span className="shrink-0 inline-flex items-center gap-1">
                  <button type="button" aria-label={`${name}: −${fmtPercent(MIX_STEP, lang)}`} disabled={unknown || v <= 0} onClick={() => setShare(f, v - MIX_STEP)} className={STEP}>−</button>
                  <span className="w-12 text-center text-[13px] text-ink-900 tnum">{fmtPercent(v, lang)}</span>
                  <button type="button" aria-label={`${name}: +${fmtPercent(MIX_STEP, lang)}`} disabled={unknown || sum >= 100} onClick={() => setShare(f, v + MIX_STEP)} className={STEP}>+</button>
                </span>
              </li>
            );
          })}
        </ul>
        {!unknown && (
          <div className="mt-2 flex items-center gap-1.5">
            <p aria-live="polite" className="text-[12.5px] text-ink-600 tnum">
              {de ? `Summe ${fmtPercent(sum, lang)} — noch ${fmtPercent(Math.max(0, 100 - sum), lang)} offen` : `Sum ${fmtPercent(sum, lang)} — ${fmtPercent(Math.max(0, 100 - sum), lang)} left`}
            </p>
            {practice && (
              <HelpTip about={de ? "Aufgabenformat" : "Item format"} language={language}><span data-profile-practice>{practice}</span></HelpTip>
            )}
          </div>
        )}
        {!mixOk && <p className="text-[12.5px] text-(--grade-fail-text) mt-1">{de ? `Die Anteile müssen ${fmtPercent(100, lang)} ergeben.` : `Shares must add up to ${fmtPercent(100, lang)}.`}</p>}
      </fieldset>

      <div role="group" aria-labelledby={`${id}-aids`}>
        <p id={`${id}-aids`} className={LEGEND}>{de ? "Hilfsmittel" : "Aids"}</p>
        <div className="flex flex-wrap gap-1.5">
          {aids.map((a) => (
            <button key={a.value} type="button" aria-pressed={hasAid(a.value)} className={toggleCls(hasAid(a.value))}
              onClick={() => set({ aids: hasAid(a.value) ? draft.aids.filter((x) => aidKey(x) !== aidKey(a.value)) : [...draft.aids, a.value] })}>
              {a.text}
            </button>
          ))}
          <button type="button" aria-pressed={draft.aids.length === 0} onClick={() => set({ aids: [] })} className={toggleCls(draft.aids.length === 0)}>{de ? "keine" : "none"}</button>
        </div>
      </div>

      <Radios name={`${id}-lit`} legend={de ? "Prüfungsliteratur" : "Exam literature"} options={LITERATURE} value={withChapters} de={de}
        onPick={(book) => set({ literature: { slides: true, chapters: book ? (chapters.length ? chapters : [""]) : [] } })}>
        {withChapters && (
          <div className="mt-1">
            <label htmlFor={`${id}-chapters`} className="block text-[12px] text-ink-600 mb-1">{de ? "Welche Kapitel?" : "Which chapters?"}</label>
            {/* Uncontrolled: the field keeps what he types (a line break included), the draft the chapters it holds. */}
            <textarea id={`${id}-chapters`} rows={3} defaultValue={chapters.filter(Boolean).join("\n")} placeholder={de ? "Ein Kapitel pro Zeile" : "One chapter per line"}
              onChange={(e) => { const list = chaptersOf(e.currentTarget.value); set({ literature: { slides: true, chapters: list.length ? list : [""] } }); }} className={AREA} />
          </div>
        )}
      </Radios>

      <Radios name={`${id}-sw`} legend="Software" options={SOFTWARE} value={draft.software} de={de} onPick={(software) => set({ software })} />

      <Field narrow id={`${id}-successor`} text={de ? "Nachfolgemodul" : "Successor module"}>
        <input id={`${id}-successor`} type="text" value={draft.successorCode ?? ""} maxLength={MODULE_CODE_MAX} placeholder={de ? "z. B. M24" : "e.g. M24"}
          onChange={(e) => set({ successorCode: e.currentTarget.value === "" ? null : e.currentTarget.value })} className={FIELD} />
      </Field>

      <div className="flex flex-col">
        {draft.teil === 2 && (
          <Check checked={draft.teilScope === "cumulative"} text={de ? "Teil II prüft auch Teil I" : "Part II also covers Part I"}
            onToggle={() => set({ teilScope: draft.teilScope === "cumulative" ? "own" : "cumulative" })} />
        )}
        <Check checked={draft.hasAltklausur} text={de ? "Altklausur vorhanden" : "Past paper available"} onToggle={() => set({ hasAltklausur: !draft.hasAltklausur })} />
      </div>

      <Field narrow id={`${id}-source`} text={de ? "Quelle" : "Source"}>
        <select id={`${id}-source`} value={draft.source ?? ""} onChange={(e) => set({ source: SOURCES.find((s) => s.value === e.currentTarget.value)?.value ?? null })} className={FIELD + " cursor-pointer"}>
          <option value="">—</option>
          {SOURCES.map((s) => <option key={s.value} value={s.value}>{de ? s.de : s.en}</option>)}
        </select>
      </Field>

      <Field id={`${id}-note`} text={de ? "Hinweis für die Vorlesungen" : "Note for the lectures"}>
        <textarea id={`${id}-note`} rows={2} value={draft.note} maxLength={L.noteMax} aria-describedby={`${id}-note-count`} onChange={(e) => set({ note: e.currentTarget.value })} className={AREA} />
        <p id={`${id}-note-count`} className="text-[11.5px] text-ink-400 mt-1 text-right tnum">{`${draft.note.length}/${L.noteMax}`}</p>
      </Field>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={blocked} aria-busy={saving || undefined} onClick={() => onSave(true)}
            className="btn-primary btn-md cursor-pointer w-full sm:w-auto disabled:opacity-40 disabled:cursor-not-allowed">
            {de ? "Profil bestätigen" : "Confirm profile"}
          </button>
          <button type="button" disabled={blocked} aria-busy={saving || undefined} onClick={() => onSave(false)} className={SECONDARY + " w-full sm:w-auto disabled:opacity-40 disabled:cursor-not-allowed"}>
            {de ? "Speichern" : "Save"}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-[12.5px] text-(--grade-fail-text)">{error}</p>}
      </div>
    </div>
  );
}

export interface ConceptProfileListProps {
  /** The module: its (semester, subject) key and its code. */
  module: Pick<ConceptModuleSummary, "semester" | "subjectMain" | "moduleCode">;
  /** This module's stored profiles. */
  stored: ModuleProfile[];
  /** This module's Exam rows. */
  examRows: ProfilesData["exams"];
  /** What a new profile links at first: the module's one upcoming exam no profile links, else null. */
  defaultExamId: string | null;
  /** The open form's key (one at a time): `profile.id`, or `newProfileKey`. */
  formOpen: string | null;
  drafts: Readonly<Record<string, ModuleProfile>>;
  saving: boolean;
  formError: string | null;
  language: string;
  /** Opens a form; `initial` becomes its draft unless one was kept (`useConceptProfiles › openForm`). */
  onOpenForm: (key: string, initial: ModuleProfile) => void;
  onCloseForm: () => void;
  onDraft: (key: string, p: ModuleProfile) => void;
  onSaveProfile: (key: string, confirm: boolean) => void;
  onConfirmProfile: (id: string) => void;
  onAddExam: (label: string, dateISO: string) => Promise<boolean>;
  onUpdateExam: (id: string, label: string, dateISO: string) => Promise<boolean>;
  onDeleteExam: (id: string) => Promise<boolean>;
}

/**
 * „Modulprofil“ in the exam panel: one line per Teil (O23) — its format, or „Standard, bis du das Klausurformat eingetragen
 * hast“ while unconfirmed or unknown (so too while none exists, beside „Profil ausfüllen“: the module card says it is
 * missing) — with its form below while its key is open; „Teil hinzufügen“ while Teil I or II is free. Each trigger toggles
 * its form, seeding the draft as it opens (a derived „S:“ code as ""), and names it in `aria-controls`.
 */
export function ConceptProfileList(p: ConceptProfileListProps) {
  const { module: m, stored, examRows, formOpen, drafts } = p;
  const de = p.language !== "english"; // German unless the account is English
  const lang = de ? "german" : "english";
  const prefix = newProfileKey(m, 0).slice(0, -1);
  const seedOf = (s: ModuleProfile): ModuleProfile => (s.moduleCode.startsWith(DERIVED_MODULE_PREFIX) ? { ...s, moduleCode: "" } : s);
  const openNew = formOpen !== null && formOpen.startsWith(prefix) ? formOpen : null;
  const openTeil = openNew === null ? null : TEILE.find((t) => String(t.value) === openNew.slice(prefix.length))?.value ?? 0;
  const freeTeil = ([1, 2] as const).find((t) => !stored.some((s) => s.teil === t)) ?? null;
  const trigger = (key: string, seed: ModuleProfile, text: string, cls: string) => (
    <button type="button" aria-expanded={formOpen === key} aria-controls={profileFormId(key)} className={cls}
      onClick={() => (formOpen === key ? p.onCloseForm() : p.onOpenForm(key, seed))}>
      {text}
    </button>
  );
  const form = (key: string, seed: ModuleProfile) => (
    <ConceptProfileForm
      formKey={key} draft={drafts[key] ?? seed} examRows={examRows} takenExamIds={stored.filter((s) => s.id !== key && s.examId).map((s) => s.examId as string)}
      language={p.language} saving={p.saving} error={p.formError} onDraft={(d) => p.onDraft(key, d)} onSave={(confirm) => p.onSaveProfile(key, confirm)}
      onClose={p.onCloseForm} onAddExam={p.onAddExam} onUpdateExam={p.onUpdateExam} onDeleteExam={p.onDeleteExam}
    />
  );
  const byDefault = de ? "Standard, bis du das Klausurformat eingetragen hast" : "Default until you enter the exam format";

  return (
    <section className="flex flex-col gap-3">
      {openNew === null && !stored.some((s) => s.id === formOpen) && <p className="caps-label">{de ? "Modulprofil" : "Module profile"}</p>}
      {stored.length === 0 && (
        <div data-profile="none" className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          <p className="flex-1 min-w-0 text-[13px] text-ink-900">{byDefault}</p>
          {trigger(newProfileKey(m, 0), newProfileDraft(m, 0, p.defaultExamId), de ? "Profil ausfüllen" : "Fill in profile", SECONDARY)}
        </div>
      )}
      {stored.map((s) => {
        const key = s.id ?? `${prefix}${s.teil}`, open = formOpen === key;
        const exam = s.examId ? examRows.find((e) => e.id === s.examId) : undefined;
        const name = TEILE.find((t) => t.value === s.teil)?.[de ? "de" : "en"] ?? "";
        const summary = s.confirmedAt !== null && formatMixSum(s.formatMix) === 100
          ? [...EXAM_FORMATS.filter((f) => (s.formatMix[f] ?? 0) > 0).map((f) => `${label(EXAM_FORMAT_LABEL, f, de)} ${fmtPercent(s.formatMix[f] ?? 0, lang)}`),
            ...(s.durationMin ? [`${s.durationMin} ${de ? "Min" : "min"}`] : [])].join(" · ")
          : byDefault;
        return (
          <div key={key} data-profile={s.teil} className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
              <p className="flex-1 min-w-0 text-[13px] text-ink-900 tnum">
                <span className="font-semibold">{name.charAt(0).toUpperCase() + name.slice(1)}</span>
                {`${exam ? ` · ${exam.label} ${dateText(exam.date, de)}` : ""}: ${summary}`}
              </p>
              <div className="flex flex-wrap gap-2">
                {s.id && !s.confirmedAt && !open && (
                  <button type="button" disabled={p.saving} onClick={() => p.onConfirmProfile(s.id as string)} className={SECONDARY + " disabled:opacity-40 disabled:cursor-not-allowed"}>
                    {de ? "Profil bestätigen" : "Confirm profile"}
                  </button>
                )}
                {trigger(key, seedOf(s), de ? "Bearbeiten" : "Edit", TRIGGER + " max-sm:first:-ml-3 sm:-mr-3")}
              </div>
            </div>
            {open && form(key, seedOf(s))}
          </div>
        );
      })}
      {openNew !== null && form(openNew, newProfileDraft(m, openTeil ?? 0, p.defaultExamId))}
      {stored.length > 0 && freeTeil !== null && <div>{trigger(newProfileKey(m, freeTeil), newProfileDraft(m, freeTeil, p.defaultExamId), de ? "Teil hinzufügen" : "Add a part", TRIGGER + " is-edge")}</div>}
    </section>
  );
}
