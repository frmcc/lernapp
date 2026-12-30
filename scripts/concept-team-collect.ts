// dev · Konzept-Lernen team preview: what a verify run left (tasks, facts, units, lectures, edges, memory), read back
/**
 * concept-team-collect.ts — §5 of `scripts/concept-team-preview.ts`, moved verbatim (R17) when that
 * script's flags passed its size cap: `collectRun` reads a drained run back into preview.json's
 * `run`. Its one caller is the script's drain (`drainRun`), once the run has settled or stopped.
 */
import type { TypedCard } from "../src/lib/concepts/concept-facts";
import type { PreviewRun, PreviewTask } from "./concept-team-report";

// §5 What the run left, read back

export async function collectRun(runId: string, userId: string, stopped: string | null, language: "german" | "english", verifyRoles: ReadonlySet<string>): Promise<Omit<PreviewRun, "wallMs">> {
  const { prisma } = await import("../src/lib/db");
  const { teamRunView } = await import("../src/lib/concepts/concept-team-view");
  const { parseJson } = await import("../src/lib/concepts/concept-team-queue");
  const { verdictOf } = await import("../src/lib/concepts/concept-verify");
  const { upperKey } = await import("../src/lib/concepts/concept-knowledge");
  const { HIGH_RISK_TYPES, isTeachable } = await import("../src/lib/concepts/concept-facts");
  type Loose = Parameters<typeof isTeachable>[0];

  const run = await prisma.conceptRun.findUniqueOrThrow({ where: { id: runId } });
  const view = await teamRunView(runId, { userId, language });
  const tasks: PreviewTask[] = (await prisma.conceptTask.findMany({ where: { runId }, orderBy: [{ createdAt: "asc" }, { key: "asc" }] })).map((t) => {
    // Verifier: per canary type, caught (not called SUPPORTED) vs passed, from its claims and verdicts.
    let canaries: PreviewTask["canaries"] = null;
    if (t.role === "verifier") {
      const claims = parseJson<{ claims?: { key: string; canary?: { type: string } }[] }>(t.input, {}).claims ?? [];
      const verdicts = new Map((parseJson<{ verdicts?: { key: string; verdict: string }[] } | null>(t.parsed, null)?.verdicts ?? []).map((v) => [upperKey(v.key), verdictOf(v.verdict)]));
      for (const c of claims) {
        const v = c.canary ? verdicts.get(upperKey(c.key)) : null;
        if (!c.canary || !v) continue;
        const tally = ((canaries ??= {})[c.canary.type] ??= { caught: 0, passed: 0 });
        if (v === "SUPPORTED") tally.passed++; else tally.caught++;
      }
    }
    return {
      key: t.key, role: t.role, tier: t.tier, status: t.status, attempts: t.attempts, calls: t.calls, model: t.model, servedModel: t.servedModel,
      provider: t.provider, login: t.loginEmail, ms: t.ms, inputTokens: t.inputTokens, outputTokens: t.outputTokens,
      warnings: parseJson<string[]>(t.warnings, []), error: t.error, canaries, leftOut: !verifyRoles.has(t.role) && t.status === "failed" && t.calls === 0,
    };
  });

  const lectures = await prisma.conceptLecture.findMany({ where: { userId, uploadId: run.jobId ?? runId }, orderBy: { createdAt: "asc" } });
  const concepts = await prisma.concept.findMany({ where: { userId, lectureId: { in: lectures.map((l) => l.id) } }, orderBy: { handle: "asc" } });
  const ids = concepts.map((c) => c.id);
  const [factRows, revisions, edgeRows, memory] = await Promise.all([
    prisma.conceptFact.findMany({ where: { userId, conceptId: { in: ids } }, orderBy: [{ page: "asc" }, { ordinal: "asc" }] }),
    prisma.conceptCardRevision.findMany({ where: { conceptId: { in: ids } }, orderBy: { rev: "desc" } }),
    prisma.conceptEdge.findMany({ where: { userId, OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] } }),
    prisma.conceptMemory.findMany({ where: { userId, conceptId: { in: ids } }, select: { conceptId: true, unitKind: true, tier: true, sweepOnly: true, ladderDueDate: true, nextReviewDate: true } }),
  ]);
  const names = new Map(concepts.map((c) => [c.id, c.name]));
  const latest = new Map<string, (typeof revisions)[number]>();
  for (const r of revisions) if (!latest.has(r.conceptId)) latest.set(r.conceptId, r);
  const count = (xs: string[]) => xs.reduce<Record<string, number>>((acc, k) => ({ ...acc, [k]: (acc[k] ?? 0) + 1 }), {});
  const due = memory.map((m) => m.nextReviewDate?.getTime()).filter((t): t is number => typeof t === "number");
  return {
    id: run.id, status: run.status, error: run.error, callCount: run.callCount, callCap: run.callCap, stopped, message: view?.message ?? "",
    phases: (view?.phases ?? []).map((p) => ({ label: p.label, status: p.status, done: p.done, total: p.total, note: p.note })),
    tasks,
    facts: factRows.map((f) => ({
      id: f.id, handle: f.handle, unitId: f.conceptId, lectureId: f.lectureId, sourceId: f.sourceId, page: f.page, type: f.type, facet: f.facet, tier: f.tier,
      status: f.status, text: f.text, anchor: f.anchor, anchorKind: f.anchorKind, match: f.match, subjectFrom: f.subjectFrom, risk: f.risk, framed: f.framed,
      highRisk: HIGH_RISK_TYPES.has(f.type as never) || f.risk || f.framed, teachable: isTeachable({ status: f.status, type: f.type, match: f.match, framed: f.framed, risk: f.risk } as Loose),
      verifiedBy: f.verifiedBy, verifyQuote: f.verifyQuote, note: f.note,
    })),
    units: concepts.map((c) => {
      const rev = latest.get(c.id);
      const card = rev ? parseJson<Partial<TypedCard> | null>(rev.card, null) : null;
      return {
        id: c.id, handle: c.handle, name: c.name, kind: c.cardKind ?? c.kind, kern: c.kern, tier: c.tier, rank: c.rank, pageFrom: c.pageFrom, pageTo: c.pageTo,
        buildState: c.buildState, lectureId: c.lectureId, memory: memory.filter((m) => m.conceptId === c.id).length,
        card: rev && card ? { rev: rev.rev, facets: card.facets ?? [], empty: card.empty ?? [], sets: card.sets ?? [], contrasts: card.contrasts ?? [], pending: card.pending ?? { figure: [], unverified: [] } } : null,
      };
    }),
    lectures: lectures.map((l) => ({
      id: l.id, title: l.title, summary: l.summary, buildState: l.buildState, coverage: parseJson<Record<string, unknown>>(l.coverage, {}),
      argument: parseJson<{ text?: string }[]>(l.argument, []).map((a) => a.text ?? "").filter(Boolean),
    })),
    edges: edgeRows.map((e) => ({ from: names.get(e.fromId) ?? e.fromId, to: names.get(e.toId) ?? e.toId, type: e.type, status: e.status, origin: e.origin, basis: e.basis })),
    memory: {
      rows: memory.length, byKind: count(memory.map((m) => m.unitKind)), byTier: count(memory.map((m) => m.tier)), sweepOnly: memory.filter((m) => m.sweepOnly).length,
      bothDates: memory.filter((m) => m.ladderDueDate && m.nextReviewDate).length, firstDue: due.length ? new Date(Math.min(...due)).toISOString().slice(0, 10) : null,
    },
    leftOutRoles: [...new Set(tasks.filter((t) => t.leftOut).map((t) => t.role))],
  };
}
