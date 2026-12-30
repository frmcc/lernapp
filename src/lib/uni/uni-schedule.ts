/**
 * Stundenplan layout math for the Uni-Portal calendar (UniSchedule.tsx). Pure —
 * no React, no DOM — and pinned by `npm run test:unischedule`.
 *
 * Everything the grid draws is Europe/Berlin wall-clock time. TraiNex exports
 * Berlin local times (parseIcs anchors floating and TZID times to Berlin), the
 * DB stores UTC instants, and a lecture at 08:15 must sit at 08:15 whatever
 * timezone the reading device is in. Day arithmetic runs on "YYYY-MM-DD" keys
 * through UTC dates, so no DST switch can ever move a day boundary.
 */

export interface ScheduleEvent {
  id: string;
  uid: string;
  start: string;
  end: string | null;
  title: string;
  location: string;
  description: string;
}

/** Colour slots in globals.css (`--mod-1` … `--mod-8`, validated for paper and ink). */
export const PALETTE_SIZE = 8;
/** A start-only event (no usable DTEND) is drawn this long; its label shows no end. */
export const DEFAULT_DURATION_MIN = 60;
const DAY_MS = 86_400_000;
/** Cap on the days one event may span — a corrupt DTEND must not paint a semester. */
const MAX_SPAN_DAYS = 14;

const PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Berlin calendar day ("YYYY-MM-DD") and minute of the day for an instant. */
export function berlinParts(instant: Date | number): { dayKey: string; minutes: number } {
  const p: Record<string, string> = {};
  for (const part of PARTS.formatToParts(instant)) p[part.type] = part.value;
  return { dayKey: `${p.year}-${p.month}-${p.day}`, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

const keyMs = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const msKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (key: string, n: number): string => msKey(keyMs(key) + n * DAY_MS);
export const daysBetween = (from: string, to: string): number => Math.round((keyMs(to) - keyMs(from)) / DAY_MS);
/** Monday = 0 … Sunday = 6. */
export const weekdayIndex = (key: string): number => (new Date(keyMs(key)).getUTCDay() + 6) % 7;
export const mondayOf = (key: string): string => addDays(key, -weekdayIndex(key));
/** A day key as a UTC-midnight Date — format it with timeZone "UTC", never local. */
export const keyToDate = (key: string): Date => new Date(keyMs(key));

/** ISO-8601 week number (the "KW"): the week holding the year's first Thursday is week 1. */
export function isoWeek(key: string): number {
  const thursday = addDays(key, 3 - weekdayIndex(key));
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

/* ── what an event says ───────────────────────────────────────────────── */

/**
 * What a Stundenplan event says, pulled out of its three free-text fields.
 * TraiNex sends no UID and no structure; HMU's export (first real sync, WS
 * 2026/27: 153 events, every one shaped alike) packs it all into strings:
 *
 *   title        M24 Statistik I/Seminar - B1/2 - großer Seminarraum (Rosengartenhof, Rosengartenhof 16) - t00_abc01
 *   location     B1/2 - großer Seminarraum (Rosengartenhof, Rosengartenhof 16) - HMU … Musterstadt // Lindenstraße 5 // 12345 Musterstadt
 *   description  M24 Statistik I/Seminar - B1/2 - … - Psychologie (EF_P WS 2026-2)/<Dozent/in>  ab 11:30  Uhr - Aktuelle Termine immer im TraiNex prüfen.
 *
 * A module name can hold a slash ("M8 Grundlagen der Medizin/ Psychosomatische
 * …/Vorlesung") and so can a room ("V01/02"), so the kind is the LAST
 * slash-word of the title's first " - " segment. The "//" address is the
 * university's main address on every event whatever the building — noise. A
 * title not shaped like this keeps its whole text as the name and its
 * description, untouched, as the note: an unfamiliar format degrades to what
 * the plain list always showed.
 */
export interface EventInfo {
  /** Module code ("M24") — the colour identity when present. */
  code: string | null;
  /** Module name without code, kind, room or cohort token. */
  name: string;
  /** The name up to " / " — what fits on a block. */
  shortName: string;
  /** Vorlesung, Seminar, … */
  kind: string | null;
  /** The room as the portal writes it ("B1/2 - großer Seminarraum"). */
  room: string | null;
  /** The bracketed building ("Rosengartenhof, Rosengartenhof 16"). */
  building: string | null;
  /** Room code and building ("B1/2 · Rosengartenhof") for tight spaces. */
  roomShort: string | null;
  /** The location named only the university: the portal gives no room for this date. */
  roomMissing: boolean;
  lecturer: string | null;
  /** What the description says beyond title, room, lecturer, start time and the portal's boilerplate. */
  note: string | null;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const lower = (s: string) => s.toLocaleLowerCase("de-DE");
/** " - "-separated parts, whitespace folded and a dangling leading or trailing dash dropped. */
const segments = (s: string) => clean(s).replace(/^-\s+|\s+-$/g, "").split(" - ").map((x) => x.trim()).filter(Boolean);

/** "t00_abc01", the cohort token closing every TraiNex title. */
const COHORT = /^[a-z0-9]+_[a-z0-9_]+$/i;
const CODE = /^([A-Z]{1,4} ?\d{1,3}[a-z]?) +(\S.*)$/;
const KIND_TAIL = /^(.*\S) *\/ *([A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]{2,})$/;
/** Without a module code only these words split off as a kind, so "Mathe/Physik" stays one name. */
const KINDS = /^(vorlesung|seminar|übung|uebung|tutorium|praktikum|kolloquium|klausur|prüfung|pruefung|exkursion|workshop|blockseminar|repetitorium|projekt|kurs|labor|lecture|tutorial|exam)$/i;
/** An exam among his dates: the calendar writes this kind in full ink, a lecture's in grey. */
export const isExamKind = (kind: string | null): boolean => !!kind && /klausur|pr(ü|ue)fung|^exam$/i.test(kind);
/** "Psychologie (…)/Prof. Dr. Erika Muster ab 11:30 Uhr" — the lecturer and the portal's own start time. */
const LECTURER = /^.*\/\s*([^/]*?)\s*\bab\s+(\d{1,2})[:.](\d{2})\s*Uhr\.?$/i;
const BOILERPLATE = /im TraiNex prüfen/i;

interface TitleParts { shaped: boolean; code: string | null; name: string; kind: string | null; rest: string[] }

function titleParts(title: string): TitleParts {
  const segs = segments(title);
  const cohort = segs.length > 1 && COHORT.test(segs[segs.length - 1]);
  const first = segs[0] ?? "";
  const tail = first.match(KIND_TAIL);
  const head = tail ? tail[1] : first;
  const kind = tail && (CODE.test(head) || KINDS.test(tail[2])) ? tail[2] : null;
  if (!cohort && !(kind && CODE.test(head))) return { shaped: false, code: null, name: clean(title), kind: null, rest: [] };
  const base = kind ? head : first;
  const code = base.match(CODE);
  return {
    shaped: true,
    code: code ? code[1].replace(" ", "") : null,
    name: (code ? code[2] : base).replace(/\s*\/\s*/g, (m) => (m.length > 1 ? " / " : "/")),
    kind,
    rest: segs.slice(1, cohort ? -1 : undefined),
  };
}

function placeParts(location: string): Pick<EventInfo, "room" | "building" | "roomShort" | "roomMissing"> {
  const segs = segments(location);
  const address = segs.findIndex((s) => s.includes("//"));
  const text = (address === -1 ? segs : segs.slice(0, address)).join(" - ");
  const bracket = text.match(/^(.*?)\s*\(([^()]+)\)$/);
  const room = (bracket ? bracket[1] : text) || null;
  const building = bracket ? clean(bracket[2]) : null;
  const roomShort = [room?.split(" - ")[0], building?.split(",")[0].trim()].filter(Boolean).join(" · ") || null;
  return { room, building, roomShort, roomMissing: segs.length > 0 && !room && !building };
}

function descriptionParts(event: ScheduleEvent, startMin: number): Pick<EventInfo, "lecturer" | "note"> {
  const known = new Set([...segments(event.title), ...segments(event.location)].map(lower));
  let lecturer: string | null = null;
  const note: string[] = [];
  for (const seg of segments(event.description)) {
    if (known.has(lower(seg)) || BOILERPLATE.test(seg)) continue;
    const m = seg.match(LECTURER);
    if (!m) {
      note.push(seg);
      continue;
    }
    lecturer = m[1] || null;
    // The portal's own start time repeats the event's — unless the two disagree.
    if (Number(m[2]) * 60 + Number(m[3]) !== startMin) note.push(`ab ${m[2].padStart(2, "0")}:${m[3]} Uhr`);
  }
  return { lecturer, note: note.length > 0 ? note.join(" - ") : null };
}

/** `startMin` is the event's Berlin minute of the day (berlinParts). */
export function eventInfo(event: ScheduleEvent, startMin: number): EventInfo {
  const title = titleParts(event.title);
  const place = placeParts(event.location.trim() || title.rest.join(" - "));
  const { lecturer, note } = title.shaped
    ? descriptionParts(event, startMin)
    : { lecturer: null, note: event.description.trim() || null };
  const cut = title.name.indexOf(" / ");
  return {
    code: title.code,
    name: title.name,
    shortName: cut >= 8 ? title.name.slice(0, cut) : title.name,
    kind: title.kind,
    ...place,
    lecturer,
    note,
  };
}

/**
 * Which module an event belongs to — its colour identity. A module code wins,
 * so M24's lecture and seminar, with a room or without, are one module. Without
 * a code, a bracketed group/type suffix is dropped ("Statistik-Übung (Gruppe
 * B)" and "(Gruppe A)" share a colour) and case and spacing are folded.
 */
export function moduleKey(title: string): string {
  const parts = titleParts(title);
  if (parts.code) return lower(parts.code);
  const folded = clean(parts.name.replace(/[([{][^)\]}]*[)\]}]/g, " "));
  return lower(folded || parts.name);
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Colour slot (1…PALETTE_SIZE) per module. The colour follows the module, never
 * its rank: each key hashes to a preferred slot and only moves on a collision
 * (linear probing over the keys in sorted order, so every device agrees). A
 * one-off event joining or leaving the plan recolours nothing unless it lands
 * on a slot another module wanted. Past PALETTE_SIZE modules, slots repeat.
 */
export function assignSlots(keys: Iterable<string>): Map<string, number> {
  const taken = new Set<number>();
  const slots = new Map<string, number>();
  for (const key of [...new Set(keys)].sort()) {
    let slot = fnv1a(key) % PALETTE_SIZE;
    if (taken.size < PALETTE_SIZE) while (taken.has(slot)) slot = (slot + 1) % PALETTE_SIZE;
    taken.add(slot);
    slots.set(key, slot + 1);
  }
  return slots;
}

export interface CalItem {
  event: ScheduleEvent;
  /** What the event's strings say — name, kind, room, lecturer (eventInfo). */
  info: EventInfo;
  moduleKey: string;
  slot: number;
  startMs: number;
  /** The real end instant, or null when the export had no usable DTEND. */
  endMs: number | null;
  /** A VALUE=DATE event. The parser stores those as Berlin midnight with no
   *  flag, so they are recognised here: midnight to a later midnight, or a
   *  midnight start with no end. */
  allDay: boolean;
  startKey: string;
}

export interface DaySegment {
  item: CalItem;
  dayKey: string;
  fromMin: number;
  toMin: number;
}

export interface Schedule {
  /** Every event, start-sorted. */
  items: CalItem[];
  /** Timed segments per Berlin day — an event crossing midnight has one per day. */
  timed: Map<string, DaySegment[]>;
  allDay: Map<string, CalItem[]>;
  /** Hour window over the WHOLE plan, so paging weeks never rescales the grid. */
  hours: { from: number; to: number };
  firstDay: string | null;
  lastDay: string | null;
}

const segmentOrder = (a: DaySegment, b: DaySegment) =>
  a.fromMin - b.fromMin || b.toMin - a.toMin || a.item.event.uid.localeCompare(b.item.event.uid);

function pushTo<T>(map: Map<string, T[]>, key: string, value: T) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildSchedule(events: ScheduleEvent[]): Schedule {
  const slots = assignSlots(events.map((e) => moduleKey(e.title)));
  const items: CalItem[] = [];
  const timed = new Map<string, DaySegment[]>();
  const allDay = new Map<string, CalItem[]>();
  let from = 8;
  let to = 18;
  let firstDay: string | null = null;
  let lastDay: string | null = null;
  const touch = (key: string) => {
    if (!firstDay || key < firstDay) firstDay = key;
    if (!lastDay || key > lastDay) lastDay = key;
  };

  for (const event of events) {
    const startMs = Date.parse(event.start);
    if (Number.isNaN(startMs)) continue;
    const rawEnd = event.end ? Date.parse(event.end) : NaN;
    // An end at or before the start is corrupt — drawn like a start-only event.
    const endMs = Number.isNaN(rawEnd) || rawEnd <= startMs ? null : rawEnd;
    const s = berlinParts(startMs);
    const e = endMs === null ? null : berlinParts(endMs);
    const key = moduleKey(event.title);
    const isAllDay = s.minutes === 0 && (e === null || (e.minutes === 0 && e.dayKey > s.dayKey));
    const item: CalItem = { event, info: eventInfo(event, s.minutes), moduleKey: key, slot: slots.get(key) ?? 1, startMs, endMs, allDay: isAllDay, startKey: s.dayKey };
    items.push(item);

    if (isAllDay) {
      const days = e ? Math.min(daysBetween(s.dayKey, e.dayKey), MAX_SPAN_DAYS) : 1;
      for (let i = 0; i < days; i++) {
        const day = addDays(s.dayKey, i);
        pushTo(allDay, day, item);
        touch(day);
      }
      continue;
    }

    const endKey = e ? e.dayKey : s.dayKey;
    const endMin = e ? e.minutes : Math.min(s.minutes + DEFAULT_DURATION_MIN, 1440);
    const fullSpan = daysBetween(s.dayKey, endKey);
    const span = Math.min(fullSpan, MAX_SPAN_DAYS);
    for (let i = 0; i <= span; i++) {
      const day = addDays(s.dayKey, i);
      const fromMin = i === 0 ? s.minutes : 0;
      const toMin = i === fullSpan ? endMin : 1440;
      // An end exactly at midnight adds no empty segment to the next day.
      if (toMin <= fromMin) continue;
      pushTo(timed, day, { item, dayKey: day, fromMin, toMin });
      touch(day);
      from = Math.min(from, Math.floor(fromMin / 60));
      to = Math.max(to, Math.ceil(toMin / 60));
    }
  }

  for (const list of timed.values()) list.sort(segmentOrder);
  items.sort((a, b) => a.startMs - b.startMs || a.event.uid.localeCompare(b.event.uid));
  return { items, timed, allDay, hours: { from, to: Math.max(to, from + 1) }, firstDay, lastDay };
}

export interface PlacedSegment extends DaySegment {
  col: number;
  cols: number;
}

/**
 * Side-by-side lanes for overlapping events in one day. Segments that overlap
 * (transitively) form a cluster; each takes the first lane free at its start,
 * and every member shares the cluster's lane count. `minMinutes` is the drawn
 * minimum height, so a 10-minute slot that LOOKS taller still gets its own lane.
 */
export function layoutDay(segments: DaySegment[], minMinutes = 0): PlacedSegment[] {
  const out: PlacedSegment[] = [];
  let cluster: { seg: DaySegment; col: number }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    for (const { seg, col } of cluster) out.push({ ...seg, col, cols: laneEnds.length });
    cluster = [];
    laneEnds = [];
    clusterEnd = -Infinity;
  };
  for (const seg of [...segments].sort(segmentOrder)) {
    const drawnEnd = Math.max(seg.toMin, seg.fromMin + minMinutes);
    if (cluster.length > 0 && seg.fromMin >= clusterEnd) flush();
    let col = laneEnds.findIndex((end) => end <= seg.fromMin);
    if (col === -1) {
      col = laneEnds.length;
      laneEnds.push(drawnEnd);
    } else {
      laneEnds[col] = drawnEnd;
    }
    cluster.push({ seg, col });
    clusterEnd = Math.max(clusterEnd, drawnEnd);
  }
  flush();
  return out;
}

const hasDay = (schedule: Schedule, key: string) => schedule.timed.has(key) || schedule.allDay.has(key);

/**
 * The columns a week shows: Monday to Thursday always, Friday and the weekend
 * only when that week uses them — a plan without Friday teaching spends no
 * fifth of the width on an empty column. A later day in use pulls in every day
 * before it, so the grid never skips one.
 */
export function weekDays(monday: string, schedule: Schedule): string[] {
  const week = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday, i));
  let last = 3;
  for (let i = 6; i > 3; i--) {
    if (hasDay(schedule, week[i])) {
      last = i;
      break;
    }
  }
  return week.slice(0, last + 1);
}

/** The first day on or after `fromKey` that holds anything. */
export function nextEventDay(schedule: Schedule, fromKey: string): string | null {
  let best: string | null = null;
  for (const map of [schedule.timed, schedule.allDay]) {
    for (const key of map.keys()) if (key >= fromKey && (!best || key < best)) best = key;
  }
  return best;
}

/** The Monday to open on: this week — unless nothing remains in it, then the week of the next event. */
export function initialWeek(schedule: Schedule, todayKey: string): string {
  const current = mondayOf(todayKey);
  const next = nextEventDay(schedule, todayKey);
  return next && next >= addDays(current, 7) ? mondayOf(next) : current;
}

/** Paging bounds (Mondays): from the plan's first week, or this week if earlier, to its last. */
export function weekBounds(schedule: Schedule, todayKey: string): { min: string; max: string } {
  const current = mondayOf(todayKey);
  const first = schedule.firstDay ? mondayOf(schedule.firstDay) : current;
  const last = schedule.lastDay ? mondayOf(schedule.lastDay) : current;
  return { min: first < current ? first : current, max: last > current ? last : current };
}

/** The next occurrences of the same module after `item` (or after now, when `item` is past). */
export function upcomingOfModule(schedule: Schedule, item: CalItem, nowMs: number, limit = 3): CalItem[] {
  const after = Math.max(nowMs, item.startMs);
  return schedule.items
    .filter((it) => it !== item && it.moduleKey === item.moduleKey && it.startMs > after)
    .slice(0, limit);
}

/** Plain runs and http(s) links, so a description can link out without ever rendering HTML. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let last = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'()]*[^\s<>"'().,;:!?]/g)) {
    const at = match.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ text: match[0], href: match[0] });
    last = at + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function relativeDay(todayKey: string, dayKey: string, de: boolean): string {
  const d = daysBetween(todayKey, dayKey);
  if (d === 0) return de ? "Heute" : "Today";
  if (d === 1) return de ? "Morgen" : "Tomorrow";
  if (d === -1) return de ? "Gestern" : "Yesterday";
  if (d > 0) return de ? `in ${d} Tagen` : `in ${d} days`;
  return de ? `vor ${-d} Tagen` : `${-d} days ago`;
}
