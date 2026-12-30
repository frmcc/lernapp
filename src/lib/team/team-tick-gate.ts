// The team tick's gate (docs/infrastructure.md › "Cloud Scheduler"). NOT IN USE since 2026-11-26: the rented server runs
// the clock, its cron ticks the drain route directly (docs/flat-rate-server.md), and the Scheduler jobs concept-team-tick
// and concept-team-backstop are paused. It matters again only on the way back to Cloud Run. What it does there:
// concept-team-tick calls srs-saas-uni-eu (billed per request) every 10 min; `wakeReasons` reads the database, and the
// tick goes on to srs-saas (then billed per instance, meant to scale to zero) only when:
//   • that tick would act now (the duties in `TICK_DUTIES`, read through the tick's own functions), or
//   • work on srs-saas lives only as long as requests reach it (a slice, a beaten job, the Abendkapitel run, a NotebookLM
//     kickoff, a Uni notebook build), or
//   • a Stundenplan event starts within LECTURE_PREWARM_MS or started within LECTURE_LATE_MS (the hall opens warm).
// Open work that no clause keeps alive is named in `blind`: logged, never forwarded. Read-only.
// Fails OPEN: a probe that throws, or one that runs out of budget, forwards (cost, never a stall). A failed GATE (wrong
// secret, an old revision) forwards nothing; concept-team-backstop (02:05, straight to the drain route) covers that case.
// Callers: src/app/api/concepts/team/gate/route.ts and the drain route's shadow. Suites: tests/test-team-tick-gate.ts, -2.ts.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { CODE_ROLES, PRIORITY_CLASS, readyWhere } from "@/lib/concepts/concept-team-contract";
import { nightStart, weekStart } from "@/lib/concepts/concept-team-dag";
import { nightPeriodKey, periodicRunsDue, weekPeriodKey } from "@/lib/concepts/concept-team-periods";
import { readyCount } from "@/lib/concepts/concept-team-queue";
import { heldGrades } from "@/lib/concepts/concept-grade-hold";
import { STALE_JOB_MS, jobIsLive } from "@/lib/concepts/concept-slots";
import { NOTEBOOK_POLICY, dueNow, kickoffsInFlight, leaseFree, needsSweep, notebookAccess, pollDue } from "@/lib/concepts/concept-notebook-store";
import { imageAccess, imagesInFlight, needsImageSweep } from "@/lib/concepts/concept-image-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { autoVideosOn, mayRun } from "@/lib/concepts/concept-notebook-auto";
import { AUTH_TEXTS, TEXT } from "@/lib/quiz/concept-nlm-text";
import { hasRecoverableWork, teamUsers } from "@/lib/team/team-kick";

export type WakeReason =
  | "force" | "probe-error"                          // the owner's {"force":true}; fail-open
  | "slice" | "job" | "uni-notebook"                 // keep-alive: work on srs-saas that only requests keep up
  | "night" | "week" | "ready" | "held" | "recover"  // the tick's duties
  | "nlm-kickoff" | "nlm-due"
  | "image-due"
  | "lecture";                                       // not a duty: the lecture hall opens warm
/** Work the gate leaves for later on purpose: logged, never forwarded. */
export type Deferred = "ready-quota" | "nlm-later";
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
  sweepConceptNotebooks: ["nlm-kickoff", "nlm-due"],
  sweepConceptImages: ["image-due"],
} as const satisfies Record<string, readonly WakeReason[]>;

export const GATE_TICK_MS = 10 * 60_000;            // concept-team-tick's cadence (*/10)
export const PROBE_BUDGET_MS = 10_000;              // + FORWARD_TIMEOUT_MS + a cold worker < the job's 90 s deadline
export const FORWARD_TIMEOUT_MS = 65_000;
export const RENDER_POLL_AWAY_MS = 30 * 60_000;     // + a gate run: ≥ 4 polls inside NOTEBOOK_POLICY.renderGiveUpMs (3 h)
export const SLOW_RETRY_AWAY_MS = 2 * 3_600_000;    // + NOTEBOOK_POLICY.authDeferMs (1 h): a retry every ~3 h away
export const LECTURE_PREWARM_MS = 12 * 60_000;      // one or two gate runs before the start …
export const LECTURE_LATE_MS = 20 * 60_000;         // … and after it: the hall opened late still opens warm
export const ACTIVE_WARM_MS = 15 * 60_000;          // his last deck read this recent: the app is warm anyway, poll at its pace
/** Jobs nothing beats stay live this long from their start. The Abendkapitel (library/daily) makes ~6 Abo calls in a row,
 *  each with a 30-min backstop and queued behind the team's; a v1 podcast polls ≤ 20 min. A finished run closes its job,
 *  so only a dead one holds a window out. (A heartbeat would make the team's background work yield to the whole run:
 *  team-drain.ts › YIELD_JOB_TYPES.) */
export const DAILY_READING_LIVE_MS = 3 * 3_600_000;
export const PODCAST_LIVE_MS = 45 * 60_000;
export const UNI_NOTEBOOK_LIVE_MS = 45 * 60_000;    // a notebook build from its last WRITE: api/uni/notebook's upsert at
                                                    // the start, then buildNotebook's count per uploaded file (an org
                                                    // notebook of a hundred files outlasts any window from its start)
export const BLIND_WINDOW_MS = 6 * 3_600_000;       // open work this young that no clause counts is named in `blind`
/** Deferral texts retried slowly while away: sign-in, no service and the notebook limit (concept-nlm-sweep.ts writes them,
 *  both languages). None of them clears by waiting an hour, and each retry away wakes the app. */
export const SLOW_ERRORS: readonly string[] = [...AUTH_TEXTS, TEXT.noService.de, TEXT.noService.en, TEXT.limit.de, TEXT.limit.en];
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
  for (const n of await prisma.uniNotebook.findMany({ where: { status: "pending", updatedAt: { gt: ago(BLIND_WINDOW_MS) } }, select: { updatedAt: true } })) {
    if (t - n.updatedAt.getTime() <= UNI_NOTEBOOK_LIVE_MS) v.forward.push("uni-notebook");
    else v.blind.push(`uni-notebook ${mins(t - n.updatedAt.getTime())}m`);
  }
  // whatever the engine (a flip back to v1 keeps it): the lecture hall opens warm
  if (await prisma.uniEvent.findFirst({ where: { start: { gt: ago(LECTURE_LATE_MS), lte: new Date(t + LECTURE_PREWARM_MS) } }, select: { id: true } })) v.forward.push("lecture");
  for (const u of await teamUsers()) await tickWouldAct(u.id, now, v);
}

/** What drain/route.ts › POST (phase "tick") would do for this team account at `now` (exported for the suites). */
export async function tickWouldAct(userId: string, now: Date, v: TickVerdict = empty()): Promise<TickVerdict> {
  const t = now.getTime();
  const drainer = await prisma.conceptDrainer.findUnique({ where: { userId }, select: { lastActiveAt: true, quotaPauseUntil: true } });
  const active = !!drainer?.lastActiveAt && t - drainer.lastActiveAt.getTime() <= ACTIVE_WARM_MS;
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
  // the NotebookLM sweep that follows every kick (without the grant the sweep returns at once)
  if (await notebookAccess(userId)) {
    if ((await kickoffsInFlight(userId, now)) > 0) v.forward.push("nlm-kickoff");
    if (await sweepDueAway(userId, now)) v.forward.push("nlm-due");
    else if (await needsSweep(userId, now)) {
      if (active) v.forward.push("nlm-due");
      else v.deferred.push("nlm-later");
    }
  }
  // the personal Gemini-Abo Merkbild sweep (docs/concepts-merkbild.md)
  if (await imageAccess(userId)) {
    if ((await imagesInFlight(userId, now)) > 0 || (await needsImageSweep(userId, now))) v.forward.push("image-due");
  }
  return v;
}

/** `concept-notebook-store.ts › needsSweep` with nobody watching, sharing its lease and due predicates:
 *  • renders inside NOTEBOOK_POLICY.renderGiveUpMs are due RENDER_POLL_AWAY_MS after their last poll, or at the store's
 *    pollEveryMs once they have started missing (concept-nlm-sweep.ts › checkOne re-queues them after missLimit misses);
 *  • renders past it are due SLOW_RETRY_AWAY_MS after their last poll: with the account up that poll ends them, and
 *    during a sign-in or wrapper outage (every poll fails, the row stays rendering) they never keep the app warm;
 *  • rows deferred with a SLOW_ERRORS text are due SLOW_RETRY_AWAY_MS after the deferral ran out. An in-app re-login
 *    clears sign-in rows at once (wakeAuthPaused); a transient 403, or a wrapper fixed outside the app, does not. */
export async function sweepDueAway(userId: string, now: Date): Promise<boolean> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  // an automatic video waits while his switch is off: it never wakes the app (concept-notebook-auto.ts › mayRun)
  const runnable = mayRun(await autoVideosOn(userId));
  const slow = [...SLOW_ERRORS];
  const giveUp = ago(NOTEBOOK_POLICY.renderGiveUpMs);
  const inTime: Prisma.ConceptNotebookWhereInput = { OR: [{ startedAt: null }, { startedAt: { gt: giveUp } }] };
  const row = await prisma.conceptNotebook.findFirst({
    where: {
      userId, AND: [leaseFree(now)],
      OR: [
        // SQL NOT IN drops NULL rows: the error-free rows need their own term
        { status: "pending", AND: [dueNow(now), runnable, { OR: [{ error: null }, { error: { notIn: slow } }] }] },
        { status: "pending", error: { in: slow }, AND: [runnable], notBefore: { lte: ago(SLOW_RETRY_AWAY_MS) } },
        { status: "rendering", AND: [inTime, { OR: [{ checkedAt: null }, { checkedAt: { lte: ago(RENDER_POLL_AWAY_MS) } }] }] },
        { status: "rendering", misses: { gt: 0 }, AND: [inTime, pollDue(now)] },
        { status: "rendering", startedAt: { lte: giveUp }, OR: [{ checkedAt: null }, { checkedAt: { lte: ago(SLOW_RETRY_AWAY_MS) } }] },
      ],
    },
    select: { id: true },
  });
  return row !== null;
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
/** The sweep's half of the shadow: a kick while the gate would have stayed idle, unless it held NotebookLM rows back on purpose. */
export function sweepMiss(v: TickVerdict, kicked: number, userId: string): string | null {
  if (v.forward.length || !kicked || v.deferred.includes("nlm-later")) return null;
  return `[tick-gate] shadow MISS: the sweep kicked ${kicked} for ${userId}`;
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
