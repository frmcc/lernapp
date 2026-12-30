/**
 * An Übungsblatt's items once they are built (book §5.3.1, D60; P14 review r2 DS14R2-02): the only fact a sheet item can
 * cite is the procedure's „when“ fact, through a worked item's self-explanation (`concept-procedure.ts ›
 * checkProcedureTask` takes it when the Musterlösung's justification was not kept; faded and full items hold no
 * self-explanation, `› procedureItemDrafts`). When that fact turns out wrong, the worked item keeps its calculation and loses
 * the line — its `secret.selfExplain` and the payload's question go, and it then asks code's default line, any sentence
 * counting (`concept-item-views.ts › serveItemView`, `concept-attempt-grade.ts › gradeAnswer`) — instead of going stale or
 * retired: no sheet item is ever written later (the night writes no procedure need) and the same sheet is refused as a copy,
 * so a stale calculation would never come back. Its callers run it before the items citing the fact go stale
 * (`src/lib/team/team-resolve-facts.ts › fixWrongFacts`) or retired (`concept-image-facts.ts › retireImageFact`). [P14
 * visual-check review RT-01, COR-05, DS-VIS-R2-02] A worked item a „Folie sagt etwas anderes“ on another card suspended through
 * that fact (`concept-attempts.ts › reportItem`) comes back with the line gone, as `team-resolve-facts.ts › keepFacts` restores
 * one: nothing it still cites is out, no reason of its own, no answer refuted.
 *
 * Row by row, compare-and-set on `version` (≤ 3 reads), never a `$transaction` (root rule 5); every query scoped by userId;
 * no date; the one status change suspended → live.
 */
import { prisma, readOrParts } from "@/lib/db";
import type { ItemStatus } from "@/lib/concepts/concept-item-contract";
import type { ItemSecret } from "@/lib/concepts/concept-item-types";

const CAS_TRIES = 3;
const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

/** Fact states that keep an item out (`team-resolve-facts.ts › keepFacts`' restore rule). */
const OUT = ["suspended", "dropped", "retired"];

/** May a suspended item go back to live once its secret is `secret` (`keepFacts`' rule): no reason of its own (a failed key
 *  check), no answer of it refuted, none of the facts its targets and that secret cite still out. */
async function restorable(userId: string, row: { id: string; rejectReason: string | null; targets: string }, secret: string): Promise<boolean> {
  if (row.rejectReason || (await prisma.conceptAttempt.count({ where: { userId, itemId: row.id, confidentError: "refuted" } }))) return false;
  const cited = [...new Set([...json<{ facts?: string[] }>(row.targets, {}).facts ?? [], ...[...secret.matchAll(/"([a-z0-9]{20,})"/g)].map((m) => m[1])])];
  return !cited.length || !(await prisma.conceptFact.count({ where: { userId, id: { in: cited }, status: { in: OUT } } }));
}

/**
 * His worked procedure items in one of `statuses` whose self-explanation cites one of `factIds` lose it: `selfExplain`
 * null in the secret, no `selfExplain` question in the payload, `version` + 1, the status kept — a suspended one back to
 * live in the same write when nothing keeps it out any more (`restorable`). Returns the ids changed; an item that no longer
 * cites them (a repeat, a concurrent writer) is left as it is.
 */
export async function dropWorkedWhy(userId: string, factIds: readonly string[], statuses: readonly ItemStatus[]): Promise<string[]> {
  const ids = [...new Set(factIds)].filter(Boolean);
  if (!ids.length || !statuses.length) return [];
  const rows = await readOrParts(ids.map((id) => ({ secret: { contains: id } })),
    (OR) => prisma.conceptItem.findMany({ where: { userId, family: "procedure", form: "worked", status: { in: [...statuses] }, OR }, select: { id: true } }));
  const changed: string[] = [];
  for (const id of new Set(rows.map((r) => r.id))) {
    for (let t = 0; t < CAS_TRIES; t++) {
      const row = await prisma.conceptItem.findFirst({ where: { id, userId }, select: { id: true, status: true, secret: true, payload: true, targets: true, rejectReason: true, version: true } });
      const secret = row ? json<ItemSecret | null>(row.secret, null) : null;
      const cites = secret?.family === "procedure" && !!secret.selfExplain?.factIds.some((f) => ids.includes(f));
      if (!row || !cites || !statuses.includes(row.status as ItemStatus)) break;
      const payload = json<Record<string, unknown>>(row.payload, {});
      delete payload.selfExplain;
      const next = JSON.stringify({ ...secret, selfExplain: null });
      const back = row.status === "suspended" && (await restorable(userId, row, next));
      const cas = await prisma.conceptItem.updateMany({
        where: { id, userId, version: row.version },
        data: { secret: next, payload: JSON.stringify(payload), version: { increment: 1 }, ...(back ? { status: "live" } : {}) },
      });
      if (cas.count) { changed.push(id); break; }
    }
  }
  return changed;
}
