// tooling · cut a line range out of a file and insert it verbatim into another (optional dedent outside literals)
/*
 * Usage (repo root = cwd):
 *   tsx cut-range.ts <file> <from>-<to> <dest> [--at <line> | --append] [--dedent <n>|auto]
 *                    [--replace <text>] [--dry-run]
 *
 * Moves lines <from>..<to> (1-based, inclusive) of <file> into <dest>:
 *   - <dest> missing → created with the lines; --append (default for an existing dest) →
 *     appended; --at <line> → inserted before that line of <dest> as it is NOW (for
 *     dest = file: numbering of the file before the cut).
 *   - --dedent auto removes the common leading whitespace; --dedent <n> up to n columns.
 *     Refused when a line of the range starts inside a string or template literal.
 *   - --replace <text> puts <text> (\n = newline) where the lines were; default: nothing.
 * Refuses a range that splits a token (comment, string/template literal, JSX text).
 * Never retypes code: the moved bytes are the source bytes minus removed indentation.
 * Prints one JSON line {file, from, to, dest, destFrom, destTo, lines, dedent}; the
 * dest coordinates are those after the write (use them in the move manifest).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";
import { kindName, parseSource, TEMPLATE_KINDS } from "./locate-range";

export interface CutResult {
  file: string;
  from: number;
  to: number;
  dest: string;
  destFrom: number;
  destTo: number;
  lines: number;
  dedent: number;
}

interface RawTok {
  kind: ts.SyntaxKind;
  start: number;
  end: number;
}

/** String-like raw tokens (with their full raw extent) and comments. */
function rawLiteralTokens(text: string, file: string): RawTok[] {
  const sf = parseSource(text, file);
  const out: RawTok[] = [];
  const visit = (node: ts.Node): void => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    const kids = node.getChildren(sf);
    if (kids.length === 0) {
      const start = node.getStart(sf);
      // leading ranges start after the first line break; trailing ranges hold the comments on the previous token's line
      const seen = new Set<number>();
      const ranges = [...(ts.getTrailingCommentRanges(text, node.getFullStart()) ?? []), ...(ts.getLeadingCommentRanges(text, node.getFullStart()) ?? [])];
      for (const r of ranges) {
        if (r.pos >= start || seen.has(r.pos)) continue;
        seen.add(r.pos);
        out.push({ kind: r.kind, start: r.pos, end: r.end });
      }
      if (node.kind === ts.SyntaxKind.StringLiteral || TEMPLATE_KINDS.has(node.kind) || node.kind === ts.SyntaxKind.JsxText) {
        out.push({ kind: node.kind, start, end: node.end });
      }
      return;
    }
    for (const k of kids) visit(k);
  };
  visit(sf);
  return out;
}

function lineStartOffsets(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

export function checkBoundaries(text: string, file: string, from: number, to: number): string[] {
  const starts = lineStartOffsets(text);
  const lineCount = text.endsWith("\n") ? starts.length - 1 : starts.length;
  const problems: string[] = [];
  if (from < 1 || to < from || to > lineCount) {
    problems.push(`range ${from}-${to} outside 1-${lineCount}`);
    return problems;
  }
  const cutA = starts[from - 1];
  const cutB = to < starts.length ? starts[to] : text.length;
  for (const t of rawLiteralTokens(text, file)) {
    for (const cut of [cutA, cutB]) {
      if (t.start < cut && cut < t.end) {
        if (t.kind === ts.SyntaxKind.JsxText) {
          const before = text.slice(t.start, cut);
          const after = text.slice(cut, t.end);
          if (!/\S/.test(before) || !/\S/.test(after)) continue;
        }
        const line = text.slice(0, t.start).split("\n").length;
        problems.push(`cut at line boundary ${cut === cutA ? from : to + 1} splits a ${kindName(t.kind)} starting at line ${line}`);
      }
    }
  }
  return problems;
}

export function dedentLines(text: string, file: string, from: number, to: number, mode: string): { lines: string[]; dedent: number } {
  const starts = lineStartOffsets(text);
  const all = text.split("\n");
  const lines = all.slice(from - 1, to);
  if (!mode) return { lines, dedent: 0 };
  const literal = rawLiteralTokens(text, file).filter((t) => t.kind === ts.SyntaxKind.StringLiteral || TEMPLATE_KINDS.has(t.kind));
  for (let ln = from; ln <= to; ln++) {
    const off = starts[ln - 1];
    for (const t of literal) {
      if (t.start < off && off < t.end) throw new Error(`--dedent refused: line ${ln} starts inside a ${kindName(t.kind)} (line ${text.slice(0, t.start).split("\n").length})`);
    }
  }
  const indentOf = (l: string) => (/^[ \t]*/.exec(l) ?? [""])[0].length;
  const nonBlank = lines.filter((l) => /\S/.test(l));
  const common = nonBlank.length ? Math.min(...nonBlank.map(indentOf)) : 0;
  const n = mode === "auto" ? common : Math.min(Number(mode), common);
  if (!Number.isFinite(n) || n < 0) throw new Error(`bad --dedent ${mode}`);
  return { lines: lines.map((l) => (/\S/.test(l) ? l.slice(n) : l.replace(/^[ \t]+$/, ""))), dedent: n };
}

export function cutRange(opts: { file: string; from: number; to: number; dest: string; at?: number; append?: boolean; dedent?: string; replace?: string; dryRun?: boolean }): CutResult {
  const { file, from, to, dest } = opts;
  const text = fs.readFileSync(file, "utf8");
  const problems = checkBoundaries(text, file, from, to);
  if (problems.length) throw new Error(`cut refused:\n  ${problems.join("\n  ")}`);
  const { lines: moved, dedent } = dedentLines(text, file, from, to, opts.dedent ?? "");
  const srcLines = text.split("\n");
  const replacement = opts.replace !== undefined ? opts.replace.split("\\n") : [];
  const same = path.resolve(file) === path.resolve(dest);
  let destFrom: number;
  let newSrc: string[];
  let newDest: string[];
  if (same) {
    const at = opts.at;
    if (at === undefined) throw new Error("dest = file needs --at <line> (numbering before the cut)");
    if (at > from && at <= to + 1) throw new Error("--at inside the cut range");
    const without = [...srcLines.slice(0, from - 1), ...replacement, ...srcLines.slice(to)];
    const shift = at > to ? to - from + 1 - replacement.length : 0;
    const idx = at - 1 - shift;
    newSrc = [...without.slice(0, idx), ...moved, ...without.slice(idx)];
    newDest = newSrc;
    destFrom = idx + 1;
  } else {
    newSrc = [...srcLines.slice(0, from - 1), ...replacement, ...srcLines.slice(to)];
    if (!fs.existsSync(dest)) {
      newDest = [...moved, ""];
      destFrom = 1;
    } else {
      const d = fs.readFileSync(dest, "utf8").split("\n");
      if (opts.at !== undefined) {
        const idx = opts.at - 1;
        newDest = [...d.slice(0, idx), ...moved, ...d.slice(idx)];
        destFrom = idx + 1;
      } else {
        // append: keep exactly one trailing newline structure
        const body = d[d.length - 1] === "" ? d.slice(0, -1) : d;
        newDest = [...body, ...moved, ""];
        destFrom = body.length + 1;
      }
    }
  }
  const res: CutResult = { file, from, to, dest, destFrom, destTo: destFrom + moved.length - 1, lines: moved.length, dedent };
  if (!opts.dryRun) {
    if (same) fs.writeFileSync(file, newSrc.join("\n"));
    else {
      fs.mkdirSync(path.dirname(path.resolve(dest)), { recursive: true });
      fs.writeFileSync(dest, newDest.join("\n"));
      fs.writeFileSync(file, newSrc.join("\n"));
    }
  }
  return res;
}

function main(argv: string[]): number {
  const pos: string[] = [];
  const o: { at?: number; append?: boolean; dedent?: string; replace?: string; dryRun?: boolean } = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--at") o.at = Number(argv[++i]);
    else if (a === "--append") o.append = true;
    else if (a === "--dedent") o.dedent = argv[++i];
    else if (a === "--replace") o.replace = argv[++i];
    else if (a === "--dry-run") o.dryRun = true;
    else pos.push(a);
  }
  if (pos.length !== 3 || !/^\d+-\d+$/.test(pos[1])) {
    console.error("usage: cut-range.ts <file> <from>-<to> <dest> [--at <line>|--append] [--dedent <n>|auto] [--replace <text>] [--dry-run]");
    return 64;
  }
  const [from, to] = pos[1].split("-").map(Number);
  const res = cutRange({ file: pos[0], from, to, dest: pos[2], ...o });
  console.log(JSON.stringify(res));
  return 0;
}

if (/(^|[\\/])cut-range\.ts$/.test(process.argv[1] ?? "")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 70;
  }
}
