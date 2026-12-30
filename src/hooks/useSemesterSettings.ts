"use client";
// settings · useSemesterSettings: semester and module presets (optimistic savePresets), settings modal and tab, danger-zone semester actions

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";

export interface UseSemesterSettingsParams {
  initialSemester: number;
  initialModulePresets: string[];
  setSubjectInput: Dispatch<SetStateAction<string>>;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function useSemesterSettings({ initialSemester, initialModulePresets, setSubjectInput, addToast, language }: UseSemesterSettingsParams) {
  // Semester & Settings State — seeded from the server page's AppConfig read
  // (EM-5/PP-3: no "Semester 1"/empty-presets flash), revalidated by the
  // /api/settings fetch below.
  const [currentSemester, setCurrentSemester] = useState<number>(initialSemester);
  const [modulePresets, setModulePresets] = useState<string[]>(initialModulePresets);

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  /** IA-13/LIVE-9 — the "Erweitert / Advanced" disclosure (dictation, AI model,
   *  PDF delivery). Default closed; reset to closed each time Settings closes. */
  /** Active settings tab — the sheet was one long scroll of equal-rank groups
   *  (cluttered); four pinned tabs give each area its own quiet page. */
  const [settingsTab, setSettingsTab] = useState<"study" | "appearance" | "sync" | "advanced">("study");
  const settingsBodyRef = useRef<HTMLDivElement | null>(null);
  const [newPresetInput, setNewPresetInput] = useState("");

  // Two-step confirmation state for the semester danger-zone buttons
  const [confirmingNewSemester, setConfirmingNewSemester] = useState(false);
  const [confirmingResetSemester, setConfirmingResetSemester] = useState(false);
  const [isSemesterActionBusy, setIsSemesterActionBusy] = useState(false);

  /** Single close path for settings — disarms the semester confirms so a stale
   *  "click again to confirm" can't survive into the next time it opens. */
  const closeSettingsModal = useCallback(() => {
    setShowSettingsModal(false);
    setConfirmingNewSemester(false);
    setConfirmingResetSemester(false);
    setSettingsTab("study"); // IA-13/LIVE-9 — reopen on the first tab
  }, []);

  // Armed semester actions (settings modal) reset themselves like every other
  // two-step confirm in the app.
  useEffect(() => {
    if (!confirmingNewSemester && !confirmingResetSemester) return;
    const timeoutId = window.setTimeout(() => {
      setConfirmingNewSemester(false);
      setConfirmingResetSemester(false);
    }, ARM_CONFIRM_MS);
    return () => window.clearTimeout(timeoutId);
  }, [confirmingNewSemester, confirmingResetSemester]);

  // Monotonic token for savePresets — see its doc comment.
  const presetsSaveSeqRef = useRef(0);
  /** Persist module presets; shared by add/remove handlers in the settings modal.
   *  Optimistic: the list updates (and onApply runs) immediately; the server's
   *  reply reconciles it, and a failure rolls back and runs onRollback. Each
   *  POST sends the FULL list, so only the LATEST call's response may touch
   *  state — an out-of-order older response would clobber a newer edit. */
  const savePresets = (newPresets: string[], opts?: { onApply?: () => void; onRollback?: () => void }) => {
    const prevPresets = modulePresets;
    const seq = ++presetsSaveSeqRef.current;
    setModulePresets(newPresets);
    opts?.onApply?.();
    const rollback = (message: string) => {
      // Superseded by a newer edit — that call's response owns the state now.
      if (seq !== presetsSaveSeqRef.current) return;
      setModulePresets(prevPresets);
      opts?.onRollback?.();
      addToast("error", message);
    };
    fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_presets', presets: newPresets })
    })
      .then(res => res.json())
      .then(data => {
        if (data.error) {
          rollback(`${language === "german" ? "Fehler" : "Error"}: ${data.error}`);
          return;
        }
        // Server list is authoritative (it may trim/dedupe) — reconcile silently.
        if (seq === presetsSaveSeqRef.current) setModulePresets(data.modulePresets || []);
      })
      .catch(err => {
        console.error(err);
        rollback(language === "german" ? "Einstellungen konnten nicht gespeichert werden." : "Failed to save settings.");
      });
  };

  /** Danger-zone semester actions (new semester / reset), confirmed via two-step buttons. */
  const runSemesterAction = (action: "new_semester" | "reset_semester") => {
    if (isSemesterActionBusy) return;
    setIsSemesterActionBusy(true);
    setConfirmingNewSemester(false);
    setConfirmingResetSemester(false);
    fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    })
      .then(res => res.json())
      .then(data => {
        if (data.error) {
          addToast("error", `${language === "german" ? "Fehler" : "Error"}: ${data.error}`);
          return;
        }
        setCurrentSemester(data.currentSemester);
        setModulePresets(data.modulePresets || []);
        setSubjectInput("");
        addToast("success", language === "german"
          ? `Semester aktualisiert: Semester ${data.currentSemester}.`
          : `Semester updated: Semester ${data.currentSemester}.`);
      })
      .catch(err => {
        console.error(err);
        addToast("error", language === "german" ? "Aktion fehlgeschlagen. Bitte erneut versuchen." : "Action failed. Please try again.");
      })
      .finally(() => setIsSemesterActionBusy(false));
  };

  useEffect(() => {
    if (!showSettingsModal) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset transient confirm state when the modal closes
      setConfirmingNewSemester(false);
      setConfirmingResetSemester(false);
    }
  }, [showSettingsModal]);

  /** A module renamed in the Bibliothek (`useModuleRename`): its preset and the upload form's pick follow — the server moved
   *  the stored preset already, so nothing is saved from here. */
  const renamePreset = useCallback((from: string, to: string) => {
    setModulePresets((list) => (list.includes(to) ? list.filter((p) => p !== from) : list.map((p) => (p === from ? to : p))));
    setSubjectInput((s) => (s === from ? to : s));
  }, [setSubjectInput]);

  return {
    currentSemester, setCurrentSemester, modulePresets, setModulePresets, showSettingsModal, setShowSettingsModal,
    settingsTab, setSettingsTab, settingsBodyRef, newPresetInput, setNewPresetInput, confirmingNewSemester,
    setConfirmingNewSemester, confirmingResetSemester, setConfirmingResetSemester, isSemesterActionBusy,
    closeSettingsModal, savePresets, runSemesterAction, renamePreset,
  };
}

export type UseSemesterSettingsResult = ReturnType<typeof useSemesterSettings>;
