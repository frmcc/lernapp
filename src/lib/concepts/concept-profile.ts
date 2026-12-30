/**
 * The exam profile of a module (docs/concepts-team.md): one ModuleProfile per module ×
 * Teil, linked to its Exam row, with the format mix that decides how he practises before the
 * Klausur. Validation for the profile form and the route, the default mixes of an
 * unconfirmed profile, and the format shares the planner, the item selector and the mock
 * blueprint read.
 *
 * Pure: no I/O. A profile counts only once confirmed; until then quick items use the labelled
 * single-choice default (`CONCEPT_POLICY.format.defaultClosedShare`) and mock blueprints the
 * default mixes below. A confirmed one sets how much of the practice is ticked, the more the
 * nearer its exam (`practiceShares`), and how many depth-4 slots an upload keeps.
 */
import { MODULE_CODE_MAX, moduleCodeOf } from "@/lib/concepts/concept-facts";
import type { ConceptPolicy } from "@/lib/concepts/concept-policy";

export const EXAM_FORMATS = ["sc", "mc", "kprim", "statement", "open_short", "case", "open_long", "calc", "output"] as const;
export type ExamFormat = (typeof EXAM_FORMATS)[number];

/** One entry per module × Teil: teil 0 = whole module, 1 = Teilklausur I, 2 = Teilklausur II;
 *  examId links the Exam row the form's select offers. */
export interface ModuleProfile {
  id: string | null; semester: number; subjectMain: string; moduleCode: string; teil: 0 | 1 | 2; examId: string | null;
  /** Share of points per format, integers in steps of 5; {} = unknown → labelled default. */
  formatMix: Partial<Record<ExamFormat, number>>;
  durationMin: number | null; aids: string[]; literature: { slides: boolean; chapters: string[] };
  teilScope: "own" | "cumulative"; software: "spss" | "r" | "none" | null; successorCode: string | null;
  hasAltklausur: boolean; source: "trainex" | "lecturer" | "altklausur" | "estimate" | null;
  /** „Hinweis für die Vorlesungen“ → the Reader's STUDENT_NOTE („Klausur fragt vor allem Studien“). */
  note: string;
  /** Set by „Profil bestätigen“; only a confirmed profile's mix counts. */
  confirmedAt: string | null;
}

/** The mock blueprint's mix while a content module's profile is unconfirmed. */
export const DEFAULT_CONTENT_MIX: Partial<Record<ExamFormat, number>> = { sc: 20, open_short: 40, case: 40 };
/** The same for a statistics module (software set, or flagged statistical by the form). */
export const DEFAULT_STATS_MIX: Partial<Record<ExamFormat, number>> = { calc: 35, output: 15, open_short: 30, sc: 20 };

/** Form bounds (the profile form shows the same limits). */
export const PROFILE_LIMITS = {
  semesterMax: 30, subjectMax: 200, durationMin: 10, durationMax: 240, aidsMax: 10, aidMax: 60,
  chaptersMax: 20, chapterMax: 120, noteMax: 300, idMax: 64,
} as const;
const MIX_STEP = 5;

const TEIL_VALUES = [0, 1, 2] as const;
const SOFTWARE_VALUES = ["spss", "r", "none"] as const;
const SOURCE_VALUES = ["trainex", "lecturer", "altklausur", "estimate"] as const;

/** The sum of a mix's shares (0 for an empty mix). */
export function formatMixSum(mix: Partial<Record<ExamFormat, number>>): number {
  let sum = 0;
  for (const f of EXAM_FORMATS) {
    const v = mix[f];
    if (typeof v === "number" && Number.isFinite(v)) sum += v;
  }
  return sum;
}

/** True for an unknown format (every share empty or 0) or a mix of known formats whose shares
 *  are integers in steps of 5, each 0–100, summing to exactly 100. */
export function formatMixValid(mix: Partial<Record<ExamFormat, number>>): boolean {
  const known = new Set<string>(EXAM_FORMATS);
  for (const [k, v] of Object.entries(mix)) {
    if (v === undefined) continue;
    if (!known.has(k)) return false;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 100 || v % MIX_STEP !== 0) return false;
  }
  const sum = formatMixSum(mix);
  return sum === 0 || sum === 100;
}

/** The mix with its zero and empty entries dropped ({} = unknown format). */
function compactMix(mix: Partial<Record<ExamFormat, number>>): Partial<Record<ExamFormat, number>> {
  const out: Partial<Record<ExamFormat, number>> = {};
  for (const f of EXAM_FORMATS) {
    const v = mix[f];
    if (typeof v === "number" && v > 0) out[f] = v;
  }
  return out;
}

const share = (mix: Partial<Record<ExamFormat, number>>, formats: readonly ExamFormat[]): number =>
  formats.reduce((s, f) => s + (mix[f] ?? 0), 0) / 100;

/** (sc+mc+kprim+statement)/100 — the mock's and the format lane's closed share. */
export function closedShare(mix: Partial<Record<ExamFormat, number>>): number {
  return share(mix, ["sc", "mc", "kprim", "statement"]);
}
/** (open_short+case+open_long)/100. */
export function openShare(mix: Partial<Record<ExamFormat, number>>): number {
  return share(mix, ["open_short", "case", "open_long"]);
}
/** (calc+output)/100. */
export function calcShare(mix: Partial<Record<ExamFormat, number>>): number {
  return share(mix, ["calc", "output"]);
}

/** A confirmed profile with a known format: the only kind whose own mix counts. */
function confirmedMix(p: Pick<ModuleProfile, "formatMix" | "confirmedAt"> | null): Partial<Record<ExamFormat, number>> | null {
  if (!p || !p.confirmedAt) return null;
  const mix = compactMix(p.formatMix);
  return formatMixSum(mix) === 100 ? mix : null;
}

/**
 * The mix mock blueprints plan with: a confirmed profile's own mix; else the statistics
 * default when the module is statistical (software SPSS or R on the profile, or the form's
 * flag), else the content default.
 */
export function effectiveMix(p: ModuleProfile | null, statistical = false): Partial<Record<ExamFormat, number>> {
  const own = confirmedMix(p);
  if (own) return own;
  const stats = statistical || p?.software === "spss" || p?.software === "r";
  return { ...(stats ? DEFAULT_STATS_MIX : DEFAULT_CONTENT_MIX) };
}

/**
 * The practice share of quick items served as single choice: a confirmed profile →
 * (sc+mc+kprim)/100 (0 allowed; statements never count here, they are always available
 * outside it); unconfirmed or format unknown → `policy.defaultClosedShare` (20 %), labelled
 * „Standard, bis du das Klausurformat eingetragen hast“. Phase caps are the planner's.
 */
export function practiceClosedShare(p: Pick<ModuleProfile, "formatMix" | "confirmedAt"> | null, policy: ConceptPolicy["format"]): { share: number; labelledDefault: boolean } {
  const own = confirmedMix(p);
  if (!own) return { share: policy.defaultClosedShare, labelledDefault: true };
  return { share: share(own, ["sc", "mc", "kprim"]), labelledDefault: false };
}

/** The share a confirmed profile's exam asks statement by statement — (statement+kprim+mc)/100:
 *  a Kprim is four judgements, a multiple choice one per option; 0 while unconfirmed. */
export function practiceJudgeShare(p: Pick<ModuleProfile, "formatMix" | "confirmedAt"> | null): number {
  const own = confirmedMix(p);
  return own ? share(own, ["statement", "kprim", "mc"]) : 0;
}

/**
 * How much of the exam's own closed share practice carries `daysToExam` days ahead [owner,
 * 2026-11-24: „je nachdem, wie viel ich sage, dass die Klausur Multiple Choice ist“]:
 * `examShareTerm` (0.3, the term cap: nothing changes in term) more than `examShareRampDays`
 * ahead or without a date, rising in a straight line to all of it `examShareFullDays` before the
 * exam. Recall is built by producing the answer; the exam's own format takes over as the exam
 * nears — a tick grows memory little, so more of them in term only piled reviews up.
 */
export function examShareWeight(daysToExam: number | null, policy: ConceptPolicy["format"]): number {
  if (daysToExam === null || daysToExam > policy.examShareRampDays) return policy.examShareTerm;
  if (daysToExam <= policy.examShareFullDays) return 1;
  const span = policy.examShareRampDays - policy.examShareFullDays;
  return policy.examShareTerm + (1 - policy.examShareTerm) * ((policy.examShareRampDays - daysToExam) / span);
}

/** A module's practice shares: `closed` and `statement` are what the form picker draws against,
 *  `baseClosed` and `baseStatement` what the phase caps alone give (a draw below them is the
 *  format lane's, one above them a breadth review in the exam's format). */
export interface PracticeShares { closed: number; baseClosed: number; statement: number; baseStatement: number; labelledDefault: boolean }
const share4 = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4;

/**
 * The practice shares of a module's quick reviews. `cap`: the phase's cap on the closed share
 * (`termClosedMax` | `runupClosedMax`); `weight`: `examShareWeight`, 0 for a module without an
 * exam ahead of it any more. Unconfirmed → the labelled default under the cap and statements at
 * `statementShare`, exactly as before. Confirmed → single choice on the larger of the capped
 * share and weight × the profile's (sc+mc+kprim) share, so no module practises less closed than
 * the caps gave it and a mostly-closed exam carries on above them; statements at `statementShare`
 * plus weight × `practiceJudgeShare` of the way to `statementShareMax`.
 */
export function practiceShares(p: Pick<ModuleProfile, "formatMix" | "confirmedAt"> | null, x: { cap: number; weight: number }, policy: ConceptPolicy["format"]): PracticeShares {
  const { share: own, labelledDefault } = practiceClosedShare(p, policy);
  const baseClosed = Math.min(own, x.cap), baseStatement = policy.statementShare;
  if (labelledDefault) return { closed: baseClosed, baseClosed, statement: baseStatement, baseStatement, labelledDefault };
  const weight = Math.min(1, Math.max(0, x.weight));
  return {
    closed: share4(Math.max(baseClosed, own * weight)), baseClosed,
    statement: share4(baseStatement + (policy.statementShareMax - baseStatement) * practiceJudgeShare(p) * weight), baseStatement, labelledDefault,
  };
}

/** The share of an upload's depth-4 slots an exam leaves: 1 − its closed share
 *  (sc+mc+kprim+statement) for a confirmed profile, else 1 — a free transfer answer is no
 *  part of an exam that is ticked. */
export function openDepthShare(p: Pick<ModuleProfile, "formatMix" | "confirmedAt"> | null): number {
  const own = confirmedMix(p);
  return own ? 1 - closedShare(own) : 1;
}

/* ── validation ────────────────────────────────────────────────────────────────────────── */

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const optText = (v: unknown): string | null => text(v) || null;

/** A list of distinct non-empty strings, or an error naming the field. */
function textList(v: unknown, field: string, maxItems: number, maxChars: number): string[] | Fail {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return fail(`${field} must be a list`);
  const out: string[] = [];
  for (const item of v) {
    const t = text(item);
    if (!t) continue;
    if (t.length > maxChars) return fail(`${field}: an entry is longer than ${maxChars} characters`);
    if (!out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.length > maxItems ? fail(`${field}: at most ${maxItems} entries`) : out;
}

/**
 * Validates and normalises the profile form's body (strings trimmed, empty → null, the mix
 * compacted to its non-zero shares). Refuses: a mix not in steps of 5 or not summing to 100
 * (an empty mix is fine: format unknown), a duration outside 10–240, more than 10 aids of
 * ≤ 60 characters, more than 20 chapters, a Teil other than 0|1|2, a module or successor code
 * longer than 20 characters, a note over 300 characters, „Teil II prüft auch Teil I“ on
 * anything but Teil II, and — given the user's `existing` profiles — a second profile with
 * the same (module code, Teil). An empty module code is derived from the subject
 * (`moduleCodeOf`), as the form prefills it; a typed HMU code is upper-cased.
 */
export function validateProfile(
  input: unknown,
  existing: readonly Pick<ModuleProfile, "id" | "moduleCode" | "teil">[] = [],
): { ok: true; profile: ModuleProfile } | { ok: false; error: string } {
  if (!isRecord(input)) return fail("profile must be an object");
  const L = PROFILE_LIMITS;

  const id = input.id === undefined || input.id === null ? null : text(input.id);
  if (id !== null && (!id || id.length > L.idMax)) return fail("invalid id");
  const semester = input.semester;
  if (typeof semester !== "number" || !Number.isInteger(semester) || semester < 1 || semester > L.semesterMax) return fail("semester must be an integer 1–30");
  const subjectMain = text(input.subjectMain);
  if (!subjectMain || subjectMain.length > L.subjectMax) return fail("subjectMain is required (≤ 200 characters)");
  const typedCode = text(input.moduleCode);
  // An HMU code is stored as moduleCodeOf spells it ("m24" → "M24"), so the profile joins its lectures.
  const moduleCode = /^M\d+$/i.test(typedCode) ? typedCode.toUpperCase() : typedCode || moduleCodeOf(subjectMain);
  if (moduleCode.length > MODULE_CODE_MAX) return fail(`moduleCode: at most ${MODULE_CODE_MAX} characters`);
  const teil = input.teil === undefined ? 0 : input.teil;
  if (!(TEIL_VALUES as readonly unknown[]).includes(teil)) return fail("teil must be 0, 1 or 2");
  const examId = input.examId === undefined || input.examId === null ? null : text(input.examId);
  if (examId !== null && (!examId || examId.length > L.idMax)) return fail("invalid examId");

  const rawMix = input.formatMix === undefined || input.formatMix === null ? {} : input.formatMix;
  if (!isRecord(rawMix)) return fail("formatMix must be an object");
  const mix = rawMix as Partial<Record<ExamFormat, number>>;
  if (!formatMixValid(mix)) return fail("formatMix: shares in steps of 5 that add up to 100 %, or none");

  let durationMin: number | null = null;
  if (input.durationMin !== undefined && input.durationMin !== null && input.durationMin !== "") {
    const d = input.durationMin;
    if (typeof d !== "number" || !Number.isInteger(d) || d < L.durationMin || d > L.durationMax) return fail("durationMin must be an integer 10–240");
    durationMin = d;
  }
  const aids = textList(input.aids, "aids", L.aidsMax, L.aidMax);
  if (!Array.isArray(aids)) return aids;
  const lit = input.literature === undefined || input.literature === null ? {} : input.literature;
  if (!isRecord(lit)) return fail("literature must be an object");
  const chapters = textList(lit.chapters, "chapters", L.chaptersMax, L.chapterMax);
  if (!Array.isArray(chapters)) return chapters;
  const slides = lit.slides === undefined ? true : lit.slides;
  if (typeof slides !== "boolean") return fail("literature.slides must be true or false");

  const teilScope = input.teilScope === undefined || input.teilScope === null ? "own" : input.teilScope;
  if (teilScope !== "own" && teilScope !== "cumulative") return fail("teilScope must be own or cumulative");
  if (teilScope === "cumulative" && teil !== 2) return fail("teilScope cumulative is only for Teil II");
  const software = input.software === undefined || input.software === null || input.software === "" ? null : input.software;
  if (software !== null && !(SOFTWARE_VALUES as readonly unknown[]).includes(software)) return fail("software must be spss, r or none");
  const successorCode = optText(input.successorCode);
  if (successorCode && successorCode.length > MODULE_CODE_MAX) return fail(`successorCode: at most ${MODULE_CODE_MAX} characters`);
  const hasAltklausur = input.hasAltklausur === undefined ? false : input.hasAltklausur;
  if (typeof hasAltklausur !== "boolean") return fail("hasAltklausur must be true or false");
  const source = input.source === undefined || input.source === null || input.source === "" ? null : input.source;
  if (source !== null && !(SOURCE_VALUES as readonly unknown[]).includes(source)) return fail("source must be trainex, lecturer, altklausur or estimate");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > L.noteMax) return fail(`note: at most ${L.noteMax} characters`);
  let confirmedAt: string | null = null;
  if (input.confirmedAt !== undefined && input.confirmedAt !== null && input.confirmedAt !== "") {
    const at = typeof input.confirmedAt === "string" ? Date.parse(input.confirmedAt) : NaN;
    if (!Number.isFinite(at)) return fail("confirmedAt must be an ISO timestamp");
    confirmedAt = new Date(at).toISOString();
  }

  const codeKey = moduleCode.toUpperCase();
  if (existing.some((e) => e.id !== id && e.teil === teil && e.moduleCode.toUpperCase() === codeKey)) {
    return fail("a profile for this module code and Teil already exists");
  }

  return {
    ok: true,
    profile: {
      id, semester, subjectMain, moduleCode, teil: teil as 0 | 1 | 2, examId,
      formatMix: compactMix(mix),
      durationMin, aids, literature: { slides, chapters },
      teilScope, software: software as ModuleProfile["software"], successorCode,
      hasAltklausur, source: source as ModuleProfile["source"], note, confirmedAt,
    },
  };
}
