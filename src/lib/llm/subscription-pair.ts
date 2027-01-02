// Both subscriptions in turn („Beide Abos“ in Settings › „KI“): which of the two serves a call, by what is left of each, and
// the hand-over when one cannot. Callers: gemini-retry.ts, team-drain.ts, subscription-picture.ts. Server only. Suite: aipair.
import { prisma } from "@/lib/db";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { aiChoiceOf } from "./ai-source";
import { sourceReady } from "./ai-setup";
import { isCodexModel } from "./codex-models";
import { aboQuotaView, type AboQuotaView } from "./gemini-cli-quota";
import { aboQuotaTotal } from "./gemini-cli-quota-total";
import { QUOTA_OUT_WORDS, QUOTA_REPROBE_MS, isQuotaText, loginLines, resetInMs } from "./gemini-cli-quota-text";
import { modelWithEffort, parseStepModels } from "./step-models";

/**
 * THE RULES
 *   • The side with clearly more left goes first (LEAN_GAP); otherwise they take turns. A side's share is its tightest
 *     window: a full 5-hour window is worth nothing in a week that is used up.
 *   • A side that cannot serve a call hands that call to the other, at once. A paid API never takes over.
 *   • A side whose quota is out, or whose sign-in was refused, is left alone until its reset (or for QUOTA_REPROBE_MS).
 *   • With both out the failure names both resets, and the queue waits for the sooner one.
 *   • With only one signed in, that one serves alone.
 */
export type PairSide = "abo" | "codex";

/** The models of the two sides; null = that side is not signed in. */
export interface SubscriptionPair { abo: string | null; codex: string | null }

/** One side counts as better off from this difference on (shares 0–1). */
export const LEAN_GAP = 0.15;
/** How old the shares may be before they are read again, in the background. */
const LOAD_TTL_MS = 2 * 60_000;
const PAIR_TTL_MS = 60_000;
/** The step key of „Modell für alles“ (src/lib/concepts/concept-team-contract.ts › FLASH_STEP_KEY, a domain above this one). */
const ALL_KEY = "topic_scan";
/** How much of one side's reason goes into the failure of both. */
const LINE_MAX = 200;

const other = (side: PairSide): PairSide => (side === "abo" ? "codex" : "abo");

interface UserState {
  pair: { at: number; value: SubscriptionPair | null } | null;
  load: { at: number; left: Record<PairSide, number | null> } | null;
  reading: boolean;
  last: PairSide | null;
  outUntil: Record<PairSide, number>;
}

/** On globalThis: routes and the drainer may load this file as two modules, and both must know who is out. */
const users = ((globalThis as { __subscriptionPair?: Map<string, UserState> }).__subscriptionPair ??= new Map());

function stateOf(userId: string): UserState {
  let state = users.get(userId);
  if (!state) users.set(userId, state = { pair: null, load: null, reading: false, last: null, outUntil: { abo: 0, codex: 0 } });
  return state;
}

/** What is known about a side from its pictures says nothing about its texts, and the other way round: Google counts the
 *  two apart. So pictures keep a state of their own. */
const pictureKey = (userId: string): string => `${userId}/pictures`;

/** He signed in, signed out or chose anew: nothing known before counts. */
export function forgetSubscriptionPair(userId: string): void {
  users.delete(userId);
  users.delete(pictureKey(userId));
}

/** The account's two subscriptions; null when it does not run on both. */
export async function subscriptionPair(userId: string | null | undefined): Promise<SubscriptionPair | null> {
  if (!userId) return null;
  const state = stateOf(userId);
  if (state.pair && Date.now() - state.pair.at < PAIR_TTL_MS) return state.pair.value;
  const config = await prisma.appConfig.findUnique({ where: { userId }, select: { aiModel: true, aiPairModel: true, stepModels: true } });
  let value: SubscriptionPair | null = null;
  if (config && aiChoiceOf(config) === "both") {
    const picks = parseStepModels(config.stepModels);
    const [abo, codex] = await Promise.all([sourceReady(userId, "abo"), sourceReady(userId, "codex")]);
    value = { abo: abo ? modelWithEffort(picks, ALL_KEY, picks[ALL_KEY] || config.aiModel) : null, codex: codex ? config.aiPairModel : null };
  }
  state.pair = { at: Date.now(), value };
  return value;
}

// §1 What is left

/** What each side has left, 0–1: the mean over its accounts of their tightest window; null = not known. */
export function pairShares(view: AboQuotaView, now: number): Record<PairSide, number | null> {
  const shares: Record<PairSide, number[]> = { abo: [], codex: [] };
  for (const s of aboQuotaTotal(view, now).logins) {
    const known = [s.session, s.week].flatMap((w) => (w ? [w.left] : []));
    if (known.length) shares[s.login.provider === "chatgpt" ? "codex" : "abo"].push(Math.min(...known));
  }
  const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
  return { abo: mean(shares.abo), codex: mean(shares.codex) };
}

/** The side with clearly more left; null = about the same, or one is not known. */
export function leanOf(left: Record<PairSide, number | null>): PairSide | null {
  if (left.abo === null || left.codex === null || Math.abs(left.abo - left.codex) < LEAN_GAP) return null;
  return left.abo > left.codex ? "abo" : "codex";
}

/** `leanOf` the last read. Never waits: a stale read is renewed in the background, for the next call. */
export function pairLean(userId: string): PairSide | null {
  const state = stateOf(userId);
  if (!state.reading && (!state.load || Date.now() - state.load.at > LOAD_TTL_MS)) {
    state.reading = true;
    void aboQuotaView({ userId })
      .then((view) => { state.load = { at: Date.now(), left: pairShares(view, Date.now()) }; })
      .catch((err: unknown) => console.warn("[pair] the quotas could not be read:", err instanceof Error ? err.message : err))
      .finally(() => { state.reading = false; });
  }
  return state.load ? leanOf(state.load.left) : null;
}

/** Should this side start nothing now? Only while the other one can: with both out, a call fails and waits for the reset. */
export function pairSideOut(userId: string, side: PairSide, now = Date.now()): boolean {
  const { outUntil } = stateOf(userId);
  return outUntil[side] > now && outUntil[other(side)] <= now;
}

// §2 One call

/** Neither subscription served the call. Its message has one line per account, the form the queue reads
 *  (gemini-cli-quota-text.ts › loginLines). */
export class SubscriptionPairError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SubscriptionPairError";
  }
}

const textOf = (err: unknown): string => {
  const text = err instanceof Error ? err.message : String(err);
  const at = text.indexOf("Grund: ");
  return at >= 0 ? text.slice(at + "Grund: ".length) : text;
};
/** The side cannot take this call at all (an attachment it cannot read, no usable account): that says nothing about when
 *  the other one can, so it is left out of the failure of both. */
const cannotServe = (text: string): boolean => /not cli-servable|prompt too large|provider not available|no gemini-abo login/i.test(text);

/** agy's own words for it are „authentication failed or timed out“: no timeout. */
const signInRefused = (text: string): boolean => /authentication (?:failed|required)/i.test(text);

function noteOut(state: UserState, side: PairSide, text: string): void {
  if (!signInRefused(text) && !isQuotaText(text, QUOTA_OUT_WORDS)) return;
  // One line per Google account: the side is back with the first of them.
  const resets = (loginLines(text).length ? loginLines(text) : [text]).map(resetInMs);
  const known = resets.filter((ms): ms is number => ms !== null);
  state.outUntil[side] = Date.now() + (known.length === resets.length && known.length ? Math.min(...known) : QUOTA_REPROBE_MS);
}

const NAME: Record<PairSide, string> = { abo: "google-abo", codex: "chatgpt-abo" };
const linesOf = (side: PairSide, text: string): string[] => {
  const lines = side === "abo" ? loginLines(text) : [];
  return (lines.length ? lines : [`${NAME[side]}: ${text}`]).map((l) => l.slice(0, LINE_MAX));
};
const span = (ms: number): string => `${Math.floor(ms / 3_600_000)}h${Math.ceil((ms % 3_600_000) / 60_000)}m`;

export interface PairCall {
  userId: string;
  modelName: string;
  /** The caller chose the side itself (a lane of the team queue): start with the side `modelName` belongs to. */
  keepSide?: boolean;
  stepLabel: string;
  /** A picture, not a text (`pictureKey`). */
  picture?: boolean;
}

/** Serves one call on the two subscriptions: `call` runs it on the model it is given. */
export async function serveOnPair<T>(pair: SubscriptionPair, p: PairCall, call: (modelName: string) => Promise<T>): Promise<T> {
  const key = p.picture ? pictureKey(p.userId) : p.userId;
  const state = stateOf(key);
  const given: PairSide = isCodexModel(p.modelName) ? "codex" : "abo";
  const models = { ...pair, ...(pair[given] ? { [given]: p.modelName } : {}) };
  const wanted = p.keepSide ? given : pairLean(p.userId) ?? (state.last ? other(state.last) : given);
  const order = (pairSideOut(key, wanted) ? [other(wanted), wanted] : [wanted, other(wanted)]).filter((side) => models[side]);
  if (!order.length) return call(p.modelName);
  const failed: { side: PairSide; err: unknown; text: string }[] = [];
  for (const side of order) {
    const wait = state.outUntil[side] - Date.now();
    if (order.length > 1 && wait > 0) {
      const text = `quota used up — resets in ${span(wait)}`;
      failed.push({ side, err: new SubscriptionPairError(`${NAME[side]}: ${text}`), text });
      continue;
    }
    try {
      state.last = side;
      const res = await call(models[side]!);
      state.outUntil[side] = 0;
      return res;
    } catch (err) {
      if (err instanceof PipelineCancelledError) throw err;
      const text = textOf(err);
      noteOut(state, side, text);
      failed.push({ side, err, text });
      // A queued task's time is used up with it; the queue tries again.
      if (order.length < 2 || (p.keepSide && /timed out/i.test(text) && !signInRefused(text))) throw err;
      if (failed.length < order.length) console.warn(`[pair] ${p.stepLabel}: ${NAME[side]} failed (${text.slice(0, 200)}) — handing the call to ${NAME[other(side)]}`);
    }
  }
  const telling = failed.filter((f) => !cannotServe(f.text));
  if (telling.length < 2) throw (telling[0] ?? failed[0]).err;
  telling.sort((a, b) => NAME[b.side].localeCompare(NAME[a.side]));
  throw new SubscriptionPairError(`both subscriptions failed — ${telling.flatMap((f) => linesOf(f.side, f.text)).join(" | ")}`);
}
