// @suite teamtutor
// Konzept-Lernen team engine — the tutors (docs/concepts-tutors.md) on a real database.
// A whole scripted night, the follow-up in his next Runde, his reply to a note.
/*
 * DB-backed (tests/concept-attach-db-harness.ts: `prisma db push` into a temp dir, no dotenv, no Turso); no model call: the
 * drain runs for real, its replies come from `src/lib/team/team-fake.ts › scriptedGenerate`. Statistics only (root rule 12).
 * The pure rules: tests/test-team-tutor.ts.
 * §1 which modules a night reads: enough new answers, not paused; taps, voids, mocks and holdouts are no words of his.
 * §2 the night end to end: tutor → head tutor (waits) → follow-up author → blind check → a live question for the new day; the
 *    invented quote is struck; no plan row and no grade is touched.
 * §3 his next Runde opens with it; it books on no unit; the day after, an unmet one waits, then ends.
 * §4 the next night: nothing new, no tutor call; the same answer never gets a second follow-up.
 * §5 the picture reaches the depth author's call, and leaves it byte for byte as it was when there is none.
 * §6 „Antworten“: his words are kept, the head tutor's next call is due and carries them; another account cannot.
 * §7 failures: a tutor that fails keeps the last picture; the switch off.
 */
import { MOD, check, drive, failures, openDb, snapshot, world } from "./concept-attach-db-harness";
import { ManualClock } from "./team-upload-harness";

const js = (x: unknown) => JSON.stringify(x);
const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");

async function main() {
  const db = await openDb("team-tutor-db");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} FAIL`); process.exit(1); }
  console.log("\nteamtutor (db): all passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  for (const k of ["GCS_BUCKET_NAME", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
  const S = await import("../src/lib/concepts/concept-tutor-store");
  const T = await import("../src/lib/concepts/concept-tutor");
  const N = await import("../src/lib/concepts/concept-lead-notes");
  const R = await import("../src/lib/concepts/concept-runde-store");
  const TR = await import("../src/lib/team/team-tutor-reducers");
  const L = await import("../src/lib/team/team-lead-reducer");
  const { ensureNightRun, readRun } = await import("../src/lib/concepts/concept-team-runs");
  const { readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  const { depthIOs } = await import("../src/lib/quiz/team-depth-io");
  const { DB_DEPTH_READS } = await import("../src/lib/quiz/team-depth-reads");
  const { leadIO } = await import("../src/lib/quiz/team-lead-io");
  const P = CONCEPT_POLICY.tutor;

  const w = await world(prisma, "tutor"), { T: MON, at, date, userId } = w;
  const L1 = await w.lecture(MON - 14, "Streuungsmaße");
  await prisma.conceptLecture.update({ where: { id: L1.id }, data: { buildState: "ready" } });
  const VAR = await w.concept(L1.id, "Varianz", { kern: true, buildState: "built" });
  const text = { def: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", why: "Durch das Quadrieren heben sich positive und negative Abweichungen nicht gegenseitig auf.", sd: "Die Standardabweichung ist die Wurzel aus der Varianz." };
  const fDef = await w.fact(VAR, "T1", { subject: "Varianz", relation: "ist", value: "die mittlere quadrierte Abweichung vom Mittelwert", text: text.def, anchor: text.def });
  const fWhy = await w.fact(VAR, "T1", { subject: "Quadrieren", relation: "verhindert", value: "dass sich positive und negative Abweichungen aufheben", text: text.why, anchor: text.why });
  await w.fact(VAR, "T2", { subject: "Standardabweichung", relation: "ist", value: "die Wurzel aus der Varianz", text: text.sd, anchor: text.sd });
  await w.row(VAR, fDef.id, { stability: 20, reps: 3, lastReviewAt: at(MON - 4), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(MON + 12), nextReviewDate: date(MON + 12) });
  const fDue = await w.fact(VAR, "T1", { subject: "Spannweite", relation: "ist", value: "die Differenz aus Maximum und Minimum", text: "Die Spannweite ist die Differenz aus Maximum und Minimum.", anchor: "Die Spannweite ist die Differenz", page: 5 });
  await w.row(VAR, fDue.id, { stability: 4, reps: 2, lastReviewAt: at(MON - 4), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(MON + 1), nextReviewDate: date(MON + 1) }); // tomorrow's Runde
  let seq = 0;
  const item = (family: string, q: string, secret: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
    data: { userId, ...MOD, lectureId: L1.id, conceptId: VAR.id, family, lane: "depth", depth: 2, text: q, secret: JSON.stringify(secret), dedupeKey: `t${++seq}`, status: "live",
      targets: js({ facts: [fDef.id], sets: [], cores: [VAR.id], procedures: [], edges: [], primary: { kind: "core", id: VAR.id } }), ...extra },
  });
  const deep = (q: string, extra: Record<string, unknown> = {}) => item("deep", q, { family: "deep", elements: [{ id: "E1", text: text.def, factIds: [fDef.id], core: true, kind: "fact" }] }, extra);
  const answer = (itemId: string, wrote: string, verdict: string, when: Date, extra: Record<string, unknown> = {}) => prisma.conceptAttempt.create({
    data: { userId, itemId, clientAttemptId: `ta${++seq}`, studyDay: MON, submittedAt: when, gradedAt: when, status: "graded", grader: "deep", verdict, answerText: wrote, seen: true, signalSentAt: when,
      elements: js([{ id: "E1", mark: verdict === "pass" ? "present" : "partial" }]), ...extra },
  });

  await item("reverse_cue", "Wie heißt der Abstand zwischen dem größten und dem kleinsten Wert?", { family: "reverse_cue", key: { label: "Spannweite", ownerId: fDue.id, accept: [{ form: "Spannweite", origin: "key" }], pending: [] } },
    { lane: "breadth", depth: null, form: "reverse", targets: js({ facts: [fDue.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: fDue.id } }) });

  console.log("§1 which modules a night reads");
  const i1 = await deep("Was sagt die Varianz über die Daten?"), i2 = await deep("Wozu gibt es neben der Varianz noch ein zweites Maß?"), i3 = await deep("Erkläre die Varianz an einem Beispiel.");
  const a1 = await answer(i1.id, "Man quadriert die Abweichungen vom Mittelwert und teilt durch n.", "partial", at(MON, 16));
  await answer(i2.id, "Man zieht die Wurzel aus der Varianz, das ist die Formel dafür.", "partial", at(MON, 17));
  const day = MON + 1, NOW = at(MON, 22);
  check(`two new answers are too few (${P.freshMin} make a reading)`, !(await S.modulesToRead(userId, day)).length);
  const sc = await item("single_choice", "Welches Maß?", { family: "single_choice", options: [] }), hold = await deep("Zurückgehalten?", { holdout: true });
  await answer(sc.id, "", "correct", at(MON, 17)); await answer(hold.id, "Ein Satz.", "fail", at(MON, 17)); await answer(i3.id, "Ein Satz.", "fail", at(MON, 17), { status: "void" }); await answer(i3.id, "Ein Satz.", "fail", at(MON, 17), { mode: "mock" });
  check("…a tapped choice, a holdout, a voided answer and a mock's do not count", !(await S.modulesToRead(userId, day)).length);
  await answer(i3.id, "Die Varianz misst, wie weit die Werte um den Mittelwert streuen.", "pass", at(MON, 18));
  check("the third answer in his words makes the module worth a reading", js(await S.modulesToRead(userId, day)) === js([{ semester: MOD.semester, subjectMain: MOD.subjectMain, fresh: 3 }]), await S.modulesToRead(userId, day));
  const { conceptT1Only } = await prisma.appConfig.findUniqueOrThrow({ where: { userId } });
  const { setPaused } = await import("../src/lib/concepts/concept-t1-only");
  await setPaused(userId, { semester: MOD.semester, subjectMain: MOD.subjectMain, on: true }, NOW);
  check("a paused module is not read", !(await S.modulesToRead(userId, day)).length);
  await prisma.appConfig.update({ where: { userId }, data: { conceptT1Only } });

  console.log("§2 the night end to end");
  const TUTOR = [B("READ", "SUMMARY: Er kennt die Rechenschritte, sagt aber nicht, wozu sie da sind."),
    B("PATTERN", "WHAT: Er nennt den Rechenschritt statt des Grundes.", "ASK: Verlange den Grund, nicht den Schritt.", "CONCEPTS: C1", "EVIDENCE:", "{{ANSWER@Man quadriert die Abweichungen}}: „Man quadriert die Abweichungen“", "{{ANSWER@Man zieht die Wurzel}}: „Man zieht die Wurzel aus der Varianz“"),
    B("PATTERN", "WHAT: Er hält sich für unbegabt.", "ASK: -", "CONCEPTS: -", "EVIDENCE:", "{{ANSWER@Man quadriert die Abweichungen}}: „Ich kann das sowieso nicht“"),
    B("FOLLOW", "ANSWER: {{ANSWER@Man quadriert die Abweichungen}}", "QUOTE: „Man quadriert die Abweichungen“", "WHY: Der Grund für das Quadrieren fehlt.", "AIM: Weiß er, was ohne das Quadrieren schiefginge?")].join("\n");
  const LEAD = [B("STATUS", "STATE: act", "SUMMARY: Er rechnet richtig und begründet nicht."), B("FOLLOW", "PICK: {{^@he wrote „Man quadriert}}", "AIM: ob er den Grund kennt"), B("FOLLOW", "PICK: F9", "AIM: x"),
    B("NOTE", "TOPIC: grund_statt_schritt", "FOR: student", "TEXT: Du schreibst „Man quadriert die Abweichungen“, aber nicht, wozu. Schreib den Grund dazu.", "WHY: zwei Antworten vom Montag"),
    B("NOTE", "TOPIC: erfunden", "FOR: student", "TEXT: Du schreibst „ich verstehe das alles nicht mehr“.", "WHY: -")].join("\n");
  const Q = "Du hast geschrieben: „Man quadriert die Abweichungen“. Was ginge schief, wenn man es ließe?";
  const FOLLOW = B("QUESTION", "PICK: Q1", `NEEDS: {{^@${text.why}}}`, "SKIP: -", `TEXT: ${Q}`);
  const CHECK = B("RESULT", "ITEM: {{ITEM@Was ginge schief}}", "ANSWER: Positive und negative Abweichungen würden sich gegenseitig aufheben.", "VERDICT: -", "USES: {{^@Quadrieren verhindert}}", "OPERATION: erklären", "LEAK: no", "COMPOUND: no", "OFF_CONTEXT: no", "AMBIGUOUS: no");
  const drainOpts = {
    registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
    modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  };
  const night = async (of: number, script: Record<string, string>) => {
    const now = at(of - 1, 22), clock = new ManualClock(now.getTime()), fake = scriptedGenerate(script);
    const r = await ensureNightRun(userId, isoOfDay(of), now, now);
    await drive(runDrainSlice(userId, clock, fake, drainOpts), clock);
    return { run: r, fake, roles: fake.calls.map((c) => c.role).filter((x) => !["author_quick", "author_depth", "author_closed", "author_relearn"].includes(x)), tasks: await prisma.conceptTask.findMany({ where: { runId: r.id }, orderBy: { createdAt: "asc" } }) };
  };
  const EMPTY = { "author_quick:default": "-", "author_depth:default": "-", "author_closed:default": "-", "author_relearn:default": "-" };
  const plan0 = await snapshot(prisma, userId), grades0 = js(await prisma.conceptAttempt.findMany({ where: { userId }, orderBy: { id: "asc" } }));
  const n1 = await night(day, { ...EMPTY, "tutor:default": TUTOR, "lead:default": LEAD, "author_follow:default": FOLLOW, "item_check:default": CHECK });
  const task = (key: string) => n1.tasks.find((t) => t.key.startsWith(key));
  check("the tutors read, the head tutor after them, then the follow-up author, then its blind check", js(n1.roles) === js(["tutor", "lead", "author_follow", "item_check"]) && js(JSON.parse(task("lead:")?.deps ?? "[]")) === js([task("tutor:")?.key]), [n1.roles, n1.tasks.map((t) => [t.key, t.status, t.error, t.warnings])]);
  const pictures = await S.currentPictures(userId, day), pic = pictures[0];
  check("the module's picture: the pattern with two proofs is firm, the one he never said is gone", pictures.length === 1 && pic.patterns.length === 1 && pic.patterns[0].firm && js(pic.patterns[0].conceptIds) === js([VAR.id]) && pic.answers === 3 && pic.fresh === 3 && pic.follows[0]?.attemptId === a1.id, pic);
  check("…and the task says so", (task("tutor:")?.warnings ?? "").includes("Er hält sich für unbegabt"), task("tutor:")?.warnings);
  const notes = await N.studentNotes(userId, NOW);
  check("his desk shows the note on his own words; the invented quote never reached him", notes.length === 1 && notes[0].topic === "grund_statt_schritt" && (task("lead:")?.warnings ?? "").includes("he never wrote"), [notes, task("lead:")?.warnings]);
  const follow = await prisma.conceptItem.findFirst({ where: { userId, dedupeKey: T.followKey(a1.id) } });
  check("the follow-up: live for the new day, on his answer, graded against the fact it needs, by the follow-up author", !!follow && follow.status === "live" && follow.family === "retry" && follow.expiresDay === day && follow.parentAttemptId === a1.id && follow.text === Q
    && follow.depth === null && js(JSON.parse(follow.targets).facts) === js([fWhy.id]) && JSON.parse(follow.targets).primary === null && follow.authorRole === "author_follow", follow);
  check("nothing of his plan and none of his grades was touched", js([...(await snapshot(prisma, userId))]) === js([...plan0]) && js(await prisma.conceptAttempt.findMany({ where: { userId }, orderBy: { id: "asc" } })) === grades0);

  const quickItem = await item("forward_cue", "Was ist die Varianz?", { family: "forward_cue", elements: [{ id: "E1", text: text.def, factIds: [fDef.id], core: true, kind: "fact" }] }, { lane: "breadth", depth: null });
  const [q1, d1] = [await answer(quickItem.id, "Der Abstand der Werte.", "wrong", at(MON - 90, 12), { seen: false, studyDay: MON - 90 }), await answer(i3.id, "Noch nicht angesehen.", "fail", at(MON - 90, 12), { seen: false, studyDay: MON - 90 })];
  check("a quick answer's verdict stands under it at once: it may get a follow-up; a deep one only once he opened its result", js((await S.followSources(userId, [q1.id, d1.id], day)).map((x) => x.attemptId)) === js([q1.id]));
  await prisma.conceptAttempt.deleteMany({ where: { id: { in: [q1.id, d1.id] } } });
  await prisma.conceptItem.delete({ where: { id: quickItem.id } });

  console.log("§3 his next Runde");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const morning = at(day, 9), plan = await fetchDayPlan(userId, morning);
  const key = plan.view?.runden[0]?.key ?? "", runde = key ? await R.startRunde(userId, key, morning) : null;
  check("it opens with the question on his own words, then what was planned", !!runde && runde.queue[0] === follow?.id && runde.items.length >= 2, [key, runde?.queue, runde?.items.map((i) => [i.id, i.family])]);
  check("…its fact is not shown to him: the answer it needs never leaves the server with the question", !!runde && !js(runde).includes("heben sich positive"), runde?.items[0]);
  if (runde) await prisma.conceptRunde.deleteMany({ where: { userId } });
  const c1 = await S.carryFollowUps(userId, day + 1);
  check("a day without a Runde: it waits for the next one", c1.carried === 1 && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: follow!.id } })).expiresDay === day + 1, c1);
  check("the head tutor sees it waiting", js((await S.followOutcomes(userId, NOW)).map((o) => [o.state, o.right])) === js([["waiting", null]]));

  console.log("§4 the next nights");
  const quiet = await night(day + 1, { ...EMPTY });
  check("no new answer: no tutor and no head tutor call", !quiet.roles.length, [quiet.roles, quiet.fake.calls]);
  check("the same answer never gets a second follow-up", !(await S.followSources(userId, [a1.id], day)).length && (await S.followedAnswers(userId, [a1.id])).has(a1.id));
  const oldDay = day + P.followKeepDays + 8;
  await prisma.conceptItem.update({ where: { id: follow!.id }, data: { createdAt: at(MON, 22) } });
  const c2 = await S.carryFollowUps(userId, oldDay);
  check(`one he has not met after ${P.followKeepDays} days ends`, c2.dropped === 1 && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: follow!.id } })).status === "retired", c2);

  console.log("§5 the picture reaches the question writers");
  const record = (await readRun(n1.run.id))!;
  const cctx = { userId, language: "german" as const, now: NOW, run: record, pdf: async () => Buffer.alloc(0), pageTexts: async () => new Map(), formatReminder: false, onlyKeys: null, coalesced: null };
  const input = { mode: "first", slots: [{ conceptId: VAR.id, depth: 2, forms: ["contrast"], purpose: "intake", examFormat: null, partnerIds: [] }] };
  const depthTask = { id: "x", runId: n1.run.id, key: "da:x", role: "author_depth", input, tier: "pro" };
  const composed = async (reads: typeof DB_DEPTH_READS) => (await depthIOs(reads).depth.compose(cctx as never, depthTask as never)).request;
  const withPic = await composed(DB_DEPTH_READS).catch((e: unknown) => String(e)), without = await composed({ ...DB_DEPTH_READS, pictures: undefined }).catch((e: unknown) => String(e));
  const texts = (r: unknown) => (typeof r === "string" ? [r] : (r as { contents: { parts: { text?: string }[] }[] }).contents.flatMap((c) => c.parts.map((p) => p.text ?? "")));
  check("the depth author gets one more block: the pattern, his words, what to ask", texts(withPic).length === texts(without).length + 1 && texts(withPic).at(-1)!.includes("PATTERN_1: Er nennt den Rechenschritt") && texts(withPic).at(-1)!.includes("„Man quadriert die Abweichungen“"), texts(withPic).at(-1)?.slice(0, 600));
  check("…the rest of the call is byte for byte what it was", js(texts(withPic).slice(0, -1)) === js(texts(without)));

  console.log("§6 „Antworten“");
  check("a blank reply or another account's: refused, the note stays", !(await N.replyToNote(userId, notes[0].id, "  ", at(day, 10))) && !(await N.replyToNote("someone-else", notes[0].id, "Hallo", at(day, 10))) && (await N.studentNotes(userId, at(day, 10))).length === 1);
  const said = "Den Grund kenne ich, ich dachte nur, er ist nicht gefragt.";
  check("his words are kept, the note leaves the desk", (await N.replyToNote(userId, notes[0].id, said, at(day, 10))) && !(await N.studentNotes(userId, at(day, 10))).length && (await N.recentNotes(userId, at(day, 11)))[0]?.reply?.text === said);
  await prisma.conceptLeadNote.deleteMany({ where: { userId, kind: "brief", studyDay: { gt: day } } });
  const next = await L.planLead(userId, isoOfDay(day + 1), day + 1, at(day, 22), () => true);
  check("the head tutor's next call is due though nothing else changed", next.why === "changed" && next.task?.role === "lead" && next.task.deps === undefined, next);
  await prisma.conceptTask.deleteMany({ where: { runId: quiet.run.id, role: "lead" } });
  const lt = await prisma.conceptTask.create({ data: { runId: quiet.run.id, userId, key: "lead:test", role: "lead", priorityClass: 3, input: js({ studyDay: isoOfDay(day + 1) }) } });
  const call = await leadIO.compose({ ...cctx, now: at(day, 22) } as never, (await readTask(lt.id)) as never), lead = texts(call.request).join("\n");
  check("…and carries his words beside the note, the picture and what became of the follow-up", lead.includes(`HE_REPLIED (${isoOfDay(day)}): ${said}`) && lead.includes("MODULE: Statistik II") && lead.includes("===FOLLOW_UPS_START===") && lead.includes("never reached him"), lead.slice(-1500));
  await N.applyLeadNotes(userId, day + 1, [{ topic: "grund_statt_schritt", audience: "student", text: "Gut zu wissen: Der Grund gehört in die Antwort.", why: "deine Antwort" }], [], { taskId: "t", model: null, now: at(day, 23) });
  check("an answer to his answer may come back at once, on the same topic", (await N.studentNotes(userId, at(day + 1, 9))).some((n) => n.topic === "grund_statt_schritt"));

  // the night runs at 20:00 of the evening before the day it plans: he reads the note at 20:30 and answers at 21:00, so the note's day lies ahead of the day he answers on
  const eve = await prisma.user.create({ data: { email: "tutor-evening@example.test" } }), E = eve.id, noted = (textOf: string) => [{ topic: "grund", audience: "student" as const, text: textOf, why: "deine Antwort" }];
  await prisma.appConfig.create({ data: { userId: E, conceptEngine: "team", language: "german", currentSemester: 3 } });
  const e1 = await L.planLead(E, isoOfDay(day + 1), day + 1, at(day, 20), () => true);
  await N.applyLeadNotes(E, day + 1, noted("Du nennst den Schritt, nicht den Grund."), [], { taskId: "t", model: null, now: at(day, 20) });
  const [shownEve] = await N.studentNotes(E, at(day, 21));
  const answered = await N.replyToNote(E, shownEve.id, said, at(day, 21));
  const e2 = await L.planLead(E, isoOfDay(day + 2), day + 2, at(day + 1, 20), () => true);
  const back = await N.applyLeadNotes(E, day + 2, noted("Der Grund zählt mit."), [], { taskId: "t", model: null, now: at(day + 1, 20) });
  check("answered on the evening the note was written: the next night's call is due and its answer shows at once", e1.why === "first" && answered && e2.why === "changed" && back.reopened === 1 && back.held === 0
    && js((await N.studentNotes(E, at(day + 2, 9))).map((n) => n.text)) === js(["Der Grund zählt mit."]), [e2.why, back]);
  await N.markNoteRead(E, shownEve.id, at(day + 2, 9));
  const e3 = await L.planLead(E, isoOfDay(day + 3), day + 3, at(day + 2, 20), () => true);
  const again = await N.applyLeadNotes(E, day + 3, noted("Noch einmal: der Grund."), [], { taskId: "t", model: null, now: at(day + 2, 20) });
  check("…once: the answered call is no news the night after, and a note only read rests again", e3.why === "quiet" && again.held === 1 && !(await N.studentNotes(E, at(day + 3, 9))).length, [e3.why, again]);

  console.log("§7 failures and the switch");
  const before = js(await S.currentPictures(userId, day));
  const tut = await prisma.conceptTask.findFirstOrThrow({ where: { runId: n1.run.id, role: "tutor" } });
  const rctx = { userId, language: "german" as const, now: NOW, run: record, served: null, taskId: tut.id, warn: () => {} };
  const failed = await TR.tutorReducer.onFailed?.(rctx, (await readTask(tut.id)) as never);
  check("a tutor's failed call: degraded, the last picture stays", failed?.status === "degraded" && js(await S.currentPictures(userId, day)) === before);
  const sw = P as { on: boolean };
  sw.on = false;
  const off = await TR.planTutors(userId, isoOfDay(day), day), offPics = await S.picturesFor(userId, [MOD]);
  sw.on = true;
  check("switched off: no task, no picture for any author", !off.tasks.length && !off.warnings.length && !offPics.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
