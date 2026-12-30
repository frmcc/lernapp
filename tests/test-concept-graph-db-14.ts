// @suite conceptgraphdb
// P15 — the last review before the P15 commit (2026-10-15): what the fact a merge leaves standing replays
// (`concept-merge-units.ts › standSurvivor`, `› familyEvents`), each finding with its counter-case, on a throwaway SQLite
// (tests/team-upload-harness.ts › openWorld; no model call). Statistics only („Statistik I“).
// SECTIONS (grep "  // §"): §1 a chain whose middle fact never answered · §2 the order of a day's answers, one Runde ·
// §3 a fact he muted keeps its own answers.
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const W = await openWorld("concept-graph-db-14");
  const { prisma } = W;
  try {
    // [owner, 2026-10-20] the graph's visible half is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [S, { applyMerge }, { loadPlanData }, { replayUnit }, { unitEvents }, { berlinDateOfDay, berlinDayNumber, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-plan-load"),
      import("../src/lib/concepts/concept-memory-replay"), import("../src/lib/concepts/concept-memory-events"), import("../src/lib/concepts/concept-days")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    let seq = 0;
    const lecture = (u: string, title: string, ago: number) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...MOD, title, lane: "team", buildState: "ready", createdAt: date(T0 - ago) } });
    type C = { id: string; lectureId: string };
    const concept = async (u: string, title: string, ago: number): Promise<C> => prisma.concept.create({
      data: { userId: u, lectureId: (await lecture(u, title, ago)).id, ...MOD, handle: `K${++seq}`, name: "Varianz", rank: "A", card: "{}", lane: "team", cardKind: "Definition", tier: "T1",
        cardRev: 1, buildState: "built" },
    });
    const DEF = { type: "definition", facet: "definition", subject: "Varianz", value: "mittlere quadrierte Abweichung", text: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert." };
    const fact = (u: string, c: C, extra: object = {}) => prisma.conceptFact.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, moduleCode: MOD.moduleCode, handle: `F${++seq}`, ...DEF, anchor: DEF.text, page: seq % 9 + 1, status: "verified",
        match: "exact", tier: "T2", ...extra },
    });
    /** A fact row as the upload leaves it: introduced, never answered (its intake day T0 + 3). */
    const row = (u: string, c: C, unitId: string, extra: object = {}) => prisma.conceptMemory.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, ...MOD, unitKind: "fact", unitId, tier: "T2", phase: "new", reps: 0, stability: 1, lastReviewAt: null,
        ladderDueDate: date(T0 + 3), nextReviewDate: date(T0 + 3), ...extra },
    });
    const tg = (x: object) => js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...x });
    type Answer = { day: number; ok?: boolean; hour?: number; runde?: string };
    /** His reverse cue on fact `f`, answered as listed (right unless `ok` false; 10:00 unless `hour`; a Runde of its own unless `runde`). */
    const answers = async (u: string, c: C, f: { id: string }, list: Answer[]) => {
      const it = await prisma.conceptItem.create({ data: { userId: u, ...MOD, lectureId: c.lectureId, conceptId: c.id, family: "reverse_cue", lane: "quick", text: "Wie heißt die mittlere quadrierte Abweichung?",
        secret: js({ family: "reverse_cue" }), targets: tg({ facts: [f.id], primary: { kind: "fact", id: f.id } }), dedupeKey: `q:${++seq}:${f.id}`, status: "live" } });
      for (const [i, a] of list.entries()) {
        await prisma.conceptAttempt.create({ data: { userId: u, itemId: it.id, clientAttemptId: `ca-${++seq}`, rundeId: a.runde ?? null, studyDay: a.day, submittedAt: new Date(date(a.day).getTime() + (a.hour ?? 10) * 36e5),
          signalSentAt: date(a.day + 1), gradedAt: date(a.day), status: "graded", verdict: a.ok === false ? "wrong" : "correct", grader: "code", climbContext: i ? "spaced" : "intake" } });
      }
    };
    const on = (days: number[]): Answer[] => days.map((day) => ({ day }));
    /** Every row as his answers left it (the live signals' replay of each fact's own history). */
    const settle = async (u: string, facts: { id: string }[]) => { for (const f of facts) await replayUnit(u, "fact", f.id, await unitEvents(u, { kind: "fact", id: f.id }), NOW); };
    const edge = (u: string, from: C, to: C) => prisma.conceptEdge.create({ data: { userId: u, fromId: from.id, toId: to.id, type: "SAME_AS", basis: "name", origin: "linker",
      status: "proposed", fromModule: MOD.moduleCode, toModule: MOD.moduleCode } });
    /** His tap on `from`'s proposal onto `to`, and the merge's resolve — by code, or with the reviser's REFINE `[new, old]` (fact ids). */
    const merge = async (u: string, from: C, to: C, refine: [string, string] | null = null) => {
      const e = await edge(u, from, to);
      const acc = await S.acceptMerge(u, e.id, NOW);
      if (acc.status !== "accepted") throw new Error(`not accepted: ${acc.status}`);
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge", periodKey: { startsWith: `merge:${e.id}:` } } });
      const parts = refine ? [{ part: 1 as const, reply: { refine: [{ newKey: "F1", oldKey: "E1", note: "genauer" }], conflict: [], distinct: [] }, keyMap: { F1: refine[0], E1: refine[1] } }] : [];
      const out = await applyMerge(u, JSON.parse(run.input), parts, { taskId: `task-${++seq}`, now: NOW });
      if (out.status !== "applied") throw new Error(`not applied: ${out.status}`);
      return out;
    };
    const memOf = (id: string) => prisma.conceptMemory.findFirst({ where: { unitKind: "fact", unitId: id } });
    const rel = (d: Date | null | undefined, f: (x: Date) => number) => (d ? f(d) - T0 : null);
    const brief = (m: Awaited<ReturnType<typeof memOf>>) => m && { phase: m.phase, reps: m.reps, lapses: m.lapses, stability: +m.stability.toFixed(2), last: rel(m.lastReviewAt, studyDayNumber),
      ladder: rel(m.ladderDueDate, berlinDayNumber), next: rel(m.nextReviewDate, berlinDayNumber), muted: m.muted, version: m.version };
    const planned = async (u: string, id: string) => (await loadPlanData(u, NOW, T0 + 60)).rows.some((r) => r.unitId === id);
    const X_DAYS = [T0 - 25, T0 - 21, T0 - 15, T0 - 9, T0 - 6];

    // §1 a chain X→K, then K→J, where K's copy never answered itself: its row holds the first merge's fold of X's answers,
    // so the second merge replays it onto j (COR-01, P15-FINAL-01: the trigger read K's own answers only)
    console.log("§1 a chain whose middle fact never answered");
    for (const middle of ["its row never answered", "row-less T3 (X's row moves onto it)", "answered once itself"] as const) {
      const u = await W.mkUser();
      const [J, K, X] = [await concept(u, "VL 1 Lagemaße", 50), await concept(u, "VL 2 Streuungsmaße", 40), await concept(u, "VL 5 Streuung und Stichprobe", 30)];
      const rowless = middle.startsWith("row-less"), once = middle === "answered once itself";
      const [j, k, x] = [await fact(u, J), await fact(u, K, rowless ? { tier: "T3" } : {}), await fact(u, X)];
      await row(u, J, j.id);
      if (!rowless) await row(u, K, k.id);
      await row(u, X, x.id);
      await answers(u, X, x, on(X_DAYS));
      if (once) await answers(u, K, k, on([T0 - 35]));
      await settle(u, [j, k, x]);
      await merge(u, X, K);
      const afterFirst = brief(await memOf(k.id));
      await merge(u, K, J);
      const [mj, mk] = [brief(await memOf(j.id)), brief(await memOf(k.id))];
      const reps = once ? 6 : 5;
      check(`K's copy ${middle}: after X→K it holds X's ${reps === 6 ? "5 and its own 1" : "5"}; after K→J j's row folds all ${reps} (last answer T0−6), live and planned; K's row muted`,
        afterFirst?.reps === reps && mj?.phase === "review" && mj.reps === reps && mj.last === -6 && !mj.muted && mk?.muted === true && await planned(u, j.id), { afterFirst, mj, mk });
    }
    {
      const u = await W.mkUser();
      const [J, K, X] = [await concept(u, "VL 1 Lagemaße", 50), await concept(u, "VL 2 Streuungsmaße", 40), await concept(u, "VL 5 Streuung und Stichprobe", 30)];
      const [j, k, x] = [await fact(u, J), await fact(u, K), await fact(u, X)];
      for (const [c, f] of [[J, j], [K, k], [X, x]] as const) await row(u, c, f.id);
      const before = brief(await memOf(j.id));
      await merge(u, X, K);
      await merge(u, K, J);
      const after = brief(await memOf(j.id));
      check("counter: a chain nobody answered — j's row as it was (new, its intake day, version)", js(after) === js(before) && after?.phase === "new", { before, after });
    }
    // … and a REFINE onto a fact whose row holds such a fold: X→J moves X's studied row onto J's row-less copy, then K's
    // copy refines it — the old fact retires, the refining one takes its history (with J's own answer, when it had one)
    for (const own of [false, true]) {
      const u = await W.mkUser();
      const [J, K, X] = [await concept(u, "VL 1 Lagemaße", 50), await concept(u, "VL 2 Streuungsmaße", 40), await concept(u, "VL 3 Streuung II", 30)];
      const j = await fact(u, J, { tier: "T3" }), x = await fact(u, X);
      const k = await fact(u, K, { value: "mittlere quadrierte Abweichung (Stichprobe: n − 1)", text: "Für die Stichprobe teilt die Varianz die Summe der quadrierten Abweichungen durch n − 1." });
      await row(u, K, k.id);
      await row(u, X, x.id);
      await answers(u, X, x, on([T0 - 25, T0 - 15, T0 - 5]));
      if (own) await answers(u, J, j, on([T0 - 45]));
      await settle(u, [k, x]);
      await merge(u, X, J);
      const out = await merge(u, K, J, [k.id, j.id]);
      const [mk, mj] = [brief(await memOf(k.id)), brief(await memOf(j.id))];
      check(`a REFINE of a fact holding X's fold${own ? " and its own answer" : ""}: the refining row folds ${own ? 4 : 3} answers (last T0−5), live; the old fact retired, its row muted`,
        out.refined === 1 && mk?.phase === "review" && mk.reps === (own ? 4 : 3) && mk.last === -5 && !mk.muted && mj?.muted === true
        && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: j.id } })).status === "retired", { mk, mj });
    }

    // §2 a family's answers in the order he gave them (COR-02): on T0−2 he answered both copies, one wrong, one right — the
    // first answer of the day decides (decideMemory drops a later one as `same_day`), whichever copy it was
    console.log("§2 the order of a day's answers, one Runde");
    const day2 = async (wrongFirst: boolean) => {
      const u = await W.mkUser();
      const [K, G] = [await concept(u, "VL 2 Streuungsmaße", 40), await concept(u, "VL 5 Streuung und Stichprobe", 30)];
      const [k, g] = [await fact(u, K), await fact(u, G)];
      await row(u, K, k.id); await row(u, G, g.id);
      await answers(u, K, k, [{ day: T0 - 30 }, { day: T0 - 20 }, { day: T0 - 2, hour: wrongFirst ? 19 : 8 }]);
      await answers(u, G, g, [{ day: T0 - 25 }, { day: T0 - 2, ok: false, hour: wrongFirst ? 8 : 19 }]);
      await settle(u, [k, g]);
      await merge(u, G, K);
      return brief(await memOf(k.id));
    };
    const [wrongFirst, rightFirst] = [await day2(true), await day2(false)];
    check("the copy's wrong answer at 08:00, the original's right one at 19:00 → a lapse: relearn, due now (both dates), reps 3, last T0−2",
      wrongFirst?.phase === "relearn" && wrongFirst.lapses === 1 && wrongFirst.reps === 3 && wrongFirst.last === -2 && (wrongFirst.next ?? 99) <= 0 && wrongFirst.ladder === wrongFirst.next, wrongFirst);
    check("counter: the original right at 08:00, the copy wrong at 19:00 → it grows: review, reps 4, no lapse, due weeks ahead",
      rightFirst?.phase === "review" && rightFirst.lapses === 0 && rightFirst.reps === 4 && (rightFirst.next ?? 0) > 30, rightFirst);

    // T1 copies (intake criterion 2 in one Runde): one right answer on each in the same Runde are two recalls of the fact
    // that stands — sessionCorrect counted per Runde across the family; in two Runden each stays one
    const intake = async (oneRunde: boolean) => {
      const u = await W.mkUser();
      const [K, G] = [await concept(u, "VL 2 Streuungsmaße", 40), await concept(u, "VL 5 Streuung und Stichprobe", 30)];
      const [k, g] = [await fact(u, K, { tier: "T1" }), await fact(u, G, { tier: "T1" })];
      await row(u, K, k.id, { tier: "T1" }); await row(u, G, g.id, { tier: "T1" });
      await answers(u, K, k, [{ day: T0 - 3, hour: 9, runde: "r-1" }]);
      await answers(u, G, g, [{ day: T0 - 3, hour: 10, runde: oneRunde ? "r-1" : "r-2" }]);
      await settle(u, [k, g]);
      const before = [brief(await memOf(k.id))?.phase, brief(await memOf(g.id))?.phase];
      await merge(u, G, K);
      return { before, k: brief(await memOf(k.id)) };
    };
    const [same, apart] = [await intake(true), await intake(false)];
    check("two T1 copies each answered right once in the same Runde (each learning on its own) → the fact that stands is introduced: review, reps 1",
      js(same.before) === js(["learning", "learning"]) && same.k?.phase === "review" && same.k.reps === 1 && same.k.last === -3, same);
    check("counter: the same two answers in two Runden → still learning, reps 0", apart.k?.phase === "learning" && apart.k.reps === 0, apart);

    // §3 the fact that stands is one he muted („Nicht mehr abfragen“): its row folds its own answers and the live copy's,
    // and stays muted — „Wieder abfragen“ brings back his whole history (P15-FINAL-02: the root always counts its own)
    console.log("§3 a fact he muted keeps its own answers");
    const rooted = async (muted: boolean) => {
      const u = await W.mkUser();
      const [K, X] = [await concept(u, "VL 2 Streuungsmaße", 40), await concept(u, "VL 3 Streuung II", 30)];
      const [k, x] = [await fact(u, K, { muted }), await fact(u, X)];
      await row(u, K, k.id, { muted }); await row(u, X, x.id);
      await answers(u, K, k, on([T0 - 45, T0 - 38]));
      await answers(u, X, x, on([T0 - 25, T0 - 15, T0 - 5]));
      await settle(u, [k, x]);
      const before = brief(await memOf(k.id))?.reps;
      await merge(u, X, K);
      return { before, k: brief(await memOf(k.id)), planned: await planned(u, k.id) };
    };
    const [mutedRoot, liveRoot] = [await rooted(true), await rooted(false)];
    check("his muted original (2 own answers) + a live studied copy (3) → one muted row folding all 5 (last T0−5), unplanned",
      mutedRoot.before === 2 && mutedRoot.k?.reps === 5 && mutedRoot.k.last === -5 && mutedRoot.k.muted && !mutedRoot.planned, mutedRoot);
    check("counter: the same world unmuted → a live row with the same fold, planned", liveRoot.k?.reps === 5 && !liveRoot.k.muted && liveRoot.planned
      && js({ ...mutedRoot.k, muted: false, version: 0 }) === js({ ...liveRoot.k, version: 0 }), { mutedRoot: mutedRoot.k, liveRoot: liveRoot.k });
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-14): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
