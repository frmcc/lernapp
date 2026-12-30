/**
 * Word-level text helpers of a fact's rendered text (`concept-facts.ts › renderFact`), split out of
 * the knowledge contract to keep it under the code size cap [P9d]: the word key renderFact compares
 * qualifier parts with, the unit name in front of a SUBJECT that only leads in (live-run Must 5c: a
 * cue naming „Rhesus-Unverträglichkeit“ read as off-context because its fact said only „Folgen: …“),
 * and brackets as the student reads them (Could 3: „Mangel an Eisen ( häufigste Ursache“). [P9h] Also the
 * QUALIFIER's parts as renderFact places them (`splitQualifier`, `carries`, `beforeNumber`, `clean`), moved here
 * verbatim when the knowledge contract needed the room for its picture rule (`concept-facts.ts › PICTURE_CORE_TYPES`).
 *
 * Pure: no imports, no I/O.
 */

/** A printed word compared lower-cased, dots and edge punctuation off („ca.“ = „ca“, „i. d. R.“ = „i d r“). */
export const wordKey = (w: string): string => w.toLowerCase().replace(/^[„“”"'‚‘’(\[]+|[„“”"'‚‘’)\],;:!?]+$/g, "").replace(/\./g, "");
export const wordKeys = (s: string): string[] => s.split(/\s+/).map(wordKey).filter(Boolean);

/** A SUBJECT whose last word is one of these only leads in („Folgen“, „Ursachen“, „Medikamentöse Therapie“). */
const LEAD_INS: ReadonlySet<string> = new Set([
  "folgen", "folge", "ursachen", "ursache", "therapie", "therapien", "behandlung", "prophylaxe", "prävention", "symptome", "symptomatik",
  "diagnose", "diagnostik", "verlauf", "komplikationen", "risikofaktoren", "faktoren", "prognose", "merkmale", "kennzeichen", "definition",
  "epidemiologie", "häufigkeit", "vorkommen", "entstehung", "ätiologie", "klinik", "interpretation", "consequences", "causes", "therapy",
  "treatment", "prophylaxis", "prevention", "symptoms", "diagnosis", "course", "complications", "factors", "prognosis", "features",
  "epidemiology",
]);

/** „UNIT – SUBJECT“ for a SUBJECT of ≤ 3 words that only leads in and names no word of the unit; else SUBJECT. */
export function withUnitLead(subject: string, unitName: string | null | undefined): string {
  const unit = (unitName ?? "").replace(/\s+/g, " ").trim();
  const lead = wordKeys(subject), own = wordKeys(unit).filter((k) => k.length >= 3);
  if (!own.length || !lead.length || lead.length > 3 || !LEAD_INS.has(lead[lead.length - 1]) || own.some((k) => lead.includes(k))) return subject;
  return `${unit} – ${subject}`;
}

/** A closer without its opener goes (never the one of an enumerator „1)“, „a)“); an opener is closed inside
 *  out before an outer closer and at the end; no space just inside a bracket. */
export function balanceBrackets(text: string): string {
  const open: string[] = [];
  const close = (c: string) => (c === "(" ? ")" : "]");
  let out = "";
  for (const c of text) {
    const opener = c === ")" ? "(" : c === "]" ? "[" : null;
    if (c === "(" || c === "[") open.push(c);
    else if (opener && open.includes(opener)) while (open[open.length - 1] !== opener) out += close(open.pop() as string);
    else if (opener && !/(?:^|\s)(?:\d{1,2}|\p{L})$/u.test(out)) continue;
    if (opener && open[open.length - 1] === opener) open.pop();
    out += c;
  }
  while (open.length) out += close(open.pop() as string);
  return out.replace(/([(\[])\s+/g, "$1").replace(/\s+([)\]])/g, "$1");
}

/** A slot's text with every whitespace run one space and its ends trimmed (empty for none). */
export const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
/* [P9b] QUALIFIER holds conditions („bei gleicher Streuung“, „nach einer Pause“). A hedge or an
 * approximator the slide prints inline stays inline — builders keep it in VALUE (grounding rule
 * 4); one that still arrives as a QUALIFIER part renders where the slide has it, never as a
 * trailing „(ca.)“, „(nur)“ or „(wenn)“. Words are compared by `concept-fact-text.ts › wordKey`. */
const APPROXIMATORS: ReadonlySet<string> = new Set([
  "ca", "circa", "zirka", "etwa", "ungefähr", "rund", "annähernd", "knapp", "~", "≈",
  "approx", "approximately", "about", "around", "roughly", "nearly", "almost",
]);
const HEDGES: ReadonlySet<string> = new Set([
  "nur", "meist", "meistens", "zumeist", "eher", "oft", "häufig", "häufiger", "selten", "seltener", "manchmal", "gelegentlich",
  "vielfach", "teilweise", "teils", "weitgehend", "größtenteils", "tendenziell", "normalerweise", "üblicherweise", "vermutlich",
  "wahrscheinlich", "möglicherweise", "kann", "können", "könnte", "immer", "stets", "nie", "niemals", "nicht", "kein", "keine",
  "deutlich", "leicht", "stark", "vorwiegend", "überwiegend", "hauptsächlich", "insbesondere", "typischerweise", "gewöhnlich",
  "only", "mostly", "usually", "often", "frequently", "sometimes", "occasionally", "rarely", "seldom", "partly", "partially",
  "presumably", "probably", "possibly", "can", "may", "might", "could", "always", "never", "not", "no", "clearly", "slightly",
  "strongly", "mainly", "largely", "especially", "typically", "generally", "commonly", "normally",
]);
const HEDGE_PHRASES: ReadonlySet<string> = new Set([
  "vor allem", "v a", "in der regel", "i d r", "zum teil", "z t", "im allgemeinen", "in erster linie", "in den meisten fällen",
  "as a rule", "in general", "for the most part", "in most cases",
]);
/** Hedges that stand after what they qualify („AB möglich“). */
const PREDICATE_HEDGES: ReadonlySet<string> = new Set(["möglich", "possible"]);
/** A bare conjunction or pointer a builder split off its clause: nothing on its own. */
const CONNECTIVES: ReadonlySet<string> = new Set([
  "wenn", "falls", "sofern", "dann", "dadurch", "daher", "dabei", "hier", "so", "if", "when", "then", "thus", "hence", "here",
]);
const hedgeWord = (k: string) => APPROXIMATORS.has(k) || HEDGES.has(k) || PREDICATE_HEDGES.has(k) || CONNECTIVES.has(k);

/** A QUALIFIER's "; " parts by what they are: conditions (rendered in parentheses), approximators,
 *  hedges and predicate hedges (inline); a bare connective is left out. */
export function splitQualifier(qualifier: string): { conditions: string[]; approx: string[]; hedges: string[]; predicates: string[] } {
  const out = { conditions: [] as string[], approx: [] as string[], hedges: [] as string[], predicates: [] as string[] };
  for (const part of qualifier.split(";").map(clean).filter((p) => p && p !== "-")) {
    const keys = wordKeys(part);
    if (HEDGE_PHRASES.has(keys.join(" "))) { out.hedges.push(part); continue; }
    if (!keys.length || !keys.every(hedgeWord)) { out.conditions.push(part); continue; }
    const words = part.split(/\s+/).filter((w) => !CONNECTIVES.has(wordKey(w)));
    const own = words.map(wordKey);
    if (!words.length) continue;
    if (own.every((k) => APPROXIMATORS.has(k))) out.approx.push(words.join(" "));
    else if (own.every((k) => PREDICATE_HEDGES.has(k))) out.predicates.push(words.join(" "));
    else out.hedges.push(words.join(" "));
  }
  return out;
}

/** Does `text` already carry the words of `part` (in order, word for word)? */
export const carries = (text: string, part: string): boolean => ` ${wordKeys(text).join(" ")} `.includes(` ${wordKeys(part).join(" ")} `);
/** `word` before the first number of `text` („80 %“ → „ca. 80 %“, „< 50 Kopien“ → „ca. < 50 Kopien“), null without one. */
export function beforeNumber(text: string, word: string): string | null {
  const m = /(^|\s)((?:[<>≤≥]\s*)?[+-]?\d)/.exec(text);
  return m ? `${text.slice(0, m.index)}${m[1]}${word} ${text.slice(m.index + m[1].length)}` : null;
}
