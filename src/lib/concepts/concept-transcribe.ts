/**
 * The transcriber of the Konzept-Lernen team engine, pure (decision (b) of 2026-09-29,
 * docs/concepts-team.md): which pages of an upload it reads, its task keys and inputs, and what
 * code keeps of its reply. A picture-body page (`concept-pages.ts › flagPages`: what is left of the
 * page after its running header and footer is a pasted picture) has its printed words read ONCE:
 * one call per source file for all its picture-body pages, split only above
 * `CONCEPT_POLICY.team.transcribePagesPerCall` ([P9h6] a lone call above 6 pages too), starting
 * beside the Reader. The transcript becomes that page's text for anchors (marked „aus Bild
 * gelesen“: anchorKind "image", risk, always the pro verifier, his first-use tap in
 * `concept-image-facts.ts`); pages it could not read stay on the figure path. The prompt-shaped half
 * (compose, parse, `:r1`) is `src/lib/quiz/team-transcribe-io.ts`; the reducer that stores transcripts
 * is the team domain's.
 *
 * [P9d, live-run Must 1] The guard (`checkTranscripts`): a transcript must carry the words of its
 * page's own text layer (the header and title the pair's rule 7 always copies), else it was read
 * from another page or invented; a reply with `TRANSCRIPT_GUARD.rejectReplyFrom` failing pages is
 * rejected whole. Only accepted transcripts leave `transcriptsOf`, so only they reach
 * `concept-anchor.ts › applyTranscripts`. A rejected or content-blocked part is read once more in
 * groups of `RETRANSCRIBE_PAGES_PER_CALL` pages (`planRetranscribeTasks`). A builder's NOTE that
 * doubts a transcript becomes a run warning (`transcriptWarningOf`).
 *
 * [P9e, third-run Must 5] A page still without an accepted transcript after its group — or a page
 * the guard rejected alone in a reply it otherwise accepted — gets ONE read of its own: a one-page
 * PDF slice per call (`planSinglePageTasks`, at most `SINGLE_PAGE_REREADS_MAX` per upload; the
 * container renders no page image, so the slice it is). A page that fails again is named and stays
 * on the figure path. An Abo call whose input count stays under `TRANSCRIPT_UNREAD`'s floor and none
 * of whose pages carried their own layer words read no attachment (`callUnread`): every page of it
 * is rejected (`markUnread`) and read again like a rejected reply. A Reader skip no longer costs an
 * accepted transcript that says something (`keepsSkippedTranscript`, the store's
 * `concept-transcript-store.ts › dropSkippedTranscripts`): the page stays page text.
 *
 * Pure: no I/O, no prompt text. Code decides what a transcript line is worth: a line the page's
 * text layer already holds (its printed number and its file page number included) or a line of
 * illegible marks alone is dropped, never another printed word the model read.
 */
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { GROUP, UPLOAD_PRIORITY, taskKey } from "@/lib/concepts/concept-team-dag";
import type { NewTask, TaskRecord } from "@/lib/concepts/concept-team-types";
import { normalizeDe } from "@/lib/concepts/concept-normalize";
import { ownText } from "@/lib/concepts/concept-anchor";
import { wordsOf } from "@/lib/concepts/concept-page-model";

// SECTIONS (grep "^// §"):
//   §1 Tasks · §2 Transcripts · §3 The guard · §4 Doubts and blocks · §5 Single-page re-reads

// §1 Tasks

/** A transcriber task's input: one source's picture-body pages (1-based file pages, ascending,
 *  distinct), part `part` (0-based) of `parts`. Refs only; the cut PDF is read at compose.
 *  `split` [P9d]: a group of a part the guard rejected or a content-safety block hit
 *  (`planRetranscribeTasks`) — it is read once: never split again, no `:r1`. `single` [P9e]: a
 *  page's read of its own (`planSinglePageTasks`, `split` too) — its last read. */
export type TranscriberTaskInput = { uploadId: string; sourceId: string; pages: number[]; part: number; parts: number; split?: true; single?: true };

/** One source's picture-body pages as the run's creator knows them at intake. */
export interface PictureBodySource { sourceId: string; pages: readonly number[] }

/** `transcribe:<sourceId>:<part>`; its targeted retry is `…:r1` (`concept-team-dag.ts › narrowKey`). */
export const transcribeKey = (sourceId: string, part: number) => taskKey("transcribe", sourceId, part);

/** Claimed right after the Reader parts (same class, one below): with one Abo login the Reader
 *  maps the lecture first, and every builder (90 and below) waits behind the transcript. */
export const TRANSCRIBE_PRIORITY = UPLOAD_PRIORITY.reader - 1;

/** A source's pages (sorted, distinct, real file pages) in as few calls as `perCall` allows
 *  (≤ perCall pages: one call), the calls' sizes differing by at most one, larger first
 *  (13 → 7 + 6, 25 → 9 + 8 + 8). */
export function transcribeParts(pages: readonly number[], perCall: number = CONCEPT_POLICY.team.transcribePagesPerCall): number[][] {
  const sorted = [...new Set(pages)].filter((p) => Number.isInteger(p) && p >= 1).sort((a, b) => a - b);
  if (!sorted.length) return [];
  const parts = Math.ceil(sorted.length / Math.max(1, Math.floor(perCall)));
  const base = Math.floor(sorted.length / parts), extra = sorted.length % parts;
  const out: number[][] = [];
  for (let i = 0, at = 0; i < parts; i++) {
    const size = base + (i < extra ? 1 : 0);
    out.push(sorted.slice(at, at + size));
    at += size;
  }
  return out;
}

/** [P9h6, run-13 S7] A lone first read over more pages than this goes out in parts (`planTranscribeTasks`). */
export const FIRST_READ_PAGES_PER_CALL = 6;

/**
 * The transcriber tasks of an upload (or an import's backfill): per source with picture-body
 * pages, one task per part (`transcribeParts`), group `read` (the first barrier waits for it as
 * for the Reader), no deps — it starts with the Reader. An upload's class is `uploadFirst`; an
 * import passes its own class and priority (`concept-team-dag.ts › importPriority`). A source
 * without such pages gets none.
 * [P9h6, run-13 S7 — speed-SP13-2, fixes-ACC13-6] A plan of ONE call (all sources) over more than
 * `FIRST_READ_PAGES_PER_CALL` pages goes out as `transcribeParts(pages, 6)` (12 → 6 + 6, 7 → 4 + 3): run 13 read
 * Statistik I's 12 pages in one call, p11's recitation block failed it whole (175 s); a block now costs one part.
 * Several calls, ≤ 6 pages and an explicit `perCall` (an import's backfill) are unchanged.
 */
export function planTranscribeTasks(
  uploadId: string, sources: readonly PictureBodySource[],
  opts: { perCall?: number; priorityClass?: number; priority?: number } = {},
): NewTask<TranscriberTaskInput>[] {
  const plans = sources.map((s) => transcribeParts(s.pages, opts.perCall));
  const one = opts.perCall === undefined && plans.flat().length === 1 ? plans.findIndex((p) => p.length) : -1;
  if (one >= 0 && plans[one][0].length > FIRST_READ_PAGES_PER_CALL) plans[one] = transcribeParts(plans[one][0], FIRST_READ_PAGES_PER_CALL);
  return sources.flatMap((s, i) => plans[i].map((pages, part, parts): NewTask<TranscriberTaskInput> => ({
    key: transcribeKey(s.sourceId, part), role: "transcriber", groupKey: GROUP.read,
    priorityClass: opts.priorityClass ?? PRIORITY_CLASS.uploadFirst, priority: opts.priority ?? TRANSCRIBE_PRIORITY,
    input: { uploadId, sourceId: s.sourceId, pages, part, parts: parts.length },
  })));
}

/** [P9d, Should 2] A rejected or content-blocked part is read again in groups of at most this
 *  many pages (3–4 each: 12 → 4 + 4 + 4, 10 → 4 + 3 + 3). */
export const RETRANSCRIBE_PAGES_PER_CALL = 4;

/** The n-th group of a re-read task: `<its key>:s<n>` (a `:r1`'s groups `…:r1:s<n>`). */
export const splitTranscribeKey = (key: string, group: number) => taskKey(key, `s${group}`);

/**
 * [P9d, Should 2] The one re-read of a transcriber task whose reply the guard rejected or whose
 * calls a content-safety block (or [P9e] its deadline) failed: its `pages` (those it asked; [P9e]
 * a page the Reader skipped rides along, its transcript may stay) in groups of
 * `RETRANSCRIBE_PAGES_PER_CALL`, each a task `split` of its own — same tier, group, class and
 * priority, keyed `splitTranscribeKey`, its input rebuilt (a `:r1`'s `onlyKeys` never carries over).
 * None for a task that is itself a group: [P9e] its failing pages are read one by one
 * (`planSinglePageTasks`).
 */
export function planRetranscribeTasks(
  task: Pick<TaskRecord<TranscriberTaskInput>, "key" | "tier" | "groupKey" | "priorityClass" | "priority" | "input">, pages: readonly number[],
): NewTask<TranscriberTaskInput>[] {
  if (task.input.split) return [];
  const asked = new Set(task.input.pages);
  const { uploadId, sourceId, part, parts } = task.input;
  return transcribeParts(pages.filter((p) => asked.has(p)), RETRANSCRIBE_PAGES_PER_CALL).map((group, i): NewTask<TranscriberTaskInput> => ({
    key: splitTranscribeKey(task.key, i), role: "transcriber", ...(task.tier ? { tier: task.tier } : {}), groupKey: task.groupKey ?? GROUP.read,
    priorityClass: task.priorityClass, priority: task.priority, input: { uploadId, sourceId, pages: group, part, parts, split: true },
  }));
}

// §2 Transcripts

/** One page of a transcriber reply as parsed: the printed lines as the model wrote them, [] for
 *  „TEXT: -“ (the picture holds no writing). */
export interface TranscribedPage { page: number; lines: string[] }
/** A transcriber task's parse value (`team-transcribe-io.ts › parseTranscriberReply`). */
export interface TranscriberReply { pages: TranscribedPage[] }

/** One page's transcript as code keeps it: its lines in reading order (`transcriptLines`) and how
 *  many words the model marked illegible on it (dropped lines included). `lines` empty = nothing
 *  printed to add. */
export interface PageTranscript { sourceId: string; page: number; lines: string[]; illegible: number }

/** The marks for a word the model could not read — the DE pair's and the EN pair's; either is
 *  accepted whatever the call's language. A line holding one is kept (it tells a builder there is
 *  more on the slide), but no anchor may rest on the mark (`hasIllegible`). */
export const ILLEGIBLE_MARKS = ["[unlesbar]", "[illegible]"] as const;
const ILLEGIBLE = /\[\s*(?:unlesbar|illegible)\s*\]/gi;

/** How many illegible marks a text holds. */
export function illegibleCount(text: string): number {
  return (text.match(ILLEGIBLE) ?? []).length;
}

/** Does a text (a line, an anchor) hold an illegible mark? */
export function hasIllegible(text: string): boolean {
  return illegibleCount(text) > 0;
}

/**
 * The lines code keeps of one page's transcript, in the model's order: whitespace collapsed and
 * trimmed; dropped are empty lines, a code fence a model wrapped the text in, lines made only of
 * illegible marks, and every line the page's text layer already holds — the slide title, the
 * running header and footer, a caption, the printed page number — compared normalised
 * (`normalizeDe`: case, umlauts, bullets, dashes, quotes) against each line of `textLayer`.
 * Repeated lines and a chart's bare numbers (axis ticks) stay: the picture prints them.
 */
export function transcriptLines(lines: readonly string[], textLayer = ""): string[] {
  const layer = new Set(textLayer.split("\n").map((l) => normalizeDe(l)).filter(Boolean));
  return lines
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l && !/^`{3,}/.test(l))
    .filter((l) => l.replace(ILLEGIBLE, "").replace(/[\s\-–—•*|.,;:]/g, "") !== "")
    .filter((l) => !layer.has(normalizeDe(l)));
}

/**
 * A reply's ACCEPTED pages as transcripts of the task's source: only pages the task asked for (a
 * page it did not ask for is left out) whose guard check passed (`checks`, by default
 * `checkTranscripts` over the same reply and layers — so no caller keeps a rejected page), each
 * through `transcriptLines` against its text layer (`layers`: page → the page's own text, table
 * text and printed label, joined by newlines; the file page number is added here), in page order.
 */
export function transcriptsOf(
  input: Pick<TranscriberTaskInput, "sourceId" | "pages">, reply: TranscriberReply, layers: ReadonlyMap<number, string> = new Map(),
  checks: readonly TranscriptCheck[] = checkTranscripts(input, reply, layers),
): PageTranscript[] {
  const asked = new Set(input.pages);
  const accepted = new Set(checks.filter((c) => c.accepted).map((c) => c.page));
  return reply.pages
    .filter((p) => asked.has(p.page) && accepted.has(p.page))
    .map((p) => {
      const lines = transcriptLines(p.lines, `${layers.get(p.page) ?? ""}\n${p.page}`);
      return { sourceId: input.sourceId, page: p.page, lines, illegible: p.lines.reduce((n, l) => n + illegibleCount(l), 0) };
    })
    .sort((a, b) => a.page - b.page);
}

/**
 * The transcripts of one source from several replies — the parts of a split call, a task and its
 * `:r1` — in page order: the first reply that holds a page wins (a `:r1` only fills what its
 * task left open).
 */
export function mergeTranscripts(...replies: readonly (readonly PageTranscript[])[]): PageTranscript[] {
  const out = new Map<string, PageTranscript>();
  for (const t of replies.flat()) {
    const key = `${t.sourceId}|${t.page}`;
    if (!out.has(key)) out.set(key, t);
  }
  return [...out.values()].sort((a, b) => a.sourceId.localeCompare(b.sourceId) || a.page - b.page);
}

/** The pages a task asked for that no transcript covers: they stay on the figure path. */
export function untranscribed(input: Pick<TranscriberTaskInput, "sourceId" | "pages">, transcripts: readonly PageTranscript[]): number[] {
  const got = new Set(transcripts.filter((t) => t.sourceId === input.sourceId).map((t) => t.page));
  return input.pages.filter((p) => !got.has(p));
}

/** A transcript as page text: its lines, one per line („“ when the picture held nothing to add). */
export function transcriptText(t: Pick<PageTranscript, "lines">): string {
  return t.lines.join("\n");
}

/** [P9e] The transcript a page's stored text holds: the lines below its mark
 *  (`concept-anchor.ts › applyTranscripts`), "" without one. */
export function transcriptPartOf(text: string): string {
  const all = text ?? "";
  const own = ownText(all);
  if (own === all) return "";
  return all.split("\n").slice(own === "" ? 1 : own.split("\n").length + 1).join("\n");
}

/**
 * [P9d, Should 8] The words of the transcript a page's stored text holds (`transcriptPartOf`),
 * counted as the extraction counts a page (`concept-page-model.ts › wordsOf`); 0 without one. Only
 * an accepted transcript is ever stored.
 */
export function transcriptWordsOf(text: string): number {
  const part = transcriptPartOf(text);
  return part ? wordsOf(part) : 0;
}

/** [P9e, Must 5] A transcript of a page the Reader skipped stays when it carries at least this many
 *  content words (`contentWordsOf`): the third run's skipped picture pages held 30–60 (the
 *  Hämatopoese tree, the Elektrophorese, the Bedside-Test, the Blutgruppen-Verteilung), the empty
 *  section slide none once its header was dropped as text-layer line. */
export const SKIPPED_TRANSCRIPT_MIN_WORDS = 12;

/**
 * [P9e, Must 5] Does a picture-body page the Reader skipped keep its stored transcript? Yes when
 * the transcript below its mark (`transcriptPartOf`) carries `SKIPPED_TRANSCRIPT_MIN_WORDS` content
 * words: the Reader saw only the page's header and called it a section slide, the transcriber read
 * the picture. The page then stays ordinary page text — its skip is lifted, so the coverage counts
 * it and a gap build may take it (`concept-transcript-store.ts › dropSkippedTranscripts`).
 */
export function keepsSkippedTranscript(text: string): boolean {
  return contentWordsOf(transcriptPartOf(text)).size >= SKIPPED_TRANSCRIPT_MIN_WORDS;
}

// §3 The guard

/** [P9d, Must 1] The guard's numbers: a page is checked when its text layer holds at least
 *  `minLayerWords` content words, and passes when its transcript carries at least `minShare` of
 *  them — or of its layer's first two lines (header and title, which rule 7 always copies, where
 *  the layer also holds a footer the pair lets it leave out); a reply with `rejectReplyFrom`
 *  failing pages is rejected whole (the live run: 1.00 on every page of the part read from the PDF,
 *  0.00–0.17 on every page of the invented part). */
export const TRANSCRIPT_GUARD = { minLayerWords: 3, minShare: 0.5, rejectReplyFrom: 2 } as const;

/** The guard's verdict on one page of a reply. `reason`: `text_layer h/n` (carries h of its n
 *  layer words), `text_layer_opening h/n` (h of the n words of its header and title),
 *  `text_layer_short n` (too few layer words to check), `empty` („TEXT: -“, nothing to keep),
 *  `empty_unread n` („TEXT: -“ on a page whose header and title hold n ≥ `minLayerWords` content
 *  words: rule 7 copies them always, so the page was not read — fails), `text_layer_missing h/n`
 *  (fails), `reply_rejected f` (its reply had f failing pages). */
export interface TranscriptCheck { page: number; accepted: boolean; reason: string }

/** A line crediting a picture's source: the transcriber leaves it out (rule 7), so it is no word to check. */
const CREDIT_LINE = /^\s*(?:quelle|bildquelle|source|image source|credits?\b|©|\(c\))/i;
/** A word that is (part of) a link or a file name, as a broken URL spreads over lines. */
const LINK_TOKEN = /(?:https?:|www\.|\/|@|\.(?:php|html?|aspx?|com|de|org|net|cc|pdf|svg|png|jpe?g)\b)/i;
/** Function words (normalised) another page's transcript shares by chance. */
const FUNCTION_WORDS = new Set([
  "und", "oder", "der", "die", "das", "den", "dem", "des", "ein", "eine", "einer", "eines", "einem", "einen", "mit", "von", "vom", "zum", "zur",
  "bei", "fuer", "auf", "aus", "nach", "ueber", "unter", "ist", "sind", "wie", "als", "auch", "nicht", "sich", "the", "and", "for", "with", "from",
  "are", "not", "into",
]);

/** The content words of a text (normalised, distinct): ≥ 3 characters with a letter, no function
 *  word, no link or file name, no line that credits a source. */
export function contentWordsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const line of (text ?? "").split("\n")) {
    if (CREDIT_LINE.test(line)) continue;
    for (const chunk of line.split(/\s+/)) {
      if (!chunk || LINK_TOKEN.test(chunk)) continue;
      for (const w of normalizeDe(chunk).split(/[^a-z0-9]+/)) if (w.length >= 3 && /[a-z]/.test(w) && !FUNCTION_WORDS.has(w)) out.add(w);
    }
  }
  return out;
}

/**
 * [P9d, Must 1] The guard over one reply, a verdict per asked page in the reply (page order; the
 * first block of a page): a page with lines is checked against its text layer (`layers` as for
 * `transcriptsOf`) — the RAW lines, before `transcriptLines` drops what the layer holds; a page
 * answered „TEXT: -“ fails when its layer's opening (header and title) holds `minLayerWords`
 * content words (review P9D-PQ-3: a model that cannot see the attachment may answer so honestly,
 * and the page must still be read again). With `TRANSCRIPT_GUARD.rejectReplyFrom` or more failing
 * pages the whole reply is rejected, every page of it: a model that read another page, or none,
 * wrote the rest too.
 */
export function checkTranscripts(input: Pick<TranscriberTaskInput, "pages">, reply: TranscriberReply, layers: ReadonlyMap<number, string> = new Map()): TranscriptCheck[] {
  const asked = new Set(input.pages), seen = new Set<number>();
  const firsts = reply.pages.filter((p) => asked.has(p.page) && !seen.has(p.page) && !!seen.add(p.page));
  const own = firsts.sort((a, b) => a.page - b.page).map((p): TranscriptCheck => {
    const text = layers.get(p.page) ?? "";
    // The layer's opening: its first two lines with a content word (header and title).
    const opening = contentWordsOf(text.split("\n").filter((l) => contentWordsOf(l).size).slice(0, 2).join("\n"));
    if (!p.lines.some((l) => l.trim())) {
      return opening.size >= TRANSCRIPT_GUARD.minLayerWords ? { page: p.page, accepted: false, reason: `empty_unread ${opening.size}` } : { page: p.page, accepted: true, reason: "empty" };
    }
    const layer = contentWordsOf(text);
    if (layer.size < TRANSCRIPT_GUARD.minLayerWords) return { page: p.page, accepted: true, reason: `text_layer_short ${layer.size}` };
    const got = contentWordsOf(p.lines.join("\n"));
    const carried = (words: ReadonlySet<string>) => [...words].filter((w) => got.has(w)).length;
    const hits = carried(layer);
    if (hits >= TRANSCRIPT_GUARD.minShare * layer.size) return { page: p.page, accepted: true, reason: `text_layer ${hits}/${layer.size}` };
    const lead = carried(opening);
    if (opening.size >= TRANSCRIPT_GUARD.minLayerWords && lead >= TRANSCRIPT_GUARD.minShare * opening.size) {
      return { page: p.page, accepted: true, reason: `text_layer_opening ${lead}/${opening.size}` };
    }
    return { page: p.page, accepted: false, reason: `text_layer_missing ${hits}/${layer.size}` };
  });
  const failed = own.filter((c) => !c.accepted).length;
  if (failed < TRANSCRIPT_GUARD.rejectReplyFrom) return own;
  return own.map((c) => (c.accepted ? { page: c.page, accepted: false, reason: `reply_rejected ${failed}` } : c));
}

/** Did the guard reject the reply as a whole (not only single pages)? */
export const replyRejected = (checks: readonly TranscriptCheck[]): boolean =>
  checks.filter((c) => !c.accepted && !c.reason.startsWith("reply_rejected")).length >= TRANSCRIPT_GUARD.rejectReplyFrom;

/** [P9e, Must 5] The unread floor of an Abo transcriber call: its prompt alone (≈ 8k input tokens)
 *  plus `pageTokens` per attached page. The third run's pages cost 1.5k–2.6k each above the prompt
 *  (part 0: 25,983 for 12 pages; groups: 17,155 for 4, 15,924 for 3); the group that invented its
 *  four pages had 7,952 — its attachment was not read —, and so had the second run's invented part
 *  (15,948 for 12 pages). */
export const TRANSCRIPT_UNREAD = { promptTokens: 8_000, pageTokens: 750 } as const;

/** The floor of a call over `pages` attached pages. */
export const unreadFloor = (pages: number): number => TRANSCRIPT_UNREAD.promptTokens + TRANSCRIPT_UNREAD.pageTokens * Math.max(0, pages);

/** A verdict that rests on the page's own layer words (`text_layer h/n`, `text_layer_opening h/n`):
 *  the model saw that page. */
const carriedLayer = (c: TranscriptCheck) => c.accepted && /^text_layer(?:_opening)? \d/.test(c.reason);

/**
 * [P9e, Must 5] Did a transcriber call read no attachment? Only an Abo count is judged (`served`:
 * the dispatcher's provider and input tokens), and only one that includes the Abo's prompt (at
 * least half of `TRANSCRIPT_UNREAD.promptTokens`: the API and the scripted stand-in count their
 * request text alone): under `unreadFloor(pages)` with no page that carried its own layer words —
 * one such page shows the attachment was read, whatever the count says.
 */
export function callUnread(
  checks: readonly TranscriptCheck[], served: { provider?: string; inputTokens?: number } | null | undefined, pages: number,
): boolean {
  const n = served?.inputTokens;
  if (served?.provider !== "abo" || typeof n !== "number" || n < TRANSCRIPT_UNREAD.promptTokens / 2) return false;
  return n < unreadFloor(pages) && !checks.some(carriedLayer);
}

/** [P9e] Every page of an unread call rejected (`unread n/floor`); two or more reject the reply
 *  whole (`replyRejected`), so a part is read again in groups and a group page by page. */
export function markUnread(checks: readonly TranscriptCheck[], inputTokens: number, pages: number): TranscriptCheck[] {
  return checks.map((c) => ({ page: c.page, accepted: false, reason: `unread ${inputTokens}/${unreadFloor(pages)}` }));
}

// §4 Doubts and blocks

/** A builder NOTE that doubts the text read from a picture: OCR, „eingelesen“, a text or
 *  transcript that does not fit or belongs elsewhere (DE and EN). */
const TRANSCRIPT_DOUBT: readonly RegExp[] = [
  /\bOCR\b/,
  /\beingelesen/i,
  /\b(?:text|abschrift|transkript)\w*\b[^.;]{0,60}?\b(?:passt|gehört|gehoert|stimmt)\s+nicht\b/i,
  /\baus (?:dem )?bild gelesen\b[^.;]{0,60}?\b(?:passt|gehört|gehoert|stimmt)\s+nicht\b/i,
  /\b(?:transcri(?:pt|bed|ption)|text read from)\b[^.;]{0,60}?\b(?:does ?n[o']?t|not)\s+(?:match|fit|belong)/i,
  /\b(?:transcri(?:pt|bed|ption)|text)\b[^.;]{0,60}?\bbelongs? to (?:another|a different|other)\b/i,
];

/**
 * [P9d, Must 1] The run warning a builder NOTE raises when it doubts a transcript (the live run's
 * „der eingelesene Text (OCR) versehentlich zu anderen Themenblöcken gehörte“), else null. The
 * build reduce calls it per NOTE and warns with the builder's key in front.
 */
export function transcriptWarningOf(note: string | null | undefined): string | null {
  const n = (note ?? "").replace(/\s+/g, " ").trim();
  if (!n || !TRANSCRIPT_DOUBT.some((re) => re.test(n))) return null;
  return `a builder doubts a transcript: „${n.length > 160 ? `${n.slice(0, 159)}…` : n}“`;
}

/** A provider refusal for content safety (the live run's „blocked by content safety filters“, a
 *  SAFETY, RECITATION or PROHIBITED_CONTENT finish): the same pages sent again fail again. */
const CONTENT_BLOCK = /content[\s_-]*safety|safety[\s_-]*filter|blocked by (?:the )?(?:content|safety)|\bPROHIBITED_CONTENT\b|\bRECITATION\b|finish[\s_]*reason\W{0,3}SAFETY/i;
/** [P9d, Should 2] Did a task's error come from a content-safety block? */
export function isContentBlock(error: string | null | undefined): boolean {
  return CONTENT_BLOCK.test(error ?? "");
}

// §5 Single-page re-reads

/** [P9e, Must 5; Orchestrator call 6] At most this many single-page reads per upload. */
export const SINGLE_PAGE_REREADS_MAX = 6;

/** A page's read of its own: `<the task's key>:p<page>` (`…:s1:p49`, a part's `…:0:p7`). */
export const singlePageKey = (key: string, page: number) => taskKey(key, `p${page}`);
/** Is a task key a single-page read's? */
export const isSinglePageKey = (key: string): boolean => /:p\d+$/.test(key);

/**
 * How many single-page reads `task` may still plan: `SINGLE_PAGE_REREADS_MAX` less those of the
 * upload's other tasks (`runKeys`: every transcriber key of the run). Its own reads (keyed under its
 * key) never count against it, so a second reduce plans the same keys.
 */
export function singleReadsLeft(task: Pick<TaskRecord, "key">, runKeys: readonly string[]): number {
  const others = runKeys.filter((k) => isSinglePageKey(k) && !k.startsWith(`${task.key}:`)).length;
  return Math.max(0, SINGLE_PAGE_REREADS_MAX - others);
}

/**
 * [P9e, Must 5] One read per page of `pages` (in the caller's order, asked pages only, each once, at
 * most `left`): a task of its own keyed `singlePageKey`, same tier, group, class and priority, its
 * input one page — the cut PDF is a one-page slice (`ctx.pdf` at compose) —, `split` and `single`
 * (no `:r1`, never read again). None for a task that is itself a single read.
 */
export function planSinglePageTasks(
  task: Pick<TaskRecord<TranscriberTaskInput>, "key" | "tier" | "groupKey" | "priorityClass" | "priority" | "input">, pages: readonly number[], left: number,
): NewTask<TranscriberTaskInput>[] {
  if (task.input.single) return [];
  const asked = new Set(task.input.pages);
  const { uploadId, sourceId, part, parts } = task.input;
  return [...new Set(pages)].filter((p) => asked.has(p)).slice(0, Math.max(0, left)).map((page): NewTask<TranscriberTaskInput> => ({
    key: singlePageKey(task.key, page), role: "transcriber", ...(task.tier ? { tier: task.tier } : {}), groupKey: task.groupKey ?? GROUP.read,
    priorityClass: task.priorityClass, priority: task.priority, input: { uploadId, sourceId, pages: [page], part, parts, split: true, single: true },
  }));
}
