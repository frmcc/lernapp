// tooling · compare the export surface (name, value/type kind, declared type text) of baseline modules with the union of candidate modules
/*
 * Usage (repo root = cwd = candidate):
 *   tsx compare-exports.ts --dump <module…> [--out <dir>]
 *       → <dir>/<module path>.json per module (stdout JSON when --out is absent)
 *   tsx compare-exports.ts <baseline module…> -- <candidate module…>
 *       [--base-dir <dir> | --base-json <dir>] [--maps <move-map.json>,…] [--name-kind]
 *
 * Baseline exports come from a TypeScript program in --base-dir (a checkout of the
 * baseline, e.g. BASE_DIR), or from --base-json dumps (REF/exports). Candidate exports:
 * a program over the candidate modules in cwd. PASS when every baseline export exists
 * in the candidate union with the identical kind (value | type | both) and, for values,
 * the identical checker type text (typeToString, NoTruncation; `import("…")` paths made
 * repo-relative and mapped through --maps). Extra candidate exports are listed.
 * --name-kind compares name and kind only: for a split where a literal-typed constant
 * becomes a property of an object literal, its declared type widens (`"…"` → `string`)
 * without any value changing, and `npx tsc --noEmit` is the type oracle instead (plan
 * §3.5 F5 SF). It never relaxes the kind or the presence of an export.
 * Exit 0 PASS, 1 FAIL.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";

export interface ExportEntry {
  name: string;
  kind: "value" | "type" | "both";
  type?: string;
}
export type ExportDump = Record<string, ExportEntry[]>;

function compilerOptionsFor(root: string): ts.CompilerOptions {
  const cfgPath = path.join(root, "tsconfig.json");
  let options: ts.CompilerOptions = {};
  if (fs.existsSync(cfgPath)) {
    const cfg = ts.parseConfigFileTextToJson(cfgPath, fs.readFileSync(cfgPath, "utf8")).config ?? {};
    options = ts.convertCompilerOptionsFromJson(cfg.compilerOptions ?? {}, root).options;
  }
  options = { ...options, noEmit: true, incremental: false, tsBuildInfoFile: undefined };
  if (options.paths && !options.baseUrl) options.baseUrl = root;
  return options;
}

export function dumpExports(root: string, modules: string[], maps: Map<string, string> = new Map()): ExportDump {
  const abs = modules.map((m) => path.resolve(root, m));
  const program = ts.createProgram({ rootNames: abs, options: compilerOptionsFor(root) });
  const checker = program.getTypeChecker();
  const realRoot = fs.realpathSync(root);
  const cleanType = (s: string) =>
    s.replace(/import\("([^"]+)"\)/g, (_m, p: string) => {
      let rel = p;
      for (const r of [root, realRoot]) if (rel.startsWith(`${r}/`)) rel = rel.slice(r.length + 1);
      const withExt = [".ts", ".tsx", ".d.ts", ""].map((e) => `${rel}${e}`).find((c) => maps.has(c));
      if (withExt) rel = (maps.get(withExt) as string).replace(/\.(d\.ts|tsx?|m?js)$/, "");
      return `import("${rel}")`;
    });
  const out: ExportDump = {};
  modules.forEach((m, i) => {
    const sf = program.getSourceFile(abs[i]);
    if (!sf) throw new Error(`cannot load ${m} in ${root}`);
    const modSym = checker.getSymbolAtLocation(sf);
    const entries: ExportEntry[] = [];
    if (modSym) {
      for (const exp of checker.getExportsOfModule(modSym)) {
        const target = exp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exp) : exp;
        const isValue = (target.flags & ts.SymbolFlags.Value) !== 0;
        const isType = (target.flags & ts.SymbolFlags.Type) !== 0;
        const kind: ExportEntry["kind"] = isValue && isType ? "both" : isValue ? "value" : "type";
        const e: ExportEntry = { name: exp.name, kind };
        if (isValue) {
          const decl = target.valueDeclaration ?? target.declarations?.[0];
          if (decl) e.type = cleanType(checker.typeToString(checker.getTypeOfSymbolAtLocation(target, decl), undefined, ts.TypeFormatFlags.NoTruncation));
        }
        entries.push(e);
      }
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    out[m] = entries;
  });
  return out;
}

export function loadMaps(files: string[], cwd = process.cwd()): Map<string, string> {
  const m = new Map<string, string>();
  for (const f of files) for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(path.resolve(cwd, f), "utf8")) as Record<string, string>)) m.set(k, v);
  return m;
}

export function compareExports(baseline: ExportDump, candidate: ExportDump, opts: { nameKind?: boolean } = {}): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const cand = new Map<string, ExportEntry[]>();
  for (const [mod, entries] of Object.entries(candidate)) for (const e of entries) cand.set(e.name, [...(cand.get(e.name) ?? []), { ...e, name: `${e.name}@${mod}` }]);
  const baseNames = new Set<string>();
  let n = 0;
  for (const [mod, entries] of Object.entries(baseline)) {
    for (const e of entries) {
      n++;
      baseNames.add(e.name);
      const cs = cand.get(e.name) ?? [];
      if (cs.length === 0) {
        ok = false;
        lines.push(`FAIL missing export ${e.name} (${e.kind}) of ${mod}`);
        continue;
      }
      const same = cs.find((c) => c.kind === e.kind && (e.kind === "type" || opts.nameKind || c.type === e.type));
      if (!same) {
        ok = false;
        const c = cs[0];
        lines.push(c.kind !== e.kind ? `FAIL ${e.name} of ${mod}: kind ${e.kind} → ${c.kind} (${c.name})` : `FAIL ${e.name} of ${mod}: type changed\n     baseline:  ${e.type}\n     candidate: ${c.type} (${c.name})`);
      }
    }
  }
  const extra = [...cand.keys()].filter((k) => !baseNames.has(k)).sort();
  lines.push(`${ok ? "SF PASS" : "SF FAIL"}: ${n} baseline exports checked${opts.nameKind ? " (name + kind only, --name-kind)" : ""}; extra candidate exports: ${extra.length ? extra.join(", ") : "none"}`);
  return { ok, lines };
}

function main(argv: string[]): number {
  let out: string | undefined;
  let baseDir: string | undefined;
  let baseJson: string | undefined;
  let maps: string[] = [];
  let dump = false;
  let nameKind = false;
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dump") dump = true;
    else if (a === "--name-kind") nameKind = true;
    else if (a === "--out") out = argv[++i];
    else if (a === "--base-dir") baseDir = argv[++i];
    else if (a === "--base-json") baseJson = argv[++i];
    else if (a === "--maps") maps = argv[++i].split(",");
    else pos.push(a);
  }
  const cwd = process.cwd();
  if (dump) {
    const d = dumpExports(cwd, pos);
    if (!out) {
      console.log(JSON.stringify(d, null, 1));
      return 0;
    }
    for (const [m, entries] of Object.entries(d)) {
      const p = path.join(out, `${m}.json`);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, `${JSON.stringify(entries, null, 1)}\n`);
    }
    console.log(`wrote ${Object.keys(d).length} export dump(s) to ${out}`);
    return 0;
  }
  const sep = pos.indexOf("--");
  if (sep < 1 || sep === pos.length - 1 || (!baseDir && !baseJson)) {
    console.error("usage: compare-exports.ts --dump <module…> [--out <dir>] | <baseline module…> -- <candidate module…> (--base-dir <dir> | --base-json <dir>) [--maps a.json,…] [--name-kind]");
    return 64;
  }
  const baseMods = pos.slice(0, sep);
  const candMods = pos.slice(sep + 1);
  const mapTable = loadMaps(maps, cwd);
  let baseline: ExportDump;
  if (baseJson) {
    baseline = {};
    for (const m of baseMods) {
      const entries = JSON.parse(fs.readFileSync(path.join(baseJson, `${m}.json`), "utf8")) as ExportEntry[];
      baseline[m] = entries.map((e) => ({ ...e, type: e.type?.replace(/import\("([^"]+)"\)/g, (_x, p: string) => {
        const hit = [".ts", ".tsx", ".d.ts", ""].map((x) => `${p}${x}`).find((c) => mapTable.has(c));
        return `import("${hit ? (mapTable.get(hit) as string).replace(/\.(d\.ts|tsx?|m?js)$/, "") : p}")`;
      }) }));
    }
  } else baseline = dumpExports(path.resolve(baseDir as string), baseMods, mapTable);
  const candidate = dumpExports(cwd, candMods);
  const res = compareExports(baseline, candidate, { nameKind });
  for (const l of res.lines) console.log(l);
  return res.ok ? 0 : 1;
}

if (/(^|[\\/])compare-exports\.ts$/.test(process.argv[1] ?? "")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 70;
  }
}
