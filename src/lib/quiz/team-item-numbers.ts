// A number key as the item roles read and grade it (split from `team-items-reads.ts` along the size cap, P9e):
// the key's printed number with its decimals and unit, and whether a blind solver's answer gives it.
// The quick reducer sets a number key (`team-item-keys.ts › reverseKey`), the solve acceptance reads
// it (`team-item-acceptance.ts › judgeSolve`). Pure; suite: teamitemsio.
import type { NumberKey, TermKey } from "@/lib/concepts/concept-item-types";
import { keyTextOf } from "@/lib/concepts/concept-item-checks";
import { carriesValue } from "@/lib/concepts/concept-mutations";
import { prepare } from "@/lib/concepts/concept-term-forms";
import type { ItemFact } from "@/lib/quiz/team-items-reads";

/** A number key as printed („.91“, „30 %“): its value, decimals and unit; null when the key holds
 *  no single number. `language` = the material's: a German deck's „10.000“ is ten thousand (its
 *  comma the decimal point), an English deck's „1,000“ one thousand (its dot the decimal point, so
 *  „1.960“ is 1.96); a group after a leading 0 („0.500“, „0,001“) is decimals in both (P8 review C01). */
export function numberKeyOf(f: Pick<ItemFact, "id" | "keySlot" | "subject" | "value" | "anchor" | "page">, language = "german"): NumberKey | null {
  const key = keyTextOf(f);
  const nums = key.match(/[-−]?(?:\d+(?:[.,]\d+)?|[.,]\d+)/g) ?? [];
  if (nums.length !== 1) return null;
  const printed = nums[0];
  const group = language === "english" ? "," : ".";
  const thousands = new RegExp(`^[-−]?[1-9]\\d{0,2}\\${group}\\d{3}$`).test(printed);
  const decimals = thousands ? 0 : /[.,](\d+)$/.exec(printed)?.[1].length ?? 0;
  const unit = key.slice(key.indexOf(printed) + printed.length).trim().slice(0, 12) || null;
  const value = Number(printed.replace("−", "-").replace(thousands ? group : /[.,]/, thousands ? "" : "."));
  return Number.isFinite(value) ? { id: f.id, label: key, value, decimals, unit, tolerance: "exact", anchor: f.anchor, page: f.page } : null;
}
/** Page citations a blind answer may carry („[S. 14]“, „(p. 3)“, „Seite 14–15“): never a number of its own. */
const PAGE_CITES = /[[(]?\b(?:S\.|pp?\.|Seite|page|Folie|slide)\s*\d+(?:\s*[-–,]\s*\d+)*\s*[\])]?/gi;
/** Does a blind solver's answer give a number key (P8 review C02, SPEC-05)? He may answer in a
 *  sentence, cite a page, name n beside it („r = .91 bei n = 120“): right when the key's value is
 *  among the answer's numbers with the key's comparison signs („p > .05“ is not „p < .05“); a
 *  number slot without a NumberKey (a range) when the answer carries the key (`carriesValue`). */
export function solvesNumberKey(answer: string, key: Pick<TermKey, "label" | "number">): boolean {
  const said = answer.replace(PAGE_CITES, " ");
  if (!key.number) return carriesValue(said, key.label);
  const a = prepare(said), signs = prepare(key.label).signs;
  return a.numbers.some((n) => Number(n) === key.number!.value) && signs.every((x) => a.signs.includes(x));
}
