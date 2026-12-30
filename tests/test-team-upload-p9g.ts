// @suite teamupload
/**
 * The P9g coverage slot on a database — a file of `npm run test:teamupload` (the harness: tests/team-upload-harness.ts, its
 * throwaway SQLite; no upload is driven here, the rows are written as the builds and the verifier leave them). Statistics
 * only (root rule 12).
 *
 * Must 4 (call 2) — a Kern without an askable core after the settle (`concept-kern-repair.ts › kernCoreGaps`): one with
 * no definition among its kept facts gets the one repair build a verifier-dropped core gets (`› repairTask`, [P9h5] a record
 * naming its missing core facet, group verify; `team-knowledge-kern.ts › kernRepairs` from `team-knowledge-settle.ts › runSettleStage`) and its card
 * waits for it; one whose core waits for his tap, one that had its repair and any past the run's call cap get none; a
 * warning names each (`› KERN_CORE_GAP`), the settle stage's and c2's (`› kernWarningsAtC2`); a Kern with an anchored
 * definition, a set-like Kern and a unit that is no Kern are never named.
 * Could 1 — a single read the content filter blocked (`team-transcribe-reducer.ts › transcriberFailed`) lists its page
 * among the source's rejected transcripts (`concept-knowledge-store.ts › saveTranscripts`); a single read that timed out
 * does not.
 * [integrator, call 1] A Kern whose core is its definition lines (rule 11's set) gets its core question planned
 * (`team-code-roles.ts › quickFollowUps`), and a verifier's drop of a line is a dropped core fact (`› toVerifyFact`,
 * `› definitionSetsOf`); a Kern whose set is a list he recalls by name gets none.
 */
// SECTIONS (grep "    // §"):
//   §1 the rules, pure · §2 the settle stage plans the repair · §3 c2 warns again · §4 a blocked single read · §5 definition lines
import type { ReduceContext, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { BuilderTaskInput } from "../src/lib/concepts/concept-knowledge";
import type { TranscriberTaskInput } from "../src/lib/concepts/concept-transcribe";
import { T0, check, finish, openWorld } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-p9g");
  const { prisma, mkUser } = w;
  try {
    const { KERN_CORE_GAP, kernC2Warnings, kernCoreGaps, kernRepairPlan } = await import("../src/lib/concepts/concept-kern-repair");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    const { transcriberReducer } = await import("../src/lib/team/team-transcribe-reducer");
    const { sourcePageFlags } = await import("../src/lib/concepts/concept-knowledge-store");
    const { C2_KEY, SETTLE_KEY, GROUP } = await import("../src/lib/concepts/concept-team-dag");
    const { TEAM_TASK_ERRORS } = await import("../src/lib/concepts/concept-team-policy");
    const { definitionSetsOf, factRows, quickFollowUps, toVerifyFact } = await import("../src/lib/team/team-code-roles");
    const { uploadUnits } = await import("../src/lib/concepts/concept-upload-store");

    // §1 the rules, pure
    console.log("Must 4: which Kern has no askable core, and what the settle stage does with it");
    {
      const pages = new Map([["S|1", { title: "Streuung", text: "Streuung\nDie Varianz ist die mittlere quadrierte Abweichung.\nSie reagiert stark auf Ausreißer." }]]);
      const units = [
        { id: "var", name: "Varianz", kind: "Definition" as const, kern: true }, { id: "med", name: "Median", kind: "Definition" as const, kern: true },
        { id: "reg", name: "Regressionsgerade", kind: "Definition" as const, kern: true }, { id: "lage", name: "Lagemaße", kind: "Definition" as const, kern: true },
        { id: "spann", name: "Spannweite", kind: "Definition" as const, kern: false },
      ];
      const f = (id: string, conceptId: string, facet: string, type: string, status: string, o: Partial<{ setId: string; page: number }> = {}) => ({
        id, conceptId, facet, type, status, muted: false, setId: o.setId ?? null, subject: conceptId, value: id, anchor: null, sourceId: "S", page: o.page ?? 1,
      });
      const facts = [
        f("v1", "var", "properties", "property", "verified"), f("m1", "med", "definition", "definition", "anchored"),
        f("r1", "reg", "definition", "definition", "figure_pending", { page: 2 }), f("r2", "reg", "properties", "property", "verified"),
        f("l1", "lage", "definition", "classification", "verified", { setId: "S1" }), f("l2", "lage", "definition", "classification", "verified", { setId: "S1" }),
        f("s1", "spann", "properties", "property", "verified"),
      ];
      const live = (x: { status: string }) => x.status === "anchored" || x.status === "verified";
      const gaps = kernCoreGaps(units, facts, [{ id: "S1", unitId: "lage", tier: "T1" }], pages, live);
      check("a Kern kept without a definition and one whose definition waits for his tap have no askable core; their pages named",
        JSON.stringify(gaps) === JSON.stringify([{ unitId: "var", name: "Varianz", waiting: [] }, { unitId: "reg", name: "Regressionsgerade", waiting: [{ sourceId: "S", page: 2 }] }]), gaps);
      check("…a Kern whose definition the verifier is still to judge, a set-like Kern whose set row sits on T1 and a unit that is no Kern are never named",
        !gaps.some((g) => ["med", "lage", "spann"].includes(g.unitId)));
      check("…the set-like Kern is named once its set row leaves T1 (no core row stands in for its definition then)",
        kernCoreGaps(units, facts, [{ id: "S1", unitId: "lage", tier: "T3" }], pages, live).some((g) => g.unitId === "lage"));
      const plan = kernRepairPlan(gaps, { repaired: new Set(), room: 5, unread: new Set(["S|2"]) });
      check("the settle stage plans one repair build for the Kern without a definition and none for the one waiting on a tap; a warning names each",
        plan.repair.join() === "var" && plan.warnings.length === 2 && plan.warnings.every((x) => x.startsWith(`${KERN_CORE_GAP}: „`))
        && plan.warnings[0].endsWith("one repair build planned (group verify)") && plan.warnings[1] === `${KERN_CORE_GAP}: „Regressionsgerade“ — its core waits for his tap (p2; no transcript: p2), no repair build`,
        plan);
      const spent = kernRepairPlan(gaps.slice(0, 1), { repaired: new Set(["var"]), room: 5 }), capped = kernRepairPlan(gaps.slice(0, 1), { repaired: new Set(), room: 0 });
      check("…none for a Kern that had its one repair, none past the run's call cap — each still warned",
        !spent.repair.length && /spent, no second$/.test(spent.warnings[0]) && !capped.repair.length && /call cap/.test(capped.warnings[0]), [spent, capped]);
      // [call 1] Two figure-pending lines that define one term together (rule 11's set) are its core waiting for his tap;
      // two figure-pending members of a list he recalls by name are no core: that Kern gets its repair.
      const lineUnits = [{ id: "se", name: "Standardfehler", kind: "Definition" as const, kern: true }, { id: "lm", name: "Lagemaße", kind: "Definition" as const, kern: true }];
      const pending = (id: string, conceptId: string, subject: string, value: string, type: string, setId: string) =>
        ({ ...f(id, conceptId, "definition", type, "figure_pending", { setId, page: 3 }), subject, value });
      const lineGaps = kernCoreGaps(lineUnits, [
        pending("se1", "se", "Standardfehler", "Streuung des Mittelwerts", "definition", "SL"), pending("se2", "se", "Standardfehler", "nimmt mit wachsendem n ab", "definition", "SL"),
        pending("lm1", "lm", "Lagemaße", "Median", "classification", "SM"), pending("lm2", "lm", "Lagemaße", "Modus", "classification", "SM"),
      ], [], pages, live);
      const linePlan = kernRepairPlan(lineGaps, { repaired: new Set(), room: 5 });
      check("[call 1] figure-pending definition lines of one term are a core waiting for his tap (no repair); a figure-pending named list is none (its repair)",
        JSON.stringify(lineGaps.map((g) => [g.unitId, g.waiting.map((p) => p.page)])) === JSON.stringify([["se", [3]], ["lm", []]]) && linePlan.repair.join() === "lm", [lineGaps, linePlan]);
      const c2 = kernC2Warnings(gaps, { repaired: new Set(["var"]), unread: new Set(["S|2"]) });
      check("c2 warns for each Kern still without one: after its repair, or waiting on his tap; neither has a core row",
        c2.join(" | ") === `${KERN_CORE_GAP}: „Varianz“ — none after its repair build; no core row | ${KERN_CORE_GAP}: „Regressionsgerade“ — its core waits for his tap (p2; no transcript: p2); no core row`, c2);
    }

    const u = await mkUser();
    const UP = "up-kern-p9g";
    const lecture = await prisma.conceptLecture.create({ data: { userId: u, uploadId: UP, subjectMain: "Statistik I", title: "Lage und Streuung", lane: "team", buildState: "facts" } });
    const source = await prisma.conceptSource.create({ data: {
      userId: u, uploadId: UP, ordinal: 0, name: "vl6-lage-streuung.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 3, semester: 1, subjectMain: "Statistik I",
      sha256: "p9g-kern", stats: JSON.stringify({ pictureBodyPages: [2], transcriptRejectedPages: [2] }),
    } });
    const texts = [
      ["Streuung", "Die Varianz reagiert stark auf Ausreißer.\nDer Median teilt die geordnete Reihe.\nDas Konfidenzintervall ist breit bei kleinem n."],
      ["Regression", ""],
      ["Lagemaße", "Median\nModus\nMittelwert"],
    ];
    for (const [i, [title, body]] of texts.entries()) {
      await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId: u, page: i + 1, title, text: `${title}\n${body}`, words: body.split(/\s+/).filter(Boolean).length } });
    }
    const run = await prisma.conceptRun.create({ data: { id: UP, userId: u, kind: "upload", status: "running", jobId: UP, periodKey: `upload:${UP}`, priorityClass: 1, callCap: 40 } });
    const base = { userId: u, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", rank: "B", card: "{}", lane: "team", runId: UP, buildState: "pending", kind: "Definition", cardKind: "Definition" };
    const unit = (handle: string, name: string, page: number, kern = true) => prisma.concept.create({ data: { ...base, handle, name, kern, tier: "T1", pageFrom: page, pageTo: page } });
    const varianz = await unit("K1", "Varianz", 1), median = await unit("K2", "Median", 1), regression = await unit("K3", "Regressionsgerade", 2);
    const konfidenz = await unit("K4", "Konfidenzintervall", 1), lage = await unit("K5", "Lagemaße", 3), spann = await unit("K6", "Spannweite", 1, false);
    let n = 0;
    const fact = (conceptId: string, page: number, subject: string, value: string, anchor: string, status: string, o: Record<string, unknown> = {}) =>
      prisma.conceptFact.create({ data: {
        userId: u, conceptId, lectureId: lecture.id, runId: UP, sourceId: source.id, handle: `F${++n}`, type: "definition", facet: "definition", tier: "T1", subject, relation: ":", value,
        text: `${subject}: ${value}`, anchor, page, status, match: "exact", ...o,
      } });
    const property = { type: "property", facet: "properties", tier: "T3" };
    await fact(varianz.id, 1, "Varianz", "reagiert stark auf Ausreißer", "Die Varianz reagiert stark auf Ausreißer.", "verified", property);
    await fact(median.id, 1, "Median", "teilt die geordnete Reihe", "Der Median teilt die geordnete Reihe.", "anchored");
    await fact(regression.id, 2, "Regressionsgerade", "minimiert die quadrierten Residuen", "[Abbildung S. 2: Gerade durch die Punktwolke]", "figure_pending", { anchorKind: "figure", match: "figure" });
    await fact(konfidenz.id, 1, "Konfidenzintervall", "breit bei kleinem n", "Das Konfidenzintervall ist breit bei kleinem n.", "verified", property);
    const set = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: lage.id, lectureId: lecture.id, runId: UP, handle: "S1", name: "3 Lagemaße", tier: "T1", size: 3, status: "complete", page: 3 } });
    for (const [i, v] of ["Median", "Modus", "Mittelwert"].entries()) {
      await fact(lage.id, 3, "3 Lagemaße", v, v, "verified", { type: "classification", setId: set.id, setPos: i + 1, keySlot: "value" });
    }
    await fact(spann.id, 1, "Spannweite", "reagiert stark auf Ausreißer", "reagiert stark auf Ausreißer", "verified", property);
    // Konfidenzintervall had its one repair already (a core fact the checks rejected before the settle).
    await prisma.conceptTask.create({ data: { runId: run.id, userId: u, key: `repair:${konfidenz.id}`, role: "builder", groupKey: GROUP.build, priorityClass: 1, status: "done", input: "{}" } });
    const record = (callCap: number, callCount: number) => ({
      id: UP, userId: u, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
      callCap, callCount, input: { uploadId: UP, kernCap: 5, t1Cap: 10, t2Cap: 5 },
    }) as unknown as RunRecord;
    const barrierTask = (key: string, stage: string) => ({
      id: `task-${stage}`, runId: UP, userId: u, key, role: "barrier", tier: null, groupKey: null, priorityClass: 1, priority: 0, status: "running", deps: [], attempts: 1,
      maxAttempts: 3, calls: 0, parkCount: 0, input: { uploadId: UP, stage }, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null, servedModel: null,
      notBefore: null, leadTaskId: null,
    }) as unknown as TaskRecord<never>;
    const ctxOf = (run: RunRecord, taskId: string): ReduceContext => ({ userId: u, language: "german", now: new Date(T0), run, served: null, taskId, warn: () => {} });
    const barrier = TEAM_ROLE_MODULES.barrier;
    const kernWarnings = (ws: readonly string[]) => ws.filter((x) => x.includes(KERN_CORE_GAP));

    // §2 the settle stage plans the repair
    console.log("Must 4: the settle stage gives a Kern without an askable core its one repair build and warns");
    {
      const out = await barrier.run(ctxOf(record(40, 12), "task-settle"), barrierTask(SETTLE_KEY, "settle"));
      const repairs = out.followUps.filter((t) => t.key.startsWith("repair:"));
      const input = repairs[0]?.input as BuilderTaskInput | undefined;
      // [P9h5, SYS10-6 (a)] Re-premised: the repair names the core facet it asks for (a record without a fact; no build reported it EMPTY).
      check("one repair build, for the Kern kept without a definition: group verify (c2 waits for it), repair mode naming its missing core facet, its own page",
        repairs.length === 1 && repairs[0].key === `repair:${varianz.id}` && repairs[0].groupKey === GROUP.verify && repairs[0].role === "builder"
        && input?.mode === "repair" && input.repair?.length === 1 && input.repair[0].facet === "definition" && input.repair[0].factId === ""
        && input.unitIds.join() === varianz.id && input.pages.map((p) => p.page).join() === "1"
        && out.commits?.repairs === 1, repairs.map((t) => [t.key, t.groupKey, t.input]));
      const ws = kernWarnings(out.warnings);
      check("…a warning names each Kern without an askable core: the repaired one, the one waiting on a page without a transcript, the one whose repair was spent",
        ws.length === 3 && ws.some((x) => x.includes("„Varianz“ — one repair build planned"))
        && ws.includes(`${KERN_CORE_GAP}: „Regressionsgerade“ — its core waits for his tap (p2; no transcript: p2), no repair build`)
        && ws.some((x) => x.includes("„Konfidenzintervall“ — its one repair build was spent")), out.warnings);
      check("…the Kern whose definition is still to be verified, the set-like Kern and the unit that is no Kern are not named", !ws.some((x) => /Median|Lagemaße|Spannweite/.test(x)), ws);
      const state = async (id: string) => (await prisma.concept.findUniqueOrThrow({ where: { id }, select: { buildState: true } })).buildState;
      check("…its card waits for the repair (still pending) while the cards of units nothing names are committed",
        (await state(varianz.id)) === "pending" && (await state(konfidenz.id)) === "built" && (await state(spann.id)) === "built", [await state(varianz.id), await state(konfidenz.id)]);
      const capped = await barrier.run(ctxOf(record(40, 40), "task-settle-2"), barrierTask(SETTLE_KEY, "settle"));
      check("the same settle with the run's call cap spent plans no repair build and says why",
        !capped.followUps.some((t) => t.key.startsWith("repair:")) && kernWarnings(capped.warnings).some((x) => x.includes("„Varianz“ — the run's call cap leaves no call")), capped.warnings);
    }

    // §3 c2 warns again
    console.log("Must 4: c2 warns for each Kern still without an askable core");
    {
      await prisma.conceptTask.create({ data: { runId: run.id, userId: u, key: `repair:${varianz.id}`, role: "builder", groupKey: GROUP.verify, priorityClass: 1, status: "done", input: "{}" } });
      const out = await barrier.run(ctxOf(record(40, 13), "task-c2"), barrierTask(C2_KEY, "c2"));
      const ws = kernWarnings(out.warnings);
      check("after its repair the first Kern still has no definition, the second still waits on his tap; c2 names both (prefixed „c2:“) and that neither has a core row",
        ws.includes(`c2: ${KERN_CORE_GAP}: „Varianz“ — none after its repair build; no core row`)
        && ws.includes(`c2: ${KERN_CORE_GAP}: „Regressionsgerade“ — its core waits for his tap (p2; no transcript: p2); no core row`)
        && ws.some((x) => x.startsWith(`c2: ${KERN_CORE_GAP}: „Konfidenzintervall“`)) && ws.length === 3, out.warnings);
      check("…the Kern with its anchored definition (teachable, exact) and the set-like Kern are not named", !ws.some((x) => /Median|Lagemaße/.test(x)), ws);
    }

    // §4 a blocked single read
    console.log("Could 1: a single read the content filter blocked lists its page among the rejected transcripts");
    {
      const single = async (key: string, page: number, error: string, warnings: string) => {
        const row = await prisma.conceptTask.create({ data: {
          runId: run.id, userId: u, key, role: "transcriber", groupKey: GROUP.read, priorityClass: 1, status: "failed", error, warnings,
          input: JSON.stringify({ uploadId: UP, sourceId: source.id, pages: [page], part: 0, parts: 1, split: true, single: true }),
        } });
        const task = { ...barrierTask(key, "read"), id: row.id, role: "transcriber", input: { uploadId: UP, sourceId: source.id, pages: [page], part: 0, parts: 1, split: true, single: true } } as unknown as TaskRecord<TranscriberTaskInput>;
        return transcriberReducer.onFailed!(ctxOf(record(40, 13), row.id), task);
      };
      const rejected = async () => [...sourcePageFlags((await prisma.conceptSource.findUniqueOrThrow({ where: { id: source.id }, select: { stats: true } })).stats).transcriptRejected];
      const blocked = await single(`transcribe:${source.id}:0:s0:p3`, 3, TEAM_TASK_ERRORS.contentBlock, JSON.stringify(["Your previous response was blocked by content safety filters"]));
      check("the blocked single read of page 3 degrades, is never read again, and its page joins the source's rejected transcripts (beside page 2)",
        blocked.status === "degraded" && !blocked.followUps.length && (await rejected()).join() === "2,3" && /blocked by content safety — page 3 stays a figure page/.test(blocked.warnings[0]),
        [blocked, await rejected()]);
      const page3 = await prisma.conceptSourcePage.findFirstOrThrow({ where: { sourceId: source.id, page: 3 }, select: { text: true } });
      check("…nothing is written to the page", page3.text === "Lagemaße\nMedian\nModus\nMittelwert", page3.text);
      const timedOut = await single(`transcribe:${source.id}:0:s0:p1`, 1, TEAM_TASK_ERRORS.readTimeout, "[]");
      check("a single read that timed out stays a figure page without joining the rejected transcripts",
        timedOut.status === "degraded" && (await rejected()).join() === "2,3" && /failed — pages 1 stay figure pages/.test(timedOut.warnings[0]), [timedOut, await rejected()]);
    }

    // §5 definition lines
    console.log("call 1: a Kern whose core is its definition lines gets its core question, and their drop earns its repair");
    {
      const carded = { ...base, kern: true, tier: "T1", buildState: "built", cardRev: 1, pageFrom: 1, pageTo: 1 };
      const se = await prisma.concept.create({ data: { ...carded, handle: "K7", name: "Standardfehler" } });
      const sm = await prisma.concept.create({ data: { ...carded, handle: "K8", name: "Streuungsmaße" } });
      const lineSet = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: se.id, lectureId: lecture.id, runId: UP, handle: "S2", name: "Definition", tier: "T1", size: 2, status: "complete", page: 1 } });
      const listSet = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: sm.id, lectureId: lecture.id, runId: UP, handle: "S3", name: "2 Streuungsmaße", tier: "T1", size: 2, status: "complete", page: 1 } });
      for (const [i, v] of ["die Streuung des Stichprobenmittels", "nimmt mit wachsendem n ab"].entries()) {
        await fact(se.id, 1, "Standardfehler", v, `Standardfehler: ${v}`, "verified", { setId: lineSet.id, setPos: i + 1 });
      }
      for (const [i, v] of ["Varianz", "Spannweite"].entries()) {
        await fact(sm.id, 1, "2 Streuungsmaße", v, v, "verified", { type: "classification", setId: listSet.id, setPos: i + 1, keySlot: "value" });
      }
      const planned = await quickFollowUps(u, UP, UP, true);
      const cores = planned.flatMap((t) => (t.input as { coreIds: string[] }).coreIds), setIds = planned.flatMap((t) => (t.input as { setIds: string[] }).setIds);
      check("the first-question planner plans the core of the Kern whose only core is its two definition lines (its core row has an item)",
        cores.includes(se.id) && !setIds.includes(lineSet.id), { cores, setIds });
      check("…the Kern whose set is a list he recalls by name gets no core question; its list goes as a set", !cores.includes(sm.id) && setIds.includes(listSet.id), { cores, setIds });
      const rows = await factRows(u, [se.id, sm.id]), lines = definitionSetsOf(rows);
      const units = new Map((await uploadUnits(u, UP)).map((x) => [x.id, x]));
      const core = (conceptId: string, l?: ReadonlySet<string>) => rows.filter((r) => r.conceptId === conceptId).map((r) => toVerifyFact(r, units, new Map(), l).core);
      check("a definition line is a core fact for the verifier (its drop earns the Kern its one repair); a member of the named list is none",
        lines.has(lineSet.id) && !lines.has(listSet.id) && core(se.id, lines).join() === "true,true" && core(sm.id, lines).join() === "false,false"
        && core(se.id).join() === "false,false", { lines: [...lines], se: core(se.id, lines), sm: core(sm.id, lines) });
    }
  } finally {
    await prisma.$disconnect();
    w.close();
  }
  finish("test-team-upload-p9g.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
