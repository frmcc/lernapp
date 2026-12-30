"use client";
// shell · useEscapeCascade: the one global Escape handler — closes the topmost overlay in z-order, else disarms a two-step confirm; mount-once listener

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";

export interface UseEscapeCascadeParams {
  showCreditsModal: { isOpen: boolean; mode: "out" | "buy" };
  closeCreditsModal: () => void;
  showStepCustomize: boolean;
  setShowStepCustomize: Dispatch<SetStateAction<boolean>>;
  showCalendarModal: boolean;
  setShowCalendarModal: Dispatch<SetStateAction<boolean>>;
  showSettingsModal: boolean;
  closeSettingsModal: () => void;
  /** Konzept-Lernen: closes the open assessment or disarms an armed lecture delete
   *  (src/hooks/useConceptDesk.ts); true when it consumed the press. () => false without the grant. */
  conceptEscape?: () => boolean;
  /** The sidebar quota meter's details (src/hooks/useAboQuota.ts): closes them; true when it consumed the press. */
  quotaEscape?: () => boolean;
}

export function useEscapeCascade({
  showCreditsModal, closeCreditsModal, showStepCustomize, setShowStepCustomize, showCalendarModal, setShowCalendarModal,
  showSettingsModal, closeSettingsModal, conceptEscape, quotaEscape,
}: UseEscapeCascadeParams) {
  // Global Escape key — closes whichever overlay is on top, in the order of the
  // checks below: step customise (z-[85]) → settings (z-[80]) → credits (z-50)
  // → calendar sync (z-[80]) → the sidebar quota meter's details (z-[60], no
  // backdrop) → Konzept-Lernen's own layers and armed confirms. Returns true
  // when it consumed the press.
  const closeTopmostOverlay = (): boolean => {
    if (showStepCustomize) { setShowStepCustomize(false); return true; }
    if (showSettingsModal) { closeSettingsModal(); return true; }
    if (showCreditsModal.isOpen) { closeCreditsModal(); return true; }
    if (showCalendarModal) { setShowCalendarModal(false); return true; }
    if (quotaEscape?.()) return true;
    if (conceptEscape?.()) return true;
    return false;
  };
  // Latest-render copy of the cascade, so the listener below never has to
  // re-subscribe to see fresh state.
  const escapeCascadeRef = useRef(closeTopmostOverlay);
  useEffect(() => { escapeCascadeRef.current = closeTopmostOverlay; });

  // IS-10 — registered ONCE instead of per state change: two bubble-phase listeners on
  // `document` fire in REGISTRATION order, and a re-subscribe moved this handler behind a
  // layer's own listener (the removed v1 tutor panel's), so one keystroke closed two layers.
  // Subscribing at mount keeps this handler first; the defaultPrevented check below is the
  // other half of the contract — anything that legitimately runs earlier (PipelineFlow's
  // capture-phase listener) still owns the key.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (e.defaultPrevented) return; // an inner layer already took this press
      // Mark it consumed only if something actually closed — an Escape into an
      // empty screen must stay available to whatever is below.
      if (escapeCascadeRef.current()) e.preventDefault();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);
}
