"use client";
// AppearanceSettings: the Appearance tab of Settings — theme (Paper, Ink, Auto), accent colour with the secret designs, the home-screen icon
// and whether the sidebar names you.

import { motion, AnimatePresence } from "framer-motion";
import { accordion } from "@/lib/ui/motion";
import { CheckIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import { APPEARANCE_ACCENTS, SECRET_ACCENTS, type AppearanceAccent } from "@/lib/ui/appearance";
import { ACCENT_PREVIEW_DOT, ACCENT_SWATCH, ACCENT_COPY } from "@/lib/ui/appearance-swatches";
import type { UseAppearancePrefsResult } from "@/hooks/useAppearancePrefs";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";

export interface AppearanceSettingsProps {
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  language: string;
  appearance: UseAppearancePrefsResult["appearance"];
  updateAppearance: UseAppearancePrefsResult["updateAppearance"];
  onAccentHeadingTap: UseAppearancePrefsResult["onAccentHeadingTap"];
  resolvedTheme: UseAppearancePrefsResult["resolvedTheme"];
  secretDesigns: UseAppearancePrefsResult["secretDesigns"];
  logo: UseAppearancePrefsResult["logo"];
  updateLogo: UseAppearancePrefsResult["updateLogo"];
  showName: UseAppearancePrefsResult["showName"];
  updateShowName: UseAppearancePrefsResult["updateShowName"];
}

export function AppearanceSettings({
  settingsTab, language, appearance, updateAppearance, onAccentHeadingTap, resolvedTheme, secretDesigns, logo, updateLogo, showName, updateShowName,
}: AppearanceSettingsProps) {
  return (
    <>
      {/* ── Appearance tab — theme & accent ── */}
      <section role="tabpanel" className={settingsTab === "appearance" ? "space-y-6 tab-panel-in" : "hidden"}>
      <div>
        <h5 className="caps-label mb-3">Theme</h5>
        <p className="text-xs text-ink-600 mb-4">
          {language === "german" ? "Wie dein Lernraum beleuchtet ist — speichert sich von selbst." : "How your study space is lit — it saves itself."}
        </p>
        <div className="flex gap-2.5">
          {([
            { mode: "paper" as const, label: "Paper", sub: language === "german" ? "Warm & hell" : "Warm & light" },
            { mode: "ink" as const, label: "Ink", sub: language === "german" ? "Sanft um 23 Uhr" : "Kind at 11pm" },
            { mode: "auto" as const, label: "Auto", sub: language === "german" ? "Folgt deinem System" : "Follows your system" },
          ]).map(({ mode, label, sub }) => {
            const selected = appearance.mode === mode;
            const dot = ACCENT_PREVIEW_DOT[appearance.accent];
            return (
              <motion.button
                key={mode}
                whileTap={{ scale: 0.98 }}
                onClick={() => updateAppearance({ mode })}
                aria-pressed={selected}
                className="flex-1 min-w-0 text-left bg-paper-1 rounded-[14px] p-2 pb-3 cursor-pointer shadow-(--shadow-e1) active:opacity-100"
                style={{ border: `1px solid ${selected ? "var(--a-g2)" : "var(--hairline-card)"}`, transition: "border-color 300ms cubic-bezier(0.16,1,0.3,1), background-color 400ms cubic-bezier(0.16,1,0.3,1)" }}
              >
                {/* Mini previews DEPICT each theme — literal palette on purpose */}
                {mode === "paper" && (
                  <div className="h-[62px] rounded-[8px] relative overflow-hidden" style={{ background: "#F6F3EC", border: "1px solid rgba(33,27,18,0.1)" }}>
                    <div className="absolute rounded-t-lg" style={{ left: 12, top: 13, right: 30, bottom: -6, background: "#FFFEFB", border: "1px solid rgba(33,27,18,0.09)", padding: "9px 10px 0 10px" }}>
                      <span className="block w-2 h-2 rounded-full" style={{ background: dot.paper, transition: "background-color 400ms cubic-bezier(0.16,1,0.3,1)" }} />
                      <span className="block h-[3px] w-[72%] rounded-full mt-2" style={{ background: "#E4DCCB" }} />
                      <span className="block h-[3px] w-[48%] rounded-full mt-[5px]" style={{ background: "#E4DCCB" }} />
                    </div>
                  </div>
                )}
                {mode === "ink" && (
                  <div className="h-[62px] rounded-[8px] relative overflow-hidden" style={{ background: "#1B1713", border: "1px solid rgba(33,27,18,0.16)" }}>
                    <div className="absolute rounded-t-lg" style={{ left: 12, top: 13, right: 30, bottom: -6, background: "#252019", border: "1px solid rgba(241,235,223,0.1)", padding: "9px 10px 0 10px" }}>
                      <span className="block w-2 h-2 rounded-full" style={{ background: dot.ink, transition: "background-color 400ms cubic-bezier(0.16,1,0.3,1)" }} />
                      <span className="block h-[3px] w-[72%] rounded-full mt-2" style={{ background: "#3E372D" }} />
                      <span className="block h-[3px] w-[48%] rounded-full mt-[5px]" style={{ background: "#3E372D" }} />
                    </div>
                  </div>
                )}
                {mode === "auto" && (
                  <div className="h-[62px] rounded-[8px] relative overflow-hidden flex" style={{ border: "1px solid rgba(33,27,18,0.12)" }}>
                    <div className="flex-1" style={{ background: "#F6F3EC", padding: "13px 0 0 12px" }}>
                      <span className="block w-2 h-2 rounded-full" style={{ background: dot.paper, transition: "background-color 400ms cubic-bezier(0.16,1,0.3,1)" }} />
                      <span className="block h-[3px] w-[26px] rounded-full mt-2" style={{ background: "#E4DCCB" }} />
                    </div>
                    <div className="flex-1" style={{ background: "#1B1713", padding: "13px 12px 0 10px" }}>
                      <span className="block h-[3px] w-[26px] rounded-full mt-4" style={{ background: "#3E372D" }} />
                      <span className="block h-[3px] w-[18px] rounded-full mt-[5px]" style={{ background: "#3E372D" }} />
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-1.5 mt-2.5 mx-[5px]">
                  <span className="text-[13px] font-semibold text-ink-900">{label}</span>
                  <CheckIcon className="w-3 h-3 text-(--accent-text) shrink-0" strokeWidth={2.4} style={{ opacity: selected ? 1 : 0, transition: "opacity 250ms cubic-bezier(0.16,1,0.3,1)" }} />
                </div>
                <div className="text-[11px] text-ink-400 mt-1 mx-[5px]">{sub}</div>
              </motion.button>
            );
          })}
        </div>

        {/* Five quick taps on this heading unlock the secret designs
            (Rosé / Labor) — deliberately without any visual hint. */}
        <h5 className="caps-label mt-6 mb-3 select-none" onClick={onAccentHeadingTap}>{language === "german" ? "Akzent" : "Accent"}</h5>
        {(() => {
          const renderSwatch = (accent: AppearanceAccent) => {
            const sw = ACCENT_SWATCH[accent];
            const [g1, g2, g3] = resolvedTheme === "ink" ? sw.ink : sw.paper;
            const on = resolvedTheme === "ink" ? sw.onInk : sw.onPaper;
            const selected = appearance.accent === accent;
            return (
              <Tip key={accent} label={ACCENT_COPY[accent].name}>
              <motion.button
                whileHover={{ scale: 1.09 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => updateAppearance({ accent })}
                aria-pressed={selected}
                aria-label={ACCENT_COPY[accent].name}
                className="relative w-10 h-10 rounded-full cursor-pointer flex items-center justify-center shrink-0 active:opacity-100"
                style={{
                  background: `linear-gradient(165deg, ${g1} 0%, ${g2} 58%, ${g3} 100%)`,
                  boxShadow: `inset 0 1px 0 rgba(255,255,255,${accent === "graphite" && resolvedTheme === "paper" ? 0.25 : 0.35})`,
                }}
              >
                {/* EL-14: selection ring as a compositor-only overlay (opacity + scale), not an animated box-shadow. The 3px paper gap shows the modal surface behind the transparent core. */}
                <span
                  aria-hidden
                  className="absolute inset-[-5.5px] rounded-full pointer-events-none"
                  style={{
                    border: `2.5px solid ${g2}`,
                    opacity: selected ? 1 : 0,
                    transform: `scale(${selected ? 1 : 0.9})`,
                    transition: "opacity 200ms cubic-bezier(0.16,1,0.3,1), transform 300ms cubic-bezier(0.34,1.56,0.64,1)",
                  }}
                />
                <CheckIcon
                  className="w-[15px] h-[15px]"
                  strokeWidth={2.6}
                  style={{ color: on, opacity: selected ? 1 : 0, transform: `scale(${selected ? 1 : 0.4})`, transition: "opacity 200ms cubic-bezier(0.16,1,0.3,1), transform 300ms cubic-bezier(0.34,1.56,0.64,1)" }}
                />
              </motion.button>
              </Tip>
            );
          };
          return (
            <>
              <div className="flex items-center gap-4">
                {APPEARANCE_ACCENTS.map(renderSwatch)}
              </div>
              {/* The reveal opens its own height (it used to shove the
                  accent copy below ~70px down in one frame); -mx/-mb padding
                  keeps the swatches' hover scale and selection ring unclipped. */}
              <AnimatePresence initial={false}>
                {secretDesigns && (
                  <motion.div key="secret-designs" variants={accordion} initial="initial" animate="animate" exit="exit" className="-mx-2 px-2 -mb-2 pb-2" style={{ overflow: "hidden" }}>
                    <h5 className="caps-label mt-5 mb-3">
                      ✨ {language === "german" ? "Geheime Designs" : "Secret designs"}
                    </h5>
                    <div className="flex items-center gap-4">
                      {SECRET_ACCENTS.map(renderSwatch)}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          );
        })()}
        <p className="text-[13px] leading-[1.5] text-ink-600 mt-3.5 min-h-5">
          <span className="text-ink-900" style={{ fontWeight: 650 }}>{ACCENT_COPY[appearance.accent].name}</span>{" "}
          {language === "german" ? ACCENT_COPY[appearance.accent].de : ACCENT_COPY[appearance.accent].en}
        </p>
        <p className="text-xs text-ink-400 mt-2">
          {language === "german" ? "Bestanden bleibt Salbei, Wiederholen bleibt Ton — Noten behalten ihre Farben in jedem Theme." : "Passed stays sage, repeat stays clay — grades keep their colours in every theme."}
        </p>

        {/* Home-screen icon — the app icon used when "Add to Home Screen" is
            tapped. All users; purely cosmetic (glass default | pink). */}
        <h5 className="caps-label mt-6 mb-3">{language === "german" ? "Startbildschirm-Symbol" : "Home-screen icon"}</h5>
        <p className="text-xs text-ink-600 mb-4">
          {language === "german" ? "Welches Symbol erscheint, wenn du die App zum Startbildschirm hinzufügst." : "Which icon shows when you add the app to your home screen."}
        </p>
        <div className="flex gap-2.5">
          {([
            { id: "glass", src: "/icon-192.png", label: language === "german" ? "Glas" : "Glass", sub: language === "german" ? "Standard" : "Default" },
            { id: "pink", src: "/icon-pink-192.png", label: language === "german" ? "Rosé" : "Pink", sub: language === "german" ? "Verspielt" : "Playful" },
          ]).map(({ id, src, label, sub }) => {
            const selected = logo === id;
            return (
              <motion.button
                key={id}
                whileTap={{ scale: 0.98 }}
                onClick={() => updateLogo(id)}
                aria-pressed={selected}
                className="flex-1 min-w-0 text-left bg-paper-1 rounded-[14px] p-2 pb-3 cursor-pointer shadow-(--shadow-e1) active:opacity-100"
                style={{ border: `1px solid ${selected ? "var(--a-g2)" : "var(--hairline-card)"}`, transition: "border-color 300ms cubic-bezier(0.16,1,0.3,1)" }}
              >
                <div className="h-[62px] rounded-[8px] flex items-center justify-center" style={{ background: "var(--paper-0)", border: "1px solid var(--hairline)" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" width={44} height={44} className="rounded-[11px]" style={{ boxShadow: "0 1px 3px rgba(33,27,18,0.18)" }} />
                </div>
                <div className="flex items-center gap-1.5 mt-2.5 mx-[5px]">
                  <span className="text-[13px] font-semibold text-ink-900">{label}</span>
                  <CheckIcon className="w-3 h-3 text-(--accent-text) shrink-0" strokeWidth={2.4} style={{ opacity: selected ? 1 : 0, transition: "opacity 250ms cubic-bezier(0.16,1,0.3,1)" }} />
                </div>
                <div className="text-[11px] text-ink-400 mt-1 mx-[5px]">{sub}</div>
              </motion.button>
            );
          })}
        </div>

        {/* [owner, 2026-11-01] The bottom of the sidebar without a name: off, no name and no e-mail, the avatar alone (AppSidebar.tsx). */}
        <h5 className="caps-label mt-6 mb-3">Name</h5>
        <div className="flex items-center justify-between gap-4">
          <span id="show-name-label" className="text-sm text-ink-900 font-medium">
            {language === "german" ? "Namen in der Seitenleiste zeigen" : "Show your name in the sidebar"}
          </span>
          <button
            onClick={() => updateShowName(!showName)}
            role="switch"
            aria-checked={showName}
            aria-labelledby="show-name-label"
            className="shrink-0 cursor-pointer p-2 -m-2 rounded-full"
          >
            <span className={`w-9 h-[22px] rounded-full relative inline-block transition-[background-color] ${showName ? "bg-ink-900" : "bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"}`}>
              <span className={`absolute top-1/2 left-[3px] -translate-y-1/2 w-4 h-4 rounded-full ${showName ? "bg-paper-1 translate-x-[calc(1.25rem-6px)]" : "bg-(--switch-knob)"} shadow-[0_1px_2px_var(--overlay)] transition-transform`}></span>
            </span>
          </button>
        </div>
        <p className="text-xs text-ink-600 mt-3 leading-relaxed">
          {language === "german"
            ? "Aus: Unten in der Seitenleiste stehen weder dein Name noch deine E-Mail, nur dein Bild."
            : "Off: the bottom of the sidebar shows neither your name nor your email, only your picture."}
        </p>
      </div>
      </section>
    </>
  );
}
