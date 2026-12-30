// @suite conceptadopt
/**
 * Konzept-Lernen P11 — the visual-check fixes on the server (orchestrator notes „P11 visual check in the Browser pane“,
 * VIS11-1…4), on the owner's flow: a ladder module with an exam read on the ladder desk, flipped to engine team, its
 * Runde started, a twin answered. A throwaway SQLite via `prisma db push`, no dotenv, no Turso, no model call; statistics
 * only (root rule 12). The client side: tests/test-concept-ui-5.ts.
 *   §1 twins (VIS11-2, -3): each twin's title is the one its ladder card showed (the concept's, else its lecture's — never
 *      „· Stufe n“, never the family label), its label its form; a team item keeps the module only and its depth label.
 *   §2 the module's name on every view (VIS11-1): the day's rows, the exam row, the Runde, an answer's label, a source
 *      line, „Verwechselt“, „Im Bau“ — the derived key stays the key, the name is what the views show.
 *   §3 the exam projection (VIS11-4): an adopted-only module counts its Kern cores (its empty fact class reads 1 — the
 *      old 100 %), a module with a T1 fact counts it, one with T2 facts only has nothing to project.
 *   The review of these fixes (VISR-02): §1 pins that no non-deep item carries a form, an answer's label neither; the
 *   rest of that review on the server is tests/test-concept-adopt-7.ts.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayDetails } from "../src/components/concepts/ConceptDayDetails";
import { moduleCodeOf } from "../src/lib/concepts/concept-facts";
import { DEPTH_LABEL, FORM_LABEL, familyLabelOf, itemHeaderLabel, moduleLabel, moduleTag, resultHeadOf } from "../src/lib/concepts/concept-labels";
import type { RundeItemView } from "../src/lib/concepts/study-views";
import { fmtPercent } from "../src/lib/ui/format";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik I", CODE = moduleCodeOf(SUBJ);
const EXPECTED = js(["Das arithmetische Mittel reagiert auf Ausreißer, der Median nicht.", "Bei schiefen Verteilungen liegen beide auseinander."]);
/** The header ConceptRunde composes: module · family · lecture · name (`src/components/concepts/ConceptRunde.tsx`). */
const headerOf = (v: RundeItemView) => [moduleTag(v.moduleCode, v.moduleName), familyLabelOf(v, true), v.headerLecture || null, v.headerConcept].filter(Boolean).join(" · ");

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-adopt-6-test-"));
  const dbUrl = `file:${path.join(dir, "adopt6.db")}`;
  try {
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
  console.log("\nconceptadopt (tests/test-concept-adopt-6.ts, P11 visual-check fixes): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { fetchConceptDeck } = await import("../src/lib/concepts/concept-queries");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { startRunde } = await import("../src/lib/concepts/concept-runde-store");
  const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
  const { readAttemptViews } = await import("../src/lib/concepts/concept-attempt-views");
  const { factSources, lectureInfo, serveItemView } = await import("../src/lib/concepts/concept-item-views");
  const { lectureBuildView } = await import("../src/lib/concepts/concept-team-view");
  const { twinFormOf } = await import("../src/lib/concepts/concept-adopt");
  const { ITEM_SELECT } = await import("../src/lib/concepts/concept-items-store");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

  const TUE = dayOfIso("2026-11-10");
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * 3_600_000);
  const date = (day: number) => berlinDateOfDay(day);
  let seq = 0;
  const account = async (tag: string, engine: "ladder" | "team") => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, conceptsOverride: true, conceptEngine: engine, conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
    return userId;
  };

  // his ladder module: VL 1 Lagemaße, five tracked concepts due today, each with an open question, an exam in 10 days
  const B = await account("berta", "ladder");
  const lage = await prisma.conceptLecture.create({ data: { userId: B, uploadId: "up-lage", semester: 1, subjectMain: SUBJ, title: "Lagemaße", status: "ready", createdAt: at(TUE - 30) } });
  const concept = (name: string, level: number, x: Record<string, unknown> = {}) => prisma.concept.create({
    data: { userId: B, lectureId: lage.id, semester: 1, subjectMain: SUBJ, handle: `K${++seq}`, name, rank: "A", kind: "Definition", tracked: true, trackedReason: "rank",
      level, lastGradedAt: at(TUE - 14, 18), ladderDueDate: date(TUE), nextReviewDate: date(TUE), card: js({ v: 1, definition: `${name}: ein Lagemaß.`, evidence: ["Folie 2"], plans: ["-", "-", "-", "-", "-"] }), ...x },
  });
  /** Each question with the operation the ladder wrote it for: the twin's form follows it (`concept-adopt.ts › twinFormOf`). */
  const asked: { name: string; level: number; operation: string; kind?: string; text: string; x?: Record<string, unknown> }[] = [
    { name: "Arithmetisches Mittel", level: 3, operation: "comparison", text: "Grenze das arithmetische Mittel vom Median ab: Wann liegen beide auseinander?" },
    { name: "Median", level: 2, operation: "explanation", text: "Erkläre, warum der Median robust gegen Ausreißer ist." },
    { name: "Spannweite", level: 1, operation: "recall", text: "Was gibt die Spannweite einer Messreihe an?" },
    { name: "Modus", level: 4, operation: "explanation", kind: "relearn", text: "Wann ist der Modus das passende Lagemaß?", x: { phase: "relearn", lapseCount: 1 } },
    { name: "Quartilsabstand", level: 4, operation: "critique", text: "Bewerte den Quartilsabstand als Streuungsmaß für schiefe Verteilungen." },
  ];
  const seeded: { conceptId: string; questionId: string; operation: string; kind: string }[] = [];
  for (const a of asked) {
    const c = await concept(a.name, a.level, a.x);
    const q = await prisma.conceptQuestion.create({ data: { userId: B, conceptId: c.id, lectureId: lage.id, cycle: 1, level: a.level, kind: a.kind ?? "normal", operation: a.operation, text: a.text, expected: EXPECTED } });
    seeded.push({ conceptId: c.id, questionId: q.id, operation: a.operation, kind: a.kind ?? "normal" });
  }
  await prisma.exam.create({ data: { userId: B, semester: 1, subjectMain: SUBJ, label: "Klausur", date: date(TUE + 10) } });

  // the ladder desk first, as the owner saw it: each card titled by `src/components/concepts/ConceptSitting.tsx`'s rule
  const sitting = fs.readFileSync(new URL("../src/components/concepts/ConceptSitting.tsx", import.meta.url), "utf8");
  check("the ladder card's title rule (this test's copy, pinned to ConceptSitting's text): the concept at Stufe 1–2 and relearn, else „{lecture} · Stufe n“",
    sitting.includes("const header = `${q.lectureTitle} · ${de ? \"Stufe\" : \"Level\"} ${q.level}`;") && sitting.includes('const named = q.kind === "relearn" || q.level <= 2;')
    && sitting.includes("label: named ? q.conceptName : header"));
  const ladderDeck = await fetchConceptDeck(B, at(TUE));
  const ladderQs = ladderDeck.rounds.flatMap((r) => r.questions);
  const ladderTitle = (q: (typeof ladderQs)[number]) => (q.kind === "relearn" || q.level <= 2 ? q.conceptName : `${q.lectureTitle} · Stufe ${q.level}`);
  check("the ladder desk shows his five questions: „Lagemaße · Stufe 3“, „Median“, „Spannweite“, „Modus“, „Lagemaße · Stufe 4“",
    js(seeded.map((s) => ladderTitle(ladderQs.find((q) => q.id === s.questionId) as (typeof ladderQs)[number])))
      === js(["Lagemaße · Stufe 3", "Median", "Spannweite", "Modus", "Lagemaße · Stufe 4"]), ladderQs.map(ladderTitle));

  // §1 twins
  console.log("§1 under engine team each twin keeps its ladder card's title and is labelled by its form (VIS11-2, -3)");
  await prisma.appConfig.update({ where: { userId: B }, data: { conceptEngine: "team" } });
  const deck = await fetchConceptDeck(B, at(TUE));
  const day = deck.day;
  const runden = [];
  for (const r of day?.runden ?? []) { const v = await startRunde(B, r.key, at(TUE)); if (v) runden.push(v); }
  const items = runden.flatMap((r) => r.items);
  const twinOf = (questionId: string) => items.find((i) => i.legacyQuestionId === questionId);
  check("the flip's first read adopted, twinned and planned all five: the day's Runden of Statistik I serve the five twins", items.length === 5 && seeded.every((s) => !!twinOf(s.questionId)),
    runden.map((r) => r.items.length));
  const titleMiss = seeded.flatMap((s) => {
    const t = twinOf(s.questionId), want = ladderTitle(ladderQs.find((q) => q.id === s.questionId) as (typeof ladderQs)[number]).replace(/ · Stufe \d+$/, "");
    return t && t.headerConcept === want && itemHeaderLabel(t, true) === want ? [] : [[want, t?.headerConcept, t ? itemHeaderLabel(t, true) : null]];
  });
  check("each twin's title is its ladder card's without „· Stufe n“: „Lagemaße“ (Stufe 3, 4), the concept (Stufe 1–2, relearn) — as the card label too", !titleMiss.length, titleMiss);
  const mittel = twinOf(seeded[0].questionId) as RundeItemView, quartil = twinOf(seeded[4].questionId) as RundeItemView;
  check("…never the concept's name from Stufe 3 on (the ladder hid it), never a family label", !items.some((i) => /Stufe/.test(i.headerConcept ?? ""))
    && mittel.headerConcept !== "Arithmetisches Mittel" && quartil.headerConcept !== "Quartilsabstand"
    && items.every((i) => itemHeaderLabel(i, true) !== familyLabelOf(i, true)));
  const labelMiss = seeded.flatMap((s) => {
    const t = twinOf(s.questionId) as RundeItemView, form = twinFormOf({ kind: s.kind, operation: s.operation }), want = FORM_LABEL[form]?.de;
    return t.depthForm === form && familyLabelOf(t, true) === want ? [] : [[s.operation, form, t.depthForm, familyLabelOf(t, true)]];
  });
  check("each twin carries its form and is labelled by it: comparison „Abgrenzen“, explanation and recall „Erklären“, relearn „Wiederholung“, critique „Kritik“",
    !labelMiss.length && js(seeded.map((s) => familyLabelOf(twinOf(s.questionId) as RundeItemView, true))) === js(["Abgrenzen", "Erklären", "Erklären", "Wiederholung", "Kritik"]), labelMiss);
  check("the comparison question at Stufe 3: „Abgrenzen“, not its depth's „Fall“ (EN „Contrast“); the Runde's header „Statistik I · Abgrenzen · Lagemaße“",
    mittel.depth === 3 && DEPTH_LABEL[3].de === "Fall" && familyLabelOf(mittel, false) === "Contrast" && headerOf(mittel) === "Statistik I · Abgrenzen · Lagemaße", headerOf(mittel));
  const info = (await lectureInfo(B, [lage.id])).get(lage.id) ?? null;
  const ctx = { language: "german" as const, mode: "study" as const, lecture: info, conceptName: "Arithmetisches Mittel", exposures: 0, intake: false, criterion: null,
    examFormat: false, refresh: false, estSeconds: 180 };
  const native = await prisma.conceptItem.create({ data: { userId: B, semester: 1, subjectMain: SUBJ, moduleCode: CODE, lectureId: lage.id, conceptId: seeded[0].conceptId,
    family: "deep", lane: "depth", depth: 3, form: "design_logic", text: "Eine Studie berichtet nur den Mittelwert: Was fehlt, um die Lage zu beurteilen?", secret: js({ family: "deep", elements: [], ruleOut: null }),
    targets: js({ facts: [], sets: [], cores: [seeded[0].conceptId], procedures: [], edges: [], primary: { kind: "core", id: seeded[0].conceptId } }), dedupeKey: "d:mittel:3:n1", status: "live" } });
  const nRow = await prisma.conceptItem.findUniqueOrThrow({ where: { id: native.id }, select: ITEM_SELECT });
  const nView = serveItemView(nRow, ctx), asTwin = serveItemView({ ...nRow, legacyQuestionId: "Q-x" }, ctx);
  check("counter-case, a team item at depth 3 (form design_logic, no name of its own): the module only (K-U7), its depth „Fall“; as a twin it would keep „Lagemaße“",
    nView.headerConcept === null && familyLabelOf(nView, true) === "Fall" && nView.depthForm === "design_logic" && asTwin.headerConcept === "Lagemaße"
    && serveItemView({ ...nRow, legacyQuestionId: "Q-x" }, { ...ctx, mode: "mock" }).headerConcept === null, [nView.headerConcept, asTwin.headerConcept]);
  // VISR-02: non-deep items that do carry a form — an integration form, a procedure stage — never as a depth form
  const duelRow = { ...nRow, family: "integration", form: "duel", depth: null }, integ = serveItemView(duelRow, ctx);
  const proc = serveItemView({ ...nRow, family: "procedure", lane: "format", form: "full", depth: null }, ctx);
  check("only deep items carry a form: an integration item (form duel) and a procedure (stage full) none",
    !("depthForm" in integ) && !("depthForm" in proc) && integ.integrationForm === "duel" && familyLabelOf(integ, true) === "Theorienduell", [integ.depthForm, proc.depthForm]);
  const duel = await prisma.conceptItem.create({ data: { userId: B, semester: 1, subjectMain: SUBJ, moduleCode: CODE, lectureId: lage.id, conceptId: seeded[0].conceptId, family: "integration",
    lane: "depth", form: "duel", text: "Vergleiche Mittel und Median für schiefe Verteilungen.", secret: js({ family: "integration", elements: [], rubric: null, deciding: null }),
    targets: nRow.targets, dedupeKey: "i:duel:1", status: "live" } });
  const duelA = await prisma.conceptAttempt.create({ data: { userId: B, itemId: duel.id, clientAttemptId: "duel-1", studyDay: TUE, status: "pending", grader: "deep", answerText: "Der Median bleibt stabil.", submittedAt: at(TUE, 9) } });
  const duelLabel = (await readAttemptViews(B, [duelA.id], at(TUE, 9)))[0]?.label;
  check("…nor an answer's label: an answer to that integration item has the form null", !!duelLabel && duelLabel.depthForm === null && duelLabel.family === "integration", duelLabel);

  // §2 the module's name on every view
  console.log("§2 the module's name on every view; the derived key stays the key (VIS11-1)");
  const rows = [...(day?.runden ?? []), ...(day?.mix ?? [])];
  check(`the day's Runde and mix rows keep the key „${CODE}“ and carry „Statistik I“: their label reads the name alone`,
    rows.length >= 2 && rows.every((r) => r.moduleCode === CODE && r.moduleName === SUBJ && moduleLabel(r.moduleCode, r.moduleName) === SUBJ), rows.map((r) => [r.moduleCode, r.moduleName]));
  const examRow = day?.exams[0];
  check("the exam row likewise (key, name)", examRow?.moduleCode === CODE && examRow.moduleName === SUBJ, [examRow?.moduleCode, examRow?.moduleName]);
  check("the Runde: key and name, its header „Statistik I“; every item likewise", runden.every((r) => r.moduleCode === CODE && r.moduleName === SUBJ && moduleTag(r.moduleCode, r.moduleName) === SUBJ)
    && items.every((i) => i.moduleCode === CODE && i.moduleName === SUBJ));
  const home = runden.find((r) => r.items.some((i) => i.id === mittel.id));
  const res = await recordAttempt(B, home?.id ?? "-", { itemId: mittel.id, clientAttemptId: "mittel-1", text: "Das Mittel reagiert auf Ausreißer, der Median nicht.", confidence: "sure",
    guessed: false, dontKnow: false, answerMs: 120_000 }, at(TUE, 11));
  const label = res.ok ? res.response.attempt.label : null;
  check("his answer to the twin: its label carries the name, depth and form — „Statistik I · Abgrenzen“, the head of its result and toast",
    !!label && label.moduleCode === CODE && label.moduleName === SUBJ && label.depth === 3 && label.depthForm === "contrast" && resultHeadOf(label, true) === "Statistik I · Abgrenzen", res.ok ? label : res);
  const fact = await prisma.conceptFact.create({ data: { userId: B, conceptId: seeded[1].conceptId, lectureId: lage.id, moduleCode: CODE, handle: "F1", type: "definition", facet: "definition",
    tier: "T1", subject: "Median", text: "Der Median teilt die geordnete Messreihe in zwei Hälften.", anchor: "teilt die geordnete Messreihe", page: 4, status: "verified" } });
  const src = (await factSources(B, [fact.id])).get(fact.id);
  check("a source line's ref carries the module's name (and keeps the key)", src?.moduleName === SUBJ && src.moduleCode === CODE && moduleTag(src.moduleCode, src.moduleName) === SUBJ, src);
  const cue = await prisma.conceptItem.create({ data: { userId: B, semester: 1, subjectMain: SUBJ, moduleCode: CODE, lectureId: lage.id, conceptId: seeded[1].conceptId, family: "reverse_cue",
    lane: "breadth", text: "Welches Lagemaß teilt die geordnete Messreihe in zwei Hälften?", dedupeKey: "q:1:median", status: "live",
    secret: js({ family: "reverse_cue", key: { label: "Median", ownerId: fact.id, slotType: "term", accept: [{ form: "Median", origin: "key" }], pending: [] } }),
    targets: js({ facts: [fact.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: fact.id } }) } });
  const wrong = await prisma.conceptAttempt.create({ data: { userId: B, itemId: cue.id, clientAttemptId: "cue-1", studyDay: TUE, status: "graded", grader: "code", verdict: "wrong", answerText: "Modus",
    codeResult: js({ verdict: "wrong", matchedForm: null, edits: 3, refusal: "closer_term", closer: { termId: `concept:${seeded[3].conceptId}`, label: "Modus" } }), submittedAt: at(TUE, 11), gradedAt: at(TUE, 11) } });
  const missed = (await readAttemptViews(B, [wrong.id], at(TUE, 12)))[0]?.verdict;
  check("[D6] a miss reads „Nicht ganz“ over its slide: the anchor, the module by its name — never the key (no „Verwechselt“ line any more)",
    missed?.result === "wrong" && missed.sources.length === 1 && missed.sources[0].anchor === "teilt die geordnete Messreihe" && missed.sources[0].moduleName === SUBJ
    && moduleTag(missed.sources[0].moduleCode, missed.sources[0].moduleName) === SUBJ, missed);
  const C = await account("carl", "team");
  const build = async (subjectMain: string, moduleCode: string) => {
    const runId = `run-${++seq}`;
    await prisma.conceptRun.create({ data: { id: runId, userId: C, kind: "upload", status: "running", jobId: runId, priorityClass: 1, callCap: 40, createdAt: at(TUE, 8) } });
    const l = await prisma.conceptLecture.create({ data: { userId: C, uploadId: runId, semester: 1, subjectMain, moduleCode, title: "Streuungsmaße", lane: "team", status: "ready", buildState: "building" } });
    return lectureBuildView(l.id, { userId: C, now: at(TUE) });
  };
  const derived = await build(SUBJ, ""), profiled = await build("Statistik II", "M7");
  check("„Im Bau“: a build view carries its module's name — the derived key's „Statistik I“; a profile's code „M7“ stays (counter-case)",
    derived?.moduleCode === CODE && derived.moduleName === SUBJ && moduleTag(derived.moduleCode, derived.moduleName) === SUBJ
    && profiled?.moduleName === "Statistik II" && moduleTag(profiled.moduleCode, profiled.moduleName) === "M7", [derived?.moduleCode, derived?.moduleName, profiled?.moduleCode]);

  // §3 the exam projection
  console.log("§3 the exam projection counts what the module has (VIS11-4)");
  const p = examRow?.projection;
  check("the adopted-only module: units T1 0 · T2 0 · Kern 5 — its empty fact class reads 1 (the old line's 100 %), its cores less",
    !!p && js(p.units) === js({ high: 0, t2: 0, core: 5 }) && p.high === 1 && p.core < 1 && examRow?.readiness === Math.round(100 * p.core), p);
  const lineDe = renderToStaticMarkup(h(ConceptDayDetails, { day: day!, language: "german" }));
  const pct = (x: number) => fmtPercent(Math.round(x * 100), "german");
  check(`the day's line: „Statistik I am Prüfungstag: ${pct(p?.core ?? 0)} Kernkonzepte (Ziel 90 %)“ — no 100, no key`,
    !!p && lineDe.includes(`Statistik I am Prüfungstag: ${pct(p.core)} Kernkonzepte (Ziel ${pct(0.9)})`) && !lineDe.includes(pct(1)) && !lineDe.includes(CODE), lineDe.slice(-400));
  const lecture = async (subjectMain: string) => prisma.conceptLecture.create({ data: { userId: C, uploadId: `up-${++seq}`, semester: 1, subjectMain, title: "Kennwerte", lane: "team", status: "ready", buildState: "ready", createdAt: at(TUE - 20) } });
  const memory = async (subjectMain: string, unitKind: "fact" | "core", tier: "T1" | "T2") => {
    const l = await lecture(subjectMain), mc = moduleCodeOf(subjectMain);
    const c = await prisma.concept.create({ data: { userId: C, lectureId: l.id, semester: 1, subjectMain, moduleCode: mc, handle: `K${++seq}`, name: "Varianz", rank: "A", card: "{}", lane: "team", kern: unitKind === "core" } });
    await prisma.conceptMemory.create({ data: { userId: C, conceptId: c.id, lectureId: l.id, semester: 1, subjectMain, moduleCode: mc, unitKind, unitId: unitKind === "core" ? c.id : `F-${++seq}`, tier,
      phase: "review", stability: 20, reps: 3, lastReviewAt: at(TUE - 3), lastCorrect: true, ladderDueDate: date(TUE + 30), nextReviewDate: date(TUE + 30) } });
    await prisma.exam.create({ data: { userId: C, semester: 1, subjectMain, label: "Klausur", date: date(TUE + 12) } });
  };
  await memory("Statistik II", "fact", "T1");
  await memory("Statistik II", "core", "T1");
  await memory("Statistik III", "fact", "T2");
  const cDay = (await fetchDayPlan(C, at(TUE))).view;
  const units = (subjectMain: string) => cDay?.exams.find((e) => e.subjectMain === subjectMain)?.projection?.units;
  const lineC = renderToStaticMarkup(h(ConceptDayDetails, { day: cDay!, language: "german" }));
  check("counter-case, a module with a T1 fact: units T1 1 · Kern 1 — the line projects „Kernfakten“", js(units("Statistik II")) === js({ high: 1, t2: 0, core: 1 })
    && lineC.includes("Statistik II am Prüfungstag:") && /Statistik II am Prüfungstag: [^<]*Kernfakten/.test(lineC), [units("Statistik II"), lineC.slice(-300)]);
  check("a module with T2 facts only: units T2 1, nothing to project — no line", js(units("Statistik III")) === js({ high: 0, t2: 1, core: 0 }) && !lineC.includes("Statistik III am Prüfungstag"),
    units("Statistik III"));
}

main().catch((err) => { console.error(err); process.exit(1); });
