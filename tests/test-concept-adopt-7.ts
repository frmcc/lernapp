// @suite conceptadopt
/**
 * Konzept-Lernen P11 — the review of the visual-check fixes on the server (orchestrator notes „Visual-check fixes —
 * review“), and the flip under P12's exam layer. A throwaway SQLite via `prisma db push`, no dotenv, no Turso, no model
 * call; statistics only (root rule 12).
 * The client side: tests/test-concept-ui-6.ts; the fixes themselves: tests/test-concept-adopt-6.ts.
 *   §1 VISREV-3: a ladder question that named no operation gets `concept-adopt.ts › twinFormOf`'s default form „explain“
 *      as data; its twin is labelled by its depth (Stufe 4 „Transfer“, Stufe 3 „Fall“), never „Erklären“, on the served
 *      item and on his answer (`concept-item-views.ts › labelFormOf`); a relearn twin's worked_contrast is data and stays.
 *   §2 VISREV-2: the day view names a sweep row by its subject and a module's intake debt by its dropped intake units', so
 *      the sweep line of a module no other row of the day names (all demoted, no exam) still reads its name.
 *   §3 P12 review round 2, DS2-01: the flip keeps his due days under the exam layer — the deck heal's daily mask and an exam
 *      edit's wide stretch leave a core still on the instants its adoption copied (a Christmas off day, a v2 exam pull for a
 *      far exam) as they are; a core the team engine wrote since is masked, and an exam edit's band around a copied day
 *      re-derives it (counter-cases).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayDetails } from "../src/components/concepts/ConceptDayDetails";
import { moduleCodeOf } from "../src/lib/concepts/concept-facts";
import { familyLabelOf, moduleTag, resultHeadOf } from "../src/lib/concepts/concept-labels";
import type { RundeItemView, RundeView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik I";
const EXPECTED = js(["Die Varianz mittelt die quadrierten Abweichungen vom Mittelwert.", "Die Standardabweichung ist ihre Wurzel."]);
/** The header ConceptRunde composes: module · family · lecture · name (`src/components/concepts/ConceptRunde.tsx`). */
const headerOf = (v: RundeItemView) => [moduleTag(v.moduleCode, v.moduleName), familyLabelOf(v, true), v.headerLecture || null, v.headerConcept].filter(Boolean).join(" · ");

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-adopt-7-test-"));
  const dbUrl = `file:${path.join(dir, "adopt7.db")}`;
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
  console.log("\nconceptadopt (tests/test-concept-adopt-7.ts, the P11 visual-check review and the flip under the exam layer): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { fetchConceptDeck } = await import("../src/lib/concepts/concept-queries");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { startRunde } = await import("../src/lib/concepts/concept-runde-store");
  const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
  const { twinFormOf } = await import("../src/lib/concepts/concept-adopt");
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

  // §1 twins of questions without an operation
  console.log("§1 a question that named no operation labels its twin by its depth (VISREV-3)");
  const D = await account("dora", "ladder");
  const streu = await prisma.conceptLecture.create({ data: { userId: D, uploadId: "up-streu", semester: 1, subjectMain: SUBJ, title: "Streuungsmaße", status: "ready", createdAt: at(TUE - 30) } });
  const bare: { name: string; level: number; relearn?: boolean }[] = [{ name: "Varianz", level: 4 }, { name: "Standardabweichung", level: 3 }, { name: "Variationskoeffizient", level: 4, relearn: true }];
  const bareQs: string[] = [];
  for (const b of bare) {
    const c = await prisma.concept.create({ data: { userId: D, lectureId: streu.id, semester: 1, subjectMain: SUBJ, handle: `K${++seq}`, name: b.name, rank: "A", kind: "Definition", tracked: true,
      trackedReason: "rank", level: b.level, lastGradedAt: at(TUE - 14, 18), ladderDueDate: date(TUE), nextReviewDate: date(TUE), ...(b.relearn ? { phase: "relearn", lapseCount: 1 } : {}),
      card: js({ v: 1, definition: `${b.name}: ein Streuungsmaß.`, evidence: ["Folie 3"], plans: ["-", "-", "-", "-", "-"] }) } });
    // the ladder parsed no operation from its label (a bracketed or four-operation echo: `quiz-level-specs.ts › cognitiveOpFromLabel` null)
    bareQs.push((await prisma.conceptQuestion.create({ data: { userId: D, conceptId: c.id, lectureId: streu.id, cycle: 1, level: b.level, kind: b.relearn ? "relearn" : "normal",
      operation: null, text: `Was zeichnet die ${b.name} als Streuungsmaß aus?`, expected: EXPECTED } })).id);
  }
  await prisma.appConfig.update({ where: { userId: D }, data: { conceptEngine: "team" } });
  const runden: RundeView[] = [];
  for (const r of (await fetchConceptDeck(D, at(TUE))).day?.runden ?? []) { const v = await startRunde(D, r.key, at(TUE)); if (v) runden.push(v); }
  const [varianz, sd, vk] = bareQs.map((q) => runden.flatMap((r) => r.items).find((t) => t.legacyQuestionId === q));
  const stored = await prisma.conceptItem.findMany({ where: { userId: D, legacyQuestionId: { in: bareQs } }, select: { legacyQuestionId: true, form: true, operation: true } });
  check("the twins hold twinFormOf's default as data: explain (the relearn one worked_contrast), no operation",
    stored.length === 3 && twinFormOf({ kind: "normal", operation: null }) === "explain"
    && stored.every((r) => r.operation === null && r.form === (r.legacyQuestionId === bareQs[2] ? "worked_contrast" : "explain")), stored);
  check("…served without that default: Stufe 4 „Transfer“, Stufe 3 „Fall“ (EN „Case“), never „Erklären“; the header „Statistik I · Transfer · Streuungsmaße“",
    !!varianz && !!sd && !("depthForm" in varianz) && !("depthForm" in sd) && familyLabelOf(varianz, true) === "Transfer" && familyLabelOf(sd, true) === "Fall"
    && familyLabelOf(sd, false) === "Case" && headerOf(varianz) === "Statistik I · Transfer · Streuungsmaße", [varianz && headerOf(varianz), sd && familyLabelOf(sd, true)]);
  check("…counter-case, the relearn twin's form is data (worked_contrast): „Wiederholung“", vk?.depthForm === "worked_contrast" && !!vk && familyLabelOf(vk, true) === "Wiederholung", vk?.depthForm);
  const answer = async (t: RundeItemView | undefined, id: string) => {
    const res = await recordAttempt(D, runden.find((r) => r.items.some((i) => i.id === t?.id))?.id ?? "-", { itemId: t?.id ?? "-", clientAttemptId: id,
      text: "Sie mittelt die quadrierten Abweichungen vom Mittelwert.", confidence: "unsure", guessed: false, dontKnow: false, answerMs: 90_000 }, at(TUE, 11));
    return res.ok ? res.response.attempt.label : null;
  };
  const lv = await answer(varianz, "varianz-1"), lk = await answer(vk, "vk-1");
  check("his answers' labels likewise: „Statistik I · Transfer“ (form null), „Statistik I · Wiederholung“ (worked_contrast)", lv?.depthForm === null && lv.depth === 4
    && resultHeadOf(lv, true) === "Statistik I · Transfer" && lk?.depthForm === "worked_contrast" && resultHeadOf(lk, true) === "Statistik I · Wiederholung", [lv, lk]);

  // §2 the day names its sweep and debt rows
  console.log("§2 sweep and intake-debt rows carry their module's name (VISREV-2)");
  const E = await account("eva", "team");
  const teamModule = async (subjectMain: string, title: string) => {
    const l = await prisma.conceptLecture.create({ data: { userId: E, uploadId: `up-${++seq}`, semester: 1, subjectMain, title, lane: "team", status: "ready", buildState: "ready", createdAt: at(TUE - 20) } });
    const c = await prisma.concept.create({ data: { userId: E, lectureId: l.id, semester: 1, subjectMain, moduleCode: moduleCodeOf(subjectMain), handle: `K${++seq}`, name: title, rank: "A", card: "{}", lane: "team" } });
    return { userId: E, conceptId: c.id, lectureId: l.id, semester: 1, subjectMain, moduleCode: moduleCodeOf(subjectMain) };
  };
  const iv = await teamModule("Statistik IV", "Kennwerte"), v = await teamModule("Statistik V", "Quantile");
  // Statistik IV: one T2 fact the night demoted (sweep-only, its ladder day kept) and no exam — no other row of the day names it
  await prisma.conceptMemory.create({ data: { ...iv, unitKind: "fact", unitId: `F-${++seq}`, tier: "T2", phase: "review", stability: 4, reps: 2, sweepOnly: true, lastReviewAt: at(TUE - 20),
    ladderDueDate: date(TUE - 9), nextReviewDate: null } });
  // Statistik V: three new T1 facts due today whose questions are still being written — left out today, its intake debt
  const vFacts = Array.from({ length: 3 }, (_, i) => `F-v-${i}`);
  await prisma.conceptFact.createMany({ data: vFacts.map((id, i) => ({ id, userId: E, conceptId: v.conceptId, lectureId: v.lectureId, moduleCode: v.moduleCode, handle: `F${i + 1}`,
    type: "definition", facet: "definition", tier: "T1", subject: `Quantil ${i}`, text: `Das Quantil ${i} teilt die geordnete Messreihe.`, anchor: `Quantil ${i}`, page: 2, status: "verified" })) });
  await prisma.conceptMemory.createMany({ data: vFacts.map((id) => ({ ...v, unitKind: "fact", unitId: id, tier: "T1", phase: "new", ladderDueDate: date(TUE), nextReviewDate: date(TUE) })) });
  const day = (await fetchDayPlan(E, at(TUE))).view;
  check("the sweep row carries its subject „Statistik IV“, the intake debt its module's „Statistik V“ — the derived codes still the keys",
    js(day?.sweepOnly) === js([{ moduleCode: iv.moduleCode, moduleName: "Statistik IV", lectureNo: 1, tier: "T2", count: 1 }])
    && js(day?.intake.debt) === js([{ moduleCode: v.moduleCode, moduleName: "Statistik V", count: 3 }]), [day?.sweepOnly, day?.intake.debt]);
  const html = (language: string) => renderToStaticMarkup(h(ConceptDayDetails, { day: day!, language }));
  check("…so the sweep line of a module no other row names reads „Statistik IV: 1 T2-Fakt aus VL 1 nur noch vor der Klausur“ (EN too), never a key",
    html("german").includes("<li>Statistik IV: 1 T2-Fakt aus VL 1 nur noch vor der Klausur</li>") && html("english").includes("<li>Statistik IV: 1 T2 fact from lecture 1 only before the exam</li>")
    && [html("german"), html("english")].every((x) => !x.includes(iv.moduleCode) && !x.includes(v.moduleCode)), html("german").slice(0, 700));

  // §3 the flip under the exam layer
  console.log("§3 the flip keeps the copied due days: the daily mask and an exam edit's wide stretch leave them (DS2-01)");
  const { recomputeExamDials } = await import("../src/lib/concepts/concept-dial-schedule");
  const { berlinDayNumber } = await import("../src/lib/concepts/concept-days");
  const F = await account("fiona", "ladder"); // no offDays stored: the term's Christmas days are off
  const XMAS_EVE = new Date("2026-12-24T08:15:00Z"), PULLED = new Date("2026-11-17T08:15:00Z"), LADDER = new Date("2027-01-11T08:15:00Z");
  const ladderConcept = async (subjectMain: string, name: string, due: { ladder: Date; next: Date }, extra: Record<string, unknown> = {}) => {
    const l = await prisma.conceptLecture.create({ data: { userId: F, uploadId: `up-${++seq}`, semester: 1, subjectMain, title: name, status: "ready", createdAt: at(TUE - 40) } });
    return prisma.concept.create({ data: { userId: F, lectureId: l.id, semester: 1, subjectMain, handle: `K${++seq}`, name, rank: "A", kind: "Definition", tracked: true, trackedReason: "rank",
      level: 3, lastGradedAt: at(TUE - 20, 18), ladderDueDate: due.ladder, nextReviewDate: due.next, card: js({ v: 1, definition: `${name}: ein Kennwert.`, evidence: ["Folie 2"], plans: ["-", "-", "-", "-", "-"] }),
      ...extra } });
  };
  const xmas = await ladderConcept("Statistik I", "Varianz", { ladder: XMAS_EVE, next: XMAS_EVE });
  const pulled = await ladderConcept("Statistik II", "Median", { ladder: LADDER, next: PULLED }); // v2 pulled it before its exam
  await prisma.exam.create({ data: { userId: F, semester: 1, subjectMain: "Statistik II", label: "Klausur", date: new Date("2026-12-12T09:00:00Z") } }); // 32 days out: far
  // adopted at an earlier flip and written by the team engine since (version 1), due on Christmas Eve too
  const written = await ladderConcept("Statistik I", "Quartil", { ladder: XMAS_EVE, next: XMAS_EVE }, { dialsAdoptedAt: at(TUE - 30), kern: true });
  await prisma.conceptMemory.create({ data: { userId: F, conceptId: written.id, lectureId: written.lectureId, semester: 1, subjectMain: "Statistik I", unitKind: "core",
    unitId: written.id, tier: "T1", phase: "review", stability: 20, reps: 4, lastReviewAt: at(TUE - 20, 18), ladderDueDate: XMAS_EVE, nextReviewDate: XMAS_EVE, version: 1 } });
  await prisma.appConfig.update({ where: { userId: F }, data: { conceptEngine: "team" } });
  await fetchConceptDeck(F, at(TUE)); // the flip: adoption, then this process's first realign of his study day — the daily mask
  const core = (c: { id: string }) => prisma.conceptMemory.findFirstOrThrow({ where: { userId: F, unitKind: "core", unitId: c.id } });
  const copies = async () => [await core(xmas), await core(pulled)];
  const [cx, cp] = await copies();
  check("the flip: both cores keep both instants as the adoption copied them — Christmas Eve 09:15 (an off day), the v2 pull of 17.11. before its ladder day 11.01.",
    cx.ladderDueDate?.getTime() === XMAS_EVE.getTime() && cx.nextReviewDate?.getTime() === XMAS_EVE.getTime() && cp.ladderDueDate?.getTime() === LADDER.getTime()
      && cp.nextReviewDate?.getTime() === PULLED.getTime() && cx.version === 0 && cp.version === 0, [cx.nextReviewDate, cp.nextReviewDate, cx.version, cp.version]);
  const wc = await core(written);
  check("counter-case: the core the team engine wrote since is masked off Christmas Eve to the 23rd; its ladder instant kept",
    !!wc.nextReviewDate && berlinDayNumber(wc.nextReviewDate) === dayOfIso("2026-12-23") && wc.ladderDueDate?.getTime() === XMAS_EVE.getTime(), wc.nextReviewDate);
  await prisma.exam.create({ data: { userId: F, semester: 1, subjectMain: "Statistik III", label: "Klausur", date: new Date("2027-02-15T09:00:00Z") } });
  await recomputeExamDials(F, [dayOfIso("2027-02-15")], at(TUE, 12)); // its wide stretch covers both copied days
  const [ex, ep] = await copies();
  check("an exam edit's wide stretch (tomorrow … the last exam + 1) leaves both copies untouched", ex.nextReviewDate?.getTime() === XMAS_EVE.getTime()
    && ep.nextReviewDate?.getTime() === PULLED.getTime() && ex.version === 0 && ep.version === 0, [ex.nextReviewDate, ep.nextReviewDate]);
  await prisma.exam.create({ data: { userId: F, semester: 1, subjectMain: "Statistik III", label: "Teilklausur", date: new Date("2026-11-17T09:00:00Z") } });
  await recomputeExamDials(F, [dayOfIso("2026-11-17")], at(TUE, 13)); // an exam on the pulled day: its band re-derives it
  const [bx, bp] = await copies();
  check("counter-case: an exam on the pulled day re-derives that core in its band — off the exam day to its ladder instant; the Christmas copy stays",
    bp.nextReviewDate?.getTime() === LADDER.getTime() && bp.ladderDueDate?.getTime() === LADDER.getTime() && bx.nextReviewDate?.getTime() === XMAS_EVE.getTime(), [bp.nextReviewDate, bx.nextReviewDate]);
}

main().catch((err) => { console.error(err); process.exit(1); });
