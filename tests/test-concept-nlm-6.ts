// @suite conceptnlm
// Konzept × NotebookLM, the second review's fixes: waits never end a row, the limit holds back creates only, no double post
/*
 * npm run test:conceptnlm — a throwaway SQLite (tests/module-db-harness.ts), no dotenv, no Turso, no model call; statistics
 * only. The sweep (`src/lib/quiz/concept-nlm-sweep.ts`) against the fake wrapper (tests/concept-nlm-harness.ts): a row
 * only ever deferred (attempts 0) is made after 4 days, one with a counted failure is given up; the notebook limit is an
 * hour's wait for the rows without a notebook only (rows with one go on) and nothing is lost once it clears; a generate's
 * 500 answered after the library's 30-s RPC timeout is never posted twice (the retry adopts the late video); a „creating“
 * row dates its first create attempt (`startedAt`, kept by „nochmal“) and adopts from there, never a notebook made less
 * than 150 s before the kickoff, and the unique `notebookId` keeps two rows off one notebook; an overdue render whose poll
 * fails stays rendering while the account listing fails too (a sign-in outage, the kickoffs' STOP) and is „Kein
 * Abschluss“ only while the account answers; a re-login wakes every row a sign-in failure paused (old and new wording)
 * on the operator's service — never one of an account with its own wrapper, never another wait. The gate's service
 * half: tests/test-concept-nlm.ts §1 and -2 §1.
 */
import type { PrismaClient } from "@prisma/client";
import { check, failures, withDb } from "./module-db-harness";
import { BASE, H, MIN, W, fakeFetch, nlmWorld, type Nb } from "./concept-nlm-harness";

globalThis.fetch = fakeFetch;

async function run(db: PrismaClient) {
  for (const k of ["NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY", "ALLOW_LOCAL_FILE_URLS"]) delete process.env[k];
  process.env.GCS_BUCKET_NAME = "conceptnlm-suite-no-bucket";
  const { sweepConceptNotebooks } = await import("../src/lib/quiz/concept-nlm-sweep");
  const { retryNotebook, wakeAuthPaused } = await import("../src/lib/concepts/concept-notebook-store");
  const { AUTH_TEXTS } = await import("../src/lib/quiz/concept-nlm-text");
  const { isUniqueViolation } = await import("../src/lib/db");
  const { notebookUrlOf } = await import("../src/lib/notebooklm/nlm-notebook-ops");
  const { account, lecture, concept, row, get, calls, CREATE, UPLOAD, GENERATE, near, at } = nlmWorld(db);
  const sweep = (userId: string, when: Date) => { W.now = when; W.calls = []; W.downloads = []; return sweepConceptNotebooks(userId, when, false); };
  const T0 = new Date(), t = (x: number) => new Date(T0.getTime() + x), DAY = 24 * H;
  const nb = (id: string, title: string, o: Partial<Nb> = {}) => W.nbs.set(id, { title, sources: [], videos: [], ...o });
  const dated = (ms: number) => ({ created_at: t(ms).toISOString() });
  const video = async (u: string, L: { id: string; title: string }, handle: string, name: string, data: Record<string, unknown> = {}) =>
    row(u, L.id, "video", (await concept(u, L.id, handle, name)).id, `${name} — ${L.title}`, data);
  const LIMIT = "NotebookLM-Notebook-Limit erreicht — alte Notebooks löschen";
  const AUTH = "NotebookLM-Anmeldung abgelaufen — ein Admin erneuert sie unter Einstellungen › Erweitert";

  console.log("§1 the 3-day give-up counts failures, never waits");
  const A = await account();
  const waited = await row(A, (await lecture(A, "Lagemaße")).id, "lecture", "", "Lagemaße",
    { error: `NotebookLM-Kontingent erschöpft — neuer Versuch ab ${at(t(-H))}`, createdAt: t(-4 * DAY) });
  const failing = await row(A, (await lecture(A, "Streuung")).id, "lecture", "", "Streuung",
    { error: "Fehlgeschlagen — neuer Versuch ab 09:00", attempts: 1, createdAt: t(-4 * DAY) });
  await sweep(A, T0);
  const [g1, g2] = await Promise.all([get(waited.id), get(failing.id)]);
  check("armed 4 days ago and only ever deferred (attempts 0, the quota text): made now, not given up", g1.status === "ready" && !!g1.notebookId && g1.error === null, g1);
  check("…one with a counted failure: „Nach 3 Tagen ohne Erfolg abgebrochen“, nothing sent for it", g2.status === "error" && g2.error === "Nach 3 Tagen ohne Erfolg abgebrochen"
    && g2.notebookId === null && calls("POST", CREATE).map((c) => c.json?.title).join() === "Lagemaße", g2);

  console.log("§2 the notebook limit: an hour's wait for the rows without a notebook, the others go on");
  const B = await account(), LB = await lecture(B, "Regression");
  const first = await row(B, LB.id, "lecture", "", "Regression", { createdAt: t(-10 * MIN) });
  nb("nb-b-created", "Korrelation");
  const created = await row(B, (await lecture(B, "Korrelation")).id, "lecture", "", "Korrelation", { notebookId: "nb-b-created", step: "created", createdAt: t(-9 * MIN) });
  nb("nb-b-video", "Residuen — Regression", { sources: [{ id: "s", status: 2 }] });
  const regen = await video(B, LB, "K1", "Residuen", { notebookId: "nb-b-video", step: "uploaded", sourceCount: 1, attempts: 1, createdAt: t(-8 * MIN) });
  const later: { id: string }[] = [];
  for (const title of ["Kovarianz", "Bestimmtheitsmaß", "Prognose"]) later.push(await row(B, (await lecture(B, title)).id, "lecture", "", title, { createdAt: t(-7 * MIN) }));
  W.create = { status: 500, detail: "Cannot create notebook: account appears to be at or very near the NotebookLM notebook limit (500/500 owned notebooks reported)." };
  await sweep(B, T0);
  W.create = null;
  const [gc, gr, ...waiting] = await Promise.all([created, regen, first, ...later].map((r) => get(r.id)));
  check("rows without a notebook: pending an hour with „…Limit erreicht…“, attempts unchanged (a wait, not an end); at most `concurrency` creates asked",
    waiting.every((r) => r.status === "pending" && r.attempts === 0 && r.error === LIMIT && near(r.notBefore, T0.getTime() + H) && r.notebookId === null)
    && calls("POST", CREATE).length >= 1 && calls("POST", CREATE).length <= 3, waiting.map((r) => [r.title, r.status, r.error]));
  check("…rows that have a notebook go on: the one at „created“ gets its PDF and is ready, the video generates in its own notebook",
    gc.status === "ready" && gc.notebookId === "nb-b-created" && calls("POST", UPLOAD, "nb-b-created").length === 1 && gr.status === "rendering"
    && gr.notebookId === "nb-b-video" && calls("POST", GENERATE, "nb-b-video").length === 1, [gc, gr]);
  await sweep(B, t(H + 2 * MIN));
  const cleared = await Promise.all(waiting.map((r) => get(r.id)));
  check("…an hour later, the cap cleared (old notebooks deleted): all four made, no failure counted", cleared.every((r) => r.status === "ready" && r.attempts === 0
    && !!r.notebookId && r.error === null) && calls("POST", CREATE).length === 4, cleared.map((r) => [r.title, r.status]));

  console.log("§3 a generate's 500 after the library's RPC timeout is never posted twice");
  const C = await account(), LC = await lecture(C, "Konfidenzintervalle");
  const v = await video(C, LC, "K1", "Standardfehler");
  const realNow = Date.now;
  Date.now = () => realNow() + W.lag;
  W.generate = { status: 500, detail: "Internal Server Error", once: true, slow: 30_000 };
  await sweep(C, T0).finally(() => { Date.now = realNow; W.lag = 0; });
  const g3 = await get(v.id);
  check("a 500 answered 30 s after the generate, nothing listed: no second generate, an ordinary retry in the same notebook at step uploaded",
    calls("POST", GENERATE, g3.notebookId).length === 1 && g3.status === "pending" && g3.attempts === 1 && g3.step === "uploaded" && !!g3.notebookId, g3);
  W.nbs.get(g3.notebookId ?? "")?.videos.push({ id: "late-video", created_at: t(MIN).toISOString(), status: 1 });
  await sweep(C, t(17 * MIN));
  const h3 = await get(v.id);
  check("…Google lists the video later: the retry adopts it, no generate", h3.status === "rendering" && h3.taskId === "late-video" && calls("POST", GENERATE).length === 0, h3);

  console.log("§4 „creating“: the adoption counts from the first create attempt, which „nochmal“ keeps");
  const D = await account();
  const r4 = await row(D, (await lecture(D, "Varianzanalyse")).id, "lecture", "", "Varianzanalyse");
  W.create = { status: 502, detail: "Server error 502 calling CREATE_NOTEBOOK" };
  await sweep(D, T0);
  const try1 = await get(r4.id);
  await sweep(D, t(16 * MIN));
  W.create = null;
  const try2 = await get(r4.id);
  check("a refused create leaves the marker „creating“ dated by its first attempt; the second attempt keeps that date",
    try1.step === "creating" && near(try1.startedAt, T0.getTime()) && try2.step === "creating" && try2.attempts === 2
    && try2.startedAt?.getTime() === try1.startedAt?.getTime(), [try1, try2]);
  const r5 = await row(D, (await lecture(D, "Kontraste")).id, "lecture", "", "Kontraste",
    { status: "error", step: "creating", attempts: 3, error: "Fehlgeschlagen: Internal Server Error", startedAt: t(-2 * H), createdAt: t(-2 * H) });
  nb("nb-landed", "Kontraste", dated(-110 * MIN));
  const again = await retryNotebook(D, r5.id);
  await sweep(D, T0);
  const g5 = await get(r5.id);
  check("„nochmal“ 2 h after a create that landed unanswered (its notebook 10 min after the first attempt): adopted and filled, no second notebook",
    again && g5.status === "ready" && g5.notebookId === "nb-landed" && calls("POST", UPLOAD, "nb-landed").length === 1 && calls("POST", CREATE).length === 0, g5);

  console.log("§5 the adoption fails closed: never a notebook made just now, never one another row holds");
  const E = await account();
  const r6 = await row(E, (await lecture(E, "Einführung")).id, "lecture", "", "Einführung", { step: "creating", attempts: 1, startedAt: t(-30 * MIN) });
  nb("nb-fresh", "Einführung", dated(-MIN));
  await sweep(E, T0);
  const g6 = await get(r6.id);
  check("a notebook of its title made a minute before this kickoff (another row's create may wait for its answer): left alone, its own create",
    g6.status === "ready" && !!g6.notebookId && g6.notebookId !== "nb-fresh" && calls("POST", CREATE).length === 1 && !W.calls.some((c) => c.nb === "nb-fresh"), g6);
  const F = await account(), O = await account();
  nb("nb-held", "Grundlagen", dated(-40 * MIN));
  const holder = await row(O, (await lecture(O, "Grundlagen")).id, "lecture", "", "Grundlagen", { notebookId: "nb-held", step: "created", notBefore: t(DAY) });
  const r7 = await row(F, (await lecture(F, "Grundlagen")).id, "lecture", "", "Grundlagen", { step: "creating", attempts: 1, startedAt: t(-H) });
  // the race: the holder's write lands between this row's held-by check and its adopt write — the check sees no holder
  const delegate = db.conceptNotebook as unknown as { findMany: (args?: { where?: { notebookId?: { in?: string[] } } }) => Promise<unknown> };
  const realFind = delegate.findMany;
  let blind = 0;
  delegate.findMany = (args) => (args?.where?.notebookId?.in ? (blind++, Promise.resolve([])) : realFind.call(db.conceptNotebook, args));
  await sweep(F, T0).finally(() => { delegate.findMany = realFind; });
  const [g7, gh] = await Promise.all([get(r7.id), get(holder.id)]);
  check("two rows never hold one notebook (`notebookId` is unique): the row that missed the holder makes its own, the holder keeps it",
    blind === 1 && g7.status === "ready" && !!g7.notebookId && g7.notebookId !== "nb-held" && gh.notebookId === "nb-held" && calls("POST", UPLOAD, "nb-held").length === 0
    && calls("POST", CREATE).length === 1, { blind, g7, gh }); // the adopt write of „nb-held“ was refused, then its own create
  const dup = await db.conceptNotebook.update({ where: { id: r7.id }, data: { notebookId: "nb-held" } }).then(() => null, (e: unknown) => e);
  check("…the database refuses a second holder", isUniqueViolation(dup), String(dup));

  console.log("§6 a sign-in outage while videos render");
  const G = await account(), LG = await lecture(G, "Faktorenanalyse");
  const rendering = async (name: string, poll: Record<string, unknown> | number, startedAgo: number) => {
    nb(`nb-${name}`, `${name} — Faktorenanalyse`, { sources: [{ id: "s", status: 2 }] });
    W.polls.set(`task-${name}`, poll);
    return video(G, LG, `K-${name}`, name, { status: "rendering", step: "uploaded", notebookId: `nb-${name}`, notebookUrl: notebookUrlOf(`nb-${name}`),
      taskId: `task-${name}`, startedAt: t(-startedAgo), sourceCount: 1 });
  };
  const overdue = await rendering("Ladung", 401, 4 * H), young = await rendering("Kommunalität", 401, 10 * MIN);
  const queued = await row(G, (await lecture(G, "Rotation")).id, "lecture", "", "Rotation");
  W.list = 401;
  const s6 = await sweep(G, T0);
  W.list = null;
  const [go, gy, gq] = await Promise.all([overdue, young, queued].map((r) => get(r.id)));
  check("poll and account listing both refused (sign-in expired): the overdue render stays rendering, polled; one listing for the sweep",
    s6.checked === 2 && go.status === "rendering" && go.error === null && near(go.checkedAt, T0.getTime()) && gy.status === "rendering"
    && calls("GET", CREATE).length === 1, { s6, go: [go.status, go.error], gy: gy.status });
  check("…and that is the kickoffs' sign-in STOP: the queued row waits an hour with its text, nothing created", gq.status === "pending" && gq.attempts === 0
    && near(gq.notBefore, T0.getTime() + H) && gq.error === AUTH && calls("POST", CREATE).length === 0, gq);
  W.polls.set("task-Ladung", { status: "completed" });
  await sweep(G, t(2 * H));
  const done = await get(overdue.id);
  check("…renewed: the next answered poll reads the finished video, ready", done.status === "ready" && done.error === null, done);
  const dead = await rendering("Eigenwert", 502, 4 * H);
  await sweep(G, t(2 * H + 2 * MIN));
  const gd = await get(dead.id);
  check("a poll that fails while the account answers (the notebook gone), 4 h in: „Kein Abschluss gemeldet — bitte im Notebook nachsehen“",
    gd.status === "error" && gd.error === "Kein Abschluss gemeldet — bitte im Notebook nachsehen" && gd.notebookUrl === notebookUrlOf("nb-Eigenwert"), gd);

  console.log("§7 a re-login wakes the rows a sign-in failure paused — on the operator's service only");
  process.env.NOTEBOOKLM_API_URL = BASE;
  process.env.NOTEBOOKLM_API_KEY = "conceptnlm-operator-key";
  const operator = { notebookLmUrl: null, notebookLmKey: null };
  const P = await account("german", operator), Q = await account("english", operator), M = await account();
  const bare = (await db.user.create({ data: { email: "nlm6-bare@example.test" } })).id; // no AppConfig at all: the operator's too
  const oRows = [await row(P, (await lecture(P, "Varianzanalyse")).id, "lecture", "", "Varianzanalyse"),
    await row(P, (await lecture(P, "Post-hoc-Tests")).id, "lecture", "", "Post-hoc-Tests")];
  W.create = { status: 500, detail: "Failed to initialize NotebookLM client: CSRF token not found in HTML. Final URL: https://notebook.google.com/\nThis may indicate the page structure has changed." };
  await sweep(P, T0);
  W.create = null;
  const paused = await Promise.all(oRows.map((r) => get(r.id)));
  check("Google's signed-out landing page (the 2026-10 prod body) is the sign-in STOP: both rows wait an hour with the new text naming where to renew",
    paused.every((r) => r.status === "pending" && r.attempts === 0 && r.error === AUTH && near(r.notBefore, T0.getTime() + H)), paused.map((r) => [r.status, r.error]));
  const ahead = { notBefore: t(H) };
  const oldEn = await row(Q, (await lecture(Q, "Effect size")).id, "lecture", "", "Effect size", { ...ahead, error: "NotebookLM sign-in expired — an admin has to renew it" });
  const noCfg = await row(bare, (await lecture(bare, "Stichprobenumfang")).id, "lecture", "", "Stichprobenumfang", { ...ahead, error: AUTH });
  const ownWrapper = await row(M, (await lecture(M, "Teststärke")).id, "lecture", "", "Teststärke", { ...ahead, error: AUTH });
  const quota = await row(P, (await lecture(P, "Kontraste")).id, "lecture", "", "Kontraste", { ...ahead, error: `NotebookLM-Kontingent erschöpft — neuer Versuch ab ${at(t(H))}` });
  const failed = await row(P, (await lecture(P, "Bonferroni")).id, "lecture", "", "Bonferroni", { status: "error", ...ahead, error: AUTH });
  const woke = await wakeAuthPaused(AUTH_TEXTS, t(MIN));
  const [w1, w2, wOld, wBare, wOwn, wQuota, wFailed] = await Promise.all([...oRows, oldEn, noCfg, ownWrapper, quota, failed].map((r) => get(r.id)));
  check("woken: the sweep's two rows, a row with the first wording (English), a row of an account without settings — due now, no text",
    woke === 4 && [w1, w2, wOld, wBare].every((r) => r.status === "pending" && r.notBefore === null && r.error === null), { woke, w: [w1, w2, wOld, wBare].map((r) => [r.notBefore, r.error]) });
  check("…not woken: an account with its own wrapper (another sign-in), a quota wait, a row in error",
    wOwn.error === AUTH && wOwn.notBefore !== null && wQuota.error?.startsWith("NotebookLM-Kontingent") === true && wQuota.notBefore !== null
    && wFailed.status === "error" && wFailed.error === AUTH, [wOwn, wQuota, wFailed].map((r) => [r.title, r.notBefore, r.error]));
  await sweep(P, t(2 * MIN));
  const made = await Promise.all(oRows.map((r) => get(r.id)));
  check("…and the next sweep makes the woken notebooks on the operator's service with the operator's key", made.every((r) => r.status === "ready" && !!r.notebookId)
    && calls("POST", CREATE).length === 2 && W.keys.has("conceptnlm-operator-key"), made.map((r) => [r.status, r.error]));
  delete process.env.NOTEBOOKLM_API_URL;
  delete process.env.NOTEBOOKLM_API_KEY;

  check("nothing outside the two fake hosts", W.stray.length === 0, W.stray);
}

async function main() {
  await withDb("conceptnlm-6", run);
  if (failures()) {
    console.error(`\n${failures()} conceptnlm second-review check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm second-review checks passed.");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
