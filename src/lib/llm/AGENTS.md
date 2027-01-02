# src/lib/llm — LLM dispatch, the Gemini-Abo provider, models, logins

Four providers: the paid Gemini API, the personal Gemini-Abo (Antigravity CLI `agy`), the personal
ChatGPT-Abo (Codex CLI), Muse (paid Meta Model API).
One dispatcher: `src/lib/llm/gemini-retry.ts › generateContentWithRetry`.

## Invariants

- The Abo is personal (root rule 2): an account may use it only when
  `src/lib/access/access.ts › accessFor` sets `subscriptionProvider` (own-models grant AND
  one of the owner's addresses), else the API serves it.
- One source, a subscription or the paid API (`src/lib/llm/ai-source.ts`): the default model's provider; or both
  subscriptions in turn (`src/lib/llm/subscription-pair.ts`), never with an API fallback. The API key comes from
  `src/lib/llm/gemini-api-key.ts › geminiClient`, never from the env directly; it is never logged and never returned.
- `subscriptionOnly` removes the API fallback — a step the Abo cannot serve FAILS, never
  billed. AND-ed with `subscriptionProvider`, it never bricks an account without one.
- Metering trap: a failed Abo call is metered under the fallback model's name; trust
  progress messages and `[GeminiCLI]` log lines, never `TokenUsageLog`.
- Model ids are canonical in `src/lib/llm/gemini-models.ts` (API) and
  `src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_MODELS` (Abo).
  Anything selectable must be in `src/lib/billing/metering.ts › MODEL_PRICING` too, or
  it bills at the fallback rate.
- Both pickers float (`-latest` aliases; the Abo resolves per dispatch via `agy models`,
  else a pinned base, never the API; team calls under `flashFloor` (flash, Argon, a catalogue
  pick): no ladder, demotion or API). Abo effort defaults per tier:
  `src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_EFFORT`, Argon `› GEMINI_CLI_ARGON_EFFORT`.
- Catalogue picks (`src/lib/llm/gemini-cli-exact.ts`, ids `gemini-cli-exact-*`): Abo models the
  owner switches on in Settings › „KI“ from `agy models` (`GlobalConfig.aboModels`), no deploy. The id
  carries the catalogue id and is exact: no floating, env pin or ladder. A save accepts a listed
  pick, or one the account already holds.
- An account's thinking level (`src/lib/llm/step-models.ts › modelWithEffort`) is joined to a
  floating id or a pick at resolution (`…-latest-medium`), never stored in a model id; a pinned
  Abo id's suffix pins nothing. No level entry = the id as before.
- `withAgySessionGate` is per login, `sessionsPerLogin()` wide (default 1): the rest
  queue, logins run in parallel.
- Login pool (`src/lib/llm/gemini-cli-logins.ts`): an account owning logins rotates over
  exactly those, else the shared pool; an empty pool is refused, never borrowed. A login
  failing fast hands the call on and is benched (`› LOGIN_BENCH_MS`, Mirrors), apart from runs
  reaching `src/lib/llm/gemini-cli-agent.ts › FAILOVER_MAX_RUN_MS`. Renewal by a row with the
  server login's address, removal and the quota benches: `docs/llm-providers.md` §2.1.
- No API key in agy's env (the CLI would bill it).
- Token logins are Linux-only: the Mac never reads or mints them.
- ChatGPT-Abo (`codex-*`, `docs/llm-providers.md` §1.5): same personal gate, NO API fallback ever; the CLI gets no secret and no
  tool (`src/lib/llm/codex-config.ts`; a picture's run its image tool, `src/lib/llm/codex-image.ts`), its version is pinned in the `Dockerfile`; a refresh token counts once, so every run goes
  through `src/lib/llm/codex-login.ts › withCodexSlot`.
- Muse (`muse-*`, `docs/llm-providers.md` §1.3): not offered in this copy; effort pinned
  in `src/lib/llm/muse-models.ts › MUSE_EFFORT`.

## Mirrors

- ~ `src/lib/llm/gemini-cli-logins.ts › LOGIN_BENCH_MS` ↔ `docs/llm-providers.md › "benched for 5 min"`
- = `src/lib/llm/gemini-models.ts › SUBSCRIPTION_MODELS` ↔ `src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_MODELS`

## Recipes

`docs/recipes.md › R4` add or float a model · `docs/recipes.md › R5` the Abo provider
or its logins.

## Tests

`apikey`, `cli`, `cliserial`, `catalogue`, `cliexact`, `clilogins`, `cliflow`, `cliquota`, `codex`, `codexpicture`, `aipair`, `muse`.

## Deep dive

`docs/llm-providers.md` (§1.1 floating pickers, "Catalogue picks", "Thinking level",
§1.2 `subscriptionOnly`, §1.4 comparison, §1.5 ChatGPT-Abo, §1.6 both in turn, §2.1 logins).
