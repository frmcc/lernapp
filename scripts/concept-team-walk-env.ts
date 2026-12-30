// dev · Konzept-Lernen team walkthrough (P16): its environment — env before any app import, the Next shims, the storage stand-in, the fetch guard, the clock
/**
 * Everything the walkthrough (`scripts/concept-team-walkthrough.ts`) sets up BEFORE it imports one app
 * module, so the real route handlers run in this process with no server, no listening app port, no
 * dotenv, no Turso, no model and no network but a loopback storage stand-in (book §9.5 step 4, §10.2
 * items 2 and 5, D68):
 *
 *   - `applyWalkEnv`: the env of one walk — its own SQLite file, Turso "" (src/lib/db.ts reads "" as
 *     unset), a local-only NextAuth secret, NEXTAUTH_URL on 127.0.0.1:3002, the team secret and base
 *     URL and VAPID unset, never NODE_ENV production; fixtures mode: CONCEPT_TEAM_FAKE_FILE (the fixture),
 *     every GEMINI* and AGY* variable gone, a scratch HOME, a PATH without ~/.local/bin, ~/.antigravity
 *     and every folder holding an `agy` executable; --real: the Abo as `scripts/dev-local.sh` sets it;
 *   - `installNextShims`: `next/headers` and `next/server` patched on their CommonJS export objects
 *     before any route or next-auth module loads — `headers()` and `cookies()` serve the current
 *     request's (an AsyncLocalStorage), `after()` collects the call's tasks for the route caller;
 *   - `startStorageStandIn`: the part of Cloud Storage's JSON API `@google-cloud/storage` uses (resumable
 *     upload POST + PUT answering crc32c and md5, GET alt=media, DELETE), on 127.0.0.1 at an ephemeral
 *     port, reached through STORAGE_EMULATOR_HOST — a port of the P14 harness's gcs.mjs;
 *   - `installFetchGuard`: `globalThis.fetch` refuses every host but the stand-in's, and counts it;
 *   - `installWalkClock`: a shifted global `Date` (now = real + offset, own `now`/`parse`/`UTC` statics —
 *     the P15 harness lesson), set to the scenario's Berlin instants; timers keep real time.
 *
 * Node built-ins only: this file is imported before the environment exists.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

/** Where the walk's requests are addressed (no server listens there: the handlers run in-process). */
export const WALK_HOST = "127.0.0.1:3002";
export const WALK_ORIGIN = `http://${WALK_HOST}`;
/** Signs only this walk's session cookies; never a deployment's secret. */
export const WALK_NEXTAUTH_SECRET = "concept-team-walkthrough-local-only-secret-not-for-any-deployment";
/** The storage stand-in's bucket name (no real bucket is ever named). */
export const WALK_BUCKET = "concept-team-walkthrough-local";
/** The upload route refuses to start without GEMINI_API_KEY (`src/app/api/concepts/upload/route.ts`, 500): a
 *  placeholder that is no key. Fixtures mode never dispatches (the scripted fake answers) and the fetch guard
 *  refuses Google's API host either way. */
export const WALK_API_KEY_PLACEHOLDER = "walkthrough-placeholder-not-a-key";

export type WalkMode = "fixtures" | "real";

export interface WalkEnvOptions {
  mode: WalkMode;
  /** The walk's scratch folder (its HOME lives in it in fixtures mode). */
  dir: string;
  /** The SQLite file of the walk (absolute). */
  dbFile: string;
  /** Fixtures mode: the fixture's absolute path. */
  fixture: string;
  /** The storage stand-in's `http://127.0.0.1:<port>`. */
  storageHost: string;
}

/** Is `dir` home to an executable named agy? */
function holdsAgy(dir: string): boolean {
  try {
    fs.accessSync(path.join(dir, "agy"), fs.constants.X_OK);
    return fs.statSync(path.join(dir, "agy")).isFile();
  } catch {
    return false;
  }
}

/**
 * A PATH without the Abo's binaries: no `~/.local/bin`, nothing under `~/.antigravity` and no folder that
 * holds an `agy` executable (the worktree's `node_modules/.bin` carries a copy), for the user's real home.
 */
export function strippedPath(pathValue: string, realHome: string): string {
  const local = path.join(realHome, ".local", "bin");
  const antigravity = path.join(realHome, ".antigravity");
  return pathValue.split(path.delimiter).filter((d) => {
    if (!d) return false;
    const abs = path.resolve(d);
    if (abs === local || abs === antigravity || abs.startsWith(antigravity + path.sep)) return false;
    return !holdsAgy(abs);
  }).join(path.delimiter);
}

/**
 * Set the walk's environment; returns the undo (the suite restores it, the CLI exits). Never reads a
 * dotenv file and never sets NODE_ENV production (`team-fake.ts › fakeGenerateFromEnv` is dev only).
 */
export function applyWalkEnv(o: WalkEnvOptions): () => void {
  const saved = { ...process.env };
  const set = (k: string, v: string | undefined) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  if (process.env.NODE_ENV === "production") set("NODE_ENV", "development");
  set("DATABASE_URL", `file:${o.dbFile}`);
  set("TURSO_DATABASE_URL", "");
  set("TURSO_AUTH_TOKEN", "");
  set("NEXTAUTH_SECRET", WALK_NEXTAUTH_SECRET);
  set("NEXTAUTH_URL", WALK_ORIGIN);
  set("CHECKPOINT_DISABLE", "1");
  set("NEXT_TELEMETRY_DISABLED", "1");
  for (const k of ["CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "ALLOW_LOCAL_FILE_URLS", "SIGNUP_CREDIT_GRANTS", "ADMIN_EMAILS"]) set(k, undefined);
  for (const k of Object.keys(process.env)) if (/^(NEXT_PUBLIC_)?VAPID_/.test(k)) set(k, undefined);
  // The storage stand-in: @google-cloud/storage's own switch to another endpoint, no authentication;
  // the two credential variables hold placeholders that are no key and no account.
  set("STORAGE_EMULATOR_HOST", o.storageHost);
  set("GCS_BUCKET_NAME", WALK_BUCKET);
  set("GOOGLE_SERVICE_ACCOUNT_EMAIL", "walkthrough-placeholder@concept-team-walk.invalid");
  set("GOOGLE_PRIVATE_KEY", "walkthrough-placeholder-not-a-key");
  if (o.mode === "fixtures") {
    for (const k of Object.keys(process.env)) if (/^(GEMINI|AGY)/.test(k)) set(k, undefined);
    set("CONCEPT_TEAM_FAKE_FILE", o.fixture);
    const home = path.join(o.dir, "home");
    fs.mkdirSync(home, { recursive: true });
    set("PATH", strippedPath(saved.PATH ?? "", saved.HOME ?? os.homedir()));
    set("HOME", home);
  } else {
    set("CONCEPT_TEAM_FAKE_FILE", undefined);
    if (!(process.env.GEMINI_CLI_LOCAL_LOGIN ?? "").trim()) set("GEMINI_CLI_LOCAL_LOGIN", "1");
    if (!(process.env.GEMINI_SUBSCRIPTION_EMAILS ?? "").trim()) set("GEMINI_SUBSCRIPTION_EMAILS", "guest@local.test");
    // As scripts/dev-local.sh: the prod-only token and relay must not leak in ("" reads as unset).
    set("GEMINI_CLI_OAUTH_CREDS", "");
    set("GEMINI_CLI_RELAY_URL", "");
  }
  if (!(process.env.GEMINI_API_KEY ?? "").trim()) set("GEMINI_API_KEY", WALK_API_KEY_PLACEHOLDER);
  return () => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    for (const [k, v] of Object.entries(saved)) process.env[k] = v;
  };
}

/* ── the clock ────────────────────────────────────────────────────────────────────────── */

const DAY_MS = 86_400_000;
const berlinParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** The Berlin wall clock of an instant: yyyy-mm-dd and the hour and minute. */
export function berlinWall(ms: number): { day: string; hour: number; minute: number } {
  const p = Object.fromEntries(berlinParts.formatToParts(ms).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
}

/** The study day (04:00 → 04:00 Berlin, `src/lib/concepts/concept-days.ts`) of an instant, yyyy-mm-dd. */
export function studyDayOf(ms: number): string {
  const w = berlinWall(ms);
  if (w.hour >= 4) return w.day;
  return new Date(Date.UTC(Number(w.day.slice(0, 4)), Number(w.day.slice(5, 7)) - 1, Number(w.day.slice(8, 10))) - DAY_MS).toISOString().slice(0, 10);
}

/** The instant of a Berlin wall time (DST-correct: the offset is read back once and corrected). */
export function berlinInstant(day: string, hour: number, minute = 0): number {
  const guess = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), hour, minute);
  let at = guess;
  for (let i = 0; i < 3; i++) {
    const w = berlinWall(at);
    const seen = Date.UTC(Number(w.day.slice(0, 4)), Number(w.day.slice(5, 7)) - 1, Number(w.day.slice(8, 10)), w.hour, w.minute);
    if (seen === guess) return at;
    at += guess - seen;
  }
  return at;
}

/** The scenario's bound (SK16-11, the P15 lesson): at least an hour from 00:00 and from 04:00 Berlin. */
export function clearOfDayEdges(ms: number): boolean {
  const w = berlinWall(ms);
  const minutes = w.hour * 60 + w.minute;
  const near = (edge: number) => Math.min(Math.abs(minutes - edge), 1440 - Math.abs(minutes - edge)) < 60;
  return !near(0) && !near(240);
}

export interface WalkClock {
  /** The walk's now (real time + the offset). */
  now(): number;
  /** Move the walk's now to `ms` (real time keeps running from there). */
  setInstant(ms: number): void;
  /** Move the walk's now forward by `ms`. */
  advance(ms: number): void;
  /** Put the real `Date` back. */
  restore(): void;
}

type DateCtor = DateConstructor & { new (...args: unknown[]): Date };

/**
 * Replace the global `Date` by one whose now is real time + an offset the walk sets. Instances are real
 * Dates (`Reflect.construct`), so `instanceof Date` and `util.types.isDate` hold; `now`, `parse` and `UTC`
 * are own statics, as Next's server runtime reads them (the P15 clock's lesson). Timers are untouched.
 */
export function installWalkClock(): WalkClock {
  const RealDate = Date as DateCtor;
  let offset = 0;
  function ShiftedDate(this: unknown, ...args: unknown[]): unknown {
    if (!new.target) return new RealDate(RealDate.now() + offset).toString();
    return Reflect.construct(RealDate, args.length === 0 ? [RealDate.now() + offset] : args, new.target);
  }
  Object.setPrototypeOf(ShiftedDate, RealDate);
  for (const k of ["UTC", "parse"] as const) Object.defineProperty(ShiftedDate, k, { value: RealDate[k], writable: true, configurable: true });
  Object.defineProperty(ShiftedDate, "prototype", { value: RealDate.prototype, writable: false });
  Object.defineProperty(ShiftedDate, "now", { value: () => RealDate.now() + offset, writable: true, configurable: true });
  Object.defineProperty(ShiftedDate, "length", { value: 7 });
  Object.defineProperty(ShiftedDate, "name", { value: "Date" });
  Object.defineProperty(RealDate.prototype, "constructor", { value: ShiftedDate, writable: true, configurable: true });
  (globalThis as { Date: unknown }).Date = ShiftedDate;
  return {
    now: () => RealDate.now() + offset,
    setInstant: (ms) => { offset = ms - RealDate.now(); },
    advance: (ms) => { offset += ms; },
    restore: () => {
      Object.defineProperty(RealDate.prototype, "constructor", { value: RealDate, writable: true, configurable: true });
      (globalThis as { Date: unknown }).Date = RealDate;
    },
  };
}

/* ── the Next shims ───────────────────────────────────────────────────────────────────── */

/** One in-process request: what `headers()` and `cookies()` serve, and the `after()` tasks it registered. */
export interface WalkRequestContext {
  headers: Headers;
  cookies: { name: string; value: string }[];
  /** `after(fn)` — run once the response body has been read; `after(promise)` — already running. */
  after: (() => Promise<unknown>)[];
}

export interface NextShims {
  /** Run `fn` as one request: its `headers()`, `cookies()` and `after()`. */
  run<T>(ctx: WalkRequestContext, fn: () => Promise<T>): Promise<T>;
  restore(): void;
}

/** The cookie header as `{name, value}` pairs. */
export function cookiesOf(header: string | null): { name: string; value: string }[] {
  return (header ?? "").split(";").map((c) => c.trim()).filter(Boolean).map((c) => {
    const at = c.indexOf("=");
    return at < 0 ? { name: c, value: "" } : { name: c.slice(0, at), value: decodeURIComponent(c.slice(at + 1)) };
  });
}

/**
 * Patch `next/headers` (`headers`, `cookies`) and `next/server` (`after`) on their CommonJS export objects
 * (both are plain objects: `node_modules/next/headers.js`, `server.js`), so the routes and next-auth's
 * `getServerSession` (which requires `next/headers` at each call) read the walk's request. Call it before
 * any route or next-auth module loads.
 */
export function installNextShims(): NextShims {
  const req = createRequire(import.meta.url);
  const headersMod = req("next/headers") as Record<string, unknown>;
  const serverMod = req("next/server") as Record<string, unknown>;
  const store = new AsyncLocalStorage<WalkRequestContext>();
  const current = (what: string): WalkRequestContext => {
    const ctx = store.getStore();
    if (!ctx) throw new Error(`walkthrough: ${what}() outside a walk request`);
    return ctx;
  };
  const saved = { headers: headersMod.headers, cookies: headersMod.cookies, after: serverMod.after };
  headersMod.headers = async () => new Headers(current("headers").headers);
  headersMod.cookies = async () => {
    const list = current("cookies").cookies;
    return {
      getAll: () => list.map((c) => ({ ...c })),
      get: (name: string) => list.find((c) => c.name === name),
      has: (name: string) => list.some((c) => c.name === name),
      size: list.length,
    };
  };
  serverMod.after = (task: unknown) => {
    const ctx = current("after");
    if (typeof task === "function") ctx.after.push(async () => (task as () => unknown)());
    else {
      const running = Promise.resolve(task);
      running.catch(() => undefined);
      ctx.after.push(() => running);
    }
  };
  return {
    run: (ctx, fn) => store.run(ctx, fn),
    restore: () => {
      headersMod.headers = saved.headers;
      headersMod.cookies = saved.cookies;
      serverMod.after = saved.after;
    },
  };
}

/* ── the fetch guard ──────────────────────────────────────────────────────────────────── */

export interface FetchGuard {
  /** Every refused request, `METHOD origin+path`, in order. */
  refused: string[];
  restore(): void;
}

/** `globalThis.fetch` for `allowedHost` (host:port) only; anything else is refused (a TypeError, as a
 *  network failure reads) and counted. */
export function installFetchGuard(allowedHost: string): FetchGuard {
  const realFetch = globalThis.fetch;
  const refused: string[] = [];
  const guarded = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let url: URL | null = null;
    try {
      url = new URL(href);
    } catch {
      url = null;
    }
    if (url && url.host === allowedHost && (url.protocol === "http:" || url.protocol === "https:")) return realFetch(input, init);
    const method = init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET");
    refused.push(`${method} ${url ? `${url.origin}${url.pathname}` : href}`);
    throw new TypeError(`walkthrough: fetch to ${url?.host ?? href} refused`);
  };
  globalThis.fetch = guarded as typeof fetch;
  return { refused, restore: () => { globalThis.fetch = realFetch; } };
}

/* ── the storage stand-in ─────────────────────────────────────────────────────────────── */

/** CRC32C (Castagnoli, reflected 0x82F63B78) as Cloud Storage reports it: base64 of the 4 big-endian bytes. */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32c(buf: Uint8Array): string {
  let c = 0xffffffff;
  for (const b of buf) c = (c >>> 8) ^ CRC_TABLE[(c ^ b) & 0xff];
  const out = Buffer.alloc(4);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0);
  return out.toString("base64");
}
const md5 = (buf: Uint8Array) => crypto.createHash("md5").update(buf).digest("base64");

export interface StorageStandIn {
  /** `http://127.0.0.1:<port>` (STORAGE_EMULATOR_HOST). */
  host: string;
  /** `127.0.0.1:<port>` (the fetch guard's one allowed host). */
  hostPort: string;
  /** One line per request: `METHOD path size`. */
  log: string[];
  /** Objects stored now, by `bucket/name`. */
  objects(): string[];
  close(): Promise<void>;
}

interface ObjectMeta { kind: string; id: string; name: string; bucket: string; generation: string; metageneration: string; contentType: string; size: string; md5Hash: string; crc32c: string; storageClass: string; timeCreated: string; updated: string }

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}

/**
 * The storage stand-in on 127.0.0.1 at an ephemeral port, objects in memory: a resumable upload (POST to
 * start → Location, one PUT with the bytes answering the object's metadata with crc32c and md5Hash, which
 * the library checks; a status query or a short chunk answers 308), a media or multipart upload, GET of the
 * metadata or the bytes (`alt=media`, with `x-goog-hash`) and DELETE. Anything else answers 404.
 */
export async function startStorageStandIn(): Promise<StorageStandIn> {
  const objects = new Map<string, { buf: Buffer; meta: ObjectMeta }>();
  const sessions = new Map<string, { bucket: string; name: string; contentType: string; buf: Buffer }>();
  const log: string[] = [];
  const store = (bucket: string, name: string, buf: Buffer, contentType: string): ObjectMeta => {
    const stamp = new Date().toISOString();
    const meta: ObjectMeta = {
      kind: "storage#object", id: `${bucket}/${name}/1`, name, bucket, generation: "1", metageneration: "1",
      contentType: contentType || "application/octet-stream", size: String(buf.length), md5Hash: md5(buf), crc32c: crc32c(buf),
      storageClass: "STANDARD", timeCreated: stamp, updated: stamp,
    };
    objects.set(`${bucket}/${name}`, { buf, meta });
    return meta;
  };
  const json = (res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=UTF-8", ...headers });
    res.end(body === null ? "" : JSON.stringify(body));
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const body = await readBody(req);
      log.push(`${req.method} ${url.pathname} ${body.length} B`);
      let m: RegExpExecArray | null;
      if ((m = /^\/upload\/storage\/v1\/b\/([^/]+)\/o\/?$/.exec(url.pathname))) {
        const bucket = decodeURIComponent(m[1]);
        const type = url.searchParams.get("uploadType");
        const id = url.searchParams.get("upload_id");
        if (req.method === "POST" && type === "resumable" && !id) {
          let metadata: { name?: string; contentType?: string } = {};
          try { metadata = body.length ? JSON.parse(body.toString("utf8")) : {}; } catch { metadata = {}; }
          const name = url.searchParams.get("name") ?? metadata.name;
          if (!name) return json(res, 400, { error: { code: 400, message: "name missing" } });
          const upload = crypto.randomUUID();
          sessions.set(upload, { bucket, name, contentType: String(req.headers["x-upload-content-type"] ?? metadata.contentType ?? ""), buf: Buffer.alloc(0) });
          return json(res, 200, {}, { Location: `http://${req.headers.host}/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=resumable&upload_id=${upload}` });
        }
        if (req.method === "PUT" && id) {
          const s = sessions.get(id);
          if (!s) return json(res, 404, { error: { code: 404, message: "No such upload" } });
          const range = String(req.headers["content-range"] ?? "");
          if (!body.length && /^bytes \*\//.test(range)) {
            res.writeHead(308, s.buf.length ? { Range: `bytes=0-${s.buf.length - 1}` } : {});
            return res.end();
          }
          s.buf = Buffer.concat([s.buf, body]);
          const total = /\/(\d+)$/.exec(range)?.[1];
          if (total !== undefined && s.buf.length < Number(total)) {
            res.writeHead(308, { Range: `bytes=0-${s.buf.length - 1}` });
            return res.end();
          }
          sessions.delete(id);
          return json(res, 200, store(s.bucket, s.name, s.buf, s.contentType));
        }
        if (req.method === "POST" && type === "media") {
          const name = url.searchParams.get("name");
          if (!name) return json(res, 400, { error: { code: 400, message: "name missing" } });
          return json(res, 200, store(bucket, name, body, String(req.headers["content-type"] ?? "")));
        }
        if (req.method === "POST" && type === "multipart") {
          const boundary = /boundary="?([^";]+)"?/.exec(String(req.headers["content-type"] ?? ""))?.[1];
          if (!boundary) return json(res, 400, { error: { code: 400, message: "boundary missing" } });
          const parts = body.toString("latin1").split(`--${boundary}`).slice(1, -1).map((p) => {
            const at = p.indexOf("\r\n\r\n");
            return { head: p.slice(0, at), data: Buffer.from(p.slice(at + 4).replace(/\r\n$/, ""), "latin1") };
          });
          const metadata = JSON.parse(parts[0]?.data.toString("utf8") || "{}") as { name?: string; contentType?: string };
          const media = parts[1];
          const contentType = /content-type:\s*([^\r\n]+)/i.exec(media?.head ?? "")?.[1] ?? metadata.contentType ?? "";
          if (!metadata.name) return json(res, 400, { error: { code: 400, message: "name missing" } });
          return json(res, 200, store(bucket, metadata.name, media?.data ?? Buffer.alloc(0), contentType));
        }
        return json(res, 400, { error: { code: 400, message: `unsupported upload ${req.method} ${type}` } });
      }
      if ((m = /^(?:\/storage\/v1)?\/b\/([^/]+)\/o\/(.+)$/.exec(url.pathname))) {
        const key = `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`;
        const hit = objects.get(key);
        if (req.method === "DELETE") {
          if (!hit) return json(res, 404, { error: { code: 404, message: "No such object" } });
          objects.delete(key);
          res.writeHead(204);
          return res.end();
        }
        if (req.method === "GET") {
          if (!hit) return json(res, 404, { error: { code: 404, message: "No such object" } });
          if (url.searchParams.get("alt") === "media") {
            res.writeHead(200, {
              "Content-Type": hit.meta.contentType, "Content-Length": String(hit.buf.length),
              "x-goog-hash": `crc32c=${hit.meta.crc32c},md5=${hit.meta.md5Hash}`, "x-goog-generation": "1",
              "x-goog-stored-content-encoding": "identity", "x-goog-stored-content-length": String(hit.buf.length),
            });
            return res.end(hit.buf);
          }
          return json(res, 200, hit.meta);
        }
      }
      return json(res, 404, { error: { code: 404, message: `no route ${req.method} ${url.pathname}` } });
    } catch (err) {
      return json(res, 500, { error: { code: 500, message: err instanceof Error ? err.message : String(err) } });
    }
  });
  const port = await new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve((server.address() as { port: number }).port));
  });
  return {
    host: `http://127.0.0.1:${port}`,
    hostPort: `127.0.0.1:${port}`,
    log,
    objects: () => [...objects.keys()],
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}
