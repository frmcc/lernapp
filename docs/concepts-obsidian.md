# Konzept-Lernen — the Obsidian export (both engines)

[owner, 2026-11-26] „i have an obsidian account for notes — can I integrate that into the webapp so it automatically
creates the ultimate mindmap of my learning adventure at university“, then: „i just dont want confusing stuff in my
webapp, but if it is in the backend, very cool and not wonky, and makes the obsidian tree look really cool and useful … do
what you think is best“. Built: his Konzept-Lernen as a tree of notes in a folder of his vault, written by a script on his
Mac from what the uploads already stored. No model call, no new screen in the app, nothing written in the database.

## What is where

| part | file |
|---|---|
| which stored links a note shows, his own mix-ups | `src/lib/concepts/obsidian-links.ts` |
| the vault: names, paths, links, the start, timeline and module notes, the graph's colour groups | `src/lib/concepts/obsidian-vault.ts` |
| a lecture's note and a concept's note | `src/lib/concepts/obsidian-notes.ts` |
| the line between the generated part of a note and his own | `src/lib/concepts/obsidian-user-part.ts` |
| the reads | `src/lib/concepts/obsidian-export.ts` |
| `GET /api/concepts/obsidian` (index), `?lecture=<id>` (one lecture), `?connect` (his key), `?plugin` / `?plugin=vault` (the plugin, zipped) | `src/app/api/concepts/obsidian/route.ts` |
| setup, sync, schedule, colours — on his Mac | `scripts/sync-obsidian.ts` |
| the same sync inside Obsidian, on any device (a plugin, plain JavaScript, no build step) | `public/obsidian/lernen-sync/main.js`, `manifest.json` |
| the plugin as a signed-in download: a zip, his key inside | `src/lib/concepts/obsidian-plugin.ts` |

## The vault

`<vault>/<folder>` (he picks both; „Lernen“ by default): `Lernen · Start.md`, `Lernen · Zeitleiste.md`, then
`<n>. Semester/<Modul>/<Modul>.md`, `…/VL 03 · <Titel>/VL 03 · <Titel>.md` and one note per concept beside it. Obsidian's
graph draws the tree from the links alone — no plugin: a module links its lectures, a lecture its concepts, and a concept
links its lecture but only NAMES its module (linked, every concept would hang on the module and the map would ball up). Tags (`lernen/modul`, `/vorlesung`, `/konzept`, `/kern`, and the
state: `/sitzt`, `/lernt`, `/falsch`, `/neu`, `/ruht`) let him colour it; `sync-obsidian.ts colors` writes those groups
into the vault's graph settings (`obsidian-vault.ts › graphGroups`). German or English by the account's language.

- A concept's note is what the Bibliothek shows of it (`src/lib/concepts/concept-lecture-detail.ts › fetchLectureDetail`,
  the same view): its card with slide pages, its links, where he stands. Never an item, a key or an expected answer. The
  grader's note on a missed core (`ConceptAttempt.coreGapNote`) stays out: no view of the app shows it.
- Every file name is unique in the whole export, ignoring case (`obsidian-vault.ts › vaultNames`): the older note keeps
  the plain name, a later one gets its module, then module and lecture, in brackets. So `[[Varianz]]` always finds one note.
- A note names its row in `lernen_id`. Nothing in a note changes by itself from day to day except „sitzt“, which follows
  the predicted recall like the Bibliothek's dot: an unchanged note is not written again.

## Which links show — „not wonky“

He had the app's visible links switched off because many made no sense to him (`CONCEPT_POLICY.connections`, 2026-10-20;
`.linker`, 2026-11-05). Read on two archived real runs (2026-11-26; 100 concepts, 139 Reader links): the Reader's 106
„builds on“ links are prerequisites; of its 33 confusable marks, 15 are pairs that read as real confusions, and 18 sit
in five groups where three or more concepts are all marked confusable with each other — four of those groups (15
marks) are the members of one enumeration, the fifth (3 marks) three related terms that may well be confused. Code
cannot tell that fifth group from the others, so all five stay out: the rule costs 3 sound marks and removes every
unsound one found. So (`obsidian-links.ts › isShownLink`):

| link | shown |
|---|---|
| DEPENDS_ON of a Reader or builder | always: „Baut auf“ / „Wird gebraucht für“ |
| CONFUSED_WITH of a builder (it names the difference and cites facts of both sides) | always, with the difference |
| CONFUSED_WITH guessed by the Reader (or an adopted v1 card) | only as a pair — never one of a sibling list (`› siblingPairs`) |
| anything of the linker (stored before 2026-11-05) | only where the slides state it (basis `source`) |
| SAME_AS still waiting | both notes link each other |
| the other types | only stated on the slides, or by a builder |

His own mix-ups („Von dir verwechselt mit“) come from his graded practice answers (`ConceptAttempt.confusedWith`), not
from a link. „Kommt auch vor in“ names the other lectures a concept's facts stand in.

**Not changed, on purpose:** the partners the question authors, the graders and „Fall zum Ankreuzen“ read
(`src/lib/quiz/team-items-reads.ts`, `src/lib/concepts/concept-case-twin-store.ts`). I had proposed keeping only pairs
with a stated difference there too. The same two runs spoke against it: builders stored 3 contrasts against the Reader's
33 marks, and the members of one enumeration are what a ticked case needs as wrong options — cutting them would starve it.
That is a change of what he studies and would go through `docs/concepts-algorithm.md`.

## The sync (`scripts/sync-obsidian.ts`)

`setup` asks for the vault, the folder and the app's address, then opens `…/api/concepts/obsidian?connect` in his
browser: signed in, that page shows one line — his read-only key — which he pastes (the terminal echoes nothing; kept in
`~/.config/lernen/obsidian.json`, 0600, sent only as a header). Then: no argument = sync now, `--dry-run`,
`schedule` / `unschedule` (a LaunchAgent: 06:40 and at login; it pins the script's path — never move or rename the
script), `colors`, `status`.

- It touches only files it wrote: the manifest `<folder>/.lernen-sync.json` lists each note by its `lernen_id`. A note of
  his own that sits where an exported note wants to go is skipped and named, never overwritten.
- Under „Meine Notizen“ a note is his (`obsidian-user-part.ts › USER_MARK`): that part survives every rewrite and every
  move (a renamed concept, a reordered lecture). A note whose concept is gone is deleted only when he wrote nothing in
  it; otherwise it moves to `<folder>/_Archiv`.
- All or nothing: every lecture is fetched before the first write; one failed request leaves the vault as it was.
- A served path is refused unless it is a plain relative `.md` path inside the folder.

The route answers one lecture per request (what opening it in the Bibliothek costs), reads only, and is frozen
(`src/app/api/AGENTS.md`). The `concepts` grant; the session, or the read-only key.

**The key** (`src/lib/reviews/calendar-token.ts › readTokenFor`, scope `obsidian`): built like the calendar feeds' token
but signed in a scope of its own, so it opens this route and nothing else, a shared calendar link never reads the
export, and it writes nothing. The full `apiToken` is refused here on purpose: no screen shows it any more (owner,
2026-09-23) and a file on a laptop should not carry upload rights. Renewing his calendar links
(`AppConfig.calendarTokenVersion`) ends the key too — the sync then says so, and `setup` fetches the new one.

## The plugin: every device, no Mac

[owner, 2026-11-26] „i dont want this to be only possible on mac … on my phone it should also be there even if i never turn
my mac on anymore“ — and, offered Obsidian Sync (paid) or a plugin: „Free plugin“. An Obsidian account syncs nothing by
itself, and his phone is a Pixel (no iCloud). So the sync also runs INSIDE Obsidian: `main.js` fetches from the same route
and writes the same notes on whatever device it is installed on, when Obsidian opens (if the last sync is older than six
hours), on its ribbon icon, or by the command „Lernen abgleichen“. Its settings: the app's address, the read-only key,
the folder, „Von selbst abgleichen“, and „Farben setzen“ for the graph.

- **Same promises as the script** (`main.js › syncVault`, the suite runs it on an in-memory vault): only notes that carry
  `lernen_id` inside its folder are ever touched; his part of a note survives rewrite and move; a note whose row is gone is
  trashed only when he wrote nothing in it, else it moves to `_Archiv`; every lecture is fetched before the first write;
  a served path outside the folder ends the sync.
- **No manifest**: a note names its row itself, so the plugin finds its notes by reading the folder. That lets the script
  and the plugin work on one vault, settles two notes swapping names in one sync, and clears an older copy of a row.
- **It moves notes through Obsidian** (`fileManager.renameFile`), so links in his own notes follow a renamed concept.
- **His own writing stays on the device he wrote it on.** Each device fetches the generated part for itself; nothing
  carries „Meine Notizen“ from one device to another. That is the price of no sync service, and he was told.
- The three text helpers in `main.js` mirror `obsidian-user-part.ts` (the suite holds them equal on a table of inputs);
  the export version is the same number in `main.js`, the script and `obsidian-export.ts`.

**Getting it onto a device** — signed in, so the download can carry the app's address and his key in the plugin's
`data.json` and nothing is typed on a phone (`obsidian-plugin.ts › pluginZip`; a request that came with a key gets 401):

| device | how |
|---|---|
| a phone or tablet, new vault | open `…/api/concepts/obsidian?plugin=vault` in the browser → `Lernkarte.zip` → extract → Obsidian „Open folder as vault“ → „Trust author and enable plugins“. The vault has the plugin installed and switched on. |
| a phone or tablet, existing vault | `…/api/concepts/obsidian?plugin` → `lernen-sync.zip` → extract → move the folder `lernen-sync` into `<vault>/.obsidian/plugins/` (a hidden folder) → switch it on under Community plugins |
| the Mac | `npx tsx scripts/sync-obsidian.ts plugin` writes it into the configured vault with the script's settings |

The zip is stored, not compressed (20 KB, no dependency). The plugin's two files are read from `public/` at request time
and are plain static files there too; they hold no secret.

**Not run inside Obsidian by me** (2026-11-26): he declined the screen access I asked for, so the plugin's sync is proven
on an in-memory vault and its calls were read against `obsidianmd/obsidian-api › obsidian.d.ts`, nothing more. The first
real run is his. `PluginSettingTab.display` is marked deprecated there since 1.13 (it still works).

## Not built

Model calls that draw more links (the linker is one switch away, `CONCEPT_POLICY.linker`, and he switched it off);
a way back from Obsidian into the app; day notes of what he practised (a hub per day turns the graph into a ball);
a download button in the app (the feature freeze: no new surface).
Carrying his own writing between devices (Obsidian Sync with the official headless client on the rented server was the
paid alternative he turned down). The plugin in a public repository, so BRAT could install and update it with taps.

## Suite

`obsidian`: the link rules, the vault's names and notes in both languages, the reads on a database (tenant scope, a
merged concept gone, twice the same answer), the route's 200 / 401 / 403 / 404 and its key (own scope, ended by a
renewal, never handed to a request that came with one), and the script against a local server:
only its own files, his part kept through rewrite and move, the archive, all or nothing, refused paths. Its fifth file runs the
plugin's sync on an in-memory vault (the same promises, a swap of names, a second copy of a row) and unpacks both
downloads; the Mac's `plugin` command is run against a temporary vault.
