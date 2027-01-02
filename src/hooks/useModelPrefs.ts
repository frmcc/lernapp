"use client";
// settings · useModelPrefs: the default model, the picks per task (/api/settings), the subscription's extra models, the task sheet's flag

import { useCallback, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { AboSelectableModel } from "@/lib/llm/gemini-cli-exact";
import { GEMINI_MODELS } from "@/lib/llm/gemini-models";

export interface UseModelPrefsParams {
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  /** The subscription's switched-on catalogue models, as the page read them. */
  initialAboModels?: readonly AboSelectableModel[];
}

export function useModelPrefs({ addToast, language, initialAboModels = [] }: UseModelPrefsParams) {
  const [aiModel, setAiModel] = useState<string>(GEMINI_MODELS[0].id);
  /** Both subscriptions in turn: the ChatGPT model beside `aiModel`; null = one source. Read with the „KI“ tab (useAiSetup.ts), the only way to the task sheet. */
  const [pairModel, setPairModel] = useState<string | null>(null);
  // Picks and thinking levels: { "<key>": "<model or level>" }, edited in Settings › „KI“ and its sheet
  // (keys: src/lib/team/team-role-picks.ts, src/lib/llm/step-models.ts).
  const [stepModels, setStepModels] = useState<Record<string, string>>({});
  const [aboModels, setAboModels] = useState<readonly AboSelectableModel[]>(initialAboModels);
  const [showStepCustomize, setShowStepCustomize] = useState(false);

  // One pick or level. "" / "default" removes it.
  const updateStepModel = useCallback(async (step: string, model: string) => {
    const prev = stepModels;
    const next = { ...prev };
    if (!model || model === "default") delete next[step]; else next[step] = model;
    setStepModels(next);
    try {
      const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update_step_models", stepModels: next }) });
      if (!res.ok) { setStepModels(prev); addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save."); return; }
      const data = await res.json();
      if (data.stepModels && typeof data.stepModels === "object") setStepModels(data.stepModels);
    } catch { setStepModels(prev); addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save."); }
  }, [addToast, language, stepModels]);

  return { aiModel, setAiModel, pairModel, setPairModel, stepModels, setStepModels, aboModels, setAboModels, showStepCustomize, setShowStepCustomize, updateStepModel };
}

export type UseModelPrefsResult = ReturnType<typeof useModelPrefs>;
