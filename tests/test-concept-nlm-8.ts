// @suite conceptnlm
// Konzept × NotebookLM, what runs by itself (owner, 2026-11-25): the switch, Kern only, the old queue retired, videos spaced, „Video erstellen“
/*
 * npm run test:conceptnlm — a throwaway SQLite (tests/module-db-harness.ts), the fake wrapper of
 * tests/concept-nlm-harness.ts, no dotenv, no Turso, no model call; statistics only. `src/lib/concepts/concept-notebook-auto.ts`
 * and where it reaches: his switch holds back only the automatic videos (the upload's arming, the claims, needsSweep, the
 * tick gate's away check) while every press of his runs with the grant alone (`manual`, a lecture notebook, the Uni-Portal's
 * grant check); an automatic row never started whose concept is no Kern is cancelled; videos start one at a time,
 * VIDEO_GAP_MS apart, a lecture notebook never waits for that; „Video erstellen“ arms one concept of any tier. A Referat
 * project's source gets no video by itself (docs/concepts-project.md).
 */
import type { PrismaClient } from "@prisma/client";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { check, failures, withDb } from "./module-db-harness";
import { MIN, W, fakeFetch, js, nlmWorld } from "./concept-nlm-harness";

globalThis.fetch = fakeFetch;

async function run(db: PrismaClient) {
  for (const k of ["NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY", "ALLOW_LOCAL_FILE_URLS"]) delete process.env[k];
  process.env.GCS_BUCKET_NAME = "conceptnlm-suite-no-bucket";
  const S = await import("../src/lib/concepts/concept-notebook-store");
  const Auto = await import("../src/lib/concepts/concept-notebook-auto");
  const { sweepConceptNotebooks } = await import("../src/lib/quiz/concept-nlm-sweep");
  const { sweepDueAway } = await import("../src/lib/team/team-tick-gate");
  const { notebookLmEnabledForUser, notebookLmGrantedForUser } = await import("../src/lib/access/notebooklm-access");
  const { account, lecture, concept, row, get, calls, CREATE, GENERATE } = nlmWorld(db);
  const auto = (userId: string, lectureId: string, conceptId: string, title: string, data: Record<string, unknown> = {}) =>
    row(userId, lectureId, "video", conceptId, title, { manual: false, ...data });
  const ready = (id: string) => db.conceptLecture.update({ where: { id }, data: { status: "ready" } });
  const sweep = (userId: string, when: Date) => { W.now = when; W.calls = []; W.downloads = []; return sweepConceptNotebooks(userId, when); };
  const T0 = new Date(), t = (ms: number) => new Date(T0.getTime() + ms);

  console.log("§0 a Referat project's source gets no video by itself");
  {
    const { createProject } = await import("../src/lib/concepts/concept-project-store");
    const ref = await account();
    await db.appConfig.update({ where: { userId: ref }, data: { currentSemester: 3 } });
    const project = await createProject(ref, { title: "Grenzwertsatz" });
    const LR = await lecture(ref, "Quelle zum Grenzwertsatz"), LV = await lecture(ref, "Verteilungen");
    await db.conceptLecture.update({ where: { id: LR.id }, data: { semester: 3, subjectMain: "Referat · Grenzwertsatz" } });
    for (const l of [LR, LV]) { await ready(l.id); await concept(ref, l.id, "K1", `Kern von ${l.id}`, { kern: true }); }
    const close = (uploadId: string) => S.armUploadVideos({ id: uploadId, userId: ref, kind: "upload" }, "done");
    const armedRef = [await close(LR.uploadId), await close(LV.uploadId)];
    check("the source's upload arms none, a lecture's its Kern", project.ok && js(armedRef) === js([0, 1]) && (await db.conceptNotebook.count({ where: { userId: ref, lectureId: LR.id } })) === 0, armedRef);
  }

  console.log("§1 the switch rules only what runs by itself");
  const off = await account("german", { notebookLmMode: false });
  const LO = await lecture(off, "Lagemaße");
  await ready(LO.id);
  const kO = await concept(off, LO.id, "K1", "Median", { kern: true });
  const tO = await concept(off, LO.id, "K2", "Modus");
  check("the switch off: the grant still opens his presses (the Uni-Portal's check too), not what runs by itself",
    (await S.notebookAccess(off)) && (await notebookLmGrantedForUser(off)) && !(await notebookLmEnabledForUser(off)) && !(await Auto.autoVideosOn(off)) && !(await S.notebookGate(off)));
  const armedOff = await S.armUploadVideos({ id: LO.uploadId, userId: off, kind: "upload" }, "done");
  check("…an upload's close arms nothing", armedOff === 0 && (await db.conceptNotebook.count({ where: { userId: off } })) === 0, armedOff);
  const picked = await S.armConceptVideo(off, tO.id);
  const pickedRow = await db.conceptNotebook.findFirst({ where: { userId: off, conceptId: tO.id } });
  check("…„Video erstellen“ on a concept of no Kern: one pending row of his (manual), titled „{concept} — {lecture}“",
    js(picked) === js({ armed: 1 }) && pickedRow?.manual === true && pickedRow.status === "pending" && pickedRow.title === "Modus — Lagemaße", { picked, pickedRow });
  const again = await S.armConceptVideo(off, tO.id);
  const unknown = await S.armConceptVideo(off, "nope");
  const foreign = await S.armConceptVideo(await account(), kO.id);
  const merged = await concept(off, LO.id, "K3", "Spannweite");
  await db.concept.update({ where: { id: merged.id }, data: { mergedIntoId: kO.id } });
  const LB = await lecture(off, "Streuung");
  const building = await concept(off, LB.id, "K1", "Varianz", { kern: true });
  check("…again: up_to_date; an unknown, another account's, a merged-away concept or one of a lecture still building: not_found",
    js([again, unknown, foreign, await S.armConceptVideo(off, merged.id), await S.armConceptVideo(off, building.id)])
      === js([{ armed: 0, reason: "up_to_date" }, ...Array(4).fill({ armed: 0, reason: "not_found" })]));
  const lecVideos = await S.armLectureVideos(off, LO.id);
  check("…„Kern-Videos erstellen“ (his press): the Kern alone, manual", js(lecVideos) === js({ armed: 1 })
    && (await db.conceptNotebook.findFirst({ where: { userId: off, conceptId: kO.id } }))?.manual === true, lecVideos);

  const LH = await lecture(off, "Wahrscheinlichkeit");
  const kH = await concept(off, LH.id, "K1", "Zufallsvariable", { kern: true });
  const held = await auto(off, LH.id, kH.id, "Zufallsvariable — Wahrscheinlichkeit");
  const due = await S.claimDue(off, T0, 10, undefined, undefined, false);
  check("claims with the switch off: his rows, never the automatic one", due.length === 2 && !due.some((c) => c.row.id === held.id), due.map((c) => c.row.title));
  for (const c of due) await S.writeClaimed(c, {}, true);
  await db.conceptNotebook.updateMany({ where: { userId: off, manual: true }, data: { status: "ready" } });
  const sweepsOff = [await S.needsSweep(off, T0), await sweepDueAway(off, T0)];
  check("…only the held automatic row left: no sweep needed, the tick gate stays asleep", js(sweepsOff) === js([false, false]), sweepsOff);
  await db.appConfig.update({ where: { userId: off }, data: { notebookLmMode: true } });
  const sweepsOn = [await S.needsSweep(off, T0), await sweepDueAway(off, T0)];
  check("…the switch on again: the same row is due for both", js(sweepsOn) === js([true, true]), sweepsOn);

  console.log("§2 the old rule's queue: an automatic row of no Kern never starts");
  const R = await account();
  const LR = await lecture(R, "Regression");
  const kern = await concept(R, LR.id, "K1", "Lineare Regression", { kern: true });
  const plain = await concept(R, LR.id, "K2", "Residuum");
  const plain2 = await concept(R, LR.id, "K3", "Bestimmtheitsmaß");
  const plain3 = await concept(R, LR.id, "K4", "Hebelwert");
  const keep = await auto(R, LR.id, kern.id, "Lineare Regression — Regression");
  const old = await auto(R, LR.id, plain.id, "Residuum — Regression");
  const started = await auto(R, LR.id, plain2.id, "Bestimmtheitsmaß — Regression", { step: "creating", startedAt: t(-MIN) });
  const his = await row(R, LR.id, "video", plain3.id, "Hebelwert — Regression");
  const vanished = await auto(R, LR.id, "gone", "Weg — Regression");
  const retired = await Auto.retireNonKernAuto(R, T0);
  const [a, b, c, d, e] = await Promise.all([keep, old, started, his, vanished].map((r) => get(r.id)));
  check("cancelled: the automatic rows of no Kern (and of a vanished concept) never started; kept: a Kern's, one a create began, his own",
    retired === 2 && b.status === "cancelled" && e.status === "cancelled" && a.status === "pending" && c.status === "pending" && d.status === "pending"
    && b.error === null && b.leaseUntil === null, { retired, statuses: [a, b, c, d, e].map((r) => r.status) });
  check("…„nochmal“ on a retired row queues it as his own", (await S.retryNotebook(R, old.id)) && (await get(old.id)).manual === true
    && (await Auto.retireNonKernAuto(R, T0)) === 0 && (await get(old.id)).status === "pending");

  console.log("§3 videos one at a time, VIDEO_GAP_MS apart; a lecture notebook never waits");
  const P = await account();
  const LP = await lecture(P, "Lagemaße");
  const vids = [];
  for (const [i, name] of ["Median", "Modus", "Quartil"].entries()) {
    const k = await concept(P, LP.id, `K${i + 1}`, name, { kern: true });
    vids.push(await auto(P, LP.id, k.id, `${name} — Lagemaße`, { createdAt: t(i) }));
  }
  const lec = await row(P, LP.id, "lecture", "", "Lagemaße", { createdAt: t(10) });
  check("nothing started yet: the slot is free", await Auto.videoSlotFree(P, T0));
  const s1 = await sweep(P, T0);
  const after1 = await Promise.all([...vids, lec].map((r) => get(r.id)));
  check("one sweep: the oldest video and the lecture notebook kicked, the other two videos wait in the queue",
    s1.kicked === 2 && after1[0].status === "rendering" && after1[1].status === "pending" && after1[2].status === "pending" && after1[3].status === "ready"
    && calls("POST", GENERATE).length === 1 && calls("POST", CREATE).length === 2, { s1, statuses: after1.map((r) => r.status) });
  const s2 = await sweep(P, t(Auto.VIDEO_GAP_MS - MIN));
  check("a sweep inside the gap starts no video (it may poll)", s2.kicked === 0 && calls("POST", CREATE).length === 0
    && !(await Auto.videoSlotFree(P, t(Auto.VIDEO_GAP_MS - MIN))), s2);
  const s3 = await sweep(P, t(Auto.VIDEO_GAP_MS + MIN));
  const after3 = await Promise.all(vids.map((r) => get(r.id)));
  check("past the gap: exactly the next video", s3.kicked === 1 && after3[1].status === "rendering" && after3[2].status === "pending", { s3, statuses: after3.map((r) => r.status) });
  await db.conceptNotebook.update({ where: { id: vids[2].id }, data: { leaseUntil: t(30 * MIN) } });
  check("a video kickoff under a live lease holds the slot, whatever the gap", !(await Auto.videoSlotFree(P, t(3 * Auto.VIDEO_GAP_MS))));

  console.log("§4 „Video erstellen“ on a card");
  const { ConceptMakeVideoChip } = await import("../src/components/concepts/ConceptNotebookParts");
  const text = (x: ReactElement) => renderToStaticMarkup(x).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const made: string[] = [];
  const chip = (busy: boolean, language = "german") => ({ conceptId: "C1", busy, onMake: (id: string) => void made.push(id), language });
  const press = (busy: boolean) => (ConceptMakeVideoChip(chip(busy)) as ReactElement<{ children: ReactElement<{ onClick: () => void }> }>).props.children.props.onClick();
  press(false); press(true);
  check("its words and tip, DE and EN; a press sends its concept, a press while busy nothing",
    text(h(ConceptMakeVideoChip, chip(false))) === "Video erstellen Ein NotebookLM-Erklärvideo nur zu diesem Konzept"
    && text(h(ConceptMakeVideoChip, chip(false, "english"))) === "Create video A NotebookLM explainer video of this concept alone" && js(made) === js(["C1"]), made);
}

withDb("conceptnlm", run).then(() => {
  if (failures()) {
    console.error(`\n${failures()} conceptnlm auto check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm auto checks passed.");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
