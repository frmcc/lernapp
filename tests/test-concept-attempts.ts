// @suite conceptattempts
// Konzept-Lernen team engine — item bank, attempt writer and Runde store on a database
// (concept-module-lexicon.ts, concept-items-store.ts, concept-item-views.ts, concept-attempt-*.ts, concept-runde-*.ts).
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every instant
 * passed in; statistics fixtures. §1 module lexicon · §2 bank and drafts · §3 serving · §4 grades
 * ([owner, 2026-10-23] a typed answer the AI's: its micro grade landed by `graded`), idempotency, requeues · §5 LLM families: exactly one task · §6 criterion · §7 taps
 * (override, report, regrade, appeal, seen) · §8 grades landing, confident errors · §9 Runde store
 * · §10 edges (typos, letters, study, lists, unfinished chains, give-ups, RETRYs, relearn, next Runde)
 * · §11 the P8 review's pins (request bodies and caps, the predicted recall, the night after 02:00,
 * a withdrawn confident error, an exam today).
 * Suite-enforced Mirrors pair (orchestrator note 6, left out of the team note): the Runde view,
 * `src/lib/concepts/concept-runde-store.ts › rundeView` ↔ `src/lib/concepts/study-views.ts › RundeView` (§9).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-attempts-test-"));
  const dbUrl = `file:${path.join(dir, "attempts.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const lex = await import("../src/lib/concepts/concept-module-lexicon");
    const bank = await import("../src/lib/concepts/concept-items-store");
    const views = await import("../src/lib/concepts/concept-item-views");
    const att = await import("../src/lib/concepts/concept-attempts");
    const core = await import("../src/lib/concepts/concept-attempt-grade");
    const rs = await import("../src/lib/concepts/concept-runde-store");
    const rq = await import("../src/lib/concepts/concept-attempt-requests");
    const { gradingPriority } = await import("../src/lib/concepts/concept-team-periods");
    const { cancelRunTasks } = await import("../src/lib/concepts/concept-team-runs");
    const { studyDayNumber, berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    const { requeueGap } = await import("../src/lib/concepts/concept-session");
    type Req = import("../src/lib/concepts/study-views").AttemptRequest;
    type Secret = import("../src/lib/concepts/concept-item-types").ItemSecret;

    const NOW = new Date("2026-10-14T08:00:00Z"); // Wednesday 10:00 Berlin, term
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    let seq = 0;
    const at = (min: number) => new Date(NOW.getTime() + min * 60_000);

    async function world(tag: string, lectureTitle = "Streuungsmaße") {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      const userId = user.id;
      await prisma.appConfig.create({ data: { userId, language: "german" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: lectureTitle, lane: "team", discipline: "statistics", createdAt: at(-9000) } });
      const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
        data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", ...extra },
      });
      const fact = (conceptId: string, subject: string, value: string, extra: Record<string, unknown> = {}) => prisma.conceptFact.create({
        data: { userId, conceptId, lectureId: lecture.id, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject, value,
          keySlot: "subject", text: `${subject}: ${value}`, anchor: `${subject} ist ${value}`, page: 3, status: "verified", verifiedBy: "flash", ...extra },
      });
      const item = (family: string, text: string, secret: Secret, targets: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, family, lane: family === "deep" || family === "chain" ? "depth" : "breadth", text, secret: JSON.stringify(secret),
          targets: JSON.stringify({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...targets }), dedupeKey: `k${++seq}`, status: "live", ...extra },
      });
      const memory = (conceptId: string, unitKind: string, unitId: string, extra: Record<string, unknown> = {}) => prisma.conceptMemory.create({
        data: { userId, conceptId, lectureId: lecture.id, ...MOD, unitKind, unitId, tier: "T1", phase: "review", stability: 4, reps: 2, lastReviewAt: at(-6 * 1440), ...extra },
      });
      /** A Runde as `startRunde` writes one: entries frozen, the queue in code order. */
      const runde = async (key: string, itemIds: string[], o: { criterion?: number; mode?: string; startedAt?: Date } = {}) => {
        const rows = await prisma.conceptItem.findMany({ where: { id: { in: itemIds } } });
        const entries = itemIds.map((id) => {
          const r = rows.find((x) => x.id === id);
          const p = JSON.parse(r?.targets ?? "{}").primary ?? null;
          return { itemId: id, unitKind: p?.kind ?? null, unitId: p?.id ?? null, planKind: "review", criterion: o.criterion ?? 1, formKey: "reverse", minutes: 0.5, exp: r?.exposures ?? 0, nonPromoting: false, examFormat: false };
        });
        return prisma.conceptRunde.create({ data: { userId, key, mode: o.mode ?? "study", semester: MOD.semester, subjectMain: MOD.subjectMain, studyDay: TODAY, items: JSON.stringify(entries), queue: JSON.stringify(itemIds), startedAt: o.startedAt ?? NOW } });
      };
      return { userId, lecture, concept, fact, item, memory, runde };
    }
    const req = (itemId: string, x: Partial<Req> = {}): Req => ({ itemId, clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 20_000, ...x });
    const ok = <T extends { ok: boolean }>(r: T): Exclude<T, { ok: false }> => {
      if (!r.ok) throw new Error(`refused: ${(r as unknown as { error: string }).error}`);
      return r as Exclude<T, { ok: false }>;
    };
    const tasksOf = (userId: string) => prisma.conceptTask.findMany({ where: { userId }, include: { run: { select: { kind: true, periodKey: true, status: true } } } });
    const queueOf = async (id: string) => JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id } })).queue) as string[];
    const graded = async (userId: string, rundeId: string, r: Req, verdict: string, t: Date) => {   // recorded, its micro grade landed as the reducer does
      const x = ok(await att.recordAttempt(userId, rundeId, r, t)), id = x.response.attempt.id;
      await prisma.conceptAttempt.updateMany({ where: { id, status: "pending" }, data: { status: "graded", grader: "micro", verdict, gradedAt: t, version: { increment: 1 } } });
      const landed = await att.landGrade(userId, id);
      return { ...x, response: { ...x.response, attempt: (await att.attemptViews(userId, [id], t))[0], queue: landed.queue ?? x.response.queue } };
    };

    // one statistics world: two confusable terms, an ordered list, a Kern method
    const w = await world("main");
    const sd = await w.concept("Standardabweichung");
    const se = await w.concept("Standardfehler");
    const scales = await w.concept("Skalenniveaus");
    const anova = await w.concept("Varianzanalyse", { kern: true, cardKind: "Method", depth: 2 });
    const fSd = await w.fact(sd.id, "Standardabweichung", "Wurzel der Varianz", { accept: JSON.stringify([{ form: "SD", origin: "page" }]), verifiedBy: "pro" });
    const fSe = await w.fact(se.id, "Standardfehler", "Streuung des Mittelwerts über Stichproben");
    const set = await prisma.conceptFactSet.create({ data: { userId: w.userId, conceptId: scales.id, lectureId: w.lecture.id, handle: "S1", name: "Skalenniveaus", ordered: true, size: 4, status: "complete" } });
    const members = await Promise.all(["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"].map((m, i) =>
      w.fact(scales.id, m, `Skalenniveau ${i + 1}`, { type: "sequence", setId: set.id, setPos: i + 1 })));
    await prisma.conceptFact.create({ data: { userId: w.userId, conceptId: sd.id, lectureId: w.lecture.id, moduleCode: "M5", handle: "F99", type: "definition", facet: "definition", subject: "Streuwertverwerfung", value: "-", text: "x", anchor: "x", page: 1, status: "dropped" } });
    const key = (label: string, ownerId: string, accept: string[] = [], pending: string[] = []): Secret =>
      ({ family: "reverse_cue", key: { label, ownerId, slotType: "term", accept: [{ form: label, origin: "key" }, ...accept.map((form) => ({ form, origin: "page" as const }))], pending } });
    const rcSd = await w.item("reverse_cue", "Wie heißt die Wurzel der Varianz?", key("Standardabweichung", fSd.id, ["SD"], ["Wurzelstreuung"]), { facts: [fSd.id], primary: { kind: "fact", id: fSd.id } });
    const rcSe = await w.item("reverse_cue", "Wie heißt die Streuung des Mittelwerts über Stichproben?", key("Standardfehler", fSe.id), { facts: [fSe.id], primary: { kind: "fact", id: fSe.id } });
    const setItem = await w.item("set_recall", "Nenne die Skalenniveaus in Reihenfolge.", {
      family: "set_recall", ordered: true, members: members.map((m, i) => ({ label: m.subject, accept: [{ form: m.subject, origin: "key" as const }], position: i + 1, factId: m.id })),
    }, { sets: [set.id], primary: { kind: "set", id: set.id } }, { payload: JSON.stringify({ count: 4, ordered: true }) });
    const scItem = await w.item("single_choice", "Was ist die Standardabweichung?", {
      family: "single_choice", factId: fSd.id, options: [
        { text: "Wurzel der Varianz", correct: true, source: "fact", candidateId: null, factIds: [fSd.id], mutation: null, whyWrong: null },
        { text: "Quadrat der Varianz", correct: false, source: "mutation", candidateId: "m1", factIds: [fSd.id], mutation: "number_shift", whyWrong: "Laut Folie: Standardabweichung: Wurzel der Varianz" },
        { text: "Hälfte der Varianz", correct: false, source: "mutation", candidateId: "m2", factIds: [fSd.id], mutation: "number_shift", whyWrong: null },
      ],
    }, { facts: [fSd.id], primary: { kind: "fact", id: fSd.id } }, { lectureOnly: true });
    const stItem = await w.item("statement", "Der Standardfehler beschreibt die Streuung des Mittelwerts über Stichproben.", {
      family: "statement", verdict: "true", factId: fSe.id, mutation: null, correction: { text: fSe.text, factIds: [fSe.id] }, elements: [{ id: "E1", text: fSe.text, factIds: [fSe.id], core: true, kind: "fact" }],
    }, { facts: [fSe.id], primary: { kind: "fact", id: fSe.id } });
    const fwItem = await w.item("forward_cue", "Standardabweichung — was ist das? Ein Satz.", { family: "forward_cue", elements: [{ id: "E1", text: fSd.text, factIds: [fSd.id], core: true, kind: "fact" }] },
      { facts: [fSd.id], primary: { kind: "fact", id: fSd.id } }, { form: "forward" });
    const deepEl = [{ id: "E1", text: "Vergleicht Mittelwerte mehrerer Gruppen", factIds: [fSe.id], core: true, kind: "fact" as const }];
    const deepItem = await w.item("deep", "Grenze die Varianzanalyse vom t-Test ab.", { family: "deep", elements: deepEl, ruleOut: null },
      { cores: [anova.id], primary: { kind: "core", id: anova.id } }, { conceptId: anova.id, depth: 2, form: "contrast", cardKind: "Method" });
    const chainItem = await w.item("chain", "Studie: Varianzanalyse an drei Gruppen.", { family: "chain", steps: [
      { id: "S1", text: "Welche UV und AV?", elements: [{ id: "E1", text: "UV: Gruppe, AV: Wert", factIds: [fSd.id], core: true, kind: "fact" }] },
      { id: "S2", text: "Was zeigt das Ergebnis?", elements: [{ id: "E1", text: "Mittelwerte unterscheiden sich", factIds: [fSe.id], core: true, kind: "fact" }] },
    ] }, { cores: [anova.id], primary: { kind: "core", id: anova.id } }, { conceptId: anova.id, depth: 3, form: "chain", cardKind: "Method" });
    await Promise.all([w.memory(sd.id, "fact", fSd.id), w.memory(se.id, "fact", fSe.id), w.memory(scales.id, "set", set.id), w.memory(anova.id, "core", anova.id)]);

    console.log("§1 module lexicon");
    const other = await world("other");
    const oc = await other.concept("Kovarianz");
    await other.fact(oc.id, "Kovarianz", "gemeinsame Streuung");
    const cache = lex.lexiconCache();
    const L = await lex.moduleLexicon(w.userId, "M5", cache);
    const labels = L.terms.map((t) => t.label);
    check("concept names, fact keys with page forms, list members, seeds of the discipline", labels.includes("Varianzanalyse") && L.terms.some((t) => t.ownerId === fSd.id && t.forms.includes("SD"))
      && L.terms.some((t) => t.ownerKind === "set_member" && t.label === "Ordinalskala") && labels.includes("Kovarianz") && labels.includes("Median"));
    check("no dropped fact, no single-letter seed, no other user's module", !labels.includes("Streuwertverwerfung") && !labels.includes("t") && !L.terms.some((t) => t.ownerId === oc.id));
    check("a seed already named by the module is not added twice", L.terms.filter((t) => t.label === "Standardabweichung" && t.ownerKind === "seed").length === 0);
    check("the lecture of a term is kept (seeds have none)", L.lectureOf.get(`fact:${fSe.id}`) === w.lecture.id && !L.lectureOf.has(L.terms.find((t) => t.ownerKind === "seed")?.id ?? ""));
    check("cached per request", (await lex.moduleLexicon(w.userId, "M5", cache)) === L);
    check("slot types: an attribution's subject is a person, a number's value a number, a value otherwise other",
      lex.slotTypeOf({ type: "attribution", keySlot: "subject" }) === "person" && lex.slotTypeOf({ type: "number", keySlot: "value" }) === "number" && lex.slotTypeOf({ type: "result", keySlot: "value" }) === "other");
    const mw0 = await world("members");
    const mc0 = await mw0.concept("Lagemaße");
    const mset0 = await prisma.conceptFactSet.create({ data: { userId: mw0.userId, conceptId: mc0.id, lectureId: mw0.lecture.id, handle: "S1", name: "Lagemaße", ordered: false, size: 2, status: "complete" } });
    await mw0.fact(mc0.id, "Modus", "", { type: "example", keySlot: "value", setId: mset0.id, setPos: 1, accept: JSON.stringify([{ form: "häufigster Wert", origin: "page" }]) });
    await mw0.fact(mc0.id, "Median", "robust gegen Ausreißer", { type: "property", keySlot: "value", setId: mset0.id, setPos: 2, accept: JSON.stringify([{ form: "robust gegen Ausreißer", origin: "key" }]) });
    const aset0 = await prisma.conceptFactSet.create({ data: { userId: mw0.userId, conceptId: mc0.id, lectureId: mw0.lecture.id, handle: "S2", name: "Annahmen der Regression", ordered: false, size: 2, status: "complete" } });
    await mw0.fact(mc0.id, "Sie", "normalverteilt", { type: "assumption", keySlot: "value", setId: aset0.id, setPos: 1 });
    await mw0.fact(mc0.id, "Die Residuen", "unabhängig", { type: "assumption", keySlot: "value", setId: aset0.id, setPos: 2 });
    const members0 = (await lex.moduleLexicon(mw0.userId, "M5")).terms.filter((t) => t.ownerKind === "set_member");
    check("list members by their label (P8b, review IQ-2, CR-6): an example member by SUBJECT with its ALSO_CALLED form, a feature member by SUBJECT without its VALUE; a pronoun or a claim is no member",
      JSON.stringify(members0.map((t) => [t.label, t.forms])) === JSON.stringify([["Modus", ["häufigster Wert"]], ["Median", []]]), JSON.stringify(members0));

    console.log("§2 bank and drafts");
    const draft = (text: string, status?: "live") => ({ dedupeKey: "q:1:x", ...MOD, lectureId: w.lecture.id, conceptId: sd.id, family: "reverse_cue" as const, lane: "breadth" as const, text,
      secret: key("Standardabweichung", fSd.id), targets: { facts: [fSd.id], sets: [], cores: [], procedures: [], edges: [], primary: null }, ...(status ? { status } : {}) });
    const d1 = await bank.upsertDrafts(w.userId, [draft("Wie heißt sie?")]);
    const d2 = await bank.upsertDrafts(w.userId, [draft("Wie heißt die Wurzel?")]);
    const draftId = d1.ids.get("q:1:x") as string;
    check("a new dedupeKey is created verifying; a re-author rewrites a verifying row", d1.created.length === 1 && d2.updated[0] === draftId
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: draftId } })).text === "Wie heißt die Wurzel?");
    check("setItemStatus is a CAS with a from-guard", (await bank.setItemStatus(w.userId, draftId, "live", { from: ["verifying"] })) && !(await bank.setItemStatus(w.userId, draftId, "retired", { from: ["verifying"] })));
    const d3 = await bank.upsertDrafts(w.userId, [draft("Überschreiben?")]);
    check("a live row is kept as it is", d3.kept[0] === draftId && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: draftId } })).text === "Wie heißt die Wurzel?");
    check("markUnsuitable appends once", (await bank.markUnsuitable(w.userId, fSe.id, "sc")) && (await bank.markUnsuitable(w.userId, fSe.id, "sc"))
      && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: fSe.id } })).unsuitableForms === '["sc"]');
    const avail = await bank.itemAvailability(w.userId, [{ kind: "fact", id: fSd.id }, { kind: "core", id: anova.id }, { kind: "set", id: set.id }]);
    check("availability per unit: live items that serve it (the draft now live too)", avail.get(`fact:${fSd.id}`)?.live === 4 && avail.get(`core:${anova.id}`)?.live === 2 && avail.get(`set:${set.id}`)?.live === 1);

    console.log("§3 serving");
    const lec = (await views.lectureInfo(w.userId, [w.lecture.id])).get(w.lecture.id) ?? null;
    const ctx = { language: "german" as const, mode: "study" as const, lecture: lec, conceptName: "Standardabweichung", exposures: 2, intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 15 };
    const rcView = views.serveItemView(await prisma.conceptItem.findUniqueOrThrow({ where: { id: rcSd.id }, select: bank.ITEM_SELECT }), ctx);
    check("no secret in a served item (key, page form, pending form)", !/Standardabweichung|"SD"|Wurzelstreuung/.test(JSON.stringify(rcView)) && rcView.answerMode === "line" && rcView.gradedBy === "flash");
    check("header rule: a quick item names its lecture, never its concept", rcView.headerLecture === "VL 1 · Streuungsmaße" && rcView.headerConcept === null);
    check("a title holding an answer word is left out (K-U7)", views.titleLeaks("Standardabweichung und Varianz", ["Standardabweichung"]) && !views.titleLeaks("Streuungsmaße", ["Standardabweichung"]));
    const scRow = await prisma.conceptItem.findUniqueOrThrow({ where: { id: scItem.id }, select: bank.ITEM_SELECT });
    const scView = views.serveItemView(scRow, ctx);
    const order = views.optionOrder(scItem.id, 2, 3);
    const keyLetter = views.letterOf(0, order);
    check("options in the seeded order, letters mapped back, „Laut Vorlesung:“ for a lecture-only item",
      scView.options?.map((o) => o.text).join("|") === order.map((i) => ["Wurzel der Varianz", "Quadrat der Varianz", "Hälfte der Varianz"][i]).join("|")
      && views.optionIndexOf(keyLetter, order) === 0 && scView.text.startsWith("Laut Vorlesung: ") && JSON.stringify(scView).indexOf("correct") < 0);
    const dv = views.serveItemView(await prisma.conceptItem.findUniqueOrThrow({ where: { id: deepItem.id }, select: bank.ITEM_SELECT }), { ...ctx, conceptName: "Varianzanalyse" });
    const cv = views.serveItemView(await prisma.conceptItem.findUniqueOrThrow({ where: { id: chainItem.id }, select: bank.ITEM_SELECT }), { ...ctx, conceptName: "Varianzanalyse", chainStep: 1 });
    check("depth 2 names its concept; a chain names the module only and shows its current step", dv.headerConcept === "Varianzanalyse" && dv.headerLecture === "" && dv.confidenceMode === "three"
      && cv.headerConcept === null && cv.chain?.step.key === "S2" && cv.chain.stepCount === 2 && !JSON.stringify(cv).includes("Mittelwerte unterscheiden"));

    console.log("§4 code grades, idempotency, requeues");
    const r1 = await w.runde("3|Statistik II#1@2026-10-14", [rcSd.id, rcSe.id, setItem.id, scItem.id, stItem.id, fwItem.id, deepItem.id, chainItem.id]);
    const aReq = req(rcSd.id, { text: "Standardabweichung" });
    const a1 = await graded(w.userId, r1.id, aReq, "correct", at(1));
    const a1Row = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: a1.response.attempt.id } });
    check("an exact key: the AI's (code's exact match its hint), landed correct, signalled", a1Row.status === "graded" && a1Row.verdict === "correct" && a1Row.grader === "micro"
      && JSON.parse(a1Row.codeResult ?? "{}").edits === 0 && a1Row.signalSentAt !== null && a1.response.attempt.verdict?.result === "correct");
    check("the dials moved and the ReviewLog row exists", (await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: fSd.id } })).lastReviewAt?.getTime() !== at(-6 * 1440).getTime()
      && !!(await prisma.reviewLog.findUnique({ where: { id: `cl_${w.lecture.id}_${TODAY}` } })));
    const predicted = JSON.parse(a1Row.answerPayload ?? "{}").predicted;
    check("a spaced review keeps the dial's predicted recall (calibration, erratum 8), once", typeof predicted === "number" && predicted > 0 && predicted < 1
      && !(await core.keepPredicted(w.userId, a1Row, rcSd, { applied: true, reason: null, units: [{ kind: "fact", id: fSd.id, outcome: "grow", predicted: 0.5, ladderDay: null, nextDay: null, stage: null }], depth: null, reviewLog: null }))
      && !(await core.keepPredicted(w.userId, { ...a1Row, climbContext: "in_session" }, rcSd, { applied: true, reason: null, units: [{ kind: "fact", id: fSd.id, outcome: "grow", predicted: 0.5, ladderDay: null, nextDay: null, stage: null }], depth: null, reviewLog: null })), predicted);
    check("no auto-advance (D5: the view has none); landed correct, the item leaves the queue", !("autoAdvance" in (a1.response.attempt.verdict ?? {})) && !a1.response.queue.includes(rcSd.id) && a1.enqueued);
    const again = ok(await att.recordAttempt(w.userId, r1.id, aReq, at(2)));
    check("idempotent by clientAttemptId: the same attempt, one row, one signal", again.response.attempt.id === a1Row.id
      && (await prisma.conceptAttempt.count({ where: { clientAttemptId: aReq.clientAttemptId } })) === 1);
    const ref = await att.recordAttempt(w.userId, r1.id, req(rcSd.id, { text: "SD" }), at(3));
    check("an item no longer queued: 409 (answered elsewhere)", ref.ok === false && ref.status === 409);
    const foreign = await att.recordAttempt(other.userId, r1.id, req(rcSe.id, { text: "x" }), at(3));
    check("a foreign Runde: 404", foreign.ok === false && foreign.status === 404);
    const a2 = await graded(w.userId, r1.id, req(rcSe.id, { text: "Standardabweichung" }), "wrong", at(4));
    const v2 = a2.response.attempt.verdict;
    check("a minimal pair against the lexicon: wrong, no override (D6: no „Verwechselt“ line, no refusal text)", v2?.result === "wrong" && !v2.overridable && !("confusedWith" in v2));
    check("a miss is requeued 3–5 items later: 3 + answers so far mod 3", (await queueOf(r1.id)).indexOf(rcSe.id) === requeueGap(1)
      && JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r1.id } })).requeues)[0]?.count === 1);
    check("its slide comes from the database — the key fact's anchor and page, never the key", same(v2?.sources.map((x) => [x.page, x.anchor]), [[3, "Standardfehler ist Streuung des Mittelwerts über Stichproben"]]));
    const a3 = await graded(w.userId, r1.id, req(setItem.id, { members: ["Nominalskala", "Intervallskala", "Ordinalskala"] }), "partial", at(5));
    check("a list: the AI's, landed partial, each member's slide in position order", a3.response.attempt.verdict?.result === "partial"
      && a3.response.attempt.verdict.sources.map((x) => x.anchor).join() === members.map((m) => m.anchor).join());
    const wrongLetter = views.letterOf(1, views.optionOrder(scItem.id, 0, 3));
    const a4 = ok(await att.recordAttempt(w.userId, r1.id, req(scItem.id, { choice: wrongLetter ?? "A" }), at(6)));
    check("a single choice: his letter mapped back, wrong; the key fact's slide, no option text or WHY_WRONG (D6)",
      a4.response.attempt.verdict?.result === "wrong" && same(a4.response.attempt.verdict.sources.map((x) => x.anchor), [fSd.anchor]) && !JSON.stringify(a4.response.attempt).includes("Laut Folie"));

    console.log("§5 LLM families: exactly one task");
    const gradeTasks = async (attemptId: string) => (await tasksOf(w.userId)).filter((t) => t.key.startsWith(`gr:${attemptId}`) || JSON.parse(t.input).chain?.includes(attemptId));
    const s5 = ok(await att.recordAttempt(w.userId, r1.id, req(stItem.id, { verdict: true, reason: "Weil er die Streuung der Mittelwerte angibt." }), at(7)));
    const stTasks = await gradeTasks(s5.response.attempt.id);
    check("a statement judged right: pending, ONE micro task (reason) in the Runde's grade run", s5.response.attempt.state === "pending" && s5.enqueued && stTasks.length === 1
      && stTasks[0].role === "grader_micro" && JSON.parse(stTasks[0].input).type === "reason" && stTasks[0].run.periodKey === `runde:${r1.id}` && s5.response.attempt.verdict?.statementTruth === true);
    const s5Row = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: s5.response.attempt.id } });
    check("the pending answer carries its grade run and task (the run view counts it, a stop finds it)", s5Row.runId === stTasks[0].runId && s5Row.gradeTaskId === stTasks[0].id
      && s5.response.attempt.verdict?.result === "dont_know" && s5.response.attempt.queuePos === 1);
    const r2 = await w.runde("3|Statistik II#2@2026-10-14", [stItem.id, fwItem.id, rcSd.id, rcSe.id]);
    const s6 = ok(await att.recordAttempt(w.userId, r2.id, req(stItem.id, { verdict: false }), at(8)));
    check("a statement tapped wrong, no reason: wrong at once by code, no task", s6.response.attempt.state === "graded" && s6.response.attempt.verdict?.result === "wrong" && (await gradeTasks(s6.response.attempt.id)).length === 0);
    const f1 = ok(await att.recordAttempt(w.userId, r2.id, req(fwItem.id, { text: "Die Wurzel aus der Varianz." }), at(9)));
    const fq = await queueOf(r2.id);
    check("a forward cue: pending, ONE micro task, a tentative slot behind the requeued statement", f1.response.attempt.state === "pending" && (await gradeTasks(f1.response.attempt.id)).length === 1
      && fq.join() === [rcSd.id, rcSe.id, stItem.id, fwItem.id].join());
    const fv = f1.response.attempt.verdict;
    check("…and shows the slide as its self-check (neutral, the anchor alone — never the fact's text)", fv?.result === "dont_know" && same(fv.sources.map((x) => x.anchor), [fSd.anchor])
      && !JSON.stringify(fv).includes(fSd.text) && f1.response.attempt.micro === null);
    const r3 = await w.runde("3|Statistik II#3@2026-10-14", [fwItem.id, deepItem.id]);
    const f2 = ok(await att.recordAttempt(w.userId, r3.id, req(fwItem.id, { dontKnow: true }), at(10)));
    check("„Weiß ich nicht“ on a forward cue: graded by code (so steht es auf der Folie), no call", f2.response.attempt.verdict?.result === "dont_know" && !f2.enqueued
      && f2.response.attempt.dontKnow && (await gradeTasks(f2.response.attempt.id)).length === 0);
    const dp = ok(await att.recordAttempt(w.userId, r3.id, req(deepItem.id, { text: "Die Varianzanalyse vergleicht mehr als zwei Gruppen.", confidence: "sure" }), at(11)));
    const dTasks = await gradeTasks(dp.response.attempt.id);
    check("a deep answer: pending, ONE grader_deep task, never requeued", dp.response.attempt.state === "pending" && dTasks.length === 1 && dTasks[0].role === "grader_deep"
      && !(await queueOf(r3.id)).includes(deepItem.id) && dp.response.attempt.confidence === "sure");
    const outOfOrder = await att.recordAttempt(w.userId, r1.id, req(chainItem.id, { stepId: "S2", text: "x" }), at(12));
    const c1 = ok(await att.recordAttempt(w.userId, r1.id, req(chainItem.id, { stepId: "S1", text: "UV Gruppe, AV Wert", confidence: "unsure" }), at(12)));
    check("a chain step out of order: 409; step 1 stored, no task yet, the next step with its reference", outOfOrder.ok === false && outOfOrder.status === 409
      && (await gradeTasks(c1.response.attempt.id)).length === 0 && c1.response.attempt.next?.stepId === "S2" && !!c1.response.attempt.next.reference.includes("(S. 3)"));
    const c2 = ok(await att.recordAttempt(w.userId, r1.id, req(chainItem.id, { stepId: "S2", text: "Die Mittelwerte unterscheiden sich.", confidence: "unsure" }), at(13)));
    const cTasks = await gradeTasks(c2.response.attempt.id);
    check("the last step: ONE grade task for the whole chain", cTasks.length === 1 && cTasks[0].key === `gr:${c2.response.attempt.id}`
      && JSON.stringify(JSON.parse(cTasks[0].input).chain) === JSON.stringify([c1.response.attempt.id, c2.response.attempt.id]) && !(await queueOf(r1.id)).includes(chainItem.id));
    check("every step answer carries the chain's one grade task", (await prisma.conceptAttempt.findMany({ where: { id: { in: [c1.response.attempt.id, c2.response.attempt.id] } } }))
      .every((x) => x.gradeTaskId === cTasks[0].id && x.runId === cTasks[0].runId && x.status === "pending"));
    const pend = ok(await att.recordAttempt(w.userId, r2.id, req(rcSd.id, { text: "Wurzelstreuung" }), at(14)));
    const pt = await gradeTasks(pend.response.attempt.id);
    check("a model form not on the page: pending, ONE micro task (term)", pend.response.attempt.state === "pending" && pt.length === 1 && JSON.parse(pt[0].input).type === "term");
    const mw = await world("mock");
    const mc = await mw.concept("Median");
    const mf = await mw.fact(mc.id, "Median", "mittlerer Wert");
    const mRc = await mw.item("reverse_cue", "Wie heißt der mittlere Wert?", key("Median", mf.id), { facts: [mf.id], primary: { kind: "fact", id: mf.id } });
    const mr = await mw.runde("mock:m1", [mRc.id], { mode: "mock" });
    const ma = ok(await att.recordAttempt(mw.userId, mr.id, req(mRc.id, { text: "Median" }), at(15)));
    check("a mock answer is sealed: no verdict, no signal", ma.response.attempt.state === "sealed" && ma.response.attempt.verdict === null
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: ma.response.attempt.id } })).signalSentAt === null);

    console.log("§6 in-session criterion");
    const cw = await world("crit");
    const cc = await cw.concept("Median");
    const cf = await cw.fact(cc.id, "Median", "mittlerer Wert");
    await cw.memory(cc.id, "fact", cf.id, { phase: "new", reps: 0, stability: 1, lastReviewAt: null });
    const cItem = await cw.item("reverse_cue", "Wie heißt der mittlere Wert einer geordneten Reihe?", key("Median", cf.id), { facts: [cf.id], primary: { kind: "fact", id: cf.id } });
    const fill = await Promise.all([1, 2, 3, 4, 5].map((i) => cw.item("reverse_cue", `Füllfrage ${i}?`, key(`Begriff${i}`, `x${i}`), {})));
    const cr = await cw.runde("3|Statistik II#1@2026-10-14", [cItem.id, ...fill.map((f) => f.id)], { criterion: 2 });
    const k1 = await graded(cw.userId, cr.id, req(cItem.id, { text: "Median" }), "correct", at(20));
    check("an intake unit (criterion 2): the first correct comes back ≥ 4 items later", (await queueOf(cr.id)).indexOf(cItem.id) >= 4 && k1.response.attempt.verdict?.result === "correct");
    const k2 = await graded(cw.userId, cr.id, req(cItem.id, { text: "Median" }), "correct", at(21));
    const k2Row = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: k2.response.attempt.id } });
    check("the second correct settles it (in-session context)", !(await queueOf(cr.id)).includes(cItem.id) && k2Row.climbContext === "in_session" && k2Row.requeueIndex === 1);

    console.log("§7 taps");
    const ow = await world("override");
    const oc1 = await ow.concept("Standardabweichung");
    const of1 = await ow.fact(oc1.id, "Standardabweichung", "Wurzel der Varianz");
    await ow.memory(oc1.id, "fact", of1.id, { phase: "new", reps: 0, stability: 1, lastReviewAt: null });
    const oItem = await ow.item("reverse_cue", "Wie heißt die Wurzel der Varianz?", key("Standardabweichung", of1.id), { facts: [of1.id], primary: { kind: "fact", id: of1.id } });
    const ofill = await Promise.all([1, 2, 3, 4].map((i) => ow.item("reverse_cue", `Frage ${i}?`, key(`Wort${i}`, `y${i}`), {})));
    const orr = await ow.runde("3|Statistik II#1@2026-10-14", [oItem.id, ...ofill.map((f) => f.id)]);
    const o1 = ok(await att.recordAttempt(ow.userId, orr.id, req(oItem.id, { text: "Sdandartapweichunk" }), at(30)));
    const o1Row = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: o1.response.attempt.id } });
    check("no match [owner, 2026-10-19]: no code „falsch“ — the micro-grader's (pending, one term task)", o1Row.status === "pending" && o1Row.grader === "micro" && o1.enqueued === true);
    // The micro-grader says „falsch“ (as its reducer lands it): graded, its no_match match kept.
    await prisma.conceptAttempt.update({ where: { id: o1Row.id }, data: { status: "graded", verdict: "wrong", gradedAt: at(30), version: { increment: 1 } } });
    const o1View = (await att.attemptViews(ow.userId, [o1Row.id], at(30)))[0];
    check("…graded „falsch“ by the micro-grader, a slip of the key: „Ich meinte das“ offered", o1View.verdict?.result === "wrong" && o1View.verdict.overridable === true);
    const ov = ok(await att.overrideAttempt(ow.userId, o1.response.attempt.id, at(31)));
    const ovRow = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: o1.response.attempt.id } });
    const eq = (await tasksOf(ow.userId)).find((t) => t.key === `chk:eq:${ovRow.id}`);
    check("override: counted right for the Runde, a weak event (grader and context override), no growth", ovRow.grader === "override" && ovRow.climbContext === "override"
      && ovRow.verdict === "correct" && ov.attempt.countsAs === "weak" && !(ov.queue ?? []).includes(oItem.id) && (await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: of1.id } })).reps === 0);
    check("override: a meant_that flag and ONE equivalence check (class 0), never ACCEPT", !!eq && eq.role === "item_check" && eq.priorityClass === 0
      && JSON.parse(eq.input).purpose === "equivalence" && (await prisma.conceptItemFlag.count({ where: { attemptId: ovRow.id, kind: "meant_that" } })) === 1
      && !(await prisma.conceptItem.findUniqueOrThrow({ where: { id: oItem.id } })).secret.includes("Sdandartapweichunk"));
    check("a second override is refused or a no-op", (await att.overrideAttempt(ow.userId, ovRow.id, at(32))).ok === true && (await prisma.conceptItemFlag.count({ where: { attemptId: ovRow.id } })) === 1);

    const rp = ok(await att.reportItem(w.userId, rcSe.id, { reason: "wrong_key", note: "Folie 3 sagt es anders", attemptId: a2.response.attempt.id }, at(40)));
    const rcRow = await prisma.conceptItem.findUniqueOrThrow({ where: { id: rcSe.id } });
    const revTasks = (await tasksOf(w.userId)).filter((t) => t.run.periodKey === `reverify:${rcSe.id}`);
    check("report: the item is reported, his answers in the Runde void, it leaves the queue", rcRow.status === "reported" && rp.voided
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: a2.response.attempt.id } })).status === "void" && !(rp.queue ?? []).includes(rcSe.id));
    check("report (wrong key): a flag, the item re-check, a pro fact recheck and the resolve", (await prisma.conceptItemFlag.count({ where: { itemId: rcSe.id, kind: "report", reason: "wrong_key" } })) === 1
      && revTasks.map((t) => t.role).sort().join() === "item_check,resolve,verifier");
    const flag = await prisma.conceptItemFlag.findFirstOrThrow({ where: { itemId: rcSe.id, kind: "report" } });
    check("report: the report count goes up; the flag keeps his note, answer and the re-check's task ids", rcRow.reportCount === 1 && flag.note === "Folie 3 sagt es anders"
      && flag.answer === "Standardabweichung" && JSON.stringify((JSON.parse(flag.taskIds) as string[]).sort()) === JSON.stringify(revTasks.map((t) => t.id).sort())
      && revTasks.find((t) => t.role === "verifier")?.tier === "pro");
    const sw = await world("slide");
    const sc2 = await sw.concept("Median");
    const sf = await sw.fact(sc2.id, "Median", "mittlerer Wert");
    const sItems = await Promise.all([1, 2].map((i) => sw.item("reverse_cue", `Median ${i}?`, key("Median", sf.id), { facts: [sf.id], primary: { kind: "fact", id: sf.id } })));
    ok(await att.reportItem(sw.userId, sItems[0].id, { reason: "slide_differs" }, at(41)));
    check("„Folie sagt etwas anderes“: the fact and its other items are suspended at once", (await prisma.conceptFact.findUniqueOrThrow({ where: { id: sf.id } })).status === "suspended"
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: sItems[1].id } })).status === "suspended");

    const run3 = await prisma.conceptRun.findFirstOrThrow({ where: { userId: w.userId, periodKey: `runde:${r3.id}` } });
    await cancelRunTasks(run3.id, at(42));
    const ung = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: dp.response.attempt.id } });
    const rg = ok(await att.regradeAttempt(w.userId, ung.id, at(43)));
    const g1 = (await tasksOf(w.userId)).find((t) => t.key === `gr:${ung.id}:g1`);
    check("a stop leaves the answer ungraded; one tap re-queues it (g1) in a run of its own", ung.status === "ungraded" && rg.attempt.state === "pending" && rg.enqueued
      && g1?.run.periodKey === `regrade:${ung.id}:1` && g1.status === "queued");
    check("regrade of an answer not ungraded: nothing new", (await att.regradeAttempt(w.userId, a1Row.id, at(44))).ok === false);

    await prisma.conceptAttempt.update({ where: { id: f1.response.attempt.id }, data: { status: "graded", grader: "micro", verdict: "partial", gradedAt: at(45) } });
    const ap = ok(await att.requestAppeal(w.userId, f1.response.attempt.id, "Die Wurzel der Varianz steht auf Folie 3.", at(46)));
    check("Einspruch: pending, ONE appeal task in its own run; a second one refused", ap.attempt.appeal?.state === "pending"
      && (await tasksOf(w.userId)).filter((t) => t.key === `ap:${f1.response.attempt.id}` && t.run.kind === "appeal").length === 1
      && (await att.requestAppeal(w.userId, f1.response.attempt.id, "nochmal", at(47))).ok === false);

    console.log("§8 grades landing, confident errors, the RETRY");
    await att.landGrade(w.userId, f1.response.attempt.id);
    const r2Row = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r2.id } });
    check("a landed micro miss re-slots the item in its open Runde (requeue counted)", JSON.parse(r2Row.queue).includes(fwItem.id)
      && JSON.parse(r2Row.requeues).some((x: { itemId: string; count: number }) => x.itemId === fwItem.id && x.count === 1)
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: f1.response.attempt.id } })).signalSentAt !== null);
    const hw = await world("hyper");
    const hc = await hw.concept("Standardabweichung");
    const hf = await hw.fact(hc.id, "Standardabweichung", "Wurzel der Varianz", { verifiedBy: "pro" });
    await hw.memory(hc.id, "fact", hf.id);
    const hItem = await hw.item("reverse_cue", "Wie heißt die Wurzel der Varianz?", key("Standardabweichung", hf.id), { facts: [hf.id], primary: { kind: "fact", id: hf.id } });
    const hr = await hw.runde("3|Statistik II#1@2026-10-14", [hItem.id]);
    // the gate runs when the AI's „falsch“ on „Standardfehler“ lands
    const h1 = await graded(hw.userId, hr.id, req(hItem.id, { text: "Standardfehler" }), "wrong", at(50));
    check("sure and wrong on a reviewed unit with a pro-verified key: confirmed at once, next-day priority",
      h1.response.attempt.confidentError === "confirmed" && (await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: hf.id } })).highConfError === true);
    const hRow = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: h1.response.attempt.id } });
    check("a refuted confident error voids the answer and suspends the item", (await core.setConfidentError(hw.userId, hRow.id, "refuted"))
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: hRow.id } })).status === "void" && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: hItem.id } })).status === "suspended");

    const dAtt = dp.response.attempt.id;
    await prisma.conceptAttempt.update({ where: { id: dAtt }, data: { status: "graded", grader: "deep", verdict: "fail", recall: 1, op: "fail", mastery: 40, gradedAt: at(55),
      elements: JSON.stringify([{ id: "E1", mark: "absent", quote: null, verified: false }]) } });
    const retryId = await bank.createRetryItem(w.userId, dAtt, { text: "Schreib aus dem Gedächtnis auf, was deiner Antwort eben gefehlt hat.", elements: deepEl }, at(56));
    const r4 = await w.runde("3|Statistik II#4@2026-10-14", [rcSd.id, stItem.id, setItem.id, scItem.id], { startedAt: at(56) });
    check("a RETRY is not served before its result is seen", !(await queueOf(r4.id)).includes(retryId as string));
    const seen = ok(await att.markSeen(w.userId, dAtt, at(57)));
    const q3 = await queueOf(r3.id);
    // [P10 review] two open Runden: its answer's own (r3) takes it, never the newer r4; the reply names r3
    check("seen: the RETRY enters its answer's own open Runde behind its queue, rendering its parent result first (K-U2)", q3.join() === `${fwItem.id},${retryId}`
      && !(await queueOf(r4.id)).includes(retryId as string) && seen.rundeId === r3.id && seen.queue?.includes(retryId as string) === true
      && seen.appended[0]?.id === retryId && seen.appended[0].retryOf?.result.verdict === "fail" && seen.appended[0].headerConcept === "Varianzanalyse");
    check("the deep result quotes its element's slide (D6: no gaps, no RETRY note), the RETRY linked", same(seen.attempt.deep?.sources.map((x) => x.anchor), [fSe.anchor])
      && seen.attempt.retry?.itemId === retryId);

    console.log("§9 Runde store");
    check("an unplanned key starts nothing", (await rs.startRunde(w.userId, "3|Statistik II#9@2026-10-14", at(60))) === null);
    const resumed = await rs.startRunde(w.userId, r1.key, at(61));
    check("a started key is resumed as it is (any device)", resumed?.id === r1.id && resumed.items.length === 8 && resumed.attempts.length >= 5);
    check("the Runde view carries exactly the fields of study-views.ts › RundeView", Object.keys(resumed ?? {}).sort().join() === ["id", "key", "mode", "moduleCode", "moduleName",
      "serverNow", "startedAt", "endsAt", "predicted", "items", "queue", "attempts", "pending", "gradingDelayed", "summary", "mockResult"].sort().join());
    const open3 = await rs.fetchRunde(w.userId, r3.id, at(62));
    const view3 = await rs.endRunde(w.userId, r3.id, at(62));
    check("an open Runde with a queue has no summary; ended, it shows one (study exposures never count)", open3?.summary === null && !!view3?.summary && view3.summary.total === 2
      && view3.summary.firstTry === 0 && view3.summary.deepGraded === 1 && open3.queue.join() === `${fwItem.id},${retryId}`);
    const bgRun = await prisma.conceptRun.create({ data: { userId: w.userId, kind: "upload", priorityClass: 2, callCap: 10 } });
    await prisma.conceptTask.create({ data: { runId: bgRun.id, userId: w.userId, key: "reader:0", role: "reader", priorityClass: 2, status: "running", laneId: "abo:login1" } });
    const v1 = await rs.fetchRunde(w.userId, r1.id, at(63));
    check("gradingDelayed while a background task holds the Abo lane and a grade waits (K-U4)", v1?.gradingDelayed === true && (v1.pending ?? 0) > 0);
    const gradeRun = await prisma.conceptRun.findFirstOrThrow({ where: { userId: w.userId, periodKey: `runde:${r1.id}` } });
    const runningGrade = await prisma.conceptTask.create({ data: { runId: gradeRun.id, userId: w.userId, key: "gr:elsewhere", role: "grader_micro", priorityClass: 0, status: "running", laneId: "abo:login2" } });
    check("…but not while a grade runs on another lane (a second login is free for grading)", (await rs.fetchRunde(w.userId, r1.id, at(63)))?.gradingDelayed === false);
    await prisma.conceptTask.delete({ where: { id: runningGrade.id } });
    check("a foreign Runde is not his", (await rs.fetchRunde(other.userId, r1.id, at(63))) === null);
    await prisma.conceptAttempt.create({ data: { userId: w.userId, itemId: rcSd.id, clientAttemptId: "long", rundeId: r4.id, studyDay: TODAY, answerMs: 125 * 60_000, status: "void", submittedAt: at(64) } });
    check("minutes done today sum every answer's time", (await att.minutesDoneToday(w.userId, at(65))) >= 125);
    const ended = await rs.endRunde(w.userId, r4.id, at(66));
    const night = await prisma.conceptTask.findFirst({ where: { userId: w.userId, key: "plan_night" }, include: { run: true } });
    check("ending a Runde past the day's budget enqueues tomorrow's night run, startable now (K-U3)", ended?.summary !== null
      && (await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r4.id } })).status === "done" && night?.run.kind === "night" && night.run.periodKey === "night:2026-10-15" && (night.notBefore?.getTime() ?? Infinity) <= at(66).getTime());
    const med = await att.formMedians(w.userId);
    check("form medians: first-serve practice answers with a time, per form (study exposures and requeues left out)", (med.reverse?.n ?? 0) >= 3 && med.reverse?.median === 0.333
      && !("" in med));

    console.log("§10 edges: typos, letters, study, lists, chains, give-ups, RETRYs, relearn headers, the next Runde");
    // a typo of the key is accepted as fuzzy although the lexicon also holds the concept of that name
    const tw = await world("typo");
    const tc = await tw.concept("Standardabweichung");
    const tf = await tw.fact(tc.id, "Standardabweichung", "Wurzel der Varianz");
    const tItem = await tw.item("reverse_cue", "Wie heißt die Wurzel der Varianz?", key("Standardabweichung", tf.id), { facts: [tf.id], primary: { kind: "fact", id: tf.id } });
    const tSc = await tw.item("single_choice", "Was ist die Standardabweichung?", {
      family: "single_choice", factId: tf.id, options: [
        { text: "Wurzel der Varianz", correct: true, source: "fact", candidateId: null, factIds: [tf.id], mutation: null, whyWrong: null },
        { text: "Quadrat der Varianz", correct: false, source: "mutation", candidateId: "m1", factIds: [tf.id], mutation: "number_shift", whyWrong: null },
        { text: "Hälfte der Varianz", correct: false, source: "mutation", candidateId: "m2", factIds: [tf.id], mutation: "number_shift", whyWrong: null },
      ],
    }, { facts: [tf.id], primary: { kind: "fact", id: tf.id } });
    await tw.memory(tc.id, "fact", tf.id);
    const tr = await tw.runde("3|Statistik II#1@2026-10-14", [tItem.id, tSc.id]);
    const ty = await graded(tw.userId, tr.id, req(tItem.id, { text: "Standardabweichnug" }), "correct", at(70));
    const tyv = ty.response.attempt.verdict;
    check("a typo: „Richtig“ (no „geschrieben“, D6), counted correct, out of the queue", tyv?.result === "correct"
      && ty.response.attempt.countsAs === "correct" && !ty.response.queue.includes(tItem.id));
    const badLetter = await att.recordAttempt(tw.userId, tr.id, req(tSc.id, { choice: "Z" }), at(71));
    const noLetter = await att.recordAttempt(tw.userId, tr.id, req(tSc.id, {}), at(71));
    check("a letter no option has, or none at all: 400, nothing stored", badLetter.ok === false && badLetter.status === 400 && noLetter.ok === false && noLetter.status === 400
      && (await prisma.conceptAttempt.count({ where: { userId: tw.userId, itemId: tSc.id } })) === 0);
    const giveUpSc = ok(await att.recordAttempt(tw.userId, tr.id, req(tSc.id, { dontKnow: true }), at(72)));
    check("„Weiß ich nicht“ on a single choice: wrong by code, the key fact's slide shown, never overridable", giveUpSc.response.attempt.verdict?.result === "dont_know"
      && giveUpSc.response.attempt.dontKnow && giveUpSc.response.attempt.verdict.sources.length === 1 && !giveUpSc.response.attempt.verdict.overridable);
    const tr2 = await tw.runde("3|Statistik II#2@2026-10-14", [tSc.id]);
    const tPick = ok(await att.recordAttempt(tw.userId, tr2.id, req(tSc.id, { choice: views.letterOf(2, views.optionOrder(tSc.id, 0, 3)) ?? "C" }), at(73)));
    check("a wrong pick without „geraten“ on a reviewed unit is a confident error (the option is his answer, no text needed)",
      tPick.response.attempt.confidentError === "checking");

    // KEY_ALT (P8b): an English deck's key answered in German — correct, the result shows
    // „KEY_ALT (KEY)“, and a header never shows either form (K-U7)
    const kw = await world("keyalt", "Standardfehler und Stichproben");
    await prisma.conceptLecture.update({ where: { id: kw.lecture.id }, data: { language: "english" } });
    const kc = await kw.concept("standard error");
    const kf = await kw.fact(kc.id, "standard error", "spread of the sample mean across samples");
    const kSecret: Secret = { family: "reverse_cue", key: { label: "standard error", ownerId: kf.id, slotType: "term", accept: [{ form: "standard error", origin: "key" }], pending: [], keyAlt: "Standardfehler" } };
    const kItem = await kw.item("reverse_cue", "Wie heißt die Streuung des Stichprobenmittelwerts über Stichproben?", kSecret, { facts: [kf.id], primary: { kind: "fact", id: kf.id } });
    await kw.memory(kc.id, "fact", kf.id);
    const kLec = (await views.lectureInfo(kw.userId, [kw.lecture.id])).get(kw.lecture.id) ?? null;
    const kView = views.serveItemView(await prisma.conceptItem.findUniqueOrThrow({ where: { id: kItem.id }, select: bank.ITEM_SELECT }), { ...ctx, lecture: kLec, conceptName: "standard error" });
    check("KEY_ALT is an answer word: a lecture title holding it stays out of the header, the served item holds neither form",
      views.answerWordsOf(kSecret).includes("Standardfehler") && kView.headerLecture === "VL 1" && !/Standardfehler|standard error/.test(JSON.stringify(kView)), kView.headerLecture);
    const kr = await kw.runde("3|Statistik II#1@2026-10-14", [kItem.id]);
    const ka = await graded(kw.userId, kr.id, req(kItem.id, { text: "Standardfehler" }), "correct", at(75));
    check("the request-language term is correct; the result shows the slide's words", ka.response.attempt.verdict?.result === "correct"
      && same(ka.response.attempt.verdict.sources.map((x) => x.anchor), [kf.anchor]), JSON.stringify(ka.response.attempt.verdict));
    // …and a list of that deck (review CR-2): each member's KEY_ALT counts, the result shows „KEY_ALT (KEY)“ per member
    const kset = await prisma.conceptFactSet.create({ data: { userId: kw.userId, conceptId: kc.id, lectureId: kw.lecture.id, handle: "S1", name: "measures of spread", ordered: false, size: 2, status: "complete" } });
    const kmem = await Promise.all(["variance", "range"].map((m, i) => kw.fact(kc.id, m, `spread ${i + 1}`, { setId: kset.id, setPos: i + 1 })));
    await kw.memory(kc.id, "set", kset.id);
    const kList = await kw.item("set_recall", "Nenne die zwei measures of spread.", { family: "set_recall", ordered: false, members: kmem.map((m, i) => ({ label: m.subject,
      accept: [{ form: m.subject, origin: "key" as const }], position: i + 1, factId: m.id, keyAlt: ["Varianz", "Spannweite"][i] })) }, { sets: [kset.id], primary: { kind: "set", id: kset.id } }, { payload: JSON.stringify({ count: 2, ordered: false }) });
    const kl = await graded(kw.userId, (await kw.runde("3|Statistik II#1@2026-10-15", [kList.id])).id, req(kList.id, { members: ["Varianz", "Spannweite"] }), "correct", at(76));
    check("a list member's request-language name is correct; the result shows each member's slide", kl.response.attempt.verdict?.result === "correct"
      && same(kl.response.attempt.verdict.sources.map((x) => x.anchor), kmem.map((m) => m.anchor)), JSON.stringify(kl.response.attempt.verdict));

    // „Erst ansehen“: intake items only; a repeated tap returns the same exposure
    const sw2 = await world("study");
    const stc = await sw2.concept("Median");
    const stf = await sw2.fact(stc.id, "Median", "mittlerer Wert einer geordneten Reihe");
    await sw2.memory(stc.id, "fact", stf.id, { phase: "new", reps: 0, stability: 1, lastReviewAt: null });
    const stItem2 = await sw2.item("reverse_cue", "Wie heißt der mittlere Wert einer geordneten Reihe?", key("Median", stf.id), { facts: [stf.id], primary: { kind: "fact", id: stf.id } });
    const stFill = await Promise.all([1, 2, 3, 4, 5].map((i) => sw2.item("reverse_cue", `Füllfrage ${i}?`, key(`Begriff${i}`, `z${i}`), {})));
    const sr = await sw2.runde("3|Statistik II#1@2026-10-14", [stItem2.id, ...stFill.map((f) => f.id)], { criterion: 2 });
    const entriesSr = JSON.parse(sr.items) as { itemId: string; planKind: string }[];
    entriesSr[0].planKind = "intake";
    await prisma.conceptRunde.update({ where: { id: sr.id }, data: { items: JSON.stringify(entriesSr) } });
    const notIntake = await att.recordStudy(sw2.userId, sr.id, stFill[0].id, at(80));
    const st1 = ok(await att.recordStudy(sw2.userId, sr.id, stItem2.id, at(80)));
    const st2 = ok(await att.recordStudy(sw2.userId, sr.id, stItem2.id, at(81)));
    const srRow = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: sr.id } });
    check("„Erst ansehen“ on an item that is no intake: 409", notIntake.ok === false && notIntake.status === 409);
    check("„Erst ansehen“: the fact with its anchor (neutral), no credit, no miss, the item back as a recall 3–5 items later", st1.response.attempt.verdict?.result === "dont_know"
      && st1.response.attempt.verdict.sources[0]?.anchor === "Median ist mittlerer Wert einer geordneten Reihe" && st1.response.attempt.countsAs === "void"
      && JSON.parse(srRow.queue).indexOf(stItem2.id) === requeueGap(0) && JSON.parse(srRow.requeues).length === 0);
    check("a repeated tap returns the same exposure and moves nothing", st2.response.attempt.id === st1.response.attempt.id
      && (await prisma.conceptAttempt.count({ where: { rundeId: sr.id } })) === 1 && srRow.version === sr.version + 1);
    const stRecall = ok(await att.recordAttempt(sw2.userId, sr.id, req(stItem2.id, { text: "Median" }), at(82)));
    const stRow = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: stRecall.response.attempt.id } });
    check("the recall after it is in-session (feeds the intake criterion only)", stRow.climbContext === "in_session" && stRow.requeueIndex === 1);

    // „Ich meinte das“ on a list: counted, a weak event, but no equivalence check (a list line has no key of its own)
    const lw = await world("list");
    const lc = await lw.concept("Lagemaße");
    const lset = await prisma.conceptFactSet.create({ data: { userId: lw.userId, conceptId: lc.id, lectureId: lw.lecture.id, handle: "S1", name: "Lagemaße", ordered: false, size: 3, status: "complete" } });
    const lmem = await Promise.all(["Modus", "Median", "Mittelwert"].map((m, i) => lw.fact(lc.id, m, `Lagemaß ${i + 1}`, { setId: lset.id, setPos: i + 1 })));
    await lw.memory(lc.id, "set", lset.id);
    const lItem = await lw.item("set_recall", "Nenne die drei Lagemaße.", {
      family: "set_recall", ordered: false, members: lmem.map((m, i) => ({ label: m.subject, accept: [{ form: m.subject, origin: "key" as const }], position: i + 1, factId: m.id })),
    }, { sets: [lset.id], primary: { kind: "set", id: lset.id } }, { payload: JSON.stringify({ count: 3, ordered: false }) });
    const lr = await lw.runde("3|Statistik II#1@2026-10-14", [lItem.id]);
    // [P9h5 review, FID-4] „Zentralwert“ shares the head of the open „Mittelwert“: a near line, the micro-grader's (pending); „Mettlewart“
    // none, yet a slip of it ([owner, 2026-11-01]: another term — „Spannweite“ — no longer offers „Ich meinte das“, test-concept-match-p9f.ts §5)
    const near = ok(await att.recordAttempt(lw.userId, (await lw.runde("3|Statistik II#2@2026-10-14", [lItem.id])).id, req(lItem.id, { members: ["Modus", "Median", "Zentralwert"] }), at(89)));
    const la = await graded(lw.userId, lr.id, req(lItem.id, { members: ["Modus", "Median", "Mettlewart"] }), "partial", at(90)), lv = la.response.attempt.verdict;
    const laRow = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: la.response.attempt.id } });
    check("a list with an unknown line: the AI's, landed partial with „Ich meinte das“, the lines kept as his answer (a near line: pending)", laRow.grader === "micro"
      && lv?.result === "partial" && lv.overridable === true && laRow.answerText === "Modus\nMedian\nMettlewart"
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: near.response.attempt.id } })).status === "pending");
    const lo = ok(await att.overrideAttempt(lw.userId, la.response.attempt.id, at(91)));
    check("override on a list: counted right (weak), a meant_that flag, no equivalence task, nothing to kick", lo.attempt.countsAs === "weak" && !lo.enqueued
      && (await prisma.conceptItemFlag.count({ where: { attemptId: la.response.attempt.id, kind: "meant_that" } })) === 1
      && (await prisma.conceptTask.count({ where: { userId: lw.userId, NOT: [near.response.attempt.id, laRow.id].map((id) => ({ key: { startsWith: `gr:${id}` } })) } })) === 0);

    // a chain he leaves unfinished: ended, its steps are ungraded; a tap on step 1 regrades it through the last step answered
    const chw = await world("chain");
    const chc = await chw.concept("t-Test", { kern: true, cardKind: "Method", depth: 3 });
    const chf = await chw.fact(chc.id, "t-Test", "vergleicht zwei Mittelwerte");
    await chw.memory(chc.id, "core", chc.id);
    const chItem = await chw.item("chain", "Studie: t-Test an zwei Gruppen.", { family: "chain", steps: [
      { id: "S1", text: "Welche UV und AV?", elements: [{ id: "E1", text: "UV Gruppe, AV Wert", factIds: [chf.id], core: true, kind: "fact" }] },
      { id: "S2", text: "Was zeigt das Ergebnis?", elements: [{ id: "E1", text: "Mittelwerte unterscheiden sich", factIds: [chf.id], core: true, kind: "fact" }] },
      { id: "S3", text: "Was schränkt die Aussage ein?", elements: [{ id: "E1", text: "Nur zwei Gruppen", factIds: [chf.id], core: true, kind: "fact" }] },
    ] }, { cores: [chc.id], primary: { kind: "core", id: chc.id } }, { conceptId: chc.id, depth: 3, form: "chain", cardKind: "Method" });
    const chr = await chw.runde("3|Statistik II#1@2026-10-14", [chItem.id]);
    const ch1 = ok(await att.recordAttempt(chw.userId, chr.id, req(chItem.id, { stepId: "S1", text: "UV ist die Gruppe.", confidence: "unsure" }), at(100)));
    const ch2 = ok(await att.recordAttempt(chw.userId, chr.id, req(chItem.id, { stepId: "S2", text: "Die Mittelwerte unterscheiden sich.", confidence: "unsure" }), at(101)));
    check("a chain step's reference is the cited fact's anchor from the database (D6: the slide's words, never the fact's text), with its page",
      ch1.response.attempt.next?.reference === `Referenz: „${chf.anchor}“ (S. 3)`, ch1.response.attempt.next?.reference);
    check("mid-chain the chain stays at the head of the queue he sees (never skipped as pending)", ch1.response.queue.join() === chItem.id && ch2.response.queue.join() === chItem.id
      && (await rs.fetchRunde(chw.userId, chr.id, at(101)))?.queue.join() === chItem.id);
    const chEnd = await rs.endRunde(chw.userId, chr.id, at(102));
    const chRows = await prisma.conceptAttempt.findMany({ where: { rundeId: chr.id }, orderBy: { submittedAt: "asc" } });
    check("ended before its last step: both step answers ungraded (never counted), no task, the summary says so", chRows.every((x) => x.status === "ungraded" && x.gradeTaskId === null)
      && (await prisma.conceptTask.count({ where: { userId: chw.userId, role: "grader_deep" } })) === 0 && chEnd?.summary?.ungraded === 1 && chEnd.summary.deepPending === 0);
    const chRg = ok(await att.regradeAttempt(chw.userId, ch1.response.attempt.id, at(103)));
    const chTask = await prisma.conceptTask.findFirst({ where: { userId: chw.userId, role: "grader_deep" }, include: { run: true } });
    check("a regrade tapped on step 1 grades the chain once, through the last step answered (both steps in the call)", chRg.enqueued && chRg.attempt.id === ch1.response.attempt.id
      && chTask?.key === `gr:${ch2.response.attempt.id}:g1` && JSON.stringify(JSON.parse(chTask.input).chain) === JSON.stringify([ch1.response.attempt.id, ch2.response.attempt.id])
      && chTask.run.periodKey === `runde:${chr.id}` && (await prisma.conceptAttempt.findMany({ where: { rundeId: chr.id } })).every((x) => x.status === "pending" && x.gradeTaskId === chTask.id));
    const chAgain = await att.regradeAttempt(chw.userId, ch2.response.attempt.id, at(104));
    check("a second tap while it is being graded changes nothing", chAgain.ok === true && !chAgain.enqueued && (await prisma.conceptTask.count({ where: { userId: chw.userId, role: "grader_deep" } })) === 1);
    // a Runde left open on an earlier study day is abandoned by the next start
    const old = await chw.runde("3|Statistik II#1@2026-10-13", [chItem.id]);
    await prisma.conceptRunde.update({ where: { id: old.id }, data: { studyDay: TODAY - 1 } });
    await prisma.conceptAttempt.create({ data: { userId: chw.userId, itemId: chItem.id, clientAttemptId: "old-s1", rundeId: old.id, studyDay: TODAY - 1, stepId: "S1", status: "pending", grader: "deep", submittedAt: at(-1440) } });
    await rs.startRunde(chw.userId, "3|Statistik II#7@2026-10-14", at(105));
    check("the next start abandons a Runde left open on an earlier day and ungrades its unfinished chain", (await prisma.conceptRunde.findUniqueOrThrow({ where: { id: old.id } })).status === "abandoned"
      && (await prisma.conceptAttempt.findFirstOrThrow({ where: { clientAttemptId: "old-s1" } })).status === "ungraded");

    // „Weiß ich nicht“ on a deep item: failed by code without a call; its RETRY follows once he read the result
    const gw = await world("giveup");
    const gc = await gw.concept("Varianzanalyse", { kern: true, cardKind: "Method", depth: 2 });
    const gf = await gw.fact(gc.id, "Varianzanalyse", "vergleicht mehrere Mittelwerte");
    await gw.memory(gc.id, "core", gc.id);
    const gEl = [{ id: "E1", text: gf.text, factIds: [gf.id], core: true, kind: "fact" as const }, { id: "E2", text: "Nennt die Gruppen", factIds: [gf.id], core: false, kind: "fact" as const }];
    const gItem = await gw.item("deep", "Grenze die Varianzanalyse vom t-Test ab.", { family: "deep", elements: gEl, ruleOut: null },
      { cores: [gc.id], primary: { kind: "core", id: gc.id } }, { conceptId: gc.id, depth: 2, form: "contrast", cardKind: "Method" });
    const gSketch = await gw.item("deep", "Skizziere das Design einer Varianzanalyse.", { family: "deep", elements: gEl, ruleOut: null },
      { cores: [gc.id], primary: { kind: "core", id: gc.id } }, { conceptId: gc.id, depth: 2, form: "design_logic", cardKind: "Method" });
    const gFill = await Promise.all([1, 2, 3, 4].map((i) => gw.item("reverse_cue", `Frage ${i}?`, key(`Wort${i}`, `g${i}`), {})));
    const gr = await gw.runde("3|Statistik II#1@2026-10-14", [gItem.id, gSketch.id, ...gFill.map((f) => f.id)]);
    const gA = ok(await att.recordAttempt(gw.userId, gr.id, req(gItem.id, { dontKnow: true, confidence: "sure" }), at(110)));
    const gRow = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: gA.response.attempt.id } });
    const gRetry = await prisma.conceptItem.findFirst({ where: { userId: gw.userId, dedupeKey: `retry:${gRow.id}` } });
    check("a deep „Weiß ich nicht“: failed by code (recall 0), no task, no confidence, never a confident error", gRow.status === "graded" && gRow.grader === "code" && gRow.verdict === "fail"
      && gRow.recall === 0 && gRow.confidence === null && gRow.confidentError === "no" && !gA.enqueued && (await prisma.conceptTask.count({ where: { userId: gw.userId } })) === 0);
    check("…its result quotes the elements' slide once (D6), and a RETRY over the core element waits (code-authored, today only)", same(gA.response.attempt.deep?.sources.map((x) => x.anchor), [gf.anchor])
      && gRetry?.status === "live" && gRetry.authorRole === "code" && gRetry.expiresDay === TODAY
      && JSON.parse(gRetry.secret).elements.map((e: { id: string }) => e.id).join() === "E1" && !(await queueOf(gr.id)).includes(gRetry.id));
    const gSk = ok(await att.recordAttempt(gw.userId, gr.id, req(gSketch.id, { sketches: [{ label: "Skizze", image: "data:image/png;base64,iVBORw0KGgo=" }], confidence: "unsure" }), at(111)));
    check("a sketch without typed text is an answer: pending with ONE grade task", gSk.response.attempt.state === "pending" && gSk.enqueued
      && (await prisma.conceptTask.count({ where: { userId: gw.userId, key: `gr:${gSk.response.attempt.id}` } })) === 1);
    const gSeen = ok(await att.markSeen(gw.userId, gRow.id, at(112)));
    check("seen: the RETRY joins the Runde behind a few items", gSeen.appended[0]?.id === gRetry?.id && (await queueOf(gr.id)).indexOf(gRetry?.id ?? "") >= 3);
    const gRa = ok(await att.recordAttempt(gw.userId, gr.id, req(gRetry?.id ?? "", { text: "Sie vergleicht Mittelwerte." }), at(113)));
    const gRaTasks = await prisma.conceptTask.findMany({ where: { userId: gw.userId, key: { startsWith: `gr:${gRa.response.attempt.id}` } } });
    check("a RETRY answer: pending with ONE micro task (retry)", gRa.response.attempt.state === "pending" && gRaTasks.length === 1
      && gRaTasks[0].role === "grader_micro" && JSON.parse(gRaTasks[0].input).type === "retry");
    await prisma.conceptAttempt.update({ where: { id: gRa.response.attempt.id }, data: { status: "graded", grader: "micro", verdict: "wrong", gradedAt: at(114) } });
    const gLand = await att.landGrade(gw.userId, gRa.response.attempt.id);
    const gRaRow = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: gRa.response.attempt.id } });
    check("a missed RETRY on a reviewed core comes back once more and is never a confident error (remedial, in-session)", gLand.signalled && gRaRow.confidentError === "no"
      && gRaRow.climbContext === "in_session" && (gLand.queue ?? []).includes(gRetry?.id ?? ""));
    const grBefore = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: gr.id } });
    const gLand2 = await att.landGrade(gw.userId, gRa.response.attempt.id);
    const grAfter = await prisma.conceptRunde.findUniqueOrThrow({ where: { id: gr.id } });
    check("a grade that already landed (a reducer re-run) neither signals nor moves the Runde again", !gLand2.signalled && gLand2.queue === null
      && grAfter.version === grBefore.version && grAfter.requeues === grBefore.requeues);

    // relearn items: a relearn contrast names its concept, a relearn statement never does
    const rw = await world("relearn");
    const rc = await rw.concept("Kovarianz", { kern: true, cardKind: "Definition", depth: 3 });
    const rf = await rw.fact(rc.id, "Kovarianz", "gemeinsame Streuung zweier Variablen");
    const rDeep = await rw.item("deep", "Zwei Fälle: welcher zeigt gemeinsame Streuung?", { family: "deep", elements: [{ id: "E1", text: rf.text, factIds: [rf.id], core: true, kind: "fact" }], ruleOut: null },
      { cores: [rc.id], primary: { kind: "core", id: rc.id } }, { conceptId: rc.id, depth: 3, form: "worked_contrast", authorRole: "author_relearn" });
    const rSt = await rw.item("statement", "Die Kovarianz beschreibt die Streuung einer Variablen.", {
      family: "statement", verdict: "false", factId: rf.id, mutation: "sibling_value", correction: { text: rf.text, factIds: [rf.id] }, elements: [{ id: "E1", text: rf.text, factIds: [rf.id], core: true, kind: "fact" }],
    }, { facts: [rf.id], primary: { kind: "fact", id: rf.id } }, { conceptId: rc.id, authorRole: "author_relearn" });
    const rPlain = await rw.item("deep", "Wende die Kovarianz auf einen Fall an.", { family: "deep", elements: [{ id: "E1", text: rf.text, factIds: [rf.id], core: true, kind: "fact" }], ruleOut: null },
      { cores: [rc.id], primary: { kind: "core", id: rc.id } }, { conceptId: rc.id, depth: 3, form: "vignette" });
    const rr = await rw.runde("3|Statistik II#1@2026-10-14", [rDeep.id, rSt.id, rPlain.id]);
    const rViews = (await rs.fetchRunde(rw.userId, rr.id, at(120)))?.items ?? [];
    const rv = (id: string) => rViews.find((v) => v.id === id);
    check("header rule for relearn: the contrast names its concept, the statement only „VL n“ (its title shares „Streuung“ with the answer), a plain depth-3 item the module only",
      rv(rDeep.id)?.headerConcept === "Kovarianz" && rv(rDeep.id)?.labelKey === "relearn" && rv(rSt.id)?.headerConcept === null && rv(rSt.id)?.labelKey === "relearn"
      && rv(rSt.id)?.headerLecture === "VL 1" && rv(rPlain.id)?.headerConcept === null && rv(rPlain.id)?.labelKey === null);
    const avail2 = await bank.itemAvailability(rw.userId, [{ kind: "core", id: rc.id }]);
    check("relearn items serve the concept's core beside the plain deep item", avail2.get(`core:${rc.id}`)?.live === 3);

    // a superseded fact is no longer a term of the lexicon
    await rw.fact(rc.id, "Kowarianz", "alte Schreibweise", { revTo: 1 });
    check("a fact a later card revision closed out is no lexicon term", !(await lex.moduleLexicon(rw.userId, "M5")).terms.some((t) => t.label === "Kowarianz"));

    // ending a Runde names the day plan's next Runde
    const pw = await world("plan");
    await prisma.appConfig.update({ where: { userId: pw.userId }, data: { conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
    const pc = await pw.concept("Streuung");
    const dueRow = { ladderDueDate: berlinDateOfDay(TODAY), nextReviewDate: berlinDateOfDay(TODAY), stability: 20, reps: 3, lastReviewAt: at(-10 * 1440), lastForm: "reverse", lastCorrect: true };
    const dueCue = async (name: string) => {
      const f = await pw.fact(pc.id, name, `${name} ist ein Streuungsmaß`);
      await pw.memory(pc.id, "fact", f.id, dueRow);
      return pw.item("reverse_cue", `Welches Streuungsmaß ist gemeint (${name.slice(0, 1)} …)?`, key(name, f.id), { facts: [f.id], primary: { kind: "fact", id: f.id } }, { conceptId: pc.id });
    };
    await dueCue("Varianz");
    await dueCue("Spannweite");
    const vf = await pw.fact(pc.id, "Variationskoeffizient", "Variationskoeffizient ist ein Streuungsmaß");
    await pw.memory(pc.id, "fact", vf.id, dueRow);
    const vItem = await pw.item("reverse_cue", "Welches Streuungsmaß ist gemeint (V …)?", key("Variationskoeffizient", vf.id), { facts: [vf.id], primary: { kind: "fact", id: vf.id } }, { conceptId: pc.id, status: "verifying" });
    const first = await rs.startRunde(pw.userId, "3|Statistik II#1@2026-10-14", at(130));
    check("the first Runde of the day holds only live items (K-U3): a unit whose item is still being checked waits", first?.items.length === 2
      && !first.items.some((i) => i.id === vItem.id) && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: vItem.id } })).exposures === 0);
    await dueCue("Quartilsabstand");
    const endFirst = await rs.endRunde(pw.userId, first?.id ?? "", at(131));
    check("the first Runde starts from the plan; ended, its summary names the next Runde of the day", first?.items.length === 2 && endFirst?.summary?.next?.key === "3|Statistik II#2@2026-10-14"
      && endFirst.summary.next.moduleName === "Statistik II" && endFirst.summary.next.estMin >= 1, JSON.stringify(endFirst?.summary?.next));
    check("an ended Runde answers no more (409)", (await att.recordAttempt(pw.userId, first?.id ?? "", req(first?.items[0]?.id ?? "", { text: "Varianz" }), at(132))).ok === false);

    // the why-wrong follow-up: about the distractor his answers chose most, graded by the micro-grader, scheduling nothing
    const whyId = await bank.createWhyWrongItem(w.userId, a4.response.attempt.id, "german", at(140));
    const why = await prisma.conceptItem.findUniqueOrThrow({ where: { id: whyId ?? "" } });
    const whyEls = (JSON.parse(why.secret) as { elements: { text: string; core: boolean }[] }).elements;
    check("why-wrong: „Warum ist „…“ falsch?“ about the most chosen distractor, the true fact its core, today only, one per attempt",
      why.text === "Warum ist „Quadrat der Varianz“ falsch?" && why.family === "why_wrong" && why.status === "live" && why.expiresDay === TODAY
      && whyEls[0]?.core === true && whyEls[0].text === fSd.text && whyEls[1]?.core === false && JSON.parse(why.targets).primary === null
      && (await bank.createWhyWrongItem(w.userId, a4.response.attempt.id, "german", at(141))) === whyId);
    const wr = await w.runde("3|Statistik II#8@2026-10-14", [why.id]);
    const wa = ok(await att.recordAttempt(w.userId, wr.id, req(why.id, { text: "Die Standardabweichung ist die Wurzel der Varianz, nicht ihr Quadrat." }), at(142)));
    const waTasks = await prisma.conceptTask.findMany({ where: { userId: w.userId, key: { startsWith: `gr:${wa.response.attempt.id}` } } });
    check("…answered: pending with ONE micro task (why_wrong), out of the queue, no unit to schedule", wa.response.attempt.state === "pending" && waTasks.length === 1
      && JSON.parse(waTasks[0].input).type === "why_wrong" && !wa.response.queue.includes(why.id) && wa.response.attempt.confidentError === "no");

    console.log("§11 the P8 review's pins");
    // request bodies (RULES-01, C08): own action names only, every free-text field capped
    check("tapRequestOf: the four actions; an inherited name, an appeal without text, a non-object → null", rq.tapRequestOf({ action: "seen" })?.action === "seen"
      && rq.tapRequestOf({ action: "appeal", text: "Folie 3" })?.text === "Folie 3" && ["toString", "constructor", "__proto__", "hasOwnProperty", "delete"].every((action) => rq.tapRequestOf({ action }) === null)
      && rq.tapRequestOf({ action: "appeal" }) === null && rq.tapRequestOf(null) === null && rq.tapRequestOf("seen") === null && rq.tapRequestOf([{ action: "seen" }]) === null);
    const body = { itemId: "i1", clientAttemptId: "c1", text: "Varianz", confidence: null };
    check("attemptRequestOf: a well-formed answer (answerMs 0 when missing); a wrong type anywhere → null", rq.attemptRequestOf(body)?.answerMs === 0 && rq.attemptRequestOf(body)?.text === "Varianz"
      && [{ verdict: "ja" }, { members: [1] }, { fields: { a: 1 } }, { fields: ["1"] }, { confidence: "very" }, { reason: 3 }, { sketches: [null] }, { clientAttemptId: " " }, { itemId: 7 }]
        .every((x) => rq.attemptRequestOf({ ...body, ...x }) === null) && rq.attemptRequestOf(null) === null && rq.attemptRequestOf([]) === null);
    const capped = (x: Partial<Req>) => rq.attemptRequestRefusal(req("i1", x))?.status ?? null;
    check("attemptRequestRefusal: 413 past a cap (text, reason, list lines and their count, a number field and their count); 400 for an oversized id",
      capped({ text: "x".repeat(rq.MAX_ATTEMPT_TEXT) }) === null && capped({ text: "x".repeat(rq.MAX_ATTEMPT_TEXT + 1) }) === 413 && capped({ reason: "x".repeat(rq.MAX_ATTEMPT_REASON + 1) }) === 413
      && capped({ members: Array(rq.MAX_ATTEMPT_MEMBERS + 1).fill("a") }) === 413 && capped({ members: ["x".repeat(rq.MAX_MEMBER_CHARS + 1)] }) === 413
      && capped({ fields: { a: "x".repeat(rq.MAX_FIELD_CHARS + 1) } }) === 413 && capped({ fields: Object.fromEntries(Array.from({ length: rq.MAX_ATTEMPT_FIELDS + 1 }, (_, i) => [`k${i}`, "1"])) }) === 413
      && capped({ stepId: "s".repeat(201) }) === 400 && capped({ clientAttemptId: "" }) === 400 && capped({ reason: "Weil es so ist.", members: ["a"], fields: { a: "1" } }) === null);
    const xw = await world("caps");
    const xc = await xw.concept("Standardfehler");
    const xf = await xw.fact(xc.id, "Standardfehler", "Streuung des Mittelwerts über Stichproben", { verifiedBy: "pro" });
    await xw.memory(xc.id, "fact", xf.id);
    const xSt = await xw.item("statement", "Der Standardfehler beschreibt die Streuung des Mittelwerts.", { family: "statement", verdict: "true", factId: xf.id, mutation: null,
      correction: { text: xf.text, factIds: [xf.id] }, elements: [{ id: "E1", text: xf.text, factIds: [xf.id], core: true, kind: "fact" }] }, { facts: [xf.id], primary: { kind: "fact", id: xf.id } });
    const xItem = await xw.item("reverse_cue", "Wie heißt die Streuung des Mittelwerts über Stichproben?", key("Standardfehler", xf.id), { facts: [xf.id], primary: { kind: "fact", id: xf.id } });
    const xr = await xw.runde("3|Statistik II#1@2026-10-14", [xSt.id, xItem.id]);
    const long = await att.recordAttempt(xw.userId, xr.id, req(xSt.id, { verdict: true, reason: "x".repeat(rq.MAX_ATTEMPT_REASON + 1) }), at(150));
    check("recordAttempt: a statement's reason past its cap → 413, nothing stored, no grade task", long.ok === false && long.status === 413
      && (await prisma.conceptAttempt.count({ where: { userId: xw.userId } })) === 0 && (await prisma.conceptTask.count({ where: { userId: xw.userId } })) === 0);
    // C07: „Ich meinte das“ on a confirmed confident error takes its next-day priority back
    const xa = await graded(xw.userId, xr.id, req(xItem.id, { text: "Schtandartfeler" }), "wrong", at(151)), xaView = xa.response.attempt;
    const xMem = () => prisma.conceptMemory.findFirstOrThrow({ where: { unitId: xf.id } });
    const confirmedFirst = xaView.confidentError === "confirmed" && (await xMem()).highConfError === true && xaView.verdict?.overridable === true;
    ok(await att.overrideAttempt(xw.userId, xa.response.attempt.id, at(152)));
    check("override of a confirmed confident error: the attempt's error withdrawn and the unit's next-day priority cleared (C07)", confirmedFirst
      && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: xa.response.attempt.id } })).confidentError === "no" && (await xMem()).highConfError === false,
      JSON.stringify({ confirmedFirst, verdict: xaView.verdict?.result, ce: xaView.confidentError }));
    // C05: an exam stored at 00:00 UTC today (02:00 Berlin) is today, so a grade task ranks exam-near
    const ew = await world("examday");
    const ec = await ew.concept("Median");
    const ef = await ew.fact(ec.id, "Median", "mittlerer Wert der geordneten Reihe");
    await ew.memory(ec.id, "fact", ef.id);
    await prisma.exam.create({ data: { userId: ew.userId, semester: MOD.semester, subjectMain: MOD.subjectMain, date: new Date("2026-10-14") } });
    const eItem = await ew.item("forward_cue", "Median — was ist das? Ein Satz.", { family: "forward_cue", elements: [{ id: "E1", text: ef.text, factIds: [ef.id], core: true, kind: "fact" }] },
      { facts: [ef.id], primary: { kind: "fact", id: ef.id } }, { form: "forward" });
    const er = await ew.runde("3|Statistik II#1@2026-10-14", [eItem.id]);
    const ea = ok(await att.recordAttempt(ew.userId, er.id, req(eItem.id, { text: "Der mittlere Wert." }), at(160)));
    const eTask = await prisma.conceptTask.findFirstOrThrow({ where: { userId: ew.userId, key: `gr:${ea.response.attempt.id}` } });
    check("an exam today counts as near for the grade task's priority (a stored date read as its Berlin day)",
      eTask.priority === gradingPriority({ examInDays: 0, weak: false, kern: false, confidence: null, role: "grader_micro" }), `${eTask.priority}`);
    // C03: a Runde ended at 02:30 Berlin (still yesterday's study day) pulls forward the night that is due, not the one after
    const late = await w.runde("3|Statistik II#5@2026-10-14", [rcSd.id]);
    await rs.endRunde(w.userId, late.id, new Date("2026-10-15T00:30:00Z"));
    const nights = (await prisma.conceptRun.findMany({ where: { userId: w.userId, kind: "night" }, select: { periodKey: true } })).map((r) => r.periodKey).sort();
    check("ending a Runde at 02:30 Berlin past the budget targets the next STUDY day's night (15.10.), never 16.10.", JSON.stringify(nights) === JSON.stringify(["night:2026-10-15"]), JSON.stringify(nights));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptattempts: all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
