// @suite conceptnlm
// Konzept × NotebookLM, every video in the card (owner, 2026-11-28 evening): ranges under 32 MiB, his press first, the retry reset, capped answers
/*
 * npm run test:conceptnlm — a throwaway SQLite (tests/module-db-harness.ts), the fake wrapper of
 * tests/concept-nlm-harness.ts (its download route answers `Range` with a 206 and refuses any body over 32 MiB, as Cloud Run
 * did for every failed download on 2026-11-28), storage in a temp folder (the dev-only LOCAL_BLOB_DIR opt-in), no dotenv,
 * no Turso, no bucket, no model call; statistics only. `src/lib/quiz/concept-nlm-fetch.ts` asks for a video in ranges of
 * VIDEO_FETCH.rangeBytes and stores it whole or not at all; `concept-notebook-auto.ts › askVideoFile` (his „Video ansehen“
 * on a file not in the app yet) puts it first, any tier, its failed tries forgotten; the read's `fetch` state and fast
 * poll; a video without a task id is downloaded as its notebook's first completed one; the migration's reset;
 * `concept-video-file.ts › videoResponse` answers at most MAX_SPAN bytes a range.
 */
import fs from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { check, failures, withDb } from "./module-db-harness";
import { H, MIN, W, fakeFetch, js, nlmWorld } from "./concept-nlm-harness";

globalThis.fetch = fakeFetch;

const MiB = 1024 * 1024;
/** A file that opens like an MP4 (a 24-byte `ftyp` box), padded with statistics text to `size` bytes. */
function mp4(size: number, text = "Median Mittelwert Varianz "): Buffer {
  const head = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(12)]);
  const fill = Buffer.alloc(Math.max(0, size - head.length), text);
  for (let i = 0; i < fill.length; i += 4093) fill[i] = i % 251; // not one repeating block: a misplaced range shows
  return Buffer.concat([head, fill]);
}

async function run(db: PrismaClient, dir: string) {
  for (const k of ["NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY"]) delete process.env[k];
  const blobs = path.join(dir, "blobs");
  process.env.GCS_BUCKET_NAME = "conceptnlm-suite-no-bucket";
  process.env.ALLOW_LOCAL_FILE_URLS = "1";
  process.env.LOCAL_BLOB_DIR = blobs;
  const S = await import("../src/lib/concepts/concept-notebook-store");
  const Auto = await import("../src/lib/concepts/concept-notebook-auto");
  const { sweepConceptNotebooks } = await import("../src/lib/quiz/concept-nlm-sweep");
  const { videoPathOf } = await import("../src/lib/quiz/concept-nlm-fetch");
  const { videoResponse, MAX_SPAN } = await import("../src/lib/concepts/concept-video-file");
  const { NOTEBOOK_POLL_FAST_MS, NOTEBOOK_POLL_MS } = await import("../src/lib/concepts/concept-notebook-contract");
  const { account, lecture, concept, row, get, calls, fakeNb } = nlmWorld(db);
  const T0 = new Date(), t = (ms: number) => new Date(T0.getTime() + ms);
  const sweep = (userId: string, when: Date) => { W.now = when; W.calls = []; W.downloads = []; return sweepConceptNotebooks(userId, when); };
  const DOWNLOAD = /\/artifacts\/download\?/;
  const fileOf = (userId: string, rowId: string) => path.join(blobs, videoPathOf(userId, rowId));
  const stored = (userId: string, rowId: string) => (fs.existsSync(fileOf(userId, rowId)) ? fs.readFileSync(fileOf(userId, rowId)) : null);
  let n = 0;
  const video = async (userId: string, lectureId: string, conceptId: string, title: string, o: Record<string, unknown> = {}) => {
    const k = ++n, nb = `nbr-${k}`;
    fakeNb(nb, 1, [{ id: `task-r${k}`, created_at: t(-H).toISOString(), status: 3 }]);
    return row(userId, lectureId, "video", conceptId, title, {
      manual: false, status: "ready", step: "uploaded", notebookId: nb, notebookUrl: `https://notebooklm.google.com/notebook/${nb}`, taskId: `task-r${k}`,
      startedAt: t(-H), completedAt: t(-k * MIN), ...o,
    });
  };

  console.log("§1 a video over 32 MiB comes in ranges below it and is stored whole");
  check("the range stays below Cloud Run's 32 MiB response limit", Auto.VIDEO_FETCH.rangeBytes === 30 * MiB && Auto.VIDEO_FETCH.rangeBytes < 32 * MiB);
  const A = await account();
  const LA = await lecture(A, "Lagemaße");
  const big = await video(A, LA.id, (await concept(A, LA.id, "K1", "Median", { kern: true })).id, "Median — Lagemaße");
  const bigBytes = mp4(33 * MiB + 123);
  W.media.set(big.taskId as string, bigBytes);
  const whole = await fetch(`https://nlm.example.test/v1/notebooks/${big.notebookId}/artifacts/download?type=video&artifact_id=${big.taskId}`);
  check("the fake wrapper refuses it whole, as Cloud Run did (a bare 500)", whole.status === 500 && (await whole.text()) === "Internal Server Error");
  await sweep(A, T0);
  const got = calls("GET", DOWNLOAD), b1 = await get(big.id);
  check("two ranges, 0–30 MiB and the rest, then stored byte for byte; the row's size is the file's",
    js(got.map((c) => c.range)) === js([`0-${30 * MiB - 1}`, `${30 * MiB}-${60 * MiB - 1}`]) && !!stored(A, big.id)?.equals(bigBytes)
    && b1.videoBytes === bigBytes.length && b1.fetchTries === 0 && b1.leaseUntil === null, { ranges: got.map((c) => c.range), bytes: b1.videoBytes });
  const head = await videoResponse(b1.videoFile as string, "bytes=0-");
  const body = Buffer.from(await head.arrayBuffer());
  const mid = await videoResponse(b1.videoFile as string, `bytes=${31 * MiB}-${31 * MiB + 9}`);
  check("served: a range answer holds at most MAX_SPAN (8 MiB) bytes, the player asks for the rest; a small range exactly",
    MAX_SPAN === 8 * MiB && head.status === 206 && head.headers.get("Content-Range") === `bytes 0-${MAX_SPAN - 1}/${bigBytes.length}`
    && head.headers.get("Content-Length") === String(MAX_SPAN) && body.equals(bigBytes.subarray(0, MAX_SPAN))
    && mid.status === 206 && Buffer.from(await mid.arrayBuffer()).equals(bigBytes.subarray(31 * MiB, 31 * MiB + 10)), head.headers.get("Content-Range"));

  console.log("§2 a wrapper that ignores ranges, or answers the wrong one");
  const small = await video(A, LA.id, (await concept(A, LA.id, "K2", "Modus", { kern: true })).id, "Modus — Lagemaße");
  const smallBytes = mp4(4096, "Modus ");
  W.media.set(small.taskId as string, smallBytes);
  W.mediaRanges = false;
  await sweep(A, t(MIN));
  check("its 200 (the whole file) is stored from one request", calls("GET", DOWNLOAD).length === 1 && !!stored(A, small.id)?.equals(smallBytes));
  const huge = await video(A, LA.id, (await concept(A, LA.id, "K3", "Varianz", { kern: true })).id, "Varianz — Lagemaße");
  W.media.set(huge.taskId as string, mp4(33 * MiB));
  await sweep(A, t(2 * MIN));
  const h1 = await get(huge.id);
  check("…but over 32 MiB that is Cloud Run's 500: a counted failure, nothing stored, the player told", h1.fetchTries === 1 && h1.videoFile === null && !stored(A, huge.id)
    && (await S.readNotebooks(A, t(2 * MIN))).videos[h1.conceptId]?.fetch === "failed", h1);
  W.mediaRanges = true;
  W.mediaShift = 7;
  await db.conceptNotebook.update({ where: { id: huge.id }, data: { fetchAfter: null } });
  await sweep(A, t(3 * MIN));
  const h2 = await get(huge.id);
  check("a range that starts elsewhere than asked: nothing half is stored, a second failure", h2.fetchTries === 2 && h2.videoFile === null && !stored(A, huge.id), h2);
  W.mediaShift = 0;

  console.log("§3 his press „Video ansehen“: first in line, any tier, the fast poll, quiet failures");
  const B = await account();
  const LB = await lecture(B, "Streuung");
  const kern = await video(B, LB.id, (await concept(B, LB.id, "K1", "Spannweite", { kern: true })).id, "Spannweite — Streuung");
  const plain = await video(B, LB.id, (await concept(B, LB.id, "K2", "Quartil")).id, "Quartil — Streuung"); // an upload's video of no Kern
  const old = await video(B, LB.id, (await concept(B, LB.id, "K3", "Boxplot")).id, "Boxplot — Streuung", { fetchTries: 5, fetchAfter: t(-H) });
  const making = await video(B, LB.id, (await concept(B, LB.id, "K4", "Ausreißer")).id, "Ausreißer — Streuung", { status: "rendering" });
  const port = await row(B, LB.id, "lecture", "", "Streuung");
  const before = [await Auto.fetchDue(B, T0), (await S.readNotebooks(B, T0)).videos[plain.conceptId]?.fetch ?? null];
  const answers = [await Auto.askVideoFile(B, plain.id, T0), await Auto.askVideoFile(B, old.id, t(1000)), await Auto.askVideoFile(B, making.id),
    await Auto.askVideoFile(B, port.id), await Auto.askVideoFile(B, "nope"), await Auto.askVideoFile(A, plain.id)];
  const view = await S.readNotebooks(B, t(2000));
  check("before: only the Kern's is due; the press: his two (one of no Kern, one given up after five tries) „asked“; a video still rendering, a lecture notebook, an unknown id, another account's: not_found",
    js(before) === js([[kern.id], null]) && js(answers) === js(["asked", "asked", "not_found", "not_found", "not_found", "not_found"]), { before, answers });
  check("…the read says „asked“ on both and polls fast; due: the presses first (the earliest first), then the Kern's",
    view.videos[plain.conceptId]?.fetch === "asked" && view.videos[old.conceptId]?.fetch === "asked" && view.pollMs === NOTEBOOK_POLL_FAST_MS
    && js(await Auto.fetchDue(B, t(2000))) === js([plain.id, old.id, kern.id]) && (await get(old.id)).fetchTries === 0, { poll: view.pollMs });
  W.media.set(plain.taskId as string, mp4(2048, "Quartil "));
  W.media.set(old.taskId as string, { status: 401, detail: "Authentication expired or invalid" });
  await sweep(B, t(MIN));
  const [p1, o1] = [await get(plain.id), await get(old.id)];
  const v1 = await S.readNotebooks(B, t(MIN + 1000));
  check("the next sweep fetches his first press: stored, „asked“ cleared, the view plays it",
    !!p1.videoFile && p1.fetchAsked === null && v1.videos[plain.conceptId]?.watch === true && v1.videos[plain.conceptId]?.fetch === undefined
    && js(calls("GET", DOWNLOAD).map((c) => c.nb)) === js([plain.notebookId]), p1);
  check("…the stored one pressed again: „stored“, nothing changes", (await Auto.askVideoFile(B, plain.id)) === "stored" && (await get(plain.id)).fetchAsked === null);
  await sweep(B, t(2 * MIN));
  const o2 = await get(old.id);
  const v2 = await S.readNotebooks(B, t(2 * MIN + 1000));
  check("a press whose fetch hits a sign-in failure: no longer waited for („asked“ cleared), the player says it failed, nothing counted",
    o1.fetchAsked !== null && o2.fetchAsked === null && o2.fetchTries === 0 && !!o2.fetchAfter && v2.videos[old.conceptId]?.fetch === "failed" && o2.videoFile === null, o2);
  W.media.set(old.taskId as string, mp4(2048, "Boxplot "));
  await Auto.askVideoFile(B, old.id, t(3 * MIN));
  await sweep(B, t(3 * MIN));
  check("„Nochmal versuchen“ asks again at once (the hour's wait forgotten): stored", !!(await get(old.id)).videoFile);

  const untasked = await video(B, LB.id, (await concept(B, LB.id, "K5", "Schiefe")).id, "Schiefe — Streuung", { taskId: null });
  const nbFirst = W.nbs.get(untasked.notebookId as string)?.videos[0].id as string;
  W.media.set(nbFirst, mp4(1024, "Schiefe "));
  await Auto.askVideoFile(B, untasked.id, t(4 * MIN));
  await sweep(B, t(4 * MIN));
  const u1 = await get(untasked.id);
  check("a video without a task id: downloaded as its notebook's first completed one (no artifact_id sent)",
    !!u1.videoFile && calls("GET", DOWNLOAD).some((c) => c.nb === untasked.notebookId && !c.path.includes("artifact_id")), calls("GET", DOWNLOAD).map((c) => c.path));
  W.media.set(kern.taskId as string, mp4(2048, "Spannweite "));
  await sweep(B, t(5 * MIN));
  await sweep(B, t(6 * MIN));
  await db.conceptNotebook.updateMany({ where: { id: { in: [making.id, port.id] } }, data: { status: "ready" } }); // a render and a port keep their own poll
  const done = await S.readNotebooks(B, t(6 * MIN + 1000));
  check("the Kern's follows by itself; then nothing is on its way and the poll stops",
    !!(await get(kern.id)).videoFile && done.pollMs === null && !Object.values(done.videos).some((v) => v.fetch), { poll: done.pollMs });

  console.log("§4 the migration's reset: every unfetched video's tries forgotten, nothing else touched");
  const R = await account();
  const LR = await lecture(R, "Regression");
  const failedRow = await video(R, LR.id, (await concept(R, LR.id, "K1", "Residuum", { kern: true })).id, "Residuum — Regression", { fetchTries: 2, fetchAfter: t(H) });
  const finalRow = await video(R, LR.id, (await concept(R, LR.id, "K2", "Hebelwert", { kern: true })).id, "Hebelwert — Regression", { fetchTries: 5, fetchAfter: t(-H) });
  const okRow = await video(R, LR.id, (await concept(R, LR.id, "K3", "Bestimmtheitsmaß", { kern: true })).id, "Bestimmtheitsmaß — Regression",
    { videoFile: "file:///x.mp4", videoBytes: 9, fetchTries: 1 });
  const lectureRow = await row(R, LR.id, "lecture", "", "Regression", { fetchTries: 3, status: "ready" });
  const reset = fs.readFileSync("prisma/migrations/20261128230000_concept_notebook_fetch_asked/migration.sql", "utf8").split("\n")
    .filter((l) => l.startsWith("UPDATE")).join("\n");
  await db.$executeRawUnsafe(reset.replace(/;$/, ""));
  const after = await Promise.all([failedRow, finalRow, okRow, lectureRow].map((r) => get(r.id)));
  check("the two failed downloads start over (tries 0, no wait); a stored video and a lecture notebook keep theirs",
    js(after.map((r) => [r.fetchTries, r.fetchAfter])) === js([[0, null], [0, null], [1, null], [3, null]])
    && js(await Auto.fetchDue(R, T0)) === js([failedRow.id, finalRow.id]), after.map((r) => [r.fetchTries, r.fetchAfter]));
  check("the slow poll still covers an automatic fetch", (await S.readNotebooks(R, T0)).pollMs === NOTEBOOK_POLL_MS);
}

withDb("conceptnlm", run).then(() => {
  if (failures()) {
    console.error(`\n${failures()} conceptnlm range/press check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm range/press checks passed.");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
