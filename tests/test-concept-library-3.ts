// @suite conceptlibrary
/**
 * Konzept-Lernen P13: the lecture detail (`src/lib/concepts/concept-lecture-detail.ts`), its GET, the day taps
 * (`src/lib/concepts/concept-library-taps.ts`) and the day view on a throwaway SQLite; no model call, statistics only.
 * Pins with counter-cases: §1 memory dots, due veil · §2 coverage, conflict groups · §3 cards · §4 facts, lists, figures,
 * coverage, studied, conflicts · §5 ladder, tenancy, frozen dial · §6 day taps · §7 day view · §8 route text
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ConceptMemory, Prisma } from "@prisma/client";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik II", LAD = "Statistik I";
/** 47e765c's DELETE + helper. */
// [2026-11-29] re-pinned: the DELETE's doc comment no longer cites v1's module route (removed with v1); two comment
// lines are the whole diff against 33de70cb56182a0e…, the code is unchanged.
const DELETE_SHA256 = "1b9be494e43e78f51ab6304aada91907e22b894fb04d795ac24b4546211a6cf1";

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-library-3-test-"));
  const dbUrl = `file:${path.join(dir, "library.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    try { await run(prisma); } finally { await prisma.$disconnect(); }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} conceptlibrary check(s) failed.`); process.exit(1); }
  console.log("\nAll conceptlibrary checks passed (tests/test-concept-library-3.ts).");
}

async function run(prisma: Awaited<typeof import("../src/lib/db")>["prisma"]) {
  const D = await import("../src/lib/concepts/concept-lecture-detail");
  const T = await import("../src/lib/concepts/concept-library-taps");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { computeAndStoreCoverage } = await import("../src/lib/concepts/concept-upload-store");
  const { saveSources } = await import("../src/lib/concepts/concept-knowledge-store");
  const { renderTypedCard, serializeTypedCard, toRenderedFact } = await import("../src/lib/concepts/concept-typed-card");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay: date } = await import("../src/lib/concepts/concept-days");
  const { conflictGroups } = await import("../src/lib/concepts/concept-fact-conflicts");
  const { studiedViews } = await import("../src/lib/concepts/concept-team-studied");
  const { dialPlanningFor } = await import("../src/lib/concepts/concept-memory-events");
  const { depthTargetFor, passesNeeded } = await import("../src/lib/concepts/concept-item-contract");
  const { CONCEPT_POLICY: P } = await import("../src/lib/concepts/concept-policy");
  (P.connections as { on: boolean }).on = true;
  type TypedCard = import("../src/lib/concepts/concept-facts").TypedCard;
  const TODAY = dayOfIso("2026-11-11"), E = dayOfIso("2027-02-10");   // a Wednesday of WS 2026/27; his Statistik II exam
  const at = (day: number, hour = 10) => new Date(date(day).getTime() + hour * 3_600_000);
  const NOW = at(TODAY);

  console.log("§1 memory dots, due veil");
  const base = { unitKind: "fact", tier: "T2", phase: "review", stability: 60, lapses: 0, sweepOnly: false, muted: false, lastReviewAt: at(TODAY - 3), lastCorrect: true,
    ladderDueDate: date(TODAY + 3), nextReviewDate: date(TODAY + 3) } as ConceptMemory;
  const sv = (o: Partial<ConceptMemory> | null) => {
    const v = D.memoryStateView(o ? { ...base, ...o } : null, TODAY);
    return [v.state, v.nextDue?.slice(5) ?? "-", v.recallNow ?? "-", v.lastReviewed?.slice(5) ?? "-", v.lapses].join(" ");
  };
  // 19 study days (03:30 is the day before's) at stability 10: recall 0.82, T3's target 0.80, T2's and a core's 0.85
  const mid = { stability: 10, lastReviewAt: at(TODAY - 18, 3.5) };
  const table: [Partial<ConceptMemory> | null, string][] = [[null, "dormant - - - 0"], [{}, "secure 11-14 0.99 11-08 0"], [{ phase: "new" }, "new 11-14 - 11-08 0"],
    [{ phase: "learning", lastCorrect: false }, "learning 11-14 - 11-08 0"], [{ phase: "relearn", lapses: 2 }, "lapsed 11-14 0.99 11-08 2"], [{ lastCorrect: false }, "lapsed 11-14 0.99 11-08 0"],
    [{ stability: 2, lastReviewAt: at(TODAY - 10) }, "learning 11-14 0.59 11-01 0"], [{ muted: true }, "dormant - 0.99 11-08 0"], [{ sweepOnly: true }, "dormant 11-14 0.99 11-08 0"],
    [{ ...mid, tier: "T3" }, "secure 11-14 0.82 10-23 0"], [{ ...mid, tier: "T2" }, "learning 11-14 0.82 10-23 0"], [{ ...mid, unitKind: "core", tier: "T1" }, "learning 11-14 0.82 10-23 0"],
    [{ nextReviewDate: null }, "secure - 0.99 11-08 0"]];
  check("memory dots: state, next day, recall, last study day", table.every(([o, s]) => sv(o) === s), table.map(([o]) => sv(o)));
  const due = (o: Partial<ConceptMemory> | null) => D.dueOn(o ? { ...base, ...o } : null, TODAY);
  check("due veil", js([TODAY, TODAY - 4, TODAY + 1].map((d) => due({ nextReviewDate: date(d) }))) === "[true,true,false]"
    && !due({ nextReviewDate: date(TODAY), muted: true }) && !due({ nextReviewDate: null }) && !due(null));

  console.log("§2 coverage, conflict groups");
  const cov = js({ factsVerified: 9, factsDropped: 3, contentPages: 10, coveredPages: 8, textlessPages: 1, figurePages: 2, lectureShare: { a: { verified: 6, dropped: 1 }, x: { dropped: 2 } } });
  const cv = (id: string, c = cov) => Object.values(D.coverageOf(c, id)).join();
  check("coverage: topic share, else upload-wide", [cv("a"), cv("b"), cv("x"), cv("a", "kaputt")].join(" ") === "6,1,1,10,8,2 9,3,1,10,8,2 0,2,1,10,8,2 0,0,0,0,0,0");
  const g = (id: string, status: string, note: string) => ({ id, status, note });
  check("conflict groups: none without an open side", js(conflictGroups([g("a", "verified", "student: conflict_kept"), g("b", "retired", "conflict_of:a")])) === "[]");

  const A = (await prisma.user.create({ data: { email: "lib3-a@example.test" } })).id;
  const B = (await prisma.user.create({ data: { email: "lib3-b@example.test" } })).id;
  await prisma.appConfig.create({ data: { userId: A, conceptsOverride: true, conceptEngine: "team", conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
  await prisma.exam.create({ data: { userId: A, semester: 1, subjectMain: SUBJ, date: date(E) } });
  const pg = (page: number) => ({ page, label: null, title: `Folie ${page}`, text: `Folie ${page}: H0 und α.`, tableText: "", words: 5, hasTable: false, figureHeavy: false,
    textless: false, header: null, bodyWords: 5, bodySparse: false, pictureBody: false });
  const file = (name: string, n: number) => ({ name, mimeType: "application/pdf", sha256: name, archiveUrl: null, extract: { format: "pdf" as const, layout: "slide" as const, pageCount: n,
    pages: Array.from({ length: n }, (_, i) => pg(i + 1)), stats: { textPages: n, tablePages: 0, figurePages: 0, textlessPages: 0, words: 5 * n }, warnings: [] } });
  const [S1] = (await saveSources(A, { uploadId: "up", semester: 1, subjectMain: SUBJ }, [file("Inferenz.pdf", 14), file("Anhang.pdf", 2)])).map((s) => s.sourceId);
  const [S3] = (await saveSources(A, { uploadId: "up2", semester: 1, subjectMain: SUBJ }, [file("ANOVA.pdf", 3)])).map((s) => s.sourceId);
  const ARG = [{ step: "phenomenon", text: "Zufall erzeugt Unterschiede", pages: [1] }, { step: "Methode", text: "Der Test prüft H0", pages: [2, 3] }, { step: "rückblick", text: "x", pages: [] }];
  for (const [id, userId, uploadId, title, day, o] of [["lt", A, "up", "Signifikanztests", TODAY - 10, { argument: js(ARG), examHints: js([{ sourceId: S1, page: 4, quote: "Klausurrelevant: α" },
    { sourceId: S1, page: 5, quote: " " }]) }], ["lt2", A, "up", "Konfidenzintervalle", TODAY - 9, {}], ["lt3", A, "up2", "Varianzanalyse", TODAY - 3, {}], ["lb", B, "up-b", "Signifikanztests", TODAY - 5, {}],
    ["ll", A, "up-ladder", "Streuungsmaße", TODAY - 40, { subjectMain: LAD, moduleCode: "M4", lane: "ladder", buildState: "legacy" }]] as const) {
    await prisma.conceptLecture.create({ data: { id, userId, uploadId, title, createdAt: at(day), semester: 1, subjectMain: SUBJ, moduleCode: "M5", lane: "team", status: "ready", buildState: "ready", ...o } });
  }
  await prisma.conceptRun.create({ data: { id: "up", userId: A, kind: "upload", status: "done", priorityClass: 1, callCap: 40 } });
  const v1 = (definition: string, workedExample = "") => js({ v: 1, definition, keyPoints: [], evidence: [], workedExample, examRelevance: "", plans: ["-", "-", "-", "-", "-"], avoid: "" });
  const LU = { lane: "ladder", buildState: "", subjectMain: LAD, moduleCode: "M4", cardKind: null };
  const units: [string, string, string, string, Partial<Prisma.ConceptUncheckedCreateInput>][] = [
    ["k1", "lt", "K1", "Signifikanztest", { kern: true, cardKind: "Method", depth: 2, depthPasses: 1, cardRev: 2 }], ["k3", "lt", "K3", "Fehlerarten", { kern: true, cardKind: "Construct" }],
    ["k4", "lt", "K4", "Teststärke", { kern: true, buildState: "pending" }], ["k5", "lt", "K5", "Nullhypothese", { kern: true, mergedIntoId: "k1" }], ["k10", "lt", "K10", "Power-Analyse", { kern: true }],
    ["k6", "lt", "K6", "Alpha-Kumulierung", { kern: true }], ["k2", "lt", "K2", "p-Wert", {}], ["k7", "lt", "K7", "Bonferroni", {}], ["k20", "lt2", "K20", "Konfidenzintervall", {}],
    ["k30", "lt3", "K30", "Varianzanalyse", { kern: true }], ["kb", "lb", "K1", "Signifikanztest", { userId: B, kern: true }],
    ["l1", "ll", "K1", "Standardabweichung", { ...LU, kind: "Method", card: v1("Wurzel aus der Varianz", "2, 4, 6: s = 2"), level: 3 }], ["l2", "ll", "K2", "Spannweite", { ...LU, card: "{kaputt", level: 5 }],
    ["l3", "ll", "K3", "Median", { ...LU, cardKind: "Definition", kern: true, dialsAdoptedAt: NOW, depth: 1, level: 4, cardRev: 1 }]];
  for (const [id, lectureId, handle, name, o] of units) await prisma.concept.create({ data: { id, userId: A, lectureId, handle, name, semester: 1, subjectMain: SUBJ, moduleCode: "M5",
    rank: "B", card: v1(""), lane: "team", buildState: "built", cardKind: "Definition", ...o } });
  type FX = Partial<Prisma.ConceptFactUncheckedCreateInput>;
  const FIG: FX = { status: "figure_pending", anchorKind: "figure", match: "figure" }, IMG: FX = { anchorKind: "image", verifiedBy: "pro" }, UNV: FX = { status: "unverified" };
  const CF = (other: string, o: FX = {}): FX => ({ status: "conflicted", note: `conflict_of:${other}`, ...o });
  const facts: [string, string, number, string, FX?][] = [["def", "k1", 2, "Ein Test prüft H0", { tier: "T1" }], ["purpose", "k1", 3, "Der Test entscheidet", { tier: "T1", facet: "purpose" }],
    ["strength", "k1", 4, "Der Test begrenzt α", { facet: "strengths", setId: "s2" }], ["threat", "k1", 5, "Viele Tests kumulieren α", { tier: "T3", facet: "threats" }],
    ["zeta", "k1", 4, "Signifikanzniveau: p < 0,05", CF("eta", { facet: "logic" })], ["m2", "k3", 5, "Fehler 1. Art", { setId: "s1", setPos: 1 }], ["m1", "k3", 4, "Fehler 2. Art", { setId: "s1", setPos: 2 }],
    ["m3", "k3", 6, "Fehler 3. Art", { setId: "s1", setPos: 3, status: "dropped" }], ["kfig", "k4", 10, "Power wächst mit n", FIG], ["bx", "k4", 11, "Power: 1 − β ≥ 0,8", CF("by")],
    ["k4f", "k4", 12, "Power hängt von d ab", { setId: "s4" }], ["k6f", "k6", 6, "Kumulierung wächst", UNV], ["k10f", "k10", 11, "Power bestimmt n", { status: "anchored" }], ["debt1", "k10", 12, "Power braucht d"],
    ["debt2", "k10", 13, "Power setzt α", { muted: true }], ["p", "k2", 5, "p gilt unter H0"], ["pmute", "k2", 6, "p ist keine Effektgröße", { muted: true }],
    ["fig", "k2", 7, "p ist gleichverteilt", FIG], ["img1", "k2", 8, "Ablehnung rechts", IMG], ["img2", "k2", 9, "Der kritische Wert trennt", IMG],
    ["img3", "k2", 10, "t-verteilt", { ...IMG, verifiedBy: "student" }], ["img4", "k2", 11, "Fläche rechts ist α", { ...IMG, muted: true }],
    ["eta", "k2", 9, "Signifikanzniveau: p > 0,01", CF("zeta", { subject: "α" })], ["lone", "k2", 10, "Effektstärke: d ≥ 0,8", CF("lost")], ["by", "k2", 12, "Power: 1 − β ≥ 0,9", CF("bx")],
    ["unv", "k2", 13, "p hängt von n ab", UNV], ["q1", "k2", 1, "n: ≥ 30", CF("qr")], ["q2", "k2", 2, "n: ≥ 50", CF("qr")],
    ["qr", "k2", 3, "n: ≥ 100", { status: "retired", note: "conflict_of:q1,conflict_of:q2" }], ["cap", "k2", 14, "p ist nicht P(H0)", { status: "cap_held" }], ["k7f", "k7", 12, "Bonferroni teilt α", { muted: true }],
    ["fig2", "k20", 1, "Das Intervall wird schmaler", { ...FIG, lectureId: "lt2" }], ["bfig", "kb", 3, "p gleichverteilt", { ...FIG, userId: B, lectureId: "lb", sourceId: null }]];
  for (const [id, conceptId, page, text, o] of facts) await prisma.conceptFact.create({ data: { id, userId: A, conceptId, lectureId: "lt", moduleCode: "M5", sourceId: S1, handle: id,
    type: "definition", facet: "definition", subject: text.split(":")[0], text, anchor: text, page, status: "verified", verifiedBy: "flash", ...o } });
  for (const [id, conceptId, status = "complete"] of [["s1", "k3"], ["s4", "k4"], ["s2", "k1", "dropped"]]) {
    await prisma.conceptFactSet.create({ data: { id, userId: A, conceptId, lectureId: "lt", handle: "S1", name: "Fehlerarten", size: 2, status } });
  }
  type MX = Partial<Prisma.ConceptMemoryUncheckedCreateInput>;
  const rv = (stability: number, last: number, next: number, o: MX = {}): MX => ({ phase: "review", stability, lastReviewAt: at(last), lastCorrect: true,
    ladderDueDate: date(next), nextReviewDate: date(next), ...o });
  const DEBT: MX = { sweepOnly: true, ladderDueDate: date(TODAY - 20), updatedAt: at(TODAY - 2) };
  const rows: [string, string, string, MX][] = [["core", "k1", "k1", rv(60, TODAY - 3, TODAY + 5, { tier: "T1" })],
    ["fact", "purpose", "k1", { phase: "learning", ladderDueDate: date(TODAY), nextReviewDate: date(TODAY) }], ["fact", "strength", "k1", rv(2, TODAY - 10, TODAY + 1)],
    ["fact", "m1", "k3", { nextReviewDate: date(TODAY + 1) }], ["set", "s1", "k3", rv(50, TODAY - 2, TODAY + 1)],
    ["core", "k6", "k6", rv(20, TODAY - 3, TODAY + 2, { muted: true })], ["fact", "debt1", "k10", DEBT], ["fact", "debt2", "k10", { ...DEBT, muted: true }],
    ["fact", "p", "k2", rv(3, TODAY - 1, TODAY - 1, { phase: "relearn" })], ["fact", "pmute", "k2", rv(40, TODAY - 2, TODAY, { muted: true })],
    ["fact", "img1", "k2", rv(30, TODAY - 1, TODAY + 4)], ["fact", "k7f", "k7", rv(20, TODAY - 3, TODAY, { muted: true })], ["core", "l3", "l3", { muted: true }]];
  for (const [unitKind, unitId, conceptId, o] of rows) {
    await prisma.conceptMemory.create({ data: { userId: A, conceptId, lectureId: "lt", semester: 1, subjectMain: SUBJ, moduleCode: "M5", unitKind, unitId, ...o } });
  }
  for (const f of ["img1", "img2", "img3", "img4"]) await prisma.conceptItem.create({ data: { id: `it-${f}`, userId: A, semester: 1, subjectMain: SUBJ, family: "reverse_cue", lane: "breadth",
    text: "Wo liegt die Ablehnung?", secret: "{}", targets: js({ primary: { kind: "fact", id: f }, facts: [f] }), dedupeKey: `q:${f}` } });
  // answered: img1 (open), img3 (confirmed), img4 (muted); never: img2
  for (const f of ["img1", "img3", "img4"]) await prisma.conceptAttempt.create({ data: { userId: A, itemId: `it-${f}`, clientAttemptId: `ca-${f}`, studyDay: TODAY - 2, status: "graded" } });
  const FEATURE = "Daten, nicht Streuung";
  for (const [fromId, toId, status, type, day] of [["k2", "l1", "active", "CONFUSED_WITH", 9], ["l1", "k2", "accepted", "CONFUSED_WITH", 8], ["k2", "l2", "rejected", "CONFUSED_WITH", 8],
    ["k1", "l3", "removed", "CONFUSED_WITH", 8], ["k1", "k7", "active", "DEPENDS_ON", 8], ["k7", "k1", "active", "CONFUSED_WITH", 7]] as const) {
    await prisma.conceptEdge.create({ data: { userId: A, fromId, toId, type, basis: "source", status, origin: "linker", feature: day === 9 ? FEATURE : "anders", createdAt: at(TODAY - day) } });
  }
  const revise = async (conceptId: string, rev: number, reason: string, sourceId: string | null, createdAt: Date, only?: string[], sets: TypedCard["sets"] = []) => {
    const c = await prisma.concept.findUniqueOrThrow({ where: { id: conceptId } });
    const own = (await prisma.conceptFact.findMany({ where: { conceptId } })).filter((f) => !only || only.includes(f.id)).map(toRenderedFact);
    const card = renderTypedCard({ id: c.id, name: c.name, kind: c.cardKind as TypedCard["kind"], tier: "T1", kern: c.kern }, own, sets, [], null, rev);
    await prisma.conceptCardRevision.create({ data: { userId: c.userId, conceptId, rev, cardKind: card.kind, card: serializeTypedCard(card), reason, sourceId, createdAt } });
  };
  await revise("k1", 1, "build", S1, at(TODAY, 2), ["def"]);   // 02:00: yesterday's study day
  await revise("k1", 2, "backfill", S3, at(TODAY - 1, 15));
  await revise("k3", 1, "build", null, at(TODAY - 1, 20), undefined, [{ setId: "s1", name: "Fehlerarten", ordered: false, memberIds: ["m1", "m2"] }]);
  await revise("k10", 1, "import", S1, at(TODAY - 10));
  await revise("k20", 1, "build", S1, at(TODAY - 1));      // no Kern
  await revise("k30", 1, "build", S3, at(TODAY - 1, 3));   // 03:00: the day before yesterday
  await revise("l3", 1, "build", null, at(TODAY - 1));     // a ladder lecture
  await computeAndStoreCoverage(A, "up", { gapDone: true });
  const detail = (id: string, user = A, now = NOW) => D.fetchLectureDetail(user, id, now);
  type Card = NonNullable<Awaited<ReturnType<typeof detail>>>["concepts"][number];
  // id, KIND, K(ern) m(uted) *(due) b(uilding), depth current/target/passes/need, w(aiting)
  const line = (c: Card) => `${c.id} ${c.kind} ${c.isKern ? "K" : ""}${c.muted ? "m" : ""}${c.dueToday ? "*" : ""}${c.building ? "b" : ""} `
    + `${c.depth?.current}/${c.depth?.target}/${c.depth?.passes}/${c.depth?.need}${c.depth?.waiting ? "w" : ""}`;

  console.log("§3 cards");
  const det = await detail("lt");
  if (!det) throw new Error("no detail for his lecture");
  const C = (id: string) => det.concepts.find((c) => c.id === id);
  const k1 = C("k1"), k2 = C("k2"), tgt = depthTargetFor("Method", false, P.depth);
  check("cards: order, muted, due, building, depth dial",
    det.concepts.map(line).join(" | ") === `k1 Method K* 2/3/1/${passesNeeded(2, tgt)} | k3 Construct K 0/3/0/1w | k4 Definition Kb 0/3/0/1w | k6 Definition Km 0/3/0/1w | `
    + "k10 Definition K 0/3/0/1w | k2 Definition * 0/3/0/1 | k7 Definition m 0/3/0/1", det.concepts.map(line));
  check("facets in KIND_FACETS order, empty ones",
    k1?.facets.map((f) => `${f.key}:${f.lines.length}`).join() === "definition:1,purpose:1,steps:0,strengths:1,threats:1,example:0,criteria:0"
    && js(k1?.facets[0].lines) === js([{ text: "Ein Test prüft H0", pages: [2], factIds: ["def"] }]), k1?.facets);
  check("revisions: newest first, VL n, new facts", js(k1?.revisions.map((r) => [r.rev, r.reason, r.lectureNo, r.newFacts, r.conflict]))
    === js([[2, "backfill", 2, 3, null], [1, "build", 1, 1, null]]) && k1?.revisions[1].at === at(TODAY, 2).toISOString() && C("k3")?.revisions[0].lectureNo === null
    && C("k10")?.revisions[0].reason === "fix", k1?.revisions);
  check("core memory; a building card", k1?.memory?.state === "secure" && k1.cardRev === 2 && k1.depth?.route === null
    && k1.depth.frozen === false && tgt === 3 && js(C("k4")) === js({ ...C("k4"), facets: [], legacyCard: null, memory: null }) && k1.legacyCard === null);
  check("partners",
    js(k2?.partners) === js([{ conceptId: "l1", name: "Standardabweichung", moduleCode: "M4", moduleName: LAD, lectureNo: 1, feature: FEATURE }]) && js(k1?.partners?.map((p) => [p.conceptId, p.lectureNo])) === js([["k7", 1]]));

  console.log("§4 facts, lists, figures, coverage, studied, conflicts");
  const F = (id: string) => det.facts.find((f) => f.id === id);
  // id:dot*(due):v(erified)/u(nverified)/f(igure)+tier+m(uted); def rides K1's core row, the rowless T3 threat does not
  const word = det.facts.map((f) => `${f.id}:${f.memory.state}${f.dueToday ? "*" : ""}:${f.verified[0]}${f.tier}${f.muted ? "m" : ""}`).join(" ");
  check("facts: order, dots, due, verified, tier, muted",
    word === "def:secure:v1 purpose:learning*:v1 strength:learning:v2 threat:dormant:v3 m1:new:v2 m2:secure:v2 k6f:dormant:u2 k10f:dormant:v2 debt1:dormant:v2 debt2:dormant:v2m "
    + "p:lapsed*:v2 pmute:dormant:v2m fig:dormant:f2 img1:secure:v2 img2:dormant:v2 img3:dormant:v2 img4:dormant:v2m unv:dormant:u2 k7f:dormant:v2m"
    && F("def")?.memory.nextDue === "2026-11-16" && F("m2")?.memory.nextDue === "2026-11-12", word);
  check("sources", js(F("img1")?.source) === js({ lectureId: "lt", lectureNo: 1, lectureTitle: "Signifikanztests", moduleCode: "M5", moduleName: SUBJ,
    sourceId: S1, page: 8, anchor: "Ablehnung rechts", anchorKind: "image" }) && F("fig")?.source.anchorKind === "figure" && F("p")?.source.anchorKind === "text");
  check("lists", js(det.sets.map((s) => [s.id, s.members.map((m) => m.text), s.tier, s.memory.state, s.dueToday]))
    === js([["s1", ["Fehler 1. Art", "Fehler 2. Art"], 2, "secure", false]]));
  const fg = (factId: string, page: number, text: string, anchorKind: string) => ({ factId, page, text, confirmed: null, anchorKind });
  check("figures with anchorKind", js(det.figures) === js([fg("fig", 7, "p ist gleichverteilt", "figure"),
    fg("img1", 8, "Ablehnung rechts", "image"), fg("img2", 9, "Der kritische Wert trennt", "image")]));
  const c = JSON.parse((await prisma.conceptLecture.findUniqueOrThrow({ where: { id: "lt" } })).coverage) as Record<string, number> & { lectureShare: Record<string, Record<string, number>> };
  const share = c.lectureShare;
  check("coverage from the stored record", Object.values(det.coverage).join() === [share.lt.verified, share.lt.dropped, c.textlessPages,
    c.contentPages, c.coveredPages, c.figurePages].join() && c.contentPages > 0 && (await detail("lt2"))?.coverage.verifiedFacts === share.lt2.verified && share.lt.verified !== share.lt2.verified,
    [det.coverage, share]);
  check("argument, exam hints, first file", js(det.argument) === js([ARG[0], { ...ARG[1], step: "method" }])
    && js(det.examHints) === js([{ quote: "Klausurrelevant: α", page: 4, sourceId: S1 }]) && det.sourceId === S1);
  const studied = (await studiedViews([{ id: "up", jobId: null, kind: "upload" }])).get("up");
  check("studied", !!studied && js(det.studied) === js(studied) && studied.topics.map((t) => t.lectureId).join() === "lt,lt2");
  const side = (factId: string, page: number, anchor: string) => ({ factId, lectureId: "lt", lectureNo: 1, sourceId: S1, page, anchor });
  const pair = { id: "eta", moduleCode: "M5", moduleName: SUBJ, lectureId: "lt", lectureNo: 1, subject: "Signifikanzniveau",
    sides: [side("zeta", 4, "Signifikanzniveau: p < 0,05"), side("eta", 9, "Signifikanzniveau: p > 0,01")] };
  const Q = { ...pair, id: "q1", subject: "n", sides: [side("q1", 1, "n: ≥ 30"), side("q2", 2, "n: ≥ 50")] };
  check("conflicts: pairs and lone side",
    js(det.conflicts) === js([Q, pair, { ...pair, id: "lone", subject: "Effektstärke", sides: [side("lone", 10, "Effektstärke: d ≥ 0,8")] }]), det.conflicts);

  console.log("§5 ladder, tenancy, frozen dial");
  const lad = await detail("ll");
  const L = (id: string) => lad?.concepts.find((c) => c.id === id);
  check("ladder cards", lad?.concepts.map(line).join(" | ")
    === "l3 Definition Km 1/3/0/1 | l1 Method  3/3/0/1 | l2 Construct  4/3/0/2", lad?.concepts.map(line));
  check("legacy card, typed facets, partner", L("l1")?.legacyCard?.workedExample === "2, 4, 6: s = 2"
    && L("l2")?.legacyCard === null && L("l3")?.legacyCard === null && L("l3")?.facets.map((f) => f.key + f.lines.length).join() === "definition0,properties0,example0,distinction0"
    && js(L("l1")?.partners) === js([{ conceptId: "k2", name: "p-Wert", moduleCode: "M5", moduleName: SUBJ, lectureNo: 1, feature: FEATURE }]) && js(L("l1")?.revisions) === "[]");
  check("empty record", Object.values(lad?.coverage ?? {}).join() === "0,0,0,0,0,0"
    && js([lad?.argument, lad?.examHints, lad?.facts, lad?.sets, lad?.figures, lad?.conflicts, lad?.sourceId, lad?.studied]) === "[[],[],[],[],[],[],null,null]");
  check("tenancy → null", js(await Promise.all([detail("lb"), detail("lt", B), detail("nope")])) === "[null,null,null]");
  const frozen = async (day: number) => (await detail("lt", A, at(day)))?.concepts[0].depth?.frozen;
  check("frozen dial", js([await frozen(E - 3), await frozen(E - 1), await frozen(E - 8)]) === "[true,true,false]");

  console.log("§6 day taps");
  const tap = (factId: string, lectureId: string, page: number, text: string, anchorKind: string) => ({ factId, lectureId, lectureNo: 1, moduleCode: "M5", page, text, anchorKind });
  const FG = tap("fig", "lt", 7, "p ist gleichverteilt", "figure"), FG2 = tap("fig2", "lt2", 1, "Das Intervall wird schmaler", "figure"), IM = tap("img1", "lt", 8, "", "image");
  check("figure and picture taps",
    js([await T.figureTapViews(A), await T.imageTapViews(A)]) === js([[FG, FG2], [IM]]));
  const KERN = { lectureId: "lt", lectureNo: 1, lectureTitle: "Signifikanztests", moduleCode: "M5", names: ["Signifikanztest", "Fehlerarten", "Alpha-Kumulierung", "Power-Analyse"] };
  check("Kern of yesterday", js(await T.kernTapViews(A, TODAY)) === js([KERN]), await T.kernTapViews(A, TODAY));
  check("Kern: study-day edges", js((await T.kernTapViews(A, TODAY - 1)).map((k) => [k.lectureId, k.lectureNo, k.names])) === js([["lt3", 2, ["Varianzanalyse"]]])
    && js(await T.kernTapViews(A, TODAY + 1)) === "[]");
  check("conflict taps", js(await T.conflictTapViews(A)) === js([Q, pair]));
  // [owner, 2026-11-01] the figure and picture lines only while his „Stimmt“ is on (`CONCEPT_POLICY.pictureTaps`); the app ships it off
  const pictureTaps = P.pictureTaps as { on: boolean };
  pictureTaps.on = true;
  const taps = await T.dayTaps(A, TODAY).finally(() => { pictureTaps.on = false; });
  check("day taps", js(taps) === js({ figures: [FG, IM, FG2], merges: [], kern: [KERN], conflicts: [Q, pair] }), taps);
  check("…with his „Stimmt“ off, as shipped: no figure or picture line, the rest as it was", js(await T.dayTaps(A, TODAY)) === js({ ...taps, figures: [] }));

  console.log("§7 day view");
  const day = (await fetchDayPlan(A, NOW)).view;
  const cal = (await dialPlanningFor(A, NOW).study()).calendar;
  check("day view taps", js(day?.taps) === js({ ...taps, figures: [] }) && day?.taps.conflicts?.length === 2);
  check("day view periods", js(day?.periods) === js(cal.periods) && !!day?.periods?.some((p) => p.id === "xmas" && p.label === "Weihnachtsferien"), day?.periods);
  check("debt skips muted rows", js([day?.sweepOnly, day?.demotedRecent]) === js([[{ moduleCode: "M5", moduleName: SUBJ, lectureNo: 1, tier: "T2", count: 1 }],
    { t1: 0, t2: 1 }]), [day?.sweepOnly, day?.demotedRecent]);

  console.log("§8 GET /api/concepts/lectures/[id]");
  const route = fs.readFileSync(path.join(process.cwd(), "src/app/api/concepts/lectures/[id]/route.ts"), "utf8");
  const get = route.slice(route.indexOf("export async function GET("));
  const order = ["{ status: 401 }", "!access.concepts", "{ status: 403 }", 'if (access.conceptEngine !== "team")', '{ error: "engine" }, { status: 409 }', "await fetchLectureDetail(userId, id, new Date())",
    '{ error: "lecture" }, { status: 404 }', '{ headers: { "Cache-Control": "private, no-store" } }', '{ error: "Failed to load the lecture" }, { status: 500 }'].map((n) => get.indexOf(n));
  check("GET gate order, no-store, fixed 500", route.startsWith('export const dynamic = "force-dynamic";')
    && order.every((p, i) => p > 0 && (i === 0 || order[i - 1] < p)) && !route.includes("err.message") && !get.includes("startDrainIfIdle"), order);
  const del0 = route.indexOf("/** Every archived object"), del1 = route.indexOf("\n}\n", route.indexOf("export async function DELETE(")) + 3;
  check("DELETE unchanged", del0 > 0 && createHash("sha256").update(route.slice(del0, del1)).digest("hex") === DELETE_SHA256);
}

main().catch((err) => { console.error(err); process.exit(1); });
