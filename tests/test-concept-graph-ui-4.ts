// @suite conceptgraphdb
// Konzept-Lernen team engine P15 — the review of the visual-check fixes (2026-10-14), each finding with its counter-case:
// §1 [VISREV-3] „Runde fertig“ names the kind of what is still in work · §2 [VISREV-1 / VISR-1, VISREV-2] the tap list as a
// decided merge line's last home swallows a plain Enter, and a focus WebKit left on the list itself homes like the body ·
// §3 [VISR-3] no model, no card: no chip, no footer · §4 [VISR-4] a figure of an unnumbered other lecture names none.
// react-dom/server, a faked hook dispatcher, no DOM or request; statistics only. The fixes themselves:
// tests/test-concept-graph-ui-3.ts.
import * as React from "react";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayTaps } from "../src/components/concepts/ConceptDayTaps";
import { ConceptDeepResult } from "../src/components/concepts/ConceptDeepResult";
import { ConceptLectureDetail, type ConceptLectureDetailProps } from "../src/components/concepts/ConceptLectureDetail";
import { ConceptRundeSummary, gradedLine } from "../src/components/concepts/ConceptRundeSummary";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import type { ConceptDetailView, LectureDetailView } from "../src/lib/concepts/library-views";
import type { AttemptActions } from "../src/lib/concepts/runde-state";
import type { AttemptView, ConceptDayView, DeepGradeView, MergeTapView, RundeView, SourceRef } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const noop = () => {};
const vis = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const M = (n: ReactElement) => renderToStaticMarkup(n);
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function callWith<T>(H: Record<string, unknown>, fn: () => T): T { const prev = internals.H; internals.H = H; try { return fn(); } finally { internals.H = prev; } }
const actions = { override: async () => {}, regrade: async () => {}, appeal: async () => {}, report: async () => {}, openTrust: noop, closeTrust: noop } as AttemptActions;

console.log("§1 [VISREV-3] the summary names the kind of what is in work");
{
  const S = (o: Partial<NonNullable<RundeView["summary"]>>) => ({ deepGraded: 0, deepPending: 0, ...o });
  const both = (o: Partial<NonNullable<RundeView["summary"]>>) => [gradedLine(S(o), true), gradedLine(S(o), false)];
  const cases: [string, Partial<NonNullable<RundeView["summary"]>>, string, string][] = [
    ["a deep question graded, a Verknüpfungsfrage in work (it read „· 1 in Arbeit“ as a deep one)", { deepGraded: 1, integrationGraded: 0, integrationPending: 1 },
      "1 Tiefenfrage bewertet · 1 Verknüpfungsfrage in Arbeit", "1 deep question graded · 1 connection item in progress"],
    ["a Verknüpfungsfrage graded, a deep question in work", { deepPending: 1, integrationGraded: 1, integrationPending: 0 },
      "1 Verknüpfungsfrage bewertet · 1 Tiefenfrage in Arbeit", "1 connection item graded · 1 deep question in progress"],
    ["both kinds wait, nothing graded: no zero, both named (it read „0 Tiefenfragen bewertet · 2 in Arbeit“)", { deepPending: 1, integrationGraded: 0, integrationPending: 1 },
      "1 Tiefenfrage und 1 Verknüpfungsfrage in Arbeit", "1 deep question and 1 connection item in progress"],
    ["only a Verknüpfungsfrage waits", { integrationGraded: 0, integrationPending: 2 }, "2 Verknüpfungsfragen in Arbeit", "2 connection items in progress"],
    ["both kinds on both sides", { deepGraded: 1, deepPending: 1, integrationGraded: 2, integrationPending: 1 },
      "1 Tiefenfrage und 2 Verknüpfungsfragen bewertet · 1 Tiefenfrage und 1 Verknüpfungsfrage in Arbeit",
      "1 deep question and 2 connection items graded · 1 deep question and 1 connection item in progress"],
  ];
  const off = cases.filter(([, o, de, en]) => JSON.stringify(both(o)) !== JSON.stringify([de, en])).map(([name, o]) => [name, both(o)]);
  check("each part names its kinds, DE + EN", !off.length, off);
  check("counter-case: without an integration count the Appendix A line, byte for byte („{g} Tiefenfragen bewertet · {p} in Arbeit“), none → null",
    gradedLine(S({ deepGraded: 4, deepPending: 1 }), true) === "4 Tiefenfragen bewertet · 1 in Arbeit" && gradedLine(S({ deepPending: 2 }), true) === "0 Tiefenfragen bewertet · 2 in Arbeit"
    && gradedLine(S({ deepPending: 2 }), false) === "0 deep questions graded · 2 in progress" && gradedLine(S({ deepGraded: 1 }), false) === "1 deep question graded"
    && gradedLine(S({}), true) === null && gradedLine(S({ integrationGraded: 0, integrationPending: 0 }), true) === null);
  const runde: RundeView = { id: "ru-26", key: "k-m26", mode: "study", moduleCode: "M26", moduleName: "Deskriptive Statistik", serverNow: "2026-10-17T09:20:00.000Z",
    startedAt: "2026-10-17T09:05:00.000Z", endsAt: null, predicted: null, items: [], queue: [], attempts: [], pending: 1, gradingDelayed: false, mockResult: null,
    summary: { minutes: 12, firstTry: 2, total: 3, relearned: 0, deepGraded: 1, deepPending: 0, integrationGraded: 1, integrationPending: 1, ungraded: 0, sure: { n: 0, right: 0 }, next: null } };
  const shown = vis(M(h(ConceptRundeSummary, { runde, language: "german", actions, trust: null, openResultId: null, onOpenResult: noop, onNextRunde: noop, onBackToDay: noop })));
  check("„Runde fertig“ of -db-11's mixed Runde: „1 Tiefenfrage und 1 Verknüpfungsfrage bewertet · 1 Verknüpfungsfrage in Arbeit“",
    shown.includes("1 Tiefenfrage und 1 Verknüpfungsfrage bewertet · 1 Verknüpfungsfrage in Arbeit"), shown);
}

console.log("§2 [VISREV-1, VISR-1, VISREV-2] the tap list as the last home: Enter does nothing there; a focus on it homes");
{
  type Taps = ConceptDayView["taps"];
  const mt = (proposalId: string, a: string, b: string): MergeTapView => ({ proposalId, a, b, lectureA: 2, lectureB: 3, moduleCode: "M26", moduleKey: "1|Deskriptive Statistik", moduleName: "Deskriptive Statistik" });
  const E2 = mt("E2", "Varianz", "Stichprobenvarianz");   // E1 („Standardabweichung“ / „Streuung (SD)“) is the line he decided
  const CONFLICT = { id: "F5", moduleCode: "M26", lectureId: "L2", lectureNo: 2, subject: "Standardabweichung", sides: [
    { factId: "F5", lectureId: "L2", lectureNo: 2, sourceId: "S2", page: 2, anchor: "Formel: Wurzel der Varianz" },
    { factId: "F8", lectureId: "L2", slideLectureId: "L3", lectureNo: 3, sourceId: "S3", page: 2, anchor: "Formel: mittlere Abweichung" }] };
  const props = (t: Partial<Taps>) => ({ taps: { figures: [], merges: [], kern: [], conflicts: [], ...t } as Taps, language: "german", onTap: noop });
  type Fake = { key: string; tagName: string; focus?: () => void };
  /** The effect by hand (tests/test-concept-graph-ui-3.ts §2's fakes): where the focus is after it, from `on` ("body", "main", "list"). */
  const homed = (rec: { id: string; shown: string[] } | null, now: Partial<Taps>, on: string): string => {
    const html = M(h(ConceptDayTaps, props(now)));
    const body: Fake = { key: "body", tagName: "BODY" }, doc = { body, activeElement: body as Fake };
    const el = (key: string, tagName: string): Fake => { const f: Fake = { key, tagName, focus: () => { doc.activeElement = f; } }; return f; };
    const list = { ...el("list", "UL"), ownerDocument: doc,
      querySelector: (sel: string) => { const m = /^\[data-merge-line="([^"]+)"\] button$/.exec(sel); return m && html.includes(`data-merge-line="${m[1]}"`) ? el(`merge:${m[1]}`, "BUTTON") : null; } };
    if (on === "list") doc.activeElement = list;
    else if (on !== "body") doc.activeElement = { key: on, tagName: on === "main" ? "MAIN" : "BUTTON" };
    const boxes: { current: unknown }[] = [{ current: list }, { current: rec }], effects: (() => void)[] = [];
    callWith({ useRef: () => boxes.shift(), useEffect: (fn: () => void) => void effects.push(fn) }, () => ConceptDayTaps(props(now)));
    effects.forEach((fn) => fn());
    return doc.activeElement.key;
  };
  const shown = ["E1", "E2"];
  check("WebKit's focus on the list itself after „Zusammenführen“ on E1 (Safari, iPad): the next merge line's first button (it stayed on the list)",
    homed({ id: "E1", shown }, { conflicts: [CONFLICT], merges: [E2] }, "list") === "merge:E2");
  check("…no merge line left, the list stands (its conflict): the list itself, as from the body",
    homed({ id: "E1", shown: ["E1"] }, { conflicts: [CONFLICT] }, "list") === "list" && homed({ id: "E1", shown: ["E1"] }, { conflicts: [CONFLICT] }, "body") === "list");
  check("counter-case: a focus he put on another control stays", homed({ id: "E1", shown }, { merges: [E2] }, "other") === "other");
  const ul = callWith({ useRef: () => ({ current: null }), useEffect: noop }, () => ConceptDayTaps(props({ conflicts: [CONFLICT] }))) as ReactElement<{ onKeyDown?: (e: unknown) => void }>;
  const press = (o: { on?: "list" | "button"; shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; key?: string }) => {
    const self = {}, button = {};
    let prevented = false;
    ul.props.onKeyDown?.({ key: o.key ?? "Enter", target: o.on === "button" ? button : self, currentTarget: self, metaKey: !!o.metaKey, ctrlKey: !!o.ctrlKey, altKey: !!o.altKey,
      shiftKey: !!o.shiftKey, preventDefault: () => { prevented = true; } });
    return prevented;
  };
  check("a plain Enter on the list (the home above) does nothing: prevented, so the dashboard's Enter never starts the first due v1 review",
    press({ on: "list" }));
  check("counter-case: Enter on a button inside keeps its press; a modified Enter and another key on the list pass",
    !press({ on: "button" }) && !press({ on: "list", shiftKey: true }) && !press({ on: "list", metaKey: true }) && !press({ on: "list", ctrlKey: true }) && !press({ on: "list", altKey: true })
    && !press({ on: "list", key: " " }));
}

console.log("§3 [VISR-3; D6] no model, no card chip, no footer — in every case");
{
  const deep = (cardRev: number | null): DeepGradeView => ({ mastery: 86, verdict: "pass", sources: [], audit: "none", cardRev, pages: [2] });
  const attempt = (d: DeepGradeView): AttemptView => ({ id: "at-i", itemId: "it-i", rundeId: "ru-26", state: "graded", regradable: false, gradedBy: "deep",
    confidence: "sure", guessed: false, dontKnow: false, countsAs: "correct", verdict: null, micro: null, deep: d, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null,
    confidentError: "no", queuePos: null, label: { moduleCode: "M26", family: "integration", concept: null }, gradedAt: "2026-10-17T09:30:00.000Z", seen: true });
  const result = (d: DeepGradeView) => M(h(ConceptDeepResult, { attempt: attempt(d), deep: d, label: "Methodenblick", language: "german", open: true,
    actions: null, trust: null }));
  const bare = result(deep(null));
  check("an integration item's result (its view names no model, D6): no pill (not even an empty shield) and no footer", !bare.includes("rounded-full bg-paper-2") && !bare.includes("gap-x-4 gap-y-3")
    && !vis(bare).includes("bewertet"), bare.slice(-400));
  check("…a card's item: no „Rev.“ either (D6: the verdict and the PDF only)", !vis(result(deep(2))).includes("Rev."));
}

console.log("§4 [VISR-4] a figure of another lecture without a number: „Folie 9“, never „(VL 0)“");
// [owner, 2026-11-01] the „Abbildungen“ tab only while his „Stimmt“ is on (`CONCEPT_POLICY.pictureTaps`, shipped off): pinned with it on
const pictureTaps = CONCEPT_POLICY.pictureTaps as { on: boolean };
pictureTaps.on = true;
{
  const mem = { state: "new", nextDue: null, recallNow: null, lastReviewed: null, lapses: 0 } as const;
  const src = (lectureId: string, lectureNo: number, page: number): SourceRef => ({ lectureId, lectureNo, lectureTitle: "Streuung", moduleCode: "M26", moduleName: "Deskriptive Statistik",
    sourceId: `S-${lectureId}`, page, anchor: null, anchorKind: "text" });
  const SD = { id: "C1", name: "Standardabweichung", kind: "Definition", isKern: false, muted: false, dueToday: false, partners: [], revisions: [], cardRev: 2, memory: null, depth: null,
    legacyCard: null, facets: [] } as unknown as ConceptDetailView;
  const fact = (id: string, s: SourceRef) => ({ id, conceptId: "C1", text: "Histogramm rechtsschief", tier: 1 as const, source: s, verified: "figure_pending" as const, muted: false,
    dueToday: false, memory: mem });
  const detail = (lectureNo: number): LectureDetailView => ({ id: "L2", sourceId: "S-L2", argument: [], examHints: [], conflicts: [], sets: [], concepts: [SD],
    coverage: { verifiedFacts: 0, droppedFacts: 0, textlessPages: 0, contentPages: 0, coveredPages: 0, figurePages: 0 },
    facts: [fact("F9", src("L3", lectureNo, 9))], figures: [{ factId: "F9", page: 9, text: "Histogramm rechtsschief", confirmed: null }] });
  const figs = (lectureNo: number, language = "german") => vis(M(h(ConceptLectureDetail, { detail: detail(lectureNo), language, segment: "figures", onSegment: noop,
    revealed: new Set<string>(), onReveal: noop, onTrack: noop, capBlocked: {} } as ConceptLectureDetailProps)));
  check("another lecture without a number: „stimmt das mit Folie 9?“ (DE + EN), no „(VL 0)“", figs(0).includes("Abbildungs-Fakt — stimmt das mit Folie 9?") && !figs(0).includes("VL 0")
    && figs(0, "english").includes("Figure fact — does this match slide 9?") && !figs(0, "english").includes("lecture 0"), figs(0));
  check("counter-case: numbered, it names it — „Folie 9 (VL 3)“", figs(3).includes("Abbildungs-Fakt — stimmt das mit Folie 9 (VL 3)?"), figs(3));
}
pictureTaps.on = false;

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptgraphdb (the review of the P15 visual-check fixes): all checks passed");
