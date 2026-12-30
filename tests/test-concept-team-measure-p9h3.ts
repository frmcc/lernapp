// @suite teammeasure
/**
 * Konzept-Lernen team engine — the measure's call accounting and the strict Kern bar for a numbered list (P9h3, R5 and R2;
 * `scripts/concept-team-calls.ts`, `scripts/concept-team-accounting.ts › kernBar`), pure over small rows, a saved preview and
 * items.json. Statistics content only (root rule 12).
 *
 * Run 8 (2026-10-03, width 6) left its failed calls, parks and concurrency to log lines and the speed judge's own scripts, and
 * its Kern bar met the hand-over Kern's T1 set row through L51, a recall asking the numbered labels — on paper by the run-7
 * decisions' call 4. Pinned:
 *   §1 attempts minus served by class (`callBlockOf`, `failedClassOf`), on rows shaped like run 8's stopped item attempt
 *      (credits texts that failed for good, a park, a pending retry: quota) and run 7's gap:0 (a cut-off and a denied tool,
 *      then served — [P9h6] both booked `denied` by the denial it kept last; before P9h6 both `cut_off`),
 *      a content block, a parse miss, a park that ran again ([P9h3 review FID-1] its reason kept by the claim; a row saved
 *      before that: „park (reason not kept)“); the parks listed with notBefore (a park that ran again: the row's last);
 *   §2 Abo calls in flight (`inFlightOf`): the run's and each phase's window, mean, peak and idle lane-minutes — back-to-back
 *      calls on a lane are never two at once, an API lane and an unfinished row do not count;
 *   §3 the lines (`callLines`) and the measure (`measureRun`, `measureLines`): the call block after the accounting, the item
 *      run's from `itemCalls`, the pause the item run left; a run saved without call rows prints exactly as before;
 *   §4 items.json's run (`readItemCalls`) and `--db` (`measureArgs`);
 *   §5 the Kern bar (`kernBar`): a Kern's T1 set row counts only through a live recall that asks the members' names
 *      (`concept-item-drafts.ts › asksMemberNames`): a recall of numbered labels, or a cue asking „Typbezeichnung“, is MISSED
 *      „on paper: L<n>“; by the names it is met; another list, and an items.json without cues, read as before.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { measureArgs, measureLines, measureRun } from "../scripts/concept-team-measure";
import { kernBar, kernBarLines, type MeasureItems } from "../scripts/concept-team-accounting";
import { callBlockOf, callLines, failedClassOf, inFlightOf, readItemCalls, type CallRow } from "../scripts/concept-team-calls";
import { TEAM_TASK_ERRORS } from "../src/lib/concepts/concept-team-policy";
import type { PreviewData, PreviewFact, PreviewRun, PreviewUnit } from "../scripts/concept-team-report";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const iso = (hms: string) => `2026-10-03T${hms}.000Z`;
const SUB = (reason: string) => `Gemini-Abo konnte "concept_team_check" nicht bedienen und der API-Fallback ist für dieses Konto abgeschaltet — es wurde nichts berechnet. Grund: subscription call failed (${reason})`;
const CREDITS = SUB("Antigravity CLI error: Your AI credits balance is too low to continue. — stderr: error: Your AI credits balance is too low to continue.");
const DENIED = SUB("Antigravity CLI returned an empty response — stderr: jetski: no output produced — a tool required the \"command\" permission that headless mode cannot prompt for, so it was auto-denied.");
const row = (key: string, o: Partial<CallRow> = {}): CallRow => ({
  key, role: "item_check", status: "done", lane: "abo:L1:1", start: null, end: null, attempts: 1, calls: 1, parkCount: 0, parkReason: null, notBefore: null,
  served: true, error: null, lastWarning: null, ...o,
});

console.log("§1 attempts minus served by class, and the parks");
{
  const rows: CallRow[] = [
    row("qa:a"), row("chk:a:solve:0"),
    row("chk:a:candidates:0", { status: "failed", attempts: 3, calls: 3, served: false, error: TEAM_TASK_ERRORS.transient, lastWarning: CREDITS }),
    row("chk:b:solve:0:pro", { status: "parked", attempts: 2, calls: 3, parkCount: 1, parkReason: "quota", notBefore: iso("06:10:13"), served: false, error: CREDITS }),
    row("qa:redo:b:pro", { status: "queued", attempts: 2, calls: 2, served: false, error: CREDITS }),
    row("gap:0", { role: "builder", attempts: 3, calls: 3, error: DENIED }),
    row("transcribe:s:1", { role: "transcriber", status: "failed", served: false, error: TEAM_TASK_ERRORS.contentBlock, lastWarning: SUB("Antigravity CLI err") }),
    row("build:x", { role: "builder", status: "failed", attempts: 3, calls: 6, error: TEAM_TASK_ERRORS.parse }),
    row("chk:c:solve:0", { attempts: 1, calls: 2, parkCount: 2, parkReason: "quota", notBefore: iso("06:25:13") }),
    row("chk:d:solve:0", { attempts: 1, calls: 2, parkCount: 1 }),
  ];
  const b = callBlockOf("item run", rows);
  check("attempts = attempts + parks (22), served = rows a model served (6)", b.attempts === 22 && b.served === 6, [b.attempts, b.served]);
  check("by class: the credits texts as quota (3 failed for good, 1 park + 2 retries, 2 pending, and two parks of a row that ran again — the claim kept their reason), gap:0's two failed attempts as its stored denial ([P9h6] denied, after cut_off), the content block, two parse misses, a park of a row saved before that",
    eq(b.failed, [{ cls: "quota", n: 10 }, { cls: "denied", n: 2 }, { cls: "content block", n: 1 }, { cls: "parse miss", n: 2 }, { cls: "park (reason not kept)", n: 1 }]), b.failed);
  check("…they add up to attempts − served", b.failed.reduce((n, f) => n + f.n, 0) === b.attempts - b.served);
  check("`failedClassOf`: a stored reason by name (the content block's even when its message is cut), a final failure's provider message, a retry's error, else unknown",
    failedClassOf({ status: "failed", error: TEAM_TASK_ERRORS.readTimeout, lastWarning: CREDITS }) === "timeout" && failedClassOf({ status: "failed", error: TEAM_TASK_ERRORS.transient, lastWarning: SUB("socket hang up") }) === "transient"
    && failedClassOf({ status: "queued", error: DENIED, lastWarning: null }) === "denied" && failedClassOf({ status: "done", error: null, lastWarning: null }) === "unknown"
    && failedClassOf({ status: "queued", error: SUB("every Gemini-Abo login failed — a@b.test: timed out"), lastWarning: null }) === "quota");
  check("the parks: the parked row with its reason and notBefore, the one that ran again with its reason and its last notBefore, an old row without either",
    eq(b.parks, [{ key: "chk:b:solve:0:pro", reason: "quota", count: 1, notBefore: iso("06:10:13"), parked: true }, { key: "chk:c:solve:0", reason: "quota", count: 2, notBefore: iso("06:25:13"), parked: false },
      { key: "chk:d:solve:0", reason: null, count: 1, notBefore: null, parked: false }]), b.parks);
  const lines = callLines([b], iso("08:00:31"));
  check("the lines: the class sums, each park (one that ran again with its last notBefore), the pause at the end",
    lines[2] === "item run: 22 attempt(s) − 6 served = 16 failed: quota 10, denied 2, content block 1, parse miss 2, park (reason not kept) 1"
    && lines[3] === "  parks (3): chk:b:solve:0:pro quota ×1, parked until 06:10:13 UTC; chk:c:solve:0 quota ×2, ran again (last notBefore 06:25:13 UTC); chk:d:solve:0 reason not kept ×1, ran again (last notBefore –)"
    && lines.at(-1) === "quota pause at the end (ConceptDrainer.quotaPauseUntil): 2026-10-03 08:00:31 UTC", lines);
}

console.log("§2 Abo calls in flight: the run, each phase, idle lane-minutes");
{
  const at = (key: string, lane: string | null, from: string, to: string | null) => row(key, { lane, start: iso(from), end: to === null ? null : iso(to) });
  const { lanes, rows } = inFlightOf([
    at("reader:0", "abo:L1:1", "10:00:00", "10:10:00"), at("transcribe:s:0", "abo:L1:2", "10:00:00", "10:05:00"),
    at("build:a", "abo:L1:2", "10:05:00", "10:15:00"), at("build:b", "abo:L1:1", "10:10:00", "10:20:00"),
    at("gap:0", "abo:L1:1", "10:20:00", "10:30:00"), at("verify:settle:0", "abo:L1:2", "10:30:00", "10:40:00"),
    at("build:api", "api:0", "10:00:00", "10:40:00"), at("verify:settle:1", "abo:L1:1", "10:30:00", null),
  ]);
  const r = (phase: string) => rows.find((x) => x.phase === phase);
  check("the run's Abo lanes; an API lane and a row without a finish do not count", eq(lanes, ["abo:L1:1", "abo:L1:2"]) && r("run")?.calls === 6, lanes);
  check("the run: 40 min, 55 busy lane-min → mean 1.375, peak 2 (back-to-back calls on a lane are never two at once), 25 lane-min idle",
    r("run")?.to === Date.parse(iso("10:40:00")) && r("run")?.mean === 1.375 && r("run")?.peak === 2 && r("run")?.idleLaneMin === 25, r("run"));
  check("each phase's window counts every Abo call in it: read 10 min (mean 2, idle 0), build 10:05–10:20 (mean 5/3, idle 5), gap (mean 1, peak 1, idle 10), verify",
    eq(rows.map((x) => x.phase), ["run", "read", "build", "gap", "verify"]) && r("read")?.mean === 2 && r("read")?.idleLaneMin === 0 && Math.abs((r("build")?.mean ?? 0) - 5 / 3) < 1e-9
    && r("build")?.idleLaneMin === 5 && r("gap")?.mean === 1 && r("gap")?.peak === 1 && r("gap")?.idleLaneMin === 10 && r("verify")?.calls === 1, rows);
  check("no Abo call at all: no lanes, no rows", eq(inFlightOf([row("build:x", { lane: "api:0", start: iso("10:00:00"), end: iso("10:01:00") })]), { lanes: [], rows: [] }));
}

console.log("§3 the lines and the measure");
const UNIT: PreviewUnit = { id: "u-err", handle: "K1", name: "Fehlerarten", kind: "Concept", kern: true, tier: "T1", rank: "A", pageFrom: 4, pageTo: 4, buildState: "built", lectureId: "L1", card: null, memory: 0 };
const member = (id: string, text: string): PreviewFact & { setId: string } => ({
  id, handle: `F${id}`, unitId: "u-err", lectureId: "L1", sourceId: "S", page: 4, type: "definition", facet: "definition", tier: "T1", status: "verified", text, anchor: text,
  anchorKind: "text", match: "exact", subjectFrom: "anchor", risk: false, framed: false, highRisk: false, teachable: true, verifiedBy: "pro", verifyQuote: text, note: null, setId: "s-err",
});
const run = (extra: Partial<PreviewRun> & { callRows?: CallRow[]; quotaPauseUntil?: string | null } = {}): PreviewRun => ({
  id: "R", status: "done", error: null, callCount: 2, callCap: 40, wallMs: 60_000, message: "", stopped: null, phases: [], tasks: [],
  lectures: [{ id: "L1", title: "Testen", summary: "", buildState: "built", argument: [], coverage: {} }], units: [UNIT],
  facts: [member("f1", "2 Fehlerarten · Typ-I-Fehler — Alpha-Fehler"), member("f2", "2 Fehlerarten · Typ-II-Fehler — Beta-Fehler")],
  edges: [], memory: { rows: 1, byKind: {}, byTier: {}, sweepOnly: 0, bothDates: 0, firstDue: null }, leftOutRoles: [], transcribed: [],
  ...{ memoryRows: [{ unitKind: "set", unitId: "s-err", tier: "T1", conceptId: "u-err" }], sets: [{ id: "s-err", name: "2 Fehlerarten", tier: "T1", status: "complete", ordered: false, conceptId: "u-err" }] },
  ...extra,
} as PreviewRun);
const DATA = { sources: [{ pageCount: 8, pages: [] }] } as unknown as Pick<PreviewData, "sources">;
{
  const before = measureLines(measureRun(DATA, run()));
  check("a run saved without call rows prints no call block (its measure.txt as before)", !before.some((l) => l.startsWith("calls (P9h3)")) && !before.some((l) => l.startsWith("quota pause")));
  const k = [row("build:a", { role: "builder", start: iso("10:00:00"), end: iso("10:02:00") })];
  const i = { callRows: [row("qa:a", { role: "author_quick", start: iso("11:00:00"), end: iso("11:01:00") })], quotaPauseUntil: null };
  const lines = measureLines(measureRun(DATA, run({ callRows: k, quotaPauseUntil: iso("10:30:00") }), null, i));
  const head = lines.indexOf("calls (P9h3): attempts − served by class, parks, the quota pause, Abo calls in flight");
  check("with call rows: the block follows the Kern bar, the knowledge run's before the item run's", head > lines.findIndex((l) => l.startsWith("Kern bar"))
    && lines[head + 1] === "knowledge run: 1 attempt(s) − 1 served = 0 failed" && lines.some((l) => l.startsWith("item run: 1 attempt(s)")), lines.slice(head));
  const [th, tr] = [lines[head + 3], lines[head + 4]];
  check("…the in-flight table aligned under its header (count under „tasks“, the idle lane-minutes ending the line)",
    th === "  Abo calls in flight, 1 lane(s) tasks  window (UTC)         min   mean  peak  idle lane-min" && tr.startsWith("  run ") && tr.endsWith(" 0.0")
    && th.length === tr.length && th.indexOf("tasks") + 4 === tr.indexOf("1  10:00:00–10:02:00") && tr.includes("  2.0   1.00     1 "), [th, tr]);
  check("…and the pause the item run left (null: none), not the knowledge run's", lines.at(-1) === "quota pause at the end (ConceptDrainer.quotaPauseUntil): none (never set, or ended by a served call)"
    && measureLines(measureRun(DATA, run({ callRows: k, quotaPauseUntil: iso("10:30:00") }))).at(-1) === "quota pause at the end (ConceptDrainer.quotaPauseUntil): 2026-10-03 10:30:00 UTC");
}

console.log("§4 items.json's run and --db");
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-measure-p9h3-"));
  try {
    const write = (name: string, data: object) => { fs.writeFileSync(path.join(dir, name), JSON.stringify(data)); return path.join(dir, name); };
    const rows = [row("qa:a")];
    check("`readItemCalls`: the run id and, when written, its call rows and pause; a folder reads its items.json; none → null",
      eq(readItemCalls(write("new.json", { runId: "IR", callRows: rows, quotaPauseUntil: null, items: [] })), { runId: "IR", calls: { callRows: rows, quotaPauseUntil: null } })
      && eq(readItemCalls(write("old.json", { runId: "IR", items: [] })), { runId: "IR", calls: null })
      && eq(readItemCalls(write("items.json", { items: [] })), { runId: null, calls: null }) && readItemCalls(dir)?.runId === null && readItemCalls(path.join(dir, "none")) === null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const measure = fs.readFileSync(path.join("scripts", "concept-team-measure.ts"), "utf8").replace(/\s+/g, " ");
  check("[text pin] the knowledge preview's `p9bExtras` saves the run's call rows and pause into preview.json", measure.includes("sets, memoryRows, ...(await readCallExtras(runId, userId)),"));
  check("`--db <file>` is read beside --items and --out; without a value it is a usage error",
    eq(measureArgs(["p", "--items", "i", "--db", "c.db"]), { dir: "p", items: "i", out: null, db: "c.db" }) && measureArgs(["p", "--db"]) === null
    && eq(measureArgs(["p"]), { dir: "p", items: null, out: null, db: null }));
}

console.log("§5 the Kern bar counts a numbered list's set row only through a recall by the names");
{
  type Item = MeasureItems["items"][number];
  const recall = (text: string, members: Item["members"], status = "live"): Item => ({ id: "i", ref: "s-err", status, form: null, family: "set_recall", text, members });
  const bar = (...items: Item[]) => kernBar(run(), { items: [{ id: "f", ref: "f1", status: "live", form: "reverse", family: "reverse_cue" }, ...items] })[0];
  const labels = bar(recall("Nenne die zwei Fehlerarten.", ["Typ-I-Fehler", "Typ-II-Fehler"]));
  check("a live recall of the numbered labels (run 7's L30, run 8's L51): MISSED, on paper as the judges number it",
    labels.live === false && labels.onPaper === "L2" && kernBarLines([labels])[2] === "  MISSED „Fehlerarten“ · T1 set row „2 Fehlerarten“ · NO live item by names (on paper: L2) · core: p4 text layer", kernBarLines([labels]));
  const typ = bar(recall("Nenne die zwei Fehlerarten nach ihrer Typbezeichnung.", [{ label: "Alpha-Fehler", frame: "Typ-I-Fehler" }, { label: "Beta-Fehler", frame: "Typ-II-Fehler" }]));
  const names = bar(recall("Nenne die zwei Fehlerarten mit ihren Namen.", [{ label: "Alpha-Fehler", frame: "Typ-I-Fehler" }, { label: "Beta-Fehler", frame: "Typ-II-Fehler" }]));
  check("…a cue that asks the numbering misses too; the names asked meet it", typ.live === false && typ.onPaper === "L2" && names.live === true && names.onPaper === undefined);
  const plain = bar(recall("Nenne die zwei Fehlerarten.", ["Alpha-Fehler", "Beta-Fehler"]));
  const old = bar({ id: "i", ref: "s-err", status: "live", form: null, family: "set_recall" });
  check("another list's recall, and an items.json row without cue or members, meet it as before; a retired recall is no paper",
    plain.live === true && old.live === true && !("onPaper" in old) && bar(recall("Nenne die zwei Fehlerarten.", ["Typ-I-Fehler", "Typ-II-Fehler"], "retired")).onPaper === undefined);
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall teammeasure checks passed (P9h3)");
