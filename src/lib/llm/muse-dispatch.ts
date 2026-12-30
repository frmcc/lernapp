// Muse dispatch for generateContentWithRetry: a Meta call (one retry on a transient error), metered like the Gemini
// API; returns null whenever Meta cannot serve the step, so the caller falls back to Gemini. Suite: test:muse.
import { deductCredits } from "@/lib/billing/metering";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import type { GenerateRequest, GenerateResponse } from "./gemini-file-transport";
import { MuseApiError, museApiKey, museGenerate, toMusePayload, type MuseResult } from "./muse-api";
import { MUSE_API_FALLBACK_MODEL, MUSE_EFFORT, MUSE_MODELS } from "./muse-models";

/** Attempts on Meta before the Gemini API takes over — two, not the API path's four:
 *  the fallback works and is paid for anyway, and a Contributor team that is rate
 *  limited (100 requests per minute per team) is better relieved than hammered. */
const MUSE_ATTEMPTS = 2;
/** Wait before the retry when Meta sends no Retry-After; a Retry-After counts up to the cap. */
const MUSE_RETRY_DELAY_MS = 10_000;
const MUSE_RETRY_MAX_MS = 30_000;

export interface MuseDispatch {
  modelName: string;
  request: GenerateRequest;
  progressCallback: (message: string) => void;
  stepLabel: string;
  userId?: string;
  onSpend?: (credits: number) => void;
  throwIfCancelled?: () => Promise<void>;
  language?: string;
}

/** The dispatcher's response shape. Callers read `.text`; the usage mirrors Gemini's
 *  split (thoughts apart from the visible answer) for anything that sums it. */
function asGenerateResponse(r: MuseResult): GenerateResponse {
  return {
    text: r.text,
    candidates: [{ content: { role: "model", parts: [{ text: r.text }] } }],
    usageMetadata: {
      promptTokenCount: r.inputTokens,
      candidatesTokenCount: Math.max(0, r.outputTokens - r.reasoningTokens),
      thoughtsTokenCount: r.reasoningTokens,
      cachedContentTokenCount: r.cachedTokens,
    },
  } as unknown as GenerateResponse;
}

/**
 * Serve one step on Muse. Returns the response, or null when the step must go to the
 * Gemini API instead — no key configured, a request Muse cannot take (audio, a File-API
 * part, a PDF over 100 pages, an untranslated config field), or a call that failed
 * (after one retry when the error was transient). Every null says why, once in the log
 * (`[Muse] …`) and once in the run's progress stream. A user stop is rethrown as is.
 */
export async function generateWithMuse(p: MuseDispatch): Promise<GenerateResponse | null> {
  const stat = (de: string, en: string) => (p.language === "english" ? en : de);
  const label = MUSE_MODELS.find((m) => m.id === p.modelName)?.label ?? `${p.modelName} · ${MUSE_EFFORT}`;
  const decline = (why: string, de: string, en: string): null => {
    console.warn(`[Muse] ${p.stepLabel}: ${why} — serving via the Gemini API (${MUSE_API_FALLBACK_MODEL})`);
    p.progressCallback(stat(`${de} — Gemini übernimmt (${p.stepLabel})...`, `${en} — Gemini takes over (${p.stepLabel})...`));
    return null;
  };

  if (!museApiKey()) return decline("META_MODEL_API_KEY is not set", "Muse ist nicht eingerichtet", "Muse is not set up");
  const built = await toMusePayload(p.request as Parameters<typeof toMusePayload>[0]);
  if (!built.ok) return decline(`request not Muse-servable: ${built.reason}`, "Muse kann diese Anfrage nicht bedienen", "Muse cannot serve this request");

  for (let attempt = 1; ; attempt++) {
    await p.throwIfCancelled?.();
    p.progressCallback(stat(`${label} über die Meta-API (${p.stepLabel})...`, `${label} via the Meta API (${p.stepLabel})...`));
    let res: MuseResult;
    try {
      res = await museGenerate(p.modelName, built.payload, { checkCancelled: p.throwIfCancelled });
    } catch (err) {
      if (err instanceof PipelineCancelledError) throw err;
      const msg = (err instanceof Error ? err.message : String(err)).slice(0, 240);
      const museErr = err instanceof MuseApiError ? err : null;
      if (!museErr?.retryable || attempt >= MUSE_ATTEMPTS) return decline(`failed (${msg})`, "Muse nicht verfügbar", "Muse unavailable");
      const waitMs = Math.min(museErr.retryAfterMs ?? MUSE_RETRY_DELAY_MS, MUSE_RETRY_MAX_MS);
      const s = Math.round(waitMs / 1000);
      console.warn(`[Muse] ${p.stepLabel} attempt ${attempt}/${MUSE_ATTEMPTS} failed (${msg}) — retrying in ${s}s`);
      p.progressCallback(stat(`Muse: vorübergehender Fehler (${p.stepLabel}) — neuer Versuch in ${s}s...`, `Muse: transient error (${p.stepLabel}) — retrying in ${s}s...`));
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }
    // Metered like the Gemini API, at the Muse rate in MODEL_PRICING. Meta's
    // output_tokens already CONTAINS the reasoning tokens, so they are not added a
    // second time — unlike Gemini, which reports thoughts in a separate field.
    if (p.userId) {
      const charged = await deductCredits(p.userId, p.stepLabel, res.inputTokens, res.outputTokens, p.modelName, "meta");
      p.onSpend?.(charged);
    }
    console.log(`[Muse] ${p.stepLabel} served by ${res.servedModel} · effort ${MUSE_EFFORT} (${res.inputTokens} in / ${res.outputTokens} out, ${res.reasoningTokens} reasoning — billed)`);
    if (!res.inputTokens && !res.outputTokens) console.warn(`[Muse] ${p.stepLabel}: the API reported no usage — nothing was billed for this call`);
    return asGenerateResponse(res);
  }
}
