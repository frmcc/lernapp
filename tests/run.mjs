// tooling · the one test entry point — one line per suite, serial, no dotenv (plan §7.6)
/*
 * node tests/run.mjs [alias…] [--strict | --strict=all] [--base <rev>] [--verbose] [--bail]
 *                    [--list] [--group unit|guard] [--affected <path>…] [--tested]
 *
 * --affected <path…> prints the notes to read (the AGENTS.md chain, plus every note whose Mirrors
 * row has a side in a path) and the suites to run (tests/guards/repo-graph.ts › affected).
 *
 * Runs the suites of tests/suites.json in manifest order, then every tests/test-*.ts the
 * manifest does not list (those are reported "(unlisted)" with a WARN ST-manifest line).
 * Serial on purpose: three suites assert wall-clock timings and two write a temporary DB.
 * Every suite runs even after a failure unless --bail, so one `npm test` shows every red suite.
 *
 * Status: FAIL = a file exited non-zero · SKIP = exit 0 and a line starting "SKIP" · WARN =
 * exit 0 and a line starting "WARN " · FLAKY = a timing suite that failed and passed on its one
 * automatic retry · else PASS.
 *
 * --strict fails on a warning attributed to a change: any repo path it names — its <path>, or any
 * path in its → detail (`path › symbol` anchors too) — is changed or untracked against --base
 * (default HEAD; both sides of a rename). Every other warning prints as INHERITED and does not
 * fail. --strict=all fails on every warning.
 * Single-suite runs keep their full output: `npm run test:<alias>` stays a direct tsx chain.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TESTS_DIR, "..");
const MANIFEST = path.join(TESTS_DIR, "suites.json");
const TSX = path.join(ROOT, "node_modules", ".bin", "tsx");
const REPO_GRAPH = path.join(TESTS_DIR, "guards", "repo-graph.ts");
const USAGE = "usage: node tests/run.mjs [alias…] [--strict|--strict=all] [--base <rev>] [--verbose] [--bail] [--list] [--group unit|guard] [--affected <path>…] [--tested]";

/* ------------------------------------------------------------------ arguments */
function parseArgs(argv) {
  const o = { aliases: [], strict: null, base: "HEAD", verbose: false, bail: false, list: false, group: null, affected: null, tested: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--strict" || a === "--strict=changed") o.strict = "changed";
    else if (a === "--strict=all") o.strict = "all";
    else if (a === "--base") o.base = argv[++i];
    else if (a === "--verbose") o.verbose = true;
    else if (a === "--bail") o.bail = true;
    else if (a === "--list") o.list = true;
    else if (a === "--tested") o.tested = true;
    else if (a === "--group") o.group = argv[++i];
    else if (a === "--affected") {
      o.affected = [];
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) o.affected.push(argv[++i]);
    } else if (a.startsWith("-")) {
      console.error(`unknown option ${a}\n${USAGE}`);
      process.exit(2);
    } else o.aliases.push(a);
  }
  return o;
}
const opts = parseArgs(process.argv.slice(2));

/* ------------------------------------------------------------------ the tested stamp */
// [owner, 2026-11-29: „are the tests not a bit redundant?“] A full run that passes on a clean checkout remembers its
// commit in the repository's shared git directory (every worktree reads it; never committed, never uploaded), so
// `deploy-gcp.sh` does not run the same suites on the same commit a second time. `--tested` asks: exit 0 and one line
// when HEAD is a clean commit with such a run at most a day old, else exit 1. A changed, staged or untracked file means
// „not this commit“: no stamp is written and none is read.
const STAMP_MAX_AGE_MS = 24 * 3_600_000;
const STAMP_KEEP_MS = 7 * 24 * 3_600_000;
function gitOut(args) {
  const r = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
}
/** HEAD's commit when the checkout is exactly that commit, else null. */
function cleanHead() {
  const sha = gitOut(["rev-parse", "HEAD"]);
  return sha && gitOut(["status", "--porcelain"]) === "" ? sha : null;
}
function stampFile(sha) {
  const dir = gitOut(["rev-parse", "--git-common-dir"]);
  return dir ? path.join(path.resolve(ROOT, dir), "srs-tested", sha) : null;
}
function readStamp(sha, now = Date.now()) {
  const file = sha ? stampFile(sha) : null;
  if (!file || !existsSync(file)) return null;
  try {
    const stamp = JSON.parse(readFileSync(file, "utf8"));
    const age = now - Date.parse(stamp.at);
    return age >= 0 && age <= STAMP_MAX_AGE_MS ? stamp : null;
  } catch {
    return null;
  }
}
/** Writes HEAD's stamp and drops the ones older than a week; false when it could not be written (never an error). */
function writeStamp(sha, info) {
  const file = stampFile(sha);
  if (!file) return false;
  try {
    const dir = path.dirname(file);
    mkdirSync(dir, { recursive: true });
    for (const name of readdirSync(dir)) {
      if (Date.now() - statSync(path.join(dir, name)).mtimeMs > STAMP_KEEP_MS) rmSync(path.join(dir, name), { force: true });
    }
    writeFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...info })}\n`);
    return true;
  } catch {
    return false;
  }
}
if (opts.tested) {
  const sha = cleanHead();
  const stamp = readStamp(sha);
  if (!sha || !stamp) {
    console.error(sha ? `no passed full run of ${sha.slice(0, 7)} in the last 24 h` : "the checkout is not a clean commit");
    process.exit(1);
  }
  console.log(`commit ${sha.slice(0, 7)}: ${stamp.suites} suites passed at ${stamp.at}`);
  process.exit(0);
}

/* ------------------------------------------------------------------ manifest */
function loadSuites() {
  const doc = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const listed = (doc.suites ?? []).map((s) => ({
    alias: s.alias,
    files: s.files ?? [],
    textPins: s.textPins ?? [],
    needs: s.needs ?? [],
    timing: s.timing === true,
    group: s.group ?? "unit",
    unlisted: false,
  }));
  const known = new Set(listed.flatMap((s) => s.files));
  const onDisk = readdirSync(TESTS_DIR)
    .filter((f) => /^test-.*\.ts$/.test(f))
    .sort()
    .map((f) => `tests/${f}`);
  const extra = onDisk
    .filter((f) => !known.has(f))
    .map((f) => ({
      alias: path.basename(f, ".ts"),
      files: [f],
      textPins: [],
      needs: [],
      timing: false,
      group: "unit",
      unlisted: true,
    }));
  return [...listed, ...extra];
}
const allSuites = loadSuites();

function selected() {
  let list = allSuites;
  if (opts.group) list = list.filter((s) => s.group === opts.group);
  if (opts.aliases.length) {
    const want = new Set(opts.aliases);
    const missing = opts.aliases.filter((a) => !list.some((s) => s.alias === a));
    if (missing.length) {
      console.error(`unknown suite alias: ${missing.join(", ")}\nknown: ${allSuites.map((s) => s.alias).join(" ")}`);
      process.exit(2);
    }
    list = list.filter((s) => want.has(s.alias));
  }
  return list;
}

/* ------------------------------------------------------------------ git helpers */
function git(args) {
  const r = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  return r.status === 0 && typeof r.stdout === "string" ? r.stdout : "";
}
/** Changed, staged and untracked paths against `base`; --no-renames lists both sides of a rename. */
function changedPaths(base) {
  const set = new Set();
  for (const out of [
    git(["diff", "--name-only", "--no-renames", base]),
    git(["diff", "--name-only", "--no-renames", "--cached", base]),
    git(["ls-files", "--others", "--exclude-standard"]),
  ]) {
    for (const p of out.split("\n")) if (p) set.add(p);
  }
  return set;
}
/**
 * The changed path a WARN line names, or null (plan §7.1: a WARN is attributed when its <path>, or
 * any path in its → detail, is changed). The whole line up to its LAST " — " is searched, so the
 * note-holding <path> of DC-mirror-drift and the edited side in its detail both count; the remedy
 * after that dash names where to fix, not what is wrong, and is not searched. A match must stand
 * alone: no path character before it, none after it except a sentence-ending dot.
 */
function attributedPath(line, changed) {
  const cut = line.lastIndexOf(" — ");
  const head = cut === -1 ? line : line.slice(0, cut);
  for (const p of changed) {
    for (let i = head.indexOf(p); i !== -1; i = head.indexOf(p, i + 1)) {
      const before = i === 0 ? "" : head[i - 1];
      const after = head.slice(i + p.length);
      if (!/[\w@./-]/.test(before) && !/^[\w@/-]/.test(after) && !/^\.[\w-]/.test(after)) return p;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ --list */
const SRC_SPEC = /(?:from|import|require)\s*\(?\s*["'](\.\.\/src\/[^"']+)["']/g;
function directSrcImports(file) {
  let text;
  try {
    text = readFileSync(path.join(ROOT, file), "utf8");
  } catch {
    return [];
  }
  const out = new Set();
  for (const m of text.matchAll(SRC_SPEC)) {
    const rel = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1]));
    const ext = [".ts", ".tsx", ".mjs", ".js"].find((e) => existsSync(path.join(ROOT, rel + e)));
    out.add(ext ? rel + ext : rel);
  }
  return [...out].sort();
}
function printList(list) {
  for (const s of list) {
    console.log(`${s.alias}${s.unlisted ? "  (unlisted)" : ""}${s.timing ? "  [timing]" : ""}${s.needs.length ? `  needs: ${s.needs.join(" ")}` : ""}`);
    console.log(`  files:     ${s.files.join(", ")}`);
    const imports = s.files.flatMap(directSrcImports);
    console.log(`  imports:   ${imports.length ? [...new Set(imports)].sort().join(", ") : "—"}`);
    console.log(`  textPins:  ${s.textPins.length ? s.textPins.join(", ") : "—"}`);
  }
  console.log(`── ${list.length} suites listed`);
}

/* ------------------------------------------------------------------ --affected */
function notesFor(paths) {
  const notes = [];
  for (const p of paths) {
    const abs = path.resolve(ROOT, p);
    let dir = existsSync(abs) && !path.extname(abs) ? abs : path.dirname(abs);
    const chain = [];
    for (;;) {
      const note = path.join(dir, "AGENTS.md");
      if (existsSync(note)) chain.unshift(path.relative(ROOT, note));
      if (dir === ROOT || !dir.startsWith(ROOT)) break;
      dir = path.dirname(dir);
    }
    for (const n of chain) if (!notes.includes(n)) notes.push(n);
  }
  return notes;
}
/**
 * notes: the AGENTS.md chain of each path, then every note whose Mirrors row has a side in a path
 * (marked "Mirrors row"). suites: tests/guards/repo-graph.ts › affected — suites whose files import
 * the path, read it as text (a direct dependency only), or test its domain's logic it imports
 * directly — plus `structure`, which always runs, and `docs` (test:docs) when a path is Markdown or
 * a side of a Mirrors row, because that suite checks both.
 */
function printAffected(paths) {
  console.log("notes:");
  const notes = notesFor(paths);
  let graph = null;
  if (existsSync(REPO_GRAPH)) {
    const r = spawnSync(TSX, [path.relative(ROOT, REPO_GRAPH), "--affected-json", ...paths], { cwd: ROOT, encoding: "utf8" });
    try {
      graph = JSON.parse((r.stdout ?? "").trim());
    } catch {
      console.error(`runner: tests/guards/repo-graph.ts --affected-json failed: ${(r.stderr ?? "").trim().split("\n").pop()}`);
      process.exit(2);
    }
  }
  const mirrors = graph?.mirrorNotes ?? [];
  for (const n of notes) console.log(`  ${n}${mirrors.includes(n) ? "  (Mirrors row)" : ""}`);
  for (const n of mirrors) if (!notes.includes(n)) console.log(`  ${n}  (Mirrors row)`);
  if (!notes.length && !mirrors.length) console.log("  —");
  if (!graph) {
    console.log("suites: available from F3a-1 (tests/guards/repo-graph.ts does not exist yet)");
    return;
  }
  const aliases = new Set(graph.suites);
  aliases.add("structure");
  if (mirrors.length || paths.some((p) => p.endsWith(".md"))) aliases.add("docs");
  console.log(`suites: ${[...aliases].join(" ")}`);
}

/* ------------------------------------------------------------------ running */
function childEnv() {
  const env = { ...process.env, FORCE_COLOR: "0" };
  delete env.TURSO_DATABASE_URL;
  delete env.TURSO_AUTH_TOKEN;
  // The Abo gate's width (src/lib/llm/gemini-cli-runtime.ts › sessionsPerLogin): the suites pin
  // width 1 unless they set it themselves, whatever the developer's shell exports.
  delete env.GEMINI_CLI_SESSIONS_PER_LOGIN;
  if (opts.strict) env.SRS_GUARDS_STRICT = opts.strict === "all" ? "all" : "changed";
  return env;
}
const ENV = childEnv();

function runOnce(suite) {
  let output = "";
  let code = 0;
  for (const file of suite.files) {
    const r = spawnSync(TSX, [file], { cwd: ROOT, env: ENV, encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
    output += `${r.stdout ?? ""}${r.stderr ?? ""}`;
    if (r.error) {
      output += `\nrunner: cannot spawn ${TSX} ${file}: ${r.error.message}\n`;
      code = 1;
      break;
    }
    if (r.status !== 0) {
      code = r.status === null ? 1 : r.status;
      break;
    }
  }
  return { output, code };
}

function classify(run) {
  const lines = run.output.split("\n");
  if (run.code !== 0) return { status: "FAIL", warns: [], skipLine: "" };
  const skipLine = lines.find((l) => l.startsWith("SKIP"));
  if (skipLine !== undefined) return { status: "SKIP", warns: [], skipLine: skipLine.trim() };
  const warns = lines.filter((l) => l.startsWith("WARN "));
  if (warns.length) return { status: "WARN", warns, skipLine: "" };
  return { status: "PASS", warns: [], skipLine: "" };
}

const stamp = new Date().toISOString().replace(/[:-]/g, "").replace(/\..*$/, "");
const LOG_DIR = path.join(tmpdir(), `srs-tests-${stamp}`);
function writeLog(name, text) {
  mkdirSync(LOG_DIR, { recursive: true });
  const p = path.join(LOG_DIR, name);
  writeFileSync(p, text);
  return p;
}

/* ------------------------------------------------------------------ main */
const list = selected();
if (opts.list) {
  printList(list);
  process.exit(0);
}
if (opts.affected) {
  printAffected(opts.affected);
  process.exit(0);
}

const changed = opts.strict === "changed" ? changedPaths(opts.base) : new Set();
const counts = { PASS: 0, FAIL: 0, SKIP: 0, WARN: 0, FLAKY: 0 };
// every suite (what `npm test` and the deploy's preflight run), on a clean commit: the run may stamp it at its end
const stampSha = !opts.aliases.length && !opts.group ? cleanHead() : null;
let inherited = 0;
let attributed = 0;
const t0 = Date.now();

for (const suite of list) {
  const started = Date.now();
  let run = runOnce(suite);
  let verdict = classify(run);
  let flaky = false;
  const logPath = writeLog(`${suite.alias}.log`, run.output);
  if (verdict.status === "FAIL" && suite.timing) {
    const retry = runOnce(suite);
    const retryVerdict = classify(retry);
    writeLog(`${suite.alias}.retry.log`, retry.output);
    if (retryVerdict.status !== "FAIL") {
      flaky = true;
      run = retry;
      verdict = retryVerdict;
    }
  }
  const warns = [...verdict.warns];
  if (suite.unlisted) warns.push(`WARN ST-manifest ${suite.files[0]} — give it a // @suite <alias> line and run npm run fix:generated`);
  const rendered = warns.map((w) => {
    const own = opts.strict === "all" || (opts.strict === "changed" && attributedPath(w, changed) !== null);
    if (opts.strict && !own) {
      inherited++;
      return `  ${w.replace(/^WARN /, "INHERITED ")}`;
    }
    if (opts.strict) attributed++;
    return `  ${w}`;
  });
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  const status = verdict.status === "PASS" && warns.length ? (flaky ? "FLAKY" : "WARN") : flaky ? "FLAKY" : verdict.status;
  const head = `${status.padEnd(5)} ${suite.alias.padEnd(10)} ${secs}s`;
  const tail = suite.unlisted ? "  (unlisted)" : "";
  counts[status]++;

  if (status === "FAIL") {
    const crosses = run.output.split("\n").filter((line) => line.includes("✗"));
    console.log(`${head}  ${crosses.length} ✗  log: ${logPath}${tail}`);
    for (const line of crosses) console.log(`  ${line}`);
    console.log("  ── last 15 lines ──");
    for (const line of run.output.split("\n").filter(Boolean).slice(-15)) console.log(`  ${line}`);
    if (opts.bail) {
      console.log("── stopped on the first failure (--bail)");
      break;
    }
    continue;
  }
  if (status === "SKIP") console.log(`${head}  (${verdict.skipLine})${tail}`);
  else if (status === "WARN") console.log(`${head}  ${warns.length} warning${warns.length === 1 ? "" : "s"}${tail}`);
  else if (status === "FLAKY") console.log(`${head}  (passed on retry)${tail}`);
  else console.log(`${head}${opts.verbose ? `  log: ${logPath}` : ""}${tail}`);
  for (const line of rendered) console.log(line);
  if (opts.verbose && status === "PASS") for (const line of run.output.split("\n")) console.log(`  ${line}`);
}

const total = ((Date.now() - t0) / 1000).toFixed(1);
console.log(
  `── ${list.length} suites: ${counts.PASS} passed, ${counts.FAIL} failed, ${counts.SKIP} skipped, ${counts.WARN} with warnings, ${counts.FLAKY} flaky, ${inherited} inherited warnings (${total}s)`,
);
if (counts.FAIL > 0) process.exit(1);
if (opts.strict && attributed > 0) process.exit(1);
// the stamp: only a run of every suite with none skipped, on a checkout that was and still is the same clean commit
if (stampSha && counts.SKIP === 0 && cleanHead() === stampSha && writeStamp(stampSha, { suites: list.length, strict: !!opts.strict })) {
  console.log(`tested: ${stampSha.slice(0, 7)} — a deploy of this commit skips its test stage for a day (node tests/run.mjs --tested)`);
}
process.exit(0);
