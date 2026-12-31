// @suite conceptmerkbild
// Konzept-Lernen × Merkbilder: parser/security guards, prompt composition, migration parity, store arming/dedupe,
// Abo-only background sweep (yields to class-0 grading, quota/auth deferral, retry/error, blob cleanup on lecture delete),
// Runde verdict reveal & sealed-mock isolation, and tick-gate integration.
/*
 * npm run test:conceptmerkbild — offline, throwaway SQLite (tests/module-db-harness.ts › withDb) + LOCAL_BLOB_DIR,
 * no dotenv, no Turso, no network, zero model calls. Statistics content only (root rule 12).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdvancedSettings, type AdvancedSettingsProps } from "../src/components/settings/AdvancedSettings";
import { SOURCE_MODEL } from "../src/lib/llm/ai-source";
import { check, failures, withDb } from "./module-db-harness";

const SUBJ = "Statistik I";
const MIN = 60_000;
const HOUR = 60 * MIN;

/** Valid 1.5 KB JPEG buffer (SOI + APP0 + payload + EOI) passing detectImageMime and IMAGE_MIN_BYTES. */
function fakeJpeg(tag = "v1"): Buffer {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const body = Buffer.alloc(1_500, tag.charCodeAt(0) & 0x7f);
  const tail = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([head, body, tail]);
}

/** Valid 1.5 KB PNG buffer (8-byte PNG signature + padding). */
function fakePng(tag = "p1"): Buffer {
  const head = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const body = Buffer.alloc(1_500, tag.charCodeAt(0) & 0x7f);
  return Buffer.concat([head, body]);
}

/** Valid 1.5 KB WebP buffer (RIFF....WEBP + padding). */
function fakeWebp(): Buffer {
  const head = Buffer.from("RIFF\x00\x00\x00\x00WEBP", "latin1");
  return Buffer.concat([head, Buffer.alloc(1_500, 0x42)]);
}

async function testPureHelpers() {
  console.log("§1 pure parsers, security boundaries, prompt composition, focus homes");
  const imgMod = await import("../src/lib/llm/gemini-cli-image");
  const promptMod = await import("../src/lib/quiz/concept-image-prompt");
  const contractMod = await import("../src/lib/concepts/concept-image-contract");
  const syncMod = await import("../src/lib/concepts/library-sync");

  check("detectImageMime identifies JPEG, PNG, WebP and rejects junk/short buffers",
    imgMod.detectImageMime(fakeJpeg()) === "image/jpeg"
    && imgMod.detectImageMime(fakePng()) === "image/png"
    && imgMod.detectImageMime(fakeWebp()) === "image/webp"
    && imgMod.detectImageMime(Buffer.from("<html>not an image</html>")) === null
    && imgMod.detectImageMime(Buffer.from([0xff, 0xd8])) === null);

  check("extForImageMime maps every allowed MIME",
    imgMod.extForImageMime("image/jpeg") === ".jpg"
    && imgMod.extForImageMime("image/png") === ".png"
    && imgMod.extForImageMime("image/webp") === ".webp");

  const ndjson = [
    JSON.stringify({ event: "init", conversation_id: "conv_1234567890" }),
    "not json noise",
    JSON.stringify({
      event: "result",
      result: {
        conversation_id: "conv_1234567890",
        status: "success",
        response: "/tmp/a/img_v1.jpg then /tmp/a/img_v2.png",
        usage: { input_tokens: 420, output_tokens: 88 },
      },
    }),
  ].join("\n");
  const env = imgMod.parseStreamJsonEnvelope(ndjson);
  check("parseStreamJsonEnvelope extracts conversationId, status, response and token usage",
    env.hasResult && env.conversationId === "conv_1234567890" && env.status === "success"
    && env.inputTokens === 420 && env.outputTokens === 88);

  const paths = imgMod.mentionedImagePaths(env.response);
  check("mentionedImagePaths prefers last-mentioned path first (v2 before v1)",
    paths.length === 2 && paths[0].endsWith("img_v2.png") && paths[1].endsWith("img_v1.jpg"), paths);

  const modelsOut = [
    "gemini-4-orchestrator-high  Gemini 4 Orchestrator (High)",
    "gemini-4-argon-low          Gemini 4 Argon (Low)",
    "gemini-4-argon-high         Gemini 4 Argon (High)",
    "gemini-4-hydrogen-low       Gemini 4 Hydrogen (Low)",
    "gemini-4-hydrogen-high      Gemini 4 Hydrogen (High)",
    "claude-sonnet-4-6-high      Claude Sonnet 4.6 (High)",
  ].join("\n");
  const picked = imgMod.pickImageDriverModel(modelsOut);
  check("pickImageDriverModel skips orchestrator/non-gemini and chooses lightest family at lowest effort",
    picked.base === "gemini-4-hydrogen" && picked.effort === "low", picked);

  // findGeneratedImage security + selection checks
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "merkbild-find-"));
  try {
    const home = path.join(root, "home");
    const workDir = path.join(root, "work");
    const outsideDir = path.join(root, "outside");
    const convId = "conv_abcdefgh1234";
    const brainDir = path.join(home, ".gemini", "antigravity-cli", "brain", convId);
    fs.mkdirSync(brainDir, { recursive: true });
    fs.mkdirSync(workDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });

    const outsideImg = path.join(outsideDir, "secret.jpg");
    fs.writeFileSync(outsideImg, fakeJpeg("secret"));
    const escapeSymlink = path.join(brainDir, "link.jpg");
    fs.symlinkSync(outsideImg, escapeSymlink);

    const escaped = await imgMod.findGeneratedImage(home, workDir, convId, outsideImg);
    const symlinked = await imgMod.findGeneratedImage(home, workDir, convId, escapeSymlink);
    check("findGeneratedImage rejects paths and symlinks outside brain/<convId> and workDir",
      escaped === null && symlinked === null);

    // Spoofed extension (text disguised as .jpg) rejected
    const fakeTxt = path.join(brainDir, "spoof.jpg");
    fs.writeFileSync(fakeTxt, Buffer.alloc(2_000, 0x41));
    check("findGeneratedImage rejects spoofed non-image bytes",
      (await imgMod.findGeneratedImage(home, workDir, convId, fakeTxt)) === null);

    // v1 older, v2 newer -> prefers mentioned v2, and falls back to newest valid image
    const v1 = path.join(brainDir, "varianz_v1.jpg");
    const v2 = path.join(brainDir, "varianz_v2.png");
    fs.writeFileSync(v1, fakeJpeg("1"));
    fs.writeFileSync(v2, fakePng("2"));
    const nowSec = Date.now() / 1000;
    fs.utimesSync(v1, nowSec - 20, nowSec - 20);
    fs.utimesSync(v2, nowSec, nowSec);

    const byMention = await imgMod.findGeneratedImage(home, workDir, convId, `${v1}\n${v2}`);
    const byFallback = await imgMod.findGeneratedImage(home, workDir, convId, "done");
    check("findGeneratedImage harvests v2 PNG via mention and via newest-file fallback",
      byMention?.mimeType === "image/png" && byFallback?.mimeType === "image/png");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  // Prompt composition (single-pass placeholder safety + DE/EN)
  const deBrief = promptMod.merkbildPromptFor({
    concept: "Normalverteilung {{FACTS}}",
    kind: "Construct",
    module: "STAT1",
    lecture: "Verteilungen",
    facts: ["Symmetrische Glockenkurve um den Mittelwert μ.", "Etwa 68 % liegen innerhalb ±1 Standardabweichung σ."],
  }, "german");
  const enBrief = promptMod.merkbildPromptFor({
    concept: "Normal distribution",
    kind: "Construct",
    module: "STAT1",
    lecture: "Distributions",
    facts: ["Symmetric bell curve around mean μ."],
  }, "english");
  check("merkbildPromptFor fills DE & EN prompts in one pass without expanding user placeholders",
    deBrief.prompt.includes("Normalverteilung {{FACTS}}")
    && deBrief.prompt.includes("Glockenkurve")
    && deBrief.altText === "Merkbild: Normalverteilung {{FACTS}}"
    && enBrief.prompt.includes("Normal distribution")
    && enBrief.altText === "Memory image: Normal distribution");

  check("imageSrcOf builds cache-busted app route URL",
    contractMod.imageSrcOf("img 1", "170000") === "/api/concepts/images/img%201?v=170000"
    && contractMod.imageSrcOf("img1") === "/api/concepts/images/img1");

  const homes = syncMod.detailFocusHomes("merkbild:c1", "concepts");
  check("detailFocusHomes keeps keyboard focus on merkbild chip then card heading",
    homes[0] === "merkbild:c1" && homes[1] === "head:c1", homes);
}

async function testMigrationSql() {
  console.log("§2 migration SQL executes cleanly on SQLite");
  const sqlPath = path.join(process.cwd(), "prisma", "migrations", "20261211160000_concept_images", "migration.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");
  type SqliteDb = { exec(s: string): void; prepare(s: string): { all(): unknown[] }; close(): void };
  const BetterSqlite = (await import("better-sqlite3" as string)).default as new (p: string) => SqliteDb;
  const db = new BetterSqlite(":memory:");
  try {
    db.exec(`CREATE TABLE "User" ("id" TEXT NOT NULL PRIMARY KEY);`);
    db.exec(`CREATE TABLE "ConceptLecture" ("id" TEXT NOT NULL PRIMARY KEY);`);
    db.exec(sql);
    const cols = db.prepare(`PRAGMA table_info("ConceptImage")`).all() as { name: string }[];
    const colNames = new Set(cols.map((c) => c.name));
    const expected = [
      "id", "userId", "lectureId", "conceptId", "conceptKey", "status", "manual",
      "imageFile", "mimeType", "imageBytes", "altText", "attempts", "error",
      "notBefore", "leaseUntil", "createdAt", "completedAt", "updatedAt",
    ];
    check("migration SQL creates ConceptImage with all expected columns",
      expected.every((c) => colNames.has(c)), [...colNames]);
  } finally {
    db.close();
  }
}

async function runDbSuite(db: PrismaClient) {
  const blobDir = fs.mkdtempSync(path.join(os.tmpdir(), "merkbild-blobs-"));
  const prevLocal = process.env.ALLOW_LOCAL_FILE_URLS;
  const prevBlobDir = process.env.LOCAL_BLOB_DIR;
  const prevEmails = process.env.GEMINI_SUBSCRIPTION_EMAILS;
  const prevRole = process.env.SERVICE_ROLE;
  process.env.ALLOW_LOCAL_FILE_URLS = "1";
  process.env.LOCAL_BLOB_DIR = blobDir;
  process.env.GEMINI_SUBSCRIPTION_EMAILS = "owner-abo@example.test";
  delete process.env.SERVICE_ROLE;

  try {
    const store = await import("../src/lib/concepts/concept-image-store");
    const sweep = await import("../src/lib/quiz/concept-image-sweep");
    const conceptStore = await import("../src/lib/concepts/concept-store");
    const attemptViews = await import("../src/lib/concepts/concept-attempt-views");
    const tickGate = await import("../src/lib/team/team-tick-gate");
    const { projectSubjectOf } = await import("../src/lib/concepts/concept-project");

    const mkUser = async (email: string, cfg: Record<string, unknown>) => {
      const u = await db.user.create({ data: { email } });
      await db.appConfig.create({ data: { userId: u.id, language: "german", ...cfg } });
      return u.id;
    };

    const ownerId = await mkUser("owner-abo@example.test", {
      conceptsOverride: true,
      conceptEngine: "team",
      modelOverride: true,
      aiModel: SOURCE_MODEL.abo,
    });
    const saasId = await mkUser("saas-paid@example.test", {
      conceptsOverride: true,
      conceptEngine: "team",
      modelOverride: true,
      aiModel: SOURCE_MODEL.abo,
    });
    const ladderId = await mkUser("ladder-abo@example.test", {
      conceptsOverride: true,
      conceptEngine: "ladder",
      modelOverride: true,
      aiModel: SOURCE_MODEL.abo,
    });

    console.log("§3 Abo-only access gate & upload arming");
    check("imageAccess allows only concepts + team + personal subscriptionProvider",
      (await store.imageAccess(ownerId)) === true
      && (await store.imageAccess(saasId)) === false
      && (await store.imageAccess(ladderId)) === false);

    const upId = "run-upload-stat1";
    const lec1 = await db.conceptLecture.create({
      data: { userId: ownerId, uploadId: upId, title: "Streuungsmaße", semester: 1, subjectMain: SUBJ, status: "ready" },
    });
    const lec2 = await db.conceptLecture.create({
      data: { userId: ownerId, uploadId: upId, title: "Verteilungen", semester: 1, subjectMain: SUBJ, status: "ready" },
    });
    // Referat project lecture in same upload: must be skipped by automatic arming
    const proj = await db.conceptProject.create({
      data: { userId: ownerId, title: "Referat Statistik", semester: 1, subjectMain: projectSubjectOf("p1"), minutes: 10 },
    });
    const lecProj = await db.conceptLecture.create({
      data: { userId: ownerId, uploadId: upId, title: "Quelle 1", semester: 1, subjectMain: proj.subjectMain, status: "ready" },
    });
    await db.concept.create({
      data: { userId: ownerId, lectureId: lecProj.id, semester: 1, subjectMain: proj.subjectMain, handle: "K1", name: "Chi-Quadrat", rank: "A", card: "{}", kern: true },
    });

    const cKern1 = await db.concept.create({
      data: {
        userId: ownerId, lectureId: lec1.id, semester: 1, subjectMain: SUBJ, handle: "K2",
        name: "Varianz", rank: "A", cardKind: "Construct", card: JSON.stringify({ definition: "Mittlere quadrierte Abweichung vom Mittelwert." }),
        kern: true, emphasis: 5,
      },
    });
    const cKern2 = await db.concept.create({
      data: {
        userId: ownerId, lectureId: lec1.id, semester: 1, subjectMain: SUBJ, handle: "K10",
        name: "Standardabweichung", rank: "A", cardKind: "Construct", card: JSON.stringify({ definition: "Wurzel aus der Varianz." }),
        kern: true, emphasis: 2,
      },
    });
    const cNonKern = await db.concept.create({
      data: {
        userId: ownerId, lectureId: lec1.id, semester: 1, subjectMain: SUBJ, handle: "K3",
        name: "Spannweite", rank: "B", cardKind: "Definition", card: JSON.stringify({ definition: "Maximum minus Minimum." }),
        kern: false,
      },
    });
    // Same-module repeat of Varianz in lec2: should be deduplicated on automatic upload arming
    const cRepeat = await db.concept.create({
      data: {
        userId: ownerId, lectureId: lec2.id, semester: 1, subjectMain: SUBJ, handle: "K1",
        name: "Varianz", rank: "A", cardKind: "Construct", card: "{}", kern: true, emphasis: 3,
      },
    });
    // Add verified fact for cKern1
    const fact1 = await db.conceptFact.create({
      data: {
        userId: ownerId, conceptId: cKern1.id, lectureId: lec1.id, handle: "F1",
        type: "definition", facet: "definition", tier: "T1",
        subject: "Varianz", relation: "ist", value: "die mittlere quadrierte Abweichung vom Mittelwert",
        text: "Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.",
        anchor: "mittlere quadrierte Abweichung", page: 4, status: "verified",
      },
    });

    // SaaS user gets 0 rows armed
    const saasLec = await db.conceptLecture.create({
      data: { userId: saasId, uploadId: "run-saas", title: "Deskriptiv", semester: 1, subjectMain: SUBJ, status: "ready" },
    });
    await db.concept.create({
      data: { userId: saasId, lectureId: saasLec.id, semester: 1, subjectMain: SUBJ, handle: "K1", name: "Median", rank: "A", card: "{}", kern: true },
    });
    const saasArmed = await store.armUploadImages({ id: "run-saas", userId: saasId, kind: "upload" }, "done");
    check("armUploadImages arms 0 rows for non-Abo SaaS user", saasArmed === 0);

    const nonUploadArmed = await store.armUploadImages({ id: upId, userId: ownerId, kind: "night" }, "done");
    const failedArmed = await store.armUploadImages({ id: upId, userId: ownerId, kind: "upload" }, "failed");
    const armed = await store.armUploadImages({ id: upId, userId: ownerId, kind: "upload" }, "done");
    const armedAgain = await store.armUploadImages({ id: upId, userId: ownerId, kind: "upload" }, "done");
    const rowsAfterArm = await db.conceptImage.findMany({ where: { userId: ownerId }, orderBy: [{ createdAt: "asc" }] });
    check("armUploadImages arms only Kern non-repeat non-project concepts on upload done, idempotently",
      nonUploadArmed === 0 && failedArmed === 0 && armed === 2 && armedAgain === 0
      && rowsAfterArm.length === 2
      && rowsAfterArm[0].conceptId === cKern1.id
      && rowsAfterArm[1].conceptId === cKern2.id,
      { armed, ids: rowsAfterArm.map((r) => r.conceptId) });

    console.log("§4 tick-gate, worker guard, interactive yield, manual priority, generation & blob storage");
    const t0 = new Date("2026-12-11T10:00:00Z");
    const verdict = await tickGate.tickWouldAct(ownerId, t0);
    check("team-tick-gate forwards image-due when a pending Merkbild row is due",
      verdict.forward.includes("image-due"), verdict);

    // Worker service must never sweep
    process.env.SERVICE_ROLE = "worker";
    const onWorker = await sweep.sweepConceptImages(ownerId, t0, {
      allowCli: async () => true,
      generateImage: async () => ({ bytes: fakeJpeg(), mimeType: "image/jpeg", servedModel: "gemini-4-hydrogen-low", inputTokens: 10, outputTokens: 10 }),
    });
    delete process.env.SERVICE_ROLE;
    check("sweepConceptImages is a no-op on uni-worker", onWorker.generated === 0 && onWorker.deferred === 0);

    // Class-0 interactive grading task queued -> sweep yields!
    const gradeRun = await db.conceptRun.create({
      data: { userId: ownerId, kind: "grade", priorityClass: 0, status: "queued", callCap: 4 },
    });
    const gradeTask = await db.conceptTask.create({
      data: {
        runId: gradeRun.id, userId: ownerId, key: "gr:att1", role: "grader_micro",
        priorityClass: 0, status: "queued",
      },
    });
    let callsDuringYield = 0;
    const yielded = await sweep.sweepConceptImages(ownerId, t0, {
      allowCli: async () => true,
      generateImage: async () => {
        callsDuringYield++;
        return { bytes: fakeJpeg(), mimeType: "image/jpeg", servedModel: "gemini-4-hydrogen-low", inputTokens: 10, outputTokens: 10 };
      },
    });
    check("sweepConceptImages yields immediately when class-0 interactive tasks are queued",
      yielded.yielded && yielded.generated === 0 && callsDuringYield === 0, yielded);
    await db.conceptTask.update({ where: { id: gradeTask.id }, data: { status: "done" } });

    // Manual press on cNonKern jumps ahead of automatic upload rows!
    const manualRes = await store.armConceptImage(ownerId, cNonKern.id, new Date(t0.getTime() + 1_000));
    check("armConceptImage arms a non-Kern concept on manual press", manualRes.armed === 1);

    const genOrder: string[] = [];
    const generated = await sweep.sweepConceptImages(ownerId, new Date(t0.getTime() + 2_000), {
      allowCli: async () => true,
      generateImage: async (prompt) => {
        if (prompt.includes("Konzept: Spannweite")) genOrder.push("Spannweite");
        else if (prompt.includes("Konzept: Standardabweichung")) genOrder.push("Standardabweichung");
        else if (prompt.includes("Konzept: Varianz")) genOrder.push("Varianz");
        return { bytes: fakeJpeg("gen"), mimeType: "image/jpeg", servedModel: "gemini-4-hydrogen-low", inputTokens: 100, outputTokens: 50 };
      },
    });
    check("sweep generates manual request first, then automatic Kern rows, up to batchLimit (3)",
      generated.generated === 3 && genOrder[0] === "Spannweite" && genOrder[1] === "Varianz" && genOrder[2] === "Standardabweichung",
      { generated, genOrder });

    const varianzRow = await db.conceptImage.findFirst({ where: { userId: ownerId, conceptId: cKern1.id } });
    const storedLookup = varianzRow ? await store.storedImageOf(ownerId, varianzRow.id) : null;
    const foreignLookup = varianzRow ? await store.storedImageOf(saasId, varianzRow.id) : null;
    check("stored row has ready status, valid file:// blob in LOCAL_BLOB_DIR, altText, and tenant isolation",
      !!varianzRow && varianzRow.status === "ready" && !!varianzRow.imageFile?.startsWith("file://")
      && varianzRow.mimeType === "image/jpeg" && (varianzRow.imageBytes ?? 0) > 1000
      && varianzRow.altText === "Merkbild: Varianz"
      && storedLookup !== null && foreignLookup === null);

    console.log("§5 regeneration replaces blob when extension changes & quota/error deferral");
    const oldUrl = varianzRow!.imageFile!;
    const regen = await store.regenerateConceptImage(ownerId, cKern1.id, new Date(t0.getTime() + 5 * MIN));
    const regenWhilePending = await store.regenerateConceptImage(ownerId, cKern1.id, new Date(t0.getTime() + 5 * MIN));
    check("regenerateConceptImage queues row and refuses duplicate while pending",
      regen.armed === 1 && regenWhilePending.armed === 0 && regenWhilePending.reason === "in_progress");

    const regenSweep = await sweep.sweepConceptImages(ownerId, new Date(t0.getTime() + 6 * MIN), {
      allowCli: async () => true,
      generateImage: async () => ({ bytes: fakePng("new"), mimeType: "image/png", servedModel: "gemini-4-hydrogen-low", inputTokens: 90, outputTokens: 40 }),
    });
    const varianzAfterRegen = await db.conceptImage.findUnique({ where: { id: varianzRow!.id } });
    const oldLocalPath = new URL(oldUrl).pathname;
    const newLocalPath = new URL(varianzAfterRegen!.imageFile!).pathname;
    check("regeneration writes PNG, cleans up previous .jpg blob, and marks ready",
      regenSweep.generated === 1 && varianzAfterRegen?.mimeType === "image/png"
      && !fs.existsSync(oldLocalPath) && fs.existsSync(newLocalPath));

    // „Neues Merkbild“: the picture he has stays on screen while the new one is made and after its tries failed
    const shows = async () => {
      const [lib, runde] = [await store.readConceptImages(ownerId, true), await store.readyImagesByConcept(ownerId, [cKern2.id])];
      const v = Object.values(lib.images).find((x) => x.conceptId === cKern2.id);
      return { status: v?.status, ready: v?.ready, inRunde: runde.has(cKern2.id), file: !!v && (await store.storedImageOf(ownerId, v.id)) !== null };
    };
    const shown0 = await shows();
    await store.regenerateConceptImage(ownerId, cKern2.id, new Date(t0.getTime() + 7 * MIN));
    const shown1 = await shows();
    for (let i = 0; i < 3; i++) await sweep.sweepConceptImages(ownerId, new Date(t0.getTime() + (8 + 20 * i) * MIN), { allowCli: async () => true, generateImage: async () => { throw new Error("agy produced no image"); } });
    const shown2 = await shows();
    check("the old picture shows while a new one is made, and after its three tries failed", JSON.stringify([shown0, shown1, shown2])
      === JSON.stringify(["ready", "pending", "error"].map((status) => ({ status, ready: true, inRunde: true, file: true }))), [shown0, shown1, shown2]);

    // deleted while its picture is made: the file that arrives afterwards belongs to nobody and goes
    const cGone = await db.concept.create({ data: { userId: ownerId, lectureId: lec2.id, semester: 1, subjectMain: SUBJ, handle: "K8", name: "Quartil", rank: "A", card: "{}", kern: false } });
    await store.armConceptImage(ownerId, cGone.id, new Date(t0.getTime() + 70 * MIN));
    const removed: string[] = [];
    let written = "";
    await sweep.sweepConceptImages(ownerId, new Date(t0.getTime() + 71 * MIN), {
      allowCli: async () => true,
      generateImage: async () => { await db.conceptImage.deleteMany({ where: { userId: ownerId, conceptId: cGone.id } }); return { bytes: fakeJpeg("late"), mimeType: "image/jpeg", servedModel: "gemini-4-hydrogen-low", inputTokens: 1, outputTokens: 1 }; },
      saveBlob: async (objectPath) => (written = `file:///${objectPath}`),
      deleteBlob: async (url) => { removed.push(url); },
    });
    check("a picture deleted while it was made leaves no file behind", written !== "" && JSON.stringify(removed) === JSON.stringify([written]), { written, removed });

    // Quota deferral + error after 3 transient failures + retry
    const cErr = await db.concept.create({
      data: { userId: ownerId, lectureId: lec2.id, semester: 1, subjectMain: SUBJ, handle: "K9", name: "Korrelation", rank: "A", card: "{}", kern: false },
    });
    await store.armConceptImage(ownerId, cErr.id, new Date(t0.getTime() + 10 * MIN));
    const tQuota = new Date(t0.getTime() + 11 * MIN);
    const qRes = await sweep.sweepConceptImages(ownerId, tQuota, {
      allowCli: async () => true,
      generateImage: async () => { throw new Error("Individual quota reached — Resets in 2h0m0s"); },
    });
    const afterQuota = await db.conceptImage.findFirst({ where: { userId: ownerId, conceptId: cErr.id } });
    check("quota error defers row past reset window without burning attempts",
      qRes.deferred === 1 && afterQuota?.status === "pending" && afterQuota.attempts === 0
      && !!afterQuota.notBefore && afterQuota.notBefore.getTime() > tQuota.getTime() + 2 * HOUR);

    // Transient failures x3 -> status = error, then retryConceptImage recovers
    let tFail = new Date(afterQuota!.notBefore!.getTime() + MIN);
    for (let attempt = 1; attempt <= 3; attempt++) {
      await sweep.sweepConceptImages(ownerId, tFail, {
        allowCli: async () => true,
        generateImage: async () => { throw new Error("temporary subprocess crash"); },
      });
      tFail = new Date(tFail.getTime() + 20 * MIN);
    }
    const after3 = await db.conceptImage.findFirst({ where: { userId: ownerId, conceptId: cErr.id } });
    const retried = after3 ? await store.retryConceptImage(ownerId, after3.id, tFail) : false;
    const afterRetry = after3 ? await db.conceptImage.findUnique({ where: { id: after3.id } }) : null;
    check("3 transient failures mark error with clean message, and retryConceptImage re-queues",
      after3?.status === "error" && after3.attempts === 3 && !after3.error?.includes("subprocess")
      && retried && afterRetry?.status === "pending" && afterRetry.attempts === 0);

    console.log("§6 Runde verdicts attach Merkbild on reveal (incl. repeat fallback) & NEVER on sealed mocks");
    const readyMap = await store.readyImagesByConcept(ownerId, [cKern1.id, cRepeat.id]);
    check("readyImagesByConcept resolves direct concept and same-module conceptKey repeat fallback",
      readyMap.get(cKern1.id)?.id === varianzRow!.id && readyMap.get(cRepeat.id)?.id === varianzRow!.id);

    console.log("§7 the switch „Merkbilder“, and the paid API as the AI source");
    const tSwitch = new Date(tFail.getTime() + 3 * HOUR);
    const cSwitch = await db.concept.create({
      data: { userId: ownerId, lectureId: lec2.id, semester: 1, subjectMain: SUBJ, handle: "K11", name: "Kovarianz", rank: "A", card: "{}", kern: true },
    });
    await store.armConceptImage(ownerId, cSwitch.id, tSwitch);
    const set = (data: Record<string, unknown>) => db.appConfig.update({ where: { userId: ownerId }, data });
    let drawn = 0;
    const draw = { allowCli: async () => true, generateImage: async () => { drawn++; return { bytes: fakeJpeg("sw"), mimeType: "image/jpeg" as const, servedModel: "gemini-4-hydrogen-low", inputTokens: 1, outputTokens: 1 }; } };
    const state = async () => {
      const fresh = await db.conceptLecture.create({ data: { userId: ownerId, uploadId: `run-sw-${drawn}-${Math.random()}`, title: "Regression", semester: 1, subjectMain: "Statistik II", status: "ready" } });
      await db.concept.create({ data: { userId: ownerId, lectureId: fresh.id, semester: 1, subjectMain: "Statistik II", handle: "K1", name: "Steigung", rank: "A", card: "{}", kern: true } });
      const before = drawn;
      const out = {
        access: await store.imageAccess(ownerId), armed: await store.armUploadImages({ id: fresh.uploadId, userId: ownerId, kind: "upload" }, "done"),
        gate: (await tickGate.tickWouldAct(ownerId, tSwitch)).forward.includes("image-due"),
        drawn: (await sweep.sweepConceptImages(ownerId, tSwitch, draw), drawn - before), runde: (await store.readyImagesByConcept(ownerId, [cKern1.id, cRepeat.id])).size,
      };
      await db.conceptLecture.delete({ where: { id: fresh.id } });
      return JSON.stringify(out);
    };
    const stored = await db.conceptImage.count({ where: { userId: ownerId, imageFile: { not: null } } });
    await set({ conceptImages: false });
    const off = await state();
    check("off: none is ordered at an upload, none is due for the clock, none is made, and a Runde shows none — not even a repeat's",
      off === JSON.stringify({ access: false, armed: 0, gate: false, drawn: 0, runde: 0 }), off);
    check("…nothing is deleted: the stored ones are still there", (await db.conceptImage.count({ where: { userId: ownerId, imageFile: { not: null } } })) === stored && stored > 0, stored);
    await set({ conceptImages: true, aiModel: SOURCE_MODEL.api });
    const api = await state();
    check("on, with „Bezahlte API“ as the source: none is ordered or made (nothing waits for a login), the stored ones show",
      api === JSON.stringify({ access: false, armed: 0, gate: false, drawn: 0, runde: 2 }), api);
    await set({ aiModel: SOURCE_MODEL.abo });
    const stopAfterFirst = drawn;
    await store.armConceptImage(ownerId, cNonKern.id, tSwitch);
    await sweep.sweepConceptImages(ownerId, tSwitch, { ...draw, generateImage: async () => { await set({ conceptImages: false }); return draw.generateImage(); } });
    check("switched off while one is drawn: that one is the last", drawn - stopAfterFirst === 1, drawn - stopAfterFirst);
    await set({ conceptImages: true });
    const on = JSON.parse(await state()) as { access: boolean; armed: number; gate: boolean; drawn: number; runde: number };
    check("on again: the waiting one is drawn, new uploads get theirs, the Runde shows them", on.access && on.armed === 1 && on.gate && on.drawn >= 1 && on.runde === 2, on);

    const settings = (over: Partial<AdvancedSettingsProps>) => renderToStaticMarkup(createElement(AdvancedSettings, {
      settingsTab: "advanced", language: "german", chemEnabled: false, toggleChemMode: async () => {}, chemBusy: false,
      conceptImages: true, conceptImagesBusy: false, toggleConceptImages: async () => {}, ...over,
    }));
    const switchOf = (html: string, name: string) => new RegExp(`<button[^>]*role="switch"[^>]*aria-checked="(true|false)"[^>]*aria-label="${name}"`).exec(html)?.[1] ?? null;
    check("Settings › „Erweitert“: the switch says its state, in both languages; an account without pictures has none",
      switchOf(settings({}), "Merkbilder umschalten") === "true" && settings({}).includes(">Merkbilder</h5>") && switchOf(settings({ conceptImages: false }), "Merkbilder umschalten") === "false"
      && switchOf(settings({ conceptImages: false, language: "english" }), "Toggle memory images") === "false" && !settings({ conceptImages: null }).includes("Merkbilder")
      && switchOf(settings({ conceptImages: null }), "Chemie-Modus umschalten") === "false");

    const itemQuick = await db.conceptItem.create({
      data: {
        userId: ownerId, conceptId: cRepeat.id, lectureId: lec2.id, semester: 1, subjectMain: SUBJ, moduleCode: "STAT1",
        lane: "breadth", family: "reverse_cue", status: "live", dedupeKey: "q:1:f1", text: "Wie heißt die mittlere quadrierte Abweichung?",
        payload: "{}", secret: JSON.stringify({ family: "reverse_cue", key: { ownerId: fact1.id, label: "Varianz", accept: ["Varianz"] }, elements: [{ id: "e1", core: true, text: "Varianz", factIds: [fact1.id] }] }),
      },
    });
    const itemDeep = await db.conceptItem.create({
      data: {
        userId: ownerId, conceptId: cKern1.id, lectureId: lec1.id, semester: 1, subjectMain: SUBJ, moduleCode: "STAT1",
        lane: "depth", family: "deep", depth: 1, status: "live", dedupeKey: "d:c1:1:core", text: "Erkläre die Varianz.",
        payload: "{}", secret: JSON.stringify({ family: "deep", elements: [{ id: "e1", core: true, text: "Abweichung", factIds: [fact1.id] }] }),
      },
    });
    const mockRunde = await db.conceptRunde.create({
      data: { userId: ownerId, key: "mock-open-1", mode: "mock", status: "open", semester: 1, subjectMain: SUBJ, studyDay: 20800 },
    });
    const attQuick = await db.conceptAttempt.create({
      data: {
        userId: ownerId, itemId: itemQuick.id, clientAttemptId: "ca-quick-1", studyDay: 20800,
        mode: "practice", status: "graded", grader: "code", verdict: "correct",
      },
    });
    const attDeep = await db.conceptAttempt.create({
      data: {
        userId: ownerId, itemId: itemDeep.id, clientAttemptId: "ca-deep-1", studyDay: 20800,
        mode: "practice", status: "graded", grader: "deep", verdict: "pass", mastery: 90,
      },
    });
    const attMockSealed = await db.conceptAttempt.create({
      data: {
        userId: ownerId, itemId: itemQuick.id, rundeId: mockRunde.id, clientAttemptId: "ca-mock-1", studyDay: 20800,
        mode: "mock", status: "graded", grader: "code", verdict: "correct",
      },
    });

    const views = await attemptViews.readAttemptViews(ownerId, [attQuick.id, attDeep.id, attMockSealed.id], t0);
    check("readAttemptViews attaches image to quick verdict and deep grade, never to sealed mock",
      views[0]?.verdict?.image?.id === varianzRow!.id
      && views[1]?.deep?.image?.id === varianzRow!.id
      && views[2]?.state === "sealed" && views[2]?.verdict === null && views[2]?.deep === null,
      views.map((v) => ({ state: v.state, vImg: v.verdict?.image?.id, dImg: v.deep?.image?.id })));

    console.log("§7 lecture delete removes stored Merkbild blobs");
    check("blob exists before lecture delete", fs.existsSync(newLocalPath));
    await conceptStore.deleteLecture(ownerId, lec1.id, t0);
    const leftImages = await db.conceptImage.count({ where: { userId: ownerId, lectureId: lec1.id } });
    check("deleteLecture cascades ConceptImage rows and deletes their stored blobs",
      leftImages === 0 && !fs.existsSync(newLocalPath));
  } finally {
    if (prevLocal === undefined) delete process.env.ALLOW_LOCAL_FILE_URLS; else process.env.ALLOW_LOCAL_FILE_URLS = prevLocal;
    if (prevBlobDir === undefined) delete process.env.LOCAL_BLOB_DIR; else process.env.LOCAL_BLOB_DIR = prevBlobDir;
    if (prevEmails === undefined) delete process.env.GEMINI_SUBSCRIPTION_EMAILS; else process.env.GEMINI_SUBSCRIPTION_EMAILS = prevEmails;
    if (prevRole === undefined) delete process.env.SERVICE_ROLE; else process.env.SERVICE_ROLE = prevRole;
    fs.rmSync(blobDir, { recursive: true, force: true });
  }
}

async function main() {
  await testMigrationSql();
  await withDb("concept-merkbild-test-", async (db) => {
    await testPureHelpers();
    await runDbSuite(db);
  });
  if (failures()) process.exit(1);
  console.log("conceptmerkbild: all checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
