// dev · Konzept-Lernen team preview: the re-run comparison (roles and tiers, kept facts by pages and topics, drops, the transcriber) from preview.json
/**
 * What scripts/concept-team-preview.ts prints for a re-run comparison (P9b; ORCHESTRATOR-NOTES ›
 * „Acceptance for the re-run“ and decision (c)'s revert rule): per role and tier the calls, the
 * median call time, input and output tokens and the facts kept; the kept facts per page range
 * (1–10 … the last page) by tier; T1/T2/T3 per Reader topic with its units and studied units; the
 * Reader-T1 units without a studied fact; [P9c] the memory rows of the studied tiers by kind and the
 * slots they weigh, and each set with its tier, members and whether it has a set row (a unit set's
 * members count as studied facts without a row of their own); the drops by reason; the transcriber's
 * pages. The same
 * tables for a saved preview.json (`--report <dir>`), so the Hämatologie run of 2026-09-28 is
 * measured the way its re-run is (a run saved before P9b has no build or verify key per fact, so
 * its builder rows show „–“ and its verifier rows count by `verifiedBy`).
 *
 * `measureRun` is pure over the preview's data; `p9bExtras` reads what preview.json carries since
 * P9b (each fact's build and verify key, the pages whose transcript was read) and P9c (each fact's
 * set, the upload's sets and memory rows) and P9d (the pages whose transcript the guard rejected,
 * each task's last call time); `writeMeasure` prints the tables and keeps them as measure.txt beside
 * preview.json. [P9d, Could 4] The median is per CALL (a task's attempts are separate calls: its
 * last call timed from its claim, the earlier ones sharing the rest of its summed time), and
 * „transcript read“ counts accepted transcripts only (a rejected one is never stored).
 *
 * [P9e, third-run Should 4] The run accounting the fix round reads: per transcriber call its pages,
 * input tokens and the unread floor (`concept-transcribe.ts › unreadFloor`, Must 5), the pages read
 * alone and the skipped pages whose transcript stayed; per gap call the facts written and kept on
 * each planned page against its room (Must 6); and, with the item preview's items.json beside
 * preview.json or named by `--items`, every unmuted T1/T2 memory row without a live item (Must 1).
 * [P9f, run-4 Should 4] A studied set, core or procedure row counts as studying its unit (the
 * Reader-T1 and topic rows; `concept-team-accounting.ts › rowStudiedUnits`), and the models each role
 * was served are listed (override 2: every role on the team's flash). [P9g, fifth-run Could 1] Under
 * the headline the run's output tokens against its budget (`concept-team-budget.ts ›
 * outputBudgetOf`); the rows without a live item in full; [Must 4] the settle stage's and c2's
 * warnings about a Kern without an askable core. [P9h, decision 4] The settle stage's Kern hand-overs,
 * c2's core line per final Kern and the Kern bar (`concept-team-accounting.ts › kernBar`: per final Kern
 * its row, its core source and, with the item preview's drafts, a live item on that row). Run alone it
 * measures a saved preview again, with the item preview's drafts — the third command of a live run, after the
 * knowledge and the item preview, rewriting measure.txt beside preview.json (`--out` elsewhere). [P9h3, R5] After the
 * accounting, per run (knowledge, items) the failed attempts by class, the parks, Abo calls in flight per phase and the quota
 * pause (`concept-team-calls.ts`): from the rows preview.json and items.json carry, or `--db` (a COPY of the run's last
 * database — the item preview's holds both runs) for a run saved before P9h3. [P9h4, SYS-18] Each planned picture page in
 * one bucket (`concept-team-pages.ts`; run 9's p31 was in none), the failed attempts by task, a retried task's earlier
 * attempts in flight, and no lost call booked as served (`concept-team-calls.ts › servedModelsOf`). [P9h5, SYS10-7 (3)] Under the
 * transcriber lines the sparse pages no transcriber asked, read pages in no unit, units without a kept fact (`concept-team-silent.ts`):
 *
 *   npx tsx scripts/concept-team-measure.ts <preview folder> --items <item preview folder or items.json> [--out <dir>] [--db <copy of items.db>]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROLE_STATIC } from "../src/lib/concepts/concept-team-contract";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { isSinglePageKey } from "../src/lib/concepts/concept-transcribe";
import type { PreviewData, PreviewFact, PreviewRun, PreviewTask } from "./concept-team-report";
import {
  KEPT, accountingLines, accountingOf, gapRoomFromInput, inputPages, pagesIn, parseJson, readItems, rowStudiedUnits, type Accounting,
  type GapRoom, type MeasureItems, type MeasureRow,
} from "./concept-team-accounting";
import { outputBudgetLine, outputBudgetOf, type OutputBudget } from "./concept-team-budget";
import { callBlockOf, callLines, readCallExtras, readItemCalls, servedModelsOf, type CallBlock, type CallExtras } from "./concept-team-calls";
import { pageBucketLines, pageBuckets, type PageBuckets } from "./concept-team-pages";
import { dropReason, silentLines, silentOf, type Silent } from "./concept-team-silent";
import { buildLines } from "./concept-team-build-lines";

/** [P9c] What preview.json carries beside the report's run (`p9bExtras`): each fact's set, the upload's
 *  sets and its unmuted memory rows ([P9f] each with its unit, `conceptId`). A run saved before P9c has none. */
export type MeasureFact = PreviewFact & { setId?: string | null };
export interface MeasureExtras {
  facts: MeasureFact[]; transcribed: NonNullable<PreviewRun["transcribed"]>;
  sets?: { id: string; name: string; tier: string; status: string; ordered: boolean; conceptId?: string }[];
  memoryRows?: MeasureRow[];
  /** [P9d] Per source the pages whose last transcript the guard rejected (they stay figure pages). */
  transcriptRejected?: NonNullable<PreviewRun["transcribed"]>;
  /** [P9d] Per task key its last call's time (claim → finish), ms. */
  lastCallMs?: Record<string, number>;
  /** [P9e] Per transcriber task the pages it asked; per gap build its planned gap pages. */
  taskPages?: Record<string, number[]>;
  /** [P9e] Per gap build its room: the call's and, when its input carries one, each page's. */
  gapRooms?: Record<string, GapRoom>;
  /** [P9e] Per source the skipped pages whose transcript stayed (their skip lifted). */
  skipKept?: NonNullable<PreviewRun["transcribed"]>;
  /** [P9h3, R5] The run's rows with a call and the drainer's pause at its end (`concept-team-calls.ts › readCallExtras`). */
  callRows?: CallExtras["callRows"]; quotaPauseUntil?: string | null;
}

/** Pages per row of the page-range table. */
const RANGE = 10;

/** The tier a call ran at: the served (else requested) model's family, else the task's tier or its role's. */
export function tierRan(t: Pick<PreviewTask, "role" | "tier" | "model" | "servedModel">): string {
  const m = (t.servedModel ?? t.model ?? "").toLowerCase();
  if (/flash/.test(m)) return "flash";
  if (/pro/.test(m)) return "pro";
  return t.tier ?? (ROLE_STATIC as Record<string, { tier: string } | undefined>)[t.role]?.tier ?? "-";
}

/** [P9d, Could 4] A task's calls as times: one call its summed `ms`; with more (attempts), the last
 *  call `lastMs` (claim → finish) and the earlier ones sharing the rest — without `lastMs`, `ms`
 *  split evenly. */
export function callTimes(t: Pick<PreviewTask, "ms" | "calls">, lastMs?: number | null): number[] {
  if (t.ms === null || t.calls <= 0) return [];
  if (t.calls === 1) return [t.ms];
  const last = typeof lastMs === "number" && lastMs > 0 && lastMs <= t.ms ? lastMs : null;
  if (last === null) return Array.from({ length: t.calls }, () => (t.ms as number) / t.calls);
  return [...Array.from({ length: t.calls - 1 }, () => ((t.ms as number) - last) / (t.calls - 1)), last];
}

const median = (xs: readonly number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

export interface RoleRow { role: string; tier: string; calls: number; medianMs: number | null; input: number; output: number; kept: number | null }
export interface RangeRow { from: number; to: number; t1: number; t2: number; t3: number; kept: number }
export interface TopicRow { title: string; t1: number; t2: number; t3: number; units: number; studiedUnits: number }
/** [P9c] A studied tier's memory rows by kind and the slots they weigh (a set row `facts.setRowSlots`, any other row 1). */
export interface RowsRow { tier: "T1" | "T2"; fact: number; set: number; core: number; procedure: number; slots: number }
/** [P9c] A set of the upload: its tier and status, its members, the studied ones, and whether it has a set row. */
export interface SetRow { name: string; tier: string; status: string; members: number; studied: number; row: boolean }
/** [P9e] The run accounting (`scripts/concept-team-accounting.ts`) rides along. */
export interface Measure extends Accounting {
  /** [P9f] `t1Without`: the Reader-T1 units with no studied fact and no studied set, core or procedure row;
   *  `served`: per role the models that served its calls, in role order ([P9h4] a lost call by the model
   *  asked: `concept-team-calls.ts › servedModelsOf`). */
  roles: RoleRow[]; ranges: RangeRow[]; topics: TopicRow[]; t1Without: string[]; drops: { reason: string; n: number }[];
  served: { role: string; models: Record<string, number> }[];
  /** `read`: accepted transcripts; `rejected` [P9d]: the guard's last word was no; `contentPages`: content pages
   *  counted with a transcript (the lectures' coverage `transcriptPages`, null before P9d); [P9e] `alone`: pages
   *  read by a single-page call, `skipKept`: skipped pages whose transcript stayed; [P9h4] `pages`: each
   *  planned page in one bucket (`concept-team-pages.ts`). */
  transcribed: { planned: number[]; read: number[]; rejected: number[]; imageFacts: number; contentPages: number | null; alone: number[]; skipKept: number[]; pages: PageBuckets | null } | null;
  totals: { facts: number; kept: number; studied: number; setMembers: number; wallMin: number; calls: number };
  /** [P9g, fifth-run Could 1] The output tokens against the run's budget (`concept-team-budget.ts › outputBudgetOf`). */
  budget: OutputBudget;
  /** Null for a run saved before P9c. */
  rows: RowsRow[] | null; sets: SetRow[] | null;
  /** [P9h3, R5] Per run with call rows (knowledge, items) its call block, and the drainer's last pause (`concept-team-calls.ts`). */
  calls: CallBlock[]; quotaPause: string | null;
  /** [P9h5, SYS10-7 (3)] What the unread bar asks about (`concept-team-silent.ts › silentOf`); null for a run without units. */
  silent: Silent | null;
}

/** [P9c] Memory rows and sets of a run saved with them (`MeasureExtras`), else null. */
function rowsAndSets(run: PreviewRun & Partial<MeasureExtras>): Pick<Measure, "rows" | "sets"> & { setMembers: number } {
  const facts = run.facts as MeasureFact[];
  const studied = (f: MeasureFact) => f.teachable && f.tier !== "T3";
  const rowIds = new Set((run.memoryRows ?? []).filter((m) => m.unitKind === "set").map((m) => m.unitId));
  const rows = run.memoryRows ? (["T1", "T2"] as const).map((tier): RowsRow => {
    const mine = (run.memoryRows ?? []).filter((m) => m.tier === tier), n = (kind: string) => mine.filter((m) => m.unitKind === kind).length;
    return { tier, fact: n("fact"), set: n("set"), core: n("core"), procedure: n("procedure"), slots: mine.length - n("set") + n("set") * CONCEPT_POLICY.facts.setRowSlots };
  }) : null;
  const sets = run.sets ? run.sets.map((x): SetRow => {
    const members = facts.filter((f) => f.setId === x.id);
    return { name: x.name, tier: x.tier, status: x.status, members: members.length, studied: members.filter(studied).length, row: rowIds.has(x.id) };
  }) : null;
  return { rows, sets, setMembers: facts.filter((f) => studied(f) && !!f.setId && rowIds.has(f.setId)).length };
}

/** The comparison tables of a run (pure); `items` [P9e]: the item preview's drafts, when there are any; `itemCalls` [P9h3]: the
 *  item run's call rows and pause (`concept-team-calls.ts › readItemCalls`). */
export function measureRun(data: Pick<PreviewData, "sources">, run: PreviewRun & Partial<MeasureExtras>, items: MeasureItems | null = null, itemCalls: CallExtras | null = null): Measure {
  const groups = new Map<string, PreviewTask[]>();
  for (const t of run.tasks.filter((x) => x.calls > 0 || x.inputTokens || x.outputTokens)) {
    const group = `${t.role}|${tierRan(t)}`;
    groups.set(group, [...(groups.get(group) ?? []), t]);
  }
  const keyed = run.facts.some((f) => f.buildKey !== undefined);
  const roles = [...groups.entries()].map(([group, ts]): RoleRow => {
    const [role, tier] = group.split("|");
    const keys = new Set(ts.map((t) => t.key));
    const kept = role === "builder" ? (keyed ? run.facts.filter((f) => KEPT.has(f.status) && keys.has(f.buildKey ?? "")).length : null)
      : role === "verifier" ? run.facts.filter((f) => f.status === "verified" && (keyed ? keys.has(f.verifyKey ?? "") : f.verifiedBy === tier)).length
      : null;
    return {
      role, tier, calls: ts.reduce((n, t) => n + t.calls, 0), medianMs: median(ts.flatMap((t) => callTimes(t, run.lastCallMs?.[t.key]))),
      input: ts.reduce((n, t) => n + (t.inputTokens ?? 0), 0), output: ts.reduce((n, t) => n + (t.outputTokens ?? 0), 0), kept,
    };
  }).sort((a, b) => Object.keys(ROLE_STATIC).indexOf(a.role) - Object.keys(ROLE_STATIC).indexOf(b.role) || a.tier.localeCompare(b.tier));

  const kept = run.facts.filter((f) => KEPT.has(f.status));
  const last = Math.max(1, ...data.sources.map((s) => s.pageCount), ...run.facts.map((f) => f.page));
  const ranges: RangeRow[] = [];
  for (let from = 1; from <= last; from += RANGE) {
    const to = Math.min(last, from + RANGE - 1);
    const mine = kept.filter((f) => f.page >= from && f.page <= to);
    ranges.push({ from, to, t1: mine.filter((f) => f.tier === "T1").length, t2: mine.filter((f) => f.tier === "T2").length, t3: mine.filter((f) => f.tier === "T3").length, kept: mine.length });
  }

  const studiedBy = new Set([...run.facts.filter((f) => f.teachable && f.tier !== "T3").map((f) => f.unitId), ...rowStudiedUnits({ facts: run.facts as MeasureFact[], sets: run.sets, memoryRows: run.memoryRows })]);
  const topics = run.lectures.map((l): TopicRow => {
    const facts = run.facts.filter((f) => f.lectureId === l.id && f.teachable);
    const units = run.units.filter((u) => u.lectureId === l.id);
    return {
      title: l.title, t1: facts.filter((f) => f.tier === "T1").length, t2: facts.filter((f) => f.tier === "T2").length, t3: facts.filter((f) => f.tier === "T3").length,
      units: units.length, studiedUnits: units.filter((u) => studiedBy.has(u.id)).length,
    };
  });
  const t1Without = run.units.filter((u) => u.tier === "T1" && !studiedBy.has(u.id)).map((u) => u.name);

  const drops = new Map<string, number>();
  for (const f of run.facts.filter((x) => x.status === "dropped" || x.status === "duplicate")) drops.set(dropReason(f), (drops.get(dropReason(f)) ?? 0) + 1);

  const planned = data.sources.flatMap((s) => s.pages.filter((p) => p.pictureBody || p.largeFigure).map((p) => p.page));   // [P9h5] large figures too
  const transcribing = run.tasks.some((t) => t.role === "transcriber");
  const { rows, sets, setMembers } = rowsAndSets(run);
  return {
    rows, sets, served: servedModelsOf(run.tasks, run.callRows), silent: silentOf(data.sources, run),
    roles, ranges, topics, t1Without, drops: [...drops].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason)),
    transcribed: transcribing || planned.length
      ? {
        planned, read: (run.transcribed ?? []).flatMap((s) => s.pages), rejected: (run.transcriptRejected ?? []).flatMap((s) => s.pages),
        imageFacts: run.facts.filter((f) => f.anchorKind === "image").length,
        contentPages: run.lectures.map((l) => l.coverage.transcriptPages).find((n): n is number => typeof n === "number") ?? null,
        alone: run.tasks.filter((t) => t.role === "transcriber" && isSinglePageKey(t.key)).flatMap((t) => run.taskPages?.[t.key] ?? []).sort((a, b) => a - b),
        skipKept: (run.skipKept ?? []).flatMap((s) => s.pages), pages: pageBuckets(data.sources, run),
      }
      : null,
    ...accountingOf(run, items),
    totals: {
      facts: run.facts.length, kept: kept.length, studied: run.facts.filter((f) => f.teachable && f.tier !== "T3").length, setMembers,
      wallMin: Math.round(run.wallMs / 6_000) / 10, calls: run.callCount || run.tasks.reduce((n, t) => n + t.calls, 0),
    },
    budget: outputBudgetOf(run.tasks, data.sources),
    calls: [...(run.callRows ? [callBlockOf("knowledge run", run.callRows, run.tasks)] : []), ...(itemCalls ? [callBlockOf("item run", itemCalls.callRows)] : [])],
    quotaPause: itemCalls ? itemCalls.quotaPauseUntil : run.quotaPauseUntil ?? null,
  };
}

const pad = (v: string | number, n: number) => String(v).padStart(n);
const thousands = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));

/** The tables as plain text lines (the preview prints them and writes measure.txt beside preview.json). */
export function measureLines(m: Measure): string[] {
  const out: string[] = [];
  out.push(`re-run measure · ${m.totals.calls} calls · ${m.totals.wallMin} min wall · ${m.totals.facts} facts, ${m.totals.kept} kept, ${m.totals.studied} studied (T1/T2 teachable; ${m.totals.setMembers} of them members of a set row)`);
  out.push(outputBudgetLine(m.budget));
  out.push("", "role · tier            calls  s / call   input   output   facts kept");
  for (const r of m.roles) {
    out.push(`${`${r.role} · ${r.tier}`.padEnd(22)} ${pad(r.calls, 5)}  ${pad(r.medianMs === null ? "–" : (r.medianMs / 1000).toFixed(0), 8)}  ${pad(thousands(r.input), 6)}  ${pad(thousands(r.output), 7)}  ${pad(r.kept ?? "–", 11)}`);
  }
  out.push("", "pages      T1   T2   T3   kept");
  for (const r of m.ranges) out.push(`${`${r.from}–${r.to}`.padEnd(9)} ${pad(r.t1, 3)}  ${pad(r.t2, 3)}  ${pad(r.t3, 3)}  ${pad(r.kept, 5)}`);
  out.push("", "Reader topic                                    T1   T2   T3   units studied");
  for (const t of m.topics) out.push(`${t.title.slice(0, 46).padEnd(46)}  ${pad(t.t1, 3)}  ${pad(t.t2, 3)}  ${pad(t.t3, 3)}   ${t.studiedUnits}/${t.units}`);
  out.push("", `Reader-T1 units without a studied fact or set/core row (${m.t1Without.length}): ${m.t1Without.join(", ") || "none"}`);
  if (m.rows) {
    out.push("", `memory rows   fact  set  core  proc  slots (a set row ${CONCEPT_POLICY.facts.setRowSlots})`);
    for (const r of m.rows) out.push(`${r.tier.padEnd(12)} ${pad(r.fact, 5)} ${pad(r.set, 4)} ${pad(r.core, 5)} ${pad(r.procedure, 5)} ${pad(r.slots, 6)}`);
    out.push(`T1 + T2: ${m.rows.reduce((n, r) => n + r.fact + r.set + r.core + r.procedure, 0)} rows`);
  }
  if (m.sets?.length) {
    out.push("", "sets                                          tier  status    members studied  set row");
    for (const x of m.sets) out.push(`${x.name.slice(0, 44).padEnd(44)}  ${x.tier.padEnd(4)}  ${x.status.padEnd(8)}  ${pad(x.members, 7)} ${pad(x.studied, 7)}  ${x.row ? "yes" : "no"}`);
  }
  if (m.served.length) out.push("", `served models (calls): ${m.served.map((r) => `${r.role} ${Object.entries(r.models).map(([id, n]) => `${id} ×${n}`).join(", ")}`).join(" · ")}`);
  out.push("", "drops by reason");
  for (const d of m.drops) out.push(`  ${pad(d.n, 4)}  ${d.reason}`);
  if (m.transcribed) {
    const t = m.transcribed;
    out.push("", `transcriber: ${t.planned.length} picture-body page(s) planned [${t.planned.join(", ")}] · transcript read on ${t.read.length} [${t.read.join(", ")}]`
      + ` · rejected on ${t.rejected.length} [${t.rejected.join(", ")}] · ${t.imageFacts} fact(s) anchored in a transcript`
      + (t.contentPages === null ? "" : ` · ${t.contentPages} content page(s) counted with their transcript`)
      + ` · read alone ${t.alone.length} [${t.alone.join(", ")}] · kept although skipped ${t.skipKept.length} [${t.skipKept.join(", ")}]`, ...pageBucketLines(t.pages));
  }
  out.push(...silentLines(m.silent), ...accountingLines(m), ...callLines(m.calls, m.quotaPause));
  return out;
}

/**
 * What preview.json carries since P9b, read back after the run: each fact's build and verify task
 * key, and per source the pages whose transcript stands in their text (its stats'
 * `transcribedPages`, `concept-knowledge-store.ts › sourcePageFlags`); [P9c] each fact's set, the
 * upload's sets and its unmuted memory rows ([P9f] with their unit); [P9d] per source the pages whose transcript the guard
 * rejected, and per task its last call's time; [P9h3, R5] the rows with a call and the drainer's pause (`MeasureExtras`).
 */
export async function p9bExtras(runId: string, userId: string, facts: readonly PreviewFact[]): Promise<MeasureExtras> {
  const { prisma } = await import("../src/lib/db");
  const { sourcePageFlags } = await import("../src/lib/concepts/concept-knowledge-store");
  const unitIds = (await prisma.concept.findMany({ where: { userId, lecture: { uploadId: runId } }, select: { id: true } })).map((u) => u.id);
  const [tasks, rows, sources, sets, memoryRows] = await Promise.all([
    prisma.conceptTask.findMany({ where: { runId }, select: { id: true, key: true, role: true, input: true, startedAt: true, finishedAt: true } }),
    prisma.conceptFact.findMany({ where: { userId, id: { in: facts.map((f) => f.id) } }, select: { id: true, buildTaskId: true, verifyTaskId: true, setId: true } }),
    prisma.conceptSource.findMany({ where: { userId, uploadId: runId }, orderBy: { ordinal: "asc" }, select: { id: true, stats: true } }),
    prisma.conceptFactSet.findMany({
      where: { userId, conceptId: { in: unitIds } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true, tier: true, status: true, ordered: true, conceptId: true },
    }),
    prisma.conceptMemory.findMany({ where: { userId, conceptId: { in: unitIds }, muted: false }, select: { unitKind: true, unitId: true, tier: true, conceptId: true } }),
  ]);
  const key = new Map(tasks.map((t) => [t.id, t.key]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const flags = sources.map((s) => ({ sourceId: s.id, flags: sourcePageFlags(s.stats) }));
  const pagesOf = (pick: (f: (typeof flags)[number]["flags"]) => ReadonlySet<number>) =>
    flags.map((s) => ({ sourceId: s.sourceId, pages: [...pick(s.flags)].sort((a, b) => a - b) })).filter((s) => s.pages.length);
  const inputs = tasks.filter((t) => t.role === "transcriber" || /^gap:/.test(t.key)).map((t) => ({ key: t.key, input: parseJson(t.input) }));
  return {
    taskPages: Object.fromEntries(inputs.map((t) => [t.key, inputPages(t.input.gapPages ?? t.input.pages)])),
    gapRooms: Object.fromEntries(inputs.filter((t) => /^gap:/.test(t.key)).map((t) => [t.key, gapRoomFromInput(t.input)])),
    skipKept: sources.map((s) => ({ sourceId: s.id, pages: pagesIn(parseJson(s.stats).skipKeptPages).sort((a, b) => a - b) })).filter((s) => s.pages.length),
    facts: facts.map((f) => ({
      ...f, buildKey: key.get(byId.get(f.id)?.buildTaskId ?? "") ?? null, verifyKey: key.get(byId.get(f.id)?.verifyTaskId ?? "") ?? null, setId: byId.get(f.id)?.setId ?? null,
    })),
    transcribed: pagesOf((f) => f.transcribed), transcriptRejected: pagesOf((f) => f.transcriptRejected),
    lastCallMs: Object.fromEntries(tasks.flatMap((t) => (t.startedAt && t.finishedAt ? [[t.key, t.finishedAt.getTime() - t.startedAt.getTime()]] : []))),
    sets, memoryRows, ...(await readCallExtras(runId, userId)),
  };
}

/** The comparison printed and written as measure.txt into `outDir` (nothing without a run);
 *  [P9e] with the item rows when `items` is given or items.json lies in `outDir`, [P9h3] its call rows likewise. */
export function writeMeasure(outDir: string, data: PreviewData, items: MeasureItems | null = readItems(outDir), itemCalls: CallExtras | null = readItemCalls(outDir)?.calls ?? null): void {
  if (!data.run) return;
  const lines = [...measureLines(measureRun(data, data.run, items, itemCalls)), ...buildLines(data.run)];   // [P9h5b] two build lines
  fs.writeFileSync(path.join(outDir, "measure.txt"), `${lines.join("\n")}\n`);
  console.log(`\n${lines.join("\n")}`);
}

/** [P9e, P9f] The command line: the preview folder, `--items` (the item preview's folder or items.json),
 *  `--out` (where measure.txt goes; the preview folder by default). Null for a usage error. */
export function measureArgs(argv: readonly string[]): { dir: string; items: string | null; out: string | null; db: string | null } | null {
  const valued = new Set(["--items", "--out", "--db"]);
  const value = (flag: string) => { const i = argv.indexOf(flag); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : "") : null; };
  const dirs = argv.filter((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1] ?? ""));
  const items = value("--items"), out = value("--out"), db = value("--db");
  if (dirs.length !== 1 || items === "" || out === "" || db === "" || argv.some((a) => a.startsWith("--") && !valued.has(a))) return null;
  return { dir: dirs[0], items, out, db };
}

/** [P9h3, R5] `--db`: the call rows of the preview's run and of the item run (`itemRunId`, when the copy holds it) and the
 *  pause, from a saved database — opened alone (no Turso), so give it a COPY. The item run's extras, else null. */
async function callsFromDb(file: string, data: PreviewData, itemRunId: string | null): Promise<CallExtras | null> {
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN"]) delete process.env[k];
  process.env.DATABASE_URL = `file:${path.resolve(file)}`;
  const { prisma } = await import("../src/lib/db");
  const extras = async (id: string | null) => {
    const user = id ? (await prisma.conceptRun.findUnique({ where: { id }, select: { userId: true } }))?.userId : null;
    return id && user ? readCallExtras(id, user) : null;
  };
  const run = await extras(data.run?.id ?? null);
  if (data.run && run) Object.assign(data.run, run);
  const items = await extras(itemRunId);
  await prisma.$disconnect();
  return items;
}

/** [P9e] Run alone: a saved preview measured again, with an item preview's drafts (`--items`). */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = measureArgs(process.argv.slice(2));
  const json = args ? path.join(path.resolve(args.dir), "preview.json") : "";
  if (!args || !fs.existsSync(json)) {
    console.error("usage: npx tsx scripts/concept-team-measure.ts <preview folder> --items <item preview folder or items.json> [--out <dir>] [--db <copy of items.db>]");
    process.exit(2);
  }
  const from = args.items ? path.resolve(args.items) : path.dirname(json);
  const items = readItems(from), itemRun = readItemCalls(from);
  if (args.items && !items) console.error(`no items.json at ${args.items}: the item rows are left out`);
  const out = args.out ? path.resolve(args.out) : path.dirname(json);
  const data = JSON.parse(fs.readFileSync(json, "utf8")) as PreviewData;
  if (args.db && !fs.existsSync(args.db)) {
    console.error(`no database at ${args.db}`);
    process.exit(2);
  }
  const done = (itemCalls: CallExtras | null) => { fs.mkdirSync(out, { recursive: true }); writeMeasure(out, data, items, itemCalls); };
  if (!args.db) done(itemRun?.calls ?? null);
  else void callsFromDb(args.db, data, itemRun?.runId ?? null).then(done, (e: unknown) => { console.error(e); process.exit(1); });
}
