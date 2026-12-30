"use client";
// concepts · useModuleRename: a module renamed from its card in the team library — the inline form's state, one rename at a time

import { useCallback, useRef, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { moduleKeyOf } from "@/lib/concepts/library-sync";

export interface UseModuleRenameParams {
  /** Konzept-Lernen granted; false keeps every control inert. */
  active: boolean;
  /** The library's summary read anew (useConceptLibrary's `reload`): the card under its new name. */
  reload: () => Promise<void>;
  /** The day read anew: its Runden and lines name the module. */
  fetchDeck: () => Promise<void>;
  /** The exam panel's profiles read anew once loaded (useConceptProfiles' `refresh`). */
  refreshProfiles: () => void;
  /** The upload form's preset and pick follow the name (useSemesterSettings' `renamePreset`; the server moved the stored one). */
  renamePreset: (from: string, to: string) => void;
  /** The card stays unfolded under its new key (the fold state is keyed by module). */
  keepOpen: (fromKey: string, toKey: string) => void;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

type Fach = { semester: number; subjectMain: string };
/** A rename moves every row of the module: longer than a tap's request, far shorter than this. */
const RENAME_TIMEOUT_MS = 60_000;

/** The server's refusal (`src/lib/concepts/concept-module-rename.ts › RenameRefusal`) in his words. */
function refusalText(error: string | undefined, de: boolean): string {
  switch (error) {
    case "name": return de ? "Bitte einen Namen eingeben (höchstens 200 Zeichen)." : "Please enter a name (at most 200 characters).";
    case "taken": return de ? "In diesem Semester gibt es schon ein Modul mit diesem Namen." : "This semester already has a module of that name.";
    case "busy": return de ? "Für dieses Modul läuft gerade etwas (Runde, Upload oder Aufbau) — danach umbenennen." : "Something of this module is in progress (a round, an upload or a build) — rename it afterwards.";
    case "code_taken": return de ? "Der Modulcode des neuen Namens gehört schon zu einem anderen Modul." : "The new name's module code already belongs to another module.";
    default: return de ? "Nicht gespeichert — nochmal versuchen." : "Not saved — try again.";
  }
}

/**
 * „Umbenennen“ on a module card (owner, 2026-11-24): `open` shows the card's inline form with the module's name, `save`
 * posts it to /api/concepts/module — the server moves every row of the module, its switches and its upload preset
 * (`src/lib/concepts/concept-module-rename.ts › renameModule`) — then the library, the day and the profiles read anew and
 * the upload form's pick follows. A refusal stays in the form as its line (`editing.error`); an unchanged name just closes
 * it. One rename at a time: while it saves, the form reads busy and nothing else opens. Inert while !active.
 */
export function useModuleRename({ active, reload, fetchDeck, refreshProfiles, renamePreset, keepOpen, addToast, language }: UseModuleRenameParams) {
  const de = language !== "english"; // German unless the account is English
  /** The card being renamed (its module key), the typed name and the last refusal. */
  const [editing, setEditing] = useState<{ key: string; draft: string; error: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const open = useCallback((module: Fach) => {
    if (!active || busyRef.current) return;
    setEditing({ key: moduleKeyOf(module), draft: module.subjectMain, error: null });
  }, [active]);
  const setDraft = useCallback((draft: string) => setEditing((e) => (e ? { ...e, draft, error: null } : e)), []);
  const cancel = useCallback(() => { if (!busyRef.current) setEditing(null); }, []);

  const save = useCallback(async (module: Fach, name: string): Promise<boolean> => {
    if (!active || busyRef.current) return false;
    const to = name.replace(/\s+/g, " ").trim();
    if (to === module.subjectMain) { setEditing(null); return true; }
    busyRef.current = true;
    setBusy(true);
    try {
      const signal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(RENAME_TIMEOUT_MS) : undefined;
      const res = await fetch("/api/concepts/module", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal,
        body: JSON.stringify({ semester: module.semester, subjectMain: module.subjectMain, name: to }),
      }).catch(() => null);
      const body = res ? (await res.json().catch(() => null)) as { ok?: boolean; subjectMain?: string; error?: string } | null : null;
      if (!res?.ok || !body?.ok || typeof body.subjectMain !== "string") {
        // the module is gone or renamed elsewhere: the library says what there is now
        if (res?.status === 404) { setEditing(null); void reload(); return false; }
        setEditing((e) => (e ? { ...e, error: refusalText(body?.error, de) } : e));
        return false;
      }
      renamePreset(module.subjectMain, body.subjectMain);
      keepOpen(moduleKeyOf(module), moduleKeyOf({ semester: module.semester, subjectMain: body.subjectMain }));
      await reload(); // the card under its new name before the form closes
      setEditing(null);
      void fetchDeck();
      refreshProfiles();
      addToast("success", de ? `Umbenannt in „${body.subjectMain}“.` : `Renamed to “${body.subjectMain}”.`);
      return true;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [active, de, reload, fetchDeck, refreshProfiles, renamePreset, keepOpen, addToast]);

  return { editing, busy, open, setDraft, cancel, save };
}

export type UseModuleRenameResult = ReturnType<typeof useModuleRename>;
