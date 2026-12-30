// @suite conceptplandb
// Konzept-Lernen team engine — „Fall zum Ankreuzen“ in the day's plan and through one Runde, on a real database (owner, 2026-11-24).
/*
 * DB-backed like tests/test-concept-exam-format.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics fixtures (root rule 12). The pure rules: tests/test-concept-case-twin.ts and
 * tests/test-concept-case-serve.ts; the night's step and the report: tests/test-concept-case-night.ts. Pinned here:
 * §1 `concept-plan-candidates.ts › planInputFor` — a Kern's NON-promoting deep turn becomes its ticked case twin on the
 *    practice closed share's draw (a quick item of the core: form closed, breadth lane, the closed minutes); a climb, a route,
 *    a cold recall and a below-target deep item stay as they were; never twice in a row, never a twin not rested; with
 *    `format.caseTicks` off, without a twin or under a closed share of 0 the candidates are byte for byte the ones before.
 * §2 one full path: plan → `concept-runde-store.ts › startRunde` → the item view (options, no concept name, code's question in
 *    German and English) → a right tap, a wrong tap and „Weiß ich nicht“ through `concept-attempts.ts › recordAttempt` → code's
 *    grade at once, no task, no follow-up, no requeue → the core's memory row moved under `memory.closedCap` with both dates →
 *    the depth dial untouched → a result that quotes only fact anchors → the plan after it.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-case-ticks-test-"));
  const dbUrl = `file:${path.join(dir, "case.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const L = await import("../src/lib/concepts/concept-plan-load");
    const C = await import("../src/lib/concepts/concept-plan-candidates");
    const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
    const { startRunde, fetchRunde } = await import("../src/lib/concepts/concept-runde-store");
    const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
    const { refreshCaseTwins } = await import("../src/lib/concepts/concept-case-twin-store");
    const { stableFraction } = await import("../src/lib/concepts/concept-memory");
    const { CONCEPT_POLICY: P } = await import("../src/lib/concepts/concept-policy");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    type Slot = import("../src/lib/concepts/concept-plan-candidates").PlanSlot;

    const TUE = dayOfIso("2026-11-10"), date = (day: number) => berlinDateOfDay(day);
    const NOW = new Date(date(TUE).getTime() + 10 * 3_600_000);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const AT = new Date("2026-10-20T08:00:00.000Z");
    const TEXT = (n: string) => `Fall ${n}: Eine Forscherin misst in 40 gleich großen Gruppen jeweils die mittlere Reaktionszeit; die Gruppenmittel liegen eng beieinander. Welche Kenngröße beschreibt, wie genau ein Gruppenmittel den wahren Wert trifft?`;
    let seq = 0;

    /** One account: a statistics module with its exam `examIn` days ahead, a confirmed profile, three partner concepts. */
    async function world(tag: string, examIn: number, mix: Record<string, number> = { sc: 100 }) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      const userId = user.id;
      await prisma.appConfig.create({ data: { userId, conceptEngine: "team", language: "german" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Schätzen und Testen", lane: "team", createdAt: date(TUE - 40) } });
      const exam = await prisma.exam.create({ data: { userId, semester: MOD.semester, subjectMain: MOD.subjectMain, label: "Klausur", date: date(TUE + examIn) } });
      const profile = await prisma.conceptModuleProfile.create({ data: { userId, ...MOD, teil: 0, examId: exam.id, formatMix: JSON.stringify(mix), confirmedAt: AT } });
      const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
        data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built", ...extra },
      });
      const partners = [await concept("Konfidenzintervall"), await concept("Messfehler"), await concept("Stichprobenumfang")];
      const item = (conceptId: string, family: string, form: string, secret: object, facts: string[], extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId, family, form, lane: family === "deep" ? "depth" : "breadth", text: "Was beschreibt diese Kenngröße? Ein Satz.", secret: JSON.stringify(secret),
          targets: JSON.stringify({ facts, sets: [], cores: [conceptId], procedures: [], edges: [], primary: { kind: "core", id: conceptId } }), dedupeKey: `k${++seq}`, status: "live", ...extra },
      });
      /** A Kern at its target depth 3 with a due core last asked quick, a core recall he produced once, a live vignette and
       *  edges to the three partners — `o` changes its concept, its core row or its vignette. */
      async function kern(name: string, o: { id?: string; concept?: Record<string, unknown>; memory?: Record<string, unknown>; vignette?: Record<string, unknown>; edges?: number } = {}) {
        const k = await concept(name, { ...(o.id ? { id: o.id } : {}), kern: true, depth: 3, depthPasses: 1, depthLastPassAt: date(TUE - 30), depthLastDeepAt: date(TUE - 30), depthLastForm: "vignette", ...o.concept });
        const fact = (handle: string, value: string) => prisma.conceptFact.create({
          data: { userId, conceptId: k.id, lectureId: lecture.id, moduleCode: "M5", handle: `${handle}${++seq}`, type: "definition", facet: "definition", tier: "T1", subject: name, value,
            text: `${name}: ${value}`, anchor: `${name} – ${value} (${handle})`, page: 7, status: "verified" },
        });
        const fa = await fact("FA", "die Streuung der Gruppenmittel"), fd = await fact("FD", "sinkt mit wachsendem Umfang");
        const memory = await prisma.conceptMemory.create({
          data: { userId, conceptId: k.id, lectureId: lecture.id, ...MOD, unitKind: "core", unitId: k.id, tier: "T1", phase: "review", stability: 20, reps: 3, lastReviewAt: new Date(date(TUE - 20).getTime() + 10 * 3_600_000),
            lastForm: "core", lastCorrect: true, ladderDueDate: date(TUE), nextReviewDate: date(TUE), ...o.memory },
        });
        const core = await item(k.id, "forward_cue", "core", { family: "forward_cue", elements: [{ id: "E1", text: "die Streuung der Gruppenmittel", factIds: [fd.id], core: true, kind: "fact" }] }, [fd.id]);
        await prisma.conceptAttempt.create({ data: { userId, itemId: core.id, clientAttemptId: `a${++seq}`, studyDay: TUE - 20, formKey: "core", answerText: "die Streuung der Mittel", submittedAt: date(TUE - 20), status: "graded", grader: "micro", verdict: "correct" } });
        const vignette = await item(k.id, "deep", "vignette", { family: "deep", ruleOut: null, elements: [
          { id: "E1", text: "sinkt mit wachsendem Umfang", factIds: [fd.id], core: true, kind: "fact" }, { id: "E2", text: `Zuordnung: ${name}`, factIds: [fa.id], core: true, kind: "assign" },
        ] }, [fa.id, fd.id], { depth: 3, cardKind: "Definition", text: TEXT(name.slice(-2)), ...o.vignette });
        for (const p of partners.slice(0, o.edges ?? 3)) await prisma.conceptEdge.create({ data: { userId, fromId: k.id, toId: p.id, type: "CONFUSED_WITH", basis: "builder", status: "active", origin: "builder" } });
        return { id: k.id, name, core, vignette, memory, facts: [fa, fd] };
      }
      const slots = async (day = TUE, now = NOW) => C.planInputFor(await L.loadPlanData(userId, now, day + 1), day);
      const slotOf = async (k: { id: string }) => (await slots()).slots.get(`core:${k.id}`);
      const twinOf = async (k: { vignette: { id: string } }) => (await prisma.conceptItem.findFirst({ where: { userId, dedupeKey: `case:${k.vignette.id}` } }))?.id ?? null;
      return { userId, lecture, exam, profile, partners, concept, item, kern, slots, slotOf, twinOf };
    }
    /** Everything the planner hands on, as bytes. */
    const bytes = (b: { input: { candidates: readonly unknown[] }; slots: Map<string, Slot> }) => JSON.stringify({ candidates: b.input.candidates, slots: [...b.slots.entries()] });
    const off = (on: boolean) => { (P.format as { caseTicks: boolean }).caseTicks = on; };

    // §1 the plan
    console.log("§1 the day's plan");
    {
      // five days before a 100 % single-choice exam: the exam's own closed share is all of it
      const w = await world("case-plan", 5);
      const at = await w.kern("Standardfehler A1"), again = await w.kern("Standardfehler A2", { memory: { lastForm: "closed" } });
      const climb = await w.kern("Standardfehler A3", { concept: { depth: 2, depthPasses: 0, depthLastPassAt: null, depthLastDeepAt: date(TUE - 12), depthLastForm: "explain" } });
      const below = await w.kern("Standardfehler A4", { concept: { depth: 3, depthPasses: 0, depthLastPassAt: null, depthLastDeepAt: date(TUE - 12) } });
      const route = await w.kern("Standardfehler A5", { concept: { depthRoute: "worked_contrast", depthRouteAt: date(TUE - 6) } });
      const window = await w.kern("Standardfehler A6", { memory: { windowDay: date(TUE), lastForm: "deep", nextReviewDate: date(TUE + 30), ladderDueDate: date(TUE + 30) } });
      const cold = await w.kern("Standardfehler A7", { memory: { windowDay: date(TUE), nextReviewDate: date(TUE + 30), ladderDueDate: date(TUE + 30) }, concept: { depthLastDeepAt: date(TUE - 3) } });
      const lonely = await w.kern("Standardfehler A8", { edges: 1 });
      await w.item(climb.id, "deep", "contrast", { family: "deep", ruleOut: null, elements: [{ id: "E1", text: "x", factIds: [climb.facts[1].id], core: true, kind: "fact" }] }, [climb.facts[1].id], { depth: 2 });
      const before = bytes(await w.slots());
      const kindsBefore = Object.fromEntries(await Promise.all([at, again, climb, below, route, window, cold, lonely].map(async (k) => [k.name.slice(-2), (await w.slotOf(k))?.item.kind])));
      check("before any twin exists: maintenance, a core recall after a deep turn, a climb, a non-promoting deep item, a route, a window review, a cold recall",
        eq(kindsBefore, { A1: "maintenance", A2: "core_recall", A3: "deep", A4: "deep", A5: "route", A6: "window", A7: "window", A8: "maintenance" }), kindsBefore);

      const made = await refreshCaseTwins(w.userId, TUE);
      check("the night's step derives a twin per Kern with two partners (A8 has one: none)", made.created === 7 && made.retired === 0 && (await w.twinOf(lonely)) === null, made);
      const s1 = await w.slotOf(at), twin1 = await w.twinOf(at);
      check("a maintenance turn becomes the ticked twin: a quick item of the core, form closed, breadth lane, non-promoting, exam format",
        !!s1 && s1.itemId === twin1 && eq([s1.item.kind, s1.item.form, s1.item.lane, s1.item.unitKind, s1.item.depth, s1.item.nonPromoting, s1.item.examFormat, s1.need, s1.criterion],
          ["core_recall", "closed", "breadth", "core", null, true, true, null, 1]), s1?.item);
      check("…its minutes from the closed prior (a review's cost)", !!s1 && Math.abs(s1.item.minutes - P.minutesPrior.closed * (2 - s1.item.predictedRecall)) < 1e-9 && s1.item.minutes < 1, s1?.item.minutes);
      const sw = await w.slotOf(window);
      check("an exam-window review served at a depth becomes the twin too, as the window's item", !!sw && sw.itemId === (await w.twinOf(window)) && eq([sw.item.kind, sw.item.form, sw.item.lane, sw.item.nonPromoting], ["window", "closed", "breadth", true]), sw?.item);
      const typed = async (k: typeof at) => { const s = await w.slotOf(k); return [s?.item.kind, s?.item.lane, s?.itemId === (await w.twinOf(k))]; };
      check("a climb is ALWAYS typed (he learns by producing): the Kern below depth 3 keeps its deep item, twin or not", eq(await typed(climb), ["deep", "depth", false]) && (await w.slotOf(climb))?.item.nonPromoting === false);
      check("a route is always typed; a cold recall stays a core recall; a below-target deep item in the freeze stays typed",
        eq(await typed(route), ["route", "depth", false]) && eq(await typed(cold), ["window", "breadth", false]) && (await w.slotOf(cold))?.itemId === cold.core.id && eq(await typed(below), ["deep", "depth", false]),
        [await typed(route), await typed(cold), await typed(below)]);
      check("never twice in a row: a core last asked as a case gets its typed core recall", eq(await typed(again), ["core_recall", "breadth", false]) && (await w.slotOf(again))?.item.form === "core");
      check("without a twin the turn stays the typed deep refresh", eq([(await w.slotOf(lonely))?.item.kind, (await w.slotOf(lonely))?.item.lane], ["maintenance", "depth"]));
      await prisma.conceptItem.update({ where: { id: twin1 as string }, data: { lastServedAt: date(TUE - 3), exposures: 1 } });
      check("a twin served three days ago rests: the typed deep refresh again", eq(await typed(at), ["maintenance", "depth", false]));
      await prisma.conceptMemory.update({ where: { id: at.memory.id }, data: { highConfError: true } });
      await prisma.conceptItem.update({ where: { id: twin1 as string }, data: { lastServedAt: null } });
      check("a confirmed confident error on the core: no tick (its relearn comes first)", (await w.slotOf(at))?.itemId !== twin1);
      await prisma.conceptMemory.update({ where: { id: at.memory.id }, data: { highConfError: false } });
      await prisma.conceptItem.update({ where: { id: twin1 as string }, data: { exposures: 0 } });

      off(false);
      const offBytes = bytes(await w.slots());
      off(true);
      check("format.caseTicks off: the candidates and slots are byte for byte the ones before any twin existed", offBytes === before, { same: offBytes === before, length: [offBytes.length, before.length] });
      check("…and on again they differ (the twins are planned)", bytes(await w.slots()) !== before);
      // a closed share of 0: the same module with an open exam
      await prisma.conceptModuleProfile.update({ where: { id: w.profile.id }, data: { formatMix: JSON.stringify({ open_short: 60, case: 40 }) } });
      const openWith = bytes(await w.slots());
      await prisma.conceptItem.updateMany({ where: { userId: w.userId, family: "case_choice" }, data: { status: "retired" } });
      const openWithout = bytes(await w.slots());
      check("a confirmed closed share of 0: twins in the bank change nothing", openWith === openWithout && (await w.slotOf(at))?.item.kind === "maintenance");
      await prisma.conceptItem.updateMany({ where: { userId: w.userId, family: "case_choice" }, data: { status: "live" } });
      await prisma.conceptModuleProfile.update({ where: { id: w.profile.id }, data: { formatMix: JSON.stringify({ sc: 100 }), confirmedAt: null } });
      check("an unconfirmed profile (the labelled default): no tick", (await w.slotOf(at))?.item.kind === "maintenance");
    }
    {
      // in term the draw decides: the exam's share at examShareTerm of it (0.3)
      const w = await world("case-term", 60);
      const kerne = [];
      for (let n = 1; n <= 14; n++) kerne.push(await w.kern(`Standardfehler B${n}`, { id: `kern-term-${String(n).padStart(2, "0")}` }));
      await refreshCaseTwins(w.userId, TUE);
      const b = await w.slots();
      const ticked = kerne.filter((k) => b.slots.get(`core:${k.id}`)?.item.form === "closed");
      check("in term a share of the refreshes is ticked: exactly the cores whose own draw lies below the practice closed share (0.3)",
        ticked.length > 0 && ticked.length < kerne.length && kerne.every((k) => (b.slots.get(`core:${k.id}`)?.item.form === "closed") === (stableFraction(k.id, TUE, "case") < 0.3)) &&
        kerne.filter((k) => !ticked.includes(k)).every((k) => b.slots.get(`core:${k.id}`)?.item.kind === "maintenance"), { ticked: ticked.length, of: kerne.length });
    }

    // §2 one full path
    console.log("§2 plan → Runde → taps → memory → result");
    {
      const w = await world("case-runde", 5);
      const right = await w.kern("Standardfehler C1"), wrong = await w.kern("Standardfehler C2"), none = await w.kern("Standardfehler C3");
      await refreshCaseTwins(w.userId, TUE);
      const twins = new Map<string, typeof right>();
      for (const k of [right, wrong, none]) twins.set((await w.twinOf(k)) as string, k);
      const depthOf = () => prisma.concept.findMany({ where: { userId: w.userId, kern: true }, orderBy: { id: "asc" },
        select: { id: true, depth: true, depthPasses: true, depthLastPassAt: true, depthLastDeepAt: true, depthRoute: true, depthRoutePartnerId: true, depthRouteAt: true, depthLastForm: true, version: true } });
      const depthBefore = await depthOf();
      const plan = await fetchDayPlan(w.userId, NOW, { view: false });
      const round = plan.rounds.find((r) => r.items.some((i) => i.form === "closed"));
      const runde = round ? await startRunde(w.userId, round.key, NOW) : null;
      const views = (runde?.items ?? []).filter((i) => twins.has(i.id));
      check("the day's Runde freezes the three twins", !!runde && views.length === 3 && views.every((v) => runde.queue.includes(v.id)), { rounds: plan.rounds.length, items: runde?.items.length });
      if (!runde || views.length !== 3) throw new Error("no Runde with the twins");
      const viewOf = (k: typeof right) => views.find((v) => twins.get(v.id) === k) as (typeof views)[number];
      const v1 = viewOf(right);
      check("served as a choice code grades: four options — the concept among its three partners — and no concept name in header or text",
        eq([v1.family, v1.answerMode, v1.gradedBy, v1.headerConcept, v1.headerLecture, v1.refresh], ["case_choice", "choice", "code", null, "", true]) &&
        eq([...(v1.options ?? []).map((o) => o.text)].sort(), ["Konfidenzintervall", "Messfehler", "Standardfehler C1", "Stichprobenumfang"]) && !v1.text.includes("Standardfehler"), v1);
      check("the source text, then code's question in his language", v1.text === `${TEXT("C1")}\n\nNur ankreuzen, ohne Begründung: Welches Konzept beschreibt das am besten?`);
      await prisma.appConfig.update({ where: { userId: w.userId }, data: { language: "english" } });
      const en = (await fetchRunde(w.userId, runde.id, NOW))?.items.find((i) => i.id === v1.id);
      check("…and in English for an English account; the options keep their order", en?.text === `${TEXT("C1")}\n\nJust tick, no reasons needed: which concept does this describe best?` && eq(en.options, v1.options));
      await prisma.appConfig.update({ where: { userId: w.userId }, data: { language: "german" } });

      const letter = (k: typeof right, text: string) => viewOf(k).options?.find((o) => o.text === text)?.key as string;
      const answer = async (k: typeof right, body: Record<string, unknown>) => {
        const res = await recordAttempt(w.userId, runde.id, { itemId: viewOf(k).id, clientAttemptId: `tap-${k.id}-${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 9_000, ...body }, NOW);
        if (!res.ok) throw new Error(`refused: ${res.status} ${res.error}`);
        return res;
      };
      const refused = await recordAttempt(w.userId, runde.id, { itemId: v1.id, clientAttemptId: "tap-bad", choice: "E", confidence: null, guessed: false, dontKnow: false, answerMs: 1 }, NOW);
      check("a letter no option has is refused (400), nothing stored", !refused.ok && refused.status === 400 && (await prisma.conceptAttempt.count({ where: { userId: w.userId, rundeId: runde.id } })) === 0);
      const r1 = await answer(right, { choice: letter(right, right.name) }), a1 = r1.response.attempt;
      check("a right tap: graded by code at once — correct, nothing enqueued, out of the queue, no follow-up",
        eq([a1.state, a1.gradedBy, a1.countsAs, a1.verdict?.result, r1.enqueued, a1.micro, a1.deep, a1.retry, a1.followUp, a1.confidentError, a1.appealAllowed], ["graded", "code", "correct", "correct", false, null, null, null, null, "no", false]) &&
        !r1.response.queue.includes(v1.id) && r1.response.appended.length === 0, a1);
      check("its result: the verdict, the right option and the PDF's words of its bound facts — the assign fact first — and nothing else",
        eq(Object.keys(a1.verdict ?? {}).sort(), ["overridable", "result", "rightOption", "sources"]) && a1.verdict?.rightOption === right.name &&
        eq(a1.verdict.sources.map((s) => s.anchor), right.facts.map((f) => f.anchor)) && a1.verdict.sources.every((s) => s.page === 7), a1.verdict);
      const m1 = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: right.memory.id } });
      check("the core's memory row moved under memory.closedCap (20 → 26, never the typed 50), form closed, code's — both dates written, ahead of today",
        eq([m1.stability, m1.reps, m1.lapses, m1.phase, m1.lastForm, m1.lastSource, m1.lastCorrect], [26, 4, 0, "review", "closed", "code_closed", true]) &&
        !!m1.ladderDueDate && !!m1.nextReviewDate && m1.ladderDueDate > date(TUE) && m1.nextReviewDate > date(TUE) && m1.version > right.memory.version, m1);
      const r2 = await answer(wrong, { choice: letter(wrong, "Messfehler") }), a2 = r2.response.attempt;
      const m2 = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: wrong.memory.id } });
      check("a wrong tap: wrong at once, the right option shown, no requeue inside the Runde, no confident-error check, no RETRY",
        eq([a2.state, a2.gradedBy, a2.countsAs, a2.verdict?.result, a2.verdict?.rightOption, a2.confidentError, a2.retry, r2.enqueued], ["graded", "code", "miss", "wrong", wrong.name, "no", null, false]) &&
        !r2.response.queue.includes(viewOf(wrong).id), a2);
      check("…and the core lapses to relearn, due the next study day (both dates)",
        eq([m2.stability, m2.lapses, m2.phase, m2.lastForm, m2.lastCorrect], [5, 1, "relearn", "closed", false]) && m2.ladderDueDate?.getTime() === date(TUE + 1).getTime() && m2.nextReviewDate?.getTime() === date(TUE + 1).getTime(), m2);
      const r3 = await answer(none, { dontKnow: true }), a3 = r3.response.attempt;
      check("„Weiß ich nicht“: wrong without a call, the slide's words and the right option", eq([a3.state, a3.dontKnow, a3.countsAs, a3.verdict?.result, a3.verdict?.rightOption], ["graded", true, "miss", "dont_know", none.name]) && (a3.verdict?.sources.length ?? 0) === 2);
      const rows = await prisma.conceptAttempt.findMany({ where: { userId: w.userId, rundeId: runde.id }, orderBy: { submittedAt: "asc" } });
      check("three stored answers: code's, a refresh (never a climb's context), signalled once, no audit, no confident error",
        rows.length === 3 && rows.every((a) => a.grader === "code" && a.status === "graded" && a.climbContext === "refresh" && a.signalSentAt !== null && a.audit === "none" && a.confidentError === "no" && a.formKey === "closed"));
      check("zero model work: no task, no run, no RETRY or why-wrong item, no item beyond the seeded ones and the twins",
        (await prisma.conceptTask.count({ where: { userId: w.userId } })) === 0 && (await prisma.conceptRun.count({ where: { userId: w.userId } })) === 0 &&
        (await prisma.conceptItem.count({ where: { userId: w.userId, family: { in: ["retry", "why_wrong"] } } })) === 0 && (await prisma.conceptItem.count({ where: { userId: w.userId } })) === 9);
      check("the depth dial is untouched: no pass, no last-deep day, no route, no version bump", eq(await depthOf(), depthBefore));
      const after = await w.slots();
      check("the plan after it: the right tick settles its core for today; a missed one comes back as a typed core recall (relearn)",
        !after.slots.has(`core:${right.id}`) && eq([after.slots.get(`core:${wrong.id}`)?.item.kind, after.slots.get(`core:${wrong.id}`)?.item.form, after.slots.get(`core:${wrong.id}`)?.itemId], ["relearn", "core", wrong.core.id]) &&
        after.slots.get(`core:${none.id}`)?.item.kind === "relearn");
      const done = await fetchRunde(w.userId, runde.id, NOW);
      check("the Runde's queue holds no twin any more (none was requeued)", !!done && [...twins.keys()].every((id) => !done.queue.includes(id)) && done.pending === 0);
    }

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall case-tick checks passed");
}

main().catch((e) => { console.error(e); process.exit(1); });
