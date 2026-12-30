/**
 * The parser of the Konzept-Lernen team engine's holdout author (docs/concepts-items.md, book §2.10,
 * §7.12, K-E2): one ITEM block per fresh mock slot, keyed SLOT H# — the slot's position in the task's
 * `slotIds` —, its FAMILY as written and the fields of the PROMPT CONTRACT's family union: a quick
 * cue's TEXT, ALT and KEY_ALT (reverse, forward, set), a single choice's STEM, KEY and DISTRACTOR_n /
 * WHY_n pairs, a statement's BASIS, STATEMENT and CORRECTION, a deep item's FORM, OPERATION, ANGLE,
 * RULE_OUT, ELEMENTS and TEXT (book §7.8, §7.10, §7.9).
 *
 * Pure: blocks through `concept-blocks.ts`, labels decorated or not, never a raw-text fallback. A
 * block that names no slot of the task, no known FAMILY or lacks its family's fields is dropped with
 * a warning; a repeated SLOT keeps its first usable block; the slots the call showed (every position,
 * or an `:r1`'s `onlyKeys`) without one are its `missingKeys`. FAMILY is carried as written: code's
 * family for the slot wins in the reducer (`src/lib/team/team-exam-reducers.ts › holdoutReducer`).
 */
import type { ParseResult } from "@/lib/concepts/concept-team-types";
import type { HoldoutAuthorInput } from "@/lib/concepts/concept-item-dag";
import { countMarkers, elementLines, fieldValue, readFields, splitMarkedBlocks, unquote, type ElementLine } from "@/lib/concepts/concept-blocks";
import { upperKey } from "@/lib/concepts/concept-knowledge";
import { cognitiveOpsFromLabel } from "@/lib/quiz/quiz-level-specs";
import { refOf } from "@/lib/quiz/team-knowledge-parse";

/** The families a holdout slot is asked in (the PROMPT CONTRACT's FAMILY values). */
export type HoldoutFamily = "reverse" | "forward" | "set" | "sc" | "statement" | "deep";
export const HOLDOUT_FAMILIES: readonly HoldoutFamily[] = ["reverse", "forward", "set", "sc", "statement", "deep"];
/** The quick families: one cue each, the same three fields (TEXT, ALT, KEY_ALT). */
export const QUICK_FAMILIES: ReadonlySet<HoldoutFamily> = new Set<HoldoutFamily>(["reverse", "forward", "set"]);

/**
 * One usable ITEM block. Every family's fields are read (empty where the block has none), so the
 * reducer can carry a quick cue across a FAMILY the author changed. `alt`, `keyAlt`, `keyAlts`: ALT
 * and KEY_ALT as the quick author's parser reads them (`team-items-parse.ts › parseQuickReply`: a „-“
 * is none, a set's KEY_ALT one name per member); `basis`: BASIS's key („K3“) or TRUE; `form`,
 * `operation`, `ruleOut`: as the depth author's parser reads them (`team-depth-io.ts ›
 * parseDepthReply`).
 */
export interface HoldoutReplyItem {
  key: string; family: HoldoutFamily;
  text: string; alt: string[]; keyAlt: string | null; keyAlts?: (string | null)[];
  stem: string; answer: string; distractors: { candidate: string; text: string; why: string }[];
  basis: string; statement: string; correction: string;
  form: string; operation: string | null; angle: string; ruleOut: string | null; elements: ElementLine[];
}
export interface HoldoutReply { items: HoldoutReplyItem[] }

const PAIRS = [1, 2, 3, 4];
const LABELS = [
  "SLOT", "FAMILY", "TEXT", "ALT", "KEY_ALT", "STEM", "KEY", ...PAIRS.flatMap((i) => [`DISTRACTOR_${i}`, `WHY_${i}`]),
  "BASIS", "STATEMENT", "CORRECTION", "FORM", "OPERATION", "ANGLE", "RULE_OUT", "ELEMENTS",
];

/** A key field's leading key („[H1]“, „**H2**“, „P1 (Varianz)“ → H1, H2, P1), anything else upper-cased as written (BASIS
 *  „true“ → TRUE); „-“ → "" — the depth parser's reading. */
const keyField = (v: string | null) => upperKey(refOf(v ?? undefined));
/** A FAMILY as written („Statement“, „**sc**“, „deep (case)“) as one of the six, else null. */
function familyOf(v: string | null): HoldoutFamily | null {
  const word = (v ?? "").toLowerCase().replace(/[^a-z_\s]/g, " ").trim().split(/\s+/)[0] ?? "";
  return (HOLDOUT_FAMILIES as readonly string[]).includes(word) ? (word as HoldoutFamily) : null;
}
/** A FORM as written („Vignette“, „design-logic“) as its id. */
const formId = (v: string | null) => (v ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z_]/g, "");
/** An OPERATION named by its id or its German or English label („Abgrenzung“) as its id. */
const operationId = (v: string | null) => cognitiveOpsFromLabel(v)[0] ?? (v ?? "").toLowerCase().match(/[a-z]+/)?.[0] ?? null;
const truncatedOf = (raw: string) => countMarkers(raw, "ITEM_START") > splitMarkedBlocks(raw, "ITEM").length;

/** KEY_ALT: one entry per „ ; “-separated name, null for a „-“; empty when the field says none. */
function keyAltsOf(field: string | null): (string | null)[] {
  const v = (field ?? "").trim();
  if (!v || /^[-—]$/.test(unquote(v))) return [];
  return v.split(/\s*;\s*/).map(unquote).map((a) => (a && a !== "-" && a !== "—" ? a : null));
}

/** Does the block carry the fields its family needs (the family authors' parsers' rules)? */
function usable(item: HoldoutReplyItem): boolean {
  if (QUICK_FAMILIES.has(item.family)) return !!item.text;
  if (item.family === "sc") return !!(item.stem && item.answer && item.distractors.length);
  if (item.family === "statement") return !!(item.basis && item.statement);
  return !!(item.form && item.text && item.elements.length);
}

/** The keys a call asked: every slot position (H1 … Hn), or an `:r1`'s `onlyKeys` among them. */
export function holdoutExpectedKeys(input: Pick<HoldoutAuthorInput, "slotIds">): string[] {
  const all = input.slotIds.map((_, i) => `H${i + 1}`);
  const only = (input as { onlyKeys?: unknown }).onlyKeys;
  return Array.isArray(only) && only.length ? all.filter((k) => only.map((x) => upperKey(String(x))).includes(k)) : all;
}

/**
 * ITEM blocks keyed SLOT H# (book §7.12): a block for a slot the task has (H1 … H<slotIds.length>)
 * with a known FAMILY and its family's fields — a quick cue its TEXT, a single choice its STEM, KEY
 * and ≥ 1 DISTRACTOR, a statement its BASIS and STATEMENT, a deep item its FORM, TEXT and ≥ 1 element
 * line. A repeated SLOT keeps its first usable block; `ok` with at least one usable block.
 */
export function parseHoldoutReply(raw: string, input: HoldoutAuthorInput): ParseResult<HoldoutReply> {
  const items: HoldoutReplyItem[] = [], warnings: string[] = [];
  const slots = input.slotIds.length;
  for (const body of splitMarkedBlocks(raw, "ITEM")) {
    const f = readFields(body, LABELS);
    const key = keyField(fieldValue(f, "SLOT")), at = /^H(\d+)$/.exec(key);
    if (!at || Number(at[1]) < 1 || Number(at[1]) > slots) { warnings.push(`ITEM ${key || "?"}: no slot of this call`); continue; }
    const family = familyOf(fieldValue(f, "FAMILY"));
    if (!family) { warnings.push(`ITEM ${key}: FAMILY ${fieldValue(f, "FAMILY") ?? "-"} unknown`); continue; }
    const keyAlts = keyAltsOf(fieldValue(f, "KEY_ALT"));
    const item: HoldoutReplyItem = {
      key, family, text: unquote(fieldValue(f, "TEXT")), alt: (fieldValue(f, "ALT") ?? "").split(/\s*;\s*/).map(unquote).filter((a) => a && a !== "-"),
      keyAlt: keyAlts.find((a): a is string => !!a) ?? null, ...(keyAlts.some(Boolean) ? { keyAlts } : {}),
      stem: fieldValue(f, "STEM") ?? "", answer: unquote(fieldValue(f, "KEY")),
      distractors: PAIRS.flatMap((i) => {
        const [cand, ...rest] = (fieldValue(f, `DISTRACTOR_${i}`) ?? "").split("|");
        return rest.length && rest.join("|").trim() ? [{ candidate: keyField(cand), text: unquote(rest.join("|").trim()), why: fieldValue(f, `WHY_${i}`) ?? "" }] : [];
      }),
      basis: keyField(fieldValue(f, "BASIS")), statement: unquote(fieldValue(f, "STATEMENT")), correction: fieldValue(f, "CORRECTION") ?? "",
      form: formId(fieldValue(f, "FORM")), operation: operationId(fieldValue(f, "OPERATION")), angle: fieldValue(f, "ANGLE") ?? "",
      ruleOut: keyField(fieldValue(f, "RULE_OUT")) || null, elements: elementLines(f.ELEMENTS),
    };
    if (!usable(item)) { warnings.push(`ITEM ${key} ${family}: incomplete`); continue; }
    if (items.some((x) => x.key === key)) { warnings.push(`ITEM ${key}: repeated, first kept`); continue; }
    items.push(item);
  }
  const got = new Set(items.map((x) => x.key));
  return { ok: items.length > 0, value: { items }, missingKeys: holdoutExpectedKeys(input).filter((k) => !got.has(k)), truncated: truncatedOf(raw), warnings };
}
