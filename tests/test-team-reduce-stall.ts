// @suite teamstall
/**
 * „[team] reduce of … threw: fetch failed“ (prod, 2026-11-25/26: four uploads degraded, items missing) — its cause, its fix
 * and the way back, offline: a throwaway SQLite, no dotenv, no Turso, no model call, statistics only (root rule 12).
 *
 * The cause in one sentence: the quick author's draft pass screens every spelling of every reverse key against the whole
 * module lexicon in ONE synchronous stretch (seconds on a large module); Turso closes the idle HTTP socket meanwhile, nothing
 * reads that close while the event loop stands, and the reducer's next query is written onto the dead socket.
 *
 * The peer here is a real one: a child process that answers every POST on a kept-alive socket and closes a socket idle for
 * a few hundred ms (one second for the upload's), unannounced — as a database's HTTP edge does. Every query of the upload crosses it (one request per
 * query, as a query to Turso is), through `src/lib/db.ts › turnFirstFetch` as the libSQL client does since the fix.
 * Against the parent commit (plain fetch, the pass in one stretch) this file's upload ends as prod's did:
 * „reduce of qa:… (author_quick) threw: fetch failed“ three times, the same for its pro re-run, both tasks failed with
 * their replies kept, the run degraded, no item.
 */
// SECTIONS (grep "    // §"):
//   §1 a held event loop and the next request · §2 a pass in steps · §3 one upload over a large module ·
//   §4 the pass in one stretch and in steps, on real sockets · §5 failed reduces, reduced again
import { spawn } from "node:child_process";
import { BUILD_GAP, BUILD_NOTHING, BUILD_UNITS, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, drive, finish, openWorld, readerReply } from "./team-upload-harness";
import type { ReduceContext, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { QuickTaskInput } from "../src/lib/quiz/team-items-reads";
import type { QuickReply } from "../src/lib/quiz/team-items-parse";

/** The module's earlier units (six facts each): ~850 lexicon terms, a fraction of his larger modules. */
const UNITS = 120;
/** §1 and §4's peer closes a socket idle this long: the sequences there are timed, no gap comes near it unplanned. */
const IDLE_MS = 300;
/** The upload's peer (§3, §5): ~2,000 queries on a loaded machine, so some ordinary gap between two of them would land on
 *  a 300 ms edge and race the peer's close (a client's keep-alive outlives no server's in production: undici's own close
 *  comes first). One second still lies below a single draft step over the module (1.7–8 s), so the guard is exercised. */
const UPLOAD_IDLE_MS = 1_000;

const PEER = `
const net = require("node:net"), idle = Number(process.argv[1]), body = '{"ok":true}';
const srv = net.createServer((sock) => {
  let buf = "";
  sock.setTimeout(idle, () => sock.end());
  sock.on("error", () => {});
  sock.on("data", (d) => {
    buf += d.toString("latin1");
    for (;;) {
      const head = buf.indexOf("\\r\\n\\r\\n");
      if (head < 0) return;
      const len = Number(/content-length:\\s*(\\d+)/i.exec(buf.slice(0, head))?.[1] ?? 0);
      if (buf.length < head + 4 + len) return;
      const wait = Number(/x-delay:\\s*(\\d+)/i.exec(buf.slice(0, head))?.[1] ?? 0);
      buf = buf.slice(head + 4 + len);
      const answer = () => sock.write("HTTP/1.1 200 OK\\r\\ncontent-type: application/json\\r\\ncontent-length: " + body.length + "\\r\\n\\r\\n" + body);
      if (wait) setTimeout(answer, wait); else answer();
    }
  });
});
srv.listen(0, "127.0.0.1", () => console.log(srv.address().port));
`;
async function startPeer(idle: number): Promise<{ url: string; stop: () => void }> {
  const child = spawn(process.execPath, ["-e", PEER, String(idle)], { stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise<string>((resolve) => child.stdout.once("data", (d: Buffer) => resolve(d.toString().trim())));
  return { url: `http://127.0.0.1:${port}/v2/pipeline`, stop: () => child.kill() };
}
/** Hold the event loop, as a long pure pass does. */
const hold = (ms: number) => { const end = performance.now() + ms; while (performance.now() < end); };
type Failure = Error & { cause?: { message?: string; code?: string } };
const failure = (p: Promise<unknown>): Promise<Failure | null> => p.then(() => null, (e: unknown) => e as Failure);

// Statistics names for the module's earlier units.
const STEMS = ["varianz", "kovarianz", "korrelation", "regression", "stichprobe", "verteilung", "dichte", "streuung", "schätzung", "hypothese", "signifikanz", "teststärke", "effektstärke",
  "reliabilität", "validität", "skala", "quantil", "perzentil", "häufigkeit", "wahrscheinlichkeit", "abweichung", "prüfgröße", "kennzahl", "rangsumme", "kontingenz", "interaktion", "residuum",
  "konfidenz", "gewichtung", "messung"];
const PREFIXES = ["Teil", "Gesamt", "Fehler", "Zwischen", "Binnen", "Rest", "Stichproben", "Populations", "Rang", "Mehrfach", "Partial", "Neben"];
const MODS = ["", "der Stichprobe", "der Population", "nach Pearson", "nach Spearman", "erster Ordnung", "zweiter Ordnung", "bei Normalverteilung"];
const nameOf = (i: number) => {
  const mod = MODS[Math.floor(i / (STEMS.length * PREFIXES.length)) % MODS.length];
  return `${PREFIXES[Math.floor(i / STEMS.length) % PREFIXES.length]}${STEMS[i % STEMS.length]}${mod ? ` ${mod}` : ""}`;
};
/** Node's own fetch died on the closed socket up to undici 6.24 and 7.24 (Node 20.20, 22.22, 25.9; the image runs Node 20) and
 *  sees the close by itself from 6.27 and 7.30 (Node 22.23, 24.24; measured 2026-12-31). There the plain requests live: what
 *  they show about the defect is asserted only where Node has it, what the guard does is asserted everywhere. */
const [UNDICI, UNDICI_MINOR] = (process.versions.undici ?? "0.0").split(".").map(Number);
const FETCH_DIES = UNDICI < 6 || (UNDICI <= 7 && UNDICI_MINOR <= 24);
const socketGone = () => new TypeError("fetch failed", { cause: Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" }) });

async function main() {
  const peer = await startPeer(IDLE_MS), uploadPeer = await startPeer(UPLOAD_IDLE_MS);
  const post = (f: typeof fetch, delayMs = 0, url = peer.url) => f(url, { method: "POST", body: "{}", headers: delayMs ? { "x-delay": String(delayMs) } : {} }).then((r) => r.text());
  /** A request, then a moment in which the loop turns: the socket now rests, kept alive (as between two queries of a request). */
  const prime = async (f: typeof fetch) => { await post(f); await new Promise((resolve) => { setTimeout(resolve, 20); }); };
  let queries = 0, guarded: typeof fetch = fetch;
  // The world first: `src/lib/db.ts` picks its database when it is first imported.
  const w = await openWorld("team-reduce-stall", { beforeQuery: async () => { queries++; await post(guarded, 0, uploadPeer.url); } });
  const { prisma, REG, model, mkUser, upload } = w;
  const { turnFirstFetch, LOOP_GAP_MS } = await import("../src/lib/db");
  const { causeText, errText } = await import("../src/lib/platform/error-cause");
  const { TEAM_TASK_ERRORS, storedFailureClass } = await import("../src/lib/concepts/concept-team-policy");
  const { PACE_MS, PACE_WARN_MS, paced, unpaced } = await import("../src/lib/team/team-pace");
  // The upload's queries: a held stretch counts from 60 ms, far below its peer's idle close, so no ordinary pause of this
  // process (a module compiling, the collector) slips between the two.
  guarded = turnFirstFetch(fetch, 60);
  const byDefault = turnFirstFetch(fetch);
  const warn = console.warn;
  let probe: ReturnType<typeof setInterval> | null = null;
  try {
    // §1 a held event loop and the next request
    console.log("a held event loop and the next request on a kept-alive socket");
    await prime(fetch);
    hold(3 * IDLE_MS);
    const died = await failure(post(fetch)), asserted = FETCH_DIES || died !== null;
    if (asserted) check("the request after a stretch longer than the peer's idle close: TypeError „fetch failed“, cause „other side closed“ (UND_ERR_SOCKET)",
      died instanceof TypeError && died.message === "fetch failed" && died.cause?.message === "other side closed" && died.cause.code === "UND_ERR_SOCKET", died && [died.message, died.cause]);
    else console.log(`  this Node's fetch (undici ${process.versions.undici}) sees the closed socket by itself: the plain requests are not asserted, the guarded ones are`);
    const dead = asserted ? died : socketGone();
    check("the message alone names no reason (what the log said); with its cause it does", errText(dead) === "fetch failed" && causeText(dead) === "fetch failed ← other side closed (UND_ERR_SOCKET)", causeText(dead));
    check("the cause changes no failure class a stored error is read back as", storedFailureClass(causeText(dead)) === storedFailureClass("fetch failed"));
    check("the request right after goes out on a fresh socket", (await failure(post(fetch))) === null);
    const loop: Error = new Error("a");
    loop.cause = loop;
    check("an error without a cause reads as its message; a cause chain ends after three", causeText(new Error("x")) === "x" && causeText("y") === "y" && causeText(loop) === "a ← a ← a ← a", causeText(loop));
    await prime(byDefault);
    hold(3 * IDLE_MS);
    check("the same stretch, the request through turnFirstFetch: the loop turns first, the request lives", (await failure(post(byDefault))) === null);
    // Another request of the process: its answer arrives while the loop stands and is read after it — then its next query.
    const during = async (f: typeof fetch) => {
      await prime(f);
      const inFlight = post(f, 50);
      await new Promise((resolve) => { setTimeout(resolve, 10); });   // the request is out, its answer 40 ms away
      hold(3 * IDLE_MS);
      await inFlight;
      return failure(post(f));
    };
    const collateral = await during(fetch);
    if (FETCH_DIES || collateral !== null) check("a request answered during the stretch: its next plain query dies the same way („[concepts/deck] read failed“)", collateral !== null && causeText(collateral).includes("other side closed"), collateral && causeText(collateral));
    check("through turnFirstFetch that next query lives too (the held stretch was counted)", (await during(byDefault)) === null);
    // turnFirstFetch waits only after a held stretch: any other call reaches its fetch in the same tick
    let inCall = false, sameTick = false;
    const fast = turnFirstFetch((async () => { sameTick = inCall; return new Response("{}"); }) as typeof fetch);
    const call = async () => { inCall = true; const p = fast("http://127.0.0.1/"); inCall = false; await p; return sameTick; };
    await call();
    const within = await call();
    hold(LOOP_GAP_MS + 50);
    check("a query while the loop turns freely never waits; one after the loop stood LOOP_GAP_MS turns it first", within && !(await call()), within);

    // §2 a pass in steps
    console.log("a pure pass in steps (team-pace.ts)");
    const ctxOf = (o: { pauses: number; warns: string[] }): Pick<ReduceContext, "pause" | "warn" | "taskId"> => ({ taskId: "T-pace", warn: (m) => o.warns.push(m), pause: async () => { o.pauses++; } });
    /** A pass shaped as the draft passes are: a step opens with its yield, the last one ends in the return. */
    function* pass(steps: number, ms: number): Generator<void, string, void> { for (let i = 0; i < steps; i++) { yield; hold(ms); } return `${steps} steps`; }
    const a = { pauses: 0, warns: [] as string[] };
    check("steps of 1.25 × PACE_MS: a turn after each, the last one too", (await paced(ctxOf(a), pass(3, PACE_MS * 1.25))) === "3 steps" && a.pauses === 3 && !a.warns.length, a);
    const b = { pauses: 0, warns: [] as string[] };
    check("steps of 0.6 × PACE_MS: a turn only once they add up to PACE_MS (fewer turns than steps)", (await paced(ctxOf(b), pass(4, PACE_MS * 0.6))) === "4 steps" && b.pauses >= 1 && b.pauses <= 3, b);
    const c = { pauses: 0, warns: [] as string[] };
    check("a pass under PACE_MS never waits; in one stretch it is the same value", (await paced(ctxOf(c), pass(3, 1))) === "3 steps" && c.pauses === 0 && unpaced(pass(3, 1)) === "3 steps", c);
    const d = { pauses: 0, warns: [] as string[] };
    console.warn = () => {};
    await paced(ctxOf(d), pass(1, PACE_WARN_MS + 20));
    console.warn = warn;
    check("one step of PACE_WARN_MS says so in the task's warnings", d.warns.length === 1 && /^a reduce step held the event loop \d{4} ms$/.test(d.warns[0]), d.warns);
    let turned = false;
    setImmediate(() => { turned = true; });
    await paced({ taskId: "T", warn: () => {} }, pass(1, PACE_MS + 20));
    check("a context without the executor's pause (a suite's) takes a real turn of the loop", turned);

    // §3 one upload over a large module
    console.log(`one upload over a module of ${UNITS} earlier units, every query through a peer that closes idle sockets after ${UPLOAD_IDLE_MS} ms`);
    const { moduleCodeOf } = await import("../src/lib/concepts/concept-facts");
    const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
    const drainOpts = { registry: REG, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
      modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false };
    const u = await mkUser();
    const moduleCode = moduleCodeOf("Statistik I");
    let n = 0;
    for (let l = 0; l * 60 < UNITS; l++) {
      const lecture = await prisma.conceptLecture.create({ data: { userId: u, uploadId: `old-${l}`, semester: 1, subjectMain: "Statistik I", title: `VL ${l + 1} Kennwerte`, status: "ready", lane: "team", moduleCode, buildState: "ready" } });
      const units = Array.from({ length: Math.min(60, UNITS - l * 60) }, (_, i) => ({ id: `old-${l}-${i}`, name: nameOf(n++) }));
      await prisma.concept.createMany({ data: units.map((x, i) => ({
        id: x.id, userId: u, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", handle: `K${i + 1}`, name: x.name, rank: "B", kind: "Definition", card: "{}", lane: "team", cardKind: "Definition",
        moduleCode, tier: "T2", buildState: "built",
      })) });
      await prisma.conceptFact.createMany({ data: units.flatMap((x) => Array.from({ length: 6 }, (_, k) => {
        const subject = k === 0 ? x.name : nameOf(n++), value = `ein Kennwert für die ${nameOf(n + 11)}`;
        return { userId: u, conceptId: x.id, lectureId: lecture.id, moduleCode, handle: `F${k + 1}`, ordinal: k, type: "definition", facet: "definition", tier: "T2", subject, relation: "ist", value,
          text: `${subject} ist ${value}.`, anchor: `${subject} ist ${value}.`, page: 1 + k, status: "verified", accept: JSON.stringify([{ form: subject, origin: "key" }]) };
      })) });
    }
    // The longest stretches the loop stood, with the reduce that held it; the quick author's turns.
    let label = "-", last = performance.now(), pauses = 0, failing = false;
    const stalls: { ms: number; during: string }[] = [];
    probe = setInterval(() => { const now = performance.now(); if (now - last > 100) stalls.push({ ms: Math.round(now - last), during: label }); last = now; }, 10);
    const quick = REG.author_quick as unknown as { reduce: (ctx: ReduceContext, task: TaskRecord, parsed: unknown) => Promise<unknown> }, inner = quick.reduce;
    quick.reduce = async (ctx, task, parsed) => {
      if (failing) throw socketGone();
      const before = label;
      label = "author_quick";
      try { return await inner({ ...ctx, pause: async () => { pauses++; await ctx.pause?.(); } }, task, parsed); } finally { label = before; }
    };
    const threw: string[] = [];
    console.warn = (...x: unknown[]) => { threw.push(x.map(String).join(" ")); };
    const clock = new ManualClock(T0);
    const script = { "reader:#1": readerReply(4, [U_VAR, U_SD]), "reader:#2": readerReply(6, [U_RANGE]), "builder:#1": BUILD_UNITS, "builder:#2": BUILD_GAP, "builder:#3": BUILD_NOTHING };
    const m = model(clock, script, { reader: 20_000, builder: 30_000, verifier: 10_000 });
    // As the real author writes them: two other spellings per reverse cue (ALT), each screened against the whole module.
    const gen: typeof m.gen = async (call) => {
      const reply = await m.gen(call);
      return { ...reply, text: reply.text.replace(/FORM: reverse\nTEXT: ([^\n]+)\nALT: -/g, (_all, text: string) => `FORM: reverse\nTEXT: ${text}\nALT: Kennwert der Messreihe; Maßzahl der Auswertung`) };
    };
    /** The tick's later slices, until the run closes. */
    const settle = async (userId: string, runId: string, g: typeof m.gen, at: ManualClock) => {
      for (let i = 0; i < 12 && !["done", "degraded", "failed"].includes((await prisma.conceptRun.findUnique({ where: { id: runId }, select: { status: true } }))?.status ?? ""); i++) {
        at.t += 10 * 60_000;
        await drive(runDrainSlice(userId, at, g, drainOpts), at);
      }
    };
    const first = await upload(u, clock, gen);
    await settle(u, first.jobId, gen, clock);
    const run = await prisma.conceptRun.findUnique({ where: { id: first.jobId }, select: { status: true, callCount: true } });
    const tasks = await prisma.conceptTask.findMany({ where: { runId: first.jobId }, select: { id: true, key: true, role: true, status: true, output: true } });
    const items = await prisma.conceptItem.findMany({ where: { userId: u }, select: { status: true } });
    const count = (s: string) => items.filter((i) => i.status === s).length;
    const longest = Math.max(0, ...stalls.filter((s) => s.during === "author_quick").map((s) => s.ms));
    console.log(`  ${queries} queries · the quick author's reduce turned the loop ${pauses}×, its longest stretch ${longest} ms`);
    check("the run ends done, every task of it done", run?.status === "done" && tasks.every((t) => t.status === "done"), [run, tasks.filter((t) => t.status !== "done").map((t) => t.key)]);
    check("no reduce threw", !threw.some((x) => x.includes("threw:")), threw.filter((x) => x.includes("threw:")));
    check("its first questions are live, none waits for a check that never came", count("live") >= 4 && count("verifying") === 0, { live: count("live"), retired: count("retired"), verifying: count("verifying") });
    check("the quick author's draft pass gave the loop its turns", pauses >= 1, pauses);

    // §4 the pass in one stretch and in steps, on real sockets
    console.log("the same reply's draft pass in one stretch (before the fix) and in steps, then a plain request to the peer");
    const { draftContext } = await import("../src/lib/team/team-item-reducers");
    const { quickDrafts, quickDraftSteps } = await import("../src/lib/team/team-item-drafts");
    const { readTask, readKeyMap } = await import("../src/lib/concepts/concept-team-queue");
    const { readRun } = await import("../src/lib/concepts/concept-team-runs");
    const { DB_ITEM_READS } = await import("../src/lib/quiz/team-items-reads");
    const row = tasks.find((t) => t.role === "author_quick" && /FORM: reverse/.test(t.output ?? ""));
    const task = (row ? await readTask(row.id) : null) as TaskRecord<QuickTaskInput> | null, taskRun = await readRun(first.jobId);
    if (!task || !taskRun || !row?.output) throw new Error("the quick author's task is gone");
    const parsed = (REG.author_quick as unknown as { parse: (raw: string, t: TaskRecord<QuickTaskInput>) => { value: QuickReply } }).parse(row.output, task).value;
    const rctx: ReduceContext = { userId: u, language: "german", now: new Date(clock.now()), run: taskRun, served: null, taskId: task.id, warn: () => {} };
    const [keyMap, facts, sets] = await Promise.all([readKeyMap(task.id), DB_ITEM_READS.facts(u, task.input.factIds), DB_ITEM_READS.sets(u, task.input.setIds)]);
    const dc = await draftContext(rctx, task, [task.input.lectureId], facts, sets, [...task.input.studyIds, ...task.input.coreIds]);
    if (!dc) throw new Error("the lecture is gone");
    const strip = (x: unknown) => JSON.stringify(x, (_k, v: unknown) => (v instanceof Set ? [...v] : v));
    console.warn = () => {};
    await prime(fetch);
    const t0 = performance.now();
    const whole = quickDrafts(parsed, task.input, keyMap, dc);
    const stretch = performance.now() - t0;
    const after = await failure(post(fetch));
    await prime(fetch);
    const stepped = await paced({ taskId: task.id, warn: () => {} }, quickDraftSteps(parsed, task.input, keyMap, dc));
    const afterSteps = await failure(post(fetch));
    console.warn = warn;
    console.log(`  the pass in one stretch: ${Math.round(stretch)} ms for ${parsed.cues.length} cues over ${dc.lexicon.terms.length} lexicon terms`);
    if (!FETCH_DIES && after === null) console.log("  in one stretch: the next request lives on this Node");
    else if (stretch > 2 * IDLE_MS) check("in one stretch: the next request dies as prod's did", after instanceof TypeError && causeText(after) === "fetch failed ← other side closed (UND_ERR_SOCKET)", after && causeText(after));
    else console.log("  SKIP in one stretch: this machine ran the pass faster than the peer's idle close");
    check("in steps: the next request lives, and the drafts are the same, byte for byte", afterSteps === null && strip(stepped) === strip(whole) && whole.drafts.length >= 4, [afterSteps && causeText(afterSteps), whole.drafts.length]);
    const stretches = stalls.filter((x) => x.during === "author_quick").length;
    if (stretch > 2 * IDLE_MS) check("in the upload that pass held the loop in several stretches, never in one", stretches >= 2, stalls.filter((x) => x.during === "author_quick"));

    // §5 failed reduces, reduced again
    console.log("reduces that failed with their replies kept, reduced again (concept-team-reduce-again.ts)");
    const { failedReduces, reduceAgain } = await import("../src/lib/concepts/concept-team-reduce-again");
    const u2 = await mkUser(), clock2 = new ManualClock(T0);
    const m2 = model(clock2, script, { reader: 20_000, builder: 30_000, verifier: 10_000 });
    threw.length = 0;
    console.warn = (...x: unknown[]) => { threw.push(x.map(String).join(" ")); };
    failing = true;                                   // the socket is dead whenever the quick author reduces
    const second = await upload(u2, clock2, m2.gen);
    await settle(u2, second.jobId, m2.gen, clock2);
    failing = false;                                  // the fix is deployed
    console.warn = warn;
    const stateOf = async () => ({
      run: await prisma.conceptRun.findUnique({ where: { id: second.jobId }, select: { status: true, callCount: true, callCap: true } }),
      job: await prisma.backgroundJob.findUnique({ where: { id: second.jobId }, select: { status: true, completedAt: true } }),
      tasks: await prisma.conceptTask.findMany({ where: { runId: second.jobId, role: "author_quick" }, select: { key: true, status: true, error: true, output: true, reduceTries: true }, orderBy: { key: "asc" } }),
      live: await prisma.conceptItem.count({ where: { userId: u2, status: "live" } }),
    });
    const broken = await stateOf();
    const why = `${TEAM_TASK_ERRORS.reduce}: fetch failed ← other side closed (UND_ERR_SOCKET)`;
    check("as prod: the log line six times, now with its cause", threw.filter((x) => /^\[team\] reduce of qa:\S+ \(author_quick\) threw: fetch failed ← other side closed \(UND_ERR_SOCKET\)$/.test(x)).length === 6, threw);
    check("the first call and its pro re-run failed after three tries each, their replies kept, the error with its cause; the run degraded, no item",
      broken.run?.status === "degraded" && broken.live === 0 && broken.tasks.length === 2 && broken.tasks.every((t) => t.status === "failed" && t.reduceTries === 3 && !!t.output && t.error === why)
        && broken.tasks[1].key === `${broken.tasks[0].key}:pro`, broken);
    const plan = await failedReduces(second.jobId);
    check("the plan: the pro re-run is reduced again, the first call left (one reply per call, never two sets of drafts)",
      plan.length === 2 && !plan[0].revive && plan[0].why === `its pro re-run ${plan[1].key} is reduced instead` && plan[1].revive && plan[1].replyChars > 0, plan);
    const again = await reduceAgain(second.jobId, new Date(clock2.now()));
    const reopened = await stateOf();
    check("reduceAgain: that one task back to reducing with its tries reset, the run reopened, its job left closed",
      again?.revived.length === 1 && again.revived[0] === plan[1].key && reopened.tasks[1].status === "reducing" && reopened.tasks[1].reduceTries === 0 && reopened.tasks[1].error === null
        && reopened.tasks[0].status === "failed" && reopened.run?.status === "queued" && reopened.job?.status === broken.job?.status && String(reopened.job?.completedAt) === String(broken.job?.completedAt), [again, reopened]);
    await settle(u2, second.jobId, m2.gen, clock2);
    const healed = await stateOf();
    check("the next slice reduces it from the kept reply: its first questions are live", healed.tasks[1].status === "done" && healed.live >= 4, healed);
    check("the calls after it are the drafts' blind checks, inside the run's unchanged cap; the job stayed closed (no second push)",
      (healed.run?.callCount ?? 0) > (broken.run?.callCount ?? 0) && (healed.run?.callCount ?? 99) <= (healed.run?.callCap ?? 0) && healed.run?.callCap === broken.run?.callCap
        && String(healed.job?.completedAt) === String(broken.job?.completedAt), [broken.run, healed.run]);
    check("the run closes again (degraded: the first call stays failed); a second reduceAgain finds nothing to revive", healed.run?.status === "degraded" && (await reduceAgain(second.jobId))?.revived.length === 0, healed.run);
    check("an unknown run: null, no plan", (await reduceAgain("no-such-run")) === null && (await failedReduces("no-such-run")).length === 0);
  } finally {
    console.warn = warn;
    if (probe) clearInterval(probe);
    peer.stop();
    uploadPeer.stop();
    w.close();
  }
  finish("tests/test-team-reduce-stall.ts", "teamstall");
}
main().catch((e) => { console.error(e); process.exit(1); });
