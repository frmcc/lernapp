// @suite conceptsim
/**
 * Konzept-Lernen team engine — the algorithm's levers stay in step (owner, 2026-11-24: „when I make adjustments with AI on
 * this there is an AI instruction that really makes sure the algorithm fits with changes“). Pure: no database, no model.
 * The instruction is `docs/concepts-algorithm.md` (named by `src/lib/concepts/AGENTS.md` and the root note); this suite is
 * its guard, so a change that skips it fails here:
 * §1 every rule that rests a module's rows (`concept-t1-only.ts › SCOPE_RULES`) and the exam format, ticked-case and upload levers have a
 *    row in `scripts/concept-semester-sim-variants.ts › LEVERS` — with simulator variants that exist, or a reason why none —
 *    and a line in the instruction;
 * §2 the simulator models each lever as the app's rule reads it (the past semesters' minutes, the profile of a ticked exam);
 * §3 at his real load — 10 uploads a week — a lever must not cost him the exam: against „C·u10“, seeds 1–3, the T1 recall on
 *    exam day of each lever's variant stays within its tolerance. Deterministic per seed (tests/test-concept-sim.ts).
 *    „Aufholen“ acts only in a term he fell behind in, so it is measured there: his nine idle weeks, with it against without;
 *    „Klausur-Sprint“ in its own module, against the normal planner started as late.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runTeam, type RunStats } from "../scripts/concept-semester-sim";
import { LEVERS, PAST_SEMESTER, VARIANTS, examProfileOf, pastMinutesOf, policyFor, type Variant } from "../scripts/concept-semester-sim-variants";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { openDepthShare, practiceClosedShare } from "../src/lib/concepts/concept-profile";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const variant = (name: string): Variant => {
  const v = VARIANTS.find((x) => x.name === name);
  if (!v) throw new Error(`no variant ${name}`);
  return v;
};

async function main() {
  // §1 the registry
  console.log("§1 every lever has its row, its variants and its line");
  // read as text: concept-t1-only.ts imports the database client, which this pure suite never loads
  const rules = /export const SCOPE_RULES: readonly string\[\] = \["on", \.\.\.EXTRA_SWITCHES, "past", "project"\];/.test(read("src/lib/concepts/concept-t1-only.ts"));
  const extra = /const STRICT_SWITCHES = \[([^\]]*)\] as const;[\s\S]*?const EXTRA_SWITCHES = \[\.\.\.STRICT_SWITCHES, ([^\]]*)\] as const;/.exec(read("src/lib/concepts/concept-t1-only.ts"));
  const names = (s: string) => [...s.matchAll(/"([a-zA-Z0-9]+)"/g)].map((m) => m[1]);
  const scope = extra ? ["on", ...names(extra[1]), ...names(extra[2]), "past", "project"] : [];
  const levers = LEVERS.map((l) => l.lever);
  check("the module-scope rules are read from concept-t1-only.ts (SCOPE_RULES = „Nur T1“, every stored switch, past, project)", rules && scope.length >= 5, scope);
  check("every module-scope rule, the exam format, the ticked cases and the uploads a week are levers; no lever twice",
    [...scope, "examFormat", "uploads", "caseTicks"].every((r) => levers.includes(r)) && new Set(levers).size === levers.length, { scope, levers });
  const missing = LEVERS.flatMap((l) => l.variants.filter((n) => !VARIANTS.some((v) => v.name === n)).map((n) => `${l.lever}: ${n}`));
  check("every variant a lever names is in the simulator's sweep", missing.length === 0, missing);
  check("a lever without a variant says what stands in for one", LEVERS.every((l) => l.variants.length > 0 || (l.why ?? "").length >= 60), LEVERS.filter((l) => !l.variants.length).map((l) => [l.lever, l.why]));
  const doc = read("docs/concepts-algorithm.md");
  check("the instruction names every lever and every variant", LEVERS.every((l) => doc.includes(`\`${l.lever}\``) && l.variants.every((n) => doc.includes(n))),
    LEVERS.filter((l) => !doc.includes(`\`${l.lever}\``) || l.variants.some((n) => !doc.includes(n))).map((l) => l.lever));
  check("the notes send an agent there: the concepts note and the root note name the instruction",
    read("src/lib/concepts/AGENTS.md").includes("docs/concepts-algorithm.md") && read("AGENTS.md").includes("docs/concepts-algorithm.md"));

  // §2 the simulator's models
  console.log("§2 the simulator reads each lever as the app does");
  const P = CONCEPT_POLICY;
  const all = pastMinutesOf(variant("C·u10·past3all"), P), kern = pastMinutesOf(variant("C·u10·past3"), P);
  const perRow = (1 + 2 * PAST_SEMESTER.miss) / P.memory.maxIntervalDays;
  check("past semesters: no minutes without any; three under the rule = three semesters' cores at the core prior, once per capped interval",
    pastMinutesOf(variant("C·u10"), P) === 0 && kern === Math.round(3 * perRow * PAST_SEMESTER.kern * P.minutesPrior.core * 10) / 10, { kern, all });
  check("the past rule takes most of that load off his day (under a quarter of what every row cost)", kern > 0 && kern < all / 4 && P.past.keep === "kern", { kern, all });
  const ticked = examProfileOf(variant("C·u10·sc100"));
  check("a ticked exam's variant is a confirmed 100 % single-choice profile: the app's shares and depth-4 rule read it",
    ticked !== null && practiceClosedShare(ticked, P.format).share === 1 && !practiceClosedShare(ticked, P.format).labelledDefault && openDepthShare(ticked) === 0 &&
    examProfileOf(variant("C·u10")) === null);
  check("„Nur T1“, the 10 uploads a week and a case twin for every Kern are flags of their variants",
    variant("C·u10·t1only").t1Only === true && ["C·u10", "C·u10·t1only", "C·u10·sc100", "C·u10·past3", "C·u10·sc100·case"].every((n) => variant(n).ten === true) &&
    variant("C·u10·sc100·case").caseTwins === 1 && variant("C·u10·sc100·case").closedExam === 100 && variant("C·u10·sc100").caseTwins === undefined);
  const IDLE = ["C·u10·idle", "C·u10·idle·aufholen", "C·u10·idle·aufholen·t1only"];
  check("his idle weeks and „Aufholen“ are flags of their variants: no Runde before 2026-12-07 in all three, the switch from that day in two, „Nur T1“ beside it in the third",
    IDLE.every((n) => variant(n).ten === true && variant(n).idleUntil === "2026-12-07") && variant("C·u10·idle").catchUp === undefined && variant("C·u10·idle·aufholen").catchUp === true
    && variant("C·u10·idle·aufholen").t1Only === undefined && variant("C·u10·idle·aufholen·t1only").catchUp === true && variant("C·u10·idle·aufholen·t1only").t1Only === true
    && variant("C·u10").idleUntil === undefined && variant("C·u10").catchUp === undefined);

  const pair = (n: string) => variant(n).sprint;
  check("a sprint's variants are pairs: one module, the same minutes, the app's steps against the normal planner",
    [60, 120].every((m) => JSON.stringify([pair(`C·u10·sprint${m}`), pair(`C·u10·late${m}`)]) === JSON.stringify([{ module: 3, minutes: m, plan: "steps" }, { module: 3, minutes: m, plan: "normal" }])) && pair("C·u10") === undefined);

  // §3 at his real load
  console.log("§3 no lever costs him the exam at 10 uploads a week (seeds 1–3)");
  const SEEDS = [1, 2, 3];
  const t1 = (name: string) => {
    const v = variant(name), runs: RunStats[] = SEEDS.map((s) => runTeam(v, policyFor(v), s));
    const sum = (f: (m: RunStats["modules"][number]) => number) => runs.reduce((a, r) => a + r.modules.reduce((b, m) => b + f(m), 0), 0);
    return { recall: sum((m) => m.t1Recall) / sum((m) => m.t1), overdue: sum((m) => m.t1Overdue) / sum((m) => m.t1), kern: sum((m) => m.kernAtTarget) / sum((m) => m.kern) };
  };
  const base = t1("C·u10"), pct = (x: number) => Math.round(x * 1000) / 10;
  check("the base at his load is itself sound (T1 recall on exam day ≥ 85 %)", base.recall >= 0.85, pct(base.recall));
  /** T1 recall may fall at most `recall` and T1 overdue rise at most `overdue` against C·u10. */
  const TOLERANCE: Record<string, { recall: number; overdue: number }> = {
    "C·u10·sc100": { recall: 0.03, overdue: 0.05 }, "C·u10·t1only": { recall: 0.01, overdue: 0.02 }, "C·u10·past3": { recall: 0.03, overdue: 0.05 },
    "C·u10·sc100·case": { recall: 0.03, overdue: 0.05 },
  };
  for (const [name, tol] of Object.entries(TOLERANCE)) {
    const x = t1(name);
    check(`${name}: T1 recall ${pct(x.recall)} % (C·u10 ${pct(base.recall)} %, ≤ ${pct(tol.recall)} points less), overdue ${pct(x.overdue)} % (≤ ${pct(tol.overdue)} more than ${pct(base.overdue)} %)`,
      x.recall >= base.recall - tol.recall && x.overdue <= base.overdue + tol.overdue, x);
  }
  // „Aufholen“ (owner, 2026-11-28): off it changes nothing (C·u10 is the app without it); on it trades deep Kern minutes for facts
  const idle = t1("C·u10·idle"), caught = t1("C·u10·idle·aufholen"), both = t1("C·u10·idle·aufholen·t1only");
  /** What „Aufholen“ must buy after nine idle weeks, and what it may cost: T1 recall on exam day at least `recall` above the same
   *  term without it, Kern at target at most `kern` below. */
  const CATCH_UP = { recall: 0.15, kern: 0.1 };
  check(`„Aufholen“ after nine idle weeks: T1 recall on exam day ${pct(caught.recall)} % (without it ${pct(idle.recall)} %, ≥ ${pct(CATCH_UP.recall)} points more), fewer T1 facts open at the exam (${pct(caught.overdue)} % < ${pct(idle.overdue)} %), Kern at target ${pct(caught.kern)} % (≤ ${pct(CATCH_UP.kern)} points under ${pct(idle.kern)} %)`,
    caught.recall >= idle.recall + CATCH_UP.recall && caught.overdue < idle.overdue && caught.kern >= idle.kern - CATCH_UP.kern, { idle, caught });
  check(`…with „Nur T1“ beside it no worse: T1 recall ${pct(both.recall)} %, Kern at target ${pct(both.kern)} %`, both.recall >= caught.recall - 0.01 && both.kern >= caught.kern - 0.01, both);
  check("…and a term he keeps up with never reaches it: the idle base is itself far under C·u10 (the weeks are lost either way)", idle.recall < base.recall - 0.3 && caught.recall < base.recall, { base, idle, caught });
  // „Klausur-Sprint“ (owner, 2026-12-29) is measured on its own module (M8), against the normal planner started as late with the same minutes
  const inModule = (name: string, m: number) => {
    const runs = SEEDS.map((s) => runTeam(variant(name), policyFor(variant(name)), s).modules[m]), sum = (f: (x: RunStats["modules"][number]) => number) => runs.reduce((a, x) => a + f(x), 0);
    return { recall: sum((x) => x.t1Recall) / sum((x) => x.t1), core: sum((x) => x.coreRecall) / sum((x) => x.core) };
  };
  /** What the sprint must buy at 60 minutes a day in T1 recall on exam day, and what it may cost in Kern recall. */
  const SPRINT = { recall: 0.05, core: 0.05 };
  const sprint = inModule("C·u10·sprint60", 3), late = inModule("C·u10·late60", 3);
  check(`„Klausur-Sprint“ at 60 minutes a day: T1 recall on exam day ${pct(sprint.recall)} % (the normal planner started as late ${pct(late.recall)} %, ≥ ${pct(SPRINT.recall)} points more), Kern recall ${pct(sprint.core)} % (${pct(late.core)} %, ≤ ${pct(SPRINT.core)} less)`,
    sprint.recall >= late.recall + SPRINT.recall && sprint.core >= late.core - SPRINT.core, { sprint, late });
  const full = inModule("C·u10·sprint120", 3), others = t1("C·u10·sprint120");
  check(`…at 120 minutes the late start costs nothing on exam day: T1 recall ${pct(full.recall)} % (studied all term ${pct(inModule("C·u10", 3).recall)} %), and all modules together no less than without it`, full.recall >= inModule("C·u10", 3).recall && others.recall >= base.recall, { full, others });
  const old = t1("C·u10·past3all"), now = t1("C·u10·past3");
  const kept = (name: string) => SEEDS.reduce((a, s) => a + runTeam(variant(name), policyFor(variant(name)), s).modules.reduce((b, m) => b + m.t1, 0), 0);
  check("the past rule gives the current semester its content back: more T1 facts kept than with every past row returning", kept("C·u10·past3") > kept("C·u10·past3all") * 1.3,
    { kern: kept("C·u10·past3"), all: kept("C·u10·past3all"), recallAll: pct(old.recall), recallKern: pct(now.recall) });

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall algorithm checks passed");
}

main().catch((e) => { console.error(e); process.exit(1); });
