/**
 * What a blind item check's CONTEXT shows (book §5.3.5; split from `team-items-io.ts` along the size cap in P9f): per
 * item one UNIT line and its facts — its own, its unit's siblings on its pages, its partners' — each as the student
 * reads it. [P9f, the fourth live run's Should 2: R2] Beside them, the definition of each unit a forward cue's fact
 * names (`definedUnits`): the Rh rule's „Agglutinine werden … induziert“ was retired as off the context for a cue
 * that said „Antikörperbildung“, while the lecture's own line „Antikörper gegen Agglutinogene (IgM) = Agglutinine“
 * stood two slides earlier. Read by `team-items-io.ts › itemCheckIO`; suites pass `ItemReads` of their own. [P9g,
 * Could 1] The item check reducer reads the definitions of the units a solve call's facts name too
 * (`unitDefinitions`), for code's judgement only. [P9h4, SYS-3] Each fact line shows the slide section it sits under and a
 * „SUBJECT: VALUE“ fact its facet word (`sectionLine`, `factSectionOf`; the page walk: `concept-page-sections.ts`): run 9's p49
 * „Folge“ line, shown as „Anämien: zu geringe Transportkapazität für Sauerstoff“ beside „Definition · Anämien — …“, read as a
 * fourth definition line and retired the Anämien Kern's core item twice (R25, R33). [P9h6, run-13 S5] A list member's line keeps the lead
 * its anchor opens with when it is not the member's own label (`sectionLine`, `memberLead`: p26's „Sonderform:“).
 */
// SECTIONS (grep "^// §"):
//   §1 units and facts · §2 named units · §3 [P9h4] slide sections
import { renderFact } from "@/lib/concepts/concept-facts";
import { carries } from "@/lib/concepts/concept-fact-text";
import type { LexiconTerm } from "@/lib/concepts/concept-item-types";
import { sameTermStem } from "@/lib/concepts/concept-item-words";
import { compactForm, hasPhrase, normalizeDe, stripLeading, tokensOf } from "@/lib/concepts/concept-normalize";
import { anchorLead, facetHeading, sharesWord } from "@/lib/concepts/concept-page-sections";
import { pageWord, quoted, type ItemFact, type ItemReads, type StoredItem } from "@/lib/quiz/team-items-reads";

/** Context facts per partner of the item's concept. */
const PARTNER_FACTS = 3;

// §1 units and facts

/** A forward cue's siblings in a solve check's CONTEXT, per item (P9b Should 6). */
const SIBLING_FACTS = 8;

/** One UNIT line of a check's CONTEXT (P9d Must 5 (c)): an item's unit, its list and its slide's
 *  title, whichever it has — a cue that names its unit („Rhesus-Unverträglichkeit“, „AB0-System“,
 *  „Anämien“, „AIDS“) was retired as off the context while the facts alone never said it. */
function unitLine(lang: string, unit: string, list: string, title: string, page: number | null): string {
  const de = lang !== "english";
  const parts = [unit && `${de ? "Thema" : "topic"} ${quoted(unit)}`, list && `${de ? "Liste" : "list"} ${quoted(list)}`, title && `${de ? "Folie" : "slide"} ${quoted(title)}`];
  return `${parts.filter(Boolean).join(" · ")}${page ? ` [${pageWord(lang)} ${page}]` : ""}`;
}

/** A question whose answer is facts in his own words: a forward cue, or [2026-12-30] a follow-up question on an answer of his
 *  (`src/lib/team/team-tutor-reducers.ts`). Its check must see what else on the slide would answer it. */
const asksFacts = (i: Pick<StoredItem, "family">) => i.family === "forward_cue" || i.family === "retry";

/** What a solve or context check shows (`units`, `facts`): per item one UNIT line (`unitLine`, the
 *  same line once); the facts: the item's own; for a forward cue (forward, study brief, core) or a follow-up the
 *  other facts of its unit on its pages — live or dropped over a cap (`ItemReads.anchoredFacts`),
 *  ≤ `SIBLING_FACTS`: another answer on the same slide („eine Bildungsstörung“ beside „eine
 *  verkürzte Lebensdauer“) is what AMBIGUOUS must see (P9b Should 6) —; then ≤ 3 per partner of its
 *  concept; each as the student reads it, a list member with its list („Skalenniveaus · 1.
 *  Nominalskala — …“, `renderFact`): without the list's name a list cue is off the context (P8b);
 *  a plain fact whose SUBJECT only leads in with its unit's name („Konfidenzintervall –
 *  Interpretation: …“, `renderFact`'s `unitName`, P9d Must 5 (c)); [P9f] last, the definitions of the units a
 *  forward cue's facts name (`definedUnits`). [P9h4, SYS-3] Each line with its slide section and a „:“ fact's facet word
 *  (`sectionLine`; the page titles of the facts with a section, to tell a heading from the slide's title). */
export async function contextFacts(reads: ItemReads, userId: string, items: readonly StoredItem[], lang: string, extra: readonly string[] = []): Promise<{ units: string[]; facts: { fact: ItemFact; line: string }[] }> {
  const own = await reads.facts(userId, [...new Set([...items.flatMap((i) => i.targets.facts), ...extra])]);
  const conceptIds = [...new Set(items.flatMap((i) => (i.conceptId ? [i.conceptId] : [])))];
  const concepts = await reads.concepts(userId, conceptIds);
  const partnerIds = [...new Set(concepts.flatMap((c) => c.partners.map((p) => p.id)))];
  const forward = items.filter((i) => asksFacts(i) && i.conceptId);
  const unitIds = [...new Set(forward.map((i) => i.conceptId as string))];
  const [pool, dropped] = await Promise.all([reads.conceptFacts(userId, [...new Set([...partnerIds, ...unitIds])]), unitIds.length && reads.anchoredFacts ? reads.anchoredFacts(userId, unitIds) : []]);
  const byId = new Map(own.map((f) => [f.id, f]));
  const siblings = forward.flatMap((i) => {
    const pages = new Set(i.targets.facts.flatMap((id) => { const f = byId.get(id); return f ? [`${f.sourceId}|${f.page}`] : []; }));
    return [...pool, ...dropped].filter((f) => f.conceptId === i.conceptId && !i.targets.facts.includes(f.id) && pages.has(`${f.sourceId}|${f.page}`)).slice(0, SIBLING_FACTS);
  });
  const partner = partnerIds.flatMap((id) => pool.filter((f) => f.conceptId === id && f.teachable).slice(0, PARTNER_FACTS));
  const defined = await definedUnits(reads, userId, items, own);
  const facts = [...new Map([...own, ...siblings, ...partner, ...defined].map((f) => [f.id, f])).values()];
  const setIds = [...new Set([...facts.flatMap((f) => (f.setId ? [f.setId] : [])), ...items.flatMap((i) => i.targets.sets)])];
  const sets = new Map((await reads.sets(userId, setIds)).map((s) => [s.id, s]));
  const firstOf = (i: StoredItem) => i.targets.facts.map((id) => byId.get(id)).find((f) => !!f);
  const titled = [...items.flatMap((i) => { const f = firstOf(i); return f ? [f] : []; }), ...facts.filter((f) => factSectionOf(f))];
  const titles = reads.pageTitles ? await reads.pageTitles(userId, titled) : new Map<string, string>();
  const names = new Map([...concepts.flatMap((c) => c.partners.map((p) => [p.id, p.name] as const)), ...concepts.map((c) => [c.id, c.name] as const)]);
  const units = items.map((i) => {
    const f = firstOf(i), list = sets.get(i.targets.sets[0] ?? f?.setId ?? "")?.name ?? "";
    return unitLine(lang, (i.conceptId && names.get(i.conceptId)) || "", list, f ? titles.get(`${f.sourceId}|${f.page}`) ?? "" : "", f?.page ?? null);
  });
  return {
    units: [...new Set(units.filter((u) => !u.startsWith("[") && u))],
    facts: facts.map((f) => {
      const s = f.setId ? sets.get(f.setId) : undefined;
      const shown = s ? { ...f, setName: s.name, pos: s.ordered ? f.pos : null } : { ...f, unitName: names.get(f.conceptId) ?? null };
      return { fact: f, line: sectionLine(f, shown, !s, titles.get(`${f.sourceId}|${f.page}`)) };
    }),
  };
}

// §2 named units

/** Units a forward cue's facts name whose definition the CONTEXT shows, per check call. */
const DEFINED_UNITS = 4;
/** A unit name shorter than this is never read as named inside a fact („AB“, „IgA“ stay out). */
const UNIT_NAME_MIN = 5;
/** RELATIONs that state what their SUBJECT is („Agglutinine = Antikörper …“, „X: …“, „ist“). Normalised. */
const DEFINING = /^(?:=|:|ist|sind|bezeichnet|bedeutet|bedeuten|heisst|heissen|means|is|are|denotes)$/;
const compactName = (s: string) => compactForm(stripLeading(normalizeDe(s)));
/** A case or plural ending a one-word unit name may carry in a fact („Ausreißer“ / „Ausreißern“). */
const NAME_ENDING = /(?:ern|en|er|es|e|n|s)$/;
/** One word in two inflections: the same letters once an ending is off, ≥ 4 of them — never a minimal pair
 *  („Agglutinine“ / „Agglutinogene“, which a stem match takes for one word). Normalised. */
const inflected = (a: string, b: string) => { const [x, y] = [a.replace(NAME_ENDING, ""), b.replace(NAME_ENDING, "")]; return a === b || (x.length >= 4 && x === y); };

/**
 * [P9f Should 2, R2] The definition of each unit of the module a forward cue's facts name, beside the item's own unit
 * (at most `DEFINED_UNITS` per call): a unit named by its whole name of ≥ `UNIT_NAME_MIN` letters in a fact's text, a
 * one-word name inflected too („Agglutinine werden nicht durch Kontakt mit Bakterien induziert …“ names the unit
 * „Agglutinine“) brings its first
 * fact whose SUBJECT is that name and whose TYPE is a definition or whose RELATION states what it is („Agglutinine =
 * Antikörper gegen Agglutinogene (IgM)“). The blind check then sees the term a cue may use for it, as the student did.
 * [P9f review, FID-1] The cap counts units that bring a definition: a named unit without one takes no place (run 4's R2
 * call named four units in lexicon order before the one that defines its cue's term).
 */
export async function definedUnits(reads: ItemReads, userId: string, items: readonly StoredItem[], own: readonly ItemFact[]): Promise<ItemFact[]> {
  const forward = items.filter((i) => asksFacts(i) && i.conceptId);
  if (!forward.length) return [];
  const terms = (await Promise.all([...new Set(forward.map((i) => i.moduleCode))].map((m) => reads.lexicon(userId, m)))).flatMap((l) => l.terms);
  const mine = new Set(forward.map((i) => i.conceptId as string));
  const texts = own.filter((f) => forward.some((i) => i.targets.facts.includes(f.id))).map((f) => f.text);
  return (await unitDefinitions(reads, userId, terms, texts, mine)).slice(0, DEFINED_UNITS);
}

/** Does a text name the unit `label` — its whole name, a one-word name inflected too („Ausreißern“ names „Ausreißer“)? */
export function namesUnit(text: string, label: string): boolean {
  const x = normalizeDe(text), n = stripLeading(normalizeDe(label));
  return hasPhrase(x, n) || (!n.includes(" ") && tokensOf(x).some((t) => inflected(n, t)));
}

/**
 * The definition of each unit of `terms` these texts name (`namesUnit`, a name of ≥ `UNIT_NAME_MIN` letters), the
 * units in `mine` aside, in lexicon order and uncapped: the unit's first teachable fact whose SUBJECT is its name and
 * whose TYPE is a definition or whose RELATION states what it is. `definedUnits` shows ≤ `DEFINED_UNITS` of them in a
 * CONTEXT; [P9g, Could 1] the item check reducer reads those a solve call's facts name, for code only
 * (`team-item-solve.ts › sameAnswerInside`: a sibling naming a finer unit).
 */
export async function unitDefinitions(reads: ItemReads, userId: string, terms: readonly LexiconTerm[], texts: readonly string[], mine: ReadonlySet<string>): Promise<ItemFact[]> {
  const named = [...new Set(terms.filter((t) => t.ownerKind === "concept" && !mine.has(t.ownerId) && compactName(t.label).length >= UNIT_NAME_MIN
    && texts.some((x) => namesUnit(x, t.label))).map((t) => t.ownerId))];
  if (!named.length) return [];
  const pool = await reads.conceptFacts(userId, named);
  const unitNames = new Map(terms.filter((t) => t.ownerKind === "concept").map((t) => [t.ownerId, t.label]));
  const defines = (f: ItemFact) => { const n = unitNames.get(f.conceptId) ?? ""; return (compactName(f.subject) === compactName(n) || sameTermStem(f.subject, n))
    && (f.type === "definition" || DEFINING.test(normalizeDe(f.relation).trim())); };
  return named.flatMap((id) => pool.find((f) => f.conceptId === id && f.teachable && defines(f)) ?? []);
}

// §3 [P9h4] slide sections

/** [P9h4, SYS-3] A fact as `factSectionOf` reads it: `section`, the slide section the item reads attach
 *  (`concept-page-sections.ts › sectionOf` over its page, in `team-items-reads.ts › factsWhere`; absent where a reads attaches
 *  none), and its page number. */
export interface SectionFact { section?: string | null; page?: number }

/**
 * [P9h4, SYS-3] The slide section heading a fact sits under, as `contextFacts` prints it (`sectionLine`): the heading over its
 * anchor, or its page's title where none stands over it (`concept-page-sections.ts › sectionOf`, attached by the item reads);
 * null when unknown — the anchor is not on its page, the walk could not tell, or a reads attaches none. Pure.
 * `team-item-acceptance.ts › judgeSolve` reads it too: an extra fact a check note cites lies outside the cue's list when both
 * sections are known and differ (a null is never „outside“).
 */
export function factSectionOf(fact: SectionFact | null | undefined): string | null {
  const s = (fact?.section ?? "").replace(/\s+/g, " ").trim();
  return s || null;
}

/**
 * [P9h4, SYS-3] A fact's CONTEXT line (`contextFacts`): `shown` rendered (`renderFact`); a „SUBJECT: VALUE“ fact of no list
 * (`plain`) with its facet word — the lead its anchor opens with („Rhesus-Unverträglichkeit · Folgen: Gehirnschäden“,
 * `anchorLead`), else, when its SUBJECT is no word of its anchor (the slide's topic: run 9's „Anämien“ over p49's „Folge ⏎ -
 * zu geringe …“), a section heading that names what a VALUE is („Anämien · Folge: zu geringe Transportkapazität für
 * Sauerstoff“, `facetHeading`) — never one sharing a word with its SUBJECT (`sharesWord`) or one its line holds already; then
 * the section heading in front („Klinik › Lymphome · Hodgkin Lymphome — B-Zell-Lymphom – CD 30“, „Symptome › B-Symptomatik: …“)
 * when it is no page `title` and the line does not show it yet (a list named by it: „Definition · Anämien — …“). Run 9: R25 and
 * R33 retired ambiguous for p49's „Folge“ line, R30 off the context for p14's „Klinische Relevanz:“, R19 for p57's „Definition
 * („Lymphdrüsenkrebs“)“ — none of them stood in the CONTEXT. [P9h6, run-13 S5 (IT13-2, ACC13-4, K13-4)] A list member (`plain` false) shows
 * the lead its anchor opens with in front of its SUBJECT (`memberLead`; „Möglichkeiten der Ausprägungen von Variablen · Sonderform:
 * dichotom/binär — nur 2 mögliche Ausprägungen …“) under the same filters; a plain fact's line is as before.
 */
export function sectionLine(f: ItemFact & SectionFact, shown: Parameters<typeof renderFact>[0], plain: boolean, title?: string): string {
  const section = factSectionOf(f), bare = renderFact(shown), words = (s: string) => tokensOf(normalizeDe(s)).filter((t) => t.length >= 3);
  const heading = !!section && (!title || normalizeDe(section) !== normalizeDe(title));
  // The SUBJECT is no word of the anchor: the slide gave it elsewhere (its title, a heading), so a heading may name the VALUE.
  const anchorWords = tokensOf(normalizeDe(f.anchor)), elsewhere = !words(f.subject).some((t) => anchorWords.includes(t));
  const word = !plain ? null : anchorLead(f.anchor) ?? (heading && section && elsewhere && facetHeading(section) ? section : null);
  // Never a word the SUBJECT names or the line holds already („Hämatokrit: 43 bis 49 % (Männer)“ under its lead „Männer:“).
  const lineWords = tokensOf(normalizeDe(bare));
  const fresh = (w: string) => !sharesWord(w, f.subject) && !words(w).every((t) => lineWords.includes(t)) && !carries(bare, w);
  const facet = word && fresh(word) ? word : null, lead = plain ? null : memberLead(f);
  const line = facet ? renderFact({ ...shown, facetWord: facet }) : lead && fresh(lead) ? renderFact({ ...shown, subject: `${lead}: ${shown.subject}` }) : bare;
  return heading && section && !carries(line, section) ? `${section} › ${line}` : line;
}

/**
 * [P9h6, run-13 S5 (IT13-2, ACC13-4, K13-4)] The lead a list member's anchor opens with (`concept-page-sections.ts › anchorLead`) when the
 * anchor goes on with the member's SUBJECT after „lead:“ (normalised), else null — `sectionLine` prints it unless it is the member's own
 * label (`sharesWord`) or the line holds it already. p26 prints „- Sonderform: dichotom/binär: nur 2 mögliche Ausprägungen“ as a sub-bullet
 * of „kategorial“; the list holds dichotom/binär as a fourth member, and its CONTEXT line „… · dichotom/binär — nur 2 …“ lost „Sonderform“:
 * run 13's R2 („Dichotome bzw. binäre Variablen – was zeichnet diese Sonderform aus?“) retired OFF_CONTEXT on the slide's own word.
 */
function memberLead(f: Pick<ItemFact, "anchor" | "subject">): string | null {
  const lead = anchorLead(f.anchor), subject = normalizeDe(f.subject);
  const rest = lead ? normalizeDe(f.anchor) : "", head = lead ? normalizeDe(lead) : "";
  if (!lead || !subject || !rest.startsWith(head)) return null;
  const after = rest.slice(head.length).replace(/^\s*:\s*/, "");
  return after.startsWith(subject) && !/[\p{L}\d]/u.test(after[subject.length] ?? "") ? lead : null;
}
/** [P9h6 review GEN-2] Is a list member printed under a lead that is not its own label (`memberLead`, `sharesWord`: p26's „Sonderform:
 *  dichotom/binär“)? `src/lib/team/team-item-set-draft.ts › listParts` marks its secret member `nested`: a bracket may name it beside its
 *  parent (`concept-set-lines.ts › bracketPair`). */
export const nestedMember = (f: Pick<ItemFact, "anchor" | "subject">): boolean => { const lead = memberLead(f); return !!lead && !sharesWord(lead, f.subject); };
