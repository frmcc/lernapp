/**
 * The prompt-shaped half of the Konzept-Lernen team engine's weekly integrator (docs/concepts-items.md, book §4.4
 * author_integration, §4.6 week, §5.3.1 integration, §7.14, D66, K-I1): `integratorIO` (author_integration) asks one
 * module's ≤ `CONCEPT_POLICY.weekly.itemsPerModule` connection tasks a week over the pairs of its graph. It composes one call
 * from the task's refs (`IntegratorTaskInput`, enqueued by `src/lib/team/team-week.ts › planWeekModule`) and the current
 * database, and parses the reply (`team-integrator-parse.ts › parseIntegratorReply`); its code half is
 * `src/lib/team/team-integrator-reducer.ts › integratorReducer`.
 *
 * Code picks what is asked, the model only words it: the pairs (`src/lib/concepts/concept-integration.ts ›
 * pickIntegrationPairs` over his usable edges with an end in the module — every active edge before a proposed one, the least
 * used first), the nodes (the pairs' ends, each with ≤ `INTEGRATOR_NODE_FACTS` teachable, unmuted facts, core facets first)
 * and the forms (`› integrationForms`: the module's open format, its recent forms, WANT). Blocks behind one
 * `concept_team_data` line: MODULE (his name for it, never a derived „S:“ key), PAIRS (P#), NODES (N# cards with their F#
 * facts), WANT (form counts, OPEN_FORMAT) and PREVIOUS (the module's latest texts) — call-local keys P#, N#, F# saved as
 * the task's keyMap. No pair → the compose throws (the executor fails the task; its reducer degrades). The IO never narrows:
 * a WANT the reply leaves open waits for the next week.
 */
import { prisma } from "@/lib/db";
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, IntegratorTaskInput, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { CARD_KINDS, CORE_FACETS, isTeachable, moduleCodeOf, type AnchorLevel, type CardKind, type EdgeBasis, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import type { IntegrationForm } from "@/lib/concepts/concept-item-contract";
import { INTEGRATION_FORMS, INTEGRATION_PAIR_TYPES, integrationForms, isUsablePair, pickIntegrationPairs, type PairEdge } from "@/lib/concepts/concept-integration";
import { lectureInfo } from "@/lib/concepts/concept-item-views";
import { moduleLabel } from "@/lib/concepts/concept-labels";
import { composeTeamSystem, dataBlock, fieldLines, itemBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";
import { parseIntegratorReply, type IntegratorReply } from "@/lib/quiz/team-integrator-parse";

// SECTIONS (grep "^// §"):
//   §1 The scope · §2 Reads from the database · §3 Compose · §4 The role IO

// §1 The scope

/** Teachable facts a node card shows at most (core facets first). */
export const INTEGRATOR_NODE_FACTS = 8;
/** The module's latest integration texts PREVIOUS shows (and the near-duplicate check reads). */
export const INTEGRATOR_PREVIOUS_MAX = 6;
/** A pair's NOTE is cut to this many characters. */
const NOTE_CHARS = 300;
/** Why plan_week retires an item no one answered (`team-week.ts`): an expired item still used its pair. */
export const INTEGRATION_EXPIRED = "integration_expired";

/** A usable pair edge with what its PAIRS line shows: its NOTE (prediction, feature or why) and the facts it cites. */
export interface ScopePair extends PairEdge { note: string; factIds: string[] }
export interface ScopeFact { id: string; text: string; type: string; status: string; facet: string }
export interface ScopeNode {
  id: string; name: string; kind: CardKind | null; kern: boolean; moduleCode: string;
  /** The module's name (`subjectMain`): a node of another module is labelled with it, never with a derived code. */
  subjectMain: string;
  lectureNo: number;
  /** ≤ `INTEGRATOR_NODE_FACTS` teachable, unmuted facts, core facets first, then those its pairs cite, then page order. */
  facts: ScopeFact[];
}
/** What one integrator call reads (every read scoped to the user). */
export interface IntegrationScope {
  /** His name for the module (profile or lecture code with its subject name; never an „S:“ key). */
  moduleLabel: string;
  /** His usable pair edges (`isUsablePair`; both ends built and unmerged; an end in the task's module). */
  pairs: ScopePair[];
  /** Every end of those pairs. */
  nodes: ScopeNode[];
  /** Edge id → integration items of his that rested on it (`ConceptItem.targets.edges`). */
  used: ReadonlyMap<string, number>;
  /** The forms of the module's latest integration items (newest first). */
  recentForms: IntegrationForm[];
  /** ≤ `INTEGRATOR_PREVIOUS_MAX` latest texts of the module's integration items (newest first). */
  previous: string[];
}
export interface IntegratorReads { scope(userId: string, input: IntegratorTaskInput): Promise<IntegrationScope> }

/** An integration item's targets, as stored (`ItemTargets`; only `edges` is read here). */
const edgesOfTargets = (json: string): string[] => {
  try { const t = JSON.parse(json) as { edges?: unknown }; return Array.isArray(t.edges) ? t.edges.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
};
/** One line of a stored text: its lines trimmed and joined by one space (no pattern over a whitespace run). */
const oneLine = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean).join(" ");
/** An item that reached him or expired unanswered (a draft the checks refused never served: its pair is not used up). */
const servedItem = (i: { status: string; rejectReason: string | null }) => i.status !== "retired" || i.rejectReason === INTEGRATION_EXPIRED;
/** The dedupe prefix of this week's items of the module (`concept-integration.ts › integrationDedupeKey`): a re-run of the
 *  same week never reads its own drafts as earlier ones. */
const weekPrefix = (input: Pick<IntegratorTaskInput, "week" | "moduleCode">) => `int:${input.week}:${input.moduleCode}:`;

// §2 Reads from the database

const asKind = (v: string | null): CardKind | null => ((CARD_KINDS as readonly string[]).includes(v ?? "") ? (v as CardKind) : null);
const codeOf = (c: { moduleCode: string; subjectMain: string }) => c.moduleCode || moduleCodeOf(c.subjectMain);
/** A pair's NOTE: a rival's prediction, else the edge's feature, else its why; one line, ≤ NOTE_CHARS. */
function noteOf(e: { type: string; prediction: string; feature: string; why: string }): string {
  const t = oneLine((e.type === "RIVAL_OF" && e.prediction.trim()) || e.feature.trim() || e.why.trim());
  return t.length <= NOTE_CHARS ? t : `${t.slice(0, NOTE_CHARS - 1).trimEnd()}…`;
}
const idList = (json: string): string[] => {
  try { const v = JSON.parse(json) as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
};

async function dbScope(userId: string, input: IntegratorTaskInput): Promise<IntegrationScope> {
  // the module's built, unmerged concepts: its code, or (a row whose code is not filled yet) the code its subject derives
  const own = await prisma.concept.findMany({
    where: { userId, moduleCode: { in: [input.moduleCode, ""] }, buildState: "built", mergedIntoId: null }, select: { id: true, moduleCode: true, subjectMain: true },
  });
  const ownIds = own.filter((c) => codeOf(c) === input.moduleCode).map((c) => c.id);
  const [edges, profile, items] = await Promise.all([
    ownIds.length ? prisma.conceptEdge.findMany({
      where: { userId, status: { in: ["active", "proposed"] }, type: { in: [...INTEGRATION_PAIR_TYPES] }, OR: [{ fromId: { in: ownIds } }, { toId: { in: ownIds } }] },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, fromId: true, toId: true, type: true, basis: true, status: true, feature: true, prediction: true, why: true, factIds: true, createdAt: true },
    }) : Promise.resolve([]),
    prisma.conceptModuleProfile.findFirst({ where: { userId, semester: input.semester, subjectMain: input.subjectMain }, orderBy: { teil: "asc" }, select: { moduleCode: true } }),
    prisma.conceptItem.findMany({
      where: { userId, family: "integration" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { text: true, form: true, targets: true, moduleCode: true, dedupeKey: true, status: true, rejectReason: true },
    }),
  ]);
  const endIds = [...new Set(edges.flatMap((e) => [e.fromId, e.toId]))];
  const ends = endIds.length ? await prisma.concept.findMany({
    where: { userId, id: { in: endIds }, buildState: "built", mergedIntoId: null },
    select: { id: true, name: true, cardKind: true, kern: true, moduleCode: true, subjectMain: true, lectureId: true },
  }) : [];
  const endById = new Map(ends.map((c) => [c.id, c]));
  const pairs: ScopePair[] = edges.flatMap((e) => {
    const a = endById.get(e.fromId), b = endById.get(e.toId);
    if (!a || !b || e.fromId === e.toId || !isUsablePair(e)) return [];
    return [{
      id: e.id, type: e.type as PairEdge["type"], basis: e.basis as EdgeBasis, status: e.status as PairEdge["status"], fromId: a.id, toId: b.id,
      fromLectureId: a.lectureId, toLectureId: b.lectureId, fromModule: codeOf(a), toModule: codeOf(b), createdAt: e.createdAt.getTime(),
      note: noteOf(e), factIds: idList(e.factIds),
    }];
  });
  const nodeIds = [...new Set(pairs.flatMap((p) => [p.fromId, p.toId]))];
  const [facts, lectures] = await Promise.all([
    nodeIds.length ? prisma.conceptFact.findMany({
      where: { userId, conceptId: { in: nodeIds }, muted: false, status: { in: ["verified", "anchored"] } },
      orderBy: [{ page: "asc" }, { ordinal: "asc" }, { id: "asc" }],
      select: { id: true, conceptId: true, text: true, type: true, status: true, facet: true, match: true, framed: true, risk: true },
    }) : Promise.resolve([]),
    lectureInfo(userId, nodeIds.map((id) => endById.get(id)?.lectureId ?? "")),
  ]);
  const cited = new Set(pairs.flatMap((p) => p.factIds));
  const nodes: ScopeNode[] = nodeIds.map((id) => {
    const c = endById.get(id) as (typeof ends)[number];
    const kind = asKind(c.cardKind), core = new Set(kind ? CORE_FACETS[kind] : []);
    const rank = (f: { facet: string; id: string }) => (core.has(f.facet) ? 0 : cited.has(f.id) ? 1 : 2);
    const teachable = facts.filter((f) => f.conceptId === id && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk }));
    const shown = teachable.map((f, i) => ({ f, i })).sort((x, y) => rank(x.f) - rank(y.f) || x.i - y.i).slice(0, INTEGRATOR_NODE_FACTS)
      .map(({ f }) => ({ id: f.id, text: f.text, type: f.type, status: f.status, facet: f.facet }));
    return { id, name: c.name, kind, kern: c.kern, moduleCode: codeOf(c), subjectMain: c.subjectMain, lectureNo: lectures.get(c.lectureId)?.no ?? 0, facts: shown };
  });
  const served = items.filter((i) => servedItem(i) && !i.dedupeKey.startsWith(weekPrefix(input)));
  const used = new Map<string, number>();
  for (const i of served) for (const e of new Set(edgesOfTargets(i.targets))) used.set(e, (used.get(e) ?? 0) + 1);
  const latest = served.filter((i) => i.moduleCode === input.moduleCode).slice(0, INTEGRATOR_PREVIOUS_MAX);
  const label = moduleLabel(profile?.moduleCode || input.moduleCode, input.subjectMain) || input.subjectMain.trim() || "-";
  return {
    moduleLabel: label, pairs, nodes, used,
    recentForms: latest.flatMap((i) => (INTEGRATION_FORMS as readonly string[]).includes(i.form ?? "") ? [i.form as IntegrationForm] : []),
    previous: latest.map((i) => i.text),
  };
}

/** The integrator's reads on the app's database. */
export const DB_INTEGRATOR_READS: IntegratorReads = { scope: dbScope };

// §3 Compose

/** Call-local keys by prefix (P1, N1, F1 …): one per row, in first-use order, written to the keyMap. */
function callKeys(keyMap: Record<string, string>): (prefix: string, id: string) => string {
  const seen = new Map<string, string>(), count = new Map<string, number>();
  return (prefix, id) => {
    const at = `${prefix}|${id}`;
    if (!seen.has(at)) { const n = (count.get(prefix) ?? 0) + 1; count.set(prefix, n); seen.set(at, `${prefix}${n}`); keyMap[`${prefix}${n}`] = id; }
    return seen.get(at) as string;
  };
}

/** WANT as the call shows it: each form with its count, in the order code asked them („duel 1, case 1“). */
export function wantLine(forms: readonly IntegrationForm[]): string {
  const counts = new Map<IntegrationForm, number>();
  for (const f of forms) counts.set(f, (counts.get(f) ?? 0) + 1);
  return [...counts].map(([f, n]) => `${f} ${n}`).join(", ");
}

async function composeIntegrator(reads: IntegratorReads, ctx: ComposeContext, task: TaskRecord<IntegratorTaskInput>): Promise<ComposedCall> {
  const input = task.input, lang = ctx.language;
  const scope = await reads.scope(ctx.userId, input);
  const nodeById = new Map(scope.nodes.map((n) => [n.id, n]));
  const pairById = new Map(scope.pairs.map((p) => [p.id, p]));
  const pairs = pickIntegrationPairs(scope.pairs.filter((p) => nodeById.has(p.fromId) && nodeById.has(p.toId)), scope.used)
    .map((p) => pairById.get(p.id) as ScopePair);
  if (!pairs.length) throw new Error(`author_integration ${task.key}: kein nutzbares Paar im Modul „${scope.moduleLabel}“`);
  const forms = integrationForms(pairs, (id) => nodeById.get(id)?.kind ?? null, input.openFormat, scope.recentForms, input.want);
  const keyMap: Record<string, string> = {};
  const key = callKeys(keyMap);
  // nodes in pair order (A, then B), their facts in node order
  for (const p of pairs) { key("N", p.fromId); key("N", p.toId); }
  const nodes = [...new Set(pairs.flatMap((p) => [p.fromId, p.toId]))].map((id) => nodeById.get(id) as ScopeNode);
  for (const n of nodes) for (const f of n.facts) key("F", f.id);
  const shownFacts = new Set(nodes.flatMap((n) => n.facts.map((f) => f.id)));
  const where = (n: ScopeNode) => [n.moduleCode !== input.moduleCode ? moduleLabel(n.moduleCode, n.subjectMain) : "", n.lectureNo ? `VL ${n.lectureNo}` : ""].filter(Boolean).join(" · ");
  const end = (n: ScopeNode) => `${key("N", n.id)} ${n.name} [${[n.kind ?? "-", where(n)].filter(Boolean).join(" · ")}]`;
  const pairLines = pairs.map((p) => {
    const cites = p.factIds.filter((id) => shownFacts.has(id)).map((id) => key("F", id));
    const note = [p.note, cites.length ? `[${cites.join(", ")}]` : ""].filter(Boolean).join(" ");
    return `${key("P", p.id)}: A = ${end(nodeById.get(p.fromId) as ScopeNode)} · B = ${end(nodeById.get(p.toId) as ScopeNode)} · EDGE ${p.type} (${p.basis}) · NOTE: ${note || "-"}`;
  });
  const cards = nodes.map((n) => [
    `${key("N", n.id)}: ${n.name} · KIND ${n.kind ?? "-"}${where(n) ? ` · ${where(n)}` : ""}${n.kern ? " · Kern" : ""}`,
    ...n.facts.map((f) => `- ${key("F", f.id)} [${f.type}]: ${oneLine(f.text)}`),
  ].join("\n"));
  const blocks = [
    itemBlock("MODULE", fieldLines([["MODULE", scope.moduleLabel]])),
    itemBlock("PAIRS", pairLines.join("\n")),
    itemBlock("NODES", cards.join("\n\n")),
    itemBlock("WANT", fieldLines([["WANT", wantLine(forms)], ["OPEN_FORMAT", input.openFormat ? "yes" : "no"]])),
    itemBlock("PREVIOUS", scope.previous.length ? scope.previous.map((t) => `- ${oneLine(t)}`).join("\n") : "-"),
  ];
  const parts: TeamPart[] = [{ text: dataBlock("concepts", blocks.join("\n"), lang) }];
  return teamCall(composeTeamSystem(ROLE_STATIC.author_integration.promptKeys, lang), withReminder(parts, ctx, "ITEM", lang), keyMap);
}

// §4 The role IO

/** The integrator's IO over a set of reads (no `narrow`: see the header). */
export function integratorIOs(reads: IntegratorReads): TeamRoleIO<IntegratorTaskInput, IntegratorReply> {
  return { compose: (ctx, task) => composeIntegrator(reads, ctx, task), parse: (raw) => parseIntegratorReply(raw) };
}

/** author_integration (book §7.14): compose + parse; reducer `src/lib/team/team-integrator-reducer.ts › integratorReducer`. */
export const integratorIO = integratorIOs(DB_INTEGRATOR_READS);
