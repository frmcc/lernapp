// dev · Konzept-Lernen team preview: measure.txt call accounting (failed attempts by class and by task, parks, the quota pause, Abo calls in flight)
/**
 * [P9h3, R5 — speed-SP4] The call rows the measure prints after its accounting (`scripts/concept-team-measure.ts ›
 * measureLines`). Run 9 is the first live test of the quota parks (P9h2 K8, P9h3 R5) and the cut-off retry (K6) at width 6,
 * and run 8's measure showed none of it: its stopped item attempt's 35 failed calls were counted from log lines (68 = two
 * lines per failure), its concurrency by the speed judge's own scripts (`conc.py`, `idle.py`). Read from the run's task rows
 * (`readCallExtras`: saved in preview.json by `p9bExtras`, in items.json by the item preview, or read from a saved database
 * by the measure's `--db`), pure from there (`callBlockOf`, `callLines`):
 *   - attempts minus served by class: per row with a call, its attempts plus its parks (a park refunds its attempt) minus
 *     the one served (a model served it), the rest classed by the text the row kept last — a stored reason by name, else its
 *     final failure's provider message (its last warning) or a retry's error (`classifyFailure`, a content block by
 *     `isContentBlock`) — and its parks by their reason, the last park's ([P9h3 review FID-1] a claim keeps it,
 *     `concept-team-queue.ts › claimData`; a row saved before that and claimed again books „park (reason not kept)“);
 *   - the parks: per row its reason, count and notBefore — while it is still parked when it may run, else the row's last
 *     (the park's, or what released it: a served probe's time, a retry's);
 *   - [P9h4] the failed attempts by task (`FailedTask`): each one's number, class and window, how the task ended;
 *   - the drainer's `quotaPauseUntil` as the run left it (null: never set, or ended by a served call);
 *   - Abo calls in flight: the run's window (first claim to last finish) and each phase's (task key: read, build, gap,
 *     verify, items), the mean and peak of ALL Abo calls in flight in it and the idle lane-minutes of the run's Abo lanes
 *     (those that took a call) in it — phase windows overlap where phases run side by side. [P9h4] Every attempt with a
 *     window counts (`attemptsOf`), a task once in its „tasks“ column. Run 8's knowledge: 47 calls on 5 lanes, peak 5,
 *     mean 4.08, ≈ 22.8 lane-min idle.
 *
 * [P9h4, SYS-18 — knowledge-K9-6, speed-SP9-4, fixes-ACC9-6] Run 9's block said „content block 4“ and named no task; a row
 * kept only its last attempt, so reader:1's content-blocked first attempt (224 s, before its served second) was in no
 * window — the knowledge run read mean 3.50 for 3.62 and 46.0 idle lane-min for 42.2 —; and the measure's served-models
 * line booked that attempt as served („reader gemini-3.8-flash-high ×4“, 3 served). Now a row's earlier attempts are
 * rebuilt from its summed call time and its retry time (`attemptsOf`), `callLines` names every failed attempt, and the
 * served-models line gives a failed attempt's lost call to the model asked (`servedModelsOf`).
 */
import fs from "node:fs";
import path from "node:path";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { ROLE_STATIC } from "../src/lib/concepts/concept-team-contract";
import { TEAM_TASK_ERRORS, classifyFailure } from "../src/lib/concepts/concept-team-policy";
import { isContentBlock } from "../src/lib/concepts/concept-transcribe";
import type { PreviewTask } from "./concept-team-report";

/** One task row with a model call, as the call accounting reads it (ISO times). */
export interface CallRow {
  key: string; role: string; status: string; lane: string | null;
  /** Its last attempt's claim and finish; null while it never ended. */
  start: string | null; end: string | null;
  attempts: number; calls: number; parkCount: number; parkReason: string | null; notBefore: string | null;
  /** A model served one of its calls (`servedModel` set). */
  served: boolean;
  /** Its stored error (a reason, or a retry's provider message) and its last warning (a final failure's provider message). */
  error: string | null; lastWarning: string | null;
  /** [P9h4, SYS-18] Its summed call time, every attempt's (ms; `concept-team-queue.ts › addCallCost`); a row saved before
   *  P9h4 has none and takes its task's (`withTaskMs`). */
  ms?: number | null;
}
/** What preview.json and items.json carry since P9h3: the run's call rows and the drainer's pause at the end. */
export interface CallExtras { callRows: CallRow[]; quotaPauseUntil: string | null }
/** One window of Abo calls in flight: the run's or a phase's (`phase`), its own tasks ([P9h4] each once, however many of its
 *  attempts lie in it), from/to (ms), the mean and peak of all Abo calls in flight in it, and the idle lane-minutes in it. */
export interface InFlightRow { phase: string; calls: number; from: number; to: number; mean: number; peak: number; idleLaneMin: number }
/** [P9h4, SYS-18] One attempt of a task row (`attemptsOf`): its number — 0 for a park, which refunds its attempt —, „served“
 *  or how it failed (the row's class, a park's reason), and its claim → end window (ms since the epoch), `rebuilt` (≈) from
 *  the row's retry time; null when the row keeps no time for it. */
export interface AttemptRow { n: number; cls: string; start: number | null; end: number | null; rebuilt: boolean }
/** [P9h4, SYS-18] A task with a failed attempt, as `callLines` names it: its failed attempts and parks in order, the attempt
 *  a model served (0: none), its status and notBefore. */
export interface FailedTask { key: string; failed: AttemptRow[]; servedAt: number; status: string; notBefore: string | null }
/** The call accounting of one run (`callBlockOf`). */
export interface CallBlock {
  label: string; attempts: number; served: number; failed: { cls: string; n: number }[];
  /** [P9h4] The tasks behind `failed`, one a line. */
  failedTasks: FailedTask[];
  parks: { key: string; reason: string | null; count: number; notBefore: string | null; parked: boolean }[];
  lanes: string[]; inFlight: InFlightRow[];
}

/** The task rows of a run that made a call and the user's pause, as the database holds them (the preview's, or a copy). */
export async function readCallExtras(runId: string, userId: string): Promise<CallExtras> {
  const { prisma } = await import("../src/lib/db");
  const [tasks, drainer] = await Promise.all([
    prisma.conceptTask.findMany({
      where: { runId, calls: { gt: 0 } }, orderBy: [{ createdAt: "asc" }, { key: "asc" }],
      select: {
        key: true, role: true, status: true, laneId: true, startedAt: true, finishedAt: true, attempts: true, calls: true, parkCount: true, parkReason: true, notBefore: true,
        servedModel: true, error: true, warnings: true, ms: true,
      },
    }),
    prisma.conceptDrainer.findUnique({ where: { userId }, select: { quotaPauseUntil: true } }),
  ]);
  const last = (warnings: string): string | null => { try { const w: unknown = JSON.parse(warnings); return Array.isArray(w) && typeof w.at(-1) === "string" ? (w.at(-1) as string) : null; } catch { return null; } };
  return {
    callRows: tasks.map((t): CallRow => ({
      key: t.key, role: t.role, status: t.status, lane: t.laneId, start: t.startedAt?.toISOString() ?? null, end: t.finishedAt?.toISOString() ?? null,
      attempts: t.attempts, calls: t.calls, parkCount: t.parkCount, parkReason: t.parkReason, notBefore: t.notBefore?.toISOString() ?? null,
      served: t.servedModel !== null, error: t.error, lastWarning: last(t.warnings), ms: t.ms,
    })),
    quotaPauseUntil: drainer?.quotaPauseUntil?.toISOString() ?? null,
  };
}

/** [P9h4, SYS-18] Rows saved before P9h4 lack their summed call time: each takes its task's `ms` by key (preview.json's and
 *  items.json's `tasks` carry it); a row without either stays as it is. */
export function withTaskMs(rows: readonly CallRow[], tasks: readonly { key: string; ms: number | null }[]): CallRow[] {
  const ms = new Map(tasks.map((t) => [t.key, t.ms]));
  return rows.map((r) => (r.ms === undefined && ms.has(r.key) ? { ...r, ms: ms.get(r.key) ?? null } : r));
}

/** The item preview's run as items.json names it (`where`: the file or its folder): its id, and its call rows and the pause
 *  when the item preview wrote them (since P9h3; [P9h4] each row with its task's `ms`); null without items.json. */
export function readItemCalls(where: string): { runId: string | null; calls: CallExtras | null } | null {
  const file = where.endsWith(".json") ? where : path.join(where, "items.json");
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as { runId?: unknown; tasks?: unknown } & Partial<CallExtras>;
  const tasks = Array.isArray(data.tasks) ? (data.tasks as { key: string; ms: number | null }[]) : [];
  return {
    runId: typeof data.runId === "string" ? data.runId : null,
    calls: Array.isArray(data.callRows) ? { callRows: withTaskMs(data.callRows, tasks), quotaPauseUntil: data.quotaPauseUntil ?? null } : null,
  };
}

/** The reasons a row stores (`TEAM_TASK_ERRORS`) that name their class; a transient one leaves it to the provider's message. */
const STORED: Record<string, string> = {
  [TEAM_TASK_ERRORS.contentBlock]: "content block", [TEAM_TASK_ERRORS.readTimeout]: "timeout", [TEAM_TASK_ERRORS.timeout]: "timeout",
  [TEAM_TASK_ERRORS.parse]: "parse miss", [TEAM_TASK_ERRORS.cap]: "cap", [TEAM_TASK_ERRORS.permanent]: "permanent", [TEAM_TASK_ERRORS.notBuilt]: "permanent",
};
/** The order classes print in (others after them, by name). [P9h6, run-13 S7 — SP12-3, ACC12-8, ACC13-5] A denied shell tool
 *  prints as `denied`, after cut_off: `concept-team-policy.ts › classifyFailure` names it apart since P9h6 (before, every
 *  denial booked as cut_off: run 13's „cut_off 1“ and „cut_off 3“ were its 4 denials, run 12's „cut_off 1“ its 1). */
const CLASS_ORDER = ["quota", "cut_off", "denied", "content block", "transient", "timeout", "parse miss", "credits", "long_park", "cap", "permanent", "park (reason not kept)"];

/** The class of a row's failed attempts other than its parks: a stored reason by name, else the provider's message — a final
 *  failure's last warning, a retry's error — read as the drainer read it (a „Grund:“ text as subscriptionOnly's). */
export function failedClassOf(row: Pick<CallRow, "status" | "error" | "lastWarning">): string {
  const named = row.error ? STORED[row.error] : undefined;
  if (named) return named;
  const text = row.status === "failed" ? row.lastWarning ?? row.error : row.error;
  if (!text) return "unknown";
  if (isContentBlock(text)) return "content block";
  return classifyFailure({ name: text.includes("Grund:") ? "SubscriptionOnlyError" : "", message: text });
}

/** The phase of a task key, as the speed judge's conc.py reads it. */
export function phaseOf(key: string): string {
  return /^(reader|transcribe)/.test(key) ? "read" : /^gap/.test(key) ? "gap" : /^build/.test(key) ? "build"
    : /^(verify|repair)/.test(key) ? "verify" : /^(qa|chk)/.test(key) ? "items" : "other";
}

/** Statuses whose row `end` is its last attempt's finish. */
const ENDED = new Set(["done", "failed", "cancelled"]);

/**
 * [P9h4, SYS-18 — speed-SP9-4, fixes-ACC9-6] Every attempt of a row, earliest first, then its parks. A row keeps its last
 * claim and finish, its summed call time (`ms`) and the notBefore its last retry set (`concept-team-queue.ts › requeueTask`),
 * so: the last attempt as the row keeps it — a pending retry's end is its notBefore less the delay after it —; the earlier
 * ones rebuilt (≈), each an equal share of the time the last one did not take, the one before the last claim ending at the
 * row's notBefore less the policy's delay after it (`concept-team-policy.ts › failureAction`: `retryDelayMs` by attempt,
 * none after a cut-off, [P9h6] a denied tool or a timeout — the class the row kept last), each one before ending that delay
 * before the next began. A row with a park keeps no time for its earlier attempts (its notBefore may be the park's), and none
 * for a park but a parked row's claim. Run 9's reader:1 (attempts 2, ms 362,881, served 18:09:20.8–18:11:39.4, notBefore 18:09:19.1): its
 * content-blocked first attempt ≈ 18:04:34.8–18:08:19.1, as the speed judge placed it by hand (`idle9.py`).
 */
export function attemptsOf(r: CallRow, delays: readonly number[] = CONCEPT_POLICY.team.retryDelayMs): AttemptRow[] {
  const cls = failedClassOf(r), at = (iso: string | null) => (iso ? Date.parse(iso) : null);
  const delay = (n: number) => (cls === "cut_off" || cls === "denied" || cls === "timeout" || !delays.length ? 0 : delays[Math.min(delays.length - 1, Math.max(0, n - 1))]);
  const start = at(r.start), notBefore = at(r.notBefore), ended = ENDED.has(r.status), parked = r.status === "parked";
  let end = ended ? at(r.end) : null, rebuilt = false;
  if (r.status === "queued" && r.attempts > 0 && start !== null && notBefore !== null && notBefore - delay(r.attempts) >= start) {
    end = notBefore - delay(r.attempts);
    rebuilt = true;
  }
  const earlier = parked ? r.attempts : Math.max(0, r.attempts - 1);
  const out: AttemptRow[] = Array.from({ length: earlier }, (_, i) => ({ n: i + 1, cls, start: null, end: null, rebuilt: false }));
  const spent = typeof r.ms === "number" && start !== null && end !== null ? r.ms - (end - start) : 0;
  if (earlier > 0 && !r.parkCount && spent > 0 && start !== null && (notBefore !== null || !ended)) {
    const share = spent / earlier, placed: AttemptRow[] = [];
    let e = (ended ? (notBefore as number) : start) - delay(earlier);
    for (let n = earlier; n >= 1 && e <= start && e - share > 0; n--) {
      placed.unshift({ n, cls, start: e - share, end: e, rebuilt: true });
      e -= share + delay(n - 1);
    }
    if (placed.length === earlier) out.splice(0, earlier, ...placed);
  }
  if (!parked && r.attempts > 0) out.push({ n: r.attempts, cls: r.served ? "served" : ended || r.status === "queued" ? cls : r.status, start, end, rebuilt });
  else if (r.served && earlier > 0) out[earlier - 1] = { ...out[earlier - 1], cls: "served" };
  for (let i = 0; i < r.parkCount; i++) {
    out.push({ n: 0, cls: r.parkReason ?? "(reason not kept)", start: parked && i === r.parkCount - 1 ? start : null, end: null, rebuilt: false });
  }
  return out;
}

/** Abo calls in flight: the run's window, then each phase's in read · build · gap · verify · items order (`InFlightRow`);
 *  [P9h4] every attempt with a window (`attemptsOf`). */
export function inFlightOf(rows: readonly CallRow[]): { lanes: string[]; rows: InFlightRow[] } {
  const calls = rows.flatMap((r) => (r.lane?.startsWith("abo:")
    ? attemptsOf(r).flatMap((a) => (a.start !== null && a.end !== null ? [{ key: r.key, phase: phaseOf(r.key), lane: r.lane as string, s: a.start, e: a.end }] : []))
    : []));
  const lanes = [...new Set(calls.map((c) => c.lane))].sort();
  const window = (phase: string, own: typeof calls): InFlightRow => {
    const from = Math.min(...own.map((c) => c.s)), to = Math.max(...own.map((c) => c.e)), span = to - from;
    const inside = calls.filter((c) => c.s < to && c.e > from).map((c) => ({ s: Math.max(c.s, from), e: Math.min(c.e, to) }));
    const busy = inside.reduce((n, c) => n + (c.e - c.s), 0);
    // Ends before starts at one instant: back-to-back calls on a lane are never two at once.
    const events = inside.flatMap((c) => [[c.s, 1], [c.e, -1]] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let n = 0, peak = 0;
    for (const [, d] of events) peak = Math.max(peak, (n += d));
    return { phase, calls: new Set(own.map((c) => c.key)).size, from, to, mean: span > 0 ? busy / span : 0, peak, idleLaneMin: Math.max(0, lanes.length * span - busy) / 60_000 };
  };
  if (!calls.length) return { lanes, rows: [] };
  const phases = ["read", "build", "gap", "verify", "items", "other"].filter((p) => calls.some((c) => c.phase === p));
  return { lanes, rows: [window("run", calls), ...phases.map((p) => window(p, calls.filter((c) => c.phase === p)))] };
}

/** The call accounting of one run's rows (`CallBlock`); [P9h4] `tasks`: the run's tasks, whose `ms` a row saved without its
 *  own takes (`withTaskMs`). */
export function callBlockOf(label: string, rows: readonly CallRow[], tasks: readonly { key: string; ms: number | null }[] = []): CallBlock {
  const timed = withTaskMs(rows, tasks);
  const failed = new Map<string, number>();
  const add = (cls: string, n: number) => { if (n > 0) failed.set(cls, (failed.get(cls) ?? 0) + n); };
  for (const r of timed) {
    add(r.parkReason ?? "park (reason not kept)", r.parkCount);
    add(failedClassOf(r), r.attempts - (r.served ? 1 : 0));
  }
  const rank = (c: string) => (CLASS_ORDER.includes(c) ? CLASS_ORDER.indexOf(c) : CLASS_ORDER.length);
  const { lanes, rows: inFlight } = inFlightOf(timed);
  return {
    label, attempts: timed.reduce((n, r) => n + r.attempts + r.parkCount, 0), served: timed.filter((r) => r.served).length,
    failed: [...failed].map(([cls, n]) => ({ cls, n })).sort((a, b) => rank(a.cls) - rank(b.cls) || a.cls.localeCompare(b.cls)),
    failedTasks: timed.flatMap((r): FailedTask[] => {
      const all = attemptsOf(r), lost = all.filter((a) => a.cls !== "served");
      return lost.length ? [{ key: r.key, failed: lost, servedAt: all.find((a) => a.cls === "served")?.n ?? 0, status: r.status, notBefore: r.notBefore }] : [];
    }),
    parks: timed.filter((r) => r.parkCount > 0).map((r) => ({ key: r.key, reason: r.parkReason, count: r.parkCount, notBefore: r.notBefore, parked: r.status === "parked" })),
    lanes, inFlight,
  };
}

/** A task as the served-models line reads it (preview.json's `tasks`). */
export type ServedTask = Pick<PreviewTask, "key" | "role" | "status" | "attempts" | "calls" | "model" | "servedModel" | "error" | "warnings">;
/** The classes whose failed attempt lost no reply: a parse miss was answered, a cap made no call, and a row that kept no
 *  text cannot tell (its calls stay with its model, as before P9h4). */
const NOT_LOST = new Set(["parse miss", "cap", "unknown"]);

/** [P9h4, SYS-18] A task's calls that got no reply: one per failed attempt the class the row kept last says was lost (a
 *  content block, a cut-off, a timeout, a provider error, a quota or credits text; `NOT_LOST` keeps them) and one per park,
 *  never more than its calls less its served one. */
export function lostCalls(t: ServedTask, parks = 0): number {
  const served = t.servedModel !== null ? 1 : 0;
  const cls = failedClassOf({ status: t.status, error: t.error, lastWarning: t.warnings.at(-1) ?? null });
  return Math.max(0, Math.min(t.calls - served, (NOT_LOST.has(cls) ? 0 : Math.max(0, t.attempts - served)) + parks));
}

/** [P9h4, SYS-18 — fixes-ACC9-6, speed-SP9-4] Per role, in role order, the calls each model served: a task's calls less its
 *  lost ones (`lostCalls`; its parks from `rows`) go to its served model; those and every call of a task no model served go
 *  to the model it asked, „<model> (asked, none served)“ — a blocked attempt is never booked as served. Run 9's line read
 *  „reader gemini-3.8-flash-high ×4“ with 3 reader calls served (reader:1's first was content-blocked). */
export function servedModelsOf(tasks: readonly ServedTask[], rows: readonly CallRow[] = []): { role: string; models: Record<string, number> }[] {
  const parks = new Map(rows.map((r) => [r.key, r.parkCount])), byRole = new Map<string, Record<string, number>>();
  for (const t of tasks.filter((x) => x.calls > 0)) {
    const models = byRole.get(t.role) ?? {}, asked = `${t.model ?? "?"} (asked, none served)`;
    const lost = t.servedModel === null ? t.calls : lostCalls(t, parks.get(t.key) ?? 0);
    if (t.servedModel !== null && t.calls > lost) models[t.servedModel] = (models[t.servedModel] ?? 0) + t.calls - lost;
    if (lost > 0) models[asked] = (models[asked] ?? 0) + lost;
    byRole.set(t.role, models);
  }
  const order = Object.keys(ROLE_STATIC);
  return [...byRole].map(([role, models]) => ({ role, models })).sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
}

const hms = (ms: number | string) => new Date(ms).toISOString().slice(11, 19);
const pad = (v: string | number, n: number) => String(v).padStart(n);
const secs = (a: AttemptRow) => Math.round(((a.end ?? 0) - (a.start ?? 0)) / 1000);

/** [P9h4, SYS-18] One failed attempt as `callLines` names it: „#1 content block ≈18:04:34–18:08:19 (224 s)“, „(time not
 *  kept)“ when the row keeps none; a park „park quota“ (a parked row's with its claim). */
function attemptText(a: AttemptRow): string {
  if (a.n === 0) return `park ${a.cls}${a.start !== null ? ` (claimed ${hms(a.start)})` : ""}`;
  return `#${a.n} ${a.cls} ${a.start !== null && a.end !== null ? `${a.rebuilt ? "≈" : ""}${hms(a.start)}–${hms(a.end)} (${secs(a)} s)` : "(time not kept)"}`;
}
/** How a task with a failed attempt stands at the end. */
function outcomeText(t: FailedTask): string {
  if (t.status === "done" && t.servedAt) return `served at #${t.servedAt}`;
  if ((t.status === "queued" || t.status === "parked") && t.notBefore) return `${t.status === "queued" ? "queued, next try from" : "parked until"} ${hms(t.notBefore)} UTC`;
  return t.servedAt ? `${t.status} (a model served #${t.servedAt})` : t.status;
}

/** The call blocks as plain text lines, after the accounting in measure.txt (nothing without a block: a run saved before P9h3
 *  and measured without `--db` prints as before). `pause`: the drainer's `quotaPauseUntil` at the end. [P9h4] Under a block's
 *  parks its failed attempts by task, with the lane time they took (rebuilt ones ≈). */
export function callLines(blocks: readonly CallBlock[], pause: string | null): string[] {
  if (!blocks.length) return [];
  const out = ["", "calls (P9h3): attempts − served by class, parks, the quota pause, Abo calls in flight"];
  for (const b of blocks) {
    const failed = b.attempts - b.served;
    out.push(`${b.label}: ${b.attempts} attempt(s) − ${b.served} served = ${failed} failed${b.failed.length ? `: ${b.failed.map((f) => `${f.cls} ${f.n}`).join(", ")}` : ""}`);
    const at = (p: CallBlock["parks"][number]) => (p.notBefore ? `${hms(p.notBefore)} UTC` : "–");
    out.push(`  parks (${b.parks.length}): ${b.parks.map((p) => `${p.key} ${p.reason ?? "reason not kept"} ×${p.count}${p.parked ? `, parked until ${at(p)}` : `, ran again (last notBefore ${at(p)})`}`).join("; ") || "none"}`);
    const lost = b.failedTasks.flatMap((t) => t.failed), timed = lost.filter((a) => a.start !== null && a.end !== null);
    if (lost.length) {
      const kept = timed.length ? `; ${timed.reduce((n, a) => n + secs(a), 0)} s of lane time${timed.some((a) => a.rebuilt) ? ", ≈ rebuilt from the retry time" : ""}` : "";
      out.push(`  failed attempts by task (${lost.length} on ${b.failedTasks.length} task(s)${kept}${timed.length < lost.length ? `; no time kept for ${lost.length - timed.length}` : ""}):`);
      for (const t of b.failedTasks) out.push(`    ${t.key}: ${t.failed.map(attemptText).join(" · ")} → ${outcomeText(t)}`);
    }
    if (!b.inFlight.length) continue;
    out.push(`  ${`Abo calls in flight, ${b.lanes.length} lane(s)`.padEnd(30)} tasks  ${"window (UTC)".padEnd(17)}    min   mean  peak  idle lane-min`);
    for (const r of b.inFlight) {
      out.push(`  ${r.phase.padEnd(30)} ${pad(r.calls, 5)}  ${hms(r.from)}–${hms(r.to)}  ${pad(((r.to - r.from) / 60_000).toFixed(1), 5)}  ${pad(r.mean.toFixed(2), 5)}  ${pad(r.peak, 4)}  ${pad(r.idleLaneMin.toFixed(1), 13)}`);
    }
  }
  out.push(`quota pause at the end (ConceptDrainer.quotaPauseUntil): ${pause ? `${pause.slice(0, 19).replace("T", " ")} UTC` : "none (never set, or ended by a served call)"}`);
  return out;
}
