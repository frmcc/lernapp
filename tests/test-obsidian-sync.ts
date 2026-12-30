// @suite obsidian
// The Obsidian export, file 4 of 5: the sync script on a temporary home and vault, against a local server (scripts/sync-obsidian.ts)
/*
 * §6 of the suite (its plan: tests/test-obsidian.ts). The script runs as he runs it (`tsx scripts/sync-obsidian.ts`), with
 * HOME pointing at a temporary folder: only its own files, his part kept through rewrite and move, the archive, a note of
 * his own never overwritten, all or nothing, refused paths. No network beyond 127.0.0.1.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import * as U from "../src/lib/concepts/obsidian-user-part";
import * as Vault from "../src/lib/concepts/obsidian-vault";
import { check, finish } from "./obsidian-harness";

const run = promisify(execFile);

async function syncScript() {
  console.log("§6 the sync script");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "obsidian-sync-")), vaultDir = path.join(home, "vault"), root = path.join(vaultDir, "Lernen");
  fs.mkdirSync(path.join(vaultDir, ".obsidian"), { recursive: true });
  const note = (id: string, rel: string, text: string) => ({ id, path: rel, body: Vault.closeNote([Vault.properties([["lernen_id", id]]), text], true) });
  const state = { index: [note("start", "Lernen · Start.md", "# Start")], lectures: { l1: [note("lecture:l1", "S/M/VL 01/VL 01.md", "# VL 01"), note("concept:var", "S/M/VL 01/Varianz.md", "# Varianz"), note("concept:sd", "S/M/VL 01/Standardabweichung.md", "# SD")] } as Record<string, ReturnType<typeof note>[]>,
    fail: "" as string, seenAuth: [] as (string | undefined)[] };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    state.seenAuth.push(req.headers.authorization);
    const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== "Bearer the-token") return send(401, { error: "Unauthorized" });
    const lecture = url.searchParams.get("lecture");
    if (lecture === null) return send(200, { v: 1, files: state.index, lectures: Object.keys(state.lectures).map((id) => ({ id, path: "x" })), colors: [] });
    if (lecture === state.fail) return send(500, { error: "boom" });
    return send(200, { v: 1, files: state.lectures[lecture] ?? [] });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const config = path.join(home, ".config", "lernen", "obsidian.json");
  const configure = (token: string) => { fs.mkdirSync(path.dirname(config), { recursive: true }); fs.writeFileSync(config, JSON.stringify({ server: `http://127.0.0.1:${port}`, token, vault: vaultDir, folder: "Lernen" })); };
  const sync = async (...args: string[]) => {
    try {
      const r = await run(process.execPath, [path.join("node_modules", "tsx", "dist", "cli.mjs"), path.join("scripts", "sync-obsidian.ts"), ...args], { env: { ...process.env, HOME: home } });
      return { code: 0, out: r.stdout + r.stderr };
    } catch (err) { const e = err as { code?: number; stdout?: string; stderr?: string }; return { code: e.code ?? 1, out: `${e.stdout ?? ""}${e.stderr ?? ""}` }; }
  };
  const read = (rel: string) => { const f = path.join(root, rel); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
  const tree = () => { const out: string[] = []; const walk = (d: string) => { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else out.push(path.relative(root, f)); } }; if (fs.existsSync(root)) walk(root); return out; };
  try {
    check("without settings it says how to set up, and writes nothing", (await sync()).out.includes("setup") && !fs.existsSync(root));
    configure("wrong");
    const denied = await sync();
    check("a token the server does not know: it stops with what to do, nothing written", denied.code === 1 && denied.out.includes("401") && !fs.existsSync(root), denied.out);
    configure("the-token");
    const dry = await sync("--dry-run");
    check("a dry run counts and writes nothing", dry.code === 0 && dry.out.includes("4 neu") && dry.out.includes("nichts geschrieben") && !fs.existsSync(root), dry.out);
    const first = await sync();
    check("the first sync writes every note and its manifest; the token goes only as a header", first.code === 0 && first.out.includes("4 neu · 0 geändert")
      && JSON.stringify(tree()) === JSON.stringify([".lernen-sync.json", "Lernen · Start.md", "S/M/VL 01/Standardabweichung.md", "S/M/VL 01/VL 01.md", "S/M/VL 01/Varianz.md"])
      && state.seenAuth.every((a) => a === "Bearer the-token" || a === "Bearer wrong") && !JSON.stringify(read(".lernen-sync.json")).includes("the-token"), [first.out, tree()]);
    const stamp = fs.statSync(path.join(root, "S/M/VL 01/Varianz.md")).mtimeMs;
    const again = await sync();
    check("a second sync of the same notes rewrites none", again.out.includes("0 neu · 0 geändert · 0 verschoben · 0 gelöscht · 0 ins Archiv · 4 unverändert") && fs.statSync(path.join(root, "S/M/VL 01/Varianz.md")).mtimeMs === stamp, again.out);

    // he writes in two notes; the server changes one and moves it, and drops the other two concepts
    fs.appendFileSync(path.join(root, "S/M/VL 01/Varianz.md"), "\nMein Merksatz: durch n − 1.\n");
    fs.appendFileSync(path.join(root, "S/M/VL 01/Standardabweichung.md"), "Wurzel ziehen!\n");
    state.lectures.l1 = [note("lecture:l1", "S/M/VL 01/VL 01.md", "# VL 01"), note("concept:var", "S/M/VL 01/Varianz.md", "# Varianz\nneu gebaut"), note("concept:sd", "S/M/VL 01/Standardabweichung.md", "# SD")];
    const changed = await sync();
    check("a rewritten note keeps what he wrote under the mark", changed.out.includes("1 geändert") && !!read("S/M/VL 01/Varianz.md")?.includes("neu gebaut") && !!read("S/M/VL 01/Varianz.md")?.endsWith(`${U.USER_MARK}\nMein Merksatz: durch n − 1.\n`), read("S/M/VL 01/Varianz.md"));
    state.lectures.l1 = [note("lecture:l1", "S/M/VL 02 neu/VL 02 neu.md", "# VL 02"), note("concept:var", "S/M/VL 02 neu/Varianz (M).md", "# Varianz\nneu gebaut")];
    const moved = await sync();
    check("a moved note takes his part along, the emptied folder goes", moved.out.includes("2 verschoben") && read("S/M/VL 01/Varianz.md") === null && !fs.existsSync(path.join(root, "S/M/VL 01"))
      && !!read("S/M/VL 02 neu/Varianz (M).md")?.endsWith("Mein Merksatz: durch n − 1.\n"), [moved.out, tree()]);
    check("a note whose concept is gone: with his words it moves to the archive, never deleted", moved.out.includes("0 gelöscht · 1 ins Archiv") && !!read("_Archiv/Standardabweichung.md")?.endsWith("Wurzel ziehen!\n"), tree());
    state.lectures.l1 = [note("lecture:l1", "S/M/VL 02 neu/VL 02 neu.md", "# VL 02")];
    fs.writeFileSync(path.join(root, "S/M/VL 02 neu/Varianz (M).md"), read("S/M/VL 02 neu/Varianz (M).md")!.split(U.USER_MARK)[0] + U.USER_MARK + "\n");
    const removed = await sync();
    check("…without his words it is deleted; the archive is never touched again", removed.out.includes("1 gelöscht · 0 ins Archiv") && read("S/M/VL 02 neu/Varianz (M).md") === null && read("_Archiv/Standardabweichung.md") !== null, [removed.out, tree()]);

    // a note of his own where an exported note wants to go
    fs.mkdirSync(path.join(root, "S/M/VL 02 neu"), { recursive: true });
    fs.writeFileSync(path.join(root, "S/M/VL 02 neu/Median.md"), "# Meine eigene Notiz zum Median\n");
    state.lectures.l1.push(note("concept:median", "S/M/VL 02 neu/Median.md", "# Median"));
    const foreign = await sync();
    check("his own note in the folder is never overwritten: skipped and said", foreign.code === 0 && foreign.out.includes("übersprungen") && read("S/M/VL 02 neu/Median.md") === "# Meine eigene Notiz zum Median\n", foreign.out);
    fs.rmSync(path.join(root, "S/M/VL 02 neu/Median.md"));
    check("…and once he moved it away the exported note arrives", (await sync()).out.includes("1 neu") && !!read("S/M/VL 02 neu/Median.md")?.includes("# Median"));

    // all or nothing
    const snapshot = JSON.stringify(tree().map((f) => [f, read(f)]));
    state.lectures.l2 = [note("lecture:l2", "S/M/VL 03/VL 03.md", "# VL 03")]; state.fail = "l2"; state.lectures.l1 = [];
    const failedRun = await sync();
    check("one failed lecture ends the run with the vault as it was", failedRun.code === 1 && failedRun.out.includes("500") && JSON.stringify(tree().map((f) => [f, read(f)])) === snapshot, failedRun.out);
    state.fail = ""; state.lectures = { l1: [note("lecture:l1", "S/M/VL 02 neu/VL 02 neu.md", "# VL 02"), note("concept:x", "../../draussen.md", "# x")] };
    const escape = await sync();
    check("a path that leaves the folder, a hidden one, the archive's: refused, nothing written", escape.code === 1 && !fs.existsSync(path.join(vaultDir, "draussen.md")) && !fs.existsSync(path.join(home, "draussen.md"))
      && JSON.stringify(tree().map((f) => [f, read(f)])) === snapshot, escape.out);
    for (const bad of [".obsidian/app.md", "_Archiv/x.md", "S/x.txt", "/etc/x.md"]) {
      state.lectures = { l1: [note("concept:x", bad, "# x")] };
      const r = await sync();
      if (r.code !== 1 || JSON.stringify(tree().map((f) => [f, read(f)])) !== snapshot) check(`refused: ${bad}`, false, r.out);
    }
    // the plugin, installed from the Mac
    fs.writeFileSync(path.join(vaultDir, ".obsidian", "community-plugins.json"), '["dataview"]');
    const installed = await sync("plugin"), pluginDir = path.join(vaultDir, ".obsidian", "plugins", "lernen-sync");
    const settings = JSON.parse(fs.readFileSync(path.join(pluginDir, "data.json"), "utf8")), enabled = fs.readFileSync(path.join(vaultDir, ".obsidian", "community-plugins.json"), "utf8");
    check("„plugin“ puts the plugin into this vault with these settings, and switches it on beside the others", installed.code === 0 && fs.existsSync(path.join(pluginDir, "manifest.json"))
      && fs.readFileSync(path.join(pluginDir, "main.js"), "utf8") === fs.readFileSync(path.join("public", "obsidian", "lernen-sync", "main.js"), "utf8")
      && settings.server === `http://127.0.0.1:${port}` && settings.key === "the-token" && settings.folder === "Lernen" && settings.auto === true
      && JSON.stringify(JSON.parse(enabled)) === JSON.stringify(["dataview", "lernen-sync"]) && !installed.out.includes("the-token"), [installed.out, settings, enabled]);
    check("…a second install keeps what the plugin stored and lists it once", (await sync("plugin")).code === 0
      && JSON.stringify(JSON.parse(fs.readFileSync(path.join(vaultDir, ".obsidian", "community-plugins.json"), "utf8"))) === JSON.stringify(["dataview", "lernen-sync"]));
    fs.rmSync(path.join(vaultDir, ".obsidian"), { recursive: true });
    check("a folder that is no vault is never written to", (await sync()).out.includes("kein Obsidian-Vault"));
  } finally {
    server.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
}

syncScript().then(() => finish("test-obsidian-sync.ts")).catch((err) => {
  console.error(err);
  process.exit(1);
});
