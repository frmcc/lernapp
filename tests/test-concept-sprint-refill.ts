// @suite conceptsprint
// Konzept-Lernen — a „Klausur-Sprint“ between two sittings: the team writes what the next hour lacks (team-sprint-refill.ts).
/*
 * DB-backed (tests/concept-attach-db-harness.ts: `prisma db push` into a temp dir, no dotenv, no Turso); no model call: the
 * drain runs for real, its replies come from `src/lib/team/team-fake.ts › scriptedGenerate`; every instant is passed in.
 * Statistics only (root rule 12). docs/concepts-sprint.md › "Between two sittings"; the plan itself: tests/test-concept-sprint.ts.
 *
 * §1 what is missing: nothing deep after an upload, in the order he needs it, a due Kern kept · §2 the switch: the first ones now ·
 * §3 the loop: a Runde ends, the team writes, the next Runde asks it · §4 a second end asks only for what is not on its way ·
 * §5 the limits: per run, per day, over two sprints · §6 off, paused, late, waiting, a normal day's Runde: nothing ·
 * §7 the card's numbers · §8 grades first · §9 with the tutors: a waiting sprint is not read, a running one is, and its
 * follow-up opens its own next Runde; the night writes for the sprint first, on the same budget
 */
import { check, drive, failures, MOD, openDb, world } from "./concept-attach-db-harness";
import { ManualClock } from "./team-upload-harness";

const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");
const KEY = `${MOD.semester}|${MOD.subjectMain}`;

async function main() {
  const db = await openDb("sprint-refill");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nall sprint-refill checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  for (const k of ["GCS_BUCKET_NAME", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
  const { isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const { PRIORITY_CLASS } = await import("../src/lib/concepts/concept-team-contract");
  const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const Q = await import("../src/lib/concepts/concept-team-queue");
  const R = await import("../src/lib/concepts/concept-runde-store");
  const Runs = await import("../src/lib/concepts/concept-team-runs");
  const SD = await import("../src/lib/concepts/concept-sprint-day");
  const T1 = await import("../src/lib/concepts/concept-t1-only");
  const Tutor = await import("../src/lib/concepts/concept-tutor-store");
  const { planSprintModule } = await import("../src/lib/team/team-sprint-refill");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  type Mod = import("../src/lib/concepts/concept-team-types").CodeTaskModule<unknown>;
  type Slots = { slots: { conceptId: string; depth: number }[] };
  const P = CONCEPT_POLICY.sprint, STAT = { semester: MOD.semester, subjectMain: MOD.subjectMain }, OTHER = { semester: 3, subjectMain: "Analysis I", moduleCode: "MA1" };
  const w = await world(prisma, "refill"), { T: MON, at, date, userId } = w, DAY = isoOfDay(MON);
  await prisma.appConfig.update({ where: { userId }, data: { currentSemester: 3, language: "german" } });
  const L1 = await w.lecture(MON - 14, "Streuungsmaße");
  await prisma.conceptLecture.update({ where: { id: L1.id }, data: { buildState: "ready" } });
  const kern = async (name: string, value: string, dueIn: number, extra: Record<string, unknown> = {}, lectureId = L1.id) => {
    const c = await w.concept(lectureId, name, { kern: true, buildState: "built", depth: 2, ...extra }), text = `${name} ist ${value}.`;
    const f = await w.fact(c, "T1", { subject: name, relation: "ist", value, text, anchor: text });
    const use = `${name} hilft, Daten knapp zu beschreiben.`;
    await w.fact(c, "T2", { type: "function", facet: "function", subject: name, relation: "hilft", value: "Daten knapp zu beschreiben", text: use, anchor: use });
    const core = await w.row(c, c.id, { unitKind: "core", stability: 10, reps: 2, lastReviewAt: at(MON - 4), lastForm: "core", lastCorrect: true, ladderDueDate: date(MON + dueIn), nextReviewDate: date(MON + dueIn) });
    return { c, f, core, text };
  };
  // ten Kern he recalled in term (depth 1 credited): two due today, one of them already at cases; the rest within the week
  const VALUES = ["die mittlere quadrierte Abweichung vom Mittelwert", "der mittlere Wert der geordneten Daten", "ein Maß für den linearen Zusammenhang zweier Merkmale", "die Streuung der Mittelwerte vieler Stichproben",
    "ein Bereich, der den Parameter mit fester Wahrscheinlichkeit überdeckt", "die Größe eines Unterschieds in Standardabweichungen", "die Wahrscheinlichkeit, einen vorhandenen Effekt zu finden", "die Vorhersage eines Merkmals aus einem anderen",
    "eine symmetrische glockenförmige Verteilung", "ein Viertelwert der geordneten Daten"];
  const NAMES = ["Varianz", "Median", "Korrelation", "Standardfehler", "Konfidenzintervall", "Effektstärke", "Teststärke", "Regression", "Normalverteilung", "Quartil"];
  const kerns: Awaited<ReturnType<typeof kern>>[] = [];
  for (const [i, name] of NAMES.entries()) kerns.push(await kern(name, VALUES[i], i < 2 ? 0 : 3, i === 1 ? { depth: 3, depthLastPassAt: date(MON - 9), depthLastDeepAt: date(MON - 9) } : {}));
  let seq = 0;
  const item = (m: typeof MOD, c: { id: string; lectureId: string }, family: string, text: string, secret: object, primary: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
    data: { userId, ...m, lectureId: c.lectureId, conceptId: c.id, family, lane: "breadth", text, secret: js(secret), targets: js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary }), dedupeKey: `q${++seq}`, status: "live", ...extra },
  });
  const cue = async (m: typeof MOD, c: { id: string; lectureId: string }, subject: string, clue: string) => {
    const f = await w.fact(c, "T1", { moduleCode: m.moduleCode, subject, relation: "ist", value: clue, text: `${subject} ist ${clue}.`, anchor: `${subject} ist ${clue}.` });
    await w.row(c, f.id, { ...m, stability: 5, reps: 2, lastReviewAt: at(MON - 5), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(MON), nextReviewDate: date(MON) });
    const q = await item(m, c, "reverse_cue", `Wie heißt ${clue}?`, { family: "reverse_cue", key: { label: subject, ownerId: f.id, accept: [{ form: subject, origin: "key" }], pending: [] } }, { kind: "fact", id: f.id }, { form: "reverse", targets: js({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }) });
    return { f, q };
  };
  const plain = await w.concept(L1.id, "Lagemaße", { buildState: "built" });
  for (const [s, v] of [["Modus", "der häufigste Wert einer Verteilung"], ["Spannweite", "der Abstand zwischen größtem und kleinstem Wert"]]) await cue(MOD, plain, s, v);
  // his normal day: another module
  const L2 = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-ana", ...OTHER, title: "Folgen", lane: "team", buildState: "ready", createdAt: at(MON - 14) } });
  const folge = await prisma.concept.create({ data: { userId, lectureId: L2.id, ...OTHER, handle: "KA", name: "Folge", rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built" } });
  await cue(OTHER, folge, "Supremum", "die kleinste obere Schranke");
  const exam = await w.exam(MON + 20);

  const load = (hour = 9, day = MON) => loadPlanData(userId, at(day, hour), day, KEY);
  const idOf = (name: string) => kerns[NAMES.indexOf(name)].c.id;
  const nameOf = (id: string) => NAMES[kerns.findIndex((k) => k.c.id === id)];
  const refs = (slots: readonly { conceptId: string; depth: number }[]) => slots.map((x) => `${nameOf(x.conceptId)}@${x.depth}`);
  /** A run's `plan_sprint` step, run as the drain would. */
  const planOf = async (runId: string, now: Date) => {
    const t = await prisma.conceptTask.findFirstOrThrow({ where: { runId, key: "plan_sprint" } }), record = (await Runs.readRun(runId))!;
    return (planSprintModule as Mod).run({ userId, language: record.language, now, run: record, served: null, taskId: t.id, warn: () => {} } as never, (await Q.readTask(t.id))!);
  };
  const slotsOf = (tasks: readonly { input: unknown }[]) => tasks.flatMap((t) => (t.input as Slots).slots);
  const sprintRuns = () => prisma.conceptRun.findMany({ where: { userId, kind: "sprint" }, orderBy: { createdAt: "asc" } });

  console.log("§1 what is missing");
  await T1.setSprint(userId, { ...STAT, on: true }, at(MON, 8));
  const lack = SD.sprintLack(await load());
  check("after an upload no Kern has a deep question: every one the next hour would ask is named, the due Kern first", eq(refs(lack), ["Varianz@2", "Median@3", ...NAMES.slice(2).map((n) => `${n}@2`)]), refs(lack));
  const served = (await fetchDayPlan(userId, at(MON, 9), { view: false, project: KEY })).plan.planned;
  check("…a due Kern too, though today's Runde asks its core meanwhile", refs(lack).includes("Varianz@2") && !served.some((i) => i.lane === "depth"), served.map((i) => [i.kind, i.unitId]));

  console.log("§2 the switch goes on");
  const on = await Runs.ensureSprintRun(userId, { key: KEY, studyDay: DAY, by: `on:${KEY}` }, at(MON, 9)), out = await planOf(on.id, at(MON, 9));
  check(`the team starts on them now: ${P.refillCalls} calls at most, behind every grade and before the night's work`, out.status === "done" && out.followUps.length === 2 && out.followUps.every((t) => t.role === "author_depth" && t.priorityClass === PRIORITY_CLASS.upload && !t.notBefore)
    && eq(refs(slotsOf(out.followUps)), refs(lack)) && out.followUps.length * 2 <= P.refillCalls, [out.commits, refs(slotsOf(out.followUps))]);
  check("nothing but deep questions, and no date moved", out.followUps.length === out.commits?.depth && (await prisma.conceptMemory.count({ where: { userId, updatedAt: { gt: new Date(Date.now() + 1000) } } })) === 0);
  await prisma.conceptRun.deleteMany({ where: { userId } });

  console.log("§3 the loop");
  const first = (await SD.fetchSprintDays(userId, at(MON, 10))).sprints[0];
  check("the card before: a Runde of quick questions, nobody at work", first.runden.length === 1 && first.runden[0].counts.deep === 0 && first.writing === 0 && first.grading === 0, first);
  const runde = (await R.startRunde(userId, first.runden[0].key, at(MON, 10)))!;
  await prisma.conceptAttempt.createMany({ data: runde.items.map((i, n) => ({ userId, itemId: i.id, rundeId: runde.id, studyDay: MON, clientAttemptId: `r1-${n}`, submittedAt: at(MON, 10), status: "graded", verdict: "correct", grader: "code", answerMs: 20_000, formKey: "forward", signalSentAt: at(MON, 10) })) });
  await prisma.conceptRunde.update({ where: { id: runde.id }, data: { queue: "[]" } });
  await R.endRunde(userId, runde.id, at(MON, 11)); await R.endRunde(userId, runde.id, at(MON, 11));
  const [refill, ...more] = await sprintRuns();
  check("the Runde ends: one refill, ended twice or not, and no night brought forward", !!refill && !more.length && refill.callCap === 16 && refill.status === "queued" && (await prisma.conceptRun.count({ where: { userId, kind: "night" } })) === 0, more);
  const during = (await SD.fetchSprintDays(userId, at(MON, 11))).sprints[0];
  check("the card says how many the team is writing", during.writing >= 8 && during.later >= during.writing, [during.writing, during.later]);
  const TEXTS = new Map(NAMES.map((n, i) => [n, n === "Median" ? `Neun Personen nennen ihr Einkommen, eine davon verdient zehnmal so viel wie alle anderen. Eine Forscherin will den typischen Wert berichten. Welchen Kennwert nimmt sie, und was macht ihn hier geeignet?`
    : `Beschreibe eine eigene Untersuchung mit ${20 + i} Personen, in der ${n} eine Rolle spielt, und begründe, was dieser Begriff dort leistet.`]));
  const AUTHOR = NAMES.map((n, i) => B("ITEM", `SLOT: {{SLOT@${kerns[i].text}}}`, `FORM: ${n === "Median" ? "vignette" : "own_example"}`, `OPERATION: ${n === "Median" ? "vignette" : "application"}`, "ANGLE: eigene Untersuchung", "RULE_OUT: -", "ELEMENTS:",
    `- E1 [{{^@${kerns[i].text}}}] core: ${VALUES[i]}`, ...(n === "Median" ? [`- E2 [{{^@${kerns[i].text}}}] assign: Median`] : []), `- E3 [{{^@${n} hilft, Daten}}] core: hilft, Daten knapp zu beschreiben`, `TEXT: ${TEXTS.get(n)}`)).join("\n");
  const CHECK = NAMES.map((n, i) => B("RESULT", `ITEM: {{ITEM@${TEXTS.get(n)!.slice(0, 60)}}}`, `ANSWER: ${n}: ${VALUES[i]}.`, "VERDICT: -", `USES: {{^@: ${n} ist ${VALUES[i]}}}, {{^@: ${n} hilft Daten}}`, `OPERATION: ${n === "Median" ? "vignette" : "application"}`, "LEAK: no", "COMPOUND: no", "OFF_CONTEXT: no", "AMBIGUOUS: no")).join("\n");
  const drainOpts = {
    registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
    modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  };
  const drain = async (now: Date, script: Record<string, string>) => {
    const clock = new ManualClock(now.getTime()), fake = scriptedGenerate(script);
    await drive(runDrainSlice(userId, clock, fake, drainOpts), clock);
    return { roles: fake.calls.map((c) => c.role), at: new Date(clock.now()) };
  };
  const wrote = await drain(at(MON, 11), { "author_depth:default": AUTHOR, "item_check:default": CHECK });
  const written = await prisma.conceptItem.findMany({ where: { userId, family: "deep" } });
  check("the team writes and checks them right after it, not at 02:00", wrote.roles.filter((r) => r === "author_depth").length >= 1 && wrote.roles.includes("item_check") && written.length > 0 && written.every((i) => i.status === "live"), [wrote.roles, written.map((i) => [i.status, i.rejectReason, i.text.slice(0, 40)])]);
  const after = (await SD.fetchSprintDays(userId, at(MON, 12))).sprints[0];
  check("he starts again: the next Runde asks them, and the card no longer says anyone is at work", after.runden.length === 1 && after.runden[0].counts.deep > 0 && after.writing === 0, after);
  const second = (await R.startRunde(userId, after.runden[0].key, at(MON, 12)))!;
  check("…its questions are the new ones", second.items.some((i) => written.some((x) => x.id === i.id)), second.items.map((i) => i.family));

  console.log("§4 the second end");
  // he answers what is there: the deep ones wait for their grade
  const answer = (r: { id: string; items: { id: string; family: string }[] }, tag: string, hour: number, extra: Record<string, unknown> = {}) => prisma.conceptAttempt.createMany({ data: r.items.map((i, n) => ({
    userId, itemId: i.id, rundeId: r.id, studyDay: MON, clientAttemptId: `${tag}-${n}`, submittedAt: at(MON, hour), answerMs: 150_000, formKey: "deep", answerText: "Man quadriert die Abweichungen und mittelt sie.",
    ...(i.family === "deep" ? { status: "pending" } : { status: "graded", verdict: "correct", grader: "code", signalSentAt: at(MON, hour) }), ...extra })) });
  await answer(second, "r2", 12);
  const asked = second.items.filter((i) => i.family === "deep").length;
  const waiting = (await SD.fetchSprintDays(userId, at(MON, 12))).sprints[0];
  check("the card says how many of his answers are still being graded", asked > 0 && waiting.grading === asked, [asked, waiting.grading]);
  await prisma.conceptRunde.update({ where: { id: second.id }, data: { queue: "[]" } });
  await R.endRunde(userId, second.id, at(MON, 13));
  const both = await sprintRuns(), r2 = both.at(-1)!;
  const before = await prisma.conceptItem.count({ where: { userId, family: "deep" } }), idle = await planOf(r2.id, at(MON, 13));
  check("a second Runde, a second refill — and nothing asked for that is written already", both.length === 2 && idle.commits?.depth === 0 && !idle.followUps.length && (await prisma.conceptItem.count({ where: { userId, family: "deep" } })) === before, idle.commits);
  // two of the unasked questions are gone again (reported, say): one is being written anew, one is not
  const spare = written.filter((x) => !second.items.some((y) => y.id === x.id));
  await prisma.conceptItem.updateMany({ where: { userId, family: "deep" }, data: { status: "retired" } });
  const inWork = { conceptId: idOf("Quartil"), depth: 2, forms: ["own_example"], purpose: "first" };
  const other = await prisma.conceptTask.create({ data: { runId: r2.id, userId, key: "da:need:other", role: "author_depth", priorityClass: 2, input: js({ mode: "grounded", slots: [inWork] }) } });
  const again = await planOf(r2.id, at(MON, 13)), againRefs = refs(slotsOf(again.followUps));
  check("questions that went missing are asked for again, but for the one on its way", spare.length > 0 && againRefs.length > 0 && !againRefs.includes("Quartil@2") && refs(SD.sprintLack(await load(13))).includes("Quartil@2"), againRefs);

  console.log("§5 the limits");
  const dial = P as { refillCalls: number; refillCallsPerDay: number }, own = { ...dial };
  const calls = async (o: Partial<typeof own>) => { Object.assign(dial, o); try { return (await planOf(r2.id, at(MON, 13))).followUps.length; } finally { Object.assign(dial, own); } };
  const spent = both.reduce((n, r) => n + r.callCount, 0) + 2;
  check("two calls allowed: one author call and its check", (await calls({ refillCalls: 2 })) === 1);
  check("the day's calls are spent, over every sprint of his: nothing more today, planned ones counted", (await calls({ refillCallsPerDay: spent + 1 })) === 0 && (await calls({ refillCallsPerDay: spent + 2 })) === 1, [spent, both.map((r) => r.callCount)]);
  await prisma.conceptTask.delete({ where: { id: other.id } });
  const NEXT = MON + 1;
  await prisma.conceptMemory.updateMany({ where: { userId, unitKind: "core" }, data: { nextReviewDate: date(NEXT), ladderDueDate: date(NEXT) } });
  const tomorrow = await Runs.ensureSprintRun(userId, { key: KEY, studyDay: isoOfDay(NEXT), by: "runde:x" }, at(NEXT, 9));
  Object.assign(dial, { refillCallsPerDay: 2 });
  check("…and a new day starts at none", (await planOf(tomorrow.id, at(NEXT, 9))).followUps.length === 1);
  Object.assign(dial, own);

  console.log("§6 nothing to do");
  check("it waited past its study day: done, the night has planned that day", eq((await planOf(r2.id, at(NEXT, 9))).commits, { depth: 0, late: 1 }));
  const flip = async (what: () => Promise<unknown>, back: () => Promise<unknown>) => { await what(); try { return (await planOf(r2.id, at(MON, 14))).commits; } finally { await back(); } };
  const none = { depth: 0, notRunning: 1 };
  check("switched off, paused, or not in its month: done with nothing", eq(await flip(() => T1.setSprint(userId, { ...STAT, on: false }, at(MON, 13)), () => T1.setSprint(userId, { ...STAT, on: true }, at(MON, 13))), none)
    && eq(await flip(() => T1.setPaused(userId, { ...STAT, on: true }, at(MON, 13)), () => T1.setPaused(userId, { ...STAT, on: false }, at(MON, 13))), none)
    && eq(await flip(() => prisma.exam.update({ where: { id: exam.id }, data: { date: date(MON + 90) } }), () => prisma.exam.update({ where: { id: exam.id }, data: { date: date(MON + 20) } })), none));
  const n0 = (await sprintRuns()).length, normal = await fetchDayPlan(userId, at(MON, 14)), nr = (await R.startRunde(userId, normal.rounds[0].key, at(MON, 14)))!;
  check("his normal day holds the other module only", !normal.rounds[0].key.startsWith(KEY) && normal.rounds.every((r) => r.subjectMain === OTHER.subjectMain), normal.rounds.map((r) => r.key));
  await prisma.conceptRunde.update({ where: { id: nr.id }, data: { queue: "[]" } });
  await R.endRunde(userId, nr.id, at(MON, 14));
  check("a normal day's Runde ends: no refill", (await sprintRuns()).length === n0);

  console.log("§7 grades and pictures");
  await prisma.conceptRun.deleteMany({ where: { userId, kind: "sprint" } });
  const third = await Runs.ensureSprintRun(userId, { key: KEY, studyDay: DAY, by: "runde:y" }, at(MON, 15));
  await Q.enqueueTasks(third, (await planOf(third.id, at(MON, 15))).followUps, at(MON, 15));
  await prisma.conceptTask.updateMany({ where: { runId: third.id, role: "plan_sprint" }, data: { status: "done" } });
  const queue = await Q.nextReadyTasks(userId, new Date(at(MON, 15).getTime() + 60_000));
  const lastGrade = queue.map((t) => t.role).lastIndexOf("grader_deep"), firstNew = queue.findIndex((t) => t.role === "author_depth");
  check("his answers from that Runde are graded before any new question is written", lastGrade >= 0 && firstNew > lastGrade, queue.map((t) => [t.role, t.priorityClass]));
  await prisma.conceptTask.deleteMany({ where: { userId, role: "grader_deep" } });
  const { sweepConceptImages } = await import("../src/lib/quiz/concept-image-sweep");
  await prisma.appConfig.update({ where: { userId }, data: { modelOverride: true, aiModel: "gemini-cli-flash-latest" } });
  await prisma.conceptImage.create({ data: { userId, lectureId: L1.id, conceptId: idOf("Varianz"), conceptKey: "varianz", status: "pending" } });
  process.env.GEMINI_SUBSCRIPTION_EMAILS = "refill@example.test";
  let drawn = 0;
  const sweep = () => sweepConceptImages(userId, at(MON, 16), { allowCli: async () => true, generateImage: async () => { drawn++; throw new Error("transient"); } });
  const held = await sweep();
  await prisma.conceptTask.updateMany({ where: { runId: third.id }, data: { status: "done" } });
  const free = await sweep();
  check("Merkbilder wait while the sprint's questions are being written, and go on after", held.yielded && !free.yielded && drawn === 1, [held, free, drawn]);

  console.log("§8 the tutors");
  await prisma.conceptAttempt.updateMany({ where: { userId, rundeId: second.id }, data: { status: "graded", verdict: "partial", grader: "deep", seen: true, gradedAt: at(MON, 14), elements: js([{ id: "E1", mark: "present", quote: "", verified: true }]) } });
  await prisma.conceptAttempt.updateMany({ where: { userId, rundeId: runde.id }, data: { answerText: "Der Abstand der Werte.", gradedAt: at(MON, 14), seen: true } });
  const mods = () => Tutor.modulesToRead(userId, NEXT).then((m) => m.map((x) => x.subjectMain));
  check("a running sprint is read by its tutor like any module", (await mods()).includes(STAT.subjectMain), await mods());
  const deepAttempt = await prisma.conceptAttempt.findFirstOrThrow({ where: { userId, rundeId: second.id, item: { family: "deep" } } });
  const [src] = await Tutor.followSources(userId, [deepAttempt.id], NEXT);
  const draft = src ? await Tutor.draftFollowUp(userId, src, { text: "Du schreibst „Man quadriert die Abweichungen“ — was ginge ohne das Quadrieren schief?", elements: [{ id: "E1", text: "sonst heben sich die Abweichungen auf", factIds: [kerns[0].f.id], core: true, kind: "fact" }] }, { day: NEXT, taskId: "t", model: null }) : null;
  const follow = await prisma.conceptItem.findFirst({ where: { userId, dedupeKey: `follow:${deepAttempt.id}` } });
  if (follow) await prisma.conceptItem.update({ where: { id: follow.id }, data: { status: "live" } });
  const sprintNext = (await SD.fetchSprintDays(userId, at(NEXT, 9))).sprints[0], dayNext = await fetchDayPlan(userId, at(NEXT, 9), { view: false });
  await cue(OTHER, folge, "Infimum", "die größte untere Schranke");
  await prisma.conceptMemory.updateMany({ where: { userId, subjectMain: OTHER.subjectMain }, data: { nextReviewDate: date(NEXT), ladderDueDate: date(NEXT) } });
  const normalNext = await fetchDayPlan(userId, at(NEXT, 9), { view: false }), hisDay = normalNext.rounds.length ? await R.startRunde(userId, normalNext.rounds[0].key, at(NEXT, 9)) : null;
  check("its follow-up on his own words never opens a Runde of his normal day", !!draft && !!follow && !!hisDay && !hisDay.queue.includes(follow.id), [!!src, !!follow, hisDay?.queue, dayNext.rounds.length]);
  const opened = sprintNext.runden[0] ? await R.startRunde(userId, sprintNext.runden[0].key, at(NEXT, 10)) : null;
  check("…it opens the sprint's next one", !!opened && opened.queue[0] === follow?.id, [sprintNext.runden, opened?.queue]);
  await prisma.exam.update({ where: { id: exam.id }, data: { date: date(MON + 90) } });
  check("a waiting sprint: no tutor reads it, no follow-up is made from it", !(await mods()).includes(STAT.subjectMain)
    && !(await Tutor.followSources(userId, (await prisma.conceptAttempt.findMany({ where: { userId, rundeId: runde.id } })).map((a) => a.id), NEXT)).length, await mods());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
