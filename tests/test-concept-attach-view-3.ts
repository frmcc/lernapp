// @suite conceptattach
// Kontrollfragen und Seminare, the section, part 3: its hook (`src/hooks/useConceptAttach.ts`) in react-dom/client under act —
// manual window timers, a recording fetch whose answers the test hands out in any order, AbortSignal.timeout recorded. The
// post-review rules: a lost or refused „Anhängen“ reads the view anew and waits long enough for a portal file (C11); a read
// never overwrites a write it was sent before, an older answer still brings the portal list (L10); a mapping's end reloads the
// host once more a poll later, also after a remount (L11); a portal pick preselects only until he picks a kind (L13); the cards'
// requests queue, none dropped (L14). Statistics fixtures only. Parts 1–2: tests/test-concept-attach-view.ts, -view-2.ts.
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useConceptAttach, type AttachHost, type UseConceptAttachResult } from "../src/hooks/useConceptAttach";
import { ATTACH_POLL_MS, ATTACH_SEND_TIMEOUT_MS, ATTACH_TEXT, type AttachItemView, type AttachView } from "../src/lib/concepts/concept-attach-view";
import { RUNDE_REQUEST_TIMEOUT_MS } from "../src/lib/concepts/runde-sync";
import { ITEM, checker } from "./concept-attach-view-harness";

const { check, done } = checker();
const js = (x: unknown) => JSON.stringify(x);
const noop = (): void => {};

// ── the fake DOM: window timers on a manual clock ──
type Timer = { at: number; fn: () => void; every: number | null };
const timers = new Map<number, Timer>();
let clock = 0, timerSeq = 0;
const timer = (every: boolean) => (fn: () => void, ms = 0): number => { timers.set(++timerSeq, { at: clock + ms, fn, every: every ? ms : null }); return timerSeq; };
const unset = (id?: number) => void timers.delete(id ?? -1);
const win = { setTimeout: timer(false), setInterval: timer(true), clearTimeout: unset, clearInterval: unset, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
for (const [k, v] of Object.entries({ window: win, document: doc, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
const T0 = Date.now();
Date.now = () => T0 + clock;

// ── the fetch: every request waits until the test answers it; its AbortSignal's timeout recorded ──
type Reply = { status: number; body?: unknown } | "lost";
type Call = { method: string; url: string; ms: number | null; answered: boolean; reply: (r: Reply) => void };
let calls: Call[] = [];
const timeouts = new WeakMap<AbortSignal, number>();
(AbortSignal as unknown as { timeout: (ms: number) => AbortSignal }).timeout = (ms: number) => { const s = new AbortController().signal; timeouts.set(s, ms); return s; };
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input), ms: init?.signal ? timeouts.get(init.signal) ?? null : null, answered: false,
    reply: (r) => {
      c.answered = true;
      if (r === "lost") reject(new TypeError("Failed to fetch"));
      else resolve(new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { "Content-Type": "application/json" } }));
    } };
  calls.push(c);
})) as typeof fetch;
const open = () => calls.filter((c) => !c.answered);
const sent = () => calls.map((c) => `${c.method} ${c.url.replace(/\?.*$/, (q) => (q.includes("uni=1") ? "?uni" : ""))}`);

const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
/** One step inside act, React's console noise and the hook's own logged failures muted. */
async function step(fn: () => unknown): Promise<void> {
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
/** The manual clock moves on, firing every window timer due by then, in order. */
const advance = (ms: number) => step(async () => {
  const until = clock + ms;
  for (;;) {
    const due = [...timers].filter(([, x]) => x.at <= until).sort(([a, x], [b, y]) => x.at - y.at || a - b)[0];
    if (!due) break;
    clock = due[1].at;
    if (due[1].every === null) timers.delete(due[0]); else due[1].at = clock + due[1].every;
    due[1].fn();
    await drain();
  }
  clock = until;
});
/** Answers a waiting request (the oldest open one by default). */
const answer = (r: Reply, c: Call | undefined = open()[0]) => step(() => { if (!c) throw new Error("no open request"); c.reply(r); });

// ── the hook ──
let out: UseConceptAttachResult | null = null;
const hook = () => { if (!out) throw new Error("not mounted"); return out; };
const hostLog: string[] = [];
const host: AttachHost = { refreshBalance: () => void hostLog.push("balance"), reloadDeck: () => void hostLog.push("deck"), reloadLecture: (id) => void hostLog.push(`lecture:${id}`) };
const seen = (r: UseConceptAttachResult) => { out = r; };
function Probe({ lectureId }: { lectureId: string }) { seen(useConceptAttach({ lectureId, language: "german", host })); return null; }
const roots: Root[] = [];
async function mount(lectureId: string): Promise<Root> {
  timers.clear();
  calls = [];
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element;
  const root = createRoot(box);
  roots.push(root);
  await step(() => root.render(h(Probe, { lectureId })));
  await advance(0);   // the first read leaves from a timer
  return root;
}
const unmount = (root: Root) => step(() => root.unmount());

// ── statistics views of the lecture „Skalenniveaus“ ──
const card = (id: string, status: AttachItemView["status"] = "ready") => ITEM({ id, status, questions: [] });
const VIEW = (lectureId: string, cards: AttachItemView[], o: Partial<AttachView> = {}): AttachView => ({
  lectureId, uniPortal: true, pollMs: cards.some((a) => a.status === "mapping" || a.status === "waiting") ? ATTACH_POLL_MS : null, max: 4,
  topics: [{ id: lectureId, title: "Skalenniveaus" }], attachments: cards,
  focus: { fg: [], bg: [], lifted: 0, kernWithout: [], kernSuggest: [] }, exam: null, noExam: false, ...o });
const ok = (v: AttachView) => ({ status: 200, body: v });
const UNI = [{ did: "d1", title: "Lern- und Kontrollfragen Skalen", kind: "exercise" as const, day: null, suggested: "kontrollfragen" as const },
  { did: "d2", title: "Fragenkatalog VL3 Streuung", kind: "exercise" as const, day: null, suggested: "seminar" as const }];

async function main() {
  console.log("§7 „Anhängen“: a long wait, the view read anew after every refusal but the engine's (C11), the kind he picked kept (L13)");
  {
    await mount("C1");
    check("the first read: a GET with the shared timeout", js(sent()) === js(["GET /api/concepts/attach"]) && calls[0].ms === RUNDE_REQUEST_TIMEOUT_MS, calls.map((c) => c.ms));
    await answer(ok(VIEW("C1", [])));
    await step(() => { hook().pickKind("kontrollfragen"); });
    await step(() => { hook().pickUni("d2", "seminar"); });
    check("L13: a portal pick keeps the kind he picked (Kontrollfragen) though its title suggests „Seminar“", hook().kind === "kontrollfragen" && hook().uniDid === "d2", hook().kind);
    calls = [];
    let sending: Promise<void> = Promise.resolve();
    await step(() => { sending = hook().attach(); });
    check("the POST waits ATTACH_SEND_TIMEOUT_MS (a portal fetch and the intake), not the shared 45 s", calls[0]?.method === "POST" && calls[0].ms === ATTACH_SEND_TIMEOUT_MS
      && ATTACH_SEND_TIMEOUT_MS > RUNDE_REQUEST_TIMEOUT_MS, calls.map((c) => [c.method, c.ms]));
    hostLog.length = 0;
    await answer("lost");
    check("no answer: „Nicht gesendet“ and the view read anew", hook().formError === ATTACH_TEXT.notSent.de && js(sent()) === js(["POST /api/concepts/attach", "GET /api/concepts/attach"]), sent());
    await answer(ok(VIEW("C1", [card("a1", "mapping")])));
    await sending;
    check("…the server had attached it: its card shown and polled, the sentence gone, the form emptied, the host read anew",
      hook().view?.attachments.length === 1 && hook().view?.pollMs === ATTACH_POLL_MS && hook().formError === null && hook().kind === null && hook().uniDid === null
      && js(hostLog) === js(["balance", "lecture:C1", "deck"]), { formError: hook().formError, kind: hook().kind, hostLog });
    await step(() => { hook().pickUni("d2", "seminar"); });
    check("L13: after an attach the kind is his to pick again — a portal pick preselects its suggestion", hook().kind === "seminar", hook().kind);
    calls = [];
    await step(() => { sending = hook().attach(); });
    await answer({ status: 409, body: { error: ATTACH_TEXT.duplicate.de } });
    check("409 duplicate: its sentence and the view read anew", hook().formError === ATTACH_TEXT.duplicate.de && js(sent()) === js(["POST /api/concepts/attach", "GET /api/concepts/attach"]), sent());
    await answer(ok(VIEW("C1", [card("a1", "mapping")])));
    await sending;
    calls = [];
    hostLog.length = 0;
    await step(() => { sending = hook().attach(); });
    await answer({ status: 409, body: { error: "engine" } });
    await sending;
    check("409 engine: its sentence and the deck — no re-read", hook().formError === ATTACH_TEXT.engine.de && js(sent()) === js(["POST /api/concepts/attach"]) && js(hostLog) === js(["deck"]), [sent(), hostLog]);
    calls = [];
    await step(() => { sending = hook().attach(); });
    await answer({ status: 500, body: { error: "Internal Server Error" } });
    await answer(ok(VIEW("C1", [card("a1", "mapping")])));
    await sending;
    check("a 5xx with nothing new on the re-read: the sentence stays, the form too", hook().formError === ATTACH_TEXT.failedRequest.de && hook().uniDid === "d2", hook().formError);
  }

  console.log("§8 the newest answer: a read sent before a write answered never overwrites it; an older answer still brings the portal list (L10)");
  {
    await mount("C2");
    await answer(ok(VIEW("C2", [card("a0", "mapping")])));
    calls = [];
    let reading: Promise<void> = Promise.resolve();
    await step(() => { reading = hook().toggleUni(); });
    await advance(ATTACH_POLL_MS);   // the poll leaves while the portal list is still being read
    const [uniRead, poll] = open();
    check("fixture: the portal list's read, then the poll", js(sent()) === js(["GET /api/concepts/attach?uni", "GET /api/concepts/attach"]), sent());
    await answer(ok(VIEW("C2", [card("a0", "mapping")])), poll);
    await answer(ok(VIEW("C2", [card("a0", "mapping")], { uni: UNI })), uniRead);
    await reading;
    check("the poll answered first: the portal list still shown from the older answer", hook().view?.uni?.length === 2 && !hook().uniLoading, hook().view?.uni);

    await step(() => { hook().pickUni("d1", "kontrollfragen"); });
    calls = [];
    let sending: Promise<void> = Promise.resolve();
    await step(() => { sending = hook().attach(); });
    await advance(ATTACH_POLL_MS);   // a poll leaves while the POST still writes
    const [post, during] = open();
    check("fixture: the POST, then a poll sent while it writes", js(sent()) === js(["POST /api/concepts/attach", "GET /api/concepts/attach"]), sent());
    await answer({ status: 201, body: VIEW("C2", [card("a0", "mapping"), card("a1", "mapping")]) }, post);
    await sending;
    await answer(ok(VIEW("C2", [card("a0", "ready")])), during);   // read before the attach landed: stale, and no mapping open
    check("…the stale poll answered after the POST: the new file stays, and so does the poll", hook().view?.attachments.length === 2 && hook().view?.pollMs === ATTACH_POLL_MS,
      hook().view?.attachments.map((a) => [a.id, a.status]));
  }

  console.log("§9 a mapping's end reloads the host now and once more a poll later, also after a remount (L11)");
  {
    await mount("C3");
    await answer(ok(VIEW("C3", [card("a1", "mapping")])));
    hostLog.length = 0;
    calls = [];
    await advance(ATTACH_POLL_MS);
    await answer(ok(VIEW("C3", [card("a1", "ready")])));
    check("the poll that shows it ready: balance, lecture, deck", js(hostLog) === js(["balance", "lecture:C3", "deck"]), hostLog);
    await advance(ATTACH_POLL_MS - 1);
    check("…nothing more before a poll's time", calls.length === 1 && hostLog.length === 3, [sent(), hostLog]);
    await advance(1);
    check("…then the view read once more", calls.length === 2 && open().length === 1, sent());
    await answer(ok(VIEW("C3", [card("a1", "ready")])));
    check("…and the host once more (the plan is written after the mapping)", js(hostLog) === js(["balance", "lecture:C3", "deck", "balance", "lecture:C3", "deck"]), hostLog);
    await advance(ATTACH_POLL_MS * 3);
    check("…then quiet: no poll, no reload", calls.length === 2 && hostLog.length === 6, [sent(), hostLog]);

    const first = await mount("C4");
    await answer(ok(VIEW("C4", [card("b1", "mapping")])));
    await unmount(first);   // another segment, the lecture collapsed
    hostLog.length = 0;
    await mount("C4");
    await answer(ok(VIEW("C4", [card("b1", "ready")])));
    check("a remount after the mapping ended meanwhile: its first read reloads the host", js(hostLog) === js(["balance", "lecture:C4", "deck"]), hostLog);
  }

  console.log("§10 the cards' requests queue: another card's confirmed „Entfernen“ waits its turn, never dropped (L14)");
  {
    await mount("C5");
    await answer(ok(VIEW("C5", [card("a1"), card("a2")])));
    calls = [];
    let switching: Promise<void> = Promise.resolve();
    await step(() => { switching = hook().setFocus("a1", false); });
    await step(() => { hook().remove("a2"); });
    await step(() => { hook().remove("a2"); });
    check("a2 removed while a1's switch runs: queued, both cards busy, nothing sent yet but the switch",
      js(sent()) === js(["PATCH /api/concepts/attach/a1"]) && js([...hook().busyIds].sort()) === js(["a1", "a2"]) && hook().removeArmedId === null, [sent(), hook().busyIds]);
    await step(() => { void hook().setFocus("a1", true); });
    check("…a second press on the busy card is not queued", js(sent()) === js(["PATCH /api/concepts/attach/a1"]), sent());
    await answer(ok(VIEW("C5", [ITEM({ id: "a1", questions: [], focusOn: false }), card("a2")])));
    await switching;
    check("the switch answered: a1 free, then the DELETE of a2 goes", js(sent()) === js(["PATCH /api/concepts/attach/a1", "DELETE /api/concepts/attach/a2"])
      && js(hook().busyIds) === js(["a2"]), [sent(), hook().busyIds]);
    await answer({ status: 200, body: { removed: true } });
    await answer(ok(VIEW("C5", [ITEM({ id: "a1", questions: [], focusOn: false })])));
    check("…removed: the view read anew, no card busy", js(sent()) === js(["PATCH /api/concepts/attach/a1", "DELETE /api/concepts/attach/a2", "GET /api/concepts/attach"])
      && hook().busyIds.length === 0 && hook().view?.attachments.length === 1, [sent(), hook().busyIds]);
  }

  for (const r of roots) await unmount(r).catch(noop);
  done("conceptattach (the section's hook, part 3)");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
