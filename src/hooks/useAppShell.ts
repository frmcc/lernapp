"use client";
// shell · useAppShell: active tab and its ref, scroll-to-top, avatar fallback, phone keyboard, split screen, menu, focus-on-arm, shell modes

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// Split screen: two apps share the phone's display, so the window is clearly
// smaller than the screen — shorter when they sit above each other, narrower
// when they sit side by side in landscape. The page cannot ask the OS; the
// window size is all it sees. Measured on the owner's Pixel: split 456 of 924
// CSS px (0.49), full screen 1.0. A 2/3 split is about 0.66, a phone browser
// tab with its toolbars about 0.8 or more — hence the cut at 0.7. A narrow but
// tall window (tablet split view, a narrow desktop window) has the height for
// the bar and keeps it: the width only counts for a landscape-shaped window.
const SPLIT_SCREEN_RATIO = 0.7;
const subscribeWindowSize = (onChange: () => void) => {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
};
const isSplitScreen = () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return h < window.screen.height * SPLIT_SCREEN_RATIO
    || (w > h && w < window.screen.width * SPLIT_SCREEN_RATIO);
};

/* Shell modes ([owner, 2026-10-24]: „die Seitenleiste einklappbar, und ein Vollbild nur für die Karten“), both on <html>:
   - data-sidebar="collapsed": the desktop sidebar keeps only its icons (the `side-collapsed:` variant,
     src/app/globals.css). Remembered on this device under SIDEBAR_KEY and set before first paint by
     src/app/layout.tsx, so a collapsed sidebar never flashes open; React only reads it back.
   - data-focus: the „Fokusmodus“ (`zen:`) hides everything but the content, and the page goes full
     screen where the browser allows it. Esc — the browser's own key in full screen — ends both. */
export const SIDEBAR_KEY = "srsSidebar";
const sidebarListeners = new Set<() => void>();
const subscribeSidebar = (onChange: () => void) => {
  sidebarListeners.add(onChange);
  return () => { sidebarListeners.delete(onChange); };
};
const sidebarCollapsedNow = () => document.documentElement.getAttribute("data-sidebar") === "collapsed";

/** `initialTab`: the tab the server opened from `?tab=` (src/app/page.tsx, `dashboard-tabs.ts › dashboardTabOf`) — the same
 *  value on the server and the client, so no hydration mismatch and no tab flash. */
export function useAppShell({ initialTab = "dashboard" }: { initialTab?: string } = {}) {
  /** EM-16 — a dead/blocked Google avatar URL flips this so the designed initials
   *  tile renders instead of the browser's broken-image glyph. */
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [activeTab, setActiveTab] = useState(initialTab);
  // Mirror of activeTab for reading the CURRENT tab inside async callbacks/timers
  // without capturing a stale value.
  const activeTabRef = useRef(activeTab);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);

  // The return from the Hörsaal (src/lib/ui/dashboard-tabs.ts › hallBackHref): the server opened `initialTab`;
  // the address keeps no ?tab= once read.
  useEffect(() => {
    const loc = typeof window === "undefined" ? undefined : window.location;
    if (!loc || !/[?&]tab=/.test(loc.search) || typeof window.history?.replaceState !== "function") return;
    const url = new URL(loc.href);
    url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  // iOS keeps `position: fixed` anchored to the LAYOUT viewport, so when the
  // on-screen keyboard opens the mobile tab bar floats mid-screen on top of the
  // content instead of sitting at the bottom edge (visible in the owner's
  // screenshots: nav over a task card while typing an answer). Hide it while the
  // keyboard is up — the same visualViewport test TutorPanel already uses
  // (MT-11), including its 150px threshold so ordinary URL-bar collapse during
  // scrolling does not trip it.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const vv = typeof window === "undefined" ? null : window.visualViewport;
    if (!vv) return;
    const apply = () => setKeyboardOpen(window.innerHeight - vv.height > 150);
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return () => {
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
    };
  }, []);

  // In split screen the bottom tab bar would eat a large share of the small
  // window; it hides and the top bar's menu (same destinations) carries navigation.
  // A WebView that shrinks for the on-screen keyboard (the Android wrapper app)
  // trips this too, which only hides the bar while typing — the intent above.
  const splitScreen = useSyncExternalStore(subscribeWindowSize, isSplitScreen, () => false);

  const [showMobileMenu, setShowMobileMenu] = useState(false);

  // The md+ scroller (.app-shell-main): window.scrollTo alone is a no-op
  // there. Every tab change resets it and the window once the old tab has
  // faded out (LIVE-1/PP-2, src/components/shell/DashboardClient.tsx ›
  // "onExitComplete").
  const mainRef = useRef<HTMLElement | null>(null);

  // Shell modes (above SIDEBAR_KEY). The server renders the sidebar open; the attribute already holds the truth.
  const sidebarCollapsed = useSyncExternalStore(subscribeSidebar, sidebarCollapsedNow, () => false);
  const toggleSidebar = useCallback(() => {
    const collapse = !sidebarCollapsedNow();
    if (collapse) document.documentElement.setAttribute("data-sidebar", "collapsed");
    else document.documentElement.removeAttribute("data-sidebar");
    try { localStorage.setItem(SIDEBAR_KEY, collapse ? "collapsed" : "open"); } catch { /* storage blocked: this visit only */ }
    sidebarListeners.forEach((f) => f());
  }, []);
  const [focusMode, setFocusMode] = useState(false);
  const focusModeRef = useRef(false);
  // Full screen only from his own press (the browser's rule), so it is asked here, not in an effect.
  const toggleFocusMode = useCallback(() => {
    const on = !focusModeRef.current;
    focusModeRef.current = on;
    setFocusMode(on);
    if (on) void document.documentElement.requestFullscreen?.().catch(() => { /* not granted (an iPhone): the page alone */ });
    else if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  }, []);
  useEffect(() => {
    const el = document.documentElement;
    if (focusMode) el.setAttribute("data-focus", "");
    else el.removeAttribute("data-focus");
    return () => el.removeAttribute("data-focus");
  }, [focusMode]);
  useEffect(() => {
    // Leaving full screen (Esc, the browser's button) leaves the Fokusmodus with it.
    const onChange = () => {
      if (document.fullscreenElement || !focusModeRef.current) return;
      focusModeRef.current = false;
      setFocusMode(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const shellModes = { sidebarCollapsed, toggleSidebar, focusMode, toggleFocusMode };

  return { avatarFailed, setAvatarFailed, activeTab, setActiveTab, activeTabRef, keyboardOpen, splitScreen, showMobileMenu, setShowMobileMenu, mainRef, shellModes };
}

export type UseAppShellResult = ReturnType<typeof useAppShell>;
