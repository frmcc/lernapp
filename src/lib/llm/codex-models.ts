// The ChatGPT subscription's models (Codex CLI): the ids an account may hold, the thinking level they run at, and which
// of OpenAI's versions an id means today. Client-safe (pure). Suite: codex.

/**
 * Like the other sources' ids these float: `codex-sol-latest` is the newest „Sol“ the account's own model list names
 * (`codex debug models`, read by src/lib/llm/codex-process.ts), so a new version arrives without a deploy.
 */
export interface CodexModel {
  id: string;
  /** OpenAI's name for the size: the end of the model name (`gpt-6.2-sol`). */
  family: string;
  de: string;
  en: string;
}

/** What Settings offers on the ChatGPT subscription, the recommended one first. */
export const CODEX_MODELS: readonly CodexModel[] = [
  { id: "codex-sol-latest", family: "sol", de: "Sol", en: "Sol" },
  { id: "codex-terra-latest", family: "terra", de: "Terra (sparsamer)", en: "Terra (uses less)" },
  { id: "codex-luna-latest", family: "luna", de: "Luna (am sparsamsten)", en: "Luna (uses least)" },
  { id: "codex-astra-latest", family: "astra", de: "Astra (am stärksten, braucht am meisten)", en: "Astra (strongest, uses most)" },
];

/** The thinking level EVERY Codex call runs at: pinned here, like `src/lib/llm/muse-models.ts › MUSE_EFFORT`. Every family
 *  knows it, and it is OpenAI's own default; higher ones empty the 5-hour window in a few uploads. */
export const CODEX_EFFORT = "medium";

/** Does this model id run on the ChatGPT subscription? */
export function isCodexModel(model: string | null | undefined): boolean {
  return !!model && model.startsWith("codex-");
}

/** One line of Codex's model list; "hide" = known to the CLI, not offered to the account. */
export interface CodexListedModel {
  slug: string;
  visibility?: string;
}

const versionOf = (slug: string, family: string): number[] | null => {
  const m = /^gpt-(\d+(?:\.\d+)*)-([a-z]+)$/.exec(slug);
  return m && m[2] === family ? m[1].split(".").map(Number) : null;
};

const newer = (a: number[], b: number[]): boolean => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return false;
};

/** The model name `id` means on this list: its family's newest, else the recommended family's, else null (Codex then
 *  runs its own default). */
export function codexModelName(id: string, listed: readonly CodexListedModel[]): string | null {
  const own = CODEX_MODELS.find((m) => m.id === id)?.family;
  for (const family of [own, CODEX_MODELS[0].family]) {
    if (!family) continue;
    let best: { slug: string; version: number[] } | null = null;
    for (const m of listed) {
      const version = m.visibility === undefined || m.visibility === "list" ? versionOf(m.slug, family) : null;
      if (version && (!best || newer(version, best.version))) best = { slug: m.slug, version };
    }
    if (best) return best.slug;
  }
  return null;
}
