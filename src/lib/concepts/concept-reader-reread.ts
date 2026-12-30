/**
 * [P9h3, R1] The one re-read of a Reader part that read no page (book §5.2.5 „Reader“, docs/concepts-knowledge.md
 * „Quellenbindung“): before the join, a part whose Abo call stayed under the Reader's unread floor (`READER_UNREAD`,
 * scaled by its page count like `concept-transcribe.ts › unreadFloor`) or most of whose ANCHORs locate on no page of
 * its own range is read ONCE more (`planRereads`: the task `concept-team-dag.ts › rereadKey`, group read, so the join
 * waits for it). The join then reads the re-read's reply in the part's place — the failed read's reply is discarded —;
 * a second failure (unread again, or the re-read's call failed) joins on the first reply as before, with a warning. A
 * part without a reply (its call failed) is never re-read, nor is a part that read, nor a re-read itself.
 *
 * Run 8 (2026-10-03, width 6): reader:2 (p47–69) started within 25 ms of four other attachment calls and got 19,311
 * input tokens (its siblings 45,858 and 48,146; run 7's reader:2 44,874); 19 of its 20 anchors stand on no page; its
 * units, tiers and Kern came from the page titles (Anämien its first Kern proposal, „CDC-Klassifikation der
 * HIV-Infektion“ on no page, AIDS-definierende put on p66). Run 3 (2026-10-01, serial, pro) had one too: reader:0
 * (p1–24) got 19,534 and named 13 units whose 13 anchors are their page titles — they locate, so only the floor sees it.
 *
 * [P9h3 review COR-1] The count alone condemns only a part of `READER_UNREAD.countPages` pages or more whose pages went as
 * a file: a smaller part's read adds too few tokens to tell it from the prompt alone, so its count condemns it only when
 * none of its anchors stands on a body line either (`anchorsOffPart`'s `body`: titles are all a call without the file
 * saw); a Word source's pages go as text (`team-knowledge-io.ts › composeReader`), its count is its text. As built, every
 * read part of ≤ 5 pages (a short rest part, a small upload) was re-read and then joined with a false „read no page twice“.
 *
 * Pure: no I/O. `team-knowledge-reducers.ts › joinReader` reads every reader row of the run with its served count and
 * enqueues what this plans; the `rest` parts of a part that stopped early are `readerRestRange` and `planRestParts` (end of file).
 */
import { ANCHOR_MAX_WORDS, locateAnchor } from "@/lib/concepts/concept-anchor";
import { unquote } from "@/lib/concepts/concept-blocks";
import { fieldText, intsIn, type KnowledgePage, type ReaderPart } from "@/lib/concepts/concept-knowledge";
import { hasPhrase, normalizeDe, tokensOf } from "@/lib/concepts/concept-normalize";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { GROUP, UPLOAD_PRIORITY, readerRestKey, rereadKey, taskKey } from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";

/**
 * [P9h3, R1] The unread floor of an Abo Reader call: `promptTokens` + `pageTokens` per attached page. A Reader call that
 * read no attachment counts its prompt alone — the Reader's prompt, its PAGE_INDEX (≈ 25 tokens a line) and agy's own,
 * ≈ 18.7k + 25 a page: run 8's reader:2 19,311 for 23 pages, run 3's reader:0 19,534 for 24. One that read adds 781–1,263
 * a page: 37,281–51,098 for 23–25 pages (the 19 other parts of runs 1–8 and the two of the eoai preview, Flash 3.8 and pro
 * 3.1). [P9h3 review COR-1] The floor sits about halfway between both lines at every size: the prompt alone (19,500) + 400 a
 * page, well under the 781 a read adds — 28,700 for 23 pages, 29,100 for 24, 31,500 for a full part of 30 (margins ≥ 8.5k
 * both ways on runs 1–8). As built (24,000 + 250 a page) it stood above every read of ≤ 5 pages and, at the deck's least
 * dense 781 a page, of ≤ 9: the review's 5-page rest part, read at 22,730 or 25,140 tokens, lay under its 25,250.
 */
export const READER_UNREAD = {
  promptTokens: 19_500, pageTokens: 400,
  /** [P9h3 review COR-1] From this many pages sent the count alone condemns a part: a 10-page read ≈ 26.8–31.6k against
   *  23,500. Under it a read adds too little (a 1-page read ≈ 19.5–20.0k against 19,900): the count needs anchors none of
   *  which stands on a body line beside it. */
  countPages: 10,
  /** „Most anchors on no page“ is judged from this many checkable anchors on (a reading part: at most 5 of 29 off). */
  minAnchors: 3,
} as const;

/** The floor of a Reader call over `pages` attached pages. */
export const readerUnreadFloor = (pages: number): number => READER_UNREAD.promptTokens + READER_UNREAD.pageTokens * Math.max(0, pages);

/** What served a Reader call, as its task row keeps it (`ConceptTask.provider`, `.inputTokens`). */
export interface ReaderCall { provider?: string | null; inputTokens?: number | null }

const firstWords = (s: string, n: number): string => s.trim().split(/\s+/).slice(0, n).join(" ");
const range = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
const wordKey = (s: string): string => tokensOf(normalizeDe(s)).join(" ");
/** [P9h3 review COR-1] Do an anchor's words stand within its page's title — all a call that saw only the PAGE_INDEX knows? */
const onTitle = (anchor: string, title: string): boolean => {
  const a = wordKey(anchor), t = wordKey(title);
  return !!a && !!t && hasPhrase(t, a);
};

/**
 * [P9h3, R1] The ANCHORs of a part's units, located as the join locates them (`concept-reader-join.ts › reduceReader`:
 * the first ANCHOR_MAX_WORDS words, cited at the unit's first page) but on the pages of the part's own range only.
 * `checked` counts the anchors a read could have put there: a unit whose cited pages in the range (or, with none in it,
 * the range) hold a text-layer page — not textless, no picture body; an anchor read off a picture is no text-layer
 * line. `off` = checked anchors on no page of the range. Run 8's reader:2: 17 of 18 (its anchors on p52 and p64,
 * picture bodies, not checked); every part that read in runs 1–8: at most 5 of 29. [P9h3 review COR-1] `body` = checked
 * anchors that locate and whose words do not all stand in the title of the page they locate on (`onTitle`): run 3's
 * unread reader:0 anchored its units on their page titles, which locate.
 */
export function anchorsOffPart(part: ReaderPart, pages: readonly KnowledgePage[]): { checked: number; off: number; body: number } {
  const [first, last] = part.pages;
  const own = pages.filter((p) => p.sourceId === part.sourceId && p.page >= first && p.page <= last);
  const text = new Set(own.filter((p) => !p.textless && !p.pictureBody).map((p) => p.page));
  let checked = 0, off = 0, body = 0;
  for (const u of part.reply?.units ?? []) {
    const anchor = fieldText(unquote(u.anchor));
    if (!anchor) continue;
    const cited = intsIn(u.pages).filter((n) => n >= first && n <= last);
    const span = cited.length ? range(Math.min(...cited), Math.max(...cited)) : own.map((p) => p.page);
    if (!span.some((n) => text.has(n))) continue;
    checked++;
    const words = firstWords(anchor, ANCHOR_MAX_WORDS);
    const hit = locateAnchor(words, own, { sourceId: part.sourceId, page: span[0] });
    if (!hit) off++;
    else if (!onTitle(words, own.find((p) => p.page === hit.page)?.title ?? "")) body++;
  }
  return { checked, off, body };
}

/**
 * [P9h3, R1] Why a part read no page — empty when it read (or has no reply to judge): its Abo count under
 * `readerUnreadFloor` of the pages it was sent (only an Abo count is judged, and only one that holds agy's prompt —
 * at least half of `READER_UNREAD.promptTokens`: the API sends the file inline and the scripted stand-in counts its
 * request text alone), or more than half of at least `minAnchors` checked anchors on no page of its range.
 * [P9h3 review COR-1] The count speaks for a part of `countPages` pages or more; under it only beside checked anchors none
 * of which stands on a body line (`anchorsOffPart`). `inline`: its pages went as text (a Word source), never judged by its count.
 */
export function unreadReasons(part: ReaderPart, call: ReaderCall | null | undefined, pages: readonly KnowledgePage[], inline = false): string[] {
  if (!part.reply) return [];
  const [first, last] = part.pages;
  const sent = pages.filter((p) => p.sourceId === part.sourceId && p.page >= first && p.page <= last).length || last - first + 1;
  const out: string[] = [];
  const a = anchorsOffPart(part, pages);
  const n = call?.inputTokens;
  if (!inline && call?.provider === "abo" && typeof n === "number" && n >= READER_UNREAD.promptTokens / 2 && n < readerUnreadFloor(sent)) {
    const count = `${n} input tokens < ${readerUnreadFloor(sent)} for ${sent} page(s)`;
    if (sent >= READER_UNREAD.countPages) out.push(count);
    else if (a.checked > 0 && a.body === 0) out.push(`${count}, none of ${a.checked} anchor(s) on a body line`);
  }
  if (a.checked >= READER_UNREAD.minAnchors && a.off * 2 > a.checked) out.push(`${a.off} of ${a.checked} anchors on no page of ${first}–${last}`);
  return out;
}

/** A reader row as the join reads it: the part, the task input its re-read copies, what served its call. */
export type RereadPart = ReaderPart & { input: unknown; call?: ReaderCall | null };

/**
 * [P9h3, R1] The re-reads the join waits for, and the parts it then joins. `parts`: every reader row of the run (the
 * join's order); a re-read (`rereadKey` of a part's key) is folded into its part. For each part with a reply:
 *   - its re-read ended with a reply that read → the part with the re-read's reply (the first one discarded);
 *   - its re-read failed, or read no page either → the part as it is (its first reply), with a warning;
 *   - no re-read yet and `unreadReasons` names one → a re-read task (the part's input, group read, the Reader's
 *     class and priority), with a warning naming why; the caller returns them and joins later.
 * Every other part joins as it is. Deterministic in the rows: two reducers that plan at once enqueue the same keys.
 * [P9h3 review COR-1] `sources`: the upload's files with their format; a part of one that is no PDF went as text (`inline`).
 */
export function planRereads<P extends RereadPart>(
  parts: readonly P[], pages: readonly KnowledgePage[], sources: readonly { id: string; format: string }[] = [],
): { tasks: NewTask[]; parts: P[]; warnings: string[] } {
  const byKey = new Map(parts.map((p) => [p.key, p]));
  const isReread = (p: P) => [...byKey.keys()].some((k) => rereadKey(k) === p.key);
  const inline = new Set(sources.filter((s) => s.format !== "pdf").map((s) => s.id));
  const reasons = (p: P) => unreadReasons(p, p.call, pages, inline.has(p.sourceId));
  const tasks: NewTask[] = [];
  const joined: P[] = [];
  const warnings: string[] = [];
  for (const p of parts) {
    if (isReread(p)) continue;
    const key = rereadKey(p.key);
    const again = key ? byKey.get(key) : undefined;
    if (!p.reply || !key) { joined.push(p); continue; }
    if (again) {
      const why = again.reply ? reasons(again) : [];
      if (again.reply && !why.length) {
        joined.push({ ...p, reply: again.reply });
        warnings.push(`reader part ${p.key} read again as ${key}: its reply replaces the one that read no page`);
      } else {
        joined.push(p);
        warnings.push(again.reply ? `reader part ${p.key} read no page twice (${key}: ${why.join("; ")}) — it joins on its first reply`
          : `reader part ${key} failed — ${p.key} joins on its first reply, which read no page`);
      }
      continue;
    }
    const why = reasons(p);
    joined.push(p);
    if (!why.length) continue;
    tasks.push({ key, role: "reader", groupKey: GROUP.read, priorityClass: PRIORITY_CLASS.uploadFirst, priority: UPLOAD_PRIORITY.reader, input: p.input as Record<string, unknown> });
    warnings.push(`reader part ${p.key} read no page (${why.join("; ")}) — read once more as ${key}`);
  }
  return { tasks, parts: joined, warnings };
}

// The rest part (moved from concept-reader-join.ts on 2026-10-15: a part's unread pages are a re-read's business)

/**
 * The pages of a source a Reader part left unread, for one `rest` part: when its
 * LAST_PAGE_READ stops more than a page before the part's end, the pages from there (one page
 * overlap) up to the end, at most 30. Null when the part read to its end (or said nothing).
 */
export function readerRestRange(part: ReaderPart, pageCount: number, maxPages = 30): [number, number] | null {
  const last = part.reply?.lastPageRead;
  const end = Math.min(part.pages[1], pageCount);
  if (last == null || last >= end - 1) return null;
  const from = Math.max(part.pages[0], last);
  return [from, Math.min(end, from + maxPages - 1)];
}

/**
 * [follow-up 56d1e31] Rest parts per numbered part of a source, at most. A Word part goes inline up to agy's one command
 * line (`team-knowledge-io.ts › composeReader`) and each rest part starts on the last one's LAST_PAGE_READ: a part of
 * `concept-team-dag.ts › READER_PAGES` (30) pages read down to 9 pages a call (pages up to ~11,000 bytes; tests/
 * test-team-reader-argv.ts §4 — its 3,300-character pages send 25) needs three. With 40 calls per started 30 pages
 * (`docs/concepts-team.md › "Run caps"`) four reads leave the builders their room.
 */
export const READER_RESTS_PER_PART = 3;

/** Is `key` one of a source's rest parts: `readerRestKey`, or a later one keyed by its first page (`planRestParts`)? */
const isRestKey = (key: string, sourceId: string): boolean => key === readerRestKey(sourceId) || key.startsWith(`${readerRestKey(sourceId)}:`);

/**
 * [follow-up 56d1e31] The rest parts the join enqueues next, until every page is read. `parts`: the joined parts (after
 * `planRereads`, so a re-read's reply stands in its part's place); `keys`: every reader row's key. A part that stopped
 * early (`readerRestRange`) — a rest part too — gets a rest part from its LAST_PAGE_READ: the source's first short numbered
 * part `readerRestKey` (one rest part per source, as before), any other `readerRestKey:<first page>`, so a reducer that runs
 * twice plans the same keys. A rest part plans none when it read no page past its first (a reader that never advances
 * cannot loop) or when its source has `READER_RESTS_PER_PART` per numbered part already: its pages stay unread, warned
 * (the join lists them uncovered, `concept-reader-upload.ts › uncoveredRanges`). Pure.
 */
export function planRestParts<P extends ReaderPart>(
  parts: readonly P[], keys: readonly string[], pageCount: ReadonlyMap<string, number>,
): { rests: { key: string; part: P; pages: [number, number] }[]; warnings: string[] } {
  const rests: { key: string; part: P; pages: [number, number] }[] = [];
  const warnings: string[] = [];
  const taken = new Set(keys);
  const rangeOf = (p: P) => readerRestRange(p, pageCount.get(p.sourceId) ?? p.pages[1]);
  for (const p of parts) {
    const pages = rangeOf(p);
    if (!pages) continue;
    const rest = isRestKey(p.key, p.sourceId);
    const numbered = parts.filter((q) => q.sourceId === p.sourceId && !isRestKey(q.key, q.sourceId));
    const key = !rest && numbered.find((q) => rangeOf(q)) === p ? readerRestKey(p.sourceId) : taskKey(readerRestKey(p.sourceId), pages[0]);
    if (taken.has(key)) continue;
    const unread = `pages ${pages[0] + 1}–${pages[1]} stay unread`;
    if (rest && pages[0] <= p.pages[0]) { warnings.push(`reader rest part ${p.key} read no page past ${p.pages[0]} — ${unread}`); continue; }
    const restsOf = parts.filter((q) => q.sourceId === p.sourceId && isRestKey(q.key, q.sourceId)).length + rests.filter((r) => r.part.sourceId === p.sourceId).length;
    if (restsOf >= READER_RESTS_PER_PART * Math.max(1, numbered.length)) { warnings.push(`reader part ${p.key} stopped at page ${pages[0]}: its source has ${restsOf} rest part(s), the most — ${unread}`); continue; }
    taken.add(key);
    rests.push({ key, part: p, pages });
  }
  return { rests, warnings };
}
