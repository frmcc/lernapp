// Muse (Meta Model API) models: the admin-assignable ids, the pinned reasoning effort and the Gemini fallback.
// Client-safe (pure data): the admin panel and the Settings picker read it. Suite: test:muse.
import type { SelectableModel } from "./gemini-models";

/** The reasoning effort EVERY Muse call runs at — pinned here, never read off a model id
 *  (the same rule as `GEMINI_CLI_EFFORT`: a run that quietly thought less looks exactly
 *  like one that did not).
 *
 *  "xhigh" is the highest level the Contributor tier accepts. Meta's scale ends at
 *  "max", but "max" exists only on Standard-tier `muse-spark-1.3`; the `-contributor`
 *  ids refuse it with HTTP 400 (Meta's reasoning docs, checked 2026-09-22). */
export const MUSE_EFFORT = "xhigh";

/** Muse models an account may hold in its config (nothing in the app offers them), per account and per
 *  step. The id IS Meta's API model id: Meta ships no `-latest` alias, so a new Muse
 *  version is a new entry here plus its price (`docs/recipes.md › R4`).
 *
 *  Contributor tier: a fraction of the Standard price, paid for with Meta's right to
 *  train on prompts and completions — and Meta's terms forbid sending personal data to
 *  it. That is why no account can pick a Muse model itself: Settings only keeps a Muse
 *  assignment the admin made (`assignedMuseModels`). */
export const MUSE_MODELS: SelectableModel[] = [
  {
    id: "muse-spark-1.3-contributor",
    label: `Muse Spark 1.3 · Contributor · ${MUSE_EFFORT}`,
    labelEn: `Muse Spark 1.3 · Contributor · ${MUSE_EFFORT}`,
  },
];

/** Does this model id route to the Meta Model API? */
export function isMuseModel(model: string | null | undefined): boolean {
  return !!model && model.startsWith("muse-");
}

/** The Gemini API model a Muse step is served on when Meta cannot serve it (no key,
 *  an attachment Muse cannot read, an API error): the Pro tier — degrade billing, not
 *  quality, the rule the Abo fallback follows too. */
export const MUSE_API_FALLBACK_MODEL = "gemini-pro-latest";

/** The Muse entries a Settings picker shows: only those already assigned (`current` =
 *  the stored default model or a step's stored model), so an admin assignment stays
 *  visible — and survives the next save — without becoming something the user can pick. */
export function assignedMuseModels(current: (string | null | undefined)[]): SelectableModel[] {
  return MUSE_MODELS.filter((m) => current.includes(m.id));
}
