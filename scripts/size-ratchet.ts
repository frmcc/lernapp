// tooling · the size caps and the allowlist ratchet behind npm run test:size (plan §7.4)
/*
 * npm run size:ratchet                          lower every allowlist entry to the file's current
 *                                               headroom, drop entries whose file is ≤ cap or gone
 * npm run size:ratchet -- --add --why "…" [path…]
 *                                               add the over-cap files that have no entry yet
 *                                               (all of them, or only the paths given)
 * npm run size:ratchet -- --raise [path…]       lift the entries that sit below their file's current headroom
 *                                               (all of them, or only the paths given) up to it; the reason
 *                                               stays, `--why "…"` replaces it
 * npm run size:ratchet -- --check               print what would change and write nothing (exit 1)
 *
 * Caps (§7.9; [owner, 2026-11-28] code and docs raised from 28,000 and 30,000: files sitting bytes under the cap made
 * sessions skip fixes, scatter logic and file facts in the wrong doc): 40,000 B for .ts .tsx .mjs .js .sh .css and for
 * .md. Only src, tests, scripts and docs are in scope; the archive, the generated map and the snapshot folder are not,
 * prisma is not, and an extension without a cap is not.
 *
 * A cap is a prompt to look at a file, never a wall: crossing it costs one command (`--add`, or a split), and so does
 * outgrowing an entry (`--raise`). [2026-11-30] Until that day a raise was a hand edit of the JSON, and 20 of the 28
 * raises of the two months before set maxBytes to the file's exact size — the next line tripped it again. The same day
 * the per-key prompt modules lost their own 32,000 B cap (four sat at 93–100 % of it, the Reader 4 bytes under since
 * 2026-09-30): a prompt is one const, so it cannot be split, and the only way to stay under was to cut instructions.
 * And four behaviour suites lost a byte limit they had pinned on the files they test — three still at 28,000 B, with
 * src/lib/concepts/library-sync.ts 18 bytes under it: one more line there would have failed `npm test` and the deploy.
 * File size is this guard's alone, and this guard only warns.
 *
 * An entry is { maxBytes, why }; `why` is the standing reason the file is not split, not a log of its growth. The plain
 * run only LOWERS maxBytes; `--raise` lifts it to the same headroom. tests/test-size.ts reads the definitions exported
 * here, so cap and ratchet can never drift apart.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, trackedFiles } from "../tests/guards/repo-graph";

export interface AllowEntry {
  maxBytes: number;
  why: string;
}
export type Allowlist = Record<string, AllowEntry>;

export const ALLOWLIST_PATH = "tests/guards/size-allowlist.json";
export const CAP_CODE = 40_000;
export const CAP_DOC = 40_000;

const SCOPE_DIRS = ["src/", "tests/", "scripts/", "docs/"];
const OUT_OF_SCOPE = ["docs/archive/", "docs/map/", "tests/snapshots/"];

/** The byte cap for a tracked path, or null when the size guard does not measure it. */
export function capFor(p: string): number | null {
  if (!SCOPE_DIRS.some((d) => p.startsWith(d))) return null;
  if (OUT_OF_SCOPE.some((d) => p.startsWith(d))) return null;
  if (/\.(ts|tsx|mjs|js|sh|css)$/.test(p)) return CAP_CODE;
  if (/\.md$/.test(p)) return CAP_DOC;
  return null;
}

/** The allowlist headroom for a file of this size: max(size + 4,000 B, size + 10 %). */
export function headroom(bytes: number): number {
  return Math.max(bytes + 4_000, Math.ceil(bytes * 1.1));
}

export function sizeOf(p: string): number | null {
  try {
    return statSync(path.join(ROOT, p)).size;
  } catch {
    return null;
  }
}

export function loadAllowlist(): Allowlist {
  const abs = path.join(ROOT, ALLOWLIST_PATH);
  if (!existsSync(abs)) return {};
  return JSON.parse(readFileSync(abs, "utf8")) as Allowlist;
}

function writeAllowlist(list: Allowlist): void {
  const sorted: Allowlist = {};
  for (const key of Object.keys(list).sort()) sorted[key] = { maxBytes: list[key].maxBytes, why: list[key].why };
  writeFileSync(path.join(ROOT, ALLOWLIST_PATH), `${JSON.stringify(sorted, null, 1)}\n`);
}

/* ------------------------------------------------------------------ CLI */
interface Options {
  add: boolean;
  raise: boolean;
  why: string;
  check: boolean;
  paths: string[];
}

function parseArgs(argv: string[]): Options | null {
  const o: Options = { add: false, raise: false, why: "", check: false, paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--add") o.add = true;
    else if (a === "--raise") o.raise = true;
    else if (a === "--check") o.check = true;
    else if (a === "--why") o.why = argv[++i] ?? "";
    else if (a.startsWith("-")) return null;
    else o.paths.push(a);
  }
  if (o.add && !o.why.trim()) return null;
  return o;
}

function main(argv: string[]): number {
  const opts = parseArgs(argv);
  if (!opts) {
    console.error('usage: npm run size:ratchet -- [--add --why "<reason>"] [--raise [--why "<reason>"]] [path…] [--check]');
    return 2;
  }
  const list = loadAllowlist();
  const changes: string[] = [];
  const wanted = new Set(opts.paths);

  for (const p of Object.keys(list).sort()) {
    const size = sizeOf(p);
    const cap = capFor(p);
    if (size === null) {
      delete list[p];
      changes.push(`removed ${p} (file is gone)`);
      continue;
    }
    if (cap === null || size <= cap) {
      delete list[p];
      changes.push(`removed ${p} (${size} B is within the cap)`);
      continue;
    }
    const want = headroom(size);
    if (want < list[p].maxBytes) {
      changes.push(`lowered ${p} ${list[p].maxBytes} → ${want} B`);
      list[p] = { maxBytes: want, why: list[p].why };
    } else if (opts.raise && want > list[p].maxBytes && (!wanted.size || wanted.has(p))) {
      // the file outgrew its entry or is about to: the headroom a fresh entry would get, never its exact size
      changes.push(`raised ${p} ${list[p].maxBytes} → ${want} B (the file is ${size} B)`);
      list[p] = { maxBytes: want, why: opts.why.trim() || list[p].why };
    }
  }
  if (opts.raise) {
    for (const p of opts.paths) if (!list[p] && !opts.add) console.log(`not raised: ${p} (no entry — a file over its cap is added with --add --why "…")`);
  }

  if (opts.add) {
    for (const p of trackedFiles()) {
      if (wanted.size && !wanted.has(p)) continue;
      if (list[p]) continue;
      const cap = capFor(p);
      const size = sizeOf(p);
      if (cap === null || size === null || size <= cap) continue;
      list[p] = { maxBytes: headroom(size), why: opts.why };
      changes.push(`added ${p} ${size} B → ${list[p].maxBytes} B — ${opts.why}`);
    }
    for (const p of opts.paths) {
      if (!list[p]) console.log(`not added: ${p} (not tracked, not in scope, or within its cap)`);
    }
  }

  for (const line of changes) console.log(line);
  if (!changes.length) console.log(`size:ratchet: ${Object.keys(list).length} entries, nothing to change`);
  if (opts.check) return changes.length ? 1 : 0;
  if (changes.length) writeAllowlist(list);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
