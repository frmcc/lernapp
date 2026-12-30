/**
 * The typed card of the Konzept-Lernen team engine (docs/concepts-team.md): code renders it
 * from a unit's facts after the verifier ran — never a model — as versioned JSON in
 * ConceptCardRevision.card ({ v: 2, … }), the prompt text the authors, graders and the linker
 * read, and the v1 projection `Concept.card` keeps so the library and every legacy consumer of
 * `src/lib/concepts/concept-card.ts › parseCard` go on working.
 *
 * A card shows teachable facts only (`isTeachable`): a pending figure fact or an unverified
 * high-risk fact is listed under `pending`, never on a facet; a facet with nothing on the
 * slides says so („– nicht auf den Folien“), so no author asks for it and no grader expects it.
 *
 * Pure: no I/O. Server-imported only (never client-safe-listed, D53): the fact texts it renders
 * are item keys.
 */
import {
  CARD_KINDS, CORE_FACETS, KIND_FACETS, isTeachable,
  type AnchorLevel, type CardKind, type EdgeType, type FactStatus, type FactType, type Tier, type TypedCard,
} from "@/lib/concepts/concept-facts";
import { CARD_VERSION, type ConceptCard } from "@/lib/concepts/concept-card";

/** A fact as the card renders it: `text` is `renderFact`'s, `teachable` is `isTeachable`'s. */
export interface RenderedFact { id: string; text: string; page: number; anchor: string; facet: string; tier: Tier; status: FactStatus; teachable: boolean }

/** The unit a card is rendered for. `pages` (its located pages) and `seeAlso` (its graph
 *  neighbours) are carried into the card as given. */
export interface TypedCardUnit {
  id: string; name: string; kind: CardKind; tier: Tier; kern: boolean;
  pages?: TypedCard["pages"]; seeAlso?: TypedCard["seeAlso"];
}

/** The facets rendered from contrasts (and from facts carrying them, if any). */
const CONTRAST_FACETS: ReadonlySet<string> = new Set(["distinction", "rival", "differential"]);
/** Where a procedure's variant lines stand. */
const VARIANT_FACET = "variant";
/** Statuses a card lists as waiting (neither taught nor rejected). */
const WAITING: ReadonlySet<FactStatus> = new Set<FactStatus>(["anchored", "unverified", "conflicted", "suspended"]);

/** A ConceptFact row as the card needs it (the store's projection). `risk` carries a soft slot
 *  reason too, so an anchored fact the verifier has not settled is not taught (P4 review SPEC-03). */
export function toRenderedFact(row: {
  id: string; text: string; page: number; anchor: string; facet: string; tier: string; status: string;
  type: string; match: string; framed: boolean; risk: boolean;
}): RenderedFact {
  const status = row.status as FactStatus;
  return {
    id: row.id, text: row.text, page: row.page, anchor: row.anchor, facet: row.facet,
    tier: (row.tier === "T1" || row.tier === "T3" ? row.tier : "T2") as Tier, status,
    teachable: isTeachable({ status, type: row.type as FactType, match: row.match as AnchorLevel, framed: row.framed, risk: row.risk }),
  };
}

/** Facts by page, input order kept on a tie (a card reads like the slides). */
function byPage(facts: readonly RenderedFact[]): RenderedFact[] {
  return facts.map((f, i) => ({ f, i })).sort((a, b) => a.f.page - b.f.page || a.i - b.i).map((x) => x.f);
}

/**
 * The typed card of one unit (rev ≥ 1). Facets in `KIND_FACETS` order, each with its teachable
 * facts by page (a facet outside the KIND's list — which the builder reducer coerces away — is
 * appended rather than lost); `empty` = the KIND's facets with no teachable fact, no pending
 * fact and, for distinction/rival/differential, no contrast; sets keep only teachable members
 * and need 2; a procedure variant counts only when its cited fact is verified; a contrast is
 * teachable only when its derivation was SUPPORTED and every fact it cites is verified (book
 * §5.2.3, P4 review C08) — the unit's own facts from `facts`, a partner's from `citedStatus`
 * (a fact found in neither counts as not verified).
 */
export function renderTypedCard(
  unit: TypedCardUnit, facts: readonly RenderedFact[], sets: TypedCard["sets"], contrasts: TypedCard["contrasts"],
  proc: TypedCard["procedure"] | null, rev: number, citedStatus?: ReadonlyMap<string, FactStatus>,
): TypedCard {
  const kindFacets = KIND_FACETS[unit.kind];
  const taught = byPage(facts.filter((f) => f.teachable));
  const byId = new Map(facts.map((f) => [f.id, f]));
  const order = [...kindFacets, ...[...new Set(taught.map((f) => f.facet))].filter((facet) => !kindFacets.includes(facet))];
  const facetRows = order
    .map((facet) => ({ facet, factIds: taught.filter((f) => f.facet === facet).map((f) => f.id) }))
    .filter((row) => row.factIds.length > 0);
  const pendingFacets = new Set(facts.filter((f) => !f.teachable && (f.status === "figure_pending" || WAITING.has(f.status))).map((f) => f.facet));
  const empty = kindFacets.filter((facet) =>
    !facetRows.some((row) => row.facet === facet) && !pendingFacets.has(facet) && !(CONTRAST_FACETS.has(facet) && contrasts.length > 0));
  const cardSets = sets
    .map((s) => ({ ...s, memberIds: s.memberIds.filter((id) => byId.get(id)?.teachable === true) }))
    .filter((s) => s.memberIds.length >= 2);
  const card: TypedCard = {
    v: 2, rev, kind: unit.kind, name: unit.name, tier: unit.tier, kern: unit.kern,
    facets: facetRows, empty,
    sets: cardSets,
    contrasts: contrasts.map((c) => ({
      ...c, factIds: [...c.factIds],
      teachable: c.teachable && c.factIds.length > 0 && c.factIds.every((id) => (byId.get(id)?.status ?? citedStatus?.get(id)) === "verified"),
    })),
    pages: dedupePages(unit.pages ?? []),
    pending: {
      figure: facts.filter((f) => f.status === "figure_pending").map((f) => f.id),
      unverified: facts.filter((f) => !f.teachable && WAITING.has(f.status)).map((f) => f.id),
    },
    seeAlso: (unit.seeAlso ?? []).map((s) => ({ ...s })),
  };
  if (proc) {
    const variants: NonNullable<TypedCard["procedure"]>["variants"] = {};
    for (const [key, v] of Object.entries(proc.variants)) if (byId.get(v.factId)?.status === "verified") variants[key] = { ...v };
    card.procedure = { variants, workedExamplePages: [...new Set(proc.workedExamplePages)].sort((a, b) => a - b) };
  }
  return card;
}

function dedupePages(pages: TypedCard["pages"]): TypedCard["pages"] {
  const seen = new Set<string>();
  const out: TypedCard["pages"] = [];
  for (const p of pages) {
    const k = `${p.lectureId}|${p.sourceId}|${p.page}`;
    if (!seen.has(k)) { seen.add(k); out.push({ ...p }); }
  }
  return out;
}

/* ── text for the model calls ──────────────────────────────────────────────────────────── */

const isEnglish = (language: string): boolean => /^en/i.test(language.trim());

interface CardWords { notOnSlides: string; page: string; kern: string; ordered: string }
function words(language: string): CardWords {
  return isEnglish(language)
    ? { notOnSlides: "– not on the slides", page: "p.", kern: "core", ordered: "ordered" }
    : { notOnSlides: "– nicht auf den Folien", page: "S.", kern: "Kern", ordered: "geordnet" };
}

/**
 * The card as a model call reads it. `keys` maps fact ids to the call's local keys (F1…); a
 * fact line reads `- [F3 · S. 12] <fact>` (without a key `- [S. 12] <fact>`).
 * - writer and grader: the whole card — every facet of the KIND with its facts, an empty facet
 *   as `MEASURED_BY: – nicht auf den Folien` (never asked, never expected), sets with their
 *   members in order, a teachable contrast as `DISTINCT_FROM <partner> [F1]: <feature>`, any other
 *   as the partner's name only (`DISTINCT_FROM <partner>`), procedure variants;
 * - partner (a partner card inside another unit's call): NAME, KIND, the core facets and the
 *   distinction lines (the same rule);
 * - linker: NAME, KIND and at most 3 core facts as `- [F3] <fact>` (other facts only when the
 *   card has no core fact).
 * Labels are machine English; the fact texts stay in the material's language.
 */
export function typedCardText(
  card: TypedCard, facts: ReadonlyMap<string, RenderedFact>, mode: "writer" | "grader" | "partner" | "linker", language: string,
  keys?: ReadonlyMap<string, string>,
): string {
  const w = words(language);
  const kindLine = `KIND: ${[card.kind, card.kern ? w.kern : null, card.tier].filter(Boolean).join(" · ")}`;
  const lines = [`NAME: ${card.name}`, kindLine];
  const factLine = (id: string, pageless = false): string | null => {
    const f = facts.get(id);
    if (!f) return null;
    const key = keys?.get(id);
    const ref = pageless ? key : [key, `${w.page} ${f.page}`].filter(Boolean).join(" · ");
    return ref ? `- [${ref}] ${f.text}` : `- ${f.text}`;
  };
  const facetIds = new Map(card.facets.map((row) => [row.facet, row.factIds]));
  const core = CORE_FACETS[card.kind];

  if (mode === "linker") {
    let ids = core.flatMap((facet) => facetIds.get(facet) ?? []);
    if (!ids.length) ids = card.facets.flatMap((row) => row.factIds);
    const factLines = ids.map((id) => factLine(id, true)).filter((l): l is string => l !== null).slice(0, 3);
    if (factLines.length) lines.push("FACTS:", ...factLines);
    return lines.join("\n");
  }

  const contrastLines = card.contrasts.map((c) => {
    if (!c.teachable) return `DISTINCT_FROM ${c.partnerName}`;
    const cited = c.factIds.map((id) => keys?.get(id)).filter((k): k is string => !!k);
    const head = `DISTINCT_FROM ${c.partnerName}${cited.length ? ` [${cited.join(", ")}]` : ""}`;
    return c.feature.trim() ? `${head}: ${c.feature.trim()}` : head;
  });
  const setOf = new Map<string, TypedCard["sets"][number]>();
  for (const s of card.sets) for (const id of s.memberIds) setOf.set(id, s);
  const setsDone = new Set<string>();
  const setBlock = (s: TypedCard["sets"][number]): string[] => {
    setsDone.add(s.setId);
    const members = s.memberIds.map((id) => factLine(id)).filter((l): l is string => l !== null);
    return [`SET ${s.name}${s.ordered ? ` (${w.ordered})` : ""}:`, ...members];
  };
  const kindFacets = KIND_FACETS[card.kind];
  const facetsShown = mode === "partner" ? core : [...kindFacets, ...card.facets.map((r) => r.facet).filter((f) => !kindFacets.includes(f))];
  let contrastsDone = false;

  for (const facet of facetsShown) {
    const ids = facetIds.get(facet) ?? [];
    const label = facet.toUpperCase();
    const block: string[] = [];
    const loose: string[] = [];
    for (const id of ids) {
      const s = setOf.get(id);
      if (s) { if (!setsDone.has(s.setId)) block.push(...setBlock(s)); continue; }
      const line = factLine(id);
      if (line) loose.push(line);
    }
    if (loose.length) lines.push(`${label}:`, ...loose);
    lines.push(...block);
    if (CONTRAST_FACETS.has(facet) && !contrastsDone && contrastLines.length) { lines.push(...contrastLines); contrastsDone = true; }
    if (facet === VARIANT_FACET && card.procedure) {
      for (const [key, v] of Object.entries(card.procedure.variants)) {
        const k = keys?.get(v.factId);
        lines.push(`VARIANT: ${key} = ${v.value}${k ? ` [${k}]` : ""}`);
      }
    }
    if (card.empty.includes(facet)) lines.push(`${label}: ${w.notOnSlides}`);
  }
  // A KIND without a contrast facet (Study, Method, …) still shows what it is confused with;
  // the partner form always ends with the distinction lines.
  if (!contrastsDone && contrastLines.length) lines.push(...contrastLines);
  if (mode !== "partner") for (const s of card.sets) if (!setsDone.has(s.setId)) lines.push(...setBlock(s));
  return lines.join("\n");
}

/* ── the v1 projection ─────────────────────────────────────────────────────────────────── */

/** At most this many facts make the projected definition, key points, evidence lines. */
const LEGACY_DEFINITION_FACTS = 3;
const LEGACY_KEY_POINTS = 5;
const LEGACY_EVIDENCE = 3;

/**
 * The v1 card `Concept.card` keeps for the library and every legacy consumer: definition = the
 * definition facet's facts (the core facets' when the KIND has none), ≤ 3; keyPoints = ≤ 5 T1
 * facts outside the core facets; evidence = ≤ 3 lines `S. N: „anchor“` (definition facts
 * first); workedExample = the worked_example facts or ""; examRelevance hoch/mittel/niedrig by
 * tier (+ „ — Kern“); plans five „-“ (depth items are authored separately); avoid "".
 * An existing legacy card is never overwritten (the caller's rule).
 */
export function legacyCardOf(card: TypedCard, facts: ReadonlyMap<string, RenderedFact>, language: string): ConceptCard {
  const en = isEnglish(language);
  const facetIds = new Map(card.facets.map((row) => [row.facet, row.factIds]));
  const core = new Set(CORE_FACETS[card.kind]);
  const pick = (ids: readonly string[]): RenderedFact[] => ids.map((id) => facts.get(id)).filter((f): f is RenderedFact => !!f && f.teachable);
  const definitionIds = KIND_FACETS[card.kind].includes("definition")
    ? facetIds.get("definition") ?? []
    : CORE_FACETS[card.kind].flatMap((facet) => facetIds.get(facet) ?? []);
  const definition = pick(definitionIds).slice(0, LEGACY_DEFINITION_FACTS);
  const used = new Set(definition.map((f) => f.id));
  const keyPoints = pick(card.facets.filter((row) => !core.has(row.facet)).flatMap((row) => row.factIds))
    .filter((f) => f.tier === "T1" && !used.has(f.id))
    .slice(0, LEGACY_KEY_POINTS);
  const evidenceFacts = [...definition, ...keyPoints, ...pick(card.facets.flatMap((row) => row.factIds))];
  const evidence: string[] = [];
  const anchors = new Set<string>();
  for (const f of evidenceFacts) {
    const anchor = f.anchor.trim();
    if (!anchor || anchor.startsWith("[") || anchors.has(anchor)) continue;   // a figure anchor is no quote
    anchors.add(anchor);
    evidence.push(en ? `p. ${f.page}: "${anchor}"` : `S. ${f.page}: „${anchor}“`);
    if (evidence.length >= LEGACY_EVIDENCE) break;
  }
  const relevance = en ? { T1: "high", T2: "medium", T3: "low" } : { T1: "hoch", T2: "mittel", T3: "niedrig" };
  return {
    v: CARD_VERSION,
    definition: definition.map((f) => f.text).join("; "),
    keyPoints: keyPoints.map((f) => f.text),
    evidence,
    workedExample: pick(facetIds.get("worked_example") ?? []).map((f) => f.text).join("; "),
    examRelevance: relevance[card.tier] + (card.kern ? (en ? " — core" : " — Kern") : ""),
    plans: ["-", "-", "-", "-", "-"],
    avoid: "",
  };
}

/* ── storage ───────────────────────────────────────────────────────────────────────────── */

export function serializeTypedCard(card: TypedCard): string {
  return JSON.stringify(card);
}

const TIERS: readonly Tier[] = ["T1", "T2", "T3"];
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/**
 * Reads a stored typed card; throws on anything that is not a v2 card of a known KIND, so a
 * corrupt revision is loud (a v1 card belongs to `parseCard`). Missing lists read as empty.
 */
export function parseTypedCard(json: string): TypedCard {
  const raw = JSON.parse(json) as Partial<TypedCard> & Record<string, unknown>;
  if (raw.v !== 2) throw new Error(`typed card: unsupported version ${String(raw.v)}`);
  if (!CARD_KINDS.includes(raw.kind as CardKind)) throw new Error(`typed card: unknown kind ${String(raw.kind)}`);
  const card: TypedCard = {
    v: 2,
    rev: Number.isFinite(Number(raw.rev)) ? Number(raw.rev) : 1,
    kind: raw.kind as CardKind,
    name: String(raw.name ?? ""),
    tier: TIERS.includes(raw.tier as Tier) ? (raw.tier as Tier) : "T2",
    kern: raw.kern === true,
    facets: Array.isArray(raw.facets) ? raw.facets.map((r) => ({ facet: String(r?.facet ?? ""), factIds: strings(r?.factIds) })) : [],
    empty: strings(raw.empty),
    sets: Array.isArray(raw.sets)
      ? raw.sets.map((s) => ({ setId: String(s?.setId ?? ""), name: String(s?.name ?? ""), ordered: s?.ordered === true, memberIds: strings(s?.memberIds) }))
      : [],
    contrasts: Array.isArray(raw.contrasts)
      ? raw.contrasts.map((c) => ({
        partnerId: String(c?.partnerId ?? ""), partnerName: String(c?.partnerName ?? ""), feature: String(c?.feature ?? ""),
        factIds: strings(c?.factIds), teachable: c?.teachable === true,
      }))
      : [],
    pages: Array.isArray(raw.pages)
      ? raw.pages.map((p) => ({ lectureId: String(p?.lectureId ?? ""), sourceId: String(p?.sourceId ?? ""), page: Number(p?.page) || 0 }))
      : [],
    pending: { figure: strings(raw.pending?.figure), unverified: strings(raw.pending?.unverified) },
    seeAlso: Array.isArray(raw.seeAlso) ? raw.seeAlso.map((s) => ({ conceptId: String(s?.conceptId ?? ""), type: String(s?.type ?? "") as EdgeType })) : [],
  };
  if (raw.procedure && typeof raw.procedure === "object") {
    const variants: NonNullable<TypedCard["procedure"]>["variants"] = {};
    for (const [key, v] of Object.entries(raw.procedure.variants ?? {})) variants[key] = { value: String(v?.value ?? ""), factId: String(v?.factId ?? "") };
    card.procedure = { variants, workedExamplePages: Array.isArray(raw.procedure.workedExamplePages) ? raw.procedure.workedExamplePages.map(Number) : [] };
  }
  return card;
}
