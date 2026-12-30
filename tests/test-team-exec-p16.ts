// @suite teamdrain
/**
 * Konzept-Lernen team engine, P16's small OPEN fixes (throwaway SQLite via tests/team-upload-harness.ts › openWorld; no model call):
 * the reply cap (`src/lib/team/team-reply-cap.ts › parseCapped`, a stored reply the queue cut included), study-day dueness
 * (spec C6). The sheet push (§3): tests/test-team-push-p16.ts. Statistics only.
 */
// SECTIONS (grep "  // §"): §1 the reply cap · §2 the executor · §4 study-day dueness
import { isDeepStrictEqual } from "node:util";
import { BUILD_UNITS, ManualClock, U_RANGE, U_SD, U_VAR, drive, openWorld, readerReply } from "./team-upload-harness";
import { GOOD_REPLY, PICTURE_PAGES } from "./team-transcribe-fixtures";
import type { TaskRecord, TeamGenerate, TeamRoleModule } from "../src/lib/concepts/concept-team-types";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const FLOOD = 2_000_000;
const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");
type Module = TeamRoleModule<unknown, unknown>;

/** Per role: its parse's input, its blocks (the floods), a normal reply. */
const ROLES: Record<string, [Record<string, unknown>, string[], string]> = {
  goal_reader: [{ uploadId: "u", sources: [{ sourceId: "s", pageCount: 6 }] }, ["OBJECTIVE", "QUESTION", "SUMMARY"],
    `${B("OBJECTIVE", "PAGE: 2", "TEXT: Sie können die Varianz berechnen.")}\n${B("QUESTION", "PAGE: 5", "QUESTION: Was ist die Wurzel aus der Varianz?", "ANSWER: Standardabweichung", "ANSWER_PAGE: 6")}\n${B("SUMMARY", "OBJECTIVES: 1", "QUESTIONS: 1")}`],
  reader: [{ pages: [1, 2, 3, 4, 5, 6] }, ["MAP", "TOPIC", "UNIT", "FIGURE", "HINT", "SUMMARY"], readerReply(6, [U_VAR, U_SD, U_RANGE])],
  transcriber: [{ pages: PICTURE_PAGES.map((p) => p.page) }, ["TRANSCRIPT", "SUMMARY"], GOOD_REPLY],
  builder: [{ mode: "units", unitIds: ["u1", "u2", "u3"] }, ["FACT", "SET", "CONTRAST", "PROC", "UNIT_STATUS", "NEW_UNIT", "SUMMARY"], BUILD_UNITS],
  verifier: [{ claims: [{ key: "C1" }] }, ["VERDICT", "SUMMARY"], `${B("VERDICT", "KEY: C1", "VERDICT: SUPPORTED", "QUOTE: „Die Varianz ist …“")}\n${B("SUMMARY", "CLAIMS: 1")}`],
  linker: [{}, ["EDGE", "SUMMARY"], `${B("EDGE", "FROM: N1", "TO: N2", "TYPE: DEPENDS_ON", "BASIS: reasoning", "WHY: Wurzel")}\n${B("SUMMARY", "EDGES: 1")}`],
  reviser: [{}, ["REFINE", "CONFLICT", "DISTINCT", "SUMMARY"], `${B("REFINE", "NEW: F1", "OLD: E1", "NOTE: genauer")}\n${B("SUMMARY", "CHECKED: 1")}`],
  author_quick: [{ factIds: ["f1"], setIds: [], studyIds: [], coreIds: [] }, ["CUE"], B("CUE", "FOR: F1", "FORM: reverse", "TEXT: Wie heißt sie?")],
  author_depth: [{ slots: [{}] }, ["ITEM"], B("ITEM", "SLOT: D1", "FORM: vignette", "ELEMENTS:", "- E1 [F1] core: sinkt mit n", "TEXT: Was sinkt?")],
  author_closed: [{ targets: [{}] }, ["ITEM"], B("ITEM", "TARGET: C1", "FORMAT: sc", "STEM: Welches Maß?", "KEY: Varianz", "DISTRACTOR_1: K1 | Kovarianz")],
  author_relearn: [{ targets: [{}] }, ["ITEM"], B("ITEM", "TARGET: T1", "FORM: statement", "BASIS: K1", "STATEMENT: Die SD ist die Varianz.", "CORRECTION: [F1]")],
  author_holdout: [{ slotIds: ["fact:f1"] }, ["ITEM"], B("ITEM", "SLOT: H1", "FAMILY: reverse", "TEXT: Wie heißt sie?")],
  author_procedure: [{}, ["TASK", "NONE"], B("TASK", "TASK: T1", "LABEL: Aufgabe 1", "PROCEDURE: P1", "STATEMENT: a) Berechnen Sie t.", "STATEMENT_ANCHOR: „Berechnen Sie t.“ [P1]",
    "STEP_1: Prüfgröße | RESULT: t = 1,67 | ANCHOR: „t = 1,67“ [Q1]", "FINAL: t = 1,67 | ANCHOR: „t = 1,67“ [Q1]")],
  author_integration: [{}, ["ITEM"], B("ITEM", "FORM: duel", "PAIR: P1", "TEXT: Median?", "ELEMENTS:", "- E1 [F1] core: robust")],
  item_check: [{ mode: "candidates", itemIds: ["i1"] }, ["RESULT"], B("RESULT", "ITEM: Q1", "FITS: N2", "WHY: passt")],
  grader_micro: [{}, ["GRADE"], B("GRADE", "Q: Q1", "E1: present | „Wurzel“")],
  grader_deep: [{}, ["ASSESSMENT"], B("ASSESSMENT", "Q: Q1", "E1: present | „Abweichung“", "RECALL: 2", "OP: pass", "CORE_GAP: no")],
  grader_audit: [{}, ["ASSESSMENT"], B("ASSESSMENT", "Q: Q1", "E1: absent", "RECALL: 0", "OP: fail", "CORE_GAP: no")],
  appeal: [{}, ["APPEAL"], B("APPEAL", "VERDICT: keep", "E1: absent", "NOTE: -")],
  hall_memo: [{ deckId: "d", page: 2 }, ["MEMO"], B("MEMO", "TEXT: Die **Varianz** ist das Echo der Abweichungen.", "PLAIN: Die Varianz misst die Streuung.")],
  attach_reader: [{ attachmentId: "a", gen: 1 }, ["QUESTION", "PART", "STATEMENT", "EXTRA", "SUMMARY"],
    `${B("QUESTION", "NO: 2", "PAGE: 1", "QUESTION: Ordnen Sie folgende Variablen einem Skalenniveau zu:", "MARKER: -", "SOLUTION_PAGE: -", "SLIDES: D3", "UNITS: U2")}\n${B("PART", "OF: 2", "LABEL: Schulnote", "SLIDES: D4", "UNITS: -")}\n${B("SUMMARY", "QUESTIONS: 1", "PARTS: 1", "STATEMENTS: 0", "EXTRAS: 0")}`],
  brief_design: [{ briefId: "b" }, ["BRIEF"], B("BRIEF", "HOOK: Zwei Klassen, derselbe Schnitt — und doch völlig verschieden.", "WHY: Ohne Streuung beschreibt ein Mittelwert nur die halbe Verteilung.",
    "ARC: 1) Gleicher Mittelwert, andere Streuung 2) Die Varianz misst sie 3) Die Standardabweichung macht sie lesbar", "CLOSE: Wie typisch ist ein einzelner Wert?", "TONE: konkret, ein Klassenzimmer als Bild")],
  lead: [{ studyDay: "2026-11-10" }, ["STATUS", "NOTE", "CLOSE"],
    `${B("STATUS", "STATE: act", "SUMMARY: Vier Module ohne Klausurtermin.")}\n${B("NOTE", "TOPIC: klausurtermine_fehlen", "FOR: student", "TEXT: Bei vier Modulen fehlt der Klausurtermin.", "WHY: 4 von 6 Modulen ohne Termin")}`],
  tutor: [{ studyDay: "2026-11-10", semester: 3, subjectMain: "Statistik II" }, ["READ", "VOICE", "PATTERN", "GROWN", "FOLLOW"],
    `${B("READ", "SUMMARY: Er kennt die Formeln, sagt aber selten, was sie bedeuten.")}\n${B("PATTERN", "WHAT: nennt die Rechnung statt der Bedeutung", "ASK: verlange die Bedeutung", "CONCEPTS: C1", "EVIDENCE:", "A1: „Wurzel aus der Varianz“")}`],
  author_follow: [{ studyDay: "2026-11-10", picks: [] }, ["QUESTION"], B("QUESTION", "PICK: Q1", "NEEDS: F1", "SKIP: -", "TEXT: Du hast „Wurzel aus der Varianz“ geschrieben. Was sagt der Wert über die Daten?")],
};
/** A claimed task as a parse reads it. */
const task = (role: string, input: Record<string, unknown> = {}) => ({ id: `T-${role}`, runId: "R1", key: `${role}:1`, role, input, status: "running" }) as unknown as TaskRecord;

async function run(W: Awaited<ReturnType<typeof openWorld>>) {
  const { prisma } = W;
  const [{ TEAM_REPLY_MAX_CHARS: CAP, parseCapped }, { TEAM_ROLES }, { TEAM_ROLE_MODULES }, { PROCEDURE_REPLY_MAX }, { INTEGRATOR_REPLY_MAX }, { REVISER_REPLY_MAX },
    { runDrainSlice, lanesFor }, { createRun }, { fetchDayPlan, buildPlanInput }, { loadPlanData }, { berlinDateOfDay: at, studyDayNumber },
    { dayOfIso, isoOfDay }, { berlinClock }, { recordAttempt, landGrade, attemptViews }, { endRunde }, { dueOn }, { fetchConceptDeck }, { TASK_OUTPUT_MAX_CHARS }] = await Promise.all([
    import("../src/lib/team/team-reply-cap"), import("../src/lib/concepts/concept-team-contract"), import("../src/lib/team/team-registry"),
    import("../src/lib/quiz/team-procedure-parse"), import("../src/lib/quiz/team-integrator-parse"), import("../src/lib/quiz/team-graph-parse"),
    import("../src/lib/team/team-drain"), import("../src/lib/concepts/concept-team-runs"),
    import("../src/lib/concepts/concept-plan-queries"), import("../src/lib/concepts/concept-plan-load"), import("../src/lib/concepts/concept-days"),
    import("../src/lib/concepts/concept-calendar"), import("../src/lib/concepts/concept-contract"), import("../src/lib/concepts/concept-attempts"), import("../src/lib/concepts/concept-runde-store"),
    import("../src/lib/concepts/concept-lecture-detail"), import("../src/lib/concepts/concept-queries"),
    import("../src/lib/concepts/concept-team-queue")]);
  const CUT = (n: number) => `reply cut at ${CAP} of ${n} characters`;
  const mod = (role: string) => TEAM_ROLE_MODULES[role as keyof typeof TEAM_ROLE_MODULES] as Module;

  // §1 the reply cap
  console.log("§1 the reply cap (P14 OPEN 11)");
  const caps = [PROCEDURE_REPLY_MAX, INTEGRATOR_REPLY_MAX, REVISER_REPLY_MAX];
  check(`the cap ${CAP} ≥ the role caps ${caps}; the table names every role`, CAP === 500_000 && caps.every((m) => CAP >= m) && js(Object.keys(ROLES).sort()) === js([...TEAM_ROLES].sort()));
  const eqRun = "=".repeat(FLOOD), fill = (s: string) => s.repeat(Math.ceil(FLOOD / s.length)).slice(0, FLOOD);
  const floodsOf = (labels: string[]): [string, string][] =>
    [["„=“ × 2M", eqRun], ...labels.flatMap((l): [string, string][] => [[`${l}_START + „=“`, `===${l}_START${eqRun}`.slice(0, FLOOD)], [`open ${l} blocks`, fill(`===${l}_START===\n`)]])];
  const slow: Record<string, number> = {}, bad: unknown[] = [];
  let worst = { at: "", ms: 0 };
  for (const role of TEAM_ROLES) {
    const [input, labels, reply] = ROLES[role], m = mod(role), t = task(role, input);
    for (const [name, raw] of floodsOf(labels)) {
      const t0 = performance.now(), r = parseCapped(m, raw, t), ms = performance.now() - t0;
      if (ms > worst.ms) worst = { at: `${role}, ${name}`, ms: Math.round(ms) };
      if (ms >= 2_000) slow[`${role} ${name}`] = Math.round(ms);
      if (raw.length !== FLOOD || !r.truncated || r.warnings[0] !== CUT(FLOOD) || r.warnings.some((w) => w.startsWith("parse threw"))) bad.push([role, name, r.warnings.slice(0, 2)]);
    }
    const normal = parseCapped(m, reply, t);
    if (!normal.ok || !isDeepStrictEqual(normal, m.parse(reply, t)) || normal.warnings.some((w) => w.startsWith("reply cut"))) bad.push([role, "normal", normal]);
  }
  console.log(`    (slowest: ${worst.at}, ${worst.ms} ms)`);
  check("every role's parse of each 2M-character flood: < 2 s, truncated, the cut warning first; a normal reply: its own result, ok",
    !Object.keys(slow).length && !bad.length, { slow, bad: bad.slice(0, 4) });
  const seen: number[] = [];
  const echo: Pick<Module, "parse"> = { parse: (raw) => { seen.push(raw.length); return { ok: true, value: raw.length, missingKeys: [], truncated: false, warnings: ["w"] }; } };
  const len = (n: number) => js(parseCapped(echo, "x".repeat(n), task("builder")));
  const own = (v: number, cut = false) => js({ ok: true, value: v, missingKeys: [], truncated: cut, warnings: cut ? [CUT(500_001), "w"] : ["w"] });
  check("499,999 and 500,000 characters: not cut; 500,001: 500,000 read, truncated, the cut warning first",
    len(499_999) === own(499_999) && len(500_000) === own(500_000) && len(500_001) === own(500_000, true) && js(seen) === js([499_999, 500_000, 500_000]));
  const miss = (e: unknown, raw = "kurz") => js(parseCapped({ parse: () => { throw e; } }, raw, task("builder")));
  const missed = (truncated: boolean, ...warnings: string[]) => js({ ok: false, value: null, missingKeys: [], truncated, warnings });
  check("a throwing parser: a total miss as before; on a cut reply also truncated, the cut warning first",
    miss(new Error("Varianz unlesbar")) === missed(false, "parse threw: Varianz unlesbar") && miss(new Error("s".repeat(900))) === missed(false, `parse threw: ${"s".repeat(500)}`)
    && miss("n = 0") === missed(false, "parse threw: n = 0") && miss(new Error("x"), eqRun) === missed(true, CUT(FLOOD), "parse threw: x"));
  const STORED = `stored reply cut at ${TASK_OUTPUT_MAX_CHARS} characters`;
  const kept = (n: number, parse: Pick<Module, "parse"> = echo) => js(parseCapped(parse, "x".repeat(n), task("builder"), TASK_OUTPUT_MAX_CHARS));
  check("a stored reply (P16 review): at the store's cut (200,000) truncated, that warning first; one shorter as it is; a longer one both cuts, in order; a throw keeps it",
    kept(200_000) === js({ ok: true, value: 200_000, missingKeys: [], truncated: true, warnings: [STORED, "w"] }) && kept(199_999) === own(199_999)
    && kept(500_001) === js({ ok: true, value: 500_000, missingKeys: [], truncated: true, warnings: [STORED, CUT(500_001), "w"] })
    && kept(200_000, { parse: () => { throw new Error("x"); } }) === missed(true, STORED, "parse threw: x"));
  const ownCut = (role: string, n: number, max: number) => {
    const r = parseCapped(mod(role), `${ROLES[role][2]}\n${"x".repeat(n)}`, task(role));
    return r.truncated && r.warnings.includes(`reply cut at ${max} characters`) && !r.warnings.some((w) => w.includes(" of "));
  };
  check("below the cap a role's own cap cuts (procedure 450k, reviser 150k): their warning, not ours", ownCut("author_procedure", 450_000, PROCEDURE_REPLY_MAX) && ownCut("reviser", 150_000, REVISER_REPLY_MAX));

  // §2 the executor
  console.log("§2 a flood reply through the drainer and executor");
  const reads: [string, number][] = [], order: string[] = [], big = `OK x\n${eqRun}`, clock = new ManualClock(Date.now());
  const synth: Module = {
    role: "builder",
    async compose(_c, t) { return { request: { contents: [{ role: "user", parts: [{ text: `KEY=${t.key}` }] }], config: { systemInstruction: "synthetic" } }, promptHash: "h" }; },
    parse(raw, t) { reads.push([t.key, raw.length]); return { ok: raw.startsWith("OK"), value: ["x"], missingKeys: [], truncated: false, warnings: [] }; },
    async reduce() { return { status: "done", followUps: [], warnings: [] }; },
  };
  const gen: TeamGenerate = async (call) => {
    const key = /KEY=([\w:]+)/.exec(js(call.request.contents))?.[1] ?? "";
    order.push(key);
    await clock.sleep(1_000);
    return { text: key === "b:flood" ? big : "OK x", served: { step: call.stepLabel, requested: call.model, served: call.model, provider: "abo", login: "L1" } };
  };
  const drain = (u: string) => drive(runDrainSlice(u, clock, gen, { registry: { ...TEAM_ROLE_MODULES, builder: synth }, benched: () => false, rekick: async () => false,
    lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }) }), clock);
  const u = await W.mkUser(), nt = (key: string, priority: number) => ({ key, role: "builder" as const, priorityClass: 1, priority, input: {} });
  const readOf = (k: string) => js(reads.filter((r) => r[0] === k)) === js([[k, CAP]]), warns = (r?: { warnings: string | null }) => JSON.parse(r?.warnings ?? "[]") as string[];
  const { run: r1 } = await createRun({ userId: u, kind: "upload", label: "VL 1" }, [nt("b:flood", 2), nt("b:after", 1)]);
  await drain(u);
  const rows = new Map((await prisma.conceptTask.findMany({ where: { runId: r1.id } })).map((r) => [r.key, r]));
  const flood = rows.get("b:flood"), after = rows.get("b:after"), warn = warns(flood);
  check("a flood reply: 500,000 parsed, done, the cut and „truncated“ in its warnings; the store keeps its 200,000",
    readOf("b:flood") && flood?.status === "done" && warn.includes(CUT(big.length)) && warn.includes("truncated") && flood?.output?.length === TASK_OUTPUT_MAX_CHARS, [flood?.status, warn]);
  check("…the lane survives: the next task runs after it, done", js(order) === js(["b:flood", "b:after"]) && after?.status === "done"
    && after.calls === 1 && flood?.calls === 1, [order, after?.status]);
  // a recovered task: its reply saved, nothing parsed
  const { run: r2 } = await createRun({ userId: u, kind: "upload", label: "VL 2" }, [nt("b:stored", 1)]);
  await prisma.conceptTask.updateMany({ where: { runId: r2.id }, data: { status: "reducing", output: big, parsed: null, drainerId: null, leaseUntil: null, attempts: 1, calls: 1 } });
  await drain(u);
  const stored = await prisma.conceptTask.findFirstOrThrow({ where: { runId: r2.id } });
  check("a stored flood reduces through the cap, no call: 500,000 parsed, done, the store's cut first, then the cap's", readOf("b:stored") && !order.includes("b:stored")
    && stored.status === "done" && js(warns(stored).slice(0, 2)) === js([STORED, CUT(big.length)]), [stored.status, stored.warnings]);
  // the store's own cut (P16 review): a stored reply of exactly TASK_OUTPUT_MAX_CHARS may have lost its tail there
  const { run: r3 } = await createRun({ userId: u, kind: "upload", label: "VL 3" }, [nt("b:atcut", 2), nt("b:below", 1)]);
  for (const [key, n] of [["b:atcut", TASK_OUTPUT_MAX_CHARS], ["b:below", TASK_OUTPUT_MAX_CHARS - 1]] as const) {
    await prisma.conceptTask.updateMany({ where: { runId: r3.id, key }, data: { status: "reducing", output: `OK x\n${"=".repeat(n - 5)}`, parsed: null, drainerId: null,
      leaseUntil: null, attempts: 1, calls: 1 } });
  }
  await drain(u);
  const cutRows = new Map((await prisma.conceptTask.findMany({ where: { runId: r3.id } })).map((r) => [r.key, r]));
  const atCut = cutRows.get("b:atcut"), below = cutRows.get("b:below");
  check("a recovered task whose stored reply is the store's 200,000: done, „stored reply cut“ first; one character shorter: done, no cut warned; no call",
    atCut?.status === "done" && warns(atCut)[0] === STORED && below?.status === "done" && !warns(below).some((w) => w.includes("cut"))
    && js(reads.filter((r) => r[0] === "b:atcut" || r[0] === "b:below").map((r) => r[1]).sort()) === js([TASK_OUTPUT_MAX_CHARS - 1, TASK_OUTPUT_MAX_CHARS])
    && !order.includes("b:atcut") && !order.includes("b:below"), [...cutRows.values()].map((r) => [r.key, r.status, r.warnings]));

  // §4 study-day dueness
  console.log("§4 due by study day (04:00 Berlin), across both DST nights");
  /** Berlin's wall clock hh:mm on calendar day `day`. */
  const wall = (day: number, hh: number, mm = 0) => {
    const t = +at(day) + (hh * 60 + mm) * 60_000;
    return new Date(t - (berlinClock(new Date(t)).hour - hh) * 3_600_000);
  };
  const M = { semester: 1, subjectMain: "Statistik I", moduleCode: "M24" };
  const TERMS = [["Standardfehler", "die Streuung des Mittelwerts"], ["Standardabweichung", "die Wurzel der Varianz"], ["Varianz", "die mittlere quadrierte Abweichung"]];
  let seq = 0;
  /** His team world: per term a reviewed fact unit dated `due[i]` (both dates) with its live reverse cue. */
  const world = async (D: number, due: number[]) => {
    const userId = await W.mkUser(), units: { key: string; itemId: string; rowId: string }[] = [];
    const l = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${++seq}`, ...M, title: "VL 2", lane: "team", createdAt: wall(D - 20, 10) } });
    for (const [i, d] of due.entries()) {
      const [subject, value] = TERMS[i], base = { userId, lectureId: l.id, ...M };
      const c = await prisma.concept.create({ data: { ...base, handle: `K${++seq}`, name: subject, rank: "A", card: "{}", lane: "team", cardKind: "Definition", tier: "T1" } });
      const f = await prisma.conceptFact.create({ data: { userId, lectureId: l.id, moduleCode: "M24", conceptId: c.id, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject, value,
        text: `${subject}: ${value}.`, anchor: `${subject} ist ${value}`, page: 3, status: "verified", verifiedBy: "pro" } });
      const row = await prisma.conceptMemory.create({ data: { ...base, conceptId: c.id, unitKind: "fact", unitId: f.id, tier: "T1", phase: "review", stability: 6, reps: 3,
        lastReviewAt: wall(D - 6, 10), ladderDueDate: at(d), nextReviewDate: at(d) } });
      const item = await prisma.conceptItem.create({ data: { ...base, conceptId: c.id, family: "reverse_cue", form: "reverse", lane: "breadth", status: "live", text: `Wie heißt ${value}?`,
        secret: js({ family: "reverse_cue", key: { label: subject, ownerId: f.id, slotType: "term", accept: [{ form: subject, origin: "key" }], pending: [] } }),
        targets: js({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }), dedupeKey: `q:${f.id}` } });
      units.push({ key: `fact:${f.id}`, itemId: item.id, rowId: row.id });
    }
    return { userId, units };
  };
  /** One unit in the day plan at `now`. */
  const look = async (userId: string, key: string, now: Date) => {
    const [plan, build, data] = [await fetchDayPlan(userId, now), await buildPlanInput(userId, now), await loadPlanData(userId, now, studyDayNumber(now))];
    const i = plan.plan.planned.findIndex((x) => x.key === key), cand = build.input.candidates.find((x) => x.key === key);
    return { today: plan.day, planned: i >= 0 ? plan.plan.planned[i].kind : null, place: i, of: plan.plan.planned.length, first: plan.rounds[0]?.items[0]?.key === key,
      dropped: plan.plan.dropped.some((x) => x.key === key), dueDay: cand?.dueDay ?? null, overdue: cand?.overdueStudyDays ?? null, hc: cand?.highConfidenceError ?? null,
      open: data.open.has(key), runden: plan.view?.runden.filter((r) => r.state === "planned").length ?? 0 };
  };
  const CASES: [string, number][] = [["Tue 2026-11-03", dayOfIso("2026-11-03")], ["Sat 2026-10-24 (DST ends)", dayOfIso("2026-10-24")], ["Sat 2027-03-27 (DST starts)", dayOfIso("2027-03-27")]];
  // the counter-case: a ladder account
  const ladder = (await prisma.user.create({ data: { email: "ladder-due@example.test" } })).id;
  await prisma.appConfig.create({ data: { userId: ladder, conceptsOverride: true, conceptEngine: "ladder", language: "german" } });
  const lecL = await prisma.conceptLecture.create({ data: { userId: ladder, uploadId: "up-ladder", ...M, title: "Lagemaße", status: "ready", createdAt: wall(CASES[1][1] - 30, 10) } });
  for (const [i, [, D]] of CASES.entries()) {
    const c = await prisma.concept.create({ data: { userId: ladder, lectureId: lecL.id, ...M, handle: `L${i}`, name: `Lagemaß ${i}`, rank: "A", kind: "Definition",
      tracked: true, trackedReason: "rank", level: 2, ladderDueDate: at(D + 1), nextReviewDate: at(D + 1), card: js({ v: 1, definition: "Ein Lagemaß." }) } });
    await prisma.conceptQuestion.create({ data: { userId: ladder, conceptId: c.id, lectureId: lecL.id, cycle: 1, level: 2, operation: "explanation", text: "Erkläre es.", expected: js(["die Mitte"]) } });
  }
  const instants = CASES.flatMap(([, D]) => [wall(D + 1, 0, 30), wall(D + 1, 3, 59), wall(D + 1, 4)]);
  if (!instants.every((t, i) => berlinClock(t).hour === [0, 3, 4][i % 3] && t.getUTCMinutes() === [30, 59, 0][i % 3])) throw new Error("wall clock");
  const decks = () => Promise.all(instants.map(async (t) => js(await fetchConceptDeck(ladder, t))));
  await decks();   // heals first
  const ladderBefore = await decks();

  for (const [name, D] of CASES) {
    const [t2350, t0030, t0359, t0400] = [wall(D, 23, 50), wall(D + 1, 0, 30), wall(D + 1, 3, 59), wall(D + 1, 4)];
    // (a) a quick item answered confidently wrong at 23:50 of D; its Runde ends, the criterion open
    const A = await world(D, [D, D + 1, D + 1]), [rel, next] = A.units, pre = await look(A.userId, rel.key, t2350);
    const runde = await prisma.conceptRunde.create({ data: { userId: A.userId, key: `due-${++seq}`, mode: "study", semester: 1, subjectMain: M.subjectMain, studyDay: D, startedAt: t2350,
      items: js([{ itemId: rel.itemId, unitKind: "fact", unitId: rel.key.slice(5), planKind: "review", criterion: 1, formKey: "reverse", minutes: 0.5, exp: 1 }]), queue: js([rel.itemId]) } });
    const res = await recordAttempt(A.userId, runde.id, { itemId: rel.itemId, clientAttemptId: `due-${++seq}`, text: "Standardabweichung", confidence: null, guessed: false, dontKnow: false,
      answerMs: 20_000 }, t2350);
    const id = res.ok ? res.response.attempt.id : "-";   // [owner, 2026-10-23] a key is the AI's: its „falsch“ lands as the reducer lands it
    await prisma.conceptAttempt.updateMany({ where: { id, status: "pending" }, data: { status: "graded", grader: "micro", verdict: "wrong", gradedAt: t2350 } });
    await landGrade(A.userId, id);
    await endRunde(A.userId, runde.id, wall(D, 23, 55));
    const row = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: rel.rowId } });
    // D6: the screen no longer says „kommt morgen zuerst“; the answer's view carries the confident error, the dates move it
    const flagged = res.ok ? (await attemptViews(A.userId, [id], t2350))[0]?.confidentError : null;
    const [a0030, a0359, a0400, n0030, n0400] = [await look(A.userId, rel.key, t0030), await look(A.userId, rel.key, t0359), await look(A.userId, rel.key, t0400),
      await look(A.userId, next.key, t0030), await look(A.userId, next.key, t0400)];
    check(`${name} (a): wrong at 23:50 → confident error (first thing tomorrow), relearn dated D+1`,
      pre.today === D && pre.planned === "review" && (flagged === "checking" || flagged === "confirmed") && row.highConfError && row.phase === "relearn"
      && +row.ladderDueDate! === +at(D + 1) && +row.nextReviewDate! === +at(D + 1), [pre.planned, flagged, row.phase, row.nextReviewDate]);
    check(`${name} (a): 00:30, 03:59 (still D): relearn again by the in-session reopen, not by its date`,
      [a0030, a0359].every((x) => x.today === D && x.planned === "relearn" && x.open && x.dueDay === D + 1 && x.overdue === 0), [a0030, a0359]);
    check(`${name} (a): …a neighbour dated D+1 is not; 04:00: due by its date, relearn, first`,
      n0030.planned === null && n0030.dueDay === null && a0400.today === D + 1 && a0400.planned === "relearn" && !a0400.open && a0400.dueDay === D + 1
      && a0400.overdue === 0 && a0400.hc === true && a0400.place === 0 && a0400.first && n0400.planned === "review", { n0030, a0400, n0400 });
    console.log(`    (${name}: at 04:00 the relearn is ${a0400.place + 1} of ${a0400.of}, first in its Runde: ${a0400.first})`);
    // (b) dated D+1, no answer on D
    const Bw = await world(D, [D + 1]), [only] = Bw.units, bRow = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: only.rowId } });
    const [b0030, b0359, b0400] = [await look(Bw.userId, only.key, t0030), await look(Bw.userId, only.key, t0359), await look(Bw.userId, only.key, t0400)];
    check(`${name} (b): dated D+1, no answer: before 04:00 neither planned nor due; 04:00 a review`,
      [b0030, b0359].every((x) => x.today === D && x.planned === null && !x.dropped && x.dueDay === null && x.runden === 0) && !dueOn(bRow, D) && b0400.today === D + 1
      && b0400.planned === "review" && b0400.dueDay === D + 1 && b0400.overdue === 0 && b0400.runden === 1 && dueOn(bRow, D + 1), [b0030, b0359, b0400]);
  }
  const ladderAfter = await decks(), parsed = ladderAfter.map((s) => JSON.parse(s) as { today: string; rounds: { questions: unknown[] }[] });
  const asked = (i: number) => parsed[i].rounds.reduce((k, r) => k + r.questions.length, 0), dueAt = (t: Date) => CASES.filter(([, D]) => D + 1 <= studyDayNumber(t)).length;
  check("counter-case: the ladder deck byte-identical before and after; due by study day",
    ladderAfter.every((s, i) => s === ladderBefore[i]) && parsed.every((d, i) => d.today === isoOfDay(studyDayNumber(instants[i])) && asked(i) === dueAt(instants[i])),
    parsed.map((d, i) => [d.today, asked(i), dueAt(instants[i])]));
}

async function main() {
  const W = await openWorld("team-exec-p16");
  try {
    await run(W);
  } finally {
    await W.prisma.$disconnect().catch(() => {});
    W.close();
  }
  if (failures) {
    console.error(`\n${failures} teamdrain P16 check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamdrain P16 checks passed.");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
