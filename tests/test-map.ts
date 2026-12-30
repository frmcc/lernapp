// @suite map
// tooling · the generated map guard (plan §7.5): docs/map/*.md must equal what npm run map renders
/*
 * npm run test:map — renders the four maps in memory and compares them byte for byte with the files
 * in docs/map/. SOFT: every differing row prints one WARN naming the repository file that row speaks
 * about, so tests/run.mjs --strict attributes it to whoever changed that file; the remedy is always
 * `npm run fix:generated` (npm run map + npm run size:ratchet), never a hand edit of docs/map/.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "./guards/repo-graph";
import { emit, type Finding } from "./guards/report";
import { BANNER, renderMaps, type MapFile } from "../scripts/gen-map";

const REMEDY = "docs/map is stale: run npm run fix:generated and commit";
const MAX_ROWS = 25;

function onDisk(p: string): string | null {
  const abs = path.join(ROOT, p);
  return existsSync(abs) ? readFileSync(abs, "utf8") : null;
}

function compare(map: MapFile, findings: Finding[]): void {
  const actual = onDisk(map.path);
  if (actual === null) {
    findings.push({ rule: "MP", path: map.path, remedy: REMEDY, severity: "SOFT", detail: "the map file does not exist" });
    return;
  }
  if (actual === map.text) return;
  const want = map.text.split("\n");
  const have = actual.split("\n");
  if (have[0] !== BANNER) {
    findings.push({ rule: "MP", path: map.path, remedy: REMEDY, severity: "SOFT", detail: "line 1 is not the generated banner" });
    return;
  }
  const seen = new Set<string>();
  let rows = 0;
  for (let i = 0; i < Math.max(want.length, have.length); i++) {
    if (want[i] === have[i]) continue;
    const source = map.sources[i] || map.path;
    if (seen.has(source)) continue;
    seen.add(source);
    if (++rows > MAX_ROWS) {
      findings.push({ rule: "MP", path: map.path, remedy: REMEDY, severity: "SOFT", detail: "more rows differ" });
      return;
    }
    findings.push({ rule: "MP", path: source, remedy: REMEDY, severity: "SOFT", detail: `row of ${map.path} differs` });
  }
}

export function collect(): Finding[] {
  const findings: Finding[] = [];
  for (const map of renderMaps()) compare(map, findings);
  return findings;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = collect();
  console.log(`map: ${renderMaps().length} generated files under docs/map`);
  process.exitCode = emit(result, "map");
}
