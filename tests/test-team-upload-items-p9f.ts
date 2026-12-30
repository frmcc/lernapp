// @suite teamupload
/**
 * The P9f warning half of Should 4 (the fourth live run) against a real database — a file of `npm run test:teamupload`
 * (the harness: tests/team-upload-harness.ts). Statistics only (root rule 12).
 *
 * The fourth run's five rows without a live item (a Kern's core row, a set row, F15, F44 and F48) had item
 * tasks, every draft of them retired, and no warning said so: `c2` names only rows no call asks. Pinned here:
 * `concept-item-rows.ts › rowsWithoutLiveItem` names every unmuted T1/T2 row no live or holdout item serves — a set
 * or core item serves its row and every fact it asks, so a fact asked only inside its Kern's core item counts as served
 * —, and `team-item-loop.ts › familyLoop` adds those names to the warnings once the run's item work is done, the redo
 * round included: never while another item task of the run is open or about to be enqueued.
 * §3 [P9h6 review PIN-alt-persist-write] The quick reducer (`team-item-reducers.ts › reduceQuick`) writes a page-verified ALT form on its
 * fact (`› persistAccept`, CAS; `team-item-keys.ts › persistedAlts` chooses): once, origin page; never an off-page ALT, a value key's or a
 * form the fact holds (any case); the cue's secret as drafted (run 12's R17 „Serum“ → its redo L69).
 */
// SECTIONS (grep "    // §"):
//   §1 rows without a live item · §2 the end of the item work · §3 a verified ALT persists on its fact
import { check, finish, openWorld } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-items-p9f");
  const { prisma, mkUser } = w;
  try {
    const { rowsWithoutLiveItem } = await import("../src/lib/concepts/concept-item-rows");
    const { familyLoop } = await import("../src/lib/team/team-item-loop");
    const u = await mkUser();
    const lecture = await prisma.conceptLecture.create({ data: { userId: u, uploadId: "up-p9f", semester: 1, subjectMain: "Statistik I", title: "VL 6 Signifikanztests", status: "ready", lane: "team", buildState: "facts" } });
    const kern = await prisma.concept.create({ data: {
      userId: u, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", handle: "K1", name: "Signifikanztest", rank: "A", kind: "Definition", cardKind: "Definition", card: "{}", lane: "team",
      kern: true, tier: "T1", buildState: "built", cardRev: 1,
    } });
    const mkFact = (handle: string, tier: string, subject: string, value: string) => prisma.conceptFact.create({ data: {
      userId: u, conceptId: kern.id, lectureId: lecture.id, handle, type: "property", facet: "properties", tier, subject, relation: ":", value, text: `${subject}: ${value}`,
      anchor: `${subject}: ${value}`, page: 2, status: "verified", match: "exact",
    } });
    const pValue = await mkFact("F1", "T1", "p-Wert", "Wahrscheinlichkeit der Daten unter der Nullhypothese");
    const alpha = await mkFact("F2", "T2", "Signifikanzniveau", "vorab festgelegte Fehlerwahrscheinlichkeit");
    const decision = await mkFact("F3", "T1", "Signifikanztest", "Entscheidung über die Nullhypothese");
    const beta = await mkFact("F4", "T3", "Beta-Fehler", "Nullhypothese fälschlich beibehalten");
    const power = await mkFact("F5", "T2", "Teststärke", "Wahrscheinlichkeit, einen Effekt zu entdecken");
    const errors = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: kern.id, lectureId: lecture.id, handle: "S1", name: "2 Fehlerarten", tier: "T1", size: 2, status: "complete", page: 2 } });
    const day = new Date("2026-10-15T00:00:00Z");
    const row = (unitKind: string, unitId: string, tier: string, muted = false, sweepOnly = false) => prisma.conceptMemory.create({ data: {
      userId: u, conceptId: kern.id, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", unitKind, unitId, tier, muted, sweepOnly, ladderDueDate: day, nextReviewDate: day,
    } });
    await row("fact", pValue.id, "T1");
    await row("fact", alpha.id, "T2");
    await row("fact", decision.id, "T1");
    await row("fact", beta.id, "T3", false, true);   // a T3 row is sweep-only here: a spaced one only the attachment focus makes (named, test-concept-attach-db-5.ts)
    await row("fact", power.id, "T2", true);
    await row("core", kern.id, "T1");
    await row("set", errors.id, "T1");
    const item = (key: string, family: string, status: string, targets: { facts?: string[]; sets?: string[]; cores?: string[] }, form: string | null = null) => prisma.conceptItem.create({ data: {
      userId: u, dedupeKey: key, semester: 1, subjectMain: "Statistik I", lectureId: lecture.id, conceptId: kern.id, family, form, lane: "breadth", text: key, status, secret: "{}",
      targets: JSON.stringify({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...targets }),
    } });
    await item("q:forward:F1:T1", "forward_cue", "live", { facts: [pValue.id] }, "forward");
    await item("q:reverse:F2:T1", "reverse_cue", "retired", { facts: [alpha.id] }, "reverse");
    await item("q:core:K1:T1", "forward_cue", "live", { facts: [decision.id], cores: [kern.id] }, "core");
    const setItem = await item("q:set:S1:T1", "set_recall", "retired", { sets: [errors.id] });

    // §1 rows without a live item
    console.log("rows without a live item (P9f Should 4)");
    const named = await rowsWithoutLiveItem(u, [lecture.id]);
    check("`rowsWithoutLiveItem` names the T2 fact whose only draft retired and the T1 set row whose set recall retired — nothing else",
      named.length === 2 && named.some((n) => n.includes("„Signifikanzniveau: vorab festgelegte Fehlerwahrscheinlichkeit“ (T2) has no live item"))
      && named.some((n) => n.startsWith("set row „2 Fehlerarten“ (T1)")), named);
    check("…a fact asked only inside its Kern's live core item is served, so is the core row; a T3 sweep row and a muted one are never named",
      !named.some((n) => n.includes("Entscheidung über die Nullhypothese") || n.startsWith("core row") || n.includes("Beta-Fehler") || n.includes("Teststärke")), named);
    await prisma.conceptItem.update({ where: { id: setItem.id }, data: { status: "holdout" } });
    check("…a holdout item serves its row as a live one does", !(await rowsWithoutLiveItem(u, [lecture.id])).some((n) => n.startsWith("set row")));
    await prisma.conceptItem.update({ where: { id: setItem.id }, data: { status: "retired" } });

    // §2 the end of the item work
    console.log("the end of the item work names them once (P9f Should 4)");
    const run = await prisma.conceptRun.create({ data: { userId: u, kind: "upload", status: "running", jobId: "up-p9f", periodKey: "upload:up-p9f", priorityClass: 1, callCap: 40 } });
    const quickInput = JSON.stringify({ lectureId: lecture.id, factIds: [pValue.id, alpha.id], setIds: [errors.id], studyIds: [], coreIds: [kern.id] });
    await prisma.conceptTask.create({ data: { runId: run.id, userId: u, key: "qa:F1-K1", role: "author_quick", priorityClass: 1, status: "done", input: quickInput } });
    const self = await prisma.conceptTask.create({ data: { runId: run.id, userId: u, key: "chk:qa:F1-K1:solve:0", role: "item_check", priorityClass: 1, status: "reducing", input: "{}" } });
    const ctx = { userId: u, language: "german" as const, now: new Date(), run: { id: run.id } as never, served: null, taskId: self.id, warn: () => {} };
    const done = await familyLoop(ctx, self, []);
    check("the last item task of the run, its family closed and nothing to re-author, names every studied row without a live item",
      done.warnings.length === 2 && done.warnings.every((x) => x.startsWith("items done: ")) && !done.followUps.length, done.warnings);
    const pending = await familyLoop(ctx, self, [{ key: "chk:qa:F1-K1:solve:0:r1", role: "item_check", groupKey: "check", priorityClass: 1, priority: 0, input: {} }]);
    await prisma.conceptTask.updateMany({ where: { runId: run.id, role: "author_quick" }, data: { priorityClass: 3 } });
    const night = await familyLoop(ctx, self, []);
    await prisma.conceptTask.updateMany({ where: { runId: run.id, role: "author_quick" }, data: { priorityClass: 1 } });
    check("…never while it is about to enqueue another item task, never for a night's quick calls (they ask a few rows, not all)", !pending.warnings.length && !night.warnings.length, [pending.warnings, night.warnings]);
    await prisma.conceptTask.create({ data: { runId: run.id, userId: u, key: "chk:qa:other:candidates:0", role: "item_check", priorityClass: 1, status: "queued", input: "{}" } });
    const open = await familyLoop(ctx, self, []);
    check("…nor while another item task of the run is open", !open.warnings.length, open.warnings);

    // §3 a verified ALT persists on its fact
    console.log("[P9h6 review PIN-alt-persist-write] a page-verified ALT joins its fact's ACCEPT through the quick reducer");
    {
      const { quickReducer } = await import("../src/lib/team/team-item-reducers");
      const UP = "up-p9h6-alt";
      const lec = await prisma.conceptLecture.create({ data: { userId: u, uploadId: UP, semester: 1, subjectMain: "Statistik I", title: "VL 2 Lagemaße", status: "ready", lane: "team", buildState: "facts" } });
      const src = await prisma.conceptSource.create({ data: { userId: u, uploadId: UP, ordinal: 0, name: "vl2.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 4, semester: 1,
        subjectMain: "Statistik I", sha256: UP } });
      const line = "Arithmetisches Mittel (Mittelwert): Summe der Werte geteilt durch ihre Anzahl";
      await prisma.conceptSourcePage.create({ data: { sourceId: src.id, userId: u, page: 4, title: "Lagemaße II", text: `Lagemaße II\n${line}\nStichprobengröße heißt Anzahl (Fallzahl)`, words: 14 } });
      const unit = await prisma.concept.create({ data: { userId: u, lectureId: lec.id, semester: 1, subjectMain: "Statistik I", handle: "K1", name: "Lagemaße", rank: "B", kind: "Definition",
        cardKind: "Definition", card: "{}", lane: "team", tier: "T1", buildState: "built", runId: UP, pageFrom: 4, pageTo: 4 } });
      const mk = (handle: string, o: Record<string, unknown>) => prisma.conceptFact.create({ data: { userId: u, conceptId: unit.id, lectureId: lec.id, sourceId: src.id, runId: UP, handle,
        type: "definition", facet: "definition", tier: "T1", subject: "Arithmetisches Mittel", relation: ":", value: "Summe der Werte geteilt durch ihre Anzahl", text: line, anchor: line, page: 4,
        status: "verified", match: "exact", keySlot: "subject", accept: JSON.stringify([{ form: "Arithmetisches Mittel", origin: "key" }]), ...o } });
      const am = await mk("F1", {}), held = await mk("F2", { accept: JSON.stringify([{ form: "Arithmetisches Mittel", origin: "key" }, { form: "mittelwert", origin: "page" }]) });
      const count = await mk("F3", { type: "property", facet: "properties", subject: "Stichprobengröße", relation: "heißt", value: "Anzahl", keySlot: "value", text: "Stichprobengröße heißt Anzahl",
        anchor: "Stichprobengröße heißt Anzahl (Fallzahl)", accept: "[]" });
      const altRun = await prisma.conceptRun.create({ data: { userId: u, kind: "upload", status: "running", jobId: UP, periodKey: `upload:${UP}`, priorityClass: 1, callCap: 40 } });
      const reduce = async (key: string, factId: string, alt: string[]) => {
        const input = { lectureId: lec.id, factIds: [factId], setIds: [], studyIds: [], coreIds: [] };
        const t = await prisma.conceptTask.create({ data: { runId: altRun.id, userId: u, key, role: "author_quick", priorityClass: 1, status: "reducing", input: JSON.stringify(input),
          keyMap: JSON.stringify({ F1: factId }) } });
        const record = { ...t, input, deps: [], output: null, parsed: null, reducedAt: null } as never;
        await quickReducer.reduce({ userId: u, language: "german", now: new Date(), run: { id: altRun.id } as never, served: null, taskId: t.id, warn: () => {} }, record,
          { cues: [{ key: "F1", form: "reverse", text: "Wie heißt die Summe der Werte, geteilt durch ihre Anzahl?", alt }] } as never);
        await prisma.conceptTask.update({ where: { id: t.id }, data: { status: "done" } });
        return prisma.conceptItem.findFirst({ where: { userId: u, authorTaskId: t.id } });
      };
      const acceptOf = async (id: string) => JSON.parse((await prisma.conceptFact.findUniqueOrThrow({ where: { id }, select: { accept: true } })).accept) as { form: string; origin: string }[];
      const item = await reduce("qa:alt-1", am.id, ["Mittelwert"]);
      const once = await acceptOf(am.id);
      await reduce("qa:alt-2", am.id, ["Mittelwert"]);
      check("an on-page ALT („Mittelwert“, p4) joins its fact's ACCEPT once, origin page — a second reply adds nothing; the cue's secret holds it as drafted",
        JSON.stringify(once) === JSON.stringify([{ form: "Arithmetisches Mittel", origin: "key" }, { form: "Mittelwert", origin: "page" }])
        && JSON.stringify(await acceptOf(am.id)) === JSON.stringify(once) && /"form":"Mittelwert","origin":"page"/.test(item?.secret ?? ""), [once, item?.secret]);
      await reduce("qa:alt-3", am.id, ["Durchschnitt"]);
      await reduce("qa:alt-4", held.id, ["Mittelwert"]);
      await reduce("qa:alt-5", count.id, ["Fallzahl"]);
      check("…an off-page ALT („Durchschnitt“), a form the fact holds in another case („mittelwert“) and a value key's ALT („Fallzahl“) add nothing",
        JSON.stringify(await acceptOf(am.id)) === JSON.stringify(once) && (await acceptOf(held.id)).length === 2 && !(await acceptOf(count.id)).length,
        [await acceptOf(am.id), await acceptOf(held.id), await acceptOf(count.id)]);
    }
  } finally {
    await w.close();
  }
  finish("test-team-upload-items-p9f.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
