/**
 * The stored-row worlds of the P9h upload files (tests/test-team-upload-p9h.ts §3–§4, tests/test-team-upload-fallback-p9h.ts;
 * the harness: tests/team-upload-harness.ts): one upload per world — five statistics pages, its units and facts written as the
 * builds and the verifier leave them, the run and its summary — and its settle and c2 stages run as the drain runs them (the
 * registry's barrier, no model call). Split from tests/test-team-upload-p9h.ts along its size cap (P9h review). Statistics
 * only (root rule 12).
 */
import type { ReduceContext, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import { T0, type openWorld } from "./team-upload-harness";

type World = Awaited<ReturnType<typeof openWorld>>;

/** The pages of every world, p1–p5: a title line, then its body (p2: the t-Test's definition and its purpose). */
const TEXTS = [
  ["Varianz", "Die Varianz wächst mit der Streuung der Werte."],
  ["t-Test", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.\nEr dient dem Vergleich zweier Gruppen."],
  ["Konfidenzintervall", "Das Konfidenzintervall wird mit wachsendem n schmaler.\nDie Standardabweichung ist die Wurzel aus der Varianz."],
  ["Lagemaße", "Median\nModus\nMittelwert"],
  ["Median", "Der Median teilt die geordnete Reihe in zwei Hälften."],
];

/** The lines of a task's warnings that open with `lead`, c2's „c2: “ dropped (the settle stage writes its own without a lead). */
export const leads = (ws: readonly string[], lead: string): string[] => ws.map((x) => x.replace(/^c2: /, "")).filter((x) => x.startsWith(lead));

/** A run's summary, read as JSON. */
export const summaryReader = (w: World) => async (id: string): Promise<Record<string, unknown>> =>
  JSON.parse((await w.prisma.conceptRun.findUniqueOrThrow({ where: { id }, select: { summary: true } })).summary) as Record<string, unknown>;

/**
 * The stored-row worlds of user `u`: `world(UP, rejected)` writes one upload's lecture, source (its `rejected` pages without a
 * transcript) and pages, its run, and returns the writers of its units, facts (a verified definition on T1 unless told
 * otherwise; `property` makes it a T2 property) and summary; `settle` and `c2Stage` run that run's barrier stages; `flags`
 * reads a unit's Kern flags and version.
 */
export async function storedWorlds(w: World, u: string) {
  const { prisma } = w;
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { C2_KEY, SETTLE_KEY } = await import("../src/lib/concepts/concept-team-dag");
  const world = async (UP: string, rejected: number[] = []) => {
    const lecture = await prisma.conceptLecture.create({ data: { userId: u, uploadId: UP, subjectMain: "Statistik I", title: "Streuung und Tests", lane: "team", buildState: "facts" } });
    const source = await prisma.conceptSource.create({ data: {
      userId: u, uploadId: UP, ordinal: 0, name: `${UP}.pdf`, mimeType: "application/pdf", format: "pdf", pageCount: 5, semester: 1, subjectMain: "Statistik I", sha256: UP,
      stats: JSON.stringify({ pictureBodyPages: rejected, transcriptRejectedPages: rejected }),
    } });
    for (const [i, [title, body]] of TEXTS.entries()) {
      await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId: u, page: i + 1, title, text: `${title}\n${body}`, words: body.split(/\s+/).length } });
    }
    await prisma.conceptRun.create({ data: { id: UP, userId: u, kind: "upload", status: "running", jobId: UP, periodKey: `upload:${UP}`, priorityClass: 1, callCap: 40 } });
    let handles = 0, facts = 0;
    const unit = (name: string, kind: string, page: number, o: { kern?: boolean; tier?: string; emphasis?: number; depthFull?: boolean; tricky?: boolean; cycleSize?: number } = {}) =>
      prisma.concept.create({ data: {
        userId: u, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", handle: `K${++handles}`, name, rank: o.kern ? "A" : "B", card: "{}", lane: "team", runId: UP,
        buildState: "pending", kind, cardKind: kind, kern: !!o.kern, tier: o.tier ?? "T1", emphasis: o.emphasis ?? 1, depthFull: !!o.depthFull, tricky: !!o.tricky,
        cycleSize: o.cycleSize ?? 1, pageFrom: page, pageTo: page,
      } });
    const fact = (conceptId: string, page: number, subject: string, value: string, anchor: string, o: Record<string, unknown> = {}) => prisma.conceptFact.create({ data: {
      userId: u, conceptId, lectureId: lecture.id, runId: UP, sourceId: source.id, handle: `F${++facts}`, type: "definition", facet: "definition", tier: "T1", subject, relation: ":", value,
      text: `${subject}: ${value}`, anchor, page, status: "verified", match: "exact", ...o,
    } });
    const property = { type: "property", facet: "properties", tier: "T2" };
    const summary = (s: Record<string, unknown>) => prisma.conceptRun.update({ where: { id: UP }, data: { summary: JSON.stringify(s) } });
    return { lecture, source, unit, fact, property, summary };
  };
  const record = (UP: string): RunRecord => ({
    id: UP, userId: u, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
    callCap: 40, callCount: 12, input: { uploadId: UP, kernCap: 3, t1Cap: 10, t2Cap: 5 },
  }) as unknown as RunRecord;
  const barrierTask = (UP: string, key: string, stage: string, id: string) => ({
    id, runId: UP, userId: u, key, role: "barrier", tier: null, groupKey: null, priorityClass: 1, priority: 0, status: "running", deps: [], attempts: 1,
    maxAttempts: 3, calls: 0, parkCount: 0, input: { uploadId: UP, stage }, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null, servedModel: null,
    notBefore: null, leadTaskId: null,
  }) as unknown as TaskRecord<never>;
  const ctxOf = (UP: string, taskId: string): ReduceContext => ({ userId: u, language: "german", now: new Date(T0), run: record(UP), served: null, taskId, warn: () => {} });
  const settle = (UP: string, taskId: string) => TEAM_ROLE_MODULES.barrier.run(ctxOf(UP, taskId), barrierTask(UP, SETTLE_KEY, "settle", taskId));
  const c2Stage = (UP: string, taskId: string) => TEAM_ROLE_MODULES.barrier.run(ctxOf(UP, taskId), barrierTask(UP, C2_KEY, "c2", taskId));
  const flags = async (id: string) => prisma.concept.findUniqueOrThrow({ where: { id }, select: { kern: true, rank: true, tricky: true, cycleSize: true, depthFull: true, version: true } });
  return { world, settle, c2Stage, flags };
}
