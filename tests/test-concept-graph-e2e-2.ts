// @suite conceptgraphdb
/**
 * P15 end to end, the week (§1–§3: `tests/test-concept-graph-e2e.ts`): a Saturday's `ensurePeriodicRuns` → `plan_week`
 * (`src/lib/team/team-week.ts`) → the cross linker → the integration author → the item check through `runDrainSlice` on the
 * real registry, scripted replies reading their keys off the request; then the planner's Saturdays, the mock pool, an answer
 * that moves the Kern's core row and never the depth dial, and the next week's expiry. A throwaway SQLite
 * (`tests/team-upload-harness.ts › openWorld`), a manual clock; statistics only.
 */
// SECTIONS (grep "  // §"): §4 the week
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { ManualClock, drive, openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = JSON.stringify;
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const SUBJ = "Statistik I";
const blk = (name: string, ...lines: string[]) => [`===${name}_START===`, ...lines, `===${name}_END===`].join("\n");
/** A request's call-local keys by their line's text, as a model reads them. */
const keysOf = (text: string, re: RegExp) => new Map([...text.matchAll(re)].map((m) => [m[2].trim(), m[1]]));

// [type, facet, value, text]
type F4 = [string, string, string, string];
const SD: F4 = ["definition", "definition", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz."];
// The week's module: Varianz and Standardabweichung (VL 1), the Kern t-Test (VL 2); Effektstärke d in Statistik II.
const VAR: F4[] = [["definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."],
  ["property", "properties", "quadrierte Einheit", "Die Varianz hat die quadrierte Einheit der Messwerte."]];
const TT: F4[] = [["definition", "definition", "Mittelwerte zweier Gruppen", "Der t-Test für unabhängige Stichproben vergleicht die Mittelwerte zweier Gruppen."],
  ["property", "purpose", "zufällig", "Er prüft, ob ein Mittelwertsunterschied zufällig entstanden sein kann."]];
const ES: F4[] = [["definition", "definition", "Unterschied in Standardabweichungen", "Die Effektstärke d drückt einen Mittelwertsunterschied in Standardabweichungen aus."],
  ["result", "example", "d = 0,08", "In einer Studie mit 2000 Personen war der Unterschied signifikant, aber d betrug nur 0,08."]];

/** The week's replies from their requests: the cross linker's RIVAL_OF, a duel deciding by the verified result and a case, a passing check. */
function weekReply(role: string, text: string): string {
  if (role === "linker") {
    const k = keysOf(text, /NODE: ([NC]\d+)\s*(?:\n|\|\s*)NAME: ([^\n|]+)/g);
    return [blk("EDGE", `FROM: ${k.get("t-Test für unabhängige Stichproben")}`, `TO: ${k.get("Effektstärke d")}`, "TYPE: RIVAL_OF", "BASIS: reasoning", "FEATURE: -", "PREDICTION: -",
      "FACTS: -", "WHY: Signifikanz und Effektstärke beurteilen denselben Unterschied verschieden."), blk("SUMMARY", "EDGES: 1")].join("\n");
  }
  if (role === "item_check") {
    return [...text.matchAll(/===CHECK_START===\nITEM: (\S+)/g)].map((m) => blk("RESULT", `ITEM: ${m[1]}`, "ANSWER: Beides stimmt, je nach Einheit.", "VERDICT: -", "USES: -",
      "OPERATION: transfer", "LEAK: no", "COMPOUND: no", "OFF_CONTEXT: no", "AMBIGUOUS: no")).join("\n");
  }
  if (role !== "author_integration") return "";
  const n = keysOf(text, /^(N\d+): (.+?) · KIND/gm), f = keysOf(text, /^- (F\d+) \[\w+\]: (.+)$/gm), F = (x: F4) => f.get(x[3]);
  const pair = (a: string, b: string) => [...text.matchAll(/^(P\d+): A = (N\d+) .*? · B = (N\d+) /gm)].find((m) => [m[2], m[3]].sort().join() === [n.get(a), n.get(b)].sort().join());
  const item = (form: string, p: RegExpMatchArray | undefined, txt: string, el: string[], deciding = "-") => blk("ITEM", `FORM: ${form}`, `PAIR: ${p?.[1]}`,
    `NODES: ${p?.[2]}, ${p?.[3]}`, `TEXT: ${txt}`, "ELEMENTS:", ...el, `DECIDING: ${deciding}`, "RUBRIC: -", "MINUTES: 8");
  return [item("duel", pair("t-Test für unabhängige Stichproben", "Effektstärke d"),
    "Eine Studie mit 2000 Personen meldet einen signifikanten Unterschied. Welcher Befund entscheidet, ob er praktisch bedeutsam ist?",
    [`- E1 [${F(TT[0])}] core: Mittelwerte zweier Gruppen`, `- E2 [${F(ES[0])}] core: in Standardabweichungen`, `- E3 [${F(ES[1])}] core: signifikant, aber winzig`], F(ES[1])),
  item("case", pair("Standardabweichung", "Varianz"), "Zwei Teams berichten für dieselben Messwerte die Streuung 16 und 4. Wie können beide Angaben stimmen?",
    [`- E1 [${F(SD)}] core: Wurzel aus der Varianz`, `- E2 [${F(VAR[0])}] core: quadrierte Abweichungen`, `- E3 [${F(VAR[1])}] detail: quadrierte Einheit`])].join("\n");
}

async function main() {
  const W = await openWorld("concept-graph-e2e-2");
  const { prisma, mkUser } = W;
  try {
    // [owner, 2026-10-20] the graph's visible half is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [runs, { planWeekModule }, { runDrainSlice, lanesFor }, { TEAM_ROLE_MODULES }, { ROLE_STATIC, TEAM_ROLES }, { moduleCodeOf }, { dayOfIso }, { berlinDateOfDay, berlinDayNumber },
      { fetchDayPlan }, { assembleMock }, { emitSignal }] = await Promise.all([
      import("../src/lib/concepts/concept-team-runs"), import("../src/lib/team/team-week"), import("../src/lib/team/team-drain"), import("../src/lib/team/team-registry"),
      import("../src/lib/concepts/concept-team-contract"), import("../src/lib/concepts/concept-facts"), import("../src/lib/concepts/concept-calendar"), import("../src/lib/concepts/concept-days"),
      import("../src/lib/concepts/concept-plan-queries"), import("../src/lib/concepts/concept-mock-blueprint"), import("../src/lib/concepts/concept-attempt-grade")]);
    const CODE = moduleCodeOf(SUBJ);
    const at = (day: number, hours = 10) => new Date(berlinDateOfDay(day).getTime() + hours * 3_600_000);
    const SAT = dayOfIso("2026-09-19");
    const ROLE_OF = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    const DRAIN = {
      registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
      modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
    };
    /** One drain of his ready tasks on its own clock (each its own hour: the login paces per hour); the calls by role. */
    const drain = async (u: string, start: Date, reply: (role: string, text: string) => string) => {
      const clock = new ManualClock(start.getTime()), calls: string[] = [];
      const gen: TeamGenerate = async (call) => {
        const role = ROLE_OF.get(call.stepLabel) ?? "?";
        calls.push(role);
        await clock.sleep(20_000);
        return { text: reply(role, call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n")), served: null };
      };
      await drive(runDrainSlice(u, clock, gen, DRAIN), clock);
      return calls;
    };
    const team = async () => {
      const u = await mkUser();
      await prisma.appConfig.update({ where: { userId: u }, data: { conceptsOverride: true } });
      return u;
    };
    let seq = 0;
    const lecture = (u: string, title: string, day: number, subjectMain = SUBJ) => prisma.conceptLecture.create({ data: {
      userId: u, uploadId: `up-${++seq}`, semester: 1, subjectMain, moduleCode: moduleCodeOf(subjectMain), title, lane: "team", status: "ready", buildState: "ready", createdAt: at(day) } });
    type Lec = Awaited<ReturnType<typeof lecture>>;
    /** A team concept with its verified facts on pages 2…, built at rev 1 when `built`. */
    const concept = async (u: string, l: Lec, name: string, cardKind: string, facts: F4[], x: { kern?: boolean; built?: boolean } = {}) => {
      const c = await prisma.concept.create({ data: { userId: u, lectureId: l.id, semester: 1, subjectMain: l.subjectMain, moduleCode: l.moduleCode, handle: `K${++seq}`, name, rank: "A",
        card: "{}", lane: "team", cardKind, tier: "T1", kern: !!x.kern, ...(x.built ? { buildState: "built", cardRev: 1 } : {}), createdAt: l.createdAt } });
      const f = [];
      for (const [i, [type, facet, value, text]] of facts.entries()) {
        f.push(await prisma.conceptFact.create({ data: { userId: u, conceptId: c.id, lectureId: l.id, moduleCode: l.moduleCode, handle: `F${i + 2}`, ordinal: i + 2, type, facet, tier: "T1",
          subject: name, relation: "ist", value, text, anchor: text, page: i + 2, status: "verified", verifiedBy: "pro" } }));
      }
      return { c, f };
    };

    // §4 the week
    console.log("§4 the week: plan_week → cross linker → integration author → item check → his Saturdays");
    const U = await team();
    const [V1, V2, X1] = [await lecture(U, "VL 1", SAT - 30), await lecture(U, "VL 2", SAT - 20), await lecture(U, "VL 1", SAT - 25, "Statistik II")];
    const varianz = (await concept(U, V1, "Varianz", "Definition", VAR, { built: true })).c, sd = (await concept(U, V1, "Standardabweichung", "Definition", [SD], { built: true })).c;
    const tt = (await concept(U, V2, "t-Test für unabhängige Stichproben", "Method", TT, { built: true, kern: true })).c;
    const es = await concept(U, X1, "Effektstärke d", "Method", ES, { built: true });
    await prisma.conceptEdge.create({ data: { userId: U, fromId: sd.id, toId: varianz.id, type: "DEPENDS_ON", basis: "source", fromModule: CODE, toModule: CODE, status: "active", origin: "linker" } });
    await prisma.conceptMemory.create({ data: { userId: U, conceptId: tt.id, lectureId: V2.id, semester: 1, subjectMain: SUBJ, moduleCode: CODE, unitKind: "core", unitId: tt.id, tier: "T1",
      phase: "review", stability: 5, reps: 2, lastReviewAt: at(SAT - 5), ladderDueDate: at(SAT + 9, 4), nextReviewDate: at(SAT + 9, 4) } });
    const periodic = await runs.ensurePeriodicRuns(U, at(SAT, 10));
    const wc = await drain(U, at(SAT, 10), weekReply);
    const items = await prisma.conceptItem.findMany({ where: { userId: U, family: "integration" }, orderBy: { dedupeKey: "asc" } });
    const cross = await prisma.conceptEdge.findFirst({ where: { userId: U, type: "RIVAL_OF" } });
    check("Saturday: week run → plan_week → link:cross → author_integration → item_check; the cross edge active",
      periodic.week === "week:2026-W38" && !periodic.nights.length && eq(wc, ["linker", "author_integration", "item_check"]) && cross?.status === "active"
      && [cross.fromModule, cross.toModule].sort().join() === [CODE, moduleCodeOf("Statistik II")].sort().join() && cross.sourceLectureId === null, [periodic, wc]);
    const [duel, kase] = items;
    check("a live duel (deciding: the verified result) and case; never holdout, no concept, kept a week",
      eq(items.map((i) => [i.dedupeKey, i.form, i.status]), [[`int:2026-W38:${CODE}:1`, "duel", "live"], [`int:2026-W38:${CODE}:2`, "case", "live"]])
      && items.every((i) => !i.holdout && i.conceptId === null && i.expiresDay === SAT + 7) && JSON.parse(duel.secret).deciding === es.f[1].id
      && eq(JSON.parse(duel.targets).cores, [tt.id]) && eq(JSON.parse(kase.targets).cores, []), items.map((i) => [i.form, i.status]));
    const planned = async (day: number) => (await fetchDayPlan(U, at(day, 12), { view: false })).plan.planned.filter((p) => p.kind === "integration").map((p) => p.key).sort();
    const both = [duel, kase].map((i) => `integration:${i.id}`).sort();
    check("planned that Saturday (kind integration), not the Friday, again the next Saturday",
      eq(await planned(SAT), both) && eq(await planned(SAT + 6), []) && eq(await planned(SAT + 7), both), [await planned(SAT), await planned(SAT + 6)]);
    const exam = await prisma.exam.create({ data: { userId: U, semester: 1, subjectMain: SUBJ, date: berlinDateOfDay(SAT + 40) } });
    const profile = await prisma.conceptModuleProfile.create({ data: { userId: U, semester: 1, subjectMain: SUBJ, moduleCode: CODE, examId: exam.id, formatMix: js({ case: 100 }), durationMin: 15,
      confirmedAt: at(SAT - 1) } });
    const mock = await prisma.conceptMock.create({ data: { userId: U, semester: 1, subjectMain: SUBJ, moduleCode: CODE, examId: exam.id, plannedDay: berlinDateOfDay(SAT + 33), durationMin: 15 } });
    const bp = await assembleMock(U, mock.id, at(SAT, 13));
    const live = await prisma.conceptItem.findMany({ where: { id: { in: [duel.id, kase.id] } } });
    check("a mock blueprint never takes them (K-I1)",
      !!bp && bp.blueprint.slots.length > 0 && bp.blueprint.slots.every((s) => s.itemId !== duel.id && s.itemId !== kase.id) && live.every((i) => i.status === "live" && !i.holdout), bp?.blueprint.slots);
    await prisma.conceptMock.delete({ where: { id: mock.id } });
    await prisma.conceptModuleProfile.delete({ where: { id: profile.id } });
    await prisma.exam.delete({ where: { id: exam.id } });

    const dial = async () => { const c = await prisma.concept.findUniqueOrThrow({ where: { id: tt.id } }); return js([c.depth, c.depthPasses, c.depthLastPassAt, c.version]); };
    const dialBefore = await dial();
    const att = await prisma.conceptAttempt.create({ data: { userId: U, itemId: duel.id, clientAttemptId: "c-duel", rundeId: "r-sat2", mode: "practice", climbContext: "spaced", status: "graded",
      grader: "deep", verdict: "pass", recall: 2, mastery: 80, confidence: "sure", studyDay: SAT + 7, submittedAt: at(SAT + 7, 11) } });
    const sig = await emitSignal(U, att.id);
    const row = await prisma.conceptMemory.findFirstOrThrow({ where: { userId: U, unitKind: "core", unitId: tt.id } });
    check("an answer moves its Kern's core row, never the depth dial",
      !!sig?.applied && row.reps === 3 && berlinDayNumber(row.lastReviewAt!) === SAT + 7 && !!row.ladderDueDate && !!row.nextReviewDate && (await dial()) === dialBefore, [sig, row.reps]);
    const ctx = { userId: U, language: "german" as const, now: at(SAT + 14, 3), run: { id: "run-w40", kind: "week" } as never, served: null, taskId: "pw", warn: () => {} };
    const w40 = await planWeekModule.run(ctx, { input: { week: "2026-W40" } } as never);
    const after = new Map((await prisma.conceptItem.findMany({ where: { id: { in: [duel.id, kase.id] } } })).map((i) => [i.id, i]));
    check("the Saturday after: plan_week retires the unanswered one, the answered stays; none planned",
      w40.status === "done" && after.get(kase.id)?.status === "retired" && after.get(kase.id)?.rejectReason === "integration_expired" && after.get(duel.id)?.status === "live"
      && eq(await planned(SAT + 14), []), [w40.commits, [...after.values()].map((i) => [i.form, i.status])]);
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (tests/test-concept-graph-e2e-2.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
