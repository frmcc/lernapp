export const dynamic = "force-dynamic";

/**
 * The Konzept-Lernen team engine's drain trigger (docs/concepts-team.md › "Kicks") — what
 * calls in from outside a user's session:
 *
 *   POST {"phase":"tick"}                       the server's cron, every 10 min, straight to this
 *                                               route (scripts/vps-cron.sh). The Cloud Scheduler job
 *                                               `concept-team-tick`, its gate on srs-saas-uni-eu
 *                                               (api/concepts/team/gate) and `concept-team-backstop`
 *                                               are paused since 2026-11-26 and belong to the way
 *                                               back only. Every team account gets its night
 *                                               and week runs ensured, and a drain where work is ready
 *   POST {"phase":"continue","userId":"<id>"}   a drain slice that ended with ready work left
 *                                               (src/lib/team/team-kick.ts › selfRekick)
 *
 * Bearer-secret auth (CONCEPT_TEAM_SECRET, compared with timingSafeEqual): a machine
 * endpoint, no session. An unset or EMPTY secret closes the route (401) — deploy-gcp.sh sends
 * an unset variable as "", and the engine stays dark until the owner sets it. The URL is
 * frozen once the Scheduler job exists (tests/guards/contracts.json › routes). On srs-saas-uni-eu, which runs this
 * image too, the route answers 404 (src/lib/platform/service-role.ts): no slice ever starts on the worker.
 *
 * A tick that did not come through the gate (before the switch, the backstop, after a way back) is also the gate's
 * SHADOW: what `src/lib/team/team-tick-gate.ts › wakeReasons` would decide at this instant is logged beside what the
 * tick then did, as one `[tick-gate] shadow:` line — „MISS“ when the gate would have stayed idle while the tick
 * started a slice or a sweep kicked a row (docs/infrastructure.md › "Cloud Scheduler").
 *
 * Answers 202 `{phase, started, skipped}` at once; each started slice runs in `after()`.
 * On the rented server that simply runs on. On Cloud Run it kept this request's instance
 * alive only while srs-saas was billed per instance; it is billed per request since
 * 2026-11-26, so a slice started there stalls and the server's tick takes the work over.
 * The slice itself stops launching calls after 45 min (CONCEPT_POLICY.team.sliceLaunchMs,
 * sized for Cloud Run's 60-min request cap). Nothing here decides WHO is a team account from the body: the tick
 * walks `teamUsers()` (the `concepts` grant and engine "team", re-resolved through
 * accessForUser) and a continue's user is re-resolved the same way, so a stale re-kick for
 * an account flipped back to "ladder" drains nothing. Idempotent by construction: one
 * drainer per user (the ConceptDrainer lease), periodic runs unique per period key — a
 * Scheduler retry or a second re-kick finds the lease held and only notes the kick.
 *
 * One exception to the 202: a continue for a team account that started NO slice (the lease
 * held, a slice of that user still live in this process, nothing ready, an error) answers
 * 409 with the same body. The slice that asked (team-kick.ts › selfRekick) reads any
 * non-2xx as "not handed over" and keeps the work in its own process, so a hand-over nobody
 * took never leaves ready tasks waiting for the next tick. An account that left the team
 * engine still gets its 202: the old slice ends, which is what a flip back means.
 *
 * After each kicked account's slice (started or not), the same `after()` runs its NotebookLM sweep
 * (src/lib/quiz/concept-nlm-sweep.ts › sweepConceptNotebooks: Kern videos, picked videos and lecture ports; nothing
 * without the grant), so deferred rows resume and renders are polled with no browser open.
 */
import { NextRequest, NextResponse, after } from "next/server";
import crypto from "crypto";
import { accessForUser } from "@/lib/access/access";
import { ensurePeriodicRuns } from "@/lib/concepts/concept-team-runs";
import { kickOrigin, startDrainIfIdle, teamUsers } from "@/lib/team/team-kick";
import { shadowLine, sweepMiss, wakeReasons, type TickVerdict } from "@/lib/team/team-tick-gate";
import { sweepConceptNotebooks } from "@/lib/quiz/concept-nlm-sweep";
import { sweepConceptImages } from "@/lib/quiz/concept-image-sweep";
import { isWorkerService } from "@/lib/platform/service-role";

function authorized(req: NextRequest): boolean {
  const secret = (process.env.CONCEPT_TEAM_SECRET ?? "").trim();
  if (!secret) return false; // unset or empty = endpoint off, never open
  const got = Buffer.from((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim());
  const want = Buffer.from(secret);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

type Skipped = { userId: string; reason: string };

export async function POST(req: NextRequest) {
  // srs-saas-uni-eu runs this image too: no slice there (no Abo allowlist, CPU throttled after the response)
  if (isWorkerService()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { phase?: unknown; userId?: unknown } = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    /* no body: refused below */
  }
  const phase = body.phase === "tick" || body.phase === "continue" ? body.phase : null;
  if (!phase) {
    return NextResponse.json({ error: 'phase must be "tick" or "continue"' }, { status: 400 });
  }
  if (phase === "continue" && (typeof body.userId !== "string" || !body.userId)) {
    return NextResponse.json({ error: "continue needs a userId" }, { status: 400 });
  }

  // One clock per request: every periodic run of this tick is keyed off the same instant.
  const now = new Date();
  // Stored as the drainer's base URL for its own re-kick (D30) — the host this call reached.
  const origin = kickOrigin(req.headers);
  // The gate names why it forwarded (src/lib/team/team-tick-gate.ts › WakeReason); a tick without it is the shadow.
  const gate = (req.headers.get("x-tick-gate") ?? "").replace(/[^a-z,-]/g, "").slice(0, 120);
  const shadow: TickVerdict | null = phase === "tick" && !gate ? await wakeReasons(now) : null;
  const started: string[] = [];
  const skipped: Skipped[] = [];

  /** Start one account's drain. The slice resolves only when it ends, so the 202 waits for
   *  the decision alone (`onStart`: lease taken, or nothing to do / a drainer already live —
   *  then only the kick is noted), and after() keeps the slice alive past the response, then
   *  sweeps the account's notebooks (the slice has released the drainer lease by then). */
  const kick = async (userId: string) => {
    let slice: Promise<unknown> = Promise.resolve(null);
    const began = await new Promise<boolean>((decided) => {
      slice = startDrainIfIdle(userId, phase, origin, { onStart: decided }).catch((err) => {
        console.error(`[concepts/team/drain] slice for ${userId} failed:`, err);
        decided(false);
        return null;
      });
    });
    after(() => slice.then(() => sweepConceptNotebooks(userId)).then((r) => {
      const miss = shadow && sweepMiss(shadow, r.kicked, userId);
      if (miss) console.warn(miss);
    }).then(() => sweepConceptImages(userId)));
    if (began) started.push(userId);
    else skipped.push({ userId, reason: "nothing ready, or a drainer is already live" });
  };

  /** A continue the asking slice must take back (see the header): nothing started for a
   *  team account. */
  let declined = false;
  if (phase === "continue") {
    const userId = body.userId as string;
    if ((await accessForUser(userId)).conceptEngine !== "team") {
      skipped.push({ userId, reason: "not a team-engine account" });
    } else {
      try {
        await kick(userId);
      } catch (err) {
        console.error(`[concepts/team/drain] continue for ${userId} failed:`, err);
        skipped.push({ userId, reason: "error" });
      }
      declined = started.length === 0;
    }
  } else {
    for (const user of await teamUsers()) {
      // One account's failure never costs the others their tick.
      try {
        await ensurePeriodicRuns(user.id, now);
        await kick(user.id);
      } catch (err) {
        console.error(`[concepts/team/drain] tick for ${user.id} failed:`, err);
        skipped.push({ userId: user.id, reason: "error" });
      }
    }
  }

  if (shadow) console.log(shadowLine(shadow, started.length));
  // Scheduler throws the body away: the log line is the record that the tick happened.
  console.log(`[concepts/team/drain] ${phase}: started ${started.length}, skipped ${skipped.length}${gate ? ` (gate: ${gate})` : ""}`);
  return NextResponse.json({ phase, started, skipped }, { status: declined ? 409 : 202 });
}
