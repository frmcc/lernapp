// concepts · the Obsidian export's reads: the vault's index and one lecture's notes, from his rows (server, read-only)
/**
 * GET /api/concepts/obsidian answers from here (`scripts/sync-obsidian.ts` on his Mac writes the files):
 *
 *   obsidianIndex    the start note, the timeline, one note per module — and the list of his lectures
 *   obsidianLecture  one lecture's note and its concepts' notes
 *
 * One lecture per request, so every request costs what opening that lecture in the Bibliothek costs
 * (`concept-lecture-detail.ts › fetchLectureDetail`, the same view — no item, no key) and none holds the server long.
 * Read-only: no row is written, no run starts, no model is called. Every query is scoped to the user.
 *
 * Both reads name the notes from the same account-wide list (`readWorld` → `obsidian-vault.ts › vaultNames`), so a link
 * from one lecture's note finds a concept of another. „VL n“ is his order of a module's uploads
 * (`concept-lecture-order.ts › uploadsInOrder`), a day the Berlin day of that place; a module is (semester, subject) and
 * takes its code as the Bibliothek does. The links a note shows: `obsidian-links.ts`.
 */
import { prisma } from "@/lib/db";
import { berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { isoOfDay } from "@/lib/concepts/concept-calendar";
import { moduleCodeOf, type EdgeBasis, type EdgeOrigin, type EdgeStatus, type EdgeType } from "@/lib/concepts/concept-facts";
import { fetchLectureDetail, memoryStateView } from "@/lib/concepts/concept-lecture-detail";
import { orderTimeOf, uploadsInOrder } from "@/lib/concepts/concept-lecture-order";
import { readT1OnlySafely, restingRow } from "@/lib/concepts/concept-t1-only";
import { linksOf, mixUpsOf, siblingPairs, type AnswerTrace, type ShownLink, type StoredLink } from "@/lib/concepts/obsidian-links";
import { lectureFiles } from "@/lib/concepts/obsidian-notes";
import {
  graphGroups, lecturesOf, moduleNote, pathOf, startNote, timelineNote, vaultNames,
  type MemoryState, type NoteRef, type VaultFile, type VaultLecture, type VaultModule, type VaultNames, type VaultWorld,
} from "@/lib/concepts/obsidian-vault";

/** The shape both answers carry; a change the sync must know about bumps it. */
export const OBSIDIAN_EXPORT_VERSION = 1;
export interface ObsidianIndex {
  v: typeof OBSIDIAN_EXPORT_VERSION; files: VaultFile[]; lectures: { id: string; path: string }[];
  /** The graph view's colour groups in his language (`obsidian-vault.ts › graphGroups`). */
  colors: { query: string; rgb: number }[];
}
export interface ObsidianLecture { v: typeof OBSIDIAN_EXPORT_VERSION; files: VaultFile[] }
/** His answers one lecture's notes read for his mix-ups: the newest. */
const TRACES_MAX = 500;

const moduleKeyOf = (x: { semester: number; subjectMain: string }) => `${x.semester}|${x.subjectMain}`;
const EDGE_SELECT = { fromId: true, toId: true, type: true, basis: true, origin: true, status: true, feature: true } as const;
type EdgeRow = { fromId: string; toId: string; type: string; basis: string; origin: string; status: string; feature: string };
const linkOf = (e: EdgeRow): StoredLink => ({ ...e, type: e.type as EdgeType, basis: e.basis as EdgeBasis, origin: e.origin as EdgeOrigin, status: e.status as EdgeStatus });

interface World { world: VaultWorld; names: VaultNames; nameOf: Map<string, string> }

/** His modules, lectures and concepts as the vault names them. `tally`: also where each module's Kern concepts stand. */
async function readWorld(userId: string, now: Date, tally: boolean): Promise<World> {
  const [config, lectures, concepts, exams] = await Promise.all([
    prisma.appConfig.findUnique({ where: { userId }, select: { language: true } }),
    prisma.conceptLecture.findMany({
      where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: { id: true, uploadId: true, semester: true, subjectMain: true, moduleCode: true, title: true, summary: true, createdAt: true, orderAt: true },
    }),
    prisma.concept.findMany({ where: { userId, mergedIntoId: null }, select: { id: true, lectureId: true, name: true, kern: true, createdAt: true } }),
    prisma.exam.findMany({ where: { userId }, select: { semester: true, subjectMain: true, label: true, date: true } }),
  ]);
  const de = config?.language !== "english";
  const none = (): Record<MemoryState, number> => ({ new: 0, learning: 0, secure: 0, lapsed: 0, dormant: 0 });
  const kernOf = new Map<string, Record<MemoryState, number>>();
  if (tally && lectures.length) {
    const [rows, t1] = await Promise.all([prisma.conceptMemory.findMany({ where: { userId, unitKind: "core" } }), readT1OnlySafely(userId, now)]);
    const today = studyDayNumber(now), kern = new Set(concepts.filter((c) => c.kern).map((c) => c.id));
    for (const r of rows) {
      if (!kern.has(r.unitId)) continue;
      const key = moduleKeyOf(r), counts = kernOf.get(key) ?? none();
      counts[memoryStateView(restingRow(r, t1), today).state]++;
      kernOf.set(key, counts);
    }
  }
  // modules by semester, then name: the order of the index, whatever was uploaded last
  const keys = [...new Map(lectures.map((l) => [moduleKeyOf(l), l])).entries()].sort(([, a], [, b]) => a.semester - b.semester || (a.subjectMain < b.subjectMain ? -1 : a.subjectMain > b.subjectMain ? 1 : 0)).map(([key]) => key);
  const modules: VaultModule[] = keys.map((key) => {
    const own = lectures.filter((l) => moduleKeyOf(l) === key), first = own[0];
    return {
      key, semester: first.semester, name: first.subjectMain,
      code: own.find((l) => l.moduleCode)?.moduleCode || moduleCodeOf(first.subjectMain),   // newest lecture's code, as the Bibliothek's card
      exams: exams.filter((e) => moduleKeyOf(e) === key).map((e) => ({ label: e.label, day: isoOfDay(berlinDayNumber(e.date)) })),
      kern: kernOf.get(key) ?? none(),
    };
  });
  const perLecture = new Map<string, { kern: number; concepts: number }>();
  for (const c of concepts) {
    const n = perLecture.get(c.lectureId) ?? { kern: 0, concepts: 0 };
    n.concepts++; if (c.kern) n.kern++;
    perLecture.set(c.lectureId, n);
  }
  const vaultLectures: VaultLecture[] = keys.flatMap((key) => {
    const own = lectures.filter((l) => moduleKeyOf(l) === key), order = uploadsInOrder(own);
    return own.map((l): VaultLecture => ({
      id: l.id, moduleKey: key, no: order.indexOf(l.uploadId) + 1, title: l.title, summary: l.summary,
      day: isoOfDay(berlinDayNumber(new Date(orderTimeOf(l)))), order: orderTimeOf(l), ...(perLecture.get(l.id) ?? { kern: 0, concepts: 0 }),
    }));
  });
  const world: VaultWorld = { de, modules, lectures: vaultLectures, concepts: concepts.map((c) => ({ id: c.id, lectureId: c.lectureId, name: c.name, kern: c.kern, born: c.createdAt.getTime() })) };
  return { world, names: vaultNames(world), nameOf: new Map(concepts.map((c) => [c.id, c.name])) };
}

/** The notes above the lectures, and which lectures there are (each then asked for on its own). */
export async function obsidianIndex(userId: string, now: Date = new Date()): Promise<ObsidianIndex> {
  const { world, names } = await readWorld(userId, now, true);
  return {
    v: OBSIDIAN_EXPORT_VERSION,
    files: [startNote(world, names), timelineNote(world, names), ...world.modules.map((m) => moduleNote(m, world, names))],
    lectures: world.modules.flatMap((m) => lecturesOf(world, m.key)).map((l) => ({ id: l.id, path: pathOf(names.lectures.get(l.id) as NoteRef) })),
    colors: graphGroups(world.de),
  };
}

/** One lecture's note and its concepts' notes; null for a lecture that is not his. */
export async function obsidianLecture(userId: string, lectureId: string, now: Date = new Date()): Promise<ObsidianLecture | null> {
  const detail = await fetchLectureDetail(userId, lectureId, now);
  if (!detail) return null;
  const { world, names, nameOf } = await readWorld(userId, now, false);
  const lecture = world.lectures.find((l) => l.id === lectureId), home = lecture && world.modules.find((m) => m.key === lecture.moduleKey);
  if (!lecture || !home) return null;
  const ids = detail.concepts.map((c) => c.id);
  const touching = (list: string[], type?: string) => (list.length ? prisma.conceptEdge.findMany({
    where: { userId, ...(type ? { type } : {}), OR: [{ fromId: { in: list } }, { toId: { in: list } }] }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: EDGE_SELECT,
  }) : Promise.resolve([] as EdgeRow[]));
  const [edges, answers] = await Promise.all([
    touching(ids),
    ids.length ? prisma.conceptAttempt.findMany({
      where: { userId, status: "graded", mode: "practice", confusedWith: { not: null }, item: { conceptId: { in: ids } } },
      orderBy: [{ submittedAt: "desc" }, { id: "asc" }], take: TRACES_MAX, select: { confusedWith: true, studyDay: true, item: { select: { conceptId: true } } },
    }) : Promise.resolve([]),
  ]);
  // a sibling list shows only with the partners' own marks: read the confusable marks of everything this lecture's touch
  const own = new Set(ids), links = edges.map(linkOf);
  const partners = [...new Set(links.filter((e) => e.type === "CONFUSED_WITH").flatMap((e) => [e.fromId, e.toId]).filter((id) => !own.has(id)))];
  const around = (await touching(partners, "CONFUSED_WITH")).map(linkOf);
  const siblings = siblingPairs([...links, ...around]);
  const known = (id: string) => names.concepts.has(id);
  const traces: AnswerTrace[] = answers.flatMap((a) => (a.item.conceptId ? [{ conceptId: a.item.conceptId, confusedWith: a.confusedWith, day: isoOfDay(a.studyDay) }] : []));
  const shown = new Map<string, ShownLink[]>(ids.map((id) => [id, linksOf(id, links, siblings, known)]));
  return {
    v: OBSIDIAN_EXPORT_VERSION,
    files: lectureFiles(detail, { de: world.de, lecture, module: home, names, nameOf: (id) => nameOf.get(id), links: shown, mixUps: mixUpsOf(traces, known) }),
  };
}
