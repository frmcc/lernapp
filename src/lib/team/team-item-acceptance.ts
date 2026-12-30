// What the blind item check's results decide, pure (book §5.3.5, K-R8; split from
// `team-item-drafts.ts` along the size cap): the acceptance per check mode (candidates, solve,
// options) and the rejection loop — a form's first rejection brings ONE re-author, a second marks
// it unsuitable; P9d Should 1: once per lecture over its quick author families (`authorFamilyOf`),
// never for a reason no re-author fixes (`redoFixes`), never after the redo round
// (`isRedoFamily`). The reducers (`team-item-reducers.ts`) write what these decide. Suite: teamitemsio.
// SECTIONS (grep "^// §"):
//   §4 Blind check acceptance · §5 The rejection loop
import { DEPTH_OPERATIONS, type Depth } from "@/lib/concepts/concept-item-contract";
import type { LexiconTerm, ModuleLexicon } from "@/lib/concepts/concept-item-types";
import { hypernymOf, sameTermStem } from "@/lib/concepts/concept-item-words";
import { compactForm, normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";
import { carriesValue } from "@/lib/concepts/concept-mutations";
import { gradeTerm, nearMiss } from "@/lib/concepts/concept-match";
import { gradeSet } from "@/lib/concepts/concept-keyed-grade";
import { headTwin, headWordsOf } from "@/lib/concepts/concept-head-names";
import type { NewTask, TaskRecord } from "@/lib/concepts/concept-team-types";
import type { CheckPurpose } from "@/lib/concepts/concept-item-dag";
import { GROUP, taskKey } from "@/lib/concepts/concept-team-dag";
import type { ClosedTaskInput, QuickTaskInput, RedoRequest, StoredItem } from "@/lib/quiz/team-items-reads";
import { solvesNumberKey } from "@/lib/quiz/team-item-numbers";
import type { CheckResult } from "@/lib/quiz/team-items-parse";
import {
  ambiguityOverForms, insideCoreElement, numberingReason, oneFactCue, outsideCoreList, ownPartsOnly, sameAnswerInside, truncatedLineOnly, type SolveFact,
} from "@/lib/team/team-item-solve";
import { oneTaskForm, restatesFact } from "@/lib/team/team-item-same-answer";
import { isNumberedShortForm, numberedShortForms } from "@/lib/team/team-item-short-forms";

// §4 Blind check acceptance

/** One item's check outcome: `ok`; the reason it failed; `lectureOnly` (the world lens doubted the
 *  key); the lexicon term ids a candidates call named (equivalence: what his string denotes). */
export interface CheckVerdict { ok: boolean; reason: string | null; lectureOnly: boolean; fits: string[] }
const verdict = (reasons: readonly string[], o: Partial<CheckVerdict> = {}): CheckVerdict => ({ ok: !reasons.length, reason: reasons.join("; ") || null, lectureOnly: false, fits: [], ...o });

/** The candidate line that carries an item's key (`key:<ownerId>` → `N#` in the call's keyMap). */
export function keyLineOf(keyMap: Readonly<Record<string, string>>, ownerId: string): string | null {
  return keyMap[`key:${ownerId}`] ?? null;
}

/** What a candidates judgement may read beyond the reply (P9b Must 10): the check's purpose — a
 *  hypernym is excused only for a cue's check (`draft`, `key_recheck`, `report`), never for
 *  `equivalence`, where it would let his hypernym join ACCEPT — and the module lexicon (a
 *  hypernym's grade as the student's answer); [P9e Should 1 (a)] `classes`: the lexicon term ids of
 *  the key's own classes (`keyClassTerms`), excused like a hypernym. */
export interface CandidateContext { purpose?: CheckPurpose; lexicon?: ModuleLexicon; classes?: ReadonlySet<string> }

const compactName = (s: string) => compactForm(stripLeading(normalizeDe(s)));
/**
 * The lexicon terms that name a reverse key's own classes (P9e Should 1 (a)): its fact's unit
 * (`conceptId`; the live run's „AIDS-definierende Krankheiten“ for the key „AIDS-definierende
 * Malignome“) and every unit holding a list member named as the key (`unitOfMember` = member fact
 * id → its unit: „4 Arten von Allergien“ for „Typ-I-Allergie“). Such a term fits a cue as the class
 * fits its kind — never an answer to it, never a reason to retire the cue.
 */
export function keyClassTerms(label: string, conceptId: string | null, terms: readonly LexiconTerm[], unitOfMember: ReadonlyMap<string, string>): Set<string> {
  const units = new Set([...(conceptId ? [conceptId] : []), ...keyMemberTerms(label, terms).flatMap((t) => unitOfMember.get(t.ownerId) ?? [])]);
  return new Set(terms.filter((t) => t.ownerKind === "concept" && units.has(t.ownerId)).map((t) => t.id));
}
/** The list members of the lexicon named as a key (its label or a form, the same term in another inflection too). */
export const keyMemberTerms = (label: string, terms: readonly LexiconTerm[]): LexiconTerm[] => terms.filter((t) => t.ownerKind === "set_member"
  && [t.label, ...t.forms].some((x) => !!compactName(x) && (compactName(x) === compactName(label) || sameTermStem(x, label))));

/**
 * candidates (book §5.3.5): accepted only when FITS is exactly the key's line. The reason names
 * the other terms by `labelOf` (lexicon term id → label), so a re-author learns what else fits.
 * P9b Must 10 (3), the EoAI strictness otherwise kept: a line whose label `gradeTerm` takes as the
 * key's own spelling (a plural for its singular) is the key; a hypernym of the key („Test“ for
 * „t-Test“, `hypernymOf`) beside the key retires nothing on a cue's check (`ctx.purpose` given, not
 * `equivalence`) unless `gradeTerm`, with the module lexicon, would accept it for the key — a
 * student who answers it is graded wrong, as he should be. It retires on an equivalence check and
 * when it stands alone (the key not named). Both need `labelOf`. (P9b review: a rule „unless the
 * cue names the key fact's distinguishing side“ never decided anything — a hypernym `gradeTerm`
 * accepts is the key already — and was removed.) P9e Should 1 (a): a term naming the key's own class
 * (`ctx.classes`: its unit, the unit of a list it is a member of) is excused like a hypernym, and so is
 * a form the key holds `pending` (a title of the key's own slide not on record as its synonym, an ALT
 * form off the page: review P9E-COR-2) — never graded right, never a retirement. [P9g, R5, R10] A line labelled as one of the
 * key's numbered short forms (`team-item-short-forms.ts › numberedShortForms`: „Typ I“ beside „Typ-I-…“) is the key's own line. [P9h5,
 * SYS10-1] So is one labelled „X-e H“ for the key „X“, H a head noun of its cue, classes or unit (`concept-head-names.ts › headTwin`): run 10's
 * R7/R8 retired „fits: also Manifeste/Latente Variable“. [P9h6, run 12's S4 (IT12-5, ACC12-4)] So is a line whose own numbered short form
 * is the key, the rule read both ways (`team-item-short-forms.ts › isNumberedShortForm`: „Typ-I-Allergie“ for the key „Typ I“ — run 12's
 * R3 and its redo R26 retired „fits: also Typ-I-Allergie“); „Typ-II-Allergie“ stays a rival. A rival is excused by the grade a student's
 * answer would get (`concept-match.ts › nearMiss` over `gradeTerm`): a rival the grader sends pending retires no cue — „Holm“ beside
 * „Holm-Korrektur“ (a part of the key's name) — unless the grader names a closer term for it: then it is another term of the module
 * that fits the cue, the check's real rival, and retires the cue as before (P9e's strictness; run 11's R21 „fits: also Konversionsmodell“
 * stays retired — the production grade alone would have excused all 11 „fits:“ retirements of runs 7–13, siblings and codes aside).
 */
export function judgeCandidates(r: CheckResult, item: StoredItem, keyMap: Readonly<Record<string, string>>, labelOf: (termId: string) => string | undefined = () => undefined,
  ctx: CandidateContext = {}): CheckVerdict {
  const fits = r.fits.map((n) => keyMap[n]).filter(Boolean);
  const key = item.secret?.family === "reverse_cue" ? item.secret.key : null;
  const own = key ? keyLineOf(keyMap, key.ownerId) : null;
  if (!key || !own) return verdict(["fits: the key is not among the candidates"], { fits });
  const label = (n: string) => (keyMap[n] && labelOf(keyMap[n])) || null;
  const short = new Set(numberedShortForms(key.label).map(compactName));
  const heads = headWordsOf(item.text, ...[...(ctx.classes ?? [])].map(labelOf), ctx.lexicon?.terms.find((t) => t.ownerKind === "concept" && t.ownerId === item.conceptId)?.label);
  const isKey = (n: string) => {
    const l = label(n);
    return n === own || (!!l && (short.has(compactName(l)) || isNumberedShortForm(key.label, l) || headTwin(l, key.label, heads)
      || gradeTerm(l, key, { cue: item.text }).verdict === "correct"));
  };
  const excused = (n: string) => {
    const l = label(n);
    if (!ctx.purpose || ctx.purpose === "equivalence" || !l) return false;
    const raw = gradeTerm(l, key, { lexicon: ctx.lexicon, cue: item.text });   // [P9h6, S4] the production grade, a closer term's never
    const grade = raw.refusal === "closer_term" ? raw.verdict : nearMiss(l, key, raw, item.text).verdict;
    return grade === "pending" || ((hypernymOf(l, key.label) || !!ctx.classes?.has(keyMap[n])) && grade !== "correct");
  };
  const named = r.fits.some(isKey);
  const others = r.fits.filter((n) => !isKey(n) && !(named && excused(n))).map((n) => label(n) ?? n).join(", ");
  if (!named) return verdict([`fits: ${others ? `not the key but ${others}` : "none"}`], { fits });
  return verdict(others ? [`fits: also ${others}`] : [], { fits });
}

/** P9d Must 5: does an AMBIGUOUS note's second answer sit inside the item's single core element? The rule and its evidence:
 *  `team-item-solve.ts › insideCoreElement` (moved there in P9h5 along this file's size cap; [P9h5, X13] `facts`: a set member's
 *  own line, never its „Set · “ head). */
export function ambiguityInside(note: string, item: Pick<StoredItem, "secret">, keyMap: Readonly<Record<string, string>>, facts?: ReadonlyMap<string, SolveFact>): boolean {
  return insideCoreElement(note, item, keyMap, facts);
}

/**
 * solve (book §5.3.5): rejected on any flag (LEAK, COMPOUND, OFF_CONTEXT, AMBIGUOUS — P9d: not an
 * ambiguity inside the single core element, `ambiguityInside`), on an OPERATION outside
 * `DEPTH_OPERATIONS[depth]` (deep items), on a statement VERDICT ≠ its key, and when the answer
 * misses the key: a number key through `gradeTerm`, or its value among a sentence's numbers
 * (`solvesNumberKey`); a list through `gradeSet` with every member (`o.strict` [P9c]: the one miss
 * his answer may leave from 5 unordered members never excuses the solver — a draft whose cue lets
 * it miss one is ambiguous); a forward cue, brief or core recall when the answer neither uses nor
 * carries a core element's fact. [P9f Should 2] Nor when the second answer is the same one (`sameAnswerInside`,
 * a list's `ambiguityOverForms`), nor when the answer uses a fact restating the core one (`restatesFact`: the solver
 * answered „Spät-Typ“ from the list member that prints it beside „Reaktion vom verzögerten Typ“). [P9g, Could 1]
 * `defs`: the definitions of the units the call's facts name (a sibling naming a finer unit is the same answer). [P9h3, R2] A
 * recall of a list its VALUEs name within a numbered frame that retires for its numbering — the AMBIGUOUS note's other answer,
 * or an answer that named no member, names it — says so in rule 4's terms (`team-item-solve.ts › numberingReason`), so its one
 * redo asks the names: run 8's R4 retired without it and its redo L51 asked „nach ihrer Typbezeichnung“. [P9h4] Run 9's patterns
 * (`team-item-solve.ts` §3): a core recall's AMBIGUOUS about facts outside the section it asks (`outsideCoreList`, SYS-3: R25, R33),
 * a COMPOUND whose parts one fact answers (`oneFactCue`: [P9h4 review] the check's USES and cited keys that fact alone) and an
 * OFF_CONTEXT only about a line the slide breaks off (`truncatedLineOnly`, SYS-6: R1, R2, R20, R21, R31). [P9h5, SYS10-12] A list recall or
 * a study brief is one task (`team-item-same-answer.ts › oneTaskForm`; rule 3): never its COMPOUND, nor an AMBIGUOUS between its own parts
 * (`team-item-solve.ts › ownPartsOnly`) — run 10's R16 and R13; [P9h5, X13] a set member's own line for `ambiguityInside`. [P9h5, X1]
 * A reverse key is graded with its item's own unit (`MatchContext.ownUnit`, as `concept-attempt-grade.ts › gradeAnswer`: run 11's L19).
 */
export function judgeSolve(r: CheckResult, item: StoredItem, keyMap: Readonly<Record<string, string>>, facts: ReadonlyMap<string, SolveFact>, lexicon?: ModuleLexicon,
  defs: readonly SolveFact[] = []): CheckVerdict {
  const reasons: string[] = [];
  for (const [name, flag] of [["leak", r.leak], ["compound", r.compound], ["off_context", r.offContext], ["ambiguous", r.ambiguous]] as const) {
    if (name === "ambiguous" && flag?.yes && (ambiguityInside(flag.note, item, keyMap, facts) || sameAnswerInside(flag.note, item, keyMap, facts, defs)
      || ambiguityOverForms(flag.note, item, facts) || outsideCoreList({ note: flag.note, uses: r.uses }, item, keyMap, facts) || ownPartsOnly(flag.note, item, keyMap, facts))) continue;
    if (flag?.yes && ((name === "compound" && (oneTaskForm(item) || oneFactCue(item, { note: flag.note, uses: r.uses }, keyMap)))
      || (name === "off_context" && truncatedLineOnly(flag.note, item, keyMap, facts)))) continue;
    if (!flag || flag.yes) reasons.push(`${name}: ${flag?.note || (flag ? "yes" : "no answer")}`);
  }
  if (item.depth !== null && !(DEPTH_OPERATIONS[item.depth as Depth] ?? []).includes(r.operation ?? "")) reasons.push(`operation: ${r.operation ?? "-"} at depth ${item.depth}`);
  const s = item.secret;
  if (s?.family === "statement" && r.verdict !== s.verdict) reasons.push(`verdict: ${r.verdict ?? "-"}`);
  if (s?.family === "reverse_cue" && gradeTerm(r.answer, s.key, { lexicon, cue: item.text, ownUnit: item.conceptId ?? undefined }).verdict !== "correct"
    && !((s.key.slotType === "number" || s.key.number) && solvesNumberKey(r.answer, s.key))) reasons.push("answer: not the key");
  const list = s?.family === "set_recall" ? gradeSet(r.answer, s, { lexicon, cue: item.text }, { strict: true }) : null;
  if (list && list.verdict !== "correct") reasons.push("answer: not the list");
  const numbering = list ? numberingReason({ note: r.ambiguous?.yes ? r.ambiguous.note : "", answer: list.hits.some(Boolean) ? "" : r.answer }, item, facts) : null;
  if (numbering && reasons.length) reasons.push(numbering);
  // [2026-12-30] a follow-up question (`team-tutor-reducers.ts`, the only `retry` that is checked) is graded like a forward cue
  if (s?.family === "forward_cue" || s?.family === "retry") {
    const used = new Set(r.uses.map((k) => keyMap[k]).filter(Boolean));
    const core = s.elements.filter((e) => e.core).flatMap((e) => e.factIds);
    const restated = (id: string) => [...used].some((u) => restatesFact(facts.get(u), facts.get(id)));
    if (!core.some((id) => used.has(id) || restated(id) || carriesValue(r.answer, facts.get(id)?.value ?? ""))) reasons.push("answer: misses the asked fact");
  }
  return verdict(reasons);
}

/** options, one lens (book §5.3.5): context — exactly one option true, and it is the key; world —
 *  a distractor true rejects, the key judged false keeps it „Laut Vorlesung:“ (`lectureOnly`). */
export function judgeOptions(r: CheckResult, item: StoredItem, keyMap: Readonly<Record<string, string>>, qKey: string, lens: "context" | "world"): CheckVerdict {
  const options = item.secret?.family === "single_choice" ? item.secret.options : [];
  const letters = Object.entries(keyMap).filter(([k]) => k.startsWith(`${qKey}:`)).map(([k, v]) => [k.slice(qKey.length + 1), Number(v)] as [string, number]);
  const judged = letters.map(([l, i]) => ({ l, option: options[i], j: r.options[l]?.judgement ?? null }));
  if (judged.some((x) => !x.option || !x.j)) return verdict([`options: ${judged.filter((x) => !x.j).map((x) => x.l).join(", ") || "?"} not judged`]);
  if (lens === "context") {
    const trues = judged.filter((x) => x.j === "true");
    return verdict(trues.length === 1 && trues[0].option.correct ? [] : [`options: context says ${trues.map((x) => x.l).join(", ") || "none"} true`]);
  }
  const wrongTrue = judged.filter((x) => !x.option.correct && x.j === "true");
  return verdict(wrongTrue.length ? [`options: ${wrongTrue.map((x) => x.l).join(", ")} true in the field`] : [], { lectureOnly: judged.some((x) => x.option.correct && x.j === "false") });
}

// §5 The rejection loop (K-R8)

/** A rejected draft as the loop needs it. `ref`/`form` come from its dedupe key (`q|c:<form>:<ref>:<task>`). */
export interface Rejected { itemId: string; dedupeKey: string; ref: string; form: string; facts: string[]; text: string; reason: string; lectureId: string | null; role: "author_quick" | "author_closed"; authorTaskId: string | null }
const DEDUPE_RE = /^([qc]):([^:]+):([^:]+):/;
/** Forms whose unsuitable mark sits on every fact the draft asked (a list's members, a brief's or core's facts). */
const UNIT_FORMS = new Set(["set", "study_brief", "core"]);
/** The rows of one form for one ref (`q:<form>:<ref>:`), whatever task wrote them; null for other keys. */
export const dedupePrefix = (dedupeKey: string): string | null => DEDUPE_RE.exec(dedupeKey)?.[0] ?? null;

/** Reasons no re-author fixes (P9d Should 1): the key code set from the fact (`homonym`,
 *  `key_not_term`), the elements code built from it (`element_meaning`, `element_example`), a key
 *  missing from the candidate list. */
const FIXED_REASON = /^(?:homonym|key_not_term|element_meaning|element_example):|^fits: the key is not among the candidates/;
/** May a re-author fix this rejection — does none of its reasons stay whatever the author writes? */
export const redoFixes = (reason: string): boolean => !reason.split(/;\s+/).some((r) => FIXED_REASON.test(r.trim()));

/** The author family a task belongs to (P9d Should 1): an author task, its `:r1` and `:pro`
 *  re-runs and every blind check of them (`chk:<author>:<mode>[:<lens>]:<n>`, with their own
 *  re-asks) — the author key without `:pro` / `:r1`. The rejection loop runs once over a lecture's
 *  first quick families (`team-item-loop.ts › familyLoop`), once per closed or redo family. */
export function authorFamilyOf(key: string): string {
  // [owner, 2026-10-20] a timed-out check's halves (`:h0`, `:h1`, halved again) stay in its family (`team-item-reducers.ts › checkHalves`)
  const author = /^chk:(.+):(?:candidates|solve|options)(?::(?:context|world))?:\d+(?::h[01])*(?::pro)?(?::r1)?$/.exec(key)?.[1] ?? key;
  return author.replace(/(?::pro)?(?::r1)?$/, "");
}
/** A re-author's family (`qa:redo:…`, `cl:redo:…`): the one redo round — its rejections mark
 *  the form unsuitable, never another redo (P9d Should 1). */
export const isRedoFamily = (base: string): boolean => /^(?:qa|cl):redo:/.test(base);

/** The author families one rejection loop plans together (P9d Should 1): a first quick family with
 *  every other first quick family of its lecture (its chunks; `quick` = the run's author_quick tasks
 *  with their lecture); a closed family or a redo round alone. */
export function loopFamilies(base: string, quick: readonly { key: string; lectureId: string | null }[]): Set<string> {
  if (!base.startsWith("qa:") || isRedoFamily(base)) return new Set([base]);
  const lecture = quick.find((q) => q.key === base)?.lectureId ?? null;
  return new Set([base, ...(lecture ? quick.filter((q) => q.lectureId === lecture).map((q) => authorFamilyOf(q.key)).filter((k) => !isRedoFamily(k)) : [])]);
}

/** The rejections a first-round loop still plans (a redo round's own rejections share their ref and
 *  form with what its input carries, so `team-item-loop.ts › familyLoop` never asks this there):
 *  never a draft whose ref and form a re-author of the run already carries (`redo` = the `qa:redo` and
 *  `cl:redo` inputs' lists, each with its author's role — none = a quick one) — a chunk the settle adds
 *  later loops on its own, its lecture's earlier drafts stay with their re-author; a closed family
 *  looping twice re-authors nothing twice (review P9D-COR-4). */
export const unplanned = <R extends Pick<Rejected, "role" | "ref" | "form">>(rejected: readonly R[], redo: readonly { ref: string; form: string; role?: Rejected["role"] }[]): R[] => {
  const planned = new Set(redo.map((r) => `${r.role ?? "author_quick"}|${r.ref}|${r.form}`));
  return rejected.filter((r) => !planned.has(`${r.role}|${r.ref}|${r.form}`));
};
/** The origin key of a loop's re-authors (review P9D-COR-4): the first author family among its
 *  rejections, suffixed `:w<n>` (n ≥ 2, the first free one) when an earlier loop of the run already
 *  planned `qa:redo:<family>` or `cl:redo:<family>` — a later chunk's wave, or a second loop over the
 *  same families, gets its own re-author instead of a key the queue already holds. `redoKeys`: the
 *  run's redo task keys. */
export function waveOrigin(first: string, redoKeys: ReadonlySet<string>): string {
  const taken = (key: string) => redoKeys.has(`qa:redo:${key}`) || redoKeys.has(`cl:redo:${key}`);
  if (!taken(first)) return first;
  let n = 2;
  while (taken(`${first}:w${n}`)) n++;
  return `${first}:w${n}`;
}

/** A retired quick or closed draft as the loop sees it; null for any other author's item. */
export function rejectedOf(item: Pick<StoredItem, "id" | "dedupeKey" | "text" | "lectureId" | "authorTaskId" | "targets">, reason: string): Rejected | null {
  const m = DEDUPE_RE.exec(item.dedupeKey);
  if (!m) return null;
  const [, kind, form, ref] = m;
  return {
    itemId: item.id, dedupeKey: item.dedupeKey, ref, form, facts: UNIT_FORMS.has(form) ? item.targets.facts : [ref], text: item.text, reason,
    lectureId: item.lectureId, role: kind === "q" ? "author_quick" : "author_closed", authorTaskId: item.authorTaskId,
  };
}

/** Is a rejection one whose reverse card died for its key (`redoFixes` false) in a first round, so
 *  its fact may be asked once more as a forward card standing in (P9e Should 1 (e))? */
export const keyBoundReverse = (r: Pick<Rejected, "form" | "role" | "reason">, originKey: string): boolean =>
  !isRedoFamily(originKey) && r.role === "author_quick" && r.form === "reverse" && !redoFixes(r.reason);

/**
 * What the rejections of one loop lead to (K-R8; a lecture's first quick author families or one
 * closed or redo family, `origin` = the first author among them): a form's first rejection for its
 * ref (`count` = its rejections so far, this one included) gets ONE re-author with the reason — one
 * author_quick per lecture (`qa:redo:<origin>`),
 * one author_closed with the original targets (`cl:redo:<origin>`; `closedInputs` = the closed
 * drafts' author task inputs by task id) —; a second or later one marks the form unsuitable on the
 * draft's facts instead. P9d Should 1: so does a rejection no re-author fixes (`redoFixes`: a
 * homonym, a key that is no term) and every rejection of the redo round (`isRedoFamily`). P9e Should
 * 1 (e): a first round's reverse card that died for its key (`keyBoundReverse`) whose fact is in
 * `standIns` (the reducer's: no forward draft of the run, `team-items-reads.ts › forwardMayStandIn`)
 * is asked once more in the same re-author as a forward card (`from` "reverse") — the live run's IgM
 * „als erstes“ and IgE „allergischen Reaktionen“ ended without any item.
 *
 * [P9h2, call 1] `deadCores`: the Kerns whose core draft is rejected and not redone (the redo round, a reason no redo
 * fixes, a second rejection) — `team-item-loop.ts › rejectionLoop` books a live card on one of their core facts as the
 * core row's stand-in (`team-item-standin.ts › bookCoreStandIn`). Run 7's ART: its core cue retired in round 1 (R23)
 * and on its redo (R31) while L40–L42 asked both core facts. A1: a core it redoes whose Kern has no such card yet
 * (`coreForwards`: Kern → its core facts a forward may ask, `team-item-standin.ts › coreForwardsOf`) gets a forward on
 * the first of them this loop marks no forward-unsuitable in the same re-author (`from` "core", the core's text and
 * reason), unless that forward is carried already (a redone forward, P9e's from "reverse" one); `a1` names those Kerns
 * and their fact. Without `coreForwards` the follow-ups are byte-identical to P9h's. [P9h3, R2] A recall of a list its VALUEs
 * name within a numbered frame retired for its numbering — code's `set_values` (`concept-item-drafts.ts › numberedCueIssues`) or
 * the check's (`team-item-solve.ts › numberingReason`) — is redone like any first rejection, its reason the redo's REJECTED line:
 * the redo asks the names, and code fails it again if it asks the numbers (run 8's R4 → L51 „… nach ihrer Typbezeichnung …“).
 */
export function planRejections(rejected: readonly (Rejected & { count: number })[], origin: Pick<TaskRecord<unknown>, "key" | "priorityClass" | "priority">,
  closedInputs: ReadonlyMap<string, ClosedTaskInput>, standIns: ReadonlySet<string> = new Set(), coreForwards: ReadonlyMap<string, readonly string[]> = new Map()):
  { followUps: NewTask[]; unsuitable: { factId: string; form: string }[]; deadCores: string[]; a1: { kernId: string; factId: string }[] } {
  const redone = (r: Rejected & { count: number }) => !isRedoFamily(origin.key) && r.count < 2 && redoFixes(r.reason);
  const unsuitable = rejected.filter((r) => !redone(r)).flatMap((r) => r.facts.map((factId) => ({ factId, form: r.form })));
  const again = rejected.filter(redone);
  const deadCores = [...new Set(rejected.filter((r) => r.form === "core" && !redone(r)).map((r) => r.ref))];
  const redoOf = (r: Rejected, form = r.form): RedoRequest => ({ ref: r.ref, form, text: r.text, reason: r.reason, ...(form !== r.form ? { from: r.form } : {}) });
  const followUps: NewTask[] = [];
  const asked = [...again.filter((r) => r.role === "author_quick" && r.lectureId).map((r) => ({ r, form: r.form })),
    ...rejected.filter((r) => r.lectureId && keyBoundReverse(r, origin.key) && standIns.has(r.ref)).map((r) => ({ r, form: "forward" }))];
  const a1: { kernId: string; factId: string }[] = [];
  for (const core of asked.filter((a) => a.form === "core" && coreForwards.has(a.r.ref)).map((a) => a.r)) {
    const factId = coreForwards.get(core.ref)?.find((f) => !unsuitable.some((u) => u.factId === f && u.form === "forward"));
    if (!factId || a1.some((x) => x.kernId === core.ref)) continue;
    a1.push({ kernId: core.ref, factId });
    if (!asked.some((a) => a.form === "forward" && a.r.ref === factId)) asked.push({ r: { ...core, ref: factId }, form: "forward" });
  }
  [...new Set(asked.map((a) => a.r.lectureId as string))].forEach((lectureId, i) => {
    const mine = asked.filter((a) => a.r.lectureId === lectureId);
    const refs = (forms: string[]) => [...new Set(mine.filter((a) => forms.includes(a.form)).map((a) => a.r.ref))];
    const input: QuickTaskInput = {
      lectureId, factIds: refs(["reverse", "forward"]), setIds: refs(["set"]), studyIds: refs(["study_brief"]), coreIds: refs(["core"]), redo: mine.map((a) => redoOf(a.r, a.form)),
    };
    followUps.push({ key: taskKey("qa", "redo", origin.key, ...(i ? [i] : [])), role: "author_quick", groupKey: GROUP.quick, priorityClass: origin.priorityClass, priority: origin.priority, input: { ...input } });
  });
  const closed = again.filter((r) => r.role === "author_closed");
  const targets = new Map<string, ClosedTaskInput["targets"][number]>();
  for (const r of closed) {
    const t = (r.authorTaskId ? closedInputs.get(r.authorTaskId)?.targets : undefined)?.find((x) => x.factId === r.ref && x.format === r.form);
    if (t) targets.set(`${t.factId}|${t.format}`, t);
  }
  if (targets.size) {
    const redo = closed.filter((r) => targets.has(`${r.ref}|${r.form}`)).map((r) => redoOf(r));
    followUps.push({ key: taskKey("cl", "redo", origin.key), role: "author_closed", groupKey: GROUP.closed, priorityClass: origin.priorityClass, priority: origin.priority, input: { targets: [...targets.values()], redo } });
  }
  return { followUps, unsuitable, deadCores, a1 };
}
