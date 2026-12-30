/**
 * When a Berlin day begins (`dayStart`): the one place the study plan's dates come from
 * (`src/lib/concepts/concept-days.ts`). The file keeps its name from the evening chapter, which
 * this copy does not have.
 */

/** The student's clock. The app's container is UTC, so "today" has to be resolved here or an answer
 *  given at 00:30 Berlin would count towards the previous day. */
export const TIMEZONE = "Europe/Berlin";

/** The two formatters below, built once per zone. Building an Intl.DateTimeFormat costs far more than using one, and
 *  Konzept-Lernen's planner turns hundreds of thousands of stored dates into Berlin days per request (2026-11-24: about
 *  10 s of one CPU for 3,500 due rows, built anew on every call — the deck, the library and the profiles timed out). */
const FORMATS = new Map<string, Intl.DateTimeFormat>();
function formatOf(kind: "clock" | "date", timeZone: string): Intl.DateTimeFormat {
  const key = `${kind}|${timeZone}`;
  const known = FORMATS.get(key);
  if (known) return known;
  const made = kind === "clock"
    ? new Intl.DateTimeFormat("en-US", {
      timeZone, hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    })
    : new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  FORMATS.set(key, made);
  return made;
}

/** Offset of a timezone at a given instant, in ms. */
function zoneOffset(utcMs: number, timeZone: string): number {
  const parts = formatOf("clock", timeZone).formatToParts(new Date(utcMs));
  const at = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  // hour comes back as 24 at midnight under hour12:false in some runtimes.
  const asUtc = Date.UTC(at("year"), at("month") - 1, at("day"), at("hour") % 24, at("minute"), at("second"));
  return asUtc - utcMs;
}

/** The instant at which a given wall-clock time occurs in TIMEZONE.
 *  Single-pass is safe here: Berlin's DST transitions happen at 02:00/03:00
 *  local, so midnight is never ambiguous or skipped. */
function zonedTime(y: number, m: number, d: number, hour: number, timeZone = TIMEZONE): Date {
  const guess = Date.UTC(y, m - 1, d, hour, 0, 0);
  return new Date(guess - zoneOffset(guess, timeZone));
}

/** Calendar date in TIMEZONE for an instant. */
function zonedDateParts(now: Date, timeZone = TIMEZONE): { y: number; m: number; d: number } {
  const parts = formatOf("date", timeZone).formatToParts(now);
  const at = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: at("year"), m: at("month"), d: at("day") };
}

/** `dayStart` by instant and zone: a pure function of both, and the stored dates repeat (each is the start of a day), so
 *  a result is reused. Bounded: emptied once it holds DAY_START_MEMO_MAX instants. */
const DAY_STARTS = new Map<string, number>();
const DAY_START_MEMO_MAX = 50_000;

/** Midnight that begins the owner's current day. */
export function dayStart(now: Date = new Date(), timeZone = TIMEZONE): Date {
  const key = `${now.getTime()}|${timeZone}`;
  const known = DAY_STARTS.get(key);
  if (known !== undefined) return new Date(known);
  const { y, m, d } = zonedDateParts(now, timeZone);
  const start = zonedTime(y, m, d, 0, timeZone).getTime();
  if (DAY_STARTS.size >= DAY_START_MEMO_MAX) DAY_STARTS.clear();
  DAY_STARTS.set(key, start);
  return new Date(start);
}
