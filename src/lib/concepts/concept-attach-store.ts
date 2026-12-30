// Kontrollfragen and seminar slides attached to a team upload (owner, 2026-10-27; docs/concepts-team-upload.md ›
// "Kontrollfragen und Seminare"): the attachment's rows — made with its run, read for the attach reader's call and for its
// check, its verified mapping recorded per generation, and his actions on it (focus on and off, map again, try again,
// remove). Library code only enqueues: the routes kick the drain. Zero model calls; no transaction (root rule 5); every
// query scoped by userId; IN lists flat.
/*
 * An attachment makes no ConceptLecture, Concept or ConceptSource: its pages live on its own row (`pages`, SERVER ONLY), its
 * run is `kind: "attach"` with TWO `attach_reader` tasks (`concept-attach.ts › attachStart`), its mapping is code's
 * (`concept-attach.ts › verifyAttach` per pass, `concept-attach-union.ts › unionMappings` of both). The focus the mapping gives:
 * `concept-focus-store.ts`. What the section reads: `concept-attach-queries.ts`.
 */
// SECTIONS (grep "^// §"): §1 Pages · §2 Create · §3 What the call reads · §4 What the reducer reads and writes · §5 His actions
import { isUniqueViolation, prisma } from "@/lib/db";
import {
  ATTACH_LATER_UPLOADS, ATTACH_PASSES, ATTACH_PASS_KEYS, ATTACH_SOURCE, ATTACH_UNITS_MAX, attachStart, mappingComplete, mappingOf,
  type AttachMapping, type AttachPass, type AttachVerifyInput,
} from "@/lib/concepts/concept-attach";
import { unionMappings } from "@/lib/concepts/concept-attach-union";
import { ATTACH_KINDS, type AttachKind, type AttachStatus } from "@/lib/concepts/concept-attach-view";
import { applyFocus } from "@/lib/concepts/concept-focus-store";
import { MERGE_HOPS_MAX, survivorOf } from "@/lib/concepts/concept-goals";
import type { KnowledgePage } from "@/lib/concepts/concept-knowledge";
import { uploadsInOrder } from "@/lib/concepts/concept-lecture-order";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { TEAM_RUN_CAPS, TERMINAL_TASK_STATUSES } from "@/lib/concepts/concept-team-contract";
import { cancelRunTasks, createRun, resumeRun } from "@/lib/concepts/concept-team-runs";

type Module = { semester: number; subjectMain: string };
const moduleOf = (a: Module): Module => ({ semester: a.semester, subjectMain: a.subjectMain });
const kindOf = (raw: string): AttachKind | null => ATTACH_KINDS.find((k) => k === raw) ?? null;
const D_HANDLE = /^D\d+$/;
/** A pass's join tries its CAS this often (a focus switch can move the version meanwhile). */
const JOIN_ATTEMPTS = 2 * CAS_ATTEMPTS;

// §1 Pages

/** One page of an attached file as the intake extracted it once (`ConceptAttachment.pages`, SERVER ONLY). */
export interface AttachPage { page: number; title: string; text: string; tableText: string; textless: boolean }

/** The stored pages read back: well-formed entries only, in page order; bad JSON is none. */
export function attachPagesOf(raw: string | null | undefined): AttachPage[] {
  let v: unknown;
  try { v = JSON.parse(raw || "[]"); } catch { return []; }
  if (!Array.isArray(v)) return [];
  const str = (x: unknown) => (typeof x === "string" ? x : "");
  return v.flatMap((p): AttachPage[] => {
    const r = p && typeof p === "object" ? (p as Record<string, unknown>) : null;
    return r && Number.isInteger(r.page) && (r.page as number) >= 1
      ? [{ page: r.page as number, title: str(r.title), text: str(r.text), tableText: str(r.tableText), textless: r.textless === true }] : [];
  }).sort((a, b) => a.page - b.page);
}

/** The file's pages as the check reads a page (`ATTACH_SOURCE` their source). */
export const attachKnowledgePages = (pages: readonly AttachPage[]): KnowledgePage[] => pages.map((p) => ({
  sourceId: ATTACH_SOURCE, page: p.page, title: p.title, text: p.text, tableText: p.tableText, figureHeavy: false, textless: p.textless,
  words: `${p.text} ${p.tableText}`.split(/\s+/).filter(Boolean).length,
}));

// §2 Create

/** One run per attachment and mapping generation (`ConceptRun` is unique per user, kind and periodKey). */
export const attachPeriodKey = (attachmentId: string, gen: number) => `attach:${attachmentId}:${gen}`;

/** A checked file to attach, as the request side's intake hands it over; `scope` "module": a module seminar. */
export interface NewAttachment {
  userId: string; uploadId: string; scope?: "module"; semester: number; subjectMain: string; kind: AttachKind; name: string;
  format: "pdf" | "docx"; sha256: string; uniDid: string | null; pages: AttachPage[]; pageCount: number; language: "german" | "english";
}
export type CreateAttachmentResult = { ok: true; id: string; runId: string } | { ok: false; status: 409; error: "duplicate" };

/** The run's label: „Kontrollfragen · VL3_Fragen.pdf“. */
const runLabelOf = (kind: AttachKind, name: string, language: string) =>
  `${kind === "seminar" ? "Seminar" : language === "english" ? "Check questions" : "Kontrollfragen"} · ${name}`;

/** The run of one mapping generation (`attach:<id>:<gen>`) with its two tasks and its fixed cap. */
const mappingRun = (a: { userId: string; id: string; kind: AttachKind; name: string; subjectMain: string }, gen: number, language: "german" | "english", now: Date) =>
  createRun({
    userId: a.userId, kind: "attach", periodKey: attachPeriodKey(a.id, gen), label: runLabelOf(a.kind, a.name, language),
    subjectMain: a.subjectMain, language, input: { attachmentId: a.id }, callCap: TEAM_RUN_CAPS.attach,
  }, attachStart({ attachmentId: a.id, gen }), now);

/**
 * The attachment made with its first mapping run (spec §2.12 „Attach“, steps 2–4): the row (the same file there again →
 * 409), the run `attach:<id>:1` with its two tasks and its fixed cap, the run named on the row by
 * compare-and-set on `version`. A run that cannot be made takes the row back with it and throws (the route answers 500): no
 * memory row is touched before a mapping is verified. The caller kicks the drain.
 */
export async function createAttachment(a: NewAttachment, now: Date = new Date()): Promise<CreateAttachmentResult> {
  let row: { id: string; version: number };
  try {
    row = await prisma.conceptAttachment.create({
      data: {
        userId: a.userId, uploadId: a.uploadId, ...(a.scope ? { scope: a.scope } : {}), semester: a.semester, subjectMain: a.subjectMain, kind: a.kind, name: a.name,
        format: a.format, sha256: a.sha256, uniDid: a.uniDid, pageCount: a.pageCount, pages: JSON.stringify(a.pages),
      },
      select: { id: true, version: true },
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, status: 409, error: "duplicate" };
    throw err;
  }
  let runId: string;
  try {
    runId = (await mappingRun({ ...a, id: row.id }, 1, a.language, now)).run.id;
  } catch (err) {
    await prisma.conceptAttachment.deleteMany({ where: { id: row.id, userId: a.userId } }).catch(() => undefined);
    throw err;
  }
  await prisma.conceptAttachment.updateMany({ where: { id: row.id, userId: a.userId, version: row.version }, data: { runId, version: { increment: 1 } } });
  return { ok: true, id: row.id, runId };
}

// §3 What the call reads

/** A file of an upload the call shows, with its pages that have text (number and title; the text comes through the
 *  compose context's `pageTexts`). */
export interface AttachComposeSource { sourceId: string; pages: { page: number; title: string }[] }
/** An upload whose slides the call shows: the target first (label null), then later team uploads („5 · Korrelation“). */
export interface AttachComposeUpload { uploadId: string; label: string | null; sources: AttachComposeSource[] }
/** Everything the attach reader's call is composed from (`src/lib/quiz/team-attach-io.ts › composeAttach`). */
export interface AttachComposeInput {
  kind: AttachKind; name: string; subjectMain: string;
  /** The target upload's topic lectures' titles. */
  topics: string[];
  /** The file's pages (`ConceptAttachment.pages`). */
  pages: AttachPage[];
  /** The UNITS list in order, at most `ATTACH_UNITS_MAX`: the target's unmerged concepts, the survivors of its merged ones,
   *  the unmerged concepts of up to `ATTACH_LATER_UPLOADS` later team uploads; `topic` the label its line shows. */
  units: { id: string; name: string; topic: string }[];
  uploads: AttachComposeUpload[];
}

interface ConceptLite { id: string; lectureId: string; name: string; mergedIntoId: string | null; pageFrom: number | null }
const CONCEPT_SELECT = { id: true, lectureId: true, name: true, mergedIntoId: true, pageFrom: true } as const;

/** Reads the concepts of `ids` not in `into`, then their merge chains hop by hop (at most MERGE_HOPS_MAX). */
async function readChains(userId: string, ids: readonly string[], into: Map<string, ConceptLite>): Promise<void> {
  let next = [...new Set(ids)];
  for (let hop = 0; next.length && hop <= MERGE_HOPS_MAX; hop++) {
    const missing = next.filter((id) => !into.has(id));
    if (missing.length) for (const c of await prisma.concept.findMany({ where: { userId, id: { in: missing } }, select: CONCEPT_SELECT })) into.set(c.id, c);
    next = [...new Set(next.flatMap((id) => into.get(id)?.mergedIntoId ?? []))];
  }
}

/**
 * The attach reader's input (spec §2.5): the attachment, its target upload's topic lectures, the module's later team
 * uploads (numbered „VL n“ as the library numbers lectures: by upload in his order), the UNITS in the spec's order and the
 * slide files of every upload shown. Null when the attachment is not his, its kind is unknown or its upload has no lecture
 * left. Reads only.
 */
export async function attachComposeInput(userId: string, attachmentId: string): Promise<AttachComposeInput | null> {
  const a = await prisma.conceptAttachment.findFirst({
    where: { id: attachmentId, userId }, select: { kind: true, name: true, uploadId: true, semester: true, subjectMain: true, pages: true },
  });
  const kind = a ? kindOf(a.kind) : null;
  if (!a || !kind) return null;
  const lectures = await prisma.conceptLecture.findMany({
    where: { userId, semester: a.semester, subjectMain: a.subjectMain },
    select: { id: true, uploadId: true, title: true, lane: true, kind: true, createdAt: true, orderAt: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const order = uploadsInOrder(lectures);
  const at = order.indexOf(a.uploadId);
  if (at < 0) return null;
  const lecturesOf = (uploadId: string) => lectures.filter((l) => l.uploadId === uploadId);
  const later = order.slice(at + 1).filter((u) => lecturesOf(u).some((l) => l.lane === "team" && l.kind === "lecture")).slice(0, ATTACH_LATER_UPLOADS);
  const vl = (uploadId: string) => order.indexOf(uploadId) + 1;
  const title = new Map(lectures.map((l) => [l.id, l.title]));
  const target = lecturesOf(a.uploadId);

  const byLecture = (rows: ConceptLite[], ids: readonly string[]) => [...rows].sort((x, y) =>
    ids.indexOf(x.lectureId) - ids.indexOf(y.lectureId) || (x.pageFrom ?? Infinity) - (y.pageFrom ?? Infinity) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const shownIds = [...target, ...later.flatMap(lecturesOf)].map((l) => l.id);
  const rows = await prisma.concept.findMany({ where: { userId, lectureId: { in: shownIds } }, select: CONCEPT_SELECT });
  const chains = new Map(rows.map((c) => [c.id, c]));
  const targetIds = target.map((l) => l.id);
  const mine = byLecture(rows.filter((c) => targetIds.includes(c.lectureId)), targetIds);
  await readChains(userId, mine.filter((c) => c.mergedIntoId !== null).map((c) => c.mergedIntoId as string), chains);
  const missingTitles = [...new Set([...chains.values()].map((c) => c.lectureId))].filter((id) => !title.has(id));
  if (missingTitles.length) {
    for (const l of await prisma.conceptLecture.findMany({ where: { userId, id: { in: missingTitles } }, select: { id: true, title: true } })) title.set(l.id, l.title);
  }
  const units: AttachComposeInput["units"] = [];
  const add = (c: ConceptLite | undefined, topic: string) => { if (c && !units.some((u) => u.id === c.id)) units.push({ id: c.id, name: c.name, topic }); };
  for (const c of mine) if (c.mergedIntoId === null) add(c, title.get(c.lectureId) ?? "");
  for (const c of mine) {
    const s = c.mergedIntoId === null ? null : survivorOf(chains, c.id);
    const sv = s ? chains.get(s) : undefined;
    if (sv) add(sv, title.get(sv.lectureId) ?? "");
  }
  for (const u of later) {
    const ids = lecturesOf(u).map((l) => l.id);
    for (const c of byLecture(rows.filter((x) => ids.includes(x.lectureId) && x.mergedIntoId === null), ids)) add(c, `VL ${vl(u)} · ${title.get(c.lectureId) ?? ""}`);
  }

  const shown = [a.uploadId, ...later];
  const sources = await prisma.conceptSource.findMany({ where: { userId, uploadId: { in: shown } }, select: { id: true, uploadId: true }, orderBy: [{ ordinal: "asc" }, { id: "asc" }] });
  const pages = sources.length ? await prisma.conceptSourcePage.findMany({
    where: { userId, sourceId: { in: sources.map((s) => s.id) }, textless: false }, select: { sourceId: true, page: true, title: true }, orderBy: { page: "asc" },
  }) : [];
  return {
    kind, name: a.name, subjectMain: a.subjectMain, topics: target.map((l) => l.title), pages: attachPagesOf(a.pages),
    units: units.slice(0, ATTACH_UNITS_MAX),
    uploads: shown.map((u) => ({
      uploadId: u, label: u === a.uploadId ? null : `${vl(u)} · ${lecturesOf(u).map((l) => l.title).join(" | ")}`,
      sources: sources.filter((s) => s.uploadId === u).map((s) => ({
        sourceId: s.id, pages: pages.filter((p) => p.sourceId === s.id).map((p) => ({ page: p.page, title: p.title })),
      })),
    })),
  };
}

// §4 What the reducer reads and writes

/**
 * The check's input for a landed reply (`concept-attach.ts › verifyAttach`): the attachment's current generation, kind and
 * module, its pages, the uploads the call's slides came from (the target first, then the others by their files' age), and
 * the cited slides' pages — the D handles of the call's keyMap. Null when the attachment is gone (or not his).
 */
export async function attachVerifyInput(
  userId: string, attachmentId: string, keyMap: Readonly<Record<string, string>>,
): Promise<(AttachVerifyInput & { module: Module }) | null> {
  const a = await prisma.conceptAttachment.findFirst({
    where: { id: attachmentId, userId }, select: { gen: true, kind: true, uploadId: true, semester: true, subjectMain: true, pages: true },
  });
  const kind = a ? kindOf(a.kind) : null;
  if (!a || !kind) return null;
  const refs = Object.entries(keyMap).filter(([h]) => D_HANDLE.test(h)).map(([, ref]) => ref);
  const cited = [...new Set(refs.map((r) => r.slice(0, r.lastIndexOf("|"))))].filter(Boolean);
  const pages = [...new Set(refs.map((r) => Number(r.slice(r.lastIndexOf("|") + 1))))].filter((p) => Number.isInteger(p) && p >= 1);
  const select = { id: true, uploadId: true, createdAt: true } as const;
  const own = await prisma.conceptSource.findMany({ where: { userId, uploadId: a.uploadId }, select });
  const others = cited.length ? await prisma.conceptSource.findMany({ where: { userId, id: { in: cited } }, select }) : [];
  const files = [...new Map([...own, ...others].map((s) => [s.id, s])).values()].sort((x, y) => +x.createdAt - +y.createdAt);
  const uploads = [a.uploadId, ...new Set(files.map((s) => s.uploadId).filter((u) => u !== a.uploadId))]
    .map((uploadId) => ({ uploadId, sourceIds: files.filter((s) => s.uploadId === uploadId).map((s) => s.id) }));
  const rows = cited.length && pages.length ? await prisma.conceptSourcePage.findMany({
    where: { userId, sourceId: { in: cited }, page: { in: pages } },
    select: { sourceId: true, page: true, title: true, text: true, tableText: true, words: true, figureHeavy: true, textless: true },
  }) : [];
  const wanted = new Set(refs);
  return {
    gen: a.gen, kind, uploads, keyMap, module: { semester: a.semester, subjectMain: a.subjectMain },
    attachPages: attachKnowledgePages(attachPagesOf(a.pages)), slidePages: rows.filter((r) => wanted.has(`${r.sourceId}|${r.page}`)),
  };
}

/** The passes of an attach run whose task has ended (or never existed): settled, whether or not they recorded anything. */
async function endedPasses(userId: string, runId: string): Promise<AttachPass[]> {
  const open = await prisma.conceptTask.findMany({
    where: { userId, runId, role: "attach_reader", status: { notIn: [...TERMINAL_TASK_STATUSES] } }, select: { key: true },
  });
  return ATTACH_PASSES.filter((_, i) => !open.some((t) => t.key === ATTACH_PASS_KEYS[i]));
}

type Joined = { mapping: AttachMapping; module: Module };
/** The pages a union reads again (`concept-attach-union.ts › unionMappings`): the file's and the call's slides. */
type Pages = Pick<AttachVerifyInput, "attachPages" | "slidePages">;
const NO_PAGES: Pages = { attachPages: [], slidePages: [] };
/** A pass's verified mapping (or, for a failure, none) joined into its generation's stored one
 *  (`concept-attach-union.ts › unionMappings`), `settled` passes marked, by compare-and-set on `version`; unchanged → no
 *  write. Null when the attachment is gone or maps another generation, or there is no mapping of this generation to mark.
 *  Throws when the CAS keeps losing (the reduce runs again). */
async function joinPass(
  userId: string, id: string, gen: number, settled: readonly AttachPass[], mapping: AttachMapping | null, pages: Pages,
): Promise<Joined | null> {
  for (let i = 0; i < JOIN_ATTEMPTS; i++) {
    const a = await prisma.conceptAttachment.findFirst({ where: { id, userId }, select: { gen: true, mapping: true, version: true, semester: true, subjectMain: true } });
    if (!a || a.gen !== gen) return null;
    const stored = mappingOf(a.mapping), base = stored?.gen === gen && stored.passes ? stored : null;
    const joined = base && mapping ? unionMappings(base, mapping, pages.attachPages, pages.slidePages) : base ?? mapping;
    if (!joined) return null;
    const next: AttachMapping = { ...joined, gen, passes: ATTACH_PASSES.filter((p) => settled.includes(p) || base?.passes?.includes(p)) };
    const mod = moduleOf(a);
    if (base && JSON.stringify(next) === JSON.stringify(base)) return { mapping: base, module: mod };
    const res = await prisma.conceptAttachment.updateMany({ where: { id, userId, gen, version: a.version }, data: { mapping: JSON.stringify(next), version: { increment: 1 } } });
    if (res.count) return { mapping: next, module: mod };
  }
  throw new Error(`attachment ${id}: the mapping of generation ${gen} kept losing its compare-and-set`);
}

/** What a pass left (`recordAttachPass`, `settleAttachPass`): its generation's mapping as it now stands, the module, and
 *  whether every pass has settled — then, and only then, the caller writes the focus. Null: nothing recorded or marked. */
export type AttachPassResult = (Joined & { complete: boolean }) | null;

/** After this pass's write: the run's other passes that ended without a record (a failure, a stop) marked too. The read
 *  comes AFTER the write, a failing sibling reads the mapping AFTER its task ended — so one of the two always sees both. */
async function settleOthers(userId: string, id: string, gen: number, j: Joined, runId: string): Promise<AttachPassResult> {
  if (mappingComplete(j.mapping)) return { ...j, complete: true };
  const ended = await endedPasses(userId, runId);
  if (!ATTACH_PASSES.every((p) => j.mapping.passes?.includes(p) || ended.includes(p))) return { ...j, complete: false };
  const all = await joinPass(userId, id, gen, ended, null, NO_PAGES);
  return all ? { ...all, complete: mappingComplete(all.mapping) } : null;
}

/**
 * One pass's verified mapping recorded (owner B1): joined with its sibling's when that landed first (the union), only while
 * `gen` is still the attachment's generation, the pass marked settled. `complete` once no sibling pass is still open —
 * the first pass to land stores but never writes the focus while its sibling maps. Null when a newer generation or a
 * delete came first.
 */
export async function recordAttachPass(
  userId: string, attachmentId: string, gen: number, pass: AttachPass, mapping: AttachMapping, pages: Pages, runId: string,
): Promise<AttachPassResult> {
  const mine = await joinPass(userId, attachmentId, gen, [pass], mapping, pages);
  return mine ? settleOthers(userId, attachmentId, gen, mine, runId) : null;
}

/** A pass whose call failed for good: marked settled on its generation's mapping when its sibling recorded one (then the
 *  set may be complete: the sibling's mapping acts alone); null when none is recorded yet — the sibling sees this end. */
export async function settleAttachPass(userId: string, attachmentId: string, gen: number, pass: AttachPass, runId: string): Promise<AttachPassResult> {
  const m = await joinPass(userId, attachmentId, gen, [pass], null, NO_PAGES);
  return m ? settleOthers(userId, attachmentId, gen, m, runId) : null;
}

// §5 His actions

/** The attachment as his actions read it; null when it is not his. */
const readOwn = (userId: string, id: string) => prisma.conceptAttachment.findFirst({
  where: { id, userId },
  select: { id: true, uploadId: true, semester: true, subjectMain: true, kind: true, name: true, gen: true, runId: true, focusOn: true, mapping: true, version: true },
});
const OPEN_RUN = ["queued", "running", "parked"];
const runOf = (userId: string, runId: string | null) =>
  (runId ? prisma.conceptRun.findFirst({ where: { id: runId, userId }, select: { status: true, periodKey: true } }) : Promise.resolve(null));

/**
 * The state of an attachment's mapping (spec §2.13): its current generation's mapping recorded and complete — every pass
 * settled, or its run open no more → ready; else the run of `attach:<id>:<gen>` queued or running → mapping, parked for
 * free calls → waiting; anything else (both passes failed, a reply that recorded nothing, no run of this generation) →
 * failed.
 */
export function attachStatusOf(a: { id: string; gen: number; mapping: string }, run: { status: string; periodKey: string | null } | null): AttachStatus {
  const own = run && run.periodKey === attachPeriodKey(a.id, a.gen) ? run.status : null;
  const m = mappingOf(a.mapping);
  if (m?.gen === a.gen && (mappingComplete(m) || !own || !OPEN_RUN.includes(own))) return "ready";
  return own === "queued" || own === "running" ? "mapping" : own === "parked" ? "waiting" : "failed";
}

/** An action's answer: done (`started`: a run took new work, the route kicks the drain), or why not — not his (404), or
 *  not in this state (409: a mapping still open, nothing to retry, a write that kept losing its compare-and-set). */
export type AttachActionResult = { ok: true; started: boolean } | { ok: false; status: 404 | 409; error: "not_found" | "state" };
const NOT_FOUND = { ok: false, status: 404, error: "not_found" } as const;
const STATE = { ok: false, status: 409, error: "state" } as const;

/** The first topic lecture of an attachment's upload (oldest first): the lecture whose section shows it. */
export async function attachLectureOf(userId: string, attachmentId: string): Promise<string | null> {
  const a = await prisma.conceptAttachment.findFirst({ where: { id: attachmentId, userId }, select: { uploadId: true } });
  if (!a) return null;
  const l = await prisma.conceptLecture.findFirst({ where: { userId, uploadId: a.uploadId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  return l?.id ?? null;
}

/** „Fokus an“ / „Fokus aus“ (spec §2.12): his switch by compare-and-set on `version`, then the module's focus written
 *  (`concept-focus-store.ts › applyFocus`) — off gives every row back what it had before, his answers stay. */
export async function setAttachFocus(userId: string, id: string, on: boolean, now: Date = new Date()): Promise<AttachActionResult> {
  for (let i = 0; i < CAS_ATTEMPTS; i++) {
    const a = await readOwn(userId, id);
    if (!a) return NOT_FOUND;
    if (a.focusOn !== on && !(await prisma.conceptAttachment.updateMany({ where: { id, userId, version: a.version }, data: { focusOn: on, version: { increment: 1 } } })).count) continue;
    await applyFocus(userId, moduleOf(a), now);
    return { ok: true, started: false };
  }
  return STATE;
}

/** Names the run of generation `gen` on the attachment, compare-and-set on `version` (a miss re-reads; gone or re-mapped
 *  meanwhile: nothing). */
async function nameRun(userId: string, id: string, gen: number, runId: string): Promise<void> {
  for (let i = 0; i < CAS_ATTEMPTS; i++) {
    const a = await prisma.conceptAttachment.findFirst({ where: { id, userId, gen }, select: { version: true } });
    if (!a) return;
    const res = await prisma.conceptAttachment.updateMany({ where: { id, userId, gen, version: a.version }, data: { runId, version: { increment: 1 } } });
    if (res.count) return;
  }
}

/**
 * „Neu zuordnen“ (spec §2.12 „Remap“): refused while the current run is open; else the generation moves on by
 * compare-and-set, its run `attach:<id>:<gen+1>` is made with its one task, and the run is named on the row. The old
 * mapping stays active until the new one is recorded; a late reply of the old generation writes nothing.
 */
export async function remapAttach(userId: string, id: string, language: "german" | "english", now: Date = new Date()): Promise<AttachActionResult> {
  const a = await readOwn(userId, id);
  if (!a) return NOT_FOUND;
  const kind = kindOf(a.kind);
  const run = await runOf(userId, a.runId);
  if (!kind || (run && OPEN_RUN.includes(run.status))) return STATE;
  const gen = a.gen + 1;
  const moved = await prisma.conceptAttachment.updateMany({ where: { id, userId, gen: a.gen, version: a.version }, data: { gen, version: { increment: 1 } } });
  if (!moved.count) return STATE;
  const { run: next } = await mappingRun({ userId, id, kind, name: a.name, subjectMain: a.subjectMain }, gen, language, now);
  await nameRun(userId, id, gen, next.id);
  return { ok: true, started: true };
}

/** „Nochmal versuchen“ (spec §2.12 „Retry“): only a failed mapping of the current generation — its run resumed
 *  (`concept-team-runs.ts › resumeRun`, the cap raised once); started when a task revived, else 409. */
export async function retryAttach(userId: string, id: string, now: Date = new Date()): Promise<AttachActionResult> {
  const a = await readOwn(userId, id);
  if (!a) return NOT_FOUND;
  const run = await runOf(userId, a.runId);
  if (!a.runId || run?.periodKey !== attachPeriodKey(id, a.gen) || attachStatusOf(a, run) !== "failed") return STATE;
  const res = await resumeRun(a.runId, now);
  return res && res.revived > 0 ? { ok: true, started: true } : STATE;
}

/**
 * „Entfernen“ (spec §2.12 „Remove“): his switch off by compare-and-set first, the open run stopped, the module's focus
 * written without it, then the row deleted. Throws after the switch leave the attachment kept and off (the route's 500;
 * its card says so, the night's focus acts without it, it still counts to the cap); his next „Entfernen“ deletes it —
 * every step is idempotent. `focus` is the focus writer (suites inject).
 */
export async function detachAttach(userId: string, id: string, now: Date = new Date(), focus: typeof applyFocus = applyFocus): Promise<AttachActionResult> {
  let off: NonNullable<Awaited<ReturnType<typeof readOwn>>> | null = null;
  for (let i = 0; i < CAS_ATTEMPTS && !off; i++) {
    const a = await readOwn(userId, id);
    if (!a) return NOT_FOUND;
    if (!a.focusOn || (await prisma.conceptAttachment.updateMany({ where: { id, userId, version: a.version }, data: { focusOn: false, version: { increment: 1 } } })).count) off = a;
  }
  if (!off) return STATE;
  const run = await runOf(userId, off.runId);
  if (off.runId && run && OPEN_RUN.includes(run.status)) await cancelRunTasks(off.runId, now);
  await focus(userId, moduleOf(off), now);
  await prisma.conceptAttachment.deleteMany({ where: { id, userId } });
  return { ok: true, started: false };
}
