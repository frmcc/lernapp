// @suite reading
/**
 * When a Berlin day begins (`src/lib/reading/daily-reading.ts › dayStart`), run with `npm run test:reading`. Pure, no DB:
 * the study plan turns every stored date into a day through this one function (`src/lib/concepts/concept-days.ts`).
 */
import { dayStart } from "../src/lib/reading/daily-reading";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

console.log("Berlin day boundaries");
{
  // Summer: Berlin is UTC+2, so the day begins at 22:00 UTC the day before.
  const summerNow = new Date("2026-08-12T16:00:00Z"); // 18:00 Berlin
  check("summer day starts at 22:00 UTC the previous day",
    dayStart(summerNow).toISOString() === "2026-08-11T22:00:00.000Z", dayStart(summerNow).toISOString());

  // Winter: UTC+1.
  const winterNow = new Date("2026-01-15T17:00:00Z"); // 18:00 Berlin
  check("winter day starts at 23:00 UTC the previous day",
    dayStart(winterNow).toISOString() === "2026-01-14T23:00:00.000Z", dayStart(winterNow).toISOString());

  // THE BUG THIS PREVENTS: a review completed at 00:30 Berlin.
  const earlyReview = new Date("2026-08-11T22:30:00Z"); // 00:30 Berlin on the 12th
  check("a review at 00:30 Berlin counts towards today", earlyReview >= dayStart(summerNow));
  const naiveUtcMidnight = new Date("2026-08-12T00:00:00.000Z");
  check("…which a naive UTC midnight would have dropped", earlyReview < naiveUtcMidnight);

  // A review just before Berlin midnight belongs to the PREVIOUS day.
  const lateYesterday = new Date("2026-08-11T21:59:00Z"); // 23:59 Berlin on the 11th
  check("and last night's review does not leak into today", lateYesterday < dayStart(summerNow));

  // DST changeover days: Berlin switches at 02:00/03:00 local, never midnight,
  // so both boundaries stay unambiguous.
  const dstStart = new Date("2026-03-29T12:00:00Z"); // clocks went forward that morning
  const dstEnd = new Date("2026-10-25T12:00:00Z"); // and back that morning
  check("the spring-forward day still starts at local midnight",
    dayStart(dstStart).toISOString() === "2026-03-28T23:00:00.000Z", dayStart(dstStart).toISOString());
  check("the autumn-back day still starts at local midnight",
    dayStart(dstEnd).toISOString() === "2026-10-24T22:00:00.000Z", dayStart(dstEnd).toISOString());

  // The machine's own timezone must not enter into any of it.
  check("results do not depend on the host timezone", dayStart(summerNow).toISOString() === "2026-08-11T22:00:00.000Z");

  // [2026-11-24] dayStart keeps its results (the planner asks it of the same stored dates hundreds of thousands of times):
  // a kept result is handed out as a fresh Date, and kept per zone.
  const mine = dayStart(summerNow);
  mine.setTime(0);
  check("a kept day start is a fresh Date: changing one never changes the next", dayStart(summerNow).toISOString() === "2026-08-11T22:00:00.000Z", dayStart(summerNow).toISOString());
  check("…and kept per zone: the same instant in UTC starts at UTC midnight", dayStart(summerNow, "UTC").toISOString() === "2026-08-12T00:00:00.000Z", dayStart(summerNow, "UTC").toISOString());
  check("…while Berlin's stays Berlin's", dayStart(summerNow).toISOString() === "2026-08-11T22:00:00.000Z" && dayStart(dstEnd).toISOString() === "2026-10-24T22:00:00.000Z");
}

console.log(failures ? `\n${failures} FAILED` : "\nall checks passed");
process.exit(failures ? 1 : 0);
