// ui · the dashboard's tabs as an address: `/?tab=<tab>` opens the dashboard on that tab (src/app/page.tsx reads it on the
// server, src/hooks/useAppShell.ts strips it once read), so a page outside the dashboard — the Hörsaal — has a way back to
// the tab it was opened from. Pure and client-safe: no React, no DOM, no fetch.

/** A tab the dashboard can open on. */
export type DashboardTab = "dashboard" | "upload" | "library" | "referat" | "stats" | "uni";
const TABS: readonly DashboardTab[] = ["dashboard", "upload", "library", "referat", "stats", "uni"];

/** The `?tab=` the dashboard opens on: "uni" only with the grant; an array, an unknown value or none → null (the caller's
 *  default tab). */
export function dashboardTabOf(raw: string | string[] | undefined, uniPortal: boolean): DashboardTab | null {
  if (typeof raw !== "string" || !(TABS as readonly string[]).includes(raw)) return null;
  return raw === "uni" && !uniPortal ? null : (raw as DashboardTab);
}

/** The dashboard on a tab: "/" for the desk itself, else "/?tab=<tab>". */
export function dashboardTabHref(tab: DashboardTab): string {
  return tab === "dashboard" ? "/" : `/?tab=${tab}`;
}

/** The hall's way back: the Uni-Portal's tab (its Materialien list the slides were opened from) with the grant, else the
 *  desk. */
export function hallBackHref(uniPortal: boolean): string {
  return dashboardTabHref(uniPortal ? "uni" : "dashboard");
}
