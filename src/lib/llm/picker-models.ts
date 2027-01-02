// The model pickers' one list: every pickable model in one order (the Abo first, then the paid API, then Muse),
// grouped for a select, and without hidden built-in models. Client-safe (pure).
// Hidden ids live beside the catalogue picks (gemini-cli-exact-store.ts). Suite: cliexact.
import { hiddenIdsOf, type AboSelectableModel } from "./gemini-cli-exact";
import { GEMINI_MODELS, SUBSCRIPTION_MODELS, canonicalModelId, type SelectableModel } from "./gemini-models";
import { isCodexModel } from "./codex-models";
import { MUSE_MODELS } from "./muse-models";

/**
 * [owner, 2026-11-19] „It looks disorganized with duplicates and I also want to remove the Pro and so on.“ The
 * pickers listed the paid API first, the Abo's floating ids, Muse, then the catalogue picks — and offered a
 * „Pro (neueste)“ Antigravity no longer lists. Since then: one order, groups in every select, and any BUILT-IN model
 * can be hidden (a catalogue pick is simply switched off). Hiding only stops OFFERING a model: an account that
 * still holds it keeps running it and sees it listed, and the save endpoints accept it as before.
 */
export type PickerGroup = "abo" | "codex" | "api" | "muse";

export const PICKER_GROUPS: readonly { group: PickerGroup; de: string; en: string }[] = [
  { group: "abo", de: "Gemini-Abo", en: "Gemini subscription" },
  { group: "codex", de: "ChatGPT-Abo", en: "ChatGPT subscription" },
  { group: "api", de: "Gemini-API (bezahlt)", en: "Gemini API (paid)" },
  { group: "muse", de: "Muse (bezahlt)", en: "Muse (paid)" },
];

/** The built-in models, in picker order — the ones that can be hidden (the ChatGPT subscription's have a list of their own,
 *  codex-models.ts › CODEX_MODELS). */
export const BUILTIN_PICKER_MODELS: readonly SelectableModel[] = [...SUBSCRIPTION_MODELS, ...GEMINI_MODELS, ...MUSE_MODELS];

export function pickerGroup(id: string): PickerGroup {
  return id.startsWith("gemini-cli-") ? "abo" : isCodexModel(id) ? "codex" : id.startsWith("muse-") ? "muse" : "api";
}

/** A model of the admin's own list: every one of them, the hidden ones flagged. */
export interface PickerModel extends SelectableModel {
  hidden?: boolean;
}

/** Every model the owner can assign, in picker order: floating Abo ids, catalogue picks, API, Muse. */
export function pickerModels(picks: readonly SelectableModel[], hidden: readonly string[]): PickerModel[] {
  const flag = (m: SelectableModel): PickerModel => ({ id: m.id, label: m.label, labelEn: m.labelEn, ...(hidden.includes(m.id) ? { hidden: true } : {}) });
  return [...SUBSCRIPTION_MODELS.map(flag), ...picks.map(flag), ...GEMINI_MODELS.map(flag), ...MUSE_MODELS.map(flag)];
}

/** What a control offers: everything not hidden, plus whatever it currently shows. */
export function offeredModels<T extends { id: string; hidden?: boolean }>(models: readonly T[], current: readonly (string | null | undefined)[] = []): T[] {
  const shown = current.map((id) => (id ? canonicalModelId(id) : ""));
  return models.filter((m) => !m.hidden || shown.includes(m.id));
}

/** The picker config a page or view hands its controls: the catalogue picks, and a marker per hidden built-in model
 *  (`builtinOffered` reads both back). */
export function pickerConfig(picks: readonly AboSelectableModel[], hidden: readonly string[]): AboSelectableModel[] {
  return [...picks, ...BUILTIN_PICKER_MODELS.filter((m) => hidden.includes(m.id)).map((m) => ({ ...m, efforts: [], hidden: true }))];
}

/** The models as a select's groups, empty groups left out. */
export function groupedModels<T extends { id: string }>(models: readonly T[]): { group: PickerGroup; de: string; en: string; models: T[] }[] {
  return PICKER_GROUPS.map((g) => ({ ...g, models: models.filter((m) => pickerGroup(m.id) === g.group) })).filter((g) => g.models.length > 0);
}

/**
 * A built-in list for an account's own picker (Settings), minus what the owner hid — `config` is the page's
 * `aboModels` prop, which carries the hidden ids as markers. One the control currently shows stays listed.
 */
export function builtinOffered(models: readonly SelectableModel[], config: readonly AboSelectableModel[], current: readonly (string | null | undefined)[] = []): SelectableModel[] {
  const hidden = hiddenIdsOf(config);
  return offeredModels(models.map((m) => ({ ...m, hidden: hidden.has(m.id) })), current).map(({ id, label, labelEn }) => ({ id, label, labelEn }));
}
