/**
 * „Ich meinte das“ only for a slip ([owner, 2026-11-01]: a speedrun's nonsense, tapped, counted right): whether his answer —
 * or a list line that hit nothing — is a slip of a key form, so `concept-keyed-grade.ts › overrideAllowed` may offer the
 * override on a `no_match` the AI graded „falsch“. „asdf“, „keine Ahnung“ or another word is near nothing: it keeps the AI's
 * verdict, and Einspruch has it checked. Measured on the folded spelling (`concept-normalize.ts › phoneticFold`) with a
 * leading article off; a label answer that only mistakes a glyph (`concept-match-frames.ts › labelAnswer` "lookalike": „O“
 * for „0“, [P9h4]) is a slip too. Pure; server-side only.
 */
import type { AcceptForm } from "@/lib/concepts/concept-item-types";
import { labelAnswer } from "@/lib/concepts/concept-match-frames";
import { editDistance, normalizeDe, phoneticFold, skeletonOf, stripLeading } from "@/lib/concepts/concept-normalize";
import { prepare } from "@/lib/concepts/concept-term-forms";

const foldOf = (s: string) => phoneticFold(skeletonOf(normalizeDe(s)));

/** How far a folded spelling may stray from a key form and still be his slip: a third of its letters, at least 2 („Varanz“
 *  for „Varianz“, „Typ l“ for „Typ I“); a form of 3 folded letters or fewer („SD“, „M“, „df“) only exactly. */
export function slipReach(form: string): number {
  const n = foldOf(form).length;
  return n <= 3 ? 0 : Math.max(2, Math.floor(n / 3));
}

/** Whether `text` is a slip of one of `forms`: within `slipReach` of one by the folded spelling, its leading article off
 *  („die Fariantz“), or a lookalike label — never an answer near nothing. */
export function withinSlip(text: string, forms: readonly string[]): boolean {
  const t = foldOf(stripLeading(normalizeDe(text)));
  if (t.length > 0 && forms.some((f) => { const r = slipReach(f); return editDistance(t, foldOf(f), r) <= r; })) return true;
  return labelAnswer([prepare(text)], forms.map(prepare)) === "lookalike";
}

/** A key's or a list member's forms: its label, ACCEPT forms, short names and KEY_ALT. */
export const formsOf = (k: { label: string; accept: readonly AcceptForm[]; keyAlt?: string }, short: readonly string[] = []): string[] =>
  [k.label, ...k.accept.map((a) => a.form), ...short, ...(k.keyAlt ? [k.keyAlt] : [])];

/** A list line as the override reads it (`concept-keyed-grade.ts › SetLine`): its text, the member code hit, its refusal. */
export interface SlipLine { text: string; member: number | null; match: { refusal: string | null } }

/**
 * A list's override: each line that hit nothing (`open`, refusal `no_match`) is a slip of a member he missed, and with the
 * open lines the list could reach `needed` hits. `hits` may be the AI's (`src/lib/team/team-grade-reducers.ts`' micro grader)
 * while the lines stay code's: a member only the AI credited takes the first open line that is its slip, so that line
 * neither counts twice nor has to fit a missed member.
 */
export function listSlips(hits: readonly boolean[], lines: readonly SlipLine[], open: readonly SlipLine[], members: readonly (readonly string[])[], needed: number): boolean {
  const aiOnly = members.filter((_, j) => hits[j] && !lines.some((l) => l.member === j));
  let lost = open.filter((l) => l.match.refusal === "no_match");
  for (const forms of aiOnly) {
    const i = lost.findIndex((l) => withinSlip(l.text, forms));
    if (i >= 0) lost = lost.filter((_, k) => k !== i);
  }
  const missed = members.filter((_, j) => !hits[j]);
  const pool = missed.length ? missed : members;
  return lost.every((l) => pool.some((forms) => withinSlip(l.text, forms)))
    && hits.filter(Boolean).length + Math.max(0, open.length - aiOnly.length) >= needed;
}
