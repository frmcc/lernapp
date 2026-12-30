// tooling · guard findings: one line per finding, the pending.d suppressions, and the mechanical seeding
/*
 * Every guard suite builds Finding[] and hands it to `emit`. Output (plan §7.1):
 *   FAIL <rule-id> <path>[ → <detail>] — <remedy>     HARD rule, fails the suite and `npm test`
 *   WARN <rule-id> <path>[ → <detail>] — <remedy>     SOFT rule, exit 0 (tests/run.mjs decides)
 *   PENDING <rule-id> <path> (enabled by <phase>)     a file in PENDING_DIR (pending.d/ here) suppresses it
 *   guards: <n> FAIL, <n> WARN, <n> PENDING, <n> INHERITED
 *
 * A pending file is PENDING_DIR/<rule-id>--<path with / → __>.json holding
 * { rule, path, enabledBy, why } ("path": "*" suppresses the whole rule). Files are written only by
 *   npx tsx tests/guards/report.ts --seed-pending <phases.json>
 * which runs every guard suite of this repo and maps each finding to its enabling phase; they are
 * deleted by the phase named in enabledBy, in the commit that makes the rule pass for that path.
 * Nobody writes one by hand. The directory exists only while it holds entries; the restructure
 * ended with none, so it is absent until the next --seed-pending.
 *
 * A pending file that suppresses nothing any more — its rule reports no finding for that path in this
 * run, typically because the path moved or the rule started passing — is itself reported, as
 * WARN ST-pending-stale <the pending file>, so a leftover entry can never keep a rule switched off for
 * that path forever. Every suite judges only the entries of the rules it owns (SUITE_RULE_RE); entries
 * of a rule no suite owns (a typo) are judged by the structure suite, so none of them hides either.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "./repo-graph";

export type Severity = "HARD" | "SOFT";

export interface Finding {
  rule: string;
  path: string;
  detail?: string;
  remedy: string;
  severity: Severity;
}

export interface PendingEntry {
  rule: string;
  path: string;
  enabledBy: string;
  why: string;
}

export const PENDING_DIR = path.join(ROOT, "tests", "guards", "pending.d");

/** The guard suites report.ts can run for --seed-pending (in manifest order; missing ones are skipped). */
const SUITE_MODULES = ["../test-structure.ts", "../test-docs.ts", "../test-size.ts", "../test-map.ts"];

/** Which suite owns which rule ids — the caller of emit() names its key, and only that suite decides
 *  whether one of those rules' pending entries went stale (the other suites never see those rules). */
export type SuiteKey = "structure" | "docs" | "size" | "map";
const SUITE_RULE_RE: Record<SuiteKey, RegExp> = {
  structure: /^ST-/,
  docs: /^DC-/,
  size: /^SZ-/,
  map: /^MP(\b|-)/,
};
/** The suite that additionally judges entries whose rule matches no suite at all (a misspelt rule id). */
const ORPHAN_SUITE: SuiteKey = "structure";
const STALE_RULE = "ST-pending-stale";
const STALE_REMEDY = "this suppression matches no finding any more: delete the file (a pending entry is deleted by the phase in enabledBy, in the commit that makes the rule pass)";

/* ------------------------------------------------------------------ pending.d */
export function loadPending(): (PendingEntry & { file: string })[] {
  if (!existsSync(PENDING_DIR)) return [];
  const out: (PendingEntry & { file: string })[] = [];
  for (const name of readdirSync(PENDING_DIR).sort()) {
    if (!name.endsWith(".json")) continue;
    const entry = JSON.parse(readFileSync(path.join(PENDING_DIR, name), "utf8")) as Partial<PendingEntry>;
    if (!entry.rule || !entry.path || !entry.enabledBy) throw new Error(`tests/guards/pending.d/${name}: rule, path and enabledBy are required`);
    out.push({ rule: entry.rule, path: entry.path, enabledBy: entry.enabledBy, why: entry.why ?? "", file: `tests/guards/pending.d/${name}` });
  }
  return out;
}

function pendingKey(rule: string, p: string): string {
  return `${rule}\0${p}`;
}

export function pendingIndex(entries: PendingEntry[]): Map<string, PendingEntry> {
  const map = new Map<string, PendingEntry>();
  for (const e of entries) map.set(pendingKey(e.rule, e.path), e);
  return map;
}

export function pendingFor(index: Map<string, PendingEntry>, f: Finding): PendingEntry | undefined {
  return index.get(pendingKey(f.rule, f.path)) ?? index.get(pendingKey(f.rule, "*"));
}

export function pendingFileName(rule: string, p: string): string {
  return `${rule}--${p.split("/").join("__")}.json`;
}

/* ------------------------------------------------------------------ output */
export function findingLine(kind: string, f: Finding): string {
  return `${kind} ${f.rule} ${f.path}${f.detail ? ` → ${f.detail}` : ""} — ${f.remedy}`;
}

function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => a.rule.localeCompare(b.rule) || a.path.localeCompare(b.path) || (a.detail ?? "").localeCompare(b.detail ?? ""));
}

/** Every pending entry this suite owns that no finding of this run matches — one WARN ST-pending-stale each. */
export function staleFindings(findings: Finding[], entries: (PendingEntry & { file: string })[], suite: SuiteKey): Finding[] {
  const ownedBySuite = SUITE_RULE_RE[suite];
  const ownedByAny = (rule: string): boolean => Object.values(SUITE_RULE_RE).some((re) => re.test(rule));
  const rulesSeen = new Set<string>();
  const pairsSeen = new Set<string>();
  for (const f of findings) {
    rulesSeen.add(f.rule);
    pairsSeen.add(pendingKey(f.rule, f.path));
  }
  const out: Finding[] = [];
  for (const e of entries) {
    const mine = ownedBySuite.test(e.rule) || (suite === ORPHAN_SUITE && !ownedByAny(e.rule));
    if (!mine) continue;
    const used = e.path === "*" ? rulesSeen.has(e.rule) : pairsSeen.has(pendingKey(e.rule, e.path));
    if (used) continue;
    out.push({
      rule: STALE_RULE,
      path: e.file,
      detail: `${e.rule} ${e.path} (enabled by ${e.enabledBy})${ownedByAny(e.rule) ? "" : " — no guard suite reports this rule id"}`,
      remedy: STALE_REMEDY,
      severity: "SOFT",
    });
  }
  return out;
}

/** Prints every finding and the summary line; returns the suite's exit code (1 on an unsuppressed HARD finding). */
export function emit(findings: Finding[], suite: SuiteKey): number {
  const entries = loadPending();
  const index = pendingIndex(entries);
  let fail = 0;
  let warn = 0;
  let pending = 0;
  for (const f of sortFindings([...findings, ...staleFindings(findings, entries, suite)])) {
    const suppressed = pendingFor(index, f);
    if (suppressed) {
      pending++;
      console.log(`PENDING ${f.rule} ${f.path} (enabled by ${suppressed.enabledBy})`);
    } else if (f.severity === "HARD") {
      fail++;
      console.log(findingLine("FAIL", f));
    } else {
      warn++;
      console.log(findingLine("WARN", f));
    }
  }
  console.log(`guards: ${fail} FAIL, ${warn} WARN, ${pending} PENDING, 0 INHERITED`);
  return fail > 0 ? 1 : 0;
}

/* ------------------------------------------------------------------ --seed-pending */
interface PhaseRow {
  path?: string;
  enabledBy: string;
  why: string;
}

function globToRe(pattern: string): RegExp {
  return new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").split("*").join(".*")}$`);
}

function phaseFor(rows: PhaseRow[] | undefined, p: string): PhaseRow | undefined {
  if (!rows) return undefined;
  return rows.find((r) => r.path === undefined || globToRe(r.path).test(p));
}

async function collectAll(): Promise<{ module: string; findings: Finding[] }[]> {
  const out: { module: string; findings: Finding[] }[] = [];
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const rel of SUITE_MODULES) {
    if (!existsSync(path.join(here, rel))) continue;
    const mod = (await import(rel)) as { collect?: () => Finding[] };
    if (typeof mod.collect !== "function") throw new Error(`${rel} exports no collect()`);
    out.push({ module: rel.replace("../", "tests/"), findings: mod.collect() });
  }
  return out;
}

async function seedPending(phasesFile: string): Promise<number> {
  const doc = JSON.parse(readFileSync(phasesFile, "utf8")) as { rules?: Record<string, PhaseRow[]> };
  const rules = doc.rules ?? {};
  mkdirSync(PENDING_DIR, { recursive: true });
  const written: string[] = [];
  const unmapped: Finding[] = [];
  const covered = new Set<string>();
  for (const { module, findings } of await collectAll()) {
    const unique = new Map<string, Finding>();
    for (const f of findings) unique.set(pendingKey(f.rule, f.path), f);
    console.log(`${module}: ${findings.length} finding(s), ${unique.size} (rule, path) pair(s)`);
    for (const f of unique.values()) {
      const row = phaseFor(rules[f.rule], f.path);
      if (!row) {
        unmapped.push(f);
        continue;
      }
      const name = pendingFileName(f.rule, f.path);
      covered.add(name);
      const entry: PendingEntry = { rule: f.rule, path: f.path, enabledBy: row.enabledBy, why: row.why };
      writeFileSync(path.join(PENDING_DIR, name), `${JSON.stringify(entry, null, 1)}\n`);
      written.push(name);
    }
  }
  for (const name of written.sort()) console.log(`  wrote tests/guards/pending.d/${name}`);
  const stale = readdirSync(PENDING_DIR)
    .filter((n) => n.endsWith(".json") && !covered.has(n))
    .sort();
  for (const name of stale) console.log(`  kept (no finding of this run) tests/guards/pending.d/${name}`);
  for (const f of unmapped) console.log(`UNMAPPED ${f.rule} ${f.path} — add a row for this rule to ${path.relative(ROOT, phasesFile)}`);
  console.log(`seed-pending: ${written.length} written, ${stale.length} kept, ${unmapped.length} unmapped`);
  return unmapped.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--seed-pending");
  if (i < 0 || !process.argv[i + 1]) {
    console.error("usage: npx tsx tests/guards/report.ts --seed-pending <phases.json>");
    process.exitCode = 2;
  } else {
    seedPending(path.resolve(process.argv[i + 1])).then(
      (code) => {
        process.exitCode = code;
      },
      (err: unknown) => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 2;
      },
    );
  }
}
