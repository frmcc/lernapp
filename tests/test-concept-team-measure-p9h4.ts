// @suite teammeasure
/**
 * Konzept-Lernen team engine — the measure's gaps of run 9 (P9h4, SYS-18; `scripts/concept-team-calls.ts`,
 * `scripts/concept-team-pages.ts`, `scripts/concept-team-measure.ts`), pure over small rows and a saved preview. Statistics
 * content only (root rule 12); the row shapes and times are run 9's, run 7's and run 8's stopped item attempt's.
 *
 * Run 9's measure said „content block 4“ and named no task, kept only each row's last attempt (reader:1's content-blocked
 * first attempt, 224 s, was in no window: mean 3.50 for 3.62), booked that attempt as served („reader … ×4“, 3 served) and
 * left p31 („read on 22 · rejected on 1“ of 24) in no bucket. Pinned:
 *   §1 every attempt of a row (`attemptsOf`): the last as the row keeps it, a pending retry's end from its notBefore, the
 *      earlier ones rebuilt from the summed call time and the retry time (the policy's delay, none after a cut-off or [P9h6] a
 *      denied tool), no time
 *      for them beside a park, without `ms`, or when the times disagree; a park with a parked row's claim;
 *   §2 Abo calls in flight count every attempt with a window, a task once;
 *   §3 the failed attempts by task (`callBlockOf`, `callLines`): under the parks line, each attempt's number, class and
 *      window, how the task stands; the lane time they took; nothing for a block without a failed attempt;
 *   §4 `withTaskMs` and items.json's rows (`readItemCalls`): a row saved without `ms` takes its task's;
 *   §5 served models by served calls (`servedModelsOf`, `lostCalls`): a blocked, cut-off or parked call to the model asked;
 *      a parse miss, a cap and a row without text keep theirs;
 *   §6 every planned picture page in one bucket (`pageBuckets`, `pageBucketLines`), run 9's shape: p31 read with nothing
 *      beyond its text layer;
 *   §7 the measure (`measureRun`, `measureLines`): the bucket line under the transcriber line, the served-models line, the
 *      knowledge rows timed by the run's tasks.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { measureLines, measureRun } from "../scripts/concept-team-measure";
import {
  attemptsOf, callBlockOf, callLines, inFlightOf, lostCalls, readItemCalls, servedModelsOf, withTaskMs, type AttemptRow, type CallRow, type ServedTask,
} from "../scripts/concept-team-calls";
import { pageBucketLines, pageBuckets, type PagesRun } from "../scripts/concept-team-pages";
import { TEAM_TASK_ERRORS } from "../src/lib/concepts/concept-team-policy";
import type { PreviewData, PreviewRun, PreviewTask } from "../scripts/concept-team-report";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const at = (hms: string) => `2026-10-03T${hms}Z`;
const ms = (hms: string) => Date.parse(at(hms));
const SUB = (reason: string) => `Gemini-Abo konnte "concept_team_reader" nicht bedienen und der API-Fallback ist für dieses Konto abgeschaltet — es wurde nichts berechnet. Grund: subscription call failed (${reason})`;
const BLOCKED = SUB("Antigravity CLI error: Your previous response was blocked by content safety filters: The generated content was filtered.");
const DENIED = SUB("Antigravity CLI returned an empty response — stderr: jetski: no output produced — a tool required the \"command\" permission that headless mode cannot prompt for, so it was auto-denied.");
const CREDITS = SUB("Antigravity CLI error: Your AI credits balance is too low to continue.");
const row = (key: string, o: Partial<CallRow> = {}): CallRow => ({
  key, role: "reader", status: "done", lane: "abo:L1:1", start: null, end: null, attempts: 1, calls: 1, parkCount: 0, parkReason: null, notBefore: null,
  served: true, error: null, lastWarning: null, ...o,
});
const win = (a: AttemptRow) => [a.n, a.cls, a.start, a.end, a.rebuilt];
/** Attempts as expected: number, class, start and end („HH:MM:SS.mmm“ UTC, within 1 ms; null: no time kept), rebuilt. */
const same = (got: readonly AttemptRow[], want: readonly [number, string, string | null, string | null, boolean][]) => got.length === want.length
  && want.every(([n, cls, s, e, rebuilt], i) => {
    const a = got[i], near = (v: number | null, w: string | null) => (w === null ? v === null : v !== null && Math.abs(v - ms(w)) <= 1);
    return a.n === n && a.cls === cls && a.rebuilt === rebuilt && near(a.start, s) && near(a.end, e);
  });

// Run 9's reader:1: attempt 1 content-blocked, attempt 2 served; its notBefore the retry's (+60 s), ms both calls.
const READER1 = row("reader:1", { lane: "abo:L1:5", start: at("18:09:20.832"), end: at("18:11:39.351"), attempts: 2, calls: 2, notBefore: at("18:09:19.128"), error: BLOCKED, ms: 362_881 });
// Run 7's gap:0: a cut-off and a denied tool (retried at once), then served; its stored error is the denial ([P9h6] `denied`).
const GAP0 = row("gap:0", { role: "builder", start: at("03:45:01.583"), end: at("03:47:15.982"), attempts: 3, calls: 3, notBefore: at("03:45:00.283"), error: DENIED, ms: 472_200 });
// Run 8's stopped item attempt: a credits text three times (retried +60 s, +300 s), failed for good.
const CANDS = row("chk:x:candidates:0", { role: "item_check", status: "failed", start: at("05:48:52.110"), end: at("05:48:56.095"), attempts: 3, calls: 3, notBefore: at("05:48:51.985"),
  served: false, error: TEAM_TASK_ERRORS.transient, lastWarning: CREDITS, ms: 10_400 });
// …a copy queued for its third try, and one parked after two failed attempts.
const QUEUED = row("qa:redo:x:pro", { role: "author_quick", status: "queued", start: at("06:02:28.877"), attempts: 2, calls: 2, notBefore: at("06:07:31.972"), served: false, error: CREDITS, ms: 5_654 });
const PARKED = row("chk:x:solve:0:pro", { role: "item_check", status: "parked", start: at("05:55:09.531"), attempts: 2, calls: 3, parkCount: 1, parkReason: "quota", notBefore: at("06:10:13.305"),
  served: false, error: CREDITS, ms: 11_786 });
/** Reader:1 as saved before P9h4: no `ms` of its own. */
const BARE = ((r: CallRow): CallRow => { const c = { ...r }; delete c.ms; return c; })(READER1);
const BLOCKED1 = row("transcribe:s:1", { role: "transcriber", status: "failed", start: at("18:04:33.894"), end: at("18:08:33.865"), served: false, error: TEAM_TASK_ERRORS.contentBlock, lastWarning: BLOCKED, ms: 239_702 });

console.log("§1 every attempt of a row (attemptsOf)");
{
  const r1 = attemptsOf(READER1);
  check("run 9's reader:1: its first attempt rebuilt ≈ 18:04:34.766–18:08:19.128 (notBefore − 60 s, ms less the served window: 224.362 s), its second served as kept",
    same(r1, [[1, "content block", "18:04:34.766", "18:08:19.128", true], [2, "served", "18:09:20.832", "18:11:39.351", false]]), r1.map(win));
  const g = attemptsOf(GAP0);
  check("run 7's gap:0: two no-reply attempts retried at once, back to back up to notBefore (each half of the 337.801 s the served window did not take), [P9h6] both booked as the denial the row kept",
    g.length === 3 && g[1].end === ms("03:45:00.283") && g[0].end === g[1].start && Math.abs((g[1].end ?? 0) - (g[0].start ?? 0) - 337_801) < 1 && g.slice(0, 2).every((a) => a.rebuilt && a.cls === "denied")
    && eq(win(g[2]), [3, "served", ms("03:45:01.583"), ms("03:47:15.982"), false]), g.map(win));
  const c = attemptsOf(CANDS);
  check("the stopped attempt's check: #3 failed as kept; #2 ended 300 s before notBefore, #1 60 s before #2 began (the policy's delays), each half of 6.415 s",
    same(c, [[1, "quota", "05:42:45.570", "05:42:48.778", true], [2, "quota", "05:43:48.778", "05:43:51.985", true], [3, "quota", "05:48:52.110", "05:48:56.095", false]]), c.map(win));
  const q = attemptsOf(QUEUED);
  check("a retry pending: its failed attempt ends at notBefore − 300 s, the one before it 60 s before its claim",
    same(q, [[1, "quota", "06:01:26.318", "06:01:28.877", true], [2, "quota", "06:02:28.877", "06:02:31.972", true]]), q.map(win));
  const p = attemptsOf(PARKED);
  check("a parked row: no time for its attempts (its notBefore is the park's), the park with its claim",
    same(p, [[1, "quota", null, null, false], [2, "quota", null, null, false], [0, "quota", "05:55:09.531", null, false]]), p.map(win));
  const ran = attemptsOf(row("build:a", { role: "builder", start: at("10:00:00"), end: at("10:02:00"), attempts: 2, calls: 3, parkCount: 1, parkReason: null, notBefore: at("09:59:00"), error: BLOCKED, ms: 400_000 }));
  check("…a served row with a park keeps no time for its earlier attempt either; a park without its reason",
    same(ran, [[1, "content block", null, null, false], [2, "served", "10:00:00.000", "10:02:00.000", false], [0, "(reason not kept)", null, null, false]]), ran.map(win));
  check("without its summed call time (a row saved before P9h4, no task): the earlier attempt keeps no time", same(attemptsOf(BARE).slice(0, 1), [[1, "content block", null, null, false]]));
  const late = attemptsOf({ ...GAP0, notBefore: at("03:45:11.000") });
  check("…nor when the times disagree (a notBefore after the last claim)", late[0].start === null && late[1].start === null);
  check("a single attempt: itself", same(attemptsOf(row("reader:0", { start: at("10:00:00"), end: at("10:01:00"), ms: 60_000 })), [[1, "served", "10:00:00.000", "10:01:00.000", false]]));
}

console.log("§2 Abo calls in flight count every attempt, a task once");
{
  const X = row("reader:0", { lane: "abo:L1:1", start: at("10:00:00"), end: at("10:10:00"), ms: 600_000 });
  const R = row("reader:1", { lane: "abo:L1:2", start: at("10:05:00"), end: at("10:09:00"), attempts: 2, calls: 2, notBefore: at("10:05:00"), error: BLOCKED, ms: 480_000 });
  const run = inFlightOf([X, R]).rows[0], old = inFlightOf([X, { ...R, ms: undefined }]).rows[0];
  check("reader:1's blocked first attempt (10:00–10:04) counts: 18 busy lane-min in 10 → mean 1.8, peak 2, idle 2; two tasks",
    run.calls === 2 && Math.abs(run.mean - 1.8) < 1e-9 && run.peak === 2 && Math.abs(run.idleLaneMin - 2) < 1e-9, run);
  check("…without its time kept, as before P9h4: mean 1.4, idle 6", old.calls === 2 && Math.abs(old.mean - 1.4) < 1e-9 && Math.abs(old.idleLaneMin - 6) < 1e-9, old);
  check("a pending retry's last attempt counts (its end from notBefore); a parked row's claim does not",
    inFlightOf([QUEUED]).rows[0]?.calls === 1 && inFlightOf([QUEUED]).rows[0]?.to === ms("06:02:31.972") && inFlightOf([PARKED]).rows.length === 0);
}

console.log("§3 the failed attempts by task, under the parks line");
{
  const b = callBlockOf("item run", [row("qa:a", { role: "author_quick", start: at("05:40:00"), end: at("05:41:00") }), READER1, CANDS, QUEUED, PARKED, BLOCKED1]);
  check("the tasks behind „attempts − served“: as many failed attempts (10) on 5 tasks", b.attempts - b.served === 10 && b.failedTasks.length === 5
    && b.failedTasks.reduce((n, t) => n + t.failed.length, 0) === 10, b.failedTasks.map((t) => [t.key, t.failed.length]));
  const lines = callLines([b], null), head = lines.findIndex((l) => l.startsWith("  failed attempts by task"));
  check("the listing follows the parks line (the attempts and parks lines keep their places)", lines[2] === "item run: 12 attempt(s) − 2 served = 10 failed: quota 8, content block 2"
    && lines[3].startsWith("  parks (1): chk:x:solve:0:pro quota ×1, parked until 06:10:13 UTC") && head === 4, lines.slice(0, 6));
  check("…its head: the count, the lane time the timed ones took (≈ rebuilt), those without a time",
    lines[head] === "  failed attempts by task (10 on 5 task(s); 480 s of lane time, ≈ rebuilt from the retry time; no time kept for 3):", lines[head]);
  check("…one line a task: each attempt's number, class and window, how the task stands", eq(lines.slice(head + 1, head + 6), [
    "    reader:1: #1 content block ≈18:04:34–18:08:19 (224 s) → served at #2",
    "    chk:x:candidates:0: #1 quota ≈05:42:45–05:42:48 (3 s) · #2 quota ≈05:43:48–05:43:51 (3 s) · #3 quota 05:48:52–05:48:56 (4 s) → failed",
    "    qa:redo:x:pro: #1 quota ≈06:01:26–06:01:28 (3 s) · #2 quota ≈06:02:28–06:02:31 (3 s) → queued, next try from 06:07:31 UTC",
    "    chk:x:solve:0:pro: #1 quota (time not kept) · #2 quota (time not kept) · park quota (claimed 05:55:09) → parked until 06:10:13 UTC",
    "    transcribe:s:1: #1 content block 18:04:33–18:08:33 (240 s) → failed",
  ]), lines.slice(head + 1, head + 6));
  const parse = callLines([callBlockOf("knowledge run", [row("build:x", { role: "builder", status: "failed", attempts: 3, calls: 6, error: TEAM_TASK_ERRORS.parse })])], null);
  check("a failed row a model served (its parse misses): the served one is not counted failed, as in the class sum; no time kept",
    parse[2] === "knowledge run: 3 attempt(s) − 1 served = 2 failed: parse miss 2" && parse[4] === "  failed attempts by task (2 on 1 task(s); no time kept for 2):"
    && parse[5] === "    build:x: #1 parse miss (time not kept) · #2 parse miss (time not kept) → failed (a model served #3)", parse);
  const clean = callLines([callBlockOf("item run", [row("qa:a", { start: at("05:40:00"), end: at("05:41:00") })])], null);
  check("a block without a failed attempt prints no listing", !clean.some((l) => l.includes("failed attempts by task")) && clean[3] === "  parks (0): none", clean);
}

console.log("§4 rows saved without their call time take their task's");
{
  const filled = withTaskMs([BARE, { ...GAP0 }, row("gap:9")], [{ key: "reader:1", ms: 362_881 }, { key: "gap:0", ms: 1 }]);
  check("`withTaskMs`: by key; a row's own `ms` wins; a row without a task stays as it is", filled[0].ms === 362_881 && filled[1].ms === 472_200 && !("ms" in filled[2]), filled.map((r) => r.ms));
  check("…so `callBlockOf` rebuilds reader:1's first attempt from the run's tasks", callBlockOf("knowledge run", [BARE], [{ key: "reader:1", ms: 362_881 }]).failedTasks[0]?.failed[0]?.start === ms("18:04:34.766"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-measure-p9h4-"));
  try {
    const file = path.join(dir, "items.json");
    fs.writeFileSync(file, JSON.stringify({ runId: "IR", callRows: [BARE], quotaPauseUntil: null, tasks: [{ key: "reader:1", ms: 362_881 }], items: [] }));
    check("`readItemCalls`: items.json's rows take its tasks' `ms`", readItemCalls(dir)?.calls?.callRows[0].ms === 362_881);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log("§5 served models by served calls");
const task = (key: string, role: string, o: Partial<PreviewTask> = {}): PreviewTask => ({
  key, role, tier: "flash", status: "done", attempts: 1, calls: 1, model: "gemini-cli-flash-latest", servedModel: "gemini-3.8-flash-high", provider: "abo", login: null,
  ms: 1000, inputTokens: 100, outputTokens: 50, warnings: [], error: null, canaries: null, leftOut: false, ...o,
});
{
  const ASKED = "gemini-cli-flash-latest (asked, none served)", FLASH = "gemini-3.8-flash-high";
  const tasks: ServedTask[] = [
    task("verify:0", "verifier", { status: "failed", attempts: 2, calls: 2, servedModel: null, error: TEAM_TASK_ERRORS.transient }),
    task("reader:0", "reader"), task("reader:1", "reader", { attempts: 2, calls: 2, error: BLOCKED }),
    task("gap:0", "builder", { attempts: 3, calls: 3, error: DENIED }), task("build:old", "builder", { attempts: 2, calls: 2 }),
    task("build:p", "builder", { status: "failed", attempts: 3, calls: 6, error: TEAM_TASK_ERRORS.parse }),
    task("build:q", "builder", { attempts: 1, calls: 2 }), task("build:cap", "builder", { status: "failed", attempts: 2, calls: 1, error: TEAM_TASK_ERRORS.cap }),
  ];
  const served = servedModelsOf(tasks, [row("build:q", { parkCount: 1, parkReason: "quota" })]);
  check("run 9's reader:1: its blocked first call goes to the model asked (3 reader calls of 4 served → here 2 of 3)", eq(served[0], { role: "reader", models: { [FLASH]: 2, [ASKED]: 1 } }), served[0]);
  check("run 7's gap:0: its two no-reply attempts ([P9h6] denied) too; a parked call (a park from the call rows) too; a row without text, a parse miss and a cap keep their calls",
    eq(served[1], { role: "builder", models: { [FLASH]: 1 + 2 + 6 + 1 + 1, [ASKED]: 2 + 1 } }), served[1]);
  check("…a task no model served: all its calls to the model asked; roles in role order", eq(served.map((r) => r.role), ["reader", "builder", "verifier"]) && eq(served[2].models, { [ASKED]: 2 }));
  check("`lostCalls`: one per lost attempt, one per park, never more than the calls less the served one",
    lostCalls(tasks[2]) === 1 && lostCalls(tasks[3]) === 2 && lostCalls(tasks[4]) === 0 && lostCalls(tasks[6], 1) === 1 && lostCalls(task("x", "builder", { attempts: 3, calls: 2, error: BLOCKED })) === 1);
}

console.log("§6 every planned picture page in one bucket");
const PICTURES = [3, 5, 7, 9, 11, 12];
const source = (id: string, pages: number[], textless: number[] = []) =>
  ({ id, pageCount: Math.max(1, ...pages), pages: pages.map((page) => ({ page, pictureBody: true, textless: textless.includes(page) })) }) as unknown as PreviewData["sources"][number];
const tr = (key: string, status: string, warnings: string[] = []) => task(key, "transcriber", { status, warnings, servedModel: status === "done" ? "gemini-3.8-flash-high" : null });
const LECTURE = (skips: number[]) => ({ id: "L1", title: "Inferenzstatistik", summary: "", buildState: "built", argument: [], coverage: { k1: { skips: skips.map((page) => ({ sourceId: "S", page, reason: "Pause" })) } } });
{
  const run: PagesRun = {
    tasks: [tr("transcribe:S:0", "done", ["pages 9 not in the reply — read again alone"]), tr("transcribe:S:0:p9", "failed"),
      tr("transcribe:S:1", "done", ["pages 12 skipped by the Reader — their transcript is dropped"]), task("build:0", "builder")],
    lectures: [LECTURE([7, 12])], transcribed: [{ sourceId: "S", pages: [3] }], transcriptRejected: [{ sourceId: "S", pages: [5] }],
    taskPages: { "transcribe:S:0": [3, 5, 7, 9], "transcribe:S:0:p9": [9], "transcribe:S:1": [11, 12] },
  };
  const b = pageBuckets([source("S", PICTURES, [11])], run);
  check("stored, rejected, dropped as a skip, read with nothing kept, and a page no served reply held (its single read failed)",
    eq(b, { planned: 6, read: ["3"], rejected: ["5"], dropped: ["12"], layerOnly: ["7", "11"], unread: ["9"], skips: ["7", "12"], textless: ["11"] }), b);
  check("…the line: planned = the sum, a Reader skip and a textless page marked, the drop and NOT READ buckets when they hold a page", eq(pageBucketLines(b), [
    "  planned 6 = transcript read 1 + rejected 1 + read, nothing beyond the text layer 2 [7 (Reader skip), 11 (textless)] + dropped as a Reader skip 1 [12] + NOT READ 1 [9]"]), pageBucketLines(b));
  const two = pageBuckets([source("S", [3]), source("T", [4])], { ...run, transcribed: [{ sourceId: "T", pages: [4] }], transcriptRejected: [], taskPages: { "transcribe:S:0": [3] } });
  check("two sources: labels by the source's place; a page of one source is never another's", eq(two && [two.layerOnly, two.read], [["1:3"], ["2:4"]]), two);
  check("no buckets for a run saved before P9e (no task pages) or without a planned page; no line", pageBuckets([source("S", PICTURES)], { ...run, taskPages: undefined }) === null
    && pageBuckets([source("S", [])], run) === null && pageBucketLines(null).length === 0);
  // Run 9's shape: 24 planned; part 1 blocked, its group s1 blocked, p46's single read blocked (rejected); p11 rejected, then read alone.
  const planned = [8, 11, 12, 15, 16, 20, 23, 24, 25, 26, 28, 30, 31, 42, 43, 44, 45, 46, 49, 50, 52, 53, 56, 64];
  const run9: PagesRun = {
    tasks: [tr("transcribe:S:0", "done", ["transcript rejected: pages 11 (empty_unread 4) — pages 11 read again alone"]), tr("transcribe:S:1", "failed"), tr("transcribe:S:0:p11", "done"),
      tr("transcribe:S:1:s0", "done"), tr("transcribe:S:1:s1", "failed"), tr("transcribe:S:1:s2", "done"), ...[45, 46, 49, 50].map((p) => tr(`transcribe:S:1:s1:p${p}`, p === 46 ? "failed" : "done"))],
    lectures: [LECTURE([1, 2, 3, 4, 31, 47, 54, 59, 61, 68, 69])], transcribed: [{ sourceId: "S", pages: planned.filter((p) => p !== 31 && p !== 46) }], transcriptRejected: [{ sourceId: "S", pages: [46] }],
    taskPages: {
      "transcribe:S:0": planned.slice(0, 12), "transcribe:S:1": planned.slice(12), "transcribe:S:0:p11": [11], "transcribe:S:1:s0": [31, 42, 43, 44], "transcribe:S:1:s1": [45, 46, 49, 50],
      "transcribe:S:1:s2": [52, 53, 56, 64], "transcribe:S:1:s1:p45": [45], "transcribe:S:1:s1:p46": [46], "transcribe:S:1:s1:p49": [49], "transcribe:S:1:s1:p50": [50],
    },
  };
  check("run 9's shape: p31, read by s0 with nothing beyond its layer, gets its bucket (a textless Reader skip); planned 24 = 22 + 1 + 1",
    eq(pageBucketLines(pageBuckets([source("S", planned, [31, 49, 53, 56])], run9)), ["  planned 24 = transcript read 22 + rejected 1 + read, nothing beyond the text layer 1 [31 (Reader skip, textless)]"]));
}

console.log("§7 the measure: the bucket line, served models, the knowledge rows timed");
{
  const facts = [{ id: "f1", handle: "F1", unitId: "u1", lectureId: "L1", sourceId: "S", page: 3, type: "definition", facet: "definition", tier: "T1", status: "verified",
    text: "Standardfehler: Streuung der Stichprobenkennwerte", anchor: "Standardfehler: Streuung der Stichprobenkennwerte", anchorKind: "text", match: "exact", subjectFrom: "anchor", risk: false,
    framed: false, highRisk: false, teachable: true, verifiedBy: "flash", verifyQuote: null, note: null }];
  const tasks = [task("reader:0", "reader", { ms: 60_000 }), task("reader:1", "reader", { attempts: 2, calls: 2, error: BLOCKED, ms: 362_881 }),
    tr("transcribe:S:0", "done"), task("transcribe:S:1", "transcriber", { status: "failed", servedModel: null, error: TEAM_TASK_ERRORS.contentBlock, warnings: [BLOCKED] })];
  const run = {
    id: "R", status: "done", error: null, callCount: 5, callCap: 40, wallMs: 600_000, message: "", stopped: null, phases: [], tasks,
    lectures: [LECTURE([5])], units: [{ id: "u1", handle: "K1", name: "Standardfehler", kind: "Concept", kern: false, tier: "T1", rank: "A", pageFrom: 3, pageTo: 3, buildState: "built", lectureId: "L1", card: null, memory: 0 }],
    facts, edges: [], memory: { rows: 0, byKind: {}, byTier: {}, sweepOnly: 0, bothDates: 0, firstDue: null }, leftOutRoles: [],
    transcribed: [{ sourceId: "S", pages: [3] }], transcriptRejected: [], taskPages: { "transcribe:S:0": [3, 5], "transcribe:S:1": [7] }, callRows: [BARE],
  } as unknown as PreviewRun;
  const lines = measureLines(measureRun({ sources: [source("S", [3, 5, 7])] } as Pick<PreviewData, "sources">, run));
  const t = lines.findIndex((l) => l.startsWith("transcriber: 3 picture-body page(s) planned"));
  check("the bucket line right under the transcriber line", t > 0 && lines[t + 1] === "  planned 3 = transcript read 1 + rejected 0 + read, nothing beyond the text layer 1 [5 (Reader skip)] + NOT READ 1 [7]", lines.slice(t, t + 2));
  check("the served-models line: reader:1's blocked call by the model asked, the blocked transcriber's as before",
    lines.includes("served models (calls): reader gemini-3.8-flash-high ×2, gemini-cli-flash-latest (asked, none served) ×1 · transcriber gemini-3.8-flash-high ×1, gemini-cli-flash-latest (asked, none served) ×1"),
    lines.filter((l) => l.startsWith("served models")));
  check("the knowledge rows saved without `ms` take the run's tasks': reader:1's first attempt named with its rebuilt window",
    lines.includes("    reader:1: #1 content block ≈18:04:34–18:08:19 (224 s) → served at #2"), lines.filter((l) => l.startsWith("    ")));
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall teammeasure checks passed (P9h4)");
