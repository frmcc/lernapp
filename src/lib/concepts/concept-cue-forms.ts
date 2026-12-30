/**
 * The cue forms code asks of a single fact (P8b; docs/concepts-items.md), pure: a reverse card when its key has at most
 * `REVERSE_KEY_WORDS` words, a forward card when the fact says something beyond its key (`forwardOwn`), never a form
 * marked unsuitable (K-R8): `baseCueForms`. Moved out of `src/lib/quiz/team-items-reads.ts` along its size cap (P9h5,
 * R17), which keeps every rule a redo adds (`team-items-reads.ts › cueFormsFor`, `› cueFormTaken`, `› forwardMayStandIn`
 * reads `forwardOwn`), so that the settle can read the same rule: the concepts domain never value-imports quiz. [P9h5, X3
 * R-form] The settle studies no fact code asks no cue form of (`asksAnyForm`).
 */
import { keyTextOf, slotText, wordCount, type CheckFact } from "@/lib/concepts/concept-item-checks";

/** A reverse key has at most this many words (`concept-memory.ts › pickForm` asks such facts term-first). */
export const REVERSE_KEY_WORDS = 6;

/** The cue forms of a single fact (a list, a study brief and a Kern core have forms of their own). */
export type FactCueForm = "reverse" | "forward";

/** A fact as the cue-form rule reads it: its slots, which slot is its key, and the forms marked unsuitable (K-R8). */
export type CueFormFact = Pick<CheckFact, "keySlot" | "subject" | "relation" | "value"> & { unsuitable: readonly string[] };

/** Does code ask a forward card of the fact on its own: it says something beyond its key — a value
 *  key only when too long to type (a short value's forward cue would ask the same)? */
export const forwardOwn = (f: Omit<CueFormFact, "unsuitable">): boolean =>
  (f.keySlot === "subject" ? !!(slotText(f.value) || slotText(f.relation)) : wordCount(keyTextOf(f)) > REVERSE_KEY_WORDS);

/** The cue forms code asks of a fact before any redo: reverse when its key has ≤ `REVERSE_KEY_WORDS` words; forward by
 *  `forwardOwn`; forms marked unsuitable (K-R8) never. */
export function baseCueForms(f: CueFormFact): FactCueForm[] {
  const key = keyTextOf(f);
  const reverse = !!key && wordCount(key) <= REVERSE_KEY_WORDS;
  const forward = forwardOwn(f);
  return ([reverse && "reverse", forward && "forward"].filter(Boolean) as FactCueForm[]).filter((x) => !f.unsuitable.includes(x));
}

/**
 * [P9h5, X3 R-form] Does code ask a fact any cue form by its slots alone, before any form is marked unsuitable (`baseCueForms`
 * with `unsuitable` empty)? None when its key is empty or too long for a reverse card and the fact says nothing beyond it — a
 * SUBJECT key of more than `REVERSE_KEY_WORDS` words without VALUE or RELATION, an empty VALUE key. Such a fact takes no studied
 * slot (`concept-settle-passes.ts › runPasses`; run 9's SYS-12: „a T1 row with no plannable form gives up its slot“): no item
 * could ask it, and its row would stay without a live item.
 */
export const asksAnyForm = (slots: { keySlot: string; subject: string; relation: string; value: string }): boolean =>
  baseCueForms({ keySlot: slots.keySlot === "subject" ? "subject" : "value", subject: slots.subject, relation: slots.relation, value: slots.value, unsuitable: [] }).length > 0;
