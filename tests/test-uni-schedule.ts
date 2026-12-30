// @suite unischedule
/**
 * Uni-Portal Stundenplan calendar math — run with `npm run test:unischedule`.
 * Pure: no DB, no network, no DOM. The week grid in UniSchedule.tsx draws
 * exactly what these functions return, so a wrong day, lane or colour here is
 * a wrong calendar there.
 *
 * Times below are UTC instants chosen for their BERLIN wall-clock meaning
 * (September = CEST, +2; December = CET, +1) — the same shape /api/uni/data
 * sends.
 *
 * One text pin, listed as this suite's textPins entry in tests/suites.json: the
 * module colours in src/app/globals.css must define exactly the slots
 * assignSlots hands out.
 */
import { readFileSync } from "node:fs";
import {
  addDays,
  assignSlots,
  berlinParts,
  buildSchedule,
  DEFAULT_DURATION_MIN,
  daysBetween,
  eventInfo,
  isExamKind,
  initialWeek,
  isoWeek,
  layoutDay,
  moduleKey,
  mondayOf,
  PALETTE_SIZE,
  relativeDay,
  splitLinks,
  upcomingOfModule,
  weekBounds,
  weekDays,
  weekdayIndex,
  type DaySegment,
  type ScheduleEvent,
} from "../src/lib/uni/uni-schedule";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

const ev = (uid: string, start: string, end: string | null, title = "Statistik I"): ScheduleEvent =>
  ({ id: `id-${uid}`, uid, start, end, title, location: "", description: "" });

/* ── Berlin wall clock ────────────────────────────────────────────────── */
console.log("berlinParts: summer, winter, the midnight edge and the DST fall-back hour");
{
  const summer = berlinParts(new Date("2026-09-14T06:15:00.000Z"));
  check("CEST 06:15Z → 14.09. 08:15", summer.dayKey === "2026-09-14" && summer.minutes === 495, JSON.stringify(summer));
  const winter = berlinParts(new Date("2026-12-01T07:15:00.000Z"));
  check("CET 07:15Z → 01.12. 08:15", winter.dayKey === "2026-12-01" && winter.minutes === 495, JSON.stringify(winter));
  const late = berlinParts(new Date("2026-09-13T22:30:00.000Z"));
  check("22:30Z on the 13th is already the 14th in Berlin", late.dayKey === "2026-09-14" && late.minutes === 30, JSON.stringify(late));
  const a = berlinParts(new Date("2026-10-25T00:30:00.000Z"));
  const b = berlinParts(new Date("2026-10-25T01:30:00.000Z"));
  check("both 02:30s of the fall-back night read 02:30", a.minutes === 150 && b.minutes === 150 && a.dayKey === b.dayKey);
}

console.log("day keys: arithmetic, weekdays, ISO weeks");
{
  check("year rollover", addDays("2026-12-31", 1) === "2027-01-01");
  check("February back-step", addDays("2026-03-01", -1) === "2026-02-28");
  check("days across the DST switch stay whole", daysBetween("2026-10-24", "2026-10-26") === 2);
  check("14.09.2026 is a Monday", weekdayIndex("2026-09-14") === 0);
  check("13.09.2026 is a Sunday", weekdayIndex("2026-09-13") === 6);
  check("a Sunday belongs to the week before", mondayOf("2026-09-13") === "2026-09-07");
  check("a Monday is its own week start", mondayOf("2026-09-14") === "2026-09-14");
  check("KW 38 for 14.09.2026", isoWeek("2026-09-14") === 38, String(isoWeek("2026-09-14")));
  check("01.01.2026 (Thu) is KW 1", isoWeek("2026-01-01") === 1);
  check("01.01.2027 (Fri) is still KW 53 of 2026", isoWeek("2027-01-01") === 53, String(isoWeek("2027-01-01")));
  check("04.01.2027 is KW 1", isoWeek("2027-01-04") === 1);
}

/* ── module identity & colour ─────────────────────────────────────────── */
console.log("moduleKey: group suffixes share a module");
{
  check("(Gruppe A) and (Gruppe B) fold together", moduleKey("Statistik-Übung (Gruppe B)") === moduleKey("Statistik-Übung (Gruppe A)"));
  check("case and spacing fold", moduleKey("  Methodenlehre   I ") === moduleKey("methodenlehre i"));
  check("different modules stay apart", moduleKey("Statistik I") !== moduleKey("Statistik II"));
  check("an all-bracket title keeps a non-empty key", moduleKey("(ohne Titel)") === "(ohne titel)");
}

console.log("eventInfo: the TraiNex export's strings (shapes from the first real sync, names invented)");
{
  const ADDRESS = "HMU Hochschule Musterstadt // Lindenstraße 5 // 12345 Musterstadt";
  const BOILER = "Aktuelle Termine immer im TraiNex prüfen.";
  const tx = (title: string, location: string, description: string): ScheduleEvent =>
    ({ id: "tx", uid: "tx", start: "2026-10-08T09:30:00.000Z", end: "2026-10-08T11:00:00.000Z", title, location, description });
  const room = "B1/2 - großer Seminarraum (Rosengartenhof, Rosengartenhof 16)";

  const seminar = eventInfo(tx(
    `M24 Statistik I/Seminar - ${room} - t00_abc01`,
    `${room} - ${ADDRESS}`,
    `M24 Statistik I/Seminar - ${room} - Psychologie (EF_P WS 2026-2)/Erika  Muster  ab 11:30  Uhr - ${BOILER}`,
  ), 690);
  check("code, name and kind come apart",
    seminar.code === "M24" && seminar.name === "Statistik I" && seminar.shortName === "Statistik I" && seminar.kind === "Seminar", JSON.stringify(seminar));
  check("room and building, without the university's address",
    seminar.room === "B1/2 - großer Seminarraum" && seminar.building === "Rosengartenhof, Rosengartenhof 16" && seminar.roomShort === "B1/2 · Rosengartenhof" && !seminar.roomMissing);
  check("the lecturer is read with spacing folded; everything else was redundant",
    seminar.lecturer === "Erika Muster" && seminar.note === null, JSON.stringify([seminar.lecturer, seminar.note]));

  const slash = eventInfo(tx(
    "M9 Mathematik/ Lineare Algebra u. Analysis/Vorlesung - V01/02 (Lindenstraße) - t00_abc01",
    `V01/02 (Lindenstraße) - ${ADDRESS}`,
    `M9 Mathematik/ Lineare Algebra u. Analysis/Vorlesung - V01/02 (Lindenstraße) - Psychologie (EF_P WS 2026-2)/Prof. Dr.  Max Beispiel  ab 11:30  Uhr - ${BOILER}`,
  ), 690);
  check("a slash inside the module name stays in the name; the kind is the last slash-word",
    slash.code === "M9" && slash.name === "Mathematik / Lineare Algebra u. Analysis" && slash.kind === "Vorlesung", JSON.stringify(slash));
  check("…a block shows the part before the slash", slash.shortName === "Mathematik");
  check("a slash inside a room code survives", slash.room === "V01/02" && slash.building === "Lindenstraße" && slash.roomShort === "V01/02 · Lindenstraße");
  check("academic titles stay with the lecturer", slash.lecturer === "Prof. Dr. Max Beispiel", String(slash.lecturer));

  const bare = eventInfo(tx("M24 Statistik I/Vorlesung - t00_abc01", `- ${ADDRESS}`,
    `M24 Statistik I/Vorlesung - Psychologie (EF_P WS 2026-2)/Erika Muster  ab 08:00 Uhr - ${BOILER}`), 480);
  check("an address-only location means the portal names no room",
    bare.room === null && bare.building === null && bare.roomShort === null && bare.roomMissing, JSON.stringify(bare));
  check("…while name, kind and lecturer still come through",
    bare.name === "Statistik I" && bare.kind === "Vorlesung" && bare.lecturer === "Erika Muster" && bare.note === null);

  const extra = eventInfo(tx(`M25 Forschungsmethodik I/Seminar - ${room} - t00_abc01`, `${room} - ${ADDRESS}`,
    `M25 Forschungsmethodik I/Seminar - ${room} - Raumänderung beachten - Psychologie (EF_P WS 2026-2)/Erika Muster ab 13:45 Uhr - ${BOILER}`), 840);
  check("anything new in the description survives as the note — a start time that disagrees too",
    extra.note === "Raumänderung beachten - ab 13:45 Uhr", String(extra.note));

  const plain: ScheduleEvent = { id: "p", uid: "p", start: "2026-09-14T06:15:00.000Z", end: null, title: "Statistik - Wiederholung", location: "Raum E.02", description: "Zeile 1\nZeile 2" };
  const p = eventInfo(plain, 495);
  check("an unfamiliar title is kept whole and its description untouched",
    p.name === "Statistik - Wiederholung" && p.code === null && p.kind === null && p.lecturer === null && p.note === "Zeile 1\nZeile 2", JSON.stringify(p));
  check("…and a plain location is simply the room", p.room === "Raum E.02" && p.building === null && p.roomShort === "Raum E.02" && !p.roomMissing);
  check("an exam's kind is told from a lecture's (it is written in full ink)", ["Klausur", "Nachklausur", "Prüfung", "Exam"].every((k) => isExamKind(k))
    && !["Vorlesung", "Seminar", "Übung", "Tutorium"].some((k) => isExamKind(k)) && !isExamKind(null));
  check("without a code, only a known kind splits off", eventInfo({ ...plain, title: "Mathe/Physik - t00_abc01" }, 495).name === "Mathe/Physik");
  check("no location at all is not a missing room", !eventInfo({ ...plain, location: "" }, 495).roomMissing);

  check("one module code is one module, whatever the kind or room",
    new Set([`M24 Statistik I/Vorlesung - B2 - Seminarraum 2 (Rosengartenhof, Rosengartenhof 16) - t00_abc01`, `M24 Statistik I/Seminar - ${room} - t00_abc01`, "M24 Statistik I/Vorlesung - t00_abc01"].map(moduleKey)).size === 1);
  check("different codes stay apart", moduleKey("M24 Statistik I/Seminar - t00_abc01") !== moduleKey("M25 Forschungsmethodik I/Seminar - t00_abc01"));
  const six = ["M1", "M3", "M5", "M8", "M24", "M25"].map((c) => moduleKey(`${c} Modul/Vorlesung - t00_abc01`));
  check("six modules, six colours", new Set(assignSlots(six).values()).size === 6);
}

console.log("assignSlots: distinct, deterministic, and moving only on collision");
{
  const eight = ["a", "b", "c", "d", "e", "f", "g", "h"].map((x) => `Modul ${x}`);
  const slots = assignSlots(eight);
  const used = new Set(slots.values());
  check("8 modules get 8 different colours", used.size === 8 && [...used].every((s) => s >= 1 && s <= PALETTE_SIZE));
  const again = assignSlots([...eight].reverse().concat(eight[0]));
  check("input order and duplicates change nothing", eight.every((k) => slots.get(k) === again.get(k)));
  const many = assignSlots(Array.from({ length: 13 }, (_, i) => `Kurs ${i}`));
  check("past the palette, slots repeat but stay in range", [...many.values()].every((s) => s >= 1 && s <= PALETTE_SIZE));

  const base = ["Statistik I", "Methodenlehre I", "Allgemeine Psychologie"].map(moduleKey);
  const before = assignSlots(base);
  let moved = 0;
  for (let i = 0; i < 60; i++) {
    const extra = moduleKey(`Einzeltermin ${i}`);
    const after = assignSlots([...base, extra]);
    for (const key of base) {
      if (after.get(key) !== before.get(key)) {
        moved++;
        if (after.get(extra) !== before.get(key)) check(`only a collision may move "${key}"`, false, `extra ${extra}`);
      }
    }
  }
  check(`an added one-off moves a colour only by taking its slot (${moved} of 180 moved)`, moved < 60);
}

console.log("the palette: each theme block of globals.css defines exactly the slots assignSlots hands out");
{
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    .map((m) => ({ selector: m[1].trim().split("\n").pop()?.trim() ?? "", slots: [...m[2].matchAll(/--mod-(\d+)\s*:/g)].map((d) => Number(d[1])) }))
    .filter((b) => b.slots.length > 0);
  const want = Array.from({ length: PALETTE_SIZE }, (_, i) => i + 1).join(",");
  check("the paper and the ink theme both define --mod-N colours",
    blocks.some((b) => b.selector === ":root") && blocks.some((b) => b.selector === '[data-theme="ink"]'), blocks.map((b) => b.selector).join(" · "));
  for (const b of blocks) {
    check(`${b.selector} defines exactly --mod-1…--mod-${PALETTE_SIZE}`, [...b.slots].sort((x, y) => x - y).join(",") === want, `found ${b.slots.join(",")}`);
  }
}

/* ── building the schedule ────────────────────────────────────────────── */
console.log("buildSchedule: timed, all-day, start-only, corrupt and cross-midnight events");
{
  const s = buildSchedule([
    ev("t1", "2026-09-14T06:15:00.000Z", "2026-09-14T07:45:00.000Z"),
    ev("ad", "2026-10-11T22:00:00.000Z", "2026-10-12T22:00:00.000Z", "Klausurwoche"),
    ev("ad2", "2026-10-13T22:00:00.000Z", "2026-10-15T22:00:00.000Z", "Blockseminar"),
    ev("ad3", "2026-10-19T22:00:00.000Z", null, "Tag der offenen Tür"),
    ev("open", "2026-09-15T08:00:00.000Z", null),
    ev("bad", "2026-09-16T08:00:00.000Z", "2026-09-16T07:00:00.000Z"),
    ev("nan", "not-a-date", null),
  ]);
  const t1 = s.timed.get("2026-09-14")?.[0];
  check("08:15–09:45 lands on its Berlin day", t1?.fromMin === 495 && t1?.toMin === 585, JSON.stringify(t1 && { f: t1.fromMin, t: t1.toMin }));
  check("an unparseable start is skipped", s.items.length === 6);
  check("VALUE=DATE (midnight→midnight) is all-day on 12.10.", s.allDay.get("2026-10-12")?.[0]?.event.uid === "ad" && !s.timed.has("2026-10-12"));
  check("a two-day all-day block covers exactly two days (end exclusive)",
    !!s.allDay.get("2026-10-14") && !!s.allDay.get("2026-10-15") && !s.allDay.has("2026-10-16"));
  check("a midnight start with no end is a one-day all-day", s.allDay.get("2026-10-20")?.[0]?.event.uid === "ad3" && !s.allDay.has("2026-10-21"));
  const open = s.timed.get("2026-09-15")?.[0];
  check(`a start-only event is drawn ${DEFAULT_DURATION_MIN} min and keeps endMs null`,
    open?.fromMin === 600 && open?.toMin === 600 + DEFAULT_DURATION_MIN && open.item.endMs === null);
  check("an end before the start is treated as no end", s.timed.get("2026-09-16")?.[0]?.item.endMs === null);
  check("all-day events do not stretch the hour window", s.hours.from === 8 && s.hours.to === 18, JSON.stringify(s.hours));
  check("first/last day span the plan", s.firstDay === "2026-09-14" && s.lastDay === "2026-10-20", `${s.firstDay}..${s.lastDay}`);

  const x = buildSchedule([ev("x", "2026-09-14T21:30:00.000Z", "2026-09-14T23:00:00.000Z")]);
  const d1 = x.timed.get("2026-09-14")?.[0], d2 = x.timed.get("2026-09-15")?.[0];
  check("23:30–01:00 splits at Berlin midnight", d1?.fromMin === 1410 && d1?.toMin === 1440 && d2?.fromMin === 0 && d2?.toMin === 60);
  check("…and the window grows to hold it", x.hours.from === 0 && x.hours.to === 24);
  const m = buildSchedule([ev("m", "2026-09-14T20:00:00.000Z", "2026-09-14T22:00:00.000Z")]);
  check("an end exactly at midnight adds no empty next-day segment", m.timed.has("2026-09-14") && !m.timed.has("2026-09-15"));
  const w = buildSchedule([ev("e", "2026-09-14T05:30:00.000Z", "2026-09-14T06:15:00.000Z"), ev("l", "2026-09-15T17:00:00.000Z", "2026-09-15T18:30:00.000Z")]);
  check("07:30 and 20:30 widen the window to 7–21", w.hours.from === 7 && w.hours.to === 21, JSON.stringify(w.hours));
}

/* ── overlap lanes ────────────────────────────────────────────────────── */
console.log("layoutDay: overlapping events share the width, neighbours do not");
{
  const base = buildSchedule([ev("z", "2026-09-14T06:00:00.000Z", "2026-09-14T07:00:00.000Z")]).items[0];
  const seg = (uid: string, fromMin: number, toMin: number): DaySegment =>
    ({ item: { ...base, event: { ...base.event, uid } }, dayKey: "2026-09-14", fromMin, toMin });
  const byUid = (placed: ReturnType<typeof layoutDay>) => Object.fromEntries(placed.map((p) => [p.item.event.uid, p]));

  const two = byUid(layoutDay([seg("A", 480, 600), seg("B", 540, 660)]));
  check("two overlapping → two lanes", two.A.cols === 2 && two.B.cols === 2 && two.A.col === 0 && two.B.col === 1);
  const chain = byUid(layoutDay([seg("A", 480, 600), seg("B", 540, 660), seg("C", 600, 720)]));
  check("a chain reuses the freed lane", chain.C.col === 0 && chain.A.cols === 2 && chain.C.cols === 2);
  const apart = byUid(layoutDay([seg("A", 480, 540), seg("B", 540, 600)]));
  check("back-to-back events keep full width", apart.A.cols === 1 && apart.B.cols === 1);
  const tiny = byUid(layoutDay([seg("A", 480, 490), seg("B", 495, 540)], 30));
  check("a short event's drawn height still claims a lane", tiny.A.cols === 2 && tiny.B.col === 1);
}

/* ── weeks & navigation ───────────────────────────────────────────────── */
console.log("weeks: visible days, opening week, bounds, related events");
{
  const s = buildSchedule([
    ev("mo", "2026-09-14T06:15:00.000Z", "2026-09-14T07:45:00.000Z"),
    ev("sa", "2026-09-26T07:00:00.000Z", "2026-09-26T09:00:00.000Z"),
    ev("so", "2026-10-04T08:00:00.000Z", "2026-10-04T09:00:00.000Z"),
    ev("fr", "2026-10-09T07:00:00.000Z", "2026-10-09T08:30:00.000Z"),
    ev("late", "2026-10-20T08:00:00.000Z", "2026-10-20T09:00:00.000Z", "Methodenlehre I"),
  ]);
  check("a week with nothing after Thursday shows Mon–Thu",
    weekDays("2026-09-14", s).join(",") === "2026-09-14,2026-09-15,2026-09-16,2026-09-17", weekDays("2026-09-14", s).join(","));
  check("a Friday event adds Friday", weekDays("2026-10-05", s).length === 5);
  check("a Saturday event adds Friday and Saturday — no day is skipped", weekDays("2026-09-21", s).length === 6);
  check("a Sunday event shows the whole week", weekDays("2026-09-28", s).length === 7);
  check("an empty week shows Mon–Thu", weekDays("2026-11-02", s).length === 4);

  check("on Sunday 13.09. with Monday's lecture ahead, open next week", initialWeek(s, "2026-09-13") === "2026-09-14");
  check("mid-week with more to come, stay in this week", initialWeek(s, "2026-09-14") === "2026-09-14");
  check("with nothing left this week, jump to the next event's week", initialWeek(s, "2026-09-15") === "2026-09-21");
  check("with nothing left at all, stay on today's week", initialWeek(s, "2026-11-02") === "2026-11-02");
  check("no events → this week", initialWeek(buildSchedule([]), "2026-09-16") === "2026-09-14");

  const bounds = weekBounds(s, "2026-09-02");
  check("bounds run from this week to the plan's last week", bounds.min === "2026-08-31" && bounds.max === "2026-10-19", JSON.stringify(bounds));

  const series = buildSchedule([1, 2, 3, 4, 5].map((i) => ev(`s${i}`, `2026-10-0${i}T06:00:00.000Z`, `2026-10-0${i}T07:00:00.000Z`, i === 3 ? "Statistik I (Gruppe B)" : "Statistik I"))
    .concat(ev("other", "2026-10-02T09:00:00.000Z", "2026-10-02T10:00:00.000Z", "Methodenlehre I")));
  const second = series.items.find((it) => it.event.uid === "s2")!;
  const next = upcomingOfModule(series, second, Date.parse("2026-09-01T00:00:00.000Z"));
  check("related events: the next three of the same module, other modules excluded",
    next.map((it) => it.event.uid).join(",") === "s3,s4,s5", next.map((it) => it.event.uid).join(","));
  const fromNow = upcomingOfModule(series, second, Date.parse("2026-10-04T12:00:00.000Z"));
  check("…counted from now when the opened event is past", fromNow.map((it) => it.event.uid).join(",") === "s5");
}

/* ── text helpers ─────────────────────────────────────────────────────── */
console.log("splitLinks & relativeDay");
{
  const parts = splitLinks("Zoom: https://uni.example/j/123?pwd=abc. Danach Raum E.02");
  check("a link is cut out without its trailing full stop",
    parts.length === 3 && parts[1].href === "https://uni.example/j/123?pwd=abc" && parts[2].text === ". Danach Raum E.02", JSON.stringify(parts));
  check("only http(s) becomes a link", splitLinks("javascript:alert(1) oder ftp://x.example").every((p) => !p.href));
  check("plain text stays one run", splitLinks("Übungsblatt 1").length === 1);
  check("relative days read naturally",
    relativeDay("2026-09-14", "2026-09-14", true) === "Heute" &&
    relativeDay("2026-09-14", "2026-09-15", true) === "Morgen" &&
    relativeDay("2026-09-14", "2026-09-17", true) === "in 3 Tagen" &&
    relativeDay("2026-09-14", "2026-09-12", false) === "2 days ago");
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall uni-schedule checks passed");
