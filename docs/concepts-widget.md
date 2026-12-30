# Konzept-Lernen — the phone's „Heute“ widget (engine `team`)

[owner, 2026-11-26] „a widget … that shows what there is still to do today and … when i press … a module … it
automatically goes into the round“. His own Android app draws it (the „SRS Master Via“ starter app, outside this
repo); this repo serves what it reads and the page it opens. The desk it mirrors: `docs/concepts-desk.md`; the Runde
it opens: `docs/concepts-runde.md`.

## Feed

`GET /api/widget/today` (`src/app/api/widget/today/route.ts`, `src/lib/concepts/widget-feed.ts › widgetFeedOf`): one
row per module of `day.runden`, the desk's cards (`src/components/concepts/ConceptDayRunden.tsx › rundenByModule`),
open modules first, finished ones last and dimmed — „Fortsetzen · d/t“ for the Runde he is in (and „noch n Runden“
after it), else „{n} Runden · {m} Min.“, a finished one „✓ n Runden“. The head's „{n} Runden · {m} Min.“ is what is
left; with nothing open the rows go and the desk's day line stands instead
(`src/components/concepts/ConceptDesk.tsx › dayLine`, mirrored by `widget-feed.ts › emptyLine`). `until` is the
study day's end (04:00 Berlin, exact on both DST nights): the widget drops the rows then, even offline. `v` changes
only with a shape an installed widget would misread. Under engine `ladder` or without the grant: no rows, „Öffne die
App für deinen Tag.“ German or English by the account's language.

The day comes from the latest team deck read [owner, 2026-11-26: „Ja, beschleunigen“]: every read
(`src/lib/concepts/concept-queries.ts › teamDeck` — the desk, the page, the TV status, the widget itself) leaves its day
view in the server's memory (`src/lib/concepts/widget-cache.ts`), and the feed answers from it at once
(`widget-feed.ts › readWidgetFeed`). After a Runde the desk reads the day anew, so the widget, asked as he leaves the
web app, already sees it. A copy older than `WIDGET_FRESH_MS` (2 min) is answered as it is and read anew after the
response (`after()`, one read per account at a time); none for this study day (the first request after 04:00 or after a
restart) is read now — 11–23 s on his data, measured 2026-11-26, which is why the widget reads for up to 60 s. Never an
activity note or a drain: the widget asks every 30 minutes, all day long.

## Links it opens

Frozen, like the feed's URL (`src/app/api/AGENTS.md`): an installed widget holds them.

- A module's row: `/?runde=<semester>|<subjectMain>` (`src/lib/concepts/widget-link.ts › widgetPath`).
  `src/hooks/useWidgetLink.ts` reads it once, takes it out of the address and opens the module's Runde as its button
  would (`› nextRundeOf`: the one he is in, the earliest started first, else the first planned); a module with
  nothing left → the toast „{Modul}: für heute ist nichts mehr offen.“ A finished row opens `/`.
- Pairing: `/#widget=<token>` — a fragment, so the token never reaches a server log.

## Pairing

The widget makes its token itself (32 random bytes). Opened with it, the page asks first — „Handy-Widget erkannt ·
Verbinden“, the one-action pill (10 s) — because a link from anyone else must not pair a stranger's phone with his
account; only his „Verbinden“ posts it (`POST /api/widget/pair`, session). The server keeps its SHA-256
(`AppConfig.widgetTokenHash`, unique): one token per account, a new pairing replaces the old one, a phone paired with
another account moves. Anything but a paired token answers 401, which the widget shows as „Tippen, um das Widget mit
deinem Konto zu verbinden“; after that tap it asks the server again by itself for three minutes.

## Suite

`widgetfeed`: the links (round trips, the token's shape, what stays in the address, which Runde a row opens), the
feed (rows, wording, day lines, the study day's end on both DST nights, English), pairing (only the hash stored, one
token one account, a new pairing replaces, no settings row pairs nothing) and the route's 401 / 200.
