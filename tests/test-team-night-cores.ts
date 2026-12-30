// @suite teamnight
// Konzept-Lernen team engine — the night serves a Kern no call can write a core for (owner's live data, 2026-11-28), on a real database.
/*
 * DB-backed like tests/test-team-night.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics fixtures (root rule 12). The bug this pins: a Kern whose core form died (its core facts
 * carry „core“ in `unsuitableForms`) and that the upload's sweep never booked kept a core need; each night planned an
 * `author_quick` holding nothing but that core, the composer had nothing to write, and the call failed after its retries
 * with its `:pro` re-run — 8 Kerns, 16 failed tasks a night, up to 23 nights.
 * §1 `team-item-standin.ts › serveOpenCores` + `team-night.ts › planNightModule`: a live card is booked (0 calls); without
 *    one the night asks ONE forward of a core fact (A1) and never the core; a Kern with nothing left to ask gets its line
 *    and no call; a Kern whose core a call can still write keeps its core call.
 * §2 the composer: the old task shape throws „keine Karte mehr zu schreiben“, the new one composes a forward FACT block.
 * §3 later nights: no second forward while one is on its way, at most `CORE_FORWARD_NIGHTS` asks per fact, then the line.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const HOUR = 3_600_000;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-night-cores-test-"));
  const dbUrl = `file:${path.join(dir, "cores.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const N = await import("../src/lib/team/team-night");
    const A = await import("../src/lib/team/team-night-authoring");
    const S = await import("../src/lib/team/team-item-standin");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const Q = await import("../src/lib/concepts/concept-team-queue");
    const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    type Mod = import("../src/lib/concepts/concept-team-types").CodeTaskModule<unknown>;
    type QuickInput = { lectureId: string; factIds: string[]; setIds: string[]; studyIds: string[]; coreIds: string[]; redo?: { ref: string; form: string; from?: string }[] };

    const TUE = dayOfIso("2026-11-10");
    const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const PAGE3 = "Lagemaße\nDer Median ist der Wert in der Mitte der geordneten Daten.\nDer Modus ist der häufigste Wert.\nDie Spannweite ist die Differenz aus Maximum und Minimum.";
    let seq = 0;

    const user = await prisma.user.create({ data: { email: "cores@example.test" } });
    const userId = user.id, uploadId = "up-cores";
    await prisma.appConfig.create({ data: { userId, conceptEngine: "team", language: "german" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId, ...MOD, title: "Lagemaße", lane: "team", buildState: "ready", createdAt: at(TUE - 14) } });
    const source = await prisma.conceptSource.create({ data: { userId, uploadId, ordinal: 0, name: "vl2.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 4, semester: 3, subjectMain: "Statistik II", sha256: "cores" } });
    await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId, page: 3, title: "Lagemaße", text: PAGE3, words: 30 } });
    const kern = (name: string) => prisma.concept.create({
      data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built", kern: true },
    });
    const fact = (conceptId: string, subject: string, value: string, unsuitable: string[] = []) => prisma.conceptFact.create({
      data: { userId, conceptId, lectureId: lecture.id, moduleCode: "M5", sourceId: source.id, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
        subject, relation: "ist", value, keySlot: "subject", text: `${subject} ist ${value}`, anchor: `Der ${subject} ist ${value}`, page: 3, status: "verified", verifiedBy: "flash",
        unsuitableForms: JSON.stringify(unsuitable) },
    });
    /** The Kern's core row, due on the day the nights plan (a core he never answered: its intake). */
    const coreRow = (conceptId: string) => prisma.conceptMemory.create({
      data: { userId, conceptId, lectureId: lecture.id, ...MOD, unitKind: "core", unitId: conceptId, tier: "T1", phase: "new", ladderDueDate: berlinDateOfDay(TUE), nextReviewDate: berlinDateOfDay(TUE) },
    });
    const reverseCard = (conceptId: string, factId: string, label: string) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId, family: "reverse_cue", form: "reverse", lane: "breadth", text: `Wie heißt: ${label}?`, status: "live", dedupeKey: `q:reverse:${factId}:T-up`,
        secret: JSON.stringify({ family: "reverse_cue", key: { label, ownerId: factId, accept: [{ form: label, origin: "key" }], pending: [] } }),
        targets: JSON.stringify({ facts: [factId], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: factId } }) },
    });
    const night = (day: number) => runs.ensureNightRun(userId, isoOfDay(day), at(day, 2), at(day - 1, 22));
    async function planNight(day: number) {
      const run = await night(day), now = at(day - 1, 22);
      const row = await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id, key: "plan_night" } });
      const record = (await runs.readRun(run.id))!;
      const out = await (N.planNightModule as Mod).run({ userId, language: record.language, now, run: record, served: null, taskId: row.id, warn: () => {} }, (await Q.readTask(row.id))!);
      if (out.followUps.length) await Q.enqueueTasks({ id: run.id, userId }, out.followUps, now);
      await prisma.conceptTask.update({ where: { id: row.id }, data: { status: "done", finishedAt: now, reducedAt: now } });
      await Q.refreshReadiness(run.id, now);
      const quick = (await prisma.conceptTask.findMany({ where: { runId: run.id, role: "author_quick" }, orderBy: { createdAt: "asc" } }));
      return { run, out, quick, inputs: quick.map((t) => JSON.parse(t.input) as QuickInput) };
    }
    const coresOf = async (itemId: string) => (JSON.parse((await prisma.conceptItem.findUniqueOrThrow({ where: { id: itemId } })).targets) as { cores: string[] }).cores;

    console.log("§1 the night: its card, else one forward of a core fact, never a core call");
    // (a) the upload's sweep never booked it and a card on a core fact is live
    const ka = await kern("Median");
    await fact(ka.id, "Median", "der Wert in der Mitte der geordneten Daten", ["core"]);
    const fa2 = await fact(ka.id, "Median einer geraden Anzahl", "das Mittel der beiden mittleren Werte");
    await coreRow(ka.id);
    const cardA = await reverseCard(ka.id, fa2.id, "Median einer geraden Anzahl");
    // (b) no card at all, and a forward may ask its core fact
    const kb = await kern("Quartilsabstand");
    const fb1 = await fact(kb.id, "Quartilsabstand", "die Differenz aus drittem und erstem Quartil", ["core"]);
    await coreRow(kb.id);
    // (c) nothing left to ask: its only core fact takes no forward either
    const kc = await kern("Modus");
    await fact(kc.id, "Modus", "der häufigste Wert", ["core", "forward"]);
    await coreRow(kc.id);
    // (d) the control: a call can still write its core
    const kd = await kern("Spannweite");
    await fact(kd.id, "Spannweite", "die Differenz aus Maximum und Minimum");
    await coreRow(kd.id);

    const open = await S.serveOpenCores(userId);
    check("serveOpenCores books the live card of a Kern nothing served (0 calls) and names it", (await coresOf(cardA.id)).includes(ka.id)
      && open.lines.length === 1 && open.lines[0].includes(`(item ${cardA.id}) — no call can write its core`), open.lines);
    check("…and returns the Kerns left without a card with the core facts a forward may ask: (b) one, (c) none; never the Kern a call can still write",
      open.open.length === 2 && open.open.find((o) => o.kernId === kb.id)?.forwardFacts.map((f) => f.id).join() === fb1.id
      && open.open.find((o) => o.kernId === kc.id)?.forwardFacts.length === 0 && !open.open.some((o) => o.kernId === kd.id || o.kernId === ka.id), open.open);
    check("a second pass books nothing again (the booking is live)", (await S.serveOpenCores(userId)).lines.length === 0);

    const n1 = await planNight(TUE + 1);
    const coreCalls = n1.inputs.flatMap((i) => i.coreIds);
    check("plan_night plans no core call for a Kern no call can serve — the task that failed every night is gone", !coreCalls.includes(ka.id) && !coreCalls.includes(kb.id) && !coreCalls.includes(kc.id), n1.inputs);
    const forward = n1.inputs.find((i) => i.factIds.includes(fb1.id));
    check("…(b) gets ONE forward of its core fact in its place: the fact alone, a redo from „core“", !!forward && forward.factIds.length === 1 && forward.coreIds.length === 0
      && forward.redo?.length === 1 && forward.redo[0].ref === fb1.id && forward.redo[0].form === "forward" && forward.redo[0].from === "core" && n1.out.commits?.coreForwards === 1, [forward, n1.out.commits]);
    check("…(c) gets its line and no call", n1.out.commits?.coresOpen === 1
      && n1.out.warnings.some((w) => w.startsWith("Kern core: „Modus“ — no card: no call can write its core and no core fact takes a forward")), n1.out.warnings);
    check("…(d) keeps its core call: a Kern whose core can be written is the night's to write", coreCalls.includes(kd.id), coreCalls);
    check("the night is not degraded by them: plan_night is done", n1.out.status === "done");

    console.log("§2 the composer: the old task had nothing to write, the new one asks a forward");
    const record = (await runs.readRun(n1.run.id))!;
    const ctx = { userId, language: "german" as const, now: at(TUE, 22), run: record, pdf: async () => Buffer.alloc(0), pageTexts: async () => new Map(), formatReminder: false, onlyKeys: null, coalesced: null };
    const quickIO = TEAM_ROLE_MODULES.author_quick;
    const old = { ...(await Q.readTask(n1.quick[0].id))!, key: `qa:${kb.id}-${kb.id}`, input: { lectureId: lecture.id, factIds: [], setIds: [], studyIds: [], coreIds: [kb.id] } };
    const threw = await quickIO.compose(ctx as never, old as never).then(() => "", (e: unknown) => (e instanceof Error ? e.message : String(e)));
    check("the task the night planned before throws „keine Karte mehr zu schreiben“ (the nightly failure)", threw.includes("keine Karte mehr zu schreiben"), threw);
    const fwdTask = n1.quick.find((t) => (JSON.parse(t.input) as QuickInput).factIds.includes(fb1.id))!;
    // the material the call carries (the prompt's own text names every block it may hold)
    const composed = JSON.stringify(((await quickIO.compose(ctx as never, (await Q.readTask(fwdTask.id))! as never)).request as { contents: unknown }).contents);
    check("the forward composes: a FACT block of the core fact with FORMS forward, no CORE block", composed.includes("FORMS: forward") && composed.includes("Quartilsabstand") && !composed.includes("===CORE_START==="), composed.slice(0, 400));

    console.log("§3 later nights");
    const n1again = await planNight(TUE + 1);
    check("a repeat of plan_night adds no task and books nothing again", n1again.quick.length === n1.quick.length && n1again.out.commits?.standIns === 0, n1again.out.commits);
    const n2 = await planNight(TUE + 2);
    check("while the forward is on its way the next night asks no second one, and names no Kern for it", !n2.inputs.some((i) => i.factIds.includes(fb1.id)) && n2.out.commits?.coreForwards === 0
      && !n2.out.warnings.some((w) => w.includes("Quartilsabstand")), [n2.inputs, n2.out.warnings]);
    check("…the booked Kern (a) has left the day's needs", !n2.inputs.some((i) => i.coreIds.includes(ka.id)));
    // night 1's forward ended without a card (its draft was rejected): the next night asks once more, the one after stops
    await prisma.conceptTask.updateMany({ where: { runId: n1.run.id, role: "author_quick" }, data: { status: "done", finishedAt: at(TUE + 1, 3) } });
    const n3 = await planNight(TUE + 3);
    check(`a forward that ended without a card is asked again (${A.CORE_FORWARD_NIGHTS} nights at most)`, n3.inputs.filter((i) => i.factIds.includes(fb1.id)).length === 1 && n3.out.commits?.coreForwards === 1, n3.out.commits);
    await prisma.conceptTask.updateMany({ where: { runId: n3.run.id, role: "author_quick" }, data: { status: "done", finishedAt: at(TUE + 3, 3) } });
    const n4 = await planNight(TUE + 4);
    check("…then no further call: the Kern gets its line", !n4.inputs.some((i) => i.factIds.includes(fb1.id)) && n4.out.commits?.coreForwards === 0 && n4.out.commits?.coresOpen === 2
      && n4.out.warnings.some((w) => w.startsWith("Kern core: „Quartilsabstand“ — no card")), [n4.out.commits, n4.out.warnings]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n${failures} FAIL` : "\nteamnight (cores): all passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
