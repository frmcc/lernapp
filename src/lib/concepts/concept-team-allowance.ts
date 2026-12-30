/**
 * [P16, SYS-13 ≡ X15 c] The item and link allowance of an upload or import run: its first questions, their blind checks
 * and its linkers get calls of their own beyond what the knowledge spent, so a deck whose knowledge used its page-sized
 * cap (`concept-team-contract.ts › teamRunCap`, 40 for ≤ 30 pages) never stops before its items. In prod's shape (knowledge,
 * items and linkers in one run) run 10 (Statistik I) needed 33 of its 40 calls, its high case 37; run 11 (Psychosomatik)
 * 53 of 80 — run 10's 12 item and 2 link calls find nothing left once a deck that size spends its 40 on knowledge.
 *
 * The allowance raises the cap at two points only (`src/lib/team/team-code-roles.ts`): the run's first item plan
 * (`› quickFollowUps`, when it returns the run's first `qa:` calls — from the settle, a verifier's reduce or c2), its
 * topics the distinct lectures over the upload's units; and the c2 barrier (`› runC2`), its topics the run's lectures
 * (`lectureIds`). Each sets callCap := max(callCap, callCount + `itemLinkAllowance(topics)`) — max(24, 10 per topic) —
 * by compare-and-set on the cap it read. A crash replay re-applies the max (it never compounds), and no item or link
 * call raises it, so a runaway item loop still stops at the cap; `teamRunCap`, every other kind's cap and „Fortsetzen“
 * (+50 %) are unchanged.
 *
 * Root rule 5: one id-scoped `updateMany`, no `$transaction`; no summary or input write, no migration (the run's
 * `callCap` column). Team data only: a ladder upload has no run.
 */
import { prisma } from "@/lib/db";
import { itemLinkAllowance, type RunKind } from "@/lib/concepts/concept-team-contract";

/** The run kinds that build knowledge and then its items: an upload and a Nachbauen (`import`). A sheet, a night, a merge
 *  or any other run keeps its fixed cap. */
const ALLOWANCE_KINDS: ReadonlySet<RunKind> = new Set<RunKind>(["upload", "import"]);
/** One read and ≤ 2 re-reads when another writer moved the cap in between (the intake's import caps, a mock's raise). */
const CAS_TRIES = 3;

/** What a grant did: the allowance of these topics, the cap the run has now, and whether this call raised it. */
export interface ItemLinkGrant { allowance: number; callCap: number; raised: boolean }

/**
 * Grant run `runId` its item and link allowance for `topics` Reader topics (a missing or broken count counts 1): its
 * call cap becomes callCount + allowance when that is larger, else it stays. A run of another kind, or one that is gone,
 * is left alone (no write). A cap that moved under every read is left as it is, with a warning: the run then stops where
 * it would have stopped before P16.
 */
export async function grantItemLinkAllowance(runId: string, topics: number): Promise<ItemLinkGrant> {
  const allowance = itemLinkAllowance(topics);
  let callCap = 0;
  for (let attempt = 0; attempt < CAS_TRIES; attempt++) {
    const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { kind: true, callCap: true, callCount: true } });
    if (!run) return { allowance, callCap: 0, raised: false };
    callCap = run.callCap;
    if (!ALLOWANCE_KINDS.has(run.kind as RunKind)) return { allowance, callCap, raised: false };
    const want = run.callCount + allowance;
    if (callCap >= want) return { allowance, callCap, raised: false };
    const cas = await prisma.conceptRun.updateMany({ where: { id: runId, callCap }, data: { callCap: want } });
    if (cas.count) return { allowance, callCap: want, raised: true };
  }
  console.warn(`[concept-team-allowance] run ${runId}: its call cap moved under ${CAS_TRIES} reads — no allowance granted`);
  return { allowance, callCap, raised: false };
}
