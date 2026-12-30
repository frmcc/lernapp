# src/lib/reading — Abendkapitel and the book library

The nightly chapter recommendation and the EPUB/PDF books it reads from. `/api/library/*`
belongs here (URLs frozen); the Bibliothek tab is Konzept-Lernen's (`src/components/concepts/ConceptLibrary.tsx`).

## Invariants

- The Abendkapitel prompts are English-only by design:
  `src/lib/reading/daily-reading.ts › SHORTLIST_SYSTEM`, `› JUDGE_SYSTEM` and
  `src/lib/reading/library.ts › CATALOGUE_SYSTEM_INSTRUCTION` (pinned by `parity`).
- EPUB and PDF are both first-class (`src/lib/reading/epub.ts`,
  `src/lib/reading/pdf-book.ts`); PDF chapters are page ranges and the Boox reflows them.
  A PDF→EPUB rebuild was rejected, a Drive drop is blocked (`docs/decisions.md`).
- The nightly entry is `src/lib/reading/daily-reading.ts › runDailyReadingGuarded`.
- The card's timezone copy is pinned by `reading`.

## Mirrors

- = `src/components/reading/DailyReadingCard.tsx › READING_TIMEZONE` ↔ `src/lib/reading/daily-reading.ts › TIMEZONE`

## Recipes

`docs/recipes.md › R10` Abendkapitel or book-library change.

## Tests

`epub`, `pdf`, `library`, `reading`.

## Deep dive

`docs/daily-reading.md`.
