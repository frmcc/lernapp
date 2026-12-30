// A reverse key's page forms (book §5.3.1, check 9; split from `team-item-keys.ts` along its size cap in P9h6, R17): the titles
// of the key's slides (`slideForms`, P9e/P9g) and the rivals printed on its pages as its alias or variant (`pageAliases`, P9f),
// with their private helpers — moved verbatim, then edited in [P9h6, run 12's S3]: `slideForms` reads every slide of its unit and
// the fact page's text, `pageAliases` adds the names printed beside the key as its equal
// (`team-item-printed-pairs.ts › printedSynonyms`: that section moved there along the size cap with `sameName` and `ACRONYM` in the
// P9h6a review round). The reverse key that reads them: `team-item-keys.ts › reverseKey` (this file never imports it). Pure; suite:
// teamitemsio.
import type { ItemFact } from "@/lib/quiz/team-items-reads";
import type { DraftContext } from "@/lib/team/team-item-drafts";
import { keyTextOf, slotText } from "@/lib/concepts/concept-item-checks";
import { KEY_TERM_WORDS, keyContentWords } from "@/lib/concepts/concept-item-terms";
import { FUNCTION_WORDS, hypernymOf } from "@/lib/concepts/concept-item-words";
import { slideTitleTerms } from "@/lib/concepts/concept-item-keys";
import { acronymSpelled } from "@/lib/concepts/concept-item-cues";
import { STEM_TAIL, stemSiblings } from "@/lib/concepts/concept-match-shapes";
import { STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { compactForm, hasPhrase, normalizeDe, stemMatch, stripLeading, tokensOf } from "@/lib/concepts/concept-normalize";
import { headWordsOf, twinNamesOf } from "@/lib/concepts/concept-head-names";
import { ACRONYM, printedSynonyms, sameName } from "@/lib/team/team-item-printed-pairs";

const compact = (s: string) => compactForm(stripLeading(normalizeDe(s)));
/** A unit's slides run past its last page over the pages no unit covers, at most this many (the Reader's skips:
 *  the Hämatopoese picture two pages after „Blutbildung“) — such a page counts only when it prints the key. */
const ORPHAN_PAGES = 2;
/** Does the page print `t` as the key's bracketed alias, or the key as `t`'s („Standardabweichung (SD)“,
 *  „Immundefekte (Immundefizienz)“)? Normalised. */
const bracketAlias = (page: string, key: string, t: string): boolean => {
  const [k, n] = [normalizeDe(key), normalizeDe(t)];
  return !!k && !!n && (page.includes(`${k} (${n})`) || page.includes(`${n} (${k})`));
};
/**
 * [P9e Could 1, Should 1 (a); review P9E-COR-2] The page forms a subject key naming its unit takes from that unit's
 * slide titles (`concept-item-keys.ts › slideTitleTerms`, never a heading word alone): the title of the key's own
 * anchor page, and of an uncovered page after the unit (`ORPHAN_PAGES`) that prints the key — never the key or the
 * unit itself, never a hypernym or hyponym of the key, never another unit's name. A title is accepted (`forms`)
 * only as a synonym on record: a form the fact already accepts or aliases, or the key's bracketed alias on that page
 * (`bracketAlias`: „Standardabweichung (SD)“ under the slide „SD“); any other title term stays `pending` — never
 * graded right, never a rival that retires the cue (`team-item-acceptance.ts › judgeCandidates`). `owners`: the fact
 * and list-member terms of the lexicon spelled as such a title outside the key's unit, which then name the key (the
 * overview's „Immundefekte“ beside „Immundefizienz“ under the slide „Immundefekte“). [P9g, the fifth live run's
 * Should 3] Another slide of the key's unit that no other unit covers adds a one-word title term the key's fact
 * prints by its stem (`concept-match-shapes.ts › stemSiblings`: „Stammbaum der Hämatopoese“ under a unit whose fact
 * reads „hämatopoetische Stammzelle“): the same thing named twice on the record, pending like any title not on it;
 * a sub-topic title the fact does not print („Signifikanztest“) still names nothing. [P9h6, run 12's S3 (IT12-2)] Every slide of the
 * key's unit is read so, a slide another unit also covers too, and the stem may stand on the key fact's own page as printed, not
 * only in the fact's words: run 12's L40 „Blutbildung“ (p10 „Bildung im roten Knochenmark“, printing „(hämatopoetische Stammzelle)“)
 * graded „Hämatopoese“ wrong — its title on p12, which the unit „Hämatopoetische Stammzelle“ (10–12) also covers. Still pending.
 */
export function slideForms(c: Pick<DraftContext, "units" | "slides" | "lexicon" | "conceptFacts">, f: ItemFact, unitName: string): { forms: string[]; pending: string[]; owners: string[] } {
  const none = { forms: [], pending: [], owners: [] };
  const unit = (c.units ?? []).find((u) => u.id === f.conceptId);
  const label = keyTextOf(f);
  if (!unit || !c.slides || f.keySlot !== "subject" || (f.facet !== "definition" && f.type !== "definition") || !sameName(label, unitName)) return none;
  const covered = (p: number) => (c.units ?? []).some((u) => u.sourceId === unit.sourceId && u.pageFrom <= p && p <= u.pageTo);
  const slide = (p: number) => c.slides!.get(`${unit.sourceId}|${p}`);
  const printsKey = (p: number) => { const s = slide(p); const n = normalizeDe(`${s?.title ?? ""}\n${s?.text ?? ""}`); return [label, unitName].some((k) => !!normalizeDe(k) && hasPhrase(n, normalizeDe(k))); };
  const pages = new Set<number>(f.sourceId === unit.sourceId && unit.pageFrom <= f.page && f.page <= unit.pageTo ? [f.page] : []);
  for (let p = unit.pageTo + 1; p - unit.pageTo <= ORPHAN_PAGES && slide(p) && !covered(p); p++) if (printsKey(p)) pages.add(p);
  const factSlide = slide(f.page), printed = f.sourceId === unit.sourceId && factSlide ? `${factSlide.title}\n${factSlide.text}` : "";   // [P9h6, S3]
  const factWords = tokensOf(normalizeDe(`${f.text}\n${f.anchor}\n${printed}`)).flatMap((w) => w.split("-"));
  const stemPrinted = (t: string) => { const w = tokensOf(stripLeading(normalizeDe(t))); return w.length === 1 && factWords.some((x) => x === w[0] || stemSiblings(w[0], x, STEM_TAIL, Infinity)); };
  const termsOf = (p: number, keep: (t: string) => boolean) => { const s = slide(p); return s ? slideTitleTerms(s.title, s.text).filter(keep).map((t) => ({ t, page: normalizeDe(`${s.title}\n${s.text}`) })) : []; };
  const unitPages = Array.from({ length: Math.max(0, unit.pageTo - unit.pageFrom + 1) }, (_, i) => unit.pageFrom + i).filter((p) => !pages.has(p));
  const unitNames = (c.units ?? []).map((u) => u.name);
  const titled = [...[...pages].flatMap((p) => termsOf(p, () => true)), ...unitPages.flatMap((p) => termsOf(p, stemPrinted))]
    .filter(({ t }) => !sameName(t, label) && !sameName(t, unitName) && !hypernymOf(t, label) && !hypernymOf(label, t) && !unitNames.some((n) => sameName(n, t)));
  const onRecord = new Set([...f.accept.map((a) => a.form), ...(f.aliases ?? [])].map(compact));
  const synonym = ({ t, page }: { t: string; page: string }) => onRecord.has(compact(t)) || bracketAlias(page, label, t);
  const forms = [...new Set(titled.filter(synonym).map((x) => x.t))];
  const pending = [...new Set(titled.filter((x) => !synonym(x)).map((x) => x.t))].filter((t) => !forms.includes(t));
  const mine = new Set(c.conceptFacts.filter((x) => x.conceptId === f.conceptId).map((x) => x.id));
  const owners = c.lexicon.terms.filter((t) => (t.ownerKind === "fact" || t.ownerKind === "set_member") && !mine.has(t.ownerId)
    && [...forms, ...pending].some((x) => compact(x) === compact(t.label))).map((t) => t.ownerId);
  return { forms, pending, owners };
}
/** A name a synonym pair may pair: letters, no digit, at most `KEY_TERM_WORDS` content words. */
const nameLike = (t: string) => /\p{L}/u.test(t) && !/\d/.test(t) && keyContentWords(t) <= KEY_TERM_WORDS;
/** Is `t` the key with one more word before or after it, a modifier and no function word („Asthma bronchiale“,
 *  „allergisches Asthma“ for „Asthma“): a variant of the key's term, which a cue may admit beside it. */
function variantOf(key: string, t: string): boolean {
  const k = tokensOf(stripLeading(normalizeDe(key))), w = tokensOf(stripLeading(normalizeDe(t)));
  if (!k.length || w.length !== k.length + 1) return false;
  const same = (xs: string[]) => xs.every((x, i) => x === k[i] || stemMatch(k[i], x));
  const extra = same(w.slice(1)) ? w[0] : same(w.slice(0, -1)) ? w[w.length - 1] : "";
  return /^[a-z][a-z-]{2,}$/.test(extra) && !STOPWORDS.has(extra) && !FUNCTION_WORDS.has(extra);
}
/**
 * [P9f, the fourth live run's Should 2] The lexicon's rivals of a key that are printed on the key's pages (its fact's
 * page and its unit's) as the same answer. An expansion on record — a definition fact of the key's unit pairing an
 * acronym with its words („mittlerer korpuskulärer Hämoglobingehalt: MCH“, R23) — or the acronym key spelled out
 * word by word (`acronymSpelled`) is accepted (`forms`). Any other synonym on record (a definition fact pairing two
 * names, no number: „Immunglobuline = Antikörper“) and a variant of the key's term (`variantOf`: the slide
 * „Allergien – Asthma bronchiale“ for the key „Asthma“, R14) stay `pending`: never graded right, never a leak, never a
 * rival that retires the cue (`team-item-acceptance.ts › judgeCandidates`). `owners`: their lexicon owners, the key's
 * own from then on. A rival that is a different answer — a threshold its definition states („Thrombozytopenie: <
 * 150.000/μl“), a list member printed elsewhere („Allergisches Asthma“ on another slide) — is none of these. [P9h2, K7]
 * Nor is the fact's own term: with its label lead gone (`valueLead`) its whole line („Lebensdauer: 120 Tage“ for
 * „120 Tage“) read as a pending variant, and an exact pending form is never graded right. [P9h5, SYS10-1] A name „X-e H“ of the key
 * „X“, H a head noun of its list, is the key's own name, no pending variant (`concept-head-names.ts › twinNamesOf`). [P9h6, run 12's
 * S3] The names the deck prints beside the key as its equal join them (`printedSynonyms`: accepted on these pages, pending on the
 * source's others), each lexicon term spelled so an owner: P9f's „Streuung = Dispersion“ printed on the key's page is accepted now.
 * [P9h6 review GEN-1] `printed`: the accepted forms only a printed equal gave (`cueKey` keeps them out of a cue's leak check).
 */
export function pageAliases(c: Pick<DraftContext, "units" | "slides" | "lexicon" | "conceptFacts"> & Partial<Pick<DraftContext, "sets">>, f: ItemFact, label: string): { forms: string[]; pending: string[]; owners: string[]; printed: string[] } {
  const unit = (c.units ?? []).find((u) => u.id === f.conceptId && u.sourceId === f.sourceId);
  const pages = new Set([f.page, ...(unit ? Array.from({ length: Math.max(0, unit.pageTo - unit.pageFrom + 1) }, (_, i) => unit.pageFrom + i) : [])]);
  const texts = [...pages].flatMap((p) => { const s = c.slides?.get(`${f.sourceId}|${p}`); return s ? [normalizeDe(`${s.title}\n${s.text}`)] : []; });
  const defined = (t: string) => nameLike(t) && nameLike(label) && c.conceptFacts.some((x) => x.conceptId === f.conceptId && x.teachable !== false && x.type === "definition"
    && ((sameName(slotText(x.subject), t) && sameName(slotText(x.value), label)) || (sameName(slotText(x.subject), label) && sameName(slotText(x.value), t))));
  const expansion = (a: string, b: string) => ACRONYM.test(a.trim()) && keyContentWords(b) >= 2;
  const forms = new Set<string>(), pending = new Set<string>(), owners: string[] = [];
  for (const term of c.lexicon.terms) {
    const t = term.label;
    if (term.ownerKind === "seed" || term.ownerId === f.id || sameName(t, label) || !texts.some((x) => hasPhrase(x, normalizeDe(t)))) continue;
    const pair = defined(t);
    const alias = (pair && (expansion(label, t) || expansion(t, label))) || (ACRONYM.test(label.trim()) && acronymSpelled(t, label) === t);
    if (!alias && !pair && !variantOf(label, t)) continue;
    (alias ? forms : pending).add(t);
    owners.push(term.ownerId);
  }
  const raw = [...pages].flatMap((p) => { const s = c.slides?.get(`${f.sourceId}|${p}`); return s ? [`${s.title}\n${s.text}`] : []; });
  const twins = twinNamesOf(label, headWordsOf(unit?.name, c.sets?.get(f.setId ?? "")?.name), c.lexicon.terms, raw);
  twins.forms.forEach((t) => forms.add(t));
  owners.push(...twins.owners);
  const printed = printedSynonyms(c, f.sourceId, pages, label), had = new Set([...forms].map(compact));   // [P9h6, S3]
  printed.forms.forEach((t) => forms.add(t));
  printed.pending.forEach((t) => pending.add(t));
  const spelled = new Set([...printed.forms, ...printed.pending].map(compact));
  for (const t of c.lexicon.terms) if (t.ownerKind !== "seed" && t.ownerId !== f.id && !owners.includes(t.ownerId) && [t.label, ...t.forms].some((x) => spelled.has(compact(x)))) owners.push(t.ownerId);
  return { forms: [...forms], pending: [...pending].filter((t) => ![...forms].some((x) => compact(x) === compact(t))), owners, printed: printed.forms.filter((t) => !had.has(compact(t))) };
}
