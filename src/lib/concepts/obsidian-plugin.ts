// concepts · the Obsidian plugin as a download: a zip of the plugin, or of a starter vault with it, his key inside (server)
/**
 * The owner's ask (2026-11-26): the notes on his phone too, „even if i never turn my mac on anymore“, without a paid sync.
 * So the sync also runs INSIDE Obsidian, on every device: `public/obsidian/lernen-sync/main.js` is a plugin that fetches
 * from `GET /api/concepts/obsidian` and writes the notes (the same rules as `scripts/sync-obsidian.ts`). This file packs
 * it for a signed-in download, with the app's address and the account's read-only key already in the plugin's settings
 * (`data.json`), so nothing is typed on a phone:
 *
 *   "plugin"  lernen-sync/{manifest.json, main.js, data.json}      → into an existing vault's .obsidian/plugins/
 *   "vault"   Lernkarte/.obsidian/{community-plugins.json, plugins/lernen-sync/…} + a first note
 *                                                                   → „Open folder as vault“, trust, done
 *
 * The plugin's two files are read from `public/` (the Dockerfile copies it beside the server; they are also plain static
 * files there — they hold no secret). The zip is stored, not compressed: 20 KB, and no dependency.
 */
import fs from "node:fs/promises";
import path from "node:path";

export const PLUGIN_ID = "lernen-sync";
export const PLUGIN_DIR = path.join("public", "obsidian", PLUGIN_ID);
/** The starter vault's folder, and the folder inside a vault the plugin writes to (the plugin's own default). */
export const STARTER_VAULT = "Lernkarte";
export const EXPORT_FOLDER = "Lernen";
export type PluginPack = "plugin" | "vault";
export interface ZipEntry { name: string; data: Buffer }

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
export function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A fixed date in every entry (2026-01-01), so the same files give the same bytes. */
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
/** A zip of stored (uncompressed) entries with UTF-8 names — what every unzipper reads. */
export function storeZip(entries: readonly ZipEntry[]): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8"), crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10); local.writeUInt16LE(DOS_DATE, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(e.data.length, 18); local.writeUInt32LE(e.data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10); central.writeUInt16LE(0, 12); central.writeUInt16LE(DOS_DATE, 14); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(e.data.length, 20); central.writeUInt32LE(e.data.length, 24); central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, e.data);
    centrals.push(central, name);
    offset += 30 + name.length + e.data.length;
  }
  const directory = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const WELCOME = {
  german: `# Willkommen in deiner Lernkarte

Dieser Vault gleicht sich mit deiner Lern-App ab: Beim Öffnen holt das Plugin „Lernen Sync“ deine Module, Vorlesungen und Konzepte in den Ordner „${EXPORT_FOLDER}“.

- Fragt Obsidian, ob du dem Autor vertraust: **Vertrauen und Plugins aktivieren** — sonst passiert nichts.
- Danach erscheint der Ordner „${EXPORT_FOLDER}“ von selbst. Von Hand: das Kreispfeil-Symbol, oder „Lernen abgleichen“ in der Befehlspalette.
- Die Graph-Ansicht zeigt deine Karte. Farben: Einstellungen → Lernen Sync → „Farben setzen“.
- Unter „Meine Notizen“ in jeder Notiz gehört der Text dir und bleibt bei jedem Abgleich stehen.
`,
  english: `# Welcome to your study map

This vault keeps in step with your study app: when it opens, the plugin “Lernen Sync” fetches your modules, lectures and concepts into the folder “${EXPORT_FOLDER}”.

- If Obsidian asks whether you trust the author: **Trust author and enable plugins** — otherwise nothing happens.
- The folder “${EXPORT_FOLDER}” then appears by itself. By hand: the circular-arrow icon, or “Sync study notes” in the command palette.
- The graph view shows your map. Colours: Settings → Lernen Sync → “Set colours”.
- Under “My notes” in each note the text is yours and survives every sync.
`,
};

/** The plugin's settings as it stores them (`main.js › DEFAULTS`), filled in for one account. */
export function pluginData(server: string, key: string): string {
  return `${JSON.stringify({ server: server.replace(/\/+$/, ""), key, folder: EXPORT_FOLDER, auto: true, lastSync: 0, lastResult: "" }, null, 2)}\n`;
}

/** The download: the plugin alone, or a starter vault that has it installed and switched on. `root` = the app's folder. */
export async function pluginZip(pack: PluginPack, o: { server: string; key: string; german: boolean; root?: string }): Promise<Buffer> {
  const dir = path.join(o.root ?? process.cwd(), PLUGIN_DIR);
  const [manifest, main] = await Promise.all([fs.readFile(path.join(dir, "manifest.json")), fs.readFile(path.join(dir, "main.js"))]);
  const at = pack === "vault" ? `${STARTER_VAULT}/.obsidian/plugins/${PLUGIN_ID}` : PLUGIN_ID;
  const plugin: ZipEntry[] = [
    { name: `${at}/manifest.json`, data: manifest }, { name: `${at}/main.js`, data: main },
    { name: `${at}/data.json`, data: Buffer.from(pluginData(o.server, o.key), "utf8") },
  ];
  if (pack === "plugin") return storeZip(plugin);
  return storeZip([
    { name: `${STARTER_VAULT}/${o.german ? "Willkommen" : "Welcome"}.md`, data: Buffer.from(o.german ? WELCOME.german : WELCOME.english, "utf8") },
    { name: `${STARTER_VAULT}/.obsidian/community-plugins.json`, data: Buffer.from(`${JSON.stringify([PLUGIN_ID])}\n`, "utf8") },
    ...plugin,
  ]);
}
