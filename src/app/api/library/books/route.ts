export const dynamic = "force-dynamic";

/**
 * The reading library, for its owner (dailyReading grant — docs/daily-reading.md).
 *
 *   GET   the shelf: every book with its status, for the panel's list.
 *   POST  ONE dropped EPUB (multipart "file"). Stores the bytes in GCS under
 *         their content hash and creates a `pending` row with the title read
 *         from the book's OWN metadata — the filename ("1.epub") never matters.
 *         NO model call here: dropping 30 books must be instant, and the
 *         summarising happens in one deliberate "Sync & index" run.
 *
 * One file per request on purpose: Cloud Run caps requests at 32 MB, so the
 * panel uploads a big drop sequentially — each book is its own request, its
 * own row, its own failure. One corrupt file costs one book, not the batch.
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { uploadFile, storageUrl } from "@/lib/platform/blob-storage";
import { parseEpub, readableChapters } from "@/lib/reading/epub";
import { parsePdfBook, readablePdfChapters, isPdfBytes } from "@/lib/reading/pdf-book";
import { liveLibrarySyncWhere } from "@/lib/reading/library-ingest";

async function gatedUser(): Promise<{ userId: string } | { error: NextResponse }> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const access = await accessForUser(session.user.id);
  if (!access.dailyReading) return { error: NextResponse.json({ error: "Not enabled for this account" }, { status: 403 }) };
  return { userId: session.user.id };
}

export async function GET() {
  const gate = await gatedUser();
  if ("error" in gate) return gate.error;

  const books = await prisma.libraryBook.findMany({
    where: { userId: gate.userId },
    select: {
      id: true, title: true, author: true, status: true, error: true,
      wordCount: true, indexedAt: true, createdAt: true,
      _count: { select: { chapters: true } },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  // Whether a sync is running right now — the panel polls this to keep its
  // button honest without a second endpoint. The sync route's own rule: live by
  // its last beat, so a long run keeps the button locked to its end.
  const syncing = await prisma.backgroundJob.findFirst({ where: liveLibrarySyncWhere(gate.userId), select: { id: true } });

  return NextResponse.json({
    syncing: !!syncing,
    books: books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      status: b.status,
      error: b.error,
      chapters: b._count.chapters,
      wordCount: b.wordCount,
    })),
  });
}

export async function POST(req: NextRequest) {
  const gate = await gatedUser();
  if ("error" in gate) return gate.error;
  const userId = gate.userId;

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !/\.(epub|pdf)$/i.test(file.name)) {
      return NextResponse.json({ error: "Expected one .epub or .pdf file" }, { status: 400 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.length) return NextResponse.json({ error: "Empty file" }, { status: 400 });
    // By content, then by name — the filename never matters elsewhere either.
    const format: "epub" | "pdf" = isPdfBytes(bytes) || /\.pdf$/i.test(file.name) ? "pdf" : "epub";

    // Same identity rule as every other path: the content hash. Re-dropping a
    // book you already have updates its row instead of duplicating it.
    const hash = crypto.createHash("sha1").update(bytes).digest("hex").slice(0, 16);
    const objectPath = `library/${userId}/${hash}.${format}`;
    const fileUrl = storageUrl(objectPath);

    const existing = await prisma.libraryBook.findUnique({
      where: { userId_fileUrl: { userId, fileUrl } },
      select: { id: true, status: true, title: true },
    });
    if (existing?.status === "indexed") {
      return NextResponse.json({ id: existing.id, title: existing.title, status: "indexed", detail: "already in the library" });
    }

    // Title/author from the book's own package document — best effort. A file
    // that does not parse still gets stored and a pending row under its
    // filename; the sync run will mark it properly (`unindexed` with the real
    // reason) via the shared ingest path.
    let title = file.name.replace(/\.(epub|pdf)$/i, "");
    let author = "";
    let detail = "stored — will be summarised on the next sync";
    try {
      if (format === "pdf") {
        // No text extraction here (that is the sync's job) — just the outline,
        // so the shelf can say right away whether the bookmarks name chapters.
        const pdf = await parsePdfBook(bytes);
        title = pdf.title === "(untitled)" ? title : pdf.title;
        author = pdf.author === "(unknown)" ? "" : pdf.author;
        const n = readablePdfChapters(pdf).length;
        detail = pdf.chapterSource === "none"
          ? "stored — but this PDF has no bookmarks, so no chapters can be found; a bookmarked edition is needed"
          : `${n} chapters found in the bookmarks — summarised on the next sync`;
      } else {
        const epub = parseEpub(bytes);
        title = epub.title === "(untitled)" ? title : epub.title;
        author = epub.author === "(unknown)" ? "" : epub.author;
        detail = `${readableChapters(epub).length} chapters found — summarised on the next sync`;
      }
    } catch {
      /* stored anyway; ingest will record the refusal properly */
    }

    await uploadFile(objectPath, Buffer.from(bytes), format === "pdf" ? "application/pdf" : "application/epub+zip", { exact: true });
    const book = await prisma.libraryBook.upsert({
      where: { userId_fileUrl: { userId, fileUrl } },
      create: { userId, fileUrl, title, author, format, status: "pending" },
      update: { title, author, format, status: "pending", error: null },
      select: { id: true },
    });

    return NextResponse.json({ id: book.id, title, author, status: "pending", detail });
  } catch (err) {
    console.error("[library/books] upload failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Upload failed" }, { status: 500 });
  }
}
