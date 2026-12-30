// Model picker options for Settings: the Abo's models first (allowlisted accounts), then the paid Gemini models —
// minus the built-in ones the owner hid in /admin (src/lib/llm/picker-models.ts).

import { aboModelsWithCurrent, type AboSelectableModel } from "@/lib/llm/gemini-cli-exact";
import { GEMINI_MODELS, SUBSCRIPTION_MODELS, type SelectableModel } from "@/lib/llm/gemini-models";
import { assignedMuseModels } from "@/lib/llm/muse-models";
import { builtinOffered } from "@/lib/llm/picker-models";

/** The Abo's models for allowlisted accounts, then the paid ones. /setup tells people to pick a "Gemini-Abo" model
 *  here, so the picker has to be able to offer one; the save endpoint re-checks the allowlist regardless.
 *  `current` = the value(s) the control shows: a Muse model the admin assigned, a hidden built-in model and a
 *  switched-off pick this account still holds stay listed so the control reads as selected (muse-models.ts).
 *  `picks` = the page's picker config: the Abo's catalogue picks and the hidden markers (gemini-cli-exact.ts). */
export const modelOptionsFor = (subscription: boolean, current: (string | null | undefined)[] = [], picks: readonly AboSelectableModel[] = []): SelectableModel[] => {
  const api = builtinOffered(GEMINI_MODELS, picks, current);
  return [
    ...(subscription ? aboModelsFor(picks, current) : []),
    // Never an empty picker: an account without the Abo keeps the paid list even if every entry is hidden.
    ...(api.length || subscription ? api : GEMINI_MODELS),
    ...assignedMuseModels(current),
  ];
};

/** The Abo models a level can be set for in general: the floating ids and the picks. */
export const aboModelsFor = (picks: readonly AboSelectableModel[], current: (string | null | undefined)[] = []): SelectableModel[] =>
  [...builtinOffered(SUBSCRIPTION_MODELS, picks, current), ...aboModelsWithCurrent(picks, current)];
