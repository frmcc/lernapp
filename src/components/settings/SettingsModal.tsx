"use client";
// SettingsModal: the settings sheet — pinned header (close), the tab bar and the scrolling body the panels render into.

import type { ReactNode } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import ModalDialog from "@/components/ui/ModalDialog";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";

export interface SettingsModalProps {
  language: string;
  closeSettingsModal: UseSemesterSettingsResult["closeSettingsModal"];
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  setSettingsTab: UseSemesterSettingsResult["setSettingsTab"];
  settingsBodyRef: UseSemesterSettingsResult["settingsBodyRef"];
  /** The „KI“ tab: the owner's (ADMIN_EMAILS); nobody else has anything to set there. */
  aiTab: boolean;
  children: ReactNode;
}

export function SettingsModal({
  language, closeSettingsModal, settingsTab, setSettingsTab, settingsBodyRef, aiTab, children,
}: SettingsModalProps) {
  return (
    // One fixed height on sm+ (a preferences window, not a content-sized card):
    // sized to its panel, the sheet shrank and re-centred when a short tab
    // opened, and the tab bar slid out from under the cursor mid-click.
    <ModalDialog
      labelledBy="settings-modal-title"
      className="card-glass w-full flex flex-col overflow-hidden border border-(--line-soft) max-sm:!rounded-none max-sm:h-full sm:max-w-[560px] sm:h-[min(85dvh,760px)]"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Pinned header — the body scrolls beneath it, so Close is always in
          reach on the full-height mobile sheet. Safe-area top inset on mobile. */}
      <div className="shrink-0 flex justify-between items-start gap-3 px-5 sm:px-8 pt-[max(1.25rem,var(--safe-top))] sm:pt-8 short:!pt-4 pb-3 sm:pb-4 short:!pb-2">
        <div>
          <h3 id="settings-modal-title" className="font-display text-xl text-ink-900 tracking-[-0.015em]" style={{ fontWeight: 480 }}>
            {language === "german" ? "Einstellungen" : "Settings"}
          </h3>
          {/* Subtitle is nice-to-have; hidden on short (landscape-phone) screens
              so the header doesn't dominate the centered card. */}
          <p className="text-[13px] text-ink-600 mt-1.5 short:hidden">
            {language === "german" ? "Semester, Module, Sprache, Darstellung und KI." : "Semester, modules, language, appearance and AI."}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Tip label={language === "german" ? "Schließen — Esc" : "Close — Esc"}>
            <button
              onClick={closeSettingsModal}
              className="btn-ghost-icon w-8 h-8 flex items-center justify-center cursor-pointer shrink-0"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          </Tip>
        </div>
      </div>

      {/* Pinned tab bar — quiet pages instead of one long scroll. */}
      <div className="shrink-0 px-5 sm:px-8 pb-4 short:!pb-3 border-b border-(--hairline-card) overflow-x-auto">
        <div className="segmented" role="tablist" aria-label={language === "german" ? "Einstellungs-Bereiche" : "Settings sections"}>
          {([
            ["study", language === "german" ? "Studium" : "Study"],
            ["appearance", language === "german" ? "Darstellung" : "Appearance"],
            ["ai", language === "german" ? "KI" : "AI"],
            ["advanced", language === "german" ? "Erweitert" : "Advanced"],
          ] as const).filter(([id]) => id !== "ai" || aiTab).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={settingsTab === id}
              data-active={settingsTab === id}
              onClick={() => {
                setSettingsTab(id);
                // Each tab starts at its own top — carried-over scroll reads as a glitch.
                settingsBodyRef.current?.scrollTo({ top: 0, behavior: "instant" });
              }}
              className="segmented-item whitespace-nowrap"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable body — one tab panel visible at a time; the hidden ones
          stay MOUNTED so toggles/fetch effects keep their state. The visible
          one rises in (.tab-panel-in: a CSS animation restarts when
          display:none lifts, so no remount is needed). */}
      <div ref={settingsBodyRef} className="flex-1 overflow-y-auto overscroll-contain custom-scrollbar px-5 sm:px-8 py-6 sm:py-7 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </ModalDialog>
  );
}
