// @suite conceptui
// Konzept-Lernen team engine — the desk's day view (book §6.6 items 2–4, 6, 9, 11; Appendix A): ConceptDayPlan rendered to static
// markup from ConceptDayView fixtures, and its taps through the element tree (its views are hook-free; ConceptDeepResult stays opaque
// there). The minutes meter, the Runden and their one primary action, both empty states, new results and the opened one, „Im Bau“
// capped at 3, today by module, no switch, no P13 line. Pure, statistics fixtures (M5 Statistik II: VL 1 Lagemaße,
// VL 2 Streuungsmaße). ConceptDayDetails and ConceptQueueBadge: tests/test-concept-ui-day-2.ts.
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import { ConceptDeepResult } from "../src/components/concepts/ConceptDeepResult";
import { ConceptQueueBadge } from "../src/components/concepts/ConceptQueueBadge";
import { LANE_LABEL, familyLabelOf, label } from "../src/lib/concepts/concept-labels";
import type { TeamStudiedView } from "../src/lib/concepts/concept-team-contract";
import type { LectureBuildView } from "../src/lib/concepts/library-views";
import type { AttemptActions, TrustForm } from "../src/lib/concepts/runde-state";
import type { AttemptView, ConceptDayView, RundeSummary } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── markup and element-tree helpers ──
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]);
/** The text runs between tags. */
const runs = (html: string) => html.split(/<[^>]+>/).map((t) => decode(t).trim()).filter(Boolean);
/** All text, tags as spaces. */
const plain = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
/** Each Runde's counts line, whole („… · ≈ {n} Min“: its minutes sit in a no-wrap span of their own). */
const metas = (html: string) => [...html.matchAll(/<p class="[^"]*hyphens-manual[^"]*">([\s\S]*?)<\/p>/g)].map((m) => decode(m[1].replace(/<[^>]+>/g, "")).trim());
/** The attributes of the first opening tag that holds `needle`. */
function attrsOf(html: string, needle: string): Record<string, string> | null {
  const tag = (html.match(/<[a-z][^>]*>/g) ?? []).find((t) => t.includes(needle));
  return tag ? Object.fromEntries([...tag.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])])) : null;
}

type Props = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<Props>;
/** ConceptDeepResult is 10D2's (it may hold state): its element is kept, never called. */
const OPAQUE: ReadonlySet<unknown> = new Set<unknown>([ConceptDeepResult]);
const callable = (el: El, opaque: ReadonlySet<unknown> = OPAQUE) => typeof el.type === "function" && !opaque.has(el.type);
/** The host elements of a tree, every hook-free view called through; `opaque` elements are kept as they are. */
function hosts(node: ReactNode, opaque: ReadonlySet<unknown> = OPAQUE): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) { for (const c of n) walk(c as ReactNode); return; }
    if (!isValidElement<Props>(n)) return;
    if (callable(n, opaque)) { walk((n.type as (p: Props) => ReactNode)(n.props)); return; }
    out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map((c) => textOf(c as ReactNode)).join("");
  if (!isValidElement<Props>(node)) return "";
  return callable(node) ? textOf((node.type as (p: Props) => ReactNode)(node.props)) : textOf(node.props.children);
}
const buttonsOf = (tree: ReactNode) => hosts(tree).filter((e) => e.type === "button");
const press = (tree: ReactNode, text: string) => {
  const b = buttonsOf(tree).find((e) => textOf(e) === text);
  if (b) (b.props.onClick as () => void)();
  return !!b;
};

// ── fixtures ──
const calls: string[] = [];
const rec = (name: string) => (...args: unknown[]) => { calls.push(`${name}(${args.map((a) => JSON.stringify(a)).join(",")})`); };
const later = (name: string) => async (...args: unknown[]) => rec(name)(...args);
const actions: AttemptActions = {
  override: later("override"), regrade: later("regrade"), appeal: later("appeal"), report: later("report"), openTrust: rec("openTrust"), closeTrust: rec("closeTrust"),
};

const runde = (o: Partial<RundeSummary> = {}): RundeSummary => ({
  key: "2026-11-10:M5:a", rundeId: null, moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", estMin: 12,
  counts: { quick: 4, deep: 1, set: 2, closed: 1, procedure: 0, retry: 1, integration: 1, relearn: 0 },
  state: "planned", progress: null, examWindow: false, examFormat: false, ...o,
});
const deepResult = (o: Partial<AttemptView> = {}): AttemptView => ({
  id: "att-median", itemId: "item-median", rundeId: "rd-1", state: "graded", regradable: false, gradedBy: "deep", confidence: "sure", guessed: false, dontKnow: false,
  countsAs: "correct", verdict: null, micro: null,
  deep: {
    mastery: 80, verdict: "pass", audit: "none", cardRev: 1, pages: [4],
    sources: [{ lectureId: "lec-lage", lectureNo: 1, lectureTitle: "Lagemaße", moduleCode: "M5", sourceId: "src-1", page: 4, anchor: "Der Median ist robust gegen Ausreißer.", anchorKind: "text" }],
  },
  appeal: null, appealAllowed: true, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family: "deep", concept: "Median" }, gradedAt: "2026-11-10T08:30:00.000Z", seen: false, ...o,
});
const studied: TeamStudiedView = {
  topics: [{ lectureId: "lec-lage", title: "Lagemaße", t1: 6, t2: 3, t3: 4, units: 5, studiedUnits: 4, sets: 1, setMembers: 3 }],
  t1UnitsWithout: ["Modus"], studiedFacts: 9, rows: { T1: { fact: 6, set: 1, core: 1, procedure: 0, slots: 9 }, T2: { fact: 3, set: 0, core: 0, procedure: 0, slots: 3 } },
};
const build = (o: Partial<LectureBuildView> = {}): LectureBuildView => ({
  lectureId: "lec-lage", lectureTitle: "Lagemaße", lectureNo: 1, moduleCode: "M5", runId: "run-1", state: "running", done: 7, total: 19,
  stages: [{ key: "read", state: "done" }, { key: "build", state: "done" }, { key: "verify", state: "running" }, { key: "quick", state: "pending" }, { key: "link", state: "pending" }, { key: "deep", state: "pending" }],
  notBefore: null, itemsLive: 4, commitRev: 2, message: "Karten werden gebaut … 7/19",
  tokens: { input: 120_000, output: 64_000, byRole: [], budget: 300_000, overBudget: false }, ...o,
});
const dayOf = (o: Partial<ConceptDayView> = {}): ConceptDayView => ({
  day: "2026-11-10", budgetMin: 120, plannedMin: 96, doneMin: 45, overBudgetMin: 0, studyDay: true, offReason: null,
  weekdays: [120, 120, 120, 120, 120, 120, 60], kernCap: 3,
  lanes: { breadth: { budget: 60, used: 50 }, depth: { budget: 40, used: 30 }, format: { budget: 20, used: 16 } },
  runden: [runde()],
  mix: [{ moduleCode: "M5", moduleName: "Statistik II", plannedMin: 96, doneMin: 45, lanes: { breadth: 50, depth: 30, format: 16 } }],
  dropped: [], sweepOnly: [], demotedRecent: { t1: 0, t2: 0 }, intake: { newToday: 6, cap: 30, debt: [] },
  exams: [], mock: null, upcomingMocks: [], proposals: [], taps: { figures: [], merges: [], kern: [] },
  building: [], pendingGrades: 0, ungradedCount: 0, results: [], calibration7d: null, pendingIds: [], ungradedIds: [], lectureCount: 2, ...o,
});
const handlers = {
  onOpenResult: rec("openResult"), onStart: rec("start"), onResume: rec("resume"), onRegradeAll: rec("regradeAll"), onStop: rec("stop"),
  onResumeBuild: rec("resumeBuild"), onRetryBuild: rec("retryBuild"),
};
const props = (day: ConceptDayView, o: Partial<ConceptDayPlanProps> = {}): ConceptDayPlanProps => ({
  day, language: "german", building: day.building, results: day.results, openResultId: null, trust: null, actions, ...handlers, ...o,
});
const plan = (day: ConceptDayView, o: Partial<ConceptDayPlanProps> = {}) => h(ConceptDayPlan, props(day, o));
const render = (day: ConceptDayView, o: Partial<ConceptDayPlanProps> = {}) => renderToStaticMarkup(plan(day, o));
const NNBSP = "\u202F"; // fmtPercent's German narrow no-break space (TY-4)

// §1 minutes meter
console.log("minutes meter");
const base = render(dayOf());
const meter = attrsOf(base, "role=\"meter\"");
check("one meter: „Lernzeit heute: {done} von {budget} Minuten“, valuemin 0, valuemax = budget, valuenow = done",
  !!meter && meter["aria-label"] === "Lernzeit heute: 45 von 120 Minuten" && meter["aria-valuemin"] === "0" && meter["aria-valuemax"] === "120" && meter["aria-valuenow"] === "45",
  JSON.stringify(meter));
const meterEn = attrsOf(render(dayOf(), { language: "english" }), "role=\"meter\"");
check("English: „Study time today: 45 of 120 minutes“", meterEn?.["aria-label"] === "Study time today: 45 of 120 minutes");
const one = (language = "german") => attrsOf(render(dayOf({ doneMin: 0, budgetMin: 1 }), { language }), "role=\"meter\"")?.["aria-label"];
check("VIS-6: a budget of one reads „von 1 Minute“ / „of 1 minute“", one() === "Lernzeit heute: 0 von 1 Minute" && one("english") === "Study time today: 0 of 1 minute");
check("done in ink, the plan lighter (done ⊂ planned), a budget tick: 45/120 and 96/120 of the track, tick at 100 %",
  base.includes("bg-ink-900\" style=\"width:37.5%\"") && base.includes("style=\"width:80%\"") && base.includes("style=\"left:100%\""));
const over = dayOf({ budgetMin: 60, plannedMin: 75, doneMin: 70, overBudgetMin: 15 });
const overHtml = render(over);
check("over the budget: valuemax grows to the done minutes (valuenow never exceeds it), the tick moves to 60/75 of the track",
  attrsOf(overHtml, "role=\"meter\"")?.["aria-valuemax"] === "70" && overHtml.includes("style=\"left:80%\""));
check("„{over} Min über Budget (Pflicht)“ when overBudgetMin > 0 (EN „min over budget (required)“), absent at 0",
  runs(overHtml).includes("15 Min über Budget (Pflicht)") && runs(render(over, { language: "english" })).includes("15 min over budget (required)") &&
  !plain(base).includes("über Budget"));
check("an off day with nothing planned or done shows no meter",
  !render(dayOf({ budgetMin: 0, plannedMin: 0, doneMin: 0, studyDay: false, offReason: "weekday", runden: [] })).includes("role=\"meter\""));

// §2 Runden
console.log("Runden");
const fourStates = dayOf({
  runden: [
    runde({ key: "k-active", rundeId: "rd-active", state: "active", progress: { done: 3, total: 9, firstTry: 2 }, estMin: 11 }),
    runde({ key: "k-plan-1", examWindow: true, examFormat: true }),
    runde({ key: "k-plan-2", semester: 2, moduleCode: "Statistik II", counts: { quick: 1, deep: 0, set: 0, closed: 0, procedure: 2, retry: 0, integration: 0, relearn: 1 }, estMin: 4 }),
    runde({ key: "k-done", rundeId: "rd-done", state: "done", progress: { done: 7, total: 7, firstTry: 5 }, estMin: 9 }),
  ],
});
const rHtml = render(fourStates);
const rRuns = runs(rHtml);
check("a row without topics is headed „{moduleCode} {moduleName}“; a module without its own code is named once",
  rRuns.includes("M5 Statistik II") && rRuns.includes("Statistik II") && !rRuns.some((t) => t.startsWith("M5 Statistik II ·")));
check("counts „{q} Karten · {d} Tiefenfragen · {v} Verknüpfungsfragen · {s} Aufzählungen · {r} Nachfassen · ≈ {estMin} Min“: q = quick + closed, integration apart (VIS15-1)",
  metas(rHtml).includes("5 Karten · 1 Tiefenfrage · 1 Verknüpfungsfrage · 2 Aufzählungen · 1 Nachfassen · ≈ 12 Min"));
check("a zero part is left out, one is singular; calculations are their own part (VIS14-1: -procedure-14), relearn none", metas(rHtml).includes("1 Karte · 2 Rechenaufgaben · ≈ 4 Min"));
check("English counts: „5 cards · 1 deep question · 1 connection item · 2 lists · 1 retry · ≈ 12 min“",
  metas(render(fourStates, { language: "english" })).includes("5 cards · 1 deep question · 1 connection item · 2 lists · 1 retry · ≈ 12 min"));
{
  const topical = runs(render(dayOf({ runden: [
    runde({ key: "k-t1", semester: 2, moduleName: "Grundlagen der Medizin/ Psychosomatische u. somatoforme Erkrankungen", moduleCode: "M8", topics: ["Varianzanalyse"] }),
    runde({ key: "k-t3", topics: ["Regression", "Korrelation", "Stichproben", "Konfidenzintervalle"] }),
  ] })));
  check("with topics the module sits small above them: „M8 Grundlagen der Medizin/ …“ over „Varianzanalyse“",
    topical.indexOf("M8 Grundlagen der Medizin/ Psychosomatische u. somatoforme Erkrankungen") >= 0
    && topical.indexOf("Varianzanalyse") === topical.indexOf("M8 Grundlagen der Medizin/ Psychosomatische u. somatoforme Erkrankungen") + 1);
  check("the first two topics, the rest as „+{n}“", topical.includes("Regression · Korrelation +2") && topical.includes("M5 Statistik II"));
}
check("chips „Klausurfenster“ and „Klausurformat“ only on the row that has them (its siblings carry neither: none shared, ui-day-4 §5)",
  rRuns.filter((t) => t === "Klausurfenster").length === 1 && rRuns.filter((t) => t === "Klausurformat").length === 1);
check("active → „Fortsetzen · {done}/{total}“; planned → „Runde starten“; done → „✓ {firstTry}/{total} beim ersten Versuch“",
  rRuns.includes("Fortsetzen · 3/9") && rRuns.filter((t) => t === "Runde starten").length === 2 && plain(rHtml).includes("✓ 5/7 beim ersten Versuch"));
{
  const t = plain(render(dayOf({ runden: [runde({ key: "k-later", rundeId: "rd-later", state: "done", progress: { done: 2, total: 0, firstTry: 0 } })] })));
  check("done with every first answer still in work: the ✓ alone, no „0/0“", t.includes("✓") && !t.includes("beim ersten Versuch"));
}
const rTree = plan(fourStates);
const rButtons = buttonsOf(rTree);
const cls = (text: string) => String(rButtons.filter((b) => textOf(b) === text).map((b) => b.props.className));
check("one primary action: the active Runde's „Fortsetzen“; every planned „Runde starten“ is secondary",
  cls("Fortsetzen · 3/9").includes("btn-primary") && !cls("Runde starten").includes("btn-primary") && cls("Runde starten").includes("btn-secondary"));
const onlyPlanned = buttonsOf(plan(dayOf({ runden: [runde({ key: "k-1" }), runde({ key: "k-2" })] }))).map((b) => String(b.props.className));
check("without an active Runde the first planned one is primary, the next secondary",
  onlyPlanned[0].includes("btn-primary") && onlyPlanned[1].includes("btn-secondary") && !onlyPlanned[1].includes("btn-primary"));
calls.length = 0;
press(rTree, "Runde starten");
press(rTree, "Fortsetzen · 3/9");
check("„Runde starten“ → onStart(key); „Fortsetzen“ → onResume(rundeId)", eq(calls, ["start(\"k-plan-1\")", "resume(\"rd-active\")"]), calls.join(" "));
calls.length = 0;
press(plan(dayOf({ runden: [runde({ key: "k-open", state: "active", progress: { done: 1, total: 6, firstTry: 1 } })] })), "Fortsetzen · 1/6");
check("an active row without a Runde id starts its key (the server resumes the open Runde)", eq(calls, ["start(\"k-open\")"]));
check("a done row has no button", !buttonsOf(plan(dayOf({ runden: [runde({ state: "done", rundeId: "rd-x", progress: { done: 4, total: 4, firstTry: 4 } })] })))
  .some((b) => /Runde|Fortsetzen/.test(textOf(b))));
check("English: „Start round“, „Resume · 3/9“, „✓ 5/7 right first time“",
  plain(render(fourStates, { language: "english" })).includes("Resume · 3/9") && plain(render(fourStates, { language: "english" })).includes("✓ 5/7 right first time") &&
  runs(render(fourStates, { language: "english" })).includes("Start round"));

// §3 empty states
console.log("empty states");
const quiet = dayOf({ runden: [], mix: [] });
const emptyRuns = runs(render(quiet));
check("no lecture yet (lectureCount 0): „Noch keine Vorlesung“ + „Lade deine erste Vorlesung hoch — der Rest plant sich selbst.“",
  eq(runs(render({ ...quiet, lectureCount: 0 })).filter((t) => /Vorlesung/.test(t)), ["Noch keine Vorlesung", "Lade deine erste Vorlesung hoch — der Rest plant sich selbst."]));
check("lectures but nothing due: „Heute ist nichts fällig“ + „Neue Fragen kommen von selbst, sobald etwas fällig ist.“",
  emptyRuns.includes("Heute ist nichts fällig") && emptyRuns.includes("Neue Fragen kommen von selbst, sobald etwas fällig ist.") && !emptyRuns.includes("Noch keine Vorlesung"));
const sprintOf = (phase: "runs" | "waits") => ({ ...quiet, sprints: [{ key: "3|Statistik II", semester: 3, subjectMain: "Statistik II", phase, examIso: null, startIso: null, daysLeft: null }] });
check("…beside a running „Klausur-Sprint“: „Sonst ist heute nichts fällig“; a waiting one changes nothing",
  runs(render(sprintOf("runs"))).includes("Sonst ist heute nichts fällig") && runs(render(sprintOf("runs"), { language: "english" })).includes("Nothing else due today") && runs(render(sprintOf("waits"))).includes("Heute ist nichts fällig"));
check("English: „No lecture yet“ / „Nothing due today“ with their lines",
  runs(render({ ...quiet, lectureCount: 0 }, { language: "english" })).includes("Upload your first lecture — the rest schedules itself.") &&
  runs(render(quiet, { language: "english" })).includes("New questions arrive on their own once something is due."));
const notEmpty: [string, ConceptDayView, Partial<ConceptDayPlanProps>][] = [
  ["a Runde planned", dayOf({ mix: [] }), {}],
  ["something left out today (dropped non-empty)", { ...quiet, dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what: "reviews_t2", count: 3, minutes: 4 }] }, {}],
  ["a lecture still building", quiet, { building: [build()] }],
  ["not a study day", { ...quiet, studyDay: false, offReason: "weekday", budgetMin: 0 }, {}],
];
for (const [why, d, o] of notEmpty) {
  const t = runs(render(d, o));
  check(`no empty state when ${why}`, !t.includes("Heute ist nichts fällig") && !t.includes("Noch keine Vorlesung"));
}

// §4 new results
console.log("new results");
const integ = deepResult({ id: "att-sd", label: { moduleCode: "M5", family: "integration", concept: null }, deep: { ...(deepResult().deep as NonNullable<AttemptView["deep"]>), mastery: 55, verdict: "fail" } });
const chainStep = deepResult({ id: "att-step", next: { stepId: "s2", text: "Schritt 2", reference: "Referenz: …" }, label: { moduleCode: "M5", family: "chain", concept: null } });
const withResults = dayOf({ pendingGrades: 2, ungradedCount: 1 });
const resProps = { results: [deepResult(), integ, chainStep] };
const resHtml = render(withResults, resProps);
const resRuns = runs(resHtml);
check("„Neue Ergebnisse“: „{moduleCode} · {family label} — {verdict word}“ per result, never a percentage (D6)",
  resRuns.includes("Neue Ergebnisse") && resRuns.includes(`M5 · ${familyLabelOf({ family: "deep" }, true)} — Richtig`) &&
  resRuns.includes(`M5 · ${familyLabelOf({ family: "integration" }, true)} — Nicht ganz`) && !resHtml.includes(`80${NNBSP}%`));
check("the family label is the label map's: „Tiefenfrage“, „Verbindungsfrage“ without a depth or form",
  familyLabelOf({ family: "deep" }, true) === "Tiefenfrage" && familyLabelOf({ family: "integration" }, true) === "Verbindungsfrage");
check("a chain's earlier step (next ≠ null) never shows as a result row", resRuns.filter((t) => t === "Ansehen").length === 2);
check("closed results never show the slide's words", !plain(resHtml).includes("robust"));
check("„{n} Bewertungen in Arbeit“ and „{k} nicht bewertet — erneut bewerten“",
  resRuns.includes("2 Bewertungen in Arbeit") && resRuns.includes("1 nicht bewertet — erneut bewerten"));
check("one pending grade is singular; no pending, no ungraded: neither line",
  runs(render(dayOf({ pendingGrades: 1 }))).includes("1 Bewertung in Arbeit") && !/in Arbeit|nicht bewertet/.test(plain(render(dayOf()))));
check("pending grades alone show their line without the heading",
  runs(render(dayOf({ pendingGrades: 3 }))).includes("3 Bewertungen in Arbeit") && !runs(render(dayOf({ pendingGrades: 3 }))).includes("Neue Ergebnisse"));
check("English: „New results“, „2 gradings in progress“, „1 not graded — grade again“, „View“",
  ["New results", "2 gradings in progress", "1 not graded — grade again", "View"].every((t) => runs(render(withResults, { ...resProps, language: "english" })).includes(t)));
const closedTree = plan(withResults, resProps);
calls.length = 0;
press(closedTree, "Ansehen");
press(closedTree, "1 nicht bewertet — erneut bewerten");
check("„Ansehen“ → onOpenResult(id); the ungraded line → onRegradeAll()", eq(calls, ["openResult(\"att-median\")", "regradeAll()"]), calls.join(" "));
check("closed: no ConceptDeepResult, „Ansehen“ aria-expanded false",
  !hosts(closedTree).some((e) => e.type === ConceptDeepResult) && buttonsOf(closedTree).find((b) => textOf(b) === "Ansehen")?.props["aria-expanded"] === false);
const trust: TrustForm = { kind: "appeal", itemId: "item-median", attemptId: "att-median" };
const openTree = plan(withResults, { ...resProps, openResultId: "att-median", trust });
const deepEls = hosts(openTree).filter((e) => e.type === ConceptDeepResult);
const dp = deepEls[0]?.props;
check("the opened result expands ConceptDeepResult {attempt, deep: attempt.deep, label: the concept, open, actions, trust}",
  deepEls.length === 1 && dp?.attempt === resProps.results[0] && dp?.deep === resProps.results[0].deep && dp?.label === "Median" && dp?.open === true &&
  dp?.actions === actions && dp?.trust === trust && dp?.language === "german");
calls.length = 0;
press(openTree, "Ansehen");
const ansehen = buttonsOf(openTree).find((b) => textOf(b) === "Ansehen")?.props;
check("UI-10: open, „Ansehen“ is the one toggle (aria-expanded true, aria-controls the result's panel) → onOpenResult(null); the result has none of its own",
  eq(calls, ["openResult(null)"]) && ansehen?.["aria-expanded"] === true && ansehen?.["aria-controls"] === "concept-result-att-median" && dp?.onToggle === undefined
  && render(withResults, { ...resProps, openResultId: "att-median" }).includes('<div id="concept-result-att-median"'));
check("a result graded before its concept is known takes the family label",
  hosts(plan(withResults, { results: [integ], openResultId: "att-sd" })).find((e) => e.type === ConceptDeepResult)?.props.label === familyLabelOf({ family: "integration" }, true));
let deepHtml = "";
try { deepHtml = render(withResults, { ...resProps, openResultId: "att-median" }); } catch (e) { deepHtml = `THREW ${String(e)}`; }
const deepText = plain(deepHtml);
check("the opened result renders through ConceptDeepResult under its row: its verdict and what the slide says (D6)",
  !deepHtml.startsWith("THREW") && deepText.includes("Richtig") &&
  deepText.indexOf("Der Median ist robust gegen Ausreißer.") > deepText.indexOf("M5 · Tiefenfrage"), deepHtml.slice(0, 200));

// §5 Im Bau
console.log("Im Bau");
// VL 1 and VL 2 are one upload (one run, one studied view); VL 3 its own, stopped; VL 4 and 5 beyond the cap
const five = [
  build({ studied }), build({ lectureId: "lec-streu", lectureTitle: "Streuungsmaße", lectureNo: 2, studied }),
  build({ lectureId: "lec-3", lectureTitle: "Korrelation", lectureNo: 3, runId: "run-2", state: "stopped", message: "gestoppt", studied }),
  build({ lectureId: "lec-4", lectureTitle: "Regression", lectureNo: 4, runId: "run-3" }), build({ lectureId: "lec-5", lectureTitle: "Varianzanalyse", lectureNo: 5, runId: "run-4" }),
];
const bTree = plan(dayOf(), { building: five });
const badges = hosts(bTree, new Set<unknown>([ConceptDeepResult, ConceptQueueBadge])).filter((e) => e.type === ConceptQueueBadge);
const bRuns = runs(render(dayOf(), { building: five }));
check("„Im Bau“ lists at most 3 badges, then „+{k} weitere in der Bibliothek“",
  bRuns.includes("Im Bau") && badges.length === 3 && bRuns.includes("+2 weitere in der Bibliothek") && !bRuns.includes("VL 4 Regression"));
check("each badge is titled with its module and „VL {n} {title}“", bRuns.includes("VL 1 Lagemaße") && bRuns.includes("VL 2 Streuungsmaße") && bRuns.includes("VL 3 Korrelation"));
const badgeInfo = (b: El) => [b.props.showStudied, (b.props.build as LectureBuildView).lectureId];
check("„Was du lernst“ on the first badge of each run only (an upload's topics share one run)",
  eq(badges.map(badgeInfo), [[true, "lec-lage"], [false, "lec-streu"], [true, "lec-3"]]));
check("exactly 3 building: no „weitere“ line; English: „Building“, „+2 more in the library“",
  !runs(render(dayOf(), { building: five.slice(0, 3) })).some((t) => t.includes("weitere")) &&
  ["Building", "+2 more in the library", "Lecture 1 Lagemaße"].every((t) => runs(render(dayOf(), { building: five, language: "english" })).includes(t)));
check("the badges get the build handlers", badges.every((b) => b.props.onStop === handlers.onStop && b.props.onResume === handlers.onResumeBuild && b.props.onRetry === handlers.onRetryBuild));
calls.length = 0;
press(bTree, "Stoppen");
press(bTree, "Fortsetzen");
check("„Stoppen“ → onStop(lectureId); a stopped build's „Fortsetzen“ → onResumeBuild(lectureId)", eq(calls, ["stop(\"lec-lage\")", "resumeBuild(\"lec-3\")"]), calls.join(" "));
check("no „Im Bau“ while nothing builds", !runs(base).includes("Im Bau"));

// §6 today by module, the switch, nothing of P13
console.log("today by module, no switch, P13 lines");
const twoMods = dayOf({ mix: [
  { moduleCode: "M5", moduleName: "Statistik II", plannedMin: 60, doneMin: 30, lanes: { breadth: 30, depth: 20, format: 10 } },
  { moduleCode: "M4", moduleName: "Statistik I", plannedMin: 30, doneMin: 0, lanes: { breadth: 30, depth: 0, format: 0.4 } },
] });
const mixHtml = render(twoMods);
const LANES = ["breadth", "depth", "format"] as const;
check("„Heute nach Modul“ with the lane legend from LANE_LABEL (Fakten, Tiefe, Klausur & Rechnen)",
  runs(mixHtml).includes("Heute nach Modul") && LANES.every((l) => runs(mixHtml).includes(label(LANE_LABEL, l, true))) &&
  eq(LANES.map((l) => label(LANE_LABEL, l, true)), ["Fakten", "Tiefe", "Klausur & Rechnen"]));
check("per module „{done} / {planned} Min“, lanes stacked against the busiest module (30/60 = 50 %)",
  runs(mixHtml).includes("30 / 60 Min") && runs(mixHtml).includes("0 / 30 Min") && mixHtml.includes("style=\"width:50%\""));
check("the lanes and done minutes read out for screen readers (a lane under a minute as „< 1 Min“, an empty lane left out)",
  runs(mixHtml).includes("Fakten 30 Min · Tiefe 20 Min · Klausur & Rechnen 10 Min · erledigt 30 Min") &&
  runs(mixHtml).includes("Fakten 30 Min · Klausur & Rechnen < 1 Min · erledigt 0 Min"));
check("no mix rows: no section", !runs(render(dayOf({ mix: [] }))).includes("Heute nach Modul"));
check("no Klausurmodus switch (removed with the R console, 2026-11-29)", !attrsOf(base, "role=\"switch\"") && !base.includes("Klausurmodus"));
calls.length = 0;
const p13 = dayOf({
  taps: { figures: [{ factId: "f1", lectureId: "lec-lage", lectureNo: 1, moduleCode: "M5", page: 7, text: "Boxplot zeigt Median" }], merges: [], kern: [{ lectureId: "lec-lage", lectureNo: 1, lectureTitle: "Lagemaße", moduleCode: "M5", names: ["Median"] }] },
  proposals: [{ id: "p@2026-11-11", label: "+15 Min/Tag", from: "2026-11-11", to: null, minutesDelta: 15, projection: null }],
  calibration7d: { n: 12, right: 10 },
});
const p13Text = plain(render(p13));
check("P13's lines stay out: no taps, proposals, budget, calibration mini", !/Abbildung|Kern gestern|Vorschlag|\+15|Lernzeit|Bei „sicher“|Boxplot/.test(p13Text), p13Text);

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui day-plan checks passed");
