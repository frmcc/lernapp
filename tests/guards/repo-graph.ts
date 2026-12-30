// tooling · the import graph every guard reads: file list, TypeScript AST edges, specifier resolution, --affected
/*
 * Usage (repo root = cwd):
 *   npx tsx tests/guards/repo-graph.ts --affected <path…>   → the test aliases that reach those paths
 *   npx tsx tests/guards/repo-graph.ts --affected-json <path…> → {"suites": […], "mirrorNotes": […]} (tests/run.mjs)
 *   npx tsx tests/guards/repo-graph.ts --stats              → file, edge and root counts
 *
 * Files: `git ls-files --cached --others --exclude-standard`, minus paths gone from disk (outside
 * git: a walk honouring .gitignore) and minus `legacy/` (retired code kept as text, never built:
 * legacy/v1/README.md — no guard, map or graph reads it). Parsed once with the TypeScript AST, no type-check, no program.
 * Edges: import, import type (typeOnly), export … from, literal import() and require(), type-position
 * import("…"), new URL("<lit>", import.meta.url) and path.join|resolve(__dirname|process.cwd(), "<lit>"…).
 * Resolution maps @/ → src/, then tries the literal path and the path with .ts .tsx .js .mjs appended
 * (also when the basename already holds a dot, e.g. quiz-tag-7.prompt); an index file is never tried,
 * because barrels are forbidden.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const CODE_RE = /\.(ts|tsx|mjs|cjs|js)$/;
const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs"];

export type EdgeKind = "import" | "export-from" | "dynamic-import" | "require" | "type-import" | "url" | "path-join";

export interface Edge {
  from: string;
  to: string | null;
  spec: string;
  kind: EdgeKind;
  typeOnly: boolean;
  line: number;
  pkg: string | null;
}

/* ------------------------------------------------------------------ files */
function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === ".next") continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else if (entry.isFile()) out.push(path.relative(ROOT, abs).split(path.sep).join("/"));
  }
}

/** Retired code kept as text (legacy/v1/README.md): outside every guard, the map and the import graph. */
const LEGACY_DIR = "legacy/";

let fileCache: string[] | null = null;
export function trackedFiles(): string[] {
  if (fileCache) return fileCache;
  let list: string[] = [];
  try {
    const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    list = out.split("\n").filter(Boolean);
  } catch {
    walk(ROOT, list);
  }
  const seen = new Set<string>();
  fileCache = list
    .filter((p) => {
      if (p.startsWith(LEGACY_DIR)) return false;
      if (seen.has(p)) return false;
      seen.add(p);
      try {
        return statSync(path.join(ROOT, p)).isFile();
      } catch {
        return false;
      }
    })
    .sort();
  return fileCache;
}

export function fileSet(): Set<string> {
  return new Set(trackedFiles());
}

const textCache = new Map<string, string>();
export function readText(rel: string): string {
  let text = textCache.get(rel);
  if (text === undefined) {
    text = readFileSync(path.join(ROOT, rel), "utf8");
    textCache.set(rel, text);
  }
  return text;
}

const sourceCache = new Map<string, ts.SourceFile>();
export function sourceOf(rel: string): ts.SourceFile {
  let sf = sourceCache.get(rel);
  if (!sf) {
    sf = ts.createSourceFile(rel, readText(rel), ts.ScriptTarget.Latest, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : rel.endsWith(".js") || rel.endsWith(".mjs") || rel.endsWith(".cjs") ? ts.ScriptKind.JS : ts.ScriptKind.TS);
    sourceCache.set(rel, sf);
  }
  return sf;
}

/* ------------------------------------------------------------------ resolution */
function candidate(spec: string, fromFile: string): string | null {
  if (spec.startsWith("@/")) return `src/${spec.slice(2)}`;
  if (spec.startsWith("./") || spec.startsWith("../")) {
    const joined = path.posix.join(path.posix.dirname(fromFile), spec);
    return path.posix.normalize(joined);
  }
  return null;
}

/** The repo file a specifier names, or null for a package or an unresolvable path. */
export function resolveSpec(fromFile: string, spec: string): string | null {
  const base = candidate(spec, fromFile);
  if (base === null) return null;
  const files = fileSet();
  if (files.has(base)) return base;
  for (const ext of EXTENSIONS) if (files.has(base + ext)) return base + ext;
  return null;
}

/** The package a specifier names ("next/navigation" → "next/navigation"), or null for a repo path. */
export function packageOf(spec: string): string | null {
  if (spec.startsWith("@/") || spec.startsWith(".") || spec.startsWith("/")) return null;
  return spec;
}

function literalPath(fromFile: string, parts: string[], fromRoot: boolean): string | null {
  const joined = path.posix.normalize(path.posix.join(fromRoot ? "." : path.posix.dirname(fromFile), ...parts));
  const files = fileSet();
  if (files.has(joined)) return joined;
  for (const ext of EXTENSIONS) if (files.has(joined + ext)) return joined + ext;
  return null;
}

/* ------------------------------------------------------------------ edges */
function allTypeOnly(clause: ts.ImportClause | undefined): boolean {
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamedImports(bindings) && !clause.name && bindings.elements.length > 0) {
    return bindings.elements.every((e) => e.isTypeOnly);
  }
  return false;
}

function exportTypeOnly(node: ts.ExportDeclaration): boolean {
  if (node.isTypeOnly) return true;
  const clause = node.exportClause;
  if (clause && ts.isNamedExports(clause) && clause.elements.length > 0) return clause.elements.every((e) => e.isTypeOnly);
  return false;
}

function stringOf(node: ts.Node | undefined): string | null {
  return node && ts.isStringLiteralLike(node) ? node.text : null;
}

const edgeCache = new Map<string, Edge[]>();
export function edgesOf(rel: string): Edge[] {
  const cached = edgeCache.get(rel);
  if (cached) return cached;
  const out: Edge[] = [];
  if (!CODE_RE.test(rel)) {
    edgeCache.set(rel, out);
    return out;
  }
  const sf = sourceOf(rel);
  const add = (spec: string, kind: EdgeKind, typeOnly: boolean, node: ts.Node, to?: string | null): void => {
    out.push({
      from: rel,
      to: to === undefined ? resolveSpec(rel, spec) : to,
      spec,
      kind,
      typeOnly,
      line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
      pkg: to === undefined ? packageOf(spec) : null,
    });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const spec = stringOf(node.moduleSpecifier);
      if (spec !== null) add(spec, "import", allTypeOnly(node.importClause), node);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const spec = stringOf(node.moduleSpecifier);
      if (spec !== null) add(spec, "export-from", exportTypeOnly(node), node);
    } else if (ts.isImportTypeNode(node)) {
      const arg = ts.isLiteralTypeNode(node.argument) ? stringOf(node.argument.literal) : null;
      if (arg !== null) add(arg, "type-import", true, node);
    } else if (ts.isCallExpression(node)) {
      const arg0 = node.arguments[0];
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const spec = stringOf(arg0);
        if (spec !== null) add(spec, "dynamic-import", false, node);
      } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
        const spec = stringOf(arg0);
        if (spec !== null) add(spec, "require", false, node);
      } else {
        const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ts.isIdentifier(node.expression) ? node.expression.text : "";
        if ((callee === "join" || callee === "resolve") && arg0) {
          const fromRoot = ts.isCallExpression(arg0) && ts.isPropertyAccessExpression(arg0.expression) && arg0.expression.name.text === "cwd";
          const fromDir = ts.isIdentifier(arg0) && arg0.text === "__dirname";
          if (fromRoot || fromDir) {
            const parts: string[] = [];
            let literal = true;
            for (const a of node.arguments.slice(1)) {
              const s = stringOf(a);
              if (s === null) literal = false;
              else parts.push(s);
            }
            if (literal && parts.length) add(parts.join("/"), "path-join", false, node, literalPath(rel, parts, fromRoot));
          }
        }
      }
    } else if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "URL") {
      const spec = stringOf(node.arguments?.[0]);
      const second = node.arguments?.[1];
      const meta = second ? second.getText(sf).replace(/\s+/g, "") : "";
      if (spec !== null && meta === "import.meta.url") add(spec, "url", false, node, literalPath(rel, [spec], false));
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  edgeCache.set(rel, out);
  return out;
}

export function allEdges(): Edge[] {
  return trackedFiles().filter((f) => CODE_RE.test(f)).flatMap(edgesOf);
}

/** Value edges (the ones a bundler follows): static imports, export … from, literal import(), require(). */
export function isValueEdge(e: Edge): boolean {
  return !e.typeOnly && (e.kind === "import" || e.kind === "export-from" || e.kind === "dynamic-import" || e.kind === "require");
}

/** True when the file's first statement is the "use client" directive. */
export function isClientEntry(rel: string): boolean {
  if (!CODE_RE.test(rel)) return false;
  const first = sourceOf(rel).statements[0];
  return !!first && ts.isExpressionStatement(first) && ts.isStringLiteralLike(first.expression) && first.expression.text === "use client";
}

/** Every repo file reachable from the roots along the edges the filter accepts (roots included). */
export function closure(roots: string[], keep: (e: Edge) => boolean): Set<string> {
  const seen = new Set<string>(roots);
  const queue = [...roots];
  while (queue.length) {
    const file = queue.shift() as string;
    for (const e of edgesOf(file)) {
      if (!e.to || seen.has(e.to) || !keep(e)) continue;
      seen.add(e.to);
      queue.push(e.to);
    }
  }
  return seen;
}

/* ------------------------------------------------------------------ --affected */
interface Suite {
  alias: string;
  files: string[];
  textPins: string[];
}

export function suites(): Suite[] {
  const manifest = path.join(ROOT, "tests", "suites.json");
  if (!existsSync(manifest)) return [];
  const doc = JSON.parse(readFileSync(manifest, "utf8")) as { suites?: { alias: string; files?: string[]; textPins?: string[] }[] };
  return (doc.suites ?? []).map((s) => ({ alias: s.alias, files: s.files ?? [], textPins: s.textPins ?? [] }));
}

/** An edge that loads a module. `url` and `path-join` edges read a file as TEXT instead. */
export function isModuleEdge(e: Edge): boolean {
  return e.kind === "import" || e.kind === "export-from" || e.kind === "dynamic-import" || e.kind === "require" || e.kind === "type-import";
}

/**
 * What a suite depends on. `imports`: every file its test files reach along module edges.
 * `text`: its textPins plus every file a reached module reads as text — direct dependencies
 * only, never followed further (a pinned page does not drag in the client graph it imports).
 * `direct`: the src modules its test files import themselves (what the suite tests).
 */
export interface SuiteReach {
  alias: string;
  imports: Set<string>;
  text: Set<string>;
  direct: Set<string>;
}

let reachCache: SuiteReach[] | null = null;
export function suiteReach(): SuiteReach[] {
  if (reachCache) return reachCache;
  reachCache = suites().map((suite) => {
    const files = suite.files.filter((f) => existsSync(path.join(ROOT, f)));
    const imports = closure(files, isModuleEdge);
    const text = new Set(suite.textPins);
    for (const f of imports) for (const e of edgesOf(f)) if (e.to && !isModuleEdge(e)) text.add(e.to);
    const direct = new Set<string>();
    for (const f of files) for (const e of edgesOf(f)) if (e.to && isModuleEdge(e) && e.to.startsWith("src/")) direct.add(e.to);
    return { alias: suite.alias, imports, text, direct };
  });
  return reachCache;
}

/** The domain word of a src file: its folder under src/lib/ or src/components/, or a src/hooks/ file's header tag. */
export function domainOf(rel: string): string | null {
  const m = /^src\/(?:lib|components)\/([^/]+)\//.exec(rel);
  if (m) return m[1];
  if (!/^src\/hooks\/[^/]+\.tsx?$/.test(rel) || !existsSync(path.join(ROOT, rel))) return null;
  const tag = /^(?:["']use client["'];?\s*)?\/\/\s*([a-z]+) · /.exec(readText(rel));
  return tag ? tag[1] : null;
}

export type AffectReason = "import" | "text" | "domain";

/**
 * Why each suite is affected by one file: "import" (its test files reach the file along module
 * edges), "text" (it pins or reads the file as text), "domain" (a view or hook under src/components/
 * or src/hooks/ directly imports a module of its own domain that the suite's test files import
 * directly — it is covered by the suite of the logic it renders, e.g. UniSchedule.tsx →
 * uni-schedule.ts → unischedule).
 */
export function suiteReasons(file: string): Map<string, AffectReason> {
  const out = new Map<string, AffectReason>();
  const own = /^src\/(components|hooks)\//.test(file) ? domainOf(file) : null;
  const sameDomain = own ? edgesOf(file).filter((e) => e.to && isModuleEdge(e) && domainOf(e.to) === own).map((e) => e.to as string) : [];
  for (const s of suiteReach()) {
    if (s.imports.has(file)) out.set(s.alias, "import");
    else if (s.text.has(file)) out.set(s.alias, "text");
    else if (sameDomain.some((d) => s.direct.has(d))) out.set(s.alias, "domain");
  }
  return out;
}

/** Tracked files a path argument names: the file itself, or every tracked file below a directory. */
function expandPaths(paths: string[]): string[] {
  const wanted = paths.map((p) => p.replace(/^\.\//, "").replace(/\/+$/, ""));
  const hit = (file: string): boolean => wanted.some((w) => file === w || file.startsWith(`${w}/`));
  const found = trackedFiles().filter(hit);
  return [...new Set([...found, ...wanted.filter((w) => !found.some((f) => f === w || f.startsWith(`${w}/`)))])];
}

/** Aliases whose suites import one of the paths, read it as text, or test its domain's logic (suiteReasons). */
export function affected(paths: string[]): string[] {
  const out = new Set<string>();
  for (const file of expandPaths(paths)) for (const alias of suiteReasons(file).keys()) out.add(alias);
  return [...out].sort();
}

/** Every note whose `## Mirrors` rows have a side in one of the paths (a file, or a directory above it). */
export function mirrorNotes(paths: string[]): string[] {
  const wanted = paths.map((p) => p.replace(/^\.\//, "").replace(/\/+$/, ""));
  const hit = (side: string): boolean => wanted.some((w) => side === w || side.startsWith(`${w}/`));
  const out: string[] = [];
  for (const note of trackedFiles().filter((f) => f === "AGENTS.md" || f.endsWith("/AGENTS.md"))) {
    let inside = false;
    for (const line of readText(note).split("\n")) {
      if (/^#{1,6}\s/.test(line)) {
        inside = /^##\s+Mirrors\s*$/.test(line);
        continue;
      }
      if (!inside || !/^-\s+(=ext|=|~)\s/.test(line)) continue;
      const sides = line.split("↔").map((side) => /([A-Za-z0-9_@./[\]-]+\.[A-Za-z0-9]+)(?:`?\s*›|`?\s*(?:§\d+)?\s*$)/.exec(side.trim())?.[1] ?? "");
      if (sides.some((side) => side && hit(side)) && !out.includes(note)) out.push(note);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ CLI */
function main(argv: string[]): number {
  const j = argv.indexOf("--affected-json");
  if (j >= 0) {
    const paths = argv.slice(j + 1).filter((a) => !a.startsWith("--"));
    if (!paths.length) {
      console.error("usage: tsx tests/guards/repo-graph.ts --affected-json <path…>");
      return 2;
    }
    console.log(JSON.stringify({ suites: affected(paths), mirrorNotes: mirrorNotes(paths) }));
    return 0;
  }
  const i = argv.indexOf("--affected");
  if (i >= 0) {
    const paths = argv.slice(i + 1).filter((a) => !a.startsWith("--"));
    if (!paths.length) {
      console.error("usage: tsx tests/guards/repo-graph.ts --affected <path…>");
      return 2;
    }
    console.log(affected(paths).join(" "));
    return 0;
  }
  if (argv.includes("--stats")) {
    const files = trackedFiles();
    const code = files.filter((f) => CODE_RE.test(f));
    const edges = allEdges();
    const roots = code.filter(isClientEntry);
    console.log(`files ${files.length} · code ${code.length} · edges ${edges.length} (${edges.filter(isValueEdge).length} value, ${edges.filter((e) => !e.to && e.pkg).length} package) · "use client" roots ${roots.length}`);
    return 0;
  }
  console.error("usage: tsx tests/guards/repo-graph.ts [--affected <path…> | --affected-json <path…> | --stats]");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
