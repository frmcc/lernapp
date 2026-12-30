// @suite diskstorage
/**
 * Files on the server's own disk (STORAGE_DIR) — run with `npm run test:diskstorage`.
 *
 * Offline, in a temp folder: `src/lib/platform/blob-storage.ts` writes, reads, ranges, streams and deletes below the
 * folder with no Google setting at all, and refuses everything outside it — a path that climbs out, a `file://` URL that
 * names another file of the machine (the process's environment lies in the same view), a sibling folder with the same
 * prefix. `scripts/new-env.mjs` fills only what is empty, never prints a value, and makes a push pair web-push accepts.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import webpush from "web-push";
import { deleteFile, deleteFolder, downloadFile, objectSize, readObjectRange, saveStream, storageUrl, uploadFile } from "../src/lib/platform/blob-storage";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const refused = async (run: () => unknown) => {
  try { await run(); return false; } catch { return true; }
};
const textOf = async (body: Readable) => {
  const parts: Buffer[] = [];
  for await (const p of body) parts.push(Buffer.from(p));
  return Buffer.concat(parts).toString("utf8");
};

async function files(base: string) {
  console.log("§1 files on the server's disk");
  const root = path.join(base, "files");
  const outside = path.join(base, "outside.txt");
  const sibling = path.join(base, "files-other", "x.txt");
  fs.mkdirSync(root);
  fs.mkdirSync(path.dirname(sibling));
  fs.writeFileSync(outside, "SECRET=1");
  fs.writeFileSync(sibling, "SECRET=2");
  process.env.STORAGE_DIR = root;
  for (const name of ["GCS_BUCKET_NAME", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY", "ALLOW_LOCAL_FILE_URLS", "LOCAL_BLOB_DIR"]) delete process.env[name];

  const url = await uploadFile("users/u1/Varianz und Streuung.pdf", "Die Varianz ist die mittlere quadrierte Abweichung.", "application/pdf");
  check("an upload lands below the folder, with no Google setting", url.startsWith(pathToFileURL(root).href + "/users/u1/") && fs.readdirSync(path.join(root, "users/u1")).length === 1, url);
  check("…and comes back byte for byte", (await downloadFile(url)).toString("utf8") === "Die Varianz ist die mittlere quadrierte Abweichung.");
  check("…with its size", (await objectSize(url)) === Buffer.byteLength("Die Varianz ist die mittlere quadrierte Abweichung."));
  check("…and by range, both ends included", (await textOf(await readObjectRange(url, 4, 10))) === "Varianz");

  const exact = await uploadFile("library/abc.pdf", "Median", "application/pdf", { exact: true });
  check("an exact name is computable before the upload", exact === storageUrl("library/abc.pdf"));

  const stream = await saveStream("videos/mittelwert.mp4", Readable.from([Buffer.from("Mittel"), Buffer.from("wert")]), "video/mp4");
  check("a streamed file is whole and counted", stream.bytes === 10 && (await downloadFile(stream.url)).toString("utf8") === "Mittelwert");
  const torn = new Readable({ read() { this.push(Buffer.from("halb")); this.destroy(new Error("cut")); } });
  check("a stream that breaks rejects and leaves no part-file", (await refused(() => saveStream("videos/halb.mp4", torn, "video/mp4"))) && !fs.existsSync(path.join(root, "videos/halb.mp4")));

  check("a path that climbs out is refused", (await refused(() => uploadFile("../evil.txt", "x", "text/plain", { exact: true }))) && !fs.existsSync(path.join(base, "evil.txt")));
  check("…in a stream too", await refused(() => saveStream("a/../../evil.mp4", Readable.from([Buffer.from("x")]), "video/mp4")));
  const strangers = [pathToFileURL(outside).href, pathToFileURL(sibling).href, "file:///etc/passwd", "file:///proc/self/environ", `${pathToFileURL(root).href}/../outside.txt`, `${pathToFileURL(root).href}/%2e%2e/outside.txt`, pathToFileURL(root).href];
  for (const u of strangers) {
    const read = await refused(() => downloadFile(u));
    const size = await objectSize(u).catch(() => null);
    const range = await refused(() => readObjectRange(u, 0, 3));
    check(`a file outside the folder is never read: ${u.replace(base, "…").slice(0, 60)}`, read && size === null && range, { read, size, range });
  }
  process.env.ALLOW_LOCAL_FILE_URLS = "1";
  check("…not even with the developer's switch on", await refused(() => downloadFile(pathToFileURL(outside).href)));
  delete process.env.ALLOW_LOCAL_FILE_URLS;

  const quiet = console.warn;
  console.warn = () => {};
  await deleteFile(pathToFileURL(outside).href);
  await deleteFile(pathToFileURL(sibling).href);
  console.warn = quiet;
  check("a delete outside the folder does nothing", fs.existsSync(outside) && fs.existsSync(sibling));
  await deleteFile(exact);
  check("a delete inside removes the file", !fs.existsSync(path.join(root, "library/abc.pdf")));
  await deleteFile(exact);
  check("…and a second one is no error", true);
  const loud = console.error;
  console.error = () => {};
  await deleteFolder("..");
  await deleteFolder("");
  console.error = loud;
  check("a folder delete never takes the folder itself or its parent", fs.existsSync(outside) && fs.existsSync(path.join(root, "videos/mittelwert.mp4")));
  await deleteFolder("users/u1/");
  check("…and removes one user's files only", !fs.existsSync(path.join(root, "users/u1")) && fs.existsSync(path.join(root, "videos/mittelwert.mp4")));
  delete process.env.STORAGE_DIR;
}

function newEnv(base: string) {
  console.log("§2 scripts/new-env.mjs");
  const dir = path.join(base, "repo");
  fs.mkdirSync(dir);
  fs.copyFileSync(path.resolve(".env.example"), path.join(dir, ".env.example"));
  const script = path.resolve("scripts/new-env.mjs");
  const run = (...args: string[]) => {
    const r = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: "utf8" });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const env = () => fs.readFileSync(path.join(dir, ".env"), "utf8");
  const value = (name: string) => new RegExp(`^${name}=(.*)$`, "m").exec(env())?.[1] ?? "";
  check("--check without a .env says what to do and fails", run("--check").code === 1);
  const first = run();
  const secrets = ["NEXTAUTH_SECRET", "CONCEPT_TEAM_SECRET", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"];
  check("the first run writes .env for its owner only and fills the generated values", first.code === 0 && (fs.statSync(path.join(dir, ".env")).mode & 0o777) === 0o600 && secrets.every((n) => value(n).length >= 40), first.out);
  check("…and prints names, never a value", secrets.every((n) => first.out.includes(n) && !first.out.includes(value(n))));
  check("…the two secrets differ", value("NEXTAUTH_SECRET") !== value("CONCEPT_TEAM_SECRET"));
  let pair = true;
  try { webpush.setVapidDetails("mailto:owner@example.test", value("NEXT_PUBLIC_VAPID_PUBLIC_KEY"), value("VAPID_PRIVATE_KEY")); } catch { pair = false; }
  check("…web-push accepts the pair", pair);
  const missing = run("--check");
  check("--check names what the owner still has to fill in, and fails", missing.code === 1 && ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ADMIN_EMAILS", "GEMINI_SUBSCRIPTION_EMAILS"].every((n) => missing.out.includes(n)), missing.out);
  const filled = env().replace("GOOGLE_CLIENT_ID=", "GOOGLE_CLIENT_ID=id").replace("GOOGLE_CLIENT_SECRET=", "GOOGLE_CLIENT_SECRET=geheim-7")
    .replace("ADMIN_EMAILS=", "ADMIN_EMAILS=owner@example.test").replace("GEMINI_SUBSCRIPTION_EMAILS=", "GEMINI_SUBSCRIPTION_EMAILS=owner@example.test").replace(/^VAPID_PRIVATE_KEY=.*$/m, "VAPID_PRIVATE_KEY=");
  fs.writeFileSync(path.join(dir, ".env"), filled);
  const again = run();
  check("a second run changes nothing that is there (half a push pair is left alone)", again.code === 0 && env() === filled && !again.out.includes("geheim-7"), again.out);
  check("--check passes when every required value is set", run("--check").code === 0);
}

async function main() {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "disk-storage-")));
  try {
    await files(base);
    newEnv(base);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\ndiskstorage: all checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
