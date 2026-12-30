/**
 * [P9h3, R4c] The participle a copula RELATION's VALUE carries the claim's verb in (`copulaParticiple`): what a core ask names
 * beside the RELATION (`concept-item-core-cues.ts › askRelation`: „Agglutinine werden gebildet“) and what a cue may name without
 * leaking the VALUE (`concept-item-cues.ts › valueLeaks`). Split from `concept-fact-content.ts` along its size cap (P9h6, R17:
 * the verbatim move of its copula section); it reads that file's `slotText`, never the reverse.
 *
 * Pure: raw strings in, `normalizeDe` here.
 */
import { STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { contentTokens, normalizeDe, tokensOf } from "@/lib/concepts/concept-normalize";
import { slotText } from "@/lib/concepts/concept-fact-content";

/** [P9h3, R4c] A passive's auxiliary, normalised: „werden“ (never „sein“: „Messfehler – sind – unkorreliert“ is an adjective);
 *  the English one puts the participle first. */
const COPULA_FORMS: ReadonlySet<string> = new Set(["werden", "wird", "wurde", "wurden", "worden", "is", "are", "was", "were", "be", "been"]);
const ENGLISH_COPULAS: ReadonlySet<string> = new Set(["is", "are", "was", "were", "be", "been"]);
/** [P9h3, R4c] A coordination: a participle beside one of these is one of two predicates („… gebildet und abgebaut“). */
const COORDINATION: ReadonlySet<string> = new Set(["und", "oder", "sowie", "bzw", "and", "or"]);
/** [P9h3, R4c] A participle, normalised: „(ab|aus|…)ge…t/en“, „be-/ver-/er-/ent-/zer-…t/en“, „…iert“; "…ed" (not „indeed“). */
const PARTICIPLE_DE = /^(?:(?:ab|an|auf|aus|bei|dar|ein|fest|fort|frei|her|hin|los|mit|nach|vor|weg|zu|zurueck|zusammen)?ge[a-z]{3,}(?:t|en)|(?:be|ver|er|ent|zer|emp|miss)[a-z]{3,}(?:t|en)|[a-z]{3,}iert)$/;
const PARTICIPLE_EN = /^(?!(?:indeed|hundred|speed|bleed|breed|sacred|naked|wicked)$)[a-z]{3,}ed$/;

/**
 * [P9h3, R4c] The participle a copula RELATION's VALUE carries the claim's verb in, as printed, else null: a German VALUE's last
 * word, lower-case („Agglutinine – werden – nur gegen nicht auf den Erythrozyten vorhandene Agglutinogene gebildet“ → „gebildet“:
 * run 8's p19 rule, which run 7's builder wrote with RELATION „werden gebildet“), an English VALUE's first ("are – formed only
 * against …"). Null when the RELATION holds more than the auxiliary and function words, the VALUE is the participle alone (the
 * answer), the word is negated by „un-“ (an adjective) or coordinated with its neighbour („unsystematisch und unkorreliert“).
 */
export function copulaParticiple(relation: string | null | undefined, value: string): string | null {
  const rel = tokensOf(normalizeDe(slotText(relation ?? "")));
  if (!rel.some((t) => COPULA_FORMS.has(t)) || !rel.every((t) => COPULA_FORMS.has(t) || STOPWORDS.has(t)) || contentTokens(normalizeDe(slotText(value))).length < 2) return null;
  const words = slotText(value).split(/\s+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "")).filter(Boolean);
  const english = rel.some((t) => ENGLISH_COPULAS.has(t)), word = (english ? words[0] : words.at(-1)) ?? "", norm = normalizeDe(word);
  const beside = normalizeDe((english ? words[1] : words.at(-2)) ?? "");
  if (!/^\p{Ll}/u.test(word) || norm.startsWith("un") || COORDINATION.has(beside)) return null;
  return (english ? PARTICIPLE_EN : PARTICIPLE_DE).test(norm) ? word : null;
}
