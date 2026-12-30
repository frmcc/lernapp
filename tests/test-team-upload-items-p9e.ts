// @suite teamupload
/**
 * The P9e item wiring through the REAL upload (the third live run's Must 1) — a file of `npm run test:teamupload`
 * (the harness: tests/team-upload-harness.ts; the deck and the replies: tests/team-upload-p9b-fixtures.ts).
 * Statistics only (root rule 12).
 *
 * After one upload, a set-like Kern whose list „4 Skalenniveaus“ sits on T1 while its four members stay on T3 (no
 * rows of their own, studied through the set row): the first-question planner (`team-code-roles.ts ›
 * quickFollowUps`) hands that list to an author call — the live run counted the members on an asked tier only and
 * left its set-like Kern's row (K14) without any item —, the composed call shows the list with its count, a cue
 * naming the count drafts a `set_recall` with no reason (one without the count fails `set_count`), and the
 * coverage (`concept-item-rows.ts › unaskedRows`, which `c2` warns with) names the set row while no call asks
 * it, nothing once the planned call does.
 */
// SECTIONS (grep "    // §"):
//   §1 a T1 set row over T3 members gets its item task; a T3 set row none
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { ManualClock, T0, check, finish, openWorld } from "./team-upload-harness";
import { BUILD, READER, REPAIR, TRANSCRIPT, deck, verifierReply } from "./team-upload-p9b-fixtures";

async function main() {
  const w = await openWorld("team-upload-items-p9e");
  const { prisma, model, mkUser, mkFile, upload } = w;
  try {
    const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { quickFollowUps } = await import("../src/lib/team/team-code-roles");
    const { unaskedRows } = await import("../src/lib/concepts/concept-item-rows");
    const { DB_ITEM_READS } = await import("../src/lib/quiz/team-items-reads");
    const { itemsIO } = await import("../src/lib/quiz/team-items-io");
    const { quickDrafts } = await import("../src/lib/team/team-item-drafts");
    const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
    const roleOf = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    const clock = new ManualClock(T0);
    const base = model(clock, { "reader:#1": READER, "transcriber:#1": TRANSCRIPT, "builder:#1": BUILD, "builder:#2": REPAIR },
      { reader: 20_000, transcriber: 15_000, builder: 30_000, verifier: 10_000 });
    let verifies = 0;
    const gen: TeamGenerate = async (call) => {
      if (roleOf.get(call.stepLabel) !== "verifier") return base.gen(call);
      await call.throwIfCancelled();
      await clock.sleep(10_000);
      const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
      return { text: verifierReply(text, ++verifies === 1), served: null };
    };
    const u = await mkUser();
    const { jobId: runId } = await upload(u, clock, gen, { files: [mkFile("vl5-skalen.pdf", await deck())] });
    const source = await prisma.conceptSource.findFirst({ where: { userId: u, uploadId: runId } });
    const lecture = await prisma.conceptLecture.findFirst({ where: { userId: u, uploadId: runId } });
    check("the upload ran through (the fixtures' run): a lecture and a source", !!lecture && !!source);

    // §1 a T1 set row over T3 members gets its item task
    console.log("a T1 set row whose members stay on T3 gets its item task (P9e Must 1)");
    {
      const unit = { userId: u, lectureId: lecture!.id, semester: 1, subjectMain: "Statistik I", rank: "B", kind: "Definition", cardKind: "Definition", card: "{}", lane: "team", runId };
      const kern = await prisma.concept.create({ data: { ...unit, handle: "K20", name: "Skalenniveaus", kern: true, tier: "T1", buildState: "built", cardRev: 1, pageFrom: 3, pageTo: 3 } });
      const set = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: kern.id, lectureId: lecture!.id, runId, handle: "S1", name: "4 Skalenniveaus", tier: "T1", size: 4, status: "complete", page: 3 } });
      for (const [i, name] of ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"].entries()) {
        await prisma.conceptFact.create({ data: {
          userId: u, conceptId: kern.id, lectureId: lecture!.id, runId, sourceId: source!.id, handle: `F${30 + i}`, type: "classification", facet: "definition", tier: "T3",
          subject: "4 Skalenniveaus", relation: ":", value: name, text: `4 Skalenniveaus: ${name}`, anchor: name, page: 3, status: "verified", match: "exact", setId: set.id, setPos: i + 1,
        } });
      }
      // [review P9E-RULES-6 (d)] Beside it a list whose own row stays on T3 with T3 members: never asked.
      const low = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: kern.id, lectureId: lecture!.id, runId, handle: "S2", name: "3 Lagemaße", tier: "T3", size: 3, status: "complete", page: 3 } });
      for (const [i, name] of ["Median", "Modus", "Mittelwert"].entries()) {
        await prisma.conceptFact.create({ data: {
          userId: u, conceptId: kern.id, lectureId: lecture!.id, runId, sourceId: source!.id, handle: `F${40 + i}`, type: "classification", facet: "definition", tier: "T3",
          subject: "3 Lagemaße", relation: ":", value: name, text: `3 Lagemaße: ${name}`, anchor: name, page: 3, status: "verified", match: "exact", setId: low.id, setPos: i + 1,
        } });
      }
      await commitCardRevision(u, kern.id, "fix", null, new Date(clock.now()));
      const rows = (await prisma.conceptMemory.findMany({ where: { userId: u, conceptId: kern.id } })).map((r) => `${r.unitKind}:${r.tier}`);
      check("the card commit gives the list one set row on T1, its T3 members none", rows.includes("set:T1") && !rows.some((r) => r.startsWith("fact:")), rows);
      const before = await unaskedRows(u, runId, [kern.id], []);
      const planned = await quickFollowUps(u, runId, runId, true);
      const carrying = planned.filter((t) => (t.input as { setIds: string[] }).setIds.includes(set.id));
      check("the planner hands the list to ONE author call although none of its members is on T1/T2 (the run counted members on an asked tier only)",
        carrying.length === 1, planned.map((t) => t.input));
      check("…a list whose own row is on T3, its members too, gets no author call (members of any tier count only for a studied row)",
        !planned.some((t) => (t.input as { setIds: string[] }).setIds.includes(low.id)) && rows.filter((r) => r.startsWith("set:")).join() === "set:T1", [rows, planned.map((t) => t.input)]);
      check("`unaskedRows` names the set row while no call asks it, nothing once the planned call does",
        before.some((w) => w.includes("„4 Skalenniveaus“ (T1)")) && !(await unaskedRows(u, runId, [kern.id], planned)).length, before);
      const input = { lectureId: lecture!.id, factIds: [], setIds: [set.id], studyIds: [], coreIds: [] };
      const ctx = { userId: u, language: "german" as const, now: new Date(clock.now()), run: { id: runId } as never, pdf: async () => Buffer.from(""), pageTexts: async () => new Map(),
        formatReminder: false, onlyKeys: null, coalesced: null };
      const task = { id: "T-qa-p9e", runId, userId: u, key: "qa:p9e", role: "author_quick", input } as never;
      const composed = await itemsIO(DB_ITEM_READS).quick.compose(ctx as never, task);
      const text = composed.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
      check("the composed call shows the list with its count and its four members", text.includes("COUNT: 4") && text.includes("MEMBERS: Nominalskala ; Ordinalskala ; Intervallskala ; Verhältnisskala"),
        text.slice(0, 900));
      const [sets, concepts] = await Promise.all([DB_ITEM_READS.sets(u, [set.id]), DB_ITEM_READS.concepts(u, [kern.id])]);
      const lec = await DB_ITEM_READS.lecture(u, lecture!.id);
      const draftCtx = { lecture: lec!, concepts: new Map(concepts.map((c) => [c.id, c])), facts: new Map(sets[0].members.map((m) => [m.id, m])), conceptFacts: sets[0].members,
        sets: new Map(sets.map((s) => [s.id, s])), pages: new Map(), names: new Set<string>(), lexicon: await DB_ITEM_READS.lexicon(u, lec!.moduleCode), language: "german" as const,
        taskId: "T-qa-p9e", runId, servedModel: null };
      const drafted = (cue: string) => quickDrafts({ cues: [{ key: "S1", form: "set", text: cue, alt: [] }] }, input, { L1: lecture!.id, S1: set.id }, draftCtx).drafts[0];
      const named = drafted("Nenne die 4 Skalenniveaus.");
      const unnamed = drafted("Nenne die Skalenniveaus.");
      check("a cue naming the count drafts a set_recall with no reason; one without the count fails set_count",
        named?.draft.family === "set_recall" && !named.reasons.length && !!unnamed?.reasons.some((r) => r.startsWith("set_count")), [named?.reasons, unnamed?.reasons]);
    }
  } finally {
    w.close();
  }
  finish("P9e items");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
