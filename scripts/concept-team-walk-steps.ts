// dev · Konzept-Lernen walkthrough (P16): the week's helpers and first steps — Klausur, profile, VL 1, the first Runde, VL 2, the sheet
/**
 * The scenario of `scripts/concept-team-walkthrough.ts`, step by step, each at its own Berlin instant
 * (at least an hour from 00:00 and from 04:00 — the P15 lesson; never 03:00–05:00), with the helpers every
 * step shares. Monday: the Klausur, the module profile, VL 1 (its questions are due from Tuesday);
 * Tuesday: the night run, the first Runde (his key, a wrong term, „Weiß ich nicht“, a sentence — the AI grades
 * the typed three in one call after their hold —, an Einspruch), VL 2 and the linker's SAME_AS proposal, the
 * Übungsblatt with its Musterlösung, the profile confirmed. The worked item's Runde, the later steps, the
 * --real list and the report: `scripts/concept-team-walk-steps-2.ts`.
 */
import fs from "node:fs";
import path from "node:path";
import { berlinInstant, berlinWall, clearOfDayEdges, type WalkClock, type WalkMode } from "./concept-team-walk-env";
import type { WalkResponse, WalkWorld } from "./concept-team-walk-world";

export const SUBJECT = "Statistik I";
export const SEMESTER = 1;
export type DayName = "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
const DAY_INDEX: Record<DayName, number> = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5 };

export interface ScenarioDays {
  /** yyyy-mm-dd of each day of the week. */
  iso: Record<DayName, string>;
  /** The instant the walk starts at (Monday 09:30). */
  first: number;
  instant(day: DayName, hour: number, minute?: number): number;
}

/** yyyy-mm-dd plus whole days (UTC arithmetic). */
export function isoPlus(iso: string, days: number): string {
  return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + days)).toISOString().slice(0, 10);
}

/** The term the walk's week lies in (the planner's: `src/lib/concepts/concept-calendar.ts › TERM_WS2026`). */
export interface WalkTerm { start: string; lectureEnd: string; breakFrom: string; breakTo: string }
/** A week of the term to fall back on when no coming week fits (the walk then runs in the past). */
export const FALLBACK_MONDAY = "2026-11-09";
/** The Klausur the walk enters lies this many days after its Monday. */
export const EXAM_AFTER_DAYS = 18;

/** Does the week starting `monday`, with its Klausur 18 days later, lie in the term's lecture time outside the Christmas break? */
export function weekFits(monday: string, term: WalkTerm): boolean {
  const end = isoPlus(monday, EXAM_AFTER_DAYS);
  return monday >= term.start && end <= term.lectureEnd && (end < term.breakFrom || monday > term.breakTo);
}

/**
 * The scenario's week, Monday to Saturday: the first Monday at least two days after the real Berlin date
 * (the clock then only moves forward) whose week and Klausur fit the term's lecture time and skip its
 * Christmas break — within 26 weeks, else `FALLBACK_MONDAY`. Every instant asked for is checked against the
 * bound (an hour from 00:00 and 04:00 Berlin).
 */
export function scenarioDays(realNow: number, term: WalkTerm): ScenarioDays {
  const today = berlinWall(realNow).day;
  let monday = isoPlus(today, 2);
  while (new Date(`${monday}T12:00:00Z`).getUTCDay() !== 1) monday = isoPlus(monday, 1);
  for (let weeks = 0; weeks < 26 && !weekFits(monday, term); weeks++) monday = isoPlus(monday, 7);
  if (!weekFits(monday, term)) monday = FALLBACK_MONDAY;
  const iso = Object.fromEntries((Object.keys(DAY_INDEX) as DayName[]).map((d) => [d, isoPlus(monday, DAY_INDEX[d])])) as Record<DayName, string>;
  const instant = (day: DayName, hour: number, minute = 0) => {
    const at = berlinInstant(iso[day], hour, minute);
    if (!clearOfDayEdges(at)) throw new Error(`walkthrough: ${day} ${hour}:${minute} lies within an hour of 00:00 or 04:00 Berlin`);
    return at;
  };
  return { iso, first: instant("mon", 9, 30), instant };
}

/** What the steps share. */
export interface WalkState {
  examId?: string;
  profileId?: string;
  moduleCode?: string;
  lecture1?: string;
  run1?: string;
  lecture2?: string;
  sheetRun?: string;
  mockId?: string;
  proposalId?: string;
  /** --real: the Runde the walk answers in. */
  realRunde?: string;
  /** The last day view read (the report's final plan). */
  lastDay?: unknown;
}

export interface WalkCtx {
  w: WalkWorld;
  clock: WalkClock;
  mode: WalkMode;
  /** --real: the owner's statistics PDF. */
  pdf: string | null;
  days: ScenarioDays;
  state: WalkState;
  log(line: string): void;
  /** Record one check; false when it failed (the walk goes on, the report lists it). */
  check(name: string, ok: boolean, detail?: unknown): boolean;
}

/** One step: its name, its Berlin instant, its run. `firstPath`: --real gives it the first path's budget (upload through
 *  the first items), every other step the later one. */
export interface WalkStep { name: string; day: DayName; hour: number; minute?: number; firstPath?: true; run(ctx: WalkCtx): Promise<void> }

/** A response's status must be `want`, else the step ends here (later checks would read nothing). */
export function expectStatus<T>(ctx: WalkCtx, name: string, res: WalkResponse<T>, want: number): WalkResponse<T> {
  if (!ctx.check(`${name}: HTTP ${want}`, res.status === want, { status: res.status, body: res.json ?? res.events.slice(-2) })) {
    throw new Error(`${name} answered ${res.status}`);
  }
  return res;
}

/** The multipart body of an upload. */
export function uploadForm(fields: Record<string, string>, files: { field: string; name: string; bytes: Uint8Array }[]): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  for (const f of files) form.append(f.field, new File([Buffer.from(f.bytes)], f.name, { type: "application/pdf" }));
  return form;
}

/** The NDJSON `done` event's data, or null. */
export function doneOf(res: WalkResponse): Record<string, unknown> | null {
  return res.events.find((e) => e.event === "done")?.data ?? null;
}

/* ── Monday ───────────────────────────────────────────────────────────────────────────── */

export const mondayExam: WalkStep = {
  name: "Mo: Klausur Statistik I eintragen", day: "mon", hour: 9, minute: 30,
  async run(ctx) {
    const examDay = isoPlus(ctx.days.iso.mon, EXAM_AFTER_DAYS);
    const res = expectStatus(ctx, "POST /api/exams", await ctx.w.call<{ exam: { id: string; date: string } }>(ctx.w.guest, "POST", "/api/exams", {
      action: "create", subjectMain: SUBJECT, semester: SEMESTER, label: "Klausur", date: new Date(berlinInstant(examDay, 9)).toISOString(),
    }), 200);
    ctx.state.examId = res.json?.exam.id;
    ctx.check("the Klausur is stored ≈ 18 days ahead", typeof ctx.state.examId === "string" && (res.json?.exam.date ?? "").startsWith(examDay), res.json);
  },
};

export const mondayProfile: WalkStep = {
  name: "Mo: Modulprofil speichern (Rechnen 60 %, Fall 40 %)", day: "mon", hour: 9, minute: 40,
  async run(ctx) {
    const profile = {
      semester: SEMESTER, subjectMain: SUBJECT, teil: 0, examId: ctx.state.examId, formatMix: { calc: 60, case: 40 },
      durationMin: 30, aids: ["Formelsammlung"], literature: { chapters: [], slides: true }, software: "none", source: "lecturer", note: "",
    };
    expectStatus(ctx, "POST /api/concepts/profiles save", await ctx.w.call(ctx.w.guest, "POST", "/api/concepts/profiles", { action: "save", profile }), 200);
    const row = await ctx.w.prisma.conceptModuleProfile.findFirst({ where: { userId: ctx.w.guest.id, subjectMain: SUBJECT } });
    ctx.check("the profile is stored with its calculation share, linked to the Klausur", !!row && JSON.parse(row.formatMix).calc === 60 && row.examId === ctx.state.examId, row);
    if (!row) throw new Error("no profile row");
    ctx.state.profileId = row.id;
    ctx.state.moduleCode = row.moduleCode;
  },
};

/** Confirmed after Tuesday's night: until then the practice share of single choices is the default (the night's closed
 *  author writes), from then on the confirmed mix holds — and the mock assembled on Wednesday follows it. */
export const tuesdayConfirm: WalkStep = {
  name: "Di: Modulprofil bestätigen", day: "tue", hour: 14,
  async run(ctx) {
    expectStatus(ctx, "POST /api/concepts/profiles confirm", await ctx.w.call(ctx.w.guest, "POST", "/api/concepts/profiles", { action: "confirm", id: ctx.state.profileId }), 200);
    const confirmed = await ctx.w.prisma.conceptModuleProfile.findUnique({ where: { id: ctx.state.profileId ?? "" } });
    ctx.check("the profile is confirmed", !!confirmed?.confirmedAt, confirmed?.confirmedAt);
  },
};

export const mondayUpload: WalkStep = {
  name: "Mo: VL 1 hochladen (12 Seiten Statistik)", day: "mon", hour: 10, firstPath: true,
  async run(ctx) {
    const { deckPdf, VL1 } = await import("./concept-team-walk-deck");
    const bytes = ctx.mode === "real" && ctx.pdf ? new Uint8Array(fs.readFileSync(ctx.pdf)) : await deckPdf(VL1);
    const name = ctx.mode === "real" && ctx.pdf ? path.basename(ctx.pdf) : "vl1-lage-und-streuung.pdf";
    const res = expectStatus(ctx, "POST /api/concepts/upload VL 1", await ctx.w.call(ctx.w.guest, "POST", "/api/concepts/upload",
      uploadForm({ subjectMain: SUBJECT, subjectSub: "VL 1 Lage- und Streuungsmaße", language: "german" }, [{ field: "files", name, bytes }])), 200);
    const job = res.events.find((e) => e.event === "job")?.data;
    const done = doneOf(res);
    ctx.check("NDJSON: job (engine team) … done", job?.engine === "team" && done?.success === true, res.events.map((e) => e.event));
    const runId = String(job?.runId ?? "");
    ctx.state.run1 = runId;
    const run = await ctx.w.prisma.conceptRun.findUnique({ where: { id: runId } });
    ctx.check("the upload run is done", run?.status === "done", { status: run?.status, error: run?.error });
    const lecture = await ctx.w.prisma.conceptLecture.findFirst({ where: { userId: ctx.w.guest.id, uploadId: runId } });
    ctx.state.lecture1 = lecture?.id;
    const verified = await ctx.w.prisma.conceptFact.count({ where: { userId: ctx.w.guest.id, runId, status: "verified" } });
    ctx.check("verified facts", verified > 0, verified);
    const cards = await ctx.w.prisma.concept.count({ where: { userId: ctx.w.guest.id, lectureId: lecture?.id ?? "", lane: "team", card: { not: "{}" } } });
    ctx.check("cards", cards > 0, cards);
    const memory = await ctx.w.prisma.conceptMemory.findMany({ where: { userId: ctx.w.guest.id, lectureId: lecture?.id ?? "" } });
    ctx.check("memory rows, each with both dates", memory.length > 0 && memory.filter((m) => !m.sweepOnly).every((m) => m.ladderDueDate !== null && m.nextReviewDate !== null),
      memory.map((m) => ({ kind: m.unitKind, tier: m.tier, l: m.ladderDueDate, n: m.nextReviewDate, sweep: m.sweepOnly })));
    const quick = await ctx.w.prisma.conceptItem.count({ where: { userId: ctx.w.guest.id, lectureId: lecture?.id ?? "", status: "live" } });
    ctx.check("quick items live", quick > 0, quick);
  },
};

/* ── the Runde ───────────────────────────────────────────────────────────────────────── */

export type DayView = { day: string; runden: { key: string; rundeId: string | null; moduleCode: string; state: string; counts: Record<string, number> }[];
  mock: { id: string; status: string; day: string | null } | null; upcomingMocks: { id: string; status: string; day: string | null }[];
  taps: { merges: { proposalId?: string; id?: string }[] } & Record<string, unknown>; building: unknown[]; pendingIds: string[] };
export type DeckJson = { engine?: string; day?: DayView; rounds?: unknown[] };
export type ItemView = { id: string; family: string; answerMode: string; gradedBy: string; text: string; options?: { key: string; text: string }[];
  procedure?: { stage: string; fields: { key: string; step?: number | null }[] } };
export type RundeJson = { id: string; key: string; mode: string; items: ItemView[]; queue: string[]; attempts: AttemptJson[]; pending: number };
export type AttemptJson = { id: string; itemId: string; state: string; gradedBy: string; countsAs: string; dontKnow: boolean;
  verdict: { result: string; sources: { anchor: string | null; page: number | null; sheet?: boolean }[] } | null; micro: { ok: boolean } | null;
  deep: { verdict: string; audit: string } | null; appeal: { state: string } | null; appealAllowed: boolean };

/** GET /api/concepts/deck as the guest: the day view (kept for the report's final plan). */
export async function readDeck(ctx: WalkCtx, label: string): Promise<DayView> {
  const res = expectStatus(ctx, `GET /api/concepts/deck ${label}`, await ctx.w.call<DeckJson>(ctx.w.guest, "GET", "/api/concepts/deck"), 200);
  const day = res.json?.day;
  ctx.check(`${label}: the team day view`, res.json?.engine === "team" && !!day, { engine: res.json?.engine });
  if (!day) throw new Error("no day view");
  ctx.state.lastDay = day;
  return day;
}

/** An item's key as code grades it (the walk reads the secret the routes never send). */
export async function itemKey(ctx: WalkCtx, itemId: string): Promise<string> {
  const row = await ctx.w.prisma.conceptItem.findUnique({ where: { id: itemId }, select: { secret: true } });
  const secret = JSON.parse(row?.secret ?? "{}") as { key?: { label?: string } };
  return secret.key?.label ?? "";
}

/** The text of a forward item's elements (what a good sentence says). */
export async function itemElementsText(ctx: WalkCtx, itemId: string): Promise<string> {
  const row = await ctx.w.prisma.conceptItem.findUnique({ where: { id: itemId }, select: { secret: true } });
  const secret = JSON.parse(row?.secret ?? "{}") as { elements?: { text: string }[] };
  return (secret.elements ?? []).map((e) => e.text).join(". ");
}

/** A deep item's answer composed from its elements: „Gemeint ist <assign>. <core>. Ausgeschlossen: <rule_out>.“ */
export async function deepAnswer(ctx: WalkCtx, itemId: string): Promise<string> {
  const row = await ctx.w.prisma.conceptItem.findUnique({ where: { id: itemId }, select: { secret: true } });
  const secret = JSON.parse(row?.secret ?? "{}") as { elements?: { text: string; kind: string }[] };
  const of = (kind: string) => (secret.elements ?? []).filter((e) => e.kind === kind).map((e) => e.text);
  return [...of("assign").map((t) => `Gemeint ist ${t}.`), ...of("fact").map((t) => `${t}.`), ...of("reasoning").map((t) => `${t}.`),
    ...of("rule_out").map((t) => `Ausgeschlossen: ${t}.`)].join(" ");
}

let attemptSeq = 0;
/** One answer in a Runde; he goes on (`goOn`): a grade held for its siblings lands later (`settle`, the Runde's end). */
export async function answer(ctx: WalkCtx, rundeId: string, itemId: string, body: Record<string, unknown>): Promise<AttemptJson> {
  const res = expectStatus(ctx, `answer ${itemId.slice(-6)}`, await ctx.w.call<{ attempt: AttemptJson }>(ctx.w.guest, "POST", `/api/concepts/runde/${rundeId}`, {
    action: "attempt", itemId, clientAttemptId: `walk-${++attemptSeq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 9_000, ...body,
  }, { goOn: true }), 200);
  if (!res.json) throw new Error("no attempt");
  return res.json.attempt;
}

/** GET /api/concepts/attempts for ids: the attempts as they stand now. */
export async function attemptsNow(ctx: WalkCtx, ids: string[]): Promise<AttemptJson[]> {
  const res = expectStatus(ctx, "GET /api/concepts/attempts", await ctx.w.call<{ attempts: AttemptJson[] }>(ctx.w.guest, "GET", `/api/concepts/attempts?ids=${ids.join(",")}`), 200);
  return res.json?.attempts ?? [];
}

/** Start today's first planned Runde of the module (POST /api/concepts/runde). */
export async function startRunde(ctx: WalkCtx, day: DayView, label: string): Promise<RundeJson> {
  const planned = day.runden.find((r) => r.state !== "done" && r.moduleCode === ctx.state.moduleCode);
  ctx.check(`${label}: a Runde is planned`, !!planned, day.runden);
  if (!planned) throw new Error("no Runde planned");
  const res = expectStatus(ctx, `POST /api/concepts/runde ${label}`, await ctx.w.call<RundeJson>(ctx.w.guest, "POST", "/api/concepts/runde", { action: "start", key: planned.key }), 200);
  if (!res.json) throw new Error("no Runde");
  return res.json;
}

export const mondayDeck: WalkStep = {
  name: "Mo: Tagesansicht nach VL 1 (Fragen ab morgen)", day: "mon", hour: 11,
  async run(ctx) {
    const day = await readDeck(ctx, "Mo");
    ctx.check("Mo: nothing due yet — VL 1's first questions are due tomorrow", day.runden.length === 0, day.runden);
    const night = await ctx.w.prisma.conceptRun.findFirst({ where: { userId: ctx.w.guest.id, kind: "night", periodKey: `night:${ctx.days.iso.mon}` } });
    ctx.check("Mo: the deck read ensured tonight's run", !!night, night?.periodKey);
  },
};

/** POST end: its held grades are lifted at once (`concept-runde-store.ts › endRunde`). */
export async function endRundeOf(ctx: WalkCtx, rundeId: string): Promise<{ summary: { total: number } | null } | null> {
  return expectStatus(ctx, "POST /api/concepts/runde/[id] end", await ctx.w.call<{ summary: { total: number } | null }>(ctx.w.guest, "POST",
    `/api/concepts/runde/${rundeId}`, { action: "end" }), 200).json;
}

/** The verdict waits (or he gave up) and shows the slide's — `sheet`: the Musterlösung's — text. */
export const hasSources = (a?: AttemptJson, sheet = false) => a?.verdict?.result === "dont_know" && a.verdict.sources.some((x) => !!x.anchor && (!sheet || !!x.sheet));

export const tuesdayRunde: WalkStep = {
  name: "Di: Nachtlauf, erste Runde (Schlüssel, falscher Begriff, „Weiß ich nicht“, ein Satz — die KI bewertet —, Einspruch)", day: "tue", hour: 9,
  async run(ctx) {
    const day = await readDeck(ctx, "Di");
    const night = await ctx.w.prisma.conceptRun.findFirst({ where: { userId: ctx.w.guest.id, kind: "night", periodKey: `night:${ctx.days.iso.tue}` } });
    const nightTasks = await ctx.w.prisma.conceptTask.findMany({ where: { runId: night?.id ?? "" }, select: { role: true, status: true } });
    ctx.check("Di: the night run ran its authors and checks", night?.status === "done" && nightTasks.some((t) => t.role === "author_closed" && t.status === "done")
      && nightTasks.some((t) => t.role === "item_check" && t.status === "done"), { status: night?.status, tasks: nightTasks });
    const closed = await ctx.w.prisma.conceptItem.count({ where: { userId: ctx.w.guest.id, family: "single_choice", status: "live" } });
    ctx.check("the night's single choices are live", closed > 0, closed);
    const runde = await startRunde(ctx, day, "Di");
    ctx.log(`  Runde ${runde.key}: ${runde.items.map((i) => `${i.family}/${i.answerMode}/${i.gradedBy}`).join(", ")}`);
    const keyed = runde.items.filter((i) => i.family === "reverse_cue");
    const sentences = runde.items.filter((i) => i.family === "forward_cue");
    ctx.check("keys and sentence items, the AI grading both", keyed.length >= 2 && sentences.length >= 2 && [...keyed, ...sentences].every((i) => i.gradedBy === "flash"), runde.items.map((i) => [i.family, i.gradedBy]));
    if (keyed.length < 2 || sentences.length < 2) throw new Error("the Runde lacks the items the walk answers");
    // a number cue (if served) gets the wrong term: the fixture grades „Kovarianz“ wrong on any cue, every other cue right by its key
    const keys = await Promise.all(keyed.map((i) => itemKey(ctx, i.id)));
    const at = keys.findIndex((k) => /\d/.test(k)), miss = keyed[at >= 0 ? at : 1], hit = keyed.find((i) => i !== miss) as ItemView;
    const right = await answer(ctx, runde.id, hit.id, { text: keys[keyed.indexOf(hit)], confidence: "sure" });
    const wrong = await answer(ctx, runde.id, miss.id, { text: "Kovarianz", confidence: "unsure" });
    const gaveUp = await answer(ctx, runde.id, sentences[1].id, { dontKnow: true });
    const said = await answer(ctx, runde.id, sentences[0].id, { text: `${await itemElementsText(ctx, sentences[0].id)}.`, confidence: "sure" });
    const typed = [right, wrong, said];
    ctx.check("key, wrong term, sentence: pending, the slide's text shown", typed.every((a) => a.state === "pending" && hasSources(a)), typed.map((a) => [a.state, a.verdict]));
    ctx.check("„Weiß ich nicht“: a miss at once (no call), the slide's text shown", gaveUp.dontKnow && gaveUp.countsAs === "miss" && hasSources(gaveUp), gaveUp);
    const grading = expectStatus(ctx, "GET Runde (grading)", await ctx.w.call<RundeJson>(ctx.w.guest, "GET", `/api/concepts/runde/${runde.id}`, undefined, { goOn: true }), 200);
    ctx.check("while the AI grades: three pending, each answered item back in the queue", grading.json?.pending === 3
      && [hit, miss, ...sentences.slice(0, 2)].every((i) => grading.json?.queue.includes(i.id)), { pending: grading.json?.pending, queue: grading.json?.queue });
    await ctx.w.settle(); // he waits: the hold passes once for all three
    const landed = await attemptsNow(ctx, typed.map((a) => a.id));
    const of = (a: AttemptJson) => landed.find((x) => x.id === a.id);
    ctx.check("the AI's grades landed: key right, wrong term wrong, sentence right", of(right)?.verdict?.result === "correct" && of(wrong)?.verdict?.result === "wrong"
      && of(said)?.micro?.ok === true && landed.every((a) => a.gradedBy === "micro"), landed.map((a) => [a.state, a.gradedBy, a.verdict?.result]));
    const tasks = await ctx.w.prisma.conceptTask.findMany({ where: { userId: ctx.w.guest.id, role: "grader_micro", key: { in: typed.map((a) => `gr:${a.id}`) } } });
    const lead = tasks.find((t) => !t.leadTaskId)?.id;
    ctx.check("… in ONE flash call (held, coalesced)", tasks.length === 3 && tasks.every((t) => (t.leadTaskId ?? t.id) === lead), tasks.map((t) => [t.id, t.leadTaskId]));
    expectStatus(ctx, "POST /api/concepts/attempts/[id] appeal", await ctx.w.call(ctx.w.guest, "POST", `/api/concepts/attempts/${said.id}`,
      { action: "appeal", text: "Meine Antwort nennt genau das, was die Folie dazu sagt." }), 200);
    const [ruled] = await attemptsNow(ctx, [said.id]);
    ctx.check("Einspruch: the appeal is ruled (kept)", ruled?.appeal?.state === "kept", ruled?.appeal);
    const now = expectStatus(ctx, "GET /api/concepts/runde/[id]", await ctx.w.call<RundeJson>(ctx.w.guest, "GET", `/api/concepts/runde/${runde.id}`), 200);
    const queue = now.json?.queue ?? [];
    ctx.check("the AI's miss and „Weiß ich nicht“ wait in the queue", queue.includes(miss.id) && queue.includes(sentences[1].id) && now.json?.pending === 0, queue);
    const ended = await endRundeOf(ctx, runde.id);
    ctx.check("the Runde ends with its summary", (ended?.summary?.total ?? 0) >= 4, ended?.summary);
  },
};

export const tuesdayUpload2: WalkStep = {
  name: "Di: VL 2 hochladen (4 Seiten, Standardabweichung wiederholt)", day: "tue", hour: 10,
  async run(ctx) {
    const { deckPdf, VL2 } = await import("./concept-team-walk-deck");
    const res = expectStatus(ctx, "POST /api/concepts/upload VL 2", await ctx.w.call(ctx.w.guest, "POST", "/api/concepts/upload",
      uploadForm({ subjectMain: SUBJECT, subjectSub: "VL 2 Streuung und Normalverteilung", language: "german" }, [{ field: "files", name: "vl2-normalverteilung.pdf", bytes: await deckPdf(VL2) }])), 200);
    const runId = String(res.events.find((e) => e.event === "job")?.data.runId ?? "");
    const run = await ctx.w.prisma.conceptRun.findUnique({ where: { id: runId } });
    ctx.check("the VL 2 run is done", run?.status === "done", { status: run?.status, error: run?.error });
    const lecture = await ctx.w.prisma.conceptLecture.findFirst({ where: { userId: ctx.w.guest.id, uploadId: runId } });
    ctx.state.lecture2 = lecture?.id;
    const proposals = await ctx.w.prisma.conceptEdge.findMany({ where: { userId: ctx.w.guest.id, type: "SAME_AS", status: "proposed" } });
    const names = async (id: string) => (await ctx.w.prisma.concept.findUnique({ where: { id }, select: { name: true, lectureId: true } }));
    const pair = await Promise.all((proposals[0] ? [proposals[0].fromId, proposals[0].toId] : []).map(names));
    ctx.check("the linker proposes VL 2's Standardabweichung SAME_AS VL 1's", proposals.length === 1 && pair.every((c) => c?.name === "Standardabweichung")
      && new Set(pair.map((c) => c?.lectureId)).size === 2, { proposals: proposals.length, pair });
    ctx.state.proposalId = proposals[0]?.id;
  },
};

export const tuesdaySheet: WalkStep = {
  name: "Di: Übungsblatt + Musterlösung", day: "tue", hour: 11,
  async run(ctx) {
    const { deckPdf, SHEET, SOLUTION } = await import("./concept-team-walk-deck");
    const form = uploadForm({ semester: String(SEMESTER), subjectMain: SUBJECT, language: "german" }, [
      { field: "sheet", name: "uebungsblatt-1.pdf", bytes: await deckPdf(SHEET) }, { field: "solution", name: "musterloesung-1.pdf", bytes: await deckPdf(SOLUTION) },
    ]);
    const res = expectStatus(ctx, "POST /api/concepts/sheet", await ctx.w.call(ctx.w.guest, "POST", "/api/concepts/sheet", form), 200);
    const job = res.events.find((e) => e.event === "job")?.data;
    const done = doneOf(res);
    ctx.check("NDJSON: job (engine team) … done", job?.engine === "team" && done?.success === true, res.events.map((e) => [e.event, e.data.message ?? ""]));
    const runId = String(job?.runId ?? "");
    ctx.state.sheetRun = runId;
    const run = await ctx.w.prisma.conceptRun.findUnique({ where: { id: runId } });
    ctx.check("the sheet run is done", run?.status === "done", { status: run?.status, error: run?.error, summary: run?.summary });
    const items = await ctx.w.prisma.conceptItem.findMany({ where: { userId: ctx.w.guest.id, family: "procedure", runId } });
    const stages = new Set(items.map((i) => i.form));
    ctx.check("procedure items worked, faded and full for both tasks", ["worked", "faded", "full"].every((st) => stages.has(st)) && items.filter((i) => i.form === "full").length === 2,
      items.map((i) => [i.form, i.status]));
  },
};

/** The printed numbers a procedure item's fields ask (its secret's keys), as a student types them. */
export async function procedureAnswers(ctx: WalkCtx, item: ItemView): Promise<Record<string, string>> {
  const row = await ctx.w.prisma.conceptItem.findUnique({ where: { id: item.id }, select: { secret: true } });
  const secret = JSON.parse(row?.secret ?? "{}") as { steps?: { result: NumberKeyJson[] }[]; final?: NumberKeyJson[] };
  const keys = [...(secret.steps ?? []).flatMap((st) => st.result), ...(secret.final ?? [])];
  const out: Record<string, string> = {};
  for (const f of item.procedure?.fields ?? []) {
    const k = keys.find((x) => x.id === f.key);
    if (k) out[f.key] = k.value.toFixed(k.decimals).replace(".", ",");
  }
  return out;
}
type NumberKeyJson = { id: string; value: number; decimals: number };

/** End the open Runde of the day, if any, and start the next planned one that serves a procedure item. */
export async function procedureRunde(ctx: WalkCtx, label: string): Promise<{ runde: RundeJson; item: ItemView } | null> {
  const day = await readDeck(ctx, label);
  for (const r of day.runden.filter((x) => x.state === "active" && x.rundeId)) {
    await ctx.w.call(ctx.w.guest, "POST", `/api/concepts/runde/${r.rundeId}`, { action: "end" });
  }
  const fresh = day.runden.some((x) => x.state === "active") ? await readDeck(ctx, `${label} (nach Ende)`) : day;
  const runde = await startRunde(ctx, fresh, label);
  const item = runde.items.find((i) => i.family === "procedure");
  ctx.log(`  Runde ${runde.key}: ${runde.items.map((i) => `${i.family}/${i.procedure?.stage ?? i.gradedBy}`).join(", ")}`);
  return item ? { runde, item } : null;
}
