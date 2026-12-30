// @suite conceptgraphdb
/**
 * P15 end to end through `runDrainSlice` on the real registry (`src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`): the gate,
 * a ladder account, a merge from his tap to the new revision and the conflict tap, a reviser that never answers and the night
 * (§4, the week: `tests/test-concept-graph-e2e-2.ts`). Scripted replies read their keys off the request; a
 * throwaway SQLite (`tests/team-upload-harness.ts › openWorld`), a manual clock; statistics only. Every date lies before the
 * wall clock: `concept-merge-store.ts › retryMerges` counts runs since his decision by their `createdAt`.
 */
// SECTIONS (grep "  // §"): §1 the gate and the ladder · §2 a merge · §3 a reviser that never answers
import fs from "node:fs";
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

// [type, facet, value, text]. The target „Standardabweichung“ (VL 2) and the source (VL 5): a refinement, a conflicting formula,
// a repeat, a code duplicate with another VALUE (DISTINCT) and a new fact.
type F4 = [string, string, string, string];
const T: F4[] = [
  ["definition", "definition", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz."],
  ["formula", "properties", "s = √(Σ(x − x̄)² / n)", "Die Standardabweichung wird mit s = √(Σ(x − x̄)² / n) berechnet."],
  ["property", "properties", "dieselbe Einheit wie die Messwerte", "Die Standardabweichung hat dieselbe Einheit wie die Messwerte."],
  ["number", "properties", "68 %", "Bei Normalverteilung liegen etwa 68 % der Werte im Bereich Mittelwert ± 1 s."],
];
const S: F4[] = [
  ["definition", "definition", "die positive Quadratwurzel der Stichprobenvarianz s²", "Als positive Quadratwurzel der Stichprobenvarianz s² misst die Standardabweichung die Streuung."],
  ["formula", "properties", "s = √(Σ(x − x̄)² / (n − 1))", "Für Stichproben gilt s = √(Σ(x − x̄)² / (n − 1)) mit n − 1 im Nenner."],
  T[2],
  ["number", "properties", "95 %", "Bei Normalverteilung liegen etwa 95 % der Werte im Bereich Mittelwert ± 2 s."],
  ["property", "distinction", "empfindlich gegenüber Ausreißern", "Die Standardabweichung reagiert empfindlich auf Ausreißer."],
];
/** The reviser as its template asks: REFINE, CONFLICT, DISTINCT (on code's pair), SUMMARY. */
function reviserReply(text: string): string {
  const e = keysOf(text, /^(E\d+): (.+?) · /gm), f = keysOf(text, /^(F\d+): (.+?) · /gm), k = (i: number) => [`NEW: ${f.get(S[i][3])}`, `OLD: ${e.get(T[i][3])}`];
  return [blk("REFINE", ...k(0), "NOTE: F nennt die Stichprobenvarianz."), blk("CONFLICT", ...k(1), "NOTE: Die Formeln teilen durch verschiedene Nenner."),
    blk("DISTINCT", ...k(3), "DIFFERENCE: „95 %“ gegen „68 %“"), blk("SUMMARY", `CHECKED: ${f.size}`)].join("\n");
}
/** Ladder columns a merge never writes (a team concept's `card` is its team projection; `version` only through writeDepth). */
const LADDER = "tracked level phase cycle maintenance lapseCount lapseStreak ladderDueDate nextReviewDate examKey examRefreshDay sameAsId rank version".split(" ");

async function main() {
  const W = await openWorld("concept-graph-e2e");
  const { prisma, mkUser } = W;
  try {
    // [owner, 2026-10-20] the graph's visible half is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [{ acceptMerge, mergeRunInputOf }, { dayTaps }, { fetchLectureDetail }, { keepConflictFact }, { commitCardRevision }, runs, Q, { planNightModule }]
      = await Promise.all([import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-library-taps"), import("../src/lib/concepts/concept-lecture-detail"),
        import("../src/lib/concepts/concept-tracking"), import("../src/lib/concepts/concept-fact-store"), import("../src/lib/concepts/concept-team-runs"),
        import("../src/lib/concepts/concept-team-queue"), import("../src/lib/team/team-night")]);
    const [{ runDrainSlice, lanesFor }, { TEAM_ROLE_MODULES }, { ROLE_STATIC, TEAM_ROLES }, { moduleCodeOf }, { dayOfIso, isoOfDay }, { berlinDateOfDay },
      { accessForUser }, { fetchConceptDeck }] = await Promise.all([
      import("../src/lib/team/team-drain"), import("../src/lib/team/team-registry"), import("../src/lib/concepts/concept-team-contract"), import("../src/lib/concepts/concept-facts"),
      import("../src/lib/concepts/concept-calendar"), import("../src/lib/concepts/concept-days"), import("../src/lib/access/access"),
      import("../src/lib/concepts/concept-queries")]);
    const CODE = moduleCodeOf(SUBJ);
    const at = (day: number, hours = 10) => new Date(berlinDateOfDay(day).getTime() + hours * 3_600_000);
    const MON = dayOfIso("2026-09-14");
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
    /** A team concept with its verified facts on pages 2… (the build commit makes it built). */
    const concept = async (u: string, l: Lec, name: string, cardKind: string, facts: F4[]) => {
      const c = await prisma.concept.create({ data: { userId: u, lectureId: l.id, semester: 1, subjectMain: l.subjectMain, moduleCode: l.moduleCode, handle: `K${++seq}`, name, rank: "A",
        card: "{}", lane: "team", cardKind, tier: "T1", createdAt: l.createdAt } });
      const f = [];
      for (const [i, [type, facet, value, text]] of facts.entries()) {
        f.push(await prisma.conceptFact.create({ data: { userId: u, conceptId: c.id, lectureId: l.id, moduleCode: l.moduleCode, handle: `F${i + 2}`, ordinal: i + 2, type, facet, tier: "T1",
          subject: name, relation: "ist", value, text, anchor: text, page: i + 2, status: "verified", verifiedBy: "pro" } }));
      }
      return { c, f };
    };
    const one = { edge: (id: string) => prisma.conceptEdge.findUniqueOrThrow({ where: { id } }), concept: (id: string) => prisma.concept.findUniqueOrThrow({ where: { id } }),
      fact: (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id } }) };

    // §1 the gate and the ladder
    console.log("§1 the gate and the ladder");
    const route = fs.readFileSync(new URL("../src/app/api/concepts/graph/route.ts", import.meta.url), "utf8");
    const pos = (needle: string) => route.indexOf(needle);
    const gate = ["{ status: 401 }", "!access.concepts", "{ status: 403 }", 'access.conceptEngine !== "team"', '{ error: "engine" }, { status: 409 }', "async function graphResponse"];
    check("the route: 401 → 403 → 409 engine before any read, GET and POST open with it",
      gate.every((x, i) => pos(x) > 0 && (i === 0 || pos(gate[i - 1]) < pos(x))) && (route.match(/const g = await gate\(\);\n {2}if \(g instanceof NextResponse\) return g;/g) ?? []).length === 2
      && pos("const g = await gate();") < pos('searchParams.get("module")') && route.lastIndexOf("const g = await gate();") < pos("graphRequestOf(await req.json()"));
    const ladder = await mkUser(), ungranted = await mkUser();
    await prisma.appConfig.update({ where: { userId: ladder }, data: { conceptsOverride: true, conceptEngine: "ladder" } });
    const ll = await prisma.conceptLecture.create({ data: { userId: ladder, uploadId: "vl-ladder", semester: 1, subjectMain: SUBJ, title: "VL 1", status: "ready" } });
    const lc = (handle: string) => prisma.concept.create({ data: { userId: ladder, lectureId: ll.id, semester: 1, subjectMain: SUBJ, handle, name: "Standardabweichung", rank: "A",
      card: js({ v: 1, definition: "Standardabweichung: Wurzel aus der Varianz.", evidence: ["Folie 3"], plans: ["-", "-", "-", "-", "-"] }) } });
    const [k1, k2] = [await lc("K1"), await lc("K2")];
    const deck = async () => js(await fetchConceptDeck(ladder, at(MON)));
    const before = await deck();
    await prisma.conceptEdge.create({ data: { userId: ladder, fromId: k2.id, toId: k1.id, type: "SAME_AS", basis: "reasoning", fromModule: CODE, toModule: CODE, status: "proposed", origin: "legacy" } });
    await prisma.conceptItem.create({ data: { userId: ladder, semester: 1, subjectMain: SUBJ, moduleCode: CODE, family: "integration", lane: "integration", text: "Aufgabe", secret: "{}",
      targets: js({ cores: [k1.id] }), dedupeKey: "int:2026-W38:x:1", status: "live", expiresDay: MON + 12 } });
    const [aL, aU] = [await accessForUser(ladder), await accessForUser(ungranted)];
    check("ladder: its deck byte-identical with P15 rows present, no merge tap; ungranted → 403",
      aL.concepts && aL.conceptEngine === "ladder" && !aU.concepts && (await deck()) === before && !before.includes("merges"), { aL, aU });

    // §2 a merge
    console.log("§2 a merge: his tap → the reviser → resolve → revision n+1");
    /** Five lectures; the target in VL 2 and the source in VL 5, each built (rev 1); the source's rows with both dates; the linker's SAME_AS. */
    const mergeWorld = async () => {
      const u = await team(), L: Lec[] = [];
      for (let n = 1; n <= 5; n++) L.push(await lecture(u, `VL ${n}`, MON - 40 + 7 * n));
      const unit = async (l: Lec, facts: F4[]) => {
        const x = await concept(u, l, "Standardabweichung", "Definition", facts);
        await commitCardRevision(u, x.c.id, "build", null, l.createdAt);
        return x;
      };
      const t = await unit(L[1], T), s = await unit(L[4], S), rows = new Map<string, string>();
      for (const [i, f] of s.f.entries()) {
        const data = { phase: "review", stability: 9, reps: 2, lastReviewAt: at(MON - 3), ladderDueDate: at(MON + 2 + i, 4), nextReviewDate: at(MON + 3 + i, 4) };
        if (!(await prisma.conceptMemory.updateMany({ where: { userId: u, unitKind: "fact", unitId: f.id }, data })).count) {
          await prisma.conceptMemory.create({ data: { userId: u, conceptId: s.c.id, lectureId: L[4].id, semester: 1, subjectMain: SUBJ, moduleCode: CODE, unitKind: "fact", unitId: f.id, tier: "T1", ...data } });
        }
        rows.set(f.id, js([data.ladderDueDate, data.nextReviewDate]));
      }
      const edge = await prisma.conceptEdge.create({ data: { userId: u, fromId: s.c.id, toId: t.c.id, type: "SAME_AS", basis: "reasoning", why: "dasselbe Streuungsmaß",
        fromModule: CODE, toModule: CODE, status: "proposed", origin: "linker" } });
      return { u, L, t, s, rows, edge };
    };
    const ladderCols = async (id: string) => { const c = await one.concept(id); return js(LADDER.map((k) => (c as Record<string, unknown>)[k])); };
    const M = await mergeWorld();
    const cols = [await ladderCols(M.t.c.id), await ladderCols(M.s.c.id)];
    const taps0 = await dayTaps(M.u, MON);
    check("the day line: target VL 2, source VL 5, the module's key",
      eq(taps0.merges, [{ proposalId: M.edge.id, a: "Standardabweichung", b: "Standardabweichung", lectureA: 2, lectureB: 5, moduleCode: CODE, moduleKey: `1|${SUBJ}`, moduleName: SUBJ }])
      && taps0.mergesMore === undefined, taps0.merges);
    const acc = await acceptMerge(M.u, M.edge.id, at(MON));
    const run1 = await prisma.conceptRun.findFirstOrThrow({ where: { userId: M.u, periodKey: `merge:${M.edge.id}:1` } });
    const snap = mergeRunInputOf(run1.input);
    check("his tap: accepted, enqueued; run merge:<edge>:1 with the snapshot (one part)",
      acc.status === "accepted" && acc.moduleCode === CODE && "enqueued" in acc && !!acc.enqueued && run1.kind === "merge" && snap?.targetId === M.t.c.id && snap?.sourceId === M.s.c.id
      && snap.parts.length === 1 && snap.parts[0].length === S.length && !snap.uncovered.length && eq(snap.targetFactIds, M.t.f.map((f) => f.id)), { acc, snap });
    const calls = await drain(M.u, at(MON, 11), (role, text) => (role === "reviser" ? reviserReply(text) : ""));
    const tasks = await prisma.conceptTask.findMany({ where: { runId: run1.id }, orderBy: { key: "asc" } });
    check("one reviser call, then resolve: edge applied, source merged, run done",
      eq(calls, ["reviser"]) && (await one.edge(M.edge.id)).status === "applied" && (await one.concept(M.s.c.id)).mergedIntoId === M.t.c.id
      && eq(tasks.map((x) => [x.role, x.status]), [["resolve", "done"], ["reviser", "done"]]) && (await prisma.conceptRun.findUniqueOrThrow({ where: { id: run1.id } })).status === "done",
      [calls, tasks.map((x) => [x.key, x.status, x.error])]);
    const facts = new Map((await prisma.conceptFact.findMany({ where: { userId: M.u } })).map((f) => [f.id, f]));
    const [s1, s2, s3, s4, s5] = M.s.f.map((f) => facts.get(f.id)!), [t1, t2, t3, t4] = M.t.f.map((f) => facts.get(f.id)!);
    check("refine retires the old, CONFLICT both sides, the repeat stays a duplicate, DISTINCT and the new fact added; own lectures kept",
      s1.conceptId === M.t.c.id && s1.refinesId === t1.id && t1.status === "retired" && [s2, t2].every((f) => f.status === "conflicted") && s2.conceptId === M.t.c.id
      && s3.status === "duplicate" && s3.dupOfId === t3.id && s3.conceptId === M.s.c.id && [s4, s5].every((f) => f.conceptId === M.t.c.id && f.status === "verified")
      && t4.status === "verified" && M.s.f.every((f) => facts.get(f.id)!.lectureId === M.L[4].id), [...facts.values()].map((f) => [f.status, f.conceptId === M.t.c.id]));
    const mem = new Map((await prisma.conceptMemory.findMany({ where: { userId: M.u, unitKind: "fact", unitId: { in: M.s.f.map((f) => f.id) } } })).map((r) => [r.unitId, r]));
    const dates = (id: string) => js([mem.get(id)!.ladderDueDate, mem.get(id)!.nextReviewDate]) === M.rows.get(id);
    check("moved rows on the target, both dates byte-equal; the duplicate's muted, dates kept",
      [s1, s5].every((f) => mem.get(f.id)?.conceptId === M.t.c.id && dates(f.id)) && [s2, s4].every((f) => !mem.has(f.id) || (mem.get(f.id)!.conceptId === M.t.c.id && dates(f.id)))
      && !!mem.get(s3.id)?.muted && dates(s3.id), [...mem.values()].map((r) => [r.conceptId === M.t.c.id, r.muted]));
    const revs = (await fetchLectureDetail(M.u, M.L[1].id, at(MON, 12)))?.concepts.find((c) => c.id === M.t.c.id)?.revisions ?? [];
    check("revision 2, merge, „VL 5“ in VL 2's detail", eq(revs.map((r) => [r.rev, r.reason, r.lectureNo]), [[2, "merge", 5], [1, "build", null]])
      && (await one.concept(M.t.c.id)).cardRev === 2, revs);
    check("both ends' ladder columns unchanged", eq([await ladderCols(M.t.c.id), await ladderCols(M.s.c.id)], cols));
    const taps1 = await dayTaps(M.u, MON), cg = taps1.conflicts ?? [];
    check("the conflict once, each side its own VL, both under the target's lecture; no merge line",
      cg.length === 1 && eq(cg[0].sides.map((x) => [x.factId, x.lectureNo, x.lectureId]), [[t2.id, 2, M.L[1].id], [s2.id, 5, M.L[1].id]]) && !taps1.merges.length, cg);
    const kept = await keepConflictFact(M.u, s2.id, at(MON, 13));
    const [ks, kt] = [await one.fact(s2.id), await one.fact(t2.id)];
    check("conflict_keep on VL 5's side: the other retires, the line goes",
      kept.ok && ks.status === "verified" && kt.status === "retired" && !(await dayTaps(M.u, MON)).conflicts?.length, [kept, ks.status, kt.status]);
    const again = await acceptMerge(M.u, M.edge.id, at(MON, 14));
    check("a second accept → already, no second run",
      again.status === "already" && (await prisma.conceptRun.count({ where: { userId: M.u, periodKey: { startsWith: `merge:${M.edge.id}:` } } })) === 1, again);

    // §3 a reviser that never answers
    console.log("§3 a reviser that never answers, and the night");
    const N = await mergeWorld();
    // what a merge would move (the night's own upkeep may sweep a row's dates)
    const dump = async () => js([await prisma.conceptFact.findMany({ where: { userId: N.u }, orderBy: { id: "asc" } }), await prisma.concept.findMany({ where: { userId: N.u }, orderBy: { id: "asc" } }),
      (await prisma.conceptMemory.findMany({ where: { userId: N.u }, orderBy: { id: "asc" } })).map((r) => [r.unitId, r.conceptId, r.muted])]);
    const still = await dump();
    await acceptMerge(N.u, N.edge.id, at(MON));
    const garbage = () => "Das kann ich so nicht beantworten.";
    const merged = async (n: number) => prisma.conceptTask.findMany({ where: { run: { userId: N.u, periodKey: `merge:${N.edge.id}:${n}` } }, orderBy: { key: "asc" } });
    const night = async (day: number) => {
      const now = at(day, 2.5), r = await runs.ensureNightRun(N.u, isoOfDay(day), now, now);
      const row = await prisma.conceptTask.findFirstOrThrow({ where: { runId: r.id, key: "plan_night" } });
      const out = await planNightModule.run({ userId: N.u, language: "german", now, run: r, served: null, taskId: row.id, warn: () => {} }, (await Q.readTask(row.id)) as never);
      await Q.finishTask(row.id, { status: "done", now });   // its follow-ups stay out of this suite's drains
      return out;
    };
    const c1 = await drain(N.u, at(MON, 15), garbage);
    const m1 = await merged(1);
    check("garbage: the reviser fails, resolve skipped, the edge accepted, nothing moved",
      c1.length >= 3 && c1.every((r) => r === "reviser") && eq(m1.map((x) => [x.role, x.status]), [["resolve", "skipped"], ["reviser", "failed"]])
      && (await one.edge(N.edge.id)).status === "accepted" && (await dump()) === still, [c1, m1.map((x) => [x.role, x.status])]);
    const n1 = await night(MON + 1);
    check("plan_night → run 2", n1.commits?.mergesRestarted === 1
      && eq((await merged(2)).map((x) => [x.role, x.status]), [["resolve", "queued"], ["reviser", "queued"]]), n1.commits);
    const c2 = await drain(N.u, at(MON + 1, 4), garbage);
    const n2 = await night(MON + 2), e2 = await one.edge(N.edge.id);
    check("fails again → plan_night: proposed, decidedAt null, the day line back, nothing moved",
      c2.length >= 3 && (await merged(2)).every((x) => ["skipped", "failed"].includes(x.status)) && n2.commits?.mergesReopened === 1 && e2.status === "proposed" && e2.decidedAt === null
      && (await dump()) === still && (await dayTaps(N.u, MON + 2)).merges.length === 1, [c2, n2.commits, e2.status]);
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (tests/test-concept-graph-e2e.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
