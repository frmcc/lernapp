// Gemini-Abo request translation: a Gemini-API-shaped request becomes one CLI prompt plus attachment
// files, or null when a part cannot be served and the caller falls back to the API. Suite: test:uni.

// ── Request translation ──────────────────────────────────────────────────────

/** The slice of a Gemini-API-shaped request the CLI can serve. Null = parts we
 *  don't translate (audio, File-API URIs) → caller falls back to the API. */
export interface GeminiCliPayload {
  systemInstruction: string;
  prompt: string;
  /** Inline binary attachments, written to temp files and referenced with the
   *  CLI's @path syntax (images and PDFs — the CLI reads both natively). */
  attachments: { data: string; mimeType: string }[];
}

const CLI_ATTACHMENT_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"]);
/** A media type without its parameters. Servers legitimately send
 *  "application/pdf;charset=UTF-8" (the university portal does), and an exact
 *  Set lookup then declares a perfectly ordinary PDF unservable — which, under
 *  the subscriptionOnly grant, fails the whole run instead of falling back. */
export const baseMime = (m: string): string => m.split(";")[0].trim().toLowerCase();
/** RAM ceiling for attachments (~24 MB decoded), kept from the removed Claude provider. */
const CLI_ATTACHMENT_B64_LIMIT = 32_000_000;

type Part = { text?: string; inlineData?: { data?: string; mimeType?: string }; fileData?: unknown };
type Content = string | { role?: string; parts?: Part[] };

export const EXT_BY_MIME: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
};

/** Extract a CLI-servable payload from a Gemini GenerateRequest-shaped object.
 *  Multi-turn contents flatten into one prompt with speaker labels; each
 *  attachment leaves a positional marker so its caption stays tied to it
 *  (the association trick the removed Claude provider used). */
export function toGeminiCliPayload(request: {
  contents?: Content[] | Content;
  config?: { systemInstruction?: unknown };
}): GeminiCliPayload | null {
  const sys = request.config?.systemInstruction;
  const systemInstruction =
    typeof sys === "string"
      ? sys
      : sys && typeof sys === "object" && "parts" in (sys as object)
        ? ((sys as { parts?: Part[] }).parts || []).map((p) => p.text || "").join("\n")
        : "";

  const contents = Array.isArray(request.contents)
    ? request.contents
    : request.contents !== undefined
      ? [request.contents]
      : [];

  const textChunks: string[] = [];
  const attachments: GeminiCliPayload["attachments"] = [];
  const multiTurn = contents.length > 1;

  for (const content of contents) {
    if (typeof content === "string") {
      textChunks.push(content);
      continue;
    }
    const label = multiTurn ? (content.role === "model" ? "ASSISTANT" : "USER") : null;
    const turnTexts: string[] = [];
    for (const part of content.parts || []) {
      if (typeof part.text === "string") {
        turnTexts.push(part.text);
      } else if (part.inlineData?.data && part.inlineData.mimeType && CLI_ATTACHMENT_MIMES.has(baseMime(part.inlineData.mimeType))) {
        attachments.push({ data: part.inlineData.data, mimeType: part.inlineData.mimeType });
        turnTexts.push(`[Attached file: att-${attachments.length}${EXT_BY_MIME[baseMime(part.inlineData.mimeType)] ?? ".bin"}]`);
      } else if (part.inlineData || part.fileData) {
        // Audio and File-API references stay the API's territory.
        return null;
      }
    }
    if (turnTexts.length) {
      textChunks.push(label ? `${label}:\n${turnTexts.join("\n\n")}` : turnTexts.join("\n\n"));
    }
  }

  const prompt = textChunks.join("\n\n");
  if (!prompt.trim() && attachments.length === 0) return null;
  const b64Total = attachments.reduce((n, a) => n + a.data.length, 0);
  if (b64Total > CLI_ATTACHMENT_B64_LIMIT) return null;
  // Attachments are CLI-served by default since 2026-07-31. The open question
  // this gate used to hedge ("does the model actually read an @path file, or
  // does the envelope return OK over an unread attachment?") was measured
  // against 1.1.8 on an authenticated machine, and the answer removed the
  // scary branch: a read that headless mode denies produces an EMPTY response
  // (status SUCCESS, response "", reason only on stderr) — which the empty-
  // response check in runAgy turns into a throw and gemini-retry.ts into the
  // API fallback. The silent-wrong-grade scenario cannot happen; the failure
  // mode is "billed like before". writeCliGuardrails ships the read_file
  // allow-rule agy's own stderr prescribes, so the read is permitted in the
  // ephemeral prod HOME. Residual cost of a still-denied read: one wasted
  // handshake (~18k input tokens of subscription quota, measured) before the
  // fallback — worth watching in the logs, not worth the old always-pay-API
  // default. GEMINI_CLI_ALLOW_ATTACHMENTS=0 restores that old behaviour.
  if (attachments.length && process.env.GEMINI_CLI_ALLOW_ATTACHMENTS === "0") return null;
  return { systemInstruction, prompt, attachments };
}
