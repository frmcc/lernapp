// @suite teamupload
/**
 * The P9h Kern hand-over (decision 1, spec M3) on a database — a file of `npm run test:teamupload` (the harness:
 * tests/team-upload-harness.ts; §2 drives one upload through the real DAG, §3–§4 write the rows as builds and verifier leave
 * them, tests/team-upload-p9h-fixtures.ts). Pure half: tests/test-concept-kern-handover.ts; P9g's path and what bars a unit
 * from a Kern's place: tests/test-team-upload-fallback-p9h.ts. Statistics only (root rule 12). The join keeps the bench
 * (`team-knowledge-kern.ts › saveKernBench`); the settle stage hands a coreless Kern's place over first (`› kernHandovers`:
 * the plan recorded in `ConceptRun.summary.kernSwaps` before any row, rows one by one, a `KERN_HANDOVER` warning each) and
 * [review RT-2] ranks with the Kern flags it wrote (the successors' cores on top, the old Kern's waiting definition no core);
 * a retry only re-applies. c2 names each Kern's core (`KERN_CORE`; [review RT-3] the first of two by its KIND's core facets).
 */
// SECTIONS (grep "    // §"):
//   §1 the bench at the join · §2 one upload through the DAG · §3 the settle stage hands two places over
//   §4 a retry re-applies the recorded plan
import { BUILD_NOTHING, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, finish, line, openWorld, readerReply } from "./team-upload-harness";
import { leads, storedWorlds, summaryReader } from "./team-upload-p9h-fixtures";

/** A builder's FACT block and UNIT_STATUS block, as the scripted builder replies write them. */
const factBlock = (key: string, u: string, facet: string, type: string, tier: string, subject: string, relation: string, value: string, page: number, anchor: string) => [
  "===FACT_START===", `KEY: ${key}`, `UNIT: ${u}`, `FACET: ${facet}`, `TYPE: ${type}`, `TIER: ${tier}`, `SUBJECT: ${subject}`, `RELATION: ${relation}`, `VALUE: ${value}`,
  "QUALIFIER: -", "DIRECTION: none", "SYSTEM: -", "SET: -", "POS: -", "ALSO_CALLED: -", `PAGE: ${page}`, `ANCHOR: „${anchor}“`, "===FACT_END===",
].join("\n");
const statusBlock = (key: string, facts: string) => ["===UNIT_STATUS_START===", `KEY: ${key}`, `FACTS: ${facts}`, "EMPTY: example", "NOTE: -", "===UNIT_STATUS_END==="].join("\n");
/** The builder keeps no definition of Varianz (a Kern), only what it says about the spread; Standardabweichung (a Kern) and
 *  Spannweite (proposed third, over the cap of two) get theirs. */
const BUILD_NO_VARIANCE_CORE = [
  factBlock("F1", "U1", "properties", "property", "T2", "Varianz", "beschreibt", "wie weit die Werte einer Verteilung streuen", 2, line("Varianz", 3)),
  factBlock("F2", "U2", "definition", "definition", "T1", "Standardabweichung", "ist", "Wurzel aus der Varianz", 3, line("Standardabweichung", 0)),
  factBlock("F3", "U2", "properties", "property", "T2", "Standardabweichung", "hat", "dieselbe Einheit wie die Messwerte", 3, line("Standardabweichung", 1)),
  factBlock("F4", "U3", "definition", "definition", "T2", "Spannweite", "ist", "Differenz zwischen dem größten und dem kleinsten Messwert", 4, line("Spannweite", 0)),
  statusBlock("U1", "F1"), statusBlock("U2", "F2, F3"), statusBlock("U3", "F4"),
  "===SUMMARY_START===", "FACTS: 4", "UNITS: 3", "===SUMMARY_END===",
].join("\n");

async function main() {
  const w = await openWorld("team-upload-p9h");
  const { prisma, model, mkUser, upload } = w;
  try {
    const { saveKernBench } = await import("../src/lib/team/team-knowledge-kern");
    const { KERN_CORE, KERN_HANDOVER } = await import("../src/lib/concepts/concept-kern-handover");
    const { KERN_CORE_GAP } = await import("../src/lib/concepts/concept-kern-repair");
    const summaryOf = summaryReader(w);

    // §1 the bench at the join
    console.log("the bench at the join: the Readers' Kern proposals per part, kept in the run's summary");
    {
      const u = await mkUser();
      await prisma.conceptRun.create({ data: { id: "up-p9h-bench", userId: u, kind: "upload", status: "running", jobId: "up-p9h-bench", periodKey: "upload:up-p9h-bench", priorityClass: 1, callCap: 40, summary: JSON.stringify({ readerJoin: "task-r" }) } });
      const k1 = new Map([["K1", { id: "var" }], ["K2", { id: "sd" }], ["K3", { id: "ci" }]]);
      const saved = await saveKernBench("up-p9h-bench", [{ part: "reader:0", handles: ["K1", "K2", "K9"] }, { part: "reader:1", handles: ["K3", "K1"] }, { part: "reader:2", handles: [] }], k1);
      const bench = [{ part: "reader:0", unitIds: ["var", "sd"] }, { part: "reader:1", unitIds: ["ci", "var"] }, { part: "reader:2", unitIds: [] }];
      check("each part's proposals in reply order as unit ids (a handle K1 never made left out), beside the summary's other keys",
        saved === null && JSON.stringify(await summaryOf("up-p9h-bench")) === JSON.stringify({ readerJoin: "task-r", kernBench: bench }), [saved, await summaryOf("up-p9h-bench")]);
      const again = await saveKernBench("up-p9h-bench", [{ part: "reader:0", handles: ["K2"] }], k1);
      check("…a re-run of the join keeps the first bench", again === null && JSON.stringify((await summaryOf("up-p9h-bench")).kernBench) === JSON.stringify(bench));
      const lost = await saveKernBench("up-p9h-gone", [{ part: "reader:0", handles: ["K1"] }], k1);
      check("…a run that is gone keeps none, and says the settle will hand no place over", typeof lost === "string" && lost.startsWith("kern bench not saved") && lost.endsWith("the settle hands no Kern's place over"), lost);
    }

    // §2 one upload through the DAG
    console.log("one upload through the real DAG: a Kern without a definition hands its place to its part's next proposal");
    {
      const u = await mkUser();
      // A Kern cap of two: the Reader proposes three Kerns, Spannweite (third) stays a concept with facts.
      await prisma.appConfig.update({ where: { userId: u }, data: { conceptKernCap: 2 } });
      // An earlier lecture of the module (the linker's candidate, as in tests/test-team-upload.ts).
      const old = await prisma.conceptLecture.create({ data: { userId: u, uploadId: "old-upload-p9h", semester: 1, subjectMain: "Statistik I", title: "VL 1 Lagemaße", status: "ready" } });
      await prisma.concept.create({ data: { userId: u, lectureId: old.id, semester: 1, subjectMain: "Statistik I", handle: "K1", name: "Streuung", rank: "A", kind: "Definition", tracked: true, card: "{}" } });
      const clock = new ManualClock(T0);
      const m = model(clock, {
        "reader:#1": readerReply(6, [U_VAR, U_SD, U_RANGE.replace("KERN: nein", "KERN: ja")]),
        "builder:#1": BUILD_NO_VARIANCE_CORE,
        "builder:#2": BUILD_NOTHING,
      }, { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 60_000 });
      const { jobId } = await upload(u, clock, m.gen);
      const units = await prisma.concept.findMany({ where: { userId: u, lecture: { uploadId: jobId } } });
      const id = (name: string) => units.find((x) => x.name === name)?.id as string;
      const unit = (name: string) => units.find((x) => x.name === name);
      const summary = await summaryOf(jobId);
      check("the join kept the bench: the one part's three proposals in reply order",
        JSON.stringify(summary.kernBench) === JSON.stringify([{ part: "reader:0", unitIds: [id("Varianz"), id("Standardabweichung"), id("Spannweite")] }]), summary.kernBench);
      const swaps = summary.kernSwaps as { from: string; to: string; rank: string; depthFull: boolean; warning: string }[];
      check("the settle recorded one hand-over: Varianz (no definition kept) → Spannweite, its part's next ready proposal",
        swaps?.length === 1 && swaps[0].from === id("Varianz") && swaps[0].to === id("Spannweite") && swaps[0].rank === "B" && swaps[0].depthFull === false, swaps);
      check("…the rows follow it: Varianz no Kern (B), Spannweite Kern (A), Standardabweichung stays",
        unit("Varianz")?.kern === false && unit("Varianz")?.rank === "B" && unit("Spannweite")?.kern === true && unit("Spannweite")?.rank === "A" && unit("Standardabweichung")?.kern === true,
        units.map((x) => `${x.name}:${x.kern}:${x.rank}`));
      const tasks = await prisma.conceptTask.findMany({ where: { runId: jobId } });
      const warningsOf = (key: string) => JSON.parse(tasks.find((t) => t.key === key)?.warnings ?? "[]") as string[];
      const handover = leads(warningsOf("settle"), KERN_HANDOVER);
      check("…one warning: both units, whose bench, why, Spannweite's core (its definition on p4, its sole core fact)",
        handover.length === 1 && handover[0].startsWith(`${KERN_HANDOVER}: „Varianz“ → „Spannweite“ (next on its part's bench) — no askable core among its kept facts; its core: p4 text layer, definition: „Spannweite`)
        && handover[0].endsWith("— its sole core fact"), warningsOf("settle"));
      check("no repair build and no Kern-gap warning anywhere in the run", !tasks.some((t) => t.key.startsWith("repair:")) && !tasks.some((t) => leads(JSON.parse(t.warnings ?? "[]"), KERN_CORE_GAP).length),
        tasks.filter((t) => t.key.startsWith("repair:")).map((t) => t.key));
      const memory = await prisma.conceptMemory.findMany({ where: { userId: u, unitKind: "core" }, select: { unitId: true } });
      check("Spannweite's core row comes with its card (Standardabweichung's too); Varianz has none",
        memory.some((x) => x.unitId === id("Spannweite")) && memory.some((x) => x.unitId === id("Standardabweichung")) && !memory.some((x) => x.unitId === id("Varianz")), memory);
      const cores = tasks.filter((t) => t.role === "author_quick").flatMap((t) => (JSON.parse(t.input) as { coreIds: string[] }).coreIds);
      check("…an author_quick call asks Spannweite's core, none Varianz's", cores.includes(id("Spannweite")) && !cores.includes(id("Varianz")), cores);
      const c2 = leads(warningsOf("c2"), KERN_CORE);
      check("c2 names each final Kern's core in the join's order: the two definitions",
        c2.length === 2 && c2[0].startsWith(`${KERN_CORE}: „Standardabweichung“ — p3 text layer, definition: „Standardabweichung`)
        && c2[1].startsWith(`${KERN_CORE}: „Spannweite“ — p4 text layer, definition: „Spannweite`) && c2.every((x) => x.endsWith("— its sole core fact")), warningsOf("c2"));
    }

    // The stored-row worlds of §3–§4: one upload each, its pages, units, facts, the run and its summary.
    const u = await mkUser();
    const { world, settle, c2Stage, flags } = await storedWorlds(w, u);

    // §3 the settle stage hands two places over
    console.log("the settle stage: two Kerns without a core hand their places over, a set-like Kern stays");
    {
      const UP = "up-p9h-settle";
      // Varianz's page and Konfidenzintervall's page have no transcript (rejected); Konfidenzintervall's definition waits on his tap.
      const x = await world(UP, [1, 3]);
      const varianz = await x.unit("Varianz", "Definition", 1, { kern: true, emphasis: 2, depthFull: true, tricky: true, cycleSize: 2 });
      const ttest = await x.unit("t-Test", "Method", 2);
      const konfidenz = await x.unit("Konfidenzintervall", "Definition", 3, { kern: true, tier: "T3", depthFull: true });
      const sd = await x.unit("Standardabweichung", "Definition", 3, { tier: "T2" });
      const lage = await x.unit("Lagemaße", "Definition", 4, { kern: true });
      const median = await x.unit("Median", "Definition", 5, { tier: "T2" });
      await x.fact(varianz.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", x.property);
      // The t-Test (a Method) has two core facts: its purpose, then its definition (CORE_FACETS: definition, purpose).
      await x.fact(ttest.id, 2, "t-Test", "dient dem Vergleich zweier Gruppen", "Er dient dem Vergleich zweier Gruppen.", { facet: "purpose", type: "property" });
      await x.fact(ttest.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.");
      await x.fact(konfidenz.id, 3, "Konfidenzintervall", "wird mit wachsendem n schmaler", "Das Konfidenzintervall wird mit wachsendem n schmaler.", x.property);
      const waits = await x.fact(konfidenz.id, 3, "Konfidenzintervall", "Bereich um den Schätzwert", "[Abbildung S. 3: Intervall um den Mittelwert]", { status: "figure_pending", anchorKind: "figure", match: "figure" });
      await x.fact(sd.id, 3, "Standardabweichung", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.");
      const set = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: lage.id, lectureId: x.lecture.id, runId: UP, handle: "S1", name: "3 Lagemaße", tier: "T1", size: 3, status: "complete", page: 4 } });
      for (const [i, v] of ["Median", "Modus", "Mittelwert"].entries()) await x.fact(lage.id, 4, "3 Lagemaße", v, v, { type: "classification", setId: set.id, setPos: i + 1, keySlot: "value" });
      await x.fact(median.id, 5, "Median", "teilt die geordnete Reihe in zwei Hälften", "Der Median teilt die geordnete Reihe in zwei Hälften.");
      await x.summary({ readerJoin: "task-r", kernBench: [{ part: "reader:0", unitIds: [varianz.id, ttest.id, median.id] }, { part: "reader:1", unitIds: [konfidenz.id, lage.id, sd.id] }] });

      const out = await settle(UP, "task-settle-1");
      const swaps = (await summaryOf(UP)).kernSwaps as { from: string; to: string; rank: string; depthFull: boolean; warning: string }[];
      check("the plan, recorded: Varianz → t-Test, Konfidenzintervall → Standardabweichung (Lagemaße sits already)",
        JSON.stringify(swaps.map((s) => [s.from, s.to, s.rank, s.depthFull])) === JSON.stringify([[varianz.id, ttest.id, "B", true], [konfidenz.id, sd.id, "C", false]]) && out.commits?.handovers === 2, swaps);
      const [v, t, k, s, l, m] = await Promise.all([varianz, ttest, konfidenz, sd, lage, median].map((y) => flags(y.id)));
      check("the old Kerns: no Kern, rank B (C on T3), no TRICKY, cycle size 1, no depth 4",
        !v.kern && v.rank === "B" && !v.tricky && v.cycleSize === 1 && !v.depthFull && !k.kern && k.rank === "C" && !k.depthFull, [v, k]);
      check("the successors: Kern, rank A, no TRICKY, cycle size 1; depth 4 to the Method (t-Test), not to a Definition",
        t.kern && t.rank === "A" && !t.tricky && t.cycleSize === 1 && t.depthFull && s.kern && s.rank === "A" && !s.depthFull, [t, s]);
      check("…the set-like Kern stays, the unit no Kern place reached stays none", l.kern && !m.kern, [l, m]);
      const handover = leads(out.warnings, KERN_HANDOVER);
      check("a warning per hand-over: why (pages without a transcript, a core waiting for his tap), the successor's core",
        handover.length === 2
        && handover[0] === `${KERN_HANDOVER}: „Varianz“ → „t-Test“ (next on its part's bench) — no askable core among its kept facts (no transcript: p1); its core: p2 text layer, definition: „t-Test: prüft, ob sich zwei Mittelwerte unterscheiden“ — 1 of 2 core facts`
        && handover[1] === `${KERN_HANDOVER}: „Konfidenzintervall“ → „Standardabweichung“ (next on its part's bench) — no askable core among its kept facts (its core waits for his tap: p3; no transcript: p3); its core: p3 text layer, definition: „Standardabweichung: die Wurzel aus der Varianz“ — its sole core fact`
        && handover.every((h, i) => h === swaps[i].warning), out.warnings);
      check("no repair build and no Kern-gap warning: every final Kern has a core", !out.followUps.some((f) => f.key.startsWith("repair:")) && !leads(out.warnings, KERN_CORE_GAP).length, out.warnings);
      // [review RT-2] The settle ranks the state the hand-over wrote: t-Test's two cores, Standardabweichung's and Lagemaße's three
      // set members on top of the cap; Konfidenzintervall's definition, waiting for his tap, is no Kern's core any more (T2).
      const tiers = new Map((await prisma.conceptFact.findMany({ where: { runId: UP }, select: { id: true, tier: true, conceptId: true } })).map((f) => [f.id, f]));
      const onTop = [...tiers.values()].filter((f) => [ttest.id, sd.id].includes(f.conceptId));
      check("[review RT-2] the settle ranks the hand-over's Kerns: 6 cores on top, 2 T1 slots used; the successors' core facts T1, the old Kern's waiting definition T2",
        out.commits?.core === 6 && out.commits?.slotsT1 === 2 && onTop.length === 3 && onTop.every((f) => f.tier === "T1") && tiers.get(waits.id)?.tier === "T2",
        [out.commits, onTop, tiers.get(waits.id)]);
      const memory = await prisma.conceptMemory.findMany({ where: { userId: u, conceptId: { in: [varianz.id, ttest.id, konfidenz.id, sd.id, lage.id] } }, select: { unitKind: true, unitId: true } });
      const coreRows = memory.filter((r) => r.unitKind === "core").map((r) => r.unitId).sort();
      check("the cards committed at the settle bring the successors' core rows, none for the old Kerns; Lagemaße's set row",
        JSON.stringify(coreRows) === JSON.stringify([ttest.id, sd.id].sort()) && memory.some((r) => r.unitKind === "set" && r.unitId === set.id), memory);
      const cores = out.followUps.filter((f) => f.role === "author_quick").flatMap((f) => (f.input as { coreIds: string[] }).coreIds);
      check("…the first-question call asks both successors' cores, no old Kern's", [ttest.id, sd.id].every((id) => cores.includes(id)) && !cores.includes(varianz.id) && !cores.includes(konfidenz.id), cores);

      const before = JSON.stringify(await summaryOf(UP));
      const retry = await settle(UP, "task-settle-2");
      const after = await Promise.all([varianz, ttest, konfidenz, sd].map((y) => flags(y.id)));
      check("a retry re-applies the recorded plan: no row written (versions unchanged), summary unchanged, the same warnings",
        after.every((y, i) => y.version === [v, t, k, s][i].version) && JSON.stringify(await summaryOf(UP)) === before && retry.commits?.handovers === 2
        && JSON.stringify(leads(retry.warnings, KERN_HANDOVER)) === JSON.stringify(handover), [after.map((y) => y.version), retry.warnings]);

      const c2 = await c2Stage(UP, "task-c2");
      const lines = leads(c2.warnings, KERN_CORE);
      check("c2: each final Kern's core in the join's order (t-Test's first of two by its KIND's core facets [review RT-3], Standardabweichung's sole one, Lagemaße's set row on T1); no gap",
        JSON.stringify(lines) === JSON.stringify([
          `${KERN_CORE}: „t-Test“ — p2 text layer, definition: „t-Test: prüft, ob sich zwei Mittelwerte unterscheiden“ — 1 of 2 core facts`,
          `${KERN_CORE}: „Standardabweichung“ — p3 text layer, definition: „Standardabweichung: die Wurzel aus der Varianz“ — its sole core fact`,
          `${KERN_CORE}: „Lagemaße“ — its set row „3 Lagemaße“ on T1 (3 members he recalls by name)`,
        ]) && c2.warnings.filter((x) => x.startsWith(`c2: ${KERN_CORE}:`)).length === 3 && !leads(c2.warnings, KERN_CORE_GAP).length, c2.warnings);
    }

    // §4 a retry re-applies the recorded plan
    console.log("a retry after the plan was recorded writes that plan, never a new one");
    {
      const UP = "up-p9h-retry";
      const x = await world(UP);
      const varianz = await x.unit("Varianz", "Definition", 1, { kern: true });
      const ttest = await x.unit("t-Test", "Method", 2);
      const median = await x.unit("Median", "Definition", 5, { tier: "T2" });
      await x.fact(varianz.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", x.property);
      await x.fact(ttest.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.");
      await x.fact(median.id, 5, "Median", "teilt die geordnete Reihe in zwei Hälften", "Der Median teilt die geordnete Reihe in zwei Hälften.");
      // An earlier attempt planned Varianz → Median and stopped before its rows; a fresh plan would pick t-Test.
      const stored = { readerJoin: "task-r", kernBench: [{ part: "reader:0", unitIds: [varianz.id, ttest.id, median.id] }],
        kernSwaps: [{ from: varianz.id, to: median.id, rank: "B", depthFull: false, warning: `${KERN_HANDOVER}: „Varianz“ → „Median“ (next on its part's bench) — recorded earlier` }] };
      await x.summary(stored);
      const out = await settle(UP, "task-settle-retry");
      const [v, t, m] = await Promise.all([varianz, ttest, median].map((y) => flags(y.id)));
      check("the recorded plan is written as it stands (Median, not t-Test); the summary unchanged; its warning re-emitted",
        !v.kern && m.kern && m.rank === "A" && !t.kern && JSON.stringify(await summaryOf(UP)) === JSON.stringify(stored)
        && JSON.stringify(leads(out.warnings, KERN_HANDOVER)) === JSON.stringify([stored.kernSwaps[0].warning]) && out.commits?.handovers === 1, [v, t, m, out.warnings]);
    }
  } finally {
    await prisma.$disconnect();
    w.close();
  }
  finish("test-team-upload-p9h.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
