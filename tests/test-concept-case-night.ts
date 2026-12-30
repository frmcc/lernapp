// @suite teamnight
// Konzept-Lernen team engine — „Fall zum Ankreuzen“: the night's code step, „Frage melden“ on a twin and `plan_night`, on a real database (owner, 2026-11-24).
/*
 * DB-backed like tests/test-team-night.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every instant
 * passed in; statistics fixtures (root rule 12). The pure rules: tests/test-concept-case-twin.ts; the plan and a Runde:
 * tests/test-concept-case-ticks.ts. Pinned here:
 * §1 `concept-case-twin-store.ts › refreshCaseTwins` — twins only in a module whose CONFIRMED profile ticks and that is
 *    neither paused nor past; one per live vignette with two partner concepts (the rule-out partner, his confusions, the
 *    edges); idempotent; a twin whose source is no longer live or whose option concept merged is retired, and written anew
 *    once it can be derived again; a sound `stale` twin goes live by code, and `team-night-upkeep.ts › staleItems` never
 *    sends one to a model.
 * §2 `concept-case-report.ts › reportItemOrTwin` — a reported twin is retired at once: no reverify run, no task, his answer
 *    void, out of the queue, a resolved flag, never derived again, the source deep item untouched; any other item is
 *    reported as before.
 * §3 `team-night.ts › planNightModule` runs the step (0 calls) before its day plan and names its counts.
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
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-case-night-test-"));
  const dbUrl = `file:${path.join(dir, "case.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const { refreshCaseTwins } = await import("../src/lib/concepts/concept-case-twin-store");
    const { reportItemOrTwin } = await import("../src/lib/concepts/concept-case-report");
    const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
    const { startRunde } = await import("../src/lib/concepts/concept-runde-store");
    const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
    const N = await import("../src/lib/team/team-night");
    const A = await import("../src/lib/team/team-night-authoring");
    const U = await import("../src/lib/team/team-night-upkeep");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const Q = await import("../src/lib/concepts/concept-team-queue");
    const { CONCEPT_POLICY: P } = await import("../src/lib/concepts/concept-policy");
    const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    type Secret = Extract<import("../src/lib/concepts/concept-item-types").ItemSecret, { family: "case_choice" }>;
    type Mod = import("../src/lib/concepts/concept-team-types").CodeTaskModule<unknown>;

    const TUE = dayOfIso("2026-11-10"), WED = TUE + 1, date = (day: number) => berlinDateOfDay(day);
    const at = (day: number, hour = 10) => new Date(date(day).getTime() + hour * 3_600_000);
    const NOW = at(TUE), AT = new Date("2026-10-20T08:00:00.000Z");
    const STAT2 = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    let seq = 0;

    async function account(tag: string, scope: Record<string, unknown> | null = null) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      const userId = user.id;
      await prisma.appConfig.create({ data: { userId, conceptEngine: "team", language: "german", conceptT1Only: scope ? JSON.stringify(scope) : null } });
      /** A module: its lecture, an exam `examIn` days from Tuesday (null: none), a profile (confirmed unless told), partner concepts. */
      async function module(mod: typeof STAT2, o: { examIn?: number | null; mix?: Record<string, number>; confirmed?: boolean; partners?: string[] } = {}) {
        const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}-${++seq}`, ...mod, title: "Schätzen und Testen", lane: "team", createdAt: date(TUE - 40) } });
        const exam = o.examIn === null ? null : await prisma.exam.create({ data: { userId, semester: mod.semester, subjectMain: mod.subjectMain, label: "Klausur", date: date(TUE + (o.examIn ?? 5)) } });
        await prisma.conceptModuleProfile.create({ data: { userId, ...mod, teil: 0, examId: exam?.id ?? null, formatMix: JSON.stringify(o.mix ?? { sc: 100 }), confirmedAt: o.confirmed === false ? null : AT } });
        const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
          data: { userId, lectureId: lecture.id, ...mod, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built", ...extra },
        });
        const partners: { id: string }[] = [];
        for (const name of o.partners ?? ["Konfidenzintervall", "Messfehler", "Stichprobenumfang"]) partners.push(await concept(name));
        const item = (conceptId: string, family: string, form: string, secret: object, facts: string[], extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
          data: { userId, ...mod, lectureId: lecture.id, conceptId, family, form, lane: family === "deep" ? "depth" : "breadth", text: "Was beschreibt diese Kenngröße? Ein Satz.", secret: JSON.stringify(secret),
            targets: JSON.stringify({ facts, sets: [], cores: [conceptId], procedures: [], edges: [], primary: { kind: "core", id: conceptId } }), dedupeKey: `k${++seq}`, status: "live", ...extra },
        });
        /** A Kern at depth 3 with a due core last asked quick, a core recall produced once, a live vignette, and edges to
         *  the partners at `edges` (indices; default all). */
        async function kern(name: string, o2: { edges?: number[]; ruleOut?: string | null; vignette?: Record<string, unknown> } = {}) {
          const k = await concept(name, { kern: true, depth: 3, depthPasses: 1, depthLastPassAt: date(TUE - 30), depthLastDeepAt: date(TUE - 30), depthLastForm: "vignette" });
          const f = await prisma.conceptFact.create({
            data: { userId, conceptId: k.id, lectureId: lecture.id, moduleCode: mod.moduleCode, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject: name, value: "die Streuung der Gruppenmittel",
              text: `${name}: die Streuung der Gruppenmittel`, anchor: `${name} – die Streuung der Gruppenmittel`, page: 7, status: "verified" },
          });
          await prisma.conceptMemory.create({
            data: { userId, conceptId: k.id, lectureId: lecture.id, ...mod, unitKind: "core", unitId: k.id, tier: "T1", phase: "review", stability: 20, reps: 3, lastReviewAt: at(TUE - 20),
              lastForm: "core", lastCorrect: true, ladderDueDate: date(TUE), nextReviewDate: date(TUE) },
          });
          const core = await item(k.id, "forward_cue", "core", { family: "forward_cue", elements: [{ id: "E1", text: "die Streuung der Gruppenmittel", factIds: [f.id], core: true, kind: "fact" }] }, [f.id]);
          await prisma.conceptAttempt.create({ data: { userId, itemId: core.id, clientAttemptId: `a${++seq}`, studyDay: TUE - 20, formKey: "core", answerText: "die Streuung", submittedAt: date(TUE - 20), status: "graded", grader: "micro", verdict: "correct" } });
          const vignette = await item(k.id, "deep", "vignette", { family: "deep", ruleOut: o2.ruleOut ?? null, elements: [{ id: "E1", text: `Zuordnung: ${name}`, factIds: [f.id], core: true, kind: "assign" }] }, [f.id],
            { depth: 3, cardKind: "Definition", text: `Fall ${name.slice(-2)}: In 40 gleich großen Gruppen liegen die Gruppenmittel eng beieinander. Welche Kenngröße beschreibt, wie genau ein Gruppenmittel den wahren Wert trifft?`, ...o2.vignette });
          for (const i of o2.edges ?? partners.map((_, n) => n)) await prisma.conceptEdge.create({ data: { userId, fromId: i % 2 ? partners[i].id : k.id, toId: i % 2 ? k.id : partners[i].id, type: i % 2 ? "RIVAL_OF" : "CONFUSED_WITH", basis: "builder", status: "active", origin: "builder" } });
          return { id: k.id, name, core, vignette };
        }
        return { lecture, exam, partners, concept, item, kern };
      }
      const twin = async (k: { vignette: { id: string } }) => prisma.conceptItem.findFirst({ where: { userId, dedupeKey: `case:${k.vignette.id}` } });
      const options = async (k: { vignette: { id: string } }) => (JSON.parse((await twin(k))?.secret ?? "{}") as Partial<Secret>).options?.map((o) => o.text) ?? [];
      return { userId, module, twin, options };
    }

    // §1 the night's step
    console.log("§1 refreshCaseTwins");
    {
      const scope = { "3|Methodenlehre": { on: false, at: null, paused: true, pausedAt: AT.toISOString() } };
      const w = await account("case-step", scope);
      const m = await w.module(STAT2);
      const k1 = await m.kern("Standardfehler K1"), k2 = await m.kern("Standardfehler K2", { edges: [0, 1] }), k3 = await m.kern("Standardfehler K3", { edges: [0] });
      const k4 = await m.kern("Standardfehler K4", { vignette: { holdout: true } }), k6 = await m.kern("Standardfehler K6", { edges: [0, 2] });
      const k5 = await m.kern("Standardfehler K5", { edges: [0, 1], ruleOut: m.partners[2].id });
      const k5deep = await prisma.conceptItem.findUniqueOrThrow({ where: { id: k5.vignette.id } });
      for (const [n, id] of [[1, m.partners[1].id], [2, m.partners[1].id]] as const) await prisma.conceptAttempt.create({ data: { userId: w.userId, itemId: k5deep.id, clientAttemptId: `c${n}-${++seq}`, studyDay: TUE - 5, submittedAt: at(TUE - 5), status: "graded", grader: "deep", verdict: "fail", confusedWith: id } });
      const unconfirmed = await (await w.module({ semester: 3, subjectMain: "Testtheorie", moduleCode: "M6" }, { confirmed: false })).kern("Reliabilität U1");
      const open = await (await w.module({ semester: 3, subjectMain: "Forschungsmethoden", moduleCode: "M7" }, { mix: { open_short: 60, case: 40 } })).kern("Validität O1");
      const paused = await (await w.module({ semester: 3, subjectMain: "Methodenlehre", moduleCode: "M8" })).kern("Operationalisierung P1");
      const past = await (await w.module({ semester: 2, subjectMain: "Statistik I", moduleCode: "M2" }, { examIn: -10 })).kern("Median V1");

      const first = await refreshCaseTwins(w.userId, TUE);
      const rows = await prisma.conceptItem.findMany({ where: { userId: w.userId, family: "case_choice" }, orderBy: { id: "asc" } });
      check("one twin per live vignette with two partner concepts, in the module whose confirmed profile ticks: K1, K2, K5, K6 — not K3 (one partner), not K4 (held out)",
        eq(first, { created: 4, revived: 0, retired: 0, restored: 0 }) && rows.length === 4 && !!(await w.twin(k1)) && !!(await w.twin(k2)) && !!(await w.twin(k5)) && !!(await w.twin(k6)) &&
        !(await w.twin(k3)) && !(await w.twin(k4)), { first, rows: rows.length });
      check("none in a module with an unconfirmed profile, a confirmed closed share of 0, a paused or a past module",
        !(await w.twin(unconfirmed)) && !(await w.twin(open)) && !(await w.twin(paused)) && !(await w.twin(past)));
      const t1 = (await w.twin(k1))!;
      check("the row: existing columns only — family, form, live, exam format, the source's module, lecture, concept, depth, KIND and text; code its author",
        eq([t1.family, t1.form, t1.status, t1.holdout, t1.examFormat, t1.lane, t1.depth, t1.cardKind, t1.authorRole, t1.subjectMain, t1.moduleCode, t1.conceptId, t1.legacyQuestionId],
          ["case_choice", "case", "live", false, "sc", "breadth", 3, "Definition", "code", "Statistik II", "M5", k1.id, null]) &&
        t1.text === (await prisma.conceptItem.findUniqueOrThrow({ where: { id: k1.vignette.id } })).text && t1.lectureId === m.lecture.id);
      check("edges of both types and either direction give the partners, by name", eq(await w.options(k1), ["Standardfehler K1", "Konfidenzintervall", "Messfehler", "Stichprobenumfang"]));
      check("the rule-out partner first, then the concept his graded answers confused it with, then the edges", eq(await w.options(k5), ["Standardfehler K5", "Stichprobenumfang", "Messfehler", "Konfidenzintervall"]));
      const again = await refreshCaseTwins(w.userId, TUE);
      check("idempotent: a second night writes nothing, every row as it was", eq(again, { created: 0, revived: 0, retired: 0, restored: 0 }) &&
        eq(await prisma.conceptItem.findMany({ where: { userId: w.userId, family: "case_choice" }, orderBy: { id: "asc" } }), rows));

      // the source no longer live → retired; live again → written anew
      await prisma.conceptItem.update({ where: { id: k1.vignette.id }, data: { status: "stale" } });
      const offNight = await refreshCaseTwins(w.userId, TUE, { ...P.format, caseTicks: false });
      check("the lever off: nothing is read or written (the twin of a stale source stays as it is)", eq(offNight, { created: 0, revived: 0, retired: 0, restored: 0 }) && (await w.twin(k1))?.status === "live");
      const gone = await refreshCaseTwins(w.userId, TUE);
      check("a twin whose source is no longer live is retired, with code's reason", eq(gone, { created: 0, revived: 0, retired: 1, restored: 0 }) &&
        eq([(await w.twin(k1))?.status, (await w.twin(k1))?.rejectReason], ["retired", "case: source no longer live"]));
      await prisma.conceptItem.update({ where: { id: k1.vignette.id }, data: { status: "live" } });
      const back = await refreshCaseTwins(w.userId, TUE);
      check("…and written anew once its source is live again — the same row, live", eq(back, { created: 0, revived: 1, retired: 0, restored: 0 }) &&
        eq([(await w.twin(k1))?.id, (await w.twin(k1))?.status, (await w.twin(k1))?.rejectReason], [t1.id, "live", null]));

      // a sound twin a revised fact left stale: code brings it back; the night's model re-check never sees it
      await prisma.conceptItem.update({ where: { id: t1.id }, data: { status: "stale" } });
      const upkeep = await U.staleItems(w.userId, new A.NightBudget(20));
      check("the night's stale re-check never takes a twin (no task, not retired)", upkeep.tasks.length === 0 && upkeep.retired === 0 && (await w.twin(k1))?.status === "stale");
      check("a sound stale twin goes live again by code", eq(await refreshCaseTwins(w.userId, TUE), { created: 0, revived: 0, retired: 0, restored: 1 }) && (await w.twin(k1))?.status === "live");

      // an option concept merged: K1 (three partners) is derived anew with two, K6 (two partners) stays retired
      await prisma.concept.update({ where: { id: m.partners[2].id }, data: { mergedIntoId: m.partners[0].id } });
      const merged = await refreshCaseTwins(w.userId, TUE);
      check("a twin with a merged option concept is retired; with two partners left it is derived anew, with one it stays retired",
        eq(merged, { created: 0, revived: 2, retired: 3, restored: 0 }) && eq(await w.options(k1), ["Standardfehler K1", "Konfidenzintervall", "Messfehler"]) && (await w.twin(k1))?.status === "live" &&
        eq(await w.options(k5), ["Standardfehler K5", "Messfehler", "Konfidenzintervall"]) &&
        eq([(await w.twin(k6))?.status, (await w.twin(k6))?.rejectReason], ["retired", "case: option concept gone or merged"]) && (await w.twin(k2))?.status === "live", merged);
      await prisma.appConfig.update({ where: { userId: w.userId }, data: { conceptT1Only: null } });
      check("the module taken off its pause: its twin is derived", (await refreshCaseTwins(w.userId, TUE)).created === 1 && (await w.twin(paused))?.status === "live");
    }

    // §2 „Frage melden“ on a twin
    console.log("§2 reportItemOrTwin");
    {
      const w = await account("case-report");
      const m = await w.module(STAT2);
      const k1 = await m.kern("Standardfehler R1"), k2 = await m.kern("Standardfehler R2");
      await refreshCaseTwins(w.userId, TUE);
      const t1 = (await w.twin(k1))!, t2 = (await w.twin(k2))!;
      const plan = await fetchDayPlan(w.userId, NOW, { view: false });
      const runde = await startRunde(w.userId, plan.rounds[0].key, NOW);
      if (!runde || !runde.queue.includes(t1.id) || !runde.queue.includes(t2.id)) throw new Error("no Runde with the twins");
      const v2 = runde.items.find((i) => i.id === t2.id)!;
      const tap = await recordAttempt(w.userId, runde.id, { itemId: t2.id, clientAttemptId: "tap-r2", choice: v2.options?.find((o) => o.text === k2.name)?.key, confidence: null, guessed: false, dontKnow: false, answerMs: 8_000 }, NOW);
      if (!tap.ok) throw new Error("tap refused");

      const r1 = await reportItemOrTwin(w.userId, t1.id, { reason: "ambiguous", note: "  zwei Antworten passen  " }, NOW);
      const flag1 = await prisma.conceptItemFlag.findFirst({ where: { userId: w.userId, itemId: t1.id } });
      check("„Melden & überspringen“ on a twin: retired at once, out of the queue, nothing to kick",
        r1.ok && r1.voided && r1.enqueued === false && !!r1.queue && !r1.queue.includes(t1.id) &&
        eq([(await w.twin(k1))?.status, (await w.twin(k1))?.reportCount, (await w.twin(k1))?.rejectReason], ["retired", 1, "report: ambiguous"]), r1);
      check("his reason and note are kept on a flag that is already resolved", eq([flag1?.kind, flag1?.reason, flag1?.note, flag1?.status, flag1?.taskIds, flag1?.resolution], ["report", "ambiguous", "zwei Antworten passen", "resolved", "[]", JSON.stringify({ result: "retired", by: "code" })]) && !!flag1?.resolvedAt);
      const r2 = await reportItemOrTwin(w.userId, t2.id, { reason: "slide_differs", attemptId: tap.response.attempt.id }, NOW);
      const voided = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: tap.response.attempt.id } });
      check("after answering: his answer is void; „Folie sagt etwas anderes“ on a twin suspends no fact", r2.ok && voided.status === "void" && (await w.twin(k2))?.status === "retired" &&
        (await prisma.conceptFact.count({ where: { userId: w.userId, status: "suspended" } })) === 0 && (await prisma.conceptItem.count({ where: { userId: w.userId, status: { in: ["suspended", "reported"] } } })) === 0);
      check("no reverify run, no task — no model re-checks a twin and no author rewrites one", (await prisma.conceptRun.count({ where: { userId: w.userId } })) === 0 && (await prisma.conceptTask.count({ where: { userId: w.userId } })) === 0);
      check("the deep items the twins came from are untouched", (await prisma.conceptItem.count({ where: { userId: w.userId, id: { in: [k1.vignette.id, k2.vignette.id] }, status: "live", reportCount: 0 } })) === 2);
      check("a reported twin is never derived again", eq(await refreshCaseTwins(w.userId, TUE), { created: 0, revived: 0, retired: 0, restored: 0 }) && (await w.twin(k1))?.status === "retired");
      const r3 = await reportItemOrTwin(w.userId, k1.core.id, { reason: "unclear" }, NOW);
      check("any other item is reported as before: `reported`, its re-check enqueued", r3.ok && r3.enqueued === true &&
        (await prisma.conceptItem.findUniqueOrThrow({ where: { id: k1.core.id } })).status === "reported" && (await prisma.conceptRun.count({ where: { userId: w.userId, kind: "reverify" } })) === 1);
      const r4 = await reportItemOrTwin(w.userId, "no-such-item", { reason: "other" }, NOW);
      check("an unknown or foreign item answers 404", !r4.ok && r4.status === 404);
    }

    // §3 plan_night
    console.log("§3 plan_night runs the step");
    {
      const w = await account("case-night");
      const m = await w.module(STAT2);
      const k1 = await m.kern("Standardfehler N1"), k2 = await m.kern("Standardfehler N2"), k3 = await m.kern("Standardfehler N3", { edges: [1] });
      const now = at(TUE, 22);
      const night = await runs.ensureNightRun(w.userId, isoOfDay(WED), at(WED, 2), now);
      const row = await prisma.conceptTask.findFirstOrThrow({ where: { runId: night.id, key: "plan_night" } });
      const run = (await runs.readRun(night.id))!;
      const out = await (N.planNightModule as Mod).run({ userId: w.userId, language: run.language, now, run, served: null, taskId: row.id, warn: () => {} }, (await Q.readTask(row.id))!);
      const ids = [(await w.twin(k1))?.id, (await w.twin(k2))?.id];
      check("the night derives the twins by code and names its counts", out.status === "done" && eq([out.commits?.caseTwins, out.commits?.caseRetired, out.commits?.caseRestored], [2, 0, 0]) &&
        ids.every((id) => !!id) && !(await w.twin(k3)), out.commits);
      const names = (id: string) => out.followUps.filter((t) => JSON.stringify(t.input).includes(id)).map((t) => t.role);
      check("no follow-up names a twin or asks for a deep item of a Kern whose refresh is ticked tomorrow — the Kern without a twin still gets its exam-format deep item written",
        ids.every((id) => names(id as string).length === 0) && names(k1.id).length === 0 && names(k2.id).length === 0 && eq(names(k3.id), ["author_depth"]), out.followUps.map((t) => [t.role, t.key]));
    }

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall case-night checks passed");
}

main().catch((e) => { console.error(e); process.exit(1); });
