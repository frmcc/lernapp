// @suite conceptnlm
// Konzept × NotebookLM: the video brief (DE/EN, dropped lines, style line), the lecture files, the migration, settleRun's arming
/*
 * npm run test:conceptnlm — pure first, then a throwaway SQLite (tests/module-db-harness.ts), no dotenv, no Turso, no
 * wrapper, no model call; statistics only. This file: `src/lib/quiz/concept-nlm-brief.ts` — videoBriefFor (the owner's
 * wording: only this concept, as memorably as possible; the language's half; a line whose value is empty dropped, an
 * inline module cut; values filled once, never re-read; the style line aligned for every style), pageSpan, cardGist,
 * briefInputOf, lectureFilesFor (ordinal order, lecture kind with an archive only, the concept's own file by its K1
 * handle, real extensions, the legacy JSON fallback); the migration SQL builds what `prisma db push` builds
 * (`shapeOf` below); `src/lib/concepts/concept-team-runs.ts › settleRun` arms an upload's T1 videos
 * exactly once, before its push (a push that throws still leaves them), and never for a sheet, import, failed,
 * cancelled or stream-closed run.
 */
import fs from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { check, failures, withDb } from "./module-db-harness";
import { quizPromptsFor } from "../src/lib/prompts/quiz-prompts";
import { styleLabel, VIDEO_STYLE_POOL } from "../src/lib/notebooklm/nlm-artifact-options";

const MIGRATION = "prisma/migrations/20261028180000_concept_notebooks/migration.sql";
const MIGRATION_MANUAL = "prisma/migrations/20261125160000_concept_notebook_manual/migration.sql";
const MIGRATION_VIDEO_FILE = "prisma/migrations/20261128190000_concept_notebook_video_file/migration.sql";
const MIGRATION_FETCH_ASKED = "prisma/migrations/20261128230000_concept_notebook_fetch_asked/migration.sql";
const MIGRATION_INSTRUCTIONS = "prisma/migrations/20261129150000_concept_notebook_instructions/migration.sql";
const SUBJ = "Statistik I";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const js = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? Number(x) : x));

type Brief = typeof import("../src/lib/quiz/concept-nlm-brief");

/** Pure, but its module reads `@/lib/db` at load: imported once the throwaway client is on globalThis. */
function brief({ briefInputOf, cardGist, pageSpan, videoBriefFor }: Brief) {
  console.log("§1 the video brief");
  const full = { concept: "Median", lecture: "Lagemaße", module: "M24", pages: "4–6", gist: "Teilt eine geordnete Stichprobe in zwei gleich große Hälften." };
  const de = videoBriefFor(full, "german", "WATERCOLOR");
  const lines = de.split("\n");
  const template = quizPromptsFor("german").nlm_concept_video.split("\n");
  check("DE: the owner's wording — only this concept, as memorably as possible — with the concept, lecture and module filled",
    lines[0] === "Erkläre in diesem Video ausschließlich das Konzept „Median“ aus der Vorlesung „Lagemaße“ (M24) — so einprägsam wie nur möglich."
    && de.includes("\n- Nur dieses eine Konzept: ") && de.includes("\n- Mach es unvergesslich: "), lines[0]);
  check("DE: pages and gist on their lines; every line without a placeholder passes unchanged (but the style line); German spoken; no placeholder left",
    lines.length === template.length && lines.includes("- Fundstelle im Material: Seite 4–6") && lines.includes(`- Worum es geht: ${full.gist}`)
    && template.filter((l) => !l.includes("{{") && !l.startsWith("- Visueller Stil:")).every((l) => lines.includes(l)) && lines.includes("- Sprich Deutsch!") && !de.includes("{{"), lines);
  check("DE: the style line names the style asked for (Whiteboard → Aquarell)", lines[lines.length - 1] === "- Visueller Stil: Aquarell" && !de.includes("Whiteboard"), lines.at(-1));

  const en = videoBriefFor({ concept: "Mean", lecture: "Measures of location", module: "", pages: null, gist: null }, "english", "CLASSIC");
  const enLines = en.split("\n");
  check("EN: the English half; no pages, no gist → both lines dropped; no module → its „(…)“ cut cleanly",
    enLines[0] === "In this video, explain only the concept “Mean” from the lecture “Measures of location” — as memorably as possible."
    && enLines.length === quizPromptsFor("english").nlm_concept_video.split("\n").length - 2 && !en.includes("Where it is in the material") && !en.includes("What it is about")
    && en.includes("\n- Only this one concept: ") && en.includes("\n- Speak English!") && enLines.at(-1) === "- Visual style: classic" && !en.includes("{{"), enLines);
  check("the language picks the half: english → EN; german, undefined or anything else → DE",
    [undefined, "german", "french"].every((l) => videoBriefFor(full, l, "WHITEBOARD") === videoBriefFor(full, "german", "WHITEBOARD"))
    && videoBriefFor(full, "english", "WHITEBOARD").startsWith("In this video"));
  const odd = videoBriefFor({ ...full, concept: "  Median \n (Zentralwert) ", gist: "   ", lecture: "x {{GIST}} $& y" }, "german", "HERITAGE");
  check("values on one line, filled once: a value naming a placeholder or a replacement pattern stays literal; a blank gist drops its line",
    odd.startsWith("Erkläre in diesem Video ausschließlich das Konzept „Median (Zentralwert)“ aus der Vorlesung „x {{GIST}} $& y“ (M24)")
    && !odd.includes("Worum es geht") && odd.includes("- Fundstelle im Material: Seite 4–6"), odd.split("\n")[0]);
  const styles = VIDEO_STYLE_POOL.flatMap((s) => (["german", "english"] as const).map((l) => {
    const out = videoBriefFor(full, l, s).split("\n").filter((x) => /^- (Visueller Stil|Visual style): /.test(x));
    return out.length === 1 && out[0].endsWith(`: ${styleLabel(s, l)}`);
  }));
  check("every style of the pool, both languages: exactly one style line, naming that style", styles.every(Boolean), styles);

  check("pageSpan: 12–15 (either order), a single page, unknown or 0 → null",
    js([pageSpan(12, 15), pageSpan(15, 12), pageSpan(7, 7), pageSpan(3, null), pageSpan(null, 4), pageSpan(0, 2)]) === js(["12–15", "12–15", "7", "3", null, null]));
  const long = "Der Median ist der Wert, der eine geordnete Stichprobe in zwei gleich große Hälften teilt; er ist robust gegen Ausreißer. ".repeat(4);
  const cut = cardGist(js({ v: 1, definition: long })) ?? "";
  check("cardGist: the card's definition on one line, cut at a word to ≤ 280 with „…“; none, blank or bad JSON → null",
    cut.length <= 280 && cut.endsWith("…") && long.startsWith(cut.slice(0, -1)) && !/[\s;,]…$/.test(cut)
    && cardGist(js({ v: 1, definition: " Mittelwert\n der  Stichprobe " })) === "Mittelwert der Stichprobe"
    && [js({ v: 1 }), js({ v: 1, definition: "  " }), "{kaputt", "", null].every((c) => cardGist(c) === null), cut);
  const input = briefInputOf({ name: "Varianz", pageFrom: 9, pageTo: 11, card: js({ v: 1, definition: "Mittlere quadratische Abweichung." }) }, { title: "Streuung", moduleCode: "", subjectMain: SUBJ });
  check("briefInputOf: name, lecture title, the module's code else its subject, pages, gist",
    js(input) === js({ concept: "Varianz", lecture: "Streuung", module: SUBJ, pages: "9–11", gist: "Mittlere quadratische Abweichung." })
    && briefInputOf({ name: "Varianz", pageFrom: null, pageTo: null, card: "{}" }, { title: "Streuung", moduleCode: "M24", subjectMain: SUBJ }).module === "M24", input);
}

async function files(db: PrismaClient, { lectureFilesFor }: Brief) {
  console.log("§2 the lecture's files");
  const A = (await db.user.create({ data: { email: "nlm3-a@example.test" } })).id;
  const B = (await db.user.create({ data: { email: "nlm3-b@example.test" } })).id;
  const src = async (userId: string, uploadId: string, ordinal: number, name: string, o: { format?: string; kind?: string; url?: string | null } = {}) => (await db.conceptSource.create({
    data: { userId, uploadId, ordinal, name, kind: o.kind ?? "lecture", format: o.format ?? "pdf", mimeType: o.format === "docx" ? DOCX : "application/pdf", pageCount: 10,
      semester: 1, subjectMain: SUBJ, sha256: `sha-${uploadId}-${ordinal}`, archiveUrl: o.url === undefined ? `gs://bucket/${uploadId}/${ordinal}` : o.url },
  })).id;
  const sheet = await src(A, "up-f", 2, "Übungsblatt 3", { kind: "sheet" });
  const docx = await src(A, "up-f", 1, "Datensatz Körpergröße", { format: "docx" });
  await src(A, "up-f", 0, "Folien Lagemaße");
  await src(A, "up-f", 3, "Skript.pdf");
  await src(A, "up-f", 4, "Ohne Archiv", { url: null });
  await src(A, "up-other", 0, "Andere Vorlesung");
  await src(B, "up-f", 5, "Fremd");
  const cov = js({ k1: { units: { K2: { sourceId: docx }, K3: { sourceId: sheet }, K4: { sourceId: "unknown" } } } });
  const lec = { userId: A, uploadId: "up-f", coverage: cov, sourceMaterialContent: null };
  const all = await lectureFilesFor(lec);
  check("the upload's lecture sources with an archive, by ordinal (a sheet, a missing archive, another upload or account out); names keep a real extension",
    js(all) === js([{ url: "gs://bucket/up-f/0", name: "Folien Lagemaße.pdf", mimeType: "application/pdf" }, { url: "gs://bucket/up-f/1", name: "Datensatz Körpergröße.docx", mimeType: DOCX },
      { url: "gs://bucket/up-f/3", name: "Skript.pdf", mimeType: "application/pdf" }]), all);
  const picks = await Promise.all(["K2", "K3", "K4", "K9", undefined].map((h) => lectureFilesFor(lec, h)));
  check("a handle whose K1 sourceId is one of them: only that file; one naming a sheet, an unknown source or no unit: all of them",
    js(picks[0].map((f) => f.name)) === js(["Datensatz Körpergröße.docx"]) && picks.slice(1).every((p) => js(p) === js(all)), picks.map((p) => p.length));
  const legacy = (content: string | null) => lectureFilesFor({ userId: A, uploadId: "up-legacy", coverage: "{}", sourceMaterialContent: content });
  const fromJson = await legacy(js({ fileUrl: "https://storage.example.test/a.pdf", files: [{ url: "https://storage.example.test/vl1", name: "Lagemaße", mimeType: "application/pdf" },
    { url: "https://storage.example.test/b/Statistik%20VL2", name: "", mimeType: DOCX }, { name: "ohne URL", mimeType: "application/pdf" }] }));
  check("no ConceptSource rows: the archived JSON's files (a file without a URL dropped; a name from the URL, decoded; .pdf / .docx by type)",
    js(fromJson) === js([{ url: "https://storage.example.test/vl1", name: "Lagemaße.pdf", mimeType: "application/pdf" },
      { url: "https://storage.example.test/b/Statistik%20VL2", name: "Statistik VL2.docx", mimeType: DOCX }]), fromJson);
  const onlyUrl = await legacy(js({ fileUrl: "https://storage.example.test/up/Statistik%20VL1.pdf", files: [] }));
  check("…only a fileUrl: that file; bad JSON or none: no file", js(onlyUrl) === js([{ url: "https://storage.example.test/up/Statistik%20VL1.pdf", name: "Statistik VL1.pdf", mimeType: "" }])
    && (await legacy("{kaputt")).length === 0 && (await legacy(null)).length === 0 && (await legacy(js({ files: [] }))).length === 0, onlyUrl);
}

/** A table's columns, indexes (by name, with their columns) and foreign keys as SQLite reports them. */
async function shapeOf(db: PrismaClient, table: string): Promise<string> {
  const q = (sql: string) => db.$queryRawUnsafe<Record<string, unknown>[]>(sql);
  const cols = await q(`PRAGMA table_info("${table}")`);
  const indexes = (await q(`PRAGMA index_list("${table}")`)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const idx: unknown[] = [];
  for (const i of indexes) idx.push({ name: i.name, unique: i.unique, origin: i.origin, partial: i.partial, on: (await q(`PRAGMA index_info("${String(i.name)}")`)).map((c) => [c.seqno, c.name]) });
  return js({ cols, idx, fks: await q(`PRAGMA foreign_key_list("${table}")`) });
}

async function migration(db: PrismaClient, dir: string) {
  console.log("§3 the migration builds what db push builds");
  const { PrismaClient: Client } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  const mig = new Client({ adapter: new PrismaBetterSqlite3({ url: `file:${path.join(dir, "migration.db")}` }) });
  try {
    await mig.$executeRawUnsafe(`CREATE TABLE "User" ("id" TEXT NOT NULL PRIMARY KEY)`);
    await mig.$executeRawUnsafe(`CREATE TABLE "ConceptLecture" ("id" TEXT NOT NULL PRIMARY KEY)`);
    const statementsOf = (file: string) => fs.readFileSync(file, "utf8").split("\n").filter((l) => !l.startsWith("--")).join("\n")
      .split(/;\s*\n/).map((s) => s.trim().replace(/;$/, "")).filter(Boolean);
    const statements = statementsOf(MIGRATION);
    for (const s of statements) await mig.$executeRawUnsafe(s);
    // 2026-11-25: `manual` (his press), appended by its own migration
    const manual = statementsOf(MIGRATION_MANUAL);
    for (const s of manual) await mig.$executeRawUnsafe(s);
    // 2026-11-28: the stored video (videoFile, videoBytes, fetchTries, fetchAfter), appended by its own migration
    const videoFile = statementsOf(MIGRATION_VIDEO_FILE);
    for (const s of videoFile) await mig.$executeRawUnsafe(s);
    // 2026-11-28 evening: `fetchAsked` (his press) and the reset of the size-limit failures, its own migration
    const fetchAsked = statementsOf(MIGRATION_FETCH_ASKED);
    for (const s of fetchAsked) await mig.$executeRawUnsafe(s);
    // 2026-11-29: `instructions` (a lecture brief's direction, docs/concepts-brief.md), its own migration
    const instructions = statementsOf(MIGRATION_INSTRUCTIONS);
    for (const s of instructions) await mig.$executeRawUnsafe(s);
    const pushed = await shapeOf(db, "ConceptNotebook"), migrated = await shapeOf(mig, "ConceptNotebook");
    check("one table and three indexes (the unique lecture × kind × concept, the unique notebook id, the user × kind × status); then one added column, then the stored video's four, then a brief's direction",
      statements.length === 4 && manual.length === 1 && videoFile.length === 4 && fetchAsked.length === 2 && instructions.length === 1,
      [statements.length, manual.length, videoFile.length, fetchAsked.length, instructions.length]);
    check("ConceptNotebook: columns, defaults, indexes and both cascading foreign keys equal db push", pushed === migrated
      && (pushed.match(/CASCADE/g) ?? []).length >= 2 && pushed.includes("ConceptNotebook_lectureId_kind_conceptId_key") && pushed.includes("ConceptNotebook_notebookId_key"), { pushed, migrated });
  } finally {
    await mig.$disconnect();
  }
}

async function settle(db: PrismaClient) {
  console.log("§4 settleRun arms an upload's Kern videos, once");
  for (const k of ["VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "NOTEBOOKLM_API_URL"]) delete process.env[k];
  const { createRun, settleRun } = await import("../src/lib/concepts/concept-team-runs");
  const NOW = new Date("2026-11-10T09:00:00Z");
  let n = 0;
  const account = async (gate = true) => {
    const userId = (await db.user.create({ data: { email: `nlm3-run-${++n}@example.test` } })).id;
    // his own wrapper URL: arming needs a NotebookLM service (`notebookGate`); nothing is sent from this file
    await db.appConfig.create({ data: { userId, language: "german", notebookLmOverride: gate, conceptsOverride: true, conceptEngine: "team", notebookLmUrl: "https://nlm.example.test" } });
    return userId;
  };
  const closeRun = async (c: { kind?: "upload" | "sheet" | "import"; gate?: false; job?: string; degraded?: true; failed?: true; stopped?: true; pushThrows?: true }) => {
    const userId = await account(c.gate ?? true), kind = c.kind ?? "upload";
    const job = await db.backgroundJob.create({ data: { userId, type: `concept_team_${kind}`, status: c.job ?? "processing", subjectMain: SUBJ } });
    const L = await db.conceptLecture.create({ data: { userId, uploadId: job.id, subjectMain: SUBJ, title: "Lagemaße" } });
    // two Kern concepts (one of them T2), and a T1 concept of no Kern: only the Kern get a video (owner 2026-11-25)
    for (const [handle, name, tier, kern] of [["K1", "Median", "T1", true], ["K2", "Modus", "T2", true], ["K3", "Spannweite", "T1", false]] as const) {
      await db.concept.create({ data: { userId, lectureId: L.id, semester: 1, subjectMain: SUBJ, handle, name, rank: "A", card: "{}", tier, kern } });
    }
    const tasks = c.degraded ? [{ key: "x", role: "author_procedure" as const, priorityClass: 1, input: {} }] : c.failed ? [{ key: "r", role: "reader" as const, priorityClass: 1, input: {} }] : [];
    await createRun({ userId, kind, jobId: job.id, label: `${SUBJ} · VL 1`, subjectMain: SUBJ, language: "german", input: { uploadId: job.id } }, tasks, NOW);
    if (c.degraded) await db.conceptTask.updateMany({ where: { runId: job.id }, data: { status: "cancelled" } });
    if (c.failed) await db.conceptTask.updateMany({ where: { runId: job.id }, data: { status: "failed", error: "Leser ohne Antwort" } });
    if (c.stopped) await db.conceptRun.update({ where: { id: job.id }, data: { status: "cancelled" } });
    // the push's first read (`concept-team-view.ts › runCounts`) throws: settleRun rejects after closing the run
    const groupBy = db.conceptFact.groupBy;
    if (c.pushThrows) (db.conceptFact as unknown as { groupBy: unknown }).groupBy = async () => { throw new Error("push read broke (suite)"); };
    const final = await settleRun(job.id, NOW).catch((e: Error) => `threw: ${e.message}`).finally(() => { (db.conceptFact as unknown as { groupBy: unknown }).groupBy = groupBy; });
    const first = await db.conceptNotebook.count({ where: { userId } });
    const again = await settleRun(job.id, new Date(NOW.getTime() + 60_000));
    return { final, again, first, rows: await db.conceptNotebook.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }) };
  };
  const done = await closeRun({});
  check("an upload run closed done: one pending automatic video per Kern concept (the T1 of no Kern not), in handle order; a second settle adds nothing",
    done.final === "done" && done.again === "done" && done.first === 2 && done.rows.length === 2 && js(done.rows.map((r) => [r.kind, r.status, r.title]))
      === js([["video", "pending", "Median — Lagemaße"], ["video", "pending", "Modus — Lagemaße"]]) && done.rows.every((r) => !r.manual), done);
  const degraded = await closeRun({ degraded: true });
  check("…closed degraded: armed the same way", degraded.final === "degraded" && degraded.rows.length === 2, degraded.final);
  const pushBroke = await closeRun({ pushThrows: true });
  check("armed BEFORE the push: a push that throws (settleRun rejects) still leaves both video rows; the run stays closed done",
    pushBroke.final === "threw: push read broke (suite)" && pushBroke.first === 2 && pushBroke.rows.length === 2 && pushBroke.again === "done"
    && pushBroke.rows.every((r) => r.kind === "video" && r.status === "pending"), { final: pushBroke.final, again: pushBroke.again, rows: pushBroke.rows.length });
  const none = { sheet: await closeRun({ kind: "sheet" }), import: await closeRun({ kind: "import" }), failed: await closeRun({ failed: true }),
    cancelled: await closeRun({ stopped: true }), streamClosed: await closeRun({ job: "cancelled" }), noGate: await closeRun({ gate: false }) };
  check("never for a sheet or import run, a run that settles failed or cancelled, a job the stream already closed, an account without the gate",
    Object.values(none).every((r) => r.rows.length === 0) && none.sheet.final === "done" && none.import.final === "done" && none.failed.final === "failed"
    && none.cancelled.final === "cancelled" && none.streamClosed.final === "done" && none.noGate.final === "done", Object.entries(none).map(([k, r]) => [k, r.final, r.rows.length]));
}

async function main() {
  await withDb("conceptnlm-3", async (db, dir) => {
    const mod = await import("../src/lib/quiz/concept-nlm-brief");
    brief(mod);
    await files(db, mod);
    await migration(db, dir);
    await settle(db);
  });
  if (failures()) {
    console.error(`\n${failures()} conceptnlm brief/files/migration/settle check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm brief/files/migration/settle checks passed.");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
