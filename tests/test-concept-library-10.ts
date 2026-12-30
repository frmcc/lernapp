// @suite conceptlibrary
// Konzept-Lernen team engine P13 — the library's views (book §6.7, App. A; S5), part 2: the team lecture row, the module card, the ladder = 47e765c.
/* Visible texts (DE, EN) of statistics fixtures via react-dom/server; taps pressed in the element tree (views called with faked hooks, the
 * module card's scroll effect run by hand); the ladder row and stepper as 47e765c (sha256, as tests/test-concept-ui-hooks-2.ts §9);
 * conflictGroups; text pins on the six view files. Part 1: tests/test-concept-library-5.ts. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import * as React from "react";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnimatePresence, motion } from "framer-motion";
import ChemText from "../src/components/chem/ChemText";
import { Tip } from "../src/components/ui/Tooltip";
import { ConceptLectureDetail } from "../src/components/concepts/ConceptLectureDetail";
import { ConceptLibrary } from "../src/components/concepts/ConceptLibrary";
import { ConceptLectureRow, ConceptTeamLectureRow, type ConceptLectureRowProps, type LectureRows } from "../src/components/concepts/ConceptLectureRow";
import { ConceptLevelStepper } from "../src/components/concepts/ConceptLevelStepper";
import { ConceptModuleCard, type ConceptModuleCardProps } from "../src/components/concepts/ConceptModuleCard";
import { ConceptQueueBadge } from "../src/components/concepts/ConceptQueueBadge";
import { conflictGroups } from "../src/lib/concepts/concept-fact-conflicts";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import type { ConceptCard } from "../src/lib/concepts/concept-card";
import type { ConceptView } from "../src/lib/concepts/concept-contract";
import type * as LV from "../src/lib/concepts/library-views";
import type { ExamReadinessRow } from "../src/lib/concepts/study-views";

// [owner, 2026-11-01] „Abbildungen“ is pinned with his „Stimmt“ on (`CONCEPT_POLICY.pictureTaps`; shipped off, test-concept-graph-ui-3.ts)
(CONCEPT_POLICY.pictureTaps as { on: boolean }).on = true;

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail && ` — ${detail}`}`); }
}
const ENT: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'" };
const M = (n: ReactNode) => renderToStaticMarkup(h(React.Fragment, null, n));
/** Visible text: React's text separators dropped, tags as spaces, entities decoded, ASCII whitespace collapsed (U+202F kept). */
const T = (n: ReactNode) => M(n).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&(?:amp|lt|gt|quot|#x27);/g, (m) => ENT[m]).replace(/[ \t\r\n]+/g, " ").trim();
const texts = (rows: [string, ReactNode, string][]) => { for (const [name, n, want] of rows) check(name, T(n) === want, T(n)); };
const show = (v: unknown) => JSON.stringify(v);

type P = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<P>;
const THROUGH = new Set<unknown>([Tip, AnimatePresence]);
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const effects: (() => void)[] = [];
let refBox: { current: unknown } | null = null;
/** A view called outside React: useRef hands `refBox` (else a plain box), useEffect queues its body in `effects` (run by hand in §3). */
function call(type: unknown, props: P): ReactNode {
  const prev = internals.H;
  internals.H = { useRef: (v: unknown) => refBox ?? { current: v }, useEffect: (fn: () => void) => void effects.push(fn) };
  try { return (type as (p: P) => ReactNode)(props); } finally { internals.H = prev; }
}
const callable = (e: El) => typeof e.type === "function" && !THROUGH.has(e.type);
/** Host elements and motion buttons, views called through; a `keep` type is listed uncalled. */
function hosts(node: ReactNode, keep: ReadonlySet<unknown> = new Set()): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) return n.forEach((c) => walk(c as ReactNode));
    if (!isValidElement<P>(n) || n.type === ChemText) return;
    if (keep.has(n.type)) return void out.push(n);
    if (callable(n)) return walk(call(n.type, n.props));
    if (typeof n.type === "string" || n.type === motion.button) out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}
const textOf = (n: ReactNode): string => Array.isArray(n) ? n.map((c) => textOf(c as ReactNode)).join("") : typeof n === "string" || typeof n === "number" ? String(n)
  : !isValidElement<P>(n) ? "" : n.type === ChemText ? String(n.props.text) : callable(n) ? textOf(call(n.type, n.props)) : textOf(n.props.children);
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => void calls.push(`${name}(${a.map(show).join(",")})`);
const isButton = (e: El) => e.type === "button" || e.type === motion.button;
/** Presses the `nth` button reading `label` (an icon button reads ""): what its handler recorded. */
const presses = (rows: [ReactNode, string, number, string][]) => { for (const [t, l, n, want] of rows) {
  calls.length = 0;
  const b = hosts(t).filter((e) => isButton(e) && textOf(e).trim() === l)[n];
  (b?.props.onClick as (() => void) | undefined)?.();
  const got = b ? calls.join(" ") : "<no button>";
  check(`„${l}“${n ? ` #${n + 1}` : ""} → ${want}`, got === want, got);
} };

// §1 the ladder row and stepper as 47e765c (= a190c7e) rendered them with these props: the sha256's first 16 hex (the oracle: 47e765c's
// src tree rendered beside today's). A change is a ladder change.
console.log("§1 ladder = 47e765c");
{
  const noop = () => {};
  const card: ConceptCard = { v: 1, definition: "Die Varianz ist der Mittelwert der quadrierten Abweichungen vom Mittelwert.", keyPoints: ["Einheit: das Quadrat der Dateneinheit", "Nie negativ"],
    evidence: ["Folie 12: Formel der Stichprobenvarianz"], workedExample: "", examRelevance: "", plans: ["Definition abrufen", "-", "Von der Standardabweichung abgrenzen", "", "Mit der Spannweite vergleichen"], avoid: "" };
  const lc = (o: Partial<ConceptView>): ConceptView => ({ id: "lc1", handle: "varianz", name: "Varianz", rank: "A", kind: "Definition", tracked: true, trackedReason: "rank", level: 3,
    phase: "review", maintenance: 0, nextReviewDate: "2031-03-01T23:00:00.000Z", lastMastery: 80, lapseCount: 0, card, openQuestions: 0, history: [], ...o });
  const lecture = { id: "ll1", uploadId: "u1", semester: 3, subjectMain: "Statistik II", title: "Streuungsmaße", summary: "", status: "ready" as const, createdAt: "2026-10-01T08:00:00.000Z",
    hasSource: true, concepts: [lc({}), lc({ id: "lc2", name: "Spannweite", rank: "B", tracked: false, trackedReason: null, nextReviewDate: null, openQuestions: 2 }),
      lc({ id: "lc3", name: "Interquartilsabstand", rank: "C", phase: "relearn", level: 2, openQuestions: 1 })] };
  const row = (o: Partial<ConceptLectureRowProps>) => h(ConceptLectureRow, { lecture, language: "german", expandedLectures: new Set<string>(), toggleLecture: noop,
    expandedConcepts: new Set<string>(), toggleConcept: noop, confirmingDeleteId: null, deleteLecture: async () => {}, ...o });
  const open = new Set(["ll1"]), step = (level: 1 | 3 | 5, phase: "review" | "relearn", maintenance: number, language: string) => h(ConceptLevelStepper, { level, phase, maintenance, language });
  for (const [oracle, name, node] of [["91e1f64ff8d16280", "row closed", row({})], ["d041441b60ba6df7", "row open", row({ expandedLectures: open, expandedConcepts: new Set(["lc1"]) })],
    ["687a01b3dd436f83", "row armed", row({ confirmingDeleteId: "ll1" })],
    ["447a99dca6835dd7", "row building, EN", row({ lecture: { ...lecture, status: "building", hasSource: false }, language: "english", expandedLectures: open })],
    ["8b435a1e8d67003f", "row empty", row({ lecture: { ...lecture, concepts: [] }, expandedLectures: open })],
    ["6bc1ff8e0f8175aa", "row „deutsch“", row({ language: "deutsch", expandedLectures: open, expandedConcepts: new Set(["lc1", "lc3"]) })],
    ["eccb37e748731425", "stepper 1", step(1, "review", 0, "german")], ["dd30fc528debf9c5", "stepper 3 relearn", step(3, "relearn", 0, "german")],
    ["ee4bb465ef1358a9", "stepper 5 ×2, EN", step(5, "review", 2, "english")], ["0cc2dc7fa6456ac4", "stepper „deutsch“", step(5, "review", 0, "deutsch")]] as const) {
    const got = createHash("sha256").update(renderToStaticMarkup(node)).digest("hex").slice(0, 16);
    check(`ladder ${name} = 47e765c`, got === oracle, got);
  }
}


// fixtures (M5 Statistik II)
const lecture = (o: Partial<LV.ConceptLectureSummary> = {}): LV.ConceptLectureSummary => ({ id: "L2", uploadId: "U1", semester: 3, subjectMain: "Statistik II", moduleCode: "M5", lectureNo: 2,
  title: "Streuung", status: "ready", createdAt: "2026-10-02T08:00:00.000Z", hasSource: true, generation: "team", counts: { kern: 3, concepts: 8, facts: 24, sets: 2, figuresOpen: 1 }, build: null, rebuildError: null, ...o });
const build = (o: Partial<LV.LectureBuildView> = {}): LV.LectureBuildView => ({ lectureId: "L2", lectureTitle: "Streuung", lectureNo: 2, moduleCode: "M5", moduleName: "Statistik II", runId: "R1",
  state: "running", done: 3, total: 9, stages: [], notBefore: null, itemsLive: 0, commitRev: 1, message: "Im Bau", tokens: { input: 0, output: 0, byRole: [], budget: null, overBudget: false }, ...o });
const rowsOf = (o: Partial<LectureRows> = {}): LectureRows => ({ details: {}, loadingDetails: new Set<string>(), openLectures: new Set<string>(), onToggle: rec("toggle"), segments: {},
  onSegment: rec("segment"), builds: null, revealed: new Set<string>(), onReveal: rec("reveal"), onTrack: rec("track"), capBlocked: {}, onRebuild: rec("rebuild"), onRetryBuild: rec("retry"),
  confirmingDeleteId: null, onDelete: rec("delete"), onStop: rec("stop"), stopArmedId: null, onResume: rec("resume"), ...o });
const row = (l: Partial<LV.ConceptLectureSummary> = {}, r: Partial<LectureRows> = {}, language = "german", uploadTopics = 1) =>
  h(ConceptTeamLectureRow, { lecture: lecture(l), uploadTopics, language, rows: rowsOf(r) });
const DETAIL: LV.LectureDetailView = { id: "L2", argument: [], examHints: [], coverage: { verifiedFacts: 0, droppedFacts: 0, textlessPages: 0, contentPages: 0, coveredPages: 0, figurePages: 0 },
  concepts: [], facts: [], sets: [], figures: [] };

// §2 the team lecture row: „VL n“, counts, the build badge, „Fakten fehlen — nachbauen“ for its whole upload, a failed one, the lazy detail
// (its empty segments, decided figures and tab keys)
console.log("§2 team lecture row");
{
  const R = ["VL 2 Streuung 3 Kern · 24 Fakten · 2 Listen", "Lecture 2 Streuung 3 core · 24 facts · 2 lists"];
  const failure = (retry: boolean, text = "Fehler") => ({ generation: "ladder" as const, rebuildError: { text, retry } });
  const open = { openLectures: new Set(["L2"]) };
  texts([["header and counts", row(), R[0]], ["…EN", row({}, {}, "english"), R[1]], ["a zero part left out, a one in the singular", row({ counts: { kern: 0, concepts: 1, facts: 1, sets: 0, figuresOpen: 0 } }), "VL 2 Streuung 1 Fakt"],
    ["ladder: the Nachbauen of its whole upload", row({ generation: "ladder" }, {}, "german", 3), `${R[0]} Fakten fehlen — nachbauen baut alle 3 Themen dieser Datei nach`],
    ["…EN", row({ generation: "ladder" }, {}, "english", 2), `${R[1]} Facts missing — rebuild rebuilds all 2 topics of this file`],
    ["…a file of one topic: the button alone", row({ generation: "ladder" }), `${R[0]} Fakten fehlen — nachbauen`],
    ["[COR-05] …one no Nachbauen can start: said, no button", row({ generation: "ladder", rebuildable: false }), `${R[0]} Fakten fehlen — ohne gespeichertes Original nicht nachbaubar.`],
    ["…EN", row({ generation: "ladder", rebuildable: false }, {}, "english"), `${R[1]} Facts missing — no stored original to rebuild from.`],
    ["a failed Nachbauen, a try can help", row(failure(true)), `${R[0]} Nachbauen fehlgeschlagen — Fehler Nochmal bauen`], ["…EN", row(failure(true, "error"), {}, "english"), `${R[1]} Rebuild failed — error Build again`],
    ["…none can: no button, no Nachbauen", row(failure(false)), `${R[0]} Nachbauen fehlgeschlagen — Fehler`], ["team generation: nothing to rebuild, no stale failure", row({ rebuildError: { text: "x", retry: true } }), R[0]],
    ["building: the badge, no chip, no rebuild, no failure", row({ status: "building", build: build(), ...failure(true) }), `${R[0]} Im Bau Stoppen`],
    ["the desk's live build wins over the summary's", row({ build: build({ message: "Alt" }) }, { builds: [build({ message: "Live" })] }), `${R[0]} Live Stoppen`],
    ["…a lecture the live list lacks keeps the summary's", row({ build: build({ message: "Alt" }) }, { builds: [build({ lectureId: "L9", message: "Live" })] }), `${R[0]} Alt Stoppen`],
    ["…and a live build alone shows (no Nachbauen while it runs)", row({ generation: "ladder" }, { builds: [build({ state: "stopped", message: "gestoppt" })] }), `${R[0]} gestoppt Fortsetzen`],
    ["building without a build view: the chip", row({ status: "building", hasSource: false }), `${R[0]} Wird erstellt`],
    ["…EN", row({ status: "building", hasSource: false }, {}, "english"), `${R[1]} Building`],
    ["open: the detail loads", row({}, { ...open, loadingDetails: new Set(["L2"]) }), `${R[0]} Lädt…`], ["…EN", row({}, { ...open, loadingDetails: new Set(["L2"]) }, "english"), `${R[1]} Loading…`],
    ["open: the detail, on its segment", row({}, { ...open, details: { L2: DETAIL }, segments: { L2: "facts" } }), `${R[0]} Überblick Konzepte Fakten Noch keine Fakten.`],
    ["open, not loaded: nothing under it", row({}, open), R[0]], ["closed: no detail", row({}, { details: { L2: DETAIL } }), R[0]]]);
  const rows = rowsOf({ stopArmedId: "L2", builds: [build({ studied: { topics: [], t1UnitsWithout: [], studiedFacts: 0, rows: { T1: { fact: 0, set: 0, core: 0, procedure: 0, slots: 0 }, T2: { fact: 0, set: 0, core: 0, procedure: 0, slots: 0 } } } })] });
  const b = hosts(h(ConceptTeamLectureRow, { lecture: lecture(), uploadTopics: 1, language: "german", rows, showStudied: false }), new Set([ConceptQueueBadge])).find((e) => e.type === ConceptQueueBadge)?.props;
  const other = hosts(row({ build: build() }, { stopArmedId: "L9" }), new Set([ConceptQueueBadge])).find((e) => e.type === ConceptQueueBadge)?.props;
  check("the badge: the live view, the rows' stop (armed for this row only), resume, retry; „Was du lernst“ as the card says", !!b && b.build === rows.builds?.[0] && b.stopArmed === true
    && b.showStudied === false && b.onStop === rows.onStop && b.onResume === rows.onResume && b.onRetry === rows.onRetryBuild && b.language === "german" && other?.stopArmed === false && other?.showStudied === true);
  const wired = rowsOf({ ...open, details: { L2: DETAIL }, segments: { L2: "figures" }, capBlocked: { C1: 4 }, revealed: new Set(["C1"]) });
  const dp = hosts(h(ConceptTeamLectureRow, { lecture: lecture(), uploadTopics: 1, language: "deutsch", rows: wired }), new Set([ConceptLectureDetail])).find((e) => e.type === ConceptLectureDetail)?.props;
  check("the detail gets the rows' segment, reveals, taps and cap map", !!dp && dp.detail === DETAIL && dp.segment === "figures" && dp.capBlocked === wired.capBlocked && dp.revealed === wired.revealed
    && dp.onReveal === wired.onReveal && dp.onTrack === wired.onTrack && dp.language === "deutsch");
  // the detail's empty segments and a decided figure, DE and EN
  const det = (segment: LV.LectureSegment, language: string, o: Partial<LV.LectureDetailView> = {}) => h(ConceptLectureDetail, { detail: { ...DETAIL, ...o }, language, segment,
    onSegment: rec("segment"), revealed: new Set<string>(), onReveal: rec("reveal"), onTrack: rec("track"), capBlocked: {} });
  const decided = { figures: [{ factId: "F1", page: 3, text: "", confirmed: true }, { factId: "F2", page: 4, text: "", confirmed: false, anchorKind: "image" as const }] };
  texts([["empty overview", det("overview", "german"), "Überblick Konzepte Fakten Für diese Vorlesung gibt es noch keinen Überblick."],
    ["…EN", det("overview", "english"), "Overview Concepts Facts No overview for this lecture yet."], ["no concepts", det("concepts", "german"), "Überblick Konzepte Fakten Noch keine Konzepte."],
    ["…EN", det("concepts", "english"), "Overview Concepts Facts No concepts yet."], ["no facts, EN", det("facts", "english"), "Overview Concepts Facts No facts yet."],
    ["decided figures: no answers", det("figures", "german", decided), "Überblick Konzepte Fakten Abbildungen Abbildungs-Fakt — stimmt das mit Folie 3? Bestätigt Folie öffnen "
      + "Aus einem Bild gelesen — stimmt das mit Folie 4? Verworfen Folie öffnen"],
    ["…EN", det("figures", "english", decided), "Overview Concepts Facts Figures Figure fact — does this match slide 3? Confirmed Open slide Read from an image — does this match slide 4? Rejected Open slide"]]);
  // the tab keys: roving focus inside the tablist, no listener anywhere else
  const key = (k: string, segment: LV.LectureSegment, figures = decided.figures) => {
    calls.length = 0;
    const list = hosts(det(segment, "german", { figures })).find((e) => e.props.role === "tablist");
    (list?.props.onKeyDown as (e: unknown) => void)({ key: k, preventDefault: rec("prevent"), currentTarget: { querySelector: (q: string) => ({ focus: rec(`focus ${q}`) }) } });
    return calls.join(" ");
  };
  for (const [k, seg, to] of [["ArrowRight", "overview", "concepts"], ["ArrowLeft", "overview", "figures"], ["ArrowRight", "figures", "overview"], ["End", "concepts", "figures"],
    ["Home", "facts", "overview"], ["Enter", "overview", ""]] as const) {
    const want = to && `prevent() segment("${to}") focus [data-segment="${to}"]()`;
    check(`tab key ${k} on ${seg} → ${to || "nothing"}`, key(k, seg) === want, key(k, seg));
  }
  check("tab key ArrowLeft without figures → „Fakten“", key("ArrowLeft", "overview", []).includes("segment(\"facts\")"));
  const m = M(row());
  check("„Original-PDF öffnen“: the upload's file; a two-step delete", m.includes("href=\"/api/concepts/source/L2\" target=\"_blank\" rel=\"noopener noreferrer\"") && !M(row({ hasSource: false })).includes("/api/concepts/source"));
  presses([[row(), "VL 2 Streuung3 Kern · 24 Fakten · 2 Listen", 0, "toggle(\"L2\")"], [row(), "", 0, "delete(\"L2\")"], [row({}, { confirmingDeleteId: "L2" }), "Wirklich löschen?", 0, "delete(\"L2\")"],
    [row({ generation: "ladder" }), "Fakten fehlen — nachbauen", 0, "rebuild(\"L2\")"], [row(failure(true)), "Nochmal bauen", 0, "retry(\"L2\")"],
    [row({}, { ...open, details: { L2: DETAIL } }), "Fakten", 0, "segment(\"L2\",\"facts\")"]]);
}

// §3 the module card: chips, the Teil II line, the profile banner, the Nachbauen, sections, rows, the scroll; no derived „S:“ code (VIS11-1)
console.log("§3 module card");
{
  const S = { moduleCode: "S:statistik-ii" }, pct = CONCEPT_POLICY.memory.successorTarget * 100;
  const exam = (teil: 1 | 2, daysUntil: number): ExamReadinessRow => ({ moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", teil, examId: `E${teil}`, label: "",
    date: "2026-11-20", daysUntil, phase: "runup", readiness: null, reviewsSoFar: 0, projection: null, coverage: { t1Secure: 0, t1Total: 0, kernAtTarget: 0, kernTotal: 0, figurePagesOpen: 0 },
    profile: "missing", mock: { state: "none", day: null, availableToday: false, predicted: null, actual: null, rundeId: null, mockId: null }, windowUnplaced: 0, dormant: false });
  const mod = (o: Partial<LV.ConceptModuleSummary> = {}): LV.ConceptModuleSummary => ({ moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 3,
    exams: [exam(2, 40), exam(1, 12)], profile: "missing", openProposals: 0, dormant: false, predecessor: { moduleCode: "M4", semester: 2, activeFacts: 37 }, backfillable: 2,
    backfill: { pending: 12, until: "2026-11-20" }, ...o });
  const card = (o: Partial<ConceptModuleCardProps> = {}) => h(ConceptModuleCard, { module: mod(), lectures: [lecture()], language: "german", sections: { exam: false, lectures: false },
    onSection: rec("section"), focused: false, exam: "EXAM", onRebuildAll: rec("rebuildAll"), onFillProfile: rec("fillProfile"), rows: rowsOf(), ...o });
  const quiet = mod({ exams: [], profile: "confirmed", predecessor: null, backfillable: 0, backfill: null });
  const resting = mod({ exams: [exam(1, 0)], profile: "default", dormant: true, lectureCount: 1, predecessor: { moduleCode: "M4", semester: 1, activeFacts: 1 }, backfillable: 0 });
  texts([["chips, the Teil II line, the banner, the Nachbauen, the sections", card(), `M5 Statistik II 3 Vorlesungen Teil I Teil II Klausur in 12 T. baut auf Teil I (Semester 2) auf — `
    + `37 Fakten bleiben aktiv (Ziel ${pct} %) Für M5 Statistik II fehlt das Klausurprofil — bis dahin übst du im Standardformat. Profil ausfüllen Alle nachbauen (2) Nachhol-Plan: fertig bis 20.11. Prüfung & Profil Vorlesungen`],
  ["…EN", card({ language: "english" }), `M5 Statistik II 3 lectures Part I Part II Exam in 12 d builds on Part I (semester 2) — 37 facts stay active (target ${pct}%) No exam profile for M5 Statistik II yet — `
    + "you practise in the default format until then. Fill in profile Rebuild all (2) Catch-up plan: done by 20 Nov Exam & profile Lectures"],
  ["a confirmed profile, no exam, nothing to rebuild; the exam panel and the rows while their sections are open", card({ module: quiet, sections: { exam: true, lectures: true } }),
    "M5 Statistik II 3 Vorlesungen Prüfung & Profil EXAM Vorlesungen VL 2 Streuung 3 Kern · 24 Fakten · 2 Listen"],
  ["exam day, resting, one lecture, one fact; the plan alone; no exam panel given: no section", card({ module: resting, exam: undefined }), "M5 Statistik II 1 Vorlesung Teil I Klausur heute ruht "
    + `baut auf Teil I (Semester 1) auf — 1 Fakt bleibt aktiv (Ziel ${pct} %) Nachhol-Plan: fertig bis 20.11. Vorlesungen`],
  ["…EN", card({ module: resting, exam: undefined, language: "english" }), `M5 Statistik II 1 lecture Part I Exam today dormant builds on Part I (semester 1) — 1 fact stays active (target ${pct}%) `
    + "Catch-up plan: done by 20 Nov Lectures"]]);
  check("tomorrow's exam: „Klausur morgen“ / \"Exam tomorrow\"", T(card({ module: mod({ exams: [exam(1, 1)] }) })).includes("Teil I Klausur morgen baut auf")
    && T(card({ module: mod({ exams: [exam(1, 1)] }), language: "english" })).includes("Part I Exam tomorrow builds on"));
  const derived = card({ module: mod({ ...S, exams: [], predecessor: null, backfillable: 0, backfill: null }), lectures: [lecture(S)], sections: { exam: false, lectures: true } });
  check("a derived code: the name alone in the card and the banner, never „S:“", !M(derived).includes("S:statistik") && T(derived).startsWith("Statistik II 3 Vorlesungen Für Statistik II fehlt"));
  const ids = M(card({ sections: { exam: true, lectures: false } }));
  check("a section names its panel only while open", /aria-expanded="true" aria-controls="concept-module-3-Statistik-II-exam"/.test(ids) && ids.includes("id=\"concept-module-3-Statistik-II-exam\"")
    && /aria-expanded="false" class/.test(ids) && !ids.includes("Statistik-II-lectures"));
  presses([[card(), "Prüfung & Profil", 0, "section(\"exam\",true)"], [card({ sections: { exam: true, lectures: false } }), "Prüfung & Profil", 0, "section(\"exam\",false)"],
    [card({ sections: { exam: true, lectures: true } }), "Vorlesungen", 0, "section(\"lectures\",false)"], [card(), "Profil ausfüllen", 0, "fillProfile()"],
    [card(), "Alle nachbauen (2)", 0, "rebuildAll()"]]);
  // an upload's topics share a run: „Was du lernst“ on its first row only; a Nachbauen counts the upload's topics
  const lectures = [lecture({ id: "L3", title: "Lage", lectureNo: 3, uploadId: "U2" }), lecture(), lecture({ id: "L4", title: "Schiefe" })];
  const props = hosts(card({ lectures, sections: { exam: false, lectures: true }, rows: rowsOf({ builds: [build(), build({ lectureId: "L4" })] }) }), new Set([ConceptTeamLectureRow]))
    .filter((e) => e.type === ConceptTeamLectureRow).map((e) => `${(e.props.lecture as LV.ConceptLectureSummary).id}:${e.props.uploadTopics}:${e.props.showStudied}`).join(" ");
  check("rows: newest first as given, topics per upload, „Was du lernst“ once per run", props === "L3:1:true L2:2:true L4:2:false", props);
  // the scroll: only as the focus turns to the card, smooth unless he asked for reduced motion
  const scrolled = (focused: boolean, reduce: boolean) => {
    effects.length = 0;
    calls.length = 0;
    refBox = { current: { scrollIntoView: rec("scroll") } };
    hosts(card({ focused }));
    refBox = null;
    const g = globalThis as { window?: unknown };
    g.window = { matchMedia: (q: string) => ({ matches: reduce && q === "(prefers-reduced-motion: reduce)" }) };
    try { effects.forEach((f) => f()); } finally { delete g.window; }
    return calls.join(" ");
  };
  check("focused: scrolled into view, smooth; reduced motion: at once; not focused: never", scrolled(true, false) === "scroll({\"behavior\":\"smooth\",\"block\":\"start\"})"
    && scrolled(true, true) === "scroll({\"behavior\":\"auto\",\"block\":\"start\"})" && scrolled(false, false) === "", scrolled(true, false));
  const top = h(ConceptLibrary, { conceptLibrary: { data: null, loading: true, builds: [], team: null, queue: {} } as never, language: "german", dailyReadingGranted: true });
  check("the team library's head: no kicker, no „Klassische Bibliothek“ (v1 left on 2026-11-29), the Abendkapitel one folded line", !M(top).includes('<button class="btn-link')
    && /^Deine Bibliothek Vorlesungen.* Stand\. Evening chapter · Loading… Sync & index Shelf Lädt…$/.test(T(top)), T(top));
}

// §4 conflictGroups (step 0, the lecture detail's and the day's conflict groups)
console.log("§4 conflict groups");
{
  const f = (id: string, status: string, note: string | null = null) => ({ id, status, note });
  for (const [name, facts, want] of [["a pair", [f("Y", "conflicted", "conflict_of:X"), f("X", "conflicted", "conflict_of:Y")], [["X", "Y"]]],
    ["one way, through a retired side", [f("X", "conflicted", "conflict_of:R"), f("Y", "conflicted", "conflict_of:R"), f("R", "retired")], [["X", "Y"]]],
    ["a lone side; a decided group dropped", [f("X", "conflicted", "conflict_of:R"), f("R", "retired", "conflict_of:X,student: conflict_lost"), f("K", "verified", "student: conflict_kept"),
      f("Q", "retired", "conflict_of:K")], [["X"]]],
    ["an absent id and a self-reference ignored; sorted", [f("C", "conflicted", "conflict_of:B,conflict_of:C"), f("B", "conflicted"), f("A", "conflicted", "conflict_of:Z")], [["A"], ["B", "C"]]]] as const) {
    const got = conflictGroups(facts);
    check(name, show(got) === show(want), show(got));
  }
}

console.log("§5 text pins: props only, nothing wider than a phone's 343 px");
for (const n of ["ConceptModuleCard", "ConceptLectureRow", "ConceptLectureDetail", "ConceptCardView", "ConceptFactList", "ConceptLevelStepper"]) {
  const s = fs.readFileSync(`src/components/concepts/${n}.tsx`, "utf8");
  const widths = [...s.matchAll(/\b(?:min-w|max-w|w|basis)-\[(\d+)px\]|\b(?:min-w|max-w|w|basis)-(\d+)\b|grid-cols-\[(\d+)px/g)].map((m) => (m[1] ? +m[1] : m[2] ? +m[2] * 4 : +m[3]));
  // (a byte limit stood here until 2026-11-30: file size is the size guard's, which never fails a suite — scripts/size-ratchet.ts)
  check(`${n}: "use client", no fetch, no addEventListener, no hook import, ≤ 343 px`, s.startsWith("\"use client\";") && !/\bfetch\(/.test(s) && !s.includes("addEventListener")
    && !/^import (?!type )[^;]*"@\/hooks\//m.test(s) && widths.every((w) => w <= 343), `${Math.max(0, ...widths)} px`);
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptlibrary (library views 2/2): all checks passed");
