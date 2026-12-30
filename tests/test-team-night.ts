// @suite teamnight
// Konzept-Lernen team engine P9 — the night run and `resolve` on a database (team-night*.ts, team-resolve*.ts).
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call: the checks' replies
 * are written onto their tasks as the executor would store them); every instant passed in;
 * statistics fixtures (root rule 12). §1 pure rules · §2 plan_night from tomorrow's plan · §3 the key
 * re-check batch · §4 resolve: key · §5 reports and stale items · §6 chronic debt · §7 relearn ·
 * §8 knowledge retries · §9 the call budget and the night at budget · §10 appeal patches · §11 [P9h2 review] a
 * retired core stand-in is re-booked (`team-item-standin.ts › rebookStandIns`, P9H2-COR-7) · §12 [owner, 2026-11-01] with
 * his „Stimmt“ off the night confirms figure facts (`concept-tracking.ts › trustFigureFacts`) before its needs. The fact
 * re-checks' replies go through the registry's real verifier parser (call-local claim keys C1…).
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
const HOUR = 3_600_000;
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-night-test-"));
  const dbUrl = `file:${path.join(dir, "night.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const N = await import("../src/lib/team/team-night");
    const A = await import("../src/lib/team/team-night-authoring");
    const U = await import("../src/lib/team/team-night-upkeep");
    const R = await import("../src/lib/team/team-resolve");
    const F = await import("../src/lib/team/team-resolve-facts");
    const P = await import("../src/lib/team/team-resolve-appeal");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const Q = await import("../src/lib/concepts/concept-team-queue");
    const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    const { endRunde } = await import("../src/lib/concepts/concept-runde-store");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    type Mod = import("../src/lib/concepts/concept-team-types").CodeTaskModule<unknown>;
    type Plan = import("../src/lib/concepts/concept-minutes").MinutePlan;
    type Slot = import("../src/lib/concepts/concept-plan-candidates").PlanSlot;
    type Demand = import("../src/lib/concepts/concept-rounds").AuthoringDemand;
    type Attempt = Awaited<ReturnType<typeof prisma.conceptAttempt.create>>;

    const TUE = dayOfIso("2026-11-10"), WED = TUE + 1, DAY = isoOfDay(WED);
    const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
    const date = (day: number) => berlinDateOfDay(day);
    const NOW = at(TUE, 22);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const PAGE3 = "Streuungsmaße\nDie Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\nDie Spannweite ist die Differenz aus Maximum und Minimum.";
    let seq = 0;

    /** One account with a statistics lecture, its slide page 3 and helpers (default calendar: Mon–Sat 120). */
    async function world(tag: string) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      const userId = user.id, uploadId = `up-${tag}`;
      await prisma.appConfig.create({ data: { userId, conceptEngine: "team", language: "german" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId, ...MOD, title: "Streuungsmaße", lane: "team", buildState: "ready", createdAt: at(TUE - 14) } });
      const source = await prisma.conceptSource.create({ data: { userId, uploadId, ordinal: 0, name: "vl3.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 4, semester: 3, subjectMain: "Statistik II", sha256: tag } });
      await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId, page: 3, title: "Streuungsmaße", text: PAGE3, words: 20 } });
      const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
        data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built", ...extra },
      });
      const fact = (conceptId: string, subject: string, value: string, extra: Record<string, unknown> = {}) => prisma.conceptFact.create({
        data: { userId, conceptId, lectureId: lecture.id, moduleCode: "M5", sourceId: source.id, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
          subject, relation: "ist", value, keySlot: "subject", text: `${subject} ist ${value}`, anchor: `Die ${subject} ist ${value}`, page: 3, status: "verified", verifiedBy: "flash", ...extra },
      });
      const memory = (conceptId: string, unitKind: string, unitId: string, extra: Record<string, unknown> = {}) => prisma.conceptMemory.create({
        data: { userId, conceptId, lectureId: lecture.id, ...MOD, unitKind, unitId, tier: "T1", phase: "review", stability: 20, reps: 3, lastReviewAt: at(TUE - 10),
          lastForm: "reverse", lastCorrect: true, ladderDueDate: date(TUE), nextReviewDate: date(TUE), ...extra },
      });
      const item = (conceptId: string, family: string, secret: object, targets: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId, family, lane: family === "deep" || family === "chain" ? "depth" : "breadth", text: "Wie heißt die mittlere quadrierte Abweichung?",
          secret: JSON.stringify(secret), targets: JSON.stringify({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...targets }), dedupeKey: `k${++seq}`, status: "live", ...extra },
      });
      const cue = (conceptId: string, factId: string, label: string, extra: Record<string, unknown> = {}) =>
        item(conceptId, "reverse_cue", { family: "reverse_cue", key: { label, ownerId: factId, accept: [{ form: label, origin: "key" }], pending: [] } }, { facts: [factId], primary: { kind: "fact", id: factId } }, extra);
      const attempt = (itemId: string, extra: Record<string, unknown> = {}) => prisma.conceptAttempt.create({
        data: { userId, itemId, clientAttemptId: `c${++seq}`, studyDay: TUE, submittedAt: at(TUE, 18), status: "graded", verdict: "wrong", answerText: "Spannweite", ...extra },
      });
      const night = async (now = NOW) => runs.ensureNightRun(userId, DAY, at(WED, 2), now);
      return { userId, uploadId, lecture, source, concept, fact, memory, item, cue, attempt, night };
    }
    const ctxOf = async (runId: string, taskId: string, now: Date) => {
      const run = (await runs.readRun(runId))!;
      return { userId: run.userId, language: run.language, now, run, served: null, taskId, warn: () => {} };
    };
    /** A code task run the way the executor runs one: the module, its follow-ups enqueued, done, recount. */
    async function runCode(mod: Mod, runId: string, key: string, now = NOW) {
      const row = await prisma.conceptTask.findFirstOrThrow({ where: { runId, key } });
      const out = await mod.run(await ctxOf(runId, row.id, now), (await Q.readTask(row.id))!);
      if (out.followUps.length) await Q.enqueueTasks({ id: runId, userId: row.userId }, out.followUps, now);
      await prisma.conceptTask.update({ where: { id: row.id }, data: { status: "done", finishedAt: now, reducedAt: now } });
      await Q.refreshReadiness(runId, now);
      return out;
    }
    const tasksOf = (runId: string) => prisma.conceptTask.findMany({ where: { runId }, orderBy: { createdAt: "asc" } });
    const input = <T,>(t: { input: string }) => JSON.parse(t.input) as T;
    /** The reply a check task stored: done, with its parse (a verifier's verdicts). */
    const answered = (id: string, parsed: unknown, now = NOW) => prisma.conceptTask.update({ where: { id }, data: { status: "done", finishedAt: now, reducedAt: now, parsed: JSON.stringify(parsed) } });
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    /** A fact re-check answered as a model writes it: VERDICT blocks under the task's claim keys, read by
     *  the registry's verifier parser (a fact id as KEY would be dropped — P9-C01), stored as its parse. */
    const verdictsFor = async (taskId: string, rows: [factId: string, verdict: string, quote: string, why?: string][], now = NOW) => {
      const t = (await Q.readTask(taskId))!;
      const claims = (t.input as { claims: { key: string; factId?: string }[] }).claims;
      const raw = rows.map(([factId, verdict, quote, why]) => ["===VERDICT_START===", `KEY: ${claims.find((c) => c.factId === factId)?.key ?? factId}`, `VERDICT: ${verdict}`,
        `QUOTE: ${quote === "-" ? "-" : `„${quote}“`}`, "MISSING: -", `WHY: ${why ?? "-"}`, "===VERDICT_END==="].join("\n")).join("\n");
      const parsed = TEAM_ROLE_MODULES.verifier.parse(raw, t as never);
      await answered(taskId, parsed.value, now);
      return parsed;
    };

    console.log("§1 pure rules");
    const plan = { planned: [{ key: "fact:f1" }, { key: "core:c1" }, { key: "fact:f5" }], dropped: [{ key: "fact:f2", reason: "no_item" }, { key: "fact:f3", reason: "budget" }] } as unknown as Plan;
    const slots = new Map<string, Slot>(Object.entries({
      "fact:f1": { need: { kind: "quick", factIds: ["f1"] } }, "fact:f2": { need: { kind: "closed", factId: "f2", format: "sc" } }, "fact:f3": { need: { kind: "quick", factIds: ["f3"] } },
      "core:c1": { need: { kind: "deep", conceptId: "c1", depth: 2, form: "contrast", partnerId: null, examFormat: false } }, "fact:f5": { itemId: "i5", need: { kind: "closed", factId: "f5", format: "statement" } },
    }) as [string, Slot][]);
    const demand = { deep: [{ conceptId: "c1", depth: 2, forms: ["own_example"], partnerId: null, examFormat: false, nonPromoting: false, dueDay: WED }], discrimination: [{ conceptId: "c1", partnerId: "c2" }],
      closed: [{ unitId: "f2", format: "sc" as const, count: 1 }], quick: [{ lectureId: "L", factIds: ["f4"], setIds: ["s1"] }], holdout: [] } as Demand;
    const needs = A.nightNeeds(plan, slots, demand);
    check("needs: planned slots and no_item drops, never a budget drop; one per concept × depth and fact × format; demand unioned",
      eq(needs.quick, { factIds: ["f1", "f4"], setIds: ["s1"], coreIds: [] }) && needs.deep.length === 1 && needs.deep[0].form === "contrast"
      && eq(needs.closed.map((c) => `${c.factId}|${c.format}`), ["f5|statement", "f2|sc"]) && eq(needs.discrimination, [{ conceptId: "c1", partnerId: "c2" }]), needs);
    check("a served slot's need counts too (a closed need beside its production form)", needs.closed.some((c) => c.factId === "f5"));
    check("slot forms: the asked form, then the KIND's others at that depth, ≤ 3", eq(A.slotForms("Definition", 2, "contrast", new Set()), ["contrast", "own_example"])
      && eq(A.slotForms("Definition", 2, null, new Set()), ["contrast", "own_example"]));
    check("slot forms: design_logic needs a design fact; a route form or a chain comes alone; no unasked chain", eq(A.slotForms("Study", 2, "design_logic", new Set()), ["contrast"])
      && eq(A.slotForms("Study", 2, "design_logic", new Set(["design"])), ["design_logic", "contrast"]) && eq(A.slotForms("Theory", 3, "worked_contrast", new Set()), ["worked_contrast"])
      && eq(A.slotForms("Study", 3, "chain", new Set()), ["chain"]) && !A.slotForms("Study", 3, null, new Set(["design"])).includes("chain"));
    const prof = (mix: object) => ({ id: null, semester: 3, subjectMain: "Statistik II", moduleCode: "M5", teil: 0 as const, examId: null, formatMix: mix, durationMin: null, aids: [],
      literature: { slides: true, chapters: [] }, teilScope: "own" as const, software: null, successorCode: null, hasAltklausur: false, source: null, note: "", confirmedAt: "2026-10-01T00:00:00Z" });
    check("exam format: the largest open share of the mix, a short answer by default", A.examFormatOf(null) === "open_short" && A.examFormatOf(prof({ sc: 40, case: 60 })) === "case"
      && A.examFormatOf(prof({ sc: 100 })) === "open_short");
    const b = new A.NightBudget(5);
    check("the budget: a call that does not fit waits, a cheaper one still may", b.take(3) && !b.take(3) && b.take(2) && b.left === 0);
    check("reverify: a failed item check retires a reported item with its answers, a stale one without",
      eq(R.decideReverify({ reason: "wrong_key", itemOk: false, facts: [true], lastTry: false }), { item: "retire", voidAnswers: true, flag: "resolved" })
      && eq(R.decideReverify({ reason: "stale", itemOk: false, facts: [], lastTry: false }), { item: "retire", voidAnswers: false, flag: "resolved" }));
    check("reverify: sound → reported stays out, stale goes live; a missing check keeps the flag open, the last try dismisses it",
      R.decideReverify({ reason: "leak", itemOk: true, facts: [], lastTry: false }).item === "keep" && R.decideReverify({ reason: "stale", itemOk: true, facts: [], lastTry: false }).item === "live"
      && R.decideReverify({ reason: "leak", itemOk: null, facts: [], lastTry: false }).flag === "open" && R.decideReverify({ reason: "leak", itemOk: null, facts: [], lastTry: true }).flag === "dismissed");
    check("reverify [bug sweep #18]: an item an earlier run retired needs no item check — its facts' answers resolve the flag",
      eq(R.decideReverify({ reason: "slide_differs", itemOk: null, facts: [true], lastTry: false, retired: true }), { item: "retire", voidAnswers: false, flag: "resolved" })
      && R.decideReverify({ reason: "slide_differs", itemOk: null, facts: [null], lastTry: false, retired: true }).flag === "open");
    const ka = { attemptId: "a", itemId: "i", factIds: ["f1", "f2"], itemChecked: true, nights: 0 };
    const fr = (factId: string, result: boolean | null) => ({ factId, result, quote: null, note: null, taskId: "t" });
    check("key checks: the item check, then each fact (trusted → true); both confirm → confirmed, one fails → refuted",
      eq(R.keyChecks(ka, true, new Map([["f1", fr("f1", true)]]), new Set(["f2"])), [true, true, true]) && R.keyVerdict([true, true, true], false) === "confirmed"
      && R.keyVerdict([true, false], false) === "refuted");
    check("key checks: a check still out waits one night, then drops the gate unjudged — only a failed check refutes", R.keyVerdict([true, null], false) === "checking"
      && R.keyVerdict([true, null], true) === "dropped" && R.keyVerdict([true, false], true) === "refuted" && R.KEY_RECHECK_NIGHTS === 2);
    check("PATCH line: the call-local key resolved, the page read, quotes dropped; an unknown key → null",
      eq(P.parsePatchLine('- F2 | TEXT: Varianz ist mittlere Abweichung | ANCHOR: "Die Varianz ist" [S. 3]', { F2: "fx" }), { factId: "fx", text: "Varianz ist mittlere Abweichung", anchor: "Die Varianz ist", page: 3 })
      && P.parsePatchLine("- F9 | TEXT: x | ANCHOR: y", { F2: "fx" }) === null && P.parsePatchLine("PATCH: -", {}) === null);
    const tuple = { subject: "Varianz", relation: "ist", value: "Wurzel der Abweichung", qualifier: "", system: null };
    check("a patch is one slot's edit (value first), never a free rewrite", P.patchedTuple(tuple, "Varianz ist mittlere quadrierte Abweichung")?.slot === "value"
      && P.patchedTuple(tuple, "Median ist Mitte der Werte") === null && P.patchedTuple(tuple, "Varianz ist Wurzel der Abweichung") === null);
    const marks = [{ id: "E1", mark: "absent" }, { id: "E2", mark: "present" }] as never;
    const deepSecret = { family: "deep", ruleOut: null, elements: [{ id: "E1", factIds: ["fw"], core: true, meaning: "" }, { id: "E2", factIds: ["fo"], core: true, meaning: "" }] } as never;
    check("graded against a wrong fact: a keyed item by its key, a deep answer by a missed element citing it", F.gradedAgainst("reverse_cue", null, ["fw"], [], new Set(["fw"]))
      && F.gradedAgainst("deep", deepSecret, [], marks, new Set(["fw"])) && !F.gradedAgainst("deep", deepSecret, [], marks, new Set(["fo"])));
    const chainSecret = { family: "chain", steps: [{ id: "S1", text: "?", elements: [{ id: "E1", factIds: ["fw"], core: true, meaning: "" }] }, { id: "S2", text: "?", elements: [{ id: "E1", factIds: ["fo"], core: true, meaning: "" }] }] } as never;
    const chainMarks = [{ id: "S1:E1", mark: "absent" }, { id: "S2:E1", mark: "present" }] as never;
    check("…and a chain by its step-qualified marks (S1:E1)", F.gradedAgainst("chain", chainSecret, [], chainMarks, new Set(["fw"])) && !F.gradedAgainst("chain", chainSecret, [], chainMarks, new Set(["fo"])));

    console.log("§2 plan_night from tomorrow's plan");
    const w = await world("plan");
    const base = await w.concept("Varianz");
    const f1 = await w.fact(base.id, "Varianz", "die mittlere quadrierte Abweichung vom Mittelwert");
    const f2 = await w.fact(base.id, "Spannweite", "die Differenz aus Maximum und Minimum", { tier: "T2" });
    const f3 = await w.fact(base.id, "Quartilsabstand", "die Differenz der Quartile");
    for (const f of [f1, f2, f3]) await w.memory(base.id, "fact", f.id, { tier: f.tier });
    const busyRun = await prisma.conceptRun.create({ data: { userId: w.userId, kind: "upload", priorityClass: 1, callCap: 40, status: "running" } });
    await prisma.conceptTask.create({ data: { runId: busyRun.id, userId: w.userId, key: `qa:${f2.id}`, role: "author_quick", priorityClass: 2, input: JSON.stringify({ lectureId: w.lecture.id, factIds: [f2.id], setIds: [], studyIds: [], coreIds: [] }) } });
    await w.cue(base.id, f3.id, "Quartilsabstand", { status: "verifying" });
    const kern = await w.concept("Standardabweichung", { kern: true, depth: 2 });
    await w.fact(kern.id, "Standardabweichung", "die Wurzel der Varianz");
    await w.memory(kern.id, "core", kern.id, { ladderDueDate: date(WED + 20), nextReviewDate: date(WED + 20) });
    const night = await w.night();
    const out = await runCode(N.planNightModule as Mod, night.id, "plan_night");
    const t2 = await tasksOf(night.id);
    const qa = t2.filter((t) => t.role === "author_quick");
    const qaFacts = qa.flatMap((t) => input<{ factIds: string[] }>(t).factIds);
    check("a due fact without an item gets a quick cue in the night run, class 3", qa.length === 1 && qaFacts.includes(f1.id) && qa[0].priorityClass === 3 && qa[0].key.startsWith("qa:"), qaFacts);
    check("…never one an open author task or a verifying draft already covers", !qaFacts.includes(f2.id) && !qaFacts.includes(f3.id));
    const da = t2.find((t) => t.role === "author_depth");
    const slot = da ? input<{ slots: { conceptId: string; depth: number; forms: string[]; purpose: string; lastResult: string | null; examFormat: string | null }[]; mode: string }>(da) : null;
    check("a Kern due for its deep item gets a depth slot: da:need, KIND forms, purpose first, grounded", !!da && da.key.startsWith("da:need:") && da.priorityClass === 3 && slot?.mode === "grounded"
      && slot.slots.length === 1 && slot.slots[0].conceptId === kern.id && slot.slots[0].depth === 2 && eq(slot.slots[0].forms, ["contrast", "own_example"])
      && slot.slots[0].purpose === "first" && slot.slots[0].lastResult === null && slot.slots[0].examFormat === null, slot);
    check("commits count what it planned; nothing waits", out.commits?.quick === 1 && out.commits?.depth === 1 && out.commits?.callsWaiting === 0 && !out.warnings.length, out.commits);
    const again = await runCode(N.planNightModule as Mod, night.id, "plan_night");
    check("a repeat plans nothing new (its drafts' refs are in flight)", again.followUps.length === 0 && (await tasksOf(night.id)).length === t2.length);

    console.log("§3 the key re-check batch");
    const k = await world("key");
    const kc = await k.concept("Varianz");
    const kf1 = await k.fact(kc.id, "Varianz", "die mittlere quadrierte Abweichung vom Mittelwert");
    const kf2 = await k.fact(kc.id, "Spannweite", "die Differenz aus Maximum und Minimum");
    const kf3 = await k.fact(kc.id, "Modus", "der häufigste Wert", { verifiedBy: "pro" });
    for (const f of [kf1, kf2, kf3]) await k.memory(kc.id, "fact", f.id);
    const cue1 = await k.cue(kc.id, kf1.id, "Varianz"), cue2 = await k.cue(kc.id, kf2.id, "Spannweite"), cue3 = await k.cue(kc.id, kf3.id, "Modus");
    const stm = await k.item(kc.id, "statement", { family: "statement", verdict: "true", factId: kf1.id, mutation: null, correction: { text: "", factIds: [kf1.id] }, elements: [] }, { facts: [kf1.id], primary: { kind: "fact", id: kf1.id } });
    const deepItem = await k.item(kc.id, "deep", { family: "deep", ruleOut: null, elements: [] }, { cores: [kc.id] });
    const ce1 = await k.attempt(cue1.id, { confidentError: "checking" }), ce2 = await k.attempt(cue2.id, { confidentError: "checking" });
    const ce3 = await k.attempt(cue3.id, { confidentError: "checking" }), ceS = await k.attempt(stm.id, { confidentError: "checking", verdict: "wrong" });
    const ceD = await k.attempt(deepItem.id, { confidentError: "checking", verdict: "fail", confidence: "sure" });
    const knight = await k.night();
    await runCode(N.planNightModule as Mod, knight.id, "plan_night");
    const kt = await tasksOf(knight.id);
    const chk = kt.find((t) => t.key === `chk:key:${DAY}`), ver = kt.find((t) => t.key === `verify:recheck:${DAY}`), res = kt.find((t) => t.key === `resolve:key:${DAY}`);
    const res1 = res ? input<{ mode: string; attempts: { attemptId: string; itemChecked: boolean; nights: number }[] }>(res) : null;
    check("ONE pro item check of the day's reverse cues (candidates) and ONE pro fact re-check, each fact once under a call-local key", !!chk && chk.tier === "pro" && chk.role === "item_check"
      && eq(input<{ mode: string; itemIds: string[]; purpose: string }>(chk), { mode: "candidates", itemIds: [cue1.id, cue2.id], purpose: "key_recheck" })
      && !!ver && ver.tier === "pro" && eq(input<{ claims: { key: string; factId: string }[] }>(ver).claims.map((c) => [c.key, c.factId]), [["C1", kf1.id], ["C2", kf2.id]]), kt.map((t) => t.key));
    check("resolve (key) after both, with every answer of the batch: the statement is checked by its fact alone", !!res && eq(JSON.parse(res.deps), [chk?.key, ver?.key]) && res1?.mode === "key"
      && eq(res1.attempts.map((a) => [a.attemptId, a.itemChecked, a.nights]), [[ce1.id, true, 0], [ce2.id, true, 0], [ceS.id, false, 0]]));
    check("a key already pro-verified is confirmed at once, no call", (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: ce3.id } })).confidentError === "confirmed"
      && !res1?.attempts.some((a) => a.attemptId === ce3.id));
    check("a deep „sicher“ fail waits for its audit, never the key batch", !res1?.attempts.some((a) => a.attemptId === ceD.id)
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: ceD.id } })).confidentError === "checking");

    console.log("§4 resolve: the key batch");
    await prisma.conceptItem.update({ where: { id: cue1.id }, data: { checkNote: JSON.stringify({ purpose: "key_recheck", results: { candidates: { ok: true, reason: null } }, taskIds: [chk!.id] }) } });
    await prisma.conceptItem.update({ where: { id: cue2.id }, data: { checkNote: JSON.stringify({ purpose: "key_recheck", results: { candidates: { ok: true, reason: null } }, taskIds: [chk!.id] }) } });
    await answered(chk!.id, { results: [] });
    const vp = await verdictsFor(ver!.id, [[kf1.id, "SUPPORTED", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert"], [kf2.id, "UNSUPPORTED", "-", "steht so nicht auf der Folie"]]);
    check("the verifier's parser reads the re-check's VERDICT blocks by their claim keys (none dropped)", vp.ok && (vp.value as { verdicts: unknown[] }).verdicts.length === 2 && !vp.warnings.some((x) => x.includes("dropped")), vp.warnings);
    const r1 = await runCode(R.resolveModule as Mod, knight.id, `resolve:key:${DAY}`);
    const [a1, a2, aS] = await Promise.all([ce1, ce2, ceS].map((a) => prisma.conceptAttempt.findUniqueOrThrow({ where: { id: a.id } })));
    const [g1, g2] = await Promise.all([kf1, kf2].map((f) => prisma.conceptFact.findUniqueOrThrow({ where: { id: f.id } })));
    check("item and fact confirm → confirmed, the fact pro-verified, next-day priority on the unit", a1.confidentError === "confirmed" && g1.verifiedBy === "pro" && g1.status === "verified"
      && (await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: kf1.id } })).highConfError, r1.commits);
    check("the fact the pro check did not find → dropped, the answer void and refuted, the cue stale, a fix revision", g2.status === "dropped" && a2.status === "void" && a2.confidentError === "refuted"
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: cue2.id } })).status === "stale" && (await prisma.conceptCardRevision.count({ where: { conceptId: kc.id, reason: "fix" } })) === 1);
    check("the statement's fact confirmed it too", aS.confidentError === "confirmed");
    const k2 = await world("key2");
    const k2c = await k2.concept("Varianz");
    const k2f = await k2.fact(k2c.id, "Varianz", "die mittlere quadrierte Abweichung vom Mittelwert");
    await k2.memory(k2c.id, "fact", k2f.id);
    const k2a = await k2.attempt((await k2.cue(k2c.id, k2f.id, "Varianz")).id, { confidentError: "checking" });
    const n1 = await k2.night();
    await runCode(N.planNightModule as Mod, n1.id, "plan_night");
    for (const t of await tasksOf(n1.id)) if (t.role !== "resolve" && t.role !== "plan_night") await answered(t.id, t.role === "verifier" ? { verdicts: [] } : { results: [] });
    await runCode(R.resolveModule as Mod, n1.id, `resolve:key:${DAY}`);
    check("no answer from either check: still checking after the first night", (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: k2a.id } })).confidentError === "checking");
    const n2 = await runs.ensureNightRun(k2.userId, isoOfDay(WED + 1), at(WED + 1, 2), at(WED, 22));
    await runCode(N.planNightModule as Mod, n2.id, "plan_night", at(WED, 22));
    const res2 = (await tasksOf(n2.id)).find((t) => t.role === "resolve");
    check("the next night holds it again, counting the night before", !!res2 && input<{ attempts: { nights: number }[] }>(res2).attempts[0]?.nights === 1);
    for (const t of await tasksOf(n2.id)) if (t.role !== "resolve" && t.role !== "plan_night") await answered(t.id, t.role === "verifier" ? { verdicts: [] } : { results: [] }, at(WED, 22));
    await runCode(R.resolveModule as Mod, n2.id, res2!.key, at(WED, 22));
    const k2row = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: k2a.id } });
    check("…and on its last night an open check drops the gate unjudged: no, the answer stays graded, the item live (never refuted without a failed check)",
      k2row.confidentError === "no" && k2row.status === "graded" && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: k2row.itemId } })).status === "live", k2row);

    console.log("§5 reports and stale items");
    const rp = await world("report");
    const rc = await rp.concept("Varianz");
    const rf = await rp.fact(rc.id, "Varianz", "die mittlere quadrierte Abweichung vom Mittelwert");
    const rItem = await rp.cue(rc.id, rf.id, "Varianz", { status: "reported" });
    await prisma.conceptItemFlag.create({ data: { userId: rp.userId, itemId: rItem.id, kind: "report", reason: "wrong_key" } });
    const first = await runs.createRun({ userId: rp.userId, kind: "reverify", periodKey: `reverify:${rItem.id}` }, [{ key: `resolve:${rItem.id}`, role: "resolve", priorityClass: 2, input: { mode: "reverify", itemId: rItem.id, reason: "wrong_key" } }], NOW);
    await prisma.conceptTask.updateMany({ where: { runId: first.run.id }, data: { status: "done" } });
    const rn = await rp.night();
    await runCode(N.planNightModule as Mod, rn.id, "plan_night");
    const rt = await tasksOf(rn.id);
    const byKey = (key: string) => rt.find((t) => t.key === key)!;
    check("a report whose flag stayed open is re-checked in the night: item check, fact re-check, resolve — class 3", eq(rt.filter((t) => t.role !== "plan_night" && t.role !== "lead").map((t) => [t.key, t.priorityClass]).sort(),
      [[`chk:item:${rItem.id}`, 3], [`resolve:${rItem.id}`, 3], [`verify:recheck:${rItem.id}`, 3]]), rt.map((t) => [t.key, t.priorityClass, t.status]));
    const [rChk, rVer] = [byKey(`chk:item:${rItem.id}`), byKey(`verify:recheck:${rItem.id}`)];
    await prisma.conceptItem.update({ where: { id: rItem.id }, data: { checkNote: JSON.stringify({ purpose: "report", results: { candidates: { ok: false, reason: "fits: Spannweite" } }, taskIds: [rChk.id] }) } });
    const rAns = await rp.attempt(rItem.id, { verdict: "wrong" });
    await answered(rChk.id, { results: [] });
    await verdictsFor(rVer.id, [[rf.id, "SUPPORTED", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert"]]);
    await runCode(R.resolveModule as Mod, rn.id, `resolve:${rItem.id}`);
    const flag = await prisma.conceptItemFlag.findFirstOrThrow({ where: { itemId: rItem.id } });
    check("a failed item check: the item retired, his answers void, the fact kept (pro), the flag resolved „retired“",
      (await prisma.conceptItem.findUniqueOrThrow({ where: { id: rItem.id } })).status === "retired" && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: rAns.id } })).status === "void"
      && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: rf.id } })).verifiedBy === "pro" && flag.status === "resolved" && JSON.parse(flag.resolution ?? "{}").result === "retired");
    const rp2 = await rp.cue(rc.id, rf.id, "Varianz", { status: "reported" });
    await prisma.conceptItemFlag.create({ data: { userId: rp.userId, itemId: rp2.id, kind: "report", reason: "leak" } });
    for (let i = 0; i < R.REVERIFY_TRIES; i++) {
      const run = await prisma.conceptRun.create({ data: { userId: rp.userId, kind: "reverify", periodKey: `try${i}`, priorityClass: 2, callCap: 10 } });
      await prisma.conceptTask.create({ data: { runId: run.id, userId: rp.userId, key: `resolve:${rp2.id}`, role: "resolve", priorityClass: 2, status: "done" } });
    }
    check("tries count once per run", (await F.reverifyTries(rp.userId, rp2.id)) === R.REVERIFY_TRIES);
    const rep = await U.reportRetries(rp.userId, new A.NightBudget(10), NOW);
    check("after the last try its flags are dismissed („ungeprüft“), no more calls", rep.dismissed === 1 && rep.tasks.length === 0
      && (await prisma.conceptItemFlag.findFirstOrThrow({ where: { itemId: rp2.id } })).status === "dismissed");
    // [bug sweep #18] a „Folie sagt etwas anderes“ item retired while its fact's re-check had no answer: the fact stays suspended
    const xf = await rp.fact(rc.id, "Spannweite", "die Differenz aus Maximum und Minimum", { status: "suspended" });
    const xI = await rp.cue(rc.id, xf.id, "Spannweite", { status: "retired" }), xSib = await rp.cue(rc.id, xf.id, "Spannweite", { status: "suspended" });
    await prisma.conceptItemFlag.create({ data: { userId: rp.userId, itemId: xI.id, kind: "slide_differs", reason: "slide_differs" } });
    const xOld = await prisma.conceptRun.create({ data: { userId: rp.userId, kind: "reverify", periodKey: "x18", priorityClass: 1, callCap: 10 } });
    await prisma.conceptTask.create({ data: { runId: xOld.id, userId: rp.userId, key: `resolve:${xI.id}`, role: "resolve", priorityClass: 1, status: "done" } });
    const xRep = await U.reportRetries(rp.userId, new A.NightBudget(1), NOW);
    check("a retired report item's night retry: no item check, its open fact's pro re-check (one call), resolve", eq(xRep.tasks.map((t) => t.key), [`verify:recheck:${xI.id}`, `resolve:${xI.id}`]), xRep.tasks);
    const xRun = await runs.createRun({ userId: rp.userId, kind: "night", periodKey: "x18" }, xRep.tasks, NOW);
    await verdictsFor((await tasksOf(xRun.run.id)).find((t) => t.role === "verifier")!.id, [[xf.id, "SUPPORTED", "Die Spannweite ist die Differenz aus Maximum und Minimum"]]);
    await runCode(R.resolveModule as Mod, xRun.run.id, `resolve:${xI.id}`);
    const xFlag = await prisma.conceptItemFlag.findFirstOrThrow({ where: { itemId: xI.id } });
    check("…the confirmed fact and its other item are back, the item stays retired, the flag resolved „retired“",
      (await prisma.conceptFact.findUniqueOrThrow({ where: { id: xf.id } })).status === "verified" && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: xSib.id } })).status === "live"
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: xI.id } })).status === "retired" && xFlag.status === "resolved" && JSON.parse(xFlag.resolution ?? "{}").result === "retired", xFlag);
    const gone = await rp.fact(rc.id, "Mittelwert", "die Summe durch n", { status: "dropped" });
    const staleGone = await rp.cue(rc.id, gone.id, "Mittelwert", { status: "stale" });
    const staleOk = await rp.cue(rc.id, rf.id, "Varianz", { status: "stale" });
    const st = await U.staleItems(rp.userId, new A.NightBudget(10));
    check("stale: one citing a gone fact is retired at once; one whose facts stand gets its item check alone", st.retired === 1
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: staleGone.id } })).status === "retired" && eq(st.tasks.map((t) => t.key), [`chk:item:${staleOk.id}`, `resolve:${staleOk.id}`]));
    const sRun = await runs.createRun({ userId: rp.userId, kind: "night", periodKey: "stale" }, st.tasks, NOW);
    const sChk = (await tasksOf(sRun.run.id)).find((t) => t.role === "item_check")!;
    await prisma.conceptItem.update({ where: { id: staleOk.id }, data: { checkNote: JSON.stringify({ purpose: "report", results: { candidates: { ok: true, reason: null } }, taskIds: [sChk.id] }) } });
    await answered(sChk.id, { results: [] });
    await runCode(R.resolveModule as Mod, sRun.run.id, `resolve:${staleOk.id}`);
    check("…and a passed check brings it back live", (await prisma.conceptItem.findUniqueOrThrow({ where: { id: staleOk.id } })).status === "live");

    console.log("§6 chronic debt");
    const d = await world("debt");
    const dc = await d.concept("Varianz");
    const mk = async (subject: string, tier: string, mem: Record<string, unknown>) => { const f = await d.fact(dc.id, subject, "ein Kennwert", { tier }); await d.memory(dc.id, "fact", f.id, { tier, ...mem }); return f.id; };
    const old = await mk("Kennwert A", "T2", { nextReviewDate: date(TUE - 10), ladderDueDate: date(TUE - 10) });
    const young = await mk("Kennwert B", "T2", { nextReviewDate: date(TUE - 3), ladderDueDate: date(TUE - 3) });
    const intake = await mk("Kennwert C", "T2", { phase: "new", reps: 0, lastReviewAt: null, nextReviewDate: date(TUE - 10), ladderDueDate: date(TUE - 10) });
    const t1Learning = await mk("Kennwert D", "T1", { phase: "learning", nextReviewDate: date(TUE - 20), ladderDueDate: date(TUE - 20) });
    const t1Intake = await mk("Kennwert E", "T1", { phase: "new", reps: 0, lastReviewAt: null, nextReviewDate: date(TUE - 16), ladderDueDate: date(TUE - 16) });
    const demoted = await U.demoteChronicDebt(d.userId, TUE, NOW);
    const row = (id: string) => prisma.conceptMemory.findFirstOrThrow({ where: { unitId: id } });
    const [rOld, rYoung, rIntake, rLearn, rT1] = await Promise.all([old, young, intake, t1Learning, t1Intake].map(row));
    check("a T2 review overdue ≥ 7 study days and a T2 intake waiting ≥ 7 become sweep-only; the ladder day stays", rOld.sweepOnly && rIntake.sweepOnly
      && rOld.nextReviewDate === null && rOld.ladderDueDate?.getTime() === date(TUE - 10).getTime(), demoted);
    check("T2 overdue 3 study days, T1 still learning stay; a T1 intake waiting ≥ 10 study days goes too", !rYoung.sweepOnly && !rLearn.sweepOnly && rT1.sweepOnly && demoted === 3
      && CONCEPT_POLICY.planner.chronicOverdueStudyDays === 7 && CONCEPT_POLICY.planner.t1IntakeDebtStudyDays === 10);

    console.log("§7 relearn");
    const rl = await world("relearn");
    const rlc = await rl.concept("Varianz", { kern: true });
    const fails: Attempt[] = [];
    for (let i = 0; i < 12; i++) {
      const it = await rl.item(rlc.id, "deep", { family: "deep", ruleOut: null, elements: [] }, { cores: [rlc.id] }, { depth: 2 });
      fails.push(await rl.attempt(it.id, { verdict: "fail", errorRoute: i % 2 ? "application" : "memory", priority: i, confidentError: i === 3 ? "confirmed" : "no",
        ...(i === 0 ? { audit: "pending" } : i === 1 ? { confidentError: "checking" } : i === 2 ? { studyDay: TUE - 9 } : {}) }));
    }
    // Yesterday's call named fails[10] (its statement is live: answered) and fails[11] (its statement
    // rejected once: owed, never re-authored the same day — carried into tonight's call first, K-P4).
    const doneRun = await prisma.conceptRun.create({ data: { userId: rl.userId, kind: "night", periodKey: "earlier", priorityClass: 3, callCap: 30 } });
    await prisma.conceptTask.create({ data: { runId: doneRun.id, userId: rl.userId, key: "ra:2026-11-09", role: "author_relearn", priorityClass: 3, status: "done", createdAt: at(TUE - 1, 2),
      input: JSON.stringify({ targets: [{ attemptId: fails[10].id, route: "memory", want: ["statement"] }, { attemptId: fails[11].id, route: "application", want: ["statement"] }] }) } });
    const relearnDraft = (attemptId: string, extra: Record<string, unknown>) => rl.item(rlc.id, "statement", { family: "statement" }, { facts: [] }, { dedupeKey: `r:statement:${attemptId}:t0`, form: "relearn", ...extra });
    await relearnDraft(fails[10].id, { status: "live" });
    await relearnDraft(fails[11].id, { status: "retired", rejectReason: "statement_verdict: gives its verdict away" });
    // An audit still pending a day after its grade: plan_night settles it as a plain pass (D18) before relearn reads.
    const auditItem = await rl.item(rlc.id, "deep", { family: "deep", ruleOut: null, elements: [] }, { cores: [rlc.id] }, { depth: 2 });
    const staleAudit = await rl.attempt(auditItem.id, { verdict: "pass", grader: "deep", audit: "pending", gradedAt: new Date(NOW.getTime() - 30 * HOUR) });
    const rln = await rl.night();
    const rlOut = await runCode(N.planNightModule as Mod, rln.id, "plan_night");
    check("an audit pending > 24 h settles as none in the night run (a plain single pass, D18)", rlOut.commits?.auditsSettled === 1
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: staleAudit.id } })).audit === "none", rlOut.commits);
    const ra = (await tasksOf(rln.id)).filter((t) => t.role === "author_relearn");
    const targets = ra[0] ? input<{ targets: { attemptId: string; route: string; want: string[] }[] }>(ra[0]).targets : [];
    check("ONE relearn call for the study day (ra:<day>), class 3", ra.length === 1 && ra[0].key === `ra:${DAY}` && ra[0].priorityClass === 3);
    check("its targets: what yesterday's call still owes first, then the confirmed confident error, then by priority; no pending audit, open check, stale or answered fail",
      targets[1]?.attemptId === fails[3].id && eq(targets.map((t) => t.attemptId), [11, 3, 9, 8, 7, 6, 5, 4].map((i) => fails[i].id)), targets.map((t) => fails.findIndex((f) => f.id === t.attemptId)));
    check("an owed target keeps only the forms still owed (its earlier call's want)", eq(targets[0]?.want, ["statement"]));
    check("the route's want: application → statement + contrast, memory → statement", eq(targets.find((t) => t.attemptId === fails[9].id)?.want, ["statement", "contrast"])
      && eq(targets.find((t) => t.attemptId === fails[8].id)?.want, ["statement"]));

    console.log("§8 knowledge retries");
    const kr = await world("knowledge");
    const up = await prisma.conceptRun.create({ data: { id: kr.uploadId, userId: kr.userId, kind: "upload", status: "degraded", priorityClass: 1, callCap: 40, callCount: 40, completedAt: NOW } });
    const unbuilt = await kr.concept("Varianz", { buildState: "unbuilt" });
    const bTask = await prisma.conceptTask.create({ data: { runId: up.id, userId: kr.userId, key: "build:theory:0", role: "builder", groupKey: "build", priorityClass: 1, status: "failed", attempts: 3,
      input: JSON.stringify({ family: "theory", unitIds: [unbuilt.id], pages: [], mode: "units", chunkOrder: 0 }), error: "timed out" } });
    const stopped = await prisma.conceptRun.create({ data: { userId: kr.userId, kind: "upload", status: "cancelled", priorityClass: 1, callCap: 40 } });
    await prisma.conceptTask.create({ data: { runId: stopped.id, userId: kr.userId, key: "build:theory:0", role: "builder", priorityClass: 1, status: "failed", input: JSON.stringify({ unitIds: [unbuilt.id], mode: "units" }) } });
    const kn = await U.knowledgeRetries(kr.userId, DAY, NOW);
    const bt = await prisma.conceptTask.findUniqueOrThrow({ where: { id: bTask.id } });
    const upRun = await prisma.conceptRun.findUniqueOrThrow({ where: { id: up.id } });
    check("a failed builder with unbuilt units: ONE night retry in its upload run (class 3, nightRetry), units pending, the run reopened with room",
      kn.builders === 1 && bt.status === "queued" && bt.attempts === 0 && bt.priorityClass === 3 && JSON.parse(bt.input).nightRetry === DAY
      && (await prisma.concept.findUniqueOrThrow({ where: { id: unbuilt.id } })).buildState === "pending" && upRun.status === "running" && upRun.completedAt === null && upRun.callCap >= 44, kn);
    await prisma.conceptTask.update({ where: { id: bTask.id }, data: { status: "failed" } });
    check("never twice, never in a run he stopped", (await U.knowledgeRetries(kr.userId, DAY, NOW)).builders === 0);
    await prisma.concept.update({ where: { id: unbuilt.id }, data: { buildState: "built" } });
    await prisma.conceptTask.update({ where: { id: bTask.id }, data: { status: "done" } });
    await prisma.conceptLecture.update({ where: { id: kr.lecture.id }, data: { buildState: "degraded" } });
    check("a degraded lecture whose units all have their card now is ready", (await U.knowledgeRetries(kr.userId, DAY, NOW)).lectures === 1
      && (await prisma.conceptLecture.findUniqueOrThrow({ where: { id: kr.lecture.id } })).buildState === "ready");

    console.log("§9 the call budget and the night at budget");
    const bw = await world("budget");
    const bc = await bw.concept("Varianz", { kern: true });
    const bf = await bw.fact(bc.id, "Varianz", "die mittlere quadrierte Abweichung vom Mittelwert");
    await bw.memory(bc.id, "fact", bf.id);
    await bw.attempt((await bw.cue(bc.id, bf.id, "Varianz")).id, { confidentError: "checking" });
    await bw.attempt((await bw.item(bc.id, "deep", { family: "deep", ruleOut: null, elements: [] }, { cores: [bc.id] })).id, { verdict: "fail", errorRoute: "memory" });
    const bn = await bw.night();
    await prisma.conceptRun.update({ where: { id: bn.id }, data: { callCap: N.NIGHT_RESERVE_CALLS + A.NIGHT_CALLS.key } });
    const bo = await runCode(N.planNightModule as Mod, bn.id, "plan_night");
    const roles = (await tasksOf(bn.id)).map((t) => t.role);
    check("calls left = cap − spent − reserve: the key batch fits, relearn and authoring wait for the next night", roles.includes("item_check") && roles.includes("resolve")
      && !roles.includes("author_relearn") && !roles.includes("author_quick") && bo.commits?.callsLeft === 0 && bo.commits?.callsWaiting === 1 && bo.warnings.length === 1, { roles, c: bo.commits });
    const rd = await prisma.conceptRunde.create({ data: { userId: bw.userId, key: "3|Statistik II#1@2026-11-10", semester: 3, subjectMain: "Statistik II", studyDay: TUE, startedAt: at(TUE, 9) } });
    await bw.attempt((await bw.cue(bc.id, bf.id, "Varianz")).id, { rundeId: rd.id, answerMs: 125 * 60_000, verdict: "correct", submittedAt: at(TUE, 11) });
    const nextNight = await prisma.conceptRun.findFirst({ where: { userId: bw.userId, periodKey: `night:${isoOfDay(WED)}` } });
    await prisma.conceptTask.updateMany({ where: { runId: nextNight!.id, key: "plan_night" }, data: { status: "queued", notBefore: at(WED, 2) } });
    await endRunde(bw.userId, rd.id, at(TUE, 12));
    const pn = await prisma.conceptTask.findFirstOrThrow({ where: { runId: nextNight!.id, key: "plan_night" } });
    check("ending a Runde past the day's budget lets tomorrow's plan_night start now (K-U3)", pn.notBefore!.getTime() <= at(TUE, 12).getTime());

    console.log("§10 appeal patches");
    const ap = await world("appeal");
    const apc = await ap.concept("Varianz");
    const apf = await ap.fact(apc.id, "Varianz", "die Wurzel der Abweichung vom Mittelwert");
    const spf = await ap.fact(apc.id, "Spannweite", "die Summe aus Maximum und Minimum");
    const deepA = await ap.item(apc.id, "deep", { family: "deep", ruleOut: null, elements: [{ id: "E1", factIds: [apf.id], core: true, meaning: "" }] }, { cores: [apc.id] });
    // the note as the appeal reducer stores it (the JSON `concept-attempt-views.ts › attemptView` reads)
    const his = await ap.attempt(deepA.id, { verdict: "fail", appealNote: JSON.stringify({ reason: "Deine Antwort trifft den Kern.", before: 60, after: 60, state: "kept", pageSupport: null }) });
    const other = await ap.attempt(deepA.id, { verdict: "fail", elements: JSON.stringify([{ id: "E1", mark: "absent" }]), clientAttemptId: "other" });
    const patchV = P.parsePatchLine('- F1 | TEXT: Varianz ist die mittlere quadrierte Abweichung vom Mittelwert | ANCHOR: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert" [S. 3]', { F1: apf.id })!;
    const patchS = P.parsePatchLine('- F2 | TEXT: Spannweite ist die Differenz aus Maximum und Minimum | ANCHOR: "Die Spannweite ist die Differenz aus Maximum und Minimum" [S. 3]', { F2: spf.id })!;
    const noPage = P.parsePatchLine('- F1 | TEXT: Varianz ist die Summe der Abweichungen | ANCHOR: "Die Varianz ist die Summe der Abweichungen" [S. 3]', { F1: apf.id })!;
    check("code stages no correction whose anchor is not on the page", eq(await P.stagePatches({ userId: ap.userId }, "elsewhere", [noPage]), []));
    const staged = await P.stagePatches({ userId: ap.userId }, his.id, [patchV, patchS]);
    const [candV, candS] = await Promise.all(staged.map((id) => prisma.conceptFact.findUniqueOrThrow({ where: { id } })));
    check("code stages each accepted patch as its correction: unverified, refining the old fact, never pro — once (a repeat finds it)", staged.length === 2
      && [candV, candS].every((c) => c.status === "unverified" && c.verifiedBy === null) && candV.refinesId === apf.id && candV.value === "die mittlere quadrierte Abweichung vom Mittelwert"
      && eq(await P.stagePatches({ userId: ap.userId }, his.id, [patchV, patchS]), staged));
    const tasks = R.appealPatchTasks(his.id, [apf.id, spf.id], 0, staged, [patchV, patchS]);
    check("the appeal's follow-ups: ONE pro re-check of the patched facts and their corrections, then resolve with the patches", eq(tasks.map((t) => [t.key, t.role, t.tier ?? null]),
      [[`verify:patch:${his.id}`, "verifier", "pro"], [`resolve:${his.id}`, "resolve", null]])
      && eq((tasks[0].input as { claims: { key: string; factId: string }[] }).claims.map((c) => c.factId), [apf.id, spf.id, candV.id, candS.id]));
    const apRun = await runs.createRun({ userId: ap.userId, kind: "appeal", periodKey: `appeal:${his.id}` }, tasks.map((t) => ({ ...t, deps: [] })), NOW);
    const pv = (await tasksOf(apRun.run.id)).find((t) => t.role === "verifier")!;
    await verdictsFor(pv.id, [[apf.id, "CONTRADICTED", "-", "die Folie sagt: mittlere quadrierte Abweichung"], [candV.id, "SUPPORTED", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert"],
      [spf.id, "UNSUPPORTED", "-", "die Folie sagt: Differenz"], [candS.id, "UNSUPPORTED", "-", "nicht geprüft"]]);
    const ao = await runCode(R.resolveModule as Mod, apRun.run.id, `resolve:${his.id}`);
    const [oldF, newF, oldS, newS] = await Promise.all([apf.id, candV.id, spf.id, candS.id].map((id) => prisma.conceptFact.findUniqueOrThrow({ where: { id } })));
    check("a correction the pro re-check verified: pro now, the old fact retired, revision appeal", oldF.status === "retired" && newF.status === "verified" && newF.verifiedBy === "pro"
      && (await prisma.conceptCardRevision.count({ where: { conceptId: apc.id, reason: "appeal" } })) === 1, ao.commits);
    check("a correction the re-check did not verify is never stamped pro: dropped, and its wrong fact removed (revision fix)", newS.status === "dropped" && newS.verifiedBy === null
      && oldS.status === "dropped" && (await prisma.conceptCardRevision.count({ where: { conceptId: apc.id, reason: "fix" } })) === 1 && ao.commits?.corrected === 1 && ao.commits?.removed === 1, ao.commits);
    const note = JSON.parse((await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: his.id } })).appealNote ?? "{}");
    check("his appeal's attempt is kept, another answer the wrong fact counted against is void",
      (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: his.id } })).status === "graded" && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: other.id } })).status === "void");
    check("the note stays the view's JSON: its reason gets the code lines, the card marked patched with the corrected fact as source, the grade kept",
      /^Deine Antwort trifft den Kern\. Karte berichtigt: .*\(S\. 3\)\. Die Folie trägt diesen Punkt der Karte nicht — er ist gestrichen\.$/.test(note.reason ?? "") && note.cardPatched === true && note.factId === newF.id
      && note.before === 60 && note.after === 60 && note.state === "kept", note);
    await runCode(R.resolveModule as Mod, apRun.run.id, `resolve:${his.id}`);
    const routed = await TEAM_ROLE_MODULES.verifier.reduce(await ctxOf(apRun.run.id, pv.id, NOW), (await Q.readTask(pv.id))!, { verdicts: [] } as never);
    check("the registry's verifier reduces a recheck task through `withRecheck`: its verdicts stay for resolve, no unit and no fact touched",
      routed.status === "done" && routed.commits?.claims === 4 && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: newF.id } })).status === "verified", routed);
    check("a repeat adds the lines once and verifies nothing twice", JSON.parse((await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: his.id } })).appealNote ?? "{}").reason === note.reason
      && (await prisma.conceptCardRevision.count({ where: { conceptId: apc.id } })) === 2);

    console.log("§11 [P9h2 review] a retired core stand-in is re-booked");
    // A Kern whose core died (its core facts marked „core“: no CORE block is composed again) and whose booked card retired.
    const sb = await world("standin");
    const sk = await sb.concept("Varianz", { kern: true });
    const sf1 = await sb.fact(sk.id, "Varianz", "die mittlere quadrierte Abweichung vom Mittelwert", { unsuitableForms: JSON.stringify(["core"]) });
    const sf2 = await sb.fact(sk.id, "Varianz einer Stichprobe", "die Summe der Abweichungsquadrate durch n − 1");
    await sb.memory(sk.id, "core", sk.id);
    const keyed = (f: { id: string }, form: string) => ({ form, dedupeKey: `q:${form}:${f.id}:T-sb` });
    const dead = await sb.cue(sk.id, sf1.id, "Varianz", { ...keyed(sf1, "reverse"), status: "retired", rejectReason: "report: item check failed",
      targets: JSON.stringify({ facts: [sf1.id], sets: [], cores: [sk.id], procedures: [], edges: [], primary: { kind: "core", id: sk.id } }) });
    const next = await sb.cue(sk.id, sf2.id, "Varianz einer Stichprobe", keyed(sf2, "reverse"));
    const sbNight = await sb.night();
    const sbOut = await runCode(N.planNightModule as Mod, sbNight.id, "plan_night");
    const booked = await prisma.conceptItem.findUniqueOrThrow({ where: { id: next.id } });
    check("plan_night books the Kern's next live, unanswered card on its core facts before the needs (P9H2-COR-7: its core row waited without an item for good)",
      JSON.parse(booked.targets).cores.includes(sk.id) && sbOut.commits?.standIns === 1 && sbOut.warnings.some((w) => w.includes(`(item ${next.id}) — its stand-in retired`))
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: dead.id } })).version === dead.version, [sbOut.commits?.standIns, sbOut.warnings]);
    const sbAgain = await runCode(N.planNightModule as Mod, sbNight.id, "plan_night");
    check("…a second night writes nothing and names no stand-in (the live booking stays)", sbAgain.commits?.standIns === 0
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: next.id } })).version === booked.version, sbAgain.commits);

    console.log("§12 [owner, 2026-11-01] his „Stimmt“ off: the night confirms figure facts itself, before its needs");
    const fg = await world("figures");
    const fgUnit = await fg.concept("Boxplot");
    const fgFact = await fg.fact(fgUnit.id, "Boxplot", "eine Box von Q_1 bis Q_3", { status: "figure_pending", verifiedBy: null, anchorKind: "figure", match: "figure", risk: true, anchor: "[Abbildung S. 3: Boxplot]" });
    const fgNight = await fg.night();
    const pictureTaps = CONCEPT_POLICY.pictureTaps as { on: boolean };
    pictureTaps.on = true;
    const fgOn = await runCode(N.planNightModule as Mod, fgNight.id, "plan_night").finally(() => { pictureTaps.on = false; });
    check("with the switch on the night leaves a figure fact to his tap", fgOn.commits?.figuresTrusted === 0
      && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: fgFact.id } })).status === "figure_pending", fgOn.commits);
    const fgOff = await runCode(N.planNightModule as Mod, fgNight.id, "plan_night");
    const fgNow = await prisma.conceptFact.findUniqueOrThrow({ where: { id: fgFact.id } });
    const fgQuick = (await tasksOf(fgNight.id)).filter((t) => t.role === "author_quick").flatMap((t) => input<{ factIds: string[] }>(t).factIds);
    check("off, as shipped: confirmed by code and counted, and the same night's needs already plan its quick cue", fgOff.commits?.figuresTrusted === 1
      && fgNow.status === "verified" && fgNow.verifiedBy === "code" && fgQuick.includes(fgFact.id), { commits: fgOff.commits, fgQuick });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n${failures} FAIL` : "\nteamnight: all passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
