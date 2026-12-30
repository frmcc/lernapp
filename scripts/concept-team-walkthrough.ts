// dev · Konzept-Lernen team walkthrough (P16): one statistics week through the real routes on its own SQLite — fixtures offline, or --real on the owner's Abo
/**
 * The team engine's walkthrough (book §9.5 step 4, §10.2 items 2 and 5, D68): ONE scripted week of a
 * statistics student driven through the REAL route handlers in this process — no dev server, no
 * listening app port — on a NEW SQLite file of its own (the dev-local shape; the guest on engine
 * "team"):
 *
 *   npx tsx scripts/concept-team-walkthrough.ts                     fixtures: the scripted fake answers
 *                                                                   every call from tests/fixtures/
 *                                                                   concept-team-replies.json (offline;
 *                                                                   suite teamwalk runs it)
 *   npx tsx scripts/concept-team-walkthrough.ts --real --pdf <file>  the owner's Abo (never run by an
 *                                                                   agent): one statistics PDF through
 *                                                                   upload → knowledge → items → a Runde
 *                                                                   of 10 answers → one appeal
 *   options: --db <new .db file> (kept; refuses an existing file and any non-file URL) · --keep (keep the
 *            scratch folder)
 *
 * Fixtures week (`scripts/concept-team-walk-steps.ts`, `-steps-2.ts`), the Klausur first: Monday the
 * Klausur ≈ 18 days ahead, the module profile (calculation 60 %, case 40 %), VL 1 (12 pages) → knowledge,
 * cards, memory rows with both dates, quick items (due from Tuesday); Tuesday the night run's authors and
 * checks, the first Runde (his key, a wrong term, „Weiß ich nicht“, a sentence — the AI grades the typed
 * three in one call once their hold passed —, an Einspruch), VL 2 (4 pages) → the SAME_AS proposal, an
 * Übungsblatt + Musterlösung → worked, faded and full procedure items, the worked one's „Warum …?“, the
 * profile confirmed; Wednesday a faded item answered by its numbers (one stage of a sub-task a day; each
 * graded by the AI once its Runde ends); Thursday the Probeklausur (its blueprint with the sheet's
 * calc slot → forecast → sealed sitting → submit → graded with its audits → result); Friday the merge
 * (reviser and resolve, card revision n+1, the memory rows moved with both dates); Saturday the week run's
 * integration item in the day plan, and the dark checks (ladder 409, ungranted 403, drain 401). A fixtures
 * step not settled in 60 s fails, naming it; --real gives the first path 45 min and each later step 20 min.
 *
 * The report (both modes): runs, calls per role with the answering fixture key, failed and parked
 * tasks, the final day's plan, refused fetches, elapsed time. Environment, shims, storage stand-in,
 * fetch guard and clock: `scripts/concept-team-walk-env.ts`; the world and the route caller:
 * `scripts/concept-team-walk-world.ts`; the PDFs: `scripts/concept-team-walk-deck.ts`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyWalkEnv, installFetchGuard, installNextShims, installWalkClock, startStorageStandIn, type FetchGuard, type NextShims, type StorageStandIn,
  type WalkClock, type WalkMode,
} from "./concept-team-walk-env";
import type { WalkWorld } from "./concept-team-walk-world";
import type { WalkCtx } from "./concept-team-walk-steps";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** The fixture every fixtures walk answers from (book D68). */
export const WALK_FIXTURE = path.join(ROOT, "tests", "fixtures", "concept-team-replies.json");
/** Fixtures mode: a step that has not settled after this long fails, naming the step. */
export const FIXTURE_STEP_MS = 60_000;
/** --real: the first path (upload through the first items) and every later step. */
export const REAL_FIRST_MS = 45 * 60_000;
export const REAL_STEP_MS = 20 * 60_000;

export interface WalkArgs { mode: WalkMode; pdf: string | null; db: string | null; keep: boolean }

/**
 * The command line: `--real` (needs `--pdf <statistics PDF>`), `--pdf <file>`, `--db <new .db file>`,
 * `--keep`. An error string for anything it refuses: `--real` without `--pdf`, `--pdf` without `--real`
 * or naming no file, a `--db` that exists already or is not a plain `.db` file path (a `file:`, Turso or
 * other URL; a `?`, `#` or `%` in it — `prisma db push` drops a `?…` query from the file it writes while the
 * app's client opens the literal name, so the two would reach different files), an unknown flag.
 */
export function parseWalkArgs(argv: readonly string[]): WalkArgs | { error: string } {
  const out: WalkArgs = { mode: "fixtures", pdf: null, db: null, keep: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = (flag: string): string | null => {
      if (a.startsWith(`${flag}=`)) return a.slice(flag.length + 1);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) return null;
      i++;
      return v;
    };
    if (a === "--real") out.mode = "real";
    else if (a === "--keep") out.keep = true;
    else if (a === "--pdf" || a.startsWith("--pdf=")) {
      const v = value("--pdf");
      if (!v) return { error: "--pdf needs a file" };
      out.pdf = path.resolve(v);
    } else if (a === "--db" || a.startsWith("--db=")) {
      const v = value("--db");
      if (!v) return { error: "--db needs a new .db file" };
      if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return { error: `--db takes a file path, not a URL: ${v}` };
      if (/[?#%]/.test(v)) return { error: `--db takes a plain file path (no ?, # or %): ${v}` };
      if (!/\.db$/i.test(v)) return { error: `--db must name a .db file: ${v}` };
      const abs = path.resolve(v);
      if (fs.existsSync(abs)) return { error: `--db refuses an existing file: ${abs}` };
      if (!fs.existsSync(path.dirname(abs))) return { error: `--db: no folder ${path.dirname(abs)}` };
      out.db = abs;
    } else return { error: `unknown option ${a}` };
  }
  if (out.mode === "real" && !out.pdf) return { error: "--real needs --pdf <a statistics lecture PDF>" };
  if (out.mode === "fixtures" && out.pdf) return { error: "--pdf belongs to --real (fixtures mode builds its own decks)" };
  if (out.pdf && (!fs.existsSync(out.pdf) || !fs.statSync(out.pdf).isFile() || !/\.pdf$/i.test(out.pdf))) return { error: `--pdf: no PDF file at ${out.pdf}` };
  return out;
}

export interface WalkOptions extends WalkArgs {
  /** Progress lines (default: stdout). */
  log?: (line: string) => void;
}

export interface WalkReport {
  mode: WalkMode;
  ok: boolean;
  /** Every failed check and every failed step, in order. */
  failures: string[];
  checks: number;
  steps: { name: string; at: string; ms: number; ok: boolean; advances: number }[];
  runs: { kind: string; label: string; status: string; calls: number; cap: number; periodKey: string | null }[];
  /** Model calls per role, the fixture key that answered them (fixtures mode) and the models that served its tasks. */
  calls: { role: string; calls: number; keys: Record<string, number>; served: Record<string, number> }[];
  failedTasks: { role: string; key: string; error: string | null }[];
  parkedTasks: { role: string; key: string; reason: string | null; notBefore: string | null }[];
  /** Task errors the scripted fake raised (a missing fixture or needle). */
  fakeErrors: string[];
  /** The last day view's plan: its day, its Runden and their item keys. */
  finalPlan: { day: string; runden: { key: string; state: string; counts: Record<string, number> }[] } | null;
  refusedFetches: string[];
  /** after() tasks that threw past their route's own catch. */
  afterErrors: string[];
  elapsedMs: number;
  dbFile: string;
  dir: string | null;
}

/** Print the report as the owner reads it. */
export function reportLines(r: WalkReport): string[] {
  const out: string[] = [];
  out.push(`walkthrough (${r.mode}): ${r.ok ? "OK" : "FAILED"} — ${r.checks} checks, ${r.failures.length} failed, ${(r.elapsedMs / 1000).toFixed(1)} s`);
  out.push("steps:");
  for (const s of r.steps) out.push(`  ${s.ok ? "✓" : "✗"} ${s.name} (${s.at}) ${(s.ms / 1000).toFixed(1)} s${s.advances ? `, clock moved ${s.advances}×` : ""}`);
  out.push("runs:");
  for (const run of r.runs) out.push(`  ${run.kind}${run.periodKey ? ` ${run.periodKey}` : ""} „${run.label}“: ${run.status}, ${run.calls}/${run.cap} calls`);
  out.push("calls per role:");
  const counted = (m: Record<string, number>) => Object.entries(m).map(([k, n]) => `${k} ×${n}`).join(", ");
  for (const c of r.calls) {
    out.push(`  ${c.role}: ${c.calls}${Object.keys(c.keys).length ? ` — ${counted(c.keys)}` : ""}${Object.keys(c.served).length ? ` · served ${counted(c.served)}` : ""}`);
  }
  out.push(`failed tasks: ${r.failedTasks.length ? "" : "none"}`);
  for (const t of r.failedTasks) out.push(`  ${t.role} ${t.key}: ${t.error ?? "-"}`);
  out.push(`parked tasks: ${r.parkedTasks.length ? "" : "none"}`);
  for (const t of r.parkedTasks) out.push(`  ${t.role} ${t.key}: ${t.reason ?? "-"} until ${t.notBefore ?? "-"}`);
  if (r.fakeErrors.length) {
    out.push("scripted fake errors:");
    for (const e of r.fakeErrors) out.push(`  ${e}`);
  }
  if (r.finalPlan) {
    out.push(`final day's plan (${r.finalPlan.day}):`);
    for (const g of r.finalPlan.runden) out.push(`  ${g.key} [${g.state}] ${Object.entries(g.counts).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(", ") || "empty"}`);
  }
  out.push(`refused fetches: ${r.refusedFetches.length}${r.refusedFetches.length ? ` — ${r.refusedFetches.join("; ")}` : ""}`);
  if (r.afterErrors.length) out.push(`after() errors: ${r.afterErrors.length}`);
  if (r.failures.length) {
    out.push("failures:");
    for (const f of r.failures) out.push(`  ✗ ${f}`);
  }
  out.push(`database: ${r.dbFile}${r.dir ? ` (folder ${r.dir})` : ""}`);
  return out;
}

/**
 * One walk. The environment is set before the first app module loads (`applyWalkEnv`, the shims, the
 * clock, the fetch guard); the world opens on the walk's own database; the steps run in order, each under
 * its watchdog; the report reads the database at the end. The scratch folder is removed unless `keep` (a
 * `--db` file always stays).
 */
export async function runWalkthrough(opts: WalkOptions): Promise<WalkReport> {
  const started = performance.now();
  const log = opts.log ?? ((line: string) => console.log(line));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-team-walk-"));
  const dbFile = opts.db ?? path.join(dir, "walk.db");
  const failures: string[] = [];
  let checks = 0;
  const steps: WalkReport["steps"] = [];
  let storage: StorageStandIn | null = null;
  let guard: FetchGuard | null = null;
  let shims: NextShims | null = null;
  let clock: WalkClock | null = null;
  let restoreEnv: (() => void) | null = null;
  let world: WalkWorld | null = null;
  let report: WalkReport | null = null;
  try {
    // The app's database client is built once per process (`src/lib/db.ts`): one already open sits on another
    // database, and the walk would write there (a second walk in one process too). `openWalkWorld` checks the file.
    if ((globalThis as { prisma?: unknown }).prisma) throw new Error("the app's database client is already open in this process — run the walkthrough in a process of its own");
    storage = await startStorageStandIn();
    restoreEnv = applyWalkEnv({ mode: opts.mode, dir, dbFile, fixture: WALK_FIXTURE, storageHost: storage.host });
    // [owner, 2026-10-20] the app runs with the graph off (`CONCEPT_POLICY.connections`); the fixtures week still walks every role,
    // the dormant merge tap (Friday) and week run (Saturday) too — the switched-off app: tests/test-concept-connections-off.ts
    if (opts.mode === "fixtures") ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    // [owner, 2026-11-05] the upload Linker too (`CONCEPT_POLICY.linker`; switched off: tests/test-team-upload-linker-off.ts)
    if (opts.mode === "fixtures") ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.linker as { on: boolean }).on = true;
    clock = installWalkClock();
    guard = installFetchGuard(storage.hostPort);
    shims = installNextShims();
    const { openWalkWorld } = await import("./concept-team-walk-world");
    const { scenarioDays } = await import("./concept-team-walk-steps");
    const { scenarioSteps, collectReport } = await import("./concept-team-walk-steps-2");
    const { TERM_WS2026 } = await import("../src/lib/concepts/concept-calendar");
    const days = scenarioDays(Date.now(), TERM_WS2026);
    clock.setInstant(days.first);
    world = await openWalkWorld({ dbFile, shims, clock, real: opts.mode === "real" });
    const ctx: WalkCtx = {
      w: world, clock, mode: opts.mode, pdf: opts.pdf, days, state: {}, log,
      check: (name, ok, detail) => {
        checks++;
        if (!ok) failures.push(`${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 600)}`}`);
        log(`  ${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 600)}`}`);
        return ok;
      },
    };
    const list = scenarioSteps(opts.mode);
    for (const step of list) {
      const at = days.instant(step.day, step.hour, step.minute ?? 0);
      clock.setInstant(at);
      const budget = opts.mode === "fixtures" ? FIXTURE_STEP_MS : step.firstPath ? REAL_FIRST_MS : REAL_STEP_MS;
      log(`— ${step.name} (${new Date(at).toISOString()})`);
      const t0 = performance.now();
      const moved = world.advances();
      let timer: ReturnType<typeof setTimeout> | null = null;
      let ok = true;
      try {
        await Promise.race([
          // a step ends with every slice its answers left running settled (the next step's instant never lands a hold)
          step.run(ctx).then(() => ctx.w.settle()),
          new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`step „${step.name}“ did not settle within ${budget / 1000} s`)), budget); }),
        ]);
      } catch (err) {
        ok = false;
        failures.push(`step „${step.name}“: ${err instanceof Error ? err.message : String(err)}`);
        log(`  ✗ ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
      } finally {
        if (timer) clearTimeout(timer);
      }
      steps.push({ name: step.name, at: new Date(at).toISOString(), ms: Math.round(performance.now() - t0), ok, advances: world.advances() - moved });
      if (!ok) break;
    }
    report = await collectReport(ctx, {
      failures, checks, steps, refusedFetches: [...guard.refused], elapsedMs: Math.round(performance.now() - started), dbFile, dir: opts.keep ? dir : null,
    });
  } catch (err) {
    failures.push(`walk: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  } finally {
    if (world) await world.prisma.$disconnect().catch(() => undefined);
    shims?.restore();
    guard?.restore();
    clock?.restore();
    await storage?.close().catch(() => undefined);
    restoreEnv?.();
    // The scratch folder (its HOME, the default database) goes unless kept; a --db file lies outside it.
    if (!opts.keep) fs.rmSync(dir, { recursive: true, force: true });
  }
  return report ?? {
    mode: opts.mode, ok: false, failures, checks, steps, runs: [], calls: [], failedTasks: [], parkedTasks: [], fakeErrors: [], finalPlan: null,
    refusedFetches: guard ? [...guard.refused] : [], afterErrors: world?.afterErrors ?? [], elapsedMs: Math.round(performance.now() - started), dbFile,
    dir: opts.keep ? dir : null,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseWalkArgs(process.argv.slice(2));
  if ("error" in args) {
    console.error(`concept-team-walkthrough: ${args.error}`);
    console.error("usage: npx tsx scripts/concept-team-walkthrough.ts [--keep] [--db <new .db file>]");
    console.error("       npx tsx scripts/concept-team-walkthrough.ts --real --pdf <statistics PDF> [--keep] [--db <new .db file>]   (the owner's Abo)");
    process.exit(2);
  }
  runWalkthrough(args).then((r) => {
    for (const line of reportLines(r)) console.log(line);
    process.exit(r.ok ? 0 : 1);
  }, (err) => {
    console.error(err);
    process.exit(1);
  });
}
