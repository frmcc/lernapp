// @suite conceptattachdb
/**
 * „Prüffragen der Folien nachlesen“ (owner, 2026-11-17), part 12 — a team upload's own check questions read again and
 * mapped like an attached Kontrollfragen file (`src/lib/concepts/concept-attach-deck.ts`), run with
 * `npm run test:conceptattachdb`. A throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call: the REAL
 * request half, drain, executor, goal and attach IO and reducers on scripted replies; statistics only (root rule 12).
 *   §30 the request: the row without a file, its run with ONE goal reader task; the lecture's refusals; a second read 409
 *   §31 through the drain: one goal reader call, then the two attach passes — the verified questions as the row's page,
 *       the mapping, the focus; the card says `deck`; „Neu zuordnen“ maps the stored page again without reading
 *   §32 no check question on the slides: one call, an empty mapping of the generation, nothing moved; a failed read is
 *       „Nochmal versuchen“
 *   §33 the whole module: one row and one run per ready upload, a building lecture left out, a second tap starts none
 *   §34 the surface: the lecture's button only while the view offers it; the module card's button only with its handler
 */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MOD, check, drive, failures, openDb, world } from "./concept-attach-db-harness";
import { ManualClock } from "./team-upload-harness";
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";

const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");
const js = (x: unknown) => JSON.stringify(x);
const Q1 = "Welche fünf Skalenniveaus gibt es?";
const Q2 = "Was teilt der Median?";
const O1 = "Sie können die Varianz einer Stichprobe berechnen.";
/** The goal reader's reply: an objective, the two questions of the slides, and one it invented (code drops it). */
const GOALS = [
  B("OBJECTIVE", "PAGE: 5", `TEXT: ${O1}`),
  B("QUESTION", "PAGE: 6", `QUESTION: ${Q1}`, "ANSWER: -", "ANSWER_PAGE: -"),
  B("QUESTION", "PAGE: 6", `QUESTION: ${Q2}`, "ANSWER: -", "ANSWER_PAGE: -"),
  B("QUESTION", "PAGE: 6", "QUESTION: Wie schätzt man eine Regressionsgerade?", "ANSWER: -", "ANSWER_PAGE: -"),
  B("SUMMARY", "OBJECTIVES: 1", "QUESTIONS: 3"),
].join("\n");
const NO_QUESTIONS = [B("OBJECTIVE", "PAGE: 5", `TEXT: ${O1}`), B("SUMMARY", "OBJECTIVES: 1", "QUESTIONS: 0")].join("\n");
/** The attach reader's reply over the row's page, its units named (resolved to the call's own U handles). */
const MAPPING = [
  B("QUESTION", "NO: 1", "PAGE: 1", `QUESTION: ${Q1}`, "MARKER: -", "SOLUTION_PAGE: -", "SLIDES: D2", "UNITS: {{^@· Skalenniveaus ·}}"),
  B("QUESTION", "NO: 2", "PAGE: 1", `QUESTION: ${Q2}`, "MARKER: -", "SOLUTION_PAGE: -", "SLIDES: D3", "UNITS: {{^@· Median ·}}"),
  B("SUMMARY", "QUESTIONS: 2", "PARTS: 0", "STATEMENTS: 0", "EXTRAS: 0"),
].join("\n");

async function main() {
  const db = await openDb("concept-attach-db-12");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-12.ts: the slides' own check questions read again): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  for (const k of ["GCS_BUCKET_NAME", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
  const store = await import("../src/lib/concepts/concept-attach-store");
  const deck = await import("../src/lib/concepts/concept-attach-deck");
  const { mappingOf } = await import("../src/lib/concepts/concept-attach");
  const { attachPagesOf } = store;
  const { startDeckAttach, isDeckForm } = await import("../src/lib/quiz/concept-team-attach");
  const { startDeckAttachModule } = await import("../src/lib/quiz/concept-team-seminar");
  const { attachView } = await import("../src/lib/concepts/concept-attach-queries");
  const { ATTACH_TEXT } = await import("../src/lib/concepts/concept-attach-view");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");

  /** One account: a ready team lecture with six slides (the last two its objectives and its Reflexionsfragen), three
   *  concepts with a spaced T2 fact row each. */
  async function scene(tag: string) {
    const w = await world(prisma, tag);
    const { T, at, date, userId } = w;
    const L1 = await w.lecture(T - 14, "Messen und Skalenniveaus");
    await prisma.conceptLecture.update({ where: { id: L1.id }, data: { buildState: "ready" } });
    const src = await prisma.conceptSource.create({
      data: { userId, uploadId: L1.uploadId, ordinal: 1, name: "VL2.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 6, semester: MOD.semester, subjectMain: MOD.subjectMain, sha256: `sha-${tag}` },
    });
    const SLIDE = ["Messen und Skalenniveaus", "Die fünf Skalenniveaus: Nominal, Ordinal, Intervall, Verhältnis und Absolut.",
      "Der Median teilt die geordneten Werte in zwei Hälften.", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.",
      `Unsere Lernziele für heute\n${O1}`, `Reflexionsfragen\n1. ${Q1}\n2. ${Q2}`];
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
    const form = (o: Record<string, string> = {}) => { const f = new FormData(); for (const [k, v] of Object.entries({ lectureId: L1.id, deck: "1", language: "german", ...o })) f.append(k, v); return f; };
    const drainOpts = {
      registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
      modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
    };
    const drain = (gen: TeamGenerate) => drive(runDrainSlice(userId, clock, gen, drainOpts), clock);
    const focusOf = async () => Object.fromEntries(await Promise.all(Object.entries(rows).map(async ([name, id]) => {
      const r = await prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
      return [name, `${r.focus || "-"}:${r.sweepOnly ? "sweep" : "spaced"}`];
    })));
    const attachment = () => prisma.conceptAttachment.findFirstOrThrow({ where: { userId } });
    const tasks = async () => (await prisma.conceptTask.findMany({ where: { run: { userId, kind: "attach" } }, orderBy: [{ createdAt: "asc" }, { key: "asc" }] })).map((t) => [t.role, t.status]);
    const status = async () => { const a = await attachment(); return store.attachStatusOf(a, a.runId ? await prisma.conceptRun.findUnique({ where: { id: a.runId } }) : null); };
    return { w, userId, L1, src, ids, form, drain, focusOf, attachment, tasks, status, now, clock };
  }
  const UNTOUCHED = { Skalenniveaus: "-:spaced", Median: "-:spaced", Varianz: "-:spaced" };

  console.log("§30 the request");
  {
    const s = await scene("request");
    check("the form: `deck=1` names the read, a file form does not", isDeckForm(s.form()) && !isDeckForm(s.form({ deck: "0" })) && !isDeckForm(null));
    const bad = await startDeckAttach(s.userId, s.form({ lectureId: "no such/id" }), s.now());
    const other = await world(prisma, "stranger");
    const notHis = await startDeckAttach(other.userId, s.form(), s.now());
    check("a malformed lecture id 400, another account's lecture 404 — nothing written", !bad.ok && bad.status === 400 && !notHis.ok && notHis.status === 404
      && (await prisma.conceptAttachment.count()) === 0);
    await prisma.conceptLecture.update({ where: { id: s.L1.id }, data: { buildState: "building" } });
    const building = await startDeckAttach(s.userId, s.form(), s.now());
    await prisma.conceptLecture.update({ where: { id: s.L1.id }, data: { buildState: "ready", lane: "ladder" } });
    const ladder = await startDeckAttach(s.userId, s.form(), s.now());
    await prisma.conceptLecture.update({ where: { id: s.L1.id }, data: { lane: "team" } });
    check("a lecture still building or no team lecture: 409 with the section's sentence", !building.ok && building.status === 409 && building.error === ATTACH_TEXT.building.de
      && !ladder.ok && ladder.status === 409 && ladder.error === ATTACH_TEXT.notTeam.de, [building, ladder]);

    const made = await startDeckAttach(s.userId, s.form(), s.now());
    const a = await s.attachment();
    const runTasks = made.ok ? await prisma.conceptTask.findMany({ where: { runId: made.runId } }) : [];
    const run = made.ok ? await prisma.conceptRun.findUniqueOrThrow({ where: { id: made.runId } }) : null;
    check("the row: Kontrollfragen without a file — format deck, one per upload by its key, no page yet, named for the card; the run named on it",
      made.ok && made.lectureId === s.L1.id && a.kind === "kontrollfragen" && a.format === deck.DECK_FORMAT && a.sha256 === deck.deckAttachSha(s.L1.uploadId)
      && a.pages === "[]" && a.pageCount === 0 && a.name === deck.DECK_NAME.german && a.runId === made.runId && a.mapping === "" && a.scope === "upload", a);
    check("its run: kind attach under the attachment's period key and cap, ONE task — the goal reader over the upload's file, carrying the row",
      run?.kind === "attach" && run.periodKey === store.attachPeriodKey(a.id, 1) && runTasks.length === 1 && runTasks[0].role === "goal_reader"
      && js(JSON.parse(runTasks[0].input)) === js({ uploadId: s.L1.uploadId, sources: [{ sourceId: s.src.id, pageCount: 6, name: "VL2.pdf" }], attach: { attachmentId: a.id, gen: 1 } }),
      runTasks.map((t) => [t.role, t.input]));
    check("…while it reads the card says mapping, and no row moved", (await s.status()) === "mapping" && js(await s.focusOf()) === js(UNTOUCHED));
    const offered = async (userId: string, lectureId: string) => (await attachView(userId, lectureId, { uniPortal: false, now: s.now() }))?.deckOffered === true;
    const fresh = await scene("offer");
    check("the view offers the read while the upload has no deck row, and no more once it has one", (await offered(fresh.userId, fresh.L1.id)) && !(await offered(s.userId, s.L1.id)));
    const again = await startDeckAttach(s.userId, s.form(), s.now());
    const english = await startDeckAttach(s.userId, s.form({ language: "english" }), s.now());
    check("a second read of the same upload: 409 in the request's language, still one row", !again.ok && again.status === 409 && again.error === ATTACH_TEXT.deckDuplicate.de
      && !english.ok && english.error === ATTACH_TEXT.deckDuplicate.en && (await prisma.conceptAttachment.count({ where: { userId: s.userId } })) === 1);
  }

  console.log("§31 through the drain: one read, two passes");
  {
    const s = await scene("drain");
    const made = await startDeckAttach(s.userId, s.form(), s.now());
    if (!made.ok) throw new Error("start");
    const fake = scriptedGenerate({ "goal_reader:default": GOALS, "attach_reader:default": MAPPING });
    await s.drain(fake);
    const a = await s.attachment();
    const page = attachPagesOf(a.pages);
    check("three calls: the goal reader once, then the two attach passes — every task done",
      js(fake.calls.map((c) => c.role)) === js(["goal_reader", "attach_reader", "attach_reader"]) && js(await s.tasks()) === js([["goal_reader", "done"], ["attach_reader", "done"], ["attach_reader", "done"]]),
      { calls: fake.calls.map((c) => c.role), tasks: await s.tasks() });
    check("the row's one page: the questions that stand on the slides, numbered, verbatim — never the invented one, never an objective",
      page.length === 1 && page[0].page === 1 && page[0].title === deck.DECK_NAME.german && page[0].text === `1. ${Q1}\n2. ${Q2}` && a.pageCount === 1, page);
    const m = mappingOf(a.mapping);
    check("the mapping: both questions with their units, both passes settled; status ready",
      js(m?.questions.map((q) => [q.text, q.units])) === js([[Q1, [s.ids.Skalenniveaus]], [Q2, [s.ids.Median]]]) && js(m?.passes) === js([1, 2]) && (await s.status()) === "ready", m);
    check("the focus as a Kontrollfragen file's: what the questions ask in front, the rest of the lecture behind",
      js(await s.focusOf()) === js({ Skalenniveaus: "fg:spaced", Median: "fg:spaced", Varianz: "bg:sweep" }), await s.focusOf());
    const view = await attachView(s.userId, s.L1.id, { uniPortal: false, now: s.now() });
    const card = view?.attachments[0];
    check("the card: marked `deck`, named for the slides, its questions with their concepts; a file's card carries no such key",
      view?.attachments.length === 1 && card?.deck === true && card.name === deck.DECK_NAME.german && card.kind === "kontrollfragen" && card.status === "ready"
      && js(card.questions.map((q) => q.concepts.map((c) => c.name))) === js([["Skalenniveaus"], ["Median"]]), card);

    const remap = await store.remapAttach(s.userId, a.id, "german", s.now());
    const second = scriptedGenerate({ "attach_reader:default": MAPPING });
    await s.drain(second);
    check("„Neu zuordnen“: the stored page mapped again by two passes — the slides are not read again", remap.ok && remap.started
      && js(second.calls.map((c) => c.role)) === js(["attach_reader", "attach_reader"]) && mappingOf((await s.attachment()).mapping)?.gen === 2 && (await s.status()) === "ready",
      second.calls.map((c) => c.role));
    const gone = await store.detachAttach(s.userId, a.id, s.now());
    check("„Entfernen“: the row gone, every row back as it was; the slides can be read again", gone.ok && (await prisma.conceptAttachment.count({ where: { userId: s.userId } })) === 0
      && js(await s.focusOf()) === js(UNTOUCHED) && (await startDeckAttach(s.userId, s.form(), s.now())).ok, await s.focusOf());
  }

  console.log("§32 no question, a failed read");
  {
    const s = await scene("none");
    const made = await startDeckAttach(s.userId, s.form(), s.now());
    if (!made.ok) throw new Error("start");
    const fake = scriptedGenerate({ "goal_reader:default": NO_QUESTIONS });
    await s.drain(fake);
    const a = await s.attachment();
    const view = await attachView(s.userId, s.L1.id, { uniPortal: false, now: s.now() });
    check("no check question on the slides: one call, no pass; an empty mapping of the generation — ready, the guard's line, nothing moved",
      fake.calls.length === 1 && js(await s.tasks()) === js([["goal_reader", "done"]]) && js(mappingOf(a.mapping)) === js({ gen: 1, uploads: [s.L1.uploadId], questions: [], statements: [], extras: [] , dropped: 0 })
      && a.pages === "[]" && (await s.status()) === "ready" && view?.attachments[0]?.guardOff === true && js(await s.focusOf()) === js(UNTOUCHED),
      { calls: fake.calls.length, tasks: await s.tasks(), mapping: a.mapping, focus: await s.focusOf() });

    const f = await scene("failed");
    const started = await startDeckAttach(f.userId, f.form(), f.now());
    if (!started.ok) throw new Error("start");
    await f.drain(scriptedGenerate({ "goal_reader:default": "!throw payload not CLI-servable (scripted)" }));
    const failed = await f.status();
    const retry = await store.retryAttach(f.userId, (await f.attachment()).id, f.now());
    const good = scriptedGenerate({ "goal_reader:default": GOALS, "attach_reader:default": MAPPING });
    await f.drain(good);
    check("a read that failed for good: the card says failed, nothing moved; „Nochmal versuchen“ reads again and the passes follow",
      failed === "failed" && retry.ok && retry.started && js(good.calls.map((c) => c.role)) === js(["goal_reader", "attach_reader", "attach_reader"]) && (await f.status()) === "ready"
      && js(await f.focusOf()) === js({ Skalenniveaus: "fg:spaced", Median: "fg:spaced", Varianz: "bg:sweep" }), { failed, retry, calls: good.calls.map((c) => c.role), focus: await f.focusOf() });
  }

  console.log("§33 the whole module");
  {
    const s = await scene("module");
    const deckOf = async (title: string, day: number, buildState: string) => {
      const l = await s.w.lecture(day, title);
      await prisma.conceptLecture.update({ where: { id: l.id }, data: { buildState } });
      const src = await prisma.conceptSource.create({
        data: { userId: s.userId, uploadId: l.uploadId, ordinal: 1, name: `${title}.pdf`, mimeType: "application/pdf", format: "pdf", pageCount: 2, semester: MOD.semester, subjectMain: MOD.subjectMain, sha256: `sha-${title}` },
      });
      await prisma.conceptSourcePage.createMany({ data: [title, `Reflexionsfragen\n1. ${Q2}`].map((text, i) => ({ sourceId: src.id, userId: s.userId, page: i + 1, title: i ? "" : text, text })) });
      return l;
    };
    const L2 = await deckOf("Lagemaße", s.w.T - 7, "ready"), L3 = await deckOf("Streuung", s.w.T - 2, "building");
    const form = (o: Record<string, string> = {}) => { const f = new FormData(); for (const [k, v] of Object.entries({ semester: String(MOD.semester), subjectMain: MOD.subjectMain, deck: "1", language: "german", ...o })) f.append(k, v); return f; };
    const first = await startDeckAttachModule(s.userId, form(), s.now());
    const rows = await prisma.conceptAttachment.findMany({ where: { userId: s.userId }, orderBy: { createdAt: "asc" } });
    const goalTasks = await prisma.conceptTask.findMany({ where: { run: { userId: s.userId, kind: "attach" } } });
    check("every ready upload of the module gets its row and its run of one goal reader task; the lecture still building none",
      first.ok && first.started === 2 && first.skipped === 0 && js(rows.map((r) => r.uploadId).sort()) === js([s.L1.uploadId, L2.uploadId].sort())
      && rows.every((r) => r.format === deck.DECK_FORMAT && r.runId) && goalTasks.length === 2 && goalTasks.every((t) => t.role === "goal_reader")
      && !rows.some((r) => r.uploadId === L3.uploadId), { first, rows: rows.map((r) => [r.uploadId, r.format]) });
    const second = await startDeckAttachModule(s.userId, form(), s.now());
    check("a second tap starts none: both are read already", second.ok && second.started === 0 && second.skipped === 2
      && (await prisma.conceptAttachment.count({ where: { userId: s.userId } })) === 2, second);
    const bad = await startDeckAttachModule(s.userId, form({ semester: "x" }), s.now());
    const empty = await startDeckAttachModule(s.userId, form({ subjectMain: "Analysis I" }), s.now());
    check("no module in the form 400; a module without a team lecture 409 with the seminar's sentence", !bad.ok && bad.status === 400 && !empty.ok && empty.status === 409
      && empty.error === ATTACH_TEXT.seminarNoLecture.de, [bad, empty]);
  }

  console.log("§34 the surface");
  {
    const { ConceptAttachSection } = await import("../src/components/concepts/ConceptAttach");
    const { ConceptModuleCard } = await import("../src/components/concepts/ConceptModuleCard");
    type SectionProps = import("../src/components/concepts/ConceptAttach").ConceptAttachSectionProps;
    type CardProps = import("../src/components/concepts/ConceptModuleCard").ConceptModuleCardProps;
    const noop = () => {};
    const view = (o: Record<string, unknown> = {}) => ({ lectureId: "L1", uniPortal: false, pollMs: null, max: 4, topics: [{ id: "L1", title: "Skalenniveaus" }], attachments: [],
      focus: { fg: [], bg: [], lifted: 0, kernWithout: [], kernSuggest: [] }, exam: null, noExam: false, ...o });
    const section = (v: Record<string, unknown>, language = "german", sending = false) => renderToStaticMarkup(h(ConceptAttachSection, { lectureId: "L1", language, onSegment: noop,
      attach: { view: view(v), loadState: "ok", kind: null, file: null, uniDid: null, uniOpen: false, uniLoading: false, sending, formError: null, cardError: null, busyIds: [],
        removeArmedId: null, pickKind: noop, pickFile: noop, pickUni: noop, toggleUni: async () => {}, attach: async () => {}, readDeck: async () => {}, setFocus: async () => {},
        remap: async () => {}, retry: async () => {}, remove: noop, reload: noop } as unknown as SectionProps["attach"] }));
    const button = (html: string) => /<button[^>]*data-tap="attach:deck"[^>]*>[^<]*<\/button>/.exec(html)?.[0] ?? "";
    check("the lecture's section: „Prüffragen der Folien nachlesen“ with its line only while the view offers it — both languages; waiting while a request is under way",
      button(section({ deckOffered: true })).includes(">Prüffragen der Folien nachlesen<") && section({ deckOffered: true }).includes("wie angehängte Kontrollfragen (drei KI-Aufrufe)")
      && button(section({})) === "" && button(section({ deckOffered: true }, "english")).includes(">Read the slides&#x27; check questions<")
      && button(section({ deckOffered: true }, "german", true)).includes('aria-disabled="true"'), button(section({ deckOffered: true })));
    const summary = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 1, exams: [], profile: "confirmed", openProposals: 0, dormant: false,
      predecessor: null, backfillable: 0, backfill: null } as unknown as CardProps["module"];
    const rows = { details: {}, loadingDetails: new Set(), openLectures: new Set(), onToggle: noop, segments: {}, onSegment: noop, builds: null, revealed: new Set(), onReveal: noop,
      onTrack: noop, capBlocked: {}, onRebuild: noop, onRetryBuild: noop, confirmingDeleteId: null, onDelete: noop, onStop: noop, stopArmedId: null, onResume: noop } as unknown as CardProps["rows"];
    const card = (o: Partial<CardProps>) => renderToStaticMarkup(h(ConceptModuleCard, { module: summary, lectures: [], language: "german", sections: { exam: true, lectures: false }, onSection: noop,
      focused: false, exam: "EXAM", onRebuildAll: noop, onFillProfile: noop, rows, onT1Only: noop, onFocusOnly: noop, onGoalsOnly: noop, ...o }));
    const with_ = card({ onReadDecks: noop });
    check("the module card: its button below the switches only with its handler, busy with them",
      with_.indexOf('data-tap="goals-only"') > 0 && with_.indexOf('data-tap="goals-only"') < with_.indexOf('data-tap="decks-read"') && with_.includes("Drei KI-Aufrufe je Vorlesung")
      && !card({}).includes('data-tap="decks-read"') && /<button[^>]*data-tap="decks-read"[^>]*aria-busy="true"|<button[^>]*aria-busy="true"[^>]*data-tap="decks-read"/.test(card({ onReadDecks: noop, t1OnlyBusy: true })));
  }

  console.log("the pure half");
  check("deckPagesOf: one page, the questions numbered in order", js(deck.deckPagesOf([{ text: Q1 }, { text: Q2 }], "Prüffragen der Folien"))
    === js([{ page: 1, title: "Prüffragen der Folien", text: `1. ${Q1}\n2. ${Q2}`, tableText: "", textless: false }]));
}

main().catch((err) => { console.error(err); process.exit(1); });
