// Gemini-Abo catalogue picks and thinking levels: the models the owner switches on in Settings › „KI“ from Antigravity's live
// list (`agy models`) with no deploy — a pick's app id, what agy is given for it, the stored list, the list parser —
// and the level an account sets per step or per model, joined to a model id. Client-safe (pure). Dispatch:
// gemini-cli-models.ts › geminiCliModelSpec; store: gemini-cli-exact-store.ts; resolution: step-models.ts ›
// modelWithEffort; panel: src/components/settings/AboModelList.tsx. Suite: cliexact.
import type { SelectableModel } from "./gemini-models";

/**
 * [owner, 2026-11-19] „New models release all the time in Antigravity … I want a way so I can update to new models
 * inside the app without always needing to get my laptop … and redeploy“ — and „change the effort level for each
 * section in the pipeline or in general for a model“.
 *
 * MODELS. The three floating ids (gemini-models.ts › SUBSCRIPTION_MODELS) follow new VERSIONS of Flash, Pro and
 * Argon by themselves. A new FAMILY (that day's list: Gemini 4 Neon and Hydrogen) or another vendor's entry (Claude,
 * GPT-OSS) was a code change, and Pro had left the list altogether. A catalogue pick is one MODEL of `agy models`,
 * stored in `GlobalConfig.aboModels` with the levels it is listed at and offered in every Abo picker. Its app id
 * carries the catalogue id, so dispatch needs no lookup and a stored pick keeps running after it is switched off:
 *   gemini-cli-exact-gemini-4-neon → agy `--model gemini-4-neon --effort high`
 * Exact means exact: no floating, no env override, no ladder — there is no pinned base below it; a newer version is
 * a new pick. Under the team's floor a pick is bound like a Flash id: no API fallback, the queue retries.
 *
 * LEVELS. Without a setting every Abo call thinks at its default (ABO_DEFAULT_EFFORT; the floating Argon
 * ABO_ARGON_DEFAULT_EFFORT). An account's own level — for a step, or for a model wherever it runs (step-models.ts) —
 * is JOINED to the model id on its way to the dispatcher, never stored in one:
 *   gemini-cli-flash-latest-medium        → the newest Flash at `--effort medium`
 *   gemini-cli-exact-gemini-4-neon-xhigh  → `--model gemini-4-neon --effort xhigh`
 * so every call site that resolves its model through `modelForStep` carries the level with no change of its own.
 * A level its model does not list is refused by agy and the call runs without one (gemini-cli-process.ts ›
 * EFFORT_UNSUPPORTED), which is why the pickers offer listed levels only.
 */
export const EXACT_ABO_PREFIX = "gemini-cli-exact-";

/** The thinking levels agy's `--effort` takes, lowest first — the suffix a catalogue line may end in. */
export const AGY_EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type AgyEffort = (typeof AGY_EFFORTS)[number];
const EFFORT_SUFFIX_RE = new RegExp(`-(${AGY_EFFORTS.join("|")})$`);
const FLOATING_ID_RE = /^gemini-cli-[a-z0-9.-]+-latest$/;

/** The level an Abo call runs at when nothing sets one: gemini-cli-models.ts › GEMINI_CLI_EFFORT for the client
 *  (that file is no client module; test:cliexact pins the two equal). */
export const ABO_DEFAULT_EFFORT = "high";
/** …and the floating Argon's: gemini-cli-models.ts › GEMINI_CLI_ARGON_EFFORT, pinned equal the same way. */
export const ABO_ARGON_DEFAULT_EFFORT = "low";
/** The levels offered for a floating id: what Flash and Argon are listed at (a pick offers its own list). */
export const ABO_FLOATING_EFFORTS: readonly AgyEffort[] = ["low", "medium", "high"];

/** A catalogue id as `agy models` prints one: lower case, a digit or a hyphen in it (no banner word has both
 *  properties), never a leading hyphen — it travels to agy as an argument. */
const AGY_ID_RE = /^(?=.*[-0-9])[a-z0-9][a-z0-9._-]{1,79}$/;
/** What a malformed pick dispatches: a name agy answers „not recognized“ to, so the call fails as a model failure. */
const UNLISTED_BASE = "unlisted-model";

/** How many picks the list holds: every one is a button in the Settings default-model row. */
export const ABO_MODELS_MAX = 16;
const LABEL_MAX = 60;

export function isAgyEffort(value: unknown): value is AgyEffort {
  return typeof value === "string" && (AGY_EFFORTS as readonly string[]).includes(value);
}

export function isAgyCatalogueId(id: unknown): id is string {
  return typeof id === "string" && AGY_ID_RE.test(id);
}

// ── Picks ────────────────────────────────────────────────────────────────────

/** One line of `agy models`: the id and Google's label („gemini-4-neon-high“, „Gemini 4 Neon (High)“). */
export interface AboCatalogueEntry {
  id: string;
  label: string;
}

/** One model of the catalogue — what a pick stores: the id and the name without a level, and its listed levels. */
export interface AboModelPick {
  /** „gemini-4-neon“. */
  id: string;
  /** „Gemini 4 Neon“. */
  label: string;
  /** Lowest first; empty for a model listed without levels. */
  efforts: AgyEffort[];
}

/** A pick as the pickers list it: the app id, both labels, and the levels its level control offers. */
export interface AboSelectableModel extends SelectableModel {
  efforts: AgyEffort[];
  /** Not a pick: a marker that the owner hid the BUILT-IN model of this id (picker-models.ts). The dashboard's
   *  `aboModels` prop carries the markers beside the picks, so the pickers need no second prop. */
  hidden?: boolean;
}

/** The built-in ids hidden by the markers in a picker config. */
export function hiddenIdsOf(config: readonly AboSelectableModel[]): Set<string> {
  return new Set(config.filter((m) => m.hidden).map((m) => m.id));
}

/** Is this app model id a catalogue pick (with or without a joined level)? */
export function isExactAboModel(model: string | null | undefined): boolean {
  return !!model && model.startsWith(EXACT_ABO_PREFIX);
}

/** The app id of a catalogue model. */
export function exactAboModelId(agyId: string): string {
  return `${EXACT_ABO_PREFIX}${agyId}`;
}

/** The catalogue id inside a pick's app id; null for any other id and for a malformed one. */
export function exactAgyId(model: string | null | undefined): string | null {
  if (!model || !isExactAboModel(model)) return null;
  const id = model.slice(EXACT_ABO_PREFIX.length);
  return isAgyCatalogueId(id) ? id : null;
}

/** What agy is given for a pick: its base and the level joined to it („“: none joined — the dispatcher's default).
 *  Null for any id that is not a pick. */
export function exactAboSelection(model: string): { base: string; effort: string } | null {
  if (!isExactAboModel(model)) return null;
  const id = exactAgyId(model);
  if (!id) return { base: UNLISTED_BASE, effort: "" };
  const m = EFFORT_SUFFIX_RE.exec(id);
  return m ? { base: id.slice(0, m.index), effort: m[1] } : { base: id, effort: "" };
}

const cleanLabel = (raw: unknown, id: string): string => {
  const text = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
  return (text || id).slice(0, LABEL_MAX);
};
const sortedEfforts = (raw: unknown): AgyEffort[] =>
  AGY_EFFORTS.filter((e) => Array.isArray(raw) && raw.includes(e));

/** Every model line of `agy models` output (`<id>\t<Label>`), in the listed order; banner and blank lines dropped. */
export function catalogueEntries(stdout: string): AboCatalogueEntry[] {
  const out: AboCatalogueEntry[] = [];
  const seen = new Set<string>();
  for (const raw of stdout.split("\n")) {
    const line = raw.trim();
    const cut = line.includes("\t") ? line.indexOf("\t") : line.search(/\s/);
    const id = cut < 0 ? line : line.slice(0, cut);
    if (!isAgyCatalogueId(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: cleanLabel(cut < 0 ? "" : line.slice(cut), id) });
  }
  return out;
}

/** The catalogue per model, in the listed order: a line's trailing level leaves the id and its „(High)“ the name. */
export function catalogueModels(entries: readonly AboCatalogueEntry[]): AboModelPick[] {
  const models: AboModelPick[] = [];
  for (const e of entries) {
    const effort = EFFORT_SUFFIX_RE.exec(e.id)?.[1] as AgyEffort | undefined;
    const id = effort ? e.id.slice(0, -effort.length - 1) : e.id;
    if (!isAgyCatalogueId(id)) continue;
    let model = models.find((m) => m.id === id);
    if (!model) models.push((model = { id, label: effort ? e.label.replace(/\s*\([^()]*\)\s*$/, "") || e.label : e.label, efforts: [] }));
    if (effort && !model.efforts.includes(effort)) model.efforts.push(effort);
  }
  return models.map((m) => ({ ...m, efforts: sortedEfforts(m.efforts) }));
}

const parseStored = (json: string | null | undefined): unknown => {
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
};

/** How many built-in models can be hidden: more than there are. */
const HIDDEN_MAX = 40;

/** The built-in model ids the owner hid from the pickers (the same column's `hidden`); anything malformed dropped. */
export function parseHiddenModels(json: string | null | undefined): string[] {
  const hidden = (parseStored(json) as { hidden?: unknown } | null)?.hidden;
  if (!Array.isArray(hidden)) return [];
  return [...new Set(hidden.filter((id): id is string => typeof id === "string" && /^[a-z0-9][a-z0-9._-]{1,79}$/.test(id)))].slice(0, HIDDEN_MAX);
}

/** The stored list (`GlobalConfig.aboModels`, JSON) as picks: anything malformed is dropped, never thrown on. */
export function parseAboModels(json: string | null | undefined): AboModelPick[] {
  let parsed = parseStored(json);
  // Since the hidden ids joined the column it holds `{ picks, hidden }`; a bare array is the first shape.
  if (parsed && !Array.isArray(parsed)) parsed = (parsed as { picks?: unknown }).picks;
  if (!Array.isArray(parsed)) return [];
  const out: AboModelPick[] = [];
  for (const row of parsed) {
    const { id, label, efforts } = (row ?? {}) as { id?: unknown; label?: unknown; efforts?: unknown };
    if (!isAgyCatalogueId(id) || out.some((p) => p.id === id)) continue;
    out.push({ id, label: cleanLabel(label, id), efforts: sortedEfforts(efforts) });
    if (out.length === ABO_MODELS_MAX) break;
  }
  return out;
}

/** The list with one model switched on (again: its label and levels refreshed in place) or off; null when one more
 *  would pass ABO_MODELS_MAX. */
export function withAboModel(picks: readonly AboModelPick[], pick: AboModelPick, on: boolean): AboModelPick[] | null {
  if (!on) return picks.filter((p) => p.id !== pick.id);
  const clean = { id: pick.id, label: cleanLabel(pick.label, pick.id), efforts: sortedEfforts(pick.efforts) };
  if (picks.some((p) => p.id === pick.id)) return picks.map((p) => (p.id === pick.id ? clean : p));
  return picks.length >= ABO_MODELS_MAX ? null : [...picks, clean];
}

const ABO_SUFFIX = { label: " · Gemini-Abo", labelEn: " · Gemini sub" } as const;

/** The picks as the pickers list them, labelled like the built-in Abo models. */
export function aboSelectableModels(picks: readonly AboModelPick[]): AboSelectableModel[] {
  return picks.map((p) => ({ id: exactAboModelId(p.id), label: `${p.label}${ABO_SUFFIX.label}`, labelEn: `${p.label}${ABO_SUFFIX.labelEn}`, efforts: p.efforts }));
}

/** The picks a picker shows: the switched-on ones, plus any pick `current` still holds after it was switched off —
 *  listed under its catalogue id, so the control reads as selected and the next save keeps it. */
export function aboModelsWithCurrent(picks: readonly AboSelectableModel[], current: readonly (string | null | undefined)[]): AboSelectableModel[] {
  picks = picks.filter((p) => !p.hidden);
  const kept = current
    .map((id) => exactAgyId(id))
    .filter((id): id is string => !!id && !picks.some((p) => p.id === exactAboModelId(id)));
  return [...picks, ...aboSelectableModels([...new Set(kept)].map((id) => ({ id, label: id, efforts: [] })))];
}

/** A model's label without the provider suffix — the narrow per-role selects, where every option is the Abo's. */
export function aboShortLabel(m: SelectableModel, language: string): string {
  const full = language === "english" ? m.labelEn : m.label;
  const suffix = language === "english" ? ABO_SUFFIX.labelEn : ABO_SUFFIX.label;
  return full.endsWith(suffix) ? full.slice(0, -suffix.length) : full;
}

// ── Levels ───────────────────────────────────────────────────────────────────

/** Does this stored model id take a level: a floating Abo id or a catalogue pick. A retired pinned id
 *  (gemini-models.ts › SUBSCRIPTION_MODEL_UPGRADES) takes one as the alias it runs as; the API and Muse take none. */
export function takesAboEffort(model: string | null | undefined): boolean {
  return !!model && (isExactAboModel(model) || FLOATING_ID_RE.test(model));
}

/** A model id without the level joined to it; any other id as it is. */
export function stripAboEffort(model: string): string {
  const m = EFFORT_SUFFIX_RE.exec(model);
  return m && takesAboEffort(model.slice(0, m.index)) ? model.slice(0, m.index) : model;
}

/** The level joined to a model id, or null. */
export function aboEffortOf(model: string): AgyEffort | null {
  return stripAboEffort(model) === model ? null : (EFFORT_SUFFIX_RE.exec(model)?.[1] as AgyEffort);
}

/** `model` at `effort`: joined for an id that takes a level (replacing one already joined), else `model` unchanged —
 *  an API or Muse model, an unknown level. */
export function withAboEffort(model: string, effort: string | null | undefined): string {
  if (!isAgyEffort(effort)) return model;
  const bare = stripAboEffort(model);
  return takesAboEffort(bare) ? `${bare}-${effort}` : model;
}

/** The levels a model's level control offers: a pick's own list, a floating id's ABO_FLOATING_EFFORTS, else none. */
export function aboEffortChoices(model: string, picks: readonly AboSelectableModel[]): readonly AgyEffort[] {
  if (isExactAboModel(model)) return picks.find((p) => p.id === model)?.efforts ?? [];
  return takesAboEffort(model) ? ABO_FLOATING_EFFORTS : [];
}

/** The level `model` runs at with no setting, as the dispatcher decides it: the floating Argon's own, else
 *  ABO_DEFAULT_EFFORT — „“ for a pick that does not list that level (agy then runs it at the model's own). */
export function aboDefaultEffort(model: string, picks: readonly AboSelectableModel[]): AgyEffort | "" {
  if (!isExactAboModel(model)) return model.includes("argon") ? ABO_ARGON_DEFAULT_EFFORT : ABO_DEFAULT_EFFORT;
  const efforts = picks.find((p) => p.id === model)?.efforts ?? [];
  return !efforts.length || efforts.includes(ABO_DEFAULT_EFFORT) ? ABO_DEFAULT_EFFORT : "";
}
