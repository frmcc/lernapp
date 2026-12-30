// dev · Konzept-Lernen preview reports: the HTML fragments scripts/concept-preview.ts writes
/**
 * The two report renderers of scripts/concept-preview.ts, moved out verbatim when grade mode
 * pushed that script over the 28 KB cap (docs/recipes.md R17). Each returns an artifact-ready
 * fragment (no doctype/html/body; the artifact viewer adds the skeleton, and a browser renders
 * it as a local file), so every preview can be read on the owner's phone.
 */
import path from "node:path";
import type { Stufe } from "../src/lib/concepts/concept-card";
import type { QuestionKind } from "../src/lib/quiz/concept-questions";
import type { GradedAnswer } from "../src/lib/grading/concept-grader";

// ── report ──────────────────────────────────────────────────────────────────
export type Draft = Awaited<ReturnType<typeof import("../src/lib/quiz/concept-upload").draftConceptUpload>>;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const list = (items: string[]) => (items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : `<p class="muted">—</p>`);

export function renderReport(o: { draft: Draft; model: string; lang: string; files: string[]; totalMs: number; api: boolean; credits: number; note: string }): string {
  const { draft } = o;
  const byHandle = new Map(draft.concepts.map((c) => [c.handle, c]));
  const names = (hs: string[]) => hs.map((h) => byHandle.get(h)?.name ?? h).join(", ") || "—";
  const count = (r: string) => draft.concepts.filter((c) => c.finalRank === r).length;
  const questionsFor = (handle: string) => draft.questions.filter((q) => q.slot.handle === handle);
  const debtsFor = (handle: string) => draft.debts.filter((d) => draft.slots.find((s) => s.item === d.item)?.handle === handle);

  const conceptHtml = (c: Draft["concepts"][number]) => {
    const capped = c.rank !== c.finalRank ? ` <span class="note">model: ${c.rank}${c.sameAs ? ` · repeats “${esc(c.sameAs)}”` : ""}</span>` : "";
    const qs = questionsFor(c.handle).map((q) => `
      <div class="q"><div class="qmeta">Stufe 1 · ${esc(q.operation ?? "?")} · ${esc(q.angle)}${q.slot.count === 2 ? ` · question ${q.slot.slot} of 2` : ""}</div>
      <p class="qtext">${esc(q.text)}</p>
      <details><summary>hidden grader points</summary>${list(q.expected)}</details></div>`).join("");
    const debts = debtsFor(c.handle).map((d) => `<p class="debt">missing question: ${esc(d.reason)}</p>`).join("");
    return `<article class="concept r${c.finalRank}${c.tracked ? " tracked" : ""}">
      <header><span class="rank">${c.finalRank}${c.cycleSize === 2 ? " ×2" : ""}</span><h3>${esc(c.name)}</h3><span class="kind">${esc(c.kind)} · ${c.handle}</span>${capped}</header>
      <p class="def">${esc(c.card.definition)}</p>
      <div class="grid">
        <div><h4>Key points</h4>${list(c.card.keyPoints)}</div>
        <div><h4>Evidence</h4>${list(c.card.evidence)}</div>
      </div>
      <p class="meta"><b>Confused with</b> ${esc(names(c.confusedWith))} · <b>Depends on</b> ${esc(names(c.dependsOn))} · <b>Exam relevance</b> ${esc(c.card.examRelevance || "—")}</p>
      ${c.card.workedExample ? `<p class="meta"><b>Worked example</b> ${esc(c.card.workedExample)}</p>` : ""}
      <details${c.tracked ? " open" : ""}><summary>Plan per Stufe${c.card.avoid ? " · avoid" : ""}</summary><ol class="plans">${c.card.plans.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>${c.card.avoid ? `<p class="meta"><b>Avoid</b> ${esc(c.card.avoid)}</p>` : ""}</details>
      ${qs}${debts}
    </article>`;
  };

  const topicsHtml = draft.inventory.topics.map((t) => {
    const cs = draft.concepts.filter((c) => c.topic === t.key).sort((a, b) => a.finalRank.localeCompare(b.finalRank));
    return `<section class="topic"><h2>${esc(t.title || "(untitled topic)")}</h2><p class="summary">${esc(t.summary)}</p>${cs.map(conceptHtml).join("")}</section>`;
  }).join("");

  // An artifact-ready fragment (no doctype/html/body; the viewer adds the skeleton), which
  // browsers also render as a local file: the owner reads it on the Mac or on the phone.
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Konzept-Vorschau · ${esc(o.files[0])}</title>
<style>
:root{--paper:#f6f3ec;--card:#fffefb;--ink:#211b12;--ink2:#6e6455;--line:#ddd3c2;--amber:#d97d06;--amberw:rgba(239,159,31,.13);--teal:#2f6b5e;--tealw:rgba(47,107,94,.06);--bad:#9a3b2a}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;--paper:#1b1713;--card:#252019;--ink:#f1ebdf;--ink2:#b3a896;--line:#3a3228;--amber:#f0ac42;--amberw:rgba(240,172,66,.12);--teal:#7cc4b2;--tealw:rgba(124,196,178,.08);--bad:#e08a74}}
:root[data-theme="dark"]{color-scheme:dark;--paper:#1b1713;--card:#252019;--ink:#f1ebdf;--ink2:#b3a896;--line:#3a3228;--amber:#f0ac42;--amberw:rgba(240,172,66,.12);--teal:#7cc4b2;--tealw:rgba(124,196,178,.08);--bad:#e08a74}
body{background:var(--paper);color:var(--ink);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,sans-serif;margin:0}
main{max-width:980px;margin:0 auto;padding-inline:16px;padding-block:24px 60px}h1,h2,h3{font-family:ui-serif,Georgia,serif;line-height:1.2;text-wrap:balance}
h1{font-size:28px;margin:0 0 6px}h2{font-size:22px;margin:34px 0 4px}h3{font-size:17px;margin:0}h4{margin:0 0 4px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink2)}
.muted,.summary,.meta{color:var(--ink2)}.meta{font-size:13.5px}.strip{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.strip span{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:5px 10px;font-size:13px}
.judge{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 16px;font-size:14px}.judge ol{margin:6px 0 0;padding-left:20px}
.concept{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:12px 0}
.concept.tracked{border-color:var(--amber);box-shadow:inset 3px 0 0 var(--amber)}.concept.rC{opacity:.85}
.concept header{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.rank{font-weight:700;font-size:12px;border-radius:6px;padding:2px 7px;background:var(--line);color:var(--ink)}
.tracked .rank{background:var(--amber);color:#2a1d07}.kind{font-size:12.5px;color:var(--ink2)}.note{font-size:12px;color:var(--bad)}
.def{margin:8px 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}.grid ul{margin:0;padding-left:18px;font-size:14px}
.plans{margin:6px 0;padding-left:22px;font-size:13.5px}details summary{cursor:pointer;color:var(--ink2);font-size:13px;margin-top:6px}
.q{margin-top:12px;border:1.5px dashed var(--teal);border-radius:10px;padding:10px 12px;background:var(--tealw)}
.qmeta{font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--teal)}.qtext{margin:4px 0 0;font-size:15.5px}
.debt,.warn{color:var(--bad);font-size:13.5px}code{font-size:12.5px}.changes{border-left:3px solid var(--amber);padding:6px 12px;background:var(--amberw);border-radius:0 8px 8px 0;font-size:14px}
</style><main>
<h1>Konzept-Vorschau</h1>
<p class="muted">${esc(o.files.join(", "))} — step 1 of Konzept-Lernen: what the inventory and the first-question calls make of this lecture. Nothing was stored.</p>
${o.note ? `<p class="changes">${esc(o.note)}</p>` : ""}
<div class="strip"><span>model <b>${esc(o.model)}</b>${o.api ? " (API)" : " (Abo)"}</span><span>${draft.calls} calls · inventory ${(draft.timings.inventoryMs / 1000).toFixed(0)} s · questions ${(draft.timings.questionsMs / 1000).toFixed(0)} s</span>
<span>${draft.inventory.topics.length} topic(s)</span><span><b>${count("A")}</b> A tracked · ${count("B")} B · ${count("C")} C</span><span>${draft.questions.length}/${draft.slots.length} questions</span>${draft.warnings.length ? `<span class="warn">${draft.warnings.length} warnings</span>` : ""}</div>
<div class="judge"><b>What to judge</b><ol>
<li>Are the A concepts (amber) the ones an exam would really test — including the lecture’s main argument, not only its opening vocabulary?</li>
<li>Do the topics match how the lecture is really split?</li>
<li>Is each card faithful to the lecture, in meaning rather than slide wording?</li>
<li>Is every question self-contained, one thinking step, answerable in 2–3 sentences, and free of “the lecture’s table / formulation”?</li>
<li>Would the hidden grader points reward a correct answer in your own words?</li>
</ol></div>
${draft.inventory.notation ? `<p class="meta"><b>Notation</b> ${esc(draft.inventory.notation)}</p>` : ""}
${topicsHtml}
${draft.warnings.length ? `<h2>Warnings</h2>${list(draft.warnings)}` : ""}
<p class="muted" style="margin-top:30px">Raw model replies: <code>inventory.txt</code>, <code>questions.txt</code> in this folder.</p>
</main>`;
}


/** One answered, batch-local row: the question plus the identity grading and the report need
 *  (GraderItem itself carries neither the S-id nor the concept's K-handle). */
export interface BatchRow {
  item: string; // S1…, the draft's ITEM id
  q: string; // Q1…, this batch's grader id
  handle: string;
  conceptName: string;
  lectureId: string;
  stufe: Stufe;
  kind: QuestionKind;
  operation: string | null;
  question: string;
  answer: string;
}

export function renderGradeReport(o: {
  rows: BatchRow[];
  gradedByQ: Map<string, GradedAnswer>;
  releasedByQ: Map<string, string>;
  outcomeByHandle: Map<string, string>;
  summary: string;
  warnings: string[];
  model: string;
  lang: string;
  api: boolean;
  credits: number;
  totalMs: number;
  note: string;
  sourceDir: string;
}): string {
  const rowHtml = o.rows.map((r) => {
    const g = o.gradedByQ.get(r.q);
    const releasedReason = o.releasedByQ.get(r.q);
    const outcome = o.outcomeByHandle.get(r.handle) ?? "not graded (stays due)";
    const flags = g
      ? [
          g.coreGap ? `<span class="flag bad">core gap${g.coreGapNote ? `: ${esc(g.coreGapNote)}` : ""}</span>` : "",
          g.problem ? `<span class="flag bad">problem flagged${g.problemNote ? `: ${esc(g.problemNote)}` : ""}</span>` : "",
        ].filter(Boolean).join(" ")
      : "";
    return `<article class="q-card">
      <header><span class="rank">Stufe ${r.stufe}</span><h3>${esc(r.conceptName)}</h3><span class="kind">${esc(r.kind)}${r.operation ? ` · ${esc(r.operation)}` : ""} · ${esc(r.item)} → ${esc(r.q)}</span></header>
      <p class="qtext">${esc(r.question)}</p>
      <h4>Answer</h4><p class="pre">${esc(r.answer)}</p>
      ${g ? `
      <div class="strip"><span><b>${g.mastery}%</b> mastery</span>${flags}</div>
      <h4>Feedback</h4><p class="pre">${esc(g.feedback)}</p>
      ${g.nextFocus ? `<p class="meta"><b>Next focus</b> ${esc(g.nextFocus)}</p>` : ""}
      ` : `<p class="debt">not assessable — ${esc(releasedReason ?? "released")}</p>`}
      <p class="meta outcome"><b>Outcome</b> ${esc(outcome)}</p>
    </article>`;
  }).join("");

  // Same tokens and dark-theme blocks as renderReport, so the two reports read as one family.
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Konzept-Bewertung · ${esc(path.basename(o.sourceDir))}</title>
<style>
:root{--paper:#f6f3ec;--card:#fffefb;--ink:#211b12;--ink2:#6e6455;--line:#ddd3c2;--amber:#d97d06;--amberw:rgba(239,159,31,.13);--teal:#2f6b5e;--tealw:rgba(47,107,94,.06);--bad:#9a3b2a}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;--paper:#1b1713;--card:#252019;--ink:#f1ebdf;--ink2:#b3a896;--line:#3a3228;--amber:#f0ac42;--amberw:rgba(240,172,66,.12);--teal:#7cc4b2;--tealw:rgba(124,196,178,.08);--bad:#e08a74}}
:root[data-theme="dark"]{color-scheme:dark;--paper:#1b1713;--card:#252019;--ink:#f1ebdf;--ink2:#b3a896;--line:#3a3228;--amber:#f0ac42;--amberw:rgba(240,172,66,.12);--teal:#7cc4b2;--tealw:rgba(124,196,178,.08);--bad:#e08a74}
body{background:var(--paper);color:var(--ink);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,sans-serif;margin:0}
main{max-width:980px;margin:0 auto;padding-inline:16px;padding-block:24px 60px}h1,h2,h3{font-family:ui-serif,Georgia,serif;line-height:1.2;text-wrap:balance}
h1{font-size:28px;margin:0 0 6px}h2{font-size:22px;margin:34px 0 4px}h3{font-size:17px;margin:0}h4{margin:0 0 4px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink2)}
.muted,.summary,.meta{color:var(--ink2)}.meta{font-size:13.5px}.strip{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0;align-items:center}
.strip span{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:5px 10px;font-size:13px}
.q-card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:12px 0}
.q-card header{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.rank{font-weight:700;font-size:12px;border-radius:6px;padding:2px 7px;background:var(--line);color:var(--ink)}
.kind{font-size:12.5px;color:var(--ink2)}.qtext{margin:6px 0 10px;font-size:15.5px}
.pre{white-space:pre-wrap;margin:2px 0 10px;font-size:14px}
.flag{display:inline-block;border-radius:6px;padding:2px 7px;font-size:12.5px;margin-right:6px;background:var(--amberw);color:var(--bad);border:1px solid var(--bad)}
.debt,.warn{color:var(--bad);font-size:13.5px}.outcome{font-weight:600}
.summary-box{background:var(--tealw);border:1.5px dashed var(--teal);border-radius:10px;padding:12px 14px;margin:14px 0;font-size:14.5px}
.changes{border-left:3px solid var(--amber);padding:6px 12px;background:var(--amberw);border-radius:0 8px 8px 0;font-size:14px}
</style><main>
<h1>Konzept-Bewertung</h1>
<p class="muted">${esc(o.sourceDir)} — step 2 of Konzept-Lernen: one grader call over ${o.rows.length} answered question(s). Nothing was stored; no schedule was written.</p>
${o.note ? `<p class="changes">${esc(o.note)}</p>` : ""}
<div class="strip"><span>model <b>${esc(o.model)}</b>${o.api ? " (API)" : " (Abo)"}</span><span>1 call · ${(o.totalMs / 1000).toFixed(0)} s</span><span><b>${o.gradedByQ.size}</b> graded</span>${o.releasedByQ.size ? `<span class="warn">${o.releasedByQ.size} released (stays due)</span>` : ""}${o.credits ? `<span>${o.credits} credit(s)</span>` : ""}</div>
${o.summary ? `<div class="summary-box">${esc(o.summary)}</div>` : ""}
${o.warnings.length ? `<p class="warn">${o.warnings.map((w) => esc(w)).join("<br>")}</p>` : ""}
${rowHtml}
</main>`;
}
