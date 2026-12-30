// @suite conceptgraphdb
// Konzept-Lernen team engine P15 — the graph views (book §6.7 ConceptGraph, §6.6 item 5, App. A „graph“ + „day taps“, D72 adapted):
// §1 library-sync's tapRoute, graphFocusHomes, graphRefusalText · §2 ConceptGraphSection (DE/EN, groups, chips, keys, presses, the
// focus effect by hand) · §3 the module card's „Zusammenhänge“ · §4 the day's merge lines. The hooks: tests/test-concept-graph-ui-2.ts.
import * as React from "react";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayTaps } from "../src/components/concepts/ConceptDayTaps";
import { ConceptGraph, ConceptGraphSection } from "../src/components/concepts/ConceptGraph";
import { ConceptModuleCard, type ConceptModuleCardProps } from "../src/components/concepts/ConceptModuleCard";
import type { LectureRows } from "../src/components/concepts/ConceptLectureRow";
import type { UseConceptGraphResult } from "../src/hooks/useConceptGraph";
import { graphFocusHomes, graphRefusalText, tapRoute } from "../src/lib/concepts/library-sync";
import type { ConceptModuleSummary, EdgeView, MergeProposalView, ModuleGraphView, NodeRef } from "../src/lib/concepts/library-views";
import type { MergeTapView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v), eq = (a: unknown, b: unknown) => js(a) === js(b);
const noop = () => {};
const vis = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();
const lis = (html: string) => (html.match(/<li[ >][\s\S]*?<\/li>/g) ?? []).map(vis);
const tapsOf = (html: string) => [...html.matchAll(/data-tap="([^"]+)"/g)].map((m) => m[1]);
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => { calls.push(`${name}(${a.map(js).join(",")})`); return Promise.resolve(); };

// ── a component called outside React (hooks faked), its host elements in order (as tests/test-concept-procedure-6.ts)
type P = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<P>;
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function callWith<T>(H: Record<string, unknown>, fn: () => T): T { const prev = internals.H; internals.H = H; try { return fn(); } finally { internals.H = prev; } }
const FAKE = { useRef: (v: unknown) => ({ current: v }), useEffect: noop, useState: (v: unknown) => [v, noop], useCallback: (f: unknown) => f, useLayoutEffect: noop };
function hosts(node: ReactNode, keep: ReadonlySet<unknown> = new Set(), found: El[] = []): El[] {
  if (Array.isArray(node)) { node.forEach((c) => hosts(c as ReactNode, keep, found)); return found; }
  if (!isValidElement<P>(node)) return found;
  if (keep.has(node.type) || typeof node.type === "string") found.push(node);
  if (keep.has(node.type)) return found;
  if (typeof node.type === "function") return hosts(callWith(FAKE, () => (node.type as (p: P) => ReactNode)(node.props)), keep, found);
  return hosts(node.props.children, keep, found);
}
/** Presses the control with `data-tap` key `tap` (or the button whose text is `tap`): what its handler recorded. */
function press(node: ReactNode, tap: string): string {
  calls.length = 0;
  const b = hosts(node).find((e) => e.type === "button" && (e.props["data-tap"] === tap || vis(renderToStaticMarkup(e)) === tap));
  if (!b) return "<no button>";
  (b.props.onClick as () => void)();
  return calls.join(" ");
}

// ── statistics fixtures: M5 Statistik II (semester 3), M4 Statistik I, a derived code
const N = (conceptId: string, name: string, lectureNo: number, moduleCode = "M5"): NodeRef => ({ conceptId, name, moduleCode, lectureNo });
const SD = N("C1", "Standardabweichung", 2), SE = N("C3", "Standardfehler", 3), CI = N("C4", "Konfidenzintervall", 3), TT = N("C5", "t-Test", 4);
const ZGS = N("C12", "Zentraler Grenzwertsatz", 1, "M4");
const edge = (id: string, type: EdgeView["type"], from: NodeRef, to: NodeRef, o: Partial<EdgeView> = {}): EdgeView => ({ id, type, from, to, note: "", basis: "source", source: null, ...o });
const prop = (id: string, kind: MergeProposalView["kind"], a: NodeRef, b: NodeRef, o: Partial<MergeProposalView> = {}): MergeProposalView =>
  ({ id, kind, a, b, note: "", newFacts: 0, conflicts: [], ...o });
const PROPS = [prop("E1", "same_as", SD, N("C7", "Streuung (SD)", 5), { note: "Beide: Wurzel der Varianz.", newFacts: 3 }),
  prop("E2", "extends", CI, N("C8", "Konfidenzintervall für μ", 1, "M4")), prop("E3", "same_as", TT, N("C9", "t-Test (Welch)", 6), { waiting: "build" })];
const EDGES = [edge("R1", "CONFUSED_WITH", N("C2", "Varianz", 2), SD, { note: "Die Varianz hat quadrierte Einheiten." }),
  edge("R2", "RIVAL_OF", N("C10", "z-Test", 4), TT, { note: "Bei kleinem n sagen sie verschiedene p-Werte voraus.", basis: "reasoning" }),
  edge("R3", "EVIDENCE_FOR", N("C11", "Simulationsstudie", 5), ZGS, { basis: "reasoning", state: "proposed" }),
  edge("R4", "EVIDENCE_AGAINST", N("C13", "Ausreißer-Beispiel", 2), N("C14", "Mittelwert als Lagemaß", 1)), edge("R5", "EXPLAINS", ZGS, CI),
  edge("R6", "USES_METHOD", TT, SE), edge("R7", "DEPENDS_ON", CI, SE), edge("R8", "SAME_AS", N("C15", "Streuung", 1), SD, { state: "merging" }),
  edge("R9", "EXTENDS", N("C16", "Spannweite", 1, "S:statistik-i"), N("C17", "Interquartilsabstand", 2))];
const VIEW: ModuleGraphView = { moduleCode: "M5", edges: EDGES, proposals: PROPS };
const BASE = "concept-module-3-Statistik-II";
const KEYS = ["graph:merge:E1", "graph:separate:E1", "graph:merge:E2", "graph:separate:E2", "graph:separate:E3", ...[1, 2, 3, 4, 5, 6, 7].map((i) => `graph:remove:R${i}`)];
const G = (o: Partial<UseConceptGraphResult> = {}): UseConceptGraphResult => ({ view: VIEW, loading: false, error: null, busy: new Set<string>(),
  merge: rec("merge"), separate: rec("separate"), removeEdge: rec("remove"), reload: async () => {}, ...o });
const sp = (o: Partial<UseConceptGraphResult> = {}, language = "german") => ({ moduleCode: "M5", language, base: BASE, graph: G(o) });
const sec = (o?: Partial<UseConceptGraphResult>, language?: string) => renderToStaticMarkup(h(ConceptGraphSection, sp(o, language)));

console.log("§1 library-sync");
{
  const routes = [tapRoute("merge", "E1", "merge"), tapRoute("merge", "E1", "separate"), tapRoute("merge", "3|Statistik II", "open"), tapRoute("merge", "", "open"),
    tapRoute("kern", "L3", "open"), tapRoute("figure", "L1", "open"), tapRoute("conflict", "F5", "keep")];
  check("tapRoute: merge / separate → the graph POST, „+{k} weitere“ → the module's „Zusammenhänge“ (no key: the library); P13's unchanged", eq(routes, [
    { graph: { action: "merge", proposalId: "E1" } }, { graph: { action: "separate", proposalId: "E1" } }, { module: { moduleKey: "3|Statistik II", section: "graph" } },
    { library: true }, { focus: { lectureId: "L3", segment: "concepts" } }, { focus: { lectureId: "L1", segment: "figures" } }, { track: { target: "fact", id: "F5", action: "conflict_keep" } }]), routes);
  const nonsense = [tapRoute("merge", "E1", "keep"), tapRoute("kern", "L3", "merge"), tapRoute("conflict", "F5", "separate"), tapRoute("figure", "L1", "merge"),
    tapRoute("image", "L2", "separate"), tapRoute("merge", "", "merge"), tapRoute("kern", "", "open")];
  check("tapRoute: a merge action on another line, keep on a merge line, no id → null", nonsense.every((r) => r === null), nonsense);
  const T = ["graph:error", "graph:toggle"], K = ["sheet:toggle", ...KEYS, "graph:error"]; // other keys are passed over
  const homes: [string | null, string[]][] = [
    ["graph:merge:E1", ["graph:merge:E1", "graph:separate:E1", "graph:merge:E2", "graph:separate:E2", "graph:separate:E3", ...KEYS.slice(5), ...T]],
    ["graph:separate:E3", ["graph:separate:E3", ...KEYS.slice(5), "graph:merge:E2", "graph:separate:E2", "graph:merge:E1", "graph:separate:E1", ...T]],
    ["graph:remove:R7", ["graph:remove:R7", ...KEYS.slice(5, 11).reverse(), "graph:separate:E3", "graph:merge:E2", "graph:separate:E2", "graph:merge:E1", "graph:separate:E1", ...T]],
    ["graph:remove:R9", ["graph:remove:R9", ...KEYS, ...T]], ["graph:error", ["graph:error", ...KEYS, "graph:toggle"]], ["graph:toggle", ["graph:toggle", ...KEYS, "graph:error"]],
    [null, []], ["", []], ["sheet:submit", []], ["graph:merge:", []], ["graph:other:E1", []]];
  const off = homes.map(([lost, want]) => [lost, graphFocusHomes(lost, K), want]).filter(([, got, want]) => !eq(got, want));
  check("graphFocusHomes: itself and its proposal's other control, the next ones in the shown order, the previous ones nearest first, the error line, the row",
    !off.length, off);
  check("graphFocusHomes: nothing shown before — itself, then the error line and the row", eq(graphFocusHomes("graph:merge:E1", []), ["graph:merge:E1", ...T]));
  const texts = [[409, "state"], [404, "edge"], [404, null], [409, "engine"], [409, null], [400, "module"], [500, "Internal"], [0, null]] as const;
  const de = texts.map(([s, e]) => graphRefusalText(s, e, true)), en = texts.map(([s, e]) => graphRefusalText(s, e, false)), NS = "Nicht gespeichert — nochmal versuchen";
  check("graphRefusalText DE: 409 state, 404, else „Nicht gespeichert“ (never the server's text)", eq(de, ["Schon entschieden — neu geladen.", "Nicht mehr da — neu geladen.",
    "Nicht mehr da — neu geladen.", NS, NS, NS, NS, NS]), de);
  check("graphRefusalText EN", eq(en, ["Already decided — reloaded.", "No longer there — reloaded.", "No longer there — reloaded.", ...Array(5).fill("Not saved — try again")]), en);
}

console.log("§2 ConceptGraphSection");
{
  const de = sec(), t = vis(de), heads = [...de.matchAll(/<p class="caps-label[^"]*">([^<]*)<\/p>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  check("the proposals, then every group in the book's order", eq(heads, ["Zusammenführen?", "Verwechslungsgefahr", "Rivalisierende Theorien", "Belege", "Erklärt",
    "Methodenblick", "Baut auf", "Dasselbe / erweitert"]), heads);
  check("same_as: the Appendix A sentence, „+3 neue Fakten aus VL 5“, the reason; extends: „{b} baut {a} aus“ with the other module named; newFacts 0: no line",
    t.includes("„Standardabweichung“ (VL 2) und „Streuung (SD)“ (VL 5) scheinen dasselbe Konzept. +3 neue Fakten aus VL 5 Beide: Wurzel der Varianz. Zusammenführen Getrennt lassen")
    && t.includes("„Konfidenzintervall für μ“ (M4 · VL 1) baut „Konfidenzintervall“ (VL 3) aus. Zusammenführen Getrennt lassen") && !t.includes("+0"), t);
  check("…„+1 neuer Fakt“", vis(sec({ view: { ...VIEW, proposals: [{ ...PROPS[0], newFacts: 1 }] } })).includes("+1 neuer Fakt aus VL 5"));
  check("waiting: its line and only „Getrennt lassen“ (build, merge)", t.includes("„t-Test“ (VL 4) und „t-Test (Welch)“ (VL 6) scheinen dasselbe Konzept. Wartet, bis beide Karten gebaut sind. Getrennt lassen Verwechslungsgefahr")
    && vis(sec({ view: { ...VIEW, proposals: [{ ...PROPS[0], waiting: "merge" }] } })).includes("Wartet auf eine laufende Zusammenführung. Getrennt lassen Verwechslungsgefahr"));
  check("rows „{from} ↔ {to}“ (symmetric) / „{from} → {to}“, then their words (VIS15-3: tests/test-concept-graph-ui-3.ts), the note; „Belege“ ±; module chips only for another module, never a derived code",
    ["Varianz ↔ Standardabweichung Varianz und Standardabweichung werden leicht verwechselt. Die Varianz hat quadrierte Einheiten. laut Folie Kein Zusammenhang",
      "z-Test ↔ t-Test z-Test und t-Test sind rivalisierende Theorien. Bei kleinem n sagen sie verschiedene p-Werte voraus. Denkverbindung Kein Zusammenhang",
      "+ Simulationsstudie → Zentraler Grenzwertsatz M4 Simulationsstudie spricht für Zentraler Grenzwertsatz (M4). Denkverbindung unbestätigt Kein Zusammenhang",
      "− Ausreißer-Beispiel → Mittelwert als Lagemaß Ausreißer-Beispiel spricht gegen Mittelwert als Lagemaß. laut Folie Kein Zusammenhang",
      "Zentraler Grenzwertsatz M4 → Konfidenzintervall Zentraler Grenzwertsatz (M4) erklärt Konfidenzintervall. laut Folie Kein Zusammenhang",
      // whole rows (VISR-2): the merging status on its own row, after its chip; the EXTENDS row after it has none
      "Streuung → Standardabweichung Streuung ist dasselbe Konzept wie Standardabweichung. laut Folie wird zusammengeführt … Spannweite → Interquartilsabstand Spannweite erweitert Interquartilsabstand. laut Folie"]
      .every((x) => t.includes(x)) && t.endsWith("Spannweite erweitert Interquartilsabstand. laut Folie") && !t.includes("S:"), t);
  const chips = (w: string) => t.split(w).length - 1;
  check("basis chips: 7 „laut Folie“, 2 „Denkverbindung“, „unbestätigt“ only on the proposed edge", chips("laut Folie") === 7 && chips("Denkverbindung") === 2 && chips("unbestätigt") === 1);
  check("every control's data-tap key in order: offerable proposals two, a waiting one „Getrennt lassen“ only, no remove on a merge's rows", eq(tapsOf(de), KEYS), tapsOf(de));
  check("a proposal's buttons are described by its sentence", (de.match(new RegExp(`aria-describedby="${BASE}-merge-E1"`, "g")) ?? []).length === 2 && de.includes(`id="${BASE}-merge-E1"`));
  const busy = sec({ busy: new Set(["E1", "R2"]) });
  check("busy: aria-busy + aria-disabled on its controls only, never disabled", (busy.match(/aria-busy="true" aria-disabled="true"/g) ?? []).length === 3
    && /data-tap="graph:separate:E1"[^>]*aria-busy="true"/.test(busy) && /data-tap="graph:remove:R2" aria-busy="true"/.test(busy) && !/disabled=""/.test(busy));
  const en = vis(sec({}, "english"));
  check("EN", ["Merge?", "“Standardabweichung” (lecture 2) and “Streuung (SD)” (lecture 5) seem to be the same concept. +3 new facts from lecture 5", "Merge Keep separate",
    "“Konfidenzintervall für μ” (M4 · lecture 1) extends “Konfidenzintervall” (lecture 3).", "Waits until both cards are built. Keep separate", "Easily confused with",
    "Rival theories", "Evidence", "+ Simulationsstudie → Zentraler Grenzwertsatz M4 Simulationsstudie is evidence for Zentraler Grenzwertsatz (M4).", "− Ausreißer-Beispiel → ", "Explains", "Methods lens", "Builds on", "Same / extends", "per slide", "reasoning link",
    "unconfirmed", "merging …", "Not related"].every((x) => en.includes(x)) && !/Zusammen|laut Folie/.test(en), en);
  check("„deutsch“ stays German", vis(sec({}, "deutsch")).includes("Zusammenführen?"));
  const EMPTY = { moduleCode: "M5", edges: [], proposals: [] };
  check("empty: „Noch keine Zusammenhänge …“ (DE, EN); loading: its line in the status region, no empty line",
    vis(sec({ view: EMPTY })) === "Noch keine Zusammenhänge — sie entstehen mit weiteren Vorlesungen."
    && vis(sec({ view: EMPTY }, "english")) === "No connections yet — they appear as more lectures arrive."
    && sec({ view: null, loading: true }).startsWith('<div><div role="status" aria-live="polite"><p class="mb-3 text-[12.5px] leading-snug text-ink-400">Zusammenhänge werden geladen …</p></div>'));
  const err = sec({ error: "Schon entschieden — neu geladen." });
  check("an error: a focusable line in the status region, the graph stays", err.includes('<div role="status" aria-live="polite"><p data-tap="graph:error" tabindex="-1"')
    && vis(err).startsWith("Schon entschieden — neu geladen. Zusammenführen?") && vis(sec({ view: null, error: "x" })) === "x");
  const node = h(ConceptGraphSection, sp());
  const pressed = [press(node, "graph:merge:E1"), press(node, "graph:separate:E3"), press(node, "graph:remove:R6")];
  check("presses: merge, separate, remove with the edge's id", eq(pressed, ['merge("E1")', 'separate("E3")', 'remove("R6")']), pressed);

  // the focus effect by hand: refs root, record, the keys shown before; a button or a tabindex takes the focus (as -16)
  type Fake = { key: string; tagName: string; focus: () => void };
  const homed = (o: Partial<UseConceptGraphResult>, lost: string | null, on = "body", toggle = true): string => {
    const body: Fake = { key: "body", tagName: "BODY", focus: noop }, d: { body: Fake; activeElement: Fake; querySelector: (s: string) => Fake | null } =
      { body, activeElement: body, querySelector: (s) => (toggle && s === `[data-tap="graph:toggle"][aria-controls="${BASE}-graph"]` ? els["graph:toggle"] : null) };
    const els: Record<string, Fake> = {}, fake = (key: string, can: boolean): Fake => ({ key, tagName: "X", focus() { if (can) d.activeElement = this; } });
    for (const [, tag, attrs] of sec(o).matchAll(/<(\w+)\b([^>]*)>/g)) {
      const key = /\sdata-tap="([^"]+)"/.exec(attrs)?.[1];
      if (key) els[key] ??= fake(key, tag === "button" || attrs.includes(" tabindex="));
    }
    els["graph:toggle"] = fake("graph:toggle", true);
    if (on !== "body") d.activeElement = { key: on, tagName: on === "main" ? "MAIN" : "BUTTON", focus: noop };
    const keysBox = { current: KEYS as readonly string[] };
    const boxes = [{ current: { ownerDocument: d, querySelector: (s: string) => els[/^\[data-tap="(.+)"\]$/.exec(s)?.[1] ?? ""] ?? null } }, { current: lost }, keysBox];
    const effects: (() => void)[] = [];
    callWith({ useRef: () => boxes.shift(), useEffect: (fn: () => void) => void effects.push(fn) }, () => ConceptGraphSection(sp(o)));
    effects.forEach((fn) => fn());
    return `${d.activeElement.key}${eq(keysBox.current, tapsOf(sec(o)).filter((k) => k !== "graph:error")) ? "" : " (keys not kept)"}`;
  };
  const less = (ids: string[]) => ({ view: { ...VIEW, proposals: PROPS.filter((p) => !ids.includes(p.id)), edges: EDGES.filter((e) => !ids.includes(e.id)) } });
  const bare = { view: { moduleCode: "M5", edges: [EDGES[7]], proposals: [] } };
  const cases: [string, string, string][] = [
    ["merged: the next proposal", homed(less(["E1"]), "graph:merge:E1"), "graph:merge:E2"], ["the last proposal decided: the first row", homed(less(["E3"]), "graph:separate:E3"), "graph:remove:R1"],
    ["the last row removed: the previous row", homed(less(["R7"]), "graph:remove:R7"), "graph:remove:R6"],
    ["a refusal left it: the control itself", homed({}, "graph:merge:E1"), "graph:merge:E1"],
    ["now waiting: its „Getrennt lassen“", homed({ view: { ...VIEW, proposals: [{ ...PROPS[0], waiting: "merge" }, ...PROPS.slice(1)] } }, "graph:merge:E1"), "graph:separate:E1"],
    ["nothing left, a refusal's line: the line", homed({ ...bare, error: "Nicht mehr da — neu geladen." }, "graph:remove:R1"), "graph:error"],
    ["nothing left: the section's row", homed(bare, "graph:remove:R1"), "graph:toggle"], ["…no row either: nowhere", homed(bare, "graph:remove:R1", "body", false), "body"],
    ["a focus on <main> moves too", homed(less(["E1"]), "graph:merge:E1", "main"), "graph:merge:E2"], ["a focus he put elsewhere stays", homed(less(["E1"]), "graph:merge:E1", "other"), "other"],
    ["no record: nowhere", homed(less(["E1"]), null), "body"], ["a foreign record: nowhere", homed(less(["E1"]), "sheet:submit"), "body"]];
  const wrong = cases.filter(([, got, want]) => got !== want);
  check("the focus effect: the first home that takes it, only from the body or <main>; the shown keys kept for the next render", !wrong.length, wrong);
  class Nd {}
  (globalThis as { Node?: unknown }).Node = Nd;
  const inside = new Nd(), currentTarget = { contains: (x: unknown) => x === inside }, box = { current: null as string | null }, got: (string | null)[] = [];
  const refs = [{ current: null }, box, { current: [] }], el = callWith({ useRef: () => refs.shift(), useEffect: noop }, () => ConceptGraphSection(sp())) as El;
  for (const [name, e] of [["onFocus", { target: { getAttribute: () => "graph:merge:E1" } }], ["onBlur", { relatedTarget: inside, currentTarget }], ["onBlur", { relatedTarget: new Nd(), currentTarget }],
    ["onClick", { target: { closest: () => ({ getAttribute: () => "graph:remove:R1" }) } }], ["onBlur", { relatedTarget: null, currentTarget }]] as const) {
    (el.props[name] as (e: unknown) => void)(e);
    got.push(box.current);
  }
  delete (globalThis as { Node?: unknown }).Node;
  check("the record: focus and a tap set it, a focus taken outside clears it", eq(got, ["graph:merge:E1", "graph:merge:E1", null, "graph:remove:R1", null]), got);
}

console.log("§3 the module card's „Zusammenhänge“");
{
  const MOD: ConceptModuleSummary = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 2, exams: [], profile: "confirmed",
    openProposals: 0, dormant: false, predecessor: null, backfillable: 0, backfill: null };
  const HOST = { refreshBalance: noop, openCredits: noop, reloadDeck: noop, reloadLibrary: noop };
  const cp = (o: Partial<ConceptModuleCardProps> = {}, mo: Partial<ConceptModuleSummary> = {}): ConceptModuleCardProps => ({ module: { ...MOD, ...mo }, lectures: [],
    language: "german", sections: { exam: false, lectures: false }, onSection: rec("section"), focused: false, onRebuildAll: noop, onFillProfile: noop, rows: {} as LectureRows,
    sheetHost: HOST, ...o });
  const card = (o?: Partial<ConceptModuleCardProps>, mo?: Partial<ConceptModuleSummary>) => renderToStaticMarkup(h(ConceptModuleCard, cp(o, mo)));
  const shut = { exam: false, graph: false, lectures: false }, open = { ...shut, graph: true };
  check("no `graph`: no „Zusammenhänge“ (a host without the graph)", !/Zusammenhänge|graph:toggle/.test(card({}, { openProposals: 2 })));
  const closed = card({ sections: shut });
  check("shut: the row with its key, no badge without an open proposal, no panel", closed.includes('<button type="button" data-tap="graph:toggle" aria-expanded="false" class=')
    && vis(closed).includes("Zusammenhänge Vorlesungen") && !closed.includes("offen") && !closed.includes(`id="${BASE}-graph"`));
  check("„{n} offen“ in accent from openProposals (DE, EN)", vis(card({ sections: shut }, { openProposals: 2 })).includes("Zusammenhänge 2 offen Vorlesungen")
    && vis(card({ sections: shut, language: "english" }, { openProposals: 1 })).includes("Connections 1 open Lectures")
    && /<span class="pill pill-accent[^"]*">2 offen<\/span>/.test(card({ sections: shut }, { openProposals: 2 })));
  const opened = card({ sections: open });
  check("open: the panel the row controls, the graph in it (read as it opens)", opened.includes(`aria-controls="${BASE}-graph"`) && opened.includes(`<div id="${BASE}-graph" class="px-5 pb-5 pt-1">`)
    && vis(opened).includes("Zusammenhänge Zusammenhänge werden geladen … Vorlesungen"));
  const rows = [...card({ sections: shut, exam: h("p", null, "Panel") }, { procedures: 1 }).matchAll(/<span class="caps-label flex-1">([^<]*)<\/span>/g)].map((m) => m[1]);
  check("order: exam → graph → lectures → sheet", eq(rows, ["Prüfung &amp; Profil", "Zusammenhänge", "Vorlesungen", "Übungsblatt hinzufügen"]), rows);
  const g = hosts(h(ConceptModuleCard, cp({ sections: open })), new Set([ConceptGraph])).find((e) => e.type === ConceptGraph)?.props;
  check("ConceptGraph gets the card's code, language, host and id base", !!g && g.moduleCode === "M5" && g.language === "german" && g.host === HOST && g.base === BASE);
  check("the row opens and shuts the section", press(h(ConceptModuleCard, cp({ sections: shut })), "graph:toggle") === 'section("graph",true)'
    && press(h(ConceptModuleCard, cp({ sections: open })), "graph:toggle") === 'section("graph",false)');
}

console.log("§4 the day's merge lines");
{
  const mt = (proposalId: string, a: string, b: string, lectureA: number, lectureB: number, o: Partial<MergeTapView> = {}): MergeTapView =>
    ({ proposalId, a, b, lectureA, lectureB, moduleCode: "M5", moduleKey: "3|Statistik II", moduleName: "Statistik II", ...o });
  const M = [mt("E1", "Standardabweichung", "Streuung (SD)", 2, 5), mt("E4", "Varianz", "Stichprobenvarianz", 1, 3, { moduleCode: "M4", moduleKey: "3|Statistik I", moduleName: undefined })];
  type Taps = Parameters<typeof ConceptDayTaps>[0]["taps"];
  const taps = (t: Partial<Taps>, o: Record<string, unknown> = {}) => h(ConceptDayTaps, { taps: { figures: [], merges: [], kern: [], conflicts: [], ...t }, language: "german",
    onTap: rec("tap"), names: new Map([["M4", "Statistik I"]]), ...o });
  const M_ = (n: ReactNode) => renderToStaticMarkup(h(React.Fragment, null, n));
  check("DE: per proposal its module, „Zusammenführen? „{a}“ und „{b}“ (VL {n}/{m})“, both buttons; then „+{k} weitere in der Bibliothek“",
    eq(lis(M_(taps({ merges: M, mergesMore: 2 }))), ["Statistik II Zusammenführen? „Standardabweichung“ und „Streuung (SD)“ (VL 2/5) Zusammenführen Getrennt lassen",
      "Statistik I Zusammenführen? „Varianz“ und „Stichprobenvarianz“ (VL 1/3) Zusammenführen Getrennt lassen", "+2 weitere in der Bibliothek"]), lis(M_(taps({ merges: M, mergesMore: 2 }))));
  check("EN", eq(lis(M_(taps({ merges: M.slice(0, 1), mergesMore: 1 }, { language: "english" }))), ["Statistik II Merge? “Standardabweichung” and “Streuung (SD)” (lecture 2/5) Merge Keep separate",
    "+1 more in the library"]));
  const node = taps({ merges: M, mergesMore: 2, mergesMoreKey: "3|Statistik I" }), fig = { factId: "f1", lectureId: "L1", lectureNo: 1, moduleCode: "M5", page: 7, text: "" };
  const presses = (n: ReactNode) => hosts(n).filter((e) => e.type === "button").map((b) => { calls.length = 0; (b.props.onClick as () => void)(); return calls.join(""); });
  const pressed = presses(node);
  check("onTap: merge / separate with the proposal's id, the more line with the hidden ones' module key", eq(pressed, ['tap("merge","E1","merge")', 'tap("merge","E1","separate")',
    'tap("merge","E4","merge")', 'tap("merge","E4","separate")', 'tap("merge","3|Statistik I","open")']), pressed);
  const spread = presses(taps({ merges: M, mergesMore: 4 }));
  check("the more line of proposals across modules (no key) opens the library", spread.at(-1) === 'tap("merge","","open")' && spread.length === 5, spread);
  const html = M_(node);
  check("rows are focus homes, their buttons described by the line", (html.match(/<li data-focus-home=""/g) ?? []).length === 3
    && (html.match(/aria-describedby="concept-merge-E1"/g) ?? []).length === 2 && html.includes('<p id="concept-merge-E1"'));
  check("after the P13 lines", lis(M_(taps({ figures: [fig], merges: M.slice(0, 1) })))[0].startsWith("1 Abbildungs-Fakt"));
  check("no more line without a count", ![M_(taps({ merges: M })), M_(taps({ merges: M, mergesMore: 0 })), M_(taps({ merges: M, mergesMoreKey: "3|Statistik I" }))]
    .some((x) => x.includes("weitere")));
  check("nothing: all empty (a count alone shows nothing)", M_(taps({ mergesMore: 3 })) === "" && M_(taps({})) === "");
  check("a derived code without a name: no head", lis(M_(taps({ merges: [mt("E5", "Median", "Zentralwert", 1, 2, { moduleCode: "S:statistik-ii", moduleName: undefined })] }, { names: undefined })))[0]
    .startsWith("Zusammenführen? „Median“"));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptgraphdb (the graph views): all checks passed");
