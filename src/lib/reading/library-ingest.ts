/**
 * Book ingestion — the shared core behind BOTH ways into the library
 * (docs/daily-reading.md §3): the CLI (`scripts/index-library.ts`) and the
 * in-app reading-library panel (upload + "Sync & index"). One implementation,
 * because the failure modes are subtle (exact GCS naming, provenance skips,
 * ordinal-keyed summaries) and two copies WOULD drift.
 *
 * The contract, unchanged from the CLI era:
 *   - one text-only Abo call per book, chapters summarised in ENGLISH;
 *   - refusal is a first-class outcome (`needs_review` / `unindexed`), never a
 *     silently-wrong catalogue row;
 *   - a book already indexed is skipped WITHOUT being downloaded (Drive) and
 *     without a model call (everywhere);
 *   - fileUrl is the CANONICAL, resolvable URL (uploadFile `exact` naming) —
 *     the random-suffix default once stored URLs that named nothing.
 */
import crypto from "crypto";
import { GoogleGenAI } from "@google/genai";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HEARTBEAT_MS } from "@/lib/jobs/job-heartbeat";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { uploadFile, storageUrl } from "@/lib/platform/blob-storage";
import { parseEpub, readableChapters, EpubError } from "./epub";
import { parsePdfBook, readablePdfChapters, catalogueBookFromPdf, isPdfBytes, PdfError } from "./pdf-book";
import { CATALOGUE_SYSTEM_INSTRUCTION, buildCataloguePrompts, parseCatalogueResponse, catalogueBookFromEpub, type CatalogueEntry, type CatalogueBook } from "./library";

/** One book on its way into the catalogue, wherever it came from. `load` is
 *  deferred so a book that will be skipped is never even downloaded. */
export interface BookSource {
  name: string;
  localPath?: string;
  driveFileId?: string;
  load: () => Promise<Uint8Array>;
}

export interface IngestOutcome {
  file: string;
  status: "indexed" | "needs_review" | "unindexed" | "skipped" | "dry";
  detail: string;
}

export interface IngestOptions {
  /** Re-index books already marked indexed. */
  reindex?: boolean;
  /** DEV ONLY — record a file:// path instead of uploading to GCS. */
  skipUpload?: boolean;
  /** Parse and price the prompt, write nothing, call nothing. */
  dryRun?: boolean;
  model?: string;
  progress?: (message: string) => void;
}

/** Flash, not Pro: the Abo stopped serving Pro on 2026-10-31 (docs/daily-reading.md §4). */
export const DEFAULT_INDEX_MODEL = "gemini-cli-flash-latest";

/** A library sync whose job row has not beaten for this long is dead, not slow: the
 *  run beats every HEARTBEAT_MS for as long as its process lives, however many books
 *  are left (a 130-book sync is ~1.5 h). Three missed beats plus a minute, the rule
 *  GET /api/quiz/submit applies to its own jobs. */
export const LIBRARY_SYNC_STALE_MS = 3 * HEARTBEAT_MS + 60 * 1000;

/** An account's LIVE library syncs: running, and beaten within LIBRARY_SYNC_STALE_MS.
 *  One rule for the sync route (one run at a time) and the shelf ("Indexing…"), so
 *  the button cannot unlock while a run still works — keyed on the beat, never on
 *  the start, or a run longer than the window looks finished and a second tap
 *  summarises every remaining book twice. */
export function liveLibrarySyncWhere(userId: string, now = new Date()): Prisma.BackgroundJobWhereInput {
  return {
    userId,
    type: "library_index",
    status: { in: ["pending", "processing"] },
    updatedAt: { gte: new Date(now.getTime() - LIBRARY_SYNC_STALE_MS) },
  };
}

export async function ingestBook(src: BookSource, userId: string, ai: GoogleGenAI, opts: IngestOptions = {}): Promise<IngestOutcome> {
  const { reindex = false, skipUpload = false, dryRun = false, model = DEFAULT_INDEX_MODEL, progress = () => {} } = opts;
  const name = src.name;

  // Provenance skip BEFORE the download: the inbox is listed on every run, and
  // a book already indexed from this Drive file must cost neither bandwidth
  // nor a database re-hash to be skipped.
  if (src.driveFileId && !reindex) {
    const prior = await prisma.libraryBook.findFirst({
      where: { userId, driveFileId: src.driveFileId },
      select: { status: true, title: true },
    });
    if (prior?.status === "indexed") {
      return { file: name, status: "skipped", detail: `already indexed — ${prior.title}` };
    }
  }

  const bytes = await src.load();

  // Content hash, not filename: re-running after a rename must update the same
  // row rather than create a second copy of the book. fileUrl is the CANONICAL
  // URL downloadFile can actually resolve.
  const hash = crypto.createHash("sha1").update(bytes).digest("hex").slice(0, 16);
  // Format by CONTENT first (a "%PDF" header), filename second — the filename
  // never matters anywhere else in this library either.
  const format: "epub" | "pdf" = isPdfBytes(bytes) || /\.pdf$/i.test(name) ? "pdf" : "epub";
  const objectPath = `library/${userId}/${hash}.${format}`;
  const fileUrl = skipUpload ? `file://${src.localPath ?? `/dev/null/${hash}`}` : storageUrl(objectPath);

  const existing = await prisma.libraryBook.findUnique({
    where: { userId_fileUrl: { userId, fileUrl } },
    select: { id: true, status: true, title: true },
  });
  if (existing?.status === "indexed" && !reindex) {
    // Backfill provenance before skipping — a book first indexed locally and
    // later dropped into the Drive inbox would otherwise be re-downloaded on
    // every sync just to be skipped here.
    if (src.driveFileId) {
      await prisma.libraryBook
        .update({ where: { userId_fileUrl: { userId, fileUrl } }, data: { driveFileId: src.driveFileId } })
        .catch(() => {});
    }
    return { file: name, status: "skipped", detail: `already indexed — ${existing.title}` };
  }

  // 1. Parse — by format. Refusal is a first-class outcome: a book that yields
  //    nothing trustworthy stays OUT of the catalogue rather than entering it
  //    wrong. Both formats land in the same shape so everything below (the
  //    catalogue call, the rows) has one implementation.
  type ChapterRow = { ordinal: number; title: string; wordCount: number; startPage?: number; endPage?: number };
  let parsed: {
    title: string; author: string; navKind: string; pageCount: number | null;
    chapters: ChapterRow[]; catalogue: CatalogueBook; kindNote: string;
  };
  try {
    if (format === "pdf") {
      // Every page's text now: word counts and excerpts need it, and the
      // catalogue is written once per book.
      const pdf = await parsePdfBook(bytes, { extractText: true });
      if (pdf.chapterSource === "none") {
        // Neither bookmarks nor recognisable chapter headings: the boundaries
        // are unknowable and a guess serves the wrong twenty pages. Refused.
        throw new PdfError("no bookmarks and no recognisable chapter headings in the PDF — chapter boundaries are unknowable");
      }
      const chapters = readablePdfChapters(pdf);
      parsed = {
        title: pdf.title, author: pdf.author, navKind: pdf.chapterSource, pageCount: pdf.pageCount,
        chapters: chapters.map((c) => ({ ordinal: c.ordinal, title: c.title, wordCount: c.wordCount, startPage: c.startPage, endPage: c.endPage })),
        catalogue: catalogueBookFromPdf(pdf),
        kindNote: `pdf, ${pdf.pageCount} pages, chapters from ${pdf.chapterSource === "outline" ? "bookmarks" : "page headings"}`,
      };
    } else {
      const epub = parseEpub(bytes);
      const chapters = readableChapters(epub);
      parsed = {
        title: epub.title, author: epub.author, navKind: epub.navKind, pageCount: null,
        chapters: chapters.map((c) => ({ ordinal: c.ordinal, title: c.title, wordCount: c.wordCount })),
        catalogue: catalogueBookFromEpub(epub),
        kindNote: `nav=${epub.navKind}`,
      };
    }
  } catch (err) {
    const detail = err instanceof EpubError || err instanceof PdfError ? err.message : String(err);
    // A missing outline is a fixable condition (obtain a bookmarked copy), so it
    // is `needs_review`; anything unparseable is `unindexed`.
    const status = err instanceof PdfError && /no bookmarks/.test(err.message) ? "needs_review" : "unindexed";
    if (!dryRun) {
      await prisma.libraryBook.upsert({
        where: { userId_fileUrl: { userId, fileUrl } },
        create: { userId, fileUrl, title: name, format, status, error: detail.slice(0, 500), driveFileId: src.driveFileId ?? null },
        update: { status, error: detail.slice(0, 500), ...(src.driveFileId ? { driveFileId: src.driveFileId } : {}) },
      });
    }
    return { file: name, status, detail };
  }

  const chapters = parsed.chapters;
  const words = chapters.reduce((n, c) => n + c.wordCount, 0);
  if (chapters.length < 3) {
    const detail = `only ${chapters.length} chapter(s) of substance — the ${format === "pdf" ? "bookmarks name" : "nav names"} parts, not chapters`;
    if (!dryRun) {
      await prisma.libraryBook.upsert({
        where: { userId_fileUrl: { userId, fileUrl } },
        create: { userId, fileUrl, title: parsed.title, author: parsed.author, navKind: parsed.navKind, format, pageCount: parsed.pageCount, status: "needs_review", error: detail, driveFileId: src.driveFileId ?? null },
        update: { title: parsed.title, author: parsed.author, navKind: parsed.navKind, pageCount: parsed.pageCount, status: "needs_review", error: detail, ...(src.driveFileId ? { driveFileId: src.driveFileId } : {}) },
      });
    }
    return { file: name, status: "needs_review", detail };
  }

  // Almost always exactly one prompt; a book with enough chapters to break the
  // excerpt budget is split so no single call can balloon (see the library).
  const prompts = buildCataloguePrompts(parsed.catalogue, chapters);
  if (dryRun) {
    const chars = prompts.reduce((n, p) => n + p.length, 0);
    return {
      file: name,
      status: "dry",
      detail:
        `${parsed.title} — ${chapters.length} chapters, ${words.toLocaleString("en-US")} words, ${parsed.kindNote}; ` +
        `${prompts.length} call(s), ${Math.round(chars / 1000)}k chars (~${Math.round(chars / 4000)}k tokens)`,
    };
  }

  // 2. Mirror into GCS, so the nightly run has exactly one storage dependency.
  //    `exact` naming: the object must land at the path fileUrl promises.
  if (!skipUpload) {
    const uploaded = await uploadFile(objectPath, Buffer.from(bytes), format === "pdf" ? "application/pdf" : "application/epub+zip", { exact: true });
    if (uploaded !== fileUrl) {
      throw new Error(`upload landed at ${uploaded}, expected ${fileUrl} — refusing to store a URL that names nothing`);
    }
  }

  // 3. The one model call. Text only — no attachment, nothing to serialise.
  const catalogue = new Map<number, CatalogueEntry>();
  for (let i = 0; i < prompts.length; i++) {
    const res = await generateContentWithRetry(
      ai,
      model,
      { contents: [{ role: "user", parts: [{ text: prompts[i] }] }], config: { systemInstruction: CATALOGUE_SYSTEM_INSTRUCTION } },
      (msg: string) => progress(`${prompts.length > 1 ? `[${i + 1}/${prompts.length}] ` : ""}${msg}`),
      "library_index",
      userId,
    );
    // Merged by ordinal, so a chunk boundary can never shift a summary onto a
    // neighbouring chapter.
    for (const [ordinal, entry] of parseCatalogueResponse(res?.text ?? "")) catalogue.set(ordinal, entry);
  }
  const covered = chapters.filter((c) => catalogue.get(c.ordinal)?.summary).length;

  // A book whose chapters mostly came back unsummarised would be a poor
  // catalogue entry rather than a useful one — flag it instead of pretending.
  const status = covered >= Math.ceil(chapters.length / 2) ? "indexed" : "needs_review";
  const error = status === "indexed" ? null : `only ${covered}/${chapters.length} chapters were summarised`;

  const book = await prisma.libraryBook.upsert({
    where: { userId_fileUrl: { userId, fileUrl } },
    create: {
      userId, fileUrl, title: parsed.title, author: parsed.author, format,
      navKind: parsed.navKind, pageCount: parsed.pageCount, wordCount: words, status, error, indexedAt: new Date(),
      driveFileId: src.driveFileId ?? null,
    },
    update: {
      title: parsed.title, author: parsed.author, navKind: parsed.navKind, format,
      pageCount: parsed.pageCount, wordCount: words, status, error, indexedAt: new Date(),
      ...(src.driveFileId ? { driveFileId: src.driveFileId } : {}),
    },
    select: { id: true },
  });

  // Chapters are replaced wholesale: ordinals shift when the parser improves,
  // and a stale row would point the nightly cut at the wrong chapter. Deleted
  // and re-created OUTSIDE a transaction on purpose — the Prisma adapters hold
  // one global lock for a whole transaction (AGENTS.md).
  await prisma.libraryChapter.deleteMany({ where: { bookId: book.id } });
  for (const c of chapters) {
    const entry = catalogue.get(c.ordinal);
    await prisma.libraryChapter.create({
      data: {
        bookId: book.id,
        ordinal: c.ordinal,
        title: c.title.slice(0, 300),
        wordCount: c.wordCount,
        // PDF only: the page range the nightly slicer cuts. File-absolute.
        startPage: c.startPage ?? null,
        endPage: c.endPage ?? null,
        summary: entry?.summary?.slice(0, 2000) ?? "",
        tags: JSON.stringify(entry?.tags ?? []),
      },
    });
  }

  return {
    file: name,
    status,
    detail: `${parsed.title} — ${chapters.length} chapters, ${covered} summarised, ${words.toLocaleString("en-US")} words`,
  };
}

/** The Drive inbox: every EPUB or PDF in the shared folder. Listing only — each book
 *  is downloaded lazily by its `load`, so a run that skips everything moves no
 *  bytes. The folder must be shared with GOOGLE_SERVICE_ACCOUNT_EMAIL — a
 *  service account has its own Drive and sees nothing of the owner's
 *  otherwise. Scoped @googleapis/drive, lazily imported — see the OOM note in
 *  scripts/index-library.ts. */
export async function driveInboxSources(folderId: string): Promise<BookSource[]> {
  const { drive: driveApi, auth: driveAuth } = await import("@googleapis/drive");
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) throw new Error("Drive inbox needs GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY");
  const auth = new driveAuth.GoogleAuth({
    credentials: { client_email: email, private_key: key },
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  });
  const drive = driveApi({ version: "v3", auth });

  const sources: BookSource[] = [];
  let pageToken: string | undefined;
  do {
    const res = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType)",
      pageSize: 1000,
      pageToken,
    });
    for (const f of res.data.files ?? []) {
      if (!f.id || !f.name) continue;
      // EPUB or PDF, by name or by MIME — Drive reports whichever it knows.
      if (!/\.(epub|pdf)$/i.test(f.name) && f.mimeType !== "application/epub+zip" && f.mimeType !== "application/pdf") continue;
      const fileId = f.id;
      sources.push({
        name: f.name,
        driveFileId: fileId,
        load: async () => {
          const dl = await drive.files.get({ fileId, alt: "media" }, { responseType: "arraybuffer" });
          return new Uint8Array(dl.data as ArrayBuffer);
        },
      });
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  // Stable order, so a bounded run walks the inbox deterministically.
  return sources.sort((a, b) => a.name.localeCompare(b.name));
}
