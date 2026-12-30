export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import type {
  ConceptImageAction,
  ConceptImageActionResult,
  ConceptImagesResponse,
} from "@/lib/concepts/concept-image-contract";
import {
  armConceptImage,
  deleteConceptImage,
  imageSettings,
  needsImageSweep,
  readConceptImages,
  regenerateConceptImage,
  retryConceptImage,
} from "@/lib/concepts/concept-image-store";
import { geminiCliAllowedForUser } from "@/lib/llm/gemini-cli-agent";
import { deleteFile } from "@/lib/platform/blob-storage";
import { sweepConceptImages } from "@/lib/quiz/concept-image-sweep";

const NO_STORE = { "Cache-Control": "private, no-store" };
const ID_MAX = 100;
const SHAPE = 'Expected {action:"create"|"regenerate", conceptId} | {action:"retry"|"delete", id}';

/**
 * Konzept-Lernen × Merkbilder (docs/concepts-merkbild.md):
 *
 *   GET                                    → ConceptImagesResponse (`enabled`, conceptId → view, `pollMs`)
 *   POST {action:"create", conceptId}      → arm 1 Merkbild for this concept (personal Gemini-Abo only)
 *   POST {action:"regenerate", conceptId}  → queue a fresh Merkbild for this concept (personal Gemini-Abo only)
 *   POST {action:"retry", id}              → re-queue a failed or deferred Merkbild row (personal Gemini-Abo only)
 *   POST {action:"delete", id}             → delete a stored Merkbild row and remove its blob
 *
 * Session (401), `concepts` grant (403), engine "team" (409). Generation actions additionally require
 * `access.subscriptionProvider`, `geminiCliAllowedForUser` and the subscription as the AI source (403 `reason:"no_abo"`).
 * With „Merkbilder“ off (`› imageSettings`) the GET lists none and the generation actions answer 403 `reason:"off"`.
 */
async function gate(): Promise<{ userId: string; abo: boolean; shown: boolean } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "concepts" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  const { shown, made } = await imageSettings(userId);
  const abo = made && access.subscriptionProvider && (await geminiCliAllowedForUser(userId));
  return { userId, abo, shown };
}

const isId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= ID_MAX;

function actionOf(body: unknown): ConceptImageAction | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (b.action === "create" || b.action === "regenerate") {
    return isId(b.conceptId) ? { action: b.action, conceptId: b.conceptId } : null;
  }
  if (b.action === "retry" || b.action === "delete") {
    return isId(b.id) ? { action: b.action, id: b.id } : null;
  }
  return null;
}

export async function GET() {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  if (!g.shown) return NextResponse.json({ enabled: false, images: {}, pollMs: null } satisfies ConceptImagesResponse, { headers: NO_STORE });
  try {
    const now = new Date();
    const view = await readConceptImages(g.userId, g.abo, now);
    if (g.abo && (await needsImageSweep(g.userId, now).catch(() => false))) {
      after(() => sweepConceptImages(g.userId));
    }
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/images] read failed:", err);
    return NextResponse.json({ error: "Failed to read memory images" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const action = actionOf(await req.json().catch(() => null));
  if (!action) return NextResponse.json({ error: SHAPE }, { status: 400 });

  try {
    if (action.action === "delete") {
      const res = await deleteConceptImage(g.userId, action.id);
      if (!res.deleted) {
        return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
      }
      if (res.imageFile) {
        const url = res.imageFile;
        after(() => deleteFile(url).catch((e) => console.warn("[concepts/images] blob delete failed:", e)));
      }
      return NextResponse.json({ deleted: true }, { headers: NO_STORE });
    }

    if (!g.abo) {
      return NextResponse.json(
        { armed: 0, reason: g.shown ? "no_abo" : "off" } satisfies ConceptImageActionResult,
        { status: 403, headers: NO_STORE },
      );
    }

    let result: ConceptImageActionResult;
    if (action.action === "retry") {
      if (!(await retryConceptImage(g.userId, action.id))) {
        return NextResponse.json(
          { armed: 0, reason: "not_found" } satisfies ConceptImageActionResult,
          { status: 404, headers: NO_STORE },
        );
      }
      result = { armed: 1 };
    } else if (action.action === "regenerate") {
      result = await regenerateConceptImage(g.userId, action.conceptId);
    } else {
      result = await armConceptImage(g.userId, action.conceptId);
    }

    if (result.armed <= 0) {
      return NextResponse.json(
        { armed: 0, reason: result.reason ?? "not_found" } satisfies ConceptImageActionResult,
        { status: 409, headers: NO_STORE },
      );
    }

    after(() => sweepConceptImages(g.userId));
    return NextResponse.json({ armed: result.armed } satisfies ConceptImageActionResult, { status: 202, headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/images] action failed:", err);
    return NextResponse.json({ error: "Failed to update memory image" }, { status: 500 });
  }
}
