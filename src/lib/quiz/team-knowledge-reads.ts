/**
 * What the Konzept-Lernen team engine's knowledge composers read from the database
 * (docs/concepts-team.md, book §4.9 „io.compose reads refs from task.input and current DB state“):
 * sources and page rows, the Reader's lecture context (module, code, his profile note, a backfill's
 * existing concepts), a builder's units with the rest of their upload, stored facts, builder
 * contrasts and linker nodes. Page TEXT and cut PDFs come through the ComposeContext instead
 * (`team-exec.ts › createSourceReader`).
 *
 * `KnowledgeReads` is the seam: `team-knowledge-io.ts` composes over any implementation (suites
 * pass rows of their own); `DB_KNOWLEDGE_READS` is the one the registry's IOs use. Read-only, every
 * query scoped to the user; rows come back for existing ids only, in the order asked where it
 * matters (units, nodes).
 */
import { prisma } from "@/lib/db";
import type { RunRecord } from "@/lib/concepts/concept-team-types";
import { CARD_KINDS, CORE_FACETS, cardKindOfLegacy, isTeachable, moduleCodeOf, type AnchorLevel, type CardKind, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { parseCard } from "@/lib/concepts/concept-card";
import { candidateDefinition } from "@/lib/concepts/concept-graph";
import { pageKey, sortPages, type PageRef } from "@/lib/concepts/concept-knowledge";
import { sourcePageFlags } from "@/lib/concepts/concept-knowledge-store";
import { IN_BUILD } from "@/lib/concepts/concept-upload-store";
import { runGoalsOf } from "@/lib/concepts/concept-goal-store";
import type { LecturerGoal } from "@/lib/concepts/concept-goals";
import type { ClaimStep } from "@/lib/concepts/concept-verify";

export interface SourceMeta { id: string; name: string; format: string; pageCount: number }
/** `pictureBody` [P9b]: what the slide says is a picture (its source's stats keep the flag). */
export interface PageMeta {
  sourceId: string; page: number; label: string | null; title: string; words: number; hasTable: boolean; figureHeavy: boolean; textless: boolean; pictureBody: boolean;
}
/** The Reader's context: module, code, the lecture's title, his module profile note, — in a backfill — the concepts its
 *  upload already has (every topic lecture's, P11), and — in an upload — its lecturer goals as its goal reader recorded
 *  them (`concept-goal-store.ts › runGoalsOf`; absent or empty: no LECTURER_GOALS block). */
export interface ReaderLecture { module: string; moduleCode: string; lectureTitle: string; studentNote: string; existing: { handle: string; name: string; kind: string }[]; goals?: LecturerGoal[] }
export interface UnitRow { id: string; name: string; kind: CardKind; kern: boolean; tier: Tier; pageFrom: number | null; pageTo: number | null; lectureId: string }
/** A builder's units (in the task's order), the upload's other units in the build, its topic lectures (oldest first). */
export interface UnitScope { units: UnitRow[]; others: UnitRow[]; topics: { lectureId: string; title: string }[]; module: string; notation: string }
/** `anchorKind` "image" [P9b]: its anchor stands in a page's transcript (the verifier sees the page image).
 *  `step` [P9f]: an ordered set's member — its set's name and position (`concept-verify.ts › claimTextOf`). */
export interface FactRow {
  id: string; conceptId: string; sourceId: string | null; page: number; facet: string; type: string;
  subject: string; relation: string; value: string; qualifier: string; text: string; anchor: string; anchorKind: string;
  step?: ClaimStep | null;
}
/** A builder contrast (the CONFUSED_WITH edge it became) with the facts each side cites. */
export interface ContrastRow { id: string; feature: string; a: { name: string; facts: FactRow[] }; b: { name: string; facts: FactRow[] } }
/** A linker node: ≤ 3 teachable facts (core facets first) and a ≤ 140-char definition. */
export interface NodeRow { id: string; name: string; kind: CardKind; moduleCode: string; lecture: string; facts: { id: string; text: string }[]; definition: string }

export interface KnowledgeReads {
  sources(userId: string, ids: readonly string[]): Promise<SourceMeta[]>;
  pages(userId: string, refs: readonly PageRef[]): Promise<PageMeta[]>;
  lecture(userId: string, run: RunRecord, ref: { sourceId: string; lectureId?: string; backfill: boolean }): Promise<ReaderLecture>;
  units(userId: string, unitIds: readonly string[]): Promise<UnitScope>;
  facts(userId: string, ids: readonly string[]): Promise<FactRow[]>;
  contrasts(userId: string, ids: readonly string[]): Promise<ContrastRow[]>;
  nodes(userId: string, ids: readonly string[]): Promise<NodeRow[]>;
}

/** Linker facts per node, core facets first. */
export const LINK_FACTS_PER_NODE = 3;

const handleNo = (h: string) => Number(/\d+/.exec(h)?.[0] ?? 0);
const asKind = (k: string | null | undefined): CardKind | null => ((CARD_KINDS as readonly string[]).includes(k ?? "") ? (k as CardKind) : null);
const asTier = (t: string | null | undefined): Tier => (t === "T1" || t === "T3" ? t : "T2");
const UNIT_SELECT = { id: true, name: true, cardKind: true, kern: true, tier: true, pageFrom: true, pageTo: true, lectureId: true, handle: true } as const;
const FACT_SELECT = {
  id: true, conceptId: true, sourceId: true, page: true, facet: true, type: true, subject: true, relation: true, value: true, qualifier: true, text: true, anchor: true,
  anchorKind: true, setId: true, setPos: true,
} as const;
type UnitSelected = { id: string; name: string; cardKind: string | null; kern: boolean; tier: string | null; pageFrom: number | null; pageTo: number | null; lectureId: string };
const unitRow = (u: UnitSelected): UnitRow => ({
  id: u.id, name: u.name, kind: asKind(u.cardKind) ?? "Definition", kern: u.kern, tier: asTier(u.tier), pageFrom: u.pageFrom, pageTo: u.pageTo, lectureId: u.lectureId,
});
/** The facts by id; [P9f] a member of an ORDERED set carries `step` (its set's name, its position). */
async function factRows(userId: string, ids: readonly string[]): Promise<FactRow[]> {
  if (!ids.length) return [];
  const rows = await prisma.conceptFact.findMany({ where: { userId, id: { in: [...new Set(ids)] } }, select: FACT_SELECT });
  const setIds = [...new Set(rows.flatMap((f) => (f.setId && f.setPos !== null ? [f.setId] : [])))];
  const ordered = setIds.length ? await prisma.conceptFactSet.findMany({ where: { userId, id: { in: setIds }, ordered: true }, select: { id: true, name: true } }) : [];
  const setName = new Map(ordered.map((s) => [s.id, s.name]));
  return rows.map(({ setId, setPos, ...f }) => {
    const set = setId ? setName.get(setId) : undefined;
    return { ...f, step: set !== undefined && setPos !== null ? { set, pos: setPos } : null };
  });
}
const idsOf = (json: string): string[] => {
  try { const v: unknown = JSON.parse(json); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};
const legacyCard = (json: string) => {
  try { return parseCard(json); } catch { return null; }
};
/** The upload form's title, when the run carries one (`lectureTitle`, else the form's `subjectSub`). */
const formTitle = (run: RunRecord): string =>
  [run.input.lectureTitle, run.input.subjectSub].find((v): v is string => typeof v === "string" && v.trim() !== "")?.trim() ?? "";

/** The composers' reads against the database. */
export const DB_KNOWLEDGE_READS: KnowledgeReads = {
  sources: (userId, ids) => (ids.length
    ? prisma.conceptSource.findMany({ where: { userId, id: { in: [...new Set(ids)] } }, select: { id: true, name: true, format: true, pageCount: true } })
    : Promise.resolve([])),

  async pages(userId, refs) {
    if (!refs.length) return [];
    const want = new Set(refs.map(pageKey));
    const sourceIds = [...new Set(refs.map((r) => r.sourceId))];
    const [rows, sources] = await Promise.all([
      prisma.conceptSourcePage.findMany({
        where: { userId, sourceId: { in: sourceIds }, page: { in: [...new Set(refs.map((r) => r.page))] } },
        select: { sourceId: true, page: true, label: true, title: true, words: true, hasTable: true, figureHeavy: true, textless: true },
      }),
      prisma.conceptSource.findMany({ where: { userId, id: { in: sourceIds } }, select: { id: true, stats: true } }),
    ]);
    const flags = new Map(sources.map((x) => [x.id, sourcePageFlags(x.stats)]));
    const byKey = new Map(rows.filter((r) => want.has(pageKey(r))).map((r) => [pageKey(r), { ...r, pictureBody: flags.get(r.sourceId)?.pictureBody.has(r.page) ?? false }]));
    return sortPages(byKey.values()).map((ref) => byKey.get(pageKey(ref)) as PageMeta);
  },

  async lecture(userId, run, ref) {
    const src = await prisma.conceptSource.findFirst({ where: { id: ref.sourceId, userId }, select: { name: true, semester: true, subjectMain: true } });
    const subjectMain = run.subjectMain || src?.subjectMain || "";
    const [profiles, lecture] = await Promise.all([
      prisma.conceptModuleProfile.findMany({
        where: { userId, subjectMain, ...(src ? { semester: src.semester } : {}) }, orderBy: { teil: "asc" }, select: { note: true, moduleCode: true },
      }),
      ref.lectureId ? prisma.conceptLecture.findFirst({ where: { id: ref.lectureId, userId }, select: { title: true, uploadId: true } }) : null,
    ]);
    // [P11] A backfill's EXISTING: the unmerged concepts of every topic lecture of the run's upload (D73: its 1–3 topic
    // lectures share its handles, numbered across it), in handle order. [P11 review SPEC-04] The upload is the import run's
    // input's (the lecture's only without one): a part read after its anchor was deleted still lists the siblings' concepts.
    const uploadId = ref.backfill ? (typeof run.input.uploadId === "string" && run.input.uploadId) || lecture?.uploadId || "" : "";
    const existing = uploadId
      ? await prisma.concept.findMany({ where: { userId, mergedIntoId: null, lecture: { uploadId } }, select: { handle: true, name: true, cardKind: true, kind: true } })
      : [];
    return {
      module: subjectMain,
      moduleCode: profiles.find((p) => p.moduleCode)?.moduleCode || moduleCodeOf(subjectMain),
      lectureTitle: formTitle(run) || lecture?.title || (src?.name ?? "").replace(/\.[a-z0-9]{2,5}$/i, ""),
      studentNote: profiles.map((p) => p.note.trim()).filter(Boolean).join("\n\n"),
      existing: existing.sort((a, b) => handleNo(a.handle) - handleNo(b.handle)).map((c) => ({ handle: c.handle, name: c.name, kind: c.cardKind ?? c.kind })),
      goals: ref.backfill ? [] : await runGoalsOf(run.id),
    };
  },

  async units(userId, unitIds) {
    const units = await prisma.concept.findMany({ where: { userId, id: { in: [...unitIds] } }, select: { ...UNIT_SELECT, lecture: { select: { uploadId: true } } } });
    const uploadIds = [...new Set(units.map((u) => u.lecture.uploadId))];
    const lectures = uploadIds.length ? await prisma.conceptLecture.findMany({
      where: { userId, uploadId: { in: uploadIds } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, title: true, subjectMain: true, notation: true },
    }) : [];
    // [P11 review SPEC-02] Only units in the build (`IN_BUILD`): a ladder concept no Nachbauen mapped is no ALL_UNITS key a
    // gap call could write facts to (the reducer knows only units in the build); its name as a NEW_UNIT brings it in.
    const all = lectures.length
      ? await prisma.concept.findMany({ where: { userId, lectureId: { in: lectures.map((l) => l.id) }, mergedIntoId: null, ...IN_BUILD }, select: UNIT_SELECT })
      : [];
    const lectureNo = new Map(lectures.map((l, i) => [l.id, i]));
    const inCall = new Set(unitIds);
    const byId = new Map(units.map((u) => [u.id, unitRow(u)]));
    return {
      units: unitIds.flatMap((id) => (byId.has(id) ? [byId.get(id) as UnitRow] : [])),
      others: all.filter((u) => !inCall.has(u.id))
        .sort((a, b) => (lectureNo.get(a.lectureId) ?? 0) - (lectureNo.get(b.lectureId) ?? 0) || handleNo(a.handle) - handleNo(b.handle))
        .map(unitRow),
      topics: lectures.map((l) => ({ lectureId: l.id, title: l.title })),
      module: lectures[0]?.subjectMain ?? "",
      notation: lectures.map((l) => l.notation.trim()).find(Boolean) ?? "",
    };
  },

  facts: factRows,

  async contrasts(userId, ids) {
    const edges = ids.length ? await prisma.conceptEdge.findMany({
      where: { userId, id: { in: [...new Set(ids)] } },
      select: { id: true, fromId: true, toId: true, feature: true, factIds: true, from: { select: { name: true } }, to: { select: { name: true } } },
    }) : [];
    const facts = await factRows(userId, edges.flatMap((e) => idsOf(e.factIds)));
    return edges.map((e) => {
      const cited = new Set(idsOf(e.factIds));
      const side = (conceptId: string) => facts.filter((f) => cited.has(f.id) && f.conceptId === conceptId);
      return { id: e.id, feature: e.feature, a: { name: e.from.name, facts: side(e.fromId) }, b: { name: e.to.name, facts: side(e.toId) } };
    });
  },

  /** A node's KIND (a ladder concept's by `cardKindOfLegacy`), its teachable facts — core facets
   *  first, ≤ 3 — and its definition: the core facts' text, else the legacy card's definition. */
  async nodes(userId, ids) {
    if (!ids.length) return [];
    const rows = await prisma.concept.findMany({
      where: { userId, id: { in: [...new Set(ids)] } },
      select: { id: true, name: true, cardKind: true, kind: true, moduleCode: true, subjectMain: true, card: true, lecture: { select: { title: true, createdAt: true } } },
    });
    const facts = rows.length ? await prisma.conceptFact.findMany({
      where: { userId, conceptId: { in: rows.map((r) => r.id) }, status: { in: ["verified", "anchored"] }, muted: false },
      orderBy: [{ ordinal: "asc" }, { id: "asc" }],
      select: { id: true, conceptId: true, facet: true, type: true, text: true, status: true, match: true, framed: true, risk: true },
    }) : [];
    const order = new Map(ids.map((id, i) => [id, i]));
    return rows.map((r) => {
      const card = legacyCard(r.card);
      const kind = asKind(r.cardKind) ?? cardKindOfLegacy(r.kind, card?.workedExample ?? "");
      const core = CORE_FACETS[kind];
      const teach = facts.filter((f) => f.conceptId === r.id
        && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk }));
      const ranked = [...teach.filter((f) => core.includes(f.facet)), ...teach.filter((f) => !core.includes(f.facet))].slice(0, LINK_FACTS_PER_NODE);
      const coreText = ranked.filter((f) => core.includes(f.facet)).map((f) => f.text).join("; ");
      return {
        id: r.id, name: r.name, kind, moduleCode: r.moduleCode || moduleCodeOf(r.subjectMain),
        lecture: `${r.lecture.title} (${r.lecture.createdAt.toISOString().slice(0, 10)})`,
        facts: ranked.map((f) => ({ id: f.id, text: f.text })),
        definition: candidateDefinition(coreText || card?.definition || ranked.map((f) => f.text).join("; ")),
      };
    }).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  },
};
