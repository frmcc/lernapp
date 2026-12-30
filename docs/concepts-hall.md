# Konzept-Lernen — Hörsaal-Modus (lecture hall)

## Switched off

[owner, 2026-12-30] „the classroom thing where it shows slides and explanations … deactivate that feature … for now“. The
switch is `src/lib/concepts/concept-policy.ts › CONCEPT_POLICY.hall.on`, false. While it is off:
- the Materialien show no „Im Hörsaal öffnen“; a file's own tap opens it as before, and their order (which lives in
  `src/lib/concepts/lecture-hall-shelves.ts`) stays;
- `/hoersaal` and `/hoersaal/<deckId>` go back to the Uni-Portal's tab, before any deck is made or opened;
- every `/api/concepts/hall/*` route answers 403 (`src/lib/concepts/lecture-hall-gate.ts › hallGate`), so an open hall starts
  no memos, and a memo already queued ends without a call (`src/lib/quiz/team-hall-memo-io.ts › composeMemo`). The marks'
  outbox keeps a press refused that way.

Decks, marks, memos, the prompt and the code stay; the suites run with the switch on. To bring it back: set it to true and
deploy; memos that ended meanwhile come with „Nochmal versuchen“. Everything below describes the hall switched on.

## The idea

Listening alone encodes little for the owner, so every Konzept-Lernen lecture used to start at
zero. The Hörsaal-Modus runs on the laptop during the lecture. The slide is shown small: the
projector shows it big, and the laptop only has to say which slide the lecturer is on. The
large area beside it (below it on a phone) holds what to remember from that slide (step 2).

Step 1 (2026-10-16) is the hall itself:
- open the slides (from the Uni-Portal's Materialien since 2026-11-24),
- flip along,
- the „!“/„?“ marks,
- the handover into the SRS pipeline.

It makes **no model call**. Step 2 (2026-10-19) sends every slide to the model on its own, one
call per slide („Step 2: Zum Merken“ below). The plan is that each later step waits until the
owner has tried the previous one in a real lecture; step 2 came on his own request (2026-10-16)
before any real-lecture trial was reported, and whether he has used the hall in a lecture is
unknown.

## Where it lives

The hall has its own page, outside the dashboard (owner, 2026-10-16). Its slides are
picked in the Uni-Portal's Materialien (2026-11-24, „Opening slides“ below). The dashboard also takes the
pipeline handover (below).

| path | holds |
|---|---|
| `/hoersaal?did=` (`src/app/hoersaal/page.tsx`) | opens a portal PDF: makes or reopens its deck and forwards to it; without a did (an old bookmark) → the Uni-Portal's tab |
| `/hoersaal/<deckId>` (`src/app/hoersaal/[id]/page.tsx`) | one deck. `src/app/hoersaal/[id]/_components/LectureHall.tsx` draws it (with `HallRail`, `HallControls`, `HallMemo`, `HallEnd` beside it), `src/hooks/useLectureHall.ts` holds its state |
| `src/lib/concepts/lecture-hall.ts` | the pure half: keys, pages, marks, the outbox, the request check, the links, the rail (client-safe) |
| `src/lib/concepts/lecture-hall-shelves.ts` | the portal files' order for the Uni-Portal: titles, portal dates, kinds, the shelf order, the search, day labels (client-safe) |
| `src/lib/concepts/lecture-hall-pdf.ts` | the browser half: the PDF read once, pdf.js renders, full screen, wake lock (client-safe) |
| `src/lib/concepts/lecture-hall-decks.ts` | the server half: decks from the portal or an upload, opening one, the portal PDFs, the marks, today's Stundenplan slots (`todaysSlots`) |
| `src/lib/concepts/lecture-hall-gate.ts` | every hall route's check: session (401), the `concepts` grant (403) |
| `/api/concepts/hall/decks` | POST: JSON `{ did }` or multipart `file` → `{ id }` (no UI uploads since 2026-10-24) |
| `/api/concepts/hall/decks/<id>`, `…/file`, `…/marks` | the deck (JSON), its PDF, its marks (GET/PUT) |

unpdf is a server package. It reaches the client only through `lecture-hall-pdf.ts`'s
`import()` (`tests/test-structure.ts › stClient`), so it loads when a hall opens and never sits
in a page's bundle.

## Decks

A deck (`ConceptHallDeck`) is one slide PDF. Its origin is either:
- **"uni"**: the material's did; needs the `uniPortal` grant, else 403. The portal's folder
  becomes the module suggestion.
- **"upload"**: the file's sha256. Its UI went with the picker (2026-10-24); the route and
  `createUploadDeck` stay.

Its PDF is archived like any upload, under `hoersaal/<userId>/<sha>.pdf`
(`src/lib/platform/blob-storage.ts › uploadFile`). The same material or file opens the same
deck again. A portal PDF is fetched through the portal's own download path only once
(`src/lib/uni/uni-material-fetch.ts › fetchUniMaterial`).

A PDF is refused when it:
- is over 25 MB (413);
- lacks a `%PDF-` header (415);
- has pages pdf-lib cannot count (422).

A portal failure answers 502 with the portal's own reason, never a raw network message.

Opening a deck stamps `openedAt` and marks a uni deck's portal file read („Opening slides“).
Another account's deck, or an unknown one, shows the not-found page.

**Dev-local:** with `ALLOW_LOCAL_FILE_URLS=1` and `LOCAL_BLOB_DIR`, archives land in that folder
as `file://` URLs instead of the bucket. Neither variable reaches Cloud Run.

## Opening slides

Since 2026-11-24 the slides open from the Uni-Portal's Materialien (`src/components/uni/UniMaterialsView.tsx`): the
module page they opened from since 2026-10-24 is removed, as is the picker that was `/hoersaal` (the hero, the shelves,
the search, the hall's own upload; `docs/decisions.md`).
1. With Konzept-Lernen on, a Vorlesung or Seminar PDF's row has a second control, „Im Hörsaal öffnen“: a plain link,
   never prefetched, to `/hoersaal?did=<did>` (`src/lib/concepts/lecture-hall.ts › hallOpenHref`). That page makes or
   reopens the deck (`createUniDeck`) and forwards to it (`hallHref`). A failure shows the server's reason, the way back
   and the PDF itself. The row's own tap still opens the file: the hall is a deliberate tap, because opening a deck queues
   one memo call per slide (step 2).
2. The reader's back link returns to the Uni-Portal's tab (`src/lib/ui/dashboard-tabs.ts › hallBackHref`; „The page“).
3. Every file's own tap, and every other file (Übung, Sonstiges, Word), goes through `/api/uni/file` in a new tab: a PDF,
   picture or text file opens there, anything else downloads (`src/lib/uni/uni-material-types.ts › materialFileHeaders`).
   A link row opens its own `linkUrl` in a new tab and is marked read through `POST /api/uni/read`. Neither ever opens in
   the reader.

**Read state** („gelesen“, `UniMaterial.readAt`, app-side only: `src/lib/uni/AGENTS.md`). Opening a file through
`/api/uni/file`, opening a uni deck (`openDeck`, the first opening stays), opening a link row and „Alle als gelesen“
(both `POST /api/uni/read`) mark it. Unread = bold on the portal, still there, not read (`src/lib/uni/uni-material-kinds.ts › isUnread`). The
migration counted every file that already had a deck as read.

**The order** (`src/lib/concepts/lecture-hall-shelves.ts › hallShelves`) of the Uni-Portal's Materialien:
- One shelf per portal folder: modules by code (M5 < M8 < M24), then code-less ones by title; then earlier modules
  (nothing unread, newest file older than `HALL_EARLIER_DAYS`, 150 days); then organisational folders by name.
- Inside a module: Vorlesungen, Seminare, Übungen, each by number, newest first; then the rest by portal date. A file's
  kind is its archive subfolder's („Seminar“), else its title's words (`src/lib/uni/uni-material-kinds.ts`), else a
  numbered series in a folder without lecture words („Bio-Psych 01…07“). An organisational folder's files are all
  „Sonstiges“. A lecture's number follows a lecture word („WS25_VL01“ is 1); the folder's own code is stripped first.
- A code-less folder is a module with two lectures or seminars; an order-numbered one („01. Allgemeine Organisation“,
  and — the real archive's two-level numbers, 2026-11-24 — „02.01 Allgemeine Ordnungen“) counts only numbered ones
  („VL 1“, „Seminar 2“), never „Folien Einführungsveranstaltung“, „Seminarplan WS 26“ or a numbered series of forms. Files
  the page named no folder for („Ohne Thema“, `src/lib/uni/uni-material-kinds.ts › UNFILED_FOLDER`) are never a module.
- Dates are parsed from the portal's dd.mm.yyyy, never compared as text. Labels like „heute“ come from hand-written
  tables, so server and browser print the same text.
- Materialien alone also anchors on this term's Stundenplan (`hallPlanShelves`, owner 2026-11-01: „fehlt Statistik“).
  Each coded plan module has a card in its code place, without files „Noch keine Dateien aus TraiNex“. A folder joins
  the module of its code, else of the one plan name it holds as whole words or opens („Statistik“ for „Statistik I“), and
  is then current, never earlier or organisational. A file of a folder that joins none, whose subfolder names a module,
  shows on that module's card.

**The search** (`filterShelves`): every word must hit. A bare number equals a number in the title („1“ never finds 10), a
letters-and-digits word is a whole word („vl07“, „m8“), anything else a substring; the portal's file name is read too.
Nothing found: the query as plain text in title, file name and folder.

## The page

The hall is a dim reading room, the same in every theme. Since 2026-10-24 it shows each thing once: no key legend
(the keys still work, „Keys“ below), no chip strip of marked slides, no slide number in the memo's heading.
- **The header:** the way back, the deck's code and title, a note while presses wait to be sent, full screen. The way
  back goes to the dashboard's Uni-Portal tab (`src/lib/ui/dashboard-tabs.ts › hallBackHref`; without that grant: the desk).
- **From lg:** the slide small in a sticky margin column, with the counter and the flip and mark buttons. The memo is
  large beside it.
- **Below lg:** slide and counter in a row, the memo under it, and a thumb dock at the bottom: ‹ ! ? ›.
- **The rail** under the header: one segment per slide, the current one raised, „!“ amber, „?“ blue, one track past 80
  slides. A click jumps. It is aria-hidden and never shows memo state, so nothing moves in the corner of the eye while
  the memos are written. The marked slides are jump buttons for the keyboard and screen readers only; a Tab shows them.
- **„Zum Merken“** for this slide is the main focus (step 2), set in the serif and never auto-hyphenated; the Klartext is
  a margin note under it. A slide with nothing to remember names the next slide that has a memo. While the memos are
  written, a slide not reached yet says so.
- **The last slide** adds the end card: the lecture's marks in one line and „In die SRS-Pipeline“, the hall's one filled
  button (warm white) and its only way into the pipeline.

Every hall control keeps the focus off on a click and shows a cream focus ring.

## Keys

There is one document listener, `src/hooks/useLectureHall.ts`, allowlisted in
`tests/guards/key-listeners.json`. The hall is the whole page.

| key | does |
|---|---|
| → ↓ PageDown Space | next slide (a presenter's clicker sends PageDown/PageUp) |
| ← ↑ PageUp | previous slide |
| Home / End | first / last slide |
| `!` | toggles „Dozent betont“ (stress) on this slide |
| `?` | toggles „Unklar“ (unclear) on this slide |
| F | full screen on/off. Escape leaves full screen; the browser keeps that key |

- ⌘, Ctrl and Alt chords stay the browser's.
- A focused button keeps Space and Enter for its own click.
- A mouse click on the hall's buttons does not take the focus, so Space after a click still
  flips.

## Drawing

The PDF is fetched once into memory, so flipping works after the network drops. Each slide is
rendered to fit half the screen each way, at its pixel density (at most 2×), and scaled into
the small frame by CSS (`object-fit: contain`).

Four renders stay cached: the slide on screen, the two after it and the one before. Any other
render is dropped, so the next slide is ready before the next flip. A jump (Home, End, the
rail, a marked slide) renders on demand. The visible canvas only receives a finished render (`paintSlide`), so
a press never shows a blank frame.

pdf.js schedules its drawing with requestAnimationFrame. A hidden tab therefore draws nothing
until it is shown again. Verify the hall in a visible tab or with headless Playwright, never in
a hidden browser pane.

While the page is visible, a screen wake lock keeps the laptop from dimming. It is asked for
again when the tab comes back.

## Marks and their outbox

`ConceptSlideMark` stores one row per deck, slide and kind. A second press deletes the row, and
deleting the deck takes its marks along. `markedAt` keeps the first press (the device's clock).

A press shows at once and goes into the outbox (localStorage `srs-hall-outbox:<deckId>`), then
to the server. The outbox:
- keeps one entry per slide and kind, and the latest press wins;
- sends in press order, one request at a time;
- loses an entry only once the server took exactly that press (`afterFlush`);
- drops presses the server will never take (400/404/422), so it cannot jam;
- retries 401/403/5xx and network failures on the next press, when the network comes back,
  and when any hall opens. Opening any hall also sends the other decks' outboxes.

The last page shown is kept per deck (`srs-hall-page:<deckId>`). A reload, or a laptop waking
up, resumes there.

Nothing reads the marks yet. Step 5 makes `!` an exam signal and `?` a tutor topic (the tutor left with v1 on 2026-11-29).

## Into the SRS pipeline

„In die SRS-Pipeline“ (the last slide's end card) opens the dashboard as `/?hoersaal=<deckId>` in a new tab
(`src/hooks/useUploadPipeline.ts`, `lecture-hall.ts › pipelineHref`). The dashboard then:
1. attaches the deck's PDF to the upload form like a picked file;
2. selects the module when a preset matches the portal folder;
3. opens the upload tab.

The owner checks the module and starts the run behind the usual button, a normal
Konzept-Lernen upload. The parameter leaves the URL at once, so a reload does not attach the
file twice.

The deck and the upload share the PDF's sha256 (`ConceptSource.sha256`), the link step 5 will
use.

## Step 2: Zum Merken (2026-10-19)

The owner's design (2026-10-19): every slide goes to the model on its own, with one prompt —
„so einprägsam und neuartig wie möglich das Wichtigste zum Merken“ — one call per slide. No
script, no story, no chapters, almost no code beyond the queue.

### What a slide shows

Beside the small slide (under it on a phone), largest first:
1. **Zum Merken:** the reply's TEXT, as written. The prompt asks for at most
   `CONCEPT_POLICY.hall.memoWords` (80) words with the slide's terms in **bold**. Code only cuts
   a runaway reply at `memoMaxChars` (with „…“, warned).
2. **Klartext:** one plain sentence, what the slide really says (PLAIN). A sticky but wrong
   picture is worse than none.

A slide with nothing to remember (title, outline, literature, organisation) answers „—“ and
shows one grey line. A slide not written yet shows the progress („5 von 24 fertig“); a parked
run says it waits for the Abo. A slide whose call failed for good says so.

Two buttons under it:
- „Nochmal versuchen“ resumes a degraded or failed run (`src/lib/concepts/concept-team-runs.ts ›
  resumeRun`, the cap +50 % once).
- „Neu schreiben“ starts the next generation (`storyGen`), e.g. after a prompt change. A slide
  row takes a write only from the deck's current run, so a late reply of the old one changes
  nothing.

### How it runs

1. **Start.** The first opening of a deck without memos starts them (`POST …/memos`). Code
   makes one `ConceptHallSlide` row per page and a team run of kind `hall` with ONE `hall_memo`
   task per page, no dependencies, page 1 first (`src/lib/concepts/concept-team-dag.ts ›
   hallStart`). The route kicks the drain. Nothing runs while flipping.
2. **One call per slide** (`src/lib/quiz/team-hall-memo-io.ts › hallMemoIO`): DECK, MODULE and
   SLIDE („7 / 24“), the data line, then the slide itself, cut from the archived PDF as a
   one-page PDF (`src/lib/concepts/lecture-hall-memo-store.ts › hallSlidePdf`). The model sees
   figures and tables, not only the text layer. System: `concept_hall_memo` + `concept_language`.
3. **The reply** is one MEMO block (TEXT, PLAIN). Code writes it onto the slide's row while the
   run is the deck's `storyRunId` (`src/lib/team/team-hall-memo-reducer.ts`).

**Call budget** (root rule 7):
- n calls for a deck of n pages, at most `CONCEPT_POLICY.hall.maxPages` (120); past it the rest
  get none. The queue retries a failed call like any task's; the run's cap is 2 × n, at most 240
  (`src/lib/concepts/concept-team-contract.ts › hallRunCap`).
- The role runs on the team's flash in class `uploadFirst`, ahead of upload builds and behind
  his gradings. Every call counts against `loginBackgroundCallsPerHour` (40): a 24-slide deck
  takes 24 of an hour's 40, a 60-slide deck about 1.5 hours — open a long deck the evening
  before.
- Only the account's own Abo logins serve it (the team's login pool, root rule 2). The memos
  need engine `team` (409 `{ error: "engine" }`).
- Deadline: 3 × the role's p95 prior (120 s) = 6 min.

**Storage.** The removed story's columns serve again, so there is no migration:
`ConceptHallSlide.story` holds TEXT, `.plain` PLAIN, `.skip` the „—“, `.runId` the run that
wrote it; the deck's `storyRunId` and `storyGen` name the current run and generation. Rows a
story run wrote before 2026-10-19 carry a run id no deck names any more, so they never show.

| path | holds |
|---|---|
| `src/lib/concepts/lecture-hall-memo.ts` | the pure half: the view, the reply check, the bold segments, the action (client-safe) |
| `src/lib/concepts/lecture-hall-memo-store.ts` | the server half: the run started, resumed or replaced, the slide cut, the writes, the view |
| `src/lib/quiz/team-hall-memo-io.ts` · `src/lib/team/team-hall-memo-reducer.ts` | the role's compose and parse · its reducer |
| `src/lib/prompts/quiz-concept-hall-memo.prompt.ts` | the prompt, DE + EN |
| `src/hooks/useHallMemos.ts`, `src/app/hoersaal/[id]/_components/HallMemo.tsx` | started on first opening, asked again every `pollMs` while written; the memo beside the slide |
| `src/lib/explainer/concept-team-flow-hall.ts` | the explainer's node (phase „Im Hörsaal“) |
| `/api/concepts/hall/decks/<id>/memos` | GET the view (a stale drain is kicked), POST `{ action: "start" \| "retry" \| "rewrite" }` |

## The story, removed (2026-10-19)

The first step 2, built 2026-10-16, was a story per slide (dogma line, short story, Klartext
line): a team run of kind `hall` with one script call, then one call per 6 slides. The owner
found it not useful, and it was removed on 2026-10-19 (68b9080). What stays from it:
- the dormant columns `storyScript`, and on `ConceptHallSlide` `title`, `text`, `tableText`,
  `textless`, `exam`, `chapter`, `dogma`. Prod has them (migration
  20261016170000_concept_hall_story), and no migration drops a column prod still has;
- migration 20261019120000_concept_hall_story_removed, which deleted the story's runs and tasks;
- the team code tolerates a stored row of a role or run kind it no longer knows: the executor
  fails such a task before any call (`src/lib/concepts/concept-team-policy.ts ›
  roleDeadlineMs`), and the run list shows the raw kind;
- `src/lib/db.ts › isUniqueViolation`, found on the way: prod Turso reports a unique-index clash
  as a raw constraint error, never as P2002, so every team tick failed from 2026-10-15 to the fix.

## Decided before the later steps (owner's brainstorm, 2026-10-16)

The Hörsaal-Modus is a Konzept-Lernen surface behind the `concepts` grant, so it is inside the
freeze lift of 2026-09-24 (`docs/decisions.md`).

- **The panel is generated before the lecture, a few calls per deck.** Generating per key press
  is rejected: an Abo call takes seconds, and `loginBackgroundCallsPerHour` is shared with the
  team build. (2026-10-19: the owner chose one call per slide, all queued when the deck opens;
  per key press stays rejected.)
- **Every gory or bizarre element must be the slide's own term.** Never decoration beside it:
  the arousing detail is remembered and the neutral term next to it worse. Plain distinctive
  is enough; ever more shock wears off. Later that day, shown three sample stories, the owner
  chose the tone „Spannend, nicht düster“ — crime, intrigue, contest; no gore, no body horror —
  over „dark as one lens“. Both were written for the story removed on 2026-10-19; they apply
  again only if a narrative area comes back.
- **A plain „Klartext“ line stands under every metaphor.** A sticky but wrong metaphor is worse
  than none, and the Klartext line is what the cards ask.
- **One symbol per core concept, reused everywhere.** Not one image per slide.

## Later steps

The plan: each step comes only after the owner has tried the previous one in a real lecture (step
2 came on his request before such a trial was reported, above). Steps that
add model calls get their call budget written here and in `docs/concepts-team.md` before they
are built (root rule 7). Steps 3–5 are the brainstorm's plan from before the redesign.

1. **The hall** — built 2026-10-16 (this page).
2. **Zum Merken** — built 2026-10-19 (above), after a story per slide was built and removed.
3. **Blind bet and debrief:** a guess before the panel unveils; the same bets after the
   lecture, as retrieval.
4. **Symbols:** one image per core concept, reused everywhere. This needs an image provider and
   the owner's key; the repo has none.
5. **Bridge into Konzept-Lernen:** the symbol on the cards, `!` as an exam signal, `?` to the
   tutor (the tutor left with v1 on 2026-11-29).

## Suite

`concepthall` (`tests/test-concept-hall.ts`) covers:
- the keys, page clamping, the mark toggle, outbox coalescing and `afterFlush`, the request
  check, the links and the handover parameter;
- today's Stundenplan slots (`todaysSlots`): the Berlin day, coded events only, start order;
- on a throwaway SQLite and blob folder:
  - decks from an upload and from a stubbed portal, deduplicated, refused and isolated per
    account;
  - the portal list, unread meaning „Neu“;
  - read marks: a selection, „alle“, the exact undo, a uni deck's opening, per account;
  - marks written, repeated, deleted and refused, and removed with their deck.

`concepthallshelves` (`tests/test-concept-hall-shelves.ts`) covers the order: titles, portal dates, series, folder codes,
the shelf order (independent of the input order), the kinds by subfolder and title, the unread count, the search, the
day labels, the rail's click and the mark recap. `uni` (`tests/test-uni-2.ts`) pins the kind rules alone.

`concepthallmemo` (`tests/test-concept-hall-memo.ts`) covers step 2:
- the reply check, the cut, the segments, the next written memo after a skip slide, the run's shape and cap;
- on a throwaway SQLite and blob folder, through the real drain with a stand-in model: one call
  per page with that page's one-page PDF, a skip slide, a failed slide resumed, a rewrite whose
  old run writes nothing, another account refused, the view in every state.

Drawing, full screen, the wake lock and the dashboard handover have no suite. Check them in a
visible browser.
