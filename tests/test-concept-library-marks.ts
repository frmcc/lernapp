// @suite conceptlibrary
// Konzept-Lernen team engine — the library's progress marks (2026-10-25): the team depth dial in ink, the memory marks read by shape.
/* Split from tests/test-concept-library-5.ts at its size cap: the dial's texts and nodes moved here as they were, then re-pinned from
 * the accent to ink; the memory marks are pinned per state on each fact and in the legend. Statistics fixtures via react-dom/server. */
import * as React from "react";
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptFactList } from "../src/components/concepts/ConceptFactList";
import { ConceptDepthDial } from "../src/components/concepts/ConceptLevelStepper";
import type * as LV from "../src/lib/concepts/library-views";
import type { SourceRef } from "../src/lib/concepts/study-views";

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
const DIAL = ["Tiefe Erklären : bestanden Abgrenzen : in Arbeit Fall : offen, Ziel Ziel: Fall · 1/2 bestanden", "Depth Explain : passed Contrast : in progress Case : open, target Target: Case · 1/2 passed"];

// §1 the depth dial: its texts and line, per node passed, in progress and the target — in ink, no accent and no glow
console.log("§1 depth dial");
{
  const d = (o: Partial<LV.DepthStateView>, language = "german") => h(ConceptDepthDial, { depth: dial(o), language });
  texts([["dial", d({}), DIAL[0]], ["…EN", d({}, "english"), DIAL[1]]]);
  for (const [o, de, enText] of [[{ current: 2, target: 4, passes: 0 }, "Ziel: Transfer · 0/2 bestanden", "Target: Transfer · 0/2 passed"],
    [{ current: 0, waiting: true }, "Ziel: Fall · Tiefe startet, sobald Platz ist", "Target: Case · Depth starts as soon as there is room"],
    [{ current: 2, frozen: true }, "Ziel: Fall · eingefroren bis zur Klausur", "Target: Case · frozen until the exam"]] as const) {
    check(`dial ${show(o)}: „${de}“ / "${enText}"`, T(d(o)).endsWith(de) && T(d(o, "english")).endsWith(enText), T(d(o)));
  }
  // per node: passed (an ink disc), in progress (an ink ring), the target ring (dashed ink); Transfer only with target 4 or reached
  const nodes = (o: Partial<LV.DepthStateView>) => M(d(o)).split("<li").slice(1).map((li) => `${/>([A-Za-zä]+)<span class="sr-only"/.exec(li)?.[1]}:${
    li.includes("transition-colors bg-ink-600\"") ? "pass" : ""}${li.includes("border-2 border-ink-900") ? "work" : ""}${li.includes("outline-dashed outline-offset-2 outline-ink-400") ? "ring" : ""}`).join(" ");
  check("no target (a procedure): no line", T(d({ current: 2, target: 0 })) === "Tiefe Erklären : bestanden Abgrenzen : bestanden Fall : offen", T(d({ current: 2, target: 0 })));
  for (const [o, want] of [[{}, "Erklären:pass Abgrenzen:work Fall:ring"], [{ current: 2, target: 0 }, "Erklären:pass Abgrenzen:pass Fall:"], [{ current: 2, target: 4, passes: 0 }, "Erklären:pass Abgrenzen:pass Fall:work Transfer:ring"],
    [{ current: 3 }, "Erklären:pass Abgrenzen:pass Fall:passring"], [{ current: 0, waiting: true }, "Erklären: Abgrenzen: Fall:ring"],
    [{ current: 2, frozen: true }, "Erklären:pass Abgrenzen:pass Fall:ring"], [{ current: 4, target: 3 }, "Erklären:pass Abgrenzen:pass Fall:passring Transfer:pass"]] as const) {
    check(`dial nodes ${show(o)}: ${want}`, nodes(o) === want, nodes(o));
  }
  // the dial is progress, not a due-now signal: ink only (it spent the accent and an 8 px glow); labels clear 4.5:1 (open ones read ink-300)
  const states: Partial<LV.DepthStateView>[] = [{}, { current: 2, target: 4, passes: 0 }, { current: 3 }, { current: 0, waiting: true }, { current: 4, target: 3 }];
  const all = states.map((o) => M(d(o))).join("");
  check("no accent and no glow on any node, connector or label", !/amber|accent|a-g2|shadow-\[/.test(all), all.match(/[^" ]*(?:amber|accent|a-g2|shadow-\[)[^" ]*/g)?.join(" "));
  check("passed: an ink disc with a paper check; in progress: an ink centre", all.includes("<svg") && /text-paper-1/.test(all) && M(d({})).includes("rounded-full bg-ink-900\""));
  const labels = (o: Partial<LV.DepthStateView>) => [...M(d(o)).matchAll(/whitespace-nowrap ([^"]+)">([A-Za-zä]+)</g)].map((m) => `${m[2]}=${m[1]}`).join(" ");
  check("labels: passed ink-600, in progress ink-900 semibold, open ink-400",
    labels({}) === "Erklären=text-ink-600 font-medium Abgrenzen=text-ink-900 font-semibold Fall=text-ink-400 font-medium", labels({}));
}

// §2 the memory marks: read by shape, not hue (four of five were hue-only discs, „neu“ at 1.73:1 and „lernt“ re-hued with the accent);
// each fact's mark with its state in words for a screen reader, the legend with the same five marks
console.log("§2 memory marks");
{
  const MARKS: [LV.MemoryStateView["state"], string, string][] = [["new", "neu", "border-[1.5px] border-ink-400"],
    ["learning", "lernt", "border-[1.5px] border-(--grade-mid) bg-[linear-gradient(90deg,var(--grade-mid)_50%,transparent_50%)]"],
    ["secure", "sitzt", "bg-sage-600"], ["lapsed", "zuletzt falsch", "border-[3px] border-clay-600"], ["dormant", "ruht", "bg-ink-400 scale-[0.6]"]];
  const lm = M(h(ConceptFactList, { facts: MARKS.map(([state], i) => fact(`F${i + 1}`, { memory: mem(state), text: `x̄ = ${i + 1}.` })), sets: [], concepts: [concept()],
    language: "german", revealed: new Set<string>(), onReveal: () => {}, onTrack: () => {} }));
  check("each fact: an empty ring „neu“, a half-filled ochre circle „lernt“, a sage disc „sitzt“, a clay donut „zuletzt falsch“, a small dot „ruht“",
    MARKS.every(([, l, c]) => lm.includes(`<span class="mt-[5px] shrink-0 inline-flex"><span aria-hidden="true" class="w-2.5 h-2.5 rounded-full ${c}"></span><span class="sr-only">Gedächtnis: ${l}<`)), lm);
  check("the legend: the same five marks in that order", lm.includes(MARKS.map(([, l, c]) => `<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full ${c}"></span>${l}</span>`).join("")), lm);
  const marks = lm.match(/class="w-2\.5 h-2\.5 rounded-full [^"]*"/g) ?? [];
  check("„lernt“ is the fixed ochre --grade-mid in every accent: no accent token in any of the ten marks", marks.length === 10 && !marks.some((c) => /amber|accent|a-g2/.test(c)), show(marks));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptlibrary (the library's progress marks): all checks passed");
