// The item roles' code decisions, pure (book §5.3.1, §5.3.3): a quick reply turned into drafts
// whose keys, elements and members code sets from the facts — each with the authoring checks'
// reasons — and the rows every draft shares. A reverse key and its forms: `team-item-keys.ts`
// (P9e). The closed author's drafts: `team-item-closed.ts`. The list draft's helpers: `team-item-set-draft.ts` (P9h5).
// What the blind check's results decide (acceptance per mode, the rejection loop):
// `team-item-acceptance.ts`. The reducers (`team-item-reducers.ts`) write what these decide.
// Suite: teamitemsio.
// SECTIONS (grep "^// §"):
//   §1 Drafts · §2 Quick drafts
import { CORE_FACETS, renderFact } from "@/lib/concepts/concept-facts";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { ItemElement, ItemTargets, ModuleLexicon } from "@/lib/concepts/concept-item-types";
import { compoundCueIssues, itemIssue, keyTextOf, pastedSubjectIssues, slotText, type ItemIssue } from "@/lib/concepts/concept-item-checks";
import { keyTermIssues, memberNamesOf } from "@/lib/concepts/concept-item-terms";
import { coreCountIssues, isExpansion } from "@/lib/concepts/concept-item-elements";
import { namesCondition, namesCount, qualifierParts } from "@/lib/concepts/concept-item-words";
import { cellLabel } from "@/lib/concepts/concept-item-keys";
import { acronymSpelled, asksCount, countKeyOf } from "@/lib/concepts/concept-item-cues";
import { coreAskable, coreAsksOf, coreCueFacets, namesAsk, namesFacetFact } from "@/lib/concepts/concept-item-core-cues";
import { checkCueDraft } from "@/lib/concepts/concept-item-drafts";
import type { ItemDraft } from "@/lib/concepts/concept-items-store";
import { KERN_CORE } from "@/lib/concepts/concept-kern-handover";
import { pluralTitle, titleNamesMember } from "@/lib/concepts/concept-head-names";
import { setRecall } from "@/lib/concepts/concept-set-recall";
import {
  askableMembers, bookingOf, coreFactsOf, cueFormTaken, cueFormsFor, quickKeys, soleCoreOf, studyFactsOf, type CueForm, type ItemConcept, type ItemFact,
  type ItemLecture, type ItemSet, type QuickTaskInput,
} from "@/lib/quiz/team-items-reads";
import { keyTermsOf, reverseKey } from "@/lib/team/team-item-keys";
import { cueKey } from "@/lib/team/team-item-printed-pairs";
import type { QuickReply } from "@/lib/quiz/team-items-parse";
import { SPOKEN_COUNTS, framedNamesCue, listParts, listTitleOf, retiredSet, sameCue } from "@/lib/team/team-item-set-draft";
import { unpaced } from "@/lib/team/team-pace";

// §1 Drafts

/** What a draft asks of whom, for the rejection loop: `ref` = the fact, set or unit asked; `form` =
 *  the cue form, "sc" or "statement"; `facts` = where the form is marked unsuitable (K-R8). */
export interface BuiltDraft { draft: ItemDraft; ref: string; form: string; reasons: string[]; facts: string[]; checkFamily: ItemFamily; warnings?: string[] }
/** What a reducer knows when it builds drafts: rows as the author saw them, the pages' raw texts
 *  (`sourceId|page`), the upload's name lexicon, the module lexicon and the task's identity. */
export interface DraftContext {
  lecture: ItemLecture; concepts: ReadonlyMap<string, ItemConcept>; facts: ReadonlyMap<string, ItemFact>; conceptFacts: readonly ItemFact[];
  sets: ReadonlyMap<string, ItemSet>; pages: ReadonlyMap<string, string>; names: ReadonlySet<string>; lexicon: ModuleLexicon;
  language: "german" | "english"; taskId: string; runId: string; servedModel: string | null;
  /** [P9e] The lectures' units with their pages (`team-item-keys.ts › keyOwnersOnPage`, `team-item-page-forms.ts › slideForms`); a suite
   *  without them keeps P9d's rules. */
  units?: readonly DraftUnit[];
  /** [P9e] Each page's stored title and text (`sourceId|page`), for the terms a unit's slide titles name (`team-item-page-forms.ts ›
   *  slideForms`). */
  slides?: ReadonlyMap<string, { title: string; text: string }>;
  /** The call's T3 facts with a spaced foreground row of their own (an `add` row): `factDraft` books them there. */
  ownRows?: ReadonlySet<string>;
}
/** A unit of the lectures as the drafts read its pages. */
export interface DraftUnit { id: string; name: string; sourceId: string; pageFrom: number; pageTo: number }
export const issueReasons = (issues: readonly ItemIssue[]) => issues.map((i) => `${i.code}: ${i.detail}`);
const pageOf = (c: DraftContext, f: Pick<ItemFact, "sourceId" | "page">) => c.pages.get(`${f.sourceId}|${f.page}`) ?? "";
export const pagesOf = (c: DraftContext, fs: readonly ItemFact[]) => [...new Set(fs.map((f) => pageOf(c, f)).filter(Boolean))];
export const targets = (t: Partial<ItemTargets>): ItemTargets => ({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...t });
/** Quick dedupe key: one row per author task, form and ref, so every re-author is a row of its own
 *  and the rejections of a form can be counted (`q:<form>:<ref>:`). */
export const quickDedupe = (form: string, ref: string, taskId: string) => `q:${form}:${ref}:${taskId}`;
export const closedDedupe = (format: string, factId: string, taskId: string) => `c:${format}:${factId}:${taskId}`;

/** The row fields every draft shares; module and lecture are its concept's (a night's closed call spans lectures). */
export function base(c: DraftContext, concept: ItemConcept | undefined, role: "author_quick" | "author_closed"): Omit<ItemDraft, "dedupeKey" | "family" | "text" | "secret" | "targets"> {
  return {
    semester: concept?.semester ?? c.lecture.semester, subjectMain: concept?.subjectMain ?? c.lecture.subjectMain,
    moduleCode: concept?.moduleCode || c.lecture.moduleCode, lectureId: concept?.lectureId ?? c.lecture.id,
    conceptId: concept?.id ?? null, runId: c.runId, lane: "breadth", cardKind: concept?.kind ?? null, cardRev: concept?.cardRev ?? null, gradingMode: "grounded",
    status: "verifying", authorRole: role, authorTaskId: c.taskId, promptKey: role === "author_quick" ? "concept_quick_author" : "concept_closed_author", servedModel: c.servedModel,
  };
}

// §2 Quick drafts

/**
 * The drafts of a quick reply (book §5.3.1, §5.3.3): every cue whose FOR the call showed (the
 * task's keyMap) and whose FORM code asked for; code sets the key (reverse), the elements from the
 * fact tuples (forward: the fact's line the one core element, its QUALIFIER's other parts as
 * `factDraft` sorts them; study brief: design and result, the first of each core; core: the core
 * facts of the facets its cue names), the members (set) and the targets; the
 * authoring checks give the reasons a draft is rejected. `answered`: the keys the reply wrote a cue
 * for, a draft or not — P9d Should 1: a cue in a form code did not ask never brings an `:r1` (the live
 * run's `:r1` cost 43.8k tokens for no draft). [P9f, call 3] A Kern's only core fact gets no fact draft when the
 * call holds that Kern's core (`soleCoreOf`): the core draft asks it, so one fact is never two items — [P9h2, A1] except
 * the forward a redo asks of it for its rejected core (`from` "core", `a1Forward`), which `factDraft` books on the core
 * row itself. [P9h4, SYS-1, call 2] A set-like Kern's set row whose redo dies at code gets code's names cue for the redo's
 * check (`namesCueDraft`), said in a `KERN_CORE` line.
 */
export function* quickDraftSteps(reply: QuickReply, input: QuickTaskInput, keyMap: Readonly<Record<string, string>>, c: DraftContext): Generator<void, { drafts: BuiltDraft[]; warnings: string[]; answered: Set<string> }, void> {
  const redo = input.redo ?? [];
  const keys = quickKeys(input);
  const kinds = new Map([...keys.facts.map(([k]) => [k, "fact"] as const), ...keys.sets.map(([k]) => [k, "set"] as const), ...keys.units.map(([k]) => [k, "unit"] as const)]);
  const drafts: BuiltDraft[] = [], warnings: string[] = [], answered = new Set<string>();
  const done = new Set<string>();
  for (const cue of reply.cues) {
    yield;
    const id = keyMap[cue.key], kind = kinds.get(cue.key);
    if (!id || !kind) { warnings.push(`CUE ${cue.key}: not asked`); continue; }
    answered.add(cue.key);
    if (done.has(`${id}|${cue.form}`)) continue;
    const f = kind === "fact" ? c.facts.get(id) : undefined;
    const a1 = !!f && a1Forward(redo, id, cue.form);
    if (f && !a1 && input.coreIds.includes(f.conceptId) && soleCoreOf(c.concepts.get(f.conceptId), c.conceptFacts.filter((x) => x.conceptId === f.conceptId)) === id) {
      warnings.push(`CUE ${cue.key} ${cue.form}: the Kern's only core fact — its core item asks it`);
      continue;
    }
    const d = kind === "fact" ? factDraft(c, cue, id, redo.filter((r) => r.ref === id).map((r) => r.form), reply.cues.some((x) => x.key === cue.key && x.form === "reverse"), a1)
      : kind === "set" ? setDraft(c, cue, id, retiredSet(redo, id)) : unitDraft(c, cue, id, input);
    if (typeof d === "string") { warnings.push(`CUE ${cue.key} ${cue.form}: ${d}`); continue; }
    warnings.push(...(d.warnings ?? []).map((w) => `CUE ${cue.key} ${cue.form}: ${w}`));
    done.add(`${id}|${cue.form}`);
    drafts.push(d);
    if (kind === "set" && d.reasons.length && redo.some((r) => r.ref === id && r.form === "set")) {
      const n = namesCueDraft(c, cue, id, d.reasons, retiredSet(redo, id));
      if (n.line) warnings.push(n.line);
      if (n.built) drafts.push(n.built);
    }
  }
  return { drafts, warnings, answered };
}
/** In one stretch; the reducer takes it a cue at a time (`team-pace.ts › paced`). */
export const quickDrafts = (...a: Parameters<typeof quickDraftSteps>) => unpaced(quickDraftSteps(...a));

/** [P9h2, A1] Is this cue the forward a redo asks of a Kern's core fact for its rejected core (`from` "core",
 *  `team-item-acceptance.ts › planRejections`)? */
const a1Forward = (redo: readonly { ref: string; form: string; from?: string }[], id: string, form: string): boolean =>
  form === "forward" && redo.some((r) => r.ref === id && r.form === "forward" && r.from === "core");

/** Does code see a term in the fact's key (`keyTermIssues` as `checkCueDraft` reads it)? */
function keyIsTerm(c: DraftContext, f: ItemFact): boolean {
  const terms = keyTermsOf(c);
  return !keyTermIssues(keyTextOf(f), null, { ...terms, names: [...terms.names, f.subject], surnames: c.names }, { ...f, pages: pagesOf(c, [f]) }).length;
}

/** A fact's draft: a form code asked, or a forward card standing in for an asked reverse one whose
 *  key is no term (quick author rule 2, `cueFormTaken`) — only when code agrees the key is no term
 *  (review CR-8: a term keeps its reverse card open, the author is asked again); `reverseWritten`:
 *  the reply holds a reverse card for the fact too. It books on the fact's row, or on its set's for
 *  a member without one (P9c: a weak member's cue, `bookingOf`). P9d Should 10: a reverse cue that
 *  asks how many of a count key's kinds is trivia (`key_not_term`, key-bound), one that spells out
 *  its acronym key leaks it. P9e Should 1 (b): a pending ALT form (off the page, never accepted) leaks nothing — the
 *  live run's „weiße Blutzellen“, „Allergie vom Typ II“. [P9h2, A1] `a1`: the forward a redo asks of a Kern's core fact for
 *  its rejected core; on a fact with no memory row of its own (the Kern's sole core fact, `soleCoreOf`, or a T3 one) it
 *  books on the core row (primary and cores the Kern), else it would schedule nothing once the redone core passed.
 *  [2026-10-27] A T3 fact with its own foreground row (`c.ownRows`) books there, never on the core. */
function factDraft(c: DraftContext, cue: QuickReply["cues"][number], id: string, redoForms: string[], reverseWritten: boolean, a1 = false): BuiltDraft | string {
  const f = c.facts.get(id);
  if (!f?.teachable) return "fact gone or not teachable";
  if (!cueFormTaken(f, cue.form, redoForms, reverseWritten)) return "form not asked";
  if (cue.form === "forward" && !cueFormsFor(f, redoForms).includes("forward") && keyIsTerm(c, f)) return `form not asked: „${keyTextOf(f)}“ is a term, its reverse card stays open`;
  const concept = c.concepts.get(f.conceptId);
  const b = base(c, concept, "author_quick");
  const own = !!c.ownRows?.has(f.id);
  const onCore = a1 && !own && (f.tier === "T3" || soleCoreOf(concept, c.conceptFacts.filter((x) => x.conceptId === f.conceptId)) === f.id);
  const common = { dedupeKey: quickDedupe(cue.form, f.id, c.taskId), text: cue.text, targets: targets(onCore ? { facts: [f.id], cores: [f.conceptId], primary: { kind: "core", id: f.conceptId } }
    : { facts: [f.id], primary: own ? { kind: "fact", id: f.id } : bookingOf(f, c.facts.values()) }) };
  if (cue.form === "reverse") {
    const { reasons, warnings, ...r } = reverseKey(c, f, cue.alt, cue.keyAlt), { key, leak } = cueKey(r.key, r.printed, cue.text);   // [P9h6 review GEN-1]
    const issues = checkCueDraft({
      form: "reverse", text: cue.text, facts: [f], keyForms: leak, keyAlt: key.keyAlt ?? null, keyTerms: keyTermsOf(c),
      pages: pagesOf(c, [f]), names: c.names,
    });
    const spelled = acronymSpelled(cue.text, key.label);
    const trivia = [
      ...(countKeyOf(keyTextOf(f)) && asksCount(cue.text) ? [itemIssue("key_not_term", `„${keyTextOf(f)}“: a count of kinds — trivia`)] : []),
      ...(spelled ? [itemIssue("answer_in_cue", `„${spelled}“ spells out „${key.label}“`)] : []),
    ];
    return { ref: f.id, form: "reverse", facts: [f.id], reasons: [...reasons, ...issueReasons([...issues, ...trivia, ...cueWording(cue.text, [f])])], warnings,
      checkFamily: key.slotType === "number" ? "forward_cue" : "reverse_cue", draft: { ...b, ...common, family: "reverse_cue", form: "reverse", secret: { family: "reverse_cue", key } } };
  }
  // P8b 3, P9b Must 9 (`qualifierParts`): the fact's line is the one core element; a condition
  // the card names is no element, else a non-core one; an example is never core; another
  // meaningful part is core only when the card names a count. P9d Must 5 (b): a QUALIFIER part
  // the card names („bei Kontakt mit Darmbakterien“) is given, no element, and its words no leak.
  // [P9g Must 5] A line that only spells out its SUBJECT's acronym is a name (call 2 of P9f,
  // `isExpansion`): every QUALIFIER part the card does not name, an example aside, is the core it
  // asks, and the line is core only when nothing else is (the run's L56/L57: age group and prognosis).
  const q = qualifierParts(f.qualifier);
  const counted = namesCount(cue.text), expansion = isExpansion(f);
  const spoken = slotText(f.qualifier).split(/\s*;\s*/).filter((p) => p && namesCondition(cue.text, p));
  const parts = [...(q.content && !namesCondition(cue.text, q.content) ? [{ text: q.content, core: counted || expansion }] : []),
    ...(q.condition && !namesCondition(cue.text, q.condition) ? [{ text: q.condition, core: expansion }] : []),
    ...(q.example ? [{ text: q.example, core: false }] : [])];
  const elements: ItemElement[] = [{ text: cellLabel(f) ?? (slotText(f.qualifier) ? renderFact({ ...f, qualifier: q.inline }) : f.text), core: !expansion || !parts.some((p) => p.core) }, ...parts]
    .map((e, i) => ({ id: `E${i + 1}`, text: e.text, factIds: [f.id], core: e.core, kind: "fact" as const }));
  const named = [f.subject, ...(f.aliases ?? []), concept?.name ?? "", ...q.named, ...spoken];
  const issues = checkCueDraft({ form: "forward", text: cue.text, facts: [f], named, elements, pages: pagesOf(c, [f]), names: c.names });
  return { ref: f.id, form: "forward", facts: [f.id], reasons: issueReasons([...issues, ...coreCountIssues(cue.text, elements), ...cueWording(cue.text, [f])]), checkFamily: "forward_cue",
    draft: { ...b, ...common, family: "forward_cue", form: "forward", secret: { family: "forward_cue", elements } } };
}

/** P9b's cue wording checks on every quick cue: no two questions joined in one („Wie viele und
 *  welche …?“, rule 11) and no SUBJECT pasted with its field's signs (rule 8). */
const cueWording = (text: string, facts: readonly ItemFact[]): ItemIssue[] => [...compoundCueIssues(text), ...pastedSubjectIssues(text, facts)];

/** A list's draft: its askable members (`askableMembers`) by their LABEL with their ACCEPT forms, never the value side a member's
 *  TYPE may key (P8b), and its cue's KEY_ALTs (`team-item-set-draft.ts › listParts`). P9d Must 5 (b): the cue's own title words —
 *  the list's name, its unit's — leak no member (`SetCueSpec.frame`: „Nenne die drei Granulozyten.“). [P9h3, R2] A member its VALUE
 *  names within a numbered frame carries its `frame` into the check too, which fails a cue asking the numbers (run 8's L51 „… nach
 *  ihrer Typbezeichnung …“; `concept-item-drafts.ts › numberedCueIssues`) — first round or redo. [P9h5, SYS10-8] The secret is the
 *  list's recall (`concept-set-recall.ts › setRecall`): one member per position, an ordered recall never across a position gap (run
 *  10's R12/R17), none when no two consecutive positions remain. [P9h6, run-12 S2] A list its VALUEs name within a numbered frame whose
 *  cue asks no names is drafted with code's names cue (`team-item-set-draft.ts › framedNamesCue`, `namesCueText` as `namesCueDraft` reads
 *  it; same dedupe key, its KEY_ALTs kept, 0 calls) — the author's cue stays when the list's name names a member or code's cue fails its
 *  check; a `CUE … set:` warning says which. [P9h6 review COR-2] And on a redo whose retired cue (`retired`: the redo's texts for this
 *  list) was code's names cue: drafted again it could only retire again, so the list's one redo keeps the author's rephrasing. */
function setDraft(c: DraftContext, cue: QuickReply["cues"][number], id: string, retired: readonly string[] = []): BuiltDraft | string {
  const s = c.sets.get(id);
  const members = s ? askableMembers(s.members) : [];
  if (!s || cue.form !== "set" || members.length < 2) return "set gone or form not asked";
  const p = listParts(c, s, members, cue.keyAlts ?? []), count = p.secret.length, complete = p.recall.complete;
  if (count < 2) return p.recall.warning ?? "set gone or form not asked";
  const check = (text: string) => checkCueDraft({
    form: "set", text, facts: members, pages: pagesOf(c, members), names: c.names,
    set: { count, ordered: s.ordered, complete, frame: [s.name, c.concepts.get(s.conceptId)?.name ?? ""], members: p.checkMembers },
  });
  const named = framedNamesCue(c, s, members, p.secret, cue.text);
  const named0 = named && !named.leak ? namesCueText(named.title, complete ? count : null, s.ordered, c.language, named.plural) : null;
  const again = !!named0 && retired.some((t) => sameCue(t, named0)), code = again ? null : named0;
  const codeIssues = code ? check(code) : null, text = code && !codeIssues?.length ? code : cue.text, issues = text === code ? [] : check(text);
  const why = !named ? null : named.leak ? `the list's name „${named.title}“ names its member „${named.leak}“: the author's cue stays`
    : again ? `code's names cue „${named0}“ was retired before: the author's cue stays`
      : text !== code ? `code's names cue „${code}“ fails (${issueReasons(codeIssues ?? []).join("; ")}): the author's cue stays`
        : `a numbered list its VALUEs name, the cue asking no names: code's names cue „${code}“ for „${cue.text}“`;
  return {
    ref: s.id, form: "set", facts: p.factIds, reasons: issueReasons([...issues, ...compoundCueIssues(text)]), checkFamily: "set_recall", warnings: [...p.warnings, ...(why ? [why] : [])],
    draft: { ...base(c, c.concepts.get(s.conceptId), "author_quick"), dedupeKey: quickDedupe("set", s.id, c.taskId), family: "set_recall", form: null, text,
      payload: { count, ordered: s.ordered, complete }, secret: { family: "set_recall", ordered: s.ordered, members: p.secret },
      targets: targets({ facts: p.factIds, sets: [s.id], primary: { kind: "set", id: s.id } }) },
  };
}

/** [P9h4, SYS-1, call 2] Code's names cue for a list: „Nenne die {n} {Liste} mit ihren Namen.“ / "Name the {n} {list} by their
 *  names." — „in der richtigen Reihenfolge“ / "in the right order" when ordered, no count when the list is incomplete. [P9h5,
 *  SYS10-15] A title that is no plural noun phrase (`plural`; `concept-head-names.ts › pluralTitle`) is quoted after „Schritte
 *  von“ (ordered) or „Elemente von“ / "steps of", "elements of": „Nenne die Schritte von „Der Forschungsprozess“ …“. [P9h5, X11]
 *  A plain title drops its plural article („Die Mittelwerte“ → „Nenne die drei Mittelwerte …“, never „die drei Die …“). */
export function namesCueText(title: string, count: number | null, ordered: boolean, language: "german" | "english", plural = pluralTitle(title, language)): string {
  const n = count === null ? "" : `${SPOKEN_COUNTS[language][count] || String(count)} `, en = language === "english";
  const list = plural ? title.replace(/^(?:die|the)\s+/i, "") : en ? `${ordered ? "steps" : "elements"} of “${title}”` : `${ordered ? "Schritte" : "Elemente"} von „${title}“`;
  return en ? `Name the ${n}${list}${ordered ? " in the right order" : ""} by their names.` : `Nenne die ${n}${list}${ordered ? " in der richtigen Reihenfolge" : ""} mit ihren Namen.`;
}

/**
 * [P9h4, SYS-1, call 2 — reopens run 8's call 2] A set-like Kern's set row (its unit a Kern with no core fact of its own, so the
 * set row is its core — the settle's `coreSets`) whose one redo dies at code (`dead`: the redo's code reasons) gets a names cue
 * code writes from the list's printed name (`namesCueText`), checked like any draft of the redo — its blind check is the redo's
 * own, no author call; deterministic. Run 9's „4 Arten von Allergien“ ended with nothing live after R6 (rightly) and its redo
 * R27 (wrongly, at code), the third run in a row on paper or MISSED. The draft keeps the redo's KEY_ALTs, has its own dedupe
 * key (`…:names`), no model and no prompt; a `KERN_CORE` line says what code wrote, or that its cue fails code too. Null for
 * any other list. [P9h5, SYS10-15] The title's number is read in the material's language; a title that names a member
 * (`concept-head-names.ts › titleNamesMember`: run 10's „Unabhängige und abhängige Variable“) gets no cue — it leaks. [P9h5, X11] A
 * counted name is plural unless an adjective or a sentence makes it a quoted title (`pluralTitle`'s `counted`: run 11's „Zwei
 * vegetative Grundstörungen“); [P9h5, SYS10-8] the count is the recall's (`concept-set-recall.ts › setRecall`). [P9h6 review COR-2] None when
 * the redo's retired cue (`retired`) was that very cue (code's names cue at draft time, `setDraft`).
 */
export function namesCueDraft(c: DraftContext, cue: QuickReply["cues"][number], id: string, dead: readonly string[], retired: readonly string[] = []): { built: BuiltDraft | null; line: string | null } {
  const s = c.sets.get(id), concept = s ? c.concepts.get(s.conceptId) : undefined;
  if (!s || !concept?.kern || coreFactsOf(concept.kind, c.conceptFacts.filter((f) => f.conceptId === concept.id)).length) return { built: null, line: null };
  const members = askableMembers(s.members), recall = setRecall(s, members);
  const title = listTitleOf(s.name), raw = s.name.replace(/\s+/g, " ").replace(/[\s:]+$/, "").trim();
  const text = namesCueText(title, recall.complete ? recall.members.length : null, s.ordered, c.language, pluralTitle(title, c.lecture.language === "english" ? "english" : "german", title !== raw));
  const why = `its set row's redo died at code (${dead.join("; ").slice(0, 200)})`;
  const leak = memberNamesOf(members).find((n) => titleNamesMember(title, n.label));
  if (leak) return { built: null, line: `${KERN_CORE}: „${concept.name}“ — ${why}; the list's name „${title}“ names its member „${leak.label}“: no names cue` };
  if (retired.some((t) => sameCue(t, text))) return { built: null, line: `${KERN_CORE}: „${concept.name}“ — ${why}; code's names cue „${text}“ was retired before: no item` };
  const d = setDraft(c, { ...cue, text, alt: [] }, id);
  if (typeof d === "string" || d.reasons.length) {
    return { built: null, line: `${KERN_CORE}: „${concept.name}“ — ${why}; code's names cue „${text}“ fails too (${typeof d === "string" ? d : d.reasons.join("; ")}): no item` };
  }
  return {
    built: { ...d, warnings: [], draft: { ...d.draft, dedupeKey: `${quickDedupe("set", s.id, c.taskId)}:names`, promptKey: null, servedModel: null } },
    line: `${KERN_CORE}: „${concept.name}“ — ${why}: code wrote the names cue „${text}“ for the redo's check`,
  };
}

/** A study brief's or a Kern core's draft (book §5.3.1): its facts as elements — a brief's design
 *  and result the first of each core, a core's all core; a table cell by its label (P9e Could 3,
 *  `concept-item-keys.ts › cellLabel`: „Blutgruppe A: Antigen A“). P9b Must 7: a two-facet core keeps the
 *  facets its cue names (`coreCueFacets`; [P9h2, K2] a facet whose facts all misfit its word also by their SUBJECT, given
 *  the core facts: run 7's ART „… – Definition und Ziel?“ keeps both facts) — [P9h2 review, P9H2-COR-3] of those, only the
 *  facts it names, each misfit by its own ask (`namesFacetFact`); P9d Should 6: any other core keeps the facts whose asks
 *  its cue names (`namesAsk`), never a Theory Kern's onset or timing (`coreAskable`) — none named →
 *  `element_core` (an open „im Kern“ cue is ambiguous); more than one core element needs a count in
 *  the cue (`coreCountIssues`). */
function unitDraft(c: DraftContext, cue: QuickReply["cues"][number], id: string, input: QuickTaskInput): BuiltDraft | string {
  const concept = c.concepts.get(id);
  if (!concept) return "unit gone";
  const mine = c.conceptFacts.filter((f) => f.conceptId === id);
  const core = cue.form === "core" && input.coreIds.includes(id);
  const all = cue.form === "study_brief" && input.studyIds.includes(id) ? studyFactsOf(mine) : core ? coreFactsOf(concept.kind, mine) : null;
  if (!all?.length) return "form not asked or its facts are gone";
  const twoFacet = CORE_FACETS[concept.kind].length >= 2;
  const askable = core && !twoFacet ? coreAskable(concept.kind, all) : all;
  const asked = !core ? all : twoFacet ? coreFactsOf(concept.kind, mine, coreCueFacets(concept.kind, cue.text, all, concept.name, c.language))
    .filter((f) => namesFacetFact(concept.kind, cue.text, f, concept.name, c.language))
    : askable.filter((f) => namesAsk(cue.text, f, concept.name, c.language, askable.length === 1));
  const facts = asked.length ? asked : askable.length ? askable : all;
  const asks = twoFacet ? CORE_FACETS[concept.kind].join(", ") : coreAsksOf(concept.kind, all, concept.name, c.language) ?? CORE_FACETS[concept.kind].join(", ");
  const unnamed = asked.length ? [] : [itemIssue("element_core", `the core cue names none of ${asks}`)];
  const firstResult = facts.find((f) => f.facet === "result");
  const elements: ItemElement[] = facts.map((f, i) => ({ id: `E${i + 1}`, text: cellLabel(f) ?? f.text, factIds: [f.id], core: cue.form === "core" || i === 0 || f === firstResult, kind: "fact" }));
  const issues = checkCueDraft({ form: cue.form, text: cue.text, facts, named: [concept.name], elements, pages: pagesOf(c, facts), names: c.names });
  const primary = cue.form === "core" ? { kind: "core" as const, id } : { kind: "fact" as const, id: (firstResult ?? facts[0]).id };
  return {
    ref: id, form: cue.form, facts: facts.map((f) => f.id), reasons: issueReasons([...issues, ...unnamed, ...coreCountIssues(cue.text, elements), ...cueWording(cue.text, facts)]), checkFamily: "forward_cue",
    draft: { ...base(c, concept, "author_quick"), dedupeKey: quickDedupe(cue.form, id, c.taskId), family: "forward_cue", form: cue.form as CueForm, text: cue.text,
      secret: { family: "forward_cue", elements }, targets: targets({ facts: facts.map((f) => f.id), cores: cue.form === "core" ? [id] : [], primary }) },
  };
}
