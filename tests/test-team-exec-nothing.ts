// @suite teamdrain
// Konzept-Lernen team engine — a composer with nothing left to write fails ONCE and quietly (2026-11-28), on a real database.
/*
 * DB-backed on the attachment harness (`prisma db push` into a temp dir, no dotenv, no Turso; the model is
 * `team-fake.ts › scriptedGenerate` with an EMPTY script: any call it received would be recorded); a manual clock;
 * statistics fixtures (root rule 12). Before: such a task was retried three times, then re-run once on „pro“, each
 * attempt booking a call of the run's cap — the owner's nights ended degraded on 16 of them for weeks.
 * §1 the class and its reason (`concept-team-policy.ts › classifyFailure`, `› failureAction`).
 * §2 one drain slice over the task shape the nights planned — a quick call holding nothing but a Kern whose core form
 *    died: failed at its first attempt with „Nichts mehr zu schreiben“, no `:pro` task, no call booked, no model call.
 * §3 the control: a task with something to write still calls the model.
 */
import { MOD, check, drive, failures, openDb, world } from "./concept-attach-db-harness";
import { ManualClock } from "./team-upload-harness";

async function main() {
  const db = await openDb("team-exec-nothing");
  try {
    const { prisma } = db;
    const { NothingToWriteError } = await import("../src/lib/concepts/concept-team-types");
    const { TEAM_TASK_ERRORS, classifyFailure, failureAction, taskErrorText } = await import("../src/lib/concepts/concept-team-policy");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    const { scriptedGenerate } = await import("../src/lib/team/team-fake");

    console.log("§1 the class and its reason");
    const err = new NothingToWriteError("author_quick qa:x-x: keine Karte mehr zu schreiben");
    const task = { attempts: 1, maxAttempts: 3, parkCount: 0, role: "author_quick" };
    const act = failureAction("permanent", task, 0, undefined, err), other = failureAction("permanent", task, 0, undefined, new Error("prompt too large"));
    check("nothing to write is permanent: it fails at its first attempt with its own reason, in both languages", err.name === "NothingToWriteError" && classifyFailure(err) === "permanent"
      && act.kind === "fail" && act.error === TEAM_TASK_ERRORS.nothingLeft && act.error === "Nichts mehr zu schreiben" && taskErrorText(TEAM_TASK_ERRORS.nothingLeft, "english") === "Nothing left to write", act);
    check("any other permanent failure keeps its reason", other.kind === "fail" && other.error === TEAM_TASK_ERRORS.permanent, other);

    console.log("§2 one slice over the task the nights planned");
    const w = await world(prisma, "nothing");
    const lecture = await w.lecture(w.T - 10);
    const kern = await w.concept(lecture.id, "Median", { kern: true, buildState: "built" });
    // its only core fact carries „core“: no CORE block is composed any more
    await w.fact(kern, "T1", { unsuitableForms: JSON.stringify(["core"]), relation: "ist", value: "der Wert in der Mitte der geordneten Daten", keySlot: "subject", verifiedBy: "flash", moduleCode: MOD.moduleCode });
    const now = w.at(w.T, 2);
    const key = `qa:${kern.id}-${kern.id}`;
    const dead = await runs.createRun({ userId: w.userId, kind: "night", periodKey: "night:nothing" },
      [{ key, role: "author_quick", priorityClass: 3, input: { lectureId: lecture.id, factIds: [], setIds: [], studyIds: [], coreIds: [kern.id] } }], now);
    const clock = new ManualClock(now.getTime());
    const drainOpts = {
      registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
      modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
    };
    const none = scriptedGenerate({});
    await drive(runDrainSlice(w.userId, clock, none, drainOpts), clock);
    const tasks = await prisma.conceptTask.findMany({ where: { runId: dead.run.id }, orderBy: { createdAt: "asc" } });
    const run = await prisma.conceptRun.findUniqueOrThrow({ where: { id: dead.run.id } });
    check("the task failed at its FIRST attempt with „Nichts mehr zu schreiben“, the composer's line in its warnings", tasks.length === 1 && tasks[0].status === "failed" && tasks[0].attempts === 1
      && tasks[0].error === TEAM_TASK_ERRORS.nothingLeft && tasks[0].warnings.includes("keine Karte mehr zu schreiben"), tasks.map((t) => [t.key, t.status, t.attempts, t.error, t.warnings]));
    check("no `:pro` re-run was planned: asking again would find the same nothing", !tasks.some((t) => t.key.endsWith(":pro")) && tasks.length === 1, tasks.map((t) => t.key));
    check("no call was booked on the run's cap and the model was never called; the run ends degraded, not hung", run.callCount === 0 && tasks[0].calls === 0 && none.calls.length === 0 && run.status === "degraded", [run.callCount, none.calls.length, run.status]);

    console.log("§3 the control: something to write still calls the model");
    const live = await w.concept(lecture.id, "Spannweite", { kern: true, buildState: "built" });
    await w.fact(live, "T1", { subject: "Spannweite", text: "Die Spannweite ist die Differenz aus Maximum und Minimum.", anchor: "Die Spannweite ist die Differenz aus Maximum und Minimum", relation: "ist",
      value: "die Differenz aus Maximum und Minimum", keySlot: "subject", verifiedBy: "flash", moduleCode: MOD.moduleCode });
    const ok = await runs.createRun({ userId: w.userId, kind: "night", periodKey: "night:control" },
      [{ key: `qa:${live.id}-${live.id}`, role: "author_quick", priorityClass: 3, input: { lectureId: lecture.id, factIds: [], setIds: [], studyIds: [], coreIds: [live.id] } }], now);
    const asked = scriptedGenerate({});
    await drive(runDrainSlice(w.userId, clock, asked, drainOpts), clock);
    const okRun = await prisma.conceptRun.findUniqueOrThrow({ where: { id: ok.run.id } });
    check("a Kern whose core can be written reaches the model (here an unscripted call: it fails like a call, with its retries)", asked.calls.length >= 1 && asked.calls.every((c) => c.role === "author_quick")
      && okRun.callCount >= 1, [asked.calls.length, okRun.callCount]);
  } finally {
    await db.close();
  }
  console.log(failures() ? `\n${failures()} FAIL` : "\nteamdrain (nothing to write): all passed");
  process.exit(failures() ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
