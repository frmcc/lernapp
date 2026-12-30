// @suite teamimport
/**
 * Konzept-Lernen team engine P11 review fixes on Nachbauen's build (`npm run test:teamimport`): a throwaway SQLite via
 * `prisma db push`, no dotenv, no Turso, no model call; statistics only (root rule 12). Each pin with its counter-case:
 * §1 a gap build's NEW_UNIT named like a ladder concept no join mapped brings that concept into the build — never a
 * duplicate, never facts stranded outside it — and the builders' ALL_UNITS offer only units in the build (SPEC-02,
 * `concept-new-units.ts › placeNewUnits`, `concept-backfill-store.ts › enterBuild`, `team-knowledge-reads.ts ›
 * DB_KNOWLEDGE_READS`), a mapped one keeps its columns, a built one is never reset (r2 RT-05), a merged concept is never
 * that unit (r2 COR-01); §2 a backfill Reader's EXISTING is read over the run's upload, so a deleted anchor leaves its
 * siblings' concepts listed (SPEC-04/COR-05); §3 a topic lecture he deleted is never rebuilt onto a sibling — not by the
 * join, not by a gap build's NEW_UNIT (also when it goes between the read and the create, on Turso's raw foreign-key
 * error), not by c1's gap plan — while a single lecture the Reader splits keeps its new units (r2 SEC-01,
 * `concept-backfill-store.ts › commitBackfillUnits`, `team-code-roles.ts` c1).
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
const SUBJ = "Statistik I";
const T0 = new Date("2026-10-14T08:00:00Z");
/** The Concept columns a NEW_UNIT may write on a ladder concept (team columns): every other one stays byte-identical. */
const TEAM_COLUMNS = ["cardKind", "tier", "emphasis", "pageFrom", "pageTo", "moduleCode", "buildState", "runId", "updatedAt"];
const omit = (row: object | null, keys: readonly string[]) => js(Object.entries(row ?? {}).filter(([k]) => !keys.includes(k)));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-import-7-test-"));
  try {
    const dbUrl = `file:${path.join(dir, "import7.db")}`;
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
  console.log("\nteamimport (tests/test-team-import-7.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { DB_KNOWLEDGE_READS } = await import("../src/lib/quiz/team-knowledge-reads");
  const { commitFacts } = await import("../src/lib/concepts/concept-fact-store");
  const { computeAndStoreCoverage, uploadUnits } = await import("../src/lib/concepts/concept-upload-store");
  const { commitBackfillUnits, enterBuild } = await import("../src/lib/concepts/concept-backfill-store");
  const { placeNewUnits } = await import("../src/lib/concepts/concept-new-units");
  const { createRun, readRun } = await import("../src/lib/concepts/concept-team-runs");
  const { deleteLecture } = await import("../src/lib/concepts/concept-store");
  const { barrierModule } = await import("../src/lib/team/team-code-roles");
  const { GROUP } = await import("../src/lib/concepts/concept-team-dag");
  type Red = Parameters<typeof commitFacts>[2];
  type Fact = Red["facts"][number];
  type Join = Parameters<typeof commitBackfillUnits>[0]["join"];

  let seq = 0;
  /** A ladder upload being rebuilt: two topic lectures (`importing`, the run's `buildRunId`), its page source, the import run. */
  async function world(tag: string) {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    const uploadId = `up-${tag}`, runId = `job-${tag}`;
    const lecture = (title: string, age: number) => prisma.conceptLecture.create({ data: {
      userId, uploadId, semester: 1, subjectMain: SUBJ, title, status: "ready", buildState: "importing", buildRunId: runId, createdAt: new Date(T0.getTime() - age) } });
    const [L1, L2] = [await lecture("Lagemaße", 3_000), await lecture("Streuungsmaße", 2_000)];
    const src = (await prisma.conceptSource.create({ data: { userId, uploadId, ordinal: 1, name: "vl2.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 6,
      semester: 1, subjectMain: SUBJ, sha256: tag, archiveUrl: `gs://archiv/${tag}.pdf`, stats: "{}" } })).id;
    await prisma.backgroundJob.create({ data: { id: runId, userId, type: "concept_team_import", status: "processing", subjectMain: SUBJ } });
    await createRun({ userId, kind: "import", jobId: runId, periodKey: `import:${L1.id}`, subjectMain: SUBJ, language: "german",
      input: { uploadId, lectureId: L1.id, lectureIds: [L1.id, L2.id], semester: 1, moduleCode: "STAT1", lectureTitle: "Lagemaße · Streuungsmaße" } }, [], T0);
    const concept = (l: { id: string }, name: string, x: Record<string, unknown> = {}) => prisma.concept.create({ data: {
      userId, lectureId: l.id, semester: 1, subjectMain: SUBJ, handle: `K${++seq}`, name, rank: "B", kind: "Definition", version: 3,
      card: js({ v: 1, definition: `${name}: ein Kennwert.`, evidence: ["Folie 2"], plans: ["-", "-", "-", "-", "-"] }), ...x } });
    return { userId, uploadId, runId, src, L1, L2, concept };
  }

  console.log("§1 a gap build's NEW_UNIT named like a ladder concept no join mapped");
  const w = await world("ada");
  const mapped = await w.concept(w.L1, "Mittelwert", { buildState: "pending", runId: w.runId, cardKind: "Definition", tier: "T1", pageFrom: 2, pageTo: 2 });
  const median = await w.concept(w.L1, "Median", { tracked: false });
  const tTest = await w.concept(w.L2, "t-Test", { rank: "A", tracked: true, trackedReason: "rank", level: 3, kind: "Method", cardKind: "Method", kern: true, depth: 2,
    dialsAdoptedAt: T0, ladderDueDate: new Date("2026-10-20T22:00:00Z"), nextReviewDate: new Date("2026-10-19T22:00:00Z") });
  const before = new Map((await prisma.concept.findMany({ where: { userId: w.userId } })).map((c) => [c.id, c]));
  const others = async () => (await DB_KNOWLEDGE_READS.units(w.userId, [mapped.id])).others.map((u) => u.name).sort().join();
  check("ALL_UNITS of a build offer only units in the build: no unmapped ladder concept", (await others()) === "", await others());
  const fact = (key: string, unit: string, subject: string, value: string, page: number): Fact => ({
    key, unitId: null, newUnitKey: unit, replacesId: null, text: `${subject} ist ${value}.`, sourceId: w.src, lectureId: w.L1.id, page, anchorKind: "text", match: "exact",
    status: "anchored", note: null, risk: false, framed: false, core: true, accept: [],
    draft: { unitKey: unit, facet: "definition", type: "definition", tier: "T1", subject, relation: "ist", value, qualifier: "", direction: "none", system: null, variant: null,
      keySlot: "value", persons: null, subjectFrom: "anchor", setKey: null, pos: null, alsoCalled: [], page, anchor: `${subject} ist ${value}` },
  });
  const red: Red = {
    facts: [fact("F1", "N1", "Median", "der Wert in der Mitte der geordneten Reihe", 3), fact("F2", "N2", "t-Test", "ein Test für Mittelwertunterschiede", 4),
      fact("F3", "N3", "Interquartilsabstand", "die Differenz der Quartile", 5)],
    newUnits: [
      { key: "N1", name: "Median", kind: "Definition", tier: "T1", rank: "B", lectureId: w.L1.id, sourceId: w.src, pageFrom: 3, pageTo: 3 },
      { key: "N2", name: "t-Test", kind: "Procedure", tier: "T1", rank: "B", lectureId: w.L2.id, sourceId: w.src, pageFrom: 4, pageTo: 4 },
      { key: "N3", name: "Interquartilsabstand", kind: "Definition", tier: "T2", rank: "C", lectureId: w.L2.id, sourceId: w.src, pageFrom: 5, pageTo: 5 },
    ],
    sets: [], contrasts: [], procedures: [], empty: [], references: [], displaced: [], retryUnitKeys: [], repairUnits: [], rejected: [], warnings: [],
  } as Red;
  const out = await commitFacts(w.userId, { runId: w.runId, taskId: "gap-0" }, red);
  const after = new Map((await prisma.concept.findMany({ where: { userId: w.userId } })).map((c) => [c.id, c]));
  const [m, t] = [after.get(median.id), after.get(tTest.id)];
  const iqr = [...after.values()].find((c) => c.name === "Interquartilsabstand");
  const factOn = async (key: string) => (await prisma.conceptFact.findUnique({ where: { id: out.factIds.get(key) ?? "-" } }))?.conceptId;
  check("„Median“ enters the build: pending, the run's, its tier and pages, the NEW_UNIT's KIND; its fact on it; no second „Median“",
    out.newUnitIds.get("N1") === median.id && m?.buildState === "pending" && m.runId === w.runId && m.tier === "T1" && m.pageFrom === 3 && m.cardKind === "Definition"
      && (await factOn("F1")) === median.id && [...after.values()].filter((c) => c.name === "Median").length === 1, [m?.buildState, m?.runId, out.warnings]);
  check("…an adopted „t-Test“ named „Verfahren“ keeps its dial KIND (Method), enters too; every ladder column of both untouched (rank, tracking, Stufe, dates, card, version)",
    t?.cardKind === "Method" && t.buildState === "pending" && (await factOn("F2")) === tTest.id
      && [median, tTest].every((c) => omit(before.get(c.id) ?? null, TEAM_COLUMNS) === omit(after.get(c.id) ?? null, TEAM_COLUMNS)), t?.cardKind);
  check("…counter-case: a name the upload lacks is a new team unit (untracked, C, a handle above the upload's)", !!iqr && iqr.lane === "team" && !iqr.tracked && iqr.rank === "C"
    && iqr.buildState === "pending" && Number(iqr.handle.slice(1)) > seq && (await factOn("F3")) === iqr.id && out.created.units === 1, iqr);
  const units = (await uploadUnits(w.userId, w.uploadId)).map((u) => u.name).sort().join();
  check("…the settle, the verifies and the cards read them all now (uploadUnits); ALL_UNITS offers them",
    units === "Interquartilsabstand,Median,Mittelwert,t-Test" && (await others()) === "Interquartilsabstand,Median,t-Test", [units, await others()]);
  check("…the warnings name the two concepts that entered", out.warnings.filter((x) => x.includes("enters the build")).length === 2, out.warnings);
  const snapshot = js([...(await prisma.concept.findMany({ where: { userId: w.userId }, orderBy: { id: "asc" } }))].map((c) => omit(c, ["updatedAt"])));
  const again = await commitFacts(w.userId, { runId: w.runId, taskId: "gap-0" }, red);
  check("a re-run of the same task writes nothing new", again.created.units === 0 && again.created.facts === 0
    && js([...(await prisma.concept.findMany({ where: { userId: w.userId }, orderBy: { id: "asc" } }))].map((c) => omit(c, ["updatedAt"]))) === snapshot, again.created);
  const built = await w.concept(w.L1, "Modus", { buildState: "built", runId: w.runId, cardRev: 1, cardKind: "Definition", tier: "T2" });
  const late = await commitFacts(w.userId, { runId: w.runId, taskId: "gap-1" }, { ...red, facts: [], newUnits: [{ ...red.newUnits[0], key: "N9", name: "Modus", tier: "T1" }] } as Red);
  const modus = await prisma.concept.findUniqueOrThrow({ where: { id: built.id } });
  check("…a built concept of that name keeps its state (never reset)", late.newUnitIds.get("N9") === built.id && modus.buildState === "built" && modus.tier === "T2");
  // r2 RT-05: a concept the join mapped (pending) keeps the columns the join wrote; enterBuild never resets a built one
  const mappedBefore = await prisma.concept.findUniqueOrThrow({ where: { id: mapped.id } });
  const named = await commitFacts(w.userId, { runId: w.runId, taskId: "gap-2" }, { ...red, facts: [],
    newUnits: [{ key: "N5", name: "Mittelwert", kind: "Theory", tier: "T2", rank: "C", lectureId: w.L1.id, sourceId: w.src, pageFrom: 5, pageTo: 6 }] } as Red);
  check("a NEW_UNIT named like a concept the join mapped is that unit: its row unchanged (tier, pages, KIND), no „enters the build“ warning",
    named.newUnitIds.get("N5") === mapped.id && named.created.units === 0 && !named.warnings.some((x) => x.includes("enters the build"))
      && js(await prisma.concept.findUniqueOrThrow({ where: { id: mapped.id } })) === js(mappedBefore), named.warnings);
  const modusBefore = await prisma.concept.findUniqueOrThrow({ where: { id: built.id } });
  check("…enterBuild refuses a built concept: false, its row unchanged", !(await enterBuild(w.userId, built.id, w.runId, { kind: "Theory", tier: "T1", pageFrom: 1, pageTo: 1 }))
    && js(await prisma.concept.findUniqueOrThrow({ where: { id: built.id } })) === js(modusBefore));
  // r2 COR-01: a merged ladder repeat whose handle sorts first (K1) is never the NEW_UNIT's unit
  const orig = await prisma.conceptLecture.create({ data: { userId: w.userId, uploadId: "up-ada-0", semester: 1, subjectMain: SUBJ, title: "Grundlagen", status: "ready" } });
  const original = await w.concept(orig, "Varianz");
  const mergedA = await w.concept(w.L2, "Varianz", { handle: "K1", mergedIntoId: original.id });
  const nVar = (key: string, taskId: string) => commitFacts(w.userId, { runId: w.runId, taskId }, { ...red,
    facts: [fact(`F${key}`, key, "Varianz", "die mittlere quadratische Abweichung", 6)], newUnits: [{ key, name: "Varianz", kind: "Definition", tier: "T1", rank: "B", lectureId: w.L2.id, sourceId: w.src, pageFrom: 6, pageTo: 6 }] } as Red);
  const onlyMerged = await nVar("N6", "gap-3");
  const fresh = await prisma.concept.findUnique({ where: { id: onlyMerged.newUnitIds.get("N6") ?? "-" } });
  const mergedAfter = await prisma.concept.findUniqueOrThrow({ where: { id: mergedA.id } });
  check("…only a merged „Varianz“ (K1): the NEW_UNIT is a new team unit with its fact; the merged row untouched, outside every build",
    !!fresh && fresh.id !== mergedA.id && fresh.lane === "team" && fresh.buildState === "pending" && onlyMerged.created.units === 1
      && (await prisma.conceptFact.findUnique({ where: { id: onlyMerged.factIds.get("FN6") ?? "-" } }))?.conceptId === fresh.id
      && mergedAfter.buildState === "" && mergedAfter.runId === null && (await uploadUnits(w.userId, w.uploadId)).some((u) => u.id === fresh.id), [fresh?.handle, onlyMerged.warnings]);
  const again2 = await nVar("N7", "gap-4");
  check("…a merged K1 beside the unit in the build: the NEW_UNIT is the unit in the build (no new one)",
    again2.newUnitIds.get("N7") === fresh?.id && again2.created.units === 0, [again2.newUnitIds.get("N7"), fresh?.handle]);

  console.log("§2 EXISTING over the run's upload: the anchor deleted before a part composes");
  const d = await world("dora");
  await d.concept(d.L1, "Mittelwert");
  const kept = [await d.concept(d.L2, "Varianz"), await d.concept(d.L2, "Standardabweichung")];
  const runD = (await readRun(d.runId))!;
  const existing = async (backfill = true) => (await DB_KNOWLEDGE_READS.lecture(d.userId, runD, { sourceId: d.src, lectureId: d.L1.id, backfill })).existing.map((e) => e.name).join();
  const both = await existing();
  await deleteLecture(d.userId, d.L1.id, T0);
  const sibling = await existing();
  check("the anchor deleted, the run kept for its sibling: EXISTING still lists the sibling's concepts (in handle order)",
    both === "Mittelwert,Varianz,Standardabweichung" && sibling === kept.map((c) => c.name).join() && !!(await prisma.conceptRun.findUnique({ where: { id: d.runId } })), [both, sibling]);
  check("…counter-case: outside a backfill, none", (await existing(false)) === "");

  console.log("§3 a topic lecture he deleted is never rebuilt onto a sibling");
  const TEXT = Array.from({ length: 50 }, (_, i) => `Kennwert${i}`).join(" ");
  /** A ladder upload: its topic lectures (`[title, ...concept names]`, handles K1… across the upload in that order), one
   *  source of six 50-word pages (page 3 a picture body whose transcript says something), `start` = the import run. */
  async function ladder(tag: string, topics: string[][]) {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    const uploadId = `up-${tag}`, runId = `job-${tag}`;
    let k = 0;
    const lectures: { id: string; title: string }[] = [];
    for (const [i, [title, ...names]] of topics.entries()) {
      const l = await prisma.conceptLecture.create({ data: { userId, uploadId, semester: 1, subjectMain: SUBJ, title, status: "ready", createdAt: new Date(T0.getTime() - 9_000 + i) } });
      for (const name of names) await prisma.concept.create({ data: { userId, lectureId: l.id, semester: 1, subjectMain: SUBJ, handle: `K${++k}`, name, rank: "B", kind: "Definition", card: "{}" } });
      lectures.push(l);
    }
    const src = (await prisma.conceptSource.create({ data: { userId, uploadId, ordinal: 1, name: "vl3.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 6,
      semester: 1, subjectMain: SUBJ, sha256: tag, archiveUrl: `gs://archiv/${tag}.pdf`, stats: js({ pictureBodyPages: [3] }) } })).id;
    for (let page = 1; page <= 6; page++) {
      const text = page === 3 ? `${TEXT}\n[aus Bild gelesen]\nDie Varianz misst die mittlere quadratische Abweichung aller Messwerte vom arithmetischen Mittelwert einer Stichprobe; ihre Wurzel heißt Standardabweichung und trägt dieselbe Einheit wie jede Messung` : TEXT;
      await prisma.conceptSourcePage.create({ data: { userId, sourceId: src, page, title: `Folie ${page}`, text, words: 50 } });
    }
    const start = async (started: readonly { id: string }[]) => {
      await prisma.backgroundJob.create({ data: { id: runId, userId, type: "concept_team_import", status: "processing", subjectMain: SUBJ } });
      await createRun({ userId, kind: "import", jobId: runId, periodKey: `import:${started[0].id}`, subjectMain: SUBJ, language: "german",
        input: { uploadId, lectureId: started[0].id, lectureIds: started.map((l) => l.id), semester: 1, moduleCode: "STAT1" } }, [], T0);
      await prisma.conceptLecture.updateMany({ where: { id: { in: started.map((l) => l.id) } }, data: { buildState: "importing", buildRunId: runId } });
    };
    return { userId, uploadId, runId, src, lectures, start };
  }
  const unitOf = (src: string, topicRef: string, handle: string, name: string, page: number, existing: string | null = null) => ({ handle, topicRef, name, kind: "Definition",
    family: "construct", kern: false, tricky: false, tier: "T1", precision: false, setLike: false, rank: "B", tracked: false, cycleSize: 1, depthFull: false, emphasis: 0,
    sourceId: src, pageFrom: page, pageTo: page, pagesUnverified: false, anchor: name, dependsOn: [], confusableWith: [], sameAsId: null, existing });
  /** The Reader's join of the whole file: „Varianz und Standardabweichung“ on pp. 2–3, „Spannweite und Quartile“ on pp. 4–5. */
  const fileJoin = (src: string, existing: Record<string, string | null>) => ({ ok: true, failure: null, language: "Deutsch", discipline: "statistics", subfield: "", moduleFit: "ja",
    notation: "", topics: [{ ref: "T1", title: "Varianz und Standardabweichung", summary: "", argument: [], examHints: [], handles: ["U1", "U2"] },
      { ref: "T2", title: "Spannweite und Quartile", summary: "", argument: [], examHints: [], handles: ["U3", "U4"] }],
    units: [unitOf(src, "T1", "U1", "Varianz", 2, existing.Varianz), unitOf(src, "T1", "U2", "Standardabweichung", 3, existing.Standardabweichung),
      unitOf(src, "T2", "U3", "Spannweite", 4, existing.Spannweite), unitOf(src, "T2", "U4", "Quartil", 5)],
    edges: [], figures: [{ sourceId: src, page: 3, type: "chart", shows: "Streuung", handles: [], textInLayer: "no" }], skips: [], uncovered: [], kernBench: [], warnings: [] }) as unknown as Join;
  const namesOf = async (userId: string) => (await prisma.concept.findMany({ where: { userId }, orderBy: { handle: "asc" } })).map((c) => `${c.name}@${c.lane}`).sort().join();
  const ctxOf = async (runId: string) => ({ userId: (await readRun(runId))!.userId, language: "german", now: T0, run: (await readRun(runId))!, served: null, taskId: "c1", warn: () => {} });
  const c1Of = async (x: { runId: string; uploadId: string }) => barrierModule.run(await ctxOf(x.runId) as never, { id: "c1", runId: x.runId, key: "c1", input: { uploadId: x.uploadId, stage: "c1" } } as never);

  // (a) started after the delete: L1 (K1, K2) gone, so the upload's ladder handles start at K3
  const a = await ladder("ida", [["Varianz und Standardabweichung", "Varianz", "Standardabweichung"], ["Spannweite und Quartile", "Spannweite", "Interquartilsabstand"]]);
  await deleteLecture(a.userId, a.lectures[0].id, T0);
  await a.start([a.lectures[1]]);
  const ka = await commitBackfillUnits({ userId: a.userId, runId: a.runId, uploadId: a.uploadId, join: fileJoin(a.src, { Spannweite: "K3" }), lectureIds: [a.lectures[1].id] });
  const k1a = JSON.parse((await prisma.conceptLecture.findUniqueOrThrow({ where: { id: a.lectures[1].id } })).coverage).k1;
  const lostA = k1a.skips.filter((x: { reason: string }) => x.reason === "lost_topic").map((x: { page: number }) => x.page).join();
  const covA = await computeAndStoreCoverage(a.userId, a.uploadId, { pending: true });
  check("a Nachbauen started after a topic delete (a gap in the ladder handles): the deleted topic's units are not rebuilt, its pages skipped and no content (the picture page too), its figure gone",
    js(ka.lost) === js(["T1"]) && (await namesOf(a.userId)) === "Interquartilsabstand@ladder,Quartil@team,Spannweite@ladder" && lostA === "2,3" && k1a.figures.length === 0
      && covA?.contentPages === 4 && !covA.uncovered.some((x) => x.page === 2 || x.page === 3) && ka.warnings.some((x) => x.includes("its lecture was deleted")),
    { lost: ka.lost, names: await namesOf(a.userId), lostA, content: covA?.contentPages });

  // (b) the anchor deleted mid-run (the run started with it): L1 holds K3, K4, so no handle gap tells it — the run's lectureIds do
  const b = await ladder("jan", [["Spannweite und Quartile", "Spannweite", "Interquartilsabstand"], ["Varianz und Standardabweichung", "Varianz", "Standardabweichung"]]);
  await b.start([b.lectures[1], b.lectures[0]]);
  await deleteLecture(b.userId, b.lectures[1].id, T0);
  const kb = await commitBackfillUnits({ userId: b.userId, runId: b.runId, uploadId: b.uploadId, join: fileJoin(b.src, { Spannweite: "K1" }), lectureIds: [b.lectures[1].id, b.lectures[0].id] });
  check("the anchor deleted mid-run: no unit of its topic on the sibling", js(kb.lost) === js(["T1"]) && (await namesOf(b.userId)) === "Interquartilsabstand@ladder,Quartil@team,Spannweite@ladder",
    { lost: kb.lost, names: await namesOf(b.userId) });
  const gapB = await commitFacts(b.userId, { runId: b.runId, taskId: "gap-0" }, { facts: [fact("F9", "N9", "Varianz", "die mittlere quadratische Abweichung", 2)],
    newUnits: [{ key: "N9", name: "Varianz", kind: "Definition", tier: "T1", rank: "B", lectureId: b.lectures[1].id, sourceId: b.src, pageFrom: 2, pageTo: 2 },
      { key: "N8", name: "Quartilsabstand", kind: "Definition", tier: "T2", rank: "C", lectureId: b.lectures[0].id, sourceId: b.src, pageFrom: 5, pageTo: 5 }],
    sets: [], contrasts: [], procedures: [], empty: [], references: [], displaced: [], retryUnitKeys: [], repairUnits: [], rejected: [], warnings: [] } as Red);
  check("…a gap build's NEW_UNIT naming the deleted lecture is not placed (its fact neither); one naming the sibling is",
    !gapB.newUnitIds.has("N9") && !gapB.factIds.has("F9") && gapB.newUnitIds.has("N8") && gapB.warnings.some((x) => x.includes("its lecture was deleted — not placed")), gapB.warnings);
  const c1b = await c1Of(b);
  check("…and c1 plans no gap build: the deleted topic's pages, uncovered now, would come back on the sibling",
    !c1b.followUps.some((t) => t.groupKey === GROUP.gap) && c1b.warnings.some((x) => x.includes("deleted since its start")), c1b.warnings);

  // (c) the lecture deleted between placeNewUnits' read and its create, on Turso (prod): a foreign-key violation arrives as a raw
  // DriverAdapterError, never P2003 (`src/lib/db.ts › isForeignKeyViolation`). Prisma 7 caches the delegate, so the patch reaches it.
  const r = await world("ivo");
  const concepts = prisma.concept as unknown as { create: (args: unknown) => Promise<unknown> };
  const create = concepts.create;
  let rewritten = 0;
  concepts.create = async (args) => {
    await prisma.conceptLecture.deleteMany({ where: { id: r.L1.id } });
    try { return await create.call(concepts, args); } catch (err) {
      if ((err as { code?: string }).code !== "P2003") throw err;
      rewritten++;
      const message = "SQLITE_CONSTRAINT: SQLite error: FOREIGN KEY constraint failed";
      throw Object.assign(new Error(message), { name: "DriverAdapterError", cause: { kind: "sqlite", extendedCode: 1, originalMessage: message, message } });
    }
  };
  try {
    const raced = await placeNewUnits(r.userId, r.runId, [{ key: "N7", name: "Spannweite", kind: "Definition", tier: "T1", rank: "B", lectureId: r.L1.id, sourceId: r.src, pageFrom: 4, pageTo: 4 }])
      .catch((err: Error) => err);
    check("…its lecture deleted between the read and the create, on Turso's error shape: the NEW_UNIT is not placed and warned, never a throw",
      !(raced instanceof Error) && rewritten === 1 && raced.created === 0 && !raced.ids.has("N7") && raced.warnings.some((x) => x.includes("its lecture was deleted — not placed")),
      raced instanceof Error ? raced.message : { rewritten, warnings: raced.warnings });
  } finally { concepts.create = create; }

  // counter-case: one lecture the Reader reads as two topics lost nothing — its new units land on it (the fallback), c1 plans its gaps
  const c = await ladder("kai", [["Streuungsmaße", "Varianz", "Standardabweichung"]]);
  await c.start(c.lectures);
  const kc = await commitBackfillUnits({ userId: c.userId, runId: c.runId, uploadId: c.uploadId, join: fileJoin(c.src, { Varianz: "K1", Standardabweichung: "K2" }), lectureIds: [c.lectures[0].id] });
  const c1c = await c1Of(c);
  check("counter-case: a single lecture split in two topics keeps every new unit (on it), and c1 plans its gap builds",
    kc.lost.length === 0 && kc.created === 2 && (await namesOf(c.userId)) === "Quartil@team,Spannweite@team,Standardabweichung@ladder,Varianz@ladder"
      && c1c.followUps.some((t) => t.groupKey === GROUP.gap), { lost: kc.lost, names: await namesOf(c.userId) });
}

main().catch((err) => { console.error(err); process.exit(1); });
