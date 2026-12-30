// @suite conceptlibrary
/** P13 review round (2026-10-12) — his taps on a throwaway SQLite: a fact that turns teachable on a muted concept stays muted
 *  (DS-04), the same tap again finishes a cut one (DS-05; round 2: a list's unmute, R2-SEC-02), two sides of one conflict kept
 *  at once and a claim in flight or cut (COR-03; round 2: the later claim wins), the muted rule (`concept-tracking-rows.ts ›
 *  conceptMuted`, DS-01), Nachbauen per upload and per card (COR-05; round 2: a card's own semester and subject, DS2-03),
 *  a picture fact still owed his „Stimmt“ in the summary's count (r2 RR2-RT-06); no dotenv, Turso or model call; statistics
 *  only. The taps themselves: tests/test-concept-library-2.ts, the ladder lane: -tracking.ts, forced interleavings: -15.ts. */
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
/** `failOnce` = "<model>.<operation>": that query's next call throws once (a cut tap). */
let failOnce = "";
let base: PrismaClient | null = null;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-library-12-test-"));
  const dbUrl = `file:${path.join(dir, "library12.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const db = (base = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }));
    (globalThis as { prisma?: unknown }).prisma = db.$extends({ query: { $allModels: { async $allOperations({ model, operation, args, query }) {
      if (failOnce && failOnce === `${model}.${operation}`) { failOnce = ""; throw new Error("injected failure"); }
      return query(args);
    } } } });
    await run();
  } finally {
    await base?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (the review round's taps): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const mem = prisma.conceptMemory, revs = prisma.conceptCardRevision;
  const T = await import("../src/lib/concepts/concept-tracking");
  const { CONFLICT_CLAIM_PREFIX: AT, CONFLICT_KEPT_NOTE: KEPT, CONFLICT_LOST_NOTE: LOST } = await import("../src/lib/concepts/concept-fact-conflicts");
  const { conceptMuted } = await import("../src/lib/concepts/concept-tracking-rows");
  const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
  const { fetchLectureDetail } = await import("../src/lib/concepts/concept-lecture-detail");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const B = await import("../src/lib/concepts/concept-backfill");
  const { adoptOnPlan } = await import("../src/lib/concepts/concept-adopt");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  type Req = import("../src/lib/concepts/library-views").TrackingRequest;
  type Unit = { id: string; lectureId: string };
  type X = Record<string, unknown>;

  const TUE = dayOfIso("2026-11-10");
  const NOW = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
  const OLD = new Date(NOW.getTime() - 30 * 86_400_000);
  let seq = 0;
  let U = "";
  const account = async (tag: string) => {
    U = (await prisma.user.create({ data: { email: `${tag}@example.test`, appConfig: { create: { conceptsOverride: true, conceptEngine: "team" } } } })).id;
  };
  const lecture = (uploadId: string, x: X = {}) => prisma.conceptLecture.create({ data: {
    userId: U, uploadId, ...MOD, title: `VL ${++seq}`, status: "ready", lane: "team", buildState: "ready", createdAt: OLD, ...x } });
  const concept = (lectureId: string, name: string, x: X = {}) => prisma.concept.create({ data: {
    userId: U, lectureId, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", tier: "T1", buildState: "built", ...x } });
  const fact = (c: Unit, value: string, x: X = {}) => prisma.conceptFact.create({ data: {
    userId: U, conceptId: c.id, lectureId: c.lectureId, moduleCode: "M3", sourceId: "src-1", handle: `F${++seq}`, type: "property", facet: "properties", tier: "T1",
    subject: "Median", value, keySlot: "subject", text: `Median: ${value}`, anchor: `Median: ${value}`, page: ++seq, status: "verified", verifiedBy: "pro", ...x } });
  const fresh = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id } });
  const row = (unitKind: string, unitId: string) => mem.findFirst({ where: { unitKind, unitId } });
  const tap = async (target: Req["target"], id: string, action: Req["action"]) => {
    const r = await T.applyTracking(U, { target, id, action }, NOW);
    return r.ok ? (r.capBlocked !== undefined ? `cap:${r.capBlocked}` : r.wrote ? "wrote" : "same") : `${r.status} ${r.error}`;
  };
  const cut = (model: string, fn: () => Promise<unknown>) => { failOnce = model; return fn().then(() => "", (e: Error) => e.message); };
  const shown = async (lectureId: string, conceptId: string) => (await fetchLectureDetail(U, lectureId, NOW))?.concepts.find((c) => c.id === conceptId);

  console.log("§1 [DS-04] a fact that turns teachable on a muted concept stays muted");
  await account("mia");
  const l1 = await lecture("up-mia");
  const median = await concept(l1.id, "Median");
  const taught = await fact(median, "Wert in der Mitte");
  const fig = await fact(median, "Linie in der Box", { status: "figure_pending", verifiedBy: null, anchorKind: "figure", match: "figure" });
  const [ca, cb] = [await fact(median, "teilt 50 : 50", { status: "conflicted" }), await fact(median, "teilt 40 : 60", { status: "conflicted" })];
  await prisma.conceptFact.update({ where: { id: ca.id }, data: { note: `conflict_of:${cb.id}` } });
  await prisma.conceptFact.update({ where: { id: cb.id }, data: { note: `conflict_of:${ca.id}` } });
  const pic = await fact(median, "Box: Quartilsabstand", { status: "anchored", anchorKind: "image", risk: true, verifiedBy: null });
  await commitCardRevision(U, median.id, "build", "t-median", NOW);
  check("muted: every fact a card lists takes the flag — taught, figure, conflict sides, a picture fact not yet taught",
    (await tap("concept", median.id, "mute")) === "wrote" && (await Promise.all([taught, fig, ca, cb, pic].map((f) => fresh(f.id)))).every((f) => f.muted));
  check("figure „Stimmt“: verified by him, still muted, no live row; the concept still muted", (await tap("fact", fig.id, "figure_ok")) === "wrote"
    && (await fresh(fig.id)).status === "verified" && (await fresh(fig.id)).muted && (await row("fact", fig.id))?.muted !== false && (await shown(l1.id, median.id))?.muted === true);
  check("a conflict side kept: verified, still muted, no live row; the concept still muted", (await tap("fact", ca.id, "conflict_keep")) === "wrote"
    && (await fresh(ca.id)).status === "verified" && (await fresh(ca.id)).muted && (await row("fact", ca.id))?.muted !== false && (await shown(l1.id, median.id))?.muted === true);
  check("a picture fact's „Stimmt“: his, still muted, no live row", (await tap("fact", pic.id, "image_ok")) === "wrote" && (await fresh(pic.id)).verifiedBy === "student"
    && (await fresh(pic.id)).muted && (await row("fact", pic.id))?.muted !== false && (await shown(l1.id, median.id))?.muted === true);
  check("unmute: all of them back, each a live row", (await tap("concept", median.id, "unmute")) === "wrote" && (await shown(l1.id, median.id))?.muted === false
    && (await Promise.all([taught, fig, ca, pic].map((f) => row("fact", f.id)))).every((r) => r?.muted === false), await Promise.all([taught, fig, ca, pic].map((f) => row("fact", f.id))));
  const fig2 = await fact(median, "Whisker bis 1,5 IQR", { status: "figure_pending", verifiedBy: null, anchorKind: "figure", match: "figure" });
  await commitCardRevision(U, median.id, "fix", "t-median-2", NOW);
  check("counter-case: unmuted, a figure „Stimmt“ introduces a live row", (await tap("fact", fig2.id, "figure_ok")) === "wrote" && (await row("fact", fig2.id))?.muted === false);

  console.log("§2 [DS-05] the same tap again finishes a cut one");
  await account("ole");
  const l2 = await lecture("up-ole");
  const mw = await concept(l2.id, "Mittelwert");
  const mf = await fact(mw, "Summe durch n", { type: "definition", facet: "definition", keySlot: "subject" });
  await commitCardRevision(U, mw.id, "build", "t-mw", NOW);
  const k1 = await cut("ConceptCardRevision.create", () => tap("concept", mw.id, "plan"));
  const kerned = (await prisma.concept.findUniqueOrThrow({ where: { id: mw.id } })).kern, before = await revs.count({ where: { conceptId: mw.id } });
  check("plan cut at its card revision: Kern written, no revision, its core not live", k1 === "injected failure" && kerned && before === 1 && (await row("core", mw.id))?.muted !== false);
  check("…the same tap again: the revision „kern_plan“ and the live core; again: same", (await tap("concept", mw.id, "plan")) === "wrote"
    && (await revs.findFirst({ where: { conceptId: mw.id }, orderBy: { rev: "desc" } }))?.note === "kern_plan" && (await row("core", mw.id))?.muted === false
    && (await tap("concept", mw.id, "plan")) === "same" && (await revs.count({ where: { conceptId: mw.id } })) === 2);
  const m1 = await cut("ConceptMemory.groupBy", () => tap("fact", mf.id, "mute"));
  check("its only fact muted, cut at the row step: the flag written, the core still live", m1 === "injected failure" && (await fresh(mf.id)).muted && (await row("core", mw.id))?.muted === false);
  check("…the same tap again: the core rule runs (core muted); again: same", (await tap("fact", mf.id, "mute")) === "wrote" && (await row("core", mw.id))?.muted === true
    && (await tap("fact", mf.id, "mute")) === "same");
  const box = await concept(l2.id, "Boxplot");
  const bf = await fact(box, "Box von Q1 bis Q3", { status: "figure_pending", verifiedBy: null, anchorKind: "figure", match: "figure" });
  await commitCardRevision(U, box.id, "build", "t-box", NOW);
  const f1 = await cut("ConceptCardRevision.create", () => tap("fact", bf.id, "figure_ok"));
  check("a figure „Stimmt“ cut at its revision: verified, the card still waits for it", f1 === "injected failure" && (await fresh(bf.id)).status === "verified"
    && (await revs.count({ where: { conceptId: box.id } })) === 1);
  check("…the same tap again: the revision „figure_ok“ (no longer waiting) and its row; again: same", (await tap("fact", bf.id, "figure_ok")) === "wrote"
    && (await revs.findFirst({ where: { conceptId: box.id }, orderBy: { rev: "desc" } }))?.card.includes(`"figure":[]`) === true && (await row("fact", bf.id))?.muted === false
    && (await tap("fact", bf.id, "figure_ok")) === "same");
  const lst = await prisma.conceptFactSet.create({ data: { userId: U, conceptId: mw.id, lectureId: l2.id, handle: `S${++seq}`, name: "Lagemaße", tier: "T1", size: 2, status: "complete" } });
  for (const v of ["Median", "Modus"]) await fact(mw, v, { type: "classification", facet: "subtypes", keySlot: "value", subject: "Lagemaße", setId: lst.id });
  await commitCardRevision(U, mw.id, "fix", "t-list", NOW);
  const listRow = () => row("set", lst.id);
  check("a list muted: its row muted", (await tap("set", lst.id, "mute")) === "wrote" && (await listRow())?.muted === true);
  const u1 = await cut("ConceptMemory.groupBy", () => tap("set", lst.id, "unmute"));
  check("[r2 R2-SEC-02] its unmute cut at the row step: the flag written, its row still muted", u1 === "injected failure"
    && !(await prisma.conceptFactSet.findUniqueOrThrow({ where: { id: lst.id } })).muted && (await listRow())?.muted === true, [u1, await listRow()]);
  const u2 = await tap("set", lst.id, "unmute");   // a 200: the row step's reconcile is no counted write (`syncUnitRows` reports created rows)
  check("…the same tap again: the row step runs — its row back; again: same", /^(wrote|same)$/.test(u2) && (await listRow())?.muted === false
    && (await tap("set", lst.id, "unmute")) === "same", u2);

  console.log("§3 [COR-03] two sides of one conflict kept at the same moment");
  await account("pia");
  const l3 = await lecture("up-pia");
  const sig = await concept(l3.id, "Signifikanz");
  const side = (value: string) => fact(sig, value, { status: "conflicted", type: "number" });
  const pair = async () => {
    const [x, y] = [await side("p < 0,05"), await side("p < 0,01")];
    await prisma.conceptFact.update({ where: { id: x.id }, data: { note: `conflict_of:${y.id}` } });
    await prisma.conceptFact.update({ where: { id: y.id }, data: { note: `conflict_of:${x.id}` } });
    return [x, y].sort((a, b) => (a.id < b.id ? -1 : 1));
  };
  const kept = (f: { status: string; note: string | null; verifiedBy: string | null }) => f.status === "verified" && f.note === KEPT && f.verifiedBy === "student";
  const lost = (f: { status: string; note: string | null }) => f.status === "retired" && !!f.note?.includes(LOST) && !f.note.includes(KEPT) && !f.note.includes(AT);
  for (let i = 0; i < 6; i++) {
    const [x, y] = await pair();
    const order = i % 2 ? [y, x] : [x, y];
    const res = await Promise.all(order.map((f) => tap("fact", f.id, "conflict_keep")));
    const [fx, fy] = [await fresh(x.id), await fresh(y.id)];
    const one = (kept(fx) && lost(fy)) || (kept(fy) && lost(fx));
    const winner = kept(fx) ? x : y, loser = winner === x ? y : x;
    check(`race ${i + 1}: exactly one side kept and settled, the other lost; re-taps: same, 409`, one && (await tap("fact", winner.id, "conflict_keep")) === "same"
      && (await tap("fact", loser.id, "conflict_keep")) === "409 state", { res, fx: [fx.status, fx.note], fy: [fy.status, fy.note] });
  }
  /** A keep of `f` claimed at `ms` and not settled (in flight, or cut after its claim). */
  const claim = (f: { id: string }, other: { id: string }, ms: number) =>
    prisma.conceptFact.update({ where: { id: f.id }, data: { status: "verified", note: `conflict_of:${other.id},${KEPT},${AT}${ms}` } });
  const [s1, s2] = await pair();
  await claim(s2, s1, NOW.getTime());
  check("a larger side claimed at the same instant: the smaller keeps, the larger retires", (await tap("fact", s1.id, "conflict_keep")) === "wrote"
    && kept(await fresh(s1.id)) && lost(await fresh(s2.id)));
  const [t1, t2] = await pair();
  await claim(t1, t2, NOW.getTime());
  check("a smaller side claimed at the same instant: the larger yields (409 busy, its claim left to the winner); the smaller's own tap finishes",
    (await tap("fact", t2.id, "conflict_keep")) === "409 busy" && (await fresh(t2.id)).status === "verified" && (await tap("fact", t1.id, "conflict_keep")) === "wrote"
    && kept(await fresh(t1.id)) && lost(await fresh(t2.id)));
  const [v1, v2] = await pair();
  await claim(v1, v2, NOW.getTime() - 60_000);
  check("[r2] a smaller side claimed a minute earlier and never settled (a cut keep): a later keep of the other side wins",
    (await tap("fact", v2.id, "conflict_keep")) === "wrote" && kept(await fresh(v2.id)) && lost(await fresh(v1.id)) && (await tap("fact", v1.id, "conflict_keep")) === "409 state");

  console.log("§4 [DS-01] conceptMuted: team rows only, never a ladder column");
  const F = (muted: boolean) => ({ muted }), core = (muted: boolean) => ({ muted });
  const table: [string, boolean, { muted: boolean }[], { muted: boolean } | null, boolean][] = [
    ["team", false, [], core(true), true], ["team", true, [F(true), F(true)], core(false), true], ["team", true, [F(true), F(false)], core(true), false],
    ["team", false, [], null, false], ["ladder", true, [], core(true), true], ["ladder", true, [], core(false), false], ["ladder", true, [F(false)], core(true), false],
    ["ladder", true, [F(true)], core(true), true], ["ladder", false, [F(true)], core(true), true], ["ladder", false, [], core(true), false], ["ladder", false, [F(false)], null, false],
    ["ladder", true, [], null, false],
  ];
  const got = table.map(([lane, kern, facts, c]) => conceptMuted({ lane, kern }, facts, c));
  check("team: taught facts all muted, else its core; ladder: none of its taught facts live and — Kern — its core muted, — not Kern — a taught fact",
    js(got) === js(table.map((r) => r[4])), got);

  console.log("§5 [COR-05] Nachbauen: per upload, per card");
  await account("ben");
  const ARCHIVE = js({ fileUrl: "https://example.test/vl.pdf", files: [] });
  const ladder = (uploadId: string, semester: number, x: X = {}) => lecture(uploadId, { semester, lane: "ladder", buildState: "legacy", sourceMaterialContent: ARCHIVE, ...x });
  const a1 = await ladder("up-1", 1), a2 = await ladder("up-2", 2), none = await ladder("up-3", 2, { sourceMaterialContent: js({ text: "Folientext" }) });
  const ue = await ladder("up-4", 2, { subjectMain: "Statistik I – Übung" });   // the same semester and code, another subject: another card
  const t = await lecture("up-t");
  const summary = await fetchLibrarySummary(U, NOW);
  const flag = (id: string) => summary.lectures.find((l) => l.id === id)?.rebuildable;
  check("rebuildable: a ladder upload with its original true, without one false, a team lecture none", js([flag(a1.id), flag(a2.id), flag(none.id), flag(t.id)])
    === js([true, true, false, undefined]), summary.lectures.map((l) => [l.id, l.rebuildable]));
  const S1 = MOD.subjectMain, ok = [B.backfillRequestOf({ semester: 2, subjectMain: S1 }), B.backfillRequestOf({ moduleCode: " M3 ", semester: null })];
  const bad = [{ moduleCode: "M3", semester: 2 }, { all: true, semester: 2 }, { subjectMain: S1 }, { semester: 2 }, { semester: 0, subjectMain: S1 }, { semester: 2.5, subjectMain: S1 },
    { semester: "2", subjectMain: S1 }, { semester: 100, subjectMain: S1 }, { semester: 2, subjectMain: " " }, { semester: 2, subjectMain: 5 }, { semester: 2, subjectMain: S1, moduleCode: "M3" }];
  check("backfillRequestOf: a card's {semester (a whole 1–99), subjectMain}, {moduleCode} alone (semester null = absent); a semester beside another target and the rest null",
    js(ok) === js([{ semester: 2, subjectMain: S1 }, { moduleCode: "M3" }]) && bad.every((b) => B.backfillRequestOf(b) === null) && B.BACKFILL_SHAPE.includes("{semester: number, subjectMain: string}"),
    bad.filter((b) => B.backfillRequestOf(b) !== null));
  const cards = summary.modules.map((m) => [m.semester, m.subjectMain, m.backfillable]);
  const started = await B.startBackfill(U, { semester: 2, subjectMain: S1 }, NOW);
  check("[r2 DS2-03] „Alle nachbauen (1)“ of the semester-2 card: its own startable upload only — never semester 1's, nor the same code's other subject",
    js(started) === js({ enqueued: 1, lectureIds: [a2.id] }) && js(cards) === js([[1, S1, 1], [2, S1, 1], [2, "Statistik I – Übung", 1]])
      && !(await prisma.conceptLecture.findUniqueOrThrow({ where: { id: a1.id } })).buildRunId && !(await prisma.conceptLecture.findUniqueOrThrow({ where: { id: ue.id } })).buildRunId,
    { started, cards });

  console.log("§6 adoptOnPlan refuses what the deck heal owns");
  const tracked = await concept(a1.id, "Varianz", { lane: "ladder", tracked: true, trackedReason: "rank", cardKind: null, buildState: "" });
  const merged = await concept(a1.id, "Streuung", { lane: "ladder", mergedIntoId: tracked.id, cardKind: null, buildState: "" });
  const teamOne = await concept(t.id, "Spannweite");
  const res = [await adoptOnPlan(U, tracked.id, NOW), await adoptOnPlan(U, merged.id, NOW), await adoptOnPlan(U, teamOne.id, NOW)];
  check("tracked, merged, team-lane: false, nothing written", js(res) === "[false,false,false]"
    && !(await mem.count({ where: { unitId: { in: [tracked.id, merged.id, teamOne.id] } } })) && !(await prisma.concept.findUniqueOrThrow({ where: { id: tracked.id } })).dialsAdoptedAt);

  console.log("§7 [r2 RR2-RT-06] the summary's open figures: a picture fact still owed his „Stimmt“, verified or anchored");
  await account("lea");
  const l7 = await lecture("up-lea");
  const bx = await concept(l7.id, "Boxplot");
  const img = (x: X) => fact(bx, "Box: Quartilsabstand", { anchorKind: "image", risk: true, ...x });
  for (const x of [{ status: "anchored", verifiedBy: null }, { status: "verified" }, { status: "anchored", verifiedBy: "student" }, { status: "anchored", verifiedBy: null, muted: true }]) await img(x);
  const open7 = (await fetchLibrarySummary(U, NOW)).lectures.find((l) => l.id === l7.id)?.counts.figuresOpen;
  check("anchored or verified, not his, unmuted: counted (2); confirmed by him or muted: not", open7 === 2, open7);
}

main().catch((err) => { console.error(err); process.exit(1); });
