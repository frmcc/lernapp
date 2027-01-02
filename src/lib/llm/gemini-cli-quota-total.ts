// The Gemini-Abo quota of an account's logins as ONE share per refill window (aboQuotaTotal): the sidebar meter's „5 h“
// and „Woche“ over every login the account dispatches on. Pure and client-safe: only types come from the reader
// (gemini-cli-quota.ts). Views: src/components/llm/AboQuotaMeter.tsx, AboQuotaDetails.tsx. Suite: test:cliquota.
/**
 * [owner, 2026-11-26] „no matter how many accounts I have connected … combines them as total usage limit for 5 hour and
 * weekly“. Google meters each login by itself (agy 1.5 `/usage`: per group of models one 5-hour and one weekly bucket,
 * `gemini-cli-quota.ts › parseAgyUsage`), so the total is the MEAN of what the logins have left: every login counts
 * as one equal share of the whole, however many there are (tiers are not told apart, agy names no absolute size).
 *
 * Three rules beyond the mean:
 *   1. only the logins the asking account dispatches on count (`AboQuotaLoginView.mine`) — a paused, removed or
 *      foreign login adds nothing he could use;
 *   2. a share whose reset has passed since the read is full again (a read is up to ten minutes old, longer while a
 *      generation holds the login);
 *   3. a login whose WEEK is used up serves nothing until the week's reset, whatever its 5-hour share says: for the
 *      5-hour total it counts as empty and refills at that reset.
 */
import type { AboQuotaLoginView, AboQuotaModel, AboQuotaView } from "./gemini-cli-quota";

/** The two windows of the meter: the session's hours („5h“) and the week. */
export type QuotaWindowKind = "session" | "week";

/** A window as agy names it („5h“, „Weekly“, „Session“) → its kind; a day's window or an unknown one → null. */
export function quotaWindowKind(window: string | null): QuotaWindowKind | null {
  if (!window) return null;
  if (/week|woche|^7\s*d/i.test(window)) return "week";
  if (/day|daily|^tag$|^24\s*h/i.test(window)) return null;
  return /^\d+\s*h|session|sitzung|hour/i.test(window) ? "session" : null;
}

/** The Google subscription serves Gemini only; agy also lists the Claude and GPT group. By name or id: a display name („Argon“) need
 *  not say Gemini. */
export function isGeminiQuotaLine(m: AboQuotaModel): boolean {
  return /gemini/i.test(`${m.label} ${m.id ?? ""}`);
}

/** What one login has left in one window. */
export interface AboQuotaShare {
  /** 0–1; 1 once its reset has passed. */
  left: number;
  /** When it is full again (ISO); null when it is full, or agy named no time. */
  resetAt: string | null;
}

/** One login of the account with its two shares; null = its read names no such window (or it was never read). */
export interface AboQuotaLoginShares {
  login: AboQuotaLoginView;
  session: AboQuotaShare | null;
  week: AboQuotaShare | null;
  /** Rule 3: its week is used up, so its 5-hour share counts as empty until `week.resetAt`. */
  weekOut: boolean;
}

/** The account's logins together, in one window. */
export interface AboQuotaWindowTotal {
  /** The mean of what the logins naming this window have left, 0–1; null when none names it. */
  left: number | null;
  /** How many logins that is. */
  counted: number;
  /** The soonest moment one of them is full again (ISO); null when all are full or name no time. */
  nextAt: string | null;
  /** When the last of them is full again; equal to `nextAt` while only one refills. */
  fullAt: string | null;
}

export interface AboQuotaTotal {
  /** The logins that count (rule 1), in the view's order. */
  logins: AboQuotaLoginShares[];
  /** The view's other logins: paused, removed, or reserved for another account. */
  others: number;
  session: AboQuotaWindowTotal;
  week: AboQuotaWindowTotal;
}

/** A login's share in one window: the mean of its lines of that kind (one line since agy 1.5; a model each before),
 *  refilled where the reset has passed (rule 2); full again when the last line is. */
function shareOf(lines: AboQuotaModel[], kind: QuotaWindowKind, now: number): AboQuotaShare | null {
  let sum = 0;
  let count = 0;
  let resetAt = 0;
  for (const m of lines) {
    if (m.remaining === null || quotaWindowKind(m.window) !== kind) continue;
    const reset = m.resetAt ? Date.parse(m.resetAt) : NaN;
    const left = reset <= now ? 1 : m.remaining;
    sum += left;
    count++;
    if (left < 1 && reset > resetAt) resetAt = reset;
  }
  return count ? { left: sum / count, resetAt: resetAt ? new Date(resetAt).toISOString() : null } : null;
}

function windowTotal(shares: (AboQuotaShare | null)[]): AboQuotaWindowTotal {
  const known = shares.filter((s): s is AboQuotaShare => s !== null);
  if (!known.length) return { left: null, counted: 0, nextAt: null, fullAt: null };
  // ISO stamps of one format (toISOString) sort as their times do.
  const resets = known.map((s) => s.resetAt).filter((r): r is string => r !== null).sort();
  return {
    left: known.reduce((sum, s) => sum + s.left, 0) / known.length,
    counted: known.length,
    nextAt: resets[0] ?? null,
    fullAt: resets[resets.length - 1] ?? null,
  };
}

/** The view's logins of the asking account as one share per window, at `now` (header: the mean and its three rules). */
export function aboQuotaTotal(view: AboQuotaView, now: number): AboQuotaTotal {
  const logins = view.logins.filter((l) => l.mine).map((login): AboQuotaLoginShares => {
    const lines = login.quota?.models ?? [];
    const gemini = lines.filter(isGeminiQuotaLine);
    const own = gemini.length ? gemini : lines;
    const week = shareOf(own, "week", now);
    return { login, session: shareOf(own, "session", now), week, weekOut: !!week && week.left <= 0 };
  });
  return {
    logins,
    others: view.logins.length - logins.length,
    session: windowTotal(logins.map((l) => (l.session && l.weekOut ? { left: 0, resetAt: l.week?.resetAt ?? null } : l.session))),
    week: windowTotal(logins.map((l) => l.week)),
  };
}
