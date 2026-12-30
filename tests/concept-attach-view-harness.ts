/**
 * The harness of suite conceptattach's view files (tests/test-concept-attach-view.ts, -view-2.ts): a checker per file, the
 * visible text and markup of a view (react-dom/server), the host elements of a props-only view with its buttons to press,
 * and the statistics fixtures — a Kontrollfragen sheet and a seminar on the lecture „Skalenniveaus“ (L1, its file S1).
 */
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ChemText from "../src/components/chem/ChemText";
import { ConceptAttachList, type ConceptAttachListProps } from "../src/components/concepts/ConceptAttachList";
import type { AttachItemView, AttachQuestionView } from "../src/lib/concepts/concept-attach-view";

/** `check` counts failures, `texts` compares visible texts, `done` ends the file (exit 1 on any failure). */
export function checker() {
  let failures = 0;
  const check = (name: string, ok: boolean, detail?: unknown) => {
    if (ok) console.log(`  ✓ ${name}`);
    else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
  };
  const texts = (rows: [string, ReactNode, string][]) => { for (const [name, n, want] of rows) check(name, T(n) === want, T(n)); };
  const done = (what: string) => {
    if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
    console.log(`\n${what}: all checks passed`);
  };
  return { check, texts, done };
}

const ENT: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'" };
export const M = (n: ReactNode) => renderToStaticMarkup(h("div", null, n));
/** Visible text: React's text separators dropped, tags as spaces, entities decoded, whitespace collapsed. */
export const T = (n: ReactNode) => M(n).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&(?:amp|lt|gt|quot|#x27);/g, (m) => ENT[m]).replace(/\s+/g, " ").trim();
export const noop = () => {};

type P = Record<string, unknown> & { children?: ReactNode };
/** Host elements of a props-only view, its function children called through (ChemText kept as text). */
export function hosts(node: ReactNode): ReactElement<P>[] {
  const out: ReactElement<P>[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) return n.forEach((c) => walk(c as ReactNode));
    if (!isValidElement<P>(n) || n.type === ChemText) return;
    if (typeof n.type === "function") return walk((n.type as (p: P) => ReactNode)(n.props));
    if (typeof n.type === "string") out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}
export const tap = (els: ReactElement<P>[], key: string) => els.find((e) => e.props["data-tap"] === key);

// ── fixtures: a statistics Kontrollfragen sheet on the lecture „Skalenniveaus“ (L1, its file S1) ──
export const slide = (page: number, lectureId = "L1") => ({ lectureId, sourceId: "S1", page });
export const C = (id: string, name: string) => ({ id, name });
export const Q = (key: string, text: string, o: Partial<AttachQuestionView> = {}): AttachQuestionView =>
  ({ key, text, page: 1, practice: false, slides: [], concepts: [], parts: [], ...o });
export const QUESTIONS: AttachQuestionView[] = [
  Q("K1", "Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz.", { slides: [slide(4), slide(5)], concepts: [C("c1", "Skalenniveaus")] }),
  Q("K2", "Ordnen Sie folgende Variablen einem Skalenniveau zu:", { parts: [
    { label: "Studiengang", slides: [slide(6)], concepts: [C("c2", "Nominalskala")] },
    { label: "Schulnote", slides: [slide(7), slide(8)], concepts: [C("c3", "Ordinalskala")] }] }),
  Q("K3", "Berechnen Sie den Median der Noten 1, 2, 2, 3, 5.", { practice: true }),
  Q("K4", "Wie berechnet man ein Konfidenzintervall?"),
];
export const ITEM = (o: Partial<AttachItemView> = {}): AttachItemView => ({ id: "a1", kind: "kontrollfragen", name: "Kontrollfragen_Skalen.pdf", status: "ready", focusOn: true,
  remapOffered: false, guardOff: false, othersOn: false, questions: QUESTIONS, statements: [], extras: [], dropped: 0, ...o });
export const SEMINAR = ITEM({ id: "a2", kind: "seminar", name: "SE_04.pdf", questions: [], dropped: 2,
  statements: [{ key: "S1", quote: "Die Skalenniveaus sind klausurrelevant.", page: 3, weight: "plus", slides: [slide(4)], concepts: [C("c1", "Skalenniveaus")] },
    { key: "S2", quote: "Die Herleitung der Formel ist nicht klausurrelevant.", page: 5, weight: "minus", slides: [], concepts: [C("c4", "Herleitung")] }],
  extras: [{ topic: "Variablentypen in JASP", page: 11 }] });
export const listOf = (item: AttachItemView, o: Partial<ConceptAttachListProps> = {}, language = "german") => h(ConceptAttachList, {
  item, language, busy: false, armed: false, error: null, onFocus: noop, onRemap: noop, onRetry: noop, onRemove: noop, ...o });

export const R = "Kontrollfragen · Kontrollfragen_Skalen.pdf";
export const QDE = "1. Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz. S. 4 S. 5 → Skalenniveaus 2. Ordnen Sie folgende Variablen einem Skalenniveau zu: "
  + "a) Studiengang — S. 6 → Nominalskala b) Schulnote — S. 7 S. 8 → Ordinalskala 3. Berechnen Sie den Median der Noten 1, 2, 2, 3, 5. Nur Übung — kein Fokus "
  + "4. Wie berechnet man ein Konfidenzintervall? Keine Folie dieser Vorlesung beantwortet sie.";
export const QEN = "1. Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz. p. 4 p. 5 → Skalenniveaus 2. Ordnen Sie folgende Variablen einem Skalenniveau zu: "
  + "a) Studiengang — p. 6 → Nominalskala b) Schulnote — p. 7 p. 8 → Ordinalskala 3. Berechnen Sie den Median der Noten 1, 2, 2, 3, 5. Practice only — no focus "
  + "4. Wie berechnet man ein Konfidenzintervall? No slide of this lecture answers it.";
