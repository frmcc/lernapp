// @suite conceptui
// Konzept-Lernen team engine — the day view's details and build badges (book §6.6 item 8, §6.7 ConceptQueueBadge; orchestrator notes
// erratum 6/7, F(1) chronic debt, decision D projection): ConceptDayDetails („Heute nicht eingeplant“: every DroppedWhat line, intake
// debt, T1 and T2 sweep-only lines, both footers, the exam-day projection with and without „Schätzung“) and ConceptQueueBadge (each
// state's one action, the six stage dots, questions live, „Was du lernst“, never „Löschen“). Pure, statistics fixtures (M5 Statistik II:
// VL 1 Lagemaße, VL 2 Streuungsmaße). ConceptDayPlan: tests/test-concept-ui-day.ts.
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayDetails } from "../src/components/concepts/ConceptDayDetails";
import { ConceptQueueBadge, type ConceptQueueBadgeProps } from "../src/components/concepts/ConceptQueueBadge";
import { DROPPED_LABEL, STAGE_LABEL, label } from "../src/lib/concepts/concept-labels";
import { TEAM_UPLOAD_PHASES, type TeamStudiedView } from "../src/lib/concepts/concept-team-contract";
import type { LectureBuildView } from "../src/lib/concepts/library-views";
import type { ConceptDayView, DroppedWhat, ExamReadinessRow } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── markup and element-tree helpers (as in test-concept-ui-day.ts) ──
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]);
const runs = (html: string) => html.split(/<[^>]+>/).map((t) => decode(t).trim()).filter(Boolean);
/** Each <li>'s text, tags dropped. */
const lis = (html: string) => (html.match(/<li[^>]*>[\s\S]*?<\/li>/g) ?? []).map((li) => decode(li.replace(/<[^>]+>/g, "")).trim());
function attrsOf(html: string, needle: string): Record<string, string> | null {
  const tag = (html.match(/<[a-z][^>]*>/g) ?? []).find((t) => t.includes(needle));
  return tag ? Object.fromEntries([...tag.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])])) : null;
}
type Props = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<Props>;
function hosts(node: ReactNode): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) { for (const c of n) walk(c as ReactNode); return; }
    if (!isValidElement<Props>(n)) return;
    if (typeof n.type === "function") { walk((n.type as (p: Props) => ReactNode)(n.props)); return; }
    out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}
const textOf = (el: El): string => runs(renderToStaticMarkup(el)).join(" ");

// ── fixtures ──
const dayOf = (o: Partial<ConceptDayView> = {}): ConceptDayView => ({
  day: "2026-11-10", budgetMin: 120, plannedMin: 96, doneMin: 45, overBudgetMin: 0, studyDay: true, offReason: null,
  weekdays: [120, 120, 120, 120, 120, 120, 60], kernCap: 3,
  lanes: { breadth: { budget: 60, used: 50 }, depth: { budget: 40, used: 30 }, format: { budget: 20, used: 16 } }, runden: [],
  mix: [{ moduleCode: "M4", moduleName: "Statistik I", plannedMin: 20, doneMin: 0, lanes: { breadth: 20, depth: 0, format: 0 } }],
  dropped: [], sweepOnly: [], demotedRecent: { t1: 0, t2: 0 }, intake: { newToday: 6, cap: 30, debt: [] },
  exams: [], mock: null, upcomingMocks: [], proposals: [], taps: { figures: [], merges: [], kern: [] },
  building: [], pendingGrades: 0, ungradedCount: 0, results: [], calibration7d: null, pendingIds: [], ungradedIds: [], lectureCount: 2, ...o,
});
const render = (day: ConceptDayView, language = "german", children?: ReactNode) => renderToStaticMarkup(h(ConceptDayDetails, { day, language }, children));
const sweepRow = { moduleCode: "M5", lectureNo: 2, tier: "T2" as const, count: 4 };
const NNBSP = "\u202F"; // fmtPercent's German narrow no-break space (TY-4)

// §1 what the planner left out
console.log("Heute nicht eingeplant — dropped lines");
const WHATS: DroppedWhat[] = ["reviews_t1", "reviews_t2", "intake", "deep_repeat", "deep_start", "integration", "exam_window", "no_item", "sweeps"];
const allDropped = dayOf({ dropped: WHATS.map((what, i) => ({ moduleCode: "M5", moduleName: "Statistik II", what, count: i + 2, minutes: i + 3 })) });
const dHtml = render(allDropped);
const dLis = lis(dHtml);
for (const [i, what] of WHATS.entries()) {
  if (what === "deep_start") continue;
  const line = `Statistik II: ${i + 2} ${label(DROPPED_LABEL, what, true)} (≈ ${i + 3} Min)`;
  check(`„{module}: {count} {what} (≈ {min} Min)“ for ${what}`, dLis.includes(line), line);
}
check("deep_start's sentence follows the Kern concepts it counts (one singular; English lower-cased after the dash)",
  dLis.includes("Statistik II: 6 Kernkonzepte — Tiefe startet, sobald Platz ist (≈ 7 Min)") &&
  lis(render(dayOf({ dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what: "deep_start", count: 1, minutes: 8 }] }), "english"))
    .includes("Statistik II: 1 core concept — depth starts as soon as there is room (≈ 8 min)"));
check("sweeps read „Klausur-Wiederholungen“ / “exam reviews”, never „Wiederholungen (T2)“; the reviews name their tier",
  label(DROPPED_LABEL, "sweeps", true) === "Klausur-Wiederholungen" && label(DROPPED_LABEL, "sweeps", false) === "exam reviews" &&
  label(DROPPED_LABEL, "reviews_t2", true) === "Wiederholungen (T2)" && label(DROPPED_LABEL, "reviews_t1", true) === "Wiederholungen (T1)" &&
  dLis.includes("Statistik II: 10 Klausur-Wiederholungen (≈ 11 Min)"));
check("every label is distinct (no two whats read alike)", new Set(WHATS.map((w) => label(DROPPED_LABEL, w, true))).size === WHATS.length);
check("English: „Statistik II: 10 exam reviews (≈ 11 min)“, summary „Not planned today“",
  lis(render(allDropped, "english")).includes("Statistik II: 10 exam reviews (≈ 11 min)") && runs(render(allDropped, "english")).includes("Not planned today"));
check("under a minute reads „< 1 Min“",
  lis(render(dayOf({ dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what: "intake", count: 1, minutes: 0 }] })))[0]?.endsWith("(< 1 Min)"));
const calm = render(dayOf({ dropped: allDropped.dropped.filter((d) => d.what !== "exam_window" && d.what !== "reviews_t1") }));
check("closed with its digest (planned, so calm): „Heute nicht eingeplant“ · „7 Posten“ as the summary (EN „9 items“), every line one tap away",
  attrsOf(calm, "<details")?.open === undefined && runs(calm)[0] === "Heute nicht eingeplant" && runs(calm)[1] === "7 Posten" && dLis.length === 9
  && runs(dHtml).includes("9 Posten") && runs(render(allDropped, "english")).includes("9 items"));
{
  // owner, 2026-11-24 („immer eingeklappt“): nothing opens the panel by itself; what used to open it sets a dot in the summary
  const t1 = (o: Partial<ConceptDayView>) => { const html = render(dayOf(o)); return attrsOf(html, "<details")?.open === undefined ? (runs(html)[1] === "mit Hinweis" ? "" : undefined) : "open"; };
  check("…a T1 warning marks it (a dot, „mit Hinweis“) and never opens it: a T1 fact demoted in 7 days, or a T1 sweep-only line; a T2 one does not",
    t1({ demotedRecent: { t1: 1, t2: 0 } }) === "" && t1({ sweepOnly: [{ ...sweepRow, tier: "T1" }] }) === "" && t1({ sweepOnly: [sweepRow], demotedRecent: { t1: 0, t2: 2 } }) === undefined);
  const win = (count: number, what: DroppedWhat = "exam_window") => t1({ dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what, count, minutes: 4 }] });
  check("…so do an exam refresh without a free day (E−10…E−2, `exam_window`) and a T1 review left out; a zero count or T2 does not",
    win(2) === "" && win(0) === undefined && win(3, "reviews_t1") === "" && win(0, "reviews_t1") === undefined && win(3, "reviews_t2") === undefined
    && attrsOf(dHtml, "<details")?.open === undefined && runs(dHtml)[1] === "mit Hinweis" && runs(render(allDropped, "english"))[1] === "with a note");
  const one = render(dayOf({ dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what: "intake", count: 1, minutes: 0 }] }), "english");
  check("…one line „1 item“; only the footer (no line): no digest", runs(one)[1] === "1 item"
    && runs(render(dayOf({ demotedRecent: { t1: 0, t2: 2 } })))[1] !== "0 Posten" && !/Posten/.test(render(dayOf({ demotedRecent: { t1: 0, t2: 2 } }))));
  const bare = renderToStaticMarkup(h(ConceptDayDetails, { day: allDropped, language: "german", bare: true }));
  check("…bare (inside ConceptDayPlan's accordion card): no card or rounded summary of its own", attrsOf(bare, "<details")?.class === "group/dropped"
    && !bare.includes("card-surface") && !bare.includes("rounded-[17px]") && dHtml.includes("group/dropped card-surface") && dHtml.includes("rounded-[17px]"));
}

// §2 intake debt and the facts kept only for the exam
console.log("intake debt, sweep-only lines");
const debtDay = dayOf({
  dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what: "intake", count: 4, minutes: 6 }],
  intake: { newToday: 30, cap: 30, debt: [{ moduleCode: "M5", count: 12 }, { moduleCode: "M4", count: 1 }, { moduleCode: "M9", count: 2 }, { moduleCode: "M3", count: 0 }] },
});
const debtLis = lis(render(debtDay));
check("„{n} neue Fakten warten (höchstens {cap} am Tag)“ per module, named from the day's rows (M5 from dropped, M4 from the mix)",
  debtLis.includes("Statistik II: 12 neue Fakten warten (höchstens 30 am Tag)") && debtLis.includes("Statistik I: 1 neuer Fakt wartet (höchstens 30 am Tag)"));
check("a module no row names shows its code; a zero debt no line", debtLis.includes("M9: 2 neue Fakten warten (höchstens 30 am Tag)") && !debtLis.some((l) => l.startsWith("M3")));
check("English: „12 new facts waiting (at most 30 a day)“", lis(render(debtDay, "english")).includes("Statistik II: 12 new facts waiting (at most 30 a day)"));
const sweepDay = dayOf({
  dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what: "reviews_t2", count: 3, minutes: 4 }],
  sweepOnly: [sweepRow, { moduleCode: "M5", lectureNo: 1, tier: "T1", count: 3 }, { moduleCode: "M5", lectureNo: 2, tier: "T1", count: 1 }, { moduleCode: "M5", lectureNo: 0, tier: "T2", count: 2 }],
});
const sweepLis = lis(render(sweepDay));
check("T2: „{n} T2-Fakten aus VL {k} nur noch vor der Klausur“", sweepLis.includes("Statistik II: 4 T2-Fakten aus VL 2 nur noch vor der Klausur"));
check("its T1 twin (a demoted T1 fact still counts as T1 overdue): „{n} T1-Fakten aus VL {k} …“, one is singular",
  sweepLis.includes("Statistik II: 3 T1-Fakten aus VL 1 nur noch vor der Klausur") && sweepLis.includes("Statistik II: 1 T1-Fakt aus VL 2 nur noch vor der Klausur"));
check("a lecture without a number drops „aus VL“", sweepLis.includes("Statistik II: 2 T2-Fakten nur noch vor der Klausur"));
check("English: „3 T1 facts from lecture 1 only before the exam“, „4 T2 facts from lecture 2 …“",
  lis(render(sweepDay, "english")).includes("Statistik II: 3 T1 facts from lecture 1 only before the exam") &&
  lis(render(sweepDay, "english")).includes("Statistik II: 4 T2 facts from lecture 2 only before the exam"));
check("lines in order: dropped, debt, sweeps", sweepLis[0].includes("Wiederholungen (T2)") && sweepLis[1].includes("T2-Fakten aus VL 2"));

// §3 the footer
console.log("footer");
const VALVE_DE = " in die Klausur-Wiederholung — so geplant, kein Fehler; mehr Zeit gibst nur du frei.";
const VALVE_EN = " to the exam review — as planned, not an error; only you can add time.";
const FOOTERS: [number, number, string, string][] = [
  [0, 0, "Nichts davon verfällt — es rückt nach, sobald Zeit ist. Mehr Zeit gibst nur du frei.", "Nothing is lost — it moves up when there is time. Only you can add time."],
  [2, 3, `2 T1- und 3 T2-Fakten wandern${VALVE_DE}`, `2 T1 and 3 T2 facts move${VALVE_EN}`],
  [0, 4, `4 T2-Fakten wandern${VALVE_DE}`, `4 T2 facts move${VALVE_EN}`],
  [3, 0, `3 T1-Fakten wandern${VALVE_DE}`, `3 T1 facts move${VALVE_EN}`],
  [1, 0, `1 T1-Fakt wandert${VALVE_DE}`, `1 T1 fact moves${VALVE_EN}`],
  [0, 1, `1 T2-Fakt wandert${VALVE_DE}`, `1 T2 fact moves${VALVE_EN}`],
  [1, 1, `1 T1- und 1 T2-Fakt wandern${VALVE_DE}`, `1 T1 fact and 1 T2 fact move${VALVE_EN}`],
  [1, 2, `1 T1-Fakt und 2 T2-Fakten wandern${VALVE_DE}`, `1 T1 fact and 2 T2 facts move${VALVE_EN}`],
];
for (const [t1, t2, de, en] of FOOTERS) {
  const d = dayOf({ sweepOnly: [sweepRow], demotedRecent: { t1, t2 } });
  check(`demoted in 7 days T1 ${t1} · T2 ${t2}: „${de.slice(0, 34)}…“ (and English)`, runs(render(d)).includes(de) && runs(render(d, "english")).includes(en),
    runs(render(d)).join(" | "));
}
check("the valve footer stands alone (demotions without a listed line)",
  runs(render(dayOf({ demotedRecent: { t1: 0, t2: 2 } }))).includes(`2 T2-Fakten wandern${VALVE_DE}`));

// §4 the exam-day projection
console.log("exam-day projection");
const exam = (o: Partial<ExamReadinessRow> = {}): ExamReadinessRow => ({
  moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", teil: 0, examId: "ex-1", label: "Klausur Statistik II",
  date: "2026-11-24", daysUntil: 14, phase: "runup", readiness: 84, reviewsSoFar: 240,
  projection: { high: 0.816, t2: 0.61, core: 0.88, targetHigh: 0.9, belowTarget: 3, factor: 0.746, estimate: false, units: { high: 18, t2: 9, core: 3 } },
  coverage: { t1Secure: 14, t1Total: 18, kernAtTarget: 2, kernTotal: 3, figurePagesOpen: 0 }, profile: "confirmed",
  mock: { state: "none", day: null, availableToday: false, predicted: null, actual: null, rundeId: null, mockId: null }, windowUnplaced: 0, dormant: false, ...o,
});
const pDay = dayOf({ mix: [], exams: [
  exam(),
  exam({ examId: "ex-2", moduleCode: "M4", teil: 1, phase: "window", daysUntil: 9, projection: { high: 0.64, t2: 0.4, core: 0.7, targetHigh: 0.9, belowTarget: 9, factor: 1, estimate: true, units: { high: 12, t2: 5, core: 2 } } }),
  exam({ examId: "ex-3", moduleCode: "M6", phase: "freeze", daysUntil: 5 }), exam({ examId: "ex-4", moduleCode: "M7", phase: "eve", daysUntil: 1 }),
  exam({ examId: "ex-5", moduleCode: "M8", phase: "term", daysUntil: 40 }), exam({ examId: "ex-6", moduleCode: "M2", phase: "examDay", daysUntil: 0 }),
  exam({ examId: "ex-7", moduleCode: "M1", phase: "runup", projection: null }),
] });
const pHtml = render(pDay);
const pLis = lis(pHtml);
check(`„{moduleCode} am Prüfungstag: {pct} % Kernfakten (Ziel {t} %)“ without „Schätzung“ once enough reviews count`,
  pLis.includes(`M5 am Prüfungstag: 82${NNBSP}% Kernfakten (Ziel 90${NNBSP}%)`));
check("an estimate carries the „Schätzung“ chip; a Teil exam names its Teil",
  pLis.includes(`M4 Teil I am Prüfungstag: 64${NNBSP}% Kernfakten (Ziel 90${NNBSP}%)Schätzung`) && runs(pHtml).filter((t) => t === "Schätzung").length === 1);
check("only E−21…E−1 (run-up, window, freeze, eve) with a projection: no term, exam-day or projection-less row",
  eq(pLis.map((l) => l.split(" ")[0]), ["M5", "M4", "M6", "M7"]));
check("English: „M5 on exam day: 82% of core facts (target 90%)“ and „Estimate“",
  lis(render(pDay, "english")).includes("M5 on exam day: 82% of core facts (target 90%)") && runs(render(pDay, "english")).includes("Estimate"));
check("projections alone: closed and marked, no footer (nothing was left out)", attrsOf(pHtml, "<details")?.open === undefined && runs(pHtml)[1] === "mit Hinweis" && !/verfällt|wandern/.test(pHtml));
{
  // declutter (D3): with the exam strip on screen its rows carry the projections, so the panel leaves them out and stays calm
  const off = (d: ConceptDayView) => renderToStaticMarkup(h(ConceptDayDetails, { day: d, language: "german", projections: false }));
  const withLine = dayOf({ ...pDay, dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what: "reviews_t2", count: 3, minutes: 4 }], exams: pDay.exams.map((e) => ({ ...e, sweepsMissed: 2 })) });
  check("projections={false}: no projection or missed-review line (they sit in the exam strip), so nothing marks it; alone: nothing at all",
    off(pDay) === "" && attrsOf(off(withLine), "<details")?.open === undefined && !runs(off(withLine)).includes("mit Hinweis") && !/Prüfungstag|nicht geschafft|Schätzung/.test(off(withLine))
    && lis(off(withLine)).length === 1 && /Prüfungstag/.test(render(withLine)));
}

// §5 when it shows at all
console.log("presence");
check("nothing left out, no debt, no sweep, no near projection, no children: nothing rendered",
  render(dayOf({ exams: [exam({ phase: "term" })] })) === "");
const kids = render(dayOf(), "german", h("p", { id: "budget" }, "Tagesbudget-Slot"));
check("P13's children render at the end of a closed disclosure without a footer",
  !!attrsOf(kids, "<details") && attrsOf(kids, "<details")?.open === undefined && kids.includes("<p id=\"budget\">Tagesbudget-Slot</p></div></details>") && !/verfällt/.test(kids));

// §6 ConceptQueueBadge
console.log("ConceptQueueBadge");
const studied: TeamStudiedView = {
  topics: [
    { lectureId: "lec-lage", title: "Lagemaße", t1: 6, t2: 3, t3: 4, units: 5, studiedUnits: 4, sets: 1, setMembers: 3 },
    { lectureId: "lec-streu", title: "Streuungsmaße", t1: 1, t2: 0, t3: 2, units: 1, studiedUnits: 1, sets: 0, setMembers: 0 },
  ],
  t1UnitsWithout: ["Modus", "Interquartilsabstand"], studiedFacts: 10,
  rows: { T1: { fact: 7, set: 1, core: 2, procedure: 0, slots: 11 }, T2: { fact: 3, set: 0, core: 0, procedure: 0, slots: 3 } },
};
const build = (o: Partial<LectureBuildView> = {}): LectureBuildView => ({
  lectureId: "lec-lage", lectureTitle: "Lagemaße", lectureNo: 1, moduleCode: "M5", runId: "run-1", state: "running", done: 7, total: 19,
  stages: [{ key: "read", state: "done" }, { key: "build", state: "done" }, { key: "verify", state: "running" }, { key: "quick", state: "pending" }, { key: "link", state: "degraded" }, { key: "deep", state: "skipped" }],
  notBefore: null, itemsLive: 4, commitRev: 2, message: "Karten werden gebaut … 7/19",
  tokens: { input: 120_000, output: 64_000, byRole: [], budget: 300_000, overBudget: false }, ...o,
});
const calls: string[] = [];
const rec = (name: string) => (id: string) => { calls.push(`${name}(${id})`); };
const all = { onStop: rec("stop"), onResume: rec("resume"), onRetry: rec("retry") };
const badge = (b: LectureBuildView, o: Partial<ConceptQueueBadgeProps> = {}) => h(ConceptQueueBadge, { build: b, language: "german", ...all, ...o });
const STATES: [LectureBuildView["state"], string | null, "stop" | "resume" | "retry" | null][] = [
  ["queued", "Stoppen", "stop"], ["running", "Stoppen", "stop"], ["waiting_login", "Stoppen", "stop"], ["waiting_quota", "Stoppen", "stop"],
  ["stopped", "Fortsetzen", "resume"], ["error", "Nochmal bauen", "retry"], ["degraded", "Nochmal bauen", "retry"], ["done", null, null],
];
const HANDLER = { stop: "onStop", resume: "onResume", retry: "onRetry" } as const;
for (const [state, text, call] of STATES) {
  const tree = badge(build({ state }));
  const buttons = hosts(tree).filter((e) => e.type === "button");
  calls.length = 0;
  for (const b of buttons) (b.props.onClick as () => void)();
  check(`${state}: ${text && call ? `one „${text}“ → ${HANDLER[call]}(lectureId)` : "no button"}, never „Löschen“`,
    eq(buttons.map(textOf), text ? [text] : []) && eq(calls, call ? [`${call}(lec-lage)`] : []) && !renderToStaticMarkup(tree).includes("Löschen"), buttons.map(textOf).join("|"));
}
check("a missing handler hides its button (P13 may wire a subset)", !renderToStaticMarkup(badge(build(), { onStop: undefined })).includes("<button"));
check("the action names its lecture for screen readers: „Stoppen: VL 1 Lagemaße“ / „Build again: Lecture 1 Lagemaße“",
  attrsOf(renderToStaticMarkup(badge(build())), "<button")?.["aria-label"] === "Stoppen: VL 1 Lagemaße" &&
  attrsOf(renderToStaticMarkup(badge(build({ state: "error" }), { language: "english" })), "<button")?.["aria-label"] === "Build again: Lecture 1 Lagemaße");
const bHtml = renderToStaticMarkup(badge(build()));
check("the server's message as sent, behind the ink live dot while it builds (SY6: one working signal, no amber)",
  runs(bHtml).includes("Karten werden gebaut … 7/19") && /rounded-full shrink-0 live-dot"><\/span><span class="min-w-0">Karten/.test(bHtml) && !bHtml.includes("amber"));
check("queued, or waiting for a login or quota: a still ring, nothing moves (SY6: waiting looks like waiting)",
  (["queued", "waiting_login", "waiting_quota"] as const).every((state) => {
    const w = renderToStaticMarkup(badge(build({ state, message: "wartet auf Kontingent (ab 14:30)" })));
    return /rounded-full shrink-0 border-\[1\.5px\] border-ink-400"><\/span><span class="min-w-0">wartet/.test(w) && !/live-dot|animate-/.test(w);
  }));
check("a failed build's dot is clay and still; a stopped one muted",
  /bg-clay-600"><\/span><span class="min-w-0">Bau/.test(renderToStaticMarkup(badge(build({ state: "error", message: "Bau fehlgeschlagen — nichts gespeichert." })))) &&
  /bg-ink-300"><\/span><span class="min-w-0">gestoppt/.test(renderToStaticMarkup(badge(build({ state: "stopped", message: "gestoppt" })))));
const STAGE_PHASE = ["read", "facts", "check", "quick", "link", "depth"];
const phaseText = STAGE_PHASE.map((k) => TEAM_UPLOAD_PHASES.find((p) => p.key === k)?.de);
check("six stage dots labelled by STAGE_LABEL, the upload's six phases in order",
  eq(build().stages.map((s) => label(STAGE_LABEL, s.key, true)), phaseText) && eq(phaseText, ["Lesen", "Karten & Fakten", "Prüfen", "Erste Fragen", "Verknüpfen", "Tiefenfragen"]));
check("each dot's state as text for screen readers",
  eq(lis(bHtml), ["Lesen: fertig", "Karten & Fakten: fertig", "Prüfen: läuft", "Erste Fragen: steht aus", "Verknüpfen: unvollständig", "Tiefenfragen: übersprungen"]));
check("done ink, running solid ink and still (its label stressed), pending hollow, degraded clay, skipped muted; the lead dot the one live dot",
  ["bg-ink-600", "w-[7px] h-[7px] rounded-full shrink-0 bg-ink-900\"", "border border-ink-300", "bg-clay-600", "bg-ink-300 opacity-60"].every((c) => bHtml.includes(c)) &&
  bHtml.includes("<span class=\"font-semibold text-ink-900\">Prüfen</span>") && (bHtml.match(/live-dot/g) ?? []).length === 1 && !bHtml.includes("animate-"));
check("English stages and states", eq(lis(renderToStaticMarkup(badge(build(), { language: "english" }))).slice(0, 3), ["Reading: done", "Cards & facts: done", "Checking: running"]));
check("„{n} Fragen schon bereit“ (one singular, none no line; English „questions ready“)",
  runs(bHtml).includes("4 Fragen schon bereit") && runs(renderToStaticMarkup(badge(build({ itemsLive: 1 })))).includes("1 Frage schon bereit") &&
  !renderToStaticMarkup(badge(build({ itemsLive: 0 }))).includes("bereit") && runs(renderToStaticMarkup(badge(build(), { language: "english" }))).includes("4 questions ready"));
const sHtml = renderToStaticMarkup(badge(build({ studied }), { showStudied: true }));
const sLis = lis(sHtml);
check("„Was du lernst“: a closed disclosure",
  runs(sHtml).includes("Was du lernst") && attrsOf(sHtml, "<details")?.open === undefined);
check("per topic „{title}: {t1} T1 · {t2} T2 · {studied}/{units} Einheiten · {sets} Listen ({members} Glieder)“",
  sLis.includes("Lagemaße: 6 T1 · 3 T2 · 4/5 Einheiten · 1 Liste (3 Glieder)") && sLis.includes("Streuungsmaße: 1 T1 · 0 T2 · 1/1 Einheit · 0 Listen (0 Glieder)"));
check("„Ohne gelernten Fakt: …“ names the Reader-T1 units without a studied fact", runs(sHtml).includes("Ohne gelernten Fakt: Modus, Interquartilsabstand"));
check("per studied tier „T1: {fact} Fakten · {set} Listen · {core} Kern · {slots} Plätze“, T2 likewise",
  sLis.includes("T1: 7 Fakten · 1 Liste · 2 Kern · 11 Plätze") && sLis.includes("T2: 3 Fakten · 0 Listen · 0 Kern · 3 Plätze"));
const sEn = renderToStaticMarkup(badge(build({ studied }), { showStudied: true, language: "english" }));
check("English: „What you study“, „units“, „lists (… members)“, „No studied fact: …“, „T1: 7 facts · 1 list · 2 core · 11 slots“",
  runs(sEn).includes("What you study") && lis(sEn).includes("Lagemaße: 6 T1 · 3 T2 · 4/5 units · 1 list (3 members)") &&
  runs(sEn).includes("No studied fact: Modus, Interquartilsabstand") && lis(sEn).includes("T1: 7 facts · 1 list · 2 core · 11 slots"));
const noT2 = { ...studied, t1UnitsWithout: [], rows: { ...studied.rows, T2: { fact: 0, set: 0, core: 0, procedure: 0, slots: 0 } } };
const nHtml = renderToStaticMarkup(badge(build({ studied: noT2 }), { showStudied: true }));
check("a tier with nothing studied and an empty unit list leave no line", !lis(nHtml).some((l) => l.startsWith("T2:")) && !nHtml.includes("Ohne gelernten Fakt"));
check("no disclosure without showStudied, or before the queue poll brought `studied`",
  !renderToStaticMarkup(badge(build({ studied }))).includes("Was du lernst") && !renderToStaticMarkup(badge(build(), { showStudied: true })).includes("Was du lernst"));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui day-details checks passed");
