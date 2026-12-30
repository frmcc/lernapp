// @suite conceptlibrary
/**
 * Turso's expression depth (`src/lib/db.ts › readOrParts`) on a throwaway SQLite; no model call, statistics only. Turso
 * refuses an expression tree deeper than 100, local SQLite allows 1000, so no other suite sees it: prod, 2026-10-20, about
 * 100 picture facts in one OR failed every day-view read (the desk said „Fragen konnten nicht geladen werden.“). Here the
 * client logs every statement and each one's OR terms are counted. §1 the parts · §2 120 picture facts through the taps and
 * the day view · §3 a row two parts match comes once · §4 the adopted cores' core-fact pages (`concept-plan-load.ts ›
 * corelessCores`; it read 200 pages per OR) in parts, the day view with them.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik II";
const FACTS = 120, ANSWERED = 110;
const sql: string[] = [];
/** The OR terms of the widest OR chain one statement can hold: its OR keywords + 1 (0 without any). */
const orTerms = (q: string) => { const n = q.match(/\bOR\b/g)?.length ?? 0; return n ? n + 1 : 0; };
const widest = (from: number) => Math.max(0, ...sql.slice(from).map(orTerms));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-or-depth-test-"));
  const dbUrl = `file:${path.join(dir, "library.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const client = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }), log: [{ emit: "event", level: "query" }] });
    client.$on("query", (e) => { sql.push(e.query); });
    (globalThis as { prisma?: unknown }).prisma = client;   // src/lib/db.ts takes it
    try { await run(client); } finally { await client.$disconnect(); }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} conceptlibrary check(s) failed.`); process.exit(1); }
  console.log("\nAll conceptlibrary checks passed (tests/test-concept-or-depth.ts).");
}

async function run(prisma: import("@prisma/client").PrismaClient) {
  const { OR_TERMS_MAX, readOrParts } = await import("../src/lib/db");
  const T = await import("../src/lib/concepts/concept-library-taps");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { itemsCiting } = await import("../src/lib/concepts/concept-items-store");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay: date } = await import("../src/lib/concepts/concept-days");
  const TODAY = dayOfIso("2026-11-11");
  const NOW = new Date(date(TODAY).getTime() + 10 * 3_600_000);

  console.log("§1 the parts");
  const reads: number[][] = [];
  const got = await readOrParts(Array.from({ length: FACTS }, (_, i) => i), async (part) => { reads.push(part); return part.map((n) => n * 2); });
  check(`${FACTS} terms: parts of ${OR_TERMS_MAX}, ${OR_TERMS_MAX}, ${FACTS - 2 * OR_TERMS_MAX}, one after another, rows in part order`,
    js(reads.map((p) => p.length)) === js([OR_TERMS_MAX, OR_TERMS_MAX, FACTS - 2 * OR_TERMS_MAX]) && got.length === FACTS && got[0] === 0 && got[FACTS - 1] === 2 * (FACTS - 1));
  let called = false;
  check("no terms: no read, no rows", (await readOrParts([], async () => { called = true; return [1]; })).length === 0 && !called);
  check("Turso's bound: a part's OR stays far below depth 100", OR_TERMS_MAX <= 60);

  // A: one team lecture of Statistik II, one built unit with FACTS picture facts; an item on each, ANSWERED of them answered
  const A = (await prisma.user.create({ data: { email: "or-depth-a@example.test" } })).id;
  await prisma.appConfig.create({ data: { userId: A, language: "german", conceptEngine: "team" } });
  await prisma.conceptLecture.create({ data: { id: "lt", userId: A, uploadId: "up", title: "Signifikanztests", semester: 1, subjectMain: SUBJ, moduleCode: "M5", lane: "team", status: "ready", buildState: "ready", createdAt: new Date(NOW.getTime() - 86_400_000) } });
  await prisma.concept.create({ data: { id: "k1", userId: A, lectureId: "lt", handle: "K1", name: "Signifikanztest", semester: 1, subjectMain: SUBJ, moduleCode: "M5", rank: "B", card: "{}", lane: "team", buildState: "built", cardKind: "Definition" } });
  const ids = Array.from({ length: FACTS }, (_, i) => `f${String(i + 1).padStart(3, "0")}`);
  await prisma.conceptFact.createMany({ data: ids.map((id, i) => ({ id, userId: A, conceptId: "k1", lectureId: "lt", moduleCode: "M5", handle: id, type: "definition", facet: "definition",
    subject: "Ablehnbereich", text: "", anchor: "", page: i + 1, status: "verified", verifiedBy: "pro", anchorKind: "image" })) });
  await prisma.conceptItem.createMany({ data: ids.map((id) => ({ id: `it-${id}`, userId: A, semester: 1, subjectMain: SUBJ, family: "reverse_cue", lane: "breadth", text: "Wo liegt die Ablehnung?",
    secret: "{}", targets: js({ primary: { kind: "fact", id }, facts: [id] }), dedupeKey: `q:${id}` })) });
  // one item resting on facts of two parts (f001 and f060): its answer counts for both, once
  await prisma.conceptItem.create({ data: { id: "it-mix", userId: A, semester: 1, subjectMain: SUBJ, family: "reverse_cue", lane: "breadth", text: "Vergleiche die Ablehnbereiche.",
    secret: "{}", targets: js({ primary: { kind: "fact", id: "f001" }, facts: ["f001", "f060"] }), dedupeKey: "q:mix" } });
  await prisma.conceptAttempt.createMany({ data: ids.slice(0, ANSWERED).map((id) => ({ userId: A, itemId: `it-${id}`, clientAttemptId: `ca-${id}`, studyDay: TODAY - 2, status: "graded" })) });

  console.log(`§2 ${FACTS} picture facts through the taps and the day view`);
  const old = sql.length;
  await prisma.conceptItem.findMany({ where: { userId: A, OR: ids.map((id) => ({ targets: { contains: id } })) }, select: { id: true } });
  check(`counter-case: the single read of before held ${FACTS} OR terms (Turso: „Expression tree is too large“)`, widest(old) === FACTS, widest(old));
  const tapsFrom = sql.length;
  const taps = await T.imageTapViews(A);
  check(`the taps: the ${ANSWERED} answered picture facts, by page`, taps.length === ANSWERED && js(taps.map((t) => t.factId)) === js(ids.slice(0, ANSWERED))
    && taps.every((t) => t.anchorKind === "image" && t.text === ""), taps.length);
  check(`…no statement holds more than ${OR_TERMS_MAX} OR terms`, widest(tapsFrom) <= OR_TERMS_MAX, widest(tapsFrom));
  // [owner, 2026-11-01] the day view reads picture taps only while his „Stimmt“ is on (`CONCEPT_POLICY.pictureTaps`, shipped
  // off): the read that failed in prod is pinned with it on
  const pictureTaps = (await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.pictureTaps as { on: boolean };
  pictureTaps.on = true;
  const dayFrom = sql.length;
  const view = (await fetchDayPlan(A, NOW).finally(() => { pictureTaps.on = false; })).view;
  check("the day view reads (it failed in prod) and lists the same picture taps", !!view && view.taps.figures.filter((f) => f.anchorKind === "image").length === ANSWERED);
  check(`…no statement of the day view holds more than ${OR_TERMS_MAX} OR terms`, widest(dayFrom) <= OR_TERMS_MAX, widest(dayFrom));

  console.log("§3 a row two parts match comes once");
  const citing = await itemsCiting(A, ["f001", ...ids.slice(1, 59), "f060"], ["verifying"]);
  check("itemsCiting over 60 facts (120 terms, three parts): it-mix once, every item once", citing.filter((id) => id === "it-mix").length === 1
    && new Set(citing).size === citing.length && citing.length === 61, citing.length);

  // B: a rebuilt ladder lecture (Nachbauen) whose Kern concepts the team engine adopted (lane "ladder", dialsAdoptedAt): six with
  // twenty verified definitions each, one page apiece, and „Median“ read backwards off the overview line of the last page
  const CORES = ["Varianz", "Spannweite", "Modus", "Quartil", "Schiefe", "Wölbung"], PER = 20, PAGES = CORES.length * PER + 1;
  console.log(`§4 the adopted cores' core-fact pages: ${PAGES} pages in parts, the day view with them`);
  const B = (await prisma.user.create({ data: { email: "or-depth-b@example.test" } })).id, adoptedAt = new Date(NOW.getTime() - 86_400_000);
  await prisma.appConfig.create({ data: { userId: B, language: "german", conceptEngine: "team" } });
  await prisma.conceptLecture.create({ data: { id: "lb", userId: B, uploadId: "up-b", title: "Deskriptive Statistik", semester: 1, subjectMain: SUBJ, moduleCode: "M5", lane: "ladder", status: "ready", createdAt: adoptedAt } });
  await prisma.conceptSource.create({ data: { id: "sb", userId: B, uploadId: "up-b", ordinal: 1, name: "vl2.pdf", mimeType: "application/pdf", format: "pdf", pageCount: PAGES, semester: 1, subjectMain: SUBJ, sha256: "b" } });
  const line = (page: number) => `Kennwert ${page} ist eine Maßzahl der Stichprobe.`;
  await prisma.conceptSourcePage.createMany({ data: Array.from({ length: PAGES }, (_, i) => i + 1).map((page) => (page === PAGES
    ? { userId: B, sourceId: "sb", page, title: "Überblick", text: "Überblick\nLagemaße: Median, Modus\nStreuungsmaße: Varianz, Spannweite" }
    : { userId: B, sourceId: "sb", page, title: `Folie ${page}`, text: line(page) })) });
  await prisma.concept.createMany({ data: [...CORES, "Median"].map((name, i) => ({ id: `kb${i}`, userId: B, lectureId: "lb", handle: `K${i + 1}`, name, semester: 1, subjectMain: SUBJ, moduleCode: "M5",
    rank: "A", card: "{}", lane: "ladder", buildState: "built", cardKind: "Definition", kern: true, dialsAdoptedAt: adoptedAt })) });
  const fact = (k: number, page: number, subject: string, relation: string, value: string, anchor: string) => ({ id: `fb${page}`, userId: B, conceptId: `kb${k}`, lectureId: "lb", moduleCode: "M5",
    handle: `F${page}`, type: "definition", facet: "definition", subject, relation, value, text: "", anchor, sourceId: "sb", page, status: "verified", verifiedBy: "pro" });
  await prisma.conceptFact.createMany({ data: [...Array.from({ length: PAGES - 1 }, (_, i) => fact(Math.floor(i / PER), i + 1, CORES[Math.floor(i / PER)], "ist", `Maßzahl ${i + 1}`, line(i + 1))),
    fact(CORES.length, PAGES, "Median", "ist eines der", "Lagemaße", "Lagemaße: Median, Modus")] });
  const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
  const loadFrom = sql.length;
  const kern = (await loadPlanData(B, NOW, TODAY)).kern;
  const pageReads = sql.slice(loadFrom).filter((q) => /\bConceptSourcePage\b/.test(q)).map(orTerms);
  check(`the ${PAGES} core-fact pages read in parts of ${OR_TERMS_MAX}, ${OR_TERMS_MAX}, ${PAGES - 2 * OR_TERMS_MAX} (one read held them all)`,
    js(pageReads) === js([OR_TERMS_MAX, OR_TERMS_MAX, PAGES - 2 * OR_TERMS_MAX]), pageReads);
  check("…every part's pages reach the core rule: the six adopted cores have a core to ask, „Median“ (its page in the last part) is coreless",
    CORES.every((_, i) => kern.get(`kb${i}`)?.adopted && !kern.get(`kb${i}`)?.legacy && !kern.get(`kb${i}`)?.coreless) && kern.get(`kb${CORES.length}`)?.coreless === true,
    [...kern].map(([id, k]) => `${id}:${k.adopted}:${k.legacy}:${k.coreless}`));
  const deskFrom = sql.length;
  check("the day view reads with them", !!(await fetchDayPlan(B, NOW)).view);
  check(`…no statement of the day view holds more than ${OR_TERMS_MAX} OR terms`, widest(deskFrom) <= OR_TERMS_MAX, widest(deskFrom));
}

main().catch((err) => { console.error(err); process.exit(1); });
