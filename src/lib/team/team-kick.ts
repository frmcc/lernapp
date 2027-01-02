// Starting a user's drain (book §4.7): the routes' kick (startDrainIfIdle) on the real dispatcher, the GET
// polls' stale check (kickIfStale), the hand-over to a new request (selfRekick), the tick's accounts (teamUsers).
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { geminiClient } from "@/lib/llm/gemini-api-key";
import { forgetSubscriptionPair } from "@/lib/llm/subscription-pair";
import { forgetTeamModelConfig } from "./team-models";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { withGeminiCliLogin } from "@/lib/llm/gemini-cli-logins";
import type { GenerateRequest } from "@/lib/llm/gemini-file-transport";
import { heldGrades } from "@/lib/concepts/concept-grade-hold";
import { pollShouldKick } from "@/lib/concepts/concept-team-periods";
import { readyCount } from "@/lib/concepts/concept-team-queue";
import { hasStrandedJobs, hasStrandedRuns } from "@/lib/concepts/concept-team-stranded";
import type { KickReason } from "@/lib/concepts/concept-team-contract";
import type { ServedCall, TeamCall, TeamClock, TeamGenerate, TeamReply } from "@/lib/concepts/concept-team-types";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { runDrainSlice, type DrainOptions, type DrainResult } from "@/lib/team/team-drain";
import { fakeGenerateFromEnv } from "@/lib/team/team-fake";
import { wakeParked } from "@/lib/team/team-quota-pause";
import { hasLiveSlice, noteKick, readDrainer } from "@/lib/team/team-lease";
import { isWorkerService } from "@/lib/platform/service-role";

/**
 * Library code only enqueues; ROUTES kick (D41), after their lib call returned and inside
 * `after()`, so the slice outlives the response:
 *
 *   const slice = startDrainIfIdle(userId, "grade", kickOrigin(req.headers));
 *   after(() => slice);
 *
 * `startDrainIfIdle` resolves when the drain ends (null when none started: nothing was ready,
 * or a drainer is live — then only the kick is noted, so that drainer re-scans). A caller that
 * must answer before the slice ends (the drain route's 202) learns the decision through
 * `onStart` as soon as it is made. GET polls use `kickIfStale`, which reads one row and writes
 * nothing unless the drainer's heartbeat is stale AND work is ready or recoverable (D29).
 */

/** Real time, for the routes' slices (suites pass a manual clock, D42). */
export const systemTeamClock: TeamClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

/** The request origin a drain may re-kick itself on: the `Host` the request reached and its
 *  proto. Never `X-Forwarded-Host` — a client can set it, and the re-kick carries the Bearer
 *  secret to this origin. Null when there is no usable host. */
export function kickOrigin(headers: Headers): string | null {
  const host = (headers.get("host") ?? "").trim();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) && !/^\[[0-9a-f:]+\](:\d{1,5})?$/i.test(host)) return null;
  const forwarded = (headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) || /\.localhost(:\d+)?$/i.test(host);
  const proto = forwarded === "http" || forwarded === "https" ? forwarded : local ? "http" : "https";
  return `${proto}://${host}`;
}

/**
 * The production `TeamGenerate`: the app's one dispatcher, with the team's options — what served
 * (onServed), the task's deadline as agy's timeout, the login to try last after a timeout, no
 * fresh-session retry (the queue retries) and the call's flash floor. An Abo lane pins its login
 * for the call.
 */
export function geminiTeamGenerate(): TeamGenerate {
  return async (call: TeamCall): Promise<TeamReply> => {
    let served: ServedCall | null = null;
    const run = async () => {
      const res = await generateContentWithRetry(
        await geminiClient(), call.model, call.request as GenerateRequest, call.progress, call.stepLabel, call.userId, call.onSpend,
        {
          throwIfCancelled: call.throwIfCancelled, language: call.language, timeoutMin: call.timeoutMin,
          avoidLogin: call.avoidLoginId ?? undefined, noTimeoutRetry: true, keepSide: true, flashFloor: call.flashFloor ?? undefined,
          onServed: (s) => {
            served = {
              step: s.step, requested: s.requested, served: s.served, provider: s.provider,
              ...(s.login ? { login: s.login } : {}), inputTokens: s.inputTokens, outputTokens: s.outputTokens,
            };
          },
        },
      );
      return res.text ?? "";
    };
    const text = call.loginId ? await withGeminiCliLogin(call.loginId, run) : await run();
    return { text, served };
  };
}

/** The generate a route's slice runs on: the scripted fake when a dev server names a fixture
 *  (CONCEPT_TEAM_FAKE_FILE, never in production, D68), else the app's dispatcher. */
function defaultGenerate(): TeamGenerate {
  return fakeGenerateFromEnv() ?? geminiTeamGenerate();
}

/** He signed a Google account in, entered an API key or changed the source (Settings › „KI“): what waited for that runs now. */
export async function resumeAfterAiSetup(userId: string, origin: string | null): Promise<void> {
  forgetSubscriptionPair(userId);
  forgetTeamModelConfig(userId);
  if ((await wakeParked(userId)) > 0) await startDrainIfIdle(userId, "tap", origin);
}

export interface KickOptions {
  /** Told once whether a slice starts (true) or not (false). */
  onStart?: (started: boolean) => void;
  /** Suites: their clock, generate and drain options. */
  clock?: TeamClock;
  generate?: TeamGenerate;
  drain?: Omit<DrainOptions, "origin" | "onAcquired" | "rekick">;
  rekick?: DrainOptions["rekick"];
}

/**
 * Start the user's drain unless there is nothing to do: a live slice in this process is woken
 * (and the kick noted); otherwise, when a task is ready or a dead slice left work to recover,
 * the lease is taken and the slice runs; a lease held elsewhere only notes the kick. [owner,
 * 2026-10-23] D4: a micro grade inside its hold (`concept-grade-hold.ts`) is work too — the slice
 * lingers to it (`team-drain.ts`: its idle re-scan honours a notBefore within `sittingMs`) and claims
 * it, held siblings along, the moment the hold passes.
 */
export async function startDrainIfIdle(userId: string, reason: KickReason, origin: string | null, o: KickOptions = {}): Promise<DrainResult | null> {
  let told = false;
  const tell = (started: boolean) => {
    if (told) return;
    told = true;
    o.onStart?.(started);
  };
  try {
    // srs-saas-uni-eu runs this image too: no slice there (no Abo allowlist, CPU throttled after the response)
    if (isWorkerService()) return null;
    const clock = o.clock ?? systemTeamClock;
    const now = new Date(clock.now());
    if (hasLiveSlice(userId)) {
      await noteKick(userId, reason, now);
      tell(false);
      return null;
    }
    if ((await readyCount(userId, now)) === 0 && !(await hasRecoverableWork(userId, now)) && !(await heldGrades(userId, now, "waiting"))) {
      tell(false);
      return null;
    }
    const result = await runDrainSlice(userId, clock, o.generate ?? defaultGenerate(), {
      ...o.drain, origin, onAcquired: () => tell(true), rekick: o.rekick ?? ((u, base) => selfRekick(u, base)),
    });
    if (!result.acquired) {
      await noteKick(userId, reason, now);
      tell(false);
      return null;
    }
    return result;
  } finally {
    tell(false);
  }
}

/** Work a dead slice left behind: running/reducing tasks whose lease ran out, or reducing tasks
 *  no slice holds (a reducer threw) — recovered at slice start (recoverStaleTasks) —, or a run it
 *  left stranded between a task's end, the recount and the settle (`concept-team-stranded.ts ›
 *  hasStrandedRuns`, healed at slice start too), or a team upload a deploy killed before its run existed (`› hasStrandedJobs`).
 *  Read only. The tick gate reads it too
 *  (src/lib/team/team-tick-gate.ts › TICK_DUTIES). */
export async function hasRecoverableWork(userId: string, now: Date): Promise<boolean> {
  const stale = await prisma.conceptTask.findFirst({
    where: {
      userId,
      OR: [
        { status: { in: ["running", "reducing"] }, leaseUntil: { lt: now } },
        { status: "reducing", leaseUntil: null },
      ],
    },
    select: { id: true },
  });
  return stale !== null || (await hasStrandedRuns(userId, now)) || (await hasStrandedJobs(userId, now));
}

/**
 * A GET poll's kick (D29): ONE read of the drainer row; only when its heartbeat is older than
 * `pollStaleMs` (or there is none) one count of ready tasks; a drain when that count is above
 * zero, or — nothing ready — when a dead slice left work to recover (`hasRecoverableWork`: an
 * expired lease, a stranded run). Writes nothing otherwise. [owner, 2026-10-23] D4: a micro grade whose hold has passed
 * is stale too while no slice holds the lease (none lingers to claim it, the heartbeat may be
 * fresh): one count of such grades, read only then (`concept-grade-hold.ts › heldGrades`).
 */
export async function kickIfStale(userId: string, origin: string | null, o: KickOptions = {}): Promise<DrainResult | null> {
  const clock = o.clock ?? systemTeamClock;
  const nowMs = clock.now();
  const drainer = await readDrainer(userId);
  const beat = drainer?.heartbeatAt?.getTime() ?? null;
  if (beat !== null && nowMs - beat <= CONCEPT_POLICY.team.pollStaleMs) {
    const leased = !!drainer?.holder && (drainer.leaseUntil?.getTime() ?? 0) > nowMs;
    if (!leased && (await heldGrades(userId, new Date(nowMs), "passed")) > 0) return startDrainIfIdle(userId, "poll", origin, o);
    o.onStart?.(false);
    return null;
  }
  const ready = await readyCount(userId, new Date(nowMs));
  if (!pollShouldKick(beat, nowMs, ready) && !(await hasRecoverableWork(userId, new Date(nowMs)))) {
    o.onStart?.(false);
    return null;
  }
  return startDrainIfIdle(userId, "poll", origin, o);
}

/** An env value; one that `deploy-gcp.sh` sends empty counts as unset (D69). Callers pass the `process.env.<NAME>` read
 *  itself, so docs/map's environment table (`scripts/gen-map.ts › envVars`) sees each name read here. */
const envValue = (value: string | undefined): string | null => (value ?? "").trim() || null;

/** Where a slice hands over to (D30): `CONCEPT_TEAM_BASE_URL`, else the stored origin of the
 *  request that started the drain, else `NEXTAUTH_URL`; no trailing slash. */
export function rekickBase(storedBaseUrl: string | null): string | null {
  const base = envValue(process.env.CONCEPT_TEAM_BASE_URL) ?? (storedBaseUrl?.trim() || null) ?? envValue(process.env.NEXTAUTH_URL);
  return base ? base.replace(/\/+$/, "") : null;
}

/** The self re-kick's own timeout: the drain route answers 202 at once. */
export const REKICK_TIMEOUT_MS = 15_000;

/**
 * A slice ended with work left and no launch time: ask a NEW request to continue
 * (`POST <base>/api/concepts/team/drain {phase:"continue", userId}` with the Bearer secret), so
 * the next slice gets a request lifetime of its own. False when there is no secret or no base
 * or the call fails — the caller then continues in this process.
 */
export async function selfRekick(userId: string, storedBaseUrl: string | null, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const secret = envValue(process.env.CONCEPT_TEAM_SECRET);
  const base = rekickBase(storedBaseUrl);
  if (!secret || !base) return false;
  try {
    const res = await fetchImpl(`${base}/api/concepts/team/drain`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ phase: "continue", userId }),
      signal: AbortSignal.timeout(REKICK_TIMEOUT_MS),
    });
    if (res.ok) return true;
    console.warn(`[team] self re-kick for ${userId} answered ${res.status} — continuing in this process`);
  } catch (err) {
    console.warn(`[team] self re-kick for ${userId} failed (${err instanceof Error ? err.message : String(err)}) — continuing in this process`);
  }
  return false;
}

/**
 * The accounts the clock's tick drains: engine "team" on the `concepts` grant, re-resolved
 * through `accessForUser`, so a revoked grant or a flip back to "ladder" drops out at once.
 */
export async function teamUsers(): Promise<{ id: string; email: string | null }[]> {
  const flagged = await prisma.appConfig.findMany({
    where: { conceptsOverride: true, conceptEngine: "team" },
    select: { userId: true, user: { select: { email: true } } },
  });
  const out: { id: string; email: string | null }[] = [];
  for (const f of flagged) {
    if ((await accessForUser(f.userId)).conceptEngine === "team") out.push({ id: f.userId, email: f.user.email });
  }
  return out;
}
