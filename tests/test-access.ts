// @suite access
/**
 * Access-resolver tests — run with `npm run test:access`. Pure, no DB.
 *
 * `accessFor` is the single place that decides every feature gate, and its
 * rules deliberately differ per feature:
 *   • chem            — the user's preference wins in BOTH directions
 *   • notebookLm      — granted AND (preference ?? true): may only switch OFF
 *   • conceptEngine   — a setting OF the concepts grant: "team" needs both
 * Those differences are easy to "harmonise" by mistake, and getting one wrong
 * either hands out a costly feature or silently ignores a saved preference.
 * This suite pins the matrix.
 */
import { accessFor, billingWaivedForUser, lookupAccess, subscriptionOnlyForUser, FAIL_CLOSED, type EffectiveAccess } from "../src/lib/access/access";
import { USER_GRANTS } from "../src/lib/access/plans";
import { GRANT_SECTIONS, grantFlagWrite, grantSection, headerSummary, type GrantFlagName, type HeaderRow } from "../src/lib/access/admin-grants";
import type { ConceptEngine } from "../src/lib/concepts/concept-contract";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

// Deliberately NOT on any env allowlist: these rows pin the grant/preference
// rule alone, which an allowlisted address would short-circuit.
const USER = { email: "nobody@example.test", plan: "standard" };
const resolve = (cfg: Record<string, boolean | null>) => accessFor(USER, cfg);

console.log("notebookLm: grant-gated, preference may only switch OFF");
{
  type Row = { override: boolean; mode: boolean | null; effective: boolean; granted: boolean; why: string };
  const matrix: Row[] = [
    { override: false, mode: null,  effective: false, granted: false, why: "no grant, no preference" },
    { override: false, mode: true,  effective: false, granted: false, why: "NO SELF-GRANT: preference true without the grant stays off" },
    { override: false, mode: false, effective: false, granted: false, why: "no grant, preference off" },
    { override: true,  mode: null,  effective: true,  granted: true,  why: "grant with no preference defaults on" },
    { override: true,  mode: true,  effective: true,  granted: true,  why: "grant + preference on" },
    { override: true,  mode: false, effective: false, granted: true,  why: "the user's off-switch beats the grant" },
  ];
  for (const r of matrix) {
    const a = resolve({ notebookLmOverride: r.override, notebookLmMode: r.mode });
    check(`override=${String(r.override).padEnd(5)} mode=${String(r.mode).padEnd(5)} → ${String(r.effective).padEnd(5)} (${r.why})`,
      a.notebookLm === r.effective && a.notebookLmGranted === r.granted,
      `got effective=${a.notebookLm} granted=${a.notebookLmGranted}`);
  }
}

console.log("the rules really are different per feature");
{
  // Chemistry IS self-grantable — it changes rendering for one user and costs
  // nothing. NotebookLM is not: it drives a SHARED external service on the
  // owner's account. If these ever start passing identically, someone has
  // collapsed two rules that must stay apart.
  const selfGranted = resolve({ chemMode: true, chemOverride: false });
  check("chem: preference alone turns it ON", selfGranted.chem === true);
  check("notebookLm: preference alone does NOT", resolve({ notebookLmMode: true, notebookLmOverride: false }).notebookLm === false);
  check("chem: preference alone turns it OFF too", resolve({ chemMode: false, chemOverride: true }).chem === false);
}

console.log("subscriptionOnly: the grant that REMOVES the API fallback");
{
  // The only grant that can make a run FAIL rather than cost money, so it is
  // deliberately harder to switch on than the others: the flag alone does
  // nothing unless the account is also on GEMINI_SUBSCRIPTION_EMAILS. USER is
  // not on any env allowlist (see the note at the top), which is exactly the
  // account this must stay inert for — ticking the box for someone who never
  // had the subscription would otherwise fail every one of their generations.
  check("flag alone, without the subscription allowlist → still off",
    resolve({ subscriptionOnlyOverride: true }).subscriptionOnly === false);
  check("absent column → off", resolve({}).subscriptionOnly === false);
  check("flag false → off", resolve({ subscriptionOnlyOverride: false }).subscriptionOnly === false);
  // …and it is orthogonal to the other grants.
  const both = resolve({ subscriptionOnlyOverride: true, scribbleOverride: true });
  check("does not disturb the other grants", both.scribble === true);
  check("no grant turns it on by accident",
    resolve({ scribbleOverride: true, chemOverride: true, modelOverride: true, notebookLmOverride: true }).subscriptionOnly === false);

  // The other half of the rule: for an account that DOES own the subscription,
  // the flag must actually bite. `geminiSubscriptionEmail` reads the env var at
  // call time, so the allowlist can be staged here and restored after.
  const savedEnv = process.env.GEMINI_SUBSCRIPTION_EMAILS;
  process.env.GEMINI_SUBSCRIPTION_EMAILS = "owner@example.test";
  const owner = { email: "owner@example.test", plan: "personal" };
  // BOTH halves are required, and this assertion is why. The allowlist says
  // WHOSE subscription would be spent; the `modelOverride` grant says the
  // account may pick its own models at all. subscriptionOnly must imply the
  // account can actually REACH the provider — otherwise the grant does not
  // save money, it fails every generation.
  check("allowlisted + flag, but no model grant → still off",
    accessFor(owner, { subscriptionOnlyOverride: true }).subscriptionOnly === false);
  check("allowlisted + flag + model grant → the fallback is OFF",
    accessFor(owner, { subscriptionOnlyOverride: true, modelOverride: true }).subscriptionOnly === true);
  check("allowlisted without the flag → the fallback stays ON",
    accessFor(owner, { modelOverride: true }).subscriptionOnly === false);
  check("the allowlist alone never removes the fallback",
    accessFor(owner, { scribbleOverride: true }).subscriptionOnly === false);

  // THE INVARIANT that keeps the grant non-destructive: it can only ever be on
  // for an account the dispatch gate will also serve.
  for (const cfg of [
    { subscriptionOnlyOverride: true },
    { subscriptionOnlyOverride: true, modelOverride: true },
    { subscriptionOnlyOverride: true, modelOverride: false },
  ]) {
    const a = accessFor(owner, cfg);
    check(`subscriptionOnly ⇒ subscriptionProvider (${JSON.stringify(cfg)})`, !a.subscriptionOnly || a.subscriptionProvider);
  }

  // THE LEAK THIS CLOSES (BUG-02): "Eigene Modelle" is a SaaS-visible grant.
  // On its own it must NEVER open the owner's personal Google AI subscription —
  // those calls are billed at zero credits against the owner's quota.
  const saasUser = { email: "student@example.test", plan: "standard" };
  const granted = accessFor(saasUser, { modelOverride: true });
  check("a SaaS user granted own-models may pick models", granted.selfModels === true);
  check("…but may NOT reach the owner's subscription", granted.subscriptionProvider === false);
  check("…and cannot be given subscriptionOnly either",
    accessFor(saasUser, { modelOverride: true, subscriptionOnlyOverride: true }).subscriptionOnly === false);
  check("the owner WITH the grant does reach it",
    accessFor(owner, { modelOverride: true }).subscriptionProvider === true);
  check("email match is case/whitespace insensitive",
    accessFor({ email: "  OWNER@Example.TEST ", plan: "personal" }, { modelOverride: true }).subscriptionProvider === true);
  check("a null email never matches", accessFor({ email: null, plan: "personal" }, { modelOverride: true }).subscriptionProvider === false);
  if (savedEnv === undefined) delete process.env.GEMINI_SUBSCRIPTION_EMAILS; else process.env.GEMINI_SUBSCRIPTION_EMAILS = savedEnv;
  check("with an EMPTY allowlist nobody reaches the subscription",
    accessFor(owner, { modelOverride: true, subscriptionOnlyOverride: true }).subscriptionProvider === false);
}

console.log("concepts: Konzept-Lernen only where it is granted");
{
  // The grant switches per-concept learning on (docs/concepts.md); since v1 left
  // (2026-11-29) an account without it has nothing to study.
  check("absent column → off", resolve({}).concepts === false);
  check("grant false → off", resolve({ conceptsOverride: false }).concepts === false);
  check("grant null → off", resolve({ conceptsOverride: null }).concepts === false);
  check("grant true → on", resolve({ conceptsOverride: true }).concepts === true);
  check("no other grant drags it in",
    resolve({ modelOverride: true, scribbleOverride: true, chemOverride: true, notebookLmOverride: true }).concepts === false);
  check("granting it drags no other grant in", (() => {
    const a = resolve({ conceptsOverride: true });
    return a.scribble === false && a.chem === false && a.notebookLm === false && a.selfModels === false;
  })());
  // No admin OR-in: v2 is switched on per account, deliberately, in /admin.
  const savedAdmins = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = "boss@example.test";
  check("an admin email without the grant does not get it",
    accessFor({ email: "boss@example.test", plan: "standard" }, {}).concepts === false);
  if (savedAdmins === undefined) delete process.env.ADMIN_EMAILS; else process.env.ADMIN_EMAILS = savedAdmins;
  check("no user, no config → off (fail-closed)", accessFor(null, null).concepts === false);
  const grant = USER_GRANTS.find((g) => g.key === "concepts");
  check("the admin toggle writes the column the resolver reads", grant?.flag === "conceptsOverride");
}

console.log("conceptEngine: the team engine only with the grant AND the column");
{
  // Every phase of the team build ships dark: an account runs the ladder until
  // the owner flips `AppConfig.conceptEngine` in /admin. The column alone must
  // never switch engines (it is inert without the grant), and nothing but the
  // exact value "team" may leave the ladder.
  type EngineCfg = { conceptsOverride?: boolean | null; conceptEngine?: string | null };
  const engine = (cfg: EngineCfg | null) => accessFor(USER, cfg).conceptEngine;
  type Row = { granted: boolean | null | undefined; column: string | null | undefined; want: "ladder" | "team"; why: string };
  const matrix: Row[] = [
    { granted: undefined, column: undefined, want: "ladder", why: "no grant, no column (the default)" },
    { granted: true,      column: undefined, want: "ladder", why: "the grant alone keeps the ladder" },
    { granted: true,      column: null,      want: "ladder", why: "grant + a null column" },
    { granted: true,      column: "ladder",  want: "ladder", why: "grant + the column's default" },
    { granted: true,      column: "team",    want: "team",   why: "grant + column: the ONE way in" },
    { granted: false,     column: "team",    want: "ladder", why: "NO GRANT: the column alone is inert" },
    { granted: null,      column: "team",    want: "ladder", why: "a null grant is no grant" },
    { granted: undefined, column: "team",    want: "ladder", why: "an absent grant is no grant" },
    { granted: true,      column: "Team",    want: "ladder", why: "case matters — only the exact value" },
    { granted: true,      column: " team",   want: "ladder", why: "whitespace is not trimmed into a switch" },
    { granted: true,      column: "teams",   want: "ladder", why: "a near miss stays on the ladder" },
    { granted: true,      column: "",        want: "ladder", why: "an empty string stays on the ladder" },
  ];
  // undefined = the key is absent from the row, not present with a null.
  const cfgOf = (r: Row): EngineCfg => ({
    ...(r.granted === undefined ? {} : { conceptsOverride: r.granted }),
    ...(r.column === undefined ? {} : { conceptEngine: r.column }),
  });
  const label = (r: Row) => `grant=${String(r.granted).padEnd(9)} column=${(r.column === undefined ? "absent" : JSON.stringify(r.column)).padEnd(8)}`;
  for (const r of matrix) {
    const got = engine(cfgOf(r));
    check(`${label(r)} → ${r.want.padEnd(6)} (${r.why})`, got === r.want, `got ${got}`);
  }
  check("no config row → ladder", engine(null) === "ladder");
  check("no user, no config → ladder", accessFor(null, null).conceptEngine === "ladder");

  // The invariant the whole rollout leans on: "team" implies Konzept-Lernen.
  for (const r of matrix) {
    const a = accessFor(USER, cfgOf(r));
    check(`team ⇒ concepts (${label(r).replace(/\s+/g, " ")})`, a.conceptEngine !== "team" || a.concepts === true);
  }

  // No admin OR-in: an admin account runs the team engine only when it was
  // granted and flipped like any other.
  const savedAdmins = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = "boss@example.test";
  const boss = { email: "boss@example.test", plan: "personal" };
  check("an admin email with the column but without the grant → ladder",
    accessFor(boss, { conceptEngine: "team" }).conceptEngine === "ladder");
  check("an admin email with grant + column → team",
    accessFor(boss, { conceptsOverride: true, conceptEngine: "team" }).conceptEngine === "team");
  if (savedAdmins === undefined) delete process.env.ADMIN_EMAILS; else process.env.ADMIN_EMAILS = savedAdmins;

  // The engine is a setting of the concepts grant, orthogonal to everything else.
  const team = accessFor(USER, { conceptsOverride: true, conceptEngine: "team" });
  check("team drags no model or subscription grant in",
    team.selfModels === false && team.subscriptionProvider === false && team.subscriptionOnly === false);
  check("team changes nothing about billing", team.billed === true && team.plan === "standard");
  const allOn = resolve({ modelOverride: true, scribbleOverride: true, chemOverride: true, notebookLmOverride: true,
    dailyReadingOverride: true, uniPortalOverride: true, subscriptionOnlyOverride: true });
  check("no other grant switches the engine", allOn.conceptEngine === "ladder");

  // access.ts spells the union out (so access never imports the concepts domain);
  // these two identity functions fail typecheck the moment either side gains a value
  // (parameters, unlike initialised consts, are never narrowed).
  const toContract = (e: EffectiveAccess["conceptEngine"]): ConceptEngine => e;
  const fromContract = (e: ConceptEngine): EffectiveAccess["conceptEngine"] => e;
  check("the resolver's engine type equals concept-contract.ts › ConceptEngine",
    fromContract(toContract(FAIL_CLOSED.conceptEngine)) === "ladder");

  // The engine is a two-valued setting, not a boolean grant: were it listed in
  // USER_GRANTS, the admin panel would render the string "ladder" as a truthy,
  // always-on grant pill. The concepts pill writes it instead (grantFlagWrite, below).
  check("the engine is not an admin grant toggle",
    !USER_GRANTS.some((g) => (g.flag as string) === "conceptEngine" || (g.key as string) === "conceptEngine"));
}

console.log("failing closed");
{
  const empty = accessFor(null, null);
  check("no user, no config → notebookLm off", empty.notebookLm === false && empty.notebookLmGranted === false);
  check("no user, no config → billed", empty.billed === true);
  // Failing closed here means KEEPING the fallback: a broken lookup must never
  // convert a working (if metered) run into a hard failure.
  check("no user, no config → the API fallback stays on", empty.subscriptionOnly === false);
  check("no user, no config → no Konzept-Lernen", empty.concepts === false);
  const undef = resolve({});
  check("config present but columns absent → off", undef.notebookLm === false && undef.notebookLmGranted === false);

  // The object accessForUser returns when the user is missing or the lookup
  // throws — pinned directly, not through a look-alike resolution.
  check("FAIL_CLOSED → Konzept-Lernen off", FAIL_CLOSED.concepts === false);
  check("FAIL_CLOSED → the ladder engine, never the team", FAIL_CLOSED.conceptEngine === "ladder");
  check("FAIL_CLOSED → billed, no subscription", FAIL_CLOSED.billed === true && FAIL_CLOSED.subscriptionProvider === false && FAIL_CLOSED.subscriptionOnly === false);
}

console.log("the admin grants are wired to the resolver");
{
  // Every grant's `key` must name a real EffectiveAccess field, or the admin
  // panel's effective-state pill reads undefined and always renders "off".
  const sample = resolve({});
  check("USER_GRANTS is not empty", USER_GRANTS.length > 0);
  for (const g of USER_GRANTS) {
    check(`grant "${g.key}" resolves to a real access field`, g.key in sample);
    check(`grant "${g.key}" carries both labels`, !!g.de && !!g.en && !!g.hint.de && !!g.hint.en);
  }
  const nlm = USER_GRANTS.find((g) => g.key === "notebookLm");
  check("…and points at the AppConfig column the resolver reads", nlm?.flag === "notebookLmOverride");
}

console.log("the admin row: one switch, four sections, the header (src/lib/access/admin-grants.ts)");
{
  // Owner, 2026-10-15: „Konzept-Lernen“ on = the team engine, off = no Konzept-Lernen (v1 left on 2026-11-29).
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const on = grantFlagWrite("conceptsOverride", true), off = grantFlagWrite("conceptsOverride", false);
  check("concepts on → the grant AND engine team, in one write", same(on, { conceptsOverride: true, conceptEngine: "team" }));
  check("concepts off → the grant only: the stored engine stays", same(off, { conceptsOverride: false }));
  check("…what on writes resolves to the team", accessFor(USER, on).conceptEngine === "team");
  check("…off over a stored team resolves to no concepts, no team",
    !accessFor(USER, { ...on, ...off }).concepts && accessFor(USER, { ...on, ...off }).conceptEngine === "ladder");
  for (const g of USER_GRANTS) if (g.key !== "concepts") for (const v of [true, false])
    check(`${g.flag} = ${v} → that flag alone`, same(grantFlagWrite(g.flag, v), { [g.flag]: v }));

  // Every grant sits in exactly one section; the membership is the owner's layout.
  for (const g of USER_GRANTS) check(`grant "${g.key}" sits in one section`, GRANT_SECTIONS.filter((s) => s.keys.includes(g.key)).length === 1);
  check("sections in order: Lernen, Extras, KI & Kosten (the v1 section left on 2026-11-29)",
    same(GRANT_SECTIONS.map((s) => s.de), ["Lernen", "Extras", "KI & Kosten"]));
  const want: Record<string, string[]> = {
    learn: ["concepts", "scribble", "chem"], extras: ["uniPortal", "dailyReading", "notebookLm"],
    ai: ["selfModels", "subscriptionOnly"],
  };
  for (const s of GRANT_SECTIONS) check(`section ${s.id} holds ${want[s.id].join(", ")}`, same(s.keys, want[s.id]));
  check("grantSection: the switch → learn", grantSection("concepts") === "learn");

  // The collapsed header: a mode chip, „Kostenfrei“, then the other grants (never the switch itself).
  const none = Object.fromEntries(USER_GRANTS.map((g) => [g.flag, false as boolean])) as Record<GrantFlagName, boolean>;
  const row = (p: Partial<HeaderRow>): HeaderRow => ({ ...none, plan: "standard", conceptEngine: "ladder", ...p });
  check("off → „Quiz pro Vorlesung“, neutral, keine Extras",
    same(headerSummary(row({ conceptEngine: "team" })), { mode: { label: "Quiz pro Vorlesung", tone: "neutral" }, free: false, others: [] }));
  check("on + team → „Team“, accent; the switch is not an extra",
    same(headerSummary(row({ conceptsOverride: true, conceptEngine: "team" })).mode, { label: "Team", tone: "accent" }) &&
    headerSummary(row({ conceptsOverride: true, conceptEngine: "team" })).others.length === 0);
  check("on + any other engine → „Leiter (alt)“", headerSummary(row({ conceptsOverride: true })).mode.label === "Leiter (alt)");
  const extras = headerSummary(row({ plan: "personal", scribbleOverride: true, uniPortalOverride: true, conceptsOverride: true, conceptEngine: "team" }));
  check("personal → free; the others in USER_GRANTS order", extras.free && same(extras.others, ["Scribble", "Uni-Portal"]));
  check("an old vip plan is billed, not free", !headerSummary(row({ plan: "vip" })).free);
}

// The one async check: everything above is pure, so it stays synchronous and
// the report waits for this instead of the other way round.
(async () => {
  console.log("the dispatch's own lookup");
  // generateContentWithRetry calls this with a possibly-undefined userId (the
  // measurement harness passes none). No user means no grant — and must never
  // mean "no fallback", which would fail those calls outright.
  check("no userId → fallback stays on", (await subscriptionOnlyForUser(undefined)) === false);
  check("empty userId → fallback stays on", (await subscriptionOnlyForUser("")) === false);

  console.log("a failed lookup is never remembered as an answer (bug sweep 2026-11-26)");
  {
    // The user read is stubbed: "ok" answers a personal (free) account, "fail" throws as Turso does on a dead socket,
    // "blip" throws on every first read only. No database is opened.
    const { prisma } = await import("../src/lib/db");
    const users = prisma.user as unknown as { findUnique: (...a: unknown[]) => Promise<unknown> };
    let mode: "ok" | "fail" | "blip" = "ok", reads = 0;
    users.findUnique = async () => {
      reads++;
      if (mode === "fail" || (mode === "blip" && reads % 2 === 1)) throw new TypeError("fetch failed", { cause: new Error("other side closed") });
      return { email: "student@example.test", plan: "personal", appConfig: null };
    };
    const realNow = Date.now;
    try {
      mode = "fail"; reads = 0;
      const failed = await lookupAccess("u-fail");
      check("a lookup that throws twice: FAIL_CLOSED, marked failed, after one retry", failed.failed && failed.access === FAIL_CLOSED && reads === 2);
      mode = "blip"; reads = 0;
      const blip = await lookupAccess("u-blip");
      check("one throw, then a read: the read's answer, not failed", !blip.failed && blip.access.billed === false && reads === 2);
      mode = "fail";
      check("no answer read yet: billed for this call alone (fail closed)", (await billingWaivedForUser("u1")) === false);
      mode = "ok"; reads = 0;
      check("…and not remembered: the next call reads again and is free", (await billingWaivedForUser("u1")) === true && reads === 1);
      check("a read answer is cached for its minute (no read)", (await billingWaivedForUser("u1")) === true && reads === 1);
      Date.now = () => realNow() + 61_000;
      mode = "fail"; reads = 0;
      check("expired and the lookup fails: the last answer read still serves", (await billingWaivedForUser("u1")) === true && reads === 2);
      mode = "ok"; reads = 0;
      check("…not cached either: the next call reads again", (await billingWaivedForUser("u1")) === true && reads === 1);
    } finally {
      Date.now = realNow;
      mode = "ok";
    }
  }

  if (failures) { console.error(`\n${failures} access check(s) FAILED`); process.exit(1); }
  console.log("\nall access checks passed");
})();
