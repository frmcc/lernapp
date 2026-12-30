// @suite teamupload
/**
 * The Konzept-Lernen team upload's watch over failed database reads (bug sweep #16) — run with `npm run
 * test:teamupload` (the harness: tests/team-upload-harness.ts; the failure paths, caps and done lines:
 * tests/test-team-upload-edges.ts). A Turso read that fails while the stream watches (a network blip, an expired
 * stream, a timeout) is no upload error: the run is enqueued and goes on, so the watch reads again on its next poll.
 * An `error` there would put the form back and invite a duplicate upload (a second full build of the lecture), with
 * Prisma's raw text in the tray. `src/lib/quiz/concept-team-upload.ts › watchUpload`. Statistics only (root rule 12).
 */
import { BUILD_NOTHING, BUILD_UNITS, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, faults, finish, openWorld, readerReply, type UploadRun } from "./team-upload-harness";

const HOUR = 3_600_000;
const TAIL = "— der Rest läuft im Hintergrund weiter";
const where = (args: unknown) => ((args ?? {}) as { where?: Record<string, unknown> }).where ?? {};
/** The watch's own read of the run's open first-path tasks (`snapshot`). */
const isSnapshotRead = (model: string, op: string, args: unknown) =>
  model === "ConceptTask" && op === "count" && Array.isArray((where(args).groupKey as { in?: unknown } | undefined)?.in);
/** The watch's read of the first due date (`firstDue`). */
const isFirstDueRead = (model: string, op: string, args: unknown) =>
  model === "ConceptMemory" && op === "findFirst" && where(args).sweepOnly === false && Array.isArray((where(args).conceptId as { in?: unknown } | undefined)?.in);

async function main() {
  const w = await openWorld("team-upload-reads-test");
  const { model, mkUser, upload } = w;
  const MS = { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 5_000 };
  const script = { "reader:#1": readerReply(6, [U_VAR, U_SD, U_RANGE]), "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING };
  const raw = (r: UploadRun) => r.events.filter((e) => /fetch failed|invocation/.test(String(e.data.message)));
  try {
    console.log("three failed reads of the run mid-watch: the stream reads again and ends done, never error");
    {
      const u = await mkUser();
      const c = new ManualClock(T0);
      let hits = 0;
      faults.fail = (m, op, args) => isSnapshotRead(m, op, args) && c.now() >= T0 + 30_000 && hits < 3 && ++hits > 0;
      const r = await upload(u, c, model(c, script, MS).gen);
      faults.fail = undefined;
      const last = r.events[r.events.length - 1];
      const steps = r.events.filter((e) => e.event === "progress").map((e) => Number(e.data.step));
      check("the fault hit the watch three times", hits === 3, hits);
      check("no error event: the stream ends done{success, continued}", !r.events.some((e) => e.event === "error")
        && last?.event === "done" && last.data.success === true && last.data.continued === true, last);
      check("…with the Kern, the due day and the background tail",
        String(last?.data.message).includes("Kern: Varianz, Standardabweichung") && String(last?.data.message).includes("fällig ab") && String(last?.data.message).endsWith(TAIL), last?.data.message);
      check("the steps never go back and reach step 5", steps.every((s, i) => i === 0 || s >= steps[i - 1]) && steps.includes(5), steps);
      check("no event carries Prisma's raw text", raw(r).length === 0, raw(r));
    }

    console.log("the first due date unreadable: the lines and the done line go without it");
    {
      const u = await mkUser();
      const c = new ManualClock(T0 + 2 * HOUR);
      let hits = 0;
      faults.fail = (m, op, args) => isFirstDueRead(m, op, args) && ++hits > 0;
      const r = await upload(u, c, model(c, script, MS).gen);
      faults.fail = undefined;
      const last = r.events[r.events.length - 1];
      check("the fault hit the due read", hits > 0, hits);
      check("no error event: the stream ends done{success, continued}", !r.events.some((e) => e.event === "error")
        && last?.event === "done" && last.data.success === true && last.data.continued === true, last);
      check("…the done line names the Kern, no due day, the background tail",
        String(last?.data.message).includes("Kern: Varianz, Standardabweichung") && !String(last?.data.message).includes("fällig") && String(last?.data.message).endsWith(TAIL), last?.data.message);
      check("…step 5's line counts the cards", r.events.some((e) => e.event === "progress" && e.data.step === 5 && /^\d+ Karten?$/.test(String(e.data.message))),
        r.events.filter((e) => e.event === "progress" && e.data.step === 5));
      check("no event carries Prisma's raw text", raw(r).length === 0, raw(r));
    }

    console.log("every read of the run fails: the stream ends at its time with done{continued}, never error");
    {
      const u = await mkUser();
      const c = new ManualClock(T0 + 4 * HOUR);
      faults.fail = (m, op, args) => isSnapshotRead(m, op, args);
      const r = await upload(u, c, model(c, script, MS).gen, { streamMs: 20_000 });
      faults.fail = undefined;
      const last = r.events[r.events.length - 1];
      check("done{success, continued} „Die Vorlesung wird noch gelesen — der Rest läuft im Hintergrund weiter“ at the stream's time",
        !r.events.some((e) => e.event === "error") && last?.event === "done" && last.data.continued === true
        && last.data.message === `Die Vorlesung wird noch gelesen ${TAIL}` && last.at - (T0 + 4 * HOUR) >= 20_000, last);
      check("…only the intake line before it", r.events.filter((e) => e.event === "progress").every((e) => e.data.step === 1), r.events);
    }
  } finally {
    faults.fail = undefined;
    w.close();
  }
  finish("reads");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
