// @suite teamqueue
// Konzept-Lernen team engine — what a run's calls spent (`concept-team-tokens.ts`) and how the run
// views carry it, on a throwaway SQLite (no model call). Second file of `npm run test:teamqueue`.
/*
 * DB-backed like tests/test-team-queue.ts (`prisma db push` into a temp dir, no dotenv, no
 * Turso); every instant is passed in, never the wall clock; statistics fixtures only. P6b
 * (real-run finding 5): tokens per role and tier and per run, the build budget by run kind and
 * by the text pages the run recorded, and the warning on the progress, build-view and done lines
 * — never a stop.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-tokens-test-"));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const q = await import("../src/lib/concepts/concept-team-queue");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const dag = await import("../src/lib/concepts/concept-team-dag");
    const view = await import("../src/lib/concepts/concept-team-view");
    const tok = await import("../src/lib/concepts/concept-team-tokens");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");

    const t0 = new Date("2026-10-12T08:00:00Z"); // Monday 10:00 CEST
    const row = (runId: string, key: string) => prisma.conceptTask.findUniqueOrThrow({ where: { runId_key: { runId, key } } });
    const st = async (runId: string, key: string) => (await row(runId, key)).status;
    const upd = (id: string, data: Record<string, unknown>) => prisma.conceptTask.update({ where: { id }, data });
    const runRow = (id: string) => prisma.conceptRun.findUniqueOrThrow({ where: { id } });
    type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
    const task = (key: string, role: NewTask["role"], extra: Partial<NewTask> = {}): NewTask => ({ key, role, priorityClass: 2, input: {}, ...extra });
    const upload = async (userId: string, jobId: string, pageCount: number, extra = {}) => {
      await prisma.backgroundJob.create({ data: { id: jobId, userId, type: "concept_team_upload", status: "processing", subjectMain: "Statistik II" } });
      return runs.createRun({ userId, kind: "upload", jobId, textPages: pageCount, ...extra }, dag.uploadStart({ uploadId: jobId, sources: [{ sourceId: "s", pageCount }] }), t0);
    };

    console.log("§1 tokens per role, per run, and the lecture budget");
    const dora = await prisma.user.create({ data: { email: "dora@example.test" } });
    const g = await runs.createRun({ userId: dora.id, kind: "grade", periodKey: "runde:r1" }, [], t0);
    const gv = await view.teamRunView(g.run.id, { language: "english", now: t0 });

    // P6b (real-run finding 5): tokens per role and tier and per run; a lecture's build over
    // CONCEPT_POLICY.team.lectureOutputTokenBudget warns, never stops. Per-call numbers from the
    // EoAI26-02 preview (reader, pro and flash builders, flash and pro verifiers). Since P9b the
    // verifier's own tier is pro (KNOWLEDGE_PRO_TIERS): its flash calls carry the tier as an override.
    const erin = await prisma.user.create({ data: { email: "erin@example.test" } });
    const tk = await upload(erin.id, "job-tk", 5, { label: "VL 4 Streuung" });
    const TK = tk.run.id;
    const flash = { tier: "flash" as const };
    await q.enqueueTasks(tk.run, [
      task("build:theory:0", "builder"), task("build:construct:0", "builder", flash),
      task("verify:a", "verifier", flash), task("verify:b", "verifier"), task("verify:c", "verifier", flash), task("verify:d", "verifier", flash),
    ], t0);
    const spend: [string, number, number | null, number | null][] = [
      ["reader:0", 1, 48_551, 15_167], ["build:theory:0", 1, 18_601, 14_509], ["build:construct:0", 1, 21_168, 64_126],
      ["verify:a", 1, 16_487, 60_835], ["verify:b", 1, 15_760, 2_073], ["verify:c", 0, null, null], ["verify:d", 1, null, null],
    ];
    for (const [key, calls, input, output] of spend) await upd((await row(TK, key)).id, { calls, inputTokens: input, outputTokens: output });
    const tv = await view.teamRunView(TK, { userId: erin.id, admin: true, language: "german", now: t0 });
    const roleLine = tv?.tokens.byRole.map((r) => `${r.role}/${r.tier}:${r.calls}:${r.input}:${r.output}`).join(" ");
    check("tokens per role at the tier each task ran (its override, else the role's), roles in order and pro first; code steps and call-less tasks left out",
      roleLine === "reader/pro:1:48551:15167 builder/pro:1:18601:14509 builder/flash:1:21168:64126 verifier/pro:1:15760:2073 verifier/flash:2:16487:60835", roleLine);
    check("…and per run: the sums of every role", tv?.tokens.input === 120_567 && tv.tokens.output === 156_710, JSON.stringify(tv?.tokens));
    check("…an upload carries the lecture budget; within it no flag and no warning", tv?.tokens.budget === CONCEPT_POLICY.team.lectureOutputTokenBudget && !tv.tokens.overBudget && tv.message === "Karten werden gebaut … 0/7", tv?.message);
    const adm = (key: string) => tv?.tasks?.find((t) => t.key === key);
    check("…the admin sees each task's tier and tokens (a code step: no tier)",
      adm("build:construct:0")?.tier === "flash" && adm("build:construct:0")?.outputTokens === 64_126 && adm("verify:c")?.tier === "flash" && adm("verify:c")?.outputTokens === null && adm("c1")?.tier === null);
    check("…a grade run has no lecture budget", gv?.tokens.budget === null && gv.tokens.overBudget === false);
    await upd((await row(TK, "verify:c")).id, { calls: 1, inputTokens: 15_000, outputTokens: 1_100_000 });
    const over = await view.teamRunView(TK, { language: "german", now: t0 });
    check("over 1.2M output tokens: flagged and the progress line warns — the run is not stopped",
      over?.tokens.overBudget === true && over.tokens.output === 1_256_710 && over.message === "Karten werden gebaut … 0/7 · Ausgabe-Tokens über dem Budget: 1,26 Mio. von 1,2 Mio." &&
      (await runRow(TK)).status === "queued" && (await st(TK, "verify:d")) === "queued", over?.message);
    const tkLec = await prisma.conceptLecture.create({ data: { userId: erin.id, uploadId: "job-tk", subjectMain: "Statistik II", title: "Streuungsmaße", lane: "team" } });
    const tlb = await view.lectureBuildView(tkLec.id, { userId: erin.id, language: "english", now: t0 });
    check("the lecture's build view carries its run's tokens and warns",
      tlb?.tokens.output === 1_256_710 && tlb.tokens.overBudget && tlb.tokens.byRole.length === 5 && tlb.message === "Building cards … 0/7 · output tokens over budget: 1.26M of 1.2M", tlb?.message ?? undefined);
    for (const t of await prisma.conceptTask.findMany({ where: { runId: TK } })) await upd(t.id, { status: "done", finishedAt: t0 });
    const settled = await runs.settleRun(TK, t0);
    const doneView = await view.teamRunView(TK, { language: "english", now: t0 });
    check("…the done line (the settle push's too) ends with the warning; the run closes done",
      settled === "done" && doneView?.message === "0 facts verified · 0 questions ready · output tokens over budget: 1.26M of 1.2M" &&
      view.buildCountsLine(doneView.counts, "german", doneView.tokens) === "0 Fakten belegt · 0 Fragen bereit · Ausgabe-Tokens über dem Budget: 1,26 Mio. von 1,2 Mio.", doneView?.message);
    const pushTokens = (await tok.runTokens([{ id: TK, kind: "upload" }, { id: g.run.id, kind: "grade" }]));
    check("runTokens (the settle push's read): the same sums by run id", pushTokens.get(TK)?.output === 1_256_710 && pushTokens.get(TK)?.overBudget === true && pushTokens.get(g.run.id)?.budget === null);
    const rows = [{ role: "builder", tier: "flash", calls: 1, inputTokens: 20_000, outputTokens: 768_000 }, { role: "barrier", tier: null, calls: 0, inputTokens: null, outputTokens: null }];
    const low = { ...CONCEPT_POLICY.team, lectureOutputTokenBudget: 500_000, outputTokensPerTextPage: 5_000 };
    check("budget by kind: upload and import only; 0 = no warning; a varied budget formats in thousands",
      tok.runTokensOf(rows, { kind: "import" }).budget === 1_200_000 && tok.runTokensOf(rows, { kind: "sheet", textPages: 90 }).budget === null && tok.runTokensOf(rows, { kind: "night" }).budget === null &&
      tok.runTokensOf(rows, { kind: "upload", textPages: 98 }, { ...CONCEPT_POLICY.team, lectureOutputTokenBudget: 0 }).overBudget === false &&
      tok.tokenWarningText(tok.runTokensOf(rows, { kind: "upload" }, low), "german") === "Ausgabe-Tokens über dem Budget: 768 Tsd. von 500 Tsd." &&
      tok.tokenWarningText(tok.runTokensOf(rows, { kind: "upload" }, low), "english") === "output tokens over budget: 768k of 500k" &&
      tok.tokenWarningText(tok.runTokensOf(rows, { kind: "upload" }), "german") === null);
    // P6b review: the budget scales with the text pages the run recorded, like its call cap — an
    // upload of two 49-slide decks (≈ 1.54M at the measured ≈ 15.7k a slide) stays quiet.
    const per = CONCEPT_POLICY.team.outputTokensPerTextPage;
    check("budget by text pages: the floor up to 50 pages, then the per-page rate; unknown pages → the floor",
      tok.tokenBudgetOf({ kind: "upload", textPages: 49 }) === 1_200_000 && tok.tokenBudgetOf({ kind: "upload", textPages: 98 }) === 98 * per
      && tok.tokenBudgetOf({ kind: "import", textPages: null }) === 1_200_000 && per === 24_000
      && tok.runTextPages(JSON.stringify({ textPages: 98, tasks: {} })) === 98 && tok.runTextPages("{}") === null && tok.runTextPages("kaputt") === null);
    const twoDecks = await upload(erin.id, "job-two", 98, { label: "VL 5 + 6" });
    await q.enqueueTasks(twoDecks.run, [task("build:theory:0", "builder", { tier: "flash" })], t0);
    await upd((await row(twoDecks.run.id, "build:theory:0")).id, { calls: 1, inputTokens: 40_000, outputTokens: 1_540_000 });
    const twoView = await view.teamRunView(twoDecks.run.id, { language: "german", now: t0 });
    const twoPush = (await tok.runTokens([{ id: twoDecks.run.id, kind: "upload", summary: (await runRow(twoDecks.run.id)).summary }])).get(twoDecks.run.id);
    check("…createRun records the pages in the run's summary; a two-deck upload's 1.54M is within its 2.35M (view and push agree)",
      JSON.parse((await runRow(twoDecks.run.id)).summary).textPages === 98 && twoView?.tokens.budget === 2_352_000 && twoView.tokens.overBudget === false
      && !twoView.message.includes("Budget") && twoPush?.budget === 2_352_000 && twoPush.overBudget === false, JSON.stringify(twoView?.tokens));

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} teamtokens check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll team token checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
