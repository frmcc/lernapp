/**
 * Appearance (theme + accent) — client helpers.
 *
 * The real work happens in the inline <head> script in layout.tsx, which sets
 * `data-theme` / `data-accent` on <html> BEFORE first paint (no flash), keeps
 * "auto" in sync with the OS, and exposes `window.__srsAppearance`. These
 * typed wrappers are what React components (the Settings UI) talk to.
 * Per-device preference — stored in localStorage, like macOS appearance.
 */

export type AppearanceMode = "paper" | "ink" | "auto";
export type AppearanceAccent = "amber" | "slate" | "eucalyptus" | "heather" | "graphite" | "rose" | "lab";
export interface AppearancePref { mode: AppearanceMode; accent: AppearanceAccent }

export const APPEARANCE_ACCENTS: AppearanceAccent[] = ["amber", "slate", "eucalyptus", "heather", "graphite"];

/**
 * Secret designs — full looks (surface tint + background motif + accent), not
 * just accents. Never listed in the normal picker: they appear only after the
 * five-tap easter egg on the accent heading in Settings, and stay visible on
 * this device from then on. "rose" is Rosé (blush paper, tiny blossom-hearts);
 * "lab" is Labor (cool porcelain, benzene rings).
 */
export const SECRET_ACCENTS: AppearanceAccent[] = ["rose", "lab"];

const SECRET_KEY = "srsSecretDesigns";

export function secretDesignsUnlocked(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem(SECRET_KEY) === "1") return true;
  } catch { /* private mode — fall through */ }
  // A secret accent already persisted (e.g. unlocked before the flag existed)
  // keeps its swatches visible — otherwise the active design would be
  // unselectable-away-and-back in the picker.
  return SECRET_ACCENTS.includes(getAppearance().accent);
}

export function unlockSecretDesigns(): void {
  try { localStorage.setItem(SECRET_KEY, "1"); } catch { /* private mode — session-only unlock */ }
}

interface AppearanceBridge {
  get: () => AppearancePref;
  set: (patch: Partial<AppearancePref>) => void;
  resolve: (mode: AppearanceMode) => "paper" | "ink";
}

declare global {
  interface Window { __srsAppearance?: AppearanceBridge }
}

export function getAppearance(): AppearancePref {
  if (typeof window !== "undefined" && window.__srsAppearance) return window.__srsAppearance.get();
  return { mode: "paper", accent: "amber" };
}

/** Persists + applies instantly (with the 400ms crossfade). */
export function setAppearance(patch: Partial<AppearancePref>): AppearancePref {
  if (typeof window !== "undefined" && window.__srsAppearance) window.__srsAppearance.set(patch);
  return getAppearance();
}
