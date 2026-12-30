/**
 * The harness of suite conceptnlm's sweep files (tests/test-concept-nlm-2.ts, -4, -6): a fake NotebookLM wrapper on
 * https://nlm.example.test and a fake archive on https://files.example.test, both behind one `fetch` (`fakeFetch`, the
 * suite puts it on `globalThis.fetch`), with switches for a refused create (JSON `detail` or the wrapper's bare text 500),
 * upload or generate (once, with the video landing anyway, or answered late: `slow` moves `W.lag`, the clock a suite puts
 * on `Date.now`), a generate that times out (with or without the video landing), the account's notebook listing (GET
 * /v1/notebooks: every fake notebook plus `pad` owned ones, or a refusal), a source listing that fails or runs a hook
 * first, per-task poll answers and per-task downloads (GET …/artifacts/download: the file's bytes, a `Range` answered with
 * a 206 as Starlette's FileResponse does, or a refusal — a bare 500 while none is set, as the wrapper answers a video not
 * ready, and for any answer over `mediaLimit` bytes, as Cloud Run refuses one over 32 MiB); and a statistics world (accounts with their own wrapper URL and key, so no env URL
 * or key is read; lectures with archived PDFs; T1 concepts; ConceptNotebook rows).
 * No dotenv, no Turso, no model call; statistics only (root rule 12).
 */
import type { PrismaClient } from "@prisma/client";

export const BASE = "https://nlm.example.test";
export const KEY = "conceptnlm-suite-key";
export const FILES = "https://files.example.test/";
export const SUBJ = "Statistik I";
export const MIN = 60_000, H = 60 * MIN;
export const js = (v: unknown) => JSON.stringify(v);

/** A refusal: JSON `{detail}`, or with `bare` the text itself (an exception Starlette answered as a plain 500). */
type Fail = { status: number; detail: string; bare?: true };
export type Call = { method: string; path: string; nb?: string; json?: { title?: string; type?: string; options?: Record<string, string> }; file?: { name: string; bytes: Buffer }; range?: string };
/** `videos`: the notebook's generated artifacts; `type` "audio" for an Audio Overview (a lecture's audio brief), else a video. */
export type Nb = { title: string; sources: { id: string; status: number }[]; videos: { id: string; created_at: string; status: number; type?: string }[]; created_at?: string; shared?: true };
export const W = {
  nbs: new Map<string, Nb>(), calls: [] as Call[], stray: [] as string[], downloads: [] as string[], keys: new Set<string>(), files: new Map<string, Buffer>(),
  create: null as Fail | null, upload: null as (Fail & { lands?: boolean }) | null,
  /** A refused generate: `lands` = its video is listed anyway, `once` = the next generate is "ok" again, `slow` = it
   *  answered that many ms after the request (added to `lag`). */
  generate: "ok" as "ok" | "timeout" | "timeout-lands" | (Fail & { lands?: true; once?: true; slow?: number }),
  /** How far a suite's `Date.now` runs ahead of the real one (it installs `() => realNow() + W.lag` itself). */
  lag: 0,
  /** GET /v1/notebooks: `list` a status to refuse with; `pad` owned notebooks listed besides the fake ones. */
  list: null as number | null, pad: 0,
  /** GET …/sources: these notebooks answer 502; `onSources` runs once before the next listing answers. */
  sourcesFail: new Set<string>(), onSources: null as ((nb: string) => Promise<void>) | null,
  polls: new Map<string, Record<string, unknown> | number>(), now: new Date(), seq: 0,
  /** GET …/artifacts/download?type=video&artifact_id=<task> (without the id: the notebook's first completed video): the
   *  bytes it answers, or a refusal; unset: a bare 500. `mediaLimit`: an answer body over it is a bare 500 (Cloud Run's
   *  32 MiB); `mediaRanges` false: a wrapper that ignores `Range` and answers the whole file; `mediaShift`: a 206 that
   *  starts this many bytes later than asked. */
  media: new Map<string, Buffer | Fail>(), mediaLimit: 32 * 1024 * 1024, mediaRanges: true, mediaShift: 0,
};
const reply = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
/** The fake wrapper and archive host: every request lands in `W.calls` (or `W.stray` for any other host, then fails). */
export const fakeFetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  const method = (init.method ?? "GET").toUpperCase();
  if (url.startsWith(FILES)) {
    W.downloads.push(url);
    const bytes = W.files.get(url);
    return bytes ? new Response(new Uint8Array(bytes)) : new Response("gone", { status: 404, statusText: "Not Found" });
  }
  if (!url.startsWith(`${BASE}/`)) { W.stray.push(url); throw new Error(`stray request ${url}`); }
  W.keys.add(new Headers(init.headers).get("X-API-Key") ?? "");
  const u = new URL(url);
  const m = /^\/v1\/notebooks(?:\/([^/]+)(\/.*)?)?$/.exec(u.pathname);
  const nbId = m?.[1] ? decodeURIComponent(m[1]) : undefined, rest = m?.[2] ?? "";
  const call: Call = { method, path: u.pathname + u.search, nb: nbId, json: typeof init.body === "string" ? JSON.parse(init.body) : undefined };
  W.calls.push(call);
  if (method === "GET" && m && !nbId) {
    if (W.list) return reply({ detail: "list broke" }, W.list);
    const pad = Array.from({ length: W.pad }, (_, i) => ({ id: `pad-${i}`, title: `Statistik ${i}`, created_at: "2026-01-01T00:00:00+00:00", sources_count: 1, is_owner: true }));
    return reply({ ok: true, items: [...[...W.nbs].map(([id, nb]) => ({ id, title: nb.title, created_at: nb.created_at ?? W.now.toISOString(),
      sources_count: nb.sources.length, is_owner: !nb.shared })), ...pad] });
  }
  if (method === "POST" && m && !nbId) {
    if (W.create) return W.create.bare ? new Response(W.create.detail, { status: W.create.status }) : reply({ detail: W.create.detail }, W.create.status);
    const id = `nb-${++W.seq}`;
    W.nbs.set(id, { title: call.json?.title ?? "", sources: [], videos: [] });
    return reply({ ok: true, notebook: { id, title: call.json?.title } });
  }
  const nb = nbId ? W.nbs.get(nbId) : undefined;
  if (!nb) return reply({ detail: `no notebook ${nbId}` }, 404);
  if (method === "DELETE" && !rest) { W.nbs.delete(nbId as string); return reply({ ok: true, deleted: true }); }
  if (method === "GET" && rest === "/sources") {
    const hook = W.onSources;
    W.onSources = null;
    await hook?.(nbId as string);
    if (W.sourcesFail.has(nbId as string)) return reply({ detail: "sources broke" }, 502);
    return reply({ ok: true, items: nb.sources.map((s) => ({ id: s.id, title: "x", status: s.status })) });
  }
  if (method === "POST" && rest === "/sources/file") {
    const file = (init.body as FormData).get("upload") as File;
    call.file = { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) };
    const src = { id: `src-${++W.seq}`, status: 2 };
    if (W.upload) { if (W.upload.lands) nb.sources.push(src); return reply({ detail: W.upload.detail }, W.upload.status); }
    nb.sources.push(src);
    return reply({ ok: true, source: { id: src.id, status: 1 } });
  }
  if (method === "POST" && rest === "/artifacts/generate") {
    const g = W.generate;
    if (typeof g === "object") {
      if (g.lands) nb.videos.push({ id: `task-${++W.seq}`, created_at: new Date(W.now.getTime() + 1000).toISOString(), status: 1 });
      if (g.once) W.generate = "ok";
      W.lag += g.slow ?? 0;
      return reply({ detail: g.detail }, g.status);
    }
    const id = `task-${++W.seq}`;
    const type = call.json?.type === "audio" ? { type: "audio" } : {};
    if (g !== "timeout") nb.videos.push({ id, created_at: new Date(W.now.getTime() + 1000).toISOString(), status: 1, ...type });
    if (g !== "ok") throw new DOMException("The operation was aborted.", "AbortError");
    return reply({ ok: true, type: call.json?.type ?? "video", status: { task_id: id, status: "in_progress" } });
  }
  // notebooklm-py's ArtifactTypeCode: an Audio Overview is 1, a Video Overview 3
  if (method === "GET" && rest === "/artifacts") return reply({ ok: true, items: nb.videos.map(({ type, ...v }) => ({ ...v, _artifact_type: type === "audio" ? 1 : 3 })) });
  const task = /^\/artifacts\/tasks\/([^/]+)$/.exec(rest)?.[1];
  if (method === "GET" && task) {
    const p = W.polls.get(task) ?? { status: "in_progress" };
    return typeof p === "number" ? reply({ detail: "poll broke" }, p) : reply({ ok: true, status: { task_id: task, ...p } });
  }
  if (method === "GET" && rest === "/artifacts/download") {
    const artifact = u.searchParams.get("artifact_id") ?? nb.videos.find((v) => v.status === 3)?.id ?? "";
    const file = W.media.get(artifact);
    if (!file) return new Response("Internal Server Error", { status: 500 });
    if (!Buffer.isBuffer(file)) return file.bare ? new Response(file.detail, { status: file.status }) : reply({ detail: file.detail }, file.status);
    const range = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init.headers).get("Range") ?? "");
    call.range = range ? `${range[1]}-${range[2]}` : undefined;
    const start = range && W.mediaRanges ? Number(range[1]) + W.mediaShift : 0;
    const end = range && W.mediaRanges ? Math.min(Number(range[2]), file.length - 1) : file.length - 1;
    const body = file.subarray(start, end + 1);
    if (body.length > W.mediaLimit) return new Response("Internal Server Error", { status: 500 });
    const head = { "Content-Type": "video/mp4", "Content-Length": String(body.length) };
    return range && W.mediaRanges
      ? new Response(new Uint8Array(body), { status: 206, headers: { ...head, "Content-Range": `bytes ${start}-${end}/${file.length}` } })
      : new Response(new Uint8Array(body), { headers: head });
  }
  return reply({ detail: `unexpected ${method} ${u.pathname}` }, 500);
}) as typeof fetch;

/** The world's helpers on one database. */
export function nlmWorld(db: PrismaClient) {
  let seq = 0;
  const account = async (language = "german", o: Record<string, unknown> = {}) => {
    const id = (await db.user.create({ data: { email: `nlm2-${++seq}@example.test` } })).id;
    await db.appConfig.create({ data: { userId: id, language, notebookLmOverride: true, conceptsOverride: true, conceptEngine: "team", notebookLmUrl: BASE, notebookLmKey: KEY, ...o } });
    return id;
  };
  const lecture = async (userId: string, title: string, files: { name: string; missing?: true }[] = [{ name: "Lagemasse" }]) => {
    const uploadId = `up-${++seq}`;
    const L = await db.conceptLecture.create({ data: { userId, uploadId, title, subjectMain: SUBJ, moduleCode: "M24" } });
    const urls = files.map((_, i) => `${FILES}${uploadId}/${i}.pdf`);
    for (const [i, f] of files.entries()) {
      if (!f.missing) W.files.set(urls[i], Buffer.from(`%PDF-1.4\n% Statistik ${uploadId}-${i}\n`));
      await db.conceptSource.create({ data: { userId, uploadId, ordinal: i, name: f.name, mimeType: "application/pdf", format: "pdf", pageCount: 12, semester: 1, subjectMain: SUBJ, archiveUrl: urls[i], sha256: `sha-${uploadId}-${i}` } });
    }
    return { ...L, urls };
  };
  const concept = (userId: string, lectureId: string, handle: string, name: string, o: { pageFrom?: number; pageTo?: number; card?: string; kern?: boolean } = {}) =>
    db.concept.create({ data: { userId, lectureId, semester: 1, subjectMain: SUBJ, handle, name, rank: "A", tier: "T1", kern: o.kern ?? false, card: o.card ?? "{}", pageFrom: o.pageFrom ?? null, pageTo: o.pageTo ?? null } });
  // His press by default (`manual`): the sweep's mechanics run alike for every row; the automatic rows' own rules (the
  // switch, Kern only) are tests/test-concept-nlm-8.ts's, which passes `manual: false`.
  const row = (userId: string, lectureId: string, kind: string, conceptId: string, title: string, data: Record<string, unknown> = {}) =>
    db.conceptNotebook.create({ data: { userId, lectureId, kind, conceptId, title, manual: true, ...data } });
  const get = (id: string) => db.conceptNotebook.findUniqueOrThrow({ where: { id } });
  const calls = (method: string, re: RegExp, nb?: string | null) => W.calls.filter((c) => c.method === method && re.test(c.path) && (nb === undefined || c.nb === nb));
  const CREATE = /^\/v1\/notebooks$/, UPLOAD = /\/sources\/file$/, GENERATE = /\/artifacts\/generate$/, LIST = /\/artifacts$/;
  const fakeNb = (id: string, sources = 0, videos: Nb["videos"] = []) =>
    W.nbs.set(id, { title: id, sources: Array.from({ length: sources }, (_, i) => ({ id: `${id}-s${i}`, status: 2 })), videos });
  const at = (d: Date, en = false) => d.toLocaleTimeString(en ? "en-GB" : "de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
  const near = (d: Date | null, ms: number, slack = 2 * MIN) => !!d && d.getTime() >= ms && d.getTime() <= ms + slack;
  return { account, lecture, concept, row, get, calls, CREATE, UPLOAD, GENERATE, LIST, fakeNb, at, near };
}
