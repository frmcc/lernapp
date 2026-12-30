// @suite conceptadopt
// Konzept-Lernen (bug sweep #36) — a Runde item's sheet draft belongs to its Runde: useConceptAnswers' rundeId tag and useConceptRunde's restore.
/*
 * An item comes back in later Runden (the memory dial), so a draft keyed by the item alone came back with it: typed on the
 * phone, sent on the Mac, the phone's next Runde with that item opened holding his old answer. Now a Runde item's draft is
 * stored with its `rundeId` and a Runde reads its own only; another Runde's is removed, and so is one without a Runde saved
 * before this Runde started. One without a Runde saved since it started was typed in it before drafts carried their Runde
 * (the Runde still open at that deploy): his unsent answer, kept. The start is read on the device's clock (the view's
 * `serverNow − startedAt` back from the device's now), as the draft's savedAt is: a phone clock off the server's moves neither.
 *   §1 useConceptAnswers: a stale draft never fills the box; the Runde's own does; typing saves with the Runde; an item the
 *   Runde appended later saves under it; an item this page last held in another Runde starts empty; twins and the ladder
 *   desk stay untagged (tests/test-concept-adopt-3.ts).  §2 useConceptRunde → useConceptAnswers: a started Runde.
 * The hooks run in react-dom/client on a minimal fake DOM under React's act, with a recording localStorage and manual
 * window timers. Statistics content only.
 */
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { useConceptAnswers, type UseConceptAnswersResult } from "../src/hooks/useConceptAnswers";
import type { UseConceptDeskParams } from "../src/hooks/useConceptDesk";
import { useConceptRunde, type UseConceptRundeResult } from "../src/hooks/useConceptRunde";
import type { RundeItemView, RundeView } from "../src/lib/concepts/study-views";
import { ITEM, RUNDE, installFetch, params, record, serve, show, type Call, type Reply } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── a recording localStorage, manual window timers and a fake DOM for a root that renders nothing ──
const store = new Map<string, string>();
const ops: string[] = [];
const storage = {
  getItem(k: string): string | null { ops.push(`get ${k}`); return store.get(k) ?? null; },
  setItem(k: string, v: string): void { ops.push(`set ${k}`); store.set(k, v); },
  removeItem(k: string): void { ops.push(`remove ${k}`); store.delete(k); },
};
const take = (): string[] => ops.splice(0, ops.length);
const timers = new Map<number, { at: number; fn: () => void }>();
let clock = 0, timerSeq = 0;
const noop = (): void => {};
const fakeWindow = {
  setTimeout: (fn: () => void, ms = 0): number => { timers.set(++timerSeq, { at: clock + ms, fn }); return timerSeq; },
  clearTimeout: (id?: number): void => { if (id !== undefined) timers.delete(id); },
  addEventListener: noop, removeEventListener: noop, HTMLIFrameElement: class {}, event: undefined, document: {} as unknown,
};
const fakeDocument = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: fakeWindow, addEventListener: noop, removeEventListener: noop };
fakeWindow.document = fakeDocument;
for (const [k, v] of Object.entries({ window: fakeWindow, document: fakeDocument, localStorage: storage, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
}
const container = () => ({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: fakeDocument, addEventListener: noop, removeEventListener: noop }) as unknown as Element;
async function advance(ms: number): Promise<void> {
  await act(async () => {
    const until = clock + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= until).sort(([a, x], [b, y]) => x.at - y.at || a - b)[0];
      if (!due) break;
      timers.delete(due[0]);
      clock = due[1].at;
      due[1].fn();
    }
    clock = until;
  });
}
async function drain(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
}
function reset(seed: Record<string, string>): void {
  store.clear();
  for (const [k, v] of Object.entries(seed)) store.set(k, v);
  ops.length = 0;
  timers.clear();
}
function AnswersProbe({ onRender }: { onRender: (r: UseConceptAnswersResult) => void }) {
  onRender(useConceptAnswers({ conceptsGranted: true }));
  return null;
}
async function mountAnswers() {
  let last: UseConceptAnswersResult | null = null;
  const root = createRoot(container());
  await act(async () => { root.render(h(AnswersProbe, { onRender: (r) => { last = r; } })); });
  return {
    get: (): UseConceptAnswersResult => { if (!last) throw new Error("useConceptAnswers did not render"); return last; },
    unmount: () => act(async () => { root.unmount(); }),
  };
}
const noFetch = async (): Promise<void> => {};
/** useConceptAnswers and useConceptRunde as useConceptDesk wires them (engine "team", the dashboard on screen). */
function RundeProbe({ p, onRender }: { p: UseConceptDeskParams; onRender: (r: { answers: UseConceptAnswersResult; runde: UseConceptRundeResult }) => void }) {
  const answers = useConceptAnswers({ conceptsGranted: true });
  const runde = useConceptRunde({
    active: true, day: null, fetchDeck: noFetch, refreshBalance: p.refreshBalance, activeTab: "dashboard", activeTabRef: p.activeTabRef,
    setActiveTab: p.setActiveTab, addToast: p.addToast, language: "german", individualAnswers: answers.individualAnswers,
    answerSketches: answers.answerSketches, restoreDrafts: answers.restoreDrafts, clearConceptAnswers: answers.clearConceptAnswers,
  });
  onRender({ answers, runde });
  return null;
}

// ── statistics fixtures: STAT2 Statistik II, a deep sheet item served Monday and again Thursday ──
const K = (id: string) => `srs-cq-draft-${id}`;
const draft = (text: string, rundeId?: string) => JSON.stringify({ text, savedAt: 1_700_000_000_000, ...(rundeId ? { rundeId } : {}) });
const untagged = (text: string, savedAt: number) => JSON.stringify({ text, savedAt });
const tagOf = (k: string): unknown => (JSON.parse(store.get(K(k)) ?? "{}") as { rundeId?: unknown }).rundeId;
const OLD = "Weil der Mittelwert aus denselben Daten geschätzt wird, geht ein Freiheitsgrad verloren.";
const NOW = "Die Stichprobenvarianz unterschätzt sonst die Varianz der Grundgesamtheit.";
const SHEET: RundeItemView = { ...ITEM, id: "I-s", family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "three", depth: 2,
  text: "Warum wird bei der Stichprobenvarianz durch n − 1 geteilt?" };

async function main() {
  console.log("§1 useConceptAnswers with a Runde");
  {
    reset({ [K("I-s")]: draft(OLD, "R-mon"), [K("I-old")]: draft(OLD), [K("I-own")]: draft(NOW, "R-thu"), [K("Q1")]: draft(OLD, "R-mon") });
    const a = await mountAnswers();
    await act(async () => { a.get().restoreDrafts(["I-s", "I-old", "I-own"], {}, "R-thu"); });
    check("[#36] Monday's draft (typed on the phone, the answer sent on the Mac) never fills Thursday's box, nor a draft without a Runde",
      !("I-s" in a.get().individualAnswers) && !("I-old" in a.get().individualAnswers), show(a.get().individualAnswers));
    check("… both are removed; the Runde's own draft fills its box", same(take(), [`get ${K("I-s")}`, `remove ${K("I-s")}`, `get ${K("I-old")}`, `remove ${K("I-old")}`, `get ${K("I-own")}`])
      && !store.has(K("I-s")) && !store.has(K("I-old")) && a.get().individualAnswers["I-own"] === NOW, show([...store.keys()]));
    await act(async () => { a.get().restoreDrafts(["Q1"]); });
    check("the ladder desk (no Runde) reads its question's draft whatever it carries", a.get().individualAnswers.Q1 === OLD);
    await act(async () => { a.get().setIndividualAnswers((p) => ({ ...p, "I-s": NOW, "I-r": OLD })); });
    await advance(400);
    check("typing saves with the Runde: a restored item under its own, an item it appended later (a RETRY) under the last Runde restored",
      tagOf("I-s") === "R-thu" && tagOf("I-r") === "R-thu", show([...store.entries()]));
    await a.unmount();
    take();
    const b = await mountAnswers();
    await act(async () => { b.get().restoreDrafts(["I-s", "I-r"], {}, "R-thu"); });
    check("a reload in the same Runde brings both back", b.get().individualAnswers["I-s"] === NOW && b.get().individualAnswers["I-r"] === OLD, show(b.get().individualAnswers));
    await act(async () => { b.get().setAnswerSketches({ "I-s": "data:image/png;base64,AAAA" }); });
    await act(async () => { b.get().restoreDrafts(["I-s"], {}, "R-fri"); });
    check("[#36] a page left open: the item served again in another Runde starts empty — no text, no scribble — and the old draft goes",
      !("I-s" in b.get().individualAnswers) && !("I-s" in b.get().answerSketches) && !store.has(K("I-s")) && b.get().individualAnswers["I-r"] === OLD,
      show({ a: b.get().individualAnswers, s: b.get().answerSketches }));
    await act(async () => { b.get().setIndividualAnswers((p) => ({ ...p, "I-s": NOW })); });
    await advance(400);
    check("… and what he types there now is that Runde's", tagOf("I-s") === "R-fri");
    take();
    await act(async () => { b.get().restoreDrafts(["I-s"], {}, "R-fri"); });
    check("the same Runde again (a 409 reload): nothing read anew, the box keeps his text", take().length === 0 && b.get().individualAnswers["I-s"] === NOW);
    await act(async () => { b.get().restoreDrafts(["I-twin"], { "I-twin": "Q-7" }, "R-fri"); });
    await act(async () => { b.get().setIndividualAnswers((p) => ({ ...p, "I-twin": NOW })); });
    await advance(400);
    check("a twin keeps the ladder key, untagged", tagOf("Q-7") === undefined && JSON.parse(store.get(K("Q-7")) ?? "{}").text === NOW && !store.has(K("I-twin")));
    await b.unmount();

    const START = 1_700_000_000_000;
    reset({ [K("I-typed")]: untagged(NOW, START + 60_000), [K("I-edge")]: untagged(NOW, START), [K("I-before")]: untagged(OLD, START - 1), [K("I-nostamp")]: JSON.stringify({ text: OLD }), [K("I-other")]: JSON.stringify({ text: OLD, savedAt: START + 60_000, rundeId: "R-mon" }) });
    const c = await mountAnswers();
    await act(async () => { c.get().restoreDrafts(["I-typed", "I-edge", "I-before", "I-nostamp", "I-other"], {}, "R-thu", START); });
    check("a draft without a Runde saved since this Runde started (typed before the deploy that tagged drafts) fills its box and stays stored (before: deleted, his unsent answer gone)",
      c.get().individualAnswers["I-typed"] === NOW && c.get().individualAnswers["I-edge"] === NOW && store.has(K("I-typed")) && store.has(K("I-edge")), show(c.get().individualAnswers));
    check("counter-cases: one saved before it started, one with no stamp and another Runde's, whenever saved: empty and removed",
      !["I-before", "I-nostamp", "I-other"].some((id) => id in c.get().individualAnswers || store.has(K(id))), show([...store.keys()]));
    await act(async () => { c.get().setIndividualAnswers((p) => ({ ...p, "I-typed": OLD })); });
    await advance(400);
    check("…what he types on from there is saved with the Runde", tagOf("I-typed") === "R-thu");
    await c.unmount();
  }

  console.log("§2 useConceptRunde → useConceptAnswers");
  {
    installFetch();
    const R_THU: RundeView = { ...RUNDE, id: "R-thu", items: [SHEET, ITEM], queue: ["I-s", ITEM.id] };
    const run = async (seed: Record<string, string>, view: RundeView = R_THU) => {
      const routes = (c: Call): Reply => (c.url === "/api/concepts/runde" ? { status: 200, body: view } : serve(c));
      reset(seed);
      let last: { answers: UseConceptAnswersResult; runde: UseConceptRundeResult } | null = null;
      const out = () => { if (!last) throw new Error("the Runde did not render"); return last; };
      const root = createRoot(container());
      await act(async () => { root.render(h(RundeProbe, { p: params(), onRender: (r) => { last = r; } })); });
      await record(() => act(async () => { out().runde.controls.start(RUNDE.key); await drain(); }), routes);
      const seen = { phase: out().runde.state.phase, cursor: out().runde.state.cursor, answers: out().answers.individualAnswers, log: take() };
      await act(async () => { root.unmount(); });
      return seen;
    };
    const stale = await run({ [K("I-s")]: draft(OLD, "R-mon") });
    check("[#36] Thursday's Runde opens on the sheet with an empty box: Monday's draft is not his answer, and it is removed",
      stale.phase === "answering" && stale.cursor === "I-s" && same(stale.answers, {}) && same(stale.log, [`get ${K("I-s")}`, `remove ${K("I-s")}`]) && !store.has(K("I-s")), show(stale));
    const own = await run({ [K("I-s")]: draft(NOW, "R-thu") });
    check("a reload of the same Runde restores what he typed in it", same(own.answers, { "I-s": NOW }) && same(own.log, [`get ${K("I-s")}`]), show(own));
    // A draft's savedAt is the device's clock, the view's times the server's: the view as the server sends it on this reload,
    // the Runde started `agoMin` minutes ago by the server's clock, the device's clock `slowMin` minutes behind it (< 0: ahead).
    const MIN = 60_000;
    const loadedAs = (agoMin: number, slowMin: number): RundeView => {
      const server = Date.now() + slowMin * MIN;
      return { ...R_THU, serverNow: new Date(server).toISOString(), startedAt: new Date(server - agoMin * MIN).toISOString() };
    };
    const typedAgo = (min: number) => Date.now() - min * MIN;   // savedAt: `min` minutes ago on the device's clock
    const open = await run({ [K("I-s")]: untagged(NOW, typedAgo(4)) }, loadedAs(5, 0));
    check("the first reload after the deploy, in the Runde still open: his unsent answer without a Runde comes back (the start read off the Runde's view)",
      same(open.answers, { "I-s": NOW }) && same(open.log, [`get ${K("I-s")}`]) && store.has(K("I-s")), show(open));
    const before = await run({ [K("I-s")]: untagged(OLD, typedAgo(6)) }, loadedAs(5, 0));
    check("counter-case: one saved before this Runde started is an old answer: empty and removed", same(before.answers, {}) && !store.has(K("I-s")), show(before));
    const slow = await run({ [K("I-s")]: untagged(NOW, typedAgo(4)) }, loadedAs(5, 3));
    check("a phone clock 3 minutes slow: his unsent answer typed a minute into the Runde comes back — its savedAt reads 2 minutes before the server's start (before: deleted on that reload)",
      same(slow.answers, { "I-s": NOW }) && store.has(K("I-s")), show(slow));
    const earlier = await run({ [K("I-s")]: untagged(OLD, typedAgo(15)) }, loadedAs(5, 3));
    check("…while a draft typed in the previous Runde, 10 minutes before this one started, is still empty and removed (bug #36)", same(earlier.answers, {}) && !store.has(K("I-s")), show(earlier));
    const fast = await run({ [K("I-s")]: untagged(OLD, typedAgo(7)) }, loadedAs(5, -3));
    check("a phone clock 3 minutes fast: a draft typed 2 minutes before this Runde started is empty and removed too (before: it came back, bug #36)",
      same(fast.answers, {}) && !store.has(K("I-s")), show(fast));
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptadopt (Runde drafts): all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
