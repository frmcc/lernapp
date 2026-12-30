// @suite teamimport
/**
 * Konzept-Lernen team engine P11 — Nachbauen's Reader join onto the existing upload (`team-backfill-join.ts`,
 * `concept-backfill-store.ts › commitBackfillUnits`), run with `npm run test:teamimport`: a throwaway SQLite database via
 * `prisma db push`, no dotenv, no Turso, no model call. Scripted Reader replies go through the real `readerIO.parse` and
 * the reader reducer, on a seeded imported upload: two topic lectures of ONE ladder upload sharing its handles (K6
 * merged), its file under the old uploadId, both `importing` with the run as `buildRunId`, the caps in the run input.
 * Pinned: EXISTING; the rest parts (SK-05; follow-up 56d1e31: a short rest part's own, one that never advances none); mapping; ladder columns and `Concept.card` byte-identical; new units; edges,
 * K1 records, skipped transcripts, builders in class 5; re-runs; the failure paths (SK-06); commitFacts, uploadSkips,
 * liftSkips; another upload untouched. Statistics content only (root rule 12).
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

const SUBJ = "Statistik I";
const T0 = Date.parse("2026-10-14T08:00:00Z");
const S = {
  zMean: "Die z-Standardisierung zieht den Mittelwert ab und teilt durch die Standardabweichung.",
  mean: "Der Mittelwert ist die Summe aller Werte geteilt durch ihre Anzahl.",
  median: "Der Median teilt die geordneten Werte in zwei gleich große Hälften.",
  quart: "Die Quartile teilen die geordneten Werte in vier gleich große Teile.",
  vari: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.",
  cv: "Der Variationskoeffizient setzt die Standardabweichung ins Verhältnis zum Mittelwert.",
  sd: "Die Standardabweichung ist die Wurzel aus der Varianz.",
  range: "Die Spannweite ist die Differenz zwischen größtem und kleinstem Wert.",
};
/** The deck: title page, Lagemaße (p2–4), Streuungsmaße (p5–7), Literatur. */
const PAGES = [["Statistik I", "Deskriptive Statistik"], ["Mittelwert", S.mean, S.zMean], ["Median", S.median], ["Quartile", S.quart],
  ["Varianz", S.vari, S.cv], ["Standardabweichung", S.sd], ["Spannweite", S.range], ["Literatur", "Bortz und Schuster (2010)"]];

const unit = (key: string, topic: string, name: string, tier: string, page: number, anchor: string, existing = "-", o: { kind?: string; deps?: string; conf?: string } = {}) => [
  "===UNIT_START===", `KEY: ${key}`, `TOPIC: ${topic}`, `NAME: ${name}`, `KIND: ${o.kind ?? "Begriff"}`, "KERN: nein", "TRICKY: nein", `TIER: ${tier}`, "PRECISION: nein",
  "SET_LIKE: nein", `PAGES: ${page}`, `ANCHOR: „${anchor}“`, "EMPHASIS: -", `DEPENDS_ON: ${o.deps ?? "-"}`, `CONFUSABLE_WITH: ${o.conf ?? "-"}`, `EXISTING: ${existing}`, "===UNIT_END===",
].join("\n");
const reply = (last: number, skip: string, topics: string[], units: string[]) => [
  "===MAP_START===", "MATERIAL_LANGUAGE: Deutsch", "DISCIPLINE: statistics", "SUBFIELD: Deskriptive Statistik", "MODULE_FIT: ja", "ARGUMENT:",
  "- definition: Lagemaße beschreiben das Zentrum einer Verteilung [S. 2, 3]", "- method: Streuungsmaße beschreiben ihre Breite [S. 5, 6]", "NOTATION: x̄, s²", `SKIP: ${skip}`, "===MAP_END===",
  ...topics.map((t, i) => ["===TOPIC_START===", `KEY: T${i + 1}`, `TITLE: ${t}`, `SUMMARY: ${t} einer Verteilung.`, "===TOPIC_END==="].join("\n")),
  ...units, "===SUMMARY_START===", `UNITS: ${units.length}`, "FIGURES: 0", `LAST_PAGE_READ: ${last}`, "===SUMMARY_END===",
].join("\n");
/** reader:0 reads p1–5 of 8 (a rest part follows): Quartile first, so join and stored handles differ. */
const REPLY_0 = reply(5, "S. 1: Titelfolie", ["Lagemaße", "Streuungsmaße"], [
  unit("U1", "T1", "Quartile", "T2", 4, S.quart, "-", { deps: "U3" }), unit("U2", "T1", "Mittelwert", "T1", 2, S.mean, "K1"),
  unit("U3", "T1", "Median", "T2", 3, S.median, "K2", { deps: "U2" }), unit("U4", "T2", "Varianz", "T1", 5, S.vari, "K4", { kind: "Verfahren" }),
  unit("U5", "T1", "z-Standardisierung", "T2", 2, S.zMean, "K99"), unit("U6", "T2", "Variationskoeffizient", "T1", 5, S.cv, "K4"),
]);
/** The rest part (p5–8) stops at p6 too: a second rest part (p6–8) follows (`planRestParts`, follow-up 56d1e31). */
const REPLY_REST = reply(6, "S. 8: Literatur", ["Streuungsmaße"], [
  unit("U1", "T1", "Standardabweichung", "T1", 6, S.sd, "-", { deps: "U3", conf: "U3" }), unit("U2", "T1", "Spannweite", "T2", 7, S.range),
  unit("U3", "T1", "Varianz", "T1", 5, S.vari, "K4", { kind: "Verfahren" }),
]);
/** The second rest part (p6–8) reads no page past its first: no third one, the join runs, p7–8 stay unread. */
const REPLY_REST2 = reply(6, "-", [], []);
/** The only Concept / ConceptLecture columns Nachbauen's join may write (team columns): every other one stays byte-identical. */
const TEAM_COLUMNS = ["cardKind", "tier", "emphasis", "pageFrom", "pageTo", "moduleCode", "buildState", "runId", "updatedAt"];
const LECTURE_WRITES = ["argument", "examHints", "discipline", "moduleCode", "coverage", "updatedAt"];
const omit = (row: object | null, keys: readonly string[]) => JSON.stringify(Object.entries(row ?? {}).filter(([k]) => !keys.includes(k)));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-import-2-test-"));
  const dbUrl = `file:${path.join(dir, "import.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  try {
    const { prisma } = await import("../src/lib/db");
    const { readerIO } = await import("../src/lib/quiz/team-knowledge-io");
    const { DB_KNOWLEDGE_READS } = await import("../src/lib/quiz/team-knowledge-reads");
    const { readerReducer } = await import("../src/lib/team/team-knowledge-reducers");
    const { createRun, readRun, resumeRun, settleRun } = await import("../src/lib/concepts/concept-team-runs");
    const { enqueueTasks, readTask } = await import("../src/lib/concepts/concept-team-queue");
    const { importStart } = await import("../src/lib/concepts/concept-team-dag");
    const { moduleCodeFor, uploadSkips, placeholderCard, k1Of } = await import("../src/lib/concepts/concept-knowledge-store");
    const { dropSkippedTranscripts } = await import("../src/lib/concepts/concept-transcript-store");
    const { commitFacts } = await import("../src/lib/concepts/concept-fact-store");
    type ReaderTaskInput = import("../src/lib/quiz/team-knowledge-io").ReaderTaskInput;
    type ReduceOutcome = import("../src/lib/concepts/concept-team-types").ReduceOutcome;

    /** One imported (or, `run: false`, plain ladder) two-topic upload of user `tag`. */
    async function seed(tag: string, o: { run?: boolean; stats?: object } = {}) {
      const U = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
      const UP = `up-${tag}`, RUN = `job-${tag}`, url = `gs://archiv/${tag}.pdf`;
      const src = (await prisma.conceptSource.create({ data: {
        userId: U, uploadId: UP, ordinal: 0, name: "Deskriptiv.pdf", mimeType: "application/pdf", format: "pdf", pageCount: PAGES.length, semester: 1, subjectMain: SUBJ,
        sha256: tag, archiveUrl: url, stats: JSON.stringify(o.stats ?? {}),
      } })).id;
      for (const [i, p] of PAGES.entries()) await prisma.conceptSourcePage.create({ data: { sourceId: src, userId: U, page: i + 1, title: p[0], text: p.join("\n"), words: p.join(" ").split(/\s+/).length } });
      const lecture = (title: string, age: number) => prisma.conceptLecture.create({ data: {
        userId: U, uploadId: UP, semester: 1, subjectMain: SUBJ, title, summary: `${title}: Kennwerte einer Verteilung.`, notation: "x̄, s²", status: "ready", createdAt: new Date(T0 - age),
        sourceMaterialContent: JSON.stringify({ fileUrl: url, files: [{ url, mimeType: "application/pdf", name: "Deskriptiv.pdf" }] }),
        ...(o.run === false ? {} : { buildState: "importing", buildRunId: RUN }),
      } });
      const L1 = await lecture("Lagemaße", 3_000), L2 = await lecture("Streuungsmaße", 2_000);
      const concept = (lectureId: string, handle: string, name: string, extra: object = {}) => prisma.concept.create({ data: {
        userId: U, lectureId, semester: 1, subjectMain: SUBJ, handle, name, rank: "B", kind: "Definition",
        card: JSON.stringify({ v: 1, definition: `${name} ist ein Kennwert.`, evidence: ["Folie 2"], plans: ["-", "-", "-", "-", "-"] }), ...extra,
      } });
      const dated = (level: number, due: string, next: string) => ({ rank: "A", tracked: true, trackedReason: "rank", level, ladderDueDate: new Date(due), nextReviewDate: new Date(next), lastGradedAt: new Date(T0 - 86_400_000), version: 4 });
      const k1 = await concept(L1.id, "K1", "Mittelwert", { ...dated(3, "2026-10-20T22:00:00Z", "2026-10-18T22:00:00Z"), lastGapNote: "Durch n teilen" });
      const k2 = await concept(L1.id, "K2", "Median"), k3 = await concept(L1.id, "K3", "Modus", { rank: "C" });
      const k4 = await concept(L2.id, "K4", "Varianz", dated(2, "2026-10-16T22:00:00Z", "2026-10-16T22:00:00Z")), k5 = await concept(L2.id, "K5", "Standardabweichung");
      const k6 = await concept(L2.id, "K6", "Streuungsmaß", { mergedIntoId: k4.id });
      if (o.run !== false) {
        await prisma.backgroundJob.create({ data: { id: RUN, userId: U, type: "concept_team_import", status: "processing", subjectMain: SUBJ, subjectSub: "Lagemaße" } });
        await createRun({ userId: U, kind: "import", jobId: RUN, periodKey: `import:${L1.id}`, label: "Lagemaße · Streuungsmaße", subjectMain: SUBJ, language: "german",
          input: { uploadId: UP, lectureId: L1.id, lectureIds: [L1.id, L2.id], semester: 1, moduleCode: "", lectureTitle: "Lagemaße · Streuungsmaße", kernCap: 2, t1Cap: 7, fullSlots: 0, t2Spaced: false, contentPages: 6 },
        }, [...importStart({ lectureId: L1.id, uploadId: UP, examInDays: 9 }), { key: "reader:0", role: "reader", groupKey: "read", priorityClass: 5, priority: -9, input: { uploadId: UP, sourceId: src, pages: [1, 8], part: 0, parts: 1, mode: "backfill", lectureId: L1.id } }], new Date(T0));
        await prisma.conceptTask.updateMany({ where: { runId: RUN, key: "intake" }, data: { status: "done" } });
      }
      return { U, UP, RUN, src, L1, L2, k1, k2, k3, k4, k5, k6 };
    }
    const task = async (runId: string, key: string) => {
      const t = await readTask((await prisma.conceptTask.findFirstOrThrow({ where: { runId, key } })).id);
      return { ...t!, input: t!.input as unknown as ReaderTaskInput };
    };
    const ctx = async (runId: string, taskId: string) => {
      const run = (await readRun(runId))!;
      return { userId: run.userId, language: "german" as const, now: new Date(T0), run, served: null, taskId, warn: () => {} };
    };
    /** A reader part's reply landed: the reducer's own reduce (the row `reducing`), or `done` with its parsed reply stored. */
    const land = async (runId: string, key: string, raw: string, status: "reducing" | "done") => {
      const t = await task(runId, key);
      const parsed = readerIO.parse(raw, t).value;
      await prisma.conceptTask.update({ where: { id: t.id }, data: { status, parsed: JSON.stringify(parsed), ...(status === "done" ? { reducedAt: new Date(T0) } : {}) } });
      return { t: { ...t, status, reducedAt: null }, parsed };
    };
    const reduce = async (runId: string, key: string, raw: string): Promise<ReduceOutcome> => {
      const { t, parsed } = await land(runId, key, raw, "reducing");
      return readerReducer.reduce(await ctx(runId, t.id), t, parsed);
    };
    const conceptsOf = (U: string, UP: string) => prisma.concept.findMany({ where: { userId: U, lecture: { uploadId: UP } }, orderBy: { handle: "asc" } });

    console.log("the join onto the existing upload");
    const a = await seed("ada");
    const L0 = await prisma.conceptLecture.create({ data: { userId: a.U, uploadId: "up-ada-0", semester: 1, subjectMain: SUBJ, title: "Einführung", status: "ready", createdAt: new Date(T0 - 9_000) } });
    await prisma.conceptSourcePage.updateMany({ where: { sourceId: a.src, page: 1 }, data: { text: `${PAGES[0].join("\n")}\n[aus Bild gelesen]\nVorlesung zwei` } });
    const range0 = await prisma.concept.create({ data: { userId: a.U, lectureId: L0.id, semester: 1, subjectMain: SUBJ, handle: "K1", name: "Spannweite", rank: "B", kind: "Definition", card: placeholderCard([]) } });
    const run = (await readRun(a.RUN))!;
    const existing = await DB_KNOWLEDGE_READS.lecture(a.U, run, { sourceId: a.src, lectureId: a.L1.id, backfill: true });
    check("EXISTING: both topic lectures' unmerged concepts in handle order — no merged one, no other upload's",
      existing.existing.map((e) => `${e.handle}:${e.name}`).join() === "K1:Mittelwert,K2:Median,K3:Modus,K4:Varianz,K5:Standardabweichung", existing.existing);
    check("…and nothing outside a backfill", (await DB_KNOWLEDGE_READS.lecture(a.U, run, { sourceId: a.src, lectureId: a.L1.id, backfill: false })).existing.length === 0);
    const before = new Map((await conceptsOf(a.U, a.UP)).map((c) => [c.id, c]));
    const lecturesBefore = await prisma.conceptLecture.findMany({ where: { userId: a.U }, orderBy: { createdAt: "asc" } });
    const range0Before = omit(range0, []);

    const first = await reduce(a.RUN, "reader:0", REPLY_0);
    const rest = first.followUps[0];
    const restIn = rest?.input as unknown as ReaderTaskInput | undefined;
    check("a part read short: ONE rest part p5–8, mode backfill, on the anchor, class 5; nothing written yet",
      first.followUps.length === 1 && rest.key === `reader:rest:${a.src}` && rest.role === "reader" && rest.priorityClass === 5 && restIn?.mode === "backfill"
        && restIn.lectureId === a.L1.id && restIn.uploadId === a.UP && JSON.stringify(restIn.pages) === "[5,8]"
        && (await conceptsOf(a.U, a.UP)).length === 6 && !JSON.parse((await prisma.conceptRun.findUniqueOrThrow({ where: { id: a.RUN } })).summary).readerJoin, first.followUps);
    await enqueueTasks(run, first.followUps, new Date(T0));
    await land(a.RUN, "reader:0", REPLY_0, "done");
    const restTask = await task(a.RUN, rest.key);
    const composed = (await readerIO.compose({ userId: a.U, language: "german", now: new Date(T0), run, formatReminder: false, onlyKeys: null, coalesced: null,
      pdf: async () => Buffer.from("%PDF-1.4 fake"), pageTexts: async () => new Map() }, restTask)).request.contents[0].parts;
    const block = composed.flatMap((p) => ("text" in p && p.text.startsWith("<<<EXISTING>>>") ? [p.text] : []))[0] ?? "";
    check("the composed rest part carries EXISTING (both lectures)",
      block.includes("K1 | Mittelwert | Definition") && block.includes("K5 | Standardabweichung | Definition") && !block.includes("K6") && !block.includes("Streuungsmaß |"), block);

    const second = await reduce(a.RUN, rest.key, REPLY_REST);
    const rest2 = second.followUps[0];
    const rest2In = rest2?.input as unknown as ReaderTaskInput | undefined;
    check("the rest part read short too: ONE more rest part p6–8 from its LAST_PAGE_READ, keyed by that page, mode backfill, class 5; nothing written yet",
      second.followUps.length === 1 && rest2.key === `reader:rest:${a.src}:6` && rest2.role === "reader" && rest2.priorityClass === 5 && rest2In?.mode === "backfill"
        && rest2In.lectureId === a.L1.id && JSON.stringify(rest2In.pages) === "[6,8]" && (await conceptsOf(a.U, a.UP)).length === 6
        && !JSON.parse((await prisma.conceptRun.findUniqueOrThrow({ where: { id: a.RUN } })).summary).readerJoin, second.followUps);
    await enqueueTasks(run, second.followUps, new Date(T0));
    await land(a.RUN, rest.key, REPLY_REST, "done");
    const rest2Task = await task(a.RUN, rest2.key);
    const joined = await reduce(a.RUN, rest2.key, REPLY_REST2);
    const after = await conceptsOf(a.U, a.UP);
    const by = new Map(after.map((c) => [c.name, c]));
    const code = await moduleCodeFor(a.U, 1, SUBJ);
    check("the second rest part read no page past its first: no third one, the join runs (SK-05)", joined.status === "done" && !joined.followUps.some((t) => t.role === "reader"), joined.followUps.map((t) => t.key));
    const same = (id: string) => omit(before.get(id) ?? null, TEAM_COLUMNS) === omit(after.find((x) => x.id === id) ?? null, TEAM_COLUMNS);
    check("every non-team column of the upload's concepts byte-identical: rank, Stufe, both dates, card, version", [a.k1, a.k2, a.k3, a.k4, a.k5, a.k6].every((c) => same(c.id)));
    const mapped = (c: { id: string }, lectureId: string) => {
      const x = after.find((y) => y.id === c.id);
      return !!x && x.lectureId === lectureId && x.lane === "ladder" && x.buildState === "pending" && x.runId === a.RUN && x.moduleCode === code && same(c.id);
    };
    check("units naming K1/K2 (lecture 1), K4 (lecture 2) map onto them: team columns only",
      mapped(a.k1, a.L1.id) && mapped(a.k2, a.L1.id) && mapped(a.k4, a.L2.id) && by.get("Mittelwert")?.tier === "T1" && by.get("Mittelwert")?.pageFrom === 2
        && by.get("Varianz")?.cardKind === "Procedure" && by.get("Median")?.cardKind === "Definition", after.map((c) => `${c.handle}:${c.buildState}:${c.cardKind}:${c.tier}`));
    check("a unit without EXISTING maps by its name (warned): Standardabweichung → K5",
      mapped(a.k5, a.L2.id) && joined.warnings.some((w) => w.includes("Standardabweichung") && w.includes("K5") && w.includes("by its name")), joined.warnings);
    const whole = (id: string) => omit(before.get(id) ?? null, []) === omit(after.find((c) => c.id === id) ?? null, []);
    check("an unnamed concept (Modus) and the merged one: every column as it was", whole(a.k3.id) && whole(a.k6.id));
    const born = (name: string, lectureId: string, handle: string, rank: string) => {
      const x = by.get(name);
      return !!x && x.lectureId === lectureId && x.handle === handle && x.rank === rank && x.lane === "team" && !x.tracked && !x.kern && !x.depthFull && x.cycleSize === 1
        && x.buildState === "pending" && x.runId === a.RUN && x.cardKind === "Definition" && x.moduleCode === code && x.semester === 1 && x.ladderDueDate === null;
    };
    check("new units: their topic's lecture, lane team, untracked, B (T1) or C, no Kern, K7–K10 above every handle of the upload (merged K6 too)",
      born("Quartile", a.L1.id, "K7", "C") && born("z-Standardisierung", a.L1.id, "K8", "C") && born("Variationskoeffizient", a.L2.id, "K9", "B") && born("Spannweite", a.L2.id, "K10", "C")
        && new Set(after.map((c) => c.handle)).size === after.length, after.map((c) => `${c.handle}:${c.name}:${c.lectureId === a.L1.id ? 1 : 2}:${c.rank}`));
    check("a new unit's card names its partners by STORED handle (Median = K2; the join's K3 is Modus)",
      JSON.stringify(JSON.parse(by.get("Quartile")?.card ?? "{}").partners) === JSON.stringify(["K2"]), by.get("Quartile")?.card);
    check("an unknown handle (K99) and a repeated one (K4) make new concepts, each warned",
      joined.warnings.some((w) => w.includes("z-Standardisierung") && w.includes("K99")) && joined.warnings.some((w) => w.includes("Variationskoeffizient") && w.includes("taken by „Varianz“")), joined.warnings);

    const edges = await prisma.conceptEdge.findMany({ where: { userId: a.U } });
    const edge = (type: string, x?: string, y?: string) => edges.find((e) => e.type === type && ((e.fromId === x && e.toId === y) || (e.fromId === y && e.toId === x)));
    check("the Reader's edges; the likely repeat outside the upload proposed, none inside it",
      edge("DEPENDS_ON", a.k2.id, a.k1.id)?.origin === "reader" && edge("DEPENDS_ON", by.get("Quartile")?.id, a.k2.id)?.status === "active"
        && edge("CONFUSED_WITH", a.k5.id, a.k4.id)?.status === "active" && edge("SAME_AS", by.get("Spannweite")?.id, range0.id)?.status === "proposed"
        && edges.filter((e) => e.type === "SAME_AS").length === 1 && edges.length === 5, edges.map((e) => `${e.type}:${e.origin}:${e.status}`));
    const [l1, l2] = [a.L1.id, a.L2.id].map((id) => lecturesBefore.find((l) => l.id === id));
    const [n1, n2] = await Promise.all([a.L1.id, a.L2.id].map((id) => prisma.conceptLecture.findUniqueOrThrow({ where: { id } })));
    const [r1, r2] = [k1Of(n1.coverage), k1Of(n2.coverage)];
    check("K1 records: stored handles, topic, skips (p1, p8: p1's transcript dropped), unread pages (p7–8)",
      Object.keys(r1.units).sort().join() === "K1,K2,K7,K8" && Object.keys(r2.units).sort().join() === "K10,K4,K5,K9" && r1.topicRef === "T1" && r2.topicRef === "T2"
        && r1.units.K7?.sourceId === a.src && r1.skips.map((s) => s.page).join() === "1,8" && JSON.stringify(r2.uncovered) === JSON.stringify([{ sourceId: a.src, from: 7, to: 8 }])
        && (await prisma.conceptSourcePage.findFirstOrThrow({ where: { sourceId: a.src, page: 1 } })).text === PAGES[0].join("\n"), [r1, r2]);
    check("each lecture: its topic's argument, the discipline, the module code — every other column kept, `importing` too",
      n1.argument.includes("Lagemaße beschreiben") && !n1.argument.includes("Streuungsmaße beschreiben") && n2.argument.includes("Streuungsmaße beschreiben")
        && n1.discipline === "statistics" && n2.moduleCode === code && omit(l1 ?? null, LECTURE_WRITES) === omit(n1, LECTURE_WRITES) && omit(l2 ?? null, LECTURE_WRITES) === omit(n2, LECTURE_WRITES)
        && n1.buildState === "importing" && n2.buildRunId === a.RUN);
    const pending = after.filter((c) => c.buildState === "pending").map((c) => c.id).sort();
    const planned = joined.followUps.flatMap((t) => (t.input as { unitIds: string[] }).unitIds).sort();
    check("builders for exactly the 8 pending units (never Modus), all in class 5",
      planned.length === 8 && JSON.stringify(planned) === JSON.stringify(pending) && joined.followUps.every((t) => t.role === "builder" && t.priorityClass === 5), joined.followUps.map((t) => `${t.key}:${t.priorityClass}`));
    check("commits: 2 lectures, 4 mapped, 4 created", joined.commits?.lectures === 2 && joined.commits.mapped === 4 && joined.commits.created === 4, joined.commits);
    check("uploadSkips returns the import's skips (no lane filter)", (await uploadSkips(a.U, a.UP)).map((s) => s.page).sort().join() === "1,8");
    check("another upload's lecture and concept untouched", range0Before + omit(L0, []) === omit(await prisma.concept.findUnique({ where: { id: range0.id } }), [])
      + omit(await prisma.conceptLecture.findUnique({ where: { id: L0.id } }), []));

    console.log("re-runs, the gap build's new unit");
    const state = async () => JSON.stringify([(await conceptsOf(a.U, a.UP)).map((c) => omit(c, ["updatedAt"])), await prisma.conceptEdge.count(),
      (await prisma.conceptLecture.findMany({ where: { uploadId: a.UP }, orderBy: { createdAt: "asc" } })).map((l) => omit(l, ["updatedAt"]))]);
    const snapshot = await state();
    const again = await readerReducer.reduce(await ctx(a.RUN, rest2Task.id), { ...rest2Task, status: "reducing" }, readerIO.parse(REPLY_REST2, rest2Task).value);
    check("a re-run of the join writes nothing new (rows, edges, lectures; 0 created)", (await state()) === snapshot && again.commits?.created === 0 && again.commits.mapped === 4, again.commits);
    const red = { facts: [], sets: [], contrasts: [], procedures: [], empty: [], references: [], displaced: [], retryUnitKeys: [], repairUnits: [], rejected: [], warnings: [],
      newUnits: [{ key: "N1", name: "Interquartilsabstand", kind: "Definition" as const, tier: "T2" as const, rank: "C" as const, lectureId: a.L2.id, sourceId: a.src, pageFrom: 4, pageTo: 4 }] };
    const gap = await commitFacts(a.U, { runId: a.RUN, taskId: "gap-0" }, red);
    const iqr = await prisma.concept.findUnique({ where: { id: gap.newUnitIds.get("N1") ?? "" } });
    check("commitFacts: a gap build's NEW_UNIT in an imported lecture (by buildRunId), lane team, handle K11",
      gap.created.units === 1 && iqr?.lectureId === a.L2.id && iqr.lane === "team" && iqr.handle === "K11" && iqr.runId === a.RUN && !iqr.tracked, { gap: gap.warnings, iqr });

    console.log("failure paths: the ladder upload stays");
    const b = await seed("bea");
    const bBefore = JSON.stringify(await conceptsOf(b.U, b.UP));
    const r0 = await task(b.RUN, "reader:0");
    await prisma.conceptTask.update({ where: { id: r0.id }, data: { status: "failed", error: "Fehlgeschlagen nach allen Versuchen" } });
    const failedOut = await readerReducer.onFailed!(await ctx(b.RUN, r0.id), { ...r0, status: "failed" });
    const settled = await settleRun(b.RUN, new Date(T0));
    const bRun = await prisma.conceptRun.findUniqueOrThrow({ where: { id: b.RUN } });
    const kept = async (s: typeof b) => (await prisma.conceptSource.count({ where: { userId: s.U, uploadId: s.UP } })) === 1
      && (await prisma.conceptLecture.findMany({ where: { id: { in: [s.L1.id, s.L2.id] } } })).every((l) => l.buildState === "importing");
    check("all parts failed: degraded, no claim; the run fails as it settles (fail_run), job `error`; lectures importing, file kept",
      failedOut.status === "degraded" && failedOut.followUps.length === 0 && !JSON.parse(bRun.summary).readerJoin && settled === "failed" && bRun.status === "failed"
        && (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: b.RUN } })).status === "error" && (await kept(b)) && JSON.stringify(await conceptsOf(b.U, b.UP)) === bBefore, { failedOut, bRun });
    const resumed = await resumeRun(b.RUN, new Date(T0));
    const retry = await reduce(b.RUN, "reader:0", reply(8, "S. 1: Titelfolie", ["Lagemaße"], [unit("U1", "T1", "Mittelwert", "T1", 2, S.mean, "K1")]));
    const bMean = await prisma.concept.findUniqueOrThrow({ where: { id: b.k1.id } });
    check("„Fortsetzen“ + a re-read: the join runs (SK-06) — Mittelwert pending, the claim taken, a builder in class 5",
      (resumed?.revived ?? 0) >= 2 && bMean.buildState === "pending" && bMean.runId === b.RUN && JSON.parse((await prisma.conceptRun.findUniqueOrThrow({ where: { id: b.RUN } })).summary).readerJoin === r0.id
        && retry.followUps.length === 1 && retry.followUps[0].priorityClass === 5, retry);

    const c = await seed("cleo");
    const cBefore = JSON.stringify(await conceptsOf(c.U, c.UP));
    const none = await reduce(c.RUN, "reader:0", reply(8, "S. 1: Titelfolie", ["Lagemaße"], []));
    const cRun = await prisma.conceptRun.findUniqueOrThrow({ where: { id: c.RUN } });
    const c1 = await prisma.conceptTask.findFirstOrThrow({ where: { runId: c.RUN, key: "c1" } });
    check("no units: the run fails `no_units`, c1 cancelled; nothing written, lectures importing, file kept",
      none.status === "degraded" && cRun.status === "failed" && cRun.error === "no_units" && c1.status === "cancelled" && (await kept(c)) && JSON.stringify(await conceptsOf(c.U, c.UP)) === cBefore, { none, cRun });
    await prisma.conceptTask.updateMany({ where: { runId: c.RUN, key: "reader:0" }, data: { status: "done" } });
    check("…closed `failed`, job `error`, once the reader's task ended", (await settleRun(c.RUN, new Date(T0))) === "failed"
      && (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: c.RUN } })).error === "no_units");

    console.log("skips on a ladder upload");
    const d = await seed("dora", { run: false, stats: { pictureBodyPages: [8] } });
    const words = "Bortz Schuster Statistik Human Sozialwissenschaftler Springer Berlin Heidelberg siebte Auflage Lehrbuch Kapitel Varianzanalyse Regression";
    await prisma.conceptSourcePage.updateMany({ where: { sourceId: d.src, page: 8 }, data: { text: `Literatur\n[aus Bild gelesen]\n${words}` } });
    for (const l of [d.L1, d.L2]) await prisma.conceptLecture.update({ where: { id: l.id }, data: { coverage: JSON.stringify({ k1: { topicRef: "T1", skips: [{ sourceId: d.src, page: 8, reason: "Literatur" }], uncovered: [], figures: [], units: {} } }) } });
    const skipsBefore = (await uploadSkips(d.U, d.UP)).length;
    const settledSkips = await dropSkippedTranscripts(d.U, d.UP, [{ sourceId: d.src, page: 8 }]);
    const lifted = await prisma.conceptLecture.findMany({ where: { id: { in: [d.L1.id, d.L2.id] } } });
    check("liftSkips on a ladder upload: a kept picture-body transcript lifts the skip from every lecture's K1 record",
      skipsBefore === 1 && settledSkips.kept.length === 1 && lifted.every((l) => k1Of(l.coverage).skips.length === 0) && (await uploadSkips(d.U, d.UP)).length === 0, settledSkips);
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
