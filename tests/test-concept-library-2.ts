// @suite conceptlibrary
/** P13 — his taps on team units (`src/lib/concepts/concept-tracking.ts`) on a throwaway SQLite, then the tracking route as text; no
 *  dotenv, Turso or model call; statistics only. The ladder lane and the tap rules as text: tests/test-concept-library-tracking.ts. */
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
/** Hooks on `updateMany` by id: `race.left` of them on `race.id` lose to `race.cut()`; `failOnce`'s next one throws. */
let race = { id: "", left: 0, cut: async (): Promise<unknown> => 0 };
let failOnce = "";
let base: PrismaClient | null = null;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-library-2-test-"));
  const dbUrl = `file:${path.join(dir, "library2.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const db = (base = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }));
    (globalThis as { prisma?: unknown }).prisma = db.$extends({ query: { $allModels: { async updateMany({ args, query }) {
      const id = (args as { where?: { id?: unknown } }).where?.id;
      if (failOnce && id === failOnce) { failOnce = ""; throw new Error("injected failure"); }
      if (race.left > 0 && id === race.id && race.left--) await race.cut();
      return query(args);
    } } } });
    await run();
  } finally {
    await base?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (his taps): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const mem = prisma.conceptMemory, revs = prisma.conceptCardRevision, b = base as PrismaClient;
  const T = await import("../src/lib/concepts/concept-tracking");
  const { CONFLICT_KEPT_NOTE: KEPT, CONFLICT_LOST_NOTE: LOST } = await import("../src/lib/concepts/concept-fact-conflicts");
  const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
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
  const account = async (tag: string, minutes: number | null = null, kernCap: number | null = null) => {
    U = (await prisma.user.create({ data: { email: `${tag}@example.test`, appConfig: { create: { conceptsOverride: true, conceptEngine: "team", conceptKernCap: kernCap,
      conceptCalendar: minutes === null ? null : js({ v: 1, weekdayMinutes: [...Array(5).fill(minutes), 45, 0] }) } } } })).id;
  };
  const lecture = (uploadId: string, x: X = {}) => prisma.conceptLecture.create({ data: {
    userId: U, uploadId, ...MOD, title: `VL ${++seq}`, status: "ready", lane: "team", buildState: "ready", createdAt: OLD, ...x } });
  const concept = (lectureId: string, name: string, x: X = {}) => prisma.concept.create({ data: {
    userId: U, lectureId, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition",
    tier: "T1", buildState: "built", ...x } });
  const fact = (c: Unit, subject: string, value: string, x: X = {}, t = `${subject}: ${value}`) => prisma.conceptFact.create({ data: {
    userId: U, conceptId: c.id, lectureId: c.lectureId, moduleCode: "M3", sourceId: "src-1", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
    subject, value, keySlot: "subject", text: t, anchor: t, page: 3, status: "verified", verifiedBy: "pro", ...x } });
  const prop = { type: "property", facet: "properties" }, figure = { status: "figure_pending", verifiedBy: null, anchorKind: "figure", match: "figure" };
  const fset = (c: Unit, name: string, x: X = {}) => prisma.conceptFactSet.create({ data: {
    userId: U, conceptId: c.id, lectureId: c.lectureId, handle: `S${++seq}`, name, tier: "T1", size: 2, status: "complete", ...x } });
  const member = (c: Unit, setId: string, subject: string, value: string, x: X = {}) =>
    fact(c, subject, value, { type: "classification", facet: "subtypes", keySlot: "value", setId, ...x });
  const one = (id: string) => prisma.concept.findUniqueOrThrow({ where: { id } });
  const fresh = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id } });
  const row = (unitKind: string, unitId: string) => mem.findFirst({ where: { unitKind, unitId } });
  const live = async (k: string, id: string) => (await row(k, id))?.muted === false;
  const off = async (k: string, id: string) => (await row(k, id))?.muted === true;
  const of = (k: string) => [(x: Unit) => live(k, x.id), (x: Unit) => off(k, x.id)] as const;
  const [[liveF, offF], [liveC, offC], [liveS, offS]] = [of("fact"), of("core"), of("set")];
  const dates = async (ids: string[]) => js(await mem.findMany({ where: { unitId: { in: ids } }, orderBy: { id: "asc" }, select: { ladderDueDate: true, nextReviewDate: true } }));
  const status = async (...xs: Unit[]) => js(await Promise.all(xs.map(async (x) => (await fresh(x.id)).status)));
  /** Each side's note names its other sides (`concept-fact-conflicts.ts › conflictUpdates`). */
  const link = async (...pairs: [Unit, Unit][]) => {
    for (const x of new Set(pairs.flat())) await prisma.conceptFact.update({ where: { id: x.id }, data: {
      note: pairs.flatMap(([p, q]) => (p === x ? [q] : q === x ? [p] : [])).map((y) => `conflict_of:${y.id}`).join(",") } });
  };
  /** His tap: wrote | same | cap:<n> | the refusal. */
  const tap = async (target: Req["target"], id: string, action: A) => {
    const r = await T.applyTracking(U, { target, id, action }, NOW);
    return r.ok ? (r.capBlocked !== undefined ? `cap:${r.capBlocked}` : r.wrote ? "wrote" : "same") : `${r.status} ${r.error}`;
  };
  const tc = (id: string, a: A) => tap("concept", id, a), tf = (id: string, a: A) => tap("fact", id, a), keep = (x: Unit) => tf(x.id, "conflict_keep");
  /** The tap wrote. */
  const wc = async (id: string, a: A) => (await tc(id, a)) === "wrote", wf = async (id: string, a: A) => (await tf(id, a)) === "wrote";
  const STATE = "409 state";

  console.log("§1 the Kern cap per upload");
  for (const [tag, minutes, stored, cap] of [["c1", null, 1, 1], ["c3", null, 3, 3], ["c6", null, 6, 6], ["cd", 120, null, 3], ["c60", 60, null, 2]] as const) {
    await account(tag, minutes, stored);
    const a = await lecture(tag), l2 = await lecture(tag), other = await lecture(`${tag}-2`);
    for (let i = 1; i < cap; i++) await concept((i % 2 ? l2 : a).id, `Kennwert ${i}`, { kern: true });
    await concept(other.id, "Quantil", { kern: true });
    await concept(a.id, "Zentralwert", { kern: true, mergedIntoId: "merged" });
    const [x, y] = [await concept(a.id, "Varianz"), await concept(l2.id, "Schiefe")];
    const before = js(await one(y.id));
    const r = [await tc(x.id, "plan"), await tc(y.id, "plan")];
    check(`${tag}: ${cap} Kern fit (not other uploads' or merged), then capBlocked`, js(r) === js(["wrote", `cap:${cap}`])
      && js(await one(y.id)) === before && !(await revs.count({ where: { conceptId: y.id } })), r);
    if (tag !== "c3") continue;
    check("a Kern planned again: unwritten, no cap", (await tc(x.id, "plan")) === "same");
    const swap = (await wc(x.id, "unplan")) && (await wc(y.id, "plan")), [xn, yn] = [await one(x.id), await one(y.id)];
    check("a swap: out, in, kernLocked, version + 1, revised", swap && !xn.kern && xn.kernLocked && yn.kern && yn.kernLocked
      && xn.version === 2 && yn.version === 1 && (await revs.count({ where: { userId: U, note: { in: ["kern_plan", "kern_unplan"] } } })) === 3);
  }

  console.log("§2 a team Kern: core row, sole core fact");
  await account("anna");
  const la = await lecture("up-anna");
  const med = await concept(la.id, "Median");
  const f1 = await fact(med, "Median", "Wert in der Mitte der geordneten Stichprobe", { anchorKind: "image", risk: true }), f2 = await fact(med, "Median", "robust gegen Ausreißer", { ...prop, page: 4 });
  await commitCardRevision(U, med.id, "build", "t-med", NOW);
  const factDates = await dates([f1.id, f2.id]), unplanned = !(await row("core", med.id)) && (await liveF(f1)) && (await liveF(f2));
  const p1 = await wc(med.id, "plan"), core = await row("core", med.id);
  check("plan: a new core, the sole fact's row muted", unplanned && p1 && (await one(med.id)).kernLocked
    && core?.muted === false && !!core.ladderDueDate && js(core.ladderDueDate) === js(core.nextReviewDate) && (await offF(f1)) && (await liveF(f2)), core);
  const coreDates = await dates([med.id]);
  check("unplan: core muted, sole fact's row back; plan: same core", (await wc(med.id, "unplan")) && (await offC(med)) && (await liveF(f1))
    && (await one(med.id)).kernLocked && (await wc(med.id, "plan")) && (await mem.count({ where: { unitId: med.id } })) === 1 && (await liveC(med)) && (await offF(f1)));
  check("sole core fact muted: core muted, concept not; unmuted: carried", (await wf(f1.id, "mute")) && (await offC(med)) && (await liveF(f2))
    && (await fresh(f1.id)).muted && (await tc(med.id, "plan")) === "same" && (await wf(f1.id, "unmute")) && (await liveC(med)) && (await offF(f1)));
  await mem.create({ data: { userId: U, conceptId: med.id, lectureId: la.id, ...MOD, unitKind: "procedure", unitId: "proc-median",
    ladderDueDate: day(2), nextReviewDate: day(2) } });
  const mutedFacts = () => prisma.conceptFact.count({ where: { conceptId: med.id, muted: true } });
  check("concept muted: facts, procedure, core", (await wc(med.id, "mute")) && (await mutedFacts()) === 2
    && (await off("procedure", "proc-median")) && (await offC(med)) && (await offF(f2)));
  check("muted: unplan 409, mute same; unmute: all back, sole fact carried", (await tc(med.id, "unplan")) === STATE && (await tc(med.id, "mute")) === "same"
    && (await wc(med.id, "unmute")) && (await liveC(med)) && (await live("procedure", "proc-median")) && (await liveF(f2)) && (await offF(f1)) && (await mutedFacts()) === 0);
  race = { id: f2.id, left: 3, cut: () => b.conceptFact.update({ where: { id: f2.id }, data: { version: { increment: 1 } } }) };
  check("concept mute, its last fact's flag CAS lost thrice: busy; the rest muted, the core rule run; again: done", (await tc(med.id, "mute")) === "409 busy"
    && (await off("procedure", "proc-median")) && (await fresh(f1.id)).muted && !(await fresh(f2.id)).muted && (await offC(med)) && (await wc(med.id, "mute"))
    && (await mutedFacts()) === 2 && (await wc(med.id, "unmute")) && (await liveC(med)));
  check("unmute frees a lone muted fact; mute finishes facts muted one by one", (await wf(f2.id, "mute")) && (await wc(med.id, "unmute"))
    && (await liveF(f2)) && (await wf(f1.id, "mute")) && (await wf(f2.id, "mute")) && (await wc(med.id, "mute")) && (await off("procedure", "proc-median"))
    && (await wc(med.id, "unmute")) && (await liveC(med)));
  check("every row's two dates kept", (await dates([f1.id, f2.id])) === factDates && (await dates([med.id])) === coreDates);
  const md = await fact(med, "Median", "teilt die Stichprobe in zwei Hälften", figure);
  const [ma, mb] = [await fact(med, "Median", "50. Perzentil", { status: "conflicted" }), await fact(med, "Median", "Mitte der Spannweite", { status: "conflicted" })];
  await link([ma, mb]);
  check("the core rule after image_wrong (f1), figure_ok, a mute and conflict_keep: off, live, off, live", (await wf(f1.id, "image_wrong")) && (await offC(med))
    && (await wf(md.id, "figure_ok")) && (await liveC(med)) && (await wf(md.id, "mute")) && (await offC(med)) && (await keep(ma)) === "wrote" && (await liveC(med)));

  console.log("§3 facts and sets");
  await account("sara");
  const ls = await lecture("up-sara");
  const lage = await concept(ls.id, "Lagemaße", { tier: "T2" });
  const s1 = await fset(lage, "Lagemaße", { tier: "T2" }), s2 = await fset(lage, "Streuungsmaße"), dropped = await fset(lage, "Alte Liste", { status: "dropped" });
  const median = await member(lage, s1.id, "Lagemaße", "Median"), modal = await member(lage, s1.id, "Lagemaße", "Modus");
  const range = await member(lage, s2.id, "Streuungsmaße", "Spannweite"), iqr = await member(lage, s2.id, "Streuungsmaße", "Quartilsabstand", { muted: true });
  const solo = await fact(lage, "Lagemaße", "beschreiben die Mitte einer Verteilung", { ...prop, tier: "T2" });
  const commit = (task: string) => commitCardRevision(U, lage.id, task === "t-build" ? "build" : "fix", task, NOW);
  const setsOff = () => prisma.conceptFactSet.count({ where: { conceptId: lage.id, muted: true } }), ts = (id: string, a: A) => tap("set", id, a);
  await commit("t-build");
  check("built: S1 a set row; S2 none, a member row", !!(await row("set", s1.id)) && !(await row("fact", median.id)) && !(await row("set", s2.id)) && !!(await row("fact", range.id)));
  const debt = [(await row("set", s1.id))?.id ?? "", (await row("fact", solo.id))?.id ?? ""];
  await mem.updateMany({ where: { id: { in: debt } }, data: { sweepOnly: true, ladderDueDate: day(-3), nextReviewDate: null, updatedAt: OLD } });
  const times = async () => js(await mem.findMany({ where: { id: { in: debt } }, orderBy: { id: "asc" }, select: { updatedAt: true } }));
  const calm = async () => js((await fetchDayPlan(U, NOW)).view?.demotedRecent) === '{"t1":0,"t2":0}';
  const t0 = await times();
  const sm = await wf(median.id, "mute"), survivor = await row("fact", modal.id);
  check("a member muted: set row muted, survivor a row; no revision", sm && (await offS(s1)) && survivor?.muted === false && survivor.phase === "new"
    && (await fresh(median.id)).muted && (await revs.count({ where: { conceptId: lage.id } })) === 1 && (await one(lage.id)).cardRev === 1);
  check("updatedAt kept, demotedRecent 0; a later commit keeps it", (await times()) === t0 && (await calm()) && !!(await commit("t-later"))
    && (await offS(s1)) && (await liveF(modal)));
  await tf(median.id, "unmute");
  check("unmute re-forms it; updatedAt kept", (await liveS(s1)) && (await offF(modal)) && (await times()) === t0);
  check("S2 re-formed: its set row introduced", (await wf(iqr.id, "unmute")) && (await liveS(s2)) && (await offF(range)));
  check("a direct mute and unmute keep updatedAt", (await wf(solo.id, "mute")) && (await times()) === t0 && (await offF(solo))
    && (await wf(solo.id, "unmute")) && (await times()) === t0 && (await liveF(solo)) && (await calm()));
  await tf(solo.id, "mute");
  race = { id: solo.id, left: 3, cut: () => b.conceptFact.update({ where: { id: solo.id }, data: { version: { increment: 1 } } }) };
  check("unmute, its flag CAS lost thrice: busy, row back first; again: done", (await tf(solo.id, "unmute")) === "409 busy" && (await liveF(solo))
    && (await fresh(solo.id)).muted && (await wf(solo.id, "unmute")) && !(await fresh(solo.id)).muted && (await times()) === t0);
  check("set muted: flag, row; a commit keeps it; again unwritten; a dropped one 409", (await ts(s1.id, "mute")) === "wrote" && (await offS(s1)) && (await setsOff()) === 1
    && (await ts(dropped.id, "mute")) === STATE
    && !(await row("fact", median.id)) && (await offF(modal)) && !!(await commit("t-later-2")) && (await offS(s1)) && (await ts(s1.id, "mute")) === "same");
  check("set unmuted: its row back", (await ts(s1.id, "unmute")) === "wrote" && (await liveS(s1)) && (await offF(modal)));
  await mem.updateMany({ where: { unitId: s1.id }, data: { muted: true } });
  await commit("t-later-3");
  check("counter-case: a row muted alone, undone by a commit", await liveS(s1));
  const t1 = await times();
  check("concept muted: sets too; unmuted: back; updatedAt kept", (await wc(lage.id, "mute")) && (await setsOff()) === 2 && (await offS(s1))
    && (await wc(lage.id, "unmute")) && (await setsOff()) === 0 && (await liveS(s1)) && (await times()) === t1);

  console.log("§4 figures, pictures, conflicts");
  await account("finn");
  const lf = await lecture("up-finn");
  const box = await concept(lf.id, "Boxplot");
  const fig = (value: string, tier: string, c: Unit = box) => fact(c, "Boxplot", value, { ...prop, ...figure, tier });
  const [ft1, ft2, ft3, fw] = [await fig("Box von Q1 bis Q3", "T1"), await fig("Whisker bis 1,5 IQR", "T2"), await fig("Ausreißer als Punkte", "T3"), await fig("Median als Kreuz", "T1")];
  await commitCardRevision(U, box.id, "build", "t-box", NOW);
  const item = async (factId: string) => (await prisma.conceptItem.create({ data: { userId: U, ...MOD, lectureId: lf.id, family: "statement", lane: "breadth",
    text: "Stimmt das?", secret: js({ family: "statement", factId, truth: true }), targets: js({ facts: [factId] }), dedupeKey: `k-${factId}`, status: "live" } })).id;
  const itemOf = (id: string) => prisma.conceptItem.findUniqueOrThrow({ where: { id } });
  const fwItem = await item(fw.id);
  const { isStudy } = await dialPlanningFor(U, NOW).study();
  const intake = js(berlinDateOfDay(intakeDayFor("T1", 0, TUE, (d) => nextStudyDayBy(d, isStudy), CONCEPT_POLICY.memory) as number));
  const last = () => revs.findFirst({ where: { conceptId: box.id }, orderBy: { rev: "desc" } });
  const o1 = await wf(ft1.id, "figure_ok"), r1 = await row("fact", ft1.id), x1 = await fresh(ft1.id);
  check("figure_ok T1: his, revised, a new row on its intake day; again same", o1 && x1.status === "verified" && x1.verifiedBy === "student"
    && (await last())?.note === "figure_ok" && r1?.phase === "new" && js(r1.ladderDueDate) === intake && js(r1.nextReviewDate) === intake
    && (await tf(ft1.id, "figure_ok")) === "same", r1);
  await tf(ft2.id, "figure_ok");
  await tf(ft3.id, "figure_ok");
  const r2 = await row("fact", ft2.id);
  check("T2: sweep-only, no date; T3: no row", !!r2?.sweepOnly && r2.ladderDueDate === null && r2.nextReviewDate === null && !(await row("fact", ft3.id)));
  const rev = (await one(box.id)).cardRev, w1 = await wf(fw.id, "figure_wrong"), xw = await fresh(fw.id), card = await last();
  check("figure_wrong: retired, its item too, no row, off the card", w1 && xw.status === "retired" && xw.verifiedBy === "student"
    && xw.note === T.FIGURE_WRONG_NOTE && xw.revTo === rev && !(await row("fact", fw.id)) && card?.note === "figure_wrong" && !card.card.includes(fw.id)
    && (await itemOf(fwItem)).rejectReason === "figure_wrong");
  await prisma.conceptItem.update({ where: { id: fwItem }, data: { status: "live", rejectReason: null } });
  check("a repeat finishes a cut cleanup, then same", (await wf(fw.id, "figure_wrong")) && (await itemOf(fwItem)).status === "retired"
    && (await tf(fw.id, "figure_wrong")) === "same");
  check("other statuses 409", (await tf(fw.id, "figure_ok")) === STATE && (await tf(ft1.id, "figure_wrong")) === STATE);
  const pic = { ...prop, anchorKind: "image", risk: true };
  const img = await fact(box, "Boxplot", "Box: Quartilsabstand", pic), img2 = await fact(box, "Boxplot", "Linie: Median", pic);
  await commitCardRevision(U, box.id, "fix", "t-img", NOW);
  await mem.updateMany({ where: { unitId: img2.id }, data: { ladderDueDate: day(3), nextReviewDate: day(4) } });
  const imgDates = await dates([img2.id]);
  check("image_ok: by him; again same; a figure fact 400", (await wf(img.id, "image_ok")) && (await fresh(img.id)).verifiedBy === "student"
    && (await tf(img.id, "image_ok")) === "same" && (await tf(ft1.id, "image_ok")) === "400 not_image");
  check("image_wrong: row muted, dates kept", (await wf(img2.id, "image_wrong")) && (await offF(img2)) && (await dates([img2.id])) === imgDates);
  await tf(img2.id, "mute");
  check("…muted, unmuted: its row stays muted", (await wf(img2.id, "unmute")) && (await offF(img2)) && (await dates([img2.id])) === imgDates);

  const sig = await concept(lf.id, "Signifikanz");
  const side = (value: string) => fact(sig, "Signifikanz", value, { status: "conflicted", type: "number", page: ++seq });
  const [pa, pb] = [await side("p < 0,05"), await side("p < 0,01")];
  await link([pa, pb]);
  const k1 = await keep(pa), [pa1, pb1] = [await fresh(pa.id), await fresh(pb.id)];
  check("a pair: one retired (+ lost), one kept (notes), a row", k1 === "wrote" && pb1.status === "retired" && pb1.verifiedBy === "student"
    && pb1.note === `conflict_of:${pa.id},${LOST}` && pb1.revTo === 0 && pa1.status === "verified" && pa1.verifiedBy === "student" && pa1.note === KEPT
    && !!(await row("fact", pa.id)), [pa1.note, pb1.note]);
  check("again same; retired 409; unconflicted 409", (await keep(pa)) === "same" && (await keep(pb)) === STATE && (await keep(ft1)) === STATE);
  const me = U;
  await account("eve");   // another account's conflicted fact that names his, in a unit still being built: never his tap's concern
  const eve = await fact(await concept((await lecture("up-eve")).id, "Signifikanz", { buildState: "pending" }), "Signifikanz", "p < 0,20", { status: "conflicted", note: `conflict_of:${pa.id}` });
  U = me;
  const pc = await side("p < 0,10");
  await prisma.conceptFact.update({ where: { id: pc.id }, data: { note: `conflict_of:${pa.id}` } });
  check("kept, a side left naming it: retired (another account's untouched)", (await keep(pa)) === "wrote" && (await status(pc, eve)) === '["retired","conflicted"]');
  const [xa, xb, xc] = [await side("alpha = 0,05"), await side("alpha = 0,10"), await side("alpha = 0,01")];
  await link([xa, xb], [xb, xc], [xa, xc]);
  await keep(xa);
  check("a triangle", (await status(xa, xb, xc)) === '["verified","retired","retired"]');
  const [ca, cb, cc] = [await side("n > 30"), await side("n > 20"), await side("n > 50")];
  await link([ca, cb], [cb, cc]);
  await keep(ca);
  check("a chain: the far side stays, then kept", (await status(ca, cb, cc)) === '["verified","retired","conflicted"]' && (await keep(cc)) === "wrote"
    && (await status(cb, cc)) === '["retired","verified"]');
  const [ua, ub, uc] = [await side("Power 0,80"), await side("Power 0,90"), await side("Power 0,95")];
  await link([ua, ub], [ub, uc], [ua, uc]);
  const [first, second] = [ub, uc].sort((x, y) => x.id.localeCompare(y.id));
  const firstItem = (failOnce = await item(first.id));
  const cut = await keep(ua).then(() => "", (e: Error) => e.message);
  check("a failure in a cleanup: the side claimed first (its entries kept), the rest as they were", cut === "injected failure"
    && (await status(ua, first, second)) === '["verified","retired","conflicted"]' && !!(await fresh(ua.id)).note?.includes(`conflict_of:${second.id}`));
  check("…the re-tap finishes", (await keep(ua)) === "wrote" && (await itemOf(firstItem)).status === "retired"
    && (await status(ua, first, second)) === '["verified","retired","retired"]');

  console.log("§5 refusals");
  for (const st of ["pending", "unbuilt"]) {
    const c = await concept(lf.id, `KI ${st}`, { buildState: st, kern: true }), s = await fset(c, "Intervalle");
    const [fc, fp, fi] = [await fact(c, "KI", "Bereich", { status: "conflicted" }), await fig("KI-Breite", "T1", c), await fact(c, "KI", "Niveau", { anchorKind: "image" })];
    const res = await Promise.all([...(["plan", "unplan", "mute"] as const).map((a) => tc(c.id, a)), tap("set", s.id, "mute"), tf(fc.id, "mute"), keep(fc),
      tf(fp.id, "figure_ok"), tf(fi.id, "image_ok")]);
    check(`${st}: every tap 409, unwritten`, res.every((r) => r === STATE) && !(await fresh(fc.id)).muted && (await status(fc, fp)) === '["conflicted","figure_pending"]'
      && (await fresh(fi.id)).verifiedBy === "pro", res);
  }
  await account("bob");
  const foreign = await Promise.all(([["concept", med.id, "plan"], ["concept", med.id, "mute"], ["fact", f2.id, "mute"], ["set", s1.id, "unmute"], ["fact", ft2.id, "figure_ok"],
    ["fact", img.id, "image_wrong"], ["fact", cc.id, "conflict_keep"], ["fact", f2.id, "plan"]] as const).map(([t, id, a]) => tap(t, id, a)));
  check("foreign ids (and a refused pair): 404", foreign.every((r) => r === "404 not_found"), foreign);

  console.log("§6 the route");
  const route = fs.readFileSync(new URL("../src/app/api/concepts/tracking/route.ts", import.meta.url), "utf8");
  const at = (s: string) => route.indexOf(s), has = (...xs: string[]) => xs.every((x) => at(x) >= 0);
  const inOrder = (...xs: string[]) => xs.every((x, i) => at(x) > (i ? at(xs[i - 1]) : 0));
  check("gate 401 → 403 → 409 engine, then the body", inOrder("status: 401", "status: 403", '"engine" }, { status: 409', "await gate()", "trackingRequestOf(await req.json()"));
  check("the pairs, checked; ids of 1–64 characters", /concept: \["plan", "unplan", "mute", "unmute"\],\s+fact: \["mute", "unmute", "figure_ok", "figure_wrong", "image_ok", "image_wrong", "conflict_keep"\],\s+set: \["mute", "unmute"\]/.test(route)
    && has("ID_MAX = 64;", "b.id.length < 1 || b.id.length > ID_MAX", "= PAIRS[b.target].find((a) => a === b.action);\n  return action ? { target: b.target, id: b.id, action } : null;"));
  check("refusals; kick after a write; no-store; fixed 500; POST only", /if \(res\.wrote\) \{[\s\S]*after\(async[\s\S]*startDrainIfIdle\(g\.userId, "tap"/.test(route)
    && has("{ error: res.error }, { status: res.status }", '{ "Cache-Control": "private, no-store" }', "json(body, { headers: NO_STORE })", '"Failed to change the tracking" }, { status: 500 }')
    && !/err\.message|export async function (?!POST\b)/.test(route));
  const GATE = ['if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });',
    'if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });'];
  check("[TQ13-01] the gate's conditions, the refusal and the reply's mapping, literally", has(...GATE, "if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });",
    "const body: TrackingResponse = res.capBlocked === undefined ? { ok: true } : { ok: true, capBlocked: res.capBlocked };"));
  check("…the P12 routes' gate too: profiles, budget, mock", [new URL("../src/app/api/concepts/profiles/route.ts", import.meta.url),   // literal: --affected sees them
    new URL("../src/app/api/concepts/budget/route.ts", import.meta.url), new URL("../src/app/api/concepts/mock/route.ts", import.meta.url)].every((u) => {
    const t = fs.readFileSync(u, "utf8");
    return GATE.every((g) => t.includes(g)) && t.indexOf(GATE[0]) < t.indexOf(GATE[1]);
  }));
}

main().catch((err) => { console.error(err); process.exit(1); });
