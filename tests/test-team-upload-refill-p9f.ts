// @suite teamupload
/**
 * The P9f settle slot on a database — a file of `npm run test:teamupload` (the harness: tests/team-upload-harness.ts, its
 * throwaway SQLite; no upload is driven here, the rows are written as the settle and the verifier leave them). Statistics
 * only (root rule 12).
 *
 * Should 1 — the refill at c2 (`team-knowledge-settle.ts › refillFreedSlots`): a T1 fact verification dropped and one it
 * left anchored that teaches nothing (an unusable quote) free their slots; the library's verified fact its builder put on
 * T1 rises into one, its unit gets a card revision (`fix`, note „refill“) whose commit introduces its T1 memory row, the
 * slot no library fact may take stays empty and is warned, a set whose members verification dropped is dropped, nothing
 * locked moves (a T2 fact, a T3 fact of builder tier T2 while T2 is full), and a second pass writes nothing. [P9f review] The
 * units to revise come from the rises' stored mark: a retry after a failure between the writes and the revisions still
 * revises them, and a later c2 task does not revise them again.
 * Call 3 — the card commit (`concept-fact-store.ts › commitCardRevision` over `concept-row-reconcile.ts › kernCoreReady`):
 * a Kern's only askable core fact has no fact row beside its core row; a Kern with two keeps both fact rows.
 * The c2 barrier as the registry runs it (`team-knowledge-settle.ts › withSettle` around `team-code-roles.ts › runC2`, the
 * integrator's wiring): it refills the freed T1 slot before the first-question calls, so the risen fact is asked in the same
 * pass; a library fact with no free slot of its tier stays on T3 and unasked; the bare code module refills nothing.
 */
// SECTIONS (grep "    // §"):
//   §1 the card commit: a sole core rides its core row · §2 the refill at c2 · §3 the c2 barrier refills before it asks
import type { QuickAuthorInput } from "../src/lib/team/team-code-roles";
import type { ReduceContext, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import { T0, check, finish, openWorld } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-refill-p9f");
  const { prisma, mkUser } = w;
  try {
    const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
    const { refillFreedSlots } = await import("../src/lib/team/team-knowledge-settle");
    const { barrierModule } = await import("../src/lib/team/team-code-roles");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    const { C2_KEY } = await import("../src/lib/concepts/concept-team-dag");
    const u = await mkUser();
    const UP = "up-refill-p9f";
    const lecture = await prisma.conceptLecture.create({ data: { userId: u, uploadId: UP, subjectMain: "Statistik I", title: "Streuung und Lage", lane: "team", buildState: "facts" } });
    const source = await prisma.conceptSource.create({ data: {
      userId: u, uploadId: UP, ordinal: 0, name: "vl4-streuung.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 3, semester: 1, subjectMain: "Statistik I", sha256: "p9f-refill",
    } });
    const pages = [
      ["Streuung", "Die Spannweite ist Maximum minus Minimum.\nDie Standardabweichung ist die Wurzel der Varianz.\nDer Interquartilsabstand ist robust."],
      ["Lage", "Der Median teilt die geordnete Reihe.\nDer Modus ist der häufigste Wert."],
      ["Varianz und Kovarianz", "Die Varianz ist die mittlere quadrierte Abweichung.\nDie Kovarianz misst den gemeinsamen Verlauf.\nDie Kovarianz ist nicht normiert."],
    ];
    for (const [i, [title, body]] of pages.entries()) {
      await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId: u, page: i + 1, title, text: `${title}\n${body}`, words: body.split(/\s+/).length } });
    }
    const base = { userId: u, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", rank: "B", card: "{}", lane: "team", runId: UP, buildState: "pending" };
    const unit = (handle: string, name: string, tier: string, page: number, kern = false) =>
      prisma.concept.create({ data: { ...base, handle, name, kind: "Definition", cardKind: "Definition", kern, tier, pageFrom: page, pageTo: page } });
    const streuung = await unit("K1", "Streuungsmaße", "T1", 1), lage = await unit("K2", "Lagemaße", "T2", 2);
    const varianz = await unit("K3", "Varianz", "T1", 3, true), kovarianz = await unit("K4", "Kovarianz", "T1", 3, true);
    let n = 0;
    const fact = (conceptId: string, page: number, subject: string, value: string, tier: string, status: string, o: Record<string, unknown> = {}) =>
      prisma.conceptFact.create({ data: {
        userId: u, conceptId, lectureId: lecture.id, runId: UP, sourceId: source.id, handle: `F${++n}`, type: "definition", facet: "definition", tier, subject, relation: ":", value,
        text: `${subject}: ${value}`, anchor: `${subject} ${value}`, page, status, match: "exact", ...o,
      } });

    // §1 the card commit: a sole core rides its core row
    console.log("call 3: a Kern's only askable core fact rides its core row");
    {
      const k1 = await fact(varianz.id, 3, "Varianz", "die mittlere quadrierte Abweichung", "T1", "verified");
      await fact(varianz.id, 3, "Varianz", "reagiert stark auf Ausreißer", "T3", "verified", { type: "property", facet: "properties", note: "settled:T3" });
      const c1 = await fact(kovarianz.id, 3, "Kovarianz", "misst den gemeinsamen Verlauf", "T1", "verified");
      const c2 = await fact(kovarianz.id, 3, "Kovarianz", "ist nicht normiert", "T2", "verified");
      for (const id of [varianz.id, kovarianz.id]) await commitCardRevision(u, id, "build", null, new Date(T0));
      const rows = async (conceptId: string) => (await prisma.conceptMemory.findMany({ where: { userId: u, conceptId }, orderBy: { unitKind: "asc" } })).map((r) => `${r.unitKind}:${r.unitId === conceptId ? "unit" : r.unitId}:${r.tier}`);
      const v = await rows(varianz.id), k = await rows(kovarianz.id);
      check("a Kern whose core is ONE askable fact gets its core row and no fact row for that fact (run 4's K47 held two rows for one fact)",
        v.join() === "core:unit:T1" && !v.some((r) => r.includes(k1.id)), v);
      check("…a Kern with two askable core facts keeps a fact row for each beside its core row", k.includes("core:unit:T1") && k.includes(`fact:${c1.id}:T1`) && k.includes(`fact:${c2.id}:T2`), k);
    }

    // §2 the refill at c2
    console.log("Should 1: the refill at c2 fills what verification freed");
    {
      const a1 = await fact(streuung.id, 1, "Spannweite", "Maximum minus Minimum", "T1", "verified");
      await fact(streuung.id, 1, "Interquartilsabstand", "robust", "T1", "dropped", { note: "verify:UNSUPPORTED" });
      const a4 = await fact(streuung.id, 1, "Standardabweichung", "2,5", "T1", "anchored", { type: "number", risk: true, note: "quote_invalid" });
      const a3 = await fact(streuung.id, 1, "Standardabweichung", "die Wurzel der Varianz", "T3", "verified", { note: "settled:T1" });
      const set = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: streuung.id, lectureId: lecture.id, runId: UP, handle: "S1", name: "2 Streuungsmaße", tier: "T1", size: 2, status: "complete", page: 1 } });
      for (const [i, v] of ["Varianz", "Spannweite"].entries()) {
        await fact(streuung.id, 1, "2 Streuungsmaße", v, "T1", "dropped", { type: "classification", setId: set.id, setPos: i + 1, note: "verify:PARTLY" });
      }
      const b1 = await fact(lage.id, 2, "Median", "teilt die geordnete Reihe", "T2", "verified");
      const b2 = await fact(lage.id, 2, "Modus", "der häufigste Wert", "T3", "verified", { note: "settled:T2" });
      for (const id of [streuung.id, lage.id]) await commitCardRevision(u, id, "build", null, new Date(T0));
      const before = await prisma.conceptMemory.findMany({ where: { userId: u, unitKind: "fact", unitId: { in: [a1.id, a3.id, b1.id, b2.id] } } });
      check("before: the card commit gave the studied facts their rows and the library's none", before.map((r) => r.unitId).sort().join() === [a1.id, b1.id].sort().join());

      const run = { id: UP, userId: u, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
        callCap: 120, callCount: 0, input: { kernCap: 2, t1Cap: 3, t2Cap: 1 } } as unknown as RunRecord;
      const ctx: ReduceContext = { userId: u, language: "german", now: new Date(T0), run, served: null, taskId: "task-c2", warn: () => {} };
      const first = await refillFreedSlots(ctx, UP);
      const row = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id }, select: { tier: true, status: true, note: true } });
      const [r3, rb2, r1, rb1, r4] = await Promise.all([row(a3.id), row(b2.id), row(a1.id), row(b1.id), row(a4.id)]);
      check("of the two T1 slots freed (a verify drop, an anchored fact that teaches nothing), the verified library fact its builder put on T1 takes one",
        first.refilled === 1 && r3.tier === "T1" && r3.status === "verified" && /settled:T1/.test(r3.note ?? ""), [first, r3]);
      check("…the other stays empty and is warned; T2 is full, so the library's T2 fact stays where it is; nothing locked moves",
        first.warnings.length === 1 && /1 T1 slot/.test(first.warnings[0]) && rb2.tier === "T3" && r1.tier === "T1" && rb1.tier === "T2" && r4.tier === "T1" && r4.status === "anchored",
        [first.warnings, rb2, r1, rb1, r4]);
      const mem = await prisma.conceptMemory.findFirst({ where: { userId: u, unitKind: "fact", unitId: a3.id } });
      const revs = await prisma.conceptCardRevision.findMany({ where: { userId: u, conceptId: streuung.id }, orderBy: { rev: "asc" } });
      check("…its unit gets a card revision (fix, note „refill“, the c2 task) whose commit introduces its memory row on T1",
        mem?.tier === "T1" && revs.length === 2 && revs[1].reason === "fix" && revs[1].note === "refill" && revs[1].taskId === "task-c2", [mem, revs.map((r) => [r.rev, r.reason, r.note, r.taskId])]);
      check("…a set whose members verification dropped is dropped (its two slots were free)",
        (await prisma.conceptFactSet.findUniqueOrThrow({ where: { id: set.id } })).status === "dropped");
      const second = await refillFreedSlots(ctx, UP);
      const revsAfter = await prisma.conceptCardRevision.count({ where: { userId: u, conceptId: streuung.id } });
      check("a second pass finds the slots filled: no rise, no new revision, the same warning", second.refilled === 0 && revsAfter === 2 && second.warnings.join() === first.warnings.join(),
        [second, revsAfter]);
      // [P9f review, P9F-COR-7] A pass that failed between its writes and its revisions: the rise stored with its mark, no revision.
      const spread = await unit("K5", "Streuungszerlegung", "T1", 1);
      const lost = await fact(spread.id, 1, "Streuungszerlegung", "Quadratsummen von Effekt und Fehler", "T3", "verified", { note: "settled:T1" });
      await commitCardRevision(u, spread.id, "build", null, new Date(T0));
      await prisma.conceptFact.update({ where: { id: lost.id }, data: { tier: "T1", note: "settled:T1,refill" } });
      const retry = await refillFreedSlots(ctx, UP);
      const lostRow = await prisma.conceptMemory.findFirst({ where: { userId: u, unitKind: "fact", unitId: lost.id } });
      const spreadRevs = await prisma.conceptCardRevision.findMany({ where: { userId: u, conceptId: spread.id }, orderBy: { rev: "asc" } });
      check("the retry of a pass that failed after its writes finds no rise, yet revises the unit its mark names: the row on T1 (the c2 task's `fix`), the done unit untouched",
        retry.refilled === 0 && (await row(a3.id)).note === "settled:T1,refill" && lostRow?.tier === "T1" && spreadRevs.map((r) => `${r.reason}:${r.note}:${r.taskId ?? ""}`).join() === "build::,fix:refill:task-c2"
          && (await prisma.conceptCardRevision.count({ where: { userId: u, conceptId: streuung.id } })) === 2, [retry, lostRow, spreadRevs.map((r) => [r.reason, r.note, r.taskId])]);
      const later = await refillFreedSlots({ ...ctx, taskId: "task-c2-later" }, UP);
      check("…a later c2 task revises no unit an earlier task already revised for its refill",
        later.refilled === 0 && (await prisma.conceptCardRevision.count({ where: { userId: u, conceptId: { in: [streuung.id, spread.id] } } })) === 4);
    }

    // §3 the c2 barrier refills before it asks
    console.log("Should 1 wired: the c2 barrier refills before the first-question calls");
    {
      const v = await mkUser();
      const UP2 = "up-refill-c2-p9f";
      const lec = await prisma.conceptLecture.create({ data: { userId: v, uploadId: UP2, subjectMain: "Statistik I", title: "Lagemaße", lane: "team", buildState: "facts" } });
      const src = await prisma.conceptSource.create({ data: {
        userId: v, uploadId: UP2, ordinal: 0, name: "vl5-lage.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 1, semester: 1, subjectMain: "Statistik I", sha256: "p9f-refill-c2",
      } });
      const body = "Der Median teilt die geordnete Reihe.\nDer Modus ist der häufigste Wert.\nDas arithmetische Mittel ist die Summe durch die Anzahl.\nDas getrimmte Mittel lässt die Ränder weg.\nDer Mittelwert ist empfindlich für Ausreißer.";
      await prisma.conceptSourcePage.create({ data: { sourceId: src.id, userId: v, page: 1, title: "Lagemaße", text: `Lagemaße\n${body}`, words: body.split(/\s+/).length } });
      const lage2 = await prisma.concept.create({ data: {
        userId: v, lectureId: lec.id, semester: 1, subjectMain: "Statistik I", rank: "B", card: "{}", lane: "team", runId: UP2, buildState: "pending",
        handle: "K1", name: "Lagemaße", kind: "Definition", cardKind: "Definition", kern: false, tier: "T1", pageFrom: 1, pageTo: 1,
      } });
      let m = 0;
      const fact2 = (subject: string, value: string, tier: string, status: string, o: Record<string, unknown> = {}) =>
        prisma.conceptFact.create({ data: {
          userId: v, conceptId: lage2.id, lectureId: lec.id, runId: UP2, sourceId: src.id, handle: `G${++m}`, type: "definition", facet: "definition", tier, subject, relation: ":", value,
          text: `${subject}: ${value}`, anchor: `${subject} ${value}`, page: 1, status, match: "exact", ...o,
        } });
      const median = await fact2("Median", "teilt die geordnete Reihe", "T1", "verified");
      await fact2("Modus", "der häufigste Wert", "T1", "dropped", { note: "verify:UNSUPPORTED" });
      const mittel = await fact2("Arithmetisches Mittel", "Summe durch Anzahl", "T3", "verified", { note: "settled:T1" });
      const ausreisser = await fact2("Mittelwert", "empfindlich für Ausreißer", "T2", "verified", { type: "property", facet: "properties" });
      const getrimmt = await fact2("Getrimmtes Mittel", "lässt die Ränder weg", "T3", "verified", { note: "settled:T2" });
      await commitCardRevision(v, lage2.id, "build", null, new Date(T0));
      const run2 = { id: UP2, userId: v, kind: "upload", status: "running", jobId: UP2, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
        callCap: 120, callCount: 0, input: { kernCap: 1, t1Cap: 2, t2Cap: 1 } } as unknown as RunRecord;
      const c2 = { id: "task-c2-p9f", runId: UP2, userId: v, key: C2_KEY, role: "barrier", tier: null, groupKey: null, priorityClass: 1, priority: 0, status: "running", deps: [],
        attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input: { uploadId: UP2, stage: "c2" }, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null,
        servedModel: null, notBefore: null, leadTaskId: null } as unknown as TaskRecord<never>;
      const ctx2: ReduceContext = { userId: v, language: "german", now: new Date(T0), run: run2, served: null, taskId: c2.id, warn: () => {} };
      const bare = await barrierModule.run(ctx2, c2);
      check("the bare code module (no `withSettle`) refills nothing: the library fact stays on T3, unasked",
        bare.commits?.refilled === undefined && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: mittel.id } })).tier === "T3"
          && !bare.followUps.some((t) => (t.input as unknown as QuickAuthorInput).factIds?.includes(mittel.id)), bare.commits);
      const barrier = TEAM_ROLE_MODULES.barrier as unknown as typeof barrierModule;
      const out = await barrier.run(ctx2, c2);
      const tierOf = async (id: string) => (await prisma.conceptFact.findUniqueOrThrow({ where: { id }, select: { tier: true } })).tier;
      const asked = new Set(out.followUps.filter((t) => t.role === "author_quick").flatMap((t) => (t.input as unknown as QuickAuthorInput).factIds));
      const rowOf = (id: string) => prisma.conceptMemory.findFirst({ where: { userId: v, unitKind: "fact", unitId: id }, select: { tier: true } });
      const revs = await prisma.conceptCardRevision.findMany({ where: { userId: v, conceptId: lage2.id }, orderBy: { rev: "asc" }, select: { reason: true, note: true } });
      check("the registry's c2 refills the T1 slot verification freed with the library's verified fact (commit `refilled` 1, a `fix` revision, its row on T1, no warning)",
        out.commits?.refilled === 1 && (await tierOf(mittel.id)) === "T1" && (await rowOf(mittel.id))?.tier === "T1"
          && revs.map((r) => `${r.reason}:${r.note ?? ""}`).join() === "build:,fix:refill" && !out.warnings.some((w) => /refill/.test(w)), [out.commits, out.warnings, revs]);
      check("…and its first-question call asks the risen fact beside the studied ones", asked.has(mittel.id) && asked.has(median.id) && asked.has(ausreisser.id), [...asked]);
      check("…while the library fact whose tier (T2) is full stays on T3, without a row, unasked", (await tierOf(getrimmt.id)) === "T3" && !(await rowOf(getrimmt.id)) && !asked.has(getrimmt.id));
    }
  } finally {
    await prisma.$disconnect();
    w.close();
  }
  finish("test-team-upload-refill-p9f.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
