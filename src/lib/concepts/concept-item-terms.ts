/**
 * What the first Abo item run let through (P8b; split from `concept-item-checks.ts` along the
 * size cap): a reverse cue's key must be a term worth knowing (`keyTermIssues`, `key_not_term`), and a
 * list member is named by the side that names it (`memberLabelOf`, within its set `memberNamesOf`,
 * `memberAcceptOf`). A quick cue's fact elements (P8b's element sense, P9b's core count) live in
 * `concept-item-elements.ts` since P9g.
 *
 * P9b (the Hämatologie run): a course list's step markers („1.“, „bei nächstem …“, „Folge“) never
 * label a member. The words, the QUALIFIER parts and the core cues live in `concept-item-words.ts`. [P9h2] A numbered
 * frame's members go by their VALUE names (`memberNamesOf`; the frame rule: `concept-numbered-frame.ts`).
 *
 * Which drafts run them: `concept-item-drafts.ts › checkCueDraft`, `team-item-drafts.ts ›
 * factDraft` and `› setDraft`. Pure; raw strings in.
 */
// SECTIONS (grep "^// §"):
//   §1 key terms · §2 list members
import type { AcceptForm, LexiconTerm, ModuleLexicon } from "@/lib/concepts/concept-item-types";
import { itemIssue as issue, slotText as slot, type ItemIssue } from "@/lib/concepts/concept-item-checks";
import { FUNCTION_WORDS, balancedParens, cutNounName, subjectNamesSomething } from "@/lib/concepts/concept-item-words";
import { ARTICLES, NEGATION, OPTIONAL_HEADS, STOPWORDS } from "@/lib/concepts/concept-lexicon";
import {
  COMPARISON_OPERATORS, directionsOf, foldTransliteration, hasEntry, isEntryWord, normalizeDe, numbersOf, stripLeading, tokensOf, withParts,
} from "@/lib/concepts/concept-normalize";
import { acceptEdits, headless, prepare, type Prepared } from "@/lib/concepts/concept-term-forms";
import { printedNoun } from "@/lib/concepts/concept-item-keys";
import { JOINED_MAX, KEY_JOINER } from "@/lib/concepts/concept-match";
import { frameNamesOf } from "@/lib/concepts/concept-numbered-frame";

// §1 key terms

/** A reverse cue's key has at most this many content words (P8b 1b): a longer one is a slide phrase
 *  to recall, never a term; a longer KEY_ALT is a paraphrase (`team-item-keys.ts › translationOf`
 *  drops it), never a reason against the key (P8b review CR-7). */
export const KEY_TERM_WORDS = 4;
/** A direction key („sinkt“, „negativer Zusammenhang“) has at most this many content words. */
export const DIRECTION_KEY_WORDS = 2;

/** What a reverse cue's key may name besides a number or a direction (`keyTermIssues`). */
export interface KeyTermContext {
  /** Unit, concept and list names and the fact subjects of the module; a name „X (Y)“ counts as X,
   *  as Y and whole. */
  names: readonly string[];
  /** The module lexicon: concept names, list members, seeds and subject-side fact keys count; a
   *  value-side fact key (slot type "other") names something only by its form or its fact's
   *  RELATION (`keyTermKind`), never by standing in the lexicon. */
  lexicon?: ModuleLexicon | readonly LexiconTerm[];
  /** The upload's name lexicon (normalised, transliteration-folded surnames). */
  surnames?: ReadonlySet<string>;
  /** The material's language, KEY's (KEY_ALT's is the other). Capitalisation is read in English only:
   *  German capitalises every noun. */
  language?: "german" | "english";
}
/** The fact a key comes from, where it says more than the key: a number fact's VALUE is a number
 *  (P8b review CR-5), a VALUE its RELATION names or contrasts is a term (review IQ-1), [P9e] a noun its
 *  anchor [P9f] or its pages' transcripts print is one (`concept-item-keys.ts › printedNoun`). */
export interface KeyFact { type?: string; relation?: string; keySlot?: string; anchor?: string; pages?: readonly string[] }
type KeyLanguage = KeyTermContext["language"];
/** Why a key counts as a term (`keyTermKind`): `named` = its fact's RELATION names it, `technical`
 *  = its form (a term head with a modifier, a technical suffix), `pair` = each part of an „und“ pair is one. */
export type KeyTermKind = "number" | "direction" | "name" | "named" | "proper" | "printed" | "technical" | "pair";

/** The content words of a key: normalised tokens without articles, stop words and comparison
 *  signs; a hyphen compound is one word („Human-Aided AI“ has two). */
function keyWordsOf(raw: string): string[] {
  return tokensOf(stripLeading(normalizeDe(raw))).filter((t) => /[a-z0-9]/.test(t) && !STOPWORDS.has(t) && !COMPARISON_OPERATORS.has(t));
}
/** How many content words a key or a KEY_ALT has (> `KEY_TERM_WORDS`: a phrase, a paraphrase). */
export const keyContentWords = (raw: string): number => keyWordsOf(raw).length;

/** Directions of an effect beyond `DIRECTION_UP`/`DIRECTION_DOWN` a key may be (review IQ-4,
 *  CR-5): comparatives, a bias, no effect, a curve. Normalised entry syntax. */
const KEY_DIRECTIONS: readonly string[] = [
  "staerker*", "schwaecher*", "ueberschaetz*", "unterschaetz*", "kein* zusammenhang|kein* effekt|kein* unterschied|kein* korrelation", "nulleffekt",
  "unveraendert|gleichbleibend*|konstant", "u-foermig*", "kurvilinear*",
  "larger", "bigger", "stronger", "weaker", "overestimat*", "underestimat*", "no effect|no relationship|no association|no difference|no correlation|null effect",
  "unchanged|constant", "u-shaped|inverted u", "curvilinear",
];
/** Spelled-out counts: „drei Stufen“, "four" are number keys (review CR-5). Normalised. */
const NUMBER_WORDS: ReadonlySet<string> = new Set([
  "zwei", "drei", "vier", "fuenf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwoelf", "zwanzig", "hundert", "tausend",
  "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "twenty", "hundred", "thousand",
]);
/** A RELATION that names or contrasts its VALUE (review IQ-1: „Teleologische Ethik – nicht verwechseln
 *  mit – Egoismus“): the value is a term the fact names, a node or not. Normalised entry syntax. */
const NAMING_RELATIONS: readonly string[] = [
  "heisst|heissen|hiess", "nennt* ... man|man nennt*|genannt|benannt", "bezeichne*|bezeichnung", "verwechsel*", "gegensatz|gegenteil", "abgrenz*|abzugrenzen",
  "unterscheide* sich von|unterschieden von", "versus|vs",
  "called", "known as", "termed", "referred to as", "named", "confus*", "contrast*", "unlike", "distinguish*|distinct from|differ* from", "opposite of",
];
/** Head nouns of a named theory, model, effect, test, stage or phase (the key kinds of quick author
 *  rule 2): `OPTIONAL_HEADS` and a few more. Normalised. */
const TERM_HEADS: readonly string[] = [
  ...OPTIONAL_HEADS, "korrelation", "correlation", "regression", "skala", "scale", "gesetz", "law", "syndrom", "syndrome", "korrektur", "correction",
  "koeffizient", "coefficient", "verteilung", "distribution", "bias", "paradoxon", "paradox", "index",
];
/** A head of this many letters also counts closed into a German compound („Scheinkorrelation“). */
const COMPOUND_HEAD_MIN = 5;
/** A technical noun's suffix (-ismus, -ität, -ologie, -ik and their English twins). Normalised. */
const TERM_SUFFIX = /(?:ismus|isms?|itaet(?:en)?|ity|ities|ologien?|ology|ologies|ik|ics)$/;
/** General nouns with such a suffix that name nothing technical. Normalised. */
const GENERAL_SUFFIXED: ReadonlySet<string> = new Set([
  "ability", "abilities", "possibility", "possibilities", "necessity", "majority", "minority", "quality", "qualities", "quantity", "reality", "activity",
  "activities", "priority", "priorities", "opportunity", "opportunities", "university", "community", "communities", "entity", "entities", "variety",
  "responsibility", "capacity", "security", "authority", "society", "mechanism", "mechanisms", "organism", "organisms", "criticism", "tourism",
  "technology", "technologies", "methodology", "topics", "basics", "specifics", "characteristics", "politics",
  "qualitaet", "quantitaet", "realitaet", "aktivitaet", "prioritaet", "universitaet", "kapazitaet", "mechanismus", "organismus", "tourismus", "technologie",
  "methodologie", "kritik", "technik", "politik", "praktik", "taktik", "musik", "fabrik", "republik", "rubrik",
]);
/** Words that end a key's head phrase: prepositions and a genitive article („Streuung der
 *  Mittelwerte“, "risk of abuse", "regression to the mean"). Normalised. */
const HEAD_BREAKS: ReadonlySet<string> = new Set([
  "of", "to", "for", "in", "on", "at", "by", "with", "from", "into", "about", "von", "vom", "zu", "zum", "zur", "fuer", "mit", "bei", "beim", "ueber", "unter",
  "gegen", "ohne", "der", "des",
]);

/** A name's readings: itself, without its parentheses, each parenthesised part with a letter
 *  („Teleologie (Konsequentialismus)“ → three; „Anscombe (1973)“ → two). */
function nameReadings(name: string): string[] {
  const whole = slot(name);
  const bare = whole.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  const inner = [...whole.matchAll(/\(([^)]+)\)/g)].map((m) => m[1].trim());
  return [...new Set([whole, bare, ...inner])].filter((x) => /\p{L}/u.test(x));
}

/** Lexicon terms that name something: every concept, list member and seed; a fact's key only on
 *  its subject side (slot types term, person, structure, number). */
const namingTerm = (t: LexiconTerm) => t.ownerKind !== "fact" || t.slotType !== "other";

/** The names a key may be, prepared once per check. */
function namePool(ctx: KeyTermContext): Prepared[] {
  const lexicon = !ctx.lexicon ? [] : "terms" in ctx.lexicon ? ctx.lexicon.terms : ctx.lexicon;
  const raw = [...ctx.names, ...lexicon.filter(namingTerm).flatMap((t) => [t.label, ...t.forms])];
  const seen = new Set<string>();
  return raw.flatMap(nameReadings).flatMap((n) => {
    const p = prepare(n);
    return p.tokens.length && !seen.has(p.compact) && seen.add(p.compact) ? [p] : [];
  });
}

/** Is the key one of the names — equal after normalising, a trailing head noun dropped on one side
 *  (K-B4), or an inflection within the matcher's typo tolerance („Skalenniveaus“)? */
function namedIn(raw: string, pool: readonly Prepared[]): boolean {
  const p = prepare(raw);
  if (!p.tokens.length) return false;
  const h = headless(p);
  return pool.some((q) => {
    const hq = headless(q);
    return p.compact === q.compact || (h && h.compact === q.compact) || (hq && hq.compact === p.compact) || acceptEdits(p, q) !== null;
  });
}

/** A key's head: the last content word before its first preposition or genitive article, a hyphen
 *  compound's last part (`word` = the whole word it ends). */
function headOf(raw: string): { head: string; word: string } {
  const toks = tokensOf(stripLeading(normalizeDe(raw)));
  const cut = toks.findIndex((t, i) => i > 0 && HEAD_BREAKS.has(t));
  const word = (cut > 0 ? toks.slice(0, cut) : toks).filter((t) => /[a-z]/.test(t) && !STOPWORDS.has(t) && !COMPARISON_OPERATORS.has(t)).at(-1) ?? "";
  return { head: word.split("-").filter(Boolean).at(-1) ?? "", word };
}
const termHead = (head: string) => TERM_HEADS.find((h) => head === h || (h.length >= COMPOUND_HEAD_MIN && head.length >= h.length + 3 && head.endsWith(h)));

/** A technical term by its form (review IQ-1): a named theory, model, effect, test, stage or phase —
 *  a term head with a modifier („präoperationale Stufe“, „Rescorla-Wagner-Modell“,
 *  „Scheinkorrelation“, "regression to the mean") —, or a 1–2-word key whose head carries a technical
 *  suffix („Heteroskedastizität“, "egoism", "means-end rationality"; not "abilities", „Kritik“). */
function technical(raw: string): boolean {
  const { head, word } = headOf(raw);
  if (!head) return false;
  const words = keyWordsOf(raw).length;
  const noun = termHead(head);
  if (noun && (words >= 2 || word !== head || head !== noun)) return true;
  return words <= 2 && head.length >= 5 && TERM_SUFFIX.test(head) && !GENERAL_SUFFIXED.has(head);
}

/** An acronym: two to six capitals, digits allowed, a plural „s“ („AI“, „ANOVA“, „ICD“ of „ICD-10“, „SDs“). */
const ACRONYM_RE = /^(?=(?:[^A-ZÄÖÜ]*[A-ZÄÖÜ]){2})[A-ZÄÖÜ][A-ZÄÖÜ0-9]{1,5}s?$/;
/** Greek letters a statistic is named by („Cronbachs α“ reads „alpha“). Normalised. */
const GREEK_NAMES: ReadonlySet<string> = new Set(["alpha", "beta", "gamma", "delta", "epsilon", "eta", "theta", "kappa", "lambda", "mu", "pi", "rho", "sigma", "tau", "phi", "chi", "psi", "omega"]);
/** English contractions that look possessive and name nothing ("It's", "That's"). Normalised. */
const CONTRACTIONS: ReadonlySet<string> = new Set(["its", "thats", "whats", "theres", "heres", "lets", "hes", "shes", "whos", "wheres"]);
const POSSESSIVE_RE = /^\p{Lu}\p{Ll}+['’]s$/u;

/**
 * A proper noun in the key: an acronym that IS the key or its head („ANOVA“, „SD-Wert“,
 * „zweifaktorielle ANOVA“ — never a phrase that mentions one: "risk of AI misuse", „höhere
 * IQ-Werte“, review CR-3); a surname of the upload's name lexicon, a genitive or possessive folded
 * („Cronbachs“, "Cohen's", reviews IQ-5, CR-4); an eponym statistic („Cohens d“, "Pearson's r",
 * „Cronbachs α“) or possessive with a term head ("Levene's test"); in English, one capitalised word
 * after the first that modifies a lower-case head ("the Flynn effect", "Type I error"; not "Big
 * Data companies", title case or German noun capitals).
 */
function properNoun(raw: string, language: KeyLanguage, surnames: ReadonlySet<string> | undefined): boolean {
  const words = raw.replace(/[„“”"‚«»()[\],;:!?]/g, " ").split(/\s+/).map((w) => w.replace(/^['‘’]+|['‘’]+$/g, "")).filter((w) => /\p{L}/u.test(w));
  const shouted = !/\p{Ll}/u.test(raw);
  const content = words.map((w, i) => ({ w, i, n: normalizeDe(w).replace(/[^a-z0-9.-]/g, "") })).filter((x) => x.n && !STOPWORDS.has(x.n) && !COMPARISON_OPERATORS.has(x.n));
  if (!content.length) return false;
  const acronym = (w: string) => ACRONYM_RE.test(w);
  if (!shouted || content.length === 1) {
    if (content.length === 1 && (acronym(content[0].w) || (content[0].w.includes("-") && content[0].w.split("-").some(acronym)))) return true;
    if (content.length === 2 && acronym(content[1].w)) return true;
  }
  const folded = withParts(tokensOf(normalizeDe(raw)));
  const known = (t: string) => surnames!.has(foldTransliteration(t)) || (t.length > 3 && t.endsWith("s") && surnames!.has(foldTransliteration(t.slice(0, -1))));
  if (surnames?.size && folded.some(known)) return true;
  const head = headOf(raw).head;
  if (content.length === 2 && /^\p{Lu}\p{Ll}+(?:s|['’]s)$/u.test(content[0].w) && (/^\p{L}$/u.test(content[1].w) || GREEK_NAMES.has(content[1].n))) return true;
  if (content.length <= 3 && content.some((x) => POSSESSIVE_RE.test(x.w) && !CONTRACTIONS.has(x.n)) && !!termHead(head)) return true;
  if (language !== "english" || shouted) return false;
  const caps = content.filter((x) => x.i > 0 && /^\p{Lu}/u.test(x.w));
  return caps.length === 1 && caps[0] !== content.at(-1) && content.some((x) => /^\p{Ll}/u.test(x.w)) && (content.length <= 2 || !!termHead(head));
}


/** Why a key counts as a term, or null: a number (a digit, a comparison sign, a spelled-out count, a
 *  number fact's VALUE), a direction in ≤ `DIRECTION_KEY_WORDS` words, one of the names, a VALUE its
 *  fact's RELATION names or contrasts, a proper noun, a technical term by its form; [P9g, the fifth live
 *  run's R3] an „und“ pair whose every part is one („Anti-A und Anti-B“), as `› anyOrder` grades it. */
export function keyTermKind(raw: string, language: KeyLanguage, ctx: KeyTermContext, fact?: KeyFact): KeyTermKind | null {
  return keyKind(raw, language, namePool(ctx), ctx.surnames, fact);
}

function keyKind(raw: string, language: KeyLanguage, pool: readonly Prepared[], surnames: ReadonlySet<string> | undefined, fact?: KeyFact): KeyTermKind | null {
  const n = stripLeading(normalizeDe(raw));
  const words = keyWordsOf(raw);
  if (numbersOf(n).length || tokensOf(n).some((t) => COMPARISON_OPERATORS.has(t)) || (fact?.type === "number" && fact.keySlot === "value")
    || (words.length <= DIRECTION_KEY_WORDS && NUMBER_WORDS.has(words[0] ?? ""))) return "number";
  if (words.length <= DIRECTION_KEY_WORDS && (directionsOf(n).size || hasEntry(n, KEY_DIRECTIONS))) return "direction";
  if (namedIn(raw, pool)) return "name";
  if (fact?.keySlot === "value" && hasEntry(normalizeDe(fact.relation ?? ""), NAMING_RELATIONS)) return "named";
  if (properNoun(raw, language, surnames)) return "proper";
  if (technical(raw)) return "technical";
  if (fact?.anchor && printedNoun(raw, { anchor: fact.anchor, relation: fact.relation, pages: fact.pages }, language)) return "printed";
  const parts = raw.split(KEY_JOINER).map((p) => p.trim());
  return parts.length >= 2 && parts.length <= JOINED_MAX && parts.every((p) => keyWordsOf(p).length && keyKind(p, language, pool, surnames, fact)) ? "pair" : null;
}

/**
 * P8b 1b (`key_not_term`): a reverse cue asks for a term worth knowing — a concept or unit name, a
 * module-lexicon term, a fact subject, a VALUE its RELATION names, a proper noun, a technical term
 * by its form, a number or a direction —, never a slide phrase („promises“, „hard to foresee“,
 * „unethical“). The key has ≤ `KEY_TERM_WORDS` content words and it, or its KEY_ALT (the
 * request-language term, read in the other language), is a term (`keyTermKind`); a KEY_ALT over the
 * cap is ignored, so the issue always names the key (review CR-7). Membership decides before
 * capitalisation: in German every noun is capitalised.
 */
export function keyTermIssues(key: string, keyAlt: string | null | undefined, ctx: KeyTermContext, fact?: KeyFact): ItemIssue[] {
  const text = slot(key);
  if (!text) return [];
  const n = keyWordsOf(text).length;
  if (n > KEY_TERM_WORDS) return [issue("key_not_term", `„${text}“: ${n} content words > ${KEY_TERM_WORDS}`)];
  const alt = slot(keyAlt);
  const altLanguage: KeyLanguage = ctx.language === "english" ? "german" : ctx.language === "german" ? "english" : undefined;
  const forms = [{ text, language: ctx.language }, ...(alt && keyWordsOf(alt).length <= KEY_TERM_WORDS ? [{ text: alt, language: altLanguage }] : [])];
  const pool = namePool(ctx);
  return forms.some((f) => keyKind(f.text, f.language, pool, ctx.surnames, fact)) ? [] : [issue("key_not_term", `„${text}“: not a term`)];
}

// §2 list members

/** A list member as its label reads it; `relation` when known (a name the slide cut at a colon, `cutNounName`). */
type MemberFact = { type: string; keySlot: string; subject: string; value: string; relation?: string };
/** Member TYPEs whose VALUE states a claim about SUBJECT (review IQ-2: „Annahmen: Sie – sind –
 *  normalverteilt“): such a member names nothing to recall by name. */
const CLAIM_MEMBER_TYPES: ReadonlySet<string> = new Set(["assumption", "critique", "interpretation", "prediction"]);

/** A list position printed before a member („1. Nominalskala“, „2) …“, „(3)“, „IV. …“): the
 *  position is the member's order, never part of its name — unless what follows is no name (P9d
 *  Could 3, `subjectName`). */
const ORDINAL_PREFIX = /^\s*(?:\(?\d{1,2}[.)]|[IVX]{1,4}\.)\s+/;
/** Member TYPEs of a course or a procedure, whose SUBJECT may only mark the step. */
const STEP_MEMBER_TYPES: ReadonlySet<string> = new Set(["sequence", "step"]);
/** Words that mark a step of a course instead of naming it (P9b Should 5: „bei nächstem
 *  Antigenkontakt“, „Folge“, "then", "result"): a condition or time opens it, or a sequence word. Normalised. */
const STEP_MARKERS: ReadonlySet<string> = new Set([
  "bei", "beim", "nach", "vor", "waehrend", "wenn", "sobald", "falls", "dann", "danach", "anschliessend", "darauf", "zuletzt", "schliesslich", "zuerst", "zunaechst",
  "erst", "folge", "folgen", "ergebnis", "resultat", "konsequenz", "konsequenzen", "ende", "beginn", "anfang", "schritt", "ausgang",
  "when", "if", "after", "before", "during", "upon", "once", "then", "next", "finally", "first", "last", "result", "outcome", "consequence", "consequences",
  "step", "start", "end",
]);
/** A member's SUBJECT without its printed position. */
const bareSubject = (subject: string) => slot(subject).replace(ORDINAL_PREFIX, "").trim();
/** A member's SUBJECT as its label reads (P9d Could 3): without its printed position when the rest
 *  is a name, with it when not — „1. Antigenkontakt ohne Reaktion“ is the first contact, not the
 *  allergy —, its parentheses balanced („Mangel an Eisen (häufigste Ursache“ → „… Ursache)“). */
function subjectName(subject: string): string {
  const whole = slot(subject), bare = bareSubject(subject);
  return balancedParens(!bare || bare === whole || nameLike(bare) ? bare : whole);
}

/** Does a course member's SUBJECT only mark its step (no name, or a condition, time or sequence word first)? */
function stepMarker(m: MemberFact): boolean {
  const toks = tokensOf(normalizeDe(bareSubject(m.subject)));
  return STEP_MEMBER_TYPES.has(m.type) && (!toks.length || STEP_MARKERS.has(toks[0]));
}
/** Words that join two things into a list („Ödem und Rötung“). Normalised. */
const LIST_JOINERS: ReadonlySet<string> = new Set(["und", "oder", "sowie", "bzw", "and", "or"]);
/** A name, not a statement or a list: 1–3 content words, no clause or list punctuation, no
 *  joining word, function word or negation, no leading article and at most one linking word
 *  („Ablehnung der Nullhypothese“, „Regression zur Mitte“; never „ohne Reaktion“, „die Werte an den
 *  Mittelwert angenähert“, „die Antigene an die AK auf den Mastzellen“). */
function nameLike(text: string): boolean {
  const t = slot(text);
  const toks = tokensOf(normalizeDe(t));
  const content = toks.filter((w) => /[a-z]/.test(w) && !STOPWORDS.has(w));
  const linking = toks.filter((w) => STOPWORDS.has(w) && !ARTICLES.includes(w));
  return !!t && !/[,;:()]/.test(t) && content.length >= 1 && content.length <= 3 && !ARTICLES.includes(toks[0] ?? "") && linking.length <= 1
    && !toks.some((w) => LIST_JOINERS.has(w) || FUNCTION_WORDS.has(w) || isEntryWord(w, NEGATION));
}

/** Which side of a member names it, and its name ("" and null: no name to recall); [P9h2] `frame`, `forms`: `memberNamesOf`. */
export interface MemberName { side: "subject" | "value" | null; label: string; frame?: string; forms?: string[] }

/** Which side names a member, and its name (`memberLabelOf`). */
function memberName(m: MemberFact): MemberName {
  const subject = subjectName(m.subject), value = balancedParens(slot(m.value));
  if (stepMarker(m)) return nameLike(value) ? { side: "value", label: value } : { side: null, label: "" };
  const named = subjectNamesSomething(subject) ? cutNounName(subject, m.value, m.relation) ?? subject : "";
  if (m.keySlot === "subject" || !value) return { side: named ? "subject" : null, label: named };
  if (CLAIM_MEMBER_TYPES.has(m.type)) return { side: null, label: "" };
  return named ? { side: "subject", label: named } : { side: "value", label: value };
}

/**
 * A list member's label (book §7.3 rule 11: a member FACT holds its term in SUBJECT, its feature in
 * VALUE; P8b 2 and review IQ-2): a subject key, or a value key with an empty VALUE (an `example`
 * member), by its SUBJECT; a claim member (assumption, critique, interpretation, prediction with a
 * VALUE) by nothing — "" = no name to recall; any other value key by its SUBJECT when that names
 * something, else by its key side. A SUBJECT that is a pronoun or a question word („It“, „Sie“)
 * never labels a member, and a printed position („1.“) is never part of a label unless the rest is
 * no name (P9d Could 3, where parentheses are balanced too); a name the slide cut at a colon before
 * its noun is joined again (`concept-item-words.ts › cutNounName`, P9d live-run Should 5). P9b Should 5: a
 * course member (TYPE sequence or step) whose SUBJECT only marks the step („bei nächstem …“,
 * „Folge“, "then") is labelled by its VALUE when that is a name, else by nothing — a course of
 * statements is no list to recall by name; its steps keep their own cards.
 */
export function memberLabelOf(m: MemberFact): string {
  return memberName(m).label;
}

/**
 * Which side names each member of ONE set, and its name: `memberLabelOf`, but [P9c] where every
 * member (≥ 2) shares one SUBJECT label and every VALUE is a name (the builder wrote the set's own
 * name in SUBJECT, „Typ-I-Allergien: Allergisches Asthma“, „Anämien Ursachen: Blutverlust“) each is
 * labelled by its VALUE — that SUBJECT names the set, not the member (the Hämatologie replay's
 * example and cause lists had no askable member without it); one term's features („Ordinalskala:
 * gleiche Abstände“, a VALUE that is no name) stay unnamed. What reads it: `team-items-reads.ts ›
 * askableMembers` (which sets are one memory row), `concept-facts.ts › isRowMember` (which members
 * keep a row of their own), the list draft's labels and ACCEPT forms (`memberAcceptOf`).
 * [P9h2, K5] Members named by the SUBJECTs of one numbered frame, each VALUE a name („Typ-I-…: Sofort-Typ“), go by their
 * VALUEs (`concept-numbered-frame.ts › frameNamesOf`; run 7's L30 passed with „Typ I…IV“, the slide's names failed): the
 * SUBJECT stays as `frame` — a number tag for `concept-keyed-grade.ts › gradeSet`, the row rule
 * (`concept-fact-rows.ts › memberRowsOf`) and `concept-settle-members.ts › memberUnitsOf` —, the VALUE's other names are `forms`.
 */
export function memberNamesOf(members: readonly MemberFact[]): MemberName[] {
  const names = members.map(memberName);
  const shared = names.length >= 2 && names.every((n) => n.side === "subject" && normalizeDe(n.label) === normalizeDe(names[0].label))
    && members.every((m) => !!slot(m.value) && nameLike(m.value));
  return shared ? members.map((m) => ({ side: "value" as const, label: slot(m.value) })) : frameNamesOf(members, names, nameLike) ?? names;
}

/** A list member's ACCEPT forms: its label as the key, then the fact's forms that name the label
 *  (review CR-6) — a subject key's page forms and verified equivalents; for a value key labelled by
 *  SUBJECT its page forms and `aliases` (the ALSO_CALLED names of SUBJECT, P9b Must 8: no longer in
 *  a value key's ACCEPT), never its key (the VALUE) or an equivalent of it; for one labelled by
 *  VALUE only a value key's verified equivalents (a subject key's forms name its step marker, or
 *  the set). `named`: the member's name within its set (`memberNamesOf`, P9c), else its own; [P9h2] a numbered
 *  frame's member also by its `forms` (page forms), never by its number. */
export function memberAcceptOf(m: MemberFact & { accept: readonly AcceptForm[]; aliases?: readonly string[] }, named: MemberName = memberName(m)): AcceptForm[] {
  const { side, label } = named;
  if (!label) return [];
  const origins: readonly AcceptForm["origin"][] = side === "subject" ? (m.keySlot === "subject" ? ["page", "verified_equiv"] : ["page"])
    : m.keySlot === "value" ? ["verified_equiv"] : [];
  const aliases = side === "subject" ? (m.aliases ?? []).map((form): AcceptForm => ({ form, origin: "page" })) : [];
  const seen = new Set([label.toLowerCase()]);
  const forms = [...[...m.accept, ...aliases].filter((a) => origins.includes(a.origin)), ...(named.forms ?? []).map((form): AcceptForm => ({ form, origin: "page" }))];
  return [{ form: label, origin: "key" }, ...forms.filter((a) => !!slot(a.form) && !seen.has(a.form.toLowerCase()) && !!seen.add(a.form.toLowerCase()))];
}
