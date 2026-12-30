/**
 * Which mirrored portal files can become a lecture module.
 *
 * Deliberately the SAME set the disk-upload path accepts (the `accept` list on
 * the file input and the dashboard's `src/lib/quiz/upload-contract.ts › isSupportedUpload`) — offering a
 * format from the portal that a dropped file of the same kind would be
 * rejected for is a promise the generator cannot keep. The archive also holds
 * .doc and .pptx; those stay out until the upload path takes them too.
 *
 * No server imports here on purpose: both the client picker and the
 * server-side fetch helper read this list, so it can only ever have one value.
 */
export const QUIZABLE_MATERIAL_TYPES = ["PDF", "DOCX", "XLSX", "CSV", "TXT"] as const;

export function isQuizableMaterial(fileType: string | null | undefined): boolean {
  return (QUIZABLE_MATERIAL_TYPES as readonly string[]).includes((fileType ?? "").toUpperCase());
}

/**
 * Which portal files the download route (`src/app/api/uni/file/route.ts`)
 * lets the browser show in the tab: types no browser runs script from.
 *
 * The bytes and their Content-Type are TraiNex's — whatever a lecturer put in
 * the archive or a sender attached to a mail — yet the route serves them on
 * the app's own origin, where an HTML or SVG file's script would run with the
 * student's session. So everything else (HTML, SVG, XML, Office, no type at
 * all) downloads as octet-stream; nosniff stops the browser guessing past the
 * type, and the sandbox CSP keeps even a mislabelled file scriptless. A PDF
 * gets no CSP: its viewer runs nothing on the origin, and a sandbox can keep
 * the browser's PDF viewer (a plugin to Chrome) from loading at all.
 */
export const INLINE_MEDIA_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", "text/plain"] as const;
/** Old names servers still send for the same safe types. */
const TYPE_ALIASES: Record<string, string> = { "image/jpg": "image/jpeg", "image/pjpeg": "image/jpeg", "application/x-pdf": "application/pdf" };

export function materialFileHeaders(filename: string, contentType: string): Record<string, string> {
  const raw = contentType.split(";")[0].trim().toLowerCase();
  const bare = TYPE_ALIASES[raw] ?? raw;
  // TraiNex labels some PDFs octet-stream (or nothing): the name decides.
  const type = (!bare || bare.includes("octet-stream")) && /\.pdf$/i.test(filename) ? "application/pdf" : bare;
  const inline = (INLINE_MEDIA_TYPES as readonly string[]).includes(type);
  const charset = type === "text/plain" ? /;\s*charset="?([\w.:-]+)"?/i.exec(contentType)?.[1] : undefined;
  // RFC 5987 pair — headers are ByteStrings, so the plain filename must be
  // ASCII while filename* carries the real one (api/library/reading's trap).
  const asciiName = filename.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") || "datei";
  const utf8Name = encodeURIComponent(filename).replace(/['()]/g, (c) => "%" + c.charCodeAt(0).toString(16));
  return {
    "Content-Type": !inline ? "application/octet-stream" : charset ? `${type}; charset=${charset}` : type,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
    "X-Content-Type-Options": "nosniff",
    // style-src keeps the browser's own picture and text viewers laid out.
    ...(type === "application/pdf" ? {} : { "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'" }),
    // Per-user content — never cache in a shared/CDN layer.
    "Cache-Control": "private, no-store",
  };
}
