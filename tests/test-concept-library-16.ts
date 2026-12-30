// @suite conceptlibrary
// Konzept-Lernen team engine P13 visual check (2026-10-13) and its review — the lecture detail's focus homes (VIS13-1): its markup
// view by view (each home's `data-tap` key in order, which tags take a focus and which stay in the tab order; review VISMUT-03), its
// focus effect run by hand on fake elements built from that markup (VISMUT-02: the first home that exists and takes the focus;
// VISREV-01: a failed answer's take-back brings the focus to the button he pressed), the last home's id; the record and the hook's
// wiring as text. react-dom/server and a faked hook dispatcher, no DOM, no request; statistics only. The pure rules: -14 §6.
import { readFileSync } from "node:fs";
import * as React from "react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptLectureDetail, type ConceptLectureDetailProps } from "../src/components/concepts/ConceptLectureDetail";
import { ConceptTeamLectureRow, type LectureRows } from "../src/components/concepts/ConceptLectureRow";
import type { ConceptLectureSummary, LectureDetailView, LectureSegment } from "../src/lib/concepts/library-views";
import { withAnswered } from "../src/lib/concepts/library-sync";
import type { SourceRef } from "../src/lib/concepts/study-views";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";

// [owner, 2026-11-01] the figure homes are pinned with his „Stimmt“ on (`CONCEPT_POLICY.pictureTaps`; shipped off: no
// „Abbildungen“ tab, tests/test-concept-graph-ui-3.ts)
(CONCEPT_POLICY.pictureTaps as { on: boolean }).on = true;

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}

console.log("§1 [VIS13-1] the detail's markup per view: the homes and the kept segment; its focus effect on fake elements; the hook");
{
  const src: SourceRef = { lectureId: "L2", lectureNo: 2, lectureTitle: "Streuung", moduleCode: "M5", moduleName: "Statistik II", sourceId: "S1", page: 15, anchor: null, anchorKind: "text" };
  const mem = { state: "new", nextDue: null, recallNow: null, lastReviewed: null, lapses: 0 } as const;
  const concept = (id: string, name: string, isKern: boolean, dueToday = false) => ({ id, name, kind: "Definition", isKern, muted: false, dueToday, facets: [], partners: [], revisions: [],
    cardRev: 1, memory: null, depth: null, legacyCard: null }) as unknown as LectureDetailView["concepts"][number];
  const fact = (id: string, conceptId: string, verified: "verified" | "figure_pending" = "verified", dueToday = false) => ({ id, conceptId, text: "Varianz ≥ 0", tier: 1, source: src,
    verified, muted: false, dueToday, memory: mem }) as LectureDetailView["facts"][number];
  const side = (factId: string, page: number) => ({ factId, lectureId: "L2", lectureNo: 2, sourceId: "S1", page, anchor: `n = ${page}` });
  const fig = { factId: "F7", page: 15, text: "Median oben.", confirmed: null };
  const D: LectureDetailView = { id: "L2", sourceId: "S1", argument: [], examHints: [], coverage: { verifiedFacts: 0, droppedFacts: 0, textlessPages: 0, contentPages: 0, coveredPages: 0, figurePages: 0 },
    concepts: [concept("C1", "Varianz", true, true), concept("C2", "Spannweite", false)], facts: [fact("F1", "C1"), fact("F7", "C2", "figure_pending")],
    sets: [{ id: "S4", conceptId: "C2", name: "Lagemaße", ordered: false, tier: 1, members: [{ text: "Median", source: src }], muted: false, dueToday: false, memory: mem }], figures: [fig],
    conflicts: [{ id: "F5", moduleCode: "M5", lectureId: "L2", lectureNo: 2, subject: "n", sides: [side("F5", 7), side("F6", 9)] }] };
  const due: LectureDetailView = { ...D, facts: [fact("F1", "C1", "verified", true), fact("F7", "C2", "figure_pending", true)] }; // a due fact group and a due figure
  const noop = () => {}, C2 = new Set(["C2"]);
  const props = (d: LectureDetailView, segment: LectureSegment, o: Partial<ConceptLectureDetailProps> = {}): ConceptLectureDetailProps => ({ detail: d, language: "german", segment,
    onSegment: noop, revealed: new Set<string>(), onReveal: noop, onTrack: noop, capBlocked: {}, ...o });
  const view = (d: LectureDetailView, segment: LectureSegment, o: Partial<ConceptLectureDetailProps> = {}) => renderToStaticMarkup(h(ConceptLectureDetail, props(d, segment, o)));
  const answer = (confirmed: boolean) => withAnswered({ L2: { ...D, figures: [] } }, [{ lectureId: "L2", figure: { ...fig, confirmed } }]).L2;
  const fm = view(answer(true), "figures"), fno = view(answer(false), "figures");
  check("its last figure answered: „Abbildungen“ stays open with „Bestätigt“ / „Verworfen“, a programmatic focus home (tabindex -1), no answer buttons",
    /aria-selected="true"[^>]*>Abbildungen</.test(fm) && /<p data-tap="done:F7" tabindex="-1"[^>]*>Bestätigt<\/p>/.test(fm) && !fm.includes(">Stimmt<")
    && /<p data-tap="done:F7:no" tabindex="-1"[^>]*>Verworfen<\/p>/.test(fno) && !fno.includes(">Stimmt nicht<"), fm);
  const gone = view({ ...D, figures: [] }, "figures");
  check("…counter-case, the session's answer missing: no „Abbildungen“, the overview instead", !gone.includes(">Abbildungen<") && /aria-selected="true"[^>]*>Überblick</.test(gone));
  // [visual-check review VISMUT-03] each view's own keys, in order — every tag that carries one
  const tagsOf = (html: string) => [...html.matchAll(/<(\w+)\b([^>]*)>/g)].flatMap((m) => {
    const key = /\sdata-tap="([^"]+)"/.exec(m[2])?.[1];
    return key ? [{ key, tag: m[1], tabindex: /\stabindex="([^"]*)"/.exec(m[2])?.[1] ?? null, text: m[0] }] : [];
  });
  const T = "tab:overview tab:concepts tab:facts tab:figures";
  const views: [string, string, string][] = [["overview", view(D, "overview"), `${T} keep:F5 keep:F6`],
    ["concepts, C2's „Einplanen“ refused", view(D, "concepts", { capBlocked: { C2: 2 } }), `${T} head:C1 veil:C1 kern:C1 mute:C1 head:C2 kern:C2 mute:C2 cap:C2`],
    ["facts", view(D, "facts"), `${T} head:C1 mute:F1 head:C2 mute:F7 mute:S4`], ["facts due", view(due, "facts"), `${T} head:C1 veil:C1 mute:F1 head:C2 veil:C2 mute:F7 mute:S4`],
    ["figures", view(D, "figures"), `${T} head:C2 fig:F7 fig:F7:no`], ["figures due", view(due, "figures"), `${T} head:C2 veil:C2`],
    ["figures due, revealed", view(due, "figures", { revealed: C2 }), `${T} head:C2 fig:F7 fig:F7:no`], ["„Bestätigt“", fm, `${T} head:C2 done:F7`], ["„Verworfen“", fno, `${T} head:C2 done:F7:no`]];
  const keysOf = views.map(([name, html, want]) => [name, tagsOf(html).map((t) => t.key).join(" "), want]);
  check("per view, in order: tabs, conflict sides, card and group headings, veils, Kern and mute toggles, the cap line, the figure's question, "
    + "„Stimmt“ (`fig:`) and „Stimmt nicht“ (`fig:…:no`), the outcome line", keysOf.every(([, got, want]) => got === want), keysOf.filter(([, got, want]) => got !== want));
  const tags = views.flatMap(([, html]) => tagsOf(html)), homes = tags.filter((t) => t.tag !== "button");
  check("…a heading, the figure's question, the cap line and the outcome line take a programmatic focus only (tabindex -1, any attribute order)",
    homes.length > 0 && homes.every((t) => t.tabindex === "-1") && homes.some((t) => t.key === "head:C2" && t.tag === "p"), homes.filter((t) => t.tabindex !== "-1"));
  const roving = (t: { key: string; tabindex: string | null; text: string }) => t.tabindex === (t.text.includes('aria-selected="true"') ? "0" : "-1");
  check("…no toggle, answer, side or veil leaves the tab order (a tab's own roving tabindex aside)",
    tags.filter((t) => t.tag === "button").every((t) => (t.key.startsWith("tab:") ? roving(t) : t.tabindex === null)), tags.filter((t) => t.tag === "button" && !t.key.startsWith("tab:") && t.tabindex));
  // [VISMUT-02] the effect itself, run by hand (as tests/test-concept-library-10.ts runs ConceptModuleCard's scroll) on fake elements
  // built from the real markup: an element takes the focus only as the browser lets it (a button, or a tabindex)
  const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  type Fake = { key: string; tagName: string; focus: () => void };
  /** Where the focus is after the effect: `lost` the record, `on` what holds the focus as it runs; `strip` takes a home's tabindex away. */
  const homed = (p: ConceptLectureDetailProps, lost: string | null, on: "body" | "main" | "other" = "body", strip?: string): string => {
    const html = renderToStaticMarkup(h(ConceptLectureDetail, p)), markup = strip ? html.replace(`data-tap="${strip}" tabindex="-1"`, `data-tap="${strip}"`) : html;
    const els: Record<string, Fake> = {}, body: Fake = { key: "body", tagName: "BODY", focus: noop };
    const doc = { body, activeElement: body, getElementById: (id: string) => (id === "concept-lecture-L2-title" ? els.heading : null) };
    const fake = (key: string, tag: string, can: boolean): Fake => {
      const el: Fake = { key, tagName: tag.toUpperCase(), focus: () => { if (can) doc.activeElement = el; } };
      return el;
    };
    for (const t of tagsOf(markup)) els[t.key] ??= fake(t.key, t.tag, t.tag === "button" || t.tabindex !== null); // the first match, as querySelector
    els.heading = fake("heading", "button", true);
    if (on !== "body") doc.activeElement = fake(on, on === "main" ? "main" : "button", true);
    const root = { ownerDocument: doc, querySelector: (sel: string) => els[/^\[data-tap="(.+)"\]$/.exec(sel)?.[1] ?? ""] ?? null };
    const boxes = [{ current: root }, { current: lost }], effects: (() => void)[] = [], prev = internals.H, g = globalThis as { CSS?: unknown };
    internals.H = { useRef: () => boxes.shift(), useEffect: (fn: () => void) => void effects.push(fn) };
    try { ConceptLectureDetail(p); } finally { internals.H = prev; }
    g.CSS = { escape: (s: string) => s };
    try { effects.forEach((f) => f()); } finally { delete g.CSS; }
    return doc.activeElement.key;
  };
  const cases: [string, string, string][] = [
    ["„Stimmt“ answered: its outcome line", homed(props(answer(true), "figures"), "fig:F7"), "done:F7"],
    ["„Stimmt nicht“ answered: its outcome line", homed(props(answer(false), "figures"), "fig:F7:no"), "done:F7:no"],
    ["„Stimmt“ taken back: „Stimmt“", homed(props(D, "figures"), "done:F7"), "fig:F7"],
    ["„Stimmt nicht“ taken back: „Stimmt nicht“ itself", homed(props(D, "figures"), "done:F7:no"), "fig:F7:no"],
    ["„Trotzdem zeigen“ over a due figure: its question", homed(props(due, "figures", { revealed: C2 }), "veil:C2"), "head:C2"],
    ["…the question unable to take the focus: passed over, the tab", homed(props(due, "figures", { revealed: C2 }), "veil:C2", "body", "head:C2"), "tab:figures"],
    ["„Trotzdem zeigen“ over a due fact group: its heading", homed(props(due, "facts", { revealed: C2 }), "veil:C2"), "head:C2"],
    ["a refused „Einplanen“: the cap line", homed(props(D, "concepts", { capBlocked: { C2: 2 } }), "kern:C2"), "cap:C2"],
    ["a kept conflict side: the open tab", homed(props({ ...D, conflicts: [] }, "overview"), "keep:F5"), "tab:overview"],
    ["the last figure gone: the overview's tab", homed(props({ ...D, figures: [] }, "figures"), "done:F7"), "tab:overview"],
    ["a focus on <main> moves too", homed(props(answer(true), "figures"), "fig:F7", "main"), "done:F7"],
    ["a focus he put elsewhere stays", homed(props(answer(true), "figures"), "fig:F7", "other"), "other"],
    ["a focus not the detail's (null): nowhere", homed(props(answer(true), "figures"), null), "body"]];
  check("the focus effect: the first home that exists and takes the focus, only from the body or <main>", cases.every(([, got, want]) => got === want),
    cases.filter(([, got, want]) => got !== want));
  const lecture = { id: "L2", uploadId: "U1", semester: 3, subjectMain: "Statistik II", moduleCode: "M5", lectureNo: 2, title: "Streuung", status: "ready", createdAt: "2026-10-02T08:00:00.000Z",
    hasSource: false, generation: "team", counts: { kern: 1, concepts: 2, facts: 2, sets: 1, figuresOpen: 1 }, build: null } as ConceptLectureSummary;
  const rowsOf = { details: {}, loadingDetails: new Set<string>(), openLectures: new Set<string>(), onToggle: noop, segments: {}, onSegment: noop, builds: null,
    revealed: new Set<string>(), onReveal: noop, onTrack: noop, capBlocked: {}, onRebuild: noop, onRetryBuild: noop, confirmingDeleteId: null, onDelete: noop } as LectureRows;
  check("the last home: the lecture row's title", /<button type="button" id="concept-lecture-L2-title" aria-expanded="false"/.test(
    renderToStaticMarkup(h(ConceptTeamLectureRow, { lecture, uploadTopics: 1, language: "german", rows: rowsOf }))));
  const text = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8").replace(/\s+/g, " ");
  const det = text("components/concepts/ConceptLectureDetail.tsx"), hook = text("hooks/useConceptLibrary.ts");
  check("the detail's record follows focus, a tap, and a focus he took elsewhere (the effect's own moves: above)",
    det.includes('onFocus={(e) => { focusKey.current = e.target.getAttribute("data-tap") ?? ""; }}')
    && det.includes("if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) focusKey.current = null;")
    && det.includes('const b = (e.target as Element).closest("button"); if (b) focusKey.current = b.getAttribute("data-tap") ?? "";'));
  check("useConceptLibrary: the answers over the shown details, added with the tap, taken back with it (by behaviour: tests/test-concept-library-4.ts §3, -13 §7)",
    hook.includes("const details = useMemo(() => withAnswered(shownDetails(serverDetails, pending), answered), [serverDetails, pending, answered]);")
    && hook.includes("const answer = answeredFigure(shown, req); if (answer) setAnswered((prev) => [...prev, answer]);")
    && hook.includes("if (answer) setAnswered((prev) => prev.filter((a) => a !== answer));"));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptlibrary (the lecture detail's focus homes): all checks passed");
