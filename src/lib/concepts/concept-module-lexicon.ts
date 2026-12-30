/**
 * The module lexicon of the Konzept-Lernen team engine (book §5.5, O17, D12): every name a key of
 * one module can collide with, read from the database — the module's concept names of every rank
 * (both lanes), the key slot of each of its live facts with their ACCEPT and „auch genannt“ forms,
 * the members of its lists, the KEY_ALT of its live reverse cues and list members (P8b: the
 * request-language term is one more form of its fact's term), and the `CONFUSABLE_SEED` groups of
 * its disciplines. The matcher (`concept-match.ts › gradeTerm`, `concept-keyed-grade.ts ›
 * gradeSet`) refuses a closer term, a hedge or another author against it; the authoring check 9
 * (`concept-mutations.ts › screenAcceptForms`) screens ACCEPT forms against it;
 * `StoredLexicon.lectureOf` names the lecture a term comes from („Verwechselt: Das ist … (VL n)“).
 *
 * The pure word lists live in `concept-lexicon.ts`; this file only reads. One lexicon is built
 * per module and request: pass a `lexiconCache()` through a request (or a reducer run) and every
 * later call for the same (user, module) reuses the first read.
 */
import { prisma } from "@/lib/db";
import type { FactType, KeySlot } from "@/lib/concepts/concept-facts";
import type { AcceptForm, LexiconTerm, LexiconUnit, ModuleLexicon, TermKey } from "@/lib/concepts/concept-item-types";
import { memberAcceptOf, memberLabelOf, memberNamesOf } from "@/lib/concepts/concept-item-terms";
import { keyAltsByFact } from "@/lib/concepts/concept-match";
import { moduleCodeFor } from "@/lib/concepts/concept-knowledge-store";
import { CONFUSABLE_SEED, type SeedDiscipline } from "@/lib/concepts/concept-lexicon";
import { normalizeDe, tokensOf } from "@/lib/concepts/concept-normalize";
import { aliasParts, twinUnitsFrom } from "@/lib/concepts/concept-twin-names";

/** A lexicon with the lecture each concept, fact and member term comes from (seeds have none). */
export interface StoredLexicon extends ModuleLexicon { lectureOf: ReadonlyMap<string, string> }
/** One request's lexicons, keyed "<userId>|<moduleCode>". */
export type LexiconCache = Map<string, Promise<StoredLexicon>>;
export const lexiconCache = (): LexiconCache => new Map();

/** A lexicon term has at most this many words: longer key slots are statements, never names a
 *  typed answer could be mistaken for (a reverse cue's key has ≤ 6). */
export const LEXICON_MAX_WORDS = 8;
/** Seed terms shorter than this many letters (the statistics symbols t, F, z, r) stay out: as
 *  closer terms or hedges they would catch every „r = .91“. */
export const SEED_MIN_LETTERS = 4;
/** Fact statuses whose key never stands for a term of the module. */
const DEAD_FACTS = ["dropped", "duplicate", "retired", "conflicted"];
/** Item statuses whose KEY_ALT (a reverse cue's, a list member's) the blind check accepted with its item. */
const ALT_ITEMS = ["live", "holdout"];

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

const clean = (s: string | null | undefined): string => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t === "-" ? "" : t; };

/**
 * The matcher's slot type of a fact's key (TermKey.slotType; a lexicon term of the same type
 * counts for hedges and assignments): a name on the subject side of an attribution → "person", of
 * a structure-function fact → "structure", of any other subject key → "term"; a number fact's
 * value → "number"; any other value → "other".
 */
export function slotTypeOf(f: { type: FactType | string; keySlot: KeySlot | string }): TermKey["slotType"] {
  if (f.keySlot === "subject") return f.type === "attribution" ? "person" : f.type === "structure_function" ? "structure" : "term";
  return f.type === "number" ? "number" : "other";
}

/** The key text of a fact: its subject or its value, by `keySlot`. */
export const keyTextOfFact = (f: { keySlot: string; subject: string; value: string }): string => clean(f.keySlot === "subject" ? f.subject : f.value);

/** A name the lexicon keeps: at least one letter, at most LEXICON_MAX_WORDS words. */
function nameLike(label: string): boolean {
  return /\p{L}/u.test(label) && tokensOf(normalizeDe(label)).length <= LEXICON_MAX_WORDS;
}

/** The seed disciplines a Reader's DISCIPLINE names; every seed list when none is recognised. */
export function seedDisciplinesOf(disciplines: readonly string[]): SeedDiscipline[] {
  const found = new Set<SeedDiscipline>();
  for (const raw of disciplines) {
    const d = raw.toLowerCase();
    if (/psycholog/.test(d)) found.add("psychology");
    if (/statist|method|mathemat/.test(d)) found.add("statistics");
    if (/medi[cz]|clinic|klinik|psychiatr/.test(d)) found.add("medicine");
    if (/biolog|neuro|physiolog/.test(d)) found.add("biology");
  }
  return found.size ? [...found] : (Object.keys(CONFUSABLE_SEED) as SeedDiscipline[]);
}

/** Terms of the seed groups of `disciplines` (disciplines share groups; each group once). */
function seedTerms(disciplines: readonly SeedDiscipline[]): LexiconTerm[] {
  const groups = [...new Set(disciplines.flatMap((d) => CONFUSABLE_SEED[d]))];
  const out: LexiconTerm[] = [];
  const seen = new Set<string>();
  groups.forEach((group, g) => group.forEach((label, i) => {
    const key = normalizeDe(label);
    if (key.replace(/[^a-z]/g, "").length < SEED_MIN_LETTERS || seen.has(key)) return;
    seen.add(key);
    out.push({ id: `seed:${g}:${i}`, ownerKind: "seed", ownerId: `seed:${key}`, label, forms: [], slotType: "term" });
  }));
  return out;
}

/** The (semester, subject) pairs of his ladder rows that have no module code yet but belong to
 *  `moduleCode` (the profile's code, else `moduleCodeOf`), so a legacy name is never missed. */
async function uncodedModules(userId: string, moduleCode: string): Promise<{ semester: number; subjectMain: string }[]> {
  const groups = await prisma.concept.groupBy({ by: ["semester", "subjectMain"], where: { userId, moduleCode: "" } });
  const out: { semester: number; subjectMain: string }[] = [];
  for (const g of groups) if ((await moduleCodeFor(userId, g.semester, g.subjectMain)) === moduleCode) out.push({ semester: g.semester, subjectMain: g.subjectMain });
  return out;
}

async function readLexicon(userId: string, moduleCode: string): Promise<StoredLexicon> {
  const legacy = await uncodedModules(userId, moduleCode);
  const moduleWhere = { OR: [{ moduleCode }, ...legacy.map((m) => ({ moduleCode: "", semester: m.semester, subjectMain: m.subjectMain }))] };
  const [concepts, facts, lectures, reverseItems] = await Promise.all([
    prisma.concept.findMany({ where: { userId, mergedIntoId: null, ...moduleWhere }, select: { id: true, name: true, cardKind: true, lectureId: true }, orderBy: { createdAt: "asc" } }),
    prisma.conceptFact.findMany({
      where: { userId, moduleCode, status: { notIn: DEAD_FACTS }, revTo: null },
      select: { id: true, type: true, keySlot: true, subject: true, value: true, accept: true, alsoCalled: true, setId: true, lectureId: true, conceptId: true, sourceId: true, relation: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.conceptLecture.findMany({ where: { userId, ...moduleWhere }, select: { discipline: true } }),
    prisma.conceptItem.findMany({ where: { userId, moduleCode, family: { in: ["reverse_cue", "set_recall"] }, status: { in: ALT_ITEMS } }, select: { secret: true } }),
  ]);
  const alts = keyAltsByFact(reverseItems.map((i) => i.secret));
  const terms: LexiconTerm[] = [];
  const lectureOf = new Map<string, string>();
  const labels = new Set<string>();
  const add = (t: LexiconTerm, lectureId: string | null) => {
    const forms = [...new Set(t.forms.map(clean).filter((f) => f && f !== t.label && nameLike(f)))];
    terms.push({ ...t, forms });
    labels.add(normalizeDe(t.label));
    if (lectureId) lectureOf.set(t.id, lectureId);
  };
  for (const c of concepts) {
    const label = clean(c.name);
    if (label && nameLike(label)) add({ id: `concept:${c.id}`, ownerKind: "concept", ownerId: c.id, label, forms: [], slotType: c.cardKind === "Structure" ? "structure" : "term" }, c.lectureId);
  }
  for (const f of facts) {
    // A list member by its label (`concept-item-terms.ts › memberLabelOf`, book §7.3 rule 11; P8b):
    // its SUBJECT for an `example` or feature member, none for a claim or a pronoun SUBJECT; its
    // forms are those naming that label (`› memberAcceptOf`: ALSO_CALLED of SUBJECT, never the
    // VALUE; a value key keeps its SUBJECT's forms as aliases, P9b Must 8) and its lists' KEY_ALT.
    const accept = json<AcceptForm[]>(f.accept, []);
    const label = f.setId ? memberLabelOf(f) : keyTextOfFact(f);
    if (!label || !nameLike(label)) continue;
    const forms = f.setId ? memberAcceptOf({ ...f, accept, aliases: f.keySlot === "value" ? json<string[]>(f.alsoCalled, []) : [] }).map((a) => a.form)
      : [...accept.map((a) => a.form), ...(f.keySlot === "subject" ? json<string[]>(f.alsoCalled, []) : [])];
    // [P9h5, X1 / SYS10-8] a member keeps its list: its siblings are its key's code-final closer terms (`concept-match-world.ts ›
    // keyWorld`), never intrusions of a recall of that list (`concept-keyed-grade.ts › gradeSet`)
    add({
      id: `${f.setId ? "member" : "fact"}:${f.id}`, ownerKind: f.setId ? "set_member" : "fact", ownerId: f.id, label,
      forms: [...forms, ...(alts.get(f.id) ?? [])], slotType: f.setId ? "term" : slotTypeOf(f), ...(f.setId ? { setId: f.setId } : {}),
    }, f.lectureId);
  }
  for (const s of seedTerms(seedDisciplinesOf(lectures.map((l) => l.discipline).filter(Boolean)))) if (!labels.has(normalizeDe(s.label))) add(s, null);
  return { moduleCode, terms, lectureOf, units: unitsOf(terms, facts) };
}

/**
 * [P9h6, run 12's S4 (IT12-4, ACC12-3, K12-5)] The module's units as the twin test reads them (`ModuleLexicon.units`): each concept
 * term's owner with its facts' label lists and sources (`concept-twin-names.ts › twinUnitsFrom`, as `team-item-reducers.ts ›
 * reduceCheck` reads them), its fact ids and the members of its value-named numbered frames (`concept-item-terms.ts › memberNamesOf`:
 * the frame, the VALUE's names, `concept-twin-names.ts › aliasParts`). A twin's members are a reverse key's own
 * (`team-item-keys.ts › twinOwners`, `› inheritedFrame`). In memory only: nothing serializes the lexicon. [P9h6 review PIN-lexicon-units]
 * Exported for its pin (tests/test-team-items-p9h6r.ts): without it both twin rules are silent no-ops.
 */
export function unitsOf(terms: readonly LexiconTerm[], facts: readonly { id: string; conceptId: string; sourceId: string | null; setId: string | null; type: string; keySlot: string;
  subject: string; value: string; relation: string }[]): LexiconUnit[] {
  const byUnit = new Map<string, typeof facts[number][]>();
  for (const f of facts) byUnit.set(f.conceptId, [...(byUnit.get(f.conceptId) ?? []), f]);
  return twinUnitsFrom(terms, facts).map((u) => {
    const fs = byUnit.get(u.id) ?? [], sets = new Map<string, typeof fs>();
    for (const f of fs) if (f.setId) sets.set(f.setId, [...(sets.get(f.setId) ?? []), f]);
    const frames = [...sets.values()].flatMap((ms) => memberNamesOf(ms).flatMap((n, i) => (n.frame ? [{ factId: ms[i].id, frame: n.frame, names: aliasParts(n.label) }] : [])));
    return { id: u.id, name: u.name, lists: u.lists, sources: u.sources ?? [], factIds: fs.map((f) => f.id), ...(frames.length ? { frames } : {}) };
  });
}

/**
 * The lexicon of his module `moduleCode` (book §5.5): concept names (every rank, both lanes,
 * merged-away concepts out), fact keys with their ACCEPT and „auch genannt“ forms and the KEY_ALT
 * of their live or holdout reverse cues (dropped, duplicate, retired and conflicted facts and those
 * a later card revision closed out; numbers and statement-long slots are no names), list members
 * (`ownerKind` "set_member", by their label, [P9h5] with their `setId`), and the `CONFUSABLE_SEED` terms of the module's
 * disciplines not already named. Scoped to the user; with `cache`, read once per (user, module).
 */
export function moduleLexicon(userId: string, moduleCode: string, cache?: LexiconCache | null): Promise<StoredLexicon> {
  if (!cache) return readLexicon(userId, moduleCode);
  const key = `${userId}|${moduleCode}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = readLexicon(userId, moduleCode);
    cache.set(key, hit);
    hit.catch(() => cache.delete(key));
  }
  return hit;
}
