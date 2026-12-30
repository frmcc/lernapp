// Uni-Portal: what a portal file or a Stundenplan session is — Vorlesung, Seminar, Übung or the rest (owner, 2026-10-24:
// „Unterschied zwischen Vorlesung und Seminar sehen“) — and when a file counts as unread. The archive subfolder decides
// first, the title's words second (`src/lib/concepts/lecture-hall-shelves.ts › hallShelves` adds the numbered-series
// fallback per folder); a session's kind is the tail of its Stundenplan title (`src/lib/uni/uni-schedule.ts ›
// eventInfo`). Pure and client-safe: no React, no DOM, no fetch, no database.

/** The folder of a file whose folder the portal's page does not name (`src/lib/uni/trainex.ts › parseArchive`). Never
 *  „Allgemein“: that is the portal's own word for a folder's first section, and files of different folders once met under
 *  it. Always an organisational shelf (`src/lib/concepts/lecture-hall-shelves.ts`). */
export const UNFILED_FOLDER = "Ohne Thema";

/** The kinds in display order: lectures, seminars, exercises, everything else. */
export const MATERIAL_KINDS = ["lecture", "seminar", "exercise", "other"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

/** Folded for the word rules: no accents (ü → u), lower case, ß → ss, letters and digits apart, any other run one space
 *  ("VL05_Varianz" → "vl 05 varianz", "Übungsblatt" → "ubungsblatt"). */
export const kindKey = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss")
    .replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").replace(/[^a-z0-9]+/g, " ").trim();

const SUB_SEMINAR = /(^| )(block)?seminar/;
const SUB_EXERCISE = /(^| )(ubung|uebung|tutorium|aufgabe|exercise|losung|loesung|praktikum)/;
const SUB_LECTURE = /(^| )(vorlesung(en)?|vl|vo|lectures?|folien|foliensatz|skript)( |$)/;
/** A subfolder's kind: a word starting „Seminar“ („Blockseminar“), an exercise word (Übung, Tutorium, Aufgaben, Lösungen,
 *  Praktikum), a lecture word (Vorlesung, VL, Folien, Skript); a neutral name („Allgemein“, „Materialien“, „Literatur“,
 *  "") → null, and the title decides. */
export function kindOfSubfolder(subfolder: string): MaterialKind | null {
  const k = kindKey(subfolder);
  if (SUB_SEMINAR.test(k)) return "seminar";
  if (SUB_EXERCISE.test(k)) return "exercise";
  if (SUB_LECTURE.test(k)) return "lecture";
  return null;
}

const TITLE_EXERCISE =
  /(^| )(ubung|uebung|aufgabe|blatt|tutorium|exercise|sheet|losung|loesung)|(^| )(kontroll|lern|verstandnis|verstaendnis|wiederholungs)fragen?( |$)/;
const TITLE_SEMINAR = /(^| )seminar/;
const TITLE_LECTURE = /(^| )(vl|vo|vorlesung|sitzung|session|lecture|einheit|kapitel|lektion|folien|foliensatz)( |$)/;
/** A title that opens with one of these is no lecture or seminar whatever follows („Klausur zur Vorlesung“, „Formelsammlung
 *  Seminar“): it never goes to the Hörsaal, whose memos cost one Abo call per slide. */
const TITLE_ASIDE = /^(klausur|altklausur|probeklausur|prufung|pruefung|exam|formelsammlung|formel|literatur|literaturliste|handout|skript|reader|glossar|infoblatt|merkblatt|hinweise?|termine?|semesterplan|stundenplan|wochenplan|kw|woche|protokoll|rundbrief|newsletter|version|infos?|mentoring|leitfaden|vorlage)( |$)/;
/** Whether a title (or a series prefix) opens with an aside word: then it is never a lecture or a seminar by its words. */
export const isAsideTitle = (title: string): boolean => TITLE_ASIDE.test(kindKey(title));
/** A title's kind by its words, first match wins: an exercise word at a word start (Übungsblatt, Lösung, Aufgabe, Blatt,
 *  Tutorium, Sheet, Exercise), or the lecturer's question lists as whole words — Kontroll-, Lern-, Verständnis-,
 *  Wiederholungsfrage(n), never „Lernfragebogen“ or „Kontrollfragestellungen“ („VL3 Lern- und Kontrollfragen“ opens as a
 *  file, never in the Hörsaal, owner 2026-10-27) → exercise; then, unless the
 *  title opens with an aside word (Klausur, Formelsammlung, Literatur, …), a word starting „Seminar“ anywhere („Seminar 3“,
 *  „Seminaraufgaben“, „Folien Seminar Woche 2“) → seminar, a lecture word (VL, Vorlesung, Sitzung, Folien, …) → lecture;
 *  else null. */
export function titleKindOf(title: string): MaterialKind | null {
  const k = kindKey(title);
  if (TITLE_EXERCISE.test(k)) return "exercise";
  if (isAsideTitle(k)) return null;
  if (TITLE_SEMINAR.test(k)) return "seminar";
  if (TITLE_LECTURE.test(k)) return "lecture";
  return null;
}

/** A Stundenplan session's kind (`SessionView.kind`, the title's tail „/Vorlesung“): Vorlesung → lecture; Seminar,
 *  Blockseminar, Kolloquium → seminar; Übung, Tutorium, Praktikum, Labor, Repetitorium → exercise; else null. */
export function sessionKindOf(kind: string | null | undefined): MaterialKind | null {
  const k = kindKey(kind ?? "");
  if (/(^| )vorlesung/.test(k)) return "lecture";
  if (/(^| )(block)?seminar|(^| )kolloquium/.test(k)) return "seminar";
  if (/(^| )(ubung|uebung|tutorium|praktikum|labor|repetitorium)/.test(k)) return "exercise";
  return null;
}

const LABELS: Record<MaterialKind, [de: string, dePlural: string, en: string, enPlural: string]> = {
  lecture: ["Vorlesung", "Vorlesungen", "Lecture", "Lectures"],
  seminar: ["Seminar", "Seminare", "Seminar", "Seminars"],
  exercise: ["Übung", "Übungen", "Exercise", "Exercises"],
  other: ["Sonstiges", "Sonstiges", "Other", "Other"],
};
/** A kind's name: „Vorlesung“ / „Vorlesungen“, „Seminar“ / „Seminare“, „Übung“ / „Übungen“, „Sonstiges“; EN the same. */
export function kindLabel(kind: MaterialKind, de: boolean, plural = false): string {
  const [one, many, oneEn, manyEn] = LABELS[kind];
  return de ? (plural ? many : one) : plural ? manyEn : oneEn;
}

/** Unread: bold on the portal (TraiNex's „noch nicht angeschaut“), still there, and not opened or marked read in the app. */
export const isUnread = (m: { isNew: boolean; gone?: boolean; readAt?: string | Date | null }): boolean =>
  m.isNew && !m.gone && (m.readAt ?? null) === null;
