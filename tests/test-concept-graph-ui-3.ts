// @suite conceptgraphdb
// Konzept-Lernen team engine P15 visual check (2026-10-14), each finding with its counter-case: §1 [VIS15-1] counts and summary name
// „Verknüpfungsfragen“ apart · §2 [VIS15-2] a decided merge line's focus (`ConceptDayTaps.tsx › mergeLineHomes`, the effect by hand
// on fakes) · §3 [VIS15-3] a graph row's direction and words · §4 [VIS15-4] another lecture's fact names it (chips, list members,
// conflict box, figures) · §5 [VIS15-5] no card revision without a concept. react-dom/server, a faked hook dispatcher, no DOM or
// request; statistics only. Server sides: tests/test-concept-graph-db-11.ts; the desk's heading: tests/test-concept-ui-day-3.ts.
import * as React from "react";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptCardView, ConceptPageChip } from "../src/components/concepts/ConceptCardView";
import { countsText } from "../src/components/concepts/ConceptDayRunden";
import { ConceptDayTaps, mergeLineHomes } from "../src/components/concepts/ConceptDayTaps";
import { ConceptDeepResult } from "../src/components/concepts/ConceptDeepResult";
import { ConceptFactList } from "../src/components/concepts/ConceptFactList";
import { ConceptGraphSection, SYMMETRIC_TYPES, edgeWords } from "../src/components/concepts/ConceptGraph";
import { ConceptLectureDetail, type ConceptLectureDetailProps } from "../src/components/concepts/ConceptLectureDetail";
import { ConceptRundeSummary, gradedLine } from "../src/components/concepts/ConceptRundeSummary";
import { ConceptAppealForm } from "../src/components/concepts/ConceptTrust";
import type { UseConceptGraphResult } from "../src/hooks/useConceptGraph";
import { EDGE_TYPES, type EdgeType } from "../src/lib/concepts/concept-facts";
import { SYMMETRIC_EDGE_TYPES } from "../src/lib/concepts/concept-graph";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import type { ConceptDetailView, EdgeView, LectureDetailView, LectureSegment, NodeRef } from "../src/lib/concepts/library-views";
import type { AttemptActions } from "../src/lib/concepts/runde-state";
import type { AttemptView, ConceptDayView, DeepGradeView, MergeTapView, RundeSummary, RundeView, SourceRef } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v);
const noop = () => {};
const vis = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const M = (n: ReactElement) => renderToStaticMarkup(n);
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function callWith<T>(H: Record<string, unknown>, fn: () => T): T { const prev = internals.H; internals.H = H; try { return fn(); } finally { internals.H = prev; } }

console.log("§1 [VIS15-1] counts and the summary: a Verknüpfungsfrage is never a Tiefenfrage");
{
  const C = (o: Partial<RundeSummary["counts"]>): RundeSummary["counts"] => ({ quick: 0, deep: 0, set: 0, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0, ...o });
  check("M26's Runde: its integration item reads „1 Verknüpfungsfrage“ / „1 connection item“ (it read „1 Tiefenfrage“)",
    countsText(C({ integration: 1 }), true) === "1 Verknüpfungsfrage" && countsText(C({ integration: 1 }), false) === "1 connection item");
  check("…its own part after deep, plural",
    countsText(C({ quick: 4, closed: 1, deep: 2, integration: 2, set: 1, procedure: 1, retry: 1 }), true) === "5 Karten · 2 Tiefenfragen · 2 Verknüpfungsfragen · 1 Aufzählung · 1 Rechenaufgabe · 1 Nachfassen"
    && countsText(C({ quick: 4, closed: 1, deep: 2, integration: 2, set: 1, procedure: 1, retry: 1 }), false) === "5 cards · 2 deep questions · 2 connection items · 1 list · 1 calculation · 1 retry");
  check("counter-case: deep stays deep, no integration part without one", countsText(C({ deep: 1 }), true) === "1 Tiefenfrage" && countsText(C({ deep: 3, quick: 2 }), false) === "2 cards · 3 deep questions"
    && !countsText(C({ deep: 3, quick: 2, set: 1 }), true).includes("Verknüpf"));
  const S = (o: Partial<NonNullable<RundeView["summary"]>>) => ({ deepGraded: 0, deepPending: 0, ...o });
  check("the summary: „1 Verknüpfungsfrage bewertet“ / „1 connection item graded“ (it read „1 Tiefenfrage bewertet“)",
    gradedLine(S({ integrationGraded: 1, integrationPending: 0 }), true) === "1 Verknüpfungsfrage bewertet" && gradedLine(S({ integrationGraded: 1, integrationPending: 0 }), false) === "1 connection item graded");
  // both kinds graded or in work, nothing graded yet: each part names its kinds (VIS15-1's review, VISREV-3) — tests/test-concept-graph-ui-4.ts §1
  check("counter-case: without integration counts the line as before (Appendix A), nothing at all → none",
    gradedLine(S({ deepGraded: 4, deepPending: 1 }), true) === "4 Tiefenfragen bewertet · 1 in Arbeit" && gradedLine(S({ deepGraded: 1 }), false) === "1 deep question graded"
    && gradedLine(S({ deepPending: 2 }), false) === "0 deep questions graded · 2 in progress" && gradedLine(S({}), true) === null);
  const actions = { override: async () => {}, regrade: async () => {}, appeal: async () => {}, report: async () => {}, openTrust: noop, closeTrust: noop } as AttemptActions;
  const runde = (summary: NonNullable<RundeView["summary"]>): RundeView => ({ id: "ru-26", key: "k-m26", mode: "study", moduleCode: "M26", moduleName: "Deskriptive Statistik",
    serverNow: "2026-10-17T09:20:00.000Z", startedAt: "2026-10-17T09:05:00.000Z", endsAt: null, predicted: null, items: [], queue: [], attempts: [], pending: 0, gradingDelayed: false,
    summary, mockResult: null });
  const sum = (s: Partial<NonNullable<RundeView["summary"]>>) => vis(M(h(ConceptRundeSummary, { runde: runde({ minutes: 8, firstTry: 1, total: 1, relearned: 0, deepGraded: 0, deepPending: 0,
    ungraded: 0, sure: { n: 0, right: 0 }, next: null, ...s }), language: "german", actions, trust: null, openResultId: null, onOpenResult: noop, onNextRunde: noop, onBackToDay: noop })));
  const linked = sum({ integrationGraded: 1, integrationPending: 0 });
  check("„Runde fertig“ renders it: „1 Verknüpfungsfrage bewertet“, no Tiefenfrage; counter: a deep one still „1 Tiefenfrage bewertet“",
    linked.includes("1 Verknüpfungsfrage bewertet") && !linked.includes("Tiefenfrage") && sum({ deepGraded: 1 }).includes("1 Tiefenfrage bewertet"), linked);
}

console.log("§2 [VIS15-2] a decided merge line's focus: a merge line shown before the tap, never a line its result put there");
{
  check("mergeLineHomes: the lines after it in their order, then before it, the nearest first",
    js(mergeLineHomes("E2", ["E1", "E2", "E3", "E4"])) === js(["E3", "E4", "E1"]) && js(mergeLineHomes("E3", ["E1", "E2", "E3"])) === js(["E2", "E1"])
    && js(mergeLineHomes("E1", ["E1"])) === "[]" && js(mergeLineHomes("E9", ["E1", "E2"])) === js(["E1", "E2"]));
  type Taps = ConceptDayView["taps"];
  const mt = (proposalId: string, a: string, b: string): MergeTapView => ({ proposalId, a, b, lectureA: 2, lectureB: 3, moduleCode: "M26", moduleKey: "1|Deskriptive Statistik", moduleName: "Deskriptive Statistik" });
  const E = { E1: mt("E1", "Standardabweichung", "Streuung (SD)"), E2: mt("E2", "Varianz", "Stichprobenvarianz"), E3: mt("E3", "Median", "Zentralwert"), E9: mt("E9", "Spannweite", "Range") };
  // the merge's own result: a conflict line (VL 2, S. 2 / VL 3, S. 2) the day lists before the merge lines
  const CONFLICT = { id: "F5", moduleCode: "M26", lectureId: "L2", lectureNo: 2, subject: "Standardabweichung", sides: [
    { factId: "F5", lectureId: "L2", lectureNo: 2, sourceId: "S2", page: 2, anchor: "Formel: Wurzel der Varianz" },
    { factId: "F8", lectureId: "L2", slideLectureId: "L3", lectureNo: 3, sourceId: "S3", page: 2, anchor: "Formel: mittlere Abweichung" }] };
  const props = (t: Partial<Taps>) => ({ taps: { figures: [], merges: [], kern: [], conflicts: [], ...t } as Taps, language: "german", onTap: noop });
  type Fake = { key: string; tagName: string; focus?: () => void };
  /** Where the focus is after the effect: `rec` the line he decided and the lines shown at his tap, `now` the day read anew. */
  const homed = (rec: { id: string; shown: string[] } | null, now: Partial<Taps>, on = "body", listTakes = true): string => {
    const html = M(h(ConceptDayTaps, props(now)));
    const body: Fake = { key: "body", tagName: "BODY" }, doc = { body, activeElement: body as Fake };
    const el = (key: string, tagName: string, can = true): Fake => { const f: Fake = { key, tagName, focus: () => { if (can) doc.activeElement = f; } }; return f; };
    const list = html ? { ...el("list", "UL", listTakes), ownerDocument: doc,
      // a merge line's first button, as the markup has it; anything else is no merge line's
      querySelector: (sel: string) => { const m = /^\[data-merge-line="([^"]+)"\] button$/.exec(sel); return m && html.includes(`data-merge-line="${m[1]}"`) ? el(`merge:${m[1]}`, "BUTTON") : null; } } : null;
    if (on !== "body") doc.activeElement = { key: on, tagName: on === "main" ? "MAIN" : "BUTTON" };
    const box = { current: rec }, boxes: { current: unknown }[] = [{ current: list }, box], effects: (() => void)[] = [];
    callWith({ useRef: () => boxes.shift(), useEffect: (fn: () => void) => void effects.push(fn) }, () => ConceptDayTaps(props(now)));
    effects.forEach((fn) => fn());
    return `${doc.activeElement.key}${box.current ? " (kept)" : ""}`;
  };
  const shown = ["E1", "E2", "E3"];
  const cases: [string, string, string][] = [
    ["„Zusammenführen“ on E1, its result a conflict line above: the next merge line's first button, not the conflict's choice",
      homed({ id: "E1", shown }, { conflicts: [CONFLICT], merges: [E.E2, E.E3] }), "merge:E2"],
    ["…a proposal put first by the result (E9): passed over", homed({ id: "E1", shown }, { merges: [E.E9, E.E2, E.E3] }), "merge:E2"],
    ["the last line decided: the one before it", homed({ id: "E3", shown }, { conflicts: [CONFLICT], merges: [E.E1, E.E2] }), "merge:E2"],
    ["…the next one decided elsewhere meanwhile: the one after it", homed({ id: "E1", shown }, { merges: [E.E3] }), "merge:E3"],
    ["no merge line left, the list stands (the conflict line): the list itself", homed({ id: "E1", shown: ["E1"] }, { conflicts: [CONFLICT] }), "list"],
    ["…only a later proposal left: the list, never that line", homed({ id: "E1", shown: ["E1"] }, { conflicts: [CONFLICT], merges: [E.E9] }), "list"],
    ["no list at all: nothing here (ConceptDesk: its heading), the record dropped", homed({ id: "E1", shown: ["E1"] }, {}), "body"],
    ["a focus on <main> moves", homed({ id: "E1", shown }, { merges: [E.E2] }, "main"), "merge:E2"],
    ["counter-case: a focus he put elsewhere stays", homed({ id: "E1", shown }, { merges: [E.E2] }, "other"), "other"],
    ["counter-case: the line still shown (in flight, a refusal) keeps its control and the record", homed({ id: "E1", shown }, { conflicts: [CONFLICT], merges: [E.E1, E.E2] }), "body (kept)"],
    ["counter-case: no record (no merge line had the focus): nowhere", homed(null, { conflicts: [CONFLICT], merges: [E.E2] }), "body"]];
  const wrong = cases.filter(([, got, want]) => got !== want);
  check("the effect: the first merge line shown before the tap, else the list; only from the body or <main>", !wrong.length, wrong);
  // the record: a focus or a tap on a merge line keeps its id and the lines shown then; another control or a focus outside clears it
  class Nd {}
  (globalThis as { Node?: unknown }).Node = Nd;
  const box = { current: null as { id: string; shown: readonly string[] } | null }, refs = [{ current: null }, box];
  const ul = callWith({ useRef: () => refs.shift(), useEffect: noop }, () => ConceptDayTaps(props({ conflicts: [CONFLICT], merges: [E.E1, E.E2] }))) as ReactElement<Record<string, (e: unknown) => void>>;
  const inside = new Nd(), currentTarget = { contains: (x: unknown) => x === inside };
  const at = (line: string | null) => ({ target: { closest: (s: string) => (s === "[data-merge-line]" && line ? { getAttribute: () => line } : null) } });
  const got: unknown[] = [];
  for (const [name, e] of [["onFocus", at("E2")], ["onBlur", { relatedTarget: inside, currentTarget }], ["onClick", at("E1")], ["onFocus", at(null)], ["onClick", at("E1")],
    ["onBlur", { relatedTarget: new Nd(), currentTarget }]] as const) {
    ul.props[name](e);
    got.push(box.current && `${box.current.id}:${box.current.shown.join(",")}`);
  }
  delete (globalThis as { Node?: unknown }).Node;
  check("the record: focus and tap set it with the lines shown; a conflict's control or a focus outside clears it", js(got) === js(["E2:E1,E2", "E2:E1,E2", "E1:E1,E2", null, "E1:E1,E2", null]), got);
  const html = M(h(ConceptDayTaps, props({ conflicts: [CONFLICT], merges: [E.E1] })));
  check("markup: the list takes a programmatic focus only (tabindex -1), a merge line names its proposal; a conflict line none",
    /^<ul tabindex="-1" class="card-surface overflow-hidden outline-none">/.test(html) && /<li data-focus-home="" data-merge-line="E1"/.test(html)
    && (html.match(/data-merge-line=/g) ?? []).length === 1, html.slice(0, 120));
}

console.log("§3 [VIS15-3] graph rows: „↔“ only for a symmetric type, else „{from} → {to}“; words for a screen reader");
{
  check("SYMMETRIC_TYPES = concept-graph.ts › SYMMETRIC_EDGE_TYPES (CONFUSED_WITH, RIVAL_OF)", js([...SYMMETRIC_TYPES].sort()) === js([...SYMMETRIC_EDGE_TYPES].sort()));
  const N = (conceptId: string, name: string, moduleCode = "M5"): NodeRef => ({ conceptId, name, moduleCode, lectureNo: 2 });
  const SD = N("C1", "Standardabweichung"), VAR = N("C2", "Varianz"), ZGS = N("C3", "Zentraler Grenzwertsatz", "M4");
  const edges = EDGE_TYPES.map((type, i): EdgeView => ({ id: `R${i}`, type, from: type === "EXPLAINS" ? ZGS : SD, to: VAR, note: "", basis: "source", source: null }));
  const G = (es: EdgeView[]): UseConceptGraphResult => ({ view: { moduleCode: "M5", edges: es, proposals: [] }, loading: false, error: null, busy: new Set<string>(),
    merge: async () => {}, separate: async () => {}, removeEdge: async () => {}, reload: async () => {} });
  const rows = (es: EdgeView[], language = "german") => [...M(h(ConceptGraphSection, { moduleCode: "M5", language, base: "b", graph: G(es) }))
    .matchAll(/<p class="text-\[13px\] leading-snug text-ink-600 break-words"><span aria-hidden="true">([\s\S]*?)<\/span><span class="sr-only">([^<]*)<\/span><\/p>/g)].map((m) => [vis(m[1]), m[2]]);
  const shown = rows(edges), byType = new Map(EDGE_TYPES.map((t, i) => [t, shown.find(([, w]) => w === edgeWords(edges[i], "M5", true))]));
  const DE: Record<EdgeType, string> = {
    CONFUSED_WITH: "Standardabweichung ↔ Varianz|Standardabweichung und Varianz werden leicht verwechselt.",
    RIVAL_OF: "Standardabweichung ↔ Varianz|Standardabweichung und Varianz sind rivalisierende Theorien.",
    DEPENDS_ON: "Standardabweichung → Varianz|Standardabweichung baut auf Varianz auf.",
    SAME_AS: "Standardabweichung → Varianz|Standardabweichung ist dasselbe Konzept wie Varianz.",
    EXTENDS: "Standardabweichung → Varianz|Standardabweichung erweitert Varianz.",
    EVIDENCE_FOR: "+ Standardabweichung → Varianz|Standardabweichung spricht für Varianz.",
    EVIDENCE_AGAINST: "− Standardabweichung → Varianz|Standardabweichung spricht gegen Varianz.",
    EXPLAINS: "Zentraler Grenzwertsatz M4 → Varianz|Zentraler Grenzwertsatz (M4) erklärt Varianz.",
    USES_METHOD: "Standardabweichung → Varianz|Standardabweichung nutzt die Methode Varianz.",
  };
  const off = EDGE_TYPES.filter((t) => byType.get(t)?.join("|") !== DE[t]).map((t) => [t, byType.get(t)]);
  check("every type: its arrow (aria-hidden) and its words (sr-only) — „Standardabweichung → Varianz“, „… baut auf Varianz auf.“", shown.length === 9 && !off.length, off);
  const flipped = rows([{ ...edges[EDGE_TYPES.indexOf("DEPENDS_ON")], from: VAR, to: SD }]);
  check("the direction follows the edge (from → to): Varianz → Standardabweichung, „Varianz baut auf Standardabweichung auf.“",
    js(flipped) === js([["Varianz → Standardabweichung", "Varianz baut auf Standardabweichung auf."]]), flipped);
  check("counter-case: a symmetric row never shows „→“, a directed one never „↔“",
    shown.every(([s, w]) => (/verwechselt|rivalisierende/.test(w) ? s.includes("↔") && !s.includes("→") : s.includes("→") && !s.includes("↔"))));
  const en = rows(edges, "english").map(([, w]) => w);
  check("EN words", ["Standardabweichung builds on Varianz.", "Standardabweichung and Varianz are easily confused.", "Standardabweichung is evidence against Varianz.",
    "Zentraler Grenzwertsatz (M4) explains Varianz.", "Standardabweichung uses the method Varianz.", "Standardabweichung is the same concept as Varianz."].every((w) => en.includes(w)), en);
  check("words: a derived code never named, an unknown type only „hängen zusammen“",
    edgeWords({ type: "DEPENDS_ON", from: N("C9", "Spannweite", "S:statistik-i"), to: VAR }, "M5", true) === "Spannweite baut auf Varianz auf."
    && edgeWords({ type: "CONTRASTS" as EdgeType, from: SD, to: VAR }, "M5", true) === "Standardabweichung und Varianz hängen zusammen."
    && edgeWords({ type: "constructor" as EdgeType, from: SD, to: VAR }, "M5", false) === "Standardabweichung and Varianz are connected.");
}

console.log("§4 [VIS15-4] a fact of another lecture names it: „VL 3 · S. 2“");
{
  const src = (lectureId: string, lectureNo: number, page: number): SourceRef => ({ lectureId, lectureNo, lectureTitle: lectureNo === 2 ? "Streuungsmaße" : "Streuung II", moduleCode: "M26",
    moduleName: "Deskriptive Statistik", sourceId: `S-${lectureId}`, page, anchor: null, anchorKind: "text" });
  const chip = (o: { lectureNo?: number; language?: string } = {}) => M(h(ConceptPageChip, { href: "/api/concepts/source/L3?source=S-L3#page=2", page: 2, language: "german", ...o }));
  check("the chip: „VL 3 · S. 2“, named „VL 3 · S. 2 — Folie öffnen“; EN „lecture 3 · p. 2“",
    vis(chip({ lectureNo: 3 })) === "VL 3 · S. 2" && chip({ lectureNo: 3 }).includes('aria-label="VL 3 · S. 2 — Folie öffnen"')
    && vis(chip({ lectureNo: 3, language: "english" })) === "lecture 3 · p. 2" && chip({ lectureNo: 3, language: "english" }).includes('aria-label="lecture 3 · p. 2 — open the slide"'));
  check("counter-case: without a lecture (or 0) the chip as before, „S. 2“", vis(chip()) === "S. 2" && chip() === chip({ lectureNo: 0 }) && chip().includes('aria-label="S. 2 — Folie öffnen"'));
  const mem = { state: "new", nextDue: null, recallNow: null, lastReviewed: null, lapses: 0 } as const;
  const SD = { id: "C1", name: "Standardabweichung", kind: "Definition", isKern: true, muted: false, dueToday: false, partners: [], revisions: [], cardRev: 2, memory: null, depth: null,
    legacyCard: null, facets: [{ key: "definition", lines: [{ text: "Wurzel der Varianz.", pages: [4], factIds: ["F1"] }, { text: "Mittlere Abweichung vom Mittelwert.", pages: [2], factIds: ["F6"] }] }],
  } as unknown as ConceptDetailView;
  const sources = new Map([["F1", src("L2", 2, 4)], ["F6", src("L3", 3, 2)]]);
  const card = vis(M(h(ConceptCardView, { concept: SD, language: "german", revealed: false, onReveal: noop, onTrack: noop, capBlocked: null, lectureId: "L2", sourceId: "S-L2", sources })));
  check("VL 2's card: its own fact „S. 4“, the fact VL 3's merge moved in „VL 3 · S. 2“ (it read „S. 2“)",
    card.includes("Wurzel der Varianz. S. 4") && card.includes("Mittlere Abweichung vom Mittelwert. VL 3 · S. 2") && !card.includes("VL 2 · S. 4"), card);
  const set = (members: { text: string; source: SourceRef }[]) => ({ id: "S4", conceptId: "C1", name: "Streuungsmaße", ordered: false, tier: 1 as const, members, muted: false, dueToday: false, memory: mem });
  const list = (lectureId?: string) => vis(M(h(ConceptFactList, { facts: [], sets: [set([{ text: "Varianz", source: src("L2", 2, 5) }, { text: "Spannweite", source: src("L3", 3, 2) }])],
    concepts: [SD], language: "german", revealed: new Set<string>(), onReveal: noop, onTrack: noop, ...(lectureId ? { lectureId } : {}) })));
  check("a moved list's member: „Spannweite VL 3 · S. 2“, its own „Varianz S. 5“; counter-case: without the detail's lecture as before",
    list("L2").includes("Varianz S. 5 Spannweite VL 3 · S. 2") && list().includes("Varianz S. 5 Spannweite S. 2"), [list("L2"), list()]);
  // the lecture detail: the conflict box and a figure's question
  const fact = (id: string, s: SourceRef, verified: "verified" | "figure_pending" = "verified") => ({ id, conceptId: "C1", text: "Varianz ≥ 0", tier: 1 as const, source: s, verified,
    muted: false, dueToday: false, memory: mem });
  const side = (factId: string, page: number, anchor: string, lectureNo: number, slide?: string) => ({ factId, lectureId: "L2", ...(slide ? { slideLectureId: slide } : {}), lectureNo,
    sourceId: `S-${slide ?? "L2"}`, page, anchor });
  const detail = (id: string): LectureDetailView => ({ id, sourceId: `S-${id}`, argument: [], examHints: [],
    coverage: { verifiedFacts: 0, droppedFacts: 0, textlessPages: 0, contentPages: 0, coveredPages: 0, figurePages: 0 }, concepts: [SD],
    facts: [fact("F7", src("L2", 2, 7), "figure_pending"), fact("F9", src("L3", 3, 9), "figure_pending")], sets: [set([{ text: "Spannweite", source: src("L3", 3, 2) }])],
    figures: [{ factId: "F7", page: 7, text: "Boxplot zeigt den Median", confirmed: null }, { factId: "F9", page: 9, text: "Histogramm rechtsschief", confirmed: null }],
    conflicts: [{ id: "F5", moduleCode: "M26", lectureId: "L2", lectureNo: 2, subject: "Standardabweichung",
      sides: [side("F5", 2, "Formel: Wurzel der Varianz", 2), side("F8", 2, "Formel: mittlere Abweichung", 3, "L3")] }] });
  const view = (d: LectureDetailView, segment: LectureSegment, language = "german") => vis(M(h(ConceptLectureDetail, { detail: d, language, segment, onSegment: noop,
    revealed: new Set<string>(), onReveal: noop, onTrack: noop, capBlocked: {} } as ConceptLectureDetailProps)));
  const v2 = view(detail("L2"), "overview"), v3 = view(detail("L3"), "overview");
  check("VL 2's conflict box: its own side „S. 2: „…““, the side merged in from VL 3 „VL 3 · S. 2: „…““ (it read „S. 2“)",
    v2.includes("S. 2: „Formel: Wurzel der Varianz“") && !v2.includes("VL 2 · S. 2") && v2.includes("VL 3 · S. 2: „Formel: mittlere Abweichung“"), v2);
  check("counter-case, VL 3's own detail: its slide unnamed, VL 2's side „VL 2 · S. 2“", v3.includes("VL 2 · S. 2: „Formel: Wurzel der Varianz“") && !v3.includes("VL 3 · S. 2"), v3);
  // [bug sweep 2026-11-01 #91] the route looks a source up under the lecture in the link: the merged-in side's is VL 3's
  const links = (d: LectureDetailView) => M(h(ConceptLectureDetail, { detail: d, language: "german", segment: "overview", onSegment: noop,
    revealed: new Set<string>(), onReveal: noop, onTrack: noop, capBlocked: {} } as ConceptLectureDetailProps));
  check("„Folie öffnen“ on the side merged in from VL 3 opens VL 3's slide (it asked VL 2 for VL 3's file: 404), VL 2's side its own — in either detail",
    [links(detail("L2")), links(detail("L3"))].every((m) => m.includes('href="/api/concepts/source/L3?source=S-L3#page=2"') && m.includes('href="/api/concepts/source/L2?source=S-L2#page=2"')
      && !m.includes("/api/concepts/source/L2?source=S-L3")), links(detail("L2")));
  check("EN: „Lecture 3 · p. 2: “…”“; the detail hands its lecture to the fact list", view(detail("L2"), "overview", "english").includes("Lecture 3 · p. 2: “Formel: mittlere Abweichung”")
    && view(detail("L2"), "facts").includes("Spannweite VL 3 · S. 2") && view(detail("L3"), "facts").includes("Spannweite S. 2"));
  // [owner, 2026-11-01] „Abbildungen“ only while his „Stimmt“ is on (`CONCEPT_POLICY.pictureTaps`); the app ships it off
  const pictureTaps = CONCEPT_POLICY.pictureTaps as { on: boolean };
  pictureTaps.on = true;
  const [figs, figsEn, factsOn] = [view(detail("L2"), "figures"), view(detail("L2"), "figures", "english"), view(detail("L2"), "facts")];
  pictureTaps.on = false;
  check("a figure's question: another lecture's „Folie 9 (VL 3)“, its own „Folie 7“", figs.includes("Abbildungs-Fakt — stimmt das mit Folie 7?")
    && figs.includes("Abbildungs-Fakt — stimmt das mit Folie 9 (VL 3)?") && figsEn.includes("Figure fact — does this match slide 9 (lecture 3)?"), figs);
  const [figsOff, factsOff] = [view(detail("L2"), "figures"), view(detail("L2"), "facts")];
  check("his „Stimmt“ off, as shipped: no „Abbildungen“ tab (asked for, the overview shows), a waiting figure fact reads „wird über Nacht freigegeben“",
    !figsOff.includes("Abbildungen") && !figsOff.includes("stimmt das mit Folie") && figsOff.includes("Welche Angabe gilt?")
    && factsOn.includes("Abbildungs-Fakt — wartet auf dein „Stimmt“") && factsOff.includes("Abbildungs-Fakt — wird über Nacht freigegeben") && !factsOff.includes("wartet auf dein"), [figsOff, factsOff]);
}

console.log("§5 [VIS15-5] an item without a concept shows no card revision");
{
  const deep = (cardRev: number | null, pages: number[] = [2, 4]): DeepGradeView => ({ mastery: 86, verdict: "pass", sources: [], audit: "none", cardRev, pages });
  const attempt = (d: DeepGradeView, o: Partial<AttemptView> = {}): AttemptView => ({ id: "at-i", itemId: "it-i", rundeId: "ru-26", state: "graded", regradable: false, gradedBy: "deep",
    confidence: "sure", guessed: false, dontKnow: false, countsAs: "correct", verdict: null, micro: null, deep: d, appeal: null, appealAllowed: true, retry: null, followUp: null, next: null,
    confidentError: "no", queuePos: null, label: { moduleCode: "M26", family: "integration", concept: null }, gradedAt: "2026-10-17T09:30:00.000Z", seen: true, ...o });
  const actions = { override: async () => {}, regrade: async () => {}, appeal: async () => {}, report: async () => {}, openTrust: noop, closeTrust: noop } as AttemptActions;
  const result = (d: DeepGradeView, o: Partial<AttemptView> = {}) => M(h(ConceptDeepResult, { attempt: attempt(d, o), deep: d, label: "Methodenblick", language: "german",
    open: true, actions: null, trust: null }));
  const none = vis(result(deep(null)));
  check("[D6, owner 2026-10-23] a Verknüpfungsfrage's result: its verdict, no model and no „Rev.“ anywhere (the chip went with the PDF-only result)",
    none.startsWith("Methodenblick Richtig") && !none.includes("bewertet von") && !none.includes("Rev.") && !none.includes("Karte"), none);
  check("…nor for a card's item (Rev. 0 or 4); no empty footer",
    [deep(0), deep(4)].every((d) => !/Rev\.|bewertet von|Karte/.test(vis(result(d))))
    && !result(deep(null)).includes('<div class="flex flex-wrap items-center gap-x-4 gap-y-3"></div>'));
  const appeal = (d: DeepGradeView, language = "german") => vis(M(h(ConceptAppealForm, { attempt: attempt(d), language, actions, trust: { kind: "appeal", itemId: "it-i", attemptId: "at-i" } })));
  check("its appeal checks the answer and the pages, no card: „Geprüft wird mit deiner Antwort und den Folienseiten 2, 4.“ (one page, none, EN)",
    appeal(deep(null)).includes("Geprüft wird mit deiner Antwort und den Folienseiten 2, 4.") && appeal(deep(null, [2])).includes("Geprüft wird mit deiner Antwort und der Folienseite 2.")
    && appeal(deep(null, [])).includes("Geprüft wird mit deiner Antwort. ") && appeal(deep(null), "english").includes("Checked against your answer and slides 2, 4.")
    && !appeal(deep(null)).includes("Karte"));
  check("counter-case: a concept's appeal still names its card", appeal(deep(4)).includes("Geprüft wird mit deiner Antwort, der Karte (Rev. 4) und den Folienseiten 2, 4."));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptgraphdb (the P15 visual-check fixes): all checks passed");
