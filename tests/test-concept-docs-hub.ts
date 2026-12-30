// @suite docs
/**
 * The Konzept-Lernen hub and its doc split (P16; book D31, D71, §9.2) — run beside
 * `tests/test-docs.ts` in the docs suite. Pure: it reads files, never git, a database or a model.
 *
 * `test:docs` proves that every `path › symbol` reference resolves. It cannot see what P16 moved:
 * the ladder's §3–§7 left the hub for three docs, and the code still cites the hub by section
 * number (`<hub> §5 "Daily plan"`). This suite pins, through pure helpers with counter-cases:
 *   1. each moved section stands under `## Leiter-Engine` as `### N.` in its doc, and the hub keeps
 *      no `## 3.`…`## 7.` heading. (Until 2026-11-30 the six bodies were also pinned byte for byte by
 *      sha256 — proof that the move was verbatim. It then froze live docs: a corrected sentence
 *      failed this suite and the deploy until someone re-hashed by hand, twice on 2026-11-29 alone.
 *      The move is proven; the text is free to be kept true.)
 *   2. the hub's „§3–§7 moved“ table maps every N to its doc's Leiter-Engine anchor;
 *   3. every hub section a comment or doc in src/, tests/, scripts/ and prisma/ cites is 1–7, and
 *      every quoted label after a moved section number stands in that section's new home;
 *   4. the hub's doc map and docs/INDEX.md name every concept doc on disk, and nothing else;
 *   5. (a byte limit per concept doc stood here until 2026-11-30: file size is the size guard's, which never fails a suite);
 *   6. the split left a pointer heading behind for every moved section (33 anchors cite them);
 *   7. root rule 7 names the team doc for the budgets (never the hub), the Read-first row the hub;
 *   8. „Live schalten“ lists the owner's ten steps in their order.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), "utf8");

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const same = (a: readonly (string | number)[], b: readonly (string | number)[]) => JSON.stringify(a) === JSON.stringify(b);

// The hub's path, assembled so this file never cites a section itself (its own scan reads it).
const HUB = ["docs", "concepts.md"].join("/");
const LEITER = "## Leiter-Engine";

/** Where each moved section lives now, and its heading there. */
const MOVED: Record<number, { doc: string; heading: string }> = {
  3: { doc: "docs/concepts-team.md", heading: "### 3. The model" },
  4: { doc: "docs/concepts-team.md", heading: "### 4. Call budget, prompts, dispatch" },
  5: { doc: "docs/concepts-schedule.md", heading: "### 5. Scheduler" },
  6: { doc: "docs/concepts-items.md", heading: "### 6. Run lifecycle" },
  7: { doc: "docs/concepts-items.md", heading: "### 7. Shell couplings" },
};
const KEPT = { heading: "## 2. Owner decisions (2026-09-24, all approved)" };

// §1 Pure helpers
/**
 * A section's body as P16 moved it: every line after `heading` up to the next `## ` or `### `
 * heading, trailing blank lines trimmed (the leading blank line stays). null without the heading.
 */
function sectionBody(text: string, heading: string): string | null {
  const lines = text.split("\n");
  const at = lines.indexOf(heading);
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && !lines[end].startsWith("## ") && !lines[end].startsWith("### ")) end++;
  const body = lines.slice(at + 1, end);
  while (body.length && body[body.length - 1] === "") body.pop();
  return body.join("\n");
}

/** A `## ` section's whole text (its `### ` subsections included), without the heading line. */
function topSection(text: string, heading: string): string | null {
  const lines = text.split("\n");
  const at = lines.indexOf(heading);
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && !lines[end].startsWith("## ")) end++;
  return lines.slice(at + 1, end).join("\n");
}

/** What is wrong with the moved ladder sections across the docs (`docs`: path → text). */
function ladderFindings(docs: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [n, m] of Object.entries(MOVED)) {
    const text = docs[m.doc] ?? "";
    const leiter = topSection(text, LEITER);
    if (leiter === null) { out.push(`${m.doc}: no "${LEITER}"`); continue; }
    if (!leiter.split("\n").includes(m.heading)) out.push(`§${n}: "${m.heading}" is not inside ${m.doc}'s ${LEITER}`);
  }
  const hub = docs[HUB] ?? "";
  for (const n of [3, 4, 5, 6, 7]) if (hub.split("\n").some((l) => l.startsWith(`## ${n}. `))) out.push(`${HUB} still has a "## ${n}." heading`);
  if (sectionBody(hub, KEPT.heading) === null) out.push(`${HUB}: no "${KEPT.heading}"`);
  if (!hub.split("\n").some((l) => l.startsWith("## 1. "))) out.push(`${HUB}: no "## 1." heading`);
  return out;
}

/** The anchor each moved section's row in the hub's table must name. */
const anchorOf = (n: number) => `\`${MOVED[n].doc} › "Leiter-Engine"\``;

/** What is wrong with the hub's „§3–§7 moved“ table: one row per N, naming that N's anchor. */
function movedTableFindings(hub: string): string[] {
  const section = topSection(hub, "## §3–§7 moved");
  if (section === null) return [`${HUB}: no "## §3–§7 moved"`];
  const out: string[] = [];
  const rows = section.split("\n").filter((l) => /^\| §\d/.test(l));
  for (const n of [3, 4, 5, 6, 7]) {
    const mine = rows.filter((r) => r.startsWith(`| §${n} `));
    if (mine.length !== 1) out.push(`§${n}: ${mine.length} rows`);
    else if (!mine[0].includes(anchorOf(n))) out.push(`§${n}: its row does not name ${anchorOf(n)}`);
    else if (!mine[0].includes(`› ${n}.`)) out.push(`§${n}: its row does not name its subsection "${n}."`);
  }
  for (const r of rows) if (!/^\| §[3-7] /.test(r)) out.push(`a row for a section that never moved: ${r.slice(0, 20)}`);
  return out;
}

/** One cited hub section: the file, the section number, the quoted label after it (or null). */
interface HubCitation { file: string; n: number; label: string | null }

const CITE_RE = new RegExp(`${HUB.replace(/[.]/g, "\\.")}\`?((?:[\\s,]*§\\d+(?:\\.\\d+)?(?:\\s+"[^"\\n]*")?)+)`, "g");

/** Every hub section a text cites: `<hub> §N`, the `§M "Label"` that follow it in the same list. */
function hubCitations(file: string, text: string): HubCitation[] {
  const out: HubCitation[] = [];
  for (const m of text.matchAll(CITE_RE)) {
    for (const c of m[1].matchAll(/§(\d+)(?:\.\d+)?(?:\s+"([^"\n]*)")?/g)) out.push({ file, n: Number(c[1]), label: c[2] ?? null });
  }
  return out;
}

/** What is wrong with the citations: a section the hub never had, a label its new home lacks. */
function citationFindings(cites: readonly HubCitation[], docs: Record<string, string>): string[] {
  const out: string[] = [];
  for (const c of cites) {
    if (c.n < 1 || c.n > 7) { out.push(`${c.file}: §${c.n} is no section of ${HUB}`); continue; }
    const m = MOVED[c.n];
    if (!m || c.label === null) continue;
    const home = `${m.heading}\n${sectionBody(docs[m.doc] ?? "", m.heading) ?? ""}`;
    if (!home.includes(c.label)) out.push(`${c.file}: §${c.n} "${c.label}" is not in ${m.doc} › ${m.heading}`);
  }
  return out;
}

/** Brace expansion as `tests/test-docs.ts` reads doc paths: `a{,-b}.md` → `a.md`, `a-b.md`. */
function expandBraces(token: string): string[] {
  const m = /\{([^{}]*)\}/.exec(token);
  if (!m) return [token];
  return m[1].split(",").flatMap((c) => expandBraces(`${token.slice(0, m.index)}${c}${token.slice(m.index + m[0].length)}`));
}

/** The concept docs a text names in backticks (braces expanded), the hub excluded. */
function namedConceptDocs(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/`(docs\/concepts[^`\s]*\.md)`/g)) for (const p of expandBraces(m[1])) if (p !== HUB) out.add(p);
  return out;
}

/** What a doc map misses (a concept doc on disk it never names) or invents (a name with no file). */
function docMapFindings(where: string, mapText: string, onDisk: readonly string[]): string[] {
  const named = namedConceptDocs(mapText);
  const disk = new Set(onDisk.filter((p) => p !== HUB));
  return [
    ...[...disk].filter((p) => !named.has(p)).map((p) => `${where} misses ${p}`),
    ...[...named].filter((p) => !disk.has(p)).map((p) => `${where} names ${p}, which does not exist`),
  ];
}

/** The steps of „Live schalten“, in order: each must name its words, in this order. */
const LIVE_STEPS: { what: string; words: RegExp[] }[] = [
  { what: "role deadlines", words: [/role deadlines/i, /heavy Abo call/] },
  { what: "main", words: [/main/, /push/] },
  { what: "the secret as hex", words: [/CONCEPT_TEAM_SECRET/, /hex/, /openssl rand -hex 32/, /CONCEPT_TEAM_BASE_URL/] },
  { what: "the deploy", words: [/deploy-gcp\.sh/, /20260926120000_concept_team/] },
  { what: "health check #3", words: [/health check #3/i, /non-empty/] },
  { what: "the tick job", words: [/concept-team-tick/] },
  { what: "the walkthrough", words: [/walkthrough/i, /--real/] },
  { what: "the Klausur dates", words: [/Klausur/] },
  { what: "the switch", words: [/Nothing to do in this copy/, /runs the team from its first visit/] },
  { what: "the profiles, then the upload", words: [/profile/i, /409/, /upload/] },
];

/** What is wrong with the hub's „Live schalten“: ten numbered steps, each naming its words. */
function liveFindings(hub: string): string[] {
  const section = topSection(hub, "## Live schalten");
  if (section === null) return [`${HUB}: no "## Live schalten"`];
  const steps: string[] = [];
  for (const line of section.split("\n")) {
    const m = /^(\d+)\. (.*)$/.exec(line);
    if (m) {
      if (Number(m[1]) !== steps.length + 1) return [`step ${m[1]} follows step ${steps.length}`];
      steps.push(m[2]);
    } else if (steps.length && line.startsWith("   ")) steps[steps.length - 1] += ` ${line.trim()}`;
  }
  if (steps.length !== LIVE_STEPS.length) return [`${steps.length} steps, not ${LIVE_STEPS.length}`];
  const out: string[] = [];
  LIVE_STEPS.forEach((want, i) => {
    for (const w of want.words) if (!w.test(steps[i])) out.push(`step ${i + 1} (${want.what}) does not name ${w}`);
  });
  if (/`[^`]*(?:~\/|\/Users\/|v2-design)[^`]*`/.test(section)) out.push("an out-of-repo path in backticks");
  return out;
}

// §2 The files
/** Every file under a directory (dot folders and node_modules skipped), repo-relative. */
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(path.join(ROOT, dir))) {
    if (name.startsWith(".") || name === "node_modules") continue;
    const rel = `${dir}/${name}`;
    if (statSync(path.join(ROOT, rel)).isDirectory()) out.push(...walk(rel));
    else if (/\.(ts|tsx|mjs|js|json|md|sql|prisma|sh)$/.test(name)) out.push(rel);
  }
  return out;
}

const conceptDocs = readdirSync(path.join(ROOT, "docs")).filter((f) => /^concepts.*\.md$/.test(f)).map((f) => `docs/${f}`).sort();
const docs: Record<string, string> = Object.fromEntries(conceptDocs.map((p) => [p, read(p)]));
const hub = docs[HUB] ?? "";

console.log("§1 the ladder's §3–§7 moved verbatim under „Leiter-Engine“; §1 and §2 stay in the hub");
check("every moved section stands under its doc's Leiter-Engine; §1 and §2 are in the hub", same(ladderFindings(docs), []), ladderFindings(docs).join("; "));
for (const doc of ["docs/concepts-team.md", "docs/concepts-schedule.md", "docs/concepts-items.md"]) {
  const intro = docs[doc].split("\n## ")[0];
  check(`${doc} names its own „Leiter-Engine“ in its intro`, intro.includes("„Leiter-Engine“ below"));
  check(`${doc}'s ${LEITER} says it is engine ladder only, moved in P16`, (topSection(docs[doc], LEITER) ?? "").includes("Engine `ladder` only") && (topSection(docs[doc], LEITER) ?? "").includes("moved verbatim from `docs/concepts.md` in P16"));
}
{
  const reworded = { ...docs, "docs/concepts-schedule.md": docs["docs/concepts-schedule.md"].replace("Pure functions over integer Berlin day numbers", "Pure functions over integer Berlin day counts") };
  check("a corrected sentence inside a moved section is no finding", same(ladderFindings(reworded), []), ladderFindings(reworded).join("; "));
  const gone = { ...docs, "docs/concepts-schedule.md": docs["docs/concepts-schedule.md"].replace("### 5. Scheduler\n", "### Scheduler\n") };
  check("counter: a moved section without its numbered heading is reported", same(ladderFindings(gone), ["§5: \"### 5. Scheduler\" is not inside docs/concepts-schedule.md's ## Leiter-Engine"]), ladderFindings(gone).join("; "));
  const moved = { ...docs, "docs/concepts-items.md": docs["docs/concepts-items.md"].replace(`${LEITER}\n`, "## Leiter\n") };
  check("counter: a doc without its Leiter-Engine section is reported", ladderFindings(moved).includes(`docs/concepts-items.md: no "${LEITER}"`), ladderFindings(moved).join("; "));
  const stale = { ...docs, [HUB]: `${hub}\n## 5. Scheduler\n` };
  check("counter: a hub that still has a moved heading is reported", ladderFindings(stale).includes(`${HUB} still has a "## 5." heading`));
  const noTwo = { ...docs, [HUB]: hub.replace(`${KEPT.heading}\n`, "## Owner decisions\n") };
  check("counter: a hub without its §2 heading is reported", ladderFindings(noTwo).includes(`${HUB}: no "${KEPT.heading}"`));
}

console.log("§2 the hub's moved table");
check("„§3–§7 moved“ maps 3–7 to their Leiter-Engine anchors", same(movedTableFindings(hub), []), movedTableFindings(hub).join("; "));
{
  const wrong = hub.replace(`| §5 Scheduler | ${anchorOf(5)}`, `| §5 Scheduler | ${anchorOf(6)}`);
  check("counter: §5 pointed at the items doc is reported", same(movedTableFindings(wrong), [`§5: its row does not name ${anchorOf(5)}`]), movedTableFindings(wrong).join("; "));
  const extra = hub.replace("| §3 The model |", "| §9 Statistik |  |\n| §3 The model |");
  check("counter: a row for a section that never moved is reported", movedTableFindings(extra).some((f) => f.startsWith("a row for a section that never moved")));
}

console.log("§3 every hub section the code cites exists, and every quoted label stands in its new home");
const scanned = ["src", "tests", "scripts", "prisma"].flatMap(walk);
const cites = scanned.flatMap((f) => hubCitations(f, read(f)));
check(`the scan finds the code's citations (${cites.length})`, cites.length >= 40 && cites.some((c) => c.n === 6 && c.label === "Batch"));
check("every cited section is 1–7 and every label resolves", same(citationFindings(cites, docs), []), citationFindings(cites, docs).join("; "));
{
  const synthetic = hubCitations("tests/synthetic.ts", `/** Varianz (${HUB} §9 "Streuung"; ${HUB} §5 "Daily plan", §8) */`);
  check("counter: the helper reads a list of sections", same(synthetic.map((c) => c.n), [9, 5, 8]));
  check("counter: a synthetic §9 and §8 are reported, §5 is not",
    same(citationFindings(synthetic, docs), [`tests/synthetic.ts: §9 is no section of ${HUB}`, `tests/synthetic.ts: §8 is no section of ${HUB}`]), citationFindings(synthetic, docs).join("; "));
  const label = hubCitations("tests/synthetic.ts", `${HUB} §4 "Standardabweichung"`);
  check("counter: a label §4's new home lacks is reported", same(citationFindings(label, docs), ["tests/synthetic.ts: §4 \"Standardabweichung\" is not in docs/concepts-team.md › ### 4. Call budget, prompts, dispatch"]));
  check("a backticked path and „design §4.4“ after a semicolon are read right", same(hubCitations("x", `\`${HUB}\` §6.3; design §4.4`).map((c) => c.n), [6]));
}

console.log("§4 the doc maps name every concept doc on disk, and nothing else");
const docMap = topSection(hub, "## Doc map") ?? "";
check("the hub's doc map is complete", same(docMapFindings("the hub's doc map", docMap, conceptDocs), []), docMapFindings("the hub's doc map", docMap, conceptDocs).join("; "));
check("docs/INDEX.md's doc map is complete (braces expanded)", same(docMapFindings("docs/INDEX.md", read("docs/INDEX.md"), conceptDocs), []), docMapFindings("docs/INDEX.md", read("docs/INDEX.md"), conceptDocs).join("; "));
check("the split's three new docs are on disk", ["docs/concepts-team-queue.md", "docs/concepts-runde.md", "docs/concepts-depth.md"].every((p) => conceptDocs.includes(p)));
{
  const fake = `${docMap}\n| \`docs/concepts-regression.md\` | Regression |`;
  check("counter: a fake name is reported", same(docMapFindings("map", fake, conceptDocs), ["map names docs/concepts-regression.md, which does not exist"]));
  const short = docMap.split("\n").filter((l) => !l.includes("`docs/concepts-depth.md`")).join("\n");
  check("counter: a dropped row is reported", same(docMapFindings("map", short, conceptDocs), ["map misses docs/concepts-depth.md"]));
}

console.log("§6 every moved section left its heading behind, pointing at its new doc");
const POINTERS: [string, string, string][] = [
  ["docs/concepts-team.md", "## Queue", "docs/concepts-team-queue.md"],
  ["docs/concepts-team.md", "## Drainer", "docs/concepts-team-queue.md"],
  ["docs/concepts-team.md", "## Kicks", "docs/concepts-team-queue.md"],
  ["docs/concepts-team.md", "## Stop", "docs/concepts-team-queue.md"],
  // 2026-11-19: the models per role, split off whole when the doc was at its cap.
  ["docs/concepts-team.md", "## Modelle je Rolle", "docs/concepts-team-models.md"],
  ["docs/concepts-items.md", "## Runde", "docs/concepts-runde.md"],
  ["docs/concepts-schedule.md", "## Tiefe (depth dial)", "docs/concepts-depth.md"],
];
for (const [from, heading, to] of POINTERS) {
  const left = topSection(docs[from], heading);
  check(`${from} keeps "${heading}" as a one-line pointer to ${to}`, left !== null && left.trim().split("\n").length === 1 && left.includes(`\`${to}`));
  check(`${to} carries "${heading}"`, docs[to]?.split("\n").includes(heading) ?? false);
}

console.log("§7 root rule 7 and the Read-first row");
const root = read("AGENTS.md").split("\n");
const rule7 = root.find((l) => l.startsWith("7. ")) ?? "";
check("rule 7 names docs/concepts-team.md for the budgets", rule7.includes("`docs/concepts-team.md`"));
check("rule 7 no longer points the budget at the hub", !rule7.includes(`\`${HUB}\``));
check("the Read-first row names the hub", root.includes(`| Konzept-Lernen: engines, Runden, agent team, grading | \`${HUB}\` (hub) |`));

console.log("§8 „Live schalten“: the owner's ten steps, in order");
check("every step names its words", same(liveFindings(hub), []), liveFindings(hub).join("; "));
{
  // the flip moved before the Klausur dates: step 8's block and step 9's trade places and numbers
  const section = topSection(hub, "## Live schalten") ?? "";
  const lines = section.split("\n");
  const s8 = lines.findIndex((l) => l.startsWith("8. ")), s9 = lines.findIndex((l) => l.startsWith("9. ")), s10 = lines.findIndex((l) => l.startsWith("10. "));
  const step8 = lines.slice(s8, s9), step9 = lines.slice(s9, s10);
  const swapped = [...lines.slice(0, s8), step9[0].replace(/^9\./, "8."), ...step9.slice(1), step8[0].replace(/^8\./, "9."), ...step8.slice(1), ...lines.slice(s10)];
  const swappedHub = hub.replace(section, swapped.join("\n"));
  check("counter: the switch before the Klausur dates is reported", liveFindings(swappedHub).some((f) => f.startsWith("step 8 (the Klausur dates)")), liveFindings(swappedHub).join("; "));
  const noHex = hub.replace("as hex (`openssl rand -hex 32`:", "(`openssl rand -base64 32`:");
  check("counter: a secret without hex is reported", liveFindings(noHex).some((f) => f.startsWith("step 3 (the secret as hex)")));
  const outside = hub.replace("then push.", "then push (`~/notes/deploy.md`).");
  check("counter: an out-of-repo path in backticks is reported", liveFindings(outside).includes("an out-of-repo path in backticks"));
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
if (failures) process.exit(1);
