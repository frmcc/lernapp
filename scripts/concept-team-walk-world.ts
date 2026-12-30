// dev · Konzept-Lernen team walkthrough (P16): its world — the walk's own SQLite, its three accounts, the in-process route caller and its after() queue
/**
 * The world of one walk (`scripts/concept-team-walkthrough.ts`), opened AFTER `concept-team-walk-env.ts`
 * set the environment: the schema pushed into the walk's new SQLite file (`prisma db push`, never a
 * migration against anything else), the app's own Prisma client on it, three accounts — the guest
 * (`scripts/seed-dev-local.ts › seedWalkthroughGuest`: engine "team"), an account on the ladder engine
 * and one without the `concepts` grant — and `call`, which runs the REAL route handler of a path in this
 * process: a `NextRequest` on http://127.0.0.1:3002<path> with the account's NextAuth session cookie,
 * the body read to its end (JSON, or NDJSON line by line while the stream runs), then every `after()`
 * task of the call awaited — the drain slices the routes kick run in-process on the fixture.
 *
 * While an `after()` task is pending, a slice of the account is live in this process and no task of the
 * account can launch (every task terminal, waiting for its deps or its `notBefore`), the slice only lingers
 * (`src/lib/team/team-drain.ts › Slice.decideEnd`): the clock then moves past `CONCEPT_POLICY.team.sittingMs`
 * + 1 s so it ends — never across a study-day boundary (the call fails instead). Under --real, ready work no
 * lane takes for a minute (he sits at the desk; one Abo login) waits on the clock the same way. A call with
 * `goOn` (an answer: the app's client never waits for its grade) returns once its slice only lingers for his
 * held micro grades (`src/lib/concepts/concept-grade-hold.ts`); that slice runs on behind it until `settle` or
 * a call without `goOn` — which the app's flushes (an ended Runde, nothing servable left) wake, or the clock
 * moves past the hold the same way (he waits).
 */
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import { WALK_HOST, WALK_NEXTAUTH_SECRET, WALK_ORIGIN, cookiesOf, studyDayOf, type NextShims, type WalkClock, type WalkRequestContext } from "./concept-team-walk-env";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** How often the after() watch looks at the queue, and how long it must find nothing running or ready. */
const WATCH_POLL_MS = 100;
const WATCH_QUIET_MS = 400;
/** --real: ready work no lane takes (the sitting rule on one Abo login) also waits on the clock after this long idle. */
const REAL_BLOCKED_MS = 60_000;
/** A slice re-scans every 2 s (`team-drain.ts › IDLE_RESCAN_MS`): one clock move per rescan at most. */
const ADVANCE_EVERY_MS = 2_300;

export interface WalkUser { id: string; email: string; cookie: string }
export interface WalkEvent { event: string; data: Record<string, unknown> }
export interface WalkResponse<T = unknown> {
  status: number;
  /** The JSON body (null for NDJSON or a non-JSON body). */
  json: T | null;
  /** The NDJSON events, in order (empty for JSON). */
  events: WalkEvent[];
  /** How many after() tasks the call registered, and the clock moves its watch made. */
  afterTasks: number;
  advances: number;
}
type Handler = (req: unknown, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

export interface WalkWorld {
  prisma: PrismaClient;
  guest: WalkUser;
  ladder: WalkUser;
  ungranted: WalkUser;
  call<T = unknown>(user: WalkUser | null, method: "GET" | "POST", pathname: string, body?: unknown, o?: { headers?: Record<string, string>; goOn?: boolean }): Promise<WalkResponse<T>>;
  /** Await every slice a `goOn` call left running (he waits for his grades), moving the clock as for a call. */
  settle(): Promise<number>;
  /** after() tasks that threw (the route's own catch logs most; these escaped it). */
  afterErrors: string[];
  /** How often the after() watch has moved the clock so far. */
  advances(): number;
}

/** The route module of an API path: each segment a folder, a dynamic `[x]` folder where no literal one exists. */
function routeOf(pathname: string, folders: Map<string, string[]>): { file: string; params: Record<string, string> } {
  const segs = pathname.replace(/^\/api\//, "").split("/").filter(Boolean);
  let dir = path.join(ROOT, "src", "app", "api");
  const params: Record<string, string> = {};
  for (const seg of segs) {
    const children = folders.get(dir) ?? [];
    if (children.includes(seg)) dir = path.join(dir, seg);
    else {
      const dyn = children.find((c) => /^\[[a-zA-Z]+\]$/.test(c));
      if (!dyn) throw new Error(`walkthrough: no route for ${pathname}`);
      params[dyn.slice(1, -1)] = decodeURIComponent(seg);
      dir = path.join(dir, dyn);
    }
  }
  return { file: path.join(dir, "route.ts"), params };
}

/** NDJSON from a response body, line by line while the stream runs. */
async function readNdjson(body: ReadableStream<Uint8Array> | null): Promise<WalkEvent[]> {
  const events: WalkEvent[] = [];
  if (!body) return events;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) events.push(JSON.parse(line) as WalkEvent);
    }
    if (done) break;
  }
  if (buf.trim()) events.push(JSON.parse(buf.trim()) as WalkEvent);
  return events;
}

export interface OpenWorldOptions {
  dbFile: string;
  shims: NextShims;
  clock: WalkClock;
  /** --real: the guest's own model settings on the Abo flash (walk DB only), so his Abo serves the walk; ready work
   *  a lane holds back (he sits at the desk) waits on the clock too. */
  real: boolean;
}

/**
 * The app's client must be open on the walk's own file before the first write: `src/lib/db.ts` builds its client once
 * per process at its first import, so one an earlier import opened (./dev.db, or Turso while TURSO_DATABASE_URL was
 * set) would take every write of the walk. SQLite's own list of its open files decides (`PRAGMA database_list`);
 * throws when the main database is not `dbFile` (a remote client lists no file).
 */
export async function assertOnWalkFile(prisma: Pick<PrismaClient, "$queryRawUnsafe">, dbFile: string): Promise<void> {
  let rows: { name: string; file: string | null }[] = [];
  try { rows = await prisma.$queryRawUnsafe<{ name: string; file: string | null }[]>("PRAGMA database_list"); } catch { /* not a local SQLite client: refused below */ }
  const real = (p: string) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
  const file = rows.find((r) => r.name === "main")?.file || "";
  if (!file || real(file) !== real(dbFile)) {
    throw new Error(`walkthrough: the app's database client is open on ${file || "no local file"}, not on the walk's database — run the walkthrough in a process of its own`);
  }
}

/**
 * Push the schema into the walk's new SQLite file, open the app's client on it (checked: `› assertOnWalkFile`), seed
 * the three accounts. The process's DATABASE_URL must already name that file and TURSO_DATABASE_URL be empty
 * (`applyWalkEnv`); the file is a plain path: `prisma db push` drops a `?…` query from the file it writes, the app's
 * client opens the literal name, so a `?` (and `#`, `%`) is refused before the push.
 */
export async function openWalkWorld(o: OpenWorldOptions): Promise<WalkWorld> {
  if (/[?#%]/.test(o.dbFile)) throw new Error(`walkthrough: the walk's database must be a plain file path (no ?, # or %): ${o.dbFile}`);
  const url = `file:${o.dbFile}`;
  if (process.env.DATABASE_URL !== url) throw new Error("walkthrough: DATABASE_URL does not name the walk's database");
  if ((process.env.TURSO_DATABASE_URL ?? "").trim()) throw new Error("walkthrough: TURSO_DATABASE_URL is set — the walk runs on its own SQLite file only");
  execFileSync(path.join(ROOT, "node_modules", ".bin", "prisma"), ["db", "push", `--url=${url}`], { cwd: ROOT, stdio: "pipe", env: process.env });
  const fs = await import("node:fs");
  const { prisma } = await import("../src/lib/db");
  await assertOnWalkFile(prisma, o.dbFile);
  const { seedWalkthroughGuest } = await import("./seed-dev-local");
  const { encode } = await import("next-auth/jwt");
  const { readyCount } = await import("../src/lib/concepts/concept-team-queue");
  const { hasLiveSlice } = await import("../src/lib/team/team-lease");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const { heldGrades } = await import("../src/lib/concepts/concept-grade-hold");
  const { NextRequest } = await import("next/server");

  const cookieOf = async (u: { id: string; email: string; name: string | null }) =>
    `next-auth.session-token=${await encode({ token: { sub: u.id, email: u.email, name: u.name }, secret: WALK_NEXTAUTH_SECRET })}`;
  const { userId } = await seedWalkthroughGuest(prisma);
  if (o.real) {
    await prisma.appConfig.update({ where: { userId }, data: { modelOverride: true, aiModel: "gemini-cli-flash-latest" } });
  }
  const guestRow = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const ladderRow = await prisma.user.create({ data: { email: "ladder@local.test", name: "Leiter", tokenBalance: 50000 } });
  await prisma.appConfig.create({ data: { userId: ladderRow.id, language: "german", conceptsOverride: true, conceptEngine: "ladder" } });
  const ungrantedRow = await prisma.user.create({ data: { email: "ohne-grant@local.test", name: "Ohne", tokenBalance: 50000 } });
  await prisma.appConfig.create({ data: { userId: ungrantedRow.id, language: "german" } });
  const userOf = async (r: { id: string; email: string | null; name: string | null }): Promise<WalkUser> =>
    ({ id: r.id, email: r.email ?? "", cookie: await cookieOf({ id: r.id, email: r.email ?? "", name: r.name }) });

  // The route folders, read once (a dynamic segment where no literal folder matches).
  const folders = new Map<string, string[]>();
  const scan = (dir: string) => {
    const kids = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    folders.set(dir, kids);
    for (const k of kids) scan(path.join(dir, k));
  };
  scan(path.join(ROOT, "src", "app", "api"));
  const modules = new Map<string, Record<string, Handler>>();
  const afterErrors: string[] = [];
  let moves = 0;
  /** The after() runs `goOn` calls left behind, with their account. */
  const behind: { uid: string; run: Promise<void> }[] = [];

  /** The account's work: tasks running or reducing (`busy`), and tasks ready to claim (`ready`). */
  const workOf = async (uid: string): Promise<{ busy: boolean; ready: boolean }> => ({
    busy: (await prisma.conceptTask.count({ where: { userId: uid, status: { in: ["running", "reducing"] } } })) > 0,
    ready: (await readyCount(uid, new Date())) > 0,
  });

  /**
   * Watch a call from its handler's return until `finished`: while it waits for after() tasks (`waiting`: its own — the
   * body may still stream: an upload's watch waits on the drain — or those `goOn` calls left behind), a slice of an
   * account `uids` names is live and none of its tasks runs or is ready for 400 ms (--real: or tasks are ready but no
   * lane takes them for a minute — the sitting rule on one Abo login), the slice only lingers: `mayLeave` (a `goOn`
   * call whose body is read) and only held grades waiting → the call returns, the slice runs on; else move the clock
   * past the sitting window, at most once per slice re-scan, never across a study day (the call fails instead).
   */
  const watch = (uids: () => string[], waiting: () => boolean, finished: () => boolean, mayLeave: () => boolean): Promise<{ advances: number; left: boolean }> => (async () => {
    let advances = 0;
    let quietSince: number | null = null;
    let lastMove = -Infinity;
    while (!finished()) {
      await new Promise((r) => setTimeout(r, WATCH_POLL_MS));
      if (finished() || !waiting()) continue;
      const real = performance.now();
      // Only a live slice can linger; before one starts (an upload's intake) nothing waits on the clock.
      const live = uids().filter((u) => hasLiveSlice(u));
      const works = await Promise.all(live.map(workOf));
      if (!live.length || works.some((w) => w.busy)) {
        quietSince = null;
        continue;
      }
      quietSince ??= real;
      const ready = works.some((w) => w.ready);
      const wait = ready ? (o.real ? REAL_BLOCKED_MS : Infinity) : WATCH_QUIET_MS;
      if (real - quietSince < wait || real - lastMove < ADVANCE_EVERY_MS) continue;
      const now = o.clock.now();
      // he goes on: a slice lingering for his held grades only runs on behind the call
      if (!ready && mayLeave() && (await Promise.all(live.map((u) => heldGrades(u, new Date(now), "waiting")))).some((n) => n > 0)) return { advances, left: true };
      const step = CONCEPT_POLICY.team.sittingMs + 1_000;
      if (studyDayOf(now) !== studyDayOf(now + step)) {
        throw new Error(`a drain slice still lingers at ${new Date(now).toISOString()} and moving the clock ${step / 60_000} min would cross a study day`);
      }
      o.clock.advance(step);
      advances++;
      moves++;
      lastMove = real;
      quietSince = null;
    }
    return { advances, left: false };
  })();

  /** Run every after() task of a call (the function ones once the body has been read, as Next does),
   *  including any a task registers while it runs. */
  const runAfter = async (ctx: WalkRequestContext): Promise<void> => {
    const running: Promise<unknown>[] = [];
    for (let started = 0; ; ) {
      for (; started < ctx.after.length; started++) {
        running.push(ctx.after[started]().catch((err) => { afterErrors.push(err instanceof Error ? err.stack ?? err.message : String(err)); }));
      }
      const seen = running.length;
      await Promise.all(running);
      if (ctx.after.length === started && running.length === seen) return;
    }
  };

  const call = async <T>(user: WalkUser | null, method: "GET" | "POST", pathname: string, body?: unknown, x: { headers?: Record<string, string>; goOn?: boolean } = {}): Promise<WalkResponse<T>> => {
    const [pathOnly] = pathname.split("?");
    const { file, params } = routeOf(pathOnly, folders);
    let mod = modules.get(file);
    if (!mod) {
      mod = (await import(file)) as Record<string, Handler>;
      modules.set(file, mod);
    }
    const handler = mod[method];
    if (typeof handler !== "function") throw new Error(`walkthrough: ${pathOnly} has no ${method}`);
    const headers = new Headers({ host: WALK_HOST, ...(x.headers ?? {}) });
    if (user) headers.set("cookie", user.cookie);
    let init: RequestInit = { method, headers };
    if (body instanceof FormData) init = { ...init, body };
    else if (body !== undefined) {
      headers.set("content-type", "application/json");
      init = { ...init, body: JSON.stringify(body) };
    }
    const req = new NextRequest(`${WALK_ORIGIN}${pathname}`, init as ConstructorParameters<typeof NextRequest>[1]);
    const ctx: WalkRequestContext = { headers, cookies: cookiesOf(headers.get("cookie")), after: [] };
    const res = await o.shims.run(ctx, () => handler(req, { params: Promise.resolve(params) }));
    let finished = false, read = false;
    let json: T | null = null;
    let events: WalkEvent[] = [];
    const own = (async () => {
      if ((res.headers.get("content-type") ?? "").includes("ndjson")) events = await readNdjson(res.body);
      else {
        const text = await res.text();
        try {
          json = text ? (JSON.parse(text) as T) : null;
        } catch {
          json = null;
        }
      }
      read = true;
      await runAfter(ctx);
    })();
    own.catch(() => undefined);
    // a call he waits on waits for the slices `goOn` calls left behind too
    const prior = x.goOn ? [] : behind.splice(0);
    const all = Promise.all([own, ...prior.map((b) => b.run)]);
    const uid = user?.id ?? null;
    const watching = watch(() => [...new Set([...(uid ? [uid] : []), ...prior.map((b) => b.uid)])], () => ctx.after.length > 0 || prior.length > 0,
      () => finished, () => !!x.goOn && read);
    try {
      // A watch that refuses to cross a study day ends the call at once; one that leaves returns with the body read.
      await Promise.race([all, watching.then((w) => (w.left ? undefined : all))]);
    } finally {
      finished = true;
    }
    const { advances, left } = await watching;
    if (left && uid) behind.push({ uid, run: own });
    return { status: res.status, json, events, afterTasks: ctx.after.length, advances };
  };

  const settle = async (): Promise<number> => {
    const prior = behind.splice(0);
    if (!prior.length) return 0;
    let finished = false;
    const all = Promise.all(prior.map((b) => b.run));
    const watching = watch(() => [...new Set(prior.map((b) => b.uid))], () => true, () => finished, () => false);
    try {
      await Promise.race([all, watching.then(() => all)]);
    } finally {
      finished = true;
    }
    return (await watching).advances;
  };

  return {
    prisma: prisma as unknown as PrismaClient,
    guest: await userOf(guestRow),
    ladder: await userOf(ladderRow),
    ungranted: await userOf(ungrantedRow),
    call,
    settle,
    afterErrors,
    advances: () => moves,
  };
}
