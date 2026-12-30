// @suite reading
/**
 * Abendkapitel selection tests — run with `npm run test:reading`. No LLM calls,
 * no database, no network: every pure stage of src/lib/reading/daily-reading.ts, driven
 * with hand-written model answers.
 *
 * What matters, and is pinned here:
 *
 *   1. "TODAY" IS THE OWNER'S DAY, NOT THE SERVER'S. Cloud Run is UTC and the
 *      owner is in Berlin, so a review completed at 00:30 Berlin sits at 22:30
 *      UTC the PREVIOUS day. A naive `setHours(0,0,0,0)` would drop it from the
 *      briefing silently — and a briefing missing this morning's failure picks
 *      the wrong chapter with complete confidence. DST makes it worse: the
 *      offset is +1 in winter and +2 in summer.
 *   2. A HALLUCINATED KEY MUST NOT SURVIVE. The model answers with catalogue
 *      numbers. One that was never offered has to drop out at the parse, not
 *      resolve to nothing three stages later — or, worse, to a real chapter
 *      nobody chose.
 *   3. EVERY ASSESSMENT OF THE DAY IS IN THE BRIEFING, ranked failures-first.
 *      There is no "top 3 assessments" step; the only 3 in this pipeline is the
 *      shortlist of candidate chapters.
 *   4. THE EVENING'S THREE OUTCOMES STAY DISTINGUISHABLE. `ready`, `skipped`
 *      and `error` each have to reach the dashboard as themselves — a failed
 *      run that writes no row is indistinguishable from a job that never fired,
 *      and that was true for every thrown failure until runDailyReadingGuarded.
 *      The pure halves of that (which status the card may name, and which
 *      evenings the 22:30 late phase may re-run) are pinned here; the wiring
 *      that has no pure half is pinned against the source, the same way the
 *      client/server timezone agreement already is.
 */
import { readFileSync } from "fs";
import {
  dayStart,
  revealTime,
  buildBriefing,
  formatCatalogue,
  parseShortlist,
  parseVerdict,
  shouldLatePhaseRun,
  cardStatusFor,
  REVEAL_HOUR,
  TIMEZONE,
  type ReviewFact,
  type CatalogueRow,
} from "../src/lib/reading/daily-reading";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

// ── 1. The owner's day, not the server's ─────────────────────────────────────
console.log("Berlin day boundaries");
{
  // Summer: Berlin is UTC+2, so the day begins at 22:00 UTC the day before.
  const summerNow = new Date("2026-08-12T16:00:00Z"); // 18:00 Berlin — when the job fires
  check("summer day starts at 22:00 UTC the previous day",
    dayStart(summerNow).toISOString() === "2026-08-11T22:00:00.000Z", dayStart(summerNow).toISOString());
  check("summer reveal is 20:00 Berlin = 18:00 UTC",
    revealTime(summerNow).toISOString() === "2026-08-12T18:00:00.000Z", revealTime(summerNow).toISOString());

  // Winter: UTC+1.
  const winterNow = new Date("2026-01-15T17:00:00Z"); // 18:00 Berlin
  check("winter day starts at 23:00 UTC the previous day",
    dayStart(winterNow).toISOString() === "2026-01-14T23:00:00.000Z", dayStart(winterNow).toISOString());
  check("winter reveal is 20:00 Berlin = 19:00 UTC",
    revealTime(winterNow).toISOString() === "2026-01-15T19:00:00.000Z", revealTime(winterNow).toISOString());

  // THE BUG THIS PREVENTS: a review completed at 00:30 Berlin.
  const earlyReview = new Date("2026-08-11T22:30:00Z"); // 00:30 Berlin on the 12th
  check("a review at 00:30 Berlin counts towards today", earlyReview >= dayStart(summerNow));
  const naiveUtcMidnight = new Date("2026-08-12T00:00:00.000Z");
  check("…which a naive UTC midnight would have dropped", earlyReview < naiveUtcMidnight);

  // A review just before Berlin midnight belongs to the PREVIOUS day.
  const lateYesterday = new Date("2026-08-11T21:59:00Z"); // 23:59 Berlin on the 11th
  check("and last night's review does not leak into today", lateYesterday < dayStart(summerNow));

  // DST changeover days: Berlin switches at 02:00/03:00 local, never midnight,
  // so both boundaries stay unambiguous.
  const dstStart = new Date("2026-03-29T12:00:00Z"); // clocks went forward that morning
  const dstEnd = new Date("2026-10-25T12:00:00Z"); // and back that morning
  check("the spring-forward day still starts at local midnight",
    dayStart(dstStart).toISOString() === "2026-03-28T23:00:00.000Z", dayStart(dstStart).toISOString());
  check("the autumn-back day still starts at local midnight",
    dayStart(dstEnd).toISOString() === "2026-10-24T22:00:00.000Z", dayStart(dstEnd).toISOString());
  check("reveal stays at 20:00 local on a changeover day",
    revealTime(dstStart).toISOString() === "2026-03-29T18:00:00.000Z", revealTime(dstStart).toISOString());
  check("REVEAL_HOUR is the 20:00 the card promises", REVEAL_HOUR === 20);

  // The machine's own timezone must not enter into any of it.
  check("results do not depend on the host timezone", dayStart(summerNow).toISOString() === "2026-08-11T22:00:00.000Z");

  // [2026-11-24] dayStart keeps its results (the planner asks it of the same stored dates hundreds of thousands of times):
  // a kept result is handed out as a fresh Date, and kept per zone.
  const mine = dayStart(summerNow);
  mine.setTime(0);
  check("a kept day start is a fresh Date: changing one never changes the next", dayStart(summerNow).toISOString() === "2026-08-11T22:00:00.000Z", dayStart(summerNow).toISOString());
  check("…and kept per zone: the same instant in UTC starts at UTC midnight", dayStart(summerNow, "UTC").toISOString() === "2026-08-12T00:00:00.000Z", dayStart(summerNow, "UTC").toISOString());
  check("…while Berlin's stays Berlin's", dayStart(summerNow).toISOString() === "2026-08-11T22:00:00.000Z" && dayStart(dstEnd).toISOString() === "2026-10-24T22:00:00.000Z");
}

// ── 2. The briefing ──────────────────────────────────────────────────────────
console.log("briefing");
{
  const reviews: ReviewFact[] = [
    { subjectMain: "Statistik", subjectSub: "Verteilungen", level: 2, passed: true, feedback: "Sauber gelöst." },
    { subjectMain: "Methodenlehre", subjectSub: "Module", level: 1, passed: false, feedback: "Verwechselt Standardfehler und Standardabweichung." },
    { subjectMain: "Analysis", subjectSub: "Grenzwerte", level: 3, passed: false, feedback: "Grenzwertbegriff unklar." },
  ];
  const text = buildBriefing(reviews, { passed: 9, total: 14 });

  check("every assessment of the day appears", reviews.every((r) => text.includes(r.subjectMain)));
  check("failures are ranked before passes",
    text.indexOf("Methodenlehre") < text.indexOf("Statistik") && text.indexOf("Analysis") < text.indexOf("Statistik"));
  check("the count and the failure count are stated", text.includes("3") && text.includes("2 failed"));
  check("the 7-day trend is carried", text.includes("9") && text.includes("14"));
  check("the remediation brief travels with each review", text.includes("Standardfehler"));
  check("the sub-module shows when it is a real one", text.includes("Verteilungen"));
  check('the placeholder sub-module "Module" is not printed', !text.includes("› Module"));
  check("it says one chapter is chosen for the whole day", /ONE chapter/.test(text));
  check("the verdicts read PASSED/FAILED in the frame language", text.includes("FAILED") && text.includes("PASSED"));
  check("the GERMAN feedback is quoted verbatim, untranslated", text.includes("Verwechselt Standardfehler und Standardabweichung."));

  // Twelve reviews is a normal day, not an edge case.
  const many: ReviewFact[] = Array.from({ length: 12 }, (_, i) => ({
    subjectMain: `Modul ${i}`, subjectSub: "Module", level: 1, passed: i % 3 === 0, feedback: `Rückmeldung ${i}`,
  }));
  const bigText = buildBriefing(many, { passed: 20, total: 40 });
  check("a twelve-review day keeps all twelve", many.every((r) => bigText.includes(r.subjectMain)));
  check("and still ranks the failures first", bigText.indexOf("Modul 1") < bigText.indexOf("Modul 0"));

  check("a review with no feedback still appears", buildBriefing([{ subjectMain: "X", subjectSub: "Module", level: 0, passed: false, feedback: null }], { passed: 0, total: 1 }).includes("X"));
}

// ── 3. The catalogue and its keys ────────────────────────────────────────────
console.log("catalogue keys");
{
  const rows: CatalogueRow[] = [
    { chapterId: "chap_aaa", bookTitle: "Thinking, Fast and Slow", author: "Kahneman", chapterTitle: "9. Answering an Easier Question", wordCount: 2754, summary: "Erklärt Attributsubstitution.", tags: ["Heuristik", "Urteilsbildung"] },
    { chapterId: "chap_bbb", bookTitle: "Make It Stick", author: "Brown", chapterTitle: "3. Mix Up Your Practice", wordCount: 6088, summary: "Verteiltes Üben schlägt Blocklernen.", tags: ["Interleaving"] },
    { chapterId: "chap_ccc", bookTitle: "Behave", author: "Sapolsky", chapterTitle: "Eleven: US VERSUS THEM", wordCount: 11070, summary: "Gruppenzugehörigkeit.", tags: [] },
  ];
  const { text, keys } = formatCatalogue(rows);

  check("keys are 1-based and map back to chapter ids", keys.get(1) === "chap_aaa" && keys.get(3) === "chap_ccc");
  check("every chapter gets a line", rows.every((r) => text.includes(r.chapterTitle)));
  check("the reading time is shown, not just the word count", /~14 min/.test(text), text.slice(0, 120));
  check("word counts are en-US formatted in the prompt", text.includes("11,070"), text.slice(0, 200));
  check("the summary is what the selector actually reads", text.includes("Attributsubstitution"));
  check("tags travel too", text.includes("Heuristik, Urteilsbildung"));
  check("a chapter with no tags still renders", text.includes("Eleven: US VERSUS THEM"));
  check("cuids are NOT in the prompt", !text.includes("chap_aaa"));

  // ── 4. Shortlist parsing ──
  check("a clean answer yields three chapter ids",
    JSON.stringify(parseShortlist("===SELECTION===\n1. [2] — fits\n2. [1] — also\n3. [3] — third\n===END===", keys)) ===
      JSON.stringify(["chap_bbb", "chap_aaa", "chap_ccc"]));
  check("a hallucinated key is dropped, not resolved",
    JSON.stringify(parseShortlist("1. [99] — invented\n2. [1] — real", keys)) === JSON.stringify(["chap_aaa"]));
  check("duplicates collapse", parseShortlist("[2] [2] [2]", keys).length === 1);
  check("more than three are capped", parseShortlist("[1] [2] [3] [1] [2]", keys).length === 3);
  check("an answer with no keys yields nothing", parseShortlist("I cannot decide.", keys).length === 0);
  check("empty input yields nothing", parseShortlist("", keys).length === 0);

  // THE CONTAMINATION CASE (found by adversarial review): a rationale that
  // MENTIONS another chapter's key, in an answer that otherwise follows the
  // format to the letter. The mentioned [3] must not displace the real picks.
  const contaminated = parseShortlist(
    "===SELECTION===\n1. [2] — A sharper treatment than the broader [3], aimed at today's failure.\n2. [1] — The sampling view.\n===END===",
    keys,
  );
  check("a key merely mentioned in a rationale is not a pick",
    JSON.stringify(contaminated) === JSON.stringify(["chap_bbb", "chap_aaa"]), JSON.stringify(contaminated));
  const cited = parseShortlist("1. [2] — Classic account, cf. Tversky and Kahneman [1974].\n2. [3] — Second angle.", keys);
  check("a citation-style year is not a pick either",
    JSON.stringify(cited) === JSON.stringify(["chap_bbb", "chap_ccc"]), JSON.stringify(cited));
  check("bare keys with no line structure still parse (fallback)", parseShortlist("[2] [1]", keys).length === 2);
  check("bulleted selection lines parse too", JSON.stringify(parseShortlist("- [3] — via bullets", keys)) === JSON.stringify(["chap_ccc"]));

  // ── 5. Verdict parsing ──
  const good = `===VERDICT===
WINNER: [2]
RATIONALE: Today's feedback names blocked practice as the cause. This chapter
explains exactly that effect.
QUESTIONS:
1. Where am I still practising in blocks?
2. What would varied practice mean here?
3. How would I notice the difference?
===END===`;
  const v = parseVerdict(good, keys);
  check("the winner resolves to a chapter id", v.chapterId === "chap_bbb", String(v.chapterId));
  check("the rationale is one clean line", v.rationale.startsWith("Today's feedback") && !v.rationale.includes("\n"));
  check("the rationale stops before the questions", !/QUESTIONS/i.test(v.rationale));
  check("three focus questions come back", v.focusQuestions.length === 3, JSON.stringify(v.focusQuestions));
  check("numbering is stripped from the questions", v.focusQuestions[0] === "Where am I still practising in blocks?", v.focusQuestions[0]);

  const decorated = parseVerdict("**WINNER:** [3]\n**RATIONALE:** Because.\n**QUESTIONS:**\n- First question\n- Second question", keys);
  check("bold decoration is tolerated", decorated.chapterId === "chap_ccc" && decorated.rationale === "Because.");
  check("bulleted questions are read too", decorated.focusQuestions.length === 2);

  const bogus = parseVerdict("WINNER: [77]\nRATIONALE: Something.", keys);
  check("an unknown winner yields null rather than a wrong chapter", bogus.chapterId === null);
  check("…while the rationale it did give is kept", bogus.rationale === "Something.");
  check("a completely unusable verdict yields nulls, not a throw", parseVerdict("nope", keys).chapterId === null);
  check("a bare number without brackets is still read", parseVerdict("WINNER: 1", keys).chapterId === "chap_aaa");

  // The prompt speaks English, but the briefing quotes German feedback and a
  // model has been seen answering in the input's register. The old German
  // labels must therefore keep parsing — a language drift costs nothing.
  const drifted = parseVerdict("===URTEIL===\nGEWINNER: [1]\nBEGRÜNDUNG: Passt genau.\nFRAGEN:\n1. Warum?\n===ENDE===", keys);
  check("a German-labelled verdict still parses (drift tolerance)", drifted.chapterId === "chap_aaa" && drifted.rationale === "Passt genau.", JSON.stringify(drifted));
  check("…including its questions", drifted.focusQuestions.length === 1);
}

// ── 6. The card must display the zone the reveal was COMPUTED in ────────────
console.log("client/server timezone agreement");
{
  // DailyReadingCard is a client component and cannot import daily-reading.ts
  // (prisma), so it carries its own copy of the zone. Drift between the two
  // renders one time on the server and another in the browser — a hydration
  // mismatch, and a wrong unlock time for the first frame.
  const card = readFileSync(new URL("../src/components/reading/DailyReadingCard.tsx", import.meta.url), "utf8");
  const literal = /const READING_TIMEZONE = "([^"]+)"/.exec(card)?.[1];
  check("the card declares a reading timezone", !!literal, String(literal));
  check("…and it equals TIMEZONE in daily-reading.ts", literal === TIMEZONE, `card=${literal} lib=${TIMEZONE}`);
  check("the unlock time is formatted WITH that zone", /toLocaleTimeString\([\s\S]*?timeZone: READING_TIMEZONE/.test(card));
}

// ── 7. Which evenings the 22:30 late phase may re-run ───────────────────────
console.log("late-phase predicate");
{
  // The expensive mistake is re-running an evening that already has a chapter:
  // two more subscription calls, and a book that is not the one pushed at 20:00.
  check("no row at all — the 19:00 run never landed, so the late one may work", shouldLatePhaseRun(null));
  check("undefined reads the same as a missing row", shouldLatePhaseRun(undefined));
  check('"skipped" IS the case the late phase exists for', shouldLatePhaseRun({ status: "skipped" }));
  check('"ready" is left alone', !shouldLatePhaseRun({ status: "ready" }));
  check('"error" had its evening decided', !shouldLatePhaseRun({ status: "error" }));
  check('"pending" is not a green light', !shouldLatePhaseRun({ status: "pending" }));
  check("nor is a status a future build invents", !shouldLatePhaseRun({ status: "rescheduled" }));
}

// ── 8. Status → card ─────────────────────────────────────────────────────────
console.log("status to card mapping");
{
  check("ready reaches the card as itself", cardStatusFor("ready") === "ready");
  check("skipped reaches the card as itself", cardStatusFor("skipped") === "skipped");
  check("error reaches the card as itself — the whole point of writing the row", cardStatusFor("error") === "error");
  check("pending renders no card (the default, never written by a finished run)", cardStatusFor("pending") === null);
  check("an unknown status renders no card rather than a guess", cardStatusFor("archived") === null);
  check("a missing row renders no card", cardStatusFor(null) === null && cardStatusFor(undefined) === null);
  check("the empty string is not a status either", cardStatusFor("") === null);
}

// ── 9. The wiring that has no pure half ─────────────────────────────────────
console.log("route and card wiring");
{
  // Comments are stripped first: they QUOTE the old code they replaced ("it
  // used to call dayStart()"), and a pin that a comment can satisfy pins
  // nothing.
  const route = readFileSync(new URL("../src/app/api/library/daily/route.ts", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const card = readFileSync(new URL("../src/components/reading/DailyReadingCard.tsx", import.meta.url), "utf8");
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");

  // A thrown pipeline must leave a row. The guarded entry point is the only
  // thing that writes one, so the route must not call the raw runner.
  check("the route runs the pipeline guarded", /runDailyReadingGuarded\(/.test(route));
  check("…and never the unguarded runner (a throw would leave no row)", !/\brunDailyReading\(/.test(route));

  // ONE clock per request: the run, both guards and the push all derive from it.
  check("the route reads the clock once and passes it down", !/dayStart\(\)/.test(route), "dayStart() with no argument is a second clock");
  check("the run is given that clock", /now,\n/.test(route));
  check("notifyReveal is HANDED the day instead of recomputing it", /async function notifyReveal\([\s\S]*?forDate: Date,\s*\)/.test(route));
  check("…and both callers pass it", (route.match(/notifyReveal\(user, today\)/g) ?? []).length === 2);
  check("the late push logs what came back rather than dropping it", /late reveal/.test(route));

  // The late in-flight brake cannot be the 30-minute window.
  check("the late phase widens the in-flight window", /inFlightSince\s*=\s*lateRun\s*\?/.test(route));
  check("…and the query actually uses it", /createdAt: \{ gte: inFlightSince \}/.test(route));
  check("the normal path keeps the 30-minute escape hatch", /IN_FLIGHT_MS = 30 \* 60 \* 1000/.test(route) && /new Date\(now\.getTime\(\) - IN_FLIGHT_MS\)/.test(route));
  check("the late guard asks the shared predicate", /shouldLatePhaseRun\(/.test(route));

  // The page: gate, mapping, and the run's own timestamp.
  check("the card's data is built only inside the dailyReading grant", /if \(access\.dailyReading\) \{/.test(page));
  check("the page maps status through the shared mapper", /cardStatusFor\(row\?\.status\)/.test(page));
  check("the run's time travels to the card", /runAt: row\.createdAt\.toISOString\(\)/.test(page));

  // The quiet cards speak about the run, not about the day.
  check("the day-wide claim is gone", !/No assessments today/.test(card));
  check("the quiet copy names the run's own time", /Nothing had been assessed when the run looked at \$\{ranAt\}/.test(card));
  check("…formatted in the reveal's zone, like the unlock time", /new Date\(reading\.runAt\)\.toLocaleTimeString\([\s\S]*?timeZone: READING_TIMEZONE/.test(card));
  check("a skipped card re-reads the server after the late run", /at = revealMs \+ LATE_RECHECK_AFTER_REVEAL_MS/.test(card));
  check("…and that moment is after 22:30 Berlin", (REVEAL_HOUR * 60 + 180) >= 22 * 60 + 30, `${REVEAL_HOUR}:00 + 3 h`);
  check("the Abendkapitel stays deliberately English — no German branch", !/\bde \?|language === "german"/.test(card));

  // THE READY PATH IS UNTOUCHED: teaser, reveal-time refresh, full payload.
  check("a sealed ready card still refreshes at revealAt", /if \(reading\.status === "ready"\) \{\s*if \(reading\.revealed\) return;\s*at = revealMs;/.test(card));
  check("the teaser still promises the unlock time", /Unlocks at \{unlock\}/.test(card));
  check("the reveal still carries rationale, questions and the read button", /\{reading\.rationale\}/.test(card) && /reading\.questions\.map/.test(card) && /Mark as read/.test(card));
  check("the full payload is still sent only once revealed", /if \(status === "ready" && revealed\)/.test(page));
}

// ── 10. The Boox bookmark's redirect stays on the public host ───────────────
// Under the standalone server req.url carries the BIND (0.0.0.0:8080 on Cloud
// Run), not the host the device asked for. The `?token=` branch answers before
// any session or database read, so the real handler runs here.
async function bookmarkRedirect() {
  console.log("?token= bookmark redirect");
  process.env.DAILY_READING_READ_TOKEN = "varianz-42";
  const { NextRequest } = await import("next/server");
  const { GET } = await import("../src/app/api/library/today/route");
  const ask = (query: string) => GET(new NextRequest(`https://0.0.0.0:8080/api/library/today${query}`, { headers: { host: "srs-saas-test.a.run.app" } }));
  const res = await ask("?token=varianz-42&meta=1");
  const location = res.headers.get("location") ?? "";
  check("the token is exchanged with a 302", res.status === 302, `${res.status}`);
  check("…whose Location is a path, never the internal bind", location === "/api/library/today?meta=1", location);
  check("…that sets the read cookie on /api/library", /^dr_read=varianz-42;.*Path=\/api\/library;.*HttpOnly/i.test(res.headers.get("set-cookie") ?? ""), res.headers.get("set-cookie") ?? "");
  check("…and is never cached", res.headers.get("cache-control") === "private, no-store");
  const bare = await ask("?token=varianz-42");
  check("a bare token leaves the clean URL without a dangling ?", bare.headers.get("location") === "/api/library/today", bare.headers.get("location") ?? "");
  const wrong = await ask("?token=standardfehler");
  check("a wrong token is still 401, with no redirect", wrong.status === 401 && !wrong.headers.get("location"));
}

bookmarkRedirect().then(
  () => {
    console.log(failures ? `\n${failures} test(s) failed.` : "\nAll Abendkapitel tests passed.");
    process.exit(failures ? 1 : 0);
  },
  (err) => { console.error(err); process.exit(1); },
);
