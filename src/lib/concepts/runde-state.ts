/**
 * The Runde on the client (book §6.4, §6.5, §6.9): a reducer over the server's views (the queue,
 * summary, verdicts and requeues are `src/lib/concepts/concept-runde-store.ts › rundeView`'s), what
 * the views read from it, the answer as sent, poll cadence and focus. The root's key table is
 * `src/lib/concepts/runde-keys.ts`, the hooks' decisions `src/lib/concepts/runde-sync.ts`, the
 * results as the views list them `src/lib/concepts/runde-results.ts`. Pure and client-safe: no
 * React, fetch, clock or random; value imports are study-views constants only.
 */
// SECTIONS (grep "^// §"): §1 types · §2 reducer · §3 reads · §4 answers, polls
import {
  POLL_PENDING_MS, POLL_PENDING_SLOW_AFTER_MS, POLL_PENDING_SLOW_MS, POLL_QUEUE_IDLE_AFTER_MS, POLL_QUEUE_IDLE_MS, POLL_QUEUE_MS,
  type AttemptRequest, type AttemptResponse, type AttemptView, type RundeItemView, type RundeView, type TapResponse,
} from "@/lib/concepts/study-views";
import type { ItemFamily, ReportReason } from "@/lib/concepts/concept-item-contract";

// §1 types

/** A rail row: open, on screen, right ✓, comes back ↻, sent ⧗, graded ✓/✗ %, ungraded ⚠, void. */
export type RundeItemStatus = "open" | "current" | "right" | "again" | "sent" | "graded" | "ungraded" | "void";
/** idle = the day view; study: loading → answering → checking → verdict | sent → … → summary;
 *  mock: predict → loading → answering (free navigation) → confirmSubmit → submitted. */
export type RundePhase = "idle" | "loading" | "predict" | "answering" | "checking" | "verdict" | "sent" | "confirmSubmit" | "submitted" | "summary";
/** An open report or appeal form: on an item (`attemptId` null before he answered) or an answer. */
export interface TrustForm { kind: "report" | "appeal"; itemId: string; attemptId: string | null }
/** A quick item's draft (choice: the option's letter; verdict: „Stimmt“ = true). */
export interface RundeDraft { text?: string; choice?: string; verdict?: boolean; reason?: string; guessed?: boolean; fields?: Record<string, string> }
/** An answer without its transport fields (`attemptBody` adds them). */
export type RundeAnswer = Pick<AttemptRequest, "itemId" | "stepId" | "text" | "members" | "choice" | "verdict" | "reason" | "fields" | "confidence" | "guessed" | "dontKnow">;
/** A failed send: no response, 409, 404 {error:"item"}, 404 {error:"runde"}, 400 or 413. */
export type RundeFailure = "network" | "conflict" | "item_gone" | "runde_gone" | "refused";

/** cursor: the item on screen; lastAttempt: his last answer as it stands now; views: every attempt
 *  view of the session by id (kept across Runden); voided: reported here; studied: items he looked at
 *  first („Erst ansehen“, never an attempt); ended: POST end answered; failures: network failures in
 *  a row; landed: grades and rulings landed while he was here. */
export interface RundeState {
  phase: RundePhase; runde: RundeView | null; cursor: string | null; statuses: Record<string, RundeItemStatus>;
  lastAttempt: AttemptView | null; views: Record<string, AttemptView>; voided: string[]; studied: string[]; ended: boolean;
  armedDontKnow: boolean; failures: number; error: "send" | "offline" | "conflict" | "too_long" | "refused" | null;
  landed: string[]; trust: TrustForm | null;
}

export const INITIAL_RUNDE_STATE: RundeState = {
  phase: "idle", runde: null, cursor: null, statuses: {}, lastAttempt: null, views: {}, voided: [], studied: [], ended: false,
  armedDontKnow: false, failures: 0, error: null, landed: [], trust: null,
};

export type RundeEvent =
  | { type: "load" } | { type: "loaded"; runde: RundeView } | { type: "submit" }
  | { type: "answered"; res: AttemptResponse } | { type: "studied"; res: AttemptResponse }
  | { type: "failed"; reason: RundeFailure; status?: 400 | 413 }
  | { type: "next" } | { type: "autoNext" } | { type: "polled"; runde: RundeView } | { type: "landed"; attempts: AttemptView[] }
  | { type: "tapped"; res: TapResponse } | { type: "reported"; itemId: string; queue: string[] | null } | { type: "ended"; runde: RundeView }
  | { type: "armDontKnow" } | { type: "disarm" } | { type: "openTrust"; form: TrustForm } | { type: "closeTrust" }
  | { type: "goto"; itemId: string } | { type: "predict" } | { type: "confirmSubmit" } | { type: "cancelSubmit" }
  | { type: "submitted"; runde: RundeView } | { type: "pause" };

/** Taps on an answer or an item wherever it shows; what they change comes back through the reducer. */
export interface AttemptActions {
  override: (attemptId: string) => void; regrade: (attemptId: string) => void; appeal: (attemptId: string, text: string) => void;
  report: (itemId: string, reason: ReportReason, note: string | null, attemptId: string | null) => void;
  openTrust: (form: TrustForm) => void; closeTrust: () => void;
}
/** The Runde hook's controls. end: POST end, never twice; confirmImage: null until its route exists. */
export interface RundeControls extends AttemptActions {
  start: (key: string) => void; resume: (rundeId: string) => void; submit: (a: RundeAnswer) => void; study: (itemId: string) => void;
  next: () => void; pause: () => void; end: () => Promise<void>; armDontKnow: () => void; disarm: () => void; goto: (itemId: string) => void;
  openResult: (attemptId: string | null) => void; setDraft: (itemId: string, d: RundeDraft) => void;
  confirmImage: ((factId: string, ok: boolean) => void) | null;
}

/** A pending answer may re-slot its item (= `concept-session.ts › REQUEUE_FAMILIES` ∪ RETRY, pinned). */
export const REQUEUE_FAMILY_KEYS: ReadonlySet<ItemFamily> = new Set<ItemFamily>(["reverse_cue", "forward_cue", "set_recall", "statement", "single_choice", "retry"]);
/** A pro grade of the whole answer (= the server's `concept-attempt-grade.ts › DEEPISH`, pinned). */
export const DEEP_FAMILIES: ReadonlySet<ItemFamily> = new Set<ItemFamily>(["deep", "integration", "chain"]);

// §2 reducer

type Views = Readonly<Record<string, AttemptView>>;
const initialWith = (s: RundeState): RundeState => ({ ...INITIAL_RUNDE_STATE, views: s.views });
const itemOf = (r: RundeView, id: string | null): RundeItemView | null => (id === null ? null : r.items.find((i) => i.id === id) ?? null);
const servable = (r: RundeView, voided: readonly string[], id: string | null): boolean => id !== null && r.queue.includes(id) && !voided.includes(id) && !!itemOf(r, id);
const firstServable = (r: RundeView, voided: readonly string[]): string | null => r.queue.find((id) => servable(r, voided, id)) ?? null;

/** `list` merged into the Runde's attempts by id (new ones appended); other Runden's stay out. */
function withAttempts(r: RundeView, list: readonly AttemptView[]): RundeView {
  const mine = list.filter((a) => a.rundeId === r.id);
  const known = (a: AttemptView) => r.attempts.some((x) => x.id === a.id);
  return mine.length ? { ...r, attempts: [...r.attempts.map((x) => mine.find((a) => a.id === x.id) ?? x), ...mine.filter((a) => !known(a))] } : r;
}
function withItems(r: RundeView, appended: readonly RundeItemView[]): RundeView {
  const fresh = appended.filter((i) => !itemOf(r, i.id));
  return fresh.length ? { ...r, items: [...r.items, ...fresh] } : r;
}
/** Fresh views in; those that landed join `landed` once. */
function absorb(s: RundeState, list: readonly AttemptView[]): Pick<RundeState, "views" | "landed"> {
  if (!list.length) return { views: s.views, landed: s.landed };
  const views = { ...s.views };
  for (const a of list) views[a.id] = a;
  const fresh = landedOf(s.views, list).map((a) => a.id).filter((id) => !s.landed.includes(id));
  return { views, landed: fresh.length ? [...s.landed, ...fresh] : s.landed };
}

/** An appeal filed — a tap's reply, a poll, his first appeal read back after a 409 (P10R2-COR-05): its
 *  editor gives way to the ruling's line. */
const appealOpen = (s: RundeState, list: readonly AttemptView[]): TrustForm | null =>
  s.trust?.kind === "appeal" && list.some((a) => a.id === s.trust?.attemptId && !!a.appeal) ? null : s.trust;

/** The cursor moves: the arm ends, a form on the item left behind closes. */
function moveTo(s: RundeState, phase: RundePhase, cursor: string | null): RundeState {
  const left = s.cursor !== null && s.cursor !== cursor && s.trust?.itemId === s.cursor;
  return { ...s, phase, cursor, armedDontKnow: false, trust: left ? null : s.trust };
}
/** On to the next servable item (queued, known, not reported), or the summary. */
function advance(s: RundeState): RundeState {
  const next = s.runde ? firstServable(s.runde, s.voided) : null;
  return next ? moveTo(s, "answering", next) : moveTo(s, "summary", null);
}
/** A mock's next unanswered item (item order, wrapping). */
function mockNext(s: RundeState, r: RundeView, from: string | null): string | null {
  const answered = new Set(r.attempts.filter((a) => a.next === null).map((a) => a.itemId));
  const i = r.items.findIndex((x) => x.id === from);
  const order = [...r.items.slice(i + 1), ...r.items.slice(0, i + 1)];
  return order.find((x) => !answered.has(x.id) && !s.voided.includes(x.id))?.id ?? from ?? r.items[0]?.id ?? null;
}
/** The Runde a poll read: its summary names no next Runde (only „end“ plans one), so the one on screen stays. */
function withNext(r: RundeView, before: RundeView): RundeView {
  const next = before.summary?.next ?? null;
  return next && r.summary && !r.summary.next ? { ...r, summary: { ...r.summary, next } } : r;
}
/** After the server moved the queue: an answering cursor that left it moves on (a view with a
 *  summary: to it); a summary whose Runde got an item back (a landed miss, a RETRY) resumes. */
function settle(s: RundeState): RundeState {
  const r = s.runde;
  if (!r || r.mode !== "study") return s;
  if (s.phase === "answering" && (r.summary || !servable(r, s.voided, s.cursor))) return r.summary ? moveTo(s, "summary", null) : advance(s);
  const next = s.phase === "summary" && !s.ended && !r.summary ? firstServable(r, s.voided) : null;
  return next ? moveTo(s, "answering", next) : s;
}

function step(s: RundeState, e: RundeEvent): RundeState {
  const r = s.runde;
  switch (e.type) {
    case "load": return s.phase === "checking" ? s : { ...initialWith(s), phase: "loading" };
    case "loaded": {
      if (s.phase !== "loading") return s;
      const runde = e.runde;
      const base: RundeState = { ...(r?.id === runde.id ? s : initialWith(s)), runde };
      const next: RundeState = { ...base, ...absorb(base, runde.attempts) };
      if (runde.mode === "mock") {
        if (runde.mockResult) return { ...moveTo(next, "submitted", null), ended: true };
        return moveTo(next, "answering", itemOf(runde, next.cursor) ? next.cursor : mockNext(next, runde, null));
      }
      const first = firstServable(runde, next.voided);
      return runde.summary || !first ? moveTo(next, "summary", null) : moveTo(next, "answering", first);
    }
    case "submit": return s.phase === "answering" && r ? { ...s, phase: "checking", error: null, armedDontKnow: false } : s;
    case "answered": {
      if (!r || (s.phase !== "checking" && s.phase !== "answering")) return s;
      const a = e.res.attempt;
      const runde = withItems({ ...withAttempts(r, [a]), queue: e.res.queue }, e.res.appended);
      const base: RundeState = { ...s, ...absorb(s, [a]), runde, lastAttempt: a, failures: 0, error: null, armedDontKnow: false };
      if (a.next) return { ...base, phase: "answering", cursor: a.itemId };   // a chain step: the next step, same item
      if (runde.mode === "mock") return moveTo({ ...base, cursor: a.itemId }, "answering", mockNext(base, runde, a.itemId));
      if (a.verdict || a.deep) return { ...base, phase: "verdict", cursor: a.itemId };
      // a pro send: „sent“ shows no report form, so the item's open one closes (it would hold the advance)
      return { ...base, phase: "sent", cursor: a.itemId, trust: s.trust?.kind === "report" && s.trust.itemId === a.itemId ? null : s.trust };
    }
    case "studied": {   // an exposure, not an answer: never in attempts or views
      if (!r || (s.phase !== "answering" && s.phase !== "checking")) return s;
      const a = e.res.attempt;
      const studied = s.studied.includes(a.itemId) ? s.studied : [...s.studied, a.itemId];
      return { ...s, phase: "verdict", cursor: a.itemId, lastAttempt: a, studied, runde: { ...r, queue: e.res.queue }, failures: 0, error: null, armedDontKnow: false };
    }
    case "failed": {
      if (!r) return s.phase === "loading" ? initialWith(s) : s;
      const back: RundePhase = s.phase === "checking" || s.phase === "loading" ? "answering" : s.phase;
      if (e.reason === "network") return { ...s, phase: back, failures: s.failures + 1, error: s.failures >= 1 ? "offline" : "send" };
      if (e.reason === "refused") return { ...s, phase: back, error: e.status === 413 ? "too_long" : "refused" };
      if (e.reason === "conflict") return { ...s, phase: "loading", error: "conflict", armedDontKnow: false };
      if (e.reason === "runde_gone") return initialWith(s);
      const gone = s.cursor;   // item_gone: out of the Runde (its next view lists it no more), on to the next
      if (!gone) return s;
      const left: RundeState = { ...s, phase: back, runde: { ...r, queue: r.queue.filter((id) => id !== gone), items: r.items.filter((i) => i.id !== gone) } };
      if (back !== "answering") return left;
      return r.mode === "mock" ? moveTo(left, "answering", mockNext(left, left.runde as RundeView, null)) : advance(left);
    }
    case "next":
    case "autoNext":
      if (s.phase !== "verdict" && s.phase !== "sent") return s;
      return e.type === "autoNext" && s.trust?.itemId === s.cursor ? s : advance(s);   // a timer never closes his open form
    case "polled":
      if (s.phase === "idle" || s.phase === "loading" || s.phase === "checking") return s;
      if (r?.id !== e.runde.id) return { ...s, ...absorb(s, e.runde.attempts), trust: appealOpen(s, e.runde.attempts) };   // another Runde's: its answers only
      return settle({ ...s, ...absorb(s, e.runde.attempts), trust: appealOpen(s, e.runde.attempts), runde: withNext(e.runde, r) });
    case "landed":
      return e.attempts.length ? { ...s, ...absorb(s, e.attempts), trust: appealOpen(s, e.attempts), runde: r && withAttempts(r, e.attempts) } : s;
    case "tapped": {
      const a = e.res.attempt;
      const base: RundeState = { ...s, ...absorb(s, [a]), trust: appealOpen(s, [a]) };
      if (!r) return base;
      // the queue (and a RETRY) of the Runde the tap moved — this one's only, never another open Runde's
      const queue = e.res.queue && e.res.rundeId === r.id ? e.res.queue : null;
      const runde = withAttempts(r, [a]);
      return settle({ ...base, runde: queue ? withItems({ ...runde, queue }, e.res.appended) : runde });
    }
    case "reported": {
      const voided = s.voided.includes(e.itemId) ? s.voided : [...s.voided, e.itemId];
      const trust = s.trust?.kind === "report" && s.trust.itemId === e.itemId ? null : s.trust;
      // the queue of the Runde that held the item: this one's only when every id is an item here
      const queue = r && e.queue?.every((id) => !!itemOf(r, id)) ? e.queue : null;
      return settle({ ...s, voided, trust, runde: r && queue ? { ...r, queue } : r });
    }
    case "ended":
      if (r?.id !== e.runde.id || s.phase === "loading" || s.phase === "checking") return s;
      return { ...moveTo({ ...s, ...absorb(s, e.runde.attempts), runde: e.runde }, "summary", null), ended: true };
    case "armDontKnow": return s.phase === "answering" && !s.armedDontKnow ? { ...s, armedDontKnow: true } : s;
    case "disarm": return s.armedDontKnow ? { ...s, armedDontKnow: false } : s;
    case "openTrust": return { ...s, trust: e.form };
    case "closeTrust": return s.trust ? { ...s, trust: null } : s;
    case "goto":
      return r?.mode === "mock" && s.phase === "answering" && itemOf(r, e.itemId) ? moveTo(s, "answering", e.itemId) : s;
    case "predict": return s.phase === "idle" ? { ...initialWith(s), phase: "predict" } : s;
    case "confirmSubmit":
      return r?.mode === "mock" && s.phase === "answering" ? { ...s, phase: "confirmSubmit", armedDontKnow: false } : s;
    case "cancelSubmit": return s.phase === "confirmSubmit" ? { ...s, phase: "answering" } : s;
    case "submitted":
      if (r?.id !== e.runde.id || (s.phase !== "confirmSubmit" && s.phase !== "answering")) return s;
      return { ...moveTo({ ...s, ...absorb(s, e.runde.attempts), runde: e.runde }, "submitted", null), ended: true };
    case "pause": return s.phase === "checking" || s.phase === "idle" ? s : initialWith(s);
  }
}

/** The Runde's reducer (nothing predicted: every server answer carries its view). An event that does
 *  not apply returns the same state; INITIAL keeps `views`; another Runde's view never touches `runde`. */
export function rundeReducer(s: RundeState, e: RundeEvent): RundeState {
  const next = step(s, e);
  if (next === s) return s;
  const out: RundeState = { ...next, lastAttempt: next.lastAttempt && (next.views[next.lastAttempt.id] ?? next.lastAttempt) };
  const statuses: Record<string, RundeItemStatus> = {};
  for (const item of out.runde?.items ?? []) statuses[item.id] = statusOf(out, item);
  return { ...out, statuses };
}

/** Reported → void, on screen → current, else by its latest answer (no chain step); a quick grade
 *  is right when correct or weak („Ich meinte das“), again when it comes back. */
function statusOf(s: RundeState, item: RundeItemView): RundeItemStatus {
  if (s.voided.includes(item.id)) return "void";
  if (item.id === s.cursor) return "current";
  const list = s.runde?.attempts ?? [];
  let a: AttemptView | null = null;
  for (let i = list.length - 1; i >= 0 && !a; i--) if (list[i].itemId === item.id && list[i].next === null) a = viewOf(s, list[i]);
  if (!a) return "open";
  if (a.state === "pending" || a.state === "sealed") return "sent";
  if (a.state === "ungraded" || a.state === "void") return a.state;
  if (DEEP_FAMILIES.has(item.family)) return "graded";
  return a.countsAs === "correct" || a.countsAs === "weak" ? "right" : comesBack(s, item.id) ? "again" : "graded";
}

// §3 reads

const isState = (x: RundeState | Views): x is RundeState => typeof (x as RundeState).phase === "string";
export const currentItem = (s: RundeState): RundeItemView | null => (s.runde ? itemOf(s.runde, s.cursor) : null);
/** An attempt as it stands now, from the state's views or a views map. */
export function viewOf(s: RundeState | Views, a: AttemptView): AttemptView;
export function viewOf(s: RundeState | Views, a: AttemptView | null): AttemptView | null;
export function viewOf(s: RundeState | Views, a: AttemptView | null): AttemptView | null {
  return a && ((isState(s) ? s.views : s)[a.id] ?? a);
}
/** Does the item come back in this Runde (queued, not reported)? */
export const comesBack = (s: RundeState, itemId: string): boolean => !!s.runde?.queue.includes(itemId) && !s.voided.includes(itemId);

/** „Noch {k}× richtig“: the item's criterion and its answers in this Runde counted correct so far. */
export function criterionNow(s: RundeState, itemId: string): { need: number; have: number } | null {
  const need = (s.runde && itemOf(s.runde, itemId)?.criterion?.need) || 0;
  if (!s.runde || !need) return null;
  return { need, have: s.runde.attempts.filter((a) => a.itemId === itemId && a.next === null && viewOf(s, a).countsAs === "correct").length };
}

/** A chain's step he answers next: the one his latest step answer opened, else the served step. */
export function chainStepOf(s: RundeState, itemId: string | null): { key: string; prompt: string } | null {
  const item = s.runde ? itemOf(s.runde, itemId) : null;
  const mine = (s.runde?.attempts ?? []).filter((a) => a.itemId === itemId && a.state !== "void");
  const next = mine.length ? viewOf(s, mine[mine.length - 1]).next : null;
  if (next) return { key: next.stepId, prompt: next.text };
  return item?.chain ? { key: item.chain.step.key, prompt: item.chain.step.prompt } : null;
}

/** What the Runde's poll waits for: grades (no chain step) and appeal rulings. */
export function awaited(s: RundeState): AttemptView[] {
  return (s.runde?.attempts ?? []).map((a) => viewOf(s, a)).filter((a) => (a.state === "pending" && a.next === null) || a.appeal?.state === "pending");
}

/** A study summary not ended: its quick answers still graded whose miss would re-slot their item, else null. */
function quickAwaited(s: RundeState): number | null {
  const r = s.runde;
  if (s.phase !== "summary" || s.ended || r?.mode !== "study") return null;
  return r.attempts.filter((x) => { const a = viewOf(s, x); return a.state === "pending" && REQUEUE_FAMILY_KEYS.has(a.label.family); }).length;
}
/** [owner, 2026-11-01] How many quick answers the summary waits for: while any is graded the Runde is not done
 *  („Wird noch bewertet …“, ConceptRundeSummary's `waiting`) — a miss re-slots its item and `settle` resumes. */
export const summaryWaits = (s: RundeState): number => quickAwaited(s) ?? 0;
/** POST end now: a study summary, not ended, no quick answer still graded (a miss re-slots only while open). */
export const shouldEnd = (s: RundeState): boolean => quickAwaited(s) === 0;

/** The answers of `after` that landed since `before` (the state or its views): a grade or appeal
 *  ruling pending then, settled now. A chain lands once, with its last step. */
export function landedOf(before: RundeState | Views, after: readonly AttemptView[]): AttemptView[] {
  const was = isState(before) ? before.views : before;
  return after.filter((a) => {
    const b = was[a.id];
    if (!b || a.next !== null) return false;
    const ruled = a.appeal?.state === "kept" || a.appeal?.state === "raised" || a.appeal?.state === "lowered";
    return (b.state === "pending" && (a.state === "graded" || a.state === "ungraded" || a.state === "void")) || (b.appeal?.state === "pending" && ruled);
  });
}

/** A poll applies only when nothing was sent since it went out and nothing is in flight. */
export const acceptPoll = (sentEpoch: number, epoch: number, inFlight: number): boolean => sentEpoch === epoch && inFlight === 0;

/** Where focus goes (phase or cursor change, a form closing): never the page body. */
export function focusTarget(s: RundeState): "field" | "next" | "root" | null {
  return s.phase === "answering" ? "field" : s.phase === "verdict" ? "next" : s.phase === "idle" ? null : "root";
}
/** ConceptRunde's rescue on every render (P10-COR-04, pinned P10R2-RT-05): a focus lost where Enter
 *  would start a v1 review goes to „Weiter“ under a verdict, else the root; none while idle or kept. */
export const rescueOf = (phase: RundePhase, lost: boolean, target: ReturnType<typeof focusTarget>): "next" | "root" | null =>
  phase === "idle" || !lost ? null : target === "next" ? "next" : "root";

// §4 answers, polls

/** A quick item's answer from its draft (a list: one member per non-empty line). A sheet or chain
 *  carries the typed text; its composed answer, confidence and step are the caller's. */
export function answerOf(item: RundeItemView, draft: RundeDraft | undefined): RundeAnswer {
  const d = draft ?? {};
  const a: RundeAnswer = { itemId: item.id, confidence: null, guessed: item.confidenceMode === "guess_flag" && !!d.guessed, dontKnow: false };
  const text = (d.text ?? "").trim(), reason = (d.reason ?? "").trim();
  const members = item.answerMode === "lines" ? (d.text ?? "").split("\n").map((l) => l.trim()).filter(Boolean) : [];
  const fields = item.answerMode === "numeric" ? Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)) : {};
  switch (item.answerMode) {
    case "lines": if (members.length) a.members = members; break;
    case "choice": if (d.choice) a.choice = d.choice; break;
    case "verdict": case "numeric":
      if (typeof d.verdict === "boolean" && item.answerMode === "verdict") a.verdict = d.verdict;
      if (Object.keys(fields).length) a.fields = fields;
      if (reason) a.reason = reason;
      break;
    default: if (text) a.text = text;
  }
  return a;
}

/** Can the quick draft be checked? A statement needs its verdict (the reason is optional). */
export function hasQuickAnswer(item: RundeItemView, draft: RundeDraft | undefined): boolean {
  const a = answerOf(item, draft);
  return item.answerMode === "verdict" ? a.verdict !== undefined : !!(a.text || a.members || a.choice || a.fields || a.reason);
}

/** What „Speichern“ / Enter would record for a mock sitting's item on screen (ConceptRunde's quick check and deep save:
 *  no confidence, a chain its step), or null when it holds no answer; `sheetAnswered` is `answer-compose.ts › hasAnswer`
 *  over v2's answer maps. „Abgeben“ saves it first, so a typed answer is never lost to the count (VIS14-2). */
export function shownAnswer(s: RundeState, drafts: Readonly<Record<string, RundeDraft>>, sheetAnswered: (itemId: string) => boolean): RundeAnswer | null {
  const item = currentItem(s);
  if (!item || s.runde?.mode !== "mock" || s.phase !== "answering" || s.statuses[item.id] === "void") return null;
  if (item.answerMode !== "sheet" && item.answerMode !== "chain") return hasQuickAnswer(item, drafts[item.id]) ? answerOf(item, drafts[item.id]) : null;
  const step = item.answerMode === "chain" ? chainStepOf(s, item.id) : null;
  return sheetAnswered(item.id) ? { itemId: item.id, ...(step ? { stepId: step.key } : {}), confidence: null, guessed: false, dontKnow: false } : null;
}

/** The POST body in the route's order; empty fields left out, sketches as label and image. */
export function attemptBody(a: RundeAnswer, o: { clientAttemptId: string; answerMs: number; sketches?: readonly { label: string; image: string }[] }): AttemptRequest & { action: "attempt" } {
  const body: Record<string, unknown> = {
    action: "attempt", itemId: a.itemId, clientAttemptId: o.clientAttemptId, stepId: a.stepId, text: a.text, members: a.members, choice: a.choice,
    verdict: a.verdict, reason: a.reason, fields: a.fields, sketches: o.sketches?.length ? o.sketches.map((x) => ({ label: x.label, image: x.image })) : undefined,
    confidence: a.confidence, guessed: a.guessed, dontKnow: a.dontKnow, answerMs: Number.isFinite(o.answerMs) ? Math.max(0, Math.round(o.answerMs)) : 0,
  };
  return Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) as unknown as AttemptRequest & { action: "attempt" };
}

/** The Runde's poll: fast, slow once its view has not changed for POLL_PENDING_SLOW_AFTER_MS. */
export const pendingPollMs = (unchangedMs: number): number => (unchangedMs < POLL_PENDING_SLOW_AFTER_MS ? POLL_PENDING_MS : POLL_PENDING_SLOW_MS);
/** The build queue's poll: fast, idle after POLL_QUEUE_IDLE_AFTER_MS unchanged. */
export const queuePollMs = (unchangedMs: number): number => (unchangedMs < POLL_QUEUE_IDLE_AFTER_MS ? POLL_QUEUE_MS : POLL_QUEUE_IDLE_MS);
