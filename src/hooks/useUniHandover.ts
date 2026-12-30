"use client";
// uni · useUniHandover: Uni-Portal handover (contract C2) — picked portal files into the upload form

import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { UniPick } from "@/components/uni/UniMaterialPicker";
import { isQuizableMaterial } from "@/lib/uni/uni-material-types";
import { folderCode, hallSearchKey, shelfTitle } from "@/lib/concepts/lecture-hall-shelves";

/** The saved preset a portal folder names: the same text in any case, else the one preset with its code („M24 …“), else the
 *  one with its title („Statistik I“ for „M24 Statistik I“); none or two → undefined. */
function presetFor(suggestion: string, presets: readonly string[]): string | undefined {
  const same = presets.find((p) => p.toLowerCase() === suggestion.toLowerCase());
  if (same) return same;
  const code = folderCode(suggestion);
  const byCode = code ? presets.filter((p) => folderCode(p) === code) : [];
  if (byCode.length === 1) return byCode[0];
  const fold = hallSearchKey(shelfTitle(suggestion));
  const byTitle = fold ? presets.filter((p) => hallSearchKey(shelfTitle(p)) === fold) : [];
  return byTitle.length === 1 ? byTitle[0] : undefined;
}

export interface UseUniHandoverParams {
  uploadedFiles: File[];
  uniPicked: UniPick[];
  setUniPicked: Dispatch<SetStateAction<UniPick[]>>;
  setSubjectInput: Dispatch<SetStateAction<string>>;
  modulePresets: string[];
  setActiveTab: Dispatch<SetStateAction<string>>;
  setShowMobileMenu: Dispatch<SetStateAction<boolean>>;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function useUniHandover({ uploadedFiles, uniPicked, setUniPicked, setSubjectInput, modulePresets, setActiveTab, setShowMobileMenu, addToast, language }: UseUniHandoverParams) {
  /**
   * Uni-Portal → upload tab (contract C2). The panel hands over portal file IDs
   * and a suggested module; this fills the picker and switches tabs, and that
   * is ALL it does — the generation itself stays behind the owner's own button,
   * exactly like a hand-picked upload.
   *
   * The ids are resolved against /api/uni/data here because the contract passes
   * ids only, and the picker's rows want title/folder/type/size. The same
   * quizable filter as the picker runs again on the way in, so a handover can
   * never seed a row the picker itself would drop.
   */
  const handleUniCreateQuiz = useCallback(async ({ dids, suggestedSubject }: { dids: string[]; suggestedSubject?: string }) => {
    const room = Math.max(0, 10 - uploadedFiles.length);
    if (dids.length === 0) return;
    if (room === 0) {
      addToast("error", language === "german"
        ? "Für diesen Lauf sind schon zehn Dateien ausgewählt."
        : "This run already has ten files selected.");
      return;
    }
    let rows: UniPick[];
    try {
      const res = await fetch("/api/uni/data");
      if (!res.ok) throw new Error(String(res.status));
      const d = await res.json() as { materials?: (UniPick & { gone: boolean; linkUrl: string | null })[] };
      const wanted = new Set(dids);
      rows = (d.materials ?? [])
        .filter((m) => wanted.has(m.did) && !m.gone && !m.linkUrl && isQuizableMaterial(m.fileType))
        .map((m) => ({ did: m.did, title: m.title, folderName: m.folderName, fileType: m.fileType, sizeMb: m.sizeMb }));
    } catch {
      addToast("error", language === "german"
        ? "Das Uni-Portal-Archiv ist gerade nicht erreichbar."
        : "The Uni-Portal archive is not reachable right now.");
      return;
    }
    if (rows.length === 0) {
      addToast("error", language === "german"
        ? "Aus dieser Auswahl kann der Generator nichts lesen (nur PDF, DOCX, XLSX, CSV, TXT)."
        : "The generator can read nothing in this selection (PDF, DOCX, XLSX, CSV, TXT only).");
      return;
    }
    // MERGE, not replace: a half-built selection in the picker is real work,
    // and de-duping by did makes a second tap on the same folder a no-op.
    //
    // The merge is decided HERE, not inside the state updater. Counting in the
    // updater gave the toasts below a number they could not read (React defers
    // the updater, and runs it twice in StrictMode), so they fell back to
    // `rows.length` — a second tap on the same folder cheerfully reported "5
    // Dateien übernommen" for zero merges and then blamed the ten-file limit
    // for a drop that was really de-duplication. Both reasons are separated.
    const seen = new Set(uniPicked.map((p) => p.did));
    const merged: UniPick[] = [];
    let droppedByLimit = 0;
    for (const r of rows) {
      if (seen.has(r.did)) continue; // already picked — a no-op, not a loss
      if (uniPicked.length + merged.length >= room) { droppedByLimit++; continue; }
      seen.add(r.did);
      merged.push(r);
    }
    // Still de-duped against `prev`: this closure's `uniPicked` may be a render
    // behind a concurrent handover, and appending blind would double a row.
    if (merged.length > 0) {
      setUniPicked((prev) => {
        const have = new Set(prev.map((p) => p.did));
        return [...prev, ...merged.filter((m) => !have.has(m.did))];
      });
    }
    // The module field is a SELECT over the saved presets, so a suggestion that
    // is not one of them cannot be shown — say that instead of silently
    // dropping it (the field's own „Verwalten“ adds it). A folder named unlike
    // its preset still finds it by code or title (`presetFor`).
    const suggestion = suggestedSubject?.trim();
    const preset = suggestion ? presetFor(suggestion, modulePresets) : undefined;
    if (preset) setSubjectInput(preset);
    setActiveTab("upload");
    setShowMobileMenu(false);
    if (merged.length > 0) {
      addToast("success", language === "german"
        ? `${merged.length} ${merged.length === 1 ? "Datei" : "Dateien"} übernommen${preset ? ` · Modul „${preset}“` : ""} — unten steht der Erstellen-Knopf.`
        : `${merged.length} file${merged.length === 1 ? "" : "s"} carried over${preset ? ` · module "${preset}"` : ""} — the create button is below.`);
    } else if (droppedByLimit === 0) {
      // Nothing merged and nothing hit the cap: every row was already in the
      // picker. That is the no-op the de-duplication is FOR — say so instead of
      // claiming a hand-over that did not happen.
      addToast("success", language === "german"
        ? "Steht schon in deiner Auswahl — unten steht der Erstellen-Knopf."
        : "Already in your selection — the create button is below.");
    }
    if (suggestion && !preset) {
      addToast("error", language === "german"
        ? `„${suggestion}“ ist noch kein Modul — über „Verwalten“ neben dem Modulfeld anlegen.`
        : `"${suggestion}" is not a module yet — add it with "Manage" beside the module field.`);
    }
    if (droppedByLimit > 0) {
      addToast("error", language === "german"
        ? `${droppedByLimit} ${droppedByLimit === 1 ? "Datei passte" : "Dateien passten"} nicht mehr — ein Lauf nimmt höchstens zehn Dateien.`
        : `${droppedByLimit} file${droppedByLimit === 1 ? "" : "s"} didn't fit — one run takes at most ten files.`);
    }
  }, [uploadedFiles.length, uniPicked, modulePresets, addToast, language]);

  return { handleUniCreateQuiz };
}

export type UseUniHandoverResult = ReturnType<typeof useUniHandover>;
