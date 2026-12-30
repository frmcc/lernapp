// Kontrollfragen and seminar slides attached to a team lecture, the request half (owner, 2026-10-27;
// docs/concepts-team-upload.md › "Kontrollfragen und Seminare"): what runs inside POST /api/concepts/attach before the
// route kicks the drain. In the quiz domain for the page intake and the Uni-Portal fetch. No model call, no transaction.
/*
 * Every refusal comes before any write, in this order (spec §3 step 7), each a sentence of `concept-attach-view.ts ›
 * ATTACH_TEXT` in the request's language: 400 the form → 404 the lecture → 409 no team lecture → 409 its upload still
 * builds → 409 four files attached → 403 a portal file without the `uniPortal` grant → 404 no such portal file → 415 a
 * portal file neither PDF nor Word → 502 the portal failed (an empty body too) → 413 over 25 MB → 415 / 422 the page intake
 * (`concept-team-intake.ts › teamUploadIntake`; a 422 says the shared `concept-error-text.ts › SOURCE_REFUSAL_TEXT`) → 413
 * more than 40 pages → 422 the lecture's own file → 409 the same file again. Then `concept-attach-store.ts ›
 * createAttachment` makes the row and its mapping run; no memory row is touched before a mapping is verified. The file
 * rides in memory (base64; its `path` is only its name, the intake never reads it). The four-file cap is a count before the
 * insert: two files posted at the same moment can make a fifth (accepted, post-review L8 — no lock, no transaction).
 */
import { prisma } from "@/lib/db";
import { ATTACH_FILE_MAX_BYTES, ATTACH_PAGES_MAX, ATTACH_PER_UPLOAD_MAX } from "@/lib/concepts/concept-attach";
import { createDeckAttachment } from "@/lib/concepts/concept-attach-deck";
import { ATTACH_UNI_TYPES } from "@/lib/concepts/concept-attach-queries";
import { createAttachment, type NewAttachment } from "@/lib/concepts/concept-attach-store";
import { ATTACH_KINDS, attachText, type AttachKind, type AttachTextKey } from "@/lib/concepts/concept-attach-view";
import { TeamUploadRefusal, teamLanguage, teamUploadIntake, type TeamUploadSource } from "@/lib/quiz/concept-team-intake";
import type { QuizGenerationFile } from "@/lib/quiz/quiz-generator";
import { fetchUniMaterial, type UniFile } from "@/lib/uni/uni-material-fetch";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** A lecture or attachment id as a form or a URL carries it. */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** A topic lecture whose upload is in one of these build states takes no attachment yet. */
const BUILDING = ["building", "importing", "legacy"];

/** A well-formed lecture or attachment id, else null. */
export const attachIdOf = (raw: unknown): string | null => (typeof raw === "string" && ID_RE.test(raw) ? raw : null);

/** The language the form names (`language`), as the team reads it. */
export function attachLanguage(form: FormData | null): "german" | "english" {
  const raw = form?.get("language");
  return teamLanguage(typeof raw === "string" ? raw : null);
}

/** The form of POST /api/concepts/attach: the lecture, the kind, and exactly one of a non-empty `file` or a portal `uniDid`. */
export interface AttachForm { lectureId: string; kind: AttachKind; file: File | null; uniDid: string | null; language: "german" | "english" }

/** The form read; null when a field is missing or malformed, or when it names both a file and a portal file, or neither. */
export function readAttachForm(form: FormData | null): AttachForm | null {
  if (!form) return null;
  const str = (key: string) => { const v = form.get(key); return typeof v === "string" ? v.trim() : ""; };
  const lectureId = attachIdOf(str("lectureId"));
  const kind = ATTACH_KINDS.find((k) => k === str("kind")) ?? null;
  const files = form.getAll("file");
  const first = files[0];
  const file = files.length === 1 && first !== undefined && typeof first !== "string" && first.size > 0 ? first : null;
  const did = str("uniDid");
  const uniDid = /^\d{1,12}$/.test(did) ? did : null;
  if (!lectureId || !kind || (files.length > 0) === (did !== "") || (files.length > 0 && !file) || (did !== "" && !uniDid)) return null;
  return { lectureId, kind, file, uniDid, language: attachLanguage(form) };
}

/** Why a file is not attached: the route answers `status` with `{ error }`. */
export type AttachRefusal = { ok: false; status: 400 | 403 | 404 | 409 | 413 | 415 | 422 | 502; error: string };
/** A checked file ready to attach to the lecture's upload. */
export type PreparedAttach = { ok: true; lectureId: string; attachment: NewAttachment };
export interface PrepareAttachOptions {
  /** His `uniPortal` grant. */ uniPortal: boolean;
  /** Suites: the portal fetch (default `fetchUniMaterial`). */ fetchFile?: (userId: string, did: string) => Promise<UniFile>;
}

/** PDF or Word by the name's extension, else the type given. */
const mimeOf = (name: string, given: string) => (/\.docx$/i.test(name) ? DOCX_MIME : /\.pdf$/i.test(name) ? "application/pdf" : given);
/** A refusal in the request's language. */
export const attachRefusal = (status: AttachRefusal["status"], key: AttachTextKey, lang: "german" | "english"): AttachRefusal =>
  ({ ok: false, status, error: attachText(key, lang) });

/**
 * The file half of an attach request, a lecture's file and a module seminar alike (owner, 2026-11-05), in the header's
 * order from the portal's 403 to the 413 of more than 40 pages: the file read once — a portal file through `fetchFile`, an
 * upload from the form —, its pages through the team's page intake. Reads only; throws only for an unexpected failure.
 */
export async function readAttachFile(
  userId: string, f: { file: File | null; uniDid: string | null }, lang: "german" | "english", o: PrepareAttachOptions,
): Promise<AttachRefusal | { ok: true; src: TeamUploadSource }> {
  const refuse = (status: AttachRefusal["status"], key: AttachTextKey) => attachRefusal(status, key, lang);
  let file: QuizGenerationFile & { name: string };
  if (f.uniDid !== null) {
    if (!o.uniPortal) return refuse(403, "uniGrant");
    const material = await prisma.uniMaterial.findFirst({ where: { userId, did: f.uniDid, gone: false }, select: { fileType: true, linkUrl: true } });
    if (!material || material.linkUrl) return refuse(404, "uniGone");
    if (!ATTACH_UNI_TYPES.includes(material.fileType.toUpperCase())) return refuse(415, "format");
    let got: UniFile;
    try {
      got = await (o.fetchFile ?? fetchUniMaterial)(userId, f.uniDid);
    } catch (err) {
      console.error("[concepts/attach] Uni-Portal download failed:", err);
      return refuse(502, "uniDown");
    }
    if (got.buffer.length === 0) return refuse(502, "uniDown");   // an empty body (a pulled or broken portal file) is the portal failing
    if (got.buffer.length > ATTACH_FILE_MAX_BYTES) return refuse(413, "tooLarge");
    file = { name: got.filename, path: got.filename, mimeType: mimeOf(got.filename, got.contentType), base64: got.buffer.toString("base64") };
  } else {
    const upload = f.file as File;
    if (upload.size > ATTACH_FILE_MAX_BYTES) return refuse(413, "tooLarge");
    const name = upload.name || "Datei.pdf";
    file = { name, path: name, mimeType: upload.type || mimeOf(name, "application/pdf"), base64: Buffer.from(await upload.arrayBuffer()).toString("base64") };
  }

  let src: TeamUploadSource;
  try {
    const intake = await teamUploadIntake([file], "", lang);
    if (!intake.sources[0]) throw new Error(`the intake kept no source of ${file.name}`);
    src = intake.sources[0];
  } catch (err) {
    if (err instanceof TeamUploadRefusal) return err.status === 415 ? refuse(415, "format") : { ok: false, status: 422, error: err.text(lang) };
    throw err;
  }
  if (src.extract.pageCount > ATTACH_PAGES_MAX) return refuse(413, "pages");
  return { ok: true, src };
}

/** A checked file's pages as its row keeps them (`concept-attach-store.ts › AttachPage`). */
export const attachPagesFrom = (src: TeamUploadSource) =>
  src.extract.pages.map((p) => ({ page: p.page, title: p.title, text: p.text, tableText: p.tableText, textless: p.textless }));

/**
 * Every refusal before any write, in the order of the header; reads only. Throws only for an unexpected failure (the
 * route's 500). The file is read once: a portal file through `fetchFile`, an upload from the form; its pages through the
 * team's page intake, kept on the attachment (`concept-attach-store.ts › AttachPage`).
 */
export async function prepareAttach(userId: string, form: FormData | null, o: PrepareAttachOptions): Promise<AttachRefusal | PreparedAttach> {
  const lang = attachLanguage(form);
  const refuse = (status: AttachRefusal["status"], key: AttachTextKey): AttachRefusal => attachRefusal(status, key, lang);
  const f = readAttachForm(form);
  if (!f) return refuse(400, "form");
  const lecture = await prisma.conceptLecture.findFirst({
    where: { id: f.lectureId, userId }, select: { uploadId: true, semester: true, subjectMain: true, lane: true, kind: true },
  });
  if (!lecture) return { ok: false, status: 404, error: "Not found" };
  if (lecture.lane !== "team" || lecture.kind !== "lecture") return refuse(409, "notTeam");
  const topics = await prisma.conceptLecture.findMany({ where: { userId, uploadId: lecture.uploadId }, select: { buildState: true } });
  if (topics.some((l) => BUILDING.includes(l.buildState))) return refuse(409, "building");
  if ((await prisma.conceptAttachment.count({ where: { userId, uploadId: lecture.uploadId } })) >= ATTACH_PER_UPLOAD_MAX) return refuse(409, "full");

  const read = await readAttachFile(userId, f, lang, o);
  if (!read.ok) return read;
  const { src } = read;
  const same = { userId, uploadId: lecture.uploadId, sha256: src.sha256 };
  if (await prisma.conceptSource.count({ where: same })) return refuse(422, "lecture");
  if (await prisma.conceptAttachment.count({ where: same })) return refuse(409, "duplicate");
  return {
    ok: true, lectureId: f.lectureId,
    attachment: {
      userId, uploadId: lecture.uploadId, semester: lecture.semester, subjectMain: lecture.subjectMain, kind: f.kind, name: src.name,
      format: src.extract.format, sha256: src.sha256, uniDid: f.uniDid, pageCount: src.extract.pageCount, language: lang,
      pages: attachPagesFrom(src),
    },
  };
}

/** A file attached: the row, its run (the route kicks the drain) and the lecture whose section answers. */
export type StartedAttach = { ok: true; lectureId: string; id: string; runId: string };

/** POST /api/concepts/attach's work: `prepareAttach`, then `createAttachment` (the same file racing in twice: 409). */
/** Is the form „Prüffragen der Folien nachlesen“ (`deck=1`, no file)? */
export const isDeckForm = (form: FormData | null): boolean => form?.get("deck") === "1";

/**
 * POST /api/concepts/attach with `deck=1` (owner, 2026-11-17; `src/lib/concepts/concept-attach-deck.ts`): the lecture's own
 * check questions read again and mapped like an attached Kontrollfragen file — no file in the form. The lecture's refusals
 * as `prepareAttach`'s (400 the form, 404 not his, 409 no team lecture, still building, the upload's four files), then 409
 * when the deck was read already or the upload has no page of text. Reads, then the row and its run.
 */
export async function startDeckAttach(userId: string, form: FormData | null, now: Date = new Date()): Promise<AttachRefusal | StartedAttach> {
  const lang = attachLanguage(form);
  const refuse = (status: AttachRefusal["status"], key: AttachTextKey): AttachRefusal => attachRefusal(status, key, lang);
  const raw = form?.get("lectureId");
  const lectureId = attachIdOf(typeof raw === "string" ? raw.trim() : null);
  if (!lectureId) return refuse(400, "form");
  const lecture = await prisma.conceptLecture.findFirst({
    where: { id: lectureId, userId }, select: { uploadId: true, semester: true, subjectMain: true, lane: true, kind: true },
  });
  if (!lecture) return { ok: false, status: 404, error: "Not found" };
  if (lecture.lane !== "team" || lecture.kind !== "lecture") return refuse(409, "notTeam");
  const topics = await prisma.conceptLecture.findMany({ where: { userId, uploadId: lecture.uploadId }, select: { buildState: true } });
  if (topics.some((l) => BUILDING.includes(l.buildState))) return refuse(409, "building");
  if ((await prisma.conceptAttachment.count({ where: { userId, uploadId: lecture.uploadId } })) >= ATTACH_PER_UPLOAD_MAX) return refuse(409, "full");
  const made = await createDeckAttachment({ userId, uploadId: lecture.uploadId, semester: lecture.semester, subjectMain: lecture.subjectMain, language: lang }, now);
  if (!made.ok) return refuse(409, made.error === "duplicate" ? "deckDuplicate" : "deckNoPages");
  return { ok: true, lectureId, id: made.id, runId: made.runId };
}

export async function startAttach(userId: string, form: FormData | null, o: PrepareAttachOptions, now: Date = new Date()): Promise<AttachRefusal | StartedAttach> {
  const prep = await prepareAttach(userId, form, o);
  if (!prep.ok) return prep;
  const made = await createAttachment(prep.attachment, now);
  if (!made.ok) return { ok: false, status: 409, error: attachText("duplicate", prep.attachment.language) };
  return { ok: true, lectureId: prep.lectureId, id: made.id, runId: made.runId };
}
