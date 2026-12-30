/**
 * [P9h4, SYS-11] What a builder of picture-body pages waits for, pure (docs/concepts-team.md, „Picture-body pages“): the
 * transcriber tasks that read ITS pages, never the whole read group. The dep is the read group scoped to one page
 * (`transcriptDep`); the queue's recount (`concept-team-queue.ts › refreshReadiness`) counts it open while a transcriber
 * task of the run that reads that page is open — the part, its `:r1`, its re-read groups, its single reads, whoever
 * enqueued them: a reduce enqueues its follow-ups before its task ends; a final failure's `onFailed` enqueues right after
 * (`src/lib/team/team-exec.ts › applyFailure`), and a recount another lane runs in between lets that page's builders go
 * without the re-read — the window the whole read group had whenever the failing task was its last open one. A
 * transcriber that fails ends too: its pages stay figure pages (P9b decision (b), unchanged); [P9h5 review, FID-2] a re-read the
 * content filter blocked lets its pages go at once (`pagesBlocked`). The first barrier still waits for the whole read group, so the
 * settle and the gap builds see every transcript.
 *
 * Run 9 (Hämatologie, 2026-10-03) held 12 of its 16 builders on the read group until p46's single read failed at
 * 18:18:32 — 9 of them read no p46; with own-page waits 8 were ready at the join (18:11:39), one at 18:15:43 (p49's
 * single read), three at 18:18:32 (p46), and the replay of its calls ends the knowledge calls at 28.1 min, not 30.6
 * (with a join at 3.0 min, without run 9's reader block: 27.4 instead of 31.0).
 */
import { GROUP, groupDep } from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import type { BuilderTaskInput, PageRef } from "@/lib/concepts/concept-knowledge";

/** A page as a read dep's scope: `<sourceId>:<page>`. */
const scopeOf = (sourceId: string, page: number): string => `${sourceId}:${page}`;
const SCOPED_READ = new RegExp(`^${GROUP.read}@(.+:\\d+)$`);

/** The dep that waits for every transcriber task of the run that reads `page` of `sourceId`: the read group scoped to that
 *  page, `group:read@<sourceId>:<page>` (`concept-team-dag.ts › depGroup` reads it as the group `read@<sourceId>:<page>`). */
export const transcriptDep = (sourceId: string, page: number): string => `${groupDep(GROUP.read)}@${scopeOf(sourceId, page)}`;

/** The page scope a dep group names (`read@<sourceId>:<page>`, `transcriptDep`'s), or null for any other group. */
export function transcriptScopeOf(group: string): string | null {
  return SCOPED_READ.exec(group)?.[1] ?? null;
}

/**
 * The page scopes the run's open transcriber tasks read (`open`: role and parsed input of every task not yet ended; other
 * roles are passed over). Null when an open transcriber's input names no readable pages: then every scoped dep waits, as
 * for the whole read group — a page it may read is never let go early.
 */
export function pagesBeingRead(open: readonly { role: string; input: unknown }[]): Set<string> | null {
  const out = new Set<string>();
  for (const t of open) {
    if (t.role !== "transcriber") continue;
    const { sourceId, pages } = (t.input ?? {}) as { sourceId?: unknown; pages?: unknown };
    if (typeof sourceId !== "string" || !sourceId || !Array.isArray(pages) || !pages.every((p) => Number.isInteger(p))) return null;
    for (const p of pages as number[]) out.add(scopeOf(sourceId, p));
  }
  return out;
}

/**
 * [P9h5 review, FID-2; call 8 of the eleventh run] The page scopes a content-safety block let go: every page of a RE-READ of the run (a
 * group of the part's pages, `split`, or a single page) that ended `failed` with `blockedError` (`concept-team-policy.ts ›
 * TEAM_TASK_ERRORS.contentBlock`). The queue's recount meets their `transcriptDep` at once (`concept-team-queue.ts › refreshReadiness`):
 * the builders of a blocked group start at its block (0 calls), reading the page images they attach; the single reads still run
 * and feed the gap builds (the first barrier waits for the whole read group), a transcript that lands before a builder's reduce
 * is read there, an image fact without one lands `figure_pending` (never studied before his tap), and no page is read again with
 * other words. A blocked PART lets nothing go: its groups re-read the other pages, whose transcripts the builders still wait for.
 * Run 11 (Psychosomatik): p22 was blocked as part, group and single page (239 + 163 + 218 s); precision:1 (p22–23) began 8.8 min
 * after the join; with the group's block letting go, the replay ends the knowledge calls at 24.7 min, not 27.6.
 */
export function pagesBlocked(ended: readonly { role: string; status: string; error: string | null; input: unknown }[], blockedError: string): Set<string> {
  const out = new Set<string>();
  for (const t of ended) {
    if (t.role !== "transcriber" || t.status !== "failed" || t.error !== blockedError) continue;
    const { sourceId, pages, split } = (t.input ?? {}) as { sourceId?: unknown; pages?: unknown; split?: unknown };
    if (split !== true || typeof sourceId !== "string" || !sourceId || !Array.isArray(pages)) continue;
    for (const p of pages) if (Number.isInteger(p)) out.add(scopeOf(sourceId, p as number));
  }
  return out;
}

/** [P9h5, SYS10-7] The pages of an upload a transcriber reads — its picture bodies and its large figures
 *  (`concept-page-model.ts › transcriberPagesOf`) —: the join's builders wait for these (`waitForOwnTranscripts`). */
export const transcriberRefs = <P extends PageRef & { pictureBody?: boolean; largeFigure?: boolean }>(pages: readonly P[]): P[] =>
  pages.filter((p) => p.pictureBody || p.largeFigure);

/** The reader join's builders, each with one `transcriptDep` per picture-body page (`picture`; [P9h5] and per large-figure page:
 *  every page a transcriber reads, `transcriberRefs`) among its pages; a builder without such a page waits for no transcriber. */
export function waitForOwnTranscripts(builders: readonly NewTask<BuilderTaskInput>[], picture: readonly PageRef[]): NewTask<BuilderTaskInput>[] {
  const pictured = new Set(picture.map((p) => scopeOf(p.sourceId, p.page)));
  return builders.map((t) => {
    const deps = [...new Set(t.input.pages.filter((p) => pictured.has(scopeOf(p.sourceId, p.page))).map((p) => transcriptDep(p.sourceId, p.page)))];
    return deps.length ? { ...t, deps: [...(t.deps ?? []), ...deps] } : t;
  });
}
