# src/lib/reading — the Berlin day, and text out of PDF and EPUB

What Konzept-Lernen uses of the former evening chapter, which this copy does not have:

- `src/lib/reading/daily-reading.ts › dayStart`: when a Berlin day begins. Every stored study date goes
  through it (`src/lib/concepts/concept-days.ts`).
- `src/lib/reading/pdf-book.ts`: the page runs, running heads and line hyphens the slide readers share
  (`src/lib/concepts/concept-pages.ts`, `src/lib/concepts/concept-slide-text.ts`).
- `src/lib/reading/epub.ts › countWords`.

The chapter builders in the two book readers have no caller here.

## Invariants

- `dayStart` keeps its results and its formatters: the planner asks it hundreds of thousands of times per
  request (`docs/traps.md`).

## Tests

`epub`, `pdf`, `reading`.
