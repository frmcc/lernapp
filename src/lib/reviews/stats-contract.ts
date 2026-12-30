// The Statistik filter's wire shapes and limits, shared by /api/stats, useStatsFilter and StatsPanel (client-safe: no db).

/** At most this many module names can be hidden at once. */
export const STATS_HIDDEN_MAX = 100;
/** A module name is at most this long — the bound the module presets already put on a name. */
export const STATS_NAME_MAX = 200;

/** One write to the filter. All four are idempotent: a retry or a second device never counts anything twice. */
export type StatsAction =
  | { action: "reset" }
  | { action: "restore_history" }
  | { action: "hide"; module: string }
  | { action: "show"; module: string };

/** A module and how many reviews it holds. */
export interface StatsModuleCount {
  name: string;
  reviews: number;
}

/** What is filtered right now: the reset point (ISO, null = none) and the modules left out, each with the reviews that
 *  showing it again would add back (counted since the reset point). */
export interface StatsFilterView {
  since: string | null;
  hidden: StatsModuleCount[];
}

/** One review as the Statistik tab aggregates it (all day-based maths happens in the browser's timezone). */
export interface StatsLog {
  completedAt: string;
  passed: boolean;
  level: number;
  subjectMain: string;
  subjectSub: string;
  itemId: string | null;
}

/** GET and POST /api/stats: the tab's data, already filtered, plus the filter itself. */
export interface StatsPayload {
  /** Counted reviews of the last 365 days. */
  logs: StatsLog[];
  /** Counted reviews of all time (since the reset point). */
  totals: { total: number; passed: number };
  /** Every module that still counts, with its all-time reviews: the manage list (the charts derive from `logs`). */
  modules: StatsModuleCount[];
  filter: StatsFilterView;
}
