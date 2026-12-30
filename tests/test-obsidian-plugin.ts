// @suite obsidian
// The Obsidian export, file 5 of 5: the plugin's sync on an in-memory vault, and the plugin as a download (zip)
/*
 * §7 and §8 of the suite (its plan: tests/test-obsidian.ts). The plugin (`public/obsidian/lernen-sync/main.js`) is plain
 * JavaScript that Obsidian loads as it is; here it is loaded with a stand-in for the `obsidian` module and its sync
 * (`engine.syncVault`) runs on a Map: the same promises as the Mac script's — only our own notes, his part kept through
 * rewrite and move, the archive, all or nothing, refused paths — plus what a manifest-free sync adds (a second copy of a
 * row, two notes swapping names). Then the download: a stored zip any unzipper reads, his key in the plugin's settings.
 * No Obsidian, no network, no database. Statistics only.
 */
import fs from "node:fs";
import path from "node:path";
import * as Z from "../src/lib/concepts/obsidian-plugin";
import * as U from "../src/lib/concepts/obsidian-user-part";
import { check, finish } from "./obsidian-harness";

interface Counts { created: number; changed: number; moved: number; removed: number; archived: number; same: number; skipped: string[] }
interface Io {
  fetchJson(query: string): Promise<{ status: number; json: unknown }>; list(): Promise<string[]>; read(rel: string): Promise<string | null>;
  write(rel: string, text: string): Promise<void>; move(from: string, to: string): Promise<void>; remove(rel: string): Promise<void>; prune(): Promise<void>;
}
interface Engine {
  syncVault(io: Io): Promise<Counts>; userPartOf(s: string): string; withUserPart(g: string, e: string | null): string; noteIdOf(s: string): string | null;
  isSafePath(p: unknown): boolean; MARK_START: string; ARCHIVE: string; EXPORT_VERSION: number; DEFAULTS: Record<string, unknown>;
}

/** The plugin's file, loaded as Obsidian loads it (CommonJS), with a stand-in for `require("obsidian")`. */
function loadPlugin(): { Plugin: unknown; engine: Engine } {
  const code = fs.readFileSync(path.join(Z.PLUGIN_DIR, "main.js"), "utf8");
  const loaded = { exports: {} as { engine: Engine } };
  class Base {}
  new Function("module", "exports", "require", code)(loaded, loaded.exports, (name: string) => {
    if (name !== "obsidian") throw new Error(`the plugin may only require obsidian, not ${name}`);
    return { Plugin: Base, PluginSettingTab: Base };
  });
  return { Plugin: loaded.exports, engine: loaded.exports.engine };
}

const note = (id: string, rel: string, text: string) => ({ id, path: rel, body: `---\nlernen_id: "${id}"\n---\n${text}\n\n## Meine Notizen\n${U.USER_MARK}\n` });
type Note = ReturnType<typeof note>;

/** A vault as a Map, and a server as two tables. */
function world() {
  const files = new Map<string, string>();
  const state = { index: [] as Note[], lectures: {} as Record<string, unknown[]>, status: 200, failLecture: "", v: 1, log: [] as string[] };
  const io: Io = {
    async fetchJson(query) {
      if (state.status !== 200) return { status: state.status, json: { error: "x" } };
      if (!query) return { status: 200, json: { v: state.v, files: state.index, lectures: Object.keys(state.lectures).map((id) => ({ id, path: "x" })), colors: [] } };
      const id = decodeURIComponent(query.replace("?lecture=", ""));
      return id === state.failLecture ? { status: 500, json: null } : { status: 200, json: { v: state.v, files: state.lectures[id] ?? [] } };
    },
    async list() { return [...files.keys()]; },
    async read(rel) { return files.get(rel) ?? null; },
    async write(rel, text) { state.log.push(`write ${rel}`); files.set(rel, text); },
    async move(from, to) { state.log.push(`move ${from} → ${to}`); files.set(to, files.get(from) as string); files.delete(from); },
    async remove(rel) { state.log.push(`remove ${rel}`); files.delete(rel); },
    async prune() { state.log.push("prune"); },
  };
  return { files, state, io };
}

async function engineOnAVault(E: Engine) {
  console.log("§7 the plugin's sync");
  const samples = ["", "# x", `a\n${U.USER_MARK}\n`, `a\n${U.USER_MARK}\n\nmein Text\n`, `a\n${U.USER_MARK}`, `${U.USER_MARK}\n  \n`, `---\nlernen_id: "concept:1"\n---\n# x`, `---\ntitel: "x"\n---\nlernen_id: "y"`,
    `# x\nlernen_id: "z"`, `---\nlernen_id: "start"\n---\n${U.USER_MARK}\nZeile 1\n\nZeile 2\n`];
  check("the plugin's three text helpers answer exactly as the app's (the mark, his part, a note's row)", E.MARK_START.length > 10 && U.USER_MARK.startsWith(E.MARK_START)
    && samples.every((s) => E.userPartOf(s) === U.userPartOf(s) && E.noteIdOf(s) === U.noteIdOf(s))
    && samples.every((g) => samples.every((e) => E.withUserPart(g, e) === U.withUserPart(g, e)) && E.withUserPart(g, null) === U.withUserPart(g, null)));
  const versionIn = (file: string, name: string) => Number(new RegExp(`${name} = (\\d+)`).exec(fs.readFileSync(file, "utf8"))?.[1]);
  check("plugin, script and server speak the same export version; the plugin's folder is the download's",
    E.EXPORT_VERSION === versionIn("src/lib/concepts/obsidian-export.ts", "OBSIDIAN_EXPORT_VERSION") && E.EXPORT_VERSION === versionIn("scripts/sync-obsidian.ts", "EXPORT_VERSION")
    && E.DEFAULTS.folder === Z.EXPORT_FOLDER && JSON.stringify(Object.keys(JSON.parse(Z.pluginData("https://x.test/", "k"))).sort()) === JSON.stringify(Object.keys(E.DEFAULTS).sort()));
  check("a served path: a plain relative .md path, never upward, hidden, absolute or the archive's",
    E.isSafePath("S/M/VL 01/Varianz.md") && E.isSafePath("Lernen · Start.md") && ["../x.md", "S/../x.md", "/etc/x.md", ".obsidian/app.md", "S/.x.md", "_Archiv/x.md", "S/x.txt", "S//x.md", "S\\x.md", "", 7, null].every((p) => !E.isSafePath(p)));

  const { files, state, io } = world();
  state.index = [note("start", "Lernen · Start.md", "# Start")];
  state.lectures.l1 = [note("lecture:l1", "S/M/VL 01/VL 01.md", "# VL 01"), note("concept:var", "S/M/VL 01/Varianz.md", "# Varianz"), note("concept:sd", "S/M/VL 01/Standardabweichung.md", "# SD")];
  const first = await E.syncVault(io);
  check("the first sync writes every note", first.created === 4 && first.changed + first.moved + first.removed + first.archived + first.same === 0 && files.size === 4
    && files.get("S/M/VL 01/Varianz.md") === (state.lectures.l1[1] as Note).body, first);
  state.log.length = 0;
  const again = await E.syncVault(io);
  check("a second sync of the same notes writes none (it needs no manifest: a note names its row itself)", again.same === 4 && again.created === 0 && state.log.join() === "prune", state.log);

  files.set("S/M/VL 01/Varianz.md", `${files.get("S/M/VL 01/Varianz.md")}\nMein Merksatz: durch n − 1.\n`);
  files.set("S/M/VL 01/Standardabweichung.md", `${files.get("S/M/VL 01/Standardabweichung.md")}Wurzel ziehen!\n`);
  state.lectures.l1[1] = note("concept:var", "S/M/VL 01/Varianz.md", "# Varianz\nneu gebaut");
  const changed = await E.syncVault(io);
  check("a rewritten note keeps what he wrote under the mark", changed.changed === 1 && changed.same === 3 && !!files.get("S/M/VL 01/Varianz.md")?.includes("neu gebaut") && !!files.get("S/M/VL 01/Varianz.md")?.endsWith(`${U.USER_MARK}\nMein Merksatz: durch n − 1.\n`));
  state.lectures.l1 = [note("lecture:l1", "S/M/VL 02 neu/VL 02 neu.md", "# VL 02"), note("concept:var", "S/M/VL 02 neu/Varianz (M).md", "# Varianz\nneu gebaut")];
  state.log.length = 0;
  const moved = await E.syncVault(io);
  check("a moved note is renamed, not rewritten from nothing: his part goes along", moved.moved === 2 && moved.created === 0 && !files.has("S/M/VL 01/Varianz.md") && !!files.get("S/M/VL 02 neu/Varianz (M).md")?.endsWith("Mein Merksatz: durch n − 1.\n")
    && state.log.includes("move S/M/VL 01/Varianz.md → S/M/VL 02 neu/Varianz (M).md"), [moved, state.log]);
  check("a note whose concept is gone: with his words it moves to the archive", moved.archived === 1 && moved.removed === 0 && !!files.get("_Archiv/Standardabweichung.md")?.endsWith("Wurzel ziehen!\n"), [...files.keys()]);
  state.lectures.l1 = [note("lecture:l1", "S/M/VL 02 neu/VL 02 neu.md", "# VL 02")];
  files.set("S/M/VL 02 neu/Varianz (M).md", (state.lectures.l1[0] as Note).body.replace("lecture:l1", "concept:var"));
  const removed = await E.syncVault(io);
  check("…without his words it is removed; the archive is never read again", removed.removed === 1 && removed.archived === 0 && !files.has("S/M/VL 02 neu/Varianz (M).md") && files.has("_Archiv/Standardabweichung.md"), [removed, [...files.keys()]]);
  files.set("_Archiv/Standardabweichung 2.md", "alt");
  state.lectures.l1.push(note("concept:sd", "S/Standardabweichung.md", "# SD"));
  await E.syncVault(io);
  files.set("S/Standardabweichung.md", `${files.get("S/Standardabweichung.md")}noch ein Satz\n`);
  state.lectures.l1.pop();
  await E.syncVault(io);
  check("a second archived note of the same name gets a free name", files.has("_Archiv/Standardabweichung 3.md") && files.get("_Archiv/Standardabweichung 2.md") === "alt", [...files.keys()]);

  files.set("S/M/VL 02 neu/Median.md", "# Meine eigene Notiz zum Median\n");
  files.set("Eigene Notiz.md", "---\ntitel: \"x\"\n---\nnie angefasst\n");
  state.lectures.l1.push(note("concept:median", "S/M/VL 02 neu/Median.md", "# Median"));
  const foreign = await E.syncVault(io);
  check("his own notes in the folder are never touched: one in the way is skipped and counted, one beside is left alone",
    foreign.skipped.join() === "S/M/VL 02 neu/Median.md" && files.get("S/M/VL 02 neu/Median.md") === "# Meine eigene Notiz zum Median\n" && files.get("Eigene Notiz.md") === "---\ntitel: \"x\"\n---\nnie angefasst\n", foreign);
  files.delete("S/M/VL 02 neu/Median.md");
  check("…and once he moved it away the exported note arrives", (await E.syncVault(io)).created === 1 && !!files.get("S/M/VL 02 neu/Median.md")?.includes("# Median"));

  // two notes swap names in one sync; an older copy of a row lies about
  const A = "S/A.md", B = "S/B.md";
  state.lectures = { l1: [note("concept:a", A, "# a"), note("concept:b", B, "# b")] };
  await E.syncVault(io);
  files.set(A, `${files.get(A)}Text zu a\n`);
  files.set("S/Kopie von B.md", files.get(B) as string);
  state.lectures.l1 = [note("concept:a", B, "# a"), note("concept:b", "S/C.md", "# b")];
  const swap = await E.syncVault(io);
  check("a note that takes the place of another of ours waits for it to move — settled in one sync, nothing skipped, his text with its note",
    swap.skipped.length === 0 && !!files.get(B)?.includes("# a") && !!files.get(B)?.endsWith("Text zu a\n") && !!files.get("S/C.md")?.includes("# b") && !files.has(A), [swap, [...files.keys()]]);
  check("an older copy of the same row goes (it holds no words of his)", !files.has("S/Kopie von B.md") && swap.removed >= 1, [...files.keys()]);

  // all or nothing
  const snapshot = JSON.stringify([...files]);
  const failsWith = async (code: string) => { try { await E.syncVault(io); return false; } catch (err) { return (err as { code?: string }).code === code && JSON.stringify([...files]) === snapshot; } };
  state.lectures.l2 = [note("lecture:l2", "S/VL 03.md", "# VL 03")]; state.failLecture = "l2"; state.lectures.l1 = [];
  check("one failed lecture ends the sync with the vault as it was", await failsWith("server"));
  state.failLecture = ""; state.status = 401;
  check("a key the app no longer knows, an account without the grant: said, nothing changed", (await failsWith("key")) && ((state.status = 403), await failsWith("grant")));
  state.status = 200; state.v = 2;
  check("a server speaking a newer version: the plugin says it is too old", await failsWith("version"));
  state.v = 1;
  for (const bad of ["../../draussen.md", ".obsidian/app.md", "_Archiv/x.md", "S/x.txt", "/etc/x.md"]) {
    state.lectures = { l1: [note("concept:x", bad, "# x")] };
    if (!(await failsWith("path"))) check(`refused: ${bad}`, false);
  }
  state.lectures = { l1: [note("concept:x", "S/x.md", "# x"), note("concept:y", "s/X.md", "# y")] };
  check("a path that leaves the folder, a hidden one, the archive's, two notes on one place: refused before anything is written", await failsWith("path"));
  io.fetchJson = async () => { throw new Error("no network"); };
  check("no network: said as that, nothing changed", await failsWith("offline"));
}

/** Every entry of a stored zip, by walking its local headers; `ok` = each CRC and the directory's count hold. */
function unzip(zip: Buffer): { files: Map<string, Buffer>; ok: boolean } {
  const files = new Map<string, Buffer>();
  let at = 0, ok = true;
  while (zip.readUInt32LE(at) === 0x04034b50) {
    const method = zip.readUInt16LE(at + 8), crc = zip.readUInt32LE(at + 14), size = zip.readUInt32LE(at + 18), nameLen = zip.readUInt16LE(at + 26), extra = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 30, at + 30 + nameLen).toString("utf8"), data = zip.subarray(at + 30 + nameLen + extra, at + 30 + nameLen + extra + size);
    ok = ok && method === 0 && zip.readUInt32LE(at + 22) === size && Z.crc32(data) === crc;
    files.set(name, Buffer.from(data));
    at += 30 + nameLen + extra + size;
  }
  const end = zip.length - 22;
  ok = ok && zip.readUInt32LE(end) === 0x06054b50 && zip.readUInt16LE(end + 10) === files.size && zip.readUInt32LE(end + 16) === at && zip.readUInt32LE(at) === 0x02014b50;
  return { files, ok };
}

async function download() {
  console.log("§8 the plugin as a download");
  check("crc32 is the standard one", Z.crc32(Buffer.from("123456789")) === 0xcbf43926 && Z.crc32(Buffer.alloc(0)) === 0);
  const o = { server: "https://lernen.example.test/", key: "user1.signature", german: true };
  const plain = unzip(await Z.pluginZip("plugin", o));
  const main = fs.readFileSync(path.join(Z.PLUGIN_DIR, "main.js")), manifest = JSON.parse(fs.readFileSync(path.join(Z.PLUGIN_DIR, "manifest.json"), "utf8"));
  check("the plugin's manifest names it for desktop and mobile, by the id its folder carries", manifest.id === Z.PLUGIN_ID && manifest.isDesktopOnly === false && /^\d+\.\d+\.\d+$/.test(manifest.version) && typeof manifest.minAppVersion === "string");
  check("the plugin zip: one folder with the manifest, the code as it lies in public/, and his settings", plain.ok && JSON.stringify([...plain.files.keys()]) === JSON.stringify(["lernen-sync/manifest.json", "lernen-sync/main.js", "lernen-sync/data.json"])
    && plain.files.get("lernen-sync/main.js")?.equals(main) === true, [...plain.files.keys()]);
  const data = JSON.parse(plain.files.get("lernen-sync/data.json")?.toString("utf8") ?? "{}");
  check("…the settings carry the app's address (no trailing slash) and the key, and switch the sync on", data.server === "https://lernen.example.test" && data.key === "user1.signature" && data.folder === "Lernen" && data.auto === true && data.lastSync === 0);
  const vault = unzip(await Z.pluginZip("vault", o)), english = unzip(await Z.pluginZip("vault", { ...o, german: false }));
  check("the starter vault: a first note, the plugin installed and listed as switched on — open the folder, trust, done",
    vault.ok && JSON.stringify([...vault.files.keys()]) === JSON.stringify(["Lernkarte/Willkommen.md", "Lernkarte/.obsidian/community-plugins.json", "Lernkarte/.obsidian/plugins/lernen-sync/manifest.json",
      "Lernkarte/.obsidian/plugins/lernen-sync/main.js", "Lernkarte/.obsidian/plugins/lernen-sync/data.json"]) && vault.files.get("Lernkarte/.obsidian/community-plugins.json")?.toString() === '["lernen-sync"]\n'
    && vault.files.get("Lernkarte/.obsidian/plugins/lernen-sync/data.json")?.equals(plain.files.get("lernen-sync/data.json") as Buffer) === true
    && !!vault.files.get("Lernkarte/Willkommen.md")?.toString().includes("Vertrauen und Plugins aktivieren") && english.files.has("Lernkarte/Welcome.md"), [...vault.files.keys()]);
  check("the same files give the same bytes", (await Z.pluginZip("plugin", o)).equals(await Z.pluginZip("plugin", o)));
  const E = loadPlugin();
  check("the plugin's file loads as Obsidian loads it and asks for nothing but obsidian", typeof E.Plugin === "function" && typeof E.engine.syncVault === "function" && !/\beval\(|new Function\(|require\("(?!obsidian")/.test(main.toString("utf8")));
}

async function main() {
  await engineOnAVault(loadPlugin().engine);
  await download();
  finish("test-obsidian-plugin.ts");
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
