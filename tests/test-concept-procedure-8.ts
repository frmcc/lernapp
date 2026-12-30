// @suite conceptprocedure
/**
 * P14 end to end: an Übungsblatt and its Musterlösung built with pdf-lib (statistics only) run through `streamTeamSheet` and
 * `runDrainSlice` on the REAL registry (`src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`: the intake's sheet mode,
 * `procedureIO`, `procedureReducer`) with a scripted `author_procedure` reply that quotes the generated pages; then the bank and
 * code's grading, an English account on the German sheet (SK-12), the same sheet again, an author that never answers (SK-06),
 * a mock's calc and output slots with the open mock's hold (D60, SK-07, SK-08) and the gate of a ladder and an ungranted
 * account. A throwaway SQLite (`tests/team-upload-harness.ts › openWorld`), a manual clock, no model call.
 */
// SECTIONS (grep "  // §"): §1 the sheet run · §2 items, units, anchors · §3 serving and grading · §4 English, again, a failed author · §5 the mock · §6 the gate
import { createHash } from "node:crypto";
import fs from "node:fs";
import type { ItemSecret, NumberKey } from "../src/lib/concepts/concept-item-types";
import type { TeamGenerate, TeamRoleRegistry } from "../src/lib/concepts/concept-team-types";
import { ManualClock, T0, deckPdf, drive, openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = JSON.stringify;
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const DAY = 86_400_000, HOUR = 3_600_000, SUBJ = "Statistik I";
const at = (days: number) => new Date(T0 + days * DAY);

// A two-sample t-test in three steps, a z-standardisation in two, an R output to read off (decimal commas, „p = .032“).
const T1 = ["Aufgabe 1: Zwei Gruppen mit je 15 Studierenden schreiben einen Konzentrationstest.", "Gruppe A erreicht im Mittel 24,6 Punkte, Gruppe B 21,9 Punkte.",
  "Die Standardabweichungen betragen 3,1 und 3,2.", "Prüfen Sie zweiseitig auf dem 5-%-Niveau, ob sich die Gruppen unterscheiden."];
const T2 = ["Aufgabe 2: Ein Intelligenztest hat den Mittelwert 100 und die Standardabweichung 15.", "Person P erreicht 127 Punkte. Berechnen Sie ihren z-Wert."];
const T3 = ["Ein z-Test in R liefert den folgenden Output.", "Kennwert | Wert", "z | 2,14", "p | ,032", "Lesen Sie den z-Wert und den p-Wert ab."];
const SHEET = [{ title: "Übungsblatt 4: Mittelwertsvergleiche und z-Werte", lines: [...T1, ...T2] }, { title: "Aufgabe 3: Output lesen", lines: T3 }];
// The Musterlösung reprints the tasks (SK-02), then every result, the interpretation and the justification.
const SOL = ["Aufgabe 1: Standardfehler der Differenz: SE = 1,15", "Freiheitsgrade: df = 15 + 15 - 2 = 28", "Prüfgröße: t(28) = (24,6 - 21,9) / 1,15 = 2,35",
  "Da p = .026 kleiner als .05 ist, wird H0 verworfen.", "Zwei unabhängige Gruppen werden verglichen, daher der t-Test für unabhängige Stichproben.",
  "Aufgabe 2: Abweichung vom Mittelwert: d = 127 - 100 = 27", "z-Wert: z = 27 / 15 = 1,80", "Aufgabe 3: Aus dem Output: z = 2,14; p = .032"];
const SOLUTION = [...SHEET, { title: "Musterlösung", lines: SOL }];

const block = (...lines: string[]) => ["===TASK_START===", ...lines, "===TASK_END==="].join("\n");
const q3 = (line: string) => `„${line.replace(/^Aufgabe \d: /, "")}“ [Q3]`;
const step = (n: number, text: string, result: string, line: string) => `STEP_${n}: ${text} | RESULT: ${result} | ANCHOR: ${q3(line)}`;
/** The author's reply as the template asks: every result copied with its anchor, its P keys read off the request's PROCEDURES
 *  block; the copied fields stay German, only SELF_EXPLAIN is in his language (SK-12). */
function authorReply(request: string, why: string): string {
  const p = (name: string) => new RegExp(`(P\\d+): ${name}`).exec(request)?.[1] ?? "-";
  return [
    block("TASK: T1", "LABEL: Aufgabe 1", `PROCEDURE: ${p("t-Test")}`, "VARIANT: zweiseitig | ANCHOR: „Prüfen Sie zweiseitig auf dem 5-%-Niveau“ [Q1]",
      `STATEMENT: ${T1.join("\n")}`, `STATEMENT_ANCHOR: „${T1[3]}“ [P1]`, "TABLE: -", step(1, "Standardfehler der Differenz", "SE = 1,15", SOL[0]),
      step(2, "Freiheitsgrade", "df = 28", SOL[1]), step(3, "Prüfgröße", "t(28) = 2,35", SOL[2]), `FINAL: t(28) = 2,35 | ANCHOR: ${q3(SOL[2])}`,
      `INTERPRETATION: ${q3(SOL[3])}`, `SELF_EXPLAIN: ${why} | ANCHOR: ${q3(SOL[4])}`),
    block("TASK: T2", "LABEL: Aufgabe 2", `PROCEDURE: ${p("z-Standardisierung")}`, "VARIANT: -", `STATEMENT: ${T2.join("\n")}`, `STATEMENT_ANCHOR: „${T2[1]}“ [P1]`,
      "TABLE: -", step(1, "Abweichung vom Mittelwert", "d = 27", SOL[5]), step(2, "z-Wert", "z = 1,80", SOL[6]), `FINAL: z = 1,80 | ANCHOR: ${q3(SOL[6])}`,
      "INTERPRETATION: -", "SELF_EXPLAIN: -"),
    block("TASK: T3", "LABEL: Aufgabe 3", `PROCEDURE: ${p("z-Standardisierung")}`, "VARIANT: -", `STATEMENT: ${T3[0]}\n${T3[4]}`, `STATEMENT_ANCHOR: „${T3[4]}“ [P2]`,
      "TABLE:", ...T3.slice(1, 4), `FINAL: z = 2,14; p = .032 | ANCHOR: ${q3(SOL[7])}`, "INTERPRETATION: -", "SELF_EXPLAIN: -"),
  ].join("\n");
}
const WHY = { german: "Warum nimmt man hier den t-Test für unabhängige Stichproben?", english: "Why is the independent-samples t-test used here?" };

async function main() {
  const W = await openWorld("concept-procedure-8");
  const { prisma, mkUser } = W;
  try {
    const [S, { sheetCopies }, { introduceUnits }, { ITEM_SELECT, secretOf, unitBanks }, { selectItemForUnit }, { gradeAnswer }, { quoteOnPage }] = await Promise.all([
      import("../src/lib/quiz/concept-team-sheet"), import("../src/lib/concepts/concept-sheet-store"), import("../src/lib/concepts/concept-memory-store"),
      import("../src/lib/concepts/concept-items-store"), import("../src/lib/concepts/concept-item-select"), import("../src/lib/concepts/concept-attempt-grade"),
      import("../src/lib/concepts/concept-anchor"),
    ]);
    const [{ runDrainSlice, lanesFor }, { TEAM_ROLE_MODULES }, { moduleCodeOf }, { berlinDateOfDay, studyDayNumber }, { assembleMock }, { startMock }, { submitMock },
      { loadPlanData }, { accessForUser }, { fetchConceptLibrary }, { fetchLibrarySummary }] = await Promise.all([
      import("../src/lib/team/team-drain"), import("../src/lib/team/team-registry"), import("../src/lib/concepts/concept-facts"), import("../src/lib/concepts/concept-days"),
      import("../src/lib/concepts/concept-mock-blueprint"), import("../src/lib/concepts/concept-mock-store"), import("../src/lib/concepts/concept-mock-submit"),
      import("../src/lib/concepts/concept-plan-load"), import("../src/lib/access/access"), import("../src/lib/concepts/concept-queries"),
      import("../src/lib/concepts/concept-library-queries"),
    ]);
    const CODE = moduleCodeOf(SUBJ);
    const [SHEET_PDF, SOL_PDF] = [await deckPdf(SHEET), await deckPdf(SOLUTION)];
    const form = (language: string) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ semester: "1", subjectMain: SUBJ, language })) f.append(k, v);
      f.append("sheet", new File([new Uint8Array(SHEET_PDF)], "blatt4.pdf", { type: "application/pdf" }));
      f.append("solution", new File([new Uint8Array(SOL_PDF)], "loesung4.pdf", { type: "application/pdf" }));
      return f;
    };
    // His lecture with two Procedure-KIND concepts: the t-test with its unit and memory row, the z-standardisation without one.
    let n = 0;
    const world = async (language: "german" | "english") => {
      const u = await mkUser();
      await prisma.appConfig.update({ where: { userId: u }, data: { language, conceptsOverride: true } });
      const l = await prisma.conceptLecture.create({ data: { userId: u, uploadId: `vl-${++n}`, semester: 1, subjectMain: SUBJ, moduleCode: CODE, title: "Mittelwertsvergleiche",
        lane: "team", status: "ready", createdAt: at(-10) } });
      const concept = (name: string, tier: string) => prisma.concept.create({ data: { userId: u, lectureId: l.id, semester: 1, subjectMain: SUBJ, moduleCode: CODE,
        handle: `K${++n}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Procedure", tier } });
      const tt = await concept("t-Test für unabhängige Stichproben", "T1"), z = await concept("z-Standardisierung", "T2");
      const unit = (await prisma.conceptProcedure.create({ data: { userId: u, conceptId: tt.id, handle: "P1" } })).id;
      await introduceUnits(u, [{ unitKind: "procedure", unitId: unit, conceptId: tt.id, lectureId: l.id, semester: 1, subjectMain: SUBJ, moduleCode: CODE, tier: "T1" }], at(-5));
      return { u, tt, z, unit };
    };
    const DRAIN = {
      registry: TEAM_ROLE_MODULES as TeamRoleRegistry, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
      modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
    };
    const archive = async (a: { files: { name?: string }[] }) => {
      const urls = a.files.map((f, i) => `file:///archive/${++n}-${i}-${f.name}`);
      return { content: js({ fileUrl: urls[0] }), urls };
    };
    let hour = 0;
    /** One sheet through the request's checks, the stream and the drain it kicks (each run its own hour: the login paces per hour). */
    const sheetRun = async (userId: string, language: "german" | "english", answer: (request: string) => string) => {
      const clock = new ManualClock(T0 + 3 * HOUR * ++hour);
      const prep = await S.prepareSheet(userId, form(language), language);
      if (!prep.ok) throw new Error(prep.error);
      const jobId = await S.createSheetJob(userId, prep, language);
      const events: { event: string; data: Record<string, unknown> }[] = [], calls: string[] = [];
      const gen: TeamGenerate = async (call) => {
        calls.push(call.stepLabel);
        await clock.sleep(30_000);
        return { text: answer(call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n")), served: null };
      };
      let drain: Promise<unknown> | null = null;
      await drive(S.streamTeamSheet({ userId, jobId, language, ...prep, archive, deleteArchived: async () => {}, clock }, (event, data) => events.push({ event, data }),
        () => { drain = runDrainSlice(userId, clock, gen, DRAIN); }), clock);
      if (drain) await drive(drain, clock);
      return { jobId, events, calls, last: events[events.length - 1] };
    };
    const itemsOf = async (userId: string) => {
      const rows = await prisma.conceptItem.findMany({ where: { userId }, orderBy: { id: "asc" } });
      return rows.map((i) => ({ ...i, label: String(JSON.parse(i.payload).label), stage: /:(worked|faded:\d|full)$/.exec(i.dedupeKey)?.[1] ?? "?",
        unit: JSON.parse(i.targets).primary?.id as string }));
    };
    const stagesOf = (items: Awaited<ReturnType<typeof itemsOf>>) => ["Aufgabe 1", "Aufgabe 2", "Aufgabe 3"].map((l) => items.filter((i) => i.label === l).map((i) => i.stage).sort());
    const STAGES = [["faded:1", "faded:2", "full", "worked"], ["faded:1", "full", "worked"], ["full"]];

    // §1 the sheet run
    console.log("§1 the sheet run (real registry, scripted author)");
    const g = await world("german");
    const run = await sheetRun(g.u, "german", (r) => authorReply(r, WHY.german));
    const steps = run.events.filter((e) => e.event === "progress");
    check("events: job (engine team, its run), steps 1–4 in order, done — one author call (book §4.6)", run.events[0]?.event === "job" && run.events[0].data.engine === "team"
      && run.events[0].data.runId === run.jobId && eq(steps.map((e) => e.data.step), [1, 2, 3, 4]) && eq(run.calls, ["concept_team_procedure"])
      && String(steps[0]?.data.message).startsWith("Übungsblatt: 2 Seiten · Musterlösung: 3 Seiten gelesen") && String(steps[3]?.data.message).startsWith("8 Rechenaufgaben gebaut"), run.events);
    check("…done: „Übungsblatt gespeichert: 3 von 3 Aufgaben · 8 Rechenaufgaben“", run.last?.event === "done" && run.last.data.success === true && run.last.data.continued === false
      && run.last.data.message === "Übungsblatt gespeichert: 3 von 3 Aufgaben · 8 Rechenaufgaben", run.last);
    const summary = JSON.parse((await prisma.conceptRun.findUniqueOrThrow({ where: { id: run.jobId } })).summary).sheet;
    check("summary.sheet: 3 tasks taken, 8 items, 2 units, nothing skipped, its first due day", summary.tasks === 3 && summary.taken === 3 && summary.items === 8
      && summary.kept === 0 && summary.units === 2 && eq(summary.skipped, []) && summary.none === null && Number.isFinite(Date.parse(summary.firstDue)), summary);

    // §2 items, units, anchors
    console.log("§2 items, units, anchors");
    const items = await itemsOf(g.u);
    check("t-test: worked, faded:1, faded:2, full; z: worked, faded:1, full; output: full — live, built by code from the Musterlösung",
      eq(stagesOf(items), STAGES) && items.every((i) => i.status === "live" && i.family === "procedure" && i.authorRole === "author_procedure" && i.runId === run.jobId
        && i.form === i.stage.replace(/:\d$/, "") && i.cardKind === "Procedure" && i.lectureId !== null), items.map((i) => [i.label, i.stage, i.status]));
    const zUnits = await prisma.conceptProcedure.findMany({ where: { userId: g.u, conceptId: g.z.id } });
    const zUnit = zUnits[0]?.id;
    const author = await prisma.conceptTask.findFirst({ where: { runId: run.jobId, role: "author_procedure" } });
    const rows = await prisma.conceptMemory.findMany({ where: { userId: g.u, unitKind: "procedure" } });
    check("the missing unit introduced once (built by the author task), its memory row once; the t-test's unit and row reused",
      zUnits.length === 1 && zUnits[0].builtBy === author?.id && zUnits[0].status === "active" && (await prisma.conceptProcedure.count({ where: { userId: g.u } })) === 2
      && eq(rows.map((r) => r.unitId).sort(), [g.unit, zUnit].sort()) && rows.every((r) => r.ladderDueDate !== null && r.nextReviewDate !== null)
      && items.every((i) => i.unit === (i.label === "Aufgabe 1" ? g.unit : zUnit)), { zUnits, rows: rows.length });
    const solution = await prisma.conceptSource.findFirstOrThrow({ where: { userId: g.u, kind: "solution", uploadId: run.jobId } });
    const pages = await prisma.conceptSourcePage.findMany({ where: { sourceId: solution.id } });
    const keysOf = (s: ItemSecret): NumberKey[] => (s.family === "procedure" ? [...s.steps.flatMap((x) => x.result), ...s.final] : []);
    const keys = items.flatMap((i) => keysOf(secretOf(i) as ItemSecret));
    check("every number key's anchor located on its cited Musterlösung page (27 keys)", keys.length === 27 && keys.every((k) => {
      const page = pages.find((p) => p.page === k.page);
      return !!page && quoteOnPage(k.anchor ?? "", { ...page, sourceId: solution.id, tableText: page.tableText ?? "" }) !== null;
    }), keys.length);

    // §3 serving and grading
    console.log("§3 serving and grading");
    const id = (label: string, stage: string) => items.find((i) => i.label === label && i.stage === stage)?.id ?? "?";
    const first = (await unitBanks(g.u, [{ kind: "procedure", id: g.unit, conceptId: g.tt.id }])).get(`procedure:${g.unit}`);
    const sel = first ? selectItemForUnit(first.unit, { kind: "procedure", stage: "worked" }, first.bank, { today: studyDayNumber(at(1)) }) : null;
    check("the worked item served first (selectItemForUnit through unitBanks)", !!sel && "itemId" in sel && sel.itemId === id("Aufgabe 1", "worked"), sel);
    const faded = await prisma.conceptItem.findUniqueOrThrow({ where: { id: id("Aufgabe 1", "faded:1") }, select: ITEM_SELECT });
    const grade = (t: string) => gradeAnswer(faded, secretOf(faded) as ItemSecret, { itemId: faded.id, clientAttemptId: `c-${t}`, fields: { "s3.1": t }, confidence: null,
      guessed: false, dontKnow: false, answerMs: 60_000 }, { lexicon: null, exp: 0, chainLast: false });
    const [near, off] = [grade("2,36"), grade("2,37")];
    const cv = (x: typeof near) => (x.codeResult as { verdict?: string }).verdict;   // [owner, 2026-10-23] the AI grades it, code's reading its hint
    check("faded:1 asks t; „2,36“ for „2,35“ correct by code's reading (last digit), „2,37“ wrong", near.grader === "micro" && cv(near) === "correct"
      && off.grader === "micro" && cv(off) === "wrong", [near, off]);

    // §4 English, again, a failed author
    console.log("§4 an English account, the same sheet again, an author that never answers");
    const e = await world("english");
    const en = await sheetRun(e.u, "english", (r) => authorReply(r, WHY.english));
    const enItems = await itemsOf(e.u);
    const worked = enItems.find((i) => i.label === "Aufgabe 1" && i.stage === "worked");
    check("SK-12: an English account's run on the German sheet takes the same tasks (German copies, his question in English)",
      en.last?.data.message === "Exercise sheet saved: 3 of 3 tasks · 8 calculation items" && eq(stagesOf(enItems), STAGES)
      && worked?.text === T1.join("\n") && JSON.parse(worked.payload).selfExplain === WHY.english, en.last);
    const again = await S.prepareSheet(g.u, form("german"), "german");
    const sha = createHash("sha256").update(SHEET_PDF).digest("hex");
    check("the same sheet again → 409 before any spend (`sheetCopies.exists`)", !again.ok && again.status === 409 && again.error === "Dieses Übungsblatt ist schon in deiner Bibliothek."
      && (await sheetCopies(g.u, 1, SUBJ, sha)).exists, again);
    const f = await world("german");
    const bad = await sheetRun(f.u, "german", () => "Dazu kann ich nichts sagen.");
    check("SK-06: an author failing every attempt → the error, no item, no source, the job „error“", bad.calls.length >= 2 && bad.last?.event === "error"
      && bad.last.data.message === "Das Übungsblatt ließ sich nicht auswerten — nichts gespeichert. Bitte versuche es nochmal."
      && (await prisma.conceptItem.count({ where: { userId: f.u } })) === 0 && (await prisma.conceptSource.count({ where: { userId: f.u } })) === 0
      && (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: bad.jobId } })).status === "error", { calls: bad.calls, last: bad.last });

    // §5 the mock: the pool's 14-day sub-task rule (D60, SK-08), the calc and output slots, the open mock's hold (SK-07)
    console.log("§5 the mock");
    const [tFull, outFull, zFull] = [id("Aufgabe 1", "full"), id("Aufgabe 3", "full"), id("Aufgabe 2", "full")];
    await prisma.conceptItem.update({ where: { id: id("Aufgabe 1", "worked") }, data: { exposures: 1, lastServedAt: at(1) } });    // 20 days before the assembly
    await prisma.conceptItem.update({ where: { id: id("Aufgabe 2", "worked") }, data: { exposures: 1, lastServedAt: at(16) } });   // 5 days before
    const exam = await prisma.exam.create({ data: { userId: g.u, semester: 1, subjectMain: SUBJ, date: berlinDateOfDay(studyDayNumber(at(37))) } });
    await prisma.conceptModuleProfile.create({ data: { userId: g.u, semester: 1, subjectMain: SUBJ, moduleCode: CODE, examId: exam.id, formatMix: js({ calc: 50, output: 50 }),
      durationMin: 13, confirmedAt: at(0) } });
    const mock = await prisma.conceptMock.create({ data: { userId: g.u, semester: 1, subjectMain: SUBJ, moduleCode: CODE, examId: exam.id,
      plannedDay: berlinDateOfDay(studyDayNumber(at(30))), durationMin: 13 } });
    const slots = (await assembleMock(g.u, mock.id, at(21)))?.blueprint.slots ?? [];
    const unitOf = (item: string | null) => items.find((i) => i.id === item)?.unit;
    const statusOf = async (item: string) => { const r = await prisma.conceptItem.findUniqueOrThrow({ where: { id: item } }); return `${r.status}/${r.holdout}`; };
    check("the calc and output slots hold the never-seen t-test full item and the output item, one slot per unit, none for a model",
      eq(slots.map((s) => s.format), ["calc", "output"]) && eq(slots.map((s) => s.itemId).sort(), [tFull, outFull].sort())
      && slots.every((s) => !s.fresh && s.unitKind === "procedure" && s.unitId === unitOf(s.itemId)), slots);
    check("…both held out; counter-case: a sub-task served 5 days before the assembly is not held (z), one served 20 days before is (t-test)",
      eq(await Promise.all([tFull, outFull, zFull].map(statusOf)), ["holdout/true", "holdout/true", "live/false"]));
    const serves = async (now: Date) => {
      const D = await loadPlanData(g.u, now, studyDayNumber(now) + 60);
      const pick = (unit: string | undefined, stage: "worked" | "faded") => {
        const b = D.banks.get(`procedure:${unit}`);
        const s = b ? selectItemForUnit(b.unit, { kind: "procedure", stage }, b.bank, { today: studyDayNumber(now) }) : null;
        return s && "itemId" in s ? s.itemId : "need";
      };
      return [pick(g.unit, "worked"), pick(g.unit, "faded"), pick(zUnit, "worked")];
    };
    const ready = await serves(at(22));
    const sitting = await startMock(g.u, mock.id, 60, at(28));
    const running = await serves(at(28));
    const runde = "ok" in sitting ? null : sitting;
    const submitted = runde ? await submitMock(g.u, runde.id, new Date(at(28).getTime() + 20 * 60_000)) : null;
    const after = await serves(at(29));
    check("while the mock is ready or running (a paused sitting runs on) the t-test's worked and faded items are not served — z is",
      eq(ready, ["need", "need", id("Aufgabe 2", "worked")]) && !!runde && eq(running, ready), { ready, running });
    check("…after the submit they serve again", !!submitted && "ok" in submitted && submitted.ok === true
      && eq(after, [id("Aufgabe 1", "worked"), id("Aufgabe 1", "faded:1"), id("Aufgabe 2", "worked")]), after);

    // §6 the gate: a ladder account and an ungranted one
    console.log("§6 the gate");
    const ladder = await mkUser(), ungranted = await mkUser();
    await prisma.appConfig.update({ where: { userId: ladder }, data: { conceptsOverride: true, conceptEngine: "ladder" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId: ladder, uploadId: "vl-ladder", semester: 1, subjectMain: SUBJ, title: "VL 1", lane: "ladder", status: "ready" } });
    await prisma.concept.create({ data: { userId: ladder, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, handle: "K1", name: "t-Test", rank: "A", cardKind: "Procedure",
      card: js({ v: 1, definition: "t-Test: vergleicht zwei Mittelwerte.", evidence: ["Folie 3"], plans: ["-", "-", "-", "-", "-"] }) } });
    const [aL, aU, aT] = [await accessForUser(ladder), await accessForUser(ungranted), await accessForUser(g.u)];
    const route = fs.readFileSync(new URL("../src/app/api/concepts/sheet/route.ts", import.meta.url), "utf8");
    const order = ["{ status: 401 }", "if (!access.concepts)", "{ status: 403 }", 'if (access.conceptEngine !== "team")', '{ error: "engine" }, { status: 409 }',
      "canAffordModules(userId, 1)", "prepareSheet(userId, form, language)"].map((x) => route.indexOf(x));
    check("a ladder account → the route's 409 engine, ungranted → 403, both before any read or spend (the gate's order)", aL.concepts && aL.conceptEngine === "ladder"
      && !aU.concepts && aT.conceptEngine === "team" && order.every((x, i) => x >= 0 && (i === 0 || order[i - 1] < x)), { aL, aU, order });
    const ladderLib = await fetchConceptLibrary(ladder, at(0)), teamLib = await fetchLibrarySummary(g.u, at(0));
    check("…its library has no sheet section (no `procedures`); a team account's module card counts 2",
      !js(ladderLib).includes("procedures") && teamLib.modules.find((m) => m.subjectMain === SUBJ)?.procedures === 2);
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-8.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
