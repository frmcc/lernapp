// @suite conceptgraphdb
// P15 slot M, part 1 — `src/lib/concepts/concept-merge-store.ts` on a throwaway SQLite (team-upload-harness ›
// openWorld; no model call): parts, tasks, shapes, THE OFFERABLE rule, his taps, a reviser part's inputs, the night retry,
// a cut merge's resume, a never-rebuilt ladder end. Row moves: -6; review fixes: -7 on. Statistics only.
// SECTIONS (grep "  // §"): §1 parts, shapes · §2 offerable · §3 accept · §4 reject, remove · §5 inputs · §6 retry · §7 resume · §8 ladder end
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const ids = (n: number, p = "f") => Array.from({ length: n }, (_, i) => `${p}${i}`);

async function main() {
  const W = await openWorld("concept-graph-db");
  const { prisma } = W;
  try {
    const [S, { applyMerge }, { commitEdges }, { proposeLegacySameAs }, { enterBuild }, { reviseKey, resolveKey, taskKey }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-graph-store"),
      import("../src/lib/concepts/concept-adopt"), import("../src/lib/concepts/concept-backfill-store"), import("../src/lib/concepts/concept-team-dag")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    let seq = 0;
    const day = (n: number) => new Date(Date.UTC(2026, 8, n, 8));
    const lecture = (u: string, title: string, d: number, extra: object = {}) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...MOD, title, lane: "team", buildState: "ready", createdAt: day(d), ...extra } });
    const concept = (u: string, lectureId: string, name: string, extra: object = {}) => prisma.concept.create({
      data: { userId: u, lectureId, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built", ...extra },
    });
    const F = { moduleCode: MOD.moduleCode, type: "property", facet: "measured_by", subject: "Standardabweichung", page: 1, status: "verified", match: "exact" };
    const fact = (u: string, c: { id: string; lectureId: string }, text: string, extra: object = {}) =>
      prisma.conceptFact.create({ data: { userId: u, conceptId: c.id, lectureId: c.lectureId, handle: `F${++seq}`, ...F, value: text, text, anchor: text, ...extra } });
    const edge = (u: string, fromId: string, toId: string, type = "SAME_AS", status = "proposed", extra: object = {}) =>
      prisma.conceptEdge.create({ data: { userId: u, fromId, toId, type, basis: "name", origin: "linker", status, fromModule: MOD.moduleCode, toModule: MOD.moduleCode, ...extra } });
    /** VL 2 and the later VL 5 of his module, a concept on each (target, source) and the linker's proposal. */
    const pair = async (name = "Standardabweichung", t: object = {}, s: object = {}, u?: string) => {
      const user = u ?? await W.mkUser();
      const l2 = await lecture(user, "VL 2 Streuungsmaße", 2), l5 = await lecture(user, "VL 5 Streuung und Stichprobe", 5);
      const target = await concept(user, l2.id, name, t), source = await concept(user, l5.id, name, s);
      return { u: user, l2, l5, target, source, e: await edge(user, source.id, target.id) };
    };
    const edgeOf = (id: string) => prisma.conceptEdge.findUniqueOrThrow({ where: { id } });
    const runsOf = (u: string) => prisma.conceptRun.findMany({ where: { userId: u, kind: "merge" }, orderBy: { periodKey: "asc" }, include: { tasks: { orderBy: { key: "asc" } } } });

    // §1 parts and shapes
    check("constants: 60 facts a call, halves of 30, 2 runs a decision, 4 a night",
      S.MERGE_FACTS_MAX === 60 && S.MERGE_SLICE_MAX === 30 && S.MERGE_RUNS_PER_DECISION === 2 && S.MERGE_RETRIES_PER_NIGHT === 4);
    check("parts: nothing new → no part", eq(S.planMergeParts(12, []), { parts: [], uncovered: [] }));
    check("parts: exactly 60 → one part, everything shown", eq(S.planMergeParts(40, ids(20)), { parts: [ids(20)], uncovered: [] }));
    const over = S.planMergeParts(41, ids(20));
    check("parts: 61 → NEW in two halves of 10", eq(over.parts.map((p) => p.length), [10, 10]) && eq(over.parts.flat(), ids(20)) && !over.uncovered.length);
    const big = S.planMergeParts(3, ids(70));
    check("parts: 70 new → two slices of 30, the rest uncovered (code's decision)", eq(big.parts.map((p) => p.length), [30, 30]) && eq(big.uncovered, ids(70).slice(60)));
    check("parts: one new fact over a full target → one slice of 1", eq(S.planMergeParts(60, ids(1)), { parts: [ids(1)], uncovered: [] }));
    const [t0, t1, t2] = [S.mergeTasks("e1", 0), S.mergeTasks("e1", 1), S.mergeTasks("e1", 2)];
    check("tasks: 0 parts → the code resolve alone", eq(t0.map((t) => [t.key, t.role, t.deps ?? [], t.input]), [[resolveKey("e1"), "resolve", [], { mode: "merge", edgeId: "e1" }]]));
    check("tasks: 1 part → reviser, then resolve", eq(t1.map((t) => [t.key, t.role, t.deps ?? []]), [[reviseKey("e1"), "reviser", []], [resolveKey("e1"), "resolve", [reviseKey("e1")]]]));
    const h2 = taskKey("rev", "e1", "h2");
    check("tasks: 2 parts → two reviser halves, resolve after both (a failed half skips it)",
      eq(t2.map((t) => [t.key, t.role, t.input]), [[reviseKey("e1"), "reviser", { edgeId: "e1", part: 1, parts: 2 }], [h2, "reviser", { edgeId: "e1", part: 2, parts: 2 }], [resolveKey("e1"), "resolve", { mode: "merge", edgeId: "e1" }]])
      && eq(t2[2].deps, [reviseKey("e1"), h2]) && t2[2].onDepFail === undefined);
    check("request: merge / separate / remove_edge, ids 1–64 characters",
      eq(S.graphRequestOf({ action: "merge", proposalId: " e1 " }), { action: "merge", proposalId: "e1" }) && eq(S.graphRequestOf({ action: "remove_edge", edgeId: "e2" }), { action: "remove_edge", edgeId: "e2" })
      && [{ action: "separate", proposalId: "" }, { action: "merge", proposalId: "x".repeat(65) }, { action: "remove_edge", proposalId: "e1" }, { action: "drop", edgeId: "e1" }, null, [], "merge"]
        .every((x) => S.graphRequestOf(x) === null) && S.GRAPH_SHAPE.includes("remove_edge"));
    const snap = { edgeId: "e1", targetId: "c1", sourceId: "c2", type: "EXTENDS", targetFactIds: ["f1"], parts: [["f2"]], uncovered: [] };
    check("snapshot: read strictly (object or JSON text)", eq(S.mergeRunInputOf(snap), snap) && eq(S.mergeRunInputOf(js(snap)), snap)
      && [{ ...snap, type: "RIVAL_OF" }, { ...snap, sourceId: "c1" }, { ...snap, parts: [[]] }, { ...snap, parts: [["a"], ["b"], ["c"]] }, { ...snap, uncovered: [1] }, "{"].every((x) => S.mergeRunInputOf(x) === null));

    // §2 offerable
    {
      const w = await pair();
      const waiting = async (e: { id: string; fromId: string; toId: string }) => (await S.mergeWaitingOf(w.u, [e])).get(e.id);
      check("offerable: two built, typed ends of settled lectures → null", (await waiting(w.e)) === null);
      const other = async (extra: object, lectureExtra: object = {}) => {
        const l = Object.keys(lectureExtra).length ? await lecture(w.u, "VL 7 Standardfehler", 7, lectureExtra) : w.l5;
        return edge(w.u, (await concept(w.u, l.id, "Varianz", extra)).id, w.target.id);
      };
      const cases: [string, object, object][] = [
        ["a never-rebuilt ladder end (cardRev 0)", { lane: "ladder", cardKind: null, cardRev: 0, buildState: "" }, {}],
        ["an untyped end", { cardKind: null }, {}], ["a pending unit", { buildState: "pending" }, {}], ["an unbuilt unit", { buildState: "unbuilt" }, {}],
        ["a building lecture", {}, { buildState: "building" }], ["an importing lecture", {}, { buildState: "importing" }], ["a lecture in its facts phase", {}, { buildState: "facts" }],
      ];
      for (const [name, c, l] of cases) check(`offerable: ${name} → "build"`, (await waiting(await other(c, l))) === "build");
      check("offerable: an empty card is settled", (await waiting(await other({ buildState: "empty" }))) === null);
      const merged = await other({ mergedIntoId: w.target.id });
      check("offerable: a merged end → \"merge\"", (await waiting(merged)) === "merge");
      const x = await concept(w.u, w.l5.id, "Spannweite"), busy = await edge(w.u, x.id, w.source.id, "EXTENDS", "accepted", { decidedAt: day(9) });
      check("offerable: an end of another accepted merge → \"merge\"; that edge never counts against itself",
        (await waiting(w.e)) === "merge" && (await waiting(busy)) === null);
      const two = await S.mergeWaitingOf(w.u, [w.e, busy, { id: "nope", fromId: "gone", toId: w.target.id }]);
      check("offerable: one call for many edges; a missing end → \"build\"", two.get(w.e.id) === "merge" && two.get(busy.id) === null && two.get("nope") === "build");
      const end = (id: string, c: number, l: number) => ({ id, createdAt: day(c), lectureCreatedAt: day(l) });
      check("ends: the older lecture is the target, then the older concept, then the smaller id", S.orderEnds(end("b", 1, 5), end("a", 3, 2)).target.id === "a"
        && S.orderEnds(end("b", 1, 2), end("a", 3, 2)).target.id === "b" && S.orderEnds(end("b", 1, 2), end("a", 1, 2)).source.id === "b");
    }

    // §3 accept
    {
      const w = await pair();
      const tf = [await fact(w.u, w.target, "Die Standardabweichung ist die Wurzel aus der Varianz.", { page: 3 }),
        await fact(w.u, w.target, "Die Standardabweichung hat dieselbe Einheit wie die Messwerte.", { page: 1, status: "anchored", match: "fuzzy" }),
        await fact(w.u, w.target, "Die Stichprobe teilt durch n − 1.", { page: 2, revFrom: 2 }), await fact(w.u, w.target, "Sie ist nie negativ.", { page: 1 })];
      const set = await prisma.conceptFactSet.create({ data: { userId: w.u, conceptId: w.target.id, lectureId: w.l2.id, handle: "S1", name: "Eigenschaften", size: 1, status: "complete" } });
      await fact(w.u, w.target, "Sie ist null bei konstanten Werten.", { setId: set.id, setPos: 1 });
      const sf = [await fact(w.u, w.source, "Sie misst die Streuung um den Mittelwert.", { page: 4 }), await fact(w.u, w.source, "Sie wächst mit der Spannweite.", { page: 2 }),
        await fact(w.u, w.source, "Sie ist robust gegen Ausreißer.", { page: 1, status: "dropped" })];
      const NOW = new Date();
      const r1 = await S.acceptMerge(w.u, w.e.id, NOW);
      const e1 = await edgeOf(w.e.id);
      check("accept: proposed → accepted with decidedAt, enqueued, the target's module", eq(r1, { status: "accepted", moduleCode: MOD.moduleCode, enqueued: true })
        && e1.status === "accepted" && e1.decidedAt?.getTime() === NOW.getTime());
      const runs = await runsOf(w.u);
      check("accept: run merge:<edge>:1, his language, the snapshot (teachable setId-null facts of the current card, page order)",
        runs.length === 1 && runs[0].periodKey === `merge:${w.e.id}:1` && runs[0].language === "german" && runs[0].status === "queued"
        && eq(JSON.parse(runs[0].input), { edgeId: w.e.id, targetId: w.target.id, sourceId: w.source.id, type: "SAME_AS", targetFactIds: [tf[3].id, tf[0].id], parts: [[sf[1].id, sf[0].id]], uncovered: [] }), runs[0]?.input);
      check("accept: its tasks are the one-part template (enqueued, never kicked)", eq(runs[0].tasks.map((t) => [t.key, t.role, t.status]), [[resolveKey(w.e.id), "resolve", "queued"], [reviseKey(w.e.id), "reviser", "queued"]])
        && !(await prisma.conceptDrainer.count({ where: { userId: w.u } })));
      check("accept: twice → already, still one run", eq(await S.acceptMerge(w.u, w.e.id), { status: "already", moduleCode: MOD.moduleCode, enqueued: false }) && (await runsOf(w.u)).length === 1);
      const stranger = await W.mkUser();
      check("accept: another user's edge → missing", eq(await S.acceptMerge(stranger, w.e.id), { status: "missing", moduleCode: null, enqueued: false }));
      const third = await concept(w.u, w.l5.id, "Standardabweichung (Stichprobe)");
      const shared = await edge(w.u, third.id, w.target.id, "EXTENDS");
      check("accept: a second proposal sharing an end → state (waits for the merge in progress)", (await S.acceptMerge(w.u, shared.id)).status === "state" && (await edgeOf(shared.id)).status === "proposed");
      const rival = await edge(w.u, w.target.id, third.id, "RIVAL_OF", "active");
      check("accept: another edge type → state", (await S.acceptMerge(w.u, rival.id)).status === "state");
      const v = await pair("Varianz");
      await prisma.concept.update({ where: { id: v.source.id }, data: { buildState: "pending" } });
      check("accept: a waiting proposal → state, no run", (await S.acceptMerge(v.u, v.e.id)).status === "state" && !(await runsOf(v.u)).length);
      const z = await pair("z-Wert", {}, {}, v.u);
      await S.rejectMerge(v.u, z.e.id);
      check("accept: after his reject → state", (await S.acceptMerge(v.u, z.e.id)).status === "state" && (await edgeOf(z.e.id)).status === "rejected");
      const r = await pair("Median"), x = await concept(r.u, r.l5.id, "Modus");
      const e2 = await edge(r.u, x.id, r.target.id, "EXTENDS");
      const both = await Promise.all([S.acceptMerge(r.u, r.e.id), S.acceptMerge(r.u, e2.id)]);
      const states = [(await edgeOf(r.e.id)).status, (await edgeOf(e2.id)).status];
      const won = states.filter((s) => s === "accepted").length;
      check("accept: two taps on one end → never both", won <= 1 && both.filter((b) => b.status === "accepted").length === won && (await runsOf(r.u)).length === won, { both, states });
    }

    // §4 reject and remove
    {
      const w = await pair("Varianz", {}, { lane: "ladder", cardKind: "Construct" });
      const rj = await S.rejectMerge(w.u, w.e.id, new Date(Date.UTC(2026, 9, 1)));
      const e1 = await edgeOf(w.e.id);
      check("reject: proposed → rejected, decidedAt, the target's module", eq(rj, { status: "rejected", moduleCode: MOD.moduleCode }) && e1.status === "rejected" && e1.decidedAt?.toISOString() === "2026-10-01T00:00:00.000Z");
      check("reject: twice → already", (await S.rejectMerge(w.u, w.e.id)).status === "already");
      await commitEdges(w.u, [{ fromId: w.source.id, toId: w.target.id, type: "SAME_AS", basis: "source", origin: "linker", status: "proposed", why: "dieselbe" }]);
      await prisma.concept.update({ where: { id: w.source.id }, data: { sameAsId: w.target.id } });
      const legacy = await proposeLegacySameAs(w.u);
      const pairRows = await prisma.conceptEdge.findMany({ where: { userId: w.u, type: { in: ["SAME_AS", "EXTENDS"] } } });
      check("reject: for good — a later linker proposal and the legacy repeat leave it rejected", (await edgeOf(w.e.id)).status === "rejected" && legacy === 0
        && pairRows.length === 4 && pairRows.every((x) => x.status === "rejected"));
      const a = await pair("Mittelwert");
      await S.acceptMerge(a.u, a.e.id);
      check("reject: an accepted merge → state", (await S.rejectMerge(a.u, a.e.id)).status === "state" && (await edgeOf(a.e.id)).status === "accepted");
      const b = await pair("Quartil", {}, { buildState: "pending" });
      check("reject: a waiting proposal can be kept apart", (await S.rejectMerge(b.u, b.e.id)).status === "rejected");
      check("reject: foreign → missing", eq(await S.rejectMerge(b.u, a.e.id), { status: "missing", moduleCode: null }));
      const rival = await edge(a.u, a.target.id, (await concept(a.u, a.l5.id, "Modus")).id, "RIVAL_OF", "active", { fromModule: "statistik-ii" });
      check("reject: another edge type → state", (await S.rejectMerge(a.u, rival.id)).status === "state");
      check("remove: an active RIVAL_OF → removed, its fromModule", eq(await S.removeEdge(a.u, rival.id, new Date()), { status: "removed", moduleCode: "statistik-ii" })
        && (await edgeOf(rival.id)).status === "removed" && !!(await edgeOf(rival.id)).decidedAt);
      check("remove: twice → already", (await S.removeEdge(a.u, rival.id)).status === "already");
      const prop = await edge(a.u, a.target.id, a.source.id, "EXPLAINS", "proposed");
      check("remove: a proposed reasoning edge → removed", (await S.removeEdge(a.u, prop.id)).status === "removed");
      check("remove: a decided SAME_AS → state", (await S.removeEdge(a.u, a.e.id)).status === "state" && (await S.removeEdge(b.u, b.e.id)).status === "state");
      check("remove: foreign → missing", (await S.removeEdge(b.u, rival.id)).status === "missing");
      check("remove: no revision written", !(await prisma.conceptCardRevision.count({ where: { userId: a.u } })));
    }

    // §5 reviser inputs
    {
      const w = await pair();
      await prisma.conceptFact.createMany({ data: Array.from({ length: 58 }, (_, i) => ({
        userId: w.u, conceptId: w.target.id, lectureId: w.l2.id, ...F, handle: `D${i + 1}`, ordinal: i, type: "example", facet: "example",
        subject: `Datensatz ${i + 1}`, value: `${i + 2}`, text: `Datensatz ${i + 1} hat die Standardabweichung ${i + 2}.`, anchor: `Datensatz ${i + 1}: s = ${i + 2}`, page: i + 1,
      })) });
      const last = await fact(w.u, w.target, "Die Stichprobe teilt durch n − 1.", { page: 99, facet: "conditions", value: "n − 1", handle: "L99" });
      const dup = await fact(w.u, w.source, "Für die Stichprobe wird durch n − 1 geteilt.", { page: 1, facet: "conditions", value: "n − 1" });
      const rest = [await fact(w.u, w.source, "Sie misst die Streuung um den Mittelwert.", { page: 2 }), await fact(w.u, w.source, "Sie wächst mit der Spannweite.", { page: 3 }),
        await fact(w.u, w.source, "Sie ist bei Normalverteilung ein Drittel der Spannweite.", { page: 4 })];
      await S.acceptMerge(w.u, w.e.id);
      const [run] = await runsOf(w.u);
      const input = JSON.parse(run.input);
      check("inputs: 59 + 4 facts → two halves of 2, three tasks", eq(input.parts, [[dup.id, rest[0].id], [rest[1].id, rest[2].id]]) && run.tasks.length === 3);
      const m1 = await S.mergeInputs(w.u, input, 1);
      check("inputs: part 1 of 2, target = the older end (VL 1 of the module), source VL 2", !!m1 && m1.part === 1 && m1.parts === 2 && m1.type === "SAME_AS"
        && m1.target.id === w.target.id && m1.target.lectureNo === 1 && m1.source.id === w.source.id && m1.source.lectureNo === 2 && m1.target.kind === "Construct");
      check("inputs: a code duplicate of a target fact outside the page cut is found, its old fact leads the block",
        eq(m1?.duplicates, [{ newId: dup.id, oldId: last.id }]) && m1?.targetFacts[0].id === last.id && m1?.targetFacts.length === 58);
      check("inputs: the block is cut by page after the duplicates (page 57 kept, 58 out)", !!m1?.targetFacts.some((f) => f.page === 57) && !m1?.targetFacts.some((f) => f.page === 58));
      check("inputs: rows carry their own lecture's number and page", m1?.incoming.length === 2 && m1.incoming.every((f) => f.lectureNo === 2 && f.lectureId === w.l5.id)
        && m1.incoming[1].page === 2 && m1.targetFacts[0].lectureNo === 1 && m1.targetFacts[0].page === 99);
      const m2 = await S.mergeInputs(w.u, run.input, 2);
      check("inputs: part 2 sees its own half (JSON text read too)", eq(m2?.incoming.map((f) => f.id), [rest[1].id, rest[2].id]) && !m2?.duplicates.length && m2?.targetFacts.length === 58);
      const broken = [await S.mergeInputs(w.u, { edgeId: w.e.id }, 1), await S.mergeInputs(w.u, { ...input, parts: [input.parts[0]] }, 2), await S.mergeInputs(await W.mkUser(), input, 1)];
      await prisma.conceptEdge.update({ where: { id: w.e.id }, data: { status: "proposed" } });
      check("inputs: null for a broken snapshot, a part it lacks, another user or an edge not accepted", broken.every((x) => x === null) && (await S.mergeInputs(w.u, input, 1)) === null);
    }

    // §6 night retry
    {
      const w = await pair();
      await fact(w.u, w.source, "Sie misst die Streuung um den Mittelwert.");
      await S.acceptMerge(w.u, w.e.id, new Date());
      const fail = async (periodKey: string) => prisma.conceptRun.updateMany({ where: { userId: w.u, periodKey }, data: { status: "failed", completedAt: new Date() } });
      check("retry: an open run → nothing", eq(await S.retryMerges(w.u), { restarted: 0, resumed: 0, reopened: 0 }));
      await fail(`merge:${w.e.id}:1`);
      check("retry: a failed run → run 2", eq(await S.retryMerges(w.u), { restarted: 1, resumed: 0, reopened: 0 }) && (await runsOf(w.u)).map((r) => r.periodKey).join() === [1, 2].map((n) => `merge:${w.e.id}:${n}`).join());
      await fail(`merge:${w.e.id}:2`);
      const back = await S.retryMerges(w.u);
      const e1 = await edgeOf(w.e.id);
      check("retry: two failed runs since his decision → the proposal is his again", eq(back, { restarted: 0, resumed: 0, reopened: 1 }) && e1.status === "proposed" && e1.decidedAt === null);
      await S.acceptMerge(w.u, w.e.id, new Date());
      await fail(`merge:${w.e.id}:3`);
      check("retry: a re-accepted edge retries afresh (run 4)", eq(await S.retryMerges(w.u), { restarted: 1, resumed: 0, reopened: 0 }) && (await runsOf(w.u)).length === 4);
      const n = await W.mkUser();
      const five = [];
      for (const name of ["Varianz", "Spannweite", "Quartilsabstand", "Median", "Mittelwert"]) five.push(await pair(name, {}, {}, n));
      for (const [i, p] of five.entries()) await prisma.conceptEdge.update({ where: { id: p.e.id }, data: { status: "accepted", decidedAt: new Date(Date.now() - (5 - i) * 60_000) } });
      const first = await S.retryMerges(n);
      const started = new Set((await runsOf(n)).map((r) => r.periodKey));
      check("retry: an accepted edge without a run gets run 1; at most 4 a night, oldest decision first", eq(first, { restarted: 4, resumed: 0, reopened: 0 })
        && five.slice(0, 4).every((p) => started.has(`merge:${p.e.id}:1`)) && !started.has(`merge:${five[4].e.id}:1`));
      check("retry: the next night takes the fifth", eq(await S.retryMerges(n), { restarted: 1, resumed: 0, reopened: 0 }));
      const gone = await pair("Interquartilsabstand");
      await prisma.conceptEdge.update({ where: { id: gone.e.id }, data: { status: "accepted", decidedAt: new Date() } });
      await prisma.concept.update({ where: { id: gone.source.id }, data: { buildState: "pending" } });
      check("retry: ends no longer offerable → proposed, no run", eq(await S.retryMerges(gone.u), { restarted: 0, resumed: 0, reopened: 1 }) && !(await runsOf(gone.u)).length);
    }

    // §7 resume
    {
      const w = await pair();
      const old = await fact(w.u, w.target, "Die Standardabweichung ist die Wurzel aus der Varianz.", { facet: "definition", type: "definition", value: "Wurzel aus der Varianz" });
      const s = [await fact(w.u, w.source, "Standardabweichung = Wurzel aus der Varianz", { facet: "definition", type: "definition", value: "Wurzel aus der Varianz", page: 1 }),
        await fact(w.u, w.source, "Sie misst die Streuung um den Mittelwert.", { page: 2 }), await fact(w.u, w.source, "Sie wächst mit der Spannweite.", { page: 3 }),
        await fact(w.u, w.source, "Sie hat dieselbe Einheit wie die Messwerte.", { page: 4, status: "anchored", match: "fuzzy" })];
      await S.acceptMerge(w.u, w.e.id, new Date());
      await prisma.concept.update({ where: { id: w.source.id }, data: { mergedIntoId: w.target.id } });
      await prisma.conceptFact.update({ where: { id: s[1].id }, data: { conceptId: w.target.id, handle: "F900", revFrom: 2 } });
      await prisma.conceptRun.updateMany({ where: { userId: w.u }, data: { status: "failed", completedAt: new Date() } });
      check("resume: a cut merge (source already merged into the target) → a resolve-only run", eq(await S.retryMerges(w.u), { restarted: 0, resumed: 1, reopened: 0 }));
      const run = (await runsOf(w.u))[1];
      const input = JSON.parse(run?.input ?? "{}");
      check("resume: run merge:<edge>:2, the remaining facts uncovered, the resolve alone", run?.periodKey === `merge:${w.e.id}:2` && eq(input.parts, []) && eq(input.uncovered, [s[0].id, s[2].id])
        && eq(input.targetFactIds, [old.id]) && eq(run?.tasks.map((t) => t.role), ["resolve"]));
      const out = await applyMerge(w.u, input, [], { taskId: "task-resume", now: new Date() });
      const facts = await prisma.conceptFact.findMany({ where: { userId: w.u }, orderBy: { page: "asc" } });
      const onTarget = facts.filter((f) => f.conceptId === w.target.id);
      check("resume: applied — the duplicate stays on the source, the rest moved once each", out.status === "applied" && out.duplicates === 1 && out.added === 2
        && eq(onTarget.map((f) => f.id).sort(), [old.id, s[1].id, s[2].id, s[3].id].sort()) && new Set(onTarget.map((f) => f.handle)).size === 4
        && facts.find((f) => f.id === s[0].id)?.status === "duplicate" && facts.find((f) => f.id === s[0].id)?.dupOfId === old.id, out);
      const revs = await prisma.conceptCardRevision.findMany({ where: { conceptId: w.target.id } });
      check("resume: one merge revision, n + 1, noted merged_from", revs.length === 1 && revs[0].rev === 2 && revs[0].reason === "merge" && revs[0].note === `merged_from:${w.source.id}` && revs[0].taskId === "task-resume");
      check("resume: the edge applied; a repeat → already, no second revision", (await edgeOf(w.e.id)).status === "applied"
        && (await applyMerge(w.u, input, [], { taskId: "task-again", now: new Date() })).status === "already" && (await prisma.conceptCardRevision.count({ where: { conceptId: w.target.id } })) === 1);
    }

    // §8 a never-rebuilt ladder end
    {
      const u = await W.mkUser();
      const l2 = await lecture(u, "VL 2 Streuungsmaße", 2, { lane: "ladder", buildState: "legacy" }), l5 = await lecture(u, "VL 5 Streuung und Stichprobe", 5);
      const card = js({ v: 1, definition: "Wurzel aus der Varianz", plans: ["-"] });
      const lad = await concept(u, l2.id, "Standardabweichung", { lane: "ladder", cardKind: null, cardRev: 0, buildState: "", card, tracked: true, level: 3, version: 4 });
      const team = await concept(u, l5.id, "Standardabweichung");
      await fact(u, team, "Sie misst die Streuung um den Mittelwert.");
      const e = await edge(u, team.id, lad.id);
      check("ladder end: a never-rebuilt card waits — his tap → state, no run", (await S.acceptMerge(u, e.id)).status === "state" && !(await runsOf(u)).length);
      await prisma.conceptEdge.update({ where: { id: e.id }, data: { status: "accepted", decidedAt: new Date() } });
      const forced = { edgeId: e.id, targetId: lad.id, sourceId: team.id, type: "SAME_AS", targetFactIds: [], parts: [], uncovered: [] };
      const out = await applyMerge(u, forced, [], { taskId: "t-ladder", now: new Date() });
      const after = await prisma.concept.findUniqueOrThrow({ where: { id: lad.id } });
      check("ladder end: an apply refuses it (edge back to proposed), nothing moved, its v1 card kept", out.status === "state" && (await edgeOf(e.id)).status === "proposed" && (await edgeOf(e.id)).decidedAt === null
        && after.card === card && after.version === 4 && after.cardRev === 0 && !(await prisma.concept.findUniqueOrThrow({ where: { id: team.id } })).mergedIntoId
        && !(await prisma.conceptCardRevision.count({ where: { userId: u } })));
      check("ladder end: Nachbauen still enters it", await enterBuild(u, lad.id, "run-nachbauen", { kind: "Construct", tier: "T1", pageFrom: 1, pageTo: 2 }));
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
