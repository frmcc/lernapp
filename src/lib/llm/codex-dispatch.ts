// The ChatGPT subscription for generateContentWithRetry: one step on the Codex CLI, never billed and never handed to a
// paid API; and the check behind „Prüfen“ in Settings. Suite: codex.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db";
import { CodexGenerationError, type CodexFailureKind } from "./codex-errors";
import { codexAllowedForUser, noteCodexOutcome, withCodexSlot, type CodexHome } from "./codex-login";
import { CODEX_MODELS } from "./codex-models";
import { toCodexRequest } from "./codex-payload";
import { resolveCodexModel, runCodex, type CodexRequest, type CodexResult } from "./codex-process";
import type { GenerateRequest, GenerateResponse } from "./gemini-file-transport";
import { toGeminiCliPayload } from "./gemini-cli-payload";
import { queuedMessage } from "./progress-tags";

export interface CodexDispatch {
  modelName: string;
  request: GenerateRequest;
  progressCallback: (message: string) => void;
  stepLabel: string;
  userId?: string;
  throwIfCancelled?: () => Promise<void>;
  language?: string;
  timeoutMin?: number;
}

/** `run` on the model the id means today. A name the plan does not serve (yet) goes to Codex's own default (null) once. */
export async function onCodexModel<T>(home: CodexHome, modelId: string, run: (model: string | null) => Promise<T>): Promise<T> {
  const model = await resolveCodexModel(home, modelId);
  try {
    let res: T;
    try {
      res = await run(model);
    } catch (err) {
      if (!model || !(err instanceof CodexGenerationError) || err.kind !== "model") throw err;
      console.warn(`[Codex] ${model} is not served on this account, running Codex's default model (${err.message})`);
      res = await run(null);
    }
    await noteCodexOutcome(home, null);
    return res;
  } catch (err) {
    if (err instanceof CodexGenerationError && err.kind === "auth") await noteCodexOutcome(home, err.message);
    throw err;
  }
}

const runOn = (home: CodexHome, modelId: string, request: CodexRequest, timeoutMin?: number, announce?: (model: string) => void): Promise<CodexResult> =>
  onCodexModel(home, modelId, (model) => {
    announce?.(model ?? "Codex");
    return runCodex(home, model, request, timeoutMin);
  });

/**
 * Serves one step on the owner's ChatGPT subscription or throws CodexGenerationError. There is no fallback on purpose:
 * who chose this source has perhaps no API key, and if he has one, nothing here may spend it. The team queue retries or
 * lets the task wait by the error's text (codex-errors.ts). A user stop is rethrown as it is.
 */
export async function generateWithCodex(p: CodexDispatch): Promise<{ response: GenerateResponse; served: string; inputTokens: number; outputTokens: number }> {
  const stat = (de: string, en: string) => (p.language === "english" ? en : de);
  if (!(await codexAllowedForUser(p.userId))) throw new CodexGenerationError("plan", "subscription provider not available for this account");
  const payload = toGeminiCliPayload(p.request as Parameters<typeof toGeminiCliPayload>[0]);
  if (!payload) throw new CodexGenerationError("request", "Codex: not CLI-servable (audio, a File-API part or over the 32 MB attachment cap)");
  await p.throwIfCancelled?.();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-in-"));
  try {
    const request = await toCodexRequest(payload, dir);
    const res = (await withCodexSlot({
      throwIfCancelled: p.throwIfCancelled,
      onQueued: () => p.progressCallback(queuedMessage(p.language, null, p.stepLabel)),
    }, async (home) => {
      await p.throwIfCancelled?.();
      return runOn(home, p.modelName, request, p.timeoutMin, (model) =>
        p.progressCallback(stat(`ChatGPT-Abo ${model} (${p.stepLabel})...`, `ChatGPT subscription ${model} (${p.stepLabel})...`)));
    }))!;
    console.log(`[Codex] ${p.stepLabel} served by ${res.served} (${res.inputTokens} in / ${res.outputTokens} out — subscription, not billed)`);
    prisma.tokenUsageLog
      .create({ data: { userId: p.userId!, action: p.stepLabel, model: p.modelName, backend: "codex", inputTokens: res.inputTokens, outputTokens: res.outputTokens, creditsDeducted: 0 } })
      .catch((err: unknown) => console.warn("[Codex] usage log failed:", err instanceof Error ? err.message : err));
    return {
      response: {
        text: res.text,
        candidates: [{ content: { role: "model", parts: [{ text: res.text }] } }],
        usageMetadata: { promptTokenCount: res.inputTokens, candidatesTokenCount: res.outputTokens, thoughtsTokenCount: 0 },
      } as unknown as GenerateResponse,
      served: res.served, inputTokens: res.inputTokens, outputTokens: res.outputTokens,
    };
  } catch (err) {
    if (err instanceof CodexGenerationError) console.warn(`[Codex] ${p.stepLabel} failed (${err.kind}): ${err.message}`);
    throw err;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export type CodexCheck = { ok: true; model: string } | { ok: false; why: CodexFailureKind | "busy"; detail: string };

/** „Prüfen“: one short real call on the recommended model. "busy" = the sign-in is working for the app right now. */
export async function checkCodexLogin(): Promise<CodexCheck> {
  try {
    const res = await withCodexSlot({ noWait: true }, (home) =>
      runOn(home, CODEX_MODELS[0].id, { instructions: "", prompt: "Reply with the word OK.", images: [] }, 2));
    return res ? { ok: true, model: res.served } : { ok: false, why: "busy", detail: "" };
  } catch (err) {
    return { ok: false, why: err instanceof CodexGenerationError ? err.kind : "other", detail: err instanceof Error ? err.message : String(err) };
  }
}
