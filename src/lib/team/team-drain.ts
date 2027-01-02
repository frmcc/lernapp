/**
 * The drainer of one user (book §4.3; suite teamdrain): ONE per user (team-lease.ts), so the in-process agy gate bounds each login
 * (`sessionsPerLogin()` sessions at once, default 1). A slice lives inside one request's `after()`: it takes the lease, recovers what
 * a dead slice left, and runs a sequential LANE per Abo login and session slot (P9i), API lanes and a code lane, all picking in one
 * mutex from one claim-ordered scan (`concept-team-policy.ts › laneAccepts`, plus polite yield and pacing — per login — read here).
 * A lane awaits only its own call (the mutex never covers one): a call parked in agy holds its lane and one gate slot until agy's
 * timeout or the executor's backstop ends it, while the others go on picking. Idle lanes re-scan every IDLE_RESCAN_MS or when
 * woken; blocked work (the sitting rule, a benched login, a near notBefore) lingers the slice up to `sittingMs` after its last task.
 * The exit handshake (`handshakeStep`) loses no wake-up: leave the kick list, release, look, then continue, hand over (selfRekick,
 * D30) or stop; each kick counts once. [P9h3, R5] The quota pause only moves later; once it has passed, one background call probes at a time until a call
 * is served (`concept-team-quota.ts`, `team-quota-pause.ts`).
 */
// SECTIONS (grep "^// §"):
//   §1 Lanes · §2 One slice · §3 The exit handshake and the drain
import { prisma } from "@/lib/db";
import { geminiCliAllowedForUser, geminiCliConfigured } from "@/lib/llm/gemini-cli-agent";
import { aiSourceOf } from "@/lib/llm/ai-source";
import { CODEX_SLOTS } from "@/lib/llm/codex-login";
import { pairLean, pairSideOut, type PairSide } from "@/lib/llm/subscription-pair";
import { geminiCliLoginBenched, geminiCliLoginPool } from "@/lib/llm/gemini-cli-logins";
import { geminiCliApiFallbackModel } from "@/lib/llm/gemini-cli-models";
import { sessionsPerLogin } from "@/lib/llm/gemini-cli-runtime";
import { beatJob } from "@/lib/jobs/job-heartbeat";
import { liveJobsOfUser } from "@/lib/concepts/concept-slots";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS, ROLE_STATIC, type ParkReason, type TeamRole } from "@/lib/concepts/concept-team-contract";
import type { TaskRecord, TeamClock, TeamGenerate, TeamRoleRegistry } from "@/lib/concepts/concept-team-types";
import {
  CODE_LANE_ID, DEADLINE_MIN_MS, aboLaneId, apiLaneId, isAboModel, isCodeRole, isSitting, laneAccepts, launchAllowed,
  prefersOtherLane, roleDeadlineMs, type LaneContext, type LaneSpec,
} from "@/lib/concepts/concept-team-policy";
import { callServed, pauseAfterQuotaPark, quotaHold, quotaProbing } from "@/lib/concepts/concept-team-quota";
import {
  backgroundCallsSince, claimReduce, claimSiblingsForCoalescing, claimTask, extendTaskLeases, laneSignals, nextReadyTasks,
  nextReducibleTasks, parseJson, recoverStaleTasks, type ClaimInput, type ReadyTask,
} from "@/lib/concepts/concept-team-queue";
import { tidyRuns } from "@/lib/concepts/concept-team-stranded";
import { heldGradesFirst } from "@/lib/concepts/concept-grade-hold";
import { sideConfig, teamModelConfig, teamModelFor, type TeamModelConfig } from "@/lib/team/team-models";
import { afterRecoveredFailures, createSourceReader, executeTask, type ExecOutcome, type SourceReader } from "@/lib/team/team-exec";
import {
  acquireDrainer, drainerHolderId, heartbeat, readDrainer, registerLiveSlice, releaseDrainer, type DrainerLease,
} from "@/lib/team/team-lease";
import { endQuotaPause, raiseQuotaPause, watchQuotaResets } from "@/lib/team/team-quota-pause";
import { TEAM_ROLE_MODULES, registryEntry } from "@/lib/team/team-registry";

/** Idle re-scan (kicks on other instances, a passed notBefore). */
export const IDLE_RESCAN_MS = 2_000;
/** Lanes are recomputed this often (a login added, paused or reserved in Settings › „KI“). */
export const LANES_TTL_MS = 5 * 60_000;
/** Cache ages: polite yield's job read, pacing's hourly count, the sitting signals. */
export const YIELD_CACHE_MS = 15_000;
export const PACING_CACHE_MS = 60_000;
export const SIGNALS_CACHE_MS = 10_000;
/** Two quota parks within this window pause background work (`ConceptDrainer.quotaPauseUntil`; [P9h3] `concept-team-quota.ts`). */
export const QUOTA_PAUSE_WINDOW_MS = 10 * 60_000;
/** D47: one coalesced grading call carries at most this many answer images. */
export const MICRO_CALL_MAX_IMAGES = 20;
const SCAN_TAKE = 20;
const HOUR_MS = 60 * 60_000;

/** Polite yield: a live job of these types (never the team's own) holds background classes. */
export const YIELD_JOB_TYPES = ["quiz_generation", "grading", "concept_upload", "concept_grade", "concept_questions", "daily_reading"] as const;

// §1 Lanes

/** The lanes of one slice from the account's Abo pool (own logins before shared ones, as `geminiCliLoginPool` orders them): `width`
 *  lanes per login (P9i: `sessionsPerLogin()`; suites pass it) for the first `maxAboLanes` logins (it caps logins, not lanes),
 *  slot-major so the logins spread first and lane 0 is the first login's slot 0 (`laneAccepts`); one API lane (two when there is no
 *  Abo lane; with both subscriptions in use `chatgpt` lanes, the ChatGPT account's), and the code lane first (code steps unblock the others). */
export function lanesFor(pool: readonly { id: string; email: string }[], team: ConceptPolicy["team"] = CONCEPT_POLICY.team, width = sessionsPerLogin(), chatgpt = 0): LaneSpec[] {
  const logins = pool.slice(0, Math.max(0, team.maxAboLanes));
  const slots = Number.isInteger(width) && width > 1 ? width : 1;
  const abo: LaneSpec[] = [];
  for (let slot = 0; slot < slots; slot++) {
    for (const l of logins) abo.push({ id: aboLaneId(l.id, slot), kind: "abo", loginId: l.id, email: l.email, index: abo.length });
  }
  const api = Array.from({ length: chatgpt || (abo.length ? 1 : 2) }, (_, index): LaneSpec => ({ id: apiLaneId(index), kind: "api", loginId: null, email: null, index }));
  return [{ id: CODE_LANE_ID, kind: "code", loginId: null, email: null, index: 0 }, ...abo, ...api];
}

/** The lanes of the user's next slice: Abo lanes only when his team runs on the Abo (Settings › „KI“: on the API no call may use one, so
 *  the API keeps both lanes) and it may serve him (root rule 2); an empty pool gives none (it is refused, never borrowed). */
export async function teamLanes(userId: string, team: ConceptPolicy["team"] = CONCEPT_POLICY.team, nowMs?: number): Promise<LaneSpec[]> {
  const cfg = await teamModelConfig(userId, nowMs), onAbo = aiSourceOf(cfg.defaultModel) === "abo";
  const pool = onAbo && (await geminiCliAllowedForUser(userId)) ? await geminiCliLoginPool(geminiCliConfigured(), userId) : [];
  return lanesFor(pool, team, undefined, cfg.pairModel ? CODEX_SLOTS : 0);
}

// §2 One slice

/** Suites inject registry, lanes, model config, bench and holder; routes pass only origin. */
export interface DrainOptions {
  /** The kicking request's origin, stored for the self re-kick (D30). */
  origin?: string | null;
  registry?: TeamRoleRegistry;
  team?: ConceptPolicy["team"];
  lanes?: (userId: string) => Promise<LaneSpec[]>;
  modelConfig?: (userId: string, nowMs: number) => Promise<TeamModelConfig>;
  benched?: (loginId: string) => boolean;
  /** With both subscriptions in use: is this side out while the other can serve, and which has clearly more left? */
  pair?: { out: (userId: string, side: PairSide) => boolean; lean: (userId: string) => PairSide | null };
  holder?: string;
  /** Hand the rest to a new request (team-kick.ts › selfRekick); false = continue in-process. */
  rekick?: (userId: string, storedBaseUrl: string | null) => Promise<boolean>;
  /** Called once the lease is taken (the drain route answers then). */
  onAcquired?: () => void;
}

export interface DrainResult {
  /** False: another drainer holds the lease (nothing ran). */
  acquired: boolean;
  slices: number;
  executed: number;
  outcomes: Partial<Record<ExecOutcome, number>>;
  /** The lease was lost to another drainer. */
  fenced: boolean;
  /** The remaining work was handed to a new request. */
  handedOver: boolean;
}

interface Claimed { task: TaskRecord; model: string | null; siblings: TaskRecord[] }
interface Signals { at: number; sitting: boolean; quotaPauseUntil: number | null; interactiveOpen: boolean; sinceLastAttemptMs: number | null; oldestBackgroundWaitMs: number | null; inRunde: boolean }
interface Lookahead { launchable: boolean; acceptable: boolean; blocked: boolean; nextNotBefore: number | null }

/** The working state of one user's drain (shared by its lanes; survives the handshake). */
class Slice {
  lanes: LaneSpec[] = [];
  lanesAt = -Infinity;
  modelCfg: TeamModelConfig | null = null;
  busyLanes = new Set<string>();
  /** [owner, 2026-11-04] Busy lanes whose call runs in another login's gate: it avoids their own login (claim), or their login
   *  was benched mid-call (a failover, seen by `beat`). While any is, `wouldTake` keeps the old rule. */
  crossed = new Set<string>();
  idleSince: number;
  /** When the lanes last found the slice idle (the handshake compares `kickedAt` with it). */
  idleDecidedAt = -Infinity;
  ended = false;
  result: DrainResult = { acquired: true, slices: 1, executed: 0, outcomes: {}, fenced: false, handedOver: false };
  private epoch = 0;
  private scanCache: { epoch: number; tasks: ReadyTask[] } | null = null;
  private waiters: (() => void)[] = [];
  private tick: Promise<void> | null = null;
  private mutex: Promise<unknown> = Promise.resolve();
  private loops = new Map<string, Promise<void>>();
  private laneFailure: { err: unknown } | null = null;
  private signals: Signals | null = null;
  private signalsDirty = true;
  private yieldCache: { at: number; yielding: boolean } | null = null;
  /** Per login (keyed by its slot-0 lane id): the hour's background calls, and whether the last look found it paced (its log line prints when that flips). */
  private pacing = new Map<string, { at: number; count: number; paced: boolean }>();
  private quotaParks: number[] = [];
  /** [P9h3, R5] The lane running the quota probe: a background call started while the pause had passed. */
  private probeLane: string | null = null;
  private reduceTried = new Set<string>();
  /** Task ids this slice is executing (claimed, coalesced siblings, reduce-only): `pick` never
   *  takes one again, and each beat keeps their leases ahead (`extendTaskLeases`). */
  private executing = new Set<string>();
  /** `result.executed` when the lanes were last woken for launchable work nobody took. */
  private wokenAt = -1;
  private readonly sources: SourceReader;
  /** [P9h3, R5] `generate`, watched for a quota failure that names its reset (it raises the pause at once). */
  private readonly watched: TeamGenerate;

  constructor(
    readonly userId: string,
    public lease: DrainerLease,
    readonly clock: TeamClock,
    readonly generate: TeamGenerate,
    readonly registry: TeamRoleRegistry,
    readonly team: ConceptPolicy["team"],
    readonly opts: DrainOptions,
  ) {
    this.idleSince = clock.now();
    this.sources = createSourceReader(userId);
    this.watched = watchQuotaResets(generate, clock, (until) => this.raisePause(until));
  }

  /* wake-ups */

  wake(): void {
    this.epoch++;
    const waiters = this.waiters;
    this.waiters = [];
    for (const w of waiters) w();
  }

  private waitIdle(): Promise<void> {
    this.tick ??= this.clock.sleep(IDLE_RESCAN_MS).then(() => {
      this.tick = null;
      this.wake();
    });
    return new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  private locked<T>(work: () => Promise<T>): Promise<T> {
    const run = this.mutex.then(work, work);
    this.mutex = run.catch(() => undefined);
    return run;
  }

  /* what the lanes read */

  private async scan(now: number): Promise<ReadyTask[]> {
    if (this.scanCache?.epoch === this.epoch) return this.scanCache.tasks;
    const tasks = await nextReadyTasks(this.userId, new Date(now), SCAN_TAKE);
    this.scanCache = { epoch: this.epoch, tasks };
    return tasks;
  }

  private invalidate(): void {
    this.scanCache = null;
  }

  /** The subscription a lane works on while both are in use; null for one source alone, and for the code lane. */
  private side(lane: LaneSpec): PairSide | null {
    return this.modelCfg?.pairModel && lane.kind !== "code" ? (lane.kind === "abo" ? "abo" : "codex") : null;
  }

  private async model(lane: LaneSpec, task: TaskRecord, now: number): Promise<string | null> {
    if (isCodeRole(task.role)) return null;
    if (!this.modelCfg) this.modelCfg = await (this.opts.modelConfig ?? teamModelConfig)(this.userId, now);
    const role = task.role as TeamRole;
    const entry = registryEntry(this.registry, role);
    const tier = task.tier ?? (entry?.kind === "llm" ? entry.mod.tierFor?.(task) : undefined) ?? ROLE_STATIC[role].tier;
    return teamModelFor(role, tier, sideConfig(this.modelCfg, lane.kind === "abo" ? "abo" : "codex"));
  }

  private aboLanes(): LaneSpec[] {
    return this.lanes.filter((l) => l.kind === "abo");
  }

  private benched(lane: LaneSpec): boolean {
    const side = this.side(lane);
    if (side && (this.opts.pair?.out ?? pairSideOut)(this.userId, side)) return true;
    return lane.kind === "abo" && !!lane.loginId && (this.opts.benched ?? geminiCliLoginBenched)(lane.loginId);
  }

  private async readSignals(now: number): Promise<Signals> {
    if (this.signals && !this.signalsDirty && now - this.signals.at < SIGNALS_CACHE_MS && now >= this.signals.at) return this.signals;
    const [drainer, lane] = await Promise.all([readDrainer(this.userId), laneSignals(this.userId, new Date(now))]);
    const lastAttempt = lane.lastAttemptAt?.getTime() ?? null;
    const lastActive = Math.max(drainer?.lastActiveAt?.getTime() ?? -Infinity, lastAttempt ?? -Infinity);
    const rundeTouch = lane.openRundeAt ? Math.max(lane.openRundeAt.getTime(), lastAttempt ?? -Infinity) : null;
    this.signals = {
      at: now,
      sitting: isSitting(Number.isFinite(lastActive) ? lastActive : null, now, this.team),
      quotaPauseUntil: drainer?.quotaPauseUntil?.getTime() ?? null,
      interactiveOpen: lane.interactiveOpen,
      sinceLastAttemptMs: lastAttempt === null ? null : Math.max(0, now - lastAttempt),
      oldestBackgroundWaitMs: lane.oldestBackgroundReadySince ? Math.max(0, now - lane.oldestBackgroundReadySince.getTime()) : null,
      inRunde: rundeTouch !== null && now - rundeTouch < this.team.sittingMs,
    };
    this.signalsDirty = false;
    return this.signals;
  }

  /** Polite yield: a live pipeline job of his own besides the team's (cached YIELD_CACHE_MS). */
  private async yielding(now: number): Promise<boolean> {
    if (this.yieldCache && now - this.yieldCache.at < YIELD_CACHE_MS && now >= this.yieldCache.at) return this.yieldCache.yielding;
    const live = await liveJobsOfUser(this.userId, YIELD_JOB_TYPES, new Date(now));
    let yielding = false;
    if (live.length) {
      const own = await prisma.conceptRun.findMany({ where: { userId: this.userId, jobId: { in: live.map((j) => j.id) } }, select: { jobId: true } });
      const team = new Set(own.map((r) => r.jobId));
      yielding = live.some((j) => !team.has(j.id));
    }
    this.yieldCache = { at: now, yielding };
    return yielding;
  }

  /** Pacing: this login's background calls in the last hour, across accounts and its session
   *  slots (one budget per login, never per lane); one line when it starts holding, one when it lifts. */
  private async paced(lane: LaneSpec, now: number): Promise<boolean> {
    if (lane.kind !== "abo" || !lane.loginId) return false;
    const key = aboLaneId(lane.loginId);
    let entry = this.pacing.get(key);
    if (!entry || now - entry.at >= PACING_CACHE_MS || now < entry.at) {
      entry = { at: now, count: await backgroundCallsSince(key, new Date(now - HOUR_MS)), paced: entry?.paced ?? false };
      this.pacing.set(key, entry);
    }
    const paced = entry.count >= this.team.loginBackgroundCallsPerHour;
    if (paced !== entry.paced) {
      entry.paced = paced;
      console.log(`[team] ${lane.email} ${paced ? "paced" : "pacing lifted"}: ${entry.count} background calls in the last hour`);
    }
    return paced;
  }

  /** Would `lane` take `task` now (acceptance, not the launch rule)? [P9i2, K3] The sitting rule counts live (unbenched) Abo lanes,
   *  a lane's index its place among them (a lone live login: K-U4's single-login rule) — with lane 0's login spent, the other lane
   *  took any role while he studied, his grades ≈ 4.5 min behind a long call (P9i2, A4.6). Routing counts every lane, so a bench
   *  never sends work to the API. */
  private async accepts(lane: LaneSpec, task: ReadyTask, model: string | null, now: number): Promise<boolean> {
    if (isCodeRole(task.role) !== (lane.kind === "code")) return false;
    // No Abo lane: an Abo-model task runs on the API lane, where the dispatcher serves it like
    // any account the Abo may not (API fallback, or `subscriptionOnly`'s refusal, which parks).
    const routed = model && isAboModel(model) && !this.aboLanes().length ? geminiCliApiFallbackModel(model) : model;
    const live = this.aboLanes().filter((l) => !this.benched(l));
    let ctx: LaneContext = { aboLanes: live.length, aboLogins: new Set(live.map((l) => l.loginId)).size, sitting: false, paced: false, yielding: false, quotaPaused: false };
    if (!isCodeRole(task.role) && task.priorityClass > 0) {
      const s = await this.readSignals(now);
      ctx = {
        ...ctx, sitting: s.sitting, quotaPaused: quotaHold(s.quotaPauseUntil, now, this.probeLane !== null), paced: await this.paced(lane, now),
        yielding: lane.kind === "abo" ? await this.yielding(now) : false,
        interactiveOpen: s.interactiveOpen, sinceLastAttemptMs: s.sinceLastAttemptMs, oldestBackgroundWaitMs: s.oldestBackgroundWaitMs,
        inRunde: s.inRunde,
      };
    }
    const at = lane.kind === "abo" ? { ...lane, index: Math.max(0, live.indexOf(lane)) } : lane;
    return laneAccepts(at, { priorityClass: task.priorityClass, role: task.role, model: routed }, ctx, this.team);
  }

  /** Would `lane` claim `task` now? A task avoiding this lane's login is left to an idle lane on another login that accepts it;
   *  [owner, 2026-11-04] background work to a busy one too, which takes it after its call, while every call runs in its own
   *  lane's gate (none `crossed`) — before, this lane claimed it and its pinned call waited in that login's gate while this
   *  login idled. Class 0, and any task while a call is crossed, keep the old rule. `pick` and `lookahead` share this rule. */
  private async wouldTake(lane: LaneSpec, task: ReadyTask, model: string | null, now: number): Promise<boolean> {
    if (this.benched(lane) || !(await this.accepts(lane, task, model, now))) return false;
    if (await this.leftToOtherSide(lane, task, now)) return false;
    if (!prefersOtherLane(lane, task.avoidLoginId, this.aboLanes().length)) return true;
    const waits = task.priorityClass > PRIORITY_CLASS.interactive && this.crossed.size === 0;
    for (const other of this.aboLanes()) {
      if (other.loginId === lane.loginId || this.benched(other) || (this.busyLanes.has(other.id) && !waits)) continue;
      if (await this.accepts(other, task, model, now)) return false;
    }
    return true;
  }

  /** Both subscriptions in use: background work goes to an idle lane of the one with clearly more quota left. While its lanes
   *  are busy this one works too, so the two run side by side. An answer he waits for takes the first free lane. */
  private async leftToOtherSide(lane: LaneSpec, task: ReadyTask, now: number): Promise<boolean> {
    const side = this.side(lane);
    if (!side || task.priorityClass <= PRIORITY_CLASS.interactive) return false;
    const lean = (this.opts.pair?.lean ?? pairLean)(this.userId);
    if (!lean || lean === side) return false;
    for (const other of this.lanes) {
      if (this.side(other) === lean && !this.busyLanes.has(other.id) && (await this.wouldTake(other, task, await this.model(other, task, now), now))) return true;
    }
    return false;
  }

  /* claiming */

  private claimInput(lane: LaneSpec, model: string | null, deadlineMs: number, now: number): ClaimInput {
    return { drainerId: this.lease.holder, laneId: lane.id, model, now: new Date(now), deadlineMs, team: this.team };
  }

  /** Images an answer carries (`ConceptAttempt.sketches`), for the per-call budget (D47). */
  private async imagesOf(task: TaskRecord): Promise<number> {
    const id = (task.input as { attemptId?: unknown }).attemptId;
    if (typeof id !== "string") return 0;
    const row = await prisma.conceptAttempt.findFirst({ where: { id, userId: this.userId }, select: { sketches: true } });
    const list = parseJson<unknown>(row?.sketches, []);
    return Array.isArray(list) ? list.length : 0;
  }

  /** A grader_micro lead takes ≤ microCoalesce − 1 siblings along, within MICRO_CALL_MAX_IMAGES. */
  private async siblingsFor(lead: TaskRecord, claim: ClaimInput): Promise<TaskRecord[]> {
    if (lead.role !== "grader_micro") return [];
    let images = await this.imagesOf(lead);
    return claimSiblingsForCoalescing(lead, claim, {
      accept: async (candidate) => {
        const n = await this.imagesOf(candidate);
        if (images + n > MICRO_CALL_MAX_IMAGES) return false;
        images += n;
        return true;
      },
    });
  }

  /** One pick for `lane` (inside the mutex): a reduce-only task for the code lane, else the
   *  first ready task in claim order that the lane would take and whose deadline fits the slice. */
  private async pick(lane: LaneSpec): Promise<Claimed | null> {
    const now = this.clock.now();
    if (this.ended || this.lease.fenced || now - this.lease.sliceStartedAt >= this.team.sliceLaunchMs) return null;
    if (lane.kind === "code") {
      const reducible = (await nextReducibleTasks(this.userId, new Date(now), 5)).filter((t) => !this.reduceTried.has(t.id) && !this.executing.has(t.id));
      for (const t of reducible) {
        this.reduceTried.add(t.id);
        if (await claimReduce(t.id, this.lease.holder, new Date(now), DEADLINE_MIN_MS + this.team.taskLeaseSlackMs)) {
          this.busyLanes.add(lane.id);
          this.executing.add(t.id);
          return { task: t, model: null, siblings: [] };
        }
      }
    }
    for (const t of await this.scan(now)) {
      // A coalesced sibling requeued by a call still reducing its other members waits for it.
      if (this.executing.has(t.id)) continue;
      const model = await this.model(lane, t, now);
      if (!(await this.wouldTake(lane, t, model, now))) continue;
      const deadlineMs = roleDeadlineMs(t.role);
      if (!launchAllowed(this.lease.sliceStartedAt, now, deadlineMs, this.team)) continue;
      if (await heldGradesFirst(this.userId, now, t.priorityClass, lane.kind === "abo" && this.aboLanes().filter((l) => !this.benched(l)).length === 1)) { this.invalidate(); return this.pick(lane); }
      const claim = this.claimInput(lane, model, deadlineMs, now);
      const won = await claimTask(t.id, claim);
      this.invalidate();
      if (!won) continue;
      // Busy from the claim on (in the mutex), so no end check misses this call.
      this.busyLanes.add(lane.id);
      if (lane.kind === "abo" && t.avoidLoginId === lane.loginId && this.aboLanes().some((l) => l.loginId !== lane.loginId)) this.crossed.add(lane.id);
      this.executing.add(t.id);
      const siblings = await this.siblingsFor(t, claim);
      for (const s of siblings) this.executing.add(s.id);
      if (t.priorityClass > 0 && lane.kind !== "code" && quotaProbing(this.signals?.quotaPauseUntil ?? null, now)) this.probeLane = lane.id;
      if (t.priorityClass > 0 && lane.kind === "abo" && lane.loginId) {
        const entry = this.pacing.get(aboLaneId(lane.loginId));
        if (entry) entry.count++;
      }
      return { task: { ...t, status: "running", attempts: t.attempts + 1, laneId: lane.id, leadTaskId: null }, model, siblings };
    }
    return null;
  }

  /* executing */

  /** A quota park moves the pause only later ([P9h3, R5] `pauseAfterQuotaPark`: two parks within QUOTA_PAUSE_WINDOW_MS
   *  pause until the second's time; a failed probe sets the next 30 min on) — run 8's named 08:00:31 outlasts later 15-min parks. */
  private async onPark(reason: ParkReason, untilMs: number): Promise<void> {
    if (reason !== "quota" || this.lease.fenced) return;
    const now = this.clock.now();
    this.quotaParks = [...this.quotaParks.filter((t) => now - t < QUOTA_PAUSE_WINDOW_MS), now];
    const next = pauseAfterQuotaPark((await readDrainer(this.userId))?.quotaPauseUntil?.getTime() ?? null, untilMs, this.quotaParks.length, now);
    if (next !== null) await this.raisePause(next);
  }

  /** [P9h3, R5] The pause moves only later (`team-quota-pause.ts › raiseQuotaPause`); a fenced slice never writes it. */
  private async raisePause(untilMs: number): Promise<void> {
    if (!this.lease.fenced && (await raiseQuotaPause(this.userId, untilMs))) this.signalsDirty = true;
  }

  private async execute(lane: LaneSpec, claimed: Claimed): Promise<void> {
    try {
      const res = await executeTask(claimed.task, {
        lane, model: claimed.model, clock: this.clock, generate: this.watched, registry: this.registry, lease: this.lease,
        team: this.team, sources: this.sources, siblings: claimed.siblings, onPark: (r, until) => this.onPark(r, until),
      });
      this.result.executed++;
      this.result.outcomes[res.outcome] = (this.result.outcomes[res.outcome] ?? 0) + 1;
      // A reducer that threw here is retried by the NEXT slice, not at once by the code lane.
      for (const t of [claimed.task, ...claimed.siblings]) this.reduceTried.add(t.id);
      // [P9h3, R5] a served call ends a pause that has passed (`endQuotaPause`)
      if (callServed(res) && !this.lease.fenced && (await endQuotaPause(this.userId, this.clock.now())) !== null) this.signalsDirty = true;
    } catch (err) {
      // A database failure mid-task: the next slice recovers it.
      console.error(`[team] ${claimed.task.key} (${claimed.task.role}) on ${lane.id} failed outside its task: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      for (const t of [claimed.task, ...claimed.siblings]) this.executing.delete(t.id);
      if (this.probeLane === lane.id) this.probeLane = null;
      this.busyLanes.delete(lane.id);
      this.crossed.delete(lane.id);
      this.idleSince = this.clock.now();
      this.signalsDirty = true;
      this.invalidate();
      this.wake();
    }
  }

  /* the heartbeat */

  private beating = false;
  async beat(): Promise<void> {
    // [owner, 2026-11-04] A busy lane whose login is benched failed over: its call now runs in another login's gate.
    for (const l of this.aboLanes()) if (this.busyLanes.has(l.id) && this.benched(l)) this.crossed.add(l.id);
    if (this.beating) return;
    this.beating = true;
    try {
      if (!(await heartbeat(this.lease, this.clock, this.team))) this.wake();
      // A call or reduce that outlasts its claim lease (a format reminder, a long reduce) stays ours: its lease keeps ahead of the drainer lease while this slice beats.
      if (this.executing.size && !this.lease.fenced) {
        const until = new Date(this.clock.now() + this.team.drainerLeaseMs + this.team.taskLeaseSlackMs);
        await extendTaskLeases([...this.executing], this.lease.holder, until);
      }
      // The BackgroundJob of every run with a call running here stays fresh (the tray's row).
      const running = await prisma.conceptTask.findMany({ where: { drainerId: this.lease.holder, status: "running" }, select: { run: { select: { jobId: true } } } });
      for (const jobId of new Set(running.map((t) => t.run.jobId))) if (jobId) await beatJob(jobId);
    } catch (err) {
      console.warn(`[team] beat failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.beating = false;
    }
  }

  /* when to stop */

  /** One fresh look (no lane busy): launchable now, acceptable but out of launch time, blocked (lane rules, a benched login), or due later? */
  async lookahead(): Promise<Lookahead> {
    const now = this.clock.now();
    this.invalidate();
    const out: Lookahead = { launchable: false, acceptable: false, blocked: false, nextNotBefore: null };
    const reducible = await nextReducibleTasks(this.userId, new Date(now), 5);
    if (reducible.some((t) => !this.reduceTried.has(t.id) && !this.executing.has(t.id))) out.launchable = out.acceptable = true;
    for (const t of await this.scan(now)) {
      if (out.launchable) return out;
      let taken = false;
      for (const lane of this.lanes) {
        if (!(await this.wouldTake(lane, t, await this.model(lane, t, now), now))) continue;
        taken = out.acceptable = true;
        if (launchAllowed(this.lease.sliceStartedAt, now, roleDeadlineMs(t.role), this.team)) out.launchable = true;
      }
      if (!taken) out.blocked = true;
    }
    if (out.launchable) return out;
    const next = await prisma.conceptTask.findFirst({
      where: { userId: this.userId, status: { in: ["queued", "parked"] }, depsPending: 0, notBefore: { gt: new Date(now) } },
      orderBy: { notBefore: "asc" }, select: { notBefore: true },
    });
    out.nextNotBefore = next?.notBefore?.getTime() ?? null;
    return out;
  }

  private endCheck: { epoch: number; end: boolean } | null = null;

  /** A lane found nothing and no lane is busy; lanes woken by one tick share one look. */
  private async shouldEnd(): Promise<boolean> {
    if (this.endCheck?.epoch === this.epoch) return this.endCheck.end;
    const epoch = this.epoch;
    const end = await this.decideEnd();
    if (this.epoch === epoch) this.endCheck = { epoch, end };
    return end;
  }

  private async decideEnd(): Promise<boolean> {
    const now = this.clock.now();
    if (this.lease.fenced || now - this.lease.sliceStartedAt >= this.team.sliceLaunchMs) return true;
    const look = await this.lookahead();
    if (look.launchable) {
      // Work arrived after the lanes' last pick: wake them — once per state, so a claim lost to
      // another instance cannot spin the lanes (they re-scan on the idle tick instead).
      if (this.wokenAt !== this.result.executed) {
        this.wokenAt = this.result.executed;
        this.wake();
      }
      return false;
    }
    this.idleDecidedAt = now;
    if (look.acceptable) return true; // only the launch rule holds it: a fresh slice takes it
    const lingerUntil = this.idleSince + this.team.sittingMs;
    if (now >= lingerUntil) return true;
    if (look.blocked) return false;
    return look.nextNotBefore === null || look.nextNotBefore > lingerUntil;
  }

  /** (Re)compute the lanes when due; a lane new to the set starts its loop, a lane gone from it ends after its current task; busy lanes are never stopped for it. */
  private async refreshLanes(force: boolean): Promise<void> {
    if (!force && this.clock.now() - this.lanesAt < LANES_TTL_MS) return;
    this.lanes = await (this.opts.lanes ?? ((u) => teamLanes(u, this.team, this.clock.now())))(this.userId);
    this.lanesAt = this.clock.now();
    this.modelCfg = null;
    this.invalidate();
    for (const lane of this.lanes) {
      if (this.loops.has(lane.id)) continue;
      const loop = this.laneLoop(lane.id).catch((err) => {
        this.laneFailure ??= { err };
        this.ended = true;
        this.wake();
      });
      this.loops.set(lane.id, loop.finally(() => this.loops.delete(lane.id)));
    }
  }

  private async laneLoop(id: string): Promise<void> {
    while (!this.ended && !this.lease.fenced) {
      if (this.clock.now() - this.lanesAt >= LANES_TTL_MS) await this.locked(() => this.refreshLanes(false));
      const lane = this.lanes.find((l) => l.id === id);
      if (!lane) return;
      const claimed = this.benched(lane) ? null : await this.locked(() => this.pick(lane));
      if (claimed) {
        await this.execute(lane, claimed);
        continue;
      }
      if (this.busyLanes.size === 0 && (await this.locked(async () => this.busyLanes.size === 0 && (await this.shouldEnd())))) {
        this.ended = true;
        this.wake();
        return;
      }
      await this.waitIdle();
    }
  }

  /** A fresh in-process slice (no request took the hand-over): reduce retries are due again. */
  restart(lease: DrainerLease): void {
    this.lease = lease;
    this.reduceTried.clear();
    this.quotaParks = [];
    this.result.slices++;
  }

  /** Run the lanes until the slice ends. A lane that throws (the database) ends the slice once the other lanes' calls are done, and the error goes to the caller. */
  async runLanes(): Promise<void> {
    this.ended = false;
    this.endCheck = null;
    this.laneFailure = null;
    this.idleSince = this.clock.now();
    await this.refreshLanes(true);
    while (this.loops.size) await Promise.all([...this.loops.values()]);
    const failure = this.laneFailure as { err: unknown } | null;
    if (failure) throw failure.err;
  }
}

// §3 The exit handshake and the drain

/** The exit handshake, after the release: continue this slice while launch time remains and work is claimable now or a kick came
 *  in after the lanes went idle; hand over when work is left but the launch time (or the launch rule) is not; else stop. */
export function handshakeStep(s: { launchable: boolean; acceptable: boolean; kicked: boolean; timeLeft: boolean }): "continue" | "handover" | "stop" {
  if (s.timeLeft && (s.launchable || s.kicked)) return "continue";
  return s.launchable || s.acceptable ? "handover" : "stop";
}

/** Run one user's drain: take the lease (or return `acquired: false` when another drainer holds it — the caller notes the kick),
 *  recover, heal and housekeep, run the lanes, and hand over at the end. Resolves when the drain ends; routes keep it alive with `after()`. */
export async function runDrainSlice(userId: string, clock: TeamClock, generate: TeamGenerate, opts: DrainOptions = {}): Promise<DrainResult> {
  const team = opts.team ?? CONCEPT_POLICY.team;
  const holder = opts.holder ?? drainerHolderId();
  const first = await acquireDrainer(userId, { holder, origin: opts.origin ?? null, clock, team });
  if (!first) return { acquired: false, slices: 0, executed: 0, outcomes: {}, fenced: false, handedOver: false };
  opts.onAcquired?.();
  const slice = new Slice(userId, first, clock, generate, opts.registry ?? TEAM_ROLE_MODULES, team, opts);
  let unregister = registerLiveSlice(userId, () => slice.wake());
  const beat = clock.setInterval(() => void slice.beat(), team.drainerBeatMs);
  let held = true;
  // [2026-11-30] The kick a handshake already read: each kick counts once. One dated ahead of this clock (another server's clock,
  // a walk database on the real clock) stays later than every idle stamp; read again, it continued the slice for its whole
  // launch time, and on sqlite in a loop that never yielded the event loop.
  let kickRead: number | null = null;
  try {
    for (let fresh = true; ;) {
      if (fresh) {
        // A task failed here (a dead slice used up its attempts) gets the rest of a final failure at once: onFailed, the recount, the settle — else its run could hang.
        const recovered = await recoverStaleTasks(userId, new Date(clock.now()));
        if (recovered.failedTasks.length) await afterRecoveredFailures(recovered.failedTasks, { registry: slice.registry, clock });
        await tidyRuns(userId, new Date(clock.now()));
        fresh = false;
      }
      await slice.runLanes();

      // Exit handshake: leave the kick list and release first, then look — work enqueued before
      // is seen here; a kick after it finds no live slice, takes the free lease and drains.
      unregister();
      const lease = slice.lease;
      await releaseDrainer(lease);
      held = false;
      if (lease.fenced) {
        slice.result.fenced = true;
        break;
      }
      const look = await slice.lookahead();
      const signals = await readDrainer(userId);
      const kickAt = signals?.kickedAt?.getTime() ?? null;
      const kicked = kickAt !== null && kickAt > slice.idleDecidedAt && kickAt !== kickRead;
      kickRead = kickAt;
      const step = handshakeStep({ ...look, kicked, timeLeft: clock.now() - lease.sliceStartedAt < team.sliceLaunchMs });
      if (step === "stop") break;
      if (step === "handover" && opts.rekick && (await opts.rekick(userId, signals?.baseUrl ?? null))) {
        slice.result.handedOver = true;
        break;
      }
      // Continue the slice (its clock keeps running), or start a fresh one in this process; a drainer that took the lease in between sees the same work.
      const next = await acquireDrainer(userId, { holder, origin: null, clock, team, ...(step === "continue" ? { sliceStartedAt: lease.sliceStartedAt } : {}) });
      if (!next) break;
      held = true;
      unregister = registerLiveSlice(userId, () => slice.wake());
      if (step === "continue") slice.lease = next;
      else {
        slice.restart(next);
        fresh = true;
      }
    }
  } finally {
    clock.clearInterval(beat);
    unregister();
    if (held) await releaseDrainer(slice.lease);
  }
  return slice.result;
}
