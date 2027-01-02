// Can the app reach an AI right now? (aiMissing: the routes' check before anything is read or queued) — the server half
// of Settings › „KI“ (ai-source.ts). Suite: apikey.
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { aiChoiceOf, type AiChoice, type AiSource } from "./ai-source";
import { codexAllowedForUser, hasCodexLogin } from "./codex-login";
import { hasGeminiApiKey } from "./gemini-api-key";
import { geminiCliAllowedForUser, geminiCliConfigured } from "./gemini-cli-agent";
import { geminiCliLoginPool } from "./gemini-cli-logins";
import { resolveStepModels } from "./model-resolution";

/** Is a source ready to serve this account: a Google or ChatGPT login it may use, or an API key? */
export async function sourceReady(userId: string, source: AiSource): Promise<boolean> {
  if (source === "api") return hasGeminiApiKey();
  if (source === "codex") return (await codexAllowedForUser(userId)) && (await hasCodexLogin());
  if (!(await geminiCliAllowedForUser(userId))) return false;
  return (await geminiCliLoginPool(geminiCliConfigured(), userId)).length > 0;
}

const MISSING: Record<AiChoice, { de: string; en: string }> = {
  abo: {
    de: "Es ist noch kein Google-Konto angemeldet. Öffne die Einstellungen, Reiter „KI“, und melde dort dein Google-Konto an.",
    en: "No Google account is signed in yet. Open Settings, tab “AI”, and sign in with your Google account there.",
  },
  codex: {
    de: "Es ist noch kein ChatGPT-Konto angemeldet. Öffne die Einstellungen, Reiter „KI“, und melde dort dein ChatGPT-Konto an.",
    en: "No ChatGPT account is signed in yet. Open Settings, tab “AI”, and sign in with your ChatGPT account there.",
  },
  both: {
    de: "Es ist weder ein Google- noch ein ChatGPT-Konto angemeldet. Öffne die Einstellungen, Reiter „KI“, und melde dort eines an.",
    en: "Neither a Google nor a ChatGPT account is signed in. Open Settings, tab “AI”, and sign one in there.",
  },
  api: {
    de: "Es ist noch kein API-Schlüssel hinterlegt. Öffne die Einstellungen, Reiter „KI“, und trag ihn dort ein.",
    en: "No API key is stored yet. Open Settings, tab “AI”, and enter it there.",
  },
};

/** What to tell him, in his language, when the source he chose has nothing to run on; null = it can start. */
export async function aiMissing(userId: string): Promise<string | null> {
  // A dev server on scripted replies calls no model (src/lib/team/team-fake.ts).
  if (process.env.CONCEPT_TEAM_FAKE_FILE && process.env.NODE_ENV !== "production") return null;
  const [access, config] = await Promise.all([
    accessForUser(userId),
    prisma.appConfig.findUnique({ where: { userId }, select: { aiModel: true, aiPairModel: true, stepModels: true, modelOverride: true, language: true } }),
  ]);
  const source = aiChoiceOf({ aiModel: (await resolveStepModels(access.selfModels, config)).defaultModel, aiPairModel: config?.aiPairModel });
  // Of two subscriptions one is enough to start: it serves alone until the other is there.
  const ready = source === "both" ? (await sourceReady(userId, "abo")) || (await sourceReady(userId, "codex")) : await sourceReady(userId, source);
  if (ready) return null;
  return config?.language === "english" ? MISSING[source].en : MISSING[source].de;
}
