// The DAG template shapes of the Konzept-Lernen team engine (split from concept-team-dag.ts along its size cap):
// templateShape over every RunKind, which suite teampolicy checks for group closure
import { attachStart } from "@/lib/concepts/concept-attach";
import { PRIORITY_CLASS, type RunKind } from "@/lib/concepts/concept-team-contract";
import {
  C1_KEY, C2_KEY, GROUP, INTAKE_KEY, PLAN_NIGHT_KEY, PLAN_SPRINT_KEY, PLAN_WEEK_KEY, SETTLE_KEY, appealKey, appealStart, auditKey, buildKey, checkKey,
  crossLinkKey, depthFirstKey, equivalenceKey, gapKey, gradeTask, groupDep, hallStart, importStart, integrationKey, keyRecheckKey, linkKey,
  mergeStart, mockStart, mockSubmitTasks, narrowKey, nightStart, patchVerifyKey, quickKey, readerKey, readerRestKey, recheckVerifyKey,
  regradeTask, relearnKey, repairKey, resolveKey, reverifyStart, sheetStart, sprintStart, taskKey, uploadStart, verifyHalfKey, verifyKey, weekStart,
  type DagNode,
} from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";

/** A start task as a DagNode (created with the run). */
function started(tasks: readonly NewTask[]): DagNode[] {
  return tasks.map((t) => ({ key: t.key, groupKey: t.groupKey ?? null, deps: t.deps ?? [], createdBy: null }));
}
/** Follow-ups of `creator` as DagNodes. */
function by(creator: string, ...nodes: Omit<DagNode, "createdBy">[]): DagNode[] {
  return nodes.map((n) => ({ ...n, createdBy: creator }));
}

/**
 * A representative expansion of every run kind — the start tasks of its template plus the
 * follow-ups its reducers enqueue (book §4.6), keyed by the builders above. The reducer phases
 * build exactly these shapes; suite teampolicy asserts group closure on each.
 */
export function templateShape(kind: RunKind): DagNode[] {
  switch (kind) {
    case "upload":
    case "import": {
      const start = kind === "upload"
        ? started(uploadStart({ uploadId: "up1", sources: [{ sourceId: "src1", pageCount: 45 }] }))
        : started(importStart({ lectureId: "lec1", uploadId: "up1", examInDays: 30 }));
      // The transcriber of the picture-body pages beside the readers (group read); the last reader part joins.
      const tr = taskKey("transcribe", "src1", 0);
      const readers = kind === "upload"
        ? started([{ key: tr, role: "transcriber", groupKey: GROUP.read, priorityClass: PRIORITY_CLASS.uploadFirst, input: {} }])
        : by(INTAKE_KEY, { key: readerKey(0), groupKey: GROUP.read }, { key: tr, groupKey: GROUP.read });
      const joiner = kind === "upload" ? readerKey(1) : readerKey(0);
      const b1 = buildKey("study", 0), b2 = buildKey("theory", 0), b3 = buildKey("precision", 0), rep = repairKey("unit1");
      // [P9b] c1 → gap build + settle → coalesced verifies + c2; a dropped Kern core's repair is in group verify, and so
      // are the halves of a verify batch that timed out (here the repair's).
      const v1 = verifyKey(SETTLE_KEY, 0), v2 = verifyKey(SETTLE_KEY, 1), rep2 = repairKey("unit2"), vr = verifyKey(rep2, 0);
      const qa = quickKey("f1", "f9"), da = depthFirstKey("0");
      const g1 = gapKey(0);
      return [
        ...start, ...readers,
        ...by(tr, { key: narrowKey(tr) as string, groupKey: GROUP.read }),
        ...by(joiner, { key: readerRestKey("src1"), groupKey: GROUP.read }, { key: b1, groupKey: GROUP.build }, { key: b2, groupKey: GROUP.build },
          { key: b3, groupKey: GROUP.build, deps: [groupDep(GROUP.read)] }),
        ...by(b1, { key: rep, groupKey: GROUP.build }),
        ...by(C1_KEY, { key: g1, groupKey: GROUP.gap }, { key: SETTLE_KEY, deps: [groupDep(GROUP.gap)] }),
        ...by(SETTLE_KEY, { key: v1, groupKey: GROUP.verify }, { key: v2, groupKey: GROUP.verify }, { key: C2_KEY, deps: [groupDep(GROUP.verify)] }),
        ...by(v1, { key: rep2, groupKey: GROUP.verify }, { key: qa, groupKey: GROUP.quick }, { key: checkKey(qa), groupKey: GROUP.check, deps: [qa] }),
        ...by(rep2, { key: vr, groupKey: GROUP.verify }),
        ...by(vr, { key: verifyHalfKey(vr, 0), groupKey: GROUP.verify }, { key: verifyHalfKey(vr, 1), groupKey: GROUP.verify }),
        ...by(v2, { key: da, groupKey: GROUP.depth }, { key: checkKey(da), groupKey: GROUP.check, deps: [da] }),
        ...by(C2_KEY, { key: linkKey("lec1"), groupKey: GROUP.link }),
      ];
    }
    case "sheet":
      return started(sheetStart({ sheetSourceId: "s1", solutionSourceId: "s2", moduleCode: "M1" }));
    case "grade": {
      const a = gradeTask({ attemptId: "a1", role: "grader_deep", priority: 10 });
      const b = gradeTask({ attemptId: "a2", role: "grader_micro", priority: 30 });
      return [
        ...started([a, b, regradeTask({ attemptId: "a3", role: "grader_micro", priority: 30 }, 1)]),
        ...by(a.key, { key: auditKey("a1"), groupKey: GROUP.audit }),
        ...by(b.key, { key: equivalenceKey("a2") }),
      ];
    }
    case "mock":
      return [
        ...started(mockStart("m1")),
        ...started(mockSubmitTasks([{ attemptId: "a1", role: "grader_deep", priority: 20 }, { attemptId: "a2", role: "grader_micro", priority: 20 }])),
      ];
    case "appeal": {
      const start = appealStart("a1");
      return [
        ...started(start),
        ...by(appealKey("a1"), { key: patchVerifyKey("a1"), deps: [appealKey("a1")] }, { key: resolveKey("a1"), deps: [patchVerifyKey("a1")] }),
      ];
    }
    case "merge":
      return started(mergeStart("e1"));
    case "night": {
      const day = "2026-10-12";
      const d = taskKey("da", "need", "c1");
      return [
        ...started(nightStart(day, new Date(0))),
        ...by(PLAN_NIGHT_KEY,
          { key: d, groupKey: GROUP.depth }, { key: checkKey(d), groupKey: GROUP.check, deps: [d] },
          { key: taskKey("cl", "f1-f15"), groupKey: GROUP.closed }, { key: relearnKey(day) },
          { key: keyRecheckKey(day) }, { key: recheckVerifyKey(day) }),
      ];
    }
    case "week": {
      const link = crossLinkKey("M1"), author = integrationKey("M1");
      return [
        ...started(weekStart("2026-W42")),
        ...by(PLAN_WEEK_KEY, { key: link, groupKey: GROUP.link }, { key: author, deps: [link] }, { key: checkKey(author), deps: [author] }),
      ];
    }
    case "reverify":
      return started(reverifyStart({ itemId: "i1", factIds: ["f1", "f2"], reason: "wrong_key" }));
    case "hall":
      return started(hallStart({ deckId: "d1", pages: 3 }));
    case "attach":
      return started(attachStart({ attachmentId: "a1", gen: 1 }));
    case "sprint": {
      const d = taskKey("da", "need", "c1");
      return [
        ...started(sprintStart({ key: "3|Statistik", studyDay: "2026-10-12" })),
        ...by(PLAN_SPRINT_KEY, { key: d, groupKey: GROUP.depth }, { key: checkKey(d), groupKey: GROUP.check, deps: [d] }),
      ];
    }
  }
}
