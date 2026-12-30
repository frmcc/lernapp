// dev · Konzept-Lernen team preview: measure.txt picture pages (every planned picture page in one bucket, so no page is silent)
/**
 * [P9h4, SYS-18 — knowledge-K9-6] The transcriber line of measure.txt (`scripts/concept-team-measure.ts › measureLines`)
 * names a planned picture page only when its transcript was stored („transcript read on …“) or rejected. A page a served
 * call read whose transcript held nothing beyond its text layer is in neither list: run 9's p31 („Biopause“, read by
 * `transcribe:…:1:s0` as „Biopause“, its layer word — `src/lib/concepts/concept-transcribe.ts › checkTranscripts` accepts
 * it as `text_layer_short 1`, `› transcriptsOf` keeps no line) gave „read on 22 · rejected on 1“ of 24 planned without a
 * word, runs 7 and 8 „read on 21“ missing p11 (its reply: its title line only) and p31. On another deck the same path hides
 * a figure whose transcript only repeats its title. `pageBuckets` puts each planned page, per source, in exactly one bucket,
 * pure over what preview.json carries since P9e (the stored and rejected pages, each transcriber task's pages, status,
 * warnings, the lectures' K1 records):
 *   - transcript read: its transcript is stored (`transcribed`);
 *   - rejected: the guard's last word was no, or its single read was blocked (`transcriptRejected`);
 *   - dropped as a Reader skip: a transcriber's settle dropped its transcript (the warning „pages … skipped by the Reader —
 *     their transcript is dropped“, `src/lib/team/team-transcribe-reducer.ts`);
 *   - read, nothing beyond the text layer: a transcriber task that ended done asked it and its reply held it (no „… not in
 *     the reply“ or „… not transcribed“ warning names it), yet nothing was stored or rejected;
 *   - NOT READ: anything else — no served call read it and no verdict names it (the hard bar's silent page).
 * A page the Reader skipped (a K1 skip) is marked: the join drops a skip's transcript without a warning
 * (`src/lib/concepts/concept-knowledge-store.ts › createTeamLectures`), so a skip in the read-nothing bucket may have held
 * more; it is no content either way. A textless page is marked too: with no layer, „nothing beyond it“ is nothing at all —
 * Psychosomatik (run 11) plans 18 of them. A run saved before P9e (no task pages) or without a planned page has no buckets.
 */
import type { PreviewRun, PreviewSource } from "./concept-team-report";

/** What the buckets read of a saved run: its tasks, lectures and stored pages, and since P9d/P9e its rejected pages and
 *  each task's pages (`scripts/concept-team-measure.ts › MeasureExtras`). */
export type PagesRun = Pick<PreviewRun, "tasks" | "lectures" | "transcribed"> & {
  transcriptRejected?: PreviewRun["transcribed"]; taskPages?: Record<string, number[]>;
};
/** [P9h4] Every planned picture page in one bucket (`pageBuckets`): page labels in page order — the page number, with its
 *  source's place („2:14“) when more than one source plans pages —; `skips` the Reader's skips among them, `textless` the
 *  pages without a text layer. */
export interface PageBuckets {
  planned: number; read: string[]; rejected: string[]; dropped: string[]; layerOnly: string[]; unread: string[]; skips: string[]; textless: string[];
}

/** A transcriber key's source (`concept-transcribe.ts`: `transcribe:<sourceId>:<part>…`). */
const SOURCE_OF = /^transcribe:([^:]+):/;
/** The reducer's warnings naming pages its reply left out, and pages whose transcript a Reader skip dropped. */
const LEFT_OUT = /^pages ([\d, ]+) not (?:in the reply|transcribed)\b/;
const DROPPED = /^pages ([\d, ]+) skipped by the Reader — their transcript is dropped/;
const named = (warnings: readonly string[], re: RegExp): number[] =>
  warnings.flatMap((w) => re.exec(w)?.[1].split(",").map((p) => Number(p.trim())).filter((p) => Number.isInteger(p) && p > 0) ?? []);

/** The Reader's skips in a lecture's K1 record (`coverage.k1.skips`); none in a record without them. */
function skipsOf(coverage: Record<string, unknown>): { sourceId: string; page: number }[] {
  const k1 = coverage.k1 as { skips?: unknown } | null | undefined;
  if (!k1 || !Array.isArray(k1.skips)) return [];
  return k1.skips.filter((s): s is { sourceId: string; page: number } => !!s && typeof s.sourceId === "string" && Number.isInteger(s.page));
}

/** [P9h4, SYS-18] Each planned picture page of the upload in one bucket (`PageBuckets`) — [P9h5] a large figure is planned too
 *  (`concept-page-model.ts › transcriberPagesOf`); null for a run saved before P9e or without a planned page. */
export function pageBuckets(sources: readonly Pick<PreviewSource, "id" | "pages">[], run: PagesRun): PageBuckets | null {
  const planned = sources.map((s, i) => ({ id: s.id, i, pages: s.pages.filter((p) => p.pictureBody || p.largeFigure).sort((a, b) => a.page - b.page) })).filter((s) => s.pages.length);
  const taskPages = run.taskPages;
  if (!taskPages || !planned.length) return null;
  const key = (sourceId: string, page: number) => `${sourceId}|${page}`;
  const of = (list?: PreviewRun["transcribed"]) => new Set((list ?? []).flatMap((s) => s.pages.map((p) => key(s.sourceId, p))));
  const read = of(run.transcribed), rejected = of(run.transcriptRejected), seen = new Set<string>(), dropped = new Set<string>();
  const skips = new Set(run.lectures.flatMap((l) => skipsOf(l.coverage)).map((s) => key(s.sourceId, s.page)));
  for (const t of run.tasks) {
    const sourceId = SOURCE_OF.exec(t.key)?.[1];
    if (t.role !== "transcriber" || !sourceId) continue;
    for (const p of named(t.warnings, DROPPED)) dropped.add(key(sourceId, p));
    if (t.status !== "done" || t.calls <= 0) continue;
    const left = new Set(named(t.warnings, LEFT_OUT));
    for (const p of taskPages[t.key] ?? []) if (!left.has(p)) seen.add(key(sourceId, p));
  }
  const out: PageBuckets = { planned: 0, read: [], rejected: [], dropped: [], layerOnly: [], unread: [], skips: [], textless: [] };
  for (const s of planned) {
    for (const { page, textless } of s.pages) {
      const k = key(s.id, page), label = planned.length > 1 ? `${s.i + 1}:${page}` : String(page);
      const bucket = read.has(k) ? out.read : rejected.has(k) ? out.rejected : dropped.has(k) ? out.dropped : seen.has(k) ? out.layerOnly : out.unread;
      bucket.push(label);
      out.planned++;
      if (skips.has(k)) out.skips.push(label);
      if (textless) out.textless.push(label);
    }
  }
  return out;
}

/** [P9h4, SYS-18] The buckets as the line under the transcriber line: planned = their sum, the read-nothing pages by number
 *  (a Reader skip and a textless page marked), the drop and NOT READ buckets only when they hold a page. None without buckets. */
export function pageBucketLines(b: PageBuckets | null): string[] {
  if (!b) return [];
  const marked = (p: string) => {
    const marks = [b.skips.includes(p) ? "Reader skip" : "", b.textless.includes(p) ? "textless" : ""].filter(Boolean);
    return marks.length ? `${p} (${marks.join(", ")})` : p;
  };
  const list = (pages: readonly string[], mark = true) => `[${pages.map((p) => (mark ? marked(p) : p)).join(", ")}]`;
  const more = (b.dropped.length ? ` + dropped as a Reader skip ${b.dropped.length} ${list(b.dropped, false)}` : "") + (b.unread.length ? ` + NOT READ ${b.unread.length} ${list(b.unread)}` : "");
  return [`  planned ${b.planned} = transcript read ${b.read.length} + rejected ${b.rejected.length} + read, nothing beyond the text layer ${b.layerOnly.length} ${list(b.layerOnly)}${more}`];
}
