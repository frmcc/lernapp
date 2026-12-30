// @suite cliexact
// llm · Gemini-Abo catalogue picks and thinking levels: a model switched on from `agy models`, a level per step or model
/**
 * Run with `npm run test:cliexact`. [owner, 2026-11-19] Two things without a deploy: a NEW model of Antigravity's
 * list in the pickers (src/lib/llm/gemini-cli-exact.ts), and the thinking level per step, per team role or per model
 * (src/lib/llm/step-models.ts). What must never silently change:
 *
 *   1. the list is parsed as agy prints it (banner dropped, every vendor kept) and grouped per model with its levels;
 *   2. a pick dispatches the listed model — no floating, no env override, no ladder — at the default level, or at the
 *      level joined to its id; the team's floor binds it (no API fallback, the queue retries);
 *   3. a level is joined at resolution, never stored in a model id: the step's own wins over the model's, a map
 *      without level entries resolves byte for byte as before, and the API and Muse never get one;
 *   4. a floating id with a level still floats (newest version at that level), and a pinned concrete id's suffix
 *      still pins nothing;
 *   5. /admin › „Modelle“ reads the list and what each floating id runs as, and its test call serves on the pick.
 *
 * Pure checks run in this process; the dispatch scenario runs in a child with a stub `agy` on PATH (the catalogue
 * cache is module-level and sticky, as in test:catalogue). No LLM, no quota, no network.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ABO_MODELS_MAX, aboDefaultEffort, aboEffortChoices, aboEffortOf, aboModelsWithCurrent, aboSelectableModels, aboShortLabel, catalogueEntries,
  catalogueModels, exactAboModelId, exactAboSelection, exactAgyId, isExactAboModel, parseAboModels, stripAboEffort, takesAboEffort, withAboEffort,
  withAboModel, ABO_ARGON_DEFAULT_EFFORT, ABO_DEFAULT_EFFORT, hiddenIdsOf, parseHiddenModels,
} from "../src/lib/llm/gemini-cli-exact";
import { BUILTIN_PICKER_MODELS, builtinOffered, groupedModels, offeredModels, pickerGroup, pickerModels } from "../src/lib/llm/picker-models";
import { GEMINI_CLI_ARGON_EFFORT, GEMINI_CLI_EFFORT, geminiCliApiFallbackModel, geminiCliModelSpec, isFloatingAlias, isGeminiCliModel } from "../src/lib/llm/gemini-cli-models";
import { isEffortEntry, modelEffortKey, modelForStep, stepEffortKey } from "../src/lib/llm/step-models";
import { teamModelFor } from "../src/lib/team/team-models";
import { teamRoleStepKey } from "../src/lib/team/team-role-picks";

/** What `agy models` printed on the owner's account on 2026-11-19 (agy 1.4.12): no Pro any more, two new Gemini 4
 *  families, Claude at three levels — plus one line without a level, the shape Claude's had on 2026-08-26. */
const CATALOGUE = `Fetching available models...
gemini-4-neon-high\tGemini 4 Neon (High)
gemini-4-neon-xhigh\tGemini 4 Neon (XHigh)
gemini-4-neon-medium\tGemini 4 Neon (Medium)
gemini-4-neon-low\tGemini 4 Neon (Low)
gemini-4-argon-medium\tGemini 4 Argon (Medium)
gemini-4-argon-high\tGemini 4 Argon (High)
gemini-4-argon-low\tGemini 4 Argon (Low)
gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)
gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)
gemini-4-hydrogen-medium\tGemini 4 Hydrogen (Medium)
gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)
gemini-3.8-flash-high\tGemini 3.8 Flash (High)
gemini-3.8-flash-medium\tGemini 3.8 Flash (Medium)
gemini-3.8-flash-low\tGemini 3.8 Flash (Low)
claude-opus-5-5-low\tClaude Opus 5.5 (Low)
claude-opus-5-5-medium\tClaude Opus 5.5 (Medium)
claude-opus-5-5-high\tClaude Opus 5.5 (High)
claude-sonnet-5-5-low\tClaude Sonnet 5.5 (Low)
claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)
claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)
gpt-oss-120b-medium\tGPT-OSS 120B (Medium)
claude-opus-4-6-thinking\tClaude Opus 4.6 (Thinking)`;

const FLOOR = "gemini-3.8-flash" as const;
const NEON = exactAboModelId("gemini-4-neon");
const FLASH = "gemini-cli-flash-latest";
const ARGON = "gemini-cli-argon-latest";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
};

function pure() {
  console.log("the list is read as agy prints it, per model");
  const entries = catalogueEntries(CATALOGUE);
  const models = catalogueModels(entries);
  check("22 model lines, the banner dropped", entries.length === 22 && entries[0].id === "gemini-4-neon-high" && entries[0].label === "Gemini 4 Neon (High)", entries.length);
  check("8 models, in the listed order", models.map((m) => m.id).join() === "gemini-4-neon,gemini-4-argon,gemini-4-hydrogen,gemini-3.8-flash,claude-opus-5-5,claude-sonnet-5-5,gpt-oss-120b,claude-opus-4-6-thinking", models.map((m) => m.id).join());
  const neon = models[0];
  check("a model's name loses its level, its levels sort lowest first", neon.label === "Gemini 4 Neon" && neon.efforts.join() === "low,medium,high,xhigh", neon);
  check("a model listed at one level offers that level", models[6].label === "GPT-OSS 120B" && models[6].efforts.join() === "medium", models[6]);
  check("a line without a level keeps its id and whole label", models[7].label === "Claude Opus 4.6 (Thinking)" && models[7].efforts.length === 0, models[7]);
  check("space-separated output parses too; a banner word is no model", catalogueEntries("Fetching models\nerror reading cache\ngemini-5-xenon-high   Gemini 5 Xenon (High)\n").map((e) => `${e.id}=${e.label}`).join() === "gemini-5-xenon-high=Gemini 5 Xenon (High)");
  check("an id that could pass for an option is no model", catalogueEntries("--dangerously-skip-permissions\tx\n-m\ty\nA-1\tz").length === 0);

  console.log("a pick's id carries the catalogue id");
  check("round trip", NEON === "gemini-cli-exact-gemini-4-neon" && exactAgyId(NEON) === "gemini-4-neon" && isExactAboModel(NEON) && isGeminiCliModel(NEON));
  check("no other id is a pick", !isExactAboModel(FLASH) && exactAgyId(FLASH) === null && exactAboSelection("gemini-flash-latest") === null && exactAgyId(null) === null);
  check("a malformed pick names no catalogue id and dispatches nothing agy knows", exactAgyId("gemini-cli-exact---model") === null && exactAgyId("gemini-cli-exact-A B") === null &&
    geminiCliModelSpec("gemini-cli-exact---model").base === "unlisted-model", geminiCliModelSpec("gemini-cli-exact---model"));

  console.log(`a pick dispatches the listed model at "${GEMINI_CLI_EFFORT}", or at the level joined to it`);
  const spec = (id: string) => `${geminiCliModelSpec(id).base}@${geminiCliModelSpec(id).effort}`;
  check("no level joined: the default", spec(NEON) === `gemini-4-neon@${GEMINI_CLI_EFFORT}`, spec(NEON));
  check("a joined level is what runs", spec(`${NEON}-xhigh`) === "gemini-4-neon@xhigh" && spec(exactAboModelId("claude-sonnet-5-5-low")) === "claude-sonnet-5-5@low");
  check("a Flash picked from the list is not the floating one", !isFloatingAlias(exactAboModelId("gemini-3.8-flash")) && spec(exactAboModelId("gemini-3.8-flash")) === "gemini-3.8-flash@high");
  process.env.GEMINI_CLI_MODEL_FLASH = "gemini-9.9-flash";
  process.env.GEMINI_CLI_MODEL_PRO = "gemini-9.9-pro";
  check("no env pin repoints a pick", spec(exactAboModelId("gemini-3.8-flash")) === "gemini-3.8-flash@high" && spec(NEON) === "gemini-4-neon@high");
  delete process.env.GEMINI_CLI_MODEL_FLASH;
  delete process.env.GEMINI_CLI_MODEL_PRO;
  check("the API fallback of a pick is a tier's alias, never the pick", geminiCliApiFallbackModel(NEON) === "gemini-pro-latest" && geminiCliApiFallbackModel(exactAboModelId("gemini-3.8-flash")) === "gemini-flash-latest");

  console.log("a floating id with a level still floats; a pinned id's suffix still pins nothing");
  check("flash-latest-medium is the floating Flash at medium", isFloatingAlias(`${FLASH}-medium`) && spec(`${FLASH}-medium`) === "gemini-3.6-flash@medium", spec(`${FLASH}-medium`));
  check("Argon: low without a level, the joined one with", spec(ARGON) === `gemini-4-argon@${GEMINI_CLI_ARGON_EFFORT}` && spec(`${ARGON}-high`) === "gemini-4-argon@high");
  check("no level joined: exactly as before", spec(FLASH) === `gemini-3.6-flash@${GEMINI_CLI_EFFORT}` && spec("gemini-cli-pro-latest") === `gemini-3.1-pro@${GEMINI_CLI_EFFORT}`);
  check("a pinned concrete id ignores its suffix, as ever", spec("gemini-cli-3.8-flash-medium") === "gemini-3.8-flash@high" && spec("gemini-cli-4-argon-high") === "gemini-4-argon@low");
  check("the client's default levels are the dispatcher's", ABO_DEFAULT_EFFORT === GEMINI_CLI_EFFORT && ABO_ARGON_DEFAULT_EFFORT === GEMINI_CLI_ARGON_EFFORT);

  console.log("a level is joined to an Abo id only, and comes off again");
  check("joined, replaced, stripped, read back", withAboEffort(FLASH, "medium") === `${FLASH}-medium` && withAboEffort(`${FLASH}-medium`, "low") === `${FLASH}-low` &&
    stripAboEffort(`${NEON}-xhigh`) === NEON && aboEffortOf(`${NEON}-xhigh`) === "xhigh" && aboEffortOf(NEON) === null && aboEffortOf(FLASH) === null);
  check("the API, Muse and a pinned Abo id take none", ["gemini-flash-latest", "gemini-3.5-flash", "muse-spark-1.3-contributor", "gemini-cli-3.8-flash-medium"].every((m) => withAboEffort(m, "low") === m && !takesAboEffort(m) && stripAboEffort(m) === m));
  check("no level, an unknown level: the id as it is", withAboEffort(FLASH, "") === FLASH && withAboEffort(FLASH, undefined) === FLASH && withAboEffort(FLASH, "turbo") === FLASH);
  check("a model whose name ends like a level keeps its name", stripAboEffort("gemini-flash-lite-latest-high") === "gemini-flash-lite-latest-high" && stripAboEffort("some-model-high") === "some-model-high");

  console.log("resolution: the step's level, else the model's, else none — and nothing without a setting");
  const plain = JSON.stringify({ blueprint: NEON, "team:reader": ARGON });
  check("no level entries: every step resolves as before", modelForStep(plain, "blueprint", FLASH) === NEON && modelForStep(plain, "quiz", FLASH) === FLASH &&
    modelForStep(null, "quiz", "gemini-cli-3.6-flash-high") === "gemini-cli-3.6-flash-high" && modelForStep("{}", "quiz", "gemini-flash-latest") === "gemini-flash-latest");
  const levels = JSON.stringify({ blueprint: NEON, [modelEffortKey(NEON)]: "xhigh", [modelEffortKey(FLASH)]: "medium", [stepEffortKey("quiz")]: "low", [stepEffortKey("chief_assessor")]: "high" });
  check("a model's level applies wherever it runs", modelForStep(levels, "blueprint", FLASH) === `${NEON}-xhigh` && modelForStep(levels, "topic_scan", FLASH) === `${FLASH}-medium`);
  check("a step's own level wins", modelForStep(levels, "quiz", FLASH) === `${FLASH}-low` && modelForStep(levels, "chief_assessor", NEON) === `${NEON}-high`);
  check("a retired pinned id runs as its alias, at the alias's level", modelForStep(levels, "topic_scan", "gemini-cli-3.6-flash-high") === `${FLASH}-medium`);
  check("an API or Muse model never gets a level", modelForStep(levels, "quiz", "gemini-flash-latest") === "gemini-flash-latest" && modelForStep(JSON.stringify({ quiz: "muse-spark-1.3-contributor", [stepEffortKey("quiz")]: "low" }), "quiz", FLASH) === "muse-spark-1.3-contributor");
  check("level entries the save endpoints keep", isEffortEntry(stepEffortKey("quiz"), "low") && isEffortEntry(modelEffortKey(NEON), "xhigh") && isEffortEntry(stepEffortKey(teamRoleStepKey("reader")), "max") &&
    !isEffortEntry("quiz", "low") && !isEffortEntry(stepEffortKey("quiz"), "turbo") && !isEffortEntry("effort:other:quiz", "low") && !isEffortEntry(stepEffortKey("quiz"), FLASH) && !isEffortEntry("effort:step:", "low"));

  console.log("the team: a role's level, else its model's");
  const cfg = (stepModels: Record<string, string>) => ({ defaultModel: FLASH, stepModels });
  check("no level: the role's model as before", teamModelFor("reader", "pro", cfg({})) === FLASH && teamModelFor("reader", "pro", cfg({ [teamRoleStepKey("reader")]: NEON })) === NEON);
  check("the model's level reaches every role on it", teamModelFor("builder", "pro", cfg({ [modelEffortKey(FLASH)]: "medium" })) === `${FLASH}-medium` &&
    teamModelFor("reader", "pro", cfg({ [teamRoleStepKey("reader")]: ARGON, [modelEffortKey(FLASH)]: "medium", [modelEffortKey(ARGON)]: "high" })) === `${ARGON}-high`);
  check("a role's own level wins, on a pick too", teamModelFor("reader", "pro", cfg({ [teamRoleStepKey("reader")]: NEON, [modelEffortKey(NEON)]: "low", [stepEffortKey(teamRoleStepKey("reader"))]: "xhigh" })) === `${NEON}-xhigh` &&
    teamModelFor("verifier", "flash", cfg({ [stepEffortKey(teamRoleStepKey("verifier"))]: "low" })) === `${FLASH}-low`);

  console.log("the stored list");
  const stored = JSON.stringify([
    { id: "gemini-4-neon", label: "Gemini 4 Neon", efforts: ["xhigh", "low", "turbo", "low"] }, { id: "gemini-4-neon", label: "twice" }, { id: "--model" }, null, "x",
    { id: "gpt-oss-120b", label: "  GPT-OSS\t120B  " }, { id: "claude-opus-5-5" },
  ]);
  const picks = parseAboModels(stored);
  check("malformed rows dropped, levels cleaned and sorted, labels trimmed", picks.map((p) => `${p.id}|${p.label}|${p.efforts.join("+")}`).join() === "gemini-4-neon|Gemini 4 Neon|low+xhigh,gpt-oss-120b|GPT-OSS 120B|,claude-opus-5-5|claude-opus-5-5|", picks);
  check("a broken column is an empty list", parseAboModels("{nope").length === 0 && parseAboModels(null).length === 0 && parseAboModels('{"id":"a-1"}').length === 0);
  const many = Array.from({ length: ABO_MODELS_MAX + 3 }, (_, i) => ({ id: `model-${i}`, label: `M ${i}`, efforts: [] }));
  check(`the list holds ${ABO_MODELS_MAX}`, parseAboModels(JSON.stringify(many)).length === ABO_MODELS_MAX && withAboModel(many.slice(0, ABO_MODELS_MAX), { id: "one-more", label: "x", efforts: [] }, true) === null);
  const on = withAboModel(picks, { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", efforts: ["high", "low"] }, true) ?? [];
  check("switched on at the end, levels sorted", on.length === 4 && on[3].id === "gemini-4-hydrogen" && on[3].efforts.join() === "low,high");
  const again = withAboModel(on, { id: "gemini-4-neon", label: "Gemini 4 Neon", efforts: ["low", "medium", "high", "xhigh"] }, true) ?? [];
  check("switched on again: refreshed in place", again.length === 4 && again[0].efforts.length === 4 && again[3].id === "gemini-4-hydrogen");
  check("switched off: gone, the rest in order", (withAboModel(on, on[0], false) ?? []).map((p) => p.id).join() === "gpt-oss-120b,claude-opus-5-5,gemini-4-hydrogen");

  console.log("what the pickers show");
  const options = aboSelectableModels(again);
  check("labelled like the built-in Abo models, in both languages", options[0].id === NEON && options[0].label === "Gemini 4 Neon · Gemini-Abo" && options[0].labelEn === "Gemini 4 Neon · Gemini sub" &&
    aboShortLabel(options[0], "german") === "Gemini 4 Neon" && aboShortLabel(options[0], "english") === "Gemini 4 Neon");
  const kept = aboModelsWithCurrent(options, [exactAboModelId("gemini-3-old"), NEON, FLASH, null, "high"]);
  check("a switched-off pick an account still holds stays listed, once", kept.length === options.length + 1 && kept[kept.length - 1].id === exactAboModelId("gemini-3-old") && kept[kept.length - 1].label.startsWith("gemini-3-old"));
  check("level choices: a pick's own, a floating id's three, none elsewhere", aboEffortChoices(NEON, options).join() === "low,medium,high,xhigh" && aboEffortChoices(FLASH, options).join() === "low,medium,high" &&
    aboEffortChoices("gemini-flash-latest", options).length === 0 && aboEffortChoices(exactAboModelId("gpt-oss-120b"), options).length === 0);
  const single = aboSelectableModels([{ id: "gpt-oss-120b", label: "GPT-OSS 120B", efforts: ["medium"] }]);
  check("the default a picker names", aboDefaultEffort(FLASH, options) === "high" && aboDefaultEffort(ARGON, options) === "low" && aboDefaultEffort(NEON, options) === "high" &&
    aboDefaultEffort(exactAboModelId("gemini-4-argon"), aboSelectableModels([{ id: "gemini-4-argon", label: "Gemini 4 Argon", efforts: ["low", "medium", "high"] }])) === "high" &&
    aboDefaultEffort(single[0].id, single) === "");
}

function pickers() {
  console.log("the pickers: one order, groups, and the built-in models he hid");
  const stored = JSON.stringify({ picks: [{ id: "gemini-4-neon", label: "Gemini 4 Neon", efforts: ["high"] }], hidden: ["gemini-cli-pro-latest", "gemini-pro-latest", "--x", 7, "gemini-cli-pro-latest"] });
  const picks = aboSelectableModels(parseAboModels(stored));
  const hidden = parseHiddenModels(stored);
  check("the column holds picks and hidden ids; the first shape (a bare array) still reads", picks.length === 1 && hidden.join() === "gemini-cli-pro-latest,gemini-pro-latest" &&
    parseAboModels('[{"id":"gemini-4-neon"}]').length === 1 && parseHiddenModels('[{"id":"gemini-4-neon"}]').length === 0 && parseHiddenModels("{nope").length === 0);
  const all = pickerModels(picks, hidden);
  check("the Abo first, then its picks, the paid API, Muse", all.map((m) => m.id).join() === [FLASH.replace("flash", "pro"), FLASH, ARGON, NEON, "gemini-flash-latest", "gemini-pro-latest", "gemini-flash-lite-latest", "muse-spark-1.3-contributor"].join(), all.map((m) => m.id));
  check("hidden models are flagged, not dropped", all.filter((m) => m.hidden).map((m) => m.id).join() === "gemini-cli-pro-latest,gemini-pro-latest");
  check("a select offers what is not hidden — and what it currently shows", offeredModels(all).length === 6 && offeredModels(all, ["gemini-cli-pro-latest"]).length === 7 &&
    offeredModels(all, ["gemini-cli-3.1-pro-high"]).some((m) => m.id === "gemini-cli-pro-latest"));
  const groups = groupedModels(offeredModels(all));
  check("three groups, none empty", groups.map((g) => `${g.group}:${g.models.length}`).join() === "abo:3,api:2,muse:1" && groupedModels([{ id: "gemini-flash-latest" }]).length === 1 && pickerGroup(NEON) === "abo");
  const config = [...picks, ...BUILTIN_PICKER_MODELS.filter((m) => hidden.includes(m.id)).map((m) => ({ ...m, efforts: [], hidden: true }))];
  check("the dashboard's config carries the markers; they are no picks", hiddenIdsOf(config).size === 2 && aboModelsWithCurrent(config, []).length === 1 &&
    builtinOffered(BUILTIN_PICKER_MODELS, config).length === BUILTIN_PICKER_MODELS.length - 2 && builtinOffered(BUILTIN_PICKER_MODELS, config, ["gemini-pro-latest"]).length === BUILTIN_PICKER_MODELS.length - 1);
}

/** Stub agy: `models` prints the fixture and counts itself; a generation logs `model|argv` and answers — a selection
 *  matching the glob AGY_STUB_FAIL dies with a 500, GPT-OSS refuses every level but its own the way agy words it. */
function writeStub(dir: string) {
  const script = [
    `#!/bin/bash`,
    `if [ "$1" = "models" ]; then echo models >> "$AGY_STUB_LOG.models"; cat <<'EOF'
${CATALOGUE}
EOF`,
    `  exit 0`,
    `fi`,
    `MODEL=""; EFFORT=""; ARGV=""; prev=""; FAIL="$AGY_STUB_FAIL"; [ -z "$FAIL" ] && FAIL=none`,
    `for a in "$@"; do`,
    `  if [ "$prev" = "-p" ]; then ARGV="$ARGV <prompt>"; else ARGV="$ARGV $a"; fi`,
    `  [ "$prev" = "--model" ] && MODEL="$a"`,
    `  [ "$prev" = "--effort" ] && EFFORT="$a"`,
    `  prev="$a"`,
    `done`,
    `echo "$MODEL|$ARGV" >> "$AGY_STUB_LOG"`,
    `case "$MODEL" in $FAIL) echo '{"status":"ERROR","error":"INTERNAL (code 500): Internal error encountered."}'; exit 1;; esac`,
    `if [ "$MODEL" = "gpt-oss-120b" ] && [ -n "$EFFORT" ] && [ "$EFFORT" != "medium" ]; then echo "Error: model gpt-oss-120b has no $EFFORT effort (available: medium)" >&2; exit 1; fi`,
    `echo '{"status":"SUCCESS","response":"stub reply","usage":{"input_tokens":10,"output_tokens":5}}'`,
    ``,
  ].join("\n");
  fs.writeFileSync(path.join(dir, "agy"), script, { mode: 0o755 });
}

async function dispatch() {
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-exact-stub-"));
  writeStub(stubDir);
  const logFile = path.join(stubDir, "sessions.log");
  fs.writeFileSync(logFile, "");
  fs.writeFileSync(`${logFile}.models`, "");
  process.env.AGY_STUB_LOG = logFile;
  process.env.AGY_STUB_FAIL = "";
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  // Prod shape: token-file auth, no local login, no relay.
  process.env.GEMINI_CLI_OAUTH_CREDS = JSON.stringify({ auth_method: "stub", id_token: "x", token: "y" });
  process.env.GEMINI_SUBSCRIPTION_EMAILS = "owner@example.test";
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  process.env.GEMINI_CLI_RELAY_SECRET = "";
  delete process.env.GEMINI_CLI_MODEL_FLASH;
  delete process.env.GEMINI_CLI_MODEL_PRO;

  const { geminiCliGenerate } = await import("../src/lib/llm/gemini-cli-agent");
  const { GeminiCliFloorError, flashFloorFor, geminiCliResolvedSlug } = await import("../src/lib/llm/gemini-cli-catalogue");
  const { readGeminiCliCatalogue, testGeminiCliModel } = await import("../src/lib/llm/gemini-cli-check");
  const { builtinCliLogin } = await import("../src/lib/llm/gemini-cli-logins");

  const payload = { prompt: "probe", systemInstruction: "", attachments: [] };
  const spawns = () => {
    const rows = fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((l) => ({ model: l.split("|")[0], argv: l.split("|")[1].trim() }));
    fs.writeFileSync(logFile, "");
    return rows;
  };
  const listReads = () => fs.readFileSync(`${logFile}.models`, "utf8").split("\n").filter(Boolean).length;
  const argvOf = (base: string, effort: string | null) =>
    ["-p", "<prompt>", "--model", base, ...(effort ? ["--effort", effort] : []), "--output-format", "json", "--print-timeout", "30m", "--log-file", os.devNull].join(" ");

  console.log("a pick spawns the listed model, and never asks the list");
  {
    const res = await geminiCliGenerate(NEON, payload);
    const ran = spawns();
    check("the default level in v1's argv", ran.length === 1 && ran[0].argv === argvOf("gemini-4-neon", "high") && res.servedModel === "gemini-4-neon-high", ran[0]?.argv);
    const high = await geminiCliGenerate(`${NEON}-xhigh`, payload);
    check("the joined level", spawns()[0]?.argv === argvOf("gemini-4-neon", "xhigh") && high.servedModel === "gemini-4-neon-xhigh");
    const claude = await geminiCliGenerate(`${exactAboModelId("claude-sonnet-5-5")}-low`, payload);
    check("another vendor's model, the same way", spawns()[0]?.argv === argvOf("claude-sonnet-5-5", "low") && claude.servedModel === "claude-sonnet-5-5-low");
    check("the progress line names it", (await geminiCliResolvedSlug(`${NEON}-xhigh`)) === "gemini-4-neon-xhigh" && (await geminiCliResolvedSlug(NEON)) === "gemini-4-neon-high");
    check("no `agy models` for a pick", listReads() === 0, listReads());
  }

  console.log("a model without the default level runs at its own");
  {
    const res = await geminiCliGenerate(exactAboModelId("gpt-oss-120b"), payload);
    const ran = spawns();
    check("refused at high, served bare", ran.map((r) => r.argv).join(" ; ") === [argvOf("gpt-oss-120b", "high"), argvOf("gpt-oss-120b", null)].join(" ; ") && res.servedModel === "gpt-oss-120b", ran.map((r) => r.argv));
  }

  console.log("a floating id with a level: the newest version, at that level");
  {
    const res = await geminiCliGenerate(`${FLASH}-medium`, payload);
    check("flash-latest-medium spawns 3.8 Flash at medium", spawns()[0]?.argv === argvOf("gemini-3.8-flash", "medium") && res.servedModel === "gemini-3.8-flash-medium" && listReads() === 1, listReads());
    const argon = await geminiCliGenerate(`${ARGON}-high`, payload);
    const plain = await geminiCliGenerate(ARGON, payload);
    const ran = spawns();
    check("Argon at the joined level, and at low without one", ran[0]?.argv === argvOf("gemini-4-argon", "high") && ran[1]?.argv === argvOf("gemini-4-argon", "low") &&
      argon.servedModel === "gemini-4-argon-high" && plain.servedModel === "gemini-4-argon-low");
  }

  console.log("a failing pick: no ladder, and under the team's floor no API either");
  {
    process.env.AGY_STUB_FAIL = "gemini-4-neon*";
    let plain: unknown;
    try { await geminiCliGenerate(NEON, payload); } catch (err) { plain = err; }
    check("v1: one spawn, the failure itself", spawns().length === 1 && plain instanceof Error && !(plain instanceof GeminiCliFloorError) && /INTERNAL/.test(plain.message), String(plain));
    const floor = flashFloorFor(NEON, FLOOR);
    let floored: unknown;
    try { await geminiCliGenerate(NEON, payload, undefined, { flashFloor: floor }); } catch (err) { floored = err; }
    check("the floor binds a pick: its failure is the queue's to retry", floor === FLOOR && spawns().length === 1 && floored instanceof GeminiCliFloorError, String(floored));
    check("…and a Claude or Flash pick alike, a Pro alias never", flashFloorFor(exactAboModelId("claude-opus-5-5"), FLOOR) === FLOOR && flashFloorFor(exactAboModelId("gemini-3.8-flash"), FLOOR) === FLOOR &&
      flashFloorFor("gemini-cli-pro-latest", FLOOR) === null && flashFloorFor(NEON, null) === null);
    process.env.AGY_STUB_FAIL = "";
    const ok = await geminiCliGenerate(`${NEON}-low`, payload, undefined, { flashFloor: floor });
    check("under the floor a pick runs as listed, never raised to Flash", spawns()[0]?.argv === argvOf("gemini-4-neon", "low") && ok.servedModel === "gemini-4-neon-low");
    const old = await geminiCliGenerate(exactAboModelId("gemini-3.6-flash"), payload, undefined, { flashFloor: flashFloorFor(exactAboModelId("gemini-3.6-flash"), FLOOR) });
    check("…but a picked Flash below it is raised, like any Flash", old.servedModel === "gemini-3.8-flash-high", old.servedModel);
    spawns();
  }

  console.log("/admin › „Modelle“: the list, what the floating ids run as, a test call");
  {
    const read = await readGeminiCliCatalogue([builtinCliLogin()]);
    check("every model of the list, per model", read.ok && read.models.length === 8 && read.models[0].efforts.join() === "low,medium,high,xhigh" && read.login === "owner@example.test", read.detail);
    const runs = Object.fromEntries(read.floating.map((f) => [f.id, f.runs]));
    check("Flash and Argon name their newest, Pro is gone from the list", runs[FLASH] === "gemini-3.8-flash · high" && runs[ARGON] === "gemini-4-argon · low" && runs["gemini-cli-pro-latest"] === null, runs);
    const none = await readGeminiCliCatalogue([]);
    check("no login: said so, not thrown", !none.ok && none.models.length === 0 && none.detail.length > 0 && !none.busy);
    const tested = await testGeminiCliModel(`${NEON}-medium`, "user-without-a-row");
    check("the test call serves on the pick at its level", tested.ok && tested.detail === "stub reply" && tested.served === "gemini-4-neon-medium" && spawns()[0]?.model === "gemini-4-neon", tested);
    process.env.AGY_STUB_FAIL = "claude-*";
    const failed = await testGeminiCliModel(exactAboModelId("claude-opus-5-5"), "user-without-a-row");
    check("a model that does not serve says why", !failed.ok && !failed.busy && /INTERNAL/.test(failed.detail), failed);
  }

  fs.rmSync(stubDir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}

const self = fileURLToPath(import.meta.url);
if (process.argv[2] === "dispatch") {
  dispatch().catch((err) => { console.error(err); process.exit(1); });
} else {
  pure();
  pickers();
  const res = spawnSync("npx", ["tsx", self, "dispatch"], { stdio: "inherit" });
  if (res.status !== 0) failures++;
  if (failures) { console.error(`\n${failures} cliexact check(s) FAILED`); process.exit(1); }
  console.log("\ncliexact: all checks passed");
}
