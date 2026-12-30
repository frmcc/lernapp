// A seminar of the whole module, the request half (owner, 2026-11-05: „upload a seminar tagged as seminar in the upload menu
// for a module“; docs/concepts-attach.md › "Seminare eines Moduls"): what runs inside POST /api/concepts/seminar before the
// route kicks the drain. In the quiz domain for the page intake and the Uni-Portal fetch, as a lecture's attached file
// (`concept-team-attach.ts`). No model call, no transaction.
/*
 * Every refusal comes before any write, in this order, each a sentence of `concept-attach-view.ts › ATTACH_TEXT` in the
 * request's language: 400 the form → 409 no team lecture in the module → 409 every one of them still builds → 409 sixteen
 * seminars → the file half shared with a lecture's file (`concept-team-attach.ts › readAttachFile`: 403 the portal grant,
 * 404 / 415 / 502 the portal, 413 over 25 MB, 415 / 422 the page intake, 413 more than 40 pages) → 422 a lecture file of the
 * module → 409 the same seminar again. Then `concept-attach-store.ts › createAttachment` makes the row (`scope` "module",
 * kind seminar, `concept-attach.ts › moduleAttachKey` as its upload) and its run of two calls; no memory row is touched
 * before a mapping is verified. The cap is a count before the insert (no lock, no transaction: two posted at once can make
 * a seventeenth, as a lecture's fifth file).
 */
import { prisma } from "@/lib/db";
import { ATTACH_PER_MODULE_MAX, ATTACH_PER_UPLOAD_MAX, moduleAttachKey } from "@/lib/concepts/concept-attach";
import { createDeckAttachment } from "@/lib/concepts/concept-attach-deck";
import { readyUploadsOf, seminarLectures } from "@/lib/concepts/concept-attach-module";
import { createAttachment, type NewAttachment } from "@/lib/concepts/concept-attach-store";
import { attachText } from "@/lib/concepts/concept-attach-view";
import {
  attachLanguage, attachPagesFrom, attachRefusal, readAttachFile, type AttachRefusal, type PrepareAttachOptions,
} from "@/lib/quiz/concept-team-attach";

type Module = { semester: number; subjectMain: string };
/** A subject name as a lecture stores it (`concept-team-sheet.ts`' rule: trimmed, at most this long). */
const SUBJECT_MAX = 200;

/** The module a form or a URL names: a semester of one or two digits and a subject of 1–200 characters, else null. */
export function seminarModuleOf(semester: unknown, subjectMain: unknown): Module | null {
  const sem = typeof semester === "string" ? semester.trim() : "";
  const subject = typeof subjectMain === "string" ? subjectMain.trim() : "";
  return /^\d{1,2}$/.test(sem) && subject.length > 0 && subject.length <= SUBJECT_MAX ? { semester: Number(sem), subjectMain: subject } : null;
}

/** The form of POST /api/concepts/seminar: the module and exactly one of a non-empty `file` or a portal `uniDid`. */
export interface SeminarForm { module: Module; file: File | null; uniDid: string | null; language: "german" | "english" }

/** The form read; null when a field is missing or malformed, or when it names both a file and a portal file, or neither. */
export function readSeminarForm(form: FormData | null): SeminarForm | null {
  if (!form) return null;
  const mod = seminarModuleOf(form.get("semester"), form.get("subjectMain"));
  const files = form.getAll("file");
  const first = files[0];
  const file = files.length === 1 && first !== undefined && typeof first !== "string" && first.size > 0 ? first : null;
  const raw = form.get("uniDid"), did = typeof raw === "string" ? raw.trim() : "";
  const uniDid = /^\d{1,12}$/.test(did) ? did : null;
  if (!mod || (files.length > 0) === (did !== "") || (files.length > 0 && !file) || (did !== "" && !uniDid)) return null;
  return { module: mod, file, uniDid, language: attachLanguage(form) };
}

/** A checked seminar ready to map onto its module. */
export type PreparedSeminar = { ok: true; module: Module; attachment: NewAttachment };

/** Every refusal before any write, in the order of the header; reads only. Throws only for an unexpected failure (the
 *  route's 500). */
export async function prepareSeminar(userId: string, form: FormData | null, o: PrepareAttachOptions): Promise<AttachRefusal | PreparedSeminar> {
  const lang = attachLanguage(form);
  const f = readSeminarForm(form);
  if (!f) return attachRefusal(400, "seminarForm", lang);
  const lectures = await seminarLectures(userId, f.module);
  if (!lectures.length) return attachRefusal(409, "seminarNoLecture", lang);
  const uploads = readyUploadsOf(lectures);
  if (!uploads.length) return attachRefusal(409, "seminarBuilding", lang);
  const key = moduleAttachKey(f.module);
  if ((await prisma.conceptAttachment.count({ where: { userId, uploadId: key } })) >= ATTACH_PER_MODULE_MAX) return attachRefusal(409, "seminarFull", lang);

  const read = await readAttachFile(userId, f, lang, o);
  if (!read.ok) return read;
  const { src } = read;
  const all = [...new Set(lectures.map((l) => l.uploadId))];
  if (await prisma.conceptSource.count({ where: { userId, uploadId: { in: all }, sha256: src.sha256 } })) return attachRefusal(422, "seminarLecture", lang);
  if (await prisma.conceptAttachment.count({ where: { userId, uploadId: key, sha256: src.sha256 } })) return attachRefusal(409, "seminarDuplicate", lang);
  return {
    ok: true, module: f.module,
    attachment: {
      userId, uploadId: key, scope: "module", semester: f.module.semester, subjectMain: f.module.subjectMain, kind: "seminar", name: src.name,
      format: src.extract.format, sha256: src.sha256, uniDid: f.uniDid, pageCount: src.extract.pageCount, language: lang, pages: attachPagesFrom(src),
    },
  };
}

/** A seminar uploaded: its module, the row and its run (the route kicks the drain). */
export type StartedSeminar = { ok: true; module: Module; id: string; runId: string };

/** POST /api/concepts/seminar's work: `prepareSeminar`, then `createAttachment` (the same seminar racing in twice: 409). */
export async function startSeminar(userId: string, form: FormData | null, o: PrepareAttachOptions, now: Date = new Date()): Promise<AttachRefusal | StartedSeminar> {
  const prep = await prepareSeminar(userId, form, o);
  if (!prep.ok) return prep;
  const made = await createAttachment(prep.attachment, now);
  if (!made.ok) return { ok: false, status: 409, error: attachText("seminarDuplicate", prep.attachment.language) };
  return { ok: true, module: prep.module, id: made.id, runId: made.runId };
}

/** „Prüffragen der Folien nachlesen“ for a whole module: how many of its uploads a read was started for, how many were
 *  left as they are (read already, four files attached, no page of text). */
export type StartedDecks = { ok: true; module: Module; started: number; skipped: number };

/**
 * POST /api/concepts/seminar with `deck=1` and no file (owner, 2026-11-17; `src/lib/concepts/concept-attach-deck.ts`):
 * every ready team lecture of the module has its own check questions read again — one row and one run per upload
 * (`createDeckAttachment`: three calls each, queued like any attach run), never a call per question. 400 the module,
 * 409 no team lecture, 409 every one still building; an upload read already, full or without text is skipped.
 */
export async function startDeckAttachModule(userId: string, form: FormData | null, now: Date = new Date()): Promise<AttachRefusal | StartedDecks> {
  const lang = attachLanguage(form);
  const mod = form ? seminarModuleOf(form.get("semester"), form.get("subjectMain")) : null;
  if (!mod) return attachRefusal(400, "form", lang);
  const lectures = await seminarLectures(userId, mod);
  if (!lectures.length) return attachRefusal(409, "seminarNoLecture", lang);
  const uploads = readyUploadsOf(lectures);
  if (!uploads.length) return attachRefusal(409, "seminarBuilding", lang);
  let started = 0;
  for (const uploadId of uploads) {
    if ((await prisma.conceptAttachment.count({ where: { userId, uploadId } })) >= ATTACH_PER_UPLOAD_MAX) continue;
    if ((await createDeckAttachment({ userId, uploadId, semester: mod.semester, subjectMain: mod.subjectMain, language: lang }, now)).ok) started++;
  }
  return { ok: true, module: mod, started, skipped: uploads.length - started };
}
