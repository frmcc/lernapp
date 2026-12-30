/**
 * The prompt-shaped half of the Konzept-Lernen team engine's item roles (docs/concepts-items.md,
 * book §4.4, §4.9, §7.8, §7.10, §7.15): `quickIO` (author_quick), `closedIO` (author_closed) and
 * `itemCheckIO` (item_check) compose one call from the task's refs and the current database and
 * parse its reply. Their code halves are `src/lib/team/team-item-reducers.ts`.
 *
 * Code picks what is asked (the forms per fact, the candidates, the options' letters); the model
 * only words it. Every fact, candidate and answer block goes out behind the `concept_team_data`
 * line; the blind check never sees a key, an ACCEPT list, an element or a WHY. Call-local keys
 * are positions in the task's input — F/S/U per fact, set and unit (quick), C/K/F per target,
 * candidate and cited fact (closed), Q/N/F per item, candidate and context fact (check) — saved
 * as the task's keyMap, so a `:r1` (`ctx.onlyKeys`) shows the same keys. The IOs never `narrow`:
 * the reducers re-ask what a reply left out from that keyMap (`team-items-parse.ts › reaskTask`),
 * since only it says what the prompt showed. DB reads sit behind `ItemReads`; suites pass rows of
 * their own.
 */
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import { NothingToWriteError, type ComposeContext, type ComposedCall, type TaskRecord, type TeamPart, type TeamRoleIO } from "@/lib/concepts/concept-team-types";
import type { LexiconTerm, TermKey } from "@/lib/concepts/concept-item-types";
import { candidatesFor } from "@/lib/concepts/concept-mutations";
import { slotText } from "@/lib/concepts/concept-item-checks";
import { memberNamesOf } from "@/lib/concepts/concept-item-terms";
import { setRecall } from "@/lib/concepts/concept-set-recall";
import { sameTermStem } from "@/lib/concepts/concept-item-words";
import { coreAskable, coreAsksOf, coreBlockName } from "@/lib/concepts/concept-item-core-cues";
import { cellLabel } from "@/lib/concepts/concept-item-keys";
import { compactForm, normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";
import { upperKey } from "@/lib/concepts/concept-knowledge";
import { COGNITIVE_OPS } from "@/lib/quiz/quiz-level-specs";
import { composeTeamSystem, dataBlock, fieldLines, itemBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";
import {
  DB_ITEM_READS, askableMembers, coreFactsOf, cueFormsFor, pageWord, quickKeys, quoted, seededOrder, soleCoreOf, studyFactsOf,
  type ClosedTaskInput, type ItemCheckTaskInput, type ItemConcept, type ItemFact, type ItemReads, type QuickTaskInput, type RedoRequest, type StoredItem,
} from "@/lib/quiz/team-items-reads";
import { parseCheckReply, parseClosedReply, parseQuickReply, type CheckReply, type ClosedReply, type QuickReply } from "@/lib/quiz/team-items-parse";
import { contextFacts } from "@/lib/quiz/team-items-context";

// SECTIONS (grep "^// §"):
//   §1 Quick author · §2 Closed author · §3 Item check · §4 The role IO

/** Candidates in one check call (book §5.3.5). */
export const CANDIDATE_LIST_MAX = 200;

// §1 Quick author

/** A REJECTED field: the drafts a redo asks again, with the reason — by the dead draft's own form
 *  (`from`, P9e: a reverse card that died for its key, asked again as FORMS forward). [P9h2, A1] A forward a redo
 *  asks of a Kern's core fact for its rejected core (`from` "core") rejected nothing of the fact: no line. [P9h5, X9] The dead
 *  reverse cue's text stays out of a `from` "reverse" line („- reverse: - — <reason>“, the empty marker: no prose in a German
 *  call): the forward asks the fact, and run 11's R16 („… für das eigene Behandlungsverfahren eigenverantwortlich? Ein Satz.“)
 *  kept R13's dead frame and retired OFF_CONTEXT for exactly those words. */
function rejectedLines(redo: readonly RedoRequest[], ref: string): [string, string][] {
  const mine = redo.filter((r) => r.ref === ref && r.from !== "core");
  return mine.length ? [["REJECTED", mine.map((r) => `- ${r.from ?? r.form}: ${(r.from !== "reverse" && slotText(r.text)) || "-"} — ${r.reason}`).join("\n")]] : [];
}

async function composeQuick(reads: ItemReads, ctx: ComposeContext, task: TaskRecord<QuickTaskInput>): Promise<ComposedCall> {
  const input = task.input, lang = ctx.language, redo = input.redo ?? [];
  const lecture = await reads.lecture(ctx.userId, input.lectureId);
  if (!lecture) throw new Error(`Vorlesung ${input.lectureId} nicht gefunden`);
  const keys = quickKeys(input);
  const only = ctx.onlyKeys?.length ? new Set(ctx.onlyKeys.map(upperKey)) : null;
  const shown = (key: string) => !only || only.has(key);
  const unitIds = keys.units.map(([, id]) => id);
  const [facts, sets, unitFacts] = await Promise.all([reads.facts(ctx.userId, input.factIds), reads.sets(ctx.userId, input.setIds), reads.conceptFacts(ctx.userId, unitIds)]);
  const concepts = new Map((await reads.concepts(ctx.userId, [...new Set([...facts.map((f) => f.conceptId), ...unitIds])])).map((c) => [c.id, c]));
  const byId = new Map(facts.map((f) => [f.id, f]));
  const keyMap: Record<string, string> = { L1: lecture.id };
  const blocks: string[] = [];
  const anchor = (text: string, page: number | null) => `${quoted(text)}${page ? ` (${pageWord(lang)} ${page})` : ""}`;
  const partners = (conceptId: string) => concepts.get(conceptId)?.partners.map((p) => `- ${p.name} — ${p.feature || "-"}`).join("\n") || "-";
  // [P9f, call 3] A Kern's only core fact is asked by its core block when the call holds that core: no FACT block of its own —
  // [P9h2, A1] unless the redo asks its forward for the rejected core (`from` "core"), which stands in should the core die again.
  const coreAsked = (f: ItemFact) => !redo.some((r) => r.ref === f.id && r.from === "core") && input.coreIds.includes(f.conceptId)
    && soleCoreOf(concepts.get(f.conceptId), unitFacts.filter((x) => x.conceptId === f.conceptId)) === f.id;
  for (const [key, id] of keys.facts) {
    const f = byId.get(id);
    const forms = f && f.teachable && !coreAsked(f) ? cueFormsFor(f, redo.filter((r) => r.ref === id).map((r) => r.form)) : [];
    if (!f || !forms.length || !shown(key)) continue;
    keyMap[key] = id;
    blocks.push(itemBlock("FACT", fieldLines([
      ["FACT", key], ["CONCEPT", concepts.get(f.conceptId)?.name], ["TYPE", f.type], ["TIER", f.tier], ["SUBJECT", f.subject], ["RELATION", f.relation],
      ["VALUE", f.value], ["QUALIFIER", f.qualifier], ...(f.system ? [["SYSTEM", f.system] as [string, string]] : []), ...(f.variant ? [["VARIANT", f.variant] as [string, string]] : []),
      ["KEY_SLOT", f.keySlot], ["FORMS", forms.join(", ")], ["ANCHOR", anchor(f.anchor, f.page)], ["PARTNERS", partners(f.conceptId)], ...rejectedLines(redo, id),
    ])));
  }
  for (const [key, id] of keys.sets) {
    const s = sets.find((x) => x.id === id);
    // A member by its LABEL within the set, as the list draft names it (`askableMembers`, `memberNamesOf`; P8b: empty in
    // the first Abo run, a pronoun after it; P9c: a SUBJECT every member shares names the set, the VALUEs the members).
    // [P9h5, SYS10-8] The members and count are the recall the draft's secret grades (`concept-set-recall.ts › setRecall`): one
    // per position, an ordered list's longest run of consecutive positions when it has a gap (COUNT „-“), no block without one.
    const members = s ? askableMembers(s.members) : [], recall = s ? setRecall(s, members) : null;
    const asked = redo.some((r) => r.ref === id) || !members.some((m) => m.unsuitable.includes("set"));
    if (!s || !recall || recall.members.length < 2 || !asked || !shown(key)) continue;
    keyMap[key] = id;
    const names = memberNamesOf(members);
    blocks.push(itemBlock("SET", fieldLines([
      ["SET", key], ["TITLE", s.name], ["ORDERED", s.ordered ? "yes" : "no"], ["COUNT", recall.complete ? recall.members.length : "-"],
      ["MEMBERS", recall.members.map((r) => names[r.at].label).join(" ; ")], ["ANCHOR", anchor(s.anchor, s.page)], ...rejectedLines(redo, id),
    ])));
  }
  const list = (fs: readonly ItemFact[]) => fs.map((f) => `- [${f.facet}] ${cellLabel(f) ?? f.text} (${pageWord(lang)} ${f.page})`).join("\n");
  for (const [key, id] of keys.units) {
    const c = concepts.get(id);
    if (!c || !shown(key)) continue;
    const mine = unitFacts.filter((f) => f.conceptId === id);
    const study = input.studyIds.includes(id) ? studyFactsOf(mine) : null;
    const core = input.coreIds.includes(id) ? coreAskable(c.kind, coreFactsOf(c.kind, mine)) : [];
    const free = (form: string, fs: readonly ItemFact[]) => redo.some((r) => r.ref === id && r.form === form) || !fs.some((f) => f.unsuitable.includes(form));
    if (study && free("study_brief", study)) blocks.push(itemBlock("STUDY", fieldLines([["STUDY", key], ["NAME", c.name], ["FACTS", list(study)], ...rejectedLines(redo.filter((r) => r.form === "study_brief"), id)])));
    // P9b Must 7, P9d Should 6: every core names what it asks (ASKS, code's words: a two-facet core its facets, any
    // other one an ask per fact, a Theory Kern's onset and timing facts neither asked nor shown); the draft keeps the
    // facets or facts the cue names. [P9h2] A two-facet core's misfit fact is asked by its SUBJECT (K2: run 7's ART
    // „Definition ; Ziel“), a lone claim by SUBJECT + RELATION (K5), and CONCEPT is a core fact's SUBJECT when the
    // unit's name holds a stem of its VALUE (K3, `coreBlockName`: „Antiretrovirale Therapie“, not „… Kombinationstherapie
    // (ART)“ beside „immer Kombinationen“ — rule 6 has the author name CONCEPT, and R23 leaked it).
    const asks = core.length ? coreAsksOf(c.kind, core, c.name, lang) : null;
    if (core.length && free("core", core)) {
      blocks.push(itemBlock("CORE", fieldLines([["CORE", key], ["CONCEPT", coreBlockName(c.name, core)], ["KIND", c.kind], ...(asks ? [["ASKS", asks] as [string, string]] : []), ["FACTS", list(core)],
        ...rejectedLines(redo.filter((r) => r.form === "core"), id)])));
    }
    if ((study && free("study_brief", study)) || (core.length && free("core", core))) keyMap[key] = id;
  }
  if (!blocks.length) throw new NothingToWriteError(`author_quick ${task.key}: keine Karte mehr zu schreiben (Fakten fehlen oder alle Formen sind ungeeignet)`);
  const parts: TeamPart[] = [
    { text: itemBlock("LECTURE", fieldLines([["LECTURE", "L1"], ["TITLE", lecture.title], ["MODULE", lecture.moduleCode || lecture.subjectMain]])) },
    { text: dataBlock("concepts", blocks.join("\n"), lang) },
  ];
  return teamCall(composeTeamSystem(ROLE_STATIC.author_quick.promptKeys, lang), withReminder(parts, ctx, "CUE", lang), keyMap);
}

// §2 Closed author

/** A closed target as its composer and reducer see it: the fact, code's candidates for it (the
 *  input's ids that `candidatesFor` still yields) and the facts they cite. */
export interface ClosedTarget { key: string; input: ClosedTaskInput["targets"][number]; fact: ItemFact; candidates: ReturnType<typeof candidatesFor> }
/** The targets of a closed task still authorable: a single choice keeps ≥ 2 candidates (K-R10), a
 *  statement ≥ 1 allowed basis (`true`, or an allowed candidate code still yields). */
export async function closedTargets(reads: ItemReads, userId: string, input: ClosedTaskInput): Promise<{ targets: ClosedTarget[]; facts: Map<string, ItemFact>; concepts: Map<string, ItemConcept> }> {
  const facts = await reads.facts(userId, input.targets.map((t) => t.factId));
  const contexts = await reads.mutationContexts(userId, facts.filter((f) => f.teachable));
  const cited = new Map(facts.map((f) => [f.id, f]));
  const targets: ClosedTarget[] = [];
  input.targets.forEach((t, i) => {
    const fact = cited.get(t.factId), mctx = contexts.get(t.factId);
    if (!fact || !mctx) return;
    const candidates = candidatesFor(fact, mctx, t.format).filter((c) => t.candidateIds.includes(c.id));
    if (t.format === "sc" && candidates.length < 2) return;
    if (t.format === "statement" && t.basisAllowed?.true === false && !candidates.some((c) => t.basisAllowed?.candidateIds.includes(c.id))) return;
    for (const s of mctx.siblings.concat(mctx.authors ?? [], mctx.set?.members ?? [])) cited.set(s.id, cited.get(s.id) ?? (s as ItemFact));
    targets.push({ key: `C${i + 1}`, input: t, fact, candidates });
  });
  const concepts = new Map((await reads.concepts(userId, [...new Set(targets.map((t) => t.fact.conceptId))])).map((c) => [c.id, c]));
  return { targets, facts: cited, concepts };
}

async function composeClosed(reads: ItemReads, ctx: ComposeContext, task: TaskRecord<ClosedTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, redo = task.input.redo ?? [];
  const only = ctx.onlyKeys?.length ? new Set(ctx.onlyKeys.map(upperKey)) : null;
  const scope = await closedTargets(reads, ctx.userId, task.input);
  const stems = await reads.recentStems(ctx.userId, [...scope.concepts.keys()]);
  const keyMap: Record<string, string> = {};
  const factKey = new Map<string, string>();
  const fk = (id: string) => { if (!factKey.has(id)) { factKey.set(id, `F${factKey.size + 1}`); keyMap[`F${factKey.size}`] = id; } return factKey.get(id) as string; };
  let k = 0;
  const blocks: string[] = [];
  for (const t of scope.targets) {
    if (only && !only.has(t.key)) continue;
    const f = t.fact, c = scope.concepts.get(f.conceptId), own = fk(f.id);
    keyMap[t.key] = f.id;
    const cands = t.candidates.map((x) => {
      keyMap[`K${++k}`] = x.id;
      const src = x.factIds.filter((id) => id !== f.id);
      return { key: `K${k}`, line: `- K${k} ${x.kind}: ${x.value} [${(src.length ? src : [f.id]).map(fk).join(", ")}] — ${x.why}` };
    });
    const allowed = t.input.basisAllowed;
    const basis = t.input.format === "statement" ? [...(allowed?.true !== false ? ["true"] : []), ...cands.filter((x) => allowed?.candidateIds.includes(keyMap[x.key])).map((x) => x.key)] : [];
    blocks.push(itemBlock("TARGET", fieldLines([
      ["TARGET", t.key], ["FORMAT", t.input.format], ["FACT", own], ["TYPE", f.type], ["SUBJECT", f.subject], ["RELATION", f.relation], ["VALUE", f.value],
      ["QUALIFIER", f.qualifier], ...(f.system ? [["SYSTEM", f.system] as [string, string]] : []), ...(f.variant ? [["VARIANT", f.variant] as [string, string]] : []),
      ["KEY_SLOT", f.keySlot], ["TEXT", f.text], ["ANCHOR", `${quoted(f.anchor)} (${pageWord(lang)} ${f.page})`], ["CANDIDATES", cands.map((x) => x.line).join("\n")],
      ["BASIS_ALLOWED", basis.join(", ")], ["PARTNERS", c?.partners.map((p) => `- ${p.name} — ${p.feature || "-"}`).join("\n")],
      ["LAST_STEMS", (stems.get(f.conceptId) ?? []).map((s) => `- ${s}`).join("\n")], ...rejectedLines(redo, f.id),
    ])));
  }
  if (!blocks.length) throw new NothingToWriteError(`author_closed ${task.key}: kein Ziel mehr zu schreiben (Fakten fehlen oder zu wenige Kandidaten)`);
  const parts: TeamPart[] = [{ text: dataBlock("concepts", blocks.join("\n"), lang) }];
  return teamCall(composeTeamSystem(ROLE_STATIC.author_closed.promptKeys, lang), withReminder(parts, ctx, "ITEM", lang), keyMap);
}

// §3 Item check

/** One candidate line of a check call: the lexicon terms with one normalised label, merged. */
export interface CheckCandidate { id: string; label: string; termIds: string[]; ownerIds: string[]; definition: string }
const compactLabel = (s: string) => compactForm(stripLeading(normalizeDe(s)));

/**
 * The candidate list of a candidates call (book §5.3.5): every lexicon term of the keys' slot
 * types, terms with one normalised label merged (a concept and its own fact key are one name), each
 * key's forms (its KEY_ALT too, P8b: a seed term in the request language is the key, never a rival)
 * folded into its own line — a key missing from the lexicon gets a line of its own —,
 * keys first, then the rest up to CANDIDATE_LIST_MAX, in a seeded order. P9b Must 10: a term of
 * the key's own unit (`unit`: its concept and that concept's facts) in another inflection of the
 * key („Leukämie“ beside the key „Leukämien“, `sameTermStem`) is folded into the key's line.
 */
export function checkCandidates(keys: readonly { itemId: string; key: TermKey; definition: string; unit?: readonly string[] }[], lexicon: readonly LexiconTerm[],
  defs: ReadonlyMap<string, string>, seed: string): CheckCandidate[] {
  const types = new Set(keys.map((k) => k.key.slotType));
  const lines = new Map<string, CheckCandidate>();
  const put = (label: string, termId: string, ownerId: string, definition: string) => {
    const c = compactLabel(label);
    if (!c) return;
    const line = lines.get(c) ?? { id: termId, label, termIds: [], ownerIds: [], definition };
    if (!line.termIds.includes(termId)) line.termIds.push(termId);
    if (!line.ownerIds.includes(ownerId)) line.ownerIds.push(ownerId);
    line.definition ||= definition;
    lines.set(c, line);
  };
  const formsOf = (k: TermKey) => [k.label, ...(k.keyAlt ? [k.keyAlt] : []), ...k.accept.map((a) => a.form)];
  for (const k of keys) {
    const forms = new Set(formsOf(k.key).map(compactLabel));
    const own = lexicon.find((t) => t.ownerId === k.key.ownerId || forms.has(compactLabel(t.label)));
    put(k.key.label, own?.id ?? `key:${k.itemId}`, k.key.ownerId, k.definition);
  }
  const keyLines = new Set(lines.keys());
  const ofUnit = (k: (typeof keys)[number], t: LexiconTerm) => !!k.unit?.includes(t.ownerId) && sameTermStem(t.label, k.key.label);
  for (const t of lexicon) {
    if (!types.has(t.slotType)) continue;
    const merged = keys.find((k) => k.key.ownerId === t.ownerId || formsOf(k.key).some((f) => compactLabel(f) === compactLabel(t.label)) || ofUnit(k, t));
    if (merged) { put(merged.key.label, t.id, t.ownerId, ""); continue; }
    if (lines.size >= CANDIDATE_LIST_MAX && !lines.has(compactLabel(t.label))) continue;
    put(t.label, t.id, t.ownerId, defs.get(t.ownerId) ?? "");
  }
  const all = [...lines.entries()];
  return seededOrder([...all.filter(([c]) => keyLines.has(c)), ...all.filter(([c]) => !keyLines.has(c))].slice(0, CANDIDATE_LIST_MAX).map(([, l]) => l), seed, (l) => l.id);
}

/** The letters of a single choice's options for the blind check, seeded by the item id: letter → option index. */
export function optionLetters(itemId: string, count: number): [string, number][] {
  return seededOrder(Array.from({ length: count }, (_, i) => i), `opt|${itemId}`, String).map((index, i) => ["ABCD"[i], index] as [string, number]);
}

async function composeCheck(reads: ItemReads, ctx: ComposeContext, task: TaskRecord<ItemCheckTaskInput>): Promise<ComposedCall> {
  const input = task.input, lang = ctx.language;
  const only = ctx.onlyKeys?.length ? new Set(ctx.onlyKeys.map(upperKey)) : null;
  const stored = new Map((await reads.items(ctx.userId, input.itemIds)).map((i) => [i.id, i]));
  const items = input.itemIds.map((id, i) => ({ key: `Q${i + 1}`, item: stored.get(id) })).filter((x): x is { key: string; item: StoredItem } => !!x.item && (!only || only.has(x.key)));
  if (!items.length) throw new NothingToWriteError(`item_check ${task.key}: keine Frage mehr zu prüfen`);
  const keyMap: Record<string, string> = Object.fromEntries(items.map((x) => [x.key, x.item.id]));
  const head = input.mode === "options" ? `MODE: options\nLENS: ${input.lens ?? "context"}` : `MODE: ${input.mode}`;
  const parts: TeamPart[] = [{ text: head }];
  const context = ({ units, facts }: { units: readonly string[]; facts: readonly { fact: ItemFact; line: string }[] }) => {
    facts.forEach(({ fact: f }, i) => { keyMap[`F${i + 1}`] = f.id; });
    const lines = [...units.map((u, i) => `U${i + 1}: ${u}`), ...facts.map(({ fact: f, line }, i) => `F${i + 1}: ${line} [${pageWord(lang)} ${f.page}]`)];
    return dataBlock("concepts", itemBlock("CONTEXT", lines.join("\n") || "-"), lang);
  };
  if (input.mode === "candidates") {
    // A key's unit: its concept and that concept's facts (their inflected names fold into the key's line).
    const unitFacts = await reads.conceptFacts(ctx.userId, [...new Set(items.flatMap(({ item }) => (item.conceptId ? [item.conceptId] : [])))]);
    const unitOf = (conceptId: string | null) => (conceptId ? [conceptId, ...unitFacts.filter((f) => f.conceptId === conceptId).map((f) => f.id)] : []);
    const keys = items.flatMap(({ item }) => (item.secret?.family === "reverse_cue" ? [{ itemId: item.id, key: item.secret.key, definition: "", unit: unitOf(item.conceptId) }] : []));
    // A night's key re-check spans modules: one list over their lexicons.
    const lexicon = (await Promise.all([...new Set(items.map((x) => x.item.moduleCode))].map((m) => reads.lexicon(ctx.userId, m)))).flatMap((l) => l.terms);
    const lines = checkCandidates(keys, lexicon, new Map(), task.id);
    const owners = lines.flatMap((l) => l.termIds.map((id, i) => ({ id, ownerId: l.ownerIds[Math.min(i, l.ownerIds.length - 1)] })));
    const defs = await reads.definitions(ctx.userId, [
      ...lexicon.filter((t) => owners.some((o) => o.id === t.id)),
      ...keys.map((k): LexiconTerm => ({ id: `key:${k.itemId}`, ownerKind: "fact", ownerId: k.key.ownerId, label: k.key.label, forms: [], slotType: k.key.slotType })),
    ]);
    // A line a concept owns reads that concept's definition — the key's line too, never the fact its cue was written from.
    const conceptOwners = new Set(lexicon.filter((t) => t.ownerKind === "concept").map((t) => t.ownerId));
    lines.forEach((l, i) => {
      l.definition ||= [...l.ownerIds].sort((a, b) => Number(conceptOwners.has(b)) - Number(conceptOwners.has(a))).map((o) => defs.get(o)).find(Boolean) ?? "";
      keyMap[`N${i + 1}`] = l.id;
      for (const o of l.ownerIds) if (keys.some((k) => k.key.ownerId === o)) keyMap[`key:${o}`] = `N${i + 1}`;
    });
    parts.push({ text: dataBlock("candidates", itemBlock("CANDIDATES", lines.map((l, i) => `N${i + 1}: ${l.label} — ${l.definition || "-"}`).join("\n")), lang) });
    const term = input.purpose === "equivalence" && items[0] ? await reads.meantAnswer(ctx.userId, items[0].item.id, input.attemptId) : null;
    if (input.purpose === "equivalence" && !term) throw new Error(`item_check ${task.key}: die Antwort zu „Ich meinte das“ fehlt`);
    const checks = items.map(({ key, item }) => itemBlock("CHECK", fieldLines(term ? [["ITEM", key], ["TERM", term]] : [["ITEM", key], ["CUE", item.text]])));
    parts.push({ text: term ? dataBlock("answer", checks.join("\n"), lang) : checks.join("\n") });
  } else if (input.mode === "solve") {
    parts.push({ text: context(await contextFacts(reads, ctx.userId, items.map((x) => x.item), lang)) });
    parts.push({ text: items.map(({ key, item }) => {
      const steps = item.secret?.family === "chain" ? item.secret.steps.map((s, i) => `${i + 1}. ${s.text}`).join("\n") : null;
      const statement = item.family === "statement";
      return itemBlock("CHECK", fieldLines([["ITEM", key], ["FAMILY", item.family], ["DEPTH", item.depth], ["FORM", item.form], ["TEXT", statement ? "-" : steps ?? item.text], ["STATEMENT", statement ? item.text : "-"]]));
    }).join("\n") });
  } else {
    const facts = input.lens === "world" ? { units: [], facts: [] } : await contextFacts(reads, ctx.userId, items.map((x) => x.item), lang,
      items.flatMap(({ item }) => (item.secret?.family === "single_choice" ? item.secret.options.flatMap((o) => o.factIds) : [])));
    if (input.lens !== "world") parts.push({ text: context(facts) });
    parts.push({ text: items.map(({ key, item }) => {
      const options = item.secret?.family === "single_choice" ? item.secret.options : [];
      const letters = optionLetters(item.id, options.length);
      for (const [l, i] of letters) keyMap[`${key}:${l}`] = String(i);
      return itemBlock("CHECK", fieldLines([["ITEM", key], ["STEM", item.text], ...letters.map(([l, i]) => [l, options[i].text] as [string, string])]));
    }).join("\n") });
  }
  const system = composeTeamSystem(ROLE_STATIC.item_check.promptKeys, lang, { OPERATIONS: COGNITIVE_OPS.join(", ") });
  return teamCall(system, withReminder(parts, ctx, "RESULT", lang), keyMap);
}

// §4 The role IO

export interface ItemsIO {
  quick: TeamRoleIO<QuickTaskInput, QuickReply>;
  closed: TeamRoleIO<ClosedTaskInput, ClosedReply>;
  check: TeamRoleIO<ItemCheckTaskInput, CheckReply>;
}
/** The three item IOs over a set of reads (no `narrow`: the reducers re-ask, see the header). */
export function itemsIO(reads: ItemReads): ItemsIO {
  return {
    quick: { compose: (ctx, task) => composeQuick(reads, ctx, task), parse: (raw, task) => parseQuickReply(raw, task.input) },
    closed: { compose: (ctx, task) => composeClosed(reads, ctx, task), parse: (raw, task) => parseClosedReply(raw, task.input) },
    check: { compose: (ctx, task) => composeCheck(reads, ctx, task), parse: (raw, task) => parseCheckReply(raw, task.input) },
  };
}

const DB_IO = itemsIO(DB_ITEM_READS);
/** author_quick (book §7.8): compose + parse; reducer `team-item-reducers.ts › quickReducer`. */
export const quickIO = DB_IO.quick;
/** author_closed (book §7.10): compose + parse; reducer `› closedReducer`. */
export const closedIO = DB_IO.closed;
/** item_check (book §7.15): compose + parse; reducer `› itemCheckReducer`. */
export const itemCheckIO = DB_IO.check;
