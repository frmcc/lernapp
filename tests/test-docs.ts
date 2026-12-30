// @suite docs
// tooling · the documentation guards (plan §7.3): paths, anchors, mirrors, budgets and markers
/*
 * npm run test:docs — every DC rule, all SOFT: a finding prints WARN and the suite exits 0, so a
 * stale sentence never blocks a hotfix deploy. tests/run.mjs --strict=all turns them into failures.
 *
 * Scope: every tracked *.md outside docs/archive/ and docs/map/ (notes, README, the deep-dive docs),
 * plus the COMMENTS of src/, tests/ and scripts/ where a rule says so — never string literals.
 *
 * DC-paths        a backticked path or link target in Markdown that no tracked file answers
 * DC-anchors      a `path › symbol` reference whose file does not declare that symbol
 * DC-mirrors      a note's Mirrors row that is malformed or has a side its kind cannot compare;
 *                 DC-mirror-drift: its sides disagree (= every side's value, =ext every side's extensions)
 * DC-budget       a note, a note chain or a named doc over its character budget (a note's Mirrors
 *                 rows are not counted: see proseOf)
 * DC-linenums.md  a file:line reference in Markdown  ·  DC-linenums.code: the same in a comment
 * DC-comment-paths a repository path in a comment that resolves to nothing
 * DC-npm          an npm script or a suite alias that does not exist
 * DC-markers      an archive file without its "Historical —" line, a map without its banner
 *
 * Deleted 2026-11-30, both walls without a reason of their own: DC-bare-client-refs (a comment that said
 * „in DashboardClient“ in prose instead of an anchor — the file is never renamed, so the words cannot rot) and
 * the line caps beside the character caps (110 lines for the root note, 60 for a nested one: how a paragraph
 * is wrapped decided when they bit, and three notes sat 4–6 lines under them with characters to spare).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
import { CODE_RE, readText, sourceOf, trackedFiles } from "./guards/repo-graph";
import { emit, type Finding } from "./guards/report";

/* ------------------------------------------------------------------ configuration */
const ROOT_NOTE = "AGENTS.md";
/**
 * THE BUDGETS, and what they are for. A note is loaded into every session that works below it, and a long one buries
 * its own rules. A budget is the moment someone asks „is all of this still what the code cannot tell a reader?“ and
 * moves the oldest or most derivable block one level down. It is NOT a reason to compress a sentence or to leave a
 * fact out, and it should bite rarely: a budget that is always nearly full is paid on every change, the opposite of
 * a signal.
 *
 * [owner, 2026-11-19] On that day 13 of 21 notes and all four named docs sat within 100 characters of their caps, so
 * every change paid for its sentence by trimming someone else's, and one decision was left out of the log for lack of
 * room. Three rules since:
 *  1. Only PROSE is budgeted. A note's `## Mirrors` section is co-change data this suite reads by machine
 *     (DC-mirrors) — no rewording shortens a list of anchors. `proseOf` leaves it out of every count, the chain's too.
 *  2. A full note or doc makes room by moving its oldest or most derivable block ONE LEVEL DOWN, whole:
 *     note → its deep-dive doc → `docs/archive/`, a pointer left behind (REMEDY.budget). This rule is what keeps the
 *     notes orderly over years; the numbers below only decide how often it is asked.
 *  3. A cap is raised by hand, here, with the date and the reason.
 *
 * [owner, 2026-11-30: „I will only be working in this with frontier AI … I want it to be perfect to work with for a
 * long time; when I want to add features it just keeps on being really orderly but not restrictive or too strict“]
 * One resize for growth, and fewer numbers. Eleven days after the raises of 2026-11-19 the root sat at 98 %, four
 * notes at 92–93 % and the decisions log 4 characters under its cap: caps cut in 2026-09 (plan §6.3) for a smaller
 * app were being met by every second change. So:
 *  - ONE cap for every nested note, where thirteen notes had a number of their own (1,200 … 3,500), none with a
 *    reason beside it;
 *  - the root is sized for what an agent that is given ONLY the root needs: its per-folder note rows and the domain
 *    words were cut that morning to fit 6,500 and came back the same day;
 *  - the decisions log gets room for about ten more entries before its next move to the archive, the index for
 *    the rows of a few new domains.
 * The next time a cap is met, rule 2 comes first.
 */
/** The one note every session loads. */
const ROOT_CHARS = 10_000;
/** Every nested note. */
const NOTE_CHARS = 5_000;
/** What a session deep in a folder has loaded in all: the root, its layer note, its domain note. */
const CHAIN_CHARS = 18_000;
/** Reference docs read on demand; a doc without a row has only the size guard's cap (scripts/size-ratchet.ts). */
const DOC_CAPS: Record<string, number> = {
  "docs/INDEX.md": 14_000,
  "docs/glossary.md": 7_000,
  "docs/recipes.md": 26_000,
  "docs/decisions.md": 20_000,
};
const MAP_BANNER = "<!-- generated by npm run map — do not edit; grep it, do not read it whole -->";
const ARCHIVE_MARKER = "Historical —";

const PATH_PREFIXES = ["src/", "tests/", "scripts/", "prisma/", "docs/", "public/"];
const COMMENT_PREFIXES = ["src/", "tests/", "scripts/", "docs/", "prisma/"];
const SHORT_PATH_EXT = /\.(ts|tsx|mjs|cjs|js|json|md|css|sh|prisma|sql)$/;
const WHITELISTED = ["node_modules/next/dist/docs/"];
const LINENUM_RE = /\b[\w.-]+\.(ts|tsx|mjs|js|md|prisma|css|sh):\d+/;

const REMEDY = {
  paths: "name a path that exists, or drop the claim (docs/INDEX.md › Placement)",
  shortPath: "write the full repo-relative path",
  anchors: "update the anchor to the symbol's new home (never delete the row to pass)",
  mirrors: "a Mirrors row is `- <=|=ext|~> <side> ↔ <side>`, every side a path › symbol reference",
  drift: "change every side of the row to the same value, or record the difference by making the row kind ~",
  unchecked: "an = side must be a code constant and an =ext side must list file extensions: fix the side, or make the row ~ and pin the value in a suite",
  budget: "make room, do not squeeze: move the oldest or most derivable block one level down WHOLE (note → its deep-dive doc → docs/archive/), leave a pointer, then write the new fact in full — never reword to fit, never leave the fact out (tests/test-docs.ts › NOTE_CHARS)",
  linenums: "line numbers rot: cite `path › symbol` instead",
  commentPaths: "point the comment at a path that exists",
  npm: "name a script that exists in package.json (or add it)",
  markers: "generated and archived files carry their first line unchanged",
} as const;

/* ------------------------------------------------------------------ inputs */
const files = trackedFiles();
const fileSet = new Set(files);
const dirSet = new Set<string>();
for (const p of files) {
  const parts = p.split("/");
  for (let i = 1; i < parts.length; i++) dirSet.add(parts.slice(0, i).join("/"));
}
const markdown = files.filter((p) => p.endsWith(".md") && !p.startsWith("docs/archive/") && !p.startsWith("docs/map/"));
const notes = files.filter((p) => p === ROOT_NOTE || p.endsWith("/AGENTS.md"));
const codeFiles = files.filter((p) => CODE_RE.test(p) && (p.startsWith("src/") || p.startsWith("tests/") || p.startsWith("scripts/")));

const findings: Finding[] = [];
const add = (rule: string, p: string, remedy: string, detail?: string): void => {
  findings.push({ rule, path: p, remedy, severity: "SOFT", detail });
};

/* ------------------------------------------------------------------ path resolution */
function expandBraces(token: string): string[] {
  const m = /\{([^{}]*)\}/.exec(token);
  if (!m) return [token];
  return m[1].split(",").flatMap((choice) => expandBraces(`${token.slice(0, m.index)}${choice}${token.slice(m.index + m[0].length)}`));
}

function globRe(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.split("**").join("\0").split("*").join("[^/]*").split("\0").join(".*")}$`);
}

const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs"];

/** True when a repo-relative token names at least one tracked file or an existing directory. */
function resolves(token: string): boolean {
  for (const variant of expandBraces(token)) {
    const clean = variant.replace(/\/+$/, "");
    if (fileSet.has(clean) || dirSet.has(clean)) return true;
    if (EXTENSIONS.some((ext) => fileSet.has(clean + ext))) return true;
    if (variant.includes("*")) {
      const re = globRe(clean);
      if (files.some((f) => re.test(f))) return true;
    }
  }
  return false;
}

const isRepoRelative = (token: string): boolean => PATH_PREFIXES.some((d) => token.startsWith(d)) || (fileSet.has(token) && !token.includes("/"));

/* ------------------------------------------------------------------ comments */
interface Comment {
  file: string;
  text: string;
  line: number;
}

const commentCache = new Map<string, Comment[]>();
function commentsOf(rel: string): Comment[] {
  const cached = commentCache.get(rel);
  if (cached) return cached;
  const sf = sourceOf(rel);
  const text = sf.getFullText();
  const ranges = new Map<number, ts.CommentRange>();
  const at = (pos: number, trailing = false): void => {
    for (const r of (trailing ? ts.getTrailingCommentRanges(text, pos) : ts.getLeadingCommentRanges(text, pos)) ?? []) ranges.set(r.pos, r);
  };
  const visit = (node: ts.Node): void => {
    at(node.getFullStart());
    at(node.getEnd(), true);
    if (ts.isJsxExpression(node) && !node.expression) {
      const inner = text.slice(node.getStart(sf) + 1, node.getEnd() - 1);
      const start = node.getStart(sf) + 1 + (inner.length - inner.trimStart().length);
      if (inner.trim().startsWith("/*")) ranges.set(start, { pos: start, end: start + inner.trim().length, kind: ts.SyntaxKind.MultiLineCommentTrivia, hasTrailingNewLine: false });
    }
    node.forEachChild(visit);
  };
  visit(sf);
  at(sf.endOfFileToken.getFullStart());
  const out = [...ranges.values()]
    .sort((a, b) => a.pos - b.pos)
    .map((r) => ({ file: rel, text: text.slice(r.pos, r.end), line: sf.getLineAndCharacterOfPosition(r.pos).line + 1 }));
  commentCache.set(rel, out);
  return out;
}

/* ------------------------------------------------------------------ declarations */
const declCache = new Map<string, Set<string>>();
function declaredSymbols(rel: string): Set<string> {
  const cached = declCache.get(rel);
  if (cached) return cached;
  const out = new Set<string>();
  const addName = (name: ts.BindingName | ts.PropertyName | undefined): void => {
    if (!name) return;
    if (ts.isIdentifier(name)) out.add(name.text);
    else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) for (const el of name.elements) if (ts.isBindingElement(el)) addName(el.name);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) addName(node.name);
    else if (ts.isVariableDeclaration(node)) addName(node.name);
    node.forEachChild(visit);
  };
  visit(sourceOf(rel));
  declCache.set(rel, out);
  return out;
}

const PRINTER = ts.createPrinter({ removeComments: true });
function initializerText(rel: string, symbol: string): string | null {
  let found: string | null = null;
  const visit = (node: ts.Node): void => {
    if (found === null && ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === symbol && node.initializer) {
      found = PRINTER.printNode(ts.EmitHint.Unspecified, node.initializer, sourceOf(rel)).replace(/\s+/g, "");
    }
    node.forEachChild(visit);
  };
  visit(sourceOf(rel));
  return found;
}

const EXTENSION_WORDS = new Set(["pdf", "docx", "doc", "xlsx", "xls", "csv", "txt", "pptx", "ppt", "md", "epub", "rtf", "odt", "png", "jpg", "jpeg"]);
const extensionWords = (text: string): Set<string> => new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => EXTENSION_WORDS.has(w)));

/** A symbol side of an `=ext` row: an array of strings (`".pdf"` or `"PDF"`, `as const` allowed) or one string. */
function extensionSet(rel: string, symbol: string): Set<string> | null {
  let out: Set<string> | null = null;
  const visit = (node: ts.Node): void => {
    if (out === null && ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === symbol && node.initializer) {
      let init: ts.Expression = node.initializer;
      while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init) || ts.isTypeAssertionExpression(init)) init = init.expression;
      if (ts.isArrayLiteralExpression(init)) {
        const set = new Set<string>();
        for (const el of init.elements) if (ts.isStringLiteralLike(el)) set.add(el.text.replace(/^\./, "").toLowerCase());
        out = set;
      } else if (ts.isStringLiteralLike(init)) {
        out = extensionWords(init.text);
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceOf(rel));
  return out;
}

/**
 * A literal side of an `=ext` row: the extension words of the WHOLE string that holds the anchored
 * text — a string literal, a template's static parts or JSX text in a code file, the line in any
 * other file — so an extension added next to the anchored words (`".pdf,…,.txt,.pptx"`) still
 * drifts. One set per holder; null when no holder contains the literal.
 */
function literalExtensionSets(rel: string, literal: string): Set<string>[] | null {
  const holders: string[] = [];
  if (CODE_RE.test(rel)) {
    const visit = (node: ts.Node): void => {
      let text: string | null = null;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) text = node.text;
      else if (ts.isTemplateExpression(node)) text = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join("\0");
      if (text !== null && text.includes(literal)) holders.push(text);
      node.forEachChild(visit);
    };
    visit(sourceOf(rel));
  } else {
    for (const line of readText(rel).split("\n")) if (line.includes(literal)) holders.push(line);
  }
  return holders.length ? holders.map(extensionWords) : null;
}

/* ------------------------------------------------------------------ anchors */
interface Anchor {
  file: string;
  target: string;
  symbol: string;
  literal: boolean;
}

const ANCHOR_RE = /([`'"]?)([A-Za-z0-9_@./#[\]-]+)\1\s*›\s*(?:"([^"]+)"|«([^»]+)»|`([^`]+)`|([A-Za-z_$][A-Za-z0-9_$]*))/g;

function anchorsIn(file: string, text: string): Anchor[] {
  const out: Anchor[] = [];
  for (const m of text.matchAll(ANCHOR_RE)) {
    const target = m[2].replace(/^\.\//, "").split("#")[0];
    if (!isRepoRelative(target)) continue;
    const literal = m[3] ?? m[4];
    out.push({ file, target, symbol: literal ?? m[5] ?? m[6] ?? "", literal: literal !== undefined });
  }
  return out.filter((a) => a.symbol);
}

function anchorProblem(a: Anchor): string | null {
  if (!fileSet.has(a.target)) return `${a.target} is not a tracked file`;
  const text = readText(a.target);
  if (a.literal) return text.includes(a.symbol) ? null : `${a.target} does not contain "${a.symbol}"`;
  if (a.target.endsWith(".md")) return text.split("\n").some((l) => l.startsWith("#") && l.includes(a.symbol)) ? null : `${a.target} has no heading naming ${a.symbol}`;
  if (a.target.endsWith(".prisma")) return new RegExp(`^\\s*(model|enum)\\s+${a.symbol}\\b`, "m").test(text) ? null : `${a.target} declares no model or enum ${a.symbol}`;
  if (a.target.endsWith(".sh")) return new RegExp(`^\\s*(export\\s+)?${a.symbol}=`, "m").test(text) ? null : `${a.target} has no line ${a.symbol}=`;
  if (a.target.endsWith(".css")) return new RegExp(`/\\*\\s*§\\d+[^*]*${a.symbol}`, "i").test(text) ? null : `${a.target} has no §N banner naming ${a.symbol}`;
  if (a.target.endsWith(".json")) {
    let node: unknown = JSON.parse(text);
    for (const key of a.symbol.split(".")) {
      if (typeof node !== "object" || node === null || !(key in (node as Record<string, unknown>))) return `${a.target} has no key path ${a.symbol}`;
      node = (node as Record<string, unknown>)[key];
    }
    return null;
  }
  if (!CODE_RE.test(a.target)) return text.includes(a.symbol) ? null : `${a.target} does not contain ${a.symbol}`;
  return declaredSymbols(a.target).has(a.symbol) ? null : `${a.target} declares no ${a.symbol}`;
}

function dcAnchors(): void {
  for (const p of markdown) for (const a of anchorsIn(p, readText(p))) {
    const problem = anchorProblem(a);
    if (problem) add("DC-anchors", p, REMEDY.anchors, problem);
  }
  for (const p of codeFiles) for (const c of commentsOf(p)) for (const a of anchorsIn(p, c.text)) {
    const problem = anchorProblem(a);
    if (problem) add("DC-anchors", p, REMEDY.anchors, problem);
  }
}

/* ------------------------------------------------------------------ DC-paths */
function dcPaths(): void {
  for (const p of markdown) {
    const text = readText(p);
    const tokens = new Set<string>();
    for (const m of text.matchAll(/`([^`\n]+)`/g)) tokens.add(m[1]);
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) tokens.add(m[1]);
    for (const raw of [...tokens].sort()) {
      const token = raw.trim().replace(/^\.\//, "").split("#")[0].split(" › ")[0].trim();
      if (!token || /\s/.test(token) || token.includes("<") || token.includes(">") || token.includes("://")) continue;
      if (WHITELISTED.some((w) => raw.startsWith(w))) continue;
      if (isRepoRelative(token)) {
        if (!resolves(token)) add("DC-paths", p, REMEDY.paths, `\`${raw}\` resolves to nothing`);
      } else if (token.includes("/") && SHORT_PATH_EXT.test(token) && !/^[/~@.]/.test(token)) {
        add("DC-paths", p, REMEDY.shortPath, `\`${raw}\` is not repo-relative`);
      }
    }
  }
}

/* ------------------------------------------------------------------ DC-mirrors */
function mirrorRows(note: string): { row: string; sides: string[]; kind: string }[] {
  const out: { row: string; sides: string[]; kind: string }[] = [];
  const lines = readText(note).split("\n");
  let inside = false;
  for (const line of lines) {
    if (/^#{1,6}\s/.test(line)) {
      inside = /^##\s+Mirrors\s*$/.test(line);
      continue;
    }
    if (!inside) continue;
    const m = /^-\s+(=ext|=|~)\s+(.+?)\s*$/.exec(line);
    if (!line.trim()) continue;
    if (!m) {
      out.push({ row: line.trim(), sides: [], kind: "" });
      continue;
    }
    out.push({ row: line.trim(), sides: m[2].split("↔").map((s) => s.trim()), kind: m[1] });
  }
  return out;
}

/**
 * Kinds (plan §7.3): `~` anchors only. `=` compares EVERY side, so every side must be a code
 * symbol with an initializer — a literal or a doc side cannot be value-checked and is a finding
 * (make the row `~` and pin the value in a suite instead). `=ext` compares the extension set of
 * EVERY side, symbol and literal sides alike (`extensionSet`, `literalExtensionSets`).
 */
function dcMirrors(): void {
  for (const note of notes) {
    for (const { row, sides, kind } of mirrorRows(note)) {
      if (!kind || sides.length < 2) {
        add("DC-mirrors", note, REMEDY.mirrors, `malformed row: ${row.slice(0, 80)}`);
        continue;
      }
      const anchors: Anchor[] = [];
      const docSides: string[] = [];
      let bad = false;
      for (const side of sides) {
        const parsed = anchorsIn(note, side);
        if (parsed.length !== 1) {
          const docRef = /^`?((?:docs|src|tests|scripts|prisma|public)\/[\w./-]+\.md)(?:#[\w-]+)?`?(?:\s+§\d+)?$/.exec(side);
          if (docRef && fileSet.has(docRef[1])) {
            docSides.push(docRef[1]);
            continue;
          }
          add("DC-mirrors", note, REMEDY.mirrors, `side is not a path › symbol reference: ${side.slice(0, 60)}`);
          bad = true;
          continue;
        }
        const problem = anchorProblem(parsed[0]);
        if (problem) {
          add("DC-mirrors", note, REMEDY.anchors, problem);
          bad = true;
          continue;
        }
        anchors.push(parsed[0]);
      }
      if (bad || kind === "~") continue;
      for (const d of docSides) add("DC-mirrors", note, REMEDY.unchecked, `${kind} row side ${d} names no value`);
      const label = (a: Anchor): string => `${a.target} › ${a.literal ? `"${a.symbol}"` : a.symbol}`;
      if (kind === "=") {
        const unchecked = anchors.filter((a) => a.literal || !CODE_RE.test(a.target));
        for (const a of unchecked) add("DC-mirrors", note, REMEDY.unchecked, `= row side ${label(a)} is not a code symbol, so its value cannot be compared`);
        const values = anchors.filter((a) => !unchecked.includes(a)).map((a) => ({ a, value: initializerText(a.target, a.symbol) }));
        for (const v of values) if (v.value === null) add("DC-mirrors", note, REMEDY.unchecked, `${label(v.a)} is not a variable with an initializer`);
        const known = values.filter((v) => v.value !== null);
        for (const v of known.slice(1)) {
          if (v.value !== known[0].value) add("DC-mirror-drift", note, REMEDY.drift, `${label(known[0].a)} = ${known[0].value} but ${label(v.a)} = ${v.value}`);
        }
      } else {
        const sets: { a: Anchor; set: Set<string> }[] = [];
        for (const a of anchors) {
          const found = a.literal ? literalExtensionSets(a.target, a.symbol) : CODE_RE.test(a.target) ? [extensionSet(a.target, a.symbol)] : null;
          if (!found || found.some((s) => !s || !s.size)) {
            add("DC-mirrors", note, REMEDY.unchecked, `=ext row side ${label(a)} yields no file-extension set`);
            continue;
          }
          for (const set of found) sets.push({ a, set: set as Set<string> });
        }
        const show = (s: Set<string>): string => `{${[...s].sort().join(",")}}`;
        for (const s of sets.slice(1)) {
          if (show(s.set) !== show(sets[0].set)) add("DC-mirror-drift", note, REMEDY.drift, `${label(sets[0].a)} = ${show(sets[0].set)} but ${label(s.a)} = ${show(s.set)}`);
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ DC-budget */
/** What a budget counts: a note without its `## Mirrors` section (the budgets' rule 1); any other file whole. */
const proseOf = (p: string): string =>
  p.endsWith("AGENTS.md") ? readText(p).replace(/^## Mirrors\n[\s\S]*?(?=^## |(?![\s\S]))/m, "") : readText(p);
const charsOf = (p: string): number => [...proseOf(p)].length;

function dcBudget(): void {
  for (const note of notes) {
    const chars = charsOf(note);
    const cap = note === ROOT_NOTE ? ROOT_CHARS : NOTE_CHARS;
    if (chars > cap) add("DC-budget", note, REMEDY.budget, `${chars} chars > ${cap}`);
  }
  for (const [doc, cap] of Object.entries(DOC_CAPS)) {
    if (!fileSet.has(doc)) continue;
    const chars = charsOf(doc);
    if (chars > cap) add("DC-budget", doc, REMEDY.budget, `${chars} chars > ${cap}`);
  }
  const chains = new Map<string, string[]>();
  for (const p of files) {
    let dir = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
    const chain: string[] = [];
    for (;;) {
      const note = dir ? `${dir}/AGENTS.md` : ROOT_NOTE;
      if (fileSet.has(note)) chain.unshift(note);
      if (!dir) break;
      dir = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "";
    }
    if (chain.length) chains.set(chain[chain.length - 1], chain);
  }
  for (const [deepest, chain] of [...chains].sort()) {
    const total = chain.reduce((sum, note) => sum + charsOf(note), 0);
    if (total > CHAIN_CHARS) add("DC-budget", deepest, REMEDY.budget, `chain ${chain.map((n) => (n === ROOT_NOTE ? "root" : n)).join(" + ")} = ${total} chars > ${CHAIN_CHARS}`);
  }
}

/* ------------------------------------------------------------------ line numbers, comment paths */
function dcLinenumsMd(): void {
  for (const p of markdown) {
    for (const line of readText(p).split("\n")) {
      const m = LINENUM_RE.exec(line);
      if (m) {
        add("DC-linenums.md", p, REMEDY.linenums, `"${m[0]}"`);
        break;
      }
    }
  }
}

function dcCodeComments(): void {
  for (const p of codeFiles) {
    let linenum = false;
    const reported = new Set<string>();
    for (const c of commentsOf(p)) {
      if (!linenum) {
        const m = LINENUM_RE.exec(c.text);
        if (m) {
          add("DC-linenums.code", p, REMEDY.linenums, `"${m[0]}"`);
          linenum = true;
        }
      }
      for (const m of c.text.matchAll(/(?<![\w/.@-])((?:src|tests|scripts|docs|prisma)\/[A-Za-z0-9_.*/{},[\]-]*[A-Za-z0-9_*}\]])/g)) {
        const token = m[1];
        if (!COMMENT_PREFIXES.some((d) => token.startsWith(d)) || reported.has(token)) continue;
        reported.add(token);
        if (!resolves(token)) add("DC-comment-paths", p, REMEDY.commentPaths, `${token} (line ${c.line})`);
      }
    }
  }
}

/* ------------------------------------------------------------------ DC-npm, DC-markers */
function dcNpm(): void {
  const pkg = JSON.parse(readText("package.json")) as { scripts?: Record<string, string> };
  const scripts = new Set(Object.keys(pkg.scripts ?? {}));
  const manifest = JSON.parse(readText("tests/suites.json")) as { suites?: { alias: string }[] };
  const aliases = new Set((manifest.suites ?? []).map((s) => s.alias));
  for (const p of markdown) {
    const text = readText(p);
    for (const m of text.matchAll(/npm run ([A-Za-z0-9:_*-]+)/g)) if (!m[1].includes("*") && !scripts.has(m[1])) add("DC-npm", p, REMEDY.npm, `npm run ${m[1]} does not exist`);
    if (/\bnpm test\b/.test(text) && !scripts.has("test")) add("DC-npm", p, REMEDY.npm, "npm test does not exist");
    for (const m of text.matchAll(/node tests\/run\.mjs ([a-z][a-z0-9]*)/g)) if (!aliases.has(m[1])) add("DC-npm", p, REMEDY.npm, `suite alias ${m[1]} is not in tests/suites.json`);
  }
}

function dcMarkers(): void {
  for (const p of files) {
    if (/^docs\/archive\/[^/]+\.md$/.test(p) && !readText(p).split("\n")[0].startsWith(ARCHIVE_MARKER)) add("DC-markers", p, REMEDY.markers, `line 1 does not start "${ARCHIVE_MARKER}"`);
    if (/^docs\/map\/[^/]+\.md$/.test(p) && readText(p).split("\n")[0] !== MAP_BANNER) add("DC-markers", p, REMEDY.markers, "line 1 is not the generated banner");
  }
}

/* ------------------------------------------------------------------ run */
export function collect(): Finding[] {
  findings.length = 0;
  dcPaths();
  dcAnchors();
  dcMirrors();
  dcBudget();
  dcLinenumsMd();
  dcCodeComments();
  dcNpm();
  dcMarkers();
  return findings;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = collect();
  console.log(`docs: ${markdown.length} Markdown files, ${notes.length} notes, ${codeFiles.length} code files scanned for comments`);
  process.exitCode = emit(result, "docs");
}
