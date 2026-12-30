// The attach reader's code half (owner, 2026-10-27; docs/concepts-team-upload.md › "Kontrollfragen und Seminare"): each of
// the two passes' replies checked against the attached file and the slides the call showed — only what stands there
// verbatim is kept (`src/lib/concepts/concept-attach.ts › verifyAttach`) —, joined into the attachment's mapping of its
// generation (`src/lib/concepts/concept-attach-store.ts › recordAttachPass`, the union of both passes, owner B1), then —
// once no pass is still open — the module's focus written (`src/lib/concepts/concept-focus-store.ts › applyFocus`).
// Suites: conceptattach, conceptattachdb.
import { passOf, verifyAttach, type AttachMapping, type AttachReply, type AttachTaskInput } from "@/lib/concepts/concept-attach";
import { attachVerifyInputFor } from "@/lib/concepts/concept-attach-module";
import { recordAttachPass, settleAttachPass, type AttachPassResult } from "@/lib/concepts/concept-attach-store";
import { applyFocus, type FocusResult } from "@/lib/concepts/concept-focus-store";
import { readKeyMap } from "@/lib/concepts/concept-team-queue";
import type { ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { outcome as done } from "@/lib/team/team-code-roles";

/** What a mapping holds, for the run's commits: questions (practice ones among them; unmapped = neither slide nor unit, nor
 *  any part with one), parts, remarks, seminar extras, and the parsed blocks code dropped. */
export function mappingCounts(m: AttachMapping): Record<string, number> {
  const hits = (x: { slides: unknown[]; units: unknown[] }) => x.slides.length + x.units.length > 0;
  return {
    questions: m.questions.length, practice: m.questions.filter((q) => q.practice).length,
    unmapped: m.questions.filter((q) => !hits(q) && !q.parts.some(hits)).length,
    parts: m.questions.reduce((n, q) => n + q.parts.length, 0), statements: m.statements.length, extras: m.extras.length, dropped: m.dropped,
  };
}

const NO_FOCUS: FocusResult = { swept: 0, marked: 0, restored: 0, replayed: 0, lifted: 0, added: 0, released: 0, synced: 0 };

/** The focus once the pass set is complete (whichever pass completes it writes; a second write is a no-op), with the
 *  commits it counts. */
async function focusOnce(ctx: ReduceContext, res: NonNullable<AttachPassResult>) {
  const f = res.complete ? await applyFocus(ctx.userId, res.module, ctx.now) : NO_FOCUS;
  return { swept: f.swept, marked: f.marked, restored: f.restored, replayed: f.replayed, lifted: f.lifted, added: f.added, released: f.released };
}

/**
 * Spec §2.12 „Mapping lands“, per pass: a reduced task is done; an attachment that is gone, or maps a newer generation by
 * now, takes nothing from this reply (warned); else code checks the reply and joins it into the generation's mapping by
 * compare-and-set (a lost one: nothing more). While the sibling pass is still open the mapping is stored, never the focus
 * written; the pass that completes the set writes it. A re-run joins the same mapping again (no change), and the focus is
 * idempotent. No follow-up.
 */
async function reduceAttach(ctx: ReduceContext, task: TaskRecord<AttachTaskInput>, parsed: AttachReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const { attachmentId, gen } = task.input;
  const input = await attachVerifyInputFor(ctx.userId, attachmentId, await readKeyMap(task.id));
  if (!input) return done([`attachment ${attachmentId} is gone — nothing written`]);
  if (input.gen !== gen) return done([`attachment ${attachmentId} maps generation ${input.gen} now, this reply is generation ${gen}'s — nothing written`]);
  const { mapping, warnings } = verifyAttach(parsed, input);
  const res = await recordAttachPass(ctx.userId, attachmentId, gen, passOf(task.input), mapping, input, task.runId);
  if (!res) return done([...warnings, "mapping not recorded (a newer generation or a delete came first) — nothing more"]);
  const wait = res.complete ? [] : [`pass ${passOf(task.input)} recorded; the other pass still maps — the focus waits for it`];
  return done([...warnings, ...wait], [], { ...mappingCounts(res.mapping), ...(await focusOnce(ctx, res)) });
}

/** A pass whose call failed for good leaves no mapping of its own: when its sibling's is recorded, the set is complete and
 *  that one acts alone (the focus written); with both failed, nothing changed — the view reads the run as failed, and
 *  „Nochmal versuchen“ resumes it. */
async function attachFailed(ctx: ReduceContext, task: TaskRecord<AttachTaskInput>): Promise<ReduceOutcome> {
  const warnings = [`attach reader ${task.key} failed`];
  const { attachmentId, gen } = task.input;
  const res = await settleAttachPass(ctx.userId, attachmentId, gen, passOf(task.input), task.runId);
  if (res) await focusOnce(ctx, res);
  warnings.push(res?.complete ? "the other pass's mapping acts alone" : "nothing changed");
  return { status: "degraded", followUps: [], warnings };
}

/** The attach reader's reducer; its IO is `src/lib/quiz/team-attach-io.ts › attachIO`. */
export const attachReducer: TeamRoleReducer<AttachTaskInput, AttachReply> = { reduce: reduceAttach, onFailed: attachFailed };
