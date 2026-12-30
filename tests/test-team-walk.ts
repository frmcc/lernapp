// @suite teamwalk
// Konzept-Lernen team walkthrough (P16): fixture templates, the fixture, the walkthrough seed and args, one offline statistics week through the routes.
/*
 * What `scripts/concept-team-walkthrough.ts` and its fixture stand on (book D68, §10.2 items 2 and 5):
 *   §1 `team-fake.ts › resolveTemplates`: a field in a block, in a <<<X>>> section, in a paragraph, on the
 *      needle's own line, `^`, a scoped needle, NFC, `{{N:…}}` after a dropped block, a missing template outside
 *      every block, byte-identical without `{{`;
 *   §2 `scriptedGenerate` applies it to the DATA only: a needle in the system instruction and the data resolves to
 *      the data's record, one only in the system instruction fails the call („not in the request“), `dropped`;
 *   §3 the fixture: every key `<role>:<case>` of a team role, every role a default or good reply, reader, builder
 *      and verifier cut off and malformed, a canary-passing verifier, statistics only, no needle that only the
 *      role's prompt carries;
 *   §4 `scripts/seed-dev-local.ts`: importing it has no side effect; `seedWalkthroughGuest` is idempotent (its
 *      `main` — chemistry and biology seed content — never runs here, root rule 12); `concept-team-walk-world.ts ›
 *      assertOnWalkFile` refuses a client on another database (SEC16-2; `openWalkWorld`'s own refusals:
 *      `tests/test-team-walk-2.ts`, a process of its own);
 *   §5 `parseWalkArgs`; the scenario's week (term, Christmas break, fallback) and the clock's bounds;
 *   §6 the fixtures week end to end (`runWalkthrough`): refused while an app database client is open already
 *      (SEC16-2); every step's checks, no refused fetch, no scripted-fake error, every role the week reaches answered
 *      by its fixture key, the time bars.
 * A throwaway SQLite per database section, no dotenv, no model, no listening app port; statistics only.
 */
// SECTIONS (grep "^// §"):
//   §1 templates · §2 the scripted fake · §3 the fixture · §4 the seed · §5 the arguments and the week's days · §6 the week

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROLE_STATIC, TEAM_ROLES, type TeamRole } from "../src/lib/concepts/concept-team-contract";
import type { TeamCall } from "../src/lib/concepts/concept-team-types";
import { teamPromptText } from "../src/lib/quiz/team-prompts";
import { resolveTemplates, scriptedGenerate } from "../src/lib/team/team-fake";
import { WALK_FIXTURE, parseWalkArgs, reportLines, runWalkthrough } from "../scripts/concept-team-walkthrough";
import { berlinInstant, berlinWall, clearOfDayEdges, studyDayOf } from "../scripts/concept-team-walk-env";
import { FALLBACK_MONDAY, scenarioDays } from "../scripts/concept-team-walk-steps";
import { SHEET, SOLUTION, VL1, VL2 } from "../scripts/concept-team-walk-deck";
import { TERM_WS2026 } from "../src/lib/concepts/concept-calendar";

const started = performance.now();
let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 1500)}`}`); }
}
const js = JSON.stringify;
const blk = (name: string, ...lines: string[]) => [`===${name}_START===`, ...lines, `===${name}_END===`].join("\n");
/** A scripted call of `role` whose system instruction and text parts are given. */
function callOf(role: TeamRole, system: string, ...texts: string[]): TeamCall {
  return {
    model: "gemini-flash-latest", request: { contents: [{ role: "user", parts: texts.map((text) => ({ text })) }], config: { systemInstruction: system } },
    stepLabel: ROLE_STATIC[role].meterLabel, userId: "u-walk", language: "german", loginId: null, timeoutMin: 5, avoidLoginId: null,
    throwIfCancelled: async () => {}, onSpend: () => {}, progress: () => {},
  };
}

async function main() {
  // §1 templates
  console.log("§1 resolveTemplates");
  {
    const data = [
      "MODULE: Statistik I", "",
      "===FACT_START===", "FACT: F7", "SUBJECT: Median", "VALUE: der mittlere Wert der geordneten Messwerte", "===FACT_END===",
      "===FACT_START===", "FACT: F2", "SUBJECT: Modus", "VALUE: der häufigste Wert", "===FACT_END===",
      "<<<CLAIM>>>", "KEY: C3", "CLAIM: Die Varianz ist die mittlere quadrierte Abweichung", "<<<END CLAIM>>>",
      "<<<CLAIM>>>", "KEY: C1", "CLAIM: Die Spannweite ist die Differenz", "<<<END CLAIM>>>",
      "<<<NEW>>>", "NODE: N1", "NAME: Varianz", "", "NODE: N2", "NAME: Standardabweichung", "<<<END NEW>>>",
      "<<<CANDIDATES>>>", "NODE: C4 | NAME: Mittelwert | KIND: Definition", "NODE: C5 | NAME: Interquartilsabstand | KIND: Definition", "<<<END CANDIDATES>>>",
      "N3: Spannweite — Spannweite ist die Differenz zwischen größtem und kleinstem Wert",
      "===TARGET_START===", "TARGET: T1", "TEXT: Varianz ist die mittlere quadrierte Abweichung", "CANDIDATES:", "- K1 sibling_value: Median [F7] — Median ist der mittlere Wert", "===TARGET_END===",
      "===TARGET_START===", "TARGET: T2", "TEXT: Median ist der mittlere Wert", "CANDIDATES:", "- K2 sibling_value: Median [F7] — Median ist der mittlere Wert",
      "- [F9 · S. 3] Varianz ist die mittlere quadrierte Abweichung", "===TARGET_END===",
      "Ein letzter Absatz ohne Block", "KEY: P9",
    ].join("\n");
    const one = (t: string) => resolveTemplates(t, data);
    const TABLE: [string, string, string][] = [
      ["a field in its ===X=== block", "{{FACT@VALUE: der häufigste}}", "F2"],
      ["the block's first FACT, not the next block's", "{{FACT@SUBJECT: Median}}", "F7"],
      ["a <<<CLAIM>>> section is the claim's record", "{{KEY@CLAIM: Die Spannweite}}", "C1"],
      ["a paragraph inside a <<<NEW>>> section", "{{NODE@NAME: Standardabweichung}}", "N2"],
      ["the first paragraph of the section", "{{NODE@NAME: Varianz}}", "N1"],
      ["the needle's own field line first (`NODE: C5 | NAME: …`)", "{{NODE@| NAME: Interquartilsabstand |}}", "C5"],
      ["`^` — the key leading the needle's line", "{{^@Spannweite — Spannweite ist}}", "N3"],
      ["`^` of a list line (`- K2 kind: …`) inside a scoped record", "{{^@TEXT: Median ist der mittlere >> sibling_value: Median [}}", "K2"],
      ["`^` of a bracketed list line (`- [F9 · S. 3] …`)", "{{^@TEXT: Median ist der mittlere >> ] Varianz ist}}", "F9"],
      ["a scope reads its record's field that comes before it", "{{TARGET@TEXT: Median ist der mittlere >> TARGET:}}", "T2"],
      ["a paragraph outside every section and block", "{{KEY@Ein letzter Absatz}}", "P9"],
      ["NFC: a decomposed „ä“ in the needle finds the composed text", "{{FACT@der häufigste}}", "F2"],
    ];
    for (const [name, template, want] of TABLE) {
      const r = one(`X ${template} Y`);
      check(`${name}: ${template} → ${want}`, r.text === `X ${want} Y` && r.dropped === 0 && r.missing.length === 0, r);
    }
    const plain = "===VERDICT_START===\nKEY: C1\n===VERDICT_END===\nkeine Vorlage {mit} Klammern }}";
    const same = one(plain);
    check("a reply without `{{` comes back byte-identical", same.text === plain && same.dropped === 0 && js(same.missing) === "[]");
    const dropped = one([blk("VERDICT", "KEY: {{KEY@CLAIM: Die Varianz}}"), blk("VERDICT", "KEY: {{KEY@CLAIM: Der Modus}}"), blk("SUMMARY", "CLAIMS: {{N:VERDICT}}")].join("\n"));
    check("a block whose template finds nothing is dropped; {{N:VERDICT}} counts the kept ones", dropped.dropped === 1 && dropped.missing.length === 0
      && dropped.text === [blk("VERDICT", "KEY: C3"), blk("SUMMARY", "CLAIMS: 1")].join("\n"), dropped);
    const absentField = one(blk("VERDICT", "KEY: {{FACTOR@CLAIM: Die Varianz}}"));
    check("a needle found but its field absent counts as not found (the block drops)", absentField.dropped === 1 && absentField.text === "", absentField);
    const outside = one(["SUMMARY: {{KEY@nicht im Material}} und {{FACT@VALUE: der häufigste}}", blk("VERDICT", "KEY: {{KEY@CLAIM: Die Varianz}}")].join("\n"));
    check("a template outside every block that finds nothing is listed missing (needle kept in the text)", js(outside.missing) === js(["nicht im Material"])
      && outside.text.startsWith("SUMMARY: nicht im Material und F2") && outside.dropped === 0, outside);
    const fieldMissing = one("ROOT: {{FACTOR@SUBJECT: Median}}");
    check("… a missing field outside every block lists FIELD@needle", js(fieldMissing.missing) === js(["FACTOR@SUBJECT: Median"]), fieldMissing);
    const scopedMiss = one(blk("ITEM", "D: {{^@TEXT: Median ist der mittlere >> sibling_value: Modus [}}"));
    check("a scoped needle only searches its scope's record (the other TARGET's line is not found)", scopedMiss.dropped === 1, scopedMiss);
    const count = one([blk("EDGE", "FROM: {{NODE@NAME: Varianz}}"), blk("EDGE", "FROM: {{NODE@NAME: Normalverteilung}}"), "EDGES: {{N:EDGE}}", "AND: {{N:ITEM}}"].join("\n"));
    check("{{N:NAME}} is resolved last, over what the reply keeps (0 for a block it never had)", count.text.endsWith("EDGES: 1\nAND: 0") && count.dropped === 1, count);
  }

  // §2 the scripted fake applies the templates to the data only
  console.log("§2 scriptedGenerate");
  {
    const system = "SYSTEM: Beispiel — KEY: C9\nCLAIM: Die Varianz ist die mittlere quadrierte Abweichung\nNur im Prompt: Spannweitenbeispiel";
    const data = ["<<<CLAIM>>>", "KEY: C2", "CLAIM: Die Varianz ist die mittlere quadrierte Abweichung", "<<<END CLAIM>>>"].join("\n");
    const fake = scriptedGenerate({
      "verifier:default": [blk("VERDICT", "KEY: {{KEY@CLAIM: Die Varianz ist}}", "VERDICT: SUPPORTED"), blk("SUMMARY", "CLAIMS: {{N:VERDICT}}")].join("\n"),
      "linker:default": "EDGES: {{KEY@Spannweitenbeispiel}}",
      "reader:default": [blk("UNIT", "KEY: {{KEY@Spannweitenbeispiel}}"), blk("SUMMARY", "UNITS: {{N:UNIT}}")].join("\n"),
      "builder:default": "===SUMMARY_START===\nFACTS: 0\n===SUMMARY_END===",
    });
    const r = await fake(callOf("verifier", system, data));
    check("a needle in both the system instruction and the data resolves to the data's record (C2, never the prompt's C9)",
      r.text === [blk("VERDICT", "KEY: C2", "VERDICT: SUPPORTED"), blk("SUMMARY", "CLAIMS: 1")].join("\n") && fake.calls[0].dropped === undefined, r.text);
    let thrown: unknown = null;
    try {
      await fake(callOf("linker", system, data));
    } catch (err) {
      thrown = err;
    }
    check("a needle only the system instruction carries, outside every block → the call throws, naming role, call, key and needle",
      thrown instanceof Error && thrown.message === 'scripted fake: linker call 1 (linker:default): "Spannweitenbeispiel" not in the request', String(thrown));
    const dropped = await fake(callOf("reader", system, data));
    check("… inside a block it drops the block and the call records `dropped`", dropped.text === blk("SUMMARY", "UNITS: 0") && fake.calls[2].dropped === 1, { text: dropped.text, call: fake.calls[2] });
    const plain = await fake(callOf("builder", system, data));
    check("a reply without templates is served byte for byte, no `dropped` on its call", plain.text === "===SUMMARY_START===\nFACTS: 0\n===SUMMARY_END===" && !("dropped" in fake.calls[3]));
    check("every call is recorded with its key, the failed one too", js(fake.calls.map((c) => [c.role, c.key])) === js([["verifier", "verifier:default"], ["linker", "linker:default"], ["reader", "reader:default"], ["builder", "builder:default"]]));
  }

  // §3 the fixture
  console.log("§3 the fixture");
  const fixture = JSON.parse(fs.readFileSync(WALK_FIXTURE, "utf8")) as Record<string, string>;
  {
    const keys = Object.keys(fixture);
    const bad = keys.filter((k) => !/^[a-z_]+:.+$/.test(k) || !(TEAM_ROLES as readonly string[]).includes(k.slice(0, k.indexOf(":"))) || typeof fixture[k] !== "string" || !fixture[k].trim());
    check("every key is `<role>:<case>` of a team role with a non-empty reply", bad.length === 0, bad);
    const counted = keys.filter((k) => /:#\d+$/.test(k));
    check("no `#n` case: a route-kicked slice builds its own fake, so `n` restarts there (cases pick by ~needle or default)", counted.length === 0, counted);
    const uncovered = TEAM_ROLES.filter((r) => !(`${r}:default` in fixture) && !(`${r}:good` in fixture));
    check("every TEAM_ROLES role has a default or good reply", uncovered.length === 0, uncovered);
    const cases = ["reader", "builder", "verifier"].flatMap((r) => ["truncated", "malformed"].map((c) => `${r}:${c}`)).concat("verifier:canary");
    check("reader, builder and verifier also truncated and malformed; a canary verifier", cases.every((k) => k in fixture), cases.filter((k) => !(k in fixture)));
    const truncatedOk = ["reader", "builder", "verifier"].every((r) => {
      const t = fixture[`${r}:truncated`];
      return /===[A-Z_]+_START===/.test(t) && !/===SUMMARY_END===/.test(t) && (t.match(/_START===/g) ?? []).length > (t.match(/_END===/g) ?? []).length;
    });
    check("a truncated reply is cut inside a block, before its SUMMARY", truncatedOk);
    check("a malformed reply carries no marked block", ["reader", "builder", "verifier"].every((r) => !/===[A-Z_]+_START===/.test(fixture[`${r}:malformed`])));
    // the canary: a negation of a real claim is CONTRADICTED, the real claim SUPPORTED, every claim answered once
    const request = ["<<<CLAIM>>>", "KEY: C1", "PAGE: 5", "CLAIM: Varianz ist nicht die mittlere quadrierte Abweichung der Messwerte vom Mittelwert", "<<<END CLAIM>>>",
      "<<<CLAIM>>>", "KEY: C2", "PAGE: 5", "CLAIM: Varianz ist die mittlere quadrierte Abweichung der Messwerte vom Mittelwert", "<<<END CLAIM>>>"].join("\n");
    const canary = resolveTemplates(fixture["verifier:canary"], request);
    const verdicts = [...canary.text.matchAll(/KEY: (C\d+)\nVERDICT: (\w+)/g)].map((m) => [m[1], m[2]]);
    check("verifier:canary contradicts a negation canary and supports the real claim", js(verdicts) === js([["C2", "SUPPORTED"], ["C1", "CONTRADICTED"]])
      && canary.missing.length === 0 && /CLAIMS: 2/.test(canary.text), verdicts);
    const NOT_STATISTICS = /\b(Chemie|chemisch|Molekül|Atom|Ion\b|Säure|Base\b|Alken|Alkan|Reaktion|Bindung|Enzym|Protein|Zelle|Mitose|Biologie|biologisch|Organismus|DNA|Gen\b|Hormon|Neuron|Blut|Hämoglobin|Bakterie|Virus)/i;
    const offTopic = keys.filter((k) => NOT_STATISTICS.test(fixture[k]) || NOT_STATISTICS.test(k));
    check("statistics content only (no chemistry or biology vocabulary)", offTopic.length === 0, offTopic);
    const decks = { VL1, VL2, SHEET, SOLUTION };
    const deckLines = Object.entries(decks).flatMap(([name, slides]) => slides.flatMap((x) => [x.title, ...x.lines].map((l) => [name, l] as const)));
    const notWinAnsi = deckLines.filter(([, l]) => !/^[\u0020-\u007E\u00A0-\u00FF„“”‘’‚–—…•]*$/.test(l) || /[Σ√]|x\u0304/.test(l));
    check("the decks: WinAnsi text only (no Σ, √ or x-bar), statistics only", notWinAnsi.length === 0 && !deckLines.some(([, l]) => NOT_STATISTICS.test(l)), notWinAnsi);
    check("VL 1 has 12 pages, VL 2 four; every page at most 6 lines", VL1.length === 12 && VL2.length === 4
      && Object.values(decks).every((d) => d.every((x) => x.lines.length <= 6)), Object.values(decks).map((d) => d.length));
    // needles: data only — never a phrase only the role's own prompt carries
    const promptOf = (role: TeamRole) => ROLE_STATIC[role].promptKeys.map((k) => { try { return teamPromptText(k, "german"); } catch { return ""; } }).join("\n");
    const promptNeedles: string[] = [];
    for (const [key, reply] of Object.entries(fixture)) {
      const role = key.slice(0, key.indexOf(":")) as TeamRole, prompt = promptOf(role);
      const caseNeedle = key.slice(key.indexOf(":") + 1);
      if (caseNeedle.startsWith("~") && prompt.includes(caseNeedle.slice(1))) promptNeedles.push(key);
      for (const m of reply.matchAll(/\{\{(?:\^|[A-Z][A-Z0-9_]*)@([^\n]+?)\}\}/g)) {
        const scope = m[1].split(" >> ")[0];
        if (prompt.includes(scope)) promptNeedles.push(`${key}: ${scope}`);
      }
    }
    check("no `~needle` and no template scope is prompt vocabulary alone", promptNeedles.length === 0, promptNeedles);
    const malformedTemplates = Object.entries(fixture).filter(([, v]) => (v.match(/\{\{/g) ?? []).length !== (v.match(/\{\{(?:(?:\^|[A-Z][A-Z0-9_]*)@[^\n]+?|N:[A-Z][A-Z0-9_]*)\}\}/g) ?? []).length)
      .map(([k]) => k);
    check("every `{{` opens a well-formed template", malformedTemplates.length === 0, malformedTemplates);
  }

  // §4 the seed
  console.log("§4 scripts/seed-dev-local.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "teamwalk-seed-"));
  try {
    const devLocal = path.resolve(process.cwd(), "dev-local.db");
    const existed = fs.existsSync(devLocal);
    const printed: string[] = [];
    const log = console.log, write = process.stdout.write.bind(process.stdout);
    console.log = (...a: unknown[]) => { printed.push(a.join(" ")); };
    process.stdout.write = ((chunk: string | Uint8Array) => { printed.push(String(chunk)); return true; }) as typeof process.stdout.write;
    let seed: typeof import("../scripts/seed-dev-local");
    try {
      seed = await import("../scripts/seed-dev-local");
    } finally {
      console.log = log;
      process.stdout.write = write;
    }
    check("importing the seed prints nothing and opens no dev-local.db", printed.length === 0 && fs.existsSync(devLocal) === existed, { printed, existed });
    const url = `file:${path.join(dir, "seed.db")}`;
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${url}`], { stdio: "pipe", env: { ...process.env, CHECKPOINT_DISABLE: "1" } });
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
    try {
      const a = await seed.seedWalkthroughGuest(db);
      const snap = async () => js([await db.user.findMany({ select: { id: true, email: true, plan: true, tokenBalance: true } }),
        await db.appConfig.findMany({ select: { userId: true, language: true, conceptsOverride: true, conceptEngine: true } })]);
      const first = await snap();
      const b = await seed.seedWalkthroughGuest(db);
      const second = await snap();
      const cfg = await db.appConfig.findUnique({ where: { userId: a.userId } });
      const user = await db.user.findUnique({ where: { id: a.userId } });
      check("seedWalkthroughGuest: guest@local.test, 50,000, German, Konzept-Lernen on engine team", user?.email === "guest@local.test" && user.tokenBalance === 50000
        && cfg?.language === "german" && cfg.conceptsOverride === true && cfg.conceptEngine === "team", { user, cfg });
      check("… plan personal: the upload, the sheet and every queued call pass the credit gates", user?.plan === "personal", user?.plan);
      check("… idempotent: a second call returns the same user and changes nothing", a.userId === b.userId && first === second, { first, second });
      const { assertOnWalkFile } = await import("../scripts/concept-team-walk-world");
      const at = (file: string) => assertOnWalkFile(db, path.join(dir, file)).then(() => "ok", (e: Error) => e.message);
      const [onFile, offFile] = [await at("seed.db"), await at("walk.db")];
      check("assertOnWalkFile: a client on the walk's own file passes; one on another database is refused (SEC16-2)",
        onFile === "ok" && /not on the walk's database/.test(offFile), { onFile, offFile });
    } finally {
      await db.$disconnect();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // §5 the arguments
  console.log("§5 parseWalkArgs");
  {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "teamwalk-args-"));
    const pdf = path.join(tmp, "statistik.pdf"), taken = path.join(tmp, "taken.db");
    fs.writeFileSync(pdf, "%PDF-1.4\n");
    fs.writeFileSync(taken, "");
    const fresh = path.join(tmp, "neu.db");
    const T: [string[], string | object][] = [
      [[], { mode: "fixtures", pdf: null, db: null, keep: false }],
      [["--keep"], { mode: "fixtures", pdf: null, db: null, keep: true }],
      [["--db", fresh], { mode: "fixtures", pdf: null, db: fresh, keep: false }],
      [[`--db=${fresh}`, "--keep"], { mode: "fixtures", pdf: null, db: fresh, keep: true }],
      [["--real", "--pdf", pdf], { mode: "real", pdf, db: null, keep: false }],
      [["--real"], "--real needs --pdf"],
      [["--pdf", pdf], "--pdf belongs to --real"],
      [["--real", "--pdf", path.join(tmp, "fehlt.pdf")], "--pdf: no PDF file"],
      [["--db", taken], "refuses an existing file"],
      [["--db", "file:./walk.db"], "not a URL"],
      [["--db", "libsql://walk.turso.io"], "not a URL"],
      [["--db", path.join(tmp, "walk.sqlite")], "must name a .db file"],
      [["--db"], "--db needs"],
      [["--fast"], "unknown option --fast"],
    ];
    for (const [argv, want] of T) {
      const got = parseWalkArgs(argv);
      const ok = typeof want === "string" ? "error" in got && got.error.includes(want) : js(got) === js(want);
      check(`parseWalkArgs ${js(argv)} → ${typeof want === "string" ? `refused (${want})` : js(want)}`, ok, got);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log("§5 the scenario's week and the clock bounds");
  {
    const at = (iso: string) => berlinInstant(iso, 12);
    const W: [string, string, string][] = [
      ["2026-10-15", "2026-10-19", "a Thursday in the term → the Monday after next-but-one day"],
      ["2026-10-17", "2026-10-19", "a Saturday → the Monday two days on"],
      ["2026-10-18", "2026-10-26", "a Sunday → not tomorrow, the Monday after (two days ahead at least)"],
      ["2026-12-01", "2027-01-04", "December: the Klausur would fall into the Christmas break → the first Monday after it"],
      ["2027-01-20", FALLBACK_MONDAY, "too late for a Klausur 18 days ahead in the lecture time → the fallback week"],
      ["2026-08-01", "2026-10-05", "before the term → its first Monday"],
    ];
    for (const [real, want, name] of W) {
      const d = scenarioDays(at(real), TERM_WS2026);
      check(`scenarioDays: ${name} (${real} → ${want})`, d.iso.mon === want && d.iso.sat === new Date(Date.UTC(Number(want.slice(0, 4)), Number(want.slice(5, 7)) - 1, Number(want.slice(8, 10)) + 5)).toISOString().slice(0, 10)
        && berlinWall(d.first).day === want && berlinWall(d.first).hour === 9, d.iso);
    }
    const d = scenarioDays(at("2026-10-15"), TERM_WS2026);
    let edge: unknown = null;
    try { d.instant("mon", 4, 30); } catch (err) { edge = err; }
    check("an instant within an hour of 04:00 Berlin is refused (the P15 lesson)", edge instanceof Error);
    check("clearOfDayEdges: 00:30, 03:30, 04:59 near; 05:00, 23:00 clear", [[0, 30], [3, 30], [4, 59]].every(([h, m]) => !clearOfDayEdges(berlinInstant("2026-10-20", h, m)))
      && [[5, 0], [23, 0], [12, 0]].every(([h, m]) => clearOfDayEdges(berlinInstant("2026-10-20", h, m))));
    check("the study day turns at 04:00 Berlin, across the DST switch too", studyDayOf(berlinInstant("2026-10-25", 3, 59)) === "2026-10-24"
      && studyDayOf(berlinInstant("2026-10-25", 4, 0)) === "2026-10-25" && studyDayOf(berlinInstant("2026-03-29", 3, 30)) === "2026-03-28");
    check("berlinInstant is DST-correct (09:00 is 07:00Z in October, 08:00Z in November)", new Date(berlinInstant("2026-10-19", 9)).toISOString() === "2026-10-19T07:00:00.000Z"
      && new Date(berlinInstant("2026-11-09", 9)).toISOString() === "2026-11-09T08:00:00.000Z");
  }

  // §6 the week
  console.log("§6 the fixtures week (runWalkthrough)");
  {
    // SEC16-2: the app's client already open in this process (on another database) refuses the walk before it opens anything
    const g = globalThis as { prisma?: unknown }, prior = g.prisma;
    g.prisma = { standIn: true };
    // a --db file outside the walk's scratch folder (which goes either way), so „no database“ can be seen
    const own = fs.mkdtempSync(path.join(os.tmpdir(), "teamwalk-refused-")), dbFile = path.join(own, "refused.db");
    const refused = await runWalkthrough({ mode: "fixtures", pdf: null, db: dbFile, keep: false, log: () => {} })
      .finally(() => { if (prior === undefined) delete g.prisma; else g.prisma = prior; });
    check("an app database client already open in the process: the walk refuses before any step or database",
      !refused.ok && refused.steps.length === 0 && /already open/.test(refused.failures.join(" ")) && refused.dbFile === dbFile && !fs.existsSync(dbFile), refused.failures);
    fs.rmSync(own, { recursive: true, force: true });
    const lines: string[] = [];
    const report = await runWalkthrough({ mode: "fixtures", pdf: null, db: null, keep: false, log: (l) => lines.push(l) });
    if (!report.ok) for (const l of lines) console.log(`    | ${l}`);
    for (const l of reportLines(report)) console.log(`    ${l}`);
    check("every step settled and every check passed", report.ok && report.failures.length === 0 && report.steps.length === 14 && report.steps.every((s) => s.ok),
      { failures: report.failures, steps: report.steps.map((s) => [s.name, s.ok]) });
    check("the steps checked what they claim (≥ 100 checks)", report.checks >= 100, report.checks);
    check("no refused fetch: nothing left the process but the storage stand-in", report.refusedFetches.length === 0, report.refusedFetches);
    check("no task error from the scripted fake (a missing fixture or needle)", report.fakeErrors.length === 0, report.fakeErrors);
    check("no after() task threw past its route", report.afterErrors.length === 0, report.afterErrors);
    check("no failed and no parked task", report.failedTasks.length === 0 && report.parkedTasks.length === 0, { failed: report.failedTasks, parked: report.parkedTasks });
    const reached: TeamRole[] = ["reader", "builder", "verifier", "linker", "reviser", "author_quick", "author_closed", "author_holdout", "author_procedure",
      "author_integration", "item_check", "grader_micro", "grader_deep", "grader_audit", "appeal"];
    const byRole = new Map(report.calls.map((c) => [c.role, c]));
    const unanswered = reached.filter((r) => !byRole.get(r)?.calls || Object.keys(byRole.get(r)?.keys ?? {}).some((k) => !k.startsWith(`${r}:`)));
    check("every role the week reaches was called and answered by its own fixture key", unanswered.length === 0, report.calls);
    const runs = new Set(report.runs.map((r) => `${r.kind}:${r.status}`));
    check("its runs: two uploads, a sheet, nights, a mock, a merge, a week, an appeal — every one done",
      ["upload", "sheet", "night", "mock", "merge", "week", "appeal", "grade"].every((k) => runs.has(`${k}:done`)) && report.runs.every((r) => r.status === "done"), report.runs);
    check("the report names the final day's plan with its integration item", !!report.finalPlan && report.finalPlan.runden.some((r) => (r.counts.integration ?? 0) > 0), report.finalPlan);
    console.log(`    elapsed: walk ${(report.elapsedMs / 1000).toFixed(1)} s, suite so far ${((performance.now() - started) / 1000).toFixed(1)} s`);
    check("the walk takes at most 45 s", report.elapsedMs <= 45_000, report.elapsedMs);
  }

  const total = performance.now() - started;
  console.log(`  suite time ${(total / 1000).toFixed(1)} s`);
  check("the suite stays under 60 s", total < 60_000, Math.round(total));
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nteamwalk: all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
