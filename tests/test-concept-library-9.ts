// @suite conceptlibrary
// Konzept-Lernen team engine — P13's wiring (book §6.3, §6.5–§6.8), statistics fixtures: §1 the ladder library = 47e765c (sha256; oracle:
// 47e765c's src rendered with §0 verbatim, as tests/test-concept-ui-hooks-2.ts §9) · §2 the team library · §3 the mock on the desk · §4 the day.
import { createHash } from "node:crypto";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDesk, type ConceptDeskProps } from "../src/components/concepts/ConceptDesk";
import { ConceptExamPanel, type ConceptExamPanelProps } from "../src/components/concepts/ConceptExamPanel";
import { ConceptLibrary, type ConceptLibraryProps } from "../src/components/concepts/ConceptLibrary";
import { ConceptModuleCard, type ConceptModuleCardProps } from "../src/components/concepts/ConceptModuleCard";
import { useConceptDesk, type ConceptDeskBundle, type ConceptLibraryBundle } from "../src/hooks/useConceptDesk";
import type { ConceptCard } from "../src/lib/concepts/concept-card";
import { studyDayIso, type ConceptLectureView, type ConceptView } from "../src/lib/concepts/concept-contract";
import type { ModuleProfile } from "../src/lib/concepts/concept-profile";
import type { ConceptLectureSummary, ConceptModuleSummary, ProfilesData } from "../src/lib/concepts/library-views";
import { INITIAL_RUNDE_STATE, rundeReducer, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { ConceptDayView, ExamReadinessRow, MockView, RundeItemView, RundeView } from "../src/lib/concepts/study-views";
import { DAY, ITEM, RUNDE, dayView, installFetch, params, plain, renderDesk, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail && ` — ${detail}`}`); }
}
const js = (v: unknown) => JSON.stringify(v);
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => { calls.push(`${name}(${a.map(js).join(",")})`); };
const took = (act: () => unknown) => { calls.length = 0; act(); return [...calls]; };

// §0 LADDER FIXTURES (the oracle reads this block verbatim)
const noop = () => {};
const card: ConceptCard = { v: 1, definition: "Die Varianz ist der Mittelwert der quadrierten Abweichungen vom Mittelwert.", keyPoints: ["Nie negativ"],
  evidence: ["Folie 12: Formel der Stichprobenvarianz"], workedExample: "", examRelevance: "", plans: ["Definition abrufen", "-", "Von der Standardabweichung abgrenzen", "", ""], avoid: "" };
const concept = (o: Partial<ConceptView>): ConceptView => ({ id: "c1", handle: "varianz", name: "Varianz", rank: "A", kind: "Definition", tracked: true, trackedReason: "rank",
  level: 3, phase: "review", maintenance: 0, nextReviewDate: "2031-03-01T23:00:00.000Z", lastMastery: 80, lapseCount: 0, card, openQuestions: 0, history: [], ...o });
const lecture = (o: Partial<ConceptLectureView>): ConceptLectureView => ({ id: "l1", uploadId: "u1", semester: 3, subjectMain: "Statistik II", title: "Streuungsmaße", summary: "",
  status: "ready", createdAt: "2026-10-01T08:00:00.000Z", hasSource: true,
  concepts: [concept({}), concept({ id: "c2", name: "Spannweite", rank: "B", tracked: false, trackedReason: null, nextReviewDate: null, openQuestions: 2 })], ...o });
const LECTURES = [
  lecture({}),
  lecture({ id: "l2", title: "Lagemaße", createdAt: "2026-09-24T08:00:00.000Z", concepts: [concept({ id: "c3", name: "Median", level: 1 })] }),
  lecture({ id: "l3", uploadId: "u3", semester: 1, subjectMain: "Mathematik I", title: "Folgen", createdAt: "2026-04-10T08:00:00.000Z", status: "building", hasSource: false, concepts: [] }),
];
const ladder = (o: Record<string, unknown> = {}) => ({ data: { lectures: LECTURES }, loading: false,
  expandedLectures: new Set<string>(), toggleLecture: noop, expandedConcepts: new Set<string>(), toggleConcept: noop, confirmingDeleteId: null, deleteLecture: async () => {},
  team: null, builds: null, ...o }) as unknown as ConceptLibraryBundle;
const libProps = (o: Partial<ConceptLibraryProps>, b: Record<string, unknown> = {}): ConceptLibraryProps => ({
  conceptLibrary: ladder(b), language: "german", ...o });
const LADDER: [string, ConceptLibraryProps][] = [
  ["three lectures", libProps({})],
  ["open rows, English", libProps({ language: "english" }, { expandedLectures: new Set(["l1", "l3"]), expandedConcepts: new Set(["c1"]) })],
  ["„deutsch“, an armed delete", libProps({ language: "deutsch" }, { confirmingDeleteId: "l2", expandedLectures: new Set(["l2"]) })],
  ["loading, nothing read yet", libProps({}, { data: null, loading: true })],
  ["empty", libProps({}, { data: { lectures: [] } })],
  ["not read yet", libProps({}, { data: null })],
];
// END LADDER FIXTURES
// [2026-11-29] v1 left, and with it the „Klassische Bibliothek“ button: cases 2 and 6 rendered it, so their hashes are
// 47e765c's render without that button (checked: today's render = 47e765c's file rendered with hasClassicLibrary false).
// [2026-12-30] The header's line under „Deine Bibliothek“ went behind its „?“ (HelpTip): `headerLine` puts heading and line back as
// 47e765c had them before hashing, so every other byte still equals its render.
// Case 5's hash is this copy's empty library: 47e765c's rendered the book shelf's panel there, which this copy does not have.
const ORACLE = "c5121a5a9ca5764d,e001abca8f28218e,cef31f454b0388d3,5afdd1e8c3b92869,c342c7c08d8bff6d,5cf789204d57e52a".split(",");

const headerLine = (html: string) => {
  const parts = html.split(/<div class="flex items-center gap-2\.5"><h1 class="([^"]*)" style="([^"]*)">([^<]*)<\/h1><span class="inline-flex shrink-0 print:hidden "><button .*?<\/button><span id="[^"]*" role="note" popover="manual" class="help-pop">([^<]*)<\/span><\/span><\/div>/);
  if (parts.length !== 6) return "";
  const [before, cls, style, title, line, after] = parts;
  return `${before}<h1 class="${cls} mb-3" style="${style}">${title}</h1><p class="text-ink-600 text-sm sm:text-[15px]">${line}</p>${after}`;
};

/** What a component function returns, called in a probe's render (its hooks are the probe's). */
function treeOf<P>(fn: (p: P) => ReactNode, p: P): ReactNode {
  const box: { tree?: ReactNode } = {};
  function Probe() { box.tree = fn(p); return null; }
  renderToStaticMarkup(h(Probe));
  return box.tree;
}
type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
/** Elements matching `pick` through every element's `children`; an `open` (hook-free) component is called. */
function els(node: ReactNode, pick: (e: El) => boolean, open: (e: El) => boolean = () => false, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const c of node) els(c as ReactNode, pick, open, out); return out; }
  if (!isValidElement(node)) return out;
  const e = node as El;
  if (pick(e)) out.push(e);
  if (typeof e.type === "function" && open(e)) return els((e.type as (p: unknown) => ReactNode)(e.props), pick, open, out);
  return els(e.props.children, pick, open, out);
}
const named = (name: string) => (e: El) => typeof e.type === "function" && e.type.name === name;
const one = (tree: ReactNode, name: string) => els(tree, named(name))[0]?.props ?? null;

// ── team: MA1 Mathematik I and Statistik II (a derived code) in semester 1, M5 Statistik II in semester 3
type Mod = { semester: number; subjectMain: string };
const S3: Mod = { semester: 3, subjectMain: "Statistik II" }, W1: Mod = { semester: 1, subjectMain: "Statistik II" }, M1: Mod = { semester: 1, subjectMain: "Mathematik I" };
const row = (examId: string, m: Mod, code: string) => ({ moduleCode: code, moduleName: m.subjectMain, ...m, teil: 0, examId, label: "Klausur", date: "2026-12-10",
  daysUntil: 30, phase: "term", readiness: 72, reviewsSoFar: 24, projection: null, profile: "confirmed", windowUnplaced: 0, dormant: false,
  coverage: { t1Secure: 11, t1Total: 18, kernAtTarget: 2, kernTotal: 3, figurePagesOpen: 1 },
  mock: { state: "none", day: null, availableToday: false, predicted: null, actual: null, rundeId: null, mockId: null } }) as ExamReadinessRow;
const mod = (code: string, m: Mod, o: Partial<ConceptModuleSummary> = {}): ConceptModuleSummary => ({ moduleCode: code, moduleName: m.subjectMain, ...m, lectureCount: 1,
  exams: [], profile: "missing", openProposals: 0, dormant: false, predecessor: null, backfillable: 0, backfill: null, ...o });
const lec = (id: string, code: string, m: Mod, no: number, title: string, createdAt: string): ConceptLectureSummary => ({ id, uploadId: `u-${id}`, ...m,
  moduleCode: code, lectureNo: no, title, status: "ready", createdAt, hasSource: true, generation: "team", counts: { kern: 2, concepts: 5, facts: 14, sets: 1, figuresOpen: 0 },
  build: null, rebuildError: null });
const TEAM = { engine: "team" as const,
  modules: [mod("MA1", M1), mod("S:1|Statistik II", W1), mod("M5", S3, { lectureCount: 2, exams: [row("e1", S3, "M5")], profile: "confirmed", backfillable: 1 })],
  lectures: [lec("L2", "M5", S3, 2, "Streuungsmaße", "2026-10-20"), lec("L7", "S:1|Statistik II", W1, 1, "Zufallsvariablen", "2026-04-15"),
    lec("L1", "M5", S3, 1, "Lagemaße", "2026-10-13"), lec("L9", "MA1", M1, 1, "Folgen", "2026-04-10")] };
const prof = (id: string, m: Mod, code: string, examId: string): ModuleProfile => ({ id, ...m, moduleCode: code, teil: 0, examId, formatMix: { sc: 40, open_short: 60 },
  durationMin: 90, aids: [], literature: { slides: true, chapters: [] }, teilScope: "own", software: null, successorCode: null, hasAltklausur: false, source: "trainex",
  note: "", confirmedAt: "2026-10-20T09:00:00.000Z" });
const mv = (id: string, m: Mod, code: string, examId: string): MockView => ({ id, moduleCode: code, ...m, teil: 0, examId, day: "2026-12-02", status: "planned",
  durationMin: 90, predictedScore: null, score: null, pinned: false });
const PROFILES: ProfilesData = {
  profiles: [prof("pr-m5", S3, "M5", "e1"), prof("pr-ma1", M1, "MA1", "e9")],
  exams: [{ id: "e1", ...S3, label: "Klausur", date: "2026-12-10" }, { id: "e9", ...M1, label: "Klausur", date: "2026-04-01" }],
  readiness: [row("e1", S3, "M5"), row("e9", M1, "MA1")], mocks: [mv("mk5", S3, "M5", "e1"), mv("mk1", M1, "MA1", "e9")],
  calibration: { d7: { window: "7d", modules: [], forecasts: [] }, d28: { window: "28d", modules: [], forecasts: [] } },
};
const P_KEYS = ["load", "refresh", "openForm", "closeForm", "setDraft", "save", "confirmProfile", "paperMock", "saveExam", "deleteExam"] as const;
const profiles = { data: PROFILES, loading: false, saving: false, formOpen: null, drafts: {}, formError: null,
  ...(Object.fromEntries(P_KEYS.map((k) => [k, rec(k)])) as Record<(typeof P_KEYS)[number], ReturnType<typeof rec>>) };
// [owner, 2026-11-18] every card unfolded here (the fold itself: tests/test-concept-library-17.ts)
const team = (o: Record<string, unknown> = {}) => ladder({ data: null, team: TEAM, openModules: { has: () => true }, toggleModule: rec("toggleModule"), order: { ordering: null, toggleOrdering: rec("toggleOrdering"), moved: {}, move: rec("move") }, builds: [], details: {}, loadingDetails: new Set<string>(), openLectures: new Set<string>(),
  toggleTeamLecture: rec("toggleTeamLecture"), segments: {}, setSegment: rec("setSegment"), sections: {}, setSection: rec("setSection"), focus: null,
  revealed: new Set<string>(), reveal: rec("reveal"), track: rec("track"), capBlocked: {}, rebuild: rec("rebuild"), deleteLecture: rec("deleteLecture"), profiles,
  queue: { stop: rec("stop"), stopArmedId: null, resume: rec("resume"), retry: rec("retry") },
  mock: { start: rec("mockStart"), accept: rec("mockAccept"), move: rec("mockMove"), resume: rec("mockResume") }, ...o });
const lp = (b: ConceptLibraryBundle, language = "german") => libProps({ conceptLibrary: b, language });
const lib = (b: ConceptLibraryBundle, language?: string) => renderToStaticMarkup(h(ConceptLibrary, lp(b, language)));
/** The module cards ConceptLibrary hands out (its TeamLibrary called). */
const cardsOf = (b: ConceptLibraryBundle) => els(treeOf(ConceptLibrary, lp(b)), (e) => e.type === ConceptModuleCard, named("TeamLibrary"))
  .map((e) => e.props as unknown as ConceptModuleCardProps);

// ── desk: a mock sitting of a quick and a written item (the answer sheet's tools as QuizTaskCard reads them)
const TOOLS = { interactive: { active: false, currentIndex: -1, paused: false, phase: "idle" }, symbolCategories: [], symbolCategory: null, chooseSymbolCategory: noop,
  symbolBarDefaultOpen: false, symbolBarOpenByTask: {}, setSymbolOpenForTask: noop, chemRecents: [], chemEnabled: false, blockAnswerPaste: noop,
  revertGuardRef: { current: null }, lastChemFixRef: { current: null }, rememberFormula: noop } as unknown as Partial<Parameters<typeof params>[0]>;
const SHEET: RundeItemView = { ...ITEM, id: "I7", family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "three", headerLecture: "", headerConcept: "Varianz",
  depth: 1, text: "Erkläre, warum die Varianz nie negativ ist." };
const MOCK_RUNDE: RundeView = { ...RUNDE, id: "R8", key: "mock|mk5", mode: "mock", endsAt: `${DAY}T10:30:00.000Z`, predicted: 70, items: [ITEM, SHEET], queue: ["I5", "I7"] };
const RESULT: RundeView = { ...MOCK_RUNDE, mockResult: { provisional: false, openPending: 0, score: 64, predicted: 70, byFormat: [{ format: "open_short", pct: 64 }],
  weak: [{ conceptId: "C9", name: "Standardfehler" }] } };
const run = (...events: RundeEvent[]): RundeState => events.reduce(rundeReducer, INITIAL_RUNDE_STATE);
const loaded = (r: RundeView, ...more: RundeEvent[]) => run({ type: "load" }, { type: "loaded", runde: r }, ...more);
type Edit = (b: ConceptDeskBundle) => ConceptDeskBundle;
const withState = (state: RundeState, mock: Partial<ConceptDeskBundle["mock"]> = {}): Edit => (b) => ({ ...b, runde: { ...b.runde, state }, mock: { ...b.mock, ...mock } });
const desk = (edit?: Edit, day: ConceptDayView = dayView()) => renderDesk(params({ initialConceptDeck: teamDeck(day), ...TOOLS }), edit);
/** ConceptDesk's element tree and its bundle (useConceptDesk and ConceptDesk in one probe). */
function deskTree(edit: Edit = (b) => b, day: ConceptDayView = dayView()): { tree: ReactNode; b: ConceptDeskBundle } {
  const p = params({ initialConceptDeck: teamDeck(day), ...TOOLS });
  const box: { b?: ConceptDeskBundle } = {};
  const tree = treeOf(() => {
    const out = useConceptDesk(p).conceptDesk;
    if (!out) throw new Error("no desk bundle");
    box.b = edit(out);
    const props: ConceptDeskProps = { conceptDesk: box.b, language: "german", setActiveTab: noop, passRate30: null };
    return ConceptDesk(props);
  }, null);
  return { tree, b: box.b as ConceptDeskBundle };
}
const railOf = (html: string) => html.split("hidden xl:block w-[288px] shrink-0")[1] ?? "";
/** The team desk's own rail (ConceptDeskRail.tsx › TeamDeskRail), open: its first tag. */
const TEAM_RAIL = '<div class="w-full xl:w-[288px] shrink-0 flex flex-col gap-4 empty:hidden">';

async function main() {
  installFetch();

  console.log("§1 the ladder library = 47e765c");
  LADDER.forEach(([name, props], i) => {
    const got = createHash("sha256").update(headerLine(renderToStaticMarkup(h(ConceptLibrary, props)))).digest("hex").slice(0, 16);
    check(`ladder library, ${name}: byte-equal to 47e765c's render`, got === ORACLE[i], got);
  });
  check("…the desk's builds never turn a ladder read into the team's (data wins)", lib(ladder({ builds: [] })) === lib(ladder()));

  console.log("§2 the team library");
  {
    const t = plain(lib(team()));
    // [owner, 2026-10-20] graph off: no „Zusammenhänge“
    check("the team's subline (German for „deutsch“)", t.includes("Deine Bibliothek Vorlesungen, Karten und Fakten — mit Folienbeleg und deinem Stand.")
      && plain(lib(team(), "deutsch")).includes("deinem Stand.") && plain(lib(team(), "english")).includes("Your library Lectures, cards and facts — with slide sources"));
    const lone = (n?: number, b = team({ team: { ...TEAM, modules: TEAM.modules.slice(2) } })) => renderToStaticMarkup(h(ConceptLibrary, { ...lp(b), currentSemester: n }));
    // [owner, 2026-11-24] each rule ends in its semester's pause button; where a lone rule hides, the button stands alone
    check("semesters ascending, the summary's module order; a derived code never shows; md+ hides a lone rule the sidebar names",
      /Semester 1 Semester pausieren MA1 Mathematik I .* Statistik II .*Semester 3 Semester pausieren M5 Statistik II/.test(t) && !t.includes("S:1")
      && lone(3).includes('"md:hidden md:side-collapsed:block zen:block"><div')
      && [lone(), lone(4), lone(1, team())].every((x) => !x.includes("zen:") && x.includes(">Semester<")), t);
    check("…the semester's pause: „Semester pausieren“ at the end of each rule, „Semester fortsetzen“ once every module of it is paused; a hidden lone rule leaves the button on md+",
      (t.match(/Semester pausieren/g) ?? []).length === 2 && lone(3).includes('"hidden justify-end pb-1 md:flex md:side-collapsed:hidden zen:hidden"><button type="button" data-tap="semester-pause"')
      && plain(lib(team({ team: { ...TEAM, modules: TEAM.modules.map((m) => ({ ...m, paused: true as const })) } }))).includes("Semester fortsetzen")
      && !plain(lib(team({ team: { ...TEAM, modules: TEAM.modules.map((m, i) => (i === 0 ? m : { ...m, paused: true as const })) } }))).includes("Semester 1 Semester fortsetzen")
      && plain(lib(team(), "english")).includes("Pause semester"), lone(3).slice(0, 600));
    // [owner, 2026-11-28] „Semester aufholen“ before the pause, only while a module of the semester has parked facts
    const withMods = (o: (i: number) => object) => team({ team: { ...TEAM, modules: TEAM.modules.map((m, i) => ({ ...m, ...o(i) })) } });
    const some = plain(lib(withMods((i) => (i === 0 ? { parked: 12 } : i === 1 ? { parked: 3, catchUp: true as const } : {}))));
    const allOn = withMods(() => ({ catchUp: true as const }));
    check("…„Semester aufholen (n)“ before it while a module of the semester has parked facts (their sum), „Aufholen beenden“ once every module is on and none is parked; no parked fact, no button — the markup of before",
      !t.includes("aufholen") && some.includes("Semester 1 Semester aufholen (15) Semester pausieren") && some.includes("Semester 3 Semester pausieren")
      && plain(lib(allOn)).includes("Semester 1 Aufholen beenden Semester pausieren") && plain(lib(withMods((i) => (i === 0 ? { catchUp: true as const } : {})))).includes("Semester 1 Semester pausieren")
      && lone(3, team({ team: { ...TEAM, modules: TEAM.modules.slice(2).map((m) => ({ ...m, parked: 4 })) } }))
        .includes('zen:hidden"><button type="button" data-tap="semester-catch-up" class="btn-ghost tap-target shrink-0 cursor-pointer tnum mr-3 ">Semester aufholen (4)</button><button type="button" data-tap="semester-pause"')
      && plain(lib(withMods((i) => (i === 0 ? { parked: 2 } : {})), "english")).includes("Catch up semester (2)") && plain(lib(allOn, "english")).includes("End catch-up"), some.slice(0, 400));
    const waiting = plain(lib(team({ team: null, loading: true }))), none = { engine: "team", modules: [], lectures: [] };
    check("no team summary yet: „Lädt…“ under its header; empty: „Noch nichts hier“",
      waiting.includes("Lädt…") && waiting.includes("deinem Stand.") && !waiting.includes("Rang, Stufe") && plain(lib(team({ team: none }))).includes("Noch nichts hier Lade eine Vorlesung hoch")
      && !plain(lib(team({ team: none, loading: true }))).includes("Noch nichts hier"), waiting);

    const cards = cardsOf(team());
    check("a card per module, the summary's lectures of each in order",
      js(cards.map((c) => [c.module.moduleCode, c.lectures.map((l) => l.id)])) === js([["MA1", ["L9"]], ["S:1|Statistik II", ["L7"]], ["M5", ["L2", "L1"]]]));
    check("sections: „Vorlesungen“ by default, else the hook's; no „Zusammenhänge“ while the graph is off", cards.every((c) => js(c.sections) === '{"exam":false,"lectures":true}')
      && js(cardsOf(team({ sections: { "3|Statistik II": ["exam", "graph"] } }))[2].sections) === '{"exam":true,"lectures":false}');
    check("focus: a tap's lecture → its module, the strip's module key → that one, none without",
      js(cardsOf(team({ focus: { lectureId: "L9", segment: "figures" } })).map((c) => c.focused)) === js([true, false, false])
      && js(cardsOf(team({ focus: { moduleKey: "3|Statistik II", section: "exam" } })).map((c) => c.focused)) === js([false, false, true]) && cards.every((c) => !c.focused));
    const shut = lib(team()), open = lib(team({ sections: { "3|Statistik II": ["lectures", "exam"] } }));
    check("the exam panel only while its section is open; rows newest first",
      !shut.includes('id="concept-module-3-Statistik-II-exam"') && open.includes('id="concept-module-3-Statistik-II-exam"')
      && !open.includes('id="concept-module-1-Mathematik-I-exam"') && shut.includes("Prüfung &amp; Profil") && /VL 2 Streuungsmaße.*VL 1 Lagemaße/.test(plain(open)));

    const b = team(), m5 = cardsOf(b)[2], rows = m5.rows;
    const [R, B] = [rows, b] as unknown as Record<string, unknown>[], q = b.queue;
    check("rows: the bundle's state and controls", "details loadingDetails openLectures segments builds revealed capBlocked confirmingDeleteId".split(" ").every((f) => R[f] === B[f])
      && rows.onToggle === b.toggleTeamLecture && rows.onSegment === b.setSegment && rows.onReveal === b.reveal && rows.onRetryBuild === q.retry
      && rows.onStop === q.stop && rows.stopArmedId === q.stopArmedId && rows.onResume === q.resume);
    const req = { target: "fact" as const, id: "f1", action: "figure_ok" as const };
    check("rows: a tap tracks, „Fakten fehlen — nachbauen“ rebuilds its lecture, the delete deletes; „Alle nachbauen“ by its semester and subject",
      js(took(() => { rows.onTrack(req); rows.onRebuild("L1"); rows.onDelete("L2"); m5.onRebuildAll(); }))
      === js([`track(${js(req)})`, 'rebuild({"lectureId":"L1"})', 'deleteLecture("L2")', 'rebuild({"semester":3,"subjectMain":"Statistik II"})'])
      && js(took(() => m5.onSection("exam", true))) === js(['setSection("3|Statistik II","exam",true)']));
    // [owner, 2026-11-18] the fold and his order through the bundle: a real open set, a module in the mode, a pending order
    const K = "3|Statistik II", wired = cardsOf(team({ openModules: new Set([K]), order: { ordering: K, toggleOrdering: rec("toggleOrdering"), moved: { [K]: ["u-L2", "u-L1"] }, move: rec("move") } }));
    check("fold and order reach the cards: open, the mode, the rows in his pending order („VL n“ by place)", js(wired.map((c) => [c.open, c.order?.on])) === js([[false, false], [false, false], [true, true]])
      && js(wired[2].lectures.map((l) => [l.id, l.lectureNo])) === js([["L1", 2], ["L2", 1]])
      && js(took(() => { wired[2].onToggleOpen?.(); wired[2].order?.onToggle(); wired[2].order?.onMove("u-L1", -1); }))
        === js([`toggleModule(${js(K)})`, `toggleOrdering(${js(K)})`, `move(${js(TEAM.modules[2])},"u-L1",-1)`]), js(wired.map((c) => [c.open, c.order?.on])));
    const fill = took(() => cards[0].onFillProfile());
    check("„Profil ausfüllen“: the exam section opens (reading the profiles) with a new profile's form",
      fill[0] === 'setSection("1|Mathematik I","exam",true)' && fill[1].startsWith('openForm("new|1|Mathematik I|0",{"id":null,"semester":1,"subjectMain":"Mathematik I","moduleCode":"MA1","teil":0,"examId":null,'), js(fill));
    check("…linking the module's one upcoming exam; a derived code starts empty",
      took(() => m5.onFillProfile())[1].includes('"moduleCode":"M5","teil":0,"examId":"e1"') && took(() => cards[1].onFillProfile())[1].includes('"moduleCode":"","teil":0'));

    const exam = m5.exam as ReactElement<ConceptExamPanelProps>, ep = exam.props, P = profiles, k = b.mock;
    check("„Prüfung & Profil“ = ConceptExamPanel: every profile; this module's exams, readiness, mocks; the calibration; the study day",
      exam.type === ConceptExamPanel && ep.profiles.length === 2 && js(ep.examRows.map((e) => e.id)) === js(["e1"]) && js(ep.readiness.map((r) => r.examId)) === js(["e1"])
      && js(ep.mocks.map((m) => m.id)) === js(["mk5"]) && ep.calibration === PROFILES.calibration && ep.today === studyDayIso() && ep.module === m5.module);
    check("…the hooks' own form and mock controls", ep.onOpenForm === P.openForm && ep.onCloseForm === P.closeForm && ep.onDraft === P.setDraft
      && ep.onDeleteExam === P.deleteExam && ep.onPaperMock === P.paperMock && ep.onStartMock === k.start && ep.onResumeMock === k.resume
      && ep.onMoveMock === k.move && ep.formOpen === null && ep.loading === false);
    check("…an exam date written for this module (useConceptProfiles › saveExam), the rest forwarded",
      js(took(() => { ep.onAddExam("Nachklausur", "2027-03-01"); ep.onUpdateExam("e1", "Klausur", "2026-12-11"); ep.onSaveProfile("pr-m5", true);
        ep.onConfirmProfile("pr-m5"); ep.onAcceptMock("mk5"); ep.onReload?.(); })) === js([
        'saveExam({"id":null,"semester":3,"subjectMain":"Statistik II","label":"Nachklausur","date":"2027-03-01"})',
        'saveExam({"id":"e1","semester":3,"subjectMain":"Statistik II","label":"Klausur","date":"2026-12-11"})',
        'save("pr-m5",true)', 'confirmProfile("pr-m5")', 'mockAccept("mk5")', "load()"]));
    check("…no calibration until the profiles read answers (the panel's „not loaded yet“)",
      (cardsOf(team({ profiles: { ...P, data: null } }))[2].exam as ReactElement<ConceptExamPanelProps>).props.calibration === null);
  }

  console.log("§3 the mock on the desk: forecast, sitting, result");
  {
    const PREDICT = run({ type: "predict" }), at = (day: string | null) => withState(PREDICT, { predictFor: { mockId: "mk5", day } });
    const fc = desk(at("2026-11-12")), ft = plain(fc);
    check("forecast in the Runde's place, early before the planned day, the desk rail beside it", ft.includes("Bevor du startest: Wie viel Prozent")
      && ft.includes("früher als geplant") && fc.includes(TEAM_RAIL) && !fc.includes("hidden xl:block w-[288px]") && !ft.includes("Runde starten"));
    check("…no early note on its day; no forecast without its target", !plain(desk(at(DAY))).includes("früher als geplant")
      && !plain(desk(withState(PREDICT, { predictFor: null }))).includes("Bevor du startest"));
    const f = deskTree(at("2026-11-12")), fp = one(f.tree, "ConceptMockPredict");
    check("…start = mock.start, back = mock.cancelPredict, today = the day view's",
      !!fp && fp.onStart === f.b.mock.start && fp.onCancel === f.b.mock.cancelPredict && fp.today === DAY && fp.mockDay === "2026-11-12");

    const sit = loaded(MOCK_RUNDE, { type: "goto", itemId: "I7" }), sh = desk(withState(sit, { remainingMs: 600_000 })), st = plain(sh);
    check("sitting: the timer, „Übersicht“, „Abgeben“, no desk rail", sit.cursor === "I7" && st.includes("10:00 übrig") && st.includes("Übersicht")
      && st.includes("Abgeben") && !sh.includes(TEAM_RAIL));
    const study = desk(withState(loaded({ ...RUNDE, items: [SHEET, ITEM], queue: ["I7", "I5"] })));
    check("…no R console on the written item, in a sitting or a study Runde (R removed 2026-11-29)", !sh.includes("R-Konsole") && !study.includes("R-Konsole"));
    check("…the xl rail jumps, a row per item (a study Runde's has none)", railOf(sh).includes("Aufgabe 2") && !railOf(study).includes("Aufgabe 1"));
    const s = deskTree(withState(sit, { remainingMs: 600_000 })), rp = one(s.tree, "ConceptRunde");
    const mk = rp?.mock as { remainingMs: number; submitting: boolean; onConfirmSubmit: unknown; onCancelSubmit: unknown } | undefined;
    check("…the desk's own sheet, the mock's countdown and confirm controls, the rail's goto",
      !!rp && rp.sheet === s.b.sheet && !!mk && mk.remainingMs === 600_000 && mk.submitting === false
      && mk.onConfirmSubmit === s.b.mock.confirmSubmit && mk.onCancelSubmit === s.b.mock.cancelSubmit && one(s.tree, "ConceptRundeRail")?.onGoto === s.b.runde.controls.goto);
    const confirm = deskTree(withState(loaded(MOCK_RUNDE, { type: "confirmSubmit" }))), studyTree = deskTree(withState(loaded(RUNDE))).tree;
    check("…„… trotzdem abgeben?“ keeps the sitting; a study Runde gets no `mock`, its rail no goto",
      confirm.b.runde.state.phase === "confirmSubmit" && !!one(confirm.tree, "ConceptRunde")?.mock
      && one(studyTree, "ConceptRunde")?.mock === undefined && one(studyTree, "ConceptRundeRail")?.onGoto === undefined);

    const done = loaded(RESULT), rhHtml = desk(withState(done)), rh = plain(rhHtml);
    check("result beside the desk rail: score, forecast, gap, „Zur Übersicht“", done.phase === "submitted" && rh.includes("Ergebnis 64")
      && rh.includes("Deine Prognose: 70") && rh.includes("Du hast dich um 6 Punkte überschätzt.") && rh.includes("Zur Übersicht") && rhHtml.includes(TEAM_RAIL));
    const r = deskTree(withState(done)), resP = one(r.tree, "ConceptMockResult");
    check("…back = mock.leave, the Runde's controls, trust form and open result", !!resP && resP.onBack === r.b.mock.leave && resP.actions === r.b.runde.controls
      && resP.onOpenResult === r.b.runde.controls.openResult && resP.trust === null && resP.runde === done.runde && resP.openResultId === r.b.openResultId);
  }

  console.log("§4 the day: rail mini, taps, strip, budget, proposal");
  {
    const mini = plain(desk(undefined, dayView({ calibration7d: { n: 12, right: 9 } })));
    check("the rail mini at 9 of 12: „Bei „sicher“ 75 % richtig · 7 Tage“; none at null",
      /Selbsteinschätzung Bei „sicher“ 75\s?% richtig · 7 Tage/.test(mini) && !plain(desk()).includes("Selbsteinschätzung"));
    const figure = { factId: "F1", lectureId: "L2", lectureNo: 2, moduleCode: "M5", page: 7, text: "Abbildung 3: Boxplot der Reaktionszeiten" };
    const withData = plain(desk(undefined, dayView({ taps: { figures: [figure], merges: [], kern: [], conflicts: [] }, exams: [row("e1", S3, "M5")],
      proposals: [{ id: "p1", label: "Mehr Zeit", from: "2026-11-16", to: null, minutesDelta: 15, projection: null }] }))), without = plain(desk());
    check("with data: the figure tap line, „Nächste Klausuren“, the proposal with „Anpassen“; „Lernzeit“ on every team day",
      withData.includes("1 Abbildungs-Fakt wartet auf dein „Stimmt“ — ansehen") && withData.includes("Nächste Klausuren")
      && withData.includes("Vorschlag: ab 16.11. +15 Min an Lerntagen") && withData.includes("Anpassen") && withData.includes("Lernzeit"), withData);
    check("…without: none of them but „Lernzeit“", !without.includes("Abbildungs-Fakt") && !without.includes("Nächste Klausuren") && !without.includes("Vorschlag:")
      && without.includes("Lernzeit"));
    const d = deskTree((x) => ({ ...x, openModule: rec("openModule") }), dayView({ exams: [row("e1", S3, "M5")] })), dp = one(d.tree, "ConceptDayPlan");
    check("ConceptDayPlan's P13 props are the bundle's: taps, the mock's forecast / accept / resume, the budget and its proposal",
      !!dp && dp.onTap === d.b.onTap && dp.onStartMock === d.b.mock.openPredict && dp.onAcceptMock === d.b.mock.accept && dp.onResumeMock === d.b.mock.resume
      && dp.budget === d.b.budget && dp.proposal === d.b.budget.proposal && dp.onAdjust === d.b.budget.onAdjust && dp.onDismissProposal === d.b.budget.onDismissProposal);
    check("…a strip row opens its module's „Prüfung & Profil“",
      js(took(() => (dp?.onOpenExam as (r: ExamReadinessRow) => void)(row("e1", S3, "M5")))) === js([`openModule(${js(row("e1", S3, "M5"))},"exam")`]));
    const tally = { n: 12, right: 9 }, miniOf = (t: ReactNode) => (one(t, "TeamDeskRail")?.children ?? null) as El | null;
    const m = miniOf(deskTree(undefined, dayView({ calibration7d: tally })).tree);
    check("the desk rail's child: ConceptCalibrationMini over the day's 7-day tally (null passed on)", isValidElement(m) && named("ConceptCalibrationMini")(m)
      && m.props.calibration7d === tally && m.props.language === "german" && miniOf(d.tree)?.props.calibration7d === null);
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (P13 wiring): all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
