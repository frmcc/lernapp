// Hörsaal-Modus step 2 (docs/concepts-hall.md › "Step 2: Zum Merken"): the pure half of the slide memos — a reply checked
// and held to its caps, the view the hall reads, the request and the bold segments of a memo. No React, no DOM, no fetch,
// no database: the hall's client reads it too.

import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";

const H = CONCEPT_POLICY.hall;

/* ── a reply ── */

/** One `hall_memo` reply as the parser reads it: the MEMO block's TEXT and PLAIN, untouched. */
export interface HallMemoReply { text: string; plain: string }
/** A reply as code keeps it: `skip` for a slide with nothing to remember („—“), the fields it had to cut. */
export interface HallMemo { text: string; plain: string; skip: boolean; cut: ("text" | "plain")[] }

/** What a model writes for „nothing here“: the dash the prompt asks for, and its look-alikes. */
const NOTHING = new Set(["", "-", "–", "—", "n/a", "none", "keine", "nichts"]);
const isNothing = (v: string) => NOTHING.has(v.trim().replace(/^[[(„“"]+|[\])“”"]+$/g, "").trim().toLowerCase());

/** Bold markers paired: an odd last „**“ is dropped, so a cut never leaves a lone one. */
function balanceBold(text: string): string {
  const n = text.match(/\*\*/g)?.length ?? 0;
  if (n % 2 === 0) return text;
  const at = text.lastIndexOf("**");
  return text.slice(0, at) + text.slice(at + 2);
}

/** A field held to `max` characters: within it, its blank-line runs folded; past it, cut at the last space before the cap
 *  with „…“. Bold markers stay paired. */
function hold(value: string, max: number): { value: string; cut: boolean } {
  const v = value.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (v.length <= max) return { value: balanceBold(v), cut: false };
  const head = v.slice(0, max);
  const space = head.lastIndexOf(" ");
  return { value: `${balanceBold((space > max / 2 ? head.slice(0, space) : head).replace(/[,;:–—-]+$/, "").trimEnd())} …`, cut: true };
}

/**
 * Code keeps what the model wrote, as written: a TEXT of „—“ (or empty) marks the slide as one with nothing to remember, a
 * PLAIN of „-“ is none, and only a runaway field is cut — TEXT at `memoMaxChars`, PLAIN at `plainMaxChars`, bold-free.
 */
export function checkMemo(reply: HallMemoReply): HallMemo {
  if (isNothing(reply.text)) return { text: "", plain: "", skip: true, cut: [] };
  const text = hold(reply.text, H.memoMaxChars);
  const plain = isNothing(reply.plain) ? { value: "", cut: false } : hold(reply.plain.replace(/\*\*/g, ""), H.plainMaxChars);
  const cut: HallMemo["cut"] = [];
  if (text.cut) cut.push("text");
  if (plain.cut) cut.push("plain");
  return { text: text.value, plain: plain.value, skip: false, cut };
}

/** The pieces of a memo: `**term**` bold, the rest plain; unpaired markers read as plain text without them. */
export function memoSegments(text: string): { text: string; bold: boolean }[] {
  const t = balanceBold(text);
  const out: { text: string; bold: boolean }[] = [];
  let last = 0;
  for (const m of t.matchAll(/\*\*([^*]+?)\*\*/g)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: t.slice(last, at), bold: false });
    out.push({ text: m[1], bold: true });
    last = at + m[0].length;
  }
  if (last < t.length) out.push({ text: t.slice(last), bold: false });
  return out.filter((s) => s.text.length > 0);
}

/* ── the view ── */

/** What the hall shows about a deck's memos:
 *  - "none": never started (the hall starts it); "engine": the account's Konzept-Lernen is not the team engine;
 *  - "preparing": its run is open; "ready": every page answered; "partial": the run ended with some of them;
 *  - "failed": it ended without one. */
export type HallMemoState = "none" | "engine" | "preparing" | "ready" | "partial" | "failed";
/** One slide: "pending" not written yet, "done" with its memo, "skip" nothing to remember, "failed" its call failed for good. */
export type HallSlideMemoStatus = "pending" | "done" | "skip" | "failed";
export interface HallSlideMemo { page: number; status: HallSlideMemoStatus; text: string; plain: string }
export interface HallMemoView {
  state: HallMemoState;
  /** Pages answered (a skip too) / pages the run asks; null before a run. */
  progress: { done: number; total: number } | null;
  /** The run waits for the Abo's quota or credits and goes on by itself. */
  waiting: boolean;
  slides: HallSlideMemo[];
}
export const NO_MEMOS: HallMemoView = { state: "none", progress: null, waiting: false, slides: [] };

/** Whether an open hall should ask for the memos again (they are being written). */
export const memosPending = (v: Pick<HallMemoView, "state">) => v.state === "preparing";

/** The memo of `page`, or null when the run does not ask for it (past `maxPages`, or no run). */
export const memoOf = (v: Pick<HallMemoView, "slides">, page: number): HallSlideMemo | null => v.slides.find((s) => s.page === page) ?? null;

/** The first page after `page` with a written memo — a skip slide's „the next one is on slide N“; null when none. */
export const nextMemoPage = (v: Pick<HallMemoView, "slides">, page: number): number | null =>
  v.slides.reduce<number | null>((best, s) => (s.page > page && s.status === "done" && (best === null || s.page < best) ? s.page : best), null);

/* ── requests ── */

export const HALL_MEMO_ACTIONS = ["start", "retry", "rewrite"] as const;
/** start: begin when the deck has none; retry: resume a run that ended short; rewrite: a new run for the deck. */
export type HallMemoAction = (typeof HALL_MEMO_ACTIONS)[number];
export const memoActionOf = (raw: unknown): HallMemoAction | null => {
  const a = raw && typeof raw === "object" ? (raw as { action?: unknown }).action : undefined;
  return typeof a === "string" && (HALL_MEMO_ACTIONS as readonly string[]).includes(a) ? (a as HallMemoAction) : null;
};
/** The deck's memos, as the hall reads and starts them. */
export const hallMemosHref = (deckId: string) => `/api/concepts/hall/decks/${encodeURIComponent(deckId)}/memos`;
