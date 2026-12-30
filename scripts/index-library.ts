// ops · index EPUB files into the Abendkapitel catalogue of the configured database
/**
 * index-library.ts — turn EPUB files into the catalogue the nightly Abendkapitel
 * pipeline chooses from (docs/daily-reading.md §3). CLI shell only: the actual
 * ingestion lives in src/lib/reading/library-ingest.ts, SHARED with the in-app
 * reading-library panel (upload + "Sync & index") so the two cannot drift.
 *
 *   npx tsx scripts/index-library.ts --dry-run ~/Books/*.epub ~/Books/*.pdf   # no LLM, no writes
 *   npx tsx scripts/index-library.ts --limit 20 ~/Books/*.epub              # index 20 books
 *   npx tsx scripts/index-library.ts --reindex ~/Books/Kahneman*.epub
 *   npx tsx scripts/index-library.ts --drive --limit 20          # Drive inbox
 *
 * TWO WAYS IN. Local files, or --drive: the owner drops EPUBs into the shared
 * Drive folder from anywhere, and the next run finds them there — Drive is the
 * INBOX. Either way the book is mirrored into GCS and the nightly pipeline
 * never touches Drive again: it must have exactly one storage dependency, and
 * a Drive outage must not cost an evening's chapter.
 *
 * BATCHED AND RESUMABLE, because the daily quota is finite and a 300-book
 * library is a fortnight of evenings. Books already `indexed` are skipped,
 * every failure is recorded on the row rather than thrown, and `--limit`
 * bounds a run. Interrupting it costs one book.
 */
import fs from "fs";
import path from "path";
import { config as loadEnv } from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { prisma } from "../src/lib/db";
import { ingestBook, driveInboxSources, DEFAULT_INDEX_MODEL, type BookSource, type IngestOutcome } from "../src/lib/reading/library-ingest";

loadEnv();

// ── Arguments ────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const value = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

const DRY_RUN = flag("dry-run");
const REINDEX = flag("reindex");
const SKIP_UPLOAD = flag("skip-upload");
const DRIVE = flag("drive");
const DRIVE_FOLDER = value("folder") || process.env.LIBRARY_DRIVE_FOLDER_ID?.trim() || process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();
const LIMIT_RAW = value("limit");
const LIMIT = LIMIT_RAW === undefined ? Infinity : Number(LIMIT_RAW);
if (LIMIT_RAW !== undefined && (!Number.isInteger(LIMIT) || LIMIT < 1)) {
  // The whole point of --limit is to protect the daily quota — a typo like
  // "--limit 2O" must not fail OPEN into indexing the entire inbox.
  console.error(`--limit must be a positive integer, got "${LIMIT_RAW}".`);
  process.exit(2);
}
const MODEL = value("model") || DEFAULT_INDEX_MODEL;
const USER_EMAIL = value("user") || process.env.GEMINI_SUBSCRIPTION_EMAILS?.split(/[,|;]/)[0]?.trim();

const files = argv.filter((a) => /\.(epub|pdf)$/i.test(a));
if (!files.length && !DRIVE) {
  console.error(`usage: npx tsx scripts/index-library.ts [--dry-run] [--limit N] [--reindex] [--skip-upload] [--user <email>] [--model <id>] <book.epub|book.pdf> … | --drive [--folder <id>]

  --dry-run      parse and build the prompt, print what would happen. No model
                 call, no upload, no database write. Costs nothing.
  --limit N      index at most N books this run, so the daily quota survives.
  --reindex      re-index books already marked indexed.
  --skip-upload  record the local path instead of uploading to GCS. DEV ONLY —
                 the nightly job runs on Cloud Run and cannot read your disk.
  --drive        read the inbox: every EPUB in the shared Drive folder
                 (LIBRARY_DRIVE_FOLDER_ID, or --folder <id>). Already-indexed
                 books are skipped without being downloaded.
  --user         account to index for; defaults to the first entry in
                 GEMINI_SUBSCRIPTION_EMAILS.`);
  process.exit(2);
}
if (DRIVE && SKIP_UPLOAD) {
  // A Drive book has no local path to record, and a file:// URL into a
  // download that no longer exists would poison the nightly slice.
  console.error("--skip-upload only makes sense for local files — a Drive book must be mirrored into GCS.");
  process.exit(2);
}
if (DRIVE && !DRIVE_FOLDER) {
  console.error("--drive needs a folder: pass --folder <id> or set LIBRARY_DRIVE_FOLDER_ID.");
  process.exit(2);
}

function localSources(paths: string[]): BookSource[] {
  return paths.map((f) => ({
    name: path.basename(f),
    localPath: path.resolve(f),
    load: async () => new Uint8Array(fs.readFileSync(f)),
  }));
}

// ── Run ──────────────────────────────────────────────────────────────────────

async function main() {
  if (!USER_EMAIL) {
    console.error("No account: pass --user <email> or set GEMINI_SUBSCRIPTION_EMAILS.");
    process.exit(2);
  }
  const user = await prisma.user.findUnique({ where: { email: USER_EMAIL }, select: { id: true, email: true } });
  if (!user) {
    console.error(`No user with email ${USER_EMAIL} in this database (DATABASE_URL=${process.env.DATABASE_URL ?? "unset"}).`);
    process.exit(2);
  }

  const sources = DRIVE ? await driveInboxSources(DRIVE_FOLDER!) : localSources(files);
  console.log(
    `${DRY_RUN ? "DRY RUN — no model call, no upload, no database write\n" : ""}` +
      `account ${user.email} · model ${MODEL}${SKIP_UPLOAD ? " · GCS upload skipped (dev)" : ""}\n` +
      `${DRIVE ? `Drive inbox ${DRIVE_FOLDER}: ` : ""}${sources.length} file(s)${LIMIT < sources.length ? `, indexing at most ${LIMIT}` : ""}\n`,
  );

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const outcomes: IngestOutcome[] = [];
  let done = 0;

  for (const src of sources) {
    if (done >= LIMIT) {
      outcomes.push({ file: src.name, status: "skipped", detail: "over --limit for this run" });
      continue;
    }
    process.stdout.write(`  ${src.name.slice(0, 60)}\n`);
    try {
      const outcome = await ingestBook(src, user.id, ai, {
        reindex: REINDEX,
        skipUpload: SKIP_UPLOAD,
        dryRun: DRY_RUN,
        model: MODEL,
        progress: (m) => process.stdout.write(`      ${m}\n`),
      });
      outcomes.push(outcome);
      // A skipped book costs no quota, so it must not consume the run's budget.
      if (outcome.status !== "skipped") done++;
      const mark = { indexed: "✓", dry: "·", skipped: "–", needs_review: "!", unindexed: "✗" }[outcome.status];
      console.log(`    ${mark} ${outcome.detail}`);
    } catch (err) {
      // One book must never take the batch down with it — the next run resumes
      // from here, and the failure is on the row for the owner to look at.
      const detail = err instanceof Error ? err.message : String(err);
      outcomes.push({ file: src.name, status: "unindexed", detail });
      console.log(`    ✗ ${detail.slice(0, 200)}`);
      done++;
    }
  }

  const count = (s: IngestOutcome["status"]) => outcomes.filter((o) => o.status === s).length;
  console.log(
    `\n${count("indexed")} indexed · ${count("needs_review")} need review · ${count("unindexed")} unusable · ` +
      `${count("skipped")} skipped${DRY_RUN ? ` · ${count("dry")} would be indexed` : ""}`,
  );
  if (count("needs_review") || count("unindexed")) {
    console.log("\nNot in the catalogue:");
    for (const o of outcomes.filter((x) => x.status === "needs_review" || x.status === "unindexed")) {
      console.log(`  ${o.status === "unindexed" ? "✗" : "!"} ${o.file.slice(0, 50)} — ${o.detail.slice(0, 120)}`);
    }
  }
  await prisma.$disconnect();
  process.exit(count("unindexed") ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
