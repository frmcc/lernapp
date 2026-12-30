// @suite conceptstore
/**
 * Konzept-Lernen step 3 — the upload's commit points, the library read, the lecture delete
 * and the building sweep, run with `npm run test:conceptstore`.
 *
 * Offline but DB-backed, exactly like tests/test-job-heartbeat.ts: a throwaway SQLite file
 * built with `prisma db push` in a temp dir (dropped at the end; no dotenv, no Turso). No
 * LLM call. Statistics fixtures only (root rule 12).
 *
 * What is pinned, and why it matters:
 *   1. Berlin days (src/lib/concepts/concept-days.ts): "tomorrow" is the start of the next
 *      Berlin day across both DST switches, and yyyymmdd comes from the Berlin day, never
 *      from the stored instant's UTC date.
 *   2. Commit 1 writes BOTH dates (root rule 4) on Berlin tomorrow, tracks only A concepts
 *      (Stufe 1, cycle 1, the cycle size of the rank cap), leaves B/C undated, skips a topic
 *      without concepts, and on a failure deletes what it created.
 *   3. Commit 2 is idempotent: a second save of the same slot is ignored (P2002), a
 *      foreign concept is never written.
 *   4. The library never returns an open question's text or any EXPECTED point, orders
 *      A → B → C then by handle number, counts open questions and lists graded ones only.
 *   5. deleteLecture cascades, reports whether a sibling lecture still uses the archive,
 *      re-tracks A repeats (SAME_AS) of the deleted concepts and leaves muted ones muted.
 *   6. sweepBuildingLectures removes only lectures still "building" after 15 minutes.
 *   7. Tenant scoping: another user's ids read as absent everywhere.
 *   8. The done message is built by code (topics part only for more than one topic).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : String(d));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-store-test-"));
  const dbUrl = `file:${path.join(dir, "concepts.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    // Set BEFORE the first import: src/lib/db.ts picks its adapter at module load.
    process.env.DATABASE_URL = dbUrl;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const days = await import("../src/lib/concepts/concept-days");
    const store = await import("../src/lib/concepts/concept-store");
    const queries = await import("../src/lib/concepts/concept-queries");
    const { conceptUploadDoneMessage, firstDuePhrase } = await import("../src/lib/quiz/concept-upload");
    const schedule = await import("../src/lib/concepts/concept-schedule");
    const grades = await import("../src/lib/concepts/concept-grades");
    const { studyDayIso } = await import("../src/lib/concepts/concept-contract");
    const { CARD_VERSION, parseCard } = await import("../src/lib/concepts/concept-card");
    type NewConcept = import("../src/lib/concepts/concept-store").NewConcept;
    type ConceptCard = import("../src/lib/concepts/concept-card").ConceptCard;

    const card = (definition: string): ConceptCard => ({
      v: CARD_VERSION, definition, keyPoints: ["Breite hängt vom Stichprobenumfang ab"], evidence: ["Folie 4: Herleitung"],
      workedExample: "n = 25, s = 10: Standardfehler = 2", examRelevance: "Klausurstandard",
      plans: ["Definition abrufen", "-", "-", "-", "-"], avoid: "",
    });
    const concept = (topic: string, handle: string, name: string, rank: "A" | "B" | "C", extra: Partial<NewConcept> = {}): NewConcept => ({
      topic, handle, name, rank, rankBeforeSameAs: null, kind: "Method", tricky: false,
      tracked: rank === "A", cycleSize: 1, card: card(`${name}: Definition für die Statistik-Klausur.`), sameAsId: null, ...extra,
    });

    const alice = await prisma.user.create({ data: { email: "alice@example.test" } });
    const bob = await prisma.user.create({ data: { email: "bob@example.test" } });
    const archive = JSON.stringify({ fileUrl: "gs://bucket/users/a/Statistik.pdf", files: [{ url: "gs://bucket/users/a/Statistik.pdf", mimeType: "application/pdf", name: "Statistik.pdf" }], filesExpected: 1 });

    // ── 1. Berlin days ─────────────────────────────────────────────────────────
    console.log("Berlin days");
    check("tomorrow before the spring switch starts at 23:00 UTC", iso(days.berlinTomorrow(new Date("2026-03-28T12:00:00Z"))) === "2026-03-28T23:00:00.000Z", iso(days.berlinTomorrow(new Date("2026-03-28T12:00:00Z"))));
    check("tomorrow after the spring switch starts at 22:00 UTC", iso(days.berlinTomorrow(new Date("2026-03-29T12:00:00Z"))) === "2026-03-29T22:00:00.000Z");
    check("tomorrow on the autumn switch day starts at 23:00 UTC", iso(days.berlinTomorrow(new Date("2026-10-25T12:00:00Z"))) === "2026-10-25T23:00:00.000Z");
    check("00:30 Berlin still belongs to its own day", iso(days.berlinDayStart(new Date("2026-06-14T22:30:00Z"))) === "2026-06-14T22:00:00.000Z");
    check("yyyymmdd follows the Berlin day, not the UTC date", days.berlinYyyymmdd(new Date("2026-03-28T23:30:00Z")) === "20260329");
    const n = days.berlinDayNumber(new Date("2026-10-24T20:00:00Z"));
    check("day number round-trips to the day start", iso(days.berlinDateOfDay(n)) === iso(days.berlinDayStart(new Date("2026-10-24T20:00:00Z"))));
    check("two Berlin days later is n + 2 across the autumn switch", days.berlinDayNumber(new Date("2026-10-26T06:00:00Z")) - n === 2 && days.yyyymmddOfDay(n) === "20261024");

    // ── 2. commit 1 ───────────────────────────────────────────────────────────
    console.log("commit 1: lectures and concepts");
    const now = new Date("2026-03-28T12:00:00Z");
    const tomorrow = "2026-03-28T23:00:00.000Z";
    const up1 = await store.createLectureWithConcepts({
      userId: alice.id, uploadId: "upload-1", semester: 2, subjectMain: "Statistik II", notation: "σ, μ, n", language: "german",
      sourceMaterialContent: archive,
      topics: [
        { key: "T1", title: "Konfidenzintervalle", summary: "Intervallschätzung für den Mittelwert." },
        { key: "T2", title: "Lineare Regression", summary: "Kleinste Quadrate." },
        { key: "T3", title: "Leeres Thema", summary: "" },
      ],
      concepts: [
        concept("T1", "K4", "Stichprobenverteilung", "C"),
        concept("T1", "K3", "Zentraler Grenzwertsatz", "B"),
        concept("T1", "K10", "Standardfehler", "A"),
        concept("T1", "K2", "Konfidenzintervall", "A", { tricky: true, cycleSize: 2 }),
        concept("T2", "K5", "Kleinste-Quadrate-Schätzer", "A"),
        concept("T2", "K6", "Bestimmtheitsmaß", "B"),
      ],
      now,
    });
    const lectures1 = await prisma.conceptLecture.findMany({ where: { uploadId: "upload-1" }, include: { concepts: true } });
    check("one lecture per topic that holds concepts (the empty topic is skipped)", lectures1.length === 2 && up1.lectures.length === 2);
    check("every lecture is ready and shares upload, archive and notation", lectures1.every((l) => l.status === "ready" && l.sourceMaterialContent === archive && l.notation === "σ, μ, n" && l.semester === 2));
    check("the handle map covers every concept", up1.concepts.size === 6);
    const all1 = lectures1.flatMap((l) => l.concepts);
    const byHandle = new Map(all1.map((c) => [c.handle, c]));
    const tracked = all1.filter((c) => c.tracked);
    check("only the A concepts are tracked", tracked.map((c) => c.handle).sort().join() === "K10,K2,K5");
    check("tracked: both dates on Berlin tomorrow", tracked.every((c) => iso(c.ladderDueDate) === tomorrow && iso(c.nextReviewDate) === tomorrow) && iso(up1.dueDate) === tomorrow,
      tracked.map((c) => `${c.handle} ${iso(c.ladderDueDate)} ${iso(c.nextReviewDate)}`).join("; "));
    check("tracked: Stufe 1, cycle 1, review, reason rank", tracked.every((c) => c.level === 1 && c.cycle === 1 && c.phase === "review" && c.trackedReason === "rank"));
    check("the kept TRICKY A concept needs two questions", byHandle.get("K2")?.cycleSize === 2 && byHandle.get("K2")?.tricky === true && byHandle.get("K10")?.cycleSize === 1);
    const untracked = all1.filter((c) => !c.tracked);
    check("B/C: untracked, no dates, no reason, one question", untracked.length === 3 && untracked.every((c) => c.ladderDueDate === null && c.nextReviewDate === null && c.trackedReason === null && c.cycleSize === 1));
    check("concepts land in their topic's lecture", byHandle.get("K5")?.lectureId === up1.lectures.find((l) => l.topic === "T2")?.id);
    check("the card round-trips", parseCard(byHandle.get("K10")!.card).definition.startsWith("Standardfehler"));

    console.log("commit 1: a failure persists nothing");
    let threw = false;
    try {
      await store.createLectureWithConcepts({
        userId: alice.id, uploadId: "upload-fail", semester: 2, subjectMain: "Statistik II", notation: "", language: "german", sourceMaterialContent: null,
        topics: [{ key: "T1", title: "Varianzanalyse", summary: "" }],
        concepts: [concept("T1", "K1", "F-Test", "A"), concept("T1", "K1", "Quadratsummen", "B")],
        now,
      });
    } catch { threw = true; }
    check("a duplicate handle throws", threw);
    check("…and leaves no lecture and no concept behind",
      (await prisma.conceptLecture.count({ where: { uploadId: "upload-fail" } })) === 0 && (await prisma.concept.count({ where: { name: "F-Test" } })) === 0);

    // ── 3. commit 2 ───────────────────────────────────────────────────────────
    console.log("commit 2: first questions");
    const idOf = (h: string) => up1.concepts.get(h)!.id;
    const q = (h: string, slot: 1 | 2, text: string) => ({ conceptId: idOf(h), slot, text, expected: [`GEHEIM-${h}-${slot}: Stichprobenumfang nennen`], operation: "explanation", angle: "Interpretation" });
    const TEXT_A = "OFFEN-A: Erkläre, warum ein 95-%-Konfidenzintervall bei größerem Stichprobenumfang schmaler wird.";
    const TEXT_B = "OFFEN-B: Eine Studie berichtet ein Intervall von 4 bis 9. Was sagt es über den Mittelwert aus?";
    const TEXT_C = "OFFEN-C: Wie hängt der Standardfehler des Mittelwerts von der Standardabweichung und von n ab?";
    const s1 = await store.saveFirstQuestions(alice.id, [q("K2", 1, TEXT_A), q("K2", 2, TEXT_B), q("K10", 1, TEXT_C)]);
    check("three slots saved", s1.saved === 3 && s1.duplicate === 0 && s1.gone === 0 && s1.failed === 0, JSON.stringify(s1));
    const s2 = await store.saveFirstQuestions(alice.id, [q("K2", 1, "OFFEN-D: Eine zweite Fassung derselben Frage zum Konfidenzintervall.")]);
    check("a second save of the same slot is ignored (P2002)", s2.saved === 0 && s2.duplicate === 1, JSON.stringify(s2));
    const rows = await prisma.conceptQuestion.findMany({ where: { userId: alice.id }, orderBy: [{ conceptId: "asc" }, { slot: "asc" }] });
    check("still three rows, the first text kept", rows.length === 3 && !rows.some((r) => r.text.startsWith("OFFEN-D")));
    check("rows: cycle 1, rev 0, Stufe 1, kind first, open", rows.every((r) => r.cycle === 1 && r.rev === 0 && r.level === 1 && r.kind === "first" && r.status === "open"));
    check("expected points stored as JSON", JSON.parse(rows.find((r) => r.text === TEXT_C)!.expected)[0] === "GEHEIM-K10-1: Stichprobenumfang nennen");
    check("the question's lecture is its concept's", rows.every((r) => r.lectureId === byHandle.get(r.conceptId === idOf("K2") ? "K2" : "K10")?.lectureId));
    const s3 = await store.saveFirstQuestions(bob.id, [q("K5", 1, "OFFEN-E: Fremder Nutzer schreibt eine Frage zum Kleinste-Quadrate-Schätzer.")]);
    check("another user's concept is never written", s3.saved === 0 && s3.gone === 1 && (await prisma.conceptQuestion.count({ where: { conceptId: idOf("K5") } })) === 0);

    // ── 4. the library ────────────────────────────────────────────────────────
    console.log("the library");
    await sleep(15);
    const up2 = await store.createLectureWithConcepts({
      userId: alice.id, uploadId: "upload-2", semester: 2, subjectMain: "Statistik II", notation: "", language: "german",
      sourceMaterialContent: JSON.stringify({ fileUrl: "", files: [], filesExpected: 1 }),
      topics: [{ key: "T1", title: "Hypothesentests", summary: "" }],
      concepts: [
        concept("T1", "K1", "p-Wert", "B", { rankBeforeSameAs: "A", sameAsId: idOf("K2") }),
        concept("T1", "K2", "Fehler erster Art", "A"),
        concept("T1", "K3", "Teststärke", "B", { rankBeforeSameAs: "B", sameAsId: idOf("K10") }),
        concept("T1", "K4", "Einseitiger Test", "C", { rankBeforeSameAs: "A", sameAsId: idOf("K2") }),
      ],
      now,
    });
    await prisma.concept.update({ where: { id: up2.concepts.get("K4")!.id }, data: { trackedReason: "muted" } });
    const lib = await queries.fetchConceptLibrary(alice.id, now);
    const wire = JSON.stringify(lib);
    check("lectures newest first", lib.lectures.length === 3 && lib.lectures[0].uploadId === "upload-2");
    const conf = lib.lectures.find((l) => l.title === "Konfidenzintervalle")!;
    check("A → B → C, then handle number (K2 before K10)", conf.concepts.map((c) => c.handle).join() === "K2,K10,K3,K4", conf.concepts.map((c) => c.handle).join());
    check("open questions are counted", conf.concepts[0].openQuestions === 2 && conf.concepts[1].openQuestions === 1 && conf.concepts[2].openQuestions === 0);
    check("no open question's text is ever returned", ![TEXT_A, TEXT_B, TEXT_C].some((t) => wire.includes(t.slice(0, 7))));
    check("no expected point is ever returned", !wire.includes("GEHEIM") && !wire.includes("expected"));
    check("history is empty while nothing is graded", conf.concepts.every((c) => c.history.length === 0));
    check("hasSource follows the archive's fileUrl", conf.hasSource === true && lib.lectures[0].hasSource === false);
    check("dates are ISO strings of the Berlin day start", conf.concepts[0].nextReviewDate === tomorrow && conf.concepts[2].nextReviewDate === null);
    check("the card comes back parsed", conf.concepts[0].card.plans[0] === "Definition abrufen");
    const graded = rows.find((r) => r.text === TEXT_C)!;
    await prisma.conceptQuestion.update({ where: { id: graded.id }, data: { status: "graded", mastery: 85, gradedAt: new Date("2026-03-29T08:00:00Z") } });
    const lib2 = await queries.fetchConceptLibrary(alice.id, now);
    const k10 = lib2.lectures.flatMap((l) => l.concepts).find((c) => c.handle === "K10" && c.name === "Standardfehler")!;
    check("a graded question joins the history, text included", k10.history.length === 1 && k10.history[0].text === TEXT_C && k10.history[0].mastery === 85 && k10.openQuestions === 0);
    check("…while the still-open ones stay hidden", !JSON.stringify(lib2).includes("OFFEN-A") && !JSON.stringify(lib2).includes("OFFEN-B"));
    check("another user sees an empty library", (await queries.fetchConceptLibrary(bob.id, now)).lectures.length === 0);

    console.log("known concepts for SAME_AS");
    const known = await queries.fetchKnownConcepts(alice.id, 2, "Statistik II");
    check("tracked originals of the module only", known.map((k) => k.name).sort().join() === "Fehler erster Art,Kleinste-Quadrate-Schätzer,Konfidenzintervall,Standardfehler", known.map((k) => k.name).join());
    check("other semesters, modules and users know nothing", (await queries.fetchKnownConcepts(alice.id, 1, "Statistik II")).length === 0 && (await queries.fetchKnownConcepts(bob.id, 2, "Statistik II")).length === 0);

    // ── 5. deleteLecture ──────────────────────────────────────────────────────
    console.log("deleteLecture");
    const confId = up1.lectures.find((l) => l.topic === "T1")!.id;
    const regId = up1.lectures.find((l) => l.topic === "T2")!.id;
    check("another user's id → nothing", (await store.deleteLecture(bob.id, confId)) === null && (await prisma.conceptLecture.count({ where: { id: confId } })) === 1);
    const later = new Date("2026-04-02T10:00:00Z");
    const d1 = await store.deleteLecture(alice.id, confId, later);
    check("the first of two sibling lectures: the archive is still used", d1?.archiveStillUsed === true && d1?.sourceMaterialContent === archive && d1?.uploadId === "upload-1");
    check("its concepts and questions cascade", (await prisma.concept.count({ where: { lectureId: confId } })) === 0 && (await prisma.conceptQuestion.count({ where: { lectureId: confId } })) === 0);
    check("the sibling lecture is untouched", (await prisma.concept.count({ where: { lectureId: regId } })) === 2);
    const repeatA = await prisma.concept.findUniqueOrThrow({ where: { id: up2.concepts.get("K1")!.id } });
    const repeatB = await prisma.concept.findUniqueOrThrow({ where: { id: up2.concepts.get("K3")!.id } });
    const repeatMuted = await prisma.concept.findUniqueOrThrow({ where: { id: up2.concepts.get("K4")!.id } });
    check("an A repeat of a deleted concept is re-tracked", d1?.retracked === 1 && repeatA.tracked && repeatA.rank === "A" && repeatA.sameAsId === null && repeatA.trackedReason === "rank" && repeatA.level === 1 && repeatA.version === 1);
    check("…with both dates on Berlin tomorrow of the delete", iso(repeatA.ladderDueDate) === "2026-04-02T22:00:00.000Z" && iso(repeatA.nextReviewDate) === "2026-04-02T22:00:00.000Z");
    check("a B repeat and a muted A repeat stay untracked", !repeatB.tracked && repeatB.sameAsId !== null && !repeatMuted.tracked && repeatMuted.trackedReason === "muted");
    const d2 = await store.deleteLecture(alice.id, regId, later);
    check("the last lecture of the upload frees the archive", d2?.archiveStillUsed === false);
    check("a second delete of the same id → nothing", (await store.deleteLecture(alice.id, regId, later)) === null);

    // ── 6. sweepBuildingLectures ─────────────────────────────────────────────
    console.log("sweepBuildingLectures");
    const sweepNow = new Date();
    const mk = (userId: string, status: string, minutesAgo: number, title: string) => prisma.conceptLecture.create({
      data: { userId, uploadId: `sweep-${title}`, subjectMain: "Statistik II", title, status, createdAt: new Date(sweepNow.getTime() - minutesAgo * 60_000) },
    });
    const stale = await mk(alice.id, "building", 20, "Bayes-Statistik");
    const fresh = await mk(alice.id, "building", 5, "Bootstrap");
    const old = await mk(alice.id, "ready", 60, "Varianzanalyse");
    const bobs = await mk(bob.id, "building", 30, "Korrelation");
    await prisma.concept.create({ data: { userId: alice.id, lectureId: stale.id, semester: 1, subjectMain: "Statistik II", handle: "K1", name: "Prior", rank: "A", card: "{}" } });
    const swept = await store.sweepBuildingLectures(alice.id, sweepNow);
    const left = new Set((await prisma.conceptLecture.findMany({ select: { id: true } })).map((l) => l.id));
    check("only the stale building lecture of the user goes", swept === 1 && !left.has(stale.id) && left.has(fresh.id) && left.has(old.id) && left.has(bobs.id));
    check("its concepts cascade", (await prisma.concept.count({ where: { lectureId: stale.id } })) === 0);
    await queries.fetchConceptLibrary(bob.id, sweepNow);
    check("the library read sweeps its own user", !(await prisma.conceptLecture.findMany({ select: { id: true } })).some((l) => l.id === bobs.id));

    // ── 7. the done message ──────────────────────────────────────────────────
    console.log("the done message");
    const due = "fällig ab Samstag, 26.9.";
    check("DE, three topics", conceptUploadDoneMessage("german", { topics: 3, concepts: 14, questions: 8 }, due) === "3 Themen erkannt · 14 Konzepte, 8 Fragen — fällig ab Samstag, 26.9.");
    check("DE, one topic: no topics part", conceptUploadDoneMessage("german", { topics: 1, concepts: 14, questions: 8 }, due) === "14 Konzepte, 8 Fragen — fällig ab Samstag, 26.9.");
    check("DE singular", conceptUploadDoneMessage("german", { topics: 1, concepts: 1, questions: 1 }, due) === "1 Konzept, 1 Frage — fällig ab Samstag, 26.9.");
    check("EN twin", conceptUploadDoneMessage("english", { topics: 2, concepts: 9, questions: 0 }, "due today from 4 am") === "2 topics found · 9 concepts, 0 questions — due today from 4 am");

    // ── 8. the study day begins at 04:00 Berlin ─────────────────────────────
    // The owner's case, 2026-09-25: an upload at 00:32 on Friday said "morgen" and meant
    // Saturday. Now 00:32 still belongs to Thursday, so the first questions come on Friday.
    console.log("the study day begins at 04:00 Berlin");
    const thu = days.berlinDayNumber(new Date("2026-09-24T12:00:00Z"));
    const fri0032 = new Date("2026-09-24T22:32:59Z"); // Friday 00:32 CEST
    check("00:32 on Friday is still Thursday's study day", days.studyDayNumber(fri0032) === thu, String(days.studyDayNumber(fri0032) - thu));
    check("03:59 is still the day before", days.studyDayNumber(new Date("2026-09-25T01:59:00Z")) === thu);
    check("04:00 starts Friday", days.studyDayNumber(new Date("2026-09-25T02:00:00Z")) === thu + 1);
    check("in winter 03:59 CET is still the day before", days.studyDayNumber(new Date("2026-01-15T02:59:00Z")) === days.berlinDayNumber(new Date("2026-01-14T12:00:00Z")));
    check("in winter 04:00 CET starts the day", days.studyDayNumber(new Date("2026-01-15T03:00:00Z")) === days.berlinDayNumber(new Date("2026-01-15T12:00:00Z")));
    check("studyTomorrow at 00:32 Friday is Friday's date (the morning after)", iso(days.studyTomorrow(fri0032)) === "2026-09-24T22:00:00.000Z", iso(days.studyTomorrow(fri0032)));
    check("studyTomorrow on Friday afternoon is Saturday", iso(days.studyTomorrow(new Date("2026-09-25T13:00:00Z"))) === "2026-09-25T22:00:00.000Z");
    check("a study day starts 04:00 CEST in summer", iso(days.studyDayStart(new Date("2026-06-15T10:00:00Z"))) === "2026-06-15T02:00:00.000Z");
    check("at 03:30 the study day that started yesterday 04:00 is still running", iso(days.studyDayStart(new Date("2026-06-15T01:30:00Z"))) === "2026-06-14T02:00:00.000Z");
    check("spring switch night: the day starts 04:00 CEST", iso(days.studyDayStart(new Date("2026-03-29T10:00:00Z"))) === "2026-03-29T02:00:00.000Z", iso(days.studyDayStart(new Date("2026-03-29T10:00:00Z"))));
    check("spring switch night: 03:30 CEST is still Saturday", days.studyDayNumber(new Date("2026-03-29T01:30:00Z")) === days.berlinDayNumber(new Date("2026-03-28T12:00:00Z")));
    check("autumn switch night: the day starts 04:00 CET", iso(days.studyDayStart(new Date("2026-10-25T10:00:00Z"))) === "2026-10-25T03:00:00.000Z", iso(days.studyDayStart(new Date("2026-10-25T10:00:00Z"))));
    check("the client's study day matches (00:32 Friday → Thursday)", studyDayIso(fri0032) === "2026-09-24");
    check("the client's study day at 04:00 Friday", studyDayIso(new Date("2026-09-25T02:00:00Z")) === "2026-09-25");
    check("the client's study day across New Year", studyDayIso(new Date("2027-01-01T01:30:00Z")) === "2026-12-31");
    check("the decision day of an answer at 00:30 is the study day", schedule.planningFor("nobody", new Date("2026-09-24T22:30:00Z")).today === thu);
    const lastRev = schedule.examConceptOf({ id: "x", level: 2, maintenance: 0, ladderDueDate: new Date("2026-09-27T22:00:00Z"), lastGradedAt: new Date("2026-09-24T22:30:00Z"), lastMastery: 90, examKey: null, examConsolidateDay: null, examRefreshDay: null, examConsolidatedAt: null, examRefreshedAt: null });
    check("a review at 00:30 counts to the evening before for the exam planner", lastRev?.lastReviewDay === thu);
    check("the upload message names the day", firstDuePhrase("german", new Date("2026-09-25T22:00:00Z"), new Date("2026-09-25T13:00:00Z")) === "fällig ab Samstag, 26.9.", firstDuePhrase("german", new Date("2026-09-25T22:00:00Z"), new Date("2026-09-25T13:00:00Z")));
    check("…and after midnight says today from 4", firstDuePhrase("german", new Date("2026-09-24T22:00:00Z"), fri0032) === "fällig heute ab 4 Uhr");
    const enDue = firstDuePhrase("english", new Date("2026-09-25T22:00:00Z"), new Date("2026-09-25T13:00:00Z"));
    check("EN names the weekday and date", enDue.startsWith("due from ") && enDue.includes("Saturday") && enDue.includes("26"), enDue);

    const carol = await prisma.user.create({ data: { email: "carol@example.test" } });
    const late = await store.createLectureWithConcepts({
      userId: carol.id, uploadId: "upload-late", semester: 1, subjectMain: "Methodenlehre", notation: "", language: "german",
      sourceMaterialContent: null, topics: [{ key: "T1", title: "Varianzanalyse", summary: "Einfaktorielle ANOVA." }],
      concepts: [concept("T1", "K1", "F-Test", "A")], now: fri0032,
    });
    const lateRow = await prisma.concept.findFirstOrThrow({ where: { userId: carol.id } });
    check("an upload at 00:32 dates its first questions to the morning after (both dates)", iso(lateRow.ladderDueDate) === "2026-09-24T22:00:00.000Z" && iso(lateRow.nextReviewDate) === "2026-09-24T22:00:00.000Z" && iso(late.dueDate) === "2026-09-24T22:00:00.000Z", iso(lateRow.ladderDueDate));
    await store.saveFirstQuestions(carol.id, [{ conceptId: lateRow.id, slot: 1, text: "Wann ist ein F-Test angebracht, und was prüft er genau?", expected: ["Varianzen"], operation: null, angle: "" }]);
    const lateQ = await prisma.conceptQuestion.findFirstOrThrow({ where: { userId: carol.id } });
    const before = await queries.fetchConceptDeck(carol.id, new Date("2026-09-25T01:59:00Z"));
    check("at 03:59 the question is not due yet", before.rounds.length === 0 && before.today === "2026-09-24" && before.upcoming[0]?.date === "2026-09-25" && before.upcoming[0]?.count === 1, JSON.stringify({ today: before.today, up: before.upcoming[0] }));
    const early = await grades.claimQuestions(carol.id, "batch-early", [lateQ.id], new Date("2026-09-25T01:59:00Z"));
    check("…and cannot be claimed", early.questions.length === 0);
    const after = await queries.fetchConceptDeck(carol.id, new Date("2026-09-25T02:00:00Z"));
    check("at 04:00 it is on the desk", after.rounds.flatMap((r) => r.questions).some((x) => x.id === lateQ.id) && after.today === "2026-09-25");

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  if (failures) {
    console.error(`\n${failures} conceptstore check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptstore checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
