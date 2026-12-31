"use client";
// StudySettings, DangerZone: the Study tab of Settings (semester, module presets, language) and its danger zone (new semester, reset to semester 1).

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowPathIcon, XMarkIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { useToasts } from "@/components/ui/Toast";
import { HelpTip } from "@/components/ui/HelpTip";
import { Tip } from "@/components/ui/Tooltip";
import type { UseUploadPipelineResult } from "@/hooks/useUploadPipeline";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";
import { accordion } from "@/lib/ui/motion";

export interface StudySettingsProps {
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  language: string;
  currentSemester: UseSemesterSettingsResult["currentSemester"];
  modulePresets: UseSemesterSettingsResult["modulePresets"];
  subjectInput: UseUploadPipelineResult["subjectInput"];
  savePresets: UseSemesterSettingsResult["savePresets"];
  setSubjectInput: UseUploadPipelineResult["setSubjectInput"];
  newPresetInput: UseSemesterSettingsResult["newPresetInput"];
  setNewPresetInput: UseSemesterSettingsResult["setNewPresetInput"];
  setLanguage: Dispatch<SetStateAction<string>>;
  addToast: ReturnType<typeof useToasts>["addToast"];
}

export function StudySettings({
  settingsTab, language, currentSemester, modulePresets, subjectInput, savePresets, setSubjectInput, newPresetInput,
  setNewPresetInput, setLanguage, addToast,
}: StudySettingsProps) {
  const presetInputRef = useRef<HTMLInputElement | null>(null);
  // The server keeps whatever it is sent, so a module listed twice is caught
  // here: Add stays off and says why.
  const trimmedPreset = newPresetInput.trim();
  const presetExists = trimmedPreset !== "" && modulePresets.some((p) => p.toLocaleLowerCase() === trimmedPreset.toLocaleLowerCase());
  const canAddPreset = trimmedPreset !== "" && !presetExists;
  const addPreset = () => {
    if (!canAddPreset) return;
    const prevSubject = subjectInput;
    savePresets([...modulePresets, trimmedPreset], {
      onApply: () => { if (!prevSubject) setSubjectInput(trimmedPreset); setNewPresetInput(""); },
      // Put the typed name back so a failed save costs no retyping.
      onRollback: () => { setSubjectInput(prevSubject); setNewPresetInput(trimmedPreset); },
    });
  };
  // Keys by name, numbered only among equal names (older lists may hold a
  // duplicate): index keys handed a removed row's DOM — and focus — to its
  // neighbour instead of letting the removed one leave.
  const seenPresets = new Map<string, number>();
  const presetKeys = modulePresets.map((p) => {
    const n = seenPresets.get(p) ?? 0;
    seenPresets.set(p, n + 1);
    return `${p}#${n}`;
  });
  return (
    <section role="tabpanel" className={settingsTab === "study" ? "space-y-6 tab-panel-in" : "hidden"}>
    <div>
      <h5 className="caps-label mb-3">{language === "german" ? "Aktuelles Semester" : "Current semester"}</h5>
      <div className="bg-paper-0 border border-(--hairline) rounded-[14px] px-4 py-4 flex items-center justify-between">
        <div>
          <div className="font-display text-2xl font-medium text-ink-900">Semester {currentSemester}</div>
          <div className="text-[13px] text-ink-600 mt-1">
            {language === "german" ? "Aktiver Studienzeitraum" : "Active study period"}
            {modulePresets.length > 0 && <> · {modulePresets.length} {language === "german" ? (modulePresets.length === 1 ? "Modul" : "Module") : (modulePresets.length === 1 ? "module" : "modules")}</>}
          </div>
        </div>
      </div>
    </div>

    <div>
      <h5 className="caps-label mb-3">{language === "german" ? "Modul-Voreinstellungen" : "Module presets"}</h5>
      {/* Each row opens and closes on the accordion; its gap is a margin
          INSIDE the clipped slot, so the slot's height carries it and nothing
          below jumps by the gap. */}
      <div className="mb-1">
        <AnimatePresence initial={false}>
          {modulePresets.map((preset, idx) => (
            <motion.div key={presetKeys[idx]} variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }} data-preset-row="">
            <div className="mb-2 flex items-center justify-between h-11 bg-paper-0 border border-(--hairline) rounded-xl px-4">
              <span className="text-ink-900 text-sm truncate">{preset}</span>
              <Tip label={language === "german" ? "Voreinstellung entfernen" : "Remove preset"}>
                <button
                  onClick={(e) => {
                    // A keyboard press would strand focus on the leaving row:
                    // hand it to the next row's control, else the field.
                    if (e.detail === 0) {
                      const row = e.currentTarget.closest("[data-preset-row]");
                      const next = row?.nextElementSibling?.querySelector("button") ?? row?.previousElementSibling?.querySelector("button") ?? presetInputRef.current;
                      requestAnimationFrame(() => next?.focus());
                    }
                    const newPresets = modulePresets.filter((_, i) => i !== idx);
                    const prevSubject = subjectInput;
                    savePresets(newPresets, {
                      onApply: () => { if (prevSubject === preset) setSubjectInput(newPresets[0] || ""); },
                      onRollback: () => setSubjectInput(prevSubject),
                    });
                  }}
                  aria-label={language === "german" ? `${preset} entfernen` : `Remove ${preset}`}
                  className="w-8 h-8 -mr-2 flex items-center justify-center rounded-full text-ink-400 hover:text-(--grade-fail-text) transition-colors cursor-pointer"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </Tip>
            </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {modulePresets.length === 0 && (
          <div className="text-ink-400 text-sm italic py-2 mb-2">{language === "german" ? "Noch keine Module definiert." : "No modules defined yet."}</div>
        )}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addPreset(); }}>
        <input
          ref={presetInputRef}
          type="text"
          value={newPresetInput}
          onChange={e => setNewPresetInput(e.target.value)}
          aria-label={language === "german" ? "Neues Modul" : "New module"}
          aria-invalid={presetExists || undefined}
          placeholder={language === "german" ? "z.B. Lineare Algebra" : "e.g. Linear Algebra"}
          className="input-dark flex-1 px-4 py-2.5 text-base sm:text-sm"
        />
        <button
          type="submit"
          disabled={!canAddPreset}
          className="btn-secondary px-4 py-2.5 text-sm cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:active:transform-none"
        >
          {language === "german" ? "Hinzufügen" : "Add"}
        </button>
      </form>
      <AnimatePresence initial={false}>
        {presetExists && (
          <motion.div key="exists" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
            <p className="pt-2 text-xs text-ink-600" role="status">
              {language === "german" ? `„${trimmedPreset}“ ist schon dabei.` : `“${trimmedPreset}” is already there.`}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>

    <div>
      <h5 className="caps-label mb-3">{language === "german" ? "Sprache" : "Language"}</h5>
      <div className="segmented">
        <button
          onClick={() => {
            // IS-7 — switch the UI language optimistically, revert on failure.
            const prev = language;
            setLanguage('german');
            fetch('/api/settings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'update_language', language: 'german' })
            }).then(res => res.json()).then(data => {
              if (data.error) {
                setLanguage(prev);
                addToast("error", `${prev === "german" ? "Fehler" : "Error"}: ${data.error}`);
                return;
              }
              if (data.language) setLanguage(data.language);
            }).catch(err => {
              console.error(err);
              setLanguage(prev);
              addToast("error", prev === "german" ? "Einstellung konnte nicht gespeichert werden." : "Failed to save setting.");
            });
          }}
          className="segmented-item"
          data-active={language === 'german'}
          aria-pressed={language === 'german'}
        >
          Deutsch
        </button>
        <button
          onClick={() => {
            const prev = language;
            setLanguage('english');
            fetch('/api/settings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'update_language', language: 'english' })
            }).then(res => res.json()).then(data => {
              if (data.error) {
                setLanguage(prev);
                addToast("error", `${prev === "german" ? "Fehler" : "Error"}: ${data.error}`);
                return;
              }
              if (data.language) setLanguage(data.language);
            }).catch(err => {
              console.error(err);
              setLanguage(prev);
              addToast("error", prev === "german" ? "Einstellung konnte nicht gespeichert werden." : "Failed to save setting.");
            });
          }}
          className="segmented-item"
          data-active={language === 'english'}
          aria-pressed={language === 'english'}
        >
          English
        </button>
      </div>
    </div>

    </section>
  );
}

export interface DangerZoneProps {
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  language: string;
  confirmingNewSemester: UseSemesterSettingsResult["confirmingNewSemester"];
  setConfirmingNewSemester: UseSemesterSettingsResult["setConfirmingNewSemester"];
  setConfirmingResetSemester: UseSemesterSettingsResult["setConfirmingResetSemester"];
  runSemesterAction: UseSemesterSettingsResult["runSemesterAction"];
  isSemesterActionBusy: UseSemesterSettingsResult["isSemesterActionBusy"];
  currentSemester: UseSemesterSettingsResult["currentSemester"];
  confirmingResetSemester: UseSemesterSettingsResult["confirmingResetSemester"];
}

export function DangerZone({
  settingsTab, language, confirmingNewSemester, setConfirmingNewSemester, setConfirmingResetSemester, runSemesterAction,
  isSemesterActionBusy, currentSemester, confirmingResetSemester,
}: DangerZoneProps) {
  // The hook has one busy flag for both actions: remember which button ran,
  // so the spinner lands on it — confirming the reset used to spin the
  // "new semester" button while the pressed one merely dimmed.
  const [ranAction, setRanAction] = useState<"new_semester" | "reset_semester" | null>(null);
  const busyNew = isSemesterActionBusy && ranAction === "new_semester";
  const busyReset = isSemesterActionBusy && ranAction === "reset_semester";
  return (
    <>
      {/* Danger zone — rendered on the Study tab (it changes semester
          state), below the study sections. No top divider: the red
          section header already sets it apart. */}
      <div className={settingsTab === "study" ? "pt-8 tab-panel-in" : "hidden"}>
        <div className="flex items-center gap-1.5 mb-3">
          <h4 className="caps-label !text-(--grade-fail-text)">{language === "german" ? "Semesterwechsel" : "Semester change"}</h4>
          <HelpTip about={language === "german" ? "Semesterwechsel" : "Semester change"} language={language}>
            {language === "german" ? "Der Start eines neuen Semesters erhöht den Semesterzähler und löscht deine aktuellen Modul-Voreinstellungen." : "Starting a new semester will increment your semester counter and wipe your current module presets so you can start fresh."}
          </HelpTip>
        </div>
        <button
          onClick={() => {
            // Two-step confirmation instead of a blocking confirm().
            if (!confirmingNewSemester) {
              setConfirmingNewSemester(true);
              setConfirmingResetSemester(false);
              return;
            }
            setConfirmingNewSemester(false);
            setRanAction('new_semester');
            runSemesterAction('new_semester');
          }}
          disabled={isSemesterActionBusy}
          aria-busy={busyNew || undefined}
          className={`w-full py-3.5 text-(--grade-fail-text) border rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 mb-2 cursor-pointer ${busyNew ? "disabled:cursor-wait" : "disabled:opacity-50 disabled:cursor-not-allowed"} ${confirmingNewSemester ? 'bg-(--grade-fail-wash-strong) border-(--grade-fail-border)' : 'bg-(--grade-fail-wash) hover:bg-(--grade-fail-wash-strong) border-(--grade-fail-border) hover:border-(--grade-fail-border)'}`}
        >
          {busyNew ? (
            <ArrowPathIcon className="w-4 h-4 animate-spin" strokeWidth={2} />
          ) : (
            <ExclamationTriangleIcon className="w-4 h-4" />
          )}
          {/* Armed ↔ idle labels cross-fade in one grid cell instead of snapping. */}
          <span className="grid">
            <span className={`[grid-area:1/1] transition-opacity duration-150 ${confirmingNewSemester ? "" : "opacity-0"}`} aria-hidden={!confirmingNewSemester || undefined}>
              {language === "german" ? "Wirklich? Erneut klicken zum Bestätigen" : "Are you sure? Click again to confirm"}
            </span>
            <span className={`[grid-area:1/1] transition-opacity duration-150 ${confirmingNewSemester ? "opacity-0" : ""}`} aria-hidden={confirmingNewSemester || undefined}>
              {language === "german" ? `Neues Semester starten (Semester ${currentSemester + 1})` : `Start New Semester (Semester ${currentSemester + 1})`}
            </span>
          </span>
        </button>
        {/* What the second press deletes, said where it is pressed: nobody has to have opened the „?“ first. */}
        <AnimatePresence initial={false}>
          {confirmingNewSemester && (
            <motion.div key="wipes" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
              <p role="status" className="pb-2 text-xs text-center text-(--grade-fail-text)">
                {language === "german" ? "Löscht deine Modul-Voreinstellungen." : "Deletes your module presets."}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
        <button
          onClick={() => {
            // Two-step confirmation instead of a blocking confirm().
            if (!confirmingResetSemester) {
              setConfirmingResetSemester(true);
              setConfirmingNewSemester(false);
              return;
            }
            setConfirmingResetSemester(false);
            setRanAction('reset_semester');
            runSemesterAction('reset_semester');
          }}
          disabled={isSemesterActionBusy}
          aria-busy={busyReset || undefined}
          className={`w-full py-2.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer ${busyReset ? "disabled:cursor-wait" : "disabled:opacity-50 disabled:cursor-not-allowed"} ${confirmingResetSemester ? 'bg-(--grade-fail-wash-strong) text-(--grade-fail-text) border border-(--grade-fail-border)' : 'bg-transparent hover:bg-(--grade-fail-wash) text-ink-600 hover:text-(--grade-fail-text) border border-transparent hover:border-(--grade-fail-border)'}`}
        >
          {busyReset && <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />}
          <span className="grid">
            <span className={`[grid-area:1/1] transition-opacity duration-150 ${confirmingResetSemester ? "" : "opacity-0"}`} aria-hidden={!confirmingResetSemester || undefined}>
              {language === "german" ? "Wirklich auf Semester 1 zurücksetzen? Erneut klicken" : "Really reset to Semester 1? Click again"}
            </span>
            <span className={`[grid-area:1/1] transition-opacity duration-150 ${confirmingResetSemester ? "opacity-0" : ""}`} aria-hidden={confirmingResetSemester || undefined}>
              {language === "german" ? "Auf Semester 1 zurücksetzen" : "Reset to Semester 1"}
            </span>
          </span>
        </button>
      </div>
    </>
  );
}
