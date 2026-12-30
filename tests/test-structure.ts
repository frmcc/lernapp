// @suite structure
// tooling · the structure guards (plan §7.2): placement, naming, imports, client boundary, graph, contracts
/*
 * npm run test:structure — every ST rule of the restructure plan, offline, no DB, no type-check.
 * HARD rules (ST-client, ST-graph, ST-contracts) fail this suite and therefore `npm test`;
 * every other rule prints WARN and exits 0, so hygiene never blocks a hotfix deploy. A finding
 * listed in tests/guards/report.ts › PENDING_DIR prints PENDING instead.
 *
 * Configuration: tests/guards/{domains,client-safe,contracts,key-listeners}.json.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
import {
  CODE_RE,
  ROOT,
  affected,
  allEdges,
  domainOf,
  edgesOf,
  isClientEntry,
  isValueEdge,
  mirrorNotes,
  readText,
  sourceOf,
  trackedFiles,
  type Edge,
} from "./guards/repo-graph";
import { emit, type Finding, type Severity } from "./guards/report";

/* ------------------------------------------------------------------ configuration */
interface Domains {
  vocabulary: string[];
  lib: string[];
  components: string[];
  kebabComponentFiles: string[];
  sharedHooks: string[];
  scriptTags: Record<string, string>;
  notes: string[];
}
interface Contracts {
  routes: string[];
  pages: string[];
  publicFiles: string[];
  rootFiles: string[];
  pinnedPaths: string[];
  npmNames: string[];
}

const GUARDS = path.join(ROOT, "tests", "guards");
const json = <T,>(name: string): T => JSON.parse(readFileSync(path.join(GUARDS, name), "utf8")) as T;
const DOMAINS = json<Domains>("domains.json");
const CLIENT_SAFE: string[] = json<string[]>("client-safe.json");
const CONTRACTS = json<Contracts>("contracts.json");
const KEY_LISTENERS = json<Record<string, number>>("key-listeners.json");

const NEXT_SPECIAL = new Set(["page.tsx", "layout.tsx", "loading.tsx", "error.tsx", "not-found.tsx", "route.ts", "template.tsx", "default.tsx", "global-error.tsx"]);
const NOTE_FILES = new Set(["AGENTS.md", "CLAUDE.md"]);
const PROMPT_SUPPORT = new Set(["quiz-prompts.ts", "grade-prompts.ts", "grade-special-sheet-notes.ts", "chem-prompts.ts", "math-prompts.ts", "psych-prompts.ts"]);
const UI_PACKAGES = ["react", "react-dom", "next/navigation", "next/dynamic", "framer-motion"];
const DENIED_PACKAGES = [
  "@prisma/*",
  "better-sqlite3",
  "@libsql/*",
  "@google-cloud/*",
  "@google/genai",
  "@googleapis/*",
  "googleapis",
  "stripe",
  "web-push",
  "next-auth",
  "next-auth/*",
  "pdf-lib",
  "unpdf",
  "fflate",
  "fast-xml-parser",
  "node-html-parser",
  "child_process",
  "fs",
  "fs/promises",
  "os",
  "path",
  "crypto",
  "node:*",
];
const DENIED_EXCEPTIONS = new Set(["next-auth/react"]);

const REMEDY = {
  app: "move it to src/components/<domain>/ or <segment>/_components/ (docs/INDEX.md › Placement)",
  domains: "use one domain word (tests/guards/domains.json) or add a new domain there + docs/INDEX.md",
  files: "React code goes to src/components or src/hooks; pure code to src/lib",
  imports: "use @/… inside src, ../src/… in tests and scripts",
  client: "server module reached from a client entry; if intended, add the lib file to tests/guards/client-safe.json after checking its imports",
  graph: "cycle or forbidden edge: move the shared code to the lower domain (never edit the rule to pass)",
  names: "pick a distinct basename; never rename an existing one",
  barrels: "import from the defining module; pass values as props",
  agents: "create CLAUDE.md containing @AGENTS.md",
  manifest: "line 1 of the test file is // @suite <alias>; npm run fix:generated writes tests/suites.json and package.json from it (docs/recipes.md R13)",
  contracts: "this path/name is an external contract (docs/INDEX.md); restore it",
  hooks: "a second call creates a second copy of its state and effects: pass the values down as props from the one caller (src/hooks/AGENTS.md)",
  keys: "Escape lives in src/hooks/useEscapeCascade.ts (recipe R16); a new listener needs an entry here and a line in src/components/AGENTS.md",
  folderdata: "move it to src/lib/<domain>/ (docs/INDEX.md › Placement)",
  affected: "node tests/run.mjs --affected regressed: fix tests/guards/repo-graph.ts › affected or › mirrorNotes, never this check",
} as const;

/* ------------------------------------------------------------------ helpers */
const files = trackedFiles();
const fileSetAll = new Set(files);
const srcFiles = files.filter((f) => f.startsWith("src/"));
const codeFiles = files.filter((f) => CODE_RE.test(f));
const edges = allEdges();
const under = (p: string, dir: string): boolean => p.startsWith(`${dir}/`);
const base = (p: string): string => p.slice(p.lastIndexOf("/") + 1);
const dir = (p: string): string => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const sibling = (p: string, name: string): string => (dir(p) ? `${dir(p)}/${name}` : name);

function matchesPackage(pkg: string, pattern: string): boolean {
  if (pattern.endsWith("/*")) return pkg === pattern.slice(0, -2) || pkg.startsWith(pattern.slice(0, -1));
  if (pattern.endsWith(":*")) return pkg.startsWith(pattern.slice(0, -1));
  return pkg === pattern;
}
function deniedPackage(pkg: string): string | null {
  if (DENIED_EXCEPTIONS.has(pkg)) return null;
  return DENIED_PACKAGES.find((d) => matchesPackage(pkg, d)) ?? null;
}
function moduleEdge(e: Edge): boolean {
  return e.kind === "import" || e.kind === "export-from" || e.kind === "dynamic-import" || e.kind === "require" || e.kind === "type-import";
}
function libDomainOf(p: string): string | null {
  if (p === "src/lib/db.ts") return "db";
  if (p === "src/lib/auth.ts") return "auth";
  const rest = p.slice("src/lib/".length);
  const slash = rest.indexOf("/");
  return slash > 0 ? rest.slice(0, slash) : null;
}

const findings: Finding[] = [];
function add(rule: string, p: string, remedy: string, severity: Severity = "SOFT", detail?: string): void {
  findings.push({ rule, path: p, remedy, severity, detail });
}

/* callees of a file, by identifier name */
const callCache = new Map<string, Set<string>>();
function calledNames(file: string): Set<string> {
  let set = callCache.get(file);
  if (set) return set;
  set = new Set<string>();
  const sf = sourceOf(file);
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee)) set.add(callee.text);
      else if (ts.isPropertyAccessExpression(callee)) set.add(callee.name.text);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  callCache.set(file, set);
  return set;
}

/* ------------------------------------------------------------------ ST-app */
function stApp(): void {
  for (const p of srcFiles) {
    if (!under(p, "src/app")) continue;
    const b = base(p);
    if (NOTE_FILES.has(b) || p === "src/app/globals.css" || p === "src/app/favicon.ico" || NEXT_SPECIAL.has(b)) continue;
    if (p.includes("/_components/")) continue;
    if (under(p, "src/app/api")) add("ST-app.api", p, "src/app/api holds only route.ts — move prompt or helper modules to src/lib/<domain>/");
    else add("ST-app", p, REMEDY.app);
  }
  const byDir = new Map<string, Set<string>>();
  for (const p of srcFiles) {
    if (!under(p, "src/app")) continue;
    const d = dir(p);
    if (!byDir.has(d)) byDir.set(d, new Set());
    (byDir.get(d) as Set<string>).add(base(p));
  }
  for (const [d, names] of [...byDir].sort()) {
    if (names.has("page.tsx") && names.has("route.ts")) add("ST-app.pageroute", `${d}/route.ts`, "a segment is either a page or an API route — move the handler to src/app/api/<segment>/route.ts");
  }
  for (const required of ["src/app/layout.tsx", "src/app/not-found.tsx"]) {
    if (!fileSetAll.has(required)) add("ST-app.required", required, "restore this Next special file (it wraps every segment)");
  }
  for (const e of edges) {
    if (!e.to || !e.to.includes("/_components/") || !moduleEdge(e)) continue;
    const segment = dir(dir(e.to));
    if (dir(e.from) === segment || dir(e.from) === dir(e.to)) continue;
    add("ST-app.private", e.from, "_components is private to its route segment — move the shared component to src/components/<domain>/", "SOFT", e.to);
  }
}

/* ------------------------------------------------------------------ ST-domains */
function stDomains(): void {
  for (const p of srcFiles) {
    const b = base(p);
    if (under(p, "src/lib")) {
      const parts = p.slice("src/lib/".length).split("/");
      if (parts.length === 1) {
        if (!NOTE_FILES.has(b) && b !== "db.ts" && b !== "auth.ts") add("ST-domains.lib", p, "src/lib root holds only db.ts and auth.ts — move it into src/lib/<domain>/");
      } else if (!DOMAINS.lib.includes(parts[0])) add("ST-domains.lib", p, REMEDY.domains, "SOFT", `domain ${parts[0]}`);
      else if (parts.length > 2) add("ST-domains.lib", p, "no folder below a domain folder — flatten it into src/lib/<domain>/");
    } else if (under(p, "src/components")) {
      const parts = p.slice("src/components/".length).split("/");
      if (parts.length === 1) {
        if (!NOTE_FILES.has(b)) add("ST-domains.components", p, "every component lives in a domain folder — move it to src/components/<domain>/");
      } else if (!DOMAINS.components.includes(parts[0])) add("ST-domains.components", p, REMEDY.domains, "SOFT", `domain ${parts[0]}`);
      else if (parts.length > 2) add("ST-domains.components", p, "no folder below a domain folder — flatten it into src/components/<domain>/");
    } else if (under(p, "src/hooks")) {
      const parts = p.slice("src/hooks/".length).split("/");
      if (parts.length > 1) add("ST-domains.hooks", p, "src/hooks is flat — no subfolders");
      else if (!NOTE_FILES.has(b) && !/^use[A-Z][A-Za-z0-9]*\.ts$/.test(b)) add("ST-domains.hooks", p, "src/hooks holds only useCamelCase.ts files — pure code goes to src/lib/<domain>/");
    } else if (under(p, "src/styles")) {
      if (!b.endsWith(".css")) add("ST-domains.styles", p, "src/styles holds only .css partials");
    }
    if (under(p, "src/lib/prompts") && p.slice("src/lib/prompts/".length).split("/").length === 1) {
      if (!NOTE_FILES.has(b) && !PROMPT_SUPPORT.has(b) && !/^(quiz|grade)-[a-z0-9-]+\.prompt\.ts$/.test(b)) {
        add("ST-domains.prompts", p, "prompt files are <quiz|grade>-<key>.prompt.ts plus the assemblers and addenda (src/lib/prompts/AGENTS.md)");
      }
    }
  }
}

/* ------------------------------------------------------------------ ST-files */
function isServerComponent(p: string): boolean {
  if ([...calledNames(p)].some((n) => /^use[A-Z]/.test(n))) return false;
  if (edgesOf(p).some((e) => e.to && under(e.to, "src/hooks") && !e.typeOnly)) return false;
  let onProp = false;
  const sf = sourceOf(p);
  const visit = (node: ts.Node): void => {
    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && /^on[A-Z]/.test(node.name.text)) onProp = true;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  return !onProp;
}

function stFiles(): void {
  for (const p of srcFiles) {
    const b = base(p);
    if (/^index\.(ts|tsx|js)$/.test(b)) add("ST-files.index", p, "no barrels: import from the defining module");
    if (under(p, "src/lib") && b.endsWith(".tsx")) add("ST-files.libtsx", p, REMEDY.files);
    if (under(p, "src/hooks") && /^use[A-Z][A-Za-z0-9]*\.ts$/.test(b) && !isClientEntry(p)) add("ST-files.hooks", p, 'every hook starts with "use client"');
    if (under(p, "src/components") && b.endsWith(".tsx") && !isClientEntry(p) && !isServerComponent(p)) {
      add("ST-files.client", p, 'a component that calls a hook or passes an on* prop needs "use client" as its first statement');
    }
    if (b.endsWith(".css") && p !== "src/app/globals.css" && !under(p, "src/styles")) add("ST-files.css", p, "CSS lives in src/app/globals.css or src/styles/");
    const isComponentFile = (under(p, "src/components") && b.endsWith(".tsx")) || (p.includes("/_components/") && b.endsWith(".tsx"));
    if (isComponentFile && !/^[A-Z][A-Za-z0-9]*\.tsx$/.test(b) && !DOMAINS.kebabComponentFiles.includes(b)) {
      add("ST-files.pascal", p, "component files are PascalCase.tsx (grandfathered kebab names are listed in tests/guards/domains.json)");
    }
    const uiScope = (under(p, "src/components") && b.endsWith(".ts")) || under(p, "src/lib");
    if (uiScope) {
      for (const e of edgesOf(p)) {
        if (!e.pkg || e.typeOnly || !isValueEdge(e)) continue;
        const hit = UI_PACKAGES.find((d) => e.pkg === d || (e.pkg as string).startsWith(`${d}/`));
        if (hit) add("ST-files.react", p, REMEDY.files, "SOFT", `value-imports ${hit}`);
      }
    }
  }
}

/* ------------------------------------------------------------------ ST-imports */
function stImports(): void {
  for (const e of edges) {
    if (!moduleEdge(e)) continue;
    if (under(e.from, "src")) {
      if (e.spec.startsWith("../")) add("ST-imports.noParent", e.from, REMEDY.imports, "SOFT", e.spec);
      if (e.spec.startsWith("@/") && !e.to) add("ST-imports.resolve", e.from, "this @/ specifier resolves to no tracked file", "SOFT", e.spec);
    }
    if (e.to && under(e.from, "src/lib") && (under(e.to, "src/app") || under(e.to, "src/components") || under(e.to, "src/hooks"))) {
      add("ST-imports.libNotApp", e.from, "src/lib never imports the app, components or hooks layer — move the shared code into src/lib/<domain>/", "SOFT", e.to);
    }
    if (e.to && under(e.from, "src/hooks") && under(e.to, "src/components") && !e.typeOnly) {
      add("ST-imports.hooksTypeOnly", e.from, "a hook imports components type-only (pass values as props)", "SOFT", e.to);
    }
    if (e.to && under(e.from, "src/app/api") && (under(e.to, "src/components") || under(e.to, "src/hooks"))) {
      add("ST-imports.apiNoUi", e.from, "route handlers never import UI code", "SOFT", e.to);
    }
    if ((under(e.from, "tests") || under(e.from, "scripts")) && e.spec.startsWith("@/")) {
      add("ST-imports.testsRelative", e.from, REMEDY.imports, "SOFT", e.spec);
    }
  }
}

/* ------------------------------------------------------------------ ST-client */
function stClient(): void {
  const roots = srcFiles.filter((f) => CODE_RE.test(f) && isClientEntry(f));
  const keep = (e: Edge): boolean => isValueEdge(e) && !!e.to && under(e.to, "src");
  const parent = new Map<string, string>();
  const seen = new Set<string>(roots);
  const queue = [...roots];
  while (queue.length) {
    const file = queue.shift() as string;
    for (const e of edgesOf(file)) {
      if (!e.to || seen.has(e.to) || !keep(e)) continue;
      seen.add(e.to);
      parent.set(e.to, file);
      queue.push(e.to);
    }
  }
  const chainOf = (file: string): string => {
    const chain = [file];
    let cur = file;
    while (parent.has(cur)) {
      cur = parent.get(cur) as string;
      chain.unshift(cur);
      if (chain.length > 12) break;
    }
    return chain.join(" → ");
  };
  for (const file of [...seen].sort()) {
    if (under(file, "src/lib")) {
      if (file === "src/lib/db.ts" || file === "src/lib/auth.ts" || under(file, "src/lib/prompts")) {
        add("ST-client", file, REMEDY.client, "HARD", chainOf(file));
      } else if (!CLIENT_SAFE.includes(file)) {
        add("ST-client", file, REMEDY.client, "HARD", chainOf(file));
      }
    }
    for (const e of edgesOf(file)) {
      if (!e.pkg || !isValueEdge(e)) continue;
      if (e.kind === "dynamic-import" && e.pkg === "unpdf") continue; // lazy pdf.js chunk, docs/concepts-hall.md
      const denied = deniedPackage(e.pkg);
      if (denied) add("ST-client", file, `${REMEDY.client} (package ${e.pkg})`, "HARD", chainOf(file));
    }
  }
  for (const entry of CLIENT_SAFE) {
    if (!seen.has(entry)) add("ST-client.unused", entry, "no client entry reaches this file any more — drop it from tests/guards/client-safe.json");
  }
}

/* ------------------------------------------------------------------ ST-graph */
function cycleIn(nodes: string[], next: (n: string) => string[]): string[] | null {
  const state = new Map<string, number>();
  const stack: string[] = [];
  let found: string[] | null = null;
  const visit = (n: string): void => {
    if (found) return;
    state.set(n, 1);
    stack.push(n);
    for (const m of next(n)) {
      if (found) break;
      if (!state.has(m)) visit(m);
      else if (state.get(m) === 1) {
        const at = stack.indexOf(m);
        found = [...stack.slice(at), m];
        break;
      }
    }
    stack.pop();
    state.set(n, 2);
  };
  for (const n of nodes) if (!state.has(n) && !found) visit(n);
  return found;
}

function stGraph(): void {
  const srcCode = srcFiles.filter((f) => CODE_RE.test(f));
  const valueTargets = (f: string): string[] => edgesOf(f).filter((e) => isValueEdge(e) && e.to && under(e.to, "src")).map((e) => e.to as string);
  const fileCycle = cycleIn(srcCode, valueTargets);
  if (fileCycle) add("ST-graph.cycle", fileCycle[0], REMEDY.graph, "HARD", fileCycle.join(" → "));

  const domainEdges = new Map<string, Set<string>>();
  const witness = new Map<string, string>();
  for (const f of srcCode) {
    if (!under(f, "src/lib")) continue;
    const from = libDomainOf(f);
    if (!from) continue;
    for (const e of edgesOf(f)) {
      if (!isValueEdge(e) || !e.to || !under(e.to, "src/lib")) continue;
      const to = libDomainOf(e.to);
      if (!to || to === from) continue;
      if (!domainEdges.has(from)) domainEdges.set(from, new Set());
      (domainEdges.get(from) as Set<string>).add(to);
      if (!witness.has(`${from}>${to}`)) witness.set(`${from}>${to}`, f);
    }
  }
  const domainCycle = cycleIn([...domainEdges.keys()].sort(), (d) => [...(domainEdges.get(d) ?? [])].sort());
  if (domainCycle) {
    const file = witness.get(`${domainCycle[0]}>${domainCycle[1]}`) ?? "src/lib";
    add("ST-graph.domains", file, REMEDY.graph, "HARD", domainCycle.join(" → "));
  }

  const FE2_ALLOWED = ["src/lib/prompts/", "src/lib/quiz/", "src/lib/grading/", "src/lib/explainer/", "tests/"];
  for (const f of srcCode.concat(files.filter((p) => under(p, "tests") && CODE_RE.test(p)))) {
    for (const e of edgesOf(f)) {
      if (!isValueEdge(e) || !e.to) continue;
      if (under(f, "src/lib/prompts") && under(e.to, "src/lib") && !under(e.to, "src/lib/prompts")) {
        add("ST-graph.FE1", f, REMEDY.graph, "HARD", e.to);
      }
      if (under(e.to, "src/lib/prompts") && !FE2_ALLOWED.some((a) => f.startsWith(a))) {
        add("ST-graph.FE2", f, REMEDY.graph, "HARD", e.to);
      }
      const fromDomain = under(f, "src/lib") ? libDomainOf(f) : null;
      if (fromDomain && ["ui", "chem"].includes(fromDomain) && under(e.to, "src/lib")) {
        const toDomain = libDomainOf(e.to);
        if (toDomain && toDomain !== fromDomain) add("ST-graph.FE3", f, REMEDY.graph, "HARD", e.to);
      }
      if (under(f, "src/lib") && !under(f, "src/lib/explainer") && under(e.to, "src/lib/explainer")) {
        add("ST-graph.FE4", f, REMEDY.graph, "HARD", e.to);
      }
      if (f === "src/lib/db.ts" && e.to && under(e.to, "src/lib")) add("ST-graph.FE5", f, REMEDY.graph, "HARD", e.to);
      if (f === "src/lib/auth.ts" && e.to && under(e.to, "src/lib") && e.to !== "src/lib/db.ts" && !under(e.to, "src/lib/billing")) {
        add("ST-graph.FE5", f, REMEDY.graph, "HARD", e.to);
      }
    }
  }
}

/* ------------------------------------------------------------------ ST-names */
function stNames(): void {
  const byBase = new Map<string, string[]>();
  for (const p of files) {
    if (!under(p, "src") && !under(p, "tests") && !under(p, "scripts")) continue;
    const b = base(p);
    if (NEXT_SPECIAL.has(b) || NOTE_FILES.has(b)) continue;
    if (!byBase.has(b)) byBase.set(b, []);
    (byBase.get(b) as string[]).push(p);
  }
  for (const [b, list] of [...byBase].sort()) {
    if (list.length < 2) continue;
    for (const p of list.sort()) add("ST-names", p, REMEDY.names, "SOFT", `${b} also at ${list.filter((o) => o !== p).join(", ")}`);
  }
}

/* ------------------------------------------------------------------ ST-barrels */
function stBarrels(): void {
  for (const e of edges) {
    if (e.kind === "export-from" && under(e.from, "src")) add("ST-barrels.reexport", e.from, REMEDY.barrels, "SOFT", e.spec);
    if (e.spec === "server-only" || e.spec === "client-only") add("ST-barrels.sideimport", e.from, "ST-client gives this guarantee offline; the packages break the tsx suites", "SOFT", e.spec);
  }
  for (const p of srcFiles) {
    if (!CODE_RE.test(p)) continue;
    const called = calledNames(p);
    for (const name of ["createContext", "useContext"]) {
      if (called.has(name)) add("ST-barrels.context", p, "React context is a deferred owner decision (docs/decisions.md): pass values as props", "SOFT", name);
    }
  }
}

/* ------------------------------------------------------------------ ST-agents */
function stAgents(): void {
  for (const p of files) {
    const b = base(p);
    if (b === "AGENTS.md") {
      const shim = sibling(p, "CLAUDE.md");
      if (!fileSetAll.has(shim)) add("ST-agents", shim, REMEDY.agents);
      else if (readText(shim) !== "@AGENTS.md\n") add("ST-agents", shim, "CLAUDE.md holds exactly @AGENTS.md (Claude Code does not read AGENTS.md)");
    }
    if (b === "CLAUDE.md") {
      const note = sibling(p, "AGENTS.md");
      if (!fileSetAll.has(note)) add("ST-agents", note, "every CLAUDE.md is the shim of a sibling AGENTS.md");
    }
    if (b === "GEMINI.md" || b === ".cursorrules" || p.startsWith(".agents/") || p.startsWith(".claude/rules/")) {
      add("ST-agents", p, "this repo carries AGENTS.md + CLAUDE.md pairs only (docs/decisions.md X20)");
    }
  }
  const root = fileSetAll.has("AGENTS.md") ? readText("AGENTS.md") : "";
  if (!root.startsWith("<!-- BEGIN:nextjs-agent-rules -->") || !root.includes("<!-- END:nextjs-agent-rules -->")) {
    add("ST-agents", "AGENTS.md", "the framework block of create-next-app stays at the top (node_modules/next/dist/docs)");
  }
  for (const d of DOMAINS.notes) {
    const note = `${d}/AGENTS.md`;
    if (!fileSetAll.has(note)) add("ST-agents", note, "this directory holds non-derivable invariants and needs its note pair (plan §6.3)");
  }
}

/* ------------------------------------------------------------------ ST-manifest */
interface SuiteEntry {
  alias: string;
  files?: string[];
  textPins?: string[];
  needs?: string[];
  timing?: boolean;
  group?: string;
}

function stManifest(): void {
  const manifestPath = "tests/suites.json";
  const pkgPath = "package.json";
  const doc = JSON.parse(readText(manifestPath)) as { suites?: SuiteEntry[] };
  const suites = doc.suites ?? [];
  const seen = new Set<string>();
  const NEEDS = new Set(["prisma-cli", "python3", "script", "base64", "grep"]);
  const owner = new Map<string, string[]>();
  for (const s of suites) {
    if (seen.has(s.alias)) add("ST-manifest", manifestPath, REMEDY.manifest, "SOFT", `duplicate alias ${s.alias}`);
    seen.add(s.alias);
    for (const f of s.files ?? []) {
      if (!fileSetAll.has(f)) add("ST-manifest", manifestPath, REMEDY.manifest, "SOFT", `${s.alias}: ${f} does not exist`);
      if (!owner.has(f)) owner.set(f, []);
      (owner.get(f) as string[]).push(s.alias);
    }
    for (const t of s.textPins ?? []) if (!fileSetAll.has(t)) add("ST-manifest", manifestPath, REMEDY.manifest, "SOFT", `${s.alias}: textPin ${t} does not exist`);
    for (const n of s.needs ?? []) if (!NEEDS.has(n)) add("ST-manifest", manifestPath, REMEDY.manifest, "SOFT", `${s.alias}: unknown need ${n}`);
  }
  for (const f of files) {
    if (!/^tests\/test-.*\.ts$/.test(f)) continue;
    const aliases = owner.get(f) ?? [];
    if (aliases.length !== 1) {
      add("ST-manifest", f, REMEDY.manifest, "SOFT", aliases.length ? `listed by ${aliases.join(", ")}` : "listed by no suite");
      continue;
    }
    const first = readText(f).split("\n")[0];
    if (first !== `// @suite ${aliases[0]}`) add("ST-manifest", f, REMEDY.manifest, "SOFT", `line 1 is "${first}", expected "// @suite ${aliases[0]}"`);
  }
  const pkg = JSON.parse(readText(pkgPath)) as { scripts?: Record<string, string> };
  const scripts = pkg.scripts ?? {};
  const keys = Object.keys(scripts).filter((k) => k.startsWith("test:")).map((k) => k.slice("test:".length));
  const expected = new Set([...seen, "strict"]);
  for (const k of keys) if (!expected.has(k)) add("ST-manifest", pkgPath, REMEDY.manifest, "SOFT", `test:${k} has no suite in the manifest`);
  for (const alias of expected) if (!keys.includes(alias)) add("ST-manifest", pkgPath, REMEDY.manifest, "SOFT", `test:${alias} is missing`);
  for (const s of suites) {
    const want = (s.files ?? []).map((f) => `tsx ${f}`).join(" && ");
    const have = scripts[`test:${s.alias}`];
    if (have !== undefined && have !== want) add("ST-manifest", pkgPath, REMEDY.manifest, "SOFT", `test:${s.alias} is "${have}", expected "${want}"`);
  }
  if (scripts.test !== "node tests/run.mjs") add("ST-manifest", pkgPath, REMEDY.manifest, "SOFT", 'test is not "node tests/run.mjs"');
  if (scripts["test:strict"] !== "node tests/run.mjs --strict") add("ST-manifest", pkgPath, REMEDY.manifest, "SOFT", 'test:strict is not "node tests/run.mjs --strict"');
}

/* ------------------------------------------------------------------ ST-contracts */
function stContracts(): void {
  const pkg = JSON.parse(readText("package.json")) as { scripts?: Record<string, string> };
  const scripts = pkg.scripts ?? {};
  for (const p of [...CONTRACTS.routes, ...CONTRACTS.pages, ...CONTRACTS.publicFiles, ...CONTRACTS.rootFiles, ...CONTRACTS.pinnedPaths]) {
    if (!fileSetAll.has(p) && !files.some((f) => f.startsWith(p))) add("ST-contracts", p, REMEDY.contracts, "HARD");
  }
  for (const name of CONTRACTS.npmNames) {
    if (!(name in scripts)) add("ST-contracts", "package.json", REMEDY.contracts, "HARD", `npm run ${name}`);
  }
}

/* ------------------------------------------------------------------ ST-hooks */
function stHooks(): void {
  const hookFiles = srcFiles.filter((f) => under(f, "src/hooks") && f.endsWith(".ts"));
  for (const hookFile of hookFiles) {
    const sf = sourceOf(hookFile);
    const exported: string[] = [];
    for (const st of sf.statements) {
      const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) ?? [] : [];
      if (!mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
      if (ts.isFunctionDeclaration(st) && st.name && /^use[A-Z]/.test(st.name.text)) exported.push(st.name.text);
      if (ts.isVariableStatement(st)) {
        for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name) && /^use[A-Z]/.test(d.name.text)) exported.push(d.name.text);
      }
    }
    for (const name of exported) {
      if (DOMAINS.sharedHooks.includes(name)) continue;
      const callers = srcFiles.filter((f) => f !== hookFile && CODE_RE.test(f) && calledNames(f).has(name));
      if (callers.length !== 1) add("ST-hooks", hookFile, REMEDY.hooks, "SOFT", `${name} called in ${callers.length ? callers.join(", ") : "no file"}`);
    }
  }
}

/* ------------------------------------------------------------------ ST-keys */
function keyListenerCount(file: string): number {
  let count = 0;
  const sf = sourceOf(file);
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "addEventListener" &&
      ts.isIdentifier(node.expression.expression) &&
      (node.expression.expression.text === "document" || node.expression.expression.text === "window")
    ) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteralLike(arg) && arg.text === "keydown") count++;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  return count;
}

function stKeys(): void {
  for (const p of codeFiles) {
    if (!under(p, "src")) continue;
    const count = keyListenerCount(p);
    const allowed = KEY_LISTENERS[p] ?? 0;
    if (count > allowed) add("ST-keys", p, REMEDY.keys, "SOFT", `${count} keydown listener(s), allowed ${allowed}`);
  }
}

/* ------------------------------------------------------------------ ST-folderdata */
function stFolderdata(): void {
  for (const p of srcFiles) {
    if (!under(p, "src/components") || !p.endsWith(".ts")) continue;
    const parts = p.slice("src/components/".length).split("/");
    if (parts.length !== 2) continue;
    for (const e of edges) {
      if (e.to !== p || !moduleEdge(e)) continue;
      if (dir(e.from) === dir(p)) continue;
      add("ST-folderdata", p, REMEDY.folderdata, "SOFT", `imported by ${e.from}`);
    }
  }
}

/* ------------------------------------------------------------------ ST-affected */
/**
 * Self-checks of what `node tests/run.mjs --affected <path>` prints, each recomputed here from
 * the manifest and the edges rather than read back from the runner:
 * (a) every note holding a Mirrors row is listed for each side's file;
 * (b) textPins and files read as text are direct dependencies — a file that a pinned file
 *     imports is not listed unless the suite reaches it itself (e.g. `reading` pins
 *     src/app/page.tsx, not the client graph under it);
 * (c) a suite is listed for every src module its files import directly, and for every view or
 *     hook of the same domain that imports such a module directly (e.g. UniSchedule.tsx →
 *     src/lib/uni/uni-schedule.ts → `unischedule`).
 */
function stAffected(): void {
  for (const note of files.filter((f) => base(f) === "AGENTS.md")) {
    let inside = false;
    for (const line of readText(note).split("\n")) {
      if (/^#{1,6}\s/.test(line)) {
        inside = /^##\s+Mirrors\s*$/.test(line);
        continue;
      }
      if (!inside || !/^-\s+(=ext|=|~)\s/.test(line)) continue;
      for (const m of line.matchAll(/`([^`›\s]+)\s*›/g)) {
        if (fileSetAll.has(m[1]) && !mirrorNotes([m[1]]).includes(note)) add("ST-affected", m[1], REMEDY.affected, "SOFT", `(a) does not list ${note}, which holds its Mirrors row`);
      }
    }
  }
  const manifest = JSON.parse(readText("tests/suites.json")) as { suites?: SuiteEntry[] };
  const byFile = new Map<string, string[]>();
  const memo = (p: string): string[] => {
    let list = byFile.get(p);
    if (!list) byFile.set(p, (list = affected([p])));
    return list;
  };
  for (const suite of manifest.suites ?? []) {
    const own = (suite.files ?? []).filter((f) => fileSetAll.has(f));
    const reach = new Set(own);
    const queue = [...own];
    while (queue.length) {
      const f = queue.shift() as string;
      for (const e of edgesOf(f)) {
        if (!e.to || !moduleEdge(e) || reach.has(e.to)) continue;
        reach.add(e.to);
        queue.push(e.to);
      }
    }
    const text = new Set((suite.textPins ?? []).filter((p) => fileSetAll.has(p)));
    for (const f of reach) for (const e of edgesOf(f)) if (e.to && !moduleEdge(e) && fileSetAll.has(e.to)) text.add(e.to);
    const direct = new Set(own.flatMap((f) => edgesOf(f).filter((e) => e.to && moduleEdge(e) && e.to.startsWith("src/")).map((e) => e.to as string)));
    const viewOf = (v: string): boolean => {
      const d = domainOf(v);
      return !!d && edgesOf(v).some((e) => e.to && moduleEdge(e) && direct.has(e.to) && domainOf(e.to) === d);
    };
    for (const t of text) {
      if (!memo(t).includes(suite.alias)) add("ST-affected", t, REMEDY.affected, "SOFT", `(b) suite ${suite.alias} reads it as text but is not listed`);
      for (const e of edgesOf(t)) {
        if (!e.to || !moduleEdge(e) || reach.has(e.to) || text.has(e.to) || viewOf(e.to)) continue;
        if (memo(e.to).includes(suite.alias)) add("ST-affected", e.to, REMEDY.affected, "SOFT", `(b) suite ${suite.alias} is listed only because its text pin ${t} imports this file`);
      }
    }
    for (const m of direct) {
      if (!memo(m).includes(suite.alias)) add("ST-affected", m, REMEDY.affected, "SOFT", `(c) suite ${suite.alias} imports it directly but is not listed`);
    }
    for (const v of srcFiles) {
      if (!(under(v, "src/components") || under(v, "src/hooks")) || !viewOf(v)) continue;
      if (!memo(v).includes(suite.alias)) add("ST-affected", v, REMEDY.affected, "SOFT", `(c) suite ${suite.alias} tests the ${domainOf(v)} logic this file imports directly, but is not listed`);
    }
  }
}

/* ------------------------------------------------------------------ run */
export function collect(): Finding[] {
  findings.length = 0;
  stApp();
  stDomains();
  stFiles();
  stImports();
  stClient();
  stGraph();
  stNames();
  stBarrels();
  stAgents();
  stManifest();
  stContracts();
  stHooks();
  stKeys();
  stFolderdata();
  stAffected();
  return findings;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = collect();
  console.log(`structure: ${files.length} files, ${codeFiles.length} code files, ${edges.length} edges`);
  process.exitCode = emit(result, "structure");
}
