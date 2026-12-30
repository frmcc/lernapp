import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { chemEnabledForUser } from "@/lib/access/chem-access";

export const maxDuration = 60;

/**
 * Translates an item's feedback brief into the UI language (German/English).
 * Called by the feedback modal when the stored brief doesn't match the
 * selected language; the client caches the result in localStorage, so each
 * brief is translated at most once per language.
 *
 * Deliberately NOT billed: reading your own feedback in your language is a
 * goodwill freebie (client caches per language, so it's at most once per
 * brief). To keep that giveaway genuinely negligible it is PINNED to
 * flash-lite — it must NOT run on the user's selected model, which can be
 * 3.1-pro (an unbilled pro call on every translated brief).
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { itemId?: string; logId?: string; target?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { itemId, logId, target } = body;
  if ((!itemId && !logId) || (target !== "german" && target !== "english")) {
    return NextResponse.json({ error: "itemId or logId, and target ('german'|'english') are required" }, { status: 400 });
  }

  // Tenant-scoped lookups — no cross-user probing. Either the item's latest
  // brief or one specific history entry (ReviewLog).
  let feedback: string | null = null;
  if (logId) {
    const log = await prisma.reviewLog.findUnique({
      where: { id: logId },
      select: { userId: true, feedback: true },
    });
    if (!log || log.userId !== session.user.id) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }
    feedback = log.feedback;
  } else if (itemId) {
    const item = await prisma.sRSItem.findUnique({
      where: { id: itemId },
      select: { userId: true, lastFeedback: true },
    });
    if (!item || item.userId !== session.user.id) {
      return NextResponse.json({ error: "SRS item not found" }, { status: 404 });
    }
    feedback = item.lastFeedback;
  }
  if (!feedback) {
    return NextResponse.json({ error: "No feedback stored for this entry." }, { status: 404 });
  }

  if (!process.env.GEMINI_API_KEY) {
    console.error("[translate] GEMINI_API_KEY is not configured");
    return NextResponse.json({ error: "Translation is not available." }, { status: 503 });
  }

  const targetName = target === "german" ? "German" : "English";
  // The model call and its failure modes must be caught: without this, a thrown
  // error (network, upstream failure) became an unhandled 500 with a generic body
  // instead of the intended graceful 502.
  try {
    // Chem-mode briefs (VIP) carry KaTeX/mhchem/SMILES notation the client
    // renders — the translator must copy it byte-for-byte or the tokenizer
    // rejects it (e.g. padded "$ \ce{…} $"). Conditional so the non-VIP
    // prompt stays byte-identical.
    const chemPreserve = (await chemEnabledForUser(session.user.id))
      ? `Copy all LaTeX/KaTeX math verbatim — inline $…$, display $$…$$, \\ce{…}, \\pu{…} — and fenced \`\`\`smiles code blocks exactly as-is (delimiters, spacing and contents unchanged); never translate, reformat or re-space them. `
      : "";
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const res = await generateContentWithRetry(ai, "gemini-3.1-flash-lite", {
      contents: [{ role: "user", parts: [{ text: feedback }] }],
      config: {
        systemInstruction:
          `Translate the following study-feedback brief into ${targetName}. ` +
          `Preserve the exact structure: headings, bullet points, line breaks, PASS/REPEAT keywords and numbers stay as they are. ` +
          chemPreserve +
          `If the text is already entirely in ${targetName}, return it unchanged. Output ONLY the translated text — no preamble.`,
      },
    }, () => {}, "Feedback Translation");

    const translated = (res.text ?? "").trim();
    if (!translated) {
      return NextResponse.json({ error: "Translation failed." }, { status: 502 });
    }
    return NextResponse.json({ translated });
  } catch (e) {
    console.error("[translate] generation failed:", e);
    return NextResponse.json({ error: "Translation failed." }, { status: 502 });
  }
}
