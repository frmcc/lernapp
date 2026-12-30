"use client";
// ConceptGraph: a team module card's „Zusammenhänge“ (book §6.7, P15; list-first, no canvas) — the merge proposals waiting for his
// „Zusammenführen“ / „Getrennt lassen“, then the module's edges by group with „Kein Zusammenhang“. Exports ConceptGraph (calls
// useConceptGraph) and ConceptGraphSection (the content from the hook's result). A tap that takes its proposal or row away never
// leaves the focus on the page body (`library-sync.ts › graphFocusHomes`).

import { useEffect, useRef } from "react";
import { useConceptGraph, type UseConceptGraphResult } from "@/hooks/useConceptGraph";
import type { SheetHost } from "@/hooks/useConceptSheetUpload";
import { moduleTag } from "@/lib/concepts/concept-labels";
import type { EdgeType } from "@/lib/concepts/concept-facts";
import { graphFocusHomes } from "@/lib/concepts/library-sync";
import type { EdgeView, MergeProposalView, NodeRef } from "@/lib/concepts/library-views";

const GHOST = "h-11 px-3 rounded-[10px] text-[12.5px] font-semibold text-ink-600 hover:text-ink-900 hover:bg-paper-2 inline-flex items-center transition-colors";
const LINE = "text-[12.5px] leading-snug";

/** The edge groups in their order (book §6.7): every edge type in exactly one. */
const GROUPS: { types: readonly EdgeType[]; de: string; en: string }[] = [
  { types: ["CONFUSED_WITH"], de: "Verwechslungsgefahr", en: "Easily confused with" },
  { types: ["RIVAL_OF"], de: "Rivalisierende Theorien", en: "Rival theories" },
  { types: ["EVIDENCE_FOR", "EVIDENCE_AGAINST"], de: "Belege", en: "Evidence" },
  { types: ["EXPLAINS"], de: "Erklärt", en: "Explains" },
  { types: ["USES_METHOD"], de: "Methodenblick", en: "Methods lens" },
  { types: ["DEPENDS_ON"], de: "Baut auf", en: "Builds on" },
  { types: ["SAME_AS", "EXTENDS"], de: "Dasselbe / erweitert", en: "Same / extends" },
];
/** A merge's own edges: never „Kein Zusammenhang“ (the route refuses it; „Getrennt lassen“ decides a proposal). */
const MERGE_TYPES: ReadonlySet<EdgeType> = new Set<EdgeType>(["SAME_AS", "EXTENDS"]);
/** The types without a direction — as `concept-graph.ts › SYMMETRIC_EDGE_TYPES` stores them (a server module; the two are pinned
 *  equal in tests/test-concept-graph-ui-3.ts): their rows read „{from} ↔ {to}“, every other type „{from} → {to}“ (VIS15-3). */
export const SYMMETRIC_TYPES: ReadonlySet<EdgeType> = new Set<EdgeType>(["CONFUSED_WITH", "RIVAL_OF"]);
/** A row in words for a screen reader, in its meaning's direction (the linker's FROM → TO, `quiz-concept-link.prompt.ts`). */
const EDGE_WORDS: Record<EdgeType, { de: string; en: string }> = {
  CONFUSED_WITH: { de: "{a} und {b} werden leicht verwechselt", en: "{a} and {b} are easily confused" },
  RIVAL_OF: { de: "{a} und {b} sind rivalisierende Theorien", en: "{a} and {b} are rival theories" },
  EVIDENCE_FOR: { de: "{a} spricht für {b}", en: "{a} is evidence for {b}" },
  EVIDENCE_AGAINST: { de: "{a} spricht gegen {b}", en: "{a} is evidence against {b}" },
  EXPLAINS: { de: "{a} erklärt {b}", en: "{a} explains {b}" },
  USES_METHOD: { de: "{a} nutzt die Methode {b}", en: "{a} uses the method {b}" },
  DEPENDS_ON: { de: "{a} baut auf {b} auf", en: "{a} builds on {b}" },
  SAME_AS: { de: "{a} ist dasselbe Konzept wie {b}", en: "{a} is the same concept as {b}" },
  EXTENDS: { de: "{a} erweitert {b}", en: "{a} extends {b}" },
};
/** A type the table does not know (never sent today): connected, no claim of how. */
const LINKED = { de: "{a} und {b} hängen zusammen", en: "{a} and {b} are connected" };

const quote = (s: string, de: boolean) => (de ? `„${s}“` : `“${s}”`);

/** „(VL {n})“ — „(M4 · VL {n})“ for a node of another module (`moduleTag`: never a derived code); "" with neither. */
function whereOf(n: NodeRef, own: string, de: boolean): string {
  const parts = [n.moduleCode !== own ? moduleTag(n.moduleCode) : "", n.lectureNo > 0 ? (de ? `VL ${n.lectureNo}` : `lecture ${n.lectureNo}`) : ""].filter(Boolean);
  return parts.length ? ` (${parts.join(" · ")})` : "";
}

/** The proposal's sentence (Appendix A „graph“; EXTENDS: `b` builds `a` out). */
function proposalText(p: MergeProposalView, own: string, de: boolean): string {
  const a = `${quote(p.a.name, de)}${whereOf(p.a, own, de)}`, b = `${quote(p.b.name, de)}${whereOf(p.b, own, de)}`;
  if (p.kind === "extends") return de ? `${b} baut ${a} aus.` : `${b} extends ${a}.`;
  return de ? `${a} und ${b} scheinen dasselbe Konzept.` : `${a} and ${b} seem to be the same concept.`;
}

/** „+{k} neue Fakten aus VL {m}“ (the source's lecture); null without a new fact. */
function newFactsText(p: MergeProposalView, de: boolean): string | null {
  const k = p.newFacts, m = p.b.lectureNo;
  if (!(k > 0)) return null;
  const from = m > 0 ? (de ? ` aus VL ${m}` : ` from lecture ${m}`) : "";
  return de ? `+${k} ${k === 1 ? "neuer Fakt" : "neue Fakten"}${from}` : `+${k} new ${k === 1 ? "fact" : "facts"}${from}`;
}

/** „{from} baut auf {to} auf“: a row's sentence, each node with its module where that is not the card's (`moduleTag`). */
export function edgeWords(e: Pick<EdgeView, "type" | "from" | "to">, own: string, de: boolean): string {
  const named = (n: NodeRef) => { const tag = n.moduleCode !== own ? moduleTag(n.moduleCode) : ""; return tag ? `${n.name} (${tag})` : n.name; };
  const words = Object.prototype.hasOwnProperty.call(EDGE_WORDS, e.type) ? EDGE_WORDS[e.type] : LINKED;
  return `${(de ? words.de : words.en).replace(/\{([ab])\}/g, (_, k: string) => named(k === "a" ? e.from : e.to))}.`;
}

/** A node in a row: its name, and a chip where its module is not the card's. */
function GraphNode({ n, own }: { n: NodeRef; own: string }) {
  const tag = n.moduleCode !== own ? moduleTag(n.moduleCode) : "";
  return (
    <>
      <span className="text-ink-900">{n.name}</span>
      {tag && <span className="pill ml-1.5 align-middle">{tag}</span>}
    </>
  );
}

/** The controls a busy proposal or row shows: busy, never `disabled` (a focused button keeps the focus). */
const busyProps = (on: boolean) => ({ "aria-busy": on || undefined, "aria-disabled": on || undefined });

export interface ConceptGraphSectionProps {
  /** The module card's code (`ConceptModuleSummary.moduleCode`): a node of another module shows its own. */
  moduleCode: string;
  language: string;
  /** The card's DOM id base (ConceptModuleCard): the sentences' ids, and the section's row (`aria-controls` `${base}-graph`). */
  base: string;
  /** `useConceptGraph`'s state and controls. */
  graph: UseConceptGraphResult;
}

/**
 * The section's content while it is open: a status region (the first read, a refusal or a failed read), the proposals
 * („Zusammenführen?“: the sentence, „+{k} neue Fakten aus VL {m}“, the proposal's reason; offerable → „Zusammenführen“ and „Getrennt
 * lassen“, waiting → why, and only „Getrennt lassen“), then the edges by group, each row „{from} → {to}“ („↔“ for a symmetric
 * type; `› edgeWords` for a screen reader) with module chips, its note, the basis chip („unbestätigt“ while proposed) and „Kein Zusammenhang“ (a merge's own rows: none; merging: „wird
 * zusammengeführt …“); nothing at all → „Noch keine Zusammenhänge …“. Every control carries its `data-tap` key.
 */
export function ConceptGraphSection({ moduleCode, language, base, graph }: ConceptGraphSectionProps) {
  const de = language !== "english"; // German unless the account is English
  const own = moduleCode.trim();
  const { view, loading, error, busy, merge, separate, removeEdge } = graph;
  const proposals = view?.proposals ?? [];
  const groups = GROUPS.map((g) => ({ ...g, edges: (view?.edges ?? []).filter((e) => g.types.includes(e.type)) })).filter((g) => g.edges.length > 0);
  const removable = (e: EdgeView) => !MERGE_TYPES.has(e.type) && e.state !== "merging";
  // the controls in the order shown: where the focus goes once one of them is gone
  const keys = [
    ...proposals.flatMap((p) => [...(p.waiting ? [] : [`graph:merge:${p.id}`]), `graph:separate:${p.id}`]),
    ...groups.flatMap((g) => g.edges.filter(removable).map((e) => `graph:remove:${e.id}`)),
  ];
  // The focus (the lecture detail's VIS13-1 pattern): the `data-tap` key of the control that has it or was just tapped ("" an
  // untagged one), null once it left the section by his hand. A render that took that control away hands the focus to the first
  // of its homes that takes it — the section's own row is the card's, its `aria-controls` names this panel.
  const rootRef = useRef<HTMLDivElement>(null);
  const focusKey = useRef<string | null>(null);
  const keysRef = useRef<readonly string[]>([]);
  useEffect(() => {
    const before = keysRef.current;
    keysRef.current = keys;
    const root = rootRef.current, doc = root?.ownerDocument, active = doc?.activeElement;
    if (!root || !doc || (active && active !== doc.body && active.tagName !== "MAIN")) return;
    for (const key of graphFocusHomes(focusKey.current, before)) {
      const home = key === "graph:toggle"
        ? doc.querySelector<HTMLElement>(`[data-tap="graph:toggle"][aria-controls="${base}-graph"]`)
        : root.querySelector<HTMLElement>(`[data-tap="${key}"]`);
      home?.focus({ preventScroll: true });
      if (home && doc.activeElement === home) return; // one that cannot take the focus is passed over
    }
  });

  const empty = !loading && !error && proposals.length === 0 && groups.length === 0;
  return (
    <div
      ref={rootRef}
      onFocus={(e) => { focusKey.current = e.target.getAttribute("data-tap") ?? ""; }}
      onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) focusKey.current = null; }}
      // a tap also where a press does not focus its button (Safari)
      onClick={(e) => { const b = (e.target as Element).closest("button"); if (b) focusKey.current = b.getAttribute("data-tap") ?? ""; }}
    >
      {/* the first read and a refusal's or a failed read's sentence: one polite region, there before either (no height while empty) */}
      <div role="status" aria-live="polite">
        {loading && !view && <p className={`mb-3 ${LINE} text-ink-400`}>{de ? "Zusammenhänge werden geladen …" : "Loading connections …"}</p>}
        {error && <p data-tap="graph:error" tabIndex={-1} className={`mb-3 ${LINE} text-(--grade-fail-text) outline-none`}>{error}</p>}
      </div>

      <div className="flex flex-col gap-4">
        {empty && (
          <p className="text-[13px] leading-snug text-ink-600">
            {de ? "Noch keine Zusammenhänge — sie entstehen mit weiteren Vorlesungen." : "No connections yet — they appear as more lectures arrive."}
          </p>
        )}

        {proposals.length > 0 && (
          <div>
            <p className="caps-label mb-1.5">{de ? "Zusammenführen?" : "Merge?"}</p>
            <ul className="flex flex-col gap-2">
              {proposals.map((p) => {
                const sentence = `${base}-merge-${p.id}`, on = busy.has(p.id), more = newFactsText(p, de);
                return (
                  <li key={p.id} className="rounded-[12px] border border-(--hairline-card) px-3.5 py-3">
                    <p id={sentence} className="text-[13px] leading-snug text-ink-900 break-words tnum">{proposalText(p, own, de)}</p>
                    {more && <p className={`mt-1 ${LINE} text-ink-600 tnum`}>{more}</p>}
                    {p.note.trim() && <p className={`mt-1 ${LINE} text-ink-600 break-words`}>{p.note.trim()}</p>}
                    {p.waiting && (
                      <p className={`mt-1 ${LINE} text-ink-400`}>
                        {p.waiting === "build"
                          ? (de ? "Wartet, bis beide Karten gebaut sind." : "Waits until both cards are built.")
                          : (de ? "Wartet auf eine laufende Zusammenführung." : "Waits for a merge in progress.")}
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {!p.waiting && (
                        <button
                          type="button"
                          data-tap={`graph:merge:${p.id}`}
                          aria-describedby={sentence}
                          {...busyProps(on)}
                          onClick={() => { void merge(p.id); }}
                          className={`btn-secondary h-11 px-3.5 text-[13px] inline-flex items-center whitespace-nowrap ${on ? "cursor-wait" : "cursor-pointer"}`}
                        >
                          {de ? "Zusammenführen" : "Merge"}
                        </button>
                      )}
                      <button
                        type="button"
                        data-tap={`graph:separate:${p.id}`}
                        aria-describedby={sentence}
                        {...busyProps(on)}
                        onClick={() => { void separate(p.id); }}
                        className={`${GHOST} ${on ? "cursor-wait" : "cursor-pointer"}`}
                      >
                        {de ? "Getrennt lassen" : "Keep separate"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {groups.map((g) => (
          <div key={g.de}>
            <p className="caps-label mb-1">{de ? g.de : g.en}</p>
            <ul>
              {g.edges.map((e) => {
                const on = busy.has(e.id), against = e.type === "EVIDENCE_AGAINST", evidence = against || e.type === "EVIDENCE_FOR";
                return (
                  <li key={e.id} className="py-2.5 border-t border-(--hairline-card) first:border-t-0 flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
                    <div className="flex-1 min-w-0">
                      {/* the row as he sees it — „↔“ for a symmetric type, else „→“ in its meaning's direction — and in words (VIS15-3) */}
                      <p className="text-[13px] leading-snug text-ink-600 break-words">
                        <span aria-hidden="true">
                          {evidence && <span className="font-semibold text-ink-900">{against ? "−" : "+"} </span>}
                          <GraphNode n={e.from} own={own} />{SYMMETRIC_TYPES.has(e.type) ? " ↔ " : " → "}<GraphNode n={e.to} own={own} />
                        </span>
                        <span className="sr-only">{edgeWords(e, own, de)}</span>
                      </p>
                      {e.note.trim() && <p className={`mt-0.5 ${LINE} text-ink-600 break-words`}>{e.note.trim()}</p>}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="pill">{e.basis === "source" ? (de ? "laut Folie" : "per slide") : (de ? "Denkverbindung" : "reasoning link")}</span>
                        {e.state === "proposed" && <span className="pill">{de ? "unbestätigt" : "unconfirmed"}</span>}
                      </div>
                      {e.state === "merging" && <p className={`mt-1 ${LINE} text-ink-400`}>{de ? "wird zusammengeführt …" : "merging …"}</p>}
                    </div>
                    {removable(e) && (
                      <button
                        type="button"
                        data-tap={`graph:remove:${e.id}`}
                        {...busyProps(on)}
                        onClick={() => { void removeEdge(e.id); }}
                        className={`${GHOST} self-start shrink-0 ${on ? "cursor-wait" : "cursor-pointer"}`}
                      >
                        {de ? "Kein Zusammenhang" : "Not related"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface ConceptGraphProps {
  /** The module card's code (`ConceptModuleSummary.moduleCode`); a module without one reads nothing. */
  moduleCode: string;
  language: string;
  /** The desk's re-reads after a tap (the card's `sheetHost`); absent: only the graph is read anew. */
  host?: SheetHost;
  /** The card's DOM id base (ConceptModuleCard). */
  base: string;
}

/** „Zusammenhänge“ of one team module: ConceptModuleCard renders it while that section is open (the graph is read as it opens). */
export function ConceptGraph({ moduleCode, language, host, base }: ConceptGraphProps) {
  const graph = useConceptGraph({ active: moduleCode.trim() !== "", moduleCode, language, host });
  return <ConceptGraphSection moduleCode={moduleCode} language={language} base={base} graph={graph} />;
}
