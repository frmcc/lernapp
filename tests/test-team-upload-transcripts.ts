// @suite teamupload
/**
 * The transcript guard of P9d through the REAL upload DAG (live-run Must 1 and Should 2, Should 8;
 * the pure half: tests/test-team-transcribe-guard.ts) — fifth file of `npm run test:teamupload` (the
 * harness: tests/team-upload-harness.ts). Statistics only (root rule 12).
 *
 * A six-page deck with three picture slides, each with a title of its own in the text layer and its
 * body only in the picture; the Reader skips the title slide, the literature and the middle picture.
 * The transcriber's first reply is another lecture's text (no page's title in it): the guard rejects
 * it whole — nothing of it is written, its pages are noted rejected — and the part is read again as
 * ONE group of its three pages (group read, `split`; [P9e] the skipped one rides along); the group's
 * faithful reply is written, the builders (waiting for the read group) quote it, its facts are image
 * facts, and the long transcripts make their pages content pages of the coverage — [P9e, Must 5] the
 * skipped picture's too: its transcript says something, so it stays, its skip is lifted and a gap
 * build takes the page. Then a part a content-safety block fails on its first attempt is read again
 * as a group; a group rejected and then blocked has its unskipped pages read alone, once each, then
 * leaves them on the figure path; [P9e] a group whose Abo count stays under the unread floor has its
 * pages read alone. Last, the store's settling of a skipped page's transcript (the join's).
 */
// SECTIONS (grep "    // §"):
//   §1 an invented reply, rejected and read again · §2 a content-safety block · §3 a group that fails · §3b under the floor · §4 skipped pages
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { ManualClock, T0, check, finish, openWorld } from "./team-upload-harness";
import { block, fact, png } from "./team-upload-p9b-fixtures";

/* ── the deck: three picture slides under titles of their own ─────────────────────────── */

const SLIDES: { title: string; lines: string[]; picture?: true }[] = [
  { title: "Streuungsmaße", lines: ["Vorlesung 5"] },
  { title: "Varianz", lines: [
    "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.",
    "Sie wird in quadrierten Einheiten der Messwerte angegeben.",
    "Die Wurzel aus der Varianz ist die Standardabweichung.",
  ] },
  { title: "Boxplot der Klausurpunkte im Semester", lines: [], picture: true },
  { title: "Histogramm der Lernzeiten pro Woche", lines: [], picture: true },
  { title: "Streudiagramm von Lernzeit und Punkten", lines: [], picture: true },
  { title: "Literatur", lines: ["Bortz und Schuster (2010): Statistik für Human- und Sozialwissenschaftler."] },
];
/** What the pictures print (the transcriber copies the title first, rule 7). */
const BOX = ["Die Box umfasst die mittleren 50 % der Klausurpunkte", "Median | 42"];
const SCATTER = [
  "Jeder Punkt steht für eine Person mit zwei Messwerten",
  "Je länger die Lernzeit, desto höher liegen die Punkte im Mittel",
  "Ein einzelner Ausreißer liegt weit unter der Punktwolke der anderen Personen",
  "Der Zusammenhang wirkt linear und positiv über den ganzen Bereich der Lernzeit",
];
/** [P9e] The skipped picture's body: the Reader saw only its title („Bild ohne Text“), the picture says a lot. */
const HISTOGRAM = [
  "Jeder Balken zeigt, wie viele Personen in einer Klasse der Lernzeit liegen",
  "Die meisten Personen lernen zwischen vier und sechs Stunden pro Woche",
  "Nach rechts läuft die Verteilung flach aus, wenige lernen mehr als zehn Stunden",
  "Die Klassenbreite beträgt in allen Balken genau eine Stunde",
];
const title = (page: number) => SLIDES[page - 1].title;

async function deck(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), picture = await doc.embedPng(png(16, 10));
  // Each picture at its own place: one image painted alike on most text pages would be their template (a logo).
  for (const [n, s] of SLIDES.entries()) {
    const p = doc.addPage([960, 540]);
    p.drawText(s.title, { x: 60, y: 470, size: 30, font });
    s.lines.forEach((l, i) => p.drawText(l, { x: 60, y: 400 - 40 * i, size: 18, font }));
    if (s.picture) p.drawImage(picture, { x: 120 + 60 * n, y: 60, width: 520, height: 340 });
  }
  return doc.save();
}

/* ── the inline replies ───────────────────────────────────────────────────────────────── */

const unit = (key: string, name: string, kern: boolean, tier: string, page: number, anchor: string) => block("UNIT", [
  ["KEY", key], ["TOPIC", "T1"], ["NAME", name], ["KIND", "Begriff"], ["KERN", kern ? "ja" : "nein"], ["TRICKY", "nein"], ["TIER", tier], ["PRECISION", "nein"],
  ["SET_LIKE", "nein"], ["PAGES", page], ["ANCHOR", `„${anchor}“`], ["EMPHASIS", "-"], ["DEPENDS_ON", "-"], ["CONFUSABLE_WITH", "-"], ["EXISTING", "-"],
]);
const READER = [
  block("MAP", [["MATERIAL_LANGUAGE", "Deutsch"], ["DISCIPLINE", "statistics"], ["SUBFIELD", "Deskriptive Statistik"], ["MODULE_FIT", "ja"],
    ["ARGUMENT", "\n- definition: Die Varianz misst die Streuung [S. 2]"], ["NOTATION", "s²"], ["SKIP", "S. 1: Titelfolie; S. 4: Bild ohne Text; S. 6: Literatur"]]),
  block("TOPIC", [["KEY", "T1"], ["TITLE", "Streuungsmaße"], ["SUMMARY", "Varianz, Boxplot und Streudiagramm zeigen die Streuung von Messwerten."]]),
  unit("U1", "Varianz", true, "T1", 2, SLIDES[1].lines[0]), unit("U2", "Boxplot", false, "T2", 3, title(3)), unit("U3", "Streudiagramm", false, "T2", 5, title(5)),
  block("SUMMARY", [["UNITS", 3], ["FIGURES", 0], ["LAST_PAGE_READ", 6]]),
].join("\n");
const transcript = (pages: { page: number; lines: string[] }[]) =>
  [...pages.map((p) => block("TRANSCRIPT", [["PAGE", p.page], ["TEXT", `\n${p.lines.join("\n")}`]])), block("SUMMARY", [["PAGES", pages.length]])].join("\n");
/** Another lecture's slides: no page's title in them (the live run's invented part). */
const INVENTED = transcript([
  { page: 3, lines: ["Regressionsgerade", "- Steigung b und Achsenabschnitt a"] },
  { page: 4, lines: ["Residuen", "- beobachtet minus vorhergesagt"] },
  { page: 5, lines: ["Bestimmtheitsmaß R^2", "- Anteil erklärter Varianz"] },
]);
/** The re-read group (pages 3–5; page 4 is the Reader's skip): header-less deck, so the title first. */
const FAITHFUL = transcript([{ page: 3, lines: [title(3), ...BOX] }, { page: 4, lines: [title(4), ...HISTOGRAM] }, { page: 5, lines: [title(5), ...SCATTER] }]);
const BLOCKED = "!throw Antigravity CLI error: Your previous response was blocked by content safety filters: The generated content was filtered";
const BUILD = [
  fact("F1", "U1", "definition", "definition", "T1", "Varianz", "ist", "die mittlere quadrierte Abweichung vom Mittelwert", 2, SLIDES[1].lines[0]),
  // Printed only in the pictures: the transcript's lines are the anchors (anchorKind image).
  fact("F2", "U2", "properties", "property", "T2", "Die Box", "umfasst", "die mittleren 50 % der Klausurpunkte", 3, BOX[0]),
  fact("F3", "U3", "properties", "property", "T2", "Jeder Punkt", "steht für", "eine Person mit zwei Messwerten", 5, SCATTER[0]),
  ...["U1", "U2", "U3"].map((u) => block("UNIT_STATUS", [["KEY", u], ["FACTS", "-"], ["EMPTY", "example"], ["NOTE", "-"]])),
  block("SUMMARY", [["FACTS", 3], ["UNITS", 3]]),
].join("\n");
/** [P9e] The gap build over the skipped picture whose transcript stayed: a unit of its own, an image fact. */
const GAP_BUILD = [
  "===NEW_UNIT_START===", "KEY: NU1", "TOPIC: T1", "NAME: Histogramm", "KIND: Begriff", "TIER: T2", "PAGES: 4", "===NEW_UNIT_END===",
  fact("F1", "NU1", "properties", "property", "T2", "Jeder Balken", "zeigt", "wie viele Personen in einer Klasse der Lernzeit liegen", 4, HISTOGRAM[0]),
  block("SUMMARY", [["FACTS", 1], ["UNITS", 1]]),
].join("\n");
/** Only a gap call carries the GAP_PAGES block's end line (the pair names its opening only). */
const GAP_CALL = "builder:~<<<END GAP_PAGES>>>";

const SENTENCES = [...SLIDES.flatMap((s) => s.lines), ...BOX, ...SCATTER, ...HISTOGRAM];
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-zäöüß0-9]+/).filter((w) => w.length > 3));
/** The verifier: SUPPORTED with the sentence a claim came from. */
function verifierReply(text: string): string {
  const blocks = text.split("<<<CLAIM>>>").slice(1);
  return [...blocks.map((b) => {
    const key = /KEY: (C\d+)/.exec(b)?.[1] ?? "C0";
    const cw = words(/CLAIM: ([^\n]+)/.exec(b)?.[1] ?? "");
    const best = [...SENTENCES].sort((a, c) => [...words(c)].filter((w) => cw.has(w)).length - [...words(a)].filter((w) => cw.has(w)).length)[0];
    return block("VERDICT", [["KEY", key], ["VERDICT", "SUPPORTED"], ["QUOTE", `„${best}“`], ["MISSING", "-"], ["WHY", "steht so auf der Folie"]]);
  }), block("SUMMARY", [["CLAIMS", blocks.length]])].join("\n");
}

async function main() {
  const w = await openWorld("team-upload-transcripts");
  const { prisma, model, mkUser, mkFile, upload } = w;
  try {
    const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { IMAGE_TEXT_MARK, applyTranscripts } = await import("../src/lib/concepts/concept-anchor");
    const { saveTranscripts, sourcePageFlags, uploadSkips } = await import("../src/lib/concepts/concept-knowledge-store");
    const { dropSkippedTranscripts } = await import("../src/lib/concepts/concept-transcript-store");
    const roleOf = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    const bytes = await deck();
    type Seen = { role: string; text: string };
    /** The harness model with this deck's verifier; every request as the model saw it. `tokens` [P9e]:
     *  the input count the n-th transcriber call reports (null: the stand-in's own, its request text). */
    const world = (clock: ManualClock, script: Record<string, string>, tokens: (n: number) => number | null = () => null) => {
      const base = model(clock, script, { reader: 20_000, transcriber: 15_000, builder: 30_000, verifier: 10_000 });
      const seen: Seen[] = [];
      let transcribed = 0;
      const gen: TeamGenerate = async (call) => {
        const role = roleOf.get(call.stepLabel) ?? "?";
        seen.push({ role, text: call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n") });
        if (role === "transcriber") {
          const n = tokens(++transcribed), reply = await base.gen(call);
          return n === null || !reply.served ? reply : { ...reply, served: { ...reply.served, inputTokens: n } };
        }
        if (role !== "verifier") return base.gen(call);
        await call.throwIfCancelled();
        await clock.sleep(10_000);
        return { text: verifierReply(seen[seen.length - 1].text), served: null };
      };
      return { gen, seen };
    };
    /** `start`: the run's clock (the suite's runs share one login, whose background calls an hour are paced). */
    const runOf = async (script: Record<string, string>, tokens?: (n: number) => number | null, start = T0) => {
      const user = await mkUser();
      const clock = new ManualClock(start);
      const m = world(clock, { [GAP_CALL]: GAP_BUILD, ...script }, tokens);
      const { jobId } = await upload(user, clock, m.gen, { files: [mkFile("vl5-streuung.pdf", bytes)] });
      const source = await prisma.conceptSource.findFirst({ where: { userId: user, uploadId: jobId } });
      const tasks = new Map((await prisma.conceptTask.findMany({ where: { runId: jobId } })).map((t) => [t.key, t]));
      const page = async (n: number) => (await prisma.conceptSourcePage.findFirst({ where: { sourceId: source?.id, page: n } }))?.text ?? "";
      const run = await prisma.conceptRun.findUnique({ where: { id: jobId } });
      return { user, jobId, source: source!, tasks, page, run, m, part: `transcribe:${source?.id}:0` };
    };

    // §1 an invented reply, rejected and read again
    console.log("an invented reply: rejected whole, the part read again as a group, the group's faithful reply written");
    const a = await runOf({ "reader:#1": READER, "transcriber:#1": INVENTED, "transcriber:#2": FAITHFUL, "builder:default": BUILD });
    const stats = JSON.parse(a.source.stats ?? "{}") as { pictureBodyPages?: number[] };
    const part = a.tasks.get(a.part), group = a.tasks.get(`${a.part}:s0`);
    check("the three picture slides are picture bodies, read by ONE transcriber task beside the Reader",
      JSON.stringify(stats.pictureBodyPages) === "[3,4,5]" && JSON.stringify(JSON.parse(part?.input ?? "{}").pages) === "[3,4,5]", stats);
    const warnings = JSON.parse(part?.warnings ?? "[]") as string[];
    check("the invented reply fails on every page (no title carried): rejected whole with a warning naming each page, done — the run does not fail for it",
      part?.status === "done" && warnings.some((x) => x.startsWith("transcript rejected: pages 3 (text_layer_missing 0/3), 4 (text_layer_missing 0/4), 5 (text_layer_missing 0/3)")
        && x.endsWith("read again in 1 group(s)")), warnings);
    check("…the re-read: ONE group of pages 3–5 ([P9e] the Reader's skip 4 rides along), group read, split, same class and priority, done; no single read",
      group?.role === "transcriber" && group.groupKey === "read" && group.status === "done" && group.priority === part?.priority && group.priorityClass === part?.priorityClass
      && JSON.stringify(JSON.parse(group.input)) === JSON.stringify({ uploadId: a.jobId, sourceId: a.source.id, pages: [3, 4, 5], part: 0, parts: 1, split: true })
      && ![...a.tasks.keys()].some((k) => k.endsWith(":r1") || k.includes(":s1") || /:p\d+$/.test(k)), [...a.tasks.keys()].filter((k) => k.startsWith("transcribe")));
    const groupCall = a.m.seen.filter((s) => s.role === "transcriber")[1];
    check("the group's call attaches only its pages", !!groupCall?.text.includes("ATTACHED_PAGES: 3, 4, 5"), groupCall?.text.slice(0, 120));
    const [p3, p4, p5] = [await a.page(3), await a.page(4), await a.page(5)];
    check("nothing of the invented reply was written; the group's transcript stands below the mark, the title (in the text layer) not repeated",
      p3 === [title(3), IMAGE_TEXT_MARK, ...BOX].join("\n") && p5 === [title(5), IMAGE_TEXT_MARK, ...SCATTER].join("\n") && !/Regression|Residuen|Bestimmtheit/.test(p3 + p4 + p5), p3);
    const rowsOf = async (n: number) => (await prisma.conceptSourcePage.findFirst({ where: { sourceId: a.source.id, page: n } }))?.tableText ?? "";
    check("Must 6: the transcript's table row also stands in the page's table rows after the mark (a cell anchor finds it); a page without one keeps its rows",
      (await rowsOf(3)) === [IMAGE_TEXT_MARK, BOX[1]].join("\n") && (await rowsOf(5)) === "", { p3: await rowsOf(3), p5: await rowsOf(5) });
    const statsA = (await prisma.conceptSource.findUnique({ where: { id: a.source.id } }))?.stats;
    const flags = sourcePageFlags(statsA);
    const groupWarnings = JSON.parse(group?.warnings ?? "[]") as string[];
    check("[P9e, Must 5] the skipped picture keeps its transcript (it says something): page text below the mark, its skip lifted, named in the stats and a warning",
      p4 === [title(4), IMAGE_TEXT_MARK, ...HISTOGRAM].join("\n") && JSON.stringify((await uploadSkips(a.user, a.jobId)).map((s) => s.page).sort((x, y) => x - y)) === "[1,6]"
      && JSON.stringify(JSON.parse(statsA ?? "{}").skipKeptPages) === "[4]" && groupWarnings.includes("pages 4 skipped by the Reader — their transcript stays as page text, the skip is lifted"),
      { p4, groupWarnings });
    check("…the stats: transcribed 3, 4 and 5, none rejected (all three passed in the group)",
      JSON.stringify([...flags.transcribed]) === "[3,4,5]" && flags.transcriptRejected.size === 0, { t: [...flags.transcribed], r: [...flags.transcriptRejected] });
    const order = a.m.seen.map((s) => s.role);
    const build = a.m.seen.find((s) => s.role === "builder");
    check("the builders waited for the transcriber tasks reading their pages ([P9h4]) — the re-read group included — and quote the transcript",
      order.lastIndexOf("transcriber") < order.indexOf("builder") && !!build?.text.includes(`${IMAGE_TEXT_MARK}\n${BOX[0]}`), order);
    const facts = await prisma.conceptFact.findMany({ where: { userId: a.user, runId: a.jobId } });
    const imageFacts = facts.filter((f) => f.anchorKind === "image");
    const gapTask = a.tasks.get("gap:0");
    check("the facts read from the pictures are image facts (risk), verified — [P9e] the kept skipped page's one from the gap build that took it",
      imageFacts.length === 3 && imageFacts.every((f) => f.risk && f.status === "verified") && imageFacts.some((f) => f.page === 4 && f.buildTaskId === gapTask?.id),
      facts.map((f) => `${f.page}:${f.value}:${f.anchorKind}:${f.status}`));
    // [P9g revert, run 6] P9g's open-line rank also planned the half-built picture page 5 here ([4,5]); a page with a kept fact is covered again.
    check("…the page joined the gap plan as an ordinary page: one gap build, over page 4 alone (the covered pages 3 and 5 stay out)",
      JSON.stringify((JSON.parse(gapTask?.input ?? "{}") as { gapPages?: { page: number }[] }).gapPages?.map((p) => p.page)) === "[4]" && !a.tasks.has("gap:1"), gapTask?.input);
    const lecture = await prisma.conceptLecture.findFirst({ where: { userId: a.user, uploadId: a.jobId } });
    const cov = JSON.parse(lecture?.coverage ?? "{}") as { contentPages?: number; transcriptPages?: number; coveredPages?: number };
    check("Should 8: the long transcripts make their picture pages the deck's content pages (counted with their transcript, the short one not), both covered; the run ends done",
      cov.transcriptPages === 2 && cov.contentPages === 2 && cov.coveredPages === 2 && a.run?.status === "done", { cov, run: a.run?.status });

    // §2 a content-safety block
    console.log("a content-safety block: the part fails at once and is read again as a group (review P9D-FID-6)");
    {
      const { TEAM_TASK_ERRORS } = await import("../src/lib/concepts/concept-team-policy");
      const b = await runOf({ "reader:#1": READER, "transcriber:#1": BLOCKED, "transcriber:#2": FAITHFUL, "builder:default": BUILD });
      const failed = b.tasks.get(b.part), regroup = b.tasks.get(`${b.part}:s0`);
      const calls = b.m.seen.filter((s) => s.role === "transcriber");
      check("the block fails the part on its FIRST attempt (no second call with the same pages); ONE group of pages 3–5 reads them, and its transcript is written",
        failed?.status === "failed" && failed.error === TEAM_TASK_ERRORS.contentBlock && failed.attempts === 1 && calls.length === 2
        && !!calls[1]?.text.includes("ATTACHED_PAGES: 3, 4, 5")
        && regroup?.status === "done" && JSON.stringify(JSON.parse(regroup.input).pages) === "[3,4,5]" && (await b.page(3)).includes(IMAGE_TEXT_MARK),
        [...b.tasks.values()].filter((t) => t.role === "transcriber").map((t) => `${t.key}:${t.status}:${t.attempts}:${t.error}`));
      check("…the builders ran after the group, the run degrades (a failed task), never fails", b.run?.status === "degraded"
        && b.m.seen.map((s) => s.role).lastIndexOf("transcriber") < b.m.seen.map((s) => s.role).indexOf("builder"), b.run?.status);
    }

    // §3 a group that fails
    console.log("a group rejected, then blocked: its unskipped pages read alone once each, then they stay figure pages, no second split");
    let c: Awaited<ReturnType<typeof runOf>>;
    {
      c = await runOf({ "reader:#1": READER, "transcriber:#1": INVENTED, "transcriber:default": BLOCKED, "builder:default": BUILD });
      const groups = [...c.tasks.values()].filter((t) => t.role === "transcriber" && t.key !== c.part).sort((x, y) => x.key.localeCompare(y.key));
      const box = (await prisma.conceptFact.findMany({ where: { userId: c.user, runId: c.jobId } })).find((f) => f.value.startsWith("die mittleren 50"));
      check("[P9e] the group fails (blocked: at once); pages 3 and 5 are read alone (…:s0:p3, …:s0:p5, one page each, the skipped 4 not), blocked again; nothing more (no …:s0:s0, no :r1)",
        JSON.stringify(groups.map((t) => [t.key.slice(c.part.length), t.status, JSON.parse(t.input).pages])) === JSON.stringify([[":s0", "failed", [3, 4, 5]], [":s0:p3", "failed", [3]], [":s0:p5", "failed", [5]]])
        && c.m.seen.filter((x) => x.role === "transcriber").length === 4, groups.map((t) => `${t.key}:${t.status}`));
      check("…pages 3 and 5 keep no transcript; the picture's fact waits for his tap; the run degrades",
        !(await c.page(3)).includes(IMAGE_TEXT_MARK) && !(await c.page(5)).includes(IMAGE_TEXT_MARK) && box?.status === "figure_pending" && c.run?.status === "degraded",
        { box: box && [box.status, box.anchorKind], run: c.run?.status });
    }

    // §3b under the floor
    console.log("[P9e] a group whose Abo count stays under the unread floor: every page rejected, the unskipped ones read alone");
    let d: Awaited<ReturnType<typeof runOf>>;
    {
      d = await runOf({ "reader:#1": READER, "transcriber:#1": INVENTED, "transcriber:#2": INVENTED, "transcriber:default": FAITHFUL, "builder:default": BUILD },
        (n) => (n === 2 ? 8_100 : null), T0 + 2 * 3_600_000);
      const group = d.tasks.get(`${d.part}:s0`), warnings = JSON.parse(group?.warnings ?? "[]") as string[];
      check("the group read no attachment (8,100 input tokens for 3 pages, floor 10,250): every page rejected as unread, a warning says so",
        warnings.includes("no attachment read: 8100 input tokens for 3 page(s), under the floor — every page rejected")
        && warnings.some((x) => x.startsWith("transcript rejected: pages 3 (unread 8100/10250), 4 (unread 8100/10250), 5 (unread 8100/10250) — pages 3, 5 read again alone; pages 4 stay figure pages")),
        warnings);
      const alone = [...d.tasks.values()].filter((t) => /:p\d+$/.test(t.key)).map((t) => [t.key.slice(d.part.length), t.status]);
      check("…pages 3 and 5 read alone, each from a one-page slice, their transcripts written; the skipped 4 keeps none; the run ends done",
        JSON.stringify(alone.sort()) === JSON.stringify([[":s0:p3", "done"], [":s0:p5", "done"]]) && (await d.page(3)).includes(IMAGE_TEXT_MARK) && (await d.page(5)).includes(IMAGE_TEXT_MARK)
        && (await d.page(4)) === title(4) && d.m.seen.filter((x) => x.role === "transcriber").slice(2).every((x) => /ATTACHED_PAGES: [35]\n/.test(x.text)) && d.run?.status === "done",
        { alone, run: d.run?.status });
    }

    // §4 skipped pages
    console.log("the join settles a skipped page's transcript (the transcriber ran beside the Reader)");
    {
      const skips = await uploadSkips(a.user, a.jobId);
      check("uploadSkips: the Reader's trusted skips from the K1 records, the lifted 4 gone", JSON.stringify(skips.map((s) => s.page).sort((x, y) => x - y)) === "[1,6]", skips);
      const early = applyTranscripts([{ sourceId: a.source.id, page: 1, text: await a.page(1), tableText: "", figureHeavy: false, textless: false }],
        [{ sourceId: a.source.id, page: 1, lines: ["Gliederung der Vorlesung", "Kapitel | Seite"] }]);
      await saveTranscripts(a.user, a.source.id, [{ page: 1, text: early[0].text, tableText: early[0].tableText }], [{ page: 1, accepted: true }]);
      const written = await a.page(1);
      const writtenRows = (await prisma.conceptSourcePage.findFirst({ where: { sourceId: a.source.id, page: 1 } }))?.tableText ?? "";
      const dropped = await dropSkippedTranscripts(a.user, a.jobId, skips);
      const after = sourcePageFlags((await prisma.conceptSource.findUnique({ where: { id: a.source.id } }))?.stats);
      const rowsAfter = (await prisma.conceptSourcePage.findFirst({ where: { sourceId: a.source.id, page: 1 } }))?.tableText;
      check("a transcript written on a skipped page that is no picture body: dropped — its own text and table rows back, out of transcribedPages; the others stay",
        written.includes(IMAGE_TEXT_MARK) && writtenRows === `${IMAGE_TEXT_MARK}\nKapitel | Seite` && JSON.stringify(dropped) === JSON.stringify({ dropped: [{ sourceId: a.source.id, page: 1 }], kept: [] })
        && (await a.page(1)) === title(1) + "\nVorlesung 5" && rowsAfter === "" && JSON.stringify([...after.transcribed]) === "[3,4,5]" && (await a.page(3)).includes(IMAGE_TEXT_MARK),
        { dropped, t: [...after.transcribed], p1: await a.page(1), rowsAfter });
      const none = JSON.stringify({ dropped: [], kept: [] });
      check("…idempotent, and a run without skips settles nothing",
        JSON.stringify(await dropSkippedTranscripts(a.user, a.jobId, skips)) === none && JSON.stringify(await dropSkippedTranscripts(a.user, a.jobId, [])) === none);
      // [P9e, Must 5] The skipped picture of run c (no transcript yet) and of run d: a long transcript stays, a short one goes.
      const write = async (w: typeof c, page: number, lines: string[]) => {
        const [p] = applyTranscripts([{ sourceId: w.source.id, page, text: await w.page(page), tableText: "", figureHeavy: false, textless: false }], [{ sourceId: w.source.id, page, lines }]);
        await saveTranscripts(w.user, w.source.id, [{ page, text: p.text, tableText: p.tableText }], [{ page, accepted: true }]);
      };
      await write(c, 4, HISTOGRAM);
      const keptC = await dropSkippedTranscripts(c.user, c.jobId, await uploadSkips(c.user, c.jobId));
      const statsC = JSON.parse((await prisma.conceptSource.findUnique({ where: { id: c.source.id } }))?.stats ?? "{}") as { transcribedPages?: number[]; skipKeptPages?: number[] };
      check("a skipped picture page with a transcript of ≥ 12 content words: kept, its skip lifted from every K1 record, in transcribedPages and skipKeptPages",
        JSON.stringify(keptC) === JSON.stringify({ dropped: [], kept: [{ sourceId: c.source.id, page: 4 }] }) && (await c.page(4)).endsWith(HISTOGRAM.join("\n"))
        && JSON.stringify((await uploadSkips(c.user, c.jobId)).map((s) => s.page).sort((x, y) => x - y)) === "[1,6]"
        && !!statsC.transcribedPages?.includes(4) && JSON.stringify(statsC.skipKeptPages) === "[4]", { keptC, statsC });
      await write(d, 4, ["Stunden pro Woche"]);
      const droppedD = await dropSkippedTranscripts(d.user, d.jobId, await uploadSkips(d.user, d.jobId));
      check("…a short one (3 content words): dropped, the skip stays",
        JSON.stringify(droppedD) === JSON.stringify({ dropped: [{ sourceId: d.source.id, page: 4 }], kept: [] }) && (await d.page(4)) === title(4)
        && JSON.stringify((await uploadSkips(d.user, d.jobId)).map((s) => s.page).sort((x, y) => x - y)) === "[1,4,6]", droppedD);
    }
  } finally {
    w.close();
  }
  finish("transcripts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
