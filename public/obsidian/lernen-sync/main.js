/*
 * Lernen Sync — an Obsidian plugin (desktop and mobile). It keeps one folder of the vault in step with the study app:
 * GET <server>/api/concepts/obsidian gives the index, ?lecture=<id> one lecture's notes; this file writes them.
 * No build step: Obsidian loads this file as it is. The app serves it (GET /api/concepts/obsidian?plugin, zipped, with
 * the account's read-only key in data.json), and scripts/sync-obsidian.ts does the same job from a Mac's shell.
 *
 * WHAT IT MAY TOUCH. Only notes inside its folder that carry `lernen_id` in their properties — the notes the app wrote.
 * A note of the user's own is never overwritten, moved or deleted, wherever it sits.
 * THE USER'S PART. Everything below the mark's line is carried over on every rewrite and every move. A note whose row
 * is gone is deleted (to Obsidian's trash) only when nothing was written in it; otherwise it moves to `_Archiv`.
 * ALL OR NOTHING. Every lecture is fetched before the first note is written; one failed request leaves the vault alone.
 *
 * `syncVault` works through a small `io` object and knows nothing of Obsidian: tests/test-obsidian-plugin.ts runs it on
 * an in-memory vault. The three text helpers mirror src/lib/concepts/obsidian-user-part.ts — the suite holds them equal.
 */
"use strict";
const obsidian = require("obsidian");

const EXPORT_VERSION = 1;
const MARK_START = "%% lernen:ab-hier-deins";
const ARCHIVE = "_Archiv";
const STALE_MS = 6 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DEFAULTS = { server: "", key: "", folder: "Lernen", auto: true, lastSync: 0, lastResult: "" };

/* ── the three text helpers (mirrors of obsidian-user-part.ts) ───────────────────────────────────────────────────── */
function userPartOf(existing) {
  const at = existing.indexOf(MARK_START);
  if (at < 0) return "";
  const end = existing.indexOf("\n", at);
  const rest = end < 0 ? "" : existing.slice(end + 1);
  return rest.trim() ? rest : "";
}
function withUserPart(generated, existing) {
  const mine = existing === null ? "" : userPartOf(existing);
  return mine ? generated.replace(/\n+$/, "\n") + mine.replace(/^\n+/, "") : generated;
}
function noteIdOf(existing) {
  if (!existing.startsWith("---\n")) return null;
  const end = existing.indexOf("\n---", 4);
  const found = /^lernen_id: "([^"\n]+)"$/m.exec(end < 0 ? "" : existing.slice(0, end));
  return found ? found[1] : null;
}

/* ── the sync, free of Obsidian ──────────────────────────────────────────────────────────────────────────────────── */
class SyncError extends Error {
  constructor(code, detail) { super(code); this.code = code; this.detail = detail || ""; }
}
/** A served path is a relative `.md` path of plain segments, never the archive's — anything else ends the sync. */
function isSafePath(rel) {
  const parts = String(rel).split("/");
  const plain = (s) => s.length > 0 && s !== "." && s !== ".." && !s.startsWith(".") && !/[\\:\u0000]/.test(s);
  return typeof rel === "string" && rel.endsWith(".md") && parts.every(plain) && parts[0] !== ARCHIVE;
}
async function ask(io, query) {
  let res;
  try { res = await io.fetchJson(query); } catch (err) { throw new SyncError("offline", err && err.message); }
  if (res.status === 401) throw new SyncError("key");
  if (res.status === 403) throw new SyncError("grant");
  if (res.status !== 200 || !res.json) throw new SyncError("server", String(res.status));
  if (res.json.v !== EXPORT_VERSION) throw new SyncError("version", String(res.json.v));
  return res.json;
}
/** Every note of the account, or a SyncError — before anything is written. */
async function fetchAll(io) {
  const index = await ask(io, "");
  const files = index.files.slice();
  for (const l of index.lectures) files.push(...(await ask(io, "?lecture=" + encodeURIComponent(l.id))).files);
  const wanted = new Map(), targets = new Set();
  for (const f of files) {
    if (!f || typeof f.id !== "string" || typeof f.body !== "string" || !isSafePath(f.path)) throw new SyncError("path", f && String(f.path));
    if (wanted.has(f.id)) continue;
    if (targets.has(f.path.toLowerCase())) throw new SyncError("path", f.path);
    targets.add(f.path.toLowerCase());
    wanted.set(f.id, f);
  }
  return wanted;
}
function freeArchivePath(taken, base) {
  for (let n = 1; ; n++) {
    const p = ARCHIVE + "/" + (n === 1 ? base : base + " " + n) + ".md";
    if (!taken.has(p.toLowerCase())) { taken.add(p.toLowerCase()); return p; }
  }
}

/**
 * Bring the folder to the server's notes. `io`: fetchJson(query) → {status, json} · list() → every .md path under the
 * folder, relative to it · read(rel) → text or null · write(rel, text) · move(from, to) · remove(rel) · prune().
 */
async function syncVault(io) {
  const wanted = await fetchAll(io);
  const n = { created: 0, changed: 0, moved: 0, removed: 0, archived: 0, same: 0, skipped: [] };
  // the notes of ours that are there, by the row each stands for (the archive is never read again)
  const mine = new Map(), archiveTaken = new Set();
  for (const rel of (await io.list()).slice().sort()) {
    if (rel.startsWith(ARCHIVE + "/")) { archiveTaken.add(rel.toLowerCase()); continue; }
    const text = await io.read(rel), id = text === null ? null : noteIdOf(text);
    if (id) mine.set(id, (mine.get(id) || []).concat(rel));
  }
  const retire = async (rel) => {
    const text = await io.read(rel);
    if (text === null) return;
    if (userPartOf(text).trim()) { await io.move(rel, freeArchivePath(archiveTaken, rel.split("/").pop().replace(/\.md$/, ""))); n.archived++; }
    else { await io.remove(rel); n.removed++; }
  };
  /** Put one note in its place; false when the place holds another note of OURS that has yet to move away. */
  const place = async (f, lastTry) => {
    const others = (mine.get(f.id) || []).filter((p) => p !== f.path);
    let existing = await io.read(f.path), moved = false;
    const holder = existing === null ? null : noteIdOf(existing);
    if (existing !== null && holder !== f.id) {
      if (holder && wanted.has(holder) && !lastTry) return false;
      n.skipped.push(f.path);   // not ours (or two of ours swapping names: the next sync settles it): never touched
      return true;
    }
    if (existing === null && others.length) {   // the note moved (a rename, another lecture): carry the file, his part with it
      await io.move(others[0], f.path);
      existing = await io.read(f.path);
      moved = true;
      others.shift();
    }
    const text = withUserPart(f.body, existing);
    if (existing === null) { await io.write(f.path, text); n.created++; }
    else if (existing !== text) { await io.write(f.path, text); if (moved) n.moved++; else n.changed++; }
    else if (moved) n.moved++;
    else n.same++;
    mine.set(f.id, [f.path]);
    for (const rest of others) await retire(rest);   // an older copy of the same row
    return true;
  };
  const waiting = [];
  for (const f of wanted.values()) if (!(await place(f, false))) waiting.push(f);
  for (const f of waiting) await place(f, true);
  for (const [id, paths] of Array.from(mine)) if (!wanted.has(id)) for (const rel of paths) await retire(rel);
  await io.prune();
  return n;
}

/* ── Obsidian ────────────────────────────────────────────────────────────────────────────────────────────────────── */
const isGerman = () => {
  const lang = typeof obsidian.getLanguage === "function" ? obsidian.getLanguage() : (window.localStorage.getItem("language") || "en");
  return String(lang).toLowerCase().startsWith("de");
};
const TEXT = {
  name: { de: "Lernen abgleichen", en: "Sync study notes" },
  running: { de: "Lernen: gleiche ab …", en: "Study notes: syncing …" },
  done: { de: "Lernen: {c} neu · {u} geändert · {m} verschoben · {r} entfernt", en: "Study notes: {c} new · {u} changed · {m} moved · {r} removed" },
  upToDate: { de: "Lernen: alles aktuell.", en: "Study notes: up to date." },
  skipped: { de: "{n} übersprungen (dort liegt eine eigene Notiz von dir)", en: "{n} skipped (a note of your own sits there)" },
  setup: { de: "Lernen: erst Adresse und Schlüssel in den Einstellungen eintragen.", en: "Study notes: enter the address and key in the settings first." },
  offline: { de: "Lernen: keine Verbindung zur App.", en: "Study notes: the app cannot be reached." },
  key: { de: "Lernen: Der Schlüssel gilt nicht mehr — in den Einstellungen den neuen einfügen.", en: "Study notes: the key is no longer valid — paste the new one in the settings." },
  grant: { de: "Lernen: Konzept-Lernen ist für dieses Konto nicht freigeschaltet.", en: "Study notes: concept learning is not unlocked for this account." },
  server: { de: "Lernen: Die App antwortet mit einem Fehler ({d}). Nichts geändert.", en: "Study notes: the app answered with an error ({d}). Nothing changed." },
  version: { de: "Lernen: Das Plugin ist zu alt für die App — neu herunterladen.", en: "Study notes: the plugin is too old for the app — download it again." },
  path: { de: "Lernen: Die App nennt einen Pfad, den das Plugin nicht schreibt. Nichts geändert.", en: "Study notes: the app named a path the plugin will not write. Nothing changed." },
  sServer: { de: "Adresse der App", en: "App address" },
  sServerDesc: { de: "Wo deine Lern-App läuft, mit https://", en: "Where your study app runs, with https://" },
  sKey: { de: "Lese-Schlüssel", en: "Read-only key" },
  sKeyDesc: { de: "Die eine Zeile von <Adresse>/api/concepts/obsidian?connect (in der App angemeldet). Er kann nur lesen.", en: "The one line shown at <address>/api/concepts/obsidian?connect (signed in to the app). It can only read." },
  sFolder: { de: "Ordner", en: "Folder" },
  sFolderDesc: { de: "Hier schreibt das Plugin. Nur Notizen, die die App geschrieben hat, werden je angefasst.", en: "The plugin writes here. Only notes the app wrote are ever touched." },
  sAuto: { de: "Von selbst abgleichen", en: "Sync by itself" },
  sAutoDesc: { de: "Beim Öffnen von Obsidian, wenn der letzte Abgleich mehr als 6 Stunden her ist.", en: "When Obsidian opens, if the last sync is more than 6 hours old." },
  sNow: { de: "Jetzt abgleichen", en: "Sync now" },
  sLast: { de: "Letzter Abgleich: {d}", en: "Last sync: {d}" },
  sNever: { de: "noch keiner", en: "none yet" },
  sColors: { de: "Karte einfärben", en: "Colour the map" },
  sColorsDesc: { de: "Setzt Farbgruppen im Graphen: Module und Vorlesungen als Knoten, Konzepte nach ihrem Stand.", en: "Sets colour groups in the graph: modules and lectures as hubs, concepts by their state." },
  sColorsDo: { de: "Farben setzen", en: "Set colours" },
  colorsOpen: { de: "Lernen: Bitte zuerst die Graph-Ansicht schließen, dann noch einmal.", en: "Study notes: close the graph view first, then try again." },
  colorsDone: { de: "Lernen: Farbgruppen gesetzt — Graph-Ansicht öffnen.", en: "Study notes: colour groups set — open the graph view." },
};
const t = (key, vars) => Object.entries(vars || {}).reduce((s, [k, v]) => s.replace("{" + k + "}", String(v)), isGerman() ? TEXT[key].de : TEXT[key].en);

/** `io` on a vault: every change goes through Obsidian's own file API, so links and the graph follow at once. */
function vaultIo(app, settings) {
  const { TFile, TFolder, normalizePath, requestUrl } = obsidian;
  const root = normalizePath(settings.folder);
  const full = (rel) => normalizePath(root + "/" + rel);
  const fileAt = (rel) => { const f = app.vault.getAbstractFileByPath(full(rel)); return f instanceof TFile ? f : null; };
  const makeFolders = async (path) => {
    const parts = path.split("/").slice(0, -1);
    for (let i = 1; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join("/");
      if (!app.vault.getAbstractFileByPath(dir)) { try { await app.vault.createFolder(dir); } catch { /* it exists */ } }
    }
  };
  const pruneFolder = async (folder) => {
    for (const child of folder.children.slice()) if (child instanceof TFolder) await pruneFolder(child);
    if (folder.path !== root && folder.children.length === 0) await app.vault.delete(folder);
  };
  return {
    async fetchJson(query) {
      const res = await requestUrl({ url: settings.server.replace(/\/+$/, "") + "/api/concepts/obsidian" + query, headers: { Authorization: "Bearer " + settings.key }, throw: false });
      let json = null;
      try { json = res.json; } catch { /* not JSON */ }
      return { status: res.status, json };
    },
    async list() {
      const prefix = root + "/";
      return app.vault.getMarkdownFiles().map((f) => f.path).filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length));
    },
    async read(rel) { const f = fileAt(rel); return f ? app.vault.read(f) : null; },
    async write(rel, text) {
      const f = fileAt(rel);
      if (f) return void (await app.vault.modify(f, text));
      await makeFolders(full(rel));
      await app.vault.create(full(rel), text);
    },
    async move(from, to) {
      const f = fileAt(from);
      if (!f) return;
      await makeFolders(full(to));
      await app.fileManager.renameFile(f, full(to));   // links in his own notes follow the note
    },
    async remove(rel) {
      const f = fileAt(rel);
      if (!f) return;
      if (typeof app.fileManager.trashFile === "function") await app.fileManager.trashFile(f); else await app.vault.trash(f, false);
    },
    async prune() { const folder = app.vault.getAbstractFileByPath(root); if (folder instanceof TFolder) await pruneFolder(folder); },
  };
}

class LernenSyncPlugin extends obsidian.Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.running = false;
    this.addCommand({ id: "sync-now", name: t("name"), callback: () => this.sync(true) });
    this.addRibbonIcon("refresh-cw", t("name"), () => this.sync(true));
    this.addSettingTab(new LernenSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => this.syncIfStale());
    this.registerInterval(window.setInterval(() => this.syncIfStale(), HOUR_MS));
  }
  ready() { return !!(this.settings.server.trim() && this.settings.key.trim() && this.settings.folder.trim()); }
  syncIfStale() { if (this.settings.auto && this.ready() && Date.now() - (this.settings.lastSync || 0) > STALE_MS) this.sync(false); }
  /** One sync. `byHand`: he asked for it — say what happened even when nothing changed. */
  async sync(byHand) {
    if (this.running) return;
    if (!this.ready()) { if (byHand) new obsidian.Notice(t("setup")); return; }
    this.running = true;
    const progress = byHand ? new obsidian.Notice(t("running"), 0) : null;
    let line;
    try {
      const n = await syncVault(vaultIo(this.app, this.settings));
      const touched = n.created + n.changed + n.moved + n.removed + n.archived;
      line = touched ? t("done", { c: n.created, u: n.changed, m: n.moved, r: n.removed + n.archived }) : t("upToDate");
      if (n.skipped.length) line += " · " + t("skipped", { n: n.skipped.length });
      this.settings.lastSync = Date.now();
      if (byHand || touched || n.skipped.length) new obsidian.Notice(line, 8000);
    } catch (err) {
      const code = err instanceof SyncError && TEXT[err.code] ? err.code : "server";
      line = t(code, { d: err instanceof SyncError ? err.detail : String(err && err.message) });
      if (!(err instanceof SyncError)) console.error("[lernen-sync]", err);
      if (byHand || code !== "offline") new obsidian.Notice(line, 10000);   // a phone without a network stays quiet
    } finally {
      if (progress) progress.hide();
      this.running = false;
    }
    this.settings.lastResult = line;
    await this.saveData(this.settings);
  }
  /** The graph view's colour groups, as the app names them (the view reads its file when it opens). */
  async setColors() {
    if (!this.ready()) return void new obsidian.Notice(t("setup"));
    if (this.app.workspace.getLeavesOfType("graph").length) return void new obsidian.Notice(t("colorsOpen"));
    try {
      const index = await ask(vaultIo(this.app, this.settings), "");
      const file = obsidian.normalizePath(this.app.vault.configDir + "/graph.json"), adapter = this.app.vault.adapter;
      const graph = (await adapter.exists(file)) ? JSON.parse(await adapter.read(file)) : {};
      const ours = new Set(index.colors.map((g) => g.query));
      graph.colorGroups = index.colors.map((g) => ({ query: g.query, color: { a: 1, rgb: g.rgb } })).concat((graph.colorGroups || []).filter((g) => !ours.has(g.query)));
      await adapter.write(file, JSON.stringify(graph, null, 2));
      new obsidian.Notice(t("colorsDone"), 8000);
    } catch (err) {
      const code = err instanceof SyncError && TEXT[err.code] ? err.code : "server";
      new obsidian.Notice(t(code, { d: err instanceof SyncError ? err.detail : String(err && err.message) }), 10000);
    }
  }
}

class LernenSettingTab extends obsidian.PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl } = this, plugin = this.plugin, s = plugin.settings;
    containerEl.empty();
    const save = async () => { await plugin.saveData(s); };
    new obsidian.Setting(containerEl).setName(t("sServer")).setDesc(t("sServerDesc"))
      .addText((x) => x.setPlaceholder("https://…").setValue(s.server).onChange(async (v) => { s.server = v.trim(); await save(); }));
    new obsidian.Setting(containerEl).setName(t("sKey")).setDesc(t("sKeyDesc"))
      .addText((x) => { x.inputEl.type = "password"; x.setValue(s.key).onChange(async (v) => { s.key = v.trim(); await save(); }); });
    new obsidian.Setting(containerEl).setName(t("sFolder")).setDesc(t("sFolderDesc"))
      .addText((x) => x.setValue(s.folder).onChange(async (v) => { const name = v.trim().replace(/^\/+|\/+$/g, ""); if (name && !name.startsWith(".")) { s.folder = name; await save(); } }));
    new obsidian.Setting(containerEl).setName(t("sAuto")).setDesc(t("sAutoDesc"))
      .addToggle((x) => x.setValue(s.auto).onChange(async (v) => { s.auto = v; await save(); }));
    const last = s.lastSync ? new Date(s.lastSync).toLocaleString() : t("sNever");
    new obsidian.Setting(containerEl).setName(t("sNow")).setDesc(t("sLast", { d: last }) + (s.lastResult ? " — " + s.lastResult : ""))
      .addButton((b) => b.setButtonText(t("sNow")).setCta().onClick(async () => { await plugin.sync(true); this.display(); }));
    new obsidian.Setting(containerEl).setName(t("sColors")).setDesc(t("sColorsDesc"))
      .addButton((b) => b.setButtonText(t("sColorsDo")).onClick(() => plugin.setColors()));
  }
}

module.exports = LernenSyncPlugin;
module.exports.engine = { syncVault, userPartOf, withUserPart, noteIdOf, isSafePath, SyncError, MARK_START, ARCHIVE, EXPORT_VERSION, DEFAULTS };
