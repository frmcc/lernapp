// tooling · list the free identifiers of line ranges with their declaration kind (state/setter/ref/callback/prop/module-import/type …)
/*
 * Usage (repo root = cwd):
 *   tsx find-free-ids.ts <file> <from>-<to> [<from>-<to>…] [--rev <rev>] [--json] [--types] [--globals] [--declared]
 *
 * A free identifier is referenced inside one of the ranges and declared outside all of
 * them. Kinds (from the declaration, TypeScript checker):
 *   state, setter        [a, setA] = useState(…) / useReducer(…)
 *   ref                  x = useRef(…) / createRef()
 *   callback, memo       x = useCallback(…) / useMemo(…)
 *   hook-result          any other use*(…) result (incl. destructured)
 *   prop                 parameter binding of a component (PascalCase) or hook (use*)
 *   param                parameter binding of any other function
 *   function, local      other declarations inside a function body
 *   module-decl          top-level declaration of the same file (value)
 *   type, type-param     interface / type alias / type parameter
 *   module-import        import binding — with `module` (specifier) and `resolved` (repo path or package)
 *   global               not declared in the file (listed with --globals only)
 * --rev reads the file with `git show <rev>:<file>` (module resolution then uses the
 * rev's file list). --types adds the checker's type text (working-tree files only; builds
 * a program from ./tsconfig.json). --json prints {file, rev, ranges, ids:[…]}.
 * --declared lists instead the bindings DECLARED at statement level inside the ranges
 * (not inside functions nested in them), same kinds — the kind table for identifiers a
 * step moves out while kept code still reads them (lint gate L, D34).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import * as ts from "typescript";
import { parseSource, readAt } from "./locate-range";

export type IdKind =
  | "state"
  | "setter"
  | "ref"
  | "callback"
  | "memo"
  | "hook-result"
  | "prop"
  | "param"
  | "function"
  | "local"
  | "module-decl"
  | "type"
  | "type-param"
  | "module-import"
  | "global";

export interface FreeId {
  name: string;
  kind: IdKind;
  /** line of the declaration name (0 for globals) */
  declLine: number;
  /** line range of the declaring statement (import / variable statement / function …) */
  declFrom: number;
  declTo: number;
  uses: number;
  firstUseLine: number;
  module?: string;
  resolved?: string;
  imported?: string;
  typeOnly?: boolean;
  type?: string;
}

export interface FreeIdReport {
  file: string;
  rev?: string;
  ranges: [number, number][];
  ids: FreeId[];
}

export function readTsconfigPaths(cwd = process.cwd()): Record<string, string[]> {
  const p = path.join(cwd, "tsconfig.json");
  if (!fs.existsSync(p)) return {};
  const parsed = ts.parseConfigFileTextToJson(p, fs.readFileSync(p, "utf8"));
  const co = (parsed.config?.compilerOptions ?? {}) as { paths?: Record<string, string[]>; baseUrl?: string };
  return co.paths ?? {};
}

const existsCache = new Map<string, (p: string) => boolean>();

export function makeExists(rev: string | undefined, cwd = process.cwd()): (p: string) => boolean {
  const key = `${rev ?? ""}@${cwd}`;
  const hit = existsCache.get(key);
  if (hit) return hit;
  const fn = makeExistsUncached(rev, cwd);
  existsCache.set(key, fn);
  return fn;
}

function makeExistsUncached(rev: string | undefined, cwd: string): (p: string) => boolean {
  if (!rev) {
    return (p) => {
      try {
        return fs.statSync(path.resolve(cwd, p)).isFile();
      } catch {
        return false;
      }
    };
  }
  const list = new Set(execFileSync("git", ["ls-tree", "-r", "--name-only", rev], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\n").filter(Boolean));
  return (p) => list.has(p);
}

const EXTS = ["", ".ts", ".tsx", ".d.ts", ".js", ".jsx", ".mjs", ".cjs", "/index.ts", "/index.tsx", "/index.js"];

/** Repo-relative path a specifier resolves to, or the specifier itself for packages. */
export function resolveSpecifier(spec: string, containingFile: string, exists: (p: string) => boolean, paths: Record<string, string[]>): string {
  const bases: string[] = [];
  const norm = (p: string) => path.posix.normalize(p).replace(/^\.\//, "");
  if (spec.startsWith("./") || spec.startsWith("../")) bases.push(norm(path.posix.join(path.posix.dirname(containingFile.split(path.sep).join("/")), spec)));
  else {
    for (const [pat, targets] of Object.entries(paths)) {
      const star = pat.indexOf("*");
      if (star >= 0) {
        const pre = pat.slice(0, star);
        const post = pat.slice(star + 1);
        if (spec.startsWith(pre) && spec.endsWith(post) && spec.length >= pre.length + post.length) {
          const mid = spec.slice(pre.length, spec.length - post.length);
          for (const t of targets) bases.push(norm(t.replace("*", mid)));
        }
      } else if (pat === spec) for (const t of targets) bases.push(norm(t));
    }
  }
  if (!bases.length) return spec;
  for (const b of bases) for (const e of EXTS) if (exists(b + e)) return b + e;
  return `${bases[0]}?`;
}

function unwrap(e: ts.Expression | undefined): ts.Expression | undefined {
  let x = e;
  while (x && (ts.isParenthesizedExpression(x) || ts.isAsExpression(x) || ts.isNonNullExpression(x) || ts.isSatisfiesExpression(x) || ts.isTypeAssertionExpression(x))) x = x.expression;
  return x;
}

export function calleeName(e: ts.Expression | undefined): string | undefined {
  const x = unwrap(e);
  if (!x || !ts.isCallExpression(x)) return undefined;
  const c = x.expression;
  if (ts.isIdentifier(c)) return c.text;
  if (ts.isPropertyAccessExpression(c)) return c.name.text;
  return undefined;
}

export function functionName(fn: ts.Node): string | undefined {
  if ((ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn) || ts.isMethodDeclaration(fn)) && fn.name && ts.isIdentifier(fn.name)) return fn.name.text;
  let p: ts.Node | undefined = fn.parent;
  // memo(…) / forwardRef(…) wrappers
  while (p && ts.isCallExpression(p)) p = p.parent;
  if (p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
  if (p && ts.isPropertyAssignment(p) && ts.isIdentifier(p.name)) return p.name.text;
  return undefined;
}

export function isComponentOrHookName(n: string | undefined): boolean {
  return !!n && (/^use[A-Z0-9]/.test(n) || /^[A-Z]/.test(n));
}

function isTopLevel(decl: ts.Node): boolean {
  let p: ts.Node | undefined = decl.parent;
  while (p && !ts.isSourceFile(p)) {
    if (ts.isFunctionLike(p) || ts.isBlock(p) || ts.isCaseBlock(p) || ts.isModuleBlock(p) || ts.isCatchClause(p) || ts.isForStatement(p) || ts.isForOfStatement(p) || ts.isForInStatement(p) || ts.isClassLike(p)) return false;
    p = p.parent;
  }
  return true;
}

function declaringStatement(decl: ts.Node): ts.Node {
  let p: ts.Node = decl;
  while (p.parent && !ts.isSourceFile(p.parent) && !ts.isBlock(p.parent) && !ts.isModuleBlock(p.parent) && !ts.isCaseClause(p.parent) && !ts.isDefaultClause(p.parent)) {
    if (ts.isParameter(p)) return p;
    p = p.parent;
  }
  return p;
}

export function classify(decl: ts.Declaration): { kind: IdKind; imported?: string; module?: string; typeOnly?: boolean } {
  if (ts.isImportSpecifier(decl) || ts.isImportClause(decl) || ts.isNamespaceImport(decl) || ts.isImportEqualsDeclaration(decl)) {
    let p: ts.Node | undefined = decl;
    while (p && !ts.isImportDeclaration(p)) p = p.parent;
    const imp = p as ts.ImportDeclaration | undefined;
    const moduleSpec = imp && ts.isStringLiteral(imp.moduleSpecifier) ? imp.moduleSpecifier.text : undefined;
    let imported = "default";
    let typeOnly = !!imp?.importClause?.isTypeOnly;
    if (ts.isImportSpecifier(decl)) {
      imported = (decl.propertyName ?? decl.name).text;
      typeOnly = typeOnly || decl.isTypeOnly;
    } else if (ts.isNamespaceImport(decl)) imported = "*";
    return { kind: "module-import", module: moduleSpec, imported, typeOnly };
  }
  if (ts.isTypeParameterDeclaration(decl)) return { kind: "type-param" };
  if (ts.isInterfaceDeclaration(decl) || ts.isTypeAliasDeclaration(decl)) return { kind: "type" };
  if (ts.isParameter(decl)) return { kind: isComponentOrHookName(functionName(decl.parent)) ? "prop" : "param" };
  if (ts.isBindingElement(decl)) {
    let root: ts.Node = decl;
    let index = -1;
    while (ts.isBindingElement(root) || ts.isObjectBindingPattern(root) || ts.isArrayBindingPattern(root)) {
      if (ts.isBindingElement(root) && ts.isArrayBindingPattern(root.parent) && ts.isVariableDeclaration(root.parent.parent)) index = root.parent.elements.indexOf(root);
      root = root.parent;
    }
    if (ts.isParameter(root)) return { kind: isComponentOrHookName(functionName(root.parent)) ? "prop" : "param" };
    if (ts.isVariableDeclaration(root)) {
      const hook = calleeName(root.initializer);
      if (ts.isArrayBindingPattern(root.name) && decl.parent === root.name && (hook === "useState" || hook === "useReducer" || hook === "useActionState")) {
        if (index === 0) return { kind: "state" };
        if (index === 1) return { kind: "setter" };
      }
      if (hook && /^use[A-Z0-9]/.test(hook)) return { kind: "hook-result" };
      return { kind: isTopLevel(root) ? "module-decl" : "local" };
    }
    return { kind: "local" };
  }
  if (ts.isVariableDeclaration(decl)) {
    const hook = calleeName(decl.initializer);
    if (hook === "useRef" || hook === "createRef") return { kind: "ref" };
    if (hook === "useCallback") return { kind: "callback" };
    if (hook === "useMemo") return { kind: "memo" };
    if (hook && /^use[A-Z0-9]/.test(hook)) return { kind: "hook-result" };
    if (isTopLevel(decl)) return { kind: "module-decl" };
    const init = unwrap(decl.initializer);
    if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) return { kind: "function" };
    return { kind: "local" };
  }
  if (ts.isFunctionDeclaration(decl)) return { kind: isTopLevel(decl) ? "module-decl" : "function" };
  if (ts.isClassDeclaration(decl) || ts.isEnumDeclaration(decl)) return { kind: isTopLevel(decl) ? "module-decl" : "local" };
  return { kind: "local" };
}

export function skipSyntactically(id: ts.Identifier): boolean {
  const p = id.parent;
  if (!p) return true;
  if (ts.isPropertyAccessExpression(p) && p.name === id) return true;
  if (ts.isQualifiedName(p) && p.right === id) return true;
  if (ts.isPropertyAssignment(p) && p.name === id) return true;
  if ((ts.isPropertySignature(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isMethodSignature(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p) || ts.isEnumMember(p)) && p.name === id) return true;
  if (ts.isBindingElement(p) && p.propertyName === id) return true;
  if (ts.isJsxAttribute(p) && p.name === id) return true;
  if (ts.isImportSpecifier(p) || ts.isExportSpecifier(p) || ts.isImportClause(p) || ts.isNamespaceImport(p)) return true;
  if ((ts.isLabeledStatement(p) || ts.isBreakStatement(p) || ts.isContinueStatement(p)) && p.label === id) return true;
  if ((ts.isJsxOpeningElement(p) || ts.isJsxSelfClosingElement(p) || ts.isJsxClosingElement(p)) && p.tagName === id && /^[a-z]/.test(id.text)) return true;
  if (ts.isJsxNamespacedName(p)) return true;
  return false;
}

function inRanges(line: number, ranges: [number, number][]): boolean {
  return ranges.some(([a, b]) => line >= a && line <= b);
}

export interface FreeIdOptions {
  rev?: string;
  cwd?: string;
  types?: boolean;
  globals?: boolean;
  /** text to analyse instead of reading file@rev */
  text?: string;
  /** character spans used instead of the line ranges (programmatic use) */
  spans?: [number, number][];
  /** list bindings declared inside the ranges instead of free identifiers */
  declared?: boolean;
}

export function findFreeIds(file: string, ranges: [number, number][], opts: FreeIdOptions = {}): FreeIdReport {
  const cwd = opts.cwd ?? process.cwd();
  const text = opts.text ?? readAt(opts.rev, file, cwd);
  let sf: ts.SourceFile;
  let checker: ts.TypeChecker;
  if (opts.types) {
    if (opts.rev) throw new Error("--types works on working-tree files only");
    const cfgPath = path.join(cwd, "tsconfig.json");
    const cfg = ts.parseConfigFileTextToJson(cfgPath, fs.readFileSync(cfgPath, "utf8")).config ?? {};
    const conv = ts.convertCompilerOptionsFromJson(cfg.compilerOptions ?? {}, cwd);
    const options: ts.CompilerOptions = { ...conv.options, noEmit: true, incremental: false };
    if (options.paths && !options.baseUrl) options.baseUrl = cwd;
    const abs = path.resolve(cwd, file);
    const program = ts.createProgram({ rootNames: [abs], options });
    const got = program.getSourceFile(abs);
    if (!got) throw new Error(`cannot load ${file}`);
    sf = got;
    checker = program.getTypeChecker();
  } else {
    sf = parseSource(text, file);
    const options: ts.CompilerOptions = { noResolve: true, noLib: true, allowJs: true, jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.Latest, types: [] };
    const host = ts.createCompilerHost(options, true);
    const same = (n: string) => path.resolve(cwd, n) === path.resolve(cwd, file);
    host.getSourceFile = (n) => (same(n) ? sf : undefined);
    host.fileExists = (n) => same(n);
    host.readFile = (n) => (same(n) ? text : undefined);
    host.getCurrentDirectory = () => cwd;
    host.writeFile = () => undefined;
    const program = ts.createProgram({ rootNames: [file], options, host });
    checker = program.getTypeChecker();
  }
  const lineOf = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const spans = opts.spans;
  const inside = (pos: number): boolean => (spans ? spans.some(([a, z]) => pos >= a && pos < z) : inRanges(lineOf(pos), ranges));
  const exists = makeExists(opts.rev, cwd);
  const paths = readTsconfigPaths(cwd);
  const bySymbol = new Map<ts.Symbol | string, FreeId>();
  if (opts.declared) {
    const out: FreeId[] = [];
    const nestedInRange = (n: ts.Node): boolean => {
      for (let p: ts.Node | undefined = n.parent; p; p = p.parent) if (ts.isFunctionLike(p) && inside(p.getStart(sf))) return true;
      return false;
    };
    const addDecl = (decl: ts.Declaration, nameNode: ts.Identifier) => {
      if (!inside(nameNode.getStart(sf)) || nestedInRange(decl)) return;
      const c = classify(decl);
      const st = declaringStatement(decl);
      const line = lineOf(nameNode.getStart(sf));
      out.push({ name: nameNode.text, kind: c.kind, declLine: line, declFrom: lineOf(st.getStart(sf)), declTo: lineOf(st.end - 1), uses: 0, firstUseLine: line });
    };
    const bindingNames = (decl: ts.Declaration, b: ts.BindingName) => {
      if (ts.isIdentifier(b)) addDecl(decl, b);
      else for (const el of b.elements) if (!ts.isOmittedExpression(el)) bindingNames(ts.isIdentifier(el.name) ? el : decl, el.name);
    };
    const walk = (n: ts.Node): void => {
      if (ts.isVariableDeclaration(n)) bindingNames(n, n.name);
      else if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isEnumDeclaration(n)) && n.name) addDecl(n, n.name);
      ts.forEachChild(n, walk);
    };
    walk(sf);
    return { file, rev: opts.rev, ranges, ids: out };
  }
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      const line = lineOf(node.getStart(sf));
      if (!inside(node.getStart(sf)) || skipSyntactically(node)) return;
      let sym: ts.Symbol | undefined;
      if (ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node) sym = checker.getShorthandAssignmentValueSymbol(node.parent);
      else sym = checker.getSymbolAtLocation(node);
      const decl = sym?.declarations?.find((d) => d.getSourceFile() === sf);
      if (sym?.declarations?.some((d) => ts.getNameOfDeclaration(d) === node)) return; // a declaration site
      if (!sym || !decl) {
        if (!opts.globals) return;
        const key = `global:${node.text}`;
        const cur = bySymbol.get(key);
        if (cur) cur.uses++;
        else bySymbol.set(key, { name: node.text, kind: "global", declLine: 0, declFrom: 0, declTo: 0, uses: 1, firstUseLine: line });
        return;
      }
      const nameNode = ts.getNameOfDeclaration(decl) ?? decl;
      const declLine = lineOf(nameNode.getStart(sf));
      if (inside(nameNode.getStart(sf))) return;
      const cur = bySymbol.get(sym);
      if (cur) {
        cur.uses++;
        return;
      }
      const c = classify(decl);
      const st = declaringStatement(decl);
      const entry: FreeId = { name: node.text, kind: c.kind, declLine, declFrom: lineOf(st.getStart(sf)), declTo: lineOf(st.end - 1), uses: 1, firstUseLine: line };
      if (c.kind === "module-import") {
        entry.module = c.module;
        entry.imported = c.imported;
        if (c.typeOnly) entry.typeOnly = true;
        if (c.module) entry.resolved = resolveSpecifier(c.module, file, exists, paths);
      }
      if (opts.types && c.kind !== "type" && c.kind !== "type-param") {
        try {
          const t = checker.getTypeOfSymbolAtLocation(sym, node);
          entry.type = checker.typeToString(t, undefined, ts.TypeFormatFlags.NoTruncation);
        } catch {
          /* no type */
        }
      }
      bySymbol.set(sym, entry);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  const ids = [...bySymbol.values()].sort((a, b) => a.firstUseLine - b.firstUseLine || a.name.localeCompare(b.name));
  return { file, rev: opts.rev, ranges, ids };
}

function main(argv: string[]): number {
  const pos: string[] = [];
  const o: FreeIdOptions = {};
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--rev") o.rev = argv[++i];
    else if (a === "--json") json = true;
    else if (a === "--types") o.types = true;
    else if (a === "--globals") o.globals = true;
    else if (a === "--declared") o.declared = true;
    else pos.push(a);
  }
  if (pos.length < 2 || !pos.slice(1).every((r) => /^\d+-\d+$/.test(r))) {
    console.error("usage: find-free-ids.ts <file> <from>-<to> [<from>-<to>…] [--rev <rev>] [--json] [--types] [--globals] [--declared]");
    return 64;
  }
  const ranges = pos.slice(1).map((r) => r.split("-").map(Number) as [number, number]);
  const rep = findFreeIds(pos[0], ranges, o);
  if (json) {
    console.log(JSON.stringify(rep, null, 1));
    return 0;
  }
  for (const id of rep.ids) {
    const where = id.kind === "module-import" ? `${id.module}${id.resolved && id.resolved !== id.module ? ` → ${id.resolved}` : ""}${id.imported && id.imported !== id.name ? ` (${id.imported})` : ""}${id.typeOnly ? " [type-only]" : ""}` : id.declLine ? `decl ${id.declLine}` : "";
    console.log(`${id.name.padEnd(28)} ${id.kind.padEnd(13)} ${where}${id.type ? `  : ${id.type}` : ""}`);
  }
  return 0;
}

if (/(^|[\\/])find-free-ids\.ts$/.test(process.argv[1] ?? "")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 70;
  }
}
