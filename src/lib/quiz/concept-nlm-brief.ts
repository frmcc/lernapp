// The NotebookLM side of one Konzept notebook (owner, 2026-10-28): the video brief of a T1 concept (videoBriefFor, from
// the prompt pair `nlm_concept_video`; briefInputOf, pageSpan, cardGist) and the lecture files a notebook gets
// (lectureFilesFor). In the quiz domain because only quiz may read src/lib/prompts. No model call, no write.
/*
 * The brief is code-filled, never written by a model: the owner's wording ("explain ONLY this concept, as memorably as
 * possible") plus the concept's name, lecture, module, pages and gist. A line whose placeholder has no value is dropped
 * (an inline "(…)" holding it is cut instead), and the style line is rewritten to the style actually requested
 * (`nlm-artifact-options.ts › alignStyleLine`), so the brief never names Whiteboard while the API asks for Watercolor.
 */
import { prisma } from "@/lib/db";
import { k1Of } from "@/lib/concepts/concept-knowledge-store";
import { alignStyleLine, type VideoStyleName } from "@/lib/notebooklm/nlm-artifact-options";
import { quizPromptsFor } from "@/lib/prompts/quiz-prompts";

export interface VideoBriefInput { concept: string; lecture: string; module: string; pages: string | null; gist: string | null }

/** The gist cap: one or two sentences — the brief says what the concept is about, the video does the rest. */
const GIST_MAX = 280;

const oneLine = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/** "12" or "12–15" from a concept's located pages; null when they are unknown. */
export function pageSpan(pageFrom: number | null, pageTo: number | null): string | null {
  if (pageFrom == null || pageFrom < 1) return null;
  const to = pageTo ?? pageFrom;
  const lo = Math.min(pageFrom, to);
  const hi = Math.max(pageFrom, to);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

/** The legacy card's `definition` (`Concept.card`, the v1 shape `concept-typed-card.ts › legacyCardOf` writes), on
 *  one line and cut to GIST_MAX at a word; null when the card has none or does not parse. */
export function cardGist(card: string | null | undefined): string | null {
  let definition = "";
  try {
    const raw = card ? (JSON.parse(card) as { definition?: unknown }) : null;
    definition = typeof raw?.definition === "string" ? oneLine(raw.definition) : "";
  } catch {
    return null;
  }
  if (!definition) return null;
  if (definition.length <= GIST_MAX) return definition;
  const cut = definition.slice(0, GIST_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > GIST_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s;,.:–-]+$/, "")}…`;
}

/** The brief's values from a Concept row and its lecture; the module is the lecture's code, else its Exam key. */
export function briefInputOf(
  concept: { name: string; pageFrom: number | null; pageTo: number | null; card: string | null },
  lecture: { title: string; moduleCode: string; subjectMain: string },
): VideoBriefInput {
  return {
    concept: concept.name,
    lecture: lecture.title,
    module: lecture.moduleCode || lecture.subjectMain,
    pages: pageSpan(concept.pageFrom, concept.pageTo),
    gist: cardGist(concept.card),
  };
}

/**
 * The Video Overview instructions for one T1 concept: the language's half of `nlm_concept_video` ("english" → EN,
 * anything else DE), the placeholders filled in one pass (a value is never re-read as a placeholder), every line whose
 * placeholder resolved empty dropped — an inline "({{X}})" is cut instead — and the style line aligned to `style`.
 */
export function videoBriefFor(c: VideoBriefInput, language: string | undefined, style: VideoStyleName): string {
  const values: Record<string, string> = {
    CONCEPT: oneLine(c.concept), LECTURE: oneLine(c.lecture), MODULE: oneLine(c.module),
    PAGES: oneLine(c.pages), GIST: oneLine(c.gist),
  };
  const template = quizPromptsFor(language ?? "german").nlm_concept_video;
  const lines: string[] = [];
  for (let line of template.split("\n")) {
    for (const key of Object.keys(values)) {
      if (values[key] || !line.includes(`{{${key}}}`)) continue;
      line = line.replace(new RegExp(`\\s*\\(\\{\\{${key}\\}\\}\\)`, "g"), "");
    }
    const empty = [...line.matchAll(/\{\{([A-Z]+)\}\}/g)].some((m) => !values[m[1]]);
    if (empty) continue;
    lines.push(line.replace(/\{\{([A-Z]+)\}\}/g, (_m, key: string) => values[key] ?? ""));
  }
  return alignStyleLine(lines.join("\n"), style, language);
}

export interface LectureFile { url: string; name: string; mimeType: string }

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const KNOWN_EXT = /\.(pdf|docx|doc|txt|md)$/i;

/** A file name the wrapper can type: it keeps only the extension, so a name without one gets .pdf / .docx / .txt. */
function withExtension(name: string, mimeType: string, format?: string): string {
  const base = name.trim() || "Vorlesung";
  if (KNOWN_EXT.test(base)) return base;
  const ext = format === "docx" || mimeType === DOCX_MIME ? ".docx" : mimeType.startsWith("text/") ? ".txt" : ".pdf";
  return `${base}${ext}`;
}

function fileNameOf(url: string): string {
  const last = url.split(/[?#]/)[0].split("/").pop() ?? "";
  try { return decodeURIComponent(last); } catch { return last; }
}

/** The legacy fallback: `sourceMaterialContent` = `{fileUrl, files: [{url, name, mimeType}], …}` (archiveMaterial). */
function archivedFiles(content: string | null): LectureFile[] {
  let raw: { fileUrl?: unknown; files?: unknown } = {};
  try { raw = content ? (JSON.parse(content) as typeof raw) : {}; } catch { return []; }
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const files = (Array.isArray(raw.files) ? raw.files : []).flatMap((f): LectureFile[] => {
    const x = f && typeof f === "object" ? (f as Record<string, unknown>) : {};
    const url = str(x.url);
    return url ? [{ url, name: withExtension(str(x.name) || fileNameOf(url), str(x.mimeType)), mimeType: str(x.mimeType) }] : [];
  });
  const fileUrl = str(raw.fileUrl);
  if (!files.length && fileUrl) files.push({ url: fileUrl, name: withExtension(fileNameOf(fileUrl), ""), mimeType: "" });
  return files;
}

/**
 * The files a lecture's notebook gets: the upload's `ConceptSource` rows of kind "lecture" with an archive, by
 * ordinal — only the concept's own file when `handle` names a unit whose K1 `sourceId` is one of them — else the
 * archived JSON of the lecture row (lectures from before the knowledge store).
 */
export async function lectureFilesFor(
  lecture: { userId: string; uploadId: string; coverage: string; sourceMaterialContent: string | null },
  handle?: string,
): Promise<LectureFile[]> {
  const rows = await prisma.conceptSource.findMany({
    where: { userId: lecture.userId, uploadId: lecture.uploadId, kind: "lecture", archiveUrl: { not: null } },
    orderBy: { ordinal: "asc" },
    select: { id: true, name: true, mimeType: true, format: true, archiveUrl: true },
  });
  if (!rows.length) return archivedFiles(lecture.sourceMaterialContent);
  const own = handle ? k1Of(lecture.coverage).units[handle]?.sourceId : undefined;
  const picked = own && rows.some((r) => r.id === own) ? rows.filter((r) => r.id === own) : rows;
  return picked.map((r) => ({ url: r.archiveUrl as string, name: withExtension(r.name, r.mimeType, r.format), mimeType: r.mimeType }));
}
