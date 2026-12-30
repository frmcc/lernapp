/**
 * What the builder reduce (`concept-build-reduce.ts › reduceBuild`) repairs or reads in a builder's
 * FACT and PROC records, pure (docs/concepts-knowledge.md, „Quellenbindung (Code-Prüfungen)“): the
 * FACET a TYPE falls back to (`TYPE_FACETS`); [P9e, Must 3] escaped line breaks and a split bracket (`mendReply`); [P9e, Must 2b] an empty VALUE whose content the builder
 * wrote only as ALSO_CALLED (`valueFromForms`); [P9e, Should 3] a list line's parenthetical, which is
 * its member's content (`parentheticalOf`), and [P9f, Could 1] the members a category VALUE lists, which
 * are its content — [P9h5, SYS10-10] never a definition's (`definesLabel`); [P9g, Must 6] a trailing emphasis aside, which is
 * QUALIFIER (`emphasisAside`); the PROC variants (`procedureVariants`). Every repair here
 * only proposes: the reduce keeps a repaired fact only when it passes its code checks again.
 *
 * Pure: raw strings in, `normalizeDe` here; no I/O.
 */
import { NON_CORE_TYPES, PROCEDURE_VARIANTS, type FactType } from "@/lib/concepts/concept-facts";
import { ANCHOR_MAX_WORDS, anchorWordCount, isFigureAnchor, locateAnchorOrMiss, type PageText } from "@/lib/concepts/concept-anchor";
import { phraseHead, unescapeBreaks } from "@/lib/concepts/concept-fact-content";
import { lineSpan, pageLines } from "@/lib/concepts/concept-page-lines";
import { hasEntry, hasPhrase, normalizeDe, stripQuotes } from "@/lib/concepts/concept-normalize";
import { VARIANT_CUES } from "@/lib/concepts/concept-lexicon";
import { wordSet } from "@/lib/concepts/concept-graph";
import { unquote } from "@/lib/concepts/concept-blocks";
import { upperKey, type BuilderFactReply } from "@/lib/concepts/concept-knowledge";
import { spellsAcronym } from "@/lib/concepts/concept-fact-headings";

// SECTIONS (grep "^// §"):
//   §1 Facets · §2 Slot repairs · §3 Procedure variants

// §1 Facets

/** Facets a fact of a TYPE falls back to when its FACET is not the unit KIND's (first fitting). */
export const TYPE_FACETS: Record<FactType, readonly string[]> = {
  definition: ["definition", "claim"], property: ["properties", "conditions", "function", "output", "course", "claim"],
  classification: ["properties", "criteria", "distinction", "location"], example: ["example", "worked_example", "shown_by"],
  attribution: ["authors"], number: ["result", "sample", "epidemiology", "time_criterion", "worked_example"],
  direction: ["direction", "result", "predictions"], sequence: ["steps", "pathway", "procedure", "course"],
  structure_function: ["function", "location", "pathway"], criterion: ["criteria", "time_criterion"],
  design: ["design"], result: ["result", "evidence", "shown_by"], interpretation: ["interpretation", "explains"],
  critique: ["critique", "limits", "threats"], assumption: ["assumptions", "claim", "logic"], prediction: ["predictions"],
  formula: ["formula"], step: ["steps", "procedure"],
};

// §2 Slot repairs

/** [P9e, Must 3; review P9E-COR-6] A FACT read with its escaped line breaks (`concept-fact-content.ts ›
 *  unescapeBreaks`) only when its ANCHOR stands on no page as written and does so: then the model escaped its
 *  breaks, and every slot is read the same way. Else the FACT as written — R code („sep = "\t"“), a path. */
export function readEscapes<R extends Pick<BuilderFactReply, "anchor" | "page" | "subject" | "relation" | "value" | "qualifier" | "alsoCalled">>(r: R, pages: readonly PageText[]): R {
  const anchor = unquote(r.anchor), read = unescapeBreaks(anchor);
  const stands = (a: string) => !("miss" in locateAnchorOrMiss(a, pages, { page: r.page ?? 1 }));
  if (read === anchor || isFigureAnchor(anchor) || stands(anchor) || !stands(read)) return r;
  const u = (x: string) => unescapeBreaks(x);
  return { ...r, anchor: read, subject: u(r.subject), relation: u(r.relation), value: u(r.value), qualifier: u(r.qualifier), alsoCalled: u(r.alsoCalled) };
}
/** [review P9E-FID-1] A bracket a builder split across RELATION and VALUE („CAR-T-Zelltherapie | [ | Gentherapie]“
 *  from „… CAR-T-Zelltherapie [Gentherapie]“; „Ordinalskala | ( | Rangordnung)“): the opening bracket off the end of
 *  RELATION, its closing one off the end of VALUE — the label is the VALUE, no slot holds half a bracket. */
export function balancedSlots<R extends Pick<BuilderFactReply, "relation" | "value">>(r: R): R {
  const rel = r.relation.trim(), val = r.value.trim();
  for (const [open, close] of [["(", ")"], ["[", "]"]]) {
    const unclosed = (x: string) => x.split(open).length - x.split(close).length;
    if (rel.endsWith(open) && unclosed(rel) === 1 && val.endsWith(close) && unclosed(val) === -1) return { ...r, relation: rel.slice(0, -1).trim(), value: val.slice(0, -1).trim() };
  }
  return r;
}
/** A closing aside that only stresses: a parenthesis whose words end in „!“ („(häufigste Ursache!)“, „(wichtig!)“). */
const EMPHASIS = /\s*\(([^()]*\p{L}[^()]*?)\s*!+\s*\)\s*$/u;
/**
 * [P9g, Must 6] A trailing emphasis aside of VALUE or SUBJECT (`EMPHASIS`) is QUALIFIER, its „!“ off: „Anämien |
 * : | Mangel an Eisen (häufigste Ursache!)“ → VALUE „Mangel an Eisen“, QUALIFIER „häufigste Ursache“. Run 5's
 * R17 keyed the whole VALUE, aside and all, and was retired (key_not_term, answer_in_cue) — a key is the term
 * alone. A QUALIFIER the builder filled keeps its parts, the aside after „; “; an aside alone stays.
 */
export function emphasisAside<R extends Pick<BuilderFactReply, "subject" | "value" | "qualifier">>(r: R): R {
  let out = r;
  for (const slot of ["value", "subject"] as const) {
    const m = EMPHASIS.exec(out[slot]), rest = m ? out[slot].slice(0, m.index).trim() : "";
    if (!m || !rest) continue;
    const q = out.qualifier.trim();
    out = { ...out, [slot]: rest, qualifier: q && q !== "-" ? `${q}; ${m[1].trim()}` : m[1].trim() };
  }
  return out;
}
/** A builder's FACT as the reduce reads it: a split bracket mended (`balancedSlots`), escaped breaks read where the
 *  ANCHOR needs it (`readEscapes`), [P9g] an emphasis aside as QUALIFIER (`emphasisAside`). */
export const mendReply = <R extends Pick<BuilderFactReply, "anchor" | "page" | "subject" | "relation" | "value" | "qualifier" | "alsoCalled">>(r: R, pages: readonly PageText[]): R =>
  emphasisAside(readEscapes(balancedSlots(r), pages));

/** ALSO_CALLED as the reduce splits it: „;“, „,“, line breaks, „ / “ and „/“; quotes off, „-“ none. */
export const formsOf = (raw: string): string[] =>
  [...new Set(raw.split(/[;,\n]|\s\/\s|\//).map((s) => unquote(s.trim())).filter((s) => s && s !== "-"))];

/**
 * [P9e, Must 2b] An empty VALUE whose content the builder wrote only as ALSO_CALLED („Typ-I-Allergie“,
 * ALSO_CALLED „Sofort-Typ; Anaphylaktische Reaktion“, anchor „Typ-I-Allergie (Sofort-Typ/Anaphylaktische
 * Reaktion)“): the forms its anchor prints become the VALUE, joined by „ / “, and leave ALSO_CALLED (a
 * cue quoting its VALUE would else quote an accepted answer). An example, a step or a sequence — whose
 * name is its content — and a fact without such a form keep their slots (the content checks judge them).
 */
export function valueFromForms(f: { type: FactType; value: string; alsoCalled: string }, anchor: string): { value: string; alsoCalled: string } {
  if (f.value || NON_CORE_TYPES.has(f.type)) return { value: f.value, alsoCalled: f.alsoCalled };
  const a = normalizeDe(stripQuotes(anchor));
  const forms = formsOf(f.alsoCalled);
  const printed = forms.filter((form) => { const n = normalizeDe(form); return !!n && hasPhrase(a, n); });
  if (!printed.length) return { value: f.value, alsoCalled: f.alsoCalled };
  return { value: printed.join(" / "), alsoCalled: forms.filter((form) => !printed.includes(form)).join("; ") };
}

/** Relations under which a fact restates a list line „X = Y“ / „X: Y“. */
const LINE_RELATIONS: ReadonlySet<string> = new Set(["", "=", ":", "-", "–", "≙", "entspricht", "equals"]);
/** A list line's lead „X = “ / „X: “ (bullet stripped), as `concept-page-lines.ts` reads one. */
const LINE_LEAD = /^(?:[-•▪◦‣●○■□·∙*▸►▶➢◆◇❖✓✔–—]\s+)?[^=:()]{1,60}?\s*[=:]\s*\S/;
/** A parenthesis that only points elsewhere or gives an example, a source or a year: no content of the member. */
const NO_CONTENT_PAREN = /^(?:s\.|siehe|vgl\.?|see|cf\.?|z\.\s?B\.|e\.\s?g\.|bspw\.|Abb\.|Folie|Seite|S\.\s*\d)|\b(?:19|20)\d{2}\b/i;
/** A parenthetical wraps over at most this many more page lines. */
const PAREN_WRAP_LINES = 2;
/** [P9f] A member list names at least this many members. */
const MEMBER_LIST_MIN = 2;

/** [P9f, Could 1] A list of members: ≥ MEMBER_LIST_MIN bare names, each ≤ 3 words, a capital first, no number
 *  (brackets aside) — „Kaposi-Sarkom, Lymphome“; never a remark („eher im Kindesalter, hier gute Prognose“). The
 *  members, or null. */
function memberList(z: string): string[] | null {
  const items = z.replace(/\([^()]*\)/g, " ").split(/[,;]|\s(?:und|oder|and|or)\s/).map((x) => x.trim()).filter(Boolean);
  return items.length >= MEMBER_LIST_MIN && items.every((x) => x.split(/\s+/).length <= 3 && /^\p{Lu}/u.test(x) && !/\d/.test(x)) ? items : null;
}
/** An all-caps acronym („ANOVA“, „NHL“). */
const ACRONYM_MEMBER = /^[A-ZÄÖÜ]{2,6}$/;
/** [P9f review, P9F-COR-8] Members that name Y rather than kinds of it: an acronym beside a member that is none (a name
 *  and its expansion, „ANOVA, Analysis of Variance“; a list of acronyms alone, „ALL, AML, CLL“, stays kinds), or a member
 *  whose initials Y spells or that spells Y's („BMI“ beside „Body-Mass-Index“, `concept-fact-headings.ts › spellsAcronym`). */
function aliasesOf(y: string, items: readonly string[]): boolean {
  const acronyms = items.filter((x) => ACRONYM_MEMBER.test(x)).length;
  return (acronyms > 0 && acronyms < items.length) || items.some((x) => spellsAcronym(x, y) || spellsAcronym(y, x));
}
/** [P9f, Could 1] Is VALUE Y a category whose members Z lists: a plural head (`phraseHead`: „Malignome“,
 *  „Infektionen“, „Formen“) over a member list (`memberList`) — [P9f review] of kinds, not of Y's own names
 *  (`aliasesOf`: a singular in -e, „Varianzanalyse (ANOVA, Analysis of Variance)“, reads like a plural). */
const categoryOver = (y: string, z: string): boolean => {
  const head = phraseHead(y), items = memberList(z);
  return head.length >= 4 && /(?:e|en|n|s)$/.test(head) && !!items && !aliasesOf(y, items);
};
/** [P9h5, SYS10-10] The labels a line „X: …“ / „X = …“ defines, a bullet off, normalised: X and each of its „/“ forms
 *  („kontinuierlich/stetig“ → also „kontinuierlich“, „stetig“); none without such a lead. */
function definedLabels(line: string): string[] {
  const m = /^(?:[-•▪◦‣●○■□·∙*▸►▶➢◆◇❖✓✔–—§]\s*)?([^=:()]{1,60}?)\s*[=:]/u.exec(stripQuotes(line).trim());
  const lead = m ? normalizeDe(stripQuotes(m[1])) : "";
  return lead ? [lead, ...lead.split("/").map((x) => x.trim()).filter((x) => x && x !== lead)] : [];
}
/** [P9h5, SYS10-10] An inflection a label carries as a SUBJECT's first word („kategorial“ → „Kategoriale Variable“). Normalised. */
const LABEL_INFLECTION = /^(.+?)(?:e|en|em|er|es)$/;
/**
 * [P9h5, SYS10-10] Does a fact define the label its line defines — filed as a definition (TYPE or FACET „definition“), or its
 * SUBJECT that label, as printed or inflected before a head noun (≤ 3 words: „Kategoriale Variable“ for „kategorial“)? Then the
 * line's parenthetical lists the label's examples, never the members of its VALUE: run 10's p26 „kategorial: mehrere
 * Ausprägungen, die verschiedenen Kategorien ⏎ entsprechen (Geschlecht, Schulabschluss, Musikgeschmack)“ (TYPE classification,
 * FACET definition) became VALUE „Geschlecht, Schulabschluss, Musikgeschmack“, its definition the QUALIFIER — a studied row
 * without a live item, and R5's homonym. Run 4's F48 („AIDS-definierende Krankheiten“, a criterion, over the line
 * „AIDS-definierende Malignome: Kaposi-Sarkom, Lymphome“) defines none.
 */
function definesLabel(f: { type: FactType; facet?: string; subject: string }, line: string): boolean {
  if (f.type === "definition" || f.facet === "definition") return true;
  const labels = definedLabels(line), words = normalizeDe(stripQuotes(f.subject)).split(" ").filter(Boolean);
  if (!words.length || !labels.length) return false;
  const first = LABEL_INFLECTION.exec(words[0])?.[1];
  return labels.includes(words.join(" ")) || (words.length <= 3 && !!first && labels.some((l) => !l.includes(" ") && l === first));
}
/** A repaired fact's slots (`parentheticalOf`): the anchor, QUALIFIER, and [P9f] SUBJECT and VALUE when they change. */
export interface ParenRepair { anchor: string; qualifier: string; subject?: string; value?: string }
/**
 * [P9f, Could 1] The members a category lists are its content: a fact „X: Y (Z)“ whose VALUE Y is a category and
 * whose Z lists its members (`categoryOver`) asks nothing an item can pass — the fourth run's F48 „AIDS-definierende
 * Krankheiten: AIDS-definierende Malignome“ with QUALIFIER „Kaposi-Sarkom, Lymphome“ (the slide: „AIDS-definierende
 * Malignome: Kaposi-Sarkom, Lymphome“) lost both items. Z becomes the VALUE; Y becomes the SUBJECT when the anchor
 * does not print X (it came from a heading or the title), else the QUALIFIER that names the members' kind.
 */
function membersAsValue(f: { subject: string; value: string }, z: string, line: string, anchor: string): ParenRepair {
  return hasPhrase(normalizeDe(line), normalizeDe(f.subject)) ? { anchor, subject: f.subject, value: z, qualifier: f.value } : { anchor, subject: f.value, value: z, qualifier: "" };
}
/** [P9f] Does the anchor print Y, on word edges, and right after it Z („Y: Z“, „Y = Z“, „Y (Z“)? Normalised texts in. */
function printsAfter(a: string, y: string, z: string): boolean {
  if (!y || !z) return false;
  for (let at = a.indexOf(y); at >= 0; at = a.indexOf(y, at + 1)) {
    const rest = a.slice(at + y.length), sep = /^\s*[:=(]\s*/.exec(rest);
    if (!/[a-z0-9]/.test(a[at - 1] ?? "") && sep && rest.slice(sep[0].length).startsWith(z)) return true;
  }
  return false;
}

/**
 * [P9e, Should 3] A list line's parenthetical is its member's content: a fact that restates a page line
 * „X = Y (Z)“ or „X: Y (Z)“ — RELATION „=“, „:“ or none, its SUBJECT and VALUE before the parenthesis,
 * none of Z's words in its slots or in another fact of the reply on the same SUBJECT (`others`: „CLL: gute
 * Prognose“ already says it), QUALIFIER empty, no example, step or sequence — takes Z (≥ 2 words; no
 * pointer, example, source or year) as its QUALIFIER, its anchor widened to the closing parenthesis when
 * it stopped before it: „ALL = akute lymphatische Leukämie“ on the line „ALL = akute lymphatische
 * Leukämie (eher im Kindesalter, hier gute Prognose)“ (the live run lost the age and the prognosis of
 * ALL and AML so). The parenthesis may wrap over PAREN_WRAP_LINES lines; the widened anchor keeps
 * ANCHOR_MAX_WORDS. Null: nothing to add. The reduce re-checks the slots against the widened anchor.
 * [P9f, Could 1] When VALUE is a category and Z lists its members, Z becomes the VALUE (`membersAsValue`) — also
 * for a QUALIFIER the builder already filled with them, when the anchor prints „Y: Z“, „Y = Z“ or „Y (Z)“.
 * [P9h5, SYS10-10] Never the VALUE of a fact that defines its line's label (`definesLabel`): its parenthetical stays the
 * QUALIFIER (P9e's repair), a filled QUALIFIER as it was.
 */
export function parentheticalOf(
  f: { type: FactType; facet?: string; subject: string; relation: string; value: string; qualifier: string }, anchor: string, pageText: string,
  others: readonly { subject: string; relation: string; value: string; qualifier: string }[] = [],
): ParenRepair | null {
  if (!f.value || NON_CORE_TYPES.has(f.type) || !LINE_RELATIONS.has(f.relation.trim().toLowerCase())) return null;
  const a = normalizeDe(stripQuotes(anchor));
  if (f.qualifier) {
    const z = f.qualifier.trim();
    return categoryOver(f.value, z) && printsAfter(a, normalizeDe(f.value), normalizeDe(z)) && !definesLabel(f, stripQuotes(anchor))
      ? membersAsValue(f, z, stripQuotes(anchor), stripQuotes(anchor)) : null;
  }
  const { raw, norm } = pageLines(pageText);
  const span = lineSpan(a, norm);
  if (!span || !LINE_LEAD.test(raw[span[0]])) return null;
  for (let end = span[1]; end <= Math.min(raw.length - 1, span[1] + PAREN_WRAP_LINES); end++) {
    const line = raw.slice(span[0], end + 1).join(" ");
    const m = /\(([^()]+)\)\s*[.;,]?\s*$/.exec(line);
    if (!m) continue;
    const z = m[1].replace(/\s+/g, " ").trim(), before = normalizeDe(line.slice(0, m.index));
    const subject = normalizeDe(f.subject);
    const said = wordSet([f, ...others.filter((o) => normalizeDe(o.subject) === subject)].map((o) => `${o.relation} ${o.value} ${o.qualifier}`).join(" ; "));
    const slots = wordSet(`${f.subject} ${f.relation} ${f.value}`);
    if (z.split(" ").length < 2 || NO_CONTENT_PAREN.test(z) || [...wordSet(z)].some((w) => slots.has(w) || said.has(w))) return null;
    if (!hasPhrase(before, normalizeDe(f.subject)) || !hasPhrase(before, normalizeDe(f.value))) return null;
    const wide = hasPhrase(a, normalizeDe(z)) ? stripQuotes(anchor) : `${stripQuotes(anchor)} (${z})`;
    if (!hasPhrase(normalizeDe(line), normalizeDe(wide)) || anchorWordCount(wide) > ANCHOR_MAX_WORDS) return null;
    return categoryOver(f.value, z) && !definesLabel(f, line) ? membersAsValue(f, z, line.slice(0, m.index), wide) : { anchor: wide, qualifier: z };
  }
  return null;
}

// §3 Procedure variants

/** A PROC record as the parse gives it (`concept-knowledge.ts › BuilderReply`). */
export interface ProcRecord { key: string; variants: string }
/** A live fact of the PROC's unit as the variants read it: its anchor, and the variant it gets. */
export interface VariantFact { key: string; draft: { anchor: string; variant: string | null } }

/**
 * A PROC's variants (book §5.2.5): each line „key = value (F3)“ with a key and value of
 * PROCEDURE_VARIANTS, citing a live fact of the unit (`factOf`: else undefined) whose anchor holds a
 * VARIANT_CUE, sets the variant and the fact's `variant`; anything else stays unset with a warning.
 */
export function procedureVariants(p: ProcRecord, factOf: (key: string) => VariantFact | undefined, warnings: string[]): Record<string, { value: string; factKey: string }> {
  const variants: Record<string, { value: string; factKey: string }> = {};
  for (const line of p.variants.split(/\n|;/)) {
    const m = /^\s*[-*•]?\s*([a-z_]+)\s*=\s*([^()]+?)\s*\(\s*([A-Za-z]\d+)\s*\)/i.exec(line);
    if (!m) continue;
    const vKey = m[1].toLowerCase();
    const value = m[2].replace(/[−–—]/g, "-").replace(/\s+/g, "").toLowerCase();
    const fact = factOf(upperKey(m[3]));
    if (!(PROCEDURE_VARIANTS[vKey] ?? []).includes(value)) { warnings.push(`PROC ${p.key}: ${vKey} = ${value} unknown — unset`); continue; }
    if (!fact) { warnings.push(`PROC ${p.key}: ${vKey} cites ${m[3]}, not a live fact of the unit — unset`); continue; }
    if (!hasEntry(normalizeDe(fact.draft.anchor), VARIANT_CUES)) { warnings.push(`PROC ${p.key}: ${vKey} — no variant cue in ${m[3]}'s anchor — unset`); continue; }
    variants[vKey] = { value, factKey: fact.key };
    fact.draft.variant = `${vKey}=${value}`;
  }
  return variants;
}
