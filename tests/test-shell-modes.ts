// @suite shellmodes
// The shell modes ([owner, 2026-10-24] „die Seitenleiste einklappbar, und ein Vollbild nur für die Karten“): the desktop sidebar
// collapsed to its icons — remembered on the device, set on <html> before first paint — and the „Fokusmodus“, which hides all
// but the cards and asks for full screen (src/hooks/useAppShell.ts › shellModes, src/components/shell/AppSidebar.tsx). The hook
// against a fake <html> and storage, the sidebar's element tree (no nested component called), the CSS variants and where
// they apply as text pins; the phone menu's rows against the bottom tab bar's (MobileBars.tsx › BottomTabBar). No DOM library, no network.
import fs from "node:fs";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppSidebar, type AppSidebarProps } from "../src/components/shell/AppSidebar";
import { BottomTabBar, MobileTopBar } from "../src/components/shell/MobileBars";
import { Tip } from "../src/components/ui/Tooltip";
import { SIDEBAR_KEY, useAppShell, type UseAppShellResult } from "../src/hooks/useAppShell";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const read = (p: string) => fs.readFileSync(p, "utf8");

// ── a fake <html> and storage, enough for the hook's toggles ──
const attrs = new Map<string, string>();
const calls: string[] = [];
let fullscreenElement: object | null = null;
const html = {
  getAttribute: (k: string) => attrs.get(k) ?? null,
  hasAttribute: (k: string) => attrs.has(k),
  setAttribute: (k: string, v: string) => { attrs.set(k, v); },
  removeAttribute: (k: string) => { attrs.delete(k); },
  requestFullscreen: () => { calls.push("requestFullscreen"); return Promise.reject(new Error("not granted")); },
};
const store = new Map<string, string>();
Object.assign(globalThis, {
  document: { documentElement: html, get fullscreenElement() { return fullscreenElement; }, exitFullscreen: () => { calls.push("exitFullscreen"); return Promise.resolve(); } },
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } },
});

function shell(): UseAppShellResult {
  const box: { out?: UseAppShellResult } = {};
  function Harness() { box.out = useAppShell(); return null; }
  renderToStaticMarkup(h(Harness));
  if (!box.out) throw new Error("the hook harness did not render");
  return box.out;
}

console.log("§1 useAppShell › shellModes");
{
  const { shellModes } = shell();
  check("the server renders the sidebar open and the Fokusmodus off", shellModes.sidebarCollapsed === false && shellModes.focusMode === false);
  shellModes.toggleSidebar();
  check("„einklappen“ sets <html data-sidebar=\"collapsed\"> and remembers it on the device", attrs.get("data-sidebar") === "collapsed" && store.get(SIDEBAR_KEY) === "collapsed");
  shellModes.toggleSidebar();
  check("…„ausklappen“ takes it off and remembers „open“", !attrs.has("data-sidebar") && store.get(SIDEBAR_KEY) === "open");
  shellModes.toggleFocusMode();
  check("the Fokusmodus asks for full screen from his press (a refusal, as on an iPhone, is swallowed)", calls.join() === "requestFullscreen");
  fullscreenElement = html;
  shellModes.toggleFocusMode();
  check("…leaving it leaves full screen too", calls.join() === "requestFullscreen,exitFullscreen");
  const layout = read("src/app/layout.tsx"), head = layout.slice(0, layout.indexOf("</head>"));
  check("src/app/layout.tsx sets the collapsed sidebar before first paint, in <head>, from the same key",
    head.includes(`localStorage.getItem("${SIDEBAR_KEY}")==="collapsed"`) && head.includes(`setAttribute("data-sidebar","collapsed")`));
}

// ── the sidebar's element tree: hosts and props, nested components never called ──
type Props = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<Props>;
function elements(node: ReactNode): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) { for (const c of n) walk(c as ReactNode); return; }
    if (!isValidElement<Props>(n)) return;
    out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}
const textOf = (n: ReactNode): string => (typeof n === "string" || typeof n === "number" ? String(n)
  : Array.isArray(n) ? n.map((c) => textOf(c as ReactNode)).join("") : isValidElement<Props>(n) ? textOf(n.props.children) : "");
const noop = () => {};
const modes = (o: Partial<UseAppShellResult["shellModes"]> = {}) => ({ sidebarCollapsed: false, toggleSidebar: noop, focusMode: false, toggleFocusMode: noop, ...o });
const props = (o: Partial<AppSidebarProps> = {}): AppSidebarProps => ({
  activeTab: "dashboard", setActiveTab: noop, setShowMobileMenu: noop, currentSemester: 3, language: "german", uniPortalGranted: true,
  setShowSettingsModal: noop, isFree: true, tokenBalance: 0, setPendingWork: noop, setShowCreditsModal: noop, avatarFailed: false,
  userImage: null, userName: "Ada", setAvatarFailed: noop, userEmail: "ada@example.test", showMobileMenu: false,
  shellModes: modes(), ...o,
});
const tree = (o: Partial<AppSidebarProps> = {}) => elements(AppSidebar(props(o)));
const tips = (els: El[]) => els.filter((e) => e.type === Tip).map((e) => e.props.label as string);
const cls = (e: El) => String(e.props.className ?? "");

console.log("§2 AppSidebar");
{
  const open = tree(), aside = open.find((e) => cls(e).includes("app-shell-sidebar"));
  const toggle = open.find((e) => e.type === "button" && "aria-expanded" in e.props);
  check("open: the toggle beside the semester line says „Seitenleiste einklappen“ (aria-expanded true); no row needs a tooltip",
    toggle?.props["aria-expanded"] === true && eqList(tips(open), ["Seitenleiste einklappen", "VIP — die App ist für dich kostenlos. Deine KI-Nutzung wird mitgeschrieben, aber nie abgerechnet.", "Abmelden"]),
    JSON.stringify(tips(open)));
  check("the desktop aside narrows to 72 px while collapsed and is gone in the Fokusmodus; the phone menu never collapses",
    cls(aside!).includes("md:side-collapsed:w-[72px]") && cls(aside!).includes("zen:hidden")
    && open.filter((e) => /side-collapsed:/.test(cls(e))).every((e) => cls(e).split(" ").filter((c) => c.includes("side-collapsed:")).every((c) => c.startsWith("md:side-collapsed:"))));
  const focus = open.find((e) => e.type === "button" && textOf(e.props.children).includes("Fokusmodus"));
  const seen: string[] = [];
  const pressed = elements(AppSidebar(props({ setShowMobileMenu: () => { seen.push("menu closed"); }, shellModes: modes({ toggleFocusMode: () => { seen.push("focus"); } }) })))
    .find((e) => e.type === "button" && textOf(e.props.children).includes("Fokusmodus"));
  (pressed?.props.onClick as () => void)();
  const nav = elements(open.find((e) => e.type === "nav"));
  const at = (label: string) => open.findIndex((e) => e.type === "button" && textOf(e.props.children) === label);
  check("„Fokusmodus“ sits after Einstellungen at the top of the account block, below the nav (a mode and a modal, not destinations); a press turns it on and closes the phone menu",
    !!focus && eqList(seen, ["focus", "menu closed"]) && textOf(AppSidebar(props({ language: "english" })) as ReactNode).includes("Focus mode")
    && at("Einstellungen") > 0 && at("Einstellungen") < at("Fokusmodus") && !nav.some((e) => ["Einstellungen", "Fokusmodus"].includes(textOf(e.props.children))));
  // MT-1: the phone menu leaves out exactly what the bottom tab bar holds while it shows. Both sides are read from the components:
  // each bar button and each `max-md:hidden` sidebar row is pressed, and the tabs they open must match — a tab dropped from the
  // bar, or gated differently, while its row still hides would vanish from the phone.
  type Flags = { keyboardOpen: boolean; splitScreen: boolean; uniPortalGranted: boolean };
  const barTabs = (f: Flags) => {
    const ids: string[] = [];
    const els = elements(BottomTabBar({ ...f, language: "german", setActiveTab: (t) => { ids.push(String(t)); }, setShowMobileMenu: noop, activeTab: "dashboard" }));
    els.filter((e) => e.type === "button").forEach((e) => (e.props.onClick as () => void)());
    return els.find((e) => e.type === "nav")?.props.hidden ? [] : ids.sort();
  };
  const menuHides = (o: Partial<AppSidebarProps>) => {
    const ids: string[] = [];
    for (const e of tree({ ...o, setActiveTab: (t) => { ids.push(String(t)); } }).filter((e) => cls(e).split(" ").includes("max-md:hidden"))) {
      const before = ids.length;
      (e.props.onClick as (() => void) | undefined)?.();
      if (ids.length === before) ids.push(`no tab: ${textOf(e.props.children)}`);
    }
    return ids.sort();
  };
  const combos = [false, true].flatMap((keyboardOpen) => [false, true].flatMap((splitScreen) => [true, false].map((uniPortalGranted) => ({ keyboardOpen, splitScreen, uniPortalGranted }))));
  const drift = combos.filter((f) => !eqList(menuHides(f), barTabs(f))).map((f) => `${JSON.stringify(f)}: menu ${menuHides(f)} ≠ bar ${barTabs(f)}`);
  check("phone menu: while the tab bar shows, the rows it hides below md open exactly the bar's tabs, with and without Uni (Module, Einstellungen, Fokusmodus stay); keyboard up or split screen brings them back",
    drift.length === 0 && barTabs(combos[0]).length === 5 && eqList(menuHides({}), barTabs(combos[0]))
    && menuHides({ keyboardOpen: true }).length === 0 && menuHides({ splitScreen: true }).length === 0, drift.join("; "));
  const closed = tree({ shellModes: modes({ sidebarCollapsed: true }) });
  check("collapsed: the toggle says „Seitenleiste ausklappen“ (aria-expanded false) and every nav row names itself in a tooltip",
    closed.find((e) => e.type === "button" && "aria-expanded" in e.props)?.props["aria-expanded"] === false
    && ["Seitenleiste ausklappen", "Dashboard", "Material hochladen", "Bibliothek", "Statistik", "Uni-Portal", "Einstellungen", "Fokusmodus"].every((l) => tips(closed).includes(l)),
    JSON.stringify(tips(closed)));
  const exits = (on: boolean) => elements(AppSidebar(props({ shellModes: modes({ focusMode: on, toggleFocusMode: () => { seen.push("leave"); } }) }))).filter((e) => e.type === Tip && e.props.label === "Fokusmodus beenden");
  (elements(exits(true)[0]).find((e) => e.type === "button")?.props.onClick as () => void)?.();
  check("in the Fokusmodus one quiet corner button leads back („Fokusmodus beenden“); none without it", exits(true).length === 1 && exits(false).length === 0 && seen.at(-1) === "leave");
  // [owner, 2026-11-01] „einfach clean“, not the name everywhere: Settings › Darstellung switches the identity strip's name
  // off (AppConfig.showName), and no brand is left above it or in the phone's top bar.
  const text = (o: Partial<AppSidebarProps> = {}) => textOf(AppSidebar(props(o)) as ReactNode);
  const fallback = (o: Partial<AppSidebarProps>) => tree(o).find((e) => cls(e).includes("bg-(--accent-wash) flex items-center justify-center"));
  const alts = (o: Partial<AppSidebarProps>) => tree({ userImage: "https://example.test/ada.png", ...o }).filter((e) => e.type === "img").map((e) => String(e.props.alt));
  check("showName off: the identity strip names no one (no name, no e-mail, no initial, an avatar without alt text); on, the default, it shows them",
    text().includes("Ada") && text().includes("ada@example.test") && textOf(fallback({})?.props.children) === "A" && eqList(alts({}), ["Ada"])
    && !text({ showName: false }).includes("Ada") && !text({ showName: false }).includes("ada@example.test")
    && textOf(fallback({ showName: false })?.props.children) === "" && eqList(alts({ showName: false }), [""]), text({ showName: false }));
  const topBar = elements(MobileTopBar({ setShowMobileMenu: noop, showMobileMenu: false, language: "german" }));
  check("…and no brand anywhere: no wordmark, no letter tile, the semester the one line above the nav; the phone's top bar holds the menu alone",
    !/SRS|Master/.test(text() + textOf(topBar[0])) && ![...tree(), ...topBar].some((e) => cls(e).includes("brand-tile")) && text().includes("Semester 3")
    && topBar.filter((e) => e.type === "button").length === 1, text().slice(0, 120));
}

console.log("§3 the variants and where they apply");
{
  const css = read("src/app/globals.css"), firstLayer = css.indexOf("@layer");
  const at = (s: string) => css.indexOf(s);
  check("globals.css: `side-collapsed:` and `zen:` are variants on the <html> attributes, declared before any @layer (root rule 10)",
    at('@custom-variant side-collapsed (html[data-sidebar="collapsed"] &);') > 0 && at("@custom-variant zen (html[data-focus] &);") > 0
    && at("@custom-variant zen") < firstLayer && at("@custom-variant side-collapsed") < firstLayer);
  const zen: [string, number][] = [["src/components/shell/MobileBars.tsx", 3], ["src/components/jobs/BgTaskTray.tsx", 1], ["src/components/concepts/ConceptDayPlan.tsx", 1]];
  check("the Fokusmodus hides the phone bars (and the top bar's spacer), the task tray and the day below the Runden",
    zen.every(([p, n]) => (read(p).match(/zen:hidden/g) ?? []).length === n), zen.map(([p]) => `${p}:${(read(p).match(/zen:hidden/g) ?? []).length}`).join(" "));
  const desk = read("src/components/concepts/ConceptDesk.tsx");
  check("…the team desk's rail through its own row, and its greeting (the day line and the heading's focus home stay: sr-only, never display:none)",
    desk.includes('<div className="flex flex-col xl:flex-row gap-8 xl:gap-9 items-start zen:*:last:hidden">') && // [owner, 2026-12-02] in a Runde the whole heading steps aside the same way (`tucked`: sr-only, still mounted)
    desk.includes('<header className={`zen:*:not-last:sr-only ${tucked ? "*:sr-only" : "mb-8 md:mb-10"}`}>'));
  check("…while the ladder desk stays byte-identical (-ui-2, -hooks-2 pin it): the parts it shares carry no shell mode",
    !/zen:|side-collapsed:/.test(read("src/components/concepts/ConceptGradeBar.tsx"))
    && (desk.match(/zen:/g) ?? []).length === 2);
  check("…and the phone's Runde bar sits at the bottom edge without the tab bar below it",
    read("src/components/concepts/ConceptRundeBar.tsx").includes("zen:max-md:bottom-[calc(env(safe-area-inset-bottom)_+_0.75rem)]"));
}

function eqList(a: readonly string[], b: readonly string[]) { return a.length === b.length && a.every((x, i) => x === b[i]); }

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nshellmodes: all checks passed");
