// The lane context every model call of a lane runs in (runInLane): the dispatcher reports each served call into it
// and a lane may force one model onto every step. Born as comparison mode's (Vergleichsmodus) server half; that mode ran
// only on v1's uploads and gradings and left with v1 on 2026-11-29 (docs/decisions.md). Nothing in the app opens a lane
// any more: the dispatcher's two hooks (`noteLaneCall`, `forcedModelFor`) are inert outside one, and the team-lanes suite
// (tests/test-team-lanes.ts) opens one to see which model and login served each call.
import { AsyncLocalStorage } from "node:async_hooks";
import type { LaneCall } from "./compare-models";

/** A lane: one model's run. */
export interface CompareLane {
  /** Forced onto every step (resolveStepModels). Undefined = record only: the run keeps the account's own model settings. */
  model?: string;
  group: string;
  calls: LaneCall[];
}

const laneStore = new AsyncLocalStorage<CompareLane>();

/** Run `run` as one lane. Everything it awaits — every pipeline step, every
 *  generateContentWithRetry — sees the lane (the same mechanism as the Abo module
 *  turn in `src/lib/llm/gemini-cli-logins.ts`). */
export function runInLane<T>(lane: CompareLane, run: () => Promise<T>): Promise<T> {
  return laneStore.run(lane, run);
}

export function currentLane(): CompareLane | undefined {
  return laneStore.getStore();
}

/** The dispatcher's report of one served call. Outside a lane: nothing, not even a
 *  read — every ordinary run is unaffected. */
export function noteLaneCall(call: LaneCall): void {
  laneStore.getStore()?.calls.push(call);
}

/** The one model every step must run on, or null for the account's own settings: a
 *  lane's model first, then a pinned model the caller passes. */
export function forcedModelFor(pinnedModel?: string | null): string | null {
  return laneStore.getStore()?.model ?? (pinnedModel || null);
}
