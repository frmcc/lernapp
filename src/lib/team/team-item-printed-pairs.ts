// [P9h6, run 12's S3] The names a deck prints beside a reverse key as its equal (`printedPairs`, `printedSynonyms`) and [P9h6 review
// GEN-1] how one cue meets them (`cueKey`). Split from `team-item-page-forms.ts` along its size cap in the P9h6a review round (R17):
// its printed-pairs section moved verbatim with `sameName` and `ACRONYM` (that file and `team-item-keys.ts` import them here), then
// edited — [P9h6 review COR-1] a side runs to a boundary that closes it, [FID-2] an equal that names a class or a description is
// pending, a bracket's lead word („früher“) drops. Pure; suite: teamitemsio.
import type { DraftContext } from "@/lib/team/team-item-drafts";
import type { TermKey } from "@/lib/concepts/concept-item-types";
import { FUNCTION_WORDS, sameTermStem } from "@/lib/concepts/concept-item-words";
import { namesForm } from "@/lib/concepts/concept-item-cues";
import { ARTICLES, STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { compactForm, normalizeDe, stripLeading, tokensOf, withParts } from "@/lib/concepts/concept-normalize";
import { abbreviatedName } from "@/lib/concepts/concept-code-labels";
import { wordForm } from "@/lib/concepts/concept-match-natural";
import { isSourceLine } from "@/lib/concepts/concept-page-model";
import { phraseHead } from "@/lib/concepts/concept-fact-content";

const compact = (s: string) => compactForm(stripLeading(normalizeDe(s)));
/** Two names of one term: one spelling, or one term in two inflections (`sameTermStem`). */
export const sameName = (a: string, b: string) => !!compact(a) && (compact(a) === compact(b) || sameTermStem(a, b));
/** An acronym: two to six capitals, digits allowed after the first („MCH“, „HIV“, „ICD10“). */
export const ACRONYM = /^\p{Lu}[\p{Lu}\d]{1,5}$/u;

/** [P9h6, run 12's S3] The other side of a printed pair has at most this many words, articles aside („Psychologen mit
 *  Fachweiterbildung“ has three: no name). */
export const PAIR_NAME_WORDS = 2;
/** What ends a pair's side: a line, a bracket, a clause or list mark, an arrow, another sign. */
const SIDE_END = /[\n()[\]{}:;,!?•·–—→⇒|=<>]/u;
/** [P9h6 review COR-1] The boundaries that close a side for good — after it: a line, a closing bracket, a clause's colon, another „=“
 *  (a chain of names), a sentence's end; before it: a line, an opening bracket, a colon, another „=“, a sentence's end, a bullet or
 *  dash that opens its line. Any other mark (`SIDE_END`'s „,“ „;“ „–“ „—“ „→“ „|“ „·“ „<“ …, a slash) goes on with a list or an
 *  expression: the side is one operand of it, no name. */
const HARD_AFTER = /[\n)\]}:=!?]/u;
const HARD_BEFORE = /[\n([{:=!?]/u;
/** A bullet or the symbol font's arrow (extracted „à“) before a side. */
const SIDE_LEAD = /^(?:[-–—•·*§>»→⇒]+\s*|à\s+)/u;
/** Quote marks around a side. */
const QUOTES = /^[„“”"«»‚‘’]+|[„“”"«»‚‘’]+$/gu;
/** [P9h6] A bracket's short name the existing rules read (an acronym, `concept-code-labels.ts › abbreviatedName`, or one token with two
 *  capitals: „SD“, „IgG“, „PTBS“), never a printed pair's. */
const shortName = (x: string, y: string): boolean => ACRONYM.test(y) || (/^\p{Lu}[\p{L}\d]{1,5}$/u.test(y) && (y.match(/\p{Lu}/gu) ?? []).length >= 2) || !!abbreviatedName(`${x} (${y})`);
/** A bracket holding one quoted name („X („Y“)“). */
const QUOTED = /^[„“”"«»‚‘][^„“”"«»‚‘’]+[“”"«»‘’]$/u;
const cleanSide = (t: string) => t.replace(SIDE_LEAD, "").trim().replace(QUOTES, "").replace(/\.$/, "").trim();
/** Is the mark at `i` the first thing on its line (a bullet, a dash or an arrow that opens it)? */
const opensLine = (t: string, i: number): boolean => !t.slice(t.lastIndexOf("\n", i - 1) + 1, i).trim();
/** The side before `at`: back to a line, a mark (`SIDE_END`), an alias list's slash or a sentence's period. [P9h6 review COR-1] With
 *  `hard`, "" unless that boundary closes it (`HARD_BEFORE`): „Objektivität, Reliabilität, Validität = Hauptgütekriterien“ pairs no
 *  „Validität“, „Maximum – Minimum (= Spannweite)“ no „Minimum“. */
function sideBefore(t: string, at: number, hard: boolean): string {
  let i = at;
  while (i > 0 && !SIDE_END.test(t[i - 1]) && t[i - 1] !== "/" && !(t[i - 1] === "." && /\s/.test(t[i] ?? ""))) i--;
  if (hard && i > 0 && !HARD_BEFORE.test(t[i - 1]) && t[i - 1] !== "." && !opensLine(t, i - 1)) return "";
  return cleanSide(t.slice(i, at));
}
/** The side after `at`: to a line or a mark (`SIDE_END`); a period inside stays (no name then: „z. B.“, „bzw.“). [P9h6 review COR-1] ""
 *  unless that boundary closes it (`HARD_AFTER`, the text's end, a sentence's period): „Spannweite = Maximum – Minimum“ pairs no
 *  „Maximum“, „Lagemaße = Mittelwert, Median, Modus“ no „Mittelwert“. A bracket right after the side glosses it when only such a
 *  boundary follows the bracket („Alexithymie = psychosomatische Persönlichkeitsstruktur (früher …)“, never „Maximum (größter Wert) –
 *  Minimum (kleinster Wert)“). */
function sideAfter(t: string, at: number): string {
  let j = at;
  while (j < t.length && !SIDE_END.test(t[j])) j++;
  let k = j;
  if (t[k] === "(") {
    const close = t.indexOf(")", k);
    k = close < 0 || t.slice(k + 1, close).includes("(") ? -1 : close + 1;
    while (k > 0 && k < t.length && (t[k] === " " || t[k] === "\t")) k++;
  }
  const closed = k >= t.length || (k >= 0 && (HARD_AFTER.test(t[k]) || (t[k] === "." && !/\S/.test(t[k + 1] ?? ""))));
  return closed ? cleanSide(t.slice(at, j)) : "";
}
/** One pair a page prints: its two sides; `equal` for „X = Y“, „X=Y“, „X (= Y)“ and the quoted „X („Y“)“, `bracket` for „X (Y)“. */
export interface PrintedPair { x: string; y: string; shape: "equal" | "bracket" }
/**
 * [P9h6, run 12's S3] The pairs a page's text prints (`PrintedPair`), its source lines aside (`concept-page-model.ts › isSourceLine`:
 * Psychosomatik's „Quelle: A. Mitscherlich, Krankheit als Konflikt (= Studien zur …)“); a line break around „=“ joins its sides in the
 * text layer and a transcript alike (run 12's p8 „Immunglobuline ⏎ =Antikörper“). An arrow („=>“, „⇒“), „==“, „<=“, „>=“, „!=“ and
 * „=:“ are no pair. [P9h6 review COR-1] An equal pair's sides run to a boundary that closes them (`sideBefore`, `sideAfter`): a formula
 * or a list beside „=“ hands no operand over as the key's equal — the review's „Spannweite = Maximum – Minimum“ graded „Maximum“
 * right for „Spannweite“ —, and a line ending in „=“ joins no bullet line below it (a list, never one name). Pure; raw text in.
 */
export function printedPairs(text: string): PrintedPair[] {
  const t = text.split("\n").filter((l) => !isSourceLine(l)).join("\n")
    .replace(/[ \t]*\n\s*=(?![=>:])/g, " =").replace(/(?<![<>=!:≤≥])=(?![=>:])[ \t]*\n[ \t]*(?![\s\-–—•·*§>»→⇒])/g, "= ");
  const out: PrintedPair[] = [];
  for (const m of t.matchAll(/(?<![<>=!:≤≥])=(?![=>:])/g)) {
    const at = m.index ?? 0;
    if (/\(\s*$/.test(t.slice(0, at))) continue;   // „X (= Y)“: the bracket's
    out.push({ x: sideBefore(t, at, true), y: sideAfter(t, at + 1), shape: "equal" });
  }
  for (const m of t.matchAll(/\(([^()\n]*)\)/g)) {
    const inner = m[1].trim(), equal = inner.startsWith("=") || QUOTED.test(inner), x = sideBefore(t, m.index ?? 0, equal);
    out.push(inner.startsWith("=") ? { x, y: cleanSide(inner.slice(1)), shape: "equal" } : { x, y: cleanSide(inner), shape: equal ? "equal" : "bracket" });
  }
  return out.filter((x) => x.x && x.y);
}
/** Each page's pairs, read once per slide map and page. */
const PAIRS = new WeakMap<ReadonlyMap<string, { title: string; text: string }>, Map<string, PrintedPair[]>>();
function pairsOf(slides: ReadonlyMap<string, { title: string; text: string }>, key: string, s: { title: string; text: string }): PrintedPair[] {
  const byPage = PAIRS.get(slides) ?? new Map<string, PrintedPair[]>();
  PAIRS.set(slides, byPage);
  let out = byPage.get(key);
  if (!out) { out = printedPairs(`${s.title}\n${s.text}`); byPage.set(key, out); }
  return out;
}
/** Quantity and frequency words that open a description, never a name („hyperchrom = viel Hämoglobin“, run 12's p50). Normalised. */
const PAIR_FILLERS: ReadonlySet<string> = new Set(["viel", "viele", "vielen", "wenig", "wenige", "mehr", "weniger", "kaum", "etwas", "einige", "manche", "meist",
  "oft", "selten", "immer", "nie", "etwa", "ca", "ungefaehr", "eher", "ziemlich", "much", "many", "few", "more", "less", "some", "often", "rarely", "always", "never"]);
/** A name's words for the pair tests: normalised, hyphen parts apart, a leading article out — never a capital letter's („A Antigen“). */
const partsOf = (t: string): string[] => {
  const raw = t.trim().split(/\s+/), first = raw[0] ?? "";
  const lead = raw.length > 1 && ARTICLES.includes(normalizeDe(first)) && !/^\p{Lu}$/u.test(first);
  return tokensOf(normalizeDe((lead ? raw.slice(1) : raw).join(" "))).flatMap((w) => w.split("-")).filter(Boolean);
};
/** [P9h6] Is a pair's side the key: word for word the same name, a word in another number or inflection (`concept-match-natural.ts ›
 *  wordForm`: p32's „Antikörpers =“ for „Antikörper“) — never a shared stem (`sameName`'s `sameTermStem` reads „Antikörper“ as „A Antigen“). */
function pairKey(x: string, label: string): boolean {
  const a = partsOf(x), b = partsOf(label);
  return a.length > 0 && a.length === b.length && a.every((w, i) => w === b[i] || wordForm(w, b[i]) !== null);
}
/** [P9h6] Is `a` a wider name of `b` — `b`'s trailing words word for word (`concept-match-natural.ts › wordForm`: one inflection or number),
 *  `b` longer, or one word that closes `b`'s last as its compound head (≥ 3 letters before it: „Serum“ of „Blutserum“)? `hypernymOf`
 *  (`concept-item-words.ts`) without its loose stem match, which reads „Mittelwert“ as a wider „arithmetisches Mittel“ (`stemMatch`
 *  takes „mittelwert“ for an inflection of „mittel“). */
function widerName(a: string, b: string): boolean {
  const h = partsOf(a), k = partsOf(b);
  if (!h.length || !k.length) return false;
  if (h.length < k.length && h.every((w, i) => wordForm(w, k[k.length - h.length + i]) !== null)) return true;
  const last = k[k.length - 1];
  return h.length === 1 && h[0].length >= 4 && last.length >= h[0].length + 3 && last.endsWith(h[0]);
}
/** [P9h6] Is `t` a name a pair's other side may give the key `label`: letters, hyphens and spaces only (no digit, list or period), a
 *  word of ≥ 3 letters or an acronym — never a unit's short denominator („150.000/μl“, run 12's p14) —, at most `PAIR_NAME_WORDS` words
 *  beside articles, no function or filler word first (`PAIR_FILLERS`), never the key, its hypernym or hyponym (`widerName`). [P9h6
 *  review COR-1] Never a hyphen standing free between words: a minus („Maximum - Minimum“), not a compound. */
function pairName(t: string, label: string): boolean {
  if (!/^\p{L}[\p{L}\s-]*$/u.test(t) || /(?:^|\s)-(?:\s|$)/.test(t) || !(/\p{L}{3,}/u.test(t) || /^\p{Lu}{2,}$/u.test(t))) return false;
  const words = tokensOf(normalizeDe(t)).filter((w) => !ARTICLES.includes(w));
  return words.length > 0 && words.length <= PAIR_NAME_WORDS && !FUNCTION_WORDS.has(words[0]) && !STOPWORDS.has(words[0]) && !PAIR_FILLERS.has(words[0])
    && !pairKey(t, label) && !sameName(t, label) && !widerName(t, label) && !widerName(label, t);
}
/** [P9h6 review FID-2] Words that open a bracket's other name without naming anything („früher Persönlichkeitsstörung“, „auch …“, „sog.
 *  …“, "also called …"): dropped before the name is read (`withoutLeads`). Normalised. */
const NAME_LEADS: ReadonlySet<string> = new Set(["frueher", "ehemals", "vormals", "auch", "sog", "sogenannt", "sogenannte", "sogenannter", "sogenanntes",
  "sogenannten", "genannt", "alias", "aka", "formerly", "also", "called", "known", "as"]);
const withoutLeads = (t: string): string => {
  const ws = t.trim().split(/\s+/);
  let i = 0;
  while (i < ws.length - 1 && NAME_LEADS.has(normalizeDe(ws[i]).replace(/[^a-z]/g, ""))) i++;
  return ws.slice(i).join(" ");
};
/** [P9h6 review FID-2] Heads that name a class („Lagemaß“, „Persönlichkeitsstruktur“, „Gütekriterien“, "measures"): a word ending in one
 *  (≥ 3 letters before it) names a kind of thing, never one thing under another name. Normalised. */
const CLASS_HEADS = ["mass", "masse", "art", "arten", "typ", "typen", "form", "formen", "klasse", "klassen", "gruppe", "gruppen", "kategorie", "kategorien",
  "sorte", "sorten", "variante", "varianten", "struktur", "strukturen", "merkmal", "merkmale", "kriterium", "kriterien", "begriff", "begriffe", "kennwert",
  "kennwerte", "verfahren", "methode", "methoden", "konstrukt", "konstrukte", "measure", "measures", "type", "types", "kind", "kinds", "class", "classes",
  "group", "groups", "category", "categories", "structure", "structures", "criterion", "criteria", "method", "methods", "construct", "constructs"];
const classHead = (w: string): string | null => CLASS_HEADS.find((h) => w === h || (w.length - h.length >= 3 && w.endsWith(h))) ?? null;
/**
 * [P9h6 review FID-2; Psychosomatik's p19] Does a printed equal name the key itself — graded right — or only a wider class or a
 * description of it — pending: never right, never a leak? One word (a hyphen compound or an acronym is one) whose head names no class
 * (`CLASS_HEADS`) — or the same class word the key's own head ends in („Alpha-Fehler“ beside „Typ-I-Fehler“) —; two words only where
 * their head (`concept-fact-content.ts › phraseHead`) is a part of the key's name („arithmetisches Mittel“ for „Mittelwert“).
 * Psychosomatik's only „=“ pair, „Alexithymie = psychosomatische Persönlichkeitsstruktur“ (p19), is a classification: accepted, it
 * retired run 11's fair L30 („Wie heißt die psychosomatische Persönlichkeitsstruktur …?“) answer_in_cue and would have graded the class
 * phrase right. „Median = Lagemaß“, „Standardabweichung = Wurzel der Varianz“, „Reliabilität = Zuverlässigkeit der Messung“ name no key.
 */
function namesKey(other: string, label: string): boolean {
  const o = partsOf(other), k = partsOf(label), last = k[k.length - 1] ?? "";
  const wider = (w: string) => { const h = classHead(w); return !!h && h !== classHead(last); };
  if (o.length && !/\s/.test(other.trim())) return !wider(o[o.length - 1]);
  const head = phraseHead(other);
  return !!head && !wider(head) && k.some((w) => w === head || wordForm(w, head) !== null || (head.length >= 4 && (w.startsWith(head) || w.endsWith(head)))
    || (w.length >= 4 && (head.startsWith(w) || head.endsWith(w))));
}
/**
 * [P9h6, run 12's S3 (IT12-2, ACC12-6/7); objections C-L5-scope and C-bracket-synonyms] The names a deck prints beside the key as its
 * equal, recomputed at every key (nothing written). On the key's `pages` (its fact's and its unit's) a pair „X = Y“, „X=Y“, „X (= Y)“ or
 * the quoted „X („Y“)“ whose one side is the key (`pairKey`) and the other a name (`pairName`) is an accepted form — [P9h6 review
 * FID-2] when it names the key (`namesKey`; a class or a description is pending) —; an unquoted „X (Y)“ beside the key only a pending one („atopisches Ekzem
 * (Hauterkrankung)“, „(früher Persönlichkeitsstörung)“), an abbreviation or code in the bracket left to the existing rules
 * (`concept-code-labels.ts › abbreviatedName`, `bracketAlias`: „Standardabweichung (SD)“ as before). The same equal pair on any other
 * page of the key's source is pending: run 12's L5 „Antikörper“ (p32, its unit 32–32) graded p8's „Immunglobuline ⏎ =Antikörper“
 * wrong. An unquoted bracket beside an accepted equal is pending too („Alexithymie = psychosomatische Persönlichkeitsstruktur (früher
 * Persönlichkeitsstörung)“). Never a pending form that is accepted. [P9h6 review FID-2] A bracket's lead word goes first (`withoutLeads`:
 * „früher Persönlichkeitsstörung“ → „Persönlichkeitsstörung“).
 */
export function printedSynonyms(c: Pick<DraftContext, "slides">, sourceId: string | null, pages: ReadonlySet<number>, label: string): { forms: string[]; pending: string[] } {
  const forms = new Set<string>(), pending = new Set<string>();
  if (!c.slides || !sourceId || !compact(label)) return { forms: [], pending: [] };
  for (const [key, s] of c.slides) {
    const bar = key.lastIndexOf("|");
    if (key.slice(0, bar) !== sourceId) continue;
    const mine = pages.has(Number(key.slice(bar + 1)));
    for (const p of pairsOf(c.slides, key, s)) {
      const side = pairKey(p.x, label) ? p.y : pairKey(p.y, label) ? p.x : null, other = side === null ? "" : withoutLeads(side);
      if (!other || !pairName(other, label) || (p.shape === "bracket" && (!mine || shortName(p.x, p.y)))) continue;
      (p.shape === "equal" && mine && namesKey(other, label) ? forms : pending).add(other);
    }
  }
  for (const [key, s] of pages.size && forms.size ? c.slides : []) {   // an unquoted bracket beside an accepted equal, on the key's pages
    const bar = key.lastIndexOf("|");
    if (key.slice(0, bar) !== sourceId || !pages.has(Number(key.slice(bar + 1)))) continue;
    for (const p of pairsOf(c.slides, key, s)) {
      const y = withoutLeads(p.y);
      if (p.shape === "bracket" && [...forms].some((x) => pairKey(p.x, x)) && pairName(y, label) && !shortName(p.x, p.y)) pending.add(y);
    }
  }
  return { forms: [...forms], pending: [...pending].filter((t) => ![...forms].some((x) => compact(x) === compact(t))) };
}

/**
 * [P9h6 review GEN-1] A reverse key as one cue meets it (`team-item-drafts.ts › factDraft`): the forms only a printed equal gave the key
 * (`printed`: `team-item-keys.ts › reverseKey`'s) grade right but never leak word by word — a gloss shares its words with any cue on its
 * topic: „Standardabweichung = Wurzel der Varianz“ retired every cue that named the Varianz, „Stichprobe = Teilmenge der Population“ every
 * cue on the Population —, and one the cue names whole (`concept-item-cues.ts › namesForm`: „Welches Gütekriterium bezeichnet die
 * Gültigkeit …?“ beside „Validität = Gültigkeit“) is pending for this item, never a retirement. `leak`: the forms its leak check reads.
 */
export function cueKey(key: TermKey, printed: readonly string[], cue: string): { key: TermKey; leak: string[] } {
  const t = normalizeDe(cue), words = withParts(tokensOf(t)), mine = new Set(printed.map(compact));
  const told = key.accept.filter((a) => mine.has(compact(a.form)) && !!namesForm(t, words, a.form)).map((a) => a.form);
  const k = told.length ? { ...key, accept: key.accept.filter((a) => !told.includes(a.form)), pending: [...key.pending, ...told] } : key;
  return { key: k, leak: [k.label, ...k.accept.filter((a) => !mine.has(compact(a.form))).map((a) => a.form)] };
}
