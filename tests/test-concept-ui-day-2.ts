// @suite conceptui
// Konzept-Lernen team engine — the build badges (book §6.7 ConceptQueueBadge): each state's one action, the six stage dots, questions
// live, „Was du lernst“, never „Löschen“. Pure, statistics fixtures (M5 Statistik II: VL 1 Lagemaße, VL 2 Streuungsmaße).
// ConceptDayPlan: tests/test-concept-ui-day.ts.
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptQueueBadge, type ConceptQueueBadgeProps } from "../src/components/concepts/ConceptQueueBadge";
import { STAGE_LABEL, label } from "../src/lib/concepts/concept-labels";
import { TEAM_UPLOAD_PHASES, type TeamStudiedView } from "../src/lib/concepts/concept-team-contract";
import type { LectureBuildView } from "../src/lib/concepts/library-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── markup and element-tree helpers (as in test-concept-ui-day.ts) ──
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]);
const runs = (html: string) => html.split(/<[^>]+>/).map((t) => decode(t).trim()).filter(Boolean);
/** Each <li>'s text, tags dropped. */
const lis = (html: string) => (html.match(/<li[^>]*>[\s\S]*?<\/li>/g) ?? []).map((li) => decode(li.replace(/<[^>]+>/g, "")).trim());
function attrsOf(html: string, needle: string): Record<string, string> | null {
  const tag = (html.match(/<[a-z][^>]*>/g) ?? []).find((t) => t.includes(needle));
  return tag ? Object.fromEntries([...tag.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])])) : null;
}
type Props = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<Props>;
function hosts(node: ReactNode): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) { for (const c of n) walk(c as ReactNode); return; }
    if (!isValidElement<Props>(n)) return;
    if (typeof n.type === "function") { walk((n.type as (p: Props) => ReactNode)(n.props)); return; }
    out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}
const textOf = (el: El): string => runs(renderToStaticMarkup(el)).join(" ");

// ── fixtures ──
// ConceptQueueBadge
console.log("ConceptQueueBadge");
const studied: TeamStudiedView = {
  topics: [
    { lectureId: "lec-lage", title: "Lagemaße", t1: 6, t2: 3, t3: 4, units: 5, studiedUnits: 4, sets: 1, setMembers: 3 },
    { lectureId: "lec-streu", title: "Streuungsmaße", t1: 1, t2: 0, t3: 2, units: 1, studiedUnits: 1, sets: 0, setMembers: 0 },
  ],
  t1UnitsWithout: ["Modus", "Interquartilsabstand"], studiedFacts: 10,
  rows: { T1: { fact: 7, set: 1, core: 2, procedure: 0, slots: 11 }, T2: { fact: 3, set: 0, core: 0, procedure: 0, slots: 3 } },
};
const build = (o: Partial<LectureBuildView> = {}): LectureBuildView => ({
  lectureId: "lec-lage", lectureTitle: "Lagemaße", lectureNo: 1, moduleCode: "M5", runId: "run-1", state: "running", done: 7, total: 19,
  stages: [{ key: "read", state: "done" }, { key: "build", state: "done" }, { key: "verify", state: "running" }, { key: "quick", state: "pending" }, { key: "link", state: "degraded" }, { key: "deep", state: "skipped" }],
  notBefore: null, itemsLive: 4, commitRev: 2, message: "Karten werden gebaut … 7/19",
  tokens: { input: 120_000, output: 64_000, byRole: [], budget: 300_000, overBudget: false }, ...o,
});
const calls: string[] = [];
const rec = (name: string) => (id: string) => { calls.push(`${name}(${id})`); };
const all = { onStop: rec("stop"), onResume: rec("resume"), onRetry: rec("retry") };
const badge = (b: LectureBuildView, o: Partial<ConceptQueueBadgeProps> = {}) => h(ConceptQueueBadge, { build: b, language: "german", ...all, ...o });
const STATES: [LectureBuildView["state"], string | null, "stop" | "resume" | "retry" | null][] = [
  ["queued", "Stoppen", "stop"], ["running", "Stoppen", "stop"], ["waiting_login", "Stoppen", "stop"], ["waiting_quota", "Stoppen", "stop"],
  ["stopped", "Fortsetzen", "resume"], ["error", "Nochmal bauen", "retry"], ["degraded", "Nochmal bauen", "retry"], ["done", null, null],
];
const HANDLER = { stop: "onStop", resume: "onResume", retry: "onRetry" } as const;
for (const [state, text, call] of STATES) {
  const tree = badge(build({ state }));
  const buttons = hosts(tree).filter((e) => e.type === "button");
  calls.length = 0;
  for (const b of buttons) (b.props.onClick as () => void)();
  check(`${state}: ${text && call ? `one „${text}“ → ${HANDLER[call]}(lectureId)` : "no button"}, never „Löschen“`,
    eq(buttons.map(textOf), text ? [text] : []) && eq(calls, call ? [`${call}(lec-lage)`] : []) && !renderToStaticMarkup(tree).includes("Löschen"), buttons.map(textOf).join("|"));
}
check("a missing handler hides its button (P13 may wire a subset)", !renderToStaticMarkup(badge(build(), { onStop: undefined })).includes("<button"));
check("the action names its lecture for screen readers: „Stoppen: VL 1 Lagemaße“ / „Build again: Lecture 1 Lagemaße“",
  attrsOf(renderToStaticMarkup(badge(build())), "<button")?.["aria-label"] === "Stoppen: VL 1 Lagemaße" &&
  attrsOf(renderToStaticMarkup(badge(build({ state: "error" }), { language: "english" })), "<button")?.["aria-label"] === "Build again: Lecture 1 Lagemaße");
const bHtml = renderToStaticMarkup(badge(build()));
check("the server's message as sent, behind the ink live dot while it builds (SY6: one working signal, no amber)",
  runs(bHtml).includes("Karten werden gebaut … 7/19") && /rounded-full shrink-0 live-dot"><\/span><span class="min-w-0">Karten/.test(bHtml) && !bHtml.includes("amber"));
check("queued, or waiting for a login or quota: a still ring, nothing moves (SY6: waiting looks like waiting)",
  (["queued", "waiting_login", "waiting_quota"] as const).every((state) => {
    const w = renderToStaticMarkup(badge(build({ state, message: "wartet auf Kontingent (ab 14:30)" })));
    return /rounded-full shrink-0 border-\[1\.5px\] border-ink-400"><\/span><span class="min-w-0">wartet/.test(w) && !/live-dot|animate-/.test(w);
  }));
check("a failed build's dot is clay and still; a stopped one muted",
  /bg-clay-600"><\/span><span class="min-w-0">Bau/.test(renderToStaticMarkup(badge(build({ state: "error", message: "Bau fehlgeschlagen — nichts gespeichert." })))) &&
  /bg-ink-300"><\/span><span class="min-w-0">gestoppt/.test(renderToStaticMarkup(badge(build({ state: "stopped", message: "gestoppt" })))));
const STAGE_PHASE = ["read", "facts", "check", "quick", "link", "depth"];
const phaseText = STAGE_PHASE.map((k) => TEAM_UPLOAD_PHASES.find((p) => p.key === k)?.de);
check("six stage dots labelled by STAGE_LABEL, the upload's six phases in order",
  eq(build().stages.map((s) => label(STAGE_LABEL, s.key, true)), phaseText) && eq(phaseText, ["Lesen", "Karten & Fakten", "Prüfen", "Erste Fragen", "Verknüpfen", "Tiefenfragen"]));
check("each dot's state as text for screen readers",
  eq(lis(bHtml), ["Lesen: fertig", "Karten & Fakten: fertig", "Prüfen: läuft", "Erste Fragen: steht aus", "Verknüpfen: unvollständig", "Tiefenfragen: übersprungen"]));
check("done ink, running solid ink and still (its label stressed), pending hollow, degraded clay, skipped muted; the lead dot the one live dot",
  ["bg-ink-600", "w-[7px] h-[7px] rounded-full shrink-0 bg-ink-900\"", "border border-ink-300", "bg-clay-600", "bg-ink-300 opacity-60"].every((c) => bHtml.includes(c)) &&
  bHtml.includes("<span class=\"font-semibold text-ink-900\">Prüfen</span>") && (bHtml.match(/live-dot/g) ?? []).length === 1 && !bHtml.includes("animate-"));
check("English stages and states", eq(lis(renderToStaticMarkup(badge(build(), { language: "english" }))).slice(0, 3), ["Reading: done", "Cards & facts: done", "Checking: running"]));
check("„{n} Fragen schon bereit“ (one singular, none no line; English „questions ready“)",
  runs(bHtml).includes("4 Fragen schon bereit") && runs(renderToStaticMarkup(badge(build({ itemsLive: 1 })))).includes("1 Frage schon bereit") &&
  !renderToStaticMarkup(badge(build({ itemsLive: 0 }))).includes("bereit") && runs(renderToStaticMarkup(badge(build(), { language: "english" }))).includes("4 questions ready"));
const sHtml = renderToStaticMarkup(badge(build({ studied }), { showStudied: true }));
const sLis = lis(sHtml);
check("„Was du lernst“: a closed disclosure",
  runs(sHtml).includes("Was du lernst") && attrsOf(sHtml, "<details")?.open === undefined);
check("per topic „{title}: {t1} T1 · {t2} T2 · {studied}/{units} Einheiten · {sets} Listen ({members} Glieder)“",
  sLis.includes("Lagemaße: 6 T1 · 3 T2 · 4/5 Einheiten · 1 Liste (3 Glieder)") && sLis.includes("Streuungsmaße: 1 T1 · 0 T2 · 1/1 Einheit · 0 Listen (0 Glieder)"));
check("„Ohne gelernten Fakt: …“ names the Reader-T1 units without a studied fact", runs(sHtml).includes("Ohne gelernten Fakt: Modus, Interquartilsabstand"));
check("per studied tier „T1: {fact} Fakten · {set} Listen · {core} Kern · {slots} Plätze“, T2 likewise",
  sLis.includes("T1: 7 Fakten · 1 Liste · 2 Kern · 11 Plätze") && sLis.includes("T2: 3 Fakten · 0 Listen · 0 Kern · 3 Plätze"));
const sEn = renderToStaticMarkup(badge(build({ studied }), { showStudied: true, language: "english" }));
check("English: „What you study“, „units“, „lists (… members)“, „No studied fact: …“, „T1: 7 facts · 1 list · 2 core · 11 slots“",
  runs(sEn).includes("What you study") && lis(sEn).includes("Lagemaße: 6 T1 · 3 T2 · 4/5 units · 1 list (3 members)") &&
  runs(sEn).includes("No studied fact: Modus, Interquartilsabstand") && lis(sEn).includes("T1: 7 facts · 1 list · 2 core · 11 slots"));
const noT2 = { ...studied, t1UnitsWithout: [], rows: { ...studied.rows, T2: { fact: 0, set: 0, core: 0, procedure: 0, slots: 0 } } };
const nHtml = renderToStaticMarkup(badge(build({ studied: noT2 }), { showStudied: true }));
check("a tier with nothing studied and an empty unit list leave no line", !lis(nHtml).some((l) => l.startsWith("T2:")) && !nHtml.includes("Ohne gelernten Fakt"));
check("no disclosure without showStudied, or before the queue poll brought `studied`",
  !renderToStaticMarkup(badge(build({ studied }))).includes("Was du lernst") && !renderToStaticMarkup(badge(build(), { showStudied: true })).includes("Was du lernst"));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui day-details checks passed");
