// @suite conceptui
// Konzept-Lernen team engine — the desk's hooks: useConceptDesk with the grant off, under engine "ladder" and engine "team",
// useConceptRunde / useConceptPending / useConceptQueue through their routes from the idle state (book §6.2, §6.9).
/*
 * The hooks render once through react-dom/server: effects do not run and a state write after the
 * render is a no-op, so a bundle shows its first render, and its callbacks are called afterwards
 * against the recording `fetch` of tests/concept-ui-hooks-harness.ts. Statistics fixtures only.
 * §1 grant off · §2 engine "ladder" · §3 engine "team": the bundle · §4 every control from the idle
 * state · §5 refusals and toasts. Answer bodies, text pins and ConceptDesk:
 * tests/test-concept-ui-hooks-2.ts.
 */
import { INITIAL_RUNDE_STATE } from "../src/lib/concepts/runde-state";
import { SEEN_RETRY_MS } from "../src/lib/concepts/runde-sync";
import { ARM_CONFIRM_MS } from "../src/lib/ui/ui-timing";
import {
  KEY2, attempt, build, dayView, effects, eq, except, installFetch, ladderDeck, params, queueView, record, renderHook, rendering, serve, show, teamDeck,
  type Call, type Reply,
} from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

const LADDER_KEYS = ["answeredIds", "assessment", "closeAssessment", "deck", "deckFailed", "grade", "isRoundOpen", "lockedIds", "openConceptBatch",
  "refill", "refillMessage", "refillRunning", "reloadDeck", "sheet", "toggleRound"];
/** P10's seven team keys, and P13's budget editor, mock, day-tap routing and exam-strip way into the library (SK13-01). */
const TEAM_KEYS = ["budget", "day", "engine", "liveText", "mock", "notes", "onTap", "openModule", "openResultId", "queue", "results", "runde", "sprints"];
/** „Stoppen“ arms on the first press and sends on the second (R2-SEC-01). */
const stopTwice = (q: { stop: (id: string) => void }, id: string) => { q.stop(id); q.stop(id); };

async function main() {
  installFetch();
  // §1 grant off
  console.log("§1 grant off");
  {
    for (const deck of [null, ladderDeck(), teamDeck()]) {
      const { value: off, calls: atRender } = rendering(() => renderHook(params({ conceptsGranted: false, initialConceptDeck: deck })));
      const which = deck ? (deck.engine ?? "ladder") : "no deck";
      check(`grant off (${which}): exactly {conceptLibrary: null, conceptDesk: null, conceptEscape, openConceptBatch}`,
        eq(Object.keys(off).sort(), ["conceptDesk", "conceptEscape", "conceptLibrary", "openConceptBatch"]) && off.conceptDesk === null && off.conceptLibrary === null);
      const r = await record(() => { off.openConceptBatch("B1"); return off.conceptEscape(); });
      check(`grant off (${which}): Escape is not taken, and nothing is fetched at render or by its callbacks`, off.conceptEscape() === false && atRender.length === 0 && r.calls.length === 0 && r.toasts.length === 0, show(r));
    }
  }

  // §2 engine "ladder"
  console.log("§2 engine ladder");
  for (const deck of [ladderDeck(), ladderDeck({ engine: "ladder" })]) {
    const { value: lad, calls: atRender } = rendering(() => renderHook(params({ initialConceptDeck: deck })));
    const d = lad.conceptDesk;
    const label = deck.engine ? "engine \"ladder\" sent" : "no engine field";
    check(`ladder (${label}): no request at render`, atRender.length === 0, show(atRender));
    if (!d) { check(`ladder (${label}): a desk bundle`, false); continue; }
    check(`ladder (${label}): the bundle keeps every a190c7e key and adds exactly the thirteen team keys (P10, P13, his sprints, the lead's notes)`,
      eq(Object.keys(d).sort(), [...LADDER_KEYS, ...TEAM_KEYS].sort()), show(Object.keys(d).sort()));
    check(`ladder (${label}): engine "ladder", no day, no queue list, no results, an idle Runde`,
      d.engine === "ladder" && d.day === null && d.queue.lectures === null && d.results.length === 0 && d.openResultId === null
      && eq(d.runde.state, INITIAL_RUNDE_STATE) && eq(d.runde.drafts, {}), show({ engine: d.engine, day: d.day, phase: d.runde.state.phase }));
    check(`ladder (${label}): the ladder fields keep their values (deck as sent, round 0 open, the grading question locked)`,
      d.deck === deck && d.isRoundOpen(deck.rounds[0].key, 0) && d.lockedIds.has("Q1") && d.answeredIds.length === 0 && d.refillRunning === false && d.assessment === null);
    const c = d.runde.controls;
    const r = await record(async () => {
      await c.start(KEY2); await c.resume("R3");
      await c.submit({ itemId: "I5", text: "Varianz", confidence: null, guessed: false, dontKnow: false }); await c.study("I5"); await c.end();
      c.next(); c.pause(); c.armDontKnow(); c.disarm(); c.goto("I5"); c.openResult("A1"); c.openResult(null); c.setDraft("I5", { text: "Varianz" });
      await c.override("A1"); await c.regrade("A7"); await c.appeal("A1", "Folie 4 nennt die Varianz."); await c.report("I5", "unclear", null, null);
      c.openTrust({ kind: "report", itemId: "I5", attemptId: null }); c.closeTrust();
      await d.queue.stop("L1"); await d.queue.resume("L1"); await d.queue.retry("L2");
    });
    check(`ladder (${label}): every new control is a no-op — no request, no toast`, r.calls.length === 0 && r.toasts.length === 0, show(r));
    check(`ladder (${label}): no picture tap (P13: the team's only), and Escape keeps today's rules (nothing open → not taken)`, c.confirmImage === null && lad.conceptEscape() === false);
  }

  // §3 engine "team": the bundle
  console.log("§3 engine team — the bundle");
  const deck = teamDeck();
  const { value: team, calls: atRender } = rendering(() => renderHook(params({ initialConceptDeck: deck })));
  const t = team.conceptDesk;
  check("team: no request at render (the server-read deck seeds it)", atRender.length === 0, show(atRender));
  if (!t) throw new Error("team: no desk bundle");
  check("team: engine \"team\", the deck's day as sent, the queue list null until its first GET",
    t.engine === "team" && t.day === deck.day && t.queue.lectures === null);
  check("team: the Runde starts idle with no drafts and no opened result", eq(t.runde.state, INITIAL_RUNDE_STATE) && eq(t.runde.drafts, {}) && t.openResultId === null);
  check("team: results = the day's new results without a chain's earlier step, in the server's order",
    eq(t.results.map((a) => a.id), ["A1", "A0"]), show(t.results.map((a) => a.id)));
  // P13: the picture tap goes out through the library's tracking route; the desk's mount effect (library.syncDesk) tells the
  // library the deck is the team's — effects do not run here, so the case runs it.
  const confirm = t.runde.controls.confirmImage;
  check("team (P13): the picture tap is a function", typeof confirm === "function");
  for (const [ok, action] of [[true, "image_ok"], [false, "image_wrong"]] as const) {
    const r = await record(() => { team.conceptLibrary?.syncDesk("team", []); confirm?.("F3", ok); },
      except((x) => x.url === "/api/concepts/tracking", { status: 200, body: { ok: true } }));
    check(`team (P13): „${ok ? "Stimmt" : "Stimmt nicht"}“ → POST /api/concepts/tracking {target:"fact", id, action:"${action}"}`,
      eq(r.calls, [{ method: "POST", url: "/api/concepts/tracking", body: { target: "fact", id: "F3", action } }]) && r.toasts.length === 0, show(r));
  }
  check("team: Escape with nothing open on the day view is not taken", team.conceptEscape() === false);
  const english = renderHook(params({ initialConceptDeck: teamDeck(), language: "english" })).conceptDesk;
  if (!english) throw new Error("team (english): no desk bundle");

  // §4 every control from the idle state
  console.log("§4 every control from the idle state");
  const c = t.runde.controls;
  const deckGet: Call = { method: "GET", url: "/api/concepts/deck" };
  {
    let r = await record(() => c.start(KEY2));
    check("start(key) → POST /api/concepts/runde {action:\"start\", key}; nothing else", eq(r.calls, [{ method: "POST", url: "/api/concepts/runde", body: { action: "start", key: KEY2 } }]) && r.toasts.length === 0, show(r));
    r = await record(() => c.resume("R3"));
    check("resume(id) → GET /api/concepts/runde/R3", eq(r.calls, [{ method: "GET", url: "/api/concepts/runde/R3" }]) && r.toasts.length === 0, show(r));
    r = await record(() => c.override("A1"));
    check("override → POST /api/concepts/attempts/A1 {action:\"override\"}, then the day view refetches (a tap while idle)",
      eq(r.calls, [{ method: "POST", url: "/api/concepts/attempts/A1", body: { action: "override" } }, deckGet]) && r.toasts.length === 0, show(r));
    const why = "Folie 4 definiert die Varianz als mittlere quadrierte Abweichung.";
    r = await record(() => c.appeal("A1", why));
    check("appeal → POST /api/concepts/attempts/A1 {action:\"appeal\", text}, then the deck", eq(r.calls, [{ method: "POST", url: "/api/concepts/attempts/A1", body: { action: "appeal", text: why } }, deckGet]), show(r));
    r = await record(() => c.regrade("A7"));
    check("regrade → POST /api/concepts/attempts/A7 {action:\"regrade\"}, then the deck", eq(r.calls, [{ method: "POST", url: "/api/concepts/attempts/A7", body: { action: "regrade" } }, deckGet]), show(r));
    r = await record(() => c.openResult("A1"));
    check("openResult of an unseen graded deep result → POST /api/concepts/attempts/A1 {action:\"seen\"}, then the deck",
      eq(r.calls, [{ method: "POST", url: "/api/concepts/attempts/A1", body: { action: "seen" } }, deckGet]), show(r));
    r = await record(() => { c.openResult("A1"); c.openResult("A0"); c.openResult(null); c.openResult("A9"); });
    check("openResult posts seen once per result; a seen one, null (close) and an unknown id post nothing", r.calls.length === 0, show(r));
    r = await record(() => c.report("I5", "unclear", null, null));
    check("report before answering → POST /api/concepts/items/I5 {action:\"report\", reason, note:null, attemptId:null}, then the deck",
      eq(r.calls, [{ method: "POST", url: "/api/concepts/items/I5", body: { action: "report", reason: "unclear", note: null, attemptId: null } }, deckGet]), show(r.calls));
    check("…and says what became of the item („Danke — die Frage zählt nicht und wird geprüft.“)",
      eq(r.toasts, [{ variant: "success", message: "Danke — die Frage zählt nicht und wird geprüft." }]), show(r.toasts));
    r = await record(() => c.report("I1", "wrong_key", "Folie 4 teilt durch n−1.", "A1"));
    check("report of an answer carries reason, note and attemptId, and no thank-you toast (the verdict stays on screen)",
      eq(r.calls, [{ method: "POST", url: "/api/concepts/items/I1", body: { action: "report", reason: "wrong_key", note: "Folie 4 teilt durch n−1.", attemptId: "A1" } }, deckGet]) && r.toasts.length === 0, show(r));
    r = await record(async () => { await c.submit({ itemId: "I5", text: "Varianz", confidence: null, guessed: false, dontKnow: false }); await c.study("I5"); await c.end(); c.pause(); c.next(); c.goto("I5"); });
    check("submit, study, end and pause need a Runde on screen: from idle they send nothing", r.calls.length === 0 && r.toasts.length === 0, show(r));

    const answered = (lectures: ReturnType<typeof build>[], removed: string[] = []) => (c2: Call): Reply =>
      (c2.url === "/api/concepts/queue" ? { status: 200, body: { ...queueView(lectures), removed } } : serve(c2));
    r = await record(() => t.queue.stop("L1"), answered([build("L1", { state: "stopped" }), build("L2")]));
    check("R2-SEC-01: one „Stoppen“ only arms — nothing sent", r.calls.length === 0 && r.toasts.length === 0, show(r));
    r = await record(() => t.queue.stop("L1"), answered([build("L1", { state: "stopped" }), build("L2")]));
    check("…a second press within ARM_CONFIRM_MS sends ONE POST", eq(r.calls.map((x) => `${x.method} ${x.url}`), ["POST /api/concepts/queue", "GET /api/concepts/deck"]), show(r));
    const now = Date.now;
    try {
      let clock = now();
      Date.now = () => clock;
      r = await record(() => { t.queue.stop("L2"); clock += ARM_CONFIRM_MS; t.queue.stop("L2"); });
      check("…an arm older than ARM_CONFIRM_MS lapsed: that press arms anew, nothing sent", r.calls.length === 0, show(r));
      r = await record(() => { t.queue.stop("L1"); t.queue.stop("L2"); });
      check("…another lecture's press arms that one instead, nothing sent", r.calls.length === 0, show(r));
    } finally {
      Date.now = now;
    }
    r = await record(() => stopTwice(t.queue, "L1"), answered([build("L1", { state: "stopped" }), build("L2")]));
    check("queue stop → POST /api/concepts/queue {action:\"stop\", lectureId}, then the deck; a lecture kept as „gestoppt“ toasts nothing",
      eq(r.calls, [{ method: "POST", url: "/api/concepts/queue", body: { action: "stop", lectureId: "L1" } }, deckGet]) && r.toasts.length === 0, show(r));
    r = await record(() => stopTwice(t.queue, "L1"), answered([build("L2")], ["L1"]));
    check("queue stop whose cleanup removed the lecture: „Gestoppt — nichts gespeichert.“, the deck refetched once",
      eq(r.calls, [{ method: "POST", url: "/api/concepts/queue", body: { action: "stop", lectureId: "L1" } }, deckGet])
      && eq(r.toasts, [{ variant: "success", message: "Gestoppt — nichts gespeichert." }]), show(r));
    r = await record(() => stopTwice(t.queue, "L1"), answered([build("L2")]));
    check("queue stop of a lecture that left the list with its cards kept: a neutral „Gestoppt.“, never „nichts gespeichert“",
      eq(r.calls.map((x) => x.url), ["/api/concepts/queue", "/api/concepts/deck"]) && eq(r.toasts, [{ variant: "success", message: "Gestoppt." }]), show(r));
    r = await record(() => t.queue.resume("L1"));
    check("queue resume → POST /api/concepts/queue {action:\"resume\", lectureId}, then the deck",
      eq(r.calls, [{ method: "POST", url: "/api/concepts/queue", body: { action: "resume", lectureId: "L1" } }, deckGet]) && r.toasts.length === 0, show(r));
    r = await record(() => t.queue.retry("L2"), answered([build("L1"), build("L2", { state: "queued" })]));
    check("queue retry → POST /api/concepts/queue {action:\"retry\", lectureId}, then the deck",
      eq(r.calls, [{ method: "POST", url: "/api/concepts/queue", body: { action: "retry", lectureId: "L2" } }, deckGet]) && r.toasts.length === 0, show(r));
    r = await record(() => t.queue.resume("L2"), answered([build("L2")]));
    check("a lecture leaving the list after a resume refetches the deck, without a stop toast",
      eq(r.calls.map((x) => x.url), ["/api/concepts/queue", "/api/concepts/deck"]) && r.toasts.length === 0, show(r));
  }

  // §5 refusals and toasts
  console.log("§5 refusals and toasts");
  {
    const gone = "Diese Runde gibt es nicht mehr — die Übersicht wird neu geladen.";
    let r = await record(() => c.start(KEY2), except((x) => x.url === "/api/concepts/runde", { status: 404, body: { error: "Not Found" } }));
    check("start 404 (the day view is stale) → the deck refetches and „Diese Runde gibt es nicht mehr …“",
      eq(r.calls.map((x) => `${x.method} ${x.url}`), ["POST /api/concepts/runde", "GET /api/concepts/deck"]) && eq(r.toasts, [{ variant: "error", message: gone }]), show(r));
    r = await record(() => c.resume("R3"), except((x) => x.url === "/api/concepts/runde/R3", { status: 404, body: { error: "Not Found or Unauthorized" } }));
    check("resume 404 → the deck refetches and the same toast", eq(r.calls.map((x) => x.url), ["/api/concepts/runde/R3", "/api/concepts/deck"]) && eq(r.toasts, [{ variant: "error", message: gone }]), show(r));
    r = await record(() => c.start(KEY2), except((x) => x.url === "/api/concepts/runde", "offline"));
    check("start offline → back on the day view with „Nicht gesendet — nochmal versuchen“, no deck refetch",
      r.calls.length === 1 && eq(r.toasts, [{ variant: "error", message: "Nicht gesendet — nochmal versuchen" }]), show(r));
    r = await record(() => c.resume("R3"), except((x) => x.url.startsWith("/api/concepts/runde/"), { status: 500, body: { error: "Failed to load the Runde" } }));
    check("resume 500 → the same", r.calls.length === 1 && eq(r.toasts, [{ variant: "error", message: "Nicht gesendet — nochmal versuchen" }]), show(r));
    r = await record(() => c.start(KEY2), except((x) => x.url === "/api/concepts/runde", { status: 409, body: { error: "engine" } }));
    check("start after the engine switched back (409 {error:\"engine\"}) → the deck refetches (its desk follows), no toast",
      eq(r.calls.map((x) => `${x.method} ${x.url}`), ["POST /api/concepts/runde", "GET /api/concepts/deck"]) && r.toasts.length === 0, show(r));

    r = await record(() => c.appeal("A1", "Folie 4."), except((x) => x.url === "/api/concepts/attempts/A1", { status: 409, body: { error: "appeal" } }));
    check("appeal 409 → the answer read back (GET ?ids=, R2-COR-05); without an appeal: „Für diese Antwort ist kein Einspruch mehr möglich.“",
      eq(r.calls.map((x) => `${x.method} ${x.url}`), ["POST /api/concepts/attempts/A1", "GET /api/concepts/attempts?ids=A1"])
      && eq(r.toasts, [{ variant: "error", message: "Für diese Antwort ist kein Einspruch mehr möglich." }]), show(r));
    const filed = attempt({ id: "A1", appealAllowed: false, appeal: { state: "pending", source: null, cardPatched: false } });
    r = await record(() => c.appeal("A1", "Folie 4."), (x) => (x.url === "/api/concepts/attempts/A1" ? { status: 409, body: { error: "appeal" } }
      : x.url === "/api/concepts/attempts?ids=A1" ? { status: 200, body: { attempts: [filed] } } : serve(x)));
    check("…one that carries his appeal (the first went through, its reply lost): no toast — the editor gives way to it (the reducer's landed)",
      r.calls.length === 2 && r.toasts.length === 0, show(r));
    for (const failed of [{ status: 500, body: { error: "Failed to save the tap" } } as Reply, "offline" as Reply]) {
      r = await record(() => c.appeal("A1", "Folie 4."), except((x) => x.url === "/api/concepts/attempts/A1", failed));
      check(`appeal ${failed === "offline" ? "offline" : "500"} → „Einspruch ging nicht — versuch es nochmal.“`, eq(r.toasts, [{ variant: "error", message: "Einspruch ging nicht — versuch es nochmal." }]), show(r));
    }
    r = await record(() => c.report("I5", "leak", null, null), except((x) => x.url.startsWith("/api/concepts/items/"), { status: 500, body: {} }));
    check("report refused → „Melden ging nicht — versuch es nochmal.“, no thank-you, no refetch",
      r.calls.length === 1 && eq(r.toasts, [{ variant: "error", message: "Melden ging nicht — versuch es nochmal." }]), show(r));
    r = await record(() => c.override("A1"), except((x) => x.url.startsWith("/api/concepts/attempts/"), "offline"));
    check("override offline → „Nicht gesendet — nochmal versuchen“", eq(r.toasts, [{ variant: "error", message: "Nicht gesendet — nochmal versuchen" }]), show(r));
    r = await record(() => c.override("A1"), except((x) => x.url.startsWith("/api/concepts/attempts/"), { status: 409, body: { error: "override" } }));
    check("override 409 (not offered any more) → quiet: no toast, no refetch", r.calls.length === 1 && r.toasts.length === 0, show(r));
    r = await record(() => c.regrade("A8"), except((x) => x.url.startsWith("/api/concepts/attempts/"), { status: 503, body: {} }));
    check("regrade 503 → „Nicht gesendet — nochmal versuchen“", eq(r.toasts, [{ variant: "error", message: "Nicht gesendet — nochmal versuchen" }]), show(r));

    // a failed „seen“ may go again; a sent one never
    const fresh = renderHook(params({ initialConceptDeck: teamDeck(dayView({ results: [attempt({ id: "A3" })] })) })).conceptDesk;
    if (!fresh) throw new Error("team: no desk bundle");
    r = await record(() => fresh.runde.controls.openResult("A3"), except((x) => x.url.startsWith("/api/concepts/attempts/"), { status: 500, body: {} }));
    check("a „seen“ that failed toasts nothing and is not counted as sent", eq(r.calls.map((x) => x.url), ["/api/concepts/attempts/A3"]) && r.toasts.length === 0, show(r));
    r = await record(() => fresh.runde.controls.openResult("A3"));
    check("…so the next opening sends it again (then the deck)", eq(r.calls.map((x) => x.url), ["/api/concepts/attempts/A3", "/api/concepts/deck"]), show(r));
    r = await record(() => fresh.runde.controls.openResult("A3"));
    check("…and after it went through, never again", r.calls.length === 0, show(r));

    // VIS-2: a failed „seen“ waits one background retry; the timers of SEEN_RETRY_MS are caught here, any other runs as usual
    const waits: { fn: () => void; cleared: boolean }[] = [];
    const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
    globalThis.setTimeout = ((fn: () => void, ms?: number) => {
      if (ms !== SEEN_RETRY_MS) return realSet(fn, ms);
      const w = { fn, cleared: false };
      waits.push(w);
      return w;
    }) as unknown as typeof setTimeout;
    globalThis.clearTimeout = ((t: unknown) => {
      const w = waits.find((x) => x === t);
      if (w) w.cleared = true;
      else realClear(t as Parameters<typeof clearTimeout>[0]);
    }) as unknown as typeof clearTimeout;
    try {
      const desk = renderHook(params({ initialConceptDeck: teamDeck(dayView({ results: [attempt({ id: "A5" }), attempt({ id: "A6" })] })) })).conceptDesk;
      if (!desk) throw new Error("team: no desk bundle");
      r = await record(() => desk.runde.controls.openResult("A5"), except((x) => x.url === "/api/concepts/attempts/A5", "offline"));
      check("VIS-2: a „seen“ lost on the way waits one background retry of SEEN_RETRY_MS — nothing more sent, no toast",
        eq(r.calls.map((x) => x.url), ["/api/concepts/attempts/A5"]) && r.toasts.length === 0 && waits.length === 1 && !waits[0].cleared, show({ r, waits: waits.length }));
      r = await record(() => desk.runde.controls.openResult("A5"));
      check("…opened again meanwhile it goes at once and the waiting retry is dropped: never two at once",
        eq(r.calls.map((x) => x.url), ["/api/concepts/attempts/A5", "/api/concepts/deck"]) && waits[0].cleared, show(r));
      r = await record(() => desk.runde.controls.openResult("A6"), except((x) => x.url === "/api/concepts/attempts/A6", { status: 404, body: {} }));
      check("…a 4xx waits for no retry", waits.length === 1, String(waits.length));
      await record(() => desk.runde.controls.openResult("A6"), except((x) => x.url === "/api/concepts/attempts/A6", { status: 503, body: {} }));
      r = await record(() => waits[1]?.fn());
      check("…a retry that finds its result closed sends nothing (the next opening will)", waits.length === 2 && !waits[1].cleared && r.calls.length === 0, show(r));
    } finally {
      globalThis.setTimeout = realSet;
      globalThis.clearTimeout = realClear;
    }

    const q = t.queue;
    r = await record(() => stopTwice(q, "L1"), except((x) => x.url === "/api/concepts/queue" && x.method === "POST", { status: 409, body: { error: "state" } }));
    check("queue 409 (nothing in that state) → quiet: one GET /api/concepts/queue shows the list as it is",
      eq(r.calls.map((x) => `${x.method} ${x.url}`), ["POST /api/concepts/queue", "GET /api/concepts/queue"]) && r.toasts.length === 0, show(r));
    r = await record(() => q.resume("L9"), except((x) => x.url === "/api/concepts/queue" && x.method === "POST", { status: 404, body: { error: "Not Found" } }));
    check("queue 404 (the lecture is gone) → the deck refetches, no toast", eq(r.calls.map((x) => x.url), ["/api/concepts/queue", "/api/concepts/deck"]) && r.toasts.length === 0, show(r));
    const failText = { stop: "Stoppen ging nicht — versuch es nochmal.", resume: "Fortsetzen ging nicht — versuch es nochmal.", retry: "Nochmal bauen ging nicht — versuch es nochmal." };
    for (const action of ["stop", "resume", "retry"] as const) {
      r = await record(() => (action === "stop" ? stopTwice(q, "L1") : q[action]("L1")), except((x) => x.url === "/api/concepts/queue", action === "retry" ? "offline" : { status: 500, body: {} }));
      check(`queue ${action} failed → „${failText[action]}“`, eq(r.toasts, [{ variant: "error", message: failText[action] }]), show(r));
    }

    // English
    const e = english.runde.controls;
    r = await record(() => e.start(KEY2), except((x) => x.url === "/api/concepts/runde", { status: 404, body: {} }));
    check("English: „This round no longer exists — the overview reloads.“", eq(r.toasts, [{ variant: "error", message: "This round no longer exists — the overview reloads." }]), show(r));
    r = await record(() => e.appeal("A1", "Slide 4."), except((x) => x.url.startsWith("/api/concepts/attempts/"), { status: 409, body: {} }));
    check("English: „No appeal is possible for this answer any more.“", eq(r.toasts, [{ variant: "error", message: "No appeal is possible for this answer any more." }]), show(r));
    r = await record(() => e.appeal("A1", "Slide 4."), except((x) => x.url.startsWith("/api/concepts/attempts/"), { status: 500, body: {} }));
    check("English: „The appeal failed — try again.“", eq(r.toasts, [{ variant: "error", message: "The appeal failed — try again." }]), show(r));
    r = await record(() => e.report("I5", "unclear", null, null));
    check("English: „Thanks — the question doesn't count and will be checked.“", eq(r.toasts, [{ variant: "success", message: "Thanks — the question doesn't count and will be checked." }]), show(r));
    r = await record(() => e.report("I5", "unclear", null, null), except((x) => x.url.startsWith("/api/concepts/items/"), "offline"));
    check("English: „Reporting failed — try again.“", eq(r.toasts, [{ variant: "error", message: "Reporting failed — try again." }]), show(r));
    r = await record(() => stopTwice(english.queue, "L1"), (x) => (x.url === "/api/concepts/queue" ? { status: 200, body: { ...queueView([]), removed: ["L1"] } } : serve(x)));
    check("English: „Stopped — nothing was saved.“", eq(r.toasts, [{ variant: "success", message: "Stopped — nothing was saved." }]), show(r));
    r = await record(() => e.start(KEY2), except((x) => x.url === "/api/concepts/runde", "offline"));
    check("English: „Not sent — try again“", eq(r.toasts, [{ variant: "error", message: "Not sent — try again" }]), show(r));
    check("no control switched tabs or refreshed the balance from the idle state (landings do that, in the polls)",
      effects.tabSwitches.length === 0 && effects.balanceRefreshes === 0, show(effects));
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptui (hooks): all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
