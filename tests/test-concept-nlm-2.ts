// @suite conceptnlm
// Konzept × NotebookLM, the sweep against a fake wrapper: kickoffs, the brief sent, polls, STOP classes, adoption, resumes
/*
 * npm run test:conceptnlm — a throwaway SQLite (tests/module-db-harness.ts), no dotenv, no Turso, no model call; statistics
 * only. `src/lib/quiz/concept-nlm-sweep.ts › sweepConceptNotebooks` runs against a fake wrapper: `globalThis.fetch` is
 * swapped, every account has its own wrapper (`AppConfig.notebookLmUrl` https://nlm.example.test + a suite key), so no
 * env URL or key is read; the archive is https://files.example.test. Covered: gate and endpoint (none: the due rows
 * wait an hour with „NotebookLM ist hier nicht eingerichtet“), a video to rendering
 * with the brief's instructions and options, a lecture to ready (title = the lecture's, its PDF uploaded, one download
 * per sweep), completion polls (done, pending, gone, failed, quota, HTTP error, overdue), quota STOP deferring the rest
 * and the resume 5 h later, a sign-in STOP, the notebook limit (an hour's wait), adopting a video after a generate
 * timeout, resumes at step created/uploaded, the empty-shell delete only without a source, partial files, the 3-day
 * give-up of a row with a counted failure (and after a retry, through the „creating“ marker a refused create leaves).
 * The fixes' resumes and stops: tests/test-concept-nlm-4.ts and -6.
 */
import type { PrismaClient } from "@prisma/client";
import { check, failures, withDb } from "./module-db-harness";
import { H, KEY, MIN, W, fakeFetch, js, nlmWorld } from "./concept-nlm-harness";

globalThis.fetch = fakeFetch;

async function run(db: PrismaClient) {
  for (const k of ["NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY", "ALLOW_LOCAL_FILE_URLS"]) delete process.env[k];
  process.env.GCS_BUCKET_NAME = "conceptnlm-suite-no-bucket";
  const { sweepConceptNotebooks } = await import("../src/lib/quiz/concept-nlm-sweep");
  const { armLectureVideos, readNotebooks, retryNotebook } = await import("../src/lib/concepts/concept-notebook-store");
  const { NOTEBOOK_POLL_MS } = await import("../src/lib/concepts/concept-notebook-contract");
  const { briefInputOf, videoBriefFor } = await import("../src/lib/quiz/concept-nlm-brief");
  const { styleLabel, VIDEO_STYLE_POOL } = await import("../src/lib/notebooklm/nlm-artifact-options");
  const { notebookUrlOf } = await import("../src/lib/notebooklm/nlm-notebook-ops");
  type Style = Parameters<typeof styleLabel>[0];
  const { account, lecture, concept, row, get, calls, CREATE, UPLOAD, GENERATE, LIST, fakeNb, at, near } = nlmWorld(db);
  const sweep = (userId: string, when: Date) => { W.now = when; W.calls = []; W.downloads = []; return sweepConceptNotebooks(userId, when, false); };
  const T0 = new Date(), t = (ms: number) => new Date(T0.getTime() + ms);

  console.log("§1 gate and endpoint");
  const off = await account("german", { notebookLmOverride: false });
  const noEp = await account("german", { notebookLmUrl: null, notebookLmKey: null });
  const quiet: boolean[] = [], held: Awaited<ReturnType<typeof get>>[] = [];
  for (const u of [off, noEp]) {
    const L = await lecture(u, "Lagemaße");
    const r = await row(u, L.id, "lecture", "", "Lagemaße");
    quiet.push(js(await sweep(u, T0)) === js({ kicked: 0, checked: 0 }) && W.calls.length === 0 && W.downloads.length === 0);
    held.push(await get(r.id));
  }
  const [ho, hn] = held;
  check("no gate, or no wrapper at all (neither his own nor the env's): nothing sent, nothing kicked", quiet.every(Boolean), quiet);
  check("…no gate: the row untouched; no wrapper: it waits an hour with „NotebookLM ist hier nicht eingerichtet“, no failure counted, the slow poll",
    ho.leaseUntil === null && ho.notBefore === null && ho.error === null && hn.status === "pending" && hn.leaseUntil === null && hn.attempts === 0
    && near(hn.notBefore, T0.getTime() + H) && hn.error === "NotebookLM ist hier nicht eingerichtet" && (await readNotebooks(noEp, T0)).pollMs === NOTEBOOK_POLL_MS, [ho, hn]);

  console.log("§2 kickoff: videos to rendering, a lecture to ready");
  const A = await account();
  const LA = await lecture(A, "Lagemaße");
  const K1 = await concept(A, LA.id, "K1", "Median", { pageFrom: 4, pageTo: 6, card: js({ v: 1, definition: "Der Median teilt eine geordnete Stichprobe in zwei gleich große Hälften." }) });
  const K2 = await concept(A, LA.id, "K2", "Modus");
  const v1 = await row(A, LA.id, "video", K1.id, "Median — Lagemaße");
  const v2 = await row(A, LA.id, "video", K2.id, "Modus — Lagemaße");
  const lA = await row(A, LA.id, "lecture", "", "Lagemaße");
  const gone = await row(A, LA.id, "video", "nope", "Weg — Lagemaße");
  const s1 = await sweep(A, T0);
  const [r1, r2, rl, rg] = await Promise.all([v1, v2, lA, gone].map((r) => get(r.id)));
  check("sweep: three kicked, nothing to check", js(s1) === js({ kicked: 3, checked: 0 }), s1);
  const style = r1.style as Style;
  const gen1 = calls("POST", GENERATE, r1.notebookId)[0];
  check("a video: rendering with its task, its style, the PDF in (step uploaded), polled at kickoff", r1.status === "rendering" && r1.step === "uploaded" && r1.sourceCount === 1
    && r1.taskId === W.nbs.get(r1.notebookId ?? "")?.videos[0]?.id && VIDEO_STYLE_POOL.includes(style) && near(r1.startedAt, T0.getTime()) && near(r1.checkedAt, T0.getTime())
    && r1.error === null && r1.misses === 0 && r1.notebookUrl === notebookUrlOf(r1.notebookId ?? "?"), r1);
  const brief = videoBriefFor(briefInputOf(K1, LA), "german", style);
  check("generate: type video, EXPLAINER, the row's style, German, and the brief of exactly this concept",
    gen1?.json?.type === "video" && js(gen1.json.options) === js({ instructions: brief, language: "de", video_format: "EXPLAINER", video_style: style }), gen1?.json);
  check("…the brief: only „Median“ of „Lagemaße“ (M24), as memorably as possible, pages 4–6, its gist, the style line aligned",
    brief.startsWith("Erkläre in diesem Video ausschließlich das Konzept „Median“ aus der Vorlesung „Lagemaße“ (M24) — so einprägsam wie nur möglich.")
    && brief.includes("\n- Fundstelle im Material: Seite 4–6\n") && brief.includes("\n- Worum es geht: Der Median teilt eine geordnete Stichprobe")
    && brief.includes("\n- Sprich Deutsch!") && brief.endsWith(`\n- Visueller Stil: ${styleLabel(style, "german")}`), brief);
  const brief2 = calls("POST", GENERATE, r2.notebookId)[0]?.json?.options?.instructions ?? "";
  check("…a concept without pages or gist: those lines dropped, no placeholder left", r2.status === "rendering" && brief2.includes("„Modus“")
    && !brief2.includes("Fundstelle") && !brief2.includes("Worum es geht") && !brief2.includes("{{"), brief2);
  const creates = calls("POST", CREATE), uploads = calls("POST", UPLOAD);
  check("one notebook per row, titled like the row (the lecture's exactly „Lagemaße“); none for a vanished concept",
    js(creates.map((c) => c.json?.title).sort()) === js(["Lagemaße", "Median — Lagemaße", "Modus — Lagemaße"]) && W.nbs.get(rl.notebookId ?? "")?.title === "Lagemaße", creates.map((c) => c.json));
  check("each notebook got the lecture PDF once, named with its extension, byte for byte; the archive was downloaded once for the sweep",
    uploads.length === 3 && new Set(uploads.map((c) => c.nb)).size === 3 && uploads.every((c) => c.file?.name === "Lagemasse.pdf" && c.file.bytes.equals(W.files.get(LA.urls[0]) as Buffer))
    && js(W.downloads) === js([LA.urls[0]]), { uploads: uploads.map((c) => [c.nb, c.file?.name]), downloads: W.downloads });
  check("the lecture notebook: ready, its source counted, no video asked", rl.status === "ready" && rl.step === "uploaded" && rl.sourceCount === 1 && rl.error === null
    && !!rl.completedAt && rl.notebookUrl === notebookUrlOf(rl.notebookId ?? "?") && calls("POST", GENERATE, rl.notebookId).length === 0, rl);
  check("a vanished concept: error „Konzept nicht mehr vorhanden“, no notebook", rg.status === "error" && rg.error === "Konzept nicht mehr vorhanden" && rg.notebookId === null, rg);
  check("every call to his wrapper carried his key; nothing went anywhere else; no lease left",
    js([...W.keys]) === js([KEY]) && W.stray.length === 0 && [r1, r2, rl, rg].every((r) => r.leaseUntil === null), { keys: [...W.keys], stray: W.stray });

  console.log("§3 completion polls");
  const early = await sweep(A, t(30_000));
  W.polls.set(r1.taskId ?? "", { status: "in_progress" });
  W.polls.set(r2.taskId ?? "", { status: "completed", url: "https://notebooklm.google.com/video" });
  const s3 = await sweep(A, t(2 * MIN));
  const [p1, p2] = await Promise.all([get(v1.id), get(v2.id)]);
  check("polled at kickoff: nothing due 30 s later; at 2 min both polled (?wait=false): one still rendering, one ready", js(early) === js({ kicked: 0, checked: 0 })
    && js(s3) === js({ kicked: 0, checked: 2 }) && calls("GET", /\/artifacts\/tasks\/[^/]+\?wait=false$/).length === 2 && p1.status === "rendering"
    && near(p1.checkedAt, T0.getTime() + 2 * MIN) && p2.status === "ready" && !!p2.completedAt && p2.error === null, { s3, p1: p1.status, p2: p2.status });
  const P = await account();
  const LP = await lecture(P, "Streuung");
  const rendering = async (tag: string, poll: Record<string, unknown> | number, data: Record<string, unknown> = {}) => {
    fakeNb(`nb-${tag}`, 1);
    W.polls.set(`task-${tag}`, poll);
    return row(P, LP.id, "video", `k-${tag}`, `Varianz ${tag} — Streuung`, { status: "rendering", step: "uploaded", notebookId: `nb-${tag}`,
      notebookUrl: notebookUrlOf(`nb-${tag}`), taskId: `task-${tag}`, startedAt: t(-10 * MIN), sourceCount: 1, ...data });
  };
  const q = {
    pend: await rendering("pend", { status: "pending" }, { misses: 3 }), nf1: await rendering("nf1", { status: "not_found" }),
    nf5: await rendering("nf5", { status: "not_found" }, { misses: 4 }), fail: await rendering("fail", { status: "failed", error: "Generation failed" }),
    quota: await rendering("quota", { status: "failed", error: "Generation failed", error_code: "USER_DISPLAYABLE_ERROR" }),
    last: await rendering("last", { status: "failed", error: "quota exceeded" }, { attempts: 2 }), http: await rendering("http", 500, { misses: 2 }),
    over: await rendering("over", { status: "in_progress" }, { startedAt: t(-4 * H) }),
  };
  const sp = await sweep(P, T0);
  const g = Object.fromEntries(await Promise.all(Object.entries(q).map(async ([k, r]) => [k, await get(r.id)] as const)));
  const deferred = (r: typeof g.nf5, attempts: number) => r.status === "pending" && r.step === "uploaded" && r.taskId === null && r.startedAt === null && r.attempts === attempts
    && near(r.notBefore, T0.getTime() + 5 * H) && r.error === `NotebookLM-Kontingent erschöpft — neuer Versuch ab ${at(r.notBefore as Date)}` && r.notebookId !== null;
  check("eight polled, none kicked (the deferred ones wait)", js(sp) === js({ kicked: 0, checked: 8 }), sp);
  check("pending → misses 0; not_found → misses + 1; a 500 on the poll → still rendering, misses kept; all polled now",
    g.pend.status === "rendering" && g.pend.misses === 0 && g.nf1.status === "rendering" && g.nf1.misses === 1 && g.http.status === "rendering" && g.http.misses === 2
    && Object.values(g).every((r) => near(r.checkedAt, T0.getTime()) && r.leaseUntil === null), Object.values(g).map((r) => [r.title, r.status, r.misses]));
  check("the fifth not_found and a quota failure (USER_DISPLAYABLE_ERROR): pending in the same notebook after the 5-hour window, attempts + 1",
    deferred(g.nf5, 1) && deferred(g.quota, 1), [g.nf5, g.quota]);
  check("a plain failure, a third quota failure: error „Video fehlgeschlagen: …“", g.fail.status === "error" && g.fail.error === "Video fehlgeschlagen: Generation failed"
    && g.last.status === "error" && g.last.attempts === 3 && g.last.error?.startsWith("Video fehlgeschlagen: quota exceeded") === true, [g.fail.error, g.last.error]);
  check("overdue (started 4 h ago, still pending): „Kein Abschluss gemeldet — bitte im Notebook nachsehen“, the link kept",
    g.over.status === "error" && g.over.error === "Kein Abschluss gemeldet — bitte im Notebook nachsehen" && g.over.notebookUrl === notebookUrlOf("nb-over"), g.over);

  console.log("§4 quota STOP and the resume 5 h later");
  const Q = await account();
  const LQ = await lecture(Q, "Lage und Streuung");
  for (const [i, name] of ["Mittelwert", "Median", "Modus", "Varianz", "Spannweite", "Quartil"].entries()) await concept(Q, LQ.id, `K${i + 1}`, name, { kern: true });
  const armedQ = await armLectureVideos(Q, LQ.id);
  W.generate = { status: 429, detail: "API rate limit or quota exceeded. Please wait before retrying." };
  const sq = await sweep(Q, T0);
  const qRows = await db.conceptNotebook.findMany({ where: { userId: Q }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const k = qRows.filter((r) => r.notebookId).length;
  check("six rows armed; the sweep stops at the first refusal: at most `concurrency` (3) generates, one notebook each, the most important first",
    armedQ.armed === 6 && sq.kicked === 0 && k >= 1 && k <= 3 && calls("POST", GENERATE).length === k && calls("POST", CREATE).length === k
    && qRows.every((r, i) => (i < k ? r.step === "uploaded" && !!r.notebookId : r.step === "" && r.notebookId === null)), { armedQ, sq, k, steps: qRows.map((r) => r.step) });
  check("every row deferred by the 5-hour window with the same text, attempts unchanged, no lease",
    qRows.every((r) => r.status === "pending" && r.attempts === 0 && r.leaseUntil === null && near(r.notBefore, T0.getTime() + 5 * H)
      && r.error === `NotebookLM-Kontingent erschöpft — neuer Versuch ab ${at(r.notBefore as Date)}`), qRows.map((r) => [r.status, r.notBefore, r.error]));
  check("an hour later: nothing is sent", js(await sweep(Q, t(H))) === js({ kicked: 0, checked: 0 }) && W.calls.length === 0, W.calls);
  W.generate = "ok";
  const sq2 = await sweep(Q, t(5 * H + 3 * MIN));
  const q2 = await db.conceptNotebook.findMany({ where: { userId: Q }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  check("after the window: all six rendering; the started ones resume in their notebook (listed first, no second notebook or upload)",
    sq2.kicked === 6 && q2.every((r) => r.status === "rendering" && r.error === null && r.notBefore === null) && new Set(q2.map((r) => r.notebookId)).size === 6
    && calls("POST", CREATE).length === 6 - k && calls("POST", UPLOAD).length === 6 - k && q2.slice(0, k).every((r) => calls("GET", LIST, r.notebookId).length === 1
      && W.nbs.get(r.notebookId ?? "")?.sources.length === 1 && r.notebookId === qRows[q2.indexOf(r)].notebookId), { sq2, creates: calls("POST", CREATE).length });

  console.log("§5 sign-in and notebook-limit STOPs");
  const U = await account("english");
  const uRows: { id: string }[] = [];
  for (const title of ["Mean", "Median", "Mode", "Variance"]) uRows.push(await row(U, (await lecture(U, title)).id, "lecture", "", title));
  W.create = { status: 401, detail: "Authentication expired or invalid. Redirected to: https://accounts.google.com/" };
  await sweep(U, T0);
  const u = await Promise.all(uRows.map((r) => get(r.id)));
  check("sign-in expired (the create's plain Error, read by its text): STOP — every row pending for an hour, English text, attempts unchanged, no notebook",
    calls("POST", CREATE).length >= 1 && calls("POST", CREATE).length <= 3 && calls("POST", UPLOAD).length === 0 && u.every((r) => r.status === "pending"
      && r.attempts === 0 && r.notebookId === null && near(r.notBefore, T0.getTime() + H) && r.error === "NotebookLM sign-in expired — an admin renews it in Settings › Advanced"), u.map((r) => [r.status, r.error]));
  const N = await account();
  const nRows: { id: string }[] = [];
  for (const title of ["Kovarianz", "Korrelation", "Regression", "Residuen", "Bestimmtheitsmaß"]) nRows.push(await row(N, (await lecture(N, title)).id, "lecture", "", title));
  W.create = { status: 500, detail: "Cannot create notebook: account appears to be at or very near the NotebookLM notebook limit (500/500 owned notebooks reported)." };
  await sweep(N, T0);
  W.create = null;
  const nn = await Promise.all(nRows.map((r) => get(r.id)));
  const LIMIT = "NotebookLM-Notebook-Limit erreicht — alte Notebooks löschen";
  check("notebook limit: a wait, never an end — every row pending an hour with „…Limit erreicht…“, attempts unchanged; at most `concurrency` creates",
    nn.every((r) => r.status === "pending" && r.attempts === 0 && r.error === LIMIT && near(r.notBefore, T0.getTime() + H))
    && calls("POST", CREATE).length >= 1 && calls("POST", CREATE).length <= 3, nn.map((r) => [r.status, r.error]));

  console.log("§6 a generate that timed out");
  const T = await account("english");
  const LT = await lecture(T, "Dispersion");
  const KT1 = await concept(T, LT.id, "K1", "Variance", { pageFrom: 7, pageTo: 7, card: js({ v: 1, definition: "The mean squared deviation from the mean." }) });
  const t1 = await row(T, LT.id, "video", KT1.id, "Variance — Dispersion");
  W.generate = "timeout-lands";
  await sweep(T, T0);
  const a1 = await get(t1.id);
  const optsT = calls("POST", GENERATE, a1.notebookId)[0]?.json?.options;
  check("the generate went through although its answer never came: the listed video adopted, no second generate",
    a1.status === "rendering" && a1.taskId === W.nbs.get(a1.notebookId ?? "")?.videos[0]?.id && calls("POST", GENERATE, a1.notebookId).length === 1
    && calls("GET", LIST, a1.notebookId).length === 1, a1);
  check("…an English brief: the EN half, language en, the style line in English", optsT?.language === "en" && optsT.instructions === videoBriefFor(briefInputOf(KT1, LT), "english", a1.style as Style)
    && optsT.instructions.includes("\n- Where it is in the material: page 7\n") && optsT.instructions.includes("\n- Speak English!")
    && optsT.instructions.endsWith(`\n- Visual style: ${styleLabel(a1.style as Style, "english")}`), optsT);
  const t2 = await row(T, LT.id, "video", (await concept(T, LT.id, "K2", "Range")).id, "Range — Dispersion");
  W.generate = "timeout";
  await sweep(T, t(MIN));
  const a2 = await get(t2.id);
  check("timed out and nothing listed: an ordinary failure, retried in 15 min in the same notebook (step uploaded)", a2.status === "pending" && a2.attempts === 1
    && a2.step === "uploaded" && !!a2.notebookId && near(a2.notBefore, T0.getTime() + 16 * MIN) && a2.error === `Failed — next try from ${at(a2.notBefore as Date, true)}`
    && calls("POST", GENERATE, a2.notebookId).length === 1, a2);
  fakeNb("nb-t3", 1, [{ id: "vid-failed", created_at: t(-MIN).toISOString(), status: 4 }, { id: "vid-live", created_at: t(-20 * MIN).toISOString(), status: 1 }]);
  const t3 = await row(T, LT.id, "video", (await concept(T, LT.id, "K3", "Quartile")).id, "Quartile — Dispersion", { notebookId: "nb-t3", step: "uploaded", attempts: 1 });
  W.generate = "ok";
  await sweep(T, t(17 * MIN));
  const [b2, b3] = await Promise.all([get(t2.id), get(t3.id)]);
  check("resumed at step uploaded: no new notebook, no upload; the retry generates once, a notebook with a live video adopts it without a generate",
    calls("POST", CREATE).length === 0 && calls("POST", UPLOAD).length === 0 && b2.status === "rendering" && b2.notebookId === a2.notebookId
    && calls("POST", GENERATE, b2.notebookId).length === 1 && b3.status === "rendering" && b3.taskId === "vid-live" && calls("POST", GENERATE, "nb-t3").length === 0, [b2, b3]);

  console.log("§7 resumes at step created, partial files, the 3-day give-up");
  const R = await account();
  const LR = await Promise.all(["Wahrscheinlichkeit", "Zufallsvariable", "Erwartungswert", "Verteilungen"].map((title) => lecture(R, title)));
  fakeNb("nb-r1"); fakeNb("nb-r2", 1); fakeNb("nb-r3", 1);
  const rr1 = await row(R, LR[0].id, "lecture", "", "Wahrscheinlichkeit", { notebookId: "nb-r1", step: "created" });
  const rr2 = await row(R, LR[1].id, "lecture", "", "Zufallsvariable", { notebookId: "nb-r2", step: "created" });
  const rr3 = await row(R, LR[2].id, "video", (await concept(R, LR[2].id, "K1", "Erwartungswert")).id, "Erwartungswert — Erwartungswert", { notebookId: "nb-r3", step: "created" });
  const LPart = await lecture(R, "Normalverteilung", [{ name: "Folien" }, { name: "Skript", missing: true }]);
  const part = await row(R, LPart.id, "lecture", "", "Normalverteilung");
  const stale = await row(R, LR[3].id, "lecture", "", "Verteilungen", { error: "Fehlgeschlagen — neuer Versuch ab 09:00", attempts: 1, createdAt: t(-4 * 24 * H) });
  await sweep(R, T0);
  const [x1, x2, x3, xp, xs] = await Promise.all([rr1, rr2, rr3, part, stale].map((r) => get(r.id)));
  check("crashed after the create: the empty notebook gets the PDF (no second notebook); one whose PDF got in needs no upload; a video goes on to generate",
    calls("POST", UPLOAD, "nb-r1").length === 1 && calls("POST", UPLOAD, "nb-r2").length === 0 && calls("POST", UPLOAD, "nb-r3").length === 0
    && x1.status === "ready" && x1.notebookId === "nb-r1" && x2.status === "ready" && x2.sourceCount === 1 && x3.status === "rendering" && x3.notebookId === "nb-r3", [x1, x2, x3]);
  check("one of two files unreadable: the notebook is made with the other, ready, „1 von 2 Dateien konnten nicht geladen werden“",
    js(calls("POST", CREATE).map((c) => c.json?.title)) === js(["Normalverteilung"]) && xp.status === "ready" && xp.sourceCount === 1
    && xp.error === "1 von 2 Dateien konnten nicht geladen werden" && calls("POST", UPLOAD, xp.notebookId).map((c) => c.file?.name).join() === "Folien.pdf", xp);
  check("a row failing for over 3 days: „Nach 3 Tagen ohne Erfolg abgebrochen“, nothing sent for it", xs.status === "error" && xs.error === "Nach 3 Tagen ohne Erfolg abgebrochen"
    && xs.notebookId === null && calls("POST", CREATE).length === 1, xs);

  console.log("§8 the empty shell");
  const E = await account();
  const e1 = await row(E, (await lecture(E, "Stichproben")).id, "lecture", "", "Stichproben");
  W.upload = { status: 500, detail: "upload refused" };
  await sweep(E, T0);
  const f1 = await get(e1.id);
  const shell = calls("POST", CREATE).length === 1 ? W.calls.find((c) => c.method === "DELETE")?.nb : undefined;
  check("no file got in and the notebook lists none: it is deleted, the row forgets it and retries in 15 min", !!shell && !W.nbs.has(shell) && f1.notebookId === null
    && f1.notebookUrl === null && f1.step === "" && f1.status === "pending" && f1.attempts === 1 && near(f1.notBefore, T0.getTime() + 15 * MIN)
    && f1.error === `Fehlgeschlagen — neuer Versuch ab ${at(f1.notBefore as Date)}`, { shell, f1 });
  const e2 = await row(E, (await lecture(E, "Schätzer")).id, "lecture", "", "Schätzer");
  W.upload = { status: 500, detail: "upload refused", lands: true };
  await sweep(E, t(MIN));
  const f2 = await get(e2.id);
  check("the upload errored but the source is listed: never deleted, the row keeps its notebook at step created", W.calls.every((c) => c.method !== "DELETE")
    && !!f2.notebookId && W.nbs.has(f2.notebookId) && f2.step === "created" && f2.status === "pending" && f2.attempts === 1, f2);
  W.upload = null;
  await sweep(E, t(20 * MIN));
  const [g1, g2] = await Promise.all([get(e1.id), get(e2.id)]);
  check("the retries: the first makes a fresh notebook, the second resumes in its own without uploading again", g1.status === "ready" && g2.status === "ready"
    && g2.notebookId === f2.notebookId && g2.sourceCount === 1 && calls("POST", CREATE).length === 1 && calls("POST", UPLOAD).length === 1
    && calls("POST", UPLOAD)[0].nb === g1.notebookId, [g1, g2]);
  const LM = await lecture(E, "Hypothesentests", [{ name: "Tests", missing: true }]);
  const e3 = await row(E, LM.id, "lecture", "", "Hypothesentests");
  await sweep(E, t(21 * MIN));
  const f3 = await get(e3.id);
  await db.conceptNotebook.update({ where: { id: e3.id }, data: { attempts: 2, notBefore: null } });
  await sweep(E, t(22 * MIN));
  const h3 = await get(e3.id);
  check("an archive that cannot be read makes no notebook at all; the third failure ends the row with a short reason",
    f3.status === "pending" && f3.attempts === 1 && f3.notebookId === null && W.calls.every((c) => c.method !== "POST" || !CREATE.test(c.path))
    && h3.status === "error" && h3.attempts === 3 && h3.error === "Fehlgeschlagen: Not Found" && js(W.downloads) === js(LM.urls), [f3, h3]);

  console.log("§9 the 3-day give-up after „nochmal“");
  const V = await account();
  const old = await row(V, (await lecture(V, "Varianzanalyse")).id, "lecture", "", "Varianzanalyse",
    { status: "error", attempts: 3, error: "Fehlgeschlagen: HTTP 502", createdAt: t(-4 * 24 * H) });
  const retried = await retryNotebook(V, old.id);
  W.create = { status: 429, detail: "API rate limit or quota exceeded. Please wait before retrying." };
  await sweep(V, T0);
  W.create = null;
  const waiting = await get(old.id);
  await sweep(V, t(5 * H + 5 * MIN));
  const resumed = await get(old.id);
  check("„nochmal“ on a row armed 4 days ago, then one quota deferral: after the window it is made (the give-up counts from his re-arm, not from createdAt)",
    retried && waiting.status === "pending" && resumed.status === "ready" && !!resumed.notebookId, { waiting: [waiting.status, waiting.error], resumed: [resumed.status, resumed.error] });
  check("…the refused create left the marker „creating“; the resume listed his notebooks first (none to adopt), then made exactly one",
    waiting.step === "creating" && waiting.notebookId === null && calls("GET", CREATE).length === 1 && calls("POST", CREATE).length === 1
    && W.calls.findIndex((c) => c.method === "GET" && CREATE.test(c.path)) < W.calls.findIndex((c) => c.method === "POST" && CREATE.test(c.path)), W.calls.map((c) => `${c.method} ${c.path}`));
  check("still nothing outside the two fake hosts", W.stray.length === 0, W.stray);
}

withDb("conceptnlm-2", run).then(() => {
  if (failures()) {
    console.error(`\n${failures()} conceptnlm sweep check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm sweep checks passed.");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
