/**
 * The prompt-shaped half of the Konzept-Lernen team engine's graders (docs/concepts-items.md, book
 * §4.4, §5.3.7, §7.16–§7.18, D19, D47): `microIO` (grader_micro, ≤ 8 answers coalesced into one
 * flash call, `splitCoalesced`), `deepIO` (grader_deep and grader_audit — one deep answer, or a
 * whole chain in one call) and `appealIO` (appeal). Their code halves are
 * `src/lib/team/team-grade-reducers.ts`.
 *
 * Code picks what is asked; the model marks elements with quotes and — [owner, 2026-10-23] — gives each
 * answer's VERDICT, which code never overrides. No request ever carries his confidence, a dispute hint or an
 * item's key outside its elements (but a statement's truth, its KEY line, and a list's ORDERED line). His
 * answers, his appeal's reasoning and the slide text go out behind the `concept_team_data` line.
 * Element ids are call-local (E1… per answer or step, in a seeded order for an audit), mapped back
 * by the same deterministic rendering (`shownElements`); answer keys (Q1…) and fact keys (F1…) are
 * the task's keyMap. The grading context (`microEntry`, `deepContext`, `appealContext`) is one
 * reading for the composer and the reducer, so code decides against exactly what the model saw.
 * DB reads sit behind `GradeReads` (`./team-grade-reads.ts`, with the element rendering); the reply
 * parsers are `./team-grade-parse.ts`; suites pass rows of their own.
 */
// SECTIONS (grep "^// §"):
//   §1 Prompt parts · §2 Micro-grader · §3 Deep grader and audit · §4 Appeal · §5 The role IO
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, NewTask, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import type { ItemElement, RubricPart } from "@/lib/concepts/concept-item-types";
import { CORE_FACETS } from "@/lib/concepts/concept-facts";
import { cardText } from "@/lib/concepts/concept-card";
import { typedCardText } from "@/lib/concepts/concept-typed-card";
import type { CitedPage } from "@/lib/concepts/concept-knowledge-store";
import { chainElementId, type AppealReply, type AssignTerms, type GradeMode, type PartnerRef } from "@/lib/concepts/concept-verdicts";
import { mathNotationGradingFor } from "@/lib/prompts/math-prompts";
import { chemNotationGradingFor } from "@/lib/prompts/chem-prompts";
import { pageWord, quoted, type ItemConcept, type ItemFact } from "@/lib/quiz/team-items-reads";
import { composeTeamSystem, dataBlock, fieldLines, itemBlock, teamCall, withReminder, type TeamSystemPart } from "@/lib/quiz/team-prompts";
import {
  CALL_MAX_IMAGES, DB_GRADE_READS, answerOf, cardFactIds, imageShares, shownElements,
  type AppealTaskInput, type DeepTaskInput, type GradeAttempt, type GradeCard, type GradeItem, type GradeLecture, type GradeReads, type GradeSketch,
  type MicroTaskInput, type ShownElement,
} from "@/lib/grading/team-grade-reads";
import { parseAppealReply, parseDeepReply, parseMicroReply, qKey, type DeepReply, type MicroReply } from "@/lib/grading/team-grade-parse";
import { isKeyEvidence, microEntry, type MicroEntry } from "@/lib/grading/team-grade-micro";

// §1 Prompt parts

const imageWord = (language: string) => (language === "english" ? "sketch" : "Skizze");
/** His first `shown` sketches after his answer, each behind its caption („Q3 — Skizze 1“); a line
 *  names those the call's image limit left out. */
function imageParts(q: string, sketches: readonly GradeSketch[], language: string, shown: number = sketches.length): TeamPart[] {
  const left = sketches.length - shown, one = left === 1;
  const cut = left > 0 ? [{ text: language === "english" ? `${q} — ${left} more sketch${one ? "" : "es"} not sent (at most ${CALL_MAX_IMAGES} images per call)`
    : `${q} — ${left} weitere Skizze${one ? "" : "n"} nicht mitgeschickt (höchstens ${CALL_MAX_IMAGES} Bilder je Aufruf)` }] : [];
  return [...sketches.slice(0, shown).flatMap((s, i) => [{ text: `${q} — ${s.label?.trim() || imageWord(language)} ${i + 1}` }, { inlineData: { data: s.data, mimeType: s.mimeType } }]), ...cut];
}
/** Each shown step's image parts within the call's limit (`imageShares`). */
function stepImages(steps: readonly Pick<DeepStep, "q" | "attempt">[], language: string): Map<string, TeamPart[]> {
  const shown = steps.filter((st): st is Pick<DeepStep, "q"> & { q: string; attempt: GradeAttempt } => !!st.q && !!st.attempt);
  const shares = imageShares(shown.map((st) => st.attempt.sketches.length));
  return new Map(shown.map((st, i) => [st.q, imageParts(st.q, st.attempt.sketches, language, shares[i])]));
}
/** The answer block behind the data line (the prompts' ===ANSWER_START=== with its Q). */
const answerPart = (q: string, answer: string, language: string): TeamPart => ({ text: dataBlock("answer", itemBlock("ANSWER", `Q: ${q}\n${answer.trim() || "-"}`), language) });
const partnerLines = (ps: readonly { name: string; feature: string }[]) => ps.map((p) => `- ${p.name} — ${p.feature || "-"}`);
/** A list field: its label, then one line per entry (the prompts' „je Zeile“), „-“ when empty. */
const listField = (label: string, lines: readonly string[]) => `${label}:\n${lines.join("\n") || "-"}`;

// §2 Micro-grader

// A micro answer's entry (`MicroEntry`, `microEntry`, `microElements`): `team-grade-micro.ts`.
/** A micro entry's own lines after Q: TYPE, a list's ORDERED, a statement's KEY — the grade's and [owner, 2026-10-23] its appeal's. */
const typeLines = (e: MicroEntry) => [["TYPE", e.type] as const, ...(e.type === "list" ? [["ORDERED", e.ordered ? "yes" : "no"] as const] : []),
  ...(e.type === "reason" && e.key ? [["KEY", e.key] as const] : [])];

/** The members of a micro call in the order their Q keys run: the lead and its coalesced
 *  siblings, each once, by task id — the composer and `splitCoalesced` number alike. */
export function coalescedMembers<T extends { id: string }>(lead: T, siblings: readonly T[] | null | undefined): T[] {
  const all = [lead, ...(siblings ?? [])];
  return all.filter((t, i) => all.findIndex((x) => x.id === t.id) === i).sort((a, b) => a.id.localeCompare(b.id));
}

/** A micro element's evidence: its fact's anchor and page (a number key's: its Musterlösung quote) — the grade's and the appeal's. */
const evidenceOf = (e: MicroEntry, el: Pick<ShownElement, "factIds">, w: string): string => {
  const f = el.factIds.map((id) => e.facts.get(id)).find((x) => !!x);
  return f ? ` (${quoted(f.anchor)} ${w} ${f.page})` : "";
};

function microBlock(e: MicroEntry, language: string): string {
  const w = pageWord(language);
  const line = (el: ShownElement) => `- ${el.id}${el.core ? " core" : ""}: ${el.text.trim()}${evidenceOf(e, el, w)}`;
  const [type, ...extra] = typeLines(e);
  return itemBlock("ANSWER_ITEM", [fieldLines([["Q", e.q], type, ["CUE", e.cue], ...extra]),
    listField("ELEMENTS", e.shown.map(line)), listField("CONFUSIONS", partnerLines(e.partners))].join("\n"));
}

async function composeMicro(reads: GradeReads, ctx: ComposeContext, task: TaskRecord<MicroTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language;
  const members = coalescedMembers(task, ctx.coalesced as TaskRecord<MicroTaskInput>[] | null);
  const keyMap: Record<string, string> = {};
  const parts: TeamPart[] = [];
  for (const [i, m] of members.entries()) {
    const e = await microEntry(reads, ctx.userId, { ...m.input, taskId: m.id }, `Q${i + 1}`, lang);
    if (!e?.shown.length) continue;
    keyMap[e.q] = e.attempt.id;
    parts.push({ text: microBlock(e, lang) }, answerPart(e.q, e.answer, lang), ...imageParts(e.q, e.attempt.sketches, lang));
  }
  if (!parts.length) throw new Error(`grader_micro ${task.key}: keine offene Antwort mehr zu bewerten`);
  return teamCall(composeTeamSystem(ROLE_STATIC.grader_micro.promptKeys, lang), withReminder(parts, ctx, "GRADE", lang), keyMap);
}

// §3 Deep grader and audit

/** One graded step (a single deep answer is Q1 alone); `attempt` null = a chain step he never
 *  reached (a regraded unfinished chain): code grades it as unanswered, it is never shown. */
export interface DeepStep { q: string | null; stepId: string | null; question: string; elements: ItemElement[]; shown: ShownElement[]; attempt: GradeAttempt | null; answer: string }
export interface DeepContext {
  main: GradeAttempt; attempts: GradeAttempt[]; item: GradeItem; concept: ItemConcept | null; lecture: GradeLecture | null; steps: DeepStep[];
  /** Element and card facts, with their call-local keys (F1…). */
  facts: Map<string, ItemFact>; factKeys: Map<string, string>; card: GradeCard | null; partnerCards: { name: string; card: GradeCard | null }[];
  pages: CitedPage[]; partners: PartnerRef[]; assign: AssignTerms | null; ruleOut: { id: string; name: string } | null; system: string | null;
  rubric: RubricPart[] | null; mode: GradeMode; chem: boolean;
}
/** Partner cards shown in full at most. */
const PARTNER_CARDS_MAX = 3;

/**
 * The deep grading context (book §5.3.7 „Deep grader“) of a grade or an audit task: the answer
 * (a chain: its step answers, `input.chain` or the Runde's), the item, the card at the revision he
 * answered against, its partners' cards, the cited pages (≤ 4 × 2,500 chars, trimmed around the
 * anchors), the lexicon terms the `assign` element is decided by, the rule-out partner. `audit`
 * shuffles the elements (seeded by the attempt); `elements` replace a single answer's (an appeal's micro entry's, `appealContext`).
 * Null when the answer or item is gone.
 */
export async function deepContext(reads: GradeReads, userId: string, input: DeepTaskInput, opts: { audit?: boolean; elements?: ItemElement[] } = {}): Promise<DeepContext | null> {
  const [main] = await reads.attempts(userId, [input.attemptId]);
  const item = main ? await reads.item(userId, main.itemId) : null;
  if (!main || !item?.secret) return null;
  const s = item.secret;
  const seed = opts.audit ? main.id : null;
  let steps: DeepStep[];
  let attempts: GradeAttempt[] = [main];
  if (s.family === "chain") {
    attempts = input.chain?.length ? await reads.attempts(userId, input.chain) : await reads.chainSteps(userId, main);
    if (!attempts.some((a) => a.id === main.id)) attempts.push(main);
    let n = 0;
    steps = s.steps.map((st) => {
      const a = attempts.find((x) => x.stepId === st.id) ?? null;
      return { q: a ? `Q${++n}` : null, stepId: st.id, question: st.text, elements: st.elements, shown: shownElements(st.elements, seed && `${seed}|${st.id}`), attempt: a, answer: a ? answerOf(a, item.family, "") : "" };
    });
  } else {
    const elements = opts.elements ?? ("elements" in s ? s.elements : []);
    steps = [{ q: "Q1", stepId: null, question: item.text, elements, shown: shownElements(elements, seed), attempt: main, answer: answerOf(main, item.family, "") }];
  }
  const all = steps.flatMap((st) => st.elements);
  const rubric = s.family === "integration" ? s.rubric : null;
  const concepts = item.conceptId ? await reads.concepts(userId, [item.conceptId]) : [];
  const concept = concepts[0] ?? null;
  const ruleOutId = s.family === "deep" ? s.ruleOut : null;
  const partnerIds = [...new Set([...(ruleOutId ? [ruleOutId] : []), ...(concept?.partners.map((p) => p.id) ?? [])])].slice(0, PARTNER_CARDS_MAX + (ruleOutId ? 1 : 0));
  const [card, partnerRows, lecture, lexicon, chem] = await Promise.all([
    item.conceptId ? reads.card(userId, item.conceptId, main.cardRev ?? item.cardRev) : Promise.resolve(null),
    reads.concepts(userId, partnerIds), item.lectureId ? reads.lecture(userId, item.lectureId) : Promise.resolve(null),
    reads.lexicon(userId, item.moduleCode), reads.chem(userId),
  ]);
  const partnerConcepts = [...partnerRows].sort((x, y) => partnerIds.indexOf(x.id) - partnerIds.indexOf(y.id));   // the rule-out partner first
  const cardFacts = card?.kind === "typed" ? cardFactIds(card.card) : [];
  // a calculation's Musterlösung quotes (an appeal's micro elements) are no fact
  const elementFacts = [...new Set([...all.flatMap((e) => e.factIds), ...(rubric ?? []).flatMap((r) => r.factIds)])].filter((id) => !isKeyEvidence(id));
  const facts = new Map((await reads.facts(userId, [...new Set([...elementFacts, ...cardFacts])])).map((f) => [f.id, f]));
  const factKeys = new Map<string, string>();
  for (const id of [...elementFacts, ...cardFacts]) if (!factKeys.has(id)) factKeys.set(id, `F${factKeys.size + 1}`);
  const partnerCards = await Promise.all(partnerConcepts.slice(0, PARTNER_CARDS_MAX).map(async (p) => ({ name: p.name, card: await reads.card(userId, p.id, null) })));
  const terms = lexicon.terms;
  const own = item.conceptId ? terms.find((t) => t.ownerKind === "concept" && t.ownerId === item.conceptId) ?? null : null;
  const ruleOutConcept = ruleOutId ? partnerConcepts.find((p) => p.id === ruleOutId) : undefined;
  return {
    main, attempts, item, concept, lecture, steps, facts, factKeys, card, partnerCards,
    // The elements' pages first, then the core facets' (book §5.3.7: ≤ 4 pages, trimmed around the anchors).
    pages: await reads.citedPages(userId, [...new Set([...elementFacts, ...(card?.kind === "typed" ? card.card.facets.filter((f) => CORE_FACETS[card.card.kind].includes(f.facet)).flatMap((f) => f.factIds) : [])])]),
    partners: partnerConcepts.map((p) => ({ id: p.id, names: [p.name, ...terms.filter((t) => t.ownerKind === "concept" && t.ownerId === p.id).flatMap((t) => [t.label, ...t.forms])] })),
    assign: own ? { concept: own, others: terms.filter((t) => t.slotType === own.slotType && t.id !== own.id) } : null,
    ruleOut: ruleOutId ? { id: ruleOutId, name: ruleOutConcept?.name ?? ruleOutId } : null,
    system: elementFacts.map((id) => facts.get(id)?.system).find((x): x is NonNullable<typeof x> => !!x) ?? null,
    rubric, mode: item.gradingMode, chem,
  };
}

/** A card as a grading call reads it (grader mode, facts keyed F…). */
function cardBody(card: GradeCard | null, mode: "grader" | "partner", language: string, keys?: ReadonlyMap<string, string>): string {
  if (!card) return "-";
  return card.kind === "typed" ? typedCardText(card.card, card.facts, mode, language, keys) : cardText(card.name, card.card, { partner: mode === "partner" });
}
function elementLine(e: ShownElement, keys: ReadonlyMap<string, string>): string {
  const cite = e.factIds.map((id) => keys.get(id)).filter(Boolean);
  const ref = cite.length ? ` [${cite.join(", ")}]` : "";
  const label = e.kind === "fact" || e.kind === "legacy" ? (e.core ? "core" : "") : `${e.core && e.kind === "reasoning" ? "core " : ""}${e.kind}`;
  return `- ${e.id}${ref}${label ? ` ${label}` : ""}: ${e.text.trim()}`;
}
/** The system instruction of a deep or audit call: the grade prompt, the notation (chem with the
 *  grant, else maths) addendum, the language (book §4.4). */
export function deepSystem(key: "concept_deep_grade" | "concept_appeal", language: string, g: Pick<DeepContext, "chem">): string {
  const parts: TeamSystemPart[] = [key, { text: g.chem ? chemNotationGradingFor(language) : mathNotationGradingFor(language) }];
  return composeTeamSystem([...parts, "concept_language"], language);
}

async function composeDeep(reads: GradeReads, ctx: ComposeContext, task: TaskRecord<DeepTaskInput>, audit: boolean): Promise<ComposedCall> {
  const lang = ctx.language, w = pageWord(lang);
  const g = await deepContext(reads, ctx.userId, task.input, { audit });
  if (!g) throw new Error(`${task.role} ${task.key}: Antwort oder Aufgabe nicht mehr da`);
  const keyMap: Record<string, string> = Object.fromEntries([...g.factKeys].map(([id, k]) => [k, id]));
  const facts = [...g.factKeys].flatMap(([id, k]) => { const f = g.facts.get(id); return f ? [`${k} [${w} ${f.page}]: ${f.text} — ${quoted(f.anchor)}`] : []; });
  const parts: TeamPart[] = [
    { text: itemBlock("LECTURE", fieldLines([["TITLE", g.lecture?.title], ["SUMMARY", g.lecture?.summary], ["NOTATION", g.lecture?.notation]])) },
    { text: itemBlock("TASK", fieldLines([
      ["CONCEPT", g.concept?.name], ["KIND", g.item.cardKind ?? g.concept?.kind], ["DEPTH", g.item.family === "integration" ? null : g.item.depth], ["FORM", g.item.form],
      ["OPERATION", g.item.operation], ["RULE_OUT", g.ruleOut?.name], ["SYSTEM", g.system],
    ])) },
    { text: [itemBlock("CARD", cardBody(g.card, "grader", lang, g.factKeys)), itemBlock("FACTS", facts.join("\n") || "-"),
      itemBlock("PARTNER_CARDS", g.partnerCards.map((p) => cardBody(p.card, "partner", lang)).join("\n\n") || "-")].join("\n") },
    { text: dataBlock("page", itemBlock("PAGES", g.pages.map((p) => `[${w} ${p.page}] ${p.title}\n${p.text}`).join("\n\n") || "-"), lang) },
  ];
  const images = stepImages(g.steps, lang);
  for (const st of g.steps) {
    if (!st.q || !st.attempt) continue;
    keyMap[st.q] = st.attempt.id;
    const rubric = (g.rubric ?? []).map((r) => `- ${r.id} (${r.points}): ${r.earns}${r.factIds.length ? ` [${r.factIds.map((id) => g.factKeys.get(id)).filter(Boolean).join(", ")}]` : ""}`);
    parts.push({ text: itemBlock("STEP", [fieldLines([["Q", st.q], ["QUESTION", st.question]]), listField("ELEMENTS", st.shown.map((e) => elementLine(e, g.factKeys))), ...(rubric.length ? [listField("RUBRIC", rubric)] : [])].join("\n")) });
    parts.push(answerPart(st.q, st.answer, lang), ...(images.get(st.q) ?? []));
  }
  return teamCall(deepSystem("concept_deep_grade", lang, g), withReminder(parts, ctx, "ASSESSMENT", lang), keyMap);
}

// §4 Appeal

/** His answers the appeal re-marks (a chain: every step's element, numbered E1… across steps). */
export interface AppealContext { deep: DeepContext; appealed: GradeAttempt; argument: string; elements: ShownElement[]; micro: MicroEntry | null }
const DEEPISH: ReadonlySet<string> = new Set(["deep", "chain", "integration"]);
/** Neighbouring pages the appeal shows around each cited page, and the pages shown at most. */
const APPEAL_PAGE_SPREAD = 1;
const APPEAL_PAGES_MAX = 6;

/** The appeal's context: the appealed attempt, the stored grade's attempt (a chain: its last
 *  step), its elements — step-qualified for a chain (`chainElementId`) and numbered E1… across
 *  the chain — and, for a micro-graded answer, its micro entry, whose elements (a key, a list's members, a calculation's keys:
 *  [owner, 2026-10-23]) are Q1's, so their facts are keyed and their pages cited as in its grade. */
export async function appealContext(reads: GradeReads, userId: string, input: AppealTaskInput, language: string): Promise<AppealContext | null> {
  const [appealed] = await reads.attempts(userId, [input.attemptId]);
  const item = appealed ? await reads.item(userId, appealed.itemId) : null;
  if (!appealed || !item) return null;
  const main = item.family === "chain" ? (await reads.chainSteps(userId, appealed)).slice(-1)[0] ?? appealed : appealed;
  const micro = DEEPISH.has(item.family) ? null
    : await microEntry(reads, userId, { attemptId: main.id, taskId: "" }, "Q1", language, { anyStatus: true });
  const deep = await deepContext(reads, userId, { attemptId: main.id }, { elements: micro?.elements });
  if (!deep) return null;
  const qualified = item.family === "chain" ? deep.steps.flatMap((st) => st.elements.map((e) => ({ ...e, id: chainElementId(st.stepId ?? "", e.id) }))) : deep.steps[0]?.elements ?? [];
  return { deep, appealed, argument: (appealed.appealText ?? "").trim(), elements: shownElements(micro ? micro.elements : qualified), micro };
}

async function composeAppeal(reads: GradeReads, ctx: ComposeContext, task: TaskRecord<AppealTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, w = pageWord(lang);
  const x = await appealContext(reads, ctx.userId, task.input, lang);
  if (!x || !x.argument) throw new Error(`appeal ${task.key}: Antwort, Aufgabe oder Begründung nicht mehr da`);
  const { deep: g, micro } = x;
  const chain = g.item.family === "chain";
  const keyMap: Record<string, string> = Object.fromEntries([...g.factKeys].map(([id, k]) => [k, id]));
  for (const e of x.elements) keyMap[e.id] = e.original;
  const stored = new Map(g.main.elements.map((m) => [m.id, m]));
  const stepOf = (orig: string) => (chain ? g.steps.find((st) => orig.startsWith(`${st.stepId}:`))?.q ?? null : null);
  const gradeLines = x.elements.map((e) => {
    const m = stored.get(e.original);
    const mark = m && m.mark !== "absent" && m.verified && m.quote ? `${m.mark} | "${m.quote}"` : "absent";
    const step = stepOf(e.original);
    return `- ${step ? `${step} · ` : ""}${e.id}${e.core ? " core" : ""}: ${e.text.trim()}${micro ? evidenceOf(micro, e, w) : ""} — ${mark}`;
  });
  const coreGap = g.main.coreGap && g.main.coreGapQuote ? `yes | "${g.main.coreGapQuote}" | ${g.main.coreGapNote ?? ""}`.trim() : "no";
  const question = chain ? g.steps.map((st, i) => `Q${i + 1}: ${st.question}`).join("\n") : g.item.text;
  const answer = micro ? micro.answer : chain ? g.steps.map((st, i) => `Q${i + 1}: ${st.answer.trim() || "-"}`).join("\n") : g.steps[0]?.answer ?? "";
  const pageText = await appealPages(reads, ctx.userId, g);
  const parts: TeamPart[] = [
    { text: itemBlock("QUESTION", fieldLines([
      ["FAMILY", g.item.family], ["DEPTH", g.item.depth], ["FORM", g.item.form], ["RULE_OUT", g.ruleOut?.name], ["SYSTEM", g.system], ...(micro ? typeLines(micro) : []), ["QUESTION", question],
    ])) },
    { text: itemBlock("GRADE", [gradeLines.join("\n") || "-", fieldLines([
      ["RESULT", g.main.verdict], ["MASTERY", micro ? null : g.main.mastery], ["RECALL", micro ? null : g.main.recall], ["OP", micro ? null : g.main.op],
      ["CORE_GAP", micro ? null : coreGap], ["FEEDBACK", g.main.feedback],
    ])].join("\n")) },
    { text: itemBlock("CARD", cardBody(g.card, "grader", lang, g.factKeys)) },
    { text: dataBlock("page", itemBlock("PAGES", pageText.map((p) => `[${w} ${p.page}] ${p.text}`).join("\n\n") || "-"), lang) },
    { text: dataBlock("answer", itemBlock("ANSWER", answer || "-"), lang) },
    ...[...stepImages(chain ? g.steps : g.steps.slice(0, 1), lang).values()].flat(),
    { text: dataBlock("argument", itemBlock("ARGUMENT", x.argument), lang) },
  ];
  return teamCall(deepSystem("concept_appeal", lang, g), withReminder(parts, ctx, "APPEAL", lang), keyMap);
}

/** The appeal's pages in full (book §5.3.7 „Appeal“): every cited page with its neighbours (±1),
 *  from the upload's page text, at most APPEAL_PAGES_MAX — what PAGE_SUPPORT is checked against. */
export async function appealPages(reads: GradeReads, userId: string, g: DeepContext): Promise<{ page: number; text: string }[]> {
  const cited = [...new Set(g.steps.flatMap((st) => st.elements.flatMap((e) => e.factIds)))].map((id) => g.facts.get(id)).filter((f): f is ItemFact => !!f?.sourceId);
  const out: { page: number; text: string }[] = [];
  for (const source of [...new Set(cited.map((f) => f.sourceId as string))]) {
    const around = (p: number) => Array.from({ length: 2 * APPEAL_PAGE_SPREAD + 1 }, (_, i) => p - APPEAL_PAGE_SPREAD + i);
    const pages = [...new Set(cited.filter((f) => f.sourceId === source).flatMap((f) => around(f.page)))].filter((p) => p >= 1).sort((a, b) => a - b);
    const texts = await reads.pageTexts(userId, source, pages);
    for (const p of pages) { const t = texts.get(p); if (t && out.length < APPEAL_PAGES_MAX) out.push({ page: p, text: t }); }
  }
  return out.length ? out : g.pages.map((p) => ({ page: p.page, text: p.text }));
}

// §5 The role IO

/** A deep task's Q keys: a chain's answered steps (`input.chain`), else Q1; a `:r1` the ones it asks. */
function deepExpected(task: TaskRecord<DeepTaskInput>): string[] {
  const only = (task.input as { onlyKeys?: unknown }).onlyKeys;
  if (Array.isArray(only) && only.length) return only.map((k) => qKey(String(k)));
  return Array.from({ length: Math.max(1, task.input.chain?.length ?? 1) }, (_, i) => `Q${i + 1}`);
}

/**
 * Each coalesced member's share of one micro reply (D19): members numbered as the composer
 * numbered them (`coalescedMembers`); a member whose GRADE block is missing gets no share (the
 * executor requeues it alone). The share carries every block, so the reducer can take its own by
 * the saved keyMap should a recovery have shifted the positional key.
 */
export function splitCoalesced(parsed: MicroReply, lead: TaskRecord<MicroTaskInput>, siblings: readonly TaskRecord<MicroTaskInput>[]): Map<string, MicroReply> {
  const out = new Map<string, MicroReply>();
  coalescedMembers(lead, siblings).forEach((m, i) => {
    const q = `Q${i + 1}`;
    if (parsed.grades.some((g) => g.q === q)) out.set(m.id, { grades: parsed.grades, q });
  });
  return out;
}

export interface GradeIO {
  micro: TeamRoleIO<MicroTaskInput, MicroReply>;
  deep: TeamRoleIO<DeepTaskInput, DeepReply>;
  audit: TeamRoleIO<DeepTaskInput, DeepReply>;
  appeal: TeamRoleIO<AppealTaskInput, AppealReply>;
}
/** The graders' IOs over a set of reads. A chain's missing steps are asked once more (`narrow`). */
export function gradeIO(reads: GradeReads): GradeIO {
  const narrow = (task: TaskRecord<DeepTaskInput>): NewTask<DeepTaskInput> => ({ key: task.key, role: task.role, priorityClass: task.priorityClass, priority: task.priority, input: { ...task.input } });
  return {
    micro: { compose: (ctx, task) => composeMicro(reads, ctx, task), parse: (raw) => parseMicroReply(raw), splitCoalesced },
    deep: { compose: (ctx, task) => composeDeep(reads, ctx, task, false), parse: (raw, task) => parseDeepReply(raw, deepExpected(task)), narrow },
    audit: { compose: (ctx, task) => composeDeep(reads, ctx, task, true), parse: (raw, task) => parseDeepReply(raw, deepExpected(task)), narrow },
    appeal: { compose: (ctx, task) => composeAppeal(reads, ctx, task), parse: (raw) => parseAppealReply(raw) },
  };
}

const DB_IO = gradeIO(DB_GRADE_READS);
/** grader_micro (book §7.16): compose + parse + `splitCoalesced`; reducer `team-grade-reducers.ts › microReducer`. */
export const microIO = DB_IO.micro;
/** grader_deep (book §7.17): compose + parse + `narrow`; reducer `› deepReducer`. */
export const deepIO = DB_IO.deep;
/** grader_audit (the same prompt, elements shuffled): reducer `› auditReducer`. */
export const auditIO = DB_IO.audit;
/** appeal (book §7.18): compose + parse; reducer `› appealReducer`. */
export const appealIO = DB_IO.appeal;
