// @suite conceptnlm
// Konzept × NotebookLM, the review's fixes: lease renewal and counts, makeVideos, the upload poll, the sweep's resumes and stops
/*
 * npm run test:conceptnlm — a throwaway SQLite (tests/module-db-harness.ts), no dotenv, no Turso, no model call; statistics
 * only. The store (`src/lib/concepts/concept-notebook-store.ts`): renewClaim (a CAS on the exact lease), kickoffsInFlight,
 * claimDue by kind, readNotebooks' makeVideos (a dry run that writes nothing, each lecture judged alone) and its pollMs
 * while an upload run is open or just closed. The sweep (`src/lib/quiz/concept-nlm-sweep.ts`) against the fake wrapper
 * (tests/concept-nlm-harness.ts): a „creating“ row adopts the notebook its create left behind (owned, empty, untracked,
 * made since the arm and at least 150 s before the kickoff) and never creates blind; a notebook the account no longer
 * lists starts over, a listing that does not answer keeps it; the generate retries without its shape options only after
 * a 400 or a quick 500 (a landed video adopted first), never after a 503; a bare 500 at the notebook cap is the limit
 * (an hour's wait); a resumed notebook that lists sources is never uploaded into again; a video's quota refusal leaves
 * lecture rows going; the cap holds across processes; a lease lost before the generate generates nothing; a failed
 * download is not cached. The Bibliothek's NotebookLM parts and hook: tests/test-concept-nlm-5.ts; the second review's
 * fixes: -6.
 */
import type { PrismaClient } from "@prisma/client";
import { check, failures, withDb } from "./module-db-harness";
import { H, MIN, SUBJ, W, fakeFetch, js, nlmWorld, type Nb } from "./concept-nlm-harness";

globalThis.fetch = fakeFetch;

async function run(db: PrismaClient) {
  for (const k of ["NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY", "ALLOW_LOCAL_FILE_URLS"]) delete process.env[k];
  process.env.GCS_BUCKET_NAME = "conceptnlm-suite-no-bucket";
  const S = await import("../src/lib/concepts/concept-notebook-store");
  const { unitNameKey } = await import("../src/lib/concepts/concept-reader-join");
  const { NOTEBOOK_POLL_MS } = await import("../src/lib/concepts/concept-notebook-contract");
  const { sweepConceptNotebooks } = await import("../src/lib/quiz/concept-nlm-sweep");
  const { notebookUrlOf } = await import("../src/lib/notebooklm/nlm-notebook-ops");
  const { account, lecture, concept, row, get, calls, CREATE, UPLOAD, GENERATE, near } = nlmWorld(db);
  let n = 0;
  const built = async (userId: string, title: string, o: { subj?: string; status?: string } = {}) =>
    (await db.conceptLecture.create({ data: { userId, uploadId: `mv-${++n}`, title, semester: 1, subjectMain: o.subj ?? SUBJ, status: o.status ?? "ready" } })).id;
  // a Kern concept unless told otherwise: only the Kern get a lecture's videos (owner 2026-11-25)
  const t1 = async (userId: string, lectureId: string, handle: string, name: string, o: { tier?: string; merged?: string; kern?: boolean } = {}) => (await db.concept.create({
    data: { userId, lectureId, semester: 1, subjectMain: SUBJ, handle, name, rank: "A", card: "{}", tier: o.tier ?? "T1", kern: o.kern ?? true, mergedIntoId: o.merged ?? null } })).id;

  console.log("§1 the leases: renewal, kickoffs in flight, a claim by kind");
  const K = await account(), other = await account();
  const KL = (await lecture(K, "Zufallsvariablen")).id, now = new Date(), ms = (x: number) => new Date(now.getTime() + x);
  const v1 = await row(K, KL, "video", "k1", "Erwartungswert — Zufallsvariablen", { createdAt: ms(-3000) });
  const l1 = await row(K, KL, "lecture", "", "Zufallsvariablen", { createdAt: ms(-2000) });
  await row(K, KL, "video", "k2", "Varianz — Zufallsvariablen", { createdAt: ms(-1000) });
  await row(K, KL, "video", "k3", "Median — Zufallsvariablen", { status: "rendering", leaseUntil: ms(10 * MIN) });
  const idle = await S.kickoffsInFlight(K, now);
  const lec = await S.claimDue(K, now, 5, "lecture"), vid = await S.claimDue(K, now, 1, "video");
  check("claimDue by kind: „lecture“ only the lecture row, „video“ the oldest video", js(lec.map((c) => c.row.id)) === js([l1.id]) && js(vid.map((c) => c.row.id)) === js([v1.id]));
  const inFlight = [idle, await S.kickoffsInFlight(K, now), await S.kickoffsInFlight(K, ms(21 * MIN)), await S.kickoffsInFlight(other, now)];
  check("kickoffsInFlight: 0 before (a leased rendering row is a poll), the two claimed, 0 once their leases ran out, 0 for another account", js(inFlight) === js([0, 2, 0, 0]), inFlight);
  const c = vid[0], first = c.lease, lease = ms(5 * MIN + S.NOTEBOOK_POLICY.leaseMs);
  const renewed = await S.renewClaim(c, ms(5 * MIN));
  check("renewClaim: the lease → that time + leaseMs, on the row and in the claim", renewed && c.lease.getTime() === lease.getTime() && (await get(v1.id)).leaseUntil?.getTime() === lease.getTime());
  check("…a write under the first lease is refused, one under the renewed lease lands", !(await S.writeClaimed({ row: c.row, lease: first }, { error: "alt" })) && (await S.writeClaimed(c, { error: null })));
  const retaken = await S.claimDue(K, new Date(lease.getTime() + 1), 5, "video");
  check("after the renewed lease ran out another sweep claims the row; the old holder's renewal → false, its lease unchanged",
    retaken.some((x) => x.row.id === v1.id) && !(await S.renewClaim(c, new Date(lease.getTime() + 2))) && c.lease.getTime() === lease.getTime(), retaken.map((x) => x.row.title));

  console.log("§2 makeVideos: where „Kern-Videos erstellen“ would arm a video");
  const M = await account();
  const M1 = await built(M, "VL 1 Streuung"), M2 = await built(M, "VL 2 Wiederholung"), M3 = await built(M, "VL 3 zusammengeführt");
  const M4 = await built(M, "VL 4 vor dem Feature"), M5 = await built(M, "VL 5 im Bau", { status: "building" }), M6 = await built(M, "VL 6 ohne Kern");
  const MX = await built(M, "Varianz in Analysis I", { subj: "Analysis I" });
  const k1 = await t1(M, M1, "K1", "Varianz");
  await t1(M, M1, "K2", "Mittelwert");
  await row(M, M1, "video", k1, "Varianz — VL 1 Streuung", { conceptKey: unitNameKey("Varianz") });
  await t1(M, M2, "K1", "Varianz");
  await t1(M, M3, "K1", "Streuung", { merged: k1 });
  await t1(M, M4, "K1", "Standardabweichung");
  await t1(M, M5, "K1", "Quantil");
  await t1(M, M6, "K1", "Spannweite", { tier: "T2", kern: false });
  await t1(M, M6, "K2", "Schiefe", { kern: false });
  await t1(M, MX, "K1", "Varianz");
  const before = await db.conceptNotebook.count();
  const view = await S.readNotebooks(M, new Date());
  check("the lecture from before the feature and the other module's „Varianz“; not one with a video row, its repeat, a merged-away, a building or a lecture of no Kern (a T1 and a T2 concept); nothing written",
    js([...view.makeVideos].sort()) === js([M4, MX].sort()) && (await db.conceptNotebook.count()) === before, { got: view.makeVideos, M4, MX });
  const refused = [await S.armLectureVideos(M, M2), await S.armLectureVideos(M, M3), await S.armLectureVideos(M, M6)];
  const made = await S.armLectureVideos(M, M4), after = await S.readNotebooks(M, new Date());
  check("…a press where it is not listed arms nothing; one where it is arms, and the lecture leaves the list", refused.every((r) => r.armed === 0) && made.armed === 1
    && js(after.makeVideos) === js([MX]), { refused, made, after: after.makeVideos });
  const Q = await account(), Q1 = await built(Q, "Korrelation I"), Q2 = await built(Q, "Korrelation II");
  await t1(Q, Q1, "K1", "Korrelation");
  await t1(Q, Q2, "K1", "Korrelation");
  const pq = await S.readNotebooks(Q, new Date());
  check("two lectures sharing a fresh name: each judged alone, both listed; no row written", js([...pq.makeVideos].sort()) === js([Q1, Q2].sort())
    && (await db.conceptNotebook.count({ where: { userId: Q } })) === 0, pq.makeVideos);

  console.log("§3 pollMs while an upload run is open or just closed");
  const U = await account(), at = new Date();
  const seen: (number | null)[] = [];
  const poll = async () => { seen.push((await S.readNotebooks(U, at)).pollMs); };
  await poll();
  const up = await db.conceptRun.create({ data: { userId: U, kind: "upload", status: "running", priorityClass: 1, callCap: 10 } });
  await poll();
  await db.conceptRun.update({ where: { id: up.id }, data: { status: "done", completedAt: new Date(at.getTime() - MIN) } });
  await poll();
  await db.conceptRun.update({ where: { id: up.id }, data: { completedAt: new Date(at.getTime() - 3 * MIN) } });
  await poll();
  await db.conceptRun.create({ data: { userId: U, kind: "night", status: "running", priorityClass: 1, callCap: 10, periodKey: "night:2026-11-12" } });
  await poll();
  const parked = await db.conceptRun.create({ data: { userId: U, kind: "upload", status: "parked", priorityClass: 1, callCap: 10, periodKey: "p" } });
  await poll();
  await db.conceptRun.update({ where: { id: parked.id }, data: { status: "cancelled" } });
  await poll();
  const P = NOTEBOOK_POLL_MS;
  check("no row: an upload running → poll; closed 1 min ago → poll; 3 min ago → null; a night run → null; parked → poll; cancelled, never closed → null",
    js(seen) === js([null, P, P, null, null, P, null]), seen);

  const sweep = (userId: string, when: Date) => { W.now = when; W.calls = []; W.downloads = []; return sweepConceptNotebooks(userId, when, false); };
  const T0 = new Date(), t = (x: number) => new Date(T0.getTime() + x);
  const nb = (id: string, title: string, o: Partial<Nb> = {}) => W.nbs.set(id, { title, sources: [], videos: [], ...o });
  const video = async (u: string, L: { id: string; title: string }, handle: string, name: string, data: Record<string, unknown> = {}) =>
    row(u, L.id, "video", (await concept(u, L.id, handle, name)).id, `${name} — ${L.title}`, data);

  console.log("§4 a create that left its notebook behind („creating“)");
  const A = await account(), O = await account(), LA = await lecture(A, "Regression"), LK = await lecture(A, "Korrelation");
  const dated = (ago: number) => ({ created_at: t(-ago).toISOString() });
  nb("nb-tracked", "Regression", dated(3 * MIN)); nb("nb-full", "Regression", { sources: [{ id: "s", status: 2 }], ...dated(3 * MIN) });
  nb("nb-shared", "Regression", { shared: true, ...dated(3 * MIN) }); nb("nb-orphan", "Regression", dated(5 * MIN)); nb("nb-before", "Korrelation", dated(48 * H));
  await row(O, (await lecture(O, "Regression")).id, "lecture", "", "Regression", { notebookId: "nb-tracked", status: "ready", step: "uploaded" });
  const ra = await row(A, LA.id, "lecture", "", "Regression", { step: "creating", attempts: 1 });
  const rk = await row(A, LK.id, "lecture", "", "Korrelation", { step: "creating", attempts: 1 });
  await sweep(A, T0);
  const [ga, gk] = await Promise.all([get(ra.id), get(rk.id)]);
  check("adopted: exactly its title, owned, no source, held by no row, made since the arm (the newer held, filled and shared ones passed over) — filled, ready, not created",
    ga.notebookId === "nb-orphan" && ga.status === "ready" && calls("POST", UPLOAD, "nb-orphan").length === 1 && !calls("POST", CREATE).some((x) => x.json?.title === "Regression")
    && ["nb-tracked", "nb-full", "nb-shared"].every((id) => !W.calls.some((x) => x.nb === id)), ga);
  check("…one of its title from before the arm is not: one create, its own notebook", gk.status === "ready" && !!gk.notebookId && gk.notebookId !== "nb-before"
    && js(calls("POST", CREATE).map((x) => x.json?.title)) === js(["Korrelation"]) && !W.calls.some((x) => x.nb === "nb-before"), gk);
  const rf = await row(A, (await lecture(A, "Kovarianz")).id, "lecture", "", "Kovarianz", { step: "creating" });
  W.list = 502;
  await sweep(A, t(MIN));
  W.list = null;
  const gf = await get(rf.id);
  check("…a listing that does not answer: no blind create, an ordinary retry, the marker kept", calls("POST", CREATE).length === 0 && gf.status === "pending"
    && gf.attempts === 1 && gf.step === "creating" && gf.notebookId === null && near(gf.notBefore, T0.getTime() + 16 * MIN), gf);

  console.log("§5 a notebook deleted in NotebookLM");
  const B = await account(), LB = await lecture(B, "Kontingenztafeln");
  const gone = await video(B, LB, "K1", "Chi-Quadrat", { notebookId: "nb-deleted", notebookUrl: notebookUrlOf("nb-deleted"), step: "uploaded", sourceCount: 1, attempts: 1 });
  await sweep(B, T0);
  const g1 = await get(gone.id);
  check("no longer listed: forgotten, a fresh notebook made, filled, rendering; nothing sent to the gone id", g1.status === "rendering" && !!g1.notebookId
    && g1.notebookId !== "nb-deleted" && g1.notebookUrl === notebookUrlOf(g1.notebookId) && calls("POST", CREATE).length === 1 && W.calls.every((x) => x.nb !== "nb-deleted"), g1);
  nb("nb-kept", "Phi-Koeffizient — Kontingenztafeln", { sources: [{ id: "s", status: 2 }] });
  const kept = await video(B, LB, "K2", "Phi-Koeffizient", { notebookId: "nb-kept", step: "uploaded", sourceCount: 1 });
  W.list = 502;
  await sweep(B, t(MIN));
  W.list = null;
  const g2 = await get(kept.id);
  check("…a listing that does not answer keeps the id: generated in that notebook, nothing created", g2.notebookId === "nb-kept" && g2.status === "rendering"
    && calls("POST", GENERATE, "nb-kept").length === 1 && calls("POST", CREATE).length === 0, g2);

  console.log("§6 the generate: a retry without the shape options only after a 400 or exactly a 500");
  const C = await account(), LC = await lecture(C, "Konfidenzintervalle");
  const gens = (id: string | null) => calls("POST", GENERATE, id);
  const a = await video(C, LC, "K1", "Standardfehler");
  W.generate = { status: 500, detail: "Internal Server Error", lands: true, once: true };
  await sweep(C, T0);
  const ga6 = await get(a.id);
  check("a 500 whose video landed: listed and adopted, no second generate", ga6.status === "rendering" && ga6.taskId === W.nbs.get(ga6.notebookId ?? "")?.videos[0]?.id
    && gens(ga6.notebookId).length === 1, ga6);
  const b = await video(C, LC, "K2", "t-Verteilung");
  W.generate = { status: 500, detail: "Internal Server Error", once: true };
  await sweep(C, t(MIN));
  const gb = await get(b.id), [o1, o2] = gens(gb.notebookId).map((x) => x.json?.options ?? {});
  check("a 500 with nothing listed: ONE retry without video_format and video_style (brief and language kept)", gb.status === "rendering" && gens(gb.notebookId).length === 2
    && o1.video_format === "EXPLAINER" && !!o1.video_style && js(Object.keys(o2).sort()) === js(["instructions", "language"]) && o2.instructions === o1.instructions, [o1, o2]);
  const c6 = await video(C, LC, "K3", "Konfidenzniveau");
  W.generate = { status: 503, detail: "Server error 503 calling CREATE_ARTIFACT" };
  await sweep(C, t(2 * MIN));
  W.generate = "ok";
  const gc = await get(c6.id);
  check("a 503 (the RPC may have gone out): never retried, an ordinary failure in the same notebook", gens(gc.notebookId).length === 1 && gc.status === "pending"
    && gc.attempts === 1 && gc.step === "uploaded" && !!gc.notebookId, gc);

  console.log("§7 the wrapper's bare 500 at the notebook cap");
  const owned = () => [...W.nbs.values()].filter((x) => !x.shared).length;
  const D = await account(), dRows: { id: string }[] = [];
  for (const title of ["Chi-Quadrat-Test", "Kontingenz", "Unabhängigkeit"]) dRows.push(await row(D, (await lecture(D, title)).id, "lecture", "", title));
  W.create = { status: 500, detail: "Internal Server Error", bare: true };
  W.pad = 100 - owned();
  await sweep(D, T0);
  const gd = await Promise.all(dRows.map((r) => get(r.id)));
  const LIMIT = "NotebookLM-Notebook-Limit erreicht — alte Notebooks löschen";
  check("100 owned (a listed cap): the limit — every row waits an hour with „…Limit erreicht…“, none ends, attempts unchanged; one listing per refused create",
    gd.every((r) => r.error === LIMIT && r.status === "pending" && r.attempts === 0 && near(r.notBefore, T0.getTime() + H))
    && calls("POST", CREATE).length >= 1 && calls("GET", CREATE).length === calls("POST", CREATE).length, gd.map((r) => [r.status, r.error]));
  const E = await account(), re = await row(E, (await lecture(E, "Varianzhomogenität")).id, "lecture", "", "Varianzhomogenität");
  W.pad = 50 - owned();
  await sweep(E, T0);
  W.create = null;
  W.pad = 0;
  const ge = await get(re.id);
  check("…50 owned, far below every cap: an ordinary failure", ge.status === "pending" && ge.attempts === 1 && ge.error?.startsWith("Fehlgeschlagen — neuer Versuch") === true, ge);

  console.log("§8 a resumed notebook that lists sources");
  const F = await account(), LF = await lecture(F, "Messwiederholung", [{ name: "Folien" }, { name: "Skript" }]);
  nb("nb-part", "Messwiederholung", { sources: [{ id: "s1", status: 2 }] });
  nb("nb-broken", "Ausreißer", { sources: [{ id: "s1", status: 2 }] });
  W.sourcesFail.add("nb-broken");
  const p = await row(F, LF.id, "lecture", "", "Messwiederholung", { notebookId: "nb-part", step: "created" });
  const q = await row(F, (await lecture(F, "Ausreißer")).id, "lecture", "", "Ausreißer", { notebookId: "nb-broken", step: "created" });
  await sweep(F, T0);
  W.sourcesFail.clear();
  const [gp, gq] = await Promise.all([get(p.id), get(q.id)]);
  check("1 of its 2 files listed: nothing uploaded again (nor downloaded), ready with „1 von 2 Dateien konnten nicht geladen werden“", gp.status === "ready"
    && gp.sourceCount === 1 && gp.error === "1 von 2 Dateien konnten nicht geladen werden" && calls("POST", UPLOAD).length === 0 && W.downloads.length === 0, gp);
  check("a source listing that fails is never read as empty: no upload, an ordinary retry, its notebook kept", gq.status === "pending" && gq.attempts === 1
    && gq.notebookId === "nb-broken" && gq.step === "created", gq);

  console.log("§9 a video's quota refusal stops the videos only");
  const G = await account(), LG = await lecture(G, "Faktorenanalyse"), gRows: { id: string }[] = [];
  for (const [handle, name] of [["K1", "Ladung"], ["K2", "Kommunalität"]]) gRows.push(await video(G, LG, handle, name, { createdAt: t(-10 * MIN) }));
  for (const title of ["Hauptkomponenten", "Rotation"]) gRows.push(await row(G, (await lecture(G, title)).id, "lecture", "", title));
  W.generate = { status: 429, detail: "API rate limit or quota exceeded. Please wait before retrying." };
  await sweep(G, T0);
  W.generate = "ok";
  const gg = await Promise.all(gRows.map((r) => get(r.id)));
  check("both videos (the oldest rows) wait 5 h with the quota text, attempts unchanged; both lecture notebooks are made and ready",
    gg.slice(0, 2).every((r) => r.status === "pending" && r.attempts === 0 && near(r.notBefore, T0.getTime() + 5 * H) && r.error?.startsWith("NotebookLM-Kontingent erschöpft") === true)
    && gg.slice(2).every((r) => r.status === "ready" && !!r.notebookId && r.notBefore === null), gg.map((r) => [r.title, r.status, r.error]));

  console.log("§10 the cap across processes");
  const I = await account(), LI = await lecture(I, "Bootstrap");
  for (const x of ["a", "b", "c"]) await row(I, (await lecture(I, `Resampling ${x}`)).id, "lecture", "", `Resampling ${x}`, { leaseUntil: t(15 * MIN) });
  const free = await row(I, LI.id, "lecture", "", "Bootstrap");
  const s10 = await sweep(I, T0), gi = await get(free.id);
  check("three kickoffs in flight elsewhere (pending under a live lease): nothing claimed, nothing sent", js(s10) === js({ kicked: 0, checked: 0 })
    && gi.leaseUntil === null && gi.status === "pending" && W.calls.length === 0, { s10, gi });

  console.log("§11 a lease lost before the generate");
  const J = await account(), LJ = await lecture(J, "Permutationstest");
  const rj = await video(J, LJ, "K1", "Teststatistik"), theirs = t(30 * MIN);
  W.onSources = async () => { await db.conceptNotebook.update({ where: { id: rj.id }, data: { leaseUntil: theirs } }); };
  await sweep(J, T0);
  const gj = await get(rj.id);
  check("another sweep re-claimed the row while its sources were checked: the renewal fails — no generate, its lease untouched",
    W.onSources === null && calls("POST", UPLOAD).length === 1 && calls("POST", GENERATE).length === 0 && gj.leaseUntil?.getTime() === theirs.getTime()
    && gj.status === "pending" && gj.step === "uploaded", gj);

  console.log("§12 a failed download is not cached");
  const X = await account(), LX = await lecture(X, "Poweranalyse", [{ name: "Folien", missing: true }]);
  for (const id of ["busy-1", "busy-2"]) await row(X, LX.id, "video", id, `Anderswo ${id}`, { leaseUntil: t(15 * MIN) });
  const xs = [await video(X, LX, "K1", "Effektstärke"), await video(X, LX, "K2", "Teststärke")];
  await sweep(X, T0);
  const gx = await Promise.all(xs.map((r) => get(r.id)));
  check("one slot left (two kickoffs elsewhere), two rows of a lecture whose PDF cannot be read: the second, claimed after the first failed, downloads it again",
    js(W.downloads) === js([LX.urls[0], LX.urls[0]]) && gx.every((r) => r.status === "pending" && r.attempts === 1 && r.notebookId === null), { downloads: W.downloads, gx });
  check("nothing outside the two fake hosts", W.stray.length === 0, W.stray);
}

async function main() {
  await withDb("conceptnlm-4", run);
  if (failures()) {
    console.error(`\n${failures()} conceptnlm fix check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm fix checks passed.");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
