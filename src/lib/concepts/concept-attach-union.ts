// The two attach passes as one mapping: a Kontrollfragen or seminar file's generation from its two verified passes (owner
// B1, 2026-10-27; docs/concepts-team-upload.md › "Kontrollfragen und Seminare") — pure, no I/O, no prompt text. Each
// pass's check: `concept-attach.ts › verifyAttach`; the store that joins them: `concept-attach-store.ts ›
// recordAttachPass`.
import {
  ATTACH_MAX, byPlace, phraseAt, practiceOver, rawOf, repeatsQuestion, type AttachMapping, type AttachPart, type AttachQuestion,
  type AttachSlide,
} from "@/lib/concepts/concept-attach";
import type { KnowledgePage } from "@/lib/concepts/concept-knowledge";
import { normalizeDe } from "@/lib/concepts/concept-normalize";
import { markPageOf } from "@/lib/concepts/concept-practice-cues";

const both = <T>(a: readonly T[], b: readonly T[], key: (x: T) => string, cap: number): T[] => {
  const out = [...a];
  for (const x of b) if (out.length < cap && !out.some((y) => key(y) === key(x))) out.push(x);
  return out;
};
const slideKey = (s: AttachSlide) => `${s.sourceId}|${s.page}`;
const hits = <T extends { slides: AttachSlide[]; units: string[] }>(a: T, b: T): T =>
  ({ ...a, slides: both(a.slides, b.slides, slideKey, ATTACH_MAX.slides), units: both(a.units, b.units, String, ATTACH_MAX.units) });

/**
 * One generation's mapping from two verified passes (owner B1): the UNION — a question one printed question of the file
 * whichever way each pass quoted it (the same normalised text, or two quotes of it overlapping on its page: a „?“ left out,
 * „Aufgabe 1:“ kept — the longer quote stays; only where the shorter stands once on its page and overlaps no other entry,
 * never a quote that also begins another printed question; slides ∪, units ∪, parts matched on their normalised label),
 * remarks on their quote, extras on their topic; reading order by place in the file again (at one place the longer quote
 * first, whichever pass it came from), keys K…/S… anew, the caps of one pass; `uploads`
 * ∪, `dropped` the larger count. What hangs on the other questions is read again over the union's (S2 d), as one pass's
 * check reads it: practice (`concept-attach.ts › practiceOver`: code's reading, or a MARKER any quote's pass found beside
 * it; a question stored before `marker`: its own `practice`) and the slides that repeat a question (`› repeatsQuestion`,
 * on `slidePages`, a printed question counted once) — a question one pass missed, or quoted differently, never shifts
 * another's. Idempotent: a pass joined twice changes nothing; two equal passes give that pass.
 */
export function unionMappings(
  a: AttachMapping, b: AttachMapping, attachPages: readonly KnowledgePage[], slidePages: readonly KnowledgePage[] = [],
): AttachMapping {
  const marks = new Map(attachPages.map((p) => [p.page, markPageOf(rawOf(p))]));
  const place = (page: number, s: string) => ({ page, at: phraseAt(marks.get(page)?.text ?? "", normalizeDe(s)) });
  const ordered = <T>(xs: T[], at: (x: T) => { page: number; at: number }, tie?: (p: T, q: T) => number) =>
    xs.map((x, i) => ({ x, i, ...at(x) })).sort((p, q) => byPlace(p, q) || (tie?.(p.x, q.x) ?? 0) || p.i - q.i).map((p) => p.x);
  const qKey = (q: AttachQuestion) => normalizeDe(q.text), pKey = (p: AttachPart) => normalizeDe(p.label);
  const once = (q: AttachQuestion) => phraseAt(marks.get(q.page)?.text ?? "", qKey(q), place(q.page, q.text).at + 1) < 0;
  const quoted = (x: AttachQuestion, y: AttachQuestion) => {
    const s = place(x.page, x.text), t = place(y.page, y.text);
    return s.page === t.page && s.at >= 0 && t.at >= 0 && s.at < t.at + qKey(y).length && t.at < s.at + qKey(x).length
      && once(qKey(x).length < qKey(y).length ? x : y);
  };
  const join = (q: AttachQuestion, o: AttachQuestion): AttachQuestion => {
    const parts = both(q.parts.map((p) => { const t = o.parts.find((x) => pKey(x) === pKey(p)); return t ? hits(p, t) : p; }), o.parts, pKey, ATTACH_MAX.parts);
    return { ...hits(q, o), text: qKey(o).length > qKey(q).length ? o.text : q.text, no: q.no ?? o.no, solutionPage: q.solutionPage ?? o.solutionPage, parts };
  };
  // every quote of one printed question is one question (`of`: the passes' entries joined into it)
  const out = a.questions.map((q) => ({ q, of: [q] }));
  for (const x of b.questions) {
    const twins = out.filter((y) => quoted(y.q, x));
    const e = out.find((y) => qKey(y.q) === qKey(x)) ?? (twins.length === 1 ? twins[0] : undefined);
    if (e) Object.assign(e, { q: join(e.q, x), of: [...e.of, x] });
    else out.push({ q: x, of: [x] });
  }
  const joined = ordered(out, (e) => place(e.q.page, e.q.text), (e, f) => qKey(f.q).length - qKey(e.q).length);
  const norms = joined.map((e) => qKey(e.q)), slideText = new Map(slidePages.map((p) => [slideKey(p), normalizeDe(rawOf(p))]));
  const read = practiceOver(joined.map((e, i) => ({ page: e.q.page, at: Math.max(0, place(e.q.page, e.q.text).at), norm: norms[i] })), marks,
    (i) => joined[i].of.flatMap((x) => (x.marker ? [x.marker] : [])));
  const fresh = (slides: AttachSlide[], i: number) => slides.filter((s) => !repeatsQuestion(slideText.get(slideKey(s)) ?? "", norms[i], norms));
  const statements = a.statements.map((s) => { const o = b.statements.find((x) => normalizeDe(x.quote) === normalizeDe(s.quote)); return o ? hits(s, o) : s; });
  return {
    ...a,
    uploads: both(a.uploads, b.uploads, String, Infinity),
    questions: joined.slice(0, ATTACH_MAX.questions).map(({ q, of }, i) => ({
      ...q, key: `K${i + 1}`, practice: read[i].practice || of.some((x) => x.marker === undefined && x.practice),
      slides: fresh(q.slides, i), parts: q.parts.map((p) => ({ ...p, slides: fresh(p.slides, i) })),
      ...(of.some((x) => x.marker !== undefined) ? { marker: read[i].marker } : {}),
    })),
    statements: ordered(both(statements, b.statements, (s) => normalizeDe(s.quote), Infinity), (s) => place(s.page, s.quote)).slice(0, ATTACH_MAX.statements)
      .map((s, i) => ({ ...s, key: `S${i + 1}` })),
    extras: ordered(both(a.extras, b.extras, (e) => normalizeDe(e.topic), Infinity), (e) => place(e.page, e.topic)).slice(0, ATTACH_MAX.extras),
    dropped: Math.max(a.dropped, b.dropped),
  };
}
