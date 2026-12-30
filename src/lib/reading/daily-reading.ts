/**
 * Abendkapitel — the nightly chapter recommendation (docs/daily-reading.md §4).
 *
 * At 19:00 this reads every assessment the owner completed today, chooses one
 * chapter out of the private library, cuts it out as a standalone file (an
 * EPUB chapter, or the original pages of a PDF one) and schedules it for 20:00.
 *
 *   A  Briefing   every ReviewLog since Berlin midnight        no LLM
 *   B  Shortlist  briefing + catalogue → 3 candidates          1 call, text (heats past one call's size)
 *   C  Slice      pull those 3 books, cut those 3 chapters     no LLM
 *   D  Judge      the 3 chapters' text + briefing → winner     1 call, text
 *      Deliver    winning chapter → GCS, DailyReading row      no LLM
 *
 * TWO CALLS A NIGHT, both text-only, while the catalogue fits one call. That is
 * only possible because NO BOOK IS EVER READ AT SELECTION TIME: stage B sees one
 * catalogue line per chapter (written once at ingestion), never a book. Stage D
 * is the only stage that reads prose, and by then there are three chapters left,
 * not three hundred books.
 *
 * EVERY CALL FITS ONE COMMAND LINE. The Abo hands agy its prompt as a single
 * argument, which Linux caps (`src/lib/llm/gemini-cli-process.ts ›
 * AGY_ARG_MAX_BYTES`): a catalogue past NIGHTLY_PROMPT_MAX_BYTES runs in heats
 * (shortlistChapters) and the judge's excerpts shrink to share the same size.
 *
 * FAILURE IS AN EMPTY EVENING, NOT A BILL. The account carries the
 * `subscriptionOnly` grant, so a subscription call this cannot serve FAILS
 * rather than falling back to the metered API. The job is therefore written to
 * be re-run: `DailyReading` is unique per (user, day), every stage is
 * idempotent, and a retry an hour later simply redoes the work.
 *
 * AND A FAILURE IS WRITTEN DOWN. That thrown call used to leave no row at all,
 * which the dashboard cannot tell apart from "the job never ran" — so callers
 * use `runDailyReadingGuarded`, which turns a throw into the `error` row the
 * card was built to show.
 *
 * ZERO ASSESSMENTS → NO RECOMMENDATION. A chapter invented out of nothing is
 * worse than no chapter, so the run records `skipped` and stops.
 *
 * SECTIONS (grep "^// §"):
 *   §1 Constants · §2 Time · §3 A. The briefing · §4 B. The shortlist · §5 D. The judge
 *   §6 The run · §7 Drive drop and helpers
 */
import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { AGY_ARG_MAX_BYTES } from "@/lib/llm/gemini-cli-process";
import { downloadFile, uploadFile } from "@/lib/platform/blob-storage";
import { parseEpub, buildChapterEpub, chapterText, chapterFileName } from "./epub";
import { parsePdfBook, extractPdfText, pdfChapterText, buildChapterPdf, pdfChapterFromRange, type PdfChapter } from "./pdf-book";

// §1 Constants
/** The owner's clock. The app's container is UTC and the clock (the server's
 *  cron; Cloud Scheduler before it) fires in Berlin time, so "today" has to be resolved here or a review logged at 00:30 Berlin
 *  would count towards the previous day. */
export const TIMEZONE = "Europe/Berlin";
/** When the card unlocks. */
export const REVEAL_HOUR = 20;
/** How long a chapter stays out of the running after being served. */
export const REPEAT_EXCLUSION_DAYS = 90;
/** Words of a candidate chapter stage D reads. Three 20.000-word chapters would
 *  make a 90k-token call; the opening of a chapter is what decides fit anyway. */
export const JUDGE_WORD_CAP = 12_000;
/** Bytes of USER prompt one nightly call may carry — the briefing plus a catalogue
 *  part (B) or plus the three chapters (D). The Abo passes the whole prompt as ONE
 *  command-line argument, under AGY_ARG_MAX_BYTES; the no-shell note and the system
 *  prompt (~1.8 KB together) travel in the same argument, hence the 8 KiB margin. */
export const NIGHTLY_PROMPT_MAX_BYTES = AGY_ARG_MAX_BYTES - 8 * 1024;
/** The briefing's own ceiling inside that, so a heavy day still leaves room for the
 *  catalogue and the chapters. Konzept-Lernen writes one row per lecture and day
 *  (≤ 1,500 characters of feedback each), so this holds ~14 lectures of one day. */
export const BRIEFING_MAX_BYTES = 24 * 1024;
/** Reading speed on an e-ink reader, for the "can I finish this tonight?" line. */
const WORDS_PER_MINUTE = 200;

const SHORTLIST_SIZE = 3;

// §2 Time

/** The two formatters below, built once per zone. Building an Intl.DateTimeFormat costs far more than using one, and
 *  Konzept-Lernen's planner turns hundreds of thousands of stored dates into Berlin days per request (2026-11-24: about
 *  10 s of one CPU for 3,500 due rows, built anew on every call — the deck, the library and the profiles timed out). */
const FORMATS = new Map<string, Intl.DateTimeFormat>();
function formatOf(kind: "clock" | "date", timeZone: string): Intl.DateTimeFormat {
  const key = `${kind}|${timeZone}`;
  const known = FORMATS.get(key);
  if (known) return known;
  const made = kind === "clock"
    ? new Intl.DateTimeFormat("en-US", {
      timeZone, hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    })
    : new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  FORMATS.set(key, made);
  return made;
}

/** Offset of a timezone at a given instant, in ms. */
function zoneOffset(utcMs: number, timeZone: string): number {
  const parts = formatOf("clock", timeZone).formatToParts(new Date(utcMs));
  const at = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  // hour comes back as 24 at midnight under hour12:false in some runtimes.
  const asUtc = Date.UTC(at("year"), at("month") - 1, at("day"), at("hour") % 24, at("minute"), at("second"));
  return asUtc - utcMs;
}

/** The instant at which a given wall-clock time occurs in TIMEZONE.
 *  Single-pass is safe here: Berlin's DST transitions happen at 02:00/03:00
 *  local, so neither midnight nor 20:00 is ever ambiguous or skipped. */
function zonedTime(y: number, m: number, d: number, hour: number, timeZone = TIMEZONE): Date {
  const guess = Date.UTC(y, m - 1, d, hour, 0, 0);
  return new Date(guess - zoneOffset(guess, timeZone));
}

/** Calendar date in TIMEZONE for an instant. */
function zonedDateParts(now: Date, timeZone = TIMEZONE): { y: number; m: number; d: number } {
  const parts = formatOf("date", timeZone).formatToParts(now);
  const at = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: at("year"), m: at("month"), d: at("day") };
}

/** `dayStart` by instant and zone: a pure function of both, and the stored dates repeat (each is the start of a day), so
 *  a result is reused. Bounded: emptied once it holds DAY_START_MEMO_MAX instants. */
const DAY_STARTS = new Map<string, number>();
const DAY_START_MEMO_MAX = 50_000;

/** Midnight that begins the owner's current day. */
export function dayStart(now: Date = new Date(), timeZone = TIMEZONE): Date {
  const key = `${now.getTime()}|${timeZone}`;
  const known = DAY_STARTS.get(key);
  if (known !== undefined) return new Date(known);
  const { y, m, d } = zonedDateParts(now, timeZone);
  const start = zonedTime(y, m, d, 0, timeZone).getTime();
  if (DAY_STARTS.size >= DAY_START_MEMO_MAX) DAY_STARTS.clear();
  DAY_STARTS.set(key, start);
  return new Date(start);
}

/** 20:00 on the owner's current day. */
export function revealTime(now: Date = new Date(), timeZone = TIMEZONE): Date {
  const { y, m, d } = zonedDateParts(now, timeZone);
  return zonedTime(y, m, d, REVEAL_HOUR, timeZone);
}

/**
 * Every account the `dailyReading` admin grant names — in practice exactly one,
 * because the grant IS the single-tenancy guarantee (docs/daily-reading.md §9).
 *
 * Resolved through `accessForUser` rather than off the column, so this can never
 * disagree with the gate the rest of the app enforces: the column is what the
 * admin ticks, `access.dailyReading` is what the app obeys, and reading the
 * column directly is how a route quietly grants itself more than the resolver
 * would. Shared by the machine trigger (POST /api/library/daily) and the device
 * endpoint (GET /api/library/today) for the same reason — two copies of an
 * access rule is precisely how the subscription gate drifted open once.
 */
export async function dailyReadingUsers(): Promise<{ id: string; email: string | null }[]> {
  const flagged = await prisma.appConfig.findMany({
    where: { dailyReadingOverride: true },
    select: { userId: true, user: { select: { email: true } } },
  });
  const out: { id: string; email: string | null }[] = [];
  for (const f of flagged) {
    const access = await accessForUser(f.userId);
    if (access.dailyReading) out.push({ id: f.userId, email: f.user.email });
  }
  return out;
}

// §3 A. The briefing

export interface ReviewFact {
  subjectMain: string;
  subjectSub: string;
  level: number;
  passed: boolean;
  feedback: string | null;
}

export interface Trend {
  passed: number;
  total: number;
}

/**
 * The day's assessments as the selector sees them.
 *
 * EVERY assessment of the day, however many — there is no "top 3 assessments"
 * step anywhere — up to `maxBytes` (~14 lectures with full feedback), past which
 * the ranking decides what stays and the briefing says how many it left out. What a big day changes is the SHAPE of the choice: twelve
 * reviews across five modules give the selector no single weak spot to aim at,
 * so the entries are RANKED (failures, then repeats of a level, then passes)
 * and the prompt says plainly that one chapter is being chosen for all of it.
 * Ranked rather than dumped, or the selector quietly optimises for whichever
 * module happened to be logged last.
 */
export function buildBriefing(reviews: ReviewFact[], trend: Trend, maxBytes = BRIEFING_MAX_BYTES): string {
  const rank = (r: ReviewFact) => (r.passed ? 2 : 0);
  const ordered = [...reviews].sort((a, b) => rank(a) - rank(b) || a.subjectMain.localeCompare(b.subjectMain));

  const lines = ordered.map((r, i) => {
    const verdict = r.passed ? "PASSED" : "FAILED";
    const brief = (r.feedback || "").replace(/\s+/g, " ").trim();
    return (
      `${i + 1}. ${r.subjectMain}${r.subjectSub && r.subjectSub !== "Module" ? ` › ${r.subjectSub}` : ""} ` +
      `— level ${r.level}, ${verdict}` +
      (brief ? `\n   Feedback: ${brief.slice(0, 1500)}` : "")
    );
  });

  const failed = reviews.filter((r) => !r.passed).length;
  // The briefing frame is English; the quoted feedback inside it is whatever
  // language the app graded in (German today). Both system prompts pin the
  // ANSWER language instead, so mixed input cannot flip the output.
  const header =
    `TODAY'S ASSESSMENTS: ${reviews.length} (${failed} failed)\n` +
    `7-DAY TREND: ${trend.passed} of ${trend.total} passed\n\n` +
    `The assessments are ordered: failures first, then passes. ` +
    `ONE chapter is chosen for the whole day — aim at the gaps that showed most clearly today, not at whichever assessment happened to be logged last.`;

  const all = `${header}\n\n${lines.join("\n\n")}`;
  if (Buffer.byteLength(all) <= maxBytes) return all;
  // Past the ceiling the RANKING decides what stays: failures lead, so the cut
  // falls on passes first, and the briefing says how many it left out.
  const note = (n: number) => `\n\n(${n} more assessment(s) not shown — one call has a size limit; failures are listed first.)`;
  const kept: string[] = [];
  let bytes = Buffer.byteLength(`${header}\n\n`) + Buffer.byteLength(note(lines.length));
  for (const line of lines) {
    const b = Buffer.byteLength(line) + (kept.length ? 2 : 0);
    if (bytes + b > maxBytes) break;
    kept.push(line);
    bytes += b;
  }
  return `${header}\n\n${kept.join("\n\n")}${note(lines.length - kept.length)}`;
}

// §4 B. The shortlist

export interface CatalogueRow {
  chapterId: string;
  bookTitle: string;
  author: string;
  chapterTitle: string;
  wordCount: number;
  summary: string;
  tags: string[];
}

/** Catalogue lines, keyed by a short per-run number.
 *
 *  The model is given `[47]`, not a cuid: a 25-character identifier costs
 *  tokens on every one of a thousand lines and invites transcription errors in
 *  the one place an error is unrecoverable — pick the wrong key and the wrong
 *  chapter is served, confidently. The mapping back is held in code. */
export function formatCatalogue(rows: CatalogueRow[]): { text: string; keys: Map<number, string> } {
  const keys = new Map<number, string>();
  const lines = rows.map((r, i) => {
    keys.set(i + 1, r.chapterId);
    return catalogueLine(i + 1, r);
  });
  return { text: lines.join("\n\n"), keys };
}

function catalogueLine(key: number, r: CatalogueRow): string {
  const minutes = Math.max(1, Math.round(r.wordCount / WORDS_PER_MINUTE));
  return (
    `[${key}] ${r.author} — ${r.bookTitle} · "${r.chapterTitle}" · ${r.wordCount.toLocaleString("en-US")} words (~${minutes} min)` +
    (r.tags.length ? `\n     Tags: ${r.tags.join(", ")}` : "") +
    (r.summary ? `\n     ${r.summary}` : "")
  );
}

/** The shortlist call's user prompt — one shape for the single call, every heat and the final. */
export function shortlistPrompt(briefing: string, catalogueText: string): string {
  return `${briefing}\n\n\n=== CATALOGUE ===\n\n${catalogueText}`;
}

/**
 * Catalogue rows packed into heats of at most `roomBytes` of catalogue text each,
 * in catalogue order (book, then chapter), so a book stays together where it fits.
 * A heat always takes its first row whatever that row's size, so packing ends; a
 * line is a few KB at most (summary ≤ 2,000 characters, title ≤ 300).
 */
export function packHeats(rows: CatalogueRow[], roomBytes: number): CatalogueRow[][] {
  const heats: CatalogueRow[][] = [];
  let heat: CatalogueRow[] = [];
  let bytes = 0;
  for (const r of rows) {
    // Keys restart at [1] in every heat, and lines are joined by a blank line.
    let b = Buffer.byteLength(catalogueLine(heat.length + 1, r)) + (heat.length ? 2 : 0);
    if (heat.length && bytes + b > roomBytes) {
      heats.push(heat);
      heat = [];
      bytes = 0;
      b = Buffer.byteLength(catalogueLine(1, r));
    }
    heat.push(r);
    bytes += b;
  }
  if (heat.length) heats.push(heat);
  return heats;
}

export interface ShortlistOutcome {
  /** Up to three chapter ids, best first. */
  ids: string[];
  /** The deciding call's key map — what the judge's `[n]` labels and its answer resolve against. */
  keys: Map<number, string>;
  calls: number;
}

/**
 * Stage B, sized to one command line. A catalogue that fits one call beside the
 * briefing goes out as ONE call — the same prompt, byte for byte, it always was.
 * A bigger one runs in HEATS: each part of the catalogue, with the same briefing
 * and the same instructions, names its three; the winners of every heat meet in a
 * final, again the same prompt, repeated until one call holds them all. Every
 * line keeps its summary, so no round chooses from less than the catalogue says.
 *
 * `ask` sends one shortlist prompt (SHORTLIST_SYSTEM) and returns the answer text.
 * A heat naming nothing usable simply sends no one to the final.
 */
export async function shortlistChapters(
  rows: CatalogueRow[],
  briefing: string,
  ask: (prompt: string) => Promise<string>,
  maxBytes = NIGHTLY_PROMPT_MAX_BYTES,
  progress: (message: string) => void = () => {},
): Promise<ShortlistOutcome> {
  const room = maxBytes - Buffer.byteLength(shortlistPrompt(briefing, ""));
  let pool = rows;
  let calls = 0;
  for (;;) {
    const heats = packHeats(pool, room);
    if (heats.length === 1) {
      const { text, keys } = formatCatalogue(pool);
      calls++;
      return { ids: parseShortlist(await ask(shortlistPrompt(briefing, text)), keys), keys, calls };
    }
    progress(`Daily reading: ${pool.length} chapters run in ${heats.length} heats`);
    const byId = new Map(pool.map((r) => [r.chapterId, r]));
    const finalists: CatalogueRow[] = [];
    for (const heat of heats) {
      const { text, keys } = formatCatalogue(heat);
      calls++;
      for (const id of parseShortlist(await ask(shortlistPrompt(briefing, text)), keys)) finalists.push(byId.get(id)!);
    }
    if (!finalists.length) return { ids: [], keys: new Map(), calls };
    // Unreachable with real lines (a heat holds dozens), but a round that cannot
    // narrow the pool must stop rather than ask forever.
    if (finalists.length >= pool.length) throw new Error(`the catalogue cannot be narrowed: ${pool.length} chapters, heats of ${room} bytes`);
    pool = finalists;
  }
}

export const SHORTLIST_SYSTEM = `You are choosing tonight's reading from a private reference library.

You are given (1) every assessment the person completed today, with the grader's feedback, and (2) a catalogue: one line per chapter with book, chapter, length and a short summary. YOU DO NOT SEE THE BOOKS THEMSELVES — decide from the catalogue lines alone.

Choose the THREE chapters most likely to close the knowledge gaps that showed today.

What matters:
- A precise match to the specific gap beats thematic closeness to the module's name.
- A chapter that explains WHY an error happens is worth more than one that presents the same material again.
- LENGTH COUNTS: this is one evening, not a weekend. Only pick a chapter beyond ~60 minutes if it fits distinctly better than anything shorter.
- Three DIFFERENT angles are better than three variants of the same idea.

The number in square brackets is an internal key. It appears exactly once per selection line, at the start; never reference any chapter by its number inside your sentences — name chapters by their titles.

The assessments may be quoted in German; answer in ENGLISH regardless.

ANSWER FORMAT — exactly this, nothing before it, nothing after it:
===SELECTION===
1. [<number>] — <one sentence: why this chapter fits which gap>
2. [<number>] — <one sentence>
3. [<number>] — <one sentence>
===END===`;

/** Chapter keys from a shortlist answer, in order, deduplicated and validated.
 *
 *  Only keys the catalogue actually offered survive: a hallucinated `[999]`
 *  must drop out here rather than resolve to nothing three stages later. */
export function parseShortlist(raw: string, valid: Map<number, string>, limit = SHORTLIST_SIZE): string[] {
  const text = raw || "";
  // The SELECTION LINES are the answer. An unanchored scan once harvested every
  // bracketed number anywhere in the text, so a rationale that mentioned
  // another chapter ("sharper than [15]") or a citation year ("[1974]") pushed
  // a never-chosen chapter into the candidate set and silently dropped the
  // model's real third pick. Keys are therefore read off the numbered/bulleted
  // line heads first; the anywhere-scan survives only as the fallback for an
  // answer with no such lines at all, where it cannot displace anything.
  const anchored = [...text.matchAll(/^\s*(?:\d{1,2}[.)]|[-*•])\s*\**\s*\[(\d{1,5})\]/gm)];
  const matches = anchored.length ? anchored : [...text.matchAll(/\[(\d{1,5})\]/g)];
  const out: string[] = [];
  const seen = new Set<number>();
  for (const m of matches) {
    const key = Number(m[1]);
    if (seen.has(key)) continue;
    seen.add(key);
    const id = valid.get(key);
    if (id) out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

// §5 D. The judge

export const JUDGE_SYSTEM = `You decide which of three chapters the person should read tonight.

You are given today's assessments and the ACTUAL TEXT of the three chapters — no longer just catalogue lines. Check against the text what the catalogue line merely claimed: does the chapter really address the gap, and in a way that changes something tonight?

Choose exactly one. Give your rationale in ENGLISH, in two to four sentences, anchored in today's specific assessment — no advertising, no filler. Then write three questions for the person to read the chapter with: questions that target their own gap, not comprehension questions about the text.

The assessments may be quoted in German; answer in ENGLISH regardless.

THE NUMBER IN SQUARE BRACKETS IS AN INTERNAL KEY. It belongs in the WINNER line and nowhere else. It must not appear in the rationale or the questions — not even as "chapter 37" or similar. The person never sees these numbers and cannot do anything with them; call the chapter by its title.

ANSWER FORMAT — exactly this, nothing before it, nothing after it:
===VERDICT===
WINNER: [<number>]
RATIONALE: <2-4 sentences in English>
QUESTIONS:
1. <question>
2. <question>
3. <question>
===END===`;

/** A candidate's text as the judge reads it: at most JUDGE_WORD_CAP words AND at most
 *  `maxBytes` bytes, cut at a word. Under both caps it is the chapter's words joined,
 *  exactly as before the byte cap existed. */
export function judgeExcerpt(full: string, maxBytes: number): string {
  const words = full.split(/\s+/);
  const whole = words.join(" ");
  if (words.length <= JUDGE_WORD_CAP && Buffer.byteLength(whole) <= maxBytes) return whole;
  const marker = "\n\n[…truncated]";
  const budget = maxBytes - Buffer.byteLength(marker);
  let bytes = 0;
  let n = 0;
  while (n < words.length && n < JUDGE_WORD_CAP) {
    const b = Buffer.byteLength(words[n]) + (n ? 1 : 0);
    if (bytes + b > budget) break;
    bytes += b;
    n++;
  }
  return `${words.slice(0, n).join(" ")}${marker}`;
}

/** The judge call's user prompt. */
export function judgePrompt(briefing: string, candidates: { key: number; label: string; text: string }[]): string {
  return (
    `${briefing}\n\n\n=== THE THREE CHAPTERS ===\n\n` +
    candidates.map((c) => `===CHAPTER [${c.key}]===\n${c.label}\n\n${c.text}`).join("\n\n\n")
  );
}

export interface SlicedChapter {
  id: string;
  key: number;
  label: string;
  /** The chapter's whole text, as sliced. */
  full: string;
}

/**
 * Stage D's texts, sized to one call. When every candidate's excerpt (≤ JUDGE_WORD_CAP
 * words) fits beside the briefing, each is exactly what it always was. When they do
 * not, the room is shared by need: the shortest keep their whole excerpt and the
 * rest split what is left evenly — a long handbook chapter next to two short paper
 * sections is cut only as far as the call's size demands.
 */
export function judgeCandidates(
  briefing: string,
  sliced: SlicedChapter[],
  maxBytes = NIGHTLY_PROMPT_MAX_BYTES,
): { id: string; key: number; label: string; text: string }[] {
  let room = maxBytes - Buffer.byteLength(judgePrompt(briefing, sliced.map((c) => ({ ...c, text: "" }))));
  const whole = sliced.map((c) => judgeExcerpt(c.full, Infinity));
  const shortestFirst = whole.map((_, i) => i).sort((a, b) => Buffer.byteLength(whole[a]) - Buffer.byteLength(whole[b]));
  const texts: string[] = [];
  let left = sliced.length;
  for (const i of shortestFirst) {
    const share = Math.floor(room / left);
    texts[i] = Buffer.byteLength(whole[i]) <= share ? whole[i] : judgeExcerpt(sliced[i].full, share);
    room -= Buffer.byteLength(texts[i]);
    left--;
  }
  return sliced.map((c, i) => ({ id: c.id, key: c.key, label: c.label, text: texts[i] }));
}

export interface Verdict {
  chapterId: string | null;
  rationale: string;
  focusQuestions: string[];
}

/** The judge's answer. Lenient about decoration, strict about the winner: an
 *  unrecognisable key yields `null` and the caller decides, rather than a
 *  confident pick of the wrong chapter.
 *
 *  Bilingual on purpose: the prompt says WINNER/RATIONALE/QUESTIONS, but the
 *  briefing quotes German feedback and a model answering in the input's
 *  register has been seen in the wild — a language drift must cost a retry
 *  nothing. */
export function parseVerdict(raw: string, valid: Map<number, string>): Verdict {
  const text = raw || "";
  const winnerKey = /(?:WINNER|GEWINNER)\s*\**\s*:\s*\**\s*\[?(\d{1,5})\]?/i.exec(text)?.[1];
  const chapterId = winnerKey ? valid.get(Number(winnerKey)) ?? null : null;

  const rationale = (/(?:RATIONALE|BEGR[ÜU]NDUNG)\s*\**\s*:\s*\**\s*([\s\S]*?)(?=\n\s*\**\s*(?:QUESTIONS|FRAGEN)\s*\**\s*:|\n===|$)/i.exec(text)?.[1] ?? "")
    .replace(/\s+/g, " ")
    .trim();

  const questionBlock = /(?:QUESTIONS|FRAGEN)\s*\**\s*:\s*([\s\S]*?)(?=\n===|$)/i.exec(text)?.[1] ?? "";
  const focusQuestions = questionBlock
    .split("\n")
    .map((l) => l.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, "").replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 3)
    .slice(0, 3);

  return { chapterId, rationale, focusQuestions };
}

// §6 The run

export interface DailyReadingResult {
  status: "ready" | "skipped" | "error";
  detail: string;
  readingId?: string;
  chapterId?: string;
}

/** The three statuses the card can name, from whatever the column holds.
 *
 *  `null` for anything else — `pending` (the schema default, never written by a
 *  finished run) and any status a future build invents. A card cannot be honest
 *  about a state it cannot name, so the page renders nothing rather than
 *  guessing. Shared with the page so the mapping is pinned in one place. */
export function cardStatusFor(raw: string | null | undefined): "ready" | "skipped" | "error" | null {
  return raw === "ready" || raw === "skipped" || raw === "error" ? raw : null;
}

/**
 * May the 22:30 late phase run for an account, given today's row?
 *
 * TRUE for exactly two shapes: no row at all (the 19:00 job never ran, or died
 * before it could write one) and `skipped` (it ran and found no assessments —
 * precisely the evening a later study session can still fix).
 *
 * FALSE for everything else. `ready` already has its chapter, pushed at 20:00,
 * and re-picking it would cost two or more subscription calls and serve a different
 * book than the one announced; `error` had its evening decided; `pending` and
 * any unknown status are somebody else's state, and the late phase is not the
 * place to guess. This is a decision, not a query, so it lives here and is
 * pinned by `npm run test:reading` rather than being re-typed in the route.
 */
export function shouldLatePhaseRun(existing: { status: string } | null | undefined): boolean {
  return !existing || existing.status === "skipped";
}

export interface RunOptions {
  userId: string;
  ai: GoogleGenAI;
  /** Both stages default to Flash on the Abo — see docs/daily-reading.md §4. */
  shortlistModel?: string;
  judgeModel?: string;
  progress?: (message: string) => void;
  now?: Date;
  /** Build and store the EPUB. Off for a dry run that only exercises selection. */
  deliver?: boolean;
}

export async function runDailyReading(opts: RunOptions): Promise<DailyReadingResult> {
  const {
    userId, ai,
    shortlistModel = "gemini-cli-flash-latest",
    judgeModel = "gemini-cli-flash-latest",
    progress = () => {},
    now = new Date(),
    deliver = true,
  } = opts;

  const from = dayStart(now);
  const forDate = from;
  const revealAt = revealTime(now);

  // ── A. Briefing ──
  const [reviews, trendRows] = await Promise.all([
    prisma.reviewLog.findMany({
      where: { userId, completedAt: { gte: from } },
      select: { subjectMain: true, subjectSub: true, level: true, passed: true, feedback: true },
      orderBy: { completedAt: "asc" },
    }),
    prisma.reviewLog.findMany({
      where: { userId, completedAt: { gte: new Date(from.getTime() - 7 * 86_400_000) } },
      select: { passed: true },
    }),
  ]);

  if (!reviews.length) {
    // No recommendation beats one invented from nothing.
    await prisma.dailyReading.upsert({
      where: { userId_forDate: { userId, forDate } },
      create: { userId, forDate, chapterId: "", revealAt, status: "skipped", error: "no assessments today" },
      update: { status: "skipped", error: "no assessments today" },
    });
    return { status: "skipped", detail: "no assessments today" };
  }

  const briefing = buildBriefing(reviews, {
    passed: trendRows.filter((r) => r.passed).length,
    total: trendRows.length,
  });
  progress(`Daily reading: ${reviews.length} assessment(s) today`);

  // ── B. Shortlist ──
  // Filtered in SQL, not by the model: dropping recently-read chapters is free
  // here and sharpens the selector's job.
  const cutoff = new Date(now.getTime() - REPEAT_EXCLUSION_DAYS * 86_400_000);
  const chapters = await prisma.libraryChapter.findMany({
    where: {
      book: { userId, status: "indexed" },
      summary: { not: "" },
      OR: [{ lastServedAt: null }, { lastServedAt: { lt: cutoff } }],
    },
    select: {
      id: true, title: true, wordCount: true, summary: true, tags: true, ordinal: true,
      // PDF books: the page range stored at ingestion is what gets served —
      // never a re-derivation, which a parser change could shift.
      startPage: true, endPage: true,
      book: { select: { title: true, author: true, fileUrl: true, format: true } },
    },
    orderBy: [{ bookId: "asc" }, { ordinal: "asc" }],
  });

  if (chapters.length < SHORTLIST_SIZE) {
    const detail = `catalogue holds only ${chapters.length} eligible chapter(s) — index more books`;
    await prisma.dailyReading.upsert({
      where: { userId_forDate: { userId, forDate } },
      create: { userId, forDate, chapterId: "", revealAt, status: "error", error: detail },
      update: { status: "error", error: detail },
    });
    return { status: "error", detail };
  }

  const rows: CatalogueRow[] = chapters.map((c) => ({
    chapterId: c.id,
    bookTitle: c.book.title,
    author: c.book.author,
    chapterTitle: c.title,
    wordCount: c.wordCount,
    summary: c.summary,
    tags: safeTags(c.tags),
  }));

  progress(`Daily reading: choosing from ${rows.length} chapters`);
  const ask = async (prompt: string) => {
    const res = await generateContentWithRetry(
      ai,
      shortlistModel,
      { contents: [{ role: "user", parts: [{ text: prompt }] }], config: { systemInstruction: SHORTLIST_SYSTEM } },
      progress,
      "daily_reading_shortlist",
      userId,
    );
    return res?.text ?? "";
  };
  const { ids: shortlist, keys } = await shortlistChapters(rows, briefing, ask, NIGHTLY_PROMPT_MAX_BYTES, progress);
  if (!shortlist.length) {
    const detail = "the shortlist call named no chapter this catalogue offers";
    await prisma.dailyReading.upsert({
      where: { userId_forDate: { userId, forDate } },
      create: { userId, forDate, chapterId: "", revealAt, status: "error", error: detail },
      update: { status: "error", error: detail },
    });
    return { status: "error", detail };
  }

  // ── C. Slice — code, no model ──
  const byId = new Map(chapters.map((c) => [c.id, c]));
  const sliced: SlicedChapter[] = [];
  const keyOf = new Map([...keys].map(([k, id]) => [id, k]));

  for (const id of shortlist) {
    const row = byId.get(id);
    if (!row) continue;
    try {
      const buf = await downloadFile(row.book.fileUrl);
      let full = "";
      if (row.book.format === "pdf") {
        // Only the candidate's pages are extracted — not the whole handbook —
        // and the range comes from the row, not from re-deriving the chapters.
        const pdf = await parsePdfBook(new Uint8Array(buf));
        const chapter = pdfChapterOf(pdf.chapters, row);
        if (!chapter) continue;
        await extractPdfText(pdf, chapter.startPage, chapter.endPage);
        full = pdfChapterText(pdf, chapter);
      } else {
        const epub = parseEpub(new Uint8Array(buf));
        const chapter = epub.chapters[row.ordinal];
        if (!chapter) continue;
        full = chapterText(epub, chapter);
      }
      sliced.push({ id, key: keyOf.get(id)!, label: `${row.book.author} — ${row.book.title} · "${row.title}"`, full });
    } catch (err) {
      // One unreadable book must not lose the evening — the other two candidates
      // are still a choice.
      progress(`Daily reading: "${row.book.title}" unreadable (${err instanceof Error ? err.message.slice(0, 80) : err})`);
    }
  }
  if (!sliced.length) {
    const detail = "none of the shortlisted books could be read from storage";
    await prisma.dailyReading.upsert({
      where: { userId_forDate: { userId, forDate } },
      create: { userId, forDate, chapterId: "", revealAt, status: "error", error: detail },
      update: { status: "error", error: detail },
    });
    return { status: "error", detail };
  }

  // ── D. Judge ──
  const candidates = judgeCandidates(briefing, sliced);
  progress(`Daily reading: reading ${candidates.length} candidates`);

  const judgeRes = await generateContentWithRetry(
    ai,
    judgeModel,
    { contents: [{ role: "user", parts: [{ text: judgePrompt(briefing, candidates) }] }], config: { systemInstruction: JUDGE_SYSTEM } },
    progress,
    "daily_reading_judge",
    userId,
  );
  const verdict = parseVerdict(judgeRes?.text ?? "", keys);
  // A verdict naming nothing recognisable falls back to the shortlist's own
  // first pick rather than losing the evening — it was chosen for a reason too.
  const winnerId = candidates.find((c) => c.id === verdict.chapterId)?.id ?? candidates[0].id;
  const winner = byId.get(winnerId)!;

  // ── Deliver ──
  let extractUrl: string | null = null;
  let driveFileId: string | null = null;
  if (deliver) {
    const buf = await downloadFile(winner.book.fileUrl);
    const isPdf = winner.book.format === "pdf";
    let built: Uint8Array;
    let bookMeta: { author: string };
    let chapterMeta: { title: string; ordinal: number };
    if (isPdf) {
      // The reader gets the ORIGINAL pages, copied verbatim and trimmed to the
      // text block — figures and typesetting untouched; the Boox's article mode
      // does the reflow on the device (pdf-book.ts).
      const pdf = await parsePdfBook(new Uint8Array(buf));
      const chapter = pdfChapterOf(pdf.chapters, winner);
      if (!chapter) throw new Error(`chapter ${winner.ordinal} of "${winner.book.title}" has no page range`);
      await extractPdfText(pdf, chapter.startPage, chapter.endPage); // text boxes drive the crop
      built = await buildChapterPdf(pdf, chapter);
      bookMeta = pdf; chapterMeta = chapter;
    } else {
      const epub = parseEpub(new Uint8Array(buf));
      const chapter = epub.chapters[winner.ordinal];
      built = buildChapterEpub(epub, chapter);
      bookMeta = epub; chapterMeta = chapter;
    }
    const ext = isPdf ? "pdf" : "epub";
    const mime = isPdf ? "application/pdf" : "application/epub+zip";
    // The date on the file is the OWNER'S calendar date. forDate is Berlin
    // midnight, whose UTC rendering is the previous day — a chapter delivered
    // on Aug 12 was landing as "2026-08-11 — …".
    const { y, m, d } = zonedDateParts(now);
    const ownerDate = new Date(Date.UTC(y, m - 1, d));
    const objectPath = `reading/${userId}/${ownerDate.toISOString().slice(0, 10)}-${chapterMeta.ordinal}.${ext}`;
    // `exact`: the object name is already unique per (user, evening, chapter),
    // so the default random suffix bought nothing and cost an orphan on every
    // re-run — a retried evening left the earlier EPUB in the bucket with
    // nothing referencing it and no cleanup anywhere. Deterministic means a
    // retry overwrites its own file.
    extractUrl = await uploadFile(objectPath, Buffer.from(built), mime, { exact: true });
    progress(`Daily reading: "${chapterFileName(bookMeta, chapterMeta, ownerDate, ext)}" ready`);

    // Drive drop (docs/daily-reading.md §5.3 v1): the folder the Boox would
    // sync. BLOCKED today — DAILY_READING_DRIVE_FOLDER_ID is deliberately unset
    // (§5.3), so this path waits behind that variable. Optional — no folder
    // configured, no drop — and NON-FATAL: the in-app download link and
    // /api/library/today are the floor that always works, so a Drive hiccup
    // costs sync convenience, never the evening.
    const dropFolder = process.env.DAILY_READING_DRIVE_FOLDER_ID?.trim();
    if (dropFolder) {
      try {
        driveFileId = await dropToDrive(dropFolder, chapterFileName(bookMeta, chapterMeta, ownerDate, ext), built, mime);
        progress("Daily reading: dropped in Drive for the e-reader");
      } catch (err) {
        progress(`Daily reading: Drive drop failed (${err instanceof Error ? err.message.slice(0, 80) : err}) — the in-app link still works`);
      }
    }
  }

  const reading = await prisma.dailyReading.upsert({
    where: { userId_forDate: { userId, forDate } },
    create: {
      userId, forDate, chapterId: winnerId, revealAt, status: "ready",
      rationale: verdict.rationale, focusQuestions: JSON.stringify(verdict.focusQuestions),
      candidatesJson: JSON.stringify(candidates.map((c) => ({ chapterId: c.id, label: c.label }))),
      extractUrl, driveFileId, error: null,
    },
    update: {
      chapterId: winnerId, revealAt, status: "ready",
      rationale: verdict.rationale, focusQuestions: JSON.stringify(verdict.focusQuestions),
      candidatesJson: JSON.stringify(candidates.map((c) => ({ chapterId: c.id, label: c.label }))),
      extractUrl, driveFileId, error: null,
    },
    select: { id: true },
  });

  // Only now — a chapter that failed to be delivered must stay eligible.
  await prisma.libraryChapter.update({ where: { id: winnerId }, data: { lastServedAt: new Date() } });

  return {
    status: "ready",
    detail: `${winner.book.author} — ${winner.book.title} · "${winner.title}"`,
    readingId: reading.id,
    chapterId: winnerId,
  };
}

/**
 * `runDailyReading`, with its failures written down.
 *
 * The pipeline's own dead ends (too small a catalogue, a shortlist naming
 * nothing, three unreadable books) each upsert an `error` row before returning.
 * A THROW did not — and a throw is the EXPECTED failure on this account: with
 * `subscriptionOnly`, an Abo call the subscription cannot serve raises
 * SubscriptionOnlyError out of generateContentWithRetry rather than billing the
 * API. The evening then left no row, the dashboard renders no card without one,
 * and "the run died" looked exactly like "the run never happened" — the single
 * state the error card exists to show.
 *
 * `now` is pinned HERE and handed down, so the row this writes lands on the
 * same (userId, forDate) key the run itself used — a long run that crosses
 * Berlin midnight must not record its failure under tomorrow.
 *
 * A `ready` row is never overwritten. The only throw left after the chapter is
 * stored is the `lastServedAt` write, and losing a delivered evening to it
 * would be a worse lie than the one being fixed; the job is still marked failed
 * by the caller, which is where that belongs.
 */
export async function runDailyReadingGuarded(opts: RunOptions): Promise<DailyReadingResult> {
  const now = opts.now ?? new Date();
  try {
    return await runDailyReading({ ...opts, now });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    const forDate = dayStart(now);
    try {
      const existing = await prisma.dailyReading.findUnique({
        where: { userId_forDate: { userId: opts.userId, forDate } },
        select: { status: true },
      });
      if (existing?.status !== "ready") {
        await prisma.dailyReading.upsert({
          where: { userId_forDate: { userId: opts.userId, forDate } },
          create: { userId: opts.userId, forDate, chapterId: "", revealAt: revealTime(now), status: "error", error: detail.slice(0, 500) },
          update: { status: "error", error: detail.slice(0, 500) },
        });
      }
    } catch (writeErr) {
      // The row IS the card, but it is not the diagnosis — the caller logs the
      // real failure either way, so a database that is also down costs the card
      // and nothing else.
      opts.progress?.(`Daily reading: the failure could not be recorded (${writeErr instanceof Error ? writeErr.message.slice(0, 80) : writeErr})`);
    }
    return { status: "error", detail };
  }
}

// §7 Drive drop and helpers
/**
 * Put tonight's chapter where the e-reader syncs. Update-in-place when a file
 * of the same name already exists (a retried evening must not litter the
 * folder with duplicates — Drive happily stores two files under one name).
 * The folder must be shared with GOOGLE_SERVICE_ACCOUNT_EMAIL as an editor.
 * @googleapis/drive is imported lazily — and it is the SCOPED package, not the
 * googleapis meta-package, whose 300-API type surface OOM-killed the container
 * build's TypeScript pass (2 GB heap, measured 2026-08-12).
 */
async function dropToDrive(folderId: string, name: string, bytes: Uint8Array, mimeType = "application/epub+zip"): Promise<string> {
  const { drive: driveApi, auth: driveAuth } = await import("@googleapis/drive");
  const { Readable } = await import("stream");
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) throw new Error("service account not configured");
  // Same-package GoogleAuth — see the note in scripts/index-library.ts.
  const auth = new driveAuth.GoogleAuth({
    credentials: { client_email: email, private_key: key },
    scopes: ["https://www.googleapis.com/auth/drive"],
  });
  const drive = driveApi({ version: "v3", auth });

  const existing = await drive.files.list({
    q: `'${folderId}' in parents and name = '${name.replace(/'/g, "\\'")}' and trashed = false`,
    fields: "files(id)",
    pageSize: 1,
  });
  const media = { mimeType, body: Readable.from(Buffer.from(bytes)) };
  const priorId = existing.data.files?.[0]?.id;
  if (priorId) {
    await drive.files.update({ fileId: priorId, media });
    return priorId;
  }
  const created = await drive.files.create({ requestBody: { name, parents: [folderId] }, media, fields: "id" });
  if (!created.data.id) throw new Error("Drive returned no file id");
  return created.data.id;
}

/** The PDF chapter for a catalogue row: the page range STORED at ingestion
 *  when the row has one (every row written since PDFs arrived), else the
 *  parser's chapter at that ordinal (legacy rows only). */
function pdfChapterOf(
  chapters: PdfChapter[],
  row: { ordinal: number; title: string; wordCount: number; startPage: number | null; endPage: number | null },
): PdfChapter | null {
  if (row.startPage && row.endPage) return pdfChapterFromRange(row.ordinal, row.title, row.startPage, row.endPage, row.wordCount);
  return chapters[row.ordinal] ?? null;
}

/** Tags are a JSON string column; a corrupted one must not take the run down. */
function safeTags(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}
