"use client";
// ConceptSheetUpload: „Übungsblatt hinzufügen“ on a team module card (book §6.7, D35) — the section's row, sheet and Musterlösung, the
// run's lines, „Stoppen“, its outcome and „Noch ein Blatt“. Exports ConceptSheetUpload (calls useConceptSheetUpload) and ConceptSheetSection
// (the section from the hook's result). A run's end or a new form never leaves the focus on the page body (`library-sync.ts › sheetFocusHomes`).

import { useEffect, useRef } from "react";
import { ChevronDownIcon, DocumentArrowUpIcon, DocumentTextIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { useConceptSheetUpload, type SheetHost, type UseConceptSheetUploadResult } from "@/hooks/useConceptSheetUpload";
import { sheetFocusHomes } from "@/lib/concepts/library-sync";
import type { ConceptModuleSummary } from "@/lib/concepts/library-views";

/** PDF or Word, as every Konzept-Lernen upload (D46); the server reads the bytes and refuses anything else. */
const SHEET_ACCEPT = ".pdf,.docx";

interface SheetFileProps {
  id: string;
  /** Its `data-tap` key (`sheet:sheet`, `sheet:solution`). */
  tap: string;
  label: string;
  file: File | null;
  de: boolean;
  /** The run reads it: the row without its picker. */
  locked: boolean;
  onPick: (f: File | null) => void;
}

/** One file of the form: the label, the chosen name; the input stays in the tab order with its ring on the label (UploadTab's IS-6). */
function SheetFile({ id, tap, label, file, de, locked, onPick }: SheetFileProps) {
  const text = (
    <span className="flex-1 min-w-0">
      <span className="block text-[12.5px] font-semibold text-ink-900">{label}</span>
      <span className="block text-[12.5px] text-ink-600 truncate">{file ? file.name : de ? "Datei wählen" : "Choose a file"}</span>
    </span>
  );
  if (locked) {
    return (
      <div className="flex items-center gap-3 rounded-[12px] border border-(--hairline-card) px-3.5 py-2.5">
        <DocumentTextIcon className="w-4 h-4 text-ink-400 shrink-0" strokeWidth={1.6} />
        {text}
      </div>
    );
  }
  return (
    <div>
      <input
        id={id}
        type="file"
        accept={SHEET_ACCEPT}
        data-tap={tap}
        className="sr-only peer"
        onChange={(e) => {
          // the pick before the reset: clearing the value clears `files` (and lets the same file be picked again)
          const picked = e.target.files?.[0] ?? null;
          e.target.value = "";
          if (picked) onPick(picked);
        }}
      />
      <label
        htmlFor={id}
        className="flex items-center gap-3 rounded-[12px] border border-(--hairline-card) px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-paper-2 peer-focus-visible:border-(--focus-ring) peer-focus-visible:shadow-[0_0_0_3px_var(--focus-halo)]"
      >
        <DocumentArrowUpIcon className="w-4 h-4 text-ink-400 shrink-0" strokeWidth={1.6} />
        {text}
      </label>
    </div>
  );
}

export interface ConceptSheetSectionProps {
  module: ConceptModuleSummary;
  language: string;
  /** `useConceptSheetUpload`'s state and controls. */
  upload: UseConceptSheetUploadResult;
}

/**
 * The section in the module card's look: its row opens and closes it; open, the two files and „Übungsblatt
 * hinzufügen“ (aria-disabled until both are picked, busy while the run is read — never `disabled`, so a focused button never
 * drops the focus), „Stoppen“ once the run's job is known, the run's lines (polite), then its outcome — saved (polite) or
 * refused, failed or stopped (an alert) — with „Noch ein Blatt“. The form goes with the run's end, so its focus does too.
 */
export function ConceptSheetSection({ module: m, language, upload }: ConceptSheetSectionProps) {
  const de = language !== "english"; // German unless the account is English
  const { open, sheet, solution, phase, jobId, lines, message, error, stopping, toggle, pickSheet, pickSolution, submit, stop, reset } = upload;
  // the card's DOM ids (ConceptModuleCard): letters of any script kept, every other run one "-"
  const base = `concept-module-${m.semester}-${m.subjectMain.replace(/[^\p{L}\p{N}]+/gu, "-")}`;
  const sending = phase === "sending", ended = phase === "done" || phase === "error";
  const ready = !!sheet && !!solution && !sending;
  // The focus (P13 OPEN (13), the lecture detail's VIS13-1 pattern): the `data-tap` key of the control that has it or was just
  // tapped ("" an untagged one), null once it left the section by his hand. A render that took that control away — the run's
  // end takes the form, „Noch ein Blatt“ brings it back — hands the focus to the first of its homes that takes it, so he keeps
  // his place: on the page body his next Tab would start at the top of the page, a screen reader at its start.
  const rootRef = useRef<HTMLDivElement>(null);
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    const root = rootRef.current, doc = root?.ownerDocument, active = doc?.activeElement;
    if (!root || !doc || (active && active !== doc.body && active.tagName !== "MAIN")) return;
    for (const key of sheetFocusHomes(focusKey.current)) {
      const home = root.querySelector<HTMLElement>(`[data-tap="${key}"]`);
      home?.focus({ preventScroll: true });
      if (home && doc.activeElement === home) return; // one that cannot take the focus is passed over
    }
  });
  return (
    <div
      ref={rootRef}
      onFocus={(e) => { focusKey.current = e.target.getAttribute("data-tap") ?? ""; }}
      onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) focusKey.current = null; }}
      // a tap also where a press does not focus its button (Safari)
      onClick={(e) => { const b = (e.target as Element).closest("button"); if (b) focusKey.current = b.getAttribute("data-tap") ?? ""; }}
    >
      {/* the card's section row (ConceptModuleCard's SectionToggle, its inset ring too); a run read while it is shut keeps its dot */}
      <button
        type="button"
        data-tap="sheet:toggle"
        aria-expanded={open}
        aria-controls={open ? `${base}-sheet` : undefined}
        onClick={toggle}
        className="w-full flex items-center gap-2.5 px-5 py-3 border-t border-(--hairline-card) text-left cursor-pointer press-row focus-visible:outline-offset-[-2px] last:rounded-b-[17px]"
      >
        <span className="caps-label flex-1">{de ? "Übungsblatt hinzufügen" : "Add exercise sheet"}</span>
        {sending && !open && <span aria-hidden="true" className="w-[6px] h-[6px] rounded-full shrink-0 live-dot" />}
        <ChevronDownIcon className={`w-3.5 h-3.5 text-ink-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
      </button>
      {open && (
        <div id={`${base}-sheet`} className="px-5 pb-5 pt-1">
          {!ended && (
            <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="mt-1 flex flex-col gap-2.5">
              <SheetFile id={`${base}-sheet-file`} tap="sheet:sheet" label={de ? "Übungsblatt (PDF oder Word)" : "Exercise sheet (PDF or Word)"}
                file={sheet} de={de} locked={sending} onPick={pickSheet} />
              <SheetFile id={`${base}-solution-file`} tap="sheet:solution" label={de ? "Musterlösung (PDF oder Word)" : "Model solution (PDF or Word)"}
                file={solution} de={de} locked={sending} onPick={pickSolution} />
              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  data-tap="sheet:submit"
                  aria-disabled={!ready || undefined}
                  aria-busy={sending || undefined}
                  className={`btn-primary btn-sm whitespace-nowrap ${
                    sending ? "cursor-wait" : ready ? "cursor-pointer" : "cursor-not-allowed opacity-40"}`}
                >
                  {sending && <span aria-hidden="true" className="spinner animate-spin shrink-0" />}
                  {de ? "Übungsblatt hinzufügen" : "Add sheet"}
                </button>
                <HelpTip about={de ? "Übungsblatt hinzufügen" : "Add exercise sheet"} language={language}>
                  {de
                    ? "Lade ein Übungsblatt mit seiner Musterlösung hoch. Jede Zahl kommt wörtlich aus der Musterlösung; die KI bewertet deine Rechnung dagegen."
                    : "Upload an exercise sheet with its model solution. Every number comes word for word from the model solution; the AI grades your calculation against it."}
                </HelpTip>
                {sending && jobId && (
                  <button
                    type="button"
                    data-tap="sheet:stop"
                    aria-disabled={stopping || undefined}
                    aria-busy={stopping || undefined}
                    onClick={() => { if (!stopping) void stop(); }}
                    className={`btn-ghost tap-target${stopping ? " !cursor-wait" : ""}`}
                  >
                    {de ? "Stoppen" : "Stop"}
                  </button>
                )}
              </div>
            </form>
          )}
          {/* the run's lines, then its saved outcome: one polite region, there before either */}
          <div role="status" aria-live="polite">
            {sending && lines.length > 0 && (
              <ol className="mt-3 flex flex-col gap-1.5">
                {lines.map((l, i) => (
                  <li key={l.step} className="flex items-start gap-2 text-[13px] leading-snug text-ink-600">
                    <span aria-hidden="true" className={`mt-[6px] w-[6px] h-[6px] rounded-full shrink-0 ${i === lines.length - 1 ? "live-dot" : "bg-ink-600"}`} />
                    <span className="min-w-0">{l.text}</span>
                  </li>
                ))}
              </ol>
            )}
            {phase === "done" && message && (
              <p data-tap="sheet:result" tabIndex={-1} className="mt-3 flex items-start gap-2 text-[13px] leading-snug text-ink-900 outline-none">
                <span aria-hidden="true" className="mt-[6px] w-[6px] h-[6px] rounded-full shrink-0 bg-sage-600" />
                <span className="min-w-0">{message}</span>
              </p>
            )}
          </div>
          {phase === "error" && error && (
            <p data-tap="sheet:error" tabIndex={-1} role="alert" className="mt-3 text-[13px] leading-snug text-(--grade-fail-text) outline-none">{error}</p>
          )}
          {ended && (
            <button type="button" data-tap="sheet:again" onClick={reset} className="mt-3 btn-secondary btn-sm cursor-pointer whitespace-nowrap">
              {de ? "Noch ein Blatt" : "Another sheet"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export interface ConceptSheetUploadProps {
  module: ConceptModuleSummary;
  language: string;
  /** The desk's balance, credits modal and re-reads (`useConceptDesk.ts`' library bundle); absent: none. */
  sheetHost?: SheetHost;
}

/** „Übungsblatt hinzufügen“ of one team module: ConceptModuleCard renders it only for a module with a known procedure. */
export function ConceptSheetUpload({ module: m, language, sheetHost }: ConceptSheetUploadProps) {
  const { semester, subjectMain } = m;
  const upload = useConceptSheetUpload({ semester, subjectMain, language, sheetHost });
  return <ConceptSheetSection module={m} language={language} upload={upload} />;
}
