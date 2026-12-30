// @suite conceptgraphdb
/**
 * [owner, 2026-10-20] The app with the graph's visible half switched off (`src/lib/concepts/concept-policy.ts ›
 * CONCEPT_POLICY.connections.on` false): no merge taps, no card „Verwechslungsgefahr“ list, no graph route, no week run and
 * no „Verknüpfungsfragen“ in the plan — and the night merges certain repeats itself (`concept-merge-auto.ts ›
 * autoMergeRepeats`). The other graph suites pin the dormant feature with the switch on. A throwaway SQLite
 * (`tests/team-upload-harness.ts › openWorld`); no model call; statistics only.
 */
// SECTIONS (grep "    // §"): §1 certain repeats · §2 the night's merges · §3 what he no longer sees · §4 the gates by their text
import fs from "node:fs";
import type { Prisma } from "@prisma/client";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const SUBJ = "Statistik II";
const T0 = Date.parse("2026-11-02T09:00:00Z");
const at = (d: number) => new Date(T0 + d * 86_400_000);

async function main() {
  const W = await openWorld("concept-connections-off-test");
  const { prisma } = W;
  try {
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { autoMergeRepeats, certainRepeat, AUTO_MERGES_PER_NIGHT, RETRY_AFTER_DAYS, MAX_MERGE_RUNS } = await import("../src/lib/concepts/concept-merge-auto");
    const { dayTaps } = await import("../src/lib/concepts/concept-library-taps");
    const { fetchLectureDetail } = await import("../src/lib/concepts/concept-lecture-detail");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const Q = await import("../src/lib/concepts/concept-team-queue");
    const { planNightModule } = await import("../src/lib/team/team-night");
    check("the app ships with the graph's visible half off", CONCEPT_POLICY.connections.on === false);

    // §1 certain repeats
    console.log("§1 which two names are a certain repeat (a merge cannot be undone)");
    check("the same name once normalised, or one side adding only a capitals abbreviation: certain",
      certainRepeat("Standardabweichung", "standardabweichung") && certainRepeat("Standardabweichung (SD)", "Standardabweichung") && certainRepeat("Varianz", "Varianz (VAR)"));
    check("a symbol in brackets, two different abbreviations, another name or a missing one: never (the Reader's name key drops such brackets)",
      !certainRepeat("Effektstärke (d)", "Effektstärke (η²)") && !certainRepeat("Varianz (s²)", "Varianz (σ²)") && !certainRepeat("Regression (OLS)", "Regression (ML)")
      && !certainRepeat("Varianz", "Varianz (Stichprobe)") && !certainRepeat("Median", "Zentralwert") && !certainRepeat(undefined, "Streuung"));

    // §2 the night's merges
    console.log("§2 the night merges certain repeats, nothing else");
    const world = async (tag: string) => {
      const u = await W.mkUser();
      for (const [id, d, title] of [[`${tag}1`, 0, "Streuungsmaße"], [`${tag}2`, 7, "Wiederholung"]] as const) {
        await prisma.conceptLecture.create({ data: { id, userId: u, uploadId: `up-${id}`, semester: 1, subjectMain: SUBJ, moduleCode: "M5", title, lane: "team", status: "ready", buildState: "ready", createdAt: at(d) } });
      }
      const unit = (id: string, second: boolean, name: string) => prisma.concept.create({ data: {
        id, userId: u, lectureId: `${tag}${second ? 2 : 1}`, handle: id, name, semester: 1, subjectMain: SUBJ, moduleCode: "M5", rank: "A", card: "{}", lane: "team",
        cardKind: "Definition", buildState: "built", cardRev: 1, createdAt: at(second ? 7 : 0) } });
      type EX = Partial<Prisma.ConceptEdgeUncheckedCreateInput>;
      const edge = (id: string, fromId: string, toId: string, type: string, o: EX = {}) => prisma.conceptEdge.create({ data: {
        id, userId: u, fromId, toId, type, status: "proposed", basis: "reasoning", origin: "linker", fromModule: "M5", toModule: "M5", createdAt: at(8), ...o } });
      const pair = async (id: string, older: string, newer: string, o: EX = {}, type = "SAME_AS") => {
        await unit(`${id}-a`, false, older); await unit(`${id}-b`, true, newer); return edge(id, `${id}-b`, `${id}-a`, type, o);
      };
      const status = async () => Object.fromEntries((await prisma.conceptEdge.findMany({ where: { userId: u }, select: { id: true, status: true } })).map((e) => [e.id, e.status]));
      return { u, pair, status };
    };
    const A = await world("A");
    await A.pair("e-code", "Varianz", "Varianz", { basis: "name", origin: "code" });
    await A.pair("e-abbr", "Standardabweichung", "Standardabweichung (SD)");
    await A.pair("e-sym", "Effektstärke (d)", "Effektstärke (η²)", { basis: "name", origin: "code" });
    await A.pair("e-legacy", "Standardabweichung", "Streuung", { basis: "name", origin: "legacy" });
    await A.pair("e-ext", "Mittelwert", "Mittelwert", {}, "EXTENDS");
    const merged = await autoMergeRepeats(A.u, at(9));
    const mergeRuns = await prisma.conceptRun.findMany({ where: { userId: A.u, kind: "merge" }, select: { periodKey: true } });
    check("the same name (Reader) and the name plus „(SD)“ (Linker) are accepted, each with its merge run (the tap's path)",
      merged === 2 && (await A.status())["e-code"] === "accepted" && (await A.status())["e-abbr"] === "accepted" && mergeRuns.length === 2
      && mergeRuns.every((r) => /^merge:e-(code|abbr):1$/.test(r.periodKey ?? "")), [merged, await A.status(), mergeRuns]);
    check("…a code edge between „Effektstärke (d)“ and „(η²)“, a v1 legacy edge between two names and an EXTENDS stay proposed: no merge, no call",
      (await A.status())["e-sym"] === "proposed" && (await A.status())["e-legacy"] === "proposed" && (await A.status())["e-ext"] === "proposed");
    check("a second night starts nothing again (accepted is accepted)", (await autoMergeRepeats(A.u, at(10))) === 0 && (await prisma.conceptRun.count({ where: { userId: A.u, kind: "merge" } })) === 2);

    // a merge that ended unapplied comes back proposed (`retryMerges`): once more after RETRY_AFTER_DAYS, never past MAX_MERGE_RUNS runs
    const R = await world("R");
    const run = (edgeId: string, n: number, d: number) => prisma.conceptRun.create({ data: { userId: R.u, kind: "merge", periodKey: `merge:${edgeId}:${n}`, status: "degraded",
      label: "Zusammenführen", priorityClass: 1, callCap: 4, createdAt: at(d) } });
    await R.pair("r-fresh", "Median", "Median", { origin: "code", basis: "name" }); await run("r-fresh", 1, 9); await run("r-fresh", 2, 10);
    await R.pair("r-old", "Modus", "Modus", { origin: "code", basis: "name" }); await run("r-old", 1, 0); await run("r-old", 2, 1);
    await R.pair("r-done", "Spannweite", "Spannweite", { origin: "code", basis: "name" });
    for (let n = 1; n <= MAX_MERGE_RUNS; n++) await run("r-done", n, n - 20);
    const retried = await autoMergeRepeats(R.u, at(11));
    check(`after two failed runs: taken again only after ${RETRY_AFTER_DAYS} days, never after ${MAX_MERGE_RUNS} runs`,
      retried === 1 && (await R.status())["r-old"] === "accepted" && (await R.status())["r-fresh"] === "proposed" && (await R.status())["r-done"] === "proposed", [retried, await R.status()]);

    // the night's cap, through plan_night itself
    const C = await world("C");
    for (const name of ["Varianz", "Median", "Modus", "Spannweite", "Quartil"]) await C.pair(`c-${name}`, name, name, { origin: "code", basis: "name" });
    const nightOf = async (userId: string, now: Date) => {
      const night = await runs.ensureNightRun(userId, now.toISOString().slice(0, 10), now, now);
      const row = await prisma.conceptTask.findFirstOrThrow({ where: { runId: night.id, key: "plan_night" } });
      const r = (await runs.readRun(night.id))!;
      return planNightModule.run({ userId, language: r.language, now, run: r, served: null, taskId: row.id, warn: () => {} }, (await Q.readTask(row.id)) as never);
    };
    const n1 = await nightOf(C.u, at(9));
    const accepted = async () => Object.values(await C.status()).filter((x) => x === "accepted").length;
    const firstNight = await accepted();
    const n2 = await nightOf(C.u, at(10));
    check(`plan_night with the graph off merges at most ${AUTO_MERGES_PER_NIGHT} a night (commits.autoMerged), the fifth the next night`,
      AUTO_MERGES_PER_NIGHT === 4 && n1.commits?.autoMerged === 4 && firstNight === 4 && n2.commits?.autoMerged === 1 && (await accepted()) === 5, [n1.commits?.autoMerged, firstNight, n2.commits?.autoMerged]);

    // §3 what he no longer sees
    console.log("§3 no merge line, no „Verwechslungsgefahr“ list");
    const B = await W.mkUser();
    for (const [id, d] of [["B1", 0], ["B2", 7]] as const) {
      await prisma.conceptLecture.create({ data: { id, userId: B, uploadId: `up-${id}`, semester: 1, subjectMain: SUBJ, moduleCode: "M5", title: id, lane: "team", status: "ready", buildState: "ready", createdAt: at(d) } });
    }
    for (const [id, lectureId, name] of [["bsd", "B1", "Standardabweichung"], ["bvar", "B1", "Varianz"], ["bsd2", "B2", "Streuung"]] as const) {
      await prisma.concept.create({ data: { id, userId: B, lectureId, handle: id, name, semester: 1, subjectMain: SUBJ, moduleCode: "M5", rank: "A", card: "{}", lane: "team",
        cardKind: "Definition", buildState: "built", cardRev: 1, createdAt: at(lectureId === "B1" ? 0 : 7) } });
    }
    await prisma.conceptEdge.create({ data: { id: "b-prop", userId: B, fromId: "bsd2", toId: "bsd", type: "SAME_AS", status: "proposed", basis: "reasoning", origin: "linker", fromModule: "M5", toModule: "M5" } });
    await prisma.conceptEdge.create({ data: { id: "b-conf", userId: B, fromId: "bsd", toId: "bvar", type: "CONFUSED_WITH", status: "active", basis: "source", origin: "linker",
      feature: "Wurzel aus der Varianz", fromModule: "M5", toModule: "M5" } });
    const taps = await dayTaps(B, studyDayNumber(at(9)));
    check("the day view offers no merge line and no „+k weitere“, though an offerable proposal waits", taps.merges.length === 0 && !("mergesMore" in taps), taps.merges);
    const detail = await fetchLectureDetail(B, "B1", at(9));
    check("a card lists no „Verwechslungsgefahr“ partner, though a CONFUSED_WITH edge is active (the prompts still read it)",
      !!detail && detail.concepts.length === 2 && detail.concepts.every((c) => c.partners.length === 0), detail?.concepts.map((c) => [c.name, c.partners]));

    const today = studyDayNumber(at(9));
    await prisma.conceptItem.create({ data: { userId: B, family: "integration", lane: "integration", form: "synthesis", status: "live", text: "Verknüpfe Varianz und Standardabweichung.",
      semester: 1, subjectMain: SUBJ, moduleCode: "M5", dedupeKey: "int:2026-W45:M5:1", expiresDay: today + 3, secret: "{}", targets: "{}", payload: "{}" } as never });
    check("the planner reads no „Verknüpfungsfrage“, though a live, unanswered one has not expired", (await loadPlanData(B, at(9), today)).integration.length === 0);

    // §4 the gates by their text
    console.log("§4 the route, the plan, the week run and the library read the switch");
    const read = (p: string) => fs.readFileSync(p, "utf8");
    check("GET and POST /api/concepts/graph answer 409 „engine“ while it is off", /if \(!CONCEPT_POLICY\.connections\.on\) return NextResponse\.json\(\{ error: "engine" \}, \{ status: 409 \}\)/
      .test(read("src/app/api/concepts/graph/route.ts")));
    check("the periodic runs make no week run and plan_week plans nothing while it is off (behaviour: tests/test-team-queue.ts §9)",
      // the rule's one home is concept-team-periods.ts › periodicRunsDue, which ensurePeriodicRuns and the tick gate both read
      /const due = periodicRunsDue\(/.test(read("src/lib/concepts/concept-team-runs.ts"))
      && /connectionsOn: boolean = CONCEPT_POLICY\.connections\.on\)[\s\S]*week: connectionsOn \? due\.week : null/.test(read("src/lib/concepts/concept-team-periods.ts"))
      && /if \(!CONCEPT_POLICY\.connections\.on\) return \{ status: "done", followUps: \[\]/.test(read("src/lib/team/team-week.ts")));
    check("the library offers no „Zusammenhänge“ section while it is off", /\.\.\.\(CONCEPT_POLICY\.connections\.on \? \{ graph: sectionOpen/.test(read("src/components/concepts/ConceptLibrary.tsx")));
  } finally {
    W.close();
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptgraphdb (test-concept-connections-off.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
