/**
 * Cross-page number conflicts among an upload's facts (P9d, live-run Should 9 = Could H19): the deck
 * printed Thrombozytose as „< 500.000/μl“ on one slide (a sign error) and „> 450.000/μl“ on another,
 * both were verified, and nothing marked them. Code only — the owner's word-for-word decision leaves no
 * model to judge a slide against a slide: two live facts on different pages of one SUBJECT (`sameSubject`:
 * equal once normalised, or one coordinated part inside the other's with the same head — „Signifikanz“ /
 * „statistische Signifikanz“; never a shared head alone: „kritischer Wert“ is no „großer Wert“), in one
 * RELATION (`relationWords`: a linking verb or a comparison says nothing of its own — „signifikant bei“
 * and „hochsignifikant bei“ are two grades, not one threshold printed twice), under the same condition
 * (QUALIFIER) and with no differing label, whose VALUE is a threshold (a comparison before a number;
 * beside it only a symbol or an approximator — „Kinder unter 5 Jahren“ names a group, not the subject's
 * threshold) and whose thresholds in one unit never agree — the sign differs, the number differs, or
 * both — are one conflict. [P9e, Orchestrator call 7] The p14 side printed its threshold in QUALIFIER
 * („krankhafter Überschuss | -> | Thromboembolien | < 500.000/μl“) and named its subject only in a
 * bracket („(Thrombozytose)“), while p60 said „Thrombozythämie > 450.000/μl“ beside „(Thrombozythämie und
 * reaktive Thrombozytose)“: a QUALIFIER that is nothing but thresholds, beside a SUBJECT naming the
 * condition they bound (`definesCondition`), is that condition's threshold (`thresholdsRead`), and a
 * bracketed name on the slide links two subjects (`termLink`). [P9f, Must 4b] Once the heading walk kept
 * p60's „> 450.000/μl“ under „Abnormer Anstieg der Thrombozytenzahl (Thrombozythämie und reaktive
 * Thrombozytose)“, its SUBJECT was that line without the bracket: a SUBJECT's own brackets and those of
 * its heading line — the page line that prints the SUBJECT and then a bracket — name it too (`namesOf`,
 * `headingTerms`). Both facts become `conflicted`
 * (`FactStatus`, a free string: no migration) with the note `conflict_of:<other id>` (`conflictUpdates`):
 * never taught until he picks at his tap (P13), never overwritten. Its place is beside the settle, after
 * the settle's writes (`src/lib/team/team-knowledge-settle.ts › runSettleStage`), over the upload's facts.
 * [P13] His tap shows the conflicts as groups linked by those notes (`conflictGroups`); the notes it leaves:
 * `CONFLICT_KEPT_NOTE`, `CONFLICT_LOST_NOTE` and, while a kept side has not settled, its instant (`claimedSide`).
 *
 * Pure: no I/O, no prompt text.
 */
import { DIRECTION_DOWN, DIRECTION_UP, FREE_CONNECTIVES } from "@/lib/concepts/concept-lexicon";
import { contentTokens, findEntries, normalizeDe, stripEntries } from "@/lib/concepts/concept-normalize";
import { phraseHead } from "@/lib/concepts/concept-fact-content";

/** A fact as the check reads it (`ConceptFact` columns; `anchor` gives the slide's bracketed names, `termLink`). */
export interface ConflictFact {
  id: string; sourceId?: string | null; page: number; subject: string; relation: string; value: string; qualifier: string; status: string; note?: string | null;
  anchor?: string | null;
}
/** One conflict: the two facts (id order), the subject head they share, what differs and each side's thresholds as read. */
export interface NumberConflict { ids: [string, string]; head: string; differs: "sign" | "value" | "sign_value"; thresholds: [string, string] }
/** The row write a conflict asks for (status and note only, never a date or a tier; the writer CASes on the version). */
export interface ConflictUpdate { factId: string; status: "conflicted"; note: string }

/** Statuses the check reads: a fact still on its way to his card, or already marked (idempotent). */
const CHECKED: ReadonlySet<string> = new Set(["anchored", "verified", "figure_pending", "cap_held", "unverified", "conflicted"]);
/** Statuses whose anchor stands on its page: the slide words `termLink` reads brackets from (a duplicate's too). */
const LOCATED: ReadonlySet<string> = new Set([...CHECKED, "duplicate"]);
/** The note naming the other side of a conflict. */
export const CONFLICT_NOTE_PREFIX = "conflict_of:";
/** Comparison words in `normalizeDe` spelling and the side of the number they bound. */
const BELOW = new Set(["<", "<=", "unter", "weniger als", "kleiner als", "hoechstens", "below", "under", "less than", "at most"]);
const COMPARISONS = String.raw`<=|>=|<|>|unter|ueber|weniger als|mehr als|kleiner als|groesser als|mindestens|hoechstens|below|above|under|over|less than|more than|at least|at most`;
const THRESHOLD_RE = new RegExp(String.raw`(?<![-=<>!\w])(${COMPARISONS})\s*(-?\d+(?:\.\d+)?)\s*([^\s,;()]*)`, "g");
const COMPARISON_RE = new RegExp(String.raw`(?<![-=<>!\w])(?:${COMPARISONS})(?![\w=])`, "g");
/** Words that only place a threshold („liegt unter 5“, „ab 18“, "lies at 5"): no statement of a RELATION's own. */
const PLACING: ReadonlySet<string> = new Set(["bei", "ab", "bis", "liegt", "liegen", "at", "from", "lies", "lie"]);

/** Words a threshold VALUE may carry beside its thresholds: an approximator (a symbol of ≤ 2 letters is free). */
const BESIDE: ReadonlySet<string> = new Set(["ca", "circa", "etwa", "ungefaehr", "rund", "about", "approximately", "und", "and", "bzw", "oder", "or"]);

interface Threshold { below: boolean; n: number; unit: string; text: string }
/** The thresholds a fact states in RELATION and VALUE — a comparison before a number, with the unit token right
 *  after it — or none when its VALUE says more than thresholds („Kinder unter 5 Jahren“). */
function thresholdsOf(relation: string, value: string): Threshold[] {
  const text = normalizeDe(`${relation} ${value}`);
  const found = [...text.matchAll(THRESHOLD_RE)].map((m) => ({ below: BELOW.has(m[1]), n: Number(m[2]), unit: m[3], text: m[0].trim() }));
  const verb = new Set(normalizeDe(relation).split(/\s+/));
  const rest = text.replace(THRESHOLD_RE, " ").split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^\d/.test(w) && !BESIDE.has(w) && !verb.has(w));
  return rest.length ? [] : found;
}

/**
 * Words by which a SUBJECT names a condition beyond a bound (P9e, live-run Should 2 and Orchestrator call 7): a
 * deficiency or an excess, a pathological or conspicuous value, significance, a grade (high, low, large, small,
 * extreme) and every direction word („erhöht“, „vermindert“, "elevated"). Such a subject says its bound in words.
 */
const CONDITION_WORDS: readonly string[] = [
  ...DIRECTION_UP, ...DIRECTION_DOWN,
  "mangel*", "ueberschuss*", "krankhaft*", "patholog*", "abnorm*", "auffaellig*", "hochsignifikan*", "signifikan*", "erniedrig*", "vermehr*",
  "unterdurchschnittlich*", "ueberdurchschnittlich*", "hoch|hohe|hoher|hohes|hohen", "niedrig*", "gross|grosse|grosser|grosses|grossen",
  "klein|kleine|kleines|kleinen", "stark|starke|starker|starkes|starken", "schwach|schwache|schwacher|schwaches|schwachen", "extrem*",
  "deficien*", "excess*", "abnormal*", "elevated", "significan*", "high", "low", "large", "small", "strong", "weak", "extreme*",
];
/** The thresholds of a QUALIFIER that says nothing but thresholds („< 150.000/μl“, „p < 0,05“, „mehr als 30“), else none. */
const qualifierThresholds = (qualifier: string): Threshold[] => (qualifier.trim() && qualifier.trim() !== "-" ? thresholdsOf("", qualifier) : []);
/** Does a SUBJECT name a condition beyond a bound (`CONDITION_WORDS`)? */
const namesCondition = (subject: string): boolean => findEntries(normalizeDe(subject), CONDITION_WORDS).length > 0;
/**
 * A QUALIFIER that only states the bound of the condition its SUBJECT names (P9e): nothing but thresholds, beside
 * a subject that says the bound in words — „krankhafter Mangel an Thrombozyten“ with „< 150.000/μl“, „signifikant“
 * with „p < 0,05“. It restates the subject, it does not narrow where the statement holds: dropped, the claim stays
 * true (`concept-verify-canaries.ts › canaryFrom` makes no `qualifier_drop` of it), and it is the condition's
 * threshold for the conflict check (`thresholdsRead`). „Stichprobe“ with „> 30 Personen“ narrows: no condition.
 */
export function definesCondition(subject: string, qualifier: string): boolean {
  return qualifierThresholds(qualifier).length > 0 && namesCondition(subject);
}
/** What the check reads of a fact's thresholds (P9e): the thresholds its VALUE states (`stated`), else those of a
 *  QUALIFIER that defines its subject's condition (`definesCondition`: no condition of its own then; its RELATION
 *  and VALUE say what follows from the condition). */
function thresholdsRead(f: ConflictFact): { thresholds: Threshold[]; stated: boolean; condition: string } {
  const stated = thresholdsOf(f.relation, f.value);
  const qualifier = normalizeDe(f.qualifier === "-" ? "" : f.qualifier);
  if (stated.length || !definesCondition(f.subject, f.qualifier)) return { thresholds: stated, stated: true, condition: qualifier };
  return { thresholds: qualifierThresholds(f.qualifier), stated: false, condition: "" };
}
/** A SUBJECT's coordinated parts, brackets aside („Thrombozythämie und reaktive Thrombozytose“ → two). */
const subjectParts = (subject: string): string[] =>
  subject.replace(/\([^()]*\)|\[[^[\]]*\]/g, " ").split(/[,;/]|\s(?:und|oder|bzw\.?|sowie|and|or)\s/i).filter((p) => p.trim());
/** The heads of a SUBJECT's coordinated parts, brackets aside („Thrombozythämie und reaktive Thrombozytose“ →
 *  thrombozythaemie, thrombozytose); a head is ≥ 4 letters and no number. */
export function subjectHeads(subject: string): Set<string> {
  return new Set(subjectParts(subject).map(phraseHead).filter((h) => h.length >= 4 && !/\d/.test(h)));
}
const partWords = (part: string): Set<string> => new Set(contentTokens(normalizeDe(part)).filter((w) => !/^\d/.test(w)));
/**
 * The head two SUBJECTs share as ONE subject (review P9D-COR-2), else null: a coordinated part of each with
 * the same head (`subjectHeads`) whose content words are equal, or all inside the other's — a modifier one
 * slide leaves out („Signifikanz“ / „statistische Signifikanz“, „Thrombozytose“ / „reaktive Thrombozytose“).
 * A shared head with other words on both sides names two things („kritischer Wert“ / „großer Wert“,
 * „Stichprobengröße beim t-Test“ / „… beim Chi-Quadrat-Test“).
 */
export function sameSubject(a: string, b: string): string | null {
  for (const pa of subjectParts(a)) {
    const head = phraseHead(pa);
    if (head.length < 4 || /\d/.test(head)) continue;
    const A = partWords(pa);
    for (const pb of subjectParts(b)) {
      if (phraseHead(pb) !== head) continue;
      const B = partWords(pb);
      if ([...A].every((w) => B.has(w)) || [...B].every((w) => A.has(w))) return head;
    }
  }
  return null;
}
/** What a RELATION states of its own, as a sorted key (review P9D-COR-2): its content words without linking verbs
 *  (`FREE_CONNECTIVES`: „ist“, „liegt bei“, „beträgt“, „:“), comparisons („>“, „unter“) and placing words („bei“,
 *  „ab“) — „signifikant bei“ keeps „signifikant“, „Blutungsneigung bei“ keeps „blutungsneigung“, „liegt bei“ keeps nothing. */
export function relationWords(relation: string): string {
  const plain = stripEntries(normalizeDe(relation === "-" ? "" : relation), FREE_CONNECTIVES).replace(COMPARISON_RE, " ");
  return [...new Set(contentTokens(plain).filter((w) => !PLACING.has(w) && !/^\d/.test(w)))].sort().join(" ");
}
/** The terms each bracket of an anchor lists (its coordinated parts' heads), when every part is a short term: ≤ 3
 *  words and no number („(Thrombozytose)“, „(Thrombozythämie und reaktive Thrombozytose)“; never a remark). */
function bracketTerms(anchor: string): string[][] {
  return [...anchor.matchAll(/\(([^()]*)\)/g)].map((m) => subjectParts(m[1]))
    .filter((parts) => parts.length && parts.every((p) => !/\d/.test(p) && p.trim().split(/\s+/).length <= 3))
    .map((parts) => [...new Set(parts.map(phraseHead).filter((h) => h.length >= 4))]).filter((g) => g.length);
}
/** A line read without its closing bracket(s), normalised („Abnormer Anstieg der Thrombozytenzahl (…)“ → its lead). */
const unbracketed = (line: string): string => normalizeDe(line.replace(/(?:\s*\([^()]*\))+\s*:?\s*$/, ""));
/**
 * [P9f, Must 4b] The terms the heading line of a SUBJECT lists in its bracket: a line of the fact's page (`lines`: its
 * text, else the anchors located there) that prints the SUBJECT and then only its closing bracket(s) — „Abnormer
 * Anstieg der Thrombozytenzahl (Thrombozythämie und reaktive Thrombozytose)“ for the SUBJECT „Abnormer Anstieg der
 * Thrombozytenzahl“ → thrombozythaemie, thrombozytose. Another subject's line names nothing of this one.
 */
function headingTerms(subject: string, lines: readonly string[]): string[] {
  const own = normalizeDe(subject);
  return own ? lines.filter((l) => /\)\s*:?\s*$/.test(l) && unbracketed(l) === own).flatMap((l) => bracketTerms(l).flat()) : [];
}
/** The names a fact's subject goes by on its slide: its SUBJECT's heads, a lone bracketed term of its own anchor
 *  („krankhafter Überschuss: < 500.000/μl (Thrombozytose)“ → ueberschuss, thrombozytose) and [P9f] the terms its
 *  SUBJECT's own brackets and its heading line's list (`headingTerms`). */
function namesOf(f: ConflictFact, heads: ReadonlySet<string>, lines: readonly string[]): Set<string> {
  const out = new Set(heads);
  for (const g of bracketTerms(f.anchor ?? "")) if (g.length === 1) out.add(g[0]);
  for (const t of [...bracketTerms(f.subject).flat(), ...headingTerms(f.subject, lines)]) out.add(t);
  return out;
}
/** The brackets of each page that list several terms (`sourceId|page` → term groups), from the anchors that stand there. */
function pageGroups(facts: readonly ConflictFact[]): Map<string, string[][]> {
  const out = new Map<string, string[][]>();
  for (const f of facts) {
    if (!LOCATED.has(f.status) || !f.anchor) continue;
    const key = `${f.sourceId ?? ""}|${f.page}`;
    for (const g of bracketTerms(f.anchor)) if (g.length > 1 && !(out.get(key) ?? []).some((x) => x.join() === g.join())) out.set(key, [...(out.get(key) ?? []), g]);
  }
  return out;
}
/** [P9f] Each page's lines a heading line is read from (`sourceId|page` → lines): its text when `pages` holds it, and
 *  the anchors that stand there (a builder quotes a heading line whole). */
function pageLinesOf(facts: readonly ConflictFact[], pages?: ReadonlyMap<string, { text: string }>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (key: string, lines: readonly string[]) => out.set(key, [...(out.get(key) ?? []), ...lines.map((l) => l.trim()).filter(Boolean)]);
  for (const f of facts) {
    const key = `${f.sourceId ?? ""}|${f.page}`;
    if (!out.has(key)) add(key, (pages?.get(key)?.text ?? "").split("\n"));
    if (LOCATED.has(f.status) && f.anchor) add(key, [f.anchor]);
  }
  return out;
}
/** A fact as `termLink` reads it: its SUBJECT's heads, its names (`namesOf`) and its page's term groups (`pageGroups`). */
type Linkable = { heads: ReadonlySet<string>; names: ReadonlySet<string>; groups: readonly string[][] };
/** Page terms linking two subjects (P9e, Orchestrator call 7), else null: a bracketed name of one side is the
 *  other's SUBJECT head („(Thrombozytopenie)“ ↔ „Thrombozytopenie“), or a bracket on one side's page lists that
 *  side's subject together with a name of the other („(Thrombozythämie und reaktive Thrombozytose)“ beside
 *  „Thrombozythämie“ ↔ „… (Thrombozytose)“). Two lone brackets alike link nothing — „(Tukey)“ after two subjects
 *  names a source, not one subject; nor do two subjects sharing a head with other words on both sides. */
function termLink(a: Linkable, b: Linkable): string | null {
  if ([...a.heads].some((h) => b.heads.has(h))) return null;
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const named = [...x.names].find((n) => y.heads.has(n));
    if (named) return named;
    for (const g of y.groups) if (g.some((t) => y.heads.has(t))) { const t = g.find((n) => x.names.has(n)); if (t) return t; }
  }
  return null;
}
/** What a fact labels in brackets (subject, value, qualifier): two facts with different labels speak of two things. */
const labelsOf = (f: ConflictFact): Set<string> =>
  new Set([...`${f.subject} ${f.value} ${f.qualifier}`.matchAll(/\(([^()]*)\)/g)].map((m) => normalizeDe(m[1])).filter((l) => l && !/^[\d\s.,<>=%-]*$/.test(l)));

/**
 * Every cross-page number conflict among `facts` (each unordered pair once, sorted by ids). A pair needs:
 * different pages (or sources), one subject (`sameSubject`, or [P9e] page terms, `termLink`), equal
 * conditions, no two disjoint label sets, and at least one threshold in a shared unit on each side — with
 * no such pair of thresholds agreeing on sign and number (`<` and `<=` are one side). Two stated thresholds
 * need one relation (`relationWords`); [P9e] a condition's threshold read from QUALIFIER (`thresholdsRead`)
 * meets a stated one only when that RELATION states nothing of its own („Thrombozythämie > 450.000/μl“) and
 * only on the other side of a number (another number alone may be a grade: „hohe Testangst (> 80 Punkte) →
 * Prüfungsvermeidung“ beside „hohe Testangst: > 60 Punkte“), and another condition's threshold only with the
 * same RELATION and VALUE (two consequences are two grades). A fact stating a range („150.000–450.000“)
 * states no threshold. A condition's bound and a stated bound of the other sign that can both hold are one
 * subject's band, flagged only across two names the page terms link (the run's p14/p60 pair, review P9E-COR-7).
 * [P9f, Must 4b] `pages` (`sourceId|page` → the page's text, optional) gives each fact's heading line (`namesOf`);
 * without it the anchors located on the page stand in for its lines.
 */
export function numberConflicts(facts: readonly ConflictFact[], pages?: ReadonlyMap<string, { text: string }>): NumberConflict[] {
  const groups = pageGroups(facts), lines = pageLinesOf(facts, pages);
  const read = facts.filter((f) => CHECKED.has(f.status)).map((f) => {
    const heads = subjectHeads(f.subject), key = `${f.sourceId ?? ""}|${f.page}`;
    return {
      f, heads, names: namesOf(f, heads, lines.get(key) ?? []), groups: groups.get(key) ?? [], ...thresholdsRead(f), labels: labelsOf(f),
      relation: relationWords(f.relation), value: contentTokens(normalizeDe(f.value)).join(" "),
    };
  }).filter((x) => x.heads.size && x.thresholds.length).sort((a, b) => a.f.id.localeCompare(b.f.id));
  const out: NumberConflict[] = [];
  for (let i = 0; i < read.length; i++) {
    for (let j = i + 1; j < read.length; j++) {
      const a = read[i], b = read[j];
      if (a.f.page === b.f.page && (a.f.sourceId ?? "") === (b.f.sourceId ?? "")) continue;
      const same = sameSubject(a.f.subject, b.f.subject), head = same ?? termLink(a, b);
      if (!head || a.condition !== b.condition) continue;
      if (a.stated && b.stated ? a.relation !== b.relation
        : a.stated || b.stated ? (a.stated ? a : b).relation !== ""
        : a.relation !== b.relation || a.value !== b.value) continue;
      if (a.labels.size && b.labels.size && ![...a.labels].some((l) => b.labels.has(l))) continue;
      const pairs = a.thresholds.flatMap((x) => b.thresholds.filter((y) => y.unit === x.unit).map((y) => [x, y] as const));
      if (pairs.some(([x, y]) => x.below === y.below && x.n === y.n)) continue;
      const [x, y] = pairs.find(([p, q]) => a.stated === b.stated || p.below !== q.below) ?? [];
      if (!x || !y) continue;
      // [review P9E-COR-7] One subject's condition bound beside its stated bound of the other sign is a band when both
      // can hold — the lower bound below the upper („kleine Effektstärke: d > 0,2“, „kleine Effektstärke (d < 0,5) → …“).
      const [lower, upper] = x.below ? [y, x] : [x, y];
      if (a.stated !== b.stated && x.below !== y.below && same && lower.n < upper.n) continue;
      const differs = x.below !== y.below ? (x.n !== y.n ? "sign_value" : "sign") : "value";
      out.push({ ids: [a.f.id, b.f.id], head, differs, thresholds: [x.text, y.text] });
    }
  }
  return out;
}

/** A note with `conflict_of:<id>` for each other side it does not name yet (comma-joined, order kept). */
export function withConflictNote(note: string | null | undefined, otherIds: readonly string[]): string {
  const parts = (note ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  for (const id of otherIds) if (!parts.includes(`${CONFLICT_NOTE_PREFIX}${id}`)) parts.push(`${CONFLICT_NOTE_PREFIX}${id}`);
  return parts.join(",");
}
/** The other sides a note names (`conflict_of:<id>` entries). */
export const conflictsNamed = (note: string | null | undefined): string[] =>
  (note ?? "").split(",").map((p) => p.trim()).filter((p) => p.startsWith(CONFLICT_NOTE_PREFIX)).map((p) => p.slice(CONFLICT_NOTE_PREFIX.length));

/** [P13] The notes his conflict tap leaves (`concept-tracking.ts › keepConflictFact`): on the side he keeps, on a side
 *  that lost, and — while a kept side has not settled — the instant he chose it (`conflict_claim:<ms>`). */
export const CONFLICT_KEPT_NOTE = "student: conflict_kept";
export const CONFLICT_LOST_NOTE = "student: conflict_lost";
export const CONFLICT_CLAIM_PREFIX = "conflict_claim:";
const noteParts = (note: string | null | undefined): string[] => (note ?? "").split(",").map((p) => p.trim()).filter(Boolean);

/** [P13 review r2] A side he chose that has not settled yet (a keep in flight, or one cut after its claim): verified with
 *  `CONFLICT_KEPT_NOTE`, still naming its other sides. It stays an open side until it settles (`conflictGroups`), so
 *  his screens keep offering the conflict and his next tap on any side of it decides. */
export function claimedSide(f: { status: string; note?: string | null }): boolean {
  return f.status === "verified" && noteParts(f.note).includes(CONFLICT_KEPT_NOTE) && conflictsNamed(f.note).length > 0;
}

/** When a claimed side was chosen (ms since the epoch); 0 for a claim without its instant (older than any tap). */
export function claimTime(note: string | null | undefined): number {
  const part = noteParts(note).find((p) => p.startsWith(CONFLICT_CLAIM_PREFIX));
  const ms = part === undefined ? 0 : Number(part.slice(CONFLICT_CLAIM_PREFIX.length));
  return Number.isFinite(ms) ? ms : 0;
}

/** The writes the conflicts ask for: each side `conflicted` with every other side in its note; a fact already
 *  conflicted and naming them all is left alone, so a second run writes nothing. */
export function conflictUpdates(facts: readonly ConflictFact[], conflicts: readonly NumberConflict[]): ConflictUpdate[] {
  const others = new Map<string, string[]>();
  for (const c of conflicts) for (const [me, other] of [[c.ids[0], c.ids[1]], [c.ids[1], c.ids[0]]]) others.set(me, [...(others.get(me) ?? []), other]);
  const byId = new Map(facts.map((f) => [f.id, f]));
  const out: ConflictUpdate[] = [];
  for (const [id, ids] of [...others].sort(([a], [b]) => a.localeCompare(b))) {
    const note = byId.get(id)?.note ?? null;
    const named = new Set(conflictsNamed(note));
    if (byId.get(id)?.status === "conflicted" && ids.every((o) => named.has(o))) continue;
    out.push({ factId: id, status: "conflicted", note: withConflictNote(note, ids) });
  }
  return out;
}

/**
 * [P13] The conflicts his tap shows („Welche Angabe gilt?“, the day view and the library): facts linked by a
 * `conflict_of:` entry in either direction (an id not among `facts` is ignored), as connected groups — per group
 * the ids still open, sorted: `conflicted`, or a side he chose that has not settled (`claimedSide`, P13 review r2);
 * a group without one is dropped, a lone open fact is a group of one; groups sorted by their first id. Callers pass
 * his facts of one upload with status conflicted, retired or verified, so a decided side still links the rest (a
 * retired side keeps its `conflict_of:` entries).
 */
export function conflictGroups(facts: readonly { id: string; status: string; note?: string | null }[]): string[][] {
  const given = new Set(facts.map((f) => f.id));
  const links = new Map<string, Set<string>>();
  const link = (a: string, b: string) => links.set(a, (links.get(a) ?? new Set<string>()).add(b));
  for (const f of facts) for (const other of conflictsNamed(f.note)) if (other !== f.id && given.has(other)) { link(f.id, other); link(other, f.id); }
  const open = new Set(facts.filter((f) => f.status === "conflicted" || claimedSide(f)).map((f) => f.id));
  const seen = new Set<string>(), out: string[][] = [];
  for (const start of given) {
    if (seen.has(start)) continue;
    seen.add(start);
    const group: string[] = [], stack = [start];
    while (stack.length) {
      const id = stack.pop() as string;
      if (open.has(id)) group.push(id);
      for (const next of links.get(id) ?? []) if (!seen.has(next)) { seen.add(next); stack.push(next); }
    }
    if (group.length) out.push(group.sort((a, b) => a.localeCompare(b)));
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}
