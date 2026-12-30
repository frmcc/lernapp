// @suite teamupload
/**
 * [owner, 2026-10-19] A verify call that times out is verified again in halves — a file of `npm run test:teamupload` (the
 * harness: tests/team-upload-harness.ts; the builder and first-question splits: tests/test-team-upload-split.ts). At high
 * effort the Abo's flash now and then thinks past any deadline: the Entwicklungspsychologie preview's verify:settle:0 (12
 * claims, 3 pages) timed out three times in a row at 20 min while its siblings served. Statistics only (root rule 12).
 *
 * Pinned:
 *   §1 `splitsOnTimeout` on verify calls: a batch of ≥ 2 real claims under its `verifyKey` (a repair's too), a half of ≥ 2
 *      and every half's half (`verifyHalfKey`) fail at their first timeout — a one-claim batch or half, a `:r1`, a canary
 *      re-run, a recheck and a third split never; the halves sit in group verify on the upload template.
 *   §2 `team-knowledge-verifies.ts › verifyHalves` through the verifier's `onFailed` on a database: two halves in page order
 *      (⌈n/2⌉ first), each with a batch's canaries for its size, its claims' units and pages, the batch's tier, group,
 *      class and priority, two attempts, the same twice; a half splits once more, a half's half and a batch failed for
 *      another reason or left with one claim to verify keep their facts unverified as before (`verify_failed`).
 *   §3 a whole upload whose verify calls time out while they hold a stuck claim: batch, half and quarter each fail at their
 *      first attempt, a claim alone in its half after its second — three deadlines for each stuck claim, as before —, the
 *      other claims are verified, c2 waits for them all.
 */
// SECTIONS (grep "    // §"):
//   §1 which verify call splits · §2 the verify halves on a database · §3 an upload whose verify call times out
import type { NewTask, ReduceContext, RunRecord, TaskRecord, TeamGenerate } from "../src/lib/concepts/concept-team-types";
import type { VerifierTaskInput } from "../src/lib/concepts/concept-verify";
import { BUILD_NOTHING, BUILD_TWO, ManualClock, T0, U_SD, U_VAR, check, finish, openWorld, readerReply } from "./team-upload-harness";
import { storedWorlds } from "./team-upload-p9h-fixtures";

async function main() {
  const w = await openWorld("team-upload-verify-split");
  const { prisma, mkUser, model, upload } = w;
  try {
    const { GROUP, groupClosureViolations, repairKey, splitsOnTimeout, verifyHalfKey, verifyKey } = await import("../src/lib/concepts/concept-team-dag");
    const { templateShape } = await import("../src/lib/concepts/concept-team-shapes");
    const { TEAM_TASK_ERRORS } = await import("../src/lib/concepts/concept-team-policy");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");

    // §1 which verify call splits
    console.log("which verify call fails at its first timeout to be verified again in halves");
    {
      const claims = (n: number, canaries = 1) => [...Array.from({ length: n }, (_, i) => ({ key: `C${i + 1}`, factId: `f${i}` })), ...Array.from({ length: canaries }, (_, i) => ({ key: `C${n + i + 1}`, canary: {} }))];
      const vt = (key: string, n: number, o: Record<string, unknown> = {}) => ({ role: "verifier", key, input: { tier: "flash", rerun: false, mode: "build", claims: claims(n), unitIds: [], pages: [], ...o } });
      const half = verifyHalfKey("verify:settle:0", 1);
      check("a batch or half of two or more real claims (a repair's too) and every half's half split", splitsOnTimeout(vt("verify:settle:0", 2)) && splitsOnTimeout(vt(verifyKey(repairKey("u1"), 3), 15))
        && half === "verify:settle:0:h1" && splitsOnTimeout(vt(half, 2)) && splitsOnTimeout(vt(verifyHalfKey(verifyHalfKey("verify:settle:0", 0), 1), 1)));
      check("a one-claim batch or half, a :r1, a canary re-run, a recheck, a third split and a builder never",
        !splitsOnTimeout(vt("verify:settle:0", 1)) && !splitsOnTimeout(vt(half, 1)) && !splitsOnTimeout(vt("verify:settle:0:r1", 4)) && !splitsOnTimeout(vt("verify:settle:0:rerun", 4, { rerun: true }))
        && !splitsOnTimeout(vt("verify:recheck:2026-10-19", 4, { rerun: true, mode: "recheck" })) && !splitsOnTimeout(vt("verify:settle:0:h0:h1:h0", 2))
        && !splitsOnTimeout({ ...vt("verify:settle:0", 4), role: "builder" }));
      const shape = templateShape("upload"), vr = verifyKey(repairKey("unit2"), 0);
      check("the upload template: a repair's timed-out batch's halves in group verify, group closure kept",
        [0, 1].every((h) => shape.some((n) => n.key === verifyHalfKey(vr, h as 0 | 1) && n.groupKey === GROUP.verify && n.createdBy === vr)) && groupClosureViolations(shape).length === 0);
    }

    // §2 the verify halves on a database
    console.log("a verify batch that timed out is verified again in halves; a half's half or another failure keeps its facts unverified");
    {
      const u = await mkUser();
      const { world } = await storedWorlds(w, u);
      type Out = { followUps: NewTask<VerifierTaskInput>[]; warnings: string[] };
      const verifier = TEAM_ROLE_MODULES.verifier as unknown as { onFailed: (ctx: ReduceContext, task: TaskRecord<VerifierTaskInput>) => Promise<Out> };
      const { verifyBatches } = await import("../src/lib/team/team-knowledge-verifies");
      const { uploadState } = await import("../src/lib/team/team-code-roles");
      const { batchCanaries } = await import("../src/lib/concepts/concept-verify");
      const run = (UP: string): RunRecord => ({
        id: UP, userId: u, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
        callCap: 40, callCount: 12, input: { uploadId: UP, kernCap: 3, t1Cap: 10, t2Cap: 5, canaries: true },
      }) as unknown as RunRecord;
      const ctxOf = (UP: string, taskId: string): ReduceContext => ({ userId: u, language: "german", now: new Date(T0), run: run(UP), served: null, taskId, warn: () => {} });
      const stored = async (UP: string, t: NewTask<VerifierTaskInput>, error: string): Promise<TaskRecord<VerifierTaskInput>> => {
        const row = await prisma.conceptTask.create({ data: {
          runId: UP, userId: u, key: t.key, role: "verifier", tier: t.tier ?? null, groupKey: t.groupKey ?? null, priorityClass: t.priorityClass, priority: t.priority ?? 0, status: "failed",
          deps: "[]", attempts: 1, maxAttempts: t.maxAttempts ?? 3, error, input: JSON.stringify(t.input),
        } });
        return {
          id: row.id, runId: UP, userId: u, key: t.key, role: "verifier", tier: t.tier ?? null, groupKey: t.groupKey ?? null, priorityClass: t.priorityClass, priority: t.priority ?? 0,
          status: "failed", deps: [], attempts: 1, maxAttempts: t.maxAttempts ?? 3, calls: 1, parkCount: 0, input: t.input, output: null, parsed: null, reducedAt: null, laneId: null,
          avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
        } as TaskRecord<VerifierTaskInput>;
      };
      const real = (t: NewTask<VerifierTaskInput>) => t.input.claims.flatMap((c) => (c.factId ? [c.factId] : [])).sort();
      const ids = (rows: readonly { id: string }[]) => rows.map((x) => x.id).sort().join();
      const anchored = { status: "anchored" };
      // Five anchored facts on p1–p3 (the worlds' statistics pages), one batch with its canaries, as the settle plans it.
      const up = await world("up-vsplit");
      const varianz = await up.unit("Varianz", "Definition", 1), ttest = await up.unit("t-Test", "Method", 2), ki = await up.unit("Konfidenzintervall", "Construct", 3);
      const f = [
        await up.fact(varianz.id, 1, "Varianz", "wächst mit der Streuung der Werte", "Die Varianz wächst mit der Streuung der Werte.", anchored),
        await up.fact(ttest.id, 2, "t-Test", "prüft, ob sich zwei Mittelwerte unterscheiden", "Der t-Test prüft, ob sich zwei Mittelwerte unterscheiden.", anchored),
        await up.fact(ttest.id, 2, "t-Test", "dient dem Vergleich zweier Gruppen", "Er dient dem Vergleich zweier Gruppen.", { ...anchored, ...up.property }),
        await up.fact(ki.id, 3, "Konfidenzintervall", "wird mit wachsendem n schmaler", "Das Konfidenzintervall wird mit wachsendem n schmaler.", { ...anchored, ...up.property }),
        await up.fact(ki.id, 3, "Standardabweichung", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.", anchored),
      ];
      const [batch] = verifyBatches(ctxOf("up-vsplit", "settle"), await uploadState(u, run("up-vsplit")), "settle", [], { base: 70 });
      const task = await stored("up-vsplit", batch, TEAM_TASK_ERRORS.timeout);
      const out = await verifier.onFailed(ctxOf("up-vsplit", task.id), task);
      const [h0, h1] = out.followUps;
      const pagesOf = (t: NewTask<VerifierTaskInput> | undefined) => t?.input.pages.map((p) => p.page).join() ?? "";
      check("timed out: two halves in page order, the first ⌈5/2⌉ = 3 real claims, together the batch's",
        out.followUps.length === 2 && h0.key === "verify:settle:0:h0" && h1.key === "verify:settle:0:h1" && real(h0).join() === ids(f.slice(0, 3))
        && real(h1).join() === ids(f.slice(3)) && [...real(h0), ...real(h1)].sort().join() === real(batch).join()
        && out.warnings.some((x) => x === "verify:settle:0 timed out — its claims are verified again in halves"), { keys: out.followUps.map((t) => t.key), warnings: out.warnings });
      check("…each with a batch's canaries for its size, its claims' units and pages, the batch's tier, group, class and priority, two attempts",
        out.followUps.every((t) => t.input.claims.filter((c) => c.canary).length === batchCanaries(real(t).length) && t.input.mode === "build" && t.input.rerun === false
          && t.tier === batch.tier && t.input.tier === batch.input.tier && t.groupKey === GROUP.verify && t.priorityClass === batch.priorityClass && t.priority === batch.priority && t.maxAttempts === 2)
        && h0.input.unitIds.sort().join() === [varianz.id, ttest.id].sort().join() && h1.input.unitIds.join() === ki.id && pagesOf(h0).startsWith("1,2") && pagesOf(h1).includes("3"),
        out.followUps.map((t) => ({ key: t.key, claims: t.input.claims, units: t.input.unitIds, pages: pagesOf(t), tier: t.tier, cls: t.priorityClass, pr: t.priority, max: t.maxAttempts })));
      const again = await verifier.onFailed(ctxOf("up-vsplit", task.id), task);
      const notes = (await prisma.conceptFact.findMany({ where: { id: { in: f.map((x) => x.id) } }, select: { status: true, note: true } }));
      check("…the same halves twice (keys, claims, canaries), and no fact marked verify_failed",
        JSON.stringify(again.followUps) === JSON.stringify(out.followUps) && notes.every((n) => n.status === "anchored" && n.note !== "verify_failed"), notes);
      const halfOut = await verifier.onFailed(ctxOf("up-vsplit", "h0"), await stored("up-vsplit", h0, TEAM_TASK_ERRORS.timeout));
      check("a half that timed out splits once more: 2 + 1 of its 3 claims",
        halfOut.followUps.map((t) => `${t.key}=${real(t).length}`).join() === "verify:settle:0:h0:h0=2,verify:settle:0:h0:h1=1" && halfOut.followUps.every((t) => t.maxAttempts === 2), halfOut.followUps.map((t) => t.key));
      const quarter = halfOut.followUps[0];
      const qOut = await verifier.onFailed(ctxOf("up-vsplit", "q"), await stored("up-vsplit", quarter, TEAM_TASK_ERRORS.timeout));
      const qFacts = await prisma.conceptFact.findMany({ where: { id: { in: real(quarter) } }, select: { status: true, note: true } });
      check("a half's half that timed out never splits: its facts stay unverified (verify_failed) as before",
        qOut.followUps.length === 0 && qFacts.length === 2 && qFacts.every((x) => x.status === "anchored" && x.note === "verify_failed")
        && qOut.warnings.some((x) => x === "verify:settle:0:h0:h0 failed: 2 fact(s) stay unverified"), { qOut, qFacts });

      const other = await world("up-vsplit-other");
      const sd = await other.unit("Standardabweichung", "Definition", 3), med = await other.unit("Median", "Definition", 5);
      const g = [
        await other.fact(sd.id, 3, "Standardabweichung", "die Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.", anchored),
        await other.fact(med.id, 5, "Median", "teilt die geordnete Reihe in zwei Hälften", "Der Median teilt die geordnete Reihe in zwei Hälften.", anchored),
      ];
      const [pair] = verifyBatches(ctxOf("up-vsplit-other", "settle"), await uploadState(u, run("up-vsplit-other")), "settle", [], { base: 70 });
      const lost = await verifier.onFailed(ctxOf("up-vsplit-other", "t"), await stored("up-vsplit-other", pair, TEAM_TASK_ERRORS.transient));
      await prisma.conceptFact.updateMany({ where: { id: { in: g.map((x) => x.id) } }, data: { note: null } });
      await prisma.conceptFact.update({ where: { id: g[1].id }, data: { status: "dropped" } });
      const one = await verifier.onFailed(ctxOf("up-vsplit-other", "o"), await stored("up-vsplit-other", { ...pair, key: verifyKey("settle", 1) }, TEAM_TASK_ERRORS.timeout));
      const left = await prisma.conceptFact.findUniqueOrThrow({ where: { id: g[0].id }, select: { status: true, note: true } });
      check("failed for another reason, or timed out with one claim left to verify: no halves, its facts unverified as before",
        lost.followUps.length === 0 && lost.warnings.some((x) => x === "verify:settle:0 failed: 2 fact(s) stay unverified") && one.followUps.length === 0
        && left.status === "anchored" && left.note === "verify_failed", { lost: lost.followUps.length, one: one.followUps.map((t) => t.key), left });
    }

    // §3 an upload whose verify call times out
    console.log("an upload whose verify calls time out while they hold a stuck claim: three deadlines for each, the rest is verified");
    {
      const { ROLE_STATIC } = await import("../src/lib/concepts/concept-team-contract");
      // Every verify call holding a claim `stuck` names thinks past the deadline; every other call is answered. Its own
      // hour: the login's background budget counts every call of the file.
      const stuckUpload = async (stuck: RegExp, hours: number) => {
        const k = await mkUser();
        const c = new ManualClock(T0 + hours * 3_600_000);
        const m = model(c, { "reader:#1": readerReply(4, [U_VAR, U_SD]), "builder:#1": BUILD_TWO, "builder:default": BUILD_NOTHING }, { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 5_000 });
        const deadlines = new Map<string, number>();
        const gen: TeamGenerate = async (call) => {
          const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
          const held = call.stepLabel === ROLE_STATIC.verifier.meterLabel ? text.split("<<<CLAIM>>>").slice(1).flatMap((b) => stuck.exec(b)?.[1] ?? []) : [];
          if (!held.length) return m.gen(call);
          for (const h of held) deadlines.set(h, (deadlines.get(h) ?? 0) + 1);
          await c.sleep(10_000);
          throw new Error("Antigravity CLI timed out after 20 min");
        };
        const r = await upload(k, c, gen);
        const tasks = await prisma.conceptTask.findMany({ where: { userId: k, runId: r.jobId, role: "verifier" }, orderBy: { createdAt: "asc" } });
        const facts = await prisma.conceptFact.findMany({ where: { userId: k, status: { notIn: ["dropped"] } }, select: { value: true, status: true, note: true } });
        const c2 = await prisma.conceptTask.findFirst({ where: { userId: k, runId: r.jobId, key: "c2" } });
        const row = (key: string) => tasks.find((t) => t.key === key);
        return {
          deadlines: [...deadlines.values()].join(), row, facts, verified: facts.filter((x) => x.status === "verified").length,
          failed: (key: string, attempts: number) => row(key)?.status === "failed" && row(key)?.attempts === attempts && row(key)?.error === TEAM_TASK_ERRORS.timeout,
          unverified: (re: RegExp) => facts.filter((x) => re.test(x.value) && x.status === "anchored" && x.note === "verify_failed").length,
          c2After: !!c2?.finishedAt && tasks.every((t) => !!t.finishedAt && t.finishedAt <= (c2.finishedAt as Date)),
          dump: tasks.map((t) => [t.key, t.status, t.attempts, t.calls, JSON.parse(t.input).claims.length]),
        };
      };
      // The Varianz definition (p2, first in page order): batch, :h0 and :h0:h0 hold it.
      const one = await stuckUpload(/CLAIM: [^\n]*(quadrierte)/, 0);
      check("batch, half and quarter holding the stuck claim each failed at their first attempt — three deadlines for it, no fourth call",
        one.deadlines === "3" && one.failed("verify:settle:0", 1) && one.failed("verify:settle:0:h0", 1) && one.failed("verify:settle:0:h0:h0", 1) && !one.dump.some((t) => /:h0:h0:h/.test(String(t[0]))), one.dump);
      check("…its two siblings were verified in their own calls, the stuck one stays unverified, and c2 ran after every verify",
        ["verify:settle:0:h1", "verify:settle:0:h0:h1"].every((key) => one.row(key)?.status === "done" && one.row(key)?.calls === 1)
        && one.verified === 2 && one.unverified(/quadrierte/) === 1 && one.c2After, one.facts);
      // Both Standardabweichung claims (p3): one rides with Varianz in :h0, the other stands alone in :h1.
      const two = await stuckUpload(/CLAIM: [^\n]*(Wurzel|Einheit)/, 2);
      check("a claim alone in its half keeps its second attempt there: both stuck claims meet three deadlines, no more",
        two.deadlines === "3,3" && two.failed("verify:settle:0", 1) && two.failed("verify:settle:0:h0", 1) && two.failed("verify:settle:0:h0:h1", 1) && two.failed("verify:settle:0:h1", 2), two.dump);
      check("…the Varianz definition verified in its own call, both stuck claims unverified, c2 after every verify",
        two.row("verify:settle:0:h0:h0")?.status === "done" && two.verified === 1 && two.unverified(/Wurzel|Einheit/) === 2 && two.c2After, two.facts);
    }
  } finally {
    w.close();
  }
  finish("verify-split");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
