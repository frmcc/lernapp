// @suite cli
/**
 * Gemini-Abo model-selection tests — run with `npm run test:cli`. Pure, no DB,
 * no LLM calls: everything below is `geminiCliModelSpec` and the catalogue.
 *
 * What this suite exists to pin: the subscription provider dispatches at
 * reasoning effort HIGH for every model, whatever the stored id says. That
 * rule has no other guard — the effort is one field on a spawn's argv, a run
 * that silently thought less looks exactly like a run that did not, and the
 * usage ledger cannot tell them apart (a demoted call is metered under the
 * fallback model's name). So it is asserted here instead.
 *
 * [owner, 2026-11-06] The one tier with its own pin: Gemini 4 Argon runs at GEMINI_CLI_ARGON_EFFORT ("low"),
 * whatever its id says — picked (`gemini-cli-argon-latest`) or stored as a concrete id. Asserted below too.
 */
import {
  GEMINI_CLI_ARGON_EFFORT,
  GEMINI_CLI_EFFORT,
  GEMINI_CLI_MODELS,
  geminiCliTier,
  geminiCliLatestFlashModel,
  geminiCliModelSpec,
  geminiCliSlug,
  isGeminiCliModel,
} from "../src/lib/llm/gemini-cli-models";
import { GEMINI_MODELS, SUBSCRIPTION_MODELS, SUBSCRIPTION_MODEL_UPGRADES, canonicalModelId, modelLabel } from "../src/lib/llm/gemini-models";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

console.log(`every subscription model dispatches at effort "${GEMINI_CLI_EFFORT}"`);
{
  // Offered ids, the legacy aliases, ids saved before the pin, and a shape no
  // catalogue has yet (no effort suffix at all — how a newly added model is
  // most likely to be written).
  const ids = [
    ...GEMINI_CLI_MODELS.map((m) => m.id).filter((id) => geminiCliTier(id) !== "argon"),
    "gemini-cli-3.6-pro-high",
    "gemini-cli-3.6-pro-low",
    "gemini-cli-3.1-pro-low",
    "gemini-cli-3.6-flash-low",
    "gemini-cli-3.6-flash-medium",
    "gemini-cli-3.5-flash",
    "gemini-cli-3.1-pro-high-effort",
  ];
  for (const id of ids) {
    const spec = geminiCliModelSpec(id);
    check(`${id.padEnd(30)} → effort "${spec.effort}"`, spec.effort === GEMINI_CLI_EFFORT, `got "${spec.effort}"`);
  }
}

console.log(`Argon runs at its own pin "${GEMINI_CLI_ARGON_EFFORT}", whatever the id says, and is its own tier`);
{
  check('the pin is "low" (the owner\'s pick, 2026-11-06)', GEMINI_CLI_ARGON_EFFORT === "low");
  for (const id of ["gemini-cli-argon-latest", "gemini-cli-4-argon", "gemini-cli-4-argon-high", "gemini-cli-4.1-argon-medium"]) {
    const spec = geminiCliModelSpec(id);
    check(`${id.padEnd(30)} → effort "${spec.effort}", tier argon`, spec.effort === GEMINI_CLI_ARGON_EFFORT && geminiCliTier(id) === "argon", `got "${spec.effort}"`);
  }
  check("concrete Argon ids keep their base", geminiCliModelSpec("gemini-cli-4.1-argon-medium").base === "gemini-4.1-argon");
  check("flash, pro and Argon are three tiers", geminiCliTier("gemini-cli-flash-latest") === "flash" && geminiCliTier("gemini-cli-pro-latest") === "pro" && geminiCliTier("gemini-cli-argon-latest") === "argon");
  const saved = { argon: process.env.GEMINI_CLI_MODEL_ARGON, pro: process.env.GEMINI_CLI_MODEL_PRO };
  process.env.GEMINI_CLI_MODEL_PRO = "gemini-4.0-pro";
  process.env.GEMINI_CLI_MODEL_ARGON = "gemini-4.2-argon";
  check("GEMINI_CLI_MODEL_ARGON repoints Argon's base; GEMINI_CLI_MODEL_PRO never does",
    geminiCliModelSpec("gemini-cli-argon-latest").base === "gemini-4.2-argon" && geminiCliModelSpec("gemini-cli-argon-latest").effort === GEMINI_CLI_ARGON_EFFORT);
  if (saved.argon === undefined) delete process.env.GEMINI_CLI_MODEL_ARGON; else process.env.GEMINI_CLI_MODEL_ARGON = saved.argon;
  if (saved.pro === undefined) delete process.env.GEMINI_CLI_MODEL_PRO; else process.env.GEMINI_CLI_MODEL_PRO = saved.pro;
  check("offline, Argon's alias reads as its pinned gemini-4-argon-low", geminiCliSlug("gemini-cli-argon-latest") === `gemini-4-argon-${GEMINI_CLI_ARGON_EFFORT}`);
}

console.log("the base id survives that pin (a level suffix is stripped, never doubled)");
{
  // OFFLINE bases: what geminiCliModelSpec answers without a catalogue. The
  // floating aliases therefore read as their pinned fallback here; what they
  // resolve to against a live catalogue is `npm run test:catalogue`.
  const cases: [string, string][] = [
    ["gemini-cli-flash-latest", "gemini-3.6-flash"],
    ["gemini-cli-pro-latest", "gemini-3.1-pro"],
    // Retired pinned picks are upgraded to their alias, so they inherit the
    // same fallback — and, live, the same newest model.
    ["gemini-cli-3.1-pro-high", "gemini-3.1-pro"],
    ["gemini-cli-3.6-flash-medium", "gemini-3.6-flash"],
    // A 3.6 Pro was never served by the subscription — the upgrade keeps an old
    // saved pick on a model that exists instead of dispatching into nothing.
    ["gemini-cli-3.6-pro-low", "gemini-3.1-pro"],
    // An id nothing has retired is still read literally, level suffix stripped.
    ["gemini-cli-3.9-flash-low", "gemini-3.9-flash"],
  ];
  for (const [id, base] of cases) {
    const spec = geminiCliModelSpec(id);
    check(`${id.padEnd(30)} → --model ${spec.base} --effort ${spec.effort}`, spec.base === base, `got base "${spec.base}"`);
    check(`${id.padEnd(30)} → fused ${geminiCliSlug(id)}`,
      geminiCliSlug(id) === `${base}-${GEMINI_CLI_EFFORT}`, `got "${geminiCliSlug(id)}"`);
  }
}

console.log("the offered ids FLOAT — a pinned version in the picker is what went stale before");
{
  for (const m of GEMINI_CLI_MODELS) {
    check(`${m.id} is floating`, m.id.endsWith("-latest"), m.id);
    check(`${m.id} has a pinned fallback`, geminiCliModelSpec(m.id).base.startsWith("gemini-"), geminiCliModelSpec(m.id).base);
  }
  // Every retired id must land on something still offered, or a stored profile
  // dispatches into nothing. (gemini-cli-agent.ts asserts this at import too.)
  for (const [from, to] of Object.entries(SUBSCRIPTION_MODEL_UPGRADES)) {
    check(`${from.padEnd(30)} upgrades to an offered id`, GEMINI_CLI_MODELS.some((m) => m.id === to), to);
  }
  check("canonicalModelId leaves API ids alone", canonicalModelId("gemini-flash-latest") === "gemini-flash-latest");

  // Every PICKABLE model carries both UI languages. An English account was
  // shown "Flash (neueste)" until 2026-08-27 — silent, because the German UI
  // (the default) looked perfect.
  for (const m of [...GEMINI_MODELS, ...SUBSCRIPTION_MODELS]) {
    check(`${m.id.padEnd(26)} has a German label`, modelLabel(m, "german") === m.label && !!m.label.trim());
    check(`${m.id.padEnd(26)} has an English label`, modelLabel(m, "english") === m.labelEn && !!m.labelEn.trim());
    check(`${m.id.padEnd(26)} English label is not German`, !/neueste/i.test(m.labelEn), m.labelEn);
  }
}

console.log("no env var can lower the effort (the override was removed on purpose)");
{
  const saved = { pro: process.env.GEMINI_CLI_EFFORT_PRO, flash: process.env.GEMINI_CLI_EFFORT_FLASH, base: process.env.GEMINI_CLI_MODEL_PRO };
  process.env.GEMINI_CLI_EFFORT_PRO = "low";
  process.env.GEMINI_CLI_EFFORT_FLASH = "";
  check("GEMINI_CLI_EFFORT_PRO=low is ignored", geminiCliModelSpec("gemini-cli-3.1-pro-high").effort === GEMINI_CLI_EFFORT);
  check("GEMINI_CLI_EFFORT_FLASH='' is ignored", geminiCliModelSpec("gemini-cli-3.6-flash-high").effort === GEMINI_CLI_EFFORT);
  // The BASE override stays — it is the no-redeploy answer to Google renaming
  // an id, and it says nothing about how hard the model may think.
  process.env.GEMINI_CLI_MODEL_PRO = "gemini-4.0-pro";
  const pinned = geminiCliModelSpec("gemini-cli-3.1-pro-high");
  check("GEMINI_CLI_MODEL_PRO still repoints the base", pinned.base === "gemini-4.0-pro" && pinned.effort === GEMINI_CLI_EFFORT,
    `got ${pinned.base} / ${pinned.effort}`);
  process.env.GEMINI_CLI_EFFORT_PRO = saved.pro;
  process.env.GEMINI_CLI_EFFORT_FLASH = saved.flash;
  if (saved.base === undefined) delete process.env.GEMINI_CLI_MODEL_PRO; else process.env.GEMINI_CLI_MODEL_PRO = saved.base;
}

console.log("the offered catalogue says what the dispatcher does");
{
  for (const m of GEMINI_CLI_MODELS) {
    check(`${m.id} is a dispatch key`, isGeminiCliModel(m.id));
    // A floating id names no level, which is honest; what it must never do is
    // advertise a level the dispatcher will not use.
    check(`${m.id} advertises no effort other than ${GEMINI_CLI_EFFORT}`, !/-(low|medium)$/.test(m.id));
  }
  // The picker is a client component and reads the mirrored copy; the module
  // assertion in gemini-cli-agent.ts already throws on drift, this just names
  // the failure when it does.
  check("SUBSCRIPTION_MODELS mirrors GEMINI_CLI_MODELS",
    SUBSCRIPTION_MODELS.length === GEMINI_CLI_MODELS.length &&
    SUBSCRIPTION_MODELS.every((m, i) => m.id === GEMINI_CLI_MODELS[i].id && m.label === GEMINI_CLI_MODELS[i].label));
  // The tutor voice line dispatches "the catalogue's latest flash" — that must
  // resolve to the picker's flash entry, not a hardcoded survivor of a rename.
  check("geminiCliLatestFlashModel names the picker's flash entry",
    geminiCliLatestFlashModel() === GEMINI_CLI_MODELS.find((m) => m.id.includes("flash"))?.id,
    geminiCliLatestFlashModel());
}

if (failures) { console.error(`\n${failures} Gemini-Abo check(s) FAILED`); process.exit(1); }
console.log("\nall Gemini-Abo model-selection checks passed");
