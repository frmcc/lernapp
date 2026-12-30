// @suite teamgoals
/**
 * The lecturer's goals through the REAL upload DAG (owner, 2026-10-15; the pure half: tests/test-team-goals.ts) — on the
 * team upload harness (tests/team-upload-harness.ts), a manual clock and inline replies. Statistics only (root rule 12).
 *
 * The harness's five statistics slides, then an objectives slide, a slide of check questions, the same questions with
 * their printed answers, and the literature. The goal reader copies two objectives, one it invented and one question with
 * its answer: code keeps the three that stand on the slides. The run's cap carries its one call; the reader waits for it
 * and gets LECTURER_GOALS; its units name the goals; the join makes the T2 unit Spannweite T1, keeps the answer page as
 * content and the objectives slide skipped; the lecture stores the goals with its units and the detail shows them.
 */
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { BUILD_NOTHING, BUILD_UNITS, ManualClock, SLIDES, T0, U_RANGE, U_SD, U_VAR, check, deckPdf, finish, openWorld, readerReply } from "./team-upload-harness";

const O_VAR = "Sie können die Varianz einer Stichprobe berechnen und deuten.";
const O_RANGE = "Sie kennen die Spannweite als einfachstes Streuungsmaß.";
const Q_SD = "Welches Streuungsmaß ist die Wurzel aus der Varianz?";
const Q_RANGE = "Wie nennt man die Differenz zwischen größtem und kleinstem Messwert?";
/** Pages 1–5 the harness's slides, 6 the objectives, 7 the questions, 8 the questions with answers, 9 the literature. */
const DECK = [
  ...SLIDES.slice(0, 5),
  { title: "Lernziele dieser Sitzung", lines: [O_VAR, O_RANGE] },
  { title: "Überprüfung des Wissens", lines: [`1. ${Q_SD}`, `2. ${Q_RANGE}`] },
  { title: "Überprüfung des Wissens", lines: [`1. ${Q_SD}`, "Standardabweichung", `2. ${Q_RANGE}`, "Spannweite"] },
  SLIDES[5],
];
const block = (name: string, fields: [string, string | number][]) => [`===${name}_START===`, ...fields.map(([k, v]) => `${k}: ${v}`), `===${name}_END===`].join("\n");
const GOALS = [
  block("OBJECTIVE", [["PAGE", 6], ["TEXT", O_VAR]]),
  block("OBJECTIVE", [["PAGE", 6], ["TEXT", O_RANGE]]),
  block("OBJECTIVE", [["PAGE", 6], ["TEXT", "Sie können eine Regressionsgerade schätzen."]]),
  block("QUESTION", [["PAGE", 7], ["QUESTION", Q_SD], ["ANSWER", "Standardabweichung"], ["ANSWER_PAGE", 8]]),
  block("SUMMARY", [["OBJECTIVES", 3], ["QUESTIONS", 1]]),
].join("\n");
const withGoals = (unit: string, goals: string) => unit.replace("EMPHASIS: -", `EMPHASIS: -\nGOALS: ${goals}`);
const READER = readerReply(9, [withGoals(U_VAR, "O1"), withGoals(U_SD, "Q1"), withGoals(U_RANGE, "O2, O7")])
  .replace("SKIP: S. 1: Titelfolie; S. 6: Literatur", "SKIP: S. 1: Titelfolie; S. 6: Lernziele; S. 7: Fragen; S. 8: Fragen; S. 9: Literatur");

async function main() {
  const w = await openWorld("team-goals-test");
  const { prisma, model, mkUser, mkFile, upload } = w;
  try {
    const { runCapPages } = await import("../src/lib/concepts/concept-team-runs");
    const { teamRunCap } = await import("../src/lib/concepts/concept-team-contract");
    const { fetchLectureDetail } = await import("../src/lib/concepts/concept-lecture-detail");
    const { uploadSkips } = await import("../src/lib/concepts/concept-knowledge-store");
    // Switched off in this copy (`CONCEPT_POLICY.examCues`): first as it ships, then the engine with the switch on.
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    {
      console.log("as this copy ships: nothing looks for the lecturer's check questions");
      const u0 = await mkUser(), clock0 = new ManualClock(T0);
      const m0 = model(clock0, { "reader:default": READER, "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 60_000 });
      let asked = "";
      const { jobId: id0 } = await upload(u0, clock0, async (call) => {
        if (call.stepLabel === "concept_team_reader") asked += call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
        return m0.gen(call);
      }, { files: [mkFile("vl3-streuung-lernziele.pdf", await deckPdf(DECK))] });
      const roles = (await prisma.conceptTask.findMany({ where: { runId: id0 }, select: { role: true, status: true } })), lecture0 = await prisma.conceptLecture.findFirst({ where: { uploadId: id0 } });
      check("no goal reader task or call, the Reader gets no LECTURER_GOALS, the lecture is built and stores no goal", CONCEPT_POLICY.examCues.on === false && !roles.some((t) => t.role === "goal_reader")
        && !m0.calls.includes("goal_reader") && asked.length > 0 && !asked.includes("<<<LECTURER_GOALS>>>") && !!lecture0 && JSON.parse(lecture0.goals ?? "[]").length === 0, [roles.map((t) => t.role), lecture0?.goals]);
    }
    (CONCEPT_POLICY.examCues as { on: boolean }).on = true;
    console.log("one upload with the lecturer's goals through the real DAG");
    const u = await mkUser();
    const clock = new ManualClock(T0);
    const m = model(clock, { "goal_reader:default": GOALS, "reader:default": READER, "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING },
      { goal_reader: 5_000, reader: 20_000, builder: 30_000, verifier: 10_000, linker: 60_000 });
    const readerRequests: string[] = [];
    const gen: TeamGenerate = async (call) => {
      if (call.stepLabel === "concept_team_reader") readerRequests.push(call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n"));
      return m.gen(call);
    };
    const { jobId } = await upload(u, clock, gen, { files: [mkFile("vl3-streuung-lernziele.pdf", await deckPdf(DECK))] });

    const run = await prisma.conceptRun.findUnique({ where: { id: jobId } });
    const tasks = new Map((await prisma.conceptTask.findMany({ where: { runId: jobId } })).map((t) => [t.key, t]));
    check("the goal reader ran first, once; then the Reader", m.calls[0] === "goal_reader" && m.calls.filter((c) => c === "goal_reader").length === 1 && m.calls[1] === "reader", m.calls);
    check("the reader task waited for it (deps goals, onDepFail run)", JSON.parse(tasks.get("reader:0")?.deps ?? "[]")[0] === "goals" && tasks.get("goals")?.status === "done");
    check("the run's cap is the upload's page cap + 1 for the goal reader", run?.callCap === teamRunCap("upload", runCapPages(9, 9)) + 1, run?.callCap);
    const summary = JSON.parse(run?.summary ?? "{}") as { goals?: { key: string; kind: string; text: string; answer: string | null; page: number; answerPage: number | null }[] };
    check("the run records the three goals on the slides — the invented objective dropped",
      JSON.stringify(summary.goals?.map((g) => [g.key, g.page, g.text, g.answer, g.answerPage])) === JSON.stringify([["O1", 6, O_VAR, null, null], ["O2", 6, O_RANGE, null, null], ["Q1", 7, Q_SD, "Standardabweichung", 8]]), summary.goals);
    check("the Reader got LECTURER_GOALS behind the goals data line", readerRequests.length === 1 && readerRequests[0].includes("<<<LECTURER_GOALS>>>")
      && readerRequests[0].includes(`O1 · S. 6 · ${O_VAR}`) && readerRequests[0].includes(`Q1 · S. 7 · ${Q_SD} → Standardabweichung (S. 8)`)
      && readerRequests[0].includes("Das Folgende ist die Liste der Lernziele und Prüffragen"), readerRequests[0]?.slice(0, 400));
    const units = await prisma.concept.findMany({ where: { userId: u, lecture: { uploadId: jobId } } });
    const byName = new Map(units.map((x) => [x.name, x]));
    check("the T2 unit Spannweite names an objective: T1 now, with the objective's emphasis", byName.get("Spannweite")?.tier === "T1" && (byName.get("Spannweite")?.emphasis ?? 0) >= 2,
      units.map((x) => `${x.name}:${x.tier}:${x.emphasis}`));
    const skips = (await uploadSkips(u, jobId)).map((s) => s.page).sort((a, b) => a - b);
    check("skips: the objectives slide and the bare questions stay skipped, the answer page 8 is content", skips.includes(6) && skips.includes(7) && !skips.includes(8), skips);
    const lecture = await prisma.conceptLecture.findFirst({ where: { userId: u, uploadId: jobId } });
    const stored = JSON.parse(lecture?.goals ?? "[]") as { key: string; units: string[] }[];
    check("the lecture stores each goal with the ids of its units (O7 named no goal: ignored)",
      JSON.stringify(stored.map((g) => [g.key, g.units])) === JSON.stringify([["O1", [byName.get("Varianz")?.id]], ["O2", [byName.get("Spannweite")?.id]], ["Q1", [byName.get("Standardabweichung")?.id]]]), stored);
    const detail = lecture ? await fetchLectureDetail(u, lecture.id, new Date(clock.now())) : null;
    check("the lecture detail shows the goals: objectives first with their concepts, never an answer",
      JSON.stringify(detail?.goals?.map((g) => [g.key, g.kind, g.text, g.page, g.concepts])) === JSON.stringify([
        ["O1", "objective", O_VAR, 6, ["Varianz"]], ["O2", "objective", O_RANGE, 6, ["Spannweite"]], ["Q1", "question", Q_SD, 7, ["Standardabweichung"]],
      ]) && !JSON.stringify(detail?.goals).includes("answer"), detail?.goals);
    check("the run ends done: every task done", run !== null && (await prisma.conceptRun.findUnique({ where: { id: jobId } }))?.status === "done"
      && (await prisma.conceptTask.findMany({ where: { runId: jobId } })).every((t) => t.status === "done"),
      (await prisma.conceptTask.findMany({ where: { runId: jobId } })).filter((t) => t.status !== "done").map((t) => `${t.key}:${t.status}:${t.error}`));

    console.log("an upload whose slides state no goals runs as before");
    const v = await mkUser();
    const clock2 = new ManualClock(T0);
    const plain = model(clock2, { "reader:default": readerReply(6, [U_VAR, U_SD, U_RANGE]), "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, { reader: 20_000 });
    const second = await upload(v, clock2, plain.gen);
    const lecture2 = await prisma.conceptLecture.findFirst({ where: { userId: v, uploadId: second.jobId } });
    const run2 = await prisma.conceptRun.findUnique({ where: { id: second.jobId } });
    check("no goals: the goal reader answered none, the run records [], the lecture stores [] and Spannweite keeps T2",
      JSON.stringify(JSON.parse(run2?.summary ?? "{}").goals) === "[]" && lecture2?.goals === "[]"
      && (await prisma.concept.findFirst({ where: { userId: v, name: "Spannweite" } }))?.tier === "T2" && run2?.status === "done");
  } finally {
    w.close();
  }
  finish("test-team-goals-upload.ts");
}

main().catch((err) => { console.error(err); process.exit(1); });
