// @suite conceptrundeintro
// A new lecture's short NotebookLM brief before its first question (owner, 2026-11-29) — which intro shows, the view, the screen
/*
 * npm run test:conceptrundeintro — throwaway SQLite through the „Nur T1“ harness (tests/concept-t1-only-harness.ts), no dotenv, no
 * model call; statistics content only (root rule 12).
 *   §1 `runde-results.ts › introFor`, pure: the intro in the item's place, and every case without one
 *   §2 ConceptRunde: the intro stands in the item's place — the question, its chips and „Erst ansehen“ are not on the page
 *      until he goes on; without the prop the Runde is the one before; EN
 *   §3 on a database (`concept-runde-store.ts › startRunde`, `› fetchRunde`): no stored brief, no `intros`; with one, the lectures
 *      the Runde starts with their first questions' ids and the brief (no switch, no overview text); a lecture under way and a
 *      brief not finished carry none; nothing written
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { ANA, STAT, check, failures, memorySnapshot, withDb, world } from "./concept-t1-only-harness";
import { ConceptRunde } from "../src/components/concepts/ConceptRunde";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { introFor } from "../src/lib/concepts/runde-results";
import { INITIAL_RUNDE_STATE, rundeReducer, type RundeControls, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, RundeIntroView, RundeItemView, RundeView } from "../src/lib/concepts/study-views";

const HOUR = 3_600_000;
const show = (v: unknown) => JSON.stringify(v);
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// ── fixtures (statistics): a Runde of Statistik II that starts the lecture „Streuungsmaße“ (two first questions) beside a review
const NOW = "2026-11-10T09:00:00.000Z";
const noop = () => {};
const item = (id: string, o: Partial<RundeItemView>): RundeItemView => ({
  id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag",
  moduleCode: "M5", moduleName: "Statistik II", headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "",
  intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const N1 = item("n1", { text: "Wie heißt die mittlere quadratische Abweichung vom Mittelwert?", headerLecture: "VL 2 · Streuungsmaße", intake: true, criterion: { need: 2, have: 0 } });
const N2 = item("n2", { text: "Welches Streuungsmaß ist die Wurzel aus der Varianz?", headerLecture: "VL 2 · Streuungsmaße", intake: true, criterion: { need: 2, have: 0 } });
const REV = item("rev", { text: "Welcher Lagewert teilt die geordneten Werte in zwei Hälften?", headerLecture: "VL 1 · Lagemaße" });
const INTRO: RundeIntroView = { lectureId: "lec-streu", title: "Streuungsmaße", itemIds: ["n1", "n2"], brief: { id: "b1", format: "video" } };
const runde = (items: RundeItemView[], o: Partial<RundeView> = {}): RundeView => ({
  id: "r1", key: "3|Statistik II#1@2026-11-10", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: NOW, startedAt: NOW, endsAt: null, predicted: null,
  items, queue: items.map((i) => i.id), attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null, ...o,
});
const start = (r: RundeView, ...events: RundeEvent[]): RundeState => [{ type: "load" } as RundeEvent, { type: "loaded", runde: r } as RundeEvent, ...events].reduce(rundeReducer, INITIAL_RUNDE_STATE);
const att = (id: string, itemId: string): AttemptView => ({
  id, itemId, rundeId: "r1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct",
  verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family: "reverse_cue", concept: null }, gradedAt: null, seen: false,
});
const controls: RundeControls = {
  override: noop, regrade: noop, appeal: noop, report: noop, openTrust: noop, closeTrust: noop, start: noop, resume: noop, submit: noop, study: noop,
  next: noop, pause: noop, end: async () => {}, armDontKnow: noop, disarm: noop, goto: noop, openResult: noop, setDraft: noop, confirmImage: null,
};
const sheet = {
  individualAnswers: {}, setIndividualAnswers: noop, answerSketches: {}, setAnswerSketches: noop, openScribbles: {}, setOpenScribbles: noop,
  insertIntoAnswer: noop, scribbleEnabled: false,
  interactive: { active: false, currentIndex: -1, paused: false, phase: "idle" }, symbolCategories: [], symbolCategory: null, chooseSymbolCategory: noop,
  symbolBarDefaultOpen: false, symbolBarOpenByTask: {}, setSymbolOpenForTask: noop, chemRecents: [], chemEnabled: false, blockAnswerPaste: noop,
  answerElsRef: { current: {} }, lastAnswerTaskRef: { current: null }, revertGuardRef: { current: null }, lastChemFixRef: { current: null }, rememberFormula: noop,
} as unknown as ConceptDeskBundle["sheet"];
const render = (state: RundeState, o: { intro?: RundeIntroView | null; onDismissIntro?: (id: string) => void; language?: string } = {}) =>
  renderToStaticMarkup(createElement(ConceptRunde, { state, controls, drafts: {}, sheet, language: o.language ?? "german", openResultId: null, intro: o.intro, onDismissIntro: o.onDismissIntro }));

function pure() {
  console.log("§1 which intro shows");
  const r = runde([N1, REV, N2], { intros: [INTRO] });
  check("on a lecture's first question, about to answer: its intro", introFor(r, "n1", "answering", [])?.lectureId === "lec-streu" && introFor(r, "n2", "answering", [])?.lectureId === "lec-streu");
  check("he went on from it in this Runde: none, for any of its questions", introFor(r, "n1", "answering", ["lec-streu"]) === null && introFor(r, "n2", "answering", ["lec-streu"]) === null);
  check("another lecture's question (a review): none", introFor(r, "rev", "answering", []) === null);
  check("not while checking, under a verdict, after a send or in the summary", (["checking", "verdict", "sent", "summary", "loading", "idle"] as const).every((p) => introFor(r, "n1", p, []) === null));
  check("one of its first questions has an answer in this Runde: the lecture is under way — none", introFor({ ...r, attempts: [att("a1", "n2")] }, "n1", "answering", []) === null);
  check("a mock sitting never shows one; nor a Runde without intros, without a cursor or not loaded", introFor({ ...r, mode: "mock" }, "n1", "answering", []) === null
    && introFor(runde([N1]), "n1", "answering", []) === null && introFor(r, null, "answering", []) === null && introFor(null, "n1", "answering", []) === null);
}

function screen() {
  console.log("§2 the screen");
  const s = start(runde([N1, REV, N2], { intros: [INTRO] }));
  const plain = render(s), withIntro = render(s, { intro: INTRO, onDismissIntro: noop });
  const t = textOf(withIntro);
  check("the intro stands in the item's place: „Neue Vorlesung · Kurz-Brief“, the lecture, its brief as a video from the app's own address, „Los geht's“ and what follows",
    ["Neue Vorlesung · Kurz-Brief", "Streuungsmaße", "Los geht's", "Danach: 2 neue Fragen dazu"].every((x) => t.includes(x)) && withIntro.includes('data-runde-intro-brief="video"')
    && withIntro.includes('<video src="/api/concepts/notebooks/video?id=b1"') && !withIntro.includes("autoplay"), t.slice(0, 300));
  const asAudio = render(s, { intro: { ...INTRO, brief: { id: "b2", format: "audio" } }, onDismissIntro: noop });
  check("…an audio brief plays in an audio bar; the lecture's overview text is not on this screen (no steps, no „Kern:“)",
    asAudio.includes('<audio src="/api/concepts/notebooks/video?id=b2"') && !asAudio.includes("<video") && !t.includes("Kern:") && !t.includes("Phänomen") && !t.includes("Überblick"), textOf(asAudio).slice(0, 200));
  check("…and the question behind it is not on the page: no stem, no answer field, no chips, no „Erst ansehen“", !withIntro.includes("mittlere quadratische Abweichung") && !/<(input|textarea)\b/.test(withIntro)
    && !t.includes("noch 2× richtig") && !t.includes("Erst ansehen") && !t.includes("Neu noch"));
  check("the header keeps its place („1 von 3“, „Pause“); the item's action bar is not there (no „Prüfen“, no „Weiß ich nicht“), the intro's own bar is", t.includes("1 von 3")
    && withIntro.includes('aria-label="Runde pausieren"') && !t.includes("Prüfen") && !t.includes("Weiß ich nicht") && withIntro.includes('data-runde-intro-go=""') && !plain.includes("data-runde-intro"), t.slice(-160));
  check("one „Los geht's“ button, the intro marked for the screen", (withIntro.match(/data-runde-intro=""/g) ?? []).length === 1 && (withIntro.match(/>Los geht(&#x27;|')s<\/button>/g) ?? []).length === 1);
  check("without the prop — or without its handler — the Runde is the one before: the question, its chips, „Erst ansehen“", plain.includes("mittlere quadratische Abweichung")
    && textOf(plain).includes("Erst ansehen") && render(s, { intro: INTRO }) === plain && render(s, { intro: null, onDismissIntro: noop }) === plain);
  const checking = rundeReducer(s, { type: "submit" });
  check("it shows only while he is about to answer: once his answer is being checked the item stays on the page", checking.phase === "checking"
    && !render(checking, { intro: INTRO, onDismissIntro: noop }).includes("data-runde-intro") && render(checking, { intro: INTRO, onDismissIntro: noop }).includes("mittlere quadratische Abweichung"));
  const en = textOf(render(s, { intro: INTRO, onDismissIntro: noop, language: "english" }));
  check("EN: „New lecture · short brief“, „Let's go“, „Then: 2 new questions on it“", ["New lecture · short brief", "Let's go", "Then: 2 new questions on it"].every((x) => en.includes(x)), en.slice(0, 200));
}

async function onDatabase(db: PrismaClient, TUE: number, date: (d: number) => Date) {
  console.log("§3 what the Runde's view carries");
  const R = await import("../src/lib/concepts/concept-runde-store");
  /** A lecture's brief as the sweep leaves it: ready and stored unless told otherwise (`concept-lecture-brief.ts`). */
  const brief = (userId: string, lectureId: string, kind: "brief_video" | "brief_audio", o: Record<string, unknown> = {}) => db.conceptNotebook.create({ data: {
    userId, lectureId, kind, conceptId: "", title: "Brief", status: "ready", manual: true, instructions: "x", videoFile: "file:///brief.mp4", completedAt: now, ...o } });
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const A = await import("../src/lib/concepts/concept-attempts");
  const now = new Date(date(TUE).getTime() + 10 * HOUR);
  const w = await world(db, "intro", TUE, date);
  const fresh = { phase: "new", stability: 1, reps: 0, lastReviewAt: null, lastForm: null, lastCorrect: null };
  const s = await w.module(STAT), a = await w.module(ANA);
  const cue = (m: typeof STAT, lectureId: string, conceptId: string, factId: string, subject: string) => db.conceptItem.create({ data: {
    userId: w.userId, ...m, lectureId, conceptId, family: "reverse_cue", lane: "breadth", text: `Welcher Kennwert heißt ${subject}?`,
    secret: show({ family: "reverse_cue", key: { label: subject, ownerId: factId, slotType: "term", accept: [{ form: subject, origin: "key" }], pending: [] } }),
    targets: show({ facts: [factId], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: factId } }), dedupeKey: `intro:${factId}`, status: "live" } });
  // Statistik II: its lecture's line of argument, three new facts and one review; Analysis I: reviews only
  await db.conceptLecture.update({ where: { id: s.lecture.id }, data: { argument: show([{ step: "phenomenon", text: "Messwerte streuen um ihren Mittelwert", pages: [2] }]) } });
  const firstIds: string[] = [];
  for (const subject of ["Varianz", "Median", "Modus"]) {
    const f = await s.fact(subject, "T1", fresh);
    firstIds.push((await cue(STAT, s.lecture.id, s.base.id, f.factId, subject)).id);
  }
  const rev = await s.fact("Spannweite", "T1");
  await cue(STAT, s.lecture.id, s.base.id, rev.factId, "Spannweite");
  for (const subject of ["Folge", "Reihe"]) {
    const f = await a.fact(subject, "T1");
    await cue(ANA, a.lecture.id, a.base.id, f.factId, subject);
  }
  const before = await memorySnapshot(db, w.userId);
  const rounds = (await Q.fetchDayPlan(w.userId, now, { view: false })).rounds;
  const statKey = rounds.find((r) => r.subjectMain === "Statistik II")?.key ?? "", anaKey = rounds.find((r) => r.subjectMain === "Analysis I")?.key ?? "";

  const offView = await R.startRunde(w.userId, statKey, now);
  check("no brief (the default): the Runde's view carries no `intros` — also with „Überblick zuerst“ on", !!offView && !("intros" in offView) && offView.items.length === 4
    && (await db.appConfig.update({ where: { userId: w.userId }, data: { conceptOverviewFirst: true } })).conceptOverviewFirst
    && !("intros" in ((await R.fetchRunde(w.userId, offView.id, now)) ?? {})), offView ? Object.keys(offView) : null);
  await db.appConfig.update({ where: { userId: w.userId }, data: { conceptOverviewFirst: false } });
  const offJson = show(offView);

  const making = await brief(w.userId, s.lecture.id, "brief_audio", { status: "rendering", videoFile: null, completedAt: null });
  check("a brief still being made, or finished but not stored in the app yet: none", !("intros" in ((await R.fetchRunde(w.userId, offView?.id ?? "", now)) ?? {}))
    && !!(await db.conceptNotebook.update({ where: { id: making.id }, data: { status: "ready" } })) && !("intros" in ((await R.fetchRunde(w.userId, offView?.id ?? "", now)) ?? {})));
  const b1 = await brief(w.userId, s.lecture.id, "brief_video");
  const on = await R.fetchRunde(w.userId, offView?.id ?? "", now);
  const intro = on?.intros?.[0];
  check("its brief ready and stored: one intro — the lecture it starts, its three first questions (the review's id is not among them) and the brief; no switch, no overview text", on?.intros?.length === 1
    && intro?.lectureId === s.lecture.id && show([...(intro?.itemIds ?? [])].sort()) === show([...firstIds].sort()) && show(intro?.brief) === show({ id: b1.id, format: "video" })
    && intro?.title === "Statistik II: Grundbegriffe" && show(Object.keys(intro ?? {}).sort()) === show(["brief", "itemIds", "lectureId", "title"]), on?.intros);
  check("…and nothing else of the view moved", show({ ...on, intros: undefined, serverNow: undefined }) === show({ ...JSON.parse(offJson), serverNow: undefined }));
  const ana = await R.startRunde(w.userId, anaKey, now);
  check("a Runde of reviews only (Analysis I) carries none", !!ana && !("intros" in ana));

  check("no memory row was written by the views", (await memorySnapshot(db, w.userId)) === before);
  // he answers one of the lecture's first questions: the lecture is under way, its intro goes
  const res = await A.recordAttempt(w.userId, on?.id ?? "", { itemId: firstIds[0], clientAttemptId: "c-intro-1", text: "Varianz", confidence: null, guessed: false, dontKnow: false,
    answerMs: 20_000 }, new Date(now.getTime() + 60_000));
  const after = await R.fetchRunde(w.userId, on?.id ?? "", new Date(now.getTime() + 61_000));
  check("after his first answer to one of them: no intro any more (the lecture is under way)", res.ok && !!after && !("intros" in after), after?.intros);

  // A lecture is new once, not once per Runde: he ends this Runde, its other first questions come in the module's next
  // Runde — with no intro; a lecture he has answered nothing of yet (a second one, uploaded meanwhile) still gets its own.
  const s2 = await w.module(STAT);
  await db.conceptLecture.update({ where: { id: s2.lecture.id }, data: { title: "Statistik II: Zusammenhangsmaße", summary: "Zusammenhangsmaße beschreiben, wie zwei Merkmale gemeinsam variieren." } });
  await db.concept.update({ where: { id: s2.kern.id }, data: { name: "Korrelation" } });
  const secondIds: string[] = [];
  for (const subject of ["Kovarianz", "Korrelationskoeffizient"]) {
    const f = await s2.fact(subject, "T1", fresh);
    secondIds.push((await cue(STAT, s2.lecture.id, s2.base.id, f.factId, subject)).id);
  }
  const later = new Date(now.getTime() + 5 * 60_000);
  await R.endRunde(w.userId, on?.id ?? "", later);
  const nextKey = (await Q.fetchDayPlan(w.userId, later, { view: false })).rounds.find((r) => r.subjectMain === "Statistik II")?.key ?? "";
  const second = await R.startRunde(w.userId, nextKey, later);
  const held = second?.items.map((i) => i.id) ?? [];
  check("the module's next Runde holds the first lecture's other first questions and the second lecture's two",
    nextKey !== statKey && firstIds.slice(1).every((id) => held.includes(id)) && secondIds.every((id) => held.includes(id)), [nextKey, held.length]);
  check("…with no intro: the first lecture is under way since his answer in the earlier Runde, the second has no brief", !!second && !("intros" in second), second?.intros);
  const b2 = await brief(w.userId, s2.lecture.id, "brief_audio");
  const withSecond = await R.fetchRunde(w.userId, second?.id ?? "", later);
  check("…the second lecture's brief made: one intro only, its own (its two questions, the audio)",
    withSecond?.intros?.length === 1 && withSecond.intros[0].lectureId === s2.lecture.id && show([...withSecond.intros[0].itemIds].sort()) === show([...secondIds].sort())
    && show(withSecond.intros[0].brief) === show({ id: b2.id, format: "audio" }), withSecond?.intros);

  await db.conceptNotebook.delete({ where: { id: b2.id } });
  const gone = await R.fetchRunde(w.userId, second?.id ?? "", later);
  check("its brief gone again: none", !!gone && !("intros" in gone));

  // two lectures a Runde starts at once: two intros, each with its own questions
  const w2 = await world(db, "intro-two", TUE, date);
  const p1 = await w2.module(STAT), p2 = await w2.module(STAT);
  await db.conceptLecture.update({ where: { id: p2.lecture.id }, data: { title: "Statistik II: Zusammenhangsmaße" } });
  const cue2 = (lectureId: string, conceptId: string, factId: string, subject: string) => db.conceptItem.create({ data: {
    userId: w2.userId, ...STAT, lectureId, conceptId, family: "reverse_cue", lane: "breadth", text: `Welcher Kennwert heißt ${subject}?`,
    secret: show({ family: "reverse_cue", key: { label: subject, ownerId: factId, slotType: "term", accept: [{ form: subject, origin: "key" }], pending: [] } }),
    targets: show({ facts: [factId], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: factId } }), dedupeKey: `intro2:${factId}`, status: "live" } });
  const ids1: string[] = [], ids2: string[] = [];
  for (const subject of ["Varianz", "Median"]) { const f = await p1.fact(subject, "T1", fresh); ids1.push((await cue2(p1.lecture.id, p1.base.id, f.factId, subject)).id); }
  for (const subject of ["Kovarianz", "Korrelationskoeffizient"]) { const f = await p2.fact(subject, "T1", fresh); ids2.push((await cue2(p2.lecture.id, p2.base.id, f.factId, subject)).id); }
  await brief(w2.userId, p1.lecture.id, "brief_video");
  await brief(w2.userId, p2.lecture.id, "brief_audio");
  const key2 = (await Q.fetchDayPlan(w2.userId, now, { view: false })).rounds[0]?.key ?? "";
  const two = await R.startRunde(w2.userId, key2, now);
  const byLecture = new Map((two?.intros ?? []).map((i) => [i.lectureId, [...i.itemIds].sort()]));
  check("a Runde that starts two lectures with a brief each carries two intros, each with its own first questions", two?.intros?.length === 2
    && show(byLecture.get(p1.lecture.id)) === show([...ids1].sort()) && show(byLecture.get(p2.lecture.id)) === show([...ids2].sort()), two?.intros?.map((i) => [i.title, i.itemIds.length]));
}

async function main() {
  pure();
  screen();
  await withDb(async (db) => {
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    await onDatabase(db, dayOfIso("2026-11-10"), berlinDateOfDay);
  });
  console.log(failures() ? `\n${failures()} test(s) failed.` : "\nAll Runde-intro tests passed.");
  process.exit(failures() ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
