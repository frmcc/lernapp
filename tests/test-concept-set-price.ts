// @suite conceptadopt
/**
 * Konzept-Lernen P11 — the set price (FID-5 decision › „P11 and existing rows“): `concept-set-price.ts › setRowSlotsFor` (his
 * form medians → a set row's slots), `› setRowSlotsOf` (a run's stored price), `concept-team-intake.ts › uploadCapsFor` (the
 * caps carry it into the run input) and `team-knowledge-settle.ts` (the settle stage, a repair's late settle and the refill
 * price a set row at the run's; a run without one at the policy's 2). Pure tables, then a throwaway SQLite (no dotenv, no
 * Turso, no model call); one Skalenniveaus slide (statistics, root rule 12); every pin with its counter-case.
 */
// SECTIONS (grep "^  // §"):
//   §1 setRowSlotsFor · §2 setRowSlotsOf · §3 the settle's input · §4 uploadCapsFor · §5 the stage, the late settle, the refill
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ConceptPolicy } from "../src/lib/concepts/concept-policy";
import type { MeasuredMinutes } from "../src/lib/concepts/concept-minutes";
import type { ReduceContext } from "../src/lib/concepts/concept-team-types";
import type { BarrierInput } from "../src/lib/team/team-code-roles";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik I";
const NOW = new Date("2026-10-14T08:00:00Z");   // a Wednesday in term, 10:00 Berlin

/* ── the slide: the Skalenniveaus (P9c's statistics fixture for a list he recalls by name) ─────────────────────────── */
const TITLE = "Skalenniveaus";
const DEF = "Das Skalenniveau bestimmt, welche Rechenoperationen zulässig sind.";
const LEVELS: [string, string][] = [
  ["Nominalskala", "Kategorien ohne Rangfolge"], ["Ordinalskala", "Rangfolge ohne gleiche Abstände"],
  ["Intervallskala", "gleiche Abstände ohne Nullpunkt"], ["Verhältnisskala", "mit natürlichem Nullpunkt"],
];
const PAGE_TEXT = [TITLE, DEF, ...LEVELS.map(([l, f]) => `${l}: ${f}`)].join("\n");
/** `claims`: each level named by its SUBJECT with its feature — a claim with a row (and one slot) of its own; the set row
 *  carries none. `names`: the four levels as bare names under the set's name — they ride its row. */
type Shape = "claims" | "names";
const factCols = (shape: Shape) => [
  { key: "def", type: "definition", facet: "definition", subject: "Skalenniveau", relation: "bestimmt", value: "welche Rechenoperationen zulässig sind",
    keySlot: "subject", text: DEF, anchor: DEF },
  ...LEVELS.map(([level, feature], i) => (shape === "claims"
    ? { key: `m${i + 1}`, type: "property", facet: "properties", subject: level, relation: ":", value: feature, keySlot: "subject", text: `${level}: ${feature}`, anchor: `${level}: ${feature}` }
    : { key: `m${i + 1}`, type: "example", facet: "example", subject: TITLE, relation: ":", value: level, keySlot: "value", text: `${TITLE}: ${level}`, anchor: level })),
];
/** The caps of the two shapes: `claims` T1 7 = the definition 1 + 4 claims + a set row at 2; `names` T1 3 = 1 + a row at 2. */
const T1_CAP: Record<Shape, number> = { claims: 7, names: 3 };

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-set-price-test-"));
  try {
    const dbUrl = `file:${path.join(dir, "price.db")}`;
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;   // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

async function run() {
  const { prisma: db } = await import("../src/lib/db");
  const { CONCEPT_POLICY: P } = await import("../src/lib/concepts/concept-policy");
  const { SET_PRICE_RANGE, SET_PRICE_SIM_RATIO, SET_PRICE_STEP, setRowSlotsFor, setRowSlotsOf } = await import("../src/lib/concepts/concept-set-price");
  const { settleTiers } = await import("../src/lib/concepts/concept-settle");
  const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
  const { readRun } = await import("../src/lib/concepts/concept-team-runs");
  const { readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { uploadCapsFor } = await import("../src/lib/quiz/concept-team-intake");
  const { uploadState } = await import("../src/lib/team/team-code-roles");
  const { refillFreedSlots, refillInputOf, settleInputOf, settleLateBuild, withSettle } = await import("../src/lib/team/team-knowledge-settle");
  const base: number = P.facts.setRowSlots, N: number = P.planner.measuredMinSamples, prior = P.minutesPrior;

  // §1 setRowSlotsFor
  console.log("§1 setRowSlotsFor: his medians → the slots a set row pays");
  {
    type Key = keyof ConceptPolicy["minutesPrior"];
    /** His medians at x × each form's prior, n answers each. */
    const at = (forms: Partial<Record<Key, number>>, n = N): MeasuredMinutes =>
      Object.fromEntries(Object.entries(forms).map(([k, x]) => [k, { median: prior[k as Key] * (x as number), n }]));
    const facts = (x: number, n = N) => at({ forward: x, reverse: x, intake_T1: x }, n);
    /** P9c's `C·sizeMin` set minutes at 5 members: a review 0.25 + 0.15 n, an intake 0.5 + 0.3 n. */
    const sizeMin = (n = N): MeasuredMinutes => ({ set: { median: 0.25 + 0.15 * 5, n }, intake_set: { median: 0.5 + 0.3 * 5, n } });
    check("the policy's price is 2; the derivation moves in half slots inside [1.5, 3] from P9c's measured ratio 2.2",
      base === 2 && SET_PRICE_STEP === 0.5 && js(SET_PRICE_RANGE) === "[1.5,3]" && SET_PRICE_SIM_RATIO === 2.2);
    check("no answers → facts.setRowSlots", setRowSlotsFor({}) === base);
    const grid = [0.1, 0.5, 1, 4 / 3, 3, 10].flatMap((s) => [0.2, 1, 1.5, 100].map((f) => setRowSlotsFor({ ...at({ set: s }, N - 1), ...at({ intake_set: s }, 30), ...facts(f) })));
    check(`below the threshold (${N - 1} set answers) → facts.setRowSlots for any medians, set and fact forms alike`, grid.every((v) => v === base), grid);
    check("…the threshold counts his set REVIEWS only: 30 set intakes without a review keep the policy's price",
      setRowSlotsFor({ ...at({ intake_set: 3 }, 30), ...facts(1) }) === base && setRowSlotsFor(sizeMin(N - 1)) === base);
    check(`at the threshold (${N} answers) with every median at its prior → 2 (2.2 rounds down) = facts.setRowSlots`,
      setRowSlotsFor({ ...at({ set: 1, intake_set: 1 }), ...facts(1) }) === 2 && setRowSlotsFor(at({ set: 1 })) === base);
    check("P9c's C·sizeMin minutes (set 1.0, intake 2.0 at 5 members; facts at the priors) → 3 (2.2 × 4/3 ≈ 2.93; the sim's × 2.9)",
      setRowSlotsFor({ ...sizeMin(), ...facts(1) }) === 3 && setRowSlotsFor(sizeMin()) === 3, setRowSlotsFor(sizeMin()));
    check("set minutes at half their priors → 1.5 (1.1 rounds to 1, clamped up to the floor); a review alone at half → 1.5 by rounding (1.65)",
      setRowSlotsFor(at({ set: 0.5, intake_set: 0.5 })) === 1.5 && setRowSlotsFor(at({ set: 0.5 })) === 1.5);
    check("his fact answers at 1.5 × their priors → lower (2.2 ÷ 1.5 ≈ 1.47 → 1.5); at 0.75 × → higher (2.93 → 3)",
      setRowSlotsFor({ ...at({ set: 1 }), ...facts(1.5) }) === 1.5 && setRowSlotsFor({ ...at({ set: 1 }), ...facts(0.75) }) === 3);
    check("rounding to half slots: 2.2 × 1.1 = 2.42 → 2.5; × 1.25 = 2.75 → 3 (a tie rounds up); × 1.02 ≈ 2.24 → 2",
      setRowSlotsFor(at({ set: 1.1, intake_set: 1.1 })) === 2.5 && setRowSlotsFor(at({ set: 1.25, intake_set: 1.25 })) === 3
      && setRowSlotsFor(at({ set: 1.02, intake_set: 1.02 })) === 2);
    const sweep = [0.05, 0.3, 0.6, 0.9, 1.05, 1.2, 1.4, 1.7, 2.5, 7].flatMap((s) => [0.3, 0.8, 1, 1.3, 2.2, 9].map((f) => setRowSlotsFor({ ...at({ set: s, intake_set: s * 0.9 }), ...facts(f) })));
    check("…every derived price is a half slot inside [1.5, 3]", sweep.every((v) => Number.isInteger(v * 2) && v >= 1.5 && v <= 3) && new Set(sweep).size === 4, [...new Set(sweep)]);
    check("estimateMinutes' [0.5 ×, 3 ×] clamp holds: sets 10 ×, facts 100 × read 3 × each → 2 (unclamped 1.5); sets 0.1 ×, facts 0.2 × read 0.5 × → 2",
      setRowSlotsFor({ ...at({ set: 10, intake_set: 10 }), ...facts(100) }) === 2 && setRowSlotsFor({ ...at({ set: 0.1, intake_set: 0.1 }), ...facts(0.2) }) === 2);
    check("…a set review at 10 × alone reads 3 × → 2.2 × 2 = 4.4, the range's top 3", setRowSlotsFor(at({ set: 10 })) === 3);
    check(`a fact form with ${N - 1} answers keeps its prior: C·sizeMin over facts at 2 × stays 3; with ${N} they count (1.47 → 1.5)`,
      setRowSlotsFor({ ...sizeMin(), ...facts(2, N - 1) }) === 3 && setRowSlotsFor({ ...sizeMin(), ...facts(2) }) === 1.5);
    const fewer: ConceptPolicy = { ...P, planner: { ...P.planner, measuredMinSamples: 5 } };
    const dearer: ConceptPolicy = { ...P, facts: { ...P.facts, setRowSlots: 2.5 } };
    const zero: ConceptPolicy = { ...P, minutesPrior: { ...P.minutesPrior, set: 0 } };
    check("the policy passed in decides: its measuredMinSamples (5 suffice, 4 do not), its facts.setRowSlots below it (2.5), never a literal",
      setRowSlotsFor(sizeMin(5), fewer) === 3 && setRowSlotsFor(sizeMin(4), fewer) === 2 && setRowSlotsFor(sizeMin(N - 1), dearer) === 2.5 && setRowSlotsFor(sizeMin(5)) === base);
    check("…a copy with a zero prior falls back to its facts.setRowSlots, never NaN", setRowSlotsFor({ ...sizeMin(), ...facts(1) }, zero) === base);
    const m = { ...sizeMin(), ...facts(1) }, before = js(m);
    check("pure: the medians are not touched and a second call answers the same", setRowSlotsFor(m) === setRowSlotsFor(m) && js(m) === before);
  }

  // §2 setRowSlotsOf
  console.log("§2 setRowSlotsOf: the price a run settles with");
  {
    const table: [unknown, number][] = [
      [undefined, base], [null, base], ["3", base], [Number.NaN, base], [Number.POSITIVE_INFINITY, base], [true, base], [[3], base], [{ v: 3 }, base],
      [1, base], [4, base], [1.49, base], [3.01, base], [0, base], [-2, base],
      [1.5, 1.5], [2, 2], [2.5, 2.5], [3, 3],
    ];
    const got = table.map(([v]) => setRowSlotsOf(v === undefined ? {} : { setRowSlots: v }));
    check("missing, garbage („3“, NaN, ∞, true, [3], {}), out of range (1, 4, 1.49, 3.01, 0, −2) → facts.setRowSlots; 1.5 … 3 (inclusive) as stored",
      got.every((v, i) => v === table[i][1]), table.map(([v], i) => [String(v), got[i]]));
    check("…the fallback is the policy facts passed in", setRowSlotsOf({}, { setRowSlots: 2.5 }) === 2.5 && setRowSlotsOf({ setRowSlots: 4 }, { setRowSlots: 2.5 }) === 2.5
      && setRowSlotsOf({ setRowSlots: 3 }, { setRowSlots: 2.5 }) === 3);
    check("every price setRowSlotsFor derives reads back after the run input's JSON round trip",
      [1.5, 2, 2.5, 3].every((v) => setRowSlotsOf(JSON.parse(js({ uploadId: "up", kernCap: 2, t1Cap: 7, setRowSlots: v })) as Record<string, unknown>) === v));
  }

  let seq = 0;
  const mkUser = async (tag: string) => (await db.user.create({ data: { email: `${tag}@example.test` } })).id;
  type Fact = { status: string; tier: string; note?: string | null; builtBy?: string };
  /** One upload of the slide: its run (input with the price, or without one), lecture, source page, unit, set and facts. */
  const seed = async (tag: string, shape: Shape, price: unknown, setTier: string, factOf: (key: string) => Fact, repairTask = false) => {
    const userId = await mkUser(tag);
    const UP = `up-${tag}`;
    const input = { uploadId: UP, kernCap: 2, t1Cap: T1_CAP[shape], t2Cap: 3, fullSlots: 0, t2Spaced: false, contentPages: 1, ...(price === undefined ? {} : { setRowSlots: price }) };
    await db.conceptRun.create({ data: { id: UP, userId, kind: "upload", status: "running", jobId: UP, subjectMain: SUBJ, priorityClass: 1, callCap: 120, input: js(input) } });
    const lecture = await db.conceptLecture.create({ data: { userId, uploadId: UP, semester: 1, subjectMain: SUBJ, title: "Messen in der Psychologie", lane: "team", buildState: "facts" } });
    const source = await db.conceptSource.create({ data: {
      userId, uploadId: UP, ordinal: 0, name: "vl2-messen.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 2, semester: 1, subjectMain: SUBJ, sha256: tag,
    } });
    await db.conceptSourcePage.create({ data: { sourceId: source.id, userId, page: 2, title: TITLE, text: PAGE_TEXT, words: PAGE_TEXT.split(/\s+/).length } });
    const unit = await db.concept.create({ data: {
      userId, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, handle: "K1", name: "Skalenniveau", rank: "B", kind: "Definition", cardKind: "Definition", card: "{}",
      lane: "team", tier: "T1", buildState: "pending", runId: UP, pageFrom: 2, pageTo: 2,
    } });
    const set = await db.conceptFactSet.create({ data: { userId, conceptId: unit.id, lectureId: lecture.id, runId: UP, handle: "S1", name: TITLE, tier: setTier, size: 4, status: "complete", page: 2 } });
    const repair = repairTask ? await db.conceptTask.create({ data: { runId: UP, userId, key: "repair:K1", role: "builder", priorityClass: 1, priority: 5, status: "reducing" } }) : null;
    const ids: Record<string, string> = {};
    for (const [i, { key, ...c }] of factCols(shape).entries()) {
      const f = factOf(key);
      ids[key] = (await db.conceptFact.create({ data: {
        ...c, userId, conceptId: unit.id, lectureId: lecture.id, runId: UP, sourceId: source.id, handle: `F${i + 1}`, page: 2, tier: f.tier, status: f.status, note: f.note ?? null,
        buildTaskId: f.builtBy === "repair" ? repair?.id : "build:1", ...(key === "def" ? {} : { setId: set.id }),
      } })).id;
    }
    const run = (await readRun(UP))!;
    const ctx: ReduceContext = { userId, language: "german", now: NOW, run, served: null, taskId: `task-${tag}`, warn: () => {} };
    const tiers = async () => {
      const rows = await db.conceptFact.findMany({ where: { userId }, select: { id: true, tier: true, note: true } });
      return { set: (await db.conceptFactSet.findUniqueOrThrow({ where: { id: set.id } })).tier, fact: (key: string) => rows.find((r) => r.id === ids[key]) };
    };
    return { userId, UP, ctx, repair, tiers, ids, setId: set.id, state: () => uploadState(userId, run) };
  };
  const label = (p: unknown) => (p === undefined ? "none" : String(p));

  // §3 the settle's input
  console.log("§3 the settle's input carries the run's price: one Skalenniveaus slide, its set row at 2 or 3 slots");
  {
    // The upload state as the settle reads it (`team-code-roles.ts › uploadState`), every fact anchored; the run input varies.
    const anchored = () => ({ status: "anchored", tier: "T1" });
    const ws = { claims: await seed("input-claims", "claims", undefined, "T1", anchored), names: await seed("input-names", "names", undefined, "T1", anchored) };
    const states = { claims: await ws.claims.state(), names: await ws.names.state() };
    const settleAt = (shape: Shape, extra: Record<string, unknown>) => {
      const x = settleInputOf({ input: { kernCap: 2, t1Cap: T1_CAP[shape], t2Cap: 3, ...extra } }, states[shape], () => false, []);
      const s = settleTiers(x.facts, x.units, x.caps, { sets: x.sets, f: x.f });
      return { f: x.f, askable: x.sets.every((y) => y.askable), s, set: s.setTiers[ws[shape].setId], tier: (key: string) => s.tiers[ws[shape].ids[key]] };
    };
    const [two, three, none, garbage, half, low] = [{ setRowSlots: 2 }, { setRowSlots: 3 }, {}, { setRowSlots: "3" }, { setRowSlots: 2.5 }, { setRowSlots: 1.5 }].map((e) => settleAt("claims", e));
    check("settleInputOf hands the settle the run's price (`f`): 2, 3, 2.5, 1.5 as stored; none and garbage → facts.setRowSlots",
      two.f.setRowSlots === 2 && three.f.setRowSlots === 3 && half.f.setRowSlots === 2.5 && low.f.setRowSlots === 1.5 && none.f.setRowSlots === base && garbage.f.setRowSlots === base);
    const claimsT1 = (r: typeof two) => ["def", "m1", "m2", "m3", "m4"].every((k) => r.tier(k) === "T1");
    check("claims at 2: the definition, the four claims and the set row fill T1 exactly (1 + 4 + 2 = 7)",
      two.askable && two.set === "T1" && claimsT1(two) && two.s.slots.T1 === 7 && two.s.slots.T2 === 0, two.s);
    check("claims at 3: the row no longer fits T1's last 2 slots and takes T2 (3 of its 3); the claims keep T1 apart from it",
      three.set === "T2" && claimsT1(three) && three.s.slots.T1 === 5 && three.s.slots.T2 === 3 && !three.s.droppedSets.length, three.s);
    check("…2.5 slots do not fit either (T2); 1.5 fit (6.5 of 7)", half.set === "T2" && low.set === "T1" && low.s.slots.T1 === 6.5);
    check("no key, or a garbage one, settles exactly as 2 (the run before P11)", js(none.s) === js(two.s) && js(garbage.s) === js(two.s));
    const [n2, n3] = [{ setRowSlots: 2 }, { setRowSlots: 3 }].map((e) => settleAt("names", e));
    check("bare names riding the row (T1 3): at 2 the row and its four names on T1; at 3 all of them on T2",
      n2.set === "T1" && n3.set === "T2" && ["m1", "m2", "m3", "m4"].every((k) => n2.tier(k) === "T1" && n3.tier(k) === "T2") && n2.s.noRow.length === 4,
      { n2: n2.s.tiers, n3: n3.s.tiers });
    check("refillInputOf carries the same price (it extends settleInputOf)", refillInputOf({ input: { setRowSlots: 3 } }, states.names, []).f.setRowSlots === 3
      && refillInputOf({ input: {} }, states.names, []).f.setRowSlots === base);
  }

  // §4 uploadCapsFor
  console.log("§4 uploadCapsFor: the caps carry his price into the run input");
  {
    const TODAY = studyDayNumber(NOW);
    /** n timed answers of one form (first-serve practice unless `o` says otherwise), the newest first. */
    const answers = async (userId: string, formKey: string, n: number, seconds: number | null, o: Record<string, unknown> = {}) => {
      const item = await db.conceptItem.create({ data: { userId, semester: 1, subjectMain: SUBJ, family: "set_recall", lane: "breadth", text: "Nenne die vier Skalenniveaus.",
        secret: "{}", dedupeKey: `set:${++seq}`, status: "live" } });
      for (let i = 0; i < n; i++) {
        await db.conceptAttempt.create({ data: { userId, itemId: item.id, clientAttemptId: `a${++seq}`, studyDay: TODAY, formKey, answerMs: seconds === null ? null : seconds * 1000,
          status: "graded", submittedAt: new Date(NOW.getTime() - seq * 60_000), ...o } });
      }
    };
    const caps = (userId: string) => uploadCapsFor(userId, SUBJ, NOW, 12);
    const none = await mkUser("caps-none");
    const priced = await mkUser("caps-priced");
    await answers(priced, "set", N, 60);
    await answers(priced, "intake_set", N, 120);
    const nine = await mkUser("caps-nine");
    await answers(nine, "set", N - 1, 60);
    await answers(nine, "intake_set", N, 120);
    const [c0, c3, c9] = [await caps(none), await caps(priced), await caps(nine)];
    check("a user without answers: setRowSlots = facts.setRowSlots (2)", c0.setRowSlots === base && base === 2, c0);
    check(`${N} set reviews at 60 s and ${N} set intakes at 120 s (C·sizeMin at 5 members), no fact answers → 3`, c3.setRowSlots === 3, c3);
    check(`…one review short (${N - 1}) → 2`, c9.setRowSlots === base, c9);
    const { setRowSlots: s0, ...rest0 } = c0, { setRowSlots: s3, ...rest3 } = c3;
    check("the price changes no other cap: every other key the same for both users, the keys UploadRunCaps' + setRowSlots",
      s0 !== s3 && js(rest0) === js(rest3) && js(Object.keys(c3).sort()) === js(["contentPages", "fullSlots", "kernCap", "setRowSlots", "t1Cap", "t2Cap", "t2Spaced"]), { rest0, rest3 });
    const filtered = await mkUser("caps-filtered");
    await answers(filtered, "intake_set", N, 120);
    await answers(filtered, "set", N - 2, 60);
    await answers(filtered, "set", 1, 60, { requeueIndex: 1 });
    await answers(filtered, "set", 1, 60, { mode: "mock" });
    await answers(filtered, "set", 1, null);
    const before = (await caps(filtered)).setRowSlots;
    await answers(filtered, "set", 2, 60);
    check(`only first-serve practice answers with a time count: ${N - 2} of them beside a requeue, a mock answer and an untimed one → 2; two more → 3`,
      before === base && (await caps(filtered)).setRowSlots === 3, before);
    const fast = await mkUser("caps-fast");
    await answers(fast, "set", N, 22.5);
    await answers(fast, "intake_set", N, 45);
    const slowFacts = await mkUser("caps-slow-facts");
    await answers(slowFacts, "set", N, 45);
    for (const [form, s] of [["forward", 45], ["reverse", 22.5], ["intake_T1", 81]] as const) await answers(slowFacts, form, N, s);
    check("set answers at half their priors → 1.5; fact answers at 1.5 × theirs (sets at the priors) → 1.5",
      (await caps(fast)).setRowSlots === 1.5 && (await caps(slowFacts)).setRowSlots === 1.5);
    await db.conceptRun.create({ data: { id: "up-caps", userId: priced, kind: "upload", status: "running", jobId: "up-caps", priorityClass: 1, callCap: 40,
      input: js({ uploadId: "up-caps", ...c3, semester: 1, moduleCode: "" }) } });
    const stored = await readRun("up-caps");
    check("the run input written as the upload writes it (`{ uploadId, ...caps }`) reads the price back", !!stored && setRowSlotsOf(stored.input) === 3, stored?.input);
  }

  // §5 the settle stage, the late settle, the refill
  console.log("§5 on a database: the settle stage, a repair's late settle and the refill at c2 price the set row at the run's");
  {
    // The barrier stage `settle` (the registry's `withSettle` around c1/c2; only the stage runs here): every fact anchored.
    const stage = withSettle({ role: "barrier", run: async () => { throw new Error("only the settle stage runs here"); } });
    const out: Record<string, { set: string; claims: boolean; slotsT1: number | undefined; slotsT2: number | undefined }> = {};
    for (const price of [2, 3, undefined, 4]) {
      const w = await seed(`stage-${label(price)}`, "claims", price, "T1", () => ({ status: "anchored", tier: "T1" }));
      const row = await db.conceptTask.create({ data: { runId: w.UP, userId: w.userId, key: "settle", role: "barrier", priorityClass: 1, status: "running",
        input: js({ uploadId: w.UP, stage: "settle" } satisfies BarrierInput) } });
      const task = await readTask(row.id);
      const res = await stage.run({ ...w.ctx, taskId: row.id }, task as never);
      const t = await w.tiers();
      out[label(price)] = { set: t.set, claims: ["def", "m1", "m2", "m3", "m4"].every((k) => t.fact(k)?.tier === "T1"), slotsT1: res.commits?.slotsT1, slotsT2: res.commits?.slotsT2 };
    }
    check("the settle stage at the run's price 2: the set's tier T1, T1's 7 slots full, the claims on T1",
      out["2"].set === "T1" && out["2"].claims && out["2"].slotsT1 === 7 && out["2"].slotsT2 === 0, out["2"]);
    check("…at 3: ConceptFactSet.tier T2 (T1 5, T2 3), the claims still T1", out["3"].set === "T2" && out["3"].claims && out["3"].slotsT1 === 5 && out["3"].slotsT2 === 3, out["3"]);
    check("…a run without the key, or with one no derivation writes (4), settles as 2", js(out.none) === js(out["2"]) && js(out["4"]) === js(out["2"]), out);
  }
  {
    // A repair's late settle: the definition (another build's, verified) locked at T1; the set's four names the repair built.
    const late: Record<string, { set: string; placed: string | undefined; names: string[]; verifies: string[] }> = {};
    for (const price of [2, 3, undefined]) {
      const w = await seed(`late-${label(price)}`, "names", price, "T1",
        (key) => (key === "def" ? { status: "verified", tier: "T1" } : { status: "anchored", tier: "T1", builtBy: "repair" }), true);
      const r = await settleLateBuild(w.ctx, (await readTask(w.repair!.id)) as never);
      const t = await w.tiers();
      late[label(price)] = { set: t.set, placed: Object.values(r.settlement.setTiers)[0], names: ["m1", "m2", "m3", "m4"].map((k) => t.fact(k)?.tier ?? "?"),
        verifies: r.verifies.map((v) => v.key.replace(/\d+$/, "")) };
    }
    check("the late settle at 2: the locked definition 1 + the row 2 = T1's 3 — the set and its names on T1, verified in the repair's own batches",
      late["2"].set === "T1" && late["2"].placed === "T1" && late["2"].names.every((x) => x === "T1") && late["2"].verifies.length > 0
      && late["2"].verifies.every((k) => k === "verify:repair:K1:"), late["2"]);
    check("…at 3: the set and its names on T2; without the key as at 2", late["3"].set === "T2" && late["3"].placed === "T2" && late["3"].names.every((x) => x === "T2")
      && js(late.none) === js(late["2"]), late);
  }
  {
    // The refill at c2: verification left the definition on T1; the set and its verified names wait in the library (builder T1).
    const refill: Record<string, { set: string; names: string[]; refilled: number; warnings: string[] }> = {};
    for (const price of [2, 3, undefined]) {
      const w = await seed(`refill-${label(price)}`, "names", price, "T3",
        (key) => (key === "def" ? { status: "verified", tier: "T1" } : { status: "verified", tier: "T3", note: "settled:T1" }));
      const r = await refillFreedSlots(w.ctx, w.UP);
      const t = await w.tiers();
      refill[label(price)] = { set: t.set, names: ["m1", "m2", "m3", "m4"].map((k) => `${t.fact(k)?.tier}:${t.fact(k)?.note}`), refilled: r.refilled, warnings: r.warnings };
    }
    const warned = (r: (typeof refill)[string], t: string) => r.warnings.length === 1 && r.warnings[0].startsWith(`refill: ${t} slot(s) stay empty`);
    check("the refill at 2: the set rises to T1 with its four names (marked „refill“), T1 full; only T2's 3 slots are warned empty",
      refill["2"].set === "T1" && refill["2"].names.every((x) => x === "T1:settled:T1,refill") && refill["2"].refilled === 4 && warned(refill["2"], "3 T2"), refill["2"]);
    check("…at 3: it rises to T2 only (T2 full), and T1's 2 free slots stay empty and are warned",
      refill["3"].set === "T2" && refill["3"].names.every((x) => x === "T2:settled:T1,refill") && warned(refill["3"], "2 T1"), refill["3"]);
    check("…without the key as at 2", js(refill.none) === js(refill["2"]), refill);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
