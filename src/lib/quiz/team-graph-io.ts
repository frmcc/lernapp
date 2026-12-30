/**
 * The prompt-shaped half of the Konzept-Lernen team engine's reviser (docs/concepts-team.md, book §2.10, §4.4 reviser,
 * §4.6 „merge“, §5.2.5 „Reviser“, §7.6): `reviserIO` composes ONE call per part of an accepted merge — the merge run's
 * snapshot (`ConceptRun.input`, `src/lib/concepts/concept-merge-store.ts › startMergeRun`) read back through
 * `› mergeInputs` — and parses its REFINE, CONFLICT, DISTINCT and SUMMARY blocks (`team-graph-parse.ts ›
 * parseReviserReply`); its code half is `src/lib/team/team-graph-reducers.ts › reviserReducer`, and the run's `resolve`
 * hands every part's reply to `src/lib/concepts/concept-merge-apply.ts › applyMerge`, where code decides.
 *
 * The material goes out behind its `concept_team_data` lines in the knowledge notation (book §2.10): <<<TARGET>>> — the
 * older concept's NAME, KIND and the part's TARGET facts as „E<n>: text · VL n · S. p · „anchor““ —, then <<<NEW>>> — the
 * later concept's NAME, KIND and the part's slice as „F<n>: …“ — and <<<CODE_DUPLICATES>>> („F3 = E1“ per line, or „-“),
 * code's own pairs among the facts shown. „VL n“ is the fact's own lecture (`concept-item-views.ts › lectureInfo`; left out
 * when unknown), „S. p“ its page; the keyMap holds E<n>/F<n> → fact id. Never an item, its key or an answer of his, never a
 * derived „S:“ module code. A part that no longer reads (the edge not accepted, an end gone, a snapshot that does not parse)
 * throws: the executor retries, then fails the task — the merge's `resolve` is skipped and the night's
 * `concept-merge-store.ts › retryMerges` starts the merge again or offers it anew. No `narrow`: a part is one call, and a
 * total miss gets the executor's one format reminder (a SUMMARY alone is a full answer).
 *
 * `ReviserReads` is the seam: suites pass reads of their own; `DB_REVISER_READS` is the database's (read-only, scoped to
 * the user by the store).
 */
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import { mergeInputs, type MergeFactRow, type MergeInputs } from "@/lib/concepts/concept-merge-store";
import type { ReviserReply } from "@/lib/concepts/concept-graph";
import type { ComposeContext, ComposedCall, ReviserTaskInput, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { composeTeamSystem, dataBlock, fieldLines, inputBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";
import { knowledgePlaceholders } from "@/lib/quiz/team-knowledge-io";
import { parseReviserReply } from "@/lib/quiz/team-graph-parse";

// SECTIONS (grep "^// §"):
//   §1 Reads · §2 Blocks · §3 Compose and the role IO

// §1 Reads

/** What the reviser's composer reads: one part of a merge, from the run's snapshot. */
export interface ReviserReads { mergeInputs: typeof mergeInputs }
/** The reviser's reads against the database. */
export const DB_REVISER_READS: ReviserReads = { mergeInputs };

// §2 Blocks

const oneLine = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
/** The anchor in the call language's quotation marks (the material keeps its own words). */
const quoted = (anchor: string, language: string) => {
  const a = oneLine(anchor);
  if (!a) return "-";
  return language === "english" ? `“${a}”` : `„${a}“`;
};

/** One fact line: „<key>: text · VL n · S. p · „anchor““ (no „VL“ when the fact's lecture has no number). */
export function reviserFactLine(key: string, f: Pick<MergeFactRow, "text" | "anchor" | "page" | "lectureNo">, language: string): string {
  return [`${key}: ${oneLine(f.text) || "-"}`, ...(f.lectureNo ? [`VL ${f.lectureNo}`] : []), `S. ${f.page}`, quoted(f.anchor, language)].join(" · ");
}

/**
 * The three blocks' bodies and the call's keys: TARGET facts E1 … and the slice F1 … in the order the part gives them, every
 * key written to `keyMap`; CODE_DUPLICATES as „F<n> = E<m>“ for the pairs whose two facts both stand in the call (a pair with
 * a fact outside it is code's decision either way), in the slice's order, or „-“.
 */
export function reviserBlocks(inputs: MergeInputs, keyMap: Record<string, string>, language: string): { target: string; incoming: string; duplicates: string } {
  const eKey = new Map<string, string>(), fKey = new Map<string, string>();
  const targetLines = inputs.targetFacts.map((f, i) => {
    const key = `E${i + 1}`;
    eKey.set(f.id, key);
    keyMap[key] = f.id;
    return reviserFactLine(key, f, language);
  });
  const incomingLines = inputs.incoming.map((f, i) => {
    const key = `F${i + 1}`;
    fKey.set(f.id, key);
    keyMap[key] = f.id;
    return reviserFactLine(key, f, language);
  });
  const dupOf = new Map(inputs.duplicates.map((d) => [d.newId, d.oldId]));
  const pairs = inputs.incoming.flatMap((f) => {
    const old = dupOf.get(f.id);
    const e = old ? eKey.get(old) : undefined;
    return e ? [`${fKey.get(f.id)} = ${e}`] : [];
  });
  const card = (c: MergeInputs["target"], lines: string[]) => fieldLines([["NAME", oneLine(c.name)], ["KIND", c.kind ?? "-"], ["FACTS", lines.join("\n")]]);
  return { target: card(inputs.target, targetLines), incoming: card(inputs.source, incomingLines), duplicates: pairs.join("\n") || "-" };
}

// §3 Compose and the role IO

async function composeReviser(reads: ReviserReads, ctx: ComposeContext, task: TaskRecord<ReviserTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, part = task.input.part ?? 1;
  const inputs = await reads.mergeInputs(ctx.userId, ctx.run.input, part);
  if (!inputs) throw new Error(`reviser ${task.key}: Teil ${part} der Zusammenführung ${task.input.edgeId} ist nicht mehr offen (Kante nicht angenommen, ein Ende weg oder der Lauf ohne lesbare Momentaufnahme)`);
  const keyMap: Record<string, string> = {};
  const blocks = reviserBlocks(inputs, keyMap, lang);
  const parts: TeamPart[] = [
    { text: dataBlock("candidates", inputBlock("TARGET", blocks.target), lang) },
    { text: dataBlock("concepts", `${inputBlock("NEW", blocks.incoming)}\n${inputBlock("CODE_DUPLICATES", blocks.duplicates)}`, lang) },
  ];
  return teamCall(composeTeamSystem(ROLE_STATIC.reviser.promptKeys, lang, knowledgePlaceholders(ctx.run)), withReminder(parts, ctx, "SUMMARY", lang), keyMap);
}

/** The reviser's IO over a set of reads (no `narrow`, see the header). */
export function reviserIOs(reads: ReviserReads): TeamRoleIO<ReviserTaskInput, ReviserReply> {
  return { compose: (ctx, task) => composeReviser(reads, ctx, task), parse: (raw) => parseReviserReply(raw) };
}

/** reviser (book §7.6): compose + parse; reducer `src/lib/team/team-graph-reducers.ts › reviserReducer`. */
export const reviserIO = reviserIOs(DB_REVISER_READS);
