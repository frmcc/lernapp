import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/access/admin";
import { SOURCE_MODEL, aiChoiceOf, aiSourceOf, isAiChoice, picksForSource, type AiChoice } from "@/lib/llm/ai-source";
import { sourceReady } from "@/lib/llm/ai-setup";
import { isCodexModel } from "@/lib/llm/codex-models";
import { codexLoginView } from "@/lib/llm/codex-login";
import {
  checkGeminiApiKey, checkStoredGeminiApiKey, geminiApiKeyView, normalizeApiKey, removeGeminiApiKey, saveGeminiApiKey,
} from "@/lib/llm/gemini-api-key";
import { geminiCliBuiltinSource } from "@/lib/llm/gemini-cli-agent";
import { aboModelConfig } from "@/lib/llm/gemini-cli-exact-store";
import { geminiCliLoginsView } from "@/lib/llm/gemini-cli-logins-view";
import { DEFAULT_MODEL } from "@/lib/llm/model-resolution";
import { parseStepModels } from "@/lib/llm/step-models";
import { forgetSubscriptionPair } from "@/lib/llm/subscription-pair";
import { kickOrigin, resumeAfterAiSetup } from "@/lib/team/team-kick";
import { forgetTeamModelConfig } from "@/lib/team/team-models";
import { TEAM_ALL_KEY } from "@/lib/team/team-role-picks";

// Owner-only (ADMIN_EMAILS): Settings › „KI“ — which AI the app runs on, and the paid API's key.
//   GET                               → the source, the models, whether a key is stored, the sign-ins, the model list
//   { action: "set_source", source }  → run on the Google subscription ("abo"), the ChatGPT subscription
//                                       ("codex"), both in turn ("both") or the paid API ("api"); 409 while it is not ready
//   { action: "set_pair_model", model } → with both in turn: the ChatGPT one's model
//   { action: "save_key", key }       → check the key with Google (free), then store it sealed
//   { action: "check_key" }           → check the stored key
//   { action: "remove_key" }          → forget it
// The key goes in and never comes back out: every answer says only whether there is one (src/lib/llm/gemini-api-key.ts).
// Errors are codes; the view words them in his language. The sign-ins have their own routes (api/admin/cli-logins,
// api/admin/codex-login).

async function owner(): Promise<{ userId: string } | null> {
  const session = await getServerSession(authOptions);
  return session?.user?.id && isAdminEmail(session.user.email) ? { userId: session.user.id } : null;
}

async function view(userId: string) {
  const [config, key, logins, codex, models] = await Promise.all([
    prisma.appConfig.findUnique({ where: { userId }, select: { aiModel: true, aiPairModel: true, stepModels: true } }),
    geminiApiKeyView(),
    geminiCliLoginsView(geminiCliBuiltinSource()),
    codexLoginView(),
    aboModelConfig(),
  ]);
  const aiModel = config?.aiModel ?? DEFAULT_MODEL;
  const source = aiChoiceOf({ aiModel, aiPairModel: config?.aiPairModel });
  return { source, aiModel, pairModel: source === "both" ? config!.aiPairModel : null, stepModels: parseStepModels(config?.stepModels), key, logins, codex, picks: models.picks, hidden: models.hidden };
}

/** The model columns of a new choice. A subscription he keeps, or adds the other one to, keeps its model for everything. */
function modelsFor(choice: AiChoice, config: { aiModel: string; aiPairModel: string | null; stepModels: string } | null) {
  const picks = parseStepModels(config?.stepModels), all = picks[TEAM_ALL_KEY] ?? "";
  const before = config ? aiChoiceOf(config) : null;
  const chatgpt = before === "both" ? config!.aiPairModel! : before === "codex" ? (isCodexModel(all) ? all : config!.aiModel) : SOURCE_MODEL.codex;
  const stepModels = picksForSource(picks, choice);
  // „Modell für alles“ is the Google one's while both run (subscription-pair.ts › subscriptionPair).
  if (choice === "both" && aiSourceOf(all) !== "abo") delete stepModels[TEAM_ALL_KEY];
  return {
    aiModel: choice === "codex" ? chatgpt : SOURCE_MODEL[choice === "both" ? "abo" : choice],
    aiPairModel: choice === "both" ? chatgpt : null,
    stepModels: JSON.stringify(stepModels),
  };
}

export async function GET() {
  const who = await owner();
  if (!who) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await view(who.userId));
}

export async function POST(req: NextRequest) {
  const who = await owner();
  if (!who) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { userId } = who;
  const body: { action?: unknown; source?: unknown; model?: unknown; key?: unknown } | null = await req.json().catch(() => null);

  if (body?.action === "set_source") {
    if (!isAiChoice(body.source)) return NextResponse.json({ error: "unknown_source" }, { status: 400 });
    const needed = body.source === "both" ? ["abo", "codex"] as const : [body.source];
    if ((await Promise.all(needed.map((s) => sourceReady(userId, s)))).includes(false)) return NextResponse.json({ error: "not_ready", ...(await view(userId)) }, { status: 409 });
    const config = await prisma.appConfig.findUnique({ where: { userId }, select: { aiModel: true, aiPairModel: true, stepModels: true } });
    if (!config || aiChoiceOf(config) !== body.source) {
      const data = modelsFor(body.source, config);
      await prisma.appConfig.upsert({
        where: { userId }, update: data,
        create: { userId, currentSemester: 1, modulePresets: "[]", language: "german", ...data },
      });
      forgetTeamModelConfig(userId);
      forgetSubscriptionPair(userId);
    }
    const origin = kickOrigin(req.headers);
    after(() => resumeAfterAiSetup(userId, origin));
    return NextResponse.json(await view(userId));
  }

  if (body?.action === "set_pair_model") {
    const config = await prisma.appConfig.findUnique({ where: { userId }, select: { aiModel: true, aiPairModel: true } });
    if (typeof body.model !== "string" || !isCodexModel(body.model) || !config || aiChoiceOf(config) !== "both") return NextResponse.json({ error: "unknown_model" }, { status: 400 });
    await prisma.appConfig.update({ where: { userId }, data: { aiPairModel: body.model } });
    forgetTeamModelConfig(userId);
    forgetSubscriptionPair(userId);
    return NextResponse.json(await view(userId));
  }

  if (body?.action === "save_key") {
    const typed = normalizeApiKey(body.key);
    if (!typed.ok) return NextResponse.json({ error: `key_${typed.reason}` }, { status: 400 });
    const check = await checkGeminiApiKey(typed.key);
    // A key Google refuses is not stored: the one there may still work. Without an answer it is, and the view says so.
    if (check === "refused") return NextResponse.json({ error: "key_refused" }, { status: 400 });
    await saveGeminiApiKey(typed.key);
    const origin = kickOrigin(req.headers);
    after(() => resumeAfterAiSetup(userId, origin));
    return NextResponse.json({ check, ...(await view(userId)) });
  }

  if (body?.action === "check_key") {
    return NextResponse.json({ check: await checkStoredGeminiApiKey(), ...(await view(userId)) });
  }

  if (body?.action === "remove_key") {
    await removeGeminiApiKey();
    return NextResponse.json(await view(userId));
  }

  return NextResponse.json({ error: "unknown_action" }, { status: 400 });
}
