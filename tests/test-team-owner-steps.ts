// @suite teamwalk
// Konzept-Lernen team engine — the owner's go-live texts (P16, book §9.5, D69), pure: no database, no model.
/*
 *   §1 deploy-gcp.sh › ENV_NAMES: HEAD's 37 names in order, then CONCEPT_TEAM_SECRET CONCEPT_TEAM_BASE_URL,
 *      each once (--set-env-vars REPLACES prod's env); no fake file, no Abo width; the comment: fail-closed, hex.
 *   §2 docs/infrastructure.md: the concept-team-tick row (TICK_ROW_AT) agreeing with book §9.5 step 3's
 *      command, byte-equal; the tick's bullet, „## Secrets“, the go-live notes (the non-empty check run on
 *      stand-in JSON: a verdict, never the value; no output guard; pacing = CONCEPT_POLICY); no secret value.
 *   §3 the `concepts` grant hint (src/lib/access/plans.ts › USER_GRANTS): the one switch DE + EN, no Leiter.
 *   §4 counter-cases: mutated copies, each caught by the same helpers that pass §1–§3.
 */
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { USER_GRANTS } from "../src/lib/access/plans";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const SCRIPT = fs.readFileSync(new URL("../deploy-gcp.sh", import.meta.url), "utf8");
const DOC = fs.readFileSync(new URL("../docs/infrastructure.md", import.meta.url), "utf8");

/** deploy-gcp.sh › ENV_NAMES at 3fa98d5 (P15), in order: what prod receives before P16. */
const HEAD_ENV_NAMES = (
  "DATABASE_URL TURSO_DATABASE_URL TURSO_AUTH_TOKEN NEXTAUTH_SECRET NEXTAUTH_URL GOOGLE_CLIENT_ID " +
  "GOOGLE_CLIENT_SECRET GEMINI_API_KEY NEXT_PUBLIC_VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_EMAIL " +
  "GOOGLE_SERVICE_ACCOUNT_EMAIL GOOGLE_PRIVATE_KEY GCS_BUCKET_NAME STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET " +
  "STRIPE_PRICE_ID_TIER1 STRIPE_PRICE_ID_TIER2 STRIPE_PRICE_ID_TIER3 STRIPE_PRICE_ID_TIER4 NOTEBOOKLM_API_URL " +
  "NOTEBOOKLM_API_KEY NOTEBOOKLM_ALLOWED_EMAILS SIGNUP_CREDIT_GRANTS SCRIBBLE_ALLOWED_EMAILS CHEM_ALLOWED_EMAILS " +
  "GEMINI_SUBSCRIPTION_EMAILS GEMINI_CLI_OAUTH_CREDS GEMINI_CLI_RELAY_URL GEMINI_CLI_RELAY_SECRET " +
  "DAILY_READING_SECRET DAILY_READING_READ_TOKEN LIBRARY_DRIVE_FOLDER_ID DAILY_READING_DRIVE_FOLDER_ID " +
  "UNI_SYNC_SECRET DUE_PUSH_SECRET META_MODEL_API_KEY"
).split(" ");
const TEAM_ENV_NAMES = ["CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL"];
const TV_ENV = ["TV_STATUS_SECRET", "TV_STATUS_EMAIL", "ADMIN_EMAILS"];
const FORBIDDEN_ENV_NAMES = ["CONCEPT_TEAM_FAKE_FILE", "GEMINI_CLI_SESSIONS_PER_LOGIN"];
const WANT_ENV_NAMES = [...HEAD_ENV_NAMES, ...TEAM_ENV_NAMES, ...TV_ENV];

/** Book §9.5 step 3, byte for byte (BUILD-BOOK.md lives outside the repo, so its bytes live here). */
const TICK_COMMAND = [
  "gcloud scheduler jobs create http concept-team-tick \\",
  "  --project your-project-0000 --location us-central1 \\",
  '  --schedule "*/10 * * * *" --time-zone "Europe/Berlin" \\',
  '  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/concepts/team/drain" \\',
  '  --http-method POST --headers "Authorization=Bearer $CONCEPT_TEAM_SECRET,Content-Type=application/json" \\',
  "  --message-body '{\"phase\":\"tick\"}' --attempt-deadline 60s",
  "gcloud scheduler jobs list --project your-project-0000 --location us-central1",
].join("\n") + "\n";

type TickRowAt = "pending" | "live";
/** Where the concept-team-tick row stands: „NOT YET CREATED“ until the owner has created the job (book
 *  §9.5 step 3). Whoever moves the row to Live sets "live" here in the same edit (the doc says so). */
const TICK_ROW_AT = "live" as TickRowAt;

const GOLIVE = "Konzept-Lernen team engine — go-live notes";
const SCHEDULER = "Cloud Scheduler — the app's clock";
const LIVE_MARK = /^\*\*Live — /;
const PENDING_MARK = /^\*\*NOT YET CREATED — /;
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
const missingTerms = (text: string, terms: string[], where: string) => terms.filter((t) => !text.includes(t)).map((t) => `${where} lacks "${t}"`);
const flat = (text: string) => text.replace(/\s+/g, " ");

/* ------------------------------------------------------------------ §1 helpers: the env allowlist */
/** One name list per `ENV_NAMES="…"` assignment at a line start (deploy-gcp.sh has exactly one). */
const envAssignmentsOf = (script: string) => [...script.matchAll(/^ENV_NAMES="([^"]*)"$/gm)].map((m) => m[1].split(/\s+/).filter(Boolean));

function envNameIssues(script: string): string[] {
  const lists = envAssignmentsOf(script);
  const issues: string[] = [];
  if (lists.length !== 1) issues.push(`ENV_NAMES is assigned ${lists.length} times (want once)`);
  const names = lists[0] ?? [];
  const seen = new Map<string, number>();
  for (const n of names) seen.set(n, (seen.get(n) ?? 0) + 1);
  for (const n of FORBIDDEN_ENV_NAMES) if (seen.has(n)) issues.push(`forbidden name ${n}`);
  for (const [n, k] of seen) if (k > 1) issues.push(`duplicate name ${n} (×${k})`);
  for (const n of WANT_ENV_NAMES) if (!seen.has(n)) issues.push(`missing name ${n}`);
  for (const n of seen.keys()) if (!WANT_ENV_NAMES.includes(n) && !FORBIDDEN_ENV_NAMES.includes(n)) issues.push(`unexpected name ${n}`);
  if (!issues.length) {
    const i = WANT_ENV_NAMES.findIndex((n, k) => names[k] !== n);
    if (i >= 0) issues.push(`order differs at #${i + 1}: ${names[i]} where ${WANT_ENV_NAMES[i]} belongs`);
  }
  return issues;
}

function envCommentOf(script: string): string {
  const lines = script.split("\n");
  const out: string[] = [];
  for (let i = lines.findIndex((l) => l.startsWith("ENV_NAMES=")) - 1; i >= 0 && lines[i].startsWith("#"); i--) out.unshift(lines[i]);
  return out.join("\n");
}
const envCommentIssues = (script: string) => missingTerms(envCommentOf(script), [
  "CONCEPT_TEAM_SECRET", "POST /api/concepts/team/drain", "fail-closed", "401", "hex", "openssl rand -hex 32",
  "ENV_ARG's delimiter", "CONCEPT_TEAM_BASE_URL is", "optional", "counts as unset", "CONCEPT_TEAM_FAKE_FILE",
], "the ENV_NAMES comment");

/** deploy-gcp.sh's loop, modelled: "^|^" makes "|" gcloud's list delimiter, one NAME=value per name. */
const envArgOf = (names: string[], values: Record<string, string>) => "^|^" + names.map((n) => `${n}=${values[n] ?? ""}`).join("|");
const envArgPairs = (arg: string) => arg.slice(3).split("|");

/* ------------------------------------------------------------------ §2 helpers: the infrastructure doc */
/** A `## title` section, up to the next `## ` heading. */
function sectionOf(doc: string, title: string): string {
  const lines = doc.split("\n");
  const at = lines.indexOf(`## ${title}`);
  if (at < 0) return "";
  const end = lines.findIndex((l, i) => i > at && l.startsWith("## "));
  return lines.slice(at, end < 0 ? undefined : end).join("\n");
}

type Fence = { lang: string; body: string };
function fencedBlocks(text: string): Fence[] {
  const out: Fence[] = [];
  let open: { lang: string; lines: string[] } | null = null;
  for (const line of text.split("\n")) {
    const m: RegExpExecArray | null = open ? null : /^```(\w*)$/.exec(line);
    if (m) open = { lang: m[1], lines: [] };
    else if (open && line === "```") {
      out.push({ lang: open.lang, body: open.lines.map((l) => `${l}\n`).join("") });
      open = null;
    } else open?.lines.push(line);
  }
  return out;
}

/** The rows of the Markdown table that follows the paragraph `mark` opens (header and rule dropped). */
function tableAfter(doc: string, mark: RegExp): string[][] {
  const lines = doc.split("\n");
  let i = lines.findIndex((l) => mark.test(l));
  if (i < 0) return [];
  const stop = i + 6; // the lead paragraph (two lines for Live), a blank line, then the table
  while (i < lines.length && i < stop && !lines[i].startsWith("|") && !lines[i].startsWith("## ")) i++;
  const rows: string[][] = [];
  for (; i < lines.length && lines[i].startsWith("|"); i++) rows.push(lines[i].split("|").slice(1, -1).map((c) => c.trim()));
  return rows.slice(2);
}
const tickRows = (doc: string, mark: RegExp) => tableAfter(doc, mark).filter((r) => (r[0] ?? "").replace(/`/g, "") === "concept-team-tick");

type TickRow = { cron: string; path: string; body: string; secret: string };
function tickRowIssues(doc: string, at: TickRowAt): { issues: string[]; row: TickRow | null } {
  const live = tickRows(doc, LIVE_MARK);
  const pending = tickRows(doc, PENDING_MARK);
  const where = live.length && pending.length ? "both" : live.length ? "live" : pending.length ? "pending" : "none";
  const issues = where === at ? [] : [{
    both: "concept-team-tick is in both tables", none: "no concept-team-tick row in either table",
    live: 'concept-team-tick is under Live (job created? set TICK_ROW_AT to "live")', pending: "concept-team-tick is under „NOT YET CREATED“, want Live",
  }[where]];
  const mine = at === "live" ? live : pending;
  if (mine.length > 1) issues.push(`${mine.length} concept-team-tick rows`);
  if (!mine[0]) return { issues, row: null };
  const [, when = "", calls = "", secret = "", blocker = ""] = mine[0];
  const code = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const row: TickRow = { cron: code(when)[0] ?? "", path: (code(calls)[0] ?? "").replace(/^POST /, ""), body: code(calls)[1] ?? "", secret: code(secret)[0] ?? "" };
  if (!when.startsWith("every 10 min")) issues.push(`the row's When is "${when}"`);
  if (!code(calls)[0]?.startsWith("POST ")) issues.push(`the row's Calls is "${calls}"`);
  if (at === "pending") issues.push(...missingTerms(blocker, ["non-empty", "serving revision", "fail-closed", "401"], "the blocker"));
  return { issues, row };
}

function tickCommandIssues(doc: string, row: TickRow | null): string[] {
  const blocks = fencedBlocks(sectionOf(doc, SCHEDULER)).filter((b) => b.body.includes("jobs create http concept-team-tick"));
  const issues: string[] = [];
  if (blocks.length !== 1) issues.push(`${blocks.length} fences create concept-team-tick (want 1)`);
  const block = blocks[0];
  if (!block) return issues;
  if (block.lang !== "bash") issues.push(`the command's fence is "${block.lang}", want bash`);
  if (block.body !== TICK_COMMAND) {
    const got = block.body.split("\n");
    const i = TICK_COMMAND.split("\n").findIndex((l, k) => got[k] !== l);
    issues.push(`the command is not byte-equal to book §9.5 step 3 (first difference in line ${i + 1}: ${JSON.stringify(got[i])})`);
  }
  const grab = (re: RegExp) => re.exec(block.body)?.[1] ?? "";
  const appUrl = /\*\*The old address\*\*[^`]*`([^`]+)`/.exec(doc)?.[1] ?? "";
  const uri = grab(/--uri "([^"]+)"/);
  if (!uri.startsWith(`${appUrl}/`)) issues.push(`the command calls ${uri}, not the old URL ${appUrl}`);
  const got: TickRow = { cron: grab(/--schedule "([^"]+)"/), path: uri.slice(appUrl.length), body: grab(/--message-body '([^']+)'/), secret: grab(/Bearer \$(\w+)/) };
  for (const k of ["cron", "path", "body", "secret"] as const) if (row && got[k] !== row[k]) issues.push(`the command's ${k} "${got[k]}" is not the row's "${row[k]}"`);
  return issues;
}

/** The Pieces table's count words agree with the two Scheduler tables. */
function piecesIssues(doc: string): string[] {
  const m = /\*\*(\w+)\*\* jobs \*hosted\*.*\((\w+) more are written up but not created/.exec(doc);
  if (!m) return ["the Pieces row no longer counts the jobs"];
  const [live, pending] = [tableAfter(doc, LIVE_MARK).length, tableAfter(doc, PENDING_MARK).length];
  const issues: string[] = [];
  if (NUMBER_WORDS[m[1]] !== live) issues.push(`the Pieces row says ${m[1]} live jobs, the Live table has ${live}`);
  if (NUMBER_WORDS[m[2]] !== pending) issues.push(`the Pieces row says ${m[2]} more, „NOT YET CREATED“ has ${pending}`);
  return issues;
}

/** The prose around the tick: its „Why these shapes“ bullet, „## Secrets“, the go-live notes, health check #3. */
function proseIssues(doc: string): string[] {
  const why = sectionOf(doc, SCHEDULER).split("\n* ").find((b) => b.startsWith("**every 10 min, the team tick**")) ?? "";
  const pace = `\`CONCEPT_POLICY.team.loginBackgroundCallsPerHour\` (${CONCEPT_POLICY.team.loginBackgroundCallsPerHour})`;
  return [
    ...missingTerms(flat(why), ["optional, recommended", "uploads, attempts and deck reads", "202", "`after()`"], "the tick's bullet"),
    ...missingTerms(flat(sectionOf(doc, "Secrets")),
      ["`CONCEPT_TEAM_SECRET`", "`CONCEPT_TEAM_BASE_URL`", "openssl rand -hex 32", "fail-closed", "401", "optional", "counts as unset"], "„## Secrets“"),
    ...missingTerms(flat(sectionOf(doc, GOLIVE)), [
      "gcloud run services describe srs-saas", "--format=json", "python3 -c", "never the value", "health check #3",
      "no trailing-5-hour output guard", pace, "one agy session per login", "`GEMINI_CLI_SESSIONS_PER_LOGIN`", "with pacing",
      "no version pin", "`nextjs`", "125 tok/s", "role deadlines", "`AGY_CLI_DISABLE_AUTO_UPDATE`",
    ], "the go-live notes"),
    ...missingTerms(sectionOf(doc, "Health checks, in order of usefulness"), ["non-empty check for CONCEPT_TEAM_SECRET"], "health check #3"),
  ];
}

/** The one-liner of the go-live notes (the text between python3 -c '…'). */
const checkScriptOf = (doc: string) => /python3 -c '([^']+)'/.exec(sectionOf(doc, GOLIVE))?.[1] ?? "";

/** Values that must never stand in a tracked text: a long hex run, NAME=<literal> for a secret, a literal Bearer token. */
function secretLeaks(text: string): string[] {
  const leaks: string[] = [];
  if (/\b[0-9a-f]{32,}\b/i.test(text)) leaks.push("a hex run of 32+ characters");
  const assigned = /\b[A-Z_]*(?:SECRET|TOKEN|KEY)=(?!["']?\$)[^\s"'`|,]+/.exec(text);
  if (assigned) leaks.push(`a value after ${assigned[0].split("=")[0]}=`);
  if (/Bearer\s+(?!\$)[A-Za-z0-9._~+/=-]{16,}/.test(text)) leaks.push("a literal Bearer token");
  return leaks;
}

/* ------------------------------------------------------------------ §3 helpers: the grant hint */
type Hint = { de: string; en: string };
/** [German, English]: the one switch (owner, 2026-10-15): on = the agent team; off = nothing to study since v1 left (2026-11-29). */
const HINT_TERMS: [string, string][] = [
  ["Agenten-Team", "agent team"], ["Fakten mit Folienbeleg", "facts with slide evidence"], ["Runden", "rounds"],
  ["Übungsblatt", "exercise sheet"], ["Probeklausuren", "mock exams"], ["docs/concepts.md", "docs/concepts.md"],
  ["Warteschlange", "queue"], ["Aufrufobergrenze je Lauf", "call cap per run"], ["Team-Engine", "Team engine"],
];
const DE_END = "das alte Quiz pro Vorlesung (v1) gibt es seit 2026-11-29 nicht mehr", EN_END = "the old one quiz per lecture (v1) is gone since 2026-11-29";
function hintIssues(hint: Hint): string[] {
  const issues = [...missingTerms(hint.de, HINT_TERMS.map(([de]) => de), "DE"), ...missingTerms(hint.en, HINT_TERMS.map(([, en]) => en), "EN")];
  if (/schritt\s*5/i.test(hint.de)) issues.push("DE still promises Schritt 5");
  if (/step\s*5/i.test(hint.en)) issues.push("EN still promises step 5");
  if (/Leiter|ladder/i.test(hint.de + hint.en)) issues.push("names the Leiter engine");
  if (!hint.de.endsWith(DE_END)) issues.push(`DE no longer ends „${DE_END}“`);
  if (!hint.en.endsWith(EN_END)) issues.push(`EN no longer ends “${EN_END}”`);
  return issues;
}

/* ------------------------------------------------------------------ §1 */
console.log("§1 deploy-gcp.sh › ENV_NAMES");
check("ENV_NAMES = HEAD's 37 in order, then CONCEPT_TEAM_SECRET CONCEPT_TEAM_BASE_URL, TV_STATUS_*, each once",
  HEAD_ENV_NAMES.length === 37 && envNameIssues(SCRIPT).length === 0, envNameIssues(SCRIPT).join(" | "));
const names = envAssignmentsOf(SCRIPT)[0] ?? [];
check("the comment above: fail-closed, hex and why, the base URL optional, no fake file",
  envCommentIssues(SCRIPT).length === 0, envCommentIssues(SCRIPT).join(" | "));
check("…and holds no secret value", secretLeaks(envCommentOf(SCRIPT)).length === 0, secretLeaks(envCommentOf(SCRIPT)).join(" | "));
check("the loop is still the one modelled here (^|^ delimiter, NAME=value|, last | trimmed)",
  ['ENV_ARG="^|^"', "for name in $ENV_NAMES; do", 'ENV_ARG="${ENV_ARG}${name}=${value}|"', 'ENV_ARG="${ENV_ARG%|}"'].every((t) => SCRIPT.includes(t)));
const SECRET_STANDIN = "9f3c" + "e1d2".repeat(15); // 64 hex digits, the shape `openssl rand -hex 32` prints; never a real value
{
  const values = { CONCEPT_TEAM_SECRET: SECRET_STANDIN, CONCEPT_TEAM_BASE_URL: "" };
  const pairs = envArgPairs(envArgOf(names, values));
  check("a hex secret survives ENV_ARG's | split: 42 pairs, the secret whole, the empty base URL as NAME=",
    pairs.length === 42 && pairs[37] === `CONCEPT_TEAM_SECRET=${SECRET_STANDIN}` && pairs[38] === "CONCEPT_TEAM_BASE_URL=", pairs.slice(-2).join(" "));
  const piped = envArgPairs(envArgOf(names, { ...values, CONCEPT_TEAM_SECRET: "a1b2|c3d4" }));
  check("…a | in the value would split it into a 43rd, nameless fragment", piped.length === 43 && piped[38] === "c3d4", String(piped.length));
}

/* ------------------------------------------------------------------ §2 */
console.log("§2 docs/infrastructure.md");
const tick = tickRowIssues(DOC, TICK_ROW_AT);
check(`the concept-team-tick row stands under ${TICK_ROW_AT === "live" ? "Live" : "„NOT YET CREATED“"}, once, with its blocker`,
  tick.issues.length === 0, tick.issues.join(" | "));
check("…every 10 min (*/10 * * * *), POST /api/concepts/team/drain {\"phase\":\"tick\"}, CONCEPT_TEAM_SECRET",
  JSON.stringify(tick.row) === JSON.stringify({ cron: "*/10 * * * *", path: "/api/concepts/team/drain", body: '{"phase":"tick"}', secret: "CONCEPT_TEAM_SECRET" }), JSON.stringify(tick.row));
check("book §9.5 step 3's command stands byte-equal in one bash fence, agreeing with the row and the old URL",
  tickCommandIssues(DOC, tick.row).length === 0, tickCommandIssues(DOC, tick.row).join(" | "));
check("the Pieces row counts the jobs of both tables", piecesIssues(DOC).length === 0, piecesIssues(DOC).join(" | "));
check("the tick's bullet, „## Secrets“ (hex, fail-closed) and the go-live notes (non-empty check, agy, Abo speed, no output guard, pacing)",
  proseIssues(DOC).length === 0, proseIssues(DOC).join(" | "));
check("no secret value anywhere in the doc", secretLeaks(DOC).length === 0, secretLeaks(DOC).join(" | "));

/** Runs the doc's one-liner on stand-in `gcloud … --format=json` output; null when python3 is missing. */
type EnvVar = { name: string; value?: string };
function runCheck(script: string, env: EnvVar[] | undefined): string | null {
  const service = { spec: { template: { spec: { containers: [env === undefined ? {} : { env }] } } } };
  const r = spawnSync("python3", ["-c", script], { input: JSON.stringify(service), encoding: "utf8", timeout: 20_000 });
  return r.error ? null : `${r.stdout}${r.stderr}`.trim();
}
const script = checkScriptOf(DOC);
if (runCheck("print(1)", []) === null) console.log("  SKIP python3 is not on PATH — the one-liner is not run");
else {
  const cases: [string, EnvVar[] | undefined, string][] = [
    ["a set secret", [{ name: "DATABASE_URL", value: "file:x.db" }, { name: "CONCEPT_TEAM_SECRET", value: SECRET_STANDIN }], "non-empty"],
    ["an empty secret (gcloud drops the value key)", [{ name: "CONCEPT_TEAM_SECRET" }], "EMPTY"],
    ["no such name", [{ name: "DUE_PUSH_SECRET", value: "x" }], "missing"],
    ["no env at all", undefined, "missing"],
  ];
  for (const [label, env, want] of cases) {
    const got = runCheck(script, env);
    check(`the non-empty check on ${label} prints "CONCEPT_TEAM_SECRET: ${want}"`, got === `CONCEPT_TEAM_SECRET: ${want}`, String(got));
  }
  const leaked = runCheck(script.replace('"non-empty" if', "v[0] if"), [{ name: "CONCEPT_TEAM_SECRET", value: SECRET_STANDIN }]);
  check("…a check that prints the value is told apart (its output holds it)", !!leaked?.includes(SECRET_STANDIN), String(leaked));
}

/* ------------------------------------------------------------------ §3 */
console.log("§3 the concepts grant hint");
const grant = USER_GRANTS.find((g) => g.key === "concepts");
check("the grant keeps its flag and labels", grant?.flag === "conceptsOverride" && grant.de === "Konzept-Lernen (v2)" && grant.en === "Concept learning (v2)");
const hint: Hint = grant?.hint ?? { de: "", en: "" };
check("DE and EN name the team, its cap and the off case, no Leiter, no step 5",
  hintIssues(hint).length === 0, hintIssues(hint).join(" | "));

/* ------------------------------------------------------------------ §4 */
console.log("§4 counter-cases on mutated copies");
const line = SCRIPT.split("\n").find((l) => l.startsWith("ENV_NAMES=")) ?? "";
const withNames = (list: string[]) => SCRIPT.replace(line, `ENV_NAMES="${list.join(" ")}"`);
const envCases: [string, string, string][] = [
  ["a dropped name", withNames(names.filter((n) => n !== "STRIPE_PRICE_ID_TIER3")), "missing name STRIPE_PRICE_ID_TIER3"],
  ["HEAD's line (the two team names absent)", withNames(HEAD_ENV_NAMES), "missing name CONCEPT_TEAM_BASE_URL"],
  ["a duplicated name", withNames([...names, "CONCEPT_TEAM_SECRET"]), "duplicate name CONCEPT_TEAM_SECRET (×2)"],
  ["the two team names swapped", withNames([...HEAD_ENV_NAMES, ...[...TEAM_ENV_NAMES].reverse(), ...TV_ENV]), "order differs at #38"],
  ["the team names before META_MODEL_API_KEY", withNames([...HEAD_ENV_NAMES.slice(0, -1), ...TEAM_ENV_NAMES, "META_MODEL_API_KEY", ...TV_ENV]), "order differs at #37"],
  ["the fake file sent to prod", withNames([...names, "CONCEPT_TEAM_FAKE_FILE"]), "forbidden name CONCEPT_TEAM_FAKE_FILE"],
  ["the Abo width sent to prod", withNames([...names, "GEMINI_CLI_SESSIONS_PER_LOGIN"]), "forbidden name GEMINI_CLI_SESSIONS_PER_LOGIN"],
  ["a second assignment", SCRIPT.replace(line, `${line}\n${line}`), "ENV_NAMES is assigned 2 times"],
];
for (const [label, mutated, want] of envCases) {
  const got = envNameIssues(mutated);
  check(`ENV_NAMES with ${label} → "${want}"`, mutated !== SCRIPT && got.some((i) => i.startsWith(want)), got.join(" | "));
}
const comment = envCommentOf(SCRIPT);
for (const [term, swap] of [["hex", "random"], ["fail-closed", "closed"]]) {
  const got = envCommentIssues(SCRIPT.replace(comment, comment.split(term).join(swap)));
  check(`a comment without "${term}" is caught`, got.some((i) => i.endsWith(`"${term}"`)), got.join(" | "));
}
check("a secret pasted into the comment is caught", secretLeaks(`${comment}\n# CONCEPT_TEAM_SECRET=${SECRET_STANDIN}`).length === 2);

const block = fencedBlocks(sectionOf(DOC, SCHEDULER)).find((b) => b.body.includes("jobs create http concept-team-tick"))?.body ?? "";
const withBlock = (body: string) => DOC.replace(block, body);
const fiveMin = withBlock(block.replace('"*/10 * * * *"', '"*/5 * * * *"'));
const fiveIssues = tickCommandIssues(fiveMin, tickRowIssues(fiveMin, TICK_ROW_AT).row);
check("the command with another schedule: not byte-equal, and it disagrees with the row",
  fiveMin !== DOC && fiveIssues.some((i) => i.startsWith("the command is not byte-equal")) && fiveIssues.some((i) => i.includes('cron "*/5 * * * *"')), fiveIssues.join(" | "));
const noConfirm = tickCommandIssues(withBlock(block.replace(/gcloud scheduler jobs list[^\n]*\n/, "")), tick.row);
check("the command without its jobs-list confirm is caught", noConfirm.some((i) => i.includes("line 7")), noConfirm.join(" | "));
const otherHost = tickCommandIssues(withBlock(block.replace(".europe-west3.run.app", ".us-central1.run.app")), tick.row);
check("the command calling another host than the old URL is caught", otherHost.some((i) => i.includes("not the old URL")), otherHost.join(" | "));

// Both layouts rebuilt from the doc's row (pending = live + its blocker), whichever table holds it.
const rowOf = (job: string) => DOC.split("\n").find((l) => l.startsWith(`| \`${job}\` |`)) ?? "";
const [rowLine, liveLast, pendingLast] = ["concept-team-tick", "daily-reading-notify", "daily-reading-late"].map(rowOf);
const BLOCKER = "**non-empty on the serving revision** first — fail-closed, 401 until then";
const liveRow = `${rowLine.split(" | ").slice(0, 4).join(" | ").replace(/\s*\|$/, "")} |`;
const pendingRow = `${liveRow.slice(0, -2)} | ${BLOCKER} |`;
const without = DOC.replace(`${rowLine}\n`, "");
const asLive = without.replace(liveLast, `${liveLast}\n${liveRow}`);
const asPending = without.replace(pendingLast, `${pendingLast}\n${pendingRow}`);
const [own, other] = TICK_ROW_AT === "live" ? [asLive, asPending] : [asPending, asLive];
check("the row under Live at TICK_ROW_AT pending is caught, naming the flip", rowLine !== "" && tickRowIssues(asLive, "pending").issues.some((i) => i.includes('set TICK_ROW_AT to "live"')));
check("…under „NOT YET CREATED“ at live too", tickRowIssues(asPending, "live").issues.some((i) => i.includes("want Live")));
const lv = tickRowIssues(asLive, "live");
check("…each layout passes at its own TICK_ROW_AT; the Pieces counts fit only the doc's own", !lv.issues.length && !tickRowIssues(asPending, "pending").issues.length
  && !tickCommandIssues(asLive, lv.row).length && !piecesIssues(own).length && piecesIssues(other).length === 2);
check("the row in both tables is caught", tickRowIssues(asLive.replace(pendingLast, `${pendingLast}\n${pendingRow}`), TICK_ROW_AT).issues.includes("concept-team-tick is in both tables"));
check("no row at all is caught", tickRowIssues(without, TICK_ROW_AT).issues.includes("no concept-team-tick row in either table"));
check("a blocker without non-empty is caught", tickRowIssues(asPending.replace(pendingRow, pendingRow.replace("non-empty", "set")), "pending").issues.includes('the blocker lacks "non-empty"'));
const golive = sectionOf(DOC, GOLIVE);
const withGoLive = (text: string) => DOC.replace(golive, text);
for (const [label, from, to, want] of [
  ["claiming an output guard", "no trailing-5-hour output guard", "a trailing-5-hour output guard", "output guard"],
  ["with another pacing number than CONCEPT_POLICY", "loginBackgroundCallsPerHour` (40)", "loginBackgroundCallsPerHour` (60)", "(40)"],
]) check(`go-live notes ${label} are caught`, proseIssues(withGoLive(golive.replace(from, to))).some((i) => i.includes(want)));
check("a value pasted into the go-live notes is caught", secretLeaks(withGoLive(`${golive}\nCONCEPT_TEAM_SECRET=${SECRET_STANDIN}\n`)).length === 2);
check("a literal Bearer token is caught, Bearer $CONCEPT_TEAM_SECRET is none",
  secretLeaks(`--headers "Authorization=Bearer ${SECRET_STANDIN.slice(0, 20).toUpperCase()}"`).includes("a literal Bearer token") && secretLeaks(TICK_COMMAND).length === 0);

const hintCases: [string, Hint, string][] = [
  ["the hint before P16 (DE)", { de: "Neu (docs/concepts.md): …; Statistik, Push und Kalender folgen in Schritt 5. … Aus: alles wie bisher", en: hint.en }, "DE still promises Schritt 5"],
  ["a hint without the team", { de: hint.de.replace(/Agenten-Team/g, "Agenten"), en: hint.en }, 'DE lacks "Agenten-Team"'],
  ["a hint naming the Leiter", { de: hint.de.replace("Aus:", "Leiter: Rückweg. Aus:"), en: hint.en }, "names the Leiter"],
  ["a hint promising step 5 again", { de: hint.de, en: hint.en.replace("Off:", "Statistics follow in step 5. Off:") }, "EN still promises step 5"],
  ["a hint without its last sentence", { de: hint.de.replace(` ${DE_END}`, ""), en: hint.en }, "DE no longer ends"],
  ["a hint without the team engine", { de: hint.de, en: hint.en.replace("Team engine", "team") }, 'EN lacks "Team engine'],
];
for (const [label, h, want] of hintCases) {
  const got = hintIssues(h);
  check(`${label} → ${want}`, got.some((i) => i.startsWith(want)), got.join(" | "));
}

if (failures) {
  console.error(`\n${failures} teamwalk owner-step check(s) failed.`);
  process.exit(1);
}
console.log("\nAll teamwalk owner-step checks passed.");
