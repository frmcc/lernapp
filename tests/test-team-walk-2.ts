// @suite teamwalk
// Konzept-Lernen team walkthrough (P16 review): the walk refuses a database not its own, in a process of its own.
/*
 * `scripts/concept-team-walk-world.ts › openWalkWorld` refuses before its first write when the app's client would not
 * write the walk's own SQLite file (SEC16-2; review round 2: SEC16R2-1, DS16R2-2, RQ2-01; visual-check review:
 * SEC16R2V-2, PRIORMUT-3). `src/lib/db.ts` builds one client per process, so these cases run here and not beside
 * `tests/test-team-walk.ts`'s §6 walk, which needs a clean one (its §5 sits at the size cap):
 *   §1 TURSO_DATABASE_URL set: refused before the schema push and before the app's client loads (no walk file, no
 *      client, the other file unchanged);
 *   §2 a `--db` path with `?`, `#` or `%` (`prisma db push` drops a `?…` query, the app's client opens the literal
 *      name): `concept-team-walkthrough.ts › parseWalkArgs` refuses it, a plain new path passes; `› openWalkWorld`
 *      refuses it before the push and the client — the existing file the push would reach unchanged, no stray file;
 *   §3 `› assertOnWalkFile` with stand-in clients: one whose `PRAGMA database_list` throws and one listing no main
 *      file (a remote client's shape) are refused; one on the walk's file passes;
 *   §4 the app's client opened earlier on another SQLite file under NODE_ENV production (`db.ts` then leaves
 *      `globalThis.prisma` unset, so `concept-team-walkthrough.ts › runWalkthrough`'s own check cannot see it): the walk
 *      fails „not on the walk's database“ (`› assertOnWalkFile`, called by `› openWalkWorld`) with no step, no account
 *      seeded anywhere, the other file unchanged.
 * Throwaway SQLite files in a temp folder, no dotenv, no model, no network (TURSO_DATABASE_URL names a local file);
 * statistics only.
 */
// SECTIONS (grep "^  // §"): §1 TURSO_DATABASE_URL · §2 a --db path with ?, # or % · §3 stand-in clients · §4 a client opened earlier on another file

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { parseWalkArgs, runWalkthrough } from "../scripts/concept-team-walkthrough";
import { assertOnWalkFile, openWalkWorld } from "../scripts/concept-team-walk-world";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 1500)}`}`); }
}
const env = process.env as Record<string, string | undefined>;
const g = globalThis as { prisma?: unknown };

/** The schema in a new SQLite file (as the walk pushes its own). */
const push = (file: string) =>
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${file}`], { stdio: "pipe", env: { ...process.env, CHECKPOINT_DISABLE: "1" } });

/** What a walk would write first, counted through a client of the test's own (never the app's `db.ts`). */
async function rows(file: string): Promise<string> {
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${file}` }) });
  try {
    return JSON.stringify([await db.user.count(), await db.appConfig.count(), await db.conceptLecture.count(), await db.conceptTask.count()]);
  } finally {
    await db.$disconnect();
  }
}

async function main() {
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "VAPID_PRIVATE_KEY"]) delete env[k];
  if (g.prisma !== undefined) throw new Error("teamwalk-2 needs a process whose app database client is not open yet");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "teamwalk-guard-"));
  try {
    // A statistics module's world on the other file: one account with its lecture, so a write by the walk would show.
    const other = path.join(dir, "other.db");
    push(other);
    const seed = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${other}` }) });
    try {
      const u = await seed.user.create({ data: { email: "statistik@example.test" } });
      await seed.appConfig.create({ data: { userId: u.id, language: "german", conceptsOverride: true, conceptEngine: "team" } });
      await seed.conceptLecture.create({ data: { userId: u.id, uploadId: "up-stat-1", semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i",
        title: "VL 2 Streuungsmaße", status: "ready", lane: "team", buildState: "ready" } });
    } finally {
      await seed.$disconnect();
    }
    const before = await rows(other);

    // §1 TURSO_DATABASE_URL set (a local file here: even a client opened on it would reach no network)
    console.log("§1 TURSO_DATABASE_URL set");
    {
      const walk = path.join(dir, "walk-turso.db");
      env.DATABASE_URL = `file:${walk}`;
      env.TURSO_DATABASE_URL = `file:${other}`;
      // shims and clock stay unread: the refusal comes before the first of them
      const msg = await openWalkWorld({ dbFile: walk, shims: {} as never, clock: {} as never, real: false })
        .then(() => "opened", (e: Error) => e.message)
        .finally(() => { delete env.TURSO_DATABASE_URL; });
      check("openWalkWorld refuses TURSO_DATABASE_URL before the schema push and before the app's client loads",
        /TURSO_DATABASE_URL is set/.test(msg) && !fs.existsSync(walk) && g.prisma === undefined, { msg, walk: fs.existsSync(walk), client: g.prisma !== undefined });
      check("… the other file unchanged", (await rows(other)) === before, await rows(other));
    }

    // §2 a --db path with ?, # or %: the schema push and the app's client would open different files (SEC16R2V-2)
    console.log("§2 a --db path with ?, # or %");
    {
      // the file a push of „sub.db?x=.db“ would reach: the schema there minus one table, so a push would show
      const sub = path.join(dir, "sub.db");
      push(sub);
      const own = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${sub}` }) });
      try { await own.$executeRawUnsafe(`DROP TABLE "ConceptMock"`); } finally { await own.$disconnect(); }
      const sha = () => createHash("sha256").update(fs.readFileSync(sub)).digest("hex");
      const subBefore = sha();
      const odd = `${sub}?x=.db`;
      const refused = [odd, path.join(dir, "walk#1.db"), path.join(dir, "walk%3F.db")].map((v) => parseWalkArgs(["--db", v]));
      const plain = parseWalkArgs(["--db", path.join(dir, "walk-plain.db")]);
      check("parseWalkArgs refuses a --db path with ?, # or %; counter: a plain new .db path passes",
        refused.every((r) => "error" in r && /plain file path/.test(r.error)) && !("error" in plain) && plain.db === path.join(dir, "walk-plain.db"), { refused, plain });
      env.DATABASE_URL = `file:${odd}`;
      const msg = await openWalkWorld({ dbFile: odd, shims: {} as never, clock: {} as never, real: false }).then(() => "opened", (e: Error) => e.message);
      check("openWalkWorld refuses it before the schema push and the app's client: sub.db unchanged, no stray „sub.db?x=.db“",
        /plain file path/.test(msg) && sha() === subBefore && !fs.existsSync(odd) && g.prisma === undefined, { msg, stray: fs.existsSync(odd), client: g.prisma !== undefined });
    }

    // §3 assertOnWalkFile with stand-in clients: no PRAGMA, no main file (PRIORMUT-3)
    console.log("§3 stand-in clients");
    {
      const walk = path.join(dir, "walk-3.db");
      const verdict = (rows: () => Promise<unknown>) =>
        assertOnWalkFile({ $queryRawUnsafe: rows } as never, walk).then(() => "passed", (e: Error) => e.message);
      const [noPragma, noFile, onWalk] = [
        await verdict(async () => { throw new Error("no PRAGMA"); }), await verdict(async () => [{ name: "main", file: "" }]),
        await verdict(async () => [{ name: "main", file: walk }]),
      ];
      check("a client whose PRAGMA database_list throws, and one listing no main file (a remote client), are refused „not on the walk's database“",
        /not on the walk's database/.test(noPragma) && /not on the walk's database/.test(noFile), { noPragma, noFile });
      check("counter: a client whose main file is the walk's passes", onWalk === "passed", onWalk);
    }

    // §4 the app's client opened earlier on another file under NODE_ENV production
    console.log("§4 a client opened earlier on another file");
    {
      const nodeEnv = env.NODE_ENV;
      env.NODE_ENV = "production";
      env.DATABASE_URL = `file:${other}`;
      try {
        await import("../src/lib/db");
      } finally {
        if (nodeEnv === undefined) delete env.NODE_ENV; else env.NODE_ENV = nodeEnv;   // never the string "undefined"
      }
      check("the premise: under production `db.ts` keeps its client to itself — globalThis.prisma stays unset", g.prisma === undefined);
      const walk = path.join(dir, "walk-2.db");
      const lines: string[] = [];
      const report = await runWalkthrough({ mode: "fixtures", pdf: null, db: walk, keep: false, log: (l) => lines.push(l) });
      const said = report.failures.join(" ");
      if (report.steps.length) for (const l of lines.slice(0, 40)) console.log(`    | ${l}`);
      check("runWalkthrough fails „not on the walk's database“, naming the other file, with no step (its globalThis check could not see it)",
        !report.ok && report.steps.length === 0 && /not on the walk's database/.test(said) && said.includes("other.db") && !/already open/.test(said), report.failures);
      check("… nothing written: no account on the walk's file (its schema pushed, nothing seeded), the other file unchanged",
        fs.existsSync(walk) && (await rows(walk)) === JSON.stringify([0, 0, 0, 0]) && (await rows(other)) === before, { walk: fs.existsSync(walk) && (await rows(walk)), other: await rows(other) });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nteamwalk (test-team-walk-2): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
