/**
 * The parsers of the Konzept-Lernen team engine's item roles (docs/concepts-items.md, book §2.10,
 * §4.9): the quick author's CUE blocks (keyed FOR + FORM; KEY_ALT optional, a list for a set),
 * the closed author's ITEM blocks (keyed TARGET), the item check's RESULT blocks (keyed ITEM,
 * fields by mode). Pure: blocks through `concept-blocks.ts`, labels decorated or not, never a
 * raw-text fallback; a block without its key or its required fields is dropped with a warning, a
 * repeated key keeps its first block, and the keys the task asked (its input positions, or the
 * `:r1`'s `onlyKeys`) without a usable block are its `missingKeys`.
 *
 * Also the follow-ups of a partial or failed call (§4), which the reducers enqueue: the one
 * targeted re-ask (`reaskTask`) and the one pro re-run of a flash call (`proRerunTask`).
 */
import type { ModelTier } from "@/lib/concepts/concept-team-contract";
import type { NewTask, ParseResult, TaskRecord } from "@/lib/concepts/concept-team-types";
import { countMarkers, fieldValue, readFields, splitMarkedBlocks, unquote } from "@/lib/concepts/concept-blocks";
import { upperKey } from "@/lib/concepts/concept-knowledge";
import { narrowKey } from "@/lib/concepts/concept-team-dag";
import { cognitiveOpsFromLabel } from "@/lib/quiz/quiz-level-specs";
import { CUE_FORMS, quickKeys, type ClosedTaskInput, type CueForm, type ItemCheckTaskInput, type QuickTaskInput } from "@/lib/quiz/team-items-reads";

// SECTIONS (grep "^// §"):
//   §1 Replies · §2 Quick author · §3 Closed author · §4 Item check · §5 Re-ask and pro re-run

// §1 Replies

/** `keyAlt` (P8b): KEY_ALT — the key in the request language when the material's differs, as the
 *  author wrote it (a reverse cue: its first term; „-“ = none; absent in a reply without the field).
 *  `keyAlts` (a set cue, review CR-2): one name per MEMBERS entry in its order, null for a „-“. */
export interface QuickCue { key: string; form: CueForm; text: string; alt: string[]; keyAlt?: string | null; keyAlts?: (string | null)[] }
export interface QuickReply { cues: QuickCue[] }
export interface ClosedReplyItem {
  key: string; format: "sc" | "statement"; stem: string; answer: string;
  distractors: { candidate: string; text: string; why: string }[]; basis: string; statement: string; correction: string;
}
export interface ClosedReply { items: ClosedReplyItem[] }
export interface CheckFlag { yes: boolean; note: string }
export type OptionJudgement = "true" | "false" | "unclear";
export interface CheckResult {
  key: string; fits: string[]; why: string; answer: string; verdict: "true" | "false" | null; uses: string[]; operation: string | null;
  leak: CheckFlag | null; compound: CheckFlag | null; offContext: CheckFlag | null; ambiguous: CheckFlag | null;
  options: Record<string, { judgement: OptionJudgement; reason: string }>;
}
export interface CheckReply { results: CheckResult[] }

const truncatedOf = (raw: string, block: string) => countMarkers(raw, `${block}_START`) > splitMarkedBlocks(raw, block).length;
const ids = (value: string | null, prefix: string) => [...new Set((value ?? "").split(/[,;\s]+/).map(upperKey).filter((x) => new RegExp(`^${prefix}\\d+$`).test(x)))];
function result<P>(value: P, ok: boolean, expected: readonly string[], got: ReadonlySet<string>, truncated: boolean, warnings: string[]): ParseResult<P> {
  return { ok, value, missingKeys: expected.filter((k) => !got.has(k)), truncated, warnings };
}
const expectedKeys = (all: readonly string[], onlyKeys: unknown) => (Array.isArray(onlyKeys) && onlyKeys.length ? all.filter((k) => onlyKeys.map((x) => upperKey(String(x))).includes(k)) : [...all]);

// §2 Quick author

export function parseQuickReply(raw: string, input: QuickTaskInput): ParseResult<QuickReply> {
  const k = quickKeys(input);
  const expected = expectedKeys([...k.facts, ...k.sets, ...k.units].map(([key]) => key), (input as { onlyKeys?: unknown }).onlyKeys);
  const cues: QuickCue[] = [], warnings: string[] = [];
  for (const body of splitMarkedBlocks(raw, "CUE")) {
    const f = readFields(body, ["FOR", "FORM", "TEXT", "ALT", "KEY_ALT"]);
    const key = upperKey(fieldValue(f, "FOR")), form = (fieldValue(f, "FORM") ?? "").toLowerCase() as CueForm, text = fieldValue(f, "TEXT") ?? "";
    if (!/^[FSU]\d+$/.test(key) || !CUE_FORMS.includes(form) || !text) { warnings.push(`CUE ${key || "?"}: FOR, FORM or TEXT unusable`); continue; }
    if (cues.some((c) => c.key === key && c.form === form)) { warnings.push(`CUE ${key} ${form}: repeated, first kept`); continue; }
    const altField = (fieldValue(f, "KEY_ALT") ?? "").trim();
    const keyAlts = altField && !/^[-—]$/.test(unquote(altField)) ? altField.split(/\s*;\s*/).map(unquote).map((a) => (a && a !== "-" && a !== "—" ? a : null)) : [];
    cues.push({
      key, form, text: unquote(text), alt: (fieldValue(f, "ALT") ?? "").split(/\s*;\s*/).map(unquote).filter((a) => a && a !== "-"), keyAlt: keyAlts.find(Boolean) ?? null,
      ...(form === "set" && keyAlts.some(Boolean) ? { keyAlts } : {}),
    });
  }
  return result({ cues }, cues.length > 0, expected, new Set(cues.map((c) => c.key)), truncatedOf(raw, "CUE"), warnings);
}

// §3 Closed author

export function parseClosedReply(raw: string, input: ClosedTaskInput): ParseResult<ClosedReply> {
  const expected = expectedKeys(input.targets.map((_, i) => `C${i + 1}`), (input as { onlyKeys?: unknown }).onlyKeys);
  const n = [1, 2, 3, 4];
  const labels = ["TARGET", "FORMAT", "STEM", "KEY", "BASIS", "STATEMENT", "CORRECTION", ...n.flatMap((i) => [`DISTRACTOR_${i}`, `WHY_${i}`])];
  const items: ClosedReplyItem[] = [], warnings: string[] = [];
  for (const body of splitMarkedBlocks(raw, "ITEM")) {
    const f = readFields(body, labels);
    const key = upperKey(fieldValue(f, "TARGET")), format = (fieldValue(f, "FORMAT") ?? "").toLowerCase();
    const distractors = n.flatMap((i) => {
      const [cand, ...rest] = (fieldValue(f, `DISTRACTOR_${i}`) ?? "").split("|");
      return rest.length && rest.join("|").trim() ? [{ candidate: upperKey(cand), text: unquote(rest.join("|").trim()), why: fieldValue(f, `WHY_${i}`) ?? "" }] : [];
    });
    const item: ClosedReplyItem = {
      key, format: format === "statement" ? "statement" : "sc", stem: fieldValue(f, "STEM") ?? "", answer: unquote(fieldValue(f, "KEY")), distractors,
      basis: upperKey(fieldValue(f, "BASIS")), statement: unquote(fieldValue(f, "STATEMENT")), correction: fieldValue(f, "CORRECTION") ?? "",
    };
    const usable = /^C\d+$/.test(key) && (format === "sc" ? !!(item.stem && item.answer && distractors.length) : format === "statement" && !!(item.basis && item.statement));
    if (!usable) { warnings.push(`ITEM ${key || "?"}: incomplete`); continue; }
    if (items.some((x) => x.key === key)) { warnings.push(`ITEM ${key}: repeated, first kept`); continue; }
    items.push(item);
  }
  return result({ items }, items.length > 0, expected, new Set(items.map((x) => x.key)), truncatedOf(raw, "ITEM"), warnings);
}

// §4 Item check

const flagOf = (value: string | null): CheckFlag | null => {
  const m = /^(no|nein|yes|ja)\b\s*[—–:-]?\s*([\s\S]*)$/i.exec((value ?? "").trim());
  return m ? { yes: /^(yes|ja)$/i.test(m[1]), note: m[2].trim() } : null;
};
const JUDGEMENT_RE = /^(true|false|unclear|wahr|falsch|unklar)\b\s*[—–:-]?\s*([\s\S]*)$/i;

export function parseCheckReply(raw: string, input: ItemCheckTaskInput): ParseResult<CheckReply> {
  const expected = expectedKeys(input.itemIds.map((_, i) => `Q${i + 1}`), (input as { onlyKeys?: unknown }).onlyKeys);
  const results: CheckResult[] = [], warnings: string[] = [];
  const letters = ["A", "B", "C", "D"];
  for (const body of splitMarkedBlocks(raw, "RESULT")) {
    const f = readFields(body, ["ITEM", "FITS", "WHY", "ANSWER", "VERDICT", "USES", "OPERATION", "LEAK", "COMPOUND", "OFF_CONTEXT", "AMBIGUOUS", ...letters]);
    const key = upperKey(fieldValue(f, "ITEM"));
    const verdict = (fieldValue(f, "VERDICT") ?? "").toLowerCase();
    const options: CheckResult["options"] = {};
    for (const l of letters) {
      const m = JUDGEMENT_RE.exec(fieldValue(f, l) ?? "");
      if (m) options[l] = { judgement: ({ wahr: "true", falsch: "false", unklar: "unclear" } as Record<string, OptionJudgement>)[m[1].toLowerCase()] ?? (m[1].toLowerCase() as OptionJudgement), reason: m[2].trim() };
    }
    const r: CheckResult = {
      key, fits: ids(fieldValue(f, "FITS"), "N"), why: fieldValue(f, "WHY") ?? "", answer: fieldValue(f, "ANSWER") ?? "",
      verdict: /^(true|wahr)/.test(verdict) ? "true" : /^(false|falsch)/.test(verdict) ? "false" : null, uses: ids(fieldValue(f, "USES"), "F"),
      // An operation named by its German or English label („Abruf“, "Recall") reads as its id.
      operation: cognitiveOpsFromLabel(fieldValue(f, "OPERATION"))[0] ?? (fieldValue(f, "OPERATION") ?? "").toLowerCase().match(/[a-z]+/)?.[0] ?? null,
      leak: flagOf(fieldValue(f, "LEAK")), compound: flagOf(fieldValue(f, "COMPOUND")), offContext: flagOf(fieldValue(f, "OFF_CONTEXT")), ambiguous: flagOf(fieldValue(f, "AMBIGUOUS")), options,
    };
    const usable = /^Q\d+$/.test(key) && (input.mode === "candidates" ? f.FITS !== undefined
      : input.mode === "solve" ? !!(r.answer && r.leak && r.compound && r.offContext && r.ambiguous) : Object.keys(options).length >= 2);
    if (!usable) { warnings.push(`RESULT ${key || "?"}: incomplete for mode ${input.mode}`); continue; }
    if (results.some((x) => x.key === key)) { warnings.push(`RESULT ${key}: repeated, first kept`); continue; }
    results.push(r);
  }
  return result({ results }, results.length > 0, expected, new Set(results.map((x) => x.key)), truncatedOf(raw, "RESULT"), warnings);
}

// §5 Re-ask and pro re-run

/** The call-local keys a call SHOWED, per role, as its keyMap holds them (never the lecture's L1,
 *  a closed call's K/F, a check's N/F, its option letters `Q1:A` or `key:<owner>` lines). */
const SHOWN_KEY_RE = { author_quick: /^[FSU]\d+$/, author_closed: /^C\d+$/, item_check: /^Q\d+$/ } as const;
/** A task a follow-up copies: a stored task, or a follow-up not yet stored. */
type FollowUpOf = Pick<TaskRecord<unknown>, "key" | "role" | "priorityClass" | "input"> & { tier?: ModelTier | null; groupKey?: string | null; priority?: number };
const sameTask = (task: FollowUpOf, key: string, input: Record<string, unknown>, tier = task.tier): NewTask => ({
  key, role: task.role, ...(tier ? { tier } : {}), ...(task.groupKey ? { groupKey: task.groupKey } : {}),
  priorityClass: task.priorityClass, ...(task.priority !== undefined ? { priority: task.priority } : {}), input,
});

/**
 * The one targeted re-ask of a partial reply (book §4.5): `<key>:r1` with `onlyKeys` = the keys the
 * call showed (`keyMap` entries matching `SHOWN_KEY_RE[role]`) that `answered` lacks. The reducers
 * decide it instead of an IO `narrow`, because only the keyMap says what the prompt showed: a fact
 * gone, untaught or left without a form, a list or brief that no longer holds, a single choice left
 * with < 2 candidates is never shown, and an `:r1` asking only such keys would have nothing to
 * compose. Null when nothing is missing or the task is an `:r1` already (never `:r2`).
 */
export function reaskTask(task: FollowUpOf, keyMap: Readonly<Record<string, string>>, answered: ReadonlySet<string>): NewTask | null {
  const pattern = SHOWN_KEY_RE[task.role as keyof typeof SHOWN_KEY_RE];
  const key = narrowKey(task.key);
  const missing = pattern ? Object.keys(keyMap).filter((k) => pattern.test(k) && !answered.has(k)) : [];
  if (!key || !missing.length) return null;
  // The executor reads `onlyKeys` off an `:r1`'s input; they replace whatever the task carried.
  return sameTask(task, key, { ...((task.input ?? {}) as Record<string, unknown>), onlyKeys: missing });
}

/**
 * The one pro re-run of a flash call that finally failed (book §5.3.5, K-R8): `<key>:pro` on tier
 * pro; a failed `:r1` becomes `<base>:pro:r1`, which still ends in `:r1`, so the executor keeps its
 * `onlyKeys` (never re-asking what the first call answered) and never narrows it again. Null for a
 * task that ran on pro already.
 */
export function proRerunTask(task: FollowUpOf): NewTask | null {
  if (task.tier === "pro" || /:pro(?::r1)?$/.test(task.key)) return null;
  const key = /:r1$/.test(task.key) ? `${task.key.slice(0, -":r1".length)}:pro:r1` : `${task.key}:pro`;
  return sameTask(task, key, { ...((task.input ?? {}) as Record<string, unknown>) }, "pro");
}
