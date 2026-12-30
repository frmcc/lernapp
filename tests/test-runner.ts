// @suite runner
// tooling · self-checks of `node tests/run.mjs --strict` attribution (plan §7.1), end to end in a throwaway git repo
/*
 * npm run test:runner — offline, no DB, no LLM; needs git (it SKIPs without it, as --strict needs
 * git anyway).
 *
 * This repo's runner is copied into a temporary git repository whose one suite prints PLANTED, a
 * WARN shaped like DC-mirror-drift: its <path> is the note holding a Mirrors row, its → detail names
 * the two code sides, its remedy a third file. A stub node_modules/.bin/tsx only prints the suite
 * file, so nothing is compiled. A WARN is attributed when its <path> or any path in its → detail is
 * changed or untracked (both sides of a rename; --base widens the diff); the remedy never counts.
 * Checked outcomes of `node tests/run.mjs --strict`:
 *   (a) nothing changed → INHERITED, exit 0
 *   (b) a code side named only in the → detail is modified → WARN, exit 1
 *   (c) only the file the remedy names is modified → INHERITED, exit 0
 *   (d) a detail side is renamed with git mv → its old path counts → WARN, exit 1
 *   (e) a detail side changed in a commit: --strict → INHERITED, --strict --base HEAD~1 → WARN
 *   (f) an untracked file whose path is a prefix of a named path → INHERITED, exit 0
 * and of the tested stamp ([owner, 2026-11-29]; `--tested`, asked by deploy-gcp.sh's preflight): a passed run of EVERY
 * suite on a clean commit is remembered for a day — (g) a dirty checkout, (i) a new commit, (j) a partial run, (l) an old
 * run and (m) a failed run answer exit 1; (h), (k) exit 0; (n) the deploy script's use of it.
 * GIT_* variables are dropped, so a git-hook environment can never point these calls at this repo.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const RUNNER = new URL("./run.mjs", import.meta.url);
const PLANTED = "WARN DC-mirror-drift notes/AGENTS.md → src/a.ts › LIMIT = 1 but src/b.ts › LIMIT = 2 — change every side of the row (src/c.ts)";
const MARK = "DC-mirror-drift notes/AGENTS.md";

let failures = 0;
function check(name: string, ok: boolean, detail?: string): void {
  if (ok) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const env = { ...process.env };
for (const k of Object.keys(env)) if (k.startsWith("GIT_") || k === "SRS_GUARDS_STRICT") delete env[k];

if (spawnSync("git", ["--version"], { env }).status !== 0) {
  console.log("SKIP runner: git is not available");
  process.exit(0);
}

const fx = mkdtempSync(path.join(tmpdir(), "srs-runner-"));
const git = (...args: string[]): number | null =>
  spawnSync("git", ["-c", "user.name=runner-check", "-c", "user.email=runner-check@local.test", "-c", "commit.gpgsign=false", ...args], {
    cwd: fx,
    env,
    encoding: "utf8",
  }).status;
function put(rel: string, text: string, mode?: number): void {
  const abs = path.join(fx, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, text);
  if (mode) chmodSync(abs, mode);
}
function expectRun(name: string, args: string[], code: number, kind: "WARN" | "INHERITED"): void {
  const r = spawnSync(process.execPath, ["tests/run.mjs", ...args], { cwd: fx, env, encoding: "utf8" });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  const line = out
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.includes(MARK));
  check(name, r.status === code && !!line?.startsWith(`${kind} `), `expected exit ${code} and the planted line as ${kind}; got exit ${r.status}: ${line ?? out.trim()}`);
}

try {
  put("tests/run.mjs", readFileSync(RUNNER, "utf8"));
  put("tests/suites.json", JSON.stringify({ version: 1, suites: [{ alias: "planted", files: ["tests/planted.txt"], group: "guard" }] }));
  put("tests/planted.txt", `${PLANTED}\n`);
  put("node_modules/.bin/tsx", '#!/bin/sh\nexec cat "$1"\n', 0o755);
  put(".gitignore", "node_modules/\n");
  for (const f of ["notes/AGENTS.md", "src/a.ts", "src/b.ts", "src/c.ts"]) put(f, `${f}\n`);
  const ready = git("init", "-q") === 0 && git("add", "-A") === 0 && git("commit", "-q", "--no-verify", "-m", "fixture") === 0;
  check("throwaway git repository built", ready);
  if (ready) {
    console.log("--strict attributes a WARN to every path it names except the remedy's");
    expectRun("(a) nothing changed → INHERITED, exit 0", ["--strict"], 0, "INHERITED");
    put("src/b.ts", "changed\n");
    expectRun("(b) a file named only in the → detail modified → WARN, exit 1", ["--strict"], 1, "WARN");
    git("checkout", "-q", "--", "src/b.ts");
    put("src/c.ts", "changed\n");
    expectRun("(c) only the remedy's file modified → INHERITED, exit 0", ["--strict"], 0, "INHERITED");
    git("checkout", "-q", "--", "src/c.ts");
    git("mv", "src/b.ts", "src/b2.ts");
    expectRun("(d) a detail side renamed → its old path counts → WARN, exit 1", ["--strict"], 1, "WARN");
    git("mv", "src/b2.ts", "src/b.ts");
    put("src/b.ts", "committed\n");
    git("commit", "-q", "--no-verify", "-am", "change b");
    expectRun("(e) committed change, default base HEAD → INHERITED, exit 0", ["--strict"], 0, "INHERITED");
    expectRun("(e) committed change, --base HEAD~1 → WARN, exit 1", ["--strict", "--base", "HEAD~1"], 1, "WARN");
    put("src/b.t", "prefix\n");
    expectRun("(f) an untracked prefix of a named path → INHERITED, exit 0", ["--strict"], 0, "INHERITED");

    console.log("a passed run of every suite on a clean commit is remembered; --tested asks (the deploy's preflight)");
    const node = (...args: string[]) => spawnSync(process.execPath, ["tests/run.mjs", ...args], { cwd: fx, env, encoding: "utf8" });
    const head = () => (spawnSync("git", ["rev-parse", "HEAD"], { cwd: fx, env, encoding: "utf8" }).stdout ?? "").trim();
    check("(g) an untracked file: the checkout is not a clean commit → --tested exits 1, although (f) just passed", node("--tested").status === 1);
    rmSync(path.join(fx, "src/b.t"));
    const hit = node("--tested");
    check("(h) clean again: (e)'s passed full run on this commit counts → exit 0, one line naming the commit", hit.status === 0
      && new RegExp(`^commit ${head().slice(0, 7)}: 1 suites passed at 20`).test(hit.stdout ?? ""), `${hit.status}: ${hit.stdout}${hit.stderr}`);
    put("src/a.ts", "next\n");
    git("commit", "-q", "--no-verify", "-am", "change a");
    check("(i) a new commit has no run yet → exit 1", node("--tested").status === 1);
    const one = node("planted"), group = node("--group", "guard");
    check("(j) a run of one alias or of one group passes but is not „every suite“ → still exit 1", one.status === 0 && group.status === 0 && node("--tested").status === 1, `${one.status} ${group.status}`);
    const full = node();
    check("(k) a plain full run (npm test) passes → remembered, and it says so", full.status === 0 && (full.stdout ?? "").includes(`tested: ${head().slice(0, 7)} — a deploy of this commit skips its test stage`)
      && node("--tested").status === 0, `${full.status}: ${(full.stdout ?? "").slice(-200)}`);
    const stamp = path.join(fx, ".git", "srs-tested", head());
    writeFileSync(stamp, JSON.stringify({ at: new Date(Date.now() - 25 * 3_600_000).toISOString(), suites: 1 }));
    check("(l) a run older than a day no longer counts → exit 1", node("--tested").status === 1);
    put("tests/suites.json", JSON.stringify({ version: 1, suites: [{ alias: "planted", files: ["tests/missing.txt"], group: "guard" }] }));
    git("commit", "-q", "--no-verify", "-am", "a suite that fails");
    const bad = node();
    check("(m) a full run that fails is not remembered → exit 1", bad.status === 1 && node("--tested").status === 1, `${bad.status}`);
    const deploy = readFileSync(new URL("../deploy-gcp.sh", import.meta.url), "utf8");
    const pre = deploy.slice(deploy.indexOf("# ── Preflight"), deploy.indexOf('echo "Preflight OK."'));
    check("(n) deploy-gcp.sh: the typecheck always runs; the suite is skipped only on --tested's yes, never under FORCE_TESTS=1",
      pre.indexOf("npm run typecheck") > 0 && pre.indexOf("npm run typecheck") < pre.indexOf("node tests/run.mjs --tested")
      && pre.includes('if [ -z "${FORCE_TESTS:-}" ] && TESTED="$(node tests/run.mjs --tested 2>/dev/null)"; then') && pre.includes("elif ! npm test; then"));
  }
} finally {
  rmSync(fx, { recursive: true, force: true });
}

console.log(failures === 0 ? "runner: all checks passed" : `runner: ${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
