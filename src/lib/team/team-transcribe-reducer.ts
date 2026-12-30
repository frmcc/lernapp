// The transcriber's code half (P9b decision (b) of 2026-09-29): a reply's pages checked against their own pages (the P9d
// guard), the accepted ones into their page rows' text, marked „aus Bild gelesen“, for the builders that wait for them.
// Suites: teamtranscribe (pure), teamupload.
import { prisma } from "@/lib/db";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { narrowKey } from "@/lib/concepts/concept-team-dag";
import { applyTranscripts, ownText } from "@/lib/concepts/concept-anchor";
import {
  callUnread, checkTranscripts, isContentBlock, markUnread, planRetranscribeTasks, planSinglePageTasks, replyRejected, singleReadsLeft, transcriptsOf,
  type TranscriberReply, type TranscriberTaskInput,
} from "@/lib/concepts/concept-transcribe";
import { saveTranscripts, uploadSkips } from "@/lib/concepts/concept-knowledge-store";
import { dropSkippedTranscripts } from "@/lib/concepts/concept-transcript-store";
import { TEAM_TASK_ERRORS } from "@/lib/concepts/concept-team-policy";

/**
 * The transcriber (IO `src/lib/quiz/team-transcribe-io.ts › transcriberIO`) reads an upload's
 * picture-body pages beside the Reader; the builders of those pages wait for the transcriber tasks
 * that read them — it, its `:r1`, its re-read groups and its single-page reads ([P9h4, SYS-11]
 * `concept-transcript-deps.ts › waitForOwnTranscripts`, `team-knowledge-reducers.ts › readerReducer`).
 *
 * [P9d, live-run Must 1] First the guard (`src/lib/concepts/concept-transcribe.ts ›
 * checkTranscripts`): a page whose transcript lacks its own text layer's words (header, title) is
 * dropped with a warning; a reply with two such pages is rejected whole — none of it is written.
 * [P9e, Must 5] An Abo call under the unread floor with no page that carried its own layer words
 * read no attachment (`› callUnread`): every page of it is rejected (`› markUnread`). Of the
 * accepted pages, what code keeps (`› transcriptsOf`: the lines its text layer does not already
 * hold — its own text, an earlier transcript left out —, its table rows and its printed number)
 * goes into the page's text after `concept-anchor.ts › IMAGE_TEXT_MARK`, its table rows also into
 * its `tableText` (`› applyTranscripts`; `concept-knowledge-store.ts › saveTranscripts` writes the
 * row and notes the transcribed and rejected pages in its source's stats): a builder quotes them, a
 * hit there is an `image` anchor (risk, the pro verifier with the page image, his first-use tap).
 * [P9e] A page the Reader skipped is written too; the store then settles it
 * (`concept-transcript-store.ts › dropSkippedTranscripts`, here after the write and at the join): a
 * transcript that says something stays and lifts the skip, any other is dropped.
 *
 * Re-reads, each page at most one of each: a rejected reply, or a part a content-safety block or
 * its deadline failed, is read once more in groups of 3–4 pages (`concept-transcribe.ts › planRetranscribeTasks`); [P9e]
 * a page still without an accepted transcript after its group (rejected, left out, or the group
 * blocked or timed out) — and a page the guard rejected alone in a part's reply — is read once more
 * alone (`concept-transcribe.ts › planSinglePageTasks`, a one-page slice, at most `SINGLE_PAGE_REREADS_MAX` per upload,
 * pages the Reader counts as content only); a single read that fails names its page, which stays on
 * the figure path. Pages a part's reply left out get the executor's one `:r1`. All of them are group
 * read: the builders of their pages wait for them too; the run never fails for a page. Idempotent: a second reduce
 * writes the same text (an earlier transcript is replaced, never doubled) and plans the same keys
 * (the queue treats them as there).
 */

const pageList = (pages: readonly number[]) => pages.join(", ");

/** The pages of the task's source the Reader skipped (none before the join; a lifted skip no more). */
async function skippedPages(ctx: ReduceContext, input: TranscriberTaskInput): Promise<Set<number>> {
  return new Set((await uploadSkips(ctx.userId, input.uploadId)).filter((s) => s.sourceId === input.sourceId).map((s) => s.page));
}

/** [P9e] The single-page reads of `pages` (the Reader's skips left out: the budget is for content),
 *  within what the upload's other transcriber tasks left of `SINGLE_PAGE_REREADS_MAX`. */
async function singleReads(task: TaskRecord<TranscriberTaskInput>, pages: readonly number[], skipped: ReadonlySet<number>): Promise<NewTask<TranscriberTaskInput>[]> {
  const wanted = pages.filter((p) => !skipped.has(p));
  if (!wanted.length || task.input.single) return [];
  const keys = (await prisma.conceptTask.findMany({ where: { runId: task.runId, role: "transcriber" }, select: { key: true } })).map((t) => t.key);
  return planSinglePageTasks(task, wanted, singleReadsLeft(task, keys));
}

async function reduceTranscriberTask(ctx: ReduceContext, task: TaskRecord<TranscriberTaskInput>, parsed: TranscriberReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return { status: "done", followUps: [], warnings: [] };
  const input = task.input;
  const rows = await prisma.conceptSourcePage.findMany({
    where: { userId: ctx.userId, sourceId: input.sourceId, page: { in: [...input.pages] } }, select: { page: true, label: true, text: true, tableText: true },
  });
  const byPage = new Map(rows.map((r) => [r.page, r]));
  // The page's own layer: an earlier transcript (a re-read group's) is no layer, neither in the text nor in the table rows.
  const layers = new Map(rows.map((r) => [r.page, [ownText(r.text), ownText(r.tableText), r.label ?? ""].join("\n")]));
  const guarded = checkTranscripts(input, parsed, layers).filter((c) => byPage.has(c.page));
  const unread = callUnread(guarded, ctx.served, input.pages.length);
  const checks = unread ? markUnread(guarded, ctx.served?.inputTokens ?? 0, input.pages.length) : guarded;
  const transcripts = transcriptsOf(input, parsed, layers, checks).filter((t) => byPage.has(t.page));
  const read = transcripts.filter((t) => t.lines.length);
  const pages = applyTranscripts(read.map((t) => {
    const r = byPage.get(t.page);
    return { sourceId: input.sourceId, page: t.page, text: r?.text ?? "", tableText: r?.tableText ?? "", figureHeavy: false, textless: false };
  }), read);
  const written = await saveTranscripts(ctx.userId, input.sourceId, pages.map((p) => ({ page: p.page, text: p.text, tableText: p.tableText })), checks);
  // The join may have landed while this reduce ran: its skips settle what was just written on them.
  const settled = await dropSkippedTranscripts(ctx.userId, input.uploadId, await uploadSkips(ctx.userId, input.uploadId));
  const skipped = await skippedPages(ctx, input);

  const rejected = checks.filter((c) => !c.accepted);
  const whole = replyRejected(checks);
  const inReply = new Set(parsed.pages.map((p) => p.page));
  const missing = input.pages.filter((p) => !inReply.has(p));
  const failedPages = rejected.map((c) => c.page);
  // A part's whole rejection goes to groups, a page it rejected alone to a read of its own; a group's every page without a transcript to one.
  const regroup = !input.split && whole ? planRetranscribeTasks(task, failedPages) : [];
  const singles = input.single ? [] : await singleReads(task, input.split ? [...failedPages, ...missing.filter((p) => !failedPages.includes(p))] : whole ? [] : failedPages, skipped);
  const alone = new Set(singles.map((t) => t.input.pages[0]));
  const warnings: string[] = [];
  if (unread) warnings.push(`no attachment read: ${ctx.served?.inputTokens ?? 0} input tokens for ${input.pages.length} page(s), under the floor — every page rejected`);
  if (rejected.length) {
    const why = rejected.map((c) => `${c.page} (${c.reason})`).join(", ");
    const left = failedPages.filter((p) => !alone.has(p));
    const next = regroup.length ? `read again in ${regroup.length} group(s)`
      : [alone.size ? `pages ${pageList([...alone])} read again alone` : "", left.length ? `pages ${pageList(left)} stay figure pages` : ""].filter(Boolean).join("; ");
    warnings.push(`transcript rejected: pages ${why} — ${next}`);
  }
  if (missing.length) {
    const asked = missing.filter((p) => alone.has(p)), left = missing.filter((p) => !alone.has(p));
    if (narrowKey(task.key) && !input.split) warnings.push(`pages ${pageList(missing)} not in the reply — asked again (:r1)`);
    else {
      if (asked.length) warnings.push(`pages ${pageList(asked)} not in the reply — read again alone`);
      if (left.length) warnings.push(`pages ${pageList(left)} not transcribed — they stay figure pages`);
    }
  }
  const mine = (refs: readonly { sourceId: string; page: number }[]) => refs.filter((r) => r.sourceId === input.sourceId).map((r) => r.page);
  if (mine(settled.dropped).length) warnings.push(`pages ${pageList(mine(settled.dropped))} skipped by the Reader — their transcript is dropped`);
  if (mine(settled.kept).length) warnings.push(`pages ${pageList(mine(settled.kept))} skipped by the Reader — their transcript stays as page text, the skip is lifted`);
  return {
    status: "done", followUps: [...regroup, ...singles], warnings,
    commits: {
      pages: written, lines: read.reduce((n, t) => n + t.lines.length, 0), nothingToAdd: transcripts.length - read.length,
      illegible: transcripts.reduce((n, t) => n + t.illegible, 0), missing: missing.length, rejected: rejected.length, regroups: regroup.length,
      singles: singles.length, skipKept: mine(settled.kept).length,
    },
  };
}

/** A transcriber that failed. A content-safety block or [P9e, Could 4] its deadline fails it on its
 *  first attempt (`concept-team-policy.ts › failureAction`: the same pages sent again were blocked,
 *  answered with invented text, or ran out the deadline again): a part's pages are read once more in
 *  groups (P9d, Should 2), a group's one by one ([P9e], within the upload's single-read budget, the
 *  Reader's skips left out); any other failure (after its attempts), or a single read failing, leaves
 *  its pages on the figure path, and the builders waiting for its pages go on without them
 *  (ROLE_STATIC.transcriber degrades, never fails the run); [P9h5 review, FID-2; call 8] a blocked re-read's builders go at its
 *  block, beside its single reads (`concept-transcript-deps.ts › pagesBlocked`, read by the queue's recount). [P9g, Could 1] A single read the content
 *  filter blocked also marks its page's transcript rejected (`concept-knowledge-store.ts ›
 *  saveTranscripts` with the page's failed check, nothing written to the page), so the measure names
 *  it; it is never read again with other words (call 5). */
async function transcriberFailed(ctx: ReduceContext, task: TaskRecord<TranscriberTaskInput>): Promise<ReduceOutcome> {
  const input = task.input;
  // A final failure stores its reason code in `error` and the provider's message in `warnings` (team-exec.ts › applyFailure).
  const row = await prisma.conceptTask.findUnique({ where: { id: task.id }, select: { error: true, warnings: true } });
  const timedOut = row?.error === TEAM_TASK_ERRORS.readTimeout, blocked = isContentBlock(`${row?.error ?? ""}\n${row?.warnings ?? ""}`);
  if (input.single && blocked) {
    await saveTranscripts(ctx.userId, input.sourceId, [], input.pages.map((page) => ({ page, accepted: false })));
    return { status: "degraded", followUps: [], warnings: [`${task.key} blocked by content safety — page ${pageList(input.pages)} stays a figure page, its transcript marked rejected`] };
  }
  if (!input.single && (timedOut || blocked)) {
    const why = timedOut ? "timed out" : "blocked by content safety";
    if (!input.split) {
      const regroup = planRetranscribeTasks(task, input.pages);
      if (regroup.length) return { status: "degraded", followUps: regroup, warnings: [`${task.key} ${why} — pages ${pageList(input.pages)} read again in ${regroup.length} group(s)`] };
    } else {
      const singles = await singleReads(task, input.pages, await skippedPages(ctx, input));
      const alone = singles.map((t) => t.input.pages[0]), left = input.pages.filter((p) => !alone.includes(p));
      if (singles.length) {
        return {
          status: "degraded", followUps: singles,
          warnings: [`${task.key} ${why} — pages ${pageList(alone)} read again alone${left.length ? `; pages ${pageList(left)} stay figure pages` : ""}`],
        };
      }
    }
  }
  return { status: "degraded", followUps: [], warnings: [`${task.key} failed — pages ${pageList(input.pages)} stay figure pages`] };
}

/** The transcriber's reducer (P9b decision (b)), joined with `transcriberIO` in `team-registry.ts`. */
export const transcriberReducer: TeamRoleReducer<TranscriberTaskInput, TranscriberReply> = { reduce: reduceTranscriberTask, onFailed: transcriberFailed };
