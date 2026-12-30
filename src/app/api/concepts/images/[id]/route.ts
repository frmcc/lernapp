export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { storedImageOf } from "@/lib/concepts/concept-image-store";
import { detectImageMime } from "@/lib/llm/gemini-cli-image";
import { downloadFile } from "@/lib/platform/blob-storage";

const ID_MAX = 100;
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

function isMissingBlob(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 404 || code === "ENOENT";
}

/**
 * Serves one stored Merkbild of the signed-in user through the app (never exposes a bucket URL).
 * Session (401), `concepts` grant (403), tenant-scoped `storedImageOf` (404), strict image magic-byte
 * and MIME verification, `X-Content-Type-Options: nosniff`, sandbox CSP, private cache (`?v=<rev>`
 * busts browser cache on regeneration). Read-only: never starts a sweep.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "concepts" }, { status: 403 });

  const { id } = await params;
  if (!id || id.length > ID_MAX) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const stored = await storedImageOf(userId, id);
  if (!stored) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let bytes: Buffer;
  try {
    bytes = await downloadFile(stored.file);
  } catch (err) {
    if (isMissingBlob(err)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    console.error(`[concepts/images/${id}] storage read failed:`, err);
    return NextResponse.json({ error: "Image unavailable" }, { status: 502 });
  }

  const detected = detectImageMime(bytes);
  const mime = detected && ALLOWED_MIMES.has(detected)
    ? detected
    : ALLOWED_MIMES.has(stored.mimeType)
      ? stored.mimeType
      : null;
  if (!mime || !detected) {
    return NextResponse.json({ error: "Invalid image data" }, { status: 502 });
  }

  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
