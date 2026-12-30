// tooling · print only the eslint findings that are not in tests/guards/lint-baseline.json (npm run lint:new); --write-baseline records the current ones
/*
 * Usage (repo root = cwd):
 *   npm run lint:new                 # exit 1 and print every finding that is not in the baseline
 *   npx tsx scripts/lint-new.ts --write-baseline
 *
 * Runs eslint over the repo (`eslint . -f json`, inline config honoured) and matches every
 * finding against tests/guards/lint-baseline.json by rule id + normalized message +
 * normalized source excerpt — never by path, so a finding that only moved to another file
 * still matches. Identical findings are counted, so a second copy of a known one is new.
 *
 * A finding you introduced is fixed, not baselined. A finding that a verbatim code move
 * carried into a new file (the four react-hooks kinds tagged "verbatim": true) is recorded
 * with `--write-baseline` and the reason goes into the commit body — never an
 * eslint-disable comment and never an edited dependency array (docs/recipes.md, tests/AGENTS.md).
 *
 * Baseline format: { "generated", "findings": [ { "rule", "message", "excerpt", "count",
 * "verbatim"?, "where": [path…] } ] }, sorted, one finding per line. `where` is
 * informational (it keeps the file greppable); matching never reads it.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";

type Message = { ruleId: string | null; message: string; line?: number; endLine?: number; column?: number };
type Result = { filePath: string; messages: Message[]; source?: string };
type Finding = { rule: string; message: string; excerpt: string; count: number; verbatim?: boolean; where: string[] };

const BASELINE = "tests/guards/lint-baseline.json";
/** D34 (plan §0): the four kinds a verbatim extraction provably creates. */
const VERBATIM_RULES = new Set(["react-hooks/exhaustive-deps", "react-hooks/set-state-in-effect", "react-hooks/immutability", "react-hooks/preserve-manual-memoization"]);

/** eslint prints the offending code frame into `message`; those lines are dropped so the text is path- and line-free. */
function normalizeMessage(msg: string): string {
  return String(msg ?? "")
    .split("\n")
    .filter((l) => !/^\s*\S+\.(?:tsx?|jsx?|mjs|cjs):\d+:\d+\s*$/.test(l) && !/^\s*>?\s*\d+\s*\|/.test(l) && !/^\s*\|/.test(l))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

const sourceCache = new Map<string, string>();
function sourceOf(r: Result): string {
  if (typeof r.source === "string") return r.source;
  if (!sourceCache.has(r.filePath)) {
    let text = "";
    try {
      text = fs.readFileSync(r.filePath, "utf8");
    } catch {
      /* file gone: the excerpt stays empty */
    }
    sourceCache.set(r.filePath, text);
  }
  return sourceCache.get(r.filePath)!;
}

function excerptOf(r: Result, m: Message): string {
  const lines = sourceOf(r).split("\n");
  const from = Math.max(1, m.line ?? 1);
  const to = Math.max(from, m.endLine ?? from);
  return lines
    .slice(from - 1, to)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

const keyOf = (f: { rule: string; message: string; excerpt: string }) => `${f.rule}\x01${f.message}\x01${f.excerpt}`;

function runEslint(): Result[] {
  const local = path.join("node_modules", ".bin", "eslint");
  const bin = fs.existsSync(local) ? local : "npx";
  const args = bin === "npx" ? ["eslint", ".", "-f", "json"] : [".", "-f", "json"];
  let out = "";
  try {
    out = execFileSync(bin, args, { encoding: "utf8", maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "inherit"] });
  } catch (e) {
    const err = e as { stdout?: string; status?: number };
    out = err.stdout ?? "";
    if (!out) throw new Error(`eslint failed (exit ${err.status})`);
  }
  const i = out.indexOf("[");
  if (i < 0) throw new Error("eslint printed no JSON report");
  return JSON.parse(out.slice(i)) as Result[];
}

/** Every current finding, aggregated by rule + message + excerpt. */
function collect(): Finding[] {
  const byKey = new Map<string, Finding>();
  for (const r of runEslint()) {
    const rel = path.relative(process.cwd(), r.filePath) || r.filePath;
    for (const m of r.messages) {
      const f: Finding = { rule: m.ruleId ?? "null", message: normalizeMessage(m.message), excerpt: excerptOf(r, m), count: 1, where: [rel] };
      const k = keyOf(f);
      const seen = byKey.get(k);
      if (!seen) {
        if (VERBATIM_RULES.has(f.rule)) f.verbatim = true;
        byKey.set(k, f);
      } else {
        seen.count++;
        if (!seen.where.includes(rel)) seen.where.push(rel);
      }
    }
  }
  return [...byKey.values()].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
}

function writeBaseline(findings: Finding[]): void {
  const lines = findings.map((f) => "  " + JSON.stringify({ rule: f.rule, message: f.message, excerpt: f.excerpt, count: f.count, ...(f.verbatim ? { verbatim: true } : {}), where: f.where.slice().sort() }));
  const total = findings.reduce((n, f) => n + f.count, 0);
  fs.writeFileSync(BASELINE, `{\n "generated": "npx tsx scripts/lint-new.ts --write-baseline",\n "findings": [\n${lines.join(",\n")}\n ]\n}\n`);
  console.log(`lint:new: wrote ${BASELINE} — ${findings.length} entr(ies), ${total} finding(s)`);
}

function main(argv: string[]): number {
  if (argv.some((a) => a !== "--write-baseline")) {
    console.error("usage: npx tsx scripts/lint-new.ts [--write-baseline]");
    return 64;
  }
  const findings = collect();
  if (argv.includes("--write-baseline")) {
    writeBaseline(findings);
    return 0;
  }
  const remaining = new Map<string, number>();
  if (fs.existsSync(BASELINE)) {
    const base = JSON.parse(fs.readFileSync(BASELINE, "utf8")) as { findings: Finding[] };
    for (const f of base.findings) remaining.set(keyOf(f), (remaining.get(keyOf(f)) ?? 0) + (f.count ?? 1));
  }
  let unmatched = 0;
  for (const f of findings) {
    const known = remaining.get(keyOf(f)) ?? 0;
    const extra = f.count - known;
    remaining.set(keyOf(f), Math.max(0, known - f.count));
    if (extra <= 0) continue;
    unmatched += extra;
    console.log(`${f.rule} ×${extra} — ${f.where.join(", ")}`);
    console.log(`  ${f.message}`);
    console.log(`  ${f.excerpt.slice(0, 160)}`);
  }
  if (!unmatched) return 0;
  console.log(`\n${unmatched} finding(s) not in ${BASELINE}.`);
  console.log("fix what your change introduced; a verbatim-move finding (react-hooks kinds) is recorded with `npx tsx scripts/lint-new.ts --write-baseline` plus the reason in the commit body — never an eslint-disable or a dependency-array edit.");
  return 1;
}

if (path.basename(process.argv[1] ?? "") === "lint-new.ts") process.exitCode = main(process.argv.slice(2));
