// dev · Konzept-Lernen walkthrough (P16): the week's later steps — worked and faded items, Probeklausur, merge, week run, dark checks — and the report
/**
 * The second half of `scripts/concept-team-walk-steps.ts` (split along the size cap): Tuesday's worked
 * procedure item („Warum …?“) and Wednesday's faded one answered by its numbers — each graded by the AI
 * once the Runde ends (its hold lifted, no wait); Thursday's Probeklausur (its blueprint with the sheet's calc slot,
 * the holdout author's vignettes, the forecast, the sealed sitting, the submit, the deep grades and their
 * audits, the result); Friday's merge (the reviser and resolve, the card's next revision, the memory rows moved
 * with both dates); Saturday's week run and its integration item in the day plan; the dark checks. Then the
 * `--real` list (the owner's PDF: upload, a Runde of typed answers the AI grades, taps code compares, deep
 * answers, one Einspruch) and the report the walkthrough prints.
 */
import {
  answer, attemptsNow, deepAnswer, endRundeOf, expectStatus, hasSources, itemElementsText, itemKey, mondayDeck, mondayExam, mondayProfile, mondayUpload,
  procedureAnswers, procedureRunde, readDeck, startRunde, tuesdayConfirm, tuesdayRunde, tuesdaySheet, tuesdayUpload2,
  type AttemptJson, type ItemView, type RundeJson, type WalkCtx, type WalkStep,
} from "./concept-team-walk-steps";
import type { WalkMode } from "./concept-team-walk-env";
import type { WalkReport } from "./concept-team-walkthrough";

/* ── the procedure Runden, then Thursday to Saturday ───────────────────────────────────── */

const tuesdayWorked: WalkStep = {
  name: "Di: Runde mit der vorgerechneten Aufgabe (Warum-Frage)", day: "tue", hour: 13,
  async run(ctx) {
    const got = await procedureRunde(ctx, "Di 2");
    ctx.check("Di: the Runde serves the worked procedure item", got?.item.procedure?.stage === "worked", got?.item.procedure);
    if (!got) throw new Error("no procedure item");
    const said = await answer(ctx, got.runde.id, got.item.id, { reason: "Man quadriert die Abweichungen, damit sich positive und negative Abweichungen nicht aufheben.", confidence: "sure" });
    ctx.check("the self-explanation waits for the AI", said.state === "pending", said.state);
    await endRundeOf(ctx, got.runde.id);
    const [graded] = await attemptsNow(ctx, [said.id]);
    ctx.check("… graded right by the AI once the Runde ends (its hold lifted, no wait)", graded?.state === "graded" && graded.gradedBy === "micro" && graded.countsAs === "correct", graded);
  },
};

const wednesdayFaded: WalkStep = {
  name: "Mi: Runde mit der ausgeblendeten Rechenaufgabe (Zahlen, die KI bewertet)", day: "wed", hour: 9,
  async run(ctx) {
    const got = await procedureRunde(ctx, "Mi");
    ctx.check("Mi: the Runde serves a faded procedure item", got?.item.procedure?.stage === "faded", got?.item.procedure);
    if (!got) throw new Error("no procedure item");
    const fields = await procedureAnswers(ctx, got.item);
    const res = await answer(ctx, got.runde.id, got.item.id, { fields, confidence: "sure" });
    ctx.check("the faded item's numbers wait for the AI, the Musterlösung's line shown", res.state === "pending" && Object.keys(fields).length > 0 && hasSources(res, true),
      { fields, verdict: res.verdict });
    await endRundeOf(ctx, got.runde.id);
    const [graded] = await attemptsNow(ctx, [res.id]);
    ctx.check("… graded right by the AI once the Runde ends (its hold lifted, no wait)", graded?.state === "graded" && graded.gradedBy === "micro"
      && graded.verdict?.result === "correct", graded);
  },
};

type MockResultJson = { provisional: boolean; openPending: number; score: number | null; predicted: number; byFormat: { format: string; pct: number | null }[] };

const thursdayMock: WalkStep = {
  name: "Do: Probeklausur (Blueprint mit Rechnen-Slot, Prognose, Sitzung, Abgabe, Audits)", day: "thu", hour: 9,
  async run(ctx) {
    const day = await readDeck(ctx, "Do");
    const view = day.mock ?? day.upcomingMocks[0] ?? null;
    ctx.check("Do: the day view lists the mock, its blueprint assembled", view?.status === "ready", view);
    if (!view) throw new Error("no mock");
    const row = await ctx.w.prisma.conceptMock.findUnique({ where: { id: view.id } });
    const blueprint = JSON.parse(row?.blueprint ?? "{}") as { slots?: { format: string; itemId: string | null; fresh: boolean }[] };
    const slots = blueprint.slots ?? [];
    ctx.check("the blueprint holds a calc or output slot (the sheet's never-seen full item)", slots.some((x) => (x.format === "calc" || x.format === "output") && !!x.itemId),
      slots.map((x) => [x.format, x.fresh]));
    const holdouts = await ctx.w.prisma.conceptItem.count({ where: { userId: ctx.w.guest.id, holdout: true, family: "deep", status: { in: ["holdout", "live"] } } });
    ctx.check("the night's holdout author wrote the fresh slots, checked", holdouts === slots.filter((x) => x.fresh).length && holdouts > 0, holdouts);
    ctx.state.mockId = view.id;
    const start = expectStatus(ctx, "POST /api/concepts/mock start", await ctx.w.call<RundeJson>(ctx.w.guest, "POST", "/api/concepts/mock", { action: "start", mockId: view.id, predicted: 70 }), 200);
    const runde = start.json!;
    ctx.check("the sitting serves every slot (mock mode)", runde.mode === "mock" && runde.items.length === slots.length, runde.items.map((i) => i.family));
    for (const item of runde.items) {
      const body = item.family === "procedure" ? { fields: await procedureAnswers(ctx, item) } : { text: await deepAnswer(ctx, item.id) };
      const sealed = await answer(ctx, runde.id, item.id, body);
      ctx.check(`a sitting answer stays sealed (${item.family})`, sealed.state === "sealed", sealed.state);
    }
    const sub = expectStatus(ctx, "POST /api/concepts/runde/[id] submit", await ctx.w.call<RundeJson & { mockResult: MockResultJson | null }>(
      ctx.w.guest, "POST", `/api/concepts/runde/${runde.id}`, { action: "submit" }), 200);
    ctx.check("the submit returns a result", !!sub.json?.mockResult, sub.json?.mockResult);
    const res = expectStatus(ctx, "GET /api/concepts/runde/[id] (result)", await ctx.w.call<RundeJson & { mockResult: MockResultJson | null }>(
      ctx.w.guest, "GET", `/api/concepts/runde/${runde.id}`), 200);
    const result = res.json?.mockResult;
    const deep = res.json?.attempts.filter((x) => x.deep) ?? [];
    ctx.check("graded: every answer, the open ones confirmed by their audit", (res.json?.attempts ?? []).every((x) => x.state === "graded")
      && deep.length > 0 && deep.every((x) => x.deep?.audit === "confirmed"), res.json?.attempts.map((x) => [x.state, x.deep?.audit ?? null]));
    ctx.check("the result is final with a score and the prediction", result?.provisional === false && result.openPending === 0 && typeof result.score === "number" && result.predicted === 70, result);
    const mock = await ctx.w.prisma.conceptMock.findUnique({ where: { id: view.id } });
    ctx.check("the mock is graded", mock?.status === "graded", mock?.status);
  },
};

const fridayMerge: WalkStep = {
  name: "Fr: Zusammenführen (Standardabweichung VL 2 → VL 1)", day: "fri", hour: 10,
  async run(ctx) {
    const day = await readDeck(ctx, "Fr");
    const tap = (day.taps.merges as { proposalId: string; a: string; b: string }[]).find((m) => m.proposalId === ctx.state.proposalId);
    ctx.check("Fr: the day view offers the merge line", !!tap, day.taps.merges);
    const edge = await ctx.w.prisma.conceptEdge.findUnique({ where: { id: ctx.state.proposalId ?? "" } });
    const ends = await ctx.w.prisma.concept.findMany({ where: { id: { in: [edge?.fromId ?? "", edge?.toId ?? ""] } }, select: { id: true, lectureId: true, cardRev: true } });
    const target = ends.find((c) => c.lectureId === ctx.state.lecture1), source = ends.find((c) => c.lectureId === ctx.state.lecture2);
    if (!target || !source) throw new Error("the merge's two ends are not VL 1's and VL 2's");
    const moved = await ctx.w.prisma.conceptMemory.findMany({ where: { userId: ctx.w.guest.id, conceptId: source.id } });
    const before = new Map(moved.map((m) => [m.id, { l: m.ladderDueDate?.toISOString() ?? null, n: m.nextReviewDate?.toISOString() ?? null }]));
    const res = expectStatus(ctx, "POST /api/concepts/graph merge", await ctx.w.call(ctx.w.guest, "POST", "/api/concepts/graph", { action: "merge", proposalId: ctx.state.proposalId }), 200);
    void res;
    const run = await ctx.w.prisma.conceptRun.findFirst({ where: { userId: ctx.w.guest.id, kind: "merge" }, orderBy: { createdAt: "desc" } });
    ctx.check("the merge run (reviser, resolve) is done", run?.status === "done", { status: run?.status, error: run?.error });
    const [t2, s2] = await Promise.all([ctx.w.prisma.concept.findUnique({ where: { id: target.id } }), ctx.w.prisma.concept.findUnique({ where: { id: source.id } })]);
    ctx.check("the target's card is at revision n+1", (t2?.cardRev ?? 0) === target.cardRev + 1, { before: target.cardRev, after: t2?.cardRev });
    ctx.check("the source is merged into the target", s2?.mergedIntoId === target.id, s2?.mergedIntoId);
    const after = await ctx.w.prisma.conceptMemory.findMany({ where: { id: { in: [...before.keys()] } } });
    ctx.check("every moved memory row sits on the target with both dates unchanged", after.length === before.size && before.size > 0 && after.every((m) => m.conceptId === target.id
      && m.ladderDueDate?.toISOString() === before.get(m.id)?.l && m.nextReviewDate?.toISOString() === before.get(m.id)?.n),
      after.map((m) => ({ id: m.id, concept: m.conceptId === target.id, l: m.ladderDueDate, n: m.nextReviewDate, was: before.get(m.id) })));
    const applied = await ctx.w.prisma.conceptEdge.findUnique({ where: { id: ctx.state.proposalId ?? "" }, select: { status: true } });
    ctx.check("the proposal is applied", applied?.status === "applied", applied);
  },
};

const saturdayWeek: WalkStep = {
  name: "Sa: Wochenlauf (plan_week) und Verknüpfungsfrage im Tagesplan", day: "sat", hour: 10,
  async run(ctx) {
    await readDeck(ctx, "Sa");
    const week = await ctx.w.prisma.conceptRun.findFirst({ where: { userId: ctx.w.guest.id, kind: "week" } });
    ctx.check("Sa: the deck read kicked this week's run and it is done", week?.status === "done", { status: week?.status, period: week?.periodKey });
    const live = await ctx.w.prisma.conceptItem.findMany({ where: { userId: ctx.w.guest.id, family: "integration", status: "live" }, select: { id: true } });
    ctx.check("an integration item is live", live.length > 0, live.length);
    const day = await readDeck(ctx, "Sa (nach dem Wochenlauf)");
    const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
    const plan = await fetchDayPlan(ctx.w.guest.id, new Date(), { view: false });
    const keys = plan.plan.planned.map((i) => i.key);
    ctx.check("the Saturday plan holds an integration: key", keys.some((k) => k.startsWith("integration:") && live.some((i) => k === `integration:${i.id}`)), keys);
    ctx.check("the day view counts it", day.runden.some((r) => r.counts.integration > 0), day.runden.map((r) => r.counts));
  },
};

const darkChecks: WalkStep = {
  name: "Sa: dunkel für alle anderen (Leiter 409, ohne Grant 403, Tick ohne Geheimnis 401)", day: "sat", hour: 11,
  async run(ctx) {
    const graph = await ctx.w.call<{ error?: string }>(ctx.w.ladder, "POST", "/api/concepts/graph", { action: "merge", proposalId: "x" });
    ctx.check("ladder account: POST /api/concepts/graph → 409 engine", graph.status === 409 && graph.json?.error === "engine", { status: graph.status, body: graph.json });
    const deck = await ctx.w.call<{ engine?: string; day?: unknown; rounds?: unknown[] }>(ctx.w.ladder, "GET", "/api/concepts/deck");
    ctx.check("ladder account: the deck is the ladder's JSON", deck.status === 200 && (deck.json?.engine ?? "ladder") === "ladder" && deck.json?.day === undefined
      && Array.isArray(deck.json?.rounds) && deck.afterTasks === 0, { status: deck.status, engine: deck.json?.engine, after: deck.afterTasks });
    const ladderRuns = await ctx.w.prisma.conceptRun.count({ where: { userId: ctx.w.ladder.id } });
    ctx.check("ladder account: no team run", ladderRuns === 0, ladderRuns);
    for (const [method, path] of [["GET", "/api/concepts/deck"], ["POST", "/api/concepts/runde"], ["POST", "/api/concepts/graph"]] as const) {
      const res = await ctx.w.call(ctx.w.ungranted, method, path, method === "POST" ? { action: "start", key: "x" } : undefined);
      ctx.check(`ungranted account: ${method} ${path} → 403`, res.status === 403, res.status);
    }
    const off = await ctx.w.prisma.conceptTask.count({ where: { userId: ctx.w.guest.id, calls: { gt: 0 }, NOT: { provider: "api" } } });
    ctx.check("every model call of the guest ran on an API lane (no Abo pool: GEMINI_SUBSCRIPTION_EMAILS unset)", off === 0, off);
    const tick = await ctx.w.call(null, "POST", "/api/concepts/team/drain", { phase: "tick" });
    ctx.check("POST /api/concepts/team/drain {phase:tick} without the secret → 401", tick.status === 401, tick.status);
    const forged = await ctx.w.call(null, "POST", "/api/concepts/team/drain", { phase: "tick" }, { headers: { authorization: "Bearer walkthrough-guess" } });
    ctx.check("… and with a guessed one → 401 (CONCEPT_TEAM_SECRET unset closes the route)", forged.status === 401, forged.status);
  },
};


/* ── --real (the owner's Abo; never run by an agent) ─────────────────────────────────────── */

/** What a student types for an item, read off its secret (the walk knows every key): a reverse cue its key, a
 *  sentence its elements, a deep item its composed answer, a procedure its numbers, a choice its key option, a
 *  statement its verdict, a list its members; null for a chain step (left out). */
async function answerOf(ctx: WalkCtx, item: ItemView & { options?: { key: string; text: string }[] }): Promise<Record<string, unknown> | null> {
  const row = await ctx.w.prisma.conceptItem.findUnique({ where: { id: item.id }, select: { secret: true } });
  const secret = JSON.parse(row?.secret ?? "{}") as {
    options?: { text: string; correct: boolean }[]; verdict?: string; members?: { label: string; position: number }[]; selfExplain?: { text: string } | null;
  };
  switch (item.family) {
    case "reverse_cue": return { text: await itemKey(ctx, item.id) };
    case "forward_cue": case "retry": case "why_wrong": return { text: `${await itemElementsText(ctx, item.id)}.` };
    case "deep": case "integration": return { text: await deepAnswer(ctx, item.id) };
    case "procedure": return item.procedure?.stage === "worked" ? { reason: secret.selfExplain?.text ?? "" } : { fields: await procedureAnswers(ctx, item) };
    case "single_choice": case "case_choice": {
      const key = secret.options?.find((o) => o.correct)?.text;
      return { choice: item.options?.find((o) => o.text === key)?.key ?? "A" };
    }
    case "statement": return { verdict: secret.verdict === "true" };
    case "set_recall": return { members: [...(secret.members ?? [])].sort((a, b) => a.position - b.position).map((m) => m.label) };
    default: return null;
  }
}

/** Answer a Runde's items of the given kinds, at most `max`; the attempts once their grades landed (he waits: `settle`), each
 *  with `typed` — false for a tap (a choice, a bare true/false), which code compares directly. */
async function answerAll(ctx: WalkCtx, runde: RundeJson, pick: (i: ItemView) => boolean, max: number): Promise<(AttemptJson & { typed: boolean })[]> {
  const out: { id: string; typed: boolean }[] = [];
  for (const item of runde.items.filter(pick).slice(0, max)) {
    const body = await answerOf(ctx, item);
    if (body) out.push({ id: (await answer(ctx, runde.id, item.id, { ...body, confidence: "sure" })).id, typed: !("choice" in body || "verdict" in body) });
  }
  if (!out.length) return [];
  await ctx.w.settle();
  return (await attemptsNow(ctx, out.map((a) => a.id))).map((a) => ({ ...a, typed: !!out.find((x) => x.id === a.id)?.typed }));
}

const isDeep = (i: ItemView) => i.family === "deep" || i.family === "integration";

const realRunde: WalkStep = {
  name: "Di (--real): Runde mit bis zu 10 Antworten — Schlüssel und Sätze", day: "tue", hour: 9,
  async run(ctx) {
    const day = await readDeck(ctx, "Di");
    const runde = await startRunde(ctx, day, "Di");
    ctx.state.realRunde = runde.id;
    const deepServed = runde.items.filter(isDeep).length;
    const done = await answerAll(ctx, runde, (i) => !isDeep(i), 10 - Math.min(2, deepServed));
    ctx.log(`  answered ${done.length}: ${done.map((a) => `${a.state}`).join(", ")} — deep items served: ${deepServed}`);
    ctx.check("--real: every answer is graded", done.length > 0 && done.every((a) => a.state === "graded" || a.state === "ungraded"), done.map((a) => a.state));
    ctx.check("--real: every typed answer was graded by the AI", done.some((a) => a.typed) && done.every((a) => !a.typed || a.state === "ungraded" || a.gradedBy === "micro"),
      done.map((a) => [a.state, a.gradedBy, a.typed]));
  },
};

const realDeep: WalkStep = {
  name: "Di (--real): zwei Tiefenfragen (falls die Runde welche hat)", day: "tue", hour: 10,
  async run(ctx) {
    const res = expectStatus(ctx, "GET /api/concepts/runde/[id]", await ctx.w.call<RundeJson>(ctx.w.guest, "GET", `/api/concepts/runde/${ctx.state.realRunde ?? ""}`), 200);
    const done = await answerAll(ctx, res.json!, isDeep, 2);
    ctx.log(`  deep answers: ${done.length}`);
    ctx.check("--real: every deep answer is graded with quotes", done.every((a) => a.state !== "pending" && (a.state !== "graded" || !!a.deep)), done.map((a) => [a.state, a.deep?.verdict]));
  },
};

const realAppeal: WalkStep = {
  name: "Di (--real): ein Einspruch", day: "tue", hour: 11,
  async run(ctx) {
    const res = expectStatus(ctx, "GET /api/concepts/runde/[id]", await ctx.w.call<RundeJson>(ctx.w.guest, "GET", `/api/concepts/runde/${ctx.state.realRunde ?? ""}`), 200);
    const target = res.json?.attempts.find((a) => a.appealAllowed);
    ctx.check("--real: an LLM-graded answer allows an Einspruch", !!target, res.json?.attempts.map((a) => [a.state, a.appealAllowed]));
    if (!target) return;
    expectStatus(ctx, "POST /api/concepts/attempts/[id] appeal", await ctx.w.call(ctx.w.guest, "POST", `/api/concepts/attempts/${target.id}`,
      { action: "appeal", text: "Meine Antwort nennt genau das, was die Folie dazu sagt." }), 200);
    const [ruled] = await attemptsNow(ctx, [target.id]);
    ctx.check("--real: the Einspruch is ruled", !!ruled?.appeal && ruled.appeal.state !== "pending", ruled?.appeal);
  },
};

/** The steps of a walk: the fixtures week, or the owner's short --real list. */
export function scenarioSteps(mode: WalkMode): WalkStep[] {
  if (mode === "real") return [mondayExam, mondayProfile, mondayUpload, realRunde, realDeep, realAppeal];
  return [mondayExam, mondayProfile, mondayUpload, mondayDeck, tuesdayRunde, tuesdayUpload2, tuesdaySheet, tuesdayWorked, tuesdayConfirm,
    wednesdayFaded, thursdayMock, fridayMerge, saturdayWeek, darkChecks];
}

/* ── the report ─────────────────────────────────────────────────────────────────────────── */

/** The report from the walk's database and the env fake's call log. */
export async function collectReport(ctx: WalkCtx, base: Pick<WalkReport, "failures" | "checks" | "steps" | "refusedFetches" | "elapsedMs" | "dbFile" | "dir">): Promise<WalkReport> {
  const { prisma, guest } = ctx.w;
  const { envFakeCalls } = await import("../src/lib/team/team-fake");
  const runs = await prisma.conceptRun.findMany({ where: { userId: guest.id }, orderBy: { createdAt: "asc" } });
  const tasks = await prisma.conceptTask.findMany({
    where: { userId: guest.id }, orderBy: { createdAt: "asc" },
    select: { role: true, key: true, status: true, error: true, warnings: true, parkReason: true, notBefore: true, calls: true, servedModel: true },
  });
  const byRole = new Map<string, { calls: number; keys: Record<string, number>; served: Record<string, number> }>();
  for (const t of tasks) {
    if (!t.calls) continue;
    const r = byRole.get(t.role) ?? { calls: 0, keys: {}, served: {} };
    r.calls += t.calls;
    if (t.servedModel) r.served[t.servedModel] = (r.served[t.servedModel] ?? 0) + 1;
    byRole.set(t.role, r);
  }
  for (const c of envFakeCalls) {
    if (c.userId !== guest.id) continue;
    const r = byRole.get(c.role) ?? { calls: 0, keys: {}, served: {} };
    const k = c.key ?? "(no reply)";
    r.keys[k] = (r.keys[k] ?? 0) + 1;
    byRole.set(c.role, r);
  }
  // A scripted-fake failure (a missing fixture or needle) lands in the task's warnings, its last one in `error`.
  const fakeErrors = tasks.flatMap((t) => [...new Set([t.error ?? "", ...(JSON.parse(t.warnings || "[]") as string[])])]
    .filter((x) => x.includes("scripted fake")).map((x) => `${t.role} ${t.key}: ${x}`));
  const day = ctx.state.lastDay as { day?: string; runden?: { key: string; state: string; counts: Record<string, number> }[] } | undefined;
  const failures = [...base.failures];
  if (ctx.mode === "fixtures") failures.push(...fakeErrors.map((e) => `scripted fake: ${e}`));
  failures.push(...base.refusedFetches.map((f) => `refused fetch: ${f}`), ...ctx.w.afterErrors.map((e) => `after(): ${e.split("\n")[0]}`));
  return {
    mode: ctx.mode,
    ok: failures.length === 0,
    ...base,
    failures,
    runs: runs.map((r) => ({ kind: r.kind, label: r.label, status: r.status, calls: r.callCount, cap: r.callCap, periodKey: r.periodKey })),
    calls: [...byRole.entries()].map(([role, v]) => ({ role, ...v })).sort((a, b) => a.role.localeCompare(b.role)),
    failedTasks: tasks.filter((t) => t.status === "failed").map((t) => ({ role: t.role, key: t.key, error: t.error })),
    parkedTasks: tasks.filter((t) => t.status === "parked").map((t) => ({ role: t.role, key: t.key, reason: t.parkReason, notBefore: t.notBefore?.toISOString() ?? null })),
    fakeErrors,
    finalPlan: day?.day ? { day: day.day, runden: (day.runden ?? []).map((g) => ({ key: g.key, state: g.state, counts: g.counts })) } : null,
    afterErrors: [...ctx.w.afterErrors],
  };
}
