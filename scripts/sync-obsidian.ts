// ops · writes his Konzept-Lernen into his Obsidian vault as notes (GET /api/concepts/obsidian): setup, sync, schedule, graph colours
/*
 * The owner's ask (2026-11-26): everything he studies as a tree of notes in Obsidian, kept current by itself.
 * The server renders the notes (`src/lib/concepts/obsidian-export.ts`); this script, on his Mac, puts them into a folder
 * of his vault. Run by him, with his own read-only key — it reads prod over HTTPS and can write nothing there.
 *
 *   npx tsx scripts/sync-obsidian.ts setup        ask for the vault, the folder, the server and the read-only key; test; save
 *   npx tsx scripts/sync-obsidian.ts              sync now (what the schedule runs)
 *   npx tsx scripts/sync-obsidian.ts --dry-run    say what a sync would change, write nothing
 *   npx tsx scripts/sync-obsidian.ts schedule     every morning and at login (a LaunchAgent) · `unschedule` removes it
 *   npx tsx scripts/sync-obsidian.ts colors       put the colour groups into the vault's graph view (Obsidian closed)
 *   npx tsx scripts/sync-obsidian.ts plugin       put the Obsidian plugin into this vault (it then syncs inside Obsidian;
 *                                                 on a phone: GET /api/concepts/obsidian?plugin=vault, signed in)
 *   npx tsx scripts/sync-obsidian.ts status       the settings (never the key) and the last sync
 *
 * WHAT IT MAY TOUCH. Only files it wrote itself, inside `<vault>/<folder>`: the manifest there (`.lernen-sync.json`) lists
 * every note by the row it stands for. A file it did not write is never overwritten, moved or deleted — a note of his own
 * that sits where an exported note wants to go stays, and the sync says so.
 * HIS PART OF A NOTE. Everything below the mark's line (`src/lib/concepts/obsidian-user-part.ts`) is carried over on every
 * rewrite and every move. A note whose concept is gone is deleted only when he wrote nothing in it; otherwise it moves to
 * `_Archiv` in the folder.
 * ALL OR NOTHING. Every lecture is fetched before the first file is written; one failed request ends the run with the
 * vault as it was (a half list would delete the notes of the lectures that failed).
 * THE KEY is read-only: it opens the export and nothing else (`src/lib/reviews/calendar-token.ts › readTokenFor`). `setup`
 * opens the page that shows it to him, signed in; it lives in ~/.config/lernen/obsidian.json (0600) and is sent only as a
 * header to the server named there. Renewing his calendar links ends it: run `setup` again.
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { noteIdOf, userPartOf, withUserPart } from "../src/lib/concepts/obsidian-user-part";

interface Config { server: string; token: string; vault: string; folder: string }
interface VaultFile { path: string; id: string; body: string }
interface Index { v: number; files: VaultFile[]; lectures: { id: string; path: string }[]; colors: { query: string; rgb: number }[] }
interface Manifest { v: 1; syncedAt: string | null; files: Record<string, { path: string; hash: string }> }

const EXPORT_VERSION = 1;
const DEFAULT_FOLDER = "Lernen";
const CONFIG_DIR = path.join(os.homedir(), ".config", "lernen");
const CONFIG_PATH = path.join(CONFIG_DIR, "obsidian.json");
const MANIFEST = ".lernen-sync.json";
const ARCHIVE = "_Archiv";
const PLUGIN_ID = "lernen-sync";
const AGENT_LABEL = "app.lernen.obsidian-sync";
const AGENT_PATH = path.join(os.homedir(), "Library", "LaunchAgents", `${AGENT_LABEL}.plist`);
const LOG_PATH = path.join(os.homedir(), "Library", "Logs", "lernen-obsidian-sync.log");
const REQUEST_MS = 120_000;
/** When the schedule runs: after the night's planning (04:00) and before he studies. */
const SCHEDULE = { hour: 6, minute: 40 };

class Stop extends Error {}
const stop = (message: string): never => { throw new Stop(message); };
const say = (line: string) => console.log(line);
const hashOf = (text: string) => crypto.createHash("sha256").update(text).digest("hex");

// ── settings ────────────────────────────────────────────────────────────────────────────────────────────────────────
function readConfig(): Config {
  if (!fs.existsSync(CONFIG_PATH)) stop("Noch nicht eingerichtet. Einmal ausführen: npx tsx scripts/sync-obsidian.ts setup");
  const c = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) as Partial<Config>;
  if (!c.server || !c.token || !c.vault || !c.folder) stop(`${CONFIG_PATH} ist unvollständig — „setup“ noch einmal ausführen.`);
  return c as Config;
}
function writeConfig(c: Config): void {
  fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(c, null, 2)}\n`, { mode: 0o600 });
  fs.chmodSync(CONFIG_PATH, 0o600);
}
/** The folder the notes go to; the vault must be one (it has `.obsidian`), the folder one plain name inside it. */
function rootOf(c: Config): string {
  if (!fs.existsSync(path.join(c.vault, ".obsidian"))) stop(`„${c.vault}“ ist kein Obsidian-Vault (kein .obsidian-Ordner darin).`);
  if (!c.folder.trim() || /[\\/:]/.test(c.folder) || c.folder.startsWith(".")) stop(`Der Ordnername „${c.folder}“ geht nicht: ein einfacher Name ohne Schrägstrich.`);
  return path.join(c.vault, c.folder);
}

// ── the server ──────────────────────────────────────────────────────────────────────────────────────────────────────
async function ask<T>(c: Config, query: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${c.server.replace(/\/+$/, "")}/api/concepts/obsidian${query}`, { headers: { Authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(REQUEST_MS) });
  } catch (err) {
    return stop(`Der Server ${c.server} antwortet nicht (${err instanceof Error ? err.message : String(err)}).`);
  }
  if (res.status === 401) stop("Der Server kennt den Schlüssel nicht (401) — er ändert sich, wenn du die Kalender-Links erneuerst. Einmal „setup“ ausführen holt den neuen.");
  if (res.status === 403) stop("Konzept-Lernen ist für dieses Konto nicht freigeschaltet (403).");
  if (res.status === 404 && !query) stop("Der Server kennt den Export noch nicht (404): Er läuft noch auf einem Stand vor dem Obsidian-Export.");
  if (!res.ok) stop(`Der Server antwortet mit ${res.status} auf ${query || "den Index"}.`);
  const body = (await res.json()) as T & { v?: number };
  if (body.v !== EXPORT_VERSION) stop(`Der Server spricht Version ${body.v}, dieses Skript Version ${EXPORT_VERSION}: das Repo aktualisieren (git pull).`);
  return body;
}
async function fetchAll(c: Config, progress: boolean): Promise<{ index: Index; files: VaultFile[] }> {
  const index = await ask<Index>(c, "");
  const files = [...index.files];
  for (const [i, l] of index.lectures.entries()) {
    if (progress) process.stdout.write(`\r  Vorlesung ${i + 1} von ${index.lectures.length} …`);
    files.push(...(await ask<{ files: VaultFile[] }>(c, `?lecture=${encodeURIComponent(l.id)}`)).files);
  }
  if (progress && index.lectures.length) process.stdout.write("\r\x1b[K");
  return { index, files };
}

// ── the vault ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** A served path as a place under the folder: a relative `.md` path of plain segments — anything else is refused. */
function placeOf(root: string, rel: string): string {
  const parts = rel.split("/");
  const plain = (s: string) => s.length > 0 && s !== "." && s !== ".." && !s.startsWith(".") && !/[\\:\u0000]/.test(s);
  if (!rel.endsWith(".md") || !parts.every(plain) || parts[0] === ARCHIVE) stop(`Der Server nennt einen Pfad, den das Skript nicht schreibt: „${rel}“.`);
  return path.join(root, ...parts);
}
const readIf = (file: string): string | null => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);
function writeAtomic(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}
function readManifest(root: string): Manifest {
  const stored = readIf(path.join(root, MANIFEST));
  if (!stored) return { v: 1, syncedAt: null, files: {} };
  const m = JSON.parse(stored) as Manifest;
  return m.v === 1 && m.files && typeof m.files === "object" ? m : stop(`${path.join(root, MANIFEST)} ist nicht lesbar — nichts geändert.`);
}
/** Folders the sync emptied go; one holding anything but macOS's .DS_Store stays. */
function pruneUp(root: string, dir: string): void {
  for (let d = dir; d.startsWith(root + path.sep); d = path.dirname(d)) {
    const left = fs.existsSync(d) ? fs.readdirSync(d) : null;
    if (!left || left.some((n) => n !== ".DS_Store")) return;
    fs.rmSync(d, { recursive: true });
  }
}
function freeName(dir: string, base: string): string {
  for (let n = 1; ; n++) {
    const file = path.join(dir, n === 1 ? `${base}.md` : `${base} ${n}.md`);
    if (!fs.existsSync(file)) return file;
  }
}

interface Counts { created: number; changed: number; moved: number; removed: number; archived: number; same: number; skipped: string[] }

/** Bring the folder to `files`. `dry`: count and report, write nothing. */
function apply(root: string, files: VaultFile[], dry: boolean): Counts {
  const manifest = readManifest(root), next: Manifest = { v: 1, syncedAt: new Date().toISOString(), files: {} };
  const n: Counts = { created: 0, changed: 0, moved: 0, removed: 0, archived: 0, same: 0, skipped: [] };
  const wanted = new Map(files.map((f) => [f.id, f]));
  const targets = new Set<string>();
  for (const f of wanted.values()) {
    const target = placeOf(root, f.path), before = manifest.files[f.id];
    if (targets.has(target.toLowerCase())) stop(`Zwei Notizen wollen denselben Platz: „${f.path}“ — nichts geändert.`);
    targets.add(target.toLowerCase());
    // its old place, when the note moved (a rename, another lecture): carry the file, his part with it
    const old = before && before.path !== f.path ? path.join(root, ...before.path.split("/")) : null;
    const carried = old && fs.existsSync(old) && noteIdOf(fs.readFileSync(old, "utf8")) === f.id ? old : null;
    const there = readIf(target);
    if (there !== null && noteIdOf(there) !== f.id) { n.skipped.push(f.path); if (before) next.files[f.id] = before; continue; }   // not ours: never overwritten
    const existing = there ?? (carried ? fs.readFileSync(carried, "utf8") : null);
    const text = withUserPart(f.body, existing);
    next.files[f.id] = { path: f.path, hash: hashOf(f.body) };
    if (carried && there === null) n.moved++;
    else if (there === null) n.created++;
    else if (there === text) { n.same++; continue; }
    else n.changed++;
    if (dry) continue;
    writeAtomic(target, text);
    // the old file goes once the new one stands — unless both existed and the old one holds words of his
    if (carried && (there === null || !userPartOf(fs.readFileSync(carried, "utf8")).trim())) { fs.rmSync(carried); pruneUp(root, path.dirname(carried)); }
  }
  // notes whose row is gone: delete ours; one he wrote in moves to the archive
  for (const [id, before] of Object.entries(manifest.files)) {
    if (wanted.has(id)) continue;
    const file = path.join(root, ...before.path.split("/")), text = readIf(file);
    if (text === null || noteIdOf(text) !== id) continue;
    const mine = userPartOf(text).trim().length > 0;
    if (mine) n.archived++; else n.removed++;
    if (dry) continue;
    if (mine) { const to = freeName(path.join(root, ARCHIVE), path.basename(file, ".md")); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(file, to); }
    else fs.rmSync(file);
    pruneUp(root, path.dirname(file));
  }
  if (!dry) writeAtomic(path.join(root, MANIFEST), `${JSON.stringify(next, null, 1)}\n`);
  return n;
}

async function sync(dry: boolean): Promise<void> {
  const c = readConfig(), root = rootOf(c), tty = process.stdout.isTTY === true;
  const { files } = await fetchAll(c, tty);
  const n = apply(root, files, dry);
  const parts = [`${n.created} neu`, `${n.changed} geändert`, `${n.moved} verschoben`, `${n.removed} gelöscht`, `${n.archived} ins Archiv`, `${n.same} unverändert`];
  say(`${new Date().toISOString()}  ${dry ? "Probelauf, nichts geschrieben" : `Abgeglichen: ${root}`} — ${parts.join(" · ")}`);
  for (const p of n.skipped) say(`  übersprungen (dort liegt eine eigene Notiz von dir): ${p}`);
}

// ── setup, schedule, colours ────────────────────────────────────────────────────────────────────────────────────────
/** One line from the terminal; `hidden` echoes nothing (the key). */
function prompt(question: string, hidden = false, shown: () => void = () => {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY) return reject(new Stop("„setup“ braucht ein Terminal (es fragt nach dem Schlüssel)."));
    let typed = "";
    input.setRawMode(hidden);   // before the question shows: nothing typed after it is ever echoed
    input.resume();
    input.setEncoding("utf8");
    process.stdout.write(question);
    shown();
    const done = (value: string) => { input.removeListener("data", onData); input.setRawMode(false); input.pause(); if (hidden) process.stdout.write("\n"); resolve(value.trim()); };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\u0003") { input.setRawMode(false); process.stdout.write("\n"); return reject(new Stop("Abgebrochen.")); }
        if (ch === "\r" || ch === "\n") return done(typed);
        if (ch === "\u007f" || ch === "\b") typed = typed.slice(0, -1);
        else typed += ch;
      }
    };
    input.on("data", onData);
  });
}
/** The vaults Obsidian knows on this Mac, the open one first. */
function knownVaults(): string[] {
  try {
    const stored = JSON.parse(fs.readFileSync(path.join(os.homedir(), "Library", "Application Support", "obsidian", "obsidian.json"), "utf8")) as { vaults?: Record<string, { path?: string; open?: boolean }> };
    return Object.values(stored.vaults ?? {}).filter((v) => typeof v.path === "string").sort((a, b) => Number(!!b.open) - Number(!!a.open)).map((v) => v.path as string);
  } catch { return []; }
}
async function setup(): Promise<void> {
  const had = fs.existsSync(CONFIG_PATH) ? (JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) as Partial<Config>) : {};
  const vaultDefault = had.vault ?? knownVaults()[0] ?? "";
  const vault = (await prompt(`Obsidian-Vault${vaultDefault ? ` [${vaultDefault}]` : ""}: `)) || vaultDefault;
  const folder = (await prompt(`Ordner im Vault [${had.folder ?? DEFAULT_FOLDER}]: `)) || had.folder || DEFAULT_FOLDER;
  const server = (await prompt(`Adresse der App (https://…)${had.server ? ` [${had.server}]` : ""}: `)) || had.server || "";
  if (!server) stop("Die Adresse der App wird gebraucht (die, unter der du sie im Browser öffnest).");
  // the read-only key: the app shows it to him, signed in, on a page of its own — never typed, never on screen here
  const page = `${server.replace(/\/+$/, "")}/api/concepts/obsidian?connect`;
  const where = `\nDein Lese-Schlüssel steht auf dieser Seite (im Browser, in dem du in der App angemeldet bist):\n  ${page}\nDie eine Zeile dort kopieren und hier einfügen — die Eingabe bleibt unsichtbar.\n`;
  const openPage = () => { if (process.platform === "darwin" && !process.env.LERNEN_NO_BROWSER) { try { execFileSync("open", [page], { stdio: "ignore" }); } catch { /* he opens it himself */ } } };
  // the terminal stops echoing before a word of this shows, so a key pasted early is never on screen either
  const token = (await prompt(`${where}Lese-Schlüssel${had.token ? " [Enter = den gespeicherten behalten]" : ""}: `, true, openPage)) || had.token || "";
  if (!vault || !token) stop("Vault und Schlüssel werden beide gebraucht.");
  const c: Config = { server, token, vault: path.resolve(vault.replace(/^~(?=\/|$)/, os.homedir())), folder };
  rootOf(c);
  const index = await ask<Index>(c, "");
  writeConfig(c);
  say(`Verbunden: ${index.lectures.length} Vorlesungen. Gespeichert in ${CONFIG_PATH} (nur für dich lesbar).`);
  say("Weiter: „npx tsx scripts/sync-obsidian.ts“ gleicht jetzt ab · „… plugin“ lässt Obsidian es künftig selbst tun · „… colors“ färbt die Karte.");
}
function schedule(on: boolean): void {
  if (process.platform !== "darwin") stop("Der Zeitplan ist ein macOS-LaunchAgent.");
  const script = fileURLToPath(import.meta.url), repo = path.dirname(path.dirname(script)), uid = String(os.userInfo().uid);
  try { execFileSync("launchctl", ["bootout", `gui/${uid}/${AGENT_LABEL}`], { stdio: "ignore" }); } catch { /* not loaded */ }
  if (!on) { fs.rmSync(AGENT_PATH, { force: true }); say("Zeitplan entfernt."); return; }
  if (script.includes(`${path.sep}.claude${path.sep}worktrees${path.sep}`)) stop("Aus dem Haupt-Checkout einrichten, nicht aus einem Worktree (der verschwindet wieder).");
  readConfig();
  const tsx = path.join(repo, "node_modules", "tsx", "dist", "cli.mjs");
  if (!fs.existsSync(tsx)) stop(`${tsx} fehlt — im Repo „npm install“ ausführen.`);
  const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${AGENT_LABEL}</string>
  <key>ProgramArguments</key><array>${[process.execPath, tsx, script].map((a) => `<string>${xml(a)}</string>`).join("")}</array>
  <key>WorkingDirectory</key><string>${xml(repo)}</string>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>${SCHEDULE.hour}</integer><key>Minute</key><integer>${SCHEDULE.minute}</integer></dict>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>${xml(LOG_PATH)}</string>
  <key>StandardErrorPath</key><string>${xml(LOG_PATH)}</string>
</dict></plist>
`;
  fs.mkdirSync(path.dirname(AGENT_PATH), { recursive: true });
  fs.writeFileSync(AGENT_PATH, plist);
  execFileSync("launchctl", ["bootstrap", `gui/${uid}`, AGENT_PATH], { stdio: "inherit" });
  say(`Zeitplan aktiv: täglich ${SCHEDULE.hour}:${String(SCHEDULE.minute).padStart(2, "0")} Uhr und bei jeder Anmeldung (holt eine verschlafene Zeit nach). Protokoll: ${LOG_PATH}`);
  say("Fragt macOS, ob „node“ auf den Dokumente-Ordner zugreifen darf: erlauben — sonst kann der Abgleich nicht schreiben.");
}
async function colors(): Promise<void> {
  const c = readConfig();
  rootOf(c);
  const file = path.join(c.vault, ".obsidian", "graph.json");
  let running = false;
  try { running = execFileSync("pgrep", ["-x", "Obsidian"], { encoding: "utf8" }).trim().length > 0; } catch { /* not running */ }
  if (running) stop("Obsidian läuft und würde die Einstellung beim Beenden überschreiben: Obsidian beenden, dann noch einmal.");
  const { colors: groups } = await ask<Index>(c, "");
  const graph = (readIf(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {}) as { colorGroups?: { query: string; color: { a: number; rgb: number } }[] };
  const ours = new Set(groups.map((g) => g.query));
  graph.colorGroups = [...groups.map((g) => ({ query: g.query, color: { a: 1, rgb: g.rgb } })), ...(graph.colorGroups ?? []).filter((g) => !ours.has(g.query))];
  if (readIf(file) !== null && !fs.existsSync(`${file}.vor-lernen`)) fs.copyFileSync(file, `${file}.vor-lernen`);
  writeAtomic(file, JSON.stringify(graph, null, 2));
  say(`Farbgruppen gesetzt (${groups.length}). Die Einstellung von vorher: ${file}.vor-lernen`);
}
/** The plugin (`public/obsidian/lernen-sync`) into this vault, with these settings: Obsidian then syncs by itself when it opens. */
function installPlugin(): void {
  const c = readConfig();
  rootOf(c);
  const source = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "public", "obsidian", PLUGIN_ID);
  const target = path.join(c.vault, ".obsidian", "plugins", PLUGIN_ID), dataFile = path.join(target, "data.json");
  fs.mkdirSync(target, { recursive: true });
  for (const name of ["manifest.json", "main.js"]) fs.copyFileSync(path.join(source, name), path.join(target, name));
  const had = readIf(dataFile) ? (JSON.parse(fs.readFileSync(dataFile, "utf8")) as Record<string, unknown>) : { auto: true, lastSync: 0, lastResult: "" };
  fs.writeFileSync(dataFile, `${JSON.stringify({ ...had, server: c.server.replace(/\/+$/, ""), key: c.token, folder: c.folder }, null, 2)}\n`, { mode: 0o600 });
  const listFile = path.join(c.vault, ".obsidian", "community-plugins.json");
  const enabled = readIf(listFile) ? (JSON.parse(fs.readFileSync(listFile, "utf8")) as string[]) : [];
  if (!enabled.includes(PLUGIN_ID)) writeAtomic(listFile, `${JSON.stringify([...enabled, PLUGIN_ID], null, 2)}\n`);
  say(`Plugin „Lernen Sync“ liegt in ${target}.`);
  say("Obsidian einmal neu starten. Fragt es nach Community-Plugins: einschalten. Danach gleicht es beim Öffnen von selbst ab (und über das Kreispfeil-Symbol).");
}
function status(): void {
  const c = readConfig(), root = rootOf(c), m = readManifest(root);
  say(`Vault: ${c.vault}\nOrdner: ${c.folder}\nApp: ${c.server}\nLese-Schlüssel: gespeichert (${CONFIG_PATH})`);
  say(`Letzter Abgleich: ${m.syncedAt ?? "noch keiner"} · ${Object.keys(m.files).length} Notizen`);
  say(`Zeitplan: ${fs.existsSync(AGENT_PATH) ? `aktiv (${AGENT_PATH})` : "nicht eingerichtet"}`);
}

async function main(): Promise<void> {
  const [command = "sync", ...rest] = process.argv.slice(2).filter((a) => a !== "--dry-run");
  const dry = process.argv.includes("--dry-run");
  if (rest.length) stop(`Unbekannt: ${rest.join(" ")}`);
  if (command === "sync") return sync(dry);
  if (command === "setup") return setup();
  if (command === "schedule") return schedule(true);
  if (command === "unschedule") return schedule(false);
  if (command === "colors") return colors();
  if (command === "plugin") return installPlugin();
  if (command === "status") return status();
  stop(`Unbekannt: ${command} — setup · sync · --dry-run · schedule · unschedule · colors · plugin · status`);
}
main().catch((err) => {
  console.error(err instanceof Stop ? `${new Date().toISOString()}  ${err.message}` : err);
  process.exit(1);
});
