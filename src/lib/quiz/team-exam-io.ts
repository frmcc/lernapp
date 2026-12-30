/**
 * The prompt-shaped half of the Konzept-Lernen team engine's holdout author (docs/concepts-items.md,
 * book §4.4 author_holdout, §5.4.8, §7.12, K-E2): `holdoutIO` composes ONE call for a mock's fresh
 * slots (≤ 8 a call, `concept-item-dag.ts › planHoldoutTasks`) and parses its reply
 * (`team-exam-parse.ts`); its code half is `src/lib/team/team-exam-reducers.ts › holdoutReducer`.
 *
 * Code picks what each slot asks — its family, its fact, list or concept, the candidates of a
 * closed slot, a deep slot's depth and forms (`team-exam-reads.ts › holdoutScope`) — and the model
 * only words it, in the exam's register. Everything goes out behind ONE `concept_team_data` line:
 * the MOCK block (MODULE, REGISTER „Sie“ / formal, COUNTS per family of the slots shown), a LECTURE
 * block per lecture, a SLOT block per slot with its family's fields and PREFERRED_FACTS last, and
 * the BANK of the slots' lectures (their practice stems, to stay away from). Never a key, an ACCEPT
 * form, an element or a WHY; no REJECTED (a holdout slot is never re-authored), no SYSTEM, VARIANT
 * or PREVIOUS (the depth block's PREVIOUS reads as BANK).
 *
 * ONE key space for the call (SK12-13), pinned over the WHOLE task input so a targeted `:r1`
 * (`ctx.onlyKeys`) shows every slot it asks under the same keys: the quick facts F1…Fn and the lists
 * S# as `quickKeys` numbers them, the closed targets C# with their candidates K#, the deep slots D#,
 * then every other fact F#, partner P# and lecture L# by first use, each row once. The keyMap holds
 * the slots shown (H# → slot id) and every key the request names; the reducer re-asks a slot the
 * reply left out once from it (`reaskHoldout`), never a rejected one.
 */
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, NewTask, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { moduleLabel } from "@/lib/concepts/concept-labels";
import { memberNamesOf } from "@/lib/concepts/concept-item-terms";
import { setRecall } from "@/lib/concepts/concept-set-recall";
import { upperKey } from "@/lib/concepts/concept-knowledge";
import { narrowKey } from "@/lib/concepts/concept-team-dag";
import { composeTeamSystem, dataBlock, fieldLines, itemBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";
import { askableMembers, pageWord, quickKeys, quoted, type ItemFact } from "@/lib/quiz/team-items-reads";
import type { ScopeConcept } from "@/lib/quiz/team-depth-reads";
import { cardOf, examFormatLine, partnerLines, withStudentContext } from "@/lib/quiz/team-depth-io";
import { parseHoldoutReply, type HoldoutFamily, type HoldoutReply } from "@/lib/quiz/team-exam-parse";
import { DB_HOLDOUT_READS, holdoutScope, type BankStem, type HoldoutReads, type HoldoutScope, type HoldoutSlot, type HoldoutTaskInput } from "@/lib/quiz/team-exam-reads";

// SECTIONS (grep "^// §"):
//   §1 Keys · §2 Blocks · §3 Compose, re-ask and the role IO

// §1 Keys

/** COUNTS' order (the PROMPT CONTRACT's example: „sc 2, statement 1, reverse 1, forward 1, set 1, deep 2“). */
const COUNT_ORDER: readonly HoldoutFamily[] = ["sc", "statement", "reverse", "forward", "set", "deep"];
type Key = (prefix: string, id: string) => string;

/**
 * The call's key allocator over `scope` (SK12-13): the quick facts and lists keep their `quickKeys` numbers, every other row
 * gets the next number of its prefix at first use, each (prefix, row) once; a key written to `keyMap` when the request first
 * names it. `pin` writes a key whose number the scope fixed (H#, C#, K#, D#).
 */
export function holdoutKeys(scope: Pick<HoldoutScope, "quick">, keyMap: Record<string, string>): { key: Key; pin: (k: string, id: string) => string } {
  const seen = new Map<string, string>(), count = new Map<string, number>();
  const k = quickKeys(scope.quick);
  for (const [key, id] of k.facts) seen.set(`F|${id}`, key);
  for (const [key, id] of k.sets) seen.set(`S|${id}`, key);
  count.set("F", k.facts.length);
  count.set("S", k.sets.length);
  const pin = (key: string, id: string) => { keyMap[key] = id; return key; };
  return {
    pin,
    key: (prefix, id) => {
      const at = `${prefix}|${id}`;
      let key = seen.get(at);
      if (!key) { const n = (count.get(prefix) ?? 0) + 1; count.set(prefix, n); key = `${prefix}${n}`; seen.set(at, key); }
      return pin(key, id);
    },
  };
}

// §2 Blocks

const oneLine = (t: string) => t.replace(/\s*\n\s*/g, " ").trim();
/** POINTS as the call's language writes a decimal (12,5 / 12.5). */
const pointsText = (points: number, language: string) => (language === "english" ? String(points) : String(points).replace(".", ","));
const anchorOf = (text: string, page: number | null, language: string) => `${quoted(text)}${page ? ` (${pageWord(language)} ${page})` : ""}`;
/** PARTNERS of a quick or closed slot: the concept's confusion partners by name with their feature. */
const partnerNames = (scope: HoldoutScope, conceptId: string) => scope.concepts.get(conceptId)?.partners.map((p) => `- ${p.name} — ${p.feature || "-"}`).join("\n") || "-";
/** PREFERRED_FACTS of a deep slot: the concept's teachable T1/T2 facts no practice item of its lecture cites (book §7.12). */
export function preferredFacts(concept: Pick<ScopeConcept, "facts">, bank: readonly BankStem[]): ItemFact[] {
  const cited = new Set(bank.flatMap((b) => b.factIds));
  return concept.facts.filter((f) => f.tier !== "T3" && !cited.has(f.id));
}

/** A slot's family fields (the PROMPT CONTRACT), its keys allocated as the request names them. */
function familyFields(s: HoldoutSlot, scope: HoldoutScope, keys: ReturnType<typeof holdoutKeys>, lang: string): [string, string | number | null | undefined][] {
  const { key, pin } = keys;
  if (s.family === "set") {
    const set = scope.sets.get(s.unitId);
    if (!set) return [];
    const members = askableMembers(set.members), recall = setRecall(set, members), names = memberNamesOf(members);
    return [["SET", key("S", set.id)], ["TITLE", set.name], ["ORDERED", set.ordered ? "yes" : "no"], ["COUNT", recall.complete ? recall.members.length : "-"],
      ["MEMBERS", recall.members.map((r) => names[r.at].label).join(" ; ")], ["ANCHOR", anchorOf(set.anchor, set.page, lang)]];
  }
  if (s.family === "reverse" || s.family === "forward") {
    const f = scope.facts.get(s.unitId);
    if (!f) return [];
    return [["FACT", key("F", f.id)], ["CONCEPT", scope.concepts.get(f.conceptId)?.name], ["TYPE", f.type], ["SUBJECT", f.subject], ["RELATION", f.relation], ["VALUE", f.value],
      ["QUALIFIER", f.qualifier], ["KEY_SLOT", f.keySlot], ["ANCHOR", anchorOf(f.anchor, f.page, lang)], ["PARTNERS", partnerNames(scope, f.conceptId)]];
  }
  if (s.family === "deep") {
    const d = scope.depthScope.slots.find((x) => x.key === s.ref);
    if (!d) return [];
    pin(d.key, d.concept.row.id);
    return [["CONCEPT", d.concept.row.name], ["KIND", d.concept.kind], ["DEPTH", d.slot.depth], ["FORMS", d.slot.forms.join(", ")], ["CARD", cardOf(d.concept, "writer", lang, key, false)],
      ["FACTS", d.concept.facts.map((f) => `${key("F", f.id)}: ${f.text} (${pageWord(lang)} ${f.page})`).join("\n")], ["PARTNERS", partnerLines(d.partners, key, lang, false)],
      ["EXAM_FORMAT", examFormatLine(s.slot.format, lang)]];
  }
  const t = scope.closedTargets.find((x) => x.key === s.ref);
  if (!t) return [];
  const f = t.fact, kKeys = scope.candidateKeys.get(t.key) ?? [];
  pin(t.key, f.id);
  const own = key("F", f.id);
  const candidates = t.candidates.map((x, i) => {
    const src = x.factIds.filter((id) => id !== f.id);
    return `- ${pin(kKeys[i], x.id)} ${x.kind}: ${x.value} [${(src.length ? src : [f.id]).map((id) => key("F", id)).join(", ")}] — ${x.why}`;
  });
  const allowed = t.input.basisAllowed;
  const basis = s.family === "statement" ? [...(allowed?.true !== false ? ["true"] : []), ...t.candidates.flatMap((x, i) => (allowed?.candidateIds.includes(x.id) ? [kKeys[i]] : []))] : [];
  return [["FACT", own], ["TYPE", f.type], ["SUBJECT", f.subject], ["RELATION", f.relation], ["VALUE", f.value], ["QUALIFIER", f.qualifier], ["KEY_SLOT", f.keySlot], ["TEXT", f.text],
    ["ANCHOR", anchorOf(f.anchor, f.page, lang)], ["CANDIDATES", candidates.join("\n")], ["BASIS_ALLOWED", basis.join(", ")], ["PARTNERS", partnerNames(scope, f.conceptId)]];
}

/** One SLOT block: SLOT, FAMILY, FORMAT, POINTS, LECTURE, the family's fields, PREFERRED_FACTS last. */
function slotBlock(s: HoldoutSlot, scope: HoldoutScope, keys: ReturnType<typeof holdoutKeys>, lang: string): string {
  keys.pin(s.key, s.slotId);
  const head: [string, string | number | null | undefined][] = [["SLOT", s.key], ["FAMILY", s.family], ["FORMAT", s.slot.format], ["POINTS", pointsText(s.slot.points, lang)],
    ["LECTURE", keys.key("L", s.lectureId)]];
  const fields = familyFields(s, scope, keys, lang);
  const deep = s.family === "deep" ? scope.depthScope.slots.find((x) => x.key === s.ref) : undefined;
  const preferred = deep ? preferredFacts(deep.concept, scope.bank.get(s.lectureId) ?? []).map((f) => keys.key("F", f.id)).join(", ") : "";
  return itemBlock("SLOT", fieldLines([...head, ...fields, ["PREFERRED_FACTS", preferred]]));
}

// §3 Compose, re-ask and the role IO

async function composeHoldout(reads: HoldoutReads, ctx: ComposeContext, task: TaskRecord<HoldoutTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, only = ctx.onlyKeys?.length ? new Set(ctx.onlyKeys.map(upperKey)) : null;
  const scope = await holdoutScope(reads, ctx.userId, task.input);
  const shown = scope.slots.filter((s) => !only || only.has(s.key));
  if (!scope.mock || !shown.length) throw new Error(`author_holdout ${task.key}: kein Platz mehr zu schreiben (${scope.warnings.join("; ") || "keiner verlangt"})`);
  const keyMap: Record<string, string> = {};
  const keys = holdoutKeys(scope, keyMap);
  const lectureIds = [...new Set(shown.map((s) => s.lectureId))];
  const titles = new Map(scope.lectures.map((l) => [l.id, l.title]));
  const counts = COUNT_ORDER.flatMap((f) => { const n = shown.filter((s) => s.family === f).length; return n ? [`${f} ${n}`] : []; });
  const mock = itemBlock("MOCK", fieldLines([
    ["MODULE", moduleLabel(scope.mock.moduleCode || moduleCodeOf(scope.mock.subjectMain), scope.mock.subjectMain)], ["REGISTER", lang === "english" ? "formal" : "Sie"], ["COUNTS", counts.join(", ")],
  ]));
  const lectures = lectureIds.map((id) => itemBlock("LECTURE", fieldLines([["LECTURE", keys.key("L", id)], ["TITLE", titles.get(id)]])));
  const slots = shown.map((s) => slotBlock(s, scope, keys, lang));
  const bank = [...new Set(lectureIds.flatMap((id) => scope.bank.get(id) ?? []).map((b) => `- ${oneLine(b.text)}`))];
  const parts: TeamPart[] = [{ text: dataBlock("concepts", [mock, ...lectures, ...slots, itemBlock("BANK", bank.join("\n") || "-")].join("\n"), lang) }];
  return teamCall(composeTeamSystem(withStudentContext(ROLE_STATIC.author_holdout.promptKeys, lang), lang), withReminder(parts, ctx, "ITEM", lang), keyMap);
}

/**
 * The one targeted re-ask of a partial holdout reply (book §4.5): `<key>:r1` (`narrowKey`) with `onlyKeys` = the slots the call
 * SHOWED (its keyMap's H keys) that `answered` lacks. Null when none is missing or the task is an `:r1` already (never `:r2`).
 * A slot whose draft code rejected was answered: a holdout slot is never re-authored (K-E2).
 */
export function reaskHoldout(task: Pick<TaskRecord<unknown>, "key" | "tier" | "groupKey" | "priorityClass" | "priority" | "input">, keyMap: Readonly<Record<string, string>>,
  answered: ReadonlySet<string>): NewTask | null {
  const key = narrowKey(task.key), missing = Object.keys(keyMap).filter((k) => /^H\d+$/.test(k) && !answered.has(k));
  if (!key || !missing.length) return null;
  return {
    key, role: "author_holdout", ...(task.tier ? { tier: task.tier } : {}), ...(task.groupKey ? { groupKey: task.groupKey } : {}), priorityClass: task.priorityClass,
    priority: task.priority, input: { ...((task.input ?? {}) as Record<string, unknown>), onlyKeys: missing },
  };
}

/** The holdout IO over a set of reads (no `narrow`: the reducer re-asks, see the header). */
export function holdoutIOs(reads: HoldoutReads): TeamRoleIO<HoldoutTaskInput, HoldoutReply> {
  return { compose: (ctx, task) => composeHoldout(reads, ctx, task), parse: (raw, task) => parseHoldoutReply(raw, task.input) };
}

/** author_holdout (book §7.12): compose + parse; reducer `team-exam-reducers.ts › holdoutReducer`. */
export const holdoutIO = holdoutIOs(DB_HOLDOUT_READS);
