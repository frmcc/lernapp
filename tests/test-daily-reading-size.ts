// @suite reading
// Abendkapitel — every nightly call fits one command line (second file of `npm run test:reading`).
/*
 * No LLM calls, no database, no network. The Abo hands agy the whole prompt as ONE argument, and
 * Linux refuses one of 128 KiB or more (`src/lib/llm/gemini-cli-process.ts › AGY_ARG_MAX_BYTES`) — a
 * library of a few hundred chapters crossed that, and so did three long handbook chapters for the
 * judge. Pinned: past one call's size the catalogue runs in heats and a final, every prompt sent
 * fits, the judge's excerpts share what is left by need, and the briefing has a ceiling of its own;
 * below it every prompt is the one it always was, byte for byte.
 */
import {
  buildBriefing,
  formatCatalogue,
  packHeats,
  shortlistChapters,
  shortlistPrompt,
  judgeCandidates,
  judgeExcerpt,
  judgePrompt,
  BRIEFING_MAX_BYTES,
  JUDGE_SYSTEM,
  JUDGE_WORD_CAP,
  NIGHTLY_PROMPT_MAX_BYTES,
  SHORTLIST_SYSTEM,
  type ReviewFact,
  type CatalogueRow,
} from "../src/lib/reading/daily-reading";
import { AGY_ARG_MAX_BYTES } from "../src/lib/llm/gemini-cli-process";
import { NO_SHELL_NOTE } from "../src/lib/llm/gemini-cli-agent";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  console.log("one command line per call");
  const bytes = (t: string) => Buffer.byteLength(t);
  // What agy is handed: geminiCliSpawn wraps the system prompt and opens with the note.
  const argvOf = (system: string, prompt: string) =>
    `${NO_SHELL_NOTE}\n\nSYSTEM INSTRUCTIONS (follow these for the whole task):\n${system}\n\n---\n\n${prompt}`;
  const filler = (n: number) => "x".repeat(n);
  check("a full-size shortlist call stays under the argv cap",
    bytes(argvOf(SHORTLIST_SYSTEM, filler(NIGHTLY_PROMPT_MAX_BYTES))) < AGY_ARG_MAX_BYTES,
    `${bytes(argvOf(SHORTLIST_SYSTEM, filler(NIGHTLY_PROMPT_MAX_BYTES)))} of ${AGY_ARG_MAX_BYTES}`);
  check("…and so does a full-size judge call",
    bytes(argvOf(JUDGE_SYSTEM, filler(NIGHTLY_PROMPT_MAX_BYTES))) < AGY_ARG_MAX_BYTES);

  // A heavy day: forty lectures, each with the longest feedback a row can carry.
  const heavy: ReviewFact[] = Array.from({ length: 40 }, (_, i) => ({
    subjectMain: `Statistik ${i}`, subjectSub: "Module", level: 1, passed: i >= 10,
    feedback: `Konfidenzintervall und Standardfehler verwechselt (${i}). ${"Varianz ".repeat(200)}`,
  }));
  const heavyBriefing = buildBriefing(heavy, { passed: 30, total: 60 });
  check("a briefing past its ceiling is cut to it", bytes(heavyBriefing) <= BRIEFING_MAX_BYTES, `${bytes(heavyBriefing)}`);
  check("…keeping every failure, which rank first", heavy.slice(0, 10).every((r) => heavyBriefing.includes(`${r.subjectMain} —`)));
  const shown = heavy.filter((r) => heavyBriefing.includes(`${r.subjectMain} —`)).length;
  check("…and saying how many it left out", heavyBriefing.includes(`(${heavy.length - shown} more assessment(s) not shown`), heavyBriefing.slice(-160));
  const light = buildBriefing(heavy.slice(0, 3), { passed: 0, total: 3 });
  check("a day under the ceiling carries no such note", !/not shown/.test(light));

  // A library like the owner's first upload: 130 papers × 4–5 sections ≈ 600 lines.
  const rowOf = (i: number, tag = "regression"): CatalogueRow => ({
    chapterId: `ch_${i}`, bookTitle: `Paper ${Math.floor(i / 5)} on linear models`, author: "Fahrmeir",
    chapterTitle: `${i % 5}. Least squares, section ${i}`, wordCount: 600 + i,
    summary: `Section ${i}: derives the least-squares estimator and its variance under homoscedastic errors, then shows how leverage and residual plots expose influential points. ${"Gauss–Markov ".repeat(30)}`,
    tags: [tag, "least squares", "variance"],
  });
  const big = Array.from({ length: 600 }, (_, i) => rowOf(i, i === 77 || i === 333 || i === 590 ? "Bayes factor" : "regression"));
  const briefing = buildBriefing(heavy.slice(0, 4), { passed: 2, total: 8 });
  const room = NIGHTLY_PROMPT_MAX_BYTES - bytes(shortlistPrompt(briefing, ""));
  const heats = packHeats(big, room);
  check("the big catalogue does not fit one call", bytes(shortlistPrompt(briefing, formatCatalogue(big).text)) > NIGHTLY_PROMPT_MAX_BYTES);
  check("…so it is packed into several heats", heats.length > 1, `${heats.length}`);
  check("every heat fits one call beside the briefing", heats.every((h) => bytes(shortlistPrompt(briefing, formatCatalogue(h).text)) <= NIGHTLY_PROMPT_MAX_BYTES));
  check("the heats hold every row once, in catalogue order", heats.flat().map((r) => r.chapterId).join() === big.map((r) => r.chapterId).join());

  // A stand-in model: in every catalogue it is shown, it names the lines tagged "Bayes factor" first.
  const seen: string[] = [];
  const ask = async (prompt: string) => {
    seen.push(prompt);
    const keys = [...prompt.matchAll(/^\[(\d+)\] .*\n {5}Tags: (.*)$/gm)];
    const wanted = keys.filter((m) => m[2].startsWith("Bayes factor")).map((m) => m[1]);
    const rest = keys.filter((m) => !m[2].startsWith("Bayes factor")).map((m) => m[1]);
    return `===SELECTION===\n${[...wanted, ...rest].slice(0, 3).map((k, i) => `${i + 1}. [${k}] — fits`).join("\n")}\n===END===`;
  };
  const out = await shortlistChapters(big, briefing, ask);
  check("heats, then one final: calls = heats + 1", out.calls === heats.length + 1 && seen.length === out.calls, `${out.calls} calls, ${heats.length} heats`);
  check("every prompt sent fits under the budget", seen.every((p) => bytes(p) <= NIGHTLY_PROMPT_MAX_BYTES), `${Math.max(...seen.map(bytes))}`);
  check("the final finds the three it was looking for across heats",
    JSON.stringify([...out.ids].sort()) === JSON.stringify(["ch_333", "ch_590", "ch_77"]), JSON.stringify(out.ids));
  check("the returned keys resolve the final's own numbering", out.ids.every((id) => [...out.keys.values()].includes(id)));
  check("the final keeps every finalist's own summary (no round reads less)",
    [77, 333, 590].every((i) => seen.at(-1)!.includes(`Section ${i}: derives`)));

  const small = big.slice(0, 40);
  const one: string[] = [];
  const res = await shortlistChapters(small, briefing, async (p) => { one.push(p); return "1. [2] — a\n2. [5] — b\n3. [9] — c"; });
  check("a catalogue that fits is ONE call", res.calls === 1 && one.length === 1);
  check("…with the prompt it always had, byte for byte",
    one[0] === `${briefing}\n\n\n=== CATALOGUE ===\n\n${formatCatalogue(small).text}`);
  check("…and the keys of that one catalogue", JSON.stringify(res.ids) === JSON.stringify(["ch_1", "ch_4", "ch_8"]));

  const silent = await shortlistChapters(big, briefing, async () => "I cannot decide.");
  check("heats that name nothing send no one to the final", silent.ids.length === 0 && silent.calls === heats.length);

  // The judge, through the helper the run calls (judgeCandidates).
  const words = (n: number, w: string) => Array.from({ length: n }, (_, i) => `${w}${i % 7}`).join(" ");
  const label = 'Fahrmeir — Regression · "4. Linear models"';
  const chapter = (key: number, full: string) => ({ id: `ch_${key}`, key, label, full });
  const long3 = [1, 2, 3].map((k) => chapter(k, words(20_000, "Varianzanalyse")));
  const judged3 = judgeCandidates(briefing, long3);
  check("three long chapters fit one judge call", bytes(judgePrompt(briefing, judged3)) <= NIGHTLY_PROMPT_MAX_BYTES, `${bytes(judgePrompt(briefing, judged3))}`);
  check("…each cut at a word and marked", judged3.every((c) => /Varianzanalyse\d\n\n\[…truncated\]$/.test(c.text)));
  // A long chapter beside two short paper sections, all together under one call: nothing is cut.
  const mixedFits = [chapter(1, words(8_000, "Mittel")), chapter(2, words(2_500, "Median")), chapter(3, words(2_500, "Modus"))];
  const fits = judgeCandidates(briefing, mixedFits);
  check("(the fixture really fits one call whole)",
    bytes(judgePrompt(briefing, mixedFits.map((c) => ({ ...c, text: judgeExcerpt(c.full, Infinity) })))) <= NIGHTLY_PROMPT_MAX_BYTES);
  check("candidates that fit one call are judged whole, as before",
    fits.every((c, i) => c.text === judgeExcerpt(mixedFits[i].full, Infinity)), fits.map((c) => bytes(c.text)).join());
  // Past one call: the short ones keep theirs, the long one takes what is left.
  const mixedOver = [chapter(1, words(20_000, "Konfidenzintervall")), chapter(2, words(800, "Median")), chapter(3, words(900, "Modus"))];
  const over = judgeCandidates(briefing, mixedOver);
  check("…past it, the short ones stay whole", over[1].text === judgeExcerpt(mixedOver[1].full, Infinity) && over[2].text === judgeExcerpt(mixedOver[2].full, Infinity));
  check("…and the long one takes the rest, cut", over[0].text.endsWith("[…truncated]") && bytes(over[0].text) > (NIGHTLY_PROMPT_MAX_BYTES - bytes(briefing)) / 2, `${bytes(over[0].text)}`);
  check("…still one call", bytes(judgePrompt(briefing, over)) <= NIGHTLY_PROMPT_MAX_BYTES, `${bytes(judgePrompt(briefing, over))}`);
  check("keys, labels and ids pass through", over.map((c) => `${c.id}:${c.key}`).join() === "ch_1:1,ch_2:2,ch_3:3");
  const perChapter = 30_000;
  const longChapter = words(20_000, "Varianzanalyse");
  const shortText = "Ein  kurzes\nKapitel über Mittelwerte.";
  check("a chapter under both caps is its words joined, as before", judgeExcerpt(shortText, perChapter) === "Ein kurzes Kapitel über Mittelwerte.");
  const capped = judgeExcerpt(longChapter, 10_000_000);
  check("with bytes to spare the word cap still holds, as before",
    capped === `${longChapter.split(/\s+/).slice(0, JUDGE_WORD_CAP).join(" ")}\n\n[…truncated]`);
  const umlauts = Array.from({ length: 5_000 }, () => "Größenordnungsschätzung").join(" ");
  check("the cap counts bytes, not characters", bytes(judgeExcerpt(umlauts, 4_000)) <= 4_000, `${bytes(judgeExcerpt(umlauts, 4_000))}`);
}

main().then(
  () => {
    console.log(failures ? `\n${failures} test(s) failed.` : "\nAll Abendkapitel size tests passed.");
    process.exit(failures ? 1 : 0);
  },
  (err) => { console.error(err); process.exit(1); },
);
