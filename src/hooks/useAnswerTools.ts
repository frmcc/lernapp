"use client";
// quiz · useAnswerTools: answer-box tools — chem typing assist, symbol bar state, the paste block, the chem-mode toggle

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SymbolCategory } from "@/components/quiz/SymbolBar";
import type { useToasts } from "@/components/ui/Toast";
import { pushRecentFormula } from "@/lib/chem/chem-input";

export interface UseAnswerToolsParams {
  chemGranted: boolean;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function useAnswerTools({ chemGranted, addToast, language }: UseAnswerToolsParams) {
  // Chem typing assist (VIP): recent formulas persist locally. The answer boxes and their
  // caret insert are Konzept-Lernen's own (src/hooks/useConceptAnswers.ts).
  const [chemRecents, setChemRecents] = useState<string[]>([]);
  // Symbol bar (Math/Physics for everyone, Chemistry added for chem accounts):
  // retracted by default, and the chosen category + open state persist so the
  // bar reopens the way the student left it. symbolCategories is derived below.
  // Chemistry mode: server-resolved effective state seeds a LIVE toggle (the
  // one AI-adjacent setting users flip themselves — Settings → Chemie-Modus).
  const [chemEnabled, setChemEnabled] = useState(chemGranted);
  const [chemBusy, setChemBusy] = useState(false);
  const [symbolCategory, setSymbolCategory] = useState<SymbolCategory>(chemGranted ? "chem" : "math");
  // Symbol palette open-state is PER TASK (same shape as openScribbles). It used
  // to be one shared boolean, but the palette renders inside the parsedTasks map
  // — so one tap expanded the palette on EVERY task card at once and the document
  // grew by ~38px × task count in a single commit. Safari implements no scroll
  // anchoring, so every card above the fold shifted: the reported "page jumps".
  // Scoped per task, only the tapped card grows and nothing above the tap moves.
  // srsSymbolBarOpen still carries the remembered preference as the initial value.
  const [symbolBarOpenByTask, setSymbolBarOpenByTask] = useState<Record<string, boolean>>({});
  const [symbolBarDefaultOpen, setSymbolBarDefaultOpen] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("srsChemRecentFormulas");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists after mount
      if (raw) setChemRecents(JSON.parse(raw));
      const cat = localStorage.getItem("srsSymbolCategory");
      if (cat === "math" || cat === "physics" || cat === "chem") setSymbolCategory(cat);
      if (localStorage.getItem("srsSymbolBarOpen") === "1") setSymbolBarDefaultOpen(true);
    } catch { /* private mode */ }
  }, []);
  const symbolCategories = useMemo<SymbolCategory[]>(
    () => (chemEnabled ? ["chem", "math", "physics"] : ["math", "physics"]),
    [chemEnabled],
  );
  const chooseSymbolCategory = useCallback((c: SymbolCategory) => {
    setSymbolCategory(c);
    try { localStorage.setItem("srsSymbolCategory", c); } catch { /* quota */ }
  }, []);
  /** Toggle ONE task's palette. Persists the choice as the remembered preference
   *  for FUTURE loads, but deliberately does NOT touch symbolBarDefaultOpen:
   *  that is the fallback every not-yet-toggled card reads, so updating it here
   *  would re-expand all the other cards and bring back the page-jump. */
  const setSymbolOpenForTask = useCallback((taskId: string, open: boolean) => {
    setSymbolBarOpenByTask((prev) => ({ ...prev, [taskId]: open }));
    try { localStorage.setItem("srsSymbolBarOpen", open ? "1" : "0"); } catch { /* quota */ }
  }, []);
  /** Backspace-undo: the most recent auto-transform, revertible by the very
   *  next keystroke. */
  const lastChemFixRef = useRef<{ taskId: string; raw: string; pretty: string; end: number } | null>(null);
  /** One-shot skip after a revert: holds the raw spelling the student just
   *  restored, so the IMMEDIATE re-boundary (or a blur) doesn't instantly
   *  re-transform it — but it is consumed after one event, so retyping the
   *  same formula later always beautifies again (never a session-wide ban). */
  const revertGuardRef = useRef<string | null>(null);
  const rememberFormula = useCallback((f: string) => {
    setChemRecents(prev => {
      const next = pushRecentFormula(prev, f);
      try { localStorage.setItem("srsChemRecentFormulas", JSON.stringify(next)); } catch { /* quota */ }
      return next;
    });
  }, []);
  /** Answer fields refuse paste and drop on purpose (anti-cheat, src/components/AGENTS.md). */
  const blockAnswerPaste = useCallback((e: React.SyntheticEvent) => {
    e.preventDefault();
    addToast("error", language === "german"
      ? "Einfügen ist im Quiz deaktiviert — bitte selbst tippen."
      : "Pasting is disabled in the quiz — please type your answer.");
  }, [addToast, language]);

  const toggleChemMode = useCallback(async () => {
    if (chemBusy) return;
    setChemBusy(true);
    const next = !chemEnabled;
    setChemEnabled(next); // optimistic
    if (!next && symbolCategory === "chem") setSymbolCategory("math");
    try {
      const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update_chem_mode", chemMode: next }) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = await res.json();
      if (typeof data.chem === "boolean") setChemEnabled(data.chem);
    } catch {
      setChemEnabled(!next);
      addToast("error", language === "german" ? "Chemie-Modus konnte nicht gespeichert werden." : "Couldn't save chemistry mode.");
    } finally {
      setChemBusy(false);
    }
  }, [chemBusy, chemEnabled, symbolCategory, addToast, language]);

  return {
    chemRecents, chemEnabled, chemBusy, symbolCategory, symbolBarOpenByTask, symbolBarDefaultOpen, symbolCategories,
    chooseSymbolCategory, setSymbolOpenForTask, lastChemFixRef, revertGuardRef, rememberFormula, toggleChemMode,
    blockAnswerPaste,
  };
}

export type UseAnswerToolsResult = ReturnType<typeof useAnswerTools>;
