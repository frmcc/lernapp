// The paid Gemini API key: entered in Settings › „KI“, sealed in GlobalConfig.geminiApiKeyEnc, read by every client
// the app builds (geminiClient). Route: api/admin/ai. Server only. Suite: apikey.
import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/platform/uni-crypto";

/**
 * One key per installation, beside the Google logins of the subscription: this app has one owner. The key goes IN and
 * never comes back OUT — the route answers whether one is stored, the server hands it to Google and to nobody else, and
 * no log line or error text carries it. An environment `GEMINI_API_KEY` still serves where none is stored (scripts, a dev
 * server); the stored one wins, so what Settings shows is what runs.
 */

const GLOBAL_ID = "global";
/** Its own key domain: a sealed API key never opens as a login token or a password (uni-crypto.ts › DOMAIN). */
const KEY_DOMAIN = "gemini-api-key";
/** How long the check waits for Google. */
const CHECK_TIMEOUT_MS = 12_000;

/** No usable key for a call on the paid API: none stored, or Google refused the stored one. The team queue lets the task
 *  wait (`src/lib/concepts/concept-team-policy.ts › NAME_CLASS`), so nothing is lost until a key is there. */
export class GeminiApiKeyError extends Error {
  constructor(public readonly reason: "missing" | "refused") {
    super(reason === "missing"
      ? "Kein API-Schlüssel hinterlegt — trag ihn in den Einstellungen unter „KI“ ein."
      : "Google lehnt den hinterlegten API-Schlüssel ab — prüf ihn in den Einstellungen unter „KI“.");
    this.name = "GeminiApiKeyError";
  }
}

/** Is this Google's answer to a wrong, deleted or expired key? */
export function isKeyRefusal(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err ?? "");
  return /API_KEY_INVALID|API key not valid|API key expired|API_KEY_SERVICE_BLOCKED|reported as leaked/i.test(text);
}

/** The key as it is typed or pasted: trimmed, one line of visible characters. The shape is Google's to judge. */
export function normalizeApiKey(raw: unknown): { ok: true; key: string } | { ok: false; reason: "empty" | "shape" } {
  const key = typeof raw === "string" ? raw.trim() : "";
  if (!key) return { ok: false, reason: "empty" };
  if (key.length < 20 || key.length > 400 || !/^[\x21-\x7e]+$/.test(key)) return { ok: false, reason: "shape" };
  return { ok: true, key };
}

export interface GeminiApiKeyView {
  /** Where the key a call would use comes from; null = there is none. */
  source: "settings" | "env" | null;
  /** A stored key that cannot be opened (NEXTAUTH_SECRET changed): it has to be entered again. */
  unreadable: boolean;
}

const envKey = (): string | null => process.env.GEMINI_API_KEY?.trim() || null;

async function read(): Promise<{ key: string | null; view: GeminiApiKeyView }> {
  const row = await prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: { geminiApiKeyEnc: true } });
  let unreadable = false;
  if (row?.geminiApiKeyEnc) {
    try {
      return { key: decryptSecret(row.geminiApiKeyEnc, KEY_DOMAIN), view: { source: "settings", unreadable: false } };
    } catch {
      unreadable = true;
      console.warn("[GeminiAPI] the stored API key cannot be opened (NEXTAUTH_SECRET changed?) — enter it again in Settings");
    }
  }
  const env = envKey();
  return { key: env, view: { source: env ? "env" : null, unreadable } };
}

export async function geminiApiKeyView(): Promise<GeminiApiKeyView> {
  return (await read()).view;
}

/** Is there a key a paid call could use? */
export async function hasGeminiApiKey(): Promise<boolean> {
  return (await read()).key !== null;
}

export async function saveGeminiApiKey(key: string): Promise<void> {
  const geminiApiKeyEnc = encryptSecret(key, KEY_DOMAIN);
  await prisma.globalConfig.upsert({ where: { id: GLOBAL_ID }, update: { geminiApiKeyEnc }, create: { id: GLOBAL_ID, geminiApiKeyEnc } });
}

export async function removeGeminiApiKey(): Promise<void> {
  await prisma.globalConfig.updateMany({ where: { id: GLOBAL_ID }, data: { geminiApiKeyEnc: null } });
}

const refuse = async (): Promise<never> => { throw new GeminiApiKeyError("missing"); };
/** The client of an installation without a key: a call on the subscription never touches it, one on the API says why. */
const NO_KEY_CLIENT = {
  models: { generateContent: refuse, generateContentStream: refuse, list: refuse },
  files: { upload: refuse, get: refuse, delete: refuse },
} as unknown as GoogleGenAI;

/** The Gemini API client every run is handed. Read per call, never cached: a key saved in Settings counts at once. */
export async function geminiClient(): Promise<GoogleGenAI> {
  const { key } = await read();
  return key ? new GoogleGenAI({ apiKey: key }) : NO_KEY_CLIENT;
}

export type ApiKeyCheck = "ok" | "refused" | "unreachable";

/** Does Google take this key? Lists one model: free, no tokens. `unreachable` = no verdict (no network, Google down). */
export async function checkGeminiApiKey(key: string, list: (key: string) => Promise<unknown> = listOneModel): Promise<ApiKeyCheck> {
  try {
    await list(key);
    return "ok";
  } catch (err) {
    const status = (err as { status?: unknown } | null)?.status;
    return isKeyRefusal(err) || status === 400 || status === 401 || status === 403 ? "refused" : "unreachable";
  }
}

async function listOneModel(key: string): Promise<unknown> {
  return new GoogleGenAI({ apiKey: key }).models.list({ config: { pageSize: 1, abortSignal: AbortSignal.timeout(CHECK_TIMEOUT_MS) } });
}

/** The stored (or environment) key's own check, for „Prüfen“; null = there is none. */
export async function checkStoredGeminiApiKey(list?: (key: string) => Promise<unknown>): Promise<ApiKeyCheck | null> {
  const { key } = await read();
  return key ? checkGeminiApiKey(key, list) : null;
}
