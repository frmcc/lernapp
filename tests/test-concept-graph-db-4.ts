// @suite conceptgraphdb
// P15 W, the week's integration items: the integrator's parser, compose (stub reads, the database), reducer and plan_week.
// Throwaway SQLite (tests/team-upload-harness.ts › openWorld), no model call; statistics only.
// SECTIONS (grep "  // §"): §1 parse · §2 compose (stub reads) · §3 compose and reducer (database) · §4 plan_week
import type { ComposeContext, ReduceContext, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { LinkerTaskInput } from "../src/lib/quiz/team-knowledge-io";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x), eq = (a: unknown, b: unknown) => js(a) === js(b);
type It = { form: string; pair: string; nodes: string[]; text: string; el: string[]; deciding?: string; rubric?: string[]; minutes?: string };
const item = (o: It) => ["===ITEM_START===", `FORM: ${o.form}`, `PAIR: ${o.pair}`, `NODES: ${o.nodes.join(", ")}`, `TEXT: ${o.text}`, "ELEMENTS:", ...o.el,
  `DECIDING: ${o.deciding ?? "-"}`, ...(o.rubric ? ["RUBRIC:", ...o.rubric] : ["RUBRIC: -"]), `MINUTES: ${o.minutes ?? "8"}`, "===ITEM_END==="].join("\n");
// only its id is read
const RUN = { id: "run-w", kind: "week" } as RunRecord;
const NOW = new Date("2026-11-14T08:00:00Z");
const cctx = (userId: string, o: Partial<ComposeContext> = {}): ComposeContext => ({ userId, language: "german", now: NOW, run: RUN, pdf: async () => Buffer.alloc(0),
  pageTexts: async () => new Map(), formatReminder: false, onlyKeys: null, coalesced: null, ...o });
const userText = (c: { request: { contents: { parts: object[] }[] } }) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");

async function main() {
  // §1 parse
  console.log("§1 parse");
  const { parseIntegratorReply, INTEGRATOR_REPLY_MAX } = await import("../src/lib/quiz/team-integrator-parse");
  const DUEL = item({ form: "Duel", pair: "[p1]", nodes: ["N1 (Frequentismus)", "**N2**"], deciding: "F05 (Ergebnis)", minutes: "ca. 7 Min",
    text: "„Mit zwölf Werten: was entscheidet?“",
    el: ["- E1 [F1] core: a", "- E2 [F4] core: b", "- E3 [R: F3, F5] reasoning: kleines n", "  begünstigt Vorwissen"] });
  const LONG = item({ form: "long-answer", pair: "2", nodes: ["N1", "N3"], text: "Nimm Stellung.",
    el: ["- E1 [F2] core: a", "- E2 [F7] core: b", "- E3 [F8] detail: c"],
    rubric: ["- **CLAIM** 2 [F2]: Position", "- Evidenz (3 Punkte) [F7, F8]: Befund", "  mit Richtung", "- ALTERNATIVE: 2 Punkte — Erklärung [F3]", "- GRENZE 1 [F8]: Grenze,"] });
  const p1 = parseIntegratorReply(`Vorab.\n${DUEL}\n${LONG}\n===ITEM_START===\nFORM: case\nPAIR: P3\n===ITEM_END===`);
  const [d, l] = p1.value.items;
  check("an ITEM without TEXT dropped with a warning", p1.ok && p1.value.items.length === 2 && !p1.truncated && p1.warnings.some((w) => /ITEM 3: no TEXT/.test(w)), p1.warnings);
  check("FORM id, dressed keys, unquoted TEXT, MINUTES", d.form === "duel" && d.pair === "P1" && eq(d.nodes, ["N1", "N2"]) && d.deciding === "F5" && d.text.startsWith("Mit zwölf") && d.minutes === 7 && d.rubric === null
    && l.form === "long_answer" && l.pair === "P2" && l.deciding === null && l.minutes === 8, [d, l.form, l.pair]);
  check("ELEMENTS by elementLines", d.elements.length === 3 && eq(d.elements[2].factKeys, ["F3", "F5"]) && d.elements[2].kind === "reasoning" && d.elements[0].core && /begünstigt Vorwissen$/.test(d.elements[2].text), d.elements);
  check("RUBRIC: German or decorated labels, points either side of the colon, facts, wrapped earns",
    eq(l.rubric?.map((r) => [r.id, r.points, r.facts]), [["CLAIM", 2, ["F2"]], ["EVIDENCE", 3, ["F7", "F8"]], ["ALTERNATIVE", 2, ["F3"]], ["LIMIT", 1, ["F8"]]])
    && eq(l.rubric?.slice(1).map((r) => r.earns), ["Befund mit Richtung", "Erklärung", "Grenze"]), l.rubric);
  const none = parseIntegratorReply("===ITEM_START===\nTEXT: ohne Form\n===ITEM_END===\n===ITEM_START===\nFORM: duel\nTEXT: offen");
  check("nothing usable → not ok; open block → truncated", !none.ok && none.truncated && !none.value.items.length, none);
  const cut = parseIntegratorReply(`${DUEL}\n${"x".repeat(INTEGRATOR_REPLY_MAX)}${LONG}`);
  check("cut at INTEGRATOR_REPLY_MAX", cut.truncated && cut.value.items.length === 1 && cut.warnings.some((w) => /cut at/.test(w)), cut.warnings);
  const blk = (body: string) => `===ITEM_START===\n${body}\n===ITEM_END===`;
  const floods: [string, string][] = [
    ["200,000 „=“", "=".repeat(200_000)], ["ITEM_START + 150,000 „=“", `===ITEM_START===${"=".repeat(150_000)}`],
    ["rubric brackets and spaces", blk(`FORM: long_answer\nTEXT: t\nRUBRIC:\n- CLAIM 2${" [] ".repeat(18_000)}:${" [] ".repeat(18_000)}${" ".repeat(6_000)},`)],
    ["100,000 „[“ in RUBRIC", blk(`FORM: x\nTEXT: t\nRUBRIC:\n- LIMIT ${"[".repeat(100_000)}`)], ["50,000 „_“ in FORM", blk(`FORM: a${"_".repeat(50_000)}b\nTEXT: t`)],
    ["100,000 blank lines", blk(`FORM: duel\n${"\n".repeat(100_000)}TEXT: t`)],
  ];
  for (const [name, raw] of floods) { const t = Date.now(); parseIntegratorReply(raw); const ms = Date.now() - t; check(`flood: ${name} < 1.5 s`, ms < 1500, ms); }

  const W = await openWorld("concept-graph-db-4");
  const { prisma } = W;
  try {
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [{ integratorIOs, integratorIO, wantLine }, { integratorReducer }, { planWeekModule }, { saturdayOfWeek }, { createRun }, { readTask }, { dayOfIso },
      { berlinDateOfDay }] = await Promise.all([
      import("../src/lib/quiz/team-integrator-io"), import("../src/lib/team/team-integrator-reducer"), import("../src/lib/team/team-week"),
      import("../src/lib/concepts/concept-integration"), import("../src/lib/concepts/concept-team-runs"), import("../src/lib/concepts/concept-team-queue"),
      import("../src/lib/concepts/concept-calendar"), import("../src/lib/concepts/concept-days")]);
    type Scope = Awaited<ReturnType<Parameters<typeof integratorIOs>[0]["scope"]>>;
    const WEEK = "2026-W46", S = dayOfIso(saturdayOfWeek(WEEK));
    const input = (o: Record<string, unknown> = {}) => ({ moduleCode: "M24", semester: 1, subjectMain: "Statistik I", week: WEEK, saturday: S, keepUntil: S + 7, want: 2, openFormat: false, ...o });
    const task = <I,>(input: I) => ({ id: "t-stub", key: "author_integration:M24", input, reducedAt: null }) as unknown as TaskRecord<I>;

    // §2 compose (stub reads)
    console.log("§2 compose (stub reads)");
    const pe = (id: string, type: string, status: "active" | "proposed", fromId: string, toId: string, at: number, factIds: string[] = []) => ({ id, type, basis: "source",
      status, fromId, toId, fromLectureId: "L1", toLectureId: "L2", fromModule: "M24", toModule: "M24", createdAt: at, note: `Merkmal ${id}`, factIds }) as Scope["pairs"][number];
    const fct = (id: string, type: string, facet: string) => ({ id, text: `Fakt ${id}`, type, status: "verified", facet });
    const nd = (id: string, name: string, kind: "Theory" | "Method", kern: boolean, facts: Scope["nodes"][number]["facts"]) =>
      ({ id, name, kind, kern, moduleCode: "M24", subjectMain: "Statistik I", lectureNo: kern ? 1 : 2, facts });
    const STUB: Scope = {
      moduleLabel: "M24 Statistik I",
      pairs: [pe("eX", "EXPLAINS", "proposed", "m", "b", 1), pe("eS", "SAME_AS", "proposed", "a", "b", 2), pe("eR", "RIVAL_OF", "active", "a", "b", 5, ["fa2", "zz"]),
        pe("eU", "USES_METHOD", "active", "a", "m", 6), pe("eG", "RIVAL_OF", "active", "a", "ghost", 0)],
      nodes: [nd("a", "Frequentismus", "Theory", true, [fct("fa1", "definition", "claim"), fct("fa2", "result", "evidence")]),
        nd("b", "Bayes-Ansatz", "Theory", false, [fct("fb1", "definition", "claim")]), nd("m", "t-Test", "Method", true, [fct("fm1", "definition", "definition")])],
      used: new Map(), recentForms: [], previous: ["Eine frühere\nAufgabe."],
    };
    const stubIO = (s: Scope) => integratorIOs({ scope: async () => s });
    const c1 = await stubIO(STUB).compose(cctx("u"), task(input()));
    const t1 = userText(c1), km = c1.keyMap ?? {};
    const pl = (/===PAIRS_START===\n([\s\S]*?)\n===PAIRS_END===/.exec(t1)?.[1] ?? "").split("\n");
    check("PAIRS: active first, the proposed EXPLAINS after; no SAME_AS, no unknown end",
      eq([km.P1, km.P2, km.P3, km.P4], ["eR", "eU", "eX", undefined]) && pl.length === 3 && /^P3: .* EDGE EXPLAINS \(source\)/.test(pl[2])
      && pl[0] === "P1: A = N1 Frequentismus [Theory · VL 1] · B = N2 Bayes-Ansatz [Theory · VL 2] · EDGE RIVAL_OF (source) · NOTE: Merkmal eR [F2]", pl);
    check("NODES: cards in pair order, Kern marked, F keys with types", t1.includes("N1: Frequentismus · KIND Theory · VL 1 · Kern\n- F1 [definition]: Fakt fa1\n- F2 [result]: Fakt fa2") && t1.includes("N2: Bayes-Ansatz · KIND Theory · VL 2\n")
      && t1.includes("N3: t-Test · KIND Method · VL 1 · Kern") && eq([km.N1, km.N2, km.N3, km.F2, km.F4], ["a", "b", "m", "fa2", "fm1"]), t1);
    check("WANT (integrationForms), OPEN_FORMAT no, PREVIOUS on one line, MODULE", t1.includes("WANT: duel 1, methods_lens 1\nOPEN_FORMAT: no") && t1.includes("- Eine frühere Aufgabe.")
      && t1.includes("MODULE: M24 Statistik I") && wantLine(["case", "case"]) === "case 2");
    const c2 = await stubIO({ ...STUB, previous: [], recentForms: ["duel"] }).compose(cctx("u", { formatReminder: true }), task(input({ openFormat: true })));
    const t2 = userText(c2);
    check("OPEN_FORMAT yes, recent duel last, PREVIOUS -, reminder", /OPEN_FORMAT: yes/.test(t2) && !/WANT: duel/.test(t2) && /===PREVIOUS_START===\n-\n===PREVIOUS_END===/.test(t2) && c2.request.contents[0].parts.length === 2);
    let threw = "";
    try { await stubIO({ ...STUB, pairs: [STUB.pairs[1], STUB.pairs[4]] }).compose(cctx("u"), task(input())); } catch (e) { threw = String(e); }
    check("no usable pair → throws", /kein nutzbares Paar/.test(threw), threw);

    // §3 compose and reducer (database)
    console.log("§3 compose and reducer (database)");
    let seq = 0;
    type Mod = { semester: number; subjectMain: string; moduleCode: string };
    const MA = (moduleCode: string, subjectMain: string, semester = 1) => ({ semester, subjectMain, moduleCode });
    const lecture = (u: string, m: Mod, ago: number) => prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...m, title: `VL ${seq}`, lane: "team",
      createdAt: berlinDateOfDay(S - ago) } });
    const concept = (u: string, l: Mod & { id: string }, name: string, cardKind: string, kern = false, o: Record<string, unknown> = {}) => prisma.concept.create({ data: {
      userId: u, lectureId: l.id, semester: l.semester, subjectMain: l.subjectMain, moduleCode: l.moduleCode, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind,
      tier: "T1", buildState: "built", kern, ...o } });
    const fact = (u: string, c: Mod & { id: string; lectureId: string; name: string }, type: string, facet: string, text: string, status = "verified") =>
      prisma.conceptFact.create({ data: { userId: u, conceptId: c.id, lectureId: c.lectureId, moduleCode: c.moduleCode, handle: `F${++seq}`, type, facet, subject: c.name, text,
        anchor: text, page: 2, status } });
    const edge = (u: string, a: Mod & { id: string }, b: Mod & { id: string }, type: string, status: string, o: Record<string, unknown> = {}) =>
      prisma.conceptEdge.create({ data: { userId: u, fromId: a.id, toId: b.id, type, basis: "source", status, origin: "linker", fromModule: a.moduleCode, toModule: b.moduleCode, ...o } });

    const U = await W.mkUser();
    const SM = MA("S:statistik-i", "Statistik I"), MM = MA("S:methodenlehre", "Methodenlehre");
    const [L1, L2, LM] = [await lecture(U, SM, 40), await lecture(U, SM, 30), await lecture(U, MM, 35)];
    const freq = await concept(U, L1, "Frequentismus", "Theory", true), bayes = await concept(U, L2, "Bayes-Ansatz", "Theory");
    const ttest = await concept(U, L2, "t-Test", "Method", true), rand = await concept(U, LM, "Randomisierung", "Method");
    const f1 = await fact(U, freq, "definition", "claim", "Häufigkeit auf lange Sicht.");
    const f2 = await fact(U, freq, "prediction", "predictions", "95 % der Intervalle halten den Parameter.");
    const f4 = await fact(U, bayes, "definition", "claim", "Grad der Überzeugung.");
    const f5 = await fact(U, bayes, "result", "evidence", "Mit Vorwissen sank die Unsicherheit bei zwölf Messwerten.");
    const f7 = await fact(U, ttest, "definition", "definition", "Mittelwert gegen Normwert.");
    const f8 = await fact(U, ttest, "property", "purpose", "Streuung aus der Stichprobe.");
    await fact(U, rand, "definition", "definition", "Zufällige Zuteilung.");
    await fact(U, freq, "number", "evidence", "Wert 0,49.", "anchored");
    const eR = await edge(U, freq, bayes, "RIVAL_OF", "active", { prediction: "Bei kleinem n gewichtet nur eine Seite Vorwissen.", factIds: js([f5.id]) });
    const eU = await edge(U, freq, ttest, "USES_METHOD", "active", { basis: "reasoning", feature: "Prüft eine Häufigkeitsaussage." });
    const eD = await edge(U, ttest, rand, "DEPENDS_ON", "active"), eS = await edge(U, freq, bayes, "SAME_AS", "proposed");
    const WI = input({ moduleCode: SM.moduleCode });
    type WIT = TaskRecord<typeof WI>;
    const rt = async (id: string) => (await readTask(id)) as unknown as WIT;
    const mkTask = async (week: string) => {
      const { run } = await createRun({ userId: U, kind: "week", periodKey: `week:${week}` }, [{ key: "author_integration:S:statistik-i", role: "author_integration", priorityClass: 4,
        input: { ...WI, week } }]);
      return { run, row: await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id, role: "author_integration" } }) };
    };
    const { run, row } = await mkTask(WEEK);
    const comp = await integratorIO.compose(cctx(U, { run }), await rt(row.id));
    await prisma.conceptTask.update({ where: { id: row.id }, data: { keyMap: js(comp.keyMap) } });
    const t3 = userText(comp), inv = Object.fromEntries(Object.entries(comp.keyMap ?? {}).map(([k, v]) => [v, k])) as Record<string, string>;
    check("DB scope: names, no „S:“ code, no SAME_AS, no unverified risky fact",
      t3.includes("MODULE: Statistik I\n") && t3.includes("t-Test [Method · VL 2] · B = N") && t3.includes("Randomisierung [Method · Methodenlehre · VL 1]") && !/S:/.test(t3)
      && !t3.includes("0,49") && !inv[eS.id]);
    check("reasoning pairs before DEPENDS_ON; NOTE cites the shown fact", eq([inv[eR.id], inv[eU.id], inv[eD.id]], ["P1", "P2", "P3"]) && new RegExp(`EDGE RIVAL_OF \\(source\\) · NOTE: Bei kleinem n .*\\[${inv[f5.id]}\\]`).test(t3), t3);
    const K = (id: string) => inv[id] ?? "?";
    const ctx = (r = run, taskId = row.id): ReduceContext => ({ userId: U, language: "german", now: NOW, run: r, served: null, taskId, warn: () => {} });
    const DUEL3: It = { form: "duel", pair: K(eR.id), nodes: [K(freq.id), K(bayes.id)], deciding: K(f5.id),
      text: "Nur zwölf Messwerte, aber gutes Vorwissen: Welcher Befund entscheidet hier zwischen beiden — und warum?",
      el: [`- E1 [${K(f1.id)}] core: Häufigkeit auf lange Sicht`, `- E2 [${K(f4.id)}] core: Grad der Überzeugung`, `- E3 [R: ${K(f5.id)}] reasoning: Vorwissen hilft bei kleinem n`, "- E4 detail: ohne Beleg"] };
    const LENS: It = { form: "methods_lens", pair: K(eU.id), nodes: [K(freq.id), K(ttest.id)], deciding: K(f8.id),
      text: "Ein Labor prüft eine Messreihe gegen den Normwert. Was leistet das Verfahren für eine Aussage über lange Sicht?",
      el: [`- E1 [${K(f2.id)}] core: 95 % der Intervalle`, `- E2 [${K(f7.id)}] core: Mittelwert gegen Normwert`, `- E3 [${K(f8.id)}] detail: Streuung aus der Stichprobe`] };
    const CASE: It = { ...DUEL3, form: "case", deciding: undefined, text: "Zwei Teams werten dieselben zwölf Messwerte aus, mit verschiedenen Unsicherheiten. Wie kommt das?" };
    const reply = (...xs: It[]) => integratorIO.parse(xs.map(item).join("\n"), task(WI)).value;
    const reduce = async (r: { run: RunRecord; row: { id: string } }, ...xs: It[]) => integratorReducer.reduce(ctx(r.run, r.row.id), await rt(r.row.id), reply(...xs));
    const r1 = await reduce({ run, row }, DUEL3, LENS, CASE);
    const items = await prisma.conceptItem.findMany({ where: { userId: U }, orderBy: { dedupeKey: "asc" } });
    const sec = (i: { secret: string }) => JSON.parse(i.secret), tg = (i: { targets: string }) => JSON.parse(i.targets);
    check("≤ WANT drafts in reply order, the rest counted", r1.status === "done" && r1.commits?.items === 2 && r1.commits?.rejected_want === 1
      && eq(items.map((i) => [i.dedupeKey, i.form]), [["int:2026-W46:S:statistik-i:1", "duel"], ["int:2026-W46:S:statistik-i:2", "methods_lens"]]), [r1, items.map((i) => i.dedupeKey)]);
    check("integration, verifying, never holdout, no concept or lecture, expiresDay = keepUntil",
      items.every((i) => i.family === "integration" && i.lane === "integration" && i.status === "verifying" && !i.holdout && i.conceptId === null && i.lectureId === null
        && i.expiresDay === S + 7 && i.moduleCode === SM.moduleCode && i.semester === 1 && i.examFormat === null && i.promptKey === "concept_integrator" && i.runId === run.id && i.depth === null));
    check("targets: facts, Kern cores, the edge; secret: elements, a duel's deciding",
      eq(tg(items[0]).cores, [freq.id]) && eq(tg(items[1]).cores, [freq.id, ttest.id]) && eq(tg(items[0]).edges, [eR.id]) && tg(items[0]).primary === null
      && eq(tg(items[0]).facts, [f1.id, f4.id, f5.id]) && sec(items[0]).family === "integration" && sec(items[0]).deciding === f5.id && sec(items[1]).deciding === null
      && sec(items[0]).elements.length === 3 && sec(items[0]).elements[2].kind === "reasoning" && eq(sec(items[0]).elements[0].factIds, [f1.id]) && sec(items[0]).rubric === null, [tg(items[0]), sec(items[0])]);
    const chk = r1.followUps, ci = chk[0]?.input as { mode: string; itemIds: string[] } | undefined;
    check("solve-mode check after the author", chk.length === 1 && chk[0].role === "item_check" && ci?.mode === "solve" && eq(ci?.itemIds, items.map((i) => i.id)) && eq(chk[0].deps, [row.key]));
    const again = await reduce({ run, row }, DUEL3, LENS, CASE);
    check("a repeat before reducedAt only rewrites", again.commits?.items === 0 && again.commits?.rewritten === 2 && (await prisma.conceptItem.count({ where: { userId: U } })) === 2, again.commits);
    await prisma.conceptTask.update({ where: { id: row.id }, data: { reducedAt: new Date() } });
    const done = await reduce({ run, row }, DUEL3, LENS, CASE);
    check("after reducedAt: nothing", done.status === "done" && !done.followUps.length && (await prisma.conceptItem.count({ where: { userId: U } })) === 2);
    const W2 = "2026-W47", next = await mkTask(W2);
    await prisma.conceptTask.update({ where: { id: next.row.id }, data: { keyMap: js(comp.keyMap) } });
    const LONG3: It = { form: "long_answer", pair: K(eU.id), nodes: [K(freq.id), K(ttest.id)], text: "Nimm Stellung: Reicht ein signifikanter t-Test als Beleg über lange Sicht?",
      el: LENS.el, rubric: [`- CLAIM 2 [${K(f2.id)}]: Position`, `- EVIDENCE 3 [${K(f7.id)}]: Befund`, `- ALTERNATIVE 2 [${K(f8.id)}]: Erklärung`, `- LIMIT 1 [${K(f2.id)}]: Grenze`] };
    const r2 = await reduce(next, LONG3, { ...DUEL3, deciding: K(f1.id), text: `${DUEL3.text} Kurz.` });
    check("counter: long_answer without OPEN_FORMAT, a definition deciding → refused",
      r2.status === "degraded" && r2.commits?.rejected_long_answer === 1 && r2.commits?.rejected_deciding === 1 && !r2.followUps.length
      && (await prisma.conceptItem.count({ where: { userId: U, dedupeKey: { startsWith: `int:${W2}:` } } })) === 0, r2);
    await prisma.conceptTask.update({ where: { id: next.row.id }, data: { input: js({ ...WI, week: W2, openFormat: true }) } });
    const r3 = await reduce(next, LONG3);
    const la = await prisma.conceptItem.findFirst({ where: { userId: U, dedupeKey: `int:${W2}:S:statistik-i:1` } });
    check("OPEN_FORMAT: open_long, four rubric parts", r3.status === "done" && la?.examFormat === "open_long"
      && eq(sec(la!).rubric.map((p: { id: string; points: number; factIds: string[] }) => [p.id, p.points, p.factIds.length]), [["CLAIM", 2, 1], ["EVIDENCE", 3, 1], ["ALTERNATIVE", 2, 1], ["LIMIT", 1, 1]]), la);
    const failed = await integratorReducer.onFailed!(ctx(), task(WI));
    check("a failed author degrades", failed.status === "degraded" && !failed.followUps.length);

    // §4 plan_week
    console.log("§4 plan_week");
    const plan = (u: string, week = WEEK) => planWeekModule.run({ userId: u, language: "german", now: new Date(`${saturdayOfWeek(week)}T02:30:00Z`), run: RUN, served: null,
      taskId: "pw", warn: () => {} }, { input: { week } } as TaskRecord<{ week: string }>);
    // a module: a lecture, built concepts [name, kind, kern], an active edge between the first two
    const mod = async (u: string, m: Mod, cs: [string, string, boolean][], type = "CONFUSED_WITH") => {
      const l = await lecture(u, m, 30), out = [];
      for (const [name, kind, kern] of cs) out.push(await concept(u, l, name, kind, kern));
      await edge(u, out[0], out[1], type, "active");
      return { l, cs: out };
    };
    const exam = (u: string, subjectMain: string, day: number) => prisma.exam.create({ data: { userId: u, semester: 1, subjectMain, date: berlinDateOfDay(day) } });
    const intItem = (u: string, o: Record<string, unknown>) => prisma.conceptItem.create({ data: { userId: u, semester: 1, subjectMain: "Statistik I", moduleCode: "M24",
      family: "integration", lane: "integration", text: "Aufgabe", secret: "{}", status: "live", dedupeKey: `int:x:${++seq}`, ...o } });
    const authors = (r: { followUps: { role: string; key: string }[] }) => js(r.followUps.filter((t) => t.role === "author_integration").map((t) => t.key.split(":")[1]));
    const D = (a: string, b: string): [string, string, boolean][] => [[a, "Definition", true], [b, "Definition", false]];

    const A = await W.mkUser();
    await mod(A, MA("M21", "Lage"), D("Median", "Modus"));
    await mod(A, MA("M22", "Streuung"), D("Varianz", "Spannweite"));
    await mod(A, MA("M23", "Zusammenhang"), D("Korrelation", "Kovarianz"));
    const w1 = await plan(A);
    check("three modules → two; no candidate → no linker, deps []", authors(w1) === js(["M21", "M22"]) && w1.commits?.modules === 2 && w1.commits?.links === 0
      && w1.followUps.every((t) => t.role === "author_integration" && eq(t.deps, []) && t.onDepFail === "run" && t.priorityClass === 4));
    for (const code of ["M21", "M22"]) await intItem(A, { moduleCode: code, dedupeKey: `int:${WEEK}:${code}:1`, status: "verifying" });
    const w2 = await plan(A, "2026-W47");
    check("the third first next week", authors(w2) === js(["M23", "M21"]), authors(w2));

    const B = await W.mkUser();
    const sm = await mod(B, MA("M24", "Statistik I"), [["Frequentismus", "Theory", true], ["Bayes-Ansatz", "Theory", false], ["t-Test", "Method", true]], "RIVAL_OF"), st = sm.cs;
    // 13 concepts (> CROSS_LINK_NODES_MAX: the 13th stays out of the pool), a merged Kern (never a node)
    for (let i = 0; i < 10; i++) st.push(await concept(B, sm.l, `Kennwert ${i}`, "Definition"));
    await concept(B, sm.l, "Kontrollgruppe", "Method", true, { mergedIntoId: st[2].id });
    const me = await mod(B, MA("M25", "Methodenlehre"), [["Randomisierung", "Method", false], ["Validität", "Construct", false]], "DEPENDS_ON");
    await concept(B, me.l, "Messwiederholung", "Method", false, { buildState: "pending" });
    await mod(B, MA("M26", "Wahrscheinlichkeit"), D("Erwartungswert", "Zufallsvariable"));
    await mod(B, MA("M26", "Wahrscheinlichkeit II", 2), D("Bedingtheit", "Unabhängigkeit"));
    await mod(B, MA("M27", "Deskriptiv"), D("Histogramm", "Boxplot"));
    await exam(B, "Statistik I", S + 10); await exam(B, "Methodenlehre", S + 5); await exam(B, "Deskriptiv", S - 10);
    await prisma.conceptModuleProfile.create({ data: { userId: B, ...MA("M24", "Statistik I"), formatMix: js({ open_long: 50, sc: 50 }), confirmedAt: NOW } });
    const w3 = await plan(B);
    const a24 = w3.followUps.find((t) => t.key === "author_integration:M24"), i24 = a24?.input, i26 = w3.followUps.find((t) => t.key === "author_integration:M26")?.input;
    check("last 7 days and dormant skipped; a shared code → one author, higher semester",
      authors(w3) === js(["M24", "M26"]) && i26?.semester === 2 && i26?.subjectMain === "Wahrscheinlichkeit II", authors(w3));
    const link = w3.followUps.find((t) => t.key === "link:cross:M24"), li = link?.input as LinkerTaskInput | undefined;
    check("cross linker: own concepts Kern first, only OTHER modules' built unmerged candidates",
      !!li && li.mode === "cross" && li.lectureId === "" && link?.role === "linker" && link?.groupKey === "link" && link?.priorityClass === 4
      && eq(li.nodeIds, [st[0], st[2], st[1], ...st.slice(3, 12)].map((c) => c.id)) && li.candidateIds.includes(me.cs[0].id) && !li.candidateIds.some((id) => st.some((c) => c.id === id))
      && (await prisma.concept.count({ where: { id: { in: li.candidateIds }, OR: [{ moduleCode: "M24" }, { mergedIntoId: { not: null } }, { buildState: { not: "built" } }] } })) === 0, li);
    check("the author after it, onDepFail run", eq(a24?.deps, ["link:cross:M24"]) && a24?.onDepFail === "run" && a24?.priorityClass === 4 && i24?.want === 2 && i24?.week === WEEK
      && i24?.saturday === S);
    check("keepUntil S near the exam, else S+7", i24?.keepUntil === S && i26?.keepUntil === S + 7);
    check("openFormat from a confirmed profile", i24?.openFormat === true && i26?.openFormat === false);

    const C = await W.mkUser();
    await mod(C, MA("M24", "Statistik I"), D("Median", "Mittelwert"));
    const ex = (o: Record<string, unknown> = {}) => intItem(C, { expiresDay: S - 1, ...o });
    const [old, att, held, cur, draft, rep] = [await ex(), await ex(), await ex({ holdout: true }), await ex({ expiresDay: S }), await ex({ expiresDay: S - 8, status: "verifying" }),
      await ex({ status: "reported" })];
    await prisma.conceptAttempt.create({ data: { userId: C, itemId: att.id, clientAttemptId: "a1", studyDay: S - 7 } });
    await prisma.appConfig.update({ where: { userId: C }, data: { conceptCalendar: js({ v: 1, offDays: [saturdayOfWeek(WEEK)] }) } });
    const w4 = await plan(C);
    const now = await prisma.conceptItem.findMany({ where: { userId: C }, select: { id: true, status: true, rejectReason: true } });
    const stOf = (id: string) => now.find((x) => x.id === id);
    check("expired unanswered items retired (Saturday off too); the rest kept",
      [old, draft].every((i) => stOf(i.id)?.status === "retired" && stOf(i.id)?.rejectReason === "integration_expired")
      && eq([att, held, cur, rep].map((i) => stOf(i.id)?.status), ["live", "live", "live", "reported"]) && w4.commits?.retired === 2, [now, w4.commits]);
    check("a Saturday off → no task", !w4.followUps.length && w4.commits?.modules === 0 && w4.warnings.some((w) => /no study day/.test(w)));
    await prisma.appConfig.update({ where: { userId: C }, data: { conceptCalendar: null } });
    const w5 = await plan(C);
    check("a study Saturday: its author, nothing retired", authors(w5) === js(["M24"]) && w5.commits?.retired === 0, w5.commits);
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-4): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
