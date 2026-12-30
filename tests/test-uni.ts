// @suite uni
/**
 * Uni-Portal (TraiNex scraper) tests — run with `npm run test:uni`. Pure, no
 * DB, no network.
 *
 * Fixtures carry invented content (real captures hold personal data, and this
 * worktree gets auto-committed by other tooling — root AGENTS.md rule 11) but their MARKUP
 * is copied from what the SERVER actually sends, captured 2026-08-28:
 * single-quoted attributes, UPPERCASE closing tags, `title=` rather than the
 * browser-only `data-original-title=`, folder divs indexed `_0.._n`, the mail
 * table nested inside two wrapper tables, multi-line onclick handlers.
 *
 * That distinction is the whole point of this file. The first version of these
 * fixtures was rebuilt from what the BROWSER showed — i.e. after the page's own
 * JavaScript had normalised the DOM — so the suite passed while production
 * silently mirrored 14 of 122 files, 0 of 1 mails, and could not download a
 * single document. Never model a fixture on devtools output; model it on the
 * bytes the server sends.
 */
process.env.NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || "test-secret-for-uni-crypto";

import {
  berlinToUtc,
  decodeCfEmail,
  decodeEntities,
  harvestTokenQuery,
  htmlToText,
  isLoginPage,
  matchHref,
  parseArchive,
  parseContentFrameSrc,
  parseIcs,
  parseLoginForm,
  parseMailDate,
  parseMailList,
  parseMailPopup,
  parseNotices,
} from "../src/lib/uni/trainex";
import { toGeminiCliPayload } from "../src/lib/llm/gemini-cli-payload";
import { decryptSecret, encryptSecret } from "../src/lib/platform/uni-crypto";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

/* ── Europe/Berlin conversion ─────────────────────────────────────────── */
console.log("berlinToUtc: CET and CEST both round-trip");
{
  check("summer (CEST, +2): 05.10.2026 08:15 → 06:15Z",
    berlinToUtc(2026, 10, 5, 8, 15).toISOString() === "2026-10-05T06:15:00.000Z");
  check("winter (CET, +1): 01.12.2026 08:15 → 07:15Z",
    berlinToUtc(2026, 12, 1, 8, 15).toISOString() === "2026-12-01T07:15:00.000Z");
}

/* ── login form ───────────────────────────────────────────────────────── */
const LOGIN_HTML = `
<HTML><BODY>
<FORM action="https://www.trainex32.de/hmu24/navigation/start.cfm?eng=0" method="post">
<INPUT TYPE="text" NAME="Login" placeholder="Login">
<INPUT TYPE="password" NAME="Passwort" placeholder="Passwort">
<INPUT TYPE="hidden" NAME="Domaene" VALUE="0">
<INPUT TYPE="SUBMIT" NAME="einloggen" VALUE="TraiNex betreten...">
</FORM></BODY></HTML>`;
console.log("parseLoginForm: self-configures from the page");
{
  const form = parseLoginForm(LOGIN_HTML, "https://www.trainex32.de/hmu24/navigation/student_layout.cfm");
  check("form found", !!form);
  check("action absolute", form?.action === "https://www.trainex32.de/hmu24/navigation/start.cfm?eng=0");
  check("user/password field names read, not assumed", form?.userField === "Login" && form?.passField === "Passwort");
  check("hidden Domaene + submit pair carried", form?.fields.Domaene === "0" && form?.fields.einloggen === "TraiNex betreten...");
  check("isLoginPage true on the form", isLoginPage(LOGIN_HTML));
  check("isLoginPage false without it", !isLoginPage("<html><body><b>Stundenplan</b></body></html>"));
}

/* ── token harvest + frame src ────────────────────────────────────────── */
const LAYOUT_HTML = `
<FORM NAME="GMFormabc"><SELECT NAME="GoMenu">
<OPTION VALUE="">Direktsprung zu
<OPTION VALUE="frameset.cfm?area=start&amp;1787900000001&amp;TokCF19=0T1234&amp;IDphp17=3P1234&amp;sec18m=7S1234&amp;save=14197">Aktuelles/Start
<OPTION VALUE="frameset.cfm?area=kursraum&amp;subarea=studienplan&amp;1787900000001&amp;TokCF19=0T1234&amp;IDphp17=3P1234&amp;sec18m=7S1234&amp;save=14197&amp;pn=Stundenplan">Stundenplan/ Einsatzplan/ Termine
</SELECT></FORM>
<div id="content-iframe-container">
<iframe id="content-iframe" name="content_frame" src="../cfm/aktuell22.cfm?1787900000002&amp;TokCF19=0T1234&amp;IDphp17=3P1234&amp;sec18m=7S1234"></iframe>
</div>`;
console.log("harvestTokenQuery + parseContentFrameSrc");
{
  const tok = harvestTokenQuery(LAYOUT_HTML);
  check("token triple + timestamp kept verbatim", tok === "1787900000001&TokCF19=0T1234&IDphp17=3P1234&sec18m=7S1234");
  check("area/subarea/save/pn stripped", !!tok && !/area=|save=|pn=/.test(tok));
  const src = parseContentFrameSrc(LAYOUT_HTML);
  check("content iframe src found (iframe, not legacy frame)", src === "../cfm/aktuell22.cfm?1787900000002&TokCF19=0T1234&IDphp17=3P1234&sec18m=7S1234");
  check("legacy <FRAME> variant also parses",
    parseContentFrameSrc('<FRAMESET><FRAME NAME="content_frame" SRC="../cfm/x.cfm?a=1"></FRAMESET>') === "../cfm/x.cfm?a=1");
}

/* ── ICS ──────────────────────────────────────────────────────────────── */
const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:tx-485-1001",
  "DTSTART;TZID=Europe/Berlin:20261005T081500",
  "DTEND;TZID=Europe/Berlin:20261005T094500",
  "SUMMARY:Einführung in die Statistik\\, Teil 1",
  "LOCATION:Raum E.02",
  "DESCRIPTION:Deskriptive Statistik —",
  " Lage- und Streuungsmaße", // folded continuation line
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART:20261201T091500Z",
  "SUMMARY:Methodenlehre",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");
console.log("parseIcs: TZID, UTC, folding, escaping, UID fallback");
{
  const events = parseIcs(ICS);
  check("two events", events.length === 2, `got ${events.length}`);
  const [a, b] = events;
  check("Berlin summer time converted", a?.start.toISOString() === "2026-10-05T06:15:00.000Z", a?.start.toISOString());
  check("end parsed", a?.end?.toISOString() === "2026-10-05T07:45:00.000Z");
  check("escaped comma unescaped", a?.title === "Einführung in die Statistik, Teil 1", a?.title);
  check("folded description joined", a?.description === "Deskriptive Statistik —Lage- und Streuungsmaße", a?.description);
  check("location", a?.location === "Raum E.02");
  check("explicit UID kept", a?.uid === "tx-485-1001");
  check("UTC Z time kept as-is", b?.start.toISOString() === "2026-12-01T09:15:00.000Z");
  check("missing UID hashed deterministically", !!b?.uid && b.uid.length === 40 && parseIcs(ICS)[1].uid === b.uid);
  check("empty calendar → no events", parseIcs("BEGIN:VCALENDAR\r\n\r\nEND:VCALENDAR\r\n").length === 0);
}

/* ── archive ──────────────────────────────────────────────────────────── */
const ARCHIVE_HTML = `
<h1>Archiv EF_X</h1>
<table id="results" class="archive myTable">
<tr><td><b>Thema</b></td></tr>
<tr style="background-color: #b1b3b4"><td colspan="3"><a name="t2275"></a><b>01. Organisation </b></td></tr>
<tr>
  <td width="1%" class="hidemobile" bgcolor="a6e6e4">&nbsp;</td>
  <td><div style="float:right"><s><a href="#" onClick="return archivShowHide(this)" rel="2275_0">[<small><B>auf</B>klappen</small>]</a></font></s></div><b>Allgemein</b></td>
  <td style="padding:0px"><div id="2275_0" style="display:none">
<table class='subarchive' cellpadding='0' cellspacing='0' border='0'>
	<tr class='row0'>
	<td width='35%' class='col1'><span class='mime-icon'><img src='../../images/icons/pdf.png' alt='Ordnung_Statistik_2026.pdf' height='25'></span>
		<a href='../datei_laden.cfm?DID=51372&Filename=Ordnung_Statistik_2026.pdf&1787900000003&TokCF19=0T1234&IDphp17=3P1234&sec18m=7S1234&did_sec=729328524' class='nav-topic-link'  title='noch nicht angeschaut, schon länger im Archiv (Ordnung_Statistik_2026.pdf hat den Typ pdf)' style='font-weight:bold'> Ordnung Statistik </A>
	</td>
	<td style='font-weight:bold'  class='col2' width='15%'> 19.08.2026</td>
	<td width='20%' class='col2'><s><a href='#' onclick="MM_openBrWindow('../adress_bild.cfm?idc2=1&ID=8900&TokCF19=0T1234','B','x'); return false">  Uni,&nbsp;H.</A></s></td>
	<td width='15%' class='col2'><small title='x'>PDF (0.28 MB)</small></td>
	<td><a href='#65497_51372' rel='p' class='icon'><span class='printer'>&nbsp;</span></a></td></TR>
</table></div><div id="d_2275_0"><small>Einträge: 1</small></div></td>
</tr>
<tr style="background-color: #b1b3b4"><td colspan="3"><a name="t3301"></a><b>M8 Statistik-Modul </b></td></tr>
<tr>
  <td width="1%">&nbsp;</td>
  <td><div style="float:right"><s><a href="#" onClick="return archivShowHide(this)" rel="3301_1">[<small><B>auf</B>klappen</small>]</a></font></s></div><b>Allgemein</b></td>
  <td style="padding:0px"><div id="3301_1" style="display:none">
<table class='subarchive'>
	<tr class='row0'>
	<td width='35%' class='col1'>
		<a href='../datei_laden.cfm?DID=60001&Filename=Skript_Regression.docx&1787900000004&TokCF19=0T1234&IDphp17=3P1234&sec18m=7S1234&did_sec=111' class='nav-topic-link' title='schon länger im Archiv'> Skript Regression </A></td>
	<td class='col2'> 23.06.2026</td>
	<td class='col2'><a href='#' onclick="MM_openBrWindow('../adress_bild.cfm?idc2=2&ID=8901&TokCF19=0T1234','B','x'); return false">Prof,&nbsp;X.</A></td>
	<td class='col2'><small>Word (docx) (1.20 MB)</small></td>
	<td></td></TR>
	<tr class='row1'>
	<td width='35%' class='col1'>
		<a href='../../public/sprung.cfm?pid=14197&DID=41742&sprung=http://https://example.org/kurs' class='nav-topic-link' target='_blank' title='schon länger im Archiv (x hat den Typ url)'> Externes Kursmaterial </A></td>
	<td class='col2'> 22.10.2025</td>
	<td class='col2'><a href='#' onclick="MM_openBrWindow('../adress_bild.cfm?idc2=3&ID=8902&TokCF19=0T1234','B','x'); return false">Uni,&nbsp;I.</A></td>
	<td class='col2'><small>Link</small></td>
	<td></td></TR>
	<tr class='row2'>
	<td width='35%' class='col1'>
		<a href='../../public/sprung.cfm?pid=14197&DID=41743&sprung=http://Zentrum für Forschung' class='nav-topic-link' target='_blank' title='schon länger im Archiv'> Kaputter Portal-Link </A></td>
	<td class='col2'> 01.02.2026</td>
	<td class='col2'></td>
	<td class='col2'><small>Link</small></td>
	<td></td></TR>
</table></div></td>
</tr>
<tr>
  <td width="1%">&nbsp;</td>
  <td><div style="float:right"><s><a href="#" onClick="return archivShowHide(this)" rel="3302_2">[<small><B>zu</B>klappen</small>]</a></font></s></div><b>Seminar </b></td>
  <td style="padding:0px"><div id="3302_2" style="display:none">
<table class='subarchive'>
	<tr class='row0'>
	<td width='35%' class='col1'>
		<a href='../datei_laden.cfm?DID=70001&Filename=Seminar_01.pdf&TokCF19=0T1234' class='nav-topic-link' title='schon länger im Archiv'><b>Sitzung 1 z-Werte</b></A></td>
	<td class='col2'> 23.10.2026</td>
	<td class='col2'><small>PDF (1.00 MB)</small></td>
	<td></td></TR>
</table></div></td>
</tr>
</table>`;
console.log("parseArchive: real server markup — folder index, quoting, link rows, type labels");
{
  const files = parseArchive(ARCHIVE_HTML);
  // THE regression that shipped: only `_0` folders were entered, so the whole
  // second folder (and with it 108 of 122 real files) silently vanished.
  check("all folders entered, not just _0", files.length === 5, `got ${files.length}`);
  const byDid = Object.fromEntries(files.map((f) => [f.did, f]));
  check("DIDs incl. sprung.cfm link rows", Object.keys(byDid).sort().join(",") === "41742,41743,51372,60001,70001", Object.keys(byDid).join(","));
  check("folder titles from the header row — a second subfolder keeps its module's", byDid["51372"]?.folderName === "01. Organisation"
    && byDid["60001"]?.folderName === "M8 Statistik-Modul" && byDid["70001"]?.folderName === "M8 Statistik-Modul",
    `${byDid["51372"]?.folderName} / ${byDid["60001"]?.folderName} / ${byDid["70001"]?.folderName}`);
  check("subfolder from the folder div's own row: no toggle, no bold file title", files.map((f) => f.subfolder).join("|")
    === "Allgemein|Allgemein|Allgemein|Allgemein|Seminar" && byDid["70001"]?.title === "Sitzung 1 z-Werte", files.map((f) => f.subfolder).join("|"));
  check("single-quoted attrs + uppercase </A> still parse", byDid["51372"]?.title === "Ordnung Statistik", JSON.stringify(byDid["51372"]?.title));
  check("filename from URL", byDid["51372"]?.filename === "Ordnung_Statistik_2026.pdf");
  check("type from extension, size anchored", byDid["51372"]?.fileType === "PDF" && byDid["51372"]?.sizeMb === 0.28);
  check("multi-word type label does not mangle the type", byDid["60001"]?.fileType === "DOCX" && byDid["60001"]?.sizeMb === 1.2,
    `${byDid["60001"]?.fileType} / ${byDid["60001"]?.sizeMb}`);
  check("date cell", byDid["51372"]?.dateText === "19.08.2026");
  check("uploader (nbsp cleaned)", byDid["51372"]?.uploadedBy === "Uni, H.", JSON.stringify(byDid["51372"]?.uploadedBy));
  check("server-sent title= drives isNew (not the browser-only attribute)", byDid["51372"]?.isNew === true && byDid["60001"]?.isNew === false);
  check("link row typed LINK with the double prefix stripped",
    byDid["41742"]?.fileType === "LINK" && byDid["41742"]?.linkUrl === "https://example.org/kurs", JSON.stringify(byDid["41742"]?.linkUrl));
  check("prose-instead-of-URL link yields no href", byDid["41743"]?.fileType === "LINK" && byDid["41743"]?.linkUrl === null, JSON.stringify(byDid["41743"]?.linkUrl));
  check("real files carry no linkUrl", byDid["51372"]?.linkUrl === null);
}

/* ── mail list + popup ────────────────────────────────────────────────── */
// Nested exactly like the real page: the mail table sits inside two wrapper
// tables, the anchor is closed with an UPPERCASE </A>, and the multi-line
// onclick carries the popup URL. Each of those three details alone was enough
// to make this parser return the wrong number of rows against the live portal.
const MAIL_LIST_HTML = `
<table class="outer"><tr><td>
<table class="inner-table"><tr><td>
<table id="results" class="myTable">
<tr bgcolor="#b1b3b4"><td><b>Vom</b></td><td><b>Betreff</b></td><td><b>Absender</b></td><td><s><b>Ihre Markierung</b></s></td></tr>
<tr><td bgcolor="#cfd1d2" align="left" nowrap><small>Mi., 19.08.2026<BR><Small>um&nbsp;11:34 Uhr</Small></small></td>
<td bgcolor="#cfd1d2" title="Erinnerung Semesterbeitrag">
<a href="#"  onclick="MM_openBrWindow('maileingang_mail_popup.cfm?1787900000005&con=A37FDE&r2d2=2936112&TokCF19=0T1234&IDphp17=3P1234&sec18m=7S1234&mid=153785','Beschreibung','width=800');
     return false"> Erinnerung Semesterbeitrag</A></td>
<td bgcolor="#cfd1d2"><a href="#" onclick="MM_openBrWindow('adress_bild.cfm?idc2=271016&ID=9877&TokCF19=0T1234','B','x'); return false">S. Uni EF</A></td>
<td bgcolor="#cfd1d2"><a href="#159692_153785" rel="i" class="icon">&nbsp;</a></td></TR>
<tr><td colspan="4">Summe: 1 TraiNex-Mails.</td></tr>
</table>
</td></tr></table>
</td></tr></table>`;
console.log("parseMailList: nested tables, uppercase close tags, multi-line onclick");
{
  const rows = parseMailList(MAIL_LIST_HTML);
  // Two failure modes this pins: uppercase </A> made node-html-parser drop the
  // anchor (0 rows on the live portal), and iterating <tr> emitted the same
  // mail once per ancestor table (3 rows, two of them carrying page junk).
  check("exactly one row despite three ancestor <tr> and </A>", rows.length === 1, `got ${rows.length}`);
  const r = rows[0];
  check("mid", r?.mid === "153785");
  check("subject", r?.subject === "Erinnerung Semesterbeitrag");
  check("sender", r?.sender === "S. Uni EF");
  check("date text", r?.dateText === "Mi., 19.08.2026 um 11:34 Uhr", JSON.stringify(r?.dateText));
  check("popup url with per-mail params", r?.popupUrl === "maileingang_mail_popup.cfm?1787900000005&con=A37FDE&r2d2=2936112&TokCF19=0T1234&IDphp17=3P1234&sec18m=7S1234&mid=153785");
  const sent = parseMailDate(r?.dateText ?? "");
  check("sentAt parsed as Berlin time", sent?.toISOString() === "2026-08-19T09:34:00.000Z", sent?.toISOString());
}

// Cloudflare obfuscation: key byte first, then chars XOR key.
const cfEncode = (s: string, key = 0x42) =>
  [key, ...[...s].map((c) => c.charCodeAt(0) ^ key)].map((b) => b.toString(16).padStart(2, "0")).join("");
const MAIL_POPUP_HTML = `
<table class="inner-table">
<tr><td><b>TraiNex-Mail</b></td></tr>
<tr><td>Von</td><td>Studierendenservice <a href="/cdn-cgi/l/email-protection#${cfEncode("service@uni.example")}">[email&#160;protected]</a></td><td></td></tr>
<tr><td>Betreff</td><td>Erinnerung Semesterbeitrag</td></tr>
<tr><td>Datum/Zeit</td><td>Mi., 19.08.2026 um 11:34 Uhr</td></tr>
<tr><td><b>Mail-Text</b></td></tr>
<tr><td>Liebe Studierende,<br><br>bitte überweisen Sie den Beitrag bis zum 31.08.<br>Viele Grüße</td></tr>
<tr><td>Anhang:</td><td><a href="https://www.trainex32.de/hmu24/public/get_mail_attachment.cfm?idc=74656&amp;fn=9877rt87370Anleitung.pdf">9877rt87370Anleitung.pdf</a></td></tr>
</table>`;
console.log("parseMailPopup + decodeCfEmail");
{
  check("cf-email decodes", decodeCfEmail(cfEncode("a.b@c.de")) === "a.b@c.de");
  const popup = parseMailPopup(MAIL_POPUP_HTML, "https://www.trainex32.de/hmu24/cfm/maileingang_mail_popup.cfm");
  check("body with <br> line breaks", popup.body === "Liebe Studierende,\n\nbitte überweisen Sie den Beitrag bis zum 31.08.\nViele Grüße", JSON.stringify(popup.body));
  check("sender email de-obfuscated", popup.senderEmail === "service@uni.example", popup.senderEmail);
  check("attachment fn + absolute url", popup.attachments.length === 1
    && popup.attachments[0].fn === "9877rt87370Anleitung.pdf"
    && popup.attachments[0].url === "https://www.trainex32.de/hmu24/public/get_mail_attachment.cfm?idc=74656&fn=9877rt87370Anleitung.pdf");
}

/* ── notices ──────────────────────────────────────────────────────────── */
const NOTICES_HTML = `
<div class="box tipps"><h3>Trainex-Tipps</h3><div class="inner">Video…</div></div>
<div class="box news">
<h3><span></span> Studienteilnahme gesucht </h3>
<div class="inner" id="message2224">
Eine Onlinestudie sucht Teilnehmende.<br><br>
Link: <small><a href="../public/sprung.cfm?sprung=https://example.org/studie" target="_blank">https://example.org/studie</a></small><br><br>
<small><small>&nbsp;(12.08.26, H. Uni)</small></small>
</div></div>`;
console.log("parseNotices");
{
  const notices = parseNotices(NOTICES_HTML);
  check("only box.news parsed", notices.length === 1, `got ${notices.length}`);
  const n = notices[0];
  check("extId from container id", n?.extId === "2224");
  check("title", n?.title === "Studienteilnahme gesucht");
  check("external link unwrapped from sprung.cfm", !!n && n.body.includes("https://example.org/studie") && !n.body.includes("sprung.cfm"), n?.body);
  check("footer stripped from body", !!n && !n.body.includes("(12.08.26"));
  check("author + date", n?.author === "H. Uni" && n?.dateText === "12.08.26");
  check("postedAt on the right day", n?.postedAt?.toISOString().startsWith("2026-08-12") === true, n?.postedAt?.toISOString());
}

/* ── text helpers ─────────────────────────────────────────────────────── */
console.log("htmlToText / decodeEntities / matchHref");
{
  check("entities", decodeEntities("B&uuml;ro &amp; Pr&#252;fung") === "Büro & Prüfung");
  // A code point past U+10FFFF made String.fromCodePoint throw, which aborted that
  // sync step on every run while the text stayed. Invalid entities stay as written.
  {
    let out = "";
    try { out = decodeEntities("A &#x1F600; &#99999999; &#x110000; &#252; Z"); } catch (e) { out = `threw ${String(e)}`; }
    check("out-of-range numeric entity stays literal, valid ones decode",
      out === "A \u{1F600} &#99999999; &#x110000; ü Z", JSON.stringify(out));
  }
  check("br → newline, tags stripped", htmlToText("a<br>b<BR/>c <b>d</b>") === "a\nb\nc d", JSON.stringify(htmlToText("a<br>b<BR/>c <b>d</b>")));
  // The portal writes "\r<BR>". Treating the CR as a newline would double
  // every break and leave raw control characters in the stored text.
  check("CR before <BR> is whitespace, not a second break",
    htmlToText("Zeile A \r<BR>\r<BR>Zeile B") === "Zeile A\n\nZeile B", JSON.stringify(htmlToText("Zeile A \r<BR>\r<BR>Zeile B")));
  check("no bare CR survives", !/\r/.test(htmlToText("A\r\nB\r<BR>C")));
  // The archive serves 756 single-quoted hrefs against 19 double-quoted ones;
  // assuming one style resolved 0 of 122 downloads.
  check("matchHref finds a single-quoted href",
    matchHref("<a href='../datei_laden.cfm?DID=7&x=1' class='c'>", /datei_laden/i) === "../datei_laden.cfm?DID=7&x=1");
  check("matchHref finds a double-quoted href",
    matchHref('<a href="../datei_laden.cfm?DID=8&x=1">', /datei_laden/i) === "../datei_laden.cfm?DID=8&x=1");
  check("matchHref returns null when absent", matchHref("<a href='x.cfm'>", /iCal\.cfm/i) === null);
  // Mail attachments answer with an interstitial whose own link carries
  // downloadStart=1; downloadBinary follows it, so the caller gets the file
  // and not a 2 KB "click here" page.
  const INTERSTITIAL = `<blockquote><TABLE><TR><TD>Download des Mail-Anhangs</TD></TR>
<TR><TD align="center">[<a href="https://www.trainex32.de/hmu24/public/get_mail_attachment.cfm?downloadStart=1&idc=74656&fn=Anleitung%2Epdf" onclick="downloadInfo();">Download</a>]</TD></TR></TABLE>`;
  check("interstitial download link found",
    matchHref(INTERSTITIAL, /downloadStart=1/i) === "https://www.trainex32.de/hmu24/public/get_mail_attachment.cfm?downloadStart=1&idc=74656&fn=Anleitung%2Epdf",
    JSON.stringify(matchHref(INTERSTITIAL, /downloadStart=1/i)));
}

/* ── crypto ───────────────────────────────────────────────────────────── */
console.log("uni-crypto: roundtrip and tamper detection");
{
  const enc = encryptSecret("mein-passwort-123!ü");
  check("roundtrip", decryptSecret(enc) === "mein-passwort-123!ü");
  check("versioned format", enc.startsWith("v1:"));
  check("two encryptions differ (fresh IV)", encryptSecret("x") !== encryptSecret("x"));
  let threw = false;
  try {
    const parts = enc.split(":");
    parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
    decryptSecret(parts.join(":"));
  } catch { threw = true; }
  check("tampered ciphertext throws (GCM auth)", threw);
}

/* ── MIME parameters ──────────────────────────────────────────────────── */
console.log("attachment media types survive parameters");
{
  // TraiNex answers "application/pdf;charset=UTF-8". An exact-match allow-list
  // then calls an ordinary PDF unservable, and under the subscriptionOnly
  // grant that fails the whole generation instead of falling back — which is
  // exactly what a real portal-sourced run did before this was pinned.
  const payload = toGeminiCliPayload({
    contents: [{ role: "user", parts: [
      { text: "Bitte lies den Anhang." },
      { inlineData: { data: "JVBERi0=", mimeType: "application/pdf;charset=UTF-8" } },
    ] }],
  });
  check("parameterised application/pdf is still an attachment", payload?.attachments.length === 1, JSON.stringify(payload?.attachments.length));
  check("its marker keeps the .pdf extension", !!payload && /att-\d+\.pdf/.test(payload.prompt), payload?.prompt.replace(/\n/g, " ").slice(0, 120));
  const plain = toGeminiCliPayload({
    contents: [{ role: "user", parts: [{ inlineData: { data: "JVBERi0=", mimeType: "application/pdf" } }] }],
  });
  check("plain application/pdf unchanged", plain?.attachments.length === 1);
  const audio = toGeminiCliPayload({
    contents: [{ role: "user", parts: [{ inlineData: { data: "AAAA", mimeType: "audio/mp3;rate=44100" } }] }],
  });
  check("a parameterised UNservable type stays unservable", audio === null || audio.attachments.length === 0, JSON.stringify(audio?.attachments.length));
}

if (failures > 0) {
  console.error(`\n${failures} failure(s).`);
  process.exit(1);
}
console.log("\nAll Uni-Portal tests passed.");
