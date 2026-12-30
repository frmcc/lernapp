"use client";
// settings · useModelPrefs: default AI model and per-step overrides (saved via /api/settings) and the step picker's flag

import { useCallback, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { GEMINI_MODELS } from "@/lib/llm/gemini-models";

export interface UseModelPrefsParams {
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function useModelPrefs({ addToast, language }: UseModelPrefsParams) {
  const [aiModel, setAiModel] = useState<string>(GEMINI_MODELS[0].id);
  // Per-Gemini-step model overrides (VIP-only): { "<step>": "<model>" }. A step
  // absent uses aiModel (the default). Edited in the "Customise per step" popup.
  const [stepModels, setStepModels] = useState<Record<string, string>>({});
  const [showStepCustomize, setShowStepCustomize] = useState(false);

  // VIP-only per-step model override. "" / "default" removes the override (→ default model).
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
  const updateAiModel = useCallback(async (model: string) => {
    const prev = aiModel;
    setAiModel(model);
    try {
      const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update_aimodel", aiModel: model }) });
      if (!res.ok) { setAiModel(prev); addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save."); return; }
      const data = await res.json();
      if (data.aiModel) setAiModel(data.aiModel);
    } catch { setAiModel(prev); addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save."); }
  }, [addToast, language, aiModel]);

  return { aiModel, setAiModel, stepModels, setStepModels, showStepCustomize, setShowStepCustomize, updateStepModel, updateAiModel };
}

export type UseModelPrefsResult = ReturnType<typeof useModelPrefs>;
