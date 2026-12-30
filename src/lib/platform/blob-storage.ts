// Storage for uploads and generated files (uploadFile, saveStream, downloadFile, objectSize, readObjectRange,
// deleteFile, deleteFolder, storageUrl): a folder on the server's own disk when STORAGE_DIR is set
// (scripts/vps-compose.yml), else the Google Cloud Storage bucket of GCS_BUCKET_NAME.
import { Storage } from "@google-cloud/storage";
import crypto from "crypto";
import { Transform, type Readable } from "stream";
import { pipeline } from "stream/promises";
import nodePath from "path";
import { fileURLToPath, pathToFileURL } from "url";

const getStorageClient = () => {
  const privateKey = process.env.GOOGLE_PRIVATE_KEY;
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;

  if (!privateKey || !clientEmail) {
    throw new Error("Missing GCP credentials: GOOGLE_PRIVATE_KEY or GOOGLE_SERVICE_ACCOUNT_EMAIL");
  }

  return new Storage({
    credentials: {
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    },
  });
};

const getBucketName = () => {
  const bucketName = process.env.GCS_BUCKET_NAME;
  if (!bucketName) {
    throw new Error("Missing GCS_BUCKET_NAME environment variable.");
  }
  return bucketName;
};

/**
 * The folder that holds the files when they are kept on disk, or null for the bucket.
 *  - STORAGE_DIR: the server's own disk, the production setting of this app (docs/flat-rate-server.md › "The files").
 *  - LOCAL_BLOB_DIR with ALLOW_LOCAL_FILE_URLS=1: DEV ONLY, for a local run and the suites; neither name is in
 *    deploy-gcp.sh › ENV_NAMES, so no deployment ever takes this path.
 */
function diskRoot(): string | null {
  if (process.env.STORAGE_DIR) return nodePath.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR);
  if (process.env.ALLOW_LOCAL_FILE_URLS === "1" && process.env.LOCAL_BLOB_DIR) return nodePath.resolve(/*turbopackIgnore: true*/ process.env.LOCAL_BLOB_DIR);
  return null;
}

/** The absolute file an object path names below `root`; throws when it would leave it. */
function diskTarget(root: string, objectPath: string): string {
  const target = nodePath.resolve(/*turbopackIgnore: true*/ root, objectPath);
  if (!target.startsWith(root + nodePath.sep)) throw new Error("An object path left the storage folder.");
  return target;
}

const urlPrefix = () => `https://storage.googleapis.com/${getBucketName()}/`;

/** Object path for a stored URL, or null if it's not in our bucket. */
function pathFromUrl(url: string): string | null {
  // Files on disk and no bucket configured: no URL can be one of ours in a bucket.
  if (diskRoot() && !process.env.GCS_BUCKET_NAME) return null;
  const prefix = urlPrefix();
  return url.startsWith(prefix) ? url.substring(prefix.length) : null;
}

/**
 * Uploads a file buffer or string to Google Cloud Storage as a PRIVATE object.
 *
 * SECURITY: objects used to be uploaded with `public: true` at predictable
 * per-user paths — every tenant's lecture PDFs and quizzes (with solutions)
 * were world-readable. All access now goes through the authenticated SDK
 * (`downloadFile`); nothing the app stores in GCS is meant to be fetched
 * directly by a browser.
 *
 * @returns The canonical storage URL (used as a stable identifier in the DB).
 */
/** Canonical URL an object at `path` gets when uploaded with `exact: true` —
 *  computable BEFORE the upload, which is what lets the library indexer use it
 *  as a stable lookup key (`@@unique([userId, fileUrl])`). */
export function storageUrl(path: string): string {
  const root = diskRoot();
  if (root) return pathToFileURL(diskTarget(root, path)).href;
  return `${urlPrefix()}${path}`;
}

export async function uploadFile(
  path: string,
  content: string | Buffer | Blob,
  contentType: string,
  opts: { exact?: boolean } = {}
): Promise<string> {
  // Unique suffix to prevent collisions — UNLESS the caller names the object
  // deterministically (`exact`). The library indexer names objects by content
  // hash, where the hash IS the collision guard and determinism is the point:
  // the stored URL must be recomputable for the skip-lookup, and a re-index
  // must overwrite the same object instead of littering orphans that nothing
  // references (the bug: the random suffix made every stored library fileUrl
  // name an object that did not exist).
  let finalPath = path;
  if (!opts.exact) {
    const uniqueId = crypto.randomBytes(4).toString("hex");
    const extensionIndex = path.lastIndexOf(".");
    if (extensionIndex !== -1) {
      finalPath = `${path.substring(0, extensionIndex)}-${uniqueId}${path.substring(extensionIndex)}`;
    } else {
      finalPath = `${path}-${uniqueId}`;
    }
  }

  let bufferContent: Buffer;
  if (content instanceof Blob) {
    bufferContent = Buffer.from(await content.arrayBuffer());
  } else if (typeof content === "string") {
    bufferContent = Buffer.from(content, "utf-8");
  } else {
    bufferContent = content;
  }

  const root = diskRoot();
  if (root) {
    const { mkdir, writeFile } = await import("fs/promises");
    const target = diskTarget(root, finalPath);
    await mkdir(nodePath.dirname(target), { recursive: true });
    await writeFile(target, bufferContent);
    return pathToFileURL(target).href;
  }

  const file = getStorageClient().bucket(getBucketName()).file(finalPath);
  await file.save(bufferContent, {
    contentType: contentType,
    metadata: {
      cacheControl: "private, max-age=0",
    },
  });

  return `${urlPrefix()}${finalPath}`;
}

/**
 * Streams a large object (a video) into storage at exactly `path`, never holding it in memory. PRIVATE like every
 * object; a file below the storage folder when files are kept on disk (as `uploadFile`). Returns its canonical
 * URL and its size. A stream that fails or is destroyed midway rejects: the bucket then holds no object (an upload
 * commits at its end) and the local part-file is removed.
 */
export async function saveStream(path: string, body: Readable, contentType: string): Promise<{ url: string; bytes: number }> {
  let bytes = 0;
  const count = new Transform({ transform(chunk: Buffer, _enc, done) { bytes += chunk.length; done(null, chunk); } });
  const root = diskRoot();
  if (root) {
    const { createWriteStream } = await import("fs");
    const { mkdir, rm } = await import("fs/promises");
    const target = diskTarget(root, path);
    await mkdir(nodePath.dirname(target), { recursive: true });
    try {
      await pipeline(body, count, createWriteStream(target));
    } catch (err) {
      await rm(target, { force: true });
      throw err;
    }
    return { url: pathToFileURL(target).href, bytes };
  }
  const file = getStorageClient().bucket(getBucketName()).file(path);
  await pipeline(body, count, file.createWriteStream({ contentType, metadata: { cacheControl: "private, max-age=0" } }));
  return { url: `${urlPrefix()}${path}`, bytes };
}

/**
 * The path of a `file://` object, null when it is none of ours. With STORAGE_DIR only a file below that folder counts:
 * the same disk view holds the process's own environment, and no stored URL may ever name it. Without it the DEV ONLY
 * opt-in decides (ALLOW_LOCAL_FILE_URLS=1, never set on a deployment), and then any path does: the library indexer's
 * --skip-upload run and the suites name files where they lie.
 */
function localPath(url: string): string | null {
  if (!url.startsWith("file://")) return null;
  if (process.env.STORAGE_DIR) {
    const file = nodePath.resolve(/*turbopackIgnore: true*/ fileURLToPath(url));
    return file.startsWith(nodePath.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR) + nodePath.sep) ? file : null;
  }
  return process.env.ALLOW_LOCAL_FILE_URLS === "1" ? fileURLToPath(url) : null;
}

/** The size in bytes of a stored object (a bucket URL, or a `file://` `localPath` accepts), null for a URL that is
 *  neither. Throws when storage does (an object that is gone: its 404). */
export async function objectSize(url: string): Promise<number | null> {
  const local = localPath(url);
  if (local) return (await (await import("fs/promises")).stat(/*turbopackIgnore: true*/ local)).size;
  const filePath = url.startsWith("file://") ? null : pathFromUrl(url);
  if (!filePath) return null;
  const [meta] = await getStorageClient().bucket(getBucketName()).file(filePath).getMetadata();
  return Number(meta.size);
}

/** Bytes `start`–`end` (inclusive) of a stored object as a stream, for a route that answers byte ranges itself (a
 *  `<video>` seeking): the bytes come through the app, never a link into the bucket. Same URLs as `objectSize`. */
export async function readObjectRange(url: string, start: number, end: number): Promise<Readable> {
  const local = localPath(url);
  if (local) return (await import("fs")).createReadStream(/*turbopackIgnore: true*/ local, { start, end });
  const filePath = url.startsWith("file://") ? null : pathFromUrl(url);
  if (!filePath) throw new Error("Not a stored object.");
  return getStorageClient().bucket(getBucketName()).file(filePath).createReadStream({ start, end, validation: false });
}

/**
 * Downloads a file from Google Cloud Storage by its stored URL, using
 * authenticated SDK access (works for private objects, including legacy
 * rows that were uploaded as public).
 */
export async function downloadFile(url: string): Promise<Buffer> {
  const local = localPath(url);
  if (local) return (await import("fs/promises")).readFile(/*turbopackIgnore: true*/ local);
  // A `file://` URL `localPath` refused is not ours, and it is never in the bucket.
  if (url.startsWith("file://")) throw new Error("Not a stored object.");
  const filePath = pathFromUrl(url);
  if (!filePath) {
    // Legacy/external URL outside our bucket — plain fetch is all we can do.
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to download file: ${response.statusText}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  const storage = getStorageClient();
  const [contents] = await storage.bucket(getBucketName()).file(filePath).download();
  return contents;
}

/**
 * Deletes a file from Google Cloud Storage by its stored URL.
 */
export async function deleteFile(url: string): Promise<void> {
  const local = localPath(url);
  if (local) {
    // Only a file below the storage folder is ever deleted: a dev run also reads files where they lie.
    const root = diskRoot();
    const target = nodePath.resolve(/*turbopackIgnore: true*/ local);
    if (root && target.startsWith(root + nodePath.sep)) {
      const { rm } = await import("fs/promises");
      await rm(target, { force: true }).catch(() => {});
    }
    return;
  }
  const filePath = url.startsWith("file://") ? null : pathFromUrl(url);
  if (!filePath) {
    console.warn("Attempted to delete a file that is not in the configured GCS bucket:", url);
    return;
  }

  try {
    await getStorageClient().bucket(getBucketName()).file(filePath).delete();
  } catch (error) {
    // Ignore 404s if file is already deleted
    if ((error as { code?: number }).code !== 404) {
      throw error;
    }
  }
}

/**
 * Best-effort recursive delete of everything under a user-scoped prefix
 * (used when an SRS item is deleted, so tenant data doesn't orphan forever).
 */
export async function deleteFolder(prefix: string): Promise<void> {
  try {
    const root = diskRoot();
    if (root) {
      const { rm } = await import("fs/promises");
      await rm(diskTarget(root, prefix), { recursive: true, force: true });
      return;
    }
    await getStorageClient().bucket(getBucketName()).deleteFiles({ prefix, force: true });
  } catch (error) {
    console.error(`[blob-storage] Failed to delete folder prefix "${prefix}":`, error);
  }
}
