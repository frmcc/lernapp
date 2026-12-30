// tooling · move files with git mv and rewrite every reference to them (docs/recipes.md › R17):
// specifiers, URL/path literals and — with --text — comments, Markdown and guard JSON
/*
 * Usage (repo root = cwd):
 *   tsx scripts/move-files.ts <map.json> [--dry-run] [--text]
 *
 * map.json = { "old/path": "new/path" }
 *          | { "old/path": { "split": { "<exportName>": "new/path" } } }
 * The split form moves no code: it only splits the import/export statements of the
 * importers, one statement per target module.
 *
 * Always rewritten, in src/**, tests/** and scripts/**, for every specifier that resolves
 * to a moved file: static import / export … from / import type, string-literal import()
 * in value and type position, require(), new URL("<lit>", import.meta.url) and
 * path.join|resolve(__dirname|process.cwd(), "<lit>", …). Style: inside src/ the
 * specifier becomes @/<path without extension> (a target in the same folder stays ./x);
 * inside tests/ and scripts/ it becomes a depth-correct relative path that keeps the
 * original's extension style. In every rewritten src file all other ../ specifiers are
 * normalized to @/.
 *
 * --text additionally rewrites exact repo-relative old paths in *.md (not docs/archive/**),
 * in the comments of src|tests|scripts, in the # comment lines of Dockerfile,
 * and deploy-gcp.sh, in the // comment lines of prisma/schema.prisma
 * and in tests/suites.json and tests/guards/*.json (keys and values; pending.d/ is per-entry
 * and never rewritten). prisma/migrations/**, prisma/*.sql and .claude/** are never touched.
 *
 * The report goes to stdout with --dry-run too: counts per rewrite kind, every old path
 * still occurring in a tracked file (those are hand edits — log strings, prose), and every
 * specifier that resolves nowhere. Exit 1 = a refused move or an unresolvable specifier.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import * as ts from "typescript";

type Split = { split: Record<string, string> };
type Entry = string | Split;
type Edit = { start: number; end: number; text: string; kind: string };

const CODE_EXT = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const TRY_EXT = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".json"];
const DROP_EXT = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const SCAN_ROOTS = ["src/", "tests/", "scripts/"];
const TEXT_SKIP = [/^docs\/archive\//, /^prisma\/migrations\//, /^prisma\/.*\.sql$/, /^\.claude\//];
const PATH_CHAR = /[A-Za-z0-9_\-/]/;

const posix = path.posix;
const isSplit = (e: Entry): e is Split => typeof e === "object" && e !== null && "split" in e;
const dirOf = (p: string) => posix.dirname(p);
const stripExt = (p: string) => (DROP_EXT.includes(posix.extname(p)) ? p.slice(0, -posix.extname(p).length) : p);
const rel = (fromDir: string, to: string) => {
  const r = posix.relative(fromDir, to);
  return r.startsWith(".") ? r : "./" + r;
};

function lsFiles(): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 64 << 20 })
    .split("\n")
    .filter(Boolean);
}

/** Text file contents, or null for binaries and unreadable paths. */
function readText(p: string): string | null {
  let buf: Buffer;
  try {
    buf = fs.readFileSync(p);
  } catch {
    return null;
  }
  if (buf.subarray(0, 8000).includes(0)) return null;
  return buf.toString("utf8");
}

// ---------------------------------------------------------------- the map
function loadMap(file: string) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Entry>;
  const moves = new Map<string, string>();
  const splits = new Map<string, Record<string, string>>();
  for (const [from, to] of Object.entries(raw)) {
    if (isSplit(to)) splits.set(from, to.split);
    else moves.set(from, to);
  }
  return { moves, splits };
}

/** Refusals of §3.4: missing source, existing destination, index file, duplicate basename. */
function checkMoves(moves: Map<string, string>, files: Set<string>): string[] {
  const bad: string[] = [];
  const byBase = new Map<string, string>();
  for (const f of files) if (SCAN_ROOTS.some((r) => f.startsWith(r))) byBase.set(posix.basename(f), f);
  for (const [from, to] of moves) {
    if (!files.has(from)) bad.push(`${from}: not a tracked file`);
    if (files.has(to) || fs.existsSync(to)) bad.push(`${to}: destination exists`);
    if (/^index\.(ts|tsx|js|jsx|mjs|cjs)$/.test(posix.basename(to))) bad.push(`${to}: index files are forbidden under src/ (ST-files)`);
    const base = posix.basename(to);
    const owner = byBase.get(base);
    if (owner && owner !== from && !moves.has(owner)) bad.push(`${to}: basename already used by ${owner} (ST-names)`);
    for (const [from2, to2] of moves) if (from2 !== from && posix.basename(to2) === base) bad.push(`${to}: basename collides with ${to2} (ST-names)`);
  }
  return [...new Set(bad)];
}

// ---------------------------------------------------------------- resolution
class Repo {
  files: Set<string>;
  moves: Map<string, string>;
  splits: Map<string, Record<string, string>>;
  unresolved: string[] = [];
  constructor(files: Set<string>, moves: Map<string, string>, splits: Map<string, Record<string, string>>) {
    this.files = files;
    this.moves = moves;
    this.splits = splits;
  }
  /** old repo path of `spec` as written in a file that lives at `fromOld`, or null when it is a package. */
  resolve(fromOld: string, spec: string): { target: string | null; relative: boolean } {
    let base: string;
    if (spec.startsWith("@/")) base = "src/" + spec.slice(2);
    else if (spec.startsWith("./") || spec.startsWith("../")) base = posix.normalize(posix.join(dirOf(fromOld), spec));
    else return { target: null, relative: false };
    for (const e of TRY_EXT) {
      const cand = base + e;
      if (this.files.has(cand)) return { target: cand, relative: true };
    }
    for (const e of TRY_EXT.slice(1)) {
      const cand = posix.join(base, "index" + e);
      if (this.files.has(cand)) return { target: cand, relative: true };
    }
    return { target: null, relative: true };
  }
  moved(p: string): string {
    return this.moves.get(p) ?? p;
  }
  /** the specifier text for `targetNew` as seen from the file that will live at `fileNew`. */
  spec(fileNew: string, targetNew: string, original: string): string {
    const hadExt = CODE_EXT.includes(posix.extname(original)) || posix.extname(original) === ".json";
    const ext = posix.extname(targetNew);
    const keepExt = !DROP_EXT.includes(ext);
    if (fileNew.startsWith("src/")) {
      const body = keepExt ? targetNew : stripExt(targetNew);
      if (dirOf(fileNew) === dirOf(targetNew)) return "./" + posix.basename(body);
      return body.startsWith("src/") ? "@/" + body.slice(4) : rel(dirOf(fileNew), body);
    }
    const body = keepExt || hadExt ? targetNew : stripExt(targetNew);
    return rel(dirOf(fileNew), body);
  }
}

// ---------------------------------------------------------------- code rewriting
/** Every module specifier / path literal of one code file, as edits against its source text. */
function codeEdits(fileOld: string, fileNew: string, src: string, repo: Repo): Edit[] {
  const sf = ts.createSourceFile(fileOld, src, ts.ScriptTarget.Latest, true, fileOld.endsWith(".tsx") ? ts.ScriptKind.TSX : undefined);
  const edits: Edit[] = [];
  const quote = (lit: ts.StringLiteralLike, text: string) => (src[lit.getStart(sf)] === "'" ? `'${text}'` : `"${text}"`);

  /** a specifier literal: rewrite when its target moved, normalize ../ inside src otherwise. */
  const onSpecifier = (lit: ts.StringLiteralLike, kind: string) => {
    const spec = lit.text;
    const { target, relative } = repo.resolve(fileOld, spec);
    if (!relative) return;
    if (!target) {
      repo.unresolved.push(`${fileOld}: ${spec} (${kind})`);
      return;
    }
    const targetNew = repo.moved(target);
    const next = repo.spec(fileNew, targetNew, spec);
    const changed = targetNew !== target;
    // a relative specifier of a file that moves itself has to be re-based even when its target stays
    const rebase = fileNew !== fileOld && (spec.startsWith("./") || spec.startsWith("../"));
    const normalize = fileNew.startsWith("src/") && spec.startsWith("../");
    if (!changed && !rebase && !normalize) return;
    if (next === spec) return;
    edits.push({ start: lit.getStart(sf), end: lit.getEnd(), text: quote(lit, next), kind: changed ? kind : rebase ? "rebase" : "normalize" });
  };

  /** new URL("lit", import.meta.url) and path.join|resolve(__dirname|process.cwd(), "a", "b") */
  const onPathLiteral = (lits: ts.StringLiteral[], baseOld: string, baseNew: string, kind: string) => {
    const joined = posix.normalize(posix.join(baseOld, ...lits.map((l) => l.text)));
    let target: string | null = null;
    for (const e of TRY_EXT) if (repo.files.has(joined + e)) target = joined + e;
    if (!target) return;
    const targetNew = repo.moved(target);
    if (targetNew === target && baseNew === baseOld) return;
    const suffix = target.slice(joined.length);
    let next = rel(baseNew, targetNew.slice(0, targetNew.length - suffix.length));
    if (lits.length === 1) {
      if (next === lits[0].text) return;
      edits.push({ start: lits[0].getStart(sf), end: lits[0].getEnd(), text: quote(lits[0], next), kind });
      return;
    }
    if (next.startsWith("./")) next = next.slice(2);
    const parts = next.split("/").map((s) => quote(lits[0], s));
    edits.push({ start: lits[0].getStart(sf), end: lits[lits.length - 1].getEnd(), text: parts.join(", "), kind });
  };

  const pathBase = (n: ts.Node) =>
    ts.isIdentifier(n) && n.text === "__dirname"
      ? dirOf(fileOld)
      : ts.isCallExpression(n) && n.arguments.length === 0 && /^(process\.cwd|cwd)$/.test(n.expression.getText(sf))
        ? ""
        : null;

  const walk = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const split = splitEdit(node, sf, src, repo, fileOld, fileNew);
      if (split) edits.push(split);
      else onSpecifier(node.moduleSpecifier, "import");
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      onSpecifier(node.argument.literal, "import-type");
    } else if (ts.isCallExpression(node) && node.arguments.length) {
      const callee = node.expression;
      const first = node.arguments[0];
      if (ts.isStringLiteralLike(first) && callee.kind === ts.SyntaxKind.ImportKeyword) onSpecifier(first, "dynamic-import");
      else if (ts.isStringLiteralLike(first) && ts.isIdentifier(callee) && callee.text === "require") onSpecifier(first, "require");
      else if (node.arguments.length > 1 && /^(path\.)?(join|resolve)$/.test(callee.getText(sf))) {
        const base = pathBase(first);
        if (base !== null) {
          const lits: ts.StringLiteral[] = [];
          for (const a of node.arguments.slice(1)) {
            if (!ts.isStringLiteral(a)) break;
            lits.push(a);
          }
          if (lits.length) onPathLiteral(lits, base, base === "" ? "" : dirOf(fileNew), "path-join");
        }
      }
    } else if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "URL" &&
      node.arguments?.length === 2 &&
      ts.isStringLiteral(node.arguments[0]) &&
      /^import\.meta\.url$/.test(node.arguments[1].getText(sf))
    ) {
      onPathLiteral([node.arguments[0] as ts.StringLiteral], dirOf(fileOld), dirOf(fileNew), "url");
    }
    ts.forEachChild(node, walk);
  };
  walk(sf);
  return edits;
}

/** The split form: one statement per target module, the rest kept on the old specifier. */
function splitEdit(node: ts.ImportDeclaration | ts.ExportDeclaration, sf: ts.SourceFile, src: string, repo: Repo, fileOld: string, fileNew: string): Edit | null {
  const spec = (node.moduleSpecifier as ts.StringLiteral).text;
  const { target } = repo.resolve(fileOld, spec);
  if (!target) return null;
  const table = repo.splits.get(target);
  if (!table) return null;
  const clause = ts.isImportDeclaration(node) ? node.importClause : node.exportClause;
  const named = clause && ((ts.isImportClause(clause) && clause.namedBindings && ts.isNamedImports(clause.namedBindings) && clause.namedBindings) || (ts.isNamedExports(clause) && clause));
  if (!named) {
    repo.unresolved.push(`${fileOld}: ${spec} — split needs a named import/export list, found ${ts.isImportDeclaration(node) ? "a default or namespace import" : "export *"}`);
    return null;
  }
  const kw = ts.isImportDeclaration(node) ? "import" : "export";
  const typeOnly = ts.isImportDeclaration(node) ? !!node.importClause?.isTypeOnly : node.isTypeOnly;
  const groups = new Map<string, string[]>();
  const defaultName = ts.isImportDeclaration(node) && node.importClause?.name ? node.importClause.name.getText(sf) : "";
  for (const el of named.elements) {
    const name = (el.propertyName ?? el.name).getText(sf);
    const to = table[name] ?? target;
    if (!groups.has(to)) groups.set(to, []);
    groups.get(to)!.push(el.getText(sf));
  }
  const indent = src.slice(src.lastIndexOf("\n", node.getStart(sf)) + 1, node.getStart(sf));
  const stmts = [...groups].map(([to, names], i) => {
    const s = repo.spec(fileNew, repo.moved(to), spec);
    const head = `${kw} ${typeOnly ? "type " : ""}${i === 0 && defaultName ? defaultName + ", " : ""}{ ${names.join(", ")} } from "${s}";`;
    return i === 0 ? head : indent + head;
  });
  return { start: node.getStart(sf), end: node.getEnd(), text: stmts.join("\n"), kind: "split" };
}

function applyEdits(src: string, edits: Edit[]): string {
  let out = src;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

// ---------------------------------------------------------------- --text and the stale scan
function needlesFor(oldPath: string, newPath: string, isDir: (p: string) => boolean) {
  const out = [{ needle: oldPath, replacement: newPath, bare: false }];
  const ext = posix.extname(oldPath);
  if (oldPath.includes("/") && ext && !isDir(oldPath.slice(0, -ext.length))) {
    out.push({ needle: oldPath.slice(0, -ext.length), replacement: stripExt(newPath), bare: true });
  }
  return out;
}

const startOk = (text: string, i: number) => i === 0 || !/[A-Za-z0-9_-]/.test(text[i - 1]);
function followOk(text: string, end: number) {
  const c = text[end];
  if (c === undefined) return true;
  if (c === ".") {
    const d = text[end + 1];
    return d === undefined || !PATH_CHAR.test(d);
  }
  return !PATH_CHAR.test(c);
}

/** Every ST-rule hit of the needles inside `text`, optionally restricted to the given ranges. */
function hits(text: string, list: ReturnType<typeof needlesFor>, ranges?: { start: number; end: number }[]) {
  const found: { start: number; end: number; needle: string; replacement: string }[] = [];
  for (const n of list) {
    let i = text.indexOf(n.needle);
    while (i >= 0) {
      const end = i + n.needle.length;
      const ok = startOk(text, i) && followOk(text, end) && !(n.bare && text[end] === "/") && (!ranges || ranges.some((r) => i >= r.start && end <= r.end));
      if (ok) found.push({ start: i, end, needle: n.needle, replacement: n.replacement });
      i = text.indexOf(n.needle, i + 1);
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

/** Comment ranges of a code file; # or // line comments of a plain-text file. */
function commentRanges(file: string, text: string): { start: number; end: number }[] {
  const ext = posix.extname(file);
  if (CODE_EXT.includes(ext)) {
    // every comment is leading trivia of some token — a raw scanner mis-tokenizes JSX, the parsed tree does not
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : undefined);
    const out: { start: number; end: number }[] = [];
    const seen = new Set<number>();
    const visit = (node: ts.Node) => {
      const kids = node.getChildren(sf);
      if (kids.length) {
        for (const k of kids) visit(k);
        return;
      }
      for (const r of ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []) {
        if (seen.has(r.pos)) continue;
        seen.add(r.pos);
        out.push({ start: r.pos, end: r.end });
      }
    };
    visit(sf);
    return out;
  }
  const marker = file.endsWith(".prisma") ? "//" : "#";
  const out: { start: number; end: number }[] = [];
  let pos = 0;
  for (const line of text.split("\n")) {
    const i = line.indexOf(marker);
    if (i >= 0 && line.slice(0, i).trim() === "") out.push({ start: pos + i, end: pos + line.length });
    pos += line.length + 1;
  }
  return out;
}

/** Which part of a file --text may rewrite: whole file, comments only, or nothing. */
function textScope(file: string): "all" | "comments" | null {
  if (TEXT_SKIP.some((re) => re.test(file))) return null;
  if (file.endsWith(".md")) return "all";
  if (file === "tests/suites.json") return "all";
  if (/^tests\/guards\/[^/]+\.json$/.test(file)) return "all";
  if (file === "Dockerfile" || file === "deploy-gcp.sh") return "comments";
  if (file === "prisma/schema.prisma") return "comments";
  if (SCAN_ROOTS.some((r) => file.startsWith(r)) && (CODE_EXT.includes(posix.extname(file)) || file.endsWith(".sh"))) return "comments";
  return null;
}

// ---------------------------------------------------------------- main
function main(argv: string[]): number {
  let mapFile = "";
  let dry = false;
  let text = false;
  for (const a of argv) {
    if (a === "--dry-run") dry = true;
    else if (a === "--text") text = true;
    else if (a.startsWith("--")) {
      console.error(`unknown option ${a}`);
      return 64;
    } else mapFile = a;
  }
  if (!mapFile) {
    console.error("usage: tsx scripts/move-files.ts <map.json> [--dry-run] [--text]");
    return 64;
  }
  const { moves, splits } = loadMap(mapFile);
  const all = lsFiles();
  const files = new Set(all);
  const repo = new Repo(files, moves, splits);
  const refusals = checkMoves(moves, files);
  if (refusals.length) {
    console.log(`move-files: ${refusals.length} refused move(s)`);
    for (const r of refusals) console.log(`  REFUSED ${r}`);
    return 1;
  }

  // 1 — code rewrites, computed in memory against the pre-move tree
  const counts = new Map<string, number>();
  const result = new Map<string, string>();
  const touched = new Set<string>();
  for (const f of all) {
    const dest = repo.moved(f);
    const src = readText(f);
    if (src === null) continue;
    let out = src;
    if (SCAN_ROOTS.some((r) => f.startsWith(r)) && CODE_EXT.includes(posix.extname(f))) {
      const edits = codeEdits(f, dest, src, repo);
      if (edits.length) {
        out = applyEdits(src, edits);
        touched.add(dest);
        for (const e of edits) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
      }
    }
    result.set(dest, out);
  }

  // 2 — --text: old paths in prose, comments and guard JSON
  const dirs = new Set<string>();
  for (const p of result.keys()) {
    let d = dirOf(p);
    while (d && d !== ".") {
      dirs.add(d);
      d = dirOf(d);
    }
  }
  const isDir = (p: string) => dirs.has(p);
  const needleList = [...moves].flatMap(([from, to]) => needlesFor(from, to, isDir));
  if (text && needleList.length) {
    for (const [p, content] of result) {
      const scope = textScope(p);
      if (!scope) continue;
      const ranges = scope === "comments" ? commentRanges(p, content) : undefined;
      const found = hits(content, needleList, ranges);
      if (!found.length) continue;
      let out = content;
      for (const h of [...found].reverse()) out = out.slice(0, h.start) + h.replacement + out.slice(h.end);
      result.set(p, out);
      touched.add(p);
      counts.set("text", (counts.get("text") ?? 0) + found.length);
    }
  }

  // 3 — write: git mv first, then the rewritten contents
  if (!dry) {
    for (const [from, to] of moves) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      execFileSync("git", ["mv", from, to], { stdio: ["ignore", "inherit", "inherit"] });
    }
    for (const p of touched) fs.writeFileSync(p, result.get(p)!);
  }

  // 4 — report
  console.log(`move-files ${mapFile}${dry ? " (dry run)" : ""}: ${moves.size} move(s), ${splits.size} split(s), ${touched.size} file(s) rewritten`);
  for (const k of [...counts.keys()].sort()) console.log(`  ${k}: ${counts.get(k)}`);
  const stale: string[] = [];
  const shortNeedles = [...moves].flatMap(([from, to]) => {
    const parts = from.split("/");
    if (parts.length < 2) return [];
    const short = parts.slice(-2).join("/");
    return short === from ? [] : [{ needle: short, replacement: to, bare: false }];
  });
  for (const [p, content] of result) {
    if (TEXT_SKIP.some((re) => re.test(p))) continue;
    const lines = content.split("\n");
    const at = (i: number) => {
      let pos = 0;
      for (let l = 0; l < lines.length; l++) {
        if (pos + lines[l].length >= i) return { line: l + 1, text: lines[l].trim().slice(0, 140) };
        pos += lines[l].length + 1;
      }
      return { line: 0, text: "" };
    };
    let covered = -1;
    for (const h of hits(content, [...needleList, ...shortNeedles]).sort((a, b) => a.start - b.start || b.end - a.end)) {
      if (h.start < covered) continue; // the short <dir>/<basename> needle inside a full old path
      covered = h.end;
      const w = at(h.start);
      stale.push(`  ${p}:${w.line} ${h.needle} — ${w.text}`);
    }
  }
  console.log(stale.length ? `unrewritten occurrence(s) of an old path (hand edit or prose): ${stale.length}` : "unrewritten occurrences: none");
  for (const s of stale) console.log(s);
  console.log(repo.unresolved.length ? `UNRESOLVABLE specifier(s): ${repo.unresolved.length}` : "unresolvable specifiers: none");
  for (const u of repo.unresolved) console.log(`  ${u}`);
  return repo.unresolved.length ? 1 : 0;
}

if (path.basename(process.argv[1] ?? "") === "move-files.ts") process.exitCode = main(process.argv.slice(2));
