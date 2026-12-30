// @suite conceptplandb
// Konzept-Lernen team engine — the exam profile's closed share in the day's plan and in an upload's depth-4 slots (owner, 2026-11-24).
/*
 * DB-backed like tests/test-concept-plan-db.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics fixtures (root rule 12). The owner asked for more questions to tick in modules whose Klausur is
 * multiple choice, „je nachdem, wie viel ich sage, dass die Klausur Multiple Choice ist“. Pinned here, on one real database:
 * - `concept-plan-candidates.ts › planInputFor`: a module whose confirmed profile is 100 % single choice, five days before its
 *   exam, asks every fact that was produced once as a single choice; the draws the phase cap alone gave (below 0.6) stay the
 *   format lane's, the draws the exam's weight adds are breadth reviews — so a ticked exam never crowds its due reviews into the
 *   format lane's small share (`concept-window.ts › examShareDraw`). The same module with the profile unconfirmed: the labelled
 *   20 % default, every closed form in the format lane, as before.
 * - `concept-team-intake.ts › uploadCapsFor`: an upload's depth-4 slots times what the confirmed exam leaves open
 *   (`concept-profile.ts › openDepthShare`, `concept-policy.ts › fullSlotsOf`): 2 → 0 for a ticked exam, 1 for a half-open one;
 *   an unconfirmed profile and the more open of two Teil profiles keep them.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-exam-format-test-"));
  const dbUrl = `file:${path.join(dir, "plan.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const L = await import("../src/lib/concepts/concept-plan-load");
    const C = await import("../src/lib/concepts/concept-plan-candidates");
    const { stableFraction } = await import("../src/lib/concepts/concept-memory");
    const { uploadCapsFor } = await import("../src/lib/quiz/concept-team-intake");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

    const TUE = dayOfIso("2026-11-10"), E = TUE + 5;
    const NOW = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const AT = "2026-10-20T08:00:00.000Z";

    // §1 the day's plan
    console.log("§1 a ticked exam in the day's plan");
    const user = await prisma.user.create({ data: { email: "exam-format@example.test" } });
    const userId = user.id;
    await prisma.appConfig.create({ data: { userId, conceptEngine: "team" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-exam-format", ...MOD, title: "Regression", lane: "team", createdAt: berlinDateOfDay(TUE - 30) } });
    const concept = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: "K1", name: "Regression", rank: "B", card: "{}", lane: "team", cardKind: "Method" } });
    const N = 60, factIds: string[] = [];
    for (let n = 0; n < N; n++) {
      const f = await prisma.conceptFact.create({
        data: { userId, conceptId: concept.id, lectureId: lecture.id, moduleCode: "M5", handle: `F${n + 1}`, type: "definition", facet: "definition", tier: "T1", subject: `Kennwert ${n + 1}`,
          text: `Kennwert ${n + 1}: ein Maß der Streuung`, anchor: `Kennwert ${n + 1} ist ein Maß`, page: 3, status: "verified" },
      });
      factIds.push(f.id);
      await prisma.conceptMemory.create({
        data: { userId, conceptId: concept.id, lectureId: lecture.id, ...MOD, unitKind: "fact", unitId: f.id, tier: "T1", phase: "review", stability: 20, reps: 3, lastReviewAt: berlinDateOfDay(TUE - 10),
          lastForm: "forward", lastCorrect: true, ladderDueDate: berlinDateOfDay(TUE), nextReviewDate: berlinDateOfDay(TUE) },
      });
      const item = (family: string, form: string | null, key: string) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family, form, lane: "breadth", text: `Kennwert ${n + 1} – was misst er? Ein Satz.`, secret: "{}",
          targets: JSON.stringify({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }), dedupeKey: `${key}:${f.id}:T-1`, status: "live" },
      });
      const forward = await item("forward_cue", "forward", "q:forward");
      await item("single_choice", null, "sc");
      // the first production success: only then a closed form is asked at all
      await prisma.conceptAttempt.create({
        data: { userId, itemId: forward.id, clientAttemptId: `a-${n}`, studyDay: TUE - 10, formKey: "forward", answerText: "ein Maß der Streuung", submittedAt: berlinDateOfDay(TUE - 10),
          status: "graded", grader: "micro", verdict: "correct" },
      });
    }
    const exam = await prisma.exam.create({ data: { userId, ...{ semester: MOD.semester, subjectMain: MOD.subjectMain }, label: "Klausur", date: berlinDateOfDay(E) } });
    const profile = await prisma.conceptModuleProfile.create({ data: { userId, ...MOD, teil: 0, examId: exam.id, formatMix: JSON.stringify({ sc: 100 }), confirmedAt: new Date(AT) } });

    const facts = async () => [...C.planInputFor(await L.loadPlanData(userId, NOW, TUE + 1), TUE).slots.values()].filter((s) => s.item.unitKind === "fact");
    const drawOf = (id: string) => stableFraction(id, TUE);
    const ticked = await facts();
    const closed = ticked.filter((s) => s.item.form === "closed");
    check("five days before a 100 % single-choice exam every produced fact is asked as a single choice", ticked.length === N && closed.length === N,
      { slots: ticked.length, closed: closed.length, forms: [...new Set(ticked.map((s) => s.item.form))] });
    const byLane = (lane: string) => closed.filter((s) => s.item.lane === lane);
    check("the draws the phase cap gave (below 0.6) are the format lane's, the exam's own share above it breadth reviews",
      byLane("format").length > 0 && byLane("breadth").length > 0 && byLane("format").length + byLane("breadth").length === N &&
      closed.every((s) => (s.item.lane === "breadth") === (drawOf(s.item.unitId as string) >= 0.6)), { format: byLane("format").length, breadth: byLane("breadth").length });
    check("a breadth review in the exam's format keeps its kind and priority band (a T1 review)", byLane("breadth").every((s) => s.item.kind === "review" && s.item.tier === "T1" && s.itemId !== null));

    await prisma.conceptModuleProfile.update({ where: { id: profile.id }, data: { confirmedAt: null } });
    const plain = await facts();
    const plainClosed = plain.filter((s) => s.item.form === "closed");
    check("the same module unconfirmed: the labelled 20 % default, every closed form in the format lane",
      plain.length === N && plainClosed.length > 0 && plainClosed.length < N / 2 && plainClosed.every((s) => s.item.lane === "format" && drawOf(s.item.unitId as string) < 0.2) &&
      plain.filter((s) => s.item.form !== "closed").every((s) => s.item.lane === "breadth"), { closed: plainClosed.length });

    await prisma.conceptModuleProfile.update({ where: { id: profile.id }, data: { confirmedAt: new Date(AT), formatMix: JSON.stringify({ sc: 60, open_short: 40 }) } });
    const capped = (await facts()).filter((s) => s.item.form === "closed");
    check("an exam inside the caps (60 % closed) practises as before: 0.6 from the run-up, all of it the format lane's",
      capped.length > 0 && capped.every((s) => s.item.lane === "format" && drawOf(s.item.unitId as string) < 0.6), { closed: capped.length });

    // a tick is ONE question (`concept-session.ts › criterionStatus`, `ticked`): answered right it settles the fact for today —
    // before, the day's plan asked it again as a typed relearn, so a tick cost more than the recall it stood for
    const tap = async (factId: string, verdict: "correct" | "wrong") => {
      const sc = await prisma.conceptItem.findFirstOrThrow({ where: { userId, dedupeKey: `sc:${factId}:T-1` }, select: { id: true } });
      await prisma.conceptAttempt.create({ data: { userId, itemId: sc.id, clientAttemptId: `tap-${factId}`, studyDay: TUE, formKey: "closed", answerText: "A", submittedAt: NOW, status: "graded", grader: "code", verdict } });
      // the row as the dial leaves it: a right tick grows it under the closed cap, a missed one lapses to the next study day
      const next = berlinDateOfDay(verdict === "correct" ? TUE + 20 : TUE + 1);
      await prisma.conceptMemory.updateMany({ where: { userId, unitId: factId }, data: { lastForm: "closed", lastCorrect: verdict === "correct", lastReviewAt: NOW, ladderDueDate: next, nextReviewDate: next,
        ...(verdict === "correct" ? { stability: 26, reps: 4 } : { stability: 5, lapses: 1, phase: "relearn" }) } });
    };
    const right = capped[0].item.unitId as string, missed = capped[1].item.unitId as string;
    await tap(right, "correct");
    await tap(missed, "wrong");
    const after = new Map((await facts()).map((s) => [s.item.unitId as string, s.item]));
    check("a tick answered right settles its fact for today — the plan asks it no second time; a missed one comes back typed, as relearn",
      !after.has(right) && after.size === N - 1 && after.get(missed)?.kind === "relearn" && after.get(missed)?.form !== "closed" && after.get(missed)?.form !== "statement",
      { right: after.get(right) ?? null, missed: after.get(missed) ?? null, slots: after.size });

    // §2 an upload's depth-4 slots
    console.log("§2 an upload's depth-4 slots");
    const slots = async (rows: { teil: number; mix: Record<string, number>; confirmed: boolean }[]) => {
      const u = await prisma.user.create({ data: { email: `exam-format-${Math.random().toString(36).slice(2)}@example.test` } });
      await prisma.appConfig.create({ data: { userId: u.id, conceptEngine: "team" } });
      for (const r of rows) {
        await prisma.conceptModuleProfile.create({ data: { userId: u.id, semester: 3, subjectMain: "Statistik II", moduleCode: "M5", teil: r.teil, formatMix: JSON.stringify(r.mix), confirmedAt: r.confirmed ? new Date(AT) : null } });
      }
      return (await uploadCapsFor(u.id, "Statistik II", NOW, 30)).fullSlots;
    };
    const none = await slots([]);
    check("no profile, his base week and no exam date: 2 depth-4 slots", none === 2, none);
    check("a confirmed 100 % single-choice exam: none — its Kern stop at depth 3", (await slots([{ teil: 0, mix: { sc: 100 }, confirmed: true }])) === 0);
    check("half ticked, half open: 1; statements count as ticked too", (await slots([{ teil: 0, mix: { sc: 50, open_short: 50 }, confirmed: true }])) === 1 &&
      (await slots([{ teil: 0, mix: { statement: 60, kprim: 40 }, confirmed: true }])) === 0);
    check("an unconfirmed profile changes nothing", (await slots([{ teil: 0, mix: { sc: 100 }, confirmed: false }])) === 2);
    check("Teil I ticked, Teil II open: the more open one keeps the slots", (await slots([{ teil: 1, mix: { sc: 100 }, confirmed: true }, { teil: 2, mix: { open_long: 100 }, confirmed: true }])) === 2);
    check("an unreadable mix counts as unknown", (await slots([{ teil: 0, mix: {}, confirmed: true }])) === 2);

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall exam-format checks passed");
}

main().catch((e) => { console.error(e); process.exit(1); });
