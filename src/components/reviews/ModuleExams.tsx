"use client";
// ModuleExams: the exam chips (Prüfungen) of one library module, with inline add, edit and delete; the parent persists.

import { useEffect, useState } from "react";
import { HelpTip } from "@/components/ui/HelpTip";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";
import { AcademicCapIcon, CheckIcon, PencilIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { examCountdownLabel, examDaysUntil, examLocalDate, type ExamRow } from "@/lib/reviews/exam-dates";

/** A `stack` chip: below sm it wraps — the title over the date, the countdown and the buttons — in a rounded box; from sm the pill. */
const STACKED = "inline-flex max-sm:flex-wrap items-center gap-x-1.5 max-sm:gap-y-0.5 max-sm:min-h-7 sm:h-7 max-sm:py-1 pl-2.5 pr-1 max-sm:rounded-[14px] sm:rounded-full";

/**
 * Per-module exam manager ("Prüfungen") shown inside an expanded library
 * module: quiet chip list with inline add/edit/delete. Multiple exams per
 * module are first-class (Midterm + Klausur); labels are free text. The
 * parent owns persistence — every change re-derives the module's review
 * dates server-side, and deleting the last exam restores the pure ladder.
 */
export function ModuleExams({
  exams, language, onAdd, onUpdate, onDelete, stack = false,
}: {
  exams: ExamRow[];
  language: string;
  onAdd: (label: string, dateISO: string) => Promise<boolean>;
  onUpdate: (id: string, label: string, dateISO: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  /** Konzept-Lernen's exam panel and profile form only (P13 visual check VIS13-2): below sm a chip's title takes a line of
   *  its own above its date and countdown, which never break, and so does the add/edit form's label field above its date
   *  and buttons. Without it every chip and the form are one line each, as the library has them. */
  stack?: boolean;
}) {
  const de = language === "german";
  const [editing, setEditing] = useState<string | null>(null); // exam id or "new"
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  // Deleting an exam re-derives the module's review dates — two presses, like
  // every destructive control (IS-17), and the chip dims while the server
  // works (it stayed live for two round-trips, and a second tap deleted again).
  const [deleteArmed, setDeleteArmed] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!deleteArmed) return;
    const timeoutId = window.setTimeout(() => setDeleteArmed(null), ARM_CONFIRM_MS);
    return () => window.clearTimeout(timeoutId);
  }, [deleteArmed]);
  const confirmDelete = async (id: string) => {
    setDeleteArmed(null);
    setDeleting((prev) => new Set(prev).add(id));
    const ok = await onDelete(id);
    // On success the chip leaves with the refreshed list; on failure it lives on.
    if (!ok) setDeleting((prev) => { const next = new Set(prev); next.delete(id); return next; });
  };

  const startNew = () => { setEditing("new"); setLabel(""); setDate(""); };
  const startEdit = (e: ExamRow) => { setEditing(e.id); setLabel(e.label); setDate(e.date.slice(0, 10)); };
  const close = () => { setEditing(null); setSaving(false); };
  const save = async () => {
    if (!date || saving) return;
    setSaving(true);
    const ok = editing === "new"
      ? await onAdd(label.trim() || (de ? "Klausur" : "Exam"), date)
      : await onUpdate(editing!, label.trim() || (de ? "Klausur" : "Exam"), date);
    if (ok) close(); else setSaving(false);
  };

  const nowrap = stack ? " whitespace-nowrap" : "";
  const dateFmt = (iso: string) =>
    examLocalDate(iso).toLocaleDateString(de ? "de-DE" : "en-GB", { day: "numeric", month: "short" });
  const sorted = [...exams].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  // Past exams age out of the list after a week — history isn't clutter.
  const visible = sorted.filter((e) => examDaysUntil(e.date) >= -7);
  const soonestUpcomingId = visible.find((e) => examDaysUntil(e.date) >= 0)?.id;

  // A real form: Enter saves; the label field takes focus when it opens. The
  // fields keep 16px on phones (iOS zooms into anything smaller). Stacked, it
  // wraps below sm like its chips: the label on a line of its own, the date
  // and both buttons below it, so nothing runs out of a narrow panel.
  const form = (
    <form className={stack ? "inline-flex max-sm:flex-wrap items-center gap-1.5" : "inline-flex items-center gap-1.5"} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <input
        type="text"
        autoFocus
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder={de ? "Klausur, Midterm …" : "Exam, midterm …"}
        className={`h-7 w-32 ${stack ? "max-sm:basis-full " : ""}rounded-full border border-(--line-soft) bg-paper-1 px-2.5 text-base sm:text-[12px] text-ink-900 focus:outline-none focus:border-(--focus-ring) focus:shadow-[0_0_0_3px_var(--focus-halo)]`}
      />
      <input
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="h-7 rounded-full border border-(--line-soft) bg-paper-1 px-2 text-base sm:text-[12px] text-ink-900 focus:outline-none focus:border-(--focus-ring) focus:shadow-[0_0_0_3px_var(--focus-halo)]"
      />
      <button
        type="submit"
        disabled={!date || saving}
        aria-label={de ? "Speichern" : "Save"}
        className="w-7 h-7 rounded-full flex items-center justify-center bg-(--accent-wash) text-(--accent-text-strong) cursor-pointer disabled:opacity-40"
      >
        <CheckIcon className="w-3.5 h-3.5" strokeWidth={2.4} />
      </button>
      <button
        type="button"
        onClick={close}
        aria-label={de ? "Abbrechen" : "Cancel"}
        className="w-7 h-7 rounded-full flex items-center justify-center bg-paper-2 text-ink-600 hover:text-ink-900 cursor-pointer"
      >
        <XMarkIcon className="w-3.5 h-3.5" strokeWidth={2.2} />
      </button>
    </form>
  );

  return (
    <div className="px-5 py-2.5 border-b border-(--hairline) bg-(--paper-hover) flex flex-wrap items-center gap-2">
      <span className="caps-label !text-ink-600 inline-flex items-center gap-1.5 shrink-0">
        <AcademicCapIcon className="w-3.5 h-3.5" strokeWidth={1.8} />
        {de ? "Prüfungen" : "Exams"}
      </span>
      {visible.map((e) => {
        const past = examDaysUntil(e.date) < 0;
        if (editing === e.id) return <span key={e.id}>{form}</span>;
        return (
          <span
            key={e.id}
            aria-busy={deleting.has(e.id) || undefined}
            className={`group/exam ${stack ? STACKED : "inline-flex items-center gap-1.5 h-7 pl-2.5 pr-1 rounded-full"} border text-[12px] transition-opacity ${deleting.has(e.id) ? "opacity-50 pointer-events-none" : ""} ${
              past
                ? "border-(--hairline-card) text-ink-400"
                : e.id === soonestUpcomingId
                ? "border-(--accent-border-soft) bg-(--accent-wash-softer) text-ink-900"
                : "border-(--hairline-card) text-ink-600"
            }`}
          >
            <span className={stack ? "font-semibold max-sm:basis-full" : "font-semibold"}>{e.label}</span>
            <span className={`tnum${nowrap}`}>{dateFmt(e.date)}</span>
            <span className={`tnum${nowrap} ${past ? "" : e.id === soonestUpcomingId ? "text-(--accent-text-strong) font-semibold" : "text-ink-400"}`}>
              · {examCountdownLabel(e.date, de)}
            </span>
            {/* Touch gets real 28px buttons (they sit 6px apart, so a shared
                invisible hit area would steal each other's taps). */}
            <button
              type="button"
              onClick={() => startEdit(e)}
              aria-label={de ? `${e.label} bearbeiten` : `Edit ${e.label}`}
              className="w-5 h-5 pointer-coarse:w-7 pointer-coarse:h-7 rounded-full flex items-center justify-center text-ink-400 hover:text-ink-900 transition-colors cursor-pointer"
            >
              <PencilIcon className="w-3 h-3" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => { if (deleteArmed === e.id) void confirmDelete(e.id); else setDeleteArmed(e.id); }}
              aria-label={deleteArmed === e.id
                ? (de ? `${e.label} wirklich löschen?` : `Really delete ${e.label}?`)
                : (de ? `${e.label} löschen` : `Delete ${e.label}`)}
              className={deleteArmed === e.id
                ? "inline-flex items-center gap-1 h-5 pointer-coarse:h-7 px-2 rounded-full bg-(--grade-fail-wash) text-(--grade-fail-text) text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                : "w-5 h-5 pointer-coarse:w-7 pointer-coarse:h-7 rounded-full flex items-center justify-center text-ink-400 hover:text-(--grade-fail-text) transition-colors cursor-pointer"}
            >
              <XMarkIcon className="w-3 h-3" strokeWidth={2} />
              {deleteArmed === e.id && (de ? "Löschen?" : "Delete?")}
            </button>
          </span>
        );
      })}
      {editing === "new" ? form : (
        <button
          type="button"
          onClick={startNew}
          className="inline-flex items-center gap-1 h-7 pointer-coarse:h-9 px-2.5 rounded-full border border-dashed border-(--line-soft) text-[12px] font-semibold text-ink-600 hover:text-ink-900 hover:border-(--line) transition-colors cursor-pointer"
        >
          + {de ? "Prüfung" : "Exam"}
        </button>
      )}
      {visible.length === 0 && editing !== "new" && (
        <HelpTip about={de ? "Prüfungen" : "Exams"} language={language}>
          {de ? "Mit Datum rücken Wiederholungen automatisch näher an die Prüfung." : "With a date set, reviews automatically tighten toward the exam."}
        </HelpTip>
      )}
    </div>
  );
}
