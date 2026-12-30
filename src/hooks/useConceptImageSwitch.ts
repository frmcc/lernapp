"use client";
// concepts · useConceptImageSwitch: „Merkbilder“ on or off (Settings › „Erweitert“; AppConfig.conceptImages, saved via /api/settings)

import { useCallback, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";

export interface UseConceptImageSwitchParams {
  /** AppConfig.conceptImages as page.tsx read it; null for an account that never has pictures: no switch, nothing to load. */
  initialConceptImages: boolean | null;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function useConceptImageSwitch({ initialConceptImages, addToast, language }: UseConceptImageSwitchParams) {
  const [conceptImages, setConceptImages] = useState(initialConceptImages);
  const [conceptImagesBusy, setConceptImagesBusy] = useState(false);

  // Optimistic: the switch and the library change at once, a failed save puts them back.
  const toggleConceptImages = useCallback(async () => {
    if (conceptImages === null || conceptImagesBusy) return;
    const next = !conceptImages;
    setConceptImagesBusy(true);
    setConceptImages(next);
    try {
      const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update_concept_images", conceptImages: next }) });
      if (!res.ok) throw new Error(`status ${res.status}`);
    } catch {
      setConceptImages(!next);
      addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save.");
    } finally {
      setConceptImagesBusy(false);
    }
  }, [addToast, conceptImages, conceptImagesBusy, language]);

  return { conceptImages, conceptImagesBusy, toggleConceptImages };
}

export type UseConceptImageSwitchResult = ReturnType<typeof useConceptImageSwitch>;
