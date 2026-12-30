// @suite conceptlibrary
// Konzept-Lernen team engine P13 — the library's views (book §6.7, App. A; S5), part 1: the typed card, the facts, the lecture detail.
/* Visible texts (DE, EN) of statistics fixtures via react-dom/server; taps pressed in the element tree. The team row, the detail's tab keys,
 * the module card, the ladder renders = 47e765c, conflictGroups and the views' text pins: tests/test-concept-library-10.ts. The depth dial's
 * nodes and the memory marks: tests/test-concept-library-marks.ts. */
import * as React from "react";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnimatePresence, motion } from "framer-motion";
import ChemText from "../src/components/chem/ChemText";
import { Tip } from "../src/components/ui/Tooltip";
import { ConceptCardView, type ConceptCardViewProps } from "../src/components/concepts/ConceptCardView";
import { ConceptFactList, type ConceptFactListProps } from "../src/components/concepts/ConceptFactList";
import { ConceptLectureDetail, type ConceptLectureDetailProps } from "../src/components/concepts/ConceptLectureDetail";
import type * as LV from "../src/lib/concepts/library-views";
import type { SourceRef } from "../src/lib/concepts/study-views";
import { TIER_LABEL } from "../src/lib/concepts/concept-labels";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";

// [owner, 2026-11-01] the app ships with his „Stimmt“ off (`CONCEPT_POLICY.pictureTaps`: no „Abbildungen“ tab, the figure label
// „wird über Nacht freigegeben“, tests/test-concept-graph-ui-3.ts); this file pins the detail as it comes back when on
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
/** Each `want` is in the text, in this order. */
const has = (rows: [string, ReactNode, string[]][]) => { for (const [name, n, want] of rows) {
  const t = T(n);
  let at = 0;
  check(name, want.every((w) => (at = t.indexOf(w, at)) >= 0), t);
} };
const show = (v: unknown) => JSON.stringify(v);
const count = (s: string, x: string) => s.split(x).length - 1;

type P = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<P>;
const THROUGH = new Set<unknown>([Tip, AnimatePresence]);
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
/** The views called as plain functions (Tip passes through): the detail's focus refs get a plain box, its effect never runs here. */
const call = (e: El): ReactNode => {
  const prev = internals.H;
  internals.H = { useRef: (v: unknown) => ({ current: v }), useEffect: () => {} };
  try { return (e.type as (p: P) => ReactNode)(e.props); } finally { internals.H = prev; }
};
const callable = (e: El) => typeof e.type === "function" && !THROUGH.has(e.type);
/** Host elements and motion buttons, views called through; a `keep` type is listed uncalled. */
function hosts(node: ReactNode, keep: ReadonlySet<unknown> = new Set()): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) return n.forEach((c) => walk(c as ReactNode));
    if (!isValidElement<P>(n) || n.type === ChemText) return;
    if (keep.has(n.type)) return void out.push(n);
    if (callable(n)) return walk(call(n));
    if (typeof n.type === "string" || n.type === motion.button) out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}
const textOf = (n: ReactNode): string => Array.isArray(n) ? n.map((c) => textOf(c as ReactNode)).join("") : typeof n === "string" || typeof n === "number" ? String(n)
  : !isValidElement<P>(n) ? "" : n.type === ChemText ? String(n.props.text) : callable(n) ? textOf(call(n)) : textOf(n.props.children);
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => void calls.push(`${name}(${a.map(show).join(",")})`);
const isButton = (e: El) => e.type === "button" || e.type === motion.button;
const buttons = (t: ReactNode) => show(hosts(t).filter(isButton).map((e) => textOf(e).trim()));
/** Presses the `nth` button reading `label`: what its handler recorded. */
const presses = (rows: [ReactNode, string, number, string][]) => { for (const [t, l, n, want] of rows) {
  calls.length = 0;
  const b = hosts(t).filter((e) => isButton(e) && textOf(e).trim() === l)[n];
  (b?.props.onClick as (() => void) | undefined)?.();
  const got = b ? calls.join(" ") : "<no button>";
  check(`„${l}“${n ? ` #${n + 1}` : ""} → ${want}`, got === want, got);
} };
const tr = (target: string, id: string, action: string) => `track(${show({ target, id, action })})`;
const en = { language: "english" };

// fixtures (M5 Statistik II); a revision on day d of November 2026 (the start of that Berlin day)
const src = (page: number | null, o: Partial<SourceRef> = {}): SourceRef => ({ lectureId: "L2", lectureNo: 2, lectureTitle: "Streuung", moduleCode: "M5", moduleName: "Statistik II",
  sourceId: "S1", page, anchor: null, anchorKind: "text", ...o });
const mem = (state: LV.MemoryStateView["state"], o: Partial<LV.MemoryStateView> = {}): LV.MemoryStateView => ({ state, nextDue: "2026-11-12", recallNow: 0.82, lastReviewed: null, lapses: 0, ...o });
const line = (text: string, page: number, id: string) => ({ text, pages: [page], factIds: [id] });
const dial = (o: Partial<LV.DepthStateView> = {}): LV.DepthStateView => ({ current: 1, target: 3, passes: 1, need: 2, frozen: false, waiting: false, route: null, ...o });
const rv = (rev: number, d: number, reason: LV.ConceptDetailView["revisions"][number]["reason"], lectureNo: number | null = null, newFacts = 0) =>
  ({ rev, at: new Date(Date.UTC(2026, 10, d - 1, 23)).toISOString(), reason, lectureNo, newFacts, conflict: null });
const concept = (o: Partial<LV.ConceptDetailView> = {}): LV.ConceptDetailView => ({ id: "C1", name: "Varianz", kind: "Definition", isKern: true, muted: false, dueToday: false,
  facets: [{ key: "definition", lines: [line("Quadratmittel", 12, "F1")] }, { key: "properties", lines: [line("≥ 0", 13, "F2"), line("Einheit²", 14, "F3")] }, { key: "example", lines: [] }],
  partners: [{ conceptId: "C9", name: "SD", moduleCode: "M5", moduleName: "Statistik II", lectureNo: 2, feature: "Wurzel" },
    { conceptId: "C8", name: "IQR", moduleCode: "S:statistik-i", moduleName: "Statistik I", lectureNo: 1, feature: " " }],
  revisions: [rv(2, 12, "merge", 7, 2), rv(1, 2, "build")], cardRev: 2, memory: mem("secure"), depth: dial(), legacyCard: null, ...o });
const fact = (id: string, o: Partial<LV.FactView> = {}): LV.FactView => ({ id, conceptId: "C1", text: "Varianz ≥ 0.", tier: 1, source: src(13), verified: "verified", muted: false, dueToday: false, memory: mem("secure"), ...o });
const card = (o: Partial<ConceptCardViewProps> = {}) => h(ConceptCardView, { concept: concept(), language: "german", revealed: false, onReveal: rec("reveal"), onTrack: rec("track"),
  capBlocked: null, lectureId: "L2", sourceId: "S1", sources: new Map([["F1", src(12)], ["F2", src(13, { sourceId: "S2" })], ["F3", src(14, { anchorKind: "image" })]]), ...o });
const DIAL = ["Tiefe Erklären : bestanden Abgrenzen : in Arbeit Fall : offen, Ziel Ziel: Fall · 1/2 bestanden", "Depth Explain : passed Contrast : in progress Case : open, target Target: Case · 1/2 passed"];
const BODY = [`Definition Quadratmittel S. 12 Merkmale ≥ 0 S. 13 Einheit² S. 14 aus Bild gelesen Beispiel nicht auf den Folien Verwechslungsgefahr SD (M5 · VL 2) — Unterschied: Wurzel IQR (Statistik I · VL 1) `
  + `Verlauf Rev. 2 · 12.11. · ergänzt durch VL 7 · 2 neue Fakten Rev. 1 · 02.11. · erstellt Gedächtnis: sitzt · nächste Wiederholung Do 12.11. ${DIAL[0]} Aus dem Kern nehmen Nicht mehr abfragen`,
`Definition Quadratmittel p. 12 Features ≥ 0 p. 13 Einheit² p. 14 read from an image Example not on the slides Easily confused with SD (M5 · lecture 2) — Difference: Wurzel IQR (Statistik I · lecture 1) `
  + `History Rev 2 · 12 Nov · extended by lecture 7 · 2 new facts Rev 1 · 2 Nov · created Memory: secure · next review Thu 12 Nov ${DIAL[1]} Remove from core Stop asking`];

// §1 the typed card: texts, veil, cap line, building, legacy, taps
console.log("§1 typed card");
{
  const CAP = ["Schon 4 Kernkonzepte in dieser Vorlesung — nimm erst eins heraus.", "Already 4 core concepts in this lecture — remove one first."];
  const due = card({ concept: concept({ dueToday: true }) }), dueM = M(due);
  texts([["Kern", card(), `Varianz Definition Kern ${BODY[0]}`], ["…EN", card(en), `Varianz Definition Core ${BODY[1]}`],
    ["capBlocked", card({ capBlocked: 4 }), `Varianz Definition Kern ${BODY[0]} ${CAP[0]}`], ["…EN", card({ ...en, capBlocked: 4 }), `Varianz Definition Core ${BODY[1]} ${CAP[1]}`],
    ["due: the veil line", due, `Varianz Definition Kern Heute fällig — erst abrufen, dann nachsehen. Trotzdem zeigen ${BODY[0]}`],
    ["…EN", card({ ...en, concept: concept({ dueToday: true }) }), `Varianz Definition Core Due today — recall first, then look. Show anyway ${BODY[1]}`],
    ["building: the line only", card({ concept: concept({ building: true, dueToday: true }) }), "Varianz Definition Kern Karte noch nicht gebaut"],
    ["…EN", card({ ...en, concept: concept({ building: true }) }), "Varianz Definition Core Card not built yet"],
    ["„deutsch“ = German: a legacy card (v1 fields, note), other revisions, a resting memory, no dial at depth 0 off the Kern, „Einplanen“ + tip",
      card({ language: "deutsch", concept: concept({ isKern: false, partners: [], memory: mem("dormant", { nextDue: null, recallNow: null }), depth: dial({ current: 0 }),
        legacyCard: { v: 1, definition: "Mittel der Abweichungsquadrate.", keyPoints: ["≥ 0"], evidence: ["Folie 12"], workedExample: "", examRelevance: "", plans: ["Abrufen", "", "", "", ""], avoid: "" },
        revisions: [rv(4, 12, "fix"), rv(3, 11, "appeal"), rv(2, 10, "merge", null, 1), rv(1, 9, "backfill")] }) }),
      "Varianz Definition Mittel der Abweichungsquadrate. ≥ 0 Beleg Folie 12 Plan je Stufe Stufe 1: Abrufen Karte wird beim Nachbauen typisiert Verlauf Rev. 4 · 12.11. · korrigiert "
      + "Rev. 3 · 11.11. · nach Einspruch korrigiert Rev. 2 · 10.11. · ergänzt · 1 neuer Fakt Rev. 1 · 09.11. · erstellt Gedächtnis: ruht Einplanen Auch in die Tiefe üben — Erklären, Abgrenzen, Fall. Nicht mehr abfragen"]]);
  has([["…EN", card({ ...en, concept: concept({ isKern: false, legacyCard: { v: 1, definition: "x", keyPoints: [], evidence: ["Folie 12"], workedExample: "", examRelevance: "", plans: ["", "", "", "", ""], avoid: "" },
    revisions: [rv(3, 12, "repair"), rv(2, 11, "appeal"), rv(1, 10, "merge", null, 1)] }) }), ["Evidence Folie 12", "Card gets typed when rebuilt", "Rev 3 · 12 Nov · corrected Rev 2 · 11 Nov · corrected after an appeal",
    "Rev 1 · 10 Nov · extended · 1 new fact", "Schedule Practise in depth too — explain, contrast, case. Stop asking"]]]);
  check("the veil: facets and partners blurred, hidden, inert (not the rest); none revealed, not due or building",
    count(dueM, "<div class=\"blur-[6px] select-none\" aria-hidden=\"true\" inert=\"\">") === 2 && /inert=""><p[^>]*>Verwechslungsgefahr/.test(dueM) && !/blur-[^<]*<p[^>]*>Verlauf/.test(dueM)
    && !M(card()).includes("blur-") && !M(card({ concept: concept({ dueToday: true }), revealed: true })).includes("blur-") && !M(card({ concept: concept({ dueToday: true, building: true }) })).includes("blur-"));
  const cm = M(card());
  check("page chips: a cited fact's file, else the first source; named „S. n — Folie öffnen“; 3 of 4 dots; no „S:“", !cm.includes("S:stat") && cm.includes("href=\"/api/concepts/source/L2?source=S1#page=12\" "
    + "target=\"_blank\" rel=\"noopener\" aria-label=\"S. 12 — Folie öffnen\"") && cm.includes("?source=S2#page=13") && cm.includes("?source=S1#page=14") && M(card({ sources: undefined })).includes("?source=S1#page=13")
    && count(cm, "rounded-full bg-ink-600") === 3 && count(cm, "rounded-full border border-ink-300") === 1 && cm.includes("aria-label=\"Abruf jetzt ≈ 82 %\""));
  check("taps: none while building; muted only „Wieder abfragen“; a reached depth's dial off the Kern", buttons(card({ concept: concept({ building: true }) })) === "[]"
    && buttons(card({ concept: concept({ muted: true }) })) === show(["Wieder abfragen"]) && T(card({ concept: concept({ isKern: false, depth: dial({ current: 2 }) }) })).includes("Tiefe Erklären"));
  // „Video erstellen“ (owner 2026-11-25): one NotebookLM video of this concept, his press — only given the press and no video
  const nb = { id: "N1", kind: "video" as const, lectureId: "L2", conceptId: "C1", title: "Varianz — VL 2", status: "ready" as const, url: "https://notebooklm.google.com/notebook/nb-1",
    error: null, deferredUntil: null, sourceCount: 1, updatedAt: "" };
  const mk = card({ onMakeVideo: rec("make") });
  check("„Video erstellen“ in the header line, key `video:C1`; none without the press, beside a video (its chip instead) or while building; busy: aria-busy",
    T(mk).includes("Varianz Definition Kern Video erstellen") && M(mk).includes('data-tap="video:C1"') && !T(card()).includes("Video erstellen")
    && T(card({ onMakeVideo: rec("make"), video: nb })).includes("Video") && !T(card({ onMakeVideo: rec("make"), video: nb })).includes("Video erstellen")
    && !T(card({ onMakeVideo: rec("make"), concept: concept({ building: true }) })).includes("Video erstellen")
    && M(card({ onMakeVideo: rec("make"), makeBusy: true })).includes('aria-busy="true"'), T(mk).slice(0, 80));
  presses([[card(), "Aus dem Kern nehmen", 0, tr("concept", "C1", "unplan")], [card(), "Nicht mehr abfragen", 0, tr("concept", "C1", "mute")],
    [card({ concept: concept({ id: "C2", isKern: false }) }), "Einplanen", 0, tr("concept", "C2", "plan")], [card({ concept: concept({ muted: true }) }), "Wieder abfragen", 0, tr("concept", "C1", "unmute")],
    [due, "Trotzdem zeigen", 0, "reveal(\"C1\")"]]);
}

// §2 facts by concept: tier chip, memory dot, source line, lists, mute taps, veil per concept
console.log("§2 facts");
{
  const set: LV.FactSetView = { id: "S7", conceptId: "C1", name: "Streuungsmaße", ordered: true, tier: 2, members: [{ text: "Spannweite", source: src(15) }, { text: "IQR", source: src(16, { anchorKind: "image" }) }],
    muted: false, dueToday: true, memory: mem("learning") };
  const facts = [fact("F1"), fact("F4", { dueToday: true, memory: mem("lapsed"), source: src(18, { anchorKind: "image" }), text: "s² = 4." }),
    fact("F2", { conceptId: "C2", tier: 3, verified: "unverified", memory: mem("new"), text: "R = 7." }), fact("F5", { conceptId: "C2", tier: 2, muted: true, memory: mem("dormant"), text: "R ≥ 0." }),
    fact("F3", { conceptId: "CX", verified: "figure_pending", text: "x̄ = 3.", source: src(17, { anchorKind: "figure" }) })];
  const list = (o: Partial<ConceptFactListProps> = {}) => h(ConceptFactList, { facts, sets: [set], concepts: [concept(), concept({ id: "C2", name: "Spannweite" })], language: "german",
    revealed: new Set<string>(), onReveal: rec("reveal"), onTrack: rec("track"), ...o });
  const S13 = "Folie 13 · M5 · VL 2 Streuung Folie öffnen", T3 = TIER_LABEL.T3;
  texts([["by concept, Kern first; a lone fact's concept last", list(), "neu lernt sitzt zuletzt falsch ruht Varianz Heute fällig — erst abrufen, dann nachsehen. Trotzdem zeigen "
    + `Gedächtnis: sitzt Varianz ≥ 0. T1 : Kern der Vorlesung ${S13} Nicht mehr abfragen Gedächtnis: zuletzt falsch s² = 4. T1 : Kern der Vorlesung Folie 18 · M5 · VL 2 Streuung `
    + "Folie öffnen aus Bild gelesen · S. 18 Nicht mehr abfragen Gedächtnis: lernt Streuungsmaße · in Reihenfolge T2 : wichtig Spannweite S. 15 IQR S. 16 aus Bild gelesen Nicht mehr abfragen "
    + `Spannweite Gedächtnis: neu R = 7. T3 : ${T3.de} ungeprüft — noch nicht abgefragt ${S13} Nicht mehr abfragen Gedächtnis: ruht R ≥ 0. T2 : wichtig ${S13} Wieder abfragen `
    + "Ohne Konzept Gedächtnis: sitzt x̄ = 3. T1 : Kern der Vorlesung Abbildungs-Fakt — wartet auf dein „Stimmt“ Abbildung auf Folie 17 · M5 · VL 2 Streuung Folie öffnen Nicht mehr abfragen"],
  ["empty", list({ facts: [], sets: [] }), "Noch keine Fakten."]]);
  has([["…EN", list(en), ["new learning secure missed last time dormant Varianz Due today — recall first, then look. Show anyway Memory: secure Varianz ≥ 0. T1 : core of the lecture Slide 13",
    "Stop asking", "read from an image · p. 18", "Streuungsmaße · in order T2 : important Spannweite p. 15 IQR p. 16 read from an image", `T3 : ${T3.en} unverified — not asked yet`,
    "Ask again Without a concept", "Figure fact — waits for your “correct”"]]]);
  const lm = M(list()), shown = M(list({ revealed: new Set(["C1"]) }));
  check("a due list alone veils its concept; a muted fact greyed", T(list({ facts: [fact("F1")] })).includes("Heute fällig")
    && lm.includes("text-ink-400 \">R ≥ 0.") && lm.includes("text-ink-900 \">Varianz ≥ 0."));
  check("the tiers' tip; due words veiled — a fact's and a list's members — until its concept is revealed (the marks by state: tests/test-concept-library-marks.ts)",
    count(lm, "blur-[6px] select-none") === 2
    && lm.includes("blur-[6px] select-none\" aria-hidden=\"true\">s² = 4") && /list-decimal[^"]*blur-\[6px\] select-none" aria-hidden="true" inert="">/.test(lm) && !shown.includes("blur-")
    && !T(list({ revealed: new Set(["C1"]) })).includes("Heute fällig")
    && hosts(list(), new Set([Tip])).filter((e) => e.props.label === `T1: Kern der Vorlesung · T2: wichtig · T3: ${T3.de}`).length === 6);
  check("a concept still building: its facts and lists without a tap", buttons(list({ concepts: [concept({ building: true })], facts: [fact("F1")], sets: [{ ...set, dueToday: false }] })) === "[]");
  presses([[list(), "Nicht mehr abfragen", 0, tr("fact", "F1", "mute")], [list(), "Nicht mehr abfragen", 2, tr("set", "S7", "mute")], [list(), "Wieder abfragen", 0, tr("fact", "F5", "unmute")],
    [list({ sets: [{ ...set, muted: true }] }), "Wieder abfragen", 0, tr("set", "S7", "unmute")], [list(), "Trotzdem zeigen", 0, "reveal(\"C1\")"]]);
}

// §3 the lecture detail: the overview (conflicts, Kern line, argument, hints, coverage, what he studies), figures, tabs, routing
console.log("§3 lecture detail");
{
  const SIDES = [{ factId: "F5", lectureId: "L2", lectureNo: 2, sourceId: "S1", page: 7, anchor: "n = 30" }, { factId: "F6", lectureId: "L1", lectureNo: 1, sourceId: "S1", page: 21, anchor: "n = 40" }];
  const CONFLICT = { id: "F5", moduleCode: "M5", lectureId: "L2", lectureNo: 2, subject: "n", sides: SIDES };
  const STEPS = ["phenomenon", "theory", "study", "method", "application", "question", "position", "argument", "objection", "conclusion"] as const;
  const detail = (o: Partial<LV.LectureDetailView> = {}): LV.LectureDetailView => ({ id: "L2", sourceId: "S1", argument: STEPS.map((step, i) => ({ step, text: `s${i}`, pages: i ? [] : [3] })),
    examHints: [{ quote: "Kommt dran.", page: 12, sourceId: "S2" }], coverage: { verifiedFacts: 14, droppedFacts: 2, textlessPages: 1, contentPages: 18, coveredPages: 15, figurePages: 2 },
    studied: { topics: [{ lectureId: "L2", title: "Streuung", t1: 9, t2: 5, t3: 2, units: 6, studiedUnits: 5, sets: 1, setMembers: 3 }], t1UnitsWithout: ["VK"], studiedFacts: 14,
      rows: { T1: { fact: 9, set: 1, core: 1, procedure: 0, slots: 11 }, T2: { fact: 5, set: 0, core: 0, procedure: 0, slots: 5 } } },
    concepts: [concept(), concept({ id: "C2", name: "Spannweite", isKern: false })], sets: [], facts: [fact("F1"), fact("F8", { dueToday: true, source: src(16, { anchorKind: "image", sourceId: "S3" }) })],
    figures: [{ factId: "F7", page: 15, text: "Median oben.", confirmed: null }, { factId: "F8", page: 16, text: "Box 4–9.", confirmed: null, anchorKind: "image" }], conflicts: [CONFLICT], ...o });
  const view = (o: Partial<LV.LectureDetailView> = {}, segment: LV.LectureSegment = "overview", x: Partial<ConceptLectureDetailProps> = {}) => h(ConceptLectureDetail, {
    detail: detail(o), language: "german", segment, onSegment: rec("segment"), revealed: new Set<string>(), onReveal: rec("reveal"), onTrack: rec("track"), capBlocked: {}, ...x });
  const bare = (c: Partial<LV.LectureDetailView["coverage"]> = {}, o: Partial<LV.LectureDetailView> = {}): Partial<LV.LectureDetailView> => ({ argument: [], examHints: [], conflicts: [],
    concepts: [], coverage: { verifiedFacts: 0, droppedFacts: 0, textlessPages: 0, contentPages: 0, coveredPages: 0, figurePages: 0, ...c }, ...o });
  const lone = (language = "german") => view({ conflicts: [{ ...CONFLICT, sides: [SIDES[1]] }] }, "overview", { language });
  const TABS = ["Überblick Konzepte Fakten Abbildungen", "Overview Concepts Facts Figures"];
  const OV = ["Kern (1): Varianz — tippen zum Tauschen Phänomen s0 S. 3 Theorie s1 Studie s2 Methode s3 Anwendung s4 Frage s5 Position s6 Argument s7 Einwand s8 Schluss s9 Klausurhinweise "
    + "„Kommt dran.“ S. 12 14 Fakten geprüft · 2 verworfen · 1 Seite ohne Text Folien abgedeckt 15/18 Was du lernst Streuung: 9 T1 · 5 T2 · 5 von 6 Einheiten mit gelerntem Fakt Ohne gelernten Fakt: VK",
  "Core (1): Varianz — tap to swap Phenomenon s0 p. 3 Theory s1 Study s2 Method s3 Application s4 Question s5 Position s6 Argument s7 Objection s8 Conclusion s9 Exam hints “Kommt dran.” p. 12 "
    + "14 facts verified · 2 dropped · 1 page without text Slides covered 15/18 What you study Streuung: 9 T1 · 5 T2 · 5 of 6 units with a studied fact No studied fact: VK"];
  const SIDE = [["S. 7: „n = 30“ Folie öffnen", "VL 1 · S. 21: „n = 40“ Folie öffnen"], ["p. 7: “n = 30” Open slide", "Lecture 1 · p. 21: “n = 40” Open slide"]];
  const FIG = [`${TABS[0]} Abbildungs-Fakt — stimmt das mit Folie 15? Median oben. Stimmt Stimmt nicht Folie öffnen Aus einem Bild gelesen — stimmt das mit Folie 16? `,
    `${TABS[1]} Figure fact — does this match slide 15? Median oben. Correct Not correct Open slide Read from an image — does this match slide 16? `];
  const shown = { revealed: new Set(["C1"]) };
  texts([["overview: conflicts first, the Kern line, the argument, hints, coverage, what he studies", view(), `${TABS[0]} Welche Angabe gilt? n ${SIDE[0][0]} Diese gilt ${SIDE[0][1]} Diese gilt ${OV[0]}`],
    ["…EN", view({}, "overview", en), `${TABS[1]} Which statement holds? n ${SIDE[1][0]} This one holds ${SIDE[1][1]} This one holds ${OV[1]}`],
    ["a lone side", lone(), `${TABS[0]} Diese Angabe widersprach einer anderen Folie — gilt sie? n ${SIDE[0][1]} Gilt ${OV[0]}`],
    ["…EN", lone("english"), `${TABS[1]} This statement contradicted another slide — does it hold? n ${SIDE[1][1]} It holds ${OV[1]}`],
    ["figures: figure vs picture; a due one veiled with its answers", view({}, "figures"), `${FIG[0]}Heute fällig — erst abrufen, dann nachsehen. Trotzdem zeigen Box 4–9. Folie öffnen`],
    ["…EN", view({}, "figures", en), `${FIG[1]}Due today — recall first, then look. Show anyway Box 4–9. Open slide`],
    ["…revealed: its answers back", view({}, "figures", shown), `${FIG[0]}Box 4–9. Stimmt Stimmt nicht Folie öffnen`],
    ["no figures: no tab, the overview instead; nothing to show", view(bare({ textlessPages: 3 }, { studied: null, figures: [] }), "figures"),
      "Überblick Konzepte Fakten Für diese Vorlesung gibt es noch keinen Überblick."],
    ["coverage without content pages: no „Folien abgedeckt“", view(bare({ verifiedFacts: 1 }, { studied: { ...detail().studied!, topics: [], t1UnitsWithout: [] } })), `${TABS[0]} 1 Fakt geprüft`],
    ["what he studies alone", view(bare()), `${TABS[0]} ${OV[0].slice(OV[0].indexOf("Was du"))}`]]);
  check("his topic stands out among its upload's", M(view()).includes("<li class=\"text-ink-900\">Streuung: 9 T1") && M(view({ id: "L9" })).includes("<li>Streuung: 9 T1"));
  const om = M(view()), fm = M(view({}, "figures")), href = (p: string) => `href="/api/concepts/source/${p}"`;
  check("a clay box, sides side by side from sm; a lone side alone; page links: the argument's, a hint's, each side's, a figure's or picture's own file",
    /grade-fail-border[^"]*"><p[^>]*>Welche Angabe gilt\?<\/p>.*sm:grid-cols-2/.test(om) && !M(lone()).includes("sm:grid-cols-2") && om.includes(href("L2?source=S1#page=3"))
    && om.includes(href("L2?source=S2#page=12")) && om.includes(href("L1?source=S1#page=21")) && fm.includes(href("L2?source=S1#page=15")) && fm.includes(href("L2?source=S3#page=16"))
    && /blur-\[6px\] select-none" aria-hidden="true">Box/.test(fm) && /aria-selected="true"[^>]*>Überblick/.test(M(view({ figures: [] }, "figures"))));
  has([["Konzepte: a typed card each; the cap line on the refused one only", view({}, "concepts", { capBlocked: { C2: 4 } }), ["Varianz Definition Kern", "Aus dem Kern nehmen Nicht mehr abfragen Spannweite",
    "Einplanen", "Nicht mehr abfragen Schon 4 Kernkonzepte in dieser Vorlesung"]], ["Fakten: the list", view({}, "facts"), [`${TABS[0]} neu lernt sitzt`, "Varianz ≥ 0."]]]);
  check("…once", count(T(view({}, "concepts", { capBlocked: { C2: 4 } })), "Schon 4") === 1);
  presses([[view(), "Diese gilt", 0, tr("fact", "F5", "conflict_keep")], [view(), "Diese gilt", 1, tr("fact", "F6", "conflict_keep")], [lone(), "Gilt", 0, tr("fact", "F6", "conflict_keep")],
    [lone("english"), "It holds", 0, tr("fact", "F6", "conflict_keep")], [view({}, "figures"), "Stimmt", 0, tr("fact", "F7", "figure_ok")], [view({}, "figures"), "Stimmt nicht", 0, tr("fact", "F7", "figure_wrong")],
    [view({}, "figures", shown), "Stimmt", 1, tr("fact", "F8", "image_ok")], [view({}, "figures", shown), "Stimmt nicht", 1, tr("fact", "F8", "image_wrong")], [view({}, "figures"), "Trotzdem zeigen", 0, "reveal(\"C1\")"],
    [view(), "Fakten", 0, "segment(\"facts\")"], [view(), "Kern (1): Varianz — tippen zum Tauschen", 0, "segment(\"concepts\")"]]);
  check("veiled: the picture's answers held back", buttons(view({}, "figures")) === show([...TABS[0].split(" "), "Stimmt", "Stimmt nicht", "Trotzdem zeigen"]), buttons(view({}, "figures")));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptlibrary (library views 1/2): all checks passed");
