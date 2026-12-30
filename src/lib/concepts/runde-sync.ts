/**
 * What the Runde's hooks decide (book §6.4, §6.5, §6.9), pure so suite conceptui tables it rather
 * than reading the hooks' text: the reply to a refused answer and to a refused start, the client
 * attempt id's key and life, a reply naming an item the Runde has no view of, the image caps, every
 * request's timeout, the advance's delay after a send, the answer clock, the results marked seen and a failed
 * „seen“'s one retry, the ids the result poll asks for and how a day id compares before its first
 * reply, what a landing says (a toast off the dashboard, the live region on it), the quick drafts
 * the Runde shows, a twin's draft key, which builds still move by themselves and when „Stoppen“
 * sends. The hooks: `src/hooks/useConceptRunde.ts`, `src/hooks/useConceptPending.ts`,
 * `src/hooks/useConceptQueue.ts`, `src/hooks/useConceptDesk.ts`.
 * Pure and client-safe: no React, fetch or clock — every instant (and AbortSignal) is passed in.
 */
// SECTIONS (grep "^// §"): §1 replies · §2 timers and the clock · §3 polls and landings · §4 drafts, builds, the stop
import { resultToastText } from "@/lib/concepts/concept-labels";
import type { LectureBuildView } from "@/lib/concepts/library-views";
import { landedLine, summarySeenIds } from "@/lib/concepts/runde-results";
import { awaited, chainStepOf, type RundeAnswer, type RundeDraft, type RundeEvent, type RundeState } from "@/lib/concepts/runde-state";
import {
  MAX_ATTEMPT_IMAGES, MAX_ATTEMPT_IMAGE_CHARS, POLL_IDS_MAX, SENT_ADVANCE_MS, type AttemptView, type RundeItemView, type RundeView,
} from "@/lib/concepts/study-views";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";

// §1 replies

/** A Runde request still unanswered by then has failed like a lost connection („Nicht gesendet —
 *  nochmal versuchen“): the draft and its client attempt id stay for the resend. Long enough for an
 *  answer with scribbles (≤ MAX_ATTEMPT_IMAGE_CHARS) on a slow phone line. */
export const RUNDE_REQUEST_TIMEOUT_MS = 45_000;
/** The signal of every Runde, result-poll and queue request: `AbortSignal.timeout(RUNDE_REQUEST_TIMEOUT_MS)`
 *  from the AbortSignal passed in, none where it has no `timeout` (the request then waits as before).
 *  An abort fails like a lost reply, so a hung poll reschedules instead of stopping (P10R2-COR-08). */
export function requestTimeout(api: { timeout?: (ms: number) => AbortSignal } | undefined): AbortSignal | undefined {
  return typeof api?.timeout === "function" ? api.timeout(RUNDE_REQUEST_TIMEOUT_MS) : undefined;
}

/** What follows a refused answer's event: the deck refetched, the Runde reloaded, the day view (the
 *  hook's `rundeGone` dispatches itself), a toast that the item is gone — or nothing. */
export type RefusalFollow = "deck" | "reload" | "gone" | "item_toast" | null;

/**
 * A refused answer or study tap (book §6.5): 409 {error:"engine"} — the desk turns back to
 * "ladder" (reset, the deck refetched); another 409 — answered elsewhere, the Runde reloads („Schon
 * auf einem anderen Gerät beantwortet.“); 404 {error:"runde"} — the Runde is gone, back to the day;
 * another 404 — the item is gone, skipped with „Diese Frage gibt es nicht mehr.“; 400 / 413 — the
 * draft stays and the Runde says what is wrong; no reply or a 5xx — a network failure.
 */
export function refusalOf(status: number, error: string | null): { event: Extract<RundeEvent, { type: "failed" }>; then: RefusalFollow } {
  if (status === 409 && error === "engine") return { event: { type: "failed", reason: "runde_gone" }, then: "deck" };
  if (status === 409) return { event: { type: "failed", reason: "conflict" }, then: "reload" };
  if (status === 404 && error === "runde") return { event: { type: "failed", reason: "runde_gone" }, then: "gone" };
  if (status === 404) return { event: { type: "failed", reason: "item_gone" }, then: "item_toast" };
  if (status === 400 || status === 413) return { event: { type: "failed", reason: "refused", status }, then: null };
  return { event: { type: "failed", reason: "network" }, then: null };
}

/** A refused start or resume: 404 — today's plan has no such Runde (any more), back to the day; 409
 *  {error:"engine"} — the deck shows the ladder desk; anything else — „Nicht gesendet — nochmal versuchen“. */
export function openRefusalOf(status: number, error: string | null): "gone" | "deck" | "retry" {
  if (status === 404) return "gone";
  return status === 409 && error === "engine" ? "deck" : "retry";
}

/** One id per answer until the server has it (a resend after a lost reply is then recognised):
 *  `randomUUID`, else — LAN http is no secure context, it has none there — a v4 id from
 *  `getRandomValues` (the crypto object is passed in). */
export function newClientAttemptId(c: Pick<Crypto, "getRandomValues"> & { randomUUID?: () => string }): string {
  if (typeof c.randomUUID === "function") return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** An answer's client attempt id lives under its Runde, item and chain step: the same item served
 *  again in another Runde never resends an id the server filed under the first. */
export const clientIdKey = (rundeId: string, itemId: string, stepId?: string | null): string => `${rundeId}|${itemId}|${stepId ?? ""}`;

/** Whether a failed answer keeps its client attempt id for the resend: after no reply or a 5xx (the
 *  server may hold it) and after 400 / 413 (nothing stored; his fix goes out under it). A 409 or 404
 *  drops it — the server's answer stands, or the item moved on — as an accepted answer does. */
export const keepsClientId = (status: number): boolean => status === 0 || status >= 500 || status === 400 || status === 413;
/** The answer as composed (its images by content): a kept id goes out again only with the same answer.
 *  One edited after a lost reply is a new answer under a new id — the server's 409 then reloads the
 *  Runde with what it kept — never the old id's stored verdict under his new text (P10R2-COR-05). */
export function answerSignature(a: RundeAnswer, sketches?: readonly { image: string }[]): string {
  return JSON.stringify([a.itemId, a.stepId ?? null, a.text ?? null, a.members ?? null, a.choice ?? null, a.verdict ?? null, a.reason ?? null,
    a.fields ?? null, a.confidence, a.guessed, a.dontKnow, (sketches ?? []).map((x) => x.image)]);
}
/** The client attempt id a send carries: the kept one while its answer is unchanged, else `fresh()`. */
export const sendClientId = (kept: { id: string; sig: string } | undefined, sig: string, fresh: () => string): string =>
  kept && kept.sig === sig ? kept.id : fresh();

/** A reply whose queue names an item the Runde holds no view of — a „seen“ or an answer resent after
 *  a lost reply, whose first send already appended its RETRY or why-wrong item (P10R2-COR-03): the
 *  hook reads the Runde anew (applied like a poll), so that item is served, never skipped. */
export function queueGaps(runde: Pick<RundeView, "items"> | null, queue: readonly string[] | null, appended: readonly Pick<RundeItemView, "id">[]): boolean {
  if (!runde || !queue) return false;
  const known = new Set([...runde.items, ...appended].map((i) => i.id));
  return queue.some((id) => !known.has(id));
}

/** Scribbles and plots within the attempt route's caps (count and total characters); over them the
 *  draft stays and a toast asks him to remove one. */
export function imagesFit(images: readonly { image: string }[]): boolean {
  return images.length <= MAX_ATTEMPT_IMAGES && images.reduce((n, x) => n + x.image.length, 0) <= MAX_ATTEMPT_IMAGE_CHARS;
}

// §2 timers and the clock

/** The advance's delay, or null: SENT_ADVANCE_MS after a pro send — never while inert, nor under a
 *  report or appeal form on the item on screen (the reducer's `autoNext` rule: a form elsewhere holds
 *  nothing back). A verdict never moves on by itself ([owner, 2026-10-23], K-U1 replaced): it shows
 *  the PDF and waits for „Weiter“. */
export function advanceAfterOf(s: Pick<RundeState, "phase" | "trust" | "cursor">, active: boolean): number | null {
  if (!active || (s.trust && s.trust.itemId === s.cursor)) return null;
  return s.phase === "sent" ? SENT_ADVANCE_MS : null;
}

/** The item on screen and its chain step while he answers: the answer clock restarts when this changes. */
export function showKeyOf(s: RundeState): string | null {
  if (s.phase !== "answering" || !s.runde || !s.cursor) return null;
  return `${s.runde.id}|${s.cursor}|${chainStepOf(s, s.cursor)?.key ?? ""}`;
}

/** The item on screen for `answerMs` (book §6.5): its show key, shown since, hidden since (the page
 *  hidden, or another app tab, where the Runde is not on screen), hidden for how long. */
export interface ShowClock { key: string | null; shownAt: number; hiddenAt: number | null; hiddenMs: number }
export const NO_CLOCK: ShowClock = { key: null, shownAt: 0, hiddenAt: null, hiddenMs: 0 };

/** Hidden for the answer clock: the page is hidden, or the dashboard is not the tab on screen. */
export const clockHidden = (visibility: string, activeTab: string | null): boolean => visibility === "hidden" || activeTab !== "dashboard";
/** The clock as an item shows anew (already hidden when it shows unseen). */
export const clockShown = (key: string, now: number, hidden: boolean): ShowClock => ({ key, shownAt: now, hiddenAt: hidden ? now : null, hiddenMs: 0 });
/** The clock once the item turned hidden or visible; unchanged while it stays as it was. */
export function clockSeen(c: ShowClock, hidden: boolean, now: number): ShowClock {
  if (hidden) return c.hiddenAt === null ? { ...c, hiddenAt: now } : c;
  return c.hiddenAt === null ? c : { ...c, hiddenAt: null, hiddenMs: c.hiddenMs + (now - c.hiddenAt) };
}
/** Visible ms since the item showed (0 before it showed). */
export function visibleMsOf(c: ShowClock, now: number): number {
  if (!c.shownAt) return 0;
  return Math.max(0, now - c.shownAt - c.hiddenMs - (c.hiddenAt !== null ? now - c.hiddenAt : 0));
}

/** A failed „seen“ goes once more this long after, in the background, while its result stays open
 *  (VIS-2: a lost or timed-out tap otherwise waited for his next opening, its RETRY out of the open
 *  Runde meanwhile). */
export const SEEN_RETRY_MS = 4_000;
/** Whether a failed „seen“ goes again by itself: once (`retried` false), after no reply or a 5xx —
 *  a 4xx would answer the same; the next opening sends it anew either way. */
export const seenRetries = (status: number, retried: boolean): boolean => !retried && (status === 0 || status >= 500);
/** Whether a result is still open where its „seen“ came from: the one he opened (the day, the rail,
 *  the header pill, the summary), a deep „Weiß ich nicht“ in its verdict, or one the ended summary
 *  shows open (`runde-results.ts › summarySeenIds`). */
export function seenStillOpen(s: RundeState, openResultId: string | null, attemptId: string): boolean {
  return openResultId === attemptId || (s.phase === "verdict" && s.lastAttempt?.id === attemptId) || summarySeenIds(s).includes(attemptId);
}
/** The results in front of him that count as seen without a tap (K-U2): a graded deep result in the
 *  verdict (a deep „Weiß ich nicht“) and those the ended summary shows open (`runde-results.ts ›
 *  summarySeenIds`); nothing while inert. The hook marks each seen once (P10R2-RT-01). */
export function seenNowIds(s: RundeState, active: boolean): string[] {
  if (!active) return [];
  const a = s.phase === "verdict" ? s.lastAttempt : null;
  return [...(a?.deep && a.state === "graded" && !a.seen ? [a.id] : []), ...summarySeenIds(s)];
}

// §3 polls and landings

/** No grade and no appeal out any more. */
const settled = (v: AttemptView | undefined): boolean => !!v && v.state !== "pending" && v.appeal?.state !== "pending";

/** The ids the result poll asks for (GET /api/concepts/attempts?ids=, at most POLL_IDS_MAX): an
 *  ended Runde's awaited answers; on the day view its pending ids without a settled view; nothing
 *  while inert or while a Runde is on screen (its own poll runs). */
export function pollIdsOf(s: RundeState, dayPendingIds: readonly string[] | null, active: boolean): string[] {
  const ids = !active ? []
    : s.runde && s.ended ? awaited(s).map((a) => a.id)
    : s.phase === "idle" ? (dayPendingIds ?? []).filter((id) => !settled(s.views[id]))
    : [];
  return ids.slice(0, POLL_IDS_MAX);
}

/**
 * What a reply is compared with (`runde-state.ts › landedOf`): the session's views, and for an id
 * the day listed that no view holds yet, what made it pending — an answer with an appeal (graded
 * before he appealed) its appeal, any other its grade. A grade or ruling that came before the first
 * reply still lands; an appeal still pending, or stuck in "error", never does.
 */
export function beforeOf(views: Readonly<Record<string, AttemptView>>, asked: readonly string[], attempts: readonly AttemptView[]): Record<string, AttemptView> {
  const out: Record<string, AttemptView> = { ...views };
  const ids = new Set(asked);
  for (const a of attempts) {
    if (!ids.has(a.id) || out[a.id]) continue;
    out[a.id] = a.appeal ? { ...a, appeal: { ...a.appeal, state: "pending" } } : { ...a, state: "pending" };
  }
  return out;
}

/** What landings say (book §6.9): off the dashboard a toast per result — a grade, an appeal's
 *  ruling; never an answer left ungraded or voided — on it the desk's live region speaks each one
 *  (`runde-results.ts › landedLine`). */
export function landingNotes(landed: readonly AttemptView[], onDashboard: boolean, de: boolean): { toasts: { id: string; text: string }[]; live: string } {
  if (onDashboard) return { toasts: [], live: landed.map((a) => landedLine(a, de)).filter((t): t is string => !!t).join(". ") };
  return { toasts: landed.filter((a) => a.state === "graded").map((a) => ({ id: a.id, text: resultToastText(a, de) })), live: "" };
}
/** The live region's next text: a line equal to the one it holds gets a trailing no-break space (and
 *  back), so a second identical landing — two „STAT2 · Kurzfrage: Richtig“ — changes the region and
 *  is spoken (P10R2-UI-11); an empty line keeps what it holds. */
export function liveTextAfter(prev: string, next: string): string {
  if (!next) return prev;
  return prev === next ? `${next}\u00a0` : next;
}

// §4 drafts, builds, the stop

/** The quick drafts the Runde shows: an accepted answer clears its draft, yet his answer stays
 *  readable above its verdict (book §6.4: the input locks) until the item leaves the screen — or
 *  comes back to be answered again, empty. After „Weiß ich nicht“ nothing was his answer: what he had
 *  typed or picked never shows above „So steht es auf der Folie:“ (P10R2-COR-02). */
export function shownDrafts(drafts: Readonly<Record<string, RundeDraft>>, answered: { itemId: string; draft: RundeDraft } | null,
  s: Pick<RundeState, "phase" | "cursor"> & { lastAttempt?: Pick<AttemptView, "dontKnow"> | null }): Readonly<Record<string, RundeDraft>> {
  const keep = !!answered && answered.itemId === s.cursor && (s.phase === "verdict" || s.phase === "sent") && !s.lastAttempt?.dontKnow;
  return keep && answered ? { ...drafts, [answered.itemId]: answered.draft } : drafts;
}

/** The draft keys of a Runde's twins (P11, book §5.6): item id → its ladder question's id, for the
 *  items that carry `legacyQuestionId` only. `useConceptAnswers.ts › restoreDrafts` then reads, saves
 *  and clears a twin's sheet under `concept-contract.ts › conceptDraftKey(legacyQuestionId)` — the
 *  draft the ladder desk saved fills it, and what he types there is the ladder's draft again (a flip
 *  back finds it) — and every other item under its own id. */
export function draftKeysOf(items: readonly Pick<RundeItemView, "id" | "legacyQuestionId">[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of items) if (i.legacyQuestionId) out[i.id] = i.legacyQuestionId;
  return out;
}

/** A build that moves on by itself — polled while the dashboard shows it; a stopped, failed or
 *  finished one waits for his tap and polls nothing. */
export const buildMoves = (b: Pick<LectureBuildView, "state">): boolean =>
  b.state === "queued" || b.state === "running" || b.state === "waiting_login" || b.state === "waiting_quota";
/** „Stoppen“ under „Im Bau“ arms first (P10R2-SEC-01, as `src/components/jobs/BgTaskTray.tsx`): before
 *  a verified fact a stop discards the whole upload, every topic of it. A press sends only while that
 *  lecture is armed and the arm is younger than ARM_CONFIRM_MS; any other press (re)arms it. */
export const stopArms = (armed: { lectureId: string; at: number } | null, lectureId: string, now: number): boolean =>
  !armed || armed.lectureId !== lectureId || now - armed.at >= ARM_CONFIRM_MS;
