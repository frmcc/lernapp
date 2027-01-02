# LLM providers — how this app gets its generations

Read this before touching anything under `src/lib/llm/gemini-retry.ts`,
`src/lib/llm/gemini-file-transport.ts` (the File-API transport and the per-call deadline
`src/lib/llm/gemini-file-transport.ts › CALL_TIMEOUT_MS`), `src/lib/llm/gemini-cli-*.ts` or
`scripts/gemini-abo-relay.ts`.
Every non-obvious rule below was paid for with a live failure; the measurements
are recorded so nobody has to rediscover them.

---

## 1. The providers

One dispatcher — `generateContentWithRetry()` in `src/lib/llm/gemini-retry.ts` — picks
a provider **per step** from the model id, and falls back to the paid Gemini API
on *any* failure (never from the ChatGPT subscription, §1.5, nor with both subscriptions in turn, §1.6). A run therefore never dies on a provider; the worst case is
that it costs money — **unless the account carries the `subscriptionOnly` grant,
which trades that guarantee the other way round.** See §1.2.

| Model id prefix | Provider | Cost | Gate |
|---|---|---|---|
| `gemini-*` | Official Gemini API | user credits (`src/lib/billing/metering.ts › MODEL_PRICING`) | none |
| `gemini-cli-*` | Owner's **Google AI Pro** subscription via the Antigravity CLI (`agy`) | 0 credits | `subscriptionProvider`: the own-models grant (`modelOverride`) AND one of the owner's addresses (`GEMINI_SUBSCRIPTION_EMAILS`, empty = `ADMIN_EMAILS`) |
| `codex-*` | Owner's **ChatGPT** subscription via OpenAI's Codex CLI (`codex`) | 0 credits | the same `subscriptionProvider` (§1.5) |
| `muse-*` | **Muse Spark** via the Meta Model API, Contributor tier | user credits, Muse rate | not offered in this copy (§1.3) |

### 1.1 Both pickers FLOAT — but only one of them gets it for free
The API ids are Google's own `-latest` aliases, so `gemini-flash-latest`
becomes the newest Flash with no deploy. **agy has no such alias** — `agy
models` prints concrete ids only — so the subscription entries
(`gemini-cli-flash-latest`, `gemini-cli-pro-latest`, `gemini-cli-argon-latest`; a model of
another family: „Catalogue picks“ below) are resolved at dispatch
by `resolveGeminiCliSpec()`: it runs `agy models`, takes the newest version in
the tier that offers `GEMINI_CLI_EFFORT`, and caches that for 6 h (10 min on a
failed read). Three properties worth keeping:

* **It cannot fail a step.** An unreadable catalogue (agy down, token stale,
  output unparseable) falls back to a pinned base — 3.6 Flash / 3.1 Pro — so
  the worst case is a stale subscription model, never a failed run or a silent
  demotion to the metered API.
* **Listed is not servable — the LADDER covers the gap.** Measured 2026-08-27:
  `agy models` offered `gemini-3.7-flash` while every prod generation on it
  died in seconds with agy status `"CANCELED"` — same token and same agy
  1.1.21 that serve 3.1 Pro fine, and the identical call works on the dev
  box's keychain login (presumably a server-side entitlement the container's
  token lacks; re-minting it is the thing to try). So when
  the resolved newest FAILS (anything but a timeout or a user stop), the call
  retries once on the pinned base — still the subscription — and the failing
  base is **demoted for 30 min** so subsequent calls skip the wasted
  handshake; expiry re-probes automatically. Log lines:
  `[GeminiCLI] <base> is listed but not servable — demoted …` and, per
  resolution during the cooldown, `… (pinned — <base> demoted …)`. "Latest"
  may be stale for a cooldown; it can never be *worse* than the pinned id it
  replaced.
* **A newest model may reach for the shell.** 2026-09-23: `gemini-3.8-flash`
  asked for agy's `command` permission; headless auto-denied it and agy
  returned EMPTY, so the ladder served 3.6. The shell stays off (§5); every
  prompt opens with `src/lib/llm/gemini-cli-agent.ts › NO_SHELL_NOTE` instead.
* **The team's flash floor is the one exception** (owner, 2026-10-01: every
  team step on 3.8 Flash or newer, never 3.6). Team calls alone pass
  `generateContentWithRetry`'s opt-in `flashFloor`
  (`src/lib/team/team-models.ts › TEAM_ABO_FLASH_FLOOR`). For an Abo flash id
  under it an older pick or answer is raised to the floor (logged), a
  catalogue miss dispatches the floor, the demotion bench is ignored, and a
  failure neither ladders nor demotes nor falls back to the API: it throws
  `src/lib/llm/gemini-cli-catalogue.ts › GeminiCliFloorError` and the team
  queue retries. Pinned by `test:catalogue` and `test:teamlanes`.
* **It resolves where the login is.** `geminiCliSpawn` resolves on the machine
  that owns the login — in prod, the app's container itself (the rented server;
  Cloud Run on the way back). A re-armed
  relay (§3) would receive the alias id and resolve it against its own
  catalogue, so prod would not need to know.
* **It is gated.** `agy models` goes through `withAgySessionGate` like any
  spawn (§5) — probably needless for a catalogue fetch, but free: its call
  queues for that gate anyway.

`GEMINI_CLI_MODEL_FLASH` / `_PRO` still outrank the catalogue, for a rename
Google ships faster than a deploy — **on a machine that reads a `.env`.**
Neither is in `deploy-gcp.sh`'s `--set-env-vars` allowlist (which `deploy-vps.sh`
reads too), so neither reaches prod: there, repointing a pinned base is a code change.
A new family or vendor is not — it is switched on in Settings › „KI“ without a
deploy ([owner, 2026-11-19], "Catalogue picks" below). Pinned ids the picker
retired (`gemini-cli-3.6-flash-high` and friends) are upgraded to the matching
alias via `SUBSCRIPTION_MODEL_UPGRADES`, so no stored profile keeps a stale
model — the opposite of the API side's legacy ids, which stay pinned because
their *price* is what would change under the user. Pinned by
`npm run test:catalogue`.

The subscription provider is **strictly personal**. The gate is enforced
server-side at dispatch, not just in the UI, because SaaS traffic on a personal
subscription would both exhaust it and breach its terms:
`src/lib/llm/gemini-cli-agent.ts › geminiCliAllowedForUser` reads
`subscriptionProvider`, which `src/lib/access/access.ts › accessFor` sets only for an
account with the own-models grant AND an address on `GEMINI_SUBSCRIPTION_EMAILS`. The
grant alone never opens it.

### 1.2 `subscriptionOnly` — the fallback, switched off
A grant per account (column `subscriptionOnlyOverride`), on for the owner's (`src/lib/access/owner-setup.ts`).
With it, a `gemini-cli-*` step the subscription cannot serve **fails** —
`SubscriptionOnlyError`, nothing billed, nothing persisted, the run is
retryable — instead of being served by the metered API. There are exactly three
refusal points, all in the dispatch block of `gemini-retry.ts`:

1. the subscription call itself failed (quota, stale token, relay offline, agy error),
2. the payload is not CLI-servable (audio, a File-API part, or over the 32 MB attachment cap),
3. the provider is not available for this account at all (credentials/relay missing).

**It cannot brick an account.** `accessFor` AND-s the flag with
`subscriptionProvider` (own-models grant AND `GEMINI_SUBSCRIPTION_EMAILS`), so
ticking it for someone who never had the subscription is inert, and a failed access lookup resolves to *keeping* the
fallback. What it does **not** cover, deliberately:

* **a deliberately chosen API model.** The grant removes the *fallback*; it does
  not forbid `gemini-flash-latest` if that is what the account is pinned to.
  Point the account at `gemini-cli-*` models (Settings) or the grant has nothing
  to act on.
* **GCS archival of the lecture file**, which is storage, not a model call.

(The tutor chat's exception — it streamed on the API alias, its voice-line turns on the
Abo as step `tutor_voice` — left with v1 on 2026-11-29: the original project's archive.)

### 1.3 Muse Spark — the Meta Model API
`muse-spark-1.3-contributor` (`src/lib/llm/muse-models.ts › MUSE_MODELS`) is not
offered in this copy: the save endpoint accepts a Muse id only where the stored config already
holds it, and nothing creates one. Why: on the **Contributor tier** Meta may train on
prompts and completions, and its terms forbid personal data in them. Lecture PDFs are
the easy case; graded answers (the graders' input) are a student's work — pin
Muse per step when that matters.

* **Effort pinned to `xhigh`** (`src/lib/llm/muse-models.ts › MUSE_EFFORT`), never read
  off an id: the highest level the Contributor ids accept. `max` exists only on
  Standard-tier `muse-spark-1.3` and 400s on `-contributor` (Meta docs, 2026-09-22).
* **Responses API, streamed, `store: false`** (`src/lib/llm/muse-api.ts › museGenerate`):
  a long non-streamed call gets Meta's 504, and only the stream's `response.completed`
  documents usage. 15-min deadline per call; a stop is polled every 15 s. A 400 naming
  `max_output_tokens` or `store` is re-sent once without it, and it stays off.
* **Every failure goes to `gemini-pro-latest`** (`src/lib/llm/muse-dispatch.ts › generateWithMuse`):
  no key, a request Muse cannot take (audio, a File-API part, an untranslated config
  field, a PDF over 100 pages — Meta reads only the first 100, and keeps 50 page images
  per request), or a call that failed twice (the one retry is for 429/5xx/network only).
  `subscriptionOnly` does not apply. Log lines: `[Muse] …`.
* **Metered like the API** (`src/lib/billing/metering.ts › MODEL_PRICING`, backend
  `meta`); Meta's `output_tokens` already contains the reasoning tokens.
* **Never for a streamed chat**: an xhigh reasoner takes minutes to its first token —
  why v1's tutor chat (gone since 2026-11-29) streamed on the app default.
* **Reachable from Germany** (2026-09-23): a key issued to the owner served a live call
  from the Mac in 8 s, PDF read, usage reported — although Meta names no EU country
  list. `npx tsx scripts/muse-smoke.ts` repeats that check for the configured key.

### 1.4 Comparison mode (Vergleichsmodus) — retired
It ran only on v1's uploads and gradings and left with v1 on 2026-11-29 (the original project's archive). Its lane
context stays in `src/lib/llm/compare-lanes.ts`: the dispatcher reports each served call into it, and the team-lanes
suite opens one to see which model served a call.

### 1.5 The ChatGPT subscription — OpenAI's Codex CLI
The third source in Settings › „KI“: everything the app runs goes to the owner's ChatGPT account. Files: `src/lib/llm/codex-models.ts`
(ids), `codex-config.ts` (the CLI's switches), `codex-process.ts` (a run), `codex-payload.ts` (PDFs), `codex-login.ts` (the stored
sign-in), `codex-login-flow.ts` (signing in), `codex-errors.ts`, `codex-dispatch.ts`. Each header holds what was measured on
codex-cli 0.180.0 (2027-01-02), against a local stand-in for OpenAI's server. **Not yet seen by anyone: a sign-in and a call on a real
ChatGPT account.**

* **No fallback, for anyone.** A failed step throws `CodexGenerationError`; the queue retries it or waits by its text
  (`src/lib/llm/codex-errors.ts › codexFailure`): a limit until the reset it names, a refused sign-in until the owner signs in again.
* **Models float** like the others: `codex-sol-latest` is the newest Sol on the account's own list (`codex debug models`, kept
  6 h). One fixed thinking level, `src/lib/llm/codex-models.ts › CODEX_EFFORT`.
* **A plain model call, not an agent.** The CLI gets the step's instruction in place of its own, and no shell, file, web or plugin
  tool: it reads uploaded material, and nothing written there may run something on the server. Its environment is an allowlist
  without any key. That is why the Dockerfile **pins** the version. To raise it: change `CODEX_VERSION`, run one call with the new CLI
  and look at the `tools` of its request, adjust `src/lib/llm/codex-config.ts`.
* **PDFs go as page pictures** with their text layer beside them (poppler, in the image): Codex reads no PDF. At most
  `src/lib/llm/codex-payload.ts › CODEX_MAX_PAGES` pages a call; above it the step fails instead of reading half.
* **The sign-in renews itself, and each refresh token counts once.** So it lives in one folder per process, is written back to
  `GlobalConfig.codexAuthEnc` after every renewal, and a run whose token is about to expire runs alone
  (`src/lib/llm/codex-login.ts › withCodexSlot`; otherwise `› CODEX_SLOTS` at once). Never copy the sign-in of a computer onto the
  server or the other way: each renewal would end the other one.
* **Signing in** is OpenAI's device code: the app shows a code, he enters it on OpenAI's page, nothing is pasted back. ChatGPT
  allows it once device codes are switched on in its security settings.
* **What OpenAI says** (learn.chatgpt.com/docs/auth, 2027-01-02): API keys are the recommended way to automate; a ChatGPT
  sign-in is allowed for trusted private automation, on one machine. So: the owner's own account on his own server, never shared.
  The quota is the one his ChatGPT uses (a 5-hour window, on some plans a weekly one).
* **The quota** is read before it runs out: `codex app-server` names both windows with their resets, runs no model and spends
  nothing (`src/lib/llm/codex-quota.ts`). It is one more account in the sidebar meter.
* **Merkbilder** come from the CLI's own image tool (`src/lib/llm/codex-image.ts`), switched on for that run alone. They count on the
  same quota, by OpenAI's word 3–5 times as much as a text, and not on its free plan; a picture holds no slot of the queue.
* An OpenAI API key is no source of this app.

Logs: `[Codex] … served by …`. Suite: `npm run test:codex`.

### 1.6 Both subscriptions in turn
„Beide Abos“ in Settings › „KI“: a Google default model with a ChatGPT one beside it (`AppConfig.aiPairModel`,
`src/lib/llm/ai-source.ts › aiChoiceOf`). The rules stand in the head of `src/lib/llm/subscription-pair.ts`:

* **The queue** has the lanes of both, so they work side by side (`src/lib/team/team-drain.ts › teamLanes`). Background work is
  left to an idle lane of the side with clearly more quota (`› leanOf`); a side that is out takes nothing.
* **Any single call** goes to the side with clearly more left, else in turn. If that side cannot serve it, the other takes the
  same call at once; no paid API ever does, whatever `subscriptionOnly` says. With both out, the failure names both resets and
  the queue waits for the sooner.
* **Models:** „Modell für alles“ once per side. A pick for one task counts on the side its model belongs to.
* **Merkbilder** follow the same rules, with a state of their own for who is out (`src/lib/llm/subscription-picture.ts`).
* **One account signed out or refused:** the other serves alone.

Logs: `[pair] … handing the call to …`. Suite: `npm run test:aipair`.

### Argon — a pick at `low`, and Flash's stand-in (both ways)
[owner, 2026-11-06] **Gemini 4 Argon is a tier of its own:** `gemini-cli-argon-latest` („Argon
(neueste)“) resolves per dispatch to the newest Argon the login's catalogue lists at `low`
(pinned fallback `gemini-4-argon`, env pin `GEMINI_CLI_MODEL_ARGON`) and runs at
`gemini-cli-models.ts › GEMINI_CLI_ARGON_EFFORT` („low“) unless the account set a level („Thinking
level“ below) — in any picker, and per team role
(`docs/concepts-team-models.md › "Modelle je Rolle"`). Under the team's floor it keeps the team's rules
(no ladder, no demotion, no API). Its API fallback, where one is allowed, is the API's pro.

**Stand-ins** rest on a premise now unverified: that Google meters the Abo per model. agy 1.5.12's
`/usage` (2026-11-26, §2.1) shows ONE weekly and ONE 5-hour limit for all Gemini models of a login, and
whether Argon still serves a login whose Flash is out was not re-measured. agy's quota text names no model („Individual quota
reached … Resets in 2h3m18s“, „Your AI credits balance is too low“). So when a **Flash** call answers
a quota-out text, that login's Flash is out until the named reset (else 30 min) and the same call runs
on Argon at `low`; when an **Argon** call does (or agy refuses Argon: unknown, CANCELED), its calls
run on the newest Flash at `high`, never below the team's floor (`src/lib/llm/gemini-cli-standin.ts`,
bases from `gemini-cli-catalogue.ts › standInBases`; no Argon listed → no stand-in). Until the reset
every call of that tier on the login goes to the other at once — the progress label and „served by“
name it — then it is tried again. The stand-in's quota out too → the call fails naming **both**, the
sooner reset first: a quota wait for the team queue and the login bench. agy refusing the stand-in →
it sits out 30 min and the first answer stands (the floor's failure; a call outside the floor ladders to
its pinned base as before, never from the pinned base itself). Per login and per instance; a pro call never. Suite:
`npm run test:cliargon`.

### Catalogue picks — a new model without a deploy
[owner, 2026-11-19] The floating ids follow new VERSIONS of Flash, Pro and Argon; a new family or
another vendor's entry was a code change (that day agy 1.4.12 listed Gemini 4 Neon, Argon and
Hydrogen, 3.8 Flash, Claude Opus and Sonnet 5.5, GPT-OSS — and no Pro at all). **Settings ›
„KI“** (its model list) reads the list on the server (`gemini-cli-check.ts › readGeminiCliCatalogue`: one
`agy models` on the admin's first free login, no quota), shows what each floating id runs as, and
switches any listed MODEL on or off (`GlobalConfig.aboModels`, `gemini-cli-exact-store.ts`). A
switched-on model is in every Abo picker: the select for everything and the sheet per task. Its app id carries the catalogue id — `gemini-cli-exact-gemini-4-neon` → `--model
gemini-4-neon` — so dispatch needs no lookup and an account's stored pick keeps running after the
model is switched off (`gemini-cli-exact.ts`, rules in its header). Exact: no floating, no env pin, no
ladder; a newer version is a new pick. Under the team's floor a pick is bound like a Flash id (no API
fallback, the queue retries; only a picked Flash below the floor is raised); the stand-ins read the
base, so a picked Flash or Argon out of quota is stood in for like the floating one. „Testen“
(`› testGeminiCliModel`) sends one short call on the admin's pool: listed is not servable. Suite:
`npm run test:cliexact`.

**One list, and what he hides** (`picker-models.ts`): every select lists the Abo first (floating ids, then
picks), then the paid API, then Muse, in groups. Any BUILT-IN model — the dead „Pro (neueste)“, an API alias,
Muse — can be hidden (route action `hide`; stored beside the picks as `{ picks, hidden }`; no button for it since the admin page left). Hiding
only stops offering: an account that holds the model keeps running it and still sees it listed, and the save
endpoints accept it as before.

### Thinking level: `high` by default, the account's own where it sets one
`GEMINI_CLI_EFFORT` (`gemini-cli-models.ts`) is the reasoning effort of every
subscription call nobody set a level for, but the floating Argon's (above: `GEMINI_CLI_ARGON_EFFORT`,
„low“, picked or standing in). It is not read off a stored model id: `gemini-cli-3.1-pro-low`
saved before the pin, a pinned `gemini-cli-3.8-flash-medium`, and every offered
model dispatch as `--effort high`. The default is a constant because the call costs
subscription quota rather than credits — and a run that quietly thought less
is indistinguishable, after the fact, from one that did not.

[owner, 2026-11-19] **The account's own level** („change the effort level for each section in the
pipeline or in general for a model“): a level per step or team role, and one per model. Both live in
`AppConfig.stepModels` under
keys no step uses — `effort:step:<step key>` (a role: `effort:step:team:<role>`) and
`effort:model:<model id>` — and the step's own wins (`step-models.ts › modelWithEffort`). The level
is JOINED to the model id at resolution (`modelForStep`, `team-models.ts › teamModelFor`), never
stored in one: `gemini-cli-flash-latest-medium` is the newest Flash at `medium`,
`gemini-cli-exact-gemini-4-neon-xhigh` Neon at `xhigh`, and the progress line and „served by“ name
it. Only a floating id or a catalogue pick takes one; the API, Muse, a pinned Abo id and every
account without level entries resolve byte for byte as before. The pickers offer listed levels only
(a pick's own; low, medium, high for a floating id): one agy does not know is refused and the call
runs without (`EFFORT_UNSUPPORTED`, below). The stand-ins keep their own levels.

### One place: Settings › „KI“
The admin page is gone; everything about the AI is one tab of the settings, seen by the owner's account only
(`src/components/settings/AiSettings.tsx`, route `src/app/api/admin/ai/route.ts`):

- **The source**: „Google-Abo“ or „Bezahlte API“, one at a time (`ai-source.ts › AiSource`). It is not a column: it
  is the provider of the account's default model (`AppConfig.aiModel`). Choosing one writes that model and takes
  away every pick of the other source, so on the subscription nothing can cost money. A source that is not ready
  (no Google login, no key) opens its panel and becomes the source once it is.
- **Google logins** (`AboLoginPanel.tsx`, §2.1) and **the API key** (`ApiKeyPanel.tsx`, `gemini-api-key.ts`): the
  key is checked with a free call, stored sealed in `GlobalConfig.geminiApiKeyEnc`, read per call and never returned
  by the API; one in the env (`GEMINI_API_KEY`) serves while none is stored. A login or key that arrives wakes the
  tasks that waited for it (`src/lib/team/team-kick.ts › resumeAfterAiSetup`).
- **„Modell“** for everything is the „Themen-Scan“ key (`concept-team-contract.ts › FLASH_STEP_KEY`), with the level of
  that model beside it (`effort:model:<id>`, also what „Testen“ sends); **„Je Aufgabe ein eigenes Modell“** a role's own
  model and level (`StepCustomizeModal.tsx`, rows in `src/lib/team/team-role-picks.ts › TEAM_ROLE_GROUPS`).
- **„Weitere Modelle aus deinem Abo“** (`AboModelList.tsx`): the catalogue picks above.

Before anything is queued, `ai-setup.ts › aiMissing` answers with what is missing and where to enter it. The per-step
keys named after v1's steps still count where one is stored; no control writes them.

The pin held for v1's tutor **voice line** too, until it left on 2026-11-29 (2026-08-26:
`medium` was not faster than `high`; the measurement, history now, is in
the original project's archive).
Re-measure before reintroducing an override; the burden of proof is a
reproducible latency win.

Two consequences worth knowing:

* The env overrides `GEMINI_CLI_EFFORT_PRO` / `_FLASH` are **gone** (2026-08-05,
  why: the archive); such a line is ignored. `GEMINI_CLI_MODEL_PRO` / `_FLASH`
  stay — repointing a renamed *base id* says nothing about how hard it thinks.
* A model whose catalogue has **no `high` level** (`gpt-oss-120b-medium`, models
  that reject `--effort` outright) is not sent to the paid API for it. agy
  rejects the selection before the conversation is created, and the dispatcher
  spends its last attempt on the bare id (`EFFORT_UNSUPPORTED` → no `--effort`),
  so the step still runs on the subscription, at that model's own default depth.
> The Claude subscription provider and the AI-Studio wrapper were removed on
> 2026-07-31 (why: the original project's archive). Their DB columns
> (`wrapperMode`, `wrapperModules`, `fileTransport`, `wrapperOverride`) stay on
> purpose — dropping columns from prod Turso is risk without reward.

### The metering trap
When a subscription call fails, `src/lib/llm/gemini-retry.ts › generateContentWithRetry`
sets `modelName = geminiCliApiFallbackModel(modelName)` **before** metering — the API
alias of the same tier, `gemini-flash-latest` or `gemini-pro-latest`
(`src/lib/llm/gemini-cli-models.ts › geminiCliApiFallbackModel`). A demoted CLI call is
therefore logged under that API model. **The admin table and `TokenUsageLog` cannot
prove which provider served a step.** Use the progress messages (task tray) or the Cloud Run
log lines:

```
[GeminiCLI] <step> served by gemini-3.1-pro-high (… — subscription, not billed) ← subscription
[GeminiCLI] <step> failed (…) — falling back to the Gemini API                  ← paid
```
Both that line and the task-tray progress message name the selection **agy was
actually given** — base id plus the pinned effort — not the stored model id, so
they are also where you read back that a step really ran at `high`.

`backend` on a `TokenUsageLog` row (`gemini-cli` / `official`) is
written only on the success path, so it *is* trustworthy when present.

---

## 2. Gemini-Abo: why it needs infrastructure at all

`agy` authenticates like a human: it prints a Google URL, you approve, and it
stores the credential **on that machine**. Two consequences:

1. **Cloud Run cannot log in.** No terminal, no browser, no persistent disk;
   every container is recreated from the image and destroyed again.
2. The credential's *storage location is OS-specific* — and this is the trap that
   cost the most time:

| Machine | Where agy's live credential actually is |
|---|---|
| macOS | **login Keychain**, service `gemini`, account `antigravity`. HOME-bound: an ephemeral `$HOME` fails auth even on macOS (measured). |
| Linux | **`~/.gemini/antigravity-cli/antigravity-oauth-token`** — JSON: `auth_method`, `token`, `id_token_email` (older: `id_token`). |

`~/.gemini/oauth_creds.json` on macOS belongs to the **classic** Gemini CLI (a
different OAuth client — agy runs never touch its mtime). Shipping it, or the
macOS keychain blob, into a container fails with
`authentication failed or timed out`. Only a **Linux-issued** token file is
portable into `GEMINI_CLI_OAUTH_CREDS`.

`createCliHome()` (`gemini-cli-runtime.ts`) writes that env var back to exactly the
Linux path above, inside a private 0700 ephemeral `$HOME`.

> A headless Linux box with no keyring runs agy fine (verified 2026-07-31); what a
> container lacks is the login, not the ability to run. The upstream issue and the
> measurement: the original project's archive.

### 2.1 More than one login — modules take turns

One account's subscription fails after several modules back to back, so the
pool can hold more than one agy login (`src/lib/llm/gemini-cli-logins.ts`,
managed in Settings › „KI“):

* **The deployment's own login comes first** — whatever the table above
  says this machine authenticates with (`GEMINI_CLI_OAUTH_CREDS` in prod).
  Any row with its address, paused too, *supersedes* it (`supersedesBuiltin`):
  a dead env token is renewed in the panel, no redeploy; pausing the row pauses
  the account. *Entfernen* (or deleting that row) sets
  `GlobalConfig.builtinLoginRemoved`: in no pool, reservation kept, until
  *Wiederherstellen*. Extra logins are `GeminiCliLogin` rows holding a
  **Linux-issued** token — the same artifact as above; the panel refuses the
  macOS keychain blob and the classic `oauth_creds.json` on paste —
  AES-encrypted under their own `uni-crypto.ts` key domain, write-only in the API.
* **One pool per web-app account.** A login can be *reserved* for one app
  account (`ownerUserId`; the own login's reservation is
  `GlobalConfig.builtinLoginUserId`). Own beats shared: an account that owns
  logins rotates over exactly those — never a shared login, never the server
  login unless reserved for it — so two people on two app accounts never land
  on each other's subscription or move each other's turn. An account that owns
  nothing sees the shared pool: the server login if unreserved plus every
  unreserved row. An **empty** pool (all reserved for others, paused or
  removed) gets `GeminiCliGenerationError`, never a borrowed subscription: API
  fallback or the `subscriptionOnly` failure. The allowlist gate of §1.2 stays
  the hard rule underneath; the panel flags a reserved-for account that is not
  on it. Pinned by `test:clilogins` (`accounts`).
* **One module, one turn.** `withGeminiCliModuleRotation` wraps each module (a ladder upload,
  graded batch or refill); its first
  subscription call claims the login after its pool's cursor —
  `AppConfig.cliLoginCursor` for an owning account, `GlobalConfig.cliLoginCursor`
  for the shared pool — and every later call of that module starts there. The
  cursor moves by compare-and-set, so the order survives cold starts and holds
  across instances. A module that never reaches the subscription takes no turn.
* **Between modules** — the team's calls —
  a call starts on the login whose turn is *next*, without moving the cursor:
  the account that sat the last module out does the in-between work — [P9i2]
  unless an unbenched one is less busy (per instance).
* **Failover.** A login that fails *fast* hands the call on and is
  benched for 5 min (to the back, never out); [P9i2] with 2+ logins a quota
  text benches it to its „Resets in …“ + 2 min (≤ 7 d); a quota or credits
  text naming none 30 min, a rate limit 5 min (`loginQuotaBenchUntil`; never
  shortened, per instance; `clearGeminiCliLoginBench` ends it). Its error names
  every login. "Fast" is agy's run time under 5 min (Cloud Run's 60-min cap allowed no
  second long attempt), never the message: agy's auth failure says
  `authentication failed or timed out`. A user stop never fails over; the
  `subscriptionOnly` timeout retry starts on another login unless it sits out
  a reset.
* **One command line per call.** agy takes the whole prompt as ONE argument;
  Linux refuses one of ≥ 128 KiB (`src/lib/llm/gemini-cli-process.ts ›
  AGY_ARG_MAX_BYTES`; macOS none), so there it is refused before the gate
  (`src/lib/llm/gemini-cli-process.ts › agyPromptRefusal`). `src/lib/llm/gemini-cli-process.ts ›
  runAgy` drops U+0000; an argv Node still refuses (E2BIG, `ERR_INVALID_ARG_*`)
  is a `GeminiCliPromptRefusedError`. Either way: no spawn, failover, bench or
  `lastError`; a team task fails as permanent. Send less:
  `src/lib/quiz/team-prompts.ts › argvBudget`.
* **Catalogue, demotions and the session gate are per login** (§1.1, §5) —
  what one token serves says nothing about another; two accounts run side by
  side.
* **Token logins are Linux-only** (`tokenLoginsEnabled`). macOS agy uses only
  the keychain, and `saas-personal` (3001) reads prod's database, where the
  rows live — using them there would fail every other module over and mark
  working rows failed; reservations and the removal flag count only where rows
  are read. `GEMINI_CLI_TOKEN_LOGINS` overrides (§4).
* **With no row added, dispatch is byte-identical to before** — no turn claimed,
  no account in any line. With rows, the progress message and the log line name
  the account: `[GeminiCLI] <step> served by <model> via <account> (…)`.

**Adding an account is a button** — *Konto hinzufügen* in the panel
(`src/lib/llm/gemini-cli-login-flow.ts`). The server runs agy's own Google login
*inside the container*, the one place that yields the right artifact (Linux,
no keyring → a token file). What agy 1.6.6 does, measured 2026-12-31, is the
design:

* `agy login --no-browser` (since 1.5.28) prints a Google URL whose
  `redirect_uri` is `https://antigravity.google/oauth-callback` — **not a
  loopback** — then `Paste the authorization code (or full callback URL) and
  press Enter:`. Until 1.6.5 print mode asked the same way and the flow used
  it; 1.6.6 fails there at once („Run 'agy login'“). The hosted callback page
  shows the code with a *Copy to Clipboard* button and hands it to nobody
  (no localhost relay, no `postMessage` to the opener — its source was read).
  So the code can never reach the server by itself: **one paste by the owner
  is inherent**; everything around it is automated.
* The flow runs agy under `script`'s pseudo-terminal (print mode read the code
  only from a terminal) and types the code into it. A fake code typed that way
  came back `oauth2: "invalid_grant" "Bad Request"` — the input path is real.
  On Linux `script` outlives agy while its stdin is open, so agy's end is read
  from a file its shell writes: a refused code is reported at once.
* agy gives up after five minutes; ours is shorter,
  `src/lib/llm/gemini-cli-login-flow.ts › LOGIN_WINDOW_MS`, counted from the printed URL;
  the panel shows the countdown, expiry is a plain retry.
* The flow streams `url → exchanging → done|failed` on the start request,
  served by construction by the instance running agy. The pasted
  code is a second request and may land on **another** Cloud Run instance,
  so it goes through `GeminiCliLoginFlow.code` — a row the agy instance polls
  — never through instance memory. The token is harvested from the
  ephemeral HOME once the file is there and agy has ended (or ten seconds later: it
  looks the address up after the token), the account read out of it,
  and the row upserted: a known address gets a fresh token and is re-enabled.
  The server login's own address too — its row then supersedes it.
* Gated by `tokenLoginsEnabled()` like dispatch (a Mac's lands in the Keychain).

The manual fallback (collapsed in the panel): mint the token on any Linux box
with a fresh `HOME`, paste it with the address. *Prüfen*
runs one `agy models` on a stored token — proves the login authenticates,
costs no quota, says nothing about which models serve (listed ≠ servable, §1.1).

**Quota per login** (`agy -p "/usage"`, print mode: no quota spent). Measured on agy 1.5.12
(2026-11-26): `command.data.groups[]`, each group with one `weekly` and one `5h` bucket
(`remaining_fraction`, `reset_time`; 1970 = untouched). All Gemini models of a login share ONE
such pair, Claude and GPT are a second group. Whether Argon still serves a login whose Flash
answered „quota reached“ (the stand-ins' premise, §1) was not re-measured.
`src/lib/llm/gemini-cli-quota.ts › aboQuotaView` reads every login (ten-minute cache; a read
waits in line behind a generation and lands between two of its calls).
`src/lib/llm/gemini-cli-quota-total.ts › aboQuotaTotal` folds the asking account's logins into
one share per window, the mean: the owner's sidebar meter
(`src/components/llm/AboQuotaMeter.tsx › AboQuotaMeter`, „5 h“ and „Woche“ with the time to the
reset; a press lists every login: `src/components/llm/AboQuotaDetails.tsx › AboQuotaDetails`). A used-up
week empties that login's 5 hours. The dashboard's per-login card is gone ([owner, 2026-11-26]).

---

## 3. The relay — inert, archived

Prod does not use a relay: `GEMINI_CLI_RELAY_URL` is empty and the subscription is served
in-container (§2). How the relay worked and how to re-arm it: the original project's archive.

---

## 4. Environment variables

Local `.env` is gitignored and **must never be committed or printed**.
`deploy-gcp.sh` forwards an explicit allowlist to Cloud Run, and `deploy-vps.sh`
writes the same names (plus `SPEECH_PROJECT_ID`) into the rented server's
`/opt/srs/app.env` — a variable missing from `deploy-gcp.sh › ENV_NAMES` simply does
not exist in prod. Every variable the
code reads, where it is read and whether prod receives it is generated in
`docs/map/tooling.md`; the table below only explains the provider's own switches.

| Variable | Meaning |
|---|---|
| `GEMINI_SUBSCRIPTION_EMAILS` | the address half of the subscription gate (the other half is the own-models grant, §1) — prod + local |
| `GEMINI_CLI_LOCAL_LOGIN=1` | use *this machine's* agy login; set by the relay and the local dev scripts |
| `GEMINI_CLI_OAUTH_CREDS` | Linux token file content (raw or base64) for containers |
| `GEMINI_CLI_RELAY_URL` / `_SECRET` | delegate to a relay instead of spawning agy — **empty in prod**, which is what keeps the relay inert (§3) |
| `GEMINI_CLI_ALLOW_ATTACHMENTS=0` | opt out of CLI-served attachments (default: on) |
| `GEMINI_CLI_SESSIONS_PER_LOGIN` | agy sessions per login at once (§5): 1–8, else 1. Not in the deploy allowlist: prod runs 1 |
| `GEMINI_CLI_TOKEN_LOGINS=1` / `=0` | force the extra logins of §2.1 on / off. Default: on for Linux without `GEMINI_CLI_LOCAL_LOGIN` (the container), off everywhere else. Not in the deploy allowlist — prod needs no override |
| `META_MODEL_API_KEY` | Muse (§1.3); empty → Gemini serves every Muse step. Meta documents keys with `\|` (issued ones may use `_`): single quotes in `.env`, and `deploy-gcp.sh` forwards it as `b64:…` |

> **Env-leak trap (bit us live):** `.env` carries the *prod-only*
> `GEMINI_CLI_OAUTH_CREDS`/`GEMINI_CLI_RELAY_URL`. On a local machine either one
> derails dispatch (ephemeral-HOME auth that macOS agy cannot serve / a call
> relayed back to itself). `scripts/dev-local.sh`, `scripts/personal-local.sh`
> and the relay all clear them with `""`. **Do not remove those lines.**

---

## 5. Attachments (PDFs) through the CLI — four measured traps

Headless `agy` soft-denies any tool that would prompt, so a denied read returns
**status SUCCESS with an EMPTY response**, reason only on stderr. `runAgy()`
turns that into a throw → API fallback: fail-safe, never a silently unread
document. Getting the read *allowed* needed all four:

1. The `read_file` allow-rule must be written to the **real** `$HOME` too — an
   ephemeral home cannot authenticate.
2. **Only** the parameterised form `read_file(<path>)`. A bare `"read_file"`
   alongside it voids the entire allow-list.
3. `os.tmpdir()` yields `/var/folders/…` on macOS while agy resolves
   `/private/var/…` — the workspace path must be `realpath`'d or the rule never
   matches.
4. A rule whose file no longer exists poisons the list, **and** agy up to 1.1.x
   wiped `settings.json` once read (1.2.11 keeps it). Two concurrent attachment
   runs on one shared home thus left the loser unauthorised (reliably one of
   the two Co-Prüfer, ~145k credits each). Writes keep only live rules, under a
   per-file lock, via temp file + rename; each call takes its rule out before
   its files go (`releaseCliGuardrails`). The lock is per process: one process
   per real home.

### Concurrent sessions can get PARKED — a gate per account, 1 wide by default

`withAgySessionGate` runs at most `sessionsPerLogin()` agy sessions per login
(`GEMINI_CLI_SESSIONS_PER_LOGIN`, 1–8, default 1), attachments or not; further
calls queue oldest first and say so (`progress-tags.ts`: *waiting for a free
account*). Each login of §2.1 has its own gate; the width is per process. At 1,
a fan-out on one account (a team run's parallel roles) runs back to back;
wider, its attachment calls start ≥ 1 s apart (run 8's unread Reader part).

**Why 1:** in prod (in-container OAuth path) sessions that lost the creation
race hung silently until the 30-min backstop failed the run: 2026-08-25 three of
five co-examiners, 2026-08-17 one of five (the original project's archive).
**Measured 2026-10-03** on the Mac's keychain login (agy 1.2.11,
`gemini-3.8-flash`, effort high): 20/20 plain and 20/20 PDF calls served, 19 + 19
of them 2–6 at once, none parked; ~12.7k tokens in, 2.4–6.5k out (the one
serial call 10k). With the release step, 26/26 PDF calls started 1–4 s apart
(finishes overlapping starts) read their own file. **Unmeasured:** heavy calls,
quota at width > 1, and prod's Linux token path, where August parked. Prod stays
at 1 (not in `deploy-gcp.sh`'s `ENV_NAMES`) until the owner measures it.

Sessions per client IP: **unmeasured**; §2.1's bench and failover are the net.
A `subscriptionOnly` step that still times out gets one fresh-session retry in
`gemini-retry.ts`. Pinned by `npm run test:cliserial` (width 1 serial; width 3:
at most three, oldest first; the real home's rules) and `test:clilogins`
(`parallel`: two logins overlap, a third module queues and says so).

Attachment prompts carry an explicit **read-completely** demand. Measured:
agy reaches page 30 of 30 and cites page numbers correctly, and obeys a
system instruction the user text never mentions — but an incurious prompt (a
blueprint asks for a learning map, not "all codes") gives it no reason to page
to the end.

**Not verified:** whether image-only content (diagrams, formula screenshots) in
a real lecture PDF is examined: the prompt asks for it and agy reaches the
last page, but "reached the page" is not "looked at the diagram on it".

### Stalls — one `[GeminiCLI] stall:` line per backstop kill

[owner, 2026-11-05] A call the generation backstop kills („timed out after 20 min“) is a stall, not a slow tail.
`runAgy` settles on `close` only, so the backstop first logs what it found (`src/lib/llm/gemini-cli-stall.ts ›
logAgyStall`): agy's exit if it came (then a process it started holds its pipes, and a SUCCESS envelope is a finished
reply thrown away), the envelope's status and reply length, output sizes and the last output's time, agy's state, CPU
and wait while it runs, the processes started during the call (Linux `/proc`) and stderr's filtered tail — never the
prompt or the reply. Pinned by `npm run test:clistall`.

**The linger** ([owner, 2026-11-06], `gemini-cli-process.ts › AGY_LINGER_MS`): the first five lines (2026-11-05:
one builder, four of ten verifiers) all showed agy still running, idle, with a finished SUCCESS envelope printed at
181–347 s — since 1.1.27 `-p` waits for its session shutdown after printing, which our throwaway homes never read.
Now a complete envelope gives agy 30 s to exit; then the call settles from it (same checks as `close`) and agy is
killed, child only, with one `[GeminiCLI] lingered:` line. Served calls exit within seconds of their answer.

---

## 6. Cost shape of one generation

v1's cost shape (the topic split, the five-call generation, its call-adding grants and the measured wall-clock)
left with v1 on 2026-11-29: the original project's archive. Konzept-Lernen's budgets are root rule 7
(`docs/concepts-team.md`): the ladder's upload 2 calls, a graded batch 2; the team's runs under a call cap
each. `subscriptionOnly` (§1.2) is the one grant left that changes a run's cost: nothing is billed, and a step
the subscription cannot serve fails.

---

## 7. Verifying a change

* Offline suites, all LLM-free: the full list is `tests/suites.json` (generated
  into `docs/map/tooling.md`; each suite's header says what it pins), and
  `node tests/run.mjs --affected <path>` names the ones a change reaches. This
  provider's own: `npm run test:cli` (model → base + pinned effort),
  `npm run test:cliserial` (the per-login session gate and its width, §5),
  `npm run test:catalogue` (floating aliases, §1.1), `npm run test:cliargon` (the Flash
  stand-in), `npm run test:clistall` (stall line, linger, §5), `npm run test:clilogins` (the
  login pool, §2.1), `npm run test:cliflow` (*Konto hinzufügen*, §2.1), Muse
  `npm run test:muse` (§1.3; live: `scripts/muse-smoke.ts`); prompts: `npm run test:prompts`,
  `npm run test:parity`, `npm run test:snapshot`.
* Local dev: `scripts/dev-local.sh` (port 3002, isolated `dev-local.db`,
  `guest@local.test` is admin). **Never point `DATABASE_URL` at prod Turso.**
* Test content must not be chemistry/biology — safety classifiers refuse.
  Use statistics/maths.

### Runbook — "the run failed instead of falling back"
The account has the `subscriptionOnly` grant (§1.2). The thrown message names
the step and the reason; the same reason is in the app's log (on the server:
`docker logs srs-app-1`; Cloud Run's log for the old address) as
`[GeminiCLI] <step>: … — API fallback is OFF for this account`. Work the list
below as usual — the causes are identical, only the consequence changed. Untick
the grant to get the (metered) fallback back: the
resolver caches for 60s, so the next run picks it up. The way for the person is Settings › „KI“ ›
„Bezahlte API“.

### Runbook — "it fell back to the API again"
1. Read the app's log line (`docker logs srs-app-1` on the server); since `190428b`
   it carries agy's stderr reason.
2. `authentication failed` → the token in `GEMINI_CLI_OAUTH_CREDS` is stale
   (renew: §2.1) or not Linux-issued (§2) — or, on a re-armed relay
   (§3), its host lost its login.
3. `read_file … auto-denied` → an allow-rule regression (§5).
4. `relay unreachable` / empty 502 → only possible if a relay was re-armed
   (§3); host down, asleep, Tailscale stopped, or restarted mid-call. With the
   tier inert, `GEMINI_CLI_RELAY_URL` empty, this line cannot appear.
5. Steps failing in **seconds** rather than minutes usually means quota, not code.
6. `every Gemini-Abo login failed — a: … | b: …` → with extra logins (§2.1)
   every account refused, and the reason names each. One account failing while
   the other serves shows as `login <a> failed … — handing the call to <b>` and
   costs nothing; press *Prüfen* on the failing login in Settings › „KI“.
