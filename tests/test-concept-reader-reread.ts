// @suite conceptknowledge
// Konzept-Lernen team engine — [P9h3, R1] the one re-read of a Reader part that read no page
// (`concept-reader-reread.ts`), pure; a statistics lecture (root rule 12). On a database: tests/test-team-upload-reread-p9h3.ts.
/*
 * What is pinned (orchestrator decisions on the eighth run, R1; run 8's reader:2 got 19,311 input tokens for p47–69 and
 * 19 of its 20 anchors stand on no page; run 3's reader:0 got 19,534 for p1–24 and anchored its 13 units on their titles):
 *   §1 the unread floor scales by the pages sent (`READER_UNREAD`, `readerUnreadFloor`) and sits about halfway between both
 *      live unread counts and every count of a part that read (runs 1–8): [P9h3 review COR-1] 19,500 + 400 a page.
 *   §2 only an Abo count that holds agy's prompt is judged: the API, the scripted stand-in, a missing count and a part
 *      without a reply never are; the floor is strict; alone the count speaks for a part of ≥ `countPages` pages.
 *   §3 the anchors: located on the part's own pages only, judged on text-layer pages only, „most“ = more than half of at
 *      least `minAnchors`; [review COR-1] `body` — an anchor whose words stand in its page's title is none.
 *   §4 [review COR-1] a part under `countPages` pages: one that read (3, 5, 8 pages, anchors on body lines) is never re-read,
 *      whatever its count; under the floor it is when none of its anchors stands on a body line (run 3's page titles); a
 *      Word source's part (its pages sent as text) is never judged by its count.
 *   §5 the plan: ONE re-read (`rereadKey`, group read, the Reader's class and priority, the part's own input) for a
 *      part that read no page; the join then reads the re-read's reply in the part's place, and a second failure (no
 *      page again, or a failed call) joins on the first reply — never a third call, never a failed part, never a part
 *      that read; deterministic in the rows.
 *   §6 the join over the planned parts: the re-read's units under the part's own key (bench, uncovered); group closure
 *      with the re-read in the upload's DAG (`concept-team-shapes.ts › templateShape`, `concept-team-dag.ts › groupClosureViolations`).
 */
// SECTIONS (grep "^// §"):
//   §1 the floor · §2 the count · §3 the anchors · §4 a small part · §5 the plan · §6 the join
import type { KnowledgePage, ReaderReply, ReaderUnitReply } from "../src/lib/concepts/concept-knowledge";
import { READER_UNREAD, anchorsOffPart, planRereads, readerUnreadFloor, unreadReasons, type RereadPart } from "../src/lib/concepts/concept-reader-reread";
import { C1_KEY, GROUP, UPLOAD_PRIORITY, groupClosureViolations, readerKey, rereadKey } from "../src/lib/concepts/concept-team-dag";
import { templateShape } from "../src/lib/concepts/concept-team-shapes";
import { PRIORITY_CLASS } from "../src/lib/concepts/concept-team-contract";
import { reduceReader } from "../src/lib/concepts/concept-reader-join";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A page of a statistics lecture. */
function page(sourceId: string, n: number, title: string, text: string, extra: Partial<KnowledgePage> = {}): KnowledgePage {
  return { sourceId, page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).filter(Boolean).length, ...extra };
}
// Source S1, eight pages: p5 a picture body (its title alone in the text layer), p6 textless.
const S1: KnowledgePage[] = [
  page("S1", 1, "Deskriptive Statistik", "Vorlesung 3: Streuungsmaße"),
  page("S1", 2, "Varianz", "Varianz\nDie Varianz ist die mittlere quadrierte Abweichung der Messwerte vom Mittelwert.\nSie wird in quadrierten Einheiten angegeben."),
  page("S1", 3, "Standardabweichung", "Standardabweichung\nDie Standardabweichung ist die Wurzel aus der Varianz.\nSie hat dieselbe Einheit wie die Messwerte."),
  page("S1", 4, "Spannweite", "Spannweite\nDie Spannweite ist die Differenz zwischen dem größten und dem kleinsten Messwert.\nEinzelne Ausreißer verändern sie deutlich.\n"
    + "Die Spannweite wird in vielen einführenden Lehrbüchern der Statistik als erstes und zugleich einfachstes Streuungsmaß einer Verteilung vorgestellt, weil sie sich ohne jede weitere Rechnung ablesen lässt."),
  page("S1", 5, "Boxplot", "Boxplot", { pictureBody: true, bodySparse: true }),
  page("S1", 6, "", "", { textless: true, words: 0 }),
  page("S1", 7, "Interquartilsabstand", "Interquartilsabstand\nDer Interquartilsabstand ist die Differenz zwischen dem dritten und dem ersten Quartil.\nEr umfasst die mittlere Hälfte aller Messwerte."),
  page("S1", 8, "Literatur", "Bortz und Schuster (2010): Statistik für Human- und Sozialwissenschaftler."),
];
// Source S2, twelve pages — a part of `countPages` and more: one term a page, its title, then its definition.
const TERMS: [string, string][] = [
  ["Mittelwert", "Der Mittelwert ist die Summe der Messwerte geteilt durch ihre Anzahl."], ["Median", "Der Median teilt die geordneten Messwerte in zwei Hälften."],
  ["Modus", "Der Modus ist der am häufigsten vorkommende Messwert."], ["Quantil", "Ein Quantil trennt einen Anteil der geordneten Messwerte ab."],
  ["Schiefe", "Die Schiefe beschreibt die Asymmetrie einer Verteilung."], ["Kurtosis", "Die Kurtosis beschreibt die Wölbung einer Verteilung."],
  ["Kovarianz", "Die Kovarianz misst den gemeinsamen linearen Zusammenhang zweier Variablen."], ["Korrelation", "Die Korrelation ist die standardisierte Kovarianz zweier Variablen."],
  ["Regression", "Die Regression sagt eine Variable aus einer anderen vorher."], ["Residuum", "Das Residuum ist die Abweichung eines Messwerts von seiner Vorhersage."],
  ["Determinationskoeffizient", "Der Determinationskoeffizient ist der Anteil der erklärten Varianz."], ["Konfidenzintervall", "Ein Konfidenzintervall überdeckt den wahren Parameter mit einer festen Wahrscheinlichkeit."],
];
const S2: KnowledgePage[] = TERMS.map(([title, line], i) => page("S2", i + 1, title, `${title}\n${line}`));

const unit = (key: string, name: string, pages: string, anchor: string, extra: Partial<ReaderUnitReply> = {}): ReaderUnitReply => ({
  key, topic: "T1", name, kind: "Begriff", kern: "nein", tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages, anchor, emphasis: "-",
  dependsOn: [], confusableWith: [], existing: "-", ...extra,
});
const reply = (units: ReaderUnitReply[], extra: Partial<ReaderReply> = {}): ReaderReply => ({
  map: null, topics: [{ key: "T1", title: "Streuungsmaße", summary: "Wie stark Messwerte streuen." }], units, figures: [], hints: [], lastPageRead: null, ...extra,
});
// What a read of p1–8 names: every anchor is a slide line.
const READ = reply([
  unit("U1", "Varianz", "2", "„Die Varianz ist die mittlere quadrierte Abweichung der Messwerte vom Mittelwert.“", { kern: "ja", tier: "T1" }),
  unit("U2", "Standardabweichung", "3", "„Die Standardabweichung ist die Wurzel aus der Varianz.“", { kern: "ja", tier: "T1" }),
  unit("U3", "Spannweite", "4", "„Die Spannweite ist die Differenz zwischen dem größten und dem kleinsten Messwert.“"),
  unit("U4", "Interquartilsabstand", "7", "„Der Interquartilsabstand ist die Differenz zwischen dem dritten und dem ersten Quartil.“"),
], { lastPageRead: 8 });
// What a call that saw only the PAGE_INDEX names: sentences of its own, on no slide (run 8's reader:2).
const INVENTED = reply([
  unit("U1", "Varianzanalyse", "2", "„Die Varianzanalyse vergleicht die Mittelwerte von mehr als zwei Gruppen.“", { kern: "ja", tier: "T1" }),
  unit("U2", "Standardfehler", "3", "„Der Standardfehler schätzt die Streuung des Stichprobenmittelwerts.“", { kern: "ja", tier: "T1" }),
  unit("U3", "Variationskoeffizient", "4", "„Der Variationskoeffizient teilt die Standardabweichung durch den Mittelwert.“"),
  unit("U4", "Quartile", "7", "„Quartile teilen eine geordnete Verteilung in vier gleich große Teile.“"),
], { lastPageRead: 8 });
// …or its units anchored on their page titles, which locate (run 3's reader:0).
const TITLED = reply(READ.units.map((u) => ({ ...u, anchor: `„${u.name}“` })), { lastPageRead: 8 });
// A read of S2: four of its definitions.
const READ2 = reply([1, 4, 7, 10].map((n) => unit(`U${n}`, TERMS[n - 1][0], String(n), `„${TERMS[n - 1][1]}“`)), { lastPageRead: 12 });
const part = (key: string, pages: [number, number], r: ReaderReply | null, call: RereadPart["call"], input: Record<string, unknown> = {}, sourceId = "S1"): RereadPart =>
  ({ key, sourceId, pages, reply: r, call, input: { uploadId: "up-1", sourceId, pages, part: 0, parts: 1, mode: "new", ...input } });
const abo = (inputTokens: number) => ({ provider: "abo", inputTokens });
/** A read's Abo count over `n` pages as runs 1–8 measured it: ≈ 18.7k + 25 a PAGE_INDEX line + 781 (least dense) or 1,263 a page. */
const readCount = (n: number, perPage: number) => 18_700 + (25 + perPage) * n;

// §1 the floor
console.log("the unread floor (READER_UNREAD, readerUnreadFloor)");
{
  check("19,500 + 400 a page: 28,700 for 23 pages, 29,100 for 24, 31,500 for a full part of 30, 23,500 for ten, 19,900 for one, 19,500 for none",
    readerUnreadFloor(23) === 28_700 && readerUnreadFloor(24) === 29_100 && readerUnreadFloor(30) === 31_500 && readerUnreadFloor(10) === 23_500
    && readerUnreadFloor(1) === 19_900 && readerUnreadFloor(0) === 19_500 && readerUnreadFloor(-3) === 19_500, [readerUnreadFloor(23), readerUnreadFloor(1)]);
  check("both live unread counts stay under it, ≥ 9k below: run 8's reader:2 (19,311 for 23 pages), run 3's reader:0 (19,534 for 24)",
    19_311 + 9_000 < readerUnreadFloor(23) && 19_534 + 9_000 < readerUnreadFloor(24));
  check("every live count of a part that read passes it, ≥ 8.5k above: 37,281 (run 5, 23 pages, the least), 38,100 (run 7, 24), 51,098 (run 4, pro)",
    37_281 >= readerUnreadFloor(23) + 8_500 && 38_100 >= readerUnreadFloor(24) + 8_500 && 51_098 >= readerUnreadFloor(24));
  check("…from `countPages` (10) on even a read at the least dense 781 a page passes it (26,760 for 10 pages); under it the count alone is never judged",
    READER_UNREAD.countPages === 10 && readCount(10, 781) > readerUnreadFloor(10) && readCount(1, 781) < readerUnreadFloor(1));
  check("…and both live unread counts hold agy's prompt (≥ half the prompt tokens), so they are judged",
    19_311 >= READER_UNREAD.promptTokens / 2 && 19_534 >= READER_UNREAD.promptTokens / 2 && READER_UNREAD.minAnchors === 3);
}

// §2 the count
console.log("the count: only an Abo count with agy's prompt is judged, alone only from countPages on (unreadReasons)");
{
  const why = (call: RereadPart["call"], r: ReaderReply | null = READ2, pages: [number, number] = [1, 12]) => unreadReasons(part("reader:0", pages, r, call, {}, "S2"), call, S2);
  check("a twelve-page part, its anchors on body lines: an Abo count under the floor of the pages sent is one reason, the count, the floor and the pages",
    eq(why(abo(19_311)), ["19311 input tokens < 24300 for 12 page(s)"]), why(abo(19_311)));
  check("at the floor or over it: read", !why(abo(24_300)).length && !why(abo(45_858)).length && why(abo(24_299)).length === 1);
  check("the API sends the file inline, Muse too: never judged", !why({ provider: "api", inputTokens: 19_311 }).length && !why({ provider: "muse", inputTokens: 19_311 }).length);
  check("the scripted stand-in counts its request text alone (≈ 6k): under half the prompt tokens, not judged; at half (9,750), judged",
    !why(abo(6_000)).length && !why(abo(9_749)).length && why(abo(9_750)).length === 1);
  check("no count, no served call, a provider without a count: not judged", !why(null).length && !why(undefined).length && !why({ provider: "abo", inputTokens: null }).length);
  check("a part without a reply (its call failed) is never judged, whatever its count", !why(abo(19_311), null).length);
  check("the pages sent are the source's pages in the range: [1, 14] of the twelve-page source sends 12 → floor 24,300; [5, 14] sends 8, under `countPages`: its count alone says nothing",
    eq(why(abo(24_299), READ2, [1, 14]), ["24299 input tokens < 24300 for 12 page(s)"]) && !why(abo(24_300), READ2, [1, 14]).length && !why(abo(19_311), READ2, [5, 14]).length);
}

// §3 the anchors
console.log("the anchors: on the part's own text-layer pages, „most“ of at least three, on a body line or a title (anchorsOffPart)");
{
  check("a part that read: 4 anchors checked, 0 off, 4 on a body line; no reason", eq(anchorsOffPart(part("reader:0", [1, 8], READ, null), S1), { checked: 4, off: 0, body: 4 })
    && !unreadReasons(part("reader:0", [1, 8], READ, null), null, S1).length);
  check("invented sentences: 4 of 4 off → the reason names them and the range",
    eq(unreadReasons(part("reader:0", [1, 8], INVENTED, null), null, S1), ["4 of 4 anchors on no page of 1–8"]));
  check("[review COR-1] anchors on their page titles locate — none off — but none stands on a body line (run 3's reader:0: 11 of 12 on titles, 0 on a body line)",
    eq(anchorsOffPart(part("reader:0", [1, 8], TITLED, null), S1), { checked: 4, off: 0, body: 0 }) && !unreadReasons(part("reader:0", [1, 8], TITLED, null), null, S1).length);
  const mixed = (n: number) => reply([...INVENTED.units.slice(0, n), ...READ.units.slice(n)]);
  check("half off is no majority: 2 of 4 → read", eq(anchorsOffPart(part("reader:0", [1, 8], mixed(2), null), S1), { checked: 4, off: 2, body: 2 })
    && !unreadReasons(part("reader:0", [1, 8], mixed(2), null), null, S1).length);
  check("3 of 4 off → the reason", eq(unreadReasons(part("reader:0", [1, 8], mixed(3), null), null, S1), ["3 of 4 anchors on no page of 1–8"]));
  const few = reply(INVENTED.units.slice(0, 2));
  check("fewer than minAnchors checked (2 of 2 off) say nothing", eq(anchorsOffPart(part("reader:0", [1, 8], few, null), S1), { checked: 2, off: 2, body: 0 })
    && !unreadReasons(part("reader:0", [1, 8], few, null), null, S1).length);
  const pictured = reply([...INVENTED.units.slice(0, 2), unit("U5", "Boxplot", "5", "„Die Box umfasst die mittleren 50 % der Werte.“"),
    unit("U6", "Histogramm", "6", "„Jeder Balken zeigt eine Klasse der Messwerte.“"), unit("U7", "Median", "5–6", "„Der Median teilt die Werte in zwei Hälften.“")]);
  check("an anchor on a picture body or a textless page is not checked (a read off the picture is no layer line): 2 checked, 2 off, no reason",
    eq(anchorsOffPart(part("reader:0", [1, 8], pictured, null), S1), { checked: 2, off: 2, body: 0 }) && !unreadReasons(part("reader:0", [1, 8], pictured, null), null, S1).length);
  const dashes = reply([...INVENTED.units.slice(0, 2), unit("U5", "Spannweite", "4", "-"), unit("U6", "Quartil", "7", ""), unit("U7", "Streuung", "2", "„-“")]);
  check("„-“ and empty anchors are not counted", eq(anchorsOffPart(part("reader:0", [1, 8], dashes, null), S1), { checked: 2, off: 2, body: 0 }));
  check("an anchor that stands only outside the part's range is off for it (p7's line in a part of p1–4)",
    eq(anchorsOffPart(part("reader:0", [1, 4], reply([READ.units[0], READ.units[1], READ.units[3]]), null), S1), { checked: 3, off: 1, body: 2 })
    && eq(anchorsOffPart(part("reader:0", [1, 4], reply([READ.units[3], { ...READ.units[3], key: "U5" }, READ.units[0]]), null), S1), { checked: 3, off: 2, body: 1 }));
  const long = unit("U5", "Spannweite", "4", "„Die Spannweite wird in vielen einführenden Lehrbüchern der Statistik als erstes und zugleich einfachstes Streuungsmaß einer "
    + "Verteilung vorgestellt, weil sie sich ohne jede weitere Rechnung aus den beiden extremen Werten bestimmen lässt und keinerlei Annahmen braucht.“");
  check("an anchor is located by its first ANCHOR_MAX_WORDS words, as the join locates it (a 37-word anchor whose first 25 stand on p4)",
    eq(anchorsOffPart(part("reader:0", [1, 8], reply([long, READ.units[0], READ.units[1]]), null), S1), { checked: 3, off: 0, body: 3 }));
  check("a unit cited outside the range is checked over the whole range and found there (PAGES 40, p3's line)",
    eq(anchorsOffPart(part("reader:0", [1, 8], reply([{ ...READ.units[1], pages: "40" }]), null), S1), { checked: 1, off: 0, body: 1 }));
  check("another source's page is never the part's (the same line on S2 p2 does not count)",
    eq(anchorsOffPart({ ...part("reader:0", [1, 8], READ, null), sourceId: "S2" }, [...S1, ...S1.map((p) => ({ ...p, sourceId: "S3" }))]), { checked: 0, off: 0, body: 0 }));
  check("both criteria name their reason together", eq(unreadReasons(part("reader:0", [1, 8], INVENTED, abo(19_311)), abo(19_311), S1),
    ["19311 input tokens < 22700 for 8 page(s), none of 4 anchor(s) on a body line", "4 of 4 anchors on no page of 1–8"]));
}

// §4 a small part
console.log("[review COR-1] a part under countPages: its count needs anchors none of which stands on a body line");
{
  const own = (from: number, to: number, r: ReaderReply) => reply(r.units.filter((u) => Number(u.pages) >= from && Number(u.pages) <= to));
  const sizes: [number, number][] = [[2, 4], [3, 7], [1, 8]];
  const counts = (n: number) => [readCount(n, 781), readCount(n, 1_263), 19_311];
  const verdicts = sizes.flatMap(([from, to]) => counts(S1.filter((p) => p.page >= from && p.page <= to).length).map((n) => {
    const p = part("reader:rest:S1", [from, to], own(from, to, READ), abo(n), { mode: "rest" });
    return { range: `${from}–${to}`, n, why: unreadReasons(p, p.call, S1), tasks: planRereads([p], S1).tasks.length };
  }));
  check("a read 3-, 5- and 8-page part (its anchors on body lines) is never re-read: at a read's count (781 and 1,263 a page) and even under the floor (19,311)",
    verdicts.length === 9 && verdicts.every((v) => !v.why.length && !v.tasks), verdicts.filter((v) => v.why.length || v.tasks));
  const titled = part("reader:0", [1, 8], TITLED, abo(19_534));
  check("its units anchored on their page titles, its count under the floor (run 3's reader:0 in small): re-read, the reason names both",
    eq(unreadReasons(titled, titled.call, S1), ["19534 input tokens < 22700 for 8 page(s), none of 4 anchor(s) on a body line"])
    && eq(planRereads([titled], S1).tasks.map((t) => t.key), ["reader:0:r1"]));
  check("…over the floor, never; one anchor on a body line among the titles is a read",
    !unreadReasons(titled, abo(22_700), S1).length && !unreadReasons({ ...titled, reply: reply([READ.units[0], ...TITLED.units.slice(1)]) }, titled.call, S1).length);
  check("…no checkable anchor (no unit, or anchors only on picture pages): its count alone says nothing",
    !unreadReasons(part("reader:0", [1, 8], reply([]), abo(19_311)), abo(19_311), S1).length
    && !unreadReasons(part("reader:0", [5, 6], reply([unit("U5", "Boxplot", "5", "„Die Box umfasst die mittleren 50 % der Werte.“")]), abo(19_311)), abo(19_311), S1).length);
  const word = (r: ReaderReply, n: number, format: string) => planRereads([part("reader:0", [1, 12], r, abo(n), {}, "S2")], S2, [{ id: "S2", format }]).tasks.length;
  check("a Word source's part — its pages sent as text, its count is its text — is never judged by its count; by its anchors it still is; a PDF's is",
    word(READ2, 19_311, "docx") === 0 && word(reply(INVENTED.units.map((u, i) => ({ ...u, pages: String(i + 1) }))), 60_000, "docx") === 1
    && word(READ2, 19_311, "pdf") === 1 && planRereads([part("reader:0", [1, 12], READ2, abo(19_311), {}, "S2")], S2).tasks.length === 1);
}

// §5 the plan
console.log("the plan: one re-read, then the join reads its reply (planRereads)");
const P0 = part("reader:0", [1, 4], reply(READ.units.slice(0, 3), { lastPageRead: 4 }), abo(45_858), { part: 0, parts: 3 });
const P1 = part("reader:1", [4, 7], INVENTED, abo(19_311), { part: 1, parts: 3 });
const P2 = part("reader:2", [8, 8], null, null, { part: 2, parts: 3 });
const READ1 = reply(READ.units.slice(2), { lastPageRead: 8 });
{
  check("rereadKey: the part key + „:r1“, a source's rest part too; a re-read gets none",
    rereadKey("reader:1") === "reader:1:r1" && rereadKey("reader:rest:S1") === "reader:rest:S1:r1" && rereadKey("reader:1:r1") === null);
  const one = planRereads([P0, P1, P2], S1);
  check("pass 1: ONE re-read, for reader:1 only (reader:0 read, reader:2 failed — never re-read)", eq(one.tasks.map((t) => t.key), ["reader:1:r1"]), one.tasks);
  check("…a reader task of group read, the Reader's class and priority, reader:1's own input (same pages, part and mode)",
    one.tasks[0]?.role === "reader" && one.tasks[0].groupKey === GROUP.read && one.tasks[0].priorityClass === PRIORITY_CLASS.uploadFirst
    && one.tasks[0].priority === UPLOAD_PRIORITY.reader && eq(one.tasks[0].input, P1.input) && one.tasks[0].deps === undefined, one.tasks[0]);
  check("…its warning names both reasons; the parts stay as they are until the re-read ends",
    eq(one.warnings, ["reader part reader:1 read no page (19311 input tokens < 21100 for 4 page(s), none of 4 anchor(s) on a body line; 4 of 4 anchors on no page of 4–7) — read once more as reader:1:r1"])
    && one.parts.length === 3 && one.parts[0] === P0 && one.parts[1] === P1 && one.parts[2] === P2, one.warnings);
  check("deterministic: the same rows in another order plan the same re-read", eq(planRereads([P2, P1, P0], S1).tasks, one.tasks));
  check("every part read: no task, no warning, the parts themselves", (() => { const x = planRereads([P0], S1); return !x.tasks.length && !x.warnings.length && x.parts[0] === P0; })());

  const R1 = (r: ReaderReply | null, call: RereadPart["call"]) => ({ ...part("reader:1:r1", [4, 7], r, call, { part: 1, parts: 3 }) });
  const read = planRereads([P0, P1, P2, R1(READ1, abo(44_874))], S1);
  const joined = read.parts.find((p) => p.key === "reader:1");
  check("pass 2, the re-read read: no task; reader:1 joins with the re-read's reply (the first discarded) under its own key, pages and input",
    !read.tasks.length && eq(read.parts.map((p) => p.key), ["reader:0", "reader:1", "reader:2"]) && joined?.reply === READ1
    && eq(joined?.pages, [4, 7]) && joined?.input === P1.input && read.parts[0] === P0, read.parts.map((p) => p.key));
  check("…with a warning", eq(read.warnings, ["reader part reader:1 read again as reader:1:r1: its reply replaces the one that read no page"]), read.warnings);
  const twice = planRereads([P0, P1, P2, R1(INVENTED, abo(19_402))], S1);
  check("pass 2, no page again: no third call; reader:1 joins on its first reply, with a warning naming the re-read's reasons",
    !twice.tasks.length && twice.parts.find((p) => p.key === "reader:1") === P1
    && eq(twice.warnings, ["reader part reader:1 read no page twice (reader:1:r1: 19402 input tokens < 21100 for 4 page(s), none of 4 anchor(s) on a body line; 4 of 4 anchors on no page of 4–7) — it joins on its first reply"]),
    twice.warnings);
  const failed = planRereads([P0, P1, P2, R1(null, null)], S1);
  check("pass 2, the re-read's call failed: reader:1 joins on its first reply, with a warning",
    !failed.tasks.length && failed.parts.find((p) => p.key === "reader:1") === P1
    && eq(failed.warnings, ["reader part reader:1:r1 failed — reader:1 joins on its first reply, which read no page"]), failed.warnings);
  const tokensOnly = part("reader:0", [1, 12], READ2, abo(19_534), {}, "S2");
  check("run 3's case on a part of twelve pages — anchors that locate, a count under the floor: re-read (the count alone)",
    eq(planRereads([tokensOnly], S2).tasks.map((t) => t.key), ["reader:0:r1"]));
  const anchorsOnly = part("reader:0", [1, 8], INVENTED, { provider: "api", inputTokens: 60_000 });
  check("…and anchors on no page with a count that passes (or none to judge): re-read (the anchors alone)",
    eq(planRereads([anchorsOnly], S1).tasks.map((t) => t.key), ["reader:0:r1"]));
  const rest = part("reader:rest:S1", [4, 8], INVENTED, abo(19_311), { mode: "rest" });
  check("a source's rest part that read no page gets its own re-read", eq(planRereads([P0, rest], S1).tasks.map((t) => t.key), ["reader:rest:S1:r1"]));
}

// §6 the join
console.log("the join over the planned parts: the re-read's units under the part's own key");
{
  const R1 = part("reader:1:r1", [4, 7], READ1, abo(44_874), { part: 1, parts: 3 });
  const planned = planRereads([P0, P1, P2, R1], S1);
  const join = reduceReader(planned.parts, { pages: S1, kernCap: 3 });
  const names = join.units.map((u) => u.name);
  check("K1 holds the re-read's units (Interquartilsabstand from p7) and none of the first reply's (Varianzanalyse, Quartile)",
    names.includes("Interquartilsabstand") && !names.includes("Varianzanalyse") && !names.includes("Quartile"), names);
  check("…the bench and the uncovered ranges name the parts, never the re-read: reader:2 failed, so p8 stays uncovered",
    join.kernBench.every((b) => !b.part.endsWith(":r1")) && eq(join.uncovered, [{ sourceId: "S1", from: 8, to: 8 }]), [join.kernBench, join.uncovered]);
  const asRun = reduceReader([P0, P1, P2], { pages: S1, kernCap: 3 });
  const twice = reduceReader(planRereads([P0, P1, P2, { ...R1, reply: INVENTED, call: abo(19_311) }], S1).parts, { pages: S1, kernCap: 3 });
  check("a second failure joins exactly as the run without a re-read would have", eq(twice, asRun));

  // The upload's shape with a re-read: the joining part (reader:1) enqueues reader:0:r1 in group read, and the re-read,
  // ending last, joins — so the rest part and the builders are its follow-ups. c1 waits for groups read and build.
  const shape = templateShape("upload");
  const rr = rereadKey(readerKey(0)) as string;
  const withReread = [...shape.map((n) => (n.createdBy === readerKey(1) ? { ...n, createdBy: rr } : n)), { key: rr, groupKey: GROUP.read, createdBy: readerKey(1) }];
  check("group closure holds with the re-read: c1 cannot open before it, nor before the builders its join enqueues",
    groupClosureViolations(withReread).length === 0 && shape.some((n) => n.key === C1_KEY) && withReread.filter((n) => n.createdBy === rr).length >= 4,
    groupClosureViolations(withReread));
  check("…while a re-read enqueued by c1 itself would grow group read after c1 may open (the check bites)",
    groupClosureViolations([...shape, { key: rr, groupKey: GROUP.read, createdBy: C1_KEY }]).some((v) => v.includes(rr)));
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconcept reader re-read: all checks passed");
