// @suite conceptgraphdb
// P15 visual check (2026-10-14) — the server sides, on a throwaway SQLite (tests/team-upload-harness.ts › openWorld; no model call):
// §1 [VIS15-1] a Runde's summary counts its integration items apart from its deep ones (`concept-runde-store.ts › rundeView`) ·
// §2 [VIS15-5] an item without a concept carries no card revision in its result (`concept-attempt-verdicts.ts › deepView`).
// The conflict sides' `slideLectureId` (VIS15-4): tests/test-concept-graph-db-2.ts §4. The views: tests/test-concept-graph-ui-3.ts.
// Statistics only („Deskriptive Statistik“, M26).
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const W = await openWorld("concept-graph-db-11");
  const { prisma } = W;
  try {
    const [{ rundeView }, { studyDayNumber }] = await Promise.all([import("../src/lib/concepts/concept-runde-store"), import("../src/lib/concepts/concept-days")]);
    const MOD = { semester: 1, subjectMain: "Deskriptive Statistik", moduleCode: "M26" };
    const NOW = new Date(Date.UTC(2026, 9, 17, 9)), T = studyDayNumber(NOW);
    const u = await W.mkUser();
    const l = await prisma.conceptLecture.create({ data: { userId: u, uploadId: "up-m26-2", ...MOD, title: "VL 2 Streuungsmaße", lane: "team", buildState: "ready" } });
    const c = await prisma.concept.create({ data: { userId: u, lectureId: l.id, ...MOD, handle: "K1", name: "Standardabweichung", rank: "A", card: "{}", lane: "team", cardKind: "Definition",
      tier: "T1", kern: true, cardRev: 2, buildState: "built" } });
    let seq = 0;
    const tg = (x: object) => js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...x });
    /** A deep item on the Kern (card rev 2), or an integration item over two concepts (no concept, no lecture, no card). */
    const item = (family: "deep" | "integration") => prisma.conceptItem.create({ data: { userId: u, ...MOD, family, status: "live", dedupeKey: `${family}:${++seq}`,
      ...(family === "deep"
        ? { lectureId: l.id, conceptId: c.id, lane: "depth", depth: 2, form: "explain", cardRev: 2, text: "Erkläre, warum die Standardabweichung die Einheit der Daten hat.",
          secret: js({ family: "deep", elements: [] }), targets: tg({ cores: [c.id], primary: { kind: "core", id: c.id } }) }
        : { lectureId: null, conceptId: null, lane: "integration", form: "methods_lens", cardRev: null, text: "Wende den Median auf eine schiefe Einkommensverteilung an.",
          secret: js({ family: "integration", elements: [] }), targets: tg({}) }) } });
    const runde = async (items: { id: string; family: string }[]) => prisma.conceptRunde.create({ data: { userId: u, key: `1|${MOD.subjectMain}#${++seq}@2026-10-17`, semester: 1, subjectMain: MOD.subjectMain, studyDay: T,
      status: "done", startedAt: NOW, endedAt: NOW, queue: "[]", items: js(items.map((i) => ({ itemId: i.id, unitKind: null, unitId: null, planKind: i.family === "deep" ? "deep" : "integration",
        criterion: 1, formKey: i.family, minutes: 8, exp: 0 }))) } });
    /** His answer: graded (a pass at 86 %, the card rev the grade used — none without a concept) or still pending. */
    const answer = (rundeId: string, it: { id: string; cardRev: number | null }, graded: boolean) => prisma.conceptAttempt.create({ data: { userId: u, itemId: it.id, rundeId,
      clientAttemptId: `ca-${++seq}`, studyDay: T, submittedAt: NOW, answerMs: 240_000, answerText: "Der Median ist robust gegenüber Ausreißern.",
      ...(graded ? { status: "graded", grader: "pro", verdict: "pass", op: "pass", mastery: 86, recall: 2, gradedAt: NOW, cardRev: it.cardRev } : { status: "pending" }) } });

    // §1 the summary
    console.log("§1 [VIS15-1] the summary: integration items apart from deep ones");
    const deep = await item("deep"), link = await item("integration"), link2 = await item("integration");
    const mixed = await runde([deep, link, link2]);
    await answer(mixed.id, deep, true);
    await answer(mixed.id, link, true);
    await answer(mixed.id, link2, false);
    const view = await rundeView(u, mixed, NOW);
    const s = view.summary;
    check("a deep item and two integration items: deep 1 graded / 0 in work, integration 1 graded / 1 in work (it read 2 deep graded, 1 in work)",
      s?.deepGraded === 1 && s.deepPending === 0 && s.integrationGraded === 1 && s.integrationPending === 1, s);
    check("[2026-12-30] first tries: over the answers graded so far (2/2, the one in work is no miss)", s?.total === 2 && s.firstTry === 2 && s.relearned === 0, s);
    const allPending = await runde([deep, link]);
    await answer(allPending.id, deep, false);
    await answer(allPending.id, link, false);
    const s0 = (await rundeView(u, allPending, NOW)).summary;
    check("none graded yet: nothing to count (it read 0/2 beim ersten Versuch)", s0?.total === 0 && s0.firstTry === 0 && s0.deepPending === 1 && s0.integrationPending === 1, s0);
    const onlyLink = await runde([link]);
    await answer(onlyLink.id, link, true);
    const s2 = (await rundeView(u, onlyLink, NOW)).summary;
    check("M26's Runde (its one Verknüpfungsfrage): no deep question at all", s2?.deepGraded === 0 && s2.deepPending === 0 && s2.integrationGraded === 1 && s2.integrationPending === 0, s2);
    const onlyDeep = await runde([deep]);
    await answer(onlyDeep.id, deep, true);
    const s3 = (await rundeView(u, onlyDeep, NOW)).summary;
    check("counter-case: a Runde without integration items keeps the summary's shape (no integration keys)",
      s3?.deepGraded === 1 && s3.deepPending === 0 && !!s3 && !("integrationGraded" in s3) && !("integrationPending" in s3), s3);

    // §2 the result's card revision
    console.log("§2 [VIS15-5] the result: a card revision only for an item with a concept");
    const deepOf = (itemId: string) => view.attempts.find((a) => a.itemId === itemId)?.deep;
    check("the Verknüpfungsfrage's result: cardRev null (it read 0), its grade as graded", deepOf(link.id)?.cardRev === null && deepOf(link.id)?.mastery === 86, deepOf(link.id));
    check("counter-case: the deep item's result names its card's revision (2)", deepOf(deep.id)?.cardRev === 2, deepOf(deep.id));
    await prisma.conceptAttempt.updateMany({ where: { userId: u, itemId: deep.id }, data: { cardRev: null } });
    const fallback = (await rundeView(u, onlyDeep, NOW)).attempts.find((a) => a.itemId === deep.id)?.deep;
    check("…an answer without its own rev falls back to the item's (2), never null for a concept's item", fallback?.cardRev === 2, fallback);
  } finally {
    W.close();
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptgraphdb (tests/test-concept-graph-db-11.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
