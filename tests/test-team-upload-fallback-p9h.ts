// @suite teamupload
/**
 * The P9h Kern hand-over's fallback and what bars a unit from a Kern's place, on a database — a file of `npm run
 * test:teamupload` (the harness: tests/team-upload-harness.ts; the stored-row worlds: tests/team-upload-p9h-fixtures.ts, the
 * rows as builds and verifier leave them, the settle and c2 stages as the drain runs them). The hand-over itself:
 * tests/test-team-upload-p9h.ts; its pure plan: tests/test-concept-kern-handover.ts. Statistics only (root rule 12).
 *
 * Pinned:
 *   §1 P9g's path (`team-knowledge-kern.ts › kernRepairs`, `› kernWarningsAtC2`): a run without a bench hands nothing over; a
 *      Kern with no ready candidate keeps its place with its repair and P9g's warning; [review P9H-COR-2] so does one whose
 *      only core-facet facts are a T1 set of claims he cannot recall by name — no set row stands in for its core
 *      (`concept-kern-handover.ts › coreSetOf` in `concept-kern-repair.ts › kernCoreGaps`), and c2 warns, naming no set row.
 *   §2 [review RT-1] what `› planSwaps` reads from the database: a Kern he locked keeps its place even without a core (its
 *      repair, no successor); a candidate he locked, one with a committed card and one with an open SAME_AS proposal are
 *      passed over, and a rejected SAME_AS proposal bars nothing — so the next ready unit takes the place.
 *   §3 [P9h6 review PIN-handover-wiring] `› planSwaps`' P9h6 inputs as the settle stage runs them: the run's reader tasks give the pools
 *      (`concept-kern-handover.ts › kernPools`) — a Kern whose bench holds no ready unit takes its reader part's ready unit off the
 *      bench, its line says „(from its own part, off the bench)“ (run 13's S1) —, and the upload's units the set-name rule (`kernReady`'s
 *      `units`): a unit whose only set is named like another unit readies nothing, however loud (run 12's S1).
 */
// SECTIONS (grep "    // §"):
//   §1 P9g's path: no bench, no successor, no set row · §2 what bars a unit from a Kern's place · §3 the pool and a misnamed set
import { check, finish, openWorld } from "./team-upload-harness";
import { leads, storedWorlds, summaryReader } from "./team-upload-p9h-fixtures";

async function main() {
  const w = await openWorld("team-upload-fallback-p9h");
  const { prisma, mkUser } = w;
  try {
    const { KERN_CORE, KERN_HANDOVER } = await import("../src/lib/concepts/concept-kern-handover");
    const { KERN_CORE_GAP } = await import("../src/lib/concepts/concept-kern-repair");
    const summaryOf = summaryReader(w);
    const u = await mkUser();
    const { world, settle, c2Stage, flags } = await storedWorlds(w, u);

    // §1 P9g's path: no bench, no successor, no set row
    console.log("P9g's path: a run without a bench hands nothing over; a Kern with no ready candidate keeps its place");
    {
      const none = await world("up-p9h-nobench");
      const varianz = await none.unit("Varianz", "Definition", 1, { kern: true });
      const ttest = await none.unit("t-Test", "Method", 2);
      await none.fact(varianz.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", none.property);
      await none.fact(ttest.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.");
      const out = await settle("up-p9h-nobench", "task-settle-nobench");
      check("no bench (a run before P9h, a failed save): no plan, Varianz stays Kern with its repair and P9g's warning",
        JSON.stringify(await summaryOf("up-p9h-nobench")) === "{}" && (await flags(varianz.id)).kern && !(await flags(ttest.id)).kern
        && out.followUps.some((f) => f.key === `repair:${varianz.id}`) && leads(out.warnings, KERN_CORE_GAP).some((x) => x.startsWith(`${KERN_CORE_GAP}: „Varianz“ — one repair build planned`))
        && !leads(out.warnings, KERN_HANDOVER).length && !out.commits?.handovers, [await summaryOf("up-p9h-nobench"), out.warnings]);

      const lone = await world("up-p9h-lone");
      const kern = await lone.unit("Varianz", "Definition", 1, { kern: true });
      const bare = await lone.unit("t-Test", "Method", 2);
      await lone.fact(kern.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", lone.property);
      await lone.fact(bare.id, 2, "t-Test", "prüft zwei Mittelwerte", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.", lone.property);
      await lone.summary({ kernBench: [{ part: "reader:0", unitIds: [kern.id, bare.id] }] });
      const kept = await settle("up-p9h-lone", "task-settle-lone");
      check("no ready candidate: the empty plan recorded, Varianz stays with its repair and P9g's warning",
        JSON.stringify((await summaryOf("up-p9h-lone")).kernSwaps) === "[]" && (await flags(kern.id)).kern && !(await flags(bare.id)).kern
        && kept.followUps.some((f) => f.key === `repair:${kern.id}`) && leads(kept.warnings, KERN_CORE_GAP).length === 1 && !leads(kept.warnings, KERN_HANDOVER).length, kept.warnings);

      // [review P9H-COR-2] A Theory Kern whose core-facet facts are two claims of a T1 set: claims have no name to recall, so
      // the set has no set row (the review's probe: no repair, no warning, and c2 named „its set row … (0 members he recalls
      // by name)“); the bench's other unit is not ready.
      const UP = "up-p9h-claims";
      const claims = await world(UP);
      await prisma.conceptSourcePage.create({ data: { sourceId: claims.source.id, userId: u, page: 6, title: "Zentraler Grenzwertsatz",
        text: "Zentraler Grenzwertsatz\nDie Verteilung der Stichprobenmittelwerte nähert sich der Normalverteilung.\nDie Streuung der Stichprobenmittelwerte sinkt mit wachsendem n.", words: 18 } });
      const zgs = await claims.unit("Zentraler Grenzwertsatz", "Theory", 6, { kern: true });
      const other = await claims.unit("t-Test", "Method", 2);
      const set = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: zgs.id, lectureId: claims.lecture.id, runId: UP, handle: "S1", name: "Aussagen des ZGS", tier: "T1", size: 2, status: "complete", page: 6 } });
      for (const [i, [subject, value]] of [["Verteilung der Stichprobenmittelwerte", "nähert sich der Normalverteilung"], ["Streuung der Stichprobenmittelwerte", "sinkt mit wachsendem n"]].entries()) {
        await claims.fact(zgs.id, 6, subject, value, `Die ${subject} ${value}.`, { type: "prediction", facet: "claim", setId: set.id, setPos: i + 1, keySlot: "value" });
      }
      await claims.fact(other.id, 2, "t-Test", "prüft zwei Mittelwerte", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.", claims.property);
      await claims.summary({ kernBench: [{ part: "reader:0", unitIds: [zgs.id, other.id] }] });
      const settled = await settle(UP, "task-settle-claims");
      check("[review P9H-COR-2] a T1 set of claims stands in for no core: no successor, so the Kern keeps its place with its repair and P9g's warning",
        JSON.stringify((await summaryOf(UP)).kernSwaps) === "[]" && (await flags(zgs.id)).kern && settled.followUps.some((f) => f.key === `repair:${zgs.id}`)
        && leads(settled.warnings, KERN_CORE_GAP).some((x) => x.startsWith(`${KERN_CORE_GAP}: „Zentraler Grenzwertsatz“ — one repair build planned`)), settled.warnings);
      const c2 = await c2Stage(UP, "task-c2-claims");
      check("…c2 warns that it has no core row and names no set row for it",
        leads(c2.warnings, KERN_CORE_GAP).some((x) => x.startsWith(`${KERN_CORE_GAP}: „Zentraler Grenzwertsatz“ —`) && x.endsWith("no core row"))
        && !leads(c2.warnings, KERN_CORE).length, c2.warnings);
    }

    // §2 what bars a unit from a Kern's place
    console.log("[review RT-1] what bars a unit from a Kern's place, as the plan reads it from the database");
    {
      const UP = "up-p9h-locked";
      const x = await world(UP);
      const varianz = await x.unit("Varianz", "Definition", 1, { kern: true });
      const ttest = await x.unit("t-Test", "Method", 2);
      await prisma.concept.update({ where: { id: varianz.id }, data: { kernLocked: true } });
      await x.fact(varianz.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", x.property);
      await x.fact(ttest.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.");
      await x.summary({ kernBench: [{ part: "reader:0", unitIds: [varianz.id, ttest.id] }] });
      const out = await settle(UP, "task-settle-locked");
      check("a Kern he locked keeps its place without a core: the empty plan recorded, no successor promoted, its repair and P9g's warning",
        JSON.stringify((await summaryOf(UP)).kernSwaps) === "[]" && (await flags(varianz.id)).kern && !(await flags(ttest.id)).kern
        && out.followUps.some((f) => f.key === `repair:${varianz.id}`) && leads(out.warnings, KERN_CORE_GAP).length === 1 && !leads(out.warnings, KERN_HANDOVER).length,
        [await summaryOf(UP), out.warnings]);

      // Ahead of the ready set-like Lagemaße on the bench: a t-Test he locked, a Standardabweichung whose card is committed and
      // a Median with an open SAME_AS proposal (a likely repeat) — each ready with its definition; Lagemaße's SAME_AS was rejected.
      const BP = "up-p9h-bars";
      const y = await world(BP);
      const kern = await y.unit("Varianz", "Definition", 1, { kern: true });
      const locked = await y.unit("t-Test", "Method", 2);
      const carded = await y.unit("Standardabweichung", "Definition", 3, { tier: "T2" });
      const repeat = await y.unit("Median", "Definition", 5, { tier: "T2" });
      const lage = await y.unit("Lagemaße", "Definition", 4);
      const older = await y.unit("Streuung", "Definition", 3, { tier: "T3" });
      await prisma.concept.update({ where: { id: locked.id }, data: { kernLocked: true } });
      await prisma.concept.update({ where: { id: carded.id }, data: { cardRev: 1 } });
      for (const [fromId, status] of [[repeat.id, "proposed"], [lage.id, "rejected"]] as const) {
        await prisma.conceptEdge.create({ data: { userId: u, fromId, toId: older.id, type: "SAME_AS", status, basis: "name", origin: "linker" } });
      }
      await y.fact(kern.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", y.property);
      await y.fact(locked.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.");
      await y.fact(carded.id, 3, "Standardabweichung", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.");
      await y.fact(repeat.id, 5, "Median", "teilt die geordnete Reihe in zwei Hälften", "Der Median teilt die geordnete Reihe in zwei Hälften.");
      const lageSet = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: lage.id, lectureId: y.lecture.id, runId: BP, handle: "S1", name: "3 Lagemaße", tier: "T1", size: 3, status: "complete", page: 4 } });
      for (const [i, v] of ["Median", "Modus", "Mittelwert"].entries()) await y.fact(lage.id, 4, "3 Lagemaße", v, v, { type: "classification", setId: lageSet.id, setPos: i + 1, keySlot: "value" });
      await y.summary({ kernBench: [{ part: "reader:0", unitIds: [kern.id, locked.id, carded.id, repeat.id, lage.id] }] });
      const bars = await settle(BP, "task-settle-bars");
      const swaps = (await summaryOf(BP)).kernSwaps as { from: string; to: string }[];
      const kerns = (await prisma.concept.findMany({ where: { lectureId: y.lecture.id, kern: true }, select: { name: true } })).map((c) => c.name);
      check("the locked candidate, the one with a committed card and the likely repeat are passed over; the rejected SAME_AS bars nothing: Varianz → Lagemaße",
        JSON.stringify(swaps.map((s) => [s.from, s.to])) === JSON.stringify([[kern.id, lage.id]]) && JSON.stringify(kerns) === JSON.stringify(["Lagemaße"])
        && !bars.followUps.some((f) => f.key.startsWith("repair:")) && leads(bars.warnings, KERN_HANDOVER).length === 1, [swaps, kerns, bars.warnings]);
    }

    // §3 the pool and a misnamed set
    console.log("[P9h6 review PIN-handover-wiring] the pool off the bench and a misnamed set, as the settle stage reads them");
    {
      const UP = "up-p9h6-pool";
      const x = await world(UP);
      const kern = await x.unit("Varianz", "Definition", 1, { kern: true });
      const ttest = await x.unit("t-Test", "Method", 2);
      const kennwerte = await x.unit("Kennwerte", "Construct", 4, { emphasis: 3 });
      await x.unit("Lagemaße", "Construct", 5, { tier: "T3" });
      await x.fact(kern.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", x.property);
      await x.fact(ttest.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.");
      // „Kennwerte“' only set is printed under „Lagemaße“, the name of another unit: no core set of its own (`misnamedSet`).
      const lageSet = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: kennwerte.id, lectureId: x.lecture.id, runId: UP, handle: "S1", name: "Lagemaße", tier: "T1", size: 3, status: "complete", page: 4 } });
      for (const [i, v] of ["Median", "Modus", "Mittelwert"].entries()) await x.fact(kennwerte.id, 4, "Lagemaße", v, v, { type: "classification", setId: lageSet.id, setPos: i + 1, keySlot: "value" });
      await x.summary({ kernBench: [{ part: "reader:0", unitIds: [kern.id] }] });
      await prisma.conceptTask.create({ data: { runId: UP, userId: u, key: "reader:0", role: "reader", priorityClass: 1, status: "done", input: JSON.stringify({ sourceId: x.source.id, pages: [1, 2, 3, 4, 5] }) } });
      const out = await settle(UP, "task-settle-pool");
      const swaps = (await summaryOf(UP)).kernSwaps as { from: string; to: string; warning: string }[];
      const kerns = (await prisma.concept.findMany({ where: { lectureId: x.lecture.id, kern: true }, select: { name: true } })).map((c) => c.name);
      check("no ready unit on its bench: its reader part's ready „t-Test“ takes the place off the bench — the louder „Kennwerte“ is passed over, its only set named like the unit „Lagemaße“",
        JSON.stringify(swaps.map((r) => [r.from, r.to])) === JSON.stringify([[kern.id, ttest.id]]) && JSON.stringify(kerns) === JSON.stringify(["t-Test"])
        && swaps[0].warning.startsWith(`${KERN_HANDOVER}: „Varianz“ → „t-Test“ (from its own part, off the bench)`) && leads(out.warnings, KERN_HANDOVER).length === 1, [swaps, kerns]);
    }
  } finally {
    await prisma.$disconnect();
    w.close();
  }
  finish("test-team-upload-fallback-p9h.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
