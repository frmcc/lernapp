// The cues a file prints beside its questions and remarks (docs/concepts-team-upload.md › "Lernziele"), on `normalizeDe`
// text (lower case, ä → ae, ß → ss): whether the file marks a question as practice (`practiceMark`) and which way a remark
// weighs (`remarkWeight`). The goal check drops a practice question (`concept-goals.ts › verifyGoals`), the attach check
// shares them (`concept-attach.ts › verifyAttach`); code reads them, never a model's judgement. Pure: no I/O, no prompt
// text, no model call (split off concept-goals.ts at its size cap).
import { hasPhrase, normalizeDe } from "@/lib/concepts/concept-normalize";

/** The words a file marks a question as practice or not exam-relevant with, inflected forms too („freiwillige“,
 *  „Zusatzaufgaben“, „Übungsaufgabe“). Where they count: `practiceMark`. */
const PRACTICE_CUE = String.raw`nur (zur )?uebung|nicht (klausur|pruefungs)[- ]?relevant(e[mnrs]?)?|kein(e)? (klausur|pruefungs)stoff|nicht (klausur|pruefungs)stoff|freiwillig(e[mnrs]?)?|(zusatz|uebungs)aufgaben?`;
/** A practice cue anywhere (a MARKER's own words); a question is practice only by one in a marker's place (`practiceMark`). */
export const PRACTICE_RE = new RegExp(String.raw`\b(${PRACTICE_CUE})\b`);
/** A remark that lowers what it names (not exam-relevant, also split or hedged, practice only; „weniger wichtig“ never after
 *  a negation: „nicht weniger wichtig“ means as important). It wins over `POS_RE`. */
export const NEG_RE = new RegExp([
  String.raw`nicht (unbedingt |direkt |zwingend |wirklich |mehr )?(klausur|pruefungs)[- ]?relevant`, String.raw`kein(e)? (klausur|pruefungs)stoff`,
  String.raw`nicht (zum |zur )?(klausur|pruefungs)stoff`, "muessen sie nicht", String.raw`(wird|werden) (in der (klausur|pruefung) )?nicht (abgefragt|geprueft)`,
  String.raw`kommt (in der (klausur|pruefung) |im examen )?nicht (dran|vor|in der (klausur|pruefung))`,
  String.raw`(?<!\b(nicht|kein(e[mnrs]?)?|keineswegs|kaum|nie) )weniger wichtig`, String.raw`keine (wichtige|grosse) rolle`,
  String.raw`(fuer die|in der) (klausur|pruefung) nicht relevant`, String.raw`nur (zur )?uebung`,
].join("|"));
/** A remark that raises what it names (exam-relevant, sure to come, important, to remember) — only in a quote without any
 *  negation or „aber“ (`remarkWeight`). */
export const POS_RE = /(klausur|pruefungs)[- ]?relevant|(klausur|pruefungs)stoff|kommt (sicher |bestimmt )?(dran|in der klausur)|(?<!\bnicht (so |sehr |besonders )?|[a-z0-9])wichtig|merken sie sich|muessen sie (koennen|wissen)/;
const NEGATION = /\b(nicht|kein(e[mnrs]?)?|keineswegs|weniger|kaum|nie)\b/;
const BUT = /\b(aber|sondern|jedoch)\b/;
const NEG_ALL = new RegExp(NEG_RE.source, "g");
/** A remark's direction on its normalised text: `minus` on `NEG_RE` — none when mixed („… nicht auswendig, aber anwenden
 *  können“, a raising cue beside the lowering one) —, else `plus` on `POS_RE` when the WHOLE quote holds no negation and no
 *  „aber“ (one sentence or two: „wichtig für die Praxis; in der Klausur kommt sie nicht dran“), else null: dropped, a lost
 *  cue, never a flipped one. */
export function remarkWeight(n: string): "plus" | "minus" | null {
  if (NEG_RE.test(n)) return BUT.test(n) || POS_RE.test(n.replace(NEG_ALL, " ")) ? null : "minus";
  return POS_RE.test(n) && !NEGATION.test(n) && !BUT.test(n) ? "plus" : null;
}
/** A question's lead-in is at most this many characters of its page before it. */
export const ATTACH_LEADIN_CHARS = 80;

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
/** Where the lead-in of `leadInOf` starts. */
function leadFrom(pageText: string, prevEnd: number, start: number, max: number): number {
  const floor = Math.max(0, prevEnd);
  let from = Math.max(floor, start - max);
  if (from > floor) while (from < start && LETTER_OR_DIGIT.test(pageText[from - 1] ?? "") && LETTER_OR_DIGIT.test(pageText[from])) from++;
  return from;
}
/**
 * The lead-in of a text that starts at `start` of a normalised page text (`pageText`): what stands before it, back to
 * `prevEnd` (the end of the previous question on that page, else 0) and at most `max` characters — never a word's tail:
 * a cut inside a word starts after it („unfreiwillig“ never reads as „freiwillig“). Trimmed; "" when nothing stands there.
 */
export function leadInOf(pageText: string, prevEnd: number, start: number, max: number): string {
  const from = leadFrom(pageText, prevEnd, start, max);
  return from < start ? pageText.slice(from, start).trim() : "";
}

/** One or more cues in a row („Zusatzaufgabe, nur zur Übung“). */
const CUES = String.raw`(?:${PRACTICE_CUE})(?:\s*[,;/-]\s*(?:${PRACTICE_CUE}))*`;
/** A points count („2 Punkte“, „1.5 P.“). */
const POINTS = String.raw`\d{1,3}(?:\.\d{1,2})?\s*(?:punkte?|pkt\.?|p\.?)`;
/** A closed bracket holding nothing but cues, a points count beside them at most („(freiwillig, 2 Punkte)“). */
const BRACKET = String.raw`[(\[]\s*(?:${CUES}(?:\s*[,;]\s*${POINTS})?|${POINTS}\s*[,;]\s*${CUES})\s*[)\]]`;
/** A list number („2.“, „b)“). */
const LIST_NO = String.raw`\(?(?:\d{1,2}[.):]?|[a-z][.)])\)?`;
/** A points bracket („(2 Punkte)“). */
const SCORE = String.raw`[(\[]\s*${POINTS}\s*[)\]]`;
/** After a marker, its line holds at most an end mark, a points bracket, the next question's number. */
const REST = String.raw`\s*[.!]?\s*(?:${SCORE}\s*[.!]?\s*)?(?:${LIST_NO}\s*)?$`;
/** In the question's own text: a leading label („Nur Übung: …“, „Zusatzaufgabe 3 – …“, „(freiwillig) …“; a dash only
 *  spaced, never after „Freiwillige(n)“: „Freiwilligen-Stichproben …“ is content), cues or a bracket of cues at its end
 *  (then `REST`). */
const OWN_MARK = new RegExp(String.raw`^(?!freiwillige[mnrs]?\b)${CUES}\s*(?:\d{1,2}[.)]?\s*)?(?:[:)\]]|\s-\s)|^${BRACKET}|${BRACKET}${REST}|[?.!]\s*-?\s*${CUES}\s*$`);
/** At the lead-in's end: cues, at most a colon or bracket and a list number, then the question („Nur zur Übung: 2.“). */
const LEAD_MARK = new RegExp(String.raw`(?:^|[^a-z0-9])${CUES}\s*[:)\]]?\s*(?:${LIST_NO})?\s*$`);
/** The rest of its line: cues or a bracket of cues owning all of it („– Zusatzaufgabe“, „Freiwillig.“, „(2 Punkte)
 *  (freiwillig)“; then `REST`) — never an answer, a hint, an add-on or a question that starts with a cue word („?
 *  Freiwillige Stichprobe (Selbstselektion).“, „(4 Punkte) Zusatz (freiwillig, 1 Punkt): …“). */
const TAIL_MARK = new RegExp(String.raw`^[\s,;:.-]*(?:${CUES}|(?:(?:${CUES}|${SCORE})\s*)?${BRACKET})${REST}`);
const CUE_ALL = new RegExp(PRACTICE_RE.source, "g");
/** A heading or label word a cue line may hold beside its cues: any compound of „Aufgabe“, „Frage“ alone or as a label
 *  („Kontrollfragen (freiwillig)“, „Aufgabe 3 – freiwillig:“, „Bonusaufgabe (freiwillig)“, „Zusatzfrage“) — never a
 *  content noun („Online-Umfrage (freiwillig)“, „Rückfrage“: a printed answer, the next question unmarked). */
const HEADING = /\b(?:[a-z]+-)?(?:[a-z]*aufgaben?|(?:kontroll|lern|uebungs|zusatz|wiederholungs|verstaendnis|bonus|pruefungs|klausur)?fragen?)\b/;
/** What a line holds besides its cues, one heading word and its list numbers („3b“, „2 a“, „b)“). */
const besides = (s: string): string => s.replace(CUE_ALL, " ").replace(HEADING, " ").replace(/\b\d{1,2}(?:\s?[a-z])?\b|\b[a-z](?=[.)])/g, " ");
/** A line of nothing but cues, brackets, punctuation, list numbers and one heading word. */
const cueLine = (s: string): boolean => !LETTER_OR_DIGIT.test(besides(s));
/** The question's own line before it read as a label: no question or exclamation end in it, at most this many words
 *  besides its cues („Übung 4 – freiwillig:“, „Exkurs, nur zur Übung:“) and none a negation („Nicht freiwillig:“, „Keine
 *  Zusatzaufgabe:“ mark it as exam) — never the tail of a question the reply missed, never a printed answer run onto its
 *  line („Antwort: Nein, freiwillig 2. …“, „A: Ja, freiwillig“, „Lsg.:“, „Musterlösung:“). */
const OWN_LABEL_WORDS = 3;
const ownLabel = (s: string): boolean => {
  const rest = besides(s);
  return !/[?!]|^[^a-z]*(?:(?:muster)?(?:antwort|loesung)[a-z]*|antw|lsg|loes|hinweis|ja|nein|a(?=\s*:))\b/.test(s) && !NEGATION.test(rest)
    && (rest.match(/[\p{L}\p{N}]+/gu) ?? []).length <= OWN_LABEL_WORDS;
};
/** A cue that marks — never a bare plural heading („Übungsaufgaben“, „Zusatzaufgaben“ head a section, not one question;
 *  lead decision S2 c). */
const marksAlone = (s: string): boolean => [...s.matchAll(CUE_ALL)].some((m) => !/^(zusatz|uebungs)aufgaben$/.test(m[0]));

/** A page's text as the practice check reads it: normalised (`normalizeDe`), and where each line ends and starts — the same
 *  positions through `keepLines`; a page whose two forms differ in length has no lines (then no question has a tail, and no
 *  lead-in cue counts: it may be the previous question's own marker or answer — only its own text or a MARKER marks it). */
export interface MarkPage { text: string; lineEnd(at: number): number; lineStart(at: number): number | null }
export function markPageOf(raw: string): MarkPage {
  const text = normalizeDe(raw), lines = normalizeDe(raw, { keepLines: true });
  const same = lines.length === text.length;
  return {
    text,
    lineEnd: (at) => { const i = same ? lines.indexOf("\n", at) : at; return i < 0 ? text.length : i; },
    lineStart: (at) => (same ? lines.lastIndexOf("\n", at - 1) + 1 : null),
  };
}

/** The part of a lead-in (`from` … `at`) a cue counts in: the question's own line before it when that reads as a label
 *  (`ownLabel`) and the whole lines right above it that are cue lines (`cueLine`) — a line of other words („Antwort: Nein,
 *  freiwillig“, „Lösung: …“, a sentence) ends it, as does a line the window of `ATTACH_LEADIN_CHARS` cuts, and so does
 *  one without a colon or bracket right below a line ending in „?“ (the previous question's printed answer: „Freiwillig“,
 *  „→ freiwillig 2. …“); on a page without lines none. */
function cueLead(page: MarkPage, from: number, floor: number, at: number): string {
  let start = at, end = at;
  for (let ls = page.lineStart(at); ; ls = page.lineStart(end)) {
    if (ls === null) return "";
    const s = Math.max(ls, from), part = page.text.slice(s, end);
    if ((s > ls && s > floor) || !(end === at ? ownLabel(part) : cueLine(part)) || (page.text[ls - 2] === "?" && !/[:(\[]/.test(part))) break;
    start = s;
    if (s === from) break;
    end = ls - 1;
  }
  return page.text.slice(start, at).trim();
}

/**
 * Whether the file marks the question at `at` of a page (its normalised text `norm`) as practice — only a cue in a marker's
 * place, never one its content uses („Wann ist eine Stichprobe freiwillig gezogen?“ stays): a leading label, or cues owning
 * its end in its own text; the rest of its printed line when cues own it, bracketed too (`tail`, up to `next`, the next
 * question's start); the end of its lead-in (back to `floor`, at most `ATTACH_LEADIN_CHARS`) right before it, on its own
 * line or on cue lines above it (`cueLead`; a bare plural heading alone none) — a sheet's sentence („Die Bearbeitung ist
 * freiwillig.“) or a printed answer before it („Antwort: Nein, freiwillig“, punctuated or not) marks nothing. `lead`: the
 * whole lead-in (a MARKER may name a cue mid-line in it: `markerLeads`). `end`: the question owns its line, the next
 * lead-in starts there. Shared by `verifyGoals` and `concept-attach.ts › verifyAttach`.
 */
export function practiceMark(
  page: MarkPage, at: number, norm: string, floor: number, next = Infinity,
): { practice: boolean; lead: string; tail: string; end: number } {
  if (at < 0) return { practice: OWN_MARK.test(norm), lead: "", tail: "", end: floor };
  const qEnd = at + norm.length, end = Math.max(qEnd, Math.min(page.lineEnd(qEnd), next, qEnd + ATTACH_LEADIN_CHARS));
  const from = leadFrom(page.text, floor, at, ATTACH_LEADIN_CHARS), tail = page.text.slice(qEnd, end);
  const counted = cueLead(page, from, Math.max(0, floor), at);
  const practice = OWN_MARK.test(norm) || (LEAD_MARK.test(counted) && marksAlone(counted)) || TAIL_MARK.test(tail);
  return { practice, lead: page.text.slice(from, at).trim(), tail: tail.trim(), end };
}

/** Whether a verified MARKER names the cue a lead-in ends with, mid-line too („Diese Aufgabe ist freiwillig“ right before
 *  it; never a bare plural heading) — `concept-attach.ts › verifyAttach` takes it as practice. */
export const markerLeads = (lead: string, marker: string): boolean => LEAD_MARK.test(lead) && marksAlone(marker) && hasPhrase(lead, marker);
