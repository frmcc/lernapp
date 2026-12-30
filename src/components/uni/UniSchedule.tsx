"use client";

/**
 * The Uni-Portal Stundenplan as a calendar: a week grid on a time axis, one
 * block per event in its module's colour, and a detail dialog behind every
 * block. Phones get the same week as a day strip over one day's timeline (five
 * columns in ~343px cannot hold a title); the agenda list stays one toggle away.
 *
 * The layout math lives in src/lib/uni/uni-schedule.ts (`npm run test:unischedule`)
 * — this file only draws it. View state (week, day, open event) lives here,
 * outside the panel's `data`, so its 60-second background refresh never moves
 * what the reader is looking at.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "framer-motion";
import { ChevronLeftIcon, ChevronRightIcon, ListBulletIcon, ViewColumnsIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import UniEventDialog from "./UniEventDialog";
import {
  addDays,
  berlinParts,
  buildSchedule,
  DEFAULT_DURATION_MIN,
  initialWeek,
  isoWeek,
  keyToDate,
  layoutDay,
  mondayOf,
  isExamKind,
  nextEventDay,
  upcomingOfModule,
  weekBounds,
  weekDays,
  type CalItem,
  type PlacedSegment,
  type Schedule,
  type ScheduleEvent,
} from "@/lib/uni/uni-schedule";

type PlanView = "week" | "list";
/** Per browser: whoever prefers the agenda list gets it back next time. */
const VIEW_KEY = "uni-plan-view";
/** Viewports this narrow get one day at a time. */
const NARROW_QUERY = "(max-width: 479px)";
const HOUR_PX = { week: 56, day: 64 };
/** Drawn minimum block height, in minutes, so a short slot still shows its title. */
const MIN_BLOCK_MIN = 30;
const GUTTER_PX = 46;

interface Fmt {
  time: Intl.DateTimeFormat;
  weekday: Intl.DateTimeFormat;
  dayLong: Intl.DateTimeFormat;
  range: Intl.DateTimeFormat;
}

const modStyle = (slot: number) => ({ "--mod": `var(--mod-${slot})` }) as CSSProperties;

const subscribeNarrow = (onChange: () => void) => {
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};
const noopSubscribe = () => () => {};

function readView(): PlanView {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "week";
  } catch {
    return "week";
  }
}

/** A clock for the "now" line and the today marker — ticks only while the page is visible. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    const id = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

export default function UniSchedule({ events, de, locale }: { events: ScheduleEvent[]; de: boolean; locale: string }) {
  const schedule = useMemo(() => buildSchedule(events), [events]);
  const nowMs = useNow();
  const { dayKey: today, minutes: nowMin } = berlinParts(nowMs);
  const narrow = useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches, () => false);
  const canPortal = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const [view, setView] = useState<PlanView>(readView);
  const [pickedWeek, setPickedWeek] = useState<string | null>(null);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // Which way the last page turn went (0 = none yet): the re-keyed grid or day
  // slides in from that side (.uni-page-next / -prev) instead of swapping flat.
  const [pageDir, setPageDir] = useState<0 | 1 | -1>(0);
  const pageAnim = pageDir === 1 ? "uni-page-next" : pageDir === -1 ? "uni-page-prev" : "";

  const bounds = weekBounds(schedule, today);
  const wanted = pickedWeek ?? initialWeek(schedule, today);
  const week = wanted < bounds.min ? bounds.min : wanted > bounds.max ? bounds.max : wanted;
  const days = weekDays(week, schedule);
  const hasEvents = (d: string) => schedule.timed.has(d) || schedule.allDay.has(d);
  const day = pickedDay && days.includes(pickedDay) ? pickedDay : days.includes(today) ? today : days.find(hasEvents) ?? days[0];
  const weekEmpty = !days.some(hasEvents);
  const nextBeyond = weekEmpty ? nextEventDay(schedule, addDays(week, 7)) : null;
  const thisWeek = mondayOf(today);
  // A sync that drops the open event (a cancelled lecture) simply closes the dialog.
  const openItem = openId ? schedule.items.find((it) => it.event.id === openId) ?? null : null;

  const fmt: Fmt = useMemo(() => ({
    time: new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }),
    weekday: new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }),
    dayLong: new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
    range: new Intl.DateTimeFormat(locale, { day: "numeric", month: narrow ? "short" : "long", year: "numeric", timeZone: "UTC" }),
  }), [locale, narrow]);
  const weekdayShort = (key: string) => fmt.weekday.format(keyToDate(key)).replace(".", "");
  const dayLabel = (key: string) => fmt.dayLong.format(keyToDate(key));
  const timeRange = (it: CalItem) =>
    it.allDay ? (de ? "ganztägig" : "all day")
    : it.endMs === null ? fmt.time.format(it.startMs)
    : `${fmt.time.format(it.startMs)}–${fmt.time.format(it.endMs)}`;

  const chooseView = (next: PlanView) => {
    setView(next);
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* private mode — this session only */ }
  };
  const goWeek = (monday: string) => {
    if (monday !== week) setPageDir(monday > week ? 1 : -1);
    setPickedWeek(monday);
    setPickedDay(null);
  };
  const goDay = (d: string) => {
    if (d !== day) setPageDir(d > day ? 1 : -1);
    setPickedDay(d);
  };
  const open = useCallback((it: CalItem) => setOpenId(it.event.id), []);
  const close = useCallback(() => setOpenId(null), []);
  const jump = useCallback((it: CalItem) => {
    setPickedWeek(mondayOf(it.startKey));
    setPickedDay(it.startKey);
    setOpenId(it.event.id);
  }, []);

  const { from, to } = schedule.hours;
  const gutter = (hourPx: number) => (
    <div className="relative" aria-hidden>
      {Array.from({ length: to - from }, (_, i) => from + i).map((h) => (
        <span key={h} className="absolute right-2 text-[11px] leading-none text-ink-400 tnum" style={{ top: (h - from) * hourPx + 5 }}>
          {String(h).padStart(2, "0")}:00
        </span>
      ))}
    </div>
  );
  const column = (d: string, hourPx: number) => (
    <DayColumn
      key={d}
      placed={layoutDay(schedule.timed.get(d) ?? [], MIN_BLOCK_MIN)}
      from={from}
      to={to}
      hourPx={hourPx}
      isToday={d === today}
      nowMin={nowMin}
      nowMs={nowMs}
      label={dayLabel(d)}
      timeRange={timeRange}
      onOpen={open}
    />
  );
  const bodyStyle = (cols: string, hourPx: number) =>
    ({ gridTemplateColumns: cols, height: (to - from) * hourPx, "--uni-hour": `${hourPx}px` }) as CSSProperties;
  const nextButton = nextBeyond && (
    <button type="button" onClick={() => goWeek(mondayOf(nextBeyond))} className="mt-1.5 text-[12px] font-semibold text-(--accent-text-strong) hover:underline cursor-pointer">
      {de ? "Nächster Termin" : "Next event"}: {dayLabel(nextBeyond)} →
    </button>
  );

  const toolbar = (
    <div className="flex items-end justify-between gap-x-4 gap-y-3 flex-wrap mb-4">
      <div className="min-w-0">
        {view === "week" ? (
          <>
            <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900 tnum">
              {fmt.range.formatRange(keyToDate(days[0]), keyToDate(days[days.length - 1]))}
            </p>
            <p className="text-[12px] text-ink-400 mt-0.5">
              {de ? "KW" : "Week"} {isoWeek(week)}
              {week === thisWeek ? (de ? " · diese Woche" : " · this week") : ""}
            </p>
          </>
        ) : (
          <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900">{de ? "Alle kommenden Termine" : "All upcoming events"}</p>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        {view === "week" && (
          <>
            <button
              type="button"
              onClick={() => { if (thisWeek !== week) setPageDir(thisWeek > week ? 1 : -1); setPickedWeek(thisWeek); setPickedDay(today); }}
              disabled={week === thisWeek}
              className="tap-target h-8 px-3 rounded-[10px] text-[12px] font-semibold border border-(--hairline-card) bg-paper-1 text-ink-600 transition-colors enabled:hover:text-ink-900 enabled:cursor-pointer disabled:opacity-45"
            >
              {de ? "Heute" : "Today"}
            </button>
            <Tip label={de ? "Vorherige Woche" : "Previous week"}>
              <button type="button" onClick={() => goWeek(addDays(week, -7))} disabled={week <= bounds.min} className="btn-ghost-icon tap-target w-8 h-8 flex items-center justify-center enabled:cursor-pointer disabled:opacity-35">
                <ChevronLeftIcon className="w-4 h-4" strokeWidth={2} />
              </button>
            </Tip>
            <Tip label={de ? "Nächste Woche" : "Next week"}>
              <button type="button" onClick={() => goWeek(addDays(week, 7))} disabled={week >= bounds.max} className="btn-ghost-icon tap-target w-8 h-8 flex items-center justify-center enabled:cursor-pointer disabled:opacity-35">
                <ChevronRightIcon className="w-4 h-4" strokeWidth={2} />
              </button>
            </Tip>
          </>
        )}
        <div className="segmented ml-1" role="tablist" aria-label={de ? "Ansicht" : "View"} style={{ padding: 3, gap: 2 }}>
          {([["week", ViewColumnsIcon, de ? "Wochenansicht" : "Week view"], ["list", ListBulletIcon, de ? "Liste" : "List"]] as const).map(([id, Icon, label]) => (
            <Tip key={id} label={label}>
              <button
                type="button"
                role="tab"
                aria-selected={view === id}
                data-active={view === id || undefined}
                onClick={() => chooseView(id)}
                className="segmented-item tap-target flex items-center justify-center"
                style={{ padding: "5px 9px" }}
              >
                <Icon className="w-4 h-4" strokeWidth={1.7} />
              </button>
            </Tip>
          ))}
        </div>
      </div>
    </div>
  );

  const weekCols = `${GUTTER_PX}px repeat(${days.length}, minmax(0, 1fr))`;
  const weekGrid = (
    <div key={week} className={`card-surface overflow-hidden ${pageAnim}`}>
      <div className="grid border-b border-(--hairline)" style={{ gridTemplateColumns: weekCols }}>
        <div />
        {days.map((d) => (
          <DayHead key={d} weekday={weekdayShort(d)} date={keyToDate(d).getUTCDate()} isToday={d === today} />
        ))}
      </div>
      {days.some((d) => schedule.allDay.has(d)) && (
        <div className="grid border-b border-(--hairline)" style={{ gridTemplateColumns: weekCols }}>
          <div />
          {days.map((d) => (
            <div key={d} className="border-l border-(--hairline) p-1 space-y-1 min-w-0">
              {(schedule.allDay.get(d) ?? []).map((it) => (
                <AllDayChip key={it.event.id} item={it} label={`${dayLabel(d)}, ${timeRange(it)}`} onOpen={open} />
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="relative grid" style={bodyStyle(weekCols, HOUR_PX.week)}>
        {gutter(HOUR_PX.week)}
        {days.map((d) => column(d, HOUR_PX.week))}
        {weekEmpty && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="pointer-events-auto card-surface px-5 py-3.5 text-center">
              <p className="text-[13px] font-semibold text-ink-900">{de ? "Keine Termine in dieser Woche" : "No events this week"}</p>
              {nextButton}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const dayView = (
    <div className="card-surface overflow-hidden">
      <div className="grid border-b border-(--hairline)" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }} role="group" aria-label={de ? "Tag wählen" : "Choose a day"}>
        {days.map((d) => {
          const selected = d === day;
          const isToday = d === today;
          const slots = [...new Set([...(schedule.allDay.get(d) ?? []), ...(schedule.timed.get(d) ?? []).map((s) => s.item)].map((it) => it.slot))].slice(0, 4);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={selected}
              aria-label={dayLabel(d)}
              onClick={() => goDay(d)}
              className={`py-2 flex flex-col items-center gap-1 cursor-pointer transition-colors ${selected ? "bg-paper-2" : ""}`}
            >
              <span className={`text-[10px] font-semibold uppercase tracking-[0.08em] ${isToday ? (selected ? "text-ink-900" : "text-(--accent-text-strong)") : "text-ink-400"}`}>{weekdayShort(d)}</span>
              <span className={`w-8 h-8 rounded-full inline-flex items-center justify-center text-[15px] font-semibold tnum transition-colors ${selected ? "bg-ink-900 text-paper-0" : isToday ? "bg-(--accent-wash) text-(--accent-text-strong)" : "text-ink-900"}`}>
                {keyToDate(d).getUTCDate()}
              </span>
              <span className="flex items-center gap-[3px] h-[6px]">
                {slots.map((s) => <span key={s} className="uni-mod-dot" style={{ ...modStyle(s), width: 6, height: 6 }} />)}
              </span>
            </button>
          );
        })}
      </div>
      {/* The day's content is keyed by day so it pages in from the side
          the choice came from; the day strip above stays put. */}
      <div key={`${week}:${day}`} className={pageAnim}>
      {schedule.allDay.has(day) && (
        <div className="p-2 space-y-1 border-b border-(--hairline)">
          {(schedule.allDay.get(day) ?? []).map((it) => (
            <AllDayChip key={it.event.id} item={it} label={`${dayLabel(day)}, ${timeRange(it)}`} onOpen={open} />
          ))}
        </div>
      )}
      {schedule.timed.has(day) ? (
        <div className="relative grid" style={bodyStyle(`${GUTTER_PX}px minmax(0, 1fr)`, HOUR_PX.day)}>
          {gutter(HOUR_PX.day)}
          {column(day, HOUR_PX.day)}
        </div>
      ) : !schedule.allDay.has(day) && (
        <div className="px-4 py-10 text-center">
          <p className="text-[13px] text-ink-600">
            {weekEmpty ? (de ? "Keine Termine in dieser Woche." : "No events this week.") : (de ? "An diesem Tag stehen keine Termine." : "Nothing on this day.")}
          </p>
          {nextButton}
        </div>
      )}
      </div>
    </div>
  );

  return (
    <div>
      {toolbar}
      {view === "list"
        ? <ListView schedule={schedule} today={today} de={de} fmt={fmt} timeRange={timeRange} onOpen={open} />
        : narrow ? dayView : weekGrid}
      {canPortal && createPortal(
        <AnimatePresence>
          {openItem && (
            <UniEventDialog
              key="uni-event"
              item={openItem}
              related={upcomingOfModule(schedule, openItem, nowMs)}
              nowMs={nowMs}
              todayKey={today}
              de={de}
              locale={locale}
              onClose={close}
              onJump={jump}
            />
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}

function DayHead({ weekday, date, isToday }: { weekday: string; date: number; isToday: boolean }) {
  return (
    <div className="border-l border-(--hairline) py-2.5 flex flex-col items-center gap-1 min-w-0">
      <span className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${isToday ? "text-(--accent-text-strong)" : "text-ink-400"}`}>{weekday}</span>
      <span className={`min-w-[30px] h-[30px] px-1 rounded-full inline-flex items-center justify-center text-[15px] font-semibold tnum ${isToday ? "bg-(--accent-wash) text-(--accent-text-strong)" : "text-ink-900"}`}>
        {date}
      </span>
    </div>
  );
}

function DayColumn({ placed, from, to, hourPx, isToday, nowMin, nowMs, label, timeRange, onOpen }: {
  placed: PlacedSegment[];
  from: number;
  to: number;
  hourPx: number;
  isToday: boolean;
  nowMin: number;
  nowMs: number;
  label: string;
  timeRange: (it: CalItem) => string;
  onOpen: (it: CalItem) => void;
}) {
  return (
    <div className="uni-cal-day" data-today={isToday || undefined} role="group" aria-label={label}>
      {placed.map((seg) => (
        <EventBlock key={`${seg.item.event.id}:${seg.dayKey}`} seg={seg} from={from} hourPx={hourPx} nowMs={nowMs} label={label} time={timeRange(seg.item)} onOpen={onOpen} />
      ))}
      {isToday && nowMin >= from * 60 && nowMin <= to * 60 && (
        <div className="uni-cal-now" style={{ top: ((nowMin - from * 60) / 60) * hourPx }} aria-hidden />
      )}
    </div>
  );
}

function EventBlock({ seg, from, hourPx, nowMs, label, time, onOpen }: {
  seg: PlacedSegment;
  from: number;
  hourPx: number;
  nowMs: number;
  label: string;
  time: string;
  onOpen: (it: CalItem) => void;
}) {
  const it = seg.item;
  const { info } = it;
  const top = ((seg.fromMin - from * 60) / 60) * hourPx;
  const height = Math.max(((Math.max(seg.toMin, seg.fromMin + MIN_BLOCK_MIN) - seg.fromMin) / 60) * hourPx - 3, 20);
  const past = (it.endMs ?? it.startMs + DEFAULT_DURATION_MIN * 60_000) <= nowMs;
  // What fits, in order of importance: the name, the time, the kind, the room —
  // and a second name line once the block can spare one.
  const lines = Math.max(1, Math.floor((height - 8) / 15));
  const meta = [time, info.kind, info.roomShort].filter((line): line is string => !!line);
  const titleLines = Math.max(lines >= 5 ? 2 : 1, lines - meta.length);
  const shown = meta.slice(0, Math.max(0, lines - titleLines));
  return (
    <button
      type="button"
      onClick={() => onOpen(it)}
      className="uni-cal-event"
      data-past={past || undefined}
      aria-label={[info.name, info.kind, label, time, info.roomShort].filter(Boolean).join(", ")}
      style={{
        ...modStyle(it.slot),
        top: top + 1,
        height,
        left: `calc(${(seg.col / seg.cols) * 100}% + 3px)`,
        width: `calc(${100 / seg.cols}% - 5px)`,
      }}
    >
      {height < 34 ? (
        <span className="uni-cal-meta" style={{ color: "var(--ink-900)", fontWeight: 600 }}>{info.shortName}</span>
      ) : (
        <>
          <span className="uni-cal-title" style={{ WebkitLineClamp: titleLines }}>{info.shortName}</span>
          {shown.map((line, i) => (
            <span key={i} className={i === 0 ? "uni-cal-meta tnum" : "uni-cal-meta"} style={line === info.kind && isExamKind(line) ? { color: "var(--ink-900)", fontWeight: 600 } : undefined}>{line}</span>
          ))}
        </>
      )}
    </button>
  );
}

function AllDayChip({ item, label, onOpen }: { item: CalItem; label: string; onOpen: (it: CalItem) => void }) {
  return (
    <button type="button" className="uni-cal-allday" style={modStyle(item.slot)} onClick={() => onOpen(item)} aria-label={`${item.info.name}, ${label}`}>
      {item.info.shortName}
    </button>
  );
}

/** The agenda list the tab used to be — today onward, grouped by day, every row opens the dialog. */
function ListView({ schedule, today, de, fmt, timeRange, onOpen }: {
  schedule: Schedule;
  today: string;
  de: boolean;
  fmt: Fmt;
  timeRange: (it: CalItem) => string;
  onOpen: (it: CalItem) => void;
}) {
  const upcoming = schedule.items.filter((it) => it.startKey >= today);
  const past = schedule.items.length - upcoming.length;
  const groups: { key: string; items: CalItem[] }[] = [];
  for (const it of upcoming) {
    const last = groups[groups.length - 1];
    if (last && last.key === it.startKey) last.items.push(it);
    else groups.push({ key: it.startKey, items: [it] });
  }
  if (groups.length === 0) {
    return (
      <div className="card-surface p-6 text-center text-[13px] text-ink-600">
        {de ? "Ab heute stehen keine Termine im Plan." : "The plan holds no events from today onward."}
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g.key}>
          <p className={`caps-label mb-2 ${g.key === today ? "!text-(--accent-text-strong)" : ""}`}>
            {g.key === today ? (de ? "Heute · " : "Today · ") : ""}{fmt.dayLong.format(keyToDate(g.key))}
          </p>
          <div className="card-surface divide-y divide-(--line) overflow-hidden">
            {g.items.map((it) => {
              const detail = [it.info.code, it.info.roomShort, it.info.lecturer, it.info.note?.replace(/\s+/g, " ")].filter(Boolean).join(" · ");
              return (
                <button
                  key={it.event.id}
                  type="button"
                  onClick={() => onOpen(it)}
                  className="w-full px-4 py-3 flex items-center gap-3.5 text-left cursor-pointer press-row"
                  style={modStyle(it.slot)}
                >
                  <span className="uni-mod-dot" />
                  <span className="text-[13px] font-semibold text-ink-900 tnum whitespace-nowrap w-[92px] shrink-0">{timeRange(it)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium text-ink-900">
                      {it.info.name}
                      {it.info.kind && <span className={isExamKind(it.info.kind) ? undefined : "text-ink-400"} style={{ fontWeight: isExamKind(it.info.kind) ? 600 : 400 }}> · {it.info.kind}</span>}
                    </span>
                    {detail && <span className="block text-[12px] text-ink-600 mt-0.5 truncate">{detail}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {past > 0 && (
        <p className="text-[12px] text-ink-400">
          {de ? `+ ${past} vergangene Termine — in der Wochenansicht sichtbar.` : `+ ${past} past events — visible in the week view.`}
        </p>
      )}
    </div>
  );
}
