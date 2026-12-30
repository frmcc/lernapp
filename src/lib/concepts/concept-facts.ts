/**
 * The knowledge contract of the Konzept-Lernen team engine (docs/concepts-team.md): what a
 * unit IS (its KIND and facets), the Fact a builder proposes and code checks, the typed card
 * code renders from verified facts, the module graph's edge vocabulary, and the small pure
 * rules every stage shares (module code, key slot, attribution persons, fact text,
 * teachability).
 *
 * Pure: no I/O; imports only the text helpers of `concept-fact-text.ts` [P9d; P9h: the QUALIFIER parts too]. The German/English UI
 * labels of these keys live in the concepts domain's client-safe labels module; machine values stay
 * English everywhere (prompts, rows, parsers).
 */
import { balanceBrackets, beforeNumber, carries, clean, splitQualifier, withUnitLead } from "@/lib/concepts/concept-fact-text";

/* ── KINDs, builder families, facets ───────────────────────────────────────────────────── */

export const CARD_KINDS = ["Study", "Theory", "Construct", "Method", "Procedure", "Clinical", "Structure", "Definition"] as const;
export type CardKind = (typeof CARD_KINDS)[number];
/** The builder prompt a unit is built by (`concept_build_<family>`). */
export type BuilderFamily = "study" | "theory" | "precision" | "construct" | "procedure";

export const FACT_TYPES = ["definition", "property", "classification", "example", "attribution", "number", "direction", "sequence",
  "structure_function", "criterion", "design", "result", "interpretation", "critique", "assumption", "prediction", "formula", "step"] as const;
export type FactType = (typeof FACT_TYPES)[number];

/** Fact types whose error changes the meaning (a name, a number, a direction, an order): the
 *  blind Verifier re-finds their quote; an unverified one is never taught. */
export const HIGH_RISK_TYPES: ReadonlySet<FactType> = new Set<FactType>([
  "attribution", "number", "direction", "sequence", "structure_function", "criterion", "design", "result", "formula",
]);

/** Facets per KIND, in the typed card's render order. `distinction`, `rival` and
 *  `differential` render from contrasts; `shown_by` and `evidence` may cite other units.
 *  [P9d] Structure `properties`: form, size, lifespan, composition (live-run Should 4: „kernlos“,
 *  „Lebensdauer: 120 Tage“ fit no facet and were never extracted); studied like function, not core.
 *  [P9h5, X4 (b)] Theory `classification`: a typology the theory sets up — run 11's gap:0 wrote the Kern „Anteil somatischer und
 *  psychischer Faktoren“ six classification facts (its I–IV groups) under FACET definition, `concept-build-repairs.ts ›
 *  TYPE_FACETS` found no Theory facet for TYPE classification and all six dropped `facet:definition`; the reduce files every
 *  classification of a Theory unit here (`concept-build-reduce.ts › reduceBuild`), never under claim, its core.
 *  [P9h5, X8] Clinical `example` (the printed examples of a clinical picture as one fact: run 11's example lines E14–E16, E15's
 *  „heute: Migräne, Tinnitus, Psoriasis“, had no facet, and the Hämatologie builders filed examples under definition — SYS-8,
 *  runs 6–9) and Method `criteria` (run 10's E6 „… sollten widerlegbar und operationalisierbar sein“ and E7 went unwritten).
 *  None of the three is core: `CORE_FACETS` stays as it is.
 *  [P9h6, run-13 S2] Method `steps` (TYPE step or sequence): a printed sequence (process, model, chain) as ONE ordered SET, after
 *  `logic`, where builders filed it by chance (run 10's precision:0: p23's ten Forschungsprozess boxes under logic/sequence; run 11:
 *  the Anamnese steps under logic/step). A Method unit without PRECISION goes to the construct family (`familyOf`), whose Method
 *  line had no such facet: run 13's construct:0 filed every Forschungsprozess facet EMPTY („Die Seiten enthalten ein Ablaufdiagramm,
 *  aber keine methodischen Definitionen …“) though p23's transcript was read, gap:0 wrote only the fork — E5 (MAJOR) unwritten
 *  (K13-2k, ACC13-1). Never core: `NON_CORE_TYPES` holds both TYPEs, `CORE_FACETS` stays; `concept-build-repairs.ts › TYPE_FACETS`
 *  sends both here; a named ordered set of ≥ 3 members serves a Method Kern by call 4 (`concept-kern-handover.ts › coreSetOf`). */
export const KIND_FACETS: Record<CardKind, readonly string[]> = {
  Study: ["authors", "question", "design", "sample", "iv", "dv", "operationalisation", "procedure", "result", "interpretation", "critique", "ethics"],
  Theory: ["claim", "explains", "predictions", "rival", "evidence", "limits", "classification"],
  Construct: ["definition", "measured_by", "conditions", "direction", "shown_by", "example", "non_example", "distinction"],
  Method: ["definition", "purpose", "logic", "steps", "strengths", "threats", "example", "criteria"],
  Procedure: ["when", "assumptions", "steps", "formula", "variant", "worked_example", "output", "misreadings"],
  Clinical: ["definition", "criteria", "time_criterion", "differential", "course", "factors", "epidemiology", "example"],
  Structure: ["location", "function", "properties", "pathway", "transmitter", "lesion"],
  Definition: ["definition", "properties", "example", "distinction"],
};

/** The facets a unit cannot be understood without: a Kern unit's core facts are forced to
 *  T1 and never demoted; the `core` memory unit and the deep items grade against them.
 *  [P9b] A Clinical core is its definition and its criteria: with the criteria alone a correct
 *  definition earned nothing and the core rested on unspecific symptoms (Hämatologie review). */
export const CORE_FACETS: Record<CardKind, readonly string[]> = {
  Study: ["design", "result"],
  Theory: ["claim"],
  Construct: ["definition"],
  Method: ["definition", "purpose"],
  Procedure: ["when", "formula"],
  Clinical: ["definition", "criteria"],
  Structure: ["function"],
  Definition: ["definition"],
};
/** [P9b review] TYPEs that are never core, whatever facet they are filed under: an example, a
 *  process step or a sequence illustrates or narrates the core, it is not the core (a Clinical
 *  unit has no example facet, so the Hämatologie builder filed six examples under definition,
 *  and each became a required element of a core item that asked for the definition). */
export const NON_CORE_TYPES: ReadonlySet<string> = new Set(["example", "step", "sequence"]);
/** [P9h, decision 2] The TYPEs by which a fact read from a picture (`pictureRead`) may be core, whatever its facet: a
 *  definition, an assumption or a formula (a statistics deck shows its formulas as pictures). A chart cell, a label or a
 *  flowchart box is none: a p52 lab cell (TYPE criterion) sat on top as Anämien's core in runs 5 and 6, and in run 6, its
 *  definition page unread, both core items rightly retired; a facet exemption would keep run 4's AB0 table cells as core. */
export const PICTURE_CORE_TYPES: ReadonlySet<string> = new Set(["definition", "assumption", "formula"]);
/** [P9h] Is a fact read from a picture: a transcript line (anchorKind `image`) or the figure path (`figure`)? */
export const pictureRead = (anchorKind: string | null | undefined): boolean => anchorKind === "image" || anchorKind === "figure";
/** Is a Kern unit's fact core (T1 on top of the cap, an element of the core item)? A core facet
 *  of the KIND, no `NON_CORE_TYPES` type and no set member: a SET is recalled as its own list, and
 *  a split into forms filed under definition would push the definition off the core card. [P9d] Never
 *  a fact on a section-overview line (`outline`: `concept-fact-content.ts › isOutlineFact`, live-run Must 3).
 *  [P9g, call 1] A definition line of rule 11's set is no `setMember` (`concept-fact-rows.ts › listMember`).
 *  [P9h, decision 2] A fact read from a picture (`pictureRead`) only by a `PICTURE_CORE_TYPES` TYPE. */
export const isCoreFactOf = (kind: CardKind, f: { facet: string; type: string; setMember: boolean; outline?: boolean; pictureRead?: boolean }): boolean =>
  CORE_FACETS[kind].includes(f.facet) && !NON_CORE_TYPES.has(f.type) && !f.setMember && !f.outline && (!f.pictureRead || PICTURE_CORE_TYPES.has(f.type));
/** Which side of a list member names it, and the name (`concept-item-terms.ts › memberNamesOf`). */
export type MemberNaming = { side: "subject" | "value" | null; label: string };
/**
 * [P9c] Does a member of a set he recalls by name earn its own memory row, a fact row the planner
 * schedules? Only when its SUBJECT names it and its VALUE states a claim of its own („Ordinalskala –
 * hat – eine Rangordnung“), and never an example, a step or a sequence member. `named` is the
 * member's entry of `memberNamesOf` over its set's live members: a bare list element (named by its
 * VALUE, „Lagemaße: Median“) lives only in its set row — whole-set recall, weak members as cues
 * under that row. The sibling rules are `concept-fact-rows.ts › memberRowsOf`'s [P9c review]: a
 * member the list recall never asks (no name, or a name another member shares) keeps a row, and a
 * VALUE every member shares (the set's name, written member-first) is no claim of its own. [P9h2] A numbered frame's
 * member, recalled by its VALUE, comes named by its SUBJECT (`MemberName.frame`): its fact pairs its number with its name.
 */
export function isRowMember(m: { type: string; value: string }, named: MemberNaming): boolean {
  return !NON_CORE_TYPES.has(m.type) && named.side === "subject" && !!named.label && !!filled(m.value);
}

/* ── the Fact contract ─────────────────────────────────────────────────────────────────── */

export type Tier = "T1" | "T2" | "T3";
/** A fact's state (`ConceptFact.status`, a free string column: a new value needs no migration).
 *  [P9b] `cap_held`: anchored, but over its builder call's room — it waits, unverified, for the
 *  upload's settle step, which ranks every anchored and held fact of the upload once and either
 *  promotes it (then verifies it) or drops it with the note `cap:<original tier>`. Like every
 *  status but `verified` and a plain low-risk `anchored`, it is never teachable (`isTeachable`),
 *  never on a card and never studied. */
export type FactStatus =
  | "anchored" | "verified" | "figure_pending" | "unverified" | "cap_held" | "dropped" | "duplicate" | "conflicted" | "retired" | "suspended";
/** How code found the ANCHOR on its page (the anchor locator's match levels, best first). */
export type AnchorLevel = "exact" | "table_row" | "skeleton" | "fuzzy" | "figure";
export type ClinicalSystem = "ICD-10" | "ICD-11" | "DSM-5" | "DSM-5-TR" | "lecture";
/** Which slot an item asks for (the key). Part of the Fact contract, set by code
 *  (`keySlotOf`), overridable by the author. */
export type KeySlot = "subject" | "value";
/** Attribution persons: `required` = every printed author when ≤ 2, the first author when
 *  ≥ 3; `optional` = the rest + "et al." (they never cost a point, never earn one alone). */
export interface FactPersons { required: string[]; optional: string[] }
/** Where SUBJECT's words were found: the anchor itself, or the page title / nearest
 *  preceding heading (a bullet that leaves its subject to the slide title). */
export type SubjectFrom = "anchor" | "title";

/** The procedure variants a PROC block may set (`key = value (F#)`), and their values. A
 *  variant counts only when its cited fact is verified and its anchor states the variant. */
export const PROCEDURE_VARIANTS: Record<string, readonly string[]> = {
  sd_denominator: ["n", "n-1"],
  variance_denominator: ["n", "n-1"],
  ttest_ind: ["pooled", "welch"],
  tails: ["one", "two"],
  sem_ci: ["observed", "estimated_true"],
  corr: ["pearson", "spearman"],
  rounding: ["0", "1", "2", "3", "4"],
  alpha: ["0.01", "0.05", "0.10"],
};

export const EDGE_TYPES = ["CONFUSED_WITH", "DEPENDS_ON", "SAME_AS", "EXTENDS", "RIVAL_OF", "EVIDENCE_FOR", "EVIDENCE_AGAINST", "EXPLAINS", "USES_METHOD"] as const;
export type EdgeType = (typeof EDGE_TYPES)[number];
export type EdgeStatus = "active" | "proposed" | "accepted" | "applied" | "rejected" | "removed";
/** "source" = the pages state it; "reasoning" = a defensible link the pages do not state. */
export type EdgeBasis = "source" | "reasoning" | "builder" | "name";
export type EdgeOrigin = "reader" | "builder" | "linker" | "code" | "legacy";

/** THE Fact contract: what a builder proposes and code checks. SYSTEM and VARIANT are slots. */
export interface FactDraft {
  unitKey: string; facet: string; type: FactType; tier: Tier;
  subject: string; relation: string; value: string; qualifier: string;
  direction: "up" | "down" | "none";
  /** Criteria only. */
  system: ClinicalSystem | null;
  /** "sd_denominator=n-1" when a PROC variant cites this fact. */
  variant: string | null;
  /** Default `keySlotOf(type)`. */
  keySlot: KeySlot;
  /** Attribution facts only: code derives it from SUBJECT and the name lexicon (`personsOf`). */
  persons: FactPersons | null;
  /** Code-set by `checkSlots`. */
  subjectFrom: SubjectFrom;
  setKey: string | null; pos: number | null; alsoCalled: string[];
  page: number; anchor: string;
}

/** The typed card (JSON in ConceptCardRevision.card): rendered by code from verified facts
 *  only; `Concept.card` keeps the v1 projection so every legacy consumer keeps working. */
export interface TypedCard {
  v: 2; rev: number; kind: CardKind; name: string; tier: Tier; kern: boolean;
  facets: { facet: string; factIds: string[] }[]; empty: string[];
  sets: { setId: string; name: string; ordered: boolean; memberIds: string[] }[];
  contrasts: { partnerId: string; partnerName: string; feature: string; factIds: string[]; teachable: boolean }[];
  procedure?: { variants: Record<string, { value: string; factId: string }>; workedExamplePages: number[] };
  pages: { lectureId: string; sourceId: string; page: number }[];
  pending: { figure: string[]; unverified: string[] };
  seeAlso: { conceptId: string; type: EdgeType }[];
}

/* ── pure rules ────────────────────────────────────────────────────────────────────────── */

/**
 * The builder family of a unit: Study → study, Theory → theory, Structure and Clinical →
 * precision, Procedure → procedure, Construct/Method/Definition → construct (the flash
 * builder). A unit the Reader marked `PRECISION: ja` (mostly exact detail) goes to the pro
 * precision builder instead of the flash construct builder; Study, Theory and Procedure keep
 * their own builders, whose prompts carry the facets those KINDs need.
 */
export function familyOf(kind: CardKind, precision: boolean): BuilderFamily {
  switch (kind) {
    case "Study": return "study";
    case "Theory": return "theory";
    case "Procedure": return "procedure";
    case "Structure":
    case "Clinical": return "precision";
    default: return precision ? "precision" : "construct";
  }
}

/** The ladder inventory's free KIND words (English and the German forms models slip into). */
const LEGACY_KINDS: [RegExp, CardKind | "method"][] = [
  [/^(definition|begriff|term)$/, "Definition"],
  [/^(theory|theorie|model|modell|position|argument)$/, "Theory"],
  [/^(study|studie|finding|befund|experiment)$/, "Study"],
  [/^(method|methode)$/, "method"],
  [/^(mechanism|mechanismus)$/, "Structure"],
];

/**
 * The typed KIND of a ladder concept (adoption and backfill, P11): Definition → Definition;
 * Theory/Model/Position/Argument → Theory; Study/Finding → Study; Method → Procedure when the
 * card has a worked example, else Method; Mechanism → Structure; Example/Other (and anything
 * unknown) → Construct; an empty kind → Definition. Only the first word of a compound
 * ("Theory / Model") counts.
 */
export function cardKindOfLegacy(kind: string, workedExample: string): CardKind {
  const word = kind.trim().toLowerCase().split(/[\s/,|;]+/)[0] ?? "";
  if (!word) return "Definition";
  for (const [re, target] of LEGACY_KINDS) {
    if (!re.test(word)) continue;
    if (target === "method") return workedExample.trim() ? "Procedure" : "Method";
    return target;
  }
  return "Construct";
}

/** Module codes (and a successor code) are at most this long (the profile form's field). */
export const MODULE_CODE_MAX = 20;
const SLUG_PREFIX = "S:";

/** FNV-1a over the string, 4 hex chars: keeps a shortened slug distinct from its siblings. */
function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h & 0xffff).toString(16).padStart(4, "0");
}

/**
 * The module code of a subject (D37): "M1" when the name starts with an HMU-style code
 * (`/^\s*(M\d+)\b/i`, upper-cased), else "S:" + a normalised slug of the name (lower case,
 * umlauts spelled out, every other run of non-alphanumerics one "-"). A slug that would make
 * the code longer than MODULE_CODE_MAX keeps its leading words (a first word too long for the
 * room is cut) and ends in a 4-char hash of the whole slug, so two long names sharing a prefix
 * still get two codes. "S:modul" for an empty name. Stored codes depend on this spelling:
 * changing it splits existing modules.
 */
export function moduleCodeOf(subjectMain: string): string {
  const m = /^\s*(M\d+)\b/i.exec(subjectMain);
  if (m) return m[1].toUpperCase();
  const slug = subjectMain
    .normalize("NFC")
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return `${SLUG_PREFIX}modul`;
  const room = MODULE_CODE_MAX - SLUG_PREFIX.length;
  if (slug.length <= room) return SLUG_PREFIX + slug;
  const headRoom = room - 5;   // "-" + 4 hash chars
  let head = "";
  for (const word of slug.split("-")) {
    const next = head ? `${head}-${word}` : word;
    if (next.length > headRoom) break;
    head = next;
  }
  return `${SLUG_PREFIX}${head || slug.slice(0, headRoom)}-${shortHash(slug)}`;
}

/** Fact types whose item asks for the SUBJECT side (the name: who, which term, which
 *  structure, which stage); every other type asks for the VALUE. */
const SUBJECT_SLOT_TYPES: ReadonlySet<FactType> = new Set<FactType>(["attribution", "definition", "classification", "structure_function", "sequence"]);

/** The default key slot of a fact type (the author may override it per item). */
export function keySlotOf(type: FactType): KeySlot {
  return SUBJECT_SLOT_TYPES.has(type) ? "subject" : "value";
}

/** Lower-cased letters only, for comparing a printed name with the subject's words. */
const nameKey = (s: string): string => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-zß]/g, "");

/** The capitalised parts of a printed name ("van der Veer" → Veer, "Meyer-Lindenberg" → both
 *  halves), so a particle never counts as a hit; all parts when none is capitalised. Initials
 *  ("J. B. Watson") never count either. */
function surnameParts(name: string): string[] {
  const parts = name.split(/[\s-]+/).filter(Boolean);
  const upper = parts.filter((p) => /^\p{Lu}/u.test(p));
  return (upper.length ? upper : parts).map(nameKey).filter((k) => k.length >= 2);
}

/**
 * The attribution persons of a fact (B6). `names` holds the author groups the name lexicon
 * found in the anchor (each group in printed order); the group the SUBJECT names — most
 * authors in common, the first on a tie — decides: ≤ 2 authors → all required; ≥ 3 → the
 * first required, the rest optional plus "et al.". A printed "et al." / "u. a." is no author
 * but means ≥ 3, so "Cohen et al." requires Cohen alone. Null when no group shares a surname
 * with the subject (code then grades the key text alone).
 */
export function personsOf(subject: string, names: readonly string[][]): FactPersons | null {
  const words = new Set(subject.split(/[^\p{L}'’]+/u).map(nameKey).filter(Boolean));
  let best: { authors: string[]; etAl: boolean } | null = null;
  let bestHits = 0;
  for (const group of names) {
    const authors: string[] = [];
    let etAl = false;
    for (const raw of group) {
      const name = raw.replace(/\s+/g, " ").trim();
      if (!name) continue;
      if (/^(et\.?\s*al\.?|u\.\s*a\.?)$/i.test(name)) { etAl = true; continue; }   // not an author, but more of them
      if (!authors.some((a) => nameKey(a) === nameKey(name))) authors.push(name);
    }
    const hits = authors.filter((a) => surnameParts(a).some((part) => words.has(part))).length;
    if (hits > bestHits) { best = { authors, etAl }; bestHits = hits; }
  }
  if (!best) return null;
  const { authors, etAl } = best;
  if (authors.length <= 2 && !etAl) return { required: authors, optional: [] };
  return { required: [authors[0]], optional: [...authors.slice(1), "et al."] };
}

/** RELATION words that render as "SUBJECT: VALUE" (a colon, a dash, or none). */
const COLON_RELATIONS = new Set([":", "–", "—", "-", ""]);
const ARROW_RELATIONS = new Set(["->", "→", "=>"]);
/** "-" is the builders' "nothing here" (grounding rule 5). */
const filled = (s: string | null | undefined): string => (clean(s) === "-" ? "" : clean(s));

/** A set member's head in its text: „SET · POS. “ in an ordered set, „SET · “ else (`renderFact`). */
const memberHead = (setName: string, pos: number | null | undefined): string => `${clean(setName)} · ${pos != null ? `${pos}. ` : ""}`;

/**
 * [P9f, run-4 Must 3] An ordered set's member as `renderFact` printed it, without its step number
 * („Ablauf · 2. Abweichungen — werden quadriert“ → „Ablauf · Abweichungen — werden quadriert“):
 * the claim a verifier reads, because a slide prints its steps as lines in order, mostly without
 * numbers, and a number of our own read as „1. fehlt“. The card keeps the number. A text that
 * does not open with that head (an unordered member, a renamed set) stays as it is.
 */
export function withoutStepNumber(text: string, setName: string, pos: number | null | undefined): string {
  const head = memberHead(setName, pos);
  return pos != null && text.startsWith(head) ? memberHead(setName, null) + text.slice(head.length) : text;
}

/**
 * The text of a fact as the student reads it, always in the material's language:
 * "SUBJECT RELATION VALUE (QUALIFIER)"; a colon or dash relation → "SUBJECT: VALUE"; an arrow
 * stays an arrow ("CRH → ACTH", never paraphrased as causal); a set member →
 * "SET · POS. SUBJECT — VALUE"; a criterion → the text + " [SYSTEM]" (not for "lecture",
 * which only says the page names no system). [P9b] The parentheses hold the qualifier's
 * conditions only; its hedges stand inline (an approximator before the first number, else before
 * VALUE; an adverb after a verb relation's first word — „korreliert meist positiv mit“ — else
 * before VALUE; „möglich“ after VALUE), unless the fact's words already carry them; a bare „wenn“
 * or „dann“ is left out. [P9d] With `unitName`, a plain fact's SUBJECT that only leads in (≤ 3 words)
 * reads „UNIT – SUBJECT“ („Konfidenzintervall – Interpretation: …“, live-run Must 5c) unless it names
 * the unit already (`concept-fact-text.ts › withUnitLead`); brackets are balanced (`› balanceBrackets`).
 * [P9h4, SYS-3] With `facetWord`, the slide's word for what a „SUBJECT: VALUE“ fact's VALUE is (a check's CONTEXT
 * only, `team-items-context.ts › sectionLine`): „SUBJECT · WORD: VALUE“ unless SUBJECT carries it already; never named
 * `facet`, the field every fact row carries (its facet key, „course“). Run 9's p49 „Folge“ line read „Anämien: zu
 * geringe Transportkapazität für Sauerstoff“ beside „Definition · Anämien — …“, and the blind check called it a fourth
 * definition line (R25, R33); it reads „Anämien · Folge: …“ now.
 */
export function renderFact(f: Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "system"> & { setName?: string; pos?: number | null; unitName?: string | null; facetWord?: string | null }): string {
  let subject = clean(f.setName) ? filled(f.subject) : withUnitLead(filled(f.subject), f.unitName);
  let relation = clean(f.relation);
  let value = filled(f.value);
  const q = splitQualifier(filled(f.qualifier));
  const setMember = !!(f.setName && clean(f.setName));
  const verbRelation = !setMember && /\p{L}/u.test(relation) && !COLON_RELATIONS.has(relation) && !ARROW_RELATIONS.has(relation);
  const lead = (word: string) => { if (value) value = `${word} ${value}`; else subject = `${word} ${subject}`.trim(); };
  for (const a of q.approx) {
    if (carries(`${subject} ${value}`, a)) continue;
    const v = beforeNumber(value, a), s = v === null ? beforeNumber(subject, a) : null;
    if (v !== null) value = v;
    else if (s !== null) subject = s;
    else lead(a);
  }
  for (const h of q.hedges) {
    if (carries(`${subject} ${relation} ${value}`, h)) continue;
    if (verbRelation) relation = relation.replace(/^\S+/, (verb) => `${verb} ${h}`);
    else lead(h);
  }
  for (const p of q.predicates) {
    if (carries(`${subject} ${relation} ${value}`, p)) continue;
    if (value) value = `${value} ${p}`;
    else subject = `${subject} ${p}`.trim();
  }
  const qualifier = q.conditions.join("; ");
  let text: string;
  if (setMember) {
    text = memberHead(f.setName as string, f.pos) + [subject, value].filter(Boolean).join(" — ");
  } else if (ARROW_RELATIONS.has(relation)) {
    text = [subject, value].filter(Boolean).join(" → ");
  } else if (COLON_RELATIONS.has(relation)) {
    const word = clean(f.facetWord).replace(/\s*:$/, "");
    text = subject && value ? `${subject}${word && !carries(subject, word) ? ` · ${word}` : ""}: ${value}` : subject || value;
  } else {
    text = [subject, relation, value].filter(Boolean).join(" ");
  }
  if (qualifier) text += ` (${qualifier})`;
  if (f.system && f.system !== "lecture") text += ` [${f.system}]`;
  return balanceBrackets(text);
}

/**
 * May a fact be taught (asked, shown as a key, used by an author)? Verified → yes. Merely
 * anchored → only a low-risk fact the slide does not frame (myth, outdated view, question)
 * whose anchor code found exactly, as a table row or as a skeleton match, and that code did not
 * flag (`risk`: a soft slot reason — both directions in the anchor, a flat table read — leaves the
 * fact to the verifier, P4 review SPEC-03; additive, absent = not flagged). Everything else
 * (fuzzy or figure anchors, pending figure facts, unverified, held over the cap [P9b], dropped) → no.
 */
export function isTeachable(f: { status: FactStatus; type: FactType; match: AnchorLevel; framed: boolean; risk?: boolean }): boolean {
  if (f.status === "verified") return true;
  return f.status === "anchored" && !HIGH_RISK_TYPES.has(f.type) && !f.framed && f.risk !== true
    && (f.match === "exact" || f.match === "skeleton" || f.match === "table_row");
}
