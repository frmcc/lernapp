# Konzept-Lernen — the stored videos („Video ansehen“)

A finished NotebookLM video of a concept is downloaded into the app's own storage and plays in its card in the
Bibliothek. The videos themselves (arming, the row queue, the sweep, limits): `docs/concepts-notebooklm.md`. Hub:
`docs/concepts.md`.

## What the owner asked (2026-11-28)

„There is this feature where I can generate the video or any type of element per dedicated command, not a chat message
[…] I want that it works like that, and I also want it to use the download artifact feature so that in library for the
kern konzepts I have beside it a button that when I press it I can watch the video it generated. We can use my google
drive I think to database it, I have enough storage space.“

- **Dedicated commands.** Konzept-Lernen already used them and still does, for every step: `POST …/artifacts/generate`
  (`src/lib/notebooklm/nlm-notebook-ops.ts › startVideo`), `GET …/artifacts/tasks/{task}` (`› pollArtifactOnce`) and now
  `GET …/artifacts/download` (`› openVideoDownload`). No path sends a chat message: v1's two workers, the only ones that
  fell back to the notebook chat, left with v1 on 2026-11-29 (`docs/decisions.md`).
- **The button.** A Kern's video (and any video he asked for himself) is fetched by itself. Every ready video's chip
  reads „Video ansehen“ and plays the file in its card; one not in the app yet is fetched on that press.

## The same evening: „always there“, and his Pixel

„On my Pixel Via is set up as the shortcut for the web app so that I can't see media — can that be switched off only for
the NotebookLM things in the Bibliothek, and make sure it is really always shown there, because for one I was just
linked to the notebook; that should not happen.“ Then: „no, it redirected me to the notebook“.

- **Why he was sent to the notebook.** The first version linked a ready video to NotebookLM until its file was stored.
  Read from the wrapper's own log (read-only): every download that failed after the deploy was Cloud Run refusing the
  wrapper's answer over 32 MiB („Response size was too large“); the four videos of 18–27 MB came through. So the big
  videos never got a file and stayed links. Now the app asks for a video in ranges below the limit (`The download`),
  the migration 20261128230000_concept_notebook_fetch_asked gave the failed ones their tries back, and the chip never
  links out: „Video ansehen“ opens the player, which fetches a file not in the app yet on the press (`fetchAsked`).
- **Via.** His Pixel's web-app shortcut opens the app in his rebuilt Via („Via ohne Medien“, the Pixel sandbox
  `~/Downloads/Google pixel sandbox`, its CLAUDE.md and CHANGELOG), which blocks every video in its network filter and
  page script. Via v10 lets through exactly one thing: an embedded request to `/api/concepts/notebooks/video` on one of
  the app's hosts, from a window showing the app (`via/patch/Media.java › SRS_VIDEO`, `via/keine-videos.user.js ›
  SRS_VIDEO`). That is why the app serves the bytes itself (`Serving and the player`) instead of a link into the bucket:
  a redirect to Google's storage would fall outside the exception. Installing v10 needs his ADB window
  (sandbox rule); its way back is in that CHANGELOG.
- **Where the files live: the app's bucket, not his Drive.** The bucket (`src/lib/platform/blob-storage.ts`) already
  holds his lecture files, is private, and reads any byte range of a video with nothing to set up.
  His Drive cannot be written by the app today: the service account has no Drive storage of its own and cannot create a
  file in a personal Drive (the reason the Abendkapitel's Drive drop is switched off, `docs/daily-reading.md`, its
  delivery section; `src/lib/reading/daily-reading.ts › dropToDrive`). Drive would need a one-time consent of his
  Google account for the `drive.file` scope and a refresh token kept on both hosts, and every play would stream
  through the app (it does now anyway, for Via). A semester of Kern videos is a few GB: cents a month in the bucket.
  `› saveStream`, `› objectSize` and `› readObjectRange` are the places a move to Drive would change.

## Which videos are fetched

`src/lib/concepts/concept-notebook-auto.ts › fetchDue`, rule 4 of that file's header:

- a kind "video" row that is `ready`, in a notebook, no file yet (`› awaitsFile`; without a task id the wrapper takes the
  notebook's first completed video), and
- first every one he pressed „Video ansehen“ on (`fetchAsked`, the earliest press first, any tier: `› askVideoFile`,
  `POST /api/concepts/notebooks {action:"watch", id}`), then, newest finished first, his own press to make it (`manual`)
  or a concept that is a Kern now and not merged away;
- **one download per account at a time**, in every process (none is claimed while a ready video row holds a live
  lease), and at most `› VIDEO_FETCH` `perSweep` (1) a sweep.

His switch „Automatisch an/aus“ does not rule this: it holds back what an upload arms, and a download makes nothing
new. A video of the old rule (every T1 concept, before 2026-11-25) whose concept is no Kern is fetched only when he
presses it (fewer media fetches against his Google account, which Google has flagged before).

## The download

`src/lib/quiz/concept-nlm-fetch.ts › fetchVideos`, called by `src/lib/quiz/concept-nlm-sweep.ts › sweepConceptNotebooks`
right after its completion polls (a render the poll finds finished is fetched in the same sweep) and before the
kickoffs. Never throws.

1. `src/lib/concepts/concept-notebook-store.ts › claimFetches` leases the row (the queue's 20-min lease; every write
   is the same compare-and-set as the sweep's).
2. `src/lib/notebooklm/nlm-notebook-ops.ts › openVideoDownload` asks the wrapper for
   `…/artifacts/download?type=video&artifact_id=<task>` with `Range: bytes=…` of `VIDEO_FETCH.rangeBytes` (30 MiB),
   range after range (`src/lib/quiz/concept-nlm-fetch.ts › ranges`) until the file's size. For each, the wrapper lets
   notebooklm-py read the video's media URL and fetch the whole file with the account's cookies, then answers that span
   (Starlette's FileResponse: a 206 with `Content-Range`; up to 5 min until its headers). Cloud Run refuses any wrapper
   answer over 32 MiB, so a video of 33–60 MB costs two fetches from Google. A span that does not start where the last
   one ended, or ends short, fails the try; a wrapper that answers a range with the whole file (200) is read once.
3. The stream is piped into storage (`src/lib/platform/blob-storage.ts › saveStream`), never held whole in memory, under
   `VIDEO_FETCH.timeoutMs` (10 min), at `› videoPathOf`: `users/<user>/concept-videos/<row>.mp4`. One object per row:
   a second try overwrites it, nothing is orphaned. What arrives must open like an MP4 (its `ftyp` box): a sign-in
   page or an error body is never stored.
4. `videoFile` (the storage URL) and `videoBytes` are written under the lease, `fetchAsked` cleared.

The row stays `ready` whatever happens; a failure shows only in the player (its view's `fetch` "failed", „Nochmal
versuchen“), and a press clears it:

| failure | then |
|---|---|
| sign-in (401/403, „Failed to initialize NotebookLM client“) | `fetchAfter` + 1 h, nothing counted; the sweep's kickoffs STOP for the same reason (`docs/concepts-notebooklm.md`, its state machine) |
| anything else (the wrapper's bare 500 for a video not ready or unreadable, Cloud Run's size refusal, a 502, a timeout, no MP4) | `fetchTries` + 1, `fetchAfter` = 30 min × 2^(failures before); the fifth ends the tries by itself until his next press |

Numbers: `src/lib/concepts/concept-notebook-auto.ts › VIDEO_FETCH`.

**When it runs.** With him on the Bibliothek: `src/lib/concepts/concept-notebook-store.ts › readNotebooks` names the
60-s poll while a file is on its way (`src/lib/concepts/concept-notebook-auto.ts › fetchPending`), the 10-s one while a
video he pressed is (`fetch` "asked"), and each read
starts a sweep while one is due (`› needsSweep`): about one video a minute (only with a NotebookLM service to fetch
from, `› notebookService`: without one nothing is polled for). With nobody there, a file alone never
wakes the app (`src/lib/team/team-tick-gate.ts › tickWouldAct` defers it); the sweeps that poll a render fetch it when
it finishes, and the videos that were ready before this feature follow the next time he opens the app.

## Serving and the player

- `src/app/api/concepts/notebooks/video/route.ts › GET` (`?id=<row id>`): session (401), the `concepts` grant (403),
  his own fetched video (`src/lib/concepts/concept-notebook-store.ts › storedVideoOf`, else 404). It answers
  `src/lib/concepts/concept-video-file.ts › videoResponse`: the app reads the asked byte range from storage itself
  (`src/lib/platform/blob-storage.ts › objectSize`, `› readObjectRange`; dev-local from `LOCAL_BLOB_DIR`) and answers a
  206 of at most `› MAX_SPAN` (8 MiB; the player asks for the rest as it plays), a request without a range the whole
  file streamed without a length. No link into the bucket: his Via lets video through from this address and path only,
  and no answer nears Cloud Run's 32 MiB.
- The view carries `watch: true` once stored and `fetch` "asked" | "failed" before
  (`src/lib/concepts/concept-notebook-contract.ts › ConceptNotebookView`), never the file's URL; the client builds the
  address with `› videoSrcOf`.
- `src/components/concepts/ConceptNotebookParts.tsx › ConceptVideoChip`: with a player, every ready video a button
  „Video ansehen“ (EN „Watch video“; `aria-expanded`, `aria-controls="video-panel:<conceptId>"`, the chip's key
  `video:<conceptId>`); a render a quiet pill „Video entsteht…“; never a link to the notebook (only without a player).
- `src/components/concepts/ConceptVideoPlayer.tsx › ConceptVideoPlayer`, under the card's header
  (`src/components/concepts/ConceptCardView.tsx › ConceptCardView`): stored, a native `<video>` (seek, speed, full
  screen; `controlsList="nodownload"`), 16:9, at most 720 px wide; not yet, „Video wird aus NotebookLM geholt…“ in the
  same frame while it is on its way, after a failed try „Das Video konnte nicht geholt werden.“ with „Nochmal versuchen“,
  and „Video holen“ when nothing asked for it (the press did not get through: never a spinner nothing waits for). A file that does not
  load says so and offers „Nochmal laden“. „In NotebookLM öffnen“ stays a quiet link below, never the main action.
- State: `src/hooks/useConceptNotebooks.ts › useConceptNotebooks` returns `player`
  (`src/lib/concepts/concept-notebook-contract.ts › VideoPlayerHost`): one card open at a time; opening a video whose
  file is not in the app posts `{action:"watch"}` quietly (no toast: the player shows it), `fetchAgain` is „Nochmal
  versuchen“; `takePlay` is true once for the press that opened it, so a stored video starts at once (inside the
  press: the browser allows sound), and one mounted again later or arriving after the press waits for his play.

## Data

`prisma/schema.prisma › ConceptNotebook`, migrations 20261128190000_concept_notebook_video_file and
20261128230000_concept_notebook_fetch_asked (additive; the second also gave every unfetched video its tries back):

| field | meaning |
|---|---|
| `videoFile` | the MP4's storage URL once fetched; null: the player fetches it on his press |
| `videoBytes` | its size |
| `fetchTries` | failed downloads (the fifth ends the tries by itself until his next press) |
| `fetchAfter` | the download's next try; set after a failed try (the player says so) |
| `fetchAsked` | he pressed „Video ansehen“ before the file was there: fetched first, the player waits |

A deleted lecture's rows cascade; `src/lib/concepts/concept-store.ts › deleteLecture` lists their files first and
removes them once the lecture is gone (a failure is logged, never the delete's). The notebooks stay in NotebookLM, as
before.

## Open, his call

- **The notebook cap.** Once a video's file is in the app, its notebook is no longer needed to watch it. Deleting a
  concept notebook after its file is stored would end the cap problem (`docs/concepts-notebooklm.md`, „Notebook cap“).
  Not built: notebooks are never deleted without his word.
- **The wrapper keeps every download in its `/tmp`** (memory on Cloud Run) until the instance stops: its download route
  answers a `FileResponse` and never removes the file, and each range of a big video is one more whole file. With 4 GiB
  and one video a minute this has room for some dozens of videos per instance life. **Owner follow-up, not applied**
  (his wrapper, he deploys): in `download_artifact` of `app.py`, `from starlette.background import BackgroundTask` and
  `return FileResponse(out_path, filename=filename, background=BackgroundTask(os.remove, out_path))`.
- **Videos of no Kern from before 2026-11-25** are fetched only on his press. Fetching them by themselves too is one
  condition in `fetchDue` (more media fetches against his Google account).

## Suites

`conceptnlm`: `tests/test-concept-nlm-9.ts` (which are fetched, the download into a temp folder, every failure class,
the read, the serving in ranges, the chip and the player, the migrations); `tests/test-concept-nlm-10.ts` (a 33 MiB
video in ranges under the fake wrapper's 32 MiB refusal, a wrapper that ignores ranges or answers the wrong one, his
press first and any tier, the fast poll, a video without a task id, the migration's reset, the capped range answer);
`tests/test-concept-nlm-5.ts` (the hook's `player` and its quiet press); `tests/test-concept-nlm-3.ts` (the migrations
equal db push). Via's page-script half was checked in headless Chrome (the sandbox CHANGELOG, Via v10).
