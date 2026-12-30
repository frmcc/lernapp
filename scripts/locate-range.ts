// tooling · locate a baseline line range (or a declaration) in the current tree by token sequence; home of the shared move-proof tokenizer
/*
 * Usage (repo root = cwd):
 *   tsx locate-range.ts [<rev>:]<path>:<from>-<to> [<current-file>…] [--rev <rev>]
 *   tsx locate-range.ts sym:<name> <file>… [--rev <rev>]
 *
 * <rev>:<path>:<from>-<to>  baseline range read with `git show <rev>:<path>`.
 * <path>:<from>-<to>        rev from --rev, else $REF_SHA, else the working-tree file.
 * With no current files, every tracked .ts/.tsx/.mjs/.js file is searched.
 *
 * Output: `FOUND <file>:<from>-<to>` per exact token match (whitespace, indentation and
 * JSX text layout ignored; comments and literals kept). One match → exit 0; several →
 * exit 2; none → exit 1 with the best `PARTIAL` head/tail anchors.
 * `sym:` prints every top-level or top-level-function-body declaration of <name> as
 * `DECL <file>:<from>-<to> (comments from <line>) <kind>`.
 *
 * Tokenizer (plan §5.8): TypeScript AST leaves; whitespace/newline trivia dropped;
 * comments kept with whitespace collapsed; JSX text trimmed per the JSX whitespace
 * rules (empty text dropped); string and template literal tokens byte-exact.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import * as ts from "typescript";

export interface Tok {
  kind: ts.SyntaxKind;
  /** normalized text (see header) */
  text: string;
  start: number;
  end: number;
  /** 1-based line of `start` */
  line: number;
  /** 1-based line of the last character */
  endLine: number;
  /** true for comment tokens */
  comment: boolean;
}

export function scriptKindFor(file: string): ts.ScriptKind {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".tsx") return ts.ScriptKind.TSX;
  if (ext === ".jsx") return ts.ScriptKind.JSX;
  if (ext === ".js" || ext === ".mjs" || ext === ".cjs") return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

export function parseSource(text: string, file: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKindFor(file));
}

/** Babel/React `cleanJSXElementLiteralChild`: the text React actually renders. */
export function normalizeJsxText(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/);
  let lastNonEmptyLine = 0;
  for (let i = 0; i < lines.length; i++) if (/[^ \t]/.test(lines[i])) lastNonEmptyLine = i;
  let str = "";
  for (let i = 0; i < lines.length; i++) {
    let trimmed = lines[i].replace(/\t/g, " ");
    if (i !== 0) trimmed = trimmed.replace(/^[ ]+/, "");
    if (i !== lines.length - 1) trimmed = trimmed.replace(/[ ]+$/, "");
    if (trimmed) {
      if (i !== lastNonEmptyLine) trimmed += " ";
      str += trimmed;
    }
  }
  return str;
}

export function normalizeComment(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function isJsDocNode(node: ts.Node): boolean {
  return node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode;
}

export const TEMPLATE_KINDS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
]);

/** Readable SyntaxKind name (ts.SyntaxKind[k] prints marker aliases such as FirstTemplateToken). */
export function kindName(k: ts.SyntaxKind): string {
  const names: Partial<Record<ts.SyntaxKind, string>> = {
    [ts.SyntaxKind.NoSubstitutionTemplateLiteral]: "NoSubstitutionTemplateLiteral",
    [ts.SyntaxKind.TemplateHead]: "TemplateHead",
    [ts.SyntaxKind.TemplateMiddle]: "TemplateMiddle",
    [ts.SyntaxKind.TemplateTail]: "TemplateTail",
    [ts.SyntaxKind.SingleLineCommentTrivia]: "SingleLineCommentTrivia",
    [ts.SyntaxKind.MultiLineCommentTrivia]: "MultiLineCommentTrivia",
    [ts.SyntaxKind.StringLiteral]: "StringLiteral",
    [ts.SyntaxKind.JsxText]: "JsxText",
  };
  return names[k] ?? ts.SyntaxKind[k];
}

export const LITERAL_KINDS = new Set<ts.SyntaxKind>([ts.SyntaxKind.StringLiteral, ...TEMPLATE_KINDS]);

/** Token stream of a whole file. `sf` may be passed to reuse a parse. */
export function tokenize(text: string, file: string, sf?: ts.SourceFile): Tok[] {
  const source = sf ?? parseSource(text, file);
  const lineStarts = source.getLineStarts();
  const lineOf = (pos: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const out: Tok[] = [];
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard);
  const pushComments = (from: number, to: number): void => {
    if (to <= from) return;
    const slice = text.slice(from, to);
    if (!slice.includes("/")) return;
    scanner.setText(text, from, to - from);
    for (let k = scanner.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = scanner.scan()) {
      if (k === ts.SyntaxKind.SingleLineCommentTrivia || k === ts.SyntaxKind.MultiLineCommentTrivia) {
        const s = scanner.getTokenStart();
        const e = scanner.getTokenEnd();
        out.push({ kind: k, text: normalizeComment(text.slice(s, e)), start: s, end: e, line: lineOf(s), endLine: lineOf(Math.max(s, e - 1)), comment: true });
      }
    }
  };
  const visit = (node: ts.Node): void => {
    if (isJsDocNode(node)) return;
    const children = node.getChildren(source);
    if (children.length === 0) {
      const start = node.getStart(source);
      pushComments(node.getFullStart(), start);
      if (node.kind === ts.SyntaxKind.EndOfFileToken) return;
      if (node.end <= start) return;
      const raw = text.slice(start, node.end);
      let norm = raw;
      if (node.kind === ts.SyntaxKind.JsxText || node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces) {
        norm = normalizeJsxText(raw);
        if (!norm) return;
      }
      const kind = node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces ? ts.SyntaxKind.JsxText : node.kind;
      out.push({ kind, text: norm, start, end: node.end, line: lineOf(start), endLine: lineOf(node.end - 1), comment: false });
      return;
    }
    for (const c of children) visit(c);
  };
  visit(source);
  return out;
}

/** Positions of `export` keywords that are the sole export modifier of a top-level declaration of an allowed kind. */
export function topLevelExportModifiers(sf: ts.SourceFile): Set<number> {
  const set = new Set<number>();
  for (const st of sf.statements) {
    const allowed =
      ts.isFunctionDeclaration(st) ||
      ts.isClassDeclaration(st) ||
      ts.isInterfaceDeclaration(st) ||
      ts.isTypeAliasDeclaration(st) ||
      ts.isEnumDeclaration(st) ||
      (ts.isVariableStatement(st) && (st.declarationList.flags & (ts.NodeFlags.Const | ts.NodeFlags.Let)) !== 0);
    if (!allowed) continue;
    const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) ?? [] : [];
    if (mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) continue;
    const exp = mods.find((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (exp) set.add(exp.getStart(sf));
  }
  return set;
}

export interface LoadedFile {
  file: string;
  text: string;
  sf: ts.SourceFile;
  toks: Tok[];
  exportMods: Set<number>;
}

export function loadText(text: string, file: string): LoadedFile {
  const sf = parseSource(text, file);
  return { file, text, sf, toks: tokenize(text, file, sf), exportMods: topLevelExportModifiers(sf) };
}

export function gitShow(rev: string, file: string, cwd = process.cwd()): string {
  return execFileSync("git", ["show", `${rev}:${file}`], { cwd, encoding: "utf8", maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

export function gitFileExists(rev: string, file: string, cwd = process.cwd()): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", `${rev}:${file}`], { cwd, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** Read `file` at `rev` (git) or from the working tree when rev is empty. */
export function readAt(rev: string | undefined, file: string, cwd = process.cwd()): string {
  if (rev) return gitShow(rev, file, cwd);
  return fs.readFileSync(path.resolve(cwd, file), "utf8");
}

/** Tokens whose start line lies in [from, to]. */
export function tokensInLines(toks: Tok[], from: number, to: number): Tok[] {
  return toks.filter((t) => t.line >= from && t.line <= to);
}

export interface Match {
  /** index of first matched hay token */
  first: number;
  /** index of last matched hay token */
  last: number;
  /** hay indices of skipped export modifiers */
  skipped: number[];
}

/**
 * Every contiguous occurrence of `needle` in `hay`. With `exportMods`, a hay `export`
 * token whose start is in the set may be skipped once when the needle has no `export`
 * at that point (the one allowed modifier, plan §5.8).
 */
export function findAll(hay: Tok[], needle: Tok[], exportMods?: Set<number>): Match[] {
  const res: Match[] = [];
  if (needle.length === 0) return res;
  const first = needle[0].text;
  for (let i = 0; i < hay.length; i++) {
    if (hay[i].text !== first) continue;
    let c = i;
    const skipped: number[] = [];
    let j = 0;
    while (j < needle.length && c < hay.length) {
      if (hay[c].text === needle[j].text && hay[c].kind === needle[j].kind) {
        j++;
        c++;
        continue;
      }
      if (exportMods && hay[c].kind === ts.SyntaxKind.ExportKeyword && exportMods.has(hay[c].start) && needle[j].kind !== ts.SyntaxKind.ExportKeyword && needle[j - 1].kind !== ts.SyntaxKind.ExportKeyword) {
        skipped.push(c);
        c++;
        continue;
      }
      break;
    }
    if (j === needle.length) res.push({ first: i, last: c - 1, skipped });
  }
  return res;
}

function longestAnchor(hay: Tok[], needle: Tok[], fromHead: boolean): { len: number; match?: Match } {
  let lo = 0;
  let hi = needle.length;
  let best: Match | undefined;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const part = fromHead ? needle.slice(0, mid) : needle.slice(needle.length - mid);
    const m = findAll(hay, part);
    if (m.length > 0) {
      lo = mid;
      best = m[0];
    } else hi = mid - 1;
  }
  return { len: lo, match: best };
}

export function trackedSourceFiles(cwd = process.cwd()): string[] {
  const out = execFileSync("git", ["ls-files", "*.ts", "*.tsx", "*.mjs", "*.js"], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.split("\n").filter(Boolean).filter((f) => !f.startsWith("node_modules/") && fs.existsSync(path.resolve(cwd, f)));
}

export function parseRangeSpec(spec: string, defaultRev?: string): { rev?: string; file: string; from: number; to: number } {
  const m = /^(?:(.+?):)?(.+):(\d+)-(\d+)$/.exec(spec);
  if (!m) throw new Error(`bad range spec "${spec}" — expected [<rev>:]<path>:<from>-<to>`);
  const [, rev, file, from, to] = m;
  return { rev: rev ?? defaultRev, file, from: Number(from), to: Number(to) };
}

export interface DeclHit {
  file: string;
  from: number;
  to: number;
  commentsFrom: number;
  kind: string;
}

/** Top-level declarations and declarations directly inside top-level function bodies. */
export function findDeclarations(sf: ts.SourceFile, name: string): DeclHit[] {
  const hits: DeclHit[] = [];
  const lineOf = (p: number) => sf.getLineAndCharacterOfPosition(p).line + 1;
  const declares = (st: ts.Statement): string | undefined => {
    if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isEnumDeclaration(st)) && st.name?.text === name) return ts.SyntaxKind[st.kind];
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const names: string[] = [];
        const collect = (b: ts.BindingName) => {
          if (ts.isIdentifier(b)) names.push(b.text);
          else for (const el of b.elements) if (!ts.isOmittedExpression(el)) collect(el.name);
        };
        collect(d.name);
        if (names.includes(name)) return "VariableStatement";
      }
    }
    return undefined;
  };
  const add = (st: ts.Statement, kind: string) => {
    const start = st.getStart(sf);
    const ranges = ts.getLeadingCommentRanges(sf.text, st.getFullStart()) ?? [];
    const commentsFrom = ranges.length ? lineOf(ranges[0].pos) : lineOf(start);
    hits.push({ file: sf.fileName, from: lineOf(start), to: lineOf(st.end - 1), commentsFrom, kind });
  };
  for (const st of sf.statements) {
    const k = declares(st);
    if (k) add(st, k);
    let body: ts.Block | undefined;
    if (ts.isFunctionDeclaration(st) && st.body) body = st.body;
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const init = d.initializer;
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && init.body && ts.isBlock(init.body)) body = init.body;
      }
    }
    if (body) for (const inner of body.statements) {
      const k2 = declares(inner);
      if (k2) add(inner, `${k2} (in body)`);
    }
  }
  return hits;
}

function main(argv: string[]): number {
  let rev = process.env.REF_SHA || undefined;
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--rev") rev = argv[++i];
    else pos.push(argv[i]);
  }
  if (pos.length === 0) {
    console.error("usage: locate-range.ts [<rev>:]<path>:<from>-<to> [<current-file>…] [--rev <rev>] | sym:<name> <file>…");
    return 64;
  }
  const spec = pos[0];
  const files = pos.slice(1);
  if (spec.startsWith("sym:")) {
    const name = spec.slice(4);
    let n = 0;
    for (const f of files) {
      const sf = parseSource(fs.readFileSync(f, "utf8"), f);
      for (const h of findDeclarations(sf, name)) {
        console.log(`DECL ${f}:${h.from}-${h.to} (comments from ${h.commentsFrom}) ${h.kind}`);
        n++;
      }
    }
    return n === 1 ? 0 : n === 0 ? 1 : 2;
  }
  const r = parseRangeSpec(spec, rev);
  const baseText = readAt(r.rev, r.file);
  const base = tokenize(baseText, r.file);
  const needle = tokensInLines(base, r.from, r.to);
  if (needle.length === 0) {
    console.error(`baseline range ${r.file}:${r.from}-${r.to} holds no tokens`);
    return 1;
  }
  const targets = files.length ? files : trackedSourceFiles();
  let found = 0;
  let bestPartial: { file: string; head: number; tail: number; from?: number; to?: number } | undefined;
  for (const f of targets) {
    const text = fs.readFileSync(f, "utf8");
    if (!files.length && !text.includes(needle[0].text.slice(0, 20))) continue;
    const lf = loadText(text, f);
    const ms = findAll(lf.toks, needle, lf.exportMods);
    for (const m of ms) {
      console.log(`FOUND ${f}:${lf.toks[m.first].line}-${lf.toks[m.last].endLine} (tokens ${needle.length}${m.skipped.length ? `, +${m.skipped.length} export` : ""})`);
      found++;
    }
    if (ms.length === 0 && files.length) {
      const head = longestAnchor(lf.toks, needle, true);
      const tail = longestAnchor(lf.toks, needle, false);
      const score = head.len + tail.len;
      if (!bestPartial || score > bestPartial.head + bestPartial.tail) {
        bestPartial = {
          file: f,
          head: head.len,
          tail: tail.len,
          from: head.match ? lf.toks[head.match.first].line : undefined,
          to: tail.match ? lf.toks[tail.match.last].endLine : undefined,
        };
      }
    }
  }
  if (found === 0 && bestPartial) {
    console.log(`PARTIAL ${bestPartial.file}:${bestPartial.from ?? "?"}-${bestPartial.to ?? "?"} head=${bestPartial.head}/${needle.length} tail=${bestPartial.tail}/${needle.length}`);
  }
  if (found === 0) console.log(`NOT FOUND ${r.file}:${r.from}-${r.to} (tokens ${needle.length})`);
  return found === 1 ? 0 : found === 0 ? 1 : 2;
}

if (/(^|[\\/])locate-range\.ts$/.test(process.argv[1] ?? "")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 70;
  }
}
