// @suite teamupload
/**
 * [owner, 2026-11-05] The upload with the Linker off (`src/lib/concepts/concept-policy.ts › CONCEPT_POLICY.linker.on`
 * false) — run with `npm run test:teamupload` (the harness: tests/team-upload-harness.ts; the linker itself, with the
 * switch on: tests/test-team-upload.ts). The six-page statistics deck goes through the REAL upload DAG on a manual
 * clock: c2 settles the lecture itself (`team-code-roles.ts › runC2`), no linker task or call, no „Verknüpfen“ step
 * (`concept-team-view.ts`); the gap build's NEW_UNIT named like a concept of an earlier upload of the module gets the
 * Reader's code SAME_AS (`concept-new-units.ts › placeNewUnits`); the night revives no failed linker and settles a
 * lecture left in `facts` once no linker of its run is open (`team-night-upkeep.ts › knowledgeRetries`). Statistics only
 * (root rule 12).
 */
// SECTIONS (grep "    // §"): §1 one upload, no linker · §2 the night
import { BUILD_GAP, BUILD_NOTHING, BUILD_UNITS, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, finish, openWorld, readerReply } from "./team-upload-harness";

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const w = await openWorld("team-upload-linker-off-test");
  const { prisma, model, mkUser, upload } = w;
  try {
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { lectureBuildView, teamRunView } = await import("../src/lib/concepts/concept-team-view");
    const { knowledgeRetries } = await import("../src/lib/team/team-night-upkeep");
    const { linkKey } = await import("../src/lib/concepts/concept-team-dag");
    check("the app ships with the upload Linker off", CONCEPT_POLICY.linker.on === false);

    // §1 one upload, no linker
    console.log("§1 one upload through the real DAG with the Linker off");
    const u = await mkUser();
    // An earlier upload of the module (ladder lane): the Linker's candidate if it were on, and the gap unit's repeat.
    const old = await prisma.conceptLecture.create({ data: { userId: u, uploadId: "old-upload", semester: 1, subjectMain: "Statistik I", title: "VL 1 Lagemaße", status: "ready" } });
    const oldConcept = (handle: string, name: string) => prisma.concept.create({
      data: { userId: u, lectureId: old.id, semester: 1, subjectMain: "Statistik I", handle, name, rank: "A", kind: "Definition", tracked: true, card: "{}" },
    });
    await oldConcept("K1", "Streuung");
    await oldConcept("K3", "Interquartilsabstand (Q)");   // the same name key, older — but no name the night merges
    const iqrOld = await oldConcept("K2", "Interquartilsabstand");
    await prisma.concept.updateMany({ where: { userId: u, handle: "K3" }, data: { createdAt: new Date(T0 - 86_400_000) } });
    const clock = new ManualClock(T0);
    const m = model(clock, {
      "reader:#1": readerReply(4, [U_VAR, U_SD]),
      "reader:#2": readerReply(6, [U_RANGE]),
      "builder:#1": BUILD_UNITS,
      "builder:#2": BUILD_GAP,
      "builder:#3": BUILD_NOTHING,
    }, { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 60_000 });
    const { jobId: runId } = await upload(u, clock, m.gen);
    const tasks = await prisma.conceptTask.findMany({ where: { runId } });
    const run = await prisma.conceptRun.findUnique({ where: { id: runId } });
    const c2 = tasks.find((t) => t.key === "c2");
    check("no linker call and no link task; c2 done, the run done with every task done",
      !m.calls.includes("linker") && !tasks.some((t) => t.role === "linker" || t.key.startsWith("link:")) && c2?.status === "done"
      && run?.status === "done" && tasks.every((t) => t.status === "done"), { calls: m.calls, open: tasks.filter((t) => t.status !== "done").map((t) => `${t.key}:${t.status}`) });
    const lectures = await prisma.conceptLecture.findMany({ where: { userId: u, uploadId: runId } });
    check("c2 settled the lecture itself: `ready`", lectures.length === 1 && lectures[0].buildState === "ready", lectures.map((l) => l.buildState));
    check("no edge from a linker", (await prisma.conceptEdge.count({ where: { userId: u, origin: "linker" } })) === 0);
    const iqrNew = await prisma.concept.findFirst({ where: { userId: u, lectureId: lectures[0]?.id, name: "Interquartilsabstand" } });
    const same = iqrNew ? await prisma.conceptEdge.findFirst({ where: { userId: u, fromId: iqrNew.id, toId: iqrOld.id, type: "SAME_AS" } }) : null;
    check("the gap build's NEW_UNIT named like the earlier upload's concept: the Reader's code SAME_AS to the one of the very same name (proposed, basis name), not the older „(Q)“",
      !!iqrNew && iqrNew.id !== iqrOld.id && same?.status === "proposed" && same.origin === "code" && same.basis === "name", { iqrNew: iqrNew?.id, same });
    check("…and no SAME_AS for a unit no concept of the module names", (await prisma.conceptEdge.count({ where: { userId: u, type: "SAME_AS" } })) === 1);
    const build = lectures[0] ? await lectureBuildView(lectures[0].id, { userId: u }) : null;
    check("the build shows five steps, no „Verknüpfen“", eq(build?.stages.map((s) => s.key), ["read", "build", "verify", "quick", "deep"]), build?.stages);
    const linker = CONCEPT_POLICY.linker as { on: boolean };
    linker.on = true;
    const buildOn = await lectureBuildView(lectures[0]?.id ?? "-", { userId: u }).finally(() => { linker.on = false; });
    check("…with the Linker on, six: „Verknüpfen“ before the deep questions", eq(buildOn?.stages.map((s) => s.key), ["read", "build", "verify", "quick", "link", "deep"]), buildOn?.stages);
    if (iqrNew && same) {
      // a replay of the reduce (it failed after the create, before the edge): the unit is found by name, its repeat proposed again
      await prisma.conceptEdge.delete({ where: { id: same.id } });
      const { placeNewUnits } = await import("../src/lib/concepts/concept-new-units");
      const again = await placeNewUnits(u, runId, [{ key: "NU1", name: "Interquartilsabstand", kind: "Definition", tier: "T2", rank: "B", lectureId: iqrNew.lectureId ?? "", sourceId: "", pageFrom: 5, pageTo: 5 }]);
      check("a replay of the gap build's reduce maps the NEW_UNIT onto its unit and proposes the repeat again",
        again.created === 0 && again.ids.get("NU1") === iqrNew.id && (await prisma.conceptEdge.count({ where: { userId: u, fromId: iqrNew.id, toId: iqrOld.id, type: "SAME_AS", status: "proposed" } })) === 1, again);
    }
    const view = await teamRunView(runId, { language: "german" });
    check("the run view has no linking phase", !!view && !view.phases.some((p) => p.key === "link"), view?.phases.map((p) => p.key));

    // §2 the night
    console.log("§2 the night revives no linker and settles a lecture left in `facts`");
    const lectureId = lectures[0]?.id ?? "";
    const failed = await prisma.conceptTask.create({ data: {
      runId, userId: u, key: linkKey(lectureId), role: "linker", groupKey: "link", priorityClass: 1, status: "failed", attempts: 3, error: "cut_off",
      input: JSON.stringify({ lectureId, nodeIds: [], candidateIds: [], mode: "lecture" }), finishedAt: new Date(T0) } });
    const queued = await prisma.conceptTask.create({ data: {
      runId, userId: u, key: `${linkKey(lectureId)}:2`, role: "linker", groupKey: "link", priorityClass: 1, status: "queued",
      input: JSON.stringify({ lectureId, nodeIds: [], candidateIds: [], mode: "lecture" }) } });
    await prisma.conceptLecture.update({ where: { id: lectureId }, data: { buildState: "facts" } });
    const now = new Date(T0 + 86_400_000);
    const held = await knowledgeRetries(u, "2026-10-15", now);
    const stillFacts = (await prisma.conceptLecture.findUniqueOrThrow({ where: { id: lectureId } })).buildState;
    check("a failed linker is never revived; a lecture whose run still has a linker open stays `facts`",
      held.linkers === 0 && (await prisma.conceptTask.findUniqueOrThrow({ where: { id: failed.id } })).status === "failed" && stillFacts === "facts"
      && (await prisma.conceptRun.findUniqueOrThrow({ where: { id: runId } })).status === "done", { held, stillFacts });
    await prisma.conceptTask.update({ where: { id: queued.id }, data: { status: "cancelled" } });
    const settled = await knowledgeRetries(u, "2026-10-15", now);
    check("…with none open (a stop cancelled it), the night settles it `ready`",
      settled.lectures === 1 && (await prisma.conceptLecture.findUniqueOrThrow({ where: { id: lectureId } })).buildState === "ready", settled);
    const unit = await prisma.concept.findFirstOrThrow({ where: { userId: u, lectureId } });
    await prisma.concept.update({ where: { id: unit.id }, data: { buildState: "unbuilt" } });
    await prisma.conceptLecture.update({ where: { id: lectureId }, data: { buildState: "facts" } });
    check("…`degraded` while a unit stayed unbuilt, as the linker's settle would",
      (await knowledgeRetries(u, "2026-10-15", now)).lectures === 1 && (await prisma.conceptLecture.findUniqueOrThrow({ where: { id: lectureId } })).buildState === "degraded");
  } finally {
    w.close();
  }
  finish("the Linker off");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
