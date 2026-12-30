/**
 * The tutors' picture of him (owner, 2026-12-30: „a Mastermind Tutor … He knows me so Well and what i wrote and how i
 * write“; docs/concepts-tutors.md): the pure half. A module's tutor (role `tutor`, a model) reads his real answers and
 * says how he thinks; this file decides what of it counts. Three rules, all code's:
 *
 *   PROOF       a statement about him stands only on his own words: every quote is searched in the answer it names
 *               (`concept-quote.ts › verifyQuote`), one that is not there is dropped, and what has no proof left goes with
 *               it. A pattern is `firm` from two different questions on — one answer is a hint for the head tutor, never
 *               a direction for an author.
 *   NO LOOP     a picture is read from his answers alone, every time from the start. No tutor ever sees an earlier
 *               picture, so a wrong reading cannot feed itself; answers older than `tutor.windowDays` no longer count.
 *   NO VERDICT  the picture reaches the head tutor and the authors of his next questions, never a grader, the planner or a
 *               date: what he knows is still measured by his answers alone.
 *
 * Pure: no Date.now, no I/O, no prompt text. The database side: `concept-tutor-store.ts`; the calls:
 * `src/lib/quiz/team-tutor-io.ts`; the reducers: `src/lib/team/team-tutor-reducers.ts`. Suite: teamtutor.
 */
// SECTIONS (grep "^// §"):
//   §1 An answer as a tutor reads it · §2 The picture and its proof · §3 What the others see of it · §4 The follow-up question
import { dayOfIso } from "@/lib/concepts/concept-calendar";
import type { ElementMark, ItemElement, ItemSecret } from "@/lib/concepts/concept-item-types";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { quoteForm, verifyQuote } from "@/lib/concepts/concept-quote";
import { givesAway } from "@/lib/concepts/concept-verdicts";

// §1 An answer as a tutor reads it

/** One graded answer of his with the question it belongs to. `rootItemId`: the question itself, or the one a follow-up
 *  came back on (so an answer and its follow-up are never two proofs). `fresh`: graded since the module's last reading. */
export interface TutorAnswer {
  id: string; itemId: string; rootItemId: string; conceptId: string | null; concept: string;
  family: string; depth: number | null; followUp: boolean;
  day: string; gradedAt: string; asked: string; expected: string[]; wrote: string; gaveUp: boolean; confidence: string | null;
  verdict: string; missed: string[]; wrong: string[]; confusedWith: string | null; seen: boolean; fresh: boolean;
}

/** A grade that counts as knowing it (quick: correct, deep: pass). */
export const isRight = (verdict: string | null | undefined): boolean => verdict === "correct" || verdict === "pass";

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const EXPECTED_MAX = 6;

/** What an item's answer needs, by the ids its marks carry (`team-grade-micro.ts › microElements`: a key is E1, a list's
 *  member M<index>). A chain: the elements of the step he answered. */
export function elementTexts(secret: ItemSecret | null, stepId: string | null = null): Map<string, string> {
  const of = (els: readonly ItemElement[]) => new Map(els.map((e) => [e.id, oneLine(e.text)] as const));
  switch (secret?.family) {
    case "reverse_cue": return new Map([["E1", secret.key.label]]);
    case "set_recall": return new Map(secret.members.map((m, i) => [`M${i}`, m.label] as const));
    case "chain": return of(secret.steps.find((s) => s.id === stepId)?.elements ?? []);
    case "forward_cue": case "retry": case "why_wrong": case "deep": case "integration": case "statement": return of(secret.elements);
    default: return new Map();
  }
}

/** The answer a question asks for, in a few lines — what the tutor reads his words against. */
export function expectedLines(secret: ItemSecret | null, stepId: string | null = null): string[] {
  const lines = (() => {
    switch (secret?.family) {
      case "statement": return [`${secret.verdict}: ${secret.correction.text}`];
      case "single_choice": case "case_choice": return secret.options.filter((o) => o.correct).map((o) => o.text);
      case "procedure": return secret.final.map((k) => `${k.label} = ${k.value}${k.unit ? ` ${k.unit}` : ""}`);
      default: return [...elementTexts(secret, stepId).values()];
    }
  })();
  return lines.slice(0, EXPECTED_MAX).map((l) => cut(oneLine(l), 180));
}

/** What a grade's marks say, in the elements' words: what he left out or only touched, and what he said that is wrong. */
export function marksSaid(marks: readonly ElementMark[], texts: ReadonlyMap<string, string>): { missed: string[]; wrong: string[] } {
  const missed: string[] = [], wrong: string[] = [];
  for (const m of marks) {
    const text = texts.get(m.id);
    if (!text) continue;
    if (m.mark === "wrong") wrong.push(m.verified && m.quote ? `${cut(text, 140)} — he wrote „${cut(oneLine(m.quote), 140)}“` : cut(text, 140));
    else if (m.mark === "absent" || m.mark === "partial") missed.push(`${cut(text, 140)}${m.mark === "partial" ? " (partly there)" : ""}`);
  }
  return { missed, wrong };
}

/** In the order he gave them, so a development reads as one. */
export const inOrder = (rows: readonly TutorAnswer[]): TutorAnswer[] => [...rows].sort((a, b) => a.gradedAt.localeCompare(b.gradedAt) || a.id.localeCompare(b.id));
/**
 * The answers one call reads (≤ `max`), the most worth reading first: every new one (the newest, when there are more), then
 * the older ones that were not right, then the older right ones, each newest first. The call shows them `inOrder`.
 */
export function rankAnswers(rows: readonly TutorAnswer[], max: number = CONCEPT_POLICY.tutor.answersMax): TutorAnswer[] {
  const rank = (a: TutorAnswer) => (a.fresh ? 0 : isRight(a.verdict) ? 2 : 1);
  return inOrder(rows).reverse().sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(0, max));
}

// §2 The picture and its proof

/** A quote as a reply cites it: the call's answer key (A3) and his words. */
export interface RawEvidence { key: string; quote: string }
/** A tutor's reply as parsed (`team-tutor-io.ts › parseTutorReply`): nothing of it is checked yet. */
export interface TutorReply {
  summary: string;
  voice: { text: string; evidence: RawEvidence[] } | null;
  patterns: { what: string; ask: string; concepts: string[]; evidence: RawEvidence[] }[];
  grown: { what: string; evidence: RawEvidence[] }[];
  follows: { key: string; quote: string; why: string; aim: string }[];
}

/** A checked proof: his words as he wrote them („“ for a „Weiß ich nicht“), in which answer, on which day. */
export interface PictureQuote { attemptId: string; rootItemId: string; day: string; quote: string }
/** `firm`: from at least two different questions — only then does it reach an author. `conceptIds` empty: it holds for the
 *  whole module, not for certain concepts. `ask`: what a question must demand so that it shows. */
export interface PicturePattern { what: string; ask: string; conceptIds: string[]; evidence: PictureQuote[]; firm: boolean }
export interface PictureGrown { what: string; evidence: PictureQuote[] }
/** An answer a tutor would ask back about. */
export interface PictureFollow { attemptId: string; day: string; quote: string; why: string; aim: string }
export interface ModulePicture {
  v: 1; semester: number; subjectMain: string;
  /** The study day of the reading (ISO), the grade it read up to (an instant), the answers it read and how many were new. */
  day: string; readThrough: string; answers: number; fresh: number;
  summary: string; voice: { text: string; evidence: PictureQuote[] } | null;
  patterns: PicturePattern[]; grown: PictureGrown[]; follows: PictureFollow[];
}

const TEXT_MAX = 260, SUMMARY_MAX = 420, EVIDENCE_MAX = 4, QUOTE_MAX = 220;
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/** Quotation marks a model wraps around a quote. */
const bare = (s: string) => squash(s).replace(/^[„“”"‚‘’'»«]+|[„“”"‚‘’'»«]+$/g, "").trim();

/** His own spelling of a quote: the span of the answer that reads the same but for case and spacing, else null. */
export function verbatimSpan(answer: string, quote: string): string | null {
  const hay = squash(answer), q = bare(quote);
  if (!q) return null;
  const lower = hay.toLowerCase();
  const at = lower.length === hay.length ? lower.indexOf(q.toLowerCase()) : hay.indexOf(q);
  return at < 0 ? null : hay.slice(at, at + q.length);
}

/** One proof checked: the words must stand in the answer they name (a typo's tolerance, `verifyQuote`); an answer without
 *  words („Weiß ich nicht“) may be named without a quote. */
function proofOf(e: RawEvidence, answers: ReadonlyMap<string, TutorAnswer>): PictureQuote | null {
  const a = answers.get(e.key.trim().toUpperCase());
  if (!a) return null;
  const at = { attemptId: a.id, rootItemId: a.rootItemId, day: a.day }, quote = bare(e.quote);
  if (!quote || /^[-—–]+$/.test(quote)) return a.gaveUp && !a.wrote.trim() ? { ...at, quote: "" } : null;
  if (!verifyQuote(a.wrote, quote).ok) return null;
  return { ...at, quote: cut(verbatimSpan(a.wrote, quote) ?? quote, QUOTE_MAX) };
}
/** The checked proofs of a statement, one per answer, the newest kept when there are more than `EVIDENCE_MAX`. */
function proofs(raw: readonly RawEvidence[], answers: ReadonlyMap<string, TutorAnswer>): { ok: PictureQuote[]; lost: number } {
  const all = raw.map((e) => proofOf(e, answers)), ok = new Map<string, PictureQuote>();
  for (const p of all) if (p && !ok.has(p.attemptId)) ok.set(p.attemptId, p);
  return { ok: [...ok.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, EVIDENCE_MAX), lost: all.filter((p) => !p).length };
}

/**
 * A reply made into the stored picture (pure): every proof checked, what has none left dropped with a warning. A pattern is
 * `firm` from `tutor.firmQuestions` different questions on. GROWN needs what it says: an answer that was not right and a
 * later one that was. A FOLLOW needs his exact words (they stand in the question he will read) in an answer whose result he
 * has seen, within `tutor.followDays`. `answers` by call key; `concepts` by call key (C1 …).
 */
export function pictureOfReply(reply: TutorReply, answers: ReadonlyMap<string, TutorAnswer>, concepts: ReadonlyMap<string, string>,
  at: { semester: number; subjectMain: string; day: string }): { picture: ModulePicture; warnings: string[] } {
  const p = CONCEPT_POLICY.tutor, warnings: string[] = [], rows = [...answers.values()], byId = new Map(rows.map((a) => [a.id, a]));
  const lose = (what: string, n: number) => { if (n) warnings.push(`${n} quote(s) of ${what} not found in his answer — dropped`); };
  const patterns: PicturePattern[] = [];
  for (const x of reply.patterns) {
    const name = `the pattern „${cut(x.what, 60)}“`, { ok, lost } = proofs(x.evidence, answers);
    lose(name, lost);
    if (!ok.length) { warnings.push(`${name} has no proof in his words — dropped`); continue; }
    if (patterns.length >= p.patternsMax) { warnings.push(`${name} is over the picture's ${p.patternsMax} — dropped`); continue; }
    patterns.push({ what: cut(oneLine(x.what), TEXT_MAX), ask: cut(oneLine(x.ask), TEXT_MAX), evidence: ok, firm: new Set(ok.map((e) => e.rootItemId)).size >= p.firmQuestions,
      conceptIds: [...new Set(x.concepts.flatMap((k) => concepts.get(k.trim().toUpperCase()) ?? []))] });
  }
  const grown: PictureGrown[] = [];
  for (const x of reply.grown.slice(0, p.grownMax)) {
    const { ok, lost } = proofs(x.evidence, answers), mine = ok.map((e) => byId.get(e.attemptId) as TutorAnswer);
    lose(`„${cut(x.what, 60)}“`, lost);
    if (mine.some((a) => !isRight(a.verdict) && mine.some((b) => isRight(b.verdict) && b.gradedAt > a.gradedAt))) grown.push({ what: cut(oneLine(x.what), TEXT_MAX), evidence: ok });
    else warnings.push(`GROWN „${cut(x.what, 60)}“ shows no wrong answer with a right one after it — dropped`);
  }
  const follows: PictureFollow[] = [], since = dayOfIso(at.day) - p.followDays;
  for (const x of reply.follows) {
    const a = answers.get(x.key.trim().toUpperCase()), quote = a ? verbatimSpan(a.wrote, x.quote) : null;
    const why = !a ? "no such answer" : !quote || quoteForm(quote).split(" ").length < 2 ? "his words are not in it" : !a.seen ? "he has not seen its result"
      : a.followUp ? "it answers a follow-up already" : dayOfIso(a.day) < since ? "it is too old" : follows.some((f) => f.attemptId === a.id) ? "named twice" : null;
    if (why || !a || !quote) { warnings.push(`FOLLOW ${x.key || "?"} dropped: ${why}`); continue; }
    if (follows.length < p.followCandidates) follows.push({ attemptId: a.id, day: a.day, quote: cut(quote, QUOTE_MAX), why: cut(oneLine(x.why), TEXT_MAX), aim: cut(oneLine(x.aim), TEXT_MAX) });
  }
  let voice: ModulePicture["voice"] = null;
  if (reply.voice) {
    const { ok, lost } = proofs(reply.voice.evidence, answers);
    lose("how he writes", lost);
    if (new Set(ok.map((e) => e.rootItemId)).size >= p.firmQuestions) voice = { text: cut(oneLine(reply.voice.text), TEXT_MAX), evidence: ok };
    else warnings.push("how he writes: too few of his answers behind it — dropped");
  }
  return {
    warnings,
    picture: {
      v: 1, semester: at.semester, subjectMain: at.subjectMain, day: at.day, readThrough: rows.reduce((m, a) => (a.gradedAt > m ? a.gradedAt : m), ""),
      answers: rows.length, fresh: rows.filter((a) => a.fresh).length, summary: cut(oneLine(reply.summary), SUMMARY_MAX), voice, patterns, grown, follows,
    },
  };
}

/** A stored picture back, or null when it is none of this version (an older row never breaks a call). */
export function parsePicture(json: string | null | undefined): ModulePicture | null {
  try {
    const v = JSON.parse(json || "null") as Partial<ModulePicture> | null;
    return v && v.v === 1 && typeof v.subjectMain === "string" && typeof v.semester === "number" && typeof v.day === "string" && typeof v.readThrough === "string"
      && Array.isArray(v.patterns) && Array.isArray(v.grown) && Array.isArray(v.follows) ? (v as ModulePicture) : null;
  } catch {
    return null;
  }
}

// §3 What the others see of it

/** Does a proof still count on `day`: its answer lies within the reading window. */
const holds = (evidence: readonly PictureQuote[], day: number) => evidence.some((e) => day - dayOfIso(e.day) <= CONCEPT_POLICY.tutor.windowDays);
const saidLine = (e: PictureQuote) => (e.quote ? `„${e.quote}“ (${e.day})` : `„Weiß ich nicht“ (${e.day})`);

/**
 * What an author of his next questions reads of the picture (null: nothing to say, and the call goes out as if there were no
 * tutors): how he writes and the FIRM patterns that hold for the whole module or touch one of the concepts asked — at most
 * `tutor.authorPatterns`, those on the concepts first. Never a hint from a single answer, never a grade.
 */
export function learnerLines(p: ModulePicture | null, conceptIds: ReadonlySet<string>, day: number): string | null {
  if (!p) return null;
  const mine = p.patterns.filter((x) => x.firm && holds(x.evidence, day) && (!x.conceptIds.length || x.conceptIds.some((id) => conceptIds.has(id))));
  const shown = [...mine.filter((x) => x.conceptIds.length), ...mine.filter((x) => !x.conceptIds.length)].slice(0, CONCEPT_POLICY.tutor.authorPatterns);
  const voice = p.voice && holds(p.voice.evidence, day) ? p.voice.text : null;
  if (!shown.length && !voice) return null;
  return [
    ...(voice ? [`HOW_HE_WRITES: ${voice}`] : []),
    ...shown.map((x, i) => `PATTERN_${i + 1}: ${x.what}\nHE_WROTE: ${x.evidence.map(saidLine).join(" · ")}\nASK_SO_THAT: ${x.ask || "-"}`),
  ].join("\n");
}

/** The pictures as the head tutor reads them: per module what its tutor saw, with his words, and the answers worth asking
 *  back about under keys F1, F2 … (`keys`: which answer each is). `taken`: answers that already had their follow-up. */
export function renderPictures(pictures: readonly ModulePicture[], day: number, taken: ReadonlySet<string>): { text: string; keys: Record<string, string> } {
  const keys: Record<string, string> = {}, since = day - CONCEPT_POLICY.tutor.followDays;
  let n = 0;
  const blocks = pictures.map((p) => {
    const patterns = p.patterns.filter((x) => holds(x.evidence, day));
    const follows = p.follows.filter((f) => !taken.has(f.attemptId) && dayOfIso(f.day) >= since);
    return [
      `MODULE: ${p.subjectMain} (semester ${p.semester}) — read ${p.day}, ${p.answers} answers, ${p.fresh} of them new that night`,
      `TUTOR_SAYS: ${p.summary || "-"}`,
      ...(p.voice ? [`HOW_HE_WRITES: ${p.voice.text}`] : []),
      ...patterns.map((x) => `PATTERN (${x.firm ? `${new Set(x.evidence.map((e) => e.rootItemId)).size} questions` : "one question so far, a hint"}): ${x.what} — ${x.evidence.map(saidLine).join(" · ")}`),
      ...p.grown.map((g) => `GROWN: ${g.what} — ${g.evidence.map(saidLine).join(" · ")}`),
      ...follows.map((f) => { keys[`F${++n}`] = f.attemptId; return `F${n} (${f.day}): he wrote „${f.quote}“ — open: ${f.why || "-"} — would find out: ${f.aim || "-"}`; }),
    ].join("\n");
  });
  return { text: blocks.join("\n\n"), keys };
}

/** Everything of his the head tutor may quote to him: the checked words in the pictures. */
export const pictureWords = (pictures: readonly ModulePicture[]): string[] => pictures.flatMap((p) => [
  ...(p.voice?.evidence ?? []), ...p.patterns.flatMap((x) => x.evidence), ...p.grown.flatMap((g) => g.evidence), ...p.follows,
].map((e) => e.quote)).filter(Boolean);

/** Quoted spans of a text („…“, "…", «…», ‚…‘). */
export const quotedSpans = (text: string): string[] => [...text.matchAll(/„([^“”"]+)[“”"]|“([^”]+)”|"([^"]+)"|»([^«]+)«|‚([^‘’]+)[‘’]/g)].map((m) => (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? "").trim()).filter(Boolean);
/** A quoted span of this many words reads as his sentence, not as a term or a button's name. */
const SENTENCE_WORDS = 4;
/** The first sentence a note puts in his mouth that he never wrote (null: every one stands in `said`). */
export function inventedQuote(text: string, said: readonly string[]): string | null {
  return quotedSpans(text).filter((q) => quoteForm(q).split(" ").length >= SENTENCE_WORDS).find((q) => !said.some((s) => verifyQuote(s, q).ok)) ?? null;
}

// §4 The follow-up question

/** A `tutor` task: one module, read for one study day. */
export interface TutorTaskInput { studyDay: string; semester: number; subjectMain: string }
/** One answer the head tutor comes back to, with what the question is to find out. */
export interface FollowPick { attemptId: string; quote: string; why: string; aim: string }
/** An `author_follow` task: the picks of one night, for one study day. */
export interface FollowTaskInput { studyDay: string; picks: FollowPick[] }
export interface FollowReply { questions: { key: string; needs: string[]; text: string }[]; skipped: { key: string; reason: string }[] }

export const FOLLOW_TEXT_MIN = 20;
export const FOLLOW_TEXT_MAX = 420;

/** The follow-up's dedupe key: one per answer of his, ever. */
export const FOLLOW_PREFIX = "follow:";
export const followKey = (attemptId: string) => `${FOLLOW_PREFIX}${attemptId}`;

/**
 * Why a written follow-up may not reach him (null: it may go to the blind check). Every quoted sentence must be his, word for
 * word, and one of them must stand there — the question comes back to HIS answer or it is none. `elements`: what the answer
 * must say; `asked`: the question he had then (what it told him is no secret any more).
 */
export function followProblem(text: string, wrote: string, elements: readonly ItemElement[], asked: string): string | null {
  const t = text.trim();
  if (t.length < FOLLOW_TEXT_MIN) return "too short";
  if (t.length > FOLLOW_TEXT_MAX) return "too long";
  const spans = quotedSpans(t), his = spans.filter((s) => verbatimSpan(wrote, s) !== null);
  if (!his.length) return "it does not quote his answer";
  const invented = spans.find((s) => verbatimSpan(wrote, s) === null && quoteForm(s).split(" ").length >= SENTENCE_WORDS);
  if (invented) return `it quotes words he did not write: „${cut(invented, 60)}“`;
  return givesAway(t, elements, `${asked}\n${wrote}`) ? "it gives its answer away" : null;
}
