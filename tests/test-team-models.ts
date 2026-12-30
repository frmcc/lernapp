// @suite teamdrain
/**
 * Which model a Konzept-Lernen team task runs on (`src/lib/team/team-models.ts`,
 * docs/concepts-team-models.md › "Modelle je Rolle") — pure: no database, no model call, no dotenv. Second file of `npm run
 * test:teamdrain`, split out of tests/test-team-drain.ts along its size cap (P9g): the drainer
 * file keeps the account's config read and the drain's floor; the resolution pins live here.
 *
 * Pinned: the tier defaults per provider; TEAM_ALL_FLASH off (the role structure, one edit back),
 * TEAM_ABO_FLASH_MODEL ("latest" and a concrete id), TEAM_ALL_FLASH on (no role at either tier on a
 * pro id), the effort. [P9g] The per-role exception TEAM_PRO_ROLES: empty (the owner's choice for
 * run 6, 2026-10-02) changes nothing; `["builder"]` puts every builder task on its pro pick exactly
 * as with TEAM_ALL_FLASH off, every other role stays on the flash; the floor (3.8) never binds the
 * pro id and still binds every flash id, so nothing runs a 3.6 flash — v1's call has no floor.
 * [owner, 2026-11-06] A role's own Settings pick (`team-role-picks.ts`: Flash or Argon) wins at either tier over
 * TEAM_ALL_FLASH, TEAM_PRO_ROLES and the „Themen-Scan“ pick; the sheet lists every role exactly once and offers only
 * the Abo's Flash and Argon; the floor binds Argon too.
 */
import { readFileSync } from "node:fs";
import { TEAM_ROLES, type TeamRole } from "../src/lib/concepts/concept-team-contract";
import { teamModelFor, proDefault, flashDefault, TEAM_ABO_FLASH_MODEL, aboFlashModel, TEAM_ALL_FLASH, TEAM_PRO_ROLES, TEAM_ABO_FLASH_FLOOR as FLOOR } from "../src/lib/team/team-models";
import { GEMINI_CLI_EFFORT, geminiCliModelSpec, isGeminiCliModel } from "../src/lib/llm/gemini-cli-models";
import { belowFlashFloor, flashFloorFor, relayModelAtFloor } from "../src/lib/llm/gemini-cli-catalogue";
import { TEAM_ROLE_DEFAULTS, TEAM_ROLE_GROUPS, TEAM_ROLE_MODELS, teamRoleStepKey } from "../src/lib/team/team-role-picks";
import { SUBSCRIPTION_MODELS } from "../src/lib/llm/gemini-models";

// The offline base of an Abo id reads these pins (per call); a shell that set one would move every base below.
delete process.env.GEMINI_CLI_MODEL_FLASH;
delete process.env.GEMINI_CLI_MODEL_PRO;

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}

function main() {
  type Cfg = { defaultModel: string; stepModels: Record<string, string> };
  const TIERS = ["pro", "flash"] as const;
  const isPro = (id: string) => /-pro(-|$)/.test(id);

  console.log("tier defaults, TEAM_ALL_FLASH off, TEAM_ABO_FLASH_MODEL, TEAM_ALL_FLASH on (moved from tests/test-team-drain.ts)");
  check("tier defaults follow the default model's provider", proDefault("gemini-cli-flash-latest") === "gemini-cli-pro-latest" && flashDefault("gemini-cli-pro-latest") === "gemini-cli-flash-latest" && proDefault("gemini-2.5-flash") === "gemini-pro-latest" && flashDefault("gemini-pro-latest") === "gemini-flash-latest" && proDefault("muse-spark") === "muse-spark");
  const picks = { defaultModel: "gemini-cli-pro-latest", stepModels: { blueprint: "gemini-pro-latest", topic_scan: "gemini-flash-latest" } };
  // TEAM_ALL_FLASH off: the role structure switching back restores (one edit).
  const off = (r: TeamRole, tier: "pro" | "flash", c: Cfg, pin: typeof TEAM_ABO_FLASH_MODEL = TEAM_ABO_FLASH_MODEL) => teamModelFor(r, tier, c, pin, false);
  check("switched off: pro roles take their family's pick, every flash task topic_scan's", off("reader", "pro", picks) === "gemini-pro-latest" && off("author_depth", "pro", picks) === "gemini-cli-pro-latest" && off("grader_micro", "flash", picks) === "gemini-flash-latest" && off("verifier", "pro", picks) === "gemini-pro-latest");
  // P6b (real-run finding 5): ONE constant maps the team's Abo flash tier.
  const aboCfg = { defaultModel: "gemini-cli-pro-latest", stepModels: {} as Record<string, string> };
  const scan = (m: string) => ({ ...aboCfg, stepModels: { topic_scan: m } });
  check("TEAM_ABO_FLASH_MODEL \"latest\": flash tasks run what they ran before (the floating alias, a pick as picked)",
    TEAM_ABO_FLASH_MODEL === "latest" && aboFlashModel() === "gemini-cli-flash-latest" && off("verifier", "flash", aboCfg) === "gemini-cli-flash-latest" &&
    off("builder", "flash", scan("gemini-cli-3.6-flash-high")) === "gemini-cli-3.6-flash-high");
  const pin = "gemini-cli-3.8-flash-medium" as const;
  check("…a concrete id is one edit: every flash task on the Abo's floating flash (no pick, the alias picked, a retired flash id) runs it; pro roles, the API, Muse and another pinned pick do not",
    off("verifier", "flash", aboCfg, pin) === pin && off("builder", "flash", aboCfg, pin) === pin && off("item_check", "flash", scan("gemini-cli-flash-latest"), pin) === pin &&
    off("grader_micro", "flash", scan("gemini-cli-3.6-flash-high"), pin) === pin && off("reader", "pro", aboCfg, pin) === "gemini-cli-pro-latest" &&
    off("verifier", "flash", picks, pin) === "gemini-flash-latest" && off("verifier", "flash", { defaultModel: "muse-spark", stepModels: {} }, pin) === "muse-spark" &&
    off("verifier", "flash", scan("gemini-cli-3.7-flash-high"), pin) === "gemini-cli-3.7-flash-high");
  const on = [aboCfg, picks, scan("gemini-cli-pro-latest"), scan("gemini-cli-3.1-pro-high"), { defaultModel: "gemini-pro-latest", stepModels: {} }];
  check("TEAM_ALL_FLASH on: no role, at either tier, resolves to a pro id (a pro pick moves to its provider's flash)",
    on.every((c) => TEAM_ROLES.every((r) => (["pro", "flash"] as const).every((tier) => !/-pro(-|$)/.test(teamModelFor(r, tier, c))))) && teamModelFor("reader", "pro", aboCfg) === "gemini-cli-flash-latest");
  check("…but every Abo call runs at GEMINI_CLI_EFFORT: a -medium id pins the flash version, not its thinking",
    GEMINI_CLI_EFFORT === "high" && geminiCliModelSpec(pin).base === "gemini-3.8-flash" && geminiCliModelSpec(pin).effort === "high");

  console.log("[P9g] the per-role exception TEAM_PRO_ROLES beside TEAM_ALL_FLASH");
  // Every config the team may meet: Abo defaults (no pick, the alias, a pro pick, a 3.6 and a 3.7 pick, a blueprint pick), the API, Muse.
  const abo: Cfg[] = [aboCfg, scan("gemini-cli-flash-latest"), scan("gemini-cli-pro-latest"), scan("gemini-cli-3.1-pro-high"), scan("gemini-cli-3.6-flash-high"),
    scan("gemini-cli-3.7-flash-high"), { ...aboCfg, stepModels: { blueprint: "gemini-cli-3.1-pro-high" } }];
  const all: Cfg[] = [...abo, picks, { defaultModel: "gemini-pro-latest", stepModels: {} }, { defaultModel: "muse-spark", stepModels: {} }];
  const every = (f: (r: TeamRole, tier: "pro" | "flash", c: Cfg) => boolean, cfgs: readonly Cfg[] = all, roles: readonly TeamRole[] = TEAM_ROLES) =>
    cfgs.every((c) => roles.every((r) => TIERS.every((tier) => f(r, tier, c))));
  const builders = (r: TeamRole, tier: "pro" | "flash", c: Cfg, aboFlash: typeof TEAM_ABO_FLASH_MODEL = TEAM_ABO_FLASH_MODEL) => teamModelFor(r, tier, c, aboFlash, true, ["builder"]);
  const others = TEAM_ROLES.filter((r) => r !== "builder");

  check("empty by default (the owner chose „stay on Flash“ for run 6): every role at either tier resolves exactly as with the list empty, so no role on a pro id",
    TEAM_ALL_FLASH && TEAM_PRO_ROLES.length === 0 && every((r, tier, c) => teamModelFor(r, tier, c) === teamModelFor(r, tier, c, TEAM_ABO_FLASH_MODEL, true, []))
    && every((r, tier, c) => !isPro(teamModelFor(r, tier, c)), abo) && teamModelFor("builder", "pro", aboCfg) === "gemini-cli-flash-latest");
  check("[\"builder\"]: a builder task resolves as with TEAM_ALL_FLASH off — its pro tier the Abo's pro on an Abo default, its family's pick (blueprint) when there is one",
    builders("builder", "pro", aboCfg) === "gemini-cli-pro-latest" && builders("builder", "pro", picks) === "gemini-pro-latest"
    && builders("builder", "pro", abo[6]) === "gemini-cli-3.1-pro-high" && builders("builder", "pro", scan("gemini-cli-3.6-flash-high")) === "gemini-cli-pro-latest"
    && every((r, tier, c) => builders(r, tier, c) === off(r, tier, c) && builders(r, tier, c, pin) === off(r, tier, c, pin), all, ["builder"]),
    { aboCfg: builders("builder", "pro", aboCfg), picks: builders("builder", "pro", picks) });
  check("…every other role stays on the flash, unchanged by the list (a pro „Themen-Scan“ pick still moves to its flash)",
    every((r, tier, c) => builders(r, tier, c) === teamModelFor(r, tier, c) && builders(r, tier, c, pin) === teamModelFor(r, tier, c, pin), all, others)
    && every((r, tier, c) => !isPro(builders(r, tier, c)), abo, others) && builders("verifier", "pro", scan("gemini-cli-pro-latest")) === "gemini-cli-flash-latest"
    && builders("reader", "pro", aboCfg) === "gemini-cli-flash-latest");
  check("…another role listed moves only itself (the verifier on its pro, the builders back on the flash)",
    teamModelFor("verifier", "pro", picks, TEAM_ABO_FLASH_MODEL, true, ["verifier"]) === "gemini-pro-latest" && teamModelFor("builder", "pro", picks, TEAM_ABO_FLASH_MODEL, true, ["verifier"]) === "gemini-flash-latest");

  // The floor every team call carries (team-exec.ts) binds an Abo flash id only; v1 and the ladder pass none.
  const floorOf = (id: string) => flashFloorFor(id, FLOOR);
  const sentBase = (id: string) => geminiCliModelSpec(relayModelAtFloor(id, floorOf(id))).base;
  check("the floor is gemini-3.8-flash: never on a builder's pro id, on every Abo flash id — every other role's, a flash-tier builder task's",
    FLOOR === "gemini-3.8-flash" && abo.every((c) => isPro(builders("builder", "pro", c)) && floorOf(builders("builder", "pro", c)) === null)
    && every((r, tier, c) => floorOf(builders(r, tier, c)) === (isPro(builders(r, tier, c)) ? null : FLOOR), abo)
    && every((r, tier, c) => floorOf(builders(r, tier, c)) === FLOOR, abo, others) && every((r, tier, c) => floorOf(teamModelFor(r, tier, c)) === FLOOR, abo),
    { builder: floorOf(builders("builder", "pro", aboCfg)), verifier: floorOf(builders("verifier", "pro", aboCfg)) });
  check("…so nothing runs a 3.6 flash: the alias (offline 3.6), a 3.6 and a 3.7 pick are sent at 3.8, with the list empty or [\"builder\"]",
    every((r, tier, c) => [teamModelFor(r, tier, c), builders(r, tier, c)].every((id) => isPro(id) || !belowFlashFloor(sentBase(id), FLOOR)), abo)
    && sentBase("gemini-cli-flash-latest") === "gemini-3.8-flash" && sentBase("gemini-cli-3.6-flash-high") === "gemini-3.8-flash" && sentBase("gemini-cli-3.7-flash-high") === "gemini-3.8-flash"
    && sentBase(pin) === "gemini-3.8-flash",
    { alias: sentBase("gemini-cli-flash-latest"), picked36: sentBase("gemini-cli-3.6-flash-high") });
  check("…the counterparts: without a floor (v1, the ladder) the alias is offline 3.6 and a 3.6 pick stays 3.6; the API and Muse carry no floor",
    geminiCliModelSpec(relayModelAtFloor("gemini-cli-flash-latest", flashFloorFor("gemini-cli-flash-latest", null))).base === "gemini-3.6-flash"
    && relayModelAtFloor("gemini-cli-3.6-flash-high", null) === "gemini-cli-3.6-flash-high" && belowFlashFloor("gemini-3.6-flash", FLOOR)
    && floorOf("gemini-flash-latest") === null && floorOf("muse-spark") === null && !isGeminiCliModel(builders("verifier", "flash", picks)));

  console.log("[owner, 2026-11-06] a role's own pick in Settings (Flash or Argon) wins, at either tier");
  const listed = TEAM_ROLE_GROUPS.flatMap((g) => g.roles.map((r) => r.role));
  check("the sheet lists every team role exactly once", listed.length === TEAM_ROLES.length && new Set(listed).size === listed.length && TEAM_ROLES.every((r) => listed.includes(r)),
    TEAM_ROLES.filter((r) => !listed.includes(r)));
  check("it offers only the Abo's floating Flash and Argon, both selectable ids",
    TEAM_ROLE_MODELS.map((m) => m.id).join() === "gemini-cli-flash-latest,gemini-cli-argon-latest" && TEAM_ROLE_MODELS.every((m) => SUBSCRIPTION_MODELS.some((s) => s.id === m.id)));
  check("a role's key is team:<role>, ≤ 60 characters (the settings route's limit)", teamRoleStepKey("author_procedure") === "team:author_procedure" && TEAM_ROLES.every((r) => teamRoleStepKey(r).length <= 60));
  const own = { defaultModel: "gemini-cli-flash-latest", stepModels: { topic_scan: "gemini-cli-flash-latest", [teamRoleStepKey("reader")]: "gemini-cli-argon-latest", [teamRoleStepKey("grader_micro")]: "gemini-cli-flash-latest" } };
  check("the reader's Argon wins at both tiers, under TEAM_ALL_FLASH and with the role on TEAM_PRO_ROLES",
    TIERS.every((t) => teamModelFor("reader", t, own) === "gemini-cli-argon-latest" && teamModelFor("reader", t, own, TEAM_ABO_FLASH_MODEL, false) === "gemini-cli-argon-latest"
      && teamModelFor("reader", t, own, TEAM_ABO_FLASH_MODEL, true, ["reader"]) === "gemini-cli-argon-latest"));
  check("every other role resolves as before (the Themen-Scan pick) — but the ones with a default of their own", TEAM_ROLES.filter((r) => r !== "reader" && !TEAM_ROLE_DEFAULTS[r]).every((r) => TIERS.every((t) => teamModelFor(r, t, own) === "gemini-cli-flash-latest")));
  console.log("[owner, 2026-11-29] the brief director's own default: Gemini 4 Neon at medium, until he sets something for the role");
  const NEON = "gemini-cli-exact-gemini-4-neon", bk = teamRoleStepKey("brief_design"), briefCfg = { defaultModel: "gemini-cli-flash-latest", stepModels: { topic_scan: "gemini-cli-flash-latest" } };
  check("nothing set for the role on an Abo account: Neon at medium, at either tier, whatever „Alle Rollen“ says", JSON.stringify(TEAM_ROLE_DEFAULTS.brief_design) === JSON.stringify({ model: NEON, effort: "medium", de: "Gemini 4 Neon", en: "Gemini 4 Neon" })
    && TIERS.every((t) => teamModelFor("brief_design", t, briefCfg) === `${NEON}-medium` && teamModelFor("brief_design", t, own) === `${NEON}-medium`));
  check("[owner, 2026-12-30] the tutors run on Neon too: the module tutor and the head tutor think at high, the follow-up author at medium; no other role has a default",
    Object.keys(TEAM_ROLE_DEFAULTS).sort().join() === "author_follow,brief_design,lead,tutor" && (["tutor", "lead"] as const).every((r) => TIERS.every((t) => teamModelFor(r, t, briefCfg) === `${NEON}-high`))
    && TIERS.every((t) => teamModelFor("author_follow", t, briefCfg) === `${NEON}-medium`));
  check("his own pick for the role replaces the model (no level carried over), his own level the level; a model-wide level for Neon does not outrank the role's default",
    teamModelFor("brief_design", "flash", { ...briefCfg, stepModels: { ...briefCfg.stepModels, [bk]: "gemini-cli-argon-latest" } }) === "gemini-cli-argon-latest"
    && teamModelFor("brief_design", "flash", { ...briefCfg, stepModels: { ...briefCfg.stepModels, [`effort:step:${bk}`]: "high" } }) === `${NEON}-high`
    && teamModelFor("brief_design", "flash", { ...briefCfg, stepModels: { ...briefCfg.stepModels, [`effort:model:${NEON}`]: "xhigh" } }) === `${NEON}-medium`);
  check("an account whose team does not run on the Abo never lands on it by this default (root rule 2)",
    teamModelFor("brief_design", "flash", { defaultModel: "gemini-flash-latest", stepModels: {} }) === "gemini-flash-latest" && !isGeminiCliModel(teamModelFor("brief_design", "flash", { defaultModel: "muse-spark", stepModels: {} })));
  check("a role's Flash pick follows a concrete TEAM_ABO_FLASH_MODEL like the Themen-Scan pick does; its Argon never",
    teamModelFor("grader_micro", "flash", own, "gemini-cli-3.8-flash") === aboFlashModel("gemini-cli-3.8-flash") && teamModelFor("reader", "pro", own, "gemini-cli-3.8-flash") === "gemini-cli-argon-latest");
  check("the floor binds the Argon pick (the team's rules: no ladder, no API) and still never a pro id",
    flashFloorFor("gemini-cli-argon-latest", FLOOR) === FLOOR && flashFloorFor("gemini-cli-pro-latest", FLOOR) === null && relayModelAtFloor("gemini-cli-argon-latest", FLOOR) === "gemini-cli-argon-latest");

  // The route needs a next-auth session no suite stubs, so its text is read (tests/suites.json textPins). The cache's
  // own forget is pinned in tests/test-team-drain.ts („the account's picks are read once per 5 min“).
  console.log("[backend sweep 2026-11-26, C7] a pick in /admin › „Modelle“ reaches the next team slice, not after TEAM_MODEL_CACHE_MS");
  const route = readFileSync(new URL("../src/app/api/admin/models/route.ts", import.meta.url), "utf8");
  const block = (action: string) => route.split(`if (action === "${action}")`)[1]?.split(/\n {4}if \(action === "/)[0] ?? "";
  const forgetsAfterWrite = (action: string, call: string) => {
    const b = block(action), write = b.indexOf(".upsert("), forget = b.indexOf(call);
    return write > 0 && forget > write && forget < b.lastIndexOf("return NextResponse.json(");
  };
  check("the global defaults (every account without its own models reads them): the whole cache forgotten after the write",
    forgetsAfterWrite("set_global_nonvip", "forgetTeamModelConfig();"), block("set_global_nonvip").slice(0, 80));
  check("an account's models pinned: that account's config forgotten after the write", forgetsAfterWrite("set_user_models", "forgetTeamModelConfig(userId);"));

  if (failures) {
    console.error(`\n${failures} team model check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll team model checks passed.");
}

main();
