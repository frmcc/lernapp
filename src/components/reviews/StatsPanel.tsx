"use client";
// StatsPanel: the Statistik tab — streak, heatmap, forecast and level mix, aggregated in the
// browser's local time, minus what the user's Statistik filter leaves out. Also exports the StatsItemSlim type.
// SECTIONS (grep "^// §"):
//   §1 Types and module state · §2 Date helpers and AnimatedNumber · §3 The panel and its data
//   §4 Semester filter · §5 Aggregations (all local-time) · §6 Loading skeleton and render

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { motion, animate, useReducedMotion } from "framer-motion";
import { staggerContainer, riseChild, EASE_OUT, DUR, springSoft } from "@/lib/ui/motion";
import {
  FireIcon,
  ArrowTrendingUpIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import { StatsFilterNotice, StatsManage, STATS_MANAGE_ID } from "@/components/reviews/StatsManage";
import { StatsSkeleton, STAT_STRIP_EDGES } from "@/components/reviews/StatsSkeleton";
import { useStatsFilter } from "@/hooks/useStatsFilter";
import { fmtPercent } from "@/lib/ui/format";
import type { StatsFilterView, StatsPayload } from "@/lib/reviews/stats-contract";

/**
 * Statistik tab. All day-based aggregation (streak, heatmap, forecast) is done
 * HERE in the browser's local timezone — the server is UTC and grouping there
 * would shift days around local midnight.
 *
 * Data sources:
 * - /api/stats     → review logs (last 365d) + all-time totals, already narrowed by
 *                    the user's Statistik filter (a reset point, hidden modules)
 * - rawItems prop  → due forecast + level distribution (already in memory), minus
 *                    the hidden modules' lectures
 */

// §1 Types and module state
/** A payload without a filter (a client rendered just before a deploy) filters nothing. */
const NO_FILTER: StatsFilterView = { since: null, hidden: [] };

export interface StatsItemSlim {
  id: string;
  nextReviewDate: string | Date;
  currentLevel: number;
  subjectMain: string;
  subjectSub: string;
  semester: number;
}

const LEVEL_LABELS = ["T1", "T3", "T7", "T21", "T60", "T180", "T365"] as const;

/**
 * Session cache (PP-4/EM-11): StatsPanel unmounts on every tab switch, so the
 * last response is kept at module level and rendered instantly on remount
 * (stale-while-revalidate). The entrance choreography (skeleton, count-up,
 * heatmap stagger) plays only on the session's first reveal.
 */
let statsCache: StatsPayload | null = null;
let statsRevealed = false;
/** A cold start's skeleton cannot know the hidden modules yet: this browser's last resolved v1Charts ("0" / "1"). */
const V1_CHARTS_KEY = "stats:v1Charts";
const readV1Charts = () => { try { return localStorage.getItem(V1_CHARTS_KEY); } catch { return null; } };
const noopSubscribe = () => () => {};

// §2 Date helpers and AnimatedNumber
/** Local-timezone day key (YYYY-MM-DD). */
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Counts up from 0 to `value` on mount — the numbers "arrive" with the page
 * instead of being suddenly there. Falls back to the static value when the
 * user prefers reduced motion.
 */
function AnimatedNumber({ value, appear }: { value: number; appear: boolean }) {
  const reduceMotion = useReducedMotion();
  // On revisits (appear=false) the number starts at its real value — the
  // count-up-from-zero plays only on the session's first reveal (PP-4/EM-11).
  // Mid-session value changes (semester filter, completed reviews) still animate.
  const [display, setDisplay] = useState(appear ? 0 : value);
  // The count-up from zero is the arrival (1.1s); a later change — the
  // semester filter, a finished review — settles on the motion law's gentle
  // duration instead of replaying a slow second count.
  const arrivalRef = useRef(appear);

  useEffect(() => {
    // Reduced motion: skip the count-up but STILL reflect value changes — this
    // number is derived from live dashboard state (e.g. „Heute“), so it
    // must update as reviews are completed, not freeze at the mount value.
    if (reduceMotion) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reflect the new value without animating
      setDisplay(value);
      return;
    }
    // Animate from the CURRENT display toward the new value (not always from 0),
    // so an update mid-session doesn't visibly reset to zero.
    const duration = arrivalRef.current ? 1.1 : DUR.gentle;
    arrivalRef.current = false;
    const controls = animate(display, value, {
      duration,
      ease: EASE_OUT,
      onUpdate: (v) => setDisplay(Math.round(v)),
    });
    return () => controls.stop();
    // `display` intentionally omitted: including it would restart the animation
    // on every frame. We only want to (re)animate when the target value changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduceMotion]);

  // With reduced motion the live value is rendered directly — no count-up, and
  // no stale frozen state when the semester filter changes the value in place
  // (the old `useState(value)` snapshot never updated after mount).
  return <>{reduceMotion ? value : display}</>;
}

// §3 The panel and its data
/** No v1 lectures any more (removed 2026-11-29): the panel reads the ReviewLog alone unless a caller passes items. */
const NO_ITEMS: StatsItemSlim[] = [];

export default function StatsPanel({ items: allItems = NO_ITEMS, language, onFilterChange }: { items?: StatsItemSlim[]; language: string; onFilterChange?: () => void }) {
  const de = language === "german";
  const locale = de ? "de-DE" : "en-GB"; // app-wide date locales (see DashboardClient)

  const [data, setData] = useState<StatsPayload | null>(statsCache);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(statsCache === null);
  /** Bumped by the error state's retry button — re-runs the fetch effect (EM-6). */
  const [reloadKey, setReloadKey] = useState(0);
  /** Semester filter — "all" (default) or a semester number present in `items`. */
  const [semesterPick, setSemesterPick] = useState<number | "all">("all");
  /** IA-10: the module chart truncates to 8 — this expands it in place. */
  const [showAllModules, setShowAllModules] = useState(false);
  /** The "Statistik verwalten" card, open or folded. */
  const [manageOpen, setManageOpen] = useState(false);
  /** Bumped by every filter write: a revalidation that began before one must not overwrite its fresher payload. */
  const writesRef = useRef(0);

  // Entrance choreography plays only on the session's first reveal (PP-4/EM-11).
  // Captured once per mount (useState initializer, never set again).
  const [appear] = useState(!statsRevealed);
  // True once the first data commit has painted. Module-bar rows that mount
  // LATER (expander, semester filter) must skip the scaleX entrance: children
  // added to an already-settled variant tree never play their mount animation
  // (framer quirk) and would sit invisible at scaleX(0).
  const [entranceDone, setEntranceDone] = useState(!appear);
  useEffect(() => {
    if (loading || error) return;
    statsRevealed = true;
    if (entranceDone) return;
    // Async flip (post-paint): rows of the first data commit keep their
    // entrance; anything mounted afterwards renders settled.
    const t = window.setTimeout(() => setEntranceDone(true), 0);
    return () => window.clearTimeout(t);
  }, [loading, error, entranceDone]);

  useEffect(() => {
    let cancelled = false;
    const wrote = writesRef.current;
    // With a cached response already on screen this is a silent background
    // revalidation; `loading` is only true on a cold start or a retry, where
    // the skeleton shows.
    fetch("/api/stats")
      .then((res) => {
        if (!res.ok) throw new Error(`status ${res.status}`);
        return res.json();
      })
      .then((json: StatsPayload) => {
        if (cancelled || writesRef.current !== wrote) return;
        statsCache = json;
        setData(json);
        setError(false);
      })
      .catch((err) => {
        console.error("Failed to load stats:", err);
        // A failed background revalidation keeps showing cached data — only a
        // cold start with nothing to render falls into the error state.
        if (!cancelled && statsCache === null) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // The Statistik filter (StatsManage): a write answers with the fresh payload, which replaces the cache.
  const applyPayload = useCallback((json: StatsPayload) => {
    writesRef.current += 1;
    statsCache = json;
    setData(json);
  }, []);
  const { filterBusy, filterError, sendFilter } = useStatsFilter({ language, applyPayload, onFilterChange });
  const filter = data?.filter ?? NO_FILTER;
  const filterActive = filter.since !== null || filter.hidden.length > 0;
  // A hidden module leaves the forecast, the level mix and the semester chips as well as the charts.
  const items = useMemo(() => {
    if (!filter.hidden.length) return allItems;
    const hidden = new Set(filter.hidden.map((h) => h.name));
    return allItems.filter((it) => !hidden.has(it.subjectMain));
  }, [allItems, filter]);
  /** Nothing to show: no counted review and no lecture left (new, reset or hidden). The page and this view swap inside one mount. */
  const isEmptyPage = (data?.totals.total ?? 0) === 0 && items.length === 0;

  // §4 Semester filter
  // Semesters offered by the selector: those present on active items.
  const semesters = useMemo(
    () => Array.from(new Set(items.map((it) => it.semester))).sort((a, b) => a - b),
    [items],
  );
  // A semester whose lectures were all hidden is gone from the chips: fall back to "all" rather than strand the view on it.
  const semesterFilter = semesterPick !== "all" && !semesters.includes(semesterPick) ? "all" : semesterPick;
  const lectureModules = useMemo(() => Array.from(new Set(items.map((it) => it.subjectMain))), [items]);

  /**
   * Filtered data sources. Items carry `semester` directly; ReviewLog rows do
   * NOT, so each log is attributed to a semester via its itemId → item lookup.
   * For logs whose item was deleted (itemId is a soft reference) we fall back
   * to a subjectMain+subjectSub match against active items (first match wins
   * if a module name ever repeats across semesters). Logs that can't be
   * attributed either way only appear under "All semesters" — guessing a
   * semester would corrupt per-semester pass rates.
   */
  const filtered = useMemo(() => {
    const logs = data?.logs ?? [];
    if (semesterFilter === "all") return { logs, items };

    const byId = new Map<string, number>();
    const bySubject = new Map<string, number>();
    for (const it of items) {
      byId.set(it.id, it.semester);
      const key = `${it.subjectMain}\u0000${it.subjectSub}`;
      if (!bySubject.has(key)) bySubject.set(key, it.semester);
    }
    return {
      logs: logs.filter((log) => {
        const sem =
          (log.itemId !== null ? byId.get(log.itemId) : undefined) ??
          bySubject.get(`${log.subjectMain}\u0000${log.subjectSub}`);
        return sem === semesterFilter;
      }),
      items: items.filter((it) => it.semester === semesterFilter),
    };
  }, [data, items, semesterFilter]);

  // §5 Aggregations (all local-time)
  const computed = useMemo(() => {
    const { logs, items } = filtered;
    const today = startOfLocalDay(new Date());

    // Reviews per local day
    const byDay = new Map<string, { count: number; passed: number }>();
    for (const log of logs) {
      const key = dayKey(new Date(log.completedAt));
      const entry = byDay.get(key) ?? { count: 0, passed: 0 };
      entry.count += 1;
      if (log.passed) entry.passed += 1;
      byDay.set(key, entry);
    }

    // Streak: consecutive days with ≥1 review, ending today (or yesterday if
    // today has none yet — an unbroken streak shouldn't show 0 at breakfast).
    let streak = 0;
    let cursor = byDay.has(dayKey(today)) ? today : addDays(today, -1);
    while (byDay.has(dayKey(cursor))) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }

    // Heatmap: last 25 full weeks + current week (≈ 6 months, per the design's
    // "Last 6 months"), columns = weeks, rows = Mon–Sun. A column is labeled
    // with its month when it contains the 1st (or is the first column).
    const dowMon0 = (today.getDay() + 6) % 7; // Mon=0 … Sun=6
    const thisMonday = addDays(today, -dowMon0);
    const firstMonday = addDays(thisMonday, -25 * 7);
    const weeks: { label: string | null; days: { key: string; count: number; date: Date; future: boolean }[] }[] = [];
    for (let w = 0; w < 26; w++) {
      const col: { key: string; count: number; date: Date; future: boolean }[] = [];
      let label: string | null = null;
      for (let d = 0; d < 7; d++) {
        const date = addDays(firstMonday, w * 7 + d);
        const key = dayKey(date);
        if (w === 0 && d === 0) label = date.toLocaleDateString(locale, { month: "short" });
        if (date.getDate() === 1 && w > 0) label = date.toLocaleDateString(locale, { month: "short" });
        col.push({ key, date, count: byDay.get(key)?.count ?? 0, future: date > today });
      }
      weeks.push({ label, days: col });
    }

    // Pass rate over the last 30 days
    const cutoff30 = addDays(today, -30);
    let recent = 0;
    let recentPassed = 0;
    for (const log of logs) {
      const d = new Date(log.completedAt);
      if (d >= cutoff30) {
        recent += 1;
        if (log.passed) recentPassed += 1;
      }
    }

    // Per-module stats (logs) + active item info (items)
    const moduleMap = new Map<string, { count: number; passed: number; items: number; levelSum: number }>();
    for (const log of logs) {
      const m = moduleMap.get(log.subjectMain) ?? { count: 0, passed: 0, items: 0, levelSum: 0 };
      m.count += 1;
      if (log.passed) m.passed += 1;
      moduleMap.set(log.subjectMain, m);
    }
    for (const item of items) {
      const m = moduleMap.get(item.subjectMain) ?? { count: 0, passed: 0, items: 0, levelSum: 0 };
      m.items += 1;
      m.levelSum += item.currentLevel;
      moduleMap.set(item.subjectMain, m);
    }
    const modules = Array.from(moduleMap.entries())
      .map(([name, m]) => ({
        name,
        reviews: m.count,
        passRate: m.count > 0 ? Math.round((m.passed / m.count) * 100) : null,
        items: m.items,
        avgLevel: m.items > 0 ? m.levelSum / m.items : 0,
      }))
      // IA-10: riskiest first — the chart's job is "which module needs me?",
      // and a struggling, avoided module must not sort out of sight. Modules
      // without any reviews (no pass rate yet) go last.
      .sort((a, b) => {
        if (a.passRate === null || b.passRate === null) {
          if (a.passRate === b.passRate) return b.items - a.items;
          return a.passRate === null ? 1 : -1;
        }
        return a.passRate - b.passRate || b.reviews - a.reviews;
      });

    // Due forecast: overdue collapses into "today", then 13 more days.
    const forecast: { date: Date; count: number; isToday: boolean }[] = Array.from({ length: 14 }, (_, i) => ({
      date: addDays(today, i),
      count: 0,
      isToday: i === 0,
    }));
    for (const item of items) {
      const due = startOfLocalDay(new Date(item.nextReviewDate));
      const diff = Math.round((due.getTime() - today.getTime()) / 86_400_000);
      const idx = Math.min(Math.max(diff, 0), 13);
      if (diff <= 13) forecast[idx].count += 1;
    }

    // Level distribution of active items (levels 6+ share the last bucket)
    const levelDist = new Array<number>(7).fill(0);
    for (const item of items) {
      levelDist[Math.min(Math.max(item.currentLevel, 0), 6)] += 1;
    }

    const maxForecast = Math.max(1, ...forecast.map((f) => f.count));
    const maxLevel = Math.max(1, ...levelDist);

    // AX-9: numbers for the heatmap's text alternative — the per-day data
    // otherwise lives only in hover tooltips, invisible to AT.
    let activeDays = 0;
    let pastDays = 0;
    let busiestDay: { date: Date; count: number } | null = null;
    for (const week of weeks) {
      for (const day of week.days) {
        if (day.future) continue;
        pastDays += 1;
        if (day.count === 0) continue;
        activeDays += 1;
        if (busiestDay === null || day.count > busiestDay.count) busiestDay = { date: day.date, count: day.count };
      }
    }

    const todayKey = dayKey(today);
    return { streak, weeks, todayKey, todayCount: byDay.get(todayKey)?.count ?? 0, recent, recentPassed, modules, forecast, levelDist, maxForecast, maxLevel, activeDays, pastDays, busiestDay };
  }, [filtered, locale]);
  // Today's square ticks (polish P11): when its count rises while the panel is up (the reload after a Runde lands), the
  // cell swells once (`day-tick`, keyed by the rise). Remembered state, set during render; the first data never ticks.
  const [todaySeen, setTodaySeen] = useState({ count: -1, rises: 0 });
  if (data && computed.todayCount !== todaySeen.count) {
    setTodaySeen({ count: computed.todayCount, rises: todaySeen.rises + (todaySeen.count >= 0 && computed.todayCount > todaySeen.count ? 1 : 0) });
  }

  /* Heatmap ramp per Stats.dc.html: zero = var(--chart-zero), then amber washes
     0.4 → 0.5 → 0.72 → solid var(--a-g2). Non-zero cells also carry a hairline
     accent border: luminance alone can't separate "studied once" from an empty
     day (CC-9, WCAG 1.4.11), so activity is encoded with more than hue.
     No glow — quiet until touched. */
  const HEAT_RING = "border border-[color-mix(in_srgb,var(--a-g3)_35%,transparent)]";
  // [owner, 2026-12-02] Where the card is wide (a laptop) the squares grow and the summary stands beside them, so the
  // card is filled; a phone keeps the small squares and the scroller. Sized by the card's own width (@container): the
  // 26 weeks at 17 px are 597 px wide (608), with the summary 825 px (830) — a 1024 and a 1280 px window both fit.
  const HEAT_CELL = "heat-cell w-[13px] h-[13px] rounded-[3px] @[608px]:w-[17px] @[608px]:h-[17px] @[608px]:rounded-[4px]";
  const HEAT_ROW = "h-[13px] leading-[13px] @[608px]:h-[17px] @[608px]:leading-[17px]";
  const HEAT_GAP = "gap-1 @[608px]:gap-[5px]";
  const heatColor = (count: number, future: boolean): string => {
    if (future) return "bg-transparent border border-(--heat-future-border)";
    if (count === 0) return "bg-(--chart-zero)";
    if (count === 1) return `bg-(--accent-heat-1) ${HEAT_RING}`;
    if (count <= 2) return `bg-(--accent-heat-2) ${HEAT_RING}`;
    if (count <= 4) return `bg-(--accent-heat-3) ${HEAT_RING}`;
    return `bg-(--a-g2) ${HEAT_RING}`;
  };

  // LS-8: the heatmap opens anchored to today (the rightmost column) and shows
  // edge fades while more weeks hide inside the scroller. Opacity-only motion.
  const heatScrollRef = useRef<HTMLDivElement | null>(null);
  const [heatFade, setHeatFade] = useState({ left: false, right: false });
  const updateHeatFade = useCallback(() => {
    const el = heatScrollRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setHeatFade((prev) => {
      const next = { left: el.scrollLeft > 2, right: el.scrollLeft < max - 2 };
      return prev.left === next.left && prev.right === next.right ? prev : next;
    });
  }, []);
  useLayoutEffect(() => {
    const el = heatScrollRef.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
    updateHeatFade();
  }, [loading, error, isEmptyPage, updateHeatFade]);

  const passRate30 = computed.recent > 0 ? Math.round((computed.recentPassed / computed.recent) * 100) : null;

  // AX-9: the heatmap's visually-hidden summary sentence.
  const busiest = computed.busiestDay;
  const heatSummary =
    busiest === null
      ? de
        ? "Noch keine Wiederholungen in den letzten 6 Monaten."
        : "No reviews in the last 6 months."
      : de
        ? `An ${computed.activeDays} von ${computed.pastDays} Tagen gelernt. Stärkster Tag: ${busiest.date.toLocaleDateString(locale, { day: "numeric", month: "long" })} mit ${busiest.count} ${busiest.count === 1 ? "Wiederholung" : "Wiederholungen"}.`
        : `Studied on ${computed.activeDays} of the last ${computed.pastDays} days. Busiest day: ${busiest.date.toLocaleDateString(locale, { day: "numeric", month: "long" })} with ${busiest.count} ${busiest.count === 1 ? "review" : "reviews"}.`;
  // All-time totals only exist unfiltered (server-side count). With a semester
  // selected we count the filtered logs instead — they span the last 12 months,
  // so the card's sub-label switches to say exactly that.
  const totalReviews = semesterFilter === "all" ? (data?.totals.total ?? 0) : filtered.logs.length;
  /** Forecast and level mix read v1 lectures only. */
  const v1Charts = items.length > 0;
  // Stored only while v1 lectures exist, so it records what the hidden filter left (the server snapshot is null).
  const storedV1 = useSyncExternalStore(noopSubscribe, readV1Charts, () => null);
  useEffect(() => {
    if (!data || !allItems.length) return;
    try { localStorage.setItem(V1_CHARTS_KEY, v1Charts ? "1" : "0"); } catch { /* private mode: the skeleton guesses */ }
  }, [data, allItems.length, v1Charts]);
  // Bars for rated modules (they sort first); the rest share one named line.
  const rated = computed.modules.filter((m) => m.passRate !== null);
  const unrated = computed.modules.filter((m) => m.passRate === null);
  const modTip = (mod: (typeof computed.modules)[number]) =>
    `${mod.reviews} ${de ? (mod.reviews === 1 ? "Wiederholung" : "Wiederholungen") : (mod.reviews === 1 ? "review" : "reviews")}${mod.items > 0 ? ` · ${mod.items} ${de ? "Vorl." : "lect."} · Ø L${(mod.avgLevel + 1).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}` : ""}`;

  // §6 Loading skeleton and render
  if (loading) return <StatsSkeleton de={de} semesterRow={semesters.length > 1} v1Charts={allItems.length > 0 && storedV1 !== "0"} />;

  if (error) {
    return (
      <div className="card-surface p-14 flex flex-col items-center text-center">
        <div className="w-12 h-12 rounded-2xl bg-(--grade-fail-wash) border border-(--grade-fail-border) flex items-center justify-center mb-5">
          <ExclamationTriangleIcon className="w-6 h-6 text-(--grade-fail-text)" />
        </div>
        <p className="text-ink-600 text-sm">{de ? "Statistiken konnten nicht geladen werden." : "Couldn't load statistics."}</p>
        {/* EM-6: an error state without a way out is just an error message —
            same recovery affordance as the Library's failure card. */}
        <button
          type="button"
          onClick={() => {
            setError(false);
            setLoading(true);
            setReloadKey((k) => k + 1);
          }}
          className="btn-primary h-11 px-6 text-sm mt-7 cursor-pointer"
        >
          {de ? "Erneut versuchen" : "Try again"}
        </button>
      </div>
    );
  }

  // The filter's controls: the card closes the page, the notice above the numbers opens it.
  const openManage = () => {
    setManageOpen(true);
    document.getElementById(STATS_MANAGE_ID)?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center",
    });
  };
  const notice = filterActive ? <StatsFilterNotice language={language} locale={locale} filter={filter} onManage={openManage} /> : null;
  const manageCard = (
    <StatsManage
      language={language} locale={locale} filter={filter} modules={data?.modules ?? []} lectureModules={lectureModules}
      open={manageOpen} onToggle={() => setManageOpen((v) => !v)} busy={filterBusy} error={filterError} onSend={sendFilter}
    />
  );

  // Empty state — no reviews logged and no active lectures yet. While a reset or a hidden module has emptied the page, the
  // way back stays on it; a reset alone is a fresh start (no lectures: Konzept-Lernen only), not a loss.
  if (isEmptyPage) {
    const fresh = filter.since !== null && filter.hidden.length === 0;
    const [emptyTitle, emptyBody] = fresh
      ? [de ? "Neu angefangen" : "A fresh start", de ? "Deine nächste Wiederholung schreibt den ersten Datenpunkt. Den Verlauf holst du unten zurück." : "Your next review writes the first data point. You can bring the history back below."]
      : filterActive
        ? [de ? "Nichts in dieser Auswahl" : "Nothing in this selection", de ? "Alles ist zurückgesetzt oder ausgeblendet. Unten holst du es zurück." : "Everything is reset or hidden. You can bring it back below."]
        : [de ? "Noch keine Daten" : "No data yet", de ? "Deine erste Wiederholung schreibt den ersten Datenpunkt." : "Your first review writes the first data point."];
    return (
      <div className="flex flex-col gap-4">
        {notice}
        <div className="card-surface p-12 md:p-16 flex flex-col items-center text-center">
          <div className="w-[52px] h-[52px] rounded-2xl bg-paper-2 flex items-center justify-center mb-6">
            <ArrowTrendingUpIcon className="w-6 h-6 text-ink-400" strokeWidth={1.6} />
          </div>
          <h3 className="font-display text-[22px] text-ink-900 mb-2.5" style={{ fontWeight: 480 }}>
            {emptyTitle}
          </h3>
          <p className="text-ink-600 text-sm leading-relaxed max-w-sm">{emptyBody}</p>
        </div>
        {filterActive && manageCard}
      </div>
    );
  }

  const statCards: {
    /** Streak only: the amber flame means it is alive. */
    icon?: ReactNode;
    label: string;
    value: number | null;
    suffix?: string;
    /** LIVE-10: a phrase that replaces the value — the zero moment as invitation. */
    zeroText?: string;
    sub: string;
  }[] = [
    {
      icon: <FireIcon className={`w-4 h-4 ${computed.streak > 0 ? "text-amber-500" : "text-ink-400"}`} strokeWidth={1.7} />,
      label: de ? "Tage-Streak" : "Day streak",
      value: computed.streak,
      // LIVE-10: a zero streak is an invitation, not a failure stat — lead
      // with today instead of the bare zero.
      zeroText: computed.streak === 0 ? (de ? "Heute zählt" : "Today counts") : undefined,
      sub:
        computed.streak > 0
          ? de
            ? "Tage in Folge gelernt"
            : "consecutive study days"
          : de
            ? "deine nächste Wiederholung startet die Serie"
            : "your next review starts the streak",
    },
    {
      // What he did today, in lectures: Konzept-Lernen writes one row per lecture and study day (`src/lib/concepts/
      // concept-review-log.ts › upsertConceptReviewLog`), not one per answer. The cell read „Heute fällig“, counted from the v1
      // lectures' dates: since v1 left (2026-11-29) it said 0 on every day; what is due stands on the desk.
      label: de ? "Heute" : "Today",
      value: computed.todayCount,
      sub: computed.todayCount === 1 ? (de ? "Vorlesung geübt" : "lecture practised") : de ? "Vorlesungen geübt" : "lectures practised",
    },
    {
      label: de ? "Quote · 30 T." : "Pass rate · 30d",
      value: passRate30,
      // TY-4: the numeral animates separately, so the sign carries its own
      // narrow no-break space in German (DIN 5008) — cf. fmtPercent().
      suffix: de ? " %" : "%",
      sub:
        computed.recent > 0
          ? de
            ? `${computed.recentPassed} von ${computed.recent} bestanden`
            : `${computed.recentPassed} of ${computed.recent} passed`
          : de
            ? "noch keine Wiederholungen"
            : "no reviews yet",
    },
    {
      label: de ? "Wiederholungen gesamt" : "Total reviews",
      value: totalReviews,
      sub:
        filter.since
          ? de ? "seit dem Zurücksetzen" : "since the reset"
          : semesterFilter === "all"
            ? de ? "seit Beginn" : "all time"
            : de ? "letzte 12 Monate" : "last 12 months",
    },
  ];

  return (
    <motion.div variants={staggerContainer} initial={appear ? "initial" : false} animate="animate" className="flex flex-col gap-4">
      {/* ── Semester filter ── (only shown once a second semester exists) */}
      {semesters.length > 1 && (
        <motion.div
          variants={riseChild}
          role="group"
          aria-label={de ? "Statistiken nach Semester filtern" : "Filter statistics by semester"}
          className="flex items-center gap-2 overflow-x-auto custom-scrollbar -mb-1 pb-1"
        >
          <span className="caps-label shrink-0 mr-1 hidden sm:inline">{de ? "Zeitraum" : "Period"}</span>
          <button
            type="button"
            onClick={() => setSemesterPick("all")}
            aria-pressed={semesterFilter === "all"}
            className="chip shrink-0 cursor-pointer"
          >
            {de ? "Alle Semester" : "All semesters"}
          </button>
          {semesters.map((sem) => (
            <button
              key={sem}
              type="button"
              onClick={() => setSemesterPick(sem)}
              aria-pressed={semesterFilter === sem}
              aria-label={`Semester ${sem}`}
              className="chip shrink-0 cursor-pointer tabular-nums"
            >
              {`Sem. ${sem}`}
            </button>
          ))}
        </motion.div>
      )}

      {/* ── Filter notice ── (only while a reset point or a hidden module changes the numbers) */}
      {notice}

      {/* ── Stat strip ── (hairlines: STAT_STRIP_EDGES) */}
      <motion.div variants={riseChild} className="card-surface grid grid-cols-2 lg:grid-cols-4">
        {statCards.map((card, i) => (
          <div key={card.label} className={`p-5 border-(--hairline-card) ${STAT_STRIP_EDGES[i]}`}>
            <div className="flex items-center gap-2 min-h-4">
              {card.icon}
              <span className="caps-label tracking-[0.1em]">{card.label}</span>
            </div>
            <div
              className="font-display text-[34px] lg:text-[40px] leading-none tracking-[-0.01em] tabular-nums text-ink-900 mt-2.5"
              style={{ fontWeight: 520 }}
            >
              {card.zeroText ? (
                /* LIVE-10: same line box as the numerals (the container's
                   font-size keeps the strut), so the card doesn't reflow. */
                <span className="text-[22px] tracking-[-0.005em]" style={{ fontWeight: 480 }}>
                  {card.zeroText}
                </span>
              ) : typeof card.value === "number" ? (
                <>
                  <AnimatedNumber value={card.value} appear={appear} />
                  {card.suffix ? <span className="text-2xl text-ink-600">{card.suffix}</span> : null}
                </>
              ) : (
                "—"
              )}
            </div>
            <div className="text-xs text-ink-600 mt-1.5">{card.sub}</div>
          </div>
        ))}
      </motion.div>

      {/* ── Activity heatmap (≈ 6 months) ── */}
      <motion.div variants={riseChild} className="card-surface p-5 md:px-6 md:py-5.5 @container">
        <div className="flex items-baseline justify-between mb-4">
          <h4 className="text-sm text-ink-900" style={{ fontWeight: 650 }}>
            {de ? "Aktivität" : "Activity"}
          </h4>
          <span className="text-xs text-ink-400">{de ? "Letzte 6 Monate" : "Last 6 months"}</span>
        </div>
        {/* AX-9: the per-day data lives in hover tooltips on plain divs — this
            sentence is the grid's text alternative for AT. */}
        <p className="sr-only">{heatSummary}</p>
        <div className="@[830px]:flex @[830px]:items-center @[830px]:justify-between @[830px]:gap-8">
        <div className="min-w-0">
        <div className="relative">
          {/* pr-1: today's column keeps a gap's room from the clipping edge, so its tick is never cut (polish P11) */}
          <div ref={heatScrollRef} onScroll={updateHeatFade} className="overflow-x-auto custom-scrollbar pb-1 pr-1">
            <div className={`flex ${HEAT_GAP} min-w-max`} aria-hidden="true">
              {/* Weekday gutter (with a spacer matching the month-label row).
                  Sticky so the labels survive the auto-scroll to "today" (LS-8). */}
              <div className={`flex flex-col ${HEAT_GAP} pr-1.5 text-[10px] text-ink-400 sticky left-0 z-[1] bg-paper-1`}>
                <span className="h-3" aria-hidden="true" />
                <span className={HEAT_ROW}>{de ? "Mo" : "Mon"}</span>
                <span className={HEAT_ROW} />
                <span className={HEAT_ROW} />
                <span className={HEAT_ROW}>{de ? "Do" : "Thu"}</span>
                <span className={HEAT_ROW} />
                <span className={HEAT_ROW} />
                <span className={HEAT_ROW}>{de ? "So" : "Sun"}</span>
              </div>
              {computed.weeks.map((week, w) => (
                <motion.div
                  key={w}
                  initial={appear ? { opacity: 0, y: 8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  // the last eight weeks step in last, so the rise lands on today's column (polish P11)
                  transition={{ duration: DUR.gentle, ease: EASE_OUT, delay: 0.15 + Math.max(0, w - 17) * 0.03 }}
                  className={`flex flex-col ${HEAT_GAP}`}
                >
                  <span className="h-3 text-[10px] text-ink-400 leading-3 whitespace-nowrap">{week.label ?? ""}</span>
                  {week.days.map((cell) => (
                    <Tip key={cell.key} label={`${cell.date.toLocaleDateString(locale)} — ${cell.count} ${de ? (cell.count === 1 ? "Wiederholung" : "Wiederholungen") : (cell.count === 1 ? "review" : "reviews")}`}>
                      {cell.key === computed.todayKey && todaySeen.rises > 0 ? (
                        <div key={todaySeen.rises} data-tick="" className={`${HEAT_CELL} ${heatColor(cell.count, cell.future)}`} />
                      ) : (
                        <div className={`${HEAT_CELL} ${heatColor(cell.count, cell.future)}`} />
                      )}
                    </Tip>
                  ))}
                </motion.div>
              ))}
            </div>
          </div>
          {/* LS-8: edge fades so truncation reads as "more here" (opacity-only). */}
          <div
            className={`pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-paper-1 to-transparent transition-opacity duration-150 ${heatFade.left ? "opacity-100" : "opacity-0"}`}
          />
          <div
            className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-paper-1 to-transparent transition-opacity duration-150 ${heatFade.right ? "opacity-100" : "opacity-0"}`}
          />
        </div>
        <div className="flex items-center justify-end @[830px]:justify-start gap-1.5 mt-4 text-[10px] text-ink-400" aria-hidden="true">
          {de ? "Weniger" : "Less"}
          <div className="w-3 h-3 rounded-[3px] bg-(--chart-zero)" />
          <div className={`w-3 h-3 rounded-[3px] bg-(--accent-heat-1) ${HEAT_RING}`} />
          <div className={`w-3 h-3 rounded-[3px] bg-(--accent-heat-2) ${HEAT_RING}`} />
          <div className={`w-3 h-3 rounded-[3px] bg-(--accent-heat-3) ${HEAT_RING}`} />
          <div className={`w-3 h-3 rounded-[3px] bg-(--a-g2) ${HEAT_RING}`} />
          {de ? "Mehr" : "More"}
        </div>
        </div>
        {/* The summary the grid already carries for screen readers (AX-9), in sight where there is room for it. */}
        {busiest && (
          <div aria-hidden="true" className="hidden @[830px]:flex flex-col gap-5 w-[196px] shrink-0 border-l border-(--hairline-card) pl-7 py-1">
            <div>
              <p className="caps-label tracking-[0.1em]">{de ? "Aktive Tage" : "Active days"}</p>
              <p className="mt-2 font-display text-[30px] leading-none tracking-[-0.01em] tabular-nums text-ink-900" style={{ fontWeight: 520 }}>
                {computed.activeDays}
                <span className="font-sans text-[13px] tracking-normal text-ink-600" style={{ fontWeight: 400 }}> {de ? `von ${computed.pastDays}` : `of ${computed.pastDays}`}</span>
              </p>
            </div>
            <div>
              <p className="caps-label tracking-[0.1em]">{de ? "Stärkster Tag" : "Busiest day"}</p>
              <p className="mt-2 text-[15px] text-ink-900" style={{ fontWeight: 600 }}>{busiest.date.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "long" })}</p>
              <p className="mt-0.5 text-xs text-ink-600 tabular-nums">{busiest.count} {de ? (busiest.count === 1 ? "Wiederholung" : "Wiederholungen") : (busiest.count === 1 ? "review" : "reviews")}</p>
            </div>
          </div>
        )}
        </div>
      </motion.div>

      <motion.div variants={riseChild} className={`grid grid-cols-1 ${v1Charts ? "lg:grid-cols-2 " : ""}gap-3.5`}>
        {/* ── Per-module stats ── */}
        <div className="card-surface p-5 md:px-6 md:py-5.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-4.5">
            <h4 className="text-sm text-ink-900" style={{ fontWeight: 650 }}>
              {de ? "Bestehensquote nach Modul" : "Pass rate by module"}
            </h4>
            <span className="text-xs text-ink-400">
              {filter.since ? (de ? "seit dem Zurücksetzen" : "since the reset") : de ? "12 Monate" : "12 months"}
              {de ? " · niedrigste zuerst" : " · lowest first"}
            </span>
          </div>
          {computed.modules.length === 0 ? (
            <p className="text-ink-600 text-sm">{de ? "Noch keine Daten." : "No data yet."}</p>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Re-sorted rows (a semester filter changes the order, lowest
                  first) glide to their places instead of jumping. */}
              {(showAllModules ? rated : rated.slice(0, 8)).map((mod, i) => (
                <motion.div key={mod.name} layout="position" transition={{ layout: springSoft }}>
                  <Tip label={modTip(mod)}>
                  <div className="flex justify-between gap-3 text-[13px] mb-2">
                    <span className="text-ink-900 truncate" style={{ fontWeight: 550 }}>{mod.name}</span>
                    <span className="text-ink-600 tabular-nums whitespace-nowrap">
                      {mod.passRate === null ? "—" : fmtPercent(mod.passRate, language)}
                    </span>
                  </div>
                  </Tip>
                  <div className="h-[7px] rounded-full bg-paper-2 overflow-hidden">
                    {/* One full-width fill slid inside the clipped track (polish P11): it arrives and eases to a new
                        value by transform alone, its round end round all the way (a scaleX squashed it). */}
                    <motion.div
                      initial={appear && !entranceDone ? { x: "-100%" } : false}
                      animate={{ x: `${(mod.passRate ?? 0) - 100}%` }}
                      transition={{ duration: DUR.gentle, ease: EASE_OUT, delay: entranceDone ? 0 : 0.15 + Math.min(i, 8) * 0.03 }}
                      className={`h-full w-full rounded-full transition-colors ${mod.passRate !== null && mod.passRate >= 80 ? "bg-(--grade-pass-accent)" : mod.passRate !== null && mod.passRate >= 50 ? "bg-(--grade-mid)" : "bg-(--grade-fail-accent)"}`}
                    />
                  </div>
                </motion.div>
              ))}
              {/* IA-10: never truncate silently — the cut is visible and reversible. */}
              {rated.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllModules((v) => !v)}
                  className="self-start text-[13px] text-ink-600 hover:text-ink-900 transition-colors cursor-pointer"
                  style={{ fontWeight: 550 }}
                >
                  {showAllModules
                    ? de ? "Weniger anzeigen" : "Show fewer"
                    : de
                      ? rated.length - 8 === 1
                        ? "+1 weiteres Modul"
                        : `+${rated.length - 8} weitere Module`
                      : rated.length - 8 === 1
                        ? "+1 more module"
                        : `+${rated.length - 8} more modules`}
                </button>
              )}
              {/* IA-10: unrated modules stay named, each with its Tip. */}
              {unrated.length > 0 && (
                <p className="text-[12.5px] text-ink-600 leading-relaxed">
                  {de ? "Noch ohne Wiederholung: " : "No reviews yet: "}
                  {unrated.map((mod, i) => (
                    <Fragment key={mod.name}>
                      {i > 0 && ", "}
                      <Tip label={modTip(mod)}><span>{mod.name}</span></Tip>
                    </Fragment>
                  ))}
                </p>
              )}
            </div>
          )}
        </div>

        {/* ── Review load · next 14 days ── (v1 lectures only) */}
        {v1Charts && (
        <div className="card-surface p-5 md:px-6 md:py-5.5">
          <h4 className="text-sm text-ink-900" style={{ fontWeight: 650 }}>
            {de ? "Pensum · nächste 14 Tage" : "Review load · next 14 days"}
          </h4>
          <div className="flex items-end gap-1.5 h-[150px] mt-5">
            {computed.forecast.map((day, i) => (
              <Tip key={i} label={`${day.date.toLocaleDateString(locale)} — ${day.count} ${de ? "fällig" : "due"}`}>
              <div className="flex-1 flex flex-col items-center justify-end h-full min-w-0 gap-2">
                <span className="text-xs font-semibold tabular-nums text-ink-600">{day.count}</span>
                {/* Fixed-height slot; the fill scales via transform (never height) */}
                <div
                  className="w-full flex flex-col justify-end transition-[height] duration-[320ms] ease-(--ease-cinematic)"
                  style={{ height: day.count === 0 ? "4px" : `${Math.max(4, (day.count / computed.maxForecast) * 100)}%` }}
                >
                  <motion.div
                    initial={appear ? { scaleY: 0 } : false}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: DUR.gentle, ease: EASE_OUT, delay: 0.1 + Math.min(i, 8) * 0.03 }}
                    style={{ transformOrigin: "bottom" }}
                    className={`w-full h-full rounded-t-[5px] ${
                      day.count === 0
                        ? "bg-(--chart-stub)"
                        : day.isToday
                          ? "bg-(--a-g2)"
                          : "bg-[color-mix(in_srgb,var(--a-g2)_40%,transparent)]"
                    }`}
                  />
                </div>
                <span className={`text-[9px] whitespace-nowrap ${day.isToday ? "text-(--accent-text-strong) font-bold" : "text-ink-400"}`}>
                  {day.isToday
                    ? de ? "Heute" : "Today"
                    : day.date.toLocaleDateString(locale, { weekday: "short" }).replace(".", "")}
                </span>
              </div>
              </Tip>
            ))}
          </div>
          {/* Only when true: no later day is heavier. */}
          {computed.forecast[0].count > 0 && computed.forecast[0].count === computed.maxForecast && (
            <p className="text-[11px] text-ink-400 mt-3.5">
              {de
                ? "Heute trägt die größte Last — von hier aus wird es leichter."
                : "Today carries the heaviest load — it eases from here."}
            </p>
          )}
        </div>
        )}
      </motion.div>

      {/* ── Level distribution (full width, v1 lectures only) ── */}
      {v1Charts && (
      <motion.div variants={riseChild} className="card-surface p-5 md:px-6 md:py-5.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-5">
            <h4 className="text-sm text-ink-900" style={{ fontWeight: 650 }}>
              {de ? "Wo deine Vorlesungen stehen" : "Where your lectures sit"}
            </h4>
            <span className="text-xs text-ink-400">{de ? "vom 1-Tages- zum Jahresintervall" : "from a 1-day to a yearly interval"}</span>
          </div>
          <div className="flex items-end gap-3 sm:gap-3.5 h-[130px]">
            {computed.levelDist.map((count, level) => (
              <Tip key={level} label={`Level ${level + 1} (${LEVEL_LABELS[level]}) — ${count} ${de ? (count === 1 ? "Vorlesung" : "Vorlesungen") : (count === 1 ? "lecture" : "lectures")}`}>
              <div className="flex-1 flex flex-col items-center justify-end h-full gap-2">
                <span className="text-xs font-semibold tabular-nums text-ink-600">{count}</span>
                {/* Fixed-height slot; the fill scales via transform (never height) */}
                <div
                  className="w-full flex flex-col justify-end"
                  style={{ height: count === 0 ? "4px" : `${Math.max(4, (count / computed.maxLevel) * 100)}%` }}
                >
                  <motion.div
                    initial={appear ? { scaleY: 0 } : false}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: DUR.gentle, ease: EASE_OUT, delay: 0.2 + level * 0.03 }}
                    style={{
                      transformOrigin: "bottom",
                      /* Amber intensity scales with height; the tallest bar is solid. */
                      background:
                        count === 0
                          ? "var(--chart-stub)"
                          : count === computed.maxLevel
                            ? "var(--a-g2)"
                            : `color-mix(in srgb, var(--a-g2) ${Math.round((0.12 + 0.45 * (count / computed.maxLevel)) * 100)}%, transparent)`,
                    }}
                    className="w-full h-full rounded-t-lg"
                  />
                </div>
                <span className="text-[10px] text-ink-400">{LEVEL_LABELS[level]}</span>
              </div>
              </Tip>
            ))}
          </div>
      </motion.div>
      )}

      {/* ── Statistik verwalten ── */}
      {manageCard}
    </motion.div>
  );
}
