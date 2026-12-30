// @suite conceptgraphdb
// P15 review fixes, part 1 — the merge store, the day's merge lines, the week and the integrator's duel rule on a
// throwaway SQLite (tests/team-upload-harness.ts › openWorld; no model call). Statistics only („Statistik I“).
// SECTIONS (grep "  // §"): §1 Kein Zusammenhang on a proposal · §2 Getrennt lassen keeps the pair apart · §3 the cross
// linker · §4 run numbers · §5 „+{k} weitere“ · §6 plan_week: one concept · §7 the duel
import type { ReduceContext, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { LinkerTaskInput } from "../src/lib/quiz/team-knowledge-io";
import type { LinkerReply } from "../src/lib/quiz/team-knowledge-parse";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);

async function main() {
  const W = await openWorld("concept-graph-db-7");
  const { prisma } = W;
  try {
    // [owner, 2026-10-20] the day view's merge lines are off in the app (`CONCEPT_POLICY.connections`); pinned here as they come back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [S, V, { dayTaps }, G, { validateEdges }, { proposeLegacySameAs }, { createRun }, { readTask }, { TEAM_ROLE_MODULES }, { planWeekModule },
      { saturdayOfWeek, integrationForms }, { dayOfIso }, { berlinDateOfDay }, { CONCEPT_INTEGRATOR }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-graph-view"), import("../src/lib/concepts/concept-library-taps"),
      import("../src/lib/concepts/concept-graph-store"), import("../src/lib/concepts/concept-graph"), import("../src/lib/concepts/concept-adopt"),
      import("../src/lib/concepts/concept-team-runs"), import("../src/lib/concepts/concept-team-queue"), import("../src/lib/team/team-registry"),
      import("../src/lib/team/team-week"), import("../src/lib/concepts/concept-integration"), import("../src/lib/concepts/concept-calendar"),
      import("../src/lib/concepts/concept-days"), import("../src/lib/prompts/quiz-concept-integrator.prompt")]);
    type Mod = { semester: number; subjectMain: string; moduleCode: string };
    const M1: Mod = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" }, M2: Mod = { semester: 2, subjectMain: "Statistik II", moduleCode: "statistik-ii" };
    let seq = 0;
    const day = (n: number) => new Date(Date.UTC(2026, 8, n, 8));
    const lecture = (u: string, title: string, d: number, m: Mod = M1, extra: object = {}) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...m, title, lane: "team", buildState: "ready", createdAt: day(d), ...extra } });
    const concept = (u: string, l: { id: string } & Mod, name: string, extra: object = {}) => prisma.concept.create({
      data: { userId: u, lectureId: l.id, semester: l.semester, subjectMain: l.subjectMain, moduleCode: l.moduleCode, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team",
        cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built", ...extra },
    });
    const edge = (u: string, from: { id: string; moduleCode: string }, to: { id: string; moduleCode: string }, type = "SAME_AS", status = "proposed", extra: object = {}) =>
      prisma.conceptEdge.create({ data: { userId: u, fromId: from.id, toId: to.id, type, basis: "name", origin: "linker", status, fromModule: from.moduleCode, toModule: to.moduleCode, ...extra } });
    const edgeOf = (id: string) => prisma.conceptEdge.findUniqueOrThrow({ where: { id } });
    /** VL 2 and the later VL 5 of a module, a concept on each (target, source) and the linker's proposal source → target. */
    const pair = async (name: string, u?: string, m: Mod = M1, d = 0) => {
      const user = u ?? await W.mkUser();
      const l2 = await lecture(user, "VL 2 Streuungsmaße", 2 + d, m), l5 = await lecture(user, "VL 5 Streuung und Stichprobe", 5 + d, m);
      const target = await concept(user, l2, name), source = await concept(user, l5, name);
      return { u: user, l2, l5, target, source, e: await edge(user, source, target) };
    };
    const ctx = (u: string): ReduceContext => ({ userId: u, language: "german", now: day(20), run: { id: "run-x" } as RunRecord, served: null, taskId: "t", warn: () => {} });

    // §1 „Kein Zusammenhang“ never removes a merge proposal (RQ-01)
    console.log("§1 Kein Zusammenhang on a proposal");
    {
      const a = await pair("Standardabweichung");
      const ext = await edge(a.u, a.target, await concept(a.u, a.l5, "Streuung"), "EXTENDS");
      check("world: both proposals offerable", eq([...(await S.mergeWaitingOf(a.u, [a.e, ext])).values()], [null, null]));
      const count0 = await G.proposedMergeCount(a.u, M1.moduleCode);
      const out = [await S.removeEdge(a.u, a.e.id, day(20)), await S.removeEdge(a.u, ext.id, day(20))];
      const rows = [await edgeOf(a.e.id), await edgeOf(ext.id)];
      check("remove: a PROPOSED SAME_AS and EXTENDS → state; both still proposed, undecided, still counted", out.every((o) => o.status === "state")
        && rows.every((r) => r.status === "proposed" && r.decidedAt === null) && count0 === 2 && (await G.proposedMergeCount(a.u, M1.moduleCode)) === 2, { out, rows });
      const why = await edge(a.u, a.target, a.source, "EXPLAINS", "proposed");
      check("counter: a proposed EXPLAINS → removed", (await S.removeEdge(a.u, why.id, day(20))).status === "removed" && (await edgeOf(why.id)).status === "removed");
    }

    // §2 „Getrennt lassen“ is for the pair: no type, no direction offers it again (COR-03)
    console.log("§2 Getrennt lassen keeps the pair apart");
    {
      const a = await pair("Varianz");
      const back = await edge(a.u, a.target, a.source, "EXTENDS");   // already proposed the other way
      check("reject → rejected", (await S.rejectMerge(a.u, a.e.id, day(20))).status === "rejected");
      const all = await prisma.conceptEdge.findMany({ where: { userId: a.u, type: { in: ["SAME_AS", "EXTENDS"] } }, orderBy: [{ type: "asc" }, { fromId: "asc" }] });
      const key = (x: { fromId: string; toId: string; type: string }) => `${x.type}:${x.fromId === a.source.id ? "S→T" : "T→S"}`;
      check("the pair: every type and direction rejected (the proposed one by CAS, the rest new rows of origin code)", all.length === 4 && all.every((x) => x.status === "rejected" && !!x.decidedAt)
        && eq(all.map(key).sort(), ["EXTENDS:S→T", "EXTENDS:T→S", "SAME_AS:S→T", "SAME_AS:T→S"]) && (await edgeOf(back.id)).origin === "linker"
        && all.filter((x) => x.id !== a.e.id && x.id !== back.id).every((x) => x.origin === "code" && x.fromModule === M1.moduleCode), all.map((x) => [key(x), x.status, x.origin]));
      // a later linker proposes the pair as the other type and direction (a rebuild's lecture linker, the week's cross linker)
      const keyMap = { N1: a.source.id, N2: a.target.id };
      const lens = validateEdges([{ from: "N2", to: "N1", type: "EXTENDS", basis: "", feature: "-", prediction: "-", facts: [], why: "baut aus" },
        { from: "N1", to: "N2", type: "SAME_AS", basis: "", feature: "-", prediction: "-", facts: [], why: "dasselbe" }], await G.linkEdgeContext(a.u, keyMap, [a.source.id, a.target.id]));
      check("the linker's checks drop both as repeats", !lens.edges.length && eq(lens.dropped.map((d) => d.reason), ["repeat", "repeat"]), lens.dropped.map((d) => d.reason));
      const forced = await G.commitEdges(a.u, [{ fromId: a.target.id, toId: a.source.id, type: "SAME_AS", basis: "reasoning", origin: "linker", status: "proposed" }]);
      await prisma.concept.update({ where: { id: a.source.id }, data: { sameAsId: a.target.id } });
      check("a store write and P11's legacy repeat leave them rejected; no merge line, no badge", forced.created === 0 && forced.existing === 1 && (await proposeLegacySameAs(a.u)) === 0
        && (await V.mergeTapViews(a.u)).merges.length === 0 && (await G.proposedMergeCount(a.u, M1.moduleCode)) === 0
        && (await prisma.conceptEdge.count({ where: { userId: a.u, status: { not: "rejected" } } })) === 0);
      const blocker = all.find((x) => x.origin === "code" && x.type === "SAME_AS");
      await prisma.conceptEdge.delete({ where: { id: blocker?.id ?? "" } });
      check("a tap again („already“) finishes a cut pair", (await S.rejectMerge(a.u, a.e.id)).status === "already"
        && (await prisma.conceptEdge.count({ where: { userId: a.u, type: { in: ["SAME_AS", "EXTENDS"] }, status: "rejected" } })) === 4);
      const b = await pair("Median"), c = await concept(b.u, b.l5, "Modus");
      const other = await edge(b.u, c, b.target, "EXTENDS"), applied = await edge(b.u, b.target, b.source, "EXTENDS", "accepted");
      await S.rejectMerge(b.u, b.e.id, day(20));
      check("counter: a decided edge of the pair stays as it was; another pair's proposal stays proposed", (await edgeOf(applied.id)).status === "accepted"
        && (await edgeOf(other.id)).status === "proposed");
    }

    // §3 the week's cross linker: reduced by `team-week.ts › withCrossLinker`, no lecture settled; a lecture call unchanged
    console.log("§3 the cross linker");
    {
      const u = await W.mkUser();
      const la = await lecture(u, "VL 3 Tests", 3, M1, { buildState: "building" }), lb = await lecture(u, "VL 4 Effektstärken", 4, M2, { buildState: "building" });
      const ta = await concept(u, la, "t-Test", { cardKind: "Method" }), eb = await concept(u, lb, "Effektstärke d", { cardKind: "Method" });
      const cross = { key: "link:cross:statistik-i", role: "linker" as const, priorityClass: 4, input: { lectureId: "", nodeIds: [ta.id], candidateIds: [eb.id], mode: "cross" } satisfies LinkerTaskInput };
      const lect = { key: `link:${lb.id}`, role: "linker" as const, priorityClass: 4, input: { lectureId: lb.id, nodeIds: [eb.id], candidateIds: [ta.id], mode: "lecture" } satisfies LinkerTaskInput };
      const { run } = await createRun({ userId: u, kind: "week", periodKey: "week:2026-W39" }, [cross, lect], day(20));
      const tasks = await prisma.conceptTask.findMany({ where: { runId: run.id }, orderBy: { key: "asc" } });
      for (const t of tasks) await prisma.conceptTask.update({ where: { id: t.id }, data: { keyMap: js({ N1: t.key === cross.key ? ta.id : eb.id, C1: t.key === cross.key ? eb.id : ta.id }) } });
      const rec = async (key: string) => (await readTask(tasks.find((t) => t.key === key)?.id ?? "")) as unknown as TaskRecord<LinkerTaskInput>;
      const reply: LinkerReply = { edges: [{ from: "N1", to: "C1", type: "RIVAL_OF", basis: "", feature: "-", prediction: "-", facts: [], why: "Testen gegen Schätzen" }] };
      const L = TEAM_ROLE_MODULES.linker;
      const out = await L.reduce({ ...ctx(u), run }, await rec(cross.key), reply);
      const stored = await prisma.conceptEdge.findMany({ where: { userId: u } });
      check("cross: its edge stored without a source lecture; no lecture settled", out.status === "done" && out.commits?.edges === 1 && stored.length === 1
        && stored[0].sourceLectureId === null && stored[0].fromModule !== stored[0].toModule
        && (await prisma.conceptLecture.count({ where: { userId: u, buildState: "building" } })) === 2, { out, stored });
      const failed = await L.onFailed?.({ ...ctx(u), run }, await rec(cross.key));
      check("cross failed: degraded, nothing settled", failed?.status === "degraded" && (await prisma.conceptLecture.count({ where: { userId: u, buildState: "building" } })) === 2);
      await L.reduce({ ...ctx(u), run }, await rec(lect.key), { edges: [] });
      check("a lecture call still settles its lecture (the reducer unchanged)", (await prisma.conceptLecture.findUniqueOrThrow({ where: { id: lb.id } })).buildState === "ready"
        && (await prisma.conceptLecture.findUniqueOrThrow({ where: { id: la.id } })).buildState === "building");
    }

    // §4 a new merge run never reuses a number housekeeping freed (COR-05)
    console.log("§4 run numbers");
    {
      const a = await pair("z-Wert");
      await S.acceptMerge(a.u, a.e.id, day(20));
      const keys = async () => (await prisma.conceptRun.findMany({ where: { userId: a.u, kind: "merge" }, orderBy: { createdAt: "asc" } })).map((r) => r.periodKey);
      const fail = () => prisma.conceptRun.updateMany({ where: { userId: a.u, kind: "merge" }, data: { status: "failed" } });
      await fail();
      const r2 = await S.retryMerges(a.u, day(21));
      await fail();
      await prisma.conceptRun.deleteMany({ where: { userId: a.u, periodKey: `merge:${a.e.id}:1` } });   // housekeeping
      const r3 = await S.retryMerges(a.u, day(22));
      const third = await prisma.conceptRun.findFirst({ where: { userId: a.u, periodKey: `merge:${a.e.id}:3` }, include: { tasks: true } });
      check("run 1 deleted, run 2 stored → the restart is run 3 with its own tasks", r2.restarted === 1 && r3.restarted === 1
        && eq(await keys(), [`merge:${a.e.id}:2`, `merge:${a.e.id}:3`]) && !!third && third.status !== "failed" && third.tasks.length > 0, { r3, keys: await keys() });
    }

    // §5 „+{k} weitere in der Bibliothek“ names the module the hidden proposals share (SPEC-01)
    console.log("§5 +{k} weitere");
    {
      const u = await W.mkUser();
      for (const n of ["Mittelwert", "Median", "Modus"]) await pair(n, u, M1);
      const later = [await pair("Effektstärke", u, M2, 10), await pair("Power", u, M2, 11)];
      const one = await V.mergeTapViews(u), t1 = await dayTaps(u, dayOfIso("2026-09-30"));
      check("the shown three are module I's; the two hidden module II's → its key", one.merges.length === 3 && one.merges.every((m) => m.moduleKey === "1|Statistik I")
        && one.more === 2 && one.moreKey === "2|Statistik II" && t1.mergesMore === 2 && t1.mergesMoreKey === "2|Statistik II", { one, t1: [t1.mergesMore, t1.mergesMoreKey] });
      const last = await pair("Varianz", u, M1, 20);
      const spread = await V.mergeTapViews(u), t2 = await dayTaps(u, dayOfIso("2026-09-30"));
      // across modules the library's first of them (semester, then subject), so the line lands on a card unread (r2 review COR-02, SEC-01)
      check("hidden ones across modules → the library's first of them: module I's, ahead of module II's two", spread.more === 3 && spread.moreKey === "1|Statistik I"
        && t2.mergesMore === 3 && t2.mergesMoreKey === "1|Statistik I", { spread: spread.moreKey, t2: t2.mergesMoreKey });
      const lage = await pair("Lagemaß", u, { semester: 1, subjectMain: "Deskriptive Statistik", moduleCode: "deskriptive-statistik" }, 21);
      check("…a module the library lists before it (semester 1, „Deskriptive Statistik“ < „Statistik I“) → that one", (await V.mergeTapViews(u)).moreKey === "1|Deskriptive Statistik");
      await S.rejectMerge(u, lage.e.id);
      await S.rejectMerge(u, later[0].e.id); await S.rejectMerge(u, later[1].e.id);
      const back = await V.mergeTapViews(u);
      check("the one left hidden is module I's → its key", back.more === 1 && back.moreKey === "1|Statistik I", back);
      await S.rejectMerge(u, last.e.id);
      const none = await dayTaps(u, dayOfIso("2026-09-30"));
      check("nothing hidden → neither key", !("mergesMore" in none) && !("mergesMoreKey" in none) && (await V.mergeTapViews(u)).moreKey === "");
    }

    // §6 plan_week: a module with a single built concept is never picked, even with a pair edge out of it (RQ-04)
    console.log("§6 plan_week: one concept");
    {
      const u = await W.mkUser();
      const WEEK = "2026-W46", SAT = dayOfIso(saturdayOfWeek(WEEK));
      const at = (m: Mod) => prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...m, title: "VL 1", lane: "team", createdAt: berlinDateOfDay(SAT - 30) } });
      const one = await at(M2), two = await at(M1);
      const solo = await concept(u, one, "Effektstärke d", { cardKind: "Method" });
      const [x, y] = [await concept(u, two, "t-Test", { cardKind: "Method" }), await concept(u, two, "Konfidenzintervall", { cardKind: "Method" })];
      await edge(u, solo, x, "RIVAL_OF", "active");
      const plan = await planWeekModule.run({ ...ctx(u), now: new Date(`${saturdayOfWeek(WEEK)}T02:30:00Z`), taskId: "pw" }, { input: { week: WEEK } } as TaskRecord<{ week: string }>);
      const keys = plan.followUps.map((t) => t.key);
      check("the single concept's module: no author, no cross linker; the other module authors", !keys.some((k) => k.endsWith(":statistik-ii"))
        && keys.includes("author_integration:statistik-i") && plan.commits?.modules === 1, keys);
      await edge(u, x, y, "CONFUSED_WITH", "active");
      const again = await planWeekModule.run({ ...ctx(u), now: new Date(`${saturdayOfWeek(WEEK)}T02:30:00Z`), taskId: "pw2" }, { input: { week: WEEK } } as TaskRecord<{ week: string }>);
      check("still not with more pairs on the other side", !again.followUps.some((t) => t.key.endsWith(":statistik-ii")));
    }

    // §7 the duel: a RIVAL_OF pair only — code (WANT) and the prompt (DE and EN) say the same (SPEC-05)
    console.log("§7 the duel");
    {
      const pe = (type: string) => ({ id: type, type, basis: "source", status: "active", fromId: "a", toId: "b", fromLectureId: "L1", toLectureId: "L1",
        fromModule: "m", toModule: "m", createdAt: 1 }) as Parameters<typeof integrationForms>[0][number];
      const kind = (id: string) => (id === "a" ? "Study" : "Theory") as "Study" | "Theory";
      const forms = (type: string) => integrationForms([pe(type)], kind, false, [], 7);
      check("WANT: a duel with RIVAL_OF; never with EVIDENCE_FOR / EVIDENCE_AGAINST (a study_chain there)", forms("RIVAL_OF").includes("duel")
        && ["EVIDENCE_FOR", "EVIDENCE_AGAINST"].every((t) => !forms(t).includes("duel") && forms(t).includes("study_chain")), [forms("RIVAL_OF"), forms("EVIDENCE_FOR")]);
      const line = (text: string, start: string) => text.split("\n").find((l) => l.startsWith(start)) ?? "";
      const de = line(CONCEPT_INTEGRATOR.de, "1. duel"), en = line(CONCEPT_INTEGRATOR.en, "1. duel");
      check("prompt: the duel line names RIVAL_OF only, DE and EN", de.startsWith("1. duel (ein Paar mit RIVAL_OF):") && en.startsWith("1. duel (a pair with RIVAL_OF):")
        && ![de, en].some((l) => /EVIDENCE/.test(l)), [de.slice(0, 60), en.slice(0, 60)]);
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-7): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
