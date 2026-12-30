// @suite conceptt1only
// „Nur Folien-Hinweise“ per module (owner, 2026-11-11), part 5 — a lecture's own Lernziele and Prüffragen as a strict focus source
/*
 * npm run test:conceptt1only — parts 1–4: tests/test-concept-t1-only.ts … -4.ts. A throwaway SQLite (the harness of suite
 * conceptattachdb), no dotenv, no Turso, no model call; statistics only (root rule 12). This file:
 *   §14 the third switch, pure (`src/lib/concepts/concept-t1-only.ts`): the entry, `strictOn` and `deckOn`, the rule, the
 *       shield, the request, the night's modules
 *   §15 the signals and the plan, pure (`src/lib/concepts/concept-focus-plan.ts › deckSignalsOf`, `› focusPlan`): what the
 *       Prüffragen name is foreground, what the Lernziele name is kept, the lecture's rest background — Kern and T1 too
 *   §16 the database (`concept-focus-store.ts`): on writes markers and no date; the view, the summary, the night without an
 *       attachment; a lecture without goals untouched; off wakes every row
 *   §17 the route as text, the module card's third switch and chip, the section's words
 */
import fs from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MOD, check, failures, mappingJson, openDb, snapshot, snapshotDiff, world } from "./concept-attach-db-harness";

type T1 = typeof import("../src/lib/concepts/concept-t1-only");
type FP = typeof import("../src/lib/concepts/concept-focus-plan");
const KEY = `${MOD.semester}|${MOD.subjectMain}`;
const AT = "2026-11-11T09:00:00.000Z", LATER = "2026-11-12T09:00:00.000Z";
/** A stored goal (`concept-goals.ts › StoredGoal`). */
const goal = (key: string, text: string, units: string[], answer: string | null = null) =>
  ({ key, kind: key.startsWith("O") ? "objective" : "question", text, answer, sourceId: "src-1", page: 2, answerPage: answer ? 3 : null, units });

function pure(T: T1) {
  console.log("§14 the third switch");
  const stored = (e: Record<string, unknown>) => JSON.stringify({ [KEY]: e });
  const deck = T.parseT1Only(stored({ on: false, at: null, goalsOnly: true, goalsOnlyAt: AT }));
  const both = T.parseT1Only(stored({ on: false, at: null, focusOnly: true, focusOnlyAt: AT, goalsOnly: true, goalsOnlyAt: LATER }));
  const off = T.parseT1Only(stored({ on: false, at: null, focusOnly: false, focusOnlyAt: AT, goalsOnly: false, goalsOnlyAt: LATER }));
  check("the entry round-trips with either strict switch, each with its instant; one without them is byte-identical",
    T.serializeT1Only(deck) === stored({ on: false, at: null, goalsOnly: true, goalsOnlyAt: AT })
    && T.serializeT1Only(both) === stored({ on: false, at: null, focusOnly: true, focusOnlyAt: AT, goalsOnly: true, goalsOnlyAt: LATER })
    && T.serializeT1Only(T.parseT1Only(stored({ on: true, at: AT }))) === stored({ on: true, at: AT }));
  check("strictOn: either strict switch; deckOn: only „Nur Folien-Hinweise“; neither is „Nur T1“ or „Nur Kontrollfragen“",
    T.strictOn(deck, KEY) && T.deckOn(deck, KEY) && !T.focusOnlyOn(deck, KEY) && !T.t1OnlyOn(deck, KEY) && T.strictOn(both, KEY) && T.focusOnlyOn(both, KEY)
    && !T.strictOn(off, KEY) && !T.deckOn(off, KEY) && !T.deckOn(T.parseT1Only(stored({ on: false, at: null, focusOnly: true, focusOnlyAt: AT })), KEY));
  const row = (focus: string, o: Record<string, unknown> = {}) => ({ semester: MOD.semester, subjectMain: MOD.subjectMain, unitKind: "fact", tier: "T1", focus, sweepOnly: false, ...o });
  check("the rule under this switch alone: `bg` and `rest` rows rest, a core too; unmarked, foreground and another module's never",
    T.restsUnderT1Only(row("rest"), deck) && T.restsUnderT1Only(row("bg", { sweepOnly: true }), deck) && T.restsUnderT1Only(row("rest", { unitKind: "core" }), deck)
    && !T.restsUnderT1Only(row(""), deck) && !T.restsUnderT1Only(row("fg"), deck) && !T.restsUnderT1Only(row("rest", { subjectMain: "Analysis I" }), deck)
    && !T.restsUnderT1Only(row("rest"), off) && T.withoutResting([row("rest"), row("")], deck).length === 1);
  check("the shield of a stale `rest`: the later of the two switch-offs; none while either is on",
    T.t1OnlyShieldSince(row("rest"), off)?.toISOString() === LATER && T.t1OnlyShieldSince(row("rest"), both) === null && T.t1OnlyShieldSince(row("rest"), deck) === null);
  const R = T.parseGoalsOnlyRequest;
  check("the route's third body: {semester, subjectMain, goalsOnly}", JSON.stringify(R({ semester: 3, subjectMain: "Statistik II", goalsOnly: false }))
    === JSON.stringify({ semester: 3, subjectMain: "Statistik II", on: false }) && R({ semester: 3, subjectMain: "Statistik II", focusOnly: true }) === null
    && T.parseFocusOnlyRequest({ semester: 3, subjectMain: "S", goalsOnly: true }) === null && R({ semester: 3, subjectMain: "S", goalsOnly: 1 }) === null);
  const many = T.parseT1Only(JSON.stringify({ [KEY]: { on: true, at: AT, goalsOnly: true, goalsOnlyAt: AT }, "3|Analysis I": { on: false, at: null, focusOnly: true, focusOnlyAt: AT },
    "4|Stochastik | Teil A": { on: false, at: null, goalsOnly: true, goalsOnlyAt: AT }, "2|Lineare Algebra": { on: false, at: null, goalsOnly: false, goalsOnlyAt: AT } }));
  check("the night's modules: those on „Nur Folien-Hinweise“, a name with a bar kept whole",
    JSON.stringify(T.deckModulesOf(many)) === JSON.stringify([{ semester: 3, subjectMain: "Statistik II" }, { semester: 4, subjectMain: "Stochastik | Teil A" }]));
}

function plan(P: FP, mappingOf: typeof import("../src/lib/concepts/concept-attach").mappingOf) {
  console.log("§15 the signals and the plan");
  const s = P.deckSignalsOf("L1", JSON.stringify([goal("O1", "Sie können Lagemaße unterscheiden.", ["B", "T"]), goal("Q1", "Was teilt der Median?", ["A"], "die geordneten Werte"),
    goal("Q2", "Welches Lagemaß ist robust?", ["A", "B"]), goal("O2", "Sie kennen die Streuungsmaße.", [])]));
  check("deckSignalsOf: the Prüffragen's units asked, the Lernziele's stated, each once; the texts with printed answers said",
    s.length === 1 && s[0].lectureId === "L1" && s[0].asked.join() === "A,B" && s[0].stated.join() === "B,T"
    && s[0].said.join("|") === "Sie können Lagemaße unterscheiden.|Was teilt der Median?|die geordneten Werte|Welches Lagemaß ist robust?|Sie kennen die Streuungsmaße.");
  check("…goals that name no unit, an empty list, a damaged one: no signals (the lecture is planned as always)",
    [JSON.stringify([goal("O1", "Sie kennen die Streuungsmaße.", [])]), "[]", "", "{", null, JSON.stringify({ a: 1 })].every((raw) => P.deckSignalsOf("L1", raw).length === 0));

  const c = (id: string, o: Partial<{ lectureId: string; kern: boolean; tier: string; name: string; mergedIntoId: string | null }> = {}) =>
    [id, { id, lectureId: "L1", mergedIntoId: null, kern: false, name: `Begriff ${id}`, cardKind: "Definition", tier: "T2", ...o }] as const;
  const concepts = new Map([c("A"), c("B"), c("C"), c("T", { tier: "T1" }), c("K", { kern: true }), c("M", { name: "Modus" }), c("X", { lectureId: "L2", tier: "T1" }),
    c("Y", { lectureId: "L2" }), c("Z", { lectureId: "L1", mergedIntoId: "Y" })]);
  const inputs = (deck: ReturnType<FP["deckSignalsOf"]>, o: Record<string, unknown> = {}) => ({
    strict: true, deck, attachments: [], lecturesOf: new Map<string, string[]>(), concepts, onSlide: new Map<string, string[]>(), dependsOn: new Map<string, string[]>(), ...o,
  });
  const sig = (lectureId: string, asked: string[], stated: string[], said: string[] = []) => ({ lectureId, asked, stated, said });
  const sorted = (x: ReadonlySet<string>) => [...x].sort().join(",");
  const p = P.focusPlan(inputs([sig("L1", ["A"], ["B"])]));
  check("the Prüffragen's unit is foreground, the Lernziele's kept (no wish at all), every other concept of the lecture background — T1 and Kern too",
    sorted(p.fg) === "A" && sorted(p.stated) === "B" && p.pre.has("B") && !p.desired.has("B") && sorted(p.bg) === "C,K,M,T" && sorted(p.deck) === "L1"
    && p.desired.get("A") === "fg" && p.desired.get("K") === "bg");
  check("…another lecture without signals is untouched; a merged copy is never background, its survivor foreground where it lives",
    !p.desired.has("X") && !p.desired.has("Y") && !p.bg.has("Z") && sorted(P.focusPlan(inputs([sig("L1", ["Z"], [])])).fg) === "Y");
  check("the guard: signals that name nothing of the lecture rest nothing there; what they name elsewhere is still foreground",
    sorted(P.focusPlan(inputs([sig("L1", ["X"], [])])).bg) === "" && sorted(P.focusPlan(inputs([sig("L1", ["X"], [])])).fg) === "X"
    && sorted(P.focusPlan(inputs([sig("L1", ["X"], [])])).deck) === "");
  check("B2 over a goal's words: a concept a Prüffrage or its printed answer names is never background",
    sorted(P.focusPlan(inputs([sig("L1", ["A"], [], ["Welches Lagemaß ist der Modus?"])])).bg) === "B,C,K,T"
    && sorted(P.focusPlan(inputs([sig("L1", ["A"], [], ["Welcher Wert ist der häufigste?", "der Modus"])])).bg) === "B,C,K,T");
  check("two lectures: each rests its own remainder; one's foreground is never the other's background",
    sorted(P.focusPlan(inputs([sig("L1", ["A"], []), sig("L2", ["X"], ["C"])])).bg) === "B,K,M,T,Y" && sorted(P.focusPlan(inputs([sig("L1", ["A"], []), sig("L2", ["X"], ["C"])])).fg) === "A,X");
  const file = { id: "att", kind: "kontrollfragen" as const, uploadId: "U1", focusOn: true, mapping: mappingOf(mappingJson(["U1"], [{ units: ["C"] }])) };
  const mixed = P.focusPlan(inputs([sig("L1", ["A"], ["B"])], { attachments: [file], lecturesOf: new Map([["U1", ["L1"]]]) }));
  check("with an attached Kontrollfragen file: both foregrounds hold, the rest of the lecture rests once", sorted(mixed.fg) === "A,C" && sorted(mixed.bg) === "K,M,T" && mixed.active.join() === "att");
  check("without the signals (the switch off, `deck` absent) the plan is the files' alone", sorted(P.focusPlan(inputs([], { deck: undefined, strict: undefined })).bg) === ""
    && sorted(P.focusPlan(inputs([], { deck: undefined, strict: undefined, attachments: [file], lecturesOf: new Map([["U1", ["L1"]]]) })).bg) === "A,B,M");
}

async function database({ prisma }: Awaited<ReturnType<typeof openDb>>, T: T1) {
  const F = await import("../src/lib/concepts/concept-focus-store");
  const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const { attachView } = await import("../src/lib/concepts/concept-attach-queries");

  console.log("§16 the database");
  const w = await world(prisma, "deck");
  const { T: day, at, date, userId } = w;
  const reviewed = (last: number, ladder: number, st: number) =>
    ({ stability: st, reps: 3, lastReviewAt: at(last), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(ladder), nextReviewDate: date(ladder) });
  const L1 = await w.lecture(day - 14), L2 = await w.lecture(day - 7, "Lagemaße");
  const A = await w.concept(L1.id, "Skalenniveau"), B = await w.concept(L1.id, "Median"), C = await w.concept(L1.id, "Spannweite");
  const K = await w.concept(L1.id, "Mittelwert", { kern: true }), M = await w.concept(L1.id, "Modus"), X = await w.concept(L2.id, "Quantil");
  const f = { a: await w.fact(A, "T1"), b: await w.fact(B, "T1"), c1: await w.fact(C, "T1"), c2: await w.fact(C, "T2"), k: await w.fact(K, "T1"), m: await w.fact(M, "T2"), x: await w.fact(X, "T1") };
  const r = {
    a: await w.row(A, f.a.id, reviewed(day - 3, day + 3, 6)),                               // a Prüffrage asks it
    b: await w.row(B, f.b.id, reviewed(day - 3, day + 2, 6)),                               // a Lernziel names it
    c1: await w.row(C, f.c1.id, reviewed(day - 3, day + 2, 6)),                             // no goal: a T1 fact …
    c2: await w.row(C, f.c2.id, { tier: "T2", ...reviewed(day - 3, day + 4, 5) }),          // … and an eligible T2 one
    kc: await w.row(K, K.id, { unitKind: "core", ...reviewed(day - 3, day + 8, 5) }),        // a Kern no goal names
    kf: await w.row(K, f.k.id, reviewed(day - 3, day + 5, 5)),
    m: await w.row(M, f.m.id, { tier: "T2", ...reviewed(day - 3, day + 4, 5) }),            // named only by a printed answer
    x: await w.row(X, f.x.id, reviewed(day - 2, day + 1, 4)),                               // another lecture, no goals
  };
  await w.exam(day + 40);
  await prisma.conceptLecture.update({ where: { id: L1.id }, data: { goals: JSON.stringify([
    goal("O1", "Sie können den Median bestimmen.", [B.id]), goal("Q1", "Welche Skalenniveaus gibt es?", [A.id]),
    goal("Q2", "Welcher Wert ist der häufigste einer Stichprobe?", [], "der Modus"),
  ]) } });
  const NOW = at(day, 10), ON = { ...MOD, on: true }, OFF = { ...MOD, on: false };
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
  const marks = async () => (await Promise.all(Object.entries(r).map(async ([k, x]) => [k, (await mem(x.id)).focus] as const))).filter(([, m]) => m !== "").map(([k, m]) => `${k}:${m}`).join(" ");
  const before = await snapshot(prisma, userId);

  check("off: goals alone move nothing (a pass writes no row)", F.focusWrites(await F.applyFocus(userId, MOD, NOW)) === 0 && await marks() === "");
  const set = await T.setGoalsOnly(userId, ON, NOW);
  const stored = JSON.parse((await prisma.appConfig.findUniqueOrThrow({ where: { userId } })).conceptT1Only as string)[KEY];
  check("the switch: stored beside the others, no other switch made", set.ok && set.changed
    && JSON.stringify(stored) === JSON.stringify({ on: false, at: null, goalsOnly: true, goalsOnlyAt: NOW.toISOString() }), stored);
  const on = await F.applyFocus(userId, MOD, NOW);
  check("on: the asked row is foreground, the Lernziel's row and the answer's concept untouched, the rest of the lecture put aside — T1, the Kern's core and fact; the other lecture untouched",
    await marks() === "a:fg c1:rest c2:bg kc:rest kf:rest", [await marks(), on]);
  const moved = snapshotDiff(before, await snapshot(prisma, userId));
  check("…only the swept T2 row lost its day (as every background row does); no other date, tier or phase moved", moved.join() === `fact:${f.c2.id}`
    && (await mem(r.c2.id)).sweepOnly && (await mem(r.c2.id)).nextReviewDate === null && (await mem(r.c2.id)).ladderDueDate?.getTime() === date(day + 4).getTime(), moved);
  check("a second pass writes nothing", F.focusWrites(await F.applyFocus(userId, MOD, NOW)) === 0);
  const planned = new Set((await loadPlanData(userId, NOW, day + 10)).rows.map((x) => x.id));
  check("the planner reads the asked row, the Lernziel's, the answer's concept and the other lecture — none of the resting rows",
    [r.a, r.b, r.m, r.x].every((x) => planned.has(x.id)) && [r.c1, r.c2, r.kc, r.kf].every((x) => !planned.has(x.id)), [...planned].length);
  const view = await attachView(userId, L1.id, { uniPortal: false, now: NOW });
  const other = await attachView(userId, L2.id, { uniPortal: false, now: NOW });
  check("the lecture's section without any file: strict, its own signals act — foreground, kept and resting concepts by name; the Kern rests",
    view?.attachments.length === 0 && view.focus.strict === true && view.focus.deck === true && view.focus.fg.map((x) => x.name).join() === "Skalenniveau"
    && view.focus.kept?.map((x) => x.name).join() === "Median" && view.focus.bg.map((x) => x.name).join() === "Mittelwert,Spannweite"
    && view.focus.kernWithout.map((x) => x.name).join() === "Mittelwert" && view.noExam === false, view?.focus);
  check("…a lecture without goals: strict, no signals, nothing resting", other?.focus.strict === true && other.focus.deck === undefined && other.focus.bg.length === 0
    && other.focus.fg.length === 0, other?.focus);
  const summary = (await fetchLibrarySummary(userId, NOW)).modules.find((m) => m.subjectMain === MOD.subjectMain);
  check("the library summary carries `goalsOnly` alone", summary?.goalsOnly === true && summary.focusOnly === undefined && summary.t1Only === undefined);

  // a lecture uploaded since: the night's pass rests its remainder
  const L3 = await w.lecture(day - 1, "Streuungsmaße");
  const N = await w.concept(L3.id, "Varianz"), O = await w.concept(L3.id, "Standardabweichung");
  const rn = await w.row(N, (await w.fact(N, "T1")).id, reviewed(day - 1, day + 1, 3)), ro = await w.row(O, (await w.fact(O, "T1")).id, reviewed(day - 1, day + 1, 3));
  await prisma.conceptLecture.update({ where: { id: L3.id }, data: { goals: JSON.stringify([goal("Q1", "Wie berechnet man die Varianz?", [N.id])]) } });
  const night = await F.reconcileFocus(userId, at(day, 23));
  check("the night's pass rests the new lecture's remainder and leaves the rest as it is",
    night.modules === 1 && night.written === 2 && (await mem(rn.id)).focus === "fg" && (await mem(ro.id)).focus === "rest" && await marks() === "a:fg c1:rest c2:bg kc:rest kf:rest", night);

  await T.setGoalsOnly(userId, OFF, at(day + 1, 9));
  const offPass = await F.applyFocus(userId, MOD, at(day + 1, 9));
  check("off: no marker is left; the swept row has its day again", (await prisma.conceptMemory.count({ where: { userId, focus: { not: "" } } })) === 0 && offPass.restored >= 1
    && !(await mem(r.c2.id)).sweepOnly && (await mem(r.c2.id)).nextReviewDate !== null, offPass);
  const quiet = await F.reconcileFocus(userId, at(day + 1, 23));
  check("…and the night has nothing to do there any more", quiet.modules === 0 && quiet.written === 0, quiet);

  // another account: the switch on, no attachment and no marker yet — only the switch names the module to the night
  const g = await world(prisma, "night");
  const G1 = await g.lecture(g.T - 3), GA = await g.concept(G1.id, "Median"), GB = await g.concept(G1.id, "Modus");
  const ga = await g.row(GA, (await g.fact(GA, "T1")).id, { stability: 4, reps: 2, ladderDueDate: g.date(g.T + 2), nextReviewDate: g.date(g.T + 2) });
  const gb = await g.row(GB, (await g.fact(GB, "T1")).id, { stability: 4, reps: 2, ladderDueDate: g.date(g.T + 2), nextReviewDate: g.date(g.T + 2) });
  await prisma.conceptLecture.update({ where: { id: G1.id }, data: { goals: JSON.stringify([goal("O1", "Sie können den Median bestimmen.", [GA.id])]) } });
  await T.setGoalsOnly(g.userId, ON, g.at(g.T, 9));
  const first = await F.reconcileFocus(g.userId, g.at(g.T, 23));
  check("the night reaches a module by its switch alone: the Lernziel's row untouched, the other put aside",
    first.modules === 1 && first.written === 1 && (await mem(ga.id)).focus === "" && (await mem(gb.id)).focus === "rest", first);
}

async function surface() {
  console.log("§17 the route, the card, the section");
  const src = fs.readFileSync("src/app/api/concepts/scope/route.ts", "utf8");
  const p = (x: string) => src.indexOf(x);
  check("the route: one switch per body — `t1Only`, else `focusOnly`, else `goalsOnly`; a strict switch runs the focus writer before the windows",
    p("parseT1OnlyRequest(body)") > 0 && p("parseT1OnlyRequest(body)") < p("parseFocusOnlyRequest(body)") && p("parseFocusOnlyRequest(body)") < p("parseGoalsOnlyRequest(body)")
    && p("setGoalsOnly") > 0 && p("if (strict) await applyFocus(") > 0 && p("if (strict) await applyFocus(") < p("await recomputeUserWindows("), src.length);
  const { ConceptModuleCard } = await import("../src/components/concepts/ConceptModuleCard");
  const { ConceptAttachSummary } = await import("../src/components/concepts/ConceptAttachList");
  type Props = import("../src/components/concepts/ConceptModuleCard").ConceptModuleCardProps;
  const noop = () => {};
  const summary = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 1, exams: [], profile: "confirmed", openProposals: 0, dormant: false,
    predecessor: null, backfillable: 0, backfill: null } as unknown as Props["module"];
  const rows = { details: {}, loadingDetails: new Set(), openLectures: new Set(), onToggle: noop, segments: {}, onSegment: noop, builds: null, revealed: new Set(), onReveal: noop,
    onTrack: noop, capBlocked: {}, onRebuild: noop, onRetryBuild: noop, confirmingDeleteId: null, onDelete: noop, onStop: noop, stopArmedId: null, onResume: noop } as unknown as Props["rows"];
  const html = (o: Partial<Props>) => renderToStaticMarkup(h(ConceptModuleCard, { module: summary, lectures: [], language: "german", sections: { exam: true, lectures: false }, onSection: noop,
    focused: false, exam: "EXAM", onRebuildAll: noop, onFillProfile: noop, rows, onT1Only: noop, onFocusOnly: noop, onGoalsOnly: noop, ...o }));
  const on = html({ goalsOnly: true }), off = html({});
  const sw = (s: string) => /<button[^>]*data-tap="goals-only"[^>]*>/.exec(s)?.[0] ?? "";
  const order = ["t1-only", "focus-only", "goals-only"].map((t) => on.indexOf(`data-tap="${t}"`));
  check("the card: three switches in order, the third checked while on with its own line; the chip „Nur Folien-Hinweise“ only then; absent without its handler",
    order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2] && sw(on).includes('aria-checked="true"') && sw(off).includes('aria-checked="false"')
    && on.includes(">Nur Folien-Hinweise</span>") && !off.includes(">Nur Folien-Hinweise</span>") && on.includes("Lernziele und Prüffragen (Kontroll-, Lernkontroll-, Reflexionsfragen, Quiz)")
    && !html({ onGoalsOnly: undefined }).includes('data-tap="goals-only"') && html({ language: "english", goalsOnly: true }).includes(">Slide cues only</span>"));
  const names = (xs: string[]) => xs.map((name, i) => ({ id: `c${i}`, name }));
  const section = (language: string) => renderToStaticMarkup(h(ConceptAttachSummary, { focus: { strict: true, deck: true, kept: names(["Median"]), fg: names(["Skalenniveau"]),
    bg: names(["Mittelwert", "Spannweite"]), lifted: 0, kernWithout: names(["Mittelwert"]), kernSuggest: [] }, exam: null, noExam: false, language, onSegment: noop }));
  check("the section: says the slides' own signals count, names what the Lernziele keep and what rests (the Kern with it) — in both languages",
    ["zählen wie Kontrollfragen", "Durch Lernziele gedeckt (1): </span>Median", "Ruht (2)", "ruht mit"].every((t) => section("german").includes(t))
    && ["count like check questions", "Covered by objectives (1): </span>Median", "Resting (2)", "rests too"].every((t) => section("english").includes(t)), section("german").length);
}

async function main() {
  const db = await openDb("concept-goals-only");   // before any import of src/lib/db.ts
  try {
    const T = await import("../src/lib/concepts/concept-t1-only");
    pure(T);
    plan(await import("../src/lib/concepts/concept-focus-plan"), (await import("../src/lib/concepts/concept-attach")).mappingOf);
    await database(db, T);
  } finally {
    await db.close();
  }
  await surface();
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptt1only (tests/test-concept-t1-only-5.ts: „Nur Folien-Hinweise“): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
