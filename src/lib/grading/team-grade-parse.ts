/**
 * The reply parsers of the Konzept-Lernen team engine's graders (book §7.16–§7.18, §2.10 marker
 * registry): the micro-grader's GRADE blocks (Q1…Q8 of a coalesced call, D19), the deep grader's and
 * the audit's ASSESSMENT blocks (a chain's steps Q1…Qn), the appeal's APPEAL block. Keyed by field,
 * never by position; a decorated or repeated block keeps its first reading and warns; a parse miss
 * never falls back to raw text. [owner, 2026-10-23] Each GRADE and ASSESSMENT block's VERDICT is the
 * answer's verdict (`src/lib/concepts/concept-verdicts.ts › decideMicro`, `› decideDeep`; an unreadable one
 * is null and the marks decide); split from `./team-grade-io.ts`.
 */
import type { ParseResult } from "@/lib/concepts/concept-team-types";
import { bulletList, countMarkers, fieldValue, pipeFields, readFields, splitMarkedBlocks, unquote } from "@/lib/concepts/concept-blocks";
import type { AppealReply, PageContradiction, RawMark } from "@/lib/concepts/concept-verdicts";

export interface MicroGrade {
  q: string; transcript: string | null; marks: RawMark[]; confusion: { partner: string; quote: string | null } | null; note: string | null;
  /** VERDICT: correct | partial | wrong; null when missing or unreadable. */
  verdict: MicroVerdict | null;
}
export type MicroVerdict = "correct" | "partial" | "wrong";
/** `q`: the member's positional key, set by `splitCoalesced`; the reducer checks it against the keyMap. */
export interface MicroReply { grades: MicroGrade[]; q?: string }
export interface DeepAssessment {
  q: string; transcript: string | null; marks: RawMark[]; recall: 0 | 1 | 2 | null; op: "pass" | "fail" | null; opWhy: string | null;
  coreGap: { quote: string; note: string } | null; confusedWith: string | null; contradictions: PageContradiction[]; problem: { note: string } | null;
  points: number | null; mastery: number | null; nextFocus: string | null; retry: string | null; feedback: string;
  /** VERDICT: pass | fail; null when missing or unreadable. */
  verdict: "pass" | "fail" | null;
}
export interface DeepReply { assessments: DeepAssessment[] }

const ELEMENT_LABELS = Array.from({ length: 40 }, (_, i) => `E${i + 1}`);
const MARKS: readonly RawMark["mark"][] = ["present", "partial", "wrong", "absent"];
/** „Q3“, „**Q3**“, „Q3 (Varianz)“, a bare „3“ → „Q3“. */
export function qKey(raw: string | null | undefined): string {
  const token = /[A-Za-z]*\d+/.exec(raw ?? "")?.[0] ?? (raw ?? "").trim();
  return (/^\d+$/.test(token) ? `Q${token}` : token).toUpperCase();
}
const dash = (v: string | null) => (v === null || /^[-–—]$/.test(v.trim()) ? null : v.trim());
const truncatedOf = (raw: string, block: string) => countMarkers(raw, `${block}_START`) > splitMarkedBlocks(raw, block).length;

/** Every `E<n>: mark | "quote"` line of a block, in element order; an unknown mark is absent. */
function marksOf(f: Record<string, string>, warnings: string[], where: string): RawMark[] {
  return ELEMENT_LABELS.filter((l) => l in f).map((id) => {
    const p = pipeFields(f[id]);
    const word = (p.mark || f[id]).trim().toLowerCase().split(/[\s|]/)[0] as RawMark["mark"];
    if (!MARKS.includes(word)) warnings.push(`${where} ${id}: unknown mark „${(p.mark || f[id]).slice(0, 20)}“`);
    const mark = MARKS.includes(word) ? word : "absent";
    return { id, mark, quote: mark === "absent" ? null : p.quote };
  });
}
/** MASTERY „85“, „85 %“, „**85**“ → 85; „-“, „- (unleserlich)“ or nothing → null. */
export function parseMastery(raw: string | null | undefined): number | null {
  const bare = (raw ?? "").replace(/^[\s*_`[]+/, "");
  if (!bare || /^[-–—]/.test(bare)) return null;
  const m = /(\d{1,3}(?:[.,]\d+)?)/.exec(bare);
  return m ? Math.max(0, Math.min(100, Math.round(parseFloat(m[1].replace(",", "."))))) : null;
}
const yes = (v: string | null) => /^\s*(yes|ja)\b/i.test(v ?? "");
/** A VERDICT's first word („**correct**“, „pass (…)“) if it is one of `words`, else null with a warning — an echoed template or a
 *  choice before any comment („[correct | partial | wrong]“, „pass / fail“, „correct or partial“) is unreadable: the marks decide. */
function verdictOf<T extends string>(raw: string | null, words: readonly T[], warnings: string[], where: string): T | null {
  const head = (raw ?? "").toLowerCase().split(/[(:—–]| - /)[0];
  const said = new Set((head.match(/[a-z]+/g) ?? []).filter((w) => (words as readonly string[]).includes(w)));
  const word = /[a-z]+/.exec(head)?.[0] ?? "";
  const v = /[|/]/.test(head) || said.size > 1 ? null : words.find((w) => w === word) ?? null;
  if (!v) warnings.push(`${where} VERDICT ${raw ? `„${raw.slice(0, 20)}“ unreadable` : "missing"}`);
  return v;
}

/** The GRADE blocks of a micro reply, keyed by Q (a repeat keeps its first block). */
export function parseMicroReply(raw: string): ParseResult<MicroReply> {
  const grades: MicroGrade[] = [], warnings: string[] = [];
  for (const body of splitMarkedBlocks(raw, "GRADE")) {
    const f = readFields(body, ["Q", "TRANSCRIPT", ...ELEMENT_LABELS, "VERDICT", "CONFUSION", "NOTE"]);
    const q = qKey(fieldValue(f, "Q"));
    if (!/^Q\d+$/.test(q)) { warnings.push("GRADE without Q"); continue; }
    if (grades.some((g) => g.q === q)) { warnings.push(`GRADE ${q}: repeated, first kept`); continue; }
    const c = pipeFields(fieldValue(f, "CONFUSION"));
    const partner = dash(c.parts[0]?.quote === null ? c.parts[0]?.body ?? null : null);
    grades.push({
      q, transcript: dash(fieldValue(f, "TRANSCRIPT")), marks: marksOf(f, warnings, q), confusion: partner ? { partner, quote: c.quote } : null, note: dash(fieldValue(f, "NOTE")),
      verdict: verdictOf(fieldValue(f, "VERDICT"), ["correct", "partial", "wrong"] as const, warnings, q),
    });
  }
  return { ok: grades.length > 0, value: { grades }, missingKeys: [], truncated: truncatedOf(raw, "GRADE"), warnings };
}

/** The ASSESSMENT blocks of a deep or audit reply, keyed by Q; `expected` the task's Q keys. */
export function parseDeepReply(raw: string, expected: readonly string[]): ParseResult<DeepReply> {
  const assessments: DeepAssessment[] = [], warnings: string[] = [];
  const labels = ["Q", "TRANSCRIPT", ...ELEMENT_LABELS, "RECALL", "OP", "OP_WHY", "CORE_GAP", "CONFUSED_WITH", "CONTRADICTS_PAGE", "PROBLEM", "POINTS", "VERDICT", "MASTERY", "NEXT_FOCUS", "RETRY", "FEEDBACK"];
  for (const body of splitMarkedBlocks(raw, "ASSESSMENT")) {
    const f = readFields(body, labels);
    const q = qKey(fieldValue(f, "Q") ?? (expected.length === 1 ? expected[0] : null));
    if (!/^Q\d+$/.test(q)) { warnings.push("ASSESSMENT without Q"); continue; }
    if (assessments.some((a) => a.q === q)) { warnings.push(`ASSESSMENT ${q}: repeated, first kept`); continue; }
    const opWord = (fieldValue(f, "OP") ?? "").toLowerCase();
    const recall = /^\s*([012])\b/.exec(fieldValue(f, "RECALL") ?? "");
    const gap = pipeFields(fieldValue(f, "CORE_GAP"));
    const problem = fieldValue(f, "PROBLEM");
    const points = /-?\d+(?:[.,]\d+)?/.exec(fieldValue(f, "POINTS") ?? "");
    const contradictions = bulletList(fieldValue(f, "CONTRADICTS_PAGE")).flatMap((line): PageContradiction[] => {
      const p = pipeFields(line);
      return p.quotes.length >= 2 ? [{ answerQuote: p.quotes[0], pageQuote: p.quotes[1], page: [...p.parts].reverse().find((x) => x.page !== null)?.page ?? null }] : [];
    });
    assessments.push({
      q, transcript: dash(fieldValue(f, "TRANSCRIPT")), marks: marksOf(f, warnings, q), recall: recall ? (Number(recall[1]) as 0 | 1 | 2) : null,
      op: opWord.startsWith("pass") ? "pass" : opWord.startsWith("fail") ? "fail" : null, opWhy: dash(fieldValue(f, "OP_WHY")),
      coreGap: yes(gap.mark || fieldValue(f, "CORE_GAP")) && gap.quote ? { quote: gap.quote, note: gap.parts.slice(1).filter((x) => x.quote === null).map((x) => x.body).join(" ").trim() } : null,
      confusedWith: dash(fieldValue(f, "CONFUSED_WITH")), contradictions,
      problem: yes(problem) ? { note: (problem ?? "").replace(/^\s*(yes|ja)\s*[—–:-]?\s*/i, "").trim() } : null,
      points: points ? parseFloat(points[0].replace(",", ".")) : null, mastery: parseMastery(fieldValue(f, "MASTERY")),
      nextFocus: dash(fieldValue(f, "NEXT_FOCUS")), retry: dash(fieldValue(f, "RETRY")), feedback: (f.FEEDBACK ?? "").trim(),
      verdict: verdictOf(fieldValue(f, "VERDICT"), ["pass", "fail"] as const, warnings, q),
    });
  }
  const got = new Set(assessments.map((a) => a.q));
  return { ok: assessments.length > 0, value: { assessments }, missingKeys: expected.filter((k) => !got.has(k)), truncated: truncatedOf(raw, "ASSESSMENT"), warnings };
}

/** The APPEAL block (a singleton): VERDICT, the re-marks (call-local E…), PAGE_SUPPORT, CARD_WRONG,
 *  the raw PATCH lines (`resolve` reads them with the task's keyMap), NOTE. */
export function parseAppealReply(raw: string): ParseResult<AppealReply> {
  const warnings: string[] = [];
  const empty: AppealReply = { verdict: "keep", marks: [], pageSupport: null, cardWrong: false, patches: [], note: "" };
  const body = splitMarkedBlocks(raw, "APPEAL")[0];
  if (!body) return { ok: false, value: empty, missingKeys: [], truncated: truncatedOf(raw, "APPEAL"), warnings };
  const f = readFields(body, ["VERDICT", ...ELEMENT_LABELS, "PAGE_SUPPORT", "CARD_WRONG", "PATCH", "NOTE"]);
  const v = (fieldValue(f, "VERDICT") ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (v !== "raise" && v !== "keep" && v !== "lower") return { ok: false, value: empty, missingKeys: [], truncated: false, warnings: [`APPEAL: VERDICT „${v}“ unusable`] };
  const ps = pipeFields(fieldValue(f, "PAGE_SUPPORT"));
  const pageSupport = ps.quotes.length >= 2 ? { answerQuote: ps.quotes[0], pageQuote: ps.quotes[1], page: [...ps.parts].reverse().find((x) => x.page !== null)?.page ?? null }
    : ps.quotes.length === 1 ? { answerQuote: null, pageQuote: ps.quotes[0], page: [...ps.parts].reverse().find((x) => x.page !== null)?.page ?? null } : null;
  const patches = bulletList(fieldValue(f, "PATCH")).filter((l) => /\|\s*TEXT:/i.test(l));
  return {
    ok: true, value: { verdict: v, marks: marksOf(f, warnings, "APPEAL"), pageSupport, cardWrong: yes(fieldValue(f, "CARD_WRONG")), patches, note: unquote(fieldValue(f, "NOTE") ?? "") },
    missingKeys: [], truncated: truncatedOf(raw, "APPEAL"), warnings,
  };
}
