// @suite conceptlibrary
// Konzept-Lernen team engine P13 review round (2026-10-12) — pure rules and views: library-sync's section, segment, budget-draft
// and optimistic-tap tables (TQ13-06, r2 TQ2-01), the Runde's picture tap once per fact (TQ13-04), the exam panel's successor rule against
// the server's (TQ13-05), a budget editor that never disables a control (COR-01); the visual check (2026-10-13) and its review: an answered
// figure keeps its segment and its place, where a tap's focus goes (VIS13-1; the detail's markup and focus effect: tests/test-concept-library-16.ts),
// the team's exam dates and their form stack on a phone (VIS13-2). No DOM, no request; statistics only.
import { readFileSync } from "node:fs";
import * as React from "react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptBudget, type ConceptBudgetProps } from "../src/components/concepts/ConceptBudget";
import { hasSuccessor as panelSuccessor } from "../src/components/concepts/ConceptExamPanel";
import { imageTapFor } from "../src/components/concepts/ConceptImageTap";
import { ModuleExams } from "../src/components/reviews/ModuleExams";
import type { ModuleProfile } from "../src/lib/concepts/concept-profile";
import { hasSuccessor as windowSuccessor } from "../src/lib/concepts/concept-window";
import type { LectureDetailView, LectureSegment, ModuleSection, TrackingRequest } from "../src/lib/concepts/library-views";
import {
  DEFAULT_SECTIONS, answeredFigure, budgetDraftOf, detailFocusHomes, sectionOpen, segmentOf, settledFor, shownDetails, trackedDetail, withAnswered, type PendingTap,
} from "../src/lib/concepts/library-sync";
import type { ConceptDayView } from "../src/lib/concepts/study-views";
import { dayView } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

console.log("§1 [TQ13-06] library-sync: sections, segments, the budget draft");
{
  const K = "3|Statistik II", S: Record<string, readonly ModuleSection[]> = { [K]: ["exam"] };
  check("sectionOpen: a module's own list, else DEFAULT_SECTIONS („Vorlesungen“)", js(DEFAULT_SECTIONS) === '["lectures"]' && sectionOpen(S, K, "exam")
    && !sectionOpen(S, K, "lectures") && sectionOpen(S, "1|Mathematik I", "lectures") && !sectionOpen(S, "1|Mathematik I", "exam") && !sectionOpen({ [K]: [] }, K, "lectures"));
  check("segmentOf: the chosen one, else „Überblick“", segmentOf({ L3: "figures" }, "L3") === "figures" && segmentOf({ L3: "figures" }, "L1") === "overview");
  const day = { weekdays: [120, 120, 120, 120, 120, 0, 60], kernCap: 3 }, draft = budgetDraftOf(day);
  draft.weekdays[0] = 90;
  check("budgetDraftOf: the day's week and Kern cap, its own copy (an edit never reaches the day)", js(budgetDraftOf(day)) === js(day) && day.weekdays[0] === 120
    && draft.weekdays !== day.weekdays);
}

console.log("§2 [TQ13-06] library-sync: taps shown before the server answers, settled by a later read");
{
  const unit = (id: string, conceptId: string) => ({ id, conceptId, verified: "verified", muted: false });
  const D = { id: "L3", concepts: [{ id: "C1", isKern: false, muted: false }], facts: [unit("F1", "C1"), unit("F2", "C1")], sets: [], figures: [], conflicts: [] } as unknown as LectureDetailView;
  const req = (id: string, action: TrackingRequest["action"], target: TrackingRequest["target"] = "fact"): TrackingRequest => ({ target, id, action });
  const tap = (key: number, r: TrackingRequest, lectures: string[], after: number | null): PendingTap => ({ key, req: r, lectures, after });
  const P1 = tap(1, req("F1", "mute"), ["L3"], 5), P2 = tap(2, req("C1", "plan", "concept"), ["L3", "L4"], 7), P3 = tap(3, req("F2", "mute"), ["L3"], null);
  const list = [P1, P2, P3], keys = (ps: readonly PendingTap[]) => ps.map((p) => `${p.key}:${p.lectures.join("+")}`).join(" ");
  check("settledFor: a read sent no later than the server took a tap leaves it (seq = after too); nothing to settle: the same list",
    settledFor(list, "L3", 5) === list && settledFor(list, "L3", 4) === list && settledFor(list, "L9", 99) === list);
  check("…a read numbered as a tap's `after` leaves that tap (another before it settles)", keys(settledFor(list, "L3", 7)) === "2:L3+L4 3:L3", keys(settledFor(list, "L3", 7)));
  check("…a read sent after it settles it on that lecture; one waiting elsewhere stays for that one; one on its way stays",
    keys(settledFor(list, "L3", 6)) === "2:L3+L4 3:L3" && keys(settledFor(list, "L3", 8)) === "2:L4 3:L3", [keys(settledFor(list, "L3", 6)), keys(settledFor(list, "L3", 8))]);
  const flags = (d: LectureDetailView | undefined) => `${d?.concepts.map((c) => +c.isKern).join("")}|${d?.facts.map((f) => +f.muted).join("")}`;
  const server = { L3: D };
  check("shownDetails: every pending tap of a lecture applied in order; none: the server's own record", flags(shownDetails(server, list).L3) === "1|11"
    && shownDetails(server, []) === server && shownDetails(server, list).L3 !== D);
  check("…a refused tap leaves the list: its rollback never undoes another", flags(shownDetails(server, [P1, P3]).L3) === "0|11" && flags(shownDetails(server, [P2]).L3) === "1|00"
    && trackedDetail(D, req("F9", "mute")) === D);
  // [r2 TQ2-01] a tap shown on two lectures, already settled on one (`settledFor`): that one shows the server's record again
  const D4 = { ...D, id: "L4" } as LectureDetailView, two = { L3: D, L4: D4 }, onL3 = [tap(2, req("C1", "plan", "concept"), ["L3"], 7)];
  check("…a tap settled on one of two shown lectures stays only where it still waits: the other is the server's record itself",
    flags(shownDetails(two, onL3).L3) === "1|00" && shownDetails(two, onL3).L4 === D4 && trackedDetail(D4, onL3[0].req) !== D4);
}

console.log("§3 [TQ13-04] the Runde's picture tap: once per fact");
{
  const A = { factId: "F3", page: 4 }, B = { factId: "F7", page: 6 };
  const rows: [Parameters<typeof imageTapFor>, typeof A | null][] = [[[A, true, []], A], [[A, true, ["F3"]], null], [[B, true, ["F3"]], B], [[A, false, []], null],
    [[undefined, true, []], null], [[null, true, ["F7"]], null]];
  check("its item's check while he answers or reads the verdict; gone for good once tapped; another fact's still shown",
    rows.every(([args, want]) => imageTapFor(...args) === want), rows.map(([args]) => imageTapFor(...args)));
  const runde = readFileSync(new URL("../src/components/concepts/ConceptRunde.tsx", import.meta.url), "utf8").replace(/\s+/g, " ");
  check("ConceptRunde: the rule over its tapped facts, a tap appends its fact before the call",
    runde.includes('const imageCheck = confirmImage ? imageTapFor(item?.imageCheck, onItem || phase === "verdict", tappedFacts) : null;')
    && runde.includes("setTappedFacts((prev) => [...prev, imageCheck.factId]); confirmImage(imageCheck.factId, ok);"));
}

console.log("§4 [TQ13-05] the exam panel's successor rule = concept-window.ts › hasSuccessor");
{
  const p = (moduleCode: string, semester: number, teil: 0 | 1 | 2, successorCode: string | null = null) =>
    ({ id: `${moduleCode}-${semester}-${teil}`, semester, subjectMain: "Statistik", moduleCode, teil, successorCode }) as unknown as ModuleProfile;
  const all = [p("M5", 3, 1), p("m5", 3, 2), p("M5", 4, 0), p("M7", 2, 0, "M8"), p("M9", 2, 1), p("M9", 1, 2), p("M4", 1, 0), p("M4", 1, 1)];
  const sets = [all, all.slice(0, 1), [all[0], all[1]], [all[5], all[4]], [all[6], all[7]]];
  const got = sets.flatMap((s) => s.map((x) => [panelSuccessor(x, s), windowSuccessor(x, s)]));
  check("every profile of five sets: the panel's answer is the server's (same-semester Teil II, later semester, named successor, case)",
    got.every(([a, b]) => a === b) && got.some(([a]) => a) && got.some(([a]) => !a) && panelSuccessor(all[0], [all[0], all[1]]) && !panelSuccessor(all[4], [all[5], all[4]]), got);
}

console.log("§5 [COR-01] the budget editor never disables a control");
{
  const day = (o: Partial<ConceptDayView> = {}) => dayView({ periods: [], plannedMin: 60, doneMin: 10, ...o });
  const props = (o: Partial<ConceptBudgetProps> = {}): ConceptBudgetProps => ({ day: day(), language: "german", open: true, draftWeekdays: [0, 0, 0, 0, 0, 0, 240], draftKernCap: 1,
    saving: false, onToggle: () => {}, onWeekday: () => {}, onKernCap: () => {}, onSave: () => {}, onOffToday: () => {}, ...o });
  // saving on a day off: „Heute doch lernen“ waits too (a study day has no day-off button since 2026-11-03)
  const off = day({ studyDay: false, budgetMin: 0, offReason: "off" });
  const at = [renderToStaticMarkup(h(ConceptBudget, props())), renderToStaticMarkup(h(ConceptBudget, props({ day: off, saving: true, draftKernCap: 6 })))];
  check("at every bound and while saving: aria-disabled buttons, never `disabled` (a focused one would drop the focus to the body)",
    at.every((html) => !/\sdisabled=""/.test(html)) && at[0].split('aria-disabled="true"').length - 1 === 8 && at[1].split('aria-disabled="true"').length - 1 === 10,
    at.map((x) => x.split('aria-disabled="true"').length - 1));
}

console.log("§6 [VIS13-1] a figure he answered stays answered; where the focus goes after a tap");
{
  type Fig = LectureDetailView["figures"][number];
  const fig = (factId: string, page: number, o: Partial<Fig> = {}): Fig => ({ factId, page, text: `Median auf Folie ${page}`, confirmed: null, ...o });
  const L1 = { id: "L1", concepts: [], facts: [], sets: [], figures: [fig("F2", 4)], conflicts: [] } as unknown as LectureDetailView;
  const L3 = { ...L1, id: "L3", figures: [fig("F9", 2, { anchorKind: "image" }), fig("F8", 7, { anchorKind: "image" })] };
  const shown = { L1, L3 }, req = (id: string, action: TrackingRequest["action"], target: TrackingRequest["target"] = "fact"): TrackingRequest => ({ target, id, action });
  const a1 = answeredFigure(shown, req("F2", "figure_ok")), a3 = answeredFigure(shown, req("F8", "image_wrong"));
  check("answeredFigure: the line the tap answers, from the detail listing it, with his answer", js(a1) === js({ lectureId: "L1", figure: { ...fig("F2", 4), confirmed: true } })
    && a3?.lectureId === "L3" && a3.figure.confirmed === false && a3.figure.anchorKind === "image" && answeredFigure(shown, req("F9", "image_ok"))?.figure.confirmed === true
    && answeredFigure(shown, req("F2", "figure_wrong"))?.figure.confirmed === false, [a1, a3]);
  check("…counter-cases: any other tap or target, a fact no detail lists, a figure already answered — none",
    [req("F2", "mute"), req("F2", "conflict_keep"), req("F2", "figure_ok", "concept"), req("F5", "figure_ok")].every((r) => answeredFigure(shown, r) === null)
    && answeredFigure({ L1: { ...L1, figures: [fig("F2", 4, { confirmed: true })] } }, req("F2", "figure_ok")) === null);
  // the server's read after both taps: L1's only figure gone, L3 keeps the unanswered one
  const read = { L1: { ...L1, figures: [] }, L3: { ...L3, figures: [L3.figures[0]] } }, kept = withAnswered(read, [a1!, a3!]);
  check("withAnswered: the last open figure answered keeps its segment („Bestätigt“); a picture keeps its place (page, then id)",
    js(kept.L1.figures) === js([a1!.figure]) && kept.L3.figures.map((f) => `${f.factId}:${f.confirmed}`).join(" ") === "F9:null F8:false", kept.L3.figures);
  // [visual-check review VISMUT-04] the server's order (concept-lecture-detail.ts › fetchLectureDetail: page, then fact id) — an answer
  // never drops below the open ones: the first of two answered, and two on one page
  const order = (figures: Fig[], answer: string) => {
    const d = { ...L1, figures } as LectureDetailView, a = answeredFigure({ L1: d }, req(answer, "figure_ok"))!;
    return withAnswered({ L1: { ...d, figures: figures.filter((f) => f.factId !== answer) } }, [a]).L1.figures.map((f) => `${f.factId}:${f.confirmed}`).join(" ");
  };
  const orders = [order([fig("F2", 2), fig("F9", 7)], "F2"), order([fig("F4", 5), fig("F5", 5)], "F4"), order([fig("F4", 5), fig("F5", 5), fig("F1", 6)], "F5")];
  check("…the first of two answered stays first; on one page the smaller fact id first", js(orders) === js(["F2:true F9:null", "F4:true F5:null", "F4:null F5:true F1:null"]), orders);
  check("…a read still listing it open (sent before the server took the tap): his answer in its place, never both",
    js(withAnswered(shown, [a1!]).L1.figures) === js([a1!.figure]), withAnswered(shown, [a1!]).L1.figures);
  check("…counter-cases: no answer, or one of a lecture not shown — the same record; a lecture without one — its detail itself",
    withAnswered(read, []) === read && withAnswered(read, [{ ...a1!, lectureId: "L7" }]) === read && withAnswered({ ...read, L5: L1 }, [a1!]).L5 === L1);
  const onItsWay: PendingTap[] = [{ key: 1, req: req("F2", "figure_ok"), lectures: ["L1"], after: null }];
  check("…over the tap on its way (it takes the figure out): shown answered, never gone", shownDetails(shown, onItsWay).L1.figures.length === 0
    && js(withAnswered(shownDetails(shown, onItsWay), [a1!]).L1.figures) === js([a1!.figure]));
  const rows: [string | null, LectureSegment, string][] = [["fig:F2", "figures", "done:F2 fig:F2 tab:figures heading"],
    ["fig:F2:no", "figures", "done:F2:no fig:F2:no tab:figures heading"], ["done:F2", "figures", "done:F2 fig:F2 tab:figures heading"],
    ["done:F2:no", "figures", "done:F2:no fig:F2:no tab:figures heading"], ["kern:C2", "concepts", "cap:C2 kern:C2 tab:concepts heading"],
    ["cap:C2", "concepts", "cap:C2 kern:C2 tab:concepts heading"], ["veil:C1", "facts", "head:C1 tab:facts heading"], ["mute:F3", "facts", "mute:F3 tab:facts heading"],
    ["keep:F5", "overview", "keep:F5 tab:overview heading"], ["", "concepts", "tab:concepts heading"], ["tab:figures", "overview", "tab:figures tab:overview heading"],
    ["tab:overview", "overview", "tab:overview heading"], [null, "figures", ""]];
  check("detailFocusHomes: an answer's outcome line, and once it is taken back the very answer pressed („Stimmt nicht“ `:no`, VISREV-01); a refusal's cap line "
    + "before the toggle; the revealed heading; the control itself; the open tab; the title; a focus not the detail's: nowhere",
  rows.every(([lost, seg, want]) => detailFocusHomes(lost, seg).join(" ") === want), rows.map(([l, sg]) => detailFocusHomes(l, sg).join(" ")));
}

console.log("§7 [VIS13-2] ModuleExams' `stack` (the team panel's and profile form's, tests/test-concept-library-6.ts §9)");
{
  const ok = async () => true;
  const exams = (stack?: boolean) => renderToStaticMarkup(h(ModuleExams, { exams: [{ id: "E1", semester: 3, subjectMain: "Methodenlehre I", label: "Methodenlehre I · Teilklausur I",
    date: "2099-11-12" }], language: "german", onAdd: ok, onUpdate: ok, onDelete: ok, ...(stack === undefined ? {} : { stack }) }));
  check("stacked: below sm the title on its own line, date and countdown never broken, a rounded box; the pill from sm", exams(true).includes('class="group/exam inline-flex max-sm:flex-wrap '
    + 'items-center gap-x-1.5 max-sm:gap-y-0.5 max-sm:min-h-7 sm:h-7 max-sm:py-1 pl-2.5 pr-1 max-sm:rounded-[14px] sm:rounded-full border text-[12px] transition-opacity ')
    && exams(true).includes('<span class="font-semibold max-sm:basis-full">Methodenlehre I · Teilklausur I</span><span class="tnum whitespace-nowrap">12. Nov.</span><span class="tnum whitespace-nowrap text-'),
  exams(true));
  check("…counter-case, without it (v1's library, the ladder): the one-line pill as before, byte for byte", exams(false) === exams() && !/max-sm:|whitespace-nowrap/.test(exams())
    && exams().includes('class="group/exam inline-flex items-center gap-1.5 h-7 pl-2.5 pr-1 rounded-full border text-[12px] transition-opacity ')
    && exams().includes('<span class="font-semibold">Methodenlehre I · Teilklausur I</span><span class="tnum">12. Nov.</span><span class="tnum text-'), exams());
  // [visual-check review VISREV-03] the add form open (its first state, `editing`, = "new"; ModuleExams called by hand, then rendered)
  const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const form = (stack?: boolean) => {
    const prev = internals.H;
    let n = 0, el: React.ReactNode = null;
    internals.H = { useState: (v: unknown) => [n++ === 0 ? "new" : v, () => {}], useEffect: () => {} };
    try { el = ModuleExams({ exams: [], language: "german", onAdd: ok, onUpdate: ok, onDelete: ok, ...(stack === undefined ? {} : { stack }) }); } finally { internals.H = prev; }
    return renderToStaticMarkup(h(React.Fragment, null, el));
  };
  const FIELD = "rounded-full border border-(--line-soft) bg-paper-1 px-2.5 text-base sm:text-[12px] text-ink-900 focus:outline-none focus:border-(--focus-ring) "
    + "focus:shadow-[0_0_0_3px_var(--focus-halo)]";
  check("stacked, the form wraps below sm: its label field a line of its own, the date and both buttons below it", form(true).includes('<form class="inline-flex max-sm:flex-wrap items-center gap-1.5">')
    && form(true).includes(`class="h-7 w-32 max-sm:basis-full ${FIELD}"`), form(true));
  check("…counter-case, without it: the one-line form as before", form(false) === form() && form().includes('<form class="inline-flex items-center gap-1.5">')
    && form().includes(`class="h-7 w-32 ${FIELD}"`) && !form().includes("max-sm:"), form());
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptlibrary (the review round's rules and views): all checks passed");
