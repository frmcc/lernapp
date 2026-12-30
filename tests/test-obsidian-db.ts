// @suite obsidian
// The Obsidian export, file 3 of 5: the reads on a database and the route (obsidian-export.ts, api/concepts/obsidian)
/*
 * §4 and §5 of the suite (its plan: tests/test-obsidian.ts). Three accounts on a throwaway SQLite (`prisma db push`): one
 * with two modules, a merged concept, stored links of every kind and graded answers; an English one; one without the
 * grant. The route's key is read-only and of its own scope (`src/lib/reviews/calendar-token.ts › readTokenFor`). No dotenv, no Turso, no model call. Statistics only.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { check, finish } from "./obsidian-harness";

const T0 = Date.parse("2026-11-02T09:00:00Z");
const at = (d: number) => new Date(T0 + d * 86_400_000);

async function seed(db: PrismaClient) {
  const mk = async (email: string, config: Record<string, unknown>) => {
    const u = await db.user.create({ data: { email } });
    await db.appConfig.create({ data: { userId: u.id, conceptEngine: "team", ...config } });
    return u.id;
  };
  const A = await mk("a@example.test", { conceptsOverride: true, apiToken: "token-a" });
  const B = await mk("b@example.test", { conceptsOverride: true, apiToken: "token-b", language: "english" });
  const C = await mk("c@example.test", { apiToken: "token-c" });
  const STAT = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" }, ANA = { semester: 3, subjectMain: "Analysis I", moduleCode: "" };
  const lecture = (id: string, userId: string, m: typeof STAT, title: string, d: number, o: Record<string, unknown> = {}) => db.conceptLecture.create({
    data: { id, userId, uploadId: `up-${id}`, ...m, title, lane: "team", status: "ready", buildState: "ready", createdAt: at(d), ...o } });
  await lecture("a1", A, STAT, "Streuungsmaße", 0, { summary: "Wie stark Werte streuen." });
  await lecture("a2", A, STAT, "Schätzen", 7);
  await lecture("a3", A, ANA, "Folgen", 2);
  await lecture("b1", B, STAT, "Skalenniveaus", 0);
  await db.exam.create({ data: { userId: A, semester: 3, subjectMain: "Statistik II", label: "Klausur", date: new Date("2027-02-12T09:00:00Z") } });
  let seq = 0;
  const unit = (id: string, userId: string, lectureId: string, m: typeof STAT, name: string, d: number, o: Record<string, unknown> = {}) => db.concept.create({
    data: { id, userId, lectureId, ...m, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built", cardRev: 0, createdAt: at(d), ...o } });
  await unit("var", A, "a1", STAT, "Varianz", 0, { kern: true });
  await unit("sd", A, "a1", STAT, "Standardabweichung", 0, { kern: true });
  await unit("range", A, "a1", STAT, "Spannweite", 0);
  await unit("iqr", A, "a1", STAT, "Quartilsabstand", 0);
  for (const s of ["Nominalskala", "Ordinalskala", "Intervallskala"]) await unit(s, A, "a1", STAT, s, 0);
  await unit("old", A, "a1", STAT, "Streuung", 0, { mergedIntoId: "var" });
  await unit("se", A, "a2", STAT, "Standardfehler", 7, { kern: true });
  await unit("var-ana", A, "a3", ANA, "Varianz", 2);
  await unit("b-nom", B, "b1", STAT, "Nominalskala", 0);
  const fact = (userId: string, conceptId: string, lectureId: string, text: string, page: number) => db.conceptFact.create({ data: {
    userId, conceptId, lectureId, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject: text.split(" ")[1] ?? "x", text, anchor: text, page, status: "verified" } });
  await fact(A, "var", "a1", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", 4);
  await fact(A, "range", "a1", "Die Spannweite ist Maximum minus Minimum.", 7);
  await db.conceptMemory.create({ data: { userId: A, conceptId: "var", lectureId: "a1", semester: 3, subjectMain: "Statistik II", moduleCode: "M5", unitKind: "core", unitId: "var", tier: "T1", phase: "learning",
    stability: 2, reps: 1, lastReviewAt: at(20), lastCorrect: true, ladderDueDate: at(25), nextReviewDate: at(25) } });
  const edge = (userId: string, fromId: string, toId: string, type: string, o: Record<string, unknown> = {}) => db.conceptEdge.create({
    data: { userId, fromId, toId, type, status: "active", basis: "reasoning", origin: "reader", fromModule: "M5", toModule: "M5", ...o } });
  await edge(A, "sd", "var", "DEPENDS_ON");
  await edge(A, "iqr", "range", "CONFUSED_WITH");
  await edge(A, "Nominalskala", "Ordinalskala", "CONFUSED_WITH"); await edge(A, "Intervallskala", "Ordinalskala", "CONFUSED_WITH"); await edge(A, "Intervallskala", "Nominalskala", "CONFUSED_WITH");
  await edge(A, "sd", "var", "CONFUSED_WITH", { basis: "builder", origin: "builder", feature: "Die Standardabweichung ist die Wurzel der Varianz" });
  await edge(A, "se", "sd", "DEPENDS_ON", { basis: "source", origin: "linker" });
  await edge(A, "se", "range", "EXPLAINS", { origin: "linker" });
  const item = await db.conceptItem.create({ data: { userId: A, conceptId: "var", lectureId: "a1", family: "deep", lane: "deep", form: "explain", status: "live", text: "Erkläre die Varianz.", ...STAT,
    dedupeKey: "obsidian-test-1", secret: "{}", targets: "{}", payload: "{}" } as never });
  const answer = (n: number, o: Record<string, unknown> = {}) => db.conceptAttempt.create({ data: { userId: A, itemId: item.id, clientAttemptId: `att-${n}`, studyDay: 20770 + n, status: "graded", confusedWith: "range", ...o } });
  await answer(1); await answer(2); await answer(3, { mode: "mock" }); await answer(4, { status: "void" });
  return { A, B, C };
}

async function reads(db: PrismaClient, ids: { A: string; B: string; C: string }) {
  console.log("§4 the reads");
  const E = await import("../src/lib/concepts/obsidian-export");
  const { isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const now = at(24);
  const index = await E.obsidianIndex(ids.A, now);
  const paths = index.files.map((f) => f.path);
  check("the index: start, timeline, a note per module (semester, then name); his lectures module by module in his order (VL 1 first, whatever was uploaded last); the colour groups",
    index.v === 1 && JSON.stringify(paths) === JSON.stringify(["Lernen · Start.md", "Lernen · Zeitleiste.md", "3. Semester/Analysis I/Analysis I.md", "3. Semester/Statistik II/Statistik II.md"])
    && JSON.stringify(index.lectures.map((l) => l.id)) === JSON.stringify(["a3", "a1", "a2"]) && index.colors.length === 7, [paths, index.lectures]);
  const mod = index.files[3].body, timeline = index.files[1].body;
  check("the module note: both lectures with their counts (a merged concept not counted), the exam, the Kern tally from the core rows",
    mod.includes("[[VL 01 · Streuungsmaße]] — hochgeladen am 02.11.2026 · 2 Kern · 7 Konzepte") && mod.includes("[[VL 02 · Schätzen]] — hochgeladen am 09.11.2026 · 1 Kern · 1 Konzepte")
    && mod.includes("- 12.02.2027 · Klausur") && mod.includes("## Stand der Kern-Konzepte\n1 lernt"), mod);
  check("the timeline holds the three lectures and the exam", ["[[VL 01 · Streuungsmaße]]", "[[VL 01 · Folgen]]", "[[VL 02 · Schätzen]]", "**Klausur** [[Statistik II]]"].every((s) => timeline.includes(s)), timeline);

  const l1 = await E.obsidianLecture(ids.A, "a1", now);
  const body = (id: string) => l1?.files.find((f) => f.id === id)?.body ?? "";
  check("a lecture: its note and one per unmerged concept, in the lecture's folder",
    !!l1 && l1.files.length === 8 && l1.files[0].id === "lecture:a1" && !l1.files.some((f) => f.id === "concept:old") && l1.files.every((f) => f.path.startsWith("3. Semester/Statistik II/VL 01 · Streuungsmaße/")), l1?.files.map((f) => f.path));
  check("the Kern's note: its state from the core row, its facts, the stored links that hold, his mix-ups (practice answers that count, by study day)",
    body("concept:var").includes('stand: "lernt"') && body("concept:var").includes(`faellig: ${isoOfDay(Math.floor((at(25).getTime() + 12 * 3_600_000) / 86_400_000))}`)
    && body("concept:var").includes("- Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert. *(S. 4)*")
    && body("concept:var").includes("- **Wird gebraucht für:** [[Standardabweichung]]\n- **Leicht zu verwechseln mit** [[Standardabweichung]] — Unterschied: Die Standardabweichung ist die Wurzel der Varianz\n")
    && body("concept:var").includes(`- **Von dir verwechselt mit** [[Spannweite]] (2×, zuletzt ${isoOfDay(20772).split("-").reverse().join(".")})`), body("concept:var"));
  check("a guessed pair shows; the three scale levels, all marked confusable with each other, show nothing",
    body("concept:range").includes("- **Leicht zu verwechseln mit:** [[Quartilsabstand]]") && ["Nominalskala", "Ordinalskala", "Intervallskala"].every((s) => !body(`concept:${s}`).includes("## Zusammenhänge")), body("concept:Nominalskala"));
  check("a linker's link shows only where the slides state it; a name used twice links the right note",
    body("concept:sd").includes("- **Baut auf:** [[Varianz]]\n- **Wird gebraucht für:** [[Standardfehler]]") && !body("concept:range").includes("Erklärt")
    && (await E.obsidianLecture(ids.A, "a3", now))?.files[1].path === "3. Semester/Analysis I/VL 01 · Folgen/Varianz (Analysis I).md");
  check("another account's lecture, an unknown one: none; his own English account reads English",
    (await E.obsidianLecture(ids.A, "b1", now)) === null && (await E.obsidianLecture(ids.A, "nope", now)) === null
    && (await E.obsidianLecture(ids.B, "b1", now))?.files[0].path === "Semester 3/Statistik II/Lecture 01 · Skalenniveaus/Lecture 01 · Skalenniveaus.md"
    && (await E.obsidianIndex(ids.C, now)).files.length === 2);
  const before = JSON.stringify(await db.conceptMemory.findMany());
  await E.obsidianLecture(ids.A, "a1", now); await E.obsidianIndex(ids.A, now);
  check("the reads write nothing and are stable: twice the same answer", JSON.stringify(await db.conceptMemory.findMany()) === before
    && JSON.stringify(await E.obsidianLecture(ids.A, "a1", now)) === JSON.stringify(l1) && JSON.stringify(await E.obsidianIndex(ids.A, now)) === JSON.stringify(index));

  console.log("§5 the route and its read-only key");
  const T = await import("../src/lib/reviews/calendar-token");
  const { GET } = await import("../src/app/api/concepts/obsidian/route");
  const { NextRequest } = await import("next/server");
  const get = (query: string, token?: string) => GET(new NextRequest(`http://localhost/api/concepts/obsidian${query}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));
  const keyA = T.readTokenFor("obsidian", ids.A), keyC = T.readTokenFor("obsidian", ids.C);
  const ok = await get("", keyA), lec = await get("?lecture=a1", keyA);
  check("the account's read-only key reads the index and a lecture, never cached", ok.status === 200 && (await ok.json()).lectures.length === 3 && lec.status === 200 && (await lec.json()).files.length === 8
    && ok.headers.get("cache-control") === "private, no-store");
  check("the key is its own scope: his calendar token, his full API token and a changed key open nothing (401)",
    (await get("", T.calendarTokenFor(ids.A))).status === 401 && (await get("", "token-a")).status === 401 && (await get("", `${keyA.slice(0, -2)}xx`)).status === 401
    && (await get("", `${ids.B}.${keyA.split(".")[1]}`)).status === 401 && (await get("", "nope")).status === 401);
  check("…and it opens nothing else: the calendar's check refuses it, and still takes its own token",
    (await T.resolveCalendarToken(keyA)) === null && (await T.resolveCalendarToken(T.calendarTokenFor(ids.A))) === ids.A && (await T.resolveReadToken("obsidian", keyA)) === ids.A);
  check("an account without Konzept-Lernen: 403; another account's lecture, an empty or endless id: 404", (await get("", keyC)).status === 403
    && (await get("?lecture=b1", keyA)).status === 404 && (await get("?lecture=", keyA)).status === 404 && (await get(`?lecture=${"x".repeat(101)}`, keyA)).status === 404);
  check("a request that came with a key is never handed a key or the plugin with one inside (?connect and ?plugin are the signed-in user's)",
    (await get("?connect", keyA)).status === 401 && (await get("?plugin", keyA)).status === 401 && (await get("?plugin=vault", keyA)).status === 401);
  await db.appConfig.update({ where: { userId: ids.A }, data: { calendarTokenVersion: { increment: 1 } } });
  check("renewing his calendar links ends the key; the new one works", (await get("", keyA)).status === 401 && (await get("", T.readTokenFor("obsidian", ids.A, 1))).status === 200);
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "obsidian-export-"));
  const dbUrl = `file:${path.join(dir, "obsidian.db")}`;
  let db: PrismaClient | null = null;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    process.env.NEXTAUTH_SECRET = "obsidian-suite-secret";   // read once, when calendar-token.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GCS_BUCKET_NAME"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    db = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
    (globalThis as { prisma?: unknown }).prisma = db; // before any module that imports @/lib/db loads
    await reads(db, await seed(db));
  } finally {
    await db?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  finish("test-obsidian-db.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
