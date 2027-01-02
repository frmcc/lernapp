# Konzept-Lernen — Merkbilder (visual mnemonics)

Visual mnemonics („Merkbilder“) drawn on the owner's personal subscription: by the Antigravity CLI's built-in `image-generator`
subagent (Nano Banana) on the Gemini-Abo, or by the Codex CLI's image tool (gpt-image-2) on the ChatGPT-Abo. Which one:
`src/lib/llm/subscription-picture.ts › drawPicture` (the AI source; with „Beide Abos“ in turn, `docs/llm-providers.md` §1.6). Hub: `docs/concepts.md`.

## Owner decision & cost boundary (2026-12-11)

- **Strictly the personal subscriptions — zero paid API spend.** [2027-01-02] ChatGPT draws too (owner: „codex macht auch Fotos“).
  `src/lib/llm/gemini-cli-image.ts › geminiCliGenerateImage` spawns headless `agy -p` with `cliEnv` (which strips
  `GEMINI_API_KEY` and `GOOGLE_API_KEY`), uses the personal login pool, and has **no fallback** to `@google/genai` or
  the metered API. Every gate (`src/lib/concepts/concept-image-store.ts › imageAccess`,
  `src/lib/quiz/concept-image-sweep.ts › sweepConceptImages`, `src/app/api/concepts/images/route.ts`) enforces
  `access.subscriptionProvider` and `src/lib/llm/subscription-picture.ts › picturesAllowed` (root rule 2). On quota or auth errors, rows pause via
  `notBefore` and retry later on the Abo.
- **Per-concept scope, not per-question.** One Merkbild per Kern concept is armed automatically when a team upload
  closes (`src/lib/concepts/concept-team-runs.ts › closeRunJob` → `concept-image-store.ts › armUploadImages`, skipping
  Referat projects and same-module repeats). Any built concept card in the Bibliothek can also create („Merkbild
  erstellen“) or regenerate („Neues Merkbild“) its own Merkbild on demand.
- **Never spoils retrieval.**
  - In a **Runde**, the Merkbild is attached only to recorded answer views (`VerdictView.image` and
    `DeepGradeView.image` in `src/lib/concepts/concept-attempt-verdicts.ts`), never on `RundeItemView` and never on
    sealed mock answers (`src/lib/concepts/concept-attempt-views.ts`). It renders inside `ConceptVerdictSurface`
    directly under the slide citations (`src/components/concepts/ConceptVerdict.tsx`,
    `src/components/concepts/ConceptDeepResult.tsx`) with inline tap-to-enlarge (`ConceptMerkbild.tsx`).
  - In the **Bibliothek**, it renders inside `src/components/concepts/ConceptCardView.tsx` **under the due veil**
    (`blur-[6px]` when `dueToday && !revealed`).

## The switch

„Merkbilder“ in Settings › „Erweitert“ (`src/components/settings/AdvancedSettings.tsx`, state in
`src/hooks/useConceptImageSwitch.ts`, action `update_concept_images` of `src/app/api/settings/route.ts`,
`AppConfig.conceptImages`, on by default, migration `20261230220000_concept_images_switch`). One read decides for every
caller, `src/lib/concepts/concept-image-store.ts › imageSettings`:

- **Off:** an upload orders none, the clock sees none due, the sweep makes none (one being drawn is the last), the GET
  lists none, a Runde shows none. Nothing is deleted; a waiting row goes on when it is on again. A lecture uploaded while
  it was off gets none by itself; its cards offer „Merkbild erstellen“.
- **„Bezahlte API“ as the AI source** (`src/lib/llm/ai-source.ts › aiChoiceOf`): only a subscription's image generator
  draws, so none is ordered or made and no row waits for a login; the stored ones show.

## Pipeline & storage

1. **Table & migration:** `prisma/schema.prisma › ConceptImage`, additive migration
   `prisma/migrations/20261211160000_concept_images/migration.sql`, backed up in `scripts/backup-turso.ts › TABLES`.
2. **Prompt:** `src/lib/prompts/quiz-merkbild-concept.prompt.ts › MERKBILD_CONCEPT` (DE + EN key `merkbild_concept` in
   `src/lib/prompts/quiz-prompts.ts`), filled from verified/teachable `ConceptFact` rows (or legacy card fallback) by
   `src/lib/quiz/concept-image-prompt.ts › conceptImageBriefFor`. Enforces zero text/letters/numbers inside the image
   and a consistent 4:3 ink-and-watercolor editorial paper style.
   ChatGPT's tool takes the description alone: `src/lib/prompts/quiz-merkbild-picture.prompt.ts › MERKBILD_PICTURE`, the same
   words without agy's orders.
3. **Codex runner:** `src/lib/llm/codex-image.ts` (its head says what was measured) switches the image tool on for its one run,
   takes the file out of `$CODEX_HOME/generated_images/<thread>` and reads a failure off stderr. A run may take 8 min.
   **Headless `agy` runner:** `src/lib/llm/gemini-cli-image.ts` selects the lightest non-orchestrator Gemini driver
   model (`› pickImageDriverModel`), denies shell/file-write/URL tools via `--settings`, harvests only magic-byte
   verified images inside `brain/<conversationId>` or `workDir` (`› findGeneratedImage`, rejecting symlinks/traversal),
   and logs usage under action `"concept_image"`.
4. **Sweep pacing:** `src/lib/quiz/concept-image-sweep.ts › sweepConceptImages` runs in `after()` from
   `src/app/api/concepts/images/route.ts`, `src/app/api/concepts/upload/route.ts`, and
   `src/app/api/concepts/team/drain/route.ts` (registered in `src/lib/team/team-tick-gate.ts › TICK_DUTIES`). It is a
   no-op on `uni-worker`, runs sequentially with CAS leases (`IMAGE_POLICY.batchLimit = 3` per tick), prioritizes
   manual presses over upload backlog, and **yields immediately** if any class-0 interactive task (live grading/appeal)
   or a task of a Klausur-Sprint's refill (`docs/concepts-sprint.md › "Between two sittings"`) is queued.
5. **Private blob storage & serving:** Saved via `src/lib/platform/blob-storage.ts › uploadFile(..., { exact: true })`
   at `users/<userId>/concept-images/<rowId>.<ext>` (private GCS in prod, `LOCAL_BLOB_DIR` in dev-local), cleaned up on
   lecture delete (`src/lib/concepts/concept-store.ts › deleteLecture`) and extension-changing regeneration. Served
   through `src/app/api/concepts/images/[id]/route.ts` with session + `concepts` gate, tenant-scoped `storedImageOf`,
   magic-byte MIME check, `nosniff`, `default-src 'none'; sandbox` CSP, and `?v=<rev>` cache busting.
6. **A stored picture shows as long as it is there** (`src/lib/concepts/concept-image-store.ts › readyImagesByConcept`,
   `› readConceptImages`' `ready`): „Neues Merkbild“ leaves the old one on the card and in the Runde while the new one is
   made, waits for quota or failed for good; the chip beside it says which. A picture whose row was deleted while it was
   made is removed by the sweep that made it.

## Pixel Via note

If the owner's Pixel „Via ohne Medien“ profile blocks `<img>` requests to `/api/concepts/images/*`, the app already
serves bytes from its own origin (`/api/concepts/images/<id>`), so a Via
allowlist rule can permit it cleanly without exposing bucket URLs.

## Suites

`tests/test-codex-picture.ts` (`npm run test:codexpicture`): ChatGPT's pictures, who draws, the hand-over.
`tests/test-concept-merkbild.ts` (`npm run test:conceptmerkbild`, offline, statistics-only fixtures).
