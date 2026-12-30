// Kontrollfragen and seminar slides attached to a team lecture (owner, 2026-10-27; docs/concepts-team-upload.md ›
// "Kontrollfragen und Seminare"): what the lecture's section reads (`GET /api/concepts/attach`) and the module's PDF and
// Word files in the Uni-Portal. Reads only, zero model calls, every query scoped by userId, IN lists flat.
/*
 * The view never carries an attachment's pages, its raw mapping, a solution page, a hash, a run's summary or an archive URL
 * (`concept-attach-view.ts › AttachView`): questions, parts, remarks and extras as code verified them, their slides as page
 * links (the first topic lecture of the slide's upload) and the concepts they name as survivors by name
 * (`concept-focus-plan.ts › namedBy`, `› survivorsOf`); the focus as `concept-focus-plan.ts › focusPlan` wants it for this
 * upload; the sweep days before the lecture's next exam. The actions: `concept-attach-store.ts`.
 */
// SECTIONS (grep "^// §"): §1 The view · §2 The Uni-Portal's files
import { prisma } from "@/lib/db";
import { ATTACH_LATER_UPLOADS, ATTACH_PER_UPLOAD_MAX, mappingOf, type AttachMapping, type AttachSlide } from "@/lib/concepts/concept-attach";
import { DECK_FORMAT } from "@/lib/concepts/concept-attach-deck";
import { attachStatusOf } from "@/lib/concepts/concept-attach-store";
import {
  ATTACH_KINDS, ATTACH_POLL_MS, type AttachConceptView, type AttachExamView, type AttachFocusView, type AttachItemView,
  type AttachSlideView, type AttachUniView, type AttachView,
} from "@/lib/concepts/concept-attach-view";
import { studyDayNumber, yyyymmddOfDay } from "@/lib/concepts/concept-days";
import { focusPlan, foregroundOf, isActiveAttachment, namedBy, survivorsOf, type FocusInputs, type FocusPlan } from "@/lib/concepts/concept-focus-plan";
import { readFocusInputs } from "@/lib/concepts/concept-focus-store";
import { survivorOf } from "@/lib/concepts/concept-goals";
import { dayOf, dialPlanningFor } from "@/lib/concepts/concept-memory-events";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { readFocusScope, readT1OnlySafely, withoutResting } from "@/lib/concepts/concept-t1-only";
import { unitExamFor } from "@/lib/concepts/concept-window";
import { hallSearchKey, hallShelves } from "@/lib/concepts/lecture-hall-shelves";
import { kindKey } from "@/lib/uni/uni-material-kinds";
import { berlinParts } from "@/lib/uni/uni-schedule";

type Module = { semester: number; subjectMain: string };
const COLLATOR = new Intl.Collator("de", { sensitivity: "base", numeric: true });
const byName = (a: AttachConceptView, b: AttachConceptView) => COLLATOR.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** A day number as "YYYY-MM-DD". */
const isoOfDay = (day: number) => yyyymmddOfDay(day).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
/** The items whose units and slides name concepts: questions, their parts, remarks. */
const itemsOf = (m: AttachMapping) => [...m.questions.flatMap((q) => [q, ...q.parts]), ...m.statements];
/** At most this many Kern suggestions, each named by at least `KERN_SUGGEST_MIN` questions or parts. */
const KERN_SUGGEST_MAX = 2;
const KERN_SUGGEST_MIN = 2;

// §1 The view

export interface AttachViewOptions {
  /** His `uniPortal` grant. */ uniPortal: boolean;
  /** Also list the module's Uni-Portal files (`uniOptionsFor`; only with the grant). */ uni?: boolean;
  now?: Date;
}

/**
 * The section of one of his team lectures (spec §2.13): the upload's topic lectures (`topics`: a file attached at one counts
 * for all, the section says so for two or three), every file attached to its upload with its status, its verified
 * questions, parts, remarks and extras (slides as page links, concepts as survivors), whether a re-map would see a newer
 * lecture (`remapOffered`: one of the next `ATTACH_LATER_UPLOADS` team uploads of the module the mapping did not see) and
 * whether its guard is off and whether another file of the module still acts (`othersOn`); the focus of this upload —
 * foreground (and how many of its concepts the focus newly scheduled), background in its lectures, Kern concepts no question
 * names and at most two concepts that would suit the Kern —; the recognition days before the lecture's next exam with how
 * many sweeps fit and how many rows still wait for one (`late`: no study day left). Null when the lecture is not his or no
 * team lecture.
 */
export async function attachView(userId: string, lectureId: string, o: AttachViewOptions): Promise<AttachView | null> {
  const now = o.now ?? new Date();
  const lecture = await prisma.conceptLecture.findFirst({
    where: { id: lectureId, userId }, select: { uploadId: true, semester: true, subjectMain: true, lane: true, kind: true, moduleCode: true, createdAt: true },
  });
  if (!lecture || lecture.lane !== "team" || lecture.kind !== "lecture") return null;
  const mod: Module = { semester: lecture.semester, subjectMain: lecture.subjectMain };
  const uni = o.uni && o.uniPortal ? { uni: await uniOptionsFor(userId, lecture, berlinParts(now).dayKey) } : {};
  const [rows, topics] = await Promise.all([
    prisma.conceptAttachment.findMany({
      where: { userId, uploadId: lecture.uploadId }, select: { id: true, kind: true, name: true, focusOn: true, mapping: true, gen: true, runId: true, format: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.conceptLecture.findMany({
      where: { userId, uploadId: lecture.uploadId, lane: "team", kind: "lecture" }, select: { id: true, title: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ]);
  const base = { lectureId, uniPortal: o.uniPortal, max: ATTACH_PER_UPLOAD_MAX, topics };
  // no file: the form's hint still says what a first Kontrollfragen file will do (strictly, in a strict module) — and in a
  // module on „Nur Folien-Hinweise“ the lecture's own goals make a focus without one
  const scope = rows.length ? null : await readFocusScope(userId, mod);
  if (scope && !scope.deck) {
    const strict = scope.strict ? { strict: true as const } : {};
    return { ...base, pollMs: null, attachments: [], focus: { ...strict, fg: [], bg: [], lifted: 0, kernWithout: [], kernSuggest: [] }, exam: null, noExam: false, ...uni, deckOffered: true };
  }
  const runIds = rows.flatMap((r) => (r.runId ? [r.runId] : []));
  const [runs, lectures] = await Promise.all([
    runIds.length ? prisma.conceptRun.findMany({ where: { userId, id: { in: runIds } }, select: { id: true, status: true, periodKey: true } }) : [],
    prisma.conceptLecture.findMany({ where: { userId, ...mod }, select: { id: true, uploadId: true, lane: true, kind: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);
  const inputs = await readFocusInputs(userId, mod);
  const targets = new Set(lectures.filter((l) => l.uploadId === lecture.uploadId).map((l) => l.id));
  const order = [...new Set(lectures.map((l) => l.uploadId))];
  const later = order.slice(order.indexOf(lecture.uploadId) + 1)
    .filter((u) => lectures.some((l) => l.uploadId === u && l.lane === "team" && l.kind === "lecture")).slice(0, ATTACH_LATER_UPLOADS);
  const plan = focusPlan(inputs);
  const attachments = await attachItemsOf(userId, rows, runs, lectures, inputs, plan, (m) => later.some((u) => !m.uploads.includes(u)));
  const exam = await examOf(userId, mod, studyDayNumber(lecture.createdAt), now);
  const focus = await focusOf(userId, mod, inputs, plan, lecture.uploadId, targets);
  return {
    ...base, pollMs: attachments.some((a) => a.status === "mapping" || a.status === "waiting") ? ATTACH_POLL_MS : null,
    attachments, focus, exam, noExam: exam === null && focus.bg.length > 0 && !focus.strict, ...uni,
    // the slides' own check questions can still be read: no deck row yet, and the upload takes another file
    ...(CONCEPT_POLICY.examCues.on && rows.length < ATTACH_PER_UPLOAD_MAX && !rows.some((r) => r.format === DECK_FORMAT) ? { deckOffered: true as const } : {}),
  };
}

/** A row as `attachItemsOf` reads it. */
export interface AttachRowLite { id: string; kind: string; name: string; focusOn: boolean; mapping: string; gen: number; runId: string | null; scope?: string; format?: string }

/**
 * The cards of the rows (lecture's files or module seminars, `AttachItemView`), in the rows' order, a kind not in
 * `ATTACH_KINDS` left out: the status (`concept-attach-store.ts › attachStatusOf` of its run), the remap offer
 * (`remap(mapping)`, never while a mapping is open), the guard and `othersOn` from the module's plan, the verified
 * questions, parts, remarks and extras — slides as page links (the first topic lecture of the slide's upload among
 * `lectures`, the module's lectures oldest first), concepts as survivors by name (`concept-focus-plan.ts › namedBy` by the
 * row's scope). Reads the cited slides' files once.
 */
export async function attachItemsOf(
  userId: string, rows: readonly AttachRowLite[], runs: readonly { id: string; status: string; periodKey: string | null }[],
  lectures: readonly { id: string; uploadId: string }[], inputs: FocusInputs, plan: FocusPlan, remap: (m: AttachMapping) => boolean,
): Promise<AttachItemView[]> {
  const runById = new Map(runs.map((r) => [r.id, r]));
  const firstOf = new Map<string, string>();
  for (const l of lectures) if (!firstOf.has(l.uploadId)) firstOf.set(l.uploadId, l.id);
  const mappings = new Map(rows.map((r) => [r.id, mappingOf(r.mapping)]));
  const sourceIds = [...new Set([...mappings.values()].flatMap((m) => (m ? itemsOf(m).flatMap((i) => i.slides.map((s) => s.sourceId)) : [])))];
  const sources = sourceIds.length ? await prisma.conceptSource.findMany({ where: { userId, id: { in: sourceIds } }, select: { id: true, uploadId: true } }) : [];
  const lectureOfSource = new Map(sources.flatMap((s) => { const l = firstOf.get(s.uploadId); return l ? [[s.id, l] as const] : []; }));
  const slidesOf = (slides: readonly AttachSlide[]): AttachSlideView[] => slides.flatMap((s) => {
    const l = lectureOfSource.get(s.sourceId);
    return l ? [{ lectureId: l, sourceId: s.sourceId, page: s.page }] : [];
  });
  const lite = (id: string): AttachConceptView[] => { const c = inputs.concepts.get(id); return c ? [{ id: c.id, name: c.name }] : []; };
  return rows.flatMap((r): AttachItemView[] => {
    const kind = ATTACH_KINDS.find((k) => k === r.kind);
    if (!kind) return [];
    const scope = r.scope === "module" ? "module" : undefined;
    const conceptsOf = (item: { units: readonly string[]; slides: readonly AttachSlide[] }) => [...survivorsOf(namedBy(item, inputs, scope), inputs)].flatMap(lite);
    const m = mappings.get(r.id) ?? null;
    const status = attachStatusOf(r, r.runId ? runById.get(r.runId) ?? null : null);
    return [{
      id: r.id, kind, name: r.name, status, focusOn: r.focusOn,
      remapOffered: m !== null && status !== "mapping" && status !== "waiting" && remap(m),
      guardOff: plan.guardOff.has(r.id), othersOn: plan.active.some((id) => id !== r.id),
      questions: (m?.questions ?? []).map((q) => ({
        key: q.key, text: q.text, page: q.page, practice: q.practice, slides: slidesOf(q.slides), concepts: conceptsOf(q),
        parts: q.parts.map((p) => ({ label: p.label, slides: slidesOf(p.slides), concepts: conceptsOf(p) })),
      })),
      statements: (m?.statements ?? []).map((s) => ({ key: s.key, quote: s.quote, page: s.page, weight: s.weight, slides: slidesOf(s.slides), concepts: conceptsOf(s) })),
      extras: (m?.extras ?? []).map((e) => ({ topic: e.topic, page: e.page })),
      dropped: m?.dropped ?? 0,
      ...(r.format === DECK_FORMAT ? { deck: true as const } : {}),   // read from the lecture's own slides, no file
    }];
  });
}

/** This upload's focus: the foreground of its active attachments (`concept-focus-plan.ts › foregroundOf`), the module plan's
 *  background inside its lectures, the foreground concepts with a row the focus lifted or added (`up`, `add`, spaced: k of
 *  the n foreground concepts, never rows, so „davon k“ holds), its unmerged Kern
 *  concepts outside the foreground (in a strict module: those in the background), and the Kern suggestions (foreground
 *  concepts of its lectures or their survivors, not Kern, with a card kind other than Procedure, named by ≥ 2 non-practice
 *  questions or parts). In a module on „Nur Folien-Hinweise“ its lectures' own signals too (`FocusPlan.deck`): what their
 *  Prüffragen name is foreground, what their Lernziele name is `kept`. */
async function focusOf(
  userId: string, mod: Module, inputs: FocusInputs, plan: FocusPlan, uploadId: string, targets: ReadonlySet<string>,
): Promise<AttachFocusView> {
  const mine = inputs.attachments.filter((a) => a.uploadId === uploadId && isActiveAttachment(a, inputs));
  const signals = (inputs.deck ?? []).filter((d) => targets.has(d.lectureId) && plan.deck.has(d.lectureId));
  const fgIds = new Set([...mine.flatMap((a) => [...foregroundOf(a, inputs)]), ...survivorsOf(signals.flatMap((d) => d.asked), inputs)]);
  const lite = (id: string): AttachConceptView[] => { const c = inputs.concepts.get(id); return c ? [{ id: c.id, name: c.name }] : []; };
  const kept = [...survivorsOf(signals.flatMap((d) => d.stated), inputs)].filter((id) => !fgIds.has(id)).flatMap(lite).sort(byName);
  const strict = { ...(inputs.strict ? { strict: true as const } : {}), ...(signals.length ? { deck: true as const } : {}), ...(kept.length ? { kept } : {}) };
  const fg = [...fgIds].flatMap(lite).sort(byName);
  const bg = [...plan.bg].filter((id) => targets.has(inputs.concepts.get(id)?.lectureId ?? "")).flatMap(lite).sort(byName);
  const lifted = fgIds.size ? new Set((await prisma.conceptMemory.findMany({
    where: { userId, ...mod, focus: { in: ["up", "add"] }, sweepOnly: false }, select: { conceptId: true },
  })).map((r) => r.conceptId).filter((id) => fgIds.has(id))).size : 0;
  const own = [...inputs.concepts.values()].filter((c) => targets.has(c.lectureId));
  const without = (c: (typeof own)[number]) => (inputs.strict ? plan.bg.has(c.id) : !fgIds.has(c.id));
  const kernWithout = fgIds.size || inputs.strict ? own.filter((c) => c.kern && c.mergedIntoId === null && without(c)).map((c) => ({ id: c.id, name: c.name })).sort(byName) : [];
  if (!kernWithout.length) return { ...strict, fg, bg, lifted, kernWithout, kernSuggest: [] };
  const counts = new Map<string, number>();
  for (const a of mine) {
    for (const q of a.mapping?.questions ?? []) {
      if (q.practice) continue;
      for (const item of [q, ...q.parts]) for (const id of survivorsOf(namedBy(item, inputs), inputs)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const ours = new Set(own.flatMap((c) => [c.id, survivorOf(inputs.concepts, c.id) ?? c.id]));
  const kernSuggest = [...counts].flatMap(([id, questions]) => {
    const c = inputs.concepts.get(id);
    return c && questions >= KERN_SUGGEST_MIN && fgIds.has(id) && ours.has(id) && !c.kern && c.cardKind !== null && c.cardKind !== "Procedure"
      ? [{ id, name: c.name, questions }] : [];
  }).sort((a, b) => b.questions - a.questions || byName(a, b)).slice(0, KERN_SUGGEST_MAX);
  return { ...strict, fg, bg, lifted, kernWithout, kernSuggest };
}

/** The recognition days before the next exam E that covers the lecture (`concept-window.ts › unitExamFor`, E today too):
 *  [max(E − 20, tomorrow), E − 11] (`window.t3SweepFrom` / `t3SweepTo`; a sweep is placed only by a night that sees E, from
 *  E − 21 on — `concept-dial-stale.ts › plannedExam` —, so from the day after at the earliest) from its first study day and
 *  the sweeps that fit (`window.t3PerModuleDay` per study day, `placeSweeps`' days); `late` when no study day is left in it
 *  (E − 11 before tomorrow, the exam today, or only off, sick, exam or 0-minute days: no dates, no capacity). `waiting`: the
 *  module's unmuted sweep-only fact and set rows that still need a sweep for E as `concept-window.ts › placeSweeps` sees
 *  them — their lecture's exam is E, not reviewed inside [E − 21, E), no arrived sweep day in its range; none his „Nur T1“
 *  module rests (`concept-t1-only.ts › withoutResting`: never swept while it is on). Null without an exam ahead. */
async function examOf(userId: string, mod: Module, lectureDay: number, now: Date): Promise<AttachExamView | null> {
  const planning = dialPlanningFor(userId, now);
  const today = planning.today;
  const { exams } = await planning.module(mod.semester, mod.subjectMain);
  const e = unitExamFor(lectureDay, exams, today);
  if (!e) return null;
  const w = CONCEPT_POLICY.window;
  const lo = e.day - w.t3SweepFrom, from = Math.max(lo + 1, today + 1), to = e.day - w.t3SweepTo;
  const { isStudy } = await planning.study();
  let days = 0, first: number | null = null;
  for (let d = from; d <= to; d++) if (isStudy(d)) { days++; first ??= d; }
  const [rows, t1Only] = await Promise.all([prisma.conceptMemory.findMany({
    where: { userId, ...mod, unitKind: { in: ["fact", "set"] }, sweepOnly: true, muted: false },
    select: { lectureId: true, lastReviewAt: true, nextReviewDate: true, semester: true, subjectMain: true, unitKind: true, tier: true, focus: true, sweepOnly: true },
  }), readT1OnlySafely(userId, now)]);
  let waiting = 0;
  for (const r of withoutResting(rows, t1Only)) {
    const own = unitExamFor((await planning.lectureDay(r.lectureId)) ?? today, exams, today);
    const last = r.lastReviewAt ? studyDayNumber(r.lastReviewAt) : null, next = dayOf(r.nextReviewDate);
    if (own?.examId !== e.examId || (last !== null && last >= lo && last < e.day) || (next !== null && next <= today && next >= lo && next <= to)) continue;
    waiting++;
  }
  if (first === null) return { sweepFrom: "", sweepTo: "", capacity: 0, waiting, late: true };
  return { sweepFrom: isoOfDay(first), sweepTo: isoOfDay(to), capacity: days * w.t3PerModuleDay, waiting, late: false };
}

// §2 The Uni-Portal's files

/** The portal file types an attachment takes (the page intake reads PDF and Word, D46). */
export const ATTACH_UNI_TYPES: readonly string[] = ["PDF", "DOCX"];
/** The portal list shows at most this many files. */
export const ATTACH_UNI_MAX = 12;
/** A title that reads as the lecturer's questions preselects „Kontrollfragen“; any other „Seminar“. */
const SUGGESTS_KONTROLLFRAGEN = /(^| )(kontrollfrage|lernfrage|verstandnisfrage|verstaendnisfrage|wiederholungsfrage)/;
const codeKey = (code: string) => code.replace(/\s+/g, "").toUpperCase();
/** A portal file's rank in the list before the cap: a title the „Kontrollfragen“ preselect matches 0, a seminar 1, an
 *  exercise 2, a lecture or any other file 3. */
const uniRankOf = (i: AttachUniView): number =>
  i.suggested === "kontrollfragen" ? 0 : i.kind === "seminar" ? 1 : i.kind === "exercise" ? 2 : 3;

/**
 * The module's PDF and Word files in the Uni-Portal (spec §2.13 „uni“): still on the portal, no links; the shelves
 * (`lecture-hall-shelves.ts › hallShelves`) whose folder code is the lecture's module code or whose folder title is its
 * module's name; their files ranked by `uniRankOf` (the question lists, the seminars, the exercises, the rest), each
 * rank in shelf order, then at most `ATTACH_UNI_MAX`; each with the kind its title suggests. A shelf puts every lecture
 * first (a question list is an exercise, `src/lib/uni/uni-material-kinds.ts › titleKindOf`), so in shelf order a module
 * of 12 or more lectures would cut the files a student attaches. `today` is the Berlin calendar day ("YYYY-MM-DD"); `rank`
 * another order (a module seminar's form: the seminars first, `concept-seminar-queries.ts`).
 */
export async function uniOptionsFor(
  userId: string, lecture: { moduleCode: string; subjectMain: string }, today: string, rank: (i: AttachUniView) => number = uniRankOf,
): Promise<AttachUniView[]> {
  const rows = await prisma.uniMaterial.findMany({
    where: { userId, gone: false, linkUrl: null, fileType: { in: [...ATTACH_UNI_TYPES, ...ATTACH_UNI_TYPES.map((t) => t.toLowerCase())] } },
    select: { did: true, title: true, folderName: true, subfolder: true, fileType: true, dateText: true, isNew: true, readAt: true, sizeMb: true, filename: true },
  });
  const files = rows.filter((r) => ATTACH_UNI_TYPES.includes(r.fileType.toUpperCase())).map((r) => ({ ...r, readAt: r.readAt?.toISOString() ?? null }));
  const code = codeKey(lecture.moduleCode), name = hallSearchKey(lecture.subjectMain);
  const items: AttachUniView[] = hallShelves(files, today)
    .filter((s) => (code !== "" && s.code !== null && codeKey(s.code) === code) || (name !== "" && hallSearchKey(s.title) === name))
    .flatMap((s) => s.items)
    .map((i) => ({ did: i.did, title: i.clean, kind: i.group, day: i.day, suggested: SUGGESTS_KONTROLLFRAGEN.test(kindKey(i.title)) ? "kontrollfragen" : "seminar" }));
  return items.sort((a, b) => rank(a) - rank(b)).slice(0, ATTACH_UNI_MAX);   // a stable sort: shelf order per rank
}
