// Kontrollfragen and seminar slides attached to a team upload (owner, 2026-10-27; docs/concepts-team-upload.md ›
// "Kontrollfragen und Seminare"): the code checks of the attach reader's reply and the focus plan they give — pure, no I/O,
// no prompt text.
/*
 * No lecture, „VL n“ or concept of its own: TWO independent `attach_reader` calls (`attachStart`, owner B1) map the file onto
 * the lecture's slides (D handles) and concepts (U handles); `verifyAttach` keeps what stands verbatim in each, and
 * `concept-attach-union.ts › unionMappings` joins them. What the mapping wants per concept and per memory row:
 * `concept-focus-plan.ts`; store: `concept-focus-store.ts`; view: `concept-attach-view.ts`.
 */
import type { AttachKind } from "@/lib/concepts/concept-attach-view";
import { unquote } from "@/lib/concepts/concept-blocks";
import { GOAL_MIN_WORDS, goalText } from "@/lib/concepts/concept-goals";
import type { KnowledgePage } from "@/lib/concepts/concept-knowledge";
import { hasPhrase, normalizeDe } from "@/lib/concepts/concept-normalize";
import {
  ATTACH_LEADIN_CHARS, PRACTICE_RE, markPageOf, markerLeads, practiceMark, remarkWeight, type MarkPage,
} from "@/lib/concepts/concept-practice-cues";
import { findQuote } from "@/lib/concepts/concept-reader-upload";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { UPLOAD_PRIORITY } from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";

// SECTIONS (grep "^// §"):
//   §1 Constants and types · §2 The check · §3 The stored mapping

// §1 Constants and types

/** An attached file has at most this many pages. */
export const ATTACH_PAGES_MAX = 40;
/** At most this many files hang at one upload. */
export const ATTACH_PER_UPLOAD_MAX = 4;
/** One file at most this large, by its size before a byte is read. */
export const ATTACH_FILE_MAX_BYTES = 25 * 1024 * 1024;
/** A call's UNITS list holds at most this many concepts. */
export const ATTACH_UNITS_MAX = 120;
/** A call also shows the slides of up to this many later team uploads of the module (foreground only). */
export const ATTACH_LATER_UPLOADS = 2;
/** A module seminar (owner, 2026-11-05: one file mapped onto every team lecture of the module, foreground only): at most
 *  this many per module (a term of weekly seminars), its call's UNITS at most this many concepts and bytes (40 full pages
 *  of the file still fit one command line after them: `src/lib/quiz/team-attach-io.ts › composeAttach`). */
export const ATTACH_PER_MODULE_MAX = 16;
export const ATTACH_MODULE_UNITS_MAX = 600;
export const ATTACH_MODULE_UNITS_BYTES = 40_000;
/** What code keeps at most: questions, parts a question, remarks, extras; slides and units an item. */
export const ATTACH_MAX = { questions: 40, parts: 8, statements: 20, extras: 20, slides: 8, units: 8 } as const;
/** A part's label or an extra's topic has at least this many letters („a)“ alone is none). */
export const ATTACH_LABEL_MIN_LETTERS = 4;
/** A cited slide holding the question repeats it (and is dropped) when it also holds another question of the file, or
 *  fewer than this many characters besides (a „Lernfragen“ slide); else it is the material's slide, titled with it (L5). */
export const ATTACH_REPEAT_REST_CHARS = 40;
/** The synthetic `sourceId` of the attached file's pages in the check. */
export const ATTACH_SOURCE = "attachment";
/** A module seminar's `uploadId` (`ConceptAttachment.scope` "module"): one per module, so the unique index refuses the same
 *  file twice there; it never matches a lecture's upload (a cuid holds no ":"). Readers branch on `scope`, never on this. */
export const moduleAttachKey = (m: { semester: number; subjectMain: string }): string => `module:${m.semester}|${m.subjectMain}`;
/** The two tasks of an attach run (pass 1, pass 2), before every reader of its class (as the goal reader). */
export const ATTACH_KEY = "attach:map";
export const ATTACH_PASS_KEYS = [ATTACH_KEY, `${ATTACH_KEY}:b`] as const;
export const ATTACH_PRIORITY = UPLOAD_PRIORITY.reader + 10;
export type AttachPass = 1 | 2;
export const ATTACH_PASSES: readonly AttachPass[] = [1, 2];

/** A cited slide: file and page. */
export interface AttachSlide { sourceId: string; page: number }
/** A sub-item a), b) … of a question; `units` are concept ids at map time (the plan follows merges). */
export interface AttachPart { label: string; slides: AttachSlide[]; units: string[] }
/** A verified question, K1… in reading order; `solutionPage` is SERVER ONLY, so is `marker`: the MARKER code found beside it
 *  (normalised, "" none), which the union reads again (absent: a mapping before it — its `practice` counts as marked). */
export interface AttachQuestion {
  key: string; no: string | null; text: string; page: number; practice: boolean;
  solutionPage: number | null; slides: AttachSlide[]; units: string[]; parts: AttachPart[]; marker?: string;
}
/** A remark of the file on what counts, S1…; its direction is code's. */
export interface AttachStatement { key: string; quote: string; page: number; weight: "plus" | "minus"; slides: AttachSlide[]; units: string[] }
/** A seminar topic on no slide of the lecture. */
export interface AttachExtra { topic: string; page: number }
/** One generation's verified mapping (`ConceptAttachment.mapping`, SERVER ONLY): `uploads` whose slides the call showed,
 *  target first; `dropped` the parsed blocks code did not keep; `passes` the passes settled so far — recorded or failed
 *  (absent: a mapping of one call, before B1; complete either way: `mappingComplete`). */
export interface AttachMapping {
  gen: number; uploads: string[]; questions: AttachQuestion[]; statements: AttachStatement[]; extras: AttachExtra[]; dropped: number; passes?: AttachPass[];
}
/** Every pass of its generation settled (or a mapping of one call). */
export const mappingComplete = (m: AttachMapping): boolean => !m.passes || ATTACH_PASSES.every((p) => m.passes?.includes(p));
/** The reply as the attach reader's IO parses it (`src/lib/quiz/team-attach-io.ts › parseAttachReply`): texts as written,
 *  handles unresolved. */
export interface AttachReply {
  questions: { no: string | null; page: number | null; text: string; marker: string; solutionPage: number | null; slides: string[]; units: string[] }[];
  parts: { of: string; label: string; slides: string[]; units: string[] }[];
  statements: { page: number | null; quote: string; slides: string[]; units: string[] }[];
  extras: { page: number | null; topic: string }[];
}
/** An attach task's input; `pass` absent is pass 1 (a task queued before B1). */
export type AttachTaskInput = { attachmentId: string; gen: number; pass?: AttachPass };
export const passOf = (input: AttachTaskInput): AttachPass => (input.pass === 2 ? 2 : 1);
/** An attach run's DAG, fixed by code: its TWO `attach_reader` tasks, the same input but the pass, `attach:map` and
 *  `attach:map:b` — no deps, no group, no follow-up; never a call per question, concept or page (root rule 7). */
export function attachStart(input: Omit<AttachTaskInput, "pass">): NewTask[] {
  return ATTACH_PASSES.map((pass, i) => ({
    key: ATTACH_PASS_KEYS[i], role: "attach_reader", priorityClass: PRIORITY_CLASS.uploadFirst, priority: ATTACH_PRIORITY, input: { ...input, pass },
  }));
}
/** The check's other input: the file's pages (`ATTACH_SOURCE`), the slides shown with their uploads (target first), the
 *  call's keyMap (`U<n>` → concept id, `D<n>` → `"<sourceId>|<page>"`). */
export interface AttachVerifyInput {
  gen: number; kind: AttachKind;
  /** A module seminar: `uploads` are the uploads whose concepts the call listed, every one kept in the mapping. */
  scope?: "module";
  uploads: readonly { uploadId: string; sourceIds: readonly string[] }[];
  attachPages: readonly KnowledgePage[]; slidePages: readonly KnowledgePage[];
  keyMap: Readonly<Record<string, string>>;
}

// §2 The check

const wordsOf = (s: string): number => normalizeDe(s).split(" ").filter(Boolean).length;
const lettersOf = (s: string): number => (s.match(/\p{L}/gu) ?? []).length;
const cut = (s: string): string => s.slice(0, 60);
export const rawOf = (p: KnowledgePage): string => `${p.text}\n${p.tableText}`;
const textOf = (p: KnowledgePage): string => normalizeDe(rawOf(p));
export const byPlace = (a: { page: number; at: number }, b: { page: number; at: number }) => a.page - b.page || a.at - b.at;
const WORD = /[a-z0-9]/;
const CUES_ALL = new RegExp(PRACTICE_RE.source, "g");
const NO_PAGE: MarkPage = markPageOf("");
/** Where a normalised phrase first stands on word edges at or after `from` (`concept-normalize.ts › hasPhrase`'s rule). */
export function phraseAt(hay: string, needle: string, from = 0): number {
  const l = WORD.test(needle[0] ?? ""), r = WORD.test(needle[needle.length - 1] ?? "");
  for (let i = needle ? hay.indexOf(needle, from) : -1; i >= 0; i = hay.indexOf(needle, i + 1)) {
    if (!(l && WORD.test(hay[i - 1] ?? "")) && !(r && WORD.test(hay[i + needle.length] ?? ""))) return i;
  }
  return -1;
}
/** Where a verified MARKER stands right after its question (its line or below it, before the next question, at most
 *  ATTACH_LEADIN_CHARS, nothing but cues before it): its end, else -1. */
function markerAfter(text: string, from: number, to: number, marker: string): number {
  const gap = text.slice(from, Math.min(to, from + ATTACH_LEADIN_CHARS)), i = phraseAt(gap, marker);
  return i >= 0 && !WORD.test(gap.slice(0, i).replace(CUES_ALL, "")) ? from + i + marker.length : -1;
}
/** A cited slide's text holding the question repeats it when it holds another of the file's questions too, or little
 *  besides (`ATTACH_REPEAT_REST_CHARS`, L5). */
export function repeatsQuestion(slide: string, question: string, questions: readonly string[]): boolean {
  if (!hasPhrase(slide, question)) return false;
  return questions.filter((n) => hasPhrase(slide, n)).length >= 2 || slide.replace(question, " ").replace(/\s+/g, " ").trim().length < ATTACH_REPEAT_REST_CHARS;
}
type Reading = { page: number; at: number; norm: string };
/**
 * Practice over a file's questions in reading order (`verifyAttach`; `concept-attach-union.ts › unionMappings` again over
 * the union's): code's reading (`concept-practice-cues.ts › practiceMark`, each lead-in from where the previous question on its
 * page ends) or a MARKER found beside it — right below it (the next lead-in then starts past it) or naming the cue its
 * lead-in ends with, mid-line too (`› markerLeads`); its line and MARKER read up to the next question placed past it — a
 * quote placed at the same spot (one that also begins it) never cuts them. `marker`: the one found, "" none; `stray`: a
 * MARKER found nowhere beside it.
 */
export function practiceOver(qs: readonly Reading[], marks: ReadonlyMap<number, MarkPage>, markersOf: (i: number) => readonly string[]) {
  const floor = new Map<number, number>();
  return qs.map((d, i) => {
    const page = marks.get(d.page) ?? NO_PAGE, after = qs.slice(i + 1).find((x) => x.page !== d.page || x.at > d.at);
    const next = after?.page === d.page ? after.at : Infinity;
    const mark = practiceMark(page, d.at, d.norm, floor.get(d.page) ?? 0, next);
    let end = mark.end, practice = mark.practice, marker = "", stray = false;
    for (const m of markersOf(i)) {
      const cue = PRACTICE_RE.test(m), trail = cue ? markerAfter(page.text, d.at + d.norm.length, next, m) : -1;
      if (trail >= 0) end = Math.max(end, trail);
      else if (!(cue && markerLeads(mark.lead, m))) { stray = !(cue && [mark.lead, d.norm, mark.tail].some((t) => hasPhrase(t, m))); continue; }
      practice = true;
      marker ||= m;
    }
    floor.set(d.page, Math.max(floor.get(d.page) ?? 0, end));
    return { practice, marker, stray };
  });
}

/**
 * The mapping code keeps of one reply (every drop warned, nothing repaired): questions verbatim in the file (`findQuote`),
 * the first of a twin, in reading order — practice only by a cue in a marker's place (`concept-practice-cues.ts › practiceMark`)
 * or by its verified MARKER right after it or ending its lead-in (`practiceOver`, kept as `marker`); a MARKER found nowhere
 * beside it ignored; a solution page only ±1; slides and units only keyMap handles, never a slide that repeats the question
 * (`ATTACH_REPEAT_REST_CHARS`); a part under the kept question printed before its label (its OF, when printed, agreeing),
 * else under its OF's, its label on that page ±1; a remark verbatim, its direction `concept-practice-cues.ts › remarkWeight`, a
 * neutral one dropped; a seminar's extra verbatim on its cited page ±1.
 */
export function verifyAttach(reply: AttachReply, input: AttachVerifyInput): { mapping: AttachMapping; warnings: string[] } {
  const warnings: string[] = [];
  const drop = (what: string, why: string) => { warnings.push(`${what}: ${why}`); };
  const pages = [...input.attachPages].sort((a, b) => a.page - b.page);
  const marks = new Map(pages.map((p) => [p.page, markPageOf(rawOf(p))]));
  const norm = new Map([...marks].map(([page, m]) => [page, m.text]));
  const slideText = new Map(input.slidePages.map((p) => [`${p.sourceId}|${p.page}`, textOf(p)]));
  const locate = (text: string, cited: number | null, where: readonly KnowledgePage[] = pages) => {
    const hit = findQuote(text, where, cited === null ? null : { sourceId: ATTACH_SOURCE, page: cited });
    return hit ? { page: hit.page, at: Math.max(0, phraseAt(norm.get(hit.page) ?? "", normalizeDe(text))) } : null;
  };
  const near = (page: number) => pages.filter((p) => Math.abs(p.page - page) <= 1);
  const refOf = (raw: string, kind: "D" | "U", what: string): string | null => {
    const h = raw.trim().toUpperCase(), ref = new RegExp(`^${kind}\\d+$`).test(h) ? input.keyMap[h] : undefined;
    if (ref === undefined) drop(what, `${kind === "D" ? "slide" : "unit"} ${h} unknown — dropped`);
    return ref ?? null;
  };
  const keep = <T>(out: T[], v: T, cap: number, what: string) => { if (out.length < cap) out.push(v); else drop(what, `over ${cap} — dropped`); };

  // the questions
  type Draft = AttachQuestion & { at: number; norm: string; given: string; found: string; handles: string[] };
  const drafts: Draft[] = [];
  const byNo = new Map<string, Draft>();
  for (const q of reply.questions) {
    const text = goalText(q.text), what = `question „${cut(text)}“`;
    const no = q.no?.trim() && q.no.trim() !== "-" ? q.no.trim() : null;
    if (wordsOf(text) < GOAL_MIN_WORDS) { drop(what, `under ${GOAL_MIN_WORDS} words — dropped`); continue; }
    const at = locate(text, q.page);
    if (!at) { drop(what, "not in the file — dropped"); continue; }
    const n = normalizeDe(text);
    const twin = drafts.find((d) => d.norm === n);
    if (no && !byNo.has(no) && twin) byNo.set(no, twin);
    if (twin) { drop(what, "asked twice — the first kept"); continue; }
    const sol = q.solutionPage;
    const solutionPage = sol !== null && Math.abs(sol - at.page) <= 1 && norm.has(sol) ? sol : null;
    if (sol !== null && solutionPage === null) drop(what, `solution page ${sol} not beside it — none`);
    const d: Draft = {
      key: "", no, text, page: at.page, practice: false, solutionPage, slides: [], units: unitsOf(q.units, what), parts: [],
      at: at.at, norm: n, given: q.marker, found: "", handles: q.slides,
    };
    drafts.push(d);
    if (no && !byNo.has(no)) byNo.set(no, d);
  }
  const repeats = (ref: string, question: string): boolean => repeatsQuestion(slideText.get(ref) ?? "", question, drafts.map((d) => d.norm));
  function slidesOf(handles: readonly string[], question: string | null, what: string): AttachSlide[] {
    const out: AttachSlide[] = [];
    for (const raw of handles) {
      const ref = refOf(raw, "D", what), bar = ref?.lastIndexOf("|") ?? -1, page = Number(ref?.slice(bar + 1));
      if (!ref || bar < 1 || !Number.isInteger(page) || page < 1) continue;
      if (question && repeats(ref, question)) { drop(what, `slide ${raw.trim()} repeats the question — dropped`); continue; }
      if (!out.some((x) => `${x.sourceId}|${x.page}` === ref)) keep(out, { sourceId: ref.slice(0, bar), page }, ATTACH_MAX.slides, what);
    }
    return out;
  }
  function unitsOf(handles: readonly string[], what: string): string[] {
    const out: string[] = [];
    for (const raw of handles) {
      const id = refOf(raw, "U", what);
      if (id && !out.includes(id)) keep(out, id, ATTACH_MAX.units, what);
    }
    return out;
  }
  for (const d of drafts) d.slides = slidesOf(d.handles, d.norm, `question „${cut(d.text)}“`);
  drafts.sort(byPlace);
  const markerOf = (d: Draft) => { const m = normalizeDe(unquote(d.given ?? "")); return m && m !== "-" ? [m] : []; };
  practiceOver(drafts, marks, (i) => markerOf(drafts[i])).forEach((r, i) => {
    Object.assign(drafts[i], { practice: r.practice, found: r.marker });
    if (r.stray) drop(`question „${cut(drafts[i].text)}“`, `MARKER „${cut(drafts[i].given)}“ not beside it — ignored`);
  });
  if (drafts.length > ATTACH_MAX.questions) warnings.push(`${drafts.length} questions — the first ${ATTACH_MAX.questions} kept`);
  const kept = drafts.slice(0, ATTACH_MAX.questions);
  kept.forEach((d, i) => { d.key = `K${i + 1}`; });

  // the parts: under the kept question printed last before the label (outside every question's text, on its page ±1; a
  // printed OF must agree), else under OF's question when the label stands beside it — unnumbered and restarted lists too
  const stemOf = (n: string, of: string): Draft | null => {
    for (const p of pages) {
      const t = norm.get(p.page) ?? "";
      for (let i = phraseAt(t, n); i >= 0; i = phraseAt(t, n, i + 1)) {
        if (kept.some((d) => d.page === p.page && i >= d.at && i < d.at + d.norm.length)) continue;
        const q = kept.filter((d) => d.page < p.page || (d.page === p.page && d.at < i)).pop();
        if (q && p.page - q.page <= 1 && (!of || q.no === null || q.no === of) && !q.parts.some((x) => normalizeDe(x.label) === n)) return q;
      }
    }
    return null;
  };
  for (const p of reply.parts) {
    const label = goalText(p.label), what = `part „${cut(label)}“`, of = p.of.trim() === "-" ? "" : p.of.trim();
    if (lettersOf(label) < ATTACH_LABEL_MIN_LETTERS) { drop(what, `under ${ATTACH_LABEL_MIN_LETTERS} letters — dropped`); continue; }
    const placed = stemOf(normalizeDe(label), of);
    const q = placed ?? (of ? byNo.get(of) : undefined);
    if (!q || !kept.includes(q)) { drop(what, `OF ${of || "-"} is no kept question — dropped`); continue; }
    if (!placed && !findQuote(label, near(q.page), { sourceId: ATTACH_SOURCE, page: q.page })) { drop(what, `not beside ${q.key} — dropped`); continue; }
    if (q.parts.some((x) => normalizeDe(x.label) === normalizeDe(label))) { drop(what, `twice in ${q.key} — the first kept`); continue; }
    if (q.parts.length >= ATTACH_MAX.parts) { drop(what, `over ${ATTACH_MAX.parts} parts in ${q.key} — dropped`); continue; }
    q.parts.push({ label, slides: slidesOf(p.slides, q.norm, what), units: unitsOf(p.units, what) });
  }

  // the remarks and the extras
  type Placed<T> = T & { at: number; norm: string };
  const said: Placed<AttachStatement>[] = [];
  for (const s of reply.statements) {
    const quote = goalText(s.quote), what = `statement „${cut(quote)}“`;
    if (wordsOf(quote) < GOAL_MIN_WORDS) { drop(what, `under ${GOAL_MIN_WORDS} words — dropped`); continue; }
    const at = locate(quote, s.page);
    if (!at) { drop(what, "not in the file — dropped"); continue; }
    const n = normalizeDe(quote);
    const weight = remarkWeight(n);
    if (!weight) { drop(what, "neither raises nor lowers — dropped"); continue; }
    if (said.some((x) => x.norm === n)) { drop(what, "twice — the first kept"); continue; }
    said.push({ key: "", quote, page: at.page, weight, slides: slidesOf(s.slides, null, what), units: unitsOf(s.units, what), at: at.at, norm: n });
  }
  said.sort(byPlace);
  if (said.length > ATTACH_MAX.statements) warnings.push(`${said.length} statements — the first ${ATTACH_MAX.statements} kept`);
  const statements = said.slice(0, ATTACH_MAX.statements).map((s, i): AttachStatement => ({
    key: `S${i + 1}`, quote: s.quote, page: s.page, weight: s.weight, slides: s.slides, units: s.units,
  }));

  const topics: Placed<AttachExtra>[] = [];
  if (input.kind !== "seminar" && reply.extras.length) warnings.push(`${reply.extras.length} extras: only a seminar has them — dropped`);
  for (const e of input.kind === "seminar" ? reply.extras : []) {
    const topic = goalText(e.topic), what = `extra „${cut(topic)}“`, cited = e.page;
    if (lettersOf(topic) < ATTACH_LABEL_MIN_LETTERS) { drop(what, `under ${ATTACH_LABEL_MIN_LETTERS} letters — dropped`); continue; }
    const at = locate(topic, cited, cited === null ? pages : near(cited));
    if (!at) { drop(what, "not on its page — dropped"); continue; }
    const n = normalizeDe(topic);
    if (topics.some((x) => x.norm === n)) { drop(what, "twice — the first kept"); continue; }
    topics.push({ topic, page: at.page, at: at.at, norm: n });
  }
  topics.sort(byPlace);
  if (topics.length > ATTACH_MAX.extras) warnings.push(`${topics.length} extras — the first ${ATTACH_MAX.extras} kept`);
  const extras = topics.slice(0, ATTACH_MAX.extras).map((e): AttachExtra => ({ topic: e.topic, page: e.page }));

  const questions = kept.map((q): AttachQuestion => ({
    key: q.key, no: q.no, text: q.text, page: q.page, practice: q.practice, solutionPage: q.solutionPage, slides: q.slides, units: q.units, parts: q.parts,
    marker: q.found,
  }));
  const shown = new Set(Object.entries(input.keyMap).flatMap(([h, ref]) => (/^D\d+$/.test(h) ? [ref.slice(0, ref.lastIndexOf("|"))] : [])));
  const parsed = reply.questions.length + reply.parts.length + reply.statements.length + reply.extras.length;
  const held = questions.reduce((n, q) => n + 1 + q.parts.length, 0) + statements.length + extras.length;
  const uploads = input.uploads.filter((u, i) => input.scope === "module" || i === 0 || u.sourceIds.some((s) => shown.has(s))).map((u) => u.uploadId);
  return { mapping: { gen: input.gen, uploads, questions, statements, extras, dropped: parsed - held }, warnings };
}

// §3 The stored mapping

const isStr = (v: unknown): v is string => typeof v === "string";
const isPage = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;
const strsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : []);
const rowsOf = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
const slidesIn = (v: unknown): AttachSlide[] => rowsOf(v).flatMap((s) => (isStr(s.sourceId) && isPage(s.page) ? [{ sourceId: s.sourceId, page: s.page }] : []));

/** A stored mapping read back: null for "" (none yet), bad JSON or no generation; within it, well-formed entries only. */
export function mappingOf(raw: string | null | undefined): AttachMapping | null {
  let v: unknown;
  try { v = JSON.parse(raw || "null"); } catch { return null; }
  const m = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  if (!m || !isPage(m.gen) || !Array.isArray(m.questions)) return null;
  return {
    gen: m.gen,
    uploads: strsOf(m.uploads),
    questions: rowsOf(m.questions).flatMap((q) => (isStr(q.key) && isStr(q.text) && isPage(q.page) ? [{
      key: q.key, no: isStr(q.no) ? q.no : null, text: q.text, page: q.page, practice: q.practice === true,
      solutionPage: isPage(q.solutionPage) ? q.solutionPage : null, slides: slidesIn(q.slides), units: strsOf(q.units),
      parts: rowsOf(q.parts).flatMap((p) => (isStr(p.label) ? [{ label: p.label, slides: slidesIn(p.slides), units: strsOf(p.units) }] : [])),
      ...(isStr(q.marker) ? { marker: q.marker } : {}),
    }] : [])),
    statements: rowsOf(m.statements).flatMap((s) => (isStr(s.key) && isStr(s.quote) && isPage(s.page) && (s.weight === "plus" || s.weight === "minus")
      ? [{ key: s.key, quote: s.quote, page: s.page, weight: s.weight, slides: slidesIn(s.slides), units: strsOf(s.units) }] : [])),
    extras: rowsOf(m.extras).flatMap((e) => (isStr(e.topic) && isPage(e.page) ? [{ topic: e.topic, page: e.page }] : [])),
    dropped: Number.isInteger(m.dropped) && (m.dropped as number) >= 0 ? (m.dropped as number) : 0,
    ...(Array.isArray(m.passes) ? { passes: ATTACH_PASSES.filter((p) => (m.passes as unknown[]).includes(p)) } : {}),
  };
}
