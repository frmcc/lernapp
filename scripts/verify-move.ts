// tooling · prove a code move verbatim (plan §5.8): G-MOVE ranges, token-accounting coverage with
// binding resolution, R1 boilerplate, shorthand wiring, statement reorder, literal ranges
/*
 * Usage (repo root = cwd = the candidate working tree):
 *   tsx verify-move.ts <manifest.json> [--coverage] [--wiring] [--reorder | --literal]
 *                      [--base-rev <rev>] [--base-dir <dir>] [--maps <move-map.json>,…]
 *
 * Manifest:
 *   { "baseRev": "<sha>",            // else --base-rev, else $STEP_BASE
 *     "baseDir": "<dir>",            // optional: read baseline files from a directory instead of git
 *     "moves": [ { "baselineFile", "from", "to", "candidateFile" } ],        // baseline line ranges
 *     "boilerplate": [ { "file", "from", "to", "why"? } ],                   // hand-written candidate lines (R1)
 *     "aliases": [ { "file", "name", "expression", "baselineExpression" } ], // non-shorthand wiring (R13)
 *     "handwritten": [ { "file", "statement", "why" } ],                     // hand-written code beyond R1 (plan-required only)
 *     "sourceFiles": { "<baselineFile>": "<candidate path>" },              // when the source file moved too
 *     "maps": [ "<move-map.json>" ],                                         // old → new paths for imports
 *     "reorder": [ "<file>" ] }                                              // --reorder: files to compare
 *
 * Files of the manifest = every candidateFile, the (mapped) source file of every
 * baselineFile, and every file with boilerplate lines.
 * Ranges (always): each move's baseline tokens occur contiguously in candidateFile and in
 *   no other file of the manifest, nor in any code file changed since the base rev outside
 *   the manifest; the only interleaved token allowed is one `export` directly before a
 *   top-level declaration that is not exported at baseline; the line structure inside the
 *   range is unchanged (a token starts a new line exactly when it did — ASI).
 * --coverage: exclusions both sides = import declarations, the leading "use client",
 *   top-level export modifiers, candidate boilerplate lines. (a) move ranges of one
 *   baseline file do not overlap; (b) each file of the manifest = its previous content
 *   (kept tokens for a source file, base-rev tokens for an existing file, nothing for a new
 *   file) plus exactly its assigned ranges in manifest order, with the kept line structure;
 *   (c) follows from (b) for source files; (d) every identifier of a moved range and (e)
 *   every identifier of kept code resolves as at baseline, token by token: a global stays
 *   global (and a binding never becomes a global), an import imports the same name from the
 *   same module (through the move maps; a declaration that moved out of the imported file in
 *   this manifest only from the file that now holds it; a range moved INTO the module it imported
 *   a name from reads that module's own kept top-level declaration of the same name, unaliased),
 *   a declaration is the same declaration token at
 *   its new place, a top-level declaration may be imported from the file that now holds
 *   it, and a component/hook-body binding may arrive name-preserving through a boilerplate
 *   prop/parameter, a shorthand destructuring of a prop/parameter object (R4) or of a hook
 *   call result.
 * Boilerplate (R1, with --coverage or --wiring): every hand-written construct is an
 *   import, a "use client" directive, a type/interface, a `const` call of a project hook
 *   (imported from a repo module or declared at top level; never React's built-ins or an
 *   effect) or shorthand destructuring, a shorthand object literal, `return { … }`, a
 *   project hook call statement, a
 *   component element (self-closing, or with only hand-written children, comments and
 *   whitespace; it must render a new component) or fragment, a `{children}` slot of a new
 *   component, or the
 *   header/closing of a new top-level component or hook (`return (…)` included); anything
 *   else must be listed under `handwritten` with a non-empty `why` (a wrapper element around
 *   moved or kept code by its opening tag).
 * Call sites (with --coverage or --wiring): a new component/hook is a top-level function
 *   whose name is on a boilerplate line. Over the files of the manifest plus the code files
 *   changed since the base rev, a new hook has exactly one call expression, a new component
 *   exactly one JSX element and no call; any other hook declared in a file of the manifest
 *   has at most one call, or no more than the baseline versions of those files had. A hook
 *   result delivers a binding (coverage d/e) only through the single call of its hook.
 *   Placement (needs a passing --coverage): render every
 *   new component in place of its element (its `{children}` slot, at most one, filled with
 *   the element's children); each file of the manifest that has a baseline must then read its
 *   baseline tokens in strictly increasing order, and every new component must be reached —
 *   so a view rendered elsewhere, under another conditional, twice or never fails.
 * --wiring: on boilerplate lines, attributes of component elements are name={name} (a spread
 *   only if present at baseline — on a new component, in its own moved JSX); call arguments are shorthand object literals or
 *   identifiers named like the callee's parameter at that position; every object binding
 *   pattern (variables and parameters, nested) is shorthand without defaults or rests;
 *   object literals returned or assigned are shorthand; import aliases `a as b` and
 *   side-effect imports `import "x"` in files of the manifest exist at baseline (these two
 *   import checks run with --coverage alone too). Every other form must be listed in `aliases`.
 * --reorder: each file's top-level statements equal the baseline's in order, and the
 *   body statements of each top-level function are the baseline's, each exactly once.
 * --literal: ranges compare string/template literal tokens only (prompt splits).
 * Prints `MV PASS` / `MV FAIL` last; exit 0 only on PASS.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import * as ts from "typescript";
import { findAll, gitFileExists, gitShow, LITERAL_KINDS, loadText, type LoadedFile, type Match, type Tok } from "./locate-range";
import { classify, isComponentOrHookName, makeExists, readTsconfigPaths, resolveSpecifier, skipSyntactically, type IdKind } from "./find-free-ids";

export interface MoveEntry {
  baselineFile: string;
  from: number;
  to: number;
  candidateFile: string;
}
export interface LineRange {
  file: string;
  from: number;
  to: number;
  why?: string;
}
export interface Alias {
  file: string;
  name: string;
  expression: string;
  baselineExpression: string;
}
export interface Handwritten {
  file: string;
  statement: string;
  why?: string;
}
export interface Manifest {
  baseRev?: string;
  baseDir?: string;
  moves?: MoveEntry[];
  boilerplate?: LineRange[];
  aliases?: Alias[];
  handwritten?: Handwritten[];
  sourceFiles?: Record<string, string>;
  maps?: string[];
  reorder?: string[];
}
export interface VerifyOptions {
  coverage?: boolean;
  wiring?: boolean;
  reorder?: boolean;
  literal?: boolean;
  baseRev?: string;
  baseDir?: string;
  maps?: string[];
  cwd?: string;
}
export interface VerifyResult {
  ok: boolean;
  lines: string[];
}

const norm = (p: string) => p.split(path.sep).join("/").replace(/^\.\//, "");
const ws = (s: string) => s.replace(/\s+/g, " ").trim();
const CODE_EXT = /\.(?:tsx?|jsx?|mjs|cjs|mts|cts)$/;
const isHookName = (n: string | undefined) => !!n && /^use[A-Z0-9]/.test(n);
const TOP_KINDS = new Set<IdKind>(["module-decl", "type"]);

type Res =
  | { t: "none" }
  | { t: "self" }
  | { t: "global" }
  | { t: "import"; imported: string; module?: string; resolved?: string }
  | { t: "decl"; kind: IdKind; declTok: number; decl: ts.Declaration; line: number };

interface Resolver {
  at(idx: number): Res;
  node(id: ts.Identifier): Res;
  ident(idx: number): ts.Identifier | undefined;
}

/** A JSX element or call expression in a file of the manifest or a changed file, with the top-level function it targets. */
interface Ref {
  file: string;
  lf: LoadedFile;
  line: number;
  jsx?: ts.JsxOpeningLikeElement;
  call?: ts.CallExpression;
  fn: ts.FunctionLikeDeclaration;
}

/** A top-level component or hook whose name is on a boilerplate line (a new component/hook of the step). */
interface NewDecl {
  file: string;
  lf: LoadedFile;
  name: string;
  line: number;
  hook: boolean;
  fn: ts.FunctionLikeDeclaration;
  stmt: ts.Statement;
}

function unwrapParens(e: ts.Expression): ts.Expression {
  let x = e;
  while (ts.isParenthesizedExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isNonNullExpression(x)) x = x.expression;
  return x;
}

function isIntrinsicTag(tag: ts.JsxTagNameExpression): boolean {
  return (ts.isIdentifier(tag) && /^[a-z]/.test(tag.text)) || ts.isJsxNamespacedName(tag);
}

function propName(n: ts.PropertyName | ts.BindingName | undefined): string | undefined {
  if (!n) return undefined;
  if (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n)) return n.text;
  return undefined;
}

/** A binding (parameter or binding element) whose name equals the property it reads at the leaf, without default, rest or array positions. */
function namePreserving(decl: ts.Declaration): boolean {
  if (ts.isParameter(decl)) return !decl.initializer && !decl.dotDotDotToken;
  if (!ts.isBindingElement(decl)) return false;
  if (decl.dotDotDotToken || decl.initializer) return false;
  if (decl.propertyName && propName(decl.propertyName) !== propName(decl.name)) return false;
  let p: ts.Node = decl.parent;
  while (ts.isObjectBindingPattern(p) || ts.isBindingElement(p)) {
    if (ts.isBindingElement(p) && (p.dotDotDotToken || p.initializer)) return false;
    p = p.parent;
  }
  if (ts.isArrayBindingPattern(p)) return false;
  if (ts.isParameter(p)) return !p.initializer && !p.dotDotDotToken;
  return true;
}

/** Token index of the name of the top-level declaration exported as `name` ("default": the default-exported function/class), or -1. */
function topDeclTok(lf: LoadedFile, name: string): number {
  for (const st of lf.sf.statements) {
    let id: ts.Node | undefined;
    if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) {
      const isDefault = (ts.getModifiers(st) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
      if (name === "default" ? isDefault : st.name?.text === name) id = st.name ?? st;
    } else if ((ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isEnumDeclaration(st)) && st.name.text === name) id = st.name;
    else if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name) && d.name.text === name) id = d.name;
    if (id) {
      const at = (id as ts.Node).getStart(lf.sf);
      return lf.toks.findIndex((x) => x.start === at && !x.comment);
    }
  }
  return -1;
}

/** Index of the first token of `lf` starting at or after `pos`. */
function firstTok(lf: LoadedFile, pos: number): number {
  let lo = 0;
  let hi = lf.toks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lf.toks[mid].start < pos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The top-level function `name` (or the default-exported function) of a file. */
function topFunction(sf: ts.SourceFile, name: string): ts.FunctionLikeDeclaration | undefined {
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.body && (st.name?.text === name || (name === "default" && (ts.getModifiers(st) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)))) return st;
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const init = d.initializer ? unwrapParens(d.initializer) : undefined;
        if (ts.isIdentifier(d.name) && d.name.text === name && init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) return init;
      }
    }
  }
  return undefined;
}

function nlBefore(lf: LoadedFile, k: number): boolean {
  return k === 0 || lf.toks[k].line > lf.toks[k - 1].endLine;
}

/** First pair (both previous tokens adjacent in their own files) whose "starts a new line" flag differs. */
function lineBreakDiff(b: LoadedFile, bIdx: number[], c: LoadedFile, cIdx: number[]): string | undefined {
  for (let n = 1; n < bIdx.length && n < cIdx.length; n++) {
    const bk = bIdx[n];
    const ck = cIdx[n];
    if (bk - 1 !== bIdx[n - 1] || ck - 1 !== cIdx[n - 1]) continue;
    const nb = nlBefore(b, bk);
    const nc = nlBefore(c, ck);
    if (nb !== nc) {
      const st = (x: boolean) => (x ? "starts a new line" : "continues the previous line");
      return `"${b.toks[bk].text.slice(0, 40)}" (baseline line ${b.toks[bk].line}) ${st(nb)} at baseline but ${st(nc)} at candidate line ${c.toks[ck].line}`;
    }
  }
  return undefined;
}

export function verifyMove(manifest: Manifest, opts: VerifyOptions = {}): VerifyResult {
  const cwd = opts.cwd ?? process.cwd();
  const lines: string[] = [];
  let ok = true;
  const fail = (msg: string) => {
    ok = false;
    lines.push(`FAIL ${msg}`);
  };
  const info = (msg: string) => lines.push(msg);
  const baseRev = opts.baseRev ?? manifest.baseRev ?? process.env.STEP_BASE;
  const baseDir = opts.baseDir ?? manifest.baseDir;
  if (!baseRev && !baseDir) {
    fail("no baseline: pass --base-rev, set manifest.baseRev, $STEP_BASE, or --base-dir");
    return { ok, lines };
  }
  const readBase = (f: string): string | undefined => {
    if (baseDir) {
      const p = path.resolve(baseDir, f);
      return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : undefined;
    }
    return gitFileExists(baseRev as string, f, cwd) ? gitShow(baseRev as string, f, cwd) : undefined;
  };
  const readCand = (f: string): string | undefined => {
    const p = path.resolve(cwd, f);
    return fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p, "utf8") : undefined;
  };
  const baseCache = new Map<string, LoadedFile | null>();
  const candCache = new Map<string, LoadedFile | null>();
  const base = (f: string): LoadedFile | null => {
    if (!baseCache.has(f)) {
      const t = readBase(f);
      baseCache.set(f, t === undefined ? null : loadText(t, f));
    }
    return baseCache.get(f) ?? null;
  };
  const cand = (f: string): LoadedFile | null => {
    if (!candCache.has(f)) {
      const t = readCand(f);
      candCache.set(f, t === undefined ? null : loadText(t, f));
    }
    return candCache.get(f) ?? null;
  };

  if (opts.reorder) {
    for (const f of manifest.reorder ?? []) verifyReorder(f, base(f), cand(f), fail, info);
    lines.push(ok ? "MV PASS" : "MV FAIL");
    return { ok, lines };
  }

  const moves = (manifest.moves ?? []).map((m) => ({ ...m, baselineFile: norm(m.baselineFile), candidateFile: norm(m.candidateFile) }));
  const boiler = (manifest.boilerplate ?? []).map((b) => ({ ...b, file: norm(b.file) }));
  const aliases = (manifest.aliases ?? []).map((a) => ({ ...a, file: norm(a.file) }));
  const handwritten = (manifest.handwritten ?? []).map((h) => ({ ...h, file: norm(h.file) }));
  const sourceOf = (bf: string) => norm(manifest.sourceFiles?.[bf] ?? bf);
  const baselineFiles = [...new Set(moves.map((m) => m.baselineFile))];
  const candidateFiles = [...new Set([...moves.map((m) => m.candidateFile), ...baselineFiles.map(sourceOf), ...boiler.map((b) => b.file)])];
  const boilerOf = (f: string) => boiler.filter((b) => b.file === f);
  const inBoilerLine = (f: string, line: number) => boiler.some((r) => r.file === f && line >= r.from && line <= r.to);
  const maps = loadMaps();
  const mapPath = (p?: string) => (p ? maps.get(p) ?? p : p);
  const baselineTexts = [...new Set([...baselineFiles, ...candidateFiles])].map((f) => base(f)?.text ?? "");

  /** baseline file → baseline token index → where that token is in the candidate */
  const expected = new Map<string, Map<number, { file: string; idx: number }>>();
  const setExpected = (bKey: string, bIdx: number, file: string, idx: number) => {
    if (!expected.has(bKey)) expected.set(bKey, new Map());
    (expected.get(bKey) as Map<number, { file: string; idx: number }>).set(bIdx, { file, idx });
  };

  const deliverCache = new Map<string, boolean>();
  let changedCache: string[] | undefined;
  let refCache: Ref[] | undefined;
  let newDeclCache: NewDecl[] | undefined;
  let baseCallCache: Map<string, number> | undefined;

  // ── ranges ──
  const matchOf = new Map<number, { match: Match; baseIdx: number[]; candIdx: number[] }>();
  let rangesOk = 0;
  const filt = (toks: Tok[]) => (opts.literal ? toks.filter((t) => LITERAL_KINDS.has(t.kind)) : toks);
  /** candidate file → where each move's range landed there (its first match, indexes into filt(toks)).
   *  A short range (a run of closing brackets such as `</div> ); })}`) can be token-identical to the
   *  range of another move or to a part of it; an occurrence inside another move's landing in that
   *  file is that move's own verbatim tokens, not a copy. Any other occurrence still fails "also occurs in". */
  const landed = new Map<string, { move: number; first: number; last: number }[]>();
  moves.forEach((m, j) => {
    const b = base(m.baselineFile);
    const c = cand(m.candidateFile);
    if (!b || !c) return;
    const needle = filt(b.toks.filter((t) => t.line >= m.from && t.line <= m.to));
    if (needle.length === 0) return;
    const ms = findAll(filt(c.toks), needle, opts.literal ? undefined : c.exportMods);
    if (ms.length === 0) return;
    landed.set(m.candidateFile, [...(landed.get(m.candidateFile) ?? []), { move: j, first: ms[0].first, last: ms[0].last }]);
  });
  /** occurrences of `needle` in the base text of candidate file `f` (the baseline file(s) it is the
   *  source of, else `f` itself at the base) that lie outside every moved range: kept code may repeat a
   *  short range, and that many occurrences stay legitimately; one more is a copy left behind. */
  const keptOccurrences = (f: string, needle: Tok[]): number => {
    const bfs = baselineFiles.filter((bf) => sourceOf(bf) === f);
    let n = 0;
    for (const bf of bfs.length ? bfs : [f]) {
      const bb = base(bf);
      if (!bb) continue;
      const hay = filt(bb.toks);
      const ranges = moves.filter((mv) => mv.baselineFile === bf);
      for (const x of findAll(hay, needle)) {
        const l0 = hay[x.first].line;
        const l1 = hay[x.last].line;
        if (!ranges.some((r) => l0 <= r.to && l1 >= r.from)) n++;
      }
    }
    return n;
  };
  moves.forEach((m, i) => {
    const b = base(m.baselineFile);
    if (!b) return fail(`move #${i}: baseline file ${m.baselineFile} missing at ${baseDir ?? baseRev}`);
    const baseIdx: number[] = [];
    b.toks.forEach((t, k) => {
      if (t.line >= m.from && t.line <= m.to) baseIdx.push(k);
    });
    const needle = filt(baseIdx.map((k) => b.toks[k]));
    if (needle.length === 0) return fail(`move #${i}: ${m.baselineFile}:${m.from}-${m.to} holds no tokens`);
    const c = cand(m.candidateFile);
    if (!c) return fail(`move #${i}: candidate file ${m.candidateFile} missing`);
    const hay = filt(c.toks);
    const ms = findAll(hay, needle, opts.literal ? undefined : c.exportMods);
    if (ms.length === 0) {
      const hint = firstDivergence(hay, needle);
      return fail(`move #${i}: ${m.baselineFile}:${m.from}-${m.to} (${needle.length} tokens) not found in ${m.candidateFile}${hint}`);
    }
    for (const other of candidateFiles) {
      if (other === m.candidateFile) continue;
      const o = cand(other);
      if (!o) continue;
      const own = (landed.get(other) ?? []).filter((s) => s.move !== i);
      const stray = findAll(filt(o.toks), needle, opts.literal ? undefined : o.exportMods).filter((x) => !own.some((s) => s.first <= x.first && x.last <= s.last));
      if (stray.length > 0 && stray.length > keptOccurrences(other, needle)) return fail(`move #${i}: ${m.baselineFile}:${m.from}-${m.to} also occurs in ${other}`);
    }
    if (!opts.literal) {
      const match = ms[0];
      const skipped = new Set(match.skipped);
      const candIdx: number[] = [];
      for (let k = match.first; k <= match.last; k++) if (!skipped.has(k)) candIdx.push(k);
      matchOf.set(i, { match, baseIdx, candIdx });
      baseIdx.forEach((bk, n) => setExpected(m.baselineFile, bk, m.candidateFile, candIdx[n]));
      const asi = lineBreakDiff(b, baseIdx, c, candIdx);
      if (asi) return fail(`move #${i}: ${m.baselineFile}:${m.from}-${m.to} line structure changed in ${m.candidateFile}: ${asi}`);
    }
    rangesOk++;
  });
  if (!opts.literal && baseRev && !baseDir && moves.length) checkOutsideCopies();
  info(`ranges: ${rangesOk}/${moves.length} found verbatim`);

  let coverageOk = false;
  if (opts.coverage && !opts.literal) {
    const before = ok;
    verifyCoverage();
    coverageOk = ok && before;
    if (coverageOk) info("coverage: PASS");
  }
  const exempt = new Map<string, [number, number][]>();
  if ((opts.coverage || opts.wiring) && !opts.literal) {
    const before = ok;
    verifyBoilerplate();
    if (ok && before && boiler.length) info("boilerplate (R1): PASS");
  }
  if ((opts.coverage || opts.wiring) && !opts.literal) {
    const before = ok;
    const n = newDecls();
    verifyCallSites(coverageOk);
    if (ok && before && n.length) info(`call sites: PASS (${n.map((d) => d.name).join(", ")}${coverageOk && n.some((d) => !d.hook) ? "; placement proven" : ""})`);
  }
  if ((opts.coverage || opts.wiring) && !opts.literal) {
    const before = ok;
    verifyWiring(!opts.wiring);
    if (ok && before && opts.wiring) info("wiring: PASS");
  }
  lines.push(ok ? "MV PASS" : "MV FAIL");
  return { ok, lines };

  function loadMaps(): Map<string, string> {
    const out = new Map<string, string>();
    for (const f of [...(manifest.maps ?? []), ...(opts.maps ?? [])]) {
      const j = JSON.parse(fs.readFileSync(path.resolve(cwd, f), "utf8")) as Record<string, string>;
      for (const [k, v] of Object.entries(j)) out.set(norm(k), norm(v));
    }
    return out;
  }

  /** Code files changed (or untracked) since the base rev that are not files of the manifest; [] with --base-dir. */
  function changedOutside(): string[] {
    if (changedCache) return changedCache;
    changedCache = [];
    if (!baseRev || baseDir) return changedCache;
    try {
      const opt = { cwd, encoding: "utf8" as const, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"] };
      const diff = execFileSync("git", ["diff", "--name-only", baseRev, "--"], opt);
      const untracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard"], opt);
      const changed = [...new Set(`${diff}\n${untracked}`.split("\n").filter(Boolean).map(norm))];
      changedCache = changed.filter((f) => CODE_EXT.test(f) && !candidateFiles.includes(f));
    } catch (e) {
      fail(`cannot list the files changed since ${baseRev}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    }
    return changedCache;
  }

  function checkOutsideCopies(): void {
    for (const f of changedOutside()) {
      const o = cand(f);
      if (!o) continue;
      moves.forEach((m, i) => {
        const mm = matchOf.get(i);
        const b = base(m.baselineFile);
        if (!mm || !b) return;
        const needle = mm.baseIdx.map((k) => b.toks[k]);
        if (findAll(o.toks, needle, o.exportMods).length > 0) fail(`move #${i}: ${m.baselineFile}:${m.from}-${m.to} also occurs in ${f} (changed since the base rev, not a file of the manifest)`);
      });
    }
  }

  function excludedSet(lf: LoadedFile, boilerLines: LineRange[]): Set<number> {
    const spans: [number, number][] = [];
    for (const st of lf.sf.statements) {
      if (ts.isImportDeclaration(st) || ts.isImportEqualsDeclaration(st)) spans.push([st.getStart(lf.sf), st.end]);
    }
    const first = lf.sf.statements[0];
    if (first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use client") spans.push([first.getStart(lf.sf), first.end]);
    spans.sort((x, y) => x[0] - y[0]);
    const ex = new Set<number>();
    let s = 0;
    lf.toks.forEach((t, idx) => {
      while (s < spans.length && spans[s][1] <= t.start) s++;
      if (s < spans.length && t.start >= spans[s][0] && t.start < spans[s][1]) ex.add(idx);
      else if (t.kind === ts.SyntaxKind.ExportKeyword && lf.exportMods.has(t.start)) ex.add(idx);
      else if (boilerLines.some((r) => t.line >= r.from && t.line <= r.to)) ex.add(idx);
    });
    return ex;
  }

  function verifyCoverage(): void {
    // (a) overlaps
    for (const bf of baselineFiles) {
      const rs = moves.map((m, i) => ({ ...m, i })).filter((m) => m.baselineFile === bf).sort((x, y) => x.from - y.from);
      for (let k = 1; k < rs.length; k++) if (rs[k].from <= rs[k - 1].to) fail(`coverage (a): ranges #${rs[k - 1].i} ${rs[k - 1].from}-${rs[k - 1].to} and #${rs[k].i} ${rs[k].from}-${rs[k].to} of ${bf} overlap`);
    }
    // remaining baseline token indices per move / kept
    const assigned = new Map<number, number[]>();
    const kept = new Map<string, number[]>();
    for (const bf of baselineFiles) {
      const b = base(bf);
      if (!b) continue;
      const ex = excludedSet(b, []);
      const mine = moves.map((m, i) => ({ m, i })).filter((x) => x.m.baselineFile === bf);
      const k: number[] = [];
      b.toks.forEach((t, idx) => {
        if (ex.has(idx)) return;
        const hit = mine.find((x) => t.line >= x.m.from && t.line <= x.m.to);
        if (hit) {
          if (!assigned.has(hit.i)) assigned.set(hit.i, []);
          (assigned.get(hit.i) as number[]).push(idx);
        } else k.push(idx);
      });
      kept.set(bf, k);
    }
    const keptAlign: { bKey: string; bLf: LoadedFile; bIdx: number[]; cFile: string; cLf: LoadedFile; cIdx: number[] }[] = [];
    // (b)/(c) per file of the manifest
    for (const cf of candidateFiles) {
      const c = cand(cf);
      const sourceFor = baselineFiles.filter((bf) => sourceOf(bf) === cf);
      if (sourceFor.length > 1) {
        fail(`coverage: ${cf} is the source of several baseline files`);
        continue;
      }
      let prevLf: LoadedFile | null;
      let prevKey: string;
      let previous: number[];
      let previousLabel: string;
      if (sourceFor.length === 1) {
        prevKey = sourceFor[0];
        prevLf = base(prevKey);
        previous = kept.get(prevKey) ?? [];
        previousLabel = `kept tokens of ${prevKey}`;
      } else {
        prevKey = cf;
        prevLf = base(cf);
        const exPb = prevLf ? excludedSet(prevLf, []) : new Set<number>();
        previous = prevLf ? prevLf.toks.map((_, idx) => idx).filter((idx) => !exPb.has(idx)) : [];
        previousLabel = prevLf ? `base-rev content of ${cf}` : "nothing (new file)";
      }
      const receives = moves.map((m, i) => ({ m, i })).filter((x) => x.m.candidateFile === cf);
      if (!c) {
        if (previous.length || receives.length) fail(`coverage: ${cf} is missing but should hold ${previous.length} kept tokens and ${receives.length} ranges`);
        continue;
      }
      const ex = excludedSet(c, boilerOf(cf));
      let remaining = c.toks.map((_, idx) => idx).filter((idx) => !ex.has(idx));
      // remove the assigned ranges in manifest order
      let cursor = 0;
      let removedOk = true;
      for (const r of receives) {
        const rb = base(r.m.baselineFile);
        const seq = (assigned.get(r.i) ?? []).map((k) => (rb as LoadedFile).toks[k]);
        if (seq.length === 0) continue;
        const at = indexOfSeq(c, remaining, seq, cursor);
        if (at < 0) {
          const any = indexOfSeq(c, remaining, seq, 0);
          fail(`coverage (b): move #${r.i} (${r.m.baselineFile}:${r.m.from}-${r.m.to}) not found ${any >= 0 ? "in manifest order" : "among the non-boilerplate tokens"} of ${cf}`);
          removedOk = false;
          break;
        }
        remaining = [...remaining.slice(0, at), ...remaining.slice(at + seq.length)];
        cursor = at;
      }
      if (!removedOk) continue;
      const label = sourceFor.length === 1 ? "(c)" : "(b)";
      const d = firstDiff(
        remaining.map((k) => c.toks[k]),
        prevLf ? previous.map((k) => (prevLf as LoadedFile).toks[k]) : [],
      );
      if (d) {
        fail(`coverage ${label}: ${cf} minus boilerplate and assigned ranges ≠ ${previousLabel}: ${d}`);
        continue;
      }
      if (prevLf && previous.length) {
        previous.forEach((bk, n) => setExpected(prevKey, bk, cf, remaining[n]));
        keptAlign.push({ bKey: prevKey, bLf: prevLf, bIdx: previous, cFile: cf, cLf: c, cIdx: remaining });
        const asi = lineBreakDiff(prevLf, previous, c, remaining);
        if (asi) fail(`coverage ${label}: ${cf} kept code changed its line structure: ${asi}`);
      }
    }
    // (d) identifiers of moved ranges
    moves.forEach((m, i) => {
      const mm = matchOf.get(i);
      const b = base(m.baselineFile);
      const c = cand(m.candidateFile);
      if (!mm || !b || !c) return;
      const seen = new Set<string>();
      mm.baseIdx.forEach((bk, n) => {
        const problem = compareBinding(m.baselineFile, b, bk, m.candidateFile, c, mm.candIdx[n]);
        const key = `${b.toks[bk].text}\u0001${problem}`;
        if (problem && !seen.has(key)) {
          seen.add(key);
          fail(`coverage (d): move #${i}: "${b.toks[bk].text}" ${problem}`);
        }
      });
    });
    // (e) identifiers of kept code
    for (const a of keptAlign) {
      const seen = new Set<string>();
      a.bIdx.forEach((bk, n) => {
        const problem = compareBinding(a.bKey, a.bLf, bk, a.cFile, a.cLf, a.cIdx[n]);
        const key = `${a.bLf.toks[bk].text}\u0001${problem}`;
        if (problem && !seen.has(key)) {
          seen.add(key);
          fail(`coverage (e): ${a.cFile}: kept "${a.bLf.toks[bk].text}" (candidate line ${a.cLf.toks[a.cIdx[n]].line}) ${problem}`);
        }
      });
    }
  }

  function compareBinding(bKey: string, bLf: LoadedFile, bk: number, cFile: string, cLf: LoadedFile, ck: number): string | undefined {
    const bt = bLf.toks[bk];
    if (bt.kind !== ts.SyntaxKind.Identifier) return undefined;
    const bRes = resolverOf(bLf, "base").at(bk);
    const cRes = resolverOf(cLf, "cand").at(ck);
    if (bRes.t === cRes.t && (bRes.t === "none" || bRes.t === "self" || bRes.t === "global")) return undefined;
    if (bRes.t === "import" && cRes.t === "import") {
      if (bRes.imported === cRes.imported) {
        if (bRes.module && !bRes.module.startsWith(".") && bRes.module === cRes.module) return undefined;
        if (bRes.resolved && mapPath(bRes.resolved) === cRes.resolved) return undefined;
        // the declaration moved in this manifest out of the imported file: imported from exactly the file it moved to
        if (bRes.resolved && cRes.resolved && baselineFiles.includes(bRes.resolved)) {
          const from = base(bRes.resolved);
          const declTok = from ? topDeclTok(from, bRes.imported) : -1;
          if (declTok >= 0 && expected.get(bRes.resolved)?.get(declTok)?.file === cRes.resolved) return undefined;
        }
      }
    } else if (bRes.t === "import" && cRes.t === "decl") {
      // the range moved INTO the module it imported this name from (plan §4.2 D1: STEP_NODE_MOTION appended to
      // motion.ts reads springTactile): the binding is now that module's own top-level declaration — same name, no
      // alias, and exactly the declaration token the module's previous content held (kept code, never a new one)
      if (bRes.resolved && mapPath(bRes.resolved) === cFile && bRes.imported === bt.text && TOP_KINDS.has(cRes.kind)) {
        const prevKey = baselineFiles.find((bf) => sourceOf(bf) === cFile) ?? cFile;
        const prev = base(prevKey);
        const declTok = prev ? topDeclTok(prev, bRes.imported) : -1;
        const exp = declTok >= 0 ? expected.get(prevKey)?.get(declTok) : undefined;
        if (exp && exp.file === cFile && exp.idx === cRes.declTok) return undefined;
      }
    } else if (bRes.t === "decl") {
      const exp = expected.get(bKey)?.get(bRes.declTok);
      if (cRes.t === "decl" && exp && exp.file === cFile && exp.idx === cRes.declTok) return undefined;
      if (cRes.t === "import" && TOP_KINDS.has(bRes.kind) && cRes.imported === bt.text && exp && cRes.resolved === exp.file) return undefined;
      // a body binding arrives through a prop / parameter / destructuring only where its declaration no longer is
      // otherwise it must be traceable, through hand-written wiring only, to that declaration
      if (cRes.t === "decl" && !(exp && exp.file === cFile)) {
        const idn = resolverOf(cLf, "cand").ident(ck);
        if (idn && delivers(cFile, cLf, idn, [], { bKey, declTok: bRes.declTok, name: bt.text, bKind: bRes.kind })) return undefined;
      }
    }
    return `resolves to ${describeRes(cFile, cRes)} in ${cFile}, baseline ${describeRes(bKey, bRes)}${bRes.t === "decl" && cRes.t === "global" ? " — a binding became a global" : bRes.t === "decl" && cRes.t === "decl" ? " — not traceable through shorthand wiring to that declaration" : ""}`;
  }

  function describeRes(file: string, r: Res): string {
    switch (r.t) {
      case "none":
        return "no binding (property or tag name)";
      case "self":
        return "a declaration site";
      case "global":
        return "a global (declared nowhere in the file)";
      case "import":
        return `import ${r.imported} from ${r.resolved ?? r.module}`;
      default:
        return `${r.kind}@${file}:${r.line}`;
    }
  }

  /** How a candidate declaration legitimately stands in for a baseline component/hook-body binding, or undefined. */
  interface Want {
    bKey: string;
    declTok: number;
    name: string;
    bKind: IdKind;
  }

  /**
   * Does identifier `id` of candidate file `file`, read through the property path `props`, deliver exactly the baseline
   * declaration `want`? True when it resolves to that declaration's token at its new place, to an import of it from the
   * file that now holds it (top-level declarations), or — through hand-written (boilerplate) bindings only — to a
   * name-preserving parameter/prop whose every call site in the files of the manifest passes a value that delivers it, to a
   * name-preserving destructuring of such a value, of a hook call whose every own `return { … }` delivers it, or of a
   * shorthand object literal. Globals and anything else never deliver.
   */
  function delivers(file: string, lf: LoadedFile, id: ts.Identifier, props: string[], want: Want, depth = 0): boolean {
    if (depth > 16) return false;
    const key = `${file}\u0001${id.getStart(lf.sf)}\u0001${props.join(".")}\u0001${want.bKey}\u0001${want.declTok}`;
    const hit = deliverCache.get(key);
    if (hit !== undefined) return hit;
    deliverCache.set(key, false);
    const v = deliversUncached(file, lf, id, props, want, depth);
    deliverCache.set(key, v);
    return v;
  }

  function deliversUncached(file: string, lf: LoadedFile, id: ts.Identifier, props: string[], want: Want, depth: number): boolean {
    const res = resolverOf(lf, "cand").node(id);
    const exp = expected.get(want.bKey)?.get(want.declTok);
    if (res.t === "import") return props.length === 0 && TOP_KINDS.has(want.bKind) && res.imported === want.name && !!exp && res.resolved === exp.file;
    if (res.t !== "decl") return false;
    if (props.length === 0 && exp && exp.file === file && exp.idx === res.declTok) return true;
    if (!inBoilerLine(file, res.line)) return false;
    const d = res.decl;
    if (ts.isParameter(d) || ts.isBindingElement(d)) {
      if (!namePreserving(d)) return false;
      const path: string[] = [];
      let n: ts.Node = d;
      while (ts.isBindingElement(n)) {
        const pn = propName(n.propertyName ?? n.name);
        if (pn === undefined || !ts.isObjectBindingPattern(n.parent)) return false;
        path.unshift(pn);
        n = n.parent.parent;
      }
      const full = [...path, ...props];
      if (ts.isParameter(n)) return paramDelivers(file, n, full, want, depth);
      if (ts.isVariableDeclaration(n) && n.initializer) return exprDelivers(file, lf, unwrapParens(n.initializer), full, want, depth);
      return false;
    }
    if (ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) && d.initializer && props.length > 0) return exprDelivers(file, lf, unwrapParens(d.initializer), props, want, depth);
    return false;
  }

  function propertyValue(obj: ts.ObjectLiteralExpression, name: string): ts.Identifier | undefined {
    for (const p of obj.properties) {
      if (ts.isShorthandPropertyAssignment(p) && !p.objectAssignmentInitializer && p.name.text === name) return p.name;
      if (ts.isPropertyAssignment(p) && propName(p.name) === name && ts.isIdentifier(p.initializer)) return p.initializer;
    }
    return undefined;
  }

  function exprDelivers(file: string, lf: LoadedFile, e: ts.Expression, props: string[], want: Want, depth: number): boolean {
    if (props.length === 0) return false;
    if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && isHookName(e.expression.text)) return hookReturnsDeliver(file, lf, e.expression, props, want, depth);
    if (ts.isIdentifier(e)) return delivers(file, lf, e, props, want, depth + 1);
    if (ts.isObjectLiteralExpression(e)) {
      const v = propertyValue(e, props[0]);
      return !!v && delivers(file, lf, v, props.slice(1), want, depth + 1);
    }
    return false;
  }

  function hookReturnsDeliver(file: string, lf: LoadedFile, callee: ts.Identifier, props: string[], want: Want, depth: number): boolean {
    const r = resolverOf(lf, "cand").node(callee);
    let hookFile: string;
    let fnName: string;
    if (r.t === "import" && r.resolved) {
      hookFile = r.resolved;
      fnName = r.imported;
    } else if (r.t === "decl") {
      hookFile = file;
      fnName = callee.text;
    } else return false;
    const hookLf = cand(hookFile);
    const fn = hookLf ? topFunction(hookLf.sf, fnName) : undefined;
    if (!hookLf || !fn?.body) return false;
    // a hook result delivers only through the single call of that hook (a second call is a second state instance)
    if (refsTo(fn).filter((x) => x.call).length !== 1) return false;
    const returns: ts.Expression[] = [];
    if (!ts.isBlock(fn.body)) returns.push(fn.body);
    else {
      const visit = (n: ts.Node): void => {
        if (ts.isFunctionLike(n) || ts.isClassLike(n)) return;
        if (ts.isReturnStatement(n) && n.expression) returns.push(n.expression);
        ts.forEachChild(n, visit);
      };
      ts.forEachChild(fn.body, visit);
    }
    if (!returns.length) return false;
    return returns.every((e) => {
      const o = unwrapParens(e);
      if (!ts.isObjectLiteralExpression(o)) return false;
      const v = propertyValue(o, props[0]);
      return !!v && delivers(hookFile, hookLf, v, props.slice(1), want, depth + 1);
    });
  }

  /** Every call site (JSX element or call) in the files of the manifest of the top-level function owning `param` passes a value delivering `want`. */
  function paramDelivers(file: string, param: ts.ParameterDeclaration, props: string[], want: Want, depth: number): boolean {
    const fn = param.parent;
    const k = fn.parameters.indexOf(param);
    const sites = refIndex().filter((r) => r.fn === fn); // top-level functions only: refIndex resolves to those
    if (!sites.length) return false;
    return sites.every((site) => {
      if (site.jsx) {
        if (k !== 0 || props.length === 0) return false;
        const attr = site.jsx.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText(site.lf.sf) === props[0]);
        const v = attr?.initializer && ts.isJsxExpression(attr.initializer) && attr.initializer.expression && ts.isIdentifier(attr.initializer.expression) ? attr.initializer.expression : undefined;
        return !!v && delivers(site.file, site.lf, v, props.slice(1), want, depth + 1);
      }
      const arg = site.call?.arguments[k];
      if (!arg) return false;
      if (ts.isIdentifier(arg)) return delivers(site.file, site.lf, arg, props, want, depth + 1);
      if (ts.isObjectLiteralExpression(arg) && props.length > 0) {
        const v = propertyValue(arg, props[0]);
        return !!v && delivers(site.file, site.lf, v, props.slice(1), want, depth + 1);
      }
      return false;
    });
  }

  /**
   * Every JSX element and call expression, in the files of the manifest and the code files changed since the base rev,
   * whose tag/callee resolves (import through the resolved path, or a top-level declaration of the same file) to a
   * top-level function of a code file.
   */
  function refIndex(): Ref[] {
    if (refCache) return refCache;
    const out: Ref[] = [];
    const fnCache = new Map<string, Map<string, ts.FunctionLikeDeclaration | null>>();
    const fnOf = (file: string, name: string): ts.FunctionLikeDeclaration | undefined => {
      if (!fnCache.has(file)) fnCache.set(file, new Map());
      const byName = fnCache.get(file) as Map<string, ts.FunctionLikeDeclaration | null>;
      if (!byName.has(name)) {
        const lf = CODE_EXT.test(file) ? cand(file) : null;
        byName.set(name, (lf && topFunction(lf.sf, name)) ?? null);
      }
      return byName.get(name) ?? undefined;
    };
    for (const cf of [...candidateFiles, ...changedOutside()]) {
      const clf = cand(cf);
      if (!clf) continue;
      const target = (e: ts.Node): ts.FunctionLikeDeclaration | undefined => {
        if (!ts.isIdentifier(e)) return undefined;
        const r = resolverOf(clf, "cand").node(e);
        if (r.t === "import") return r.resolved ? fnOf(r.resolved, r.imported) : undefined;
        return r.t === "decl" && r.kind === "module-decl" ? fnOf(cf, e.text) : undefined;
      };
      const lineOf = (n: ts.Node) => clf.sf.getLineAndCharacterOfPosition(n.getStart(clf.sf)).line + 1;
      const visit = (n: ts.Node): void => {
        if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
          const fn = target(n.tagName);
          if (fn) out.push({ file: cf, lf: clf, line: lineOf(n), jsx: n, fn });
        }
        if (ts.isCallExpression(n)) {
          const fn = target(n.expression);
          if (fn) out.push({ file: cf, lf: clf, line: lineOf(n), call: n, fn });
        }
        ts.forEachChild(n, visit);
      };
      visit(clf.sf);
    }
    refCache = out;
    return out;
  }

  function refsTo(fn: ts.FunctionLikeDeclaration): Ref[] {
    return refIndex().filter((r) => r.fn === fn);
  }

  /** Top-level components and hooks whose name token is on a boilerplate line of a file of the manifest. */
  function newDecls(): NewDecl[] {
    if (newDeclCache) return newDeclCache;
    const out: NewDecl[] = [];
    for (const f of candidateFiles) {
      const lf = boilerOf(f).length ? cand(f) : null;
      if (!lf) continue;
      for (const st of lf.sf.statements) {
        const names: ts.Identifier[] = [];
        if (ts.isFunctionDeclaration(st) && st.body && st.name) names.push(st.name);
        if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) names.push(d.name);
        for (const id of names) {
          const line = lf.sf.getLineAndCharacterOfPosition(id.getStart(lf.sf)).line + 1;
          const fn = isComponentOrHookName(id.text) && inBoilerLine(f, line) ? topFunction(lf.sf, id.text) : undefined;
          if (fn && (fn === st || fn.parent?.parent?.parent === st)) out.push({ file: f, lf, name: id.text, line, hook: isHookName(id.text), fn, stmt: st });
        }
      }
    }
    newDeclCache = out;
    return out;
  }

  /** Baseline text of the move ranges that landed inside a new component. */
  function movedTextsOf(d: NewDecl): string[] {
    const a = d.stmt.getStart(d.lf.sf);
    return moves.flatMap((m, i) => {
      const mm = matchOf.get(i);
      const at = mm && m.candidateFile === d.file ? d.lf.toks[mm.candIdx[0]]?.start : undefined;
      const b = base(m.baselineFile);
      return at !== undefined && at >= a && at < d.stmt.end && b ? [b.text.split("\n").slice(m.from - 1, m.to).join("\n")] : [];
    });
  }

  /** `{children}` on a boilerplate line whose identifier is a binding declared on a boilerplate line (the slot of a new component). */
  function isChildrenSlot(lf: LoadedFile, file: string, n: ts.Node): n is ts.JsxExpression {
    if (!ts.isJsxExpression(n) || n.dotDotDotToken || !n.expression || !ts.isIdentifier(n.expression) || n.expression.text !== "children") return false;
    if (!inBoilerLine(file, lf.sf.getLineAndCharacterOfPosition(n.getStart(lf.sf)).line + 1)) return false;
    const r = resolverOf(lf, "cand").node(n.expression);
    return r.t === "decl" && inBoilerLine(file, r.line);
  }

  /**
   * Call sites: a new hook has exactly one call expression, a new component exactly one JSX element (and no call), in
   * the files of the manifest and the changed files. With coverage alignment available, placement: rendering every new
   * component in place of its element (its `{children}` slot filled with the element's children) must turn each file
   * that has a baseline into a strictly increasing run of its baseline tokens, and must reach every new component.
   */
  function verifyCallSites(placement: boolean): void {
    const decls = newDecls();
    const list = (rs: Ref[]) => (rs.length ? rs.map((r) => `${r.file}:${r.line}`).join(", ") : "none");
    for (const d of decls) {
      const rs = refsTo(d.fn);
      const calls = rs.filter((r) => r.call);
      const els = rs.filter((r) => r.jsx);
      if (d.hook && (calls.length !== 1 || els.length)) fail(`call sites: new hook ${d.name} (${d.file}:${d.line}) has ${calls.length} call expression(s) (${list(calls)})${els.length ? ` and ${els.length} JSX element(s) (${list(els)})` : ""} in the files of the manifest and the changed files — a new hook is called exactly once`);
      if (!d.hook && (els.length !== 1 || calls.length)) fail(`call sites: new component ${d.name} (${d.file}:${d.line}) is rendered by ${els.length} JSX element(s) (${list(els)})${calls.length ? ` and called ${calls.length}× as a function (${list(calls)})` : ""} in the files of the manifest and the changed files — a new component is rendered by exactly one element, where its moved JSX was`);
    }
    // any other hook declared in a file of the manifest: more than one call only as far as the baseline had them
    const fresh = new Set<ts.Node>(decls.map((d) => d.fn));
    for (const f of candidateFiles) {
      const lf = cand(f);
      if (!lf) continue;
      for (const st of lf.sf.statements) {
        const names: ts.Identifier[] = [];
        if (ts.isFunctionDeclaration(st) && st.body && st.name) names.push(st.name);
        if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) names.push(d.name);
        for (const id of names) {
          const fn = isHookName(id.text) ? topFunction(lf.sf, id.text) : undefined;
          if (!fn || fresh.has(fn)) continue;
          const calls = refsTo(fn).filter((r) => r.call);
          const before = calls.length > 1 ? baselineCalls(id.text) : 0;
          if (calls.length > 1 && calls.length > before) fail(`call sites: hook ${id.text} (${f}) has ${calls.length} call expressions (${list(calls)}) in the files of the manifest and the changed files, the baseline ${before} — a second call is a second state/effect instance`);
        }
      }
    }
    if (placement && ok) verifyPlacement(decls);
  }

  /** Call expressions of an identifier named `name` in the baseline versions of the files of the manifest and the changed files. */
  function baselineCalls(name: string): number {
    if (!baseCallCache) {
      const counts = new Map<string, number>();
      for (const f of new Set([...baselineFiles, ...candidateFiles, ...changedOutside()])) {
        const b = base(f);
        if (!b) continue;
        const visit = (n: ts.Node): void => {
          if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) counts.set(n.expression.text, (counts.get(n.expression.text) ?? 0) + 1);
          ts.forEachChild(n, visit);
        };
        visit(b.sf);
      }
      baseCallCache = counts;
    }
    return baseCallCache.get(name) ?? 0;
  }

  function verifyPlacement(decls: NewDecl[]): void {
    const views = decls.filter((d) => !d.hook);
    if (!views.length) return;
    interface Item {
      bKey: string;
      bIdx: number;
      file: string;
      idx: number;
      via: string;
    }
    interface Slot {
      end: number;
      view?: NewDecl;
      kids?: [number, number];
      children?: true;
    }
    const inv = new Map<string, Map<number, { bKey: string; bIdx: number }>>();
    for (const [bKey, m] of expected) {
      for (const [bIdx, c] of m) {
        if (!inv.has(c.file)) inv.set(c.file, new Map());
        (inv.get(c.file) as Map<number, { bKey: string; bIdx: number }>).set(c.idx, { bKey, bIdx });
      }
    }
    const slots = new Map<string, Map<number, Slot>>();
    const addSlot = (file: string, at: number, s: Slot) => {
      if (!slots.has(file)) slots.set(file, new Map());
      (slots.get(file) as Map<number, Slot>).set(at, s);
    };
    const viewOf = new Map<ts.Node, NewDecl>(views.map((v) => [v.fn, v]));
    for (const r of refIndex()) {
      const v = r.jsx ? viewOf.get(r.fn) : undefined;
      if (!v || !r.jsx) continue;
      const sf = r.lf.sf;
      if (ts.isJsxSelfClosingElement(r.jsx)) addSlot(r.file, firstTok(r.lf, r.jsx.getStart(sf)), { end: firstTok(r.lf, r.jsx.end), view: v });
      else {
        const el = r.jsx.parent;
        addSlot(r.file, firstTok(r.lf, el.getStart(sf)), { end: firstTok(r.lf, el.end), view: v, kids: [firstTok(r.lf, el.openingElement.end), firstTok(r.lf, el.closingElement.getStart(sf))] });
      }
    }
    const childSlots = new Map<NewDecl, number>();
    for (const v of views) {
      const visit = (n: ts.Node): void => {
        if (isChildrenSlot(v.lf, v.file, n)) {
          addSlot(v.file, firstTok(v.lf, n.getStart(v.lf.sf)), { end: firstTok(v.lf, n.end), children: true });
          childSlots.set(v, (childSlots.get(v) ?? 0) + 1);
          return;
        }
        ts.forEachChild(n, visit);
      };
      visit(v.stmt);
      if ((childSlots.get(v) ?? 0) > 1) fail(`placement: ${v.name} (${v.file}:${v.line}) renders {children} ${childSlots.get(v)} times`);
    }
    const visited = new Map<NewDecl, string>();
    const spanOf = (d: NewDecl): [number, number] => [firstTok(d.lf, d.stmt.getStart(d.lf.sf)), firstTok(d.lf, d.stmt.end)];
    const expand = (file: string, lf: LoadedFile, a: number, z: number, kids: Item[] | undefined, skip: Map<number, number>, out: Item[], via: string, stack: NewDecl[]): void => {
      const fileSlots = slots.get(file);
      const fileInv = inv.get(file);
      for (let k = a; k < z; k++) {
        const sk = skip.get(k);
        if (sk !== undefined) {
          k = sk - 1;
          continue;
        }
        const s = fileSlots?.get(k);
        if (s?.view) {
          const v = s.view;
          const where = `${file}:${lf.toks[k].line}`;
          if (stack.includes(v) || visited.has(v)) fail(`placement: <${v.name}> at ${where} ${stack.includes(v) ? "renders itself" : `is rendered again (first at ${visited.get(v)})`}`);
          else {
            visited.set(v, where);
            const inner: Item[] = [];
            if (s.kids) expand(file, lf, s.kids[0], s.kids[1], kids, new Map(), inner, via, stack);
            if (inner.length && !childSlots.get(v)) fail(`placement: <${v.name}> at ${where} has children but ${v.name} renders no {children}`);
            const [va, vz] = spanOf(v);
            expand(v.file, v.lf, va, vz, inner, new Map(), out, `${via} › <${v.name}> at ${where}`, [...stack, v]);
          }
          k = s.end - 1;
          continue;
        }
        if (s?.children) {
          out.push(...(kids ?? []));
          k = s.end - 1;
          continue;
        }
        const m = fileInv?.get(k);
        if (m) out.push({ ...m, file, idx: k, via });
      }
    };
    const declSpans = new Map<string, Map<number, number>>();
    for (const d of decls) {
      if (!declSpans.has(d.file)) declSpans.set(d.file, new Map());
      const [a, z] = spanOf(d);
      (declSpans.get(d.file) as Map<number, number>).set(a, z);
    }
    const describe = (it: Item) => {
      const bt = base(it.bKey)?.toks[it.bIdx];
      const via = it.via.includes(" › ") ? `, rendered via ${it.via.slice(it.via.indexOf(" › ") + 3)}` : "";
      return `baseline line ${bt?.line} "${(bt?.text ?? "").slice(0, 40)}" (candidate ${it.file}:${cand(it.file)?.toks[it.idx].line}${via})`;
    };
    for (const cf of candidateFiles) {
      const key = baselineFiles.find((bf) => sourceOf(bf) === cf) ?? (base(cf) ? cf : undefined);
      const lf = cand(cf);
      if (!key || !lf) continue;
      const out: Item[] = [];
      expand(cf, lf, 0, lf.toks.length, undefined, declSpans.get(cf) ?? new Map(), out, cf, []);
      let prev: Item | undefined;
      for (const it of out) {
        if (it.bKey !== key) {
          if (it.via === cf) continue; // code this file received at its own level (coverage proves it)
          fail(`placement: ${cf} renders code of ${it.bKey} through a new component: ${describe(it)}`);
          break;
        }
        if (prev && it.bIdx <= prev.bIdx) {
          fail(`placement: ${cf}: rendering each new component at its element does not reproduce the order of ${key}: ${describe(it)} comes after ${describe(prev)}`);
          break;
        }
        prev = it;
      }
    }
    for (const v of views) if (!visited.has(v)) fail(`placement: new component ${v.name} (${v.file}:${v.line}) is rendered neither from a file that has a baseline nor from another new component`);
  }

  function resolverOf(lf: LoadedFile, side: "base" | "cand"): Resolver {
    const hit = resolverCache.get(lf);
    if (hit) return hit;
    const abs = path.resolve(cwd, lf.file);
    const options: ts.CompilerOptions = { noResolve: true, noLib: true, allowJs: true, jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.Latest, types: [] };
    const host = ts.createCompilerHost(options, true);
    const same = (n: string) => path.resolve(cwd, n) === abs;
    host.getSourceFile = (n) => (same(n) ? lf.sf : undefined);
    host.fileExists = (n) => same(n);
    host.readFile = (n) => (same(n) ? lf.text : undefined);
    host.getCurrentDirectory = () => cwd;
    host.writeFile = () => undefined;
    const checker = ts.createProgram({ rootNames: [lf.file], options, host }).getTypeChecker();
    const tokAt = new Map<number, number>();
    lf.toks.forEach((t, k) => {
      if (!t.comment) tokAt.set(t.start, k);
    });
    const idNode = new Map<number, ts.Identifier>();
    const walk = (n: ts.Node): void => {
      if (ts.isIdentifier(n)) idNode.set(n.getStart(lf.sf), n);
      ts.forEachChild(n, walk);
    };
    walk(lf.sf);
    const exists = side === "base" ? makeExists(baseDir ? undefined : baseRev, baseDir ? path.resolve(cwd, baseDir) : cwd) : makeExists(undefined, cwd);
    const tsPaths = readTsconfigPaths(cwd);
    // no tsconfig paths (bare fixtures): the Next.js `@/*` → `./src/*` convention of the repo; `@/` is never an npm scope
    const paths = Object.keys(tsPaths).length ? tsPaths : { "@/*": ["./src/*"] };
    const lineOf = (n: ts.Node) => lf.sf.getLineAndCharacterOfPosition(n.getStart(lf.sf)).line + 1;
    const resolveNode = (node: ts.Identifier): Res => {
      if (skipSyntactically(node)) return { t: "none" };
      let sym: ts.Symbol | undefined;
      if (ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node) sym = checker.getShorthandAssignmentValueSymbol(node.parent);
      else sym = checker.getSymbolAtLocation(node);
      if (sym?.declarations?.some((d) => ts.getNameOfDeclaration(d) === node)) return { t: "self" };
      const decl = sym?.declarations?.find((d) => d.getSourceFile() === lf.sf);
      if (!sym || !decl) return { t: "global" };
      const c = classify(decl);
      if (c.kind === "module-import") return { t: "import", imported: c.imported ?? "default", module: c.module, resolved: c.module ? resolveSpecifier(c.module, lf.file, exists, paths) : undefined };
      const nameNode: ts.Node = ts.getNameOfDeclaration(decl) ?? decl;
      return { t: "decl", kind: c.kind, declTok: tokAt.get(nameNode.getStart(lf.sf)) ?? -1, decl, line: lineOf(nameNode) };
    };
    const cache = new Map<number, Res>();
    const r: Resolver = {
      at(k: number): Res {
        const got = cache.get(k);
        if (got) return got;
        const node = idNode.get(lf.toks[k].start);
        const res: Res = node ? resolveNode(node) : { t: "none" };
        cache.set(k, res);
        return res;
      },
      node: resolveNode,
      ident: (k: number) => idNode.get(lf.toks[k].start),
    };
    resolverCache.set(lf, r);
    return r;
  }

  function addExempt(f: string, n: ts.Node, sf: ts.SourceFile): void {
    if (!exempt.has(f)) exempt.set(f, []);
    (exempt.get(f) as [number, number][]).push([n.getStart(sf), n.end]);
  }

  function verifyBoilerplate(): void {
    const usedHw = new Set<Handwritten>();
    for (const f of candidateFiles) {
      const ranges = boilerOf(f);
      if (!ranges.length) continue;
      const c = cand(f);
      if (!c) continue;
      const sf = c.sf;
      const n = c.toks.length;
      const isB = c.toks.map((t) => !t.comment && ranges.some((r) => t.line >= r.from && t.line <= r.to));
      const preB = new Array<number>(n + 1).fill(0);
      const preN = new Array<number>(n + 1).fill(0);
      c.toks.forEach((t, k) => {
        preB[k + 1] = preB[k] + (isB[k] ? 1 : 0);
        preN[k + 1] = preN[k] + (!t.comment && !isB[k] ? 1 : 0);
      });
      const bIdx = isB.flatMap((x, k) => (x ? [k] : []));
      const firstAt = (pos: number): number => {
        let lo = 0;
        let hi = n;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (c.toks[mid].start < pos) lo = mid + 1;
          else hi = mid;
        }
        return lo;
      };
      const span = (node: ts.Node): [number, number] => [firstAt(node.getStart(sf)), firstAt(node.end)];
      const lineOf = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      const kindOf = (node: ts.Node) => ts.SyntaxKind[node.kind];
      const bad = (node: ts.Node, why: string) => fail(`boilerplate (R1): ${f}:${lineOf(node)} ${why}: "${ws(node.getText(sf)).slice(0, 100)}"`);
      const topComponentOrHook = (fn: ts.Node): boolean => {
        if (ts.isFunctionDeclaration(fn)) return ts.isSourceFile(fn.parent) && isComponentOrHookName(fn.name?.text);
        if ((ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) && ts.isVariableDeclaration(fn.parent) && fn.parent.initializer === fn) return topVarOfComponentOrHook(fn.parent);
        return false;
      };
      const topVarOfComponentOrHook = (d: ts.VariableDeclaration): boolean => {
        const init = d.initializer ? unwrapParens(d.initializer) : undefined;
        const list = d.parent;
        if (!ts.isVariableDeclarationList(list)) return false;
        const st = list.parent;
        return ts.isIdentifier(d.name) && isComponentOrHookName(d.name.text) && !!init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && ts.isVariableStatement(st) && ts.isSourceFile(st.parent) && list.declarations.length === 1;
      };
      const framingAllowed = (node: ts.Node): boolean => {
        if (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return topComponentOrHook(node);
        if (ts.isVariableStatement(node)) return ts.isSourceFile(node.parent) && node.declarationList.declarations.length === 1 && topVarOfComponentOrHook(node.declarationList.declarations[0]);
        if (ts.isVariableDeclarationList(node)) return node.declarations.length === 1 && topVarOfComponentOrHook(node.declarations[0]);
        if (ts.isVariableDeclaration(node)) return topVarOfComponentOrHook(node);
        if (ts.isBlock(node)) return topComponentOrHook(node.parent);
        if (ts.isReturnStatement(node)) {
          const e = node.expression;
          return !!e && (ts.isParenthesizedExpression(e) || ts.isJsxElement(e) || ts.isJsxFragment(e) || ts.isJsxSelfClosingElement(e)) && ts.isBlock(node.parent) && topComponentOrHook(node.parent.parent) && !isHookName(fnName(node.parent.parent));
        }
        if (ts.isParenthesizedExpression(node)) return ts.isReturnStatement(node.parent);
        if (ts.isJsxFragment(node)) return true;
        if (ts.isJsxElement(node)) return !isIntrinsicTag(node.openingElement.tagName);
        return false;
      };
      const fnName = (fn: ts.Node): string | undefined => {
        if (ts.isFunctionDeclaration(fn)) return fn.name?.text;
        if (ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name)) return fn.parent.name.text;
        return undefined;
      };
      /** A call of a project hook (imported from a repo module or declared at top level) — never a React/package hook or an effect. */
      const projectHookCall = (e: ts.Expression): boolean => {
        if (!ts.isCallExpression(e) || !ts.isIdentifier(e.expression) || !isHookName(e.expression.text) || /^use(?:Iso)?(?:Layout|Insertion)?Effect$/.test(e.expression.text)) return false;
        const r = resolverOf(c, "cand").node(e.expression);
        if (r.t === "import") return !!r.module && (r.module.startsWith(".") || (r.resolved !== undefined && r.resolved !== r.module));
        return r.t === "decl" && r.kind === "module-decl";
      };
      const okDeclaration = (d: ts.VariableDeclaration): boolean => {
        if (!d.initializer) return false;
        const init = unwrapParens(d.initializer);
        const hookCall = projectHookCall(init);
        if (ts.isIdentifier(d.name)) return hookCall || ts.isObjectLiteralExpression(init);
        if (ts.isObjectBindingPattern(d.name)) return hookCall || ts.isIdentifier(init);
        return false;
      };
      const statementForm = (node: ts.Node): void => {
        if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isEmptyStatement(node)) return;
        if (ts.isSourceFile(node.parent)) {
          if (ts.isImportDeclaration(node)) return;
          if (ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression) && node.expression.text === "use client") return;
        } else {
          if (ts.isExpressionStatement(node) && projectHookCall(node.expression)) return;
          if (ts.isVariableStatement(node) && node.declarationList.flags & ts.NodeFlags.Const && node.declarationList.declarations.every(okDeclaration)) return;
          if (ts.isReturnStatement(node) && node.expression && ts.isObjectLiteralExpression(unwrapParens(node.expression))) return;
        }
        bad(node, `${kindOf(node)} is not an R1 construct (top level: imports, types, "use client"; body of a top-level component or hook: const calls of project hooks / shorthand destructurings / shorthand object literals, project hook call statements, return { … }); list it under "handwritten" if the plan requires it`);
      };
      const jsxChild = (ch: ts.JsxChild): void => {
        if (ts.isJsxText(ch)) {
          if (!ch.containsOnlyTriviaWhiteSpaces) bad(ch, "hand-written JSX text");
          return;
        }
        if (ts.isJsxExpression(ch)) {
          if (ch.expression && !childrenSlotOfNew(ch)) bad(ch, "hand-written JSX expression");
          return;
        }
        maximal(ch);
      };
      /** `{children}` of a new component (its placement is proven by verifyPlacement). */
      const childrenSlotOfNew = (n: ts.Node): boolean => {
        if (!isChildrenSlot(c, f, n)) return false;
        let st: ts.Node = n;
        while (st.parent && !ts.isSourceFile(st.parent)) st = st.parent;
        return newDecls().some((d) => d.stmt === st && !d.hook);
      };
      /** A hand-written component element renders a component this manifest declares by boilerplate (R1: the call site). */
      const rendersNew = (node: ts.Node, el: ts.JsxOpeningLikeElement): void => {
        if (refIndex().some((r) => r.jsx === el && newDecls().some((d) => d.fn === r.fn && !d.hook))) return;
        bad(node, `hand-written element <${el.tagName.getText(sf)}> renders no component declared by this manifest's boilerplate (R1: the call site of a new component only); list it under "handwritten" with a why if the plan requires it`);
      };
      const maximal = (node: ts.Node): void => {
        const hw = handwritten.find((h) => h.file === f && ws(h.statement) === ws(node.getText(sf)));
        if (hw) {
          usedHw.add(hw);
          info(`NOTE handwritten ${f}:${lineOf(node)} (${hw.why ?? "no why given"}): ${ws(hw.statement).slice(0, 120)}`);
          addExempt(f, node, sf);
          return;
        }
        const p = node.parent;
        if (p && (ts.isSourceFile(p) || (ts.isBlock(p) && topComponentOrHook(p.parent)))) return statementForm(node);
        const k = node.kind;
        if ((k === ts.SyntaxKind.ExportKeyword || k === ts.SyntaxKind.DefaultKeyword || k === ts.SyntaxKind.AsyncKeyword) && p && (ts.isFunctionDeclaration(p) || ts.isVariableStatement(p) || ts.isArrowFunction(p) || ts.isFunctionExpression(p) || ts.isClassDeclaration(p) || ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p) || ts.isEnumDeclaration(p))) return;
        if (ts.isIdentifier(node) && p && (ts.isFunctionDeclaration(p) || ts.isVariableDeclaration(p) || ts.isFunctionExpression(p)) && p.name === node) return;
        if ((ts.isParameter(node) || ts.isTypeParameterDeclaration(node)) && p && ts.isFunctionLike(p)) return;
        if (ts.isTypeNode(node) && p && (ts.isFunctionLike(p) || ts.isVariableDeclaration(p) || ts.isParameter(p))) return;
        if (ts.isJsxOpeningFragment(node) || ts.isJsxClosingFragment(node)) return;
        if (ts.isJsxSelfClosingElement(node) && !isIntrinsicTag(node.tagName)) return rendersNew(node, node);
        if (ts.isJsxClosingElement(node) && !isIntrinsicTag(node.tagName)) return; // judged with its opening element
        if (ts.isJsxOpeningElement(node) && !isIntrinsicTag(node.tagName)) {
          // reached on its own only when the element holds code that is not hand-written: a wrapper around moved or kept code
          const quiet = (ch: ts.JsxChild) => (ts.isJsxText(ch) && ch.containsOnlyTriviaWhiteSpaces) || (ts.isJsxExpression(ch) && !ch.expression);
          const allHandwritten = (ch: ts.Node) => {
            const [a, z] = span(ch);
            return preN[z] - preN[a] === 0;
          };
          if (!node.parent.children.every((ch) => quiet(ch) || allHandwritten(ch))) return bad(node, `hand-written component element wraps code that is not hand-written (a hand-written element is self-closing or has only hand-written children; comments and whitespace may stay between them); list its opening tag under "handwritten" with a why if the plan requires it`);
          return rendersNew(node, node);
        }
        if (ts.isJsxElement(node) && !isIntrinsicTag(node.openingElement.tagName)) {
          rendersNew(node, node.openingElement);
          for (const ch of node.children) jsxChild(ch);
          return;
        }
        if (ts.isJsxFragment(node)) {
          for (const ch of node.children) jsxChild(ch);
          return;
        }
        if (childrenSlotOfNew(node)) return;
        bad(node, `${kindOf(node)} is not an R1 construct (only the header/closing of a new top-level component or hook, component elements and fragments); list it under "handwritten" if the plan requires it`);
      };
      const visit = (node: ts.Node): void => {
        const [a, z] = span(node);
        if (a >= z || preB[z] - preB[a] === 0) return;
        if (preN[z] - preN[a] === 0 && !ts.isSourceFile(node)) return maximal(node);
        const kids: ts.Node[] = [];
        ts.forEachChild(node, (ch) => {
          kids.push(ch);
        });
        let lo = 0;
        let hi = bIdx.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (bIdx[mid] < a) lo = mid + 1;
          else hi = mid;
        }
        let own = 0;
        for (let q = lo; q < bIdx.length && bIdx[q] < z; q++) {
          const t = c.toks[bIdx[q]];
          if (!kids.some((ch) => t.start >= ch.getStart(sf) && t.start < ch.end)) own++;
        }
        if (own > 0 && !framingAllowed(node)) bad(node, `hand-written tokens inside a ${kindOf(node)} (R1 frames only a new top-level component or hook: header, body braces, \`return (…)\`, component/fragment wrappers)`);
        for (const ch of kids) visit(ch);
      };
      visit(sf);
    }
    for (const h of handwritten) if (!h.why?.trim()) fail(`boilerplate (R1): handwritten entry of ${h.file} has no why: "${ws(h.statement).slice(0, 100)}"`);
    for (const h of handwritten) if (!usedHw.has(h)) fail(`boilerplate (R1): handwritten entry of ${h.file} matches no hand-written construct: "${ws(h.statement).slice(0, 100)}"`);
  }

  /** importsOnly (coverage without --wiring): only the import alias / side-effect import checks. */
  function verifyWiring(importsOnly: boolean): void {
    const used = new Set<Alias>();
    const exception = (file: string, name: string, expression: string, where: string) => {
      const hit = aliases.find((a) => a.file === file && a.name === name && ws(a.expression) === ws(expression));
      if (hit) {
        used.add(hit);
        return;
      }
      fail(`wiring: ${file}:${where} ${name}={${ws(expression)}} is not shorthand and not listed in aliases`);
    };
    // import aliases present at baseline
    const aliasPairs = (sf: ts.SourceFile) => {
      const out: { pair: string; local: string; node: ts.ImportSpecifier }[] = [];
      for (const st of sf.statements) {
        if (!ts.isImportDeclaration(st)) continue;
        const nb = st.importClause?.namedBindings;
        if (nb && ts.isNamedImports(nb)) for (const el of nb.elements) if (el.propertyName && propName(el.propertyName) !== el.name.text) out.push({ pair: `${propName(el.propertyName) ?? el.propertyName.getText(sf)} as ${el.name.text}`, local: el.name.text, node: el });
      }
      return out;
    };
    const basePairs = new Set<string>();
    const baseSideEffects = new Set<string>();
    for (const f of new Set([...baselineFiles, ...candidateFiles])) {
      const b = base(f);
      if (!b) continue;
      for (const a of aliasPairs(b.sf)) basePairs.add(a.pair);
      for (const st of b.sf.statements) if (ts.isImportDeclaration(st) && !st.importClause && ts.isStringLiteral(st.moduleSpecifier)) baseSideEffects.add(st.moduleSpecifier.text);
    }
    const paramNamesOf = (lf: LoadedFile, callee: ts.Expression): (string | undefined)[] | undefined => {
      if (!ts.isIdentifier(callee)) return undefined;
      const r = resolverOf(lf, "cand").node(callee);
      const params = (fn: ts.SignatureDeclaration) => fn.parameters.map((p) => (ts.isIdentifier(p.name) ? p.name.text : undefined));
      const fnOf = (d: ts.Node): ts.SignatureDeclaration | undefined => {
        if (ts.isFunctionDeclaration(d)) return d;
        if (ts.isVariableDeclaration(d) && d.initializer) {
          const init = unwrapParens(d.initializer);
          if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
        }
        return undefined;
      };
      if (r.t === "decl") {
        const fn = fnOf(r.decl);
        return fn ? params(fn) : undefined;
      }
      if (r.t === "import" && r.resolved && CODE_EXT.test(r.resolved)) {
        const target = cand(r.resolved);
        if (!target) return undefined;
        for (const st of target.sf.statements) {
          if (ts.isFunctionDeclaration(st) && st.body) {
            const isDefault = (ts.getModifiers(st) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
            if ((r.imported === "default" && isDefault) || st.name?.text === r.imported) return params(st);
          }
          if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name) && d.name.text === r.imported && fnOf(d)) return params(fnOf(d) as ts.SignatureDeclaration);
        }
      }
      return undefined;
    };
    for (const f of candidateFiles) {
      const lf = cand(f);
      if (!lf) continue;
      const sf = lf.sf;
      const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
      for (const a of aliasPairs(sf)) if (!basePairs.has(a.pair)) exception(f, a.local, a.pair, `${lineOf(a.node)} import`);
      for (const st of sf.statements) {
        if (ts.isImportDeclaration(st) && !st.importClause && ts.isStringLiteral(st.moduleSpecifier) && !baseSideEffects.has(st.moduleSpecifier.text)) exception(f, "import", st.moduleSpecifier.text, `${lineOf(st)} side-effect import`);
      }
      const mine = boilerOf(f);
      if (importsOnly || !mine.length) continue;
      const ex = exempt.get(f) ?? [];
      const inBoiler = (n: ts.Node) => {
        const line = lineOf(n);
        const pos = n.getStart(sf);
        return mine.some((r) => line >= r.from && line <= r.to) && !ex.some(([s, e]) => pos >= s && pos < e);
      };
      const objectShorthand = (obj: ts.ObjectLiteralExpression) => {
        for (const p of obj.properties) {
          if (ts.isShorthandPropertyAssignment(p) && !p.objectAssignmentInitializer) continue;
          if (ts.isPropertyAssignment(p)) {
            if (ts.isIdentifier(p.initializer) && propName(p.name) === p.initializer.text) continue;
            exception(f, p.name.getText(sf), p.initializer.getText(sf), `${lineOf(p)}`);
          } else if (ts.isSpreadAssignment(p)) exception(f, "...", p.expression.getText(sf), `${lineOf(p)}`);
          else exception(f, p.name?.getText(sf) ?? "?", p.getText(sf), `${lineOf(p)}`);
        }
      };
      const checkBinding = (pat: ts.BindingPattern) => {
        if (ts.isArrayBindingPattern(pat)) {
          exception(f, "[]", pat.getText(sf), `${lineOf(pat)} (positional destructuring)`);
          return;
        }
        for (const el of pat.elements) {
          const line = `${lineOf(el)}`;
          const nameText = el.name.getText(sf);
          if (el.dotDotDotToken) exception(f, "...", nameText, line);
          else if (el.initializer) exception(f, el.propertyName ? el.propertyName.getText(sf) : nameText, `${nameText} = ${el.initializer.getText(sf)}`, line);
          else if (ts.isObjectBindingPattern(el.name)) {
            if (!el.propertyName) exception(f, "?", nameText, line);
            checkBinding(el.name);
          } else if (ts.isArrayBindingPattern(el.name)) checkBinding(el.name);
          else if (el.propertyName && propName(el.propertyName) !== el.name.text) exception(f, el.propertyName.getText(sf), nameText, line);
        }
      };
      const visit = (n: ts.Node): void => {
        if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && !isIntrinsicTag(n.tagName)) {
          for (const a of n.attributes.properties) {
            if (!inBoiler(a)) continue;
            if (ts.isJsxSpreadAttribute(a)) {
              const expr = a.expression.getText(sf);
              const re = new RegExp(`\\{\\s*\\.\\.\\.\\s*${expr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\}`);
              // on a new component: only a spread its own moved JSX carried at baseline; otherwise anywhere in the baseline files
              const view = refIndex().find((r) => r.jsx === n && newDecls().some((d) => d.fn === r.fn && !d.hook));
              const decl = view && newDecls().find((d) => d.fn === view.fn);
              const texts = decl ? movedTextsOf(decl) : baselineTexts;
              if (!texts.some((t) => re.test(t))) exception(f, "...", expr, `${lineOf(a)}`);
              continue;
            }
            const name = a.name.getText(sf);
            const init = a.initializer;
            if (init && ts.isJsxExpression(init) && init.expression && ts.isIdentifier(init.expression) && init.expression.text === name) continue;
            const expr = !init ? "true" : ts.isJsxExpression(init) ? init.expression?.getText(sf) ?? "" : init.getText(sf);
            exception(f, name, expr, `${lineOf(a)}`);
          }
        }
        if (ts.isCallExpression(n) && n.expression.kind !== ts.SyntaxKind.ImportKeyword && inBoiler(n)) {
          let names: (string | undefined)[] | undefined;
          n.arguments.forEach((arg, k) => {
            if (ts.isObjectLiteralExpression(arg)) return objectShorthand(arg);
            if (names === undefined) names = paramNamesOf(lf, n.expression) ?? [];
            const pn = names[k];
            if (ts.isIdentifier(arg) && pn === arg.text) return;
            exception(f, pn ?? `#${k}`, arg.getText(sf), `${lineOf(arg)} (argument ${k + 1} of ${n.expression.getText(sf)})`);
          });
        }
        if (ts.isVariableDeclaration(n) && inBoiler(n)) {
          if (!ts.isIdentifier(n.name)) checkBinding(n.name);
          if (n.initializer && ts.isObjectLiteralExpression(unwrapParens(n.initializer))) objectShorthand(unwrapParens(n.initializer) as ts.ObjectLiteralExpression);
        }
        if (ts.isParameter(n) && inBoiler(n) && !ts.isIdentifier(n.name)) checkBinding(n.name);
        if (ts.isReturnStatement(n) && n.expression && inBoiler(n)) {
          const e = unwrapParens(n.expression);
          if (ts.isObjectLiteralExpression(e)) objectShorthand(e);
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    if (importsOnly) return;
    for (const a of aliases) if (!used.has(a)) info(`WARN wiring: alias ${a.file} ${a.name}={${a.expression}} was not needed`);
    for (const a of aliases) if (used.has(a) && !baselineTexts.some((t) => ws(t).includes(ws(a.baselineExpression)))) fail(`wiring: alias ${a.name}: baselineExpression "${a.baselineExpression}" does not occur in the baseline files`);
  }
}

const resolverCache = new WeakMap<LoadedFile, Resolver>();

function indexOfSeq(c: LoadedFile, hayIdx: number[], seq: Tok[], from: number): number {
  outer: for (let i = from; i + seq.length <= hayIdx.length; i++) {
    for (let j = 0; j < seq.length; j++) {
      const h = c.toks[hayIdx[i + j]];
      if (h.text !== seq[j].text || h.kind !== seq[j].kind) continue outer;
    }
    return i;
  }
  return -1;
}

function firstDiff(got: Tok[], want: Tok[]): string | undefined {
  const n = Math.min(got.length, want.length);
  for (let i = 0; i < n; i++) {
    if (got[i].text !== want[i].text || got[i].kind !== want[i].kind) {
      return `first difference at candidate line ${got[i].line} "${got[i].text.slice(0, 60)}" vs baseline line ${want[i].line} "${want[i].text.slice(0, 60)}"`;
    }
  }
  if (got.length > want.length) return `candidate has ${got.length - want.length} extra token(s) from line ${got[n].line} "${got[n].text.slice(0, 60)}"`;
  if (want.length > got.length) return `candidate lacks ${want.length - got.length} token(s) from baseline line ${want[n].line} "${want[n].text.slice(0, 60)}"`;
  return undefined;
}

function firstDivergence(hay: Tok[], needle: Tok[]): string {
  // longest prefix of the needle that occurs anywhere, to point at the first changed token
  let best = 0;
  let bestLine = 0;
  for (let i = 0; i < hay.length; i++) {
    if (hay[i].text !== needle[0].text) continue;
    let j = 0;
    while (j < needle.length && i + j < hay.length && hay[i + j].text === needle[j].text) j++;
    if (j > best) {
      best = j;
      bestLine = hay[i].line;
    }
  }
  if (best === 0) return "";
  const at = needle[Math.min(best, needle.length - 1)];
  return ` — longest verbatim prefix ${best}/${needle.length} tokens from candidate line ${bestLine}; first mismatch at baseline line ${at.line} "${at.text.slice(0, 60)}"`;
}

function statementUnits(lf: LoadedFile): { header: string[]; bodies: Map<number, string[]> } {
  const sf = lf.sf;
  const header: string[] = [];
  const bodies = new Map<number, string[]>();
  const toksIn = (a: number, z: number) => lf.toks.filter((t) => t.start >= a && t.start < z).map((t) => t.text).join("\u0001");
  sf.statements.forEach((st, si) => {
    let body: ts.Block | undefined;
    if (ts.isFunctionDeclaration(st) && st.body) body = st.body;
    else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const init = d.initializer;
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && ts.isBlock(init.body)) body = init.body;
      }
    }
    if (!body || body.statements.length === 0) {
      header.push(toksIn(st.getFullStart(), st.end));
      return;
    }
    const first = body.statements[0];
    const last = body.statements[body.statements.length - 1];
    header.push(`${toksIn(st.getFullStart(), first.getFullStart())}\u0002${toksIn(last.end, st.end)}`);
    bodies.set(si, body.statements.map((s) => toksIn(s.getFullStart(), s.end)));
  });
  return { header, bodies };
}

function verifyReorder(f: string, b: LoadedFile | null, c: LoadedFile | null, fail: (m: string) => void, info: (m: string) => void): void {
  if (!b || !c) return fail(`reorder: ${f} missing on the ${!b ? "baseline" : "candidate"} side`);
  const bu = statementUnits(b);
  const cu = statementUnits(c);
  if (bu.header.length !== cu.header.length) return fail(`reorder: ${f} has ${cu.header.length} top-level statements, baseline ${bu.header.length}`);
  let moved = 0;
  for (let i = 0; i < bu.header.length; i++) {
    if (bu.header[i] !== cu.header[i]) return fail(`reorder: ${f} top-level statement #${i + 1} (line ${c.sf.getLineAndCharacterOfPosition(c.sf.statements[i].getStart(c.sf)).line + 1}) differs outside its body`);
    const bb = bu.bodies.get(i) ?? [];
    const cb = cu.bodies.get(i) ?? [];
    const count = new Map<string, number>();
    for (const s of bb) count.set(s, (count.get(s) ?? 0) + 1);
    for (const s of cb) count.set(s, (count.get(s) ?? 0) - 1);
    const bad = [...count.entries()].filter(([, n]) => n !== 0);
    if (bad.length) {
      for (const [s, n] of bad.slice(0, 5)) fail(`reorder: ${f} body of top-level statement #${i + 1}: statement ${n > 0 ? "missing" : "extra"} (${n > 0 ? n : -n}×): "${s.split("\u0001").join(" ").slice(0, 100)}"`);
      return;
    }
    for (let k = 0; k < bb.length; k++) if (bb[k] !== cb[k]) moved++;
  }
  info(`reorder: ${f} — every baseline statement exactly once; ${moved} body position(s) changed`);
}

function main(argv: string[]): number {
  const pos: string[] = [];
  const o: VerifyOptions = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--coverage") o.coverage = true;
    else if (a === "--wiring") o.wiring = true;
    else if (a === "--reorder") o.reorder = true;
    else if (a === "--literal") o.literal = true;
    else if (a === "--base-rev") o.baseRev = argv[++i];
    else if (a === "--base-dir") o.baseDir = argv[++i];
    else if (a === "--maps") o.maps = argv[++i].split(",");
    else pos.push(a);
  }
  if (pos.length !== 1) {
    console.error("usage: verify-move.ts <manifest.json> [--coverage] [--wiring] [--reorder|--literal] [--base-rev <rev>] [--base-dir <dir>] [--maps a.json,b.json]");
    return 64;
  }
  const manifest = JSON.parse(fs.readFileSync(pos[0], "utf8")) as Manifest;
  const res = verifyMove(manifest, o);
  for (const l of res.lines) console.log(l);
  return res.ok ? 0 : 1;
}

if (/(^|[\\/])verify-move\.ts$/.test(process.argv[1] ?? "")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.stack ?? e.message : e);
    process.exitCode = 70;
  }
}
