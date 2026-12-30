// @suite conceptattempts
// Konzept-Lernen team engine — a card standing in for a Kern's dead core item (P9h2, call 1) on a database: an answer and its void move both rows.
/*
 * DB-backed like tests/test-concept-attempts.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics fixtures (root rule 12). Run 7's ART lost its core item twice (R23, R31) while L41, a forward on
 * its first core fact, was live; booked as the core row's stand-in (`src/lib/team/team-item-standin.ts › bookCoreStandIn`), the
 * card carries the Kern in `targets.cores`. Pinned here (ORCHESTRATOR-NOTES „Orchestrator decisions on the seventh run
 * (2026-10-03) → P9h2“, call 1, spec § 3 (c)): its graded answer signals its fact row first and the core row after
 * (`concept-memory-events.ts › unitRefsOf`) and moves both — the core row as a core review (`lastForm` core) —, and voiding
 * that answer revises both (`concept-memory-replay.ts › reviseAttemptSignal` loops over every ref); an unbooked card on another
 * fact moves its own row only.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-attempts-p9h2-test-"));
  const dbUrl = `file:${path.join(dir, "attempts.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const grade = await import("../src/lib/concepts/concept-attempt-grade");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");

    const NOW = new Date("2026-10-14T08:00:00Z"); // Wednesday 10:00 Berlin, term
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const at = (min: number) => new Date(NOW.getTime() + min * 60_000);
    const user = await prisma.user.create({ data: { email: "standin@example.test" } });
    const userId = user.id;
    await prisma.appConfig.create({ data: { userId, language: "german" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-standin", ...MOD, title: "Varianzanalyse", lane: "team", discipline: "statistics", createdAt: at(-9000) } });
    const unit = (handle: string, name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId, lectureId: lecture.id, ...MOD, handle, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", ...extra },
    });
    const kern = await unit("K1", "Varianzanalyse", { kern: true, cardKind: "Method" });
    const other = await unit("K2", "Standardfehler");
    const fact = (conceptId: string, handle: string, subject: string, value: string) => prisma.conceptFact.create({
      data: { userId, conceptId, lectureId: lecture.id, moduleCode: "M5", handle, type: "definition", facet: "definition", tier: "T1", subject, value, keySlot: "subject",
        text: `${subject}: ${value}`, anchor: `${subject} ist ${value}`, page: 4, status: "verified", verifiedBy: "flash" },
    });
    const fDef = await fact(kern.id, "F1", "Varianzanalyse", "ein Test für den Vergleich mehrerer Mittelwerte");
    const fSe = await fact(other.id, "F2", "Standardfehler", "die Streuung des Mittelwerts über Stichproben");
    const row = (conceptId: string, unitKind: string, unitId: string) => prisma.conceptMemory.create({
      data: { userId, conceptId, lectureId: lecture.id, ...MOD, unitKind, unitId, tier: "T1", phase: "review", stability: 4, reps: 2, lastReviewAt: at(-6 * 1440), lastForm: "reverse", lastCorrect: true },
    });
    await Promise.all([row(kern.id, "fact", fDef.id), row(kern.id, "core", kern.id), row(other.id, "fact", fSe.id)]);
    const cue = (conceptId: string, factId: string, label: string, cores: string[]) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId, family: "reverse_cue", form: "reverse", lane: "breadth", text: `Wie heißt ${label}?`, status: "live",
        secret: JSON.stringify({ family: "reverse_cue", key: { label, ownerId: factId, slotType: "term", accept: [{ form: label, origin: "key" }], pending: [] } }),
        targets: JSON.stringify({ facts: [factId], sets: [], cores, procedures: [], edges: [], primary: { kind: "fact", id: factId } }), dedupeKey: `q:reverse:${factId}:T-q` },
    });
    const booked = await cue(kern.id, fDef.id, "Varianzanalyse", [kern.id]);
    const plain = await cue(other.id, fSe.id, "Standardfehler", []);
    const answer = (itemId: string, n: number) => prisma.conceptAttempt.create({
      data: { userId, itemId, clientAttemptId: `c${n}`, studyDay: TODAY, submittedAt: at(n), status: "graded", grader: "code", verdict: "correct", climbContext: "spaced", confidence: "sure", answerText: "x" },
    });
    const rows = async () => new Map((await prisma.conceptMemory.findMany({ where: { userId } })).map((r) => [`${r.unitKind}:${r.unitId}`, r]));
    const FACT = `fact:${fDef.id}`, CORE = `core:${kern.id}`, OTHER = `fact:${fSe.id}`;

    console.log("P9h2 — an answer to a card standing in for the core, and its void, move the fact row and the core row");
    const r0 = await rows();
    const a = await answer(booked.id, 1);
    const res = await grade.emitSignal(userId, a.id);
    const r1 = await rows();
    check("its signal names the card's fact row first, then the core row; both are reviewed (grow)",
      !!res?.applied && JSON.stringify(res.units.map((u) => `${u.kind}:${u.id}`)) === JSON.stringify([FACT, CORE]) && res.units.every((u) => u.outcome === "grow"), res?.units);
    check("…both rows moved: reviewed today, one more rep; the core row as a core review (lastForm core), the fact row as its card's form",
      [FACT, CORE].every((k) => r1.get(k)!.version === r0.get(k)!.version + 1 && r1.get(k)!.reps === 3 && studyDayNumber(r1.get(k)!.lastReviewAt!) === TODAY)
      && r1.get(CORE)!.lastForm === "core" && r1.get(FACT)!.lastForm === "reverse" && r1.get(OTHER)!.version === r0.get(OTHER)!.version,
      [...r1.values()].map((r) => [r.unitKind, r.version, r.reps, r.lastForm]));
    await grade.voidAttempt(userId, await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: a.id } }));
    const r2 = await rows();
    check("its void revises both rows (the replay over every ref): each written again, neither keeps the voided review",
      [FACT, CORE].every((k) => r2.get(k)!.version > r1.get(k)!.version && r2.get(k)!.reps !== 3) && r2.get(OTHER)!.version === r0.get(OTHER)!.version,
      [...r2.values()].map((r) => [r.unitKind, r.version, r.reps, r.lastForm]));
    const b = await answer(plain.id, 2);
    const resB = await grade.emitSignal(userId, b.id);
    const r3 = await rows();
    check("an unbooked card on another fact moves its own row only (counterpart)",
      JSON.stringify(resB?.units.map((u) => `${u.kind}:${u.id}`)) === JSON.stringify([OTHER]) && r3.get(OTHER)!.version === r2.get(OTHER)!.version + 1
      && r3.get(CORE)!.version === r2.get(CORE)!.version && r3.get(FACT)!.version === r2.get(FACT)!.version);
  } finally {
    const { prisma } = await import("../src/lib/db");
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall conceptattempts checks passed (P9h2)");
}
main().catch((err) => { console.error(err); process.exit(1); });
