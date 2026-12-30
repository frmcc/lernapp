// The night's upkeep (book §4.6 „night“, „reverify“; §5.3.8, §5.4.5; K-L3): report and stale-item re-checks,
// chronic-debt demotion and the knowledge retries — code steps of `plan_night` beside its authoring. Suite: teamnight.
// SECTIONS (grep "^// §"):
//   §1 Reports · §2 Stale items · §3 Chronic debt · §4 Knowledge retries
import { prisma } from "@/lib/db";
import { berlinDateOfDay } from "@/lib/concepts/concept-days";
import type { Tier } from "@/lib/concepts/concept-facts";
import type { ItemSecret } from "@/lib/concepts/concept-item-types";
import { FOREGROUND_MARKERS, dayOf, dialPlanningFor, targetsOf } from "@/lib/concepts/concept-memory-events";
import { markSweepOnly } from "@/lib/concepts/concept-memory-store";
import { chronicDebt } from "@/lib/concepts/concept-minutes";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { catchUpOn, readT1OnlySafely, restsUnderT1Only, sprintOn, t1OnlyShieldSince } from "@/lib/concepts/concept-t1-only";
import { moduleKeyOf } from "@/lib/concepts/library-sync";
import { PRIORITY_CLASS, type TaskStatus } from "@/lib/concepts/concept-team-contract";
import { recheckVerifyKey, reverifyStart, resolveKey, splitsOnTimeout } from "@/lib/concepts/concept-team-dag";
import { TEAM_TASK_ERRORS } from "@/lib/concepts/concept-team-policy";
import { parseJson, refreshReadiness } from "@/lib/concepts/concept-team-queue";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import { keyFactIds, setItemStatus } from "@/lib/concepts/concept-items-store";
import { REPORTED_STATUSES, REVERIFY_TRIES, recheckTask, type ResolveInput } from "@/lib/team/team-resolve";
import { reverifyTries } from "@/lib/team/team-resolve-facts";
import { NIGHT_CALLS, type NightBudget } from "@/lib/team/team-night-authoring";

/**
 * What the night fixes up by code before and beside its authoring; each report or stale re-check
 * is weighed against the night's calls like an author call, the rest costs none in the night run
 * (a revived knowledge task spends its upload run's calls). Row by row, CAS or an idempotent
 * `updateMany`; a repeat finds its work done.
 */

/** Failed knowledge tasks a night revives in their upload runs, and the calls each may add there. */
export const NIGHT_KNOWLEDGE_RETRIES = 4;
const RETRY_CALLS = { builder: 4, linker: 2 } as const;
const OPEN: TaskStatus[] = ["queued", "parked", "running", "reducing"];
const DEAD_FACT = new Set(["dropped", "duplicate", "retired", "conflicted"]);
/** Fact statuses a report's re-check may still settle (`team-resolve-facts.ts › keepFacts`), and who settled one for good. */
const OPEN_FACT = new Set(["verified", "anchored", "figure_pending", "unverified"]);
const TRUSTED = new Set(["pro", "student"]);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : []);

// §1 Reports

/**
 * A report („Frage melden“, „Folie sagt etwas anderes“) whose re-check left its flag open (a check
 * failed or was stopped) and none is running: its re-check again in the night run — the item check,
 * for a wrong key, off-lecture material or a differing slide also its facts' pro re-check — until
 * `REVERIFY_TRIES` runs held one; then its flags are dismissed („ungeprüft“). [bug sweep #18] One whose
 * item a check already retired gets no item check, only the pro re-check of the facts no answer settled
 * yet (still suspended, or standing and not pro- or student-verified; `retiredRetry`), so a fact a
 * „Folie sagt etwas anderes“ suspended — and its other items — come back once a re-check confirms it.
 */
export async function reportRetries(userId: string, budget: NightBudget, now: Date): Promise<{ tasks: NewTask[]; dismissed: number }> {
  const flags = await prisma.conceptItemFlag.findMany({
    where: { userId, status: "open", kind: { in: ["report", "slide_differs"] }, item: { status: { in: [...REPORTED_STATUSES, "retired"] } } },
    orderBy: { createdAt: "asc" }, select: { itemId: true, reason: true, kind: true, item: { select: { targets: true, secret: true, status: true } } },
  });
  const tasks: NewTask[] = [];
  let dismissed = 0;
  for (const f of [...new Map(flags.map((x) => [x.itemId, x])).values()]) {
    const running = await prisma.conceptTask.count({ where: { userId, status: { in: OPEN }, key: { in: [resolveKey(f.itemId), `${resolveKey(f.itemId)}:w`] } } });
    if (running) continue;
    if ((await reverifyTries(userId, f.itemId)) >= REVERIFY_TRIES) {
      dismissed += (await prisma.conceptItemFlag.updateMany({
        where: { userId, itemId: f.itemId, status: "open", kind: { in: ["report", "slide_differs"] } },
        data: { status: "dismissed", resolvedAt: now, resolution: JSON.stringify({ result: "unchecked", tries: REVERIFY_TRIES }) },
      })).count;
      continue;
    }
    const reason = f.kind === "slide_differs" ? "slide_differs" : f.reason ?? "other";
    const secret = parseJson<ItemSecret | null>(f.item.secret, null);
    const factIds = ["wrong_key", "not_in_lecture", "slide_differs"].includes(reason)
      ? [...new Set([...targetsOf(f.item.targets).facts, ...(secret ? keyFactIds(secret, f.item) : [])])] : [];
    if (f.item.status === "retired") {
      // the item check is moot: only the re-check of the facts still open (a report's calls minus its item check)
      const retry = await retiredRetry(userId, f.itemId, factIds, reason);
      if (budget.take(retry.some((t) => t.role === "verifier") ? NIGHT_CALLS.report - NIGHT_CALLS.stale : 0)) tasks.push(...retry);
    } else if (budget.take(factIds.length ? NIGHT_CALLS.report : NIGHT_CALLS.stale)) tasks.push(...reverifyStart({ itemId: f.itemId, factIds, reason, priorityClass: PRIORITY_CLASS.night }));
  }
  return { tasks, dismissed };
}

/** [bug sweep #18] A retired report item's retry: the pro re-check of its facts no answer settled yet, then `resolve`
 *  (`team-resolve.ts › decideReverify` reads the retired item as decided); with none left, `resolve` alone closes the flag. */
async function retiredRetry(userId: string, itemId: string, factIds: readonly string[], reason: string): Promise<NewTask[]> {
  const facts = factIds.length ? await prisma.conceptFact.findMany({ where: { userId, id: { in: [...factIds] } }, select: { id: true, status: true, verifiedBy: true } }) : [];
  const open = facts.filter((x) => x.status === "suspended" || (OPEN_FACT.has(x.status) && !TRUSTED.has(x.verifiedBy ?? ""))).map((x) => x.id);
  const verify = open.length ? [recheckTask(recheckVerifyKey(itemId), open, PRIORITY_CLASS.night)] : [];
  const input: ResolveInput = { mode: "reverify", itemId, reason };
  return [...verify, { key: resolveKey(itemId), role: "resolve", deps: verify.map((t) => t.key), onDepFail: "run", priorityClass: PRIORITY_CLASS.night, input }];
}

// §2 Stale items

/**
 * Stale items (a fact they cite was corrected, dropped or deleted): one citing a fact that is gone
 * is retired now (a replacement is written on the unit's next need); one whose facts all stand is
 * re-checked (its item check alone — its facts are verified) and goes live again when it passes;
 * a fact still suspended keeps it waiting; after `REVERIFY_TRIES` unanswered checks it is retired.
 * [owner, 2026-11-24] Never a ticked case twin (`case_choice`): code derived it and code holds it to its source
 * (`concept-case-twin-store.ts › refreshCaseTwins`) — no model re-checks one.
 */
export async function staleItems(userId: string, budget: NightBudget): Promise<{ tasks: NewTask[]; retired: number }> {
  const items = await prisma.conceptItem.findMany({ where: { userId, status: "stale", family: { not: "case_choice" } }, orderBy: { updatedAt: "asc" }, select: { id: true, targets: true, secret: true } });
  const cited = new Map(items.map((i) => {
    const t = targetsOf(i.targets), secret = parseJson<ItemSecret | null>(i.secret, null);
    const own = secret && "elements" in secret ? secret.elements.flatMap((e) => e.factIds) : [];
    return [i.id, { facts: [...new Set([...t.facts, ...(secret ? keyFactIds(secret, i) : []), ...own])], sets: t.sets, cores: t.cores }];
  }));
  const all = [...cited.values()];
  const [facts, sets, cores] = await Promise.all([
    prisma.conceptFact.findMany({ where: { userId, id: { in: [...new Set(all.flatMap((c) => c.facts))] } }, select: { id: true, status: true } }),
    prisma.conceptFactSet.findMany({ where: { userId, id: { in: [...new Set(all.flatMap((c) => c.sets))] } }, select: { id: true } }),
    prisma.concept.findMany({ where: { userId, id: { in: [...new Set(all.flatMap((c) => c.cores))] }, mergedIntoId: null }, select: { id: true } }),
  ]);
  const status = new Map(facts.map((f) => [f.id, f.status]));
  const tasks: NewTask[] = [];
  let retired = 0;
  for (const item of items) {
    const c = cited.get(item.id) as { facts: string[]; sets: string[]; cores: string[] };
    const gone = c.facts.some((id) => !status.has(id) || DEAD_FACT.has(status.get(id) as string))
      || c.sets.some((id) => !sets.some((s) => s.id === id)) || c.cores.some((id) => !cores.some((x) => x.id === id));
    const out = !gone && (await reverifyTries(userId, item.id)) >= REVERIFY_TRIES;
    if (gone || out) {
      if (await setItemStatus(userId, item.id, "retired", { from: ["stale"], reason: gone ? "stale: cited fact gone" : "stale: re-check unanswered" })) retired++;
      continue;
    }
    if (c.facts.some((id) => status.get(id) === "suspended")) continue;
    const running = await prisma.conceptTask.count({ where: { userId, status: { in: OPEN }, key: resolveKey(item.id) } });
    if (!running && budget.take(NIGHT_CALLS.stale)) tasks.push(...reverifyStart({ itemId: item.id, factIds: [], reason: "stale", priorityClass: PRIORITY_CLASS.night }));
  }
  return { tasks, retired };
}

// §3 Chronic debt

/**
 * Chronic debt (K-L3, errata 7; the semester simulation's night): over the study day that just
 * ended, fact and set units — T2, and T1 past its first learning step — whose spaced review or
 * intake has waited the policy's study days become sweep-only (`markSweepOnly`: the derived day is
 * cleared for the sweep window, `ladderDueDate` untouched). Returns the units demoted. A row in the
 * foreground of his attached Kontrollfragen or seminar (`fg`, `up`, `add`) is never demoted; a row
 * the focus layer changed (`focusAt`: a restore or release) counts its overdue days from that day on,
 * so a detach never demotes the backlog the focus caused (`concept-focus-store.ts`). [owner, 2026-11-01] A row his „Nur T1“
 * module rests is never demoted (it is no debt); once he switched the module off again, a row that rested counts its overdue
 * days from that switch (`concept-t1-only.ts › t1OnlyShieldSince`), so the resting weeks' backlog is not demoted at once. The
 * switch is read strictly but for an unmigrated database (`readT1OnlySafely`): a failed read fails the night's step.
 * [owner, 2026-11-28] A row of a module on „Aufholen“ is never demoted (`concept-t1-only.ts › catchUpOn`): he is working
 * through its backlog, at 40 new units a day far more than the rule's study days hold; switched off, its rows count their
 * overdue days from that switch (`› t1OnlyShieldSince`). [owner, 2026-12-29] Nor is one of a module on „Klausur-Sprint“,
 * waiting or running (`› sprintOn`): he starts it a month before the exam, when all of it is long overdue.
 */
export async function demoteChronicDebt(userId: string, ended: number, now: Date): Promise<number> {
  const [{ isStudy }, t1] = await Promise.all([dialPlanningFor(userId, now).study(), readT1OnlySafely(userId, now)]);
  const before = berlinDateOfDay(ended);
  const rows = await prisma.conceptMemory.findMany({
    where: {
      userId, unitKind: { in: ["fact", "set"] }, sweepOnly: false, muted: false, tier: { in: ["T1", "T2"] }, focus: { notIn: [...FOREGROUND_MARKERS] },
      OR: [{ nextReviewDate: { lt: before } }, { ladderDueDate: { lt: before } }],
    },
    select: { unitId: true, unitKind: true, semester: true, subjectMain: true, tier: true, phase: true, nextReviewDate: true, ladderDueDate: true, focus: true, focusAt: true, sweepOnly: true },
  });
  const studyDays = (a: number, b: number) => { let n = 0; for (let d = a + 1; d <= b; d++) if (isStudy(d)) n++; return n; };
  const units = rows.filter((r) => !(r.tier === "T1" && r.phase === "learning") && !restsUnderT1Only(r, t1) && !catchUpOn(t1, moduleKeyOf(r)) && !sprintOn(t1, moduleKeyOf(r))).map((r) => {
    const introduced = r.phase === "review" || r.phase === "relearn";
    const intakeDay = dayOf(r.ladderDueDate) ?? dayOf(r.nextReviewDate);
    const due = introduced ? dayOf(r.nextReviewDate) : intakeDay;
    const from = [dayOf(r.focusAt), dayOf(t1OnlyShieldSince(r, t1))].filter((d): d is number => d !== null);
    const since = due !== null ? Math.max(due, ...from) : due;
    return { unitId: r.unitId, tier: r.tier as Tier, introduced, intakeDay, overdueStudyDays: since !== null && since < ended ? studyDays(since, ended) : 0 };
  });
  const ids = chronicDebt(units, ended, CONCEPT_POLICY.planner);
  return ids.length ? markSweepOnly(userId, ids) : 0;
}

// §4 Knowledge retries

/**
 * The knowledge retries (book §4.6 night, §5.2.5 failure matrix): a builder that failed with units
 * left `unbuilt` (units mode; a gap or repair build is not retried) and a linker that failed get
 * ONE night retry each, in their own upload or Nachbauen run (its reducers read the upload; a run he
 * stopped stays stopped): the task queued afresh marked `nightRetry` — at class 3, a Nachbauen's at
 * its class 5 (D59) — its units `pending` again, the run reopened with room for the calls. [bug sweep #51]
 * A chunk its timeout split (`splitsOnTimeout`) is never retried: its units are its `<key>:u<n>` builds'.
 * ≤ `NIGHT_KNOWLEDGE_RETRIES` a night; [owner, 2026-11-05] a linker only while `CONCEPT_POLICY.linker.on`.
 * A lecture left `degraded` — his team lecture, or a ladder lecture a Nachbauen rebuilt (`buildRunId`) —
 * with no unit pending or unbuilt (a ladder concept no import mapped is none) and no build or link open
 * in its run (`buildRunId`, else its upload's) is `ready`. [2026-11-05] One left in `facts` with no
 * linker open there (a stop cancelled it, or it was queued before the switch went off) settles as the
 * linker would have (`team-code-roles.ts › settleLectures`): `ready`, `degraded` with a unit unsettled.
 */
export async function knowledgeRetries(userId: string, studyDay: string, now: Date): Promise<{ builders: number; linkers: number; lectures: number }> {
  const done = { builders: 0, linkers: 0, lectures: 0 };
  const degraded = await prisma.conceptLecture.findMany({
    where: { userId, buildState: { in: ["degraded", "facts"] }, OR: [{ lane: "team" }, { buildRunId: { not: null } }] },
    select: { id: true, uploadId: true, buildRunId: true, buildState: true },
  });
  for (const l of degraded) {
    const facts = l.buildState === "facts";
    const [unsettled, open] = await Promise.all([
      prisma.concept.count({ where: { userId, lectureId: l.id, mergedIntoId: null, buildState: { in: ["pending", "unbuilt"] } } }),
      prisma.conceptTask.count({
        where: { userId, runId: l.buildRunId ?? l.uploadId, status: { in: OPEN }, role: { in: facts ? ["linker"] : ["builder", "verifier", "linker"] } },
      }),
    ]);
    if (open || (unsettled && !facts)) continue;
    const to = unsettled ? "degraded" : "ready";
    done.lectures += (await prisma.conceptLecture.updateMany({ where: { id: l.id, userId, buildState: l.buildState }, data: { buildState: to } })).count;
  }
  const retried = CONCEPT_POLICY.linker.on ? ["builder", "linker"] : ["builder"];
  const failed = await prisma.conceptTask.findMany({
    where: { userId, status: "failed", role: { in: retried }, run: { kind: { in: ["upload", "import"] }, status: { not: "cancelled" } } },
    orderBy: { finishedAt: "asc" }, select: { id: true, runId: true, key: true, role: true, input: true, error: true, groupKey: true, run: { select: { kind: true } } },
  });
  const revived = new Map<string, number>();
  for (const t of failed) {
    if (done.builders + done.linkers >= NIGHT_KNOWLEDGE_RETRIES) break;
    const input = parseJson<Record<string, unknown>>(t.input, {});
    if (input.nightRetry) continue;
    let units: string[] = [];
    if (t.role === "builder") {
      if (input.mode !== "units" || t.groupKey === "gap") continue;
      // Re-sent, it re-asked the built units, and its second timeout split onto the taken keys: no build, its unit `pending` for good.
      if (t.error === TEAM_TASK_ERRORS.timeout && splitsOnTimeout({ role: t.role, key: t.key, input })) continue;
      units = (await prisma.concept.findMany({ where: { userId, id: { in: strs(input.unitIds) }, buildState: "unbuilt", mergedIntoId: null }, select: { id: true } })).map((c) => c.id);
      if (!units.length) continue;
    } else if (!(await prisma.conceptLecture.count({ where: { userId, id: str(input.lectureId) } }))) continue;
    const res = await prisma.conceptTask.updateMany({
      where: { id: t.id, status: "failed" },
      data: {
        status: "queued", attempts: 0, depsPending: 0, notBefore: null, error: null, finishedAt: null, parkCount: 0, parkReason: null, reduceTries: 0, leaseUntil: null,
        drainerId: null, leadTaskId: null, parsed: null, reducedAt: null, input: JSON.stringify({ ...input, nightRetry: studyDay }),
        priorityClass: t.run.kind === "import" ? PRIORITY_CLASS.backfill : PRIORITY_CLASS.night,
      },
    });
    if (!res.count) continue;
    if (units.length) await prisma.concept.updateMany({ where: { userId, id: { in: units }, buildState: "unbuilt" }, data: { buildState: "pending" } });
    if (t.role === "builder") done.builders++; else done.linkers++;
    revived.set(t.runId, (revived.get(t.runId) ?? 0) + RETRY_CALLS[t.role as "builder" | "linker"]);
  }
  for (const [runId, calls] of revived) {
    const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { callCap: true, callCount: true } });
    if (!run) continue;
    await prisma.conceptRun.updateMany({ where: { id: runId }, data: { status: "running", completedAt: null, callCap: Math.max(run.callCap, run.callCount + calls) } });
    await refreshReadiness(runId, now);
  }
  return done;
}
