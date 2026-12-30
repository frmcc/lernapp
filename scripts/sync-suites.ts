// tooling · one place to register a test file: its `// @suite <alias>` line (npm run suites, part of fix:generated)
/*
 * npm run suites             make tests/suites.json and package.json agree with the test files
 * npm run suites -- --check  print what would change and write nothing (exit 1 when something would)
 *
 * A test file names its suite on line 1 (`// @suite <alias>`). Until 2026-11-30 that fact was typed three times —
 * the line, the suite's `files` in tests/suites.json and the `tsx … && tsx …` chain of `test:<alias>` in package.json —
 * and half of two months' commits touched the manifest to keep them equal (ST-manifest compares all three). Now the
 * line is the source, and this script writes the other two:
 *   tests/suites.json  a file is appended to its suite's `files`; an alias without a suite gets one with the defaults
 *                      (no text pins, no needs, not timing, group "unit"); a listed file that is gone, or whose line
 *                      names another suite, leaves the list
 *   package.json       `test:<alias>` is the chain over that list, in its order; a new one goes after the last test:*
 * Nothing else is touched: the order of suites and files, `textPins`, `needs`, `timing` and `group` stay as written —
 * those are edited by hand when a suite needs them. A suite left without files is reported, never deleted
 * (tests/guards/contracts.json may pin its npm name).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST = "tests/suites.json";
const PACKAGE = "package.json";

interface Suite {
  alias: string;
  files?: string[];
  textPins?: string[];
  needs?: string[];
  timing?: boolean;
  group?: string;
}

const read = (rel: string): string => readFileSync(path.join(ROOT, rel), "utf8");

/** The suite a test file names on its first line, or null. */
export function suiteOf(firstLine: string): string | null {
  const m = /^\/\/ @suite ([a-z][a-z0-9]*)\s*$/.exec(firstLine);
  return m ? m[1] : null;
}

/** The manifest's suites made to agree with `owner` (test file → the alias its first line names); the lines say what changed. */
export function syncSuites(suites: Suite[], owner: Map<string, string>): { suites: Suite[]; changes: string[] } {
  const changes: string[] = [];
  const out = suites.map((s) => ({ ...s, files: [...(s.files ?? [])] }));
  for (const s of out) {
    const kept = s.files.filter((f) => {
      const alias = owner.get(f);
      if (alias === undefined) changes.push(`${s.alias}: dropped ${f} (no such test file, or no // @suite line)`);
      else if (alias !== s.alias) changes.push(`${s.alias}: dropped ${f} (its line names ${alias})`);
      return alias === s.alias;
    });
    s.files = kept;
  }
  for (const [file, alias] of owner) {
    let suite = out.find((s) => s.alias === alias);
    if (!suite) {
      suite = { alias, files: [], textPins: [], needs: [], timing: false, group: "unit" };
      out.push(suite);
      changes.push(`${alias}: new suite`);
    }
    if (!suite.files.includes(file)) {
      suite.files.push(file);
      changes.push(`${alias}: added ${file}`);
    }
  }
  return { suites: out, changes };
}

/** `test:<alias>` for every suite with files, the chain `tsx a && tsx b`; a new key goes after the last test:* key. */
export function syncScripts(scripts: Record<string, string>, suites: Suite[]): { scripts: Record<string, string>; changes: string[] } {
  const changes: string[] = [];
  const want = new Map<string, string>();
  for (const s of suites) if (s.files?.length) want.set(`test:${s.alias}`, s.files.map((f) => `tsx ${f}`).join(" && "));
  const keys = Object.keys(scripts);
  const lastTest = keys.reduce((at, k, i) => (k.startsWith("test:") ? i : at), keys.length - 1);
  const out: Record<string, string> = {};
  keys.forEach((k, i) => {
    const chain = want.get(k);
    if (chain !== undefined && chain !== scripts[k]) changes.push(`${k}: chain rewritten`);
    out[k] = chain ?? scripts[k];
    if (i === lastTest) {
      for (const [name, value] of want) {
        if (name in scripts) continue;
        out[name] = value;
        changes.push(`${name}: new script`);
      }
    }
  });
  return { scripts: out, changes };
}

function main(argv: string[]): number {
  const check = argv.includes("--check");
  if (argv.some((a) => a !== "--check")) {
    console.error("usage: npm run suites -- [--check]");
    return 2;
  }
  const owner = new Map<string, string>();
  const unnamed: string[] = [];
  for (const name of readdirSync(path.join(ROOT, "tests")).filter((f) => /^test-.*\.ts$/.test(f)).sort()) {
    const file = `tests/${name}`;
    const alias = suiteOf(read(file).split("\n")[0]);
    if (alias) owner.set(file, alias);
    else unnamed.push(file);
  }
  const manifestText = read(MANIFEST);
  const manifest = JSON.parse(manifestText) as { suites?: Suite[] };
  const packageText = read(PACKAGE);
  const pkg = JSON.parse(packageText) as { scripts?: Record<string, string> };

  const synced = syncSuites(manifest.suites ?? [], owner);
  const scripts = syncScripts(pkg.scripts ?? {}, synced.suites);
  const changes = [...synced.changes, ...scripts.changes];
  for (const f of unnamed) console.log(`not registered: ${f} (line 1 is not "// @suite <alias>")`);
  for (const s of synced.suites) if (!s.files?.length) console.log(`suite ${s.alias} has no test file left: remove its entry and test:${s.alias} by hand`);
  for (const line of changes) console.log(line);
  if (!changes.length) console.log(`suites: ${synced.suites.length} suites, ${owner.size} test files, nothing to change`);
  if (check) return changes.length ? 1 : 0;

  const nextManifest = `${JSON.stringify({ ...manifest, suites: synced.suites }, null, 1)}\n`;
  const nextPackage = `${JSON.stringify({ ...pkg, scripts: scripts.scripts }, null, 2)}\n`;
  if (nextManifest !== manifestText && existsSync(path.join(ROOT, MANIFEST))) writeFileSync(path.join(ROOT, MANIFEST), nextManifest);
  if (nextPackage !== packageText) writeFileSync(path.join(ROOT, PACKAGE), nextPackage);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
