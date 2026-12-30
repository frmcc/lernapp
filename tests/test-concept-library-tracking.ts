// @suite conceptlibrary
/** P13 — his taps on lane-„ladder“ concepts (`src/lib/concepts/concept-tracking.ts`, P11's adoption) on a throwaway SQLite, then
 *  the tap rules as text; no dotenv, Turso or model call; statistics only. The team lane and the route: tests/test-concept-library-2.ts. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "M3" };
/** A concurrent Kern write: the next `race.left` concept writes on `race.id` lose (its kernLocked flips first). */
let race = { id: "", left: 0 };
let base: PrismaClient | null = null;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-library-tracking-test-"));
  const dbUrl = `file:${path.join(dir, "tracking.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const db = (base = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }));
    (globalThis as { prisma?: unknown }).prisma = db.$extends({ query: { concept: { async updateMany({ args, query }) {
      if (race.left > 0 && args.where?.id === race.id && race.left--) {
        await db.concept.update({ where: { id: race.id }, data: { kernLocked: !(await db.concept.findUniqueOrThrow({ where: { id: race.id } })).kernLocked } });
      }
      return query(args);
    } } } });
    await ladder();
  } finally {
    await base?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  rules();
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (his taps, the ladder lane and the rules): all checks passed");
}

async function ladder() {
  const { prisma } = await import("../src/lib/db");
  const mem = prisma.conceptMemory;
  const T = await import("../src/lib/concepts/concept-tracking");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { dialPlanningFor } = await import("../src/lib/concepts/concept-memory-events");
  const { intakeDayFor } = await import("../src/lib/concepts/concept-memory");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const { dayOfIso, nextStudyDayBy } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  type Req = import("../src/lib/concepts/library-views").TrackingRequest;
  type A = Req["action"];
  type Unit = { id: string; lectureId: string };
  type X = Record<string, unknown>;

  const TUE = dayOfIso("2026-11-10");
  const NOW = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
  const OLD = new Date(NOW.getTime() - 30 * 86_400_000);
  const day = (d: number) => berlinDateOfDay(TUE + d);
  let seq = 0;
  let U = "";
  const account = async (tag: string) => {
    U = (await prisma.user.create({ data: { email: `${tag}@example.test`, appConfig: { create: { conceptsOverride: true, conceptEngine: "team" } } } })).id;
  };
  const ll = await (async () => {
    await account("lena");
    return prisma.conceptLecture.create({ data: { userId: U, uploadId: "up-lena", ...MOD, title: "VL 1", status: "ready", lane: "ladder", buildState: "legacy", createdAt: OLD } });
  })();
  const concept = (name: string, x: X = {}) => prisma.concept.create({ data: {
    userId: U, lectureId: ll.id, ...MOD, handle: `K${++seq}`, name, rank: "A", lane: "ladder", kind: "Definition", card: js({ definition: name }), ...x } });
  const fact = (c: Unit, subject: string, value: string) => prisma.conceptFact.create({ data: {
    userId: U, conceptId: c.id, lectureId: c.lectureId, moduleCode: "M3", sourceId: "src-1", handle: `F${++seq}`, type: "property", facet: "properties", tier: "T1",
    subject, value, keySlot: "subject", text: `${subject}: ${value}`, anchor: `${subject}: ${value}`, page: 3, status: "verified", verifiedBy: "pro" } });
  const factRow = (c: Unit, f: { id: string }) => mem.create({ data: { userId: U, conceptId: c.id, lectureId: c.lectureId, ...MOD, unitKind: "fact", unitId: f.id, ladderDueDate: day(1), nextReviewDate: day(1) } });
  const one = (id: string) => prisma.concept.findUniqueOrThrow({ where: { id } });
  const row = (unitKind: string, unitId: string) => mem.findFirst({ where: { unitKind, unitId } });
  const live = async (k: string, x: Unit) => (await row(k, x.id))?.muted === false;
  const off = async (k: string, x: Unit) => (await row(k, x.id))?.muted === true;
  const flag = async (f: { id: string }) => (await prisma.conceptFact.findUniqueOrThrow({ where: { id: f.id } })).muted;
  /** His tap: wrote | same | the refusal. */
  const tap = async (target: Req["target"], id: string, action: A) => {
    const r = await T.applyTracking(U, { target, id, action }, NOW);
    return r.ok ? (r.capBlocked !== undefined ? `cap:${r.capBlocked}` : r.wrote ? "wrote" : "same") : `${r.status} ${r.error}`;
  };
  const tc = (id: string, a: A) => tap("concept", id, a), wc = async (id: string, a: A) => (await tc(id, a)) === "wrote";
  const STATE = "409 state";
  /** Every column the ladder owns (book §3.2, D5: no tap under engine "team" writes one; a flip back resumes from them). */
  const frozen = async (id: string) => { const c = await one(id); return js([c.tracked, c.trackedReason, c.level, c.phase, c.maintenance, c.lapseCount, c.lapseStreak,
    c.cycle, c.cycleSize, c.ladderDueDate, c.nextReviewDate, c.examKey, c.examConsolidateDay, c.examRefreshDay, c.lastOutcome, c.lastGradedAt, c.rideScores, c.version, c.rank, c.card]); };
  const tracked = { tracked: true, trackedReason: "rank", level: 3, version: 5, lastGradedAt: OLD, ladderDueDate: day(0), nextReviewDate: day(0) };
  const RIDES = js([{ at: OLD.toISOString(), score: 72, questionId: "q-ride" }]);

  console.log("§1 an adopted concept: no cap, no revision, no ladder column");
  const mean = await concept("Mittelwert", tracked);
  const cols = await frozen(mean.id);
  const planned = async () => js(await fetchDayPlan(U, NOW).then((p) => [p.plan.planned, p.plan.dropped])).includes(mean.id);
  const lu = await wc(mean.id, "unplan"), lc = await row("core", mean.id), m1 = await one(mean.id);
  check("tracked, not adopted: adopted first; unplanned, its copied core muted at version 0", lu && !!m1.dialsAdoptedAt && !m1.kern && m1.kernLocked
    && !!lc?.muted && lc.version === 0 && js(lc.ladderDueDate) === js(mean.ladderDueDate), lc);
  check("plan: core live, the day plans it; unplan: no item for it", (await wc(mean.id, "plan")) && (await one(mean.id)).kern && (await live("core", mean))
    && (await planned()) && (await wc(mean.id, "unplan")) && !(await planned()) && (await off("core", mean)));
  check("planned, again: same", (await wc(mean.id, "plan")) && (await tc(mean.id, "plan")) === "same");
  race = { id: mean.id, left: 3 };
  check("counter-case: its Kern CAS lost thrice to a Kern write → busy, nothing moved (an unplan takes the Kern first)",
    (await tc(mean.id, "unplan")) === "409 busy" && (await live("core", mean)) && (await one(mean.id)).kern);
  race = { id: mean.id, left: 1 };
  const won = await wc(mean.id, "unplan");
  check("…lost once: retried — not Kern, its core muted", won && !(await one(mean.id)).kern && (await off("core", mean)) && !race.left);
  await wc(mean.id, "plan");
  check("[DS-01] mute: its core muted, Kern kept — its tracking columns untouched", (await wc(mean.id, "mute")) && (await off("core", mean))
    && (await one(mean.id)).kern && (await frozen(mean.id)) === cols);
  check("muted: plan and unplan 409; mute again same", (await tc(mean.id, "plan")) === STATE && (await tc(mean.id, "unplan")) === STATE && (await tc(mean.id, "mute")) === "same");
  check("unmute: core live (Kern); the day plans it again", (await wc(mean.id, "unmute")) && (await live("core", mean)) && (await planned()));
  for (const a of ["unplan", "mute", "unmute"] as const) await tc(mean.id, a);
  check("…not Kern: unmuted, its core stays muted", !(await one(mean.id)).kern && (await off("core", mean)));
  check("ladder columns byte-equal (tracking, Stufe, dates, exam, rides, version); core still version 0; no card revision", (await frozen(mean.id)) === cols
    && (await row("core", mean.id))?.version === 0 && !(await prisma.conceptCardRevision.count({ where: { userId: U } })));
  const mf = await fact(mean, "Mittelwert", "Summe der Werte durch n");
  await factRow(mean, mf);
  check("its fact muted, unmuted, its row along; ladder columns kept", (await tap("fact", mf.id, "mute")) === "wrote" && (await off("fact", mf))
    && (await tap("fact", mf.id, "unmute")) === "wrote" && (await live("fact", mf)) && (await frozen(mean.id)) === cols && js(await row("fact", mf.id)).includes(js(day(1))));
  check("[DS-03] rebuilt (a fact with its row): the concept's mute takes fact and row along, unmute brings them back", (await wc(mean.id, "mute")) && (await flag(mf))
    && (await off("fact", mf)) && (await wc(mean.id, "unmute")) && !(await flag(mf)) && (await live("fact", mf)) && (await frozen(mean.id)) === cols);
  const sd = await concept("Standardabweichung", tracked), sdc = await frozen(sd.id);
  check("tracked, not adopted, muted: adopted first, its core muted, its ladder columns untouched", (await wc(sd.id, "mute")) && !!(await one(sd.id)).dialsAdoptedAt
    && (await off("core", sd)) && (await frozen(sd.id)) === sdc && (await tc(sd.id, "unmute")) === "wrote" && (await live("core", sd)));

  console.log("§2 untracked, never adopted: planned on the team side");
  const modus = await concept("Modus", { rank: "B", rideScores: RIDES }), spann = await concept("Spannweite", { rank: "C" });
  const mc = await frozen(modus.id), m0 = await one(modus.id);
  check("mute: nothing of it is asked — nothing written (same), no column", (await tc(modus.id, "mute")) === "same" && js(await one(modus.id)) === js(m0)
    && !(await row("core", modus.id)));
  const { isStudy } = await dialPlanningFor(U, NOW).study();
  const intake = js(berlinDateOfDay(intakeDayFor("T1", 0, TUE, (d) => nextStudyDayBy(d, isStudy), CONCEPT_POLICY.memory) as number));
  const pm = await wc(modus.id, "plan"), mo2 = await one(modus.id), mcore = await row("core", modus.id);
  check("[DS-02] plan: Kern, kernLocked, its dial KIND, adopted on the team side; a new core row on its intake day (both dates)", pm && mo2.kern && mo2.kernLocked
    && mo2.cardKind === "Definition" && !!mo2.dialsAdoptedAt && mo2.depth === 0 && mcore?.muted === false && mcore.phase === "new" && mcore.tier === "T1"
    && js(mcore.ladderDueDate) === intake && js(mcore.nextReviewDate) === intake, [mo2, mcore]);
  check("[DS-02] …untracked still: tracking, Stufe, dates, exam columns, ride scores and version as before", (await frozen(modus.id)) === mc && !mo2.tracked
    && mo2.trackedReason === null && mo2.ladderDueDate === null && mo2.version === 0 && mo2.rideScores === RIDES);
  check("plan again: same, one core row", (await tc(modus.id, "plan")) === "same" && (await mem.count({ where: { unitId: modus.id } })) === 1);
  check("unplan: core muted, Kern off; plan: the same core back; mute, unmute: its core along; columns frozen", (await wc(modus.id, "unplan")) && (await off("core", modus))
    && !(await one(modus.id)).kern && (await wc(modus.id, "plan")) && (await live("core", modus)) && (await wc(modus.id, "mute")) && (await off("core", modus))
    && (await wc(modus.id, "unmute")) && (await live("core", modus)) && (await frozen(modus.id)) === mc);
  await mem.deleteMany({ where: { unitId: modus.id } });
  check("[DS-05] a core row a cut plan left out: the same tap again introduces it", (await tc(modus.id, "plan")) === "wrote" && (await live("core", modus)));
  const sc = await frozen(spann.id), s0 = await one(spann.id);
  check("unplan of one never adopted: nothing written", (await tc(spann.id, "unplan")) === "same" && js(await one(spann.id)) === js(s0));
  const sf = await fact(spann, "Spannweite", "Maximum minus Minimum");
  await factRow(spann, sf);
  check("[DS-03] rebuilt, untracked: the concept's mute takes its fact and row; unmute brings them back; no column", (await wc(spann.id, "mute")) && (await flag(sf))
    && (await off("fact", sf)) && (await tc(spann.id, "plan")) === STATE && (await wc(spann.id, "unmute")) && !(await flag(sf)) && (await live("fact", sf))
    && (await frozen(spann.id)) === sc && !(await one(spann.id)).dialsAdoptedAt);
  await account("bob");
  const foreign = [await tc(mean.id, "mute"), await tc(modus.id, "plan"), await tap("fact", mf.id, "unmute")];
  check("another account's ids: 404", foreign.every((r) => r === "404 not_found"), foreign);
}

/** The tap module, the fact store's row step and the picture retire as text: the rules a mutation of these files would break. */
function rules() {
  const text = (p: string) => fs.readFileSync(new URL(`../src/lib/concepts/${p}`, import.meta.url), "utf8");
  const code = (p: string) => text(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const body = (src: string, head: string) => { const i = src.indexOf(head); return i < 0 ? "" : src.slice(i, src.indexOf("\n}\n", i)); };

  console.log("§3 the rules as text");
  const taps = code("concept-tracking.ts"), rows = code("concept-tracking-rows.ts"), both = taps + rows;
  check("concept-tracking.ts, -rows.ts: never a $transaction, a date column, or a quiz, grading or team import (root rules 4, 5)",
    !/\$transaction|ladderDueDate|nextReviewDate|@\/lib\/(quiz|grading|team)\//.test(both));
  check("[DS-01, DS-02] …never a ladder column: no trackConcept, tracking reason, ride scores, Stufe, exam column; `tracked` only read",
    !/trackConcept|trackedReason|rideScores|level:|phase:|examKey|examConsolidateDay|lastOutcome/.test(both)
    && (both.match(/\btracked\b/g) ?? []).length === (both.match(/\bc\.tracked\b/g) ?? []).length + 1
    && rows.includes("id: true, lane: true, kern: true, kernLocked: true, tracked: true, dialsAdoptedAt: true,"));
  check("a memory row's mute: a CAS on version (+1); a version-0 core row: on (version 0, muted), no bump",
    rows.includes("where: { id: row.id, userId, version: row.version }, data: { muted, version: { increment: 1 }, ...keep }")
    && rows.includes("where: { id: row.id, userId, version: 0, muted: !muted }, data: { muted, ...keep }") && rows.includes("row.sweepOnly ? { updatedAt: row.updatedAt } : {}"));
  check("a ladder concept's write: a CAS on its two Kern flags, never its version or tracking",
    taps.includes('where: { id, userId, lane: "ladder", kern: c.kern, kernLocked: c.kernLocked }, data }')
    && taps.includes("patch: (c: ConceptRow) => { kern: boolean; kernLocked: boolean } | null"));
  const adopt = code("concept-adopt.ts"), plan = body(adopt, "export async function adoptOnPlan");
  check("[DS-02] concept-adopt.ts › adoptOnPlan: a CAS guarded by untracked and not adopted, team columns only; its core row through introduceUnits",
    plan.includes('where: { id: c.id, userId, lane: "ladder", tracked: false, dialsAdoptedAt: null },')
    && plan.includes("data: { kern: true, kernLocked: true, ...(kind === stored ? {} : { cardKind: kind }), ...(c.moduleCode ? {} : { moduleCode }), dialsAdoptedAt: now },")
    && plan.includes("await introduceUnits(userId, [core], now)") && !/trackConcept|trackedReason|ladderDueDate|nextReviewDate|version|level/.test(plan));
  const store = code("concept-fact-store.ts"), sync = body(store, "export async function syncUnitRows");
  check("concept-fact-store.ts › syncUnitRows: the commit's reads and row step, no revision, Concept or edge write",
    sync.includes("cardReads(userId, conceptId)") && sync.includes("unitRows(userId, unit, r,") && !/conceptCardRevision|prisma\.concept\.|fillContrastSides|commitEdges/.test(sync)
    && body(store, "export async function commitCardRevision").includes("await unitRows(userId, unit, r, buildState === \"built\", reason === \"backfill\", now)"));
  const image = code("concept-image-facts.ts"), retire = body(image, "export async function retireImageFact");
  check("concept-image-facts.ts › retireImageFact: its reason (default „image_wrong“) on the items, the repeat filter and the revision; the image tap passes none",
    retire.includes('repeat: boolean, reason = "image_wrong",') && retire.includes("{ from: ITEM_OPEN, reason }") && retire.includes("i.rejectReason === reason")
    && retire.includes('"fix", null, now, reason)') && !/"image_wrong"/.test(retire.replace('reason = "image_wrong"', ""))
    && (image.match(/retireImageFact\(userId, factId, f\.conceptId, now, (true|false)\)/g) ?? []).length === 2);
}

main().catch((err) => { console.error(err); process.exit(1); });
