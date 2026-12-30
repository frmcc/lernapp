// dev · Konzept-Lernen team preview: report.html (pages, tray lines, roles, facts, precision, recall)
/**
 * The renderer of scripts/concept-team-preview.ts (E2, book §10.2 item 4): preview.json → an
 * artifact-ready HTML fragment (family of scripts/concept-report.ts); `--report <dir>` renders again.
 */
import path from "node:path";
import { conceptUploadSteps } from "../src/lib/concepts/concept-contract";
import { ROLE_STATIC } from "../src/lib/concepts/concept-team-contract";
import { contentTokens, normalizeDe, numbersOf, stemMatch } from "../src/lib/concepts/concept-normalize";
import type { SourceExtract } from "../src/lib/concepts/concept-page-model";

// §1 The data the preview collects (preview.json)

export type PreviewStage = "intake" | "verify";
export type PreviewMode = "abo" | "api" | "fake" | "offline";
export type PreviewSource = SourceExtract & { id: string; name: string; readerParts: [number, number][] };
export interface PreviewPrompt { key: string; system: string; user: string; attachments: string[]; promptHash: string }
/** The tray's progress events, the stream's end or error. */
export interface PreviewUpload { lines: { step: number; message: string; ms: number }[]; done: { continued: boolean; message: string; ms: number } | null; error: string | null }
export interface PreviewTask {
  key: string; role: string; tier: string | null; status: string; attempts: number; calls: number; model: string | null; servedModel: string | null;
  provider: string | null; login: string | null; ms: number | null; inputTokens: number | null; outputTokens: number | null; warnings: string[]; error: string | null;
  /** Verifier canaries per type; `leftOut`: failed at once, no call. */
  canaries: Record<string, { caught: number; passed: number }> | null; leftOut: boolean;
}
export interface PreviewFact {
  id: string; handle: string; unitId: string; lectureId: string; sourceId: string | null; page: number; type: string; facet: string; tier: string;
  status: string; text: string; anchor: string; anchorKind: string; match: string; subjectFrom: string; risk: boolean; framed: boolean;
  highRisk: boolean; teachable: boolean; verifiedBy: string | null; verifyQuote: string | null; note: string | null;
  /** [P9b] Its build and verify task keys. */ buildKey?: string | null; verifyKey?: string | null;
}
export interface PreviewCard {
  rev: number; facets: { facet: string; factIds: string[] }[]; empty: string[]; sets: { name: string; memberIds: string[] }[];
  contrasts: { partnerName: string; feature: string; teachable: boolean }[]; pending: { figure: string[]; unverified: string[] };
}
export interface PreviewUnit {
  id: string; handle: string; name: string; kind: string; kern: boolean; tier: string | null; rank: string; pageFrom: number | null; pageTo: number | null;
  buildState: string; lectureId: string; card: PreviewCard | null; memory: number;
}
export interface PreviewLecture { id: string; title: string; summary: string; buildState: string; argument: string[]; coverage: Record<string, unknown> }
export interface PreviewRun {
  id: string; status: string; error: string | null; callCount: number; callCap: number; wallMs: number; message: string;
  /** Why the preview stopped the run (time limit, Ctrl-C, stall). */ stopped: string | null;
  phases: { label: string; status: string; done: number; total: number; note: string | null }[];
  tasks: PreviewTask[]; lectures: PreviewLecture[]; units: PreviewUnit[]; facts: PreviewFact[];
  edges: { from: string; to: string; type: string; status: string; origin: string; basis: string }[];
  memory: { rows: number; byKind: Record<string, number>; byTier: Record<string, number>; sweepOnly: number; bothDates: number; firstDue: string | null };
  leftOutRoles: string[];
  /** [P9b] Transcribed pages per source. */ transcribed?: { sourceId: string; pages: number[] }[];
}
export interface PreviewData {
  v: 1; id: string; stage: PreviewStage; createdAt: string; files: string[]; subject: string; language: "german" | "english"; mode: PreviewMode;
  models: { pro: string; flash: string }; login: string | null; note: string;
  /** As the upload computed them (seeded uploads a week, the Klausur). */
  caps: { kernCap: number; t1Cap: number; t2Cap: number; callCap: number; uploadsPerWeek: number; exam: string | null };
  sources: PreviewSource[]; refused: { name: string; reason: string }[]; prompts: PreviewPrompt[]; upload: PreviewUpload; run: PreviewRun | null; expected: string[];
}

// §2 Measurements (pure)

/** Nearest-rank percentile (q in 0..1). */
export function percentile(values: readonly number[], q: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

/** Per role and tier: outcomes, calls, p50/p95 of the tasks that made a call next to ROLE_STATIC's priors, what served, warnings, tokens. */
export function roleStats(tasks: readonly PreviewTask[]) {
  const groups = new Map<string, PreviewTask[]>();
  for (const t of tasks) {
    const k = `${t.role}|${t.tier ?? "-"}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const sum = (ts: PreviewTask[], f: (t: PreviewTask) => number) => ts.reduce((s, t) => s + f(t), 0);
  return [...groups.entries()].map(([k, ts]) => {
    const [role, tier] = k.split("|");
    const prior = (ROLE_STATIC as Record<string, { p50Ms: number; p95Ms: number } | undefined>)[role];
    const ms = ts.filter((t) => t.ms !== null && t.calls > 0).map((t) => t.ms as number);
    const served = ts.filter((t) => t.calls > 0).map((t) => (t.servedModel && t.servedModel !== t.model ? `${t.model} → ${t.servedModel}` : t.servedModel ?? t.model)).filter((m): m is string => !!m);
    return {
      role, tier, tasks: ts.length, done: ts.filter((t) => t.status === "done").length, failed: ts.filter((t) => t.status === "failed" && !t.leftOut).length,
      leftOut: ts.filter((t) => t.leftOut).length, calls: sum(ts, (t) => t.calls), p50: percentile(ms, 0.5), p95: percentile(ms, 0.95),
      priorP50: prior?.p50Ms ?? null, priorP95: prior?.p95Ms ?? null, models: [...new Set(served)], warnings: sum(ts, (t) => t.warnings.length),
      tokensIn: sum(ts, (t) => t.inputTokens ?? 0), tokensOut: sum(ts, (t) => t.outputTokens ?? 0),
    };
  }).sort((a, b) => a.role.localeCompare(b.role) || a.tier.localeCompare(b.tier));
}

/** Canary catches per type over every verify call. */
export function canaryTotals(tasks: readonly PreviewTask[]): { type: string; caught: number; passed: number }[] {
  const out = new Map<string, { caught: number; passed: number }>();
  for (const [type, c] of tasks.flatMap((t) => Object.entries(t.canaries ?? {}))) {
    const acc = out.get(type) ?? { caught: 0, passed: 0 };
    out.set(type, { caught: acc.caught + c.caught, passed: acc.passed + c.passed });
  }
  return [...out.entries()].map(([type, c]) => ({ type, ...c })).sort((a, b) => a.type.localeCompare(b.type));
}

/** The precision review: teachable facts that are high-risk by type, flagged by code or framed. */
export function reviewFacts(facts: readonly PreviewFact[]): PreviewFact[] {
  return facts.filter((f) => f.teachable && f.highRisk).sort((a, b) => (a.sourceId ?? "").localeCompare(b.sourceId ?? "") || a.page - b.page);
}

/** His expected details: one per line (bullets, numbering, `#` comments dropped), or a JSON array. */
export function parseExpected(text: string): string[] {
  const t = text.trim();
  if (t.startsWith("[")) {
    const raw: unknown = JSON.parse(t);
    if (!Array.isArray(raw)) throw new Error("expected details: a JSON file holds an array of strings");
    return raw.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean);
  }
  return t.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim()).filter((l) => l && !l.startsWith("#"));
}

/** A detail is found when a fact holds this share of its content words (or an inflection) and
 *  all its numbers; `detailScore` is 0 when a number is missing. */
export const DETAIL_MATCH_MIN = 0.6;

export function detailScore(detail: string, fact: Pick<PreviewFact, "text" | "anchor">): number {
  const d = normalizeDe(detail), f = normalizeDe(`${fact.text} ${fact.anchor}`);
  const want = [...new Set(contentTokens(d))];
  const nums = new Set(numbersOf(f));
  if (!want.length || numbersOf(d).some((n) => !nums.has(n))) return 0;
  const have = contentTokens(f);
  return want.filter((w) => have.some((h) => h === w || stemMatch(w, h))).length / want.length;
}

/** Each detail's best teachable fact (else the found or closest one); found among teachable facts, those without subject-from-title, all? */
export function matchDetails(details: readonly string[], facts: readonly PreviewFact[]) {
  return details.map((detail) => {
    const scored = facts.map((f) => ({ f, s: detailScore(detail, f) })).sort((a, b) => b.s - a.s);
    const hit = (ok: (f: PreviewFact) => boolean) => scored.find((x) => ok(x.f) && x.s >= DETAIL_MATCH_MIN) ?? null;
    const teach = hit((f) => f.teachable), any = hit(() => true);
    const best = teach ?? any ?? scored.find((x) => x.f.teachable) ?? scored[0] ?? null;
    return { detail, best: best?.f ?? null, score: best?.s ?? 0, teachable: !!teach, noTitle: !!hit((f) => f.teachable && f.subjectFrom !== "title"), any: !!any };
  });
}

// §3 HTML helpers

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const sec = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const pageId = (sourceId: string | null, page: number) => `p-${(sourceId ?? "x").slice(-6)}-${page}`;
const chip = (text: string, cls = "") => `<span class="chip ${cls}">${esc(text)}</span>`;
const det = (summary: string, body: string) => `<details><summary>${summary}</summary>${body}</details>`;
const TONE: Record<string, string> = { verified: "good", done: "good", anchored: "wait", figure_pending: "wait", degraded: "wait", running: "wait", queued: "wait", dropped: "bad", failed: "bad", error: "bad", cancelled: "bad" };
const st = (s: string) => `<span class="st ${TONE[s] ?? ""}">${esc(s)}</span>`;
const table = (head: string[], rows: string[][]) =>
  `<div class="scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table></div>`;
const pageLink = (f: PreviewFact) => `<a href="#${pageId(f.sourceId, f.page)}">p. ${f.page}</a>`;
const factLine = (f: PreviewFact) => `<li>${st(f.status)} ${esc(f.text)} ${pageLink(f)}<span class="meta"> · ${esc([f.tier, f.type, f.highRisk ? "high-risk" : "",
  f.subjectFrom === "title" ? "subject from title" : "", f.match !== "exact" ? f.match : ""].filter(Boolean).join(" · "))}</span>${f.note ? `<br><span class="bad">${esc(f.note)}</span>` : ""}</li>`;

// §4 Sections

function pagesSection(sources: readonly PreviewSource[]): string {
  return sources.map((s) => `<h3>${esc(s.name)}</h3><div class="strip">${[`${s.format} · ${s.layout}`, `${s.pageCount} pages · ${s.stats.textPages} with text · ${s.stats.words} words`,
    `${s.stats.tablePages} tables · ${s.stats.figurePages} figure · ${s.stats.textlessPages} textless`, `Reader parts ${s.readerParts.map(([a, b]) => `${a}–${b}`).join(" · ")}`].map((c) => chip(c)).join("")}</div>
${s.warnings.length ? `<p class="bad">${s.warnings.map(esc).join("<br>")}</p>` : ""}${s.pages.map((p) => `<div id="${pageId(s.id, p.page)}">${det(
    `<b>${p.page}</b>${p.label ? ` (${esc(p.label)})` : ""} ${esc(p.title || "—")} <span class="meta">· ${p.words} words${[p.hasTable && " · table", p.figureHeavy && " · figure", p.textless && " · textless"].filter(Boolean).join("")}</span>`,
    `<p class="pre">${esc(p.text || "—")}</p>${p.tableText ? `<h4>Table rows</h4><p class="pre mono">${esc(p.tableText)}</p>` : ""}`)}</div>`).join("")}`).join("");
}

function promptsSection(prompts: readonly PreviewPrompt[]): string {
  return prompts.length ? `<h2>What the Reader is sent</h2><p class="meta">Composed as the drainer composes it; not sent by the preview.</p>${prompts.map((p) => det(
    `<b>${esc(p.key)}</b> · system ${p.system.length} chars · user ${p.user.length} chars${p.attachments.length ? ` · ${esc(p.attachments.join(", "))}` : ""}`,
    `<h4>System</h4><p class="pre mono">${esc(p.system)}</p><h4>User</h4><p class="pre mono">${esc(p.user)}</p>`)).join("")}` : "";
}

function uploadSection(data: PreviewData): string {
  const u = data.upload;
  if (!u.lines.length && !u.error) return "";
  const steps = conceptUploadSteps(data.language, "team");
  const end = u.error ? `<p class="bad">Stream error: ${esc(u.error)}</p>`
    : u.done ? `<p class="changes">${u.done.continued ? "Tray row done, run going on" : "Stream ended with the run"} (${sec(u.done.ms)}): ${esc(u.done.message)}</p>`
      : `<p class="meta">Stage intake: the stream is cut here, nothing drains.</p>`;
  return `<h2>What the tray shows</h2>${table(["at", "step", "line"], u.lines.map((l) => [sec(l.ms), `${l.step}/${steps.length} ${esc(steps[l.step - 1] ?? "")}`, esc(l.message)]))}${end}`;
}

function rolesSection(run: PreviewRun): string {
  const canaries = canaryTotals(run.tasks);
  return `<h2>Roles and timing</h2><p class="meta">Tasks that made a call, next to ROLE_STATIC's priors, which these replace.</p>
${table(["role", "tier", "done", "calls", "p50 / p95", "prior", "served", "tokens", "warn."], roleStats(run.tasks).map((r) => [
    `<b>${esc(r.role)}</b>`, esc(r.tier), `${r.done}/${r.tasks}${r.failed ? ` <span class="bad">${r.failed} failed</span>` : ""}${r.leftOut ? ` <span class="meta">${r.leftOut} left out</span>` : ""}`,
    String(r.calls), `${sec(r.p50)} / ${sec(r.p95)}`, `${sec(r.priorP50)} / ${sec(r.priorP95)}`, esc(r.models.join(", ") || "—"),
    r.tokensIn ? `${Math.round(r.tokensIn / 1000)}k / ${Math.round(r.tokensOut / 1000)}k` : "—", r.warnings ? String(r.warnings) : ""]))}
<h3>Canaries</h3><p class="meta">Planted false claims; one called SUPPORTED voids its call's SUPPORTED verdicts.</p>
${canaries.length ? table(["type", "caught", "passed", "catch rate"], canaries.map((c) => [esc(c.type), String(c.caught), c.passed ? `<span class="bad">${c.passed}</span>` : "0", `${Math.round((100 * c.caught) / (c.caught + c.passed))} %`])) : `<p class="meta">None planted in this run.</p>`}`;
}

/** A row he marks; `auto`: the code's verdict (recall). */
const markRow = (id: string, head: string, body: string, labels: [string, string], auto?: boolean) => `<li class="row" data-mark="${esc(id)}"${auto === undefined ? "" : ` data-auto="${auto ? 1 : 0}"`}>
<div class="rowhead">${head}<span class="marks"><button data-set="ok">${labels[0]}</button><button data-set="bad">${labels[1]}</button></span></div>${body}</li>`;

function reviewSection(run: PreviewRun, units: ReadonlyMap<string, PreviewUnit>): string {
  const facts = reviewFacts(run.facts);
  return `<h2>Precision — high-risk facts</h2><p class="meta">Every teachable fact of a high-risk type, flagged or framed: check it against its slide (E2: ≥ 60 over lectures; here ${facts.length}).</p>
<p>Precision: <b id="precision">—</b></p><ol class="marked" data-rate="precision">${facts.map((f) => markRow(`p:${f.id}`,
    `<span class="meta">${esc(units.get(f.unitId)?.name ?? "?")} · ${esc(f.type)} · ${esc(f.tier)} · ${pageLink(f)} · ${f.verifiedBy ? `verified (${esc(f.verifiedBy)})` : "code-anchored"}</span>`,
    `<p class="claim">${esc(f.text)}</p><p class="meta">Anchor: „${esc(f.anchor)}“${f.verifyQuote && f.verifyQuote !== f.anchor ? `<br>Verifier's quote: „${esc(f.verifyQuote)}“` : ""}</p>`, ["right", "wrong"])).join("") || `<li class="meta">None in this run.</li>`}</ol>`;
}

function recallSection(data: PreviewData, run: PreviewRun): string {
  if (!data.expected.length) return `<h2>Recall</h2><p class="meta">Write ≤ 30 details you expect, one per line, and render again: <code>npx tsx scripts/concept-team-preview.ts --report &lt;this folder&gt; --expect details.txt</code></p>`;
  const m = matchDetails(data.expected, run.facts);
  const n = (k: "teachable" | "noTitle" | "any") => `${m.filter((x) => x[k]).length}/${m.length}`;
  return `<h2>Recall — your expected details</h2><div class="strip">${chip(`teachable ${n("teachable")}`, "good")}${chip(`without subject-from-title ${n("noTitle")}`)}${chip(`extracted at all ${n("any")}`)}</div>
<p class="meta">Found: one fact holds ≥ ${DETAIL_MATCH_MIN * 100} % of its content words and all its numbers. Overrule with the buttons.</p>
<p>Recall: <b id="recall">—</b></p><ol class="marked" data-rate="recall">${m.map((x, i) => markRow(`r:${i}`, `<b>${esc(x.detail)}</b>`, `<p class="meta">${x.best
    ? `${x.teachable ? "match" : "closest"} (${Math.round(x.score * 100)} %): ${esc(x.best.text)} · ${esc(x.best.status)} · p. ${x.best.page}${x.best.subjectFrom === "title" ? " · subject from title" : ""}`
    : "no fact"}${!x.teachable && x.any ? ` · <span class="bad">extracted, not teachable</span>` : ""}</p>`, ["found", "missing"], x.teachable)).join("")}</ol>`;
}

function mapSection(run: PreviewRun, facts: ReadonlyMap<string, PreviewFact>): string {
  const unitHtml = (u: PreviewUnit) => {
    const c = u.card;
    const onCard = new Set(c?.facets.flatMap((x) => x.factIds) ?? []);
    const rest = run.facts.filter((f) => f.unitId === u.id && !onCard.has(f.id));
    const meta = (label: string, items: string[]) => (items.length ? `<p class="meta"><b>${label}</b> ${esc(items.join(" · "))}</p>` : "");
    const lines = c ? [
      ...c.facets.filter((x) => x.factIds.length).map((x) => `<h4>${esc(x.facet)}</h4><ul>${x.factIds.flatMap((id) => (facts.has(id) ? [factLine(facts.get(id)!)] : [])).join("")}</ul>`),
      meta("Sets", c.sets.map((s) => `${s.name} (${s.memberIds.length})`)),
      meta("Contrasts", c.contrasts.map((x) => `${x.partnerName}: ${x.feature || "—"}${x.teachable ? "" : " (not teachable)"}`)),
      meta("Empty facets", c.empty),
    ] : [];
    const pages = u.pageFrom ? `p. ${u.pageFrom}${u.pageTo && u.pageTo !== u.pageFrom ? `–${u.pageTo}` : ""}` : "no pages";
    return `<article class="unit${u.kern ? " kern" : ""}"><header><span class="rank">${u.kern ? "Kern" : esc(u.tier ?? u.rank)}</span><h3>${esc(u.name)}</h3>
<span class="meta">${esc([u.kind, pages, u.buildState || "—", c ? `card rev ${c.rev}` : "no card yet", plural(u.memory, "memory unit")].join(" · "))}</span></header>
${lines.join("")}${rest.length ? det(`${plural(rest.length, "fact")} not on the card (waiting, dropped, …)`, `<ul>${rest.map(factLine).join("")}</ul>`) : ""}</article>`;
  };
  return run.lectures.map((l) => {
    const cov = l.coverage as Record<string, number | undefined>;
    const us = run.units.filter((u) => u.lectureId === l.id).sort((a, b) => Number(b.kern) - Number(a.kern) || (a.pageFrom ?? 0) - (b.pageFrom ?? 0));
    return `<section><h2>${esc(l.title)}</h2><p class="meta">${esc([l.buildState, typeof cov.contentPages === "number" ? `slides covered ${cov.coveredPages ?? 0}/${cov.contentPages}` : "",
      cov.figurePages ? `figure pages ${cov.figurePages}` : "", cov.textlessPages ? `textless ${cov.textlessPages}` : ""].filter(Boolean).join(" · "))}</p>
<p class="meta">${esc(l.summary)}</p>${l.argument.length ? det("Line of argument", `<ol>${l.argument.map((a) => `<li>${esc(a)}</li>`).join("")}</ol>`) : ""}${us.map(unitHtml).join("")}</section>`;
  }).join("");
}

function runSection(run: PreviewRun): string {
  return `${run.stopped ? `<p class="bad">Stopped by the preview: ${esc(run.stopped)}</p>` : ""}${run.error ? `<p class="bad">${esc(run.error)}</p>` : ""}<p class="meta">${esc(run.message)}${run.leftOutRoles.length ? ` — left out by this stage (no call): ${esc(run.leftOutRoles.join(", "))}` : ""}</p>
${table(["phase", "status", "done", "note"], run.phases.map((p) => [esc(p.label), st(p.status), `${p.done}/${p.total}`, esc(p.note ?? "")]))}`;
}

const tasksSection = (run: PreviewRun) => det(`<b>All ${run.tasks.length} tasks</b> (errors, warnings)`, table(["key", "role", "status", "calls", "model", "ms", "notes"],
  run.tasks.map((t) => [`<code>${esc(t.key)}</code>`, esc(t.role), `${st(t.status)}${t.leftOut ? " left out" : ""}`, `${t.calls} / ${t.attempts}`,
    esc([t.model, t.servedModel && t.servedModel !== t.model ? `→ ${t.servedModel}` : "", t.login ? `(${t.login})` : ""].filter(Boolean).join(" ") || "—"),
    sec(t.ms), esc([t.error ?? "", ...t.warnings].filter(Boolean).join(" · "))])));

// §5 The page

const DARK = "color-scheme:dark;--paper:#1b1713;--card:#252019;--ink:#f1ebdf;--ink2:#b3a896;--line:#3a3228;--amber:#f0ac42;--amberw:rgba(240,172,66,.12);--teal:#7cc4b2;--bad:#e08a74;--good:#8fc79a";
const STYLE = `:root{--paper:#f6f3ec;--card:#fffefb;--ink:#211b12;--ink2:#6e6455;--line:#ddd3c2;--amber:#d97d06;--amberw:rgba(239,159,31,.13);--teal:#2f6b5e;--bad:#9a3b2a;--good:#2f6b3a}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${DARK}}}:root[data-theme="dark"]{${DARK}}
body{background:var(--paper);color:var(--ink);font:15px/1.55 system-ui,sans-serif;margin:0}main{max-width:980px;margin:0 auto;padding:24px 16px 60px}
h1,h2,h3{font-family:ui-serif,Georgia,serif;line-height:1.2}h1{font-size:28px;margin:0 0 6px}h2{font-size:22px;margin:32px 0 6px}h3{font-size:17px;margin:14px 0 4px}
h4,th{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink2);margin:10px 0 4px}a{color:var(--teal)}.meta{color:var(--ink2);font-size:13.5px}.bad{color:var(--bad)}
.strip{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.chip{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:4px 9px;font-size:13px}.chip.good{border-color:var(--good)}
.judge,.unit,.row{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 16px;margin:12px 0}
.changes{border-left:3px solid var(--amber);padding:6px 12px;background:var(--amberw)}.unit.kern{border-color:var(--amber);box-shadow:inset 3px 0 0 var(--amber)}
.unit header,.rowhead{display:flex;flex-wrap:wrap;gap:10px;align-items:baseline}.rowhead{justify-content:space-between}.unit h3{margin:0}ul,ol{padding-left:20px}
.rank{font-weight:700;font-size:12px;border-radius:6px;padding:2px 7px;background:var(--line)}.kern .rank{background:var(--amber);color:#2a1d07}
.st{font-size:11px;font-weight:700;text-transform:uppercase;border-radius:5px;padding:1px 5px;border:1px solid;color:var(--ink2)}.st.good{color:var(--good)}.st.bad{color:var(--bad)}.st.wait{color:var(--amber)}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13.5px}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top}
summary{cursor:pointer;margin:6px 0}.pre{white-space:pre-wrap;font-size:13.5px}.mono,code{font-family:ui-monospace,Menlo,monospace;font-size:12.5px}.claim{margin:4px 0;font-size:15.5px}
.marks button{font:inherit;font-size:13px;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:8px;padding:4px 10px;margin-left:6px;min-height:32px;cursor:pointer}
[data-state=ok]{border-color:var(--good)}[data-state=bad]{border-color:var(--bad)}[data-state=ok] [data-set=ok]{background:var(--good);color:var(--paper)}[data-state=bad] [data-set=bad]{background:var(--bad);color:var(--paper)}`;

/** Marks in localStorage (blocked: lost); precision counts marked rows, recall every row, the code's verdict unless overruled. */
const SCRIPT = `(function(){var m=document.querySelector("main[data-report]");if(!m)return;var K="concept-team-preview:"+m.dataset.report,M={};
try{M=JSON.parse(localStorage.getItem(K)||"{}")||{}}catch(e){}
function paint(){document.querySelectorAll("ol[data-rate]").forEach(function(l){var ok=0,n=0;l.querySelectorAll("[data-mark]").forEach(function(r){var v=M[r.dataset.mark],a=r.dataset.auto;
r.dataset.state=v||"";if(a!==undefined||v){n++;if(v==="ok"||(!v&&a==="1"))ok++}});
var o=document.getElementById(l.dataset.rate);if(o)o.textContent=n?Math.round(100*ok/n)+" % ("+ok+" of "+n+")":"—"})}
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("button[data-set]");if(!b)return;var id=b.closest("[data-mark]").dataset.mark,s=b.dataset.set;
M[id]=M[id]===s?undefined:s;try{localStorage.setItem(K,JSON.stringify(M))}catch(e){}paint()});paint()})();`;

export function renderTeamReport(data: PreviewData): string {
  const run = data.run;
  const c = data.caps;
  const strip = [
    data.stage === "verify" ? `${data.mode === "fake" ? "scripted replies" : data.mode === "api" ? "Gemini API" : "Abo"} · pro ${data.models.pro} · flash ${data.models.flash}${data.login ? ` · ${data.login}` : ""}` : "stage intake (no call)",
    `${data.sources.reduce((s, x) => s + x.pageCount, 0)} pages`,
    `Kern ≤ ${c.kernCap} · T1 ≤ ${c.t1Cap} + core · T2 ≤ ${c.t2Cap} (${c.uploadsPerWeek} uploads a week${c.exam ? `, Klausur ${c.exam}` : ""})`,
    run ? `${run.callCount}/${run.callCap} calls · ${sec(run.wallMs)} · run ${run.status}` : `call cap ${c.callCap}`,
  ];
  if (run) {
    const n = (s: string) => run.facts.filter((f) => f.status === s).length;
    const title = run.facts.filter((f) => f.subjectFrom === "title");
    strip.push(`${plural(run.units.length, "unit")} · ${run.units.filter((u) => u.kern).length} Kern`, `${n("verified")} verified · ${run.facts.filter((f) => f.teachable).length} teachable · ${n("dropped")} dropped · ${n("figure_pending")} figure`,
      `subject from title: ${title.length} facts, ${title.filter((f) => f.teachable).length} teachable`,
      `${plural(run.memory.rows, "memory unit")} (${Object.entries({ ...run.memory.byKind, ...run.memory.byTier }).map(([k, n]) => `${k} ${n}`).join(" · ")}) · ${run.memory.sweepOnly} sweep-only · ${run.memory.bothDates} with both dates${run.memory.firstDue ? ` · first due ${run.memory.firstDue}` : ""}`);
  }
  const judge = run ? "each high-risk fact exactly as on its slide? your details there? the Kern the lecture's centre? slow or failing roles, a passed canary?"
    : "titles and text as on the slides, in reading order? tables as rows, figure pages flagged? Reader parts and caps as expected?";
  const facts = new Map((run?.facts ?? []).map((f) => [f.id, f]));
  const units = new Map((run?.units ?? []).map((u) => [u.id, u]));
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Team-Vorschau · ${esc(path.basename(data.files[0] ?? "lecture"))}</title><style>${STYLE}</style><main data-report="${esc(data.id)}">
<h1>Team-Vorschau</h1><p class="meta">${esc(data.files.join(", "))}${data.subject ? ` · ${esc(data.subject)}` : ""} — the team engine on a throwaway database; nothing reached an account. ${esc(data.createdAt.slice(0, 16).replace("T", " "))} UTC</p>
${data.note ? `<p class="changes">${esc(data.note)}</p>` : ""}<div class="strip">${strip.map((s) => chip(s)).join("")}</div>
<p class="judge"><b>Judge:</b> ${esc(judge)}</p>
${data.refused.length ? `<h2>Refused or skipped</h2><ul>${data.refused.map((r) => `<li><b>${esc(r.name)}</b>: ${esc(r.reason)}</li>`).join("")}</ul>` : ""}
${uploadSection(data)}
${run ? [runSection(run), reviewSection(run, units), recallSection(data, run), `<h2>Lecture map</h2>${mapSection(run, facts)}`,
    run.edges.length ? `<h3>Edges</h3>${table(["from", "type", "to", "status", "origin"], run.edges.map((e) => [esc(e.from), esc(e.type), esc(e.to), esc(e.status), esc(`${e.origin} · ${e.basis}`)]))}` : "",
    rolesSection(run), tasksSection(run)].join("\n") : ""}
${promptsSection(data.prompts)}<h2>Pages</h2><p class="meta">As the roles cite them: file index, printed label in brackets.</p>${pagesSection(data.sources)}</main><script>${SCRIPT}</script>`;
}
