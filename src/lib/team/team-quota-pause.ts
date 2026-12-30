/**
 * The quota pause's writes (suite teamdrain; the rules are pure in `src/lib/concepts/concept-team-quota.ts`): the drainer
 * (`src/lib/team/team-drain.ts`) raises `ConceptDrainer.quotaPauseUntil` only ever later, ends a pause that has passed once
 * a call is served (the row cleared, his quota parks released), and watches every call for a quota failure that names its
 * reset. The drainer holds the user's lease, so its row exists and no other drainer writes it; a fenced slice writes nothing.
 *
 * [P9h3, R5] Run 8's item preview (2026-10-03, width 6): 34 calls failed „Your AI credits balance is too low to continue“
 * (no reset named), one „Individual quota reached … Resets in 2h3m18s“ at 05:55:13 (the window reset at 07:58:31). Under
 * P9h2 the pause took the latest park's time (a 15-min park could shorten that reset), needed two parks within 10 min, and
 * stayed until it ran out however the next calls went; its credits-only parks went on to the night.
 */
import { prisma } from "@/lib/db";
import { classifyFailure, quotaResetAt } from "@/lib/concepts/concept-team-policy";
import type { TeamClock, TeamGenerate } from "@/lib/concepts/concept-team-types";

/** [P9h3, R5] pause = max(pause, until) in one conditional write, so two lanes failing together never lower it (run 8: the
 *  named 08:00:31 above every 15-min park). True when the pause moved. */
export async function raiseQuotaPause(userId: string, untilMs: number): Promise<boolean> {
  const until = new Date(untilMs);
  const raised = await prisma.conceptDrainer.updateMany({
    where: { userId, OR: [{ quotaPauseUntil: null }, { quotaPauseUntil: { lt: until } }] }, data: { quotaPauseUntil: until },
  });
  if (raised.count) console.log(`[team] quota pause until ${until.toISOString()}`);
  return raised.count > 0;
}

/**
 * [P9h3, R5] A call served once the pause has passed ends it: the row is cleared (a pause raised again meanwhile lies ahead
 * and stays) and his quota parks may run now — before, each waited out its own 15 / 60 / 30 min after the quota was back.
 * The quota parks released; null when no pause ended (none, or one still ahead).
 */
export async function endQuotaPause(userId: string, nowMs: number): Promise<number | null> {
  const now = new Date(nowMs);
  const ended = await prisma.conceptDrainer.updateMany({ where: { userId, quotaPauseUntil: { lte: now } }, data: { quotaPauseUntil: null } });
  if (!ended.count) return null;
  const released = await prisma.conceptTask.updateMany({
    where: { userId, status: "parked", parkReason: "quota", notBefore: { gt: now } }, data: { notBefore: now },
  });
  console.log(`[team] quota pause ended by a served call: ${released.count} quota park(s) released`);
  return released.count;
}

/**
 * He just gave the app an AI to run on (a Google login, an API key, the other source): everything of his that waits for one
 * may run now — the calls refused without a login or key (`long_park`, until the night) and the quota parks, whose reset
 * belonged to what ran before. A task that still cannot run parks itself again. Returns how many were woken; the caller
 * kicks the drain (`src/lib/team/team-kick.ts › startDrainIfIdle`).
 */
export async function wakeParked(userId: string, now: Date = new Date()): Promise<number> {
  await prisma.conceptDrainer.updateMany({ where: { userId }, data: { quotaPauseUntil: null } });
  const woken = await prisma.conceptTask.updateMany({
    where: { userId, status: "parked", parkReason: { in: ["long_park", "quota"] }, notBefore: { gt: now } }, data: { notBefore: now },
  });
  if (woken.count) console.log(`[team] an AI was set up: ${woken.count} waiting task(s) may run`);
  return woken.count;
}

/** [P9h3, R5] `generate`, watched: a quota failure that names its reset („Resets in 2h3m18s“) calls `onReset` with that
 *  reset + 2 min (`concept-team-policy.ts › quotaResetAt`) before it is rethrown — one such failure pauses background
 *  work, before the executor parks the task. `onReset` failing never hides the call's own error. [P9i2, K2] A failover's
 *  text pauses only when every login line is a quota and names its reset, then at the soonest: the 2026-10-03 probe's
 *  [A weekly | B empty reply] paused all his background work 98 h, now not at all; [A weekly | B 5-h window] 2.09 h. */
export function watchQuotaResets(generate: TeamGenerate, clock: TeamClock, onReset: (untilMs: number) => Promise<void>): TeamGenerate {
  return async (call) => {
    try {
      return await generate(call);
    } catch (err) {
      const reset = classifyFailure(err) === "quota" ? quotaResetAt(err, clock.now()) : null;
      if (reset !== null) await onReset(reset).catch((e: unknown) => console.warn(`[team] quota pause not raised: ${e instanceof Error ? e.message : String(e)}`));
      throw err;
    }
  };
}
