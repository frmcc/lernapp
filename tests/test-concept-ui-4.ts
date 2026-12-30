// @suite conceptui
// Konzept-Lernen team engine P10, review round 2 — the pure decisions the round added or moved (book §6.4, §6.5, §6.9): every
// request's timeout, one client id per answer, a reply naming an item the Runde has no view of, the results marked seen, the live
// region's repeat, the drafts after „Weiß ich nicht“, the armed „Stoppen“, the focus rescue, „Erst ansehen“ in the counter, an appeal
// filed meanwhile, the answers left ungraded; then the effects
// and handlers only a browser drives, pinned as whole statements. Pure, statistics fixtures (M5 Statistik II). Renders: -day-3.
import { readFileSync } from "node:fs";
import type { ItemFamily } from "../src/lib/concepts/concept-item-contract";
import { progressOf, ungradedIdsOf } from "../src/lib/concepts/runde-results";
import { INITIAL_RUNDE_STATE, rescueOf, rundeReducer, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import {
  RUNDE_REQUEST_TIMEOUT_MS, answerSignature, liveTextAfter, newClientAttemptId, queueGaps, requestTimeout, seenNowIds, sendClientId, showKeyOf, shownDrafts, stopArms,
} from "../src/lib/concepts/runde-sync";
import type { AttemptView, DeepGradeView, RundeItemView, RundeView, TapResponse, VerdictView } from "../src/lib/concepts/study-views";
import { ARM_CONFIRM_MS } from "../src/lib/ui/ui-timing";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// ── fixtures: a Runde of M5 Statistik II ──
const item = (id: string, family: ItemFamily, answerMode: RundeItemView["answerMode"], o: Partial<RundeItemView> = {}): RundeItemView => ({
  id, family, integrationForm: null, labelKey: null, answerMode, gradedBy: "code", confidenceMode: "guess_flag", moduleCode: "M5", moduleName: "Statistik II",
  headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const VAR = item("i-var", "reverse_cue", "line", { text: "Wie heißt der Mittelwert der quadrierten Abweichungen vom Mittelwert?" });
const SD = item("i-sd", "forward_cue", "sentence", { gradedBy: "flash", text: "Was gibt die Standardabweichung an?" });
const MED = item("i-med", "reverse_cue", "line", { intake: true, text: "Wie heißt der mittlere Wert der geordneten Stichprobe?" });
const DEEP = item("i-deep", "deep", "sheet", { gradedBy: "pro", confidenceMode: "three", depth: 2, text: "Grenze die Varianz von der Standardabweichung ab." });
const CHAIN = item("i-chain", "chain", "chain", { gradedBy: "pro", confidenceMode: "three", text: "Eine Studie vergleicht zwei Lehrmethoden.",
  chain: { stepCount: 2, step: { key: "s1", prompt: "Welche Hypothese prüft die Studie?" } } });
const RETRY = item("r-1", "retry", "sentence", { gradedBy: "flash", text: "Schreib aus dem Gedächtnis auf, was deiner Antwort eben gefehlt hat." });
const deepGrade = (mastery: number): DeepGradeView => ({ mastery, verdict: "fail", sources: [], audit: "none", cardRev: 1, pages: [4] });
const verdict = (o: Partial<VerdictView> = {}): VerdictView => ({ result: "correct", sources: [], overridable: false, ...o });
const att = (id: string, itemId: string, family: ItemFamily, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "rA", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct",
  verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family, concept: null }, gradedAt: null, seen: false, ...o,
});
const rundeA = (o: Partial<RundeView> = {}): RundeView => ({
  id: "rA", key: "2026-11-10:M5:1", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: "2026-11-10T08:00:00.000Z",
  startedAt: "2026-11-10T08:00:00.000Z", endsAt: null, predicted: null, items: [VAR, SD, MED, DEEP], queue: ["i-var", "i-sd", "i-med", "i-deep"],
  attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null, ...o,
});
const run = (s: RundeState, ...events: RundeEvent[]): RundeState => events.reduce(rundeReducer, s);
const opened = (r: RundeView = rundeA()) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r });
const answer = (s: RundeState, a: AttemptView, queue: string[]) => run(s, { type: "submit" }, { type: "answered", res: { attempt: a, queue, appended: [] } });
const APPEAL = { state: "pending" as const, source: null, cardPatched: false };

// §1 requests and client ids (P10R2-COR-08, P10R2-COR-05)
console.log("§1 requests and client ids");
{
  const asked: number[] = [];
  const SIG = { aborted: false } as AbortSignal;
  check("requestTimeout: AbortSignal.timeout(RUNDE_REQUEST_TIMEOUT_MS) where the browser has it, none where it has not (the request waits as before)",
    requestTimeout({ timeout: (ms) => { asked.push(ms); return SIG; } }) === SIG && eq(asked, [RUNDE_REQUEST_TIMEOUT_MS]) && requestTimeout({}) === undefined && requestTimeout(undefined) === undefined);
  check("…Node's AbortSignal gives a live one", requestTimeout(globalThis.AbortSignal)?.aborted === false);
  const a = { itemId: "i-var", text: "Varianz", confidence: null, guessed: false, dontKnow: false } as const;
  const sig = answerSignature(a);
  let n = 0;
  const fresh = () => `new-${++n}`;
  const kept = (other: string) => sendClientId({ id: "c-1", sig }, other, fresh);
  check("a resend keeps its client id while the answer is the same; an edited text, a guess flag, „Weiß ich nicht“ or a confidence is a new answer",
    kept(answerSignature({ ...a })) === "c-1" && kept(answerSignature({ ...a, text: "Standardabweichung" })) === "new-1" && kept(answerSignature({ ...a, guessed: true })) === "new-2"
    && kept(answerSignature({ ...a, dontKnow: true })) === "new-3" && kept(answerSignature({ ...a, confidence: "sure" })) === "new-4" && sendClientId(undefined, sig, fresh) === "new-5");
  check("…so are a list's members in another order, another chain step and another scribble",
    answerSignature({ ...a, members: ["Modus", "Median"] }) !== answerSignature({ ...a, members: ["Median", "Modus"] })
    && answerSignature({ ...a, stepId: "s1" }) !== answerSignature({ ...a, stepId: "s2" })
    && answerSignature(a, [{ image: "data:image/png;base64,AA" }]) !== answerSignature(a, [{ image: "data:image/png;base64,AB" }])
    && answerSignature(a, [{ image: "data:image/png;base64,AA" }]) === answerSignature(a, [{ image: "data:image/png;base64,AA" }]));
  const bytes = Uint8Array.from({ length: 16 }, (_, i) => i * 17);
  const getRandomValues = ((b: Uint8Array) => { b.set(bytes); return b; }) as Crypto["getRandomValues"];
  check("newClientAttemptId: randomUUID where the context has it, else a v4 id from getRandomValues (LAN http has no secure context)",
    newClientAttemptId({ randomUUID: () => "uuid-1", getRandomValues }) === "uuid-1" && newClientAttemptId({ getRandomValues }) === "00112233-4455-4677-8899-aabbccddeeff");
  const s = opened();
  check("showKeyOf: the Runde, the item and its chain step while he answers, else none (the answer clock restarts on a new key)",
    showKeyOf(s) === "rA|i-var|" && showKeyOf(INITIAL_RUNDE_STATE) === null && showKeyOf(run(s, { type: "submit" })) === null
    && showKeyOf(opened(rundeA({ items: [CHAIN], queue: ["i-chain"] }))) === "rA|i-chain|s1");
}

// §2 a reply naming an item the Runde has no view of (P10R2-COR-03)
console.log("§2 a reply naming an item the Runde has no view of");
{
  const s = opened(rundeA({ items: [VAR, SD], queue: ["i-var", "i-sd"] }));
  // „seen“ resent after a lost reply: the first send appended the RETRY, the replay answers its queue but appends nothing
  const replay: TapResponse = { attempt: att("d-1", "i-old", "deep", { deep: deepGrade(30), seen: true }), queue: ["i-var", "r-1", "i-sd"], appended: [], rundeId: "rA" };
  check("queueGaps: a queue naming an item with no view → the hook reads the Runde anew; an appended view, known items or nothing → no",
    queueGaps(s.runde, replay.queue, replay.appended) && !queueGaps(s.runde, replay.queue, [RETRY]) && !queueGaps(s.runde, ["i-sd", "i-var"], [])
    && !queueGaps(null, ["r-1"], []) && !queueGaps(s.runde, null, []));
  const tapped = run(s, { type: "tapped", res: replay });
  const varRight = att("a-v", "i-var", "reverse_cue", { verdict: verdict() });
  const read = run(tapped, { type: "polled", runde: rundeA({ items: [VAR, SD, RETRY], queue: ["i-var", "r-1", "i-sd"] }) });
  check("…read anew and applied as a poll, the RETRY is served next (never skipped)", run(answer(read, varRight, ["r-1", "i-sd"]), { type: "next" }).cursor === "r-1");
  check("…counter-case: from the reply alone it would be skipped", run(answer(tapped, varRight, ["r-1", "i-sd"]), { type: "next" }).cursor === "i-sd");
}

// §3 what counts as seen, the live region, the drafts after „Weiß ich nicht“, the armed stop
console.log("§3 seen, live text, drafts, the stop");
{
  const dk = att("d-dk", "i-deep", "deep", { gradedBy: "deep", countsAs: "miss", dontKnow: true, deep: deepGrade(0) });
  const inVerdict = answer(opened(rundeA({ queue: ["i-deep", "i-var"] })), dk, ["i-var"]);
  check("seenNowIds: a graded deep result in the verdict (a deep „Weiß ich nicht“) counts as seen; inert, seen or pending: none (P10R2-RT-01)",
    inVerdict.phase === "verdict" && eq(seenNowIds(inVerdict, true), ["d-dk"]) && eq(seenNowIds(inVerdict, false), [])
    && eq(seenNowIds(answer(opened(rundeA({ queue: ["i-deep", "i-var"] })), { ...dk, seen: true }, ["i-var"]), true), [])
    && eq(seenNowIds(answer(opened(rundeA({ queue: ["i-deep", "i-var"] })), { ...dk, state: "pending", deep: null }, ["i-var"]), true), []));
  const weak = att("d-weak", "i-deep", "deep", { gradedBy: "deep", countsAs: "miss", deep: deepGrade(30) });
  const strong = att("d-strong", "i-x", "deep", { gradedBy: "deep", deep: deepGrade(90) });
  const third = att("d-third", "i-y", "deep", { gradedBy: "deep", deep: deepGrade(95) });
  const ended = run(opened(rundeA({ attempts: [weak, strong, third] })), { type: "ended", runde: rundeA({ queue: [], attempts: [weak, strong, third] }) });
  check("…and the two weakest the ended summary shows open", eq(seenNowIds(ended, true).sort(), ["d-strong", "d-weak"]) && eq(seenNowIds(ended, false), []));
  check("liveTextAfter: a new line replaces; the same line again gets a no-break space (and back), so it is spoken twice; nothing new keeps the text (P10R2-UI-11)",
    liveTextAfter("", "M5 · Kurzfrage: bestätigt") === "M5 · Kurzfrage: bestätigt" && liveTextAfter("M5 · Kurzfrage: bestätigt", "M5 · Kurzfrage: bestätigt") === "M5 · Kurzfrage: bestätigt "
    && liveTextAfter("M5 · Kurzfrage: bestätigt ", "M5 · Kurzfrage: bestätigt") === "M5 · Kurzfrage: bestätigt" && liveTextAfter("x", "") === "x");
  const typed = { itemId: "i-var", draft: { text: "Varianz" } };
  const sDk = answer(opened(), att("a-dk", "i-var", "reverse_cue", { dontKnow: true, countsAs: "miss", verdict: verdict({ result: "dont_know" }) }), ["i-sd"]);
  check("drafts after „Weiß ich nicht“: what he typed never shows above „So steht es auf der Folie:“; an answer he gave does (P10R2-COR-02)",
    !("i-var" in shownDrafts({}, typed, sDk)) && shownDrafts({}, typed, answer(opened(), att("a-v", "i-var", "reverse_cue", { verdict: verdict() }), ["i-sd"]))["i-var"]?.text === "Varianz");
  const at = 1_000_000;
  check("stopArms: a first press arms; the same lecture's within ARM_CONFIRM_MS sends; a lapsed arm or another lecture arms anew (P10R2-SEC-01)",
    stopArms(null, "L1", at) && !stopArms({ lectureId: "L1", at }, "L1", at + ARM_CONFIRM_MS - 1) && stopArms({ lectureId: "L1", at }, "L1", at + ARM_CONFIRM_MS)
    && stopArms({ lectureId: "L1", at }, "L2", at + 1));
}

// §4 the Runde's state: the focus rescue, „Erst ansehen“, an appeal filed meanwhile
console.log("§4 rescue, studied, appeals");
{
  check("rescueOf: a lost focus goes to „Weiter“ under a verdict, else the root; idle or kept: nowhere (P10R2-RT-05)",
    rescueOf("verdict", true, "next") === "next" && rescueOf("answering", true, "field") === "root" && rescueOf("summary", true, "root") === "root"
    && rescueOf("sent", true, "root") === "root" && rescueOf("idle", true, null) === null && rescueOf("verdict", false, "next") === null);
  const s = opened(rundeA({ items: [MED, VAR, SD], queue: ["i-med", "i-var", "i-sd"] }));
  const studied = run(s, { type: "submit" }, { type: "studied", res: { attempt: att("st-1", "i-med", "reverse_cue", { state: "void", verdict: verdict({ result: "dont_know" }) }), queue: ["i-var", "i-sd", "i-med"], appended: [] } });
  const next = run(studied, { type: "next" });
  check("„Erst ansehen“: the item looked at counts as passed — the next item reads „2 von 3“ with „+1 nochmal“ (it comes back) (P10R2-UI-09)",
    eq(progressOf(s), { i: 1, n: 3, again: 0 }) && eq(studied.studied, ["i-med"]) && next.cursor === "i-var" && eq(progressOf(next), { i: 2, n: 3, again: 1 }), JSON.stringify(progressOf(next)));
  check("…a pause forgets it with the Runde's other client state", eq(run(next, { type: "pause" }).studied, []));
  const old = att("a-old", "i-deep", "deep", { deep: deepGrade(30), appealAllowed: true });
  const editing = run(opened(), { type: "openTrust", form: { kind: "appeal", itemId: "i-deep", attemptId: "a-old" } });
  const filed = { ...old, appealAllowed: false, appeal: APPEAL };
  check("an appeal that is filed (his first one read back after a 409, or polled) closes its editor: landed and polled alike (P10R2-COR-05)",
    run(editing, { type: "landed", attempts: [filed] }).trust === null && run(editing, { type: "polled", runde: rundeA({ attempts: [{ ...filed, rundeId: "rA" }] }) }).trust === null
    && run(editing, { type: "landed", attempts: [old] }).trust?.kind === "appeal" && run(editing, { type: "landed", attempts: [{ ...filed, id: "a-other" }] }).trust?.kind === "appeal");
}

// §5 answers left ungraded (P10R2-COR-04); the deep card's body went with D6 ([owner, 2026-10-23]: the result shows the PDF)
console.log("§5 ungraded");
{
  const u = (id: string, itemId: string, family: ItemFamily) => att(id, itemId, family, { state: "ungraded", countsAs: "none", regradable: true });
  check("ungradedIdsOf: a requeued quick item's two answers are two; a chain's steps once, its latest",
    eq(ungradedIdsOf({ attempts: [u("u-1", "i-sd", "forward_cue"), u("u-2", "i-sd", "forward_cue"), u("c-1", "i-chain", "chain"), u("c-2", "i-chain", "chain"), u("u-3", "i-deep", "deep")] }),
      ["u-1", "u-2", "c-2", "u-3"]));
}

// §6 what only a browser drives, pinned as whole statements (P10R2-RT-01, -RT-05; the decisions are tabled above)
console.log("§6 whole statements");
{
  const squash = (t: string) => t.replace(/\s+/g, " ");
  const has = (file: string, block: string) => squash(src(file)).includes(squash(block));
  const RUNDE = "src/hooks/useConceptRunde.ts";
  check("useConceptRunde: once shouldEnd holds, the Runde ends on the server", has(RUNDE, `const endNow = active && shouldEnd(state);
    useEffect(() => { if (endNow) void end(); }, [endNow, end]);`));
  check("useConceptRunde: the results seenNowIds names are marked seen, each once", has(RUNDE, `const seenNow = seenNowIds(state, active).join(",");
    useEffect(() => { if (seenNow) for (const id of seenNow.split(",")) void markSeen(id); }, [seenNow, markSeen]);`));
  check("useConceptRunde: a failed „seen“ waits one retry that goes while its result stays open; never two at once", has(RUNDE, `const send = async (retried: boolean): Promise<void> => {
      if (seenPostedRef.current.has(attemptId)) return;
      const waiting = seenRetryRef.current.get(attemptId);
      if (waiting !== undefined) clearTimeout(waiting);
      seenRetryRef.current.delete(attemptId);
      seenPostedRef.current.add(attemptId);
      const r = await tap(attemptId, { action: "seen" });
      if (r.ok) return;
      seenPostedRef.current.delete(attemptId); // the next opening tries again
      if (!seenRetries(r.status, retried)) return;
      seenRetryRef.current.set(attemptId, setTimeout(() => {
        seenRetryRef.current.delete(attemptId);
        if (activeRef.current && seenStillOpen(stateRef.current, openResultRef.current, attemptId)) void send(true);
      }, SEEN_RETRY_MS));
    };
    await send(false);`));
  check("useConceptRunde: the waiting retry never outlives the desk", has(RUNDE, `useEffect(() => {
    const retries = seenRetryRef.current;
    return () => { for (const t of retries.values()) clearTimeout(t); retries.clear(); };
  }, []);`));
  check("useConceptRunde: a reply naming an item with no view reads the Runde anew — answer, tap, report (P10R2-COR-03)",
    has(RUNDE, "if (queueGaps(s.runde, r.body.queue, r.body.appended)) void refetch(rundeId);")
    && has(RUNDE, "if (on && r.body.rundeId === on.id && queueGaps(on, r.body.queue, r.body.appended)) void refetch(on.id);")
    && has(RUNDE, "if (on && queueGaps(on, r.body.queue, [])) void refetch(on.id);")
    && has(RUNDE, `const sent = epochRef.current;
    const r = await readRunde(rundeId);
    if (r.ok && acceptPoll(sent, epochRef.current, inFlightRef.current)) dispatch({ type: "polled", runde: r.body });`));
  check("useConceptRunde: an id per answer, kept only for the same answer; a 409 appeal reads the answer back (P10R2-COR-05)",
    has(RUNDE, `const sig = answerSignature(answer, sketches);
    const clientAttemptId = sendClientId(clientIdsRef.current.get(idKey), sig, () => newClientAttemptId(globalThis.crypto));
    clientIdsRef.current.set(idKey, { id: clientAttemptId, sig });`)
    && has(RUNDE, `const view = r.status === 409 ? await readAttempt(attemptId) : null;
    if (view) dispatch({ type: "landed", attempts: [view] });
    if (view?.appeal) return;`));
  const RC = "src/components/concepts/ConceptRunde.tsx";
  check("ConceptRunde: the rescue on every render goes where rescueOf says", has(RC, `useEffect(() => {
    const root = rootRef.current;
    const to = root ? rescueOf(phase, focusLost(root), target) : null;
    if (to === "next" && nextRef.current) nextRef.current.focus({ preventScroll: true });
    else if (to) root?.focus({ preventScroll: true });
  });`));
  check("ConceptRunde: only a focus inside the open form stays; the summary's heading takes it; a locked field is no text field for the keys (P10R2-UI-10, -UI-11)",
    has(RC, "if (formOpen && document.activeElement?.closest(TRUST_FORM_SELECTOR)) return;")
    && has(RC, `if (phase === "summary") {
      // „Runde fertig“ is read out: its heading takes the focus (inside the root, so Enter stays swallowed) — once: a form
      // he closes further down leaves the focus on its trigger, so he keeps his place in the list.
      if (doneSaid.current && document.activeElement !== root && root.contains(document.activeElement)) return;
      doneSaid.current = true;
      (root.querySelector<HTMLElement>("[data-runde-heading]") ?? root).focus({ preventScroll: true });
      return;
    }`)
    && has(RC, "const typable = (el: EventTarget | null): boolean => isTextField(el) && !(el as HTMLInputElement).readOnly;") && has(RC, "inText: typable(t),"));
  check("ConceptRunde: the header pill's section is this Runde's; closing it closes the result open in it; a RETRY's parent opens only by his tap (P10R2-UI-04, -UI-02)",
    has(RC, "const resultsShown = results.length > 0 && ((!!runde && resultsOpenFor === runde.id) || results.some((v) => v.id === openResultId));")
    && has(RC, `const toggleResults = () => {
    if (!resultsShown) { setResultsOpenFor(runde?.id ?? null); return; }
    setResultsOpenFor(null);
    if (openResultId && results.some((v) => v.id === openResultId)) controls.openResult(null);
  };`) && has(RC, "open={parentOpenFor === item.id} onToggle={() => setParentOpenFor((o) => (o === item.id ? null : item.id))}"));
  check("ConceptDesk: leaving a Runde goes to its own row (leftRundeTarget, VIS14-4: -procedure-14), a focus lost on the day by deskFocusTarget (tables: -day-3)",
    has("src/components/concepts/ConceptDesk.tsx", `useEffect(() => {
    const left = wasOnScreen.current && !onScreen;
    wasOnScreen.current = onScreen;
    if (onScreen) leftKey.current = shownKey;
    const desk = deskRef.current, last = lastFocus.current;
    if (onScreen || !desk || (!left && (!last || last.el.isConnected || document.activeElement !== document.body))) return;
    lastFocus.current = null;
    (left ? leftRundeTarget(leftKey.current, desk, headingRef.current) : deskFocusTarget(last ? last.lost : LEAD, desk, headingRef.current))?.focus();
  });`));
  check("useConceptDesk: Escape during a check is swallowed — it never closes the assessment the Runde hides (P10R2-COR-07); an armed „Weiß ich nicht“ disarms first (VIS14-3)",
    has("src/hooks/useConceptDesk.ts", `if (rundeState.phase !== "idle") {
        if (rundeState.runde?.mode === "mock") return false;
        if (rundeState.armedDontKnow) rundeControls.disarm();
        else if (rundeState.phase !== "checking") rundeControls.pause();
        return true;
      }`));
  check("useConceptQueue: „Stoppen“ sends on the armed second press only; the arm lapses after ARM_CONFIRM_MS (P10R2-SEC-01)", has("src/hooks/useConceptQueue.ts", `const stop = useCallback((lectureId: string) => {
    if (!activeRef.current) return;
    const now = Date.now();
    if (stopArms(armRef.current, lectureId, now)) { armRef.current = { lectureId, at: now }; setStopArmedId(lectureId); return; }
    armRef.current = null;
    setStopArmedId(null);
    void control("stop", lectureId);
  }, [control]);`) && has("src/hooks/useConceptQueue.ts", "const id = window.setTimeout(() => { armRef.current = null; setStopArmedId(null); }, ARM_CONFIRM_MS);"));
  check("useConceptPending: a repeated landing line is spoken again (liveTextAfter)", has("src/hooks/useConceptPending.ts", "if (notes.live) setLiveText((prev) => liveTextAfter(prev, notes.live));"));
  check("ConceptTrust: no draft is dropped before its POST answered (P10R2-COR-06)", !src("src/components/concepts/ConceptTrust.tsx").includes("drafts.delete(draftKey)"));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptui (round 2): all checks passed");
