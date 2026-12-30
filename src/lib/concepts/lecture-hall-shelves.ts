// Hörsaal-Modus and Uni-Portal (docs/concepts-hall.md › "Opening slides"): the portal's files in order — one shelf per
// portal folder (modules by code; inside one, lectures, seminars and exercises numbered newest first, then the rest;
// organisational folders and earlier semesters last), the search over them, the day labels. Every view's order: the
// Uni-Portal's Materialien, the module page's Folien. Materialien also anchors on this term's Stundenplan
// (`hallPlanShelves`). A file's kind: `src/lib/uni/uni-material-kinds.ts`. Pure and client-safe: no React, no DOM, no
// fetch, no database.

import { berlinParts, daysBetween, eventInfo, weekdayIndex, type ScheduleEvent } from "@/lib/uni/uni-schedule";
import { MATERIAL_KINDS, UNFILED_FOLDER, isAsideTitle, isUnread, kindOfSubfolder, titleKindOf, type MaterialKind } from "@/lib/uni/uni-material-kinds";
import type { HallUniMaterial } from "@/lib/concepts/lecture-hall";

/** A timetable slot counts as „now“ from this many minutes before its start until its end. */
export const HALL_SLOT_LEAD_MIN = 45;
/** A timetable module whose newest file is older than this: today's slides are probably not on the portal yet. */
export const HALL_STALE_DAYS = 6;
/** A module with nothing unread whose newest file is older than this moves to „Frühere Module“. */
export const HALL_EARLIER_DAYS = 150;

/** A file's group on its shelf, in shelf order: lecture → seminar → exercise → other. */
export type HallItemGroup = MaterialKind;
/** A portal file as a shelf shows it — the input row with every field it carried, plus `clean` its title without
 *  underscores and the folder's own code, `label` the row text (the topic after the number), `num` its lecture, seminar or
 *  exercise number, `day` the portal date as "YYYY-MM-DD", `key`/`nums` what the search reads. */
export type HallShelfItem<M extends HallUniMaterial = HallUniMaterial> = M & {
  clean: string; label: string; num: number | null; group: HallItemGroup; day: string | null; key: string; nums: number[];
};
/** One portal folder. `name` is the folder verbatim (a uni deck's `module`), `title` the name without code or order number,
 *  `fresh` its unread files (`isUnread`). */
export interface HallShelf<M extends HallUniMaterial = HallUniMaterial> {
  name: string; code: string | null; title: string; kind: "module" | "org"; earlier: boolean;
  groups: { group: HallItemGroup; items: HallShelfItem<M>[] }[]; items: HallShelfItem<M>[];
  fresh: number; latest: HallShelfItem<M> | null; lastDay: string | null;
}
/** A coded Stundenplan event today, in Berlin minutes of the day. */
export interface HallSlot { code: string; startMin: number; endMin: number; kind: string | null }

const COLLATOR = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
const natural = (a: string, b: string) => COLLATOR.compare(a, b);

/* ── titles, keys, dates ── */

/** A portal title as a row shows it: no ".pdf", underscores as spaces, " - " and digit-digit dashes as en dashes, no dash
 *  at either end; an empty result keeps the raw title. */
export const cleanHallTitle = (title: string): string =>
  title.replace(/\.pdf$/i, "").replace(/_+/g, " ").replace(/\s+/g, " ").replace(/ - /g, " – ").replace(/(\d)-(\d)/g, "$1–$2")
    .replace(/^[\s–—-]+|[\s–—-]+$/g, "").trim() || title.trim();

/** Folded for search and series: no accents, lower case, ß→ss, a space between letters and digits, other runs one space,
 *  leading zeros dropped ("EP_VL07" → "ep vl 7"). */
export const hallSearchKey = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss")
    .replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").replace(/[^a-z0-9]+/g, " ").replace(/(^| )0+(\d)/g, "$1$2").trim();

/** The portal's "dd.mm.yyyy" (or "d.m.yy") as "YYYY-MM-DD"; a non-date (31.02.) is null. Never sort on dateText itself. */
export function parseDateText(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?!\d)/);
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]), y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const at = new Date(Date.UTC(y, mo - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
}

/** The words a lecture, seminar or exercise number follows ("VL07", "Seminar 3", "Übungsblatt 2"); matched on the title as
 *  written. */
const SERIES_WORDS = "vl|vo|vorlesung|sitzung|session|lecture|einheit|kapitel|lektion|seminar|foliensatz|folien|übungsblatt|übung|uebungsblatt|uebung|ubung|aufgabenblatt|aufgabe|blatt|tutorium|exercise|sheet|lösung|loesung";
const KEYWORD_NUMBER = new RegExp(`(^|[^\\p{L}])(?:${SERIES_WORDS})[\\s._:#-]*(\\d{1,3})(?!\\d|[.,]\\d)`, "iu");
const SERIES_NUMBER = /(^|[^\d.,])(\d{1,3})(?!\d|[.,]\d)/;
const ISO_DATE = /(?:19|20)\d{2}[\s–-]\d{1,2}[\s–-]\d{1,2}(?!\d)/g;
/** A number that is no topic of its own: a letter suffix, a range or a fraction („1a“, „3–4“, „1/2“), or a bracket. */
const NUMBER_TAIL = /^(?:[a-z](?![\p{L}])|\s*[–+&/-]\s*\d|\s*\))/iu;
/** A title's series number: the one right after a lecture or exercise word (so "WS25_VL01" is 1), else the first 1–3-digit
 *  number that is not part of a year, a date or a decimal. Returns what comes before it (folded), the number, and the rest
 *  without leading separators — empty when the number has a suffix, range or bracket, so the row shows the whole title. */
export function seriesOf(clean: string): { prefix: string; num: number; rest: string } | null {
  const m = KEYWORD_NUMBER.exec(clean) ?? SERIES_NUMBER.exec(clean.replace(ISO_DATE, (d) => " ".repeat(d.length)));
  if (!m) return null;
  const at = m.index + m[0].length - m[2].length;
  const after = clean.slice(at + m[2].length);
  const rest = NUMBER_TAIL.test(after) ? "" : after.replace(/^[\s.:,;–—_-]+/, "").trim();
  return { prefix: hallSearchKey(clean.slice(0, at)), num: Number(m[2]), rest };
}

/* ── folders ── */

const MODULE_CODE = /^([A-ZÄÖÜ]{1,4}) ?(\d{1,3}[a-z]?)(?=[\s:._–—-]|$)/;
const NOT_A_CODE = new Set(["WS", "SS", "KW"]);
/** A folder's leading order number, as the portal numbers its organisational folders: „01.“, „2)“ and — [owner, 2026-11-24]
 *  the real archive's two-level ones — „02.01“, „11.03“ (without it „02.01 Allgemeine Ordnungen“ kept its number in the
 *  title and could pass as a module by a numbered series of its files). Never a date („12.10.2026 Plan“) or a year. */
const ORDERED = /^\d{1,3}(?:[.)]|(?:\.\d{1,3})+[.)]?)\s+/;
/** A folder's module code, the Stundenplan's shape ("M8 Statistik-Modul" → "M8", "WP 3 Methoden" → "WP3"); a semester or
 *  week („WS 26“, „KW 42“), a numbered or mixed-case name → null. */
export function folderCode(name: string): string | null {
  const m = name.trim().match(MODULE_CODE);
  return m && !NOT_A_CODE.has(m[1]) ? `${m[1]}${m[2]}` : null;
}
/** A folder's name without its code or leading order number ("01. Allgemeine Organisation" → "Allgemeine Organisation",
 *  "02.01 Allgemeine Ordnungen" → "Allgemeine Ordnungen"). */
export function shelfTitle(name: string): string {
  const t = name.trim();
  const head = folderCode(t) ? t.match(/^[A-ZÄÖÜ]{1,4} ?\d{1,3}[a-z]?[\s:._–—-]*/) : t.match(ORDERED);
  return t.slice(head?.[0].length ?? 0).trim() || t;
}
/** A title cleaned and freed of its folder's own code ("M8_VL03_Varianz" in "M8 …" → "VL03 Varianz"); the hall header too. */
export function hallTitle(title: string, folderName: string): string {
  const clean = cleanHallTitle(title);
  const code = folderCode(folderName);
  const parts = code?.match(/^(\D+)(\d.*)$/);
  if (!parts) return clean;
  return clean.replace(new RegExp(`^${parts[1]} ?0*${parts[2]}(?=[\\s:._–—-])[\\s:._–—-]*`, "i"), "").trim() || clean;
}

const GROUP_WORDS: Record<HallItemGroup, string> = {
  lecture: "vorlesung vl lecture", seminar: "seminar", exercise: "ubung ubungsblatt exercise", other: "",
};

const byDay = (a: HallShelfItem, b: HallShelfItem) => (b.day ?? "").localeCompare(a.day ?? "") || natural(a.clean, b.clean);
const byNumber = (a: HallShelfItem, b: HallShelfItem) => (b.num ?? -1) - (a.num ?? -1) || byDay(a, b);

/** `planCode`: the Stundenplan module the folder joins (`hallPlanShelves`) — its code stands in for a missing one, and such
 *  a shelf is never „earlier“. */
function shelfOf<M extends HallUniMaterial>(name: string, files: readonly M[], today: string, planCode: string | null): HallShelf<M> {
  const code = folderCode(name) ?? planCode;
  // A file's kind by its words: the archive subfolder („Seminar“) wins over the title („VL 3“, „Übungsblatt 2“).
  const parsed = files.map((m) => {
    const clean = hallTitle(m.title, name);
    return { m, clean, s: seriesOf(clean), word: kindOfSubfolder(m.subfolder ?? "") ?? titleKindOf(clean) };
  });
  const size = new Map<string, number>();
  const numbers = new Map<string, Set<number>>();
  for (const { s, word } of parsed) {
    if (!s || word !== null || isAsideTitle(s.prefix)) continue;
    size.set(s.prefix, (size.get(s.prefix) ?? 0) + 1);
    numbers.set(s.prefix, (numbers.get(s.prefix) ?? new Set<number>()).add(s.num));
  }
  // In a folder without any lecture word, a numbered series („Bio-Psych 01…07“) is the lectures — with ≥ 2 members of
  // ≥ 2 different numbers (a shared „WS25“ is no series; a seminar or exercise file never joins one), never in an
  // order-numbered code-less folder („2. Mentoring“ stays organisational).
  const worded = parsed.some((p) => p.word === "lecture");
  const fallback = !worded && (code !== null || !ORDERED.test(name.trim()))
    ? [...size].filter(([p, n]) => n >= 2 && (numbers.get(p)?.size ?? 0) >= 2)
      .sort((a, b) => b[1] - a[1] || natural(a[0], b[0]))[0]?.[0]
    : undefined;
  const groupOf = (p: (typeof parsed)[number]): HallItemGroup =>
    p.word ?? (p.s && fallback !== undefined && p.s.prefix === fallback ? "lecture" : "other");
  // An order-numbered code-less folder („01. Organisation“) counts only numbered lectures or seminars („VL 1“, „Seminar 2“),
  // never „Folien Einführungsveranstaltung“ or „Seminarplan WS 26“.
  const strict = code === null && ORDERED.test(name.trim());
  const taught = parsed.filter((p) => {
    const g = groupOf(p);
    return (g === "lecture" || g === "seminar") && (!strict || KEYWORD_NUMBER.test(p.clean));
  }).length;
  // files the portal's page named no folder for are never a module, whatever they are called
  const kind: HallShelf["kind"] = name !== UNFILED_FOLDER && (code !== null || taught >= 2) ? "module" : "org";
  // An organisational folder holds no lectures: every file there is „Sonstiges“.
  const items: HallShelfItem<M>[] = parsed.map((p) => {
    const group = kind === "org" ? "other" : groupOf(p);
    const series = group === "other" ? null : p.s;
    return {
      ...p.m, clean: p.clean, group, num: series?.num ?? null, label: series?.rest || p.clean, day: parseDateText(p.m.dateText),
      key: hallSearchKey(`${p.m.title} ${p.m.filename ?? ""} ${p.clean} ${p.m.folderName} ${p.m.subfolder ?? ""} ${GROUP_WORDS[group]}`),
      nums: hallSearchKey(p.clean).split(" ").filter((w) => /^\d+$/.test(w)).map(Number),
    };
  });
  const groups = MATERIAL_KINDS
    .map((group) => ({ group, items: items.filter((i) => i.group === group).sort(group === "other" ? byDay : byNumber) }))
    .filter((g) => g.items.length > 0);
  const lastDay = items.reduce<string | null>((d, i) => (i.day && (!d || i.day > d) ? i.day : d), null);
  const fresh = items.filter(isUnread).length;
  return {
    name, code, title: shelfTitle(name), kind, groups, items: groups.flatMap((g) => g.items), fresh, lastDay,
    latest: groups.find((g) => g.group === "lecture")?.items[0] ?? [...items].sort(byDay)[0] ?? null,
    earlier: planCode === null && kind === "module" && fresh === 0 && lastDay !== null && daysBetween(lastDay, today) > HALL_EARLIER_DAYS,
  };
}

/** The fixed shelf order: current modules (coded by code — M5 < M8 < M24 —, then code-less by title), earlier modules the
 *  same way, organisational folders by their verbatim name ("01." < "2." < "10." < "Allgemein"). */
const shelfOrder = (a: HallShelf, b: HallShelf) =>
  Number(a.kind === "org") - Number(b.kind === "org") || Number(a.earlier) - Number(b.earlier)
  || Number(a.code === null) - Number(b.code === null)
  || (a.kind === "module" ? natural(a.code ?? a.title, b.code ?? b.title) : 0) || natural(a.name, b.name);

function shelvesOf<M extends HallUniMaterial>(materials: readonly M[], today: string, planCode: (folder: string) => string | null): HallShelf<M>[] {
  const byFolder = new Map<string, M[]>();
  for (const m of materials) byFolder.set(m.folderName, [...(byFolder.get(m.folderName) ?? []), m]);
  let shelves = [...byFolder].map(([name, files]) => shelfOf(name, files, today, planCode(name)));
  const modules = shelves.filter((s) => s.kind === "module");
  if (modules.length > 0 && modules.every((s) => s.earlier)) shelves = shelves.map((s) => ({ ...s, earlier: false }));
  return shelves.sort(shelfOrder);
}

/** The portal's files as shelves, in a fixed order (they never move by activity; `shelfOrder`). Never every module
 *  earlier. Rows keep every field they came with (generic over the row). */
export function hallShelves<M extends HallUniMaterial>(materials: readonly M[], today: string): HallShelf<M>[] {
  return shelvesOf(materials, today, () => null);
}

/* ── the Stundenplan (Materialien) ── */

/** A coded module of this term's Stundenplan: its code as the plan writes it ("M24"), its name ("Statistik I") and the name
 *  up to " / " (`src/lib/uni/uni-schedule.ts › eventInfo`). */
export interface HallPlanModule { code: string; name: string; shortName: string }
/** A Materialien row: `portalFolder` is set when the file shows under the card of the plan module its subfolder names, and
 *  is then its real portal folder (`folderName` being the card's). */
export type HallPlacedMaterial<M extends HallUniMaterial> = M & { portalFolder?: string };

/** Codes compare without spaces and case ("M 24" = "m24"). */
const codeKey = (code: string) => code.replace(/\s+/g, "").toLowerCase();

/** This term's coded Stundenplan modules (the panel's events), one per code in code order, each named by its latest event.
 *  A code-less event, a semester or a week („WS 26“, „KW 42“) anchors nothing. */
export function hallPlanModules(events: readonly ScheduleEvent[]): HallPlanModule[] {
  const byCode = new Map<string, HallPlanModule & { at: string }>();
  for (const e of events) {
    const { code, name, shortName } = eventInfo(e, 0);
    if (!code || NOT_A_CODE.has(code.match(/^[A-Z]+/)?.[0] ?? "")) continue;
    const had = byCode.get(codeKey(code));
    if (!had || e.start >= had.at) byCode.set(codeKey(code), { code, name, shortName, at: e.start });
  }
  return [...byCode.values()].map(({ code, name, shortName }) => ({ code, name, shortName })).sort((a, b) => natural(a.code, b.code));
}

/** The plan module a folder or subfolder name stands for: by its leading code (a coded name never joins by words); else the
 *  one module whose name or short name it holds as whole words („Seminar Statistik I“) or opens with its own („Statistik“
 *  for „Statistik I“). No module or two → null. */
function planModuleOf(text: string, plan: readonly HallPlanModule[]): HallPlanModule | null {
  const code = folderCode(text);
  if (code) return plan.find((p) => codeKey(p.code) === codeKey(code)) ?? null;
  const fold = hallSearchKey(shelfTitle(text));
  if (!fold) return null;
  const hits = plan.filter((p) => [p.name, p.shortName].map(hallSearchKey)
    .some((n) => n !== "" && (` ${fold} `.includes(` ${n} `) || ` ${n} `.startsWith(` ${fold} `))));
  return hits.length === 1 ? hits[0] : null;
}

/** Materialien on this term's Stundenplan (owner, 2026-11-01: „bei Uni-Materialien fehlt Statistik“): every plan module has
 *  its card. A folder joins the module it stands for (`planModuleOf`): it shows the plan's code where it has none, and is a
 *  current module, never „earlier“ or organisational. A file of a folder that joins none, whose subfolder stands for a
 *  module, shows on that module's card (its first joined folder's, else one named „<code> <name>“; `portalFolder` keeps the
 *  real folder). A module nothing joins is a card without files in its code place. `hallShelves` otherwise, and exactly
 *  that without a plan. */
export function hallPlanShelves<M extends HallUniMaterial>(materials: readonly M[], today: string, plan: readonly HallPlanModule[]): HallShelf<HallPlacedMaterial<M>>[] {
  if (plan.length === 0) return hallShelves(materials, today);
  const joins = new Map<string, HallPlanModule | null>();
  for (const name of [...new Set(materials.map((m) => m.folderName))].sort(natural)) joins.set(name, planModuleOf(name, plan));
  const home = new Map<string, string>();
  for (const [name, p] of joins) if (p && !home.has(codeKey(p.code))) home.set(codeKey(p.code), name);
  const placed = materials.map((m): HallPlacedMaterial<M> => {
    const p = joins.get(m.folderName) ? null : planModuleOf(m.subfolder ?? "", plan);
    if (!p) return m;
    if (!home.has(codeKey(p.code))) home.set(codeKey(p.code), `${p.code} ${p.name}`);
    return { ...m, folderName: home.get(codeKey(p.code)) ?? m.folderName, portalFolder: m.folderName };
  });
  const planCodes = new Map<string, string>();
  for (const [name, p] of joins) if (p) planCodes.set(name, p.code);
  for (const p of plan) { const name = home.get(codeKey(p.code)); if (name) planCodes.set(name, p.code); }
  const absent = plan.filter((p) => !home.has(codeKey(p.code))).map((p): HallShelf<HallPlacedMaterial<M>> => ({
    name: `${p.code} ${p.name}`, code: p.code, title: p.name, kind: "module", earlier: false, groups: [], items: [], fresh: 0, latest: null, lastDay: null,
  }));
  return [...shelvesOf(placed, today, (name) => planCodes.get(name) ?? null), ...absent].sort(shelfOrder);
}

/** A file of the Materialien drawer „Organisatorisches“: `folder` its shelf's title, `day` its portal date. */
export interface HallOrgSource { did: string; folder: string; day: string | null }
/** The files of every organisational shelf on this term's Stundenplan (`hallPlanShelves`), in shelf and row order — what
 *  the drawer shows, and what its one NotebookLM notebook reads (owner 2026-11-25: „all the organisational stuff into a
 *  single notebook“; `src/lib/uni/uni-notebook.ts › resolveOrgTarget`). The server and the panel read the same rows and
 *  the same Stundenplan window, so both name the same files. */
export function hallOrgSources(materials: readonly HallUniMaterial[], events: readonly ScheduleEvent[], today: string): HallOrgSource[] {
  return hallPlanShelves(materials, today, hallPlanModules(events))
    .filter((s) => s.kind === "org")
    .flatMap((s) => s.items.map((i) => ({ did: i.did, folder: s.title, day: i.day })));
}

/** The shelves with only the rows the query finds, in shelf, group and row order. Every token must hit: a bare number
 *  equals a number of the row's own title ("1" never finds 10), a letters+digits token is a word-bounded phrase ("m8",
 *  "vl07"), anything else a substring ("entwicklung" finds „Sprachentwicklung“). */
export function filterShelves<M extends HallUniMaterial>(shelves: readonly HallShelf<M>[], query: string): HallShelf<M>[] {
  const tokens = query.trim().split(/\s+/).map(hallSearchKey).filter(Boolean);
  if (tokens.length === 0) return [...shelves];
  const byWords = (i: HallShelfItem<M>) => tokens.every((t) =>
    /^\d+$/.test(t) ? i.nums.includes(Number(t)) : /\d/.test(t) ? ` ${i.key} `.includes(` ${t} `) : i.key.includes(t));
  // Nothing by the word rules: a word still being typed („vl0“ on the way to „vl07“) or a pasted file name fragment
  // („EP_VL07_Sprach“) is looked for as plain text in the title, the file name and the folder.
  const compact = compactKey(query);
  const byText = (i: HallShelfItem<M>) => compact !== "" && compactKey(`${i.title} ${i.filename ?? ""} ${i.folderName}`).includes(compact);
  const keep = (hit: (i: HallShelfItem<M>) => boolean) => shelves.flatMap((s) => {
    const groups = s.groups.map((g) => ({ ...g, items: g.items.filter(hit) })).filter((g) => g.items.length > 0);
    return groups.length > 0 ? [{ ...s, groups, items: groups.flatMap((g) => g.items) }] : [];
  });
  const words = keep(byWords);
  return words.length > 0 ? words : keep(byText);
}

/** Folded to letters and digits only, zeros kept ("EP_VL07_Sprach" → "epvl07sprach"): the search's plain-text fallback. */
const compactKey = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "");

/* ── days ── */

export const berlinDayOf = (iso: string) => berlinParts(Date.parse(iso)).dayKey;
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// Hand-written, so the server and every browser print the same text (no ICU difference, no hydration mismatch).
const MONTHS_DE = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG_DE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const MONTHS_LONG_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS_DE = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const WEEKDAYS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "heute" / "gestern" / "morgen", else "13. Okt." ("13 Oct"), with the year when it is not this year's; "" for no day. */
export function hallDayLabel(day: string | null, today: string, de: boolean): string {
  if (!day) return "";
  const ago = daysBetween(day, today);
  if (ago === 0) return de ? "heute" : "today";
  if (ago === 1) return de ? "gestern" : "yesterday";
  if (ago === -1) return de ? "morgen" : "tomorrow";
  const [y, m, d] = day.split("-").map(Number);
  const year = day.slice(0, 4) === today.slice(0, 4) ? "" : ` ${y}`;
  return de ? `${d}. ${MONTHS_DE[m - 1]}${year}` : `${d} ${MONTHS_EN[m - 1]}${year}`;
}
/** The module index's date line: "Montag, 19. Oktober" / "Monday, 19 October". */
export function hallDateLine(today: string, de: boolean): string {
  const [, m, d] = today.split("-").map(Number);
  const w = weekdayIndex(today);
  return de ? `${WEEKDAYS_DE[w]}, ${d}. ${MONTHS_LONG_DE[m - 1]}` : `${WEEKDAYS_EN[w]}, ${d} ${MONTHS_LONG_EN[m - 1]}`;
}
