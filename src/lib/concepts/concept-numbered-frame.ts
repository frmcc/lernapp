/**
 * Numbered frames: list labels that are one frame of words around a number of each label's own („Typ-I-Quadratsumme“ …
 * „Typ-III-Quadratsumme“), and what a member of such a list is called by beside its number. The frame rule and its short
 * names („Typ I“, „Typ 1“; P9f, run 4 R31) moved here from `concept-keyed-grade.ts › numberedForms` when the frame came to
 * name members too: [P9h2, K5] a numbered frame whose members' VALUEs are names is recalled by those names
 * (`frameNamesOf`, read by `concept-item-terms.ts › memberNamesOf`) — run 7's Kern set „4 Arten von Allergien“ (L30) passed
 * with the numbers alone while the slide's names behind them failed —, each VALUE by its „/“ names (`valueNamesOf`) and by
 * the first part of a name whose head the list shares (`sharedHeadForms`); its numbers stay tags of their member, never a
 * recall (`numberTagsOf`, read by `concept-keyed-grade.ts › gradeSet`). [P9h6, run-12 S2] A line that only numbers members — one
 * member's tag or a range of the frame's numbers (`numberRange`, `numbersOnly`; [P9h6 review GEN-6] an enumeration, `numberList`) —
 * marks them labelled. Pure; raw strings in.
 */
import { compactForm, normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";

/** Roman numerals I–XII as a label writes a member's number, normalised. */
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
/** A first part shorter than this many letters is no name of its own („T“ of „T-Zellen“). */
const PART_MIN_LETTERS = 4;
/** A slot's text; "-" is the authors' "nothing here" (`concept-item-checks.ts › slotText`). */
const slot = (s: string | null | undefined): string => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t === "-" ? "" : t; };

/** A word's number: a Roman (I–XII) or Arabic (1–12) numeral, else null. */
function numeralOf(word: string): number | null {
  const w = word.toLowerCase(), r = ROMAN.indexOf(w);
  return r >= 0 ? r + 1 : /^\d{1,2}$/.test(w) && Number(w) >= 1 && Number(w) <= ROMAN.length ? Number(w) : null;
}

/** One label of a numbered frame: its words before the number, the number, its words after. */
export interface FrameLabel { head: string[]; number: number; tail: string[] }

/** The labels as one numbered frame: ≥ 2 labels, each (split at spaces and hyphens) with a numeral after its first word,
 *  the numbers distinct and the words around them alike; else null („Typ-I-Quadratsumme“ beside „Typ-II-Varianz“). */
export function numberedFrame(labels: readonly string[]): FrameLabel[] | null {
  const words = labels.map((l) => l.split(/[\s-]+/).filter(Boolean));
  const at = words.map((w) => w.findIndex((x, k) => k > 0 && numeralOf(x) !== null));
  if (labels.length < 2 || at.some((k) => k < 1)) return null;
  const frames = words.map((w, i): FrameLabel => ({ head: w.slice(0, at[i]), number: numeralOf(w[at[i]]) as number, tail: w.slice(at[i] + 1) }));
  const shape = (f: FrameLabel) => normalizeDe([...f.head, "#", ...f.tail].join(" "));
  return new Set(frames.map((f) => f.number)).size === frames.length && new Set(frames.map(shape)).size === 1 ? frames : null;
}

/** A frame label's short names: its head words with its number, Roman and Arabic („Typ I“, „Typ 1“). */
export const shortNamesOf = (f: FrameLabel): string[] => [`${f.head.join(" ")} ${ROMAN[f.number - 1].toUpperCase()}`, `${f.head.join(" ")} ${f.number}`];

/** A text as a number tag compares: normalised, without spaces and hyphens („Typ-I-Allergie“ → „typiallergie“). */
export const tagKey = (text: string): string => normalizeDe(text).replace(/[\s-]+/g, "");

/** [P9h2] Every way a frame label writes its member's number, as `tagKey`s: the label, its short names and the label with
 *  either numeral („Typ-I-Allergie“, „Typ I“, „Typ 1“, „Typ 1 Allergie“). */
export function numberTagsOf(label: string, f: FrameLabel): string[] {
  const spelled = [ROMAN[f.number - 1], String(f.number)].map((n) => [...f.head, n, ...f.tail].join(" "));
  return [...new Set([label, ...shortNamesOf(f), ...spelled].map(tagKey))];
}

/** [P9h2] Each member's number tags (`numberTagsOf`) where every member carries a `frame` and the frames are one numbered frame
 *  (`frames`, member order), else none: a tag is never a hit — „Typ I…IV“ alone recalls no names (run 7's L30). [P9h6] Moved here from
 *  `concept-keyed-grade.ts` (its private `numberTags`, along the size cap) with the frames beside, which `numbersOnly` reads. */
export function memberNumbers(members: readonly { frame?: string }[]): { tags: string[][]; frames: FrameLabel[] | null } {
  const labels = members.map((m) => (m.frame ?? "").trim());
  const frames = labels.every(Boolean) ? numberedFrame(labels) : null;
  return { tags: frames ? frames.map((f, i) => numberTagsOf(labels[i], f)) : members.map(() => []), frames };
}

/** [P9h2] A VALUE's names: its parts at „/“ between words (never between digits, „1/2“), trimmed — „Sofort-Typ/Anaphylaktische
 *  Reaktion“ is two names of one member. */
export const valueNamesOf = (value: string): string[] => value.split(/(?<!\d)\s*\/\s*(?!\d)/).map((s) => s.trim()).filter(Boolean);

/** A name's two parts — two words, or one word of two hyphen parts —, else null. */
function twoParts(name: string): [string, string] | null {
  const words = name.split(/\s+/).filter(Boolean);
  const parts = words.length === 1 ? words[0].split("-").filter(Boolean) : words;
  return parts.length === 2 ? [parts[0], parts[1]] : null;
}

/**
 * [P9h2] Each member's names by their first part where the list shares the head: a two-part name whose last part also ends a
 * two-part name of another member counts by its first part too, and by that part with the list's other shared heads (run
 * 7's natural recall „zytotoxisch“, „Immunkomplex“, „Spätreaktion“ of „Zytotoxischer Reaktion“, „Immunkomplex-Reaktion“,
 * „Spät-Typ“ beside „Anaphylaktische Reaktion“ and „Sofort-Typ“) — a first part of ≥ `PART_MIN_LETTERS` letters without a
 * digit, never a form another member is called by or shortened to. `names`: each member's names (`valueNamesOf`).
 */
export function sharedHeadForms(names: readonly (readonly string[])[]): string[][] {
  const parts = names.map((ns) => ns.flatMap((n) => { const p = twoParts(n); return p ? [p] : []; }));
  const heads = parts.map((ps) => new Set(ps.map((p) => tagKey(p[1]))));
  const shared = (p: [string, string], i: number) => heads.some((h, j) => j !== i && h.has(tagKey(p[1])));
  const listHeads = new Map(parts.flatMap((ps, i) => ps.filter((p) => shared(p, i)).map((p): [string, string] => [tagKey(p[1]), p[1]])).reverse());
  const firsts = parts.map((ps, i) => [...new Set(ps.filter((p) => shared(p, i) && !/\d/.test(p[0]) && (p[0].match(/\p{L}/gu) ?? []).length >= PART_MIN_LETTERS)
    .flatMap((p) => [p[0], ...[...listHeads].filter(([k]) => k !== tagKey(p[1])).map(([, h]) => `${p[0]}-${h}`)]))]);
  const calls = (f: string, j: number) => names[j].some((n) => tagKey(n) === tagKey(f)) || firsts[j].some((x) => tagKey(x) === tagKey(f));
  return firsts.map((fs, i) => fs.filter((f) => !names[i].some((n) => tagKey(n) === tagKey(f)) && !names.some((_, j) => j !== i && calls(f, j))));
}

/**
 * [P9h2, K5] A numbered frame's members by their VALUE names (`concept-item-terms.ts › memberNamesOf`), else null: every member
 * (≥ 2) named by its SUBJECT (`names`, side subject), the SUBJECT labels one numbered frame (`numberedFrame`), every VALUE
 * distinct and a name of its own — each of its „/“ names (`valueNamesOf`) by `isName` (`concept-item-terms.ts`' name rule).
 * Each member is labelled by its VALUE, keeps its SUBJECT as `frame` (its number, a tag) and its VALUE's other names as
 * `forms`: its „/“ names beside the whole and its shortened names (`sharedHeadForms`). Run 7's „4 Arten von Allergien“
 * („Typ-I-Allergie: Sofort-Typ/Anaphylaktische Reaktion“ … „Typ-IV-Allergie: Spät-Typ/Reaktion vom verzögerten Typ“)
 * passed its recall with „Typ I…IV“ (L30) and failed the names; a frame whose VALUEs are no names („Typ-I-Quadratsumme:
 * wird schrittweise zerlegt“, none) keeps its numbered labels and their short names (P9f, run 4 R31).
 */
export function frameNamesOf(members: readonly { value: string }[], names: readonly { side: string | null; label: string }[], isName: (text: string) => boolean)
  : { side: "value"; label: string; frame: string; forms: string[] }[] | null {
  const values = members.map((m) => valueNamesOf(slot(m.value))), keys = members.map((m) => compactForm(stripLeading(normalizeDe(slot(m.value)))));
  if (!names.every((n) => n.side === "subject") || !numberedFrame(names.map((n) => n.label)) || new Set(keys).size < keys.length
    || !values.every((v) => v.length && v.every(isName))) return null;
  const short = sharedHeadForms(values);
  return members.map((m, i) => ({ side: "value", label: slot(m.value), frame: names[i].label, forms: [...(values[i].length > 1 ? values[i] : []), ...short[i]] }));
}

/** [P9h6] What joins a range's two numbers, normalised: a dash (en dash and hyphen alike), „bis“, „to“, an ellipsis (NFKC writes „…“ as
 *  „...“); [P9h6 review GEN-6] "through", "thru". */
const RANGE_JOINERS: ReadonlySet<string> = new Set(["-", "bis", "to", "...", "through", "thru"]);
/** [P9h6 review GEN-6] What joins an enumeration's numbers, normalised: a comma, a semicolon, „&“, „+“, „und“, "and", „sowie“. */
const LIST_JOINERS: ReadonlySet<string> = new Set([",", ";", "&", "+", "und", "and", "sowie"]);
/** [P9h6] A plural ending a range's head word may carry („Typen I–IV“ for the head „Typ“). */
const HEAD_PLURAL = ["e", "en", "n", "s", "es"];

/** [P9h6] A text's tokens as the number readers take them (`numberRange`, `numberList`): normalised, an ellipsis and each dash a token of
 *  its own, other marks cut off; [P9h6 review GEN-6] with `marks`, a comma, a semicolon, „&“ and „+“ are tokens too (an enumeration's joiners). */
function frameTokens(text: string, marks: boolean): string[] {
  const t = normalizeDe(text).replace(/\.{3,}/g, " ... ").replace(/-/g, " - ");
  return (marks ? t.replace(/[,;&+]/g, (c) => ` ${c} `) : t).split(/\s+/)
    .map((x) => (x === "..." || (marks && /^[,;&+]$/.test(x)) ? x : x.replace(/[.,;:!?)(]+$/, "").replace(/^[(]+/, ""))).filter(Boolean);
}
/** [P9h6] A reader over `frameTokens` from `i` on: the frame's words (`words`: dashes between them skipped; the last one in the plural or a
 *  compound's tail too, „Quadratsummentypen“ for „Typ“, as `numberingIn` reads it) and one numeral (`numeral`); each moves `i` past what it
 *  read, else keeps `i` and fails. Moved out of `numberRange` in the P9h6a review round so `numberList` reads alike. */
class FrameReader {
  i = 0;
  readonly toks: readonly string[];
  constructor(toks: readonly string[]) { this.toks = toks; }
  private word(w: string, last: boolean): boolean {
    const t = this.toks[this.i] ?? "";
    return t === w || (last && ["", ...HEAD_PLURAL].some((e) => t.endsWith(w + e) && /^[a-z]*$/.test(t.slice(0, t.length - w.length - e.length))));
  }
  words(ws: readonly string[]): boolean {
    const at = this.i;
    for (let k = 0; k < ws.length; k++) {
      while (this.toks[this.i] === "-") this.i++;
      if (!this.word(ws[k], k === ws.length - 1)) { this.i = at; return false; }
      this.i++;
    }
    return ws.length > 0;
  }
  numeral(): number | null {
    const at = this.i;
    while (this.toks[this.i] === "-") this.i++;
    const n = numeralOf(this.toks[this.i] ?? "");
    if (n === null) { this.i = at; return null; }
    this.i++;
    return n;
  }
}
/** A frame's head and tail words, normalised. */
const frameWords = (frames: readonly FrameLabel[]) => ({ head: frames[0].head.map((w) => normalizeDe(w)), tail: frames[0].tail.map((w) => normalizeDe(w)) });

/**
 * [P9h6, run-12 S2 (IT12-1, ACC12-2)] The members a text names only by a RANGE of the frame's numbers after its head words, as indices
 * into `frames` (member order), else null: „Typ I–IV“, „Typ 1–4“, „Typ I bis IV“, „Typ I bis Typ IV“, „Typ I … IV“, „Typ-I- bis
 * Typ-IV-Allergie“ — an en dash, a hyphen, „bis“, „to“ or „…“ ([P9h6 review GEN-6] "through", "thru") between the numbers, the head again
 * or the frame's tail words beside either number, its last head word in the plural or a compound's tail too („Typen I–IV“,
 * „Allergietypen I–IV“). Both ends are the frame's own numbers, the first below the last;
 * any other word makes it none. Read whole, never split into its pieces first: „Typ I–II“ written without its spaces is the tag of
 * „Typ III“ („typiii“), so `numbersOnly` asks this before a tag. Run 12's L21 („Nenne die vier Arten von Allergien.“, keyed by the
 * VALUE names) graded the slide's own labels „Typ I–IV“, „Typ I bis IV“, „Typ 1–4“ 0 of 4 for good (set12, grade12).
 */
export function numberRange(text: string, frames: readonly FrameLabel[]): number[] | null {
  if (frames.length < 2) return null;
  const r = new FrameReader(frameTokens(text, false)), toks = r.toks, { head, tail } = frameWords(frames);
  if (!r.words(head)) return null;
  const a = r.numeral();
  if (a === null) return null;
  r.words(tail);
  const from = r.i;
  while (r.i < toks.length && RANGE_JOINERS.has(toks[r.i])) r.i++;
  const joiner = toks.slice(from, r.i);
  if (!joiner.length || joiner.length > 2 || joiner.filter((t) => t !== "-").length > 1) return null;
  r.words(head);
  const b = r.numeral();
  if (b === null) return null;
  r.words(tail);
  const own = frames.map((f) => f.number);
  if (r.i !== toks.length || !own.includes(a) || !own.includes(b) || a >= b) return null;
  return frames.flatMap((f, k) => (f.number >= a && f.number <= b ? [k] : []));
}

/**
 * [P9h6 review GEN-6] The members a text names only by an ENUMERATION of ≥ 2 of the frame's own numbers, each once, after its head
 * words — later numbers with or without the head again, the tail words beside any, joined by a comma, a semicolon, „&“, „+“, „und“,
 * "and" or „sowie“ (`LIST_JOINERS`) —, as indices into `frames`, else null: „Typ I und Typ II“, „Typ-I- und Typ-II-Fehler“, „Typ I,
 * II und III“, "Types I and II", "Type I and Type II errors", "type 1 and type 2". The review's probe graded these 0 of n for good
 * („Typ I, II und III“ 1 of 3) while „Typ I–II“ went partial: run 12's L21 unfairness in another shape, and in English.
 */
export function numberList(text: string, frames: readonly FrameLabel[]): number[] | null {
  if (frames.length < 2) return null;
  const r = new FrameReader(frameTokens(text, true)), toks = r.toks, { head, tail } = frameWords(frames);
  if (!r.words(head)) return null;
  const first = r.numeral();
  if (first === null) return null;
  const nums = [first];
  r.words(tail);
  while (r.i < toks.length) {
    const at = r.i;
    while (toks[r.i] === "-") r.i++;
    if (!LIST_JOINERS.has(toks[r.i] ?? "")) { r.i = at; break; }
    while (LIST_JOINERS.has(toks[r.i] ?? "")) r.i++;
    r.words(head);
    const n = r.numeral();
    if (n === null) { r.i = at; break; }
    nums.push(n);
    r.words(tail);
  }
  const own = frames.map((f) => f.number);
  if (r.i !== toks.length || nums.length < 2 || new Set(nums).size !== nums.length || !nums.every((n) => own.includes(n))) return null;
  return frames.flatMap((f, k) => (nums.includes(f.number) ? [k] : []));
}

/** [P9h6, run-12 S2] The members a line only numbers, else null: a range of the frame's numbers (`numberRange`, asked first), [P9h6 review
 *  GEN-6] an enumeration of them (`numberList`), or one member's number tag (`tags`: each member's `numberTagsOf` keys, the tag
 *  `concept-keyed-grade.ts › gradeSet` read since P9h2). `frames`: the members' `frame`s as one numbered frame, null where a member has
 *  none. Such a line is never a hit and never an intrusion. */
export function numbersOnly(text: string, tags: readonly (readonly string[])[], frames: readonly FrameLabel[] | null): number[] | null {
  const read = frames ? numberRange(text, frames) ?? numberList(text, frames) : null;
  if (read) return read;
  const k = tagKey(text), i = k ? tags.findIndex((t) => t.includes(k)) : -1;
  return i < 0 ? null : [i];
}

/** [P9h6 review GEN-6] `gradeSet`'s test for a run of an answer line's comma pieces that stays one piece (`concept-set-lines.ts ›
 *  splitSetAnswer`'s `whole`): `whole` as given, or an enumeration of the frame's numbers (`numberList`) that a piece of its own could
 *  not read (`numbersOnly`) — „Typ I, II und III“ stays one line, „Typ I, Typ II“ splits as before. Without `frames`: `whole`. */
export function withNumberLists(frames: readonly FrameLabel[] | null, tags: readonly (readonly string[])[], whole?: (text: string) => boolean): ((text: string) => boolean) | undefined {
  if (!frames) return whole;
  return (t) => !!whole?.(t) || ((numberList(t, frames)?.length ?? 0) >= 2 && t.split(/[,;]/).some((p) => !!p.trim() && !numbersOnly(p, tags, frames)));
}
