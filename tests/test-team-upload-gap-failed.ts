// @suite teamupload
/**
 * What a failed revived build leaves behind (`src/lib/team/team-builder-failed.ts › endUnitsAfterSettle`, `› unitHolds`, `› retryableUnits`)
 * — run with `npm run test:teamupload` (the harness: tests/team-upload-harness.ts; the other failed builds: tests/test-team-upload-stops.ts).
 * [credits-run review] A gap build names every unit of the upload. A unit whose own build replied ends as that gap's reduce and c2 end
 * it, a card or `empty`: `unbuilt` would be a dead end, since neither the night nor „Nochmal bauen“ rebuilds it. A unit whose own build
 * is dead stays `unbuilt`, which they can reach; a repair neither holds nor closes it. A stop's cancelled verifier keeps its unit `pending`.
 * Through the real upload, „Nochmal bauen“, queue route, drainer and night. Each scenario its own hour (the login's pacing sums across a file).
 * Statistics only (root rule 12).
 */
import { BUILD_NOTHING, BUILD_TWO, ManualClock, T0, U_SD, U_VAR, check, drive, fact, finish, line, openWorld, readerReply, status } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-gap-failed-test");
  const { prisma, model, mkUser, upload } = w;
  try {
    const { resumeRun } = await import("../src/lib/concepts/concept-team-runs");
    const { controlQueue } = await import("../src/lib/concepts/concept-queue-queries");
    const { lanesFor, runDrainSlice } = await import("../src/lib/team/team-drain");
    const { knowledgeRetries } = await import("../src/lib/team/team-night-upkeep");
    const { ROLE_STATIC } = await import("../src/lib/concepts/concept-team-contract");
    const { PipelineCancelledError } = await import("../src/lib/jobs/pipeline-cancel");
    type Gen = Parameters<typeof runDrainSlice>[2];
    const MS = { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 5_000 };
    const REFUSED = "model not cli-servable";
    const TIMEOUT = "Antigravity CLI timed out after 20 min";
    const SUM = (facts: number, units: number) => ["===SUMMARY_START===", `FACTS: ${facts}`, `UNITS: ${units}`, "===SUMMARY_END==="];
    const F_VARIANZ = (type: string) => fact("F1", "U1", "definition", type, "T1", "Varianz", "ist", "mittlere quadrierte Abweichung der Messwerte vom Mittelwert", 2, line("Varianz", 0));
    // The chunk's reply: a fact for Varianz, nothing to teach for Standardabweichung.
    const CHUNK = [F_VARIANZ("definition"), status("U1", "F1", "example"), status("U2", "-", "definition"), ...SUM(1, 2)].join("\n");

    type Kind = "chunk" | "own" | "repair" | "gap";
    const textOf = (call: Parameters<Gen>[0]) => call.request.contents[0].parts.map((p) => (typeof p === "object" && p && "text" in p ? String(p.text) : "")).join("\n");
    const namesOf = (text: string) => [...(/<<<UNITS>>>\n([\s\S]*?)\n<<<END UNITS>>>/.exec(text)?.[1] ?? "").matchAll(/NAME: ([^|]+?) \|/g)].map((m) => m[1]);
    const kindOf = (text: string): Kind => {
      if (text.includes("<<<REPAIR>>>")) return "repair";
      const names = namesOf(text);
      return !names.length ? "gap" : names.length > 1 ? "chunk" : "own";
    };

    /** A learner on an hour of their own; `reply` answers the builders by kind, its throw refuses them. */
    const world = async (hour: number) => {
      const u = await mkUser();
      const c = new ManualClock(T0 + hour * 3_600_000);
      const drain = (reply: (kind: Kind, text: string) => string) => {
        const base = model(c, {}, MS);
        const gen: Gen = async (call) => {
          if (call.stepLabel !== ROLE_STATIC.builder.meterLabel) return base.gen(call);
          const text = textOf(call);
          return { text: reply(kindOf(text), text), served: null };
        };
        return drive(runDrainSlice(u, c, gen, {
          registry: w.REG, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
          modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
        }), c);
      };
      const states = async () => Object.fromEntries((await prisma.concept.findMany({ where: { userId: u }, select: { name: true, buildState: true } })).map((x) => [x.name, x.buildState]));
      const lecture = async () => (await prisma.conceptLecture.findFirstOrThrow({ where: { userId: u }, select: { buildState: true } })).buildState;
      const night = (day = 0) => knowledgeRetries(u, `2026-10-${15 + day}`, new Date(c.now() + (day + 1) * 86_400_000));
      const rows = (name: string) => prisma.conceptMemory.count({ where: { userId: u, concept: { name } } });
      return { u, c, drain, states, lecture, night, rows };
    };
    /** A first run in which every builder is refused: the lecture is degraded past its settle and c2. */
    const failedRun = async (hour: number) => {
      const x = await world(hour);
      const broke = model(x.c, { "reader:#1": readerReply(4, [U_VAR, U_SD]), "builder:default": `!throw ${REFUSED}` }, MS);
      return { ...x, r: await upload(x.u, x.c, broke.gen) };
    };
    const refuse = (): never => { throw new Error(REFUSED); };

    console.log("a gap build fails again with the unit's own build done: the unit ends, no dead end");
    {
      const a = await failedRun(0);
      const first = await a.states();
      check("the first run leaves both units unbuilt and the lecture degraded", first.Varianz === "unbuilt" && first.Standardabweichung === "unbuilt" && (await a.lecture()) === "degraded", first);
      await resumeRun(a.r.jobId, new Date(a.c.now()));
      await a.drain((kind) => (kind === "chunk" ? CHUNK : refuse()));
      const after = await a.states();
      check("the chunk replies and the gap fails: Varianz has its card, Standardabweichung ends empty instead of unbuilt with no build left",
        after.Varianz === "built" && after.Standardabweichung === "empty", after);
      const night = await a.night();
      check("…so the night retries nothing and the lecture turns ready", night.builders === 0 && night.lectures === 1 && (await a.lecture()) === "ready", { night, lecture: await a.lecture() });
    }

    console.log("a gap build fails again with the unit's own build dead too: the unit stays where a retry reaches it");
    {
      const b = await failedRun(1);
      await resumeRun(b.r.jobId, new Date(b.c.now()));
      await b.drain(() => refuse());
      const after = await b.states();
      check("every builder fails: both units unbuilt, never closed empty, the lecture still degraded",
        after.Varianz === "unbuilt" && after.Standardabweichung === "unbuilt" && (await b.lecture()) === "degraded", after);
      await resumeRun(b.r.jobId, new Date(b.c.now()));
      await b.drain((kind) => (kind === "chunk" ? BUILD_TWO : refuse()));
      const again = await b.states();
      check("…and „Nochmal bauen“ still builds them, the gap failing a third time", again.Varianz === "built" && again.Standardabweichung === "built", again);
    }

    console.log("a repair neither holds nor closes a unit whose own build is dead");
    {
      const d = await failedRun(2);
      await resumeRun(d.r.jobId, new Date(d.c.now()));
      await d.drain((kind) => (kind === "gap" ? BUILD_NOTHING : refuse()));
      const after = await d.states();
      check("the chunk and the repairs fail, the gap replies nothing: both units unbuilt, never closed empty by its reduce",
        after.Varianz === "unbuilt" && after.Standardabweichung === "unbuilt", after);
      const night = await d.night();
      check("…the night still sends the chunk again and leaves the lecture degraded", night.builders === 1 && night.lectures === 0 && (await d.lecture()) === "degraded", { night, lecture: await d.lecture() });

      const e = await failedRun(3);
      await resumeRun(e.r.jobId, new Date(e.c.now()));
      await e.drain((kind) => (kind === "gap" ? BUILD_NOTHING : refuse()));
      await resumeRun(e.r.jobId, new Date(e.c.now()));
      await e.drain((kind) => (kind === "chunk" ? BUILD_TWO : kind === "gap" ? BUILD_NOTHING : refuse()));
      const built = await e.states();
      check("…and when the chunk finally replies, its units get their cards and rows, the repairs refused once more",
        built.Varianz === "built" && built.Standardabweichung === "built" && (await e.rows("Varianz")) >= 1, { built, rows: await e.rows("Varianz") });
    }

    console.log("a stop's cancelled verifier keeps its unit pending when a gap build fails");
    {
      const s = await world(4);
      const seed = model(s.c, { "reader:#1": readerReply(4, [U_VAR, U_SD]) }, MS);
      // A high-risk fact for Varianz, a plain one for Standardabweichung: the verifier's reply leaves out the Varianz verdict, so its `:r1` asks once more.
      const RISKY = [F_VARIANZ("criterion"), fact("F2", "U2", "definition", "definition", "T1", "Standardabweichung", "ist", "Wurzel aus der Varianz", 3, line("Standardabweichung", 0)),
        status("U1", "F1", "example"), status("U2", "F2", "example"), ...SUM(2, 2)].join("\n");
      const withoutVarianz = (req: string, reply: string) => {
        const key = req.split("<<<CLAIM>>>").slice(1).find((b) => b.includes("mittlere quadrierte"))?.match(/KEY: (C\d+)/)?.[1];
        return key ? reply.replace(new RegExp(`===VERDICT_START===\\nKEY: ${key}\\n[\\s\\S]*?===VERDICT_END===\\n?`), "") : reply;
      };
      const r = await upload(s.u, s.c, async (call) => {
        const text = textOf(call);
        if (call.stepLabel === ROLE_STATIC.builder.meterLabel) {
          const kind = kindOf(text);
          return kind === "chunk" ? { text: RISKY, served: null } : kind === "repair" ? { text: BUILD_NOTHING, served: null } : refuse();
        }
        if (call.stepLabel === ROLE_STATIC.verifier.meterLabel) {
          if (text.split("<<<CLAIM>>>").length === 2 && text.includes("mittlere quadrierte")) throw new PipelineCancelledError("german"); // the tray's stop lands on the :r1
          const out = await seed.gen(call);
          return { ...out, text: withoutVarianz(text, out.text) };
        }
        return seed.gen(call);
      });
      await controlQueue(s.u, { action: "resume", runId: r.jobId }, new Date(s.c.now()));
      // „Fortsetzen“: the :r1 waits on its retry, so the gap runs; the second stop lands while it runs, and it then fails on its own.
      let tries = 0;
      const base = model(s.c, {}, MS);
      await drive(runDrainSlice(s.u, s.c, async (call) => {
        if (call.stepLabel === ROLE_STATIC.builder.meterLabel) {
          if (kindOf(textOf(call)) === "repair") return { text: BUILD_NOTHING, served: null };
          await controlQueue(s.u, { action: "stop", runId: r.jobId }, new Date(s.c.now()));
          return refuse();
        }
        if (call.stepLabel === ROLE_STATIC.verifier.meterLabel && ++tries === 1) throw new Error("503 service unavailable");
        return base.gen(call);
      }, {
        registry: w.REG, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
        modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
      }), s.c);
      const stopped = await s.states();
      check("the gap fails with the verifier cancelled: Varianz stays pending, not closed empty", stopped.Varianz === "pending", stopped);
      await controlQueue(s.u, { action: "resume", runId: r.jobId }, new Date(s.c.now()));
      await s.drain(() => BUILD_NOTHING);
      const done = await s.states();
      const rows = await s.rows("Varianz");
      check("…and „Fortsetzen“ verifies its fact: Varianz gets its card and its row", done.Varianz === "built" && rows >= 1, { done, rows });
    }

    console.log("a timed-out chunk no longer counts for a unit whose own build replied");
    {
      const t = await world(5);
      const broke = model(t.c, { "reader:#1": readerReply(4, [U_VAR, U_SD]), "builder:#1": `!throw ${TIMEOUT}`, "builder:default": `!throw ${REFUSED}` }, MS);
      const r = await upload(t.u, t.c, broke.gen);
      await resumeRun(r.jobId, new Date(t.c.now()));
      const VAR_ALONE = [F_VARIANZ("definition"), status("U1", "F1", "example"), ...SUM(1, 1)].join("\n");
      const SD_BARE = [status("U1", "-", "definition"), ...SUM(0, 1)].join("\n");
      await t.drain((kind, text) => {
        if (kind === "chunk") throw new Error(TIMEOUT);
        if (kind === "own") return namesOf(text)[0] === "Varianz" ? VAR_ALONE : SD_BARE;
        return kind === "repair" ? BUILD_NOTHING : refuse();
      });
      const after = await t.states();
      check("the chunk times out again, both own builds reply, the gap fails: Varianz has its card, Standardabweichung ends empty, not unbuilt with no reachable build",
        after.Varianz === "built" && after.Standardabweichung === "empty", after);
      const night = await t.night();
      check("…so the lecture turns ready at night", night.builders === 0 && night.lectures === 1 && (await t.lecture()) === "ready", { night, lecture: await t.lecture() });
    }
  } finally {
    w.close();
  }
  finish("gap-failed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
