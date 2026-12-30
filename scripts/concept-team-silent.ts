// dev · Konzept-Lernen team preview: measure.txt's silent pages and units (unplanned sparse pages, read pages in no unit, units without a kept fact)
/**
 * [P9h5, SYS10-7 (3) — knowledge-K10-2, fixes-ACC10-9] The hard bar „no unread slide or Reader part silent“ (the P9 exit
 * criterion) is judged from measure.txt, which named nothing of what run 10 (Statistik I, P9h4) left empty: the screenshots
 * p9, p11–p15 were never planned for the transcriber (a running sub-heading, „Beispiel: Brustkrebs-Screening bei Frauen“, and
 * their captions kept them at 10–20 body words, over `src/lib/concepts/concept-page-model.ts › BODY_SPARSE_WORDS`); p16 (the
 * RWI's „20 – 30%“ question) and p29 (the Übung grid) lay in no unit and no skip, so no builder saw them; 8 of 25 units ended
 * without a kept fact. Run 9 (Hämatologie) left p24's transcript in no unit and 4 of 63 units empty, unnamed as well.
 * `silentOf` is pure over preview.json (each page's text and flags; since P9e each task's pages; the lectures' K1 records, the
 * units and facts); `silentLines` prints its block under the transcriber lines (`scripts/concept-team-measure.ts › measureLines`):
 *   - sparse pages not planned for the transcriber: read (no trusted SKIP, not in K1's unread ranges), asked by no transcriber
 *     task, at most `SPARSE_UNPLANNED_WORDS` body words as the P9h5 extractor counts them (a PDF page without its running lines,
 *     `src/lib/concepts/concept-page-model.ts › runningLinesOf`; a Word page as stored), split by a kept fact on them; a
 *     textless or figure-heavy page and a figure the Reader listed are marked. preview.json keeps no figure area, so the line
 *     says where a picture may hold what a page says, not that it does (run 10's p22: four pictures over four goal words);
 *   - read pages in no unit and no skip (the coverage's rule, `src/lib/concepts/concept-silent-content.ts › unassignedPages`,
 *     over the units' ranges as the store builds them): given to a gap build, else holding a kept fact, else silent — with its
 *     words, the facts that landed there and a stored transcript;
 *   - units without a kept fact, any tier (a gap build's own unit marked), each with why its written facts went (`dropReason`);
 *     then the units whose kept facts are none teachable (figure_pending waits for his tap) — together the run's empty units;
 *   - [P9h6, run-13 S3] the open lines of pages with kept facts (`src/lib/concepts/concept-open-lines.ts › openLinesIn`, the
 *     coverage's own rule, over the run's final facts): what their builders left unwritten — given to a gap build, else unplanned
 *     (run 13: p26's QUALITATIV/QUANTITATIV lines, E13 MAJOR; p25's criteria, E10; p17's Basisrate — unnamed in its measure).
 * `dropReason` moved here verbatim from scripts/concept-team-measure.ts (R17, that file at its cap): the units line reads it too.
 */
import { KEPT } from "./concept-team-accounting";
import { BODY_SPARSE_WORDS, bodyWordsOf, runningLinesOf } from "../src/lib/concepts/concept-page-model";
import { unassignedPages, unitSpansOf, type UnitSpan } from "../src/lib/concepts/concept-silent-content";
import { openLinesIn } from "../src/lib/concepts/concept-open-lines";
import type { PreviewFact, PreviewRun, PreviewSource } from "./concept-team-report";

/** Why a fact was dropped, as a table key: the note's first reason („slots:qualifier_missing“,
 *  „anchor:not_found“, „cap:T3“, „partly“, „duplicate“, „no_content“ …). */
export function dropReason(f: Pick<PreviewFact, "status" | "note">): string {
  if (f.status === "duplicate") return "duplicate";
  const first = (f.note ?? "").split(",")[0].trim();
  if (!first) return "(no note)";
  if (/^duplicate/.test(first)) return "duplicate";
  const m = /^([a-z_]+)(?::\s*([A-Za-z0-9_]+))?/.exec(first);
  if (!m) return first.slice(0, 40);
  return ["slots", "anchor", "cap", "cap_unit", "cap_figure"].includes(m[1]) && m[2] ? `${m[1]}:${m[2]}` : m[1];
}

/**
 * [P9h5, SYS10-7 (3)] An unplanned read page with at most this many body words (running lines aside) is named: twice the
 * planner's line holds a screenshot's caption — run 10's p12 keeps 16 body words without its running sub-heading, p13 and p14
 * keep 14 — while no unplanned read page of runs 7–9 (Hämatologie) or 11 (Psychosomatik) holds so few (the thinnest:
 * Hämatologie's p37 and p58 at 18, Psychosomatik's p10 at 26).
 */
export const SPARSE_UNPLANNED_WORDS = 2 * BODY_SPARSE_WORDS;

/** What the block reads of a saved run (`scripts/concept-team-measure.ts › MeasureExtras`: since P9e each task's pages). */
export type SilentRun = Pick<PreviewRun, "tasks" | "lectures" | "units" | "facts" | "transcribed"> & { taskPages?: Record<string, number[]> };
/** A page as the block names it: its label (the page number; „2:14“, its source's place first, when the upload has more than
 *  one source) and its notes (body words and marks; words, landed facts, a stored transcript). */
export interface SilentPage { page: string; notes: string[] }
/** A unit as the block names it; `gap`: a gap build's own (its lecture's K1 record lacks it); `facts`: its written facts by why
 *  none was kept (`dropReason`, else the status), or, for a unit whose kept facts are none teachable, its kept facts by status. */
export interface SilentUnit { tier: string; name: string; pages: string; kern: boolean; gap: boolean; facts: { reason: string; n: number }[] }
/** [P9h6, run-13 S3] A page's open lines as the block names them: its label, how many, and whether a gap build had the page
 *  (null for a run saved before P9e, which keeps no task pages). */
export interface SilentOpen { page: string; lines: number; gap: boolean | null }
/** [P9h5] What the unread bar asks about (`silentOf`): the sparse pages no transcriber asked, by a kept fact on them; the read
 *  pages in no unit and no skip (`gap` null for a run saved before P9e, which keeps no task pages); of all `units` those without
 *  a kept fact (`empty`) and those whose kept facts are none teachable (`untaught`); [P9h6] the open lines of pages with kept facts
 *  (`open`, page order). */
export interface Silent {
  sparse: { quiet: SilentPage[]; kept: SilentPage[] };
  unassigned: { gap: string[] | null; kept: string[]; silent: SilentPage[] };
  units: number; empty: SilentUnit[]; untaught: SilentUnit[]; open: SilentOpen[];
}

/** A transcriber key's source (`concept-transcribe.ts`: `transcribe:<sourceId>:<part>…`). */
const TRANSCRIBE = /^transcribe:([^:]+):/;
type PageRef = { sourceId: string; page: number };
interface K1 { skips: PageRef[]; unread: PageRef[]; figures: (PageRef & { type: string })[]; units: Record<string, { sourceId?: unknown; alsoPages?: unknown } | undefined> }
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const isRef = (x: unknown): x is PageRef => !!x && typeof (x as PageRef).sourceId === "string" && Number.isInteger((x as PageRef).page);

/** A lecture's K1 record (`src/lib/concepts/concept-knowledge-store.ts › K1Record`) as far as the block reads it: the trusted
 *  skips, the unread ranges as pages, the figures the Reader listed, its units by handle. Empty parts for a record without them. */
function k1Of(coverage: Record<string, unknown> | null | undefined): K1 {
  const k1 = (coverage?.k1 ?? {}) as Record<string, unknown>;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const unread = list(k1.uncovered).flatMap((r) => {
    const { sourceId, from, to } = (r ?? {}) as { sourceId?: unknown; from?: unknown; to?: unknown };
    if (typeof sourceId !== "string" || typeof from !== "number" || typeof to !== "number" || !Number.isInteger(from) || !Number.isInteger(to)) return [];
    return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => ({ sourceId, page: from + i }));
  });
  const figures = list(k1.figures).filter((f): f is PageRef & { type: string } => isRef(f) && typeof (f as { type?: unknown }).type === "string");
  return { skips: list(k1.skips).filter(isRef), unread, figures, units: k1.units && typeof k1.units === "object" ? (k1.units as K1["units"]) : {} };
}

/**
 * [P9h5, SYS10-7 (3)] What the unread bar asks about (`Silent`), pure over preview.json; null for a run without units (it never
 * reached the Reader's join). A fact without a source counts on the upload's one source. The units' ranges are the coverage's
 * (`src/lib/concepts/concept-upload-store.ts › computeAndStoreCoverage`): from `pageFrom` (else 1) to `pageTo`, on the unit's K1
 * source, else its first fact's, else the first source. A gap task's pages are numbers in preview.json (no source), so in an
 * upload of several sources a page whose number a gap build planned counts as given to it.
 */
export function silentOf(sources: readonly Pick<PreviewSource, "id" | "format" | "pages">[], run: SilentRun): Silent | null {
  if (!run.units.length) return null;
  const key = (sourceId: string, page: number) => `${sourceId}|${page}`;
  const k1 = new Map(run.lectures.map((l) => [l.id, k1Of(l.coverage)]));
  const records = [...k1.values()];
  const skips = records.flatMap((r) => r.skips), unread = records.flatMap((r) => r.unread);
  const off = new Set([...skips, ...unread].map((p) => key(p.sourceId, p.page)));
  const figure = new Map(records.flatMap((r) => r.figures).map((f) => [key(f.sourceId, f.page), f.type]));
  const only = sources.length === 1 ? sources[0].id : null;
  const kept = new Set<string>(), landed = new Map<string, number>(), firstSource = new Map<string, string>(), byUnit = new Map<string, PreviewFact[]>();
  for (const f of run.facts) {
    byUnit.set(f.unitId, [...(byUnit.get(f.unitId) ?? []), f]);
    if (f.sourceId && !firstSource.has(f.unitId)) firstSource.set(f.unitId, f.sourceId);
    const s = f.sourceId ?? only;
    if (!s) continue;
    landed.set(key(s, f.page), (landed.get(key(s, f.page)) ?? 0) + 1);
    if (KEPT.has(f.status)) kept.add(key(s, f.page));
  }
  const asked = new Set<string>();
  for (const t of run.tasks) {
    const s = TRANSCRIBE.exec(t.key)?.[1];
    if (t.role === "transcriber" && s) for (const p of run.taskPages?.[t.key] ?? []) asked.add(key(s, p));
  }
  const gapPages = run.taskPages ? new Set(Object.entries(run.taskPages).filter(([k]) => /^gap:/.test(k)).flatMap(([, ps]) => ps)) : null;
  const transcribed = new Set((run.transcribed ?? []).flatMap((s) => s.pages.map((p) => key(s.sourceId, p))));
  // [P9h5 review, FID-3] a twin's far range counts as the unit's (`unitSpansOf`), as in the coverage
  const spans: UnitSpan[] = run.units.flatMap((u) => unitSpansOf(u, [k1.get(u.lectureId)?.units[u.handle]?.sourceId, firstSource.get(u.id), sources[0]?.id], k1.get(u.lectureId)?.units[u.handle]?.alsoPages));
  const loose = unassignedPages(sources.flatMap((s) => s.pages.map((p) => ({ sourceId: s.id, page: p.page }))), spans, skips, unread);
  const out: Silent = { sparse: { quiet: [], kept: [] }, unassigned: { gap: gapPages ? [] : null, kept: [], silent: [] }, units: run.units.length, empty: [], untaught: [], open: [] };
  // [P9h6, run-13 S3] The open lines over the final facts (a fact without a source on the upload's one source) on every page with a
  // kept text fact — the coverage reads its content pages only, so a page under its word floor shows here as unplanned.
  const label = (sourceId: string, page: number) => (sources.length > 1 ? `${sources.findIndex((s) => s.id === sourceId) + 1}:${page}` : String(page));
  out.open = openLinesIn(
    sources.flatMap((s) => s.pages.map((p) => ({ sourceId: s.id, page: p.page, text: p.text ?? "", title: p.title ?? "", pictureBody: p.pictureBody }))),
    run.facts.flatMap((f) => { const sourceId = f.sourceId ?? only; return sourceId ? [{ ...f, sourceId }] : []; }),
  ).map((o) => ({ page: label(o.sourceId, o.page), lines: o.lines.length, gap: gapPages ? gapPages.has(o.page) : null }));
  sources.forEach((s, i) => {
    const pages = [...s.pages].sort((a, b) => a.page - b.page);
    const running = s.format === "pdf" ? runningLinesOf(pages.map((p) => p.text ?? "")) : null;
    pages.forEach((p, j) => {
      const k = key(s.id, p.page), name = sources.length > 1 ? `${i + 1}:${p.page}` : String(p.page);
      if (off.has(k)) return;
      const body = running ? bodyWordsOf(p.text ?? "", p.header ?? null, running[j]) : p.bodyWords ?? p.words ?? 0;
      if (!p.pictureBody && !p.largeFigure && !asked.has(k) && body <= SPARSE_UNPLANNED_WORDS) {
        const marks = [p.textless ? "textless" : "", p.figureHeavy ? "figure-heavy" : "", figure.has(k) ? `Reader: ${figure.get(k)}` : ""];
        (kept.has(k) ? out.sparse.kept : out.sparse.quiet).push({ page: name, notes: [String(body), ...marks.filter(Boolean)] });
      }
      if (!loose.has(k)) return;
      if (gapPages?.has(p.page)) out.unassigned.gap?.push(name);
      else if (kept.has(k)) out.unassigned.kept.push(name);
      else {
        const n = landed.get(k) ?? 0, notes = [plural(p.words ?? 0, "word"), n ? `${plural(n, "fact")} landed, none kept` : "", transcribed.has(k) ? "transcript read" : ""];
        out.unassigned.silent.push({ page: name, notes: notes.filter(Boolean) });
      }
    });
  });
  const tally = (xs: readonly string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())]
    .map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason));
  const num = (handle: string) => Number(/\d+/.exec(handle)?.[0] ?? Infinity);
  const units = [...run.units].sort((a, b) => (a.pageFrom ?? Infinity) - (b.pageFrom ?? Infinity) || num(a.handle) - num(b.handle) || a.name.localeCompare(b.name));
  for (const u of units) {
    const facts = byUnit.get(u.id) ?? [], mine = facts.filter((f) => KEPT.has(f.status));
    if (facts.some((f) => f.teachable)) continue;
    const record = k1.get(u.lectureId), to = u.pageTo ?? u.pageFrom;
    const why = (f: PreviewFact) => (f.status === "dropped" || f.status === "duplicate" ? dropReason(f) : f.status);
    (mine.length ? out.untaught : out.empty).push({
      tier: u.tier ?? "–", name: u.name, pages: u.pageFrom === null ? "p?" : to !== null && to !== u.pageFrom ? `p${u.pageFrom}–${to}` : `p${u.pageFrom}`,
      kern: u.kern, gap: !!record && Object.keys(record.units).length > 0 && !(u.handle in record.units),
      facts: mine.length ? tally(mine.map((f) => f.status)) : tally(facts.map(why)),
    });
  }
  return out;
}

/** [P9h6, run-13 S3] The open-line line in the bucket line's form, counted in lines: „open lines on pages with kept facts 7
 *  [p17 2, p25 2, p26 2, p28 1] = given to a gap build 0 [] + unplanned 7 […]“; none when the run has none. */
function openLine(open: readonly SilentOpen[]): string[] {
  if (!open.length) return [];
  const sum = (xs: readonly SilentOpen[]) => xs.reduce((n, o) => n + o.lines, 0), list = (xs: readonly SilentOpen[]) => `[${xs.map((o) => `p${o.page} ${o.lines}`).join(", ")}]`;
  const given = open.filter((o) => o.gap === true), rest = open.filter((o) => o.gap !== true);
  return [`  open lines on pages with kept facts ${sum(open)} ${list(open)} = given to a gap build `
    + `${open.some((o) => o.gap === null) ? "– (a run saved before P9e)" : `${sum(given)} ${list(given)}`} + unplanned ${sum(rest)} ${list(rest)}`];
}

/** [P9h5, SYS10-7 (3)] The block as lines under the transcriber lines (`scripts/concept-team-measure.ts › measureLines`): its
 *  three page and unit lines in the bucket line's „N = a + b“ form, each unit on a line of its own; [P9h6] the open-line line
 *  (`openLine`) under the page lines when the run has open lines. None without a block. */
export function silentLines(s: Silent | null): string[] {
  if (!s) return [];
  const pages = (ps: readonly SilentPage[]) => `[${ps.map((p) => (p.notes.length ? `${p.page} (${p.notes.join("; ")})` : p.page)).join(", ")}]`;
  const unit = (u: SilentUnit, what: string) => `    ${u.tier}${u.kern ? " Kern" : ""} „${u.name}“ ${u.pages}${u.gap ? " (gap unit)" : ""} — ${what}`;
  const tally = (u: SilentUnit) => u.facts.map((f) => `${f.reason} ${f.n}`).join(", ");
  const { sparse, unassigned: a } = s, written = (u: SilentUnit) => u.facts.reduce((n, f) => n + f.n, 0);
  return [
    "", "unread bar (P9h5, SYS10-7): pages no transcriber or unit took, units that kept nothing",
    `  sparse pages not planned for the transcriber (body words ≤ ${SPARSE_UNPLANNED_WORDS}, running lines aside — a picture may hold what they say) `
      + `${sparse.quiet.length + sparse.kept.length} = nothing kept ${sparse.quiet.length} ${pages(sparse.quiet)} + a fact kept ${sparse.kept.length} ${pages(sparse.kept)}`,
    `  read pages in no unit and no skip ${(a.gap?.length ?? 0) + a.kept.length + a.silent.length} = given to a gap build `
      + `${a.gap ? `${a.gap.length} [${a.gap.join(", ")}]` : "– (a run saved before P9e)"} + a fact kept ${a.kept.length} [${a.kept.join(", ")}] + silent ${a.silent.length} ${pages(a.silent)}`,
    ...openLine(s.open ?? []),
    `  units without a kept fact (${s.empty.length} of ${s.units}, any tier; nothing written for ${s.empty.filter((u) => !u.facts.length).length})${s.empty.length ? ":" : ""}`,
    ...s.empty.map((u) => unit(u, u.facts.length ? `${written(u)} written, none kept: ${tally(u)}` : "nothing written")),
    `  units whose kept facts are none teachable (${s.untaught.length}; figure_pending waits for his tap)${s.untaught.length ? ":" : ""}`,
    ...s.untaught.map((u) => unit(u, tally(u))),
  ];
}
