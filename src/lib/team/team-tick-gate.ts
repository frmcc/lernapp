// The team tick's gate (docs/infrastructure.md › "Cloud Scheduler"). NOT IN USE since 2026-11-26: the rented server runs
// the clock, its cron ticks the drain route directly (docs/flat-rate-server.md), and the Scheduler jobs concept-team-tick
// and concept-team-backstop are paused. It matters again only on the way back to Cloud Run. What it does there:
// concept-team-tick calls srs-saas-uni-eu (billed per request) every 10 min; `wakeReasons` reads the database, and the
// tick goes on to srs-saas (then billed per instance, meant to scale to zero) only when:
//   • that tick would act now (the duties in `TICK_DUTIES`, read through the tick's own functions), or
//   • work on srs-saas lives only as long as requests reach it (a slice, a beaten job), or
//   • a Stundenplan event starts within LECTURE_PREWARM_MS or started within LECTURE_LATE_MS (the hall opens warm).
// Open work that no clause keeps alive is named in `blind`: logged, never forwarded. Read-only.
// Fails OPEN: a probe that throws, or one that runs out of budget, forwards (cost, never a stall). A failed GATE (wrong
// secret, an old revision) forwards nothing; concept-team-backstop (02:05, straight to the drain route) covers that case.
// Callers: src/app/api/concepts/team/gate/route.ts and the drain route's shadow. Suites: tests/test-team-tick-gate.ts, -2.ts.
import { prisma } from "@/lib/db";
import { CODE_ROLES, PRIORITY_CLASS, readyWhere } from "@/lib/concepts/concept-team-contract";
import { nightStart, weekStart } from "@/lib/concepts/concept-team-dag";
import { nightPeriodKey, periodicRunsDue, weekPeriodKey } from "@/lib/concepts/concept-team-periods";
import { readyCount } from "@/lib/concepts/concept-team-queue";
import { heldGrades } from "@/lib/concepts/concept-grade-hold";
import { STALE_JOB_MS, jobIsLive } from "@/lib/concepts/concept-slots";
import { imageAccess, imagesInFlight, needsImageSweep } from "@/lib/concepts/concept-image-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { hasRecoverableWork, teamUsers } from "@/lib/team/team-kick";

export type WakeReason =
  | "force" | "probe-error"                          // the owner's {"force":true}; fail-open
  | "slice" | "job"                                  // keep-alive: work on srs-saas that only requests keep up
  | "night" | "week" | "ready" | "held" | "recover"  // the tick's duties
  | "image-due"
  | "lecture";                                       // not a duty: the lecture hall opens warm
/** Work the gate leaves for later on purpose: logged, never forwarded. */
export type Deferred = "ready-quota";
export interface TickVerdict { forward: WakeReason[]; deferred: Deferred[]; blind: string[] }
const empty = (): TickVerdict => ({ forward: [], deferred: [], blind: [] });

/** The tick's calls → the reasons that cover them. tests/test-team-tick-gate-2.ts reads the drain route's value imports and
 *  startDrainIfIdle's start conditions, and fails on a call listed neither here nor in its plumbing list: a new tick duty
 *  needs its clause here. */
export const TICK_DUTIES = {
  ensurePeriodicRuns: ["night", "week"],
  hasLiveSlice: ["slice"],
  readyCount: ["ready"],
  heldGrades: ["held"],
  hasRecoverableWork: ["recover"],
  sweepConceptImages: ["image-due"],
} as const satisfies Record<string, readonly WakeReason[]>;

export const GATE_TICK_MS = 10 * 60_000;            // concept-team-tick's cadence (*/10)
export const PROBE_BUDGET_MS = 10_000;              // + FORWARD_TIMEOUT_MS + a cold worker < the job's 90 s deadline
export const FORWARD_TIMEOUT_MS = 65_000;
export const LECTURE_PREWARM_MS = 12 * 60_000;      // one or two gate runs before the start …
export const LECTURE_LATE_MS = 20 * 60_000;         // … and after it: the hall opened late still opens warm
/** Jobs nothing beats stay live this long from their start. The Abendkapitel (library/daily) makes ~6 Abo calls in a row,
 *  each with a 30-min backstop and queued behind the team's; a v1 podcast polls ≤ 20 min. A finished run closes its job,
 *  so only a dead one holds a window out. (A heartbeat would make the team's background work yield to the whole run:
 *  team-drain.ts › YIELD_JOB_TYPES.) */
export const DAILY_READING_LIVE_MS = 3 * 3_600_000;
export const PODCAST_LIVE_MS = 45 * 60_000;
export const BLIND_WINDOW_MS = 6 * 3_600_000;       // open work this young that no clause counts is named in `blind`
const unbeatenLiveMs = (type: string): number => (type === "daily_reading" ? DAILY_READING_LIVE_MS : type.startsWith("podcast_") ? PODCAST_LIVE_MS : 0);
const mins = (ms: number) => Math.round(ms / 60_000);

/** The decision at `now`. Never throws. */
export async function wakeReasons(now: Date, budgetMs = PROBE_BUDGET_MS): Promise<TickVerdict> {
  const v = empty();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => { timer = setTimeout(() => resolve("timeout"), budgetMs); });
  try {
    if ((await Promise.race([collect(now, v).then(() => "done" as const), timeout])) === "timeout") v.forward.push("probe-error");
  } catch (err) {
    console.error("[tick-gate] a probe failed — forwarding anyway:", err);
    v.forward.push("probe-error");
  } finally {
    clearTimeout(timer);
  }
  return { forward: [...new Set(v.forward)], deferred: [...new Set(v.deferred)], blind: v.blind.slice(0, 8) };
}

async function collect(now: Date, v: TickVerdict): Promise<void> {
  const t = now.getTime();
  const ago = (ms: number) => new Date(t - ms);
  if (await prisma.conceptDrainer.findFirst({
    where: { OR: [{ leaseUntil: { gt: now } }, { heartbeatAt: { gt: ago(CONCEPT_POLICY.team.drainerLeaseMs) } }] }, select: { id: true },
  })) v.forward.push("slice"); // the heartbeat window covers the hand-over's release → re-acquire gap
  const jobs = await prisma.backgroundJob.findMany({
    where: { status: { in: ["pending", "processing"] }, OR: [{ updatedAt: { gt: ago(STALE_JOB_MS) } }, { createdAt: { gt: ago(BLIND_WINDOW_MS) } }] },
    select: { id: true, type: true, status: true, updatedAt: true, createdAt: true },
  });
  const counted = (j: (typeof jobs)[number]) => jobIsLive(j, now) || t - j.createdAt.getTime() <= unbeatenLiveMs(j.type);
  if (jobs.some(counted)) v.forward.push("job");
  const uncounted = jobs.filter((j) => !counted(j));
  if (uncounted.length) {
    // A team run's job belongs to the run clauses (ready, recover); the rest is work nothing here keeps alive.
    const runJobs = new Set((await prisma.conceptRun.findMany({ where: { jobId: { in: uncounted.map((j) => j.id) } }, select: { jobId: true } })).map((r) => r.jobId));
    for (const j of uncounted) if (!runJobs.has(j.id)) v.blind.push(`job ${j.type} ${mins(t - j.createdAt.getTime())}m`);
  }
  // whatever the engine (a flip back to v1 keeps it): the lecture hall opens warm
  if (await prisma.uniEvent.findFirst({ where: { start: { gt: ago(LECTURE_LATE_MS), lte: new Date(t + LECTURE_PREWARM_MS) } }, select: { id: true } })) v.forward.push("lecture");
  for (const u of await teamUsers()) await tickWouldAct(u.id, now, v);
}

/** What drain/route.ts › POST (phase "tick") would do for this team account at `now` (exported for the suites). */
export async function tickWouldAct(userId: string, now: Date, v: TickVerdict = empty()): Promise<TickVerdict> {
  const t = now.getTime();
  const drainer = await prisma.conceptDrainer.findUnique({ where: { userId }, select: { lastActiveAt: true, quotaPauseUntil: true } });
  // ensurePeriodicRuns: a due run is missing, or one of its start tasks is (a createRun killed before its enqueue)
  const due = periodicRunsDue(t, drainer?.lastActiveAt?.getTime() ?? null);
  const runs = [
    ...due.nights.map((n) => ({ why: "night" as const, kind: "night", key: nightPeriodKey(n.studyDay), start: nightStart(n.studyDay, new Date(n.startMs)) })),
    ...(due.week ? [{ why: "week" as const, kind: "week", key: weekPeriodKey(due.week), start: weekStart(due.week) }] : []),
  ];
  for (const r of runs) {
    const run = await prisma.conceptRun.findFirst({ where: { userId, kind: r.kind, periodKey: r.key }, select: { id: true } });
    const have = run ? await prisma.conceptTask.count({ where: { runId: run.id, key: { in: r.start.map((s) => s.key) } } }) : 0;
    if (have < r.start.length) v.forward.push(r.why);
  }
  // startDrainIfIdle's three reasons to start a slice
  if ((await readyCount(userId, now)) > 0) {
    if (await claimable(userId, now, drainer?.quotaPauseUntil ?? null)) v.forward.push("ready");
    else v.deferred.push("ready-quota");
  }
  if ((await heldGrades(userId, now, "waiting")) > 0) v.forward.push("held");
  if (await hasRecoverableWork(userId, now)) v.forward.push("recover");
  // the personal Gemini-Abo Merkbild sweep (docs/concepts-merkbild.md)
  if (await imageAccess(userId)) {
    if ((await imagesInFlight(userId, now)) > 0 || (await needsImageSweep(userId, now))) v.forward.push("image-due");
  }
  return v;
}

/** A quota pause holds every class ≥ 1 model task on every lane (concept-team-policy.ts › laneAccepts: the quotaPaused check
 *  comes before the API lane). Ready work therefore counts when it is class 0 or a code role, or when the pause ends before
 *  the next gate run (the slice that starts then lingers, sittingMs 15 min, into the probe). */
async function claimable(userId: string, now: Date, pauseUntil: Date | null): Promise<boolean> {
  if (!pauseUntil || pauseUntil.getTime() <= now.getTime() + GATE_TICK_MS) return true;
  return (await prisma.conceptTask.count({
    where: {
      userId, status: { in: ["queued", "parked"] }, ...readyWhere(now),
      AND: [{ OR: [{ priorityClass: { lte: PRIORITY_CLASS.interactive } }, { role: { in: [...CODE_ROLES] } }] }],
    },
  })) > 0;
}

/** The drain route's shadow line for a tick that did not come through the gate: what the gate would have decided, beside
 *  what the tick did. „MISS“ when the gate would have stayed idle while the tick started a slice; „quota-held“ instead
 *  while an account's quota pause holds ready work back on purpose (with one team account, that is the slice's own). */
export function shadowLine(v: TickVerdict, started: number): string {
  const idle = !v.forward.length;
  const held = idle && started > 0 && v.deferred.includes("ready-quota");
  const blind = v.blind.length ? `, blind: ${v.blind.join("; ")}` : "";
  const mark = idle && started > 0 ? (held ? " — quota-held" : " — MISS") : "";
  return `[tick-gate] shadow: gate ${idle ? "idle" : `forward (${v.forward.join(",")})`}, tick started ${started}${blind}${mark}`;
}
/** TEAM_TICK_MAIN_URL as an origin: https, no path, and never `ownHost` (a forward to itself would meet its closed drain). */
export function mainOrigin(raw: string | undefined, ownHost: string | null): string | null {
  try {
    const u = new URL((raw ?? "").trim());
    if (u.protocol !== "https:" || (u.pathname !== "/" && u.pathname !== "") || u.search || u.host === ownHost) return null;
    return u.origin;
  } catch {
    return null;
  }
}

export interface Forward { outcome: "forwarded" | "refused" | "failed" | "timeout"; status: number | null; ms: number; error?: string }

/** Today's tick, byte for byte: POST <main>/api/concepts/team/drain {"phase":"tick"} with the Bearer secret. The route
 *  awaits it, because the worker's CPU stops once it answers. */
export async function forwardTick(main: string, secret: string, reasons: readonly string[], fetchImpl: typeof fetch = fetch): Promise<Forward> {
  const t0 = Date.now();
  try {
    const res = await fetchImpl(`${main}/api/concepts/team/drain`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", "x-tick-gate": reasons.join(",") },
      body: JSON.stringify({ phase: "tick" }),
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
    return { outcome: res.ok ? "forwarded" : "refused", status: res.status, ms: Date.now() - t0 };
  } catch (err) {
    const timeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return { outcome: timeout ? "timeout" : "failed", status: null, ms: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
  }
}
