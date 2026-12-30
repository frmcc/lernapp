// @suite conceptgraphdb
// P15: the integration items' pure rules (`concept-integration.ts`); on a throwaway SQLite (tests/team-upload-harness.ts ›
// openWorld; no model call) the dial guards (`concept-memory-store.ts › reviewUnit`, `concept-memory-replay.ts ›
// reviseAttemptSignal`), the keep-once expiry (`concept-plan-load.ts`, `concept-plan-candidates.ts`) and K-I1. Statistics only.
// SECTIONS (grep "  // §"): §1 weeks and days · §2 the week's modules · §3 pairs · §4 forms · §5 draft checks ·
// §6 dial guards · §7 the plan's expiry · §8 the mock pool
import {
  INTEGRATION_ELEMENTS_MIN, INTEGRATION_PAIRS_MAX, checkIntegrationDraft, inLastDays, integrationDedupeKey, integrationExpiry, integrationForms, isUsablePair,
  pickIntegrationPairs, saturdayOfWeek, weekModules, type IntegrationCheckContext, type IntegrationDraft, type PairEdge, type WeekModuleCandidate,
} from "../src/lib/concepts/concept-integration";
import type { CardKind, EdgeType } from "../src/lib/concepts/concept-facts";
import type { AttemptSignal } from "../src/lib/concepts/concept-item-types";
import { isoWeekOf, weekdayOfIso } from "../src/lib/concepts/concept-team-periods";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const throws = (f: () => unknown) => { try { f(); return false; } catch (e) { return e instanceof RangeError; } };

function pure() {
  // §1 weeks and days
  console.log("§1 saturdayOfWeek, inLastDays, integrationExpiry");
  const sat = saturdayOfWeek;
  check("2026-W42 → 2026-10-17", sat("2026-W42") === "2026-10-17");
  check("W01 across a year: 2026-W01 → 2026-01-03, 2025-W01 → 2025-01-04", sat("2026-W01") === "2026-01-03" && sat("2025-W01") === "2025-01-04");
  check("W53 of a 53-week year: 2026-W53 → 2027-01-02, 2020-W53 → 2021-01-02", sat("2026-W53") === "2027-01-02" && sat("2020-W53") === "2021-01-02");
  check("round trip: a Saturday of its own ISO week",
    ["2026-W01", "2026-W42", "2026-W53", "2027-W01", "2028-W52"].every((w) => isoWeekOf(sat(w)) === w && weekdayOfIso(sat(w)) === 6));
  check("RangeError: W53 of a 52-week year, W00, W54, no W, w, padding, one digit, empty",
    ["2025-W53", "2026-W00", "2026-W54", "2026-42", "2026-w42", " 2026-W42", "2026-W4", ""].every((w) => throws(() => sat(w))));
  const E = 100, S = 1000;
  check("inLastDays: E−7 in, E−8 out, E in, E+1 out; any exam; none; its own n", inLastDays(93, [E]) && !inLastDays(92, [E]) && inLastDays(100, [E]) && !inLastDays(101, [E])
    && inLastDays(50, [E, 55]) && !inLastDays(50, []) && !inLastDays(95, [E], 3) && inLastDays(97, [E], 3));
  check("integrationExpiry: no exam → S+7; S+7 in the last days (E = S+14, S+10) → S", integrationExpiry(S, []) === S + 7 && integrationExpiry(S, [S + 14]) === S && integrationExpiry(S, [S + 10]) === S);
  check("integrationExpiry counter: E = S+15, or E before S+7 → S+7", integrationExpiry(S, [S + 15]) === S + 7 && integrationExpiry(S, [S + 6]) === S + 7);

  // §2 the week's modules
  console.log("§2 weekModules");
  const m = (moduleCode: string, examDays: number[], lastAuthoredDay: number | null, x: Partial<WeekModuleCandidate> = {}): WeekModuleCandidate =>
    ({ semester: 1, subjectMain: `Statistik ${moduleCode}`, moduleCode, examDays, lastAuthoredDay, pairCount: 3, ...x });
  const cands = [
    m("M1", [S + 30], null), m("M1", [S + 30], null, { semester: 2, subjectMain: "Statistik II" }),
    m("M2", [S + 5], null), m("M3", [S - 3], null), m("M4", [], S - 7), m("M5", [S + 40], null, { pairCount: 0 }),
    m("M6", [S - 10, S + 40], S - 14), m("M7", [S + 7], null), m("M8", [S + 8], S - 7),
    m("M9", [S + 2], null, { semester: 3 }), m("M9", [S + 50], S - 21),
    m("MA", [S + 50], S - 30, { subjectMain: "Wahrscheinlichkeit" }), m("MA", [S + 50], S - 30, { subjectMain: "Deskriptive Statistik" }),
  ];
  const keys = weekModules(cands, S, 99).map((x) => `${x.moduleCode}/${x.semester}/${x.subjectMain}`);
  const has = (code: string) => keys.some((k) => k.startsWith(`${code}/`));
  check("turn order: never authored first, then the longest wait; one per code after the filters (M9: semester 1), tie → A→Z",
    eq(keys, ["M1/2/Statistik II", "MA/1/Deskriptive Statistik", "M9/1/Statistik M9", "M6/1/Statistik M6", "M4/1/Statistik M4", "M8/1/Statistik M8"]), keys);
  check("out: exam S+5, S+7, all past, no pair; in: S+8, no exam, one past + one ahead",
    !has("M2") && !has("M7") && !has("M3") && !has("M5") && has("M8") && has("M4") && has("M6"));
  check("max 2 → the first two, 0 → none; a tie on the wait → moduleCode", eq(weekModules(cands, S, 2).map((x) => x.moduleCode), ["M1", "MA"]) && !weekModules(cands, S, 0).length
    && eq(weekModules([m("MZ", [], S - 7), m("MB", [], S - 7)], S, 2).map((x) => x.moduleCode), ["MB", "MZ"]));

  // §3 pairs
  console.log("§3 isUsablePair, pickIntegrationPairs");
  const TYPES: EdgeType[] = ["RIVAL_OF", "EVIDENCE_FOR", "EVIDENCE_AGAINST", "EXPLAINS", "USES_METHOD", "CONFUSED_WITH", "DEPENDS_ON"];
  check("active: the seven types; SAME_AS and EXTENDS (merges) never",
    TYPES.every((type) => isUsablePair({ type, status: "active" })) && !isUsablePair({ type: "SAME_AS", status: "active" }) && !isUsablePair({ type: "EXTENDS", status: "active" }));
  check("proposed: only EXPLAINS and EVIDENCE_*; accepted, applied, rejected, removed never",
    TYPES.filter((type) => isUsablePair({ type, status: "proposed" })).join() === "EVIDENCE_FOR,EVIDENCE_AGAINST,EXPLAINS"
    && ["accepted", "applied", "rejected", "removed"].every((status) => !isUsablePair({ type: "RIVAL_OF", status })));
  const e = (id: string, type: EdgeType, status: string, span: "module" | "lecture" | "same", createdAt: number): PairEdge => ({
    id, type, basis: "source", status: status as PairEdge["status"], fromId: `${id}-a`, toId: `${id}-b`, fromLectureId: "L1", toLectureId: span === "same" ? "L1" : "L2",
    fromModule: "M24", toModule: span === "module" ? "M25" : "M24", createdAt,
  });
  const A = "active";
  const edges = [
    e("e1", "RIVAL_OF", A, "same", 1), e("e2", "CONFUSED_WITH", A, "module", 2), e("e3", "EVIDENCE_FOR", "proposed", "module", 3),
    e("e4", "SAME_AS", A, "module", 0), e("e5", "EXTENDS", A, "module", 0), e("e6", "DEPENDS_ON", A, "lecture", 4),
    e("e7", "EXPLAINS", A, "module", 9), e("e8", "USES_METHOD", A, "lecture", 5), e("e9", "RIVAL_OF", A, "module", 6),
    e("e10", "RIVAL_OF", A, "module", 7), e("e11", "CONFUSED_WITH", "proposed", "module", 0), e("e12", "RIVAL_OF", "rejected", "module", 0),
    e("e1", "RIVAL_OF", A, "module", 0), { ...e("e13", "EXPLAINS", A, "module", 0), toId: "e13-a" },
  ];
  const picked = (max?: number, used = new Map([["e9", 2]])) => pickIntegrationPairs(edges, used, max).map((x) => x.id);
  check("active reasoning (modules, uses, age) → lectures → lecture → CONFUSED_WITH → DEPENDS_ON → proposed",
    eq(picked(99), ["e10", "e7", "e9", "e8", "e1", "e2", "e6", "e3"]), picked(99));
  check("never SAME_AS/EXTENDS, proposed confusion, rejected, self-edge; an id once",
    !picked(99).some((id) => ["e4", "e5", "e11", "e12", "e13"].includes(id)) && picked(99).filter((id) => id === "e1").length === 1);
  check(`max: default ${INTEGRATION_PAIRS_MAX}, 2 → the first two; used: e10 ×3 falls behind e7, e9`, picked().length === INTEGRATION_PAIRS_MAX && eq(picked(2), ["e10", "e7"])
    && eq(picked(3, new Map([["e10", 3], ["e9", 2]])), ["e7", "e9", "e10"]));
  check("an active DEPENDS_ON in one lecture before a proposed EXPLAINS across modules",
    eq(pickIntegrationPairs([e("p", "EXPLAINS", "proposed", "module", 0), e("d", "DEPENDS_ON", "active", "same", 9)], new Map()).map((x) => x.id), ["d", "p"]));

  // §4 forms
  console.log("§4 integrationForms");
  const KIND: Record<string, CardKind> = { a: "Theory", b: "Theory", s: "Study", m: "Method", p: "Procedure", k: "Construct", d: "Definition" };
  const pr = (type: EdgeType, from: string, to: string, cross = false): PairEdge => ({ ...e(`${from}${to}`, type, "active", cross ? "lecture" : "same", 0), fromId: from, toId: to });
  const forms = (pairs: PairEdge[], want: number, open = false, recent: string[] = []) => integrationForms(pairs, (id) => KIND[id] ?? null, open, recent as never, want);
  const possible = (...pairs: PairEdge[]) => [...new Set(forms(pairs, 9))].join(), ab = pr("RIVAL_OF", "a", "b");
  check("duel: a RIVAL_OF pair", possible(ab) === "duel,case");
  check("study_chain: EVIDENCE_* with a Study end (two theories: none)", possible(pr("EVIDENCE_AGAINST", "s", "a")) === "study_chain,case" && possible(pr("EVIDENCE_FOR", "a", "b")) === "case");
  check("methods_lens: USES_METHOD, a Method or a Procedure end",
    [pr("USES_METHOD", "s", "d"), pr("CONFUSED_WITH", "p", "d"), pr("DEPENDS_ON", "d", "m")].every((x) => possible(x) === "methods_lens,case"));
  check("study_design: Theory or Construct + Method among all pairs' nodes", possible(ab, pr("CONFUSED_WITH", "m", "d")) === "duel,methods_lens,study_design,case"
    && possible(pr("DEPENDS_ON", "k", "m")).includes("study_design") && !possible(pr("DEPENDS_ON", "k", "p")).includes("study_design"));
  check("synthesis: a pair across two lectures", possible(pr("DEPENDS_ON", "d", "k", true)) === "synthesis,case");
  const rich = [pr("RIVAL_OF", "a", "b", true), pr("EVIDENCE_FOR", "s", "a")];
  check("priority and want", eq(forms([...rich, pr("USES_METHOD", "s", "m")], 6), ["duel", "study_chain", "methods_lens", "study_design", "synthesis", "case"])
    && eq(forms(rich, 2), ["duel", "study_chain"]));
  check("recent last: duel, study_chain recent → synthesis, case, duel", eq(forms(rich, 3, false, ["duel", "study_chain"]), ["synthesis", "case", "duel"]));
  check("long_answer only with the open format, once; case fills", eq(forms([pr("CONFUSED_WITH", "d", "k")], 3, true), ["case", "long_answer", "case"])
    && eq(forms([pr("CONFUSED_WITH", "d", "k")], 3), ["case", "case", "case"]) && eq(forms([ab], 2, true, ["duel", "case"]), ["long_answer", "duel"]));
  check("no pair → none; want 0 → none", !forms([], 2).length && !forms([ab], 0).length);

  // §5 draft checks
  console.log("§5 checkIntegrationDraft, integrationDedupeKey");
  const fact = (id: string, conceptId: string, type: string, status = "verified") => ({ id, conceptId, type, status }) as IntegrationCheckContext["facts"][string];
  const TEXT = "Häufigkeit oder Überzeugung: Welches Ergebnis der Simulationsstudie zur Überdeckung von Konfidenzintervallen entscheidet, und wie?";
  const ctx = (o: Partial<IntegrationCheckContext> = {}): IntegrationCheckContext => ({
    pairs: { P1: ab, P2: pr("EVIDENCE_FOR", "s", "a"), P3: pr("CONFUSED_WITH", "k", "d") }, nodes: { N1: "a", N2: "b", N3: "s", N4: "k", N5: "d" },
    facts: { F1: fact("f1", "a", "prediction"), F2: fact("f2", "b", "prediction"), F3: fact("f3", "s", "result"), F4: fact("f4", "s", "design", "anchored"),
      F5: fact("f5", "k", "definition"), F6: fact("f6", "a", "property"), F7: fact("f7", "s", "design") },
    openFormat: false, previous: [], ...o,
  });
  const el = (...keys: string[]) => keys.map((k) => ({ factKeys: k ? [k] : [], kind: "fact" }));
  const duel: IntegrationDraft = { form: "Duel", pair: "p1", nodes: ["N1", "n2", "N3"], text: TEXT, elements: el("F1", "F2", "F3"), deciding: "f3", rubric: null };
  const rubric = (ids = ["claim", "EVIDENCE", "ALTERNATIVE", "LIMIT"], points = [2, 3, 1, 2], facts = ["F1"]) => ids.map((id, i) => ({ id, points: points[i], facts }));
  const res = (d: Partial<IntegrationDraft>, c = ctx()) => { const r = checkIntegrationDraft({ ...duel, ...d }, c); return r.ok ? `ok:${r.form}` : r.reason; };
  const lc = ctx({ openFormat: true });
  const long = (r: ReturnType<typeof rubric> | null) => res({ form: "long_answer", rubric: r }, lc);
  const R3 = ["CLAIM", "EVIDENCE", "ALTERNATIVE"], pts = (p: number[]) => rubric(undefined, p);
  check("a duel passes: keys and form case-insensitive; a third node linked to an end", res({}) === "ok:duel");
  check("form: not an integration form; counter: CASE (no DECIDING needed)", res({ form: "Debatte" }) === "form" && res({ form: " CASE ", deciding: null }) === "ok:case");
  check("long_answer without the open format; counter: with it", res({ form: "long_answer", rubric: rubric() }) === "long_answer" && long(rubric()) === "ok:long_answer");
  check("pair: not a pair of the call (first failure wins over a bad text)", res({ pair: "P9" }) === "pair" && res({ pair: "P9", text: "kurz" }) === "pair");
  check("nodes: one, four, an unknown key, one twice", ["N1", "N1,N2,N3,N4", "N1,N9", "N1,N2,n1"].every((n) => res({ nodes: n.split(",") }) === "nodes"));
  check("nodes: an end missing; a third sharing no pair with an end; counter: the two ends alone",
    res({ nodes: ["N1", "N3"], elements: el("F1", "F3", "F6") }) === "nodes" && res({ nodes: ["N1", "N2", "N4"], elements: el("F1", "F2", "F5") }) === "nodes"
    && res({ nodes: ["N2", "N1"], elements: el("F1", "F2", "F6"), deciding: "F3" }) === "ok:duel");
  check(`elements: an unknown fact; ${INTEGRATION_ELEMENTS_MIN - 1} citing + one citing none; counter: a third citing one`,
    res({ elements: el("F1", "F2", "F9") }) === "elements" && res({ elements: el("F1", "F3", "") }) === "elements" && res({ elements: el("F1", "F3", "", "F2") }) === "ok:duel");
  check("per_node: no element on N2", res({ elements: el("F1", "F6", "F3") }) === "per_node");
  check("deciding: missing, a prediction, an anchored design; counter: a verified design",
    [null, "F1", "F4"].every((deciding) => res({ deciding }) === "deciding") && res({ deciding: "F7" }) === "ok:duel");
  check("rubric: 3 parts, 5, one twice, a foreign id, none; 0, 4, 1.5 points; an unknown fact",
    [rubric(R3), rubric([...R3, "LIMIT", "FAZIT"], [1, 1, 1, 1, 1]), rubric(["CLAIM", ...R3]), rubric([...R3, "FAZIT"]), null, pts([0, 2, 2, 2]), pts([4, 2, 2, 2]),
      pts([1.5, 2, 2, 2]), rubric(undefined, undefined, ["F99"])].every((r) => long(r) === "rubric"));
  check("rubric counter: 1 and 3 points, any order", long(rubric(["LIMIT", "CLAIM", "ALTERNATIVE", "EVIDENCE"], [1, 3, 1, 3])) === "ok:long_answer");
  check("text: too short, answer options, a near-duplicate; counter: another earlier text",
    res({ text: "Warum gilt das?" }) === "text" && res({ text: `${TEXT}\nA) Grenzwert\nB) Überzeugung\nC) beides` }) === "text" && res({}, ctx({ previous: [TEXT] })) === "text"
    && res({}, ctx({ previous: ["Wie hängt der Standardfehler vom Stichprobenumfang ab?"] })) === "ok:duel");
  check("the detail names the key; an inherited name (constructor) is no key",
    (() => { const r = checkIntegrationDraft({ ...duel, nodes: ["N1", "N9"] }, ctx()); return !r.ok && r.detail.includes("N9"); })() && res({ pair: "constructor" }) === "pair");
  check("integrationDedupeKey", integrationDedupeKey("2026-W42", "M24", 2) === "int:2026-W42:M24:2");
}

async function db() {
  const W = await openWorld("concept-graph-db-5");
  const { prisma } = W;
  try {
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;   // owner 2026-10-20
    const [store, replay, ev, { dayOfIso }, { berlinDateOfDay, berlinDayNumber }, { loadPlanData }, { planInputFor }, { assembleMock }] = await Promise.all([
      import("../src/lib/concepts/concept-memory-store"), import("../src/lib/concepts/concept-memory-replay"), import("../src/lib/concepts/concept-memory-events"),
      import("../src/lib/concepts/concept-calendar"), import("../src/lib/concepts/concept-days"), import("../src/lib/concepts/concept-plan-load"),
      import("../src/lib/concepts/concept-plan-candidates"), import("../src/lib/concepts/concept-mock-blueprint")]);
    const [TUE, WED, THU, FRI, SAT, SAT2] = ["2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-24"].map(dayOfIso);
    const at = (day: number, hours = 10) => new Date(berlinDateOfDay(day).getTime() + hours * 3_600_000);
    const dd = (d: Date | null) => (d ? berlinDayNumber(d) : null);
    const M = { semester: 1, subjectMain: "Inferenzstatistik", moduleCode: "M24" };
    let seq = 0;
    const world = async () => {
      const u = await W.mkUser();
      const l = await prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...M, title: "Schätzen", lane: "team", createdAt: at(WED - 10) } });
      const kern = async (name: string, d: Record<string, unknown>) => {
        const c = await prisma.concept.create({ data: { userId: u, lectureId: l.id, ...M, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory", kern: true } });
        await prisma.conceptMemory.create({ data: { userId: u, conceptId: c.id, lectureId: l.id, ...M, unitKind: "core", unitId: c.id, tier: "T1", ...d } });
        return c.id;
      };
      const item = (family: string, targets: object, x: Record<string, unknown> = {}) => prisma.conceptItem.create({
        data: { userId: u, ...M, lectureId: family === "integration" ? null : l.id, conceptId: null, family, lane: family === "integration" ? "integration" : family === "deep" ? "depth" : "breadth",
          text: "Warum sinkt der Standardfehler mit n?", secret: "{}", targets: js(targets), dedupeKey: `k${++seq}`, status: "live", ...x } });
      const recall = (id: string) => item("forward_cue", { cores: [id], primary: { kind: "core", id } }, { form: "core", conceptId: id });
      return { u, kern, item, recall };
    };
    type Item = Awaited<ReturnType<Awaited<ReturnType<typeof world>>["item"]>>;
    /** An attempt row and its signal (integration: deep-graded pass/fail + RECALL; a cue: code-graded). */
    const answer = async (u: string, it: Item, day: number, o: { verdict: string; recall?: 0 | 1 | 2; ctx?: "spaced" | "in_session"; runde?: string; sc?: number; hours?: number }): Promise<AttemptSignal> => {
      const id = `att${++seq}`, ctx = o.ctx ?? "spaced", family = it.family as AttemptSignal["family"], deep = family === "integration", binary = o.verdict === "pass" || o.verdict === "fail";
      const submittedAt = at(day, o.hours ?? 10);
      const shared = { recall: o.recall ?? null, confidence: deep ? "sure" as const : null, guessFlag: false, audit: "none" as const, requeueIndex: ctx === "in_session" ? 1 : 0, studyDay: day };
      await prisma.conceptAttempt.create({ data: { ...shared, id, userId: u, itemId: it.id, clientAttemptId: `c-${id}`, rundeId: o.runde ?? `r-${day}`, mode: "practice", climbContext: ctx,
        status: "graded", grader: deep ? "deep" : "code", verdict: o.verdict, mastery: deep ? 80 : null, submittedAt } });
      return { ...shared, attemptId: id, userId: u, itemId: it.id, family, lane: it.lane as AttemptSignal["lane"], depth: null, unitRefs: ev.unitRefsOf(family, ev.targetsOf(it.targets)),
        codeGraded: !deep, closed: false, outcome: binary ? null : (o.verdict as AttemptSignal["outcome"]), op: null, pass: binary ? o.verdict === "pass" : null, masteryShown: deep ? 80 : null,
        gaveUp: false, climbContext: ctx, answerMs: 60_000, void: false, sessionCorrect: o.sc ?? (o.verdict === "correct" ? 1 : 0), retry: false, errorRoute: null,
        confusedWithConceptId: null, form: it.form ?? "", mockId: null, at: submittedAt.toISOString() };
    };
    const concept = (id: string) => prisma.concept.findUniqueOrThrow({ where: { id } });
    const coreRow = (id: string) => prisma.conceptMemory.findFirstOrThrow({ where: { unitKind: "core", unitId: id } });
    type Row = Awaited<ReturnType<typeof concept>>;
    const untouched = (c: Row) => c.depth === 0 && c.depthPasses === 0 && c.depthLastPassAt === null && c.depthLastDeepAt === null && c.version === 0;
    const credited = (c: Row, day: number) => c.depth === 2 && c.depthPasses === 0 && dd(c.depthLastPassAt) === day;
    const due = (day: number) => ({ ladderDueDate: berlinDateOfDay(day), nextReviewDate: berlinDateOfDay(day) });
    const reviewing = { phase: "review", stability: 5, reps: 2, lastReviewAt: at(WED - 5), ...due(WED) }, fresh = { phase: "new", ...due(TUE) };

    // §6 dial guards
    console.log("§6 dial guards: the core row moves, never the depth dial");
    const w = await world();
    const [K1, K2] = [await w.kern("Konfidenzintervall", reviewing), await w.kern("Standardfehler", reviewing)];
    const r1 = await store.applyAttemptSignal(await answer(w.u, await w.item("integration", { cores: [K1], edges: ["e-1"] }, { form: "case" }), WED, { verdict: "pass", recall: 2 }));
    const row1 = await coreRow(K1), k1 = await concept(K1);
    check("the Kern's core row grows (reps 3, reviewed today, both dates on)",
      r1.applied && r1.units[0].outcome === "grow" && row1.reps === 3 && dd(row1.lastReviewAt) === WED && (dd(row1.ladderDueDate) ?? 0) > WED && (dd(row1.nextReviewDate) ?? 0) > WED, r1.units);
    check("…its depth state untouched (version 0); no deep update", untouched(k1) && r1.depth === null, k1);
    const r2 = await store.applyAttemptSignal(await answer(w.u, await w.recall(K2), WED, { verdict: "correct" }));
    const k2 = await concept(K2);
    check("counter: a grown quick core recall credits depth 1 (depth 2, that day)", r2.units[0].outcome === "grow" && credited(k2, WED) && k2.version === 1, k2);

    const plan = ev.dialPlanningFor(w.u, at(FRI));
    const [K3, K4] = [await w.kern("Punktschätzer", fresh), await w.kern("Erwartungstreue", fresh)];
    const i3 = await answer(w.u, await w.item("integration", { cores: [K3] }, { form: "synthesis" }), TUE, { verdict: "fail", recall: 0 });
    await store.applyAttemptSignal(i3);
    await prisma.conceptAttempt.update({ where: { id: i3.attemptId }, data: { verdict: "pass", recall: 2 } });
    const v3 = await replay.reviseAttemptSignal({ ...i3, pass: true, recall: 2 }, i3, plan);
    check("raised to a pass: the core replays to its intake via the integration item…",
      v3.units[0].outcome === "replayed" && v3.units[0].decisions[0]?.outcome === "intro" && (await coreRow(K3)).reps === 1, v3.units);
    check("…and the depth state stays untouched (no intake credit)", untouched(await concept(K3)) && v3.depth === null);
    const QC4 = await w.recall(K4);
    await store.applyAttemptSignal(await answer(w.u, QC4, TUE, { verdict: "correct", runde: "k4", sc: 1 }));
    const q2 = await answer(w.u, QC4, TUE, { verdict: "wrong", ctx: "in_session", runde: "k4", sc: 1, hours: 11 });
    await store.applyAttemptSignal(q2);
    check("counter, before: 1 of 2 intake answers right → no credit", untouched(await concept(K4)));
    await prisma.conceptAttempt.update({ where: { id: q2.attemptId }, data: { verdict: "correct" } });
    const v4 = await replay.reviseAttemptSignal({ ...q2, outcome: "correct", sessionCorrect: 2 }, q2, plan);
    check("counter: a revised core recall completing the intake credits", v4.units[0].decisions[1]?.outcome === "intro" && credited(await concept(K4), TUE));

    const K6 = await w.kern("Teststärke", fresh);
    // Tuesday's integration answer (its Runde's day) submitted after Wednesday's recall
    const i6 = await answer(w.u, await w.item("integration", { cores: [K6] }, { form: "duel" }), TUE, { verdict: "pass", recall: 2, hours: 35 });
    const a6 = await answer(w.u, await w.recall(K6), WED, { verdict: "correct" });
    await store.applyAttemptSignal(i6);
    await store.applyAttemptSignal(a6);
    check("live: the integration answer introduced the core, Wednesday's recall credited", (await coreRow(K6)).reps >= 2 && credited(await concept(K6), WED));
    const v6 = await replay.reviseAttemptSignal({ ...a6 }, a6, plan);
    check("revised in day order: the credit stays Wednesday's, not the integration Tuesday's",
      v6.units[0].decisions.map((d) => d.day).join() === `${TUE},${WED}` && credited(await concept(K6), WED), v6.units[0].decisions);

    // §7 the plan's expiry
    console.log("§7 kept once, then retired");
    const p = await world();
    const int = (form: string, expiresDay: number | null) => p.item("integration", { cores: [] }, { form, expiresDay });
    const [gone, today, none, own, next, longThu, answered] = [await int("case", WED - 1), await int("duel", WED), await int("synthesis", null), await int("case", SAT),
      await int("study_chain", SAT2), await int("long_answer", THU), await int("case", SAT2)];
    await answer(p.u, answered, TUE, { verdict: "pass", recall: 2 });
    const D = await loadPlanData(p.u, at(WED), SAT2);
    const read = new Map(D.integration.map((x) => [x.id, x.expiresDay]));
    check("loadPlanData: expired yesterday out; today's, none, later ones in (with the day)",
      !read.has(gone.id) && read.get(today.id) === WED && read.get(none.id) === null && read.get(own.id) === SAT && read.get(next.id) === SAT2, [...read]);
    check("an answered integration item is never read", !read.has(answered.id));
    const keys = (day: number) => [...planInputFor(D, day).slots.keys()].filter((k) => k.startsWith("integration:")).map((k) => k.slice(12));
    const [sat1, sat2] = [keys(SAT), keys(SAT2)];
    check("its Saturday plans it, the next one's and one without expiry; today's not",
      sat1.includes(own.id) && sat1.includes(next.id) && sat1.includes(none.id) && !sat1.includes(today.id), sat1);
    check("the Saturday after its expiresDay plans it no more; the next one's still", !sat2.includes(own.id) && sat2.includes(next.id) && sat2.includes(none.id), sat2);
    check("a long answer any day up to its expiresDay: Wed, Thu yes, Fri no",
      keys(WED).includes(longThu.id) && keys(THU).includes(longThu.id) && !keys(FRI).includes(longThu.id) && !keys(WED).includes(own.id), keys(WED));

    // §8 the mock pool
    console.log("§8 the mock pool (K-I1)");
    const pool = async (withDeep: boolean) => {
      const x = await world();
      const K = await x.kern("Signifikanzniveau", reviewing);
      const exam = await prisma.exam.create({ data: { userId: x.u, semester: M.semester, subjectMain: M.subjectMain, date: berlinDateOfDay(WED + 21) } });
      await prisma.conceptModuleProfile.create({ data: { userId: x.u, ...M, examId: exam.id, formatMix: js({ case: 100 }), durationMin: 15, confirmedAt: at(WED - 5) } });
      const mock = await prisma.conceptMock.create({ data: { userId: x.u, ...M, examId: exam.id, plannedDay: berlinDateOfDay(WED + 14), durationMin: 15 } });
      const core = { cores: [K], primary: { kind: "core", id: K } };
      const integ = await x.item("integration", core, { form: "case", conceptId: K });
      const deep = withDeep ? await x.item("deep", core, { form: "vignette", depth: 3, conceptId: K }) : null;
      const bp = await assembleMock(x.u, mock.id, at(WED));
      const after = await prisma.conceptItem.findUniqueOrThrow({ where: { id: integ.id } });
      return { slots: bp?.blueprint.slots ?? [], integ: integ.id, deep: deep?.id ?? null, live: after.status === "live" && !after.holdout };
    };
    const only = await pool(false);
    check("only an integration item: the case slot stays fresh, the item live",
      only.slots.length === 1 && only.slots[0].fresh && only.slots[0].itemId === null && only.live, only.slots);
    const both = await pool(true);
    check("counter: a never-exposed depth-3 deep item fills it; integration stays live",
      both.slots.length === 1 && both.slots[0].itemId === both.deep && !both.slots.some((s) => s.itemId === both.integ) && both.live, both.slots);
  } finally {
    W.close();
  }
}

pure();
db().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (tests/test-concept-graph-db-5.ts): all checks passed");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
