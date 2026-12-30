// ops · list the team runs whose item reduces failed with their replies kept, and reduce chosen runs again (read only without --apply)
/**
 * concept-team-reduce-again-runs.ts — the item tasks (first questions, their blind checks) whose reducer threw three times and
 * failed with the model's reply kept (`src/lib/concepts/concept-team-reduce-again.ts`). 2026-11-25/26: four uploads ended
 * „degraded“ with items missing behind „[team] reduce of … threw: fetch failed“ (`docs/concepts-team-queue.md › "Reduce again"`).
 *
 *   npx tsx scripts/concept-team-reduce-again-runs.ts --user me@example.com --since 2026-11-25    # the account's runs with failed reduces
 *   npx tsx scripts/concept-team-reduce-again-runs.ts --run <runId>,<runId>                       # what each run would get
 *   npx tsx scripts/concept-team-reduce-again-runs.ts --run <runId>,<runId> --apply               # write it
 *
 * READ ONLY without `--apply`. With it, and only for the runs `--run` names in full: each revivable task goes back to
 * `reducing` (tries reset) and its run reopens; the app's next team tick (≤ 10 min) reduces them from the kept replies — no
 * model call for the reduce, the drafts' blind checks and at most one re-author per lecture follow inside the run's own
 * call cap. No push, no videos (the run's job stays closed). Run it only AFTER the fix is deployed: an undeployed app
 * would fail the same reduces again. A kept reply is cleared 30 days after its task ended.
 * Against prod through .env (TURSO_DATABASE_URL); the banner names the database, never its URL.
 */
// MUST STAY THE FIRST IMPORT: `src/lib/db.ts` picks its adapter at import time (scripts/backup-turso.ts says why).
import "dotenv/config";

import { prisma } from "../src/lib/db";
import { TEAM_TASK_ERRORS } from "../src/lib/concepts/concept-team-policy";
import { failedReduces, reduceAgain } from "../src/lib/concepts/concept-team-reduce-again";

const argv = process.argv.slice(2);
const value = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const apply = argv.includes("--apply");

/** The same truthiness `src/lib/db.ts` branches on (scripts/backup-turso.ts › resolvedTarget). */
const target = process.env.TURSO_DATABASE_URL
  ? "Turso (libSQL) — PRODUCTION"
  : `local SQLite ${process.env.DATABASE_URL?.startsWith("file:") ? process.env.DATABASE_URL : "file:./dev.db"}`;

/** The runs of one account that hold a failed reduce since `since`, oldest first. */
async function runsOf(email: string, since: Date): Promise<string[]> {
  const user = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  if (!user) {
    console.error(`No user ${email} in ${target}.`);
    process.exit(2);
  }
  const rows = await prisma.conceptTask.findMany({
    where: { userId: user.id, status: "failed", error: { startsWith: `${TEAM_TASK_ERRORS.reduce}:` }, output: { not: null }, finishedAt: { gte: since } },
    select: { runId: true, finishedAt: true }, orderBy: { finishedAt: "asc" },
  });
  return [...new Set(rows.map((r) => r.runId))];
}

async function main() {
  const named = (value("run") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const email = value("user");
  if (!named.length && !email) {
    console.error("Name runs (--run <id>,<id>) or an account (--user <email> [--since <yyyy-mm-dd>]).");
    process.exit(2);
  }
  if (apply && !named.length) {
    console.error("--apply writes only to runs named in full with --run.");
    process.exit(2);
  }
  const since = new Date(`${value("since") ?? "2026-11-25"}T00:00:00Z`);
  const runIds = named.length ? named : await runsOf(email as string, since);
  console.log(`database ${target}`);
  console.log(`${apply ? "APPLY — failed reduces go back to `reducing`, their runs reopen" : "read only — nothing is written (add --apply to write)"}\n`);
  if (!runIds.length) console.log("No run with a failed reduce and a kept reply.");

  for (const runId of runIds) {
    const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { kind: true, status: true, subjectMain: true, callCount: true, callCap: true, completedAt: true } });
    if (!run) {
      console.log(`run ${runId}: not found\n`);
      continue;
    }
    const tasks = await failedReduces(runId);
    console.log(`run ${runId} · ${run.kind} · ${run.subjectMain} · ${run.status} · ${run.callCount}/${run.callCap} calls · closed ${run.completedAt?.toISOString() ?? "—"}`);
    for (const t of tasks) console.log(`  ${t.revive ? "REDUCE AGAIN" : "leave       "} ${t.key} (${t.role}, reply ${t.replyChars} chars) — ${t.revive ? t.error : t.why}`);
    if (!tasks.length) console.log("  no failed reduce with a kept reply");
    if (apply) {
      const done = await reduceAgain(runId);
      console.log(`  → ${done?.revived.length ?? 0} task(s) back to reducing${done?.revived.length ? "; the next team tick reduces them" : ""}`);
    }
    console.log("");
  }
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
