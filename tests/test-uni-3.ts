// @suite uni
// Uni-Portal, part 3 — the archive's folders and sections read from the page's own structure (owner, 2026-11-24: „organised correctly“)
/*
 * npm run test:uni — pure, no database, no dotenv, no network. `src/lib/uni/trainex.ts › parseArchive` on the markup the
 * SERVER sends (the raw page of 2026-08-28: a folder's header row with `<a name="t<id>">` and its bold title, below it one
 * row per section with its toggle `rel="<id>_<n>"`, its label and the files in `<div id="<id>_<n>">`; the stray `</font>`
 * closers, the comment between the rows and the UPPERCASE tags are the portal's). Content is invented (statistics and
 * maths; root rule 12); the organisational folder names are the archive's own.
 *   §1 the real page: every folder by its header, every section by its row — no folder is ever called „Allgemein“
 *   §2 a folder with several sections, whichever id their containers carry; a label in any tag; no label
 *   §3 what the page does not name is „Ohne Thema“, never the portal's section word; a page without header anchors
 */
import { parseArchive } from "../src/lib/uni/trainex";
import { UNFILED_FOLDER } from "../src/lib/uni/uni-material-kinds";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

/** A header row exactly as the server writes it (2026-08-28). */
const header = (id: number, title: string) => `
        <tr style="background-color: #b1b3b4" >
            <td colspan="3"  style="background-color: #b1b3b4">
            <a name="t${id}"></a>


                <b>${title} </b>
            </font>
            </td>
        </tr>`;
const file = (did: number, title: string, name = `Datei_${did}.pdf`) => `
	<tr class='row0'>
	<td width='35%' class='col1'>
				<span class='mime-icon'><img src='../../images/icons/pdf.png' alt='${name}' height='25'></span>
		<a href='../datei_laden.cfm?DID=${did}&Filename=${name}&1787943747349&TokCF19=0T1234&IDphp17=3P1234&sec18m=7S1234&did_sec=111' class='nav-topic-link'  title='schon länger im Archiv (${name} hat den Typ pdf)'> ${title} </a>
	</td>
	<td class='col2' width='15%'> 23.06.2026</td>
	<td width='15%' class='col2'><small title='${name} hat den Typ pdf'>PDF (0.24 MB)</small></td>
	</tr>`;
/** A section row as the server writes it: the colour cell, the cell with the toggle and the label, the files. `label` is
 *  the label's own markup („<b>Allgemein</b>“ on the real page). */
const section = (divId: string, label: string, files: string) => `
            <tr>
                <td width="1%" class="hidemobile" style="border-bottom: none;" bgcolor="a6e6e4" title="Farbe des Faches, dient nur der Orientierung">&nbsp;</td>
                <td>
                    <div style="float:right">
                        <s><a href="#" onClick="return archivShowHide(this)" rel="${divId}">[<small><B>auf</B>klappen</small>]</a></font></s>
                    </div>
                    ${label}
                </td>
                <td  style="padding:0px">
                    <div id="${divId}" style="display:none">
                    <table class='subarchive' cellpadding='0' cellspacing='0' border='0'>${files}
	</table>
                    </div>
                    <div id="d_${divId}" style="padding:4px;display:block"><small>Eintr&auml;ge: 1</small></div>
                </td>
            </tr>
    <!-- Dateiliste --->`;
const page = (rows: string) => `<h1>Archiv EF_X</h1>
<table id="results" class="archive myTable">
<tr><td><b>Thema</b></td></tr>${rows}
</table>`;
const by = (files: ReturnType<typeof parseArchive>) => Object.fromEntries(files.map((f) => [f.did, `${f.folderName} › ${f.subfolder}`]));

console.log("§1 the real page: a folder by its header, a section by its row");
{
  const html = page([
    header(2275, "01. Allgemeine Organisation"), section("2275_0", "<b>Allgemein</b>", file(1, "Semesterplan") + file(2, "Raumplan")),
    header(2086, "02.01 Allgemeine Ordnungen"), section("2086_1", "<b>Allgemein</b>", file(3, "Rahmenordnung")),
    header(2090, "04. Pr&uuml;fungswesen Allgemeines / Antr&auml;ge"), section("2090_2", "<b>Allgemein</b>", file(4, "Antrag Fristverlängerung")),
    header(1628, "M8 Statistik-Modul"), section("1628_3", "<b>Allgemein</b>", file(5, "VL 1 Lagemaße") + file(6, "VL 2 Streuung")),
  ].join(""));
  const files = parseArchive(html);
  check("six files in four folders, each named by its own header (entities decoded, the trailing space gone)",
    js(by(files)) === js({ 1: "01. Allgemeine Organisation › Allgemein", 2: "01. Allgemeine Organisation › Allgemein", 3: "02.01 Allgemeine Ordnungen › Allgemein",
      4: "04. Prüfungswesen Allgemeines / Anträge › Allgemein", 5: "M8 Statistik-Modul › Allgemein", 6: "M8 Statistik-Modul › Allgemein" }), by(files));
  check("„Allgemein“ is every folder's first section — and no folder's name", files.every((f) => f.subfolder === "Allgemein") && !files.some((f) => f.folderName === "Allgemein"));
  check("the rows themselves are read as before: title, file name, type, size, date", files[0].title === "Semesterplan" && files[0].filename === "Datei_1.pdf"
    && files[0].fileType === "PDF" && files[0].sizeMb === 0.24 && files[0].dateText === "23.06.2026" && files[0].isNew === false, files[0]);
}

console.log("§2 several sections of one folder; a label in any tag");
{
  // the sections' containers carry the folder's id (1628_n) …
  const shared = parseArchive(page([
    header(2275, "01. Allgemeine Organisation"), section("2275_0", "<b>Allgemein</b>", file(1, "Semesterplan")),
    header(1628, "M8 Statistik-Modul"), section("1628_1", "<b>Allgemein</b>", file(5, "VL 1 Lagemaße")), section("1628_2", "<b>Seminar</b>", file(7, "Sitzung 1 z-Werte")),
    section("1628_3", "<b>&Uuml;bung </b>", file(8, "Blatt 1")),
  ].join("")));
  check("…then each is its folder's: „Allgemein“, „Seminar“, „Übung“ of the module, never of the folder before",
    js(by(shared)) === js({ 1: "01. Allgemeine Organisation › Allgemein", 5: "M8 Statistik-Modul › Allgemein", 7: "M8 Statistik-Modul › Seminar", 8: "M8 Statistik-Modul › Übung" }), by(shared));
  // … or an id of their own (no header names it): the nearest header above their row
  const own = parseArchive(page([
    header(2275, "01. Allgemeine Organisation"), section("2275_0", "<b>Allgemein</b>", file(1, "Semesterplan")),
    header(1628, "M8 Statistik-Modul"), section("1628_1", "<b>Allgemein</b>", file(5, "VL 1 Lagemaße")), section("1699_2", "<b>Seminar</b>", file(7, "Sitzung 1 z-Werte")),
    section("1700_3", "<b>Allgemein</b>", file(9, "Literaturliste")),
    header(1630, "M9 Analysis"), section("1701_4", "<b>Seminar</b>", file(10, "Sitzung 1 Folgen")),
  ].join("")));
  check("…a later section with an id of its own belongs to the header above it — a second „Allgemein“ too, and the next folder's first section to that folder",
    js(by(own)) === js({ 1: "01. Allgemeine Organisation › Allgemein", 5: "M8 Statistik-Modul › Allgemein", 7: "M8 Statistik-Modul › Seminar", 9: "M8 Statistik-Modul › Allgemein",
      10: "M9 Analysis › Seminar" }), by(own));
  const tags = parseArchive(page([
    header(1628, "M8 Statistik-Modul"), section("1628_0", "<strong>Vorlesung</strong>", file(1, "Folien 1")), section("1628_1", "<i>Seminar</i>", file(2, "Handout")),
    section("1628_2", "Tutorium", file(3, "Aufgaben")), section("1628_3", "", file(4, "Skript")), section("1628_4", "<b></b>", file(5, "Formelsammlung")),
  ].join("")));
  check("the label is its cell's text without the toggle, whatever it is written in: <strong>, <i>, plain text; an empty one is no section",
    js(tags.map((f) => f.subfolder)) === js(["Vorlesung", "Seminar", "Tutorium", "", ""]) && tags.every((f) => f.folderName === "M8 Statistik-Modul"), tags.map((f) => f.subfolder));
  // a bold file title inside the container (an unread file on some pages) is no label and no folder
  const bold = parseArchive(page([header(1628, "M8 Statistik-Modul"), section("1628_0", "<b>Allgemein</b>", file(1, "<b>Neu: VL 3</b>")),
    section("1629_1", "<b>Seminar</b>", file(2, "<b>Sitzung 2</b>"))].join("")));
  check("a bold file title is neither a section nor a folder", js(by(bold)) === js({ 1: "M8 Statistik-Modul › Allgemein", 2: "M8 Statistik-Modul › Seminar" }), by(bold));
  // a header whose row holds the files itself: the folder, no section of that name
  const inline = parseArchive(`<table><tr><td><a name="t77"></a><b>M7 Stochastik</b><div id="77_0"><table>${file(1, "VL 1")}</table></div></td></tr></table>`);
  check("a header row that holds its files names the folder, not a section", js(by(inline)) === js({ 1: "M7 Stochastik › " }), by(inline));
  // a section's files in a nested container: the folder of the section around it
  const nested = parseArchive(page([header(1628, "M8 Statistik-Modul"),
    section("1628_0", "<b>Allgemein</b>", file(1, "VL 1") + `<tr><td><div id="9001_1"><table>${file(2, "Zusatz")}</table></div></td></tr>`)].join("")));
  check("a container nested in a section's table keeps that section's folder", by(nested)[2]?.startsWith("M8 Statistik-Modul › ") === true && by(nested)[1] === "M8 Statistik-Modul › Allgemein", by(nested));
}

console.log("§3 what the page does not name");
{
  const orphan = parseArchive(page([section("5000_0", "<b>Allgemein</b>", file(1, "Hinweise")), header(1628, "M8 Statistik-Modul"), section("1628_1", "<b>Allgemein</b>", file(2, "VL 1"))].join("")));
  check(`files above the first header are „${UNFILED_FOLDER}“ — never filed under the portal's section word, where files of different folders would meet`,
    (UNFILED_FOLDER as string) !== "Allgemein" && js(by(orphan)) === js({ 1: `${UNFILED_FOLDER} › Allgemein`, 2: "M8 Statistik-Modul › Allgemein" }), by(orphan));
  const bare = parseArchive(`<div id="1_0"><a href='../datei_laden.cfm?DID=9&Filename=a.pdf'>A</a></div>`);
  check("a container outside any table too", js(by(bare)) === js({ 9: `${UNFILED_FOLDER} › ` }), by(bare));
  // a page without header anchors (an older portal skin): the nearest row above with a bold title that holds no container
  const legacy = parseArchive(`<table>
<tr><td><b>Thema</b></td></tr>
<tr style="background-color: #b1b3b4"><td colspan="3"><b>M9 Inferenzstatistik </b></td></tr>
<tr><td>&nbsp;</td><td><b>Allgemein</b></td><td><div id="4401_0"><table>${file(1, "VL 1")}</table></div></td></tr>
<tr><td>&nbsp;</td><td><b>Seminar</b></td><td><div id="4402_1"><table>${file(2, "Sitzung 1")}</table></div></td></tr>
</table>`);
  check("without header anchors: the bold title of the nearest row above that is no section row itself (a toggle-less „Allgemein“ row is never the next section's folder)",
    js(by(legacy)) === js({ 1: "M9 Inferenzstatistik › Allgemein", 2: "M9 Inferenzstatistik › Seminar" }), by(legacy));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nuni part 3 (the archive's folders and sections from the page's own structure): all checks passed");
