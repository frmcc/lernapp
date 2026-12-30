// @suite conceptattachdb
/**
 * Kontrollfragen and seminar slides attached to a team upload, part 7 — the mapping's two passes on the database (owner B1,
 * 2026-10-27), run with `npm run test:conceptattachdb`. A throwaway SQLite through `prisma db push`, no dotenv, no Turso,
 * no model call: the REAL drain, executor, attach IO and reducer where a drain runs, the reducer itself where a race is
 * staged; statistics only (root rule 12).
 *   §17 through the drain: exactly two attach_reader calls, the UNION of both (a concept only pass 2 found is in front);
 *       one pass failing for good — the other's mapping acts alone, status ready.
 *   §18 the races: the first pass to land stores its mapping, never the focus (a focus written meanwhile takes its
 *       foreground, never its background), the second completes and writes it; a sibling that fails after or before the
 *       first lands never leaves the focus unwritten; a pass stopped without a word (no open task left) counts as
 *       settled — complete for the plan, ready in the view, written by the night.
 */
import { MOD, check, drive, failures, openDb, world } from "./concept-attach-db-harness";
import { ManualClock } from "./team-upload-harness";
import type { ReduceContext, TaskRecord, TeamGenerate } from "../src/lib/concepts/concept-team-types";

const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");
const js = (x: unknown) => JSON.stringify(x);
const Q1 = "Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz.";
const Q2 = "Wie groß ist die mittlere quadrierte Abweichung der Noten 1, 2 und 3?";
const SHEET = [{ page: 1, title: "", textless: false, tableText: "", text: `Kontrollfragen Statistik II\n1. ${Q1}\n2. ${Q2}` }];
/** A reply naming its units by name (resolved to the call's own U handles: pass 2 numbers them in reverse). */
const replyOf = (q2Units: string) => [
  B("QUESTION", "NO: 1", "PAGE: 1", `QUESTION: ${Q1}`, "MARKER: -", "SOLUTION_PAGE: -", "SLIDES: D2", "UNITS: {{^@· Skalenniveaus ·}}"),
  B("QUESTION", "NO: 2", "PAGE: 1", `QUESTION: ${Q2}`, "MARKER: -", "SOLUTION_PAGE: -", "SLIDES: -", `UNITS: ${q2Units}`),
  B("SUMMARY", "QUESTIONS: 2", "PARTS: 0", "STATEMENTS: 0", "EXTRAS: 0"),
].join("\n");

async function main() {
  const db = await openDb("concept-attach-db-7");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-7.ts: the mapping's two passes): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  for (const k of ["GCS_BUCKET_NAME", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
  const store = await import("../src/lib/concepts/concept-attach-store");
  const { ATTACH_PASS_KEYS, mappingOf } = await import("../src/lib/concepts/concept-attach");
  const { applyFocus, readFocusInputs, reconcileFocus } = await import("../src/lib/concepts/concept-focus-store");
  const { focusPlan } = await import("../src/lib/concepts/concept-focus-plan");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  const { readRun } = await import("../src/lib/concepts/concept-team-runs");
  const { parseAttachReply } = await import("../src/lib/quiz/team-attach-io");
  const mod = TEAM_ROLE_MODULES.attach_reader;
  let n = 0;

  /** One account: a lecture with its slides, Skalenniveaus (p2), Median (p3), Varianz (p4), each a spaced T2 fact row. */
  async function scene(tag: string) {
    const w = await world(prisma, tag);
    const { T, at, date, userId } = w;
    const L1 = await w.lecture(T - 14, "Messen und Skalenniveaus");
    const src = await prisma.conceptSource.create({
      data: { userId, uploadId: L1.uploadId, ordinal: 1, name: "VL2.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 4, semester: MOD.semester, subjectMain: MOD.subjectMain, sha256: `sha-${tag}` },
    });
    const SLIDE = ["Messen und Skalenniveaus", "Die fünf Skalenniveaus: Nominal, Ordinal, Intervall, Verhältnis und Absolut.",
      "Der Median teilt die geordneten Werte in zwei Hälften.", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."];
    await prisma.conceptSourcePage.createMany({ data: SLIDE.map((text, i) => ({ sourceId: src.id, userId, page: i + 1, title: i ? "" : text, text })) });
    const spaced = (day: number) => ({ tier: "T2", stability: 6, reps: 3, lastReviewAt: at(T - 3), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(day), nextReviewDate: date(day) });
    const rows: Record<string, string> = {};
    const ids: Record<string, string> = {};
    for (const [name, p] of [["Skalenniveaus", 2], ["Median", 3], ["Varianz", 4]] as const) {
      const c = await w.concept(L1.id, name, { pageFrom: p });
      const f = await w.fact(c, "T2", { sourceId: src.id, page: p });
      ids[name] = c.id;
      rows[name] = (await w.row(c, f.id, spaced(T + p))).id;
    }
    const clock = new ManualClock(at(T, 9).getTime());
    const now = () => new Date(clock.now());
    const made = await store.createAttachment({
      userId, uploadId: L1.uploadId, semester: MOD.semester, subjectMain: MOD.subjectMain, kind: "kontrollfragen", name: "Kontrollfragen.pdf",
      format: "pdf", sha256: `sha-k-${++n}`, uniDid: null, pages: SHEET, pageCount: 1, language: "german",
    }, now());
    if (!made.ok) throw new Error("attach");
    const drainOpts = {
      registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
      modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
    };
    const drain = (gen: TeamGenerate) => drive(runDrainSlice(userId, clock, gen, drainOpts), clock);
    const focusOf = async () => Object.fromEntries(await Promise.all(Object.entries(rows).map(async ([name, id]) => {
      const r = await prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
      return [name, `${r.focus || "-"}:${r.sweepOnly ? "sweep" : "spaced"}`];
    })));
    const versions = async () => js((await prisma.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } })).map((r) => [r.id, r.version]));
    const attachment = () => prisma.conceptAttachment.findUniqueOrThrow({ where: { id: made.id } });
    const tasks = () => prisma.conceptTask.findMany({ where: { runId: made.runId }, orderBy: { key: "asc" } });
    const status = async () => store.attachStatusOf(await attachment(), await prisma.conceptRun.findUniqueOrThrow({ where: { id: made.runId } }));
    // a staged race: the reducer itself, on a task whose call composed this keyMap (the handles of pass 1)
    const keyMap = { U1: ids.Skalenniveaus, U2: ids.Median, U3: ids.Varianz, D1: `${src.id}|1`, D2: `${src.id}|2`, D3: `${src.id}|3`, D4: `${src.id}|4` };
    const reduce = async (pass: 1 | 2, raw: string) => {
      const t = (await tasks())[pass - 1];
      await prisma.conceptTask.update({ where: { id: t.id }, data: { keyMap: JSON.stringify(keyMap), status: "reducing" } });
      const runRec = await readRun(made.runId);
      if (!runRec) throw new Error("run");
      const ctx: ReduceContext = { userId, language: "german", now: now(), run: runRec, served: null, taskId: t.id, warn: () => {} };
      const out = await mod.reduce(ctx, { ...t, input: JSON.parse(t.input), deps: [], parsed: null, reducedAt: null } as unknown as TaskRecord, parseAttachReply(raw).value);
      await prisma.conceptTask.update({ where: { id: t.id }, data: { status: "done" } });
      return out;
    };
    const fail = async (pass: 1 | 2) => {
      const t = (await tasks())[pass - 1];
      await prisma.conceptTask.update({ where: { id: t.id }, data: { status: "failed" } });   // finishTask first, then onFailed
      const runRec = await readRun(made.runId);
      if (!runRec || !mod.onFailed) throw new Error("run");
      const ctx: ReduceContext = { userId, language: "german", now: now(), run: runRec, served: null, taskId: t.id, warn: () => {} };
      return mod.onFailed(ctx, { ...t, input: JSON.parse(t.input), deps: [], parsed: null, reducedAt: null } as unknown as TaskRecord);
    };
    return { userId, made, drain, focusOf, versions, attachment, tasks, status, reduce, fail, now, ids };
  }
  const FULL = replyOf("U3"), MISS = replyOf("-");
  const FLIPPED = { Skalenniveaus: "fg:spaced", Median: "bg:sweep", Varianz: "fg:spaced" };

  // §17 through the drain
  console.log("§17 the two passes through the real drain");
  {
    const s = await scene("union");
    const fake = scriptedGenerate({ "attach_reader:#1": replyOf("{{^@· Varianz ·}}"), "attach_reader:#2": replyOf("-") });
    await s.drain(fake);
    const m = mappingOf((await s.attachment()).mapping);
    check("exactly two attach_reader calls, both tasks done; the union stored with both passes settled",
      fake.calls.length === 2 && fake.calls.every((c) => c.role === "attach_reader") && (await s.tasks()).every((t) => t.status === "done") && js(m?.passes) === js([1, 2]) &&
      js(m?.questions.map((q) => q.units)) === js([[s.ids.Skalenniveaus], [s.ids.Varianz]]), { calls: fake.calls.map((c) => c.key), m });
    check("what only one pass found (Varianz) is in front, the rest behind; status ready",
      js(await s.focusOf()) === js(FLIPPED) && (await s.status()) === "ready", await s.focusOf());

    const f = await scene("onefails");
    const half = scriptedGenerate({ "attach_reader:~U1 · Varianz ·": "!throw payload not CLI-servable (scripted)", "attach_reader:default": replyOf("{{^@· Varianz ·}}") });
    await f.drain(half);
    const run = await prisma.conceptRun.findUniqueOrThrow({ where: { id: f.made.runId } });
    check("one pass failing for good: the other's mapping acts alone — complete, the focus written, status ready, the run degraded",
      js((await f.tasks()).map((t) => t.status)) === js(["done", "failed"]) && js(mappingOf((await f.attachment()).mapping)?.passes) === js([1, 2]) &&
      js(await f.focusOf()) === js(FLIPPED) && (await f.status()) === "ready" && run.status === "degraded" && half.calls.length === 2,
      { tasks: (await f.tasks()).map((t) => [t.key, t.status, t.warnings]), focus: await f.focusOf(), run: run.status, calls: half.calls.map((c) => c.key) });
  }

  // §18 the races
  console.log("§18 the passes' races: the focus once, never unwritten");
  {
    const s = await scene("window");
    const v0 = await s.versions();
    const first = await s.reduce(1, FULL);
    const partial = mappingOf((await s.attachment()).mapping);
    check("the first pass lands while its sibling maps: its mapping stored (pass 1), no row written, status mapping; warned",
      js(partial?.passes) === js([1]) && (await s.versions()) === v0 && (await s.status()) === "mapping" && first.warnings.some((x) => x.includes("the focus waits")) &&
      first.commits?.swept === 0, { partial, first });
    const inputs = await readFocusInputs(s.userId, MOD);
    const plan = focusPlan(inputs);
    check("…the plan reads it partial: its foreground, never its background", inputs.attachments[0]?.partial === true && plan.fg.has(s.ids.Varianz) && plan.bg.size === 0);
    await applyFocus(s.userId, MOD, s.now());
    check("…a focus written meanwhile (the night, another file's switch) marks its foreground and sweeps nothing",
      js(await s.focusOf()) === js({ Skalenniveaus: "fg:spaced", Median: "-:spaced", Varianz: "fg:spaced" }), await s.focusOf());
    const second = await s.reduce(2, MISS);
    check("the second pass (it missed Varianz) completes the set: the union keeps what the first found, the focus written once, status ready",
      js(mappingOf((await s.attachment()).mapping)?.passes) === js([1, 2]) && js(await s.focusOf()) === js(FLIPPED) && (await s.status()) === "ready" &&
      (second.commits?.swept ?? 0) === 1, { focus: await s.focusOf(), second });

    const after = await scene("failafter");
    await after.reduce(1, FULL);
    const out = await after.fail(2);
    check("the sibling fails AFTER the first landed: its failure completes the set and writes the focus",
      js(mappingOf((await after.attachment()).mapping)?.passes) === js([1, 2]) && js(await after.focusOf()) === js(FLIPPED) && out.status === "degraded" &&
      out.warnings.some((x) => x.includes("acts alone")) && (await after.status()) === "ready", { out, focus: await after.focusOf() });

    const before = await scene("failbefore");
    const early = await before.fail(2);
    const v1 = await before.versions();
    check("the sibling fails BEFORE any pass landed: nothing stored, nothing changed", (await before.attachment()).mapping === "" && early.warnings.some((x) => x.includes("nothing changed")));
    await before.reduce(1, FULL);
    check("…then the first pass lands: it sees the failed sibling, completes the set, writes the focus",
      js(mappingOf((await before.attachment()).mapping)?.passes) === js([1, 2]) && js(await before.focusOf()) === js(FLIPPED) && (await before.versions()) !== v1);

    const stop = await scene("stopped");
    await stop.reduce(1, FULL);
    const [, open] = await stop.tasks();
    await prisma.conceptTask.update({ where: { id: open.id }, data: { status: "cancelled" } });   // „Stoppen“: no onFailed
    await prisma.conceptRun.update({ where: { id: stop.made.runId }, data: { status: "cancelled" } });
    const stopped = await readFocusInputs(stop.userId, MOD);
    check("a pass stopped without a word (no open task left): the mapping counts as complete — not partial, status ready",
      js(mappingOf((await stop.attachment()).mapping)?.passes) === js([1]) && !stopped.attachments[0]?.partial && (await stop.status()) === "ready" &&
      ATTACH_PASS_KEYS.length === 2);
    await reconcileFocus(stop.userId, stop.now());
    check("…and the night writes its whole focus", js(await stop.focusOf()) === js(FLIPPED), await stop.focusOf());
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
