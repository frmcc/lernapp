// @suite conceptplandb
// Konzept-Lernen team engine — a card standing in for a Kern's dead core item (P9h2, call 1) in the planner's load: a queued one holds both rows;
// an integration item or long answer queued in an open Runde of today is not planned again (P16 VIS16-1).
/*
 * DB-backed like tests/test-concept-plan-db.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics fixtures (root rule 12). Run 7's ART lost its core item twice (R23, R31) while L41, a forward on
 * its first core fact, was live; booked as the core row's stand-in, the card carries the Kern in `targets.cores`, and one answer
 * to it moves its fact row and the core row. Pinned here (ORCHESTRATOR-NOTES „Orchestrator decisions on the seventh run
 * (2026-10-03) → P9h2“, call 1, spec § 3 (e), skeptic correction 2): `concept-plan-load.ts › loadPlanData` holds a queued
 * stand-in's primary and its cores, whichever row its Runde entry names, so a second Runde of the day never serves the card
 * again for the other row (`concept-runde-store.ts › startRunde` dedupes within one Runde only); and the bank of the core row
 * marks the card (`concept-items-store.ts › unitBanks`, `BankItem.standIn`) while the fact row's bank holds it unmarked.
 * P16 visual check VIS16-1 (ORCHESTRATOR-NOTES „P16 visual check in the Browser pane …“): a Saturday's second Runde (one
 * Verknüpfungsfrage), started and paused, was planned AGAIN as a third Runde — an integration item has no unit, so `held`
 * never covered it. Pinned through the real start and end (`concept-runde-store.ts › startRunde`, `› endRunde`) and the
 * day plan (`concept-plan-queries.ts › fetchDayPlan`): `concept-plan-load.ts › PlanData.heldItems` holds its id while an
 * open Runde of today queues it (`concept-plan-candidates.ts › planCandidates`); counter-cases: an ended Runde and an open
 * Runde of another study day hold nothing; an answered item never comes back; a long answer is held the same way, on a
 * weekday too (VISREV-1: a Saturday-only hold survived).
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

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-plan-db-p9h2-test-"));
  const dbUrl = `file:${path.join(dir, "plan.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    // [owner, 2026-10-20] graph off in the app; pinned as when on (its integration items)
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const L = await import("../src/lib/concepts/concept-plan-load");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

    const TUE = dayOfIso("2026-11-10");
    const NOW = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const user = await prisma.user.create({ data: { email: "plan-standin@example.test" } });
    const userId = user.id;
    await prisma.appConfig.create({ data: { userId, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-plan-standin", ...MOD, title: "Varianzanalyse", lane: "team", createdAt: berlinDateOfDay(TUE - 14) } });
    const kern = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: "K1", name: "Varianzanalyse", rank: "A", card: "{}", lane: "team", cardKind: "Method", kern: true } });
    const fact = (handle: string, subject: string) => prisma.conceptFact.create({
      data: { userId, conceptId: kern.id, lectureId: lecture.id, moduleCode: "M5", handle, type: "definition", facet: "definition", tier: "T1", subject, text: `${subject}: ein Test`,
        anchor: `${subject} ist ein Test`, page: 3, status: "verified" },
    });
    const fDef = await fact("F1", "Varianzanalyse"), fAim = await fact("F2", "Post-hoc-Test");
    const row = (unitKind: string, unitId: string) => prisma.conceptMemory.create({
      data: { userId, conceptId: kern.id, lectureId: lecture.id, ...MOD, unitKind, unitId, tier: "T1", phase: "review", stability: 20, reps: 3, lastReviewAt: berlinDateOfDay(TUE - 10),
        lastForm: "reverse", lastCorrect: true, ladderDueDate: berlinDateOfDay(TUE), nextReviewDate: berlinDateOfDay(TUE) },
    });
    await Promise.all([row("fact", fDef.id), row("fact", fAim.id), row("core", kern.id)]);
    const card = (factId: string, cores: string[], n: number) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId: kern.id, family: "forward_cue", form: "forward", lane: "breadth", text: `Karte ${n} – was prüft sie? Ein Satz.`, secret: "{}",
        targets: JSON.stringify({ facts: [factId], sets: [], cores, procedures: [], edges: [], primary: { kind: "fact", id: factId } }), dedupeKey: `q:forward:${factId}:T-${n}`, status: "live" },
    });
    const standIn = await card(fDef.id, [kern.id], 1), plain = await card(fAim.id, [], 2);
    /** An open Runde of today whose queue holds `itemId`, its entry naming the row it was served for. */
    const runde = (key: string, itemId: string, unitKind: string, unitId: string) => prisma.conceptRunde.create({
      data: { userId, key, mode: "study", semester: MOD.semester, subjectMain: MOD.subjectMain, studyDay: TUE, status: "open", startedAt: NOW, queue: JSON.stringify([itemId]),
        items: JSON.stringify([{ itemId, unitKind, unitId, planKind: "review", criterion: 1, formKey: "forward", minutes: 0.5, exp: 0, nonPromoting: false, examFormat: false }]) },
    });

    console.log("P9h2 — a queued card standing in for the core holds both its rows; the core's bank marks it");
    const r1 = await runde("3|Statistik II#1", standIn.id, "core", kern.id);
    const d1 = await L.loadPlanData(userId, NOW, TUE + 6);
    check("served for the core row, the queued stand-in holds the core row and its fact row (primary)",
      d1.held.has(`core:${kern.id}`) && d1.held.has(`fact:${fDef.id}`) && !d1.held.has(`fact:${fAim.id}`), [...d1.held]);
    await prisma.conceptRunde.update({ where: { id: r1.id }, data: { items: JSON.stringify([{ itemId: standIn.id, unitKind: "fact", unitId: fDef.id, planKind: "review", criterion: 1, formKey: "forward", minutes: 0.5, exp: 0, nonPromoting: false, examFormat: false }]) } });
    const d2 = await L.loadPlanData(userId, NOW, TUE + 6);
    check("…served for its fact row, it holds the core row as well — no second Runde serves it for the other row",
      d2.held.has(`core:${kern.id}`) && d2.held.has(`fact:${fDef.id}`), [...d2.held]);
    await prisma.conceptRunde.update({ where: { id: r1.id }, data: { status: "done" } });
    await runde("3|Statistik II#2", plain.id, "fact", fAim.id);
    const d3 = await L.loadPlanData(userId, NOW, TUE + 6);
    check("a queued card standing in for nothing holds its own entry's row only; a closed Runde holds none (counterpart)",
      d3.held.has(`fact:${fAim.id}`) && !d3.held.has(`core:${kern.id}`) && !d3.held.has(`fact:${fDef.id}`), [...d3.held]);
    const marked = (key: string) => d3.banks.get(key)?.bank.find((i) => i.id === standIn.id);
    check("the core row's bank holds the card marked `standIn`; its fact row's bank holds it unmarked; the plain card is in no core bank",
      marked(`core:${kern.id}`)?.standIn === true && !!marked(`fact:${fDef.id}`) && marked(`fact:${fDef.id}`)?.standIn === undefined
      && !d3.banks.get(`core:${kern.id}`)?.bank.some((i) => i.id === plain.id), [marked(`core:${kern.id}`), marked(`fact:${fDef.id}`)]);

    console.log("P16 VIS16-1 — an integration item or long answer queued in an open Runde of today is never planned a second time");
    const { planInputFor } = await import("../src/lib/concepts/concept-plan-candidates");
    const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
    const { endRunde, startRunde } = await import("../src/lib/concepts/concept-runde-store");
    const { weekdayOf } = await import("../src/lib/concepts/concept-calendar");
    const js = (x: unknown) => JSON.stringify(x);
    const SAT = dayOfIso("2026-11-14"), FRI = SAT - 1, AT = new Date(berlinDateOfDay(SAT).getTime() + 10 * 3_600_000);
    const u2 = (await prisma.user.create({ data: { email: "plan-integration@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId: u2, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
    let seq = 0;
    /** A live item of the week's integration author: no unit (no concept, no lecture, no core), its form its own. */
    const linked = (form: string, text: string, expiresDay: number | null = null) => prisma.conceptItem.create({
      data: { userId: u2, ...MOD, lectureId: null, conceptId: null, family: "integration", form, lane: "integration", text, secret: "{}", expiresDay, status: "live",
        targets: js({ facts: [], sets: [], cores: [], procedures: [], edges: [] }), dedupeKey: `int:2026-W46:M5:${++seq}` },
    });
    /** The integration item ids `day`'s planner input holds, read on the Saturday at 10:00. */
    const linkedOn = async (day: number) => [...planInputFor(await L.loadPlanData(u2, AT, day), day).slots.keys()].filter((k) => k.startsWith("integration:")).map((k) => k.slice(12)).sort();
    const rundeOf = (key: string) => prisma.conceptRunde.findUniqueOrThrow({ where: { userId_key: { userId: u2, key } } });
    const roundWith = async (itemId: string) => (await fetchDayPlan(u2, AT, { view: false })).rounds.find((r) => r.items.some((i) => i.key === `integration:${itemId}`));
    check("the scenario's days: a Saturday and the Friday before it", weekdayOf(SAT) === 5 && weekdayOf(FRI) === 4);

    const B = await linked("methods_lens", "Wie hängen Varianzanalyse und t-Test zusammen, und wann führen beide zum selben Ergebnis?");
    const firstRound = await roundWith(B.id);
    if (firstRound) await startRunde(u2, firstRound.key, AT);
    const run1 = firstRound ? await rundeOf(firstRound.key) : null;
    check("the Saturday's Runde with the Verknüpfungsfrage starts (the real start) and queues it; paused, it stays open",
      !!run1 && run1.status === "open" && run1.studyDay === SAT && js(JSON.parse(run1.queue)) === js([B.id]), run1?.queue);
    const A = await linked("case", "Eine Studie vergleicht drei Lernmethoden: welches Verfahren prüft die Mittelwerte, und warum nicht drei t-Tests?");
    const plan = await fetchDayPlan(u2, AT, { view: false });
    const planned = plan.plan.planned.filter((p) => p.kind === "integration" || p.kind === "long_answer").map((p) => p.key);
    const inRounds = plan.rounds.flatMap((r) => r.items.map((i) => i.key)).filter((k) => k.startsWith("integration:"));
    check("with it queued in the paused Runde the plan holds exactly ONE more integration slot — the other item (VIS16-1: it planned the same item again)",
      js(planned) === js([`integration:${A.id}`]) && js(inRounds) === js([`integration:${A.id}`]) && plan.rounds.every((r) => r.key !== firstRound?.key), { planned, inRounds });
    const D1 = await L.loadPlanData(u2, AT, SAT);
    const reserved = run1 ? D1.reserved.get(run1.id) ?? [] : [];
    check("…its id held, its minutes still counted as done through `reserved`",
      D1.heldItems.has(B.id) && !D1.heldItems.has(A.id) && reserved.length === 1 && reserved[0].minutes > 0 && planInputFor(D1, SAT).input.minutesDone === reserved[0].minutes, { reserved });
    const secondRound = plan.rounds.find((r) => r.items.some((i) => i.key === `integration:${A.id}`));
    if (secondRound) await startRunde(u2, secondRound.key, AT);
    const run2 = secondRound ? await rundeOf(secondRound.key) : null;
    check("the next Runde (the real start) serves the other item only; both queued → no integration slot left that Saturday",
      !!run2 && js(JSON.parse(run2.queue)) === js([A.id]) && js(await linkedOn(SAT)) === "[]", run2?.queue);
    check("…only today's plan: the next Saturday (a forecast day) holds nothing, as for a unit", js(await linkedOn(SAT + 7)) === js([A.id, B.id].sort()));
    if (run2) await endRunde(u2, run2.id, AT);
    check("counter: an ended Runde holds nothing — he ended the second one unanswered, its item is planned again; the paused one's stays held",
      js(await linkedOn(SAT)) === js([A.id]));

    // the paused Runde's item answered (its deep grade still in work): the attempt, the queue it leaves empty
    if (run1) {
      await prisma.conceptAttempt.create({ data: { userId: u2, itemId: B.id, clientAttemptId: "c-vis16-1", rundeId: run1.id, studyDay: SAT, grader: "deep", status: "pending",
        confidence: "sure", answerMs: 240_000, answerText: "Die Varianzanalyse verallgemeinert den t-Test auf mehr als zwei Gruppen; bei zwei Gruppen gilt F = t².", submittedAt: AT } });
      await prisma.conceptRunde.update({ where: { id: run1.id }, data: { queue: "[]" } });
    }
    const [sat, nextSat] = [await linkedOn(SAT), await linkedOn(SAT + 7)];
    check("answered in the paused Runde: never planned again — not that Saturday, not the next (the unanswered one is)",
      !sat.includes(B.id) && !nextSat.includes(B.id) && nextSat.includes(A.id), { sat, nextSat });
    if (run1) await endRunde(u2, run1.id, AT);
    check("…nor once that Runde ended", js(await linkedOn(SAT)) === js([A.id]));

    const LA = await linked("long_answer", "Begründe ausführlich, wann nach einer signifikanten Varianzanalyse ein Post-hoc-Test nötig ist.", SAT + 2);
    const entry = { itemId: LA.id, unitKind: null, unitId: null, planKind: "long_answer", criterion: 1, formKey: "long_answer", minutes: 10, exp: 1, nonPromoting: false, examFormat: false };
    /** The unit-less ids Friday's own plan holds, read on the Friday at 10:00 (a weekday: a long answer, no integration item). */
    const FRI_AT = new Date(AT.getTime() - 86_400_000);
    const linkedFri = async () => [...planInputFor(await L.loadPlanData(u2, FRI_AT, FRI), FRI).slots.keys()].filter((k) => k.startsWith("integration:")).map((k) => k.slice(12));
    check("a long answer is planned on a weekday (Friday's own plan, no Runde yet)", js(await linkedFri()) === js([LA.id]));
    const fri = await prisma.conceptRunde.create({ data: { userId: u2, key: "3|Statistik II#1@2026-11-13", mode: "study", semester: MOD.semester, subjectMain: MOD.subjectMain, studyDay: FRI,
      status: "open", startedAt: FRI_AT, queue: js([LA.id]), items: js([entry]) } });
    check("…queued in Friday's open Runde, Friday's own plan holds it — the hold is not a Saturday rule",
      js(await linkedFri()) === "[]" && (await L.loadPlanData(u2, FRI_AT, FRI)).heldItems.has(LA.id));
    check("counter: an open Runde of another study day (Friday's, never ended) holds nothing — the long answer is planned on the Saturday",
      (await linkedOn(SAT)).includes(LA.id));
    await prisma.conceptRunde.update({ where: { id: fri.id }, data: { studyDay: SAT, key: "3|Statistik II#9@2026-11-14" } });
    check("a long answer queued in an open Runde of today is held the same way (it has no unit either)", js(await linkedOn(SAT)) === js([A.id]));
  } finally {
    const { prisma } = await import("../src/lib/db");
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall conceptplandb checks passed (P9h2, P16 VIS16-1)");
}
main().catch((err) => { console.error(err); process.exit(1); });
