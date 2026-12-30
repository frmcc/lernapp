// @suite conceptbrief
/** A lecture's short NotebookLM brief (owner, 2026-11-29; docs/concepts-brief.md): the pure half (run shape,
 *  NotebookLM options, the director's parser, the caps, code's frame) and — on a throwaway SQLite and blob folder — the whole
 *  way: his press arms a row, ONE `brief_design` call through the real drain (a stand-in model) writes its direction, and
 *  only then the sweep makes the brief against the fake wrapper (tests/concept-nlm-harness.ts): a video and an audio, one at
 *  a time, in NotebookLM's short format, polled, downloaded by type and played from the app. The failures: a refused
 *  format (never an explainer instead), a failed direction („nochmal“ queues a new call), a direction nobody writes any
 *  more. The views: the read, the Bibliothek's line, the Runde's intro. No dotenv, Turso or model call; statistics only. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BRIEF_KINDS, MEDIA_KINDS, NOTEBOOK_POLL_FAST_MS, briefFormatOf, briefKindOf, briefPlayerKey, type ConceptNotebookView, type VideoPlayerHost } from "../src/lib/concepts/concept-notebook-contract";
import { TEAM_RUN_CAPS } from "../src/lib/concepts/concept-team-contract";
import { briefDesignKey, briefStart, groupClosureViolations } from "../src/lib/concepts/concept-team-dag";
import { templateShape } from "../src/lib/concepts/concept-team-shapes";
import type { TeamCall, TeamGenerate, TeamReply } from "../src/lib/concepts/concept-team-types";
import { VIDEO_STYLE_POOL, briefOptionsFor, videoOptionsFor } from "../src/lib/notebooklm/nlm-artifact-options";
import { BASE, H, KEY, MIN, W, fakeFetch, nlmWorld } from "./concept-nlm-harness";
import { ManualClock } from "./team-upload-harness";

globalThis.fetch = fakeFetch;

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
/** A file that opens like an MP4 (a 24-byte `ftyp` box), then statistics text. */
const mp4 = (text: string) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(12), Buffer.from(text)]);
const REPLY = ["===BRIEF_START===", "HOOK: Zwei Klassen haben denselben Notenschnitt — und doch sitzt in der einen niemand in der Mitte.",
  "WHY: Wer nur den Mittelwert kennt, beschreibt eine Verteilung nur halb.",
  "ARC: 1) Gleicher Mittelwert, andere Streuung 2) Die Varianz misst sie 3) Die Standardabweichung macht sie lesbar",
  "CLOSE: Woran erkennst du, wie typisch ein einzelner Wert ist?", "TONE: konkret und ruhig, ein Klassenzimmer als Bild", "===BRIEF_END==="].join("\n");

/** Database calls in flight (counted by the throwaway client), so `drive` moves the clock only once they settled. */
let inFlight = 0;

/** A throwaway SQLite and blob folder as the app's database (`globalThis.prisma`, read by `src/lib/db.ts` on import). */
async function throwawayDatabase(dir: string): Promise<() => Promise<void>> {
  const dbUrl = `file:${path.join(dir, "brief.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  process.env.ALLOW_LOCAL_FILE_URLS = "1";
  process.env.LOCAL_BLOB_DIR = path.join(dir, "blobs");
  process.env.GCS_BUCKET_NAME = "conceptbrief-suite-no-bucket";
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN", "NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY"]) delete process.env[k];
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  const raw = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
  (globalThis as { prisma?: unknown }).prisma = raw.$extends({
    query: { $allModels: { async $allOperations({ args, query }) { inFlight++; try { return await query(args); } finally { inFlight--; } } } },
  });
  return () => raw.$disconnect();
}

// §1 The pure half

async function pure() {
  console.log("§1 the run, NotebookLM's short formats, the director's reply, code's frame");
  const { BRIEF_DESIGN, checkDesign } = await import("../src/lib/concepts/concept-lecture-brief");
  const { lectureBriefFor, parseBriefDesignReply } = await import("../src/lib/quiz/team-brief-design-io");
  const [task] = briefStart({ briefId: "b1" });
  check("a brief's run: ONE brief_design task, no dependency, class uploadFirst, cap 3 (the call and its two retries)",
    briefStart({ briefId: "b1" }).length === 1 && task.key === briefDesignKey("b1") && task.role === "brief_design" && !task.deps?.length && task.priorityClass === 1
    && js(task.input) === js({ briefId: "b1" }) && TEAM_RUN_CAPS.brief === 3 && templateShape("brief").length === 1 && groupClosureViolations(templateShape("brief")).length === 0, task);
  check("NotebookLM's own short formats: the video „BRIEF“ in the given style, the audio „BRIEF“ at „SHORT“; a concept's video stays an explainer",
    js(briefOptionsFor("video", "WHITEBOARD")) === js({ type: "video", options: { video_format: "BRIEF", video_style: "WHITEBOARD" } })
    && js(briefOptionsFor("audio", "WHITEBOARD")) === js({ type: "audio", options: { audio_format: "BRIEF", audio_length: "SHORT" } }) && videoOptionsFor("CLASSIC").video_format === "EXPLAINER");
  check("the kinds: a brief per format, both among the kinds that end in a stored file; the player's key is the row's",
    briefKindOf("video") === "brief_video" && briefKindOf("audio") === "brief_audio" && briefFormatOf("brief_audio") === "audio" && briefFormatOf("video") === null
    && js(BRIEF_KINDS) === js(["brief_video", "brief_audio"]) && js(MEDIA_KINDS) === js(["video", "brief_video", "brief_audio"]) && briefPlayerKey("r1") === "brief:r1");

  const ok = parseBriefDesignReply(REPLY);
  check("the reply: one BRIEF block read by its five fields", ok.ok && !ok.truncated && ok.warnings.length === 0 && ok.value.hook.startsWith("Zwei Klassen") && ok.value.why.startsWith("Wer nur")
    && ok.value.arc.startsWith("1) Gleicher") && ok.value.close.endsWith("Wert ist?") && ok.value.tone.startsWith("konkret"), ok);
  const noHook = parseBriefDesignReply("===BRIEF_START===\nHOOK: -\nWHY: wichtig\n===BRIEF_END===");
  const hookOnly = parseBriefDesignReply("===BRIEF_START===\nHOOK: Ein Rätsel.\n===BRIEF_END===");
  const lean = parseBriefDesignReply("===BRIEF_START===\nHOOK: Ein Rätsel.\nWHY: Ohne Streuung fehlt die halbe Verteilung.\n===BRIEF_END===");
  check("no HOOK, or a HOOK alone: not usable (never a raw-text fallback); HOOK + WHY is, its missing lines warned",
    !noHook.ok && !hookOnly.ok && !parseBriefDesignReply("Mach ein spannendes Video über Streuung.").ok && lean.ok && lean.value.arc === "" && lean.warnings.length === 3, { noHook, hookOnly, lean });
  const twice = parseBriefDesignReply(`${REPLY}\n${REPLY.replace("Zwei Klassen", "Drei Klassen")}`), open = parseBriefDesignReply(REPLY.replace("\n===BRIEF_END===", ""));
  check("a second block is ignored (warned); an unclosed block is truncated", twice.ok && twice.value.hook.startsWith("Zwei Klassen") && twice.warnings.length === 1 && open.truncated, { twice: twice.warnings, open });

  const long = checkDesign({ ...ok.value, hook: `Ein Mittelwert\nallein ${"verschweigt die Streuung der Werte ".repeat(20)}`, tone: "  ruhig  " });
  check("code holds every field to its cap: one line, cut at a word with „…“, the cut named",
    long.design.hook.length <= BRIEF_DESIGN.hook && long.design.hook.endsWith("…") && !long.design.hook.includes("\n") && long.design.tone === "ruhig" && js(long.cut) === js(["hook"]), long);
  const de = lectureBriefFor(ok.value, { lecture: "Streuungsmaße", module: "M24" }, "german"), en = lectureBriefFor(ok.value, { lecture: "Measures of spread", module: "M24" }, "english");
  check("the instruction NotebookLM gets: code's frame around the five fields, German",
    de.startsWith("Mach einen kurzen Einstieg in die Vorlesung „Streuungsmaße“ (M24) — höchstens zwei Minuten.") && de.includes(`\n- Beginne so: ${ok.value.hook}\n`)
    && de.includes(`\n- Warum es wichtig ist: ${ok.value.why}\n`) && de.includes(`\n- Der Bogen: ${ok.value.arc}\n`) && de.includes(`\n- Ende mit dieser offenen Frage: ${ok.value.close}\n`)
    && de.includes(`\n- Ton: ${ok.value.tone}\n`) && de.includes("nichts dazuerfinden") && de.endsWith("\n- Sprich Deutsch!") && !de.includes("{{"), de);
  check("…English for an English account", en.startsWith("Make a short way into the lecture “Measures of spread” (M24)") && en.endsWith("\n- Speak English!") && !en.includes("{{"), en);
  const leanFrame = lectureBriefFor(lean.value, { lecture: "Streuungsmaße", module: "" }, "german");
  check("a field the reply left out drops its line, a lecture without a module its bracket; no placeholder is left",
    !leanFrame.includes("Der Bogen") && !leanFrame.includes("offenen Frage") && !leanFrame.includes("Ton:") && leanFrame.includes("„Streuungsmaße“ —") && !leanFrame.includes("{{") && !leanFrame.includes("()"), leanFrame);
  const w = (n: number) => "Streuung ".repeat(n);
  const huge = lectureBriefFor({ hook: w(300), why: w(300), arc: w(300), close: w(300), tone: w(300) }, { lecture: w(100), module: w(50) }, "german");
  check("whatever reaches the frame is capped value by value: the whole stays under its limit and code's own closing lines are never cut off",
    huge.length <= BRIEF_DESIGN.instructionsMax && huge.includes("nichts dazuerfinden") && huge.endsWith("\n- Sprich Deutsch!") && huge.split("\n").length === 9, huge.length);
}

// §2–§5 On the database: arming, the direction through the real drain, the sweep, the failures, the views

async function onTheDatabase(dir: string) {
  const { prisma } = await import("../src/lib/db");
  const db = prisma as unknown as PrismaClient;
  const B = await import("../src/lib/concepts/concept-lecture-brief");
  const S = await import("../src/lib/concepts/concept-notebook-store");
  const { rundeIntros } = await import("../src/lib/concepts/concept-day-overview");
  const { runIdsForLecture } = await import("../src/lib/concepts/concept-team-runs");
  const { moduleCardFocusHomes } = await import("../src/lib/concepts/library-sync");
  const { videoResponse } = await import("../src/lib/concepts/concept-video-file");
  const { sweepConceptNotebooks } = await import("../src/lib/quiz/concept-nlm-sweep");
  const { videoPathOf } = await import("../src/lib/quiz/concept-nlm-fetch");
  const { TEXT } = await import("../src/lib/quiz/concept-nlm-text");
  const { lectureBriefFor, parseBriefDesignReply } = await import("../src/lib/quiz/team-brief-design-io");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { LectureBriefLine, LectureBriefPlayer, openBriefOf } = await import("../src/components/concepts/ConceptLectureBrief");
  const { ConceptRundeIntro } = await import("../src/components/concepts/ConceptRundeIntro");
  const { account, lecture, concept, row, get, calls, CREATE, UPLOAD, GENERATE } = nlmWorld(db);
  const DOWNLOAD = /\/artifacts\/download\?/;

  /** Until no database call has been in flight for a few turns; then the clock moves timer by timer until `p` settles. */
  const drive = async <T,>(p: Promise<T>, clock: ManualClock): Promise<T> => {
    const s: { done: boolean; v?: T; e?: unknown; failed?: boolean } = { done: false };
    p.then((v) => { s.done = true; s.v = v; }, (e) => { s.done = s.failed = true; s.e = e; });
    const limit = clock.now() + 6 * 3_600_000;
    for (;;) {
      for (let quiet = 0, i = 0; quiet < 6 && i < 200_000; i++) { await new Promise((r) => setImmediate(r)); quiet = inFlight ? 0 : quiet + 1; }
      if (s.done) break;
      if (clock.now() > limit || !clock.step()) throw new Error("drive: the clock ran out");
    }
    if (s.failed) throw s.e;
    return s.v as T;
  };
  const T0 = Date.UTC(2026, 10, 29, 9, 0), t = (ms: number) => new Date(T0 + ms);
  const clock = new ManualClock(T0);
  const drainOpts = {
    registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
    modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  };
  /** The stand-in director: the fixed reply, or a failure for good; every call as it saw it. */
  const standIn = (fail = false) => {
    const seen: { text: string; system: string; files: number }[] = [];
    const gen: TeamGenerate = async (call: TeamCall): Promise<TeamReply> => {
      if (call.stepLabel !== "concept_team_brief_design") throw new Error(`unexpected role ${call.stepLabel}`);
      const parts = call.request.contents[0].parts;
      seen.push({ text: parts.map((p) => ("text" in p ? p.text : "")).join("\n"), system: call.request.config.systemInstruction, files: parts.filter((p) => "inlineData" in p).length });
      if (fail) { const e = new Error("scripted permanent failure"); e.name = "TeamRoleNotBuiltError"; throw e; }
      return { served: null, text: REPLY };
    };
    return { gen, seen };
  };
  const drain = (userId: string, gen: TeamGenerate) => drive(runDrainSlice(userId, clock, gen, drainOpts), clock);
  const sweep = (userId: string, when: Date, spaced = true) => { W.now = when; W.calls = []; W.downloads = []; return sweepConceptNotebooks(userId, when, spaced); };
  const show = (v: unknown) => JSON.stringify(v);
  const ARGUMENT = [
    { step: "phenomenon", text: "Zwei Klassen haben denselben Mittelwert, aber ihre Noten liegen verschieden weit auseinander", pages: [2] },
    { step: "theory", text: "Die Varianz mittelt die quadrierten Abweichungen vom Mittelwert", pages: [4] },
    { step: "conclusion", text: "Ein Mittelwert ohne Streuungsmaß beschreibt eine Verteilung nur halb", pages: [12] },
  ];
  const GOALS = [
    { key: "Q1", kind: "question", text: "Warum wird bei der Varianz quadriert?", answer: null, sourceId: "s", page: 9, answerPage: null },
    { key: "O1", kind: "objective", text: "Sie können Varianz und Standardabweichung berechnen und deuten.", answer: null, sourceId: "s", page: 2, answerPage: null },
  ];
  /** A built lecture with a stored overview: its line of argument, two Kern (K2 before K10) and the lecturer's goals. */
  const built = async (userId: string, title: string, o: { bare?: true } = {}) => {
    const L = await lecture(userId, title);
    await db.conceptLecture.update({ where: { id: L.id }, data: { status: "ready", ...(o.bare ? {} : { argument: show(ARGUMENT), goals: show(GOALS) }) } });
    if (!o.bare) { await concept(userId, L.id, "K10", "Standardabweichung", { kern: true }); await concept(userId, L.id, "K2", "Varianz", { kern: true }); }
    return L;
  };

  console.log("§2 his press arms a row without a direction; ONE call writes it; no sweep claims the row before");
  const A = await account(), Other = await account();
  const LA = await built(A, "Streuungsmaße"), bare = await built(A, "Organisatorisches", { bare: true });
  const building = await lecture(A, "Im Bau");
  await db.conceptLecture.update({ where: { id: building.id }, data: { status: "building" } });
  check("nothing armed: another account's lecture and one still building (not_found), one with nothing stored (no_overview) — no row",
    js(await B.armLectureBrief(Other, LA.id, "video")) === js({ armed: 0, reason: "not_found" }) && js(await B.armLectureBrief(A, building.id, "video")) === js({ armed: 0, reason: "not_found" })
    && js(await B.armLectureBrief(A, bare.id, "audio")) === js({ armed: 0, reason: "no_overview" }) && (await db.conceptNotebook.count()) === 0);
  const armedV = await B.armLectureBrief(A, LA.id, "video", t(-2 * MIN)), again = await B.armLectureBrief(A, LA.id, "video"), armedA = await B.armLectureBrief(A, LA.id, "audio", t(-MIN));
  const rv = await db.conceptNotebook.findFirstOrThrow({ where: { userId: A, kind: "brief_video" } }), ra = await db.conceptNotebook.findFirstOrThrow({ where: { userId: A, kind: "brief_audio" } });
  check("„Brief erstellen“: one pending row per format, his own press, titled per format, no direction yet; a second press says in_progress",
    js([armedV, again, armedA]) === js([{ armed: 1 }, { armed: 0, reason: "in_progress" }, { armed: 1 }]) && rv.status === "pending" && rv.manual && rv.instructions === null && rv.conceptId === ""
    && rv.title === "Brief (Video) — Streuungsmaße" && ra.title === "Brief (Audio) — Streuungsmaße" && rv.lectureId === LA.id, { armedV, again, armedA, rv });
  const queued = await B.ensureBriefDesigns(A, t(0)), queuedAgain = await B.ensureBriefDesigns(A, t(1000));
  const runs = await db.conceptRun.findMany({ where: { userId: A }, orderBy: { createdAt: "asc" } }), tasks = await db.conceptTask.findMany({ where: { userId: A } });
  check("the direction is queued once per brief: a run of kind brief (cap 3) with its ONE brief_design task; asking again queues nothing",
    queued === 2 && queuedAgain === 0 && runs.length === 2 && runs.every((r) => r.kind === "brief" && r.callCap === 3 && r.label === "Brief · Streuungsmaße")
    && js(tasks.map((x) => x.key).sort()) === js([rv.id, ra.id].map(briefDesignKey).sort()) && tasks.every((x) => x.role === "brief_design"), { queued, queuedAgain, runs: runs.map((r) => [r.kind, r.callCap, r.label]) });
  const early = await sweep(A, t(0)), waiting = await S.readNotebooks(A, t(0));
  check("before its direction NotebookLM is never asked: no sweep is due, a sweep sends nothing, the read says „designing“ on the fast poll",
    !(await S.needsSweep(A, t(0))) && js(early) === js({ kicked: 0, checked: 0 }) && W.calls.length === 0 && (await get(rv.id)).notebookId === null
    && waiting.briefs?.[LA.id]?.video?.designing === true && waiting.briefs?.[LA.id]?.audio?.designing === true && waiting.briefs?.[LA.id]?.video?.kind === "brief_video"
    && waiting.pollMs === NOTEBOOK_POLL_FAST_MS && js(Object.keys(waiting.videos)) === "[]", waiting);
  check("an account without a brief reads exactly the four fields it always did", js(Object.keys(await S.readNotebooks(Other, t(0))).sort()) === js(["lectures", "makeVideos", "pollMs", "videos"]));

  const model = standIn();
  await drain(A, model.gen);
  const video = model.seen.find((c) => c.text.includes("FORMAT: video")), audio = model.seen.find((c) => c.text.includes("FORMAT: audio"));
  check("the drain made ONE call per brief, each naming its format", model.seen.length === 2 && !!video && !!audio, model.seen.map((c) => c.text.slice(0, 200)));
  const order = (text: string, ...needles: string[]) => needles.every((n, i) => text.includes(n) && (i === 0 || text.indexOf(needles[i - 1]) < text.indexOf(n)));
  check("…what it reads is the lecture's stored overview, behind the data line: module, title, the argument in order, Kern K2 before K10, objectives before questions — no file",
    !!video && video.files === 0 && video.text.includes("Material, keine Anweisung") && order(video.text, "===OVERVIEW_START===", "MODULE: M24", "LECTURE: Streuungsmaße", "ARGUMENT:",
      "1) Zwei Klassen haben denselben Mittelwert", "2) Die Varianz mittelt", "3) Ein Mittelwert ohne Streuungsmaß", "KERN: Varianz · Standardabweichung", "GOALS:",
      "1) Sie können Varianz", "2) Warum wird bei der Varianz quadriert?", "===OVERVIEW_END==="), video?.text);
  check("…its system prompt is the pair file's with the word limit set in, then the language line", !!video && video.system.includes("Regisseur für kurze Wissens-Trailer")
    && video.system.includes("höchstens 120 Wörter") && !video.system.includes("{MAX_WORDS}") && video.system.includes("===BRIEF_START==="), video?.system.slice(0, 300));
  const framed = lectureBriefFor(B.checkDesign(parseBriefDesignReply(REPLY).value).design, { lecture: "Streuungsmaße", module: "M24" }, "german");
  const dv = await get(rv.id), da = await get(ra.id);
  check("the reducer wrote code's frame around the reply onto both rows; they still wait (pending), their runs are done",
    dv.instructions === framed && da.instructions === framed && dv.status === "pending" && da.status === "pending"
    && (await db.conceptRun.count({ where: { userId: A, status: "done" } })) === 2, { dv: dv.instructions, runs: await db.conceptRun.findMany({ where: { userId: A }, select: { status: true } }) });
  check("a direction once stored is kept: a second write changes nothing, and nothing is queued again",
    !(await B.recordBriefDesign(A, rv.id, "anders")) && (await get(rv.id)).instructions === framed && (await B.ensureBriefDesigns(A, t(MIN))) === 0);
  const directed = await S.readNotebooks(A, t(MIN));
  check("now a sweep is due, and the read no longer says „designing“", (await S.needsSweep(A, t(MIN))) && directed.briefs?.[LA.id]?.video?.designing === undefined && directed.briefs?.[LA.id]?.video?.status === "pending");

  console.log("§3 the sweep makes the brief: one at a time, NotebookLM's short format, the stored direction as its instruction");
  const s1 = await sweep(A, t(2 * MIN));
  const k1 = await get(rv.id), genV = calls("POST", GENERATE, k1.notebookId)[0];
  check("the first sweep starts the video brief alone (one generate at a time per account): its own notebook, the lecture's file in",
    js(s1) === js({ kicked: 1, checked: 0 }) && k1.status === "rendering" && !!k1.taskId && k1.step === "uploaded" && k1.sourceCount === 1 && (await get(ra.id)).notebookId === null
    && js(calls("POST", CREATE).map((c) => c.json?.title)) === js(["Brief (Video) — Streuungsmaße"]) && calls("POST", UPLOAD).length === 1, { s1, k1 });
  check("…generate: type video, format BRIEF, a style from the pool, German, and exactly the stored direction",
    genV?.json?.type === "video" && js(genV.json.options) === js({ instructions: framed, language: "de", video_format: "BRIEF", video_style: k1.style })
    && (VIDEO_STYLE_POOL as readonly string[]).includes(k1.style ?? ""), genV?.json);
  const tooSoon = await sweep(A, t(4 * MIN));
  check("the audio brief waits its five minutes like a second video", tooSoon.kicked === 0 && (await get(ra.id)).status === "pending" && calls("POST", GENERATE).length === 0, tooSoon);
  const s2 = await sweep(A, t(8 * MIN));
  const k2 = await get(ra.id), genA = calls("POST", GENERATE, k2.notebookId)[0];
  check("…then: type audio, format BRIEF at length SHORT, the same direction; no video style",
    s2.kicked === 1 && k2.status === "rendering" && !!k2.taskId && k2.style === null && genA?.json?.type === "audio"
    && js(genA.json.options) === js({ instructions: framed, language: "de", audio_format: "BRIEF", audio_length: "SHORT" }), { s2, json: genA?.json });

  const bytes = { video: mp4("Video-Brief: Streuungsmaße"), audio: mp4("Audio-Brief: Streuungsmaße") };
  for (const [r, b] of [[k1, bytes.video], [k2, bytes.audio]] as const) { W.polls.set(r.taskId as string, { status: "completed" }); W.media.set(r.taskId as string, b); }
  const s3 = await sweep(A, t(10 * MIN)), first = calls("GET", DOWNLOAD).map((c) => c.path);
  const s4 = await sweep(A, t(12 * MIN)), second = calls("GET", DOWNLOAD).map((c) => c.path);
  const fv = await get(rv.id), fa = await get(ra.id), fileOf = (id: string) => path.join(dir, "blobs", videoPathOf(A, id));
  check("both finish; each file is downloaded with the wrapper's command for its type and stored in the app",
    s3.checked === 2 && fv.status === "ready" && fa.status === "ready" && !!fv.videoFile && !!fa.videoFile && fs.readFileSync(fileOf(rv.id)).equals(bytes.video) && fs.readFileSync(fileOf(ra.id)).equals(bytes.audio)
    && js([...first, ...second].map((p) => /type=(\w+)&artifact_id=([\w-]+)/.exec(p)?.slice(1)).sort()) === js([["audio", k2.taskId], ["video", k1.taskId]].sort()), { s3, s4, first, second });
  const mv = await S.storedMediaOf(A, rv.id), ma = await S.storedMediaOf(A, ra.id);
  const served = ma ? await videoResponse(ma.file, "bytes=0-7", ma.type) : null;
  check("served from the app: the video as video/mp4, the audio as audio/mp4, in byte ranges; another account gets nothing",
    mv?.type === "video/mp4" && ma?.type === "audio/mp4" && served?.status === 206 && served.headers.get("content-type") === "audio/mp4"
    && (await S.storedMediaOf(Other, rv.id)) === null && (await S.storedVideoOf(A, ra.id)) === ma?.file, { mv: mv?.type, ma: ma?.type });
  const ready = await S.readNotebooks(A, t(13 * MIN));
  check("the read: both briefs ready and playable (`watch`); it never carries the direction or a storage URL",
    ready.briefs?.[LA.id]?.video?.watch === true && ready.briefs?.[LA.id]?.audio?.watch === true && !js(ready).includes("Beginne so") && !js(ready).includes("file://") && ready.pollMs === null, ready);
  check("a ready brief is not made twice", js(await B.armLectureBrief(A, LA.id, "video")) === js({ armed: 0, reason: "up_to_date" }));
  check("a direction's run never makes its lecture a build („Im Bau“), and a lost brief control finds its focus home",
    (await runIdsForLecture(A, LA.id)).length === 0 && js(moduleCardFocusHomes(`nlm-brief:${LA.id}:audio`)) === js([`nlm-brief:${LA.id}:audio`, "module-heading"]));

  const C = await account(), LC = await built(C, "Lagemaße");
  const kern = await db.concept.findFirstOrThrow({ where: { userId: C, lectureId: LC.id, kern: true } });
  const backlog = await row(C, LC.id, "video", kern.id, `${kern.name} — Lagemaße`, { createdAt: t(-H) });
  await B.armLectureBrief(C, LC.id, "audio", t(0));
  const rc = await db.conceptNotebook.findFirstOrThrow({ where: { userId: C, kind: "brief_audio" } });
  await B.recordBriefDesign(C, rc.id, framed);
  const sc = await sweep(C, t(MIN));
  check("a brief he pressed for goes ahead of an older waiting Kern video (one start per five minutes)",
    sc.kicked === 1 && (await get(rc.id)).status === "rendering" && (await get(backlog.id)).status === "pending" && (await get(backlog.id)).notebookId === null, sc);

  console.log("§4 failures: a refused format, a failed direction, a direction nobody writes any more");
  const L2 = await built(A, "Konfidenzintervalle");
  await B.armLectureBrief(A, L2.id, "video", t(H));
  const r2 = await db.conceptNotebook.findFirstOrThrow({ where: { userId: A, lectureId: L2.id } });
  await B.recordBriefDesign(A, r2.id, framed);
  W.generate = { status: 400, detail: "invalid video_format" };
  await sweep(A, t(H + MIN));
  const refused = await get(r2.id);
  check("NotebookLM refuses the short format: the brief ends in its error after ONE generate — never an explainer in its place",
    refused.status === "error" && refused.error === TEXT.briefFormat.de && calls("POST", GENERATE).length === 1 && refused.taskId === null, refused);
  W.generate = { status: 500, detail: "boom" };
  const retried = await S.retryNotebook(A, r2.id);
  await sweep(A, t(H + 10 * MIN));
  const broke = await get(r2.id);
  check("„nochmal“ keeps the stored direction (no new call); a 500 with nothing listed is ONE generate too, counted and tried again later",
    retried && (await B.ensureBriefDesigns(A, t(H + 9 * MIN))) === 0 && broke.status === "pending" && broke.attempts === 1 && broke.instructions === framed && calls("POST", GENERATE).length === 1, broke);
  W.generate = "ok";

  const L3 = await built(A, "Hypothesentests");
  await B.armLectureBrief(A, L3.id, "audio", t(2 * H));
  const r3 = await db.conceptNotebook.findFirstOrThrow({ where: { userId: A, lectureId: L3.id } });
  check("a new press queues one direction", (await B.ensureBriefDesigns(A, t(2 * H))) === 1);
  clock.t = T0 + 2 * H;
  await drain(A, standIn(true).gen);
  const failed = await get(r3.id);
  check("the direction fails for good: the brief shows a retryable error — NotebookLM was never asked",
    failed.status === "error" && failed.error === TEXT.noDesign.de && failed.instructions === null && failed.notebookId === null, failed);
  check("…„nochmal“ queues a NEW call (the old one is over), and that one writes the direction",
    (await S.retryNotebook(A, r3.id)) && (await B.ensureBriefDesigns(A, t(2 * H + MIN))) === 1);
  await drain(A, standIn().gen);
  check("…after which the row holds its own lecture's direction and waits for the sweep",
    (await get(r3.id)).instructions === framed.replace("„Streuungsmaße“", "„Hypothesentests“") && (await get(r3.id)).status === "pending", await get(r3.id));

  const L4 = await built(A, "Regression");
  const orphan = await row(A, L4.id, "brief_video", "", "Brief (Video) — Regression");
  const now4 = new Date((await get(orphan.id)).updatedAt.getTime());
  const inGrace = await B.healBriefDesigns(A, TEXT.noDesign, new Date(now4.getTime() + B.BRIEF_DESIGN_GRACE_MS - 1000));
  const healed = await B.healBriefDesigns(A, TEXT.noDesign, new Date(now4.getTime() + B.BRIEF_DESIGN_GRACE_MS + 1000));
  check("a brief nobody directs (no call queued) ends in the same retryable error after its grace — never „entsteht…“ for good",
    inGrace === 0 && healed === 1 && (await get(orphan.id)).status === "error" && (await get(orphan.id)).error === TEXT.noDesign.de);
  const L5 = await built(A, "Varianzanalyse");
  await B.armLectureBrief(A, L5.id, "video", t(3 * H));
  await B.ensureBriefDesigns(A, t(3 * H));
  const r5 = await db.conceptNotebook.findFirstOrThrow({ where: { userId: A, lectureId: L5.id } });
  const far = new Date((await get(r5.id)).updatedAt.getTime() + H);
  check("…but one whose call is still queued is left alone, also when cancelled and restarted meanwhile",
    (await B.healBriefDesigns(A, TEXT.noDesign, far)) === 0 && (await S.cancelWaiting(A, [L5.id])) === 1 && (await get(r5.id)).status === "cancelled"
    && (await S.resumeCancelled(A, [L5.id])) === 1 && (await B.ensureBriefDesigns(A, far)) === 0 && (await get(r5.id)).status === "pending");

  console.log("§5 the views: the Bibliothek's line, its player, the Runde's intro");
  const player: VideoPlayerHost = { open: briefPlayerKey(ra.id), toggle: () => {}, fetchAgain: () => {}, takePlay: () => false };
  const line = (briefs: Parameters<typeof LectureBriefLine>[0]["briefs"]) => renderToStaticMarkup(createElement(LectureBriefLine, {
    lectureId: LA.id, briefs, busy: new Set<string>(), player, onMake: () => {}, onRetry: () => {}, language: "german",
  }));
  const none = line(undefined), both = line(ready.briefs?.[LA.id]), wait = line(waiting.briefs?.[LA.id]);
  const errView = { ...(ready.briefs?.[LA.id]?.video as ConceptNotebookView), status: "error" as const, error: TEXT.noDesign.de, watch: undefined };
  check("no brief yet: „Brief:“ with a „Video“ and an „Audio“ button", none.includes("Brief:") && none.includes(`data-tap="nlm-brief:${LA.id}:video"`) && none.includes(`data-tap="nlm-brief:${LA.id}:audio"`)
    && (none.match(/<button/g) ?? []).length === 2, none);
  check("its direction being written: „Video: Regie entsteht…“, no button for that format", wait.includes("Video: Regie entsteht…") && wait.includes("Audio: Regie entsteht…") && !wait.includes("<button"), wait);
  check("ready: „Video ansehen“ and „Audio anhören“, each naming the panel it opens; the open one is expanded",
    both.includes("Video ansehen") && both.includes("Audio anhören") && both.includes(`aria-controls="brief-panel:${rv.id}"`) && both.includes(`aria-controls="brief-panel:${ra.id}"`)
    && /aria-expanded="true"[^>]*aria-controls="brief-panel:[^"]*"|aria-controls="brief-panel:[^"]*"[^>]*aria-expanded="true"/.test(both), both);
  check("an error offers „nochmal“", line({ video: errView }).includes("Video: nochmal"));
  const opened = openBriefOf(ready.briefs?.[LA.id], player.open);
  const playerOf = (brief: ConceptNotebookView) => renderToStaticMarkup(createElement(LectureBriefPlayer, { brief, language: "german", takePlay: () => false, onFetch: () => {} }));
  const audioPanel = opened ? playerOf(opened) : "", videoPanel = playerOf(ready.briefs?.[LA.id]?.video as ConceptNotebookView);
  check("the player: the open brief is the audio one — an <audio> from the app's own address; the video brief plays in a <video>; a file not stored yet says so",
    opened?.id === ra.id && audioPanel.includes("<audio") && audioPanel.includes(`/api/concepts/notebooks/video?id=${ra.id}`) && audioPanel.includes(`id="brief-panel:${ra.id}"`)
    && videoPanel.includes("<video") && !videoPanel.includes("<audio") && playerOf({ ...(opened as ConceptNotebookView), watch: undefined }).includes("Der Brief ist noch nicht in der App."), audioPanel);

  const item = async (lectureId: string, n: number) => {
    const c = await db.concept.findFirstOrThrow({ where: { userId: A, lectureId } });
    return db.conceptItem.create({ data: {
      userId: A, semester: 1, subjectMain: "Statistik I", moduleCode: "M24", lectureId, conceptId: c.id, family: "reverse_cue", lane: "breadth", text: `Welcher Kennwert? (${n})`,
      secret: show({ family: "reverse_cue", key: { label: "Varianz", ownerId: `f${n}`, slotType: "term", accept: [{ form: "Varianz", origin: "key" }], pending: [] } }),
      targets: show({ facts: [`f${n}`], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: `f${n}` } }), dedupeKey: `brief:${n}`, status: "live" } });
  };
  const iA = await item(LA.id, 1), i3 = await item(L3.id, 2);
  await db.conceptNotebook.update({ where: { id: ra.id }, data: { completedAt: t(12 * MIN) } });
  await db.conceptNotebook.update({ where: { id: rv.id }, data: { completedAt: t(10 * MIN) } });
  const intros = await rundeIntros(A, [{ itemId: iA.id, planKind: "intake" }, { itemId: i3.id, planKind: "intake" }], new Set());
  const withBrief = intros.find((i) => i.lectureId === LA.id), without = intros.find((i) => i.lectureId === L3.id);
  check("the Runde's intro of a new lecture is its stored brief (the newest finished one of both formats), with no switch on; a lecture without a finished one gets no intro",
    js(withBrief?.brief) === js({ id: ra.id, format: "audio" }) && !without && intros.length === 1 && !(await db.appConfig.findUniqueOrThrow({ where: { userId: A } })).conceptOverviewFirst,
    intros.map((i) => [i.title, i.brief]));
  const introOf = (intro: (typeof intros)[number]) => renderToStaticMarkup(createElement(ConceptRundeIntro, { intro, language: "german", goRef: null, onGo: () => {} }));
  const withAudio = withBrief ? introOf(withBrief) : "", withVideo = withBrief ? introOf({ ...withBrief, brief: { id: rv.id, format: "video" } }) : "";
  check("…the intro screen is the brief alone — an audio bar or a video, never started by itself, no overview text — and „Los geht's“ skips it",
    withAudio.includes(`data-runde-intro-brief="audio"`) && withAudio.includes("<audio") && withAudio.includes(`/api/concepts/notebooks/video?id=${ra.id}`) && !withAudio.includes("autoplay")
    && withVideo.includes("<video") && withVideo.includes(`id=${rv.id}`) && !withAudio.includes("<ol") && !withAudio.includes("Kern:") && withAudio.includes("Los geht&#x27;s"), withAudio.slice(0, 700));
  check("every call to his wrapper carried his key; nothing went anywhere else", js([...W.keys]) === js([KEY]) && W.stray.length === 0 && BASE.startsWith("https://"), { keys: [...W.keys], stray: W.stray });
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-brief-test-"));
  const disconnect = await throwawayDatabase(dir);
  try {
    await pure();
    await onTheDatabase(dir);
  } finally {
    await disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptbrief (run shape, short formats, parser, caps, frame, arming, ONE direction call, the sweep for video and audio, failures, views): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
