// Which subscription draws a memory picture: the one the account runs on, or with both in turn the two of them under the
// pair's rules. Never a paid API. Caller: src/lib/quiz/concept-image-sweep.ts. Server only. Suite: codexpicture.
import { prisma } from "@/lib/db";
import { aiChoiceOf, type AiChoice } from "./ai-source";
import { codexGenerateImage } from "./codex-image";
import { codexAllowedForUser } from "./codex-login";
import { isCodexModel } from "./codex-models";
import { geminiCliAllowedForUser } from "./gemini-cli-agent";
import { geminiCliGenerateImage, type GeminiCliImageResult } from "./gemini-cli-image";
import { serveOnPair, subscriptionPair } from "./subscription-pair";

/** The same picture, asked for the way each of the two takes it: agy is told to start its image subagent and to name the
 *  file, ChatGPT's image tool gets the description alone. */
export interface PicturePrompts { google: string; chatgpt: string }

async function choiceOf(userId: string): Promise<AiChoice | null> {
  const config = await prisma.appConfig.findUnique({ where: { userId }, select: { aiModel: true, aiPairModel: true } });
  return config ? aiChoiceOf(config) : null;
}

/** May this account have pictures drawn on the subscription it runs on (root rule 2)? */
export async function picturesAllowed(userId: string): Promise<boolean> {
  const choice = await choiceOf(userId);
  if (choice === null || choice === "api") return false;
  if (choice !== "codex" && (await geminiCliAllowedForUser(userId))) return true;
  return choice !== "abo" && codexAllowedForUser(userId);
}

export async function drawPicture(prompts: PicturePrompts, o: { userId: string }): Promise<GeminiCliImageResult> {
  const on = (chatgpt: boolean) => (chatgpt ? codexGenerateImage(prompts.chatgpt, o) : geminiCliGenerateImage(prompts.google, o));
  const pair = await subscriptionPair(o.userId);
  if (!pair) return on((await choiceOf(o.userId)) === "codex");
  return serveOnPair(pair, { userId: o.userId, modelName: pair.abo ?? pair.codex ?? "", stepLabel: "concept_image", picture: true }, (model) => on(isCodexModel(model)));
}
