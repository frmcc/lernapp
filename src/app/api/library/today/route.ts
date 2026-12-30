export const dynamic = "force-dynamic";

/**
 * GET /api/library/today — tonight's chapter, resolved server-side.
 *
 * THE ONE-TAP ENDPOINT. Everything else that serves a chapter needs the client
 * to already know its id: the dashboard resolves it in a server component and
 * hands it to the card, and /api/library/reading/[id] takes it as a path
 * segment. A device has neither, so without this route a Boox script had to
 * load the dashboard HTML with a session cookie and scrape the id out of it.
 *
 * THE REQUIREMENT THIS SERVES: always the MOST RECENT chapter. Showing
 * yesterday's is the single failure that makes the feature worthless, so this
 * resolves `dayStart()` live on every request and is emphatically never cached
 * (`no-store`, and no service worker should cache it either).
 *
 * THE THREE STATES ARE DISTINGUISHABLE WITHOUT PARSING HTML — that is the
 * point of the status codes, because a shell script on an e-reader cannot tell
 * a redirect to a login page from a chapter:
 *
 *   200  the chapter file — an EPUB, or the original pages of a PDF-born
 *        chapter (application/pdf)
 *   425  chosen, but before revealAt — JSON carrying revealAt
 *   404  nothing tonight (no assessments today → `skipped`, or no run yet)
 *   503  a run exists but failed, or its file is unreadable
 *   401  the caller is not the owner
 *
 * `?meta=1` returns the same states as JSON without the bytes, so a poller can
 * check freshness cheaply and only download when the chapter actually changed.
 *
 * AUTH — three ways in, one predicate:
 *   1. a next-auth session (the browser and the PWA),
 *   2. `Authorization: Bearer <DAILY_READING_READ_TOKEN>` (scripts),
 *   3. the `dr_read` httpOnly cookie, which `?token=` sets once.
 *
 * The read token is SEPARATE from DAILY_READING_SECRET on purpose: that one
 * triggers pipeline runs, and a token living on a tablet in a bag must not be
 * able to do anything but read. `?token=` exists because a browser bookmark
 * cannot send a header — it is accepted once, exchanged for the cookie, and
 * redirected away, so the token reaches the request logs a single time instead
 * of on every tap.
 */
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { downloadFile } from "@/lib/platform/blob-storage";
import { accessForUser } from "@/lib/access/access";
import { dayStart, dailyReadingUsers, TIMEZONE } from "@/lib/reading/daily-reading";

const COOKIE = "dr_read";

/** Constant-time compare that cannot throw on a length mismatch. */
function tokenMatches(got: string | undefined | null): boolean {
  const want = process.env.DAILY_READING_READ_TOKEN?.trim();
  if (!want || !got) return false; // unset token = this door is closed, never open
  const a = Buffer.from(got.trim());
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** The account whose chapter this is, or null. A session identifies itself; a
 *  token identifies the single granted account (the grant IS the tenancy). */
async function resolveOwner(req: NextRequest): Promise<{ userId: string } | null> {
  const session = await getServerSession(authOptions);
  if (session?.user?.id) {
    const access = await accessForUser(session.user.id);
    return access.dailyReading ? { userId: session.user.id } : null;
  }
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const cookie = req.cookies.get(COOKIE)?.value;
  if (!tokenMatches(bearer) && !tokenMatches(cookie)) return null;
  const users = await dailyReadingUsers();
  return users.length === 1 ? { userId: users[0].id } : null;
}

const json = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(req: NextRequest) {
  // ── `?token=` → cookie, then redirect to the clean URL ──
  const url = new URL(req.url);
  const queryToken = url.searchParams.get("token");
  if (queryToken) {
    if (!tokenMatches(queryToken)) return json(401, { state: "unauthorized" });
    const clean = new URL(url.toString());
    clean.searchParams.delete("token");
    // A RELATIVE Location: req.url's origin is the server's bind (0.0.0.0:8080 on
    // Cloud Run), not the host the device asked for, so NextResponse.redirect(clean)
    // sent the bookmark to an address it cannot reach. The browser resolves a path
    // against the public host it is already on.
    const res = new NextResponse(null, {
      status: 302,
      headers: { Location: `${clean.pathname}${clean.search}`, "Cache-Control": "private, no-store" },
    });
    res.cookies.set(COOKIE, queryToken, {
      httpOnly: true, secure: true, sameSite: "lax", path: "/api/library",
      maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  }

  const owner = await resolveOwner(req);
  if (!owner) return json(401, { state: "unauthorized" });

  const wantsMeta = url.searchParams.get("meta") === "1";
  const forDate = dayStart();
  const reading = await prisma.dailyReading.findUnique({
    where: { userId_forDate: { userId: owner.userId, forDate } },
    select: { id: true, status: true, error: true, revealAt: true, readAt: true, extractUrl: true, forDate: true, chapterId: true, rationale: true, focusQuestions: true },
  });

  // The owner's calendar date, not forDate's UTC rendering — forDate is Berlin
  // midnight, which renders as the PREVIOUS day in UTC.
  const ownerDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  if (!reading) {
    return json(404, { state: "none", reason: "no run for today yet", date: ownerDate });
  }
  if (reading.status === "skipped") {
    return json(404, { state: "none", reason: reading.error || "no assessments today", date: ownerDate });
  }
  if (reading.status !== "ready") {
    return json(503, { state: "error", reason: reading.error || reading.status, date: ownerDate });
  }
  if (reading.revealAt.getTime() > Date.now()) {
    return json(425, {
      state: "pending",
      revealAt: reading.revealAt.toISOString(),
      secondsUntil: Math.max(0, Math.round((reading.revealAt.getTime() - Date.now()) / 1000)),
      date: ownerDate,
    });
  }
  if (!reading.extractUrl) {
    return json(503, { state: "error", reason: "no file was stored for this evening", date: ownerDate });
  }

  const chapter = await prisma.libraryChapter.findUnique({
    where: { id: reading.chapterId },
    select: { title: true, wordCount: true, book: { select: { title: true, author: true } } },
  });

  // A strong, cheap freshness handle: the reading id changes daily and the
  // stored object path changes on every re-run of the same evening.
  const etag = `"${reading.id}-${crypto.createHash("sha1").update(reading.extractUrl).digest("hex").slice(0, 12)}"`;

  if (wantsMeta) {
    let questions: string[] = [];
    try { questions = JSON.parse(reading.focusQuestions || "[]"); } catch { /* malformed column must not fail the read */ }
    return json(200, {
      state: "ready",
      id: reading.id,
      date: ownerDate,
      etag,
      readAt: reading.readAt?.toISOString() ?? null,
      chapter: chapter ? { title: chapter.title, wordCount: chapter.wordCount, book: chapter.book.title, author: chapter.book.author } : null,
      rationale: reading.rationale,
      focusQuestions: questions,
    });
  }

  // A client that already holds this exact chapter gets told so rather than
  // re-downloading it — the guard that stops a polling loop on the device from
  // relaunching the reader over an unchanged file.
  if ((req.headers.get("if-none-match") || "").includes(etag)) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag, "Cache-Control": "private, no-store" } });
  }

  // Whatever the evening stored: an EPUB chapter, or the original pages of a
  // PDF-born one (the Boox's article mode reflows those on the device).
  const fileUrl = reading.extractUrl;
  let buffer: Buffer | null = null;
  try {
    buffer = await downloadFile(fileUrl);
  } catch {
    buffer = null;
  }
  const isPdf = /\.pdf(\?|$)/i.test(fileUrl);
  const ext = isPdf ? "pdf" : "epub";
  const mime = isPdf ? "application/pdf" : "application/epub+zip";
  if (!buffer || !buffer.length) return json(503, { state: "error", reason: "the chapter file could not be loaded", date: ownerDate });

  const safe = (s: string) => s.replace(/[/\\?%*:|"<>]/g, "").replace(/\s+/g, " ").trim();
  const name = chapter
    ? `${ownerDate} — ${safe((chapter.book.author.split(",")[0] || chapter.book.author).trim())} — ${safe(chapter.title).slice(0, 80)}.${ext}`
    : `${ownerDate} — chapter.${ext}`;
  // HTTP headers are ByteStrings (ISO-8859-1); the em-dash above would throw
  // "Cannot convert argument to a ByteString" and 500 the download. RFC 5987:
  // ASCII fallback in `filename`, the real name percent-encoded in `filename*`.
  const asciiName = name.replace(/[^\x20-\x7e]/g, "-");
  const utf8Name = encodeURIComponent(name).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
      // Machine-readable freshness for a shell client that reads headers only.
      "X-Chapter-Date": ownerDate,
      "X-Chapter-Id": reading.id,
      ETag: etag,
      "Cache-Control": "private, no-store",
    },
  });
}
