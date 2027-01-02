// A step's request as the Codex CLI takes it: one text and a row of pictures. Codex reads no PDF, so every page goes as a
// picture with its text layer beside it (poppler: pdfinfo, pdftoppm, pdftotext). Suites: codex, uni (the shared half).
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { CodexGenerationError } from "./codex-errors";
import { EXT_BY_MIME, baseMime, type GeminiCliPayload } from "./gemini-cli-payload";
import type { CodexRequest } from "./codex-process";

/** More pages than any step sends (a reader's part: `src/lib/concepts/concept-team-dag.ts › READER_PAGES`). Above it a
 *  request is refused: half-read material would look like a finished reading. */
export const CODEX_MAX_PAGES = 100;
/** The long edge of a page picture in pixels: small print and formulas stay readable. */
const PAGE_PX = 1600;
const POPPLER_TIMEOUT_MS = 4 * 60_000;
/** A page's text layer is at most this long in the prompt. */
const PAGE_TEXT_MAX = 12_000;

const poppler = (tool: string, args: string[]): Promise<string> => new Promise((resolve, reject) => {
  execFile(tool, args, { timeout: POPPLER_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (!err) { resolve(stdout); return; }
    const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
    reject(new CodexGenerationError("request", `Codex: not CLI-servable (${missing ? `${tool} is not installed on this server` : `the PDF could not be opened: ${stderr.trim().split("\n").pop()?.slice(0, 160) || "no reason given"}`})`));
  });
});

/** A PDF's pages as pictures, in page order, and the text layer of each. */
async function pdfPages(file: string, dir: string): Promise<{ images: string[]; texts: string[] }> {
  const count = Number(/^Pages:\s+(\d+)/m.exec(await poppler("pdfinfo", [file]))?.[1] ?? 0);
  if (!count || count > CODEX_MAX_PAGES) throw new CodexGenerationError("request", `Codex: not CLI-servable (a PDF of ${count} pages, at most ${CODEX_MAX_PAGES} are read)`);
  const stem = path.basename(file, ".pdf");
  const [layer] = await Promise.all([
    poppler("pdftotext", ["-layout", file, "-"]),
    poppler("pdftoppm", ["-jpeg", "-jpegopt", "quality=82", "-scale-to", String(PAGE_PX), file, path.join(dir, `${stem}-page`)]),
  ]);
  const number = (name: string) => Number(/-page-(\d+)\.jpg$/.exec(name)?.[1] ?? 0);
  const images = (await fs.readdir(dir)).filter((n) => n.startsWith(`${stem}-page-`)).sort((a, b) => number(a) - number(b)).map((n) => path.join(dir, n));
  if (images.length !== count) throw new CodexGenerationError("request", `Codex: not CLI-servable (only ${images.length} of ${count} PDF pages could be drawn)`);
  const texts = layer.split("\f").slice(0, count).map((t) => t.trimEnd().slice(0, PAGE_TEXT_MAX));
  return { images, texts };
}

/**
 * Writes the attachments of a translated request (gemini-cli-payload.ts › toGeminiCliPayload) into `dir` and puts each
 * one's pictures, by number, where its marker „[Attached file: att-1.pdf]“ stands: the caption beside it still fits.
 */
export async function toCodexRequest(payload: GeminiCliPayload, dir: string): Promise<CodexRequest> {
  const images: string[] = [];
  let prompt = payload.prompt;
  for (const [i, a] of payload.attachments.entries()) {
    const mime = baseMime(a.mimeType), name = `att-${i + 1}${EXT_BY_MIME[mime] ?? ".bin"}`, file = path.join(dir, name);
    await fs.writeFile(file, Buffer.from(a.data, "base64"));
    let said: string;
    if (mime === "application/pdf") {
      const pages = await pdfPages(file, dir);
      if (images.length + pages.images.length > CODEX_MAX_PAGES) throw new CodexGenerationError("request", `Codex: not CLI-servable (more than ${CODEX_MAX_PAGES} pictures in one request)`);
      const first = images.length + 1;
      images.push(...pages.images);
      said = [
        `[Attached file: ${name}, ${pages.images.length} page(s). Page 1 is picture #${first}, the others follow in order. The picture is what counts; the text layer below it may be incomplete or jumbled.]`,
        ...pages.images.map((_, p) => `<page file="${name}" number="${p + 1}" picture="#${first + p}">\n${pages.texts[p] ?? ""}\n</page>`),
      ].join("\n");
    } else {
      images.push(file);
      said = `[Attached file: ${name}, picture #${images.length}]`;
    }
    const marker = `[Attached file: ${name}]`;
    // A function: „$&“ in a page's text is text, not a pattern.
    prompt = prompt.replace(marker, () => said);
  }
  return { instructions: payload.systemInstruction, prompt, images };
}
