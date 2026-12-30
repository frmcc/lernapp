// concepts · the Obsidian export's vault: note names, links, his own part of a note, and the start, timeline and module notes (pure)
/**
 * The owner's ask (2026-11-26): everything he studies in Konzept-Lernen as a tree of notes in his Obsidian vault, so
 * Obsidian's graph draws it — semester → module → lecture → concept, plus the links `obsidian-links.ts` lets through —
 * with a timeline of what was taught when. This file knows the vault's shape; `obsidian-notes.ts` writes a lecture's and
 * a concept's note, `obsidian-export.ts` reads the database, `scripts/sync-obsidian.ts` writes the files on his Mac.
 *
 *   <root>/Lernen · Start.md                                   what this folder is, how to colour the graph
 *   <root>/Lernen · Zeitleiste.md                              semester → calendar week → lectures and exams
 *   <root>/3. Semester/Statistik II/Statistik II.md            the module (a „folder note“)
 *   <root>/3. Semester/Statistik II/VL 03 · Titel/VL 03 · Titel.md   the lecture
 *   <root>/3. Semester/Statistik II/VL 03 · Titel/Standardfehler.md  one note per concept
 *
 * Rules that hold the vault together:
 * - Every note's file name is unique in the whole export (ignoring case: his Mac's disk does), so a plain `[[Name]]` finds
 *   it. The older note keeps the plain name; a later one of the same name gets its module, then its lecture, in brackets.
 * - A note carries `lernen_id` — the row it stands for. The sync follows that id when a name changes.
 * - Below `obsidian-user-part.ts › USER_MARK` a note is his: the sync never touches that part. Above it everything is rewritten.
 * - Nothing here changes from day to day unless he studied or uploaded: no „today“, no predicted recall, no timestamp —
 *   an unchanged note is not written again.
 */
import { label, moduleLabel, type LabelText } from "@/lib/concepts/concept-labels";
import type { MemoryStateView } from "@/lib/concepts/library-views";
import { USER_MARK } from "@/lib/concepts/obsidian-user-part";

// SECTIONS (grep "^// §"): §1 shapes · §2 words · §3 names and paths · §4 markdown · §5 closing a note · §6 dates · §7 the three root notes

// §1 shapes
/** One file of the export: its path under the export's folder, the row it stands for, its text. */
export interface VaultFile { path: string; id: string; body: string }
export type MemoryState = MemoryStateView["state"];
export interface VaultExam { label: string; day: string }
export interface VaultModule {
  key: string; semester: number; name: string; code: string; exams: VaultExam[];
  /** His Kern concepts of the module by the state of their core row. */
  kern: Record<MemoryState, number>;
}
export interface VaultLecture {
  id: string; moduleKey: string;
  /** „VL n“: the n-th upload of its module in his order. */
  no: number; title: string; summary: string;
  /** The Berlin day of its upload in his order ("yyyy-mm-dd") and the instant, for ties. */
  day: string; order: number; kern: number; concepts: number;
}
export interface VaultConcept { id: string; lectureId: string; name: string; kern: boolean; born: number }
export interface VaultWorld { de: boolean; modules: VaultModule[]; lectures: VaultLecture[]; concepts: VaultConcept[] }
/** Where a note lives: `dir` under the export's folder ("" = in it), `base` = its file name without ".md". */
export interface NoteRef { base: string; dir: string }
export interface VaultNames { start: NoteRef; timeline: NoteRef; modules: Map<string, NoteRef>; lectures: Map<string, NoteRef>; concepts: Map<string, NoteRef> }

// §2 words
export const VAULT_TEXT = {
  start: { de: "Lernen · Start", en: "Learning · Start" },
  timeline: { de: "Lernen · Zeitleiste", en: "Learning · Timeline" },
  semester: { de: "{n}. Semester", en: "Semester {n}" },
  lecture: { de: "VL", en: "Lecture" },
  tagRoot: { de: "lernen", en: "learning" },
  tagConcept: { de: "konzept", en: "concept" },
  tagKern: { de: "kern", en: "core" },
  tagLecture: { de: "vorlesung", en: "lecture" },
  tagModule: { de: "modul", en: "module" },
  notes: { de: "Meine Notizen", en: "My notes" },
  lectures: { de: "Vorlesungen", en: "Lectures" },
  exam: { de: "Klausur", en: "Exam" },
  exams: { de: "Klausuren", en: "Exams" },
  kernState: { de: "Stand der Kern-Konzepte", en: "Where the core concepts stand" },
  week: { de: "KW {n}", en: "Week {n}" },
  uploaded: { de: "hochgeladen am {d}", en: "uploaded {d}" },
  counts: { de: "{k} Kern · {c} Konzepte", en: "{k} core · {c} concepts" },
  none: { de: "Noch nichts hochgeladen.", en: "Nothing uploaded yet." },
} as const satisfies Record<string, LabelText>;
export const say = (key: keyof typeof VAULT_TEXT, de: boolean, vars: Record<string, string | number> = {}): string =>
  Object.entries(vars).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), de ? VAULT_TEXT[key].de : VAULT_TEXT[key].en);

/** The state a tag and a property name: ASCII, one word (`lernen/sitzt`). */
export const STATE_TAG: Record<MemoryState, LabelText> = {
  new: { de: "neu", en: "new" }, learning: { de: "lernt", en: "learning" }, secure: { de: "sitzt", en: "secure" },
  lapsed: { de: "falsch", en: "missed" }, dormant: { de: "ruht", en: "dormant" },
};
export const STATES: readonly MemoryState[] = ["secure", "learning", "lapsed", "new", "dormant"];
export const tag = (de: boolean, ...parts: string[]): string => [say("tagRoot", de), ...parts].join("/");

// §3 names and paths
/** Characters a file name must not hold: the file systems' (\ / : * ? " < > |) and Obsidian's link syntax (# ^ [ ]). */
const FORBIDDEN = /[\\/:*?"<>|#^[\]\u0000-\u001f]/g;
export const NAME_MAX = 110;

/** A text as a file name: forbidden characters become spaces, no leading dot, no trailing dot or space, ≤ `NAME_MAX`. */
export function noteName(raw: string, fallback: string): string {
  const clean = raw.normalize("NFC").replace(FORBIDDEN, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").trim();
  const cut = [...clean].slice(0, NAME_MAX).join("").replace(/[. ]+$/, "");
  return cut || fallback;
}
export const pathOf = (r: NoteRef): string => (r.dir ? `${r.dir}/${r.base}.md` : `${r.base}.md`);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const two = (n: number) => String(n).padStart(2, "0");

/** A module's lectures in his order: „VL n“, then the upload's time, then the id. */
export function lecturesOf(world: VaultWorld, moduleKey: string): VaultLecture[] {
  return world.lectures.filter((l) => l.moduleKey === moduleKey).sort((a, b) => a.no - b.no || a.order - b.order || cmp(a.id, b.id));
}

/**
 * Every note's name and folder. One namespace for the whole export, compared without case: the root notes first, then
 * modules (semester, name), lectures (module, „VL n“), concepts (oldest first — an older note never loses its name to a
 * newer one). A taken name gets a bracket: the module; for a concept then module and lecture; then a running number.
 */
export function vaultNames(world: VaultWorld): VaultNames {
  const { de } = world, taken = new Set<string>();
  const claim = (candidates: string[]): string => {
    for (const c of candidates) if (!taken.has(c.toLowerCase())) { taken.add(c.toLowerCase()); return c; }
    const last = candidates[candidates.length - 1];
    for (let n = 2; ; n++) {
      const c = `${last} ${n}`;
      if (!taken.has(c.toLowerCase())) { taken.add(c.toLowerCase()); return c; }
    }
  };
  const start: NoteRef = { base: claim([say("start", de)]), dir: "" }, timeline: NoteRef = { base: claim([say("timeline", de)]), dir: "" };
  const modules = new Map<string, NoteRef>(), lectures = new Map<string, NoteRef>(), concepts = new Map<string, NoteRef>();
  const moduleOf = new Map(world.modules.map((m) => [m.key, m]));
  for (const m of [...world.modules].sort((a, b) => a.semester - b.semester || cmp(a.name, b.name) || cmp(a.key, b.key))) {
    const name = noteName(m.name, say("tagModule", de)), sem = say("semester", de, { n: m.semester });
    const base = claim([name, `${name} (${sem})`]);
    modules.set(m.key, { base, dir: `${noteName(sem, "S")}/${base}` });
  }
  const lectureOf = new Map(world.lectures.map((l) => [l.id, l]));
  const head = (l: VaultLecture) => `${say("lecture", de)} ${two(l.no)}`;
  for (const m of world.modules) {
    const home = modules.get(m.key) as NoteRef;
    for (const l of lecturesOf(world, m.key)) {
      const name = noteName(`${head(l)} · ${l.title}`, head(l));
      const base = claim([name, noteName(`${name} (${m.name})`, name)]);
      lectures.set(l.id, { base, dir: `${home.dir}/${base}` });
    }
  }
  for (const c of [...world.concepts].sort((a, b) => a.born - b.born || cmp(a.id, b.id))) {
    const l = lectureOf.get(c.lectureId), home = l && lectures.get(l.id);
    if (!l || !home) continue;
    const m = moduleOf.get(l.moduleKey), name = noteName(c.name, say("tagConcept", de));
    const inModule = noteName(`${name} (${m?.name ?? ""})`, name);
    concepts.set(c.id, { base: claim([name, inModule, noteName(`${name} (${m?.name ?? ""} · ${head(l)})`, inModule)]), dir: home.dir });
  }
  return { start, timeline, modules, lectures, concepts };
}

// §4 markdown
/** A stored text inside a note: one line, and nothing in it opens a link (`[[`) or a comment (`%%`, the user mark's syntax). */
export function md(text: string): string {
  return text.replace(/\s+/g, " ").trim().replace(/\[\[/g, "\\[\\[").replace(/%%/g, "%\\%");
}
/** A link to a note; `shown` where the text differs from the file name (the note's real name, forbidden characters and all). */
export function wiki(ref: NoteRef, shown?: string): string {
  const text = shown === undefined ? "" : shown.replace(/\s+/g, " ").trim().replace(/[[\]]/g, "").replace(/\|/g, "¦");
  return text && text !== ref.base ? `[[${ref.base}|${text}]]` : `[[${ref.base}]]`;
}
export type PropertyValue = string | number | boolean | string[] | null;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The properties block: a day stays a bare date (Obsidian reads it as one), any other text is quoted, null is left out. */
export function properties(pairs: readonly (readonly [string, PropertyValue])[]): string {
  const value = (v: Exclude<PropertyValue, null>): string => (Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(", ")}]`
    : typeof v === "string" ? (ISO_DAY.test(v) ? v : JSON.stringify(v)) : String(v));
  return ["---", ...pairs.flatMap(([k, v]) => (v === null ? [] : [`${k}: ${value(v)}`])), "---"].join("\n");
}

// §5 closing a note
/** The generated part of a note, closed by the heading for his notes and the mark his part starts under. */
export function closeNote(lines: readonly string[], de: boolean): string {
  return [...lines, "", `## ${say("notes", de)}`, USER_MARK, ""].join("\n");
}

// §6 dates
const DAY_MS = 86_400_000;
/** "yyyy-mm-dd" as he reads it: 05.11.2026 in German, the ISO date in English. */
export function showDay(iso: string, de: boolean): string {
  const [y, m, d] = iso.split("-");
  return de ? `${d}.${m}.${y}` : iso;
}
/** The ISO week of a day: its number, the year it belongs to, and its Monday and Sunday. */
export function weekOf(iso: string): { year: number; week: number; monday: string; sunday: string } {
  const [y, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d), monday = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY_MS;
  const year = new Date(monday + 3 * DAY_MS).getUTCFullYear(), jan4 = Date.UTC(year, 0, 4);
  const first = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY_MS;
  const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { year, week: 1 + Math.round((monday - first) / (7 * DAY_MS)), monday: isoOf(monday), sunday: isoOf(monday + 6 * DAY_MS) };
}

// §7 the three root notes
/** The graph view's colour groups the sync offers to set (`scripts/sync-obsidian.ts colors`): the hubs, then a concept by
 *  its state — Obsidian colours a note by the first group it matches. `rgb` as Obsidian stores it (0xRRGGBB). */
export function graphGroups(de: boolean): { query: string; rgb: number }[] {
  const of = (part: string, rgb: number) => ({ query: `tag:#${tag(de, part)}`, rgb });
  return [
    of(say("tagModule", de), 0x7c5cff), of(say("tagLecture", de), 0x3b82f6),
    of(label(STATE_TAG, "lapsed", de), 0xe5484d), of(label(STATE_TAG, "learning", de), 0xf5a623), of(label(STATE_TAG, "secure", de), 0x46a758),
    of(label(STATE_TAG, "new", de), 0x8aa0b8), of(label(STATE_TAG, "dormant", de), 0x6b7280),
  ];
}

const START_DE = [
  "Dieser Ordner wird von deiner Lern-App geschrieben: alles aus Konzept-Lernen als Notizen, die Obsidian zu einer Karte verbindet.",
  "",
  "## So ist er aufgebaut",
  "- **Semester → Modul → Vorlesung → Konzept**: jede Ebene ist eine Notiz, die auf die nächste verweist.",
  "- Ein Konzept zeigt seine Karte mit Folienseiten, worauf es aufbaut, wofür es gebraucht wird, womit man es leicht verwechselt — und womit *du* es schon verwechselt hast.",
  "- {timeline} zeigt, was wann dran war.",
  "",
  "## Deine Notizen bleiben",
  "Unter „Meine Notizen“ gehört jede Notiz dir: was du dort schreibst, bleibt bei jedem Abgleich stehen. Alles darüber wird neu geschrieben — dort nichts ändern.",
  "Eigene Notizen außerhalb dieses Ordners fasst der Abgleich nie an. Verlinke von dort einfach mit `[[Name des Konzepts]]`.",
  "",
  "## Die Karte einfärben",
  "Graph-Ansicht öffnen → Zahnrad → „Gruppen“ → je eine Gruppe mit dieser Suche:",
  "- `tag:#{root}/{secure}` grün — sitzt",
  "- `tag:#{root}/{learning}` gelb — lernst du gerade",
  "- `tag:#{root}/{lapsed}` rot — zuletzt falsch",
  "- `tag:#{root}/{module}` und `tag:#{root}/{lecture}` in einer kräftigen Farbe — die Knotenpunkte",
  "- `tag:#{root}/{kern}` — die Kern-Konzepte",
  "So siehst du auf einen Blick, wo die Karte schon sitzt.",
];
const START_EN = [
  "This folder is written by your study app: everything from concept learning as notes that Obsidian joins into a map.",
  "",
  "## How it is laid out",
  "- **Semester → module → lecture → concept**: each level is a note that points to the next.",
  "- A concept shows its card with slide pages, what it builds on, what needs it, what it is easily confused with — and what *you* have confused it with.",
  "- {timeline} shows what was taught when.",
  "",
  "## Your notes stay",
  "Under “My notes” every note is yours: what you write there survives every sync. Everything above is rewritten — change nothing there.",
  "The sync never touches your own notes outside this folder. Link from them with `[[Name of the concept]]`.",
  "",
  "## Colouring the map",
  "Open the graph view → cog → “Groups” → one group per search:",
  "- `tag:#{root}/{secure}` green — secure",
  "- `tag:#{root}/{learning}` yellow — being learned",
  "- `tag:#{root}/{lapsed}` red — missed last time",
  "- `tag:#{root}/{module}` and `tag:#{root}/{lecture}` in a strong colour — the hubs",
  "- `tag:#{root}/{kern}` — the core concepts",
  "That shows at a glance where the map is already secure.",
];

/** The start note: what the folder is, that his notes stay, how to colour the graph, and the modules. */
export function startNote(world: VaultWorld, names: VaultNames): VaultFile {
  const { de } = world;
  const vars: Record<string, string> = {
    timeline: wiki(names.timeline), root: say("tagRoot", de), module: say("tagModule", de), lecture: say("tagLecture", de), kern: say("tagKern", de),
    secure: label(STATE_TAG, "secure", de), learning: label(STATE_TAG, "learning", de), lapsed: label(STATE_TAG, "lapsed", de),
  };
  const intro = (de ? START_DE : START_EN).map((line) => line.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all));
  const modules = [...world.modules].sort((a, b) => a.semester - b.semester || cmp(a.name, b.name));
  const lines = [properties([["lernen", "start"], ["lernen_id", "start"]]), `# ${names.start.base}`, "", ...intro, "", `## ${de ? "Module" : "Modules"}`,
    ...(modules.length ? modules.map((m) => `- ${wiki(names.modules.get(m.key) as NoteRef)} — ${say("semester", de, { n: m.semester })}`) : [say("none", de)])];
  return { path: pathOf(names.start), id: "start", body: closeNote(lines, de) };
}

/** The timeline: per semester the calendar weeks with the lectures uploaded in them and the exams, oldest first. */
export function timelineNote(world: VaultWorld, names: VaultNames): VaultFile {
  const { de } = world, moduleOf = new Map(world.modules.map((m) => [m.key, m]));
  type Entry = { day: string; order: number; line: string };
  const bySemester = new Map<number, Entry[]>();
  const put = (semester: number, e: Entry) => bySemester.set(semester, [...(bySemester.get(semester) ?? []), e]);
  for (const l of world.lectures) {
    const m = moduleOf.get(l.moduleKey), ref = names.lectures.get(l.id), home = m && names.modules.get(m.key);
    if (m && ref && home) put(m.semester, { day: l.day, order: l.order, line: `${wiki(ref)} · ${wiki(home)}` });
  }
  for (const m of world.modules) {
    const home = names.modules.get(m.key) as NoteRef;
    for (const e of m.exams) put(m.semester, { day: e.day, order: Number.MAX_SAFE_INTEGER, line: `**${md(e.label) || say("exam", de)}** ${wiki(home)}` });
  }
  const lines = [properties([["lernen", de ? "zeitleiste" : "timeline"], ["lernen_id", "timeline"]]), `# ${names.timeline.base}`];
  if (!bySemester.size) lines.push("", say("none", de));
  for (const semester of [...bySemester.keys()].sort((a, b) => a - b)) {
    lines.push("", `## ${say("semester", de, { n: semester })}`);
    let open = "";
    for (const e of (bySemester.get(semester) as Entry[]).sort((a, b) => cmp(a.day, b.day) || a.order - b.order || cmp(a.line, b.line))) {
      const w = weekOf(e.day), head = `### ${say("week", de, { n: w.week })} · ${showDay(w.monday, de)} – ${showDay(w.sunday, de)}`;
      if (head !== open) { lines.push("", head); open = head; }
      lines.push(`- ${showDay(e.day, de)} · ${e.line}`);
    }
  }
  return { path: pathOf(names.timeline), id: "timeline", body: closeNote(lines, de) };
}

/** A module's note: its semester and exams, its lectures in his order, and where its Kern concepts stand. */
export function moduleNote(m: VaultModule, world: VaultWorld, names: VaultNames): VaultFile {
  const { de } = world, ref = names.modules.get(m.key) as NoteRef, own = lecturesOf(world, m.key);
  const exams = [...m.exams].sort((a, b) => cmp(a.day, b.day));
  const kern = STATES.filter((s) => m.kern[s] > 0).map((s) => `${m.kern[s]} ${label(STATE_TAG, s, de)}`);
  const lines = [
    properties([["lernen", say("tagModule", de)], ["lernen_id", `module:${m.key}`], ["semester", m.semester], [de ? "klausur" : "exam", exams[0]?.day ?? null], ["tags", [tag(de, say("tagModule", de))]]]),
    `# ${md(moduleLabel(m.code, m.name)) || ref.base}`, "",
    `${say("semester", de, { n: m.semester })} · ${wiki(names.timeline)}`,
    ...(exams.length ? ["", `## ${say("exams", de)}`, ...exams.map((e) => `- ${showDay(e.day, de)} · ${md(e.label) || say("exam", de)}`)] : []),
    "", `## ${say("lectures", de)}`,
    ...(own.length ? own.map((l) => `- ${wiki(names.lectures.get(l.id) as NoteRef)} — ${say("uploaded", de, { d: showDay(l.day, de) })} · ${say("counts", de, { k: l.kern, c: l.concepts })}`) : [say("none", de)]),
    ...(kern.length ? ["", `## ${say("kernState", de)}`, kern.join(" · ")] : []),
  ];
  return { path: pathOf(ref), id: `module:${m.key}`, body: closeNote(lines, de) };
}
