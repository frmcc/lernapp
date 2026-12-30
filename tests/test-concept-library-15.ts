// @suite conceptlibrary
/** P13 review round 2 (2026-10-12) — „Diese gilt“ on both sides of one number conflict under forced interleavings, on a
 *  throwaway SQLite (COR2-01, DS2-01, RR2-RT-01): a keep judges each partner inside its CAS on the fresh row, so a call that
 *  read a partner as open never retires it once it is a claim ahead or settled — exactly one side ends kept and settled, the
 *  other lost, and the replies say so (one „wrote“, one 409). The later claim wins, on the same instant the smaller id. A
 *  keep cut after its claim stays on the day view and in the library; the same tap finishes it, a later tap on the other
 *  side decides against it (COR2-02, DS2-02, R2-SEC-01). A side naming another account's fact leaves that fact as it was
 *  (R2-SEC-02). Each call's queries are held through AsyncLocalStorage; no dotenv, Turso or model call; statistics only.
 *  The protocol's single-call cases: tests/test-concept-library-2.ts §4, -12 §3. */
import { AsyncLocalStorage } from "node:async_hooks";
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
type Where = Record<string, unknown>;
type Match = (model: string, op: string, where: Where) => boolean;
/** The call a query belongs to („A“, „B“; none: the test's own reads). */
const flows = new AsyncLocalStorage<string>();
/** A held query: call `flow` waits before the `nth` query `match` accepts until `release()`. */
interface Hold { flow: string; nth: number; seen: number; match: Match; reached: () => void; gate: Promise<void> }
let holds: Hold[] = [];
/** A cut: call `flow`'s next query `match` accepts throws once. */
let cut: { flow: string; match: Match } | null = null;
/** Two devices: each query of a call waits this many ms first (none: null). */
let jitter: (() => number) | null = null;
let base: PrismaClient | null = null;

function hold(flow: string, nth: number, match: Match) {
  let reached = (): void => {}, release = (): void => {};
  const at = new Promise<void>((r) => { reached = r; }), gate = new Promise<void>((r) => { release = r; });
  holds.push({ flow, nth, seen: 0, match, reached, gate });
  return { at, release };
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-library-15-test-"));
  const dbUrl = `file:${path.join(dir, "library15.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const db = (base = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }));
    (globalThis as { prisma?: unknown }).prisma = db.$extends({ query: { $allModels: { async $allOperations({ model, operation, args, query }) {
      const flow = flows.getStore(), where = ((args as { where?: Where } | undefined)?.where ?? {});
      if (flow !== undefined) {
        if (jitter) { const ms = jitter(); await new Promise((r) => setTimeout(r, ms)); }
        for (const h of holds) if (h.flow === flow && h.match(model, operation, where) && ++h.seen === h.nth) { h.reached(); await h.gate; }
        if (cut && cut.flow === flow && cut.match(model, operation, where)) { cut = null; throw new Error("injected failure"); }
      }
      return query(args);
    } } } });
    await run();
  } finally {
    await base?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (a conflict kept from two sides at once): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const T = await import("../src/lib/concepts/concept-tracking");
  const { CONFLICT_CLAIM_PREFIX, CONFLICT_KEPT_NOTE, CONFLICT_LOST_NOTE, claimedSide } = await import("../src/lib/concepts/concept-fact-conflicts");
  const { conflictTapViews, uploadConflicts } = await import("../src/lib/concepts/concept-library-taps");
  const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  type Fact = { id: string };

  const NOW = new Date(berlinDateOfDay(dayOfIso("2026-11-10")).getTime() + 10 * 3_600_000);
  const LATER = new Date(NOW.getTime() + 60_000);
  let seq = 0, U = "", upload = "";
  /** A fresh account with one built team unit and a number conflict of two sides: [smaller id, larger id]. */
  const pair = async (tag: string): Promise<[Fact, Fact]> => {
    U = (await prisma.user.create({ data: { email: `${tag}@example.test`, appConfig: { create: { conceptsOverride: true, conceptEngine: "team" } } } })).id;
    upload = `up-${tag}`;
    const l = await prisma.conceptLecture.create({ data: { userId: U, uploadId: upload, ...MOD, title: "VL 1", status: "ready", lane: "team", buildState: "ready",
      createdAt: new Date(NOW.getTime() - 30 * 86_400_000) } });
    const c = await prisma.concept.create({ data: { userId: U, lectureId: l.id, ...MOD, handle: `K${++seq}`, name: "Signifikanz", rank: "A", card: "{}", lane: "team",
      cardKind: "Definition", tier: "T1", buildState: "built" } });
    const side = (value: string) => prisma.conceptFact.create({ data: { userId: U, conceptId: c.id, lectureId: l.id, moduleCode: "M3", sourceId: "src-1", handle: `F${++seq}`,
      type: "number", facet: "properties", tier: "T1", subject: "Signifikanzniveau", value, keySlot: "subject", text: `Signifikanzniveau: ${value}`,
      anchor: `Signifikanzniveau: ${value}`, page: ++seq, status: "conflicted", verifiedBy: "pro" } });
    const [x, y] = [await side("α = 0,05"), await side("α = 0,01")];
    await prisma.conceptFact.update({ where: { id: x.id }, data: { note: `conflict_of:${y.id}` } });
    await prisma.conceptFact.update({ where: { id: y.id }, data: { note: `conflict_of:${x.id}` } });
    await commitCardRevision(U, c.id, "build", `t-${tag}`, NOW);
    return x.id < y.id ? [x, y] : [y, x];
  };
  const reply = (r: Awaited<ReturnType<typeof T.applyTracking>>) => (r.ok ? (r.wrote ? "wrote" : "same") : `${r.status} ${r.error}`);
  /** His „Diese gilt“ on `f` as call `flow`, at `now`. */
  const keep = (flow: string, f: Fact, now = NOW) => flows.run(flow, () => T.applyTracking(U, { target: "fact", id: f.id, action: "conflict_keep" }, now)).then(reply);
  const fresh = (f: Fact) => prisma.conceptFact.findUniqueOrThrow({ where: { id: f.id } });
  const settled = (x: { status: string; note: string | null; verifiedBy: string | null }) => x.status === "verified" && x.note === CONFLICT_KEPT_NOTE && x.verifiedBy === "student";
  const lost = (x: { status: string; note: string | null }) => x.status === "retired" && !!x.note?.includes(CONFLICT_LOST_NOTE) && !x.note.includes(CONFLICT_KEPT_NOTE)
    && !x.note.includes(CONFLICT_CLAIM_PREFIX);
  /** Exactly `win` kept and settled, `lose` lost — and nothing undoes it: the winner's re-tap „same“, the loser's 409 „state“. */
  const decided = async (win: Fact, lose: Fact) => settled(await fresh(win)) && lost(await fresh(lose)) && (await keep("re", win)) === "same" && (await keep("re", lose)) === "409 state";
  const state = async (...xs: Fact[]) => Promise.all(xs.map(async (f) => { const x = await fresh(f); return `${x.status} ${x.note}`; }));
  /** Call `flow`'s read of fact `id` (the CAS's fresh read of a partner, `concept-tracking-rows.ts › casFact`). */
  const readOf = (id: string): Match => (m, op, w) => m === "ConceptFact" && op === "findFirst" && w.id === id;
  /** Call `flow`'s read of its partners by id (`sidesOf`: once before its claim, once after). */
  const sidesRead = (id: string): Match => (m, op, w) => m === "ConceptFact" && op === "findMany" && js(w.id ?? null).includes(id);

  console.log("§1 [COR2-01/DS2-01/RR2-RT-01] the larger side read the smaller as open, then the smaller claimed");
  {
    const [A, B] = await pair("s1");
    const hB = hold("B", 1, readOf(A.id));          // B claimed and read A conflicted; it is about to judge A
    const tapB = keep("B", B);
    await hB.at;
    const hA = hold("A", 2, sidesRead(B.id));       // A claimed (same instant); it is about to judge B
    const tapA = keep("A", A);
    await hA.at;
    const claimedA = await fresh(A);
    hB.release();
    const rB = await tapB, afterB = await state(A, B);
    hA.release();
    const rA = await tapA;
    check("both claimed at once: B's own CAS finds A a claim ahead (same instant, smaller id) — B yields with 409 busy and retires nothing",
      claimedSide(claimedA) && rB === "409 busy" && afterB[0].startsWith("verified ") && afterB[1].startsWith("verified "), { rB, afterB });
    check("…A retires B and settles: A „wrote“; exactly A kept and settled, B lost; re-taps same / 409", rA === "wrote" && (await decided(A, B)), { rA, end: await state(A, B) });
  }

  console.log("§2 the larger side held while the smaller's whole tap runs; then it resumes");
  {
    holds = [];
    const [A, B] = await pair("s2");
    const hB = hold("B", 1, readOf(A.id));
    const tapB = keep("B", B);
    await hB.at;
    const rA = await keep("A", A);
    const mid = await state(A, B);
    hB.release();
    const rB = await tapB;
    check("A answers 200 and is settled while B waits; B resumes: a settled side is never undone — B 409 busy, A still kept, B lost",
      rA === "wrote" && settled(await fresh(A)) && rB === "409 busy" && (await decided(A, B)), { rA, mid, rB, end: await state(A, B) });
  }

  console.log("§3 the later claim wins: B tapped a minute after A, both in flight");
  {
    holds = [];
    const [A, B] = await pair("s3");
    const hB = hold("B", 1, readOf(A.id));
    const tapB = keep("B", B, LATER);
    await hB.at;
    const hA = hold("A", 2, sidesRead(B.id));
    const tapA = keep("A", A, NOW);
    await hA.at;
    hB.release();
    const rB = await tapB;
    hA.release();
    const rA = await tapA;
    check("B (later) retires A's claim and settles; A resumes, meets B settled: 409 busy — exactly B kept", rB === "wrote" && rA === "409 busy" && (await decided(B, A)),
      { rA, rB, end: await state(A, B) });
    const [C, D] = await pair("s3b");
    const hC = hold("C", 2, sidesRead(D.id));       // C claimed at NOW and holds before judging D
    const tapC = keep("C", C, NOW);
    await hC.at;
    const rD = await keep("D", D, LATER);
    hC.release();
    const rC = await tapC;
    check("…the other way round: D (later, larger id) runs while C waits after its claim — D wrote, C 409 busy, exactly D kept", rD === "wrote" && rC === "409 busy"
      && (await decided(D, C)), { rC, rD, end: await state(C, D) });
  }

  console.log("§4 two devices: every query of both taps delayed 0–3 ms (seeded), 40 times, a third with A a minute later");
  {
    holds = [];
    let seed = 7;
    const tally: Record<string, number> = {};
    for (let i = 0; i < 40; i++) {
      const [A, B] = await pair(`s4-${i}`);
      jitter = () => { seed = (seed * 48271) % 2147483647; return seed % 4; };   // MINSTD: exact in a double
      const res = await Promise.all([keep("A", A, i % 3 ? NOW : LATER), keep("B", B, NOW)]);
      jitter = null;
      const [a, b] = [await fresh(A), await fresh(B)];
      const one = (settled(a) && lost(b)) || (settled(b) && lost(a));
      const replies = [...res].sort().join("/");
      const key = `${one ? "one kept" : `${a.status}/${b.status}`} ${replies}`;
      tally[key] = (tally[key] ?? 0) + 1;
    }
    const keys = Object.keys(tally);
    check("every run: exactly one side kept and settled, the other lost; the replies one „wrote“, one 409",
      keys.every((k) => /^one kept 409 \w+\/wrote$/.test(k)), tally);
    console.log(`    outcomes: ${js(tally)}`);
  }

  console.log("§5 [COR2-02/DS2-02/R2-SEC-01] a keep cut after its claim: still offered; the same tap finishes, a later tap decides");
  {
    for (const chosen of ["smaller", "larger"] as const) {
      const [lo, hi] = await pair(`s5-${chosen}`);
      const [A, B] = chosen === "smaller" ? [lo, hi] : [hi, lo];   // A: his first choice
      cut = { flow: "A", match: (m, op, w) => m === "ConceptFact" && op === "updateMany" && w.id === B.id };   // B's retire fails once
      const r1 = await keep("A", A).catch((e: Error) => e.message);
      const ids = (g: { sides: { factId: string }[] }[]) => js(g.map((x) => x.sides.map((y) => (y.factId === A.id ? "A" : y.factId === B.id ? "B" : y.factId)).sort()));
      const lib = await uploadConflicts(U, upload, 1), day = await conflictTapViews(U);
      check(`(${chosen} id chosen) cut after A's claim: A a claim, B conflicted — the library and the day still offer both sides`,
        r1 === "injected failure" && claimedSide(await fresh(A)) && (await fresh(B)).status === "conflicted" && ids(lib) === '[["A","B"]]' && ids(day) === '[["A","B"]]',
        { r1, lib: ids(lib), day: ids(day) });
      const rB = await keep("B", B, LATER);
      check(`…his tap on B a minute later wins: B kept and settled, A lost (his last choice); the conflict leaves both lists`, rB === "wrote" && (await decided(B, A))
        && !(await uploadConflicts(U, upload, 1)).length && !(await conflictTapViews(U)).length, { rB, end: await state(A, B) });
    }
    const [A, B] = await pair("s5-again");
    cut = { flow: "A", match: (m, op, w) => m === "ConceptFact" && op === "updateMany" && w.id === B.id };
    await keep("A", A).catch(() => "");
    check("…the same tap again (a minute later) finishes it: A kept and settled, B lost", (await keep("A", A, LATER)) === "wrote" && (await decided(A, B)));
    const [C, D] = await pair("s5-both");
    cut = { flow: "C", match: (m, op, w) => m === "ConceptFact" && op === "updateMany" && w.id === D.id };
    await keep("C", C).catch(() => "");
    cut = { flow: "D", match: (m, op, w) => m === "ConceptFact" && op === "updateMany" && w.id === C.id };
    const half = new Date(NOW.getTime() + 30_000), r2 = await keep("D", D, half).catch((e: Error) => e.message);
    const day2 = await conflictTapViews(U);
    check("both sides' keeps cut after their claims (C, then D half a minute later): both claims, the day view still offers the pair",
      r2 === "injected failure" && claimedSide(await fresh(C)) && claimedSide(await fresh(D)) && js(day2.map((g) => g.sides.length)) === "[2]", { r2, day2 });
    check("…his tap on C again a minute later takes that instant and wins over D's later claim: C kept and settled, D lost (his last tap)",
      (await keep("C", C, LATER)) === "wrote" && (await decided(C, D)), await state(C, D));
    const [P, Q] = await pair("s5-settle");
    cut = { flow: "P", match: (m, op) => m === "ConceptCardRevision" && op === "create" };   // cut after Q's retire, before P's settle
    const r = await keep("P", P).catch((e: Error) => e.message);
    const lone = await uploadConflicts(U, upload, 1);
    check("a keep cut before its settle: Q lost, P a claim — the library offers P alone („gilt sie?“), the day view none (two sides or more)",
      r === "injected failure" && claimedSide(await fresh(P)) && lost(await fresh(Q)) && js(lone.map((g) => g.sides.map((x) => x.factId))) === js([[P.id]])
        && !(await conflictTapViews(U)).length, { r, lone });
    check("…its tap there finishes it", (await keep("P", P)) === "wrote" && (await decided(P, Q)));
  }

  console.log("§6 a settled side is never undone; another account's fact is never his partner");
  {
    const [A, B] = await pair("s6");
    await prisma.conceptFact.update({ where: { id: A.id }, data: { status: "verified", verifiedBy: "student", note: CONFLICT_KEPT_NOTE } });
    await prisma.conceptFact.update({ where: { id: B.id }, data: { status: "verified", note: `conflict_of:${A.id},${CONFLICT_KEPT_NOTE},${CONFLICT_CLAIM_PREFIX}${NOW.getTime()}` } });
    check("a claim on the other side of a settled one (a later tap): it gives way — 409 busy, retired; the settled side as it was",
      (await keep("B", B, LATER)) === "409 busy" && lost(await fresh(B)) && settled(await fresh(A)));
    const [X] = await pair("s6-own");
    const me = U;
    const [E] = await pair("s6-eve");   // another account's conflicted fact, in a unit still being built
    await prisma.concept.update({ where: { id: (await prisma.conceptFact.findUniqueOrThrow({ where: { id: E.id } })).conceptId }, data: { buildState: "pending" } });
    const eve = js(await fresh(E));
    U = me;
    await prisma.conceptFact.update({ where: { id: X.id }, data: { note: `conflict_of:${E.id}` } });
    await prisma.conceptFact.updateMany({ where: { userId: me, status: "conflicted", NOT: { id: X.id } }, data: { status: "verified", note: null } });
    check("[R2-SEC-02] his side naming another account's fact (its unit being built): no 409, kept and settled alone; that fact byte-identical", (await keep("X", X)) === "wrote"
      && settled(await fresh(X)) && js(await fresh(E)) === eve);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
