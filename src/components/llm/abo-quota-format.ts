// abo-quota-format: the words and colours the two Abo quota views share (AboQuotaMeter, AboQuotaDetails) —
// a time span, a countdown, a Berlin clock time, a bar's tone and width, a window total in a sentence. Imported from this
// folder only.

import type { AboQuotaWindowTotal } from "@/lib/llm/gemini-cli-quota-total";
import { fmtPercent } from "@/lib/ui/format";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** „3 h 12 min“, „2 T 4 h“, „12 min“ — the time until `iso`, to the minute; null once it has passed. Its spaces do not
 *  break: a time span never wraps in the middle (the meter's row, a tooltip). */
export function span(iso: string, now: number, de: boolean): string | null {
  const ms = Date.parse(iso) - now;
  if (!(ms > 0)) return null;
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  const m = Math.ceil((ms % HOUR) / MIN);
  const parts = d ? [`${d} ${de ? "T" : "d"}`, h ? `${h} h` : ""] : h ? [`${h} h`, m ? `${m} min` : ""] : [`${m} min`];
  return parts.filter(Boolean).join(" ").replace(/ /g, "\u00A0");
}

/** „in 3 h 12 min“, „in 2 T 4 h“ — `span` as a countdown; „jetzt“ once the time has passed. */
export function until(iso: string, now: number, de: boolean): string {
  const left = span(iso, now, de);
  return left ? `in ${left}` : de ? "jetzt" : "now";
}

/** „Do., 09:12“ — weekday and time in Berlin, the zone every other date of the app is shown in. */
export function when(iso: string, de: boolean): string {
  return new Date(iso).toLocaleString(de ? "de-DE" : "en-GB", { timeZone: "Europe/Berlin", weekday: "short", hour: "2-digit", minute: "2-digit" });
}

/** A bar's colour by what is left: half or more, a fifth or more, less. */
export const tone = (left: number) => (left >= 0.5 ? "bg-(--grade-pass-accent)" : left >= 0.2 ? "bg-(--grade-mid)" : "bg-(--grade-fail-accent)");

/** A bar's width in percent: what is left, never a sliver too thin to see while anything is. */
export const barWidth = (left: number) => (left > 0 ? Math.max(3, Math.round(left * 100)) : 0);

/** „73 % frei“ — a share in the views' words. */
export const leftWords = (left: number, de: boolean, language: string) => `${fmtPercent(left * 100, language)} ${de ? "frei" : "left"}`;

/** A window total in one sentence, for the collapsed meter's tooltip and its accessible name: „73 % frei, wieder voll in
 *  2 h 32 min“; with several logins refilling at different times, the next one. */
export function totalWords(w: AboQuotaWindowTotal | null, now: number, de: boolean, language: string): string {
  if (!w || w.left === null) return de ? "noch kein Wert" : "no value yet";
  const left = leftWords(w.left, de, language);
  const refill = w.nextAt ? span(w.nextAt, now, de) : null;
  if (!refill) return left;
  const one = w.nextAt === w.fullAt;
  return de
    ? `${left}, ${one ? "wieder voll in" : "nächstes Konto voll in"} ${refill}`
    : `${left}, ${one ? "full again in" : "next account full in"} ${refill}`;
}
