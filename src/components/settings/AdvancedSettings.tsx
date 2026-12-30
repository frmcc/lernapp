"use client";
// AdvancedSettings: the Advanced tab of Settings — the chemistry switch. Models: AiSettings.tsx.

import { BeakerIcon } from "@heroicons/react/24/outline";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";
import type { UseAnswerToolsResult } from "@/hooks/useAnswerTools";

export interface AdvancedSettingsProps {
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  language: string;
  chemEnabled: UseAnswerToolsResult["chemEnabled"];
  toggleChemMode: UseAnswerToolsResult["toggleChemMode"];
  chemBusy: UseAnswerToolsResult["chemBusy"];
}

export function AdvancedSettings({ settingsTab, language, chemEnabled, toggleChemMode, chemBusy }: AdvancedSettingsProps) {
  return (
    <>
      {/* The first child drops its divider — the tab bar already separates. */}
      <section role="tabpanel" className={settingsTab === "advanced" ? "tab-panel-in" : "hidden"}>
              <div className="space-y-7 [&>div:first-child]:!border-t-0 [&>div:first-child]:!pt-0">

      {/* Chemistry mode — the one AI-adjacent setting EVERY user may
          flip. Explicit choice wins over admin grants in both
          directions (AppConfig.chemMode). */}
      <div className="pt-6 border-t border-(--hairline-card)">
        <h5 className="caps-label mb-3">{language === "german" ? "Chemie-Modus" : "Chemistry mode"}</h5>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BeakerIcon className="w-[18px] h-[18px] shrink-0 text-ink-400" strokeWidth={1.6} />
            <span className="text-sm text-ink-900 font-medium">
              {chemEnabled
                ? language === "german" ? "Chemie-Modus an" : "Chemistry mode on"
                : language === "german" ? "Chemie-Modus aus" : "Chemistry mode off"}
            </span>
          </div>
          <button
            onClick={toggleChemMode}
            role="switch"
            aria-checked={chemEnabled}
            aria-busy={chemBusy}
            disabled={chemBusy}
            aria-label={language === "german" ? "Chemie-Modus umschalten" : "Toggle chemistry mode"}
            className="shrink-0 cursor-pointer disabled:cursor-wait p-2 -m-2 rounded-full"
          >
            <span className={`w-9 h-[22px] rounded-full relative inline-block transition-colors ${chemEnabled ? "bg-ink-900" : "bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"}`}>
              <span className={`absolute top-1/2 left-[3px] -translate-y-1/2 w-4 h-4 rounded-full ${chemEnabled ? "bg-paper-1" : "bg-(--switch-knob)"} shadow-[0_1px_2px_var(--overlay)] transition-transform ${chemBusy ? "animate-pulse" : ""} ${chemEnabled ? "translate-x-[calc(1.25rem-6px)]" : ""}`}></span>
            </span>
          </button>
        </div>
        <p className="text-xs text-ink-600 mt-3 leading-relaxed">
          {language === "german"
            ? "Chemie-Eingabehilfe (h2so4 → H₂SO₄, -> → →), die Chemie-Zeile der Symbolleiste und Chemie-Darstellung und -Bewertung in deinen Antworten."
            : "Chemistry typing assist (h2so4 → H₂SO₄, -> → →), the symbol bar's chemistry row, and chemistry rendering and grading in your answers."}
        </p>
      </div>

              </div>
      </section>
    </>
  );
}
