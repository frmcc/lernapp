/**
 * The prompt-shaped half of the tutors (docs/concepts-tutors.md): `tutorIO` (role `tutor`) lets ONE module's tutor read his
 * answers there and say how he thinks; `followIO` (role `author_follow`) writes the questions the head tutor (role `lead`,
 * `team-lead-io.ts`) comes back with, one call for the picks of a night.
 *
 * Call-local keys: A per answer (in the order he gave them) and C per concept for the tutor, Q per pick and F per fact for the
 * follow-up author — saved as the task's keyMap, which the reducers read. An answer goes out behind the
 * `concept_team_data` line: his words are material, whatever stands in them. A tutor's earlier picture is never part of its
 * call (`concept-tutor.ts`, NO LOOP). What code keeps of a reply is the reducer twin's (`src/lib/team/team-tutor-reducers.ts`).
 *
 * The system instruction comes only from the pair files. Blocks are read by their fields, never by position; no raw-text
 * fallback; no `:r1` (one call each: a miss is a retry of the whole call).
 */
// SECTIONS (grep "^// §"):
//   §1 The tutor's call · §2 The follow-up author's call · §3 Parsers · §4 The role IO
import { dayOfIso, isIsoDay } from "@/lib/concepts/concept-calendar";
import { countMarkers, fieldValue, idList, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import { NothingToWriteError, type ComposeContext, type ComposedCall, type ParseResult, type TaskRecord, type TeamPart, type TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { inOrder, isRight, rankAnswers, type FollowReply, type FollowTaskInput, type RawEvidence, type TutorAnswer, type TutorReply, type TutorTaskInput } from "@/lib/concepts/concept-tutor";
import { followSources, moduleAnswers } from "@/lib/concepts/concept-tutor-store";
import { targetsOf } from "@/lib/concepts/concept-memory-events";
import { DB_ITEM_READS, pageWord, type ItemFact } from "@/lib/quiz/team-items-reads";
import { argvBudget, composeTeamSystem, dataBlock, fieldLines, itemBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

// §1 The tutor's call

/** A grade in the words of the call: how the answer came out, how sure he was, what he took it for. */
export function resultLine(a: Pick<TutorAnswer, "verdict" | "gaveUp" | "confidence" | "confusedWith">): string {
  const how = a.gaveUp ? "he said „Weiß ich nicht“" : isRight(a.verdict) ? "right" : a.verdict === "partial" ? "partly right" : "wrong";
  return [how, ...(a.confidence ? [`his own rating: ${a.confidence}`] : []), ...(a.confusedWith ? [`confused with ${a.confusedWith}`] : [])].join(" · ");
}

function answerBlock(key: string, a: TutorAnswer, concept: string | null): string {
  return itemBlock("ANSWER", fieldLines([
    ["ANSWER", key], ["NEW", a.fresh ? "yes" : "no"], ["DAY", a.day], ["CONCEPT", concept ? `${concept} ${a.concept}` : null], ...(a.followUp ? [["FOLLOW_UP", "yes"] as const] : []),
    ["ASKED", a.asked], ["EXPECTED", a.expected.map((e) => `- ${e}`).join("\n")], ["HE_WROTE", cut(a.wrote, CONCEPT_POLICY.tutor.answerChars)], ["RESULT", resultLine(a)],
    ["MISSED", a.missed.map((m) => `- ${m}`).join("\n")], ["WRONG", a.wrong.map((w) => `- ${w}`).join("\n")],
  ]));
}

/** The tutor's call: the module, then the answers most worth reading (`rankAnswers`) that fit one command line, in his order. */
async function composeTutor(ctx: ComposeContext, task: TaskRecord<TutorTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, { studyDay, semester, subjectMain } = task.input, p = CONCEPT_POLICY.tutor;
  if (!isIsoDay(studyDay)) throw new Error(`tutor ${task.key}: study day „${String(studyDay)}“ is no ISO date`);
  const ranked = rankAnswers(await moduleAnswers(ctx.userId, { semester, subjectMain }, dayOfIso(studyDay)));
  if (!ranked.some((a) => a.fresh)) throw new NothingToWriteError(`tutor ${task.key}: no new answer to read`);
  const system = composeTeamSystem(ROLE_STATIC.tutor.promptKeys, lang, { MAX_FOLLOW: p.followCandidates, MAX_PATTERNS: p.patternsMax });
  const head = itemBlock("MODULE", fieldLines([["MODULE", subjectMain], ["SEMESTER", semester], ["TODAY", studyDay]]));
  const budget = argvBudget(system, withReminder([{ text: dataBlock("answers", head, lang) }], ctx, "READ", lang));
  const shown = inOrder(ranked.filter((a) => budget.fits(answerBlock("A99", a, a.conceptId ? "C99" : null))));
  const keyMap: Record<string, string> = {}, conceptKeys = new Map<string, string>();
  const blocks = shown.map((a, i) => {
    keyMap[`A${i + 1}`] = a.id;
    if (a.conceptId && !conceptKeys.has(a.conceptId)) { conceptKeys.set(a.conceptId, `C${conceptKeys.size + 1}`); keyMap[`C${conceptKeys.size}`] = a.conceptId; }
    return answerBlock(`A${i + 1}`, a, conceptKeys.get(a.conceptId ?? "") ?? null);
  });
  const parts: TeamPart[] = [{ text: dataBlock("answers", [head, ...blocks].join("\n"), lang) }];
  return teamCall(system, withReminder(parts, ctx, "READ", lang), keyMap);
}

// §2 The follow-up author's call

/** The facts an answer to the follow-up may need: those the question was about first, then the concept's T1, then the rest. */
function factsFor(facts: readonly ItemFact[], conceptId: string, asked: ReadonlySet<string>): ItemFact[] {
  const rank = (f: ItemFact) => (asked.has(f.id) ? 0 : f.tier === "T1" ? 1 : 2);
  return facts.filter((f) => f.conceptId === conceptId && f.teachable).map((f, i) => ({ f, i })).sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i).map((x) => x.f).slice(0, CONCEPT_POLICY.tutor.followFactsMax);
}

/** The follow-up author's call: per pick his whole answer, the place it is about and the facts of its concept. */
async function composeFollow(ctx: ComposeContext, task: TaskRecord<FollowTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, picks = task.input?.picks ?? [];
  const sources = await followSources(ctx.userId, picks.map((x) => x.attemptId), dayOfIso(task.input.studyDay), task.id);
  const facts = await DB_ITEM_READS.conceptFacts(ctx.userId, sources.map((s) => s.item.conceptId as string));
  const keyMap: Record<string, string> = {};
  let q = 0, f = 0;
  const blocks = sources.flatMap((s) => {
    const pick = picks.find((x) => x.attemptId === s.attemptId), mine = factsFor(facts, s.item.conceptId as string, new Set(targetsOf(s.item.targets).facts));
    if (!pick || !mine.length) return [];
    keyMap[`Q${++q}`] = s.attemptId;
    const lines = mine.map((x) => { keyMap[`F${++f}`] = x.id; return `F${f}: ${x.text} (${pageWord(lang)} ${x.page})`; });
    return [itemBlock("PICK", fieldLines([
      ["PICK", `Q${q}`], ["CONCEPT", s.answer.concept], ["ASKED", s.answer.asked], ["HE_WROTE", s.answer.wrote], ["RESULT", resultLine(s.answer)],
      ["QUOTE", `„${pick.quote}“`], ["OPEN", pick.why], ["AIM", pick.aim], ["FACTS", lines.join("\n")],
    ]))];
  });
  if (!blocks.length) throw new NothingToWriteError(`author_follow ${task.key}: no answer left to ask back about`);
  const parts: TeamPart[] = [{ text: dataBlock("answers", blocks.join("\n"), lang) }];
  return teamCall(composeTeamSystem(ROLE_STATIC.author_follow.promptKeys, lang), withReminder(parts, ctx, "QUESTION", lang), keyMap);
}

// §3 Parsers

const line = (f: Record<string, string>, label: string) => (fieldValue(f, label) ?? "").replace(/\s+/g, " ").trim();
/** EVIDENCE: one line per proof, „A3: „…““ (a bullet, bold or brackets around the key do no harm; „-“ = no quote). */
function evidenceOf(value: string | undefined): RawEvidence[] {
  return (value ?? "").split("\n").flatMap((raw) => {
    const m = /^\s*(?:[-*•]\s*)?[*_[(]*(A\d+)[*_\])]*\s*[:|–—-]?\s*(.*)$/i.exec(raw);
    return m ? [{ key: m[1].toUpperCase(), quote: m[2].trim() }] : [];
  });
}
const BLOCKS = ["READ", "VOICE", "PATTERN", "GROWN", "FOLLOW"] as const;

/** A tutor's reply: usable with one READ block that has a SUMMARY; every other block is optional, one without its main line is
 *  dropped with a warning. Nothing is checked here — his words are searched by the reducer (`concept-tutor.ts › pictureOfReply`). */
export function parseTutorReply(raw: string): ParseResult<TutorReply> {
  const warnings: string[] = [];
  const blocks = (name: (typeof BLOCKS)[number], labels: string[], main: string) => splitMarkedBlocks(raw, name).map((b) => readFields(b, labels)).filter((f) => {
    if (line(f, main)) return true;
    warnings.push(`${name} dropped: no ${main}`);
    return false;
  });
  const read = blocks("READ", ["SUMMARY"], "SUMMARY"), voice = blocks("VOICE", ["TEXT", "EVIDENCE"], "TEXT")[0];
  const value: TutorReply = {
    summary: read.length ? line(read[0], "SUMMARY") : "",
    voice: voice ? { text: line(voice, "TEXT"), evidence: evidenceOf(voice.EVIDENCE) } : null,
    patterns: blocks("PATTERN", ["WHAT", "ASK", "CONCEPTS", "EVIDENCE"], "WHAT").map((f) => ({ what: line(f, "WHAT"), ask: line(f, "ASK"), concepts: idList(fieldValue(f, "CONCEPTS")).filter((k) => k.startsWith("C")), evidence: evidenceOf(f.EVIDENCE) })),
    grown: blocks("GROWN", ["WHAT", "EVIDENCE"], "WHAT").map((f) => ({ what: line(f, "WHAT"), evidence: evidenceOf(f.EVIDENCE) })),
    follows: blocks("FOLLOW", ["ANSWER", "QUOTE", "WHY", "AIM"], "ANSWER").map((f) => ({ key: /\bA\d+\b/i.exec(f.ANSWER)?.[0].toUpperCase() ?? "", quote: line(f, "QUOTE"), why: line(f, "WHY"), aim: line(f, "AIM") })),
  };
  const truncated = BLOCKS.some((b) => countMarkers(raw, `${b}_START`, true) > countMarkers(raw, `${b}_END`, true));
  if (truncated) warnings.push("unclosed block");
  return { ok: read.length > 0, value, missingKeys: [], truncated, warnings };
}

/** A pair of quotes around a whole TEXT the model put there — never the marks of his quote inside it. */
const bareText = (s: string) => (/^["“][^"“”]*[„‚‘»][\s\S]*["”]$/.test(s) ? s.slice(1, -1).trim() : s);

/** The follow-up author's reply: QUESTION blocks keyed by PICK (the first of a key counts), a TEXT with NEEDS or a SKIP. */
export function parseFollowReply(raw: string): ParseResult<FollowReply> {
  const warnings: string[] = [], value: FollowReply = { questions: [], skipped: [] }, seen = new Set<string>();
  for (const f of splitMarkedBlocks(raw, "QUESTION").map((b) => readFields(b, ["PICK", "NEEDS", "SKIP", "TEXT"]))) {
    const key = /\bQ\d+\b/i.exec(f.PICK ?? "")?.[0].toUpperCase(), text = bareText(line(f, "TEXT")), skip = line(f, "SKIP");
    if (!key || seen.has(key)) { warnings.push(key ? `QUESTION ${key}: repeated, first kept` : "QUESTION dropped: no usable PICK"); continue; }
    seen.add(key);
    const needs = [...new Set([...(f.NEEDS ?? "").matchAll(/\bF\d+\b/gi)].map((m) => m[0].toUpperCase()))];
    if (text && needs.length) value.questions.push({ key, needs, text });
    else value.skipped.push({ key, reason: skip || (text ? "no fact named" : "no text") });
  }
  const truncated = countMarkers(raw, "QUESTION_START", true) > countMarkers(raw, "QUESTION_END", true);
  return { ok: seen.size > 0, value, missingKeys: [], truncated, warnings: truncated ? [...warnings, "unclosed QUESTION block"] : warnings };
}

// §4 The role IO

/** The module tutor: compose + parse; reducer `src/lib/team/team-tutor-reducers.ts › tutorReducer`. */
export const tutorIO: TeamRoleIO<TutorTaskInput, TutorReply> = { compose: (ctx, task) => composeTutor(ctx, task), parse: (raw) => parseTutorReply(raw) };
/** The follow-up author: compose + parse; reducer `› followReducer`. */
export const followIO: TeamRoleIO<FollowTaskInput, FollowReply> = { compose: (ctx, task) => composeFollow(ctx, task), parse: (raw) => parseFollowReply(raw) };
