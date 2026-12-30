// The seminars of one module (owner, 2026-11-05; docs/concepts-attach.md › "Seminare eines Moduls"): what the module's
// seminar section reads (`GET /api/concepts/seminar`) — in the upload menu's „Seminar“ and the Bibliothek's module card.
// Reads only, zero model calls, every query scoped by userId, IN lists flat.
/*
 * As a lecture's section (`concept-attach-queries.ts › attachView`) the view never carries a seminar's pages, its raw mapping,
 * a solution page, a hash or a run's summary; its cards come from the same builder (`› attachItemsOf`). A module seminar has no
 * lecture, no topics, no background and so no exam line; its focus is the foreground of the module's active seminars and
 * how many of those concepts the focus newly scheduled. „Neu zuordnen“ is offered when a ready team lecture's upload is
 * missing from a mapping (a lecture built after it). The actions: `concept-attach-store.ts`, by the attachment's id.
 */
import { prisma } from "@/lib/db";
import { ATTACH_PER_MODULE_MAX, moduleAttachKey } from "@/lib/concepts/concept-attach";
import { readyUploadsOf, seminarLectures } from "@/lib/concepts/concept-attach-module";
import { attachItemsOf, uniOptionsFor, type AttachViewOptions } from "@/lib/concepts/concept-attach-queries";
import { ATTACH_POLL_MS, type AttachConceptView, type AttachUniView, type SeminarView } from "@/lib/concepts/concept-attach-view";
import { focusPlan, foregroundOf, isActiveAttachment } from "@/lib/concepts/concept-focus-plan";
import { readFocusInputs } from "@/lib/concepts/concept-focus-store";
import { berlinParts } from "@/lib/uni/uni-schedule";

type Module = { semester: number; subjectMain: string };
const COLLATOR = new Intl.Collator("de", { sensitivity: "base", numeric: true });
const byName = (a: AttachConceptView, b: AttachConceptView) => COLLATOR.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** The portal list of a seminar's form: the seminars first, then the other files in shelf order. */
const seminarsFirst = (i: AttachUniView): number => (i.kind === "seminar" ? 0 : 1);
const NO_FOCUS = { fg: [], bg: [], lifted: 0, kernWithout: [], kernSuggest: [] };

/**
 * The module's seminar section: how many of its team lectures are ready (a mapping lists them) and still building, every
 * module seminar with its status, verified questions (concepts as survivors by name, slides as page links), remap offer,
 * guard and `othersOn`; the foreground of its active seminars with how many of those concepts have a row the focus lifted
 * or added (`lifted`); with `uni` the module's portal files, seminars first. A module without a team lecture answers its
 * counts as 0 and no seminar (the form then says why it waits). Never null: every query is his.
 */
export async function seminarView(userId: string, mod: Module, o: AttachViewOptions): Promise<SeminarView> {
  const now = o.now ?? new Date();
  const lectures = await seminarLectures(userId, mod);
  const ready = lectures.filter((l) => l.ready);
  const base = {
    scope: "module" as const, semester: mod.semester, subjectMain: mod.subjectMain, uniPortal: o.uniPortal, max: ATTACH_PER_MODULE_MAX,
    lectures: ready.length, building: lectures.length - ready.length,
  };
  const code = o.uni && o.uniPortal && lectures.length
    ? (await prisma.conceptLecture.findFirst({ where: { userId, id: lectures[lectures.length - 1].id }, select: { moduleCode: true } }))?.moduleCode ?? "" : "";
  const uni = o.uni && o.uniPortal ? { uni: await uniOptionsFor(userId, { moduleCode: code, subjectMain: mod.subjectMain }, berlinParts(now).dayKey, seminarsFirst) } : {};
  const rows = await prisma.conceptAttachment.findMany({
    where: { userId, uploadId: moduleAttachKey(mod), scope: "module" },
    select: { id: true, kind: true, name: true, focusOn: true, mapping: true, gen: true, runId: true, scope: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  if (!rows.length) return { ...base, pollMs: null, attachments: [], focus: NO_FOCUS, ...uni };
  const runIds = rows.flatMap((r) => (r.runId ? [r.runId] : []));
  const [runs, all] = await Promise.all([
    runIds.length ? prisma.conceptRun.findMany({ where: { userId, id: { in: runIds } }, select: { id: true, status: true, periodKey: true } }) : [],
    prisma.conceptLecture.findMany({ where: { userId, ...mod }, select: { id: true, uploadId: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);
  const inputs = await readFocusInputs(userId, mod);
  const plan = focusPlan(inputs);
  const uploads = readyUploadsOf(lectures);
  const attachments = await attachItemsOf(userId, rows, runs, all, inputs, plan, (m) => uploads.some((u) => !m.uploads.includes(u)));
  const mine = inputs.attachments.filter((a) => a.scope === "module" && isActiveAttachment(a, inputs));
  const fgIds = new Set(mine.flatMap((a) => [...foregroundOf(a, inputs)]));
  const fg = [...fgIds].flatMap((id) => { const c = inputs.concepts.get(id); return c ? [{ id: c.id, name: c.name }] : []; }).sort(byName);
  const lifted = fgIds.size ? new Set((await prisma.conceptMemory.findMany({
    where: { userId, ...mod, focus: { in: ["up", "add"] }, sweepOnly: false }, select: { conceptId: true },
  })).map((r) => r.conceptId).filter((id) => fgIds.has(id))).size : 0;
  return {
    ...base, pollMs: attachments.some((a) => a.status === "mapping" || a.status === "waiting") ? ATTACH_POLL_MS : null,
    attachments, focus: { ...NO_FOCUS, fg, lifted }, ...uni,
  };
}

/** Whether an attachment of his is a module seminar (null: none of his): the two [id] routes act only on their own scope. */
export async function attachScopeOf(userId: string, id: string): Promise<{ module: Module | null } | null> {
  const a = await prisma.conceptAttachment.findFirst({ where: { id, userId }, select: { scope: true, semester: true, subjectMain: true } });
  if (!a) return null;
  return { module: a.scope === "module" ? { semester: a.semester, subjectMain: a.subjectMain } : null };
}
