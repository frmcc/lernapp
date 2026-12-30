// @suite size
// tooling · the size guards (plan §7.4): caps, the allowlist ratchet, SECTIONS indexes and file headers
/*
 * npm run test:size — every SZ rule, all SOFT: a finding prints WARN and the suite exits 0, so file
 * size never blocks a hotfix deploy. tests/run.mjs --strict=all turns the warnings into failures.
 *
 * SZ-cap      a file over its cap has no entry in tests/guards/size-allowlist.json
 * SZ-allow    an entry is too small for its file, or the file no longer needs one
 *             (both are answered by a split or by ONE command — never by trimming the file, leaving a
 *             fix out or moving code to a sibling to stay under: scripts/size-ratchet.ts)
 * SZ-sections an allowlisted src file (plus schema.prisma and globals.css) has no SECTIONS index
 * SZ-headers  a lib/component/hook/script/test file has no purpose header, or the wrong tag
 *
 * The caps, the scope and the ratchet arithmetic live in scripts/size-ratchet.ts and are imported
 * here, so `npm run size:ratchet` and this guard can never disagree.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
import { ROOT, readText, sourceOf, trackedFiles } from "./guards/repo-graph";
import { emit, type Finding } from "./guards/report";
import { ALLOWLIST_PATH, capFor, headroom, loadAllowlist, sizeOf } from "../scripts/size-ratchet";

/* ------------------------------------------------------------------ configuration */
interface Domains {
  vocabulary: string[];
  scriptTags: Record<string, string>;
}
const DOMAINS = JSON.parse(readFileSync(path.join(ROOT, "tests", "guards", "domains.json"), "utf8")) as Domains;
const SCRIPT_TAGS = ["ops", "dev", "prov", "relay", "tooling"];
const HEADER_MIN = 10;
const HEADER_MAX = 160;
const SECTION_MIN = 3;
const INDEX_WINDOW = 60;

const REMEDY = {
  cap: `split it along its SECTIONS (recipe R17) or run npm run size:ratchet -- --add --why "…" (both are fine; trimming it to fit is not)`,
  capPrompt: `a prompt is one const, never cut or split for size: run npm run size:ratchet -- --add --why "…"`,
  allowTooSmall: "split it along its SECTIONS (recipe R17) or run npm run size:ratchet -- --raise <path> (it lifts the entry to the headroom; never hand-set maxBytes to the exact size)",
  allowStale: "run npm run size:ratchet",
  sections: `add a SECTIONS (grep "^// §"): index in the first 60 lines and one // §N banner per entry, in order`,
  header: "give the file a one-line purpose header comment before its first non-import statement",
  headerHook: "a hook header is // <domain> · <purpose> with a domain word from tests/guards/domains.json",
  headerScript: "a script header is // <ops|dev|prov|relay|tooling> · <purpose>",
  headerExports: "a grouped component file names every component it exports in its header",
} as const;

const files = trackedFiles();
const allowlist = loadAllowlist();
const findings: Finding[] = [];
const add = (rule: string, p: string, remedy: string, detail?: string): void => {
  findings.push({ rule, path: p, remedy, severity: "SOFT", detail });
};

/* ------------------------------------------------------------------ SZ-cap, SZ-allow */
function szCap(): void {
  for (const p of files) {
    const cap = capFor(p);
    if (cap === null) continue;
    const size = sizeOf(p);
    if (size === null || size <= cap) continue;
    if (allowlist[p]) continue;
    add("SZ-cap", p, /^src\/lib\/prompts\/[^/]+\.prompt\.ts$/.test(p) ? REMEDY.capPrompt : REMEDY.cap, `${size} B > ${cap} B`);
  }
}

function szAllow(): void {
  for (const p of Object.keys(allowlist).sort()) {
    const entry = allowlist[p];
    const size = sizeOf(p);
    const cap = capFor(p);
    if (size === null) {
      add("SZ-allow", p, REMEDY.allowStale, "the file is gone");
      continue;
    }
    if (cap === null || size <= cap) {
      add("SZ-allow", p, REMEDY.allowStale, `${size} B is within the cap again`);
      continue;
    }
    if (size > entry.maxBytes) add("SZ-allow", p, REMEDY.allowTooSmall, `${size} B > maxBytes ${entry.maxBytes} (headroom would be ${headroom(size)})`);
    if (!entry.why.trim()) add("SZ-allow", p, "every allowlist entry carries the reason it is allowed", "why is empty");
  }
}

/* ------------------------------------------------------------------ SZ-sections */
interface Section {
  n: number;
  title: string;
  line: number;
}

const SECTION_RE = /§(\d+)\s+([^·*]+?)\s*(?:·|\*\/|$)/g;

function indexEntries(lines: string[], marker: number): Section[] {
  const out: Section[] = [];
  for (let i = marker; i < lines.length; i++) {
    const hits = [...lines[i].replace(/^\s*(\/\/|\*|\/\*)?\s*/, "").matchAll(SECTION_RE)];
    if (!hits.length) {
      if (i > marker) break;
      continue;
    }
    for (const h of hits) out.push({ n: Number(h[1]), title: h[2].trim(), line: i + 1 });
  }
  return out;
}

function banners(lines: string[], css: boolean, skipFrom: number, skipTo: number): Section[] {
  const re = css ? /^\s*\/\*\s*§(\d+)\s+(.+?)\s*\*\/\s*$/ : /^\s*\/\/\s*§(\d+)\s+(.+?)\s*$/;
  const out: Section[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i >= skipFrom && i <= skipTo) continue;
    const m = re.exec(lines[i]);
    if (m) out.push({ n: Number(m[1]), title: m[2].trim(), line: i + 1 });
  }
  return out;
}

/** Comment start positions that sit between statements (never inside JSX or an expression). */
function statementLevelComments(rel: string): Set<number> {
  const sf = sourceOf(rel);
  const text = sf.getFullText();
  const out = new Set<number>();
  const collect = (pos: number): void => {
    for (const r of ts.getLeadingCommentRanges(text, pos) ?? []) out.add(r.pos);
    for (const r of ts.getTrailingCommentRanges(text, pos) ?? []) out.add(r.pos);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isSourceFile(node) || ts.isBlock(node) || ts.isModuleBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node)) {
      for (const st of node.statements) collect(st.getFullStart());
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  collect(sf.endOfFileToken.getFullStart());
  return out;
}

function sectionsRequired(): string[] {
  const want = new Set<string>();
  for (const p of Object.keys(allowlist)) if (p.startsWith("src/")) want.add(p);
  if (files.includes("prisma/schema.prisma")) want.add("prisma/schema.prisma");
  const splitByLane = files.some((f) => f.startsWith("src/styles/") && f.endsWith(".css"));
  if (!splitByLane && files.includes("src/app/globals.css")) want.add("src/app/globals.css");
  return [...want].sort();
}

function szSections(): void {
  for (const p of sectionsRequired()) {
    const css = p.endsWith(".css");
    const marker = css ? "/* SECTIONS */" : 'SECTIONS (grep "^// §"):';
    const lines = readText(p).split("\n");
    const at = lines.slice(0, INDEX_WINDOW).findIndex((l) => l.includes(marker));
    if (at < 0) {
      add("SZ-sections", p, REMEDY.sections, `no ${marker} index in the first ${INDEX_WINDOW} lines`);
      continue;
    }
    const index = indexEntries(lines, at);
    if (index.length < SECTION_MIN) {
      add("SZ-sections", p, REMEDY.sections, `the index lists ${index.length} section(s), at least ${SECTION_MIN} are required`);
      continue;
    }
    const lastIndexLine = index[index.length - 1].line - 1;
    const found = banners(lines, css, at, lastIndexLine);
    const want = index.map((s) => `§${s.n} ${s.title}`).join(" · ");
    const have = found.map((s) => `§${s.n} ${s.title}`).join(" · ");
    if (want !== have) {
      add("SZ-sections", p, REMEDY.sections, `index [${want}] ≠ banners [${have || "none"}]`);
      continue;
    }
    if (p.endsWith(".tsx")) {
      const allowed = statementLevelComments(p);
      const starts = new Map<number, number>();
      let pos = 0;
      for (let i = 0; i < lines.length; i++) {
        starts.set(i + 1, pos + (lines[i].length - lines[i].trimStart().length));
        pos += lines[i].length + 1;
      }
      for (const b of found) {
        const start = starts.get(b.line);
        if (start === undefined || !allowed.has(start)) add("SZ-sections", p, "in a .tsx file a §N banner sits between statements, never inside JSX", `§${b.n} ${b.title} is not at statement level`);
      }
    }
  }
}

/* ------------------------------------------------------------------ SZ-headers */
function headerScope(p: string): "lib" | "component" | "hook" | "script" | "test" | null {
  if (/^src\/lib\/.+\.ts$/.test(p)) return "lib";
  if (/^src\/components\/.+\.(ts|tsx)$/.test(p)) return "component";
  if (/^src\/hooks\/[^/]+\.ts$/.test(p)) return "hook";
  if (/^scripts\/[^/]+\.(ts|mjs|js|sh)$/.test(p)) return "script";
  if (/^tests\/test-.+\.ts$/.test(p)) return "test";
  return null;
}

/** The header comment block of a code file: the comments above its first statement (after "use client"). */
function headerLinesOf(rel: string): string[] {
  const sf = sourceOf(rel);
  const text = sf.getFullText();
  const out: string[] = [];
  const take = (st: ts.Statement): void => {
    for (const r of ts.getLeadingCommentRanges(text, st.getFullStart()) ?? []) {
      for (const line of text.slice(r.pos, r.end).split("\n")) out.push(line.trim());
    }
  };
  const first = sf.statements[0];
  if (!first) return out;
  take(first);
  const directive = ts.isExpressionStatement(first) && ts.isStringLiteralLike(first.expression);
  if (directive && sf.statements[1]) take(sf.statements[1]);
  return out;
}

function shellHeaderLines(rel: string): string[] {
  const out: string[] = [];
  for (const line of readText(rel).split("\n")) {
    const t = line.trim();
    if (t.startsWith("#!")) continue;
    if (!t) {
      if (out.length) break;
      continue;
    }
    if (!t.startsWith("#")) break;
    out.push(t);
  }
  return out;
}

/** The header's first text line, with the comment marker stripped ("// x · y" and "# x · y" → "x · y"). */
function firstTextLine(lines: string[]): string {
  for (const raw of lines) {
    const t = raw
      .replace(/^(\/\/|#|\/\*+|\*+)/, "")
      .replace(/\*+\/$/, "")
      .trim();
    if (!t) continue;
    if (/^@suite\b/.test(t)) continue;
    return t;
  }
  return "";
}

function exportedComponents(rel: string): string[] {
  const sf = sourceOf(rel);
  const out: string[] = [];
  const exported = (node: ts.Node): boolean => !!ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  for (const st of sf.statements) {
    if (!exported(st)) continue;
    if (ts.isFunctionDeclaration(st) && st.name && /^[A-Z]/.test(st.name.text)) out.push(st.name.text);
    else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && /^[A-Z]/.test(d.name.text) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer) || ts.isCallExpression(d.initializer))) out.push(d.name.text);
      }
    }
  }
  return out;
}

function szHeaders(): void {
  for (const p of files) {
    const scope = headerScope(p);
    if (scope === null) {
      // the note pair scripts/AGENTS.md + scripts/CLAUDE.md (plan §6.3) is documentation, not a script
      if (/^scripts\/[^/]+$/.test(p) && !/^scripts\/(AGENTS|CLAUDE)\.md$/.test(p) && !DOMAINS.scriptTags[p] && !/\.(ts|mjs|js|sh)$/.test(p)) add("SZ-headers", p, "tag a non-code script in tests/guards/domains.json › scriptTags", "untagged script file");
      continue;
    }
    const lines = p.endsWith(".sh") ? shellHeaderLines(p) : headerLinesOf(p);
    const first = firstTextLine(lines);
    if (!first) {
      add("SZ-headers", p, scope === "test" ? "tests/test-*.ts carry the purpose comment on line 2, under the // @suite line" : REMEDY.header, "no header comment");
      continue;
    }
    if (first.length < HEADER_MIN || first.length > HEADER_MAX) add("SZ-headers", p, REMEDY.header, `header line is ${first.length} chars, not ${HEADER_MIN}–${HEADER_MAX}`);
    if (scope === "hook") {
      const m = /^([a-z]+) · .+/.exec(first);
      if (!m || !DOMAINS.vocabulary.includes(m[1])) add("SZ-headers", p, REMEDY.headerHook, `header is "${first.slice(0, 60)}"`);
    }
    if (scope === "script") {
      const m = /^([a-z]+) · .+/.exec(first);
      if (!m || !SCRIPT_TAGS.includes(m[1])) add("SZ-headers", p, REMEDY.headerScript, `header is "${first.slice(0, 60)}"`);
    }
    if (scope === "component" && p.endsWith(".tsx")) {
      const names = exportedComponents(p);
      if (names.length > 1) {
        const block = lines.join(" ");
        const missing = names.filter((n) => !block.includes(n));
        if (missing.length) add("SZ-headers", p, REMEDY.headerExports, `header does not name ${missing.join(", ")}`);
      }
    }
  }
}

/* ------------------------------------------------------------------ run */
export function collect(): Finding[] {
  findings.length = 0;
  szCap();
  szAllow();
  szSections();
  szHeaders();
  return findings;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = collect();
  console.log(`size: ${files.length} files, ${Object.keys(allowlist).length} allowlist entries (${ALLOWLIST_PATH})`);
  process.exitCode = emit(result, "size");
}
