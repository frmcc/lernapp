// @suite teamdrain
/**
 * Konzept-Lernen team engine, P16: the push a team run sends when it is saved (`src/lib/concepts/concept-team-push.ts ›
 * pushRunSaved`, called by `src/lib/concepts/concept-team-runs.ts › settleRun`; P14 OPEN 8) on a throwaway SQLite
 * (tests/team-upload-harness.ts › openWorld; no model call; web-push's send replaced). Split from
 * tests/test-team-exec-p16.ts along the size cap (P16 review), with a run that settles failed (RQ-02). Statistics only.
 */
// SECTIONS (grep "  // §"): §3 the push on settle
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

async function run(W: Awaited<ReturnType<typeof openWorld>>) {
  const { prisma } = W;
  const [{ createRun, settleRun }, { sendPushNotification }, webpush] = await Promise.all([
    import("../src/lib/concepts/concept-team-runs"), import("../src/lib/platform/push"), import("web-push")]);

  // §3 the push on settle
  console.log("§3 the push on settle (P14 OPEN 8)");
  const sent: { to: string; p: Record<string, string> }[] = [];
  (webpush as unknown as { default: { sendNotification: unknown } }).default.sendNotification = async (sub: { endpoint: string }, payload: string) => {
    sent.push({ to: sub.endpoint, p: JSON.parse(payload) });
    return { statusCode: 201, body: "", headers: {} };
  };
  const account = async (language: string) => {
    const userId = await W.mkUser();
    await prisma.appConfig.update({ where: { userId }, data: { language } });
    await prisma.pushSubscription.create({ data: { userId, endpoint: `https://push.invalid/${userId}`, p256dh: "p256dh", auth: "auth" } });
    return userId;
  };
  const of = (userId: string) => sent.filter((s) => s.to === `https://push.invalid/${userId}`).map((s) => s.p);
  const probe = await account("german");
  await sendPushNotification({ title: "Probe", body: "Varianz", userId: probe });
  if (of(probe).length !== 1) throw new Error("web-push not replaced");
  const NOW = new Date("2026-11-10T09:00:00Z"), SUBJ = "Statistik I";
  const SHEET = { tasks: 5, taken: 3, items: 12, kept: 0, skipped: [{ reason: "no_procedure" }] };
  const settle = async (c: { kind?: string; en?: true; sheet?: object; job?: string; stop?: true; degraded?: true; fail?: "task" | "run" }) => {
    const userId = await account(c.en ? "english" : "german"), kind = (c.kind ?? "sheet") as "sheet";
    const job = await prisma.backgroundJob.create({ data: { userId, type: `concept_team_${kind}`, status: c.job ?? "processing", subjectMain: SUBJ } });
    await createRun({ userId, kind, jobId: job.id, label: kind !== "sheet" ? `${SUBJ} · VL 3` : c.en ? "Statistics I · Sheet 6" : `${SUBJ} · Übungsblatt 5`, subjectMain: SUBJ,
      language: c.en ? "english" : "german", input: { uploadId: job.id } }, c.degraded ? [{ key: "x", role: "author_procedure", priorityClass: 1, input: {} }]
      : c.fail === "task" ? [{ key: "r", role: "reader", priorityClass: 1, input: {} }] : [], NOW);
    if (c.sheet) await prisma.conceptRun.update({ where: { id: job.id }, data: { summary: js({ sheet: c.sheet }) } });
    if (c.degraded) await prisma.conceptTask.updateMany({ where: { runId: job.id }, data: { status: "cancelled" } });
    if (c.stop) await prisma.conceptRun.update({ where: { id: job.id }, data: { status: "cancelled" } });
    // P16 review RQ-02: its only reader failed with no verified fact (settleRun fails the run), or the run's error path
    if (c.fail === "task") await prisma.conceptTask.updateMany({ where: { runId: job.id }, data: { status: "failed", error: "Leser ohne Antwort" } });
    if (c.fail === "run") await prisma.conceptRun.update({ where: { id: job.id }, data: { status: "failed", error: "Übungsblatt unlesbar" } });
    const final = await settleRun(job.id, NOW);
    return { userId, runId: job.id, final, again: await settleRun(job.id, NOW) };
  };
  const cases = {
    de: await settle({ sheet: SHEET }), en: await settle({ en: true, sheet: { ...SHEET, tasks: 2, taken: 2, items: 8, skipped: [] } }), kept: await settle({ sheet: { ...SHEET, items: 0, kept: 4 } }),
    degraded: await settle({ sheet: SHEET, degraded: true }), empty: await settle({ sheet: { ...SHEET, items: 0 } }), failed: await settle({ sheet: { ...SHEET, failed: true } }),
    none: await settle({}), stopped: await settle({ sheet: SHEET, job: "cancelled" }), errored: await settle({ sheet: SHEET, job: "error" }), cancelled: await settle({ sheet: SHEET, stop: true }),
    upload: await settle({ kind: "upload" }), import: await settle({ kind: "import" }),
    failedUpload: await settle({ kind: "upload", fail: "task" }), failedSheet: await settle({ sheet: SHEET, fail: "run" }),
  };
  for (let i = 0; i < 300 && sent.length < 6; i++) await new Promise((r) => setTimeout(r, 10));   // the probe + 5 pushes
  await new Promise((r) => setTimeout(r, 100));   // a push that should not come would have been sent by now
  type Key = keyof typeof cases;
  const one = (k: Key) => (of(cases[k].userId).length === 1 ? of(cases[k].userId)[0] : null);
  const push = (k: Key, title: string, body: string) => js(one(k)) === js({ title, body, tag: `concept-team-${cases[k].runId}`, url: "/", userId: cases[k].userId });
  const DONE = "Übungsblatt gespeichert: 3 von 5 Aufgaben · ", NO_PROC = "1 Aufgabe ohne passendes Verfahren aus deinen Vorlesungen";
  check("a sheet run done, its job open, items > 0: one „✅ Übungsblatt gespeichert“ with its done line",
    cases.de.final === "done" && push("de", "✅ Übungsblatt gespeichert", `${SUBJ} · Übungsblatt 5: ${DONE}12 Rechenaufgaben — ${NO_PROC}`), one("de"));
  check("…an English run: in English", push("en", "✅ Exercise sheet saved", "Statistics I · Sheet 6: Exercise sheet saved: 2 of 2 tasks · 8 calculation items"), one("en"));
  check("…4 kept, none built; a degraded run: one push each", cases.degraded.final === "degraded" && one("degraded")?.title === "✅ Übungsblatt gespeichert"
    && !!one("kept")?.body.endsWith("4 Rechenaufgaben schon vorhanden"), [one("kept"), cases.degraded.final]);
  check("none: nothing built or kept, a failed or no summary, a job the stream closed, a cancelled run",
    (["empty", "failed", "none", "stopped", "errored", "cancelled"] as const).every((k) => !of(cases[k].userId).length) && cases.cancelled.final === "cancelled"
    && cases.stopped.final === "done", Object.entries(cases).map(([k, c]) => [k, c.final, of(c.userId).length]));
  const jobOf = async (k: Key) => (await prisma.backgroundJob.findUnique({ where: { id: cases[k].runId } }))?.status;
  check("a run that settles failed sends none (its job closed „error“ by this settle): an upload whose only reader failed, a sheet's error path",
    (["failedUpload", "failedSheet"] as const).every((k) => cases[k].final === "failed" && !of(cases[k].userId).length) && (await jobOf("failedUpload")) === "error"
    && (await jobOf("failedSheet")) === "error", [cases.failedUpload.final, cases.failedSheet.final, of(cases.failedUpload.userId), of(cases.failedSheet.userId)]);
  check("an upload as before; an import without a verified fact: none; a second settle: nothing more",
    one("upload")?.title === "✅ Konzepte gespeichert" && !!one("upload")?.body.startsWith(`${SUBJ} · VL 3: `)
    && !of(cases.import.userId).length && Object.values(cases).every((c) => of(c.userId).length <= 1 && c.again === c.final), [one("upload"), of(cases.import.userId)]);
}

async function main() {
  const W = await openWorld("team-push-p16");
  try {
    await run(W);
  } finally {
    await W.prisma.$disconnect().catch(() => {});
    W.close();
  }
  if (failures) {
    console.error(`\n${failures} teamdrain P16 push check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamdrain P16 push checks passed.");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
