/**
 * What a Kern's core cue names (P9b Must 7, P9d Should 6; split from `concept-item-cues.ts` along the size cap in
 * P9f): a two-facet core's facets (`coreCueFacets`), every other core's asks, one per askable fact (`coreAskOf`,
 * `namesAsk`, `coreAsksOf`) — never a Theory Kern's onset or timing (`onsetFact`, `coreAskable`). [P9f] A table
 * cell's ask names its column before its row („Agglutinogen bei Blutgruppe A“): the fourth live run's author
 * pasted „Blutgruppe A: Agglutinogen“ into its AB0 core cue, which named the column beside every row and leaked it
 * (`concept-item-cues.ts › valueLeaks` lets a cue name a column only as the class it asks within). [P9h,
 * decision 3] A lone claim whose SUBJECT names something other than the unit is asked by that SUBJECT, and „im
 * Kern“ names a lone fact only while its ask is the facet word (`coreAskOf`, `namesAsk`: run 5's AB0 rule).
 * [P9h2] Run 7's ART Kern lost its core item twice while both its core facts went live as fact items: a two-facet
 * core's fact that its facet word does not fit is asked by its SUBJECT (K2, `misfitsFacet`: „Ziel“, never
 * „Leitsymptome/-kriterien“); a lone claim by its SUBJECT and RELATION (K5, `coreAskOf`, `namesAsk`: AB0's open „was
 * gilt für Agglutinine?“ names it no more); the CORE block never names a unit that holds a core VALUE's stem (K3,
 * `coreBlockName`: „Antiretrovirale Kombinationstherapie (ART)“ beside „immer Kombinationen“). [P9h3, R4] A remark that only
 * rates its SUBJECT's weight is no askable core (`coreAskable`), and every claim whose SUBJECT names something else is asked by
 * SUBJECT + RELATION, lone or not, a copula's with its VALUE's participle (`askRelation`: run 8's „Agglutinine werden gebildet“).
 * [P9h4, SYS-2] Nor is a count heading over a list (`coreAskable`: run 9's p25 „AB0-System: 4 Blutgruppen“).
 *
 * Who reads them: `team-item-drafts.ts › unitDraft` (the elements a core cue names) and the quick composer's CORE
 * block, its CONCEPT and ASKS (`team-items-io.ts`). Pure; raw strings in.
 */
// SECTIONS (grep "^// §"):
//   §1 facets and asks · §2 [P9h2] misfit facts, relation asks, the CORE block's name
import { CORE_FACETS, type CardKind } from "@/lib/concepts/concept-facts";
import type { CheckFact } from "@/lib/concepts/concept-item-checks";
import { elementWords, hasTimeWord, namesCondition, sameTermStem, subjectNamesSomething } from "@/lib/concepts/concept-item-words";
import { SUBJECT_VERBS, valueLeaks } from "@/lib/concepts/concept-item-cues";
import { compactForm, hasEntry, normalizeDe, stemMatch, stripLeading, tokensOf, withParts } from "@/lib/concepts/concept-normalize";
import { noCoreClaim } from "@/lib/concepts/concept-fact-content";
import { copulaParticiple } from "@/lib/concepts/concept-fact-copula";
import { cellColumn } from "@/lib/concepts/concept-item-keys";

/** A slot's text; "-" is the authors' "nothing here" (`concept-item-checks.ts › slotText`). */
const slot = (s: string | null | undefined): string => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t === "-" ? "" : t; };

// §1 facets and asks (moved from `concept-item-words.ts` in P9d, from `concept-item-cues.ts` in P9f)

/** How a Kern's core cue names each facet (P9b Must 7; P9d Should 6 adds the one-facet kinds'
 *  claim and function, named when a core of one fact asks its facet): the words code shows the
 *  author (`coreAsksOf`) and the entries that find the facet in a cue (`coreCueFacets`, `namesAsk`). */
const CORE_ASKS: Readonly<Record<string, { de: string; en: string; entries: readonly string[] }>> = {
  definition: { de: "Definition", en: "definition", entries: ["definition*|definier*|defined|define*", "was ist|was sind|was versteht man|what is|what are|meant by", "bedeute*|bezeichne*|means|denotes"] },
  criteria: { de: "Leitsymptome/-kriterien", en: "leading symptoms or criteria", entries: ["leitsymptom*|symptom*|leitkriteri*|kriteri*|anzeichen|merkmal*|befund*", "criteri*|symptom*|sign|signs|hallmark*|features"] },
  purpose: { de: "Zweck", en: "purpose", entries: ["zweck*|wozu|ziel|ziele|dient|dienen|einsatz*|eingesetzt", "purpose*|what for|used for|serves|aim|aims|goal*"] },
  design: { de: "Vorgehen", en: "procedure", entries: ["vorgehen*|design|methode*|versuchsaufbau|aufbau|durchgefuehrt|untersucht*", "procedure|design|method*|conducted|set-up|setup"] },
  result: { de: "Ergebnis", en: "result", entries: ["ergebnis*|befund*|resultat*|zeigte*|fand*|heraus", "result*|finding*|found|showed"] },
  when: { de: "Anwendungsfall", en: "when it applies", entries: ["wann|anwendungsfall*|anwend*|voraussetzung*|einsetz*|bedingung*", "when|applies|apply|applied|prerequisite*|conditions"] },
  formula: { de: "Formel", en: "formula", entries: ["formel*|berechn*|rechenweg*|rechnet|gleichung*", "formula*|calculat*|compute*|equation*"] },
  claim: { de: "Kernaussage", en: "core claim", entries: ["kernaussage*|aussage*|besagt|behauptet|postuliert", "claim*|states|holds|posits|proposes"] },
  function: { de: "Funktion", en: "function", entries: ["funktion*|aufgabe*|dient|dienen|leistet", "function*|role|serves|task*"] },
};

/** The facets a Kern's core cue asks for: the kind's one core facet always („im Kern“ asks it);
 *  of a two-facet core (Clinical: definition and criteria; Study, Method, Procedure) those the cue
 *  names — `team-item-drafts.ts › unitDraft` caps the core elements to them. [P9h2, K2] Given the core's facts
 *  (`core`, with the unit and the request language), a facet is named through its facts (`namesFacetFact`): a fact
 *  that misfits its facet word by its own ask (`misfitAsk`, read as a condition is named) — „Antiretrovirale Therapie –
 *  Definition und Ziel?“ names run 7's ART criteria fact „Ziel: Viruslast < 50 Kopien/ml“ —, a fitting one by the
 *  facet word. Without them, or for a facet none of them holds, the facet words alone, as before. */
export function coreCueFacets(kind: CardKind, text: string, core: readonly CoreAskFact[] = [], unit = "", language = "german"): string[] {
  const facets = CORE_FACETS[kind];
  if (facets.length < 2) return [...facets];
  return facets.filter((f) => {
    const mine = core.filter((c) => c.facet === f);
    return mine.length ? mine.some((c) => namesFacetFact(kind, text, c, unit, language)) : hasEntry(normalizeDe(text), CORE_ASKS[f]?.entries ?? []);
  });
}

/** [P9h2 review, K2-MIXED-FACET / P9H2-COR-3] Does a two-facet core cue name this core fact — a fact that misfits its
 *  facet word (`misfitsFacet`) by its own ask (`misfitAsk`: its SUBJECT, or the facet word when that SUBJECT is the
 *  unit; a one-word ask also closing a compound, `closesCompound`: „Therapieziels“ names „Ziel“), any other by its facet
 *  word? `unitDraft` keeps only the facts its cue names, so a cue naming one misfit's ask never grades its sibling
 *  misfit („… – Definition und Ziel?“ beside a goal and a „Mindestzahl der Permutationen“ fact keeps two elements, not
 *  three), and a criteria word never grades a goal it does not ask. */
export function namesFacetFact(kind: CardKind, cue: string, f: CoreAskFact, unit: string, language: string): boolean {
  const ask = misfitsFacet(kind, f) ? misfitAsk(f, unit, language) : facetWord(f.facet, language);
  if (ask === facetWord(f.facet, language)) return hasEntry(normalizeDe(cue), CORE_ASKS[f.facet]?.entries ?? []);
  return namesCondition(cue, ask) || closesCompound(cue, ask);
}
/** A one-word ask („Ziel“) closing a cue word's compound after ≥ 4 letters, bare or with a case or number ending
 *  („Therapieziels“, „Lernziele“); `namesCondition` takes no word under 5 letters inside another. Normalised. */
function closesCompound(cue: string, ask: string): boolean {
  const [w, ...more] = tokensOf(normalizeDe(ask));
  return !!w && !more.length && withParts(tokensOf(normalizeDe(cue))).some((t) => ["", "s", "e", "es", "en", "n"].some((e) => t.length >= w.length + 4 + e.length && t.endsWith(w + e)));
}

/** A core fact as a core cue asks it; `anchor` tells a table cell (P9e Could 3); [P9h2] `type`, a two-facet core's
 *  misfit (`misfitsFacet`); [P9h6, run-12 S1] `qualifier`: an acronym's expansion without one is no askable core (`coreAskable`). */
export interface CoreAskFact { facet: string; subject: string; relation: string; value: string; anchor?: string; type?: string; qualifier?: string | null }
const facetWord = (facet: string, language: string) => (language === "english" ? CORE_ASKS[facet]?.en : CORE_ASKS[facet]?.de) ?? facet;
/** Two names of one thing: the same spelling, or one term in two inflections (`sameTermStem`). */
const compactName = (s: string) => compactForm(stripLeading(normalizeDe(slot(s))));
const sameName = (a: string, b: string) => !!compactName(a) && (compactName(a) === compactName(b) || sameTermStem(a, b));
/** A SUBJECT as an ask names it: a leading count and the field signs off („2 Agglutinogene“ → „Agglutinogene“). */
const askSubject = (subject: string) => slot(subject).replace(/^\d{1,2}\s+/, "").replace(/\s*[:=(→].*$/, "").trim();
const ONSET_RELATION = /(?<![a-z0-9])(?:beginn\w*|setz\w* ein|einsetz\w*|start\w*|begin\w*|onset)(?![a-z0-9])/;

/** Does a fact state when something begins or how long it takes — an onset RELATION („beginnt“,
 *  „setzt ein“) or a VALUE naming a time („einige Monate nach der Geburt“, „120 Tage“)? A Theory
 *  Kern's core cue never asks it (P9d Should 6: the AB0 core asked when the antibodies form). */
export function onsetFact(f: Pick<CoreAskFact, "relation" | "value">): boolean {
  return ONSET_RELATION.test(normalizeDe(slot(f.relation))) || hasTimeWord(f.value);
}
/** The core facts a core cue may ask: a Theory Kern's onset and timing facts never (`onsetFact`); [P9h3, R4b] nor, of any kind, a
 *  remark that only rates its SUBJECT's weight (`concept-fact-content.ts › importanceRemark`): run 8's p18 „ABO-System und
 *  Rhesussystem – sind – am wichtigsten“ kept AB0's p19 rule from being lone (ASKS „ABO-System und Rhesussystem ; Agglutinine“, a
 *  fact row beside the core row); [P9h4, SYS-2] nor a definition or claim whose VALUE only counts a list (`concept-fact-headings.ts ›
 *  countHeading`, both through `concept-fact-content.ts › noCoreClaim`): run 9's p25 „AB0-System: 4 Blutgruppen“ was AB0's sole core
 *  and its live core item L33 asked nothing but the count (trivia, on paper); [P9h6, run-12 S1] nor an acronym's name without a
 *  QUALIFIER (`concept-fact-headings.ts › acronymName`: run 12's HIV core, L38 on paper). `concept-fact-rows.ts › soleCoreFactOf`, the
 *  stand-in, c2's core line and the verify's repair check (`concept-verify.ts › keepsAskableCore`) read it too. */
export const coreAskable = <T extends CoreAskFact>(kind: CardKind, core: readonly T[]): T[] =>
  core.filter((f) => (kind !== "Theory" || !onsetFact(f)) && !noCoreClaim(f));

/** A fact's ask: its words, and for a claim's SUBJECT + RELATION ask ([P9h2, K5] lone; [P9h3, R4c] lone or not) its two
 *  parts, which `namesAsk` checks one by one. */
interface CoreAsk { text: string; subject?: string; relation?: string }
function askOf(f: CoreAskFact, unit: string, language: string, alone: boolean): CoreAsk {
  const subject = askSubject(f.subject);
  const other = subjectNamesSomething(subject) && !sameName(subject, unit), claim = f.facet === "claim" && other;
  if (alone && !claim) return { text: facetWord(f.facet, language) };
  const column = f.anchor ? cellColumn({ relation: f.relation, value: f.value, anchor: f.anchor }) : null;
  const relation = slot(f.relation), asked = claim ? askRelation(f) : null;
  if (other && column) return { text: `${column} ${language === "english" ? "of" : "bei"} ${subject}` };
  if (asked) return { text: `${subject} ${asked}`, subject, relation: asked };
  if (other) return { text: subject };
  return { text: elementWords(relation).some((t) => /[a-z]{3}/.test(t)) ? relation : facetWord(f.facet, language) };
}
/** [P9h3, R4c] The RELATION a claim is asked by: its own while it holds a verb of content (`relationVerbs`), a copula's with the
 *  participle its VALUE carries the verb in (`concept-fact-copula.ts › copulaParticiple`: „werden“ + „… gebildet“ → „werden
 *  gebildet“), else none (a copula with a VALUE of no participle, „sind – am wichtigsten“, keeps the SUBJECT alone). */
function askRelation(f: Pick<CoreAskFact, "relation" | "value">): string | null {
  const relation = slot(f.relation);
  if (relationVerbs(relation).length) return relation;
  const participle = copulaParticiple(relation, f.value);
  return participle ? `${relation} ${participle}` : null;
}

/** The words a core cue names a one-facet core's fact by (P9d Should 6): its facet in the request
 *  language when it is the core's one askable fact (`alone`: „Anämien – Definition?“, „Was besagt X
 *  im Kern?“ names the claim); else its SUBJECT when that names something other than the unit (a
 *  count and field signs off: „2 Agglutinogene“ → „Agglutinogene“) — [P9e Could 3] a table cell's
 *  with its column (the core asks one column, `concept-item-keys.ts › oneColumn`), [P9f] the column
 *  first („Antigen bei Blutgruppe A“, "antigen of group A": the fourth run's author pasted „Blutgruppe
 *  A: Agglutinogen“ into its cue) —, else its RELATION when that has a content word („werden
 *  gebildet“), else its facet. [P9h, decision 3] A lone CLAIM is asked by its SUBJECT too when that
 *  names something other than the unit (a lone definition or function keeps its facet): with its
 *  picture cells no core (`concept-facts.ts › pictureRead`) run 5's AB0 Kern kept one askable claim,
 *  the rule „Agglutinine werden gebildet nur gegen …“, whose ask „Kernaussage“ failed its live cue
 *  „Agglutinine im AB0-System – nach welcher Regel werden sie gebildet?“ (`element_core`). [P9h2, K5] …
 *  by its SUBJECT and RELATION when the RELATION holds a verb of content (`relationVerbs`): „Agglutinine werden
 *  gebildet“. Run 7's AB0 core cue „AB0-System – was gilt für Agglutinine?“ named the SUBJECT alone and went live,
 *  open (L9: p19's IgM and Darmbakterien lines answer it too), while „Agglutinine – welche Einschränkung gilt für
 *  ihre Bildung im AB0-System?“ (L11) asked the rule. [P9h3, R4c] Lone or not, and a copula RELATION with the participle its
 *  VALUE ends in (`askRelation`): run 8's builder wrote the rule „Agglutinine – werden – nur gegen … Agglutinogene gebildet“, so
 *  the ask was „Agglutinine“ alone, one of two beside p18's remark; now „Agglutinine werden gebildet“, as run 7's RELATION
 *  „werden gebildet“ asked it. A copula with a VALUE of no participle („sind – kernlos“) keeps the SUBJECT alone. */
export function coreAskOf(f: CoreAskFact, unit: string, language: string, alone = false): string {
  return askOf(f, unit, language, alone).text;
}
/** Does a core cue name this fact's ask — at least half of its words, as a condition is named
 *  (`namesCondition`), or, when the ask is its facet, one of the facet's entries („was ist“)? A
 *  lone fact is named by „im Kern“ too: it is all the core there is, nothing to choose between —
 *  [P9h, decision 3] only while its ask is the facet word: a lone claim asked by its SUBJECT
 *  (`coreAskOf`) is named by that SUBJECT, never by an open „im Kern“ (run 2 retired „Was
 *  charakterisiert das AB0-System im Kern?“ as ambiguous). [P9h2, K5] A SUBJECT + RELATION ask is named
 *  only when the cue names both — the SUBJECT as above, the RELATION's verbs as `namesRelation` reads them
 *  („gebildet“: „gebildet“, „bilden“, „ihre Bildung“) —: run 7's L9 „AB0-System – was gilt für Agglutinine?“
 *  names the SUBJECT only (`element_core`). [P9h3, R4c] So for a claim that is one of several, and for a copula's
 *  VALUE participle (`askRelation`). */
export function namesAsk(cue: string, f: CoreAskFact, unit: string, language: string, alone = false): boolean {
  const ask = askOf(f, unit, language, alone);
  if (ask.subject !== undefined && ask.relation !== undefined) return namesCondition(cue, ask.subject) && namesRelation(cue, ask.relation);
  const facet = ask.text === facetWord(f.facet, language);
  if (alone && facet && /(?<![a-z])(?:im kern|in essence|at its core)(?![a-z])/.test(normalizeDe(cue))) return true;
  return namesCondition(cue, ask.text) || (facet && hasEntry(normalizeDe(cue), CORE_ASKS[f.facet]?.entries ?? []));
}

/** What a Kern's core cue must name, in the request language (the quick composer's ASKS): a
 *  two-facet core's facets its facts hold („Definition und Leitsymptome/-kriterien“, P9b Must 7);
 *  [P9d Should 6] every other core's asks, one per askable fact (`coreAskOf`, `coreAskable`), „ ; “
 *  between them — an open „im Kern“ cue left the AB0 core without an item. Null when nothing is left.
 *  [P9h2, K2] A two-facet core's fact that misfits its facet word (`misfitsFacet`) is asked by itself
 *  (`misfitAsk`: its SUBJECT), „ ; “ between the asks then: run 7's ART „Definition ; Ziel“, where „Definition
 *  und Leitsymptome/-kriterien“ asked a therapy for its leading symptoms (R23 retired off_context). [P9h2 review,
 *  K2-MIXED-FACET] Per fact, also in a facet that holds a fitting fact too: [definition; criterion; goal] asks
 *  „Definition ; Leitsymptome/-kriterien ; Ziel“, where the facet word alone asked the goal as a criterion again. */
export function coreAsksOf(kind: CardKind, core: readonly CoreAskFact[], unit: string, language: string): string | null {
  const facets = CORE_FACETS[kind];
  if (facets.length >= 2) {
    const asks = [...new Set(facets.flatMap((f) => {
      const mine = core.filter((c) => c.facet === f), misfits = mine.filter((c) => misfitsFacet(kind, c));
      return [...(misfits.length < mine.length ? [facetWord(f, language)] : []), ...misfits.map((c) => misfitAsk(c, unit, language))];
    }))];
    const words = facets.map((f) => facetWord(f, language));
    if (!asks.length) return null;
    return asks.every((a) => words.includes(a)) ? asks.join(language === "english" ? " and " : " und ") : asks.join(" ; ");
  }
  const askable = coreAskable(kind, core);
  const asks = [...new Set(askable.map((f) => coreAskOf(f, unit, language, askable.length === 1)))];
  return asks.length ? asks.join(" ; ") : null;
}

// §2 [P9h2] misfit facts, relation asks, the CORE block's name

/** [P9h2, K2] Per two-facet core facet, the TYPEs its word does not name: „Leitsymptome/-kriterien“ asks no number. */
const FACET_MISFITS: Readonly<Record<string, ReadonlySet<string>>> = { criteria: new Set(["number"]) };
/** [P9h2, K2] A goal SUBJECT: its last word a goal noun, a German one closing a compound too („Ziel“, „Therapieziel“,
 *  „Zweck“, "treatment goal"). Normalised. */
const GOAL_WORD = /^(?:[a-z]*(?:ziel|ziele|zweck|zwecke)|goals?|aims?|purposes?|targets?)$/;

/**
 * [P9h2, K2] Does a two-facet core's fact misfit its facet word — a TYPE the word does not name (`FACET_MISFITS`: a
 * number under criteria) or, under criteria, a goal SUBJECT (`GOAL_WORD`)? Such a fact is asked by its own SUBJECT
 * (`coreAsksOf`, `coreCueFacets`, `namesFacetFact`). Run 7's ART filed its goal „Ziel: Viruslast < 50 Kopien/ml“ (TYPE number) under
 * Clinical's criteria, so ASKS read „Definition und Leitsymptome/-kriterien“: the author pasted it (R23, off_context: a
 * therapy has no Leitsymptome), the redo needed a criteria word (R31 „… Kriterien des Therapieziels?“, ambiguous), and
 * the natural „… und welches Ziel hat sie?“ named no facet (`element_core`). One-facet kinds never misfit.
 */
export function misfitsFacet(kind: CardKind, f: Pick<CoreAskFact, "facet" | "subject" | "type">): boolean {
  if (CORE_FACETS[kind].length < 2 || !CORE_FACETS[kind].includes(f.facet)) return false;
  if (FACET_MISFITS[f.facet]?.has(f.type ?? "")) return true;
  return f.facet === "criteria" && GOAL_WORD.test(tokensOf(normalizeDe(askSubject(f.subject))).at(-1) ?? "");
}
/** [P9h2, K2] A misfit fact's ask: its SUBJECT as `coreAskOf` asks it (a cell's with its column) when the SUBJECT names
 *  something other than the unit; else its facet word — a SUBJECT that is the unit („Multikollinearität: VIF > 10“)
 *  says no more than the facet does. */
function misfitAsk(f: CoreAskFact, unit: string, language: string): string {
  const subject = askSubject(f.subject);
  return subjectNamesSomething(subject) && !sameName(subject, unit) ? coreAskOf(f, unit, language) : facetWord(f.facet, language);
}

/** [P9h2, K5] A RELATION's verbs of content: its content words but copulas, auxiliaries and modals
 *  (`concept-item-cues.ts › SUBJECT_VERBS`): „werden gebildet“ → „gebildet“, „sind“ → none. Normalised. */
const relationVerbs = (relation: string): string[] => elementWords(relation).filter((w) => !SUBJECT_VERBS.has(w) && /[a-z]{3}/.test(w));
/** [P9h2, K5] A participle folded to its other forms' stem: its „ge“ off, after a separable particle too („gebildet“ →
 *  „bildet“, „ausgelöst“ → „auslöst“), so `stemMatch` finds „bilden“ and „Bildung“. Other tokens unchanged. Normalised. */
const PARTICIPLE = /^(ab|an|auf|aus|bei|dar|ein|fest|fort|frei|her|hin|los|mit|nach|vor|voraus|weg|zu|zurueck|zusammen)?ge([a-z]{3,}(?:et|t|en))$/;
const unParticiple = (t: string): string => { const m = PARTICIPLE.exec(t); return m ? `${m[1] ?? ""}${m[2]}` : t; };
/** [P9h2, K5] Does token `w` close with verb `v` as a compound's last part, inflected or as its noun („Agglutinin|bildung“
 *  for „bildet“): a first part of ≥ 4 letters (never „Ab|bildung“)? */
const closesWith = (w: string, v: string): boolean => { for (let i = 4; i <= w.length - 5; i++) if (stemMatch(v, w.slice(i))) return true; return false; };
/**
 * [P9h2, K5] Does a cue name a RELATION — at least half of its verbs of content (`relationVerbs`), each as a condition
 * is named (`namesCondition`) or, its participle folded (`unParticiple`), inflected, as its noun or closing a compound
 * (`closesWith`)? „gebildet“ is named by „werden sie gebildet“, „bilden“, „ihre Bildung“ and „Agglutininbildung“, never by
 * „was gilt für …“ or „Abbildung“.
 */
function namesRelation(cue: string, relation: string): boolean {
  const verbs = relationVerbs(relation);
  const toks = withParts(tokensOf(normalizeDe(cue))).map(unParticiple);
  const named = (v: string) => namesCondition(cue, v) || toks.some((w) => stemMatch(unParticiple(v), w) || closesWith(w, unParticiple(v)));
  return verbs.length > 0 && verbs.filter(named).length * 2 >= verbs.length;
}

/**
 * [P9h2, K3] The name a Kern's CORE block shows (the quick composer's CONCEPT, `team-items-io.ts`): the unit's — or,
 * when that name holds a stem of a core fact's VALUE (code's own leak check, `concept-item-cues.ts › valueLeaks`, with
 * every core SUBJECT free to name), that fact's SUBJECT, as long as it names something and holds no core VALUE stem
 * itself (else the unit's, nothing better). Quick-author rule 6 has the author name CONCEPT: run 7's ART block
 * showed „Antiretrovirale Kombinationstherapie (ART)“, whose „Kombinationstherapie“ holds the stem of its core
 * definition's VALUE „immer Kombinationen“, and its core cue leaked it (R23); under this rule the block shows F1's
 * SUBJECT „Antiretrovirale Therapie“.
 */
export function coreBlockName(unit: string, core: readonly CheckFact[]): string {
  const subjects = core.map((f) => f.subject);
  const leaking = core.find((f) => valueLeaks(unit, [f], subjects).length > 0);
  if (!leaking) return unit;
  const subject = askSubject(leaking.subject);
  return subjectNamesSomething(subject) && !valueLeaks(subject, core, subjects).length ? subject : unit;
}
