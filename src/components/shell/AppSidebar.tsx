"use client";
// AppSidebar: one sidebar body in two shells — the desktop aside and the mobile menu overlay (semester line, nav, credits, quota meter, identity strip).
// Its nav lists destinations only; Einstellungen and „Fokusmodus“
// open the account block below it. On md+ the aside collapses to its icons; in the Fokusmodus it is gone and a quiet button in the corner
// leads back (useAppShell › shellModes). The phone menu leaves out what the bottom tab bar holds while that bar shows (MT-1).

import type { Dispatch, ReactElement, SetStateAction } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { EASE_OUT, EASE_IN_OUT } from "@/lib/ui/motion";
import {
  BookOpenIcon,
  CalendarDaysIcon,
  ArrowRightOnRectangleIcon,
  CloudArrowUpIcon,
  Cog8ToothIcon,
  ChartBarIcon,
  BuildingLibraryIcon,
  PresentationChartBarIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  ArrowsPointingOutIcon,
  ArrowsPointingInIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import { signOut } from "next-auth/react";
import { CreditsCard } from "@/components/billing/CreditsCard";
import { AboQuotaMeter } from "@/components/llm/AboQuotaMeter";
import { AboQuotaDetails } from "@/components/llm/AboQuotaDetails";
import type { UseAboQuotaResult } from "@/hooks/useAboQuota";
import type { UseAppShellResult } from "@/hooks/useAppShell";

/** md+ with the sidebar collapsed (`side-collapsed:`, src/app/globals.css): a row keeps only its icon, centred; FULL parts go. */
const ROW = "md:side-collapsed:justify-center md:side-collapsed:px-0";
const FULL = "md:side-collapsed:hidden";

export interface AppSidebarProps {
  activeTab: string;
  setActiveTab: Dispatch<SetStateAction<string>>;
  setShowMobileMenu: Dispatch<SetStateAction<boolean>>;
  currentSemester: number;
  language: string;
  uniPortalGranted: boolean;
  setShowSettingsModal: Dispatch<SetStateAction<boolean>>;
  isFree: boolean;
  tokenBalance: number;
  setPendingWork: Dispatch<SetStateAction<string | null>>;
  setShowCreditsModal: Dispatch<SetStateAction<{ isOpen: boolean; mode: "out" | "buy" }>>;
  avatarFailed: boolean;
  userImage: string | null | undefined;
  userName: string | null | undefined;
  /** Settings › Darstellung „Namen in der Seitenleiste zeigen“ (AppConfig.showName): off, the identity strip names no one — no
   *  name, no e-mail, an avatar without a label. Absent: shown. */
  showName?: boolean;
  setAvatarFailed: Dispatch<SetStateAction<boolean>>;
  userEmail: string | null | undefined;
  showMobileMenu: boolean;
  /** The sidebar collapsed to its icons and the „Fokusmodus“, with their toggles (`src/hooks/useAppShell.ts › shellModes`). */
  shellModes: UseAppShellResult["shellModes"];
  /** Either hides the phone's bottom tab bar (`MobileBars.tsx › BottomTabBar`); absent: the bar shows. */
  keyboardOpen?: boolean;
  splitScreen?: boolean;
  /** The owner's Gemini-Abo quota (`src/hooks/useAboQuota.ts`): the meter above the identity strip and its details.
   *  null or absent for everyone else: no meter. */
  aboQuota?: UseAboQuotaResult["aboQuota"];
}

export function AppSidebar({
  activeTab, setActiveTab, setShowMobileMenu, currentSemester, language, uniPortalGranted,
  setShowSettingsModal, isFree, tokenBalance, setPendingWork, setShowCreditsModal, avatarFailed, userImage, userName,
  setAvatarFailed, userEmail, showMobileMenu, shellModes, keyboardOpen, splitScreen, showName = true, aboQuota,
}: AppSidebarProps) {
  const { sidebarCollapsed, toggleSidebar, focusMode, toggleFocusMode } = shellModes;
  const de = language === "german";
  // A collapsed row shows no text, so it names itself in a tooltip (never a native title: Tooltip.tsx).
  const tip = (label: string, row: ReactElement) => (sidebarCollapsed ? <Tip label={label}>{row}</Tip> : row);
  const focusLabel = de ? "Fokusmodus" : "Focus mode";
  // MT-1 — mirrors `MobileBars.tsx › BottomTabBar` `hidden`: while the bar shows, the phone menu leaves out the five rows it
  // holds (Dashboard … Uni-Portal) and keeps what the bar lacks (Module, Einstellungen, Fokusmodus, the account).
  // When the bar hides (keyboard up, split screen) they come back. The desktop aside is display:none below md anyway.
  const inBar = keyboardOpen || splitScreen ? "" : " max-md:hidden";
  return (
    <>
      {/* Sidebar (desktop) + mobile menu overlay (MO-2/MT-3/MT-15) — one body,
          two shells. The desktop aside stays statically mounted; on phones the
          menu mounts conditionally inside AnimatePresence as a fixed overlay
          OVER the main content (which stays mounted, preserving its scroll
          position) and follows the system's enter/exit law. Its top padding
          mirrors the top bar's real height formula instead of the old
          hardcoded 61px. */}
      {(() => {
        const dashActive = activeTab === "dashboard";
        const libActive = activeTab === "library";
        const sidebarBody = (
          <>
        <div className="hidden md:flex items-center gap-1 md:side-collapsed:justify-center">
        {/* [owner, 2026-11-01] No name and no mark up here: the app keeps quiet about itself, the semester is the one line left. */}
        <p className={`flex-1 min-w-0 px-3 truncate text-[11px] font-semibold uppercase tracking-[0.13em] text-ink-400 ${FULL}`}>
          Semester {currentSemester}
        </p>
        <Tip label={sidebarCollapsed ? (de ? "Seitenleiste ausklappen" : "Expand sidebar") : (de ? "Seitenleiste einklappen" : "Collapse sidebar")}>
          <button type="button" onClick={toggleSidebar} aria-expanded={!sidebarCollapsed}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-[10px] text-ink-400 hover:text-ink-900 hover:bg-paper-2 transition-colors cursor-pointer">
            {sidebarCollapsed ? <ChevronDoubleRightIcon className="w-4 h-4" strokeWidth={1.8} /> : <ChevronDoubleLeftIcon className="w-4 h-4" strokeWidth={1.8} />}
          </button>
        </Tip>
        </div>

        <nav className="flex flex-col gap-0.5 md:mt-7.5">
          {tip("Dashboard", <button onClick={() => { setActiveTab("dashboard"); setShowMobileMenu(false); }} aria-current={dashActive ? "page" : undefined} className={`flex items-center gap-3 h-[38px] px-3 cursor-pointer press-row ${ROW} ${dashActive ? 'nav-item-active' : 'nav-item-idle'}${inBar}`}>
            <CalendarDaysIcon className={`w-[18px] h-[18px] shrink-0 ${dashActive ? 'text-ink-900' : 'text-ink-400'}`} strokeWidth={1.6} />
            <span className={`text-sm whitespace-nowrap ${FULL} ${dashActive ? 'font-semibold' : 'font-medium'}`}>Dashboard</span>
          </button>)}
          {tip(de ? 'Material hochladen' : 'Upload material', <button onClick={() => { setActiveTab("upload"); setShowMobileMenu(false); }} aria-current={activeTab === 'upload' ? "page" : undefined} className={`flex items-center gap-3 h-[38px] px-3 cursor-pointer press-row ${ROW} ${activeTab === 'upload' ? 'nav-item-active' : 'nav-item-idle'}${inBar}`}>
            <CloudArrowUpIcon className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'upload' ? 'text-ink-900' : 'text-ink-400'}`} strokeWidth={1.6} />
            <span className={`text-sm whitespace-nowrap ${FULL} ${activeTab === 'upload' ? 'font-semibold' : 'font-medium'}`}>{language === 'german' ? 'Material hochladen' : 'Upload material'}</span>
          </button>)}
          {tip(de ? 'Bibliothek' : 'Library', <button onClick={() => { setActiveTab("library"); setShowMobileMenu(false); }} aria-current={libActive ? "page" : undefined} className={`flex items-center gap-3 h-[38px] px-3 cursor-pointer press-row ${ROW} ${libActive ? 'nav-item-active' : 'nav-item-idle'}${inBar}`}>
            <BookOpenIcon className={`w-[18px] h-[18px] shrink-0 ${libActive ? 'text-ink-900' : 'text-ink-400'}`} strokeWidth={1.6} />
            <span className={`text-sm whitespace-nowrap ${FULL} ${libActive ? 'font-semibold' : 'font-medium'}`}>{language === 'german' ? 'Bibliothek' : 'Library'}</span>
          </button>)}
          {/* [owner, 2026-11-30] the Referat section (docs/concepts-project.md): on a phone it lives in this menu only — the tab bar stays at its five */}
          {tip(de ? 'Referat' : 'Project', <button onClick={() => { setActiveTab("referat"); setShowMobileMenu(false); }} aria-current={activeTab === 'referat' ? "page" : undefined} className={`flex items-center gap-3 h-[38px] px-3 cursor-pointer press-row ${ROW} ${activeTab === 'referat' ? 'nav-item-active' : 'nav-item-idle'}`}>
            <PresentationChartBarIcon className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'referat' ? 'text-ink-900' : 'text-ink-400'}`} strokeWidth={1.6} />
            <span className={`text-sm whitespace-nowrap ${FULL} ${activeTab === 'referat' ? 'font-semibold' : 'font-medium'}`}>{language === 'german' ? 'Referat' : 'Project'}</span>
          </button>)}
          {tip(de ? 'Statistik' : 'Statistics', <button onClick={() => { setActiveTab("stats"); setShowMobileMenu(false); }} aria-current={activeTab === 'stats' ? "page" : undefined} className={`flex items-center gap-3 h-[38px] px-3 cursor-pointer press-row ${ROW} ${activeTab === 'stats' ? 'nav-item-active' : 'nav-item-idle'}${inBar}`}>
            <ChartBarIcon className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'stats' ? 'text-ink-900' : 'text-ink-400'}`} strokeWidth={1.6} />
            <span className={`text-sm whitespace-nowrap ${FULL} ${activeTab === 'stats' ? 'font-semibold' : 'font-medium'}`}>{language === 'german' ? 'Statistik' : 'Statistics'}</span>
          </button>)}
          {uniPortalGranted && tip("Uni-Portal", (
            <button onClick={() => { setActiveTab("uni"); setShowMobileMenu(false); }} aria-current={activeTab === 'uni' ? "page" : undefined} className={`flex items-center gap-3 h-[38px] px-3 cursor-pointer press-row ${ROW} ${activeTab === 'uni' ? 'nav-item-active' : 'nav-item-idle'}${inBar}`}>
              <BuildingLibraryIcon className={`w-[18px] h-[18px] shrink-0 ${activeTab === 'uni' ? 'text-ink-900' : 'text-ink-400'}`} strokeWidth={1.6} />
              <span className={`text-sm whitespace-nowrap ${FULL} ${activeTab === 'uni' ? 'font-semibold' : 'font-medium'}`}>Uni-Portal</span>
            </button>
          ))}
        </nav>

        <div className="mt-auto flex flex-col pt-8">
          {/* IA-12 — the notifications control moved out of the nav list (it was the
              only "nav item" that didn't navigate) and into Settings, where its scope
              line already promises to cover the app's preferences. */}

          {/* Einstellungen and „Fokusmodus“ — a modal and a mode, not destinations — open the account block. */}
          <div className="flex flex-col gap-0.5">
            {tip(de ? 'Einstellungen' : 'Settings', <button onClick={() => { setShowSettingsModal(true); }} className={`flex items-center gap-3 h-[38px] px-3 cursor-pointer press-row nav-item-idle ${ROW}`}>
              <Cog8ToothIcon className="w-[18px] h-[18px] shrink-0 text-ink-400" strokeWidth={1.6} />
              <span className={`text-sm font-medium whitespace-nowrap ${FULL}`}>{language === 'german' ? 'Einstellungen' : 'Settings'}</span>
            </button>)}
            {/* [owner, 2026-10-24] Only the content, the page in full screen where the browser allows it (useAppShell › shellModes). */}
            {tip(focusLabel, <button type="button" onClick={() => { toggleFocusMode(); setShowMobileMenu(false); }} className={`flex items-center gap-3 h-[38px] px-3 cursor-pointer press-row nav-item-idle ${ROW}`}>
              <ArrowsPointingOutIcon className="w-[18px] h-[18px] shrink-0 text-ink-400" strokeWidth={1.6} />
              <span className={`text-sm font-medium whitespace-nowrap ${FULL}`}>{focusLabel}</span>
            </button>)}
          </div>

          {/* Credits card — three states per design 8c: healthy / running low / out.
              NOT SHOWN for a free account (plan `personal`): its balance is
              metered but never deducted, its out-of-credits checks always
              pass and it has no top-up button, so the card was a permanent
              number that answers no question and offers no action. The VIP
              pill in the identity strip below still explains the state. */}
          <div className={FULL}>
            <CreditsCard isFree={isFree} tokenBalance={tokenBalance} language={language} setPendingWork={setPendingWork} setShowCreditsModal={setShowCreditsModal} />
          </div>

          {/* [owner, 2026-11-26] His 5-hour and weekly Abo quota over all logins, always above the avatar; a press opens the details below. */}
          {aboQuota && <AboQuotaMeter aboQuota={aboQuota} language={language} sidebarCollapsed={sidebarCollapsed} />}

          {/* User identity strip (Google account); collapsed, the avatar alone. With showName off (Settings › Darstellung) it
              names no one: no name, no e-mail, an avatar without a label. */}
          <div className={`mt-4 pt-3.5 px-2 border-t border-(--hairline) flex items-center gap-2.5 ${ROW}`}>
            {userImage && !avatarFailed ? (
              // eslint-disable-next-line @next/next/no-img-element -- external Google avatar; next/image would need remote-domain config + fixed dimensions
              <img
                src={userImage}
                alt={showName ? (userName || "avatar") : ""}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-(--accent-wash) flex items-center justify-center shrink-0">
                {showName ? (
                  <span className="text-(--accent-text-strong) text-[11px] font-bold leading-none tracking-[0.02em]">
                    {userName?.[0]?.toUpperCase() ?? userEmail?.[0]?.toUpperCase() ?? "?"}
                  </span>
                ) : (
                  <UserIcon className="w-4 h-4 text-(--accent-text-strong)" strokeWidth={1.8} aria-hidden="true" />
                )}
              </div>
            )}
            <div className={`min-w-0 flex-1 ${FULL}`}>
              <div className="flex items-center gap-1.5 min-w-0">
                {showName && <p className="text-[13px] font-semibold text-ink-900 truncate leading-tight">{userName || userEmail || "User"}</p>}
                {/* Free account (plan `personal`). Sits on the name line rather
                    than replacing the email, so the identity strip still
                    answers "who am I signed in as" first. */}
                {isFree && (
                  <Tip label={language === "german" ? "VIP — die App ist für dich kostenlos. Deine KI-Nutzung wird mitgeschrieben, aber nie abgerechnet." : "VIP — the app is free for you. Your AI usage is recorded but never charged."}>
                    <span
                      className="shrink-0 inline-flex items-center h-[17px] px-1.5 rounded-full bg-(--accent-wash) border border-(--accent-border-soft) text-(--accent-text-strong) text-[9.5px] tracking-[0.08em] cursor-default"
                      style={{ fontWeight: 700 }}
                    >
                      VIP
                    </span>
                  </Tip>
                )}
              </div>
              {showName && userName && userEmail && (
                <p className="text-[11px] text-ink-400 truncate leading-snug">{userEmail}</p>
              )}
            </div>
            <Tip label={language === "german" ? "Abmelden" : "Sign out"}>
              <button
                onClick={() => signOut({ callbackUrl: "/login" })}
                className={`w-9 h-9 -m-1 flex items-center justify-center rounded-[10px] text-ink-400 hover:text-(--grade-fail-accent) hover:bg-(--grade-fail-wash) transition-colors cursor-pointer shrink-0 ${FULL}`}
              >
                <ArrowRightOnRectangleIcon className="w-[15px] h-[15px]" strokeWidth={1.6} />
              </button>
            </Tip>
          </div>
        </div>
          </>
        );
        return (
          <>
            {/* Desktop sidebar — statically mounted, keeps the one-time mount slide */}
            <motion.aside
              initial={{ x: -24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ duration: 0.32, ease: EASE_OUT }}
              className="app-shell-sidebar hidden md:flex md:w-[264px] md:side-collapsed:w-[72px] zen:hidden sidebar-gradient border-r border-(--hairline) flex-col px-4.5 md:side-collapsed:px-3.5 pt-[max(26px,calc(env(safe-area-inset-top)+18px))] pb-[max(1.25rem,env(safe-area-inset-bottom))] md:sticky md:top-0 md:h-[100dvh] z-40 overflow-y-auto custom-scrollbar"
            >
              {sidebarBody}
            </motion.aside>

            {/* Mobile menu — a true overlay: enter 240ms EASE_OUT, exit 200ms
                EASE_IN_OUT (motion.ts law). Main stays mounted underneath, so
                its scroll position survives open/close. */}
            <AnimatePresence>
              {showMobileMenu && (
                <motion.aside
                  key="mobile-menu"
                  initial={{ y: -8, opacity: 0 }}
                  animate={{ y: 0, opacity: 1, transition: { duration: 0.24, ease: EASE_OUT } }}
                  exit={{ y: -8, opacity: 0, transition: { duration: 0.2, ease: EASE_IN_OUT } }}
                  className="md:hidden zen:hidden fixed inset-x-0 bottom-0 top-[calc(max(0.75rem,var(--safe-top))_+_3.25rem_+_1px)] z-40 flex flex-col sidebar-gradient px-4.5 pt-6.5 pb-[calc(4.5rem_+_env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain custom-scrollbar"
                >
                  {sidebarBody}
                </motion.aside>
              )}
            </AnimatePresence>

            {/* The quota meter's details: once, outside both shells, beside the meter that shows */}
            {aboQuota?.detailsOpen && <AboQuotaDetails aboQuota={aboQuota} language={language} showName={showName} />}

            {/* Fokusmodus: the one way back besides Esc, quiet in the corner until he reaches for it */}
            {focusMode && (
              <Tip label={de ? "Fokusmodus beenden" : "Leave focus mode"}>
                <button type="button" onClick={toggleFocusMode}
                  className="print:hidden fixed z-50 top-[max(0.75rem,var(--safe-top))] right-[max(0.75rem,env(safe-area-inset-right))] w-10 h-10 flex items-center justify-center rounded-full text-ink-400 opacity-60 hover:opacity-100 focus-visible:opacity-100 hover:text-ink-900 hover:bg-paper-2 transition cursor-pointer">
                  <ArrowsPointingInIcon className="w-5 h-5" strokeWidth={1.6} />
                </button>
              </Tip>
            )}
          </>
        );
      })()}
    </>
  );
}
