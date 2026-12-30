// @suite conceptexamdb
/**
 * Konzept-Lernen P12 — `src/lib/concepts/concept-profile-store.ts › saveProfile` and `› renameModuleCode`: a throwaway
 * SQLite via `prisma db push` through an extended Prisma client (a hook races a profile create), no dotenv, no Turso, no
 * model call; statistics only (root rule 12). Each pin with its counter-case:
 *   §1 a profile per Teil, each linked to its Exam row (two Teile of one subject), an update in place;
 *   §2 the refusals in order: validation, id, exam, exam_linked, a typed „S:“ key (vs an empty field), exists (and its race);
 *   §3 code_taken and code_shared against the Teil I/II pairing (the rename carries the paired subject along);
 *   §4 a NEW profile „M5“ over rows holding „S:statistik-ii“: all nine columns, the lexicon under „M5“ (SK12-09), a
 *      lane-ladder concept's version and dates kept, the counts per column.
 * A rename cut short, confirmation, paper mocks, the budget, the profiles view: tests/test-concept-exam-db-4.ts.
 */
// SECTIONS (grep "  // §"): §1 Teile · §2 refusals · §3 the Teil pairing · §4 the rename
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

/** Hook switch: the next profile create runs twice, so the second meets the first's row (another request saved the same Teil
 *  meanwhile). */
let raceProfileCreate = false;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-exam-db-3-test-"));
  const dbUrl = `file:${path.join(dir, "examdb3.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;   // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: {
        conceptModuleProfile: { async create({ args, query }) { if (raceProfileCreate) { raceProfileCreate = false; await query(args); } return query(args); } },
      },
    });
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptexamdb (tests/test-concept-exam-db-3.ts, the profile save and the module-code rename): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { saveProfile, renameModuleCode } = await import("../src/lib/concepts/concept-profile-store");
  const { validateProfile } = await import("../src/lib/concepts/concept-profile");
  const { moduleCodeFor } = await import("../src/lib/concepts/concept-knowledge-store");
  const { moduleLexicon } = await import("../src/lib/concepts/concept-module-lexicon");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

  const TUE = dayOfIso("2026-11-10");
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * 3_600_000);
  const date = (day: number) => berlinDateOfDay(day);
  const NOW = at(TUE);
  let seq = 0;
  const account = async (tag: string) => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, conceptsOverride: true, conceptEngine: "team" } });
    return userId;
  };
  const exam = async (userId: string, semester: number, subjectMain: string, iso: string, label = "Klausur") =>
    (await prisma.exam.create({ data: { userId, semester, subjectMain, label, date: date(dayOfIso(iso)) } })).id;
  const profileRow = (userId: string, id: string) => prisma.conceptModuleProfile.findFirst({ where: { id, userId } });
  const codesOf = async (userId: string, semester: number, subjectMain: string) =>
    (await prisma.conceptModuleProfile.findMany({ where: { userId, semester, subjectMain }, orderBy: { teil: "asc" } })).map((p) => `${p.teil}:${p.moduleCode}`).join(",");
  const NAMES: Record<string, [string, string]> = {
    "Statistik I": ["Median", "Modus"], "Statistik II": ["Konfidenzintervall", "Standardfehler"], "Methodenlehre": ["Varianzanalyse", "F-Test"],
    "Statistik III": ["Regression", "Residuum"], "Inferenzstatistik": ["Nullhypothese", "Alpha"], "Kombinatorik": ["Permutation", "Kombination"],
    "Stochastik": ["Zufallsexperiment", "Ereignisraum"], "Testtheorie": ["Reliabilität", "Validität"],
  };
  /** A built module of `subjectMain` holding `code` on every copy: lecture, two concepts, fact, memory row, item, edge, a mock. */
  const moduleRows = async (userId: string, semester: number, subjectMain: string, code: string, examId: string | null = null) => {
    const n = ++seq, [a, b] = NAMES[subjectMain];
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${n}`, semester, subjectMain, title: `${a} und ${b}`, status: "ready", lane: "team",
      buildState: "ready", moduleCode: code, createdAt: at(TUE - 20) } });
    const concept = (handle: string, name: string) => prisma.concept.create({ data: { userId, lectureId: lecture.id, semester, subjectMain, handle, name, rank: "A", card: "{}",
      lane: "team", cardKind: "Definition", moduleCode: code, tier: "T1", kern: handle === "K1", buildState: "built" } });
    const k1 = await concept("K1", a), k2 = await concept("K2", b);
    const fact = await prisma.conceptFact.create({ data: { userId, conceptId: k1.id, lectureId: lecture.id, moduleCode: code, handle: "F1", type: "definition", facet: "core",
      tier: "T1", subject: a, relation: "ist", value: `ein Kennwert der ${subjectMain}`, text: `${a} ist ein Kennwert der ${subjectMain}.`, anchor: `${a} ist ein Kennwert`, page: 3,
      status: "verified" } });
    const memory = await prisma.conceptMemory.create({ data: { userId, conceptId: k1.id, lectureId: lecture.id, semester, subjectMain, moduleCode: code, unitKind: "fact",
      unitId: fact.id, tier: "T1", phase: "review", stability: 6, reps: 2, lastReviewAt: at(TUE - 6), ladderDueDate: date(TUE + 3), nextReviewDate: date(TUE + 3) } });
    const item = await prisma.conceptItem.create({ data: { userId, semester, subjectMain, moduleCode: code, lectureId: lecture.id, conceptId: k1.id, family: "reverse_cue",
      lane: "breadth", text: `Wie heißt ein Kennwert der ${subjectMain}?`, secret: "{}", targets: js({ primary: { kind: "fact", id: fact.id } }), status: "live", dedupeKey: `q:1:${fact.id}` } });
    const edge = await prisma.conceptEdge.create({ data: { userId, fromId: k1.id, toId: k2.id, type: "CONFUSED_WITH", basis: "source", fromModule: code, toModule: code,
      status: "active", origin: "reader" } });
    const mock = examId ? await prisma.conceptMock.create({ data: { userId, semester, subjectMain, moduleCode: code, teil: 0, examId, kind: "app", plannedDay: date(TUE + 20),
      status: "planned", durationMin: 60 } }) : null;
    return { lecture, k1, k2, fact, memory, item, edge, mock };
  };
  /** The rows holding `code` per D37 column. */
  const holding = async (userId: string, code: string) => ({
    lecture: await prisma.conceptLecture.count({ where: { userId, moduleCode: code } }), concept: await prisma.concept.count({ where: { userId, moduleCode: code } }),
    fact: await prisma.conceptFact.count({ where: { userId, moduleCode: code } }), memory: await prisma.conceptMemory.count({ where: { userId, moduleCode: code } }),
    item: await prisma.conceptItem.count({ where: { userId, moduleCode: code } }), edgeFrom: await prisma.conceptEdge.count({ where: { userId, fromModule: code } }),
    edgeTo: await prisma.conceptEdge.count({ where: { userId, toModule: code } }), mock: await prisma.conceptMock.count({ where: { userId, moduleCode: code } }),
    profile: await prisma.conceptModuleProfile.count({ where: { userId, moduleCode: code } }),
  });
  const none = { lecture: 0, concept: 0, fact: 0, memory: 0, item: 0, edgeFrom: 0, edgeTo: 0, mock: 0, profile: 0 };

  // §1 a profile per Teil
  console.log("§1 two Teile of one subject, each linked to its Exam row");
  const ADA = await account("ada"), X = await account("xaver");
  const M = { semester: 1, subjectMain: "Methodenlehre" };
  const teil1Exam = await exam(ADA, 1, "Methodenlehre", "2026-12-17", "Teilklausur I"), teil2Exam = await exam(ADA, 1, "Methodenlehre", "2027-02-11", "Teilklausur II");
  const t1 = await saveProfile(ADA, { ...M, teil: 1, examId: teil1Exam, moduleCode: "", formatMix: { sc: 40, open_short: 30, case: 30 }, durationMin: 90, aids: ["Taschenrechner"],
    literature: { slides: true, chapters: ["Kapitel 3: Varianzanalyse"] }, software: "spss", source: "trainex", hasAltklausur: true, note: "Klausur fragt vor allem Rechenwege." }, false, NOW);
  const t2 = await saveProfile(ADA, { ...M, teil: 2, examId: teil2Exam, formatMix: {}, durationMin: 60 }, false, NOW);
  check("both Teile save", t1.ok && t2.ok && t1.id !== t2.id, { t1, t2 });
  const id1 = t1.ok ? t1.id : "", id2 = t2.ok ? t2.id : "";
  const r1 = await profileRow(ADA, id1), r2 = await profileRow(ADA, id2);
  check("each Teil keeps its own Exam row", r1?.teil === 1 && r1.examId === teil1Exam && r2?.teil === 2 && r2.examId === teil2Exam, { r1: r1?.examId, r2: r2?.examId });
  check("an empty code field stores the subject's derived key on both, the module's code", r1?.moduleCode === "S:methodenlehre" && r2?.moduleCode === "S:methodenlehre"
    && (await moduleCodeFor(ADA, 1, "Methodenlehre")) === "S:methodenlehre", [r1?.moduleCode, r2?.moduleCode]);
  check("the form's fields stored as JSON", r1?.formatMix === js({ sc: 40, open_short: 30, case: 30 }) && r1.aids === js(["Taschenrechner"])
    && r1.literature === js({ slides: true, chapters: ["Kapitel 3: Varianzanalyse"] }) && r1.durationMin === 90 && r1.software === "spss" && r1.source === "trainex"
    && r1.hasAltklausur && r1.note === "Klausur fragt vor allem Rechenwege." && r2?.formatMix === "{}" && r2.confirmedAt === null, r1);
  const upd = await saveProfile(ADA, { ...M, id: id1, teil: 1, examId: teil1Exam, formatMix: { sc: 35, open_short: 65 }, durationMin: 120 }, false, NOW);
  const r1b = await profileRow(ADA, id1);
  check("a save with its id updates the row in place (version +1)", upd.ok && upd.id === id1 && r1b?.durationMin === 120 && r1b.formatMix === js({ sc: 35, open_short: 65 })
    && r1b.version === (r1?.version ?? 0) + 1 && (await prisma.conceptModuleProfile.count({ where: { userId: ADA } })) === 2, { upd, v: r1b?.version });

  // §2 refusals
  console.log("§2 the refusals in order, each with its counter-case");
  const badMix = { ...M, id: id1, teil: 1, examId: teil1Exam, formatMix: { sc: 33, open_short: 67 } };
  const badRes = await saveProfile(ADA, badMix, false, NOW), wantText = validateProfile(badMix, []);
  check("a mix off the 5 % steps → 400 with validateProfile's text", !badRes.ok && badRes.status === 400 && !wantText.ok && badRes.error === wantText.error, badRes);
  const dup = await saveProfile(ADA, { ...M, teil: 1 }, false, NOW);
  check("a second profile of (code, Teil) → 400 „already exists“ (validated against all his profiles)", !dup.ok && dup.status === 400 && /already exists/.test(dup.error), dup);
  const stat1 = await saveProfile(ADA, { semester: 1, subjectMain: "Statistik I", teil: 0, moduleCode: "" }, false, NOW);
  const xProfile = await saveProfile(X, { ...M, teil: 0 }, false, NOW);
  // (valid bodies — Teil 0 is free — so only the id refuses them)
  const foreign = await saveProfile(ADA, { ...M, id: xProfile.ok ? xProfile.id : "", teil: 0 }, false, NOW);
  const unknown = await saveProfile(ADA, { ...M, id: "c-no-such-profile", teil: 0 }, false, NOW);
  const otherSubject = await saveProfile(ADA, { ...M, id: stat1.ok ? stat1.id : "", teil: 0 }, false, NOW);
  check("another user's profile id, an unknown id, his id of another subject → 404 „profile“",
    [foreign, unknown, otherSubject].every((r) => !r.ok && r.status === 404 && r.error === "profile") && stat1.ok && xProfile.ok, { foreign, unknown, otherSubject });
  check("counter-case: his own id saves (§1)", upd.ok);
  const xExam = await exam(X, 1, "Methodenlehre", "2027-02-11"), statExam = await exam(ADA, 1, "Statistik I", "2027-02-02"), sem2Exam = await exam(ADA, 2, "Methodenlehre", "2027-07-15");
  const examRefusals = await Promise.all([xExam, statExam, sem2Exam].map((examId) => saveProfile(ADA, { ...M, id: id2, teil: 2, examId }, false, NOW)));
  check("another user's exam, an exam of another module, of the same subject in another semester → 400 „exam“",
    examRefusals.every((r) => !r.ok && r.status === 400 && r.error === "exam"), examRefusals);
  check("…and nothing written: Teil II still links its own Exam row", (await profileRow(ADA, id2))?.examId === teil2Exam);
  const linked = await saveProfile(ADA, { ...M, teil: 0, examId: teil1Exam }, false, NOW);
  const relinked = await saveProfile(ADA, { ...M, id: id1, teil: 1, examId: teil1Exam, formatMix: { sc: 35, open_short: 65 }, durationMin: 120 }, false, NOW);
  check("an Exam row another profile links → 409 „exam_linked“; the profile linking it saves again", !linked.ok && linked.status === 409 && linked.error === "exam_linked" && relinked.ok,
    { linked, relinked });
  const typed = await saveProfile(ADA, { semester: 1, subjectMain: "Statistik I", id: stat1.ok ? stat1.id : "", teil: 0, moduleCode: "S:statistik" }, false, NOW);
  const typedOther = await saveProfile(ADA, { semester: 1, subjectMain: "Statistik I", id: stat1.ok ? stat1.id : "", teil: 0, moduleCode: "S:methodenlehre" }, false, NOW);
  check("a typed derived key other than the subject's own → 400 „moduleCode“ (never shown, so never typed)",
    [typed, typedOther].every((r) => !r.ok && r.status === 400 && r.error === "moduleCode"), { typed, typedOther });
  const ownKey = await saveProfile(ADA, { semester: 1, subjectMain: "Statistik I", id: stat1.ok ? stat1.id : "", teil: 0, moduleCode: "S:statistik-i" }, false, NOW);
  check("counter-cases: the empty field derived „S:statistik-i“; typing that very key saves unchanged",
    stat1.ok && ownKey.ok && (await profileRow(ADA, stat1.ok ? stat1.id : ""))?.moduleCode === "S:statistik-i", ownKey);
  const exists = await saveProfile(ADA, { ...M, teil: 1, moduleCode: "M7" }, false, NOW);
  check("another profile of this subject and Teil (a new code passes validation) → 409 „exists“ before any write",
    !exists.ok && exists.status === 409 && exists.error === "exists" && (await codesOf(ADA, 1, "Methodenlehre")) === "1:S:methodenlehre,2:S:methodenlehre", exists);
  raceProfileCreate = true;
  const raced = await saveProfile(ADA, { semester: 1, subjectMain: "Statistik I", teil: 2 }, false, NOW);
  check("a create that meets a row saved meanwhile (P2002) → 409 „exists“, one row of the Teil",
    !raced.ok && raced.status === 409 && raced.error === "exists" && !raceProfileCreate
    && (await prisma.conceptModuleProfile.count({ where: { userId: ADA, semester: 1, subjectMain: "Statistik I", teil: 2 } })) === 1, raced);

  // §3 the Teil pairing
  console.log("§3 code_taken and code_shared against the Teil I/II pairing");
  const BEA = await account("bea");
  const s1 = await moduleRows(BEA, 1, "Statistik I", "S:statistik-i"), s2 = await moduleRows(BEA, 2, "Statistik II", "S:statistik-ii");
  const ml = await moduleRows(BEA, 1, "Methodenlehre", "M7");
  check("Methodenlehre takes the code „M7“ its rows already hold (no rename)", (await saveProfile(BEA, { ...M, teil: 0, moduleCode: "M7" }, false, NOW)).ok);
  const taken = await saveProfile(BEA, { semester: 2, subjectMain: "Statistik II", teil: 2, moduleCode: "M7" }, false, NOW);
  check("Statistik II (Teil II) onto Methodenlehre's whole-module „M7“ → 409 „code_taken“, its rows untouched",
    !taken.ok && taken.status === 409 && taken.error === "code_taken" && (await prisma.conceptLecture.findUnique({ where: { id: s2.lecture.id } }))?.moduleCode === "S:statistik-ii"
    && (await prisma.conceptModuleProfile.count({ where: { userId: BEA, subjectMain: "Statistik II" } })) === 0, taken);
  const teilI = await saveProfile(BEA, { semester: 1, subjectMain: "Statistik I", teil: 1, moduleCode: "m5" }, false, NOW);
  check("Statistik I as Teil I with „m5“ → stored „M5“, its rows renamed", teilI.ok && (await holding(BEA, "M5")).lecture === 1
    && (await prisma.conceptLecture.findUnique({ where: { id: s1.lecture.id } }))?.moduleCode === "M5" && (await moduleCodeFor(BEA, 1, "Statistik I")) === "M5", teilI);
  const wholeOnM5 = await saveProfile(BEA, { semester: 2, subjectMain: "Statistik II", teil: 0, moduleCode: "M5" }, false, NOW);
  check("Statistik II as the whole module onto „M5“ → 409 „code_taken“ (only Teil II pairs with Teil I)",
    !wholeOnM5.ok && wholeOnM5.status === 409 && wholeOnM5.error === "code_taken", wholeOnM5);
  const teilII = await saveProfile(BEA, { semester: 2, subjectMain: "Statistik II", teil: 2, moduleCode: "M5" }, false, NOW);
  check("counter-case: Statistik II as Teil II onto „M5“ pairs — saved, its own rows renamed",
    teilII.ok && (await prisma.conceptMemory.findUnique({ where: { id: s2.memory.id } }))?.moduleCode === "M5" && (await moduleCodeFor(BEA, 2, "Statistik II")) === "M5"
    && (await holding(BEA, "S:statistik-ii")).lecture === 0, teilII);
  // a third subject holding the code with its Teil I, and one whose own Teil I would collide after the rename
  await moduleRows(BEA, 1, "Kombinatorik", "M8");
  check("Kombinatorik takes „M8“ as Teil I", (await saveProfile(BEA, { semester: 1, subjectMain: "Kombinatorik", teil: 1, moduleCode: "M8" }, false, NOW)).ok);
  await moduleRows(BEA, 3, "Statistik III", "S:statistik-iii");
  const s3t1 = await saveProfile(BEA, { semester: 3, subjectMain: "Statistik III", teil: 1 }, false, NOW);
  const s3t2 = await saveProfile(BEA, { semester: 3, subjectMain: "Statistik III", teil: 2 }, false, NOW);
  const s3onM5 = await saveProfile(BEA, { semester: 3, subjectMain: "Statistik III", id: s3t2.ok ? s3t2.id : "", teil: 2, moduleCode: "M5" }, false, NOW);
  const s3onM8 = await saveProfile(BEA, { semester: 3, subjectMain: "Statistik III", id: s3t2.ok ? s3t2.id : "", teil: 2, moduleCode: "M8" }, false, NOW);
  check("Statistik III's Teil II onto „M5“ → 400 (its Teil is taken); onto „M8“, where its own Teil I would meet Kombinatorik's → 409 „code_taken“",
    s3t1.ok && s3t2.ok && !s3onM5.ok && s3onM5.status === 400 && !s3onM8.ok && s3onM8.status === 409 && s3onM8.error === "code_taken"
    && (await codesOf(BEA, 3, "Statistik III")) === "1:S:statistik-iii,2:S:statistik-iii", { s3onM5, s3onM8 });
  await moduleRows(BEA, 2, "Stochastik", "M6");
  await moduleRows(BEA, 2, "Testtheorie", "M8");
  const rowsOnly = await saveProfile(BEA, { semester: 1, subjectMain: "Zeitreihenanalyse", teil: 2, moduleCode: "M6" }, false, NOW);
  const twoHold = await saveProfile(BEA, { semester: 1, subjectMain: "Zeitreihenanalyse", teil: 2, moduleCode: "M8" }, false, NOW);
  check("a Teil II onto a code only another subject's rows hold (no Teil named), or two subjects hold → 409 „code_taken“",
    [rowsOnly, twoHold].every((r) => !r.ok && r.status === 409 && r.error === "code_taken"), { rowsOnly, twoHold });
  const shared = await saveProfile(BEA, { semester: 1, subjectMain: "Statistik I", id: teilI.ok ? teilI.id : "", teil: 1, moduleCode: "M05" }, false, NOW);
  check("counter-case of code_shared: Teil I renames the paired code — both subjects' rows and profiles move to „M05“",
    shared.ok && (await codesOf(BEA, 1, "Statistik I")) === "1:M05" && (await codesOf(BEA, 2, "Statistik II")) === "2:M05"
    && (await prisma.conceptItem.findUnique({ where: { id: s2.item.id } }))?.moduleCode === "M05" && js(await holding(BEA, "M5")) === js(none), shared);
  const cleared = await saveProfile(BEA, { semester: 1, subjectMain: "Statistik I", id: teilI.ok ? teilI.id : "", teil: 1, moduleCode: "" }, false, NOW);
  check("an emptied field on the paired code → 409 „code_shared“: Statistik II never carries „S:statistik-i“", !cleared.ok && cleared.status === 409
    && cleared.error === "code_shared" && (await codesOf(BEA, 2, "Statistik II")) === "2:M05" && (await codesOf(BEA, 1, "Statistik I")) === "1:M05", cleared);
  await moduleRows(BEA, 1, "Inferenzstatistik", "S:inferenzstatistik");
  await moduleRows(BEA, 2, "Inferenzstatistik", "S:inferenzstatistik");
  check("Inferenzstatistik (semester 1) keeps its derived key as a profile", (await saveProfile(BEA, { semester: 1, subjectMain: "Inferenzstatistik", teil: 0 }, false, NOW)).ok);
  const sharedKey = await saveProfile(BEA, { semester: 2, subjectMain: "Inferenzstatistik", teil: 0, moduleCode: "M9" }, false, NOW);
  const both = await saveProfile(BEA, { semester: 2, subjectMain: "Inferenzstatistik", teil: 1, moduleCode: "M7" }, false, NOW);
  check("its semester-2 twin sharing „S:inferenzstatistik“ takes „M9“ → 409 „code_shared“ (semester 1 would move along), nothing moved; onto „M7“ too → „code_taken“ first",
    !sharedKey.ok && sharedKey.status === 409 && sharedKey.error === "code_shared" && js(await holding(BEA, "M9")) === js(none)
    && (await holding(BEA, "S:inferenzstatistik")).lecture === 2 && !both.ok && both.error === "code_taken", { sharedKey, both });
  check("Methodenlehre's rows never moved", (await prisma.conceptFact.findUnique({ where: { id: ml.fact.id } }))?.moduleCode === "M7");

  // §4 the rename
  console.log("§4 a new profile „M5“ over rows holding „S:statistik-ii“ (SK12-09)");
  const CLEO = await account("cleo");
  const s2Exam = await exam(CLEO, 2, "Statistik II", "2027-02-16");
  const rows = await moduleRows(CLEO, 2, "Statistik II", "S:statistik-ii", s2Exam);
  const other = await moduleRows(CLEO, 1, "Methodenlehre", "S:methodenlehre");
  const across = await prisma.conceptEdge.create({ data: { userId: CLEO, fromId: rows.k2.id, toId: other.k1.id, type: "CONFUSED_WITH", basis: "reasoning",
    fromModule: "S:statistik-ii", toModule: "S:methodenlehre", status: "active", origin: "linker" } });
  const back = await prisma.conceptEdge.create({ data: { userId: CLEO, fromId: other.k2.id, toId: rows.k1.id, type: "DEPENDS_ON", basis: "reasoning",
    fromModule: "S:methodenlehre", toModule: "S:statistik-ii", status: "active", origin: "linker" } });
  const ladderLecture = await prisma.conceptLecture.create({ data: { userId: CLEO, uploadId: "up-ladder", semester: 2, subjectMain: "Statistik II", title: "Teststärke",
    status: "ready", moduleCode: "S:statistik-ii", createdAt: at(TUE - 40) } });
  const adopted = await prisma.concept.create({ data: { userId: CLEO, lectureId: ladderLecture.id, semester: 2, subjectMain: "Statistik II", handle: "K1", name: "Effektstärke",
    rank: "A", kind: "Definition", tracked: true, trackedReason: "rank", level: 3, card: "{}", moduleCode: "S:statistik-ii", ladderDueDate: at(TUE + 5, 14),
    nextReviewDate: date(TUE + 4), lastGradedAt: at(TUE - 9, 18), version: 5, dialsAdoptedAt: at(TUE - 2) } });
  const uncodedLecture = await prisma.conceptLecture.create({ data: { userId: CLEO, uploadId: "up-uncoded", semester: 2, subjectMain: "Statistik II", title: "Power",
    status: "ready", createdAt: at(TUE - 45) } });
  const uncoded = await prisma.concept.create({ data: { userId: CLEO, lectureId: uncodedLecture.id, semester: 2, subjectMain: "Statistik II", handle: "K1", name: "Teststärke",
    rank: "A", kind: "Definition", tracked: true, trackedReason: "rank", card: "{}", ladderDueDate: date(TUE + 8), nextReviewDate: date(TUE + 8) } });
  const sibling = await saveProfile(CLEO, { semester: 2, subjectMain: "Statistik II", teil: 1, moduleCode: "" }, false, NOW);
  check("a Teil I profile first, its empty field deriving the key the rows hold", sibling.ok && (await codesOf(CLEO, 2, "Statistik II")) === "1:S:statistik-ii");
  const lexBefore = await moduleLexicon(CLEO, "M5");
  const created = await saveProfile(CLEO, { semester: 2, subjectMain: "Statistik II", teil: 2, examId: s2Exam, moduleCode: "M5" }, false, NOW);
  const after = await holding(CLEO, "M5");
  check("the new Teil II profile „M5“ renames all nine columns (the sibling profile too)", created.ok
    && js(after) === js({ lecture: 2, concept: 3, fact: 1, memory: 1, item: 1, edgeFrom: 2, edgeTo: 2, mock: 1, profile: 2 }) && js(await holding(CLEO, "S:statistik-ii")) === js(none), after);
  check("an edge keeps the other module's end", (await prisma.conceptEdge.findUnique({ where: { id: across.id } }))?.toModule === "S:methodenlehre"
    && (await prisma.conceptEdge.findUnique({ where: { id: back.id } }))?.fromModule === "S:methodenlehre");
  check("the other module's rows and an uncoded ladder row stay as they were", (await holding(CLEO, "S:methodenlehre")).lecture === 1
    && (await prisma.conceptFact.findUnique({ where: { id: other.fact.id } }))?.moduleCode === "S:methodenlehre"
    && (await prisma.concept.findUnique({ where: { id: uncoded.id } }))?.moduleCode === "" && (await prisma.conceptLecture.findUnique({ where: { id: uncodedLecture.id } }))?.moduleCode === "");
  const ladderAfter = await prisma.concept.findUnique({ where: { id: adopted.id } });
  check("the lane-ladder concept keeps its version, level and both instants (only its code moved)", ladderAfter?.version === 5 && ladderAfter.level === 3
    && ladderAfter.ladderDueDate?.getTime() === at(TUE + 5, 14).getTime() && ladderAfter.nextReviewDate?.getTime() === date(TUE + 4).getTime() && ladderAfter.moduleCode === "M5", ladderAfter);
  const lex = await moduleLexicon(CLEO, "M5"), lexOld = await moduleLexicon(CLEO, "S:statistik-ii");
  const owns = (l: typeof lex, kind: string, id: string) => l.terms.some((t) => t.ownerKind === kind && t.ownerId === id);
  check("the lexicon under „M5“ resolves the module: its concepts, the adopted and the uncoded ladder concept, its fact",
    owns(lex, "concept", rows.k1.id) && owns(lex, "concept", rows.k2.id) && owns(lex, "concept", adopted.id) && owns(lex, "concept", uncoded.id) && owns(lex, "fact", rows.fact.id)
    && !owns(lexBefore, "concept", rows.k1.id) && !owns(lexBefore, "fact", rows.fact.id), lex.terms.map((t) => t.label));
  check("…and nothing of it is left under the old key", !lexOld.terms.some((t) => t.ownerKind === "concept" || t.ownerKind === "fact"));
  const moved = await renameModuleCode(CLEO, "M5", "M05");
  check("renameModuleCode counts its rows per column", js(moved) === js({ lecture: 2, concept: 3, fact: 1, memory: 1, item: 1, edgeFrom: 2, edgeTo: 2, mock: 1, profile: 2 })
    && (await moduleCodeFor(CLEO, 2, "Statistik II")) === "M05", moved);
  check("an empty or an unchanged code moves nothing", js(await renameModuleCode(CLEO, "M05", "M05")) === js(none) && js(await renameModuleCode(CLEO, "", "M6")) === js(none)
    && (await prisma.concept.findUnique({ where: { id: uncoded.id } }))?.moduleCode === "");

}

main().catch((err) => { console.error(err); process.exit(1); });
