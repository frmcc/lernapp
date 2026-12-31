"use client";
// UploadTab: the Upload tab (Konzept-Lernen) — header, generation progress of the focused task, and the form (subject, files or
// text, Uni-Portal picks, generate); a „Vorlesung | Seminar“ tag, its seminar side in UploadSeminar.tsx (owner, 2026-11-05).

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { accordion, DUR, EASE_OUT, springSoft, springTactile, STEP_NODE_MOTION } from "@/lib/ui/motion";
import {
  BuildingLibraryIcon,
  CheckIcon,
  CloudArrowUpIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  SparklesIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { Tip } from "@/components/ui/Tooltip";
import { UploadKindSwitch, UploadSeminar, type UploadKind } from "@/components/upload/UploadSeminar";
import { conceptUploadSteps, CONCEPT_UPLOAD_DONE_STEP } from "@/lib/concepts/concept-contract";
import type { UseAppShellResult } from "@/hooks/useAppShell";
import type { UseBackgroundTasksResult } from "@/hooks/useBackgroundTasks";
import type { UseUploadPipelineResult } from "@/hooks/useUploadPipeline";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";

// SECTIONS (grep "^// §"): §1 Props · §2 Motion · §3 The tab

// §1 Props

export interface UploadTabProps {
  language: string;
  generationDone: UseUploadPipelineResult["generationDone"];
  isGenerating: UseUploadPipelineResult["isGenerating"];
  focusedUploadTask: UseUploadPipelineResult["focusedUploadTask"];
  progressMsg: UseUploadPipelineResult["progressMsg"];
  progressStep: UseUploadPipelineResult["progressStep"];
  setUploadFocusTaskId: UseUploadPipelineResult["setUploadFocusTaskId"];
  dismissBgTask: UseBackgroundTasksResult["dismissBgTask"];
  uploadFocusTaskId: UseUploadPipelineResult["uploadFocusTaskId"];
  setTextInput: UseUploadPipelineResult["setTextInput"];
  setUploadedFiles: UseUploadPipelineResult["setUploadedFiles"];
  modulePresets: UseSemesterSettingsResult["modulePresets"];
  setSubjectInput: UseUploadPipelineResult["setSubjectInput"];
  setActiveTab: UseAppShellResult["setActiveTab"];
  uploadError: UseUploadPipelineResult["uploadError"];
  currentSemester: UseSemesterSettingsResult["currentSemester"];
  setShowSettingsModal: UseSemesterSettingsResult["setShowSettingsModal"];
  subjectInput: UseUploadPipelineResult["subjectInput"];
  isDragging: UseUploadPipelineResult["isDragging"];
  setIsDragging: UseUploadPipelineResult["setIsDragging"];
  addUploadFiles: UseUploadPipelineResult["addUploadFiles"];
  uniPortalGranted: boolean;
  setShowUniPicker: UseUploadPipelineResult["setShowUniPicker"];
  uniPicked: UseUploadPipelineResult["uniPicked"];
  setUniPicked: UseUploadPipelineResult["setUniPicked"];
  uploadedFiles: UseUploadPipelineResult["uploadedFiles"];
  textInput: UseUploadPipelineResult["textInput"];
  handleGenerate: UseUploadPipelineResult["handleGenerate"];
  /** The balance after a seminar's metered mapping (UploadSeminar). */
  refreshBalance?: () => void;
}

/** Form ↔ progress: rise in on the motion law's enter, leave on a quick fade. */
// §2 Motion

const viewSwap = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
  exit: { opacity: 0, transition: { duration: DUR.fast, ease: "easeIn" as const } },
};

// §3 The tab

export function UploadTab({
  language, generationDone, isGenerating, focusedUploadTask, progressMsg, progressStep, setUploadFocusTaskId, dismissBgTask,
  uploadFocusTaskId, setTextInput, setUploadedFiles, modulePresets, setSubjectInput, setActiveTab, uploadError, currentSemester, setShowSettingsModal,
  subjectInput, isDragging, setIsDragging, addUploadFiles, uniPortalGranted, setShowUniPicker, uniPicked, setUniPicked, uploadedFiles, textInput,
  handleGenerate, refreshBalance,
}: UploadTabProps) {
  /** A run whose live stream broke is done here but still builds on the server (BgTask.streamLost). */
  const ready = generationDone && !focusedUploadTask?.streamLost;
  const [kind, setKind] = useState<UploadKind>("lecture");
  const seminar = kind === "seminar";
  return (
    <>
      <header className="mb-6 sm:mb-8 md:mb-10">
        <div className="flex items-center gap-2.5">
          <h1 className="font-display text-[34px] sm:text-[40px] tracking-[-0.02em] leading-[1.05] text-ink-900" style={{ fontWeight: 470 }}>
            {language === 'german' ? <>Aus einer Vorlesung werden <em className="italic">Konzepte</em>.</> : <>Turn a lecture into <em className="italic">concepts</em>.</>}
          </h1>
          <HelpTip about={language === 'german' ? 'Material hochladen' : 'Upload material'} language={language}>
            {language === 'german' ? 'Lade dein Material hoch — Konzepte und Karten entstehen automatisch, die ersten Fragen kommen morgen.' : 'Upload your material — concepts and cards draft themselves; the first questions land tomorrow.'}
          </HelpTip>
        </div>
      </header>

      {/* Form ↔ progress swap with a quick fade instead of a cut (submit,
          "Nächste Vorlesung hochladen", a failure). First paint stays with the
          tab's own entrance. */}
      <AnimatePresence mode="wait" initial={false}>
      {isGenerating || generationDone ? (
        <motion.div key="progress" {...viewSwap} className="card-surface-elevated px-8 py-12 md:py-14 flex flex-col items-center justify-center text-center">
          {/* The ready moment: the mark cross-pops to the check like the step
              nodes below (the spinner used to snap). Still while running —
              the active step's ember dot is the live signal. */}
          <div className="w-16 h-16 rounded-[18px] bg-(--accent-wash-soft) border border-(--accent-border-soft) flex items-center justify-center mb-6">
            <AnimatePresence mode="wait" initial={false}>
              {ready ? (
                <motion.span key="done" {...STEP_NODE_MOTION} className="flex"><CheckIcon className="w-7 h-7 text-(--accent-text-strong)" strokeWidth={2} /></motion.span>
              ) : (
                <motion.span key="running" {...STEP_NODE_MOTION} className="flex"><SparklesIcon className="w-7 h-7 text-(--accent-text-strong)" strokeWidth={1.6} /></motion.span>
              )}
            </AnimatePresence>
          </div>
          <h3 className="font-display text-[26px] text-ink-900 mb-2" style={{ fontWeight: 470 }}>{ready ? (language === 'german' ? 'Deine Vorlesung ist fertig' : 'Your lecture is ready') : (language === 'german' ? 'Deine Vorlesung entsteht' : 'Building your lecture')}</h3>
          <p className="text-ink-600 mb-9 text-sm">
            {progressMsg}
          </p>

          <div className="progress-track w-full max-w-[460px] h-1 overflow-hidden">
            <motion.div
              className="progress-fill w-full"
              style={{ transformOrigin: "left" }}
              // Coming back to the tab mid-run keeps the bar where it is.
              initial={false}
              animate={{ scaleX: Math.min(1, progressStep / CONCEPT_UPLOAD_DONE_STEP) }}
              transition={springSoft}
            />
          </div>
          <div className="w-full max-w-[460px] mt-8 text-left space-y-3.5">
            {conceptUploadSteps(language, focusedUploadTask?.engine).map((label, i) => {
              const step = i + 1;
              return (
              <motion.div
                key={step}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03, duration: 0.24, ease: EASE_OUT }}
                className={`flex items-center gap-3.5 text-sm transition-colors duration-[240ms] ${progressStep > step ? 'text-(--grade-pass-text)' : progressStep === step ? 'text-(--accent-text-strong) font-semibold' : 'text-ink-400'}`}
              >
                <AnimatePresence mode="wait">
                  {progressStep > step ? (
                    <motion.span key="done" {...STEP_NODE_MOTION} className="w-[22px] h-[22px] rounded-full bg-(--grade-pass-wash) shrink-0 flex items-center justify-center">
                      <CheckIcon className="w-3 h-3 text-(--grade-pass-accent)" strokeWidth={2.4} />
                    </motion.span>
                  ) : progressStep === step ? (
                    <motion.span key="active" {...STEP_NODE_MOTION} className="ember-dot w-[22px] h-[22px] rounded-full border-2 border-amber-500 shrink-0 flex items-center justify-center"><span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span></motion.span>
                  ) : (
                    <motion.div key="idle" {...STEP_NODE_MOTION} className="w-[22px] h-[22px] rounded-full border border-(--line) shrink-0" />
                  )}
                </AnimatePresence>
                <span>{label}</span>
              </motion.div>
              );
            })}
          </div>
          {/* Parallel uploads: hand the run to the corner tray and free the
              form for the next lecture — the stream keeps going. */}
          {isGenerating && (
            <button
              type="button"
              onClick={() => setUploadFocusTaskId(null)}
              className="btn-secondary btn-md mt-9 cursor-pointer"
            >
              <CloudArrowUpIcon className="w-[16px] h-[16px]" strokeWidth={1.6} />
              {language === "german" ? "Nächsten Upload parallel starten" : "Start the next upload in parallel"}
            </button>
          )}
          {/* IA-8 — explicit next-step fork replaces the 3s auto-navigate. "Next
              lecture" keeps the module preselected (only topic/text/files clear) so
              batch-uploading a day of lectures into one module is friction-free. The
              fork is the screen's hero (lg); in the row each button takes its own
              width — halved, the first one broke into two lines. */}
          {generationDone && (
            <div className="w-full max-w-[460px] sm:w-auto sm:max-w-none mt-9 flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => {
                  if (uploadFocusTaskId) dismissBgTask(uploadFocusTaskId);
                  setUploadFocusTaskId(null);
                  setTextInput("");
                  setUploadedFiles([]);
                  // keep subjectInput (the module) for the next lecture
                }}
                className="btn-primary btn-lg cursor-pointer"
              >
                <CloudArrowUpIcon className="w-[18px] h-[18px]" strokeWidth={1.6} />
                {language === "german" ? "Nächste Vorlesung hochladen" : "Upload next lecture"}
              </button>
              <button
                onClick={() => {
                  if (uploadFocusTaskId) dismissBgTask(uploadFocusTaskId);
                  setUploadFocusTaskId(null);
                  setSubjectInput(modulePresets[0] ?? "");
                  setTextInput("");
                  setUploadedFiles([]);
                  setActiveTab("dashboard");
                }}
                className="btn-secondary btn-lg cursor-pointer"
              >
                {language === "german" ? "Zum Dashboard" : "Go to dashboard"}
              </button>
            </div>
          )}
        </motion.div>
      ) : (
        <motion.div key="form" {...viewSwap}>
        {/* EM-1 — persistent failure record: the 60s progress screen used to
            snap back to the form with only a 5s toast as evidence. */}
        <AnimatePresence initial={false}>
        {uploadError && (
          <motion.div key="upload-error" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
          <div className="mb-6 p-6 rounded-[18px] bg-(--grade-fail-wash) border border-(--grade-fail-border) text-sm flex flex-col gap-3">
            <div className="flex items-center gap-2 text-(--grade-fail-text) font-semibold">
              <ExclamationTriangleIcon className="w-5 h-5" strokeWidth={1.6} />
              <span>{uploadError.unsure
                ? (language === "german" ? "Die Verbindung ist abgerissen." : "The connection dropped.")
                : (language === "german" ? "Dein Modul wurde nicht erstellt." : "Your module wasn't created.")}</span>
            </div>
            <pre tabIndex={0} role="region" aria-label={language === "german" ? "Fehlerdetails" : "Error details"} className="text-xs font-mono bg-paper-0 p-4 rounded-xl border border-(--hairline) whitespace-pre-wrap overflow-x-auto max-h-40 overflow-y-auto leading-relaxed text-left text-(--grade-fail-text)/80 custom-scrollbar">
              {uploadError.text}
            </pre>
            <p className="text-xs text-ink-400 text-left leading-relaxed">
              {uploadError.unsure
                ? (language === "german" ? "Deine Eingaben sind noch da, falls du es erneut versuchen musst." : "Your inputs are still here in case you need to try again.")
                : language === "german"
                ? "Deine Eingaben sind noch da — versuche es unten einfach erneut."
                : "Your inputs are still here — just try submitting again below."}
            </p>
          </div>
          </motion.div>
        )}
        </AnimatePresence>
        <div className="card-surface-elevated p-6 md:p-8 flex flex-col gap-7">
          <div className="flex flex-col sm:flex-row gap-5">
            <div className="flex-1 flex flex-col justify-end">
              <div className="flex items-start justify-between mb-2 gap-2">
                <label htmlFor="upload-module" className="caps-label leading-tight">{language === "german" ? `Modul (Semester ${currentSemester})` : `Module (Semester ${currentSemester})`}</label>
                {modulePresets.length > 0 && <button onClick={() => { setShowSettingsModal(true); }} className="tap-target text-xs text-(--accent-text) hover:text-(--accent-text-strong) transition-colors shrink-0 cursor-pointer" style={{ fontWeight: 550 }}>{language === "german" ? "Verwalten" : "Manage"}</button>}
              </div>
              {modulePresets.length > 0 ? (
                <select
                  id="upload-module"
                  value={subjectInput}
                  onChange={e => setSubjectInput(e.target.value)}
                  className="input-dark w-full h-12 pl-4 pr-10 text-base appearance-none cursor-pointer bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2220%22%20height%3D%2220%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M5%208l5%205%205-5%22%20stroke%3D%22%23A89D8B%22%20stroke-width%3D%222%22%20fill%3D%22none%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[position:right_1rem_center]"
                >
                  {modulePresets.map(preset => (
                    <option key={preset} value={preset}>{preset}</option>
                  ))}
                </select>
              ) : (
                <div className="w-full rounded-[12px] border border-dashed border-(--line) bg-paper-1 px-4 py-3.5 text-ink-600 text-sm flex items-center justify-between gap-2">
                  {language === "german" ? `Keine Module für Semester ${currentSemester} definiert` : `No modules defined for Semester ${currentSemester}`}
                  <button onClick={() => { setShowSettingsModal(true); }} className="tap-target text-(--accent-text-strong) font-medium cursor-pointer shrink-0">{language === "german" ? "Hinzufügen" : "Add preset"}</button>
                </div>
              )}
            </div>
          </div>
          <UploadKindSwitch kind={kind} onKind={setKind} language={language} />
          {seminar ? <UploadSeminar language={language} semester={currentSemester} subjectMain={subjectInput} refreshBalance={refreshBalance} /> : <>
          <div>
            <label htmlFor="upload-material" className="caps-label block mb-2.5">{language === "german" ? "Vorlesungsmaterial (Dateien oder Text)" : "Lecture material (files or text)"}</label>
            <div
              className={`w-full border-[1.5px] border-dashed rounded-[18px] p-6 md:p-10 mb-4 flex flex-col items-center justify-center transition-colors ${isDragging ? 'border-(--accent-border-strong) bg-(--accent-wash-softer)' : 'border-[color-mix(in_srgb,var(--foreground)_16%,transparent)] bg-(--paper-hover)'}`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={(e) => {
                // dragleave also fires when moving onto the zone's own
                // children — ignore those so the highlight doesn't flicker.
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  addUploadFiles(Array.from(e.dataTransfer.files));
                }
              }}
            >
              <div className="w-12 h-12 rounded-xl bg-(--accent-wash-softer) border border-(--accent-border-soft) flex items-center justify-center mb-4">
                <CloudArrowUpIcon className="w-6 h-6 text-(--accent-text-strong)" />
              </div>
              <p className="text-ink-900 text-[15px] font-semibold text-center leading-snug">
                {language === "german" ? "Zieh dein PDF, deine Folien oder Notizen hierher" : "Drop your PDF, slides, or notes here"}
              </p>
              <p className="text-ink-600 text-[13px] text-center mt-1.5 mb-4">
                {language === "german" ? "PDF, DOCX, XLSX, CSV oder TXT · oder füge unten Text ein" : "PDF, DOCX, XLSX, CSV or TXT · or paste text below"}
              </p>
              {/* The two sources keep the MT-12 touch floor (tap-target); gap-y-3 keeps
                  their hit areas apart when the pair wraps on a narrow phone. */}
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3">
                {/* IS-6 — sr-only (not display:none) keeps the file input in the tab
                    order; the peer class drives the Browse label's focus ring, so the
                    input sits right before the label (peer-* reads later siblings only). */}
                <input
                  type="file"
                  multiple
                  accept=".pdf,.xlsx,.csv,.docx,.txt"
                  className="sr-only peer"
                  id="file-upload"
                  onChange={(e) => {
                    // Snapshot the files BEFORE resetting value: React's state updater
                    // runs asynchronously, and `e.target.value = ""` synchronously clears
                    // e.target.files — so reading it inside the updater dropped the pick.
                    const picked = e.target.files ? Array.from(e.target.files) : [];
                    e.target.value = ""; // reset so re-picking the same file still fires onChange
                    if (picked.length > 0) {
                      addUploadFiles(picked);
                    }
                  }}
                />
                <label htmlFor="file-upload" className="btn-secondary btn-sm tap-target cursor-pointer peer-focus-visible:border-(--focus-ring) peer-focus-visible:shadow-[0_0_0_3px_var(--focus-halo)]">
                  {language === "german" ? "Dateien durchsuchen" : "Browse files"}
                </label>
                {/* The mirrored portal archive as a second source — no
                    download-then-upload detour, and it works the same
                    on a phone as on the desktop. */}
                {uniPortalGranted && (
                  <button
                    type="button"
                    onClick={() => setShowUniPicker(true)}
                    className="btn-secondary btn-sm tap-target cursor-pointer"
                  >
                    <BuildingLibraryIcon className="w-4 h-4" strokeWidth={1.6} />
                    {language === "german" ? "Aus dem Uni-Portal" : "From the uni portal"}
                  </button>
                )}
              </div>
            </div>

            {/* Each chip row lives in an accordion wrapper that outlives its
                last chip: removing it used to unmount the wrapper with it — no
                exit, and the textarea jumped up ~46px. */}
            <AnimatePresence initial={false}>
            {uniPicked.length > 0 && (
              <motion.div key="uni-picks" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
              <div className="flex flex-wrap gap-2 pb-4">
                <AnimatePresence mode="popLayout">
                {uniPicked.map((m) => (
                  <motion.div
                    key={m.did}
                    layout
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12 } }}
                    transition={springTactile}
                    className="flex items-center gap-2 bg-paper-2 text-ink-900 h-[30px] px-3 rounded-[10px] text-xs border border-(--hairline-card) max-w-full"
                    style={{ fontWeight: 550 }}
                  >
                    <BuildingLibraryIcon className="w-4 h-4 text-ink-600 shrink-0" strokeWidth={1.6} />
                    <span className="truncate">{m.title}</span>
                    <Tip label={language === "german" ? "Aus der Auswahl entfernen" : "Remove from selection"}>
                      <button
                        onClick={() => setUniPicked((prev) => prev.filter((p) => p.did !== m.did))}
                        aria-label={language === "german" ? `${m.title} entfernen` : `Remove ${m.title}`}
                        className="tap-target ml-0.5 -mr-1.5 w-7 h-7 flex items-center justify-center rounded-full text-ink-400 hover:text-ink-900 cursor-pointer shrink-0"
                      >
                        <XMarkIcon className="w-4 h-4" />
                      </button>
                    </Tip>
                  </motion.div>
                ))}
                </AnimatePresence>
              </div>
              </motion.div>
            )}
            </AnimatePresence>

            <AnimatePresence initial={false}>
            {uploadedFiles.length > 0 && (
              <motion.div key="files" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
              <div className="flex flex-wrap gap-2 pb-4">
                {/* MO-15: chips pop in / out and survivors glide into place via layout */}
                <AnimatePresence mode="popLayout">
                {uploadedFiles.map((file) => (
                  /* addUploadFiles dedupes by name, so file.name is a stable key */
                  <motion.div
                    key={file.name}
                    layout
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12 } }}
                    transition={springTactile}
                    className="flex items-center gap-2 bg-(--accent-wash-soft) text-(--accent-text-strong) h-[30px] px-3 rounded-[10px] text-xs border border-(--accent-border-soft)"
                    style={{ fontWeight: 550 }}
                  >
                    <DocumentTextIcon className="w-4 h-4 text-(--accent-text-strong)" />
                    {file.name}
                    <Tip label={language === "german" ? "Datei entfernen" : "Remove file"}>
                      <button
                        // By name, not position: a chip that is still animating out
                        // keeps its old slot, so a quick second click removed the
                        // file that had slid into it.
                        onClick={() => setUploadedFiles(prev => prev.filter((f) => f.name !== file.name))}
                        aria-label={language === "german" ? `${file.name} entfernen` : `Remove ${file.name}`}
                        className="tap-target ml-0.5 -mr-1.5 w-7 h-7 flex items-center justify-center rounded-full text-(--accent-text-strong)/60 hover:text-ink-900 cursor-pointer"
                      >
                        <XMarkIcon className="w-4 h-4" />
                      </button>
                    </Tip>
                  </motion.div>
                ))}
                </AnimatePresence>
              </div>
              </motion.div>
            )}
            </AnimatePresence>

            <textarea
              id="upload-material"
              value={textInput}
              onChange={e => setTextInput(e.target.value)}
              placeholder={language === "german" ? "Oder füge deine Vorlesungsskripte, Transkripte oder rohen Text hier ein…" : "Or paste your lecture notes, transcript, or raw text here…"}
              className="input-dark w-full px-4 py-3.5 h-[120px] resize-none text-base sm:text-sm leading-relaxed"
            />
          </div>
          <div>
            <button
              onClick={handleGenerate}
              disabled={isGenerating || (!textInput.trim() && uploadedFiles.length === 0 && uniPicked.length === 0) || !subjectInput.trim()}
              className="btn-primary btn-lg w-full cursor-pointer disabled:opacity-40"
            >
              <SparklesIcon className="w-[18px] h-[18px]" strokeWidth={1.6} />
              {language === "german" ? "Konzepte erstellen" : "Build concepts"}
            </button>
          </div>
          </>}
        </div>
        </motion.div>
      )}
      </AnimatePresence>
    </>
  );
}
