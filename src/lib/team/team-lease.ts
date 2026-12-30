// One drainer per user (ConceptDrainer): acquire with the kicking request's origin, heartbeat, fence,
// release, and the kick, activity and quota-pause signals. Every timer via TeamClock (D42). Suite: teamdrain.
import os from "node:os";
import { randomUUID } from "node:crypto";
import { isUniqueViolation, prisma } from "@/lib/db";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import type { KickReason } from "@/lib/concepts/concept-team-contract";
import type { TeamClock } from "@/lib/concepts/concept-team-types";

/**
 * All team calls of a user run inside ONE process: the in-process agy session gate then bounds
 * each login (`sessionsPerLogin()` sessions at once, default 1 — a per-process width, so Cloud Run
 * instances multiply it), and no login needs a database lease (book §4.0 F1). This file keeps
 * that "one" true across Cloud Run instances with a lease row per user:
 *
 *   acquire   a conditional update (free, or the lease expired) — or the first create, where
 *             losing the unique race (P2002) means someone else holds it;
 *   heartbeat every drainerBeatMs, only while `holder` is still us;
 *   fence     a beat that finds another holder, or a failed beat once our last lease has run
 *             out: the slice claims nothing more, lets its in-flight calls end (their CAS
 *             writes fail if the tasks were recovered elsewhere) and exits;
 *   release   only our own row, so a late release never frees someone else's lease.
 *
 * A stale lease (no beat for drainerLeaseMs) is simply acquirable: any kick takes over, and the
 * new slice recovers the dead slice's tasks first (concept-team-queue.ts › recoverStaleTasks).
 */

/**
 * Thrown through a task's `throwIfCancelled` once its slice is fenced: the task goes back to
 * `queued` with its attempt refunded (concept-team-policy.ts › classifyFailure, by name). A
 * PipelineCancelledError, because the llm layer passes exactly that class through untouched: a
 * fence met at an agy gate must not be recorded as the login's error, bench it, climb the model
 * ladder, fail over to another login or be wrapped as a subscription failure (which would
 * classify as quota).
 */
export class DrainerFencedError extends PipelineCancelledError {
  constructor() {
    super();
    this.message = "Der Hintergrund-Lauf wurde von einem anderen Server übernommen.";
    this.name = "DrainerFencedError";
  }
}

/** A drainer's identity: revision, host, process and a fresh id, so two slices of one process
 *  never mistake each other's lease for their own. */
export function drainerHolderId(): string {
  return `${process.env.K_REVISION ?? "local"}:${os.hostname()}:${process.pid}:${randomUUID()}`;
}

/** The lease one slice holds (in memory; the row is the truth). */
export interface DrainerLease {
  userId: string;
  holder: string;
  /** When the slice started (ms): the launch rule counts from here across re-acquires. */
  sliceStartedAt: number;
  /** The lease's end as last written by us (ms). */
  leaseUntil: number;
  /** Set once the lease is lost; never cleared. */
  fenced: boolean;
  /** Set by `releaseDrainer`: a beat that fires after it neither writes nor fences. */
  released?: boolean;
}

/**
 * Take the user's drainer lease, or null when another live drainer holds it. `origin` is the
 * kicking request's origin, stored as `baseUrl` for the self re-kick (D30) — an origin-less
 * kick keeps the stored one. `sliceStartedAt` continues a slice after its exit handshake
 * (the slice clock keeps running; `slices` counts new slices only).
 */
export async function acquireDrainer(
  userId: string,
  o: { holder: string; origin: string | null; clock: TeamClock; team?: ConceptPolicy["team"]; sliceStartedAt?: number },
): Promise<DrainerLease | null> {
  const team = o.team ?? CONCEPT_POLICY.team;
  const now = o.clock.now();
  const started = o.sliceStartedAt ?? now;
  const leaseUntil = now + team.drainerLeaseMs;
  const lease: DrainerLease = { userId, holder: o.holder, sliceStartedAt: started, leaseUntil, fenced: false };
  const fields = {
    holder: o.holder,
    sliceStartedAt: new Date(started),
    heartbeatAt: new Date(now),
    leaseUntil: new Date(leaseUntil),
    ...(o.origin ? { baseUrl: o.origin } : {}),
  };
  const taken = await prisma.conceptDrainer.updateMany({
    where: { userId, OR: [{ holder: null }, { holder: o.holder }, { leaseUntil: null }, { leaseUntil: { lt: new Date(now) } }] },
    data: { ...fields, ...(o.sliceStartedAt === undefined ? { slices: { increment: 1 } } : {}) },
  });
  if (taken.count === 1) return lease;
  const exists = await prisma.conceptDrainer.findUnique({ where: { userId }, select: { id: true } });
  if (exists) return null;
  try {
    await prisma.conceptDrainer.create({ data: { userId, ...fields, slices: 1 } });
    return lease;
  } catch (err) {
    if (isUniqueViolation(err)) return null;
    throw err;
  }
}

/**
 * One beat: extend our lease. False (and `lease.fenced`) when the row names another holder, or
 * when the write failed and our last lease has already run out — before that a failed beat is
 * only retried by the next one.
 */
export async function heartbeat(lease: DrainerLease, clock: TeamClock, team: ConceptPolicy["team"] = CONCEPT_POLICY.team): Promise<boolean> {
  if (lease.fenced) return false;
  if (lease.released) return true;
  const now = clock.now();
  try {
    const beat = await prisma.conceptDrainer.updateMany({
      where: { userId: lease.userId, holder: lease.holder },
      data: { heartbeatAt: new Date(now), leaseUntil: new Date(now + team.drainerLeaseMs) },
    });
    if (beat.count === 0) lease.fenced = true;
    else lease.leaseUntil = now + team.drainerLeaseMs;
  } catch (err) {
    console.warn(`[team] drainer heartbeat failed: ${err instanceof Error ? err.message : String(err)}`);
    if (now >= lease.leaseUntil) lease.fenced = true;
  }
  return !lease.fenced;
}

/** The fence as a check: throws DrainerFencedError once the lease is lost. */
export function assertNotFenced(lease: DrainerLease): void {
  if (lease.fenced) throw new DrainerFencedError();
}

/** Give our lease up (never someone else's). Best effort: an expired lease frees itself. */
export async function releaseDrainer(lease: DrainerLease): Promise<void> {
  lease.released = true;
  await prisma.conceptDrainer
    .updateMany({ where: { userId: lease.userId, holder: lease.holder }, data: { holder: null, leaseUntil: null } })
    .catch((err) => console.warn(`[team] drainer release failed: ${err instanceof Error ? err.message : String(err)}`));
}

/** Upsert one user's drainer row (a lost create race updates instead). */
async function touchDrainer(userId: string, data: { kickedAt?: Date; kickReason?: string; lastActiveAt?: Date; quotaPauseUntil?: Date | null }): Promise<void> {
  const updated = await prisma.conceptDrainer.updateMany({ where: { userId }, data });
  if (updated.count === 1) return;
  try {
    await prisma.conceptDrainer.create({ data: { userId, ...data } });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    await prisma.conceptDrainer.updateMany({ where: { userId }, data });
  }
}

/** In-process wake-ups of live slices, by user: a kick on the same instance needs no poll. */
const liveSlices = new Map<string, () => void>();

/** A live slice registers its wake-up; the returned function unregisters it. */
export function registerLiveSlice(userId: string, wake: () => void): () => void {
  liveSlices.set(userId, wake);
  return () => {
    if (liveSlices.get(userId) === wake) liveSlices.delete(userId);
  };
}

/** Is a slice of this user live in THIS process? (A kick then only wakes it.) */
export function hasLiveSlice(userId: string): boolean {
  return liveSlices.has(userId);
}

/**
 * A kick found the lease held: note it (`kickedAt`, `kickReason`) so the live drainer re-scans —
 * at once when it runs in this process, within its idle poll when it runs elsewhere — and so its
 * exit handshake sees that work arrived during the slice (no lost wake-up).
 */
export async function noteKick(userId: string, reason: KickReason, now: Date = new Date()): Promise<void> {
  await touchDrainer(userId, { kickedAt: now, kickReason: reason });
  liveSlices.get(userId)?.();
}

/** He is at the desk (a deck read, an answer): the sitting signal of the lane rules. */
export async function noteActivity(userId: string, now: Date = new Date()): Promise<void> {
  await touchDrainer(userId, { lastActiveAt: now });
}

/** Background work waits until `until` (two quota parks close together); interactive still tries. */
export async function setQuotaPause(userId: string, until: Date): Promise<void> {
  await touchDrainer(userId, { quotaPauseUntil: until });
}

/** The drainer row's signals, as the lanes and the kicks read them. */
export interface DrainerSignals {
  holder: string | null;
  baseUrl: string | null;
  sliceStartedAt: Date | null;
  heartbeatAt: Date | null;
  leaseUntil: Date | null;
  kickedAt: Date | null;
  kickReason: string | null;
  lastActiveAt: Date | null;
  quotaPauseUntil: Date | null;
}

/** One read of the user's drainer row (null: no drain ever ran and nothing was noted). */
export async function readDrainer(userId: string): Promise<DrainerSignals | null> {
  return prisma.conceptDrainer.findUnique({
    where: { userId },
    select: {
      holder: true, baseUrl: true, sliceStartedAt: true, heartbeatAt: true, leaseUntil: true,
      kickedAt: true, kickReason: true, lastActiveAt: true, quotaPauseUntil: true,
    },
  });
}
