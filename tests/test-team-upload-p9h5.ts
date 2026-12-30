// @suite teamupload
// Konzept-Lernen P9h5 (part A) on a database: the informed Kern repair at the settle and c2, an empty build's retry, c1's pages in no unit.
/**
 * Statistics only (root rule 12): the harness's statistics deck (tests/team-upload-harness.ts: a throwaway SQLite, no model call;
 * the stored-row worlds of tests/team-upload-p9h-fixtures.ts) and Statistik I's terms. The pure rules: tests/test-team-knowledge-p9h5.ts.
 *
 *   §1 SYS10-6 (a), fake reads: `team-knowledge-io.ts › composeBuilder` shows a facet record as a REPAIR record (KEY, UNIT,
 *      FACET, NOTE) with no keyMap entry and no fact read; a stored fact's record stays as it was; `concept-kern-repair.ts ›
 *      repairTask` carries the records.
 *   §2 the settle stage and c2 (`team-knowledge-kern.ts › kernRepairs`, `› kernWarningsAtC2`, the builds' EMPTY reports read from
 *      the run's task rows): no repair and the GAP named when the build called the core facets EMPTY, else the repair naming
 *      them; the builder reducer's retry (`team-knowledge-reducers.ts › reduceBuilderTask`: once, never twice, not past the
 *      cap); the c1 coverage (`concept-upload-store.ts › computeAndStoreCoverage`: K1's skips, unread ranges, the units' ranges).
 *      [P9h5 review, COR-1, GEN-01] `concept-transcript-store.ts › dropSkippedTranscripts`: a skipped large-figure page that is
 *      no picture body (run 10's literature slide p6, 144 words beside its book covers) loses its transcript and keeps its skip;
 *      a skipped picture body keeps its own (P9e); `concept-knowledge-store.ts › sourceTranscriberPages` plans both.
 *      [P9h5 review, RULES-1] the NOTE of a facet record is the code token the build prompt's REPAIR legend and rule 13 name (DE, EN).
 */
// SECTIONS (grep "    // §"):
//   §1 the repair input · §2 on a database
import type { BuilderReply, BuilderTaskInput, PlanUnit } from "../src/lib/concepts/concept-knowledge";
import type { ComposeContext, ComposedCall, ReduceContext, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { KnowledgeReads, PageMeta, UnitRow } from "../src/lib/quiz/team-knowledge-reads";
import { T0, check, finish, openWorld } from "./team-upload-harness";
import { leads, storedWorlds } from "./team-upload-p9h-fixtures";

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const S = "src-stat1";

async function main() {
  const w = await openWorld("team-upload-p9h5");
  const { prisma, mkUser } = w;
  try {
    const kr = await import("../src/lib/concepts/concept-kern-repair");
    const { KIND_FACETS } = await import("../src/lib/concepts/concept-facts");
    const { knowledgeIO } = await import("../src/lib/quiz/team-knowledge-io");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    const { computeAndStoreCoverage } = await import("../src/lib/concepts/concept-upload-store");
    const { dropSkippedTranscripts } = await import("../src/lib/concepts/concept-transcript-store");
    const { saveSources, sourceTranscriberPages, uploadSkips } = await import("../src/lib/concepts/concept-knowledge-store");
    const { draftOf, summarise } = await import("../src/lib/concepts/concept-page-model");
    const { applyTranscripts } = await import("../src/lib/concepts/concept-anchor");
    const { CONCEPT_BUILD } = await import("../src/lib/prompts/quiz-concept-build.prompt");

    // §1 the repair input
    console.log("SYS10-6 (a): the repair's input names the facets (composeBuilder, repairTask)");
    {
      const unit = (id: string, name: string, o: Partial<UnitRow> = {}): UnitRow => ({ id, name, kind: "Method", kern: true, tier: "T1", pageFrom: 21, pageTo: 24, lectureId: "L1", ...o });
      const asked: string[][] = [];
      const reads: KnowledgeReads = {
        sources: async (_u, ids) => ids.map((id) => ({ id, name: `${id}.pdf`, format: "pdf", pageCount: 29 })),
        pages: async (_u, refs) => refs.map((r): PageMeta => ({ sourceId: r.sourceId, page: r.page, label: String(r.page), title: `Folie ${r.page}`, words: 40, hasTable: false, figureHeavy: false, textless: false, pictureBody: false })),
        lecture: async () => ({ module: "M24 Statistik I", moduleCode: "M24", lectureTitle: "Forschungsprozess, Hypothesen und Variablen", studentNote: "", existing: [] }),
        units: async (_u, ids) => ({ units: ids.map((id) => unit(id, id === "u-proz" ? "Forschungsprozess" : "Hypothese")), others: [], topics: [{ lectureId: "L1", title: "Forschungsprozess" }], module: "M24 Statistik I", notation: "-" }),
        facts: async (_u, ids) => { asked.push([...ids]); return ids.map((id) => ({ id, conceptId: "u-proz", sourceId: S, page: 24, facet: "definition", type: "definition", subject: "Hypothesen", relation: ":",
          value: "vorläufige/vermutete Antworten auf Forschungsfragen", qualifier: "", text: "Hypothesen: vorläufige/vermutete Antworten auf Forschungsfragen", anchor: "Hypothesen: vorläufige/vermutete", anchorKind: "text" })); },
        contrasts: async () => [], nodes: async () => [],
      };
      const run: RunRecord = { id: "R", userId: "U", kind: "upload", status: "running", jobId: null, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1, callCap: 40, callCount: 0, input: { kernCap: 3, t1Cap: 8 } };
      const ctx: ComposeContext = { userId: "U", language: "german", now: new Date(T0), run, formatReminder: false, onlyKeys: null, coalesced: null,
        pdf: async () => Buffer.from("%PDF-1.4 fake"), pageTexts: async (_s, p) => new Map(p.map((n) => [n, { text: `Text ${n}`, tableText: "" }])) };
      const task = (input: BuilderTaskInput): TaskRecord<BuilderTaskInput> => ({ id: "t-rep", runId: "R", userId: "U", key: "repair:u-proz", role: "builder", tier: null, groupKey: "verify",
        priorityClass: 2, priority: 70, status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null,
        avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null });
      const texts = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "[pdf]"));
      const base: BuilderTaskInput = { family: "precision", unitIds: ["u-proz"], pages: [{ sourceId: S, page: 23 }], mode: "repair", chunkOrder: 0 };
      const io = knowledgeIO(reads);
      const only = await io.builder.compose(ctx, task({ ...base, repair: kr.missingFacetRecords(["definition", "purpose"]) }));
      const block = texts(only).find((t) => t.includes("<<<REPAIR>>>")) ?? "";
      check("facet records: a REPAIR block of F1/F2 with UNIT, FACET and the note — no fact read, no keyMap entry for them",
        block.includes(`KEY: F1\nUNIT: U1\nFACET: definition\nNOTE: ${kr.MISSING_FACET_NOTE}`) && block.includes(`KEY: F2\nUNIT: U1\nFACET: purpose\nNOTE: ${kr.MISSING_FACET_NOTE}`)
        && !block.includes("ANCHOR:") && asked.flat().length === 0 && !("F1" in (only.keyMap ?? {})) && only.keyMap?.U1 === "u-proz", [block, asked, only.keyMap]);
      asked.length = 0;
      const mixed = await io.builder.compose(ctx, task({ ...base, repair: [{ factId: "f-hyp", note: "slots:slot_word_missing:value:vermutete" }, ...kr.missingFacetRecords(["purpose"]), { factId: "", note: "-" }] }));
      const mblock = texts(mixed).find((t) => t.includes("<<<REPAIR>>>")) ?? "";
      check("beside a stored fact's record (F1, keyMap F1 → the fact, its slots and anchor as before) a facet record is F2; a record with neither is left out",
        mixed.keyMap?.F1 === "f-hyp" && !("F2" in (mixed.keyMap ?? {})) && eq(asked, [["f-hyp"]]) && mblock.includes("KEY: F1\nUNIT: U1\nFACET: definition\nTYPE: definition\nSUBJECT: Hypothesen")
        && mblock.includes("ANCHOR: „Hypothesen: vorläufige/vermutete“\nNOTE: slots:slot_word_missing:value:vermutete") && mblock.includes("KEY: F2\nUNIT: U1\nFACET: purpose") && !mblock.includes("KEY: F3"), [mblock, asked]);
      const pu: PlanUnit = { id: "u-proz", kind: "Method", precision: true, kern: true, tier: "T1", sourceId: S, pageFrom: 21, pageTo: 24 };
      const rt = kr.repairTask(pu, kr.missingFacetRecords(["definition"]));
      check("`repairTask` carries the records into its input (repair mode, its own pages)", rt.key === "repair:u-proz" && rt.input.mode === "repair"
        && eq(rt.input.repair, [{ factId: "", facet: "definition", note: kr.MISSING_FACET_NOTE }]) && eq(rt.input.pages.map((p) => p.page), [21, 22, 23, 24]), rt.input);
      const legend = (t: string) => t.includes(`NOTE ${kr.MISSING_FACET_NOTE})`) && (t.match(new RegExp(kr.MISSING_FACET_NOTE, "g")) ?? []).length === 2;
      check("[P9h5 review, RULES-1] the record's NOTE is a code token, and the build prompt's REPAIR legend and rule 13 say what it asks, DE and EN alike",
        kr.MISSING_FACET_NOTE === "core_facet_missing" && legend(CONCEPT_BUILD.de) && legend(CONCEPT_BUILD.en)
        && CONCEPT_BUILD.de.includes("Datensätze ohne Faktum") && CONCEPT_BUILD.en.includes("records without a fact"));
    }

    // §2 on a database
    console.log("on a database: the settle stage and c2 read the builds' EMPTY reports; the builder reducer's retry; the c1 coverage");
    {
      const u = await mkUser();
      const { world, settle, c2Stage } = await storedWorlds(w, u);
      const { KERN_CORE_GAP, MISSING_FACET_NOTE } = kr;
      /** A world with a Method Kern on an added p6 whose only facts are four steps (run 10's flowchart shape, statistics wording). */
      const stepsWorld = async (UP: string) => {
        const x = await world(UP);
        await prisma.conceptSourcePage.create({ data: { sourceId: x.source.id, userId: u, page: 6, title: "Ablauf einer Datenanalyse",
          text: "Ablauf einer Datenanalyse\nDaten erheben\nDaten bereinigen\nKennwerte berechnen\nErgebnisse berichten", words: 8 } });
        const kern = await x.unit("Ablauf einer Datenanalyse", "Method", 6, { kern: true });
        for (const [i, step] of ["Daten erheben", "Daten bereinigen", "Kennwerte berechnen", "Ergebnisse berichten"].entries()) {
          await x.fact(kern.id, 6, step, "-", step, { type: "step", facet: "logic", tier: "T1", setPos: i + 1 });
        }
        return { ...x, kern };
      };
      const buildRow = (UP: string, key: string, unitIds: string[], empty: string[][], o: { mode?: string; status?: string } = {}) => prisma.conceptTask.create({ data: {
        runId: UP, userId: u, key, role: "builder", groupKey: "build", priorityClass: 1, status: o.status ?? "done",
        input: JSON.stringify({ family: "precision", unitIds, pages: [], mode: o.mode ?? "units", chunkOrder: 0 }),
        keyMap: JSON.stringify(Object.fromEntries(unitIds.map((id, i) => [`U${i + 1}`, id]))),
        parsed: JSON.stringify({ facts: [], sets: [], contrasts: [], procs: [], newUnits: [], statuses: unitIds.map((_, i) => ({ key: `U${i + 1}`, facts: [], empty: empty[i] ?? [], note: "-" })) }),
      } });

      const NL = "up-p9h5-noline";
      const a = await stepsWorld(NL);
      await buildRow(NL, "build:precision:0", [a.kern.id], [["definition", "purpose", "strengths", "threats", "example"]]);
      const out = await settle(NL, "task-settle-noline");
      const gapLine = `${KERN_CORE_GAP}: „Ablauf einer Datenanalyse“ — its pages hold no line for definition, purpose (EMPTY in every build of it), no repair build`;
      check("the settle stage: its build called definition and purpose EMPTY → no repair build, the GAP named (run 10's Forschungsprozess: two calls saved)",
        !out.followUps.some((f) => f.key.startsWith("repair:")) && leads(out.warnings, KERN_CORE_GAP).includes(gapLine) && !out.commits?.repairs, out.warnings);
      const c2 = await c2Stage(NL, "task-c2-noline");
      check("…c2 names it again, without a core row", leads(c2.warnings, KERN_CORE_GAP).includes(`${gapLine}; no core row`), c2.warnings);

      const IN = "up-p9h5-informed";
      const b = await stepsWorld(IN);
      await buildRow(IN, "build:precision:0", [b.kern.id], [["strengths", "threats", "example"]]);
      await buildRow(IN, "gap:0", [b.kern.id], [["definition", "purpose"]], { mode: "gap" });
      await buildRow(IN, "build:precision:1", [b.kern.id], [["definition", "purpose"]], { status: "failed" });
      const inf = await settle(IN, "task-settle-informed");
      const rep = inf.followUps.find((f) => f.key === `repair:${b.kern.id}`);
      const rin = rep?.input as BuilderTaskInput | undefined;
      check("a build that called neither EMPTY (a gap build's and a failed build's statuses never count): the repair, in group verify, its REPAIR records naming definition and purpose",
        rep?.groupKey === "verify" && rin?.mode === "repair" && eq(rin.repair, [{ factId: "", facet: "definition", note: MISSING_FACET_NOTE }, { factId: "", facet: "purpose", note: MISSING_FACET_NOTE }])
        && leads(inf.warnings, KERN_CORE_GAP).includes(`${KERN_CORE_GAP}: „Ablauf einer Datenanalyse“ — one repair build planned (group verify), asking for definition, purpose`), [rin, inf.warnings]);

      // The builder reducer: run 10's build:construct:1 shape on the harness deck (two units, every facet EMPTY).
      const ER = "up-p9h5-empty";
      const e = await world(ER);
      const k1 = await e.unit("Konfidenzintervall", "Construct", 3, { tier: "T2" }), k2 = await e.unit("Median", "Method", 5, { tier: "T2" });
      const input: BuilderTaskInput = { family: "construct", unitIds: [k1.id, k2.id], pages: [{ sourceId: e.source.id, page: 3 }, { sourceId: e.source.id, page: 5 }], mode: "units", chunkOrder: 1, room: { call: 16, perKern: 10, perUnit: 5 } };
      const reply: BuilderReply = { facts: [], sets: [], contrasts: [], procs: [], newUnits: [], statuses: [
        { key: "U1", facts: [], empty: [...KIND_FACETS.Construct], note: "-" }, { key: "U2", facts: [], empty: [...KIND_FACETS.Method], note: "-" }] };
      const reduceAs = async (key: string, callCount = 12) => {
        const row = await prisma.conceptTask.create({ data: { runId: ER, userId: u, key, role: "builder", groupKey: "build", priorityClass: 2, priority: 88, status: "reducing",
          input: JSON.stringify(input), keyMap: JSON.stringify({ U1: k1.id, U2: k2.id }) } });
        const record = { id: ER, userId: u, kind: "upload", status: "running", jobId: ER, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
          callCap: 40, callCount, input: { uploadId: ER, kernCap: 3, t1Cap: 10, t2Cap: 5 } } as unknown as RunRecord;
        const ctx: ReduceContext = { userId: u, language: "german", now: new Date(T0), run: record, served: null, taskId: row.id, warn: () => {} };
        const task = { id: row.id, runId: ER, userId: u, key, role: "builder", tier: null, groupKey: "build", priorityClass: 2, priority: 88, status: "reducing", deps: [], attempts: 1,
          maxAttempts: 3, calls: 1, parkCount: 0, input, output: null, parsed: reply, reducedAt: null, laneId: null, avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
        } as unknown as TaskRecord<BuilderTaskInput>;
        return TEAM_ROLE_MODULES.builder.reduce(ctx, task as never, reply as never);
      };
      const first = await reduceAs("build:construct:1");
      const retry = first.followUps.find((f) => f.key === "build:construct:1:e1");
      check("the builder reducer: the empty reply's one retry `build:construct:1:e1` (group build, so c1 waits; the same input), the warning names both units",
        first.followUps.length === 1 && retry?.role === "builder" && retry.groupKey === "build" && eq(retry.input, input) && first.commits?.retries === 1
        && first.warnings.includes("build:construct:1: no fact for any of its 2 unit(s) (Konfidenzintervall, Median) — asked once more (build:construct:1:e1)"), [first.followUps, first.warnings]);
      const second = await reduceAs("build:construct:1:e1");
      check("…its retry, empty again: no further call, the units named as staying without facts",
        second.followUps.length === 0 && second.warnings.includes("build:construct:1:e1: no fact for any of its 2 unit(s) (Konfidenzintervall, Median) again — they stay without facts"), second.warnings);
      const capped = await reduceAs("build:construct:2", 40);
      check("…with the run's call cap spent: no retry, and the warning says why", capped.followUps.length === 0
        && capped.warnings.some((x) => x.startsWith("build:construct:2: no fact for any of its 2 unit(s)") && x.endsWith("no call left for its retry")), capped.warnings);

      // c1's coverage: K1 skips p1, a failed part left p3 unread; t-Test holds p2, Lagemaße p4 — p5 („Median“, 9 words) is in no unit.
      const CV = "up-p9h5-cover";
      const c = await world(CV);
      const tt = await c.unit("t-Test", "Method", 2), lage = await c.unit("Lagemaße", "Definition", 4);
      await c.fact(tt.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.");
      const k1rec = (uncovered: { from: number; to: number }[]) => JSON.stringify({ k1: {
        topicRef: "T1", skips: [{ sourceId: c.source.id, page: 1, reason: "Titelfolie" }], uncovered: uncovered.map((r) => ({ sourceId: c.source.id, ...r })), figures: [],
        units: { K1: { sourceId: c.source.id, precision: false, pagesUnverified: false }, K2: { sourceId: c.source.id, precision: false, pagesUnverified: false } } } });
      await prisma.conceptLecture.update({ where: { id: c.lecture.id }, data: { coverage: k1rec([{ from: 3, to: 3 }]) } });
      const cov = await computeAndStoreCoverage(u, CV, { gapDone: false, pending: true });
      check("c1's coverage: p5, read and in no unit and no skip, is content and the one gap page; p1 (skipped), p3 (unread), p2 and p4 (in a unit, under 40 words) are not",
        cov?.contentPages === 1 && eq(cov.uncovered.map((p) => p.page), [5]) && eq(cov.gapCalls.map((g) => g.map((p) => p.page)), [[5]]), cov);
      await prisma.conceptLecture.update({ where: { id: c.lecture.id }, data: { coverage: k1rec([]) } });
      const all = await computeAndStoreCoverage(u, CV, { gapDone: false, pending: true });
      check("…once p3 was read it counts too (both in page order); the stored coverage keeps the K1 record", eq(all?.uncovered.map((p) => p.page), [3, 5])
        && JSON.parse((await prisma.conceptLecture.findUniqueOrThrow({ where: { id: c.lecture.id }, select: { coverage: true } })).coverage).k1?.skips?.length === 1, all?.uncovered);
      void lage;

      // [P9h5 review, COR-1, GEN-01] Run 10's skipped p6 (Literaturhinweise: 144 words beside a picture of the book covers, ≈ 56 % of
      // the page) is a large figure the transcriber reads, no picture body; p2 stands in for a skipped picture body (P9e, Must 5).
      const SK = "up-p9h5-skips";
      const k = await world(SK);
      const entries = ["Bortz, J. & Schuster, C. (2010). Statistik für Human- und Sozialwissenschaftler. Berlin: Springer.",
        "Field, A. (2018). Discovering Statistics Using IBM SPSS Statistics. London: Sage.", "Schäfer, T. (2016). Methodenlehre und Statistik. Wiesbaden: Springer.",
        "Eid, M., Gollwitzer, M. & Schmitt, M. (2017). Statistik und Forschungsmethoden. Weinheim: Beltz."];
      await prisma.conceptSourcePage.create({ data: { sourceId: k.source.id, userId: u, page: 6, title: "Literaturhinweise", text: ["Literaturhinweise", ...entries].join("\n"), words: 52 } });
      await prisma.conceptSource.update({ where: { id: k.source.id }, data: { pageCount: 6, stats: JSON.stringify({ pictureBodyPages: [2], largeFigurePages: [2, 6] }) } });
      const covers = ["Statistik für Human- und Sozialwissenschaftler", "Discovering Statistics Using IBM SPSS Statistics", "Methodenlehre und Statistik", "Statistik und Forschungsmethoden"];
      const scatter = ["Streudiagramm der Körpergröße und des Gewichts von zwanzig Studierenden im ersten Semester",
        "Regressionsgerade mit positiver Steigung, Korrelationskoeffizient und Bestimmtheitsmaß, zwei Ausreißer markiert"];
      for (const [page, lines] of [[6, covers], [2, scatter]] as const) {
        const row = await prisma.conceptSourcePage.findFirstOrThrow({ where: { sourceId: k.source.id, page }, select: { text: true } });
        const [t] = applyTranscripts([{ sourceId: k.source.id, page, text: row.text, tableText: "", figureHeavy: false, textless: false }], [{ sourceId: k.source.id, page, lines: [...lines] }]);
        await prisma.conceptSourcePage.updateMany({ where: { sourceId: k.source.id, page }, data: { text: t.text } });
      }
      await prisma.conceptLecture.update({ where: { id: k.lecture.id }, data: { coverage: JSON.stringify({ k1: { topicRef: "T1", uncovered: [], figures: [], units: {},
        skips: [{ sourceId: k.source.id, page: 2, reason: "Einstiegsfolie" }, { sourceId: k.source.id, page: 6, reason: "Literaturhinweise" }] } }) } });
      const settled = await dropSkippedTranscripts(u, SK, await uploadSkips(u, SK));
      const p6 = await prisma.conceptSourcePage.findFirstOrThrow({ where: { sourceId: k.source.id, page: 6 }, select: { text: true } });
      check("[P9h5 review, COR-1, GEN-01] the skipped literature slide, a large figure but no picture body: its transcript goes, its skip stays (P9h5 part A lifted it: the covers' 12+ words)",
        eq(settled, { dropped: [{ sourceId: k.source.id, page: 6 }], kept: [{ sourceId: k.source.id, page: 2 }] }) && !p6.text.includes("[aus Bild gelesen]")
        && eq((await uploadSkips(u, SK)).map((x) => x.page), [6]), { settled, p6: p6.text });
      const stored = (await prisma.conceptSource.findUniqueOrThrow({ where: { id: k.source.id }, select: { stats: true } })).stats;
      check("…the transcriber plans both from the stored stats (`sourceTranscriberPages`: picture bodies and large figures, sorted once)",
        eq(sourceTranscriberPages(stored), [2, 6]) && eq(sourceTranscriberPages(JSON.stringify({ pictureBodyPages: [9, 3] })), [3, 9]) && eq(sourceTranscriberPages(null), []), stored);
      const intake = await TEAM_ROLE_MODULES.intake.run({ userId: u, language: "german", now: new Date(T0), served: null, taskId: "task-intake", warn: () => {},
        run: { id: SK, userId: u, kind: "upload", status: "running", jobId: null, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1, callCap: 40, callCount: 0, input: { uploadId: SK } } as unknown as RunRecord },
        { key: "intake", role: "intake", input: { mode: "upload", uploadId: SK } } as never);
      const planned = intake.followUps.filter((t) => t.role === "transcriber").flatMap((t) => (t.input as { pages: number[] }).pages);
      check("…and the intake re-plans that transcriber read from them (team-code-roles.ts' intake: p2 and p6)", eq(planned, [2, 6]), intake.followUps.map((t) => [t.key, t.input]));
      const drafts = [1, 2, 3].map((n) => draftOf(n, String(n), `Folie ${n}`, `Folie ${n}\nDie Varianz misst die Streuung der Werte um ihren Mittelwert`, []));
      drafts[1].largeFigure = true; drafts[2].pictureBody = true; drafts[2].largeFigure = true;
      const plain = draftOf(1, "1", "Folie 1", "Folie 1\nDie Varianz misst die Streuung der Werte um ihren Mittelwert", []);
      const saved = await saveSources(u, { uploadId: "up-p9h5-stats", semester: 1, subjectMain: "Statistik I" }, [
        { name: "stat.pdf", mimeType: "application/pdf", sha256: "h1", archiveUrl: "blob://h1", extract: summarise("pdf", "slide", drafts, []) },
        { name: "plain.pdf", mimeType: "application/pdf", sha256: "h2", archiveUrl: "blob://h2", extract: summarise("pdf", "slide", [plain], []) }]);
      const statsOfSaved = await Promise.all(saved.map(async (x) => JSON.parse((await prisma.conceptSource.findUniqueOrThrow({ where: { id: x.sourceId }, select: { stats: true } })).stats ?? "{}")));
      check("`saveSources` keeps the large figures beside the picture bodies (`largeFigurePages` [2, 3], `pictureBodyPages` [3]); a source without one stores no such key",
        eq(statsOfSaved[0].largeFigurePages, [2, 3]) && eq(statsOfSaved[0].pictureBodyPages, [3]) && !("largeFigurePages" in statsOfSaved[1])
        && eq(sourceTranscriberPages(JSON.stringify(statsOfSaved[0])), [2, 3]), statsOfSaved);
    }
  } finally {
    await prisma.$disconnect();
  }
  finish("test-team-upload-p9h5.ts");
}

main().catch((e) => { console.error(e); process.exit(1); });
