"use client";
// ui · useAppearancePrefs: theme and accent mirror, home-screen icon choice and the sidebar's name switch (saved via /api/settings), secret designs unlock

import { useCallback, useEffect, useRef, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { getAppearance, setAppearance, secretDesignsUnlocked, unlockSecretDesigns, type AppearancePref } from "@/lib/ui/appearance";

export interface UseAppearancePrefsParams {
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  /** AppConfig.showName as page.tsx read it: the page is force-dynamic, so every load reads it afresh (no §3 revalidation). */
  initialShowName: boolean;
}

export function useAppearancePrefs({ addToast, language, initialShowName }: UseAppearancePrefsParams) {
  // Home-screen / PWA icon choice ("glass" default | "pink"). Drives the
  // apple-touch-icon (via the root layout) so "Add to Home Screen" uses it.
  const [logo, setLogo] = useState<string>("glass");
  // Whether the sidebar's identity strip names the account (AppConfig.showName; off = the avatar alone).
  const [showName, setShowName] = useState(initialShowName);

  // ── Appearance (theme + accent) — per-device, applied pre-paint by the
  // <head> script; this state only mirrors it for the Settings UI. ──────────
  const [appearance, setAppearancePref] = useState<AppearancePref>({ mode: "paper", accent: "amber" });
  const [resolvedTheme, setResolvedTheme] = useState<"paper" | "ink">("paper");
  useEffect(() => {
    const sync = () => {
      const pref = getAppearance();
      setAppearancePref(pref);
      setResolvedTheme(window.__srsAppearance?.resolve(pref.mode) ?? "paper");
    };
    // rAF: read AFTER the head script has applied the persisted preference.
    const raf = requestAnimationFrame(sync);
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (getAppearance().mode === "auto") sync(); };
    mql.addEventListener("change", onChange);
    return () => { cancelAnimationFrame(raf); mql.removeEventListener("change", onChange); };
  }, []);
  const updateAppearance = useCallback((patch: Partial<AppearancePref>) => {
    const next = setAppearance(patch);
    setAppearancePref(next);
    setResolvedTheme(window.__srsAppearance?.resolve(next.mode) ?? "paper");
  }, []);

  // Secret designs (Rosé / Labor): revealed by five quick taps on the accent
  // heading in Settings, then permanently visible on this device. No visual
  // affordance on purpose — it is a gift to be shown, not a feature to find.
  const [secretDesigns, setSecretDesigns] = useState(false);
  useEffect(() => { setSecretDesigns(secretDesignsUnlocked()); }, []);
  const secretTapsRef = useRef<{ count: number; last: number }>({ count: 0, last: 0 });
  const onAccentHeadingTap = useCallback(() => {
    if (secretDesigns) return;
    const now = Date.now();
    const taps = secretTapsRef.current;
    taps.count = now - taps.last < 2000 ? taps.count + 1 : 1;
    taps.last = now;
    if (taps.count >= 5) {
      unlockSecretDesigns();
      setSecretDesigns(true);
      addToast("success", language === "german" ? "✨ Geheime Designs freigeschaltet." : "✨ Secret designs unlocked.");
    }
  }, [secretDesigns, language, addToast]);

  const updateLogo = useCallback(async (choice: string) => {
    const prev = logo;
    setLogo(choice);
    // Swap the live icon links immediately so an "Add to Home Screen" done right
    // after selecting already uses the chosen icon (the layout also sets it SSR).
    if (typeof document !== "undefined") {
      const href = choice === "pink" ? "/icon-pink-192.png" : "/icon-192.png";
      document.querySelectorAll('link[rel="apple-touch-icon"], link[rel="icon"], link[rel="shortcut icon"]').forEach(l => l.setAttribute("href", href));
    }
    try {
      const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update_logo", logo: choice }) });
      if (!res.ok) { setLogo(prev); addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save."); return; }
      const data = await res.json();
      if (data.logo) setLogo(data.logo);
    } catch { setLogo(prev); addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save."); }
  }, [addToast, language, logo]);

  // Optimistic like updateLogo: the strip changes at once, a failed save puts it back.
  const updateShowName = useCallback(async (next: boolean) => {
    const prev = showName;
    setShowName(next);
    try {
      const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update_show_name", showName: next }) });
      if (!res.ok) { setShowName(prev); addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save."); return; }
      const data = await res.json();
      if (typeof data.showName === "boolean") setShowName(data.showName);
    } catch { setShowName(prev); addToast("error", language === "german" ? "Konnte nicht speichern." : "Could not save."); }
  }, [addToast, language, showName]);

  return { logo, setLogo, appearance, resolvedTheme, updateAppearance, secretDesigns, onAccentHeadingTap, updateLogo, showName, updateShowName };
}

export type UseAppearancePrefsResult = ReturnType<typeof useAppearancePrefs>;
