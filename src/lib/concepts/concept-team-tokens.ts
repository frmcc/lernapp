/**
 * What a team run's model calls spent (P6b, real-run finding 5; docs/concepts-team.md › „Budget
 * und Run caps“): the tokens each task's calls reported — every call of it since P9b (Should 8,
 * `concept-team-queue.ts › saveTaskOutput`, `› saveCallCost`) —, summed per role at the tier the
 * task ran and per run, and a build's output budget (`tokenBudgetOf`: the floor
 * `CONCEPT_POLICY.team.lectureOutputTokenBudget`, or `outputTokensPerTextPage` × the text pages
 * the run recorded, whichever is larger). A warning only: nothing stops or parks on it.
 *
 * `concept-team-view.ts` puts the sums into every run view and lecture build view and appends
 * `withTokenWarning` to a build's progress, waiting and done lines; `concept-team-runs.ts ›
 * settleRun` reads `runTokens` for the settle push. Pure except `runTokens` (one read; [P9g review] it loads `@/lib/db` at
 * the call, so a pure caller never builds the client).
 */
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import {
  ROLE_STATIC, TEAM_ROLES,
  type ModelTier, type RunKind, type TeamRole, type TeamRoleTokens, type TeamRunTokens,
} from "@/lib/concepts/concept-team-contract";
import { isCodeRole } from "@/lib/concepts/concept-team-policy";

/** The run kinds that build lectures (upload, import): the only ones held to a budget. */
const BUILD_KINDS = new Set<RunKind>(["upload", "import"]);

type TokenTask = { role: string; tier: string | null; calls: number; inputTokens: number | null; outputTokens: number | null };
type TeamPolicy = ConceptPolicy["team"];

/** The tier a task ran at: its override, else its role's default; null for a code step. */
export function tierOfTask(t: { role: string; tier: string | null }): ModelTier | null {
  if (isCodeRole(t.role) || !(t.role in ROLE_STATIC)) return null;
  return t.tier === "pro" || t.tier === "flash" ? t.tier : ROLE_STATIC[t.role as TeamRole].tier;
}

/** What `tokenBudgetOf` reads of a run: its kind and the text pages it recorded. */
export interface TokenRun { kind: RunKind; textPages?: number | null }

/** The text pages a run recorded (`concept-team-runs.ts › createRun` writes the count that sized
 *  its call cap into the run's summary, which every later writer spreads); null when it has none.
 *  The summary as stored or parsed. */
export function runTextPages(summary: string | Record<string, unknown> | null | undefined): number | null {
  let v: unknown = null;
  try { v = (typeof summary === "string" ? JSON.parse(summary) : summary)?.textPages; } catch { v = null; }
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null;
}

/** The output budget a run is held to: an upload or import run (a build) the larger of
 *  `team.lectureOutputTokenBudget` and `team.outputTokensPerTextPage` × its text pages (unknown:
 *  the floor), every other kind — and a floor of 0 — none. */
export function tokenBudgetOf(run: TokenRun, team: TeamPolicy = CONCEPT_POLICY.team): number | null {
  if (!BUILD_KINDS.has(run.kind) || team.lectureOutputTokenBudget <= 0) return null;
  return Math.max(team.lectureOutputTokenBudget, team.outputTokensPerTextPage * (run.textPages ?? 0));
}

/**
 * What a run's calls reported, from its task rows: per role at the tier each task ran (its
 * override, else the role's default) and in total. Code steps and roles without a call are left
 * out; a coalesced follower carries neither calls nor tokens (its lead does). A row sums every
 * call of its task — the format reminder's, a retry's, one that timed out without a reply. Pure.
 */
export function runTokensOf(tasks: readonly TokenTask[], run: TokenRun, team: TeamPolicy = CONCEPT_POLICY.team): TeamRunTokens {
  const rows = new Map<string, TeamRoleTokens>();
  for (const t of tasks) {
    const tier = tierOfTask(t);
    const input = t.inputTokens ?? 0, output = t.outputTokens ?? 0;
    if (tier === null || (!t.calls && !input && !output)) continue;
    const role = t.role as TeamRole;
    const row = rows.get(`${role}|${tier}`) ?? { role, tier, calls: 0, input: 0, output: 0 };
    row.calls += t.calls; row.input += input; row.output += output;
    rows.set(`${role}|${tier}`, row);
  }
  const byRole = [...rows.values()].sort((a, b) => TEAM_ROLES.indexOf(a.role) - TEAM_ROLES.indexOf(b.role) || (a.tier === b.tier ? 0 : a.tier === "pro" ? -1 : 1));
  const input = byRole.reduce((s, r) => s + r.input, 0), output = byRole.reduce((s, r) => s + r.output, 0);
  const budget = tokenBudgetOf(run, team);
  return { input, output, byRole, budget, overBudget: budget !== null && output > budget };
}

/** The runs' tokens by run id (one read), for a caller without their task rows (the settle push);
 *  each run's summary (stored or parsed) gives its text pages. */
export async function runTokens(runs: readonly { id: string; kind: string; summary?: string | Record<string, unknown> }[], team: TeamPolicy = CONCEPT_POLICY.team): Promise<Map<string, TeamRunTokens>> {
  if (!runs.length) return new Map();
  // [P9g review] Loaded on the read only: the offline measure (`scripts/concept-team-accounting.ts`) imports this file's pure half.
  const { prisma } = await import("@/lib/db");
  const tasks = await prisma.conceptTask.findMany({
    where: { runId: { in: runs.map((r) => r.id) } }, select: { runId: true, role: true, tier: true, calls: true, inputTokens: true, outputTokens: true },
  });
  return new Map(runs.map((r) => [r.id, runTokensOf(tasks.filter((t) => t.runId === r.id), { kind: r.kind as RunKind, textPages: runTextPages(r.summary) }, team)]));
}

/** „1,31 Mio.“ / „1.31M“, „768 Tsd.“ / „768k“. */
function tokenAmount(n: number, en: boolean): string {
  if (n >= 999_500) {
    const m = String(Math.round(n / 10_000) / 100);
    return en ? `${m}M` : `${m.replace(".", ",")} Mio.`;
  }
  return en ? `${Math.round(n / 1000)}k` : `${Math.round(n / 1000)} Tsd.`;
}

/** „Ausgabe-Tokens über dem Budget: 1,31 Mio. von 1,2 Mio.“ — null while within it (or unbudgeted). */
export function tokenWarningText(tokens: Pick<TeamRunTokens, "output" | "budget" | "overBudget"> | null | undefined, language: string): string | null {
  if (!tokens?.overBudget || tokens.budget === null) return null;
  const en = language === "english";
  return en
    ? `output tokens over budget: ${tokenAmount(tokens.output, true)} of ${tokenAmount(tokens.budget, true)}`
    : `Ausgabe-Tokens über dem Budget: ${tokenAmount(tokens.output, false)} von ${tokenAmount(tokens.budget, false)}`;
}

/** `line` with the token warning appended when the run is over its budget. */
export function withTokenWarning(line: string, tokens: TeamRunTokens | null | undefined, language: string): string {
  const warn = tokenWarningText(tokens, language);
  return warn ? `${line} · ${warn}` : line;
}
