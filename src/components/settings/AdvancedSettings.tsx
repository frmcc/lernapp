"use client";
// AdvancedSettings: the Advanced tab of Settings — chemistry and NotebookLM switches, AI models.

import Link from "next/link";
import {
  ChevronRightIcon,
  ChevronDownIcon,
  SpeakerWaveIcon,
  BeakerIcon,
} from "@heroicons/react/24/outline";
import NotebookLmStatus from "@/components/notebooklm/NotebookLmStatus";
import type { AboSelectableModel } from "@/lib/llm/gemini-cli-exact";
import { canonicalModelId, modelLabel } from "@/lib/llm/gemini-models";
import { modelOptionsFor } from "@/components/settings/model-options";
import type { UseNotebookLmResult } from "@/hooks/useNotebookLm";
import type { UseModelPrefsResult } from "@/hooks/useModelPrefs";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";
import type { UseAnswerToolsResult } from "@/hooks/useAnswerTools";

export interface AdvancedSettingsProps {
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  language: string;
  chemEnabled: UseAnswerToolsResult["chemEnabled"];
  toggleChemMode: UseAnswerToolsResult["toggleChemMode"];
  chemBusy: UseAnswerToolsResult["chemBusy"];
  notebookLmGranted: boolean;
  nlmEnabled: UseNotebookLmResult["nlmEnabled"];
  toggleNotebookLmMode: UseNotebookLmResult["toggleNotebookLmMode"];
  nlmBusy: UseNotebookLmResult["nlmBusy"];
  adminSettings: boolean;
  canManageModels: boolean;
  subscriptionModels: boolean;
  /** The Abo's catalogue picks, switched on in /admin (src/lib/llm/gemini-cli-exact.ts). */
  aboModels?: readonly AboSelectableModel[];
  updateAiModel: UseModelPrefsResult["updateAiModel"];
  aiModel: UseModelPrefsResult["aiModel"];
  setShowStepCustomize: UseModelPrefsResult["setShowStepCustomize"];
}

export function AdvancedSettings({
  settingsTab, language, chemEnabled, toggleChemMode, chemBusy, notebookLmGranted, nlmEnabled,
  toggleNotebookLmMode, nlmBusy, adminSettings, canManageModels, subscriptionModels, updateAiModel, aiModel, setShowStepCustomize,
  aboModels = [],
}: AdvancedSettingsProps) {
  return (
    <>
      {/* IA-13/LIVE-9 — the AI model is developer plumbing; it used to hide behind an
          "Erweitert" disclosure and now lives on its own tab instead. The first child
          drops its divider — the tab bar already separates. "Eigene KI anbinden" (the
          /setup guide) left this tab on the owner's call (2026-09-23, too cluttered). */}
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

      {/* NotebookLM — user preference (AppConfig.notebookLmMode). Since
          2026-11-25 (owner: „too many signals to the account“) it rules only
          what NotebookLM does by itself: Konzept-Lernen's Kern videos after an upload
          (src/lib/concepts/concept-notebook-auto.ts). His presses — the
          Uni-Portal's notebooks, the Bibliothek's port, „Kern-Videos
          erstellen“, a card's „Video erstellen“, „nochmal“ — need the grant
          alone, so the copy says they stay. Only offered where the grant
          exists: the preference can only switch it OFF (see access.ts). */}
      {notebookLmGranted && (
      <div className="pt-6 border-t border-(--hairline-card)">
        <h5 className="caps-label mb-3">NotebookLM</h5>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <SpeakerWaveIcon className="w-[18px] h-[18px] shrink-0 text-ink-400" strokeWidth={1.6} />
            <span className="text-sm text-ink-900 font-medium">
              {nlmEnabled
                ? language === "german" ? "Automatisch an" : "Automatic on"
                : language === "german" ? "Automatisch aus" : "Automatic off"}
            </span>
          </div>
          <button
            onClick={toggleNotebookLmMode}
            role="switch"
            aria-checked={nlmEnabled}
            aria-busy={nlmBusy}
            disabled={nlmBusy}
            aria-label={language === "german" ? "Automatisches NotebookLM umschalten" : "Toggle automatic NotebookLM"}
            className="shrink-0 cursor-pointer disabled:cursor-wait p-2 -m-2 rounded-full"
          >
            <span className={`w-9 h-[22px] rounded-full relative inline-block transition-colors ${nlmEnabled ? "bg-ink-900" : "bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"}`}>
              <span className={`absolute top-1/2 left-[3px] -translate-y-1/2 w-4 h-4 rounded-full ${nlmEnabled ? "bg-paper-1" : "bg-(--switch-knob)"} shadow-[0_1px_2px_var(--overlay)] transition-transform ${nlmBusy ? "animate-pulse" : ""} ${nlmEnabled ? "translate-x-[calc(1.25rem-6px)]" : ""}`}></span>
            </span>
          </button>
        </div>
        <p className="text-xs text-ink-600 mt-3 leading-relaxed">
          {language === "german"
            ? "An: Nach jedem Konzept-Upload entsteht je Kern-Konzept ein Notebook mit Erklärvideo — eins nach dem anderen, mit ein paar Minuten Abstand. Aus: nichts davon entsteht von selbst; automatische Videos in der Warteschlange warten, bis du wieder einschaltest. Was du selbst drückst, geht immer: die Notebook-Knöpfe im Uni-Portal, „NotebookLM“ und „Kern-Videos erstellen“ in der Bibliothek, „Video erstellen“ an einem Konzept."
            : "On: after each concept upload, one notebook with an explainer video per Kern concept — one after another, a few minutes apart. Off: none of that happens by itself; queued automatic videos wait until you switch it back on. What you press yourself always works: the notebook buttons in the Uni portal, “NotebookLM” and “Create Kern videos” in the library, “Create video” on a concept."}
        </p>
        {/* Health of the wrapper behind all of it. Shown even when the
            switch is off: the toggle governs whether we USE NotebookLM,
            this governs whether a notebook can be created at all, and
            conflating the two is what hid a month of silence. */}
        <NotebookLmStatus language={language} isAdmin={adminSettings} />
      </div>
      )}

      {/* [owner, 2026-11-19] One place for models and thinking levels: /admin › „Modelle“. The owner gets
          the way there instead of a second set of controls; an account with the own-models grant that
          cannot open /admin keeps its picker below. */}
      {canManageModels && adminSettings && (
      <div className="pt-6 border-t border-(--hairline-card)">
        <h5 className="caps-label mb-3">{language === "german" ? "Modelle" : "Models"}</h5>
        <p className="text-xs text-ink-600 mb-4 leading-relaxed">
          {language === "german"
            ? "Standardmodell, Modell je Rolle und Denkstufen stellst du an einem Ort ein: im Admin-Bereich unter „Modelle“."
            : "Default model, model per role and thinking levels are set in one place: the admin area, under “Modelle”."}
        </p>
        <Link
          href="/admin#modelle"
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-(--line) bg-paper-1 hover:bg-paper-2 text-[13px] font-semibold text-ink-900 transition-colors"
        >
          {language === "german" ? "Modelle im Admin-Bereich" : "Models in the admin area"}
          <ChevronRightIcon className="w-3.5 h-3.5 text-ink-400" strokeWidth={2} />
        </Link>
      </div>
      )}

      {canManageModels && !adminSettings && (
      <div className="pt-6 border-t border-(--hairline-card)">
        <h5 className="caps-label mb-3">{language === "german" ? "Standard-Modell" : "Default model"}</h5>
        <p className="text-xs text-ink-600 mb-4 leading-relaxed">
          {language === "german"
            ? "Gilt für alle KI-Schritte. Einzelne Schritte kannst du im Popup überschreiben."
            : "Used for every AI step. Override individual steps in the popup."}
        </p>
        <div className="segmented">
          {/* canonicalModelId: a profile still holding a retired
              pinned Abo id (3.6 Flash…) dispatches as the floating
              alias, so the picker has to highlight THAT one — an
              unhighlighted control would read as "nothing selected". */}
          {modelOptionsFor(subscriptionModels, [aiModel], aboModels).map(m => (
            <button
              key={m.id}
              onClick={() => updateAiModel(m.id)}
              className="segmented-item whitespace-nowrap"
              data-active={canonicalModelId(aiModel) === m.id}
              aria-pressed={canonicalModelId(aiModel) === m.id}
            >
              {modelLabel(m, language)}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowStepCustomize(true)}
          className="mt-4 inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-(--line) bg-paper-1 hover:bg-paper-2 text-[13px] font-semibold text-ink-900 transition-colors cursor-pointer"
        >
          {language === "german" ? "Pro KI-Schritt anpassen" : "Customise per step"}
          <ChevronDownIcon className="w-3.5 h-3.5 -rotate-90 text-ink-400" strokeWidth={2} />
        </button>
      </div>
      )}

              </div>
      </section>
    </>
  );
}
