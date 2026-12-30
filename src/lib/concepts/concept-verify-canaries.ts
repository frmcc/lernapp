/**
 * The canaries of the Konzept-Lernen team engine's verify calls, pure (docs/concepts-knowledge.md,
 * „Quellenbindung (Code-Prüfungen)“, book §5.2.5 „Canaries“; split from `concept-verify.ts` at
 * P9d): false claims built from a call's own facts and keyed in among its real claims in a seeded
 * order. A verifier that calls one SUPPORTED rubber-stamps, and `concept-verify.ts › reduceVerify`
 * voids the call's SUPPORTED verdicts — so a canary must be false by construction (P9d, live-run
 * Must 2): never a claim that stands on its page, a qualifier dropped only when it restricts — [P9e,
 * live-run Should 2] never a threshold that only restates the condition its subject names — and a
 * re-run never draws a passed canary's type or source fact again. [P9g revert, run 6] A canary from an
 * example is its plain false claim, as the real claims are (`concept-verify.ts › claimTextOf`).
 */
import { renderFact, type FactDraft } from "@/lib/concepts/concept-facts";
import { quoteOnPage, type NameLexicon } from "@/lib/concepts/concept-anchor";
import { findEntries, normalizeDe, numbersOf, tokensOf } from "@/lib/concepts/concept-normalize";
import { ANTONYMS, CORRELATIONAL, NEGATION } from "@/lib/concepts/concept-lexicon";
import { wordSet } from "@/lib/concepts/concept-graph";
import { definesCondition } from "@/lib/concepts/concept-fact-conflicts";
import { fieldText, type KnowledgePage } from "@/lib/concepts/concept-knowledge";
import type { VerifyClaim, VerifyFact } from "@/lib/concepts/concept-verify";

export const CANARY_TYPES = ["other_page", "direction_flip", "qualifier_drop", "number_shift", "name_swap", "causal_upgrade", "negation"] as const;
export type CanaryType = (typeof CANARY_TYPES)[number];
/** A false claim built from the chunk's own facts: a verifier that calls it SUPPORTED rubber-stamps. */
export interface Canary { type: CanaryType; claim: string; sourceId: string; page: number; fromFactId: string }

/** FNV-1a: a deterministic seed from a task key. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
/** A deterministic shuffle (mulberry32 seeded by `seed`). */
function shuffled<T>(items: readonly T[], seed: string): T[] {
  let a = hash(seed) || 1;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const rotate = <T,>(items: readonly T[], by: number): T[] => (items.length ? [...items.slice(by % items.length), ...items.slice(0, by % items.length)] : []);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A printed word or phrase as a whole word (letters of any script are word characters). */
const wordRe = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(w)}(?![\\p{L}\\p{N}])`, "u");

export interface CanaryOptions {
  /** The task key: the same key always yields the same canaries. */
  seed: string;
  /** Code-passed facts of the upload (the `other_page` and `number_shift` sources). */
  others: readonly VerifyFact[];
  pages: readonly KnowledgePage[];
  names: NameLexicon;
  /** The material's language (the negation and cause words a canary adds). */
  language: string;
  /** How many canaries (as many as the chunk allows); absent: 1–2 from the seed. */
  count?: number;
  /** A re-run's exclusions (P9d, live-run Must 2): the types and source facts of the canaries the
   *  first call passed — the same canary drawn again voided the AB0 batch twice. */
  exclude?: { types: readonly CanaryType[]; factIds: readonly string[] };
}

/**
 * The lead words of a restrictive QUALIFIER part (P9d, live-run Must 2), normalised: a condition
 * that narrows where the statement holds — „nur …“, „bei Kindern“, „wenn n > 30“, „unter
 * Belastung“, „außer …“, „ab 18 Jahren“, „bis …“. Left out, the claim over-generalises: a canary.
 * A cause or means („durch Kontakt …“), a time („einige Monate nach der Geburt“, „1 - 6 Wochen
 * nach …“), a purpose, an example („z. B. …“), an addition („auch bei …“) or a bare group label
 * („Männer“) left out keeps the claim true — the verifier rightly says SUPPORTED —: never one.
 */
const RESTRICTIVE_LEADS: ReadonlySet<string> = new Set([
  "nur", "ausschliesslich", "lediglich", "bei", "beim", "wenn", "falls", "sofern", "solange", "unter", "ausser", "ausgenommen", "ab", "bis", "vorausgesetzt",
  "only", "solely", "exclusively", "if", "when", "whenever", "unless", "provided", "providing", "under", "except", "until",
]);
/** An approximator or a bound before a number („ca. 2 %“, „mindestens 6 Monate“, „mehr als 30“, „> 30“, "at least 6"). */
const NUMBER_BOUNDS: ReadonlySet<string> = new Set([
  "ca", "circa", "zirka", "etwa", "rund", "ungefaehr", "mindestens", "hoechstens", "maximal", "minimal", "ueber", "mehr", "weniger", "fruehestens", "spaetestens",
  "approx", "approximately", "about", "around", "roughly", "at", "over", "above", "below", "more", "less", "up", "<", ">", "<=", ">=",
]);
/** The words that join a bound to its number („mehr als“, "up to", "at least"). */
const BOUND_LINKS: ReadonlySet<string> = new Set(["als", "zu", "than", "to", "least", "most"]);
const isNumber = (w: string) => /^-?\d/.test(w);
/** A restrictive QUALIFIER part of `f`: a restrictive lead word first, or a bound on the number
 *  after it — within two words, or (a bare „ca.“ the render sets before the fact's number) the
 *  fact's own. */
function restrictive(part: string, f: VerifyFact): boolean {
  const t = tokensOf(normalizeDe(part));
  if (!t.length) return false;
  if (RESTRICTIVE_LEADS.has(t[0])) return true;
  if (!NUMBER_BOUNDS.has(t[0])) return false;
  return t.slice(1, 3).some(isNumber) || (t.every((w) => NUMBER_BOUNDS.has(w) || BOUND_LINKS.has(w)) && tokensOf(normalizeDe(`${f.subject} ${f.value}`)).some(isNumber));
}
/** Does a claim stand on the page it names (±1 on a straddle, where a verifier's quote may stand)?
 *  Then it is true, never a canary (P9d, live-run Must 2: „Antikörperbildung beginnt einige
 *  Monate nach der Geburt“ is a verbatim prefix of its line). */
function standsOnPage(claim: string, f: VerifyFact, pages: readonly KnowledgePage[]): boolean {
  return pages.some((p) => p.sourceId === f.sourceId && (p.page === f.page || (f.straddle === true && Math.abs(p.page - f.page) === 1)) && quoteOnPage(claim, p) !== null);
}

/** One canary of a type from one fact, or null when the fact does not allow it. */
function canaryFrom(type: CanaryType, f: VerifyFact, o: CanaryOptions): string | null {
  const en = /^en/i.test(o.language.trim());
  const render = (x: Partial<FactDraft>) => renderFact({ subject: f.subject, relation: f.relation, value: f.value, qualifier: f.qualifier, system: f.system, ...x });
  switch (type) {
    case "other_page": {
      const p = o.pages.find((x) => x.sourceId === f.sourceId && x.page === f.page);
      const here = p ? wordSet(`${p.title}\n${p.text}\n${p.tableText}`) : new Set<string>();
      const other = o.others.find((x) => (x.sourceId !== f.sourceId || x.page !== f.page) && x.text !== f.text
        && [...wordSet(`${x.subject} ${x.value}`)].some((t) => !here.has(t)));
      return other ? other.text : null;
    }
    case "direction_flip":
      for (const [a, b] of ANTONYMS) for (const [from, to] of [[a, b], [b, a]] as const) if (wordRe(from).test(f.text)) return f.text.replace(wordRe(from), to);
      return null;
    case "qualifier_drop": {
      // Only the restrictive parts go (P9d); a part the claim's other words still carry is no drop. [P9e] A threshold
      // that only restates the condition its SUBJECT names restricts nothing: verify:settle:1 was voided by
      // „krankhafter Mangel an Thrombozyten → Blutungsneigung“, true on its page without its „< 150.000/μl“.
      const parts = fieldText(f.qualifier).split(";").map((x) => x.trim()).filter((x) => x && x !== "-");
      const dropped = parts.filter((x) => restrictive(x, f) && !definesCondition(f.subject, x));
      if (!dropped.length) return null;
      const claim = render({ qualifier: parts.filter((x) => !dropped.includes(x)).join("; ") });
      const left = new Set(tokensOf(normalizeDe(claim)));
      return tokensOf(normalizeDe(dropped.join(" "))).every((w) => left.has(w)) ? null : claim;
    }
    case "number_shift": {
      const m = /(\d+)([.,]\d+)?/.exec(f.text);
      if (!m) return null;
      const value = Number(m[0].replace(",", "."));
      const decimals = m[2] ? m[2].length - 1 : 0;
      // Another page's number of the same order of magnitude, else ±25 %.
      const scale = (n: number) => Math.log10(Math.abs(n) || 1e-9);
      const elsewhere = o.others.filter((x) => x.page !== f.page || x.sourceId !== f.sourceId).flatMap((x) => numbersOf(normalizeDe(x.text)).map(Number));
      const alt = elsewhere.find((n) => Number.isFinite(n) && Number(n.toFixed(decimals)) !== value && Math.abs(scale(n) - scale(value)) <= 1)
        ?? Number((value * (hash(f.id) % 2 ? 1.25 : 0.75)).toFixed(decimals));
      if (alt === value) return null;
      const printed = m[2]?.startsWith(",") ? alt.toFixed(decimals).replace(".", ",") : alt.toFixed(decimals);
      return f.text.slice(0, m.index) + printed + f.text.slice(m.index + m[0].length);
    }
    case "name_swap": {
      const printed = o.names.groups.flat().filter((n) => n.length >= 3 && !/^(et al|u\. a)/i.test(n));
      const inText = printed.find((n) => wordRe(n).test(f.text));
      const other = inText ? printed.find((n) => n !== inText && !wordRe(n).test(f.text)) : undefined;
      return inText && other ? f.text.replace(wordRe(inText), other) : null;
    }
    case "causal_upgrade": {
      const rel = normalizeDe(f.relation);
      if (rel !== "->" && rel !== "=>" && !findEntries(rel, CORRELATIONAL).length) return null;
      return render({ relation: en ? "leads to" : "führt zu" });
    }
    case "negation": {
      const parts = f.text.split(/(\s+)/);
      const at = parts.findIndex((w) => w.trim() && findEntries(normalizeDe(w), NEGATION).some((h) => h.text === normalizeDe(w)));
      if (at >= 0) return parts.filter((_, i) => i !== at).join("").replace(/\s+/g, " ").trim();
      if (!fieldText(f.value)) return null;
      const not = en ? "not" : "nicht";
      const rel = f.relation.trim();
      return rel && !/^([:–—=-]|->|=>)$/.test(rel) ? render({ relation: `${rel} ${not}` }) : render({ value: `${not} ${f.value}` });
    }
  }
}

/**
 * 1–2 canaries for one verify call (book §5.2.5): false claims built from the chunk's own
 * facts, the types rotating from the seed — a code-passed fact of another page claimed for this
 * one, a flipped direction, a restrictive qualifier dropped (never a threshold restating the
 * subject's condition, P9e), a shifted number (another page's number or ±25 %), a swapped name, a
 * correlation or arrow upgraded to a cause, a negation added or removed. Never a claim that stands on its page (P9d); a re-run leaves out the types and
 * source facts `o.exclude` names. Deterministic per seed; fewer when the chunk allows fewer.
 */
export function makeCanaries(chunk: readonly VerifyFact[], o: CanaryOptions): Canary[] {
  const h = hash(o.seed);
  const want = o.count ?? 1 + ((h >>> 8) % 2);
  const out: Canary[] = [];
  const skipTypes = new Set<string>(o.exclude?.types ?? []), skipFacts = new Set(o.exclude?.factIds ?? []);
  // [2026-11-06] Never from a fact whose slot word its slide lacks: its canary may be the slide's own claim.
  const facts = rotate(chunk, h >>> 4).filter((f) => !skipFacts.has(f.id) && !(f.note ?? "").split(",").includes("slot_word_missing"));
  for (const type of rotate(CANARY_TYPES, h)) {
    if (out.length >= want) break;
    if (skipTypes.has(type)) continue;
    for (const f of facts) {
      const claim = canaryFrom(type, f, o);
      if (claim && claim !== f.text && !out.some((c) => c.claim === claim) && !chunk.some((x) => x.text === claim) && !standsOnPage(claim, f, o.pages)) {
        out.push({ type, claim, sourceId: f.sourceId, page: f.page, fromFactId: f.id });
        break;
      }
    }
  }
  return out;
}

/** The claims of one call keyed C1…Cn in a seeded order (canaries hidden among them). */
export function keyedClaims(real: readonly Omit<VerifyClaim, "key">[], canaries: readonly Canary[], seed: string): VerifyClaim[] {
  return shuffled([...real, ...canaries.map((canary) => ({ canary }))], seed).map((c, i) => ({ key: `C${i + 1}`, ...c }));
}
