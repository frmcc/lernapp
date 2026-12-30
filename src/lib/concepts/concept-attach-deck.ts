// „Prüffragen der Folien nachlesen“ (owner, 2026-11-17: lectures uploaded before the goal reader took Reflexions- and
// Lernkontrollfragen — „we need … so we post improve these uploads“; docs/concepts-attach.md › "Prüffragen der Folien
// nachlesen"): a team upload's own check questions read again and mapped like an attached Kontrollfragen file.
/*
 * One `ConceptAttachment` row per upload of `format` "deck" — kind kontrollfragen, no file, sha256 `deck:<uploadId>` (the
 * unique index refuses a second one). Its run (kind attach, the usual cap) starts with ONE `goal_reader` task over the
 * upload's stored pages (`concept-goals.ts › planGoalsTask`, the prompt of today, his pick for „Lernziel-Leser“); the
 * goal reader's reducer (`src/lib/team/team-goals-reducer.ts`) hands the verified check questions here
 * (`deckQuestionsRead`): they become the row's one page, and the two `attach_reader` passes follow
 * (`concept-attach.ts › attachStart`). From there the row is a Kontrollfragen file like any other: its mapping, its focus,
 * „Neu zuordnen“, „Fokus aus“, „Entfernen“ (`concept-attach-store.ts`). No check question on the slides: the row holds an
 * empty mapping of its generation (the card's guard line) and no pass runs. Three calls a lecture, a retry within the cap —
 * fixed by code, never a call per question (root rule 7). Objectives are not re-read into `ConceptLecture.goals`: the
 * Reader mapped those at the upload.
 *
 * Row by row, compare-and-set on `version`, no `$transaction` (root rule 5); every query scoped by userId; no memory row
 * is touched before a mapping is verified. Zero model calls here.
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import { attachStart } from "@/lib/concepts/concept-attach";
import { attachPeriodKey, type AttachPage } from "@/lib/concepts/concept-attach-store";
import { planGoalsTask, type LecturerGoal } from "@/lib/concepts/concept-goals";
import { TEAM_RUN_CAPS } from "@/lib/concepts/concept-team-contract";
import { createRun } from "@/lib/concepts/concept-team-runs";
import type { NewTask } from "@/lib/concepts/concept-team-types";

/** `ConceptAttachment.format` of a row made from the upload's own slides (a file's is pdf or docx). */
export const DECK_FORMAT = "deck";
/** Its `sha256`: one per upload. */
export const deckAttachSha = (uploadId: string): string => `deck:${uploadId}`;
/** Its name, as the card and the run's label show it. */
export const DECK_NAME = { german: "Prüffragen der Folien", english: "The slides' own check questions" } as const;
/** Writes that lose their compare-and-set are tried again this often. */
const CAS_ATTEMPTS = 3;

/** The row's one page: the verified check questions as a numbered list, each verbatim — what the attach reader maps. */
export function deckPagesOf(questions: readonly { text: string }[], title: string): AttachPage[] {
  return [{ page: 1, title, text: questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n"), tableText: "", textless: false }];
}

export type DeckStart = { ok: true; id: string; runId: string } | { ok: false; status: 409; error: "duplicate" | "noPages" };

/**
 * The deck's row with its run: the row first (a second one for the upload → 409 „duplicate“), then the run
 * `attach:<id>:1` with its one goal reader task, named on the row. An upload without a page of text → 409 „noPages“. A run
 * that cannot be made takes the row back with it and throws. The caller checked the lecture and kicks the drain.
 */
export async function createDeckAttachment(
  a: { userId: string; uploadId: string; semester: number; subjectMain: string; language: "german" | "english" }, now: Date = new Date(),
): Promise<DeckStart> {
  const sources = (await prisma.conceptSource.findMany({
    where: { userId: a.userId, uploadId: a.uploadId, kind: "lecture" }, select: { id: true, pageCount: true, name: true }, orderBy: [{ ordinal: "asc" }, { id: "asc" }],
  })).map((s) => ({ sourceId: s.id, pageCount: s.pageCount, name: s.name }));
  const goals = planGoalsTask(a.uploadId, sources);
  if (!goals) return { ok: false, status: 409, error: "noPages" };
  const name = DECK_NAME[a.language];
  let row: { id: string; version: number };
  try {
    row = await prisma.conceptAttachment.create({
      data: {
        userId: a.userId, uploadId: a.uploadId, semester: a.semester, subjectMain: a.subjectMain, kind: "kontrollfragen", name, format: DECK_FORMAT,
        sha256: deckAttachSha(a.uploadId), uniDid: null, pageCount: 0, pages: "[]",
      },
      select: { id: true, version: true },
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, status: 409, error: "duplicate" };
    throw err;
  }
  let runId: string;
  try {
    runId = (await createRun({
      userId: a.userId, kind: "attach", periodKey: attachPeriodKey(row.id, 1), label: `${a.language === "english" ? "Check questions" : "Kontrollfragen"} · ${name}`,
      subjectMain: a.subjectMain, language: a.language, input: { attachmentId: row.id }, callCap: TEAM_RUN_CAPS.attach,
    }, [{ ...goals, input: { ...goals.input, attach: { attachmentId: row.id, gen: 1 } } }], now)).run.id;
  } catch (err) {
    await prisma.conceptAttachment.deleteMany({ where: { id: row.id, userId: a.userId } }).catch(() => undefined);
    throw err;
  }
  await prisma.conceptAttachment.updateMany({ where: { id: row.id, userId: a.userId, version: row.version }, data: { runId, version: { increment: 1 } } });
  return { ok: true, id: row.id, runId };
}

/** What the goal reader's reducer gets back: the passes to enqueue (none without a question), what to warn, the questions kept. */
export interface DeckRead { followUps: NewTask[]; warnings: string[]; questions: number }

/**
 * The goal reader's verified goals of a deck row's run: its check questions become the row's page and the two attach
 * passes follow; without one the row takes an empty mapping of its generation (the view reads it as mapped, the plan as a
 * file that hits nothing) and no pass runs. A row that is gone, no deck row, or maps a newer generation by now: nothing
 * written. Idempotent: a second reduce writes the same page and returns the same passes (the queue adds only what is
 * missing).
 */
export async function deckQuestionsRead(userId: string, at: { attachmentId: string; gen: number }, goals: readonly LecturerGoal[]): Promise<DeckRead> {
  const questions = goals.filter((g) => g.kind === "question");
  const nothing = (warning: string): DeckRead => ({ followUps: [], warnings: [warning], questions: 0 });
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const row = await prisma.conceptAttachment.findFirst({
      where: { id: at.attachmentId, userId }, select: { gen: true, version: true, format: true, uploadId: true, name: true },
    });
    if (!row || row.format !== DECK_FORMAT) return nothing(`attachment ${at.attachmentId} is gone — nothing written`);
    if (row.gen !== at.gen) return nothing(`attachment ${at.attachmentId} maps generation ${row.gen} now, these questions are generation ${at.gen}'s — nothing written`);
    const data = questions.length
      ? { pages: JSON.stringify(deckPagesOf(questions, row.name)), pageCount: 1 }
      : { mapping: JSON.stringify({ gen: at.gen, uploads: [row.uploadId], questions: [], statements: [], extras: [], dropped: 0 }) };
    const res = await prisma.conceptAttachment.updateMany({ where: { id: at.attachmentId, userId, version: row.version }, data: { ...data, version: { increment: 1 } } });
    if (!res.count) continue;
    return questions.length ? { followUps: attachStart(at), warnings: [], questions: questions.length } : nothing("the slides print no check question — nothing to map");
  }
  return nothing(`attachment ${at.attachmentId} kept changing — nothing written`);
}
