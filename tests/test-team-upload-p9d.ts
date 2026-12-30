// @suite teamupload
/**
 * The P9d wiring through the REAL upload and its settle stage (the live Hämatologie re-run's Should 9
 * and Must 3) — sixth file of `npm run test:teamupload` (the harness: tests/team-upload-harness.ts; the
 * deck and the replies: tests/team-upload-p9b-fixtures.ts). Statistics only (root rule 12).
 *
 * After one upload, the settle stage alone over a unit without a card whose two facts print one
 * subject's threshold differently on two slides („p < 0,05“ here, „p > 0,05“ there): both become
 * `conflicted`, each naming the other (`team-knowledge-settle.ts › markConflicts`), neither goes to a
 * verify batch, and a second pass writes nothing. Then the first-question planner
 * (`team-code-roles.ts › quickFollowUps`) over two carded Kern units: one whose only core fact rests on
 * a section-overview line of its page gets no core task (nothing to ask; it waits), one with a real
 * definition keeps its core — and (review P9D-FID-3/FID-4) the card commit agrees: the waiting Kern and
 * a set-like Kern (its core a named list of four kinds) get no core memory row, the set-like Kern's
 * set row is its core and its list goes to the author; the real Kern's core row stands. Then (review P9D-COR-4) a lecture's second rejection wave — a later
 * chunk's leak after the first wave's re-author and its key-bound homonym — gets a re-author of its
 * own (`qa:redo:<first family>:w2`), never the key the queue already holds.
 */
// SECTIONS (grep "    // §"):
//   §1 a cross-page number conflict at the settle · §2 a Kern core with nothing to ask · §3 a second rejection wave
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { ManualClock, T0, check, finish, openWorld } from "./team-upload-harness";
import { BUILD, READER, REPAIR, TRANSCRIPT, deck, verifierReply } from "./team-upload-p9b-fixtures";

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const w = await openWorld("team-upload-p9d");
  const { prisma, REG, model, mkUser, mkFile, upload } = w;
  try {
    const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { readRun } = await import("../src/lib/concepts/concept-team-runs");
    const { readTask } = await import("../src/lib/concepts/concept-team-queue");
    const { quickFollowUps } = await import("../src/lib/team/team-code-roles");
    const roleOf = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    /** The harness model with the deck's verifier (the Kern core UNSUPPORTED on its first check). */
    const world = (clock: ManualClock, script: Record<string, string>) => {
      const base = model(clock, script, { reader: 20_000, transcriber: 15_000, builder: 30_000, verifier: 10_000 });
      let verifies = 0;
      const gen: TeamGenerate = async (call) => {
        if (roleOf.get(call.stepLabel) !== "verifier") return base.gen(call);
        await call.throwIfCancelled();
        await clock.sleep(10_000);
        const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
        return { text: verifierReply(text, ++verifies === 1), served: null };
      };
      return { gen };
    };
    const u = await mkUser();
    const clock = new ManualClock(T0);
    const m = world(clock, { "reader:#1": READER, "transcriber:#1": TRANSCRIPT, "builder:#1": BUILD, "builder:#2": REPAIR });
    const { jobId: runId } = await upload(u, clock, m.gen, { files: [mkFile("vl4-zusammenhang.pdf", await deck())] });
    const tasks = new Map((await prisma.conceptTask.findMany({ where: { runId } })).map((t) => [t.key, t]));
    const source = await prisma.conceptSource.findFirst({ where: { userId: u, uploadId: runId } });
    const lecture = await prisma.conceptLecture.findFirst({ where: { userId: u, uploadId: runId } });
    check("the upload ran through (the fixtures' run): a lecture, a source, the settle done", !!lecture && !!source && tasks.get("settle")?.status === "done",
      [...tasks.values()].map((t) => `${t.key}:${t.status}`));
    const unit = { userId: u, lectureId: lecture!.id, semester: 1, subjectMain: "Statistik I", rank: "B", kind: "Definition", cardKind: "Definition", card: "{}", lane: "team", runId };
    const mk = (conceptId: string, handle: string, pageNo: number, o: { subject: string; value: string; type?: string; facet?: string; status?: string; anchor?: string }) =>
      prisma.conceptFact.create({ data: {
        userId: u, conceptId, lectureId: lecture!.id, runId, sourceId: source!.id, handle, type: o.type ?? "number", facet: o.facet ?? "properties", tier: "T2",
        subject: o.subject, relation: ":", value: o.value, text: `${o.subject}: ${o.value}`, anchor: o.anchor ?? `${o.subject}: ${o.value}`, page: pageNo,
        status: o.status ?? "anchored", match: "exact", buildTaskId: tasks.get("build:construct:0")?.id,
      } });

    // §1 a cross-page number conflict at the settle
    console.log("the settle stage marks a cross-page number conflict (Should 9)");
    {
      const st = await readTask(tasks.get("settle")!.id);
      const runRec = await readRun(runId);
      const ctx = { userId: u, language: "german" as const, now: new Date(clock.now()), run: runRec!, served: null, taskId: st!.id, warn: () => {} };
      const sig = await prisma.concept.create({ data: { ...unit, handle: "K9", name: "Signifikanz", tier: "T2", buildState: "pending", pageFrom: 2, pageTo: 3 } });
      const a = await mk(sig.id, "F1", 2, { subject: "Signifikanz", value: "p < 0,05" });
      const b = await mk(sig.id, "F2", 3, { subject: "statistische Signifikanz", value: "p > 0,05" });
      const c = await mk(sig.id, "F3", 3, { subject: "Signifikanz", value: "ein Ergebnis, das nicht zufällig erscheint", type: "definition", facet: "definition" });
      const out = await REG.barrier.run(ctx, st! as never);
      const row = async (id: string) => prisma.conceptFact.findUnique({ where: { id } });
      const [ra, rb, rc] = await Promise.all([row(a.id), row(b.id), row(c.id)]);
      const claims = out.followUps.filter((t) => t.role === "verifier").flatMap((t) => ((t.input as { claims?: { factId?: string }[] }).claims ?? []).map((x) => x.factId));
      check("both thresholds are conflicted, each naming the other; the unit's other fact stays anchored",
        ra?.status === "conflicted" && rb?.status === "conflicted" && ra.note?.split(",").includes(`conflict_of:${b.id}`) === true
        && rb.note?.split(",").includes(`conflict_of:${a.id}`) === true && rc?.status === "anchored" && out.commits?.conflicts === 2,
        { a: ra && [ra.status, ra.note], b: rb && [rb.status, rb.note], c: rc?.status, commits: out.commits });
      check("…neither goes to a verify batch (never taught before his pick), the other fact does",
        !claims.includes(a.id) && !claims.includes(b.id) && claims.includes(c.id), claims);
      const again = await REG.barrier.run(ctx, st! as never);
      const [aa, ab] = await Promise.all([row(a.id), row(b.id)]);
      check("…a second pass writes no conflict and moves neither", again.commits?.conflicts === 0 && aa?.status === "conflicted" && ab?.status === "conflicted"
        && aa.note === ra?.note && ab.note === rb?.note, { commits: again.commits, a: aa?.note });
    }

    // §2 a Kern core with nothing to ask
    console.log("the first-question planner leaves out a Kern core with nothing to ask (Must 3)");
    {
      // The literature slide overwritten as an overview: „<Kategorie>: X“ lines, one per section.
      await prisma.conceptSourcePage.updateMany({ where: { sourceId: source!.id, page: 5 }, data: {
        title: "Überblick", text: ["Überblick", "Lagemaße: Median, Modus", "Streuungsmaße: Varianz, Spannweite", "Zusammenhangsmaße: Korrelation"].join("\n") } });
      const carded = { ...unit, kern: true, tier: "T1", buildState: "built", cardRev: 1 };
      const outlineKern = await prisma.concept.create({ data: { ...carded, handle: "K10", name: "Median", pageFrom: 5, pageTo: 5 } });
      const realKern = await prisma.concept.create({ data: { ...carded, handle: "K11", name: "Kovarianzmatrix", pageFrom: 3, pageTo: 3 } });
      await mk(outlineKern.id, "F4", 5, { subject: "Median", value: "Lagemaße", type: "definition", facet: "definition", status: "verified", anchor: "Lagemaße: Median, Modus" });
      await mk(realKern.id, "F5", 3, { subject: "Kovarianzmatrix", value: "die Kovarianzen aller Merkmalspaare", type: "definition", facet: "definition", status: "verified" });
      // A set-like Kern: its core is a named list of four kinds (bare members, a unit set on T1), no core fact of its own.
      const listKern = await prisma.concept.create({ data: { ...carded, handle: "K13", name: "Skalenniveaus", pageFrom: 3, pageTo: 3 } });
      const kinds = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: listKern.id, lectureId: lecture!.id, runId, handle: "S1", name: "4 Arten von Skalen", tier: "T1", size: 4, status: "complete", page: 3 } });
      for (const [i, v] of ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"].entries()) {
        const f = await mk(listKern.id, `F${20 + i}`, 3, { subject: "4 Arten von Skalen", value: v, type: "classification", facet: "definition", status: "verified", anchor: v });
        await prisma.conceptFact.update({ where: { id: f.id }, data: { setId: kinds.id, setPos: i + 1 } });
      }
      const planned = await quickFollowUps(u, runId, runId, true);
      const cores = planned.flatMap((t) => (t.input as { coreIds: string[] }).coreIds);
      const setIds = planned.flatMap((t) => (t.input as { setIds: string[] }).setIds);
      check("the Kern whose only core fact is an overview line's gets no core task; the Kern with a real definition keeps its core; the set-like Kern's list goes to the author, no core task",
        !cores.includes(outlineKern.id) && cores.includes(realKern.id) && !cores.includes(listKern.id) && setIds.includes(kinds.id), { cores, setIds, planned: planned.map((t) => t.key) });
      const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
      for (const k of [outlineKern, realKern, listKern]) await commitCardRevision(u, k.id, "fix", null, new Date(clock.now()));
      const rowsOf = async (conceptId: string) => (await prisma.conceptMemory.findMany({ where: { userId: u, conceptId } })).map((r) => `${r.unitKind}:${r.tier}`).sort();
      const [rOutline, rReal, rList] = [await rowsOf(outlineKern.id), await rowsOf(realKern.id), await rowsOf(listKern.id)];
      check("the card commit: no core memory row for the waiting Kern nor the set-like Kern (its set row on T1 is its core, its bare members have none); the real Kern's core row stands",
        !rOutline.some((r) => r.startsWith("core:")) && rReal.includes("core:T1") && !rList.some((r) => r.startsWith("core:")) && rList.includes("set:T1") && !rList.some((r) => r.startsWith("fact:")),
        { rOutline, rReal, rList });
    }

    // §3 a second rejection wave
    console.log("a lecture's second rejection wave gets a re-author of its own (review P9D-COR-4)");
    {
      const { quickReducer } = await import("../src/lib/team/team-item-reducers");
      const lec2 = await prisma.conceptLecture.create({ data: { userId: u, uploadId: runId, semester: 1, subjectMain: "Statistik I", title: "Lagemaße", summary: "Median und Modus.", lane: "team", buildState: "ready" } });
      const lage = await prisma.concept.create({ data: { ...unit, lectureId: lec2.id, handle: "K12", name: "Lagemaße", tier: "T2", buildState: "built", pageFrom: 3, pageTo: 3 } });
      const def = (handle: string, subject: string, value: string) =>
        mk(lage.id, handle, 3, { subject, value, type: "definition", facet: "definition", status: "verified" }).then((f) => prisma.conceptFact.update({ where: { id: f.id }, data: { lectureId: lec2.id } }));
      const fa = await def("F6", "Median", "der mittlere Wert der geordneten Reihe");
      const fb = await def("F7", "Modus", "der häufigste Wert");
      const fc = await def("F8", "Quartilsabstand", "die Spanne der mittleren Hälfte der Werte");
      await prisma.conceptFact.update({ where: { id: fb.id }, data: { unsuitableForms: JSON.stringify(["reverse"]) } });
      const quick = (key: string, status: string, factIds: string[], extra: Record<string, unknown> = {}) => prisma.conceptTask.create({ data: {
        runId, userId: u, key, role: "author_quick", groupKey: "quick", priorityClass: 2, status, tier: "pro",
        input: JSON.stringify({ lectureId: lec2.id, factIds, setIds: [], studyIds: [], coreIds: [], ...extra }) } });
      const qa = await quick("qa:lage-A", "done", [fa.id, fb.id]);
      await quick("qa:redo:qa:lage-A", "done", [fa.id], { redo: [{ ref: fa.id, form: "forward", text: "Median – was ist das?", reason: "answer_in_cue: mittler…" }] });
      const qc = await quick("qa:lage-C", "running", [fc.id]);
      const retired = (author: string, form: string, factId: string, reason: string) => prisma.conceptItem.create({ data: {
        userId: u, semester: 1, subjectMain: "Statistik I", lectureId: lec2.id, conceptId: lage.id, family: form === "reverse" ? "reverse_cue" : "forward_cue", lane: "team", form,
        text: "…", secret: "{}", targets: JSON.stringify({ facts: [factId], sets: [], cores: [], procedures: [], edges: [], primary: null }), status: "retired", rejectReason: reason,
        dedupeKey: `q:${form}:${factId}:${author}`, authorTaskId: author, authorRole: "author_quick" } });
      await retired(qa.id, "forward", fa.id, "answer_in_cue: mittler…");
      await retired(qa.id, "reverse", fb.id, "homonym: Modalwert");
      await retired(qc.id, "forward", fc.id, "answer_in_cue: spanne");
      const runRec = await readRun(runId);
      const self = await readTask(qc.id);
      const out = await quickReducer.onFailed!({ userId: u, language: "german", now: new Date(clock.now()), run: runRec!, served: null, taskId: qc.id, warn: () => {} }, self! as never);
      const keys = new Set((await prisma.conceptTask.findMany({ where: { runId }, select: { key: true } })).map((t) => t.key));
      const redo = out.followUps.find((t) => t.key.startsWith("qa:redo:"));
      const redoIn = redo?.input as { factIds?: string[]; redo?: { ref: string }[] } | undefined;
      check("the second wave's leak gets ONE new re-author keyed `…:w2` (the first wave's key is taken), carrying only that draft; the first wave's re-authored leak and its homonym plan nothing",
        out.followUps.length === 1 && redo?.key === "qa:redo:qa:lage-A:w2" && !keys.has(redo.key) && eq(redoIn?.factIds, [fc.id]) && eq(redoIn?.redo?.map((r) => r.ref), [fc.id]),
        out.followUps.map((t) => [t.key, t.input]));
    }
  } finally {
    w.close();
  }
  finish("P9d");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
