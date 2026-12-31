// prov · where the first install stands: checks this computer, the server and the app, and names the next step of SETUP.md; changes nothing
import { execFileSync } from "node:child_process";
import dns from "node:dns/promises";
import fs from "node:fs";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { missingIn, valueIn } from "./new-env.mjs";

// node scripts/setup-status.mjs — after every step and after every break (SETUP.md › "How to lead"). Node built-ins
// only, so it runs before `npm ci`. It reads and asks, and never writes. Of .env it prints names, never a value; the
// server's address and name are no secrets (.env.server.example).
//
// `gather` collects facts, `report` (pure, suite: setupstatus) turns them into lines and the next step. A step counts as
// open while one of its lines is ✗; later ones are then not asked for: they could only fail for the same reason.

const TOOLS = ["git", "ssh", "ssh-keygen", "ssh-copy-id", "perl", "curl", "tar", "shasum"];
/** What scripts/vps-bootstrap.sh and the image build were proven on; less memory and the build fails. */
const MIN_RAM_MB = 7_000;
const MIN_DISK_GB = 60;

/** Prisma 7 takes 20.19+, 22.12+ and 24+. */
export function nodeOk(version) {
  const [major, minor] = version.replace(/^v/, "").split(".").map(Number);
  return (major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major >= 24;
}

/** The one line the server answers with (`SERVER_PROBE`) as facts. */
export function parseServer(text) {
  const facts = Object.fromEntries(text.trim().split(/\s+/).map((p) => p.split("=")).filter((p) => p.length === 2));
  return {
    os: facts.os ?? "?", ramMb: Number(facts.ram) || 0, diskGb: Number(facts.disk) || 0,
    prepared: facts.docker === "1" && facts.dir === "1", database: facts.db === "1", app: facts.app === "1", clock: facts.clock === "1",
  };
}

/** Facts → the lines per step and the first step that is still open (null: everything outside the app is done). */
export function report(f) {
  const steps = [];
  const step = (no, title, lines) => steps.push({ no, title, lines, open: lines.some((l) => !l.ok) });
  const line = (ok, text, help = "") => ({ ok: Boolean(ok), text: ok || !help ? text : `${text} — ${help}` });

  step(1, "Dieser Computer", [
    f.platform === "win32"
      ? line(false, "Windows ohne WSL", "alles in Ubuntu (WSL) machen, auch der Agent läuft dort")
      : line(!f.onWindowsDisk, f.onWindowsDisk ? "Der Ordner liegt auf der Windows-Platte (/mnt/…)" : "Betriebssystem und Ordner passen", "das Repository im Ubuntu-Home neu klonen"),
    line(nodeOk(f.node), `Node ${f.node}`, "gebraucht wird Node 22 oder 24"),
    line(f.missingTools.length === 0, f.missingTools.length ? `Es fehlt: ${f.missingTools.join(", ")}` : "Alle Werkzeuge sind da"),
    line(f.isGit, f.isGit ? "Das Repository ist ein git-Checkout" : "Das ist kein git-Checkout", "mit git clone holen, nicht als ZIP"),
    line(f.installed, f.installed ? "Pakete installiert" : "Pakete fehlen", "npm ci && npx prisma generate"),
    line(f.hasEnv, f.hasEnv ? ".env ist da" : ".env fehlt", "node scripts/new-env.mjs"),
    line(f.hasEnvServer, f.hasEnvServer ? ".env.server ist da" : ".env.server fehlt", "cp .env.server.example .env.server"),
  ]);
  step(2, "Der Server und sein Schlüssel", [
    line(f.host, f.host ? `Server ${f.host}` : "VPS_HOST in .env.server ist leer", "die IP-Adresse aus Contabos Mail"),
    line(f.hasKey, f.hasKey ? "Der SSH-Schlüssel ist da" : "Der SSH-Schlüssel fehlt", "ssh-keygen"),
    line(f.server, f.server ? "Der Server lässt diesen Computer ohne Passwort hinein" : "Der Server lässt diesen Computer nicht hinein", "ssh-copy-id"),
    ...(f.server ? [
      line(/^ubuntu24\.04$/.test(f.server.os), `System: ${f.server.os}`, "erwartet wird Ubuntu 24.04; bei Contabo neu installieren"),
      line(f.server.ramMb >= MIN_RAM_MB, `Arbeitsspeicher: ${(f.server.ramMb / 1024).toFixed(1)} GB`, "der Bau der App braucht den Tarif mit 8 GB"),
      line(f.server.diskGb >= MIN_DISK_GB, `Platte: ${f.server.diskGb} GB`, "gebraucht werden 75 GB"),
    ] : []),
  ]);
  step(3, "Der Name", [
    line(f.origin, f.origin ? `Adresse: ${f.origin}` : "PUBLIC_ORIGIN in .env.server fehlt oder ist nicht https://<name>"),
    ...f.names.map((n) => line(n.address === f.host, `${n.name} → ${n.address ?? "keine Antwort"}`, `soll auf ${f.host || "den Server"} zeigen`)),
  ]);
  step(4, "Die Google-Anmeldung", [line(f.hasEnv && f.missingEnv.length === 0, f.missingEnv.length ? `In .env noch leer: ${f.missingEnv.join(", ")}` : "Alle Pflichtwerte in .env sind gesetzt")]);
  step(5, "Server vorbereitet", [line(f.server?.prepared, f.server?.prepared ? "Docker und der App-Ordner sind da" : "Der Server ist noch nicht vorbereitet", "VPS_BOOTSTRAP=1 ./deploy-vps.sh")]);
  step(6, "Die Datenbank", [
    line(f.server?.database, f.server?.database ? "Die Datenbank ist auf dem Server eingerichtet" : "Noch keine Datenbank auf dem Server", "VPS_DB=first ./deploy-vps.sh"),
    line(f.hasDbEnv, f.hasDbEnv ? ".env nennt sie" : ".env nennt sie noch nicht", "VPS_DB=first ./deploy-vps.sh"),
  ]);
  step(7, "Die App", [
    line(f.server?.app, f.server?.app ? "Die App läuft auf dem Server" : "Die App läuft noch nicht", "./deploy-vps.sh"),
    line(f.appCode === 200, `${f.origin || "Die Adresse"} antwortet mit ${f.appCode ?? "nichts"}`, "nach dem Deploy zeigen die Protokolle von Caddy, woran es liegt"),
  ]);
  step(8, "Die Uhr", [line(f.server?.clock, f.server?.clock ? "Die Uhr läuft" : "Die Uhr steht", "VPS_CLOCK=on ./deploy-vps.sh")]);

  const next = steps.find((s) => s.open) ?? null;
  const out = [];
  for (const s of steps) {
    // Behind the open step only what is already done is worth a line.
    if (next && s.no > next.no) { out.push(`· ${s.no} ${s.title}${s.open ? "" : ": fertig"}`); continue; }
    out.push(`${s.open ? "✗" : "✓"} ${s.no} ${s.title}`);
    for (const l of s.lines) if (s.open || s.no === 2 || s.no === 3) out.push(`    ${l.ok ? "✓" : "✗"} ${l.text}`);
  }
  out.push("");
  out.push(next ? `Weiter mit Schritt ${next.no} (SETUP.md).` : `Der Server steht. Weiter in der App: Schritt 9 (SETUP.md), ${f.origin}`);
  return { text: out.join("\n"), next: next?.no ?? null };
}

/** Runs on the server; reads only. */
const SERVER_PROBE = `. /etc/os-release; echo "os=$ID$VERSION_ID" \
"ram=$(awk '/^MemTotal/ {print int($2/1024)}' /proc/meminfo)" "disk=$(df -BG --output=size / | tail -n 1 | tr -dc 0-9)" \
"docker=$(docker compose version >/dev/null 2>&1 && echo 1)" "dir=$(test -d /opt/srs && echo 1)" "db=$(test -f /opt/srs/db/live && echo 1)" \
"app=$(docker ps --format '{{.Names}}' 2>/dev/null | grep -qx srs-app-1 && echo 1)" "clock=$(test -f /opt/srs/clock-on && echo 1)"`;

const read = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return ""; } };
const has = (tool) => (process.env.PATH ?? "").split(":").some((dir) => dir && fs.existsSync(`${dir}/${tool}`));

async function gather() {
  const env = read(".env"), envServer = read(".env.server").replace(/\r/g, "");
  const host = valueIn(envServer, "VPS_HOST"), login = valueIn(envServer, "VPS_USER") || "root";
  const key = (valueIn(envServer, "VPS_KEY") || "~/.ssh/srs_server_ed25519").replace(/^~/, os.homedir());
  const origin = /^https:\/\/[A-Za-z0-9.-]+$/.test(valueIn(envServer, "PUBLIC_ORIGIN")) ? valueIn(envServer, "PUBLIC_ORIGIN") : "";
  const name = origin.replace("https://", "");
  const hasKey = fs.existsSync(key);

  // The same shape the deploy insists on: nothing that could read as an option or a second command.
  const reachable = hasKey && /^[A-Za-z0-9][A-Za-z0-9.:-]*$/.test(host) && /^[a-z0-9_][a-z0-9_-]*$/.test(login);
  let server = null;
  if (reachable) {
    try {
      server = parseServer(execFileSync("ssh", ["-i", key, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=accept-new",
        "-o", "ConnectTimeout=15", `${login}@${host}`, SERVER_PROBE], { encoding: "utf8", timeout: 40_000, stdio: ["ignore", "pipe", "ignore"] }));
    } catch { /* no way in yet: step 2 says so */ }
  }
  const names = await Promise.all((name ? [name, `db.${name}`] : []).map(async (n) => ({
    name: n, address: await dns.lookup(n, { family: host.includes(":") ? 6 : 4 }).then((r) => r.address, () => null),
  })));
  const appCode = origin && server?.app
    ? await fetch(`${origin}/manifest.json`, { signal: AbortSignal.timeout(20_000) }).then((r) => r.status, () => null)
    : null;

  return {
    platform: process.platform, onWindowsDisk: process.platform === "linux" && /^\/mnt\/[a-z]\//.test(`${process.cwd()}/`),
    node: process.version, missingTools: TOOLS.filter((t) => !has(t)), isGit: fs.existsSync(".git"),
    installed: fs.existsSync("node_modules/next") && fs.existsSync("node_modules/.prisma/client"),
    hasEnv: env !== "", hasEnvServer: envServer !== "", missingEnv: missingIn(env),
    hasDbEnv: Boolean(valueIn(env, "TURSO_DATABASE_URL") && valueIn(env, "TURSO_AUTH_TOKEN")),
    host, hasKey, server, origin, names, appCode,
  };
}

async function main() {
  if (!fs.existsSync("deploy-vps.sh")) {
    console.error("ABBRUCH: bitte im Ordner der App starten.");
    process.exit(2);
  }
  console.log(report(await gather()).text);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
