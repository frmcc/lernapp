// @suite setupstatus
/**
 * The first install's status (`scripts/setup-status.mjs`) — run with `npm run test:setupstatus`.
 *
 * Offline: `report` on made-up facts names the first open step, shows why, and says nothing about later ones that could
 * only fail for the same reason; the server's one-line answer is read as facts. Then the script itself in a temp folder
 * with a stand-in `ssh`: it finds the way in, prints no value of `.env`, and refuses an address that reads as an option.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { nodeOk, parseServer, report } from "../scripts/setup-status.mjs";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}

const PROBE = "os=ubuntu24.04 ram=7941 disk=73 docker=1 dir=1 db=1 app=1 clock=1";
const DONE = {
  platform: "linux", onWindowsDisk: false, node: "v22.24.0", missingTools: [] as string[], isGit: true, installed: true,
  hasEnv: true, hasEnvServer: true, missingEnv: [] as string[], hasDbEnv: true, host: "203.0.113.7", hasKey: true,
  server: parseServer(PROBE) as ReturnType<typeof parseServer> | null, origin: "https://lernen.example.test",
  names: [{ name: "lernen.example.test", address: "203.0.113.7" as string | null }, { name: "db.lernen.example.test", address: "203.0.113.7" as string | null }],
  appCode: 200 as number | null,
};
const nextOf = (change: Partial<typeof DONE>) => report({ ...DONE, ...change }).next;

function facts() {
  console.log("§1 the report");
  check("Node: what Prisma 7 takes, nothing older", ["v20.19.0", "v22.12.0", "v24.1.0", "v26.0.0"].every(nodeOk) && !["v18.20.0", "v20.18.3", "v21.9.0", "v22.11.0", "v23.5.0"].some(nodeOk));
  const s = parseServer(PROBE);
  check("the server's answer is read", s.os === "ubuntu24.04" && s.ramMb === 7941 && s.diskGb === 73 && s.prepared && s.database && s.app && s.clock, s);
  const bare = parseServer("os=ubuntu24.04 ram=7941 disk=73 docker= dir= db= app= clock=\n");
  check("…and a fresh one has none of it", !bare.prepared && !bare.database && !bare.app && !bare.clock, bare);

  const done = report(DONE);
  check("everything done: on to the app", done.next === null && done.text.includes("Schritt 9") && !done.text.includes("✗"), done.text);
  check("Windows without WSL stops at step 1", nextOf({ platform: "win32" }) === 1);
  check("…so does the Windows disk", nextOf({ onWindowsDisk: true }) === 1);
  check("no way into the server: step 2", nextOf({ server: null, appCode: null }) === 2);
  check("a server that is too small: step 2", nextOf({ server: { ...s, ramMb: 3900 } }) === 2);
  check("another system on it: step 2", nextOf({ server: { ...s, os: "debian13" } }) === 2);
  check("a name that points elsewhere: step 3", nextOf({ names: [DONE.names[0], { name: "db.lernen.example.test", address: null }] }) === 3);
  check("an empty required value: step 4", nextOf({ missingEnv: ["GOOGLE_CLIENT_ID"] }) === 4);
  check("a fresh server: step 5", nextOf({ server: bare, hasDbEnv: false, appCode: null }) === 5);
  check("a database .env does not name yet: step 6", nextOf({ hasDbEnv: false }) === 6);
  check("an app that does not answer: step 7", nextOf({ appCode: 502 }) === 7);
  check("the clock comes last: step 8", nextOf({ server: { ...s, clock: false } }) === 8);
  const early = report({ ...DONE, hasEnv: false, missingEnv: ["ADMIN_EMAILS"], server: null, appCode: null });
  check("only the open step shows what is wrong", early.next === 1 && (early.text.match(/✗/g) ?? []).length === 2, early.text);
}

function script() {
  console.log("§2 the script");
  const t = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "setup-status-")));
  try {
    const run = (cwd: string) => {
      const r = spawnSync(process.execPath, [path.resolve("scripts/setup-status.mjs")], {
        cwd, encoding: "utf8", env: { PATH: `${path.join(t, "bin")}:/usr/bin:/bin`, HOME: t } as unknown as NodeJS.ProcessEnv,
      });
      return { code: r.status, out: `${r.stdout}${r.stderr}` };
    };
    const repo = path.join(t, "repo");
    for (const d of ["bin", "repo/.git", "repo/node_modules/next", "repo/node_modules/.prisma/client", ".ssh"]) fs.mkdirSync(path.join(t, d), { recursive: true });
    check("outside the app's folder it refuses", run(t).code === 2);

    for (const tool of ["git", "ssh-keygen", "ssh-copy-id", "perl", "curl", "tar", "shasum"]) fs.writeFileSync(path.join(t, "bin", tool), "#!/bin/bash\n", { mode: 0o755 });
    fs.writeFileSync(path.join(t, "bin", "ssh"), `#!/bin/bash\nprintf '%s\\n' "$*" >> "${t}/ssh.log"\necho "os=ubuntu24.04 ram=7941 disk=73 docker= dir= db= app= clock="\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(t, ".ssh/srs_server_ed25519"), "stand-in");
    fs.writeFileSync(path.join(repo, "deploy-vps.sh"), "");
    fs.writeFileSync(path.join(repo, ".env"), "NEXTAUTH_SECRET=geheim-1\nCONCEPT_TEAM_SECRET=geheim-2\nGOOGLE_CLIENT_ID=geheim-3\nGOOGLE_CLIENT_SECRET=geheim-4\nADMIN_EMAILS=geheim-5@example.test\nTURSO_AUTH_TOKEN=geheim-6\n");
    // An IP as a name resolves to itself without any network.
    const server = (host: string) => fs.writeFileSync(path.join(repo, ".env.server"), `VPS_HOST=${host}\r\nVPS_USER=root\r\nPUBLIC_ORIGIN=\r\nVPS_KEY=~/.ssh/srs_server_ed25519\r\n`);
    server("203.0.113.7");
    const files = () => fs.readdirSync(repo).sort().join(" ");
    const before = files();
    const r = run(repo);
    check("it reaches the server with the key and stops at the missing name", r.code === 0 && r.out.includes("Weiter mit Schritt 3") && fs.readFileSync(path.join(t, "ssh.log"), "utf8").includes("root@203.0.113.7"), r.out);
    check("no value of .env is printed", !/geheim/.test(r.out), r.out);
    check("nothing is written", files() === before);

    fs.rmSync(path.join(t, "ssh.log"));
    server("-oProxyCommand=touch");
    check("an address that reads as an option never reaches ssh", run(repo).out.includes("Weiter mit Schritt 2") && !fs.existsSync(path.join(t, "ssh.log")));
  } finally {
    fs.rmSync(t, { recursive: true, force: true });
  }
}

facts();
script();
if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nsetupstatus: all checks passed");
