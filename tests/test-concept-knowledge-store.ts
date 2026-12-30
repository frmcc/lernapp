// @suite conceptknowstore
/**
 * Konzept-Lernen team engine P6 — the knowledge and fact stores on a database, run with
 * `npm run test:conceptknowstore` (book §9.4; the upload store and graph writer:
 * tests/test-concept-upload-store.ts). DB-backed like tests/test-concept-store.ts (throwaway
 * SQLite via `prisma db push`, no dotenv, no Turso, no model call). Statistics content only.
 *
 * Pinned: K1 writes team units `tracked:false` whatever their rank (D4) with the Reader's edges,
 * a re-run writes nothing, a later join adds units and never more Kern than it grants; the ladder
 * writers ignore team units; facts are idempotent per task, references keep their facet, a
 * repair rewrites by CAS, verdicts never move his own decision; a card commits rev 1 once, moves
 * its pointer by CAS, keeps the partner handles in the v1 projection, fills a one-sided contrast
 * at the partner's commit; memory units get BOTH dates (T1, core), T2 is sweep-only without a
 * date, T3 has no row, a set whose members name nothing has no set row [P9c], Kern depth stays 0;
 * another user's ids read as absent.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type ReaderJoin = import("../src/lib/concepts/concept-reader-join").ReaderJoin;
type JoinedUnit = import("../src/lib/concepts/concept-reader-join").JoinedUnit;
type BuildReduction = import("../src/lib/concepts/concept-knowledge").BuildReduction;
type BuiltFact = import("../src/lib/concepts/concept-knowledge").BuiltFact;
type FactDraft = import("../src/lib/concepts/concept-facts").FactDraft;

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : String(d));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-knowstore-test-"));
  const dbUrl = `file:${path.join(dir, "knowledge.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;   // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const ks = await import("../src/lib/concepts/concept-knowledge-store");
    const fsx = await import("../src/lib/concepts/concept-fact-store");
    const store = await import("../src/lib/concepts/concept-store");
    const { fetchKnownConcepts } = await import("../src/lib/concepts/concept-queries");
    const { parseCard } = await import("../src/lib/concepts/concept-card");
    const { parseTypedCard } = await import("../src/lib/concepts/concept-typed-card");

    const now = new Date("2026-10-14T10:00:00Z");
    const alice = await prisma.user.create({ data: { email: "alice@example.test" } });
    const bob = await prisma.user.create({ data: { email: "bob@example.test" } });
    const A = alice.id;
    const SUBJ = "M3 Statistik";
    await prisma.conceptModuleProfile.create({ data: { userId: A, semester: 1, subjectMain: SUBJ, moduleCode: "M3S" } });
    const v1 = (definition: string) => JSON.stringify({ v: 1, definition, keyPoints: [], evidence: [], workedExample: "", examRelevance: "", plans: ["-", "-", "-", "-", "-"], avoid: "" });

    // ── 1. sources and K1 ─────────────────────────────────────────────────────
    console.log("sources and K1");
    const long = `${"Die Streuung beschreibt, wie weit die Werte um den Mittelwert liegen. ".repeat(40)}Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert. ${"Große Stichproben schätzen die Streuung genauer. ".repeat(60)}`;
    const pg = (page: number, title: string, words: number, text = `${title}: Folie zur Statistik.`) =>
      ({ page, label: String(page), title, text, tableText: "", words, hasTable: false, figureHeavy: false, textless: false, header: null, bodyWords: words, bodySparse: words <= 8, pictureBody: false });
    const pages = [pg(1, "Streuungsmaße", 4), pg(2, "Standardabweichung", 60, "Die Standardabweichung ist die Wurzel aus der Varianz."), pg(3, "Varianz", 900, long),
      pg(4, "Stichprobenumfang", 55), pg(5, "Welch-Test", 70), pg(6, "Literatur", 3)];
    const extract = { format: "pdf" as const, layout: "slide" as const, pageCount: 6, pages, stats: { textPages: 6, tablePages: 0, figurePages: 0, textlessPages: 0, words: 1092 }, warnings: [] };
    const UP = "upload-1";
    const file = { name: "Streuung.pdf", mimeType: "application/pdf", sha256: "abc", archiveUrl: "gs://b/users/a/Streuung.pdf", extract };
    const saved = await ks.saveSources(A, { uploadId: UP, semester: 1, subjectMain: SUBJ }, [file]);
    const again = await ks.saveSources(A, { uploadId: UP, semester: 1, subjectMain: SUBJ }, [file]);
    const src = saved[0].sourceId;
    check("a source with its pages, stored once", saved[0].created && !again[0].created && again[0].sourceId === src
      && (await prisma.conceptSourcePage.count({ where: { sourceId: src } })) === 6);

    const ladderLecture = await prisma.conceptLecture.create({ data: { userId: A, uploadId: "ladder-1", semester: 1, subjectMain: SUBJ, title: "Lagemaße", status: "ready" } });
    const lad = (handle: string, name: string, o: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId: A, lectureId: ladderLecture.id, semester: 1, subjectMain: SUBJ, handle, name, rank: "A", card: v1(`${name}: Lagemaß.`), ...o },
    });
    const mean = await lad("K1", "Mittelwert", { tracked: true, trackedReason: "rank" });
    const median = await lad("K2", "Median", { rank: "B" });
    const ju = (handle: string, topicRef: string, name: string, o: Partial<JoinedUnit> = {}): JoinedUnit => ({
      handle, topicRef, name, kind: "Construct", family: "construct", kern: false, tricky: false, tier: "T2", precision: false, setLike: false, rank: "B",
      tracked: false, cycleSize: 1, depthFull: false, emphasis: 1, sourceId: src, pageFrom: 2, pageTo: 2, pagesUnverified: false, anchor: "",
      dependsOn: [], confusableWith: [], sameAsId: null, existing: null, ...o,
    });
    const topic = (ref: string, title: string, handles: string[]) => ({ ref, title, summary: `${title} im Überblick.`, argument: [{ step: "claim", text: title, pages: [2] }], examHints: [], handles });
    const units1 = [
      ju("K1", "T1", "Standardabweichung", { kern: true, rank: "A", tier: "T1", tricky: true, cycleSize: 2, confusableWith: ["K2"] }),
      ju("K2", "T1", "Varianz", { kern: true, rank: "A", tier: "T1", depthFull: true, pageFrom: 3, pageTo: 3 }),
      ju("K3", "T1", "Stichprobenumfang", { kind: "Definition", pageFrom: 4, pageTo: 4, dependsOn: ["K1"] }),
      ju("K4", "T2", "Welch-Test", { kind: "Procedure", family: "procedure", pageFrom: 5, pageTo: 5 }),
      ju("K5", "T2", "Mittelwert", { kind: "Definition", rank: "C", tier: "T3", sameAsId: mean.id }),
    ];
    const join = (units: JoinedUnit[], uncovered: ReaderJoin["uncovered"] = [{ sourceId: src, from: 5, to: 6 }]): ReaderJoin => ({
      ok: true, failure: null, language: "Deutsch", discipline: "statistik", subfield: "Streuungsmaße", moduleFit: "ja", notation: "s, σ², n",
      topics: [topic("T1", "Streuungsmaße", units.filter((u) => u.topicRef === "T1").map((u) => u.handle)), topic("T2", "Mittelwertvergleiche", units.filter((u) => u.topicRef === "T2").map((u) => u.handle))],
      units, figures: [], skips: [{ sourceId: src, page: 1, reason: "Titelfolie" }], uncovered, kernBench: [], warnings: [],
      edges: units.flatMap((u) => [
        ...u.dependsOn.map((h) => ({ fromHandle: u.handle, toHandle: h, toConceptId: null, type: "DEPENDS_ON" as const, basis: "reasoning" as const, origin: "reader" as const, status: "active" as const })),
        ...u.confusableWith.map((h) => ({ fromHandle: u.handle, toHandle: h, toConceptId: null, type: "CONFUSED_WITH" as const, basis: "reasoning" as const, origin: "reader" as const, status: "active" as const })),
        ...(u.sameAsId ? [{ fromHandle: u.handle, toHandle: null, toConceptId: u.sameAsId, type: "SAME_AS" as const, basis: "name" as const, origin: "code" as const, status: "proposed" as const }] : []),
      ]),
    });
    const k1 = await ks.createTeamLectures({ userId: A, runId: UP, semester: 1, subjectMain: SUBJ, language: "german", join: join(units1), lectureTitle: "Streuung" });
    const lectures = await prisma.conceptLecture.findMany({ where: { uploadId: UP }, orderBy: { createdAt: "asc" } });
    const team = await prisma.concept.findMany({ where: { lectureId: { in: lectures.map((l) => l.id) } } });
    const byName = new Map(team.map((c) => [c.name, c]));
    const K = (n: string) => byName.get(n) as (typeof team)[number];
    check("one team lecture per topic: ready, building, module code from his profile", lectures.length === 2 && k1.created && k1.newUnitIds.length === 5
      && lectures.every((l) => l.lane === "team" && l.status === "ready" && l.buildState === "building" && l.moduleCode === "M3S" && l.buildRunId === UP));
    check("the material JSON names the archived file (K-U6)", JSON.parse(lectures[0].sourceMaterialContent ?? "{}").fileUrl === file.archiveUrl);
    check("K1 record: topic ref, trusted skip, unread range, per-unit source", ks.k1Of(lectures[0].coverage).topicRef === "T1"
      && ks.k1Of(lectures[0].coverage).skips[0]?.page === 1 && ks.k1Of(lectures[0].coverage).units.K1?.sourceId === src);
    check("every team unit is untracked and undated whatever its rank (D4)", team.length === 5
      && team.every((c) => c.lane === "team" && !c.tracked && c.trackedReason === null && c.ladderDueDate === null && c.nextReviewDate === null && c.buildState === "pending"));
    check("Kern, rank, tier, depthFull, cycle size as the join says", K("Standardabweichung").kern && K("Standardabweichung").rank === "A"
      && K("Standardabweichung").cycleSize === 2 && K("Varianz").depthFull && !K("Stichprobenumfang").kern && K("Mittelwert").tier === "T3");
    const ph = JSON.parse(K("Standardabweichung").card) as { partners?: string[] };
    check("a placeholder v1 card with the partner handles", parseCard(K("Standardabweichung").card).definition === "" && ph.partners?.join() === "K2");
    const edges1 = await prisma.conceptEdge.findMany({ where: { userId: A } });
    const cw = edges1.find((e) => e.type === "CONFUSED_WITH");
    check("Reader edges: DEPENDS_ON active, CONFUSED_WITH smaller id first", edges1.some((e) => e.type === "DEPENDS_ON" && e.status === "active" && e.origin === "reader")
      && !!cw && cw.fromId < cw.toId);
    check("the likely repeat is a proposed SAME_AS (origin code, basis name)", edges1.some((e) => e.type === "SAME_AS" && e.toId === mean.id && e.status === "proposed" && e.basis === "name"));
    const rerun = await ks.createTeamLectures({ userId: A, runId: UP, semester: 1, subjectMain: SUBJ, language: "german", join: join(units1) });
    check("a re-run writes nothing and maps every handle to the same row", !rerun.created && rerun.newUnitIds.length === 0
      && rerun.units.get("K1")?.id === K("Standardabweichung").id && (await prisma.concept.count({ where: { lectureId: { in: lectures.map((l) => l.id) } } })) === 5);
    // The rest part: the join re-ranks (Varianz loses Kern, a new unit proposed as Kern) and a new name takes an old handle.
    const units2 = [units1[0], { ...units1[1], kern: false, rank: "B" as const }, ju("K3", "T1", "Standardfehler", { kern: true, rank: "A", tier: "T1" }),
      { ...units1[2], handle: "K4" }, { ...units1[3], handle: "K5" }, { ...units1[4], handle: "K6" }];
    const rest = await ks.createTeamLectures({ userId: A, runId: UP, semester: 1, subjectMain: SUBJ, language: "german", join: join(units2, []) });
    const se = await prisma.concept.findFirst({ where: { name: "Standardfehler" } });
    check("the rest join adds only its new unit, on a free handle", rest.created && rest.newUnitIds.length === 1 && se?.handle === "K6" && se.lectureId === lectures[0].id);
    check("… never more Kern than the join grants (2 stored, 2 in the join → no Kern)", se?.kern === false && se?.rank === "B" && K("Varianz").kern);
    check("… and refreshes every K1 record (no unread range left)", (await prisma.conceptLecture.findMany({ where: { uploadId: UP } })).every((l) => ks.k1Of(l.coverage).uncovered.length === 0));

    // ── 2. the ladder writers ignore team units ──────────────────────────────
    console.log("ladder lane guards");
    check("trackConcept never tracks a team unit", (await store.trackConcept(A, K("Stichprobenumfang").id, "user", now)) === null
      && !(await prisma.concept.findUnique({ where: { id: K("Stichprobenumfang").id } }))?.tracked);
    check("trackConcept still tracks a ladder concept", (await store.trackConcept(A, median.id, "user", now)) !== null);
    await prisma.concept.update({ where: { id: K("Mittelwert").id }, data: { tracked: true } });   // even a (never written) tracked team row
    const known = await fetchKnownConcepts(A, 1, SUBJ);
    check("fetchKnownConcepts lists ladder concepts only", known.some((k) => k.id === mean.id) && !known.some((k) => k.id === K("Mittelwert").id));
    await prisma.concept.update({ where: { id: K("Mittelwert").id }, data: { tracked: false } });

    // ── 3. facts and verdicts ────────────────────────────────────────────────
    console.log("facts and verdicts");
    const L1 = lectures[0].id;
    const bf = (key: string, unitId: string, facet: string, text: string, anchor: string, o: Partial<BuiltFact> = {}, d: Partial<FactDraft> = {}): BuiltFact => ({
      key, unitId, newUnitKey: null, replacesId: null, text, sourceId: src, lectureId: L1, page: 2, anchorKind: "text", match: "exact", status: "anchored",
      note: null, risk: false, framed: false, core: false, accept: [], ...o,
      draft: { unitKey: key, facet, type: "definition", tier: "T2", subject: text.split(" ")[1] ?? "", relation: "ist", value: text, qualifier: "", direction: "none",
        system: null, variant: null, keySlot: "subject", persons: null, subjectFrom: "anchor", setKey: null, pos: null, alsoCalled: [], page: 2, anchor, ...d },
    });
    const sd = K("Standardabweichung").id, va = K("Varianz").id, n = K("Stichprobenumfang").id;
    const red: BuildReduction = {
      facts: [
        bf("F1", sd, "definition", "Die Standardabweichung ist die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz", { core: true }, { tier: "T1" }),
        bf("F2", sd, "example", "Bei s² = 100 ist s = 10", "s² = 100", {}, { type: "example", tier: "T2" }),
        bf("F3", sd, "conditions", "Die Standardabweichung ist nie negativ", "nie negativ", {}, { type: "property", tier: "T3" }),
        bf("F8", sd, "conditions", "Die Standardabweichung hat die Einheit der Messwerte", "Einheit der Messwerte", {}, { type: "property", tier: "T1" }),
        bf("F4", sd, "conditions", "Schritt 1: Abweichungen quadrieren", "Abweichungen quadrieren", {}, { type: "property", setKey: "S1", pos: 1 }),
        bf("F5", sd, "conditions", "Schritt 2: Wurzel ziehen", "Wurzel ziehen", {}, { type: "property", setKey: "S1", pos: 2 }),
        bf("F6", sd, "measured_by", "zu viel", "zu viel", { status: "dropped", note: "cap" }),
        bf("G1", va, "definition", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert", { page: 3, core: true }, { tier: "T1", page: 3 }),
        bf("F7", sd, "shown_by", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert", "Die Varianz ist die mittlere quadrierte Abweichung", { status: "dropped", note: "duplicate_of:G1", page: 3 }),
        bf("H1", n, "definition", "Der Stichprobenumfang ist die Anzahl der Beobachtungen", "Anzahl der Beobachtungen", { page: 4 }, { page: 4 }),
      ],
      sets: [{ key: "S1", unitId: sd, newUnitKey: null, name: "Berechnung der Standardabweichung", ordered: true, tier: "T2", size: 2, status: "complete", memberKeys: ["F4", "F5"], page: 2, anchor: null }],
      contrasts: [
        { key: "C1", unitA: sd, unitB: va, factKeysA: ["F1"], factKeysB: [], feature: "Die Standardabweichung ist die Wurzel aus der Varianz", fillB: true, note: null },
        { key: "C2", unitA: sd, unitB: n, factKeysA: ["F1"], factKeysB: [], feature: "Der Median ist robuster", fillB: true, note: null },
      ],
      procedures: [], newUnits: [{ key: "N1", name: "Spannweite", kind: "Definition", tier: "T2", rank: "C", lectureId: L1, sourceId: src, pageFrom: 2, pageTo: 2 }],
      empty: [], references: [{ unitId: sd, facet: "shown_by", factId: null, factKey: "G1" }], displaced: [], retryUnitKeys: [], repairUnits: [], rejected: [], warnings: [],
    };
    const task = { runId: UP, taskId: "task-build-1" };
    const c1 = await fsx.commitFacts(A, task, red);
    const c1b = await fsx.commitFacts(A, task, red);
    const factRow = async (key: string) => prisma.conceptFact.findUnique({ where: { id: c1.factIds.get(key) as string } });
    check("facts stored with handles, dropped ones kept as rows", c1.created.facts === 10 && (await factRow("F1"))?.handle === "F1" && (await factRow("F6"))?.status === "dropped");
    check("a re-run of the task writes nothing and finds the same rows", c1b.created.facts === 0 && c1b.created.sets === 0 && c1b.factIds.get("F1") === c1.factIds.get("F1"));
    const f7 = await factRow("F7");
    check("a reference is stored `duplicate` of its owner, keeping the facet", f7?.status === "duplicate" && f7.dupOfId === c1.factIds.get("G1") && f7.facet === "shown_by");
    check("the set and its ordered members", (await factRow("F4"))?.setId === c1.setIds.get("S1") && (await factRow("F5"))?.setPos === 2);
    const nu = await prisma.concept.findUnique({ where: { id: c1.newUnitIds.get("N1") as string } });
    check("a gap NEW_UNIT: team lane, untracked, never Kern", nu?.lane === "team" && !nu.tracked && !nu.kern && nu.rank === "C" && nu.buildState === "pending");
    const c1edge = await prisma.conceptEdge.findUnique({ where: { id: c1.contrastIds.get("C1") as string } });
    check("the contrast lands on the Reader's partner edge (builder evidence)", c1edge?.id === cw?.id && c1edge?.origin === "builder" && JSON.parse(c1edge.factIds).length === 1);
    const repair = await fsx.commitFacts(A, { runId: UP, taskId: "task-repair" }, { ...red, facts: [bf("R1", n, "definition", "Der Stichprobenumfang n ist die Anzahl der Beobachtungen", "Anzahl der Beobachtungen", { replacesId: c1.factIds.get("H1") as string, page: 4 }, { page: 4 })], sets: [], contrasts: [], newUnits: [], references: [] });
    const h1 = await factRow("H1");
    check("a repair rewrites the fact it names by CAS", repair.factIds.get("R1") === h1?.id && h1?.text.includes("n ist") === true && h1?.version === 1 && repair.created.facts === 0);
    await prisma.conceptFact.update({ where: { id: c1.factIds.get("F2") as string }, data: { verifiedBy: "student", status: "verified" } });
    const verdict = (key: string, status: "verified" | "dropped") => ({ factId: c1.factIds.get(key) as string, status, verifiedBy: status === "verified" ? "flash" as const : null, verifyQuote: status === "verified" ? "Zitat" : null, note: status === "dropped" ? "PARTLY" : null });
    const applied = await fsx.applyVerdicts(A, "task-verify-1", { facts: [verdict("F1", "verified"), verdict("G1", "verified"), verdict("H1", "verified"), verdict("F2", "dropped")], contrasts: [{ contrastId: c1edge?.id as string, teachable: true, blankFeature: false }] });
    check("verdicts by CAS; his own confirmation is never moved", applied.facts === 3 && applied.skipped === 1 && (await factRow("F2"))?.status === "verified" && (await factRow("F1"))?.verifyTaskId === "task-verify-1");
    check("a foreign user's verdict touches nothing", (await fsx.applyVerdicts(bob.id, "x", { facts: [verdict("F3", "dropped")], contrasts: [] })).skipped === 1 && (await factRow("F3"))?.status === "anchored");

    // ── 4. cards and memory units ────────────────────────────────────────────
    console.log("cards and memory units");
    const cardSd = await fsx.commitCardRevision(A, sd, "build", "task-verify-1", now);
    const sdRow = await prisma.concept.findUnique({ where: { id: sd } });
    check("rev 1: pointer moved, built, Kern depth still 0 (errata P3b 4)", cardSd?.created === true && cardSd.rev === 1 && sdRow?.cardRev === 1 && sdRow.buildState === "built" && sdRow.depth === 0);
    const legacy = JSON.parse(sdRow?.card ?? "{}") as { partners?: string[] };
    check("Concept.card = the v1 projection with its partner handles", parseCard(sdRow?.card ?? "").definition.includes("Wurzel aus der Varianz") && legacy.partners?.join() === "K2");
    const tc = cardSd?.card;
    check("the card shows the owner's fact under the reference facet", !!tc?.facets.some((r) => r.facet === "shown_by" && r.factIds.includes(c1.factIds.get("G1") as string)));
    check("a one-sided contrast is not teachable yet", !!tc && tc.contrasts.length === 2 && tc.contrasts.every((c) => !c.teachable));
    check("a build commits once per unit", (await fsx.commitCardRevision(A, sd, "build", "task-verify-2", now))?.created === false
      && (await prisma.conceptCardRevision.count({ where: { conceptId: sd } })) === 1);
    const mem = await prisma.conceptMemory.findMany({ where: { conceptId: sd } });
    const memOf = (key: string) => mem.find((m) => m.unitId === c1.factIds.get(key));
    const t1 = memOf("F8");
    const core = mem.find((m) => m.unitKind === "core");
    check("T1 fact: phase new, BOTH dates on its intake day (root rule 4)", !!t1?.ladderDueDate && iso(t1.ladderDueDate) === iso(t1.nextReviewDate) && t1.phase === "new" && !t1.sweepOnly);
    check("[P9f, call 3] the Kern's only askable core fact (F1) has no fact row: its core row carries it", !memOf("F1") && !!core);
    check("the Kern core gets its own row with both dates, paired with its confusion partner", !!core?.ladderDueDate && iso(core.ladderDueDate) === iso(core.nextReviewDate)
      && core.pairKey === [sd, va].sort().join("|"));
    check("T2 fact: sweep-only, no date; T3: no row (library only)", memOf("F4")?.sweepOnly === true && memOf("F4")?.nextReviewDate === null && !memOf("F3") && !memOf("F6"));
    check("[P9c] a set whose members name nothing (S1, a course of statements): no set row, its members plain T2 rows (unit sets: test-concept-member-rows.ts)",
      !mem.some((m) => m.unitKind === "set") && memOf("F5")?.unitKind === "fact" && memOf("F5")?.sweepOnly === true);
    const cardVa = await fsx.commitCardRevision(A, va, "build", "task-verify-1", now);
    const cvEdge = await prisma.conceptEdge.findUnique({ where: { id: c1edge?.id as string } });
    check("the partner's commit fills its core facts into the contrast; FEATURE still holds", JSON.parse(cvEdge?.factIds ?? "[]").includes(c1.factIds.get("G1"))
      && cvEdge?.feature !== "" && cardVa?.card.contrasts.some((c) => c.partnerId === sd && c.teachable) === true);
    await fsx.commitCardRevision(A, n, "build", "task-verify-1", now);
    const c2edge = await prisma.conceptEdge.findUnique({ where: { id: c1.contrastIds.get("C2") as string } });
    check("a FEATURE the filled side does not cover is blanked (reasoning partner)", c2edge?.feature === "" && c2edge.basis === "reasoning");
    const [fixA, fixB] = await Promise.all([fsx.commitCardRevision(A, sd, "fix", "task-fix-a", now), fsx.commitCardRevision(A, sd, "fix", "task-fix-b", now)]);
    check("concurrent revisions: one rev 2, the pointer at 2 (CAS)", [fixA, fixB].filter((r) => r?.created).length === 1 && (await prisma.concept.findUnique({ where: { id: sd } }))?.cardRev === 2);
    check("a task's revision once", (await fsx.commitCardRevision(A, sd, "fix", fixA?.created ? "task-fix-a" : "task-fix-b", now))?.created === false);
    const ladderRev = await fsx.commitCardRevision(A, mean.id, "backfill", "task-import", now);
    check("a ladder concept's v1 card is never overwritten", ladderRev?.buildState === "empty" && (await prisma.concept.findUnique({ where: { id: mean.id } }))?.card === mean.card);
    const empty = await fsx.commitCardRevision(A, se?.id as string, "build", "t", now);
    check("a unit without a teachable fact: buildState empty, no memory row", empty?.buildState === "empty" && (await prisma.conceptMemory.count({ where: { conceptId: se?.id } })) === 0);
    check("a stored revision parses back", parseTypedCard((await prisma.conceptCardRevision.findFirst({ where: { conceptId: sd, rev: 1 } }))?.card ?? "").rev === 1);
    // A crash between the revision insert and the pointer CAS (review P6-C01): the retry finishes it.
    const units = await prisma.conceptMemory.count({ where: { conceptId: va } });
    const crash = async () => {
      await prisma.concept.update({ where: { id: va }, data: { cardRev: 0, buildState: "pending" } });
      await prisma.conceptMemory.deleteMany({ where: { conceptId: va } });
    };
    const finished = async () => {
      const row = await prisma.concept.findUnique({ where: { id: va } });
      return row?.cardRev === 1 && row.buildState === "built" && units > 0 && (await prisma.conceptMemory.count({ where: { conceptId: va } })) === units;
    };
    await crash();
    const retried = await fsx.commitCardRevision(A, va, "build", "task-verify-1", now);
    check("a crashed commit: the task's retry finishes it — pointer, built, every memory unit", retried?.created === false && retried.rev === 1 && (await finished()));
    await crash();
    const net = await fsx.commitCardRevision(A, va, "build", "task-c1", now);
    check("…and so does c1's safety net under another task (the insert's P2002), still one revision",
      net?.created === false && net.rev === 1 && (await finished()) && (await prisma.conceptCardRevision.count({ where: { conceptId: va } })) === 1);

    // ── 5. tenant scope ──────────────────────────────────────────────────────
    console.log("tenant scope");
    check("another user's concept has no card commit", (await fsx.commitCardRevision(bob.id, va, "build", null, now)) === null);
    check("another user's facts are not his to commit onto", (await fsx.commitFacts(bob.id, { runId: UP, taskId: "bob" }, red)).created.facts === 0);
    check("another user's upload is not his K1", (await ks.createTeamLectures({ userId: bob.id, runId: UP, semester: 1, subjectMain: SUBJ, language: "german", join: join(units1) })).newUnitIds.length === 5
      && (await ks.saveSources(bob.id, { uploadId: UP, semester: 1, subjectMain: SUBJ }, [file]))[0].created);
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
