// The picker config in GlobalConfig.aboModels — the switched-on catalogue picks (gemini-cli-exact.ts) and the hidden
// built-in models (picker-models.ts): read for the pickers
// and the save validators, written by /admin (api/admin/abo-models). Server only. Suite: cliexact.
import { prisma } from "@/lib/db";
import { aboSelectableModels, isAgyCatalogueId, parseAboModels, parseHiddenModels, withAboModel, type AboModelPick, type AboSelectableModel } from "./gemini-cli-exact";
import { BUILTIN_PICKER_MODELS } from "./picker-models";

const GLOBAL_ID = "global";

/** The picker config: the catalogue models switched on, in the order he did, and the built-in ids he hid. Never
 *  throws: a database that cannot answer leaves the pickers with the built-in models. */
export async function aboModelConfig(): Promise<{ picks: AboModelPick[]; hidden: string[] }> {
  try {
    const row = await prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: { aboModels: true } });
    return { picks: parseAboModels(row?.aboModels), hidden: parseHiddenModels(row?.aboModels) };
  } catch (err) {
    console.warn("[GeminiCLI] the picker config could not be read:", err instanceof Error ? err.message : err);
    return { picks: [], hidden: [] };
  }
}

export async function aboModelPicks(): Promise<AboModelPick[]> {
  return (await aboModelConfig()).picks;
}

/** The picks as pickers list them (app ids, labelled „… · Gemini-Abo“, each with its levels). */
export async function aboExtraModels(): Promise<AboSelectableModel[]> {
  return aboSelectableModels(await aboModelPicks());
}

/** What the dashboard hands its pickers: the picks (an Abo account only) and a marker per hidden built-in model. */
export async function pickerConfigFor(subscription: boolean): Promise<AboSelectableModel[]> {
  const { picks, hidden } = await aboModelConfig();
  const markers = BUILTIN_PICKER_MODELS.filter((m) => hidden.includes(m.id)).map((m) => ({ ...m, efforts: [], hidden: true }));
  return [...(subscription ? aboSelectableModels(picks) : []), ...markers];
}

/** The app ids a save endpoint accepts besides the built-in ones. */
export async function aboExtraModelIds(): Promise<string[]> {
  return (await aboExtraModels()).map((m) => m.id);
}

export type AboModelWrite = { ok: true; picks: AboModelPick[]; hidden: string[] } | { ok: false; reason: string };

const write = async (picks: AboModelPick[], hidden: string[]): Promise<AboModelWrite> => {
  const aboModels = JSON.stringify({ picks, hidden });
  await prisma.globalConfig.upsert({ where: { id: GLOBAL_ID }, update: { aboModels }, create: { id: GLOBAL_ID, aboModels } });
  return { ok: true, picks, hidden };
};

/**
 * Switch one catalogue model on or off. Read-modify-write on the one global row: /admin has a single writer, and the
 * list is small enough that a lost concurrent tap is simply tapped again. Switching a model off removes it from the
 * pickers only — an account still holding it keeps dispatching it (the id carries the catalogue id). Switching one on
 * that is on already refreshes its label and levels from the list just read.
 */
export async function setAboModel(pick: { id: unknown; label?: unknown; efforts?: unknown }, on: boolean): Promise<AboModelWrite> {
  if (!isAgyCatalogueId(pick.id)) return { ok: false, reason: "Das ist keine Modell-Kennung aus Antigravitys Liste." };
  const row = await prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: { aboModels: true } });
  // Through the parser: it keeps a known level only and cleans the label, whatever the request carried.
  const [clean] = parseAboModels(JSON.stringify([pick]));
  const next = withAboModel(parseAboModels(row?.aboModels), clean, on);
  if (!next) return { ok: false, reason: "Die Liste ist voll — erst ein Modell ausschalten." };
  return write(next, parseHiddenModels(row?.aboModels));
}

/** Hide a built-in model from every picker, or offer it again (picker-models.ts). Accounts holding it keep it. */
export async function setModelHidden(id: unknown, hide: boolean): Promise<AboModelWrite> {
  if (typeof id !== "string" || !BUILTIN_PICKER_MODELS.some((m) => m.id === id)) return { ok: false, reason: "Unbekanntes Modell." };
  const row = await prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: { aboModels: true } });
  const hidden = parseHiddenModels(row?.aboModels).filter((h) => h !== id);
  return write(parseAboModels(row?.aboModels), hide ? [...hidden, id] : hidden);
}
