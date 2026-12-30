// @suite conceptproject
/**
 * A Referat project's source through the REAL team upload (docs/concepts-project.md) — the harness of suite teamupload
 * (tests/team-upload-harness.ts: a throwaway SQLite, a manual clock, the six-page statistics deck, inline replies; no
 * model call). Pins what `src/lib/quiz/concept-team-upload.ts › runTeamUpload` does with `project`: the source lands in
 * the project's own module — its key's semester, not today's —, the run carries the project and the project's caps, and
 * what the team built is planned in the project's scope and never in his day. Statistics only (root rule 12).
 */
import { BUILD_GAP, BUILD_NOTHING, BUILD_UNITS, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, finish, openWorld, readerReply } from "./team-upload-harness";

async function main() {
  const w = await openWorld("concept-project-upload-test");
  const { prisma, model, mkUser, upload } = w;
  try {
    const Store = await import("../src/lib/concepts/concept-project-store");
    const Q = await import("../src/lib/concepts/concept-plan-queries");
    const Intake = await import("../src/lib/quiz/concept-team-intake");
    const { uploadCapsOf } = await import("../src/lib/quiz/team-knowledge-io");
    const TITLE = "Streuungsmaße erklären", SUBJECT = `Referat · ${TITLE}`, KEY = `1|${SUBJECT}`;

    console.log("a project's source through the real upload DAG");
    const u = await mkUser(); // currentSemester 1
    const made = await Store.createProject(u, { title: TITLE, minutes: 20 });
    if (!made.ok) throw new Error("the project was not created");
    // his semester moves on before the source is added: the source still belongs to the project's key
    await prisma.appConfig.update({ where: { userId: u }, data: { currentSemester: 2 } });
    const clock = new ManualClock(T0);
    const m = model(clock, {
      "reader:#1": readerReply(4, [U_VAR, U_SD]),
      "reader:#2": readerReply(6, [U_RANGE]),
      "builder:#1": BUILD_UNITS,
      "builder:#2": BUILD_GAP,
      "builder:#3": BUILD_NOTHING,
    }, { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 60_000 });
    const { jobId: runId, result } = await upload(u, clock, m.gen, { subjectMain: SUBJECT, project: { id: made.id, semester: 1, minutes: 20 } });

    const run = await prisma.conceptRun.findUniqueOrThrow({ where: { id: runId } });
    const input = JSON.parse(run.input) as Record<string, unknown>;
    check("the run ended and names its project and the project's semester", run.status === "done" && input.project === made.id && input.semester === 1 && run.subjectMain === SUBJECT, { status: run.status, project: input.project, semester: input.semester });
    const caps = uploadCapsOf({ input }), own = await Intake.projectCapsFor(u, 20, caps?.contentPages ?? null);
    check("its caps are the project's own (3 Kern, 19 T1, depth 4 open to 2, T2 spaced), not an upload's", caps?.kernCap === 3 && caps.t1Cap === 19 && caps.fullSlots === 2 && caps.t2Spaced === true
      && caps.kernCap === own.kernCap && caps.t1Cap === own.t1Cap && caps.t2Cap === own.t2Cap, caps);
    const sources = await prisma.conceptSource.findMany({ where: { userId: u, uploadId: runId } });
    const lectures = await prisma.conceptLecture.findMany({ where: { userId: u, uploadId: runId } });
    check("the source and its lecture stand under the project's key, not under today's semester", sources.length === 1 && sources.every((s) => s.semester === 1 && s.subjectMain === SUBJECT)
      && lectures.length === (result?.lectureIds.length ?? -1) && lectures.length >= 1 && lectures.every((l) => l.semester === 1 && l.subjectMain === SUBJECT && l.lane === "team"), lectures.map((l) => [l.semester, l.subjectMain]));
    const [concepts, memory, items] = await Promise.all([
      prisma.concept.findMany({ where: { userId: u }, select: { semester: true, subjectMain: true } }),
      prisma.conceptMemory.findMany({ where: { userId: u }, select: { semester: true, subjectMain: true } }),
      prisma.conceptItem.findMany({ where: { userId: u }, select: { semester: true, subjectMain: true } }),
    ]);
    const inKey = (rows: { semester: number; subjectMain: string }[]) => rows.length > 0 && rows.every((r) => `${r.semester}|${r.subjectMain}` === KEY);
    check("every concept, memory row and item the team built carries the project's key", inKey(concepts) && inKey(memory) && inKey(items), { concepts: concepts.length, memory: memory.length, items: items.length });

    // the day after: what was built is due in the project's own plan, and his day holds none of it
    const next = new Date(clock.now() + 26 * 3_600_000);
    const day = await Q.buildPlanInput(u, next), ownDay = await Q.buildPlanInput(u, next, { project: KEY });
    check("the project's plan holds what the team built; his day holds nothing of it", ownDay.input.candidates.length > 0 && ownDay.input.budget === 20 && day.input.candidates.length === 0,
      { own: ownDay.input.candidates.length, day: day.input.candidates.length });
    const view = (await Store.fetchProjects(u, next)).projects[0];
    check("the section lists the source with its Kern and what there is to learn", view?.sources.length === lectures.length && view.sources[0].kern.length >= 1 && view.sources[0].units > 0 && view.sources[0].buildState === "ready",
      view?.sources.map((s) => [s.title, s.buildState, s.kern.length, s.units]));
  } finally {
    w.close();
  }
  finish("tests/test-concept-project-upload.ts", "conceptproject");
}

main().catch((err) => { console.error(err); process.exit(1); });
