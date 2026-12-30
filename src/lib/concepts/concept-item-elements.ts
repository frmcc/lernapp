/**
 * What a quick cue's fact elements must be (split from `concept-item-terms.ts` along the size cap in P9g): each means
 * something of its own and an example is never core (P8b 3, `elementSenseIssues`), more than one core element needs a
 * count in the cue (P9b Must 9, `coreCountIssues`), and [P9g, the fifth live run's Must 5] the cue asks every core
 * element — a line that only spells out its SUBJECT's acronym is core only when the cue asks what the acronym stands
 * for (`unaskedCoreIssues`).
 *
 * The fifth live run's L56/L57 asked an acronym's age group and prognosis while the forward card's one core element
 * was the unasked expansion („ALL = …“): `concept-verdicts.ts › recallOf` needs every core element, so a full
 * answer failed. `team-item-drafts.ts › factDraft` now makes the expansion line non-core beside a QUALIFIER part it
 * does not name (call 2 of P9f: an expansion is a name); this check retires a cue asking the other one.
 *
 * Which drafts run them: `concept-item-drafts.ts › checkCueDraft`, `team-item-drafts.ts › factDraft` and
 * `› unitDraft`. Pure; raw strings in.
 */
// SECTIONS (grep "^// §"):
//   §1 element sense · §2 the cue asks every core element
import type { ItemElement } from "@/lib/concepts/concept-item-types";
import { itemIssue as issue, slotText as slot, type CheckFact, type ItemIssue } from "@/lib/concepts/concept-item-checks";
import { ELEMENT_MIN_WORDS, elementWords, namesCount, opensWithExample } from "@/lib/concepts/concept-item-words";
import { hasEntry, normalizeDe } from "@/lib/concepts/concept-normalize";
import { carriesValue } from "@/lib/concepts/concept-mutations";
import { spellsAcronym } from "@/lib/concepts/concept-fact-headings";

// §1 element sense (moved from `concept-item-terms.ts` in P9g)

/** P9b Must 9: a forward cue (forward, study brief, core) has at most one core fact element unless
 *  it names how many things it asks (`namesCount`: „Zwei bis drei Sätze.“) — else a correct answer
 *  to what it asks misses a required element (`core_count`). */
export function coreCountIssues(text: string, elements: readonly ItemElement[]): ItemIssue[] {
  const core = elements.filter((e) => e.core && e.kind === "fact");
  return core.length > 1 && !namesCount(text) ? [issue("core_count", `${core.length} core elements (${core.map((e) => e.id).join(", ")}), the cue names no count`)] : [];
}

/** P8b 3 on a quick cue's fact elements: each carries ≥ `ELEMENT_MIN_WORDS` content words of its own
 *  (`element_meaning`: „also“, „Always; within reason“, „e.g., Aristotle“), and an example is never
 *  core (`element_example`: an element that opens as one; a fact line mentioning one is no example). */
export function elementSenseIssues(elements: readonly ItemElement[]): ItemIssue[] {
  return elements.filter((e) => e.kind === "fact").flatMap((e) => {
    const n = elementWords(e.text).length;
    return [
      ...(n < ELEMENT_MIN_WORDS ? [issue("element_meaning", `${e.id}: ${n} content word${n === 1 ? "" : "s"}`)] : []),
      ...(e.core && opensWithExample(e.text) ? [issue("element_example", `${e.id}: an example is never core`)] : []),
    ];
  });
}

// §2 the cue asks every core element (P9g Must 5)

/** How a cue asks what an acronym stands for („Wofür steht GLM?“, „ausgeschrieben“, „der vollständige Name“, „verbirgt
 *  sich hinter“, "What does GLM stand for?"); „Bedeutung“ or „bedeutet“ alone asks no expansion ([P9g review]: „was
 *  bedeutet die Diagnose prognostisch“ asks a prognosis). Normalised entry syntax. */
const EXPANSION_ASKS: readonly string[] = [
  "wofuer steht|wofuer stehen|steht ... fuer|stehen ... fuer", "abkuerzung*|abgekuerzt*|akronym*|kurzform*|langform*|vollform*|ausgeschrieben*|ausschreib*",
  "vollstaendig* ... name*|vollstaendig* ... bezeichnung*|langbezeichnung*|verbirgt ... hinter|verbergen ... hinter",
  "stand for|stands for|short for|abbreviat*|acronym*|spelled out|spell out|spells out|full form|full name|long form",
];
/** [P9g review] Asking the acronym itself, nothing after it in its sentence: „Was heißt GLM?“, „Was bedeutet GLM?“, "What does GLM mean?". */
const ASKS_ACRONYM = /^(?:.*\s)?(?:was heisst|was heissen|was bedeutet|was bedeuten|what does|what do) (\S+)(?: mean)?$/;
/** Does the cue ask what an acronym (`acronym`, the expansion's SUBJECT) stands for? */
export function asksExpansion(cue: string, acronym = ""): boolean {
  if (hasEntry(normalizeDe(cue), EXPANSION_ASKS)) return true;
  const own = normalizeDe(acronym);
  return !!own && cue.split(/[?!.;:]/).some((sentence) => ASKS_ACRONYM.exec(normalizeDe(sentence))?.[1] === own);
}
/** A fact whose VALUE only spells out its SUBJECT's acronym (`concept-fact-headings.ts › spellsAcronym`; call 2 of
 *  P9f: a name, not a definition). */
export const isExpansion = (f: Pick<CheckFact, "subject" | "value">): boolean => spellsAcronym(slot(f.subject), slot(f.value));

/**
 * [P9g, the fifth live run's Must 5] A forward cue on one acronym expansion asks every core element: its line („GLM =
 * generalisiertes lineares Modell“, the element carrying the VALUE) is core only when the cue asks what the acronym stands for
 * (`asksExpansion`) — else a full answer to what it asks fails `concept-verdicts.ts › recallOf` —, and a cue asking
 * that while the line is no core element asks a name and leaves the core (the QUALIFIER part) unasked. Both are
 * `element_core`, which a re-author may fix. Any other fact asks nothing code can read here.
 */
export function unaskedCoreIssues(text: string, facts: readonly CheckFact[], elements: readonly ItemElement[]): ItemIssue[] {
  const f = facts.length === 1 ? facts[0] : null;
  const line = f && isExpansion(f) ? elements.find((e) => e.kind === "fact" && carriesValue(e.text, f.value)) : undefined;
  if (!f || !line) return [];
  const asks = asksExpansion(text, slot(f.subject));
  if (line.core && !asks) return [issue("element_core", `${line.id}: „${line.text}“ is core, the cue does not ask what „${slot(f.subject)}“ stands for`)];
  const core = elements.filter((e) => e.core && e.kind === "fact").map((e) => e.id);
  return !line.core && asks ? [issue("element_core", `the cue asks what „${slot(f.subject)}“ stands for, a name; its core ${core.join(", ") || "-"} stays unasked`)] : [];
}
