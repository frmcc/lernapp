// @suite conceptattempts
// Konzept-Lernen team engine — what an appeal's ruling and a chain step's reference quote on a database (D6, [owner, 2026-10-23]).
/*
 * DB-backed like tests/test-concept-attempts.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics fixtures (root rule 12). „Prüfen“ shows only what the PDF says, so
 * `concept-attempt-views.ts › attemptView` never puts a model's words where the slide's stand: an appeal's ruling cites the
 * result's own quote on the page its verified page support names (`› appealSource`: a bound fact's anchor — never the appeal
 * model's quote of the page, which `concept-verdicts.ts › acceptAppeal` checks with edits allowed —, else the fact a card patch
 * corrected, else none), and a chain step that cites no fact (a legacy chain's) has an empty reference, never a bare
 * „Referenz:“ under „So steht es auf den Folien:“ (`ConceptDeepItem` then shows neither, tests/test-concept-ui-runde.ts).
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
const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-attempts-d6-test-"));
  const dbUrl = `file:${path.join(dir, "attempts.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const { readAttemptViews } = await import("../src/lib/concepts/concept-attempt-views");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");

    const NOW = new Date("2026-10-14T08:00:00Z"); // Wednesday 10:00 Berlin, term
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const at = (min: number) => new Date(NOW.getTime() + min * 60_000);
    const userId = (await prisma.user.create({ data: { email: "appeal-source@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-d6", ...MOD, title: "Streuungsmaße", lane: "team", discipline: "statistics", createdAt: at(-9000) } });
    const concept = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: "K1", name: "Varianz", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
    let seq = 0;
    const fact = (subject: string, value: string, page: number) => prisma.conceptFact.create({
      data: { userId, conceptId: concept.id, lectureId: lecture.id, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject, value,
        keySlot: "subject", text: `${subject}: ${value}`, anchor: `${subject} ist ${value}`, page, status: "verified", verifiedBy: "flash" },
    });
    const fVar = await fact("Die Varianz", "der Mittelwert der quadrierten Abweichungen vom Mittelwert", 4);
    const fSd = await fact("Die Standardabweichung", "die Wurzel aus der Varianz", 6);
    const item = (family: string, text: string, secret: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family, lane: family === "deep" || family === "chain" ? "depth" : "breadth", text, secret: js(secret),
        targets: js({ facts: [fVar.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: fVar.id } }), dedupeKey: `k${++seq}`, status: "live", ...extra },
    });
    const answer = (itemId: string, data: Record<string, unknown>) => prisma.conceptAttempt.create({
      data: { userId, itemId, clientAttemptId: `c${++seq}`, studyDay: TODAY, submittedAt: at(seq), confidence: "unsure", answerText: "x", gradedAt: at(seq), ...data },
    });
    const view = async (id: string) => (await readAttemptViews(userId, [id], NOW))[0];
    const MODEL = "Varianz = mittlere quadrierte Abweichung (so die Folie, sinngemäß)";
    const ruled = (state: string, pageSupport: object | null, extra: object = {}) => ({ appeal: state, appealNote: js({ reason: "Die Folie stützt es.", state, pageSupport, ...extra }) });

    console.log("an appeal's ruling cites the slide's own words on the page its support names (D6)");
    const cue = await item("reverse_cue", "Wie heißt der Mittelwert der quadrierten Abweichungen?", {
      family: "reverse_cue", key: { label: "Varianz", ownerId: fVar.id, slotType: "term", accept: [{ form: "Varianz", origin: "key" }], pending: [] },
    }, { form: "reverse" });
    const quick = await view((await answer(cue.id, { status: "graded", grader: "micro", verdict: "correct", ...ruled("raised", { page: 4, quote: MODEL }) })).id);
    check("a quick answer's ruling on page 4: its key fact's anchor there, „Folie 4“ — never the appeal model's quote of the page",
      quick.appeal?.state === "raised" && quick.appeal.source?.anchor === fVar.anchor && quick.appeal.source.page === 4 && !quick.appeal.source.sheet && !js(quick).includes(MODEL), quick.appeal);
    const none = await view((await answer(cue.id, { status: "graded", grader: "micro", verdict: "wrong", ...ruled("kept", { page: 7, quote: MODEL }) })).id);
    const bare = await view((await answer(cue.id, { status: "graded", grader: "micro", verdict: "wrong", ...ruled("lowered", null) })).id);
    check("…a page it cites no fact on, or no page support: no source at all (the verdict words alone)", none.appeal?.source === null && bare.appeal?.source === null, [none.appeal, bare.appeal]);

    const deep = await item("deep", "Erkläre, warum die Standardabweichung dieselbe Einheit wie die Daten hat.", { family: "deep", ruleOut: null, elements: [
      { id: "E1", text: "Wurzel hebt die Quadrierung auf", factIds: [fSd.id], core: true, kind: "fact" },
      { id: "E2", text: "Varianz in quadrierten Einheiten", factIds: [fVar.id], core: false, kind: "fact" },
    ] }, { depth: 2, form: "explain" });
    const pro = await view((await answer(deep.id, { status: "graded", grader: "deep", verdict: "pass", mastery: 85, ...ruled("raised", { page: 4, quote: MODEL }) })).id);
    check("a pro grade's ruling on page 4: its element fact there (not the core fact on page 6), as printed",
      pro.appeal?.source?.anchor === fVar.anchor && pro.appeal.source.page === 4 && !js(pro).includes(MODEL), pro.appeal);
    const patched = await view((await answer(deep.id, { status: "graded", grader: "deep", verdict: "fail", mastery: 40, ...ruled("kept", { page: 7, quote: MODEL }, { cardPatched: true, factId: fSd.id }) })).id);
    check("…a page the item cites no fact on: the fact a card patch corrected, as the slide prints it",
      patched.appeal?.source?.anchor === fSd.anchor && patched.appeal.source.page === 6 && patched.appeal.cardPatched && !js(patched).includes(MODEL), patched.appeal);

    console.log("a chain step citing no fact has no reference (D6)");
    const legacy = await item("chain", "Studie: Streuung zweier Klassen.", { family: "chain", steps: [
      { id: "S1", text: "Welches Maß nimmst du?", elements: [{ id: "E1", text: "Die Standardabweichung, weil sie die Einheit der Daten hat", factIds: [], core: true, kind: "legacy" }] },
      { id: "S2", text: "Was zeigt der Vergleich?", elements: [{ id: "E1", text: "Klasse B streut stärker", factIds: [], core: true, kind: "legacy" }] },
    ] }, { depth: 3, form: "chain", gradingMode: "legacy" });
    const step = await view((await answer(legacy.id, { status: "pending", grader: "deep", stepId: "S1", gradedAt: null })).id);
    check("a legacy chain's step: the next step, its reference empty — no bare „Referenz:“, never the element's wording",
      step.next?.stepId === "S2" && step.next.reference === "" && !js(step).includes("weil sie die Einheit"), step.next);
  } finally {
    const { prisma } = await import("../src/lib/db");
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall conceptattempts checks passed (D6 appeal sources, chain references)");
}
main().catch((err) => { console.error(err); process.exit(1); });
