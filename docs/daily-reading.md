# Abendkapitel — the daily reading recommendation

> **Current state:** built and pinned by `npm run test:epub`, `test:pdf`, `test:library` and
> `test:reading`: ingestion (§3), the nightly selection (§4), `POST /api/library/daily`
> (phases `run`, `notify`, `late`), the dashboard card, the reader route and
> `GET /api/library/today` for a device (§5.3). Off until an account has the grant
> `dailyReading` and an indexed library of its own; where this text says „the owner“ and
> names a library, a device or a date, it means the original project.
>
> - **Clock:** the server's cron fires `daily-reading-run` (19:00) and
>   `daily-reading-notify` (20:00, Europe/Berlin) — `scripts/vps-crontab`; both skip
>   themselves while `DAILY_READING_SECRET` is empty. `daily-reading-late` (22:30) is
>   built but has **no clock line** (§5.2): an evening the 19:00 run skipped stays
>   skipped, and the card says so.
> - **Delivery:** a device fetches over HTTP from `/api/library/today`. The Drive drop
>   (`DAILY_READING_DRIVE_FOLDER_ID`) does not work with a personal Drive: a service
>   account has no storage quota there (§5.3).

Every evening the app picks one chapter out of a private library of psychology
books, chosen from the assessments the owner completed that day, and delivers it
to their e-reader. Personal account only — an admin grant with no user-facing
half, for the same reason the subscription provider is gated: this is one
person's library, not a product.

---

## 1. The shape

```
19:00  ReviewLog (today)  ─┐
                           ├─►  B. shortlist 3 chapters   (1 LLM call, text)
       chapter catalogue  ─┘         │
                                     ▼
                           C. slice the 3 chapters        (code, no LLM)
                                     │
                                     ▼
                           D. judge reads all 3 → winner  (1 LLM call, text)
                                     │
20:00                                ▼
       card in the app  ◄──  DailyReading  ──►  chapter file in GCS, fetched by
                                                the Boox (GET /api/library/today, §5.3)
```

Two subscription calls a day, both text-only — while the catalogue fits one
call; past that the shortlist runs in heats (§4).

### The one idea that makes it possible
**No book is ever read at selection time.** The nightly AI sees a catalogue
line per chapter, never a book:

```
[47] Kahneman — Thinking, Fast and Slow · "9. Answering an Easier Question" · 2,754 words (~14 min)
     Tags: heuristics, judgment, attribute substitution
     When a hard question has no ready answer, the mind substitutes an easier one …
```

The catalogue is built once, offline (§3). Everything else in this design is a
consequence of that split. **The window is not the limit — the command line is.**
The Abo hands agy the whole prompt as ONE argument, which Linux caps at 128 KiB
(`src/lib/llm/gemini-cli-process.ts › AGY_ARG_MAX_BYTES`). A real catalogue line
with its summary is ~650 bytes, so one call holds ~175 lines; the first upload
(2026-10-31: 132 journal papers of ~4–5 sections each, ~600 lines) already needs
four heats, and the old "300 books in one call" estimate was off by about 5×.

---

## 2. Format: EPUB and PDF, both first-class

The library was planned as the reference handbooks of a German BSc psychology course
(Stevens', Oxford Handbook of Memory, Fiske's Social Psychology, …), and they
come as whatever the publisher sells — mostly two-column academic PDFs, some
EPUBs. Both are read natively; nothing is converted. What it holds since 2026-10-31:
132 EPUBs of **journal papers** the owner uploaded, about 3,000 words in 4–5 sections
(Abstract … Conclusion), so a nightly „chapter“ is one paper section (400–1,500 words); he
was told, and asked for no „whole paper“ mode. As of 2026-10-31 no real handbook PDF had been
probed: expect to adjust the PDF path on the first.

| | **EPUB** | **PDF** |
|---|---|---|
| Chapter boundaries | OPF `<spine>` + nav document — exact, free | the PDF's own bookmarks — exact, free; failing those, large headings at page tops (derived, flagged) |
| Text for the catalogue / judge | spine XHTML → text | positioned glyph runs → columns read in order, captions out of the flow |
| What the reader gets | a standalone EPUB of the chapter | the chapter's **original pages**, margins trimmed |
| Boox Go 7 (7", E Ink) | reflows | **article mode reflows column by column on the device** (owner-verified) |
| What is lost | nothing | nothing — the pages are verbatim |

The thing that was tried and dropped: rebuilding an EPUB from a PDF's extracted
text. It worked for prose and lost figures, tables and set formulas — exactly
what a handbook's methods chapters are made of — and the device reflows the
pages itself anyway. So a PDF chapter is delivered as pages (§3.2).

**DRM is a purchasing criterion, not a technical problem to solve later.** A
DRM-wrapped EPUB is an opaque blob: no table of contents, no chapter extraction,
no catalogue entry. The probe (`scripts/probe-epub.ts`, EPUB and PDF alike)
says within seconds whether a file is usable — run it on one book per seller
before buying in bulk.

---

## 3. Ingestion — one-off, per book, resumable

Three ways in, ONE shared implementation (`src/lib/reading/library-ingest.ts` — the
CLI and the app must not drift):

1. **The app** (Bibliothek tab → reading-library panel, owner-only): drag and
   drop EPUBs — thirty at once is fine; each uploads as its own request, so one
   corrupt file costs one book — then one "Sync & index" tap summarises
   everything pending AND sweeps the Drive inbox. Sequential in one background
   run, ~40 s per book. One run at a time: a run is live while its job row
   beats (`src/lib/reading/library-ingest.ts › liveLibrarySyncWhere`), so the
   button stays "Indexing…" to the end of a long run and unlocks ~10 min after a
   dead one. In the team and classic libraries the panel is one quiet line
   (`src/components/reading/ReadingLibraryPanel.tsx › ReadingLibraryPanel`,
   `compact`): the counts, "Sync & index" and a "Shelf" toggle over the drop
   zone and the books. Every arrival finds the shelf folded (owner,
   2026-11-18; the line names books to review or unusable); it opens by itself
   while books upload or a note stands; a file dragged onto the line opens it,
   and a drop there uploads; an upload he starts keeps it open until his own
   tap closes it. The ladder library keeps the full card.
2. **The Drive inbox** (`LIBRARY_DRIVE_FOLDER_ID`): drop books into the shared
   folder from any device; the next Sync (or the CLI's `--drive`) finds them.
3. **The CLI** `scripts/index-library.ts`, batched (`--limit 20` so the daily
   quota survives), for bulk local runs and `--reindex`.

Titles and authors come from the book's OWN metadata — a file named `1.epub`
indexes under its real title; the filename never matters. Books already
`indexed` are skipped without being downloaded. Each book is mirrored into the
private GCS bucket at ingestion so the nightly run has exactly one storage
dependency. ~300 EPUBs ≈ 1 GB.

> The books' Drive folder must be shared with `GOOGLE_SERVICE_ACCOUNT_EMAIL` —
> a service account has its own Drive and sees nothing of the owner's otherwise.

### 3.1 EPUB (preferred) — built, `src/lib/reading/epub.ts`
1. `META-INF/container.xml` → the OPF → `<spine>` order + the nav document.
   Chapters, in order. **No LLM** — but "no ambiguity" was wrong, and the two
   ways it is wrong both cost a wrong chapter, silently. Read that file's
   header before touching any of this; `npm run test:epub` pins both:
   - **A chapter is a byte range in the concatenated spine, not a set of
     files.** Nav anchors routinely sit near the END of the *previous*
     document (78% and 99% through, measured in Kahneman). Treating the
     anchor's document as the chapter shifts every title one chapter forward
     onto the previous chapter's text, with no error anywhere.
   - **The anchor is not always where the chapter starts.** Kindle→Calibre
     conversions place empty `<a id="filepos…">` markers at raw byte offsets —
     one lands *mid-word* inside the previous chapter's closing quote box. So
     the start is moved off any tag boundary and snapped forward to the next
     heading or page break, bounded to 150 words so it can never swallow prose.
   - **EPUB2 is the norm, not the fallback.** All five sample books ship
     `toc.ncx`; not one had an EPUB3 `nav.xhtml`.

   **Reliability beats precision, deliberately.** Five books is a sample, not a
   specification, so the parser degrades down a ladder rather than refusing:
   strict OPF → regex OPF; `container.xml` → any `.opf` in the archive;
   `nav.xhtml` → NCX → chapters derived from the spine's own document splits;
   declared spine → manifest order → any markup present. Encoding is sniffed,
   not assumed — a mis-decode does not crash, it ships a chapter full of "Ã¼".
   A book whose chapters were derived rather than declared reports
   `navKind: "spine"`, and its chapters may run on into the next one. That is
   the accepted trade: a chapter that overruns still gets read, a book that
   never enters the catalogue does not. Only DRM and a non-archive still
   refuse.
2. Word count per chapter from the extracted text — free, and it lets the
   selector honour "a chapter I can finish in one evening". **It has to:**
   the sample library's median chapter runs 3.900 words (Kahneman, ~20 min) to
   19.700 (The Social Animal, ~99 min). Topic fit alone would hand over an
   hour-and-a-half chapter on a Tuesday.
3. One text-only LLM call per book: chapter titles **plus the first ~500 words
   of each chapter** → 2–4 sentence summary and concept tags per chapter. The
   first 500 words are what makes selection good; titles alone are too thin.

### 3.2 PDF — built, `src/lib/reading/pdf-book.ts`

1. **Chapters come from the PDF's own bookmarks.** Exact and free — no
   ToC-reading model, and therefore NO printed-page-vs-file-page offset to
   calibrate (the trap the original design spent most of its words on).
2. **The bookmark LEVEL is chosen by page span and structure, not depth.**
   Handbooks nest Volume → Part → Chapter; Parts span ~100 pages, chapters
   ~10–60. A level whose entries have children of chapter size is a container
   and is skipped; matter entries are excluded from the statistics (a two-page
   "Contents" drags a median down until a Parts level looks like chapters —
   the first test against a Part/Chapter tree picked the Parts).
3. **No bookmarks → chapters from page headings.** A large heading at the top
   of a page is a chapter opener; adjacent openers collapse (part-title page,
   then the chapter's first page — the later wins). Reported as
   `chapterSource: "headings"` so the probe and the catalogue say the
   boundaries are the typesetter's, not the author's. Neither bookmarks nor
   headings → `needs_review`, never a guess.
4. **Text is read column by column**, and **a two-column page is vertical
   BANDS, not two streams**: full-width content (a caption spanning both
   columns, a wide heading) splits the page; the columns flow left-then-right
   inside each band; captions — recognised by their label, absorbing their
   continuation and "SOURCE:" trailers — leave the flow and are appended after
   the page's body. Treating wide text as left-column text put a bottom-of-page
   caption in the middle of a sentence on a real Stevens' Handbook page;
   `npm run test:pdf` pins that page. Running heads and folios are dropped,
   hyphens healed, paragraphs found by gap AND first-line indent (academic
   typesetting marks paragraphs by indent alone), bullets kept whole, a
   column-width figure's gap healed when the sentence runs on. This text feeds
   the catalogue summaries and the nightly judge only.
5. **The reader gets the original pages.** `buildChapterPdf` copies the
   chapter's page objects verbatim with pdf-lib and sets a CropBox to the
   chapter's text block (guarded: 30–97 % of the page, never on rotated pages).
   The Boox's article mode reflows them column by column on the device.
6. **The nightly run serves from the STORED page range** (`LibraryChapter.
   startPage/endPage`, written at ingestion), never from a re-derivation — a
   parser change could shift ordinals; stored pages cannot move.

**Measured end to end, 2026-08-22**, with a two-column PDF rendered from an
owned EPUB (`scripts/make-test-pdf-book.ts`: Times body in two columns,
running heads, folios, a full-width figure caption with a SOURCE trailer on
every chapter's second page, one bookmark per chapter) alongside an EPUB:
probe → ingest (8 chapters, exact page ranges, 8 summaries, subscription) →
nightly pick against a 96-chapter catalogue of both formats → the chapter's
three original pages delivered as PDF, margins trimmed → `GET /api/library/
today` 425 before reveal, 200 + `application/pdf` after, fetch script downloads
once and is a no-op the second time. The exercise found and fixed four bugs
the unit tests had not: the CLI and the Drive inbox ignored `.pdf`; a caption
whose label pdf.js split into its own run filed as column text; running heads
40 pt from the top escaped a fixed band (now caught by RECURRENCE across
pages); a page that is only furniture kept everything instead of nothing.

`pdf.js DETACHES the buffer it is handed` (it posts it to its worker with a
transfer list): every open gets a copy, and pdf-lib is handed the original.
Measured the moment the tests opened one book twice.

### 3.3 Refusal is a first-class outcome
A book that yields neither a spine nor a trustworthy outline is `unindexed` and
never enters the catalogue. Same stance as the topic split (`topic-split.ts`):
every failure mode has a defined, silent-data-loss-free fallback.

---

## 4. The nightly pipeline — `src/lib/reading/daily-reading.ts`

| Stage | Input | LLM |
|---|---|---|
| **A** Briefing | **EVERY** `ReviewLog where userId = owner AND completedAt >= heute 00:00` — module, level, `passed`, and the full Remediation Brief per review, up to the briefing's ceiling. Plus the 7-day trend. | none |
| **B** Shortlist | briefing + filtered catalogue → 3 candidates in a `===MARKER===` block | 1, text — heats + 1 past one call's size |
| **C** Slice | pull the 3 books from storage, cut the 3 chapters' text (capped at 12k words, and at a third of what the briefing leaves of one call) | none |
| **D** Judge | briefing + the 3 chapters' ACTUAL text → winner, English rationale, 3 focus questions | 1, text |

**Two calls a night, not five.** The spec's parallel per-candidate readers were
folded into the judge: three capped chapters fit one call, and with
`subscriptionOnly` every extra call is another way to lose the evening.

**Every call fits one command line** (`src/lib/reading/daily-reading.ts ›
NIGHTLY_PROMPT_MAX_BYTES`, 120 KiB of user prompt). A catalogue that fits goes
out as one call, byte for byte the prompt it always was. A bigger one runs in
HEATS (`src/lib/reading/daily-reading.ts › shortlistChapters`): each part, with
the same briefing and instructions, names its three; the heat winners meet in a
final with their summaries, so no round chooses from less than the catalogue
says. Calls ≈ catalogue size / ~115 KB + 2 (judge included) — six for the first
upload. The judge's three excerpts go whole when they fit beside the briefing;
when they do not, the shorter keep theirs and the longest share what is left
(`src/lib/reading/daily-reading.ts › judgeCandidates`) — at worst ~5–6k words
each, so a long handbook chapter is judged on its opening, which decides fit.
The briefing has its own ceiling (`src/lib/reading/daily-reading.ts ›
BRIEFING_MAX_BYTES`, ~14 lectures of one day); past it the ranking decides, and
it says how many it left out.

**Filter the catalogue in SQL before stage B, not with an LLM.** Drop anything
SERVED in the last 90 days (`lastServedAt`); optionally narrow by tag overlap with today's weak
concepts. Free, and it sharpens the selector's job.

**All of the day's assessments, not a fixed number.** However many were
completed — one or twelve — every one of them goes into the briefing, up to its
ceiling. There is no "top 3 assessments" step anywhere; the only 3 in this
pipeline is the shortlist of candidate *chapters*. A dozen full briefs is ~19 KB
(~5k tokens), inside the ceiling, so the budget is not the constraint.

What a big day does change is the *shape* of the choice: twelve reviews across
five modules give the selector no single weak spot to aim at. So the briefing
ranks rather than dumps — failed reviews first, then passes — and says plainly
that one chapter is being chosen for the whole day. Otherwise the selector quietly optimises for whichever module
happened to be logged last.

**Zero assessments today → skip the run.** No recommendation is better than one
invented from nothing.

Model: both calls, and the indexing call per book
(`src/lib/reading/library-ingest.ts › DEFAULT_INDEX_MODEL`), default to
`gemini-cli-flash-latest` (`src/lib/reading/daily-reading.ts › runDailyReading`): the
newest Flash the subscription serves, at the pinned effort, falling back to the pinned
Flash base when the newest fails. They ran Pro until 2026-10-31, when the Abo's
catalogue stopped listing a Pro id and the pinned `gemini-3.1-pro` came back „not
recognized“, so a sync failed every book in seconds. Back to Pro is a one-word change
here once `agy models` lists a Pro again. Stage C is code, not a model.

### Chapter extraction is code, not an AI — built
`buildChapterEpub` (`src/lib/reading/epub.ts`) emits a standalone EPUB3 holding one
chapter: its markup, re-balanced (cutting at a byte offset orphans closing tags
and leaves others open, which a reader may reject outright), plus the images and
stylesheets it references, copied in and rewritten to a flat `assets/`
directory. `mimetype` is the first entry and stored uncompressed — the classic
way a hand-built EPUB opens on a desktop and fails on the device. Every built
file is re-parsed before it is handed over; a chapter EPUB that cannot be read
back is one the Boox will not open either.

For PDF, `copyPages` over the range, exactly as `buildTopicUploads` does in
`topic-split.ts`. No model involved on either path.

---

## 5. Infrastructure

### 5.1 The subscription path — nothing to set up
The two nightly calls pick `gemini-cli-*` models and are served like every other
Gemini-Abo call: agy runs inside the app's container (the rented server; Cloud Run
before it) on the Linux token in
`GEMINI_CLI_OAUTH_CREDS` ([llm-providers.md](./llm-providers.md) §2). The relay tier
is inert, and nothing here depends on the `abo-relay` VM. The owner's account
carries `modelOverride` and `subscriptionOnlyOverride` — read that from `/admin` or
the `[GeminiCLI]` log lines, never from `.env`, which does **not** describe prod;
per [llm-providers.md](./llm-providers.md) §1 the usage table cannot prove which
provider served a step. How this was first verified (2026-08-12) is in
the original project's archive.

Corollary for the nightly job: with the fallback off, **a failed Abo call means
no chapter that evening**, not a billed one. The job must therefore be
idempotent and retryable (`@@unique([userId, forDate])` plus a `BackgroundJob`
row), and Cloud Scheduler's retry is doing real work rather than belt-and-braces.

### 5.2 Trigger — route built, Scheduler is the owner's three commands
`POST /api/library/daily` exists (bearer `DAILY_READING_SECRET`; phase `run`
answers 202 and works in `after()`, phase `notify` sends the 20:00 push, phase
`late` is the second chance described below).
**Since 2026-11-26 the clock is the rented server's cron** (`scripts/vps-crontab`,
`scripts/vps-cron.sh`; `docs/flat-rate-server.md`). The two Scheduler jobs below are
PAUSED and kept for the way back. A late phase would now be a third cron line plus a
case in `scripts/vps-cron.sh`, never the `gcloud` command below. What follows is the
record of the Scheduler setup; Cloud Scheduler was the one piece only the owner could
create:

**State of these three, verified 2026-09-10 with `gcloud scheduler jobs list`
(which returns `daily-reading-run`, `daily-reading-notify` and `uni-portal-sync`
— nothing else):**

| Command below | Status |
|---|---|
| `daily-reading-run` 19:00 | created, **PAUSED** since 2026-11-26 — do not re-run |
| `daily-reading-notify` 20:00 | created, **PAUSED** since 2026-11-26 — do not re-run |
| `daily-reading-late` 22:30 | **NOT CREATED**, and not to be created here: the route half is deployed, the clock half is a cron line now (above) |

`jobs create` is not idempotent — it fails on an existing name — which is why
this is the owner's one-time step and not something `deploy-gcp.sh` does.

`--location us-central1` below is the **Scheduler location only** — where the
jobs are hosted, which a job cannot change. Every `--uri` targets Cloud Run
`srs-saas` in europe-west3 (Frankfurt), the old address.

```bash
# once: a secret, into .env and (via deploy-gcp.sh) into Cloud Run
openssl rand -hex 32   # → DAILY_READING_SECRET=…

# ALREADY CREATED and ENABLED — kept as the record of how, do not re-run.
gcloud scheduler jobs create http daily-reading-run \
  --project your-project-0000 --location us-central1 \
  --schedule "0 19 * * *" --time-zone "Europe/Berlin" \
  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/library/daily" \
  --http-method POST --headers "Authorization=Bearer $DAILY_READING_SECRET,Content-Type=application/json" \
  --message-body '{"phase":"run"}' --attempt-deadline 300s \
  --max-retry-attempts 3 --min-backoff 10m

# ALREADY CREATED and ENABLED — kept as the record of how, do not re-run.
gcloud scheduler jobs create http daily-reading-notify \
  --project your-project-0000 --location us-central1 \
  --schedule "0 20 * * *" --time-zone "Europe/Berlin" \
  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/library/daily" \
  --http-method POST --headers "Authorization=Bearer $DAILY_READING_SECRET,Content-Type=application/json" \
  --message-body '{"phase":"notify"}' --attempt-deadline 60s

# NOT CREATED YET — this is the one command still outstanding.
# The second chance. A day whose assessments all happened AFTER 19:00 has
# nothing to pick from at 19:00 and is written as `skipped`; this run picks
# then. Its guard reads `DailyReading.status` (missing or `skipped` → run,
# anything else → "already ready"/"already error"), NOT the in-flight
# BackgroundJob check — by 22:30 the 19:00 job is `done`, so that check alone
# would wave a late run through and re-pick an evening that already has a
# chapter. A `ready` late run sends the reveal push itself; 20:00 is long gone.
gcloud scheduler jobs create http daily-reading-late \
  --project your-project-0000 --location us-central1 \
  --schedule "30 22 * * *" --time-zone "Europe/Berlin" \
  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/library/daily" \
  --http-method POST --headers "Authorization=Bearer $DAILY_READING_SECRET,Content-Type=application/json" \
  --message-body '{"phase":"late"}' --attempt-deadline 300s \
  --max-retry-attempts 3 --min-backoff 10m
```

Note what the late phase does NOT do: an evening whose 19:00 run ended in
`error` is left alone (`already error`). Retrying a failed pipeline is two more
subscription calls for a run that already broke once. And because the route
answers 202 and works in `after()`, Cloud Scheduler sees success either way —
`--max-retry-attempts` never fires for a pipeline failure, only for an
unreachable service.

The original design notes, still true:

**`POST /api/library/daily`** — bearer secret, creates a `BackgroundJob`
(`type: "daily_reading"`), returns **202 immediately**, runs the pipeline in
`after()`. The rented server is always on, so that work runs to its end (Cloud Run
needed `--no-cpu-throttling` for it). Returning immediately is not optional: the
cron's call gives up after 300 s (Cloud Scheduler's deadline capped at 30 minutes),
and a PDF-heavy evening outlasts both.

Cloud Scheduler → that URL at 19:00 `Europe/Berlin` (owner's choice, 2026-08-12; was 18:00) (3 free jobs/month, native
timezone handling, retries). A systemd timer on the `abo-relay` VM doing a
`curl` was once weighed as the alternative, on the grounds that the VM had to be
alive anyway — no longer true: nothing in prod depends on that VM (§5.1).
Scheduler has the better retry semantics regardless.

`sendPushNotification` at 20:00 — `push.ts` is already wired with VAPID in prod.

### 5.3 Delivery to the Boox Go 7
1. **Drive drop (v1) — blocked, not a delivery path.** The job would write the
   chapter file into a Drive folder the device syncs
   (`src/lib/reading/daily-reading.ts › dropToDrive`, non-fatal). It runs only when
   `DAILY_READING_DRIVE_FOLDER_ID` is set, and that is deliberately unset: a service
   account cannot create files outside a Shared Drive, and the owner's
   `GOOGLE_REFRESH_TOKEN` is stale — it would need re-authorising with the
   `drive.file` scope (current state, top of this document).
2. **OPDS feed (v2).** Not built. A small authenticated catalogue the device's
   reader subscribes to once; tonight's chapter is one tap.
3. **Floor — what delivers today.** The device fetches over HTTP:
   `src/app/api/library/today/route.ts` resolves tonight's chapter server-side and
   answers in status codes (200 the file, 425 before `revealAt`, 404 nothing
   tonight, 503 failed run, 401 not the owner); a device authenticates with
   `DAILY_READING_READ_TOKEN` (bearer, or `?token=` once, exchanged for a cookie).
   `scripts/fetch-tonights-chapter.sh` is the reference client (optionally pushes
   the file to the Boox over adb). In the app, the card uses
   `src/app/api/library/reading/[id]/route.ts` (GET download, PATCH "gelesen"),
   tenant-scoped like `src/app/api/concepts/source/[id]/route.ts`, `private, no-store`, and
   refused before `revealAt`.

---

## 6. Data model

The tables are `prisma/schema.prisma › LibraryBook`, `prisma/schema.prisma › LibraryChapter`
and `prisma/schema.prisma › DailyReading` — read them there. The sketch that used to
stand here had drifted from the schema (a `LibraryChapter.href` column that never
existed, several real columns missing). Two fields carry the design: the chapter's
stored page range (`startPage`/`endPage`, §3.2) and `LibraryChapter.lastServedAt`
(the 90-day exclusion, §4); `DailyReading` is unique per `(userId, forDate)`.

Plus `AppConfig.dailyReadingOverride Boolean @default(false)` and a
`dailyReading` field on `EffectiveAccess` — admin grant, default off, no
user-facing half (the shape v1's `ledgerStep` grant had).

> **Add the column to `accessForUser`'s select** (since 2026-11-26 in `readAccess`). A column written by Settings
> and missing from that select is silently ignored by every pipeline — the exact
> bug `d04f38b` fixed for `notebookLmMode`, and `access.ts` carries a comment
> warning about it.

---

## 7. UI

**The feature speaks ENGLISH end to end** — summaries, tags, rationale, focus
questions (owner's decision, 2026-08-12: the library is English books and the
owner reads English). This deliberately diverges from the app's German UI; the
assessments quoted INTO the prompts remain German, and both system prompts pin
the answer language so the mixed input cannot flip it. The parsers stay
bilingual (`CHAPTER|KAPITEL`, `WINNER|GEWINNER`) so a model drifting into the
input's register costs nothing.

One card on the dashboard — a teaser
before `revealAt`, unlocked after, showing book, chapter, the rationale and the
three focus questions. A "gelesen" button sets `readAt` (history only).

The card also renders the two QUIET evenings, in the teaser's own frame — an
empty slot where a card was yesterday reads as a bug, so the card says which
state it is in and why. `skipped` (moon icon): no assessments today, so there
was nothing to pick from. `error` (warning icon): the run failed before it
could choose; the `error` column itself stays server-side, and the library is
unchanged. An unrecognised future status renders nothing at all — a card
cannot be honest about a state it cannot name. Both are English, like the rest
of the feature.

The
90-day exclusion in §4 keys on `LibraryChapter.lastServedAt` — a chapter is out
of the running because it was SERVED, whether or not the button was pressed.

---

## 8. Build order

The provider work is done (§5.1). The long pole is the library, and it starts
away from the keyboard.
Done — everything in this document is built. The order it was built in, and
which books were vetted when, is history: the original project's archive.

---

## 9. Standing constraints

* **Single-tenant, permanently.** Cutting chapters out of books you own, for
  yourself, is fine. The admin grant is what keeps it that way; it must never
  grow a user-facing half.
* **`TokenUsageLog` cannot prove the provider** (llm-providers.md §1). Read the
  `[GeminiCLI]` lines.
* **Gemini-Abo agy sessions are gated per login** (`withAgySessionGate`, per login
  since 2026-09-15, `sessionsPerLogin()` wide since P9i: default 1, and prod stays at 1
  until its token path is measured — concurrent sessions parked there in August;
  llm-providers.md §5). The nightly run is sequential anyway: B, then C (code, no
  model), then D.
* **Test content must not be chemistry or biology** — safety classifiers refuse.
  Use statistics or maths material when exercising the pipeline.
