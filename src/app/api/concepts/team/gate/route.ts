export const dynamic = "force-dynamic";

/**
 * The team tick's gate, on srs-saas-uni-eu ONLY (src/lib/platform/service-role.ts; 404 anywhere else):
 *
 *   POST {"phase":"tick"}   Cloud Scheduler's concept-team-tick, every 10 min, once switched (docs/infrastructure.md ›
 *                           "Cloud Scheduler")
 *   POST {"dry":true}       the decision only, nothing forwarded (the owner's check)
 *   POST {"force":true}     one forward, whatever the database says
 *
 * `src/lib/team/team-tick-gate.ts › wakeReasons` decides. A non-empty decision forwards today's tick to
 * `<TEAM_TICK_MAIN_URL>/api/concepts/team/drain` with the same Bearer, and the gate WAITS for main's answer: the worker's
 * CPU stops once the response is sent, so nothing runs in `after()` here.
 *
 * Auth: Bearer TEAM_TICK_SECRET, compared with timingSafeEqual. It is main's CONCEPT_TEAM_SECRET under another name, so
 * the drain route (which reads CONCEPT_TEAM_SECRET) stays closed on the worker; unset or empty closes this route.
 * Answers: 200 idle or dry · 202 forwarded · 502 main refused (401: the two secrets differ) or was unreachable ·
 * 504 main too slow (it may still have run the tick) · 503 no usable TEAM_TICK_MAIN_URL.
 * One `[tick-gate]` line per call. The URL is frozen once the job calls it (tests/guards/contracts.json › routes).
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { isWorkerService } from "@/lib/platform/service-role";
import { forwardTick, mainOrigin, wakeReasons, type TickVerdict } from "@/lib/team/team-tick-gate";

function bearerMatches(req: NextRequest, want: string): boolean {
  const got = Buffer.from((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim());
  const w = Buffer.from(want);
  return got.length === w.length && crypto.timingSafeEqual(got, w);
}

export async function POST(req: NextRequest) {
  if (!isWorkerService()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const secret = (process.env.TEAM_TICK_SECRET ?? "").trim();
  if (!secret || !bearerMatches(req, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const main = mainOrigin(process.env.TEAM_TICK_MAIN_URL, req.headers.get("host"));
  if (!main) {
    console.error("[tick-gate] off: TEAM_TICK_MAIN_URL is missing, not https, has a path, or names this service");
    return NextResponse.json({ gate: "off" }, { status: 503 });
  }

  let body: { dry?: unknown; force?: unknown } = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    /* the Scheduler's {"phase":"tick"}, or no body */
  }
  const dry = body.dry === true;
  const t0 = Date.now();
  const v: TickVerdict = body.force === true && !dry ? { forward: ["force"], deferred: [], blind: [] } : await wakeReasons(new Date());
  const ms = Date.now() - t0;
  const notes = `${v.deferred.length ? ` (deferred: ${v.deferred.join(",")})` : ""}${v.blind.length ? ` (blind: ${v.blind.join("; ")})` : ""}`;

  if (dry || !v.forward.length) {
    console.log(`[tick-gate] ${dry ? "dry" : "idle"}: ${v.forward.join(",") || "nothing"}${notes} in ${ms}ms`);
    return NextResponse.json({ dry, rev: process.env.K_REVISION ?? null, forwarded: false, reasons: v.forward, deferred: v.deferred, blind: v.blind, ms });
  }
  const f = await forwardTick(main, secret, v.forward);
  const line = `[tick-gate] forward (${v.forward.join(",")})${notes} → main ${f.status ?? f.outcome} in ${f.ms}ms`;
  if (f.outcome === "forwarded") console.log(line);
  else console.error(`${line} — ${f.outcome.toUpperCase()}${f.error ? `: ${f.error}` : ""}`);
  const status = f.outcome === "forwarded" ? 202 : f.outcome === "timeout" ? 504 : 502;
  return NextResponse.json(
    { dry: false, rev: process.env.K_REVISION ?? null, forwarded: f.outcome === "forwarded", outcome: f.outcome, reasons: v.forward, main: f.status, ms: f.ms },
    { status },
  );
}
