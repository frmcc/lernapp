// concepts · the Obsidian export's lecture note and concept note, from the Bibliothek's own lecture detail (pure)
/**
 * A lecture's files for his vault (`obsidian-vault.ts` has the vault's shape): its own note — the summary, the line of
 * argument, the lecturer's objectives and check questions, the exam hints, its concepts — and one note per concept: the
 * card with its slide pages, the links `obsidian-links.ts` lets through, his own mix-ups, where it stands.
 *
 * Everything shown is what the Bibliothek shows (`concept-lecture-detail.ts › fetchLectureDetail`): no item, no key, no
 * expected answer. A concept's state is its core row's; a concept without one reads its facts' and lists' rows
 * (`conceptStateOf`). Nothing moves from day to day by itself except „sitzt“, which follows the predicted recall as the
 * Bibliothek's dot does.
 */
import { ARGUMENT_STEP_LABEL, DEPTH_LABEL, EDGE_LABEL, FACET_LABEL, KIND_LABEL, MEMORY_STATE_LABEL, label, type LabelText } from "@/lib/concepts/concept-labels";
import type { ConceptDetailView, FactSetView, FactView, LectureDetailView } from "@/lib/concepts/library-views";
import type { MixUp, ShownLink } from "@/lib/concepts/obsidian-links";
import {
  STATE_TAG, closeNote, md, pathOf, properties, say, showDay, tag, wiki,
  type MemoryState, type NoteRef, type VaultFile, type VaultLecture, type VaultModule, type VaultNames,
} from "@/lib/concepts/obsidian-vault";

const WORDS = {
  argument: { de: "Roter Faden", en: "Line of argument" },
  objectives: { de: "Lernziele des Dozenten", en: "The lecturer's objectives" },
  questions: { de: "Prüffragen des Dozenten", en: "The lecturer's check questions" },
  hints: { de: "Klausurhinweise", en: "Exam hints" },
  kern: { de: "Kern-Konzepte", en: "Core concepts" },
  others: { de: "Weitere Konzepte", en: "Other concepts" },
  read: { de: "Gelesen: {a} von {b} Folien mit Inhalt · {f} geprüfte Fakten", en: "Read: {a} of {b} slides with content · {f} checked facts" },
  page: { de: "S.", en: "p." },
  card: { de: "Karte", en: "Card" },
  unbuilt: { de: "Die Karte ist noch nicht gebaut.", en: "The card is not built yet." },
  facts: { de: "Fakten", en: "Facts" },
  keyPoints: { de: "Kernpunkte", en: "Key points" },
  example: { de: "Beispiel", en: "Worked example" },
  links: { de: "Zusammenhänge", en: "Connections" },
  buildsOn: { de: "Baut auf", en: "Builds on" },
  neededFor: { de: "Wird gebraucht für", en: "Needed for" },
  confused: { de: "Leicht zu verwechseln mit", en: "Easily confused with" },
  difference: { de: "Unterschied", en: "difference" },
  same: { de: "Dasselbe Konzept", en: "Same concept" },
  mixedUp: { de: "Von dir verwechselt mit", en: "You mixed it up with" },
  times: { de: "{n}×, zuletzt {d}", en: "{n}×, last {d}" },
  alsoIn: { de: "Kommt auch vor in", en: "Also appears in" },
  state: { de: "Dein Stand", en: "Where you stand" },
  memory: { de: "Gedächtnis", en: "Memory" },
  next: { de: "nächste Wiederholung {d}", en: "next review {d}" },
  last: { de: "zuletzt geübt {d}", en: "last practised {d}" },
  depth: { de: "Tiefe", en: "Depth" },
  depthOf: { de: "{a} von {b}", en: "{a} of {b}" },
  depthNone: { de: "noch nicht begonnen", en: "not started yet" },
  missed: { de: "zuletzt falsch", en: "missed last time" },
} as const satisfies Record<string, LabelText>;
const word = (key: keyof typeof WORDS, de: boolean, vars: Record<string, string | number> = {}): string =>
  Object.entries(vars).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), de ? WORDS[key].de : WORDS[key].en);
const pages = (list: readonly number[], de: boolean): string => {
  const own = [...new Set(list.filter((p) => p > 0))].sort((a, b) => a - b);
  return own.length ? ` *(${word("page", de)} ${own.join(", ")})*` : "";
};
const cmpDay = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);

/** What a lecture's notes need beside its detail. */
export interface LectureContext {
  de: boolean; lecture: VaultLecture; module: VaultModule; names: VaultNames;
  /** A concept's real name (a note's file name may differ: forbidden characters, a bracket). */
  nameOf: (conceptId: string) => string | undefined;
  /** Per concept of the lecture: the links to show and his own mix-ups. */
  links: ReadonlyMap<string, readonly ShownLink[]>;
  mixUps: ReadonlyMap<string, readonly MixUp[]>;
}

/** A concept's state: its core row's; without one, its facts' and lists' rows — any missed → missed, all secure → secure,
 *  anything under way → learning, only new ones → new, none (or only resting ones) → dormant. */
export function conceptStateOf(c: Pick<ConceptDetailView, "id" | "memory">, facts: readonly FactView[], sets: readonly FactSetView[]): MemoryState {
  if (c.memory) return c.memory.state;
  const states = [...facts, ...sets].filter((u) => u.conceptId === c.id && !u.muted).map((u) => u.memory.state).filter((s) => s !== "dormant");
  if (!states.length) return "dormant";
  if (states.includes("lapsed")) return "lapsed";
  if (states.every((s) => s === "secure")) return "secure";
  return states.some((s) => s !== "new") ? "learning" : "new";
}

/** When a concept is next due and was last practised: its core row's days, else the earliest and latest of its rows. */
function daysOf(c: ConceptDetailView, facts: readonly FactView[], sets: readonly FactSetView[]): { next: string | null; last: string | null } {
  if (c.memory) return { next: c.memory.nextDue, last: c.memory.lastReviewed };
  const rows = [...facts, ...sets].filter((u) => u.conceptId === c.id && !u.muted).map((u) => u.memory);
  return {
    next: rows.map((r) => r.nextDue).sort(cmpDay)[0] ?? null,
    last: rows.map((r) => r.lastReviewed).filter((d): d is string => d !== null).sort().pop() ?? null,
  };
}

/** The lecture's own note. */
export function lectureNote(detail: LectureDetailView, ctx: LectureContext): VaultFile {
  const { de, lecture, module, names } = ctx, ref = names.lectures.get(lecture.id) as NoteRef, home = names.modules.get(module.key) as NoteRef;
  const byName = new Map(detail.concepts.map((c) => [c.name, c.id]));
  const linkOf = (id: string) => { const r = names.concepts.get(id); return r ? wiki(r, ctx.nameOf(id)) : null; };
  const row = (c: ConceptDetailView) => {
    const l = linkOf(c.id);
    return l ? [`- ${l} — ${label(MEMORY_STATE_LABEL, conceptStateOf(c, detail.facts, detail.sets), de)}`] : [];
  };
  const goalLine = (g: NonNullable<LectureDetailView["goals"]>[number]) => {
    const served = g.concepts.flatMap((n) => { const id = byName.get(n), l = id ? linkOf(id) : null; return l ? [l] : []; });
    return `- ${md(g.text)}${pages([g.page], de)}${served.length ? ` → ${served.join(" · ")}` : ""}`;
  };
  const goals = detail.goals ?? [], objectives = goals.filter((g) => g.kind === "objective"), questions = goals.filter((g) => g.kind === "question");
  const kern = detail.concepts.filter((c) => c.isKern), others = detail.concepts.filter((c) => !c.isKern);
  const cov = detail.coverage;
  const lines = [
    properties([["lernen", say("tagLecture", de)], ["lernen_id", `lecture:${lecture.id}`], [de ? "modul" : "module", module.name], [de ? "nr" : "no", lecture.no],
      [de ? "datum" : "date", lecture.day], ["tags", [tag(de, say("tagLecture", de))]]]),
    `# ${say("lecture", de)} ${String(lecture.no).padStart(2, "0")} · ${md(lecture.title)}`, "",
    `${wiki(home)} · ${say("uploaded", de, { d: showDay(lecture.day, de) })} · ${wiki(names.timeline)}`,
    ...(lecture.summary.trim() ? ["", md(lecture.summary)] : []),
    ...(detail.argument.length ? ["", `## ${word("argument", de)}`, ...detail.argument.map((a, i) => `${i + 1}. **${label(ARGUMENT_STEP_LABEL, a.step, de)}** — ${md(a.text)}${pages(a.pages, de)}`)] : []),
    ...(objectives.length ? ["", `## ${word("objectives", de)}`, ...objectives.map(goalLine)] : []),
    ...(questions.length ? ["", `## ${word("questions", de)}`, ...questions.map(goalLine)] : []),
    ...(detail.examHints.length ? ["", `## ${word("hints", de)}`, ...detail.examHints.map((h) => `- „${md(h.quote)}“${pages([h.page], de)}`)] : []),
    ...(kern.length ? ["", `## ${word("kern", de)}`, ...kern.flatMap(row)] : []),
    ...(others.length ? ["", `## ${word("others", de)}`, ...others.flatMap(row)] : []),
    ...(cov.contentPages > 0 ? ["", word("read", de, { a: cov.coveredPages, b: cov.contentPages, f: cov.verifiedFacts })] : []),
  ];
  return { path: pathOf(ref), id: `lecture:${lecture.id}`, body: closeNote(lines, de) };
}

/** One concept's note. */
export function conceptNote(c: ConceptDetailView, detail: LectureDetailView, ctx: LectureContext): VaultFile | null {
  const { de, lecture, module, names } = ctx, ref = names.concepts.get(c.id);
  if (!ref) return null;
  const hub = names.lectures.get(lecture.id) as NoteRef;
  const linkOf = (id: string) => { const r = names.concepts.get(id); return r ? wiki(r, ctx.nameOf(id)) : null; };
  const factOf = new Map(detail.facts.map((f) => [f.id, f]));
  const state = conceptStateOf(c, detail.facts, detail.sets), days = daysOf(c, detail.facts, detail.sets);

  // the card: its facets with their slide pages; a fact of another lecture names its „VL n“, a missed one says so
  const facets = c.facets.filter((f) => f.lines.length);
  const line = (l: ConceptDetailView["facets"][number]["lines"][number]) => {
    const own = l.factIds.flatMap((id) => factOf.get(id) ?? []);
    const far = [...new Set(own.filter((f) => f.source.lectureId !== lecture.id && f.source.lectureNo > 0).map((f) => `${say("lecture", de)} ${f.source.lectureNo}`))];
    const missed = own.some((f) => !f.muted && f.memory.state === "lapsed");
    return `- ${md(l.text)}${pages(l.pages, de)}${far.length ? ` · ${far.join(", ")}` : ""}${missed ? ` — *${word("missed", de)}*` : ""}`;
  };
  const legacy = c.legacyCard, mine = detail.facts.filter((f) => f.conceptId === c.id);
  const card = facets.length ? facets.flatMap((f) => ["", `**${label(FACET_LABEL[c.kind] ?? {}, f.key, de)}**`, ...f.lines.map(line)])
    : legacy ? [
      ...(legacy.definition.trim() ? ["", md(legacy.definition)] : []),
      ...(legacy.keyPoints.length ? ["", `**${word("keyPoints", de)}**`, ...legacy.keyPoints.map((k) => `- ${md(k)}`)] : []),
      ...(legacy.workedExample.trim() ? ["", `**${word("example", de)}**`, md(legacy.workedExample)] : []),
    ] : c.building ? ["", word("unbuilt", de)]
      : mine.length ? ["", `**${word("facts", de)}**`, ...mine.map((f) => `- ${md(f.text)}${pages(f.source.page ? [f.source.page] : [], de)}`)] : [];

  // connections: the stored links that hold, his own mix-ups, the other lectures its facts come from
  const shown = ctx.links.get(c.id) ?? [];
  const many = (role: ShownLink["role"]) => shown.filter((l) => l.role === role && !l.feature).flatMap((l) => linkOf(l.otherId) ?? []);
  const group = (key: "buildsOn" | "neededFor" | "same", list: string[]) => (list.length ? [`- **${word(key, de)}:** ${list.join(" · ")}`] : []);
  const plainConfused = many("confused");
  const elsewhere = [...new Set(mine.map((f) => f.source.lectureId).filter((id) => id !== lecture.id))].flatMap((id) => { const r = names.lectures.get(id); return r ? [wiki(r)] : []; });
  const connections = [
    ...group("buildsOn", many("buildsOn")), ...group("neededFor", many("neededFor")),
    ...shown.filter((l) => l.role === "confused" && l.feature).flatMap((l) => { const o = linkOf(l.otherId); return o ? [`- **${word("confused", de)}** ${o} — ${word("difference", de)}: ${md(l.feature)}`] : []; }),
    ...(plainConfused.length ? [`- **${word("confused", de)}:** ${plainConfused.join(" · ")}`] : []),
    ...group("same", many("same")),
    ...shown.filter((l) => l.role === "other" || (l.role !== "confused" && l.feature)).flatMap((l) => {
      const o = linkOf(l.otherId);
      const head = l.role === "other" ? label(EDGE_LABEL, l.type, de) : word(l.role === "same" ? "same" : l.role === "buildsOn" ? "buildsOn" : "neededFor", de);
      return o ? [`- **${head}:** ${o}${l.feature ? ` — ${md(l.feature)}` : ""}`] : [];
    }),
    ...(ctx.mixUps.get(c.id) ?? []).flatMap((m) => { const o = linkOf(m.otherId); return o ? [`- **${word("mixedUp", de)}** ${o} (${word("times", de, { n: m.times, d: showDay(m.lastDay, de) })})`] : []; }),
    ...(elsewhere.length ? [`- **${word("alsoIn", de)}:** ${elsewhere.join(" · ")}`] : []),
  ];

  const depth = c.isKern && c.depth && c.depth.target > 0 ? c.depth : null;   // the dial is a Kern concept's
  const stand = [
    `- ${word("memory", de)}: ${label(MEMORY_STATE_LABEL, state, de)}${days.next ? ` · ${word("next", de, { d: showDay(days.next, de) })}` : ""}${days.last ? ` · ${word("last", de, { d: showDay(days.last, de) })}` : ""}`,
    ...(depth ? [`- ${word("depth", de)}: ${depth.current > 0 ? `${label(DEPTH_LABEL, depth.current, de)} (${word("depthOf", de, { a: depth.current, b: depth.target })})` : word("depthNone", de)}`] : []),
  ];
  const realName = md(c.name) || ref.base;
  const lines = [
    properties([
      ["lernen", say("tagConcept", de)], ["lernen_id", `concept:${c.id}`], ["aliases", realName !== ref.base ? [realName] : null],
      [de ? "modul" : "module", module.name], [de ? "vorlesung" : "lecture", hub.base], [de ? "art" : "kind", label(KIND_LABEL, c.kind, de)],
      [de ? "kern" : "core", c.isKern], [de ? "stand" : "state", label(MEMORY_STATE_LABEL, state, de)], [de ? "faellig" : "due", days.next],
      ["tags", [tag(de, say("tagConcept", de)), ...(c.isKern ? [tag(de, say("tagKern", de))] : []), tag(de, label(STATE_TAG, state, de))]],
    ]),
    `# ${realName}`, "",
    // the module is named, not linked: a concept hangs on its lecture, the lecture on its module — the graph stays a tree
    `${md(module.name)} › ${wiki(hub)} · ${c.isKern ? `${de ? "Kern" : "Core"} · ` : ""}${label(KIND_LABEL, c.kind, de)}`,
    ...(card.length ? ["", `## ${word("card", de)}`, ...card.slice(1)] : []),
    ...(connections.length ? ["", `## ${word("links", de)}`, ...connections] : []),
    "", `## ${word("state", de)}`, ...stand,
  ];
  return { path: pathOf(ref), id: `concept:${c.id}`, body: closeNote(lines, de) };
}

/** Every file of one lecture: its note, then its concepts' notes in the detail's order (Kern first). */
export function lectureFiles(detail: LectureDetailView, ctx: LectureContext): VaultFile[] {
  return [lectureNote(detail, ctx), ...detail.concepts.flatMap((c) => conceptNote(c, detail, ctx) ?? [])];
}
