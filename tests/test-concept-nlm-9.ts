// @suite conceptnlm
// Konzept × NotebookLM, the stored videos (owner, 2026-11-28): which files are fetched, the download into storage, its failures, the read, the serving, the views
/*
 * npm run test:conceptnlm — a throwaway SQLite (tests/module-db-harness.ts), the fake wrapper of
 * tests/concept-nlm-harness.ts (its download route), storage in a temp folder (the dev-only LOCAL_BLOB_DIR opt-in), no
 * dotenv, no Turso, no bucket, no model call; statistics only. A finished video's MP4 is brought from NotebookLM into the
 * app's storage with the wrapper's dedicated download (never a chat message): `concept-notebook-auto.ts › fetchDue` (a
 * Kern's or his own pick, one at a time), `src/lib/quiz/concept-nlm-fetch.ts › fetchVideos` inside the sweep (the file
 * piped to a path fixed by the row, an MP4 or nothing, a failure counted and backed off, a sign-in failure a wait and the
 * kickoffs' stop), the read's `watch` and poll, `concept-video-file.ts › videoResponse` (the app's own byte-range answers),
 * the chip's „Video ansehen“ and the player, the migration's four columns. Ranges, his press and the reset: -10.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { PrismaClient } from "@prisma/client";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { check, failures, withDb } from "./module-db-harness";
import { H, MIN, W, fakeFetch, js, nlmWorld } from "./concept-nlm-harness";
import type { ConceptNotebookView } from "../src/lib/concepts/concept-notebook-contract";

globalThis.fetch = fakeFetch;

/** A file that opens like an MP4 (a 24-byte `ftyp` box), then statistics text. */
const mp4 = (text: string) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(12), Buffer.from(text)]);

async function run(db: PrismaClient, dir: string) {
  for (const k of ["NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY"]) delete process.env[k];
  const BUCKET = "conceptnlm-suite-no-bucket", blobs = path.join(dir, "blobs");
  process.env.GCS_BUCKET_NAME = BUCKET;
  process.env.ALLOW_LOCAL_FILE_URLS = "1";
  process.env.LOCAL_BLOB_DIR = blobs;
  const S = await import("../src/lib/concepts/concept-notebook-store");
  const Auto = await import("../src/lib/concepts/concept-notebook-auto");
  const { sweepConceptNotebooks } = await import("../src/lib/quiz/concept-nlm-sweep");
  const { videoPathOf } = await import("../src/lib/quiz/concept-nlm-fetch");
  const { rangeOf, videoResponse } = await import("../src/lib/concepts/concept-video-file");
  const { TEXT, say } = await import("../src/lib/quiz/concept-nlm-text");
  const { account, lecture, concept, row, get, calls, CREATE, fakeNb, near } = nlmWorld(db);
  const T0 = new Date(), t = (ms: number) => new Date(T0.getTime() + ms);
  const sweep = (userId: string, when: Date) => { W.now = when; W.calls = []; W.downloads = []; return sweepConceptNotebooks(userId, when); };
  const DOWNLOAD = /\/artifacts\/download\?/;
  let n = 0;
  /** A rendered video row: its notebook listed by the fake wrapper, its task the artifact id; an upload's (`manual` false) unless told. */
  const video = async (userId: string, lectureId: string, conceptId: string, title: string, o: Record<string, unknown> = {}) => {
    const k = ++n, nb = `nbv-${k}`;
    fakeNb(nb, 1, [{ id: `task-v${k}`, created_at: t(-H).toISOString(), status: 3 }]);
    return row(userId, lectureId, "video", conceptId, title, {
      manual: false, status: "ready", step: "uploaded", notebookId: nb, notebookUrl: `https://notebooklm.google.com/notebook/${nb}`, taskId: `task-v${k}`,
      startedAt: t(-H), completedAt: t(-k * MIN), ...o,
    });
  };
  const fileOf = (userId: string, rowId: string) => path.join(blobs, videoPathOf(userId, rowId));

  console.log("§1 which files are fetched by themselves: a Kern's or his own pick, newest first, one at a time");
  const A = await account();
  const LA = await lecture(A, "Lagemaße");
  const kMedian = await concept(A, LA.id, "K1", "Median", { kern: true });
  const cModus = await concept(A, LA.id, "K2", "Modus");
  const kGone = await concept(A, LA.id, "K3", "Spannweite", { kern: true });
  await db.concept.update({ where: { id: kGone.id }, data: { mergedIntoId: kMedian.id } });
  const kQuartil = await concept(A, LA.id, "K4", "Quartil", { kern: true });
  const cVarianz = await concept(A, LA.id, "K5", "Varianz");
  const kern = await video(A, LA.id, kMedian.id, "Median — Lagemaße");                               // -1 min
  const plain = await video(A, LA.id, cModus.id, "Modus — Lagemaße");                                // an upload's video of no Kern
  const merged = await video(A, LA.id, kGone.id, "Spannweite — Lagemaße");                           // its Kern merged away
  const untasked = await video(A, LA.id, kQuartil.id, "Quartil — Lagemaße", { taskId: null, notebookId: null, notebookUrl: null }); // ready in no notebook: nothing to ask
  const picked = await video(A, LA.id, cVarianz.id, "Varianz — Lagemaße", { manual: true, completedAt: t(-10_000) }); // his pick, the newest
  const other = await account();
  const LO = await lecture(other, "Streuung");
  const foreign = await video(other, LO.id, (await concept(other, LO.id, "K1", "Standardabweichung", { kern: true })).id, "Standardabweichung — Streuung");
  const due0 = await Auto.fetchDue(A, T0);
  check("his pick and the Kern's, newest finished first; never an upload's video of no Kern, a merged-away Kern's, one in no notebook, another account's",
    js(due0) === js([picked.id, kern.id]) && ![plain.id, merged.id, untasked.id, foreign.id].some((id) => due0.includes(id)), due0);
  await db.conceptNotebook.update({ where: { id: kern.id }, data: { fetchTries: Auto.VIDEO_FETCH.maxTries } });
  const spent = await Auto.fetchDue(A, T0);
  await db.conceptNotebook.update({ where: { id: kern.id }, data: { fetchTries: 1, fetchAfter: t(5 * MIN) } });
  const waiting = [await Auto.fetchDue(A, T0), await Auto.fetchDue(A, t(6 * MIN))];
  await db.conceptNotebook.update({ where: { id: kern.id }, data: { fetchTries: 0, fetchAfter: null } });
  check("a fifth failure is final; a next try ahead holds the row back until it is due",
    js(spent) === js([picked.id]) && js(waiting) === js([[picked.id], [picked.id, kern.id]]), { spent, waiting });
  await db.conceptNotebook.update({ where: { id: picked.id }, data: { leaseUntil: t(10 * MIN) } });
  const inFlight = [await Auto.fetchDue(A, T0), await Auto.fetchPending(A, T0), await S.claimFetches(A, T0, 5), await S.needsSweep(A, T0)];
  await db.conceptNotebook.update({ where: { id: picked.id }, data: { leaseUntil: null } });
  check("a download in flight (a ready row under a live lease): none claimed beside it, no sweep needed, the Bibliothek still reads",
    js(inFlight) === js([[], true, [], false]), inFlight);
  await db.appConfig.update({ where: { userId: A }, data: { notebookLmUrl: null } });
  const noService = [await S.notebookService(A), (await Auto.fetchDue(A, T0)).length, await S.needsSweep(A, T0), (await S.readNotebooks(A, T0)).pollMs];
  await db.appConfig.update({ where: { userId: A }, data: { notebookLmUrl: "https://nlm.example.test" } });
  check("no NotebookLM service (his wrapper removed, no operator's): the files stay due, but no sweep is asked for and the Bibliothek does not poll for them",
    js(noService) === js([false, 2, false, null]), noService);
  const autoOff = await db.appConfig.update({ where: { userId: A }, data: { notebookLmMode: false } });
  check("his switch off (it rules what an upload arms): the finished videos are still brought over", !autoOff.notebookLmMode && js(await Auto.fetchDue(A, T0)) === js([picked.id, kern.id]));

  console.log("§2 the sweep brings one file a run into the app's storage: the dedicated download, an MP4, a path fixed by the row");
  const bytes = { picked: mp4("Varianz: mittlere quadratische Abweichung vom Mittelwert"), kern: mp4("Median: der mittlere Wert der geordneten Reihe") };
  W.media.set(picked.taskId as string, bytes.picked);
  W.media.set(kern.taskId as string, bytes.kern);
  const before = [await S.needsSweep(A, T0), (await S.readNotebooks(A, T0)).pollMs];
  await sweep(A, T0);
  const [p1, k1] = [await get(picked.id), await get(kern.id)];
  const got = calls("GET", DOWNLOAD);
  check("one download a sweep, the newest first: `…/artifacts/download?type=video&artifact_id=<task>` of its notebook, never a chat message",
    got.length === 1 && got[0].nb === picked.notebookId && got[0].path.endsWith(`/artifacts/download?type=video&artifact_id=${picked.taskId}`)
    && !W.calls.some((c) => c.path.includes("/chat/")) && !W.stray.length, { got, stray: W.stray });
  check("…stored whole at users/<user>/concept-videos/<row>.mp4, its URL and size on the row, the row still ready, the lease released; the other untouched",
    p1.videoFile === pathToFileURL(fileOf(A, picked.id)).href && p1.videoBytes === bytes.picked.length && fs.readFileSync(fileOf(A, picked.id)).equals(bytes.picked)
    && p1.status === "ready" && p1.leaseUntil === null && p1.fetchTries === 0 && k1.videoFile === null, { p1, k1: k1.videoFile });
  await sweep(A, t(MIN));
  const k2 = await get(kern.id);
  const after = [await S.needsSweep(A, t(2 * MIN)), (await S.readNotebooks(A, t(2 * MIN))).pollMs];
  check("the next sweep brings the Kern's; then nothing is due: no sweep, no poll (it read every minute while a file was on its way)",
    k2.videoFile === pathToFileURL(fileOf(A, kern.id)).href && fs.readFileSync(fileOf(A, kern.id)).equals(bytes.kern)
    && js(before) === js([true, 60_000]) && js(after) === js([false, null]), { before, after });
  await sweep(A, t(3 * MIN));
  check("a third sweep downloads nothing (the others are not fetched by themselves)", calls("GET", DOWNLOAD).length === 0 && (await get(plain.id)).videoFile === null);
  const view = await S.readNotebooks(A, t(3 * MIN));
  check("the read: `watch` on the stored videos only; the view never carries the file's storage URL",
    view.videos[cVarianz.id]?.watch === true && view.videos[kMedian.id]?.watch === true && view.videos[cModus.id]?.watch === undefined
    && view.videos[cModus.id]?.status === "ready" && !js(view).includes("file://") && !js(view).includes("videoFile"), view.videos);

  const R = await account();
  const LR = await lecture(R, "Regression");
  const kR = await concept(R, LR.id, "K1", "Lineare Regression", { kern: true });
  const rendering = await video(R, LR.id, kR.id, "Lineare Regression — Regression", { status: "rendering", completedAt: null, startedAt: t(-10 * MIN), checkedAt: null });
  W.polls.set(rendering.taskId as string, { status: "completed", url: "https://lh3.googleusercontent.com/notebooklm/x" });
  W.media.set(rendering.taskId as string, mp4("Lineare Regression: die Gerade der kleinsten Quadrate"));
  await sweep(R, T0);
  const done = await get(rendering.id);
  check("a render the poll finds finished is fetched in the same sweep: ready and watchable at once",
    done.status === "ready" && !!done.videoFile && done.videoBytes > 24 && fs.existsSync(fileOf(R, rendering.id)), done);

  console.log("§3 a download that fails leaves the row ready on its notebook link: counted, backed off, the fifth final; a sign-in failure only waits");
  const B = await account();
  const LB = await lecture(B, "Wahrscheinlichkeit");
  const kB = await concept(B, LB.id, "K1", "Zufallsvariable", { kern: true });
  const bad = await video(B, LB.id, kB.id, "Zufallsvariable — Wahrscheinlichkeit");
  await sweep(B, T0);                                                   // nothing set: the wrapper's bare 500 (not ready, a parse or media failure)
  const f1 = await get(bad.id);
  check("a bare 500: one counted failure, the next try 30 min on, nothing stored, still ready with its link, the lease released",
    f1.fetchTries === 1 && near(f1.fetchAfter, T0.getTime() + 30 * MIN) && f1.videoFile === null && f1.status === "ready" && !!f1.notebookUrl && f1.leaseUntil === null
    && f1.error === null && !fs.existsSync(fileOf(B, bad.id)), f1);
  await sweep(B, t(10 * MIN));
  const early = calls("GET", DOWNLOAD).length;
  W.media.set(bad.taskId as string, Buffer.from("<html><body>Anmelden – Google Konten</body></html>"));
  await sweep(B, t(31 * MIN));
  const f2 = await get(bad.id);
  check("before the next try: no call; then a 200 that is no MP4 (a sign-in page): never stored, a second failure, the next try 60 min on",
    early === 0 && calls("GET", DOWNLOAD).length === 1 && f2.fetchTries === 2 && near(f2.fetchAfter, T0.getTime() + 91 * MIN) && f2.videoFile === null
    && !fs.existsSync(fileOf(B, bad.id)), { early, f2 });
  W.media.set(bad.taskId as string, Buffer.from("abc"));
  await db.conceptNotebook.update({ where: { id: bad.id }, data: { fetchTries: 4, fetchAfter: null } });
  await sweep(B, t(2 * H));
  const f5 = await get(bad.id);
  W.media.set(bad.taskId as string, mp4("Zufallsvariable: eine Abbildung des Ergebnisraums auf Zahlen"));
  await sweep(B, t(2 * 24 * H));
  check("a file cut off before its header fails too; the fifth failure is final: never asked again, the notebook link stays",
    f5.fetchTries === 5 && f5.videoFile === null && !fs.existsSync(fileOf(B, bad.id)) && calls("GET", DOWNLOAD).length === 0
    && js(await Auto.fetchDue(B, t(2 * 24 * H))) === js([]) && !(await S.needsSweep(B, t(2 * 24 * H))) && (await S.readNotebooks(B, t(2 * 24 * H))).pollMs === null, f5);

  const C = await account();
  const LC = await lecture(C, "Schätzen");
  const kC = await concept(C, LC.id, "K1", "Konfidenzintervall", { kern: true });
  const locked = await video(C, LC.id, kC.id, "Konfidenzintervall — Schätzen");
  const port = await row(C, LC.id, "lecture", "", "Schätzen");
  W.media.set(locked.taskId as string, { status: 401, detail: "Authentication expired or invalid" });
  await sweep(C, T0);
  const [a1, portRow] = [await get(locked.id), await get(port.id)];
  check("a sign-in failure: the file waits an hour without a counted failure, and the kickoffs stop for the same reason (no create, the due row deferred with the sign-in text)",
    a1.fetchTries === 0 && near(a1.fetchAfter, T0.getTime() + H) && a1.videoFile === null && a1.leaseUntil === null
    && calls("POST", CREATE).length === 0 && portRow.status === "pending" && portRow.error === say(TEXT.auth, false) && near(portRow.notBefore, T0.getTime() + H), { a1, portRow });
  W.media.set(locked.taskId as string, mp4("Konfidenzintervall: ein Bereich, der den Parameter mit gegebener Sicherheit überdeckt"));
  await sweep(C, t(H + MIN));
  check("…signed in again: the file comes with the next due sweep", !!(await get(locked.id)).videoFile && (await get(locked.id)).fetchAfter === null);

  console.log("§4 serving: his own stored video only, the app answering its byte ranges itself");
  const file = p1.videoFile as string, size = bytes.picked.length;
  const lookups = [await S.storedVideoOf(A, picked.id), await S.storedVideoOf(other, picked.id), await S.storedVideoOf(A, plain.id), await S.storedVideoOf(A, "nope"),
    await S.storedVideoOf(C, port.id)];
  check("storedVideoOf: his fetched video; null for another account, a video not fetched, an unknown id, a notebook row",
    js(lookups) === js([file, null, null, null, null]), lookups);
  const ranges = [rangeOf(null, 100), rangeOf("bytes=0-", 100), rangeOf("bytes=10-19", 100), rangeOf("bytes=90-500", 100), rangeOf("bytes=-10", 100), rangeOf("bytes=-500", 100),
    rangeOf("bytes=100-", 100), rangeOf("bytes=20-10", 100), rangeOf("items=0-5", 100), rangeOf("bytes=-", 100), rangeOf(null, 0)];
  check("rangeOf: whole without a header (or an unreadable one), a span cut at the end, a suffix, null beyond the file or backwards",
    js(ranges) === js([{ start: 0, end: 99 }, { start: 0, end: 99 }, { start: 10, end: 19 }, { start: 90, end: 99 }, { start: 90, end: 99 }, { start: 0, end: 99 },
      null, null, { start: 0, end: 99 }, { start: 0, end: 99 }, null]), ranges);
  const whole = await videoResponse(file, null);
  const part = await videoResponse(file, "bytes=4-11");
  const tail = await videoResponse(file, "bytes=-4");
  const beyond = await videoResponse(file, `bytes=${size}-`);
  const body = async (r: Response) => Buffer.from(await r.arrayBuffer());
  const [wholeB, partB, tailB] = [await body(whole), await body(part), await body(tail)];
  check("the whole file (200, video/mp4, streamed without a length, ranges accepted); a range (206, Content-Range); a suffix; beyond the end 416; never cached",
    whole.status === 200 && whole.headers.get("Content-Type") === "video/mp4" && whole.headers.get("Content-Length") === null && whole.headers.get("Accept-Ranges") === "bytes"
    && wholeB.equals(bytes.picked) && part.status === 206 && part.headers.get("Content-Range") === `bytes 4-11/${size}` && partB.toString() === "ftypisom"
    && tail.status === 206 && tailB.equals(bytes.picked.subarray(size - 4)) && beyond.status === 416 && beyond.headers.get("Content-Range") === `bytes */${size}`
    && [whole, part, tail, beyond].every((r) => r.headers.get("Cache-Control") === "private, no-store"),
    { whole: whole.status, part: [part.status, part.headers.get("Content-Range"), partB.toString()], beyond: beyond.status });
  delete process.env.ALLOW_LOCAL_FILE_URLS;
  const closed = await videoResponse(file, null);
  check("without the dev opt-in (every deployment) a local URL is never read: 404", closed.status === 404 && !(await closed.text()).includes(dir));
  W.calls = []; W.stray = [];
  const outside = await videoResponse("https://files.example.test/elsewhere.mp4", null);
  check("a URL that is neither in the bucket nor a permitted local file: 404, nothing fetched", outside.status === 404 && !W.calls.length && !W.stray.length);

  console.log("§4b a deleted lecture takes its stored videos along (its notebooks stay in NotebookLM)");
  const { deleteLecture } = await import("../src/lib/concepts/concept-store");
  const removed: string[] = [];
  const foreignDelete = await deleteLecture(other, LC.id, T0, { removeFile: async (url) => void removed.push(url) });
  const lockedFile = (await get(locked.id)).videoFile as string;
  const wrapperBefore = W.calls.length;
  const deleted = await deleteLecture(C, LC.id, T0, { removeFile: async (url) => { removed.push(url); if (url === lockedFile) throw new Error("storage is down"); } });
  check("another account's delete touches nothing; his own: the lecture and its rows are gone, each stored file asked to be removed, a storage failure never the delete's, no wrapper call",
    foreignDelete === null && !!deleted && js(removed.filter((u) => u === lockedFile)) === js([lockedFile]) && !removed.includes(file)
    && (await db.conceptNotebook.count({ where: { lectureId: LC.id } })) === 0 && W.calls.length === wrapperBefore, { foreignDelete, deleted, removed });

  console.log("§5 the views: „Video ansehen“ on every ready video, never a link out; the player under the card's header");
  const P = await import("../src/components/concepts/ConceptNotebookParts");
  const { ConceptVideoPlayer } = await import("../src/components/concepts/ConceptVideoPlayer");
  const { videoSrcOf } = await import("../src/lib/concepts/concept-notebook-contract");
  const T = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const url = "https://notebooklm.google.com/notebook/nb-1";
  const V = (o: Partial<ConceptNotebookView> = {}): ConceptNotebookView => ({ id: "N 1", kind: "video", lectureId: "L1", conceptId: "C1", title: "Median — Lagemaße", status: "ready",
    url, error: null, deferredUntil: null, sourceCount: 1, updatedAt: "", watch: true, ...o });
  const pressed: string[] = [];
  const chip = (v: ConceptNotebookView, o: object = {}) => renderToStaticMarkup(h(P.ConceptVideoChip, { video: v, language: "german", onWatch: (id: string) => void pressed.push(id), ...o }));
  const [shut, open, en, link, noHost, making] = [chip(V()), chip(V(), { watching: true }), chip(V(), { language: "english" }), chip(V({ watch: undefined })),
    chip(V(), { onWatch: undefined }), chip(V({ status: "rendering" }))];
  check("a player given: a button „Video ansehen“ (EN „Watch video“) naming the player it opens, aria-expanded with it, the chip's one key",
    T(shut) === "Video ansehen Das Erklärvideo hier ansehen" && T(open) === "Video ansehen Video schließen" && T(en) === "Watch video Watch the explainer video here"
    && /<button type="button" data-tap="video:C1" aria-expanded="false" aria-controls="video-panel:C1"/.test(shut) && open.includes('aria-expanded="true"') && !shut.includes("<a "),
    { shut, open, en });
  check("its file not in the app yet: the same button, never the notebook link (owner 2026-11-28); without a player only, the link; a video still rendering: a quiet pill, no link",
    T(link) === "Video ansehen Das Erklärvideo hier ansehen" && !link.includes("<a ") && T(noHost) === "Video Das Erklärvideo in NotebookLM öffnen" && noHost.includes(`<a href="${url}"`)
    && T(making) === "Video entsteht…" && !making.includes("<a ") && !making.includes("Video ansehen")
    && [link, noHost, making].every((x) => (x.match(/data-tap="video:C1"/g) ?? []).length === 1), { link, noHost, making });
  (P.ConceptVideoChip({ video: V(), language: "german", onWatch: (id: string) => void pressed.push(id) }) as unknown as { props: { children: { props: { onClick: () => void } } } }).props.children.props.onClick();
  check("its press toggles that concept's player", js(pressed) === js(["C1"]), pressed);
  const fetched: string[] = [];
  const player = (v: ConceptNotebookView, language = "german", o: object = {}) =>
    renderToStaticMarkup(h(ConceptVideoPlayer, { video: v, language, takePlay: () => false, onFetch: (id: string) => void fetched.push(id), ...o }));
  const [pl, plEn, bare] = [player(V()), player(V(), "english"), player(V({ url: null }))];
  check("the player: the panel the chip names, a `<video>` with the native controls playing inline from the row's route (its id encoded), 16:9; its notebook one tap away",
    pl.startsWith('<div id="video-panel:C1"') && pl.includes(`src="${videoSrcOf("N 1")}"`) && videoSrcOf("N 1") === "/api/concepts/notebooks/video?id=N%201"
    && /<video[^>]* controls=""/.test(pl) && /<video[^>]* controlsList="nodownload"/.test(pl) && /<video[^>]* playsInline=""/i.test(pl) && pl.includes('preload="metadata"') && pl.includes("aspect-video")
    && pl.includes('aria-label="Median — Lagemaße"') && !/<video[^>]* autoplay/i.test(pl)
    && T(pl) === "In NotebookLM öffnen" && T(plEn) === "Open in NotebookLM" && pl.includes(`<a href="${url}" target="_blank" rel="noopener"`)
    && T(bare) === "" && !pl.includes('role="alert"'), { pl, plEn, bare });
  const [notYet, pressing, asked, failedPl, retrying, failedEn] = [player(V({ watch: undefined })), player(V({ watch: undefined }), "german", { fetchBusy: true }),
    player(V({ watch: undefined, fetch: "asked" })), player(V({ watch: undefined, fetch: "failed" })), player(V({ watch: undefined, fetch: "failed" }), "german", { fetchBusy: true }),
    player(V({ watch: undefined, fetch: "failed" }), "english")];
  check("its file not in the app yet: „wird aus NotebookLM geholt…“ in the 16:9 frame while on its way (asked, or the press out), after a failed try „Nochmal versuchen“ (EN too), never a spinner nothing waits for („Video holen“), no `<video>` until it is stored",
    [pressing, asked, retrying].every((x) => T(x) === "Video wird aus NotebookLM geholt… In NotebookLM öffnen" && x.includes('role="status"') && x.includes("aspect-video") && !x.includes("<video"))
    && T(failedPl) === "Das Video konnte nicht geholt werden. Nochmal versuchen In NotebookLM öffnen" && !failedPl.includes("<video")
    && T(failedEn) === "The video could not be fetched. Try again Open in NotebookLM"
    && T(notYet) === "Das Video ist noch nicht in der App. Video holen In NotebookLM öffnen" && !notYet.includes("animate-spin"), { notYet, asked, failedPl, failedEn });

  console.log("§6 the migrations: four additive columns; then the press column and the reset of the size-limit failures");
  const sql = fs.readFileSync("prisma/migrations/20261128190000_concept_notebook_video_file/migration.sql", "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("--"));
  check("ADD COLUMN videoFile, videoBytes (0), fetchTries (0), fetchAfter on ConceptNotebook", js(sql) === js([
    'ALTER TABLE "ConceptNotebook" ADD COLUMN "videoFile" TEXT;',
    'ALTER TABLE "ConceptNotebook" ADD COLUMN "videoBytes" INTEGER NOT NULL DEFAULT 0;',
    'ALTER TABLE "ConceptNotebook" ADD COLUMN "fetchTries" INTEGER NOT NULL DEFAULT 0;',
    'ALTER TABLE "ConceptNotebook" ADD COLUMN "fetchAfter" DATETIME;',
  ]), sql);
  const sql2 = fs.readFileSync("prisma/migrations/20261128230000_concept_notebook_fetch_asked/migration.sql", "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("--"));
  check("ADD COLUMN fetchAsked; every unfetched video's tries forgotten (nothing else touched)", js(sql2) === js([
    'ALTER TABLE "ConceptNotebook" ADD COLUMN "fetchAsked" DATETIME;',
    'UPDATE "ConceptNotebook" SET "fetchTries" = 0, "fetchAfter" = NULL WHERE "kind" = \'video\' AND "videoFile" IS NULL AND "fetchTries" > 0;',
  ]), sql2);
}

withDb("conceptnlm", run).then(() => {
  if (failures()) {
    console.error(`\n${failures()} conceptnlm stored-video check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm stored-video checks passed.");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
