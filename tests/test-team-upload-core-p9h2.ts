// @suite teamupload
/**
 * [P9h2 K5, the sole-core half] c2's Kern line counts only the core facts the core item can ask, on a database — a file of
 * `npm run test:teamupload` (the harness: tests/team-upload-harness.ts; the stored-row worlds: tests/team-upload-p9h-fixtures.ts).
 * Run 7's c2 line called AB0's p19 rule „1 of 2 core facts“ beside the p19 onset claim (RELATION „beginnt“)
 * that no core cue asks (`concept-item-core-cues.ts › coreAskable`), and the same count gave the rule a fact row beside the
 * core row (REG-1, `concept-fact-rows.ts › soleCoreFactOf`). Pinned through `team-knowledge-kern.ts › kernWarningsAtC2`
 * (`› coreViewOf`), each beside its counterpart: a Theory Kern's rule beside an onset claim is its sole core fact, named
 * before the onset though the onset stands first on the page; a Kern of another KIND counts a fact that „beginnt“ as before.
 * Statistics only (root rule 12).
 */
import { check, finish, openWorld } from "./team-upload-harness";
import { leads, storedWorlds } from "./team-upload-p9h-fixtures";

async function main() {
  const w = await openWorld("team-upload-core-p9h2");
  const { prisma, mkUser } = w;
  try {
    const { KERN_CORE } = await import("../src/lib/concepts/concept-kern-handover");
    const u = await mkUser();
    const { world, c2Stage } = await storedWorlds(w, u);

    console.log("P9h2 K5: c2 counts only the core facts the core item can ask");
    const UP = "up-p9h2-onset";
    const x = await world(UP);
    const ki = await x.unit("Konfidenzintervall", "Theory", 3, { kern: true });
    const sd = await x.unit("Standardabweichung", "Construct", 3, { kern: true });
    const claim = { type: "property", facet: "claim" };
    // The onset claim first on the page and on T1, so the count, not the order, decides which fact c2 names.
    await x.fact(ki.id, 3, "Die Schätzung", "ab etwa 30 Beobachtungen", "Die Schätzung beginnt ab etwa 30 Beobachtungen.", { ...claim, relation: "beginnt" });
    await x.fact(ki.id, 3, "Konfidenzintervall", "mit wachsendem n schmaler", "Das Konfidenzintervall wird mit wachsendem n schmaler.", { ...claim, relation: "wird", tier: "T2" });
    await x.fact(sd.id, 3, "Standardabweichung", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.");
    await x.fact(sd.id, 3, "Standardabweichung", "bei null", "Die Standardabweichung beginnt bei null.", { relation: "beginnt" });
    const lines = leads((await c2Stage(UP, "task-c2-onset")).warnings, KERN_CORE);
    check("a Theory Kern's rule beside an onset claim is its sole core fact (before P9h2: the onset named, „1 of 2 core facts“)",
      lines.includes(`${KERN_CORE}: „Konfidenzintervall“ — p3 text layer, claim: „Konfidenzintervall: mit wachsendem n schmaler“ — its sole core fact`), lines);
    check("…a Construct counts its definition that „beginnt“ as before: one of two",
      lines.some((l) => l.startsWith(`${KERN_CORE}: „Standardabweichung“ — p3 text layer, definition: „Standardabweichung:`) && l.endsWith("— 1 of 2 core facts")), lines);
  } finally {
    await prisma.$disconnect();
    w.close();
  }
  finish("test-team-upload-core-p9h2.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
