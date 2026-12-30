"use client";
// MobileTopBar, BottomTabBar: the phone shell — the fixed top bar (the menu toggle alone) with its in-flow spacer, and the bottom tab bar.
// The Fokusmodus hides all three (`zen:`, src/hooks/useAppShell.ts › shellModes); a Runde on screen hides the top bar and its
// spacer (globals.css §13 `.app-topbar-room`): „Pause“ leads back to where the menu is.

import type { Dispatch, SetStateAction } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { springTactile } from "@/lib/ui/motion";
import {
  BookOpenIcon,
  CalendarDaysIcon,
  XMarkIcon,
  Bars3Icon,
  CloudArrowUpIcon,
  ChartBarIcon,
  BuildingLibraryIcon,
} from "@heroicons/react/24/outline";

export interface MobileTopBarProps {
  setShowMobileMenu: Dispatch<SetStateAction<boolean>>;
  showMobileMenu: boolean;
  language: string;
}

export function MobileTopBar({ setShowMobileMenu, showMobileMenu, language }: MobileTopBarProps) {
  return (
    <>
      {/* Mobile Top Bar */}
      {/* Opaque, same iOS fixed+backdrop-filter reason as the bottom nav below. */}
      {/* [owner, 2026-11-01] No name and no mark: the bar holds the menu alone (home is the tab bar's first tab, or the menu's first row). */}
      <div className="app-topbar md:hidden zen:hidden flex items-center justify-end px-5 pb-3 pt-[max(0.75rem,var(--safe-top))] border-b border-(--hairline) bg-(--paper-0) fixed top-0 left-0 right-0 z-50">
        <button
          onClick={() => setShowMobileMenu(!showMobileMenu)}
          aria-expanded={showMobileMenu}
          aria-label={language === "german" ? (showMobileMenu ? "Menü schließen" : "Menü öffnen") : (showMobileMenu ? "Close menu" : "Open menu")}
          className="p-2 -mr-2 text-ink-600 hover:text-ink-900 cursor-pointer"
        >
          {/* MO-2 — the Bars3/XMark swap cross-fades on springTactile instead of flipping raw */}
          <AnimatePresence mode="wait" initial={false}>
            {showMobileMenu ? (
              <motion.span
                key="menu-close"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.1 } }}
                transition={springTactile}
                className="flex"
              >
                <XMarkIcon className="w-6 h-6" />
              </motion.span>
            ) : (
              <motion.span
                key="menu-open"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.1 } }}
                transition={springTactile}
                className="flex"
              >
                <Bars3Icon className="w-6 h-6" />
              </motion.span>
            )}
          </AnimatePresence>
        </button>
      </div>

      {/* Spacer for fixed Mobile Top Bar — LS-4: mirrors the bar's real box
          exactly (same paddings + border, inner h-10 = the 40px menu-button
          row) so in-flow content clears the bar instead of tucking 13px under it. */}
      <div className="app-topbar-room md:hidden zen:hidden px-5 pb-3 pt-[max(0.75rem,var(--safe-top))] border-b border-transparent opacity-0 pointer-events-none">
        <div className="h-10"></div>
      </div>
    </>
  );
}

export interface BottomTabBarProps {
  keyboardOpen: boolean;
  splitScreen: boolean;
  language: string;
  uniPortalGranted: boolean;
  setActiveTab: Dispatch<SetStateAction<string>>;
  setShowMobileMenu: Dispatch<SetStateAction<boolean>>;
  activeTab: string;
}

export function BottomTabBar({ keyboardOpen, splitScreen, language, uniPortalGranted, setActiveTab, setShowMobileMenu, activeTab }: BottomTabBarProps) {
  return (
    <>
      {/* MT-1 — bottom tab bar: the main destinations in thumb reach on phones.
          While it shows, the hamburger menu holds only what it lacks (Module,
          Einstellungen, Fokusmodus, the account strip; AppSidebar.tsx ›
          inBar); notifications live in Settings (IA-12). Active state is
          paper+ink — no accent (CC-5). Hidden in split screen and while the
          keyboard is up: the menu then lists these destinations again. */}
      {/* Opaque on purpose — NOT backdrop-blur. iOS Safari cannot keep a
          position:fixed box that paints a backdrop-filter on the viewport-pinned
          compositing path: it re-samples the backdrop from the scrolled layer, so
          mid-scroll the bar travels with the page and only snaps back when
          scrolling settles (the reported "icons move weird when scrolling").
          --paper-0 is byte-identical to --background in every theme, so dropping
          the /92 tint changes no pixel — it only stops content ghosting through. */}
      <nav
        hidden={keyboardOpen || splitScreen}
        className="app-tabbar md:hidden zen:hidden fixed bottom-0 inset-x-0 z-50 bg-(--paper-0) border-t border-(--hairline) pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-stretch">
          {([
            { tab: "dashboard", icon: CalendarDaysIcon, label: "Dashboard", show: true },
            { tab: "upload", icon: CloudArrowUpIcon, label: language === "german" ? "Hochladen" : "Upload", show: true },
            { tab: "library", icon: BookOpenIcon, label: language === "german" ? "Bibliothek" : "Library", show: true },
            { tab: "stats", icon: ChartBarIcon, label: language === "german" ? "Statistik" : "Stats", show: true },
            { tab: "uni", icon: BuildingLibraryIcon, label: "Uni", show: uniPortalGranted },
          ] as const).filter((e) => e.show).map(({ tab, icon: Icon, label }) => (
            <button
              key={tab}
              onClick={() => { setActiveTab(tab); setShowMobileMenu(false); }}
              aria-current={activeTab === tab ? "page" : undefined}
              className={`flex-1 flex flex-col items-center justify-center gap-1 pt-2.5 pb-2 cursor-pointer press-row ${activeTab === tab ? "text-ink-900" : "text-ink-400"}`}
            >
              <Icon className="w-[22px] h-[22px]" strokeWidth={activeTab === tab ? 1.9 : 1.6} />
              <span className={`text-[10px] leading-none ${activeTab === tab ? "font-semibold" : "font-medium"}`}>{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
