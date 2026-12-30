// @suite concepthallshelves
/** Hörsaal-Modus and Uni-Portal (docs/concepts-hall.md › "Opening slides"): the portal's files in order —
 *  `src/lib/concepts/lecture-hall-shelves.ts` (titles, portal dates, series, folder codes, the shelf order, a file's kind by
 *  subfolder and title — Vorlesung, Seminar, Übung, Sonstiges —, the unread count, the search, day labels) and the rail and
 *  mark recap of `src/lib/concepts/lecture-hall.ts`. Pure: no database, no dotenv, no model call; statistics and maths only.
 *  The kind rules alone are `uni`'s; today's Stundenplan slots (a database read) are `concepthall`'s. */
import { markCounts, pageAtFraction } from "../src/lib/concepts/lecture-hall";
import {
  cleanHallTitle, filterShelves, folderCode, hallDateLine, hallDayLabel, hallOrgSources, hallPlanModules, hallPlanShelves, hallSearchKey,
  hallShelves, hallTitle, parseDateText, seriesOf, shelfTitle,
} from "../src/lib/concepts/lecture-hall-shelves";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const T = (min: number) => new Date(Date.UTC(2026, 9, 16, 10, min)).toISOString();

function shelves() {
  console.log("the shelves and the search");
  const M = (folderName: string, title: string, dateText = "", isNew = false) => ({ did: `${folderName}|${title}`, title, folderName, dateText, isNew, sizeMb: null });
  const today = "2026-10-19";
  const portal = [
    M("01. Organisation", "Infoblatt 3", "01.09.2026"), M("01. Organisation", "Semesterplan WS 2026-27", "30.09.2026"),
    M("2. Mentoring", "Mentoring Termin 1"), M("2. Mentoring", "Mentoring Termin 2"), M("SoSe 26 Infos", "APA-Leitfaden 7. Auflage"),
    M("Statistik II", "Stat-Methoden 07 Varianz", "1.9.26"), M("Statistik II", "Stat-Methoden 08 Regression", "31.02.2026"),
    M("M9 Mathematik", "Mathe_VL07_Integrale.pdf", "05.10.2026", true), M("M9 Mathematik", "Mathe_VL06_Ableitungen", "28.09.2026"),
    M("M8 Statistik", "VL 10 Regression", "13.10.2026", true), M("M8 Statistik", "VL 2 Varianz", "08.09.2026"), M("M8 Statistik", "M8_VL03_Kovarianz", "15.09.2026"),
    M("M8 Statistik", "Übungsblatt 2 – Streuungsmaße", "15.09.2026"), M("M8 Statistik", "Übung 3 zu VL 5", "22.09.2026"),
    M("M8 Statistik", "Formelsammlung Statistik I", "01.09.2026"), M("M8 Statistik", "Klausur WS 25-26", "12.02.2026"), M("M1 Grundlagen", "VL 1 Zahlen", "02.03.2026"),
  ];
  check("titles: underscores, .pdf, dashes; the folder's own code stripped",
    cleanHallTitle("Mathe_VL07_Integrale.pdf") === "Mathe VL07 Integrale" && cleanHallTitle("Klausur WS 25-26") === "Klausur WS 25–26"
    && hallTitle("M8_VL03_Kovarianz", "M8 Statistik") === "VL03 Kovarianz" && hallTitle("M80 Sonderheft", "M8 Statistik") === "M80 Sonderheft"
    && hallSearchKey("Übungsblatt_07") === "ubungsblatt 7");
  check("portal dates: d.m.yy too; 31.02. is none",
    parseDateText("1.9.26") === "2026-09-01" && parseDateText("31.02.2026") === null && parseDateText("19.10.2026 08:15") === "2026-10-19" && parseDateText("") === null);
  check("series: a keyword-less one, never a year, a date or a decimal",
    js(seriesOf("Stat-Methoden 07 Varianz")) === js({ prefix: "stat methoden", num: 7, rest: "Varianz" })
    && seriesOf("Semesterplan WS 2026–27")?.num === 27 && seriesOf("Übung 1.2 Lösungen") === null && seriesOf("Sitzung vom 14.10.") === null);
  check("folder codes: M8, WP3; never a semester, a week or an order number",
    folderCode("M8 Statistik") === "M8" && folderCode("WP 3 Methoden") === "WP3" && folderCode("M24") === "M24"
    && ["SoSe 26 Infos", "WS 26 Plan", "KW 42 Hinweise", "01. Organisation", "Allgemein"].every((f) => folderCode(f) === null)
    && shelfTitle("01. Organisation") === "Organisation" && shelfTitle("M8 Statistik") === "Statistik");
  const shelves = hallShelves(portal, today);
  check("shelf order: coded modules by code, code-less, earlier; organisational by name (1 < 2 < 10 < letters)",
    js(shelves.map((s) => `${s.kind}${s.earlier ? "/earlier" : ""}:${s.name}`)) === js(["module:M8 Statistik", "module:M9 Mathematik", "module:Statistik II",
      "module/earlier:M1 Grundlagen", "org:01. Organisation", "org:2. Mentoring", "org:SoSe 26 Infos"]), shelves.map((s) => s.name));
  const m8 = shelves[0].groups.map((g) => [g.group, g.items.map((i) => `${i.num ?? "-"} ${i.label}`)]);
  check("inside a module: lectures newest number first, then exercises, then the rest by date; „Übung 3 zu VL 5“ is exercise 3",
    js(m8) === js([["lecture", ["10 Regression", "3 Kovarianz", "2 Varianz"]], ["exercise", ["3 zu VL 5", "2 Streuungsmaße"]],
      ["other", ["- Formelsammlung Statistik I", "- Klausur WS 25–26"]]]), m8);
  check("the order does not depend on the input order",
    js(hallShelves([...portal].reverse(), today).map((s) => s.items.map((i) => i.did))) === js(shelves.map((s) => s.items.map((i) => i.did))));
  const q = (x: string) => filterShelves(shelves, x).flatMap((s) => s.items.map((i) => i.clean));
  check("search: „1“ never finds 10, „vl07“ one row, „vl 7“ every lecture 7, „m8“ its folder only",
    js(q("1")) === js(["VL 1 Zahlen", "Mentoring Termin 1"]) && js(q("vl07")) === js(["Mathe VL07 Integrale"])
    && js(q("vl 7")) === js(["Mathe VL07 Integrale", "Stat-Methoden 07 Varianz"]) && q("m8").length === 7 && q("xyz").length === 0,
    { one: q("1"), vl07: q("vl07"), vl7: q("vl 7"), m8: q("m8").length });
  check("day labels and the date line, the same on server and browser",
    hallDayLabel(today, today, true) === "heute" && hallDayLabel("2026-10-18", today, false) === "yesterday" && hallDayLabel("2026-10-13", today, true) === "13. Okt."
    && hallDayLabel("2025-09-02", today, true) === "2. Sept. 2025" && hallDateLine(today, true) === "Montag, 19. Oktober" && hallDateLine(today, false) === "Monday, 19 October");
  // the review's cases (2026-10-19): real portal titles
  check("series: the number after a lecture word wins („WS25_VL01“ is 1), a padded code is stripped, a suffix or range keeps the whole title",
    seriesOf(cleanHallTitle("WS25_VL01_Neuron"))?.num === 1 && hallTitle("M08_VL02_Varianz", "M8 Statistik") === "VL02 Varianz"
    && seriesOf("VL 3–4 Regression")?.rest === "" && seriesOf("VL 1a Einführung")?.rest === "" && seriesOf("Sitzung vom 14.10. (VL 3)")?.rest === ""
    && seriesOf("2026-10-07 Vorlesung Bindung") === null);
  const ws = hallShelves([M("M9 Methoden", "WS25_VL01_Grundlagen"), M("M9 Methoden", "WS25_VL02_Skalen"), M("M9 Methoden", "WS25_Uebung_01"),
    M("Allgemein", "Stundenplan KW 42", "12.10.2026"), M("Allgemein", "Stundenplan KW 43", "19.10.2026", true), M("Infos", "WS25 Plan"), M("Infos", "WS25 Raum")], today);
  check("a shared semester tag is no series; a timetable folder stays organisational",
    js(ws[0].groups.map((g) => [g.group, g.items.map((i) => i.num)])) === js([["lecture", [2, 1]], ["exercise", [1]]])
    && ws.filter((x) => x.kind === "module").length === 1, ws.map((x) => [x.name, x.kind]));
  const typed = (x: string) => filterShelves(shelves, x).flatMap((sh) => sh.items.map((i) => i.clean));
  check("search: a word still being typed or a pasted file name fragment falls back to plain text",
    js(typed("vl0")) === js(["VL03 Kovarianz", "Mathe VL07 Integrale", "Mathe VL06 Ableitungen"]) && js(typed("Mathe_VL07_Int")) === js(["Mathe VL07 Integrale"]),
    { vl0: typed("vl0") });
  // Vorlesung vs. Seminar (owner, 2026-10-24): the archive subfolder first, then the title's words; never a seminar as a lecture
  const sem = hallShelves([
    M("M8 Statistik", "VL 3 Kovarianz", "12.10.2026"), { ...M("M8 Statistik", "Sitzung 2 z-Werte", "14.10.2026", true), subfolder: "Seminar" },
    M("M8 Statistik", "Seminar 1 – Lagemaße", "07.10.2026"), { ...M("M8 Statistik", "Übungsblatt 1", "08.10.2026"), subfolder: "Allgemein" },
    M("M8 Statistik", "Formelsammlung", "01.10.2026"), M("Statistik III", "Seminar 1 Quantile"), M("Statistik III", "Seminar 2 Boxplots"),
    { ...M("01. Organisation", "Seminarplan WS 26", "01.10.2026"), subfolder: "Seminar" },
  ], today);
  const groupsOf = (name: string) => sem.find((x) => x.name === name)?.groups.map((g) => [g.group, g.items.map((i) => `${i.num ?? "-"} ${i.label}`)]);
  check("groups lecture → seminar → exercise → other: the subfolder „Seminar“ beats the title's „Sitzung“, „Allgemein“ decides nothing",
    js(groupsOf("M8 Statistik")) === js([["lecture", ["3 Kovarianz"]], ["seminar", ["2 z-Werte", "1 Lagemaße"]], ["exercise", ["1 Übungsblatt 1"]],
      ["other", ["- Formelsammlung"]]]), groupsOf("M8 Statistik"));
  check("two seminars make a code-less folder a module; an organisational folder's files are all „Sonstiges“",
    sem.find((x) => x.name === "Statistik III")?.kind === "module" && js(groupsOf("Statistik III")) === js([["seminar", ["2 Boxplots", "1 Quantile"]]])
    && js(groupsOf("01. Organisation")) === js([["other", ["- Seminarplan WS 26"]]]), { s3: groupsOf("Statistik III"), org: groupsOf("01. Organisation") });
  check("search: „seminar“ finds the seminars (by group and subfolder), never a lecture",
    js(filterShelves(sem, "seminar").flatMap((x) => x.items.map((i) => i.clean))).includes("Sitzung 2 z-Werte")
    && !filterShelves(sem, "seminar").some((x) => x.items.some((i) => i.clean === "VL 3 Kovarianz")));
  // the review's cases (2026-10-24): a seminar file never turns the numbered-lecture fallback off; an order-numbered folder
  // counts only numbered lectures or seminars; the search reads the portal's file name too
  const mixed = hallShelves([
    { ...M("M8 Statistik", "Statistik_01_Einführung"), subfolder: "Allgemein" }, { ...M("M8 Statistik", "Statistik_02_Lagemaße"), subfolder: "Allgemein" },
    { ...M("M8 Statistik", "Statistik_03_Streuung"), subfolder: "Allgemein" }, { ...M("M8 Statistik", "Handout Gruppe A"), subfolder: "Seminar" },
    M("Statistische Methoden", "Methoden 1 Grundlagen"), M("Statistische Methoden", "Methoden 2 Skalen"),
    { ...M("Statistische Methoden", "Gruppe A Quantile"), subfolder: "Seminar" },
    M("01. Organisation", "Folien Einführungsveranstaltung"), M("01. Organisation", "Folien Studienorganisation"), M("01. Organisation", "Ordnung Statistik"),
    M("02. Studienorganisation", "Seminarplan WS 26"), M("02. Studienorganisation", "Seminareinteilung Gruppen"),
    M("03. Statistik", "VL 1 Mittelwert"), M("03. Statistik", "VL 2 Varianz"),
  ], today);
  const mixedOf = (name: string) => {
    const s = mixed.find((x) => x.name === name);
    return [s?.kind, s?.groups.map((g) => [g.group, g.items.map((i) => `${i.num ?? "-"} ${i.label}`)])];
  };
  check("a seminar file keeps the numbered lectures (coded and code-less folder)",
    js(mixedOf("M8 Statistik")) === js(["module", [["lecture", ["3 Streuung", "2 Lagemaße", "1 Einführung"]], ["seminar", ["- Handout Gruppe A"]]]])
    && js(mixedOf("Statistische Methoden")) === js(["module", [["lecture", ["2 Skalen", "1 Grundlagen"]], ["seminar", ["- Gruppe A Quantile"]]]]),
    { m8: mixedOf("M8 Statistik"), methods: mixedOf("Statistische Methoden") });
  check("an order-numbered folder: „Folien …“ and „Seminarplan …“ stay organisational, „VL 1“/„VL 2“ stay a module",
    js(mixedOf("01. Organisation")) === js(["org", [["other", ["- Folien Einführungsveranstaltung", "- Folien Studienorganisation", "- Ordnung Statistik"]]]])
    && js(mixedOf("02. Studienorganisation")) === js(["org", [["other", ["- Seminareinteilung Gruppen", "- Seminarplan WS 26"]]]])
    && js(mixedOf("03. Statistik")) === js(["module", [["lecture", ["2 Varianz", "1 Mittelwert"]]]]),
    { org1: mixedOf("01. Organisation"), org2: mixedOf("02. Studienorganisation"), ordered: mixedOf("03. Statistik") });
  const named = hallShelves([
    { ...M("M8 Statistik", "Sitzung 3"), filename: "M8_VL03_Varianzanalyse.pdf" }, { ...M("M8 Statistik", "Sitzung 10"), filename: "Statistik_VL10_Regression.pdf" },
    { ...M("01. Organisation", "Ordnung Statistik"), filename: "Ordnung_Statistik_2026.pdf" }, M("M1 Grundlagen", "VL 1 Zahlen"),
  ], today);
  const found = (x: string) => filterShelves(named, x).flatMap((s) => s.items.map((i) => i.clean));
  check("search: a file name alone finds its row („Varianzanalyse“, a pasted fragment, a year); „1“ still never finds 10",
    js(found("Varianzanalyse")) === js(["Sitzung 3"]) && js(found("M8_VL03_Varianz")) === js(["Sitzung 3"])
    && js(found("2026")) === js(["Ordnung Statistik"]) && js(found("1")) === js(["VL 1 Zahlen"]),
    { varianz: found("Varianzanalyse"), fragment: found("M8_VL03_Varianz"), year: found("2026"), one: found("1") });
  // the lecturer's question lists (owner, 2026-10-27): „VL3 … Lern- und Kontrollfragen“ is exercise 3 beside lecture 3
  const asked = hallShelves([M("M8 Statistik", "VL 3 Kovarianz"), M("M8 Statistik", "VL3__Statistik_I__Lern__und_Kontrollfragen"), M("M8 Statistik", "VL 2 Varianz")], today);
  const askedGroups = asked[0].groups.map((g) => [g.group, g.items.map((i) => `${i.num ?? "-"} ${i.label}`)]);
  check("a numbered question list is an exercise with its lecture's number, never a lecture",
    js(askedGroups) === js([["lecture", ["3 Kovarianz", "2 Varianz"]], ["exercise", ["3 Statistik I Lern und Kontrollfragen"]]]), askedGroups);
  // „gelesen“ (2026-10-24): `fresh` counts the unread files — bold on the portal, still there, not read in the app
  const read = hallShelves([
    M("M8 Statistik", "VL 4 Regression", "19.10.2026", true), { ...M("M8 Statistik", "VL 3 Kovarianz", "12.10.2026", true), readAt: "2026-10-13T08:00:00.000Z" },
    { ...M("M8 Statistik", "VL 2 Varianz", "05.10.2026", true), gone: true }, M("M1 Grundlagen", "VL 1 Zahlen", "02.03.2026", true),
    { ...M("M1 Grundlagen", "VL 2 Mengen", "09.03.2026", true), readAt: "2026-03-10T08:00:00.000Z" },
  ], today);
  check("fresh = unread only: a file read in the app or gone counts no more",
    js(read.map((x) => [x.name, x.fresh])) === js([["M1 Grundlagen", 1], ["M8 Statistik", 1]]), read.map((x) => [x.name, x.fresh]));
  const m1 = (rows: Parameters<typeof hallShelves>[0]) => hallShelves([...rows, M("M8 Statistik", "VL 9 Tests", "19.10.2026")], today).find((x) => x.name === "M1 Grundlagen")?.earlier;
  check("an old module is „earlier“ once nothing in it is unread", m1([{ ...M("M1 Grundlagen", "VL 1 Zahlen", "02.03.2026", true), readAt: "2026-03-03T08:00:00.000Z" }]) === true
    && m1([M("M1 Grundlagen", "VL 1 Zahlen", "02.03.2026", true)]) === false);
  const rows = [{ ...M("M8 Statistik", "VL 5 Tests", "19.10.2026"), fileType: "PDF", uploadedBy: "Prof, X." }];
  const kept = hallShelves(rows, today)[0].items[0];
  check("a row keeps every field it came with (the Materialien rows pass through)", kept.uploadedBy === "Prof, X." && kept.fileType === "PDF" && kept.group === "lecture");
  check("the rail's click → page; the marks counted",
    pageAtFraction(0, 8) === 1 && pageAtFraction(0.5, 8) === 5 && pageAtFraction(1, 8) === 8 && pageAtFraction(-1, 8) === 1
    && js(markCounts([{ page: 1, kind: "stress", markedAt: T(0) }, { page: 2, kind: "stress", markedAt: T(0) }, { page: 2, kind: "unclear", markedAt: T(0) }])) === js({ stress: 2, unclear: 1 }));
}

// Materialien on this term's Stundenplan (owner, 2026-11-01: „bei Uni-Materialien fehlt Statistik“).
function planShelves() {
  console.log("Materialien on the Stundenplan (hallPlanModules, hallPlanShelves)");
  const E = (title: string, start: string) => ({ id: start, uid: `${title}|${start}`, start, end: null, title, location: "", description: "" });
  const room = "V01/02 - Hörsaal (Rosengartenhof, Rosengartenhof 16) - t00_abc01";
  const plan = hallPlanModules([
    E(`M24 Statistik I/Seminar - B1/2 - großer Seminarraum (Rosengartenhof, Rosengartenhof 16) - t00_abc01`, "2026-10-21T09:30:00.000Z"),
    E(`M24 Statistik I/Vorlesung - ${room}`, "2026-10-22T07:00:00.000Z"),
    E(`M9 Mathematik/Vorlesung - ${room}`, "2026-10-20T07:00:00.000Z"),
    E(`M25 Wahrscheinlichkeit/Vorlesung - ${room}`, "2026-10-06T07:00:00.000Z"),
    E(`M25 Wahrscheinlichkeitsrechnung/Vorlesung - ${room}`, "2026-10-23T07:00:00.000Z"),
    E(`WS 26 Einführungswoche/Vorlesung - ${room}`, "2026-09-28T07:00:00.000Z"),
    E("Tutorium Mathe", "2026-10-24T07:00:00.000Z"),
  ]);
  check("one module per code in code order, named by its latest event; a semester or a code-less event anchors nothing",
    js(plan.map((p) => `${p.code} ${p.name}`)) === js(["M9 Mathematik", "M24 Statistik I", "M25 Wahrscheinlichkeitsrechnung"]), plan);

  const R = (folderName: string, title: string, dateText = "19.10.2026", subfolder = "", isNew = false) =>
    ({ did: `${folderName}|${subfolder}|${title}`, title, folderName, subfolder, dateText, isNew, sizeMb: null });
  const today = "2026-11-01";
  const portal = [
    R("M9 Mathematik", "VL 1 Mengen", "02.03.2026"), R("M3 Analysis", "VL 2 Grenzwerte"),
    R("Statistik I", "Deskriptive Statistik"), R("Statistik I", "Inferenzstatistik"),
    R("Seminare", "Seminar 2 Varianz", "19.10.2026", "Statistik I"), R("Seminare", "Seminar 3 Kovarianz", "26.10.2026", "Statistik I"),
    R("Seminare", "Seminarplan", "01.10.2026", "Allgemein"), R("01. Organisation", "Infoblatt"),
  ];
  const view = (shelves: ReturnType<typeof hallShelves>) => shelves.map((s) => [s.name, s.code, s.kind, s.earlier, s.items.length]);
  const bare = hallShelves(portal, today);
  check("without the plan: the code-less folder is organisational and the old read module „earlier“ (the case it fixes)",
    bare.find((s) => s.name === "Statistik I")?.kind === "org" && bare.find((s) => s.name === "M9 Mathematik")?.earlier === true, view(bare));
  const placed = hallPlanShelves(portal, today, plan);
  check("on the plan: a joined folder is a current module with the plan's code, a module without files a card in its code place",
    js(view(placed)) === js([
      ["M3 Analysis", "M3", "module", false, 1], ["M9 Mathematik", "M9", "module", false, 1], ["Statistik I", "M24", "module", false, 4],
      ["M25 Wahrscheinlichkeitsrechnung", "M25", "module", false, 0], ["01. Organisation", null, "org", false, 1], ["Seminare", null, "org", false, 1],
    ]), view(placed));
  const m24 = placed.find((s) => s.code === "M24");
  check("a subfolder naming a plan module brings its files to that module's card, keeping their real folder",
    js(m24?.items.map((i) => [i.label, i.group, i.portalFolder ?? "-"])) === js([
      ["Kovarianz", "seminar", "Seminare"], ["Varianz", "seminar", "Seminare"], ["Deskriptive Statistik", "other", "-"], ["Inferenzstatistik", "other", "-"],
    ]), m24?.items.map((i) => [i.label, i.group, i.portalFolder ?? "-"]));
  check("no plan: exactly hallShelves", js(hallPlanShelves(portal, today, [])) === js(bare));
  check("a search drops the empty card", filterShelves(placed, "Varianz").every((s) => s.items.length > 0)
    && js(filterShelves(placed, "Varianz").map((s) => s.code)) === js(["M24"]));

  const two = [...plan, { code: "M30", name: "Statistik II", shortName: "Statistik II" }];
  const loose = hallPlanShelves([R("Statistik", "VL 1 Lagemaße"), R("M7 Statistik I", "VL 1 Streuung"), R("M9 Mathematik", "VL 2 Mengen", "19.10.2026", "Statistik I")], today, two);
  check("a name two modules share joins neither; a coded folder never joins by words; a joined folder keeps its subfolders",
    js(view(loose)) === js([
      ["M7 Statistik I", "M7", "module", false, 1], ["M9 Mathematik", "M9", "module", false, 1], ["M24 Statistik I", "M24", "module", false, 0],
      ["M25 Wahrscheinlichkeitsrechnung", "M25", "module", false, 0], ["M30 Statistik II", "M30", "module", false, 0], ["Statistik", null, "org", false, 1],
    ]), view(loose));
  const own = hallPlanShelves([R("Seminare", "Seminar 4 Regression", "26.10.2026", "Seminar Statistik I")], today, plan).find((s) => s.code === "M24");
  check("no folder of its own: the subfolder's files make the card „<code> <name>“",
    own?.name === "M24 Statistik I" && own.items.length === 1 && own.items[0].portalFolder === "Seminare" && own.items[0].group === "seminar", own);
}

/** The archive's real folder names (the raw page of 2026-08-28; module names here are maths stand-ins): sixteen numbered
 *  organisational folders, several numbered on two levels, and coded modules. */
function realFolders() {
  console.log("the real archive's folders (two-level order numbers)");
  const R = (folderName: string, title: string, subfolder = "Allgemein", dateText = "01.10.2026") => ({ did: `${folderName}|${title}`, title, folderName, subfolder, dateText, isNew: false, sizeMb: null });
  const today = "2026-10-19";
  const ORGA = ["01. Allgemeine Organisation", "02.01 Allgemeine Ordnungen", "02.02 Studiengangsspezifische Ordnungen", "04. Prüfungswesen Allgemeines / Anträge",
    "04.01 Prüfungswesen - Bachelorstudiengänge", "11.03 Stellenangebote", "17. Wahlen 2025"];
  check("a two-level order number is an order number: no code, the title without it; a date or a year is none",
    ORGA.every((f) => folderCode(f) === null) && js(ORGA.map(shelfTitle)) === js(["Allgemeine Organisation", "Allgemeine Ordnungen", "Studiengangsspezifische Ordnungen",
      "Prüfungswesen Allgemeines / Anträge", "Prüfungswesen - Bachelorstudiengänge", "Stellenangebote", "Wahlen 2025"])
    && shelfTitle("12.10.2026 Plan") === "12.10.2026 Plan" && shelfTitle("2026 Skript") === "2026 Skript" && shelfTitle("1.2. Hinweise") === "Hinweise");
  // files that would pass as a lecture series in a folder without an order number: numbered, the same words before the number
  const files = [
    ...ORGA.flatMap((f) => [R(f, "Ordnung Teil 1"), R(f, "Ordnung Teil 2"), R(f, "Ordnung Teil 3"), R(f, "Antrag Fristverlängerung")]),
    R("M24 Statistik I", "Statistik_01_Einführung"), R("M24 Statistik I", "Statistik_02_Lagemaße"), R("M24 Statistik I", "Sitzung 1 z-Werte", "Seminar"),
    R("M1 Analysis I", "VL 1 Folgen"), R("M1 Analysis I", "VL 2 Reihen"),
  ];
  const view = (list: ReturnType<typeof hallShelves>) => list.map((s) => `${s.kind}:${s.code ?? "-"}:${s.title}`);
  const plain = hallShelves(files, today);
  check("every numbered folder is organisational — never a module by a numbered series of its files —, in the portal's own order after the modules",
    js(view(plain)) === js(["module:M1:Analysis I", "module:M24:Statistik I", ...ORGA.map((f) => `org:-:${shelfTitle(f)}`)]), view(plain));
  check("…its files are „Sonstiges“ alone (no lecture numbering), none lost", plain.filter((s) => s.kind === "org").every((s) => s.groups.length === 1 && s.groups[0].group === "other"
    && s.items.length === 4 && s.items.every((i) => i.num === null)));
  const m24 = plain.find((s) => s.code === "M24");
  check("a module's sections: „Allgemein“ decides nothing (the numbered series are its lectures), „Seminar“ makes a seminar",
    js(m24?.groups.map((g) => [g.group, g.items.map((i) => i.num)])) === js([["lecture", [2, 1]], ["seminar", [1]]]), m24?.groups);
  const unfiled = hallShelves([R("Ohne Thema", "VL 1 Folgen"), R("Ohne Thema", "VL 2 Reihen"), R("Ohne Thema", "VL 3 Grenzwerte")], today);
  check("files the portal named no folder for („Ohne Thema“) are organisational, never a module by their titles", js(view(unfiled)) === js(["org:-:Ohne Thema"])
    && unfiled[0].items.every((i) => i.group === "other"), view(unfiled));
  const plan = hallPlanModules([
    { id: "1", uid: "1", start: T(0), end: null, title: "M1 Analysis I/Vorlesung - B2 - Seminarraum 2", location: "", description: "" },
    { id: "2", uid: "2", start: T(90), end: null, title: "M24 Statistik I/Seminar - B2 - Seminarraum 2", location: "", description: "" },
    { id: "3", uid: "3", start: T(180), end: null, title: "M25 Allgemeine Statistik/Vorlesung - B2 - Seminarraum 2", location: "", description: "" },
  ]);
  const onPlan = hallPlanShelves(files, today, plan);
  check("on the Stundenplan: no organisational folder joins a module by a shared word („Allgemeine Organisation“ and „Allgemeine Statistik“); the module without files keeps its empty card",
    js(view(onPlan)) === js(["module:M1:Analysis I", "module:M24:Statistik I", "module:M25:Allgemeine Statistik", ...ORGA.map((f) => `org:-:${shelfTitle(f)}`)])
    && onPlan.find((s) => s.code === "M25")?.items.length === 0 && onPlan.every((s) => s.items.every((i) => i.portalFolder === undefined)), view(onPlan));

  // The drawer „Organisatorisches“ as one NotebookLM notebook (owner 2026-11-25): exactly its shelves' files, in its order.
  const events = [
    { id: "1", uid: "1", start: T(0), end: null, title: "M1 Analysis I/Vorlesung - B2 - Seminarraum 2", location: "", description: "" },
    { id: "2", uid: "2", start: T(90), end: null, title: "M24 Statistik I/Seminar - B2 - Seminarraum 2", location: "", description: "" },
  ];
  const org = hallOrgSources(files, events, today);
  const orgShelves = hallPlanShelves(files, today, hallPlanModules(events)).filter((s) => s.kind === "org");
  check("the org notebook's files: every organisational shelf's rows in drawer order, each with its shelf title and day; no module file",
    js(org.map((o) => o.did)) === js(orgShelves.flatMap((s) => s.items.map((i) => i.did))) && org.length === ORGA.length * 4
    && org.every((o) => ORGA.map(shelfTitle).includes(o.folder) && o.day === "2026-10-01") && !org.some((o) => /^M(1|24) /.test(o.did)), org.slice(0, 3));
  const moved = hallOrgSources([...files, R("01. Allgemeine Organisation", "Seminarplan Statistik", "Statistik I")], events, today);
  check("…a file a subfolder brings to a module's card is no longer organisational",
    moved.length === org.length && !moved.some((o) => o.did.endsWith("Seminarplan Statistik")), moved.length);
}

shelves();
planShelves();
realFolders();
if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconcepthallshelves (titles, dates, series, shelves, kinds, unread, search, day labels, rail, the Stundenplan anchor): all checks passed");
