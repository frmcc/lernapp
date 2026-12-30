// fetchUniMaterial: downloads ONE mirrored portal file, tenant-checked. Invariants: src/lib/uni/AGENTS.md.
import { prisma } from "@/lib/db";
import { TrainexError } from "./trainex";
import { dropCachedClient, trainexClientFor } from "./uni-sync";
import { isQuizableMaterial } from "./uni-material-types";

/**
 * Fetching ONE mirrored portal file, tenant-checked.
 *
 * Shared by the download route (/api/uni/file) and by quiz generation from
 * portal material (/api/quiz with `uniDids`), so both take the same path:
 * verify the did belongs to this user, then fetch it from the portal. A dead
 * cached session is retried once with a fresh login.
 *
 * SSRF stance: only TRAINEX_BASE-derived URLs are ever fetched, and the did is
 * validated numeric before it reaches a regex or a URL.
 */

export interface UniFile {
  did: string;
  /** Display title from the mirror — what the module gets named after. */
  title: string;
  /** The portal's own filename, or a derived one; always has an extension. */
  filename: string;
  buffer: Buffer;
  contentType: string;
}

export async function fetchUniMaterial(userId: string, did: string, opts: { forQuiz?: boolean } = {}): Promise<UniFile> {
  if (!/^\d{1,12}$/.test(did)) throw new TrainexError("parse", "Ungültige Datei-Kennung");
  const material = await prisma.uniMaterial.findFirst({
    where: { userId, did },
    select: { title: true, filename: true, fileType: true, linkUrl: true },
  });
  if (!material) throw new TrainexError("parse", "Unbekannte Datei");
  if (material.fileType === "LINK" || material.linkUrl) {
    throw new TrainexError("parse", `„${material.title}" ist ein Link, keine Datei`);
  }
  // Downloading any mirrored file is fine; feeding one to the generator is not
  // — the check lives here so a hand-written request cannot bypass the picker.
  if (opts.forQuiz && !isQuizableMaterial(material.fileType)) {
    throw new TrainexError("parse", `„${material.title}" hat ein Format, das die Quiz-Erstellung nicht lesen kann`);
  }

  const run = async () => {
    const client = await trainexClientFor(userId);
    const resolved = await client.resolveMaterialUrl(did);
    if (!resolved) throw new TrainexError("parse", "Die Datei ist im Portal nicht mehr verlinkt");
    return client.downloadBinary(resolved.url, resolved.referer);
  };

  let file: { buffer: Buffer; contentType: string };
  try {
    file = await run();
  } catch (err) {
    if (err instanceof TrainexError && err.code === "session") {
      dropCachedClient(userId);
      file = await run();
    } else {
      throw err;
    }
  }

  const ext = (material.fileType || "pdf").toLowerCase();
  const filename = material.filename || `${material.title.replace(/[^\p{L}\p{N} _-]/gu, "") || "Datei"}.${ext}`;
  // Parameters stripped: TraiNex answers "application/pdf;charset=UTF-8", and
  // downstream media-type checks (the Gemini CLI's attachment allow-list among
  // them) compare against the bare type.
  const bare = file.contentType.split(";")[0].trim().toLowerCase();
  const contentType = (!bare || /octet-stream/.test(bare)) && /\.pdf$/i.test(filename)
    ? "application/pdf"
    : bare || "application/octet-stream";
  return { did, title: material.title, filename, buffer: file.buffer, contentType };
}
