// @suite conceptknowstore
/**
 * Konzept-Lernen team engine P6 — the upload store and the graph writer on a database, run with
 * `npm run test:conceptknowstore` (book §9.4; K1, facts and cards: tests/test-concept-knowledge-
 * store.ts). DB-backed like tests/test-concept-store.ts (throwaway SQLite via `prisma db push`, no
 * dotenv, no Turso, no model call; archive deletes and pushes are injected). Statistics only.
 *
 * Pinned: the slide coverage (content pages, covered pages, one gap plan per upload) stored beside
 * the K1 record; the run's counts; the cited pages a grader reads, trimmed around their anchors;
 * module codes filled once; the graph writer (symmetric orientation, SAME_AS always proposed, his
 * decision never overwritten, stronger evidence taken); a failed or stopped upload removed only
 * before its first verified fact; the lecture delete's additions (merged-away facts with their
 * memory, stale items, sources with the last lecture) and the ladder re-track that skips team
 * units; another user's ids read as absent.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type JoinedUnit = import("../src/lib/concepts/concept-reader-join").JoinedUnit;
type BuiltFact = import("../src/lib/concepts/concept-knowledge").BuiltFact;

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-uploadstore-test-"));
  const dbUrl = `file:${path.join(dir, "upload.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;   // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const ks = await import("../src/lib/concepts/concept-knowledge-store");
    const us = await import("../src/lib/concepts/concept-upload-store");
    const fsx = await import("../src/lib/concepts/concept-fact-store");
    const gs = await import("../src/lib/concepts/concept-graph-store");
    const store = await import("../src/lib/concepts/concept-store");

    // ── fixture: one upload of two topics, three facts, three cards ──────────
    const now = new Date("2026-10-14T10:00:00Z");
    const alice = await prisma.user.create({ data: { email: "alice@example.test" } });
    const bob = await prisma.user.create({ data: { email: "bob@example.test" } });
    const A = alice.id;
    const B = bob.id;
    const SUBJ = "M3 Statistik";
    const UP = "upload-1";
    await prisma.conceptModuleProfile.create({ data: { userId: A, semester: 1, subjectMain: SUBJ, moduleCode: "M3S" } });
    const long = `${"Die Streuung beschreibt, wie weit die Werte um den Mittelwert liegen. ".repeat(40)}Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert. ${"Große Stichproben schätzen die Streuung genauer. ".repeat(60)}`;
    const pg = (page: number, title: string, words: number, text = `${title}: Folie zur Statistik.`) =>
      ({ page, label: String(page), title, text, tableText: "", words, hasTable: false, figureHeavy: false, textless: false, header: null, bodyWords: words, bodySparse: words <= 8, pictureBody: false });
    const pages = [pg(1, "Streuungsmaße", 4), pg(2, "Standardabweichung", 60, "Die Standardabweichung ist die Wurzel aus der Varianz."), pg(3, "Varianz", 900, long),
      pg(4, "Stichprobenumfang", 55), pg(5, "Welch-Test", 70), pg(6, "Literatur", 3)];
    const file = {
      name: "Streuung.pdf", mimeType: "application/pdf", sha256: "abc", archiveUrl: "gs://b/Streuung.pdf",
      extract: { format: "pdf" as const, layout: "slide" as const, pageCount: 6, pages, stats: { textPages: 6, tablePages: 0, figurePages: 0, textlessPages: 0, words: 1092 }, warnings: [] },
    };
    const src = (await ks.saveSources(A, { uploadId: UP, semester: 1, subjectMain: SUBJ }, [file]))[0].sourceId;
    const ladder = await prisma.conceptLecture.create({ data: { userId: A, uploadId: "ladder-1", semester: 1, subjectMain: SUBJ, title: "Lagemaße", status: "ready" } });
    const lad = (lectureId: string, handle: string, name: string, o: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId: A, lectureId, semester: 1, subjectMain: SUBJ, handle, name, rank: "A", card: JSON.stringify({ v: 1, definition: `${name}: Lagemaß.`, keyPoints: [], evidence: [], workedExample: "", examRelevance: "", plans: ["-", "-", "-", "-", "-"], avoid: "" }), ...o },
    });
    const mean = await lad(ladder.id, "K1", "Mittelwert", { tracked: true, trackedReason: "rank" });
    const median = await lad(ladder.id, "K2", "Median", { rank: "B" });
    const ju = (handle: string, topicRef: string, name: string, o: Partial<JoinedUnit> = {}): JoinedUnit => ({
      handle, topicRef, name, kind: "Construct", family: "construct", kern: false, tricky: false, tier: "T2", precision: false, setLike: false, rank: "B", tracked: false,
      cycleSize: 1, depthFull: false, emphasis: 1, sourceId: src, pageFrom: 2, pageTo: 2, pagesUnverified: false, anchor: "", dependsOn: [], confusableWith: [], sameAsId: null, existing: null, ...o,
    });
    const topic = (ref: string, title: string, handles: string[]) => ({ ref, title, summary: "", argument: [], examHints: [], handles });
    const k1 = await ks.createTeamLectures({
      userId: A, runId: UP, semester: 1, subjectMain: SUBJ, language: "german", join: {
        ok: true, failure: null, language: "de", discipline: "statistik", subfield: "", moduleFit: "", notation: "",
        topics: [topic("T1", "Streuungsmaße", ["K1", "K2", "K3"]), topic("T2", "Mittelwertvergleiche", ["K4"])],
        units: [ju("K1", "T1", "Standardabweichung", { kern: true, rank: "A", tier: "T1" }), ju("K2", "T1", "Varianz", { kern: true, rank: "A", tier: "T1", pageFrom: 3, pageTo: 3 }),
          ju("K3", "T1", "Stichprobenumfang", { kind: "Definition", pageFrom: 4, pageTo: 4 }), ju("K4", "T2", "Welch-Test", { kind: "Procedure", pageFrom: 5, pageTo: 5 })],
        edges: [], figures: [], skips: [{ sourceId: src, page: 1, reason: "Titelfolie" }], uncovered: [], kernBench: [], warnings: [],
      },
    });
    const unit = (h: string) => k1.units.get(h)?.id as string;
    const [sd, va, n, welch] = ["K1", "K2", "K3", "K4"].map(unit);
    const L1 = k1.lectures.find((l) => l.topicRef === "T1")?.id as string;
    const L2 = k1.lectures.find((l) => l.topicRef === "T2")?.id as string;
    const bf = (key: string, unitId: string, text: string, page: number, tier: "T1" | "T2"): BuiltFact => ({
      key, unitId, newUnitKey: null, replacesId: null, text, sourceId: src, lectureId: L1, page, anchorKind: "text", match: "exact", status: "anchored", note: null,
      risk: false, framed: false, core: tier === "T1", accept: [],
      draft: { unitKey: key, facet: "definition", type: "definition", tier, subject: text.split(" ")[1], relation: "ist", value: text, qualifier: "", direction: "none", system: null,
        variant: null, keySlot: "subject", persons: null, subjectFrom: "anchor", setKey: null, pos: null, alsoCalled: [], page, anchor: text },
    });
    const facts = await fsx.commitFacts(A, { runId: UP, taskId: "build-1" }, {
      facts: [bf("F1", sd, "Die Standardabweichung ist die Wurzel aus der Varianz", 2, "T1"), bf("G1", va, "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert", 3, "T1"),
        bf("H1", n, "Der Stichprobenumfang ist die Anzahl der Beobachtungen", 4, "T2")],
      sets: [], contrasts: [], procedures: [], newUnits: [], empty: [], references: [], displaced: [], retryUnitKeys: [], repairUnits: [], rejected: [], warnings: [],
    });
    const fid = (k: string) => facts.factIds.get(k) as string;
    await fsx.applyVerdicts(A, "verify-1", { facts: ["F1", "G1"].map((k) => ({ factId: fid(k), status: "verified" as const, verifiedBy: "flash" as const, verifyQuote: "Zitat", note: null })), contrasts: [] });
    for (const id of [sd, va, n]) await fsx.commitCardRevision(A, id, "build", "verify-1", now);

    // ── 1. coverage and counts ───────────────────────────────────────────────
    console.log("coverage and counts");
    const cov = await us.computeAndStoreCoverage(A, UP);
    const covL = JSON.parse((await prisma.conceptLecture.findUnique({ where: { id: L1 } }))?.coverage ?? "{}") as Record<string, unknown>;
    // [P9h5b, X6; call 1] the 3-word „Literatur“ page p6 lies in no unit and no skip: content whatever its word count (gap-built or named)
    // [P9h6, run-13 S3] p3's 900 words keep only the Varianz sentence written: its open lines buy the second gap call
    check("5 content pages (the skip out), 3 covered, a gap plan of p5 and the read „Literatur“ page p6, then p3's open lines", cov?.contentPages === 5 && cov.coveredPages === 3
      && JSON.stringify(cov.gapCalls.map((c) => c.map((p) => p.page))) === "[[5,6],[3]]", JSON.stringify(cov?.gapCalls));
    check("stored on every lecture beside the K1 record, without the gap plan and its open lines", covL.contentPages === 5 && !("gapCalls" in covL) && !("openLines" in covL) && ks.k1Of(JSON.stringify(covL)).topicRef === "T1"
      && (JSON.parse((await prisma.conceptLecture.findUnique({ where: { id: L2 } }))?.coverage ?? "{}") as { coveredPages?: number }).coveredPages === 3);
    check("per-lecture share", (cov?.lectureShare[L1]?.verified ?? 0) === 2 && (cov?.lectureShare[L2]?.units ?? 0) === 1);
    await prisma.conceptRun.create({ data: { id: UP, userId: A, kind: "upload", priorityClass: 1, callCap: 40 } });
    await prisma.conceptTask.create({ data: { runId: UP, userId: A, key: "gap:0", role: "builder", groupKey: "gap", priorityClass: 2 } });
    check("once the run had its gap builds, no second gap plan", (await us.computeAndStoreCoverage(A, UP))?.gapCalls.length === 0);
    const counts = await us.knowledgeCounts(UP);
    // [P9f, call 3] Each Kern's only core fact rides its core row: two core rows and H1's fact row.
    check("the run's counts", counts?.units === 4 && counts.kern === 2 && counts.kernNames.join() === "Standardabweichung,Varianz" && counts.cards === 3
      && counts.facts.verified === 2 && counts.teachable === 3 && counts.memoryUnits === 3 && counts.pages === 6, JSON.stringify(counts));
    check("no counts for an unknown run", (await us.knowledgeCounts("nope")) === null);

    // ── 2. cited pages and module codes ──────────────────────────────────────
    console.log("cited pages and module codes");
    const cited = await ks.citedPageText(A, [fid("G1"), fid("F1"), "nope"]);
    check("first cited first; a long page trimmed around its anchor", cited.length === 2 && cited[0].page === 3 && cited[0].text.length <= ks.CITED_PAGE_CHARS
      && cited[0].text.includes("Die Varianz ist die mittlere quadrierte Abweichung") && cited[0].text.startsWith("…") && cited[1].text === pages[1].text);
    check("the head of a page whose anchor is not on it", ks.trimAroundAnchors(long, ["kein Treffer hier"]) === long.slice(0, ks.CITED_PAGE_CHARS));
    check("at most CITED_PAGES_MAX pages", ks.CITED_PAGES_MAX === 4 && (await ks.citedPageText(A, [fid("F1"), fid("G1"), fid("H1")])).length === 3);
    check("module codes filled on ladder rows from his profile, once", (await ks.ensureModuleCodes(A)) === 3
      && (await prisma.concept.findUnique({ where: { id: mean.id } }))?.moduleCode === "M3S" && (await ks.ensureModuleCodes(A)) === 0);

    // ── 3. the graph writer ──────────────────────────────────────────────────
    console.log("graph writer");
    const link = await gs.linkCandidateRows(A, L1);
    check("linker rows: the lecture's built units are new, his other concepts the pool", link.nodes.map((x) => x.name).sort().join() === "Standardabweichung,Stichprobenumfang,Varianz"
      && link.pool.some((p) => p.id === mean.id && p.moduleCode === "M3S" && p.definition.startsWith("Mittelwert")) && link.pool.some((p) => p.id === welch));
    const ge = await gs.commitEdges(A, [
      { fromId: va, toId: sd, type: "RIVAL_OF", basis: "reasoning", origin: "linker", status: "active" },
      { fromId: sd, toId: median.id, type: "SAME_AS", basis: "reasoning", origin: "linker", status: "active" },
      { fromId: sd, toId: sd, type: "EXTENDS", basis: "reasoning", origin: "linker", status: "proposed" },
      { fromId: n, toId: sd, type: "DEPENDS_ON", basis: "reasoning", origin: "reader", status: "active" },
    ]);
    const rival = await prisma.conceptEdge.findFirst({ where: { type: "RIVAL_OF" } });
    const sameAs = () => prisma.conceptEdge.findFirst({ where: { type: "SAME_AS", fromId: sd } });
    check("symmetric smaller id first, SAME_AS forced proposed, a self-edge skipped", rival?.fromId === [va, sd].sort()[0] && ge.skipped[0]?.reason === "self"
      && (await sameAs())?.status === "proposed" && ge.created === 3);
    const again = await gs.commitEdges(A, [{ fromId: n, toId: sd, type: "DEPENDS_ON", basis: "source", origin: "linker", status: "active", factIds: [fid("H1")] }]);
    const dep = await prisma.conceptEdge.findFirst({ where: { type: "DEPENDS_ON" } });
    check("a stored edge takes stronger evidence (cited facts from the linker)", again.updated === 1 && dep?.origin === "linker" && dep.basis === "source");
    await prisma.conceptEdge.updateMany({ where: { type: "SAME_AS", fromId: sd }, data: { status: "rejected" } });
    await gs.commitEdges(A, [{ fromId: sd, toId: median.id, type: "SAME_AS", basis: "source", origin: "linker", status: "proposed", factIds: [fid("F1")] }]);
    check("his decision is never overwritten by a later proposal", (await sameAs())?.status === "rejected" && (await sameAs())?.basis === "reasoning");
    await gs.commitEdges(A, [{ fromId: va, toId: mean.id, type: "EXTENDS", basis: "reasoning", origin: "linker", status: "active" }]);
    check("merge taps count the proposals touching a module", (await gs.proposedMergeCount(A, "M3S")) === 1 && (await gs.proposedMergeCount(A, "M9")) === 0);

    // ── 4. failure and stop ──────────────────────────────────────────────────
    console.log("failure and stop");
    const removed: string[] = [];
    const pushes: { title: string; body: string }[] = [];
    const removeFile = async (url: string) => { removed.push(url); };
    const push = async (p: { title: string; body: string }) => { pushes.push(p); return []; };
    const upload = async (id: string) => {
      await ks.saveSources(A, { uploadId: id, semester: 1, subjectMain: SUBJ }, [{ ...file, archiveUrl: `gs://b/${id}.pdf` }]);
      await prisma.conceptRun.create({ data: { id, userId: A, kind: "upload", priorityClass: 1, callCap: 40, callCount: 1, subjectMain: SUBJ, jobId: id } });
      await prisma.backgroundJob.create({ data: { id, userId: A, type: "concept_team_upload", status: "processing", subjectMain: SUBJ } });
      await prisma.conceptTask.create({ data: { runId: id, userId: A, key: "c1", role: "barrier", priorityClass: 2, depsPending: 1 } });
    };
    await upload("upload-2");
    const fail = await us.failUploadBeforeK1(A, "upload-2", "error", now, { error: new Error("Antwort nicht lesbar"), removeFile, push });
    check("a failed upload goes: sources and archive", fail.removed && fail.sources === 1 && removed.includes("gs://b/upload-2.pdf")
      && (await prisma.conceptSourcePage.count({ where: { source: { uploadId: "upload-2" } } })) === 0);
    check("… its run failed with the error, its tasks cancelled, its job ended `error`", (await prisma.conceptRun.findUnique({ where: { id: "upload-2" } }))?.status === "failed"
      && (await prisma.conceptTask.findFirst({ where: { runId: "upload-2" } }))?.status === "cancelled"
      && (await prisma.backgroundJob.findUnique({ where: { id: "upload-2" } }))?.error === "Antwort nicht lesbar");
    check("… and the push „Konzept-Upload fehlgeschlagen“ says why", pushes.length === 1 && pushes[0].title.includes("Konzept-Upload fehlgeschlagen") && pushes[0].body.startsWith(SUBJ));
    check("an upload with a verified fact is kept (fail and stop)", !(await us.failUploadBeforeK1(A, UP, "error", now, { removeFile, push })).removed
      && !(await us.cancelUploadKnowledge(A, UP, now, { removeFile })).removed && (await prisma.conceptLecture.count({ where: { uploadId: UP } })) === 2 && pushes.length === 1);
    await upload("upload-3");
    const stop = await us.cancelUploadKnowledge(A, "upload-3", now, { removeFile });
    check("the tray's stop before any verified fact removes what the upload stored", stop.removed && (await prisma.conceptSource.count({ where: { uploadId: "upload-3" } })) === 0
      && (await prisma.conceptTask.findFirst({ where: { runId: "upload-3" } }))?.status === "cancelled" && pushes.length === 1);
    check("a failure without a run: removed, no push (the request answers itself)", !(await us.failUploadBeforeK1(A, "upload-9", "cancelled", now, { removeFile, push })).pushed && pushes.length === 1);

    // ── 5. the lecture delete ────────────────────────────────────────────────
    console.log("lecture delete");
    // A merge moved a fact of lecture 2 onto lecture 1's concept; items elsewhere name lecture 2's units.
    const moved = await prisma.conceptFact.create({ data: { userId: A, conceptId: sd, lectureId: L2, handle: "F90", type: "property", facet: "conditions", subject: "Welch", text: "Welch korrigiert die Freiheitsgrade", anchor: "korrigiert die Freiheitsgrade", page: 5, status: "verified" } });
    await prisma.conceptMemory.create({ data: { userId: A, conceptId: sd, lectureId: L2, semester: 1, subjectMain: SUBJ, unitKind: "fact", unitId: moved.id } });
    const item = (key: string, targets: object, o: Record<string, unknown> = {}) => prisma.conceptItem.create({
      data: { userId: A, semester: 1, subjectMain: SUBJ, family: "integration", lane: "depth", text: "Vergleiche …", secret: "{}", dedupeKey: key, status: "live", targets: JSON.stringify(targets), ...o },
    });
    const iCore = await item("i:core", { cores: [welch] });
    const iMoved = await item("i:moved", { facts: [moved.id] });
    const iKeep = await item("i:keep", { facts: [fid("F1")] });
    const iOwn = await item("i:own", {}, { lectureId: L2, conceptId: welch });
    const statusOf = async (id: string) => (await prisma.conceptItem.findUnique({ where: { id } }))?.status;
    const del = await store.deleteLecture(A, L2, now);
    check("deleteLecture answers as before (the archive still used by a sibling)", !!del && del.archiveStillUsed && del.retracked === 0);
    check("a merged-away fact of the lecture goes with its memory row", !(await prisma.conceptFact.findUnique({ where: { id: moved.id } })) && (await prisma.conceptMemory.count({ where: { unitId: moved.id } })) === 0);
    check("items naming its units turn stale, others stay live, its own cascade", (await statusOf(iCore.id)) === "stale" && (await statusOf(iMoved.id)) === "stale"
      && (await statusOf(iKeep.id)) === "live" && (await statusOf(iOwn.id)) === undefined);
    check("the upload's sources stay while a lecture of it remains", (await prisma.conceptSource.count({ where: { uploadId: UP } })) === 1);
    const refs = await us.lectureKnowledgeRefs(A, L1);
    await prisma.conceptLecture.deleteMany({ where: { id: L1 } });
    const clean = refs ? await us.deleteLectureKnowledge(A, refs, { lastOfUpload: true, sourceMaterialContent: JSON.stringify({ fileUrl: "gs://b/other.pdf" }), removeFile }) : null;
    check("with the last lecture its sources go, and archive files its material JSON does not name", clean?.sources === 1 && clean.archived.join() === file.archiveUrl
      && removed.includes(file.archiveUrl) && (await statusOf(iKeep.id)) === "stale");
    // The ladder's re-track of A repeats skips team units (D4).
    const other = await prisma.conceptLecture.create({ data: { userId: A, uploadId: "ladder-2", semester: 1, subjectMain: SUBJ, title: "Wiederholung", status: "ready" } });
    const repeat = await lad(other.id, "K1", "Median (Wdh.)", { rank: "B", rankBeforeSameAs: "A", sameAsId: median.id });
    const teamRepeat = await lad(other.id, "K2", "Median (Team)", { rank: "B", rankBeforeSameAs: "A", sameAsId: median.id, lane: "team" });
    check("another user cannot delete his lecture", (await store.deleteLecture(B, ladder.id, now)) === null);
    const ladderDel = await store.deleteLecture(A, ladder.id, now);
    check("deleting a ladder lecture re-tracks its ladder repeat, never a team unit", ladderDel?.retracked === 1
      && (await prisma.concept.findUnique({ where: { id: repeat.id } }))?.tracked === true && (await prisma.concept.findUnique({ where: { id: teamRepeat.id } }))?.tracked === false);

    // ── 6. tenant scope ──────────────────────────────────────────────────────
    console.log("tenant scope");
    await ks.saveSources(A, { uploadId: "upload-4", semester: 1, subjectMain: SUBJ }, [file]);
    check("another user's upload reads empty", (await us.uploadUnits(B, UP)).length === 0 && (await us.uploadPages(B, "upload-4")).length === 0
      && (await us.computeAndStoreCoverage(B, "upload-4")) === null && (await ks.citedPageText(B, [fid("F1")])).length === 0);
    check("another user's failure removes nothing of his", (await us.failUploadBeforeK1(B, "upload-4", "error", now, { removeFile, push })).sources === 0
      && (await prisma.conceptSource.count({ where: { uploadId: "upload-4" } })) === 1 && (await ks.ensureModuleCodes(B)) === 0);
    check("an edge to another user's concept is skipped", (await gs.commitEdges(B, [{ fromId: sd, toId: va, type: "DEPENDS_ON", basis: "reasoning", origin: "linker", status: "active" }])).skipped.length === 1);
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
