// ops · list the Konzept-Lernen team runs a killed writer left stranded, oldest first (read only; run it before the heal ships)
/**
 * concept-team-stranded-runs.ts — the team runs a process killed mid-slice (a deploy) left stranded between a task's end,
 * the run's recount and its settle (`src/lib/concepts/concept-team-stranded.ts`):
 *
 *   npx tsx scripts/concept-team-stranded-runs.ts                         # every account
 *   npx tsx scripts/concept-team-stranded-runs.ts --user me@example.com   # one account
 *
 * READ ONLY: no recount, no settle, no job close, no push — it only reads. It lists every stranded run at ANY age,
 * oldest first. Once the heal is deployed, a run active within the heal window (48 h) heals by itself on its account's
 * next slice — an upload then gets its job's end, „Konzepte gespeichert“ and its T1 videos —; an older one is marked
 * „yours“: the heal leaves it alone, so it never pushes or arms videos days late, and the owner decides what it gets.
 * Below the runs: team uploads and Übungsblätter killed before their run existed (`strandedJobs`, bug sweep 2026-11-26) —
 * within the window the heal removes what each stored, closes its job `error` and pushes „… fehlgeschlagen“ once.
 * Against prod through .env (TURSO_DATABASE_URL); the banner names the database it read, never its URL.
 */
// MUST STAY THE FIRST IMPORT: `src/lib/db.ts` picks its adapter at import time (scripts/backup-turso.ts says why).
import "dotenv/config";

import { prisma } from "../src/lib/db";
import { STRANDED_GRACE_MS, STRANDED_WINDOW_MS, strandedJobs, strandedRuns, type StrandedRun, type StrandedState } from "../src/lib/concepts/concept-team-stranded";

const argv = process.argv.slice(2);
const value = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

/** The same truthiness `src/lib/db.ts` branches on (scripts/backup-turso.ts › resolvedTarget). */
const target = process.env.TURSO_DATABASE_URL
  ? "Turso (libSQL) — PRODUCTION"
  : `local SQLite ${process.env.DATABASE_URL?.startsWith("file:") ? process.env.DATABASE_URL : "file:./dev.db"}`;

const WHAT: Record<StrandedState, string> = {
  blocked: "a waiting task counts a dep that ended — the heal recounts and settles",
  ended: "every task ended, the run never closed — the heal settles it (job end, push, videos)",
  job: "the run closed, its job stayed open — the heal closes the job (push, videos)",
};

const HOUR_MS = 3_600_000;
function age(ms: number): string {
  const h = Math.floor(ms / HOUR_MS);
  return h >= 48 ? `${Math.floor(h / 24)} d ${h % 24} h` : h >= 1 ? `${h} h ${Math.floor((ms % HOUR_MS) / 60_000)} min` : `${Math.floor(ms / 60_000)} min`;
}

async function main() {
  const now = new Date();
  const email = value("user");
  const users = email
    ? await prisma.user.findMany({ where: { email }, select: { id: true, email: true } })
    : await prisma.user.findMany({ where: { id: { in: (await prisma.conceptRun.groupBy({ by: ["userId"] })).map((g) => g.userId) } }, select: { id: true, email: true } });
  if (email && !users.length) {
    console.error(`No user ${email} in ${target}.`);
    process.exit(2);
  }
  console.log(`database ${target}`);
  console.log(`now ${now.toISOString()} · grace ${STRANDED_GRACE_MS / 60_000} min · heal window ${STRANDED_WINDOW_MS / HOUR_MS} h · read only\n`);
  for (const [state, what] of Object.entries(WHAT)) console.log(`  ${state.padEnd(8)}${what}`);
  console.log("");

  let total = 0, yours = 0;
  for (const user of users) {
    for (const j of await strandedJobs(user.id, now, Infinity)) {
      const quietMs = now.getTime() - j.lastBeatAt.getTime(), old = quietMs > STRANDED_WINDOW_MS;
      total++;
      if (old) yours++;
      console.log(`${user.email ?? user.id} — killed before its run: ${age(quietMs).padEnd(12)}${j.type.padEnd(20)}${j.jobId} · ${j.subjectMain}`
        + (old ? "  ← yours: older than the window, the heal leaves it" : "  ← closed error with one push once deployed"));
    }
    const runs: StrandedRun[] = await strandedRuns(user.id, now, Infinity);
    if (!runs.length) continue;
    const rows = await prisma.conceptRun.findMany({ where: { id: { in: runs.map((r) => r.runId) } }, select: { id: true, label: true, subjectMain: true, createdAt: true } });
    const info = new Map(rows.map((r) => [r.id, r]));
    console.log(`${user.email ?? user.id} — ${runs.length} stranded`);
    for (const r of runs) {
      const quietMs = now.getTime() - r.lastActiveAt.getTime();
      const old = quietMs > STRANDED_WINDOW_MS;
      const run = info.get(r.runId);
      total++;
      if (old) yours++;
      console.log([
        `  ${age(quietMs).padEnd(12)}`, r.state.padEnd(8), r.kind.padEnd(8), r.status.padEnd(10), r.runId,
        r.jobId ? ` job ${r.jobId}` : "", run ? ` · ${run.label || run.subjectMain || "—"} · created ${run.createdAt.toISOString().slice(0, 16)}Z` : "",
        old ? "  ← yours: older than the window, the heal leaves it" : "  ← heals by itself once deployed",
      ].join(""));
    }
    console.log("");
  }
  console.log(total ? `${total} stranded run(s) or job(s); ${yours} older than ${STRANDED_WINDOW_MS / HOUR_MS} h (yours to decide).` : "No stranded run or job.");
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
