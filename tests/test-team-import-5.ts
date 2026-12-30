// @suite teamimport
/**
 * Konzept-Lernen team engine P11 — Nachbauen end to end (`npm run test:teamimport`; book §4.6 „import“, §5.6, D59, D73):
 * a TWO-topic ladder upload rebuilt through the real import DAG — adoption and `startBackfill` as the route runs them, then
 * the REAL drainer, executor, knowledge IO, reducers and code roles on the app's registry over its archived pdf-lib
 * statistics deck (a file:// copy, ALLOW_LOCAL_FILE_URLS) — through tests/team-upload-harness.ts: a throwaway SQLite, a
 * manual clock, no model call (the Reader from an inline script, builders and linker from what each request shows, the
 * verifier, quick author and item check as the harness answers them). Pinned: one run for the upload; T1 facts introduced
 * with their intake day, T2 sweep-only; every ladder column of the existing concepts untouched; no unit duplicating the
 * other topic's concepts (SK-02); every verified fact on a committed card (SK-04); the sources under the old upload id
 * (SK-03); both topic lectures ready; another upload untouched; after a flip back the ladder library and the refill's
 * writer input as before (SK-01); an anchor deleted before its intake leaves the run to its sibling. Statistics only (root
 * rule 12).
 */
import { ManualClock, T0, deckPdf, drive, line, openWorld } from "./team-upload-harness";
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik I";
const LADDER = [
  "name", "handle", "lectureId", "semester", "subjectMain", "rank", "rankBeforeSameAs", "kind", "tricky", "card", "sameAsId", "tracked", "trackedReason", "level", "phase",
  "maintenance", "lapseCount", "lapseStreak", "cycle", "cycleSize", "ladderDueDate", "nextReviewDate", "examKey", "examConsolidateDay", "examRefreshDay", "examConsolidatedAt",
  "examRefreshedAt", "lastMastery", "lastOutcome", "lastGradedAt", "lastGapNote", "nextFocus", "rideScores", "writeFailCount", "lastWriteFailAt", "version",
] as const;
const LECTURE = ["uploadId", "semester", "subjectMain", "title", "summary", "notation", "language", "status", "sourceMaterialContent", "legacyItemId"] as const;
const CARD = (definition: string) => js({ v: 1, definition, keyPoints: [], evidence: ["Folie 2"], workedExample: "", examRelevance: "hoch", plans: ["-", "-", "-", "-", "-"], avoid: "" });

/* ── the replies ─────────────────────────────────────────────────────────────────────────── */

const unit = (key: string, topic: string, name: string, tier: string, page: number, anchor: string, existing: string, deps = "-") => [
  "===UNIT_START===", `KEY: ${key}`, `TOPIC: ${topic}`, `NAME: ${name}`, "KIND: Begriff", "KERN: nein", "TRICKY: nein", `TIER: ${tier}`, "PRECISION: nein", "SET_LIKE: nein",
  `PAGES: ${page}`, `ANCHOR: „${anchor}“`, "EMPHASIS: -", `DEPENDS_ON: ${deps}`, "CONFUSABLE_WITH: -", `EXISTING: ${existing}`, "===UNIT_END===",
].join("\n");
const topic = (key: string, title: string) => ["===TOPIC_START===", `KEY: ${key}`, `TITLE: ${title}`, `SUMMARY: ${title} einer Verteilung.`, "===TOPIC_END==="].join("\n");
/** The backfill Reader over the whole deck, from its request: the upload's two topics, four units — each that its EXISTING
 *  block lists by name keeps that handle (as the prompt's NACHBAU rule asks), the rest are new; K4 Ausreißer is named by none. */
function readReply(text: string): string {
  const listed = new Map([.../<<<EXISTING>>>\n([\s\S]*?)\n<<<END EXISTING>>>/.exec(text)?.[1].matchAll(/^(K\d+) \| ([^|]+?) \|/gm) ?? []].map((m) => [m[2], m[1]]));
  const as = (name: string) => listed.get(name) ?? "-";
  return [
    "===MAP_START===", "MATERIAL_LANGUAGE: Deutsch", "DISCIPLINE: statistics", "SUBFIELD: Deskriptive Statistik", "MODULE_FIT: ja", "ARGUMENT:",
    "- definition: Streuung wird als Varianz gemessen [S. 2]", "- method: Spannweite und Quartile beschreiben die Breite [S. 4, 5]", "NOTATION: s², s", "SKIP: S. 1: Titelfolie; S. 6: Literatur", "===MAP_END===",
    topic("T1", "Varianz und Standardabweichung"), topic("T2", "Spannweite und Quartile"),
    unit("U1", "T1", "Varianz", "T1", 2, line("Varianz", 0), as("Varianz")), unit("U2", "T1", "Standardabweichung", "T1", 3, line("Standardabweichung", 0), as("Standardabweichung"), "U1"),
    unit("U3", "T2", "Spannweite", "T1", 4, line("Spannweite", 0), as("Spannweite")), unit("U4", "T2", "Interquartilsabstand", "T2", 5, line("Interquartilsabstand", 0), as("Interquartilsabstand")),
    "===SUMMARY_START===", "UNITS: 4", "FIGURES: 0", "LAST_PAGE_READ: 6", "===SUMMARY_END===",
  ].join("\n");
}
type F = { facet: string; type: string; tier: string; relation: string; value: string; page: number; anchor: string };
const def = (tier: string, value: string, page: number, anchor: string): F => ({ facet: "definition", type: "definition", tier, relation: "ist", value, page, anchor });
/** Each unit's facts by name, every anchor a sentence of the deck (the harness's verifier quotes it). */
const FACTS: Record<string, F[]> = {
  Varianz: [def("T1", "mittlere quadrierte Abweichung der Messwerte vom Mittelwert", 2, line("Varianz", 0)),
    { facet: "properties", type: "property", tier: "T1", relation: "beschreibt", value: "wie weit die Werte einer Verteilung streuen", page: 2, anchor: line("Varianz", 3) }],
  Standardabweichung: [def("T1", "Wurzel aus der Varianz", 3, line("Standardabweichung", 0)),
    { facet: "properties", type: "property", tier: "T2", relation: "hat", value: "dieselbe Einheit wie die Messwerte", page: 3, anchor: line("Standardabweichung", 1) }],
  Spannweite: [def("T1", "Differenz zwischen dem größten und dem kleinsten Messwert", 4, line("Spannweite", 0))],
  Interquartilsabstand: [def("T2", "Differenz zwischen dem dritten und dem ersten Quartil", 5, line("Interquartilsabstand", 0))],
};
/** A builder's reply from its request: the facts of every unit its UNITS block names (U-keys as the call gave them); a
 *  gap or repair call adds nothing. */
function buildReply(text: string): string {
  const units = /<<<UNITS>>>\n([\s\S]*?)\n<<<END UNITS>>>/.exec(text)?.[1] ?? "-";
  const named = text.includes("<<<REPAIR>>>") ? [] : [...units.matchAll(/^KEY: (U\d+) \| NAME: ([^|]+?) \|/gm)].map((m) => ({ key: m[1], name: m[2] }));
  let n = 0;
  const blocks = named.flatMap((u) => {
    const keys: string[] = [];
    const facts = (FACTS[u.name] ?? []).map((f) => {
      keys.push(`F${++n}`);
      return ["===FACT_START===", `KEY: F${n}`, `UNIT: ${u.key}`, `FACET: ${f.facet}`, `TYPE: ${f.type}`, `TIER: ${f.tier}`, `SUBJECT: ${u.name}`, `RELATION: ${f.relation}`,
        `VALUE: ${f.value}`, "QUALIFIER: -", "DIRECTION: none", "SYSTEM: -", "SET: -", "POS: -", "ALSO_CALLED: -", `PAGE: ${f.page}`, `ANCHOR: „${f.anchor}“`, "===FACT_END==="].join("\n");
    });
    return [...facts, ["===UNIT_STATUS_START===", `KEY: ${u.key}`, `FACTS: ${keys.join(", ") || "-"}`, "EMPTY: example", "NOTE: -", "===UNIT_STATUS_END==="].join("\n")];
  });
  return [...blocks, "===SUMMARY_START===", `FACTS: ${n}`, `UNITS: ${named.length}`, "===SUMMARY_END==="].join("\n");
}
const NO_EDGES = ["===SUMMARY_START===", "EDGES: 0", "===SUMMARY_END==="].join("\n");

async function main() {
  const w = await openWorld("team-import-5-test");
  const { prisma, mkUser, mkFile } = w;
  try {
    const { adoptLegacyConcepts } = await import("../src/lib/concepts/concept-adopt");
    const { startBackfill } = await import("../src/lib/concepts/concept-backfill");
    const { fetchConceptLibrary } = await import("../src/lib/concepts/concept-queries");
    const { collectDebtSlots } = await import("../src/lib/concepts/concept-slots");
    const { deleteLecture } = await import("../src/lib/concepts/concept-store");
    const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
    const now = new Date(T0);

    // His ladder world: upload „VL 3“ (two topic lectures sharing its handles and archived deck), and another upload.
    const u = await mkUser();
    const url = `file://${mkFile("vl3-streuung.pdf", await deckPdf()).path}`;
    const material = js({ fileUrl: url, files: [{ url, mimeType: "application/pdf", name: "vl3-streuung.pdf" }], filesExpected: 1 });
    const lecture = (uploadId: string, title: string, minutes: number, userId = u) => prisma.conceptLecture.create({
      data: { userId, uploadId, semester: 1, subjectMain: SUBJ, title, summary: `${title}: Kennwerte der Streuung.`, status: "ready", sourceMaterialContent: material, createdAt: new Date(T0 - 864e6 + 60_000 * minutes) },
    });
    const L1 = await lecture("up-vl3", "Varianz und Standardabweichung", 1), L2 = await lecture("up-vl3", "Spannweite und Quartile", 2), L3 = await lecture("up-vl1", "Lagemaße", 0);
    const concept = (l: { id: string; userId: string }, handle: string, name: string, x: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId: l.userId, lectureId: l.id, semester: 1, subjectMain: SUBJ, handle, name, rank: "B", kind: "Definition", card: CARD(`${name}: ein Kennwert.`), ...x },
    });
    const tracked = (level: number, due: number) => ({ rank: "A", tracked: true, trackedReason: "rank", level, cycle: 2, lapseCount: 1, lastGradedAt: new Date(T0 - 9 * 864e5),
      ladderDueDate: new Date(T0 + (due + 1) * 864e5), nextReviewDate: new Date(T0 + due * 864e5), lastGapNote: "Die Quadrierung fehlte.", nextFocus: "Abweichung vom Mittelwert" });
    const K1 = await concept(L1, "K1", "Varianz", tracked(3, 4)), K2 = await concept(L1, "K2", "Standardabweichung", tracked(2, 6));
    const K3 = await concept(L2, "K3", "Spannweite"), K4 = await concept(L2, "K4", "Ausreißer", { rank: "C" });
    const median = await concept(L3, "K1", "Median", tracked(2, 3));
    const existing = [K1, K2, K3, K4];
    const pick = (row: object | null, keys: readonly string[]) => js(keys.map((k) => (row as Record<string, unknown> | null)?.[k] ?? null));
    const ladderOf = async () => [...(await Promise.all(existing.map((c) => prisma.concept.findUnique({ where: { id: c.id } })))).map((c) => pick(c, LADDER)),
      ...(await Promise.all([L1, L2].map((l) => prisma.conceptLecture.findUnique({ where: { id: l.id } })))).map((l) => pick(l, LECTURE))].join("\n");
    const libraryOf = async () => js((await fetchConceptLibrary(u, now)).lectures.filter((l) => l.uploadId === "up-vl3"));
    const writerInput = async () => { const p = await collectDebtSlots(u, { now }); return js([p.lectures, p.slots, p.targets, p.reasons]); };
    const otherOf = async () => js([await prisma.conceptLecture.findUnique({ where: { id: L3.id } }), await prisma.concept.findUnique({ where: { id: median.id } })]);
    const [ladderPre, libraryPre, writerPre] = [await ladderOf(), await libraryOf(), await writerInput()];
    check("before: the library lists the upload's four concepts; the refill writes for Varianz with the upload's untracked siblings as ALSO candidates",
      libraryPre.includes("Ausreißer") && writerPre.includes(K1.id) && writerPre.includes("Spannweite"));

    // „Nachbauen“ as POST /api/concepts/backfill runs it: adoption first, then one import run per upload.
    console.log("Nachbauen of a two-topic ladder upload through the real import DAG");
    await adoptLegacyConcepts(u, now);
    const started = await startBackfill(u, { lectureId: L2.id }, now);
    const runs = await prisma.conceptRun.findMany({ where: { userId: u, kind: "import" } });
    const runId = runs[0]?.id ?? "-";
    check("ONE run for the upload (its lectures by the topic named), anchored on its oldest topic lecture; both lectures carry it",
      started?.enqueued === 1 && js(started.lectureIds) === js([L1.id, L2.id]) && runs.length === 1 && runs[0].periodKey === `import:${L1.id}`
        && (await prisma.conceptLecture.count({ where: { userId: u, buildRunId: runId } })) === 2, started);
    const otherPre = await otherOf();
    const coresPre = js(await prisma.conceptMemory.findMany({ where: { userId: u, unitKind: "core" }, orderBy: { unitId: "asc" } }));

    const clock = new ManualClock(T0);
    const m = w.model(clock, {}, { verifier: 10_000 });
    const roleOf = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    const asked: string[] = [];
    const gen: TeamGenerate = async (call) => {
      const role = roleOf.get(call.stepLabel) ?? "?";
      if (role !== "reader" && role !== "builder" && role !== "linker") return m.gen(call);
      await call.throwIfCancelled();
      await clock.sleep(30_000);
      const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
      if (role === "reader") asked.push(text);
      return { text: role === "reader" ? readReply(text) : role === "builder" ? buildReply(text) : NO_EDGES, served: null };
    };
    const drain = (userId: string) => drive(runDrainSlice(userId, clock, gen, {
      registry: w.REG, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
      modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
    }), clock);
    await drain(u);

    check("ONE backfill Reader call; its EXISTING lists the concepts of BOTH topic lectures (D73)", asked.length === 1
      && ["K1 | Varianz", "K2 | Standardabweichung", "K3 | Spannweite", "K4 | Ausreißer"].every((x) => asked[0].includes(x)) && !asked[0].includes("Median"));
    const run = await prisma.conceptRun.findUniqueOrThrow({ where: { id: runId } });
    const tasks = await prisma.conceptTask.findMany({ where: { runId } });
    check("the run ends done, every task done (intake, backfill Reader, builders, c1, settle, verify, c2, linkers); its job done",
      run.status === "done" && tasks.every((t) => t.status === "done") && ["intake", "c1", "c2"].every((k) => tasks.some((t) => t.key === k))
        && tasks.some((t) => t.role === "reader" && JSON.parse(t.input).mode === "backfill") && (await prisma.backgroundJob.findUnique({ where: { id: runId } }))?.status === "done",
      tasks.filter((t) => t.status !== "done").map((t) => `${t.key}:${t.status}:${t.error}`));
    const lectures = await prisma.conceptLecture.findMany({ where: { userId: u, uploadId: "up-vl3" }, orderBy: { createdAt: "asc" } });
    check("both topic lectures end ready (status as the ladder left it), still lane ladder", lectures.length === 2
      && lectures.every((l) => l.buildState === "ready" && l.status === "ready" && l.lane === "ladder" && l.buildRunId === runId), lectures.map((l) => l.buildState));

    const units = await prisma.concept.findMany({ where: { userId: u, lecture: { uploadId: "up-vl3" } }, orderBy: { handle: "asc" } });
    const created = units.filter((c) => c.lane === "team");
    const names = new Set(existing.map((c) => c.name.toLowerCase()));
    check("one new unit, lane team on the other topic's lecture, never Kern or tracked; none duplicates a concept of either topic (SK-02)",
      created.length === 1 && created[0].name === "Interquartilsabstand" && created[0].lectureId === L2.id && !created[0].kern && !created[0].tracked
        && created.every((c) => !names.has(c.name.toLowerCase())) && new Set(units.map((c) => c.handle)).size === units.length, units.map((c) => `${c.handle}:${c.name}:${c.lane}`));
    check("every ladder column of the existing concepts and lectures untouched (rank, tracking, Stufe, both dates, card, version)", (await ladderOf()) === ladderPre);
    const k4 = units.find((c) => c.id === K4.id);
    check("…the concept no unit named stays outside the build (no card, no build state)", k4?.cardRev === 0 && k4.buildState === ""
      && (await prisma.conceptCardRevision.count({ where: { conceptId: K4.id } })) === 0);
    check("…the adopted cores keep their rows (both copied dates)", js(await prisma.conceptMemory.findMany({ where: { userId: u, unitKind: "core" }, orderBy: { unitId: "asc" } })) === coresPre);

    const facts = await prisma.conceptFact.findMany({ where: { userId: u, runId } });
    const verified = facts.filter((f) => f.status === "verified");
    const revisions = await prisma.conceptCardRevision.findMany({ where: { userId: u, conceptId: { in: units.map((c) => c.id) } } });
    const onCard = (f: { id: string; conceptId: string }) => {
      const c = units.find((x) => x.id === f.conceptId);
      return !!c && c.cardRev >= 1 && !!revisions.find((r) => r.conceptId === c.id && r.rev === c.cardRev)?.card.includes(f.id);
    };
    check("every verified fact of the run on a committed card (SK-04); each card rev 1, reason backfill", verified.length >= 5 && verified.every(onCard)
      && revisions.length === 4 && revisions.every((r) => r.rev === 1 && r.reason === "backfill"), revisions.map((r) => `${r.conceptId}:${r.rev}:${r.reason}`));
    const rows = await prisma.conceptMemory.findMany({ where: { userId: u, unitKind: "fact", unitId: { in: verified.map((f) => f.id) } } });
    const tierOf = new Map(verified.map((f) => [f.id, f.tier]));
    const t1 = rows.filter((r) => tierOf.get(r.unitId) === "T1"), t2 = rows.filter((r) => tierOf.get(r.unitId) === "T2");
    check("T1 facts introduced: phase new, both dates their intake day (the next study day, Thursday 15.10.)", t1.length >= 2
      && t1.every((r) => r.phase === "new" && !r.sweepOnly && r.ladderDueDate?.toISOString() === "2026-10-14T22:00:00.000Z" && r.nextReviewDate?.getTime() === r.ladderDueDate.getTime()),
      t1.map((r) => `${r.phase}:${r.ladderDueDate?.toISOString()}`));
    check("T2 facts sweep-only: no date (D59, K-L6)", t2.length >= 2 && t2.every((r) => r.sweepOnly && r.nextReviewDate === null), t2.map((r) => `${r.sweepOnly}:${r.nextReviewDate}`));

    const sources = await prisma.conceptSource.findMany({ where: { userId: u } });
    const lookup = await prisma.conceptSource.findFirst({ where: { id: facts[0]?.sourceId ?? "-", userId: u, uploadId: L2.uploadId } });
    check("the deck's source under the OLD upload id at the ladder's URL: the source route's lookup (uploadId = the lecture's) finds it (SK-03)",
      sources.length === 1 && sources[0].uploadId === "up-vl3" && sources[0].archiveUrl === url && lookup?.id === sources[0].id && facts.every((f) => f.sourceId === sources[0].id));
    check("another upload's lecture and concept untouched", (await otherOf()) === otherPre);

    await prisma.appConfig.update({ where: { userId: u }, data: { conceptEngine: "ladder" } });
    check("flip back: the upload's ladder library as before Nachbauen — the lane-team unit not listed (SK-01)", (await libraryOf()) === libraryPre);
    check("…and the refill's writer input as before (no rebuilt unit rides along or partners)", (await writerInput()) === writerPre);

    // The anchor deleted before its intake: the delete keeps the run its other topic lecture names, which stands in.
    const v = await mkUser();
    const [D1, D2] = [await lecture("up-vl4", "Varianz und Standardabweichung", 1, v), await lecture("up-vl4", "Spannweite und Quartile", 2, v)];
    const spannweite = await concept(D2, "K2", "Spannweite");
    const startedV = await startBackfill(v, { all: true }, now);
    await deleteLecture(v, D1.id, now);
    await drain(v);
    const runV = await prisma.conceptRun.findFirst({ where: { userId: v, kind: "import" } });
    const [d2, k2] = [await prisma.conceptLecture.findUnique({ where: { id: D2.id } }), await prisma.concept.findUnique({ where: { id: spannweite.id } })];
    check("an anchor deleted before the intake: its sibling stands in — the run done, the topic rebuilt and ready",
      startedV?.enqueued === 1 && runV?.periodKey === `import:${D1.id}` && runV.status === "done" && d2?.buildState === "ready" && d2.buildRunId === runV.id
        && k2?.cardRev === 1 && (await prisma.conceptSource.count({ where: { userId: v, uploadId: "up-vl4" } })) === 1, [runV?.status, d2?.buildState, k2?.cardRev]);
  } finally {
    await prisma.$disconnect();
    w.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nteamimport (tests/test-team-import-5.ts): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
