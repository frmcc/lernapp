// @suite conceptnlm
// Konzept × NotebookLM, the store: gate, Kern arming (order, titles, repeats, rebuilds), lecture ports, retry, the read, claims
/*
 * npm run test:conceptnlm — a throwaway SQLite (tests/module-db-harness.ts › withDb), no dotenv, no Turso, no wrapper, no
 * model call; statistics only. This file: `src/lib/concepts/concept-notebook-store.ts` — notebookGate (grant, his switch,
 * concepts, engine, a NotebookLM service: his own wrapper or the operator's; a press needs the grant alone), armUploadVideos (upload runs closed done|degraded only, never
 * throws), the Kern selection (owner 2026-11-25: Kern only, any tier; not merged, his own lectures; `manual` only on his
 * presses) in the order emphasis → handle number, titles „{concept} — {lecture}“ cut at 100 with
 * „…“, the module-wide repeat guard (same user, semester and module only), a rebuild re-pointing its row, a racing double
 * arm, armLectureVideos / armLectureNotebooks reasons, retryNotebook and a re-port (a fresh createdAt), readNotebooks' two
 * maps and pollMs (fast only for a lecture notebook's kickoff), needsSweep and the leases (claimDue, claimChecks,
 * writeClaimed as a compare-and-set). tests/test-concept-nlm-2.ts: the sweep; -3: brief, files, migration, settleRun;
 * -4: the leases' renewal and counts, makeVideos, the upload poll, the sweep's resumes and stops; -5: the Bibliothek's
 * NotebookLM parts and hook; -6: the second review's fixes.
 */
import type { PrismaClient } from "@prisma/client";
import { check, failures, withDb } from "./module-db-harness";

const SUBJ = "Statistik I";
const MIN = 60_000;
const js = (v: unknown) => JSON.stringify(v);

async function run(db: PrismaClient) {
  for (const k of ["NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY"]) delete process.env[k];
  const S = await import("../src/lib/concepts/concept-notebook-store");
  const { unitNameKey } = await import("../src/lib/concepts/concept-reader-join");
  const { NOTEBOOK_POLL_FAST_MS, NOTEBOOK_POLL_MS } = await import("../src/lib/concepts/concept-notebook-contract");

  const user = async (tag: string, cfg: Record<string, unknown> | null) => {
    const id = (await db.user.create({ data: { email: `nlm-${tag}@example.test` } })).id;
    if (cfg) await db.appConfig.create({ data: { userId: id, language: "german", ...cfg } });
    return id;
  };
  // his own wrapper URL: a NotebookLM service to send to (no call is made in this file)
  const ON = { notebookLmOverride: true, conceptsOverride: true, conceptEngine: "team", notebookLmUrl: "https://nlm.example.test" };
  let n = 0;
  const lecture = async (userId: string, uploadId: string, title: string, o: { semester?: number; subjectMain?: string } = {}) =>
    (await db.conceptLecture.create({ data: { userId, uploadId, title, semester: o.semester ?? 1, subjectMain: o.subjectMain ?? SUBJ } })).id;
  const concept = async (userId: string, lectureId: string, handle: string, name: string, o: { tier?: string | null; kern?: boolean; emphasis?: number; merged?: string } = {}) =>
    (await db.concept.create({ data: { userId, lectureId, semester: 1, subjectMain: SUBJ, handle, name, rank: "B", card: "{}",
      tier: o.tier === undefined ? "T1" : o.tier, kern: o.kern ?? false, emphasis: o.emphasis ?? 0, mergedIntoId: o.merged ?? null } })).id;
  const video = (userId: string, lectureId: string, conceptId: string, name: string, data: Record<string, unknown> = {}) =>
    db.conceptNotebook.create({ data: { userId, lectureId, kind: "video", conceptId, conceptKey: unitNameKey(name), title: `${name} ${n++}`, ...data } });
  const videosOf = (userId: string, lectureIds: string[]) => db.conceptNotebook.findMany({
    where: { userId, kind: "video", lectureId: { in: lectureIds } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });

  console.log("§1 the gate");
  const A = await user("a", ON);
  const noGrant = await user("b", { conceptsOverride: true, conceptEngine: "team" });
  const switchOff = await user("c", { ...ON, notebookLmMode: false });
  const ladder = await user("d", { ...ON, conceptEngine: "ladder" });
  const noConcepts = await user("e", { ...ON, conceptsOverride: false });
  const noConfig = await user("f", null);
  const noService = await user("s", { ...ON, notebookLmUrl: null });
  const gates = await Promise.all([A, noGrant, switchOff, ladder, noConcepts, noConfig, "nope", noService].map((u) => S.notebookGate(u)));
  check("on only with the grant, his own switch, Konzept-Lernen, the team engine and a NotebookLM service; an unknown account: off",
    js(gates) === js([true, false, false, false, false, false, false, false]), gates);
  check("his presses need the grant alone: the switch off still has access, no grant has none (owner 2026-11-25)",
    (await S.notebookAccess(switchOff)) && !(await S.notebookAccess(noGrant)));
  const parts = [await S.notebookAccess(noService), await S.notebookService(noService)];
  process.env.NOTEBOOKLM_API_URL = "https://operator.example.test";
  const withEnv = await S.notebookGate(noService);
  delete process.env.NOTEBOOKLM_API_URL;
  check("…neither his own wrapper nor the operator's (dev-local's default): the grants hold, no service, no gate; the operator's URL alone opens it",
    js(parts) === js([true, false]) && withEnv, { parts, withEnv });

  console.log("§2 Kern videos of an upload");
  const UP = "run-up1";
  const L1 = await lecture(A, UP, "Varianz und Streuung");
  const L2 = await lecture(A, UP, "Regression");
  const L0 = await lecture(A, "run-old", "Deskriptive Statistik");
  const LS2 = await lecture(A, "run-s2", "Median im zweiten Semester", { semester: 2 });
  const LX = await lecture(A, "run-x", "Analysis", { subjectMain: "Analysis I" });
  const kern = { kern: true };
  const k10 = await concept(A, L1, "K10", "Standardabweichung", kern);
  const k2 = await concept(A, L1, "K2", "Varianz", kern);
  const k7 = await concept(A, L1, "K7", "Stichprobenvarianz", { kern: true, tier: "T2" });
  const t1 = await concept(A, L1, "K1", "Schiefe");
  await concept(A, L1, "K4", "Spannweite", { tier: "T2" });
  await concept(A, L1, "K9", "Interquartilsabstand", { tier: "T3" });
  await concept(A, L1, "K8", "Variationskoeffizient", { tier: null });
  await concept(A, L1, "K5", "Quartilsabstand", { merged: k2, kern: true });
  const k3 = await concept(A, L2, "K3", "Lineare Regression", { emphasis: 4, kern: true });
  const k6 = await concept(A, L2, "K6", "Mittelwert", kern);
  const k11 = await concept(A, L2, "K11", "Median", kern);
  const k12 = await concept(A, L2, "K12", "Varianz", kern);
  // the same names elsewhere: this module's older lecture (a repeat), semester 2, another module, another account
  await video(A, L0, await concept(A, L0, "K1", "Mittelwert (MW)"), "Mittelwert (MW)", { status: "ready" });
  await video(A, LS2, await concept(A, LS2, "K1", "Median"), "Median");
  await video(A, LX, await concept(A, LX, "K1", "Lineare Regression"), "Lineare Regression");
  const BL = await lecture(noGrant, UP, "Fremd");
  await video(noGrant, BL, await concept(noGrant, BL, "K1", "Stichprobenvarianz"), "Stichprobenvarianz");

  const before = await db.conceptNotebook.count();
  const refused = await Promise.all([S.armUploadVideos({ id: UP, userId: A, kind: "sheet" }, "done"), S.armUploadVideos({ id: UP, userId: A, kind: "import" }, "done"),
    S.armUploadVideos({ id: UP, userId: A, kind: "upload" }, "failed"), S.armUploadVideos({ id: UP, userId: A, kind: "upload" }, "cancelled"),
    S.armUploadVideos({ id: UP, userId: noGrant, kind: "upload" }, "done")]);
  check("a sheet or import run, a run closed failed or cancelled, an account without the gate: nothing armed",
    refused.every((x) => x === 0) && (await db.conceptNotebook.count()) === before, refused);
  const armed = await S.armUploadVideos({ id: UP, userId: A, kind: "upload" }, "degraded");
  const rows = await videosOf(A, [L1, L2]);
  check("degraded: one pending automatic row per Kern concept, whatever its tier (a T1 concept of no Kern, T2, T3, no tier and merged out; the repeat of the older lecture and of the sibling lecture out)",
    armed === 5 && rows.length === 5 && !rows.some((r) => r.conceptId === t1)
    && rows.every((r) => r.status === "pending" && r.step === "" && r.notebookId === null && r.attempts === 0 && !r.manual), { armed, n: rows.length });
  check("created in order emphasis, then K2 before K7 before K10 before K11 (handle numbers, across the upload's lectures), createdAt strictly rising",
    js(rows.map((r) => r.conceptId)) === js([k3, k2, k7, k10, k11]) && rows.every((r, i) => i === 0 || r.createdAt > rows[i - 1].createdAt), rows.map((r) => r.title));
  check("titles „{concept} — {lecture}“, conceptKey = unitNameKey(name)",
    js(rows.map((r) => r.title)) === js(["Lineare Regression — Regression", "Varianz — Varianz und Streuung", "Stichprobenvarianz — Varianz und Streuung",
      "Standardabweichung — Varianz und Streuung", "Median — Regression"]) && rows[1].conceptKey === unitNameKey("Varianz") && rows[1].conceptKey !== "");
  check("repeats: „Mittelwert“ (older lecture holds „Mittelwert (MW)“) and the sibling's „Varianz“ skipped; semester 2, Analysis I and B's rows do not count",
    !rows.some((r) => r.conceptId === k6 || r.conceptId === k12) && rows.some((r) => r.conceptId === k11) && rows.some((r) => r.conceptId === k3));
  check("a second arm of the same upload: nothing more", await S.armUploadVideos({ id: UP, userId: A, kind: "upload" }, "done") === 0 && (await videosOf(A, [L1, L2])).length === 5);
  const realFind = db.conceptLecture.findMany;
  (db.conceptLecture as unknown as { findMany: unknown }).findMany = async () => { throw new Error("database hiccup (suite)"); };
  let threw = false;
  const logged: unknown[] = [];
  const realError = console.error;
  console.error = (...args: unknown[]) => { logged.push(args[0]); };
  const hiccup = await S.armUploadVideos({ id: UP, userId: A, kind: "upload" }, "done").catch(() => { threw = true; return -1; });
  console.error = realError;
  (db.conceptLecture as unknown as { findMany: unknown }).findMany = realFind;
  check("armUploadVideos never throws (a failing read → 0, logged)", !threw && hiccup === 0 && String(logged[0]).startsWith("[concept-notebook]"), { hiccup, logged });

  console.log("§3 a rebuild, lecture videos, a racing double arm");
  const rowK2 = rows[1], rowK10 = rows[3];
  await db.conceptNotebook.update({ where: { id: rowK2.id }, data: { status: "ready", notebookId: "nb-k2", notebookUrl: "https://notebooklm.google.com/notebook/nb-k2" } });
  await db.concept.delete({ where: { id: k2 } });
  const k14 = await concept(A, L1, "K14", "Varianz", kern);
  await db.concept.update({ where: { id: k10 }, data: { mergedIntoId: k7 } });
  const k15 = await concept(A, L1, "K15", "Standardabweichung", kern);
  const reL1 = await S.armLectureVideos(A, L1);
  const [p2, p10] = await Promise.all([rowK2, rowK10].map((r) => db.conceptNotebook.findUnique({ where: { id: r.id } })));
  check("rebuild: the rows of a deleted and of a merged concept are re-pointed to the new concept of that name (notebook and status kept), nothing created → up_to_date",
    p2?.conceptId === k14 && p2.status === "ready" && p2.notebookId === "nb-k2" && p10?.conceptId === k15 && js(reL1) === js({ armed: 0, reason: "up_to_date" })
    && (await videosOf(A, [L1])).length === 3, { reL1, p2: p2?.conceptId, p10: p10?.conceptId });
  await db.concept.delete({ where: { id: k11 } });
  const reL2 = await S.armLectureVideos(A, L2);
  check("an orphan with no successor stays as it is; the module repeats still hold → up_to_date",
    js(reL2) === js({ armed: 0, reason: "up_to_date" }) && (await db.conceptNotebook.findFirst({ where: { lectureId: L2, conceptKey: unitNameKey("Median") } }))?.conceptId === k11, reL2);
  const LE = await lecture(A, "run-e", "Leer");
  await concept(A, LE, "K1", "Spannweite", { tier: "T2" });
  await concept(A, LE, "K2", "Schiefe");
  const LL = await lecture(A, "run-l", "Konfidenzintervalle für den Erwartungswert einer normalverteilten Grundgesamtheit bei unbekannter Varianz");
  await concept(A, LL, "K2", "t-Verteilung", kern);
  await concept(A, LL, "K1", "Freiheitsgrade", kern);
  await concept(A, LL, "K3", "Konfidenzniveau", kern);
  const [none, foreign, unknown] = await Promise.all([S.armLectureVideos(A, LE), S.armLectureVideos(noGrant, L1), S.armLectureVideos(A, "nope")]);
  check("armLectureVideos: no Kern (a T1 and a T2 concept only) → no_kern; another account's lecture or an unknown id → not_found",
    js([none, foreign, unknown]) === js([{ armed: 0, reason: "no_kern" }, { armed: 0, reason: "not_found" }, { armed: 0, reason: "not_found" }]), [none, foreign, unknown]);
  const race = await Promise.all([S.armLectureVideos(A, LL), S.armLectureVideos(A, LL)]);
  const ll = await videosOf(A, [LL]);
  check("two arms at once: three rows, armed counts sum to 3, neither rejects (a lost create is swallowed); his press: manual",
    ll.length === 3 && race[0].armed + race[1].armed === 3 && ll.every((r) => r.manual), { race, n: ll.length });
  check("a title over 100 characters is cut to 100 ending in „…“", ll.every((r) => r.title.length === 100 && r.title.endsWith("…") && r.title.startsWith(`${r.title.split(" — ")[0]} — Konfidenzintervalle`)),
    ll.map((r) => r.title.length));

  console.log("§4 the Bibliothek's port");
  const T100 = "Schätzen und Testen: Punktschätzer, Intervallschätzer und Hypothesentests für Mittelwert und Anteile";
  const L100 = await lecture(A, "run-100", T100);
  const T147 = "Schätzen und Testen; ".repeat(7);
  const L147 = await lecture(A, "run-147", T147);
  const p1 = await S.armLectureNotebooks(A, [L1, L2, "nope", L100, L147, L1]);
  const lrows = await db.conceptNotebook.findMany({ where: { userId: A, kind: "lecture" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  check("port: four created in the order given (an unknown id and a repeat skipped), conceptId and conceptKey empty",
    p1.armed === 4 && js(lrows.map((r) => r.lectureId)) === js([L1, L2, L100, L147]) && lrows.every((r) => r.conceptId === "" && r.conceptKey === "" && r.status === "pending"), { p1 });
  check("titles exactly the lecture's (100 characters stay whole, 147 are cut to 100 with „…“)", T100.length === 100 && lrows[0].title === "Varianz und Streuung"
    && lrows[2].title === T100 && lrows[3].title === `${T147.slice(0, 99)}…`, lrows.map((r) => r.title.length));
  const again = await Promise.all([S.armLectureNotebooks(A, [L1, L2]), S.armLectureNotebooks(noGrant, [L1]), S.armLectureNotebooks(A, [])]);
  check("again: in_progress; another account's lecture, an empty list: not_found",
    js(again) === js([{ armed: 0, reason: "in_progress" }, { armed: 0, reason: "not_found" }, { armed: 0, reason: "not_found" }]), again);
  await db.conceptNotebook.updateMany({ where: { lectureId: L1, kind: "lecture" }, data: { status: "ready" } });
  await db.conceptNotebook.updateMany({ where: { lectureId: L100, kind: "lecture" }, data: { status: "rendering" } });
  const reasons = await Promise.all([S.armLectureNotebooks(A, [L1]), S.armLectureNotebooks(A, [L1, "zz"]), S.armLectureNotebooks(A, ["zz", L1, L100]), S.armLectureNotebooks(A, ["zz"])]);
  check("reasons: ready → up_to_date; up_to_date beats not_found; in_progress beats both (a rendering row too)",
    js(reasons.map((r) => r.reason)) === js(["up_to_date", "up_to_date", "in_progress", "not_found"]) && reasons.every((r) => r.armed === 0), reasons);
  const errAt = new Date(Date.now() + 60 * MIN), DAY = 24 * 60 * MIN;
  await db.conceptNotebook.updateMany({ where: { lectureId: L2, kind: "lecture" }, data: { status: "error", attempts: 3, misses: 2, error: "kaputt", notBefore: errAt,
    step: "created", notebookId: "nb-l2", notebookUrl: "https://notebooklm.google.com/notebook/nb-l2", createdAt: new Date(Date.now() - 4 * DAY) } });
  const rearm = Date.now();
  const p2b = await S.armLectureNotebooks(A, [L1, L2]);
  const l2 = await db.conceptNotebook.findFirst({ where: { lectureId: L2, kind: "lecture" } });
  check("an error row → pending again with a fresh count and age (createdAt = the re-port, 4 days old before); its notebook and step kept so the sweep resumes",
    p2b.armed === 1 && p2b.reason === undefined && l2?.status === "pending" && l2.attempts === 0 && l2.misses === 0 && l2.error === null && l2.notBefore === null
    && l2.step === "created" && l2.notebookId === "nb-l2" && l2.createdAt.getTime() >= rearm, { p2b, l2 });

  console.log("§5 „nochmal“");
  const at = new Date();
  const vUp = await video(A, LE, "c-uploaded", "Varianz", { status: "error", step: "uploaded", notebookId: "nb-u", taskId: "t1", startedAt: at, attempts: 2, misses: 4, error: "x", notBefore: at,
    createdAt: new Date(at.getTime() - 4 * DAY) });
  const vCr = await video(A, LE, "c-created", "Spannweite", { status: "error", step: "created", notebookId: "nb-c", taskId: "t2", startedAt: at, attempts: 3, error: "y" });
  const lErr = await db.conceptNotebook.create({ data: { userId: A, lectureId: LE, kind: "lecture", title: "Leer", status: "error", attempts: 3, error: "z" } });
  const tries = [await S.retryNotebook(noGrant, vUp.id), await S.retryNotebook(A, vUp.id), await S.retryNotebook(A, vUp.id), await S.retryNotebook(A, vCr.id),
    await S.retryNotebook(A, lErr.id), await S.retryNotebook(A, "nope"), await S.retryNotebook(A, rowK2.id)];
  check("retry: another account's row no; his error rows yes, once; an unknown or a ready row no", js(tries) === js([false, true, false, true, true, false, false]), tries);
  const [u, c, l] = await Promise.all([vUp, vCr, lErr].map((r) => db.conceptNotebook.findUnique({ where: { id: r.id } })));
  check("a video whose PDF is in (step uploaded) forgets its task: generate again in the same notebook; createdAt = the retry (it was 4 days old)", u?.status === "pending"
    && u.taskId === null && u.startedAt === null && u.attempts === 0 && u.misses === 0 && u.error === null && u.notBefore === null && u.notebookId === "nb-u" && u.step === "uploaded"
    && u.createdAt.getTime() >= at.getTime(), u);
  check("…one at step created keeps its task fields; a lecture row → pending", c?.status === "pending" && c.taskId === "t2" && c.attempts === 0 && c.notebookId === "nb-c"
    && l?.status === "pending" && l.attempts === 0 && l.error === null, [c, l]);

  console.log("§6 the read");
  const R = await user("r", ON);
  const RL = await lecture(R, "run-r", "Wahrscheinlichkeit");
  const now = new Date();
  const later = new Date(now.getTime() + 90 * MIN);
  const rv = await video(R, RL, "kr1", "Bayes", { status: "pending", notBefore: later, error: "Kontingent", notebookUrl: "https://notebooklm.google.com/notebook/nb-r" });
  const rp = await video(R, RL, "kr2", "Unabhängigkeit", { status: "pending", notBefore: new Date(now.getTime() - MIN) });
  const re = await video(R, RL, "kr3", "Laplace", { status: "error", notBefore: later, error: "kaputt", sourceCount: 2, leaseUntil: later, step: "uploaded", taskId: "t" });
  await video(R, RL, "", "Leer", { status: "pending" });
  const rl = await db.conceptNotebook.create({ data: { userId: R, lectureId: RL, kind: "lecture", title: "Wahrscheinlichkeit", status: "ready", sourceCount: 1,
    notebookUrl: "https://notebooklm.google.com/notebook/nb-rl" } });
  await video(R, RL, "kr4", "Bernoulli", { status: "weird" });
  const view = await S.readNotebooks(R, now);
  check("two maps: lectureId → its lecture row, conceptId → its video (a video without a concept skipped); a queued video alone: the slow pollMs",
    js(Object.keys(view.lectures)) === js([RL]) && js(Object.keys(view.videos).sort()) === js(["kr1", "kr2", "kr3", "kr4"]) && view.pollMs === NOTEBOOK_POLL_MS, Object.keys(view.videos));
  check("a view carries exactly its eleven fields (never leaseUntil, step or taskId); url = notebookUrl; deferredUntil only for a pending row waiting",
    js(view.videos.kr1) === js({ id: rv.id, kind: "video", lectureId: RL, conceptId: "kr1", title: rv.title, status: "pending", url: "https://notebooklm.google.com/notebook/nb-r",
      error: "Kontingent", deferredUntil: later.toISOString(), sourceCount: 0, updatedAt: rv.updatedAt.toISOString() })
    && view.videos.kr2.deferredUntil === null && view.videos.kr2.id === rp.id && view.videos.kr3.deferredUntil === null && view.videos.kr3.id === re.id
    && view.videos.kr3.sourceCount === 2 && !("step" in view.videos.kr3) && !("leaseUntil" in view.videos.kr3) && !("taskId" in view.videos.kr3), view.videos);
  check("a lecture view: conceptId null, its url; an unknown status reads as error", view.lectures[RL].id === rl.id && view.lectures[RL].conceptId === null
    && view.lectures[RL].kind === "lecture" && view.lectures[RL].url === "https://notebooklm.google.com/notebook/nb-rl" && view.videos.kr4.status === "error", view.lectures);
  await db.conceptNotebook.update({ where: { id: rl.id }, data: { status: "pending" } });
  const fast = (await S.readNotebooks(R, now)).pollMs;
  await db.conceptNotebook.update({ where: { id: rl.id }, data: { notBefore: later } });
  const deferredLecture = (await S.readNotebooks(R, now)).pollMs;
  await db.conceptNotebook.update({ where: { id: rl.id }, data: { status: "ready", notBefore: null } });
  check("a lecture notebook's kickoff due: the fast pollMs (ready seconds after the press, a video's ends in a render of minutes); deferred: the slow one",
    fast === NOTEBOOK_POLL_FAST_MS && deferredLecture === NOTEBOOK_POLL_MS, { fast, deferredLecture });
  await db.conceptNotebook.update({ where: { id: rp.id }, data: { notBefore: later } });
  const slow = await S.readNotebooks(R, now);
  check("only deferred or rendering rows left: the slow pollMs", slow.pollMs === NOTEBOOK_POLL_MS, slow.pollMs);
  await db.conceptNotebook.updateMany({ where: { userId: R, status: "pending" }, data: { status: "ready" } });
  const quiet = await S.readNotebooks(R, now);
  check("nothing pending or rendering (and no upload run): pollMs null; another account sees none of these rows", quiet.pollMs === null
    && js(await S.readNotebooks(noConfig, now)) === js({ lectures: {}, videos: {}, makeVideos: [], pollMs: null }), quiet.pollMs);

  console.log("§7 needsSweep and the leases");
  const G = await user("g", ON);
  const GL = await lecture(G, "run-g", "Kombinatorik");
  const g = await video(G, GL, "kg", "Binomialkoeffizient");
  const state = async (data: Record<string, unknown>, at: Date = now) => {
    await db.conceptNotebook.update({ where: { id: g.id }, data: { status: "pending", notBefore: null, leaseUntil: null, checkedAt: null, ...data } });
    return S.needsSweep(G, at);
  };
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const needs = [await state({}), await state({ notBefore: later }), await state({ notBefore: now }), await state({ leaseUntil: later }), await state({ leaseUntil: ago(1) }),
    await state({ status: "rendering" }), await state({ status: "rendering", checkedAt: ago(30_000) }), await state({ status: "rendering", checkedAt: ago(MIN) }),
    await state({ status: "rendering", leaseUntil: later }), await state({ status: "ready" }), await state({ status: "error" })];
  check("needsSweep: due pending yes, deferred no, notBefore = now yes, leased no, lease run out yes; rendering never polled yes, 30 s ago no, 60 s ago yes, leased no; ready/error no",
    js(needs) === js([true, false, true, false, true, true, false, true, false, false, false]) && !(await S.needsSweep(noConfig, now)), needs);

  const K = await user("k", ON);
  const KL = await lecture(K, "run-k", "Zufallsvariablen");
  const t0 = now.getTime() - 10 * MIN;
  const mk = (tag: string, ms: number, data: Record<string, unknown> = {}) => video(K, KL, `kk-${tag}`, `Erwartungswert ${tag}`, { createdAt: new Date(t0 + ms), ...data });
  const c3 = await mk("3", 3000), c1 = await mk("1", 1000), c2 = await mk("2", 2000);
  await mk("deferred", 0, { notBefore: later });
  await mk("leased", 500, { leaseUntil: later });
  const r1 = await mk("r-null", 0, { status: "rendering" }), r2 = await mk("r-old", 0, { status: "rendering", checkedAt: ago(2 * MIN) });
  await mk("r-fresh", 0, { status: "rendering", checkedAt: ago(10_000) });
  const first = await S.claimDue(K, now, 2);
  const lease = new Date(now.getTime() + S.NOTEBOOK_POLICY.leaseMs);
  check("claimDue: due pending rows oldest first, at most the limit (deferred and leased skipped, no rendering row); lease = now + 20 min on the row",
    js(first.map((c) => c.row.id)) === js([c1.id, c2.id]) && first.every((c) => c.lease.getTime() === lease.getTime() && c.row.leaseUntil?.getTime() === lease.getTime()),
    first.map((c) => c.row.title));
  const rest = await S.claimDue(K, now, 40);
  check("…then the rest, then none; limit 0 → none; another account's claim → none", js(rest.map((c) => c.row.id)) === js([c3.id]) && (await S.claimDue(K, now, 40)).length === 0
    && (await S.claimDue(K, now, 0)).length === 0 && (await S.claimDue(G, now, 40)).length === 0);
  const [cl1, cl2] = first;
  const kept = await S.writeClaimed(cl1, { status: "rendering", taskId: "t-k1" });
  const afterKeep = await db.conceptNotebook.findUnique({ where: { id: c1.id } });
  const released = await S.writeClaimed(cl1, { checkedAt: null }, true);
  const lost = await S.writeClaimed(cl1, { status: "ready" });
  const c1row = await db.conceptNotebook.findUnique({ where: { id: c1.id } });
  check("writeClaimed: a write keeps the lease, release clears it, a write after that is refused (CAS on the exact lease)",
    kept && afterKeep?.leaseUntil?.getTime() === lease.getTime() && afterKeep.taskId === "t-k1" && released && !lost && c1row?.leaseUntil === null && c1row.status === "rendering",
    { kept, released, lost });
  const expired = new Date(now.getTime() + 21 * MIN);
  const retaken = await S.claimDue(K, expired, 40);
  const stale = await S.writeClaimed(cl2, { status: "error", error: "spät" });
  const fresh = retaken.find((c) => c.row.id === c2.id);
  check("a lease that ran out is claimed again by the next sweep; the old holder's write is refused, the new holder's lands",
    !!fresh && !stale && (await S.writeClaimed(fresh, { status: "rendering" }, true)) && (await db.conceptNotebook.findUnique({ where: { id: c2.id } }))?.status === "rendering",
    { retaken: retaken.map((c) => c.row.title), stale });
  for (const c of retaken.filter((x) => x.row.id !== c2.id)) await S.writeClaimed(c, {}, true);

  const checks = await S.claimChecks(K, now, 12);
  check("claimChecks: rendering rows due a poll, never-polled first (c1, c2 released unpolled, r1), then the oldest poll; a fresh poll and pending rows skipped",
    checks.length === 4 && checks.slice(0, 3).every((c) => c.row.checkedAt === null) && checks[3].row.id === r2.id
    && [r1.id, c1.id, c2.id].every((id) => checks.some((c) => c.row.id === id)), checks.map((c) => c.row.title));
  check("claimChecks again: leased → none", (await S.claimChecks(K, now, 12)).length === 0);
  for (const c of checks) await S.writeClaimed(c, { checkedAt: now }, true);
  check("polled now: not due again before pollEveryMs, due after it", (await S.claimChecks(K, new Date(now.getTime() + 30_000), 12)).length === 0
    && (await S.claimChecks(K, new Date(now.getTime() + 61_000), 12)).length === 5);
}

withDb("conceptnlm", run).then(() => {
  if (failures()) {
    console.error(`\n${failures()} conceptnlm store check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm store checks passed.");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
