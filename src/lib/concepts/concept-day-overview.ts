/**
 * A new lecture's intro inside the Runde (owner, 2026-11-29; docs/concepts-runde.md › "On screen", docs/concepts-brief.md):
 * `rundeIntros`, the lectures an open study Runde starts that have a short NotebookLM brief made and stored.
 *
 * History, so nobody rebuilds it: this file began the same day as „Überblick zuerst“ — a switch on Heute that showed each
 * new lecture's stored overview (line of argument, Kern) in its module card, and then inside the Runde. He removed both:
 * the overview text is „good for the backend but not for visible“ (it is the brief director's input,
 * `concept-lecture-brief.ts › briefSourceOf`), and the Heute block went with „Remove it“. `AppConfig.conceptOverviewFirst`
 * stays in the schema, unread (a column prod has is never dropped). The file keeps its name (root rule 9).
 */
import { prisma } from "@/lib/db";
import { BRIEF_KINDS, briefFormatOf } from "@/lib/concepts/concept-notebook-contract";
import type { RundeIntroView } from "@/lib/concepts/study-views";

/**
 * A Runde's intros (`concept-runde-store.ts › rundeView`, an open study Runde): the lectures it starts — an entry planned as
 * intake whose lecture he has never answered a question of, in this Runde or any other (a lecture's new facts are spread
 * over sibling Runden and over days: it is new once, not once per Runde) — that have a short NotebookLM brief made and
 * stored in the app, each with those questions' ids, in the Runde's order. [owner, 2026-11-29] Only the brief: the
 * lecture's overview text is the brief director's input (`concept-lecture-brief.ts`), not something this screen shows, and
 * no switch rules it — a brief exists because he pressed for it. Nothing while every first question was answered (no read
 * at all) or while he has no stored brief (one read). The screen shows an intro before the first of its questions and
 * counts it nowhere: no item, no attempt, no clock (`runde-results.ts › introFor`, `useConceptRunde`).
 */
export async function rundeIntros(userId: string, entries: readonly { itemId: string; planKind: string }[], answered: ReadonlySet<string>): Promise<RundeIntroView[]> {
  const intake = entries.filter((e) => e.planKind === "intake").map((e) => e.itemId);
  if (!intake.some((id) => !answered.has(id))) return [];
  const briefs = await storedBriefs(userId);
  if (!briefs.size) return [];
  const items = await prisma.conceptItem.findMany({ where: { userId, id: { in: intake }, lectureId: { in: [...briefs.keys()] } }, select: { id: true, lectureId: true } });
  const lectureOf = new Map(items.map((i) => [i.id, i.lectureId]));
  const byLecture = new Map<string, string[]>();
  for (const id of intake) {
    const lecture = lectureOf.get(id);
    if (lecture) byLecture.set(lecture, [...(byLecture.get(lecture) ?? []), id]);
  }
  // a lecture he already answered a first question of in this Runde is under way: no intro any more …
  const open = [...byLecture].filter(([, ids]) => !ids.some((id) => answered.has(id))).map(([lecture]) => lecture);
  if (!open.length) return [];
  // … nor one he answered anything of before: in an earlier Runde of today, or on an earlier day (flat IN list)
  const [begun, lectures] = await Promise.all([
    prisma.conceptItem.findMany({ where: { userId, lectureId: { in: open }, attempts: { some: {} } }, distinct: ["lectureId"], select: { lectureId: true } }),
    prisma.conceptLecture.findMany({ where: { userId, id: { in: open } }, select: { id: true, title: true } }),
  ]);
  const under = new Set(begun.map((i) => i.lectureId)), titles = new Map(lectures.map((l) => [l.id, l.title.trim()]));
  return open.filter((lecture) => !under.has(lecture) && titles.has(lecture))
    .map((lecture) => ({ lectureId: lecture, title: titles.get(lecture) as string, itemIds: byLecture.get(lecture) ?? [], brief: briefs.get(lecture) as { id: string; format: "video" | "audio" } }));
}

/** His short NotebookLM briefs that are ready AND stored in the app (`concept-lecture-brief.ts`; the intro plays one in
 *  place, never a link out), by lecture: the newest finished one where a lecture has both a video and an audio. One read. */
async function storedBriefs(userId: string): Promise<Map<string, { id: string; format: "video" | "audio" }>> {
  const out = new Map<string, { id: string; format: "video" | "audio" }>();
  const rows = await prisma.conceptNotebook.findMany({
    where: { userId, kind: { in: BRIEF_KINDS }, status: "ready", videoFile: { not: null } },
    orderBy: [{ completedAt: "desc" }, { id: "asc" }], select: { id: true, lectureId: true, kind: true },
  });
  for (const r of rows) {
    const format = briefFormatOf(r.kind);
    if (format && !out.has(r.lectureId)) out.set(r.lectureId, { id: r.id, format });
  }
  return out;
}
