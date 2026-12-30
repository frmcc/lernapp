// @suite conceptnlm
// Konzept × NotebookLM, „Warteschlange abbrechen“: what a cancel stops, what it leaves, how a cancelled row comes back
/*
 * npm run test:conceptnlm — a throwaway SQLite (tests/module-db-harness.ts › withDb), no dotenv, no Turso, no wrapper, no
 * model call; statistics only. `src/lib/concepts/concept-notebook-store.ts › cancelWaiting`: every pending row of the given
 * lectures with a free lease → cancelled (both kinds), never a kickoff under way, a render, a ready or failed row, another
 * lecture's or another account's; the sweep's claims and needsSweep skip it, the read shows it and stops polling for it, an
 * upload never re-arms its concept, „nochmal“ and a re-port queue it again. The parts (`ConceptNotebookParts.tsx`): the
 * module row's „Warteschlange abbrechen (n)“ (only with `onCancel`, counting the module's pending notebooks and videos), the
 * „abgebrochen“ counts, the cancelled chip and lecture button; the focus home of the vanished button.
 */
import type { PrismaClient } from "@prisma/client";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { check, failures, withDb } from "./module-db-harness";
import * as P from "../src/components/concepts/ConceptNotebookParts";
import { moduleCardFocusHomes } from "../src/lib/concepts/library-sync";
import type { ConceptNotebookView } from "../src/lib/concepts/concept-notebook-contract";

const SUBJ = "Statistik I";
const MIN = 60_000;
const js = (v: unknown) => JSON.stringify(v);

async function run(db: PrismaClient) {
  for (const k of ["NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY"]) delete process.env[k];
  const S = await import("../src/lib/concepts/concept-notebook-store");
  const { unitNameKey } = await import("../src/lib/concepts/concept-reader-join");
  const ON = { notebookLmOverride: true, conceptsOverride: true, conceptEngine: "team", notebookLmUrl: "https://nlm.example.test" };
  const user = async (tag: string) => {
    const id = (await db.user.create({ data: { email: `nlm7-${tag}@example.test` } })).id;
    await db.appConfig.create({ data: { userId: id, language: "german", ...ON } });
    return id;
  };
  const lecture = async (userId: string, title: string) =>
    (await db.conceptLecture.create({ data: { userId, uploadId: `run-${title}`, title, semester: 1, subjectMain: SUBJ, status: "ready" } })).id;
  const concept = async (userId: string, lectureId: string, handle: string, name: string) =>
    (await db.concept.create({ data: { userId, lectureId, semester: 1, subjectMain: SUBJ, handle, name, rank: "B", card: "{}", tier: "T1", kern: true } })).id;
  let n = 0;
  const video = (userId: string, lectureId: string, conceptId: string, name: string, data: Record<string, unknown> = {}) =>
    db.conceptNotebook.create({ data: { userId, lectureId, kind: "video", conceptId, conceptKey: unitNameKey(name), title: `${name} ${n++}`, ...data } });
  const get = (id: string) => db.conceptNotebook.findUnique({ where: { id } });

  console.log("§1 what a cancel stops and what it leaves");
  const A = await user("a"), B = await user("b");
  const L1 = await lecture(A, "Lagemaße"), L2 = await lecture(A, "Streuung"), LX = await lecture(A, "Regression");
  const now = new Date();
  const [cMw, cMd, cVa, cSp, cKo, cRe] = await Promise.all([
    concept(A, L1, "K1", "Mittelwert"), concept(A, L1, "K2", "Median"), concept(A, L2, "K1", "Varianz"),
    concept(A, L2, "K2", "Spannweite"), concept(A, L2, "K3", "Kovarianz"), concept(A, LX, "K1", "Regressionsgerade"),
  ]);
  const queued = await video(A, L1, cMw, "Mittelwert");
  const waiting = await video(A, L1, cMd, "Median", { notBefore: new Date(now.getTime() + 90 * MIN), error: "NotebookLM-Kontingent erschöpft" });
  const leased = await video(A, L2, cVa, "Varianz", { leaseUntil: new Date(now.getTime() + 10 * MIN) });
  const rendering = await video(A, L2, cSp, "Spannweite", { status: "rendering", taskId: "t-sp" });
  const ready = await video(A, L2, cKo, "Kovarianz", { status: "ready" });
  const other = await video(A, LX, cRe, "Regressionsgerade");
  const lectureRow = await db.conceptNotebook.create({ data: { userId: A, lectureId: L2, kind: "lecture", title: "Streuung" } });
  const BL = await lecture(B, "Lagemaße");
  const foreign = await video(B, BL, await concept(B, BL, "K1", "Mittelwert"), "Mittelwert");

  const count = await S.cancelWaiting(A, [L1, L2, BL], now);
  check("a cancel stops his pending rows of these lectures with a free lease, both kinds: 3", count === 3, count);
  const after = await Promise.all([queued, waiting, leased, rendering, ready, other, lectureRow, foreign].map((r) => get(r.id)));
  check("queued, waiting and the lecture notebook → cancelled, their wait and text cleared",
    [after[0], after[1], after[6]].every((r) => r?.status === "cancelled" && r.notBefore === null && r.error === null), after.map((r) => r?.status));
  check("a kickoff under way, a render, a ready row, another lecture's and another account's stay as they were",
    js([after[2]?.status, after[3]?.status, after[4]?.status, after[5]?.status, after[7]?.status]) === js(["pending", "rendering", "ready", "pending", "pending"]),
    after.map((r) => r?.status));
  check("no lecture ids, nothing", (await S.cancelWaiting(A, [], now)) === 0);

  console.log("§2 the sweep and the read leave a cancelled row alone");
  const later = new Date(now.getTime() + 30 * MIN);
  const claimed = (await S.claimDue(A, later, 40)).map((c) => c.row.id);
  check("claimDue takes no cancelled row (only the other lecture's, and the kickoff once its lease ran out)",
    !claimed.includes(queued.id) && !claimed.includes(waiting.id) && !claimed.includes(lectureRow.id) && claimed.includes(other.id), claimed);
  const C = await user("c");
  const CL = await lecture(C, "Wahrscheinlichkeit");
  const cOnly = await video(C, CL, await concept(C, CL, "K1", "Bayes"), "Bayes", { status: "cancelled" });
  const readC = await S.readNotebooks(C, now);
  check("a cancelled row is no work: needsSweep false, the read shows it and does not poll for it",
    !(await S.needsSweep(C, now)) && readC.videos[cOnly.conceptId]?.status === "cancelled" && readC.pollMs === null, readC);

  console.log("§3 how a cancelled row comes back");
  check("„Kern-Videos erstellen“ never re-creates a cancelled concept's video (the row covers it)",
    js(await S.armLectureVideos(A, L1)) === js({ armed: 0, reason: "up_to_date" }));
  check("…nor does an upload's close (armUploadVideos, the same covered set)",
    (await S.armUploadVideos({ id: "run-Lagemaße", userId: A, kind: "upload" }, "done")) === 0 && (await get(waiting.id))?.status === "cancelled");
  check("„nochmal“ queues a cancelled video again", await S.retryNotebook(A, queued.id) && (await get(queued.id))?.status === "pending");
  check("a re-port queues a cancelled lecture notebook again", js(await S.armLectureNotebooks(A, [L2])) === js({ armed: 1 })
    && (await get(lectureRow.id))?.status === "pending");
  check("another account's „nochmal“ on his row does nothing", !(await S.retryNotebook(B, waiting.id)) && (await get(waiting.id))?.status === "cancelled");

  console.log("§4 the parts");
  const T = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const V = (o: Partial<ConceptNotebookView>): ConceptNotebookView => ({ id: "N1", kind: "lecture", lectureId: "L1", conceptId: null, title: "Lagemaße", status: "pending", url: null,
    error: null, deferredUntil: null, sourceCount: 0, updatedAt: "", ...o });
  const vid = (o: Partial<ConceptNotebookView>) => V({ kind: "video", conceptId: "C1", ...o });
  const noop = (): void => {};
  const mod = (lectures: Record<string, ConceptNotebookView>, videos: Record<string, ConceptNotebookView>, language = "german", cancel = true) =>
    ({ lectureIds: ["L1", "L2"], lectures, videos, busy: false, onPort: noop, onCancel: cancel ? noop : undefined, onResume: cancel ? noop : undefined, language });
  const vids = { a: vid({ lectureId: "L1" }), b: vid({ lectureId: "L2", deferredUntil: "2026-11-12T13:30:00.000Z" }), c: vid({ lectureId: "L2", status: "rendering" }),
    z: vid({ lectureId: "L9" }) };
  const rows: [string, string][] = [
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ status: "ready" }), L2: V({}) }, vids)))),
      "NotebookLM · 1 von 2 Vorlesungen · 1 entsteht Warteschlange abbrechen (3) Was noch nicht begonnen hat, wird abgebrochen — „nochmal“ startet es wieder"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ status: "ready" }), L2: V({}) }, vids, "english")))),
      "NotebookLM · 1 of 2 lectures · 1 in progress Cancel the queue (3) Stops what has not started yet — “retry” starts it again"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ status: "ready" }), L2: V({}) }, vids, "german", false)))), "NotebookLM · 1 von 2 Vorlesungen · 1 entsteht"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ status: "ready" }), L2: V({ status: "cancelled" }) }, { c: vids.c, d: vid({ lectureId: "L1", status: "cancelled" }) })))),
      "NotebookLM · 1 von 2 Vorlesungen · 1 abgebrochen Rest übertragen Abgebrochene neu starten (2)"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ status: "ready" }), L2: V({ started: true }) }, { a: vid({ lectureId: "L1", started: true }), b: vids.b }, "english")))),
      "NotebookLM · 1 of 2 lectures · 1 in progress Cancel the queue (1) Stops what has not started yet — “retry” starts it again"],
    [T(renderToStaticMarkup(h(P.LectureVideoLine, { lectureId: "L2", videos: { ...vids, d: vid({ lectureId: "L2", status: "cancelled" }) }, busy: false, canMake: false, onMake: noop, language: "german" }))),
      "Videos: 0 fertig · 1 entsteht · 1 wartet bis 14:30 · 1 abgebrochen"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, { video: vid({ status: "cancelled" }), onRetry: noop, language: "german" }))), "Video: nochmal Abgebrochen — neu erstellen"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, { video: vid({ status: "cancelled" }), language: "english" }))), "Video cancelled"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, { lectureId: "L1", entry: V({ status: "cancelled" }), busy: false, onPort: noop, onRetry: noop, language: "german" }))),
      "NotebookLM: nochmal Abgebrochen — neu erstellen"],
  ];
  const wanted = rows.filter(([got, want]) => got !== want);
  check("each part reads as it should in every state, DE and EN", wanted.length === 0, wanted);
  const html = renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L2: V({}) }, {})));
  check("the cancel button carries its key; no pending row, no button",
    html.includes('data-tap="nlm-module-cancel"') && !renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ status: "ready" }) }, { c: vids.c }))).includes("nlm-module-cancel"));
  check("its press lands the focus on the count line once the button is gone (both buttons)",
    js(moduleCardFocusHomes("nlm-module-cancel")) === js(["nlm-module-cancel", "nlm-module-line", "module-heading"])
      && js(moduleCardFocusHomes("nlm-module-resume")) === js(["nlm-module-resume", "nlm-module-line", "module-heading"]));

  console.log("§5 a kickoff under way, and „Abgebrochene neu starten“");
  const D = await user("d");
  const DL = await lecture(D, "Inferenz");
  const live = await video(D, DL, await concept(D, DL, "K1", "t-Test"), "t-Test", { leaseUntil: new Date(now.getTime() + 10 * MIN) });
  const readD = await S.readNotebooks(D, now);
  check("the read marks a pending row under a live lease as started (nothing else)", readD.videos[live.conceptId]?.started === true
    && Object.values(readC.videos).every((v) => v.started === undefined), readD.videos);
  const back1 = await video(D, DL, await concept(D, DL, "K2", "Konfidenzintervall"), "Konfidenzintervall",
    { status: "cancelled", step: "uploaded", taskId: "t-old", startedAt: now, attempts: 2, createdAt: new Date(now.getTime() - 60 * MIN) });
  const back2 = await db.conceptNotebook.create({ data: { userId: D, lectureId: DL, kind: "lecture", title: "Inferenz", status: "cancelled" } });
  const n2 = await S.resumeCancelled(D, [DL], now);
  const [r1, r2, rl] = await Promise.all([back1, back2, live].map((r) => get(r.id)));
  check("restart queues every cancelled row of the lectures again, as „nochmal“ does (a video at step uploaded forgets its task)",
    n2 === 2 && r1?.status === "pending" && r1.taskId === null && r1.startedAt === null && r1.attempts === 0 && r1.createdAt.getTime() === now.getTime()
      && r2?.status === "pending" && rl?.status === "pending", [n2, r1, r2]);
  check("restart of another account's lectures does nothing", (await S.resumeCancelled(A, [DL], now)) === 0);
}

withDb("conceptnlm", run).then(() => {
  if (failures()) {
    console.error(`\n${failures()} conceptnlm cancel check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm cancel checks passed.");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
