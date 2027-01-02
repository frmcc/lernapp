"use client";
// AdvancedSettings: the Advanced tab of Settings — the switches for chemistry and Merkbilder. Models: AiSettings.tsx.

import type { ComponentType, SVGProps } from "react";
import { BeakerIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";
import type { UseAnswerToolsResult } from "@/hooks/useAnswerTools";
import type { UseConceptImageSwitchResult } from "@/hooks/useConceptImageSwitch";

export interface AdvancedSettingsProps {
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  language: string;
  chemEnabled: UseAnswerToolsResult["chemEnabled"];
  toggleChemMode: UseAnswerToolsResult["toggleChemMode"];
  chemBusy: UseAnswerToolsResult["chemBusy"];
  /** „Merkbilder“ on or off; null hides the block (an account that never has them). */
  conceptImages: UseConceptImageSwitchResult["conceptImages"];
  conceptImagesBusy: UseConceptImageSwitchResult["conceptImagesBusy"];
  toggleConceptImages: UseConceptImageSwitchResult["toggleConceptImages"];
}

/** One switch of this tab, on one line: its name, „?“ with what it does, the switch. */
function SwitchBlock({ title, Icon, on, busy, onToggle, label, hint, language }: {
  title: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  on: boolean;
  busy: boolean;
  onToggle: () => void;
  /** The switch's accessible name. */
  label: string;
  hint: string;
  language: string;
}) {
  return (
    <div className="pt-5 border-t border-(--hairline-card)">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="w-[18px] h-[18px] mr-1 shrink-0 text-ink-400" strokeWidth={1.6} />
          <h5 className="font-sans text-sm text-ink-900 font-medium">{title}</h5>
          <HelpTip about={title} language={language}>{hint}</HelpTip>
        </div>
        <button
          onClick={onToggle}
          role="switch"
          aria-checked={on}
          aria-busy={busy}
          disabled={busy}
          aria-label={label}
          className="shrink-0 cursor-pointer disabled:cursor-wait p-2 -m-2 rounded-full"
        >
          <span className={`w-9 h-[22px] rounded-full relative inline-block transition-colors ${on ? "bg-ink-900" : "bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"}`}>
            <span className={`absolute top-1/2 left-[3px] -translate-y-1/2 w-4 h-4 rounded-full ${on ? "bg-paper-1" : "bg-(--switch-knob)"} shadow-[0_1px_2px_var(--overlay)] transition-transform ${busy ? "animate-pulse" : ""} ${on ? "translate-x-[calc(1.25rem-6px)]" : ""}`}></span>
          </span>
        </button>
      </div>
    </div>
  );
}

export function AdvancedSettings({
  settingsTab, language, chemEnabled, toggleChemMode, chemBusy, conceptImages, conceptImagesBusy, toggleConceptImages,
}: AdvancedSettingsProps) {
  const de = language === "german";
  return (
    <>
      {/* The first child drops its divider — the tab bar already separates. */}
      <section role="tabpanel" className={settingsTab === "advanced" ? "tab-panel-in" : "hidden"}>
        <div className="space-y-5 [&>div:first-child]:!border-t-0 [&>div:first-child]:!pt-0">
          {/* Memory images (AppConfig.conceptImages, docs/concepts-merkbild.md). */}
          {conceptImages !== null && (
            <SwitchBlock
              title={de ? "Merkbilder" : "Memory images"} Icon={PhotoIcon}
              on={conceptImages} busy={conceptImagesBusy} onToggle={toggleConceptImages}
              language={language}
              label={de ? "Merkbilder umschalten" : "Toggle memory images"}
              hint={de
                ? "Zu jedem wichtigen Konzept eine kleine Zeichnung, die beim Merken hilft: nach deiner Antwort und in der Bibliothek. Gezeichnet wird nur über dein Abo (Google oder ChatGPT), das kostet etwas von seinem Kontingent, bei ChatGPT deutlich mehr als ein Text. Aus: Es entstehen keine neuen, und die vorhandenen sind ausgeblendet, bis du sie wieder einschaltest."
                : "A small drawing for every key concept that helps you remember it: after your answer and in the library. They are drawn on your subscription only (Google or ChatGPT) and use some of its quota, on ChatGPT clearly more than a text does. Off: no new ones are made, and the existing ones are hidden until you switch them back on."}
            />
          )}

          {/* Chemistry mode — the one AI-adjacent setting EVERY user may flip. Explicit choice wins over admin grants
              in both directions (AppConfig.chemMode). */}
          <SwitchBlock
            title={de ? "Chemie-Modus" : "Chemistry mode"} Icon={BeakerIcon}
            on={chemEnabled} busy={chemBusy} onToggle={toggleChemMode}
            language={language}
            label={de ? "Chemie-Modus umschalten" : "Toggle chemistry mode"}
            hint={de
              ? "Chemie-Eingabehilfe (h2so4 → H₂SO₄, -> → →), die Chemie-Zeile der Symbolleiste und Chemie-Darstellung und -Bewertung in deinen Antworten."
              : "Chemistry typing assist (h2so4 → H₂SO₄, -> → →), the symbol bar's chemistry row, and chemistry rendering and grading in your answers."}
          />
        </div>
      </section>
    </>
  );
}
