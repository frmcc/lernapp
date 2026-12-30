// @suite teamupload
/**
 * The Konzept-Lernen team upload's failure paths, stops, caps and done lines — run with `npm run
 * test:teamupload` (the harness: tests/team-upload-harness.ts; one upload through the DAG:
 * tests/test-team-upload.ts). Book §5.2.5 „Failure matrix“ and §4.7: a failure before K1, a
 * quota park, a failed Reader part (K1 from the parts that read, the range uncovered), a failure in
 * the request, the stream's time limit (the stops before and after a verified fact: tests/test-team-upload-stops.ts);
 * the caps the run carries (P3c errata 2–3, `concept-team-intake.ts › uploadCapsFor`); the first-question chunks
 * and the done lines. Statistics only (root rule 12).
 */
// SECTIONS (grep "    // §"):
//   §1 a failure before K1, a quota park · §2 a failed Reader part · §3 a failure in the request · §4 the stream's time
//   §5 stops (tests/test-team-upload-stops.ts) · §6 first-question chunks, done lines · §7 the caps a run carries
import {
  BUILD_NOTHING, BUILD_TWO, BUILD_UNITS, EXERCISE_SLIDES, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, deckPdf, finish, openWorld, readerReply, type UploadRun,
} from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-edges-test");
  const { prisma, model, deck, mkUser, mkFile, archive, deleted, upload } = w;
  try {
    const { quickFollowUps, QUICK_CHUNK } = await import("../src/lib/team/team-code-roles");
    const { teamUploadDoneMessage } = await import("../src/lib/quiz/concept-team-upload");
    type TeamGenerate = import("../src/lib/concepts/concept-team-types").TeamGenerate;

    // §1 a failure before K1, a quota park
    console.log("a failure before K1: no units → the run fails, nothing stays");
    {
      const v = await mkUser();
      const c = new ManualClock(T0);
      const none = model(c, { "reader:#1": ["===MAP_START===", "DISCIPLINE: statistics", "===MAP_END===", "===SUMMARY_START===", "UNITS: 0", "LAST_PAGE_READ: 6", "===SUMMARY_END==="].join("\n") }, { reader: 5_000 });
      deleted.length = 0;
      const r = await upload(v, c, none.gen);
      const last = r.events[r.events.length - 1];
      check("the stream ends with error, before K1", last?.event === "error" && String(last.data.message).startsWith("Die Vorlesung ließ sich nicht auswerten"), last);
      check("the run failed and its barrier was cancelled", (await prisma.conceptRun.findUnique({ where: { id: r.jobId } }))?.status === "failed"
        && (await prisma.conceptTask.findFirst({ where: { runId: r.jobId, key: "c1" } }))?.status === "cancelled");
      check("sources, pages and lectures are gone; the job ended error",
        (await prisma.conceptSource.count({ where: { userId: v } })) === 0 && (await prisma.conceptLecture.count({ where: { userId: v } })) === 0
        && (await prisma.backgroundJob.findUnique({ where: { id: r.jobId } }))?.status === "error", await prisma.backgroundJob.findUnique({ where: { id: r.jobId } }));
      check("no builder was ever asked (the goal reader and the Reader only)", none.calls.every((x) => x === "goal_reader" || x === "reader"));
    }
    console.log("a quota park before K1: the stream ends after 5 parked minutes with the waiting line");
    {
      const q = await mkUser();
      const c = new ManualClock(T0);
      const quota: TeamGenerate = async (call) => { await call.throwIfCancelled(); throw new Error("Every Gemini-Abo login failed: quota exhausted"); };
      const r = await upload(q, c, quota);
      const last = r.events[r.events.length - 1];
      const lines = r.events.filter((e) => e.event === "progress").map((e) => String(e.data.message));
      check("the barrier waiting on the parked Reader does not hide the park: the line says „wartet auf Kontingent (ab …)“",
        lines.some((l) => l.startsWith("wartet auf Kontingent (ab ")), lines);
      check("…and the stream ends done{continued} with it after 5 parked minutes, not at its 15",
        last?.event === "done" && last.data.continued === true && String(last.data.message).startsWith("wartet auf Kontingent")
        && String(last.data.message).endsWith("— der Rest läuft im Hintergrund weiter") && last.at - T0 >= 5 * 60_000 && last.at - T0 < 10 * 60_000,
        { ...last, minutes: last ? (last.at - T0) / 60_000 : null });
      // The run's first call is the goal reader's (2026-10-15): it parks, the Reader waits for it.
      const waiting = await prisma.conceptTask.findFirst({ where: { runId: r.jobId, role: "goal_reader" } });
      const reader = await prisma.conceptTask.findFirst({ where: { runId: r.jobId, role: "reader" } });
      check("the run waits with its sources: its first call (the goal reader) parked for quota, the Reader queued behind it, nothing failed or removed",
        (await prisma.conceptSource.count({ where: { userId: q } })) === 1 && waiting?.status === "parked" && waiting.parkReason === "quota" && reader?.status === "queued"
        && ["queued", "running"].includes((await prisma.conceptRun.findUnique({ where: { id: r.jobId } }))?.status ?? ""), { waiting, reader });
    }

    // §2 a failed Reader part
    console.log("a failed Reader part: K1 from the parts that read, the failed range uncovered (book §5.2.5)");
    const MS = { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 5_000 };
    const k1Of = async (userId: string, uploadId: string) => {
      const lecture = await prisma.conceptLecture.findFirst({ where: { userId, uploadId } });
      const coverage = JSON.parse(lecture?.coverage ?? "{}") as { k1?: { uncovered?: { sourceId: string; from: number; to: number }[] } };
      return { lecture, uncovered: coverage.k1?.uncovered ?? [], units: lecture ? await prisma.concept.findMany({ where: { userId, lectureId: lecture.id } }) : [] };
    };
    const ended = async (r: UploadRun) => ({
      run: (await prisma.conceptRun.findUnique({ where: { id: r.jobId } }))?.status, job: (await prisma.backgroundJob.findUnique({ where: { id: r.jobId } }))?.status,
      last: r.events[r.events.length - 1],
    });
    {
      const x = await mkUser();
      const c = new ManualClock(T0);
      // The exercise file's part fails for good; the lecture file's part reads all six pages.
      const m = model(c, {
        "reader:~TITLE: Übung zu Lagemaßen": "!throw model not cli-servable", "reader:default": readerReply(6, [U_VAR, U_SD, U_RANGE]),
        "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING,
      }, MS);
      const r = await upload(x, c, m.gen, { files: [mkFile("vl3-streuung.pdf", deck), mkFile("uebung-lagemasse.pdf", await deckPdf(EXERCISE_SLIDES))] });
      const sources = await prisma.conceptSource.findMany({ where: { userId: x }, orderBy: { ordinal: "asc" } });
      const readers = await prisma.conceptTask.findMany({ where: { runId: r.jobId, role: "reader" }, orderBy: { key: "asc" } });
      const sourceOf = (t: { input: string }) => (JSON.parse(t.input) as { sourceId: string }).sourceId;
      check("two files, two parts: the exercise file's part failed, the lecture file's part read",
        readers.length === 2 && readers.some((t) => t.status === "failed" && sourceOf(t) === sources[1]?.id) && readers.some((t) => t.status === "done" && sourceOf(t) === sources[0]?.id),
        readers.map((t) => `${t.key}:${t.status}`));
      const k1 = await k1Of(x, r.jobId);
      check("K1 from the part that read: one team lecture with Varianz, Standardabweichung, Spannweite",
        k1.lecture?.lane === "team" && ["Varianz", "Standardabweichung", "Spannweite"].every((n) => k1.units.some((u) => u.name === n)), k1.units.map((u) => u.name));
      check("…the failed part's pages listed uncovered in the K1 record", k1.uncovered.some((u) => u.sourceId === sources[1]?.id && u.from === 1 && u.to === 2), k1.uncovered);
      const e = await ended(r);
      check("…and the upload lives on: the run ends degraded (not failed), the job done, both sources kept, the stream done",
        e.run === "degraded" && e.job === "done" && sources.length === 2 && e.last?.event === "done", { ...e, sources: sources.length });
      check("the cards were built from the part that read", k1.units.filter((u) => u.cardRev === 1).length >= 3);
    }
    {
      const y = await mkUser();
      const c = new ManualClock(T0);
      // The part stops at page 4; its ONE rest part (pages 4–6) fails for good.
      const m = model(c, {
        "reader:#1": readerReply(4, [U_VAR, U_SD]), "reader:#2": "!throw model not cli-servable", "builder:#1": BUILD_TWO, "builder:default": BUILD_NOTHING,
      }, MS);
      const r = await upload(y, c, m.gen);
      const readers = await prisma.conceptTask.findMany({ where: { runId: r.jobId, role: "reader" } });
      check("a rest part that fails: the part itself stays read", readers.length === 2 && readers.some((t) => t.key === "reader:0" && t.status === "done")
        && readers.some((t) => t.key.startsWith("reader:rest:") && t.status === "failed"), readers.map((t) => `${t.key}:${t.status}`));
      const k1 = await k1Of(y, r.jobId);
      check("…K1 from what was read (Varianz, Standardabweichung), the rest's pages uncovered",
        ["Varianz", "Standardabweichung"].every((n) => k1.units.some((u) => u.name === n && u.cardRev === 1)) && k1.uncovered.some((u) => u.to === 6), { units: k1.units.map((u) => u.name), uncovered: k1.uncovered });
      const e = await ended(r);
      check("…the run ends degraded, the job done, the stream done", e.run === "degraded" && e.job === "done" && e.last?.event === "done", e);
    }

    // §3 a failure in the request
    console.log("a failure in the request: nothing stays, the archived files go");
    {
      const z = await mkUser();
      const c = new ManualClock(T0);
      deleted.length = 0;
      let stored: string[] = [];
      // The archive stores one file of two.
      const short = async (a: Parameters<typeof archive>[0]) => { const full = await archive(a); stored = full.urls.slice(0, 1); return { ...full, urls: stored }; };
      const r = await upload(z, c, model(c, {}, {}).gen, { files: [mkFile("vl3-streuung.pdf", deck), mkFile("uebung.pdf", await deckPdf(EXERCISE_SLIDES))], archive: short });
      const last = r.events[r.events.length - 1];
      check("an archive that stored one file too few: error „…nichts berechnet …“",
        last?.event === "error" && last.data.message === "Die Vorlesung ließ sich nicht speichern — es wurde nichts berechnet. Bitte lade sie erneut hoch.", last);
      check("…the file it did store is deleted again", stored.length === 1 && deleted.length === 1 && deleted[0] === stored[0], { stored, deleted });
      check("…no run, no source; the job ended error", (await prisma.conceptRun.count({ where: { userId: z } })) === 0 && (await prisma.conceptSource.count({ where: { userId: z } })) === 0
        && (await prisma.backgroundJob.findUnique({ where: { id: r.jobId } }))?.status === "error");
    }

    // §4 the stream's time
    console.log("the stream's time is up: done{continued}, the run goes on");
    {
      const s = await mkUser();
      // Its own hour: the login's background budget (`CONCEPT_POLICY.team.loginBackgroundCallsPerHour`) counts every call of the
      // earlier scenarios, which all start at T0 on the same login — the goal reader's one call per upload tipped it.
      const t0 = T0 + 3 * 3_600_000;
      const c = new ManualClock(t0);
      const m = model(c, { "reader:#1": readerReply(6, [U_VAR, U_SD, U_RANGE]), "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, { ...MS, reader: 60_000 });
      const r = await upload(s, c, m.gen, { streamMs: 10_000 });
      const last = r.events[r.events.length - 1];
      check("while the Reader still reads: done{continued} „Die Vorlesung wird noch gelesen — der Rest läuft im Hintergrund weiter“",
        last?.event === "done" && last.data.continued === true && last.data.message === "Die Vorlesung wird noch gelesen — der Rest läuft im Hintergrund weiter"
        && last.at - t0 >= 10_000 && last.at - t0 < 60_000, { ...last, seconds: last ? (last.at - t0) / 1000 : null });
      const e = await ended(r);
      check("…the run finished in the background: done (its first questions written and checked), the job done, its cards built",
        e.run === "done" && e.job === "done" && (await k1Of(s, r.jobId)).units.every((u) => u.cardRev === 1), e);
    }

    // §5 stops: tests/test-team-upload-stops.ts, in a world of its own ([P9h6]: the stop after a verified fact fell into
    // this world's pacing hour once the open-line gap call added a builder call to every upload before it)

    // §6 first-question chunks, done lines
    console.log("first-question chunks and the done line");
    {
      const x = await mkUser();
      const lecture = await prisma.conceptLecture.create({ data: { userId: x, uploadId: "up-x", semester: 1, subjectMain: "Statistik I", title: "VL 4 Wahrscheinlichkeit", status: "ready", lane: "team", buildState: "building" } });
      const kern = await prisma.concept.create({ data: { userId: x, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", handle: "K1", name: "Bedingte Wahrscheinlichkeit", rank: "A", kind: "Definition", cardKind: "Definition", card: "{}", lane: "team", kern: true, tier: "T1", buildState: "built", cardRev: 1 } });
      const plain = await prisma.concept.create({ data: { userId: x, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", handle: "K2", name: "Ereignis", rank: "B", kind: "Definition", cardKind: "Definition", card: "{}", lane: "team", tier: "T2", buildState: "built", cardRev: 1 } });
      const mkFact = (conceptId: string, i: number, tier: string, status = "verified", type = "property") => prisma.conceptFact.create({
        data: { userId: x, conceptId, lectureId: lecture.id, handle: `F${i}`, type, facet: i === 1 ? "definition" : "properties", tier, subject: `Ereignis ${i}`, value: `Eigenschaft ${i}`, text: `Ereignis ${i}: Eigenschaft ${i}`, anchor: `Ereignis ${i} hat Eigenschaft ${i}`, page: 1 + (i % 7), status, match: "exact" },
      });
      for (let i = 1; i <= 25; i++) await mkFact(kern.id, i, "T1");
      for (let i = 26; i <= 34; i++) await mkFact(plain.id, i, "T2");
      await mkFact(plain.id, 90, "T3");
      await mkFact(plain.id, 91, "T2", "dropped");
      await mkFact(plain.id, 92, "T2", "anchored", "number");
      const partial = await quickFollowUps(x, "no-run", "up-x", false);
      check(`without a flush only full chunks of ${QUICK_CHUNK} go (33 teachable facts → ${Math.floor(33 / QUICK_CHUNK)} chunks)`,
        partial.length === Math.floor(33 / QUICK_CHUNK) && partial.every((t) => (t.input as { factIds: string[] }).factIds.length === QUICK_CHUNK), partial.map((t) => (t.input as { factIds: string[] }).factIds.length));
      const t1First = partial.flatMap((t) => (t.input as { factIds: string[] }).factIds);
      const t1Ids = new Set((await prisma.conceptFact.findMany({ where: { conceptId: kern.id } })).map((y) => y.id));
      check("T1 first: the 24 T1 facts lead the chunks", t1First.slice(0, 24).every((id) => t1Ids.has(id)));
      check("the Kern core rides with its first fact's chunk", (partial[0].input as { coreIds: string[] }).coreIds.join() === kern.id);
      const all = await quickFollowUps(x, "no-run", "up-x", true);
      const ids = all.flatMap((t) => (t.input as { factIds: string[] }).factIds);
      check(`a flush takes the rest: ${Math.ceil(33 / QUICK_CHUNK)} chunks, 33 facts — never T3 (library), a dropped fact or a high-risk anchored one`,
        all.length === Math.ceil(33 / QUICK_CHUNK) && ids.length === 33 && new Set(ids).size === 33, all.map((t) => (t.input as { factIds: string[] }).factIds.length));
      check("keys come from content (qa:<first>-<last>), the first chunk in class 1", all.every((t) => /^qa:\S+-\S+$/.test(t.key)) && all[0].priorityClass === 1 && all.slice(1).every((t) => t.priorityClass === 2));
      // P8b review IQ-2: a list of named members rides along, a list of claims never
      const mkSet = (handle: string, name: string, members: [string, string, string][]) => prisma.conceptFactSet.create({ data: { userId: x, conceptId: plain.id, lectureId: lecture.id, handle, name, size: members.length, status: "complete" } })
        .then(async (set) => { for (const [i, [type, subject, value]] of members.entries()) await prisma.conceptFact.create({ data: { userId: x, conceptId: plain.id, lectureId: lecture.id, handle: `${handle}-${i}`,
          type, facet: "properties", tier: "T2", subject, value, keySlot: "value", setId: set.id, setPos: i + 1, text: `${subject}: ${value}`, anchor: `${subject} ${value}`, page: 2, status: "verified", match: "exact" } }); return set; });
      const named = await mkSet("S8", "Lagemaße", [["example", "Modus", "-"], ["example", "Median", "-"]]);
      const claims = await mkSet("S9", "Annahmen der Regression", [["assumption", "Sie", "normalverteilt"], ["assumption", "Die Residuen", "unabhängig"]]);
      const setIds = (await quickFollowUps(x, "no-run", "up-x", true)).flatMap((t) => (t.input as { setIds: string[] }).setIds);
      check("a list of named members is planned, a list of claims never", setIds.includes(named.id) && !setIds.includes(claims.id), setIds);

      check("done line (DE), one topic, no due day yet, stream over",
        teamUploadDoneMessage("german", { topics: 1, concepts: 14, kern: ["Varianz"], verified: 31 }, null, false) === "14 Konzepte, Kern: Varianz · 31 belegte Fakten — Fragen folgen nach und nach");
      check("done line (DE), two topics, due, continued",
        teamUploadDoneMessage("german", { topics: 2, concepts: 14, kern: ["Varianz", "Standardabweichung"], verified: 1 }, "fällig ab Samstag, 26.9.", true)
        === "2 Themen erkannt · 14 Konzepte, Kern: Varianz, Standardabweichung · 1 belegter Fakt — Fragen folgen nach und nach, fällig ab Samstag, 26.9. — der Rest läuft im Hintergrund weiter");
      check("done line (EN)", teamUploadDoneMessage("english", { topics: 1, concepts: 1, kern: [], verified: 2 }, null, true)
        === "1 concept · 2 verified facts — questions follow step by step — the rest continues in the background");
    }

    // §7 the caps a run carries
    console.log("the caps an upload's run carries (P3c errata 2–3, P3d)");
    {
      const { uploadCapsFor } = await import("../src/lib/quiz/concept-team-intake");
      const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
      const { berlinDateOfDay, studyDayNumber } = await import("../src/lib/concepts/concept-days");
      const now = new Date(T0);
      const today = studyDayNumber(now);   // a Wednesday
      const f = CONCEPT_POLICY.facts;
      const caps = (userId: string) => uploadCapsFor(userId, "Statistik I", now);
      const runs = async (userId: string, day: number, n: number, status = "done") => {
        for (let i = 0; i < n; i++) await prisma.conceptRun.create({ data: { userId, kind: "upload", status, priorityClass: 1, callCap: 40, createdAt: new Date(berlinDateOfDay(day).getTime() + 10 * 3_600_000) } });
      };
      const exam = (userId: string, subjectMain: string, inDays: number) => prisma.exam.create({ data: { userId, semester: 1, subjectMain, date: berlinDateOfDay(today + inDays) } });
      const configure = (userId: string, data: { conceptCalendar?: string; conceptKernCap?: number }) => prisma.appConfig.update({ where: { userId }, data });
      // The default week from this Wednesday (the owner's budget, P3d): 120 minutes Monday to Saturday, 60 on Sunday;
      // a 60/45 week (Sunday off) stays below the Kern cap's adaptive step (90-minute weekdays).
      const weekly = CONCEPT_POLICY.calendar.weekdayMinutes.reduce((a, m) => a + m, 0), weekly60 = 5 * 60 + 45;
      const t1For = (uploadsPerWeek: number, week = weekly) => Math.min(f.t1CapRange[1], Math.max(f.t1CapRange[0], Math.floor(week / (uploadsPerWeek * f.t1BudgetMinutesPerFact))));
      const base = await caps(await mkUser());
      check("default calendar, no history, no exam: the adaptive Kern cap (120-minute weekdays: Kern 3), the T1 cap at one upload a week",
        weekly === 780 && base.kernCap === CONCEPT_POLICY.kern.adaptiveSteps[0].cap && base.t1Cap === t1For(1), base);
      const cal60 = JSON.stringify({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }), cal90 = JSON.stringify({ v: 1, weekdayMinutes: [90, 90, 90, 90, 90, 60, 0] });
      const low = await mkUser();
      await configure(low, { conceptCalendar: cal60 });
      const adaptive = await mkUser();
      await configure(adaptive, { conceptCalendar: cal90 });
      const chosen = await mkUser();
      await configure(chosen, { conceptCalendar: cal90, conceptKernCap: 1 });
      check("60-minute weekdays keep the default Kern cap, 90 reach the adaptive step (Kern 3, P3d); a stored Kern cap wins over it",
        (await caps(low)).kernCap === CONCEPT_POLICY.kern.capDefault && (await caps(adaptive)).kernCap === CONCEPT_POLICY.kern.adaptiveSteps[0].cap && (await caps(chosen)).kernCap === 1);
      const six = await mkUser();
      const nine = await mkUser();
      for (const week of [1, 2, 3, 4]) { await runs(six, today - 7 * week, 6); await runs(nine, today - 7 * week, 9); }
      const [c6, c9] = [await caps(six), await caps(nine)];
      check("his uploads per completed week set the T1 cap: 9 a week keep fewer non-core T1 facts than 6", c6.t1Cap === t1For(6) && c9.t1Cap === t1For(9) && c9.t1Cap < c6.t1Cap, { c6, c9 });
      await runs(six, today - 7, 3, "failed");
      await runs(six, today - 14, 3, "cancelled");
      await runs(six, today - 1, 5);   // this week's Tuesday: the week is not complete
      check("…failed and cancelled runs and this week's uploads are not counted", (await caps(six)).t1Cap === c6.t1Cap);
      const ahead = await mkUser();
      await configure(ahead, { conceptCalendar: cal60 });   // below the range's top, so 4 and 1 upload a week differ
      for (const subject of ["Statistik II", "Methodenlehre", "Mathematik I", "Testtheorie"]) await exam(ahead, subject, 60);
      check("before his first completed week the modules with an exam ahead stand in (4 → 4 uploads a week)",
        (await caps(ahead)).t1Cap === t1For(4, weekly60) && t1For(4, weekly60) < t1For(1, weekly60));
      const late = await mkUser();
      await exam(late, "Statistik I", 30);
      check("an upload within t1LateDays of its module's exam keeps the late cap max(t1LateMin, t1LateShare × cap)",
        (await caps(late)).t1Cap === Math.max(f.t1LateMin, Math.round(f.t1LateShare * t1For(1))), await caps(late));
      // P3d: depth-4 slots and the T2 role by the minutes per upload (the week's minutes ÷ uploads a week)
      const d = CONCEPT_POLICY.depth, full = d.fullSteps[d.fullSteps.length - 1].full;
      check("P3d: 780 minutes at 1 or 6 uploads a week → the most depth-4 slots and spaced T2; 9 a week (87 per upload) → none and sweeps; ≤ 49 days before the exam → no depth 4",
        base.fullSlots === full && base.t2Spaced && c6.fullSlots === full && c6.t2Spaced && c9.fullSlots === 0 && !c9.t2Spaced
          && (await caps(late)).fullSlots === 0 && (await caps(late)).t2Spaced && (await caps(low)).fullSlots === full, { base, c6, c9, late: await caps(late) });

      // P9b decision (a): the week's T1 budget split by content pages
      const paged = (userId: string, pages: number | null) => uploadCapsFor(userId, "Statistik I", now, pages);
      const pagedRuns = async (userId: string, day: number, pages: readonly (number | null)[]) => {
        for (const p of pages) await prisma.conceptRun.create({ data: { userId, kind: "upload", status: "done", priorityClass: 1, callCap: 40, input: JSON.stringify(p === null ? {} : { contentPages: p }), createdAt: new Date(berlinDateOfDay(day).getTime() + 36e6) } });
      };
      const t1Paged = (pages: number, pagesPerWeek: number) =>
        Math.min(f.t1UploadCeiling, Math.max(f.t1CapRange[0], Math.floor((weekly * pages) / (pagesPerWeek * f.t1BudgetMinutesPerFact))));
      const mixed = await mkUser();
      // 4 completed weeks of 6 uploads; a run without a page count counts referencePagesPerUpload
      for (const week of [1, 2, 3, 4]) await pagedRuns(mixed, today - 7 * week, [30, 40, 50, 60, null, null]);
      const perWeek = 30 + 40 + 50 + 60 + 2 * f.referencePagesPerUpload;
      const [big, small, none] = [await paged(mixed, 69), await paged(mixed, 20), await paged(mixed, null)];
      check("P9b: his content pages a week (4 completed weeks, a run without a count at 42) split the T1 budget — 69 pages keep more than 20; the run carries its pages",
        big.t1Cap === t1Paged(69, perWeek) && small.t1Cap === t1Paged(20, perWeek) && big.t1Cap > c6.t1Cap && small.t1Cap < c6.t1Cap && big.contentPages === 69 && small.contentPages === 20,
        { big, small, perWeek });
      check("…without a page count the even split exactly (the run carries null); depth 4 and T2 stay by uploads a week",
        none.t1Cap === c6.t1Cap && none.contentPages === null && big.fullSlots === c6.fullSlots && big.t2Spaced === c6.t2Spaced && small.fullSlots === c6.fullSlots, none);
      const huge = await paged(mixed, 400), first = await paged(await mkUser(), 42);
      check("…a file far above his weekly pages stops at t1UploadCeiling; before his first completed week one 42-page upload stands in (fallback rate 1)",
        huge.t1Cap === f.t1UploadCeiling && first.t1Cap === t1Paged(42, f.referencePagesPerUpload) && first.t1Cap === f.t1UploadCeiling, { huge, first });
      const lateBig = await paged(late, 69);
      check("…the late cap applies after the page share", lateBig.t1Cap === Math.max(f.t1LateMin, Math.round(f.t1LateShare * t1Paged(69, f.referencePagesPerUpload))), lateBig);
    }
  } finally {
    w.close();
  }
  finish("failures, caps");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
