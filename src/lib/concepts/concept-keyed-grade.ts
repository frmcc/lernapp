/**
 * Keyed code grading of the Konzept-Lernen team engine (book §5.3.6): what code grades without a
 * model once the matcher (`concept-match.ts › gradeTerm`) reads a term — a list against its
 * members (`gradeSet`), a single choice (`gradeChoice`), a statement's true/false verdict
 * (`gradeVerdict`), a number field (`gradeNumber`) — and whether „Ich meinte das“ may be offered
 * (`overrideAllowed`, O18).
 * [owner, 2026-10-23] For a typed answer in a Runde these are the AI's hints: the micro-grader's VERDICT decides
 * (`concept-attempt-grade.ts › gradeAnswer`); a tap (a single choice, a statement without a reason) stays code's.
 *
 * Every grade here is code's (charter D): no model sees a key or moves one; what a tapped override does next (a weak
 * memory event, the equivalence check, never a climb) is the attempt writer's (P8). A list's lines, asides and [P9h3] heads:
 * `concept-set-lines.ts`; a numbered frame's names and tags: `concept-numbered-frame.ts`. Pure; server-side only.
 */
import type { ItemFamily, OverrideRefusal } from "@/lib/concepts/concept-item-contract";
import type { AcceptForm, ItemSecret, LexiconTerm, MutationKind, NumberKey, SetMatch, TermKey, TermMatch } from "@/lib/concepts/concept-item-types";
import { gradeTerm, termKeyOf, type MatchContext } from "@/lib/concepts/concept-match";
import { letterFrameForms } from "@/lib/concepts/concept-match-frames";
import { setHitsNeeded } from "@/lib/concepts/concept-memory";
import { editDistance, normalizeDe, numbersOf, phoneticFold, skeletonOf, tokensOf } from "@/lib/concepts/concept-normalize";
import { memberNumbers, numberedFrame, numbersOnly, shortNamesOf, tagKey, withNumberLists } from "@/lib/concepts/concept-numbered-frame";
import { formsOf, listSlips, withinSlip } from "@/lib/concepts/concept-override-slip";
import { JOINERS, SEPARATOR, TRAILING_PARENS, arrowPieces, asidesOf, bracketPair, cueHeadOf, ellipsisTail, splitSetAnswer, tailHeads } from "@/lib/concepts/concept-set-lines";
import { scoreSet } from "@/lib/concepts/concept-set-score";

type SetSecret = Extract<ItemSecret, { family: "set_recall" }>;
/** A list member; [P9h2] `frame`: the numbered SUBJECT of a member its VALUE names (`concept-item-terms.ts › MemberName`). */
type SetMember = SetSecret["members"][number];
type ChoiceSecret = Extract<ItemSecret, { family: "single_choice" }>;
type StatementSecret = Extract<ItemSecret, { family: "statement" }>;
type Language = "german" | "english";

/* ── lists ─────────────────────────────────────────────────────────────────────────────── */

/** One line of a list answer: the member it hit (index into the secret's members), a repeat of
 *  a member already hit, a term of the module that does not belong („gehört nicht dazu“), and
 *  the matcher's verdict (for a line that hit nothing: against the nearest member). */
export interface SetLine { text: string; member: number | null; duplicate: boolean; intrusion: boolean; match: TermMatch }
/** `SetMatch`, its lines, per member its place in the longest ordered run (null: no hit, or unordered); [P9h6] `labelled`. [owner,
 *  2026-10-23] A graded Runde answer's stored one carries the AI's verdict and member hits (`src/lib/team/team-grade-reducers.ts`' micro
 *  grader); the near and loose lines of P9h5 and 2026-10-19 left with the whole-list micro entry (rows stored before keep them, unread). */
export interface SetGrade extends SetMatch { lines: SetLine[]; inOrder: (boolean | null)[]; labelled?: number[] }

/** A lexicon term farther than this from a line is never checked as its intrusion. */
const INTRUSION_NEAR = 4;

const memberOwner = (m: SetMember, i: number) => m.factId ?? `set-member:${i}`;

/** A member as a key: its label, ACCEPT forms, `numberedForms` and KEY_ALT (P8b review CR-2, under the reverse key's rules). */
function memberKey(m: SetMember, i: number, short: readonly string[] = []): TermKey {
  const accept: AcceptForm[] = [...(m.accept.length ? m.accept : [{ form: m.label, origin: "key" as const }]), ...short.map((form) => ({ form, origin: "page" as const }))];
  return { label: m.label, ownerId: memberOwner(m, i), slotType: "term", accept, pending: [], ...(m.keyAlt ? { keyAlt: m.keyAlt } : {}) };
}

function memberTerm(m: SetMember, i: number, short: readonly string[] = []): LexiconTerm {
  return { id: `set-member:${i}`, ownerKind: "set_member", ownerId: memberOwner(m, i), label: m.label, forms: [...m.accept.map((a) => a.form), ...short, ...(m.keyAlt ? [m.keyAlt] : [])], slotType: "term" };
}

/** Each label's short names (P9f, run 4 R31: „Typ I“ and „Typ 1“ for „Typ-I-Quadratsumme“): only where every label is
 *  one numbered frame (`concept-numbered-frame.ts › numberedFrame`), the head with its number in both spellings; else none.
 *  [P9h3, R3] A list's members (`gradeSet`) and a reverse key with a peer of its frame in the module
 *  (`concept-item-keys.ts › frameShortNames`: run 8's L5 „Typ-I-Allergie“ beside „Typ-II-Allergie“) — the matcher reads a
 *  member by it (`concept-match-frames.ts › framesKey`). [P9h4, SYS-4] Else a letter frame's (`concept-match-frames.ts ›
 *  letterFrameForms`): run 9's p20 groups „Blutgruppe A“ … „Blutgruppe 0“ by their labels „A“ … „0“. */
export function numberedForms(labels: readonly string[]): string[][] {
  const frame = numberedFrame(labels);
  return frame ? frame.map(shortNamesOf) : letterFrameForms(labels);
}

const foldOf = (s: string) => phoneticFold(skeletonOf(normalizeDe(s)));

/** The phonetic distance of a line to the nearest of these forms, stopping past `cap`. */
function distance(text: string, forms: readonly string[], cap = Infinity): number {
  const t = foldOf(text);
  return Math.min(...forms.map((f) => editDistance(t, foldOf(f), cap)));
}

/**
 * Grades a list (book §5.3.6): each line is matched with `gradeTerm` against every member, with
 * the module lexicon and the other members as closer terms (a line nearer another term of the
 * module is never a member's typo, P7 review SPEC-02), and hits the correct one with the fewest
 * edits (P9f: a member's name may carry a trailing parenthetical, a numbered frame's short name
 * counts, `numberedForms`); a member counts once; a line that is another term of the module
 * lexicon is an intrusion; the order of an ordered set is the longest increasing run of the
 * members' positions. Correct = `concept-memory.ts › setHitsNeeded` members [P9c: the set is one
 * memory row — every member of an ordered set or of one below `memory.setMissAllowedFrom`, one miss
 * allowed from that many unordered members on; `o.strict`, the blind solver's check of a draft,
 * every member], no intrusion, in order when ordered; partial = at least half the members (a miss
 * for the memory dial); else wrong. `hits` names the members he missed, correct or not. A line that hit nothing
 * carries its verdict against the nearest member (its refusal decides „Ich meinte das“).
 * [P9h2, K5] A numbered frame's members named by their VALUEs (`concept-item-terms.ts › memberNamesOf`) count by those
 * names, with or without their numbers: a member's `frame` gives its number tags (`concept-numbered-frame.ts › memberNumbers`), never a hit — run 7's
 * „Typ I…IV“ alone passed L30 —, never an intrusion, and blocking a line that pairs a name with another member's number;
 * a name beside an aside counts (`asidesOf`: the solver's „Typ-I-Allergie (Sofort-Typ/…)“, „Typ I: Sofort-Typ“).
 * [P9h3, R3] Members whose names share a last word the cue names count by their heads too
 * (`concept-set-lines.ts › tailHeads`: run 8's L28). [P9h5, SYS10-3] A run of as many comma pieces as a member's comma-bearing label
 * that grades as that member stays one line (`splitSetAnswer`'s `whole`): run 10's box „Wundern, Raten, Fragen“ was three misses.
 * [P9h5, X2] A head his cue names comes off the members and off a line read for a member without it (`concept-set-lines.ts ›
 * cueHeadOf`), arrow-joined members split (`› arrowPieces`); [SYS10-8] a lexicon term of a secret member's own list (`LexiconTerm.setId`)
 * is neither hit nor intrusion (a member outside a limited run, an unmerged alternative); `ctx.ownUnit` is never read here.
 * [P9h5 review, FID-4] The score is `concept-set-score.ts › scoreSet` (the blind check's `o.strict`: every member).
 * [P9h6] Run 12's S2: a line only numbering members marks them `labelled` (`concept-numbered-frame.ts › numbersOnly`, `concept-set-score.ts ›
 * scoreSet`); run 13's S5: `concept-set-lines.ts › bracketPair`.
 */
export function gradeSet(answer: string | readonly string[], secret: Pick<SetSecret, "ordered"> & { members: readonly SetMember[] }, ctx: MatchContext = {}, o: { strict?: boolean } = {}): SetGrade {
  const members = secret.members, labels = members.map((m) => m.label), forms = members.map((m) => m.accept.map((a) => a.form));
  const heads = tailHeads(labels, ctx.cue, forms), cueHead = cueHeadOf(labels, ctx.cue, forms);
  const short = numberedForms(labels).map((s, i) => [...s, ...heads[i]]), { tags, frames } = memberNumbers(members);
  const siblings = members.map((m, i) => memberTerm(m, i, short[i]));
  const owners = new Set(members.map(memberOwner)), all = !ctx.lexicon ? [] : "terms" in ctx.lexicon ? ctx.lexicon.terms : ctx.lexicon;
  const lexicon = all.filter((t) => !owners.has(t.ownerId)), ownSets = new Set(all.flatMap((t) => (owners.has(t.ownerId) && t.setId ? [t.setId] : [])));
  const others = (i: number) => siblings.filter((_, j) => j !== i);
  const against = (text: string) => members.map((m, i) => {
    const k = memberKey(m, i, short[i]), c = { lexicon, cue: ctx.cue, siblings: others(i) }, g = gradeTerm(text, k, c);
    return g.verdict === "correct" || !cueHead?.lacks[i] ? g : cueHead.strip(text).map((x) => gradeTerm(x, k, c)).find((x) => x.verdict === "correct") ?? g;
  });
  /** The correct member with the fewest edits among those `open` allows. */
  const best = (ms: TermMatch[], open: (i: number) => boolean) => ms.reduce<number | null>(
    (b, m, i) => (m.verdict === "correct" && open(i) && (b === null || (m.edits ?? 0) < (ms[b].edits ?? 0)) ? i : b), null);
  const any = () => true;
  /** [P9h2] The member a text is only the number of („Typ I“, „Typ-I-Allergie“), or null. */
  const tagOf = (text: string): number | null => { const k = tagKey(text), i = k ? tags.findIndex((t) => t.includes(k)) : -1; return i < 0 ? null : i; };
  /** Does an aside name a member other than `hit`, by its name or [P9h2] its number — `pieces`: in any piece („B und C“)? */
  const namesOther = (aside: string, hit: number, pieces: boolean) => (pieces ? aside.split(/[()]/).flatMap((x) => x.split(JOINERS)).flatMap((x) => x.split(SEPARATOR)) : [aside])
    .map((x) => x.trim()).filter(Boolean).some((x) => { const t = tagOf(x); return (t !== null && t !== hit) || best(against(x), (i) => i !== hit) !== null; });
  /** A line's matches: as written; else a name beside its aside (`asidesOf`) that hits a member while the aside names no other. */
  const matchesOf = (text: string, depth = 2): TermMatch[] => {
    const ms = against(text);
    if (best(ms, any) !== null || !depth) return ms;
    for (const [name, aside, pieces] of asidesOf(text, tagOf)) {
      const nm = matchesOf(name, depth - 1), hit = best(nm, any);
      if (hit !== null && !namesOther(aside, hit, pieces)) return nm;
    }
    return ms;
  };
  const pieces = (t: string) => t.split(/[,;]/).filter((x) => x.trim()).length;   // a run as long as a comma label, never one more piece
  const commas = members.flatMap((m, i) => { const n = [m.label, ...m.accept.map((a) => a.form)].filter((f) => /[,;]/.test(f)).map(pieces); return n.length ? [{ i, n }] : []; });
  const whole = withNumberLists(frames, tags, commas.length ? (t: string) => commas.some(({ i, n }) => n.includes(pieces(t)) && gradeTerm(t, memberKey(members[i], i, short[i]), { cue: ctx.cue, siblings: others(i) }).verdict === "correct") : undefined);
  const texts = splitSetAnswer(answer, whole, ellipsisTail(labels, ctx.cue)).flatMap((piece) => {
    const arrows = arrowPieces(piece, (x) => best(matchesOf(x), any), labels);
    if (arrows) return arrows;
    const pair = secret.ordered ? null : bracketPair(piece, (x) => best(matchesOf(x), any), (x, i) => best(against(x), (k) => k !== i), (i) => !!members[i].nested);
    if (pair) return pair;
    if (best(matchesOf(piece), any) !== null) return [piece];
    const parts = piece.split(JOINERS).map((s) => s.trim()).filter(Boolean);
    return parts.length >= 2 && parts.some((p) => best(matchesOf(p), any) !== null) ? parts : [piece];
  });

  const hitLine = new Array<number | null>(members.length).fill(null), labelled = new Set<number>();
  const lines: SetLine[] = texts.map((text, n) => {
    const ms = matchesOf(text);
    const hit = best(ms, (i) => hitLine[i] === null);
    if (hit !== null) {
      hitLine[hit] = n;
      return { text, member: hit, duplicate: false, intrusion: false, match: ms[hit] };
    }
    const again = best(ms, any);
    if (again !== null) return { text, member: null, duplicate: true, intrusion: false, match: ms[again] };
    const numbered = numbersOnly(text, tags, frames) ?? [], [t] = numbered;   // [P9h2] a number alone, [P9h6] a range: labelled
    numbered.forEach((k) => labelled.add(k));
    if (t !== undefined) {
      return { text, member: null, duplicate: false, intrusion: false, match: gradeTerm(text, memberKey(members[t], t, short[t]), { cue: ctx.cue, siblings: others(t) }) };
    }
    const names = [text, ...(TRAILING_PARENS.exec(text)?.slice(1, 2) ?? [])];   // „Likert-Skala (ordinal)“ intrudes as „Likert-Skala“
    const intruder = lexicon.find((t) => !(t.setId && ownSets.has(t.setId)) && tagOf(t.label) === null   // [P9h6] a member's frame never intrudes
      && names.some((x) => distance(x, [t.label, ...t.forms], INTRUSION_NEAR) <= INTRUSION_NEAR && gradeTerm(x, termKeyOf(t)).verdict === "correct"));
    if (intruder) {
      return { text, member: null, duplicate: false, intrusion: true,
        match: { verdict: "wrong", matchedForm: null, edits: null, refusal: "closer_term", closer: { termId: intruder.id, label: intruder.label } } };
    }
    const near = members.map((m, j) => distance(text, [m.label, ...m.accept.map((a) => a.form), ...short[j], ...(m.keyAlt ? [m.keyAlt] : [])]));
    const i = near.indexOf(Math.min(...near));
    const match: TermMatch = i < 0 ? { verdict: "wrong", matchedForm: null, edits: null, refusal: "no_match", closer: null }
      : gradeTerm(text, memberKey(members[i], i, short[i]), { lexicon, cue: ctx.cue, siblings: others(i) });
    return { text, member: null, duplicate: false, intrusion: false, match };
  });

  const lab = [...labelled].sort((a, b) => a - b);
  const score = scoreSet(lines, members.map((m) => m.position), secret.ordered, o.strict ? members.length : setHitsNeeded(members.length, secret.ordered), lab);
  return { ...score, lines, ...(lab.length ? { labelled: lab } : {}) };
}

/* ── single choice, statements, numbers ────────────────────────────────────────────────── */

/** A single-choice answer: the option chosen (index into the secret's options, null for „Weiß
 *  ich nicht“), the key option, and for a chosen distractor its mutation and WHY_WRONG line. */
export interface ChoiceMatch { verdict: "correct" | "wrong"; chosen: number | null; keyIndex: number; mutation: MutationKind | null; whyWrong: string | null }

/** Grades a single choice (option id = key). The secret has exactly one key option (the
 *  authoring checks guarantee it; anything else is a bug and throws). An unknown option counts as
 *  none chosen. Letters are the serving code's: it maps his letter to the option index. [owner, 2026-11-24] A ticked
 *  case (`case_choice`) is graded the same way: its options are concepts, with no mutation and no WHY_WRONG line. */
export function gradeChoice(chosen: number | null, secret: { options: readonly (Pick<ChoiceSecret["options"][number], "correct"> & Partial<Pick<ChoiceSecret["options"][number], "mutation" | "whyWrong">>)[] }): ChoiceMatch {
  const keys = secret.options.flatMap((o, i) => (o.correct ? [i] : []));
  if (keys.length !== 1) throw new Error(`single_choice secret with ${keys.length} key options`);
  const pick = chosen !== null && Number.isInteger(chosen) && chosen >= 0 && chosen < secret.options.length ? chosen : null;
  const option = pick === null ? null : secret.options[pick];
  const distractor = option && !option.correct ? option : null;
  return { verdict: pick === keys[0] ? "correct" : "wrong", chosen: pick, keyIndex: keys[0], mutation: distractor?.mutation ?? null, whyWrong: distractor?.whyWrong ?? null };
}

/** A statement's verdict part: his „Stimmt“/„Stimmt nicht“ against the secret's; the correction
 *  (the true fact, code-rendered) comes along when he was wrong or the statement is false. */
export interface StatementMatch { verdict: "correct" | "wrong"; truth: boolean; chosen: boolean | null; mutation: MutationKind | null; correction: { text: string; factIds: string[] } | null }

/** Grades a statement's verdict (choice = secret verdict): final for a tap alone; [owner, 2026-10-23] with a typed reason the
 *  micro-grader judges tap and reason together (type `reason`) and this is its hint. No verdict chosen counts as wrong. */
export function gradeVerdict(chosen: boolean | null, secret: Pick<StatementSecret, "verdict" | "mutation" | "correction">): StatementMatch {
  const truth = secret.verdict === "true";
  const right = chosen === truth;
  return { verdict: right ? "correct" : "wrong", truth, chosen, mutation: secret.mutation, correction: !right || !truth ? secret.correction : null };
}

/** A statistic's name, „=“ or a comparison sign, and the number it assigns („t = 2.35“; never an
 *  arrow's sign). Normalised text. */
const ASSIGNMENT = /(?:([a-z][a-z0-9]*)\s*)?(?:<=|>=|!=|=(?!>)|<(?!-+(?![\d.]))|(?<![-=<])>)\s*(-?\d+(?:\.\d+)?)/g;
/** Degrees of freedom after a statistic („t(28)“, „F(2, 57)“): never the value asked. */
const DF_PARENS = /\(\s*\d+(?:\s*[,;]\s*\d+)?\s*\)/g;
/** A significance statement beside the value („p < .05“, „α = .05“). */
const SIGNIFICANCE = /(?<![a-z0-9])(?:p|alpha)\s*(?:<=|>=|!=|=|<|>)\s*-?\d+(?:\.\d+)?/g;
const labelToken = (label: string | null | undefined) => normalizeDe(label ?? "").replace(/[^a-z0-9]/g, "");

/** The values of one text: assigned to the label, else outside every assignment, else assigned. */
function stated(text: string, label: string): number[] {
  const all = [...text.matchAll(ASSIGNMENT)];
  const own = label ? all.filter((m) => m[1] === label) : [];
  const outside = numbersOf(text.replace(ASSIGNMENT, " "));
  const values = own.length ? own.map((m) => m[2]) : outside.length ? outside : all.map((m) => m[2]);
  return [...new Set(values.map(Number))];
}

/**
 * The values an answer states for a number field (P7 review RULES-02): degrees of freedom out;
 * a significance statement („p < .05“) out unless the field asks for p or α, or it is all he
 * wrote; then the values assigned to the field's `label` („t(28) = 2,35, p < .05“ → 2.35), else
 * every assigned value when nothing stands outside an assignment, else the numbers outside them
 * („30 % (n = 120)“ → 30). Distinct values in text order. Raw text in.
 */
export function readNumbers(answer: string, label?: string | null): number[] {
  const n = normalizeDe(answer ?? "").replace(DF_PARENS, " ");
  const lab = labelToken(label);
  const plain = lab === "p" || lab === "alpha" ? n : n.replace(SIGNIFICANCE, " ");
  const values = stated(plain, lab);
  return values.length ? values : stated(n, lab);
}

/** The number an answer states (`readNumbers`: the first), or null without one. Raw text in. */
export function readNumber(answer: string, label?: string | null): number | null {
  return readNumbers(answer, label)[0] ?? null;
}

/**
 * Does `given` state the key's number? Equal at the key's printed precision — an answer with more
 * decimals is rounded half away from zero first (2,349 states 2,35; 2,3 does not) — or, for a
 * `last_digit` key (procedure fields only), within one unit of its last decimal.
 */
export function numberFits(given: number, key: Pick<NumberKey, "value" | "decimals" | "tolerance">): boolean {
  const scale = 10 ** Math.max(0, Math.round(key.decimals));
  const units = (x: number) => Math.sign(x) * Math.round(Number((Math.abs(x) * scale).toFixed(6)));
  const d = Math.abs(units(given) - units(key.value));
  return key.tolerance === "last_digit" ? d <= 1 : d === 0;
}

/** A number field: whether it states the key, the number read (null: none; the first of several),
 *  the key as he reads it, and why not („missing“, „several“ values stated, „value“, „unit“). */
export interface NumberMatch { ok: boolean; given: number | null; expected: string; reason: "missing" | "several" | "value" | "unit" | null }

/** The key's number as printed for him: its decimals, a decimal comma in German, its unit. */
export function formatNumberKey(key: Pick<NumberKey, "value" | "decimals" | "unit">, language: Language = "german"): string {
  const fixed = key.value.toFixed(Math.max(0, Math.round(key.decimals)));
  const num = language === "german" ? fixed.replace(".", ",") : fixed;
  return key.unit ? `${num} ${key.unit}` : num;
}

/**
 * Grades a number field against its NumberKey (book §5.3.6; the procedure sheet's fields, P14):
 * the ONE value he states for the field (`readNumbers` by the key's label: „t(28) = 2,35, p < .05“
 * states 2,35; „2,35 oder 2,4“ states two and never counts, like `gradeTerm`'s number refusal) must
 * fit the key (`numberFits`: its printed precision, `last_digit` ±1 of the last decimal). The unit
 * is optional unless `unitRequired`.
 */
export function gradeNumber(answer: string, key: NumberKey, opts: { unitRequired?: boolean; language?: Language } = {}): NumberMatch {
  const expected = formatNumberKey(key, opts.language);
  const values = readNumbers(answer, key.label);
  const given = values[0] ?? null;
  if (given === null) return { ok: false, given, expected, reason: "missing" };
  if (values.length > 1) return { ok: false, given, expected, reason: "several" };
  if (!numberFits(given, key)) return { ok: false, given, expected, reason: "value" };
  if (opts.unitRequired && key.unit) {
    const have = new Set(tokensOf(normalizeDe(answer)));
    if (!tokensOf(normalizeDe(key.unit)).every((t) => have.has(t))) return { ok: false, given, expected, reason: "unit" };
  }
  return { ok: true, given, expected, reason: null };
}

/* ── „Ich meinte das“ ──────────────────────────────────────────────────────────────────── */

/** Whether the override is offered, why it is not (null: nothing to say — the answer counted, or a
 *  partial attribution that no tap could fix), and the term his answer (or the refused list line) is
 *  nearer to (diagnostic: [owner, 2026-10-23] the Runde reads only `allowed`, D6 shows no refusal text). */
export interface OverrideDecision { allowed: boolean; refusal: OverrideRefusal | null; closer: string | null }

const HARD_REFUSALS: ReadonlySet<string> = new Set<OverrideRefusal>(["minimal_pair", "closer_term", "hedge", "number"]);

/** His answer as typed, the item's secret and its cue: what `overrideAllowed` measures a `no_match` against. */
export interface OverrideSlip { answer: string | null; secret: ItemSecret | null; cue?: string | null }

/** A list's slips (`concept-override-slip.ts › listSlips`) over its members' forms as `gradeSet` reads them. */
function listOk(match: SetGrade, open: readonly SetLine[], slip: OverrideSlip): boolean {
  const s = slip.secret;
  if (s?.family !== "set_recall") return false;
  const labels = s.members.map((m) => m.label), heads = tailHeads(labels, slip.cue, s.members.map((m) => m.accept.map((a) => a.form)));
  const short = numberedForms(labels).map((x, i) => [...x, ...heads[i]]);
  return listSlips(match.hits, match.lines, open, s.members.map((m, j) => formsOf(m, short[j])), setHitsNeeded(s.members.length, s.ordered));
}

/**
 * „Ich meinte das“ (book §5.3.6, O18): offered only on a `wrong`/`partial` reverse cue or list
 * whose miss is `no_match` (for a list: a line that hit nothing and could be a typo of a missing
 * member, no intrusion, no line refused). Refused for a minimal pair, a closer term, a hedge, a
 * number, and „Weiß ich nicht“ or an empty answer (`gave_up`); every other family is `not_keyed`.
 * [owner, 2026-11-01] With `slip` (both callers: `concept-attempt-verdicts.ts › verdictView`, `concept-attempts.ts ›
 * overrideAttempt`) a `no_match` must be a slip of the key (`concept-override-slip.ts`; a list: each such line of a missed
 * member, and enough of them to pass), else `far`: an answer near nothing — „asdf“, „keine Ahnung“, another word — keeps
 * the AI's „falsch“, and Einspruch has it checked.
 */
export function overrideAllowed(match: TermMatch | SetGrade | null, family: ItemFamily, gaveUp: boolean, slip?: OverrideSlip): OverrideDecision {
  const no = (refusal: OverrideRefusal | null, closer: TermMatch["closer"] = null): OverrideDecision => ({ allowed: false, refusal, closer: closer?.label ?? null });
  if (gaveUp) return no("gave_up");
  if (!match || (family !== "reverse_cue" && family !== "set_recall")) return no("not_keyed");
  if (match.verdict === "correct" || match.verdict === "pending") return no(null);
  if ("lines" in match) {
    const intruder = match.lines.find((l) => l.intrusion);
    if (intruder) return no("closer_term", intruder.match.closer);
    const open = match.lines.filter((l) => l.member === null && !l.duplicate);
    const hard = open.find((l) => l.match.refusal !== null && HARD_REFUSALS.has(l.match.refusal));
    if (hard) return no(hard.match.refusal as OverrideRefusal, hard.match.closer);
    if (!open.some((l) => l.match.refusal === "no_match")) return no(null);
    return slip && !listOk(match, open, slip) ? no("far") : { allowed: true, refusal: null, closer: null };
  }
  if (match.refusal === "no_match") {
    const key = slip?.secret?.family === "reverse_cue" ? slip.secret.key : null;
    return slip && !(key && withinSlip(slip.answer ?? "", formsOf(key))) ? no("far") : { allowed: true, refusal: null, closer: null };
  }
  if (match.refusal === "empty") return no("gave_up");
  return no(match.refusal, match.closer);
}
