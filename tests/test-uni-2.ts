// @suite uni
// Uni-Portal, part 2 — a file's kind (subfolder, then title words), a session's kind, the labels, the unread rule
/*
 * `src/lib/uni/uni-material-kinds.ts`: Vorlesung, Seminar, Übung or Sonstiges for a portal file (its archive subfolder
 * first, its title's words second) and for a Stundenplan session, the DE/EN labels, and `isUnread` (bold on the portal,
 * still there, not read in the app). Pure: no DB, no network, no dotenv; statistics and maths titles only. How the shelves
 * apply the kinds per folder is `concepthallshelves`'. Last: the headers /api/uni/file serves a portal file with
 * (`src/lib/uni/uni-material-types.ts › materialFileHeaders`), and the scraper's stray-% decoding (`src/lib/uni/trainex.ts`).
 */
import {
  MATERIAL_KINDS, isAsideTitle, isUnread, kindKey, kindLabel, kindOfSubfolder, sessionKindOf, titleKindOf, type MaterialKind,
} from "../src/lib/uni/uni-material-kinds";
import { materialFileHeaders } from "../src/lib/uni/uni-material-types";
import { htmlToText, parseArchive, parseNotices } from "../src/lib/uni/trainex";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const kinds = (titles: string[], of: (t: string) => MaterialKind | null) => titles.map((t) => of(t) ?? "-");

console.log("kinds: the order and the folding");
check("lecture → seminar → exercise → other", js(MATERIAL_KINDS) === js(["lecture", "seminar", "exercise", "other"]));
check("folding: accents and ß gone, letters and digits apart",
  kindKey("VL05_Varianz") === "vl 05 varianz" && kindKey("Übungsblatt") === "ubungsblatt" && kindKey("Maß-Theorie") === "mass theorie");

console.log("kindOfSubfolder: the archive subfolder");
check("Seminar, Blockseminar → seminar; Übungen, Tutorium, Lösungen → exercise; Vorlesung, VL, Folien, Skript → lecture",
  js(kinds(["Seminar", "Blockseminar Statistik", "Übungen", "Tutorium", "Lösungen", "Vorlesung", "Vorlesungen", "VL", "Folien", "Skript"], kindOfSubfolder))
    === js(["seminar", "seminar", "exercise", "exercise", "exercise", "lecture", "lecture", "lecture", "lecture", "lecture"]),
  kinds(["Seminar", "Blockseminar Statistik", "Übungen", "Tutorium", "Lösungen", "Vorlesung", "Vorlesungen", "VL", "Folien", "Skript"], kindOfSubfolder));
check("a neutral subfolder decides nothing: Allgemein, Materialien, Literatur, none",
  ["Allgemein", "Materialien", "Literatur", "", "  "].every((s) => kindOfSubfolder(s) === null));
check("a lecture word is a whole word: „Volumen“ and „Vlies“ are no VL", kindOfSubfolder("Volumen") === null && kindOfSubfolder("Vlies") === null);

console.log("titleKindOf: the title's words");
const titles = ["VL05 Varianz", "Seminar 3 – z-Werte", "Übungsblatt 2", "Lösung Übungsblatt 1", "Folien Seminar Woche 2",
  "Seminaraufgaben Matrizen", "R-Skript Seminar 3", "Formelsammlung", "Sitzung 4 Regression", "Aufgaben zur Kovarianz",
  "Klausur zur Vorlesung", "Formelsammlung Seminar", "Tabelle der Normalverteilung"];
check("exercise words first, then seminar anywhere, then lecture words; an aside opener is neither",
  js(kinds(titles, titleKindOf)) === js(["lecture", "seminar", "exercise", "exercise", "seminar", "seminar", "seminar", "-", "lecture",
    "exercise", "-", "-", "-"]), kinds(titles, titleKindOf));
check("an exercise word only at a word start: „Seminaraufgaben“ stays a seminar, „Infoblatt“ no exercise",
  titleKindOf("Seminaraufgaben Matrizen") === "seminar" && titleKindOf("Infoblatt 3") === null);
// the lecturer's question lists (owner, 2026-10-27): the deck „VL3 … Lern- und Kontrollfragen“ is an exercise, never a lecture
const asked = ["VL3__Statistik_I__Lern__und_Kontrollfragen", "Lernfragen Sitzung 4", "Verständnisfragen Kapitel 2", "Verstaendnisfragen Kapitel 2",
  "Wiederholungsfragen VL 5", "Kontrollfragen"];
check("question lists are exercises: Kontroll-, Lern-, Verständnis-, Wiederholungsfragen, even beside „VL3“, „Sitzung“ or „Kapitel“",
  kinds(asked, titleKindOf).every((k) => k === "exercise"), kinds(asked, titleKindOf));
check("unchanged: „SE … Mit Lösung“ stays an exercise, „Seminar 3“ a seminar; „Lernziele“ and „Fragestunde“ are no question list",
  titleKindOf("Statistik_SE_04_Mit_Loesung") === "exercise" && titleKindOf("Seminar 3") === "seminar"
  && titleKindOf("Lernziele VL 2") === "lecture" && titleKindOf("Fragestunde VL 3") === "lecture");
// review L16: a question list's word counts only whole („Kontrollfrage(n)“), never as a prefix of another word
const decks = ["VL 4 Lernfragebogen und Lernstrategien", "VL 9 Kontrollfragestellungen der Regressionsdiagnostik", "VL 10 Lernfragestellung",
  "VL 5 Lernen und Gedächtnis", "Sitzung 6 Fragebogenkonstruktion", "VL 7 Lernpsychologie"];
check("lecture decks stay lectures: „Lernfragebogen“, „Kontrollfragestellungen“, „Lernen und Gedächtnis“; „Kontrollfragebogen“ is no exercise",
  kinds(decks, titleKindOf).every((k) => k === "lecture") && titleKindOf("Kontrollfragebogen") === null && titleKindOf("Lernfrage 3") === "exercise",
  [...kinds(decks, titleKindOf), titleKindOf("Kontrollfragebogen")]);
check("aside openers: Klausur, Formelsammlung, Stundenplan — a series prefix too",
  isAsideTitle("Klausur WS 25–26") && isAsideTitle("formelsammlung") && isAsideTitle("stundenplan kw") && !isAsideTitle("VL 3 Klausurvorbereitung"));

console.log("sessionKindOf: the Stundenplan's kind");
check("Vorlesung → lecture; Seminar, Blockseminar, Kolloquium → seminar; Übung, Tutorium, Praktikum, Labor, Repetitorium → exercise",
  js(kinds(["Vorlesung", "Seminar", "Blockseminar", "Kolloquium", "Übung", "Uebung", "Tutorium", "Praktikum", "Labor", "Repetitorium"], sessionKindOf))
    === js(["lecture", "seminar", "seminar", "seminar", "exercise", "exercise", "exercise", "exercise", "exercise", "exercise"]));
check("no kind or an unknown one → null", sessionKindOf(null) === null && sessionKindOf(undefined) === null && sessionKindOf("Prüfung") === null);

console.log("kindLabel: DE and EN, one and many");
check("German", js(MATERIAL_KINDS.map((k) => kindLabel(k, true))) === js(["Vorlesung", "Seminar", "Übung", "Sonstiges"])
  && js(MATERIAL_KINDS.map((k) => kindLabel(k, true, true))) === js(["Vorlesungen", "Seminare", "Übungen", "Sonstiges"]));
check("English", js(MATERIAL_KINDS.map((k) => kindLabel(k, false))) === js(["Lecture", "Seminar", "Exercise", "Other"])
  && js(MATERIAL_KINDS.map((k) => kindLabel(k, false, true))) === js(["Lectures", "Seminars", "Exercises", "Other"]));

console.log("isUnread: bold on the portal, still there, not read in the app");
check("bold and never read → unread", isUnread({ isNew: true }) && isUnread({ isNew: true, gone: false, readAt: null }));
check("read in the app (string or Date), gone, or not bold → read",
  !isUnread({ isNew: true, readAt: "2026-10-24T08:00:00.000Z" }) && !isUnread({ isNew: true, readAt: new Date() })
  && !isUnread({ isNew: true, gone: true }) && !isUnread({ isNew: false, readAt: null }));

console.log("materialFileHeaders: third-party bytes on the app's origin");
{
  // TraiNex's bytes and type are a lecturer's upload or a mail sender's attachment: served inline on the app's origin,
  // an HTML or SVG file's script ran with the student's session (bug sweep 2026-11-01).
  const h = materialFileHeaders;
  const downloads = (x: Record<string, string>) => x["Content-Type"] === "application/octet-stream" && x["Content-Disposition"].startsWith("attachment;");
  const sandboxed = (x: Record<string, string>) => /(^|;\s*)sandbox(;|$)/.test(x["Content-Security-Policy"] ?? "") && /default-src 'none'/.test(x["Content-Security-Policy"] ?? "");
  const html = h("Auswertung Regression.html", "text/html; charset=UTF-8");
  check("an HTML page downloads as octet-stream, sandboxed, never inline as text/html", downloads(html) && sandboxed(html), html);
  const risky: [string, string][] = [["Normalverteilung.svg", "image/svg+xml"], ["Tabelle.xhtml", "application/xhtml+xml"],
    ["Daten.xml", "text/xml"], ["Formelsammlung", ""], ["Auswertung.html", "application/octet-stream"],
    ["Varianz.pdf", "text/html"], ["Übungsblatt 2.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["Würfelwürfe.csv", "text/csv"]];
  check("SVG, XHTML, XML, no type, octet-stream HTML, a page named .pdf, Word and CSV download too",
    risky.every(([n, t]) => downloads(h(n, t)) && sandboxed(h(n, t))), risky.filter(([n, t]) => !downloads(h(n, t))));
  check("nosniff and private, no-store on every file",
    [html, ...risky.map(([n, t]) => h(n, t)), h("VL05 Varianz.pdf", "application/pdf")]
      .every((x) => x["X-Content-Type-Options"] === "nosniff" && x["Cache-Control"] === "private, no-store"));
  check("old names of safe types still open inline (image/jpg, image/pjpeg, application/x-pdf)",
    h("Boxplot.jpg", "image/jpg")["Content-Type"] === "image/jpeg" && h("Histogramm.jpg", "image/pjpeg")["Content-Disposition"].startsWith("inline;") &&
    h("VL06 Kovarianz.pdf", "application/x-pdf")["Content-Type"] === "application/pdf");
  const pdf = h("VL05 Varianz.pdf", "Application/PDF;charset=UTF-8");
  check("a PDF still opens inline, with no CSP (a sandbox can keep the PDF viewer from loading)",
    pdf["Content-Type"] === "application/pdf" && pdf["Content-Disposition"].startsWith("inline;") && !("Content-Security-Policy" in pdf), pdf);
  check("an octet-stream or untyped .pdf is a PDF, inline",
    ["application/octet-stream", "binary/octet-stream", ""].every((t) => h("Seminar 3 z-Werte.PDF", t)["Content-Type"] === "application/pdf"
      && h("Seminar 3 z-Werte.PDF", t)["Content-Disposition"].startsWith("inline;")));
  const png = h("Boxplot.png", "image/png");
  const txt = h("Lösungen.txt", "text/plain;charset=windows-1252");
  check("a picture and plain text open inline, sandboxed; plain text keeps its charset",
    png["Content-Type"] === "image/png" && png["Content-Disposition"].startsWith("inline;") && sandboxed(png)
    && txt["Content-Type"] === "text/plain; charset=windows-1252" && txt["Content-Disposition"].startsWith("inline;") && sandboxed(txt), [png, txt]);
  check("the RFC 5987 name pair: ASCII filename, the real one in filename*",
    h("Übungsblatt 2 (Varianz).pdf", "application/pdf")["Content-Disposition"]
      === `inline; filename="_bungsblatt 2 (Varianz).pdf"; filename*=UTF-8''%C3%9Cbungsblatt%202%20%28Varianz%29.pdf`,
    h("Übungsblatt 2 (Varianz).pdf", "application/pdf")["Content-Disposition"]);
}

// The portal writes raw text into hrefs, so a "%" that starts no valid UTF-8 escape is
// ordinary input: "95%" in a filename, prose typed into a link's URL field, a Latin-1 "%E4".
// One such entry made decodeURIComponent throw, and the URIError failed the whole sync.
const PCT_ARCHIVE_HTML = `
<table id="results" class="archive myTable">
<tr style="background-color: #b1b3b4"><td colspan="3"><b>M9 Inferenzstatistik </b></td></tr>
<tr><td>&nbsp;</td><td><b>Allgemein</b></td><td style="padding:0px"><div id="4401_0"><table class='subarchive'>
${[
  "../datei_laden.cfm?DID=80001&Filename=Konfidenzintervall_95%_Seminar.pdf&TokCF19=0T1234",
  "../datei_laden.cfm?DID=80002&Filename=Quantile%20bei%2095%.pdf&TokCF19=0T1234",
  "../datei_laden.cfm?DID=80003&Filename=%DCbung_Statistik.pdf&TokCF19=0T1234",
  "../../public/sprung.cfm?pid=1&DID=80004&sprung=http://Signifikanz 5% Niveau",
  "../../public/sprung.cfm?pid=1&DID=80005&sprung=https://www.example.de/m%E4rz.html",
].map((h) => `\t<tr><td class='col1'><a href='${h}' class='nav-topic-link' title='x'> Eintrag </A></td></TR>`).join("\n")}
</table></div></td></tr>
</table>`;
console.log("parseArchive / parseNotices: a stray % in raw portal text never throws");
{
  let files: ReturnType<typeof parseArchive> = [];
  let error = "";
  try { files = parseArchive(PCT_ARCHIVE_HTML); } catch (e) { error = String(e); }
  check("archive with stray % parses instead of throwing", !error && files.length === 5, error || `got ${files.length}`);
  const byDid = Object.fromEntries(files.map((f) => [f.did, f]));
  check("literal % in a filename kept", byDid["80001"]?.filename === "Konfidenzintervall_95%_Seminar.pdf"
    && byDid["80001"]?.fileType === "PDF", JSON.stringify(byDid["80001"]?.filename));
  check("valid escapes beside a stray % still decode", byDid["80002"]?.filename === "Quantile bei 95%.pdf", JSON.stringify(byDid["80002"]?.filename));
  check("Latin-1 escape kept as written", byDid["80003"]?.filename === "%DCbung_Statistik.pdf", JSON.stringify(byDid["80003"]?.filename));
  check("prose with % in the URL field yields no href", byDid["80004"]?.fileType === "LINK" && byDid["80004"]?.linkUrl === null,
    JSON.stringify(byDid["80004"]?.linkUrl));
  check("Latin-1 escaped link stays a working link", byDid["80005"]?.linkUrl === "https://www.example.de/m%E4rz.html",
    JSON.stringify(byDid["80005"]?.linkUrl));
  const link = `<a href="../public/sprung.cfm?sprung=https://example.org/quantil50%" target="_blank">x</a>`;
  let text = "";
  try { text = htmlToText(`Umfrage: ${link}`); } catch (e) { text = String(e); }
  check("notice/mail link with a stray % unwrapped as written", text === "Umfrage: https://example.org/quantil50%", JSON.stringify(text));
  let notices: ReturnType<typeof parseNotices> = [];
  try { notices = parseNotices(`<div class="box news"><h3>Umfrage</h3><div class="inner" id="message9">${link}<br>(01.11.26, H. Uni)</div></div>`); } catch { /* counted below */ }
  check("notice with a stray-% link still parses", notices.length === 1 && notices[0].body === "https://example.org/quantil50%", JSON.stringify(notices[0]?.body));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nuni part 2 (file and session kinds, labels, the unread rule, the download headers, stray-% decoding): all checks passed");
