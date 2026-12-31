// @suite conceptui
// Konzept-Lernen team engine — what the desk's hooks send and ConceptDesk's engine branch: answer bodies, text pins on the
// paths only a browser drives (polls, timers, listeners), the ladder and team markup (book §6.2, §6.6 item 1, §6.9), and the
// ladder desk byte for byte as a190c7e rendered it.
/*
 * Submit, study and end need a loaded Runde: their bodies are pinned through runde-state ›
 * attemptBody and the Runde route's own parser, their URLs as text. ConceptDesk renders as
 * DashboardClient mounts it (tests/concept-ui-hooks-harness.ts). Statistics fixtures only.
 * §6 answer bodies · §7 text pins · §8 ConceptDesk · §9 the ladder desk = a190c7e.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { composeAnswer } from "../src/lib/concepts/answer-compose";
import { attemptRequestOf } from "../src/lib/concepts/concept-attempt-requests";
import { INITIAL_RUNDE_STATE, attemptBody, rundeReducer, type RundeState } from "../src/lib/concepts/runde-state";
import type { ConceptDayView, RundeSummary } from "../src/lib/concepts/study-views";
import type { ConceptDeckData } from "../src/lib/concepts/concept-contract";
import type { ConceptDeskProps } from "../src/components/concepts/ConceptDesk";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { DAY, QUESTION, RUNDE, dayView, eq, installFetch, ladderDeck, params, plain, renderDesk, rundeRow, show, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  installFetch();
  // §6 answer bodies (what submit sends: runde-state › attemptBody over the answer, as the Runde route parses it)
  console.log("§6 answer bodies");
  {
    const quick = attemptBody({ itemId: "I5", text: "Varianz", confidence: null, guessed: true, dontKnow: false }, { clientAttemptId: "c-1", answerMs: 4200.4 });
    check("a quick answer: {action:\"attempt\", the answer, clientAttemptId, answerMs} — nothing undefined in it",
      eq(quick, { action: "attempt", itemId: "I5", clientAttemptId: "c-1", text: "Varianz", confidence: null, guessed: true, dontKnow: false, answerMs: 4200 })
      && !("sketches" in quick) && !("stepId" in quick), show(quick));
    const parsed = attemptRequestOf(quick);
    check("…which the Runde route parses back unchanged", !!parsed && parsed.itemId === "I5" && parsed.text === "Varianz" && parsed.clientAttemptId === "c-1" && parsed.answerMs === 4200 && parsed.guessed, show(parsed));
    const chain = attemptBody({ itemId: "I4", stepId: "s2", text: "Die Standardabweichung ist die Wurzel der Varianz.", confidence: "sure", guessed: false, dontKnow: false },
      { clientAttemptId: "c-2", answerMs: 31_000 });
    check("a chain step carries its stepId", chain.stepId === "s2" && attemptRequestOf(chain)?.stepId === "s2", show(chain));
    const PNG = "data:image/png;base64,iVBORw0KGgo=";
    const c1 = composeAnswer("I3", "Der Median ist robust gegen Ausreißer.", PNG, true);
    const sheet = attemptBody({ itemId: "I3", text: c1.text, confidence: "unsure", guessed: false, dontKnow: false },
      { clientAttemptId: "c-3", answerMs: 90_000, sketches: c1.sketches.map(({ label, image }) => ({ label, image })) });
    check("a sheet answer: the composed text points at its scribble, which travels as {label, image}",
      sheet.text?.includes("Skizze 1") === true && eq(sheet.sketches, [{ label: "Skizze 1", image: PNG }]) && eq(attemptRequestOf(sheet)?.sketches, [{ label: "Skizze 1", image: PNG }]), show(sheet));
    const gaveUp = attemptBody({ itemId: "I5", confidence: null, guessed: false, dontKnow: true }, { clientAttemptId: "c-4", answerMs: Number.NaN });
    check("„Weiß ich nicht“: no text, dontKnow, an unknown time sent as 0", gaveUp.dontKnow && !("text" in gaveUp) && gaveUp.answerMs === 0 && !!attemptRequestOf(gaveUp), show(gaveUp));
  }

  // §7 text pins (the paths a browser drives: polls, timers, listeners)
  console.log("§7 text pins");
  {
    const root = process.cwd();
    const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");
    const HOOKS = ["src/hooks/useConceptDesk.ts", "src/hooks/useConceptRunde.ts", "src/hooks/useConceptPending.ts", "src/hooks/useConceptQueue.ts"];
    const src = Object.fromEntries(HOOKS.map((p) => [p, read(p)]));
    const count = (s: string, needle: string) => s.split(needle).length - 1;
    /** Every setTimeout / setInterval call's delay argument as written. */
    const delays = (file: string): string[] => {
      const sf = ts.createSourceFile(file, src[file], ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
      const out: string[] = [];
      const visit = (n: ts.Node): void => {
        if (ts.isCallExpression(n)) {
          const callee = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : ts.isIdentifier(n.expression) ? n.expression.text : "";
          if ((callee === "setTimeout" || callee === "setInterval") && n.arguments[1]) out.push(n.arguments[1].getText(sf));
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
      return out;
    };
    for (const p of HOOKS) {
      check(`${p}: no keydown listener and no tracking route (P13)`, !src[p].includes('addEventListener("keydown"') && !src[p].includes("/api/concepts/tracking"));
      check(`${p}: header "// concepts · …" and its result type`, src[p].split("\n")[1].startsWith("// concepts · ")
        && (p.endsWith("useConceptPending.ts") || new RegExp(`export type Use\\w+Result = ReturnType<typeof use\\w+>;`).test(src[p])));
      check(`${p}: client-safe imports only (never @/lib/db or src/lib/prompts)`, !src[p].includes("@/lib/db") && !src[p].includes("@/lib/prompts"));
    }
    const runde = src["src/hooks/useConceptRunde.ts"], pending = src["src/hooks/useConceptPending.ts"], queue = src["src/hooks/useConceptQueue.ts"], desk = src["src/hooks/useConceptDesk.ts"];
    check("visibilitychange: one listener each in useConceptRunde (answer time) and useConceptPending (the Runde poll), none in useConceptQueue, useConceptDesk's own focus refetch only",
      count(runde, 'addEventListener("visibilitychange"') === 1 && count(pending, 'addEventListener("visibilitychange"') === 1
      && !queue.includes("visibilitychange") && count(desk, 'addEventListener("visibilitychange"') === 1);
    const numeric = (d: string) => /^[\d_.]+$/.test(d.trim());
    check("useConceptRunde: no numeric delay — a failed „seen“'s one retry at SEEN_RETRY_MS, the auto-advance's one timer at runde-sync › advanceAfterOf, and ARM_CONFIRM_MS",
      eq(delays("src/hooks/useConceptRunde.ts"), ["SEEN_RETRY_MS", "advanceAfter", "ARM_CONFIRM_MS"]) && runde.includes("const advanceAfter = advanceAfterOf(state, active);"), show(delays("src/hooks/useConceptRunde.ts")));
    check("useConceptPending: the Runde poll at pendingPollMs(unchanged ms), the result poll at POLL_RESULTS_MS, the ended summary's read after a landing at SUMMARY_RECOUNT_MS, nothing numeric",
      eq(delays("src/hooks/useConceptPending.ts"), ["pendingPollMs(Date.now() - changedAt)", "POLL_RESULTS_MS", "POLL_RESULTS_MS", "SUMMARY_RECOUNT_MS", "SUMMARY_RECOUNT_MS"]), show(delays("src/hooks/useConceptPending.ts")));
    check("useConceptQueue: queuePollMs(unchanged ms), and the armed „Stoppen“ lapsing after ARM_CONFIRM_MS (R2-SEC-01)",
      eq(delays("src/hooks/useConceptQueue.ts"), ["queuePollMs(Date.now() - changedAt)", "ARM_CONFIRM_MS"]), show(delays("src/hooks/useConceptQueue.ts")));
    check("useConceptDesk: the day poll every POLL_DAY_MS, the page's deck given up after LATER_DECK_WAIT_MS; the one literal is today's coalesced refetch (0 ms, a next tick)",
      eq(delays("src/hooks/useConceptDesk.ts"), ["0", "LATER_DECK_WAIT_MS", "POLL_DAY_MS"]) && delays("src/hooks/useConceptDesk.ts").filter(numeric).length === 1, show(delays("src/hooks/useConceptDesk.ts")));
    check("every poll applies a reply only through acceptPoll, and never sends beside a POST or from a hidden page",
      count(pending, "acceptPoll(sent, epochRef.current, inFlightRef.current)") === 3 && count(queue, "acceptPoll(sent, epochRef.current, inFlightRef.current)") === 2
      && pending.includes("if (inFlightRef.current > 0) { schedule(); return; }") && count(pending, 'document.visibilityState === "visible" && inFlightRef.current === 0') === 2
      && queue.includes('document.visibilityState === "visible" && inFlightRef.current === 0'));
    check("the result poll asks for runde-sync › pollIdsOf, the Runde poll waits on awaited(state), landings go through landedOf and landingNotes",
      pending.includes("pollIdsOf(state, day?.pendingIds ?? null, active)") && pending.includes("awaited(state).length > 0") && count(pending, "landedOf(") >= 2
      && pending.includes("beforeOf(views, idsKey.split(\",\"), attempts)") && pending.includes('landingNotes(landed, activeTabRef.current === "dashboard", de)')
      && pending.includes("refreshBalance();"));
    check("useConceptRunde: the Runde's POSTs by URL — the answer body is attemptBody(answer, …), study and end by action",
      runde.includes("const rundeUrl = (rundeId: string) => `/api/concepts/runde/${encodeURIComponent(rundeId)}`;")
      && runde.includes("post<AttemptResponse>(rundeUrl(rundeId), attemptBody(answer, { clientAttemptId, answerMs, sketches }), epochRef, inFlightRef)")
      && runde.includes('post<AttemptResponse>(rundeUrl(rundeId), { action: "study", itemId }, epochRef, inFlightRef)')
      && runde.includes('post<RundeView>(rundeUrl(rundeId), { action: "end" }, epochRef, inFlightRef)'));
    check("useConceptRunde: a client attempt id per Runde, item, chain step and answer until the server has it (runde-sync › newClientAttemptId, › sendClientId)",
      runde.includes("sendClientId(clientIdsRef.current.get(idKey), sig, () => newClientAttemptId(globalThis.crypto))") && runde.includes("const idKey = clientIdKey(rundeId, item.id, answer.stepId);")
      && runde.includes("if (!keepsClientId(r.status)) clientIdsRef.current.delete(idKey);") && count(runde, "clientIdsRef.current.delete(idKey)") === 2
      && runde.includes("clientIdsRef.current.clear();"));
    check("useConceptRunde: sheet answers composed from the answer maps within the image caps; sheet and chain drafts cleared once accepted",
      runde.includes("composeAnswer(item.id,") && runde.includes("if (!imagesFit(images)) {")
      && runde.includes("clearConceptAnswers([item.id])") && runde.includes("restoreDrafts(runde.items.filter((i) => i.answerMode === \"sheet\" || i.answerMode === \"chain\")"));
    check("useConceptRunde: the Runde ends on the server once shouldEnd(state) holds; replies go through refusalOf / openRefusalOf; every request has its timeout",
      runde.includes("const endNow = active && shouldEnd(state);") && runde.includes("refusalOf(r.status, r.error)") && runde.includes("openRefusalOf(r.status, r.error)")
      && count(runde, "signal: timeout()") === 3 && runde.includes("const timeout = (): AbortSignal | undefined => requestTimeout(globalThis.AbortSignal);")
      && count(pending, "signal: requestTimeout(globalThis.AbortSignal)") === 3 && count(queue, "signal: requestTimeout(globalThis.AbortSignal)") === 2);
  }

  // §7b the wiring around runde-sync's decisions (the decisions themselves: tests/test-concept-ui-3.ts)
  console.log("§7b wiring");
  {
    const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
    const runde = read("src/hooks/useConceptRunde.ts"), queue = read("src/hooks/useConceptQueue.ts"), desk = read("src/hooks/useConceptDesk.ts");
    check("useConceptRunde: refusalOf's follow-ups are wired (the day, the deck, the reload, the item toast); end() never posts twice",
      runde.includes('if (then === "gone") { rundeGone(); return; }') && runde.includes('if (then === "deck") void fetchDeck();')
      && runde.includes('else if (then === "reload") void reload(rundeId);') && runde.includes('else if (then === "item_toast") addToast(')
      && runde.includes("if (endingRef.current?.rundeId === rundeId) return endingRef.current.done;"));
    check("useConceptRunde: the answer clock stops off the dashboard tab (an effect on activeTab) as while the page is hidden",
      runde.includes("if (onScreen) clockRef.current = clockSeen(clockRef.current, clockHidden(document.visibilityState, activeTab), Date.now());")
      && runde.includes("clockRef.current = clockSeen(clockRef.current, clockHidden(document.visibilityState, activeTabRef.current), Date.now());"));
    check("useConceptRunde: the results in front of him are marked seen (runde-sync › seenNowIds); a quick answer stays above its verdict (shownDrafts)",
      runde.includes('const seenNow = seenNowIds(state, active).join(",");') && runde.includes("if (seenNow) for (const id of seenNow.split(\",\")) void markSeen(id);")
      && runde.includes("const shown = useMemo(() => shownDrafts(drafts, answered, state), [drafts, answered, state]);"));
    check("VIS-2: a failed „seen“ waits one retry (runde-sync › seenRetries) that goes only while its result stays open (› seenStillOpen); an opening drops it, so does the unmount",
      runde.includes("if (!seenRetries(r.status, retried)) return;") && runde.includes("if (activeRef.current && seenStillOpen(stateRef.current, openResultRef.current, attemptId)) void send(true);")
      && runde.includes("if (waiting !== undefined) clearTimeout(waiting);") && runde.includes("if (seenPostedRef.current.has(attemptId)) return;")
      && runde.includes("for (const t of retries.values()) clearTimeout(t);"));
    check("useConceptRunde: closing a result takes its open appeal editor along",
      runde.includes('if (t?.kind === "appeal" && closing && closing !== attemptId && t.attemptId === closing) dispatch({ type: "closeTrust" });'));
    check("the queue and the day poll only while a build moves by itself (runde-sync › buildMoves); a control refetches the deck once",
      queue.includes("day.building.filter(buildMoves)") && desk.includes("day.building.some(buildMoves)") && queue.includes("if (!show(view.lectures)) void fetchDeck();"));
    check("useConceptQueue: „Gestoppt — nichts gespeichert.“ only for a lecture in `removed`, a neutral „Gestoppt.“ for one that left the list otherwise",
      queue.includes('if (action === "stop" && view.removed.includes(lectureId)) {') && queue.includes('addToast("success", de ? "Gestoppt." : "Stopped.");'));
  }

  // §8 ConceptDesk: ladder vs team
  console.log("§8 ConceptDesk");
  {
    const TEAM_RAIL = '<div class="w-full xl:w-[288px] shrink-0 flex flex-col gap-4 empty:hidden">';
    const ladder = plain(renderDesk(params({ initialConceptDeck: ladderDeck() }), (b) => ({ ...b, answeredIds: ["Q1"] })));
    check("ladder: today's desk — the grade bar „Bewerten (1 beantwortet)“, the round, the rail", ladder.includes("Bewerten (1 beantwortet)") && ladder.includes("1 Frage heute")
      && ladder.includes("Material hinzufügen") && ladder.includes("Bestehensquote · 30 Tage") && ladder.includes("wird bewertet"), ladder);
    check("ladder: nothing of the team desk (no „von … Min“, no Runde, no day plan)", !/ von \d+ Min/.test(ladder) && !ladder.includes("Runde starten") && !ladder.includes("noch 2 Runden"));

    const html = renderDesk(params({ initialConceptDeck: teamDeck() }));
    const teamText = plain(html);
    // [owner, 2026-12-02] the study day's date stands above the heading, where the engine's name stood
    check("team: the day's date, the header „Heute“ (no greeting, no name) and the subline „25 von 120 Min · noch 2 Runden“ (the done Runde not counted)",
      teamText.includes("Dienstag, 10. November Heute 25 von 120 Min · noch 2 Runden") && !teamText.includes("Konzept-Lernen Heute"), teamText.slice(0, 200));
    // [owner, 2026-11-26] the team desk's rail has no „Material hinzufügen“ (upload is the sidebar's) and no pass rate;
    // with no reading and no calibration it is an empty column that collapses (empty:hidden)
    check("team: the day plan and its own rail — no upload card, no pass rate (the bundle has one) — no ladder grade bar, no Runde on screen",
      !teamText.includes("Bewerten (") && html.includes(TEAM_RAIL) && !teamText.includes("Material hinzufügen") && !teamText.includes("Bestehensquote")
      && !html.includes('aria-label="Runde STAT2"') && !html.includes("hidden xl:block w-[288px]"));
    const sub = (over: Partial<ConceptDayView>, language = "german") => plain(renderDesk(params({ language, initialConceptDeck: teamDeck(dayView(over)) })));
    const one = sub({ runden: [rundeRow({ state: "done" }), rundeRow({ key: `3|Statistik II#3@${DAY}` })] });
    check("team: one Runde left → „noch 1 Runde“", one.includes("25 von 120 Min · noch 1 Runde") && !one.includes("1 Runden"));
    check("team, English: „25 of 120 min · 2 rounds left“", sub({}, "english").includes("25 of 120 min · 2 rounds left"));
    const off = { runden: [] as RundeSummary[], budgetMin: 0, plannedMin: 0, doneMin: 0, studyDay: false };
    const sunday = sub({ ...off, day: "2026-11-15", offReason: "weekday" });
    check("off day by weekday: „Heute ist frei — Sonntag.“ (the study date's weekday), no subline", sunday.includes("Heute ist frei — Sonntag.") && !sunday.includes("Min · noch"), sunday.slice(0, 160));
    check("off day by weekday, English: „Day off — Sunday.“", sub({ ...off, day: "2026-11-15", offReason: "weekday" }, "english").includes("Day off — Sunday."));
    check("exam day: „Klausurtag — heute wird nichts abgefragt.“", sub({ ...off, offReason: "exam" }).includes("Klausurtag — heute wird nichts abgefragt."));
    check("exam day, English: „Exam day — nothing is asked today.“", sub({ ...off, offReason: "exam" }, "english").includes("Exam day — nothing is asked today."));
    check("sick and a day taken off: „Heute frei genommen.“", sub({ ...off, offReason: "sick" }).includes("Heute frei genommen.") && sub({ ...off, offReason: "off" }).includes("Heute frei genommen.")
      && sub({ ...off, offReason: "off" }, "english").includes("You took today off."));
    const done = { doneMin: 120, runden: [rundeRow({ state: "done", rundeId: "R0" })] };
    check("budget reached and no Runde left: „Für heute geschafft — 120 Min.“", sub(done).includes("Für heute geschafft — 120 Min.") && !sub(done).includes("Min · noch"));
    check("…English: „Done for today — 120 min.“", sub(done, "english").includes("Done for today — 120 min."));
    check("budget reached but a Runde left: still the subline („130 von 120 Min · noch 1 Runde“)",
      sub({ doneMin: 130, runden: [rundeRow({ state: "done" }), rundeRow()] }).includes("130 von 120 Min · noch 1 Runde"));
    check("all Runden done below the budget: „Für heute geschafft — 60 Min.“ (R2-UI-05), never „noch 0 Runden“",
      sub({ doneMin: 60, runden: [rundeRow({ state: "done" })] }).includes("Für heute geschafft — 60 Min.") && !sub({ doneMin: 60, runden: [rundeRow({ state: "done" })] }).includes("noch 0"));

    const onScreen: RundeState = rundeReducer(rundeReducer(INITIAL_RUNDE_STATE, { type: "load" }), { type: "loaded", runde: RUNDE });
    const live = renderDesk(params({ initialConceptDeck: teamDeck() }), (b) => ({ ...b, runde: { ...b.runde, state: onScreen } }));
    const liveText = plain(live);
    check("a Runde on screen: ConceptRunde (its region „Runde STAT2“) with the rail hidden below xl; no day plan, no desk rail",
      onScreen.phase === "answering" && live.includes('aria-label="Runde STAT2"') && live.includes("hidden xl:block w-[288px] shrink-0")
      && !live.includes(TEAM_RAIL) && !liveText.includes("Runde starten"), liveText.slice(0, 240));
    check("…the header stays the day's", liveText.includes("25 von 120 Min · noch 2 Runden"));
    const waiting = plain(renderDesk(params({ initialConceptDeck: teamDeck(null) })));
    check("engine team without a day view yet: „Einen Moment…“", waiting.includes("Einen Moment…") && !waiting.includes("Bewerten ("), waiting.slice(0, 160));
  }

  // §9 the ladder desk, byte for byte (P10 review, RT-01): engine "ladder" renders exactly what a190c7e's ConceptDesk.tsx
  // rendered for the same bundle — the oracle is that file's render (`git show a190c7e:src/components/concepts/ConceptDesk.tsx`,
  // rendered beside today's with these bundles), kept as the first 16 hex of its sha256. A change here is a ladder change.
  // The one ladder change since a190c7e ([owner, 2026-11-01] „generell kein hallo“): the heading names the day, not him —
  // „Heute“ / „Today“ where a190c7e greeted „Hallo, Ada“ / „Hello, Ada“. The render is mapped back before it is hashed, so
  // every other byte still has to equal a190c7e's.
  console.log("§9 the ladder desk = a190c7e");
  {
    const noop = () => {};
    // the answer widget's tools as QuizTaskCard reads them (an open question renders one)
    const TOOLS = {
      symbolCategories: [], symbolCategory: null, chooseSymbolCategory: noop,
      symbolBarDefaultOpen: false, symbolBarOpenByTask: {}, setSymbolOpenForTask: noop, chemRecents: [], chemEnabled: false, blockAnswerPaste: noop,
      revertGuardRef: { current: null }, lastChemFixRef: { current: null }, rememberFormula: noop,
    } as unknown as Partial<Parameters<typeof params>[0]>;
    const A190: [string, string, ConceptDeckData | null, string, ((b: ConceptDeskBundle) => ConceptDeskBundle)?, Partial<ConceptDeskProps>?][] = [
      ["2243a98655355239", "default", ladderDeck(), "german"],
      ["4e18da6b44235edf", "an answer in", ladderDeck(), "german", (b) => ({ ...b, answeredIds: ["Q1"] })],
      ["800865250f85fb76", "English", ladderDeck(), "english"],
      ["2581799defd79eaa", "no deck yet", null, "german"],
      ["462cd62c45c42fdf", "the deck failed", null, "german", (b) => ({ ...b, deckFailed: true })],
      ["13488f2acf2a059b", "nothing due, deferred", ladderDeck({ rounds: [], deferred: 3 }), "german"],
      ["5c50351e10f7bc0d", "nothing due, upcoming", ladderDeck({ rounds: [], upcoming: [{ date: "2026-11-12", count: 2 }] }), "english"],
      ["a96986fb7f6ce0c6", "an unplaced exam and debt", ladderDeck({ unplacedExam: [{ subjectMain: "Statistik II", semester: 3, count: 2, examDate: "2026-12-01" }], debt: 3 }), "german"],
      ["9a46c5c1b01d647a", "a refill running", ladderDeck({ debt: 1 }), "german", (b) => ({ ...b, refillRunning: true, refillMessage: "Fragen werden erstellt…" })],
      ["88ef69f8931f4d21", "no pass rate", ladderDeck(), "german", undefined, { passRate30: null }],
      // re-pinned 2026-11-29: its answer card lost the R pill, a Tip whose generated id hangs on its place in the tree, so
      // this one render cannot be mapped back to a190c7e byte for byte; the switch is mapped back as in every other case.
      // Re-pinned again the same day (v1 removed): the card lost v1's invisible interactive-mode focus ring (opacity 0);
      // with that div put back it hashed 8f937660fe14100f, so nothing else moved.
      ["c9662144454ba05e", "an open question", ladderDeck({ rounds: [{ key: `3|Statistik II#1@${DAY}`, subjectMain: "Statistik II", semester: 3, questions: [{ ...QUESTION, status: "open", batchId: null }] }], runningBatches: [] }), "german"],
    ];
    const heading = (language: string) => (language === "english" ? [">Today</h1>", ">Hello, Ada</h1>"] : [">Heute</h1>", ">Hallo, Ada</h1>"]);
    // [2026-11-29] the second ladder change: the Bewerten bar's „Klausurmodus“ switch is gone (R removed). Its a190c7e
    // markup (off) goes back in right after the Bewerten button before hashing, so every other byte still equals a190c7e's.
    const examSwitch = (language: string) => {
      const [short, long] = language === "english" ? ["Exam", "Exam mode"] : ["Klausur", "Klausurmodus"];
      return `<button type="button" role="switch" aria-checked="false" aria-label="${long}" class="shrink-0 h-11 inline-flex items-center gap-2 px-1 text-[12.5px] font-semibold text-ink-600 hover:text-ink-900 cursor-pointer transition-colors"><span class="sm:hidden">${short}</span><span class="hidden sm:inline">${long}</span><span aria-hidden="true" class="w-8 h-[18px] rounded-full relative inline-block transition-colors bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"><span class="absolute top-1/2 left-[2px] -translate-y-1/2 w-[14px] h-[14px] rounded-full bg-paper-1 transition-transform "></span></span></button>`;
    };
    const withSwitch = (html: string, language: string) => html.replace(/(beantwortet\)|answered\))<\/span><\/button>/, (m) => m + examSwitch(language));
    // [2026-12-30] the third: the rail's „Material hinzufügen“ line went behind a „?“ (HelpTip). The card's title and line go back
    // as a190c7e had them, once per render.
    const railLine = (html: string) => {
      const parts = html.split(/<div class="flex items-center gap-1\.5 mt-3"><div class="([^"]*)">([^<]*)<\/div><span class="inline-flex shrink-0 print:hidden "><button .*?<\/button><span id="[^"]*" role="note" popover="manual" class="help-pop">([^<]*)<\/span><\/span><\/div>/);
      if (parts.length !== 5) return "";
      const [before, cls, title, line, after] = parts;
      return `${before}<div class="${cls} mt-3">${title}</div><p class="text-[13px] leading-relaxed text-ink-600 mt-1">${line}</p>${after}`;
    };
    for (const [oracle, name, deck, language, edit, extra] of A190) {
      const html = renderDesk(params({ initialConceptDeck: deck, language, ...TOOLS }), edit, extra);
      const [now, then] = heading(language);
      const hash = createHash("sha256").update(railLine(withSwitch(html, language)).replace(now, then)).digest("hex").slice(0, 16);
      check(`ladder desk, ${name}: byte-equal to a190c7e's render, its heading „${now.slice(1, -5)}“ aside`, html.split(now).length === 2 && !/Hallo|Hello,/.test(html) && hash === oracle, hash);
    }
    const desk = fs.readFileSync(path.join(process.cwd(), "src/components/concepts/ConceptDesk.tsx"), "utf8");
    check("the ladder wrapper's ⌘Enter grades, a190c7e's line verbatim (an inner control's ⌘Enter — the R console — wins)", desk.includes(
      '    <div onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.defaultPrevented) { e.preventDefault(); void grade(); } }}>'));
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptui (hooks-2): all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
