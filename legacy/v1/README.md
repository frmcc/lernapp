# legacy/v1 — the retired v1 engine's prompts (not built, not deployed)

v1 was the first study engine: **one quiz per lecture**. An upload became a blueprint, „Quiz 1 (Tag 1)“, a
tutor brief and NotebookLM podcast scripts; two co-examiners and a chief examiner graded the answers, and a
pass unlocked the next quiz on the ladder Tag 1 → 3 → 7 → 21 → 60. It ran beside Konzept-Lernen until the
owner removed it on **2026-11-29** („v2 is the way better one … v1 is just waste of code space“). Konzept-Lernen
(engine `team`, and `ladder` for older accounts) is the only engine now.

This folder keeps v1's **prompt text** readable, so nothing written for it is lost:

| path under `legacy/v1/` | what it is |
|---|---|
| `src/lib/prompts/quiz-tag-{1,3,7,21,60}.prompt.ts` | the five quiz prompts, one per ladder step (DE + EN) |
| `src/lib/prompts/quiz-blueprint.prompt.ts`, `quiz-topic-scan.prompt.ts` | the lecture blueprint and the topic split's scan |
| `src/lib/prompts/quiz-tutor-prompt-{quiz,assessment}.prompt.ts`, `quiz-podcast.prompt.ts` | the tutor briefs and the NotebookLM podcast scripts |
| `src/lib/prompts/grade-{co-pruefer,chef-pruefer}.prompt.ts` | the co-examiners and the chief examiner |
| `src/lib/prompts/grade-{video-pass,video-repeat,retry-quiz-fail,mastery-quiz,comprehension-quiz}.prompt.ts`, `grade-special-sheet-notes.ts` | the follow-ups after a grade: video scripts, retry, mastery and Verständnis-Check sheets |
| `src/lib/prompts/quiz-prompts.ts`, `grade-prompts.ts`, `chem-prompts.ts`, `math-prompts.ts`, `psych-prompts.ts`, `quiz-student-context.prompt.ts` | the assemblers and addenda exactly as they were on the last v1 commit (they also list the Konzept-Lernen keys of that day) |
| `src/lib/quiz/quiz-generators5.ts`, `quiz-generators5-special.ts`, `blueprint-builders.ts`, `coverage-ledger.ts` | prompt text written inline: the five-author ensemble, the blueprint builders and linker, the coverage ledger |
| `src/lib/quiz/quiz-stage.ts`, `quiz-level-specs.ts`, `topic-split.ts` | how the prompts were composed: the request, the task counts per level, the topic split |
| `src/app/api/tutor/chat/route.ts`, `src/app/api/translate/route.ts`, `src/app/api/tts/route.ts`, `src/lib/grading/external-tutor.ts` | inline prompt text of the Live-Tutor, the feedback translator, the tutor's voice and the third-party tutor hand-off |
| `src/lib/notebooklm/notebooklm.ts` | the NotebookLM client as it was, with v1's podcast and video-prompt workers and the chat they fell back to |

Every file is a verbatim copy from the git tag **`v1-final`** (commit `e12a205`, the last commit with v1).
The paths mirror where each file lived, so `legacy/v1/src/lib/prompts/quiz-tag-1.prompt.ts` was
`src/lib/prompts/quiz-tag-1.prompt.ts`.

## Why it is outside the app

Nothing here is compiled, linted, tested or shipped: `tsconfig.json` and `eslint.config.mjs` exclude
`legacy/`, the repo guards skip it (`tests/guards/repo-graph.ts › trackedFiles`), and `.dockerignore` and
`.gcloudignore` keep it out of the server image and the Cloud Run upload. The files still import their old
neighbours, most of which are gone — read them, don't run them.

## The whole engine

Everything else v1 had — routes, the generation and grading pipelines, the quiz screen, the library, the
tutor, the suites — is in git, not here:

```bash
git show v1-final:src/lib/grading/grading-pipeline.ts
```

```bash
git ls-tree -r --name-only v1-final -- src/lib/quiz src/lib/grading src/components/quiz
```

The database keeps every v1 table and column (`SRSItem`, its `ReviewLog` rows, the v1 grant columns on
`AppConfig`): no migration dropped anything, and the old lectures' history still counts in Statistik.
