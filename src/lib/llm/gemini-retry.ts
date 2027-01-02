// generateContentWithRetry: the single entry point of every LLM step — retries, the Gemini-Abo
// and Muse (Meta) dispatch with their API fallback, the ChatGPT-Abo (Codex) without one, and token metering (MODEL_PRICING).
import { GoogleGenAI } from "@google/genai";
import { DEFAULT_MODEL } from "./model-resolution";
import { subscriptionOnlyForUser } from "@/lib/access/access";
import { deductCredits } from "@/lib/billing/metering";
import { GeminiApiKeyError, isKeyRefusal } from "./gemini-api-key";
import { geminiCliAllowedForUser, geminiCliGenerate, type GeminiCliAttempt } from "./gemini-cli-agent";
import { isGeminiCliModel, geminiCliApiFallbackModel } from "./gemini-cli-models";
import { flashFloorFor, type GeminiCliFlashFloor } from "./gemini-cli-catalogue";
import { generateWithCodex } from "./codex-dispatch";
import { isCodexModel } from "./codex-models";
import { serveOnPair, subscriptionPair } from "./subscription-pair";
import { generateWithMuse } from "./muse-dispatch";
import { isMuseModel, MUSE_API_FALLBACK_MODEL } from "./muse-models";
import { toGeminiCliPayload } from "./gemini-cli-payload";
import { logGeminiCliUsage } from "./gemini-cli-process";
import { GeminiCliGenerationError } from "./gemini-cli-runtime";
import { FAILOVER_TEXT_MAX, loginLines } from "./gemini-cli-quota-text";
import { FileUploadError, FileDroppedError, CallTimeoutError, withTimeout, adaptRequestForBackend, assertFilesWereSeen, type GenerateRequest, type GenerateResponse } from "./gemini-file-transport";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { queuedMessage } from "./progress-tags";
import { noteLaneCall } from "./compare-lanes";
import type { LaneCall } from "./compare-models";

/**
 * The app's internal model ids don't all match the Gemini API's model names.
 * "gemini-3.1-pro" is a short id used in the picker/pricing, but the API only
 * knows "gemini-3.1-pro-preview" and returns 404 NOT_FOUND on the short form
 * (verified with a live generateContent probe). So map to the real API name at
 * EVERY generateContent call; the internal id is kept for credit
 * metering/pricing and the UI.
 */
const API_MODEL_ALIASES: Record<string, string> = {
  "gemini-3.1-pro": "gemini-3.1-pro-preview",
};

/** Model ids stored before the Claude provider was removed. Until then its
 *  dispatch block normalised them (`modelName = DEFAULT_MODEL`) on the way to
 *  the fallback; with the block gone a stored `claude-*` pick would be sent to
 *  the Gemini API verbatim and 404 the step. Both save endpoints used to accept
 *  these ids, so real AppConfig.aiModel / stepModels / GlobalConfig rows still
 *  hold them — this is a live data condition, not a hypothetical. */
export function isRetiredSubscriptionModel(model: string): boolean {
  return model.startsWith("claude-");
}
/** Map an internal model id to the name the Gemini API actually accepts. Exported so direct callers (tutor chat stream) match. */
export function apiModelName(modelName: string): string {
  if (isRetiredSubscriptionModel(modelName)) return DEFAULT_MODEL;
  return API_MODEL_ALIASES[modelName] ?? modelName;
}

const MAX_RETRIES = 4;
/**
 * Backoff schedule between attempts. Total worst-case wait ≈ 85s per step.
 * (Kept from the SaaS tuning so the 99% official-path traffic is unchanged.)
 */
const RETRY_DELAYS_MS = [10_000, 25_000, 50_000];

function isTransient(error: Error & { status?: number; cause?: unknown }): boolean {
  if (error instanceof CallTimeoutError) return true;
  // Prefer the structured status when the SDK provides one.
  if (error.status === 503 || error.status === 429) return true;
  if (typeof error.status === "number" && error.status >= 400 && error.status < 500) return false;
  // EVERY 5xx is retryable, not just 503. Gemini's routine
  // {"code":500,"message":"Internal error encountered.","status":"INTERNAL"} —
  // and the 502/504 a proxy emits — used to fall through this function to
  // `false`, so a single blip killed a whole grading or generation run on
  // attempt 1 with no delay and no second try. A 5xx is by definition the
  // server's problem and by definition worth asking again.
  if (typeof error.status === "number" && error.status >= 500) return true;
  const msg = error.message || "";
  // Socket-level drops carry no status at all: undici surfaces them as
  // "terminated"/"other side closed" with the real code on `cause`.
  const causeCode = (error.cause as { code?: string } | undefined)?.code || "";
  if (causeCode === "ECONNRESET" || causeCode === "ECONNREFUSED" || causeCode === "EPIPE" || causeCode === "ETIMEDOUT") return true;
  return (
    msg.includes("503") ||
    msg.includes("500") ||
    msg.includes("502") ||
    msg.includes("504") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("INTERNAL") ||
    msg.includes("Bad Gateway") ||
    msg.includes("Gateway Timeout") ||
    msg.includes("high demand") ||
    msg.includes("quota") ||
    msg.includes("Resource has been exhausted") ||
    msg.includes("fetch failed") ||
    msg.includes("terminated") ||
    msg.includes("ECONNRESET") ||
    msg.includes("timeout")
  );
}

/**
 * Raised instead of falling back to the metered API, for accounts with the
 * `subscriptionOnly` grant. Carries the reason the subscription could not serve
 * the step, because that is the whole diagnostic: quota exhausted, stale token,
 * relay asleep, or a payload the CLI cannot take.
 *
 * The message is German — the UI language — with the technical reason appended
 * in whatever language agy produced it. Both pipelines surface a thrown
 * message to the user as-is, and nothing is persisted before it, so the run is
 * simply retryable once the subscription is reachable again.
 */
export class SubscriptionOnlyError extends Error {
  constructor(stepLabel: string, reason: string) {
    super(`Gemini-Abo konnte "${stepLabel}" nicht bedienen und der API-Fallback ist für dieses Konto abgeschaltet — es wurde nichts berechnet. Grund: ${reason}`);
    this.name = "SubscriptionOnlyError";
  }
}

/** subscriptionOnly's reason for a failed Abo call: its first 200 characters — [P9i2, K2] or, for a failover's
 *  text, every login's line (FAILOVER_TEXT_MAX). With 200, [A weekly quota | B 5-h window] kept A's line alone
 *  and parked the team task until A's weekly reset, 98 h, not B's 2.09 h (the 2026-10-03 probe). */
export function subscriptionFailureReason(msg: string): string {
  return `subscription call failed (${msg.slice(0, loginLines(msg).length >= 2 ? FAILOVER_TEXT_MAX : 200)})`;
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

export async function generateContentWithRetry(
  ai: GoogleGenAI,
  modelName: string,
  request: GenerateRequest,
  progressCallback: (message: string) => void,
  stepLabel: string,
  userId?: string,
  // Called with the credits actually charged for this call, so a caller can sum
  // a whole run's metered spend (used by the grading pipeline to refund a grade
  // that loses the optimistic-lock race — H1).
  onSpend?: (credits: number) => void,
  opts?: {
    /** The pipeline's cancel checker (pipeline-cancel.ts). Checked where this
     *  call actually WAITS — as it acquires the agy session gate, and before
     *  each API attempt — so a fan-out stop lands within one in-flight call
     *  instead of after the whole fan-out (the grading stop took 4+ minutes
     *  when the only checkpoints were between pipeline steps). Throws
     *  PipelineCancelledError, which passes through untouched: never wrapped
     *  as a provider failure, never demoted to the paid API. */
    throwIfCancelled?: () => Promise<void>;
    /** The run's UI language, for the status lines this function pushes into
     *  the progress stream. Those lines are rendered VERBATIM under the
     *  localized step list (the dashboard's generation and grading panels),
     *  so a hardcoded language shows through: they used to be German only, and
     *  an English account watching a retry or an Abo fallback got German text
     *  in the middle of an English page. Absent → German, the previous
     *  behaviour and the app's default. */
    language?: string;
    /** What served the call, with its tokens — once, on success, wherever the
     *  comparison lane is told (noteLaneCall): Muse, the Abo, the API. The
     *  team engine records it on its task (served model, provider, login). */
    onServed?: (call: LaneCall & { inputTokens?: number; outputTokens?: number }) => void;
    /** Abo only: agy's --print-timeout and backstop in minutes (the team
     *  engine's task deadline). Absent → the 30-minute default. */
    timeoutMin?: number;
    /** Abo only: try this login last (the team engine's retry after a
     *  timeout on it). */
    avoidLogin?: string;
    /** Abo only: no fresh-session retry after a timeout — the team queue
     *  retries the task itself, on another login, within its own deadline. */
    noTimeoutRetry?: boolean;
    /** Abo flash only, passed only by the team engine (`src/lib/team/team-exec.ts`):
     *  the lowest flash base the call may serve, e.g. "gemini-3.8-flash". An older
     *  pick, env pin or catalogue answer is raised to it (logged), a catalogue
     *  miss dispatches it, the demotion bench is ignored and nothing is demoted,
     *  there is no ladder to the pinned base and no API fallback: a failure
     *  throws for the caller's retry (gemini-cli-catalogue.ts › GeminiCliFloorError).
     *  A pro id, the API and Muse ignore it; v1 and the ladder never pass it. */
    flashFloor?: GeminiCliFlashFloor;
    /** The caller chose between the two subscriptions itself (a lane of the team queue): start with this model's. */
    keepSide?: boolean;
    /** Set by this function on the calls it makes for „Beide Abos“ (subscription-pair.ts): this subscription or a failure. */
    paired?: boolean;
  },
): Promise<GenerateResponse> {
  /** Pick the status line for this run's language (see opts.language). */
  const stat = (de: string, en: string) => (opts?.language === "english" ? en : de);
  /** A call has been served: the comparison lane and the caller hear the same thing. */
  const served = (call: LaneCall, inputTokens?: number, outputTokens?: number) => {
    noteLaneCall(call);
    opts?.onServed?.({ ...call, inputTokens, outputTokens });
  };
  /** Gemini's usage split, summed the way metering bills it (thoughts at the output rate). */
  const tokensOf = (res: GenerateResponse): [number, number] => [
    res.usageMetadata?.promptTokenCount || 0,
    (res.usageMetadata?.candidatesTokenCount || 0) + (res.usageMetadata?.thoughtsTokenCount || 0),
  ];

  // A retired `claude-*` id — still live in AppConfig.aiModel / stepModels /
  // GlobalConfig rows, see isRetiredSubscriptionModel — is SERVED as
  // DEFAULT_MODEL by apiModelName() at the request. Metering, however, read the
  // raw stored id: MODEL_PRICING has no `claude-*` key, so creditsFor fell
  // through to FALLBACK_PRICING ($4/$18) for a call Gemini Flash actually
  // served — roughly a 2.5x overcharge, and a TokenUsageLog row naming a model
  // that never ran. Normalise ONCE, here, so the request and the bill agree.
  // Deliberately NOT `apiModelName(modelName)`: that also maps
  // `gemini-3.1-pro` to the unpriced `-preview` name and would recreate the
  // very split it is fixing.
  if (isRetiredSubscriptionModel(modelName)) modelName = DEFAULT_MODEL;
  // What the step asked for, before any fallback rewrites `modelName`: a comparison
  // lane records it next to what actually served (noteLaneCall, a no-op outside one).
  const requested = modelName;
  // ── Muse dispatch (Meta Model API, third provider). A `muse-*` model is
  // served by Meta at the pinned effort and metered like the API. Whenever Meta
  // cannot serve the step — no key, an attachment it cannot read, a failed call
  // — the Gemini API below takes over on the Pro tier: degrade billing, not
  // quality. `subscriptionOnly` does not apply; it only removes the Abo fallback.
  if (isMuseModel(modelName)) {
    const museRes = await generateWithMuse({
      modelName, request, progressCallback, stepLabel, userId, onSpend,
      throwIfCancelled: opts?.throwIfCancelled, language: opts?.language,
    });
    if (museRes) {
      served({ step: stepLabel, requested, served: modelName, provider: "muse" }, ...tokensOf(museRes));
      return museRes;
    }
    modelName = MUSE_API_FALLBACK_MODEL;
  }
  // ── Both subscriptions in turn: one of them serves, the other takes over, no API does (subscription-pair.ts).
  if (!opts?.paired && userId && (isCodexModel(modelName) || isGeminiCliModel(modelName))) {
    const pair = await subscriptionPair(userId);
    if (pair) {
      return serveOnPair(pair, { userId, modelName, keepSide: opts?.keepSide, stepLabel }, (model) =>
        generateContentWithRetry(ai, model, request, progressCallback, stepLabel, userId, onSpend, { ...opts, paired: true, noTimeoutRetry: true }));
    }
  }
  // ── Codex dispatch (the owner's ChatGPT subscription, codex-dispatch.ts): it serves the step or throws; nothing below
  // may take over, so choosing this source never bills an API.
  if (isCodexModel(modelName)) {
    const res = await generateWithCodex({ modelName, request, progressCallback, stepLabel, userId, throwIfCancelled: opts?.throwIfCancelled, language: opts?.language, timeoutMin: opts?.timeoutMin });
    served({ step: stepLabel, requested, served: res.served, provider: "codex" }, res.inputTokens, res.outputTokens);
    return res.response;
  }
  // ── Gemini-CLI dispatch (personal Google AI subscription, second provider)
  // A `gemini-cli-*` model routes through the owner's Gemini CLI OAuth login
  // IF the calling user is allowlisted (server-side gate). Any failure — daily
  // quota exhausted, expired creds, the CLI's project-routing 429s, an
  // unservable payload (audio/File-API) — falls back to the underlying API
  // alias so a run never dies on the subscription provider. These calls are
  // NOT metered: they spend the owner's subscription.
  //
  // …UNLESS the account carries the `subscriptionOnly` grant, which removes
  // that fallback: the step then FAILS rather than being billed. Resolved once
  // per call from a 60s cache, and only ever true for an account on
  // GEMINI_SUBSCRIPTION_EMAILS (access.ts), so this cannot brick an account
  // that never had the subscription to begin with.
  if (isGeminiCliModel(modelName)) {
    const subscriptionOnly = opts?.paired || (await subscriptionOnlyForUser(userId));
    const floor = flashFloorFor(modelName, opts?.flashFloor);
    /** No fallback: end the run here, naming the reason the subscription could
     *  not serve this step. Loud and free beats silent and billed — that is the
     *  whole point of the grant. */
    const refuseFallback = (reason: string): never => {
      console.warn(`[GeminiCLI] ${stepLabel}: ${reason} — API fallback is OFF for this account, failing the step`);
      throw new SubscriptionOnlyError(stepLabel, reason);
    };
    if (userId && (await geminiCliAllowedForUser(userId))) {
      const payload = toGeminiCliPayload(request as Parameters<typeof toGeminiCliPayload>[0]);
      if (payload) {
        try {
          // Both lines name the selection agy is actually given — for a
          // floating alias that is the CATALOGUE's answer, not the stored id
          // and not the sync fallback (which read "3.6" while 3.7 dispatched).
          // The progress message is the ONE surface that can be trusted about
          // a subscription call — the usage ledger cannot (a demoted call is
          // metered under the fallback model). Pushed per ATTEMPT: with more
          // than one Abo login (gemini-cli-logins.ts) the line also names the
          // Google account, and a failover to the next login gets a line of its
          // own. With the deployment's own login alone it reads as it always did.
          let selection = "";
          let lastAttempt: GeminiCliAttempt | null = null;
          let queued = false;
          const announce = (attempt: GeminiCliAttempt) => {
            selection = attempt.selection;
            lastAttempt = attempt;
            const what = `${attempt.selection.replace(/^gemini-/, "")}${attempt.login ? ` · ${attempt.login}` : ""}`;
            progressCallback(stat(`Gemini-Abo ${what} (${stepLabel})...`, `Gemini subscription ${what} (${stepLabel})...`));
          };
          // The login's gate is busy (another session on that account): the
          // task queue shows this call as WAITING, and the announce line
          // returns the moment it runs. See progress-tags.ts for the
          // convention the client reads.
          const gateHooks = {
            onQueued: (login: string | null) => {
              queued = true;
              progressCallback(queuedMessage(opts?.language, login, stepLabel));
            },
            onStarted: () => {
              if (queued && lastAttempt) {
                queued = false;
                announce(lastAttempt);
              }
            },
          };
          // One fresh-session retry on a TIMEOUT, subscriptionOnly accounts
          // only. With sessions gated per login (withAgySessionGate, one at a
          // time by default) a timeout is a freak parked session, and a fresh
          // one is near-certain to serve —
          // whereas for a billed account the instant API fallback below is the
          // better deal than risking another 30-min wait. Timeouts only: any
          // other error (quota, auth, refusal) would just fail again. With more
          // than one login the fresh session is on ANOTHER account: the one
          // whose session just parked is the last place to try again. Not when
          // the caller retries itself (opts.noTimeoutRetry — the team queue,
          // whose task deadline a second wait here would overrun).
          const cli = { userId, timeoutMin: opts?.timeoutMin, flashFloor: floor };
          const res = await geminiCliGenerate(modelName, payload, opts?.throwIfCancelled, { onAttempt: announce, ...gateHooks, ...cli, avoidLogin: opts?.avoidLogin }).catch((err: unknown) => {
            const m = err instanceof Error ? err.message : String(err);
            if (err instanceof PipelineCancelledError || !subscriptionOnly || opts?.noTimeoutRetry || !/timed out/i.test(m)) throw err;
            console.warn(`[GeminiCLI] ${stepLabel} timed out — retrying once in a fresh session (subscriptionOnly, no fallback available)`);
            progressCallback(stat(`Gemini-Abo reagierte nicht (${stepLabel}) — neue Sitzung, zweiter Versuch...`, `The Gemini subscription did not respond (${stepLabel}) — new session, second attempt...`));
            return geminiCliGenerate(modelName, payload, opts?.throwIfCancelled, {
              // A single-login retry stays as quiet as it always was.
              onAttempt: (attempt) => (attempt.login ? announce(attempt) : void (selection = attempt.selection)),
              ...gateHooks,
              ...cli,
              avoidLogin: err instanceof GeminiCliGenerationError ? err.loginId : undefined,
            });
          });
          console.log(`[GeminiCLI] ${stepLabel} served by ${res.servedModel ?? selection}${res.login ? ` via ${res.login}` : ""} (${res.inputTokens} in / ${res.outputTokens} out — subscription, not billed)`);
          logGeminiCliUsage(userId, stepLabel, modelName, res.inputTokens, res.outputTokens);
          served({ step: stepLabel, requested, served: res.servedModel ?? selection, provider: "abo", ...(res.login ? { login: res.login } : {}) }, res.inputTokens, res.outputTokens);
          return {
            text: res.text,
            candidates: [{ content: { role: "model", parts: [{ text: res.text }] } }],
            usageMetadata: { promptTokenCount: res.inputTokens, candidatesTokenCount: res.outputTokens, thoughtsTokenCount: 0 },
          } as unknown as GenerateResponse;
        } catch (err) {
          // A user stop is not a provider failure: it must neither be wrapped
          // as SubscriptionOnlyError nor demoted to the (billed) API path.
          if (err instanceof PipelineCancelledError) throw err;
          const msg = err instanceof Error ? err.message : String(err);
          if (subscriptionOnly) refuseFallback(subscriptionFailureReason(msg));
          // The API's floating flash is no promise of the floor: fail, the caller retries.
          if (floor) {
            console.warn(`[GeminiCLI] ${stepLabel} failed (${msg.slice(0, 200)}) — no API fallback under the flash floor ${floor}, the caller retries`);
            throw err;
          }
          console.warn(`[GeminiCLI] ${stepLabel} failed (${msg.slice(0, 200)}) — falling back to the Gemini API`);
          progressCallback(stat(`Gemini-Abo nicht verfügbar — API übernimmt (${stepLabel})...`, `Gemini subscription unavailable — the API takes over (${stepLabel})...`));
        }
      } else {
        // Reasons toGeminiCliPayload declines: audio / File-API parts, an
        // oversized payload, or ANY attachment — headless agy only gets a
        // @path mention and may never read the file, so images and PDFs are
        // served by the API, whose inlineData delivery is guaranteed.
        if (subscriptionOnly) refuseFallback("payload not CLI-servable (audio / File-API part / over the 32 MB attachment cap)");
        console.warn(`[GeminiCLI] ${stepLabel}: payload not CLI-servable (attachment/audio/File-API/too large) — serving via the API`);
        progressCallback(stat(`Gemini-Abo kann diesen Anhang nicht lesen — API übernimmt (${stepLabel})...`, `The Gemini subscription cannot read this attachment — the API takes over (${stepLabel})...`));
      }
    } else {
      // Granting subscriptionOnly to someone the CLI provider will not serve is
      // the one way to make this grant destructive, so access.ts already AND-s
      // it with `subscriptionProvider` (the own-models grant AND
      // GEMINI_SUBSCRIPTION_EMAILS). This branch is what remains: the account
      // passes that predicate, but the provider itself is unconfigured (no
      // token, no relay, no local login) — a deployment problem, and the
      // owner asked not to paper over it with spend.
      if (subscriptionOnly) refuseFallback("subscription provider not available for this account (allowlist or credentials)");
      console.warn(`[GeminiCLI] ${stepLabel}: user not allowlisted for subscription models — serving via the API`);
      progressCallback(stat(`Gemini-Abo nicht freigeschaltet — API übernimmt (${stepLabel})...`, `Gemini subscription not enabled — the API takes over (${stepLabel})...`));
    }
    // Continue below on the normal API path with the SAME model tier the user
    // picked (Antigravity slugs are not API ids — map pro→pro, flash→flash),
    // not the app default: the fallback should degrade billing, not quality.
    modelName = geminiCliApiFallbackModel(modelName);
  }

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    // Before the attempt, not inside its try: a stop must read as a stop, and
    // this is what turns a fan-out's 10–50 s backoff sleeps into checkpoints.
    await opts?.throwIfCancelled?.();
    try {
      const callOfficial = async (): Promise<GenerateResponse> => {
        // Native Gemini: no base64 toggle — sizable files always go through the
        // official File API; only small parts (scribbles) stay inline.
        const adapted = await adaptRequestForBackend(ai, "official", request, "file_api", progressCallback, stepLabel, opts?.language);
        // `degraded` collects "the file could not travel the way it should have"
        // notes. It was assembled and then never read by anyone, so an upload
        // that silently fell back to inline was invisible to the person
        // watching the run. Say it, in the run's language.
        for (const note of adapted.degraded) progressCallback(`${note} (${stepLabel})`);
        const res = await withTimeout(
          (signal) => ai.models.generateContent({ model: apiModelName(modelName), ...adapted.request, config: { ...adapted.request.config, abortSignal: signal } }),
          stepLabel
        );
        assertFilesWereSeen(res, adapted, "official", stepLabel);
        return res;
      };

      const response = await callOfficial();

      // Credit metering — exactly once per successful
      // generateContentWithRetry.
      if (userId && response.usageMetadata) {
        const charged = await deductCredits(
          userId,
          stepLabel,
          response.usageMetadata.promptTokenCount || 0,
          // Bill reasoning ("thinking") tokens too — Gemini charges thoughts at
          // the output rate and reports them in a SEPARATE field (M6).
          (response.usageMetadata.candidatesTokenCount || 0) + (response.usageMetadata.thoughtsTokenCount || 0),
          modelName,
          "official"
        );
        if (onSpend) onSpend(charged);
      }

      served({ step: stepLabel, requested, served: modelName, provider: "api" }, ...tokensOf(response));
      return response;
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      // A dropped/failed file is NOT transient — retrying the identical request
      // would drop it again. Surface it immediately.
      if (error instanceof FileDroppedError || error instanceof FileUploadError) {
        // An upload refused for its key says so by the key's name, or the reader would look for a broken file.
        throw isKeyRefusal(error) ? new GeminiApiKeyError("refused") : error;
      }
      // No key, or one Google refuses: nothing a retry could change (gemini-api-key.ts).
      if (error instanceof GeminiApiKeyError) throw error;
      if (isKeyRefusal(error)) throw new GeminiApiKeyError("refused");
      if (attempt === MAX_RETRIES || !isTransient(error)) {
        throw error;
      }
      const m = error.message || "";
      // The reason is part of the user-visible status line below, so it follows
      // the run's language too — interpolating a German literal into the English
      // sentence produced exactly the half-translated line `opts.language` exists
      // to prevent. `reasonDe` keeps the server log German, as it has always been.
      const [reasonDe, reason] =
        error.status === 429 || /quota|Resource has been exhausted/i.test(m)
          ? ["Rate-Limit / Kontingent", stat("Rate-Limit / Kontingent", "Rate limit / quota")]
          : /fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|network/i.test(m)
          ? ["Netzwerk-/Verbindungsfehler", stat("Netzwerk-/Verbindungsfehler", "Network / connection error")]
          : /timeout|ETIMEDOUT/i.test(m)
          ? ["Zeitüberschreitung", stat("Zeitüberschreitung", "Timeout")]
          : ["Hohe Auslastung", stat("Hohe Auslastung", "High load")];
      console.warn(`[Gemini Retry] ${stepLabel} Versuch ${attempt}/${MAX_RETRIES} fehlgeschlagen — ${reasonDe} (status=${error.status ?? "n/a"}): ${m}`);
      const delayMs = RETRY_DELAYS_MS[attempt - 1] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
      progressCallback(stat(`${reason} (${stepLabel}). Neuer Versuch in ${Math.round(delayMs / 1000)}s (Versuch ${attempt}/${MAX_RETRIES})...`, `${reason} (${stepLabel}). Retrying in ${Math.round(delayMs / 1000)}s (attempt ${attempt}/${MAX_RETRIES})...`));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error("Unreachable");
}
