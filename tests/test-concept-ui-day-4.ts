// @suite conceptui
// Konzept-Lernen team engine — the day's Runden by module ([owner, 2026-10-24] „warum steht da zweimal das gleiche — ich will, dass
// alles schön sortiert aussieht“): a module's Runden share one card, its name and lectures once, then „Runde 1…n“; the modules in
// the server's order of their first Runde (the next one on top); the lectures wrap instead of being cut short
// (ConceptDayRunden › rundenByModule, › ownTopics, › RundeHead, › RundeRow). Rendered to static markup; statistics fixtures only (root rule 12).
// §4 pins the day view's files as text; §5 the declutter pass ([owner, 2026-10-30] „looks a bit cluttered and overcrowded … dont hurt
// the webapp one bit“): exam chips once per card, phone widths, the exam strip's fold, footnote and projection rows, one card of two
// folds, quiet row tags — every row, number and button still rendered, at most one tap away.
import fs from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import { ConceptDayTaps } from "../src/components/concepts/ConceptDayTaps";
import { dayLine } from "../src/components/concepts/ConceptDesk";
import { ownTopics, rundenByModule } from "../src/components/concepts/ConceptDayRunden";
import { ConceptExamStrip } from "../src/components/concepts/ConceptExamStrip";
import type { ExamReadinessRow, RundeSummary } from "../src/lib/concepts/study-views";
import { DAY, dayView, eq, rundeRow } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const noop = () => {};
const count = (hay: string, needle: string) => hay.split(needle).length - 1;
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
/** The text runs between tags. */
const runs = (html: string) => html.split(/<[^>]+>/).map((t) => t.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]).trim()).filter(Boolean);

// ── fixtures: M7 (one long name, two lectures sharing a prefix, three Runden — the owner's case), M6 (one Runde), Statistik 1 (no code) ──
const M7 = "Quantitative Methoden: Inferenzstatistik und Versuchsplanung";
const VA = "Inferenzstatistik: Einfaktorielle Varianzanalyse", MW = "Inferenzstatistik: Zweifaktorielle Varianzanalyse mit Messwiederholung";
const REG = "Inferenzstatistik: Multiple Regression";
const m7 = (n: number, o: Partial<RundeSummary> = {}) =>
  rundeRow({ key: `3|${M7}#${n}@${DAY}`, moduleCode: "M7", moduleName: M7, subjectMain: M7, topics: [VA, MW], estMin: 12, ...o });
const m6 = (o: Partial<RundeSummary> = {}) =>
  rundeRow({ key: `3|Diagnostik#1@${DAY}`, moduleCode: "M6", moduleName: "Diagnostik", subjectMain: "Diagnostik", topics: ["Klassische Testtheorie"], estMin: 5, ...o });
const s1 = rundeRow({ key: `1|Statistik 1#1@${DAY}`, semester: 1, moduleCode: "Statistik 1", moduleName: "Statistik 1", subjectMain: "Statistik 1", topics: ["Skalenniveaus"], estMin: 3 });
const props = (runden: RundeSummary[], o: Partial<ConceptDayPlanProps> = {}): ConceptDayPlanProps => ({
  day: dayView({ runden, results: [], building: [], pendingGrades: 0, ungradedCount: 0 }), language: "german", building: [], results: [], openResultId: null,
  trust: null, actions: {} as never, onOpenResult: noop, onStart: noop, onResume: noop, onRegradeAll: noop, onStop: noop, onResumeBuild: noop, onRetryBuild: noop,
  keyRows: true, ...o,
});
const render = (runden: RundeSummary[], o: Partial<ConceptDayPlanProps> = {}) => renderToStaticMarkup(h(ConceptDayPlan, props(runden, o)));
const rowKeys = (html: string) => [...html.matchAll(/data-runde-key="([^"]*)"/g)].map((x) => x[1]);
const keysOf = (groups: RundeSummary[][]) => groups.map((g) => g.map((r) => r.key));

// §1 the grouping
console.log("§1 rundenByModule");
{
  const [a, b, c] = [m7(1), m7(2), m7(3, { topics: [REG, VA] })];
  check("one group per module (semester + subject), in the order its first Runde comes; a module's planned Runden keep the server's order",
    eq(keysOf(rundenByModule([a, b, m6(), c, s1])), [[a.key, b.key, c.key], [m6().key], [s1.key]]));
  const done = m7(1, { state: "done", rundeId: "R1", progress: { done: 12, total: 12, firstTry: 10 } });
  const active = m7(3, { state: "active", rundeId: "R3", progress: { done: 4, total: 13, firstTry: 3 } });
  check("inside a module: done, active, planned (the server sends active, planned, done), so its numbers count up as he works",
    eq(keysOf(rundenByModule([active, m6(), b, done])), [[done.key, active.key, b.key], [m6().key]]));
  // the server's `started` (the order today's Runden were started): #1 paused, then #2 started and finished
  const paused = m7(1, { state: "active", rundeId: "R1", started: 0 }), second = m7(2, { state: "done", rundeId: "R2", started: 1 });
  check("a started Runde keeps its number: #1 paused, #2 started and finished → „Runde 1 · Fortsetzen“ over „Runde 2 ✓“, then the planned one",
    eq(keysOf(rundenByModule([paused, c, second])), [[paused.key, second.key, c.key]])
    && eq(keysOf(rundenByModule([m7(2, { state: "active", rundeId: "R2", started: 1 }), c, m7(1, { state: "done", rundeId: "R1", started: 0 })])), [[a.key, b.key, c.key]]));
  check("the same subject in another semester is a module of its own; one Runde stays a group of one",
    eq(keysOf(rundenByModule([a, m7(2, { semester: 4 })])), [[a.key], [m7(2, { semester: 4 }).key]]) && eq(keysOf(rundenByModule([s1])), [[s1.key]]));
}

// §2 the owner's day: three Runden of M7 drawing from the same lectures, between them M6, then Statistik 1
console.log("§2 one card per module");
{
  const day = [m7(1), m7(2, { estMin: 13 }), m6(), m7(3, { estMin: 11, topics: [REG, VA] }), s1];
  const html = render(day), r = runs(html);
  check("M7's name and lectures show ONCE (they read the same on three rows before): the card's head, the union of its lectures",
    count(html, `>M7 ${M7}<`) === 1 && html.includes(`title="${VA} · ${MW} · ${REG}"><span class="sm:hidden">${VA} +2</span><span class="max-sm:hidden">${VA} · ${MW} +1</span>`),
    String(count(html, `>M7 ${M7}<`)));
  check("…„Runde 1“, „Runde 2“, „Runde 3“ in its card („von 3“ for a screen reader), each over its own counts; the head sums them: „3 Runden · ≈ 36 Min“",
    eq(r.filter((t) => /^Runde \d$/.test(t)), ["Runde 1", "Runde 2", "Runde 3"]) && r.includes("3 Runden · ≈ 36 Min") && count(html, '<span class="sr-only"> von 3</span>') === 3
    // the counts, then their minutes in a no-wrap span of their own (declutter: „≈ {n} Min“ never split on a phone)
    && eq(r.slice(r.indexOf("Runde 2") + 2, r.indexOf("Runde 2") + 4), ["6 Karten · 1 Tiefenfrage · 1 Aufzählung ·", "≈ 13 Min"]));
  check("only Runde 3, whose main lecture is none of its siblings', names its lectures (one, then „+n“, all in `title`); Runde 1 and 2 share theirs: the number alone",
    html.includes(`title="${REG} · ${VA}">Runde 3<span class="sr-only"> von 3</span><span class="font-normal text-ink-600"> · ${REG} +1</span>`)
    && /font-semibold line-clamp-2 text-ink-900">Runde 1</.test(html) && /font-semibold line-clamp-2 text-ink-900">Runde 2</.test(html));
  const card = [m7(1), m7(2, { topics: [VA, MW, REG] }), m7(3, { topics: [REG, VA] })];
  check("ownTopics: a shared main lecture names none, whatever follows it; another main lecture names its Runde's; none without lectures",
    eq(ownTopics(card[0], card), []) && eq(ownTopics(card[1], card), []) && eq(ownTopics(card[2], card), [REG, VA])
    && eq(ownTopics(m7(1, { topics: [] }), [m7(1, { topics: [] }), card[2]]), []));
  const swapped = [m7(1), m7(2, { topics: [MW, VA] })];
  check("…two Runden of the same two lectures, each mostly another one, both say so: two rows never name the same lecture",
    eq(ownTopics(swapped[0], swapped), [VA, MW]) && eq(ownTopics(swapped[1], swapped), [MW, VA]));
  check("sorted: M7's three Runden together, then M6, then Statistik 1 — each Runde row keeps its key",
    eq(rowKeys(html), [m7(1).key, m7(2).key, m7(3).key, m6().key, s1.key]) && r.indexOf("M6 Diagnostik") < r.indexOf("Statistik 1"));
  check("one primary action, on M7's first Runde (the server's first), its button inside that row",
    count(html, "btn-primary") === 1 && count(html, "data-lead-action") === 1
    && html.indexOf("btn-primary") > html.indexOf(`data-runde-key="${m7(1).key}"`) && html.indexOf("btn-primary") < html.indexOf(`data-runde-key="${m7(2).key}"`));
  check("the card is a labelled group that is no focus home of its own; its lines keep a button beside them on a phone (no w-full)",
    html.includes(`role="group" aria-label="M7 ${M7}" class="card-surface"`) && !/role="group"[^>]*data-focus-home/.test(html)
    && /data-runde-key="[^"]*#2@[^"]*" class="border-t[^"]*"><div[^>]*><p[^>]*>Runde 2<span/.test(html) && !/border-t[^>]*>(?:(?!data-runde-key).)*w-full/.test(html));
  check("a module with one Runde stays one row as before, in a card of its own (a second Runde later joins it without a remount): "
    + "its module small over its lectures, no „Runde 1“, no sum line",
    /<div class="card-surface"><div data-runde-key="[^"]*" class="p-4/.test(html)
    && /<p class="text-\[12px\][^"]*" title="M6 Diagnostik">M6 Diagnostik<\/p><p[^>]*>Klassische Testtheorie<\/p><p[^>]*>[^<]* · <span class="whitespace-nowrap">≈ 5 Min<\/span><\/p>/.test(html)
    && !runs(render([m6(), s1])).some((t) => /^Runde \d$|Runden ·/.test(t)));
  check("long lectures wrap to two lines instead of being cut short; all of them stay in `title`",
    html.includes(`line-clamp-2" title="${VA} · ${MW} · ${REG}">`) && !/font-semibold[^"]*truncate/.test(html));
  const en = runs(render(day, { language: "english" }));
  check("English: „Round 1“ (of 3) … „3 rounds · ≈ 36 min“", en.includes("Round 1") && en.includes("of 3") && en.includes("Round 3") && en.includes("3 rounds · ≈ 36 min"));
}

// §3 through the day: a done Runde stays first in its card, the active one leads, a finished module goes last
console.log("§3 states");
{
  const done = m7(1, { state: "done", rundeId: "R1", progress: { done: 12, total: 12, firstTry: 10 }, estMin: 11 });
  const active = m6({ state: "active", rundeId: "R6", progress: { done: 4, total: 9, firstTry: 3 } });
  const html = render([active, m7(2), m7(3), s1, done]), r = runs(html);
  check("the active Runde's module comes first and holds the one primary action, „Fortsetzen · 4/9“",
    rowKeys(html)[0] === active.key && count(html, "btn-primary") === 1 && /btn-primary[^"]*"[^>]*>Fortsetzen · 4\/9</.test(html));
  check("M7's done Runde is its „Runde 1“, muted, with „✓ 10/12 beim ersten Versuch“ and no button; „Runde 2“ and „Runde 3“ follow",
    eq(rowKeys(html).slice(1, 4), [done.key, m7(2).key, m7(3).key]) && /text-ink-600">Runde 1<span class="sr-only"> von 3<\/span><\/p>/.test(html)
    && html.includes("10/12 beim ersten Versuch") && r.filter((t) => t === "Runde starten").length === 3);
  check("the header's „noch {n} Runden“ (ConceptDesk › dayLine) counts exactly the rows that carry a button",
    dayLine(dayView({ runden: [active, m7(2), m7(3), s1, done] }), true).endsWith("noch 4 Runden") && r.filter((t) => t === "Runde starten" || t.startsWith("Fortsetzen")).length === 4);
  const firstButton = (rs: RundeSummary[]) => (render(rs).match(/<button[^>]*>/g) ?? [])[0] ?? "";
  const unsorted = dayView().runden; // the harness: done #1, planned #2, active #3 of one module, in that order
  check("the one primary action is the first button on the day, whatever order the list comes in, with an active Runde and without",
    /data-lead-action="" class="btn-primary/.test(firstButton(unsorted)) && count(render(unsorted), "btn-primary") === 1
    && /data-lead-action="" class="btn-primary/.test(firstButton(unsorted.map((x) => (x.state === "active" ? { ...x, state: "planned" as const, rundeId: null } : x)))));
  // across modules too (an order the server never sends, so only the rendered order can pick it): M7's „Runde 2“, not M6
  const mixed = [m7(1, { state: "done", rundeId: "R1" }), m6(), m7(2)], mixedHtml = render(mixed), at = mixedHtml.indexOf("btn-primary");
  const twoOpen = [m7(2), m6({ state: "active", rundeId: "R6" }), m7(1, { state: "active", rundeId: "R1", progress: { done: 1, total: 9, firstTry: 1 } })];
  check("…across modules too: the lead is the first startable row on screen, never the list's first planned or active one in another card",
    /data-lead-action="" class="btn-primary/.test(firstButton(mixed)) && count(mixedHtml, "btn-primary") === 1
    && at > mixedHtml.indexOf(`data-runde-key="${m7(2).key}"`) && at < mixedHtml.indexOf(`data-runde-key="${m6().key}"`)
    && /data-lead-action="" class="btn-primary/.test(firstButton(twoOpen)) && /btn-primary[^"]*">Fortsetzen · 1\/9</.test(render(twoOpen)));
  const doneElsewhere = m7(1, { state: "done", rundeId: "R1", progress: { done: 3, total: 3, firstTry: 3 }, topics: [REG] });
  check("the head names the lectures still ahead first, a done Runde's after them",
    runs(render([m7(2), doneElsewhere])).includes(`${VA} · ${MW} +1`));
  const finished = render([m7(2), m6({ state: "done", rundeId: "R6", progress: { done: 9, total: 9, firstTry: 9 } }), done]);
  check("a module whose Runden are all done stays after the ones still open (the server sends done last); M7's done one joins its card",
    eq(rowKeys(finished), [done.key, m7(2).key, m6().key]));
  check("two Runden of a module with the same lectures and counts never stand as two equal rows: „Runde 1“ / „Runde 2“ name them",
    eq(runs(render([m7(1), m7(2)])).filter((t) => /^Runde \d$/.test(t)), ["Runde 1", "Runde 2"]));
}

// §4 the day view's files (-library-7 §7 pinned the P13 ones until the declutter pass moved them here)
console.log("§4 text pins");
for (const f of ["ConceptDayRunden", "ConceptDayPlan", "ConceptDayTaps", "ConceptExamStrip", "ConceptBudget"]) {
  const src = fs.readFileSync(`src/components/concepts/${f}.tsx`, "utf8");
  const widths = [...src.matchAll(/(?<![\w-])(?:min-)?w-(?:\[(\d+(?:\.\d+)?)px\]|(\d+(?:\.\d+)?)(?![\w.[]))/g)].map((m) => (m[1] ? Number(m[1]) : Number(m[2]) * 4));
  check(`${f}: "use client", no fetch, listener, hook import or width over 343 px`, src.startsWith("\"use client\";\n") && !/\bfetch\(/.test(src)
    && !src.includes("addEventListener") && !src.includes("@/hooks/") && widths.every((w) => w <= 343), String(widths));
}

// §5 the declutter pass
console.log("§5 declutter");
{
  const both = { examWindow: true, examFormat: true };
  const sharedHtml = render([m7(1, both), m7(2, both), m7(3, { examWindow: true })]), sRuns = runs(sharedHtml), head = sharedHtml.slice(0, sharedHtml.indexOf("Runde 1<"));
  check("exam chips every Runde of a card carries stand once, in its head; one only some carry stays on those rows",
    sRuns.filter((t) => t === "Klausurfenster").length === 1 && head.includes(">Klausurfenster<") && sRuns.filter((t) => t === "Klausurformat").length === 2
    && !head.includes(">Klausurformat<"), sRuns.join(" | "));
  check("…sentence pills (pill pill-soft), never the caps pill; a module's only Runde keeps both of its own",
    !/class="pill">/.test(sharedHtml) && sharedHtml.includes("class=\"pill pill-soft\">Klausurfenster")
    && runs(render([m6(both)])).filter((t) => t === "Klausurfenster" || t === "Klausurformat").length === 2);
  const btns = (render([m6(), s1]).match(/<button[^>]*class="btn-[^"]*"/g) ?? []);
  check("on a phone only the lead's button spans its card; another module's lone Runde sits at its own width, still btn-secondary btn-md",
    btns.length === 2 && /btn-primary btn-md w-full sm:w-auto/.test(btns[0]) && /btn-secondary btn-md self-start sm:self-auto/.test(btns[1]) && !btns[1].includes("w-full"), String(btns));
  const day = render([m7(1), m7(2), m6()]);
  check("a counts line never hyphenates (hyphens-manual beats the base layer's auto) and keeps „≈ {n} Min“ in one no-wrap span",
    count(day, "hyphens-manual") === 3 && count(day, '<span class="whitespace-nowrap">≈ ') === 3 && runs(day).includes("≈ 5 Min"));
}
{
  // the exam strip: the next two, every near exam, every live mock show; the rest fold behind one labelled summary
  const NO_MOCK: ExamReadinessRow["mock"] = { state: "none", day: null, availableToday: false, predicted: null, actual: null, rundeId: null, mockId: null };
  const ex = (examId: string, daysUntil: number, o: Partial<ExamReadinessRow> = {}) => ({ moduleCode: "M6", moduleName: "Diagnostik", teil: 0, examId, date: "2027-02-15",
    daysUntil, phase: "term", readiness: null, reviewsSoFar: 3, projection: null, profile: "confirmed", mock: NO_MOCK, ...o }) as ExamReadinessRow;
  const mock = (state: ExamReadinessRow["mock"]["state"]) => ({ mock: { ...NO_MOCK, state, mockId: "mk", rundeId: "rk", day: "2027-02-01" } });
  const strip = (exams: ExamReadinessRow[], language = "german") => renderToStaticMarkup(h(ConceptExamStrip, { exams, mocks: [], today: DAY, language,
    onOpen: noop, onAcceptMock: noop, onStartMock: noop, onResumeMock: noop }));
  const ids = (html: string) => [...html.matchAll(/>(\d+)<\/span> <span[^>]*>Tage</g)].map((m) => Number(m[1]));
  const split = (html: string) => { const at = html.indexOf("<details"); return at < 0 ? [ids(html), []] : [ids(html.slice(0, at)), ids(html.slice(at))]; };
  const far = [ex("f1", 93), ex("f2", 95), ex("f3", 99, { profile: "missing" }), ex("f4", 100), ex("f5", 102, mock("proposed"))];
  const html = strip(far);
  check("five far exams: the next two and the proposed mock show, two fold behind „2 weitere Klausuren“ · „1 ohne Profil“, closed",
    eq(split(html), [[93, 95, 102], [99, 100]]) && runs(html).includes("2 weitere Klausuren") && runs(html).includes("1 ohne Profil")
    && /<details class="group\/more">/.test(html) && count(html, "data-focus-home") === 5 && count(html, "Prüfung") === 0, JSON.stringify(split(html)));
  check("…EN „2 more exams“ · „1 without a profile“; one folded: „1 weitere Klausur“; none folded: no summary",
    runs(strip(far, "english")).includes("2 more exams") && runs(strip(far, "english")).includes("1 without a profile")
    && runs(strip(far.slice(0, 3))).includes("1 weitere Klausur") && !strip(far.slice(0, 2)).includes("<details"));
  const live = (state: ExamReadinessRow["mock"]["state"]) => split(strip([...far.slice(0, 2), ex("x", 120, mock(state))]))[0].includes(120);
  check("a mock row never moves: proposed, then taken over (planned), then running (open) stays shown; only a done one folds",
    live("proposed") && live("planned") && live("open") && !live("done") && !live("none"));
  check("every exam from E−21 to its day shows wherever it stands in the list",
    eq(split(strip([...far, ex("n1", 20, { phase: "runup" }), ex("n2", 0, { phase: "examDay" })]))[0], [93, 95, 102, 20]) && strip([ex("n2", 0, { phase: "examDay" })]).includes(">heute</span>"));
  const old = ex("o", 9, { phase: "window", reviewsSoFar: 40, readiness: 71, profile: "missing", sweepsMissed: 2,
    projection: { high: 0.64, t2: 0.4, core: 0.7, targetHigh: 0.9, belowTarget: 9, factor: 1, estimate: true, units: { high: 12, t2: 5, core: 2 } } });
  const near = strip([old]), NN = " ";
  check("the forecast threshold once, under the card, only while an exam is young; never on a row",
    count(html, "Prognose je Klausur ab 20 Wiederholungen") === 1 && !html.includes("Prognose ab") && !near.includes("Prognose je Klausur")
    && strip(far, "english").includes("Forecast per exam after 20 reviews"));
  check("phase and missing profile as sentence pills (pill pill-soft, pill pill-todo pill-soft)",
    near.includes('class="pill pill-soft">Auffrischfenster') && near.includes('class="pill pill-todo pill-soft">Profil fehlt') && !/class="pill(?: pill-todo)?">/.test(near));
  check("E−21…E−1: the exam-day projection and the exam reviews not reached on the exam's own third line, apart from „Prognose 71 %“",
    near.includes(`<div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-900 tnum"><span>Am Prüfungstag: 64${NN}% Kernfakten (Ziel 90${NN}%)</span>`
      + `<span class="pill pill-soft">Schätzung</span><span aria-hidden="true" class="text-ink-400">·</span><span>2 Klausur-Wiederholungen nicht geschafft</span></div>`)
    && runs(near).includes(`Prognose 71${NN}%`) && runs(strip([old], "english")).includes("On exam day: 64% of core facts (target 90%)")
    && !strip([{ ...old, phase: "term" }]).includes("Prüfungstag"), runs(near).join(" | "));
  const exams = [old, ex("t", 40)];
  const withStrip = (o: Partial<ConceptDayPlanProps> = {}) => renderToStaticMarkup(h(ConceptDayPlan, { ...props([m6()]), day: dayView({ runden: [m6()], exams, results: [], building: [],
    pendingGrades: 0, ungradedCount: 0, dropped: [{ moduleCode: "M6", moduleName: "Diagnostik", what: "reviews_t2", count: 2, minutes: 3 }],
    mix: [{ moduleCode: "M6", moduleName: "Diagnostik", plannedMin: 5, doneMin: 0, lanes: { breadth: 5, depth: 0, format: 0 } }] }), ...o }));
  const p13 = withStrip({ onOpenExam: noop, onStartMock: noop, onAcceptMock: noop, onResumeMock: noop });
  check("the strip's rows carry the exam-day projection; „Heute nicht eingeplant“ is nowhere on the day, whatever the planner left out",
    p13.includes("Am Prüfungstag") && ![p13, withStrip(), withStrip({ language: "english" })].some((x) => /Heute nicht eingeplant|Not planned today|Posten|group\/dropped/.test(x)));
  check("„Heute nach Modul“ stands in a card of its own, a closed fold with its count („1 Modul“)",
    /<div class="card-surface overflow-hidden"><details class="group\/mix"><summary[^>]*><span[^>]*>Heute nach Modul<\/span><span[^>]*>1 Modul<\/span>/.test(p13));
  const idle = (o: Partial<Parameters<typeof dayView>[0]>) => renderToStaticMarkup(h(ConceptDayPlan, { ...props([]), day: dayView({ runden: [], exams: [], results: [], building: [], pendingGrades: 0, ungradedCount: 0,
    mix: [], lectureCount: 2, studyDay: true, ...o }) }));
  const left = [{ moduleCode: "M6", moduleName: "Diagnostik", what: "no_item" as const, count: 2, minutes: 3 }];
  check("no Runde although something is due (left out today): the day is never blank — „Für heute ist nichts geplant“, not „nichts fällig“",
    idle({ dropped: left }).includes("Für heute ist nichts geplant") && idle({ dropped: left }).includes("an den nächsten Tagen von selbst dran")
    && idle({ dropped: [] }).includes("Heute ist nichts fällig") && !idle({ dropped: [] }).includes("Für heute ist nichts geplant"));
}
{
  const kern = [{ lectureId: "L2", lectureNo: 2, lectureTitle: "Streuung", moduleCode: "M6", names: ["Varianz"] }];
  const taps = renderToStaticMarkup(h(ConceptDayTaps, { taps: { figures: [], merges: [], kern, conflicts: [] }, language: "german", onTap: noop, names: new Map([["M6", "Diagnostik"]]) }));
  const conflict = { id: "c1", moduleCode: "M6", moduleName: "Diagnostik", lectureId: "L2", lectureNo: 2, subject: "Varianz",
    sides: [1, 2].map((n) => ({ factId: `c${n}`, lectureId: "L2", lectureNo: 2, sourceId: "S1", page: n, anchor: `Seite ${n}` })) };
  const both = renderToStaticMarkup(h(ConceptDayTaps, { taps: { figures: [], merges: [], kern: [], conflicts: [conflict] }, language: "german", onTap: noop, names: new Map() }));
  check("a tap line names its module in quiet sentence case (12 px ink-400), never a caps eyebrow (open and conflict lines alike)",
    taps.includes('<span class="block truncate text-[12px] text-ink-400">Diagnostik · VL 2</span>') && !taps.includes("caps-label")
    && both.includes('<div class="truncate text-[12px] text-ink-400">Diagnostik · VL 2</div>') && !both.includes("caps-label"));

}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptui (day 4): all checks passed");
