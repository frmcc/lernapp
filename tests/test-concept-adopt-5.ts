// @suite conceptadopt
/**
 * Konzept-Lernen P11 review fixes on his adopted ladder rows (`npm run test:conceptadopt`): a throwaway SQLite via
 * `prisma db push`, no dotenv, no Turso, no model call; every instant passed in; statistics only (root rule 12). Real
 * adoption (`concept-adopt.ts › adoptLegacyConcepts`), real heals and the planner's input (`concept-plan-queries.ts ›
 * buildPlanInput`). Pins, each with its counter-case: §1 a heal-retired twin comes back once its question is owed again,
 * never before, never once his answer spent it (RQ-02/SPEC-05/DS-3, r2 RT-01); §2 an adopted core keeps a KIND with depth
 * forms through Nachbauen's join and a later adoption — never Procedure, whatever revision built it (COR-01/DS-2, r2
 * DS-01); §3 `PlanKern.legacy` = no teachable, unmuted fact (COR-02, r2 RT-01/RT-03): its due-day deep item; `coreless` =
 * nothing its core item can ask (r2 COR-02): that item for every quick core recall; else the team path (from
 * tests/test-concept-adopt-2.ts §6); §4 the member-row retirement waits while a task of his reduces (RQ-03).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik II";
const WORKED = "t = (x̄ − μ) / (s / √n) = 2,5";

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-adopt-5-test-"));
  try {
    const dbUrl = `file:${path.join(dir, "adopt5.db")}`;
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
  console.log("\nconceptadopt (tests/test-concept-adopt-5.ts): all checks passed");
}

async function run() {
  const { prisma: db } = await import("../src/lib/db");
  const ad = await import("../src/lib/concepts/concept-adopt");
  const { commitBackfillUnits, enterBuild } = await import("../src/lib/concepts/concept-backfill-store");
  const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
  const { deleteLecture } = await import("../src/lib/concepts/concept-store");
  const { buildPlanInput } = await import("../src/lib/concepts/concept-plan-queries");
  const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  type Build = Awaited<ReturnType<typeof buildPlanInput>>;
  type Join = Parameters<typeof commitBackfillUnits>[0]["join"];

  const TUE = dayOfIso("2026-11-10"), WED = TUE + 1, THU = TUE + 2;
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * 3_600_000);
  const date = (day: number) => berlinDateOfDay(day);
  let seq = 0;
  /** An account under engine team (granted), Mon–Fri 60 minutes, Saturday 45, with one ladder lecture of upload `up-<tag>`. */
  const world = async (tag: string) => {
    const userId = (await db.user.create({ data: { email: `${tag}@example.test` } })).id;
    await db.appConfig.create({ data: { userId, conceptsOverride: true, conceptEngine: "team", conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
    const lecture = await db.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, semester: 3, subjectMain: SUBJ, title: "Inferenzstatistik", status: "ready", createdAt: at(TUE - 40) } });
    /** A tracked ladder concept, both dates on `due`, graded three weeks before Tuesday (adopted by the heal, never seeded). */
    const concept = (name: string, due: number, x: Record<string, unknown> = {}) => db.concept.create({ data: {
      userId, lectureId: lecture.id, semester: 3, subjectMain: SUBJ, handle: `K${++seq}`, name, rank: "A", kind: "Theory", tracked: true, trackedReason: "rank", level: 2,
      lastGradedAt: at(TUE - 21, 18), ladderDueDate: date(due), nextReviewDate: date(due), card: js({ v: 1, definition: `${name}: ein Begriff der Inferenzstatistik.`, evidence: ["Folie 3"],
        workedExample: "", plans: ["-", "-", "-", "-", "-"] }), ...x } });
    const question = (c: { id: string }, x: Record<string, unknown> = {}) => db.conceptQuestion.create({ data: {
      userId, conceptId: c.id, lectureId: lecture.id, cycle: 1, level: 2, operation: "comparison", text: `Grenze den Begriff ${++seq} vom Median ab.`,
      expected: js(["die Streuung der Werte", "der Bezug zum Mittelwert"]), ...x } });
    const build = (day: number) => buildPlanInput(userId, at(day));
    return { userId, lecture, concept, question, build };
  };
  const slotsOf = (b: Build, unitId: string) => [...b.slots.values()].filter((s) => s.item.unitId === unitId);
  const slotOf = (b: Build, unitId: string) => slotsOf(b, unitId)[0];
  const twinOf = (questionId: string) => db.conceptItem.findFirst({ where: { legacyQuestionId: questionId } });
  /** A fact of `c` (verified, exact, a claim unless `x` says otherwise). */
  const verifiedFact = (userId: string, c: { id: string; lectureId: string; name: string }, x: Record<string, unknown> = {}) => db.conceptFact.create({ data: {
    userId, conceptId: c.id, lectureId: c.lectureId, handle: `F${++seq}`, type: "definition", facet: "claim", tier: "T1", subject: c.name, relation: "ist",
    value: "ein Zusammenhang zweier Variablen", text: `${c.name} ist ein Zusammenhang zweier Variablen.`, anchor: `${c.name} ist ein Zusammenhang`, page: 3, status: "verified", match: "exact", ...x } });

  console.log("§1 a heal-retired twin comes back when its question is owed again");
  const A = await world("ada");
  const varianz = await A.concept("Varianz", WED);
  const q = await A.question(varianz);
  await ad.adoptLegacyConcepts(A.userId, at(TUE));
  const healed = await ad.ensureLegacyTwins(A.userId, at(TUE));
  const twin = await twinOf(q.id);
  const served = () => A.build(WED).then((b) => slotOf(b, varianz.id));
  const s0 = await served();
  check("the heal twins the open question; its due day serves the twin, promoting", healed.created === 1 && twin?.status === "live"
    && s0?.itemId === twin.id && !s0.item.nonPromoting, s0?.item);
  await db.concept.update({ where: { id: varianz.id }, data: { tracked: false } });
  const off = await ad.ensureLegacyTwins(A.userId, at(TUE));
  check("untracked: the heal retires it without a reason, the due day serves no twin", off.retired === 1 && off.revived === 0
    && (await twinOf(q.id))?.status === "retired" && (await twinOf(q.id))?.rejectReason === null && !slotsOf(await A.build(WED), varianz.id).some((s) => s.itemId === twin?.id), off);
  const ZERO = js({ created: 0, retired: 0, revived: 0, migrated: 0, skipped: 0 });
  const offAgain = await ad.ensureLegacyTwins(A.userId, at(TUE));
  check("…a further heal while it is still untracked revives nothing (its question is owed no twin)", js(offAgain) === ZERO && (await twinOf(q.id))?.status === "retired", offAgain);
  await db.concept.update({ where: { id: varianz.id }, data: { tracked: true } });
  const asleep = (await twinOf(q.id))?.version ?? -1;
  const back = await ad.ensureLegacyTwins(A.userId, at(TUE)), s1 = await served();
  check("tracked again: the next heal revives it (live, same row, its version bumped, no new twin) and the due day serves it, promoting",
    back.revived === 1 && back.created === 0 && back.retired === 0 && (await twinOf(q.id))?.status === "live" && (await twinOf(q.id))?.version === asleep + 1
      && (await db.conceptItem.count({ where: { userId: A.userId } })) === 1
      && s1?.itemId === twin?.id && !s1.item.nonPromoting && (await db.conceptQuestion.findUniqueOrThrow({ where: { id: q.id } })).status === "open", { back, s1: s1?.itemId });
  await db.concept.update({ where: { id: varianz.id }, data: { trackedReason: "muted" } });
  const mutedHeal = await ad.ensureLegacyTwins(A.userId, at(TUE)), mutedAgain = await ad.ensureLegacyTwins(A.userId, at(TUE));
  check("…muted: retired; a further heal while muted revives nothing", mutedHeal.retired === 1 && js(mutedAgain) === ZERO && (await twinOf(q.id))?.status === "retired", mutedAgain);
  await db.concept.update({ where: { id: varianz.id }, data: { trackedReason: "rank" } });
  const unmuted = await ad.ensureLegacyTwins(A.userId, at(TUE));
  check("…unmuted → revived; a further heal changes nothing", unmuted.revived === 1
    && (await twinOf(q.id))?.status === "live" && js(await ad.ensureLegacyTwins(A.userId, at(TUE))) === ZERO);
  // counter-cases: a twin retired with a reason (a report), or one his answer spent (left ungraded, or pending: being graded), never comes back
  const sd = await A.concept("Standardabweichung", WED), mw = await A.concept("Mittelwert", WED), sw = await A.concept("Spannweite", WED);
  const [qs, qm, qw] = [await A.question(sd), await A.question(mw), await A.question(sw)];
  await ad.adoptLegacyConcepts(A.userId, at(TUE));
  await ad.ensureLegacyTwins(A.userId, at(TUE));
  const [ts, tm, tw] = [await twinOf(qs.id), await twinOf(qm.id), await twinOf(qw.id)];
  await db.conceptItem.update({ where: { id: ts?.id ?? "-" }, data: { status: "retired", rejectReason: "report: fact wrong" } });
  await db.concept.updateMany({ where: { id: { in: [mw.id, sw.id] } }, data: { tracked: false } });
  await ad.ensureLegacyTwins(A.userId, at(TUE));
  await db.conceptAttempt.create({ data: { userId: A.userId, itemId: tm?.id ?? "-", clientAttemptId: "spent-1", studyDay: TUE, status: "ungraded" } });
  await db.conceptAttempt.create({ data: { userId: A.userId, itemId: tw?.id ?? "-", clientAttemptId: "spent-2", studyDay: TUE, status: "pending" } });
  await db.concept.updateMany({ where: { id: { in: [mw.id, sw.id] } }, data: { tracked: true } });
  const kept = await ad.ensureLegacyTwins(A.userId, at(TUE));
  check("…a twin retired with a reason, and heal-retired twins with an ungraded or a pending answer, stay retired (no new twin either)",
    kept.revived === 0 && kept.created === 0 && (await twinOf(qs.id))?.status === "retired" && (await twinOf(qm.id))?.status === "retired"
      && (await twinOf(qw.id))?.status === "retired" && (await db.conceptItem.count({ where: { userId: A.userId } })) === 4, kept);

  console.log("§2 an adopted core keeps a KIND with depth forms");
  check("adoptedDialKind: Procedure → Method, every other KIND kept", ad.adoptedDialKind("Procedure") === "Method"
    && (["Method", "Theory", "Definition", "Study", "Construct", "Clinical", "Structure"] as const).every((k) => ad.adoptedDialKind(k) === k));
  const B = await world("ben");
  const tTest = await B.concept("t-Test", TUE, { kind: "Method", card: js({ v: 1, definition: "Der t-Test prüft Mittelwerte.", evidence: ["Folie 4"], workedExample: WORKED, plans: [] }) });
  const median = await B.concept("Median", TUE, { rank: "B", tracked: false, trackedReason: null, kind: "Definition" });
  await ad.adoptLegacyConcepts(B.userId, at(TUE - 1));
  const before = slotOf(await B.build(TUE), tTest.id);
  check("adopted as Method (worked example): on its due day a legacy deep slot", (await db.concept.findUniqueOrThrow({ where: { id: tTest.id } })).cardKind === "Method"
    && before?.item.kind === "deep" && before.item.nonPromoting, before?.item);
  await db.conceptRun.create({ data: { id: "run-ben", userId: B.userId, kind: "import", status: "running", priorityClass: 5, callCap: 40, periodKey: `import:${B.lecture.id}`,
    subjectMain: SUBJ, input: js({ uploadId: "up-ben", lectureId: B.lecture.id, lectureIds: [B.lecture.id], semester: 3, moduleCode: "M5" }) } });
  const unit = (handle: string, name: string, kind: string, existing: string) => ({ handle, topicRef: "T1", name, kind, family: "construct", kern: false, tricky: false, tier: "T1",
    precision: false, setLike: false, rank: "B", tracked: false, cycleSize: 1, depthFull: false, emphasis: 0, sourceId: "src-ben", pageFrom: 2, pageTo: 3, pagesUnverified: false,
    anchor: name, dependsOn: [], confusableWith: [], sameAsId: null, existing });
  const join = { ok: true, failure: null, language: "Deutsch", discipline: "statistics", subfield: "", moduleFit: "ja", notation: "",
    topics: [{ ref: "T1", title: "Tests", summary: "", argument: [], examHints: [], handles: ["U1", "U2"] }],
    units: [unit("U1", "t-Test", "Procedure", tTest.handle), unit("U2", "Median", "Procedure", median.handle)], edges: [], figures: [], skips: [], uncovered: [], kernBench: [], warnings: [] };
  const mapped = await commitBackfillUnits({ userId: B.userId, runId: "run-ben", uploadId: "up-ben", join: join as unknown as Join });
  const [tAfter, mAfter] = [await db.concept.findUniqueOrThrow({ where: { id: tTest.id } }), await db.concept.findUniqueOrThrow({ where: { id: median.id } })];
  const after = slotOf(await B.build(TUE), tTest.id);
  check("a join that says „Verfahren“: the adopted concept stays Method (pending, the run's), its due day keeps the deep slot",
    mapped.mapped === 2 && tAfter.cardKind === "Method" && tAfter.buildState === "pending" && tAfter.runId === "run-ben" && tAfter.cardRev === 0
      && after?.item.kind === "deep" && after.item.form === before?.item.form, [tAfter.cardKind, after?.item]);
  check("…an unadopted concept takes the Reader's KIND (Procedure)", mAfter.cardKind === "Procedure" && mAfter.dialsAdoptedAt === null && mAfter.buildState === "pending");
  // he tracks Median before its card is built: the adoption makes its stored Procedure a Method (cardRev 0)
  await db.concept.update({ where: { id: median.id }, data: { tracked: true, trackedReason: "user", rank: "A" } });
  const lateAdopt = await ad.adoptLegacyConcepts(B.userId, at(TUE - 1));
  const mAdopted = await db.concept.findUniqueOrThrow({ where: { id: median.id } }), sMedian = slotOf(await B.build(TUE), median.id);
  check("adopted after the join, never built: Method (written), a depth target, its due day a deep slot", lateAdopt.adopted === 1 && mAdopted.cardKind === "Method"
    && mAdopted.kern && mAdopted.depth > 0 && sMedian?.item.kind === "deep", [mAdopted.cardKind, sMedian?.item]);
  const built = await B.concept("Bootstrapping", TUE, { kind: "Method", cardKind: "Procedure", cardRev: 1 });
  await ad.adoptLegacyConcepts(B.userId, at(TUE - 1));
  check("…a concept a card revision already built as Procedure becomes Method too (never Procedure, whatever revision: r2 DS-01)",
    (await db.concept.findUniqueOrThrow({ where: { id: built.id } })).cardKind === "Method");
  // r2 DS-01, path A: a join maps an untracked A repeat as „Verfahren“, its rebuild comes out empty, then the original's lecture
  // is deleted under engine team — `concept-store.ts › retrackRepeats` tracks the repeat (both dates on Berlin tomorrow)
  const older = await db.conceptLecture.create({ data: { userId: B.userId, uploadId: "up-ben-0", semester: 3, subjectMain: SUBJ, title: "Grundlagen", status: "ready", createdAt: at(TUE - 60) } });
  const original = await db.concept.create({ data: { userId: B.userId, lectureId: older.id, semester: 3, subjectMain: SUBJ, handle: "K1", name: "Permutationstest", rank: "A", kind: "Method",
    tracked: true, trackedReason: "rank", level: 3, card: js({ v: 1, definition: "Ein Test durch Umordnen.", evidence: [], workedExample: "", plans: [] }) } });
  const repeat = await B.concept("Permutationstest", TUE + 9, { rank: "B", rankBeforeSameAs: "A", sameAsId: original.id, tracked: false, trackedReason: null });
  await commitBackfillUnits({ userId: B.userId, runId: "run-ben", uploadId: "up-ben", join: { ...join, units: [unit("U3", "Permutationstest", "Procedure", repeat.handle)] } as unknown as Join });
  const emptyRev = await commitCardRevision(B.userId, repeat.id, "backfill", "task-perm", at(TUE - 1));
  const gone = await deleteLecture(B.userId, older.id, at(TUE - 1));
  await ad.adoptLegacyConcepts(B.userId, at(TUE - 1));
  const rAfter = await db.concept.findUniqueOrThrow({ where: { id: repeat.id } }), sRep = slotOf(await B.build(TUE), repeat.id);
  check("…a repeat the join built empty as Procedure, re-tracked by the original's delete: adopted as Method, a depth target, a deep slot on Berlin tomorrow",
    (await db.concept.findUniqueOrThrow({ where: { id: repeat.id } })).buildState === "empty" && emptyRev?.rev === 1 && gone?.retracked === 1 && rAfter.tracked
      && rAfter.cardKind === "Method" && rAfter.kern && rAfter.depth > 0 && sRep?.item.kind === "deep" && sRep.item.nonPromoting, [rAfter.cardKind, gone?.retracked, sRep?.item]);
  const fresh = await B.concept("Konfidenzintervall", TUE, { rank: "B", tracked: false, trackedReason: null });
  const entered = await enterBuild(B.userId, fresh.id, "run-ben", { kind: "Procedure", tier: "T2", pageFrom: 5, pageTo: 5 });
  const again = await enterBuild(B.userId, tAfter.id, "run-ben", { kind: "Procedure", tier: "T1", pageFrom: 2, pageTo: 3 });
  check("enterBuild: an unadopted concept takes the KIND as given, an adopted one its dial KIND; a team concept never enters", entered && again
    && (await db.concept.findUniqueOrThrow({ where: { id: fresh.id } })).cardKind === "Procedure" && (await db.concept.findUniqueOrThrow({ where: { id: tTest.id } })).cardKind === "Method"
    && !(await enterBuild(B.userId, (await B.concept("Teststärke", TUE, { lane: "team", tracked: false })).id, "run-ben", { kind: "Theory", tier: "T1", pageFrom: 1, pageTo: 1 })));

  console.log("§3 PlanKern.legacy: no teachable, unmuted fact; PlanKern.coreless: nothing its core item can ask");
  const C = await world("cleo");
  const top = await C.concept("Freiheitsgrade", TUE, { level: 5, maintenance: 1, kind: "Definition" });
  await ad.adoptLegacyConcepts(C.userId, at(TUE - 1));
  const kernOf = async (id: string, day = TUE) => (await loadPlanData(C.userId, at(day), day)).kern.get(id);
  const legacyOf = async (id: string) => (await kernOf(id))?.legacy === true;
  const sTop = slotOf(await C.build(TUE), top.id);
  check("an adopted Stufe-5 core, never rebuilt: legacy, its due day a deep item", (await legacyOf(top.id)) && sTop?.item.kind === "deep" && sTop.need?.kind === "deep", sTop?.item);
  const empty = await commitCardRevision(C.userId, top.id, "backfill", "task-empty", at(TUE - 1));
  const sEmpty = slotOf(await C.build(TUE), top.id);
  check("rebuilt empty (rev 1, no fact): still legacy — the same deep item, never a quick core recall nobody can write",
    empty?.rev === 1 && empty.buildState === "empty" && (await legacyOf(top.id)) && sEmpty?.item.kind === "deep" && js(sEmpty.need) === js(sTop?.need), sEmpty?.item);
  await verifiedFact(C.userId, top);   // a claim: no core facet of a Definition
  const sClaim = slotOf(await C.build(TUE), top.id), kClaim = await kernOf(top.id);
  check("…with a teachable fact its core item cannot ask (a Definition's claim): coreless, not legacy — its due day the same non-promoting deep item, no quick core recall",
    !kClaim?.legacy && kClaim?.coreless === true && sClaim?.item.kind === "deep" && sClaim.item.nonPromoting && js(sClaim.need) === js(sTop?.need)
      && slotsOf(await C.build(TUE), top.id).length === 1, [kClaim?.coreless, sClaim?.item]);
  await verifiedFact(C.userId, top, { facet: "definition" });
  const sTaught = slotOf(await C.build(TUE), top.id), kTaught = await kernOf(top.id);
  check("…with a fact its core item can ask (a definition): the team path, its core recall (a quick need)", !kTaught?.legacy && !kTaught?.coreless
    && sTaught?.item.kind === "core_recall" && sTaught.need?.kind === "quick", sTaught?.item);
  const regression = await C.concept("Regression", THU), korrelation = await C.concept("Korrelation", THU);
  await ad.adoptLegacyConcepts(C.userId, at(TUE - 1));
  await verifiedFact(C.userId, regression);
  const rb = await C.build(TUE), sRb = slotOf(rb, regression.id);
  check("not due: a rebuilt adopted core (a teachable fact) takes the team path (deepDue's cadence, promoting); a legacy one waits",
    sRb?.item.kind === "deep" && sRb.item.depth === 2 && !sRb.item.nonPromoting && slotsOf(rb, korrelation.id).length === 0, sRb?.item);
  const qr = await C.question(regression, { operation: "application" });
  await ad.ensureLegacyTwins(C.userId, at(TUE));
  const rTwin = await twinOf(qr.id), sRt = slotOf(await C.build(THU), regression.id);
  check("…due with an open twin it gets the twin (vignette, depth 2)", sRt?.itemId === rTwin?.id && sRt?.item.form === "vignette" && sRt.item.kind === "deep");
  check("…not due, the team path asks the dial's form, not the twin's", slotOf(await C.build(TUE), regression.id)?.item.form === "contrast");
  // r2 RT-01/RT-03: a rebuild whose only fact teaches nothing — unverified, fuzzy-anchored, dropped, or verified but muted — stays legacy
  const untaught = [await C.concept("Stichprobe", THU, { kind: "Definition" }), await C.concept("Grundgesamtheit", THU, { kind: "Definition" }),
    await C.concept("Spannweite", THU, { kind: "Definition" }), await C.concept("Kovarianz", THU, { kind: "Definition" })];
  await ad.adoptLegacyConcepts(C.userId, at(TUE - 1));
  const states = [{ status: "unverified" }, { status: "anchored", match: "fuzzy" }, { status: "dropped" }, { muted: true }];
  for (const [i, c] of untaught.entries()) {
    await verifiedFact(C.userId, c, { facet: "definition", ...states[i] });
    await commitCardRevision(C.userId, c.id, "backfill", `task-${c.name}`, at(TUE - 1));
  }
  const [kThu, bThu, bWed] = [(await loadPlanData(C.userId, at(THU), THU)).kern, await C.build(THU), await C.build(WED)];
  const plain = untaught.map((c) => ({ legacy: kThu.get(c.id)?.legacy === true, thu: slotsOf(bThu, c.id).map((x) => `${x.item.kind}:${x.item.nonPromoting}:${x.need?.kind}`).join(), wed: slotsOf(bWed, c.id).length }));
  check("…a rebuild whose only fact is unverified, fuzzy-anchored, dropped or muted: legacy — its due day one non-promoting deep item, another day nothing",
    plain.every((x) => x.legacy && x.thu === "deep:true:deep" && x.wed === 0), plain);
  // r2 COR-02: the outline check reads the core facts' pages — a definition read backwards off an overview line is no core to ask
  const med = await C.concept("Median", THU, { kind: "Definition" });
  await ad.adoptLegacyConcepts(C.userId, at(TUE - 1));
  const src = await db.conceptSource.create({ data: { userId: C.userId, uploadId: "up-cleo", ordinal: 1, name: "vl6.pdf", mimeType: "application/pdf", format: "pdf",
    pageCount: 2, semester: 3, subjectMain: SUBJ, sha256: "cleo", archiveUrl: "gs://archiv/vl6.pdf", stats: "{}" } });
  await db.conceptSourcePage.create({ data: { userId: C.userId, sourceId: src.id, page: 2, title: "Überblick", text: "Überblick\nLagemaße: Median, Modus\nStreuungsmaße: Varianz, Spannweite", words: 8 } });
  await verifiedFact(C.userId, med, { facet: "definition", subject: "Median", relation: "ist eines der", value: "Lagemaße", anchor: "Lagemaße: Median, Modus", sourceId: src.id, page: 2,
    text: "Der Median ist eines der Lagemaße." });
  const kMed = (await loadPlanData(C.userId, at(THU), THU)).kern.get(med.id), sMed = slotsOf(await C.build(THU), med.id);
  check("…a definition read backwards off its page's overview line („Lagemaße: Median, Modus“): coreless — its due day a deep item (the dial's), never a quick core recall",
    !kMed?.legacy && kMed?.coreless === true && sMed.length === 1 && sMed.every((x) => x.item.kind === "deep" && x.need?.kind !== "quick"), [kMed?.coreless, sMed.map((x) => x.item.kind)]);
  // r2 COR-02: a window's cold recall (a deep item yesterday) and a reopened core (answered today, its criterion open)
  const [win, re] = [await C.concept("Konfidenzniveau", TUE, { kind: "Definition" }), await C.concept("Signifikanzniveau", TUE, { kind: "Definition" })];
  await ad.adoptLegacyConcepts(C.userId, at(TUE - 1));
  for (const c of [win, re]) await verifiedFact(C.userId, c);   // a claim: coreless
  await db.conceptMemory.updateMany({ where: { userId: C.userId, unitKind: "core", unitId: win.id }, data: { windowDay: date(TUE) } });
  await db.concept.update({ where: { id: win.id }, data: { depthLastDeepAt: date(TUE - 1) } });
  const asked = await db.conceptItem.create({ data: { userId: C.userId, semester: 3, subjectMain: SUBJ, lectureId: C.lecture.id, conceptId: re.id, family: "deep", lane: "depth", depth: 2,
    form: "contrast", text: "Grenze das Signifikanzniveau vom p-Wert ab.", secret: js({ family: "deep", elements: [], ruleOut: null }), status: "live", dedupeKey: `d:${re.id}:2:r2`,
    targets: js({ facts: [], sets: [], cores: [re.id], procedures: [], edges: [], primary: { kind: "core", id: re.id } }) } });
  await db.conceptAttempt.create({ data: { userId: C.userId, itemId: asked.id, clientAttemptId: "re-1", studyDay: TUE, status: "graded", recall: 0, verdict: "wrong" } });
  const bTue = await C.build(TUE), [sWin, sRe] = [slotsOf(bTue, win.id), slotsOf(bTue, re.id)];
  check("…a coreless core's window (a cold recall) and a reopened one: the due-day deep item, no quick core recall",
    [sWin, sRe].every((x) => x.length === 1 && x[0].item.kind === "deep" && x[0].item.nonPromoting && x[0].need?.kind !== "quick"), [sWin, sRe].map((x) => x.map((y) => `${y.item.kind}:${y.item.form}`)));

  console.log("§4 the member-row retirement waits while a task of his reduces");
  const F = await world("fay");
  const lf = await db.conceptLecture.create({ data: { userId: F.userId, uploadId: "up-fay-team", semester: 3, subjectMain: SUBJ, title: "Lagemaße", status: "ready", lane: "team" } });
  const u = await db.concept.create({ data: { userId: F.userId, lectureId: lf.id, semester: 3, subjectMain: SUBJ, handle: "K1", name: "Lagemaße", rank: "B", kind: "Definition",
    card: "{}", lane: "team", cardKind: "Definition" } });
  const dropped = await db.conceptFactSet.create({ data: { userId: F.userId, conceptId: u.id, lectureId: lf.id, handle: "S1", name: "Lagemaße", tier: "T2", size: 3, status: "dropped" } });
  await db.conceptMemory.create({ data: { userId: F.userId, conceptId: u.id, lectureId: lf.id, semester: 3, subjectMain: SUBJ, unitKind: "set", unitId: dropped.id, tier: "T2",
    phase: "review", stability: 3, reps: 2, lastReviewAt: at(TUE - 5), ladderDueDate: date(TUE), nextReviewDate: date(TUE) } });
  const task = await db.conceptTask.create({ data: { userId: F.userId, key: "build:0", role: "builder", priorityClass: 1, status: "reducing",
    run: { create: { userId: F.userId, kind: "upload", priorityClass: 1, callCap: 10 } } } });
  check("a task of his reducing (a card commit mid-write): null, nothing muted", (await ad.transitionMemberRows(F.userId)) === null
    && (await db.conceptMemory.count({ where: { userId: F.userId, muted: true } })) === 0);
  await db.conceptTask.update({ where: { id: task.id }, data: { status: "done" } });
  const once = await ad.transitionMemberRows(F.userId);
  check("…once it ended: the dropped set's row muted", once?.sets === 1 && (await db.conceptMemory.count({ where: { userId: F.userId, muted: true } })) === 1, once);
}

main().catch((err) => { console.error(err); process.exit(1); });
